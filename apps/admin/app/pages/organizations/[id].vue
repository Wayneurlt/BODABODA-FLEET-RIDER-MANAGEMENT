<script setup lang="ts">
import { Ban, Bike, CirclePlay, EyeOff, Lock, Pencil, Receipt, RefreshCw, SlidersHorizontal, Users, XCircle } from 'lucide-vue-next';
import type { AdminOrganizationDetail, OrganizationStatus, SubscriptionSummary } from '@endeshapay/shared';
import {
  adminUpdateOrganizationSchema,
  assignSubscriptionSchema,
  subscriptionPaymentSchema,
} from '@endeshapay/validation';

const route = useRoute();
const api = useApi();
const fmt = useFormat();
const toast = useToast();
const t = useAdminText();
const { load: loadPlans, options: planOptions, plans } = usePlans();

const id = computed(() => String(route.params.id));
const { data: org, pending, error, refresh } = useApiQuery(() => api.get<AdminOrganizationDetail>(`/admin/organizations/${id.value}`), {
  watch: [id],
});
useHead({ title: () => org.value?.name ?? 'Organisation' });
onMounted(() => loadPlans().catch(() => undefined));

const sub = computed<SubscriptionSummary | null>(() => org.value?.subscription ?? null);

// ── Status changes ─────────────────────────────────────
const statusAction = ref<{ status: Exclude<OrganizationStatus, 'TRIAL'>; title: string; message: string; tone: 'primary' | 'danger'; label: string } | null>(null);
const statusBusy = ref(false);
const statusActions = computed(() => {
  const s = org.value?.status;
  const all = [
    { status: 'ACTIVE' as const, label: 'Activate', icon: CirclePlay, tone: 'primary' as const, title: 'Activate this organisation?', message: 'Owners and riders regain full access.' },
    { status: 'SUSPENDED' as const, label: 'Suspend', icon: Ban, tone: 'danger' as const, title: 'Suspend this organisation?', message: 'Owners keep read-only access; riders are blocked until it is reactivated. The reason is recorded in the audit log.' },
    { status: 'DEACTIVATED' as const, label: 'Deactivate', icon: XCircle, tone: 'danger' as const, title: 'Deactivate this organisation?', message: 'Nobody in the organisation can sign in. Data is retained (never deleted) per the retention policy.' },
  ];
  return all.filter((a) => a.status !== s && !(s === 'TRIAL' && a.status === 'ACTIVE'));
});
async function changeStatus(reason?: string) {
  if (!statusAction.value) return;
  statusBusy.value = true;
  try {
    await api.post(`/admin/organizations/${id.value}/status`, { status: statusAction.value.status, reason });
    toast.success(`Organisation ${fmt.label(statusAction.value.status).toLowerCase()}`);
    statusAction.value = null;
    refresh();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not change status');
  } finally {
    statusBusy.value = false;
  }
}

// ── Edit profile ───────────────────────────────────────
const editOpen = ref(false);
const editForm = useForm(adminUpdateOrganizationSchema, {});
function openEdit() {
  const o = org.value!;
  editForm.reset({ name: o.name, phone: o.phone ?? '', email: o.email ?? '', address: o.address ?? '' });
  editOpen.value = true;
}
async function saveEdit() {
  const ok = await editForm.submit((d) => api.patch(`/admin/organizations/${id.value}`, d).then(() => true));
  if (ok !== undefined) {
    toast.success('Organisation updated');
    editOpen.value = false;
    refresh();
  }
}

// ── Plan change / renewal ──────────────────────────────
const planOpen = ref(false);
const planForm = useForm(assignSubscriptionSchema, { planId: '', billingCycle: 'MONTHLY' });
function openPlan() {
  planForm.reset({ planId: sub.value?.plan.id ?? '', billingCycle: sub.value?.billingCycle ?? 'MONTHLY' });
  planOpen.value = true;
}
const planPreview = computed(() => {
  const p = plans.value?.find((x) => x.id === planForm.values.planId);
  if (!p) return null;
  return planForm.values.billingCycle === 'ANNUAL' ? `${fmt.money(p.annualPrice)} per year` : `${fmt.money(p.monthlyPrice)} per month`;
});
async function savePlan() {
  const ok = await planForm.submit((d) => api.post(`/admin/organizations/${id.value}/subscriptions`, d).then(() => true));
  if (ok !== undefined) {
    toast.success('Subscription updated');
    planOpen.value = false;
    refresh();
  }
}

