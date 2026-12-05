import type {
  BackupRecord,
  BillRecord,
  Customer,
  DailyRates,
  ItemPreset,
  PaymentEntry,
  ShopProfile,
  SyncMeta,
  SyncOutboxItem,
} from '@/types/models';
import { DEFAULT_DAILY_RATES, DEFAULT_ITEM_PRESETS, DEFAULT_SHOP_PROFILE } from '@/lib/defaults';
import { isTauriRuntime } from '@/lib/platform';

export interface PersistedDatabase {
  shopProfile: ShopProfile;
  dailyRates: DailyRates;
  presets: ItemPreset[];
  customers: Customer[];
  bills: BillRecord[];
  payments: PaymentEntry[];
  outbox: SyncOutboxItem[];
  backupLogs: BackupRecord[];
  syncMeta: SyncMeta;
}

const DEFAULT_SYNC_META: SyncMeta = {
  lastSyncedAt: null,
  lastBackupAt: null,
  lastPulledAt: null,
  cloudEmail: null,
  shopUserId: null,
  authSession: null,
};

export function createEmptyDatabase(): PersistedDatabase {
  return {
    shopProfile: { ...DEFAULT_SHOP_PROFILE },
    dailyRates: { ...DEFAULT_DAILY_RATES },
    presets: DEFAULT_ITEM_PRESETS.map((p) => ({ ...p })),
    customers: [],
    bills: [],
    payments: [],
    outbox: [],
    backupLogs: [],
    syncMeta: { ...DEFAULT_SYNC_META },
  };
}

// ---------- SQLite (Tauri Windows + Android) ----------

interface TauriSqlDb {
  execute(query: string, bindValues?: unknown[]): Promise<unknown>;
  select<T>(query: string, bindValues?: unknown[]): Promise<T>;
}

let sqliteInstance: TauriSqlDb | null = null;

async function getSqlite(): Promise<TauriSqlDb> {
  if (sqliteInstance) return sqliteInstance;
  const { default: Database } = await import('@tauri-apps/plugin-sql');
  const db = await Database.load('sqlite:deep_jewellers.db');
  await db.execute('PRAGMA journal_mode = WAL');
  await db.execute('PRAGMA synchronous = FULL');
  await db.execute('PRAGMA foreign_keys = ON');
  await db.execute(`
    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS bills (
      id TEXT PRIMARY KEY NOT NULL,
      bill_no TEXT NOT NULL,
      bill_date TEXT NOT NULL,
      customer_id TEXT,
      status TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY NOT NULL,
      bill_id TEXT,
      customer_id TEXT,
      paid_at TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL
    )
  `);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_bills_date ON bills(bill_date DESC)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_bills_cust ON bills(customer_id)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_cust_phone ON customers(phone)`);
  sqliteInstance = db;
  return db;
}

// ---------- IndexedDB (Browser Dev / Preview Mode) ----------

const IDB_NAME = 'deep_jewellers_idb_v1';
const IDB_STORE = 'state';
const IDB_KEY = 'database';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbLoad(): Promise<PersistedDatabase | null> {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as PersistedDatabase) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem(IDB_NAME);
    return raw ? (JSON.parse(raw) as PersistedDatabase) : null;
  }
}

async function idbSave(data: PersistedDatabase): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(data, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(IDB_NAME, JSON.stringify(data));
  }
}

// ---------- Unified Storage API ----------

export async function loadDatabase(): Promise<PersistedDatabase> {
  const defaults = createEmptyDatabase();

  if (isTauriRuntime()) {
    try {
      const db = await getSqlite();
      const kvRows = await db.select<{ key: string; value_json: string }[]>(
        'SELECT key, value_json FROM kv_store'
      );
      const kv = new Map<string, string>(kvRows.map((r) => [r.key, r.value_json]));

      const shopProfile = kv.has('shopProfile')
        ? { ...defaults.shopProfile, ...(JSON.parse(kv.get('shopProfile')!) as ShopProfile) }
        : defaults.shopProfile;
      const dailyRates = kv.has('dailyRates')
        ? { ...defaults.dailyRates, ...(JSON.parse(kv.get('dailyRates')!) as DailyRates) }
        : defaults.dailyRates;
      const presets = kv.has('presets')
        ? (JSON.parse(kv.get('presets')!) as ItemPreset[])
        : defaults.presets;
      const backupLogs = kv.has('backupLogs')
        ? (JSON.parse(kv.get('backupLogs')!) as BackupRecord[])
        : [];
      const syncMeta = kv.has('syncMeta')
        ? { ...DEFAULT_SYNC_META, ...(JSON.parse(kv.get('syncMeta')!) as SyncMeta) }
        : { ...DEFAULT_SYNC_META };

      const custRows = await db.select<{ payload_json: string }[]>(
        'SELECT payload_json FROM customers ORDER BY updated_at DESC'
      );
      const billRows = await db.select<{ payload_json: string }[]>(
        'SELECT payload_json FROM bills ORDER BY bill_date DESC, updated_at DESC'
      );
      const payRows = await db.select<{ payload_json: string }[]>(
        'SELECT payload_json FROM payments ORDER BY paid_at DESC'
      );
      const outboxRows = await db.select<{
        id: string;
        entity_type: SyncOutboxItem['entityType'];
        entity_id: string;
        payload_json: string;
        attempts: number;
        last_error: string | null;
        created_at: string;
      }[]>('SELECT * FROM sync_outbox ORDER BY created_at ASC');

      return {
        shopProfile,
        dailyRates,
        presets,
        customers: custRows.map((r) => JSON.parse(r.payload_json) as Customer),
        bills: billRows.map((r) => JSON.parse(r.payload_json) as BillRecord),
        payments: payRows.map((r) => JSON.parse(r.payload_json) as PaymentEntry),
        outbox: outboxRows.map((r) => ({
          id: r.id,
          entityType: r.entity_type,
          entityId: r.entity_id,
          payloadJson: r.payload_json,
          attempts: r.attempts,
          lastError: r.last_error,
          createdAt: r.created_at,
        })),
        backupLogs,
        syncMeta,
      };
    } catch (err) {
      console.error('SQLite load failed, falling back to IndexedDB:', err);
    }
  }

  const stored = await idbLoad();
  if (!stored) return defaults;
  return {
    ...defaults,
    ...stored,
    shopProfile: { ...defaults.shopProfile, ...stored.shopProfile },
    dailyRates: { ...defaults.dailyRates, ...stored.dailyRates },
    syncMeta: { ...DEFAULT_SYNC_META, ...stored.syncMeta },
    presets: stored.presets?.length ? stored.presets : defaults.presets,
  };
}

async function putKv(db: TauriSqlDb, key: string, value: unknown): Promise<void> {
  await db.execute(
    `INSERT INTO kv_store (key, value_json, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), new Date().toISOString()]
  );
}

