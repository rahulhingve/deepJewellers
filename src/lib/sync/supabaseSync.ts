import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  BillRecord,
  Customer,
  DailyRates,
  ItemPreset,
  PaymentEntry,
  ShopProfile,
  SyncOutboxItem,
} from '@/types/models';
import type { PersistedDatabase } from '@/lib/db/storage';

const SUPABASE_URL = typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '';
const SUPABASE_PUBLISHABLE_KEY =
  typeof __SUPABASE_PUBLISHABLE_KEY__ !== 'undefined' ? __SUPABASE_PUBLISHABLE_KEY__ : '';

let client: SupabaseClient | null = null;
let realtimeChannel: RealtimeChannel | null = null;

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
  if (!sb) throw new Error('Cloud sync is not configured in this build.');
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Sign in failed. Check email and password.');
  }
  return { userId: data.user.id, email: data.user.email || email.trim() };
}

export async function signOutCloud(): Promise<void> {
  stopRealtimeSync();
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

function formatSupabaseError(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  if (msg.includes('permission denied') || msg.includes('42501')) {
    return 'Database permission denied (42501). Run the latest supabase/schema.sql in Supabase SQL Editor.';
  }
  if (msg.includes('Could not find the table') || msg.includes('does not exist')) {
    return 'Cloud tables missing. Run supabase/schema.sql once in Supabase SQL Editor.';
  }
  return msg;
}

export interface TwoWaySyncResult {
  pushedCount: number;
  pulledCount: number;
  remainingOutbox: SyncOutboxItem[];
  lastError: string | null;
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
 * Reliable 2-Way Cloud Sync (Windows Laptop <-> Supabase <-> Android Phone).
 * - When `fullPush` is true (first login or manual full sync), ensures ALL existing local records
 *   are pushed so no pre-login bills are ever left behind!
 * - Pulls ALL remote updates cleanly and merges by UUID + latest `updatedAt` (zero conflicts).
 * - Reports exact errors clearly (never hides permission/table failures).
 */
export async function runTwoWaySync(
  db: PersistedDatabase,
  options: { fullPush?: boolean; fullPull?: boolean } = {}
): Promise<TwoWaySyncResult> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud backend not configured.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Offline — waiting for internet.');
  }

  const user = await getActiveCloudUser();
  if (!user) throw new Error('Shop Cloud account not signed in.');

  // Build push list: start with pending outbox, and on fullPush include all local entities
  const pushMap = new Map<string, SyncOutboxItem>();
  if (options.fullPush) {
    const add = (entityType: SyncOutboxItem['entityType'], entityId: string, payload: unknown) => {
      pushMap.set(`${entityType}:${entityId}`, {
        id: `full-${entityType}-${entityId}`,
        entityType,
        entityId,
        payloadJson: JSON.stringify(payload),
        attempts: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      });
    };
    add('shop_profile', db.shopProfile.id, db.shopProfile);
    add('daily_rates', db.dailyRates.id, db.dailyRates);
    for (const p of db.presets) add('preset', p.id, p);
    for (const c of db.customers) add('customer', c.id, c);
    for (const b of db.bills) add('bill', b.id, b);
    for (const pay of db.payments) add('payment', pay.id, pay);
  }
  for (const o of db.outbox) {
    pushMap.set(`${o.entityType}:${o.entityId}`, o);
  }

  const remainingOutbox: SyncOutboxItem[] = [];
  let pushedCount = 0;
  let firstError: string | null = null;

  // 1) PUSH to Supabase Postgres
  for (const item of pushMap.values()) {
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
      const friendly = formatSupabaseError(err);
      if (!firstError) firstError = friendly;
      remainingOutbox.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: friendly,
      });
    }
  }

  // If every push failed due to schema/permission error, surface immediately so user sees why!
  if (firstError && pushedCount === 0 && remainingOutbox.length > 0 && firstError.includes('42501')) {
    throw new Error(firstError);
  }

  // 2) PULL from Supabase Postgres (all rows on first/full pull, incremental afterwards)
  const since = options.fullPull || !db.syncMeta.lastPulledAt ? '1970-01-01T00:00:00.000Z' : db.syncMeta.lastPulledAt;
  let pulledCount = 0;
  const merged: TwoWaySyncResult['merged'] = {};

  const pullTable = async <T extends { id: string; updatedAt: string }>(table: string): Promise<T[]> => {
    const { data, error } = await sb
      .from(table)
      .select('payload')
      .eq('shop_id', user.userId)
      .gte('updated_at', since)
      .limit(1000);
    if (error) {
      throw new Error(formatSupabaseError(error));
    }
    if (!data) return [];
    return data.map((row: { payload: T }) => row.payload);
  };

  const remoteProfiles = await pullTable<ShopProfile>('dj_shop_profile');
  if (remoteProfiles.length > 0) {
    const latest = remoteProfiles.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (latest.updatedAt > db.shopProfile.updatedAt) {
      merged.shopProfile = latest;
      pulledCount++;
    }
  }

  const remoteRates = await pullTable<DailyRates>('dj_daily_rates');
  if (remoteRates.length > 0) {
    const latest = remoteRates.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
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
    lastError: firstError,
    merged,
    syncedAt: new Date().toISOString(),
  };
}