// ── Record payment ─────────────────────────────────────
const payOpen = ref(false);
const payBikes = ref<string | number>('');
const payForm = useForm(subscriptionPaymentSchema, { amount: '', method: 'MPESA', reference: '', paidAt: '', bikes: undefined });
function openPay() {
  payForm.reset({ amount: sub.value?.amount ?? '', method: 'MPESA', reference: '', paidAt: new Date().toISOString().slice(0, 16), bikes: undefined });
  payBikes.value = sub.value?.bikes ? String(sub.value.bikes) : '';
  payOpen.value = true;
}
async function savePay() {
  if (!sub.value) return;
  // Empty means "keep the number of bikes", not zero.
  payForm.values.bikes = payBikes.value === '' ? undefined : Number(payBikes.value);
  const ok = await payForm.submit((d) =>
    api.post(`/admin/subscriptions/${sub.value!.id}/payments`, { ...d, paidAt: new Date(d.paidAt).toISOString() }).then(() => true),
  );
  if (ok !== undefined) {
    toast.success('Payment recorded', 'The subscription period was extended.');
    payOpen.value = false;
    refresh();
  }
}
const methodOptions = [
  { label: 'M-Pesa', value: 'MPESA' },
  { label: 'Bank transfer', value: 'BANK_TRANSFER' },
  { label: 'Cash', value: 'CASH' },
  { label: 'Other', value: 'OTHER' },
];

// ── Special price, bikes paid for, free days ───────────
const adjustOpen = ref(false);
const adjustBusy = ref(false);
const adjust = reactive({ monthly: '' as string | number | null, annual: '' as string | number | null, bikes: '' as string | number, freeDays: '' as string | number });
function openAdjust() {
  const s = sub.value!;
  adjust.monthly = s.customPrice ? s.pricePerBike.monthly : '';
  adjust.annual = s.customPrice ? s.pricePerBike.annual : '';
  adjust.bikes = s.bikes;
  adjust.freeDays = '';
  adjustOpen.value = true;
}
async function saveAdjust() {
  if (!sub.value) return;
  const price = (v: string | number | null) => (v === '' || v === null ? null : String(v));
  const body: Record<string, unknown> = { customMonthlyPrice: price(adjust.monthly), customAnnualPrice: price(adjust.annual) };
  if (adjust.bikes !== '' && Number(adjust.bikes) !== sub.value.bikes) body.bikes = Number(adjust.bikes);
  if (adjust.freeDays !== '' && Number(adjust.freeDays) > 0) body.freeDays = Number(adjust.freeDays);
  adjustBusy.value = true;
  try {
    await api.patch(`/admin/subscriptions/${sub.value.id}`, body);
    toast.success('Subscription updated');
    adjustOpen.value = false;
    refresh();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not save');
  } finally {
    adjustBusy.value = false;
  }
}

// ── Cancel subscription ────────────────────────────────
const cancelOpen = ref(false);
const cancelBusy = ref(false);
async function cancelSub() {
  if (!sub.value) return;
  cancelBusy.value = true;
  try {
    await api.post(`/admin/subscriptions/${sub.value.id}/cancel`, {});
    toast.success('Subscription cancelled');
    cancelOpen.value = false;
    refresh();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not cancel');
  } finally {
    cancelBusy.value = false;
  }
}

