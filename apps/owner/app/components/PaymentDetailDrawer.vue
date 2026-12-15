<script setup lang="ts">
import { Download, RotateCcw, TriangleAlert, Check, X } from 'lucide-vue-next';
import type { PaymentDetail } from '@bodamanager/shared';

const props = defineProps<{ paymentId: string | null }>();
const emit = defineEmits<{ changed: [] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const payment = ref<PaymentDetail | null>(null);
const loading = ref(false);
const busy = ref(false);
const rejectOpen = ref(false);
const reverseOpen = ref(false);
const upholdOpen = ref(false);

async function load() {
  if (!props.paymentId) return;
  loading.value = true;
  try {
    payment.value = await api.get<PaymentDetail>(`/org/payments/${props.paymentId}`);
  } catch (e) {
    toast.error(errorMessage(e));
    open.value = false;
  } finally {
    loading.value = false;
  }
}
watch(
  () => [open.value, props.paymentId],
  ([o]) => {
    if (o) {
      payment.value = null;
      void load();
    }
  },
  { immediate: true },
);

async function act(path: string, body: Record<string, unknown>, success: string) {
  if (!payment.value) return;
  busy.value = true;
  try {
    await api.post(`/org/payments/${payment.value.id}/${path}`, body);
    toast.success(success);
    rejectOpen.value = reverseOpen.value = upholdOpen.value = false;
    emit('changed');
    await load();
  } catch (e) {
    toast.error(errorMessage(e));
    await load();
  } finally {
    busy.value = false;
  }
}

async function receipt() {
  if (!payment.value) return;
  try {
    await api.download(`/org/payments/${payment.value.id}/receipt`, undefined, `${payment.value.receiptNumber ?? 'receipt'}.pdf`);
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

const p = computed(() => payment.value);
const details = computed(() =>
  p.value
    ? [
        { label: 'Method', value: METHOD_LABELS[p.value.method] },
        { label: 'Reference', value: p.value.transactionReference },
        { label: 'Sent on', value: f.date(p.value.paidOn) },
        { label: 'Submitted', value: f.dateTime(p.value.submittedAt) },
        { label: 'Submitted by', value: p.value.source === 'OWNER_RECORDED' ? `${p.value.submittedByName ?? 'Owner'} (recorded)` : (p.value.submittedByName ?? p.value.rider.fullName) },
        { label: 'Reviewed', value: p.value.reviewedAt ? `${f.dateTime(p.value.reviewedAt)} · ${p.value.reviewedByName ?? ''}` : null },
        { label: 'Receipt', value: p.value.receiptNumber },
        { label: 'Unallocated (credit)', value: f.money(p.value.unallocatedAmount) },
      ]
    : [],
);
</script>

<template>
  <BmDrawer v-model:open="open" size="md">
    <template #header>
      <div v-if="p" class="flex items-center gap-3">
        <BmAvatar :name="p.rider.fullName" />
        <div class="min-w-0">
          <NuxtLink :to="`/riders/${p.rider.id}`" class="block truncate text-h3 font-bold hover:underline">{{ p.rider.fullName }}</NuxtLink>
          <p class="text-small text-ink-muted">{{ p.rider.riderCode }} · {{ p.motorbike?.registrationNumber ?? 'No bike' }}</p>
        </div>
      </div>
      <div v-else class="bm-skeleton h-10 w-48" />
    </template>

    <div v-if="loading && !p" class="space-y-4">
      <div class="bm-skeleton h-16" />
      <div class="bm-skeleton h-32" />
      <div class="bm-skeleton h-24" />
    </div>

    <div v-else-if="p" class="flex flex-col gap-6">
      <div class="rounded-card bg-canvas p-5">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="bm-eyebrow">{{ p.source === 'OWNER_RECORDED' ? 'Recorded payment' : 'Declared payment' }}</p>
            <p class="mt-1 text-figure font-extrabold"><BmMoney :value="p.amount" /></p>
          </div>
          <BmStatusBadge kind="payment" :status="p.status" />
        </div>
        <p class="mt-3 text-small text-ink-muted">
          Rider's balance now: <BmMoney :value="p.riderBalance" tone="auto" class="font-bold" />
          <span v-if="Number(p.riderBalance) < 0"> (credit)</span>
        </p>
        <p v-if="p.duplicateReference" class="mt-3 flex items-start gap-2 rounded-control bg-warning-bg px-3 py-2 text-small font-semibold text-warning">
          <TriangleAlert :size="16" class="mt-0.5 shrink-0" /> Another payment uses reference {{ p.transactionReference }}. Check your M-Pesa statement before approving.
        </p>
        <p v-if="p.rejectionReason" class="mt-3 rounded-control bg-danger-bg px-3 py-2 text-small text-danger"><strong>Rejected:</strong> {{ p.rejectionReason }}</p>
        <p v-if="p.reversalReason" class="mt-3 rounded-control bg-neutral-bg px-3 py-2 text-small text-neutral"><strong>Reversed:</strong> {{ p.reversalReason }} ({{ p.reversedByName }}, {{ f.dateTime(p.reversedAt) }})</p>
        <p v-if="p.note" class="mt-3 text-small text-ink-muted"><strong class="text-ink">Rider's note:</strong> {{ p.note }}</p>
      </div>

      <BmDescriptionList :items="details" />

      <section v-if="p.allocations.length">
        <h3 class="mb-2 text-h3 font-bold">Allocated to</h3>
        <ul class="divide-y divide-line rounded-control border border-line">
          <li v-for="a in p.allocations" :key="a.id" class="flex items-center justify-between gap-3 px-4 py-2.5 text-small">
            <span :class="a.reversedAt ? 'text-ink-faint line-through' : 'text-ink'">
              {{ a.periodStart === a.periodEnd ? f.date(a.periodStart) : `${f.date(a.periodStart, 'short')} – ${f.date(a.periodEnd)}` }}
            </span>
            <BmMoney :value="a.amount" :class="['font-semibold', a.reversedAt ? 'text-ink-faint line-through' : '']" />
          </li>
        </ul>
      </section>

      <section v-if="p.disputes.length">
        <h3 class="mb-2 text-h3 font-bold">Dispute</h3>
        <div v-for="d in p.disputes" :key="d.id" class="rounded-control border border-line p-4 text-small">
          <div class="mb-1 flex items-center justify-between"><BmStatusBadge kind="dispute" :status="d.status" size="sm" /><BmDate :value="d.createdAt" format="relative" class="text-ink-faint" /></div>
          <p class="text-ink">“{{ d.reason }}”</p>
          <p v-if="d.resolution" class="mt-2 text-ink-muted"><strong>Resolution:</strong> {{ d.resolution }}</p>
        </div>
      </section>

      <section v-if="p.history.length">
        <h3 class="mb-2 text-h3 font-bold">History</h3>
        <ol class="space-y-3 border-l-2 border-line pl-4">
          <li v-for="h in p.history" :key="h.id" class="text-small">
            <p class="text-ink">{{ h.summary }}</p>
            <p class="text-caption text-ink-faint">{{ h.actorName ?? 'System' }} · {{ f.dateTime(h.at) }}</p>
          </li>
        </ol>
      </section>
    </div>

    <template v-if="p" #footer>
      <BmButton v-if="p.status === 'APPROVED'" variant="secondary" :icon="Download" @click="receipt">Receipt</BmButton>
      <BmButton v-if="p.status === 'APPROVED' && auth.can('payments.reverse')" variant="ghost" :icon="RotateCcw" @click="reverseOpen = true">Reverse</BmButton>
      <template v-if="auth.can('payments.approve')">
        <BmButton v-if="p.status === 'PENDING'" variant="outline" :icon="X" @click="rejectOpen = true">Reject</BmButton>
        <BmButton v-if="p.status === 'DISPUTED'" variant="outline" @click="upholdOpen = true">Uphold rejection</BmButton>
        <BmButton v-if="p.status === 'PENDING' || p.status === 'DISPUTED'" :icon="Check" :loading="busy" @click="act('approve', {}, 'Payment approved')">Approve</BmButton>
      </template>
    </template>
  </BmDrawer>

  <BmConfirmDialog
    v-model:open="rejectOpen"
    title="Reject this payment?"
    message="The rider will see your reason. Rejected money never reduces their balance."
    confirm-label="Reject payment"
    tone="danger"
    require-reason
    reason-label="Reason for the rider"
    reason-placeholder="e.g. Not received on M-Pesa"
    :loading="busy"
    @confirm="(reason) => act('reject', { reason }, 'Payment rejected')"
  />
  <BmConfirmDialog
    v-model:open="reverseOpen"
    title="Reverse this approved payment?"
    message="Its allocations are undone and the rider's balance goes back up. The original record and receipt stay in the history."
    confirm-label="Reverse payment"
    tone="danger"
    require-reason
    reason-label="Reason for reversal"
    :loading="busy"
    @confirm="(reason) => act('reverse', { reason }, 'Payment reversed')"
  />
  <BmConfirmDialog
    v-model:open="upholdOpen"
    title="Uphold the rejection?"
    message="The payment stays rejected and the dispute is closed."
    confirm-label="Uphold rejection"
    require-reason
    reason-label="Resolution for the rider"
    :loading="busy"
    @confirm="(resolution) => act('uphold-rejection', { resolution }, 'Rejection upheld')"
  />
</template>
