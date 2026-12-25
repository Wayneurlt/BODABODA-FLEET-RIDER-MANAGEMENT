<script setup lang="ts">
import { ArrowRightLeft, EllipsisVertical, FileText, Pencil, Receipt, RefreshCw, TriangleAlert, Wrench, Motorbike } from 'lucide-vue-next';
import type { AssignmentDto, ExpenseDto, MaintenanceRecordDto, MotorbikeDetail, Paginated, PaymentListItem } from '@endeshapay/shared';
import { motorbikeStatusSchema } from '@endeshapay/validation';

const route = useRoute();
const router = useRouter();
const api = useApi();
const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const id = computed(() => String(route.params.id));
const today = todayInTz(auth.timezone);

const bike = useApiQuery(() => api.get<MotorbikeDetail>(`/org/motorbikes/${id.value}`), { watch: [id] });

// Per-bike billing: a bike locked, in its grace days or running out shows how to pay for it.
const { billing, load: loadBilling, verify, bikeState } = useBilling();
const checkingPayment = ref(false);
const payFor = computed(() => {
  const s = bikeState(id.value);
  return s && billing.value?.enforced && (s.state === 'LOCKED' || s.state === 'GRACE' || s.state === 'DUE_SOON') ? s : null;
});
const paidBadge = computed(() => {
  const s = bikeState(id.value);
  return s && billing.value?.enforced && s.state === 'PAID' && s.paidUntil ? `Paid until ${f.date(s.paidUntil)}` : null;
});
onMounted(async () => {
  // Back from Paystack after paying for this bike.
  const reference = takePaystackReference();
  if (reference) {
    checkingPayment.value = true;
    try {
      const res = await verify(reference);
      if (res.status === 'PAID') toast.success('Payment received', 'This bike is paid for. You can give it a rider.');
      else if (res.status === 'FAILED') toast.error('The payment did not go through', 'Nothing was charged. Try again.');
      else toast.info('Payment still processing', 'This page updates when Paystack confirms it.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      checkingPayment.value = false;
    }
  }
  await loadBilling().catch(() => undefined);
});
const m = computed(() => bike.data.value);
useHead({ title: () => m.value?.registrationNumber ?? 'Motorbike' });

type Tab = 'overview' | 'assignments' | 'payments' | 'maintenance' | 'expenses';
const TABS: Tab[] = ['overview', 'assignments', 'payments', 'maintenance', 'expenses'];
const tab = ref<Tab>(TABS.includes(route.query.tab as Tab) ? (route.query.tab as Tab) : 'overview');
watch(tab, (t) => void router.replace({ query: { ...route.query, tab: t === 'overview' ? undefined : t } }));
const tabs = [
  { key: 'overview', label: 'Overview' },
  { key: 'assignments', label: 'Riders' },
  { key: 'payments', label: 'Payments' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'expenses', label: 'Expenses' },
];

/** Accepts either a paginated envelope or a bare array. */
const rows = <T,>(d: Paginated<T> | T[] | null) => (Array.isArray(d) ? d : (d?.data ?? []));
const assignments = useApiQuery(() => api.get<Paginated<AssignmentDto> | AssignmentDto[]>(`/org/motorbikes/${id.value}/assignments`, { pageSize: 50 }), { immediate: false });
const payments = useApiQuery(() => api.get<Paginated<PaymentListItem>>(`/org/motorbikes/${id.value}/payments`, { pageSize: 25, sort: 'submittedAt:desc' }), { immediate: false });
const maintenance = useApiQuery(() => api.get<Paginated<MaintenanceRecordDto> | MaintenanceRecordDto[]>(`/org/motorbikes/${id.value}/maintenance`, { pageSize: 50 }), { immediate: false });
const expenses = useApiQuery(() => api.get<Paginated<ExpenseDto> | ExpenseDto[]>(`/org/motorbikes/${id.value}/expenses`, { pageSize: 50 }), { immediate: false });
const loaders = { assignments, payments, maintenance, expenses } as const;
watch(
  tab,
  (t) => {
    if (t !== 'overview' && !loaders[t].data.value) void loaders[t].refresh();
  },
  { immediate: true },
);

function daysTo(d: string | null) {
  if (!d) return null;
  return Math.round((new Date(`${d}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
}
const papers = computed(() => {
  if (!m.value) return [];
  return [
    { label: 'Insurance', date: m.value.insuranceExpiry, extra: m.value.insuranceProvider },
    { label: 'Inspection', date: m.value.inspectionExpiry, extra: null },
  ].map((p) => {
    const days = daysTo(p.date);
    const tone = days === null ? 'neutral' : days < 0 ? 'danger' : days <= 30 ? 'warning' : 'success';
    const text = days === null ? 'Not recorded' : days < 0 ? `Expired ${-days} days ago` : days === 0 ? 'Expires today' : `${days} days left`;
    return { ...p, tone: tone as 'neutral' | 'danger' | 'warning' | 'success', text };
  });
});

const editOpen = ref(false);
const statusOpen = ref(false);
const statusForm = useForm(motorbikeStatusSchema, { status: 'ACTIVE', reason: '' });
watch(statusOpen, (v) => v && statusForm.reset({ status: m.value?.status ?? 'ACTIVE', reason: '' }));
async function saveStatus() {
  const res = await statusForm.submit((data) => api.post<MotorbikeDetail>(`/org/motorbikes/${id.value}/status`, data));
  if (res) {
    toast.success('Status updated');
    statusOpen.value = false;
    void bike.refresh();
  }
}

const menuItems = computed(() =>
  [
    auth.can('motorbikes.write') && { key: 'edit', label: 'Edit details', icon: Pencil },
    auth.can('motorbikes.write') && { key: 'status', label: 'Change status', icon: RefreshCw },
    auth.can('fleetops.write') && { key: 'expense', label: 'Record an expense', icon: Receipt },
    auth.can('fleetops.write') && { key: 'service', label: 'Log maintenance', icon: Wrench },
  ].filter(Boolean) as Array<{ key: string; label: string; icon: any }>,
);
function onMenu(key: string) {
  if (key === 'edit') editOpen.value = true;
  else if (key === 'status') statusOpen.value = true;
  else if (key === 'expense') void navigateTo({ path: '/expenses', query: { new: 1, motorbikeId: id.value } });
  else if (key === 'service') void navigateTo({ path: '/maintenance', query: { new: 1, motorbikeId: id.value } });
}
</script>

<template>
  <div>
    <NuxtLink to="/motorbikes" class="-my-2 mb-2 inline-flex min-h-11 items-center gap-1.5 text-small font-semibold text-ink-muted hover:text-ink sm:my-0 sm:mb-4 sm:min-h-0">← Motorbikes</NuxtLink>

    <BmCard v-if="bike.error.value && !m">
      <BmEmptyState :icon="TriangleAlert" :title="bike.error.value.status === 404 ? 'Motorbike not found' : 'We couldn\'t load this motorbike'" :description="bike.error.value.message">
        <template #actions><BmButton variant="secondary" to="/motorbikes">Back to motorbikes</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <template v-else>
      <section class="bm-card mb-5 p-4 sm:p-6">
        <div v-if="!m" class="flex items-center gap-4">
          <div class="bm-skeleton size-14 rounded-full" />
          <div class="flex-1 space-y-2"><div class="bm-skeleton h-6 w-40" /><div class="bm-skeleton h-4 w-28" /></div>
        </div>
        <div v-else class="flex flex-col gap-5 lg:flex-row lg:items-center">
          <div class="flex min-w-0 flex-1 items-center gap-4">
            <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"><Motorbike :size="26" /></span>
            <div class="min-w-0">
              <h1 class="text-[1.375rem] leading-7 font-bold text-ink sm:text-h1">{{ m.registrationNumber }}</h1>
              <p class="text-small text-ink-muted">{{ m.make }} {{ m.model }}<template v-if="m.year"> · {{ m.year }}</template><template v-if="m.colour"> · {{ m.colour }}</template></p>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <BmStatusBadge kind="motorbike" :status="m.status" size="sm" />
                <BmBadge size="sm">{{ f.label(m.condition) }} condition</BmBadge>
                <BmBadge v-if="paidBadge" size="sm">{{ paidBadge }}</BmBadge>
              </div>
            </div>
          </div>
          <div class="flex gap-2">
            <BmButton v-if="auth.can('assignments.manage')" :icon="ArrowRightLeft" class="flex-1 lg:flex-none" :to="`/assignments?bike=${m.id}`">
              {{ m.riders.length ? 'Change rider' : 'Assign rider' }}
            </BmButton>
            <BmMenu v-if="menuItems.length" :items="menuItems" width="w-60" @select="onMenu">
              <template #trigger>
                <button type="button" class="flex size-11 items-center justify-center rounded-full bg-field text-ink hover:bg-line/70" aria-label="More actions"><EllipsisVertical :size="18" /></button>
              </template>
            </BmMenu>
          </div>
        </div>
      </section>

      <p v-if="checkingPayment" role="status" class="mb-5 rounded-card bg-info-bg px-4 py-3 text-body font-semibold text-info">Checking your payment with Paystack…</p>
      <BikePayCard v-else-if="billing && payFor" :billing="billing" :bike="payFor" class="mb-5" />

      <BmTabs v-model="tab" :tabs="tabs" class="mb-5" />

      <div v-if="tab === 'overview'" class="flex flex-col gap-5">
        <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3 sm:gap-4 xl:grid-cols-4">
          <BmStatTile label="Collected this month" :value="m ? f.money(m.stats.collectedThisMonth) : null" :loading="!m" />
          <BmStatTile label="Expenses this month" :value="m ? f.money(m.stats.expensesThisMonth) : null" :loading="!m" />
          <BmStatTile label="Net, all time" :value="m ? f.money(m.stats.netAllTime) : null" :hint="m ? `${f.money(m.stats.collectedAllTime, { compact: true })} in · ${f.money(m.stats.expensesAllTime, { compact: true })} out` : undefined" :loading="!m" />
          <BmStatTile label="Open incidents" :value="m ? m.stats.openIncidents : null" :loading="!m" to="/incidents" />
        </div>

        <div class="grid gap-5 lg:grid-cols-2">
          <BmCard title="Rider">
            <div v-if="!m" class="bm-skeleton h-14" />
            <ul v-else-if="m.activeAssignments.length" class="-my-2 divide-y divide-line">
              <li v-for="a in m.activeAssignments" :key="a.id">
                <NuxtLink :to="`/riders/${a.rider.id}`" class="-mx-2 flex min-h-14 items-center gap-3 rounded-control px-2 py-2 hover:bg-hover">
                  <BmAvatar :name="a.rider.fullName" :src="a.rider.photoUrl" size="sm" />
                  <div class="min-w-0">
                    <p class="truncate font-semibold text-ink">{{ a.rider.fullName }}</p>
                    <p class="text-small text-ink-muted">{{ f.label(a.type) }} since {{ f.date(a.startsAt) }}<template v-if="a.plannedEndAt"> · until {{ f.date(a.plannedEndAt) }}</template></p>
                  </div>
                </NuxtLink>
              </li>
            </ul>
            <BmEmptyState v-else compact :icon="ArrowRightLeft" title="No rider on this bike" description="Assign a rider so it starts earning." />
          </BmCard>

          <BmCard title="Papers">
            <div v-if="!m" class="bm-skeleton h-14" />
            <ul v-else class="flex flex-col gap-3">
              <li v-for="p in papers" :key="p.label" class="flex items-center gap-3">
                <span :class="['flex size-10 shrink-0 items-center justify-center rounded-full', { danger: 'bg-danger-bg text-danger', warning: 'bg-warning-bg text-warning', success: 'bg-success-bg text-success', neutral: 'bg-neutral-bg text-neutral' }[p.tone]]">
                  <FileText :size="18" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-ink">{{ p.label }}<span v-if="p.extra" class="font-normal text-ink-muted"> · {{ p.extra }}</span></p>
                  <p class="text-small text-ink-muted">{{ p.date ? f.date(p.date) : '—' }}</p>
                </div>
                <BmBadge :tone="p.tone" size="sm">{{ p.text }}</BmBadge>
              </li>
            </ul>
          </BmCard>
        </div>

        <BmCard title="Details">
          <div v-if="!m" class="bm-skeleton h-28" />
          <BmDescriptionList
            v-else
            :columns="3"
            :items="[
              { label: 'Chassis number', value: m.chassisNumber },
              { label: 'Engine number', value: m.engineNumber },
              { label: 'Odometer', value: m.odometerKm !== null ? `${f.number(m.odometerKm)} km` : null },
              { label: 'Bought on', value: m.purchaseDate ? f.date(m.purchaseDate) : null },
              { label: 'Price', value: m.purchasePrice ? f.money(m.purchasePrice) : null },
              { label: 'Insurance policy', value: m.insurancePolicyNumber },
              { label: 'Branch', value: m.branch?.name },
              { label: 'Added', value: f.date(m.createdAt) },
              { label: 'Notes', value: m.notes },
            ]"
          />
        </BmCard>
      </div>

      <BmCard v-else-if="tab === 'assignments'" padding="none">
        <BmTable
          :columns="[
            { key: 'rider', label: 'Rider' },
            { key: 'type', label: 'Type', hideBelow: 'md' },
            { key: 'startsAt', label: 'From' },
            { key: 'endsAt', label: 'To' },
          ]"
          :rows="rows(assignments.data.value)"
          :loading="assignments.pending.value"
          empty-title="No riders yet"
          clickable
          @row-click="(row) => navigateTo(`/riders/${row.rider.id}`)"
        >
          <template #cell-rider="{ row }">
            <div class="flex items-center gap-3">
              <BmAvatar :name="row.rider.fullName" size="sm" />
              <span class="font-semibold">{{ row.rider.fullName }}</span>
            </div>
          </template>
          <template #cell-type="{ row }">{{ f.label(row.type) }}</template>
          <template #cell-startsAt="{ row }"><BmDate :value="row.startsAt" /></template>
          <template #cell-endsAt="{ row }">
            <BmBadge v-if="row.active" tone="success" size="sm">Current</BmBadge>
            <BmDate v-else :value="row.endsAt" />
          </template>
          <template #mobile="{ row }">
            <div class="flex items-center gap-3">
              <BmAvatar :name="row.rider.fullName" size="sm" />
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">{{ row.rider.fullName }}</p>
                <p class="text-small text-ink-faint">{{ f.date(row.startsAt) }} – {{ row.active ? 'now' : f.date(row.endsAt) }}</p>
                <p v-if="row.endedReason" class="truncate text-small text-ink-faint">{{ row.endedReason }}</p>
              </div>
              <BmBadge v-if="row.active" tone="success" size="sm">Current</BmBadge>
            </div>
          </template>
        </BmTable>
      </BmCard>

      <BmCard v-else-if="tab === 'payments'" padding="none">
        <BmTable
          :columns="[
            { key: 'rider', label: 'Rider' },
            { key: 'paidOn', label: 'Sent on', hideBelow: 'md' },
            { key: 'amount', label: 'Amount', align: 'right' },
            { key: 'status', label: 'Status' },
          ]"
          :rows="payments.data.value?.data"
          :loading="payments.pending.value"
          empty-title="No payments for this bike yet"
          clickable
          @row-click="(row) => navigateTo({ path: '/payments', query: { tab: 'all', open: row.id } })"
        >
          <template #cell-rider="{ row }"><span class="font-semibold">{{ row.rider.fullName }}</span></template>
          <template #cell-paidOn="{ row }"><BmDate :value="row.paidOn" /></template>
          <template #cell-amount="{ row }"><BmMoney :value="row.amount" class="font-bold" /></template>
          <template #cell-status="{ row }"><BmStatusBadge kind="payment" :status="row.status" size="sm" /></template>
          <template #mobile="{ row }">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="truncate font-semibold">{{ row.rider.fullName }}</p>
                <p class="text-small text-ink-faint"><BmDate :value="row.paidOn" /> · {{ METHOD_LABELS[row.method] }}</p>
              </div>
              <div class="flex flex-col items-end gap-1">
                <BmMoney :value="row.amount" class="font-bold" />
                <BmStatusBadge kind="payment" :status="row.status" size="sm" />
              </div>
            </div>
          </template>
        </BmTable>
      </BmCard>

      <BmCard v-else-if="tab === 'maintenance'" padding="none">
        <BmTable
          :columns="[
            { key: 'title', label: 'Work' },
            { key: 'serviceDate', label: 'Date', hideBelow: 'md' },
            { key: 'status', label: 'Status' },
            { key: 'totalCost', label: 'Cost', align: 'right' },
          ]"
          :rows="rows(maintenance.data.value)"
          :loading="maintenance.pending.value"
          :empty-icon="Wrench"
          empty-title="No maintenance logged"
        >
          <template #cell-title="{ row }">
            <p class="font-semibold">{{ row.title }}</p>
            <p class="text-small text-ink-faint">{{ f.label(row.type) }}<template v-if="row.garage"> · {{ row.garage }}</template></p>
          </template>
          <template #cell-serviceDate="{ row }"><BmDate :value="row.serviceDate" /></template>
          <template #cell-status="{ row }"><BmStatusBadge kind="maintenance" :status="row.status" size="sm" /></template>
          <template #cell-totalCost="{ row }"><BmMoney :value="row.totalCost" class="font-bold" /></template>
          <template #mobile="{ row }">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="truncate font-semibold">{{ row.title }}</p>
                <p class="text-small text-ink-faint"><BmDate :value="row.serviceDate" /> · {{ f.label(row.type) }}</p>
              </div>
              <div class="flex flex-col items-end gap-1">
                <BmMoney :value="row.totalCost" class="font-bold" />
                <BmStatusBadge kind="maintenance" :status="row.status" size="sm" />
              </div>
            </div>
          </template>
        </BmTable>
      </BmCard>

      <BmCard v-else padding="none">
        <BmTable
          :columns="[
            { key: 'description', label: 'Expense' },
            { key: 'expenseDate', label: 'Date', hideBelow: 'md' },
            { key: 'amount', label: 'Amount', align: 'right' },
          ]"
          :rows="rows(expenses.data.value)"
          :loading="expenses.pending.value"
          :empty-icon="Receipt"
          empty-title="No expenses recorded"
        >
          <template #cell-description="{ row }">
            <p :class="['font-semibold', row.voidedAt ? 'text-ink-faint line-through' : '']">{{ row.description }}</p>
            <p class="text-small text-ink-faint">{{ f.label(row.category) }}<template v-if="row.voidedAt"> · voided</template></p>
          </template>
          <template #cell-expenseDate="{ row }"><BmDate :value="row.expenseDate" /></template>
          <template #cell-amount="{ row }"><BmMoney :value="row.amount" :class="['font-bold', row.voidedAt ? 'text-ink-faint line-through' : '']" /></template>
          <template #mobile="{ row }">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p :class="['truncate font-semibold', row.voidedAt ? 'text-ink-faint line-through' : '']">{{ row.description }}</p>
                <p class="text-small text-ink-faint"><BmDate :value="row.expenseDate" /> · {{ f.label(row.category) }}</p>
              </div>
              <BmMoney :value="row.amount" :class="['font-bold', row.voidedAt ? 'text-ink-faint line-through' : '']" />
            </div>
          </template>
        </BmTable>
      </BmCard>
    </template>

    <template v-if="m">
      <MotorbikeEditDrawer v-model:open="editOpen" :motorbike="m" @saved="bike.refresh" />
      <BmModal v-model:open="statusOpen" title="Change status" :description="m.registrationNumber" size="sm">
        <form id="bike-status" class="flex flex-col gap-4" novalidate @submit.prevent="saveStatus">
          <BmSelect v-model="statusForm.values.status" label="New status" :options="motorbikeStatusOptions" :error="statusForm.errors.status" />
          <BmTextarea v-model="statusForm.values.reason" label="Reason (optional)" :rows="3" :error="statusForm.errors.reason" />
          <p v-if="['SOLD', 'RETIRED'].includes(String(statusForm.values.status)) && m.riders.length" class="rounded-control bg-warning-bg px-4 py-3 text-small font-medium text-warning">
            End the rider's assignment first. A sold or retired bike can't stay assigned.
          </p>
          <p v-if="statusForm.errors._form" class="text-small font-semibold text-danger">{{ statusForm.errors._form }}</p>
        </form>
        <template #footer>
          <BmButton variant="secondary" @click="statusOpen = false">Cancel</BmButton>
          <BmButton type="submit" form="bike-status" :loading="statusForm.submitting.value">Save status</BmButton>
        </template>
      </BmModal>
    </template>
  </div>
</template>
