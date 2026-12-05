import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminLogEntry,
  AuthSessionInfo,
  BillArchiveEntry,
  BillRecord,
  Customer,
  DailyRates,
  ItemPreset,
  PaymentEntry,
  ShopProfile,
  ShopUserProfile,
  SyncOutboxItem,
} from '@/types/models';
import type { PersistedDatabase } from '@/lib/db/storage';

const SUPABASE_URL = typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '';
const SUPABASE_PUBLISHABLE_KEY =
  typeof __SUPABASE_PUBLISHABLE_KEY__ !== 'undefined' ? __SUPABASE_PUBLISHABLE_KEY__ : '';

export const DEFAULT_SHOP_ID = 'deep-jewellers';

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

function formatSupabaseError(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);

  if (msg.includes('permission denied') || msg.includes('42501')) {
    return 'Database permission denied (42501). Run the latest v2.0 supabase/schema.sql in Supabase SQL Editor.';
  }
  if (msg.includes('Could not find the table') || msg.includes('does not exist')) {
    return 'Database schema outdated. Run the latest v2.0 supabase/schema.sql in Supabase SQL Editor.';
  }
  return msg;
}

// =============================================================================
// AUTHENTICATION & ROLE RESOLUTION (Mandatory Login Gate)
// =============================================================================

export async function loginWithIdentifier(identifier: string, password: string): Promise<AuthSessionInfo> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection is not configured in this build.');
  const raw = identifier.trim();
  if (!raw || !password) throw new Error('Enter your Shop ID / Email and password.');

  // Resolve short static Shop ID (e.g. "deepjewellers") to its auth email
  let email = raw.toLowerCase();
  if (!email.includes('@')) {
    const { data: resolved, error: rpcErr } = await sb.rpc('dj_resolve_login_email', {
      p_identifier: email,
    });
    if (!rpcErr && typeof resolved === 'string' && resolved.includes('@')) {
      email = resolved.toLowerCase();
    } else {
      email = `${email}@deepjewellers.app`;
    }
  }

  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Invalid Shop ID or password.');
  }

  const profile = await fetchCurrentAuthProfile();
  if (!profile) {
    await sb.auth.signOut();
    throw new Error(
      'Account is not authorized in dj_user_profiles. Run v2.0 supabase/schema.sql or ask Super Admin to activate your ID.'
    );
  }
  if (!profile.isActive) {
    await sb.auth.signOut();
    throw new Error('This account has been suspended by Super Admin.');
  }
  return profile;
}

export async function fetchCurrentAuthProfile(): Promise<AuthSessionInfo | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data: authData } = await sb.auth.getUser();
  if (!authData.user) return null;

  const { data, error } = await sb
    .from('dj_user_profiles')
    .select('user_id, username, email, display_name, role, shop_id, is_active')
    .eq('user_id', authData.user.id)
    .maybeSingle();

  if (error || !data) return null;
  return {
    userId: data.user_id,
    username: data.username,
    email: data.email,
    displayName: data.display_name || data.username,
    role: data.role === 'super_admin' ? 'super_admin' : 'shop_owner',
    shopId: data.shop_id || DEFAULT_SHOP_ID,
    isActive: Boolean(data.is_active),
  };
}

export async function signOutCloud(): Promise<void> {
  stopRealtimeSync();
  const sb = getSupabaseClient();
  if (sb) await sb.auth.signOut();
}

// =============================================================================
// TELEGRAM-STYLE RECONCILIATION SYNC (Zero Infinite Loops, Zero Zombie Bills!)
// =============================================================================

/**
 * Pure conflict-free Telegram-style reconciler:
 * - Server active rows are the single source of truth.
 * - Any local row NOT in `pendingIds` that was deleted/archived on the server is REMOVED cleanly.
 * - Any local row IN `pendingIds` (created/edited offline, not yet acknowledged by server) is PRESERVED.
 */
