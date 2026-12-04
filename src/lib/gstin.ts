const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export interface GstinCheckResult {
  valid: boolean;
  formatted: string;
  message: string;
  expectedCheckChar?: string;
}

/**
 * Validates an Indian 15-character GSTIN including the official Luhn mod-36 checksum character.
 */
export function validateGstin(raw: string): GstinCheckResult {
  const formatted = raw.trim().toUpperCase();
  if (!formatted) {
    return { valid: true, formatted: '', message: 'Optional (blank allowed)' };
  }
  if (formatted.length !== 15) {
    return {
      valid: false,
      formatted,
      message: `GSTIN must be 15 characters (currently ${formatted.length}).`,
    };
  }
  if (!GSTIN_REGEX.test(formatted)) {
    return {
      valid: false,
      formatted,
      message: 'Format mismatch (e.g. 09ALRPK6722H1Z_). Check State Code, PAN & Z.',
    };
  }

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARSET.indexOf(formatted[i]);
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  const expectedCheckChar = GSTIN_CHARSET[checkCodePoint];

  if (formatted[14] !== expectedCheckChar) {
    return {
      valid: false,
      formatted,
      expectedCheckChar,
      message: `Checksum mismatch on last char '${formatted[14]}' — expected '${expectedCheckChar}'.`,
    };
  }

  return {
    valid: true,
    formatted,
    expectedCheckChar,
    message: 'Valid Indian GSTIN ✓',
  };
}

export function validateIfsc(raw: string): { valid: boolean; formatted: string; message: string } {
  const formatted = raw.trim().toUpperCase();
  if (!formatted) return { valid: true, formatted: '', message: '' };
  const ok = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(formatted);
  if (!ok) {
    return {
      valid: false,
      formatted,
      message: 'IFSC must be 11 characters (4 letters + 0 + 6 alphanumeric, e.g. IDIB000R123).',
    };
  }
  if (formatted.startsWith('ALLA')) {
    return {
      valid: false,
      formatted,
      message: 'Old Allahabad Bank IFSC (ALLA...) merged into Indian Bank (IDIB000...). Please update!',
    };
  }
  return { valid: true, formatted, message: 'Valid IFSC ✓' };
}
