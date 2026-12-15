import type { Paginated } from '@bodamanager/shared';

/**
 * Paginated admin list bound to a reactive filter object. Filters reset to page 1;
 * the previous page stays on screen (dimmed) while the next one loads.
 */
export function useAdminList<T>(path: string, filters: Record<string, unknown>, pageSize = 25) {
  const api = useApi();
  const page = ref(1);
  const query = useApiQuery(
    () => api.get<Paginated<T>>(path, { ...(filters as Record<string, string>), page: page.value, pageSize }),
    { watch: [page] },
  );
  watch(
    () => ({ ...filters }),
    () => {
      if (page.value !== 1) page.value = 1;
      else query.refresh();
    },
    { deep: true },
  );
  const rows = computed(() => query.data.value?.data ?? []);
  const total = computed(() => query.data.value?.meta.total ?? 0);
  return { ...query, rows, total, page, pageSize };
}
