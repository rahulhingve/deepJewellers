import type { DailyRates, ItemPreset, ShopProfile } from '@/types/models';

export const INDIAN_STATES: { code: string; name: string }[] = [
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '20', name: 'Jharkhand' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '24', name: 'Gujarat' },
  { code: '08', name: 'Rajasthan' },
  { code: '06', name: 'Haryana' },
  { code: '03', name: 'Punjab' },
  { code: '05', name: 'Uttarakhand' },
  { code: '19', name: 'West Bengal' },
  { code: '21', name: 'Odisha' },
  { code: '29', name: 'Karnataka' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '32', name: 'Kerala' },
  { code: '18', name: 'Assam' },
];

export const PURITY_OPTIONS: string[] = [
  '',
  'Gold 22K (916 Hallmark)',
  'Gold 18K (750)',
  'Gold 24K (999)',
  'Gold 20K (833)',
  'Gold 14K (585)',
  'Silver 999 (Fine)',
  'Silver 925 (Sterling)',
  'Silver 800',
  'Platinum 950',
];

export const HSN_OPTIONS: { code: string; label: string }[] = [
  { code: '7113', label: '7113 — Gold / Silver Jewellery' },
  { code: '7114', label: '7114 — Silver Utensils / Articles' },
  { code: '7118', label: '7118 — Gold / Silver Coins' },
  { code: '7102', label: '7102 — Diamonds' },
  { code: '9988', label: '9988 — Job Work / Repair / Polish' },
];

export const DEFAULT_SHOP_PROFILE: ShopProfile = {
  id: 'default-shop-profile',
  shopName: 'M/s. Deep Jewellers',
  subtitle: 'Ornaments',
  tagline: 'TRUST | PURITY | ETERNITY',
  addressLine1: 'Ramgarh – Sonbhadra (U.P.)',
  addressLine2: '',
  city: 'Sonbhadra',
  stateName: 'Uttar Pradesh',
  stateCode: '09',
  pincode: '',
  phone: '',
  gstin: '',
  bisLicense: '',
  bankName: '',
  bankAccountNo: '',
  bankIfsc: '',
  upiId: '',
  showUpiQr: true,
  signatureMode: 'manual',
  signatureDataUrl: '',
  terms: [
    'E. & O.E. Goods checked and received in good condition.',
    'All disputes are subject to Sonbhadra Jurisdiction.',
  ],
  defaultPaperSize: 'a4',
  defaultPrintTheme: 'gold',
  defaultInvoiceLang: 'bilingual',
  showWatermark: true,
  showCopyTag: true,
  invoicePrefixWin: 'DJ',
  invoicePrefixMobile: 'DJ-M',
  estimatePrefix: 'EST',
  ownerPinHash: '',
  ownerPinSalt: '',
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_DAILY_RATES: DailyRates = {
  id: 'default-daily-rates',
  gold24kPaise: 10_600_000, // ₹1,06,000 / 10 gm
  gold22kPaise: 9_750_000, // ₹97,500 / 10 gm
  gold18kPaise: 7_950_000, // ₹79,500 / 10 gm
  silver999Paise: 9_500_000, // ₹95,000 / 1 kg
  silver925Paise: 95_000, // ₹950 / 10 gm
  platinum950Paise: 4_200_000, // ₹42,000 / 10 gm
  autoFetchOnline: true,
  indiaDutyPct: 6,
  source: 'manual',
  liveFetchedAt: null,
  updatedAt: new Date().toISOString(),
};

const nowIso = new Date().toISOString();

export const DEFAULT_ITEM_PRESETS: ItemPreset[] = [
  { id: 'preset-gold-orn', name: 'सोने का जेवर (Gold Ornament)', hsn: '7113', metal: 'gold', defaultPurity: '', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-silver-orn', name: 'चाँदी का जेवर (Silver Ornament)', hsn: '7113', metal: 'silver', defaultPurity: '', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-gold-ring', name: 'सोने की अंगूठी (Gold Ring)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-gold-chain', name: 'सोने की चेन (Gold Chain)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-mangalsutra', name: 'मंगलसूत्र (Mangalsutra)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-earring', name: 'कान की बाली / झुमका (Earrings)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-bangle', name: 'कड़ा / चूड़ी (Gold Bangle)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-necklace', name: 'हार / नेकलेस (Necklace)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-pendant', name: 'लॉकेट / पेंडेंट (Pendant)', hsn: '7113', metal: 'gold', defaultPurity: 'Gold 22K (916 Hallmark)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-nosepin', name: 'नथ / कील (Nose Pin)', hsn: '7113', metal: 'gold', defaultPurity: '', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-payal', name: 'पायल (Silver Payal)', hsn: '7113', metal: 'silver', defaultPurity: 'Silver 925 (Sterling)', defaultUnit: '1kg', active: true, updatedAt: nowIso },
  { id: 'preset-bichhiya', name: 'बिछिया (Silver Bichhiya)', hsn: '7113', metal: 'silver', defaultPurity: '', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-gold-coin', name: 'सोने का सिक्का (Gold Coin)', hsn: '7118', metal: 'gold', defaultPurity: 'Gold 24K (999)', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-silver-coin', name: 'चाँदी का सिक्का (Silver Coin)', hsn: '7118', metal: 'silver', defaultPurity: 'Silver 999 (Fine)', defaultUnit: 'pcs', active: true, updatedAt: nowIso },
  { id: 'preset-silver-article', name: 'चाँदी के बर्तन / मूर्ति (Silver Article)', hsn: '7114', metal: 'silver', defaultPurity: 'Silver 925 (Sterling)', defaultUnit: '1kg', active: true, updatedAt: nowIso },
  { id: 'preset-platinum-ring', name: 'प्लैटिनम अंगूठी (Platinum Ring)', hsn: '7113', metal: 'platinum', defaultPurity: 'Platinum 950', defaultUnit: '10gm', active: true, updatedAt: nowIso },
  { id: 'preset-repair', name: 'मरम्मत / पॉलिश (Repair / Job Work)', hsn: '9988', metal: 'other', defaultPurity: '', defaultUnit: 'pcs', active: true, updatedAt: nowIso },
];
