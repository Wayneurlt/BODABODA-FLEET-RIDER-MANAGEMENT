import type { Paginated } from '@bodamanager/shared';

type Counts = { payments: number; requests: number };

/**
 * Sidebar/tab-bar badges: pending + disputed payments, pending leave + sick-off.
 * The last counts are shown instantly from the device cache; the layout refreshes them
 * shortly after the page's own data has loaded, then every minute.
 */
export function usePendingCounts() {
  const api = useApi();
  const counts = useState<Counts>('owner-pending', () => readOwnerCache<Counts>('pending') ?? { payments: 0, requests: 0 });

  async function refresh() {
    try {
      const [p, d, l, s] = await Promise.all([
        api.get<Paginated<unknown>>('/org/payments', { status: 'PENDING', pageSize: 1 }),
        api.get<Paginated<unknown>>('/org/payments', { status: 'DISPUTED', pageSize: 1 }),
        api.get<Paginated<unknown>>('/org/leave', { status: 'PENDING', pageSize: 1 }),
        api.get<Paginated<unknown>>('/org/sick-offs', { status: 'PENDING', pageSize: 1 }),
      ]);
      counts.value = { payments: p.meta.total + d.meta.total, requests: l.meta.total + s.meta.total };
      writeOwnerCache('pending', counts.value);
    } catch {
      /* keep last known */
    }
  }

  return { counts, refresh };
}
