export type RateUnit = '10gm' | '1gm' | '1kg' | 'pcs';
export type MetalType = 'gold' | 'silver' | 'platinum' | 'other';
export type MakingMode = 'fixed' | 'per_gm' | 'percent';
export type GstMode = 'cgst_sgst_3' | 'igst_3' | 'jobwork_5' | 'none';
export type BillType = 'invoice' | 'estimate' | 'jobwork';
export type PaymentMode = 'cash' | 'upi' | 'bank' | 'card' | 'udhaar' | 'split';
export type PaperSize = 'a4' | 'a5' | 'a4_2up';
export type PrintTheme = 'gold' | 'bw';
export type AppLang = 'en' | 'hi' | 'bilingual';
export type DevicePlatform = 'windows' | 'android' | 'web';
export type UserRole = 'super_admin' | 'shop_owner';
export type RowSyncState = 'pending' | 'synced';

export interface AuthSessionInfo {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string;
  isActive: boolean;
}

export interface ShopUserProfile {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillArchiveEntry {
  archiveId: number;
  shopId: string;
  billId: string;
  billNo: string;
  eventType: string;
  actorEmail: string;
  reason: string;
  oldPayload: BillRecord | null;
  newPayload: BillRecord | null;
  createdAt: string;
}

export interface AdminLogEntry {
  id: number;
  shopId: string;
  adminEmail: string;
  action: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: string;
}

export interface ShopProfile {
  id: string;
  shopName: string;
  subtitle: string;
  tagline: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  stateName: string;
  stateCode: string;
  pincode: string;
  phone: string;
  gstin: string;
  bisLicense: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  upiId: string;
  showUpiQr: boolean;
  signatureMode: 'manual' | 'digital';
  signatureDataUrl: string;
  terms: string[];
  defaultPaperSize: PaperSize;
  defaultPrintTheme: PrintTheme;
  defaultInvoiceLang: AppLang;
  showWatermark: boolean;
  showCopyTag: boolean;
  invoicePrefixWin: string;
  invoicePrefixMobile: string;
  estimatePrefix: string;
  ownerPinHash: string;
  ownerPinSalt: string;
  updatedAt: string;
}

export interface DailyRates {
  id: string;
  gold24kPaise: number; // per 10 gm
  gold22kPaise: number; // per 10 gm
  gold18kPaise: number; // per 10 gm
  silver999Paise: number; // per 1 kg
  silver925Paise: number; // per 10 gm
  platinum950Paise: number; // per 10 gm
  autoFetchOnline: boolean;
  indiaDutyPct: number; // e.g. 6% Indian import duty / local bullion spread
  source: 'live' | 'manual';
  liveFetchedAt: string | null;
  updatedAt: string;
}

export interface ItemPreset {
  id: string;
  name: string;
  hsn: string;
  metal: MetalType;
  defaultPurity: string;
  defaultUnit: RateUnit;
  active: boolean;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  aadhaarPan: string;
  gstin: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  version: number;
  syncState?: RowSyncState;
}

export interface BillItemInput {
  id: string;
  description: string;
  hsn: string;
  metal: MetalType;
  purity: string;
  huid: string;
  grossMg: number;
  stoneMg: number;
  netMg: number;
  pcsCount: number;
  ratePaise: number;
  rateUnit: RateUnit;
  makingMode: MakingMode;
  makingValue: number; // fixed: paise, per_gm: paise/gm, percent: basis points (e.g. 1200 = 12%)
}

export interface ComputedBillItem extends BillItemInput {
  sno: number;
  metalValuePaise: number;
  itemMakingPaise: number;
  lineTotalPaise: number;
}

export interface OldGoldInput {
  id: string;
  metal: 'gold' | 'silver';
  description: string;
  grossMg: number;
  touchBp: number; // basis points: 8500 = 85.00%
  ratePaise: number;
  rateUnit: RateUnit;
}

export interface ComputedOldGoldItem extends OldGoldInput {
  fineMg: number;
  valuePaise: number;
}

export interface BillCalculationResult {
  items: ComputedBillItem[];
  oldItems: ComputedOldGoldItem[];
  itemsSubtotalPaise: number;
  itemsMakingPaise: number;
  billOtherChargePaise: number;
  totalMakingPaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstBp: number;
  sgstBp: number;
  igstBp: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  rawInvoiceTotalPaise: number;
  roundOffPaise: number;
  invoiceTotalPaise: number; // Rounded to nearest ₹1 (multiple of 100 paise)
  oldGoldTotalPaise: number;
  netPayablePaise: number;
}

export interface PaymentEntry {
  id: string;
  billId: string | null;
  customerId: string | null;
  customerName: string;
  mode: 'cash' | 'upi' | 'bank' | 'card';
  amountPaise: number;
  reference: string;
  paidAt: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  version: number;
  syncState?: RowSyncState;
}

export interface BillSnapshot {
  templateVersion: number;
  shop: {
    shopName: string;
    subtitle: string;
    tagline: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    stateName: string;
    stateCode: string;
    pincode: string;
    phone: string;
    gstin: string;
    bisLicense: string;
    bankName: string;
    bankAccountNo: string;
    bankIfsc: string;
    upiId: string;
    showUpiQr: boolean;
    signatureMode: 'manual' | 'digital';
    signatureDataUrl: string;
    terms: string[];
  };
  ratesUsed: DailyRates;
}

export interface BillRecord {
  id: string;
  billNo: string;
  fyYear: string;
  billType: BillType;
  devicePlatform: DevicePlatform;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerKyc: string;
  billDate: string; // YYYY-MM-DD
  supplyDate: string;
  placeOfSupply: string;
  gstMode: GstMode;
  items: ComputedBillItem[];
  oldItems: ComputedOldGoldItem[];
  itemsSubtotalPaise: number;
  billOtherChargePaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstBp: number;
  sgstBp: number;
  igstBp: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  roundOffPaise: number;
  invoiceTotalPaise: number;
  oldGoldTotalPaise: number;
  netPayablePaise: number;
  paidPaise: number;
  balancePaise: number;
  paymentMode: PaymentMode;
  paymentSummary: string;
  notes: string;
  status: 'final' | 'cancelled';
  cancelReason: string;
  cancelledAt: string | null;
  snapshot: BillSnapshot;
  prevHash: string;
  billHash: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  version: number;
  syncState?: RowSyncState;
}

export interface SyncOutboxItem {
  id: string;
  entityType: 'shop_profile' | 'daily_rates' | 'preset' | 'customer' | 'bill' | 'payment';
  entityId: string;
  payloadJson: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  target: 'cloud' | 'local';
  fileName: string;
  sizeBytes: number;
  checksum: string;
  createdAt: string;
}

export interface SyncMeta {
  lastSyncedAt: string | null;
  lastBackupAt: string | null;
  lastPulledAt: string | null;
  cloudEmail: string | null;
  shopUserId: string | null;
  authSession: AuthSessionInfo | null;
}
