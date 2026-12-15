/**
 * Last-known copies of owner data in localStorage, so screens render instantly on the next
 * visit while fresh data loads (stale-while-revalidate). Entries are keyed by user AND
 * organisation, so another account or business on the same device never sees them, and
 * clearOwnerCache() wipes them all on sign-out.
 */
const PREFIX = 'bm.owner.cache.';

function scopedKey(name: string): string | null {
  const auth = useAuthStore();
  const userId = auth.user?.id;
  const orgId = auth.currentOrgId;
  return userId && orgId ? `${PREFIX}${name}:${userId}:${orgId}` : null;
}

export function readOwnerCache<T>(name: string): T | null {
  if (!import.meta.client) return null;
  const key = scopedKey(name);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeOwnerCache(name: string, value: unknown): void {
  if (!import.meta.client) return;
  const key = scopedKey(name);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: in-memory data still works */
  }
}

export function clearOwnerCache(): void {
  if (!import.meta.client) return;
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
}
