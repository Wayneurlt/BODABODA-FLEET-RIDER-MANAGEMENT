<script setup lang="ts">
import {
  ArrowRightLeft,
  Banknote,
  CalendarClock,
  EllipsisVertical,
  KeyRound,
  MapPin,
  MessageCircle,
  Motorbike,
  Pencil,
  Phone,
  ShieldAlert,
  Smartphone,
  Target,
  TriangleAlert,
  UserCog,
} from 'lucide-vue-next';
import { toCents, type ObligationDto, type Paginated, type PaymentListItem, type RiderDetail } from '@endeshapay/shared';
import { riderStatusSchema } from '@endeshapay/validation';

const route = useRoute();
const router = useRouter();
const api = useApi();
const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const id = computed(() => String(route.params.id));

const rider = useApiQuery(() => api.get<RiderDetail>(`/org/riders/${id.value}`), { watch: [id] });
const r = computed(() => rider.data.value);
useHead({ title: () => r.value?.fullName ?? 'Rider' });

type Tab = 'overview' | 'calendar' | 'payments' | 'obligations' | 'attendance';
const TABS: Tab[] = ['overview', 'calendar', 'payments', 'obligations', 'attendance'];
const tab = ref<Tab>(TABS.includes(route.query.tab as Tab) ? (route.query.tab as Tab) : 'overview');
watch(tab, (t) => void router.replace({ query: { ...route.query, tab: t === 'overview' ? undefined : t } }));
const tabs = computed(() => [
  { key: 'overview', label: 'Overview' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'payments', label: 'Payments', count: r.value?.pendingCount || null },
  { key: 'obligations', label: 'Dues' },
  { key: 'attendance', label: 'Attendance' },
]);

// Tab data, loaded on first view.
const payPage = ref(1);
const payments = useApiQuery(() => api.get<Paginated<PaymentListItem>>(`/org/riders/${id.value}/payments`, { page: payPage.value, pageSize: 20, sort: 'submittedAt:desc' }), {
  immediate: false,
  watch: [payPage],
});
const oblPage = ref(1);
const obligations = useApiQuery(() => api.get<Paginated<ObligationDto>>(`/org/riders/${id.value}/obligations`, { page: oblPage.value, pageSize: 20 }), {
  immediate: false,
  watch: [oblPage],
});
watch(
  tab,
  (t) => {
    if (t === 'payments' && !payments.data.value) void payments.refresh();
    if (t === 'obligations' && !obligations.data.value) void obligations.refresh();
  },
  { immediate: true },
);

function refreshAll() {
  void rider.refresh();
  if (payments.data.value) void payments.refresh();
  if (obligations.data.value) void obligations.refresh();
}

// Balance
const balanceCents = computed(() => (r.value ? toCents(r.value.balance) : 0));
const balanceLabel = computed(() => (balanceCents.value > 0 ? 'Owes you' : balanceCents.value < 0 ? 'In credit' : 'All settled'));

const frequencyText = computed(() => {
  const s = r.value?.activeSchedule;
  if (!s) return null;
  if (s.frequency === 'DAILY') return 'every day';
  if (s.frequency === 'WEEKLY') return `every ${f.dayName(s.weeklyDueDay ?? 0)}`;
  return `every ${s.customIntervalDays} days`;
});

// Modals
const editOpen = ref(false);
const scheduleOpen = ref(false);
const recordOpen = ref(false);
const statusOpen = ref(false);
const resetConfirmOpen = ref(false);
const { isHidden } = useOwnerNav();
const assignOpen = ref(false);
const waLink = computed(() => (r.value ? `https://wa.me/${r.value.phone.replace(/\D/g, '')}` : ''));

const resetting = ref(false);
const creds = ref<{ phone: string; temporaryPassword: string; textSent?: boolean } | null>(null);
const credsOpen = ref(false);
const appLinkOpen = ref(false);

