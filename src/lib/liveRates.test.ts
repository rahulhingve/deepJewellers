import { describe, expect, it } from 'vitest';
import { computeIndianRatesFromSpot } from './liveRates';

describe('Live Indian Metal Rate Conversion', () => {
  it('converts USD/oz Gold, Silver & Platinum spot + INR FX + duty into accurate Indian retail rates', () => {
    const res = computeIndianRatesFromSpot({
      xauUsd: 3761.78,
      xagUsd: 46.06,
      xptUsd: 1370.56,
      usdToInr: 92.98,
      indiaDutyPct: 6,
    });

    // Gold 24K per 10gm should be ~₹1,19,200 (spot ₹1,12,453 * 1.06)
    expect(res.gold24kPaise).toBeGreaterThan(11_000_000);
    expect(res.gold24kPaise).toBeLessThan(13_000_000);
    // 22K < 24K and 18K < 22K
    expect(res.gold22kPaise).toBeLessThan(res.gold24kPaise);
    expect(res.gold18kPaise).toBeLessThan(res.gold22kPaise);
    // Silver 999 per kg > ₹1,00,000
    expect(res.silver999Paise).toBeGreaterThan(10_000_000);
    // Silver 925 per 10gm roughly 0.925% of per-kg rate
    expect(res.silver925Paise).toBeGreaterThan(100_000);
    // Platinum 950 per 10gm positive
    expect(res.platinum950Paise).toBeGreaterThan(3_000_000);
  });

  it('respects 0% duty for pure international spot', () => {
    const spot = computeIndianRatesFromSpot({
      xauUsd: 3000,
      xagUsd: 35,
      xptUsd: 1000,
      usdToInr: 85,
      indiaDutyPct: 0,
    });
    const withDuty = computeIndianRatesFromSpot({
      xauUsd: 3000,
      xagUsd: 35,
      xptUsd: 1000,
      usdToInr: 85,
      indiaDutyPct: 6,
    });
    expect(withDuty.gold24kPaise).toBeGreaterThan(spot.gold24kPaise);
  });
});
