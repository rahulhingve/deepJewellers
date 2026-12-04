const EN_ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const EN_TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitEn(n: number): string {
  if (n === 0) return '';
  if (n < 20) return EN_ONES[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return ones ? `${EN_TENS[tens]} ${EN_ONES[ones]}` : EN_TENS[tens];
}

function threeDigitEn(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${EN_ONES[h]} Hundred ${twoDigitEn(rem)}`;
  if (h) return `${EN_ONES[h]} Hundred`;
  return twoDigitEn(rem);
}

/**
 * Converts integer rupees (from paise) into Indian Numbering System English words (Lakh / Crore).
 */
export function paiseToWordsEn(paise: number): string {
  const absPaise = Math.abs(Math.round(paise));
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  if (rupees === 0 && remPaise === 0) return 'Rupees Zero Only';

  const parts: string[] = [];
  let r = rupees;

  const crore = Math.floor(r / 10_000_000);
  r %= 10_000_000;
  if (crore) parts.push(`${integerToIndianEn(crore)} Crore`);

  const lakh = Math.floor(r / 100_000);
  r %= 100_000;
  if (lakh) parts.push(`${twoDigitEn(lakh)} Lakh`);

  const thousand = Math.floor(r / 1_000);
  r %= 1_000;
  if (thousand) parts.push(`${twoDigitEn(thousand)} Thousand`);

  if (r) parts.push(threeDigitEn(r));

  let result = parts.length ? `Rupees ${parts.join(' ')}` : '';
  if (remPaise > 0) {
    result += result ? ` and ${twoDigitEn(remPaise)} Paise` : `${twoDigitEn(remPaise)} Paise`;
  }
  const prefix = paise < 0 ? 'Minus ' : '';
  return `${prefix}${result} Only`;
}

function integerToIndianEn(n: number): string {
  if (n < 100) return twoDigitEn(n);
  if (n < 1000) return threeDigitEn(n);
  const parts: string[] = [];
  let r = n;
  const lakh = Math.floor(r / 100_000);
  r %= 100_000;
  if (lakh) parts.push(`${twoDigitEn(lakh)} Lakh`);
  const thousand = Math.floor(r / 1000);
  r %= 1000;
  if (thousand) parts.push(`${twoDigitEn(thousand)} Thousand`);
  if (r) parts.push(threeDigitEn(r));
  return parts.join(' ');
}

const HI_NUMS: string[] = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरेसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

function threeDigitHi(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${HI_NUMS[h]} सौ ${HI_NUMS[rem]}`;
  if (h) return `${HI_NUMS[h]} सौ`;
  return rem ? HI_NUMS[rem] : '';
}

/**
 * Converts integer rupees (from paise) into natural Hindi Devanagari words (हज़ार / लाख / करोड़).
 */
export function paiseToWordsHi(paise: number): string {
  const absPaise = Math.abs(Math.round(paise));
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  if (rupees === 0 && remPaise === 0) return 'शून्य रुपये मात्र';

  const parts: string[] = [];
  let r = rupees;

  const crore = Math.floor(r / 10_000_000);
  r %= 10_000_000;
  if (crore) parts.push(`${crore < 100 ? HI_NUMS[crore] : threeDigitHi(crore)} करोड़`);

  const lakh = Math.floor(r / 100_000);
  r %= 100_000;
  if (lakh) parts.push(`${HI_NUMS[lakh]} लाख`);

  const thousand = Math.floor(r / 1_000);
  r %= 1_000;
  if (thousand) parts.push(`${HI_NUMS[thousand]} हज़ार`);

  if (r) parts.push(threeDigitHi(r));

  let result = parts.length ? `${parts.join(' ')} रुपये` : '';
  if (remPaise > 0) {
    result += result ? ` और ${HI_NUMS[remPaise]} पैसे` : `${HI_NUMS[remPaise]} पैसे`;
  }
  const prefix = paise < 0 ? 'माइनस ' : '';
  return `${prefix}${result} मात्र`;
}
