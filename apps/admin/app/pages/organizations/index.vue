<script setup lang="ts">
import { Building2, Plus } from 'lucide-vue-next';
import { ORGANIZATION_STATUSES, type AdminOrganizationListItem } from '@bodamanager/shared';

useHead({ title: 'Organisations' });

const route = useRoute();
const fmt = useFormat();
const t = useAdminText();
const { load: loadPlans, options: planOptions } = usePlans();
onMounted(() => loadPlans().catch(() => undefined));

const filters = reactive({
  q: (route.query.q as string) ?? '',
  status: (route.query.status as string) ?? '',
  planId: (route.query.planId as string) ?? '',
});
const list = useAdminList<AdminOrganizationListItem>('/admin/organizations', filters);
// The top-bar search can land here while this page is already open.
watch(() => route.query.q, (q) => (filters.q = (q as string) ?? ''));

const statusOptions = [{ label: 'All statuses', value: '' }, ...ORGANIZATION_STATUSES.map((s) => ({ label: fmt.label(s), value: s }))];
const planFilterOptions = computed(() => [{ label: 'All plans', value: '' }, ...planOptions.value]);

const columns = [
  { key: 'name', label: 'Organisation' },
  { key: 'owner', label: 'Owner', hideBelow: 'md' as const },
  { key: 'status', label: 'Status' },
  { key: 'subscription', label: 'Subscription', hideBelow: 'lg' as const },
  { key: 'fleet', label: 'Bikes', align: 'right' as const },
  { key: 'riders', label: 'Riders', align: 'right' as const, hideBelow: 'sm' as const },
  { key: 'activity', label: 'Last activity', align: 'right' as const, hideBelow: 'lg' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Organisations" description="Every business on the platform, its owner, size and subscription.">
      <template #actions>
        <BmButton v-if="t.canWrite.value" to="/organizations/new" :icon="Plus">New organisation</BmButton>
      </template>
    </BmPageHeader>

    <BmFilterBar>
      <BmSearchInput v-model="filters.q" placeholder="Search name, owner or phone" class="w-full sm:w-72" />
      <BmSelect v-model="filters.status" :options="statusOptions" size="sm" class="w-44" aria-label="Status" />
      <BmSelect v-model="filters.planId" :options="planFilterOptions" size="sm" class="w-44" aria-label="Plan" />
    </BmFilterBar>

    <BmCard padding="none">
      <BmTable
        :columns="columns"
        :rows="list.rows.value"
        :loading="list.pending.value"
        dense
        clickable
        :empty-icon="Building2"
        empty-title="No organisations match"
        empty-description="Try a different search or filter."
        :class="list.pending.value && list.rows.value.length ? 'opacity-60' : ''"
        @row-click="(r) => navigateTo(`/organizations/${r.id}`)"
      >
        <template #cell-name="{ row }">
          <p class="font-semibold">{{ row.name }}</p>
          <p class="text-ink-faint">Joined {{ fmt.date(row.createdAt) }}</p>
        </template>
        <template #cell-owner="{ row }">
          <template v-if="row.owner">
            <p>{{ row.owner.fullName }}</p>
            <p class="text-ink-faint">{{ row.owner.phone ?? row.owner.email }}</p>
          </template>
          <span v-else class="text-ink-faint">—</span>
        </template>
        <template #cell-status="{ row }"><BmStatusBadge kind="organization" :status="row.status" size="sm" /></template>
        <template #cell-subscription="{ row }">
          <template v-if="row.subscription">
            <p>{{ row.subscription.plan.name }} · {{ fmt.label(row.subscription.billingCycle) }}</p>
            <p class="text-ink-faint">
              <BmStatusBadge kind="subscription" :status="row.subscription.status" size="sm" /> until {{ fmt.date(row.subscription.currentPeriodEnd) }}
            </p>
          </template>
          <span v-else class="text-ink-faint">None</span>
        </template>
        <template #cell-fleet="{ row }"><span class="bm-tabular">{{ fmt.number(row.motorbikeCount) }}</span></template>
        <template #cell-riders="{ row }"><span class="bm-tabular">{{ fmt.number(row.riderCount) }}</span></template>
        <template #cell-activity="{ row }">{{ row.lastActivityAt ? fmt.relative(row.lastActivityAt) : '—' }}</template>
      </BmTable>
      <div class="border-t border-line px-4 py-2">
        <BmPagination v-model:page="list.page.value" :page-size="list.pageSize" :total="list.total.value" />
      </div>
    </BmCard>
  </div>
</template>
