<script setup lang="ts">
import { ReceiptText } from 'lucide-vue-next';
import type { Paginated, PaymentListItem, PaymentStatus } from '@endeshapay/shared';
import { disputePaymentSchema, fieldErrors } from '@endeshapay/validation';

useHead({ title: 'History · EndeshaPay Rider' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const online = useOnline();
const { data: dash, refresh: refreshDashboard } = useRiderDashboard();

const tabs = [
  { key: 'waiting', label: 'Waiting' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'rejected', label: 'Boss said no' },
  { key: 'all', label: 'All' },
];
const tabStatuses: Record<string, PaymentStatus[] | null> = {
  waiting: ['PENDING'],
  confirmed: ['APPROVED'],
  rejected: ['REJECTED', 'DISPUTED'],
  all: null,
};
const active = ref('waiting');
const items = ref<PaymentListItem[]>([]);
const page = ref(1);
const hasMore = ref(false);
const loading = ref(false);
const error = ref<string | null>(null);

async function fetchPage(p: number) {
  const statuses = tabStatuses[active.value];
  const pageSize = 20;
  if (!statuses) {
    const r = await api.get<Paginated<PaymentListItem>>('/me/payments', { page: p, pageSize });
    return { data: r.data, more: r.meta.page * r.meta.pageSize < r.meta.total };
  }
  const results = await Promise.all(
    statuses.map((status) => api.get<Paginated<PaymentListItem>>('/me/payments', { status, page: p, pageSize })),
  );
  return {
    data: results.flatMap((r) => r.data).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    more: results.some((r) => r.meta.page * r.meta.pageSize < r.meta.total),
  };
}

async function load(reset = true) {
  loading.value = true;
  error.value = null;
  try {
    const next = reset ? 1 : page.value + 1;
    const r = await fetchPage(next);
    items.value = reset ? r.data : [...items.value, ...r.data];
    page.value = next;
    hasMore.value = r.more;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load your payments.';
  } finally {
    loading.value = false;
  }
}
watch(active, () => load(true));
onMounted(() => load(true));

// Dispute
const disputing = ref<PaymentListItem | null>(null);
const disputeReason = ref('');
const disputeError = ref<string | undefined>();
const disputeSubmitting = ref(false);

function openDispute(p: PaymentListItem) {
  disputing.value = p;
  disputeReason.value = '';
  disputeError.value = undefined;
}

async function submitDispute() {
  const parsed = disputePaymentSchema.safeParse({ reason: disputeReason.value });
  if (!parsed.success) {
    disputeError.value = fieldErrors(parsed.error).reason;
    return;
  }
  disputeSubmitting.value = true;
  try {
    await api.post(`/me/payments/${disputing.value!.id}/dispute`, parsed.data);
    toast.success('Sent. Your boss will check it again.');
    disputing.value = null;
    load(true);
    refreshDashboard({ force: true });
  } catch (e: any) {
    disputeError.value = e?.code === 'INVALID_TRANSITION' ? 'You have already asked about this payment.' : e?.message ?? 'Could not send.';
  } finally {
    disputeSubmitting.value = false;
  }
}

const emptyText: Record<string, string> = {
  waiting: 'Nothing waiting. Payments you send will wait here until your boss confirms them.',
  confirmed: 'No confirmed payments yet.',
  rejected: 'Good news: no payments were turned down.',
  all: 'No payments yet. Tap "I\'ve paid" after you send money to your boss.',
};
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-center justify-between">
      <h1 class="text-h1 font-extrabold tracking-tight">History</h1>
      <BmButton v-if="dash?.rider.canAct !== false" to="/pay" variant="primary">I've paid</BmButton>
    </div>

    <BmPaymentCalendar endpoint="/me/calendar" audience="rider" />

    <h2 class="mt-2 text-h3 font-bold text-ink">Payments</h2>
    <BmTabs v-model="active" :tabs="tabs" variant="pill" />

    <BmSkeleton v-if="loading && !items.length" class="h-20 rounded-card" />
    <BmSkeleton v-if="loading && !items.length" class="h-20 rounded-card" />

    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load(true)">Try again</BmButton>
    </div>

    <BmEmptyState v-else-if="!items.length" :icon="ReceiptText" title="Nothing here" :description="emptyText[active]" />

    <ul v-else class="flex flex-col gap-3" :class="loading ? 'opacity-60' : ''">
      <RiderPaymentRow
        v-for="p in items"
        :key="p.id"
        :payment="p"
        :can-act="dash?.rider.canAct !== false && online"
        @dispute="openDispute"
      />
    </ul>

    <BmButton v-if="hasMore" variant="secondary" size="lg" block :loading="loading" @click="load(false)">Show more</BmButton>

    <BmModal :open="!!disputing" title="Ask your boss to check again" @update:open="(v) => { if (!v) disputing = null; }">
      <p class="text-body text-ink-muted">
        Explain why you believe the payment of
        <strong class="text-ink">{{ disputing ? fmt.money(disputing.amount) : '' }}</strong>
        was sent. You can only do this once per payment.
      </p>
      <BmTextarea
        v-model="disputeReason"
        class="mt-4"
        label="Your reason"
        :rows="3"
        placeholder="e.g. I sent it at 8pm, the M-Pesa code is SGK7H2LQ4P"
        :error="disputeError"
      />
      <template #footer>
        <BmButton variant="secondary" @click="disputing = null">Cancel</BmButton>
        <BmButton variant="primary" :loading="disputeSubmitting" :disabled="!online" @click="submitDispute">Send</BmButton>
      </template>
    </BmModal>
  </div>
</template>
