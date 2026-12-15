<script setup lang="ts">
import { CircleCheck, Plus, TriangleAlert, Wrench } from 'lucide-vue-next';
import type { MaintenanceAlert, MaintenanceRecordDto, Paginated } from '@bodamanager/shared';

useHead({ title: 'Maintenance' });

const api = useApi();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();
const lookups = useLookups();

const filters = reactive({
  motorbikeId: typeof route.query.motorbikeId === 'string' ? route.query.motorbikeId : '',
  status: '' as string,
});
const page = ref(1);
watch(
  () => ({ ...filters }),
  () => (page.value = 1),
);

const alerts = useApiQuery(async () => {
  const res = await api.get<MaintenanceAlert[] | { data: MaintenanceAlert[] }>('/org/maintenance/alerts');
  return Array.isArray(res) ? res : res.data;
});
const records = useApiQuery(
  () => api.get<Paginated<MaintenanceRecordDto>>('/org/maintenance/records', { motorbikeId: filters.motorbikeId, status: filters.status, page: page.value, pageSize: 20, sort: 'serviceDate:desc' }),
  { watch: [page, () => ({ ...filters })] },
);

// Log drawer (optionally prefilled from an alert)
const logOpen = ref(route.query.new === '1');
const prefill = reactive<{ motorbikeId?: string; scheduleId?: string | null; title?: string }>({});
function logFor(a?: MaintenanceAlert) {
  prefill.motorbikeId = a?.motorbike.id;
  prefill.scheduleId = a?.scheduleId ?? null;
  prefill.title = a?.title;
  logOpen.value = true;
}
watch(logOpen, (o) => {
  if (!o && route.query.new) void router.replace({ query: { ...route.query, new: undefined } });
});
function onSaved() {
  void records.refresh();
  void alerts.refresh();
}

const busyId = ref<string | null>(null);
async function complete(r: MaintenanceRecordDto) {
  busyId.value = r.id;
  try {
    await api.patch(`/org/maintenance/records/${r.id}`, { status: 'COMPLETED', downtimeEnd: new Date().toISOString() });
    toast.success('Marked complete', `${r.motorbike.registrationNumber} is back on the road.`);
    onSaved();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

onMounted(() => void lookups.loadMotorbikes().catch(() => undefined));
</script>

<template>
  <div>
    <BmPageHeader title="Maintenance" description="Service reminders and the repair history of every bike.">
      <template #actions>
        <BmButton :icon="Plus" @click="logFor()">Log service</BmButton>
      </template>
    </BmPageHeader>

    <!-- Alerts -->
    <BmCard title="Due and overdue" padding="none" class="mb-6">
      <div v-if="alerts.pending.value && !alerts.data.value" class="space-y-3 p-5"><div v-for="i in 2" :key="i" class="bm-skeleton h-12" /></div>
      <BmEmptyState v-else-if="alerts.error.value" :icon="TriangleAlert" compact title="Couldn't load reminders" :description="alerts.error.value.message" />
      <BmEmptyState v-else-if="!alerts.data.value?.length" :icon="CircleCheck" compact title="Nothing due" description="Every bike is up to date on its service schedule." />
      <ul v-else class="divide-y divide-line">
        <li v-for="a in alerts.data.value" :key="a.scheduleId" class="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
          <span :class="['flex size-10 shrink-0 items-center justify-center rounded-full', a.overdue ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning']"><Wrench :size="18" /></span>
          <div class="min-w-0 flex-1">
            <NuxtLink :to="`/motorbikes/${a.motorbike.id}`" class="block truncate text-body font-semibold text-ink hover:underline">{{ a.motorbike.registrationNumber }} · {{ a.title }}</NuxtLink>
            <p class="text-small text-ink-muted">
              <span :class="a.overdue ? 'font-semibold text-danger' : ''">{{ a.overdue ? 'Overdue' : 'Due' }}</span>
              <template v-if="a.nextDueOn"> {{ f.date(a.nextDueOn, 'short') }}</template>
              <template v-if="a.nextDueKm"> · at {{ f.number(a.nextDueKm) }} km</template>
            </p>
          </div>
          <BmButton size="sm" variant="secondary" class="w-full sm:w-auto" @click="logFor(a)">Log service</BmButton>
        </li>
      </ul>
    </BmCard>

    <!-- History -->
    <h2 class="mb-3 text-h2 font-bold">History</h2>
    <BmFilterBar>
      <BmSelect v-model="filters.motorbikeId" size="sm" class="sm:w-60" :options="[{ label: 'All motorbikes', value: '' }, ...lookups.motorbikeOptions.value]" aria-label="Motorbike" />
      <BmSelect v-model="filters.status" size="sm" class="sm:w-48" :options="[{ label: 'All statuses', value: '' }, ...maintenanceStatusOptions]" aria-label="Status" />
    </BmFilterBar>

    <BmCard padding="none">
      <BmEmptyState v-if="records.error.value && !records.data.value" :icon="TriangleAlert" title="Couldn't load history" :description="records.error.value.message">
        <template #actions><BmButton variant="secondary" @click="records.refresh">Try again</BmButton></template>
      </BmEmptyState>
      <BmTable
        v-else
        :columns="[
          { key: 'title', label: 'Work done' },
          { key: 'totalCost', label: 'Cost', align: 'right' },
          { key: 'serviceDate', label: 'Date' },
          { key: 'status', label: 'Status' },
          { key: 'garage', label: 'Garage', hideBelow: 'lg' },
          { key: 'actions', label: '', align: 'right' },
        ]"
        :rows="records.data.value?.data"
        :loading="records.pending.value"
        :empty-icon="Wrench"
        empty-title="No services logged yet"
        empty-description="Log services and repairs to track downtime and costs per bike."
      >
        <template #cell-title="{ row }">
          <div class="min-w-0">
            <p class="font-semibold text-ink">{{ row.title }}</p>
            <p class="text-small text-ink-faint">
              <NuxtLink :to="`/motorbikes/${row.motorbike.id}`" class="hover:underline">{{ row.motorbike.registrationNumber }}</NuxtLink> · {{ humanise(row.type) }}
              <template v-if="row.odometerKm"> · {{ f.number(row.odometerKm) }} km</template>
            </p>
          </div>
        </template>
        <template #cell-totalCost="{ row }"><BmMoney :value="row.totalCost" class="font-bold" /></template>
        <template #cell-serviceDate="{ row }"><BmDate :value="row.serviceDate" class="text-ink-muted" /></template>
        <template #cell-status="{ row }"><BmStatusBadge kind="maintenance" :status="row.status" size="sm" /></template>
        <template #cell-garage="{ row }"><span class="text-ink-muted">{{ row.garage ?? row.mechanicName ?? '—' }}</span></template>
        <template #cell-actions="{ row }">
          <BmButton v-if="row.status === 'IN_PROGRESS' || row.status === 'SCHEDULED'" size="sm" variant="secondary" :loading="busyId === row.id" @click.stop="complete(row)">Mark complete</BmButton>
        </template>
      </BmTable>
      <BmPagination v-if="records.data.value" :page="page" :page-size="records.data.value.meta.pageSize" :total="records.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>

    <OpsMaintenanceDrawer v-model:open="logOpen" :motorbike-id="prefill.motorbikeId" :schedule-id="prefill.scheduleId" :title="prefill.title" @saved="onSaved" />
  </div>
</template>
