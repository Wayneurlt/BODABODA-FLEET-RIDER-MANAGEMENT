<script setup lang="ts">
import { Clock3 } from 'lucide-vue-next';
import type { PaymentListItem } from '@bodamanager/shared';

/** A declaration awaiting the owner. Always amber, always says "waiting"; never looks confirmed. */
defineProps<{ payment: PaymentListItem }>();
const fmt = useFormat();
const text = useRiderText();
</script>

<template>
  <div class="flex items-center gap-3 rounded-card border border-warning/25 bg-warning-bg px-4 py-3">
    <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-warning">
      <Clock3 class="size-5" aria-hidden="true" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="text-body-lg font-bold text-ink">{{ fmt.money(payment.amount) }}</p>
      <p class="truncate text-small text-ink-muted">
        {{ text.methodLabel[payment.method] }}<template v-if="payment.transactionReference"> · {{ payment.transactionReference }}</template>
        · sent {{ fmt.relative(payment.submittedAt) }}
      </p>
    </div>
    <span class="shrink-0 rounded-full bg-surface px-2.5 py-1 text-[12px] font-bold text-warning">Waiting for boss</span>
  </div>
</template>
