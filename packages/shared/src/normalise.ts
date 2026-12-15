/** Input normalisation shared by API validation and front-end forms. */

/**
 * Kenyan phone numbers → E.164. Accepts 0712345678, 712345678, 254712345678,
 * +254712345678, and 01xx numbers. Returns null if it cannot be normalised.
 * Non-Kenyan numbers already in +E.164 form are passed through.
 */
export function normalisePhone(input: string): string | null {
  const raw = input.replace(/[\s\-()]/g, '');
  if (/^\+(?!254)\d{8,15}$/.test(raw)) return raw;
  const m = raw.match(/^(?:\+?254|0)?([17]\d{8})$/);
  return m ? `+254${m[1]}` : null;
}

/** "kmea123b" / "KMEA 123B" / "KMEA-123B" → "KMEA 123B". */
export function normaliseRegistration(input: string): string {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = compact.match(/^([A-Z]{3,4})(\d{3})([A-Z]?)$/);
  return m ? `${m[1]} ${m[2]}${m[3]}` : compact;
}

/** M-Pesa / bank references: trimmed, upper-case, inner whitespace removed. */
export function normaliseReference(input: string | null | undefined): string | null {
  if (!input) return null;
  const v = input.trim().toUpperCase().replace(/\s+/g, '');
  return v.length ? v : null;
}

export function maskNationalId(id: string): string {
  return id.length <= 4 ? '••••' : `•••• ${id.slice(-4)}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}
