import { create } from 'zustand';
import type {
  AuthSessionInfo,
  BackupRecord,
  BillItemInput,
  BillRecord,
  BillSnapshot,
  BillType,
  Customer,
  DailyRates,
  GstMode,
  ItemPreset,
  OldGoldInput,
  PaymentEntry,
  PaymentMode,
  ShopProfile,
  SyncMeta,
  SyncOutboxItem,
} from '@/types/models';
import { calculateBill, formatRupees, getFinancialYear } from '@/lib/calc';
import { computeBillHash } from '@/lib/crypto';
import { createEmptyDatabase, loadDatabase, persistDatabase, type PersistedDatabase } from '@/lib/db/storage';
import { type UiLanguage } from '@/lib/i18n';
import { fetchLiveIndianMetalRates } from '@/lib/liveRates';
import { getDevicePlatform } from '@/lib/platform';
import {
  DEFAULT_SHOP_ID,
  fetchCurrentAuthProfile,
  loginWithIdentifier,
  mergeDatabasesConflictFree,
  runTelegramSync,
  signOutCloud,
} from '@/lib/sync/supabaseSync';
import { uuidv7 } from '@/lib/uuid';

export type NavTab = 'home' | 'new-bill' | 'bills' | 'customers' | 'reports' | 'admin';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export interface CreateBillPayload {
  billType: BillType;
  billDate: string;
  supplyDate: string;
  placeOfSupply: string;
  gstMode: GstMode;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerKyc: string;
  items: BillItemInput[];
  oldItems: OldGoldInput[];
  billOtherChargePaise: number;
  discountPaise: number;
  paymentMode: PaymentMode;
  paidPaise: number;
  splitBreakdown?: { mode: 'cash' | 'upi' | 'bank' | 'card'; amountPaise: number; reference?: string }[];
  notes: string;
}

interface AppState {
  ready: boolean;
  authSession: AuthSessionInfo | null;
  activeTab: NavTab;
  uiLang: UiLanguage;
  shopProfile: ShopProfile;
  dailyRates: DailyRates;
  presets: ItemPreset[];
  customers: Customer[];
  bills: BillRecord[];
  payments: PaymentEntry[];
  outbox: SyncOutboxItem[];
  backupLogs: BackupRecord[];
  syncMeta: SyncMeta;

  syncStatus: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  syncMessage: string;
  fetchingRates: boolean;
  previewBillId: string | null;
  settingsUnlockedUntil: number;
  toasts: ToastMessage[];

  init: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<AuthSessionInfo>;
  signOut: () => Promise<void>;
  setActiveTab: (tab: NavTab) => void;
  setUiLang: (lang: UiLanguage) => void;
  setPreviewBillId: (billId: string | null) => void;
  unlockSettings: () => void;
  lockSettings: () => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  updateShopProfile: (patch: Partial<ShopProfile>) => Promise<void>;
  updateDailyRates: (patch: Partial<DailyRates>) => Promise<void>;
  fetchLiveRatesNow: (silent?: boolean, overrideDutyPct?: number) => Promise<void>;
  savePreset: (preset: Omit<ItemPreset, 'updatedAt'>) => Promise<void>;
  deletePreset: (presetId: string) => Promise<void>;
  upsertCustomer: (cust: Partial<Customer> & { name: string }) => Promise<Customer>;
  createBill: (payload: CreateBillPayload) => Promise<BillRecord>;
  convertEstimateToInvoice: (estimateId: string) => Promise<BillRecord | null>;
  cancelBill: (billId: string, reason: string) => Promise<void>;
  recordPayment: (params: {
    billId: string | null;
    customerId: string | null;
    customerName: string;
    mode: 'cash' | 'upi' | 'bank' | 'card';
    amountPaise: number;
    reference?: string;
    notes?: string;
  }) => Promise<void>;
  verifyBillHashChain: () => Promise<{ valid: boolean; checked: number; brokenBillNos: string[] }>;

  syncNow: (options?: { silent?: boolean }) => Promise<void>;
  recordBackupLog: (entry: Omit<BackupRecord, 'id' | 'createdAt'>) => Promise<void>;
  getExportDatabase: () => PersistedDatabase;
  restoreMergeDatabase: (
    incoming: Partial<PersistedDatabase>
  ) => Promise<{ addedBills: number; addedCustomers: number }>;
}

