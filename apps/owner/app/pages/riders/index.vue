<script setup lang="ts">
import { Plus, TriangleAlert, Users } from 'lucide-vue-next';
import { toCents, type Paginated, type RiderListItem } from '@bodamanager/shared';

useHead({ title: 'Riders' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();

const filters = reactive({
  q: typeof route.query.q === 'string' ? route.query.q : '',
  status: '' as string,
  assigned: '' as string,
});
const page = ref(1);
watch(
  () => ({ ...filters }),
  () => (page.value = 1),
);

const list = useApiQuery(
  () =>
    api.get<Paginated<RiderListItem>>('/org/riders', {
      q: filters.q,
      status: filters.status,
      assigned: filters.assigned,
      page: page.value,
      pageSize: 25,
      sort: 'fullName:asc',
    }),
  { watch: [page, () => ({ ...filters })] },
);

const frequencyLabel: Record<string, string> = { DAILY: 'day', WEEKLY: 'week', CUSTOM: 'period' };
const balanceTone = (b: string) => (toCents(b) > 0 ? 'text-danger' : toCents(b) < 0 ? 'text-success' : 'text-ink-muted');
</script>

<template>
  <div>
    <BmPageHeader title="Riders" description="Everyone riding for you, what they owe and which bike they're on.">
      <template #actions>
        <BmButton v-if="auth.can('riders.write')" :icon="Plus" to="/riders/new">Add rider</BmButton>
      </template>
    </BmPageHeader>

    <BmFilterBar>
      <BmSearchInput v-model="filters.q" placeholder="Name, phone or rider code" class="w-full sm:w-72" />
      <BmSelect
        v-model="filters.status"
        size="sm"
        class="w-full sm:w-48"
        aria-label="Status"
        :options="[{ label: 'All statuses', value: '' }, ...riderStatusOptions]"
      />
      <BmSelect
        v-model="filters.assigned"
        size="sm"
        class="w-full sm:w-48"
        aria-label="Bike"
        :options="[
          { label: 'With or without bike', value: '' },
          { label: 'Has a bike', value: 'true' },
          { label: 'No bike', value: 'false' },
        ]"
      />
    </BmFilterBar>

    <BmCard v-if="list.error.value && !list.data.value">
      <BmEmptyState :icon="TriangleAlert" title="We couldn't load your riders" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <BmCard v-else padding="none">
      <BmTable
        :columns="[
          { key: 'fullName', label: 'Rider' },
          { key: 'motorbike', label: 'Bike', hideBelow: 'md' },
          { key: 'schedule', label: 'Target', hideBelow: 'lg' },
          { key: 'status', label: 'Status' },
          { key: 'balance', label: 'Balance', align: 'right' },
        ]"
        :rows="list.data.value?.data"
        :loading="list.pending.value"
        clickable
        :empty-icon="Users"
        :empty-title="filters.q || filters.status || filters.assigned ? 'No riders match' : 'No riders yet'"
        :empty-description="filters.q || filters.status || filters.assigned ? 'Try clearing the filters.' : 'Add your first rider to start tracking remittances.'"
        @row-click="(row) => navigateTo(`/riders/${row.id}`)"
      >
        <template #cell-fullName="{ row }">
          <div class="flex items-center gap-3">
            <BmAvatar :name="row.fullName" :src="row.photoUrl" size="sm" />
            <div class="min-w-0">
              <p class="truncate font-semibold text-ink">{{ row.fullName }}</p>
              <p class="truncate text-small text-ink-faint">{{ row.riderCode }} · {{ row.phone }}</p>
            </div>
          </div>
        </template>
        <template #cell-motorbike="{ row }">
          <span v-if="row.motorbike" class="font-semibold">{{ row.motorbike.registrationNumber }}</span>
          <span v-else class="text-ink-faint">No bike</span>
        </template>
        <template #cell-schedule="{ row }">
          <span v-if="row.schedule" class="text-ink-muted"><BmMoney :value="row.schedule.amount" /> / {{ frequencyLabel[row.schedule.frequency] }}</span>
          <span v-else class="text-ink-faint">Not set</span>
        </template>
        <template #cell-status="{ row }"><BmStatusBadge kind="rider" :status="row.status" size="sm" /></template>
        <template #cell-balance="{ row }">
          <div class="flex flex-col items-end">
            <BmMoney :value="row.balance" :class="['font-bold', balanceTone(row.balance)]" />
            <span v-if="row.pendingCount" class="text-caption font-semibold text-warning">{{ row.pendingCount }} to confirm</span>
          </div>
        </template>

        <template #mobile="{ row }">
          <div class="flex items-center gap-3">
            <BmAvatar :name="row.fullName" :src="row.photoUrl" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-body font-semibold text-ink">{{ row.fullName }}</p>
              <p class="truncate text-small text-ink-faint">{{ row.motorbike?.registrationNumber ?? 'No bike' }} · {{ row.riderCode }}</p>
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                <BmStatusBadge kind="rider" :status="row.status" size="sm" />
                <BmBadge v-if="row.pendingCount" tone="warning" size="sm">{{ row.pendingCount }} to confirm</BmBadge>
              </div>
            </div>
            <div class="flex shrink-0 flex-col items-end">
              <BmMoney :value="row.balance" :class="['text-body font-bold', balanceTone(row.balance)]" />
              <span class="text-caption text-ink-faint">{{ toCents(row.balance) < 0 ? 'credit' : 'owes' }}</span>
            </div>
          </div>
        </template>
      </BmTable>
      <BmPagination v-if="list.data.value" :page="page" :page-size="list.data.value.meta.pageSize" :total="list.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>
  </div>
</template>
