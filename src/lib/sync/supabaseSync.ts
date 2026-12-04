import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  BillRecord,
  Customer,
  DailyRates,
  ItemPreset,
  PaymentEntry,
  ShopProfile,
  SyncOutboxItem,
} from '@/types/models';
import { decryptBackupPayload, encryptBackupPayload } from '@/lib/crypto';
import type { PersistedDatabase } from '@/lib/db/storage';

const SUPABASE_URL = typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '';
const SUPABASE_PUBLISHABLE_KEY =
  typeof __SUPABASE_PUBLISHABLE_KEY__ !== 'undefined' ? __SUPABASE_PUBLISHABLE_KEY__ : '';

let client: SupabaseClient | null = null;

export function isCloudConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isCloudConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return client;
}

export async function signInCloud(email: string, password: string): Promise<{ userId: string; email: string }> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL / Publishable Key configure nahi hai.');
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Cloud login failed.');
  }
  return { userId: data.user.id, email: data.user.email || email.trim() };
}

export async function signUpCloud(email: string, password: string): Promise<{ userId: string; email: string; needsConfirm: boolean }> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL / Publishable Key configure nahi hai.');
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Cloud account creation failed.');
  }
  return {
    userId: data.user.id,
    email: data.user.email || email.trim(),
    needsConfirm: !data.session,
  };
}

export async function signOutCloud(): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) await sb.auth.signOut();
}

export async function getActiveCloudUser(): Promise<{ userId: string; email: string } | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  return { userId: data.user.id, email: data.user.email || '' };
}

function tableNameForEntity(entityType: SyncOutboxItem['entityType']): string {
  switch (entityType) {
    case 'shop_profile':
      return 'dj_shop_profile';
    case 'daily_rates':
      return 'dj_daily_rates';
    case 'preset':
      return 'dj_presets';
    case 'customer':
      return 'dj_customers';
    case 'bill':
      return 'dj_bills';
    case 'payment':
      return 'dj_payments';
  }
}

export interface TwoWaySyncResult {
  pushedCount: number;
  pulledCount: number;
  remainingOutbox: SyncOutboxItem[];
  merged: {
    shopProfile?: ShopProfile;
    dailyRates?: DailyRates;
    presets?: ItemPreset[];
    customers?: Customer[];
    bills?: BillRecord[];
    payments?: PaymentEntry[];
  };
  syncedAt: string;
}

/**
 * Performs 2-Way Offline-First Sync (Windows Laptop <-> Supabase <-> Android Phone).
 * Push is idempotent by UUID; Pull merges newer rows by `updated_at`.
 */
