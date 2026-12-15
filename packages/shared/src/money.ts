/**
 * Money helpers. All arithmetic happens in integer cents (safe up to ~90 trillion KES).
 * On the wire and in the database, amounts are decimal strings with 2 places ("1500.00").
 */

export type Cents = number;

const DECIMAL_RE = /^-?\d+(\.\d{1,2})?$/;

/** Parse "1500", "1500.5", "1500.50", 1500, or a Prisma Decimal (anything with toString) into cents. */
export function toCents(value: string | number | { toString(): string }): Cents {
  const raw = typeof value === 'number' ? value.toFixed(2) : String(value).trim();
  if (!DECIMAL_RE.test(raw)) {
    throw new Error(`Invalid money amount: "${raw}"`);
  }
  const negative = raw.startsWith('-');
  const [whole, frac = ''] = raw.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new Error(`Money amount out of range: "${raw}"`);
  return negative ? -cents : cents;
}

/** Cents → "1500.00" (the canonical wire/database representation). */
export function fromCents(cents: Cents): string {
  if (!Number.isInteger(cents)) throw new Error(`Cents must be an integer, got ${cents}`);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

export function sumCents(values: Cents[]): Cents {
  return values.reduce((a, b) => a + b, 0);
}

/** Normalise any money-ish input to the canonical string. */
export function normaliseMoney(value: string | number | { toString(): string }): string {
  return fromCents(toCents(value));
}

/**
 * Display formatting: "KES 1,500" (whole) or "KES 1,500.50" (with cents).
 * `compact` → "KES 12.9K".
 */
export function formatMoney(
  value: string | number | { toString(): string } | null | undefined,
  opts: { currency?: string; compact?: boolean; showCurrency?: boolean; signed?: boolean } = {},
): string {
  if (value === null || value === undefined || value === '') return '—';
  const { currency = 'KES', compact = false, showCurrency = true, signed = false } = opts;
  const cents = toCents(value);
  const amount = cents / 100;
  const hasCents = cents % 100 !== 0;
  const formatter = new Intl.NumberFormat('en-KE', compact
    ? { notation: 'compact', maximumFractionDigits: 1 }
    : { minimumFractionDigits: hasCents ? 2 : 0, maximumFractionDigits: 2 });
  const body = formatter.format(Math.abs(amount));
  const sign = cents < 0 ? '−' : signed && cents > 0 ? '+' : '';
  return `${sign}${showCurrency ? `${currency} ` : ''}${body}`;
}
