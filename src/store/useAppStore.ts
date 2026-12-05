import { create } from 'zustand';
import type {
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
import { fetchLiveIndianMetalRates } from '@/lib/liveRates';
import { getDevicePlatform } from '@/lib/platform';
import { mergeDatabasesConflictFree, runTwoWaySync } from '@/lib/sync/supabaseSync';
import { UI_COPY, type UiLanguage } from '@/lib/i18n';
import { uuidv7 } from '@/lib/uuid';

export type NavTab = 'home' | 'new-bill' | 'bills' | 'customers' | 'reports';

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

  syncNow: (options?: { silent?: boolean; fullPush?: boolean; fullPull?: boolean }) => Promise<void>;
  setCloudAccount: (email: string | null, userId: string | null) => Promise<void>;
  recordBackupLog: (entry: Omit<BackupRecord, 'id' | 'createdAt'>) => Promise<void>;
  getExportDatabase: () => PersistedDatabase;
  restoreMergeDatabase: (incoming: Partial<PersistedDatabase>) => Promise<{ addedBills: number; addedCustomers: number }>;
}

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
    syncMeta: s.syncMeta,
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
    set({
      ready: true,
      shopProfile: db.shopProfile,
      dailyRates: db.dailyRates,
      presets: db.presets,
      customers: db.customers,
      bills: db.bills,
      payments: db.payments,
      outbox: db.outbox,
      backupLogs: db.backupLogs,
      syncMeta: db.syncMeta,
      uiLang: db.shopProfile.defaultInvoiceLang === 'hi' ? 'hi' : 'en',
      syncStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
    });
    // Ensure i18n dictionary is referenced cleanly
    void UI_COPY;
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
    }, 4000);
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
    if (get().syncMeta.cloudEmail && navigator.onLine) {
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
    if (get().syncMeta.cloudEmail && navigator.onLine) {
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
        get().notify(
          `Live Gold, Silver & Platinum rates updated! (USD/INR ₹${live.usdToInr.toFixed(2)})`,
          'success'
        );
      }
    } catch (err) {
      set({ fetchingRates: false });
      if (!silent) {
        get().notify(
          err instanceof Error ? err.message : 'Live rate fetch nahi ho paya — manual rate use kar sakte hain.',
          'error'
        );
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
  },

  deletePreset: async (presetId) => {
    const nextPresets = get().presets.filter((p) => p.id !== presetId);
    set({ presets: nextPresets });
    await persistDatabase(snapshotStateToDb(get()));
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

    // Ensure customer exists cleanly in directory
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
        ? "Estimate Only • Valid for Today's Gold Rate"
        : balancePaise === 0
          ? `Paid (${payload.paymentMode.toUpperCase()}): ${formatRupees(paidPaise)}`
          : paidPaise === 0
            ? `Udhaar (Credit): ${formatRupees(balancePaise)}`
            : `Paid: ${formatRupees(paidPaise)} (${payload.paymentMode.toUpperCase()}) • Udhaar: ${formatRupees(balancePaise)}`;

    // Freeze complete shop + rate snapshot at bill creation time!
    const sp = get().shopProfile;
    const snapshot: BillSnapshot = {
      templateVersion: 1,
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
    };

    // Record initial payment entries (skip for estimates & pure udhaar)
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

    // Trigger immediate live cloud sync if connected & online
    if (get().syncMeta.cloudEmail && navigator.onLine) {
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
      cancelReason: reason.trim() || 'Cancelled by owner',
      cancelledAt: now,
      balancePaise: 0,
      updatedAt: now,
      version: target.version + 1,
    };
    const nextOutbox = enqueue(get().outbox, 'bill', updated.id, updated);
    set({
      bills: get().bills.map((b) => (b.id === billId ? updated : b)),
      outbox: nextOutbox,
    });
    await persistDatabase(snapshotStateToDb(get()));
    if (get().syncMeta.cloudEmail && navigator.onLine) {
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
      notes: (notes || 'Udhaar Payment Received').trim(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
    };

    let nextOutbox = enqueue(get().outbox, 'payment', payment.id, payment);
    let nextBills = get().bills;

    // Apply payment to specific bill, or oldest unpaid bills for this customer
    let remaining = cleanAmt;
    nextBills = nextBills.map((b) => {
      if (remaining <= 0 || b.status !== 'final' || b.balancePaise <= 0) return b;
      const matchesBill = billId ? b.id === billId : customerId ? b.customerId === customerId : b.customerName === customerName;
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
            : `Paid: ${formatRupees(newPaid)} • Balance Udhaar: ${formatRupees(newBal)}`,
        updatedAt: now,
        version: b.version + 1,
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
    if (get().syncMeta.cloudEmail && navigator.onLine) {
      void get().syncNow({ silent: true });
    }
  },

  verifyBillHashChain: async () => {
    // Bills are stored newest-first; validate oldest -> newest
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
    const { silent = false, fullPush = false, fullPull = false } = options;
    if (get().syncStatus === 'syncing') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      set({ syncStatus: 'offline', syncMessage: 'Offline — queued for auto-sync' });
      return;
    }
    set({ syncStatus: 'syncing', syncMessage: 'Syncing...' });
    try {
      const result = await runTwoWaySync(snapshotStateToDb(get()), { fullPush, fullPull });
      const cur = get();
      set({
        shopProfile: result.merged.shopProfile || cur.shopProfile,
        dailyRates: result.merged.dailyRates || cur.dailyRates,
        presets: result.merged.presets || cur.presets,
        customers: result.merged.customers || cur.customers,
        bills: result.merged.bills || cur.bills,
        payments: result.merged.payments || cur.payments,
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
            : `Synced (${result.pushedCount}↑ ${result.pulledCount}↓)`,
      });
      await persistDatabase(snapshotStateToDb(get()));
      if (!silent) {
        if (result.lastError) {
          get().notify(result.lastError, 'error');
        } else {
          get().notify(`Synced (${result.pushedCount} uploaded, ${result.pulledCount} received)`, 'success');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      set({ syncStatus: 'error', syncMessage: msg });
      if (!silent) {
        get().notify(msg, 'error');
      }
    }
  },

  setCloudAccount: async (email, userId) => {
    set((s) => ({
      syncMeta: { ...s.syncMeta, cloudEmail: email, shopUserId: userId },
    }));
    await persistDatabase(snapshotStateToDb(get()));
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
    const { merged, addedBills, addedCustomers } = mergeDatabasesConflictFree(current, incoming);
    set({
      shopProfile: merged.shopProfile,
      dailyRates: merged.dailyRates,
      presets: merged.presets,
      customers: merged.customers,
      bills: merged.bills,
      payments: merged.payments,
      outbox: merged.outbox,
      backupLogs: merged.backupLogs,
      syncMeta: merged.syncMeta,
    });
    await persistDatabase(merged);
    if (get().syncMeta.cloudEmail && navigator.onLine) {
      void get().syncNow({ silent: true, fullPush: true });
    }
    return { addedBills, addedCustomers };
  },
}));
