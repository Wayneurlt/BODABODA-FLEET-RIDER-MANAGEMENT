/**
 * Reads the parts a rider needs from an M-Pesa confirmation SMS they paste in, e.g.
 * "SGK7H2LQ4P Confirmed. Ksh500.00 sent to JOHN DOE 0712345678 on 21/12/26 at 8:15 PM. New M-PESA balance is Ksh1,200.00."
 * Returns only what it is sure of; the rider still checks and sends.
 */
export interface MpesaMessage {
  code: string | null;
  /** Plain decimal string, e.g. "500" or "1250.50". */
  amount: string | null;
  /** YYYY-MM-DD when the message has a date. */
  date: string | null;
}

const CODE = /^[A-Z0-9]{10}$/;

export function parseMpesaMessage(raw: string): MpesaMessage {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return { code: null, amount: null, date: null };

  let code: string | null = null;
  const confirmed = text.match(/\b([A-Z0-9]{10})\b\s*,?\s*Confirmed/i);
  if (confirmed) code = confirmed[1]!.toUpperCase();
  else {
    const first = text.split(' ')[0]!.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (CODE.test(first) && /[A-Z]/.test(first) && /\d/.test(first)) code = first;
  }

  let amount: string | null = null;
  const sent = text.match(/Ksh\.?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:sent|paid|transferred)/i) ?? text.match(/Ksh\.?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (sent) {
    const n = Number(sent[1]!.replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) amount = String(Math.round(n * 100) / 100);
  }

  let date: string | null = null;
  const on = text.match(/\bon (\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
  if (on) {
    const [d, m] = [Number(on[1]), Number(on[2])];
    const y = on[3]!.length === 2 ? 2000 + Number(on[3]) : Number(on[3]);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return { code, amount, date };
}