const ownerColumns = [
  { key: 'fullName', label: 'Name' },
  { key: 'role', label: 'Role' },
  { key: 'contact', label: 'Contact', hideBelow: 'sm' as const },
  { key: 'lastLoginAt', label: 'Last sign in', align: 'right' as const },
];
const cycleOptions = [
  { label: 'Monthly', value: 'MONTHLY' },
  { label: 'Annual', value: 'ANNUAL' },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader :title="org?.name ?? 'Organisation'" :description="org ? `/${org.slug} · ${org.country} · ${org.timezone}` : undefined" back="/organizations" back-label="Organisations">
      <template #meta>
        <BmStatusBadge v-if="org" kind="organization" :status="org.status" />
      </template>
      <template v-if="org && t.canWrite.value" #actions>
        <BmButton variant="secondary" size="sm" :icon="Pencil" @click="openEdit">Edit</BmButton>
        <BmButton
          v-for="a in statusActions"
          :key="a.status"
          size="sm"
          :variant="a.tone === 'danger' ? 'outline' : 'primary'"
          :icon="a.icon"
          @click="statusAction = a"
        >
          {{ a.label }}
        </BmButton>
      </template>
    </BmPageHeader>

    <div v-if="error && !org" class="bm-card p-5">
      <p class="font-semibold">{{ error.status === 404 ? 'Organisation not found' : 'Could not load the organisation' }}</p>
      <p class="text-ink-muted">{{ error.message }}</p>
      <BmButton class="mt-3" variant="secondary" size="sm" @click="refresh">Retry</BmButton>
    </div>
    <BmSkeleton v-else-if="!org && pending" class="h-64 rounded-card" />

    <template v-else-if="org">
      <div class="flex items-start gap-3 rounded-card border border-info/25 bg-info-bg px-4 py-3 text-info">
        <EyeOff class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Platform staff see this organisation's profile, owners, size and billing only. Riders, payments, attendance, leave and documents
          belong to the organisation and are not visible here. Exceptional access requires a time-limited grant from the owner, and every
          use of it is audited.
        </p>
      </div>

      <div v-if="org.status === 'SUSPENDED' && org.suspendedReason" class="rounded-card bg-warning-bg px-4 py-3 text-warning">
        Suspended {{ fmt.dateTime(org.suspendedAt) }}: {{ org.suspendedReason }}
      </div>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <BmStatTile label="Motorbikes" :value="fmt.number(org.motorbikeCount)" :icon="Bike" />
        <BmStatTile label="Riders" :value="fmt.number(org.riderCount)" :hint="`${org.activity.activeRiders} active`" :icon="Users" />
        <BmStatTile label="Payments (30 days)" :value="fmt.number(org.activity.paymentsLast30d)" hint="Count only, no amounts" :icon="Receipt" />
        <BmStatTile label="Last owner sign in" :value="org.activity.lastLoginAt ? fmt.relative(org.activity.lastLoginAt) : 'Never'" :icon="Lock" />
      </div>

      <div class="grid grid-cols-1 [&>*]:min-w-0 gap-4 xl:grid-cols-3">
        <BmCard title="Profile">
          <BmDescriptionList
            :columns="1"
            :items="[
              { label: 'Phone', value: org.phone },
              { label: 'Email', value: org.email },
              { label: 'Address', value: org.address },
              { label: 'Currency', value: org.currency },
              { label: 'Created', value: fmt.dateTime(org.createdAt) },
            ]"
          />
        </BmCard>

        <BmCard class="xl:col-span-2" title="Subscription">
          <template v-if="t.canWrite.value" #actions>
            <BmButton variant="secondary" size="sm" :icon="RefreshCw" @click="openPlan">{{ sub ? 'Change plan / renew' : 'Assign plan' }}</BmButton>
            <BmButton v-if="sub && sub.status !== 'CANCELLED'" variant="secondary" size="sm" :icon="SlidersHorizontal" @click="openAdjust">Price and bikes</BmButton>
            <BmButton v-if="sub && sub.status !== 'CANCELLED'" size="sm" :icon="Receipt" @click="openPay">Record payment</BmButton>
          </template>
          <div v-if="!sub" class="text-ink-muted">No subscription. Assign a plan to start billing.</div>
          <template v-else>
            <div class="flex flex-wrap items-center gap-3">
              <p class="text-h2 font-bold">{{ sub.plan.name }}</p>
              <BmStatusBadge kind="subscription" :status="sub.status" />
              <span class="text-ink-muted">{{ fmt.money(sub.amount) }} {{ sub.billingCycle === 'ANNUAL' ? 'per year' : 'per month' }}</span>
            </div>
            <BmDescriptionList
              class="mt-4"
              :columns="3"
              :items="[
                { label: 'Current period', value: `${fmt.date(sub.currentPeriodStart)} – ${fmt.date(sub.currentPeriodEnd)}` },
                { label: 'Trial ends', value: sub.trialEndsAt ? fmt.date(sub.trialEndsAt) : '—' },
                { label: 'Billing', value: fmt.label(sub.billingCycle) },
                { label: 'Bikes paid for', value: sub.status === 'TRIALING' ? 'All (trial)' : String(sub.bikes) },
                { label: sub.customPrice ? 'Special price per bike' : 'Price per bike', value: `${fmt.money(sub.pricePerBike.monthly)} a month · ${fmt.money(sub.pricePerBike.annual)} a year` },
              ]"
            />
            <BmButton
              v-if="t.canWrite.value && sub.status !== 'CANCELLED' && sub.status !== 'EXPIRED'"
              class="mt-4"
              variant="ghost"
              size="sm"
              @click="cancelOpen = true"
            >
              Cancel subscription
            </BmButton>
          </template>
        </BmCard>
      </div>

      <BmCard title="Owners and managers" padding="none">
        <BmTable :columns="ownerColumns" :rows="org.owners" dense empty-title="No owner accounts">
          <template #cell-fullName="{ row }">
            <NuxtLink :to="`/users/${row.id}`" class="font-semibold hover:underline">{{ row.fullName }}</NuxtLink>
          </template>
          <template #cell-role="{ row }"><BmBadge :tone="row.role === 'OWNER' ? 'brand' : 'neutral'" size="sm">{{ fmt.label(row.role) }}</BmBadge></template>
          <template #cell-contact="{ row }">{{ row.phone ?? '' }} {{ row.email ?? '' }}</template>
          <template #cell-lastLoginAt="{ row }">{{ row.lastLoginAt ? fmt.relative(row.lastLoginAt) : 'Never' }}</template>
        </BmTable>
      </BmCard>

      <BmCard title="Subscription history">
        <p v-if="!org.subscriptionHistory.length" class="text-ink-muted">No history yet.</p>
        <ol v-else class="flex flex-col gap-4">
          <li v-for="h in org.subscriptionHistory" :key="h.id" class="rounded-control border border-line p-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-semibold">{{ h.plan.name }}</span>
              <BmStatusBadge kind="subscription" :status="h.status" size="sm" />
              <span class="text-ink-muted">{{ fmt.money(h.amount) }} · {{ fmt.label(h.billingCycle) }}</span>
              <span class="ml-auto text-ink-faint">{{ fmt.date(h.currentPeriodStart) }} – {{ fmt.date(h.currentPeriodEnd) }}</span>
            </div>
            <ul v-if="h.payments.length" class="mt-3 divide-y divide-line border-t border-line">
              <li v-for="p in h.payments" :key="p.id" class="flex flex-wrap gap-x-4 gap-y-1 py-2">
                <span class="font-semibold bm-tabular">{{ fmt.money(p.amount) }}</span>
                <span class="text-ink-muted">{{ p.provider === 'paystack' ? 'Paystack' : 'Recorded' }} · {{ fmt.label(p.method) }}<template v-if="p.bikes"> · {{ p.bikes }} bikes</template><template v-if="p.reference"> · {{ p.reference }}</template></span>
                <span class="text-ink-muted">covers {{ fmt.date(p.periodStart) }} – {{ fmt.date(p.periodEnd) }}</span>
                <span class="ml-auto text-ink-faint">paid {{ fmt.date(p.paidAt) }}</span>
              </li>
            </ul>
            <p v-else class="mt-2 text-ink-faint">No payments recorded.</p>
          </li>
        </ol>
      </BmCard>
    </template>

    <!-- Status confirmation -->
    <BmConfirmDialog
      :open="!!statusAction"
      :title="statusAction?.title ?? ''"
      :message="statusAction?.message"
      :confirm-label="statusAction?.label"
      :tone="statusAction?.tone"
      require-reason
      reason-label="Reason"
      reason-placeholder="Recorded in the audit log"
      :loading="statusBusy"
      @update:open="(v) => { if (!v) statusAction = null; }"
      @confirm="changeStatus"
    />

    <!-- Edit -->
    <BmDrawer v-model:open="editOpen" title="Edit organisation">
      <form id="org-edit" class="flex flex-col gap-4" novalidate @submit.prevent="saveEdit">
        <BmInput v-model="editForm.values.name" label="Name" :error="editForm.errors.name" />
        <BmInput v-model="editForm.values.phone" label="Phone" type="tel" :error="editForm.errors.phone" />
        <BmInput v-model="editForm.values.email" label="Email" type="email" :error="editForm.errors.email" />
        <BmTextarea v-model="editForm.values.address" label="Address" :rows="2" :error="editForm.errors.address" />
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="editOpen = false">Cancel</BmButton>
        <BmButton type="submit" form="org-edit" :loading="editForm.submitting.value">Save</BmButton>
      </template>
    </BmDrawer>

    <!-- Plan -->
    <BmModal v-model:open="planOpen" title="Change plan or renew" description="Starts a new subscription period. The previous one stays in history.">
      <form id="plan-form" class="flex flex-col gap-4" novalidate @submit.prevent="savePlan">
        <BmSelect v-model="planForm.values.planId" :options="planOptions" label="Plan" placeholder="Choose a plan" :error="planForm.errors.planId" />
        <BmSelect v-model="planForm.values.billingCycle" :options="cycleOptions" label="Billing" :error="planForm.errors.billingCycle" />
        <p v-if="planPreview" class="text-ink-muted">{{ planPreview }}</p>
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="planOpen = false">Cancel</BmButton>
        <BmButton type="submit" form="plan-form" :loading="planForm.submitting.value">Save</BmButton>
      </template>
    </BmModal>

    <!-- Special price, bikes, free days -->
    <BmModal v-model:open="adjustOpen" title="Price and bikes" description="For this owner only. Leave a price empty to use the normal price.">
      <form id="adjust-form" class="flex flex-col gap-4" novalidate @submit.prevent="saveAdjust">
        <div class="grid gap-4 sm:grid-cols-2">
          <BmMoneyInput v-model="adjust.monthly" label="Price per bike a month" placeholder="Normal price" />
          <BmMoneyInput v-model="adjust.annual" label="Price per bike a year" placeholder="Normal price" />
        </div>
        <BmInput v-model="adjust.bikes" type="number" inputmode="numeric" min="0" label="Bikes paid for" hint="The owner can add bikes up to this number without paying more." />
        <BmInput v-model="adjust.freeDays" type="number" inputmode="numeric" min="0" max="366" label="Free days to add (optional)" hint="Adds days to the trial or the paid period." />
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="adjustOpen = false">Cancel</BmButton>
        <BmButton type="submit" form="adjust-form" :loading="adjustBusy">Save</BmButton>
      </template>
    </BmModal>

    <!-- Payment -->
    <BmModal v-model:open="payOpen" title="Record subscription payment" description="For money already received. This extends the current period.">
      <form id="pay-form" class="flex flex-col gap-4" novalidate @submit.prevent="savePay">
        <BmMoneyInput v-model="payForm.values.amount" label="Amount" :error="payForm.errors.amount" />
        <BmSelect v-model="payForm.values.method" :options="methodOptions" label="Method" :error="payForm.errors.method" />
        <BmInput v-model="payForm.values.reference" label="Reference (optional)" :error="payForm.errors.reference" />
        <BmDateInput v-model="payForm.values.paidAt" type="datetime-local" label="Paid at" :error="payForm.errors.paidAt" />
        <BmInput v-model="payBikes" type="number" inputmode="numeric" min="0" label="Bikes this covers (optional)" hint="Left empty: the number of bikes paid for stays as it is." :error="payForm.errors.bikes" />
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="payOpen = false">Cancel</BmButton>
        <BmButton type="submit" form="pay-form" :loading="payForm.submitting.value">Record payment</BmButton>
      </template>
    </BmModal>

    <BmConfirmDialog
      v-model:open="cancelOpen"
      title="Cancel this subscription?"
      message="The subscription is marked cancelled and stops renewing. Its history and payments are kept."
      confirm-label="Cancel subscription"
      cancel-label="Keep it"
      tone="danger"
      :loading="cancelBusy"
      @confirm="cancelSub"
    />
  </div>
</template>
