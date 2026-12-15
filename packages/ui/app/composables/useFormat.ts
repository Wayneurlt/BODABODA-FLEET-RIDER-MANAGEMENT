import { formatMoney } from '@bodamanager/shared';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Formatting in the organisation's timezone and currency (en-KE). */
export function useFormat() {
  const auth = useAuthStore();

  function toDate(v: string | Date): Date {
    if (v instanceof Date) return v;
    // Business dates (YYYY-MM-DD) are calendar days: render them as-is in UTC.
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(v);
  }
  const isDateOnly = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  function money(v: string | number | null | undefined, opts: { compact?: boolean; signed?: boolean; showCurrency?: boolean } = {}) {
    return formatMoney(v, { currency: auth.currency, ...opts });
  }

  function date(v: string | Date | null | undefined, style: 'short' | 'medium' | 'long' = 'medium') {
    if (!v) return '—';
    const d = toDate(v);
    const opts: Intl.DateTimeFormatOptions =
      style === 'short' ? { day: 'numeric', month: 'short' } : style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' };
    return new Intl.DateTimeFormat('en-KE', { ...opts, timeZone: isDateOnly(v) ? 'UTC' : auth.timezone }).format(d);
  }

  function dateTime(v: string | Date | null | undefined) {
    if (!v) return '—';
    return new Intl.DateTimeFormat('en-KE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: auth.timezone,
    }).format(toDate(v));
  }

  function time(v: string | Date | null | undefined) {
    if (!v) return '—';
    return new Intl.DateTimeFormat('en-KE', { hour: 'numeric', minute: '2-digit', timeZone: auth.timezone }).format(toDate(v));
  }

  function relative(v: string | Date | null | undefined) {
    if (!v) return '—';
    const diff = (toDate(v).getTime() - Date.now()) / 1000;
    const abs = Math.abs(diff);
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    if (abs < 60) return 'just now';
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
    if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
    return date(v);
  }

  function dayName(n: number, short = false) {
    const name = DAY_NAMES[n] ?? '';
    return short ? name.slice(0, 3) : name;
  }

  function number(n: number | null | undefined, opts: Intl.NumberFormatOptions = {}) {
    if (n === null || n === undefined) return '—';
    return new Intl.NumberFormat('en-KE', opts).format(n);
  }

  function percent(n: number | null | undefined, digits = 0) {
    if (n === null || n === undefined) return '—';
    return new Intl.NumberFormat('en-KE', { style: 'percent', maximumFractionDigits: digits }).format(n);
  }

  function label(value: string | null | undefined) {
    if (!value) return '—';
    return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');
  }

  return { money, date, dateTime, time, relative, dayName, number, percent, label };
}
