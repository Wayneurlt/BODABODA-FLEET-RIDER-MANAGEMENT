import type { PlanDto } from '@bodamanager/shared';

/** Plans list (API may return an array or a paginated envelope). Shared across pages. */
export function usePlans() {
  const api = useApi();
  const plans = useState<PlanDto[] | null>('admin-plans', () => null);
  async function load(force = false) {
    if (plans.value && !force) return plans.value;
    const r = await api.get<PlanDto[] | { data: PlanDto[] }>('/admin/plans', { pageSize: 100 });
    plans.value = Array.isArray(r) ? r : r.data;
    return plans.value;
  }
  const options = computed(() =>
    (plans.value ?? []).filter((p) => p.isActive).map((p) => ({ label: p.name, value: p.id })),
  );
  return { plans, load, options };
}
