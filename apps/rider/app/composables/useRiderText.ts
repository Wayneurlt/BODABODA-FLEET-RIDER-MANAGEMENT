import type { PaymentMethod, RemittanceFrequency } from '@bodamanager/shared';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Plain-language strings for riders (DESIGN_SYSTEM.md §11). */
export function useRiderText() {
  const fmt = useFormat();

  function time12(hhmm: string): string {
    const [h = 0, m = 0] = hhmm.split(':').map(Number);
    const suffix = h >= 12 ? 'pm' : 'am';
    const hour = h % 12 === 0 ? 12 : h % 12;
    return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  function listDays(days: number[]): string {
    const names = [...days].sort().map((d) => DAYS[d]!);
    if (names.length <= 1) return names.join('');
    return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  }

  /** "KES 500 every day except Sunday, by 9:00 pm" */
  function describeSchedule(s: {
    frequency: RemittanceFrequency;
    amount: string;
    restDays?: number[];
    weeklyDueDay?: number | null;
    customIntervalDays?: number | null;
    dueTime?: string;
  }): string {
    const amount = fmt.money(s.amount);
    const by = s.dueTime ? `, by ${time12(s.dueTime)}` : '';
    switch (s.frequency) {
      case 'DAILY': {
        const rest = s.restDays ?? [];
        return rest.length
          ? `${amount} every day except ${listDays(rest)}${by}`
          : `${amount} every day${by}`;
      }
      case 'WEEKLY':
        return `${amount} every week, due on ${DAYS[s.weeklyDueDay ?? 0]}${by}`;
      case 'CUSTOM':
        return `${amount} every ${s.customIntervalDays ?? 1} days${by}`;
    }
  }

  const methodLabel: Record<PaymentMethod, string> = {
    MPESA: 'M-Pesa',
    CASH: 'Cash',
    BANK_TRANSFER: 'Bank',
    OTHER: 'Other',
  };

  function firstName(full?: string | null): string {
    return (full ?? '').trim().split(/\s+/)[0] || 'rider';
  }

  return { describeSchedule, time12, methodLabel, firstName, DAYS };
}
