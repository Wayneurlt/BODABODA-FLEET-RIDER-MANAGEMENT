/**
 * One key per payment *attempt*. Kept in sessionStorage so a retry after a dropped
 * connection (or a page reload mid-submit) reuses the same key and the API returns
 * the original declaration instead of creating a duplicate.
 */
const STORAGE_KEY = 'bm-rider-pay-attempt';

function newKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useIdempotencyKey() {
  function current(): string {
    let key = sessionStorage.getItem(STORAGE_KEY);
    if (!key) {
      key = newKey();
      sessionStorage.setItem(STORAGE_KEY, key);
    }
    return key;
  }
  function reset() {
    sessionStorage.removeItem(STORAGE_KEY);
  }
  return { current, reset };
}
