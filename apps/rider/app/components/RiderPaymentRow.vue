<script setup lang="ts">
import { ChevronDown, Download, MessageSquareWarning } from 'lucide-vue-next';
import type { PaymentListItem } from '@endeshapay/shared';

const props = defineProps<{ payment: PaymentListItem; canAct: boolean }>();
const emit = defineEmits<{ dispute: [payment: PaymentListItem] }>();

const fmt = useFormat();
const text = useRiderText();
const api = useApi();
const toast = useToast();
const open = ref(false);
const downloading = ref(false);

const p = computed(() => props.payment);
const accent = computed(
  () =>
    ({
      PENDING: 'border-l-warning',
      DISPUTED: 'border-l-info',
      APPROVED: 'border-l-success',
      REJECTED: 'border-l-danger',
      REVERSED: 'border-l-neutral',
    })[p.value.status],
);

async function receipt() {
  downloading.value = true;
  try {
    await api.download(`/me/payments/${p.value.id}/receipt`, undefined, `${p.value.receiptNumber ?? 'receipt'}.pdf`);
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not download the receipt.');
  } finally {
    downloading.value = false;
  }
}
</script>

<template>
  <li class="overflow-hidden rounded-card border border-l-4 border-line bg-surface" :class="accent">
    <button
      type="button"
      class="flex w-full items-center gap-3 px-4 py-3.5 text-left"
      :aria-expanded="open"
      @click="open = !open"
    >
      <div class="min-w-0 flex-1">
        <p class="text-h3 font-bold">{{ fmt.money(p.amount) }}</p>
        <!-- Status sits under the amount so neither is squeezed on small phones or with large text. -->
        <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <BmStatusBadge kind="payment" :status="p.status" audience="rider" />
          <span class="text-small text-ink-muted">{{ text.methodLabel[p.method] }} · {{ fmt.date(p.paidOn) }}</span>
        </div>
      </div>
      <ChevronDown class="size-5 shrink-0 text-ink-faint transition-transform" :class="open ? 'rotate-180' : ''" aria-hidden="true" />
    </button>

    <div v-if="open" class="border-t border-line px-4 pb-4 pt-3 text-body">
      <p v-if="p.status === 'PENDING'" class="mb-3 rounded-control bg-warning-bg px-3 py-2 text-warning">
        Waiting for your boss to confirm. This is not counted as paid yet.
      </p>
      <p v-else-if="p.status === 'DISPUTED'" class="mb-3 rounded-control bg-info-bg px-3 py-2 text-info">
        You asked your boss to check this again. Waiting for their answer.
      </p>
      <div v-if="p.rejectionReason && (p.status === 'REJECTED' || p.status === 'DISPUTED')" class="mb-3 rounded-control bg-danger-bg px-3 py-2 text-danger">
        <p class="font-semibold">Boss said no. Reason:</p>
        <p>{{ p.rejectionReason }}</p>
      </div>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        <dt class="text-ink-muted">Sent</dt>
        <dd>{{ fmt.dateTime(p.submittedAt) }}</dd>
        <template v-if="p.transactionReference">
          <dt class="text-ink-muted">Code</dt>
          <dd class="font-mono">{{ p.transactionReference }}</dd>
        </template>
        <template v-if="p.reviewedAt">
          <dt class="text-ink-muted">{{ p.status === 'APPROVED' ? 'Confirmed' : 'Checked' }}</dt>
          <dd>{{ fmt.dateTime(p.reviewedAt) }}</dd>
        </template>
        <template v-if="p.receiptNumber">
          <dt class="text-ink-muted">Receipt</dt>
          <dd class="font-mono">{{ p.receiptNumber }}</dd>
        </template>
        <template v-if="p.note">
          <dt class="text-ink-muted">Note</dt>
          <dd>{{ p.note }}</dd>
        </template>
      </dl>
      <div class="mt-4 flex flex-wrap gap-2">
        <BmButton v-if="p.status === 'APPROVED' && p.receiptNumber" variant="secondary" :loading="downloading" @click="receipt">
          <Download class="size-4" aria-hidden="true" /> Download receipt
        </BmButton>
        <BmButton v-if="p.status === 'REJECTED' && canAct" variant="outline" @click="emit('dispute', p)">
          <MessageSquareWarning class="size-4" aria-hidden="true" /> I did send it
        </BmButton>
      </div>
    </div>
  </li>
</template>
