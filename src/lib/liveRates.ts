const GRAMS_PER_TROY_OZ = 31.1034768;

export interface SpotMetalQuotes {
  xauUsd: number; // Gold USD / troy oz
  xagUsd: number; // Silver USD / troy oz
  xptUsd: number; // Platinum USD / troy oz
  usdToInr: number;
  indiaDutyPct: number;
}

export interface ComputedLiveRates {
  gold24kPaise: number; // per 10 gm
  gold22kPaise: number; // per 10 gm
  gold18kPaise: number; // per 10 gm
  silver999Paise: number; // per 1 kg
  silver925Paise: number; // per 10 gm
  platinum950Paise: number; // per 10 gm
  usdToInr: number;
  fetchedAt: string;
}

function roundToNearestTenRupeesPaise(rupees: number): number {
  return Math.round(rupees / 10) * 10 * 100;
}

function roundToNearestRupeePaise(rupees: number): number {
  return Math.round(rupees) * 100;
}

/**
 * Converts international spot prices (USD/troy oz) + USD/INR FX + Indian market duty/spread %
 * into practical Indian bullion rates (Gold 24K/22K/18K per 10g, Silver 999 per kg, Silver 925 per 10g, Platinum 950 per 10g).
 */
export function computeIndianRatesFromSpot(q: SpotMetalQuotes): ComputedLiveRates {
  const factor = 1 + Math.max(0, q.indiaDutyPct) / 100;

  const gold24kPer10gRs = ((q.xauUsd * q.usdToInr) / GRAMS_PER_TROY_OZ) * 10 * factor;
  const gold22kPer10gRs = gold24kPer10gRs * 0.916;
  const gold18kPer10gRs = gold24kPer10gRs * 0.75;

  const silver999PerKgRs = ((q.xagUsd * q.usdToInr) / GRAMS_PER_TROY_OZ) * 1000 * factor;
  const silver925Per10gRs = (silver999PerKgRs / 100) * 0.925;

  const platinum950Per10gRs = ((q.xptUsd * q.usdToInr) / GRAMS_PER_TROY_OZ) * 10 * 0.95 * factor;

  return {
    gold24kPaise: roundToNearestTenRupeesPaise(gold24kPer10gRs),
    gold22kPaise: roundToNearestTenRupeesPaise(gold22kPer10gRs),
    gold18kPaise: roundToNearestTenRupeesPaise(gold18kPer10gRs),
    silver999Paise: roundToNearestTenRupeesPaise(silver999PerKgRs),
    silver925Paise: roundToNearestRupeePaise(silver925Per10gRs),
    platinum950Paise: roundToNearestTenRupeesPaise(platinum950Per10gRs),
    usdToInr: q.usdToInr,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} from ${url}`);
    return (await resp.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUsdToInr(): Promise<number> {
  try {
    const fx = await fetchJsonWithTimeout<{ rates?: { INR?: number } }>(
      'https://open.er-api.com/v6/latest/USD'
    );
    if (fx.rates?.INR && fx.rates.INR > 50) return fx.rates.INR;
  } catch {
    // Fallback to Frankfurter ECB feed
  }
  const fb = await fetchJsonWithTimeout<{ rates?: { INR?: number } }>(
    'https://api.frankfurter.app/latest?from=USD&to=INR'
  );
  if (fb.rates?.INR && fb.rates.INR > 50) return fb.rates.INR;
  throw new Error('USD/INR exchange rate fetch nahi ho paya.');
}

/**
 * Fetches live Gold (XAU), Silver (XAG), Platinum (XPT) & USD/INR rates over CORS-friendly keyless feeds.
 * Safe in Browser, Tauri Windows WebView2, and Android WebView.
 */
export async function fetchLiveIndianMetalRates(indiaDutyPct = 6): Promise<ComputedLiveRates> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Internet offline hai — local saved rates use ho rahe hain.');
  }

  const [xau, xag, xpt, usdToInr] = await Promise.all([
    fetchJsonWithTimeout<{ price: number }>('https://api.gold-api.com/price/XAU'),
    fetchJsonWithTimeout<{ price: number }>('https://api.gold-api.com/price/XAG'),
    fetchJsonWithTimeout<{ price: number }>('https://api.gold-api.com/price/XPT').catch(() => ({ price: 1350 })),
    fetchUsdToInr(),
  ]);

  if (!xau?.price || !xag?.price) {
    throw new Error('Live metal price feed incomplete mila.');
  }

  return computeIndianRatesFromSpot({
    xauUsd: xau.price,
    xagUsd: xag.price,
    xptUsd: xpt.price,
    usdToInr,
    indiaDutyPct,
  });
}
