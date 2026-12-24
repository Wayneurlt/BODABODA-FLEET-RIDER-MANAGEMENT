<script setup lang="ts">
import { Camera, CircleCheck, Plus, Smartphone, TriangleAlert, Wrench } from 'lucide-vue-next';
import type { MaintenanceAlert, MaintenanceRecordDto, Paginated } from '@endeshapay/shared';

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

// A rider's own record: what they paid reaches expenses only when the owner adds it.
const needsBooking = (r: MaintenanceRecordDto) => !!r.reportedByRider && !r.expenseId && r.status !== 'CANCELLED' && Number(r.totalCost) > 0;
async function addToExpenses(r: MaintenanceRecordDto) {
  busyId.value = r.id;
  try {
    await api.post(`/org/maintenance/records/${r.id}/add-to-expenses`, {});
    toast.success('Added to expenses', `${f.money(r.totalCost)} · ${r.motorbike.registrationNumber}`);
    void records.refresh();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

// Photos (and the rider's notes) for one record
const viewing = ref<MaintenanceRecordDto | null>(null);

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
            <NuxtLink :to="`/motorbikes/${a.motorbike.id}`" class="-my-2.5 block truncate py-2.5 text-body font-semibold text-ink hover:underline">{{ a.motorbike.registrationNumber }} · {{ a.title }}</NuxtLink>
            <p class="text-small text-ink-muted">
              <span :class="a.overdue ? 'font-semibold text-danger' : ''">{{ a.overdue ? 'Overdue' : 'Due' }}</span>&nbsp;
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
              <NuxtLink :to="`/motorbikes/${row.motorbike.id}`" class="-my-3 inline-block py-3 font-semibold hover:underline">{{ row.motorbike.registrationNumber }}</NuxtLink> · {{ humanise(row.type) }}
              <template v-if="row.odometerKm"> · {{ f.number(row.odometerKm) }} km</template>
            </p>
            <p v-if="row.reportedByRider || row.attachments.length" class="mt-1 flex flex-wrap items-center gap-2 text-small">
              <span v-if="row.reportedByRider" class="inline-flex items-center gap-1 rounded-full bg-info-bg px-2 py-0.5 font-semibold text-info"><Smartphone :size="12" />{{ row.reportedByRider.fullName }}</span>
              <button v-if="row.attachments.length || row.description" type="button" class="inline-flex min-h-8 items-center gap-1 font-semibold text-brand-700 hover:underline dark:text-brand-300" @click.stop="viewing = row">
                <Camera :size="13" />{{ row.attachments.length ? `${row.attachments.length} ${row.attachments.length === 1 ? 'photo' : 'photos'}` : 'Notes' }}
              </button>
            </p>
          </div>
        </template>
        <template #cell-totalCost="{ row }">
          <BmMoney :value="row.totalCost" class="font-bold" />
          <p v-if="row.reportedByRider && !row.expenseId && Number(row.totalCost) > 0" class="text-small text-ink-faint">paid by rider</p>
        </template>
        <template #cell-serviceDate="{ row }"><BmDate :value="row.serviceDate" class="text-ink-muted" /></template>
        <template #cell-status="{ row }"><BmStatusBadge kind="maintenance" :status="row.status" size="sm" /></template>
        <template #cell-garage="{ row }"><span class="text-ink-muted">{{ row.garage ?? row.mechanicName ?? '—' }}</span></template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap justify-end gap-2">
            <BmButton v-if="needsBooking(row)" size="sm" variant="outline" :loading="busyId === row.id" @click.stop="addToExpenses(row)">Add to expenses</BmButton>
            <BmButton v-if="row.status === 'IN_PROGRESS' || row.status === 'SCHEDULED'" size="sm" variant="secondary" :loading="busyId === row.id" @click.stop="complete(row)">Mark complete</BmButton>
          </div>
        </template>
      </BmTable>
      <BmPagination v-if="records.data.value" :page="page" :page-size="records.data.value.meta.pageSize" :total="records.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>

    <BmModal :open="!!viewing" :title="viewing?.title ?? ''" :description="viewing ? `${viewing.motorbike.registrationNumber} · ${f.date(viewing.serviceDate)}${viewing.reportedByRider ? ` · from ${viewing.reportedByRider.fullName}` : ''}` : undefined" @update:open="(v) => { if (!v) viewing = null; }">
      <div v-if="viewing" class="flex flex-col gap-4">
        <p v-if="viewing.description" class="whitespace-pre-line rounded-control bg-canvas px-4 py-3 text-small text-ink-muted">{{ viewing.description }}</p>
        <p v-if="viewing.garage" class="text-small text-ink-muted">Garage: {{ viewing.garage }}</p>
        <OpsEvidence :attachments="viewing.attachments" />
      </div>
      <template #footer>
        <BmButton v-if="viewing && needsBooking(viewing)" variant="outline" :loading="busyId === viewing.id" @click="addToExpenses(viewing!).then(() => (viewing = null))">Add {{ f.money(viewing.totalCost) }} to expenses</BmButton>
        <BmButton variant="secondary" @click="viewing = null">Close</BmButton>
      </template>
    </BmModal>

    <OpsMaintenanceDrawer v-model:open="logOpen" :motorbike-id="prefill.motorbikeId" :schedule-id="prefill.scheduleId" :title="prefill.title" @saved="onSaved" />
  </div>
</template>