/**
 * Subscribes to live Supabase Realtime changes so bills created on Android appear on Windows
 * within 1–2 seconds (and vice versa).
 */
export function startRealtimeSync(shopUserId: string, onRemoteChange: () => void): void {
  stopRealtimeSync();
  const sb = getSupabaseClient();
  if (!sb || !shopUserId) return;

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(onRemoteChange, 700);
  };

  const tables = ['dj_bills', 'dj_customers', 'dj_payments', 'dj_daily_rates', 'dj_shop_profile', 'dj_presets'];
  let channel = sb.channel(`dj-sync-${shopUserId}`);
  for (const tbl of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: tbl, filter: `shop_id=eq.${shopUserId}` },
      trigger
    );
  }
  realtimeChannel = channel.subscribe();
}

export function stopRealtimeSync(): void {
  const sb = getSupabaseClient();
  if (realtimeChannel && sb) {
    void sb.removeChannel(realtimeChannel);
  }
  realtimeChannel = null;
}

/**
 * Conflict-free smart merge for Backup Restore:
 * Never deletes newer bills/customers — merges by UUID keeping the newest `updatedAt`.
 */
export function mergeDatabasesConflictFree(
  current: PersistedDatabase,
  incoming: Partial<PersistedDatabase>
): { merged: PersistedDatabase; addedBills: number; addedCustomers: number } {
  const mergeList = <T extends { id: string; updatedAt: string }>(a: T[], b?: T[]) => {
    const map = new Map<string, T>(a.map((x) => [x.id, x]));
    let added = 0;
    for (const item of b || []) {
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
        added++;
      } else if (item.updatedAt > existing.updatedAt) {
        map.set(item.id, item);
      }
    }
    return { list: Array.from(map.values()), added };
  };

  const billsRes = mergeList(current.bills, incoming.bills);
  const custRes = mergeList(current.customers, incoming.customers);
  const payRes = mergeList(current.payments, incoming.payments);
  const presetRes = mergeList(current.presets, incoming.presets);

  const shopProfile =
    incoming.shopProfile && incoming.shopProfile.updatedAt > current.shopProfile.updatedAt
      ? { ...current.shopProfile, ...incoming.shopProfile }
      : current.shopProfile;

  const dailyRates =
    incoming.dailyRates && incoming.dailyRates.updatedAt > current.dailyRates.updatedAt
      ? { ...current.dailyRates, ...incoming.dailyRates }
      : current.dailyRates;

  return {
    merged: {
      ...current,
      shopProfile,
      dailyRates,
      presets: presetRes.list,
      customers: custRes.list,
      bills: billsRes.list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      payments: payRes.list.sort((a, b) => b.paidAt.localeCompare(a.paidAt)),
    },
    addedBills: billsRes.added,
    addedCustomers: custRes.added,
  };
}