const menuItems = computed(() =>
  [
    r.value?.hasLogin && { key: 'app-link', label: 'Send app link', icon: Smartphone },
    auth.can('riders.write') && { key: 'edit', label: 'Edit details', icon: Pencil },
    auth.can('remittance.manage') && { key: 'schedule', label: r.value?.activeSchedule ? 'Change target' : 'Set target', icon: Target },
    auth.can('assignments.manage') && { key: 'assign', label: r.value?.motorbike ? 'Change bike' : 'Assign a bike', icon: ArrowRightLeft },
    auth.can('riders.write') && { key: 'status', label: 'Change status', icon: UserCog },
    auth.can('riders.credentials') && { key: 'reset', label: r.value?.hasLogin ? 'Reset password' : 'Create app login', icon: KeyRound },
  ].filter(Boolean) as Array<{ key: string; label: string; icon: any }>,
);
function onMenu(key: string) {
  if (key === 'app-link') appLinkOpen.value = true;
  else if (key === 'edit') editOpen.value = true;
  else if (key === 'schedule') scheduleOpen.value = true;
  else if (key === 'status') statusOpen.value = true;
  else if (key === 'reset') resetConfirmOpen.value = true;
  else if (key === 'assign') assignOpen.value = true;
}

async function resetPassword() {
  resetting.value = true;
  try {
    const res = await api.post<{ temporaryPassword: string; textSent?: boolean }>(`/org/riders/${id.value}/reset-password`, {});
    creds.value = { phone: r.value?.phone ?? '', temporaryPassword: res.temporaryPassword, textSent: res.textSent === true };
    resetConfirmOpen.value = false;
    credsOpen.value = true;
    void rider.refresh();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    resetting.value = false;
  }
}

// Status change
const statusForm = useForm(riderStatusSchema, { status: 'ACTIVE', reason: '', effectiveOn: undefined });
watch(statusOpen, (v) => v && statusForm.reset({ status: r.value?.status ?? 'ACTIVE', reason: '', effectiveOn: undefined }));
const needsReason = computed(() => ['SUSPENDED', 'TERMINATED'].includes(String(statusForm.values.status)));
async function saveStatus() {
  const res = await statusForm.submit((data) => api.post<RiderDetail>(`/org/riders/${id.value}/status`, data));
  if (res) {
    toast.success('Status updated', `${r.value?.fullName} is now ${f.label(String(statusForm.values.status)).toLowerCase()}.`);
    statusOpen.value = false;
    void rider.refresh();
  }
}

const balanceTone = (v: string) => (toCents(v) > 0 ? 'text-danger' : toCents(v) < 0 ? 'text-success' : 'text-ink-muted');
</script>

