<script setup lang="ts">
import { AlertTriangle, Bike, Building2, CalendarClock, Coins, ShieldAlert, UserRound, Users } from 'lucide-vue-next';
import type { AdminDashboard } from '@bodamanager/shared';

useHead({ title: 'Overview' });

const api = useApi();
const fmt = useFormat();
const t = useAdminText();
const { data, pending, error, refresh } = useApiQuery(() => api.get<AdminDashboard>('/admin/dashboard'));

const registrations = computed(() => {
  const rows = data.value?.newRegistrations ?? [];
  return {
    labels: rows.map((r) => fmt.date(r.date, 'short')),
    fullLabels: rows.map((r) => fmt.date(r.date)),
    series: [{ key: 'orgs', label: 'New organisations', slot: 1 as const, style: 'bar' as const, values: rows.map((r) => r.count) }],
    total: rows.reduce((s, r) => s + r.count, 0),
  };
});

const subSegments = computed(() => {
  const s = data.value?.subscriptions;
  if (!s) return [];
  return [
    { label: 'Active', value: s.active, tone: 'success' as const },
    { label: 'Trialing', value: s.trialing, tone: 'info' as const },
    { label: 'Past due', value: s.pastDue, tone: 'warning' as const },
    { label: 'Expired', value: s.expired, tone: 'danger' as const },
  ];
});

const revenueDelta = computed(() => {
  const r = data.value?.revenue;
  if (!r) return undefined;
  const now = t.shillings(r.thisMonth);
  const last = t.shillings(r.lastMonth);
  if (!last) return undefined;
  const pct = (now - last) / last;
  return { text: `${pct >= 0 ? '+' : ''}${fmt.percent(pct)} vs last month`, tone: pct >= 0 ? ('good' as const) : ('bad' as const), dir: pct > 0 ? ('up' as const) : pct < 0 ? ('down' as const) : ('flat' as const) };
});

const orgColumns = [
  { key: 'name', label: 'Organisation' },
  { key: 'status', label: 'Status' },
  { key: 'plan', label: 'Plan', hideBelow: 'md' as const },
  { key: 'size', label: 'Fleet', align: 'right' as const },
  { key: 'createdAt', label: 'Joined', align: 'right' as const, hideBelow: 'sm' as const },
];
</script>

