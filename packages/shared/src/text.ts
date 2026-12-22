/**
 * Converts a Pakistani phone number as people write it (0321-4455667, 0092 321 4455667,
 * +92 321 4455667) to E.164. Returns null if it is not a valid mobile or landline number.
 */
export function normalizePkPhone(input: string): string | null {
  const digits = input.replace(/[\s().-]/g, '').replace(/^(\+92|0092|92(?=\d{10}$)|0)/, '');
  if (/^3\d{9}$/.test(digits)) return `+92${digits}`;
  // Landlines never start with 3, so a mobile number with a missing digit is not accepted here.
  if (/^[24-9]\d{8,9}$/.test(digits)) return `+92${digits}`;
  return null;
}

/** "a118", "A 118", "Plot A-0118" -> "A-118". Returns null if there is no plot code. */
export function normalizePlotCode(input: string): string | null {
  const match = /^(?:plot\s*(?:no\.?|number|#)?\s*)?([a-z]{1,2})[\s-]*0*([1-9]\d{0,4})$/i.exec(
    input.trim(),
  );
  const [, block, number] = match ?? [];
  return block === undefined || number === undefined ? null : `${block.toUpperCase()}-${number}`;
}

const UNITS: Readonly<Record<string, number>> = {
  k: 1_000,
  hazar: 1_000,
  hazaar: 1_000,
  thousand: 1_000,
  lac: 100_000,
  lacs: 100_000,
  lakh: 100_000,
  lakhs: 100_000,
  million: 1_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
  cr: 10_000_000,
  // Urdu script, as speech-to-text writes it
  ہزار: 1_000,
  لاکھ: 100_000,
  لک: 100_000,
  کروڑ: 10_000_000,
};
const UNIT_PATTERN = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .join('|');
const NUMBER_PATTERN = String.raw`\d[\d,]*(?:\.\d+)?`;

/**
 * Every rupee amount written in digits: "44 lac", "1.5 crore", "75,000", "75 se 80 lac" (both
 * ends). Numbers without a unit are included as they are, so this over-collects on purpose: it
 * is used to check that an amount in a draft really appears in the message.
 */
export function amountsInText(input: string): ReadonlySet<number> {
  const amounts = new Set<number>();
  const pattern = new RegExp(
    String.raw`(${NUMBER_PATTERN})(?:\s*(?:se|to|سے|-|–)\s*(${NUMBER_PATTERN}))?\s*(?:(${UNIT_PATTERN})(?!\p{L}))?`,
    'giu',
  );
  // Urdu digits (۰-۹) to Latin ones.
  const text = input.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
  for (const [, first, second, unit] of text.matchAll(pattern)) {
    const multiplier = unit === undefined ? 1 : (UNITS[unit.toLowerCase()] ?? 1);
    for (const raw of [first, second]) {
      if (raw === undefined) continue;
      const value = Number(raw.replaceAll(',', ''));
      amounts.add(value);
      amounts.add(Math.round(value * multiplier));
    }
  }
  return amounts;
}
