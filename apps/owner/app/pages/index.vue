<script setup lang="ts">
import {
  ArrowRight,
  CalendarCheck,
  CircleCheck,
  CircleDot,
  Clock,
  FileText,
  Motorbike,
  TriangleAlert,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  HandCoins,
  PiggyBank,
} from 'lucide-vue-next';
import { toCents, type OwnerDashboard } from '@bodamanager/shared';

useHead({ title: 'Overview' });

const api = useApi();
const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const { refresh: refreshCounts } = usePendingCounts();

const { data, pending, error, refresh } = useApiQuery(() => api.get<OwnerDashboard>('/org/dashboard'));
// Show the last saved dashboard instantly while the fresh one loads; save every fresh copy.
if (!data.value) data.value = readOwnerCache<OwnerDashboard>('dashboard');
watch(data, (d) => {
  if (d && !pending.value) writeOwnerCache('dashboard', d);
});
watch(pending, (p) => {
  if (!p && data.value) writeOwnerCache('dashboard', data.value);
});

const firstName = computed(() => auth.user?.fullName.split(' ')[0] ?? '');
const greeting = computed(() => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: auth.timezone }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
});

const today = computed(() => data.value?.today);
const progress = computed(() => {
  if (!today.value) return 0;
  const exp = toCents(today.value.expected);
  return exp > 0 ? toCents(today.value.collected) / exp : 0;
});

const todayMix = computed(() => {
  if (!today.value) return [];
  const exp = toCents(today.value.expected);
  const col = toCents(today.value.collected);
  const pen = toCents(today.value.pendingAmount);
  return [
    { label: 'Approved', value: col / 100, tone: 'success' as const },
    { label: 'Awaiting confirmation', value: pen / 100, tone: 'warning' as const },
    { label: 'Not yet declared', value: Math.max(0, exp - col - pen) / 100, tone: 'neutral' as const },
  ];
});

const trend = computed(() => {
  const t = data.value?.trend ?? [];
  return {
    labels: t.map((p) => f.date(p.date, 'short')),
    fullLabels: t.map((p) => f.date(p.date, 'long')),
    series: [
      { key: 'collected', label: 'Collected (approved)', slot: 1 as const, style: 'bar' as const, values: t.map((p) => num(p.collected)) },
      { key: 'expected', label: 'Expected', slot: 2 as const, style: 'reference' as const, values: t.map((p) => num(p.expected)) },
    ],
  };
});
const trendTotals = computed(() => {
  const t = data.value?.trend ?? [];
  const exp = t.reduce((s, p) => s + toCents(p.expected), 0);
  const col = t.reduce((s, p) => s + toCents(p.collected), 0);
  return { exp, col, rate: exp ? col / exp : null };
});

const onboarding = computed(() => {
  const o = data.value?.onboarding;
  if (!o) return null;
  const steps = [
    { done: o.hasMotorbike, label: 'Add your first motorbike', to: '/motorbikes/new' },
    { done: o.hasRider, label: 'Register a rider', to: '/riders/new' },
    { done: o.hasAssignment, label: 'Assign the rider to a bike', to: '/assignments' },
    { done: o.hasSchedule, label: "Set the rider's daily target", to: '/riders' },
    { done: o.hasApprovedPayment, label: 'Approve your first payment', to: '/payments' },
  ];
  return steps.every((s) => s.done) ? null : steps;
});

const deciding = ref<string | null>(null);
async function approveLeave(kind: 'leave' | 'sick-offs', id: string) {
  deciding.value = id;
  try {
    await api.post(`/org/${kind}/${id}/approve`, {});
    toast.success(kind === 'leave' ? 'Leave approved' : 'Sick-off approved', 'The rider has been notified.');
    await Promise.all([refresh(), refreshCounts()]);
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    deciding.value = null;
  }
}

const kpis = computed(() => {
  const d = data.value;
  if (!d) return [];
  return [
    { label: 'Motorbikes', value: f.number(d.motorbikes.total), hint: `${d.motorbikes.active} active · ${d.motorbikes.underMaintenance} in garage`, icon: Motorbike, to: '/motorbikes' },
    { label: 'Riders', value: f.number(d.riders.total), hint: `${d.riders.active} active · ${d.riders.onLeave + d.riders.sickOff} away`, icon: Users, to: '/riders' },
    { label: 'Outstanding balances', value: f.money(d.outstanding, { compact: toCents(d.outstanding) >= 10_000_000 }), hint: 'Owed by all riders', icon: HandCoins, to: '/reports?report=outstanding' },
    { label: 'Net income this month', value: f.money(d.month.netIncome), hint: `${f.money(d.month.collected)} in · ${f.money(d.month.expenses)} out`, icon: PiggyBank, to: '/reports?report=net-income' },
  ];
});
</script>

