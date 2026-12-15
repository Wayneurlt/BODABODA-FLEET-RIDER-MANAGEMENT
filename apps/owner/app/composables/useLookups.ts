import type { MotorbikeListItem, Paginated, RiderListItem, LeaveTypeDto } from '@bodamanager/shared';

/** Option lists for pickers (riders, motorbikes). Cached; call refresh() after creating one. */
export function useLookups() {
  const api = useApi();
  const riders = useState<RiderListItem[] | null>('lk-riders', () => null);
  const motorbikes = useState<MotorbikeListItem[] | null>('lk-bikes', () => null);
  const leaveTypes = useState<LeaveTypeDto[] | null>('lk-leave-types', () => null);

  async function loadRiders(force = false) {
    if (riders.value && !force) return riders.value;
    const res = await api.get<Paginated<RiderListItem>>('/org/riders', { pageSize: 100, sort: 'fullName:asc' });
    riders.value = res.data;
    return res.data;
  }
  async function loadMotorbikes(force = false) {
    if (motorbikes.value && !force) return motorbikes.value;
    const res = await api.get<Paginated<MotorbikeListItem>>('/org/motorbikes', { pageSize: 100, sort: 'registrationNumber:asc' });
    motorbikes.value = res.data;
    return res.data;
  }
  async function loadLeaveTypes(force = false) {
    if (leaveTypes.value && !force) return leaveTypes.value;
    leaveTypes.value = await api.get<LeaveTypeDto[]>('/org/leave-types');
    return leaveTypes.value;
  }

  const riderOptions = computed(() => (riders.value ?? []).map((r) => ({ label: `${r.fullName} · ${r.riderCode}`, value: r.id })));
  const activeRiderOptions = computed(() =>
    (riders.value ?? []).filter((r) => r.status !== 'TERMINATED').map((r) => ({ label: `${r.fullName} · ${r.riderCode}`, value: r.id })),
  );
  const motorbikeOptions = computed(() => (motorbikes.value ?? []).map((m) => ({ label: `${m.registrationNumber} · ${m.make} ${m.model}`, value: m.id })));

  function invalidate() {
    riders.value = null;
    motorbikes.value = null;
  }

  return { riders, motorbikes, leaveTypes, loadRiders, loadMotorbikes, loadLeaveTypes, riderOptions, activeRiderOptions, motorbikeOptions, invalidate };
}
