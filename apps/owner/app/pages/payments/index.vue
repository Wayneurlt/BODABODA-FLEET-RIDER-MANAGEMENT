<script setup lang="ts">
import { Banknote, Check, CheckCheck, Clock, Download, Inbox, MessageCircle, TriangleAlert, X } from 'lucide-vue-next';
import type { BulkApproveResult, Paginated, PaymentListItem, PaymentSummary } from '@endeshapay/shared';

useHead({ title: 'Payments' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();
const lookups = useLookups();
const { refresh: refreshCounts } = usePendingCounts();

type Tab = 'pending' | 'disputed' | 'all';
const tab = ref<Tab>((['pending', 'disputed', 'all'].includes(String(route.query.tab)) ? route.query.tab : 'pending') as Tab);
const today = todayInTz(auth.timezone);
const filters = reactive({
  q: '',
  riderId: '' as string,
  method: '' as string,
  status: '' as string,
  from: addDaysIso(today, -29),
  to: today,
});
const page = ref(1);

const statusForTab = computed(() => (tab.value === 'pending' ? 'PENDING' : tab.value === 'disputed' ? 'DISPUTED' : filters.status || undefined));
const list = useApiQuery(
  () =>
    api.get<Paginated<PaymentListItem>>('/org/payments', {
      status: statusForTab.value,
      q: filters.q,
      riderId: filters.riderId,
      method: filters.method,
      from: tab.value === 'all' ? filters.from : undefined,
      to: tab.value === 'all' ? filters.to : undefined,
      page: page.value,
      pageSize: tab.value === 'all' ? 25 : 50,
      sort: tab.value === 'all' ? 'submittedAt:desc' : 'submittedAt:asc',
    }),
  { watch: [tab, page, () => ({ ...filters })] },
);
const summary = useApiQuery(() => api.get<PaymentSummary>('/org/payments/summary', { from: filters.from, to: filters.to }), { watch: [() => [filters.from, filters.to]] });

watch(tab, (t) => {
  page.value = 1;
  selected.value = [];
  void router.replace({ query: { ...route.query, tab: t } });
});
watch(
  () => ({ ...filters }),
  () => (page.value = 1),
);

const counts = computed(() => summary.data.value?.byStatus);
const tabs = computed(() => [
  { key: 'pending', label: 'To confirm', count: counts.value?.PENDING.count ?? null },
  { key: 'disputed', label: 'Rider disagrees', count: counts.value?.DISPUTED.count ?? null },
  { key: 'all', label: 'All payments' },
]);

// ── Actions ─────────────────────────────────────────────
const busyId = ref<string | null>(null);
const selected = ref<string[]>([]);
const bulkBusy = ref(false);
const rejectTarget = ref<PaymentListItem | null>(null);
const rejectOpen = ref(false);
const upholdTarget = ref<PaymentListItem | null>(null);
const upholdOpen = ref(false);
const drawerId = ref<string | null>(typeof route.query.open === 'string' ? route.query.open : null);
const drawerOpen = ref(!!drawerId.value);
const recordOpen = ref(route.query.record === '1');

function afterChange() {
  void list.refresh();
  void summary.refresh();
  void refreshCounts();
}

async function approve(p: PaymentListItem) {
  busyId.value = p.id;
  try {
    const res = await api.post<{ receiptNumber: string | null }>(`/org/payments/${p.id}/approve`, {});
    toast.success(`Approved ${f.money(p.amount)} from ${p.rider.fullName}`, res?.receiptNumber ? `Receipt ${res.receiptNumber} · rider notified` : 'Rider notified');
    selected.value = selected.value.filter((x) => x !== p.id);
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
    afterChange();
  } finally {
    busyId.value = null;
  }
}

function askReject(p: PaymentListItem) {
  rejectTarget.value = p;
  rejectOpen.value = true;
}
async function reject(reason?: string) {
  const p = rejectTarget.value;
  if (!p) return;
  busyId.value = p.id;
  try {
    await api.post(`/org/payments/${p.id}/reject`, { reason });
    toast.info(`Rejected ${f.money(p.amount)} from ${p.rider.fullName}`, 'The rider can see your reason.');
    rejectOpen.value = false;
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}
function askUphold(p: PaymentListItem) {
  upholdTarget.value = p;
  upholdOpen.value = true;
}
async function uphold(resolution?: string) {
  const p = upholdTarget.value;
  if (!p) return;
  busyId.value = p.id;
  try {
    await api.post(`/org/payments/${p.id}/uphold-rejection`, { resolution });
    toast.info('Rejection upheld', 'The dispute is closed.');
    upholdOpen.value = false;
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

async function bulkApprove() {
  if (!selected.value.length) return;
  bulkBusy.value = true;
  try {
    const res = await api.post<BulkApproveResult>('/org/payments/bulk-approve', { ids: selected.value });
    const ok = res.results.filter((r) => r.ok).length;
    const failed = res.results.filter((r) => !r.ok);
    if (ok) toast.success(`${ok} payment${ok === 1 ? '' : 's'} approved`);
    if (failed.length) toast.error(`${failed.length} could not be approved`, failed.map((r) => r.message).filter(Boolean).slice(0, 3).join(' · '));
    selected.value = [];
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    bulkBusy.value = false;
  }
}

function openDetail(p: PaymentListItem) {
  drawerId.value = p.id;
  drawerOpen.value = true;
}
watch(drawerOpen, (o) => {
  if (!o && route.query.open) void router.replace({ query: { ...route.query, open: undefined } });
});
watch(recordOpen, (o) => {
  if (!o && route.query.record) void router.replace({ query: { ...route.query, record: undefined } });
});

async function exportCsv() {
  try {
    await api.download('/org/reports/payments', { from: filters.from, to: filters.to, status: filters.status || undefined, riderId: filters.riderId || undefined, format: 'csv' }, `payments-${filters.from}-to-${filters.to}.csv`);
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

const allPendingSelected = computed(() => !!list.data.value?.data.length && list.data.value.data.every((p) => selected.value.includes(p.id)));
function toggleAll() {
  selected.value = allPendingSelected.value ? [] : (list.data.value?.data ?? []).map((p) => p.id);
}
function toggle(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter((x) => x !== id) : [...selected.value, id];
}
const selectedTotal = computed(() => (list.data.value?.data ?? []).filter((p) => selected.value.includes(p.id)).reduce((s, p) => s + Number(p.amount), 0));

onMounted(() => void lookups.loadRiders().catch(() => undefined));

const statusTiles = computed(() => {
  const c = counts.value;
  return [
    { label: 'To confirm', value: c ? f.money(c.PENDING.amount) : null, hint: c ? `${c.PENDING.count} payments` : undefined, icon: Clock },
    { label: 'Confirmed', value: c ? f.money(c.APPROVED.amount) : null, hint: c ? `${c.APPROVED.count} payments` : undefined, icon: Check },
    { label: 'Said no', value: c ? f.money(c.REJECTED.amount) : null, hint: c ? `${c.REJECTED.count} payments` : undefined, icon: X },
    { label: 'Rider disagrees', value: c ? String(c.DISPUTED.count) : null, hint: c ? `${f.money(c.DISPUTED.amount)} to look at again` : undefined, icon: MessageCircle },
  ];
});
</script>

<template>
  <div>
    <BmPageHeader title="Payments" description="What riders say they sent. Only money you confirm counts as collected.">
      <template #actions>
        <BmButton variant="outline" :icon="Download" @click="exportCsv">Export CSV</BmButton>
        <BmButton v-if="auth.can('payments.record')" :icon="Banknote" @click="recordOpen = true">Record payment</BmButton>
      </template>
    </BmPageHeader>

    <div class="mb-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3 sm:gap-4 xl:grid-cols-4 [&>*]:min-w-0">
      <BmStatTile v-for="t in statusTiles" :key="t.label" :label="t.label" :value="t.value" :hint="t.hint ? `${t.hint} · ${f.date(filters.from, 'short')}–${f.date(filters.to, 'short')}` : undefined" :icon="t.icon" :loading="summary.pending.value && !summary.data.value" />
    </div>

    <BmTabs v-model="tab" :tabs="tabs" class="mb-5" />

    <BmFilterBar>
      <BmSearchInput v-model="filters.q" placeholder="Rider, reference or receipt" class="w-full sm:w-72" />
      <BmSelect v-model="filters.riderId" size="sm" class="w-full sm:w-56" :options="[{ label: 'All riders', value: '' }, ...lookups.riderOptions.value]" aria-label="Rider" />
      <BmSelect v-model="filters.method" size="sm" class="w-full sm:w-44" :options="[{ label: 'All methods', value: '' }, ...methodOptions]" aria-label="Method" />
      <template v-if="tab === 'all'">
        <BmSelect v-model="filters.status" size="sm" class="w-full sm:w-52" :options="[{ label: 'All statuses', value: '' }, ...paymentStatusOptions]" aria-label="Status" />
      </template>
      <BmDateInput v-model="filters.from" size="sm" class="w-full sm:w-44" :max="filters.to" aria-label="From" />
      <BmDateInput v-model="filters.to" size="sm" class="w-full sm:w-44" :min="filters.from" :max="today" aria-label="To" />
    </BmFilterBar>

    <!-- Pending / disputed queue -->
    <template v-if="tab !== 'all'">
      <div v-if="tab === 'pending' && list.data.value?.data.length && auth.can('payments.approve')" class="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface px-4 py-3 ring-1 ring-line">
        <label class="inline-flex cursor-pointer items-center gap-3 text-small font-semibold text-ink-muted">
          <input type="checkbox" class="size-4 accent-[var(--color-brand-600)]" :checked="allPendingSelected" @change="toggleAll" />
          {{ selected.length ? `${selected.length} selected · ${f.money(String(selectedTotal))}` : 'Select all' }}
        </label>
        <BmButton size="sm" :icon="CheckCheck" :disabled="!selected.length" :loading="bulkBusy" @click="bulkApprove">Approve selected</BmButton>
      </div>

      <div v-if="list.pending.value && !list.data.value" class="grid gap-3">
        <div v-for="i in 4" :key="i" class="bm-skeleton h-24 rounded-card!" />
      </div>
      <BmCard v-else-if="list.error.value && !list.data.value">
        <BmEmptyState :icon="TriangleAlert" title="Couldn't load payments" :description="list.error.value.message">
          <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
        </BmEmptyState>
      </BmCard>
      <BmCard v-else-if="!list.data.value?.data.length">
        <BmEmptyState
          :icon="tab === 'pending' ? CheckCheck : Inbox"
          :title="tab === 'pending' ? 'All caught up' : 'Nothing to look at again'"
          :description="tab === 'pending' ? 'No payments are waiting for you. When a rider says they paid, it appears here.' : 'When a rider disagrees with a payment you said no to, it comes back here for a final answer.'"
        />
      </BmCard>
      <TransitionGroup v-else tag="ul" class="flex flex-col gap-3" move-class="transition duration-200" leave-active-class="transition duration-200 absolute" leave-to-class="opacity-0 translate-x-4">
        <li v-for="p in list.data.value.data" :key="p.id" :class="['bm-card flex flex-col gap-4 p-4 transition sm:p-5 lg:flex-row lg:items-center', selected.includes(p.id) ? 'ring-2 ring-brand-300' : '']">
          <div class="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
            <input
              v-if="tab === 'pending' && auth.can('payments.approve')"
              type="checkbox"
              class="mt-3 size-4 shrink-0 accent-[var(--color-brand-600)]"
              :checked="selected.includes(p.id)"
              :aria-label="`Select payment from ${p.rider.fullName}`"
              @change="toggle(p.id)"
            />
            <BmAvatar :name="p.rider.fullName" />
            <button type="button" class="min-w-0 flex-1 text-left" @click="openDetail(p)">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span class="text-body font-bold text-ink hover:underline">{{ p.rider.fullName }}</span>
                <span class="text-small text-ink-faint">{{ p.motorbike?.registrationNumber ?? 'No bike' }}</span>
                <BmStatusBadge v-if="tab === 'disputed'" kind="payment" :status="p.status" size="sm" />
              </div>
              <p class="mt-1 text-small text-ink-muted">
                {{ METHOD_LABELS[p.method] }}<template v-if="p.transactionReference"> · <span class="font-mono font-semibold text-ink">{{ p.transactionReference }}</span></template>
                · sent {{ f.date(p.paidOn, 'short') }} · <BmDate :value="p.submittedAt" format="relative" />
              </p>
              <p v-if="p.duplicateReference" class="mt-2 inline-flex items-center gap-1.5 rounded-full bg-warning-bg px-2.5 py-1 text-caption font-bold text-warning">
                <TriangleAlert :size="13" /> Reference used on another payment
              </p>
              <p v-if="p.note" class="mt-2 text-small text-ink-muted">“{{ p.note }}”</p>
              <p v-if="tab === 'disputed' && p.rejectionReason" class="mt-2 text-small text-ink-muted">You rejected: “{{ p.rejectionReason }}”</p>
            </button>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line pt-3 lg:border-0 lg:pt-0">
            <BmMoney :value="p.amount" class="text-h2 font-extrabold text-ink" />
            <!-- Wraps under the amount when space is tight, so Confirm is never pushed off screen. -->
            <div v-if="auth.can('payments.approve')" class="flex grow justify-end gap-2">
              <BmButton v-if="tab === 'pending'" variant="outline" size="sm" :icon="X" :disabled="busyId === p.id" @click="askReject(p)">Say no</BmButton>
              <BmButton v-else variant="outline" size="sm" :disabled="busyId === p.id" @click="askUphold(p)">Keep no</BmButton>
              <BmButton size="sm" :icon="Check" :loading="busyId === p.id" @click="approve(p)">Confirm</BmButton>
            </div>
          </div>
        </li>
      </TransitionGroup>
    </template>

    <!-- All payments -->
    <BmCard v-else padding="none">
      <BmTable
        :columns="[
          { key: 'rider', label: 'Rider' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'method', label: 'Method', hideBelow: 'md' },
          { key: 'paidOn', label: 'Sent on', hideBelow: 'lg' },
          { key: 'status', label: 'Status' },
          { key: 'receiptNumber', label: 'Receipt', hideBelow: 'lg' },
          { key: 'submittedAt', label: 'Submitted', align: 'right', hideBelow: 'sm' },
        ]"
        :rows="list.data.value?.data"
        :loading="list.pending.value"
        clickable
        empty-title="No payments match these filters"
        empty-description="Try a wider date range or clear the filters."
        @row-click="openDetail"
      >
        <template #cell-rider="{ row }">
          <div class="flex items-center gap-3">
            <BmAvatar :name="row.rider.fullName" size="sm" />
            <div class="min-w-0">
              <p class="truncate font-semibold">{{ row.rider.fullName }}</p>
              <p class="truncate text-small text-ink-faint">{{ row.motorbike?.registrationNumber ?? '—' }}</p>
            </div>
          </div>
        </template>
        <template #cell-amount="{ row }"><BmMoney :value="row.amount" class="font-bold" /></template>
        <template #cell-method="{ row }">
          <span class="text-ink-muted">{{ METHOD_LABELS[row.method] }}</span>
          <span v-if="row.transactionReference" class="block font-mono text-caption text-ink-faint">{{ row.transactionReference }}</span>
        </template>
        <template #cell-paidOn="{ row }"><BmDate :value="row.paidOn" class="text-ink-muted" /></template>
        <template #cell-status="{ row }"><BmStatusBadge kind="payment" :status="row.status" size="sm" /></template>
        <template #cell-receiptNumber="{ row }"><span class="font-mono text-small text-ink-muted">{{ row.receiptNumber ?? '—' }}</span></template>
        <template #cell-submittedAt="{ row }"><span class="text-small text-ink-muted"><BmDate :value="row.submittedAt" format="datetime" /></span></template>
        <template #mobile="{ row }">
          <div class="flex items-center gap-3">
            <BmAvatar :name="row.rider.fullName" size="sm" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-semibold">{{ row.rider.fullName }}</p>
              <p class="text-small text-ink-faint">{{ METHOD_LABELS[row.method] }} · <BmDate :value="row.submittedAt" format="relative" /></p>
            </div>
            <div class="flex flex-col items-end gap-1">
              <BmMoney :value="row.amount" class="font-bold" />
              <BmStatusBadge kind="payment" :status="row.status" size="sm" />
            </div>
          </div>
        </template>
      </BmTable>
      <BmPagination v-if="list.data.value" :page="page" :page-size="list.data.value.meta.pageSize" :total="list.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>

    <PaymentDetailDrawer v-model:open="drawerOpen" :payment-id="drawerId" @changed="afterChange" />
    <RecordPaymentModal v-model:open="recordOpen" @saved="afterChange" />
    <BmConfirmDialog
      v-model:open="rejectOpen"
      :title="rejectTarget ? `Reject ${f.money(rejectTarget.amount)} from ${rejectTarget.rider.fullName}?` : 'Reject payment?'"
      message="The rider sees your reason. Rejected money never reduces their balance."
      confirm-label="Reject payment"
      tone="danger"
      require-reason
      reason-label="Reason for the rider"
      reason-placeholder="e.g. Not received on M-Pesa"
      :loading="!!busyId"
      @confirm="reject"
    />
    <BmConfirmDialog
      v-model:open="upholdOpen"
      title="Uphold the rejection?"
      message="The payment stays rejected and the rider's dispute is closed."
      confirm-label="Uphold rejection"
      require-reason
      reason-label="Resolution for the rider"
      :loading="!!busyId"
      @confirm="uphold"
    />
  </div>
</template>