<template>
  <div class="flex flex-col gap-6">
    <!-- Error -->
    <BmCard v-if="error && !data">
      <BmEmptyState :icon="TriangleAlert" title="We couldn't load your dashboard" :description="error.message">
        <template #actions><BmButton variant="secondary" @click="refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <!-- Hero -->
    <section class="bm-gradient relative overflow-hidden rounded-hero p-6 text-white shadow-card sm:p-8">
      <div class="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-white/5" aria-hidden="true" />
      <div class="pointer-events-none absolute right-24 -bottom-28 size-56 rounded-full bg-brand-400/15" aria-hidden="true" />
      <div class="relative grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p class="text-small font-semibold text-white/70">{{ f.date(data?.date ?? new Date(), 'long') }}</p>
          <h1 class="mt-1 text-h1 font-bold text-white">{{ greeting }}{{ firstName ? `, ${firstName}` : '' }}</h1>
          <div class="mt-6">
            <p class="text-small font-semibold text-white/75">Approved today</p>
            <div v-if="pending && !data" class="mt-2 h-12 w-56 animate-pulse rounded-badge bg-white/15" />
            <p v-else class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span class="text-figure-xl font-extrabold tracking-tight">{{ f.money(today?.collected ?? '0') }}</span>
              <span class="text-body-lg text-white/75">of {{ f.money(today?.expected ?? '0') }} expected</span>
            </p>
            <div class="mt-4 max-w-md">
              <BmProgress :value="progress" tone="onDark" label="Share of today's expected collections approved" />
              <p class="mt-2 text-small text-white/75">
                {{ f.percent(progress) }} collected
                <template v-if="today && today.pendingCount"> · {{ today.pendingCount }} waiting for you ({{ f.money(today.pendingAmount) }})</template>
              </p>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
          <NuxtLink to="/payments" class="inline-flex h-11 items-center justify-between gap-3 rounded-full bg-white px-5 text-body font-bold text-brand-900 shadow-cta transition hover:bg-brand-50">
            <span class="inline-flex items-center gap-2"><Wallet :size="18" /> Review payments</span>
            <span v-if="today?.pendingCount" class="rounded-full bg-warning-bg px-2 py-0.5 text-caption font-bold text-warning">{{ today.pendingCount }}</span>
          </NuxtLink>
          <NuxtLink to="/attendance" class="inline-flex h-11 items-center gap-2 rounded-full bg-white/15 px-5 text-body font-semibold text-white transition hover:bg-white/25">
            <CalendarCheck :size="18" /> Mark attendance
          </NuxtLink>
          <NuxtLink to="/riders/new" class="inline-flex h-11 items-center gap-2 rounded-full bg-white/15 px-5 text-body font-semibold text-white transition hover:bg-white/25">
            <UserPlus :size="18" /> Add rider
          </NuxtLink>
        </div>
      </div>
    </section>

    <!-- Onboarding -->
    <BmCard v-if="onboarding" title="Get set up" description="Five steps to your first confirmed payment.">
      <ol class="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <li v-for="(s, i) in onboarding" :key="s.label">
          <NuxtLink
            :to="s.to"
            :class="['flex h-full items-start gap-3 rounded-control border p-3.5 transition', s.done ? 'border-transparent bg-brand-50 dark:bg-brand-950/50' : 'border-line hover:border-brand-300 hover:bg-hover']"
          >
            <CircleCheck v-if="s.done" :size="20" class="mt-0.5 shrink-0 text-brand-600" />
            <span v-else class="flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-line text-[11px] font-bold text-ink-faint">{{ i + 1 }}</span>
            <span :class="['text-small font-semibold', s.done ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink']">{{ s.label }}</span>
          </NuxtLink>
        </li>
      </ol>
    </BmCard>

    <!-- KPIs -->
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
      <template v-if="pending && !data">
        <BmStatTile v-for="i in 4" :key="i" label="Loading" :value="null" loading />
      </template>
      <BmStatTile v-for="k in kpis" v-else :key="k.label" :label="k.label" :value="k.value" :hint="k.hint" :icon="k.icon" :to="k.to" />
    </div>

    <div class="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
      <!-- Trend -->
      <BmCard title="Collections, last 14 days" :description="trendTotals.rate !== null ? `${f.money(String(trendTotals.col / 100))} collected of ${f.money(String(trendTotals.exp / 100))} expected (${f.percent(trendTotals.rate)})` : undefined">
        <template #actions><BmButton variant="ghost" size="sm" to="/reports" :icon-right="ArrowRight">Reports</BmButton></template>
        <div v-if="pending && !data" class="bm-skeleton h-60" />
        <BmTrendChart v-else :labels="trend.labels" :full-labels="trend.fullLabels" :series="trend.series" :format="(n) => f.money(String(n))" :height="260" title="Collected versus expected per day" />
      </BmCard>

      <!-- Today mix -->
      <BmCard title="Today's target" :description="today ? `${f.percent(today.completionRate)} of today's obligations fully settled` : undefined">
        <div v-if="pending && !data" class="bm-skeleton h-24" />
        <template v-else-if="today">
          <BmSegmentBar :segments="todayMix" :format="(n) => f.money(String(n))" />
          <div class="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-5">
            <div>
              <p class="bm-eyebrow">This month collected</p>
              <p class="mt-1 text-h2 font-bold"><BmMoney :value="data?.month.collected" /></p>
              <p class="text-small text-ink-faint">of <BmMoney :value="data?.month.expected" /> expected</p>
            </div>
            <div>
              <p class="bm-eyebrow">This month expenses</p>
              <p class="mt-1 text-h2 font-bold"><BmMoney :value="data?.month.expenses" /></p>
              <NuxtLink to="/expenses" class="text-small font-semibold text-brand-700 dark:text-brand-300">View expenses</NuxtLink>
            </div>
          </div>
        </template>
      </BmCard>
    </div>

    <div class="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
      <!-- Recent payments -->
      <BmCard title="Recent payments" padding="none">
        <template #actions><BmButton variant="ghost" size="sm" to="/payments?tab=all" :icon-right="ArrowRight">All payments</BmButton></template>
        <BmTable
          :columns="[
            { key: 'rider', label: 'Rider' },
            { key: 'amount', label: 'Amount', align: 'right' },
            { key: 'method', label: 'Method', hideBelow: 'md' },
            { key: 'status', label: 'Status' },
            { key: 'submittedAt', label: 'When', align: 'right', hideBelow: 'sm' },
          ]"
          :rows="data?.recentPayments"
          :loading="pending"
          :skeleton-rows="5"
          empty-title="No payments yet"
          empty-description="Riders' declarations appear here as they come in."
          clickable
          @row-click="(row) => navigateTo({ path: '/payments', query: { tab: 'all', open: row.id } })"
        >
          <template #cell-rider="{ row }">
            <div class="flex items-center gap-3">
              <BmAvatar :name="row.rider.fullName" size="sm" />
              <div class="min-w-0">
                <p class="truncate font-semibold text-ink">{{ row.rider.fullName }}</p>
                <p class="truncate text-small text-ink-faint">{{ row.motorbike?.registrationNumber ?? 'No bike' }}</p>
              </div>
            </div>
          </template>
          <template #cell-amount="{ row }"><BmMoney :value="row.amount" class="font-bold" /></template>
          <template #cell-method="{ row }"><span class="text-ink-muted">{{ METHOD_LABELS[row.method] }}</span></template>
          <template #cell-status="{ row }"><BmStatusBadge kind="payment" :status="row.status" size="sm" /></template>
          <template #cell-submittedAt="{ row }"><span class="text-small text-ink-muted"><BmDate :value="row.submittedAt" format="relative" /></span></template>
        </BmTable>
      </BmCard>

      <!-- Requests -->
      <BmCard title="Waiting for your decision" padding="none">
        <template #actions><BmButton variant="ghost" size="sm" to="/leave" :icon-right="ArrowRight">All</BmButton></template>
        <div v-if="pending && !data" class="space-y-3 p-5"><div v-for="i in 3" :key="i" class="bm-skeleton h-14" /></div>
        <BmEmptyState
          v-else-if="!data?.pendingLeave.length && !data?.pendingSickOffs.length"
          :icon="CircleCheck"
          compact
          title="No pending requests"
          description="Leave and sick-off requests from riders will show up here."
        />
        <ul v-else class="divide-y divide-line">
          <li v-for="l in data?.pendingLeave" :key="l.id" class="flex items-center gap-3 px-5 py-3.5">
            <BmAvatar :name="l.rider.fullName" size="sm" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-body font-semibold">{{ l.rider.fullName }}</p>
              <p class="truncate text-small text-ink-muted">{{ l.leaveType.name }} · {{ f.date(l.startDate, 'short') }}–{{ f.date(l.endDate, 'short') }} · {{ l.days }} day{{ l.days === 1 ? '' : 's' }}</p>
            </div>
            <BmButton size="sm" variant="secondary" :loading="deciding === l.id" @click="approveLeave('leave', l.id)">Approve</BmButton>
          </li>
          <li v-for="s in data?.pendingSickOffs" :key="s.id" class="flex items-center gap-3 px-5 py-3.5">
            <BmAvatar :name="s.rider.fullName" size="sm" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-body font-semibold">{{ s.rider.fullName }}</p>
              <p class="truncate text-small text-ink-muted">Sick-off · from {{ f.date(s.startDate, 'short') }}, back {{ f.date(s.expectedReturnDate, 'short') }}</p>
            </div>
            <BmButton size="sm" variant="secondary" :loading="deciding === s.id" @click="approveLeave('sick-offs', s.id)">Approve</BmButton>
          </li>
        </ul>
      </BmCard>
    </div>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
      <BmCard title="Maintenance due" padding="none">
        <div v-if="pending && !data" class="space-y-3 p-5"><div v-for="i in 2" :key="i" class="bm-skeleton h-10" /></div>
        <BmEmptyState v-else-if="!data?.maintenanceAlerts.length" :icon="Wrench" compact title="Nothing due" description="Service reminders appear here." />
        <ul v-else class="divide-y divide-line">
          <li v-for="m in data?.maintenanceAlerts" :key="m.scheduleId">
            <NuxtLink :to="`/motorbikes/${m.motorbike.id}?tab=maintenance`" class="flex items-center gap-3 px-5 py-3 hover:bg-hover">
              <span :class="['flex size-9 shrink-0 items-center justify-center rounded-full', m.overdue ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning']"><Wrench :size="16" /></span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-small font-semibold">{{ m.motorbike.registrationNumber }} · {{ m.title }}</p>
                <p class="text-caption text-ink-muted">
                  {{ m.overdue ? 'Overdue' : 'Due' }}<template v-if="m.nextDueOn"> {{ f.date(m.nextDueOn, 'short') }}</template><template v-if="m.nextDueKm"> · at {{ f.number(m.nextDueKm) }} km</template>
                </p>
              </div>
            </NuxtLink>
          </li>
        </ul>
      </BmCard>

      <BmCard title="Expiring documents" padding="none">
        <div v-if="pending && !data" class="space-y-3 p-5"><div v-for="i in 2" :key="i" class="bm-skeleton h-10" /></div>
        <BmEmptyState v-else-if="!data?.expiringDocuments.length" :icon="FileText" compact title="All documents current" description="Insurance, inspection and licence expiries appear here." />
        <ul v-else class="divide-y divide-line">
          <li v-for="d in data?.expiringDocuments" :key="`${d.kind}-${d.entityId}`">
            <NuxtLink :to="`/${d.entityType === 'Motorbike' ? 'motorbikes' : 'riders'}/${d.entityId}`" class="flex items-center gap-3 px-5 py-3 hover:bg-hover">
              <span :class="['flex size-9 shrink-0 items-center justify-center rounded-full', d.daysLeft < 0 ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning']"><TriangleAlert :size="16" /></span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-small font-semibold">{{ d.label }}</p>
                <p class="text-caption text-ink-muted">{{ d.daysLeft < 0 ? `Expired ${-d.daysLeft} days ago` : d.daysLeft === 0 ? 'Expires today' : `Expires in ${d.daysLeft} days` }} · {{ f.date(d.expiresOn) }}</p>
              </div>
            </NuxtLink>
          </li>
        </ul>
      </BmCard>

      <BmCard title="Recent activity" padding="none">
        <div v-if="pending && !data" class="space-y-3 p-5"><div v-for="i in 3" :key="i" class="bm-skeleton h-8" /></div>
        <BmEmptyState v-else-if="!data?.recentActivity.length" :icon="Clock" compact title="No activity yet" />
        <ol v-else class="relative px-5 py-4">
          <li v-for="a in data?.recentActivity" :key="a.id" class="relative flex gap-3 pb-4 last:pb-0">
            <CircleDot :size="14" class="mt-1 shrink-0 text-brand-500" />
            <div class="min-w-0">
              <p class="text-small text-ink">{{ a.summary }}</p>
              <p class="text-caption text-ink-faint">{{ a.actorName ?? 'System' }} · <BmDate :value="a.at" format="relative" /></p>
            </div>
          </li>
        </ol>
      </BmCard>
    </div>
  </div>
</template>