// Strict in-flight mutex outside React state to guarantee ZERO overlapping or looping syncs
let syncMutex = false;

function snapshotStateToDb(s: AppState): PersistedDatabase {
  return {
    shopProfile: s.shopProfile,
    dailyRates: s.dailyRates,
    presets: s.presets,
    customers: s.customers,
    bills: s.bills,
    payments: s.payments,
    outbox: s.outbox,
    backupLogs: s.backupLogs,
    syncMeta: {
      ...s.syncMeta,
      authSession: s.authSession,
      cloudEmail: s.authSession?.email || null,
      shopUserId: s.authSession?.userId || null,
    },
  };
}

function enqueue(
  outbox: SyncOutboxItem[],
  entityType: SyncOutboxItem['entityType'],
  entityId: string,
  payload: unknown
): SyncOutboxItem[] {
  const filtered = outbox.filter((o) => !(o.entityType === entityType && o.entityId === entityId));
  return [
    ...filtered,
    {
      id: uuidv7(),
      entityType,
      entityId,
      payloadJson: JSON.stringify(payload),
      attempts: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
    },
  ];
}

function computeNextBillNo(
  bills: BillRecord[],
  profile: ShopProfile,
  billType: BillType,
  fyYear: string
): string {
  const platform = getDevicePlatform();
  const prefix =
    billType === 'estimate'
      ? profile.estimatePrefix || 'EST'
      : platform === 'android'
        ? profile.invoicePrefixMobile || 'DJ-M'
        : profile.invoicePrefixWin || 'DJ';

  const seriesPrefix = `${prefix}/${fyYear}/`;
  let maxSeq = 0;
  for (const b of bills) {
    if (b.billNo.startsWith(seriesPrefix)) {
      const seq = parseInt(b.billNo.slice(seriesPrefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${seriesPrefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

const empty = createEmptyDatabase();

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  authSession: null,
  activeTab: 'home',
  uiLang: 'en',
  shopProfile: empty.shopProfile,
  dailyRates: empty.dailyRates,
  presets: empty.presets,
  customers: empty.customers,
  bills: empty.bills,
  payments: empty.payments,
  outbox: empty.outbox,
  backupLogs: empty.backupLogs,
  syncMeta: empty.syncMeta,

  syncStatus: typeof navigator !== 'undefined' && navigator.onLine ? 'idle' : 'offline',
  syncMessage: '',
  fetchingRates: false,
  previewBillId: null,
  settingsUnlockedUntil: 0,
  toasts: [],

  init: async () => {
    const db = await loadDatabase();
    let activeAuth: AuthSessionInfo | null = db.syncMeta.authSession || null;

    // If online, refresh auth profile & role cleanly from Supabase (offline grace keeps cached session!)
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const liveProfile = await fetchCurrentAuthProfile();
        if (liveProfile) {
          if (!liveProfile.isActive) {
            await signOutCloud();
            activeAuth = null;
          } else {
            activeAuth = liveProfile;
          }
        }
      } catch {
        // Keep cached offline session if network hiccups
      }
    }

    set({
      ready: true,
      authSession: activeAuth,
      shopProfile: db.shopProfile,
      dailyRates: db.dailyRates,
      presets: db.presets,
      customers: db.customers,
      bills: db.bills,
      payments: db.payments,
      outbox: db.outbox,
      backupLogs: db.backupLogs,
      syncMeta: {
        ...db.syncMeta,
        authSession: activeAuth,
        cloudEmail: activeAuth?.email || null,
        shopUserId: activeAuth?.userId || null,
      },
      uiLang: db.shopProfile.defaultInvoiceLang === 'hi' ? 'hi' : 'en',
      syncStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
    });

    if (activeAuth) {
      await persistDatabase(snapshotStateToDb(get()));
    }
  },

  signIn: async (identifier, password) => {
    const profile = await loginWithIdentifier(identifier, password);
    set((s) => ({
      authSession: profile,
      activeTab: 'home',
      syncMeta: {
        ...s.syncMeta,
        authSession: profile,
        cloudEmail: profile.email,
        shopUserId: profile.userId,
      },
    }));
    await persistDatabase(snapshotStateToDb(get()));
    // Immediately reconcile cleanly with Supabase truth (ZERO zombie push of old cached data!)
    await get().syncNow({ silent: true });
    return profile;
  },

  signOut: async () => {
    await signOutCloud();
    const fresh = createEmptyDatabase();
    set({
      authSession: null,
      activeTab: 'home',
      bills: [],
      customers: [],
      payments: [],
      outbox: [],
      shopProfile: fresh.shopProfile,
      dailyRates: fresh.dailyRates,
      presets: fresh.presets,
      syncMeta: fresh.syncMeta,
      syncStatus: 'idle',
      syncMessage: '',
      previewBillId: null,
      settingsUnlockedUntil: 0,
    });
    await persistDatabase(fresh);
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setUiLang: (lang) => set({ uiLang: lang }),
  setPreviewBillId: (billId) => set({ previewBillId: billId }),
  unlockSettings: () => set({ settingsUnlockedUntil: Date.now() + 15 * 60 * 1000 }),
  lockSettings: () => set({ settingsUnlockedUntil: 0 }),

  notify: (text, tone = 'info') => {
    const id = uuidv7();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  updateShopProfile: async (patch) => {
    const updated: ShopProfile = {
      ...get().shopProfile,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextOutbox = enqueue(get().outbox, 'shop_profile', updated.id, updated);
    set({ shopProfile: updated, outbox: nextOutbox });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  updateDailyRates: async (patch) => {
    const updated: DailyRates = {
      ...get().dailyRates,
      ...patch,
      source: patch.source ?? 'manual',
      updatedAt: new Date().toISOString(),
    };
    const nextOutbox = enqueue(get().outbox, 'daily_rates', updated.id, updated);
    set({ dailyRates: updated, outbox: nextOutbox });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  fetchLiveRatesNow: async (silent = false, overrideDutyPct) => {
    if (get().fetchingRates) return;
    set({ fetchingRates: true });
    try {
      const dutyPct = overrideDutyPct ?? get().dailyRates.indiaDutyPct ?? 6;
      const live = await fetchLiveIndianMetalRates(dutyPct);
      const updated: DailyRates = {
        ...get().dailyRates,
        gold24kPaise: live.gold24kPaise,
        gold22kPaise: live.gold22kPaise,
        gold18kPaise: live.gold18kPaise,
        silver999Paise: live.silver999Paise,
        silver925Paise: live.silver925Paise,
        platinum950Paise: live.platinum950Paise,
        indiaDutyPct: dutyPct,
        source: 'live',
        liveFetchedAt: live.fetchedAt,
        updatedAt: live.fetchedAt,
      };
      const nextOutbox = enqueue(get().outbox, 'daily_rates', updated.id, updated);
      set({ dailyRates: updated, outbox: nextOutbox, fetchingRates: false });
      await persistDatabase(snapshotStateToDb(get()));
      if (!silent) {
        get().notify(`Live bullion rates updated (USD/INR ₹${live.usdToInr.toFixed(2)}).`, 'success');
      }
    } catch (err) {
      set({ fetchingRates: false });
      if (!silent) {
        get().notify(err instanceof Error ? err.message : 'Unable to fetch live rates.', 'error');
      }
    }
  },

  savePreset: async (preset) => {
    const full: ItemPreset = { ...preset, updatedAt: new Date().toISOString() };
    const existing = get().presets;
    const idx = existing.findIndex((p) => p.id === full.id);
    const nextPresets = idx >= 0 ? existing.map((p) => (p.id === full.id ? full : p)) : [...existing, full];
    const nextOutbox = enqueue(get().outbox, 'preset', full.id, full);
    set({ presets: nextPresets, outbox: nextOutbox });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  deletePreset: async (presetId) => {
    const target = get().presets.find((p) => p.id === presetId);
    const nextPresets = get().presets.filter((p) => p.id !== presetId);
    let nextOutbox = get().outbox;
    if (target) {
      nextOutbox = enqueue(nextOutbox, 'preset', target.id, {
        ...target,
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
    set({ presets: nextPresets, outbox: nextOutbox });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  upsertCustomer: async (custInput) => {
    const now = new Date().toISOString();
    const cleanName = custInput.name.trim();
    const cleanPhone = (custInput.phone || '').trim();
    const existing = get().customers.find(
      (c) =>
        !c.deletedAt &&
        ((custInput.id && c.id === custInput.id) ||
          (cleanPhone && c.phone === cleanPhone) ||
          (c.name.toLowerCase() === cleanName.toLowerCase() && (!cleanPhone || !c.phone)))
    );

    let saved: Customer;
    let nextCustomers: Customer[];
    if (existing) {
      saved = {
        ...existing,
        name: cleanName || existing.name,
        phone: cleanPhone || existing.phone,
        address: custInput.address?.trim() ?? existing.address,
        aadhaarPan: custInput.aadhaarPan?.trim() ?? existing.aadhaarPan,
        gstin: custInput.gstin?.trim() ?? existing.gstin,
        notes: custInput.notes?.trim() ?? existing.notes,
        updatedAt: now,
        version: existing.version + 1,
        syncState: 'pending',
      };
      nextCustomers = get().customers.map((c) => (c.id === saved.id ? saved : c));
    } else {
      saved = {
        id: custInput.id || uuidv7(),
        name: cleanName,
        phone: cleanPhone,
        address: (custInput.address || '').trim(),
        aadhaarPan: (custInput.aadhaarPan || '').trim(),
        gstin: (custInput.gstin || '').trim(),
        notes: (custInput.notes || '').trim(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        version: 1,
        syncState: 'pending',
      };
      nextCustomers = [saved, ...get().customers];
    }

    const nextOutbox = enqueue(get().outbox, 'customer', saved.id, saved);
    set({ customers: nextCustomers, outbox: nextOutbox });
    await persistDatabase(snapshotStateToDb(get()));
    return saved;
  },

  createBill: async (payload) => {
    const state = get();
    const now = new Date().toISOString();
    const fyYear = getFinancialYear(payload.billDate);
    const billNo = computeNextBillNo(state.bills, state.shopProfile, payload.billType, fyYear);

    let customerId = payload.customerId;
    const cleanCustomerName = payload.customerName.trim() || 'Walk-in Customer';
    if (cleanCustomerName !== 'Walk-in Customer') {
      const cust = await get().upsertCustomer({
        id: customerId || undefined,
        name: cleanCustomerName,
        phone: payload.customerPhone,
        address: payload.customerAddress,
        aadhaarPan: payload.customerKyc,
      });
      customerId = cust.id;
    }

    const calc = calculateBill({
      items: payload.items,
      oldItems: payload.oldItems,
      billOtherChargePaise: payload.billOtherChargePaise,
      discountPaise: payload.discountPaise,
      gstMode: payload.gstMode,
      billType: payload.billType,
    });

    const netPayable = Math.max(0, calc.netPayablePaise);
    const paidPaise =
      payload.billType === 'estimate'
        ? 0
        : payload.paymentMode === 'udhaar'
          ? 0
          : Math.min(netPayable, Math.max(0, Math.round(payload.paidPaise)));
    const balancePaise = payload.billType === 'estimate' ? 0 : Math.max(0, netPayable - paidPaise);

    const paymentSummary =
      payload.billType === 'estimate'
        ? "Estimate Only • Valid for Today's Rate"
        : balancePaise === 0
          ? `Paid (${payload.paymentMode.toUpperCase()}): ${formatRupees(paidPaise)}`
          : paidPaise === 0
            ? `Udhaar (Credit): ${formatRupees(balancePaise)}`
            : `Paid: ${formatRupees(paidPaise)} • Due: ${formatRupees(balancePaise)}`;

    const sp = get().shopProfile;
    const snapshot: BillSnapshot = {
      templateVersion: 2,
      shop: {
        shopName: sp.shopName,
        subtitle: sp.subtitle,
        tagline: sp.tagline,
        addressLine1: sp.addressLine1,
        addressLine2: sp.addressLine2,
        city: sp.city,
        stateName: sp.stateName,
        stateCode: sp.stateCode,
        pincode: sp.pincode,
        phone: sp.phone,
        gstin: sp.gstin,
        bisLicense: sp.bisLicense,
        bankName: sp.bankName,
        bankAccountNo: sp.bankAccountNo,
        bankIfsc: sp.bankIfsc,
        upiId: sp.upiId,
        showUpiQr: sp.showUpiQr,
        signatureMode: sp.signatureMode,
        signatureDataUrl: sp.signatureDataUrl,
        terms: [...sp.terms],
      },
      ratesUsed: { ...get().dailyRates },
    };

    const id = uuidv7();
    const prevHash = get().bills[0]?.billHash || 'GENESIS';
    const billHash = await computeBillHash({
      prevHash,
      id,
      billNo,
      billDate: payload.billDate,
      customerName: cleanCustomerName,
      taxablePaise: calc.taxablePaise,
      cgstPaise: calc.cgstPaise,
      sgstPaise: calc.sgstPaise,
      igstPaise: calc.igstPaise,
      invoiceTotalPaise: calc.invoiceTotalPaise,
      netPayablePaise: calc.netPayablePaise,
    });

    const bill: BillRecord = {
      id,
      billNo,
      fyYear,
      billType: payload.billType,
      devicePlatform: getDevicePlatform(),
      customerId,
      customerName: cleanCustomerName,
      customerPhone: payload.customerPhone.trim(),
      customerAddress: payload.customerAddress.trim(),
      customerKyc: payload.customerKyc.trim(),
      billDate: payload.billDate,
      supplyDate: payload.supplyDate || payload.billDate,
      placeOfSupply: payload.placeOfSupply || `${sp.city}, ${sp.stateName} (${sp.stateCode})`,
      gstMode: payload.billType === 'estimate' ? 'none' : payload.gstMode,
      items: calc.items,
      oldItems: calc.oldItems,
      itemsSubtotalPaise: calc.itemsSubtotalPaise,
      billOtherChargePaise: calc.billOtherChargePaise,
      discountPaise: calc.discountPaise,
      taxablePaise: calc.taxablePaise,
      cgstBp: calc.cgstBp,
      sgstBp: calc.sgstBp,
      igstBp: calc.igstBp,
      cgstPaise: calc.cgstPaise,
      sgstPaise: calc.sgstPaise,
      igstPaise: calc.igstPaise,
      roundOffPaise: calc.roundOffPaise,
      invoiceTotalPaise: calc.invoiceTotalPaise,
      oldGoldTotalPaise: calc.oldGoldTotalPaise,
      netPayablePaise: calc.netPayablePaise,
      paidPaise,
      balancePaise,
      paymentMode: payload.paymentMode,
      paymentSummary,
      notes: payload.notes.trim(),
      status: 'final',
      cancelReason: '',
      cancelledAt: null,
      snapshot,
      prevHash,
      billHash,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
      syncState: 'pending',
    };

    const newPayments: PaymentEntry[] = [];
    if (payload.billType !== 'estimate' && paidPaise > 0) {
      if (payload.paymentMode === 'split' && payload.splitBreakdown?.length) {
        for (const spPart of payload.splitBreakdown) {
          if (spPart.amountPaise > 0) {
            newPayments.push({
              id: uuidv7(),
              billId: bill.id,
              customerId,
              customerName: cleanCustomerName,
              mode: spPart.mode,
              amountPaise: spPart.amountPaise,
              reference: spPart.reference || '',
              paidAt: now,
              notes: `Bill ${billNo}`,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              version: 1,
              syncState: 'pending',
            });
          }
        }
      } else {
        const payMode: PaymentEntry['mode'] =
          payload.paymentMode === 'upi' || payload.paymentMode === 'bank' || payload.paymentMode === 'card'
            ? payload.paymentMode
            : 'cash';
        newPayments.push({
          id: uuidv7(),
          billId: bill.id,
          customerId,
          customerName: cleanCustomerName,
          mode: payMode,
          amountPaise: paidPaise,
          reference: '',
          paidAt: now,
          notes: `Bill ${billNo}`,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncState: 'pending',
        });
      }
    }

    let nextOutbox = enqueue(get().outbox, 'bill', bill.id, bill);
    for (const p of newPayments) {
      nextOutbox = enqueue(nextOutbox, 'payment', p.id, p);
    }

    set({
      bills: [bill, ...get().bills],
      payments: [...newPayments, ...get().payments],
      outbox: nextOutbox,
      previewBillId: bill.id,
    });
    await persistDatabase(snapshotStateToDb(get()));

    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
    return bill;
  },

  convertEstimateToInvoice: async (estimateId) => {
    const est = get().bills.find((b) => b.id === estimateId && b.billType === 'estimate');
    if (!est) return null;
    const today = new Date().toISOString().slice(0, 10);
    return get().createBill({
      billType: 'invoice',
      billDate: today,
      supplyDate: today,
      placeOfSupply: est.placeOfSupply,
      gstMode: 'cgst_sgst_3',
      customerId: est.customerId,
      customerName: est.customerName,
      customerPhone: est.customerPhone,
      customerAddress: est.customerAddress,
      customerKyc: est.customerKyc,
      items: est.items.map((i) => ({ ...i, id: uuidv7() })),
      oldItems: est.oldItems.map((o) => ({ ...o, id: uuidv7() })),
      billOtherChargePaise: est.billOtherChargePaise,
      discountPaise: est.discountPaise,
      paymentMode: 'cash',
      paidPaise: est.netPayablePaise,
      notes: `Converted from ${est.billNo}`,
    });
  },

  cancelBill: async (billId, reason) => {
    const now = new Date().toISOString();
    const target = get().bills.find((b) => b.id === billId);
    if (!target || target.status === 'cancelled') return;

    const updated: BillRecord = {
      ...target,
      status: 'cancelled',
      cancelReason: reason.trim() || 'Cancelled',
      cancelledAt: now,
      balancePaise: 0,
      updatedAt: now,
      version: target.version + 1,
      syncState: 'pending',
    };
    const nextOutbox = enqueue(get().outbox, 'bill', updated.id, updated);
    set({
      bills: get().bills.map((b) => (b.id === billId ? updated : b)),
      outbox: nextOutbox,
    });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  recordPayment: async ({ billId, customerId, customerName, mode, amountPaise, reference, notes }) => {
    const cleanAmt = Math.max(0, Math.round(amountPaise));
    if (cleanAmt <= 0) return;
    const now = new Date().toISOString();

    const payment: PaymentEntry = {
      id: uuidv7(),
      billId,
      customerId,
      customerName,
      mode,
      amountPaise: cleanAmt,
      reference: (reference || '').trim(),
      paidAt: now,
      notes: (notes || 'Ledger Payment').trim(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
      syncState: 'pending',
    };

    let nextOutbox = enqueue(get().outbox, 'payment', payment.id, payment);
    let remaining = cleanAmt;
    const nextBills = get().bills.map((b) => {
      if (remaining <= 0 || b.status !== 'final' || b.balancePaise <= 0) return b;
      const matchesBill = billId
        ? b.id === billId
        : customerId
          ? b.customerId === customerId
          : b.customerName === customerName;
      if (!matchesBill) return b;
      const apply = Math.min(remaining, b.balancePaise);
      remaining -= apply;
      const newPaid = b.paidPaise + apply;
      const newBal = Math.max(0, b.balancePaise - apply);
      const updatedBill: BillRecord = {
        ...b,
        paidPaise: newPaid,
        balancePaise: newBal,
        paymentSummary:
          newBal === 0
            ? `Paid Full: ${formatRupees(newPaid)}`
            : `Paid: ${formatRupees(newPaid)} • Due: ${formatRupees(newBal)}`,
        updatedAt: now,
        version: b.version + 1,
        syncState: 'pending',
      };
      nextOutbox = enqueue(nextOutbox, 'bill', updatedBill.id, updatedBill);
      return updatedBill;
    });

    set({
      payments: [payment, ...get().payments],
      bills: nextBills,
      outbox: nextOutbox,
    });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  verifyBillHashChain: async () => {
    const ordered = [...get().bills].reverse();
    const brokenBillNos: string[] = [];
    for (const b of ordered) {
      const expected = await computeBillHash({
        prevHash: b.prevHash,
        id: b.id,
        billNo: b.billNo,
        billDate: b.billDate,
        customerName: b.customerName,
        taxablePaise: b.taxablePaise,
        cgstPaise: b.cgstPaise,
        sgstPaise: b.sgstPaise,
        igstPaise: b.igstPaise,
        invoiceTotalPaise: b.invoiceTotalPaise,
        netPayablePaise: b.netPayablePaise,
      });
      if (expected !== b.billHash) {
        brokenBillNos.push(b.billNo);
      }
    }
    return { valid: brokenBillNos.length === 0, checked: ordered.length, brokenBillNos };
  },

  syncNow: async (options = {}) => {
    const { silent = false } = options;
    if (syncMutex || !get().authSession) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      set({ syncStatus: 'offline', syncMessage: 'Offline — waiting for internet' });
      return;
    }

    syncMutex = true;
    set({ syncStatus: 'syncing', syncMessage: 'Syncing...' });
    try {
      const shopId = get().authSession?.shopId || DEFAULT_SHOP_ID;
      const result = await runTelegramSync(snapshotStateToDb(get()), shopId);
      const cur = get();
      set({
        shopProfile: result.reconciled.shopProfile || cur.shopProfile,
        dailyRates: result.reconciled.dailyRates || cur.dailyRates,
        presets: result.reconciled.presets || cur.presets,
        customers: result.reconciled.customers,
        bills: result.reconciled.bills,
        payments: result.reconciled.payments,
        outbox: result.remainingOutbox,
        syncMeta: {
          ...cur.syncMeta,
          lastSyncedAt: result.syncedAt,
          lastPulledAt: result.syncedAt,
        },
        syncStatus: result.remainingOutbox.length ? 'error' : 'synced',
        syncMessage: result.lastError
          ? result.lastError
          : result.remainingOutbox.length
            ? `${result.remainingOutbox.length} pending`
            : 'Synced',
      });
      await persistDatabase(snapshotStateToDb(get()));
      if (!silent) {
        if (result.lastError) {
          get().notify(result.lastError, 'error');
        } else {
          get().notify(`Synced (${result.pushedCount} sent • ${result.reconciled.bills.length} live bills).`, 'success');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      if (msg.includes('suspended') || msg.includes('Session expired')) {
        await get().signOut();
      }
      set({ syncStatus: 'error', syncMessage: msg });
      if (!silent) get().notify(msg, 'error');
    } finally {
      syncMutex = false;
    }
  },

  recordBackupLog: async (entry) => {
    const now = new Date().toISOString();
    const log: BackupRecord = { id: uuidv7(), ...entry, createdAt: now };
    set((s) => ({
      backupLogs: [log, ...s.backupLogs].slice(0, 40),
      syncMeta: { ...s.syncMeta, lastBackupAt: now },
    }));
    await persistDatabase(snapshotStateToDb(get()));
  },

  getExportDatabase: () => snapshotStateToDb(get()),

  restoreMergeDatabase: async (incoming) => {
    const current = snapshotStateToDb(get());
    const { merged, addedBills, addedCustomers, newlyAddedBillIds, newlyAddedCustIds } =
      mergeDatabasesConflictFree(current, incoming);

    let nextOutbox = merged.outbox;
    for (const id of newlyAddedBillIds) {
      const bill = merged.bills.find((b) => b.id === id);
      if (bill) nextOutbox = enqueue(nextOutbox, 'bill', bill.id, bill);
    }
    for (const id of newlyAddedCustIds) {
      const cust = merged.customers.find((c) => c.id === id);
      if (cust) nextOutbox = enqueue(nextOutbox, 'customer', cust.id, cust);
    }

    const finalDb: PersistedDatabase = { ...merged, outbox: nextOutbox };
    set({
      shopProfile: finalDb.shopProfile,
      dailyRates: finalDb.dailyRates,
      presets: finalDb.presets,
      customers: finalDb.customers,
      bills: finalDb.bills,
      payments: finalDb.payments,
      outbox: finalDb.outbox,
      backupLogs: finalDb.backupLogs,
      syncMeta: finalDb.syncMeta,
    });
    await persistDatabase(finalDb);
    if (get().authSession && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
    return { addedBills, addedCustomers };
  },
}));