export function reconcileCollection<T extends { id: string; updatedAt: string; syncState?: 'pending' | 'synced' }>(
  localItems: T[],
  serverItems: T[],
  pendingIds: Set<string>
): T[] {
  const resultMap = new Map<string, T>();

  // 1. Start with exact active server truth
  for (const srv of serverItems) {
    resultMap.set(srv.id, { ...srv, syncState: 'synced' });
  }

  // 2. Overlay ONLY genuine local pending writes (offline creates/edits not yet acked)
  for (const loc of localItems) {
    if (!pendingIds.has(loc.id)) continue;
    const srv = resultMap.get(loc.id);
    if (!srv || loc.updatedAt >= srv.updatedAt) {
      resultMap.set(loc.id, { ...loc, syncState: 'pending' });
    }
  }

  return Array.from(resultMap.values());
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

export interface TelegramSyncResult {
  pushedCount: number;
  pulledCount: number;
  remainingOutbox: SyncOutboxItem[];
  lastError: string | null;
  reconciled: {
    shopProfile?: ShopProfile;
    dailyRates?: DailyRates;
    presets?: ItemPreset[];
    customers: Customer[];
    bills: BillRecord[];
    payments: PaymentEntry[];
  };
  syncedAt: string;
}

/**
 * Executes Telegram-style 2-phase sync:
 * Phase 1: Push ONLY `db.outbox` (genuine pending offline/local changes) — NEVER blindly resurrects old cached bills!
 * Phase 2: Pull exact active server truth (`deleted_at IS NULL`) and reconcile local collections + SQLite!
 */
export async function runTelegramSync(
  db: PersistedDatabase,
  shopId = DEFAULT_SHOP_ID
): Promise<TelegramSyncResult> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud backend not configured.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Offline — pending items will sync automatically when online.');
  }

  // Verify live active session & role (blocks suspended accounts cleanly)
  const profile = await fetchCurrentAuthProfile();
  if (!profile) throw new Error('Session expired. Please sign in again.');
  if (!profile.isActive) {
    await signOutCloud();
    throw new Error('Account suspended by Super Admin.');
  }
  const activeShopId = profile.shopId || shopId;

  // PHASE 1: Push ONLY pending outbox entries
  const remainingOutbox: SyncOutboxItem[] = [];
  let pushedCount = 0;
  let firstError: string | null = null;

  for (const item of db.outbox) {
    const table = tableNameForEntity(item.entityType);
    try {
      const payload = JSON.parse(item.payloadJson) as Record<string, unknown>;
      const updatedAt = String(payload.updatedAt || new Date().toISOString());
      const deletedAt = (payload.deletedAt as string | null) ?? null;

      // Strip local-only syncState before writing canonical payload to Postgres
      const cleanPayload = { ...payload };
      delete cleanPayload.syncState;

      const { error } = await sb.from(table).upsert(
        {
          id: item.entityId,
          shop_id: activeShopId,
          payload: cleanPayload,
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

  if (firstError && pushedCount === 0 && remainingOutbox.length > 0 && firstError.includes('42501')) {
    throw new Error(firstError);
  }

  // PHASE 2: Pull exact active rows from Server & Reconcile (eliminates zombies!)
  const pullActive = async <T>(table: string): Promise<T[]> => {
    const { data, error } = await sb
      .from(table)
      .select('payload')
      .eq('shop_id', activeShopId)
      .is('deleted_at', null)
      .limit(2000);
    if (error) throw new Error(formatSupabaseError(error));
    return (data || []).map((row: { payload: T }) => row.payload);
  };

  const pendingByType = (t: SyncOutboxItem['entityType']) =>
    new Set(remainingOutbox.filter((o) => o.entityType === t).map((o) => o.entityId));

  const [rProfiles, rRates, rPresets, rCustomers, rBills, rPayments] = await Promise.all([
    pullActive<ShopProfile>('dj_shop_profile'),
    pullActive<DailyRates>('dj_daily_rates'),
    pullActive<ItemPreset>('dj_presets'),
    pullActive<Customer>('dj_customers'),
    pullActive<BillRecord>('dj_bills'),
    pullActive<PaymentEntry>('dj_payments'),
  ]);

  let shopProfile: ShopProfile | undefined;
  if (rProfiles.length > 0) {
    const latest = rProfiles.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (!pendingByType('shop_profile').has(latest.id)) {
      shopProfile = latest;
    }
  }

  let dailyRates: DailyRates | undefined;
  if (rRates.length > 0) {
    const latest = rRates.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (!pendingByType('daily_rates').has(latest.id)) {
      dailyRates = latest;
    }
  }

  const presets = rPresets.length > 0 ? rPresets : undefined;
  const customers = reconcileCollection(db.customers, rCustomers, pendingByType('customer'));
  const bills = reconcileCollection(db.bills, rBills, pendingByType('bill')).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const payments = reconcileCollection(db.payments, rPayments, pendingByType('payment')).sort((a, b) =>
    b.paidAt.localeCompare(a.paidAt)
  );

  return {
    pushedCount,
    pulledCount: rBills.length + rCustomers.length + rPayments.length,
    remainingOutbox,
    lastError: firstError,
    reconciled: { shopProfile, dailyRates, presets, customers, bills, payments },
    syncedAt: new Date().toISOString(),
  };
}

/**
 * Live Realtime Listener (listens to INSERT, UPDATE, AND DELETE on shop tables).
 */
export function startRealtimeSync(shopId: string, onRemoteChange: () => void): void {
  stopRealtimeSync();
  const sb = getSupabaseClient();
  if (!sb || !shopId) return;

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(onRemoteChange, 800);
  };

  const tables = ['dj_bills', 'dj_customers', 'dj_payments', 'dj_daily_rates', 'dj_shop_profile', 'dj_presets'];
  let channel = sb.channel(`dj-shop-${shopId}`);
  for (const tbl of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: tbl, filter: `shop_id=eq.${shopId}` },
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

// =============================================================================
// SUPER ADMIN PORTAL APIs (Users, Password Reset, Bill Repair, Archive, Audit Logs)
// =============================================================================

export async function fetchShopUsers(): Promise<ShopUserProfile[]> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');
  const { data, error } = await sb
    .from('dj_user_profiles')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error(formatSupabaseError(error));
  return (data || []).map((r) => ({
    userId: r.user_id,
    username: r.username,
    email: r.email,
    displayName: r.display_name,
    role: r.role,
    shopId: r.shop_id,
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function adminCreateShopUser(params: {
  username: string;
  email?: string;
  password: string;
  displayName: string;
  role: 'shop_owner' | 'super_admin';
  reason?: string;
}): Promise<{ username: string; email: string }> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');

  const { data, error } = await sb.functions.invoke('admin-users', {
    body: {
      action: 'create_user',
      username: params.username,
      email: params.email,
      password: params.password,
      displayName: params.displayName,
      role: params.role,
      reason: params.reason || 'Created from Super Admin Portal',
    },
  });

  if (error) {
    throw new Error(
      `Edge Function 'admin-users' deploy karein (Supabase Dashboard -> Edge Functions -> paste supabase/functions/admin-users/index.ts), ya Dashboard -> Authentication -> Users se user banakar yahan Password Reset use karein. (${error.message})`
    );
  }
  if (data?.error) throw new Error(String(data.error));
  return { username: data.username, email: data.email };
}

export async function adminResetShopPassword(params: {
  targetUserId: string;
  targetLabel: string;
  newPassword: string;
  reason: string;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');

  // Try official Edge Function first; seamlessly fall back to SQL RPC dj_admin_reset_password
  const fnRes = await sb.functions.invoke('admin-users', {
    body: {
      action: 'reset_password',
      targetUserId: params.targetUserId,
      targetLabel: params.targetLabel,
      newPassword: params.newPassword,
      reason: params.reason,
    },
  });
  if (!fnRes.error && !fnRes.data?.error) return;

  const { error: rpcErr } = await sb.rpc('dj_admin_reset_password', {
    p_target_user_id: params.targetUserId,
    p_new_password: params.newPassword,
    p_reason: params.reason || 'Reset by Super Admin',
  });
  if (rpcErr) throw new Error(formatSupabaseError(rpcErr));
}

export async function adminSetUserActive(params: {
  targetUserId: string;
  targetLabel: string;
  isActive: boolean;
  adminEmail: string;
  reason: string;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');
  const { error } = await sb
    .from('dj_user_profiles')
    .update({ is_active: params.isActive, updated_at: new Date().toISOString() })
    .eq('user_id', params.targetUserId);
  if (error) throw new Error(formatSupabaseError(error));

  await recordAdminLog({
    adminEmail: params.adminEmail,
    action: params.isActive ? 'USER_ACTIVATE' : 'USER_SUSPEND',
    targetId: params.targetUserId,
    targetLabel: params.targetLabel,
    reason: params.reason,
  });
}

export async function recordAdminLog(params: {
  adminEmail: string;
  action: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  shopId?: string;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { data: u } = await sb.auth.getUser();
  await sb.from('dj_admin_logs').insert({
    shop_id: params.shopId || DEFAULT_SHOP_ID,
    admin_user_id: u.user?.id || null,
    admin_email: params.adminEmail,
    action: params.action,
    target_id: params.targetId,
    target_label: params.targetLabel,
    reason: params.reason,
    before_json: params.beforeJson ?? null,
    after_json: params.afterJson ?? null,
  });
}

export async function adminSoftDeleteBill(params: {
  bill: BillRecord;
  adminEmail: string;
  reason: string;
  shopId?: string;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');
  const now = new Date().toISOString();
  const updatedPayload: BillRecord = {
    ...params.bill,
    deletedAt: now,
    updatedAt: now,
    version: params.bill.version + 1,
  };
  const { error } = await sb
    .from('dj_bills')
    .update({
      payload: updatedPayload,
      deleted_at: now,
      updated_at: now,
    })
    .eq('id', params.bill.id);
  if (error) throw new Error(formatSupabaseError(error));

  await recordAdminLog({
    shopId: params.shopId,
    adminEmail: params.adminEmail,
    action: 'BILL_ARCHIVE',
    targetId: params.bill.id,
    targetLabel: `${params.bill.billNo} (${params.bill.customerName})`,
    reason: params.reason,
    beforeJson: params.bill,
  });
}

export async function adminRepairBill(params: {
  beforeBill: BillRecord;
  updatedBill: BillRecord;
  adminEmail: string;
  reason: string;
  shopId?: string;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');
  const now = new Date().toISOString();
  const cleanPayload = { ...params.updatedBill, updatedAt: now, version: params.beforeBill.version + 1 };
  delete cleanPayload.syncState;

  const { error } = await sb
    .from('dj_bills')
    .upsert(
      {
        id: cleanPayload.id,
        shop_id: params.shopId || DEFAULT_SHOP_ID,
        payload: cleanPayload,
        updated_at: now,
        deleted_at: null,
      },
      { onConflict: 'id' }
    );
  if (error) throw new Error(formatSupabaseError(error));

  await recordAdminLog({
    shopId: params.shopId,
    adminEmail: params.adminEmail,
    action: 'BILL_EDIT',
    targetId: cleanPayload.id,
    targetLabel: `${cleanPayload.billNo} (${cleanPayload.customerName})`,
    reason: params.reason,
    beforeJson: params.beforeBill,
    afterJson: cleanPayload,
  });
}

export async function adminRestoreArchivedBill(params: {
  archive: BillArchiveEntry;
  adminEmail: string;
  reason: string;
}): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud not configured.');
  const source = params.archive.newPayload || params.archive.oldPayload;
  if (!source) throw new Error('Archive entry has no restorable payload.');

  const now = new Date().toISOString();
  const restored: BillRecord = {
    ...source,
    deletedAt: null,
    updatedAt: now,
    version: (source.version || 1) + 1,
  };
  delete restored.syncState;

  const { error } = await sb.from('dj_bills').upsert(
    {
      id: restored.id,
      shop_id: params.archive.shopId || DEFAULT_SHOP_ID,
      payload: restored,
      updated_at: now,
      deleted_at: null,
    },
    { onConflict: 'id' }
  );
  if (error) throw new Error(formatSupabaseError(error));

  await recordAdminLog({
    shopId: params.archive.shopId,
    adminEmail: params.adminEmail,
    action: 'BILL_RESTORE',
    targetId: restored.id,
    targetLabel: `${restored.billNo} (${restored.customerName})`,
    reason: params.reason,
    afterJson: restored,
  });
}

export async function fetchBillArchive(limit = 100): Promise<BillArchiveEntry[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('dj_bill_archive')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(formatSupabaseError(error));
  return (data || []).map((r) => ({
    archiveId: r.archive_id,
    shopId: r.shop_id,
    billId: r.bill_id,
    billNo: r.bill_no,
    eventType: r.event_type,
    actorEmail: r.actor_email,
    reason: r.reason || '',
    oldPayload: r.old_payload as BillRecord | null,
    newPayload: r.new_payload as BillRecord | null,
    createdAt: r.created_at,
  }));
}

export async function fetchAdminLogs(limit = 100): Promise<AdminLogEntry[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('dj_admin_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(formatSupabaseError(error));
  return (data || []).map((r) => ({
    id: r.id,
    shopId: r.shop_id,
    adminEmail: r.admin_email,
    action: r.action,
    targetId: r.target_id,
    targetLabel: r.target_label,
    reason: r.reason || '',
    beforeJson: r.before_json,
    afterJson: r.after_json,
    createdAt: r.created_at,
  }));
}

// =============================================================================
// LOCAL BACKUP RESTORE SMART MERGE (Conflict-Free)
// =============================================================================

export function mergeDatabasesConflictFree(
  current: PersistedDatabase,
  incoming: Partial<PersistedDatabase>
): { merged: PersistedDatabase; addedBills: number; addedCustomers: number; newlyAddedBillIds: string[]; newlyAddedCustIds: string[] } {
  const mergeList = <T extends { id: string; updatedAt: string; syncState?: 'pending' | 'synced' }>(
    a: T[],
    b?: T[]
  ) => {
    const map = new Map<string, T>(a.map((x) => [x.id, x]));
    const addedIds: string[] = [];
    for (const item of b || []) {
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, { ...item, syncState: 'pending' });
        addedIds.push(item.id);
      } else if (item.updatedAt > existing.updatedAt) {
        map.set(item.id, { ...item, syncState: 'pending' });
      }
    }
    return { list: Array.from(map.values()), addedIds };
  };

  const billsRes = mergeList(current.bills, incoming.bills);
  const custRes = mergeList(current.customers, incoming.customers);
  const payRes = mergeList(current.payments, incoming.payments);

  const presetMap = new Map(current.presets.map((p) => [p.id, p]));
  for (const p of incoming.presets || []) {
    const existing = presetMap.get(p.id);
    if (!existing || p.updatedAt > existing.updatedAt) presetMap.set(p.id, p);
  }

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
      presets: Array.from(presetMap.values()),
      customers: custRes.list,
      bills: billsRes.list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      payments: payRes.list.sort((a, b) => b.paidAt.localeCompare(a.paidAt)),
    },
    addedBills: billsRes.addedIds.length,
    addedCustomers: custRes.addedIds.length,
    newlyAddedBillIds: billsRes.addedIds,
    newlyAddedCustIds: custRes.addedIds,
  };
}
