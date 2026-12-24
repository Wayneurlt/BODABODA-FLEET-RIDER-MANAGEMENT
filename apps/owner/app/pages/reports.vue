<script setup lang="ts">
import { ChartColumn, Download, TriangleAlert } from 'lucide-vue-next';
import type {
  CollectionsReport,
  ExpenseReport,
  NetIncomeReport,
  OutstandingReport,
  ProfitabilityReport,
  RiderPerformanceReport,
} from '@endeshapay/shared';
type BmColumn = { key: string; label: string; align?: 'left' | 'right' | 'center'; hideBelow?: 'sm' | 'md' | 'lg' };

useHead({ title: 'Reports' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();

type ReportKey = 'collections' | 'rider-performance' | 'outstanding' | 'expenses' | 'profitability' | 'net-income';
const REPORTS: Array<{ key: ReportKey; label: string; short: string; description: string; path: string }> = [
  { key: 'collections', label: 'Collections', short: 'Collections', description: 'Expected versus approved money, per period.', path: '/org/reports/collections' },
  { key: 'rider-performance', label: 'Rider performance', short: 'Riders', description: 'How much each rider paid against their target, and how often on time.', path: '/org/reports/rider-performance' },
  { key: 'outstanding', label: 'Outstanding balances', short: 'Balances', description: 'What each rider owes as of the end date.', path: '/org/reports/outstanding' },
  { key: 'expenses', label: 'Expenses', short: 'Expenses', description: 'Where the money went, by category or by bike.', path: '/org/reports/expenses' },
  { key: 'profitability', label: 'Motorbike profitability', short: 'Per bike', description: 'Collections minus expenses for every bike.', path: '/org/reports/motorbike-profitability' },
  { key: 'net-income', label: 'Net income', short: 'Net income', description: 'Money in minus money out, per month.', path: '/org/reports/net-income' },
];
const isKey = (v: unknown): v is ReportKey => REPORTS.some((r) => r.key === v);
const report = ref<ReportKey>(isKey(route.query.report) ? route.query.report : 'collections');
const meta = computed(() => REPORTS.find((r) => r.key === report.value)!);

const today = todayInTz(auth.timezone);
const monthStart = `${today.slice(0, 8)}01`;
const lastMonthEnd = addDaysIso(monthStart, -1);
const presets = [
  { value: 'this-month', label: 'This month', from: monthStart, to: today },
  { value: 'last-30', label: 'Last 30 days', from: addDaysIso(today, -29), to: today },
  { value: 'last-month', label: 'Last month', from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
  { value: 'last-90', label: 'Last 90 days', from: addDaysIso(today, -89), to: today },
  { value: 'this-year', label: 'This year', from: `${today.slice(0, 4)}-01-01`, to: today },
  { value: 'custom', label: 'Custom dates', from: '', to: '' },
];
const preset = ref(report.value === 'net-income' ? 'this-year' : 'last-30');
const range = reactive({ from: addDaysIso(today, -29), to: today });
watch(
  preset,
  (p) => {
    const pr = presets.find((x) => x.value === p);
    if (pr && pr.value !== 'custom') Object.assign(range, { from: pr.from, to: pr.to });
  },
  { immediate: true },
);
const groupBy = ref<string>('day');
watch(
  report,
  (r) => {
    groupBy.value = r === 'collections' ? 'day' : r === 'expenses' ? 'category' : r === 'net-income' ? 'month' : '';
    if (r === 'net-income' && preset.value !== 'this-year') preset.value = 'this-year';
    void router.replace({ query: { ...route.query, report: r } });
  },
  { immediate: true },
);

const query = computed(() => ({ from: range.from, to: range.to, groupBy: groupBy.value || undefined }));
type AnyReport = CollectionsReport | RiderPerformanceReport | OutstandingReport | ExpenseReport | ProfitabilityReport | NetIncomeReport;
const result = useApiQuery(() => api.get<AnyReport>(meta.value.path, { ...query.value, format: 'json' }), { watch: [report, query] });
const data = computed(() => result.data.value as any);

const exporting = ref(false);
async function exportCsv() {
  exporting.value = true;
  try {
    await api.download(meta.value.path, { ...query.value, format: 'csv' }, `${report.value}-${range.from}-to-${range.to}.csv`);
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    exporting.value = false;
  }
}

const money = (n: number) => f.money(String(n));
const pct = (v: number | null | undefined) => f.percent(v ?? null);
const periodLabel = (d: string) => (groupBy.value === 'month' || report.value === 'net-income' ? new Intl.DateTimeFormat('en-KE', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : f.date(d, 'short'));

/** Chart + table definition for the current report. */
const view = computed(() => {
  const d = data.value;
  if (!d || !d.rows) return null;
  switch (report.value) {
    case 'collections': {
      const r = d as CollectionsReport;
      return {
        kind: 'trend' as const,
        labels: r.rows.map((x) => periodLabel(x.period)),
        series: [
          { key: 'collected', label: 'Collected (approved)', slot: 1 as const, style: 'bar' as const, values: r.rows.map((x) => num(x.collected)) },
          { key: 'expected', label: 'Expected', slot: 2 as const, style: 'reference' as const, values: r.rows.map((x) => num(x.expected)) },
        ],
        totals: [
          { label: 'Expected', value: f.money(r.totals.expected) },
          { label: 'Collected', value: f.money(r.totals.collected) },
          { label: 'Pending', value: f.money(r.totals.pending) },
          { label: 'Completion', value: pct(r.totals.completionRate) },
        ],
        columns: [
          { key: 'period', label: 'Period' },
          { key: 'collected', label: 'Collected', align: 'right' },
          { key: 'expected', label: 'Expected', align: 'right' },
          { key: 'pending', label: 'Pending', align: 'right', hideBelow: 'md' },
          { key: 'rejected', label: 'Rejected', align: 'right', hideBelow: 'lg' },
          { key: 'completionRate', label: 'Completion', align: 'right' },
        ] as BmColumn[],
        rows: [...r.rows].reverse().map((x) => ({ id: x.period, ...x, period: periodLabel(x.period), collected: f.money(x.collected), expected: f.money(x.expected), pending: f.money(x.pending), rejected: f.money(x.rejected), completionRate: pct(x.completionRate) })),
      };
    }
    case 'rider-performance': {
      const r = d as RiderPerformanceReport;
      const sorted = [...r.rows].sort((a, b) => num(b.collected) - num(a.collected));
      return {
        kind: 'bars' as const,
        bars: sorted.map((x) => ({ label: x.rider.fullName, value: num(x.collected), hint: `${pct(x.completionRate)} of target` })),
        totals: [
          { label: 'Expected', value: f.money(String(r.rows.reduce((s, x) => s + num(x.expected), 0))) },
          { label: 'Collected', value: f.money(String(r.rows.reduce((s, x) => s + num(x.collected), 0))) },
          { label: 'Outstanding', value: f.money(String(r.rows.reduce((s, x) => s + num(x.outstanding), 0))) },
        ],
        columns: [
          { key: 'rider', label: 'Rider' },
          { key: 'collected', label: 'Collected', align: 'right' },
          { key: 'expected', label: 'Expected', align: 'right', hideBelow: 'md' },
          { key: 'outstanding', label: 'Outstanding', align: 'right' },
          { key: 'completionRate', label: 'Completion', align: 'right' },
          { key: 'onTimeRate', label: 'On time', align: 'right', hideBelow: 'lg' },
          { key: 'rejectedCount', label: 'Rejected', align: 'right', hideBelow: 'lg' },
        ] as BmColumn[],
        rows: sorted.map((x) => ({ id: x.rider.id, riderId: x.rider.id, rider: x.rider.fullName, sub: x.motorbike?.registrationNumber ?? 'No bike', collected: f.money(x.collected), expected: f.money(x.expected), outstanding: f.money(x.outstanding), completionRate: pct(x.completionRate), onTimeRate: pct(x.onTimeRate), rejectedCount: x.rejectedCount })),
      };
    }
    case 'outstanding': {
      const r = d as OutstandingReport;
      const sorted = [...r.rows].sort((a, b) => num(b.net) - num(a.net));
      return {
        kind: 'bars' as const,
        bars: sorted.filter((x) => num(x.net) > 0).map((x) => ({ label: x.rider.fullName, value: num(x.net), hint: x.daysOverdue ? `${x.daysOverdue} days overdue` : undefined })),
        totals: [
          { label: 'Owed', value: f.money(r.totals.outstanding) },
          { label: 'Credit', value: f.money(r.totals.credit) },
          { label: 'Net', value: f.money(r.totals.net) },
        ],
        columns: [
          { key: 'rider', label: 'Rider' },
          { key: 'net', label: 'Net owed', align: 'right' },
          { key: 'outstanding', label: 'Owed', align: 'right', hideBelow: 'md' },
          { key: 'credit', label: 'Credit', align: 'right', hideBelow: 'md' },
          { key: 'daysOverdue', label: 'Days overdue', align: 'right' },
          { key: 'oldestDue', label: 'Oldest unpaid', hideBelow: 'lg' },
        ] as BmColumn[],
        rows: sorted.map((x) => ({ id: x.rider.id, riderId: x.rider.id, rider: x.rider.fullName, sub: x.motorbike?.registrationNumber ?? 'No bike', net: f.money(x.net), outstanding: f.money(x.outstanding), credit: f.money(x.credit), daysOverdue: x.daysOverdue, oldestDue: x.oldestDue ? f.date(x.oldestDue) : '—' })),
      };
    }
    case 'expenses': {
      const r = d as ExpenseReport;
      return {
        kind: 'bars' as const,
        slot: 3 as const,
        bars: r.rows.map((x) => ({ label: groupBy.value === 'category' ? humanise(x.label) : x.label, value: num(x.amount), hint: `${x.count} expenses` })),
        totals: [{ label: 'Total spent', value: f.money(r.total) }, { label: 'Expenses', value: String(r.rows.reduce((s, x) => s + x.count, 0)) }],
        columns: [
          { key: 'label', label: groupBy.value === 'category' ? 'Category' : 'Motorbike' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'count', label: 'Count', align: 'right' },
        ] as BmColumn[],
        rows: r.rows.map((x) => ({ id: x.key, label: groupBy.value === 'category' ? humanise(x.label) : x.label, amount: f.money(x.amount), count: x.count })),
      };
    }
    case 'profitability': {
      const r = d as ProfitabilityReport;
      const sorted = [...r.rows].sort((a, b) => num(b.net) - num(a.net));
      return {
        kind: 'bars' as const,
        bars: sorted.map((x) => ({ label: x.motorbike.registrationNumber, value: Math.max(0, num(x.net)), hint: `${f.money(x.collected)} in · ${f.money(x.expenses)} out` })),
        totals: [
          { label: 'Collected', value: f.money(r.totals.collected) },
          { label: 'Expenses', value: f.money(r.totals.expenses) },
          { label: 'Net', value: f.money(r.totals.net) },
        ],
        columns: [
          { key: 'bike', label: 'Motorbike' },
          { key: 'net', label: 'Net', align: 'right' },
          { key: 'collected', label: 'Collected', align: 'right', hideBelow: 'md' },
          { key: 'expenses', label: 'Expenses', align: 'right' },
          { key: 'margin', label: 'Margin', align: 'right', hideBelow: 'md' },
        ] as BmColumn[],
        rows: sorted.map((x) => ({ id: x.motorbike.id, bikeId: x.motorbike.id, bike: x.motorbike.registrationNumber, sub: `${x.motorbike.make} ${x.motorbike.model}`, net: f.money(x.net), collected: f.money(x.collected), expenses: f.money(x.expenses), margin: pct(x.margin) })),
      };
    }
    case 'net-income': {
      const r = d as NetIncomeReport;
      return {
        kind: 'trend' as const,
        labels: r.rows.map((x) => periodLabel(x.period)),
        series: [
          { key: 'collected', label: 'Collected', slot: 1 as const, style: 'bar' as const, values: r.rows.map((x) => num(x.collected)) },
          { key: 'expenses', label: 'Expenses', slot: 3 as const, style: 'line' as const, values: r.rows.map((x) => num(x.expenses)) },
        ],
        totals: [
          { label: 'Collected', value: f.money(r.totals.collected) },
          { label: 'Expenses', value: f.money(r.totals.expenses) },
          { label: 'Net income', value: f.money(r.totals.net) },
        ],
        columns: [
          { key: 'period', label: 'Month' },
          { key: 'net', label: 'Net', align: 'right' },
          { key: 'collected', label: 'Collected', align: 'right' },
          { key: 'expenses', label: 'Expenses', align: 'right' },
        ] as BmColumn[],
        rows: [...r.rows].reverse().map((x) => ({ id: x.period, period: periodLabel(x.period), net: f.money(x.net), collected: f.money(x.collected), expenses: f.money(x.expenses) })),
      };
    }
  }
  return null;
});

function openRow(row: Record<string, any>) {
  if (row.riderId) void navigateTo(`/riders/${row.riderId}`);
  else if (row.bikeId) void navigateTo(`/motorbikes/${row.bikeId}`);
}
</script>

<template>
  <div>
    <BmPageHeader title="Reports" :description="meta.description">
      <template #actions>
        <BmButton v-if="auth.can('reports.export')" variant="outline" :icon="Download" :loading="exporting" @click="exportCsv">Export CSV</BmButton>
      </template>
    </BmPageHeader>

    <!-- Report picker: scrollable chips on phones, wraps on desktop -->
    <div class="bm-scroll-x -mx-4 mb-4 px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="Report">
      <div class="flex w-max gap-2 sm:w-auto sm:flex-wrap">
        <button
          v-for="r in REPORTS"
          :key="r.key"
          type="button"
          role="tab"
          :aria-selected="report === r.key"
          :class="[
            'inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-small font-semibold transition sm:min-h-10',
            report === r.key ? 'bg-brand-800 text-white dark:bg-brand-400 dark:text-brand-950' : 'bg-surface text-ink-muted ring-1 ring-line hover:text-ink',
          ]"
          @click="report = r.key"
        >
          <span class="sm:hidden">{{ r.short }}</span><span class="hidden sm:inline">{{ r.label }}</span>
        </button>
      </div>
    </div>

    <BmFilterBar>
      <BmSelect v-model="preset" size="sm" class="sm:w-44" :options="presets.map((p) => ({ label: p.label, value: p.value }))" aria-label="Period" />
      <template v-if="preset === 'custom'">
        <BmDateInput v-model="range.from" size="sm" class="sm:w-44" :max="range.to" aria-label="From" />
        <BmDateInput v-model="range.to" size="sm" class="sm:w-44" :min="range.from" :max="today" aria-label="To" />
      </template>
      <BmSelect
        v-if="report === 'collections'"
        v-model="groupBy"
        size="sm"
        class="sm:w-36"
        :options="[{ label: 'Per day', value: 'day' }, { label: 'Per week', value: 'week' }, { label: 'Per month', value: 'month' }]"
        aria-label="Group by"
      />
      <BmSelect v-if="report === 'expenses'" v-model="groupBy" size="sm" class="sm:w-40" :options="[{ label: 'By category', value: 'category' }, { label: 'By motorbike', value: 'motorbike' }]" aria-label="Group by" />
    </BmFilterBar>
    <p class="-mt-2 mb-4 text-small text-ink-faint">
      {{ report === 'outstanding' ? `As of ${f.date(range.to)}` : `${f.date(range.from)} – ${f.date(range.to)}` }}
    </p>

    <BmCard v-if="result.error.value && !result.data.value">
      <BmEmptyState :icon="TriangleAlert" title="Couldn't load this report" :description="result.error.value.message">
        <template #actions><BmButton variant="secondary" @click="result.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <template v-else>
      <!-- Totals -->
      <div class="mb-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3 lg:grid-cols-4">
        <template v-if="result.pending.value && !view">
          <div v-for="i in 3" :key="i" class="bm-skeleton h-20 rounded-card!" />
        </template>
        <div v-for="t in view?.totals ?? []" v-else :key="t.label" class="bm-card px-4 py-3.5">
          <p class="text-small font-semibold text-ink-muted">{{ t.label }}</p>
          <p class="bm-tabular mt-1 truncate text-h2 font-bold text-ink">{{ t.value }}</p>
        </div>
      </div>

      <!-- Chart -->
      <BmCard :class="['mb-4', result.pending.value ? 'opacity-60 transition-opacity' : '']">
        <div v-if="result.pending.value && !view" class="bm-skeleton h-60" />
        <BmEmptyState v-else-if="!view?.rows.length" :icon="ChartColumn" compact title="No data for this period" description="Try a longer period." />
        <BmTrendChart v-else-if="view.kind === 'trend'" :labels="view.labels" :series="view.series" :format="money" :height="260" :title="meta.label" />
        <BmBarChart v-else-if="view.kind === 'bars'" :items="view.bars.slice(0, 12)" :format="money" :slot="'slot' in view ? view.slot : 1" />
        <p v-if="view?.kind === 'bars' && view.bars.length > 12" class="mt-3 text-small text-ink-faint">Showing the top 12. Every row is in the table below.</p>
      </BmCard>

      <!-- Table -->
      <BmCard v-if="view?.rows.length" padding="none">
        <BmTable :columns="view.columns" :rows="(view.rows as Array<Record<string, any>>)" :clickable="report === 'rider-performance' || report === 'outstanding' || report === 'profitability'" @row-click="openRow">
          <template #cell-rider="{ row }">
            <div class="min-w-0">
              <p class="font-semibold text-ink">{{ row.rider }}</p>
              <p class="text-small text-ink-faint">{{ row.sub }}</p>
            </div>
          </template>
          <template #cell-bike="{ row }">
            <div class="min-w-0">
              <p class="font-semibold text-ink">{{ row.bike }}</p>
              <p class="text-small text-ink-faint">{{ row.sub }}</p>
            </div>
          </template>
          <template #cell-period="{ value }"><span class="font-semibold text-ink">{{ value }}</span></template>
        </BmTable>
      </BmCard>
    </template>
  </div>
</template>