export async function persistDatabase(data: PersistedDatabase): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const db = await getSqlite();
      await putKv(db, 'shopProfile', data.shopProfile);
      await putKv(db, 'dailyRates', data.dailyRates);
      await putKv(db, 'presets', data.presets);
      await putKv(db, 'backupLogs', data.backupLogs);
      await putKv(db, 'syncMeta', data.syncMeta);

      const keepCustIds = new Set(data.customers.map((c) => c.id));
      const existingCusts = await db.select<{ id: string }[]>('SELECT id FROM customers');
      for (const row of existingCusts) {
        if (!keepCustIds.has(row.id)) {
          await db.execute('DELETE FROM customers WHERE id = $1', [row.id]);
        }
      }
      for (const c of data.customers) {
        await db.execute(
          `INSERT INTO customers (id, name, phone, payload_json, updated_at, deleted_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             phone = excluded.phone,
             payload_json = excluded.payload_json,
             updated_at = excluded.updated_at,
             deleted_at = excluded.deleted_at`,
          [c.id, c.name, c.phone, JSON.stringify(c), c.updatedAt, c.deletedAt]
        );
      }

      const keepBillIds = new Set(data.bills.map((b) => b.id));
      const existingBills = await db.select<{ id: string }[]>('SELECT id FROM bills');
      for (const row of existingBills) {
        if (!keepBillIds.has(row.id)) {
          await db.execute('DELETE FROM bills WHERE id = $1', [row.id]);
        }
      }
      for (const b of data.bills) {
        await db.execute(
          `INSERT INTO bills (id, bill_no, bill_date, customer_id, status, payload_json, updated_at, deleted_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT(id) DO UPDATE SET
             bill_no = excluded.bill_no,
             bill_date = excluded.bill_date,
             customer_id = excluded.customer_id,
             status = excluded.status,
             payload_json = excluded.payload_json,
             updated_at = excluded.updated_at,
             deleted_at = excluded.deleted_at`,
          [b.id, b.billNo, b.billDate, b.customerId, b.status, JSON.stringify(b), b.updatedAt, b.deletedAt]
        );
      }

      const keepPayIds = new Set(data.payments.map((p) => p.id));
      const existingPays = await db.select<{ id: string }[]>('SELECT id FROM payments');
      for (const row of existingPays) {
        if (!keepPayIds.has(row.id)) {
          await db.execute('DELETE FROM payments WHERE id = $1', [row.id]);
        }
      }
      for (const p of data.payments) {
        await db.execute(
          `INSERT INTO payments (id, bill_id, customer_id, paid_at, payload_json, updated_at, deleted_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT(id) DO UPDATE SET
             bill_id = excluded.bill_id,
             customer_id = excluded.customer_id,
             paid_at = excluded.paid_at,
             payload_json = excluded.payload_json,
             updated_at = excluded.updated_at,
             deleted_at = excluded.deleted_at`,
          [p.id, p.billId, p.customerId, p.paidAt, JSON.stringify(p), p.updatedAt, p.deletedAt]
        );
      }

      await db.execute('DELETE FROM sync_outbox');
      for (const o of data.outbox) {
        await db.execute(
          `INSERT INTO sync_outbox (id, entity_type, entity_id, payload_json, attempts, last_error, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [o.id, o.entityType, o.entityId, o.payloadJson, o.attempts, o.lastError, o.createdAt]
        );
      }
      return;
    } catch (err) {
      console.error('SQLite persist failed, using IndexedDB fallback:', err);
    }
  }

  await idbSave(data);
}