<template>
  <div>
    <NuxtLink to="/riders" class="-my-2 mb-2 inline-flex min-h-11 items-center gap-1.5 text-small font-semibold text-ink-muted hover:text-ink sm:my-0 sm:mb-4 sm:min-h-0">
      ← Riders
    </NuxtLink>

    <BmCard v-if="rider.error.value && !r">
      <BmEmptyState :icon="TriangleAlert" :title="rider.error.value.status === 404 ? 'Rider not found' : 'We couldn\'t load this rider'" :description="rider.error.value.message">
        <template #actions><BmButton variant="secondary" to="/riders">Back to riders</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <template v-else>
      <!-- Header -->
      <section class="bm-card mb-5 p-4 sm:p-6">
        <div v-if="!r" class="flex items-center gap-4">
          <div class="bm-skeleton size-16 rounded-full" />
          <div class="flex-1 space-y-2"><div class="bm-skeleton h-6 w-48" /><div class="bm-skeleton h-4 w-32" /></div>
        </div>
        <div v-else class="flex flex-col gap-5 lg:flex-row lg:items-center">
          <div class="flex min-w-0 flex-1 items-center gap-4">
            <BmAvatar :name="r.fullName" :src="r.photoUrl" size="lg" />
            <div class="min-w-0 flex-1">
              <h1 class="text-[1.375rem] leading-7 font-bold break-words text-ink sm:text-h1">{{ r.fullName }}</h1>
              <p class="mt-0.5 text-small text-ink-muted">{{ r.riderCode }} · since {{ f.date(r.employedOn) }}</p>
              <div class="mt-2 flex flex-wrap items-center gap-1.5">
                <BmStatusBadge kind="rider" :status="r.status" size="sm" />
                <BmBadge v-if="!r.hasLogin" tone="neutral" size="sm">No app login</BmBadge>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 border-t border-line pt-4 lg:flex lg:items-center lg:gap-6 lg:border-0 lg:pt-0">
            <div>
              <p class="bm-eyebrow">{{ balanceLabel }}</p>
              <BmMoney :value="r.balance.replace('-', '')" :class="['text-h2 font-extrabold', balanceTone(r.balance)]" />
            </div>
            <div>
              <p class="bm-eyebrow">Bike</p>
              <NuxtLink v-if="r.motorbike" :to="`/motorbikes/${r.motorbike.id}`" class="inline-flex min-h-11 items-center text-body font-bold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300">{{ r.motorbike.registrationNumber }}</NuxtLink>
              <p v-else class="text-body font-semibold text-ink-faint">None</p>
            </div>
          </div>

          <div class="flex flex-wrap gap-2">
            <a :href="`tel:${r.phone}`" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-field text-ink hover:bg-line/70" :aria-label="`Call ${r.fullName}`">
              <Phone :size="18" />
            </a>
            <a :href="waLink" target="_blank" rel="noopener" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#25d366]/15 text-[#128c4a] hover:bg-[#25d366]/25" :aria-label="`WhatsApp ${r.fullName}`">
              <MessageCircle :size="18" />
            </a>
            <NuxtLink v-if="!isHidden('tracking')" to="/tracking" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-field text-ink hover:bg-line/70" :aria-label="`See ${r.fullName} on the map`">
              <MapPin :size="18" />
            </NuxtLink>
            <BmButton v-if="auth.can('payments.record')" :icon="Banknote" class="order-last basis-full sm:order-none sm:basis-auto sm:flex-1 lg:flex-none" @click="recordOpen = true">Record payment</BmButton>
            <BmMenu v-if="menuItems.length" :items="menuItems" width="w-60" @select="onMenu">
              <template #trigger>
                <button type="button" class="flex size-11 items-center justify-center rounded-full bg-field text-ink hover:bg-line/70" aria-label="More actions">
                  <EllipsisVertical :size="18" />
                </button>
              </template>
            </BmMenu>
          </div>
        </div>
      </section>

      <BmTabs v-model="tab" :tabs="tabs" class="mb-5" />

      <!-- Overview -->
      <div v-if="tab === 'overview'" class="flex flex-col gap-5">
        <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3 sm:gap-4 xl:grid-cols-4">
          <BmStatTile label="Collected this month" :value="r ? f.money(r.stats.collectedThisMonth) : null" :hint="r ? `of ${f.money(r.stats.expectedThisMonth)} expected` : undefined" :loading="!r" />
          <BmStatTile label="Outstanding" :value="r ? f.money(r.stats.outstanding) : null" :hint="r && toCents(r.stats.credit) > 0 ? `${f.money(r.stats.credit)} credit` : undefined" :loading="!r" />
          <BmStatTile label="Attendance (30 days)" :value="r ? f.percent(r.stats.attendanceRate30d) : null" :loading="!r" />
          <BmStatTile label="Leave this year" :value="r ? `${r.stats.leaveDaysThisYear} days` : null" :hint="r?.stats.openIncidents ? `${r.stats.openIncidents} open incident${r.stats.openIncidents === 1 ? '' : 's'}` : undefined" :loading="!r" />
        </div>

        <div class="grid gap-5 lg:grid-cols-2">
          <BmCard title="Target">
            <template v-if="auth.can('remittance.manage') && r" #actions>
              <BmButton size="sm" variant="secondary" :icon="Target" @click="scheduleOpen = true">{{ r.activeSchedule ? 'Change' : 'Set target' }}</BmButton>
            </template>
            <div v-if="!r" class="bm-skeleton h-16" />
            <div v-else-if="r.activeSchedule">
              <p class="text-figure font-bold text-ink"><BmMoney :value="r.activeSchedule.amount" /> <span class="text-body font-semibold text-ink-muted">{{ frequencyText }}</span></p>
              <p class="mt-1 text-small text-ink-muted">
                Due by {{ r.activeSchedule.dueTime }}
                <template v-if="r.activeSchedule.restDays.length"> · rests {{ r.activeSchedule.restDays.map((d) => f.dayName(d, true)).join(', ') }}</template>
                · since {{ f.date(r.activeSchedule.effectiveFrom) }}
              </p>
            </div>
            <BmEmptyState v-else :icon="Target" compact title="No target yet" description="Set how much this rider pays you so dues start counting." />
          </BmCard>

          <BmCard title="Current bike">
            <template v-if="auth.can('assignments.manage') && r" #actions>
              <BmButton size="sm" variant="secondary" :icon="ArrowRightLeft" @click="assignOpen = true">{{ r.currentAssignment ? 'Change' : 'Assign' }}</BmButton>
            </template>
            <div v-if="!r" class="bm-skeleton h-16" />
            <NuxtLink v-else-if="r.currentAssignment" :to="`/motorbikes/${r.currentAssignment.motorbike.id}`" class="-m-2 flex items-center gap-3 rounded-control p-2 hover:bg-hover">
              <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"><Motorbike :size="20" /></span>
              <div class="min-w-0">
                <p class="text-body font-bold text-ink">{{ r.currentAssignment.motorbike.registrationNumber }}</p>
                <p class="text-small text-ink-muted">
                  {{ r.currentAssignment.motorbike.make }} {{ r.currentAssignment.motorbike.model }} · {{ f.label(r.currentAssignment.type) }} since {{ f.date(r.currentAssignment.startsAt) }}
                </p>
              </div>
            </NuxtLink>
            <BmEmptyState v-else :icon="Motorbike" compact title="No bike assigned" />
          </BmCard>
        </div>

        <BmCard title="Details">
          <div v-if="!r" class="bm-skeleton h-32" />
          <BmDescriptionList
            v-else
            :columns="3"
            :items="[
              { label: 'Phone', value: r.phone },
              { label: 'Email', value: r.email },
              { label: 'National ID', value: r.nationalId },
              { label: 'Date of birth', value: r.dateOfBirth ? f.date(r.dateOfBirth) : null },
              { label: 'Lives in', value: r.residentialArea },
              { label: 'Emergency contact', value: `${r.emergencyContactName}${r.emergencyContactRelation ? ` (${r.emergencyContactRelation})` : ''} · ${r.emergencyContactPhone}` },
              { label: 'Licence', value: r.licenceNumber ? `${r.licenceNumber}${r.licenceClass ? ` · class ${r.licenceClass}` : ''}` : null },
              { label: 'Licence expires', value: r.licenceExpiry ? f.date(r.licenceExpiry) : null },
              { label: 'Notes', value: r.notes },
            ]"
          />
          <p v-if="r?.terminatedOn" class="mt-4 flex items-start gap-2 rounded-control bg-neutral-bg px-4 py-3 text-small text-neutral">
            <ShieldAlert :size="16" class="mt-0.5 shrink-0" /> Terminated {{ f.date(r.terminatedOn) }}<template v-if="r.terminationReason">: {{ r.terminationReason }}</template>
          </p>
        </BmCard>
      </div>

      <!-- Payments -->
      <BmCard v-else-if="tab === 'payments'" padding="none">
        <BmTable
          :columns="[
            { key: 'paidOn', label: 'Sent on' },
            { key: 'amount', label: 'Amount', align: 'right' },
            { key: 'method', label: 'Method', hideBelow: 'md' },
            { key: 'status', label: 'Status' },
            { key: 'receiptNumber', label: 'Receipt', hideBelow: 'lg' },
          ]"
          :rows="payments.data.value?.data"
          :loading="payments.pending.value"
          clickable
          empty-title="No payments yet"
          @row-click="(row) => navigateTo({ path: '/payments', query: { tab: 'all', open: row.id } })"
        >
          <template #cell-paidOn="{ row }"><BmDate :value="row.paidOn" /></template>
          <template #cell-amount="{ row }"><BmMoney :value="row.amount" class="font-bold" /></template>
          <template #cell-method="{ row }"><span class="text-ink-muted">{{ METHOD_LABELS[row.method] }}</span></template>
          <template #cell-status="{ row }"><BmStatusBadge kind="payment" :status="row.status" size="sm" /></template>
          <template #cell-receiptNumber="{ row }"><span class="font-mono text-small text-ink-muted">{{ row.receiptNumber ?? '—' }}</span></template>
          <template #mobile="{ row }">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="font-semibold text-ink"><BmDate :value="row.paidOn" /></p>
                <p class="text-small text-ink-faint">{{ METHOD_LABELS[row.method] }}<template v-if="row.transactionReference"> · {{ row.transactionReference }}</template></p>
              </div>
              <div class="flex flex-col items-end gap-1">
                <BmMoney :value="row.amount" class="font-bold" />
                <BmStatusBadge kind="payment" :status="row.status" size="sm" />
              </div>
            </div>
          </template>
        </BmTable>
        <BmPagination v-if="payments.data.value" :page="payPage" :page-size="payments.data.value.meta.pageSize" :total="payments.data.value.meta.total" @update:page="(p) => (payPage = p)" />
      </BmCard>

      <!-- Calendar: each day filled by the share of the target the rider paid -->
      <div v-else-if="tab === 'calendar'" class="mx-auto w-full max-w-md">
        <BmPaymentCalendar :endpoint="`/org/riders/${id}/calendar`" audience="owner" :rider-name="r?.fullName" />
      </div>

      <!-- Obligations -->
      <BmCard v-else-if="tab === 'obligations'" padding="none">
        <BmTable
          :columns="[
            { key: 'periodStart', label: 'Day' },
            { key: 'amountDue', label: 'Due', align: 'right' },
            { key: 'amountSettled', label: 'Paid', align: 'right' },
            { key: 'outstanding', label: 'Left', align: 'right' },
            { key: 'status', label: 'Status' },
          ]"
          :rows="obligations.data.value?.data"
          :loading="obligations.pending.value"
          :empty-icon="CalendarClock"
          empty-title="No dues yet"
          empty-description="Dues are created from the rider's target each day."
        >
          <template #cell-periodStart="{ row }">
            <BmDate :value="row.periodStart" /><template v-if="row.periodEnd !== row.periodStart"> – <BmDate :value="row.periodEnd" format="short" /></template>
          </template>
          <template #cell-amountDue="{ row }"><BmMoney :value="row.amountDue" /></template>
          <template #cell-amountSettled="{ row }"><BmMoney :value="row.amountSettled" class="text-success" /></template>
          <template #cell-outstanding="{ row }"><BmMoney :value="row.outstanding" :class="toCents(row.outstanding) > 0 ? 'font-bold text-danger' : 'text-ink-faint'" /></template>
          <template #cell-status="{ row }">
            <div class="flex flex-wrap items-center gap-1">
              <BmStatusBadge kind="obligation" :status="row.status" size="sm" />
              <BmBadge v-if="row.overdue" tone="danger" size="sm">Overdue</BmBadge>
            </div>
          </template>
          <template #mobile="{ row }">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="font-semibold text-ink"><BmDate :value="row.periodStart" /></p>
                <p class="text-small text-ink-faint">Due <BmMoney :value="row.amountDue" /> · paid <BmMoney :value="row.amountSettled" /></p>
              </div>
              <div class="flex flex-col items-end gap-1">
                <BmMoney :value="row.outstanding" :class="toCents(row.outstanding) > 0 ? 'font-bold text-danger' : 'text-ink-faint'" />
                <BmStatusBadge kind="obligation" :status="row.status" size="sm" />
              </div>
            </div>
          </template>
        </BmTable>
        <BmPagination v-if="obligations.data.value" :page="oblPage" :page-size="obligations.data.value.meta.pageSize" :total="obligations.data.value.meta.total" @update:page="(p) => (oblPage = p)" />
      </BmCard>

      <!-- Attendance: month calendar -->
      <BmCard v-else>
        <RiderAttendanceCalendar :rider-id="id" :rest-days="r?.activeSchedule?.restDays ?? []" :employed-on="r?.employedOn" />
      </BmCard>
    </template>

    <template v-if="r">
      <RiderEditDrawer v-model:open="editOpen" :rider="r" @saved="refreshAll" />
      <RiderScheduleModal v-model:open="scheduleOpen" :rider-id="r.id" :rider-name="r.fullName" :current="r.activeSchedule" @saved="refreshAll" />
      <RecordPaymentModal v-model:open="recordOpen" :rider-id="r.id" @saved="refreshAll" />
      <AssignmentModal v-model:open="assignOpen" :rider-id="r.id" @saved="refreshAll" />

      <BmModal v-model:open="statusOpen" title="Change status" :description="r.fullName" size="sm">
        <form id="rider-status" class="flex flex-col gap-4" novalidate @submit.prevent="saveStatus">
          <BmSelect v-model="statusForm.values.status" label="New status" :options="riderStatusOptions" :error="statusForm.errors.status" />
          <BmDateInput v-model="statusForm.values.effectiveOn" label="From (optional)" :error="statusForm.errors.effectiveOn" />
          <BmTextarea
            v-model="statusForm.values.reason"
            :label="needsReason ? 'Reason' : 'Reason (optional)'"
            :required="needsReason"
            :rows="3"
            :error="statusForm.errors.reason"
          />
          <p v-if="statusForm.values.status === 'TERMINATED'" class="rounded-control bg-warning-bg px-4 py-3 text-small font-medium text-warning">
            Terminating ends their bike assignment and stops new dues. Their history stays.
          </p>
          <p v-if="statusForm.errors._form" class="text-small font-semibold text-danger">{{ statusForm.errors._form }}</p>
        </form>
        <template #footer>
          <BmButton variant="secondary" @click="statusOpen = false">Cancel</BmButton>
          <BmButton type="submit" form="rider-status" :variant="statusForm.values.status === 'TERMINATED' ? 'danger' : 'primary'" :loading="statusForm.submitting.value">Save status</BmButton>
        </template>
      </BmModal>

      <BmConfirmDialog
        v-model:open="resetConfirmOpen"
        :title="r.hasLogin ? `Reset ${r.fullName}'s password?` : `Create a login for ${r.fullName}?`"
        :message="r.hasLogin ? 'Their current password stops working and they are signed out everywhere. You will see a new temporary password once.' : 'You will see a temporary password once. Share it with the rider.'"
        :confirm-label="r.hasLogin ? 'Reset password' : 'Create login'"
        :loading="resetting"
        @confirm="resetPassword"
      />
      <RiderCredentialsModal v-if="appLinkOpen" v-model:open="appLinkOpen" :rider-name="r.fullName" :phone="r.phone" />
      <RiderCredentialsModal v-if="creds" v-model:open="credsOpen" :rider-name="r.fullName" :phone="creds.phone" :password="creds.temporaryPassword" :text-sent="creds.textSent" />
    </template>
  </div>
</template>