<template>
  <div class="flex flex-col gap-6">
    <BmPageHeader title="Platform overview" description="Live figures across every organisation. Tenant records stay private to each organisation.">
      <template #actions>
        <BmButton variant="secondary" size="sm" :loading="pending" @click="refresh">Refresh</BmButton>
      </template>
    </BmPageHeader>

    <div v-if="error && !data" class="bm-card flex items-center gap-3 p-5">
      <AlertTriangle class="size-5 text-danger" aria-hidden="true" />
      <div class="flex-1">
        <p class="font-semibold">Could not load the overview</p>
        <p class="text-ink-muted">{{ error.message }}<span v-if="error.requestId"> · Request {{ error.requestId }}</span></p>
      </div>
      <BmButton variant="secondary" size="sm" @click="refresh">Retry</BmButton>
    </div>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0" :class="pending && data ? 'opacity-60' : ''">
      <BmStatTile label="Organisations" :value="data ? fmt.number(data.organizations.total) : null" :hint="data ? `${data.organizations.active} active · ${data.organizations.trial} on trial` : undefined" :icon="Building2" :loading="!data && pending" to="/organizations" />
      <BmStatTile label="Owners" :value="data ? fmt.number(data.owners) : null" :icon="UserRound" :loading="!data && pending" to="/users?type=owner" />
      <BmStatTile label="Riders" :value="data ? fmt.number(data.riders) : null" :icon="Users" :loading="!data && pending" />
      <BmStatTile label="Motorbikes" :value="data ? fmt.number(data.motorbikes) : null" :icon="Bike" :loading="!data && pending" />
    </div>

    <div class="grid grid-cols-1 [&>*]:min-w-0 gap-4 xl:grid-cols-3">
      <BmCard class="xl:col-span-2" title="New registrations" :description="data ? `${registrations.total} organisations in the last 30 days` : 'Last 30 days'">
        <BmTrendChart
          :labels="registrations.labels"
          :full-labels="registrations.fullLabels"
          :series="registrations.series"
          :height="220"
          :loading="!data && pending"
          title="New organisations per day"
        />
      </BmCard>

      <BmCard title="Subscription revenue" description="Recorded subscription payments (KES)">
        <div class="flex flex-col gap-4">
          <BmStatTile
            label="This month"
            :value="data ? fmt.money(data.revenue.thisMonth) : null"
            :delta="revenueDelta?.text"
            :delta-tone="revenueDelta?.tone"
            :delta-direction="revenueDelta?.dir"
            :icon="Coins"
            :loading="!data && pending"
          />
          <dl class="grid grid-cols-3 gap-3 border-t border-line pt-4">
            <div>
              <dt class="bm-eyebrow">MRR</dt>
              <dd class="mt-1 text-h3 font-bold bm-tabular">{{ data ? fmt.money(data.revenue.mrr, { compact: true }) : '—' }}</dd>
            </div>
            <div>
              <dt class="bm-eyebrow">ARR</dt>
              <dd class="mt-1 text-h3 font-bold bm-tabular">{{ data ? fmt.money(data.revenue.arr, { compact: true }) : '—' }}</dd>
            </div>
            <div>
              <dt class="bm-eyebrow">Last month</dt>
              <dd class="mt-1 text-h3 font-bold bm-tabular">{{ data ? fmt.money(data.revenue.lastMonth, { compact: true }) : '—' }}</dd>
            </div>
          </dl>
        </div>
      </BmCard>
    </div>

    <div class="grid grid-cols-1 [&>*]:min-w-0 gap-4 xl:grid-cols-3">
      <BmCard title="Subscriptions" description="Current status of every organisation's subscription">
        <BmSkeleton v-if="!data" class="h-24 rounded-control" />
        <template v-else>
          <BmSegmentBar :segments="subSegments" />
          <NuxtLink
            to="/subscriptions?expiringWithinDays=14"
            class="mt-4 flex items-center gap-3 rounded-control bg-warning-bg px-3 py-2.5 text-warning hover:brightness-95"
          >
            <CalendarClock class="size-4" aria-hidden="true" />
            <span class="flex-1 font-semibold">{{ data.subscriptions.renewalsDue14d }} renewals due in the next 14 days</span>
            <span aria-hidden="true">→</span>
          </NuxtLink>
        </template>
      </BmCard>

      <BmCard class="xl:col-span-2" title="Newest organisations" padding="none">
        <template #actions><BmButton variant="ghost" size="sm" to="/organizations">View all</BmButton></template>
        <BmTable
          :columns="orgColumns"
          :rows="data?.recentOrganizations"
          :loading="!data && pending"
          dense
          clickable
          empty-title="No organisations yet"
          @row-click="(r) => navigateTo(`/organizations/${r.id}`)"
        >
          <template #cell-name="{ row }">
            <p class="font-semibold">{{ row.name }}</p>
            <p class="text-ink-faint">{{ row.owner?.fullName ?? 'No owner' }}</p>
          </template>
          <template #cell-status="{ row }"><BmStatusBadge kind="organization" :status="row.status" size="sm" /></template>
          <template #cell-plan="{ row }">{{ row.subscription?.plan.name ?? '—' }}</template>
          <template #cell-size="{ row }"><span class="bm-tabular">{{ row.motorbikeCount }} bikes · {{ row.riderCount }} riders</span></template>
          <template #cell-createdAt="{ row }">{{ fmt.date(row.createdAt) }}</template>
        </BmTable>
      </BmCard>
    </div>

    <BmCard title="Security alerts" description="Failed logins and refresh-token reuse in the last 24 hours">
      <template #actions><BmButton variant="ghost" size="sm" to="/security">All events</BmButton></template>
      <BmSkeleton v-if="!data" class="h-16 rounded-control" />
      <p v-else-if="!data.recentAuthAlerts.length" class="text-ink-muted">No alerts. Quiet is good.</p>
      <ul v-else class="divide-y divide-line">
        <li v-for="a in data.recentAuthAlerts" :key="a.id" class="flex items-center gap-3 py-2.5">
          <ShieldAlert class="size-4 shrink-0" :class="a.type === 'REFRESH_REUSE_DETECTED' ? 'text-danger' : 'text-warning'" aria-hidden="true" />
          <span class="font-semibold">{{ t.authEventLabel[a.type] ?? a.type }}</span>
          <span class="truncate text-ink-muted">{{ a.identifier ?? 'unknown' }}</span>
          <span class="ml-auto shrink-0 font-mono text-[12px] text-ink-faint">{{ a.ip ?? '—' }}</span>
          <span class="w-28 shrink-0 text-right text-ink-faint">{{ fmt.relative(a.at) }}</span>
        </li>
      </ul>
    </BmCard>
  </div>
</template>