export async function runTwoWaySync(db: PersistedDatabase): Promise<TwoWaySyncResult> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud config available nahi hai.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Internet offline hai.');
  }

  const user = await getActiveCloudUser();
  if (!user) throw new Error('Cloud sync ke liye Settings me Supabase login karein.');

  const remainingOutbox: SyncOutboxItem[] = [];
  let pushedCount = 0;

  // 1) PUSH outbox items in order
  for (const item of db.outbox) {
    const table = tableNameForEntity(item.entityType);
    try {
      const payload = JSON.parse(item.payloadJson) as Record<string, unknown>;
      const updatedAt = String(payload.updatedAt || new Date().toISOString());
      const deletedAt = (payload.deletedAt as string | null) ?? null;

      const { error } = await sb.from(table).upsert(
        {
          id: item.entityId,
          shop_id: user.userId,
          payload,
          updated_at: updatedAt,
          deleted_at: deletedAt,
        },
        { onConflict: 'id' }
      );
      if (error) throw error;
      pushedCount++;
    } catch (err) {
      remainingOutbox.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 2) PULL newer rows from cloud (for multi-device Windows <-> Android sync)
  const since = db.syncMeta.lastPulledAt || '1970-01-01T00:00:00.000Z';
  let pulledCount = 0;
  const merged: TwoWaySyncResult['merged'] = {};

  const pullTable = async <T extends { id: string; updatedAt: string }>(table: string): Promise<T[]> => {
    const { data, error } = await sb
      .from(table)
      .select('payload')
      .eq('shop_id', user.userId)
      .gt('updated_at', since)
      .limit(500);
    if (error || !data) return [];
    return data.map((row: { payload: T }) => row.payload);
  };

  const remoteProfiles = await pullTable<ShopProfile>('dj_shop_profile');
  if (remoteProfiles.length > 0) {
    const latest = remoteProfiles[remoteProfiles.length - 1];
    if (latest.updatedAt > db.shopProfile.updatedAt) {
      merged.shopProfile = latest;
      pulledCount++;
    }
  }

  const remoteRates = await pullTable<DailyRates>('dj_daily_rates');
  if (remoteRates.length > 0) {
    const latest = remoteRates[remoteRates.length - 1];
    if (latest.updatedAt > db.dailyRates.updatedAt) {
      merged.dailyRates = latest;
      pulledCount++;
    }
  }

  const mergeById = <T extends { id: string; updatedAt: string }>(local: T[], remote: T[]): { list: T[]; changed: number } => {
    if (!remote.length) return { list: local, changed: 0 };
    const map = new Map<string, T>(local.map((x) => [x.id, x]));
    let changed = 0;
    for (const r of remote) {
      const existing = map.get(r.id);
      if (!existing || r.updatedAt > existing.updatedAt) {
        map.set(r.id, r);
        changed++;
      }
    }
    return { list: Array.from(map.values()), changed };
  };

  const rPresets = await pullTable<ItemPreset>('dj_presets');
  const mPresets = mergeById(db.presets, rPresets);
  if (mPresets.changed) {
    merged.presets = mPresets.list;
    pulledCount += mPresets.changed;
  }

  const rCust = await pullTable<Customer>('dj_customers');
  const mCust = mergeById(db.customers, rCust);
  if (mCust.changed) {
    merged.customers = mCust.list;
    pulledCount += mCust.changed;
  }

  const rBills = await pullTable<BillRecord>('dj_bills');
  const mBills = mergeById(db.bills, rBills);
  if (mBills.changed) {
    merged.bills = mBills.list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    pulledCount += mBills.changed;
  }

  const rPay = await pullTable<PaymentEntry>('dj_payments');
  const mPay = mergeById(db.payments, rPay);
  if (mPay.changed) {
    merged.payments = mPay.list.sort((a, b) => b.paidAt.localeCompare(a.paidAt));
    pulledCount += mPay.changed;
  }

  return {
    pushedCount,
    pulledCount,
    remainingOutbox,
    merged,
    syncedAt: new Date().toISOString(),
  };
}

export async function uploadEncryptedCloudBackup(
  db: PersistedDatabase,
  recoveryPassword: string
): Promise<{ fileName: string; sizeBytes: number; checksum: string }> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud configured nahi hai.');
  const user = await getActiveCloudUser();
  if (!user) throw new Error('Cloud backup ke liye pehle Supabase me login karein.');

  const plainJson = JSON.stringify(db);
  const { envelopeText, checksum } = await encryptBackupPayload(plainJson, recoveryPassword);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const timeStamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  const fileName = `deep-jewellers-${dateStamp}-${timeStamp}.djbackup`;
  const path = `${user.userId}/${fileName}`;
  const blob = new Blob([envelopeText], { type: 'application/json' });

  const { error } = await sb.storage.from('shop-backups').upload(path, blob, {
    upsert: true,
    contentType: 'application/json',
  });
  if (error) {
    throw new Error(`Cloud upload failed: ${error.message}`);
  }

  return { fileName, sizeBytes: blob.size, checksum };
}

export async function listCloudBackups(): Promise<{ name: string; updatedAt: string; size: number }[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const user = await getActiveCloudUser();
  if (!user) return [];
  const { data, error } = await sb.storage.from('shop-backups').list(user.userId, {
    limit: 30,
    sortBy: { column: 'created_at', order: 'desc' },
  });
  if (error || !data) return [];
  return data
    .filter((f) => f.name.endsWith('.djbackup'))
    .map((f) => ({
      name: f.name,
      updatedAt: f.updated_at || f.created_at || '',
      size: (f.metadata as { size?: number } | null)?.size || 0,
    }));
}

export async function restoreFromCloudBackup(
  fileName: string,
  recoveryPassword: string
): Promise<PersistedDatabase> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud configured nahi hai.');
  const user = await getActiveCloudUser();
  if (!user) throw new Error('Cloud login zaroori hai.');
  const { data, error } = await sb.storage.from('shop-backups').download(`${user.userId}/${fileName}`);
  if (error || !data) throw new Error(error?.message || 'Backup download failed.');
  const envelopeText = await data.text();
  const plainJson = await decryptBackupPayload(envelopeText, recoveryPassword);
  return JSON.parse(plainJson) as PersistedDatabase;
}
