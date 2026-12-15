import { ref, shallowRef, watch, type Ref, type WatchSource } from 'vue';
import { ApiError } from '../utils/api-error';

/**
 * Small loader for page data: { data, pending, error, refresh }.
 * Refetches when `watchSources` change; keeps the previous data while refetching
 * (so charts and tables hold their frame instead of flashing skeletons).
 */
export function useApiQuery<T>(fetcher: () => Promise<T>, opts: { watch?: WatchSource[]; immediate?: boolean } = {}) {
  const data = shallowRef<T | null>(null) as Ref<T | null>;
  const pending = ref(false);
  const error = ref<ApiError | null>(null);
  let seq = 0;

  async function refresh() {
    const mine = ++seq;
    pending.value = true;
    error.value = null;
    try {
      const result = await fetcher();
      if (mine === seq) data.value = result;
    } catch (e) {
      if (mine === seq) error.value = ApiError.from(e);
    } finally {
      if (mine === seq) pending.value = false;
    }
  }

  if (opts.watch?.length) watch(opts.watch, () => void refresh(), { deep: true });
  if (opts.immediate !== false) void refresh();

  return { data, pending, error, refresh };
}
