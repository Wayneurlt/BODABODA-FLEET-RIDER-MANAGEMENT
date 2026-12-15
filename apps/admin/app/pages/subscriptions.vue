<script setup lang="ts">
import { CreditCard } from 'lucide-vue-next';
import { SUBSCRIPTION_STATUSES, type AdminSubscriptionListItem } from '@bodamanager/shared';

useHead({ title: 'Subscriptions' });

const route = useRoute();
const fmt = useFormat();
const filters = reactive({
  status: (route.query.status as string) ?? '',
  expiringWithinDays: (route.query.expiringWithinDays as string) ?? '',
});
const list = useAdminList<AdminSubscriptionListItem>('/admin/subscriptions', filters);

const statusOptions = [{ label: 'All statuses', value: '' }, ...SUBSCRIPTION_STATUSES.map((s) => ({ label: fmt.label(s), value: s }))];
const expiringOptions = [
  { label: 'Any end date', value: '' },
  { label: 'Ends within 7 days', value: '7' },
  { label: 'Ends within 14 days', value: '14' },
  { label: 'Ends within 30 days', value: '30' },
];

function daysLeft(iso: string) {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

const columns = [
  { key: 'organization', label: 'Organisation' },
  { key: 'plan', label: 'Plan' },
  { key: 'status', label: 'Status' },
  { key: 'amount', label: 'Amount', align: 'right' as const, hideBelow: 'sm' as const },
  { key: 'period', label: 'Current period', hideBelow: 'md' as const },
  { key: 'left', label: 'Ends', align: 'right' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Subscriptions" description="Billing state of every organisation. Payments are recorded manually from an organisation's page." />
    <BmFilterBar>
      <BmSelect v-model="filters.status" :options="statusOptions" size="sm" class="w-44" aria-label="Status" />
      <BmSelect v-model="filters.expiringWithinDays" :options="expiringOptions" size="sm" class="w-52" aria-label="Ends within" />
    </BmFilterBar>
    <BmCard padding="none">
      <BmTable
        :columns="columns"
        :rows="list.rows.value"
        :loading="list.pending.value"
        dense
        clickable
        :empty-icon="CreditCard"
        empty-title="No subscriptions match"
        :class="list.pending.value && list.rows.value.length ? 'opacity-60' : ''"
        @row-click="(r) => navigateTo(`/organizations/${r.organization.id}`)"
      >
        <template #cell-organization="{ row }">
          <p class="font-semibold">{{ row.organization.name }}</p>
          <BmStatusBadge kind="organization" :status="row.organization.status" size="sm" />
        </template>
        <template #cell-plan="{ row }">{{ row.plan.name }} <span class="text-ink-faint">· {{ fmt.label(row.billingCycle) }}</span></template>
        <template #cell-status="{ row }"><BmStatusBadge kind="subscription" :status="row.status" size="sm" /></template>
        <template #cell-amount="{ row }"><span class="bm-tabular">{{ fmt.money(row.amount) }}</span></template>
        <template #cell-period="{ row }">{{ fmt.date(row.currentPeriodStart) }} – {{ fmt.date(row.currentPeriodEnd) }}</template>
        <template #cell-left="{ row }">
          <span
            class="bm-tabular font-semibold"
            :class="daysLeft(row.currentPeriodEnd) < 0 ? 'text-danger' : daysLeft(row.currentPeriodEnd) <= 14 ? 'text-warning' : 'text-ink-muted'"
          >
            {{ daysLeft(row.currentPeriodEnd) < 0 ? `${-daysLeft(row.currentPeriodEnd)} days ago` : `in ${daysLeft(row.currentPeriodEnd)} days` }}
          </span>
        </template>
      </BmTable>
      <div class="border-t border-line px-4 py-2">
        <BmPagination v-model:page="list.page.value" :page-size="list.pageSize" :total="list.total.value" />
      </div>
    </BmCard>
  </div>
</template>
