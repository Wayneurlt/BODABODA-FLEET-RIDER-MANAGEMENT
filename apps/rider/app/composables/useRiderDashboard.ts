import type { RiderDashboard } from '@bodamanager/shared';

/**
 * One shared copy of GET /me/dashboard for the header, sidebar (greeting, unread count, bike)
 * and the home screen.
 *
 * Speed: stale-while-revalidate.
 * - The last copy is saved in localStorage per user and shown instantly on the next app open,
 *   while a fresh copy loads in the background.
 * - Concurrent callers share one request, so the layout and the home page never fetch twice.
 * - `refresh()` skips the network when the copy is younger than FRESH_MS; pass `{ force: true }`
 *   after an action that changes the numbers (a payment, marking notifications read).
 * `clearRiderDashboard()` wipes the saved copy on sign-out (shared phones).
 */
const STORE_KEY = 'bm.rider.dashboard';
const FRESH_MS = 15_000;

interface Saved {
  userId: string;
  at: number;
  data: RiderDashboard;
}

let inflight: Promise<void> | null = null;

function readSaved(userId: string | undefined): Saved | null {
  if (!import.meta.client || !userId) return null;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const saved = raw ? (JSON.parse(raw) as Saved) : null;
    return saved && saved.userId === userId && saved.data ? saved : null;
  } catch {
    return null;
  }
}

export function clearRiderDashboard() {
  useState('rider-dashboard').value = null;
  useState('rider-dashboard-at').value = 0;
  if (import.meta.client) localStorage.removeItem(STORE_KEY);
}

export function useRiderDashboard() {
  const data = useState<RiderDashboard | null>('rider-dashboard', () => null);
  const loadedAt = useState('rider-dashboard-at', () => 0);
  const loading = useState('rider-dashboard-loading', () => false);
  const error = useState<string | null>('rider-dashboard-error', () => null);
  const fromCache = useState('rider-dashboard-cache', () => false);
  const api = useApi();
  const auth = useAuthStore();

  // First use after an app open: show the saved copy straight away.
  if (!data.value) {
    const saved = readSaved(auth.user?.id);
    if (saved) {
      data.value = saved.data;
      fromCache.value = true;
    }
  }

  function refresh(opts: { force?: boolean } = {}): Promise<void> {
    if (inflight) return inflight;
    if (!opts.force && data.value && !fromCache.value && Date.now() - loadedAt.value < FRESH_MS) return Promise.resolve();
    inflight = (async () => {
      loading.value = true;
      error.value = null;
      try {
        const fresh = await api.get<RiderDashboard>('/me/dashboard');
        data.value = fresh;
        loadedAt.value = Date.now();
        fromCache.value = false;
        const userId = auth.user?.id;
        if (import.meta.client && userId) {
          try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ userId, at: loadedAt.value, data: fresh } satisfies Saved));
          } catch {
            /* storage full or blocked: the in-memory copy still works */
          }
        }
      } catch (e: any) {
        error.value = e?.message ?? 'Could not load your summary.';
      } finally {
        loading.value = false;
        inflight = null;
      }
    })();
    return inflight;
  }

  return { data, loading, error, fromCache, refresh };
}
