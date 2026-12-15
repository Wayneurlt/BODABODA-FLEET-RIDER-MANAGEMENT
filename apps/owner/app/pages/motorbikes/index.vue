<script setup lang="ts">
import { Motorbike, Plus, TriangleAlert } from 'lucide-vue-next';
import type { MotorbikeListItem, Paginated } from '@bodamanager/shared';

useHead({ title: 'Motorbikes' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const today = todayInTz(auth.timezone);

const filters = reactive({ q: typeof route.query.q === 'string' ? route.query.q : '', status: '' as string });
const page = ref(1);
watch(
  () => ({ ...filters }),
  () => (page.value = 1),
);

const list = useApiQuery(
  () => api.get<Paginated<MotorbikeListItem>>('/org/motorbikes', { q: filters.q, status: filters.status, page: page.value, pageSize: 25, sort: 'registrationNumber:asc' }),
  { watch: [page, () => ({ ...filters })] },
);

/** Days until a date (negative = past). */
function daysTo(d: string | null) {
  if (!d) return null;
  return Math.round((new Date(`${d}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
}
/** The most urgent of insurance / inspection, if within 30 days. */
function expiryWarning(m: MotorbikeListItem) {
  const items = [
    { label: 'Insurance', days: daysTo(m.insuranceExpiry) },
    { label: 'Inspection', days: daysTo(m.inspectionExpiry) },
  ].filter((x) => x.days !== null && x.days <= 30) as Array<{ label: string; days: number }>;
  if (!items.length) return null;
  const worst = items.sort((a, b) => a.days - b.days)[0]!;
  return { text: worst.days < 0 ? `${worst.label} expired` : worst.days === 0 ? `${worst.label} expires today` : `${worst.label} in ${worst.days}d`, expired: worst.days < 0 };
}
</script>

<template>
  <div>
    <BmPageHeader title="Motorbikes" description="Your fleet, who rides each bike and what it brought in this month.">
      <template #actions>
        <BmButton v-if="auth.can('motorbikes.write')" :icon="Plus" to="/motorbikes/new">Add motorbike</BmButton>
      </template>
    </BmPageHeader>

    <BmFilterBar>
      <BmSearchInput v-model="filters.q" placeholder="Plate, make or model" class="w-full sm:w-72" />
      <BmSelect v-model="filters.status" size="sm" class="col-span-2 w-full sm:w-52" aria-label="Status" :options="[{ label: 'All statuses', value: '' }, ...motorbikeStatusOptions]" />
    </BmFilterBar>

    <BmCard v-if="list.error.value && !list.data.value">
      <BmEmptyState :icon="TriangleAlert" title="We couldn't load your motorbikes" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <BmCard v-else padding="none">
      <BmTable
        :columns="[
          { key: 'registrationNumber', label: 'Motorbike' },
          { key: 'riders', label: 'Rider', hideBelow: 'md' },
          { key: 'expiry', label: 'Papers', hideBelow: 'lg' },
          { key: 'status', label: 'Status' },
          { key: 'collectedThisMonth', label: 'This month', align: 'right' },
        ]"
        :rows="list.data.value?.data"
        :loading="list.pending.value"
        clickable
        :empty-icon="Motorbike"
        :empty-title="filters.q || filters.status ? 'No motorbikes match' : 'No motorbikes yet'"
        :empty-description="filters.q || filters.status ? 'Try clearing the filters.' : 'Add your first bike, then assign a rider to it.'"
        @row-click="(row) => navigateTo(`/motorbikes/${row.id}`)"
      >
        <template #cell-registrationNumber="{ row }">
          <div class="flex items-center gap-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"><Motorbike :size="17" /></span>
            <div class="min-w-0">
              <p class="truncate font-bold text-ink">{{ row.registrationNumber }}</p>
              <p class="truncate text-small text-ink-faint">{{ row.make }} {{ row.model }}<template v-if="row.year"> · {{ row.year }}</template></p>
            </div>
          </div>
        </template>
        <template #cell-riders="{ row }">
          <span v-if="row.riders.length" class="font-semibold">{{ row.riders.map((r: any) => r.fullName).join(', ') }}</span>
          <span v-else class="text-ink-faint">Unassigned</span>
        </template>
        <template #cell-expiry="{ row }">
          <BmBadge v-if="expiryWarning(row)" :tone="expiryWarning(row)!.expired ? 'danger' : 'warning'" size="sm">{{ expiryWarning(row)!.text }}</BmBadge>
          <span v-else class="text-small text-ink-faint">Up to date</span>
        </template>
        <template #cell-status="{ row }"><BmStatusBadge kind="motorbike" :status="row.status" size="sm" /></template>
        <template #cell-collectedThisMonth="{ row }"><BmMoney :value="row.collectedThisMonth" class="font-bold" /></template>

        <template #mobile="{ row }">
          <div class="flex items-center gap-3">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"><Motorbike :size="20" /></span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-body font-bold text-ink">{{ row.registrationNumber }}</p>
              <p class="truncate text-small text-ink-faint">{{ row.riders.length ? row.riders.map((r: any) => r.fullName).join(', ') : 'Unassigned' }}</p>
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                <BmStatusBadge kind="motorbike" :status="row.status" size="sm" />
                <BmBadge v-if="expiryWarning(row)" :tone="expiryWarning(row)!.expired ? 'danger' : 'warning'" size="sm">{{ expiryWarning(row)!.text }}</BmBadge>
              </div>
            </div>
            <div class="flex shrink-0 flex-col items-end">
              <BmMoney :value="row.collectedThisMonth" class="text-body font-bold" />
              <span class="text-caption text-ink-faint">this month</span>
            </div>
          </div>
        </template>
      </BmTable>
      <BmPagination v-if="list.data.value" :page="page" :page-size="list.data.value.meta.pageSize" :total="list.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>
  </div>
</template>
