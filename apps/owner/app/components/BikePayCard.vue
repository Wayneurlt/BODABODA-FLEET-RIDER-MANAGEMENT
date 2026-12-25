<script setup lang="ts">
import { CreditCard, Lock, Smartphone } from 'lucide-vue-next';
import { toCents, type BillingBike, type BillingOverview } from '@endeshapay/shared';

/**
 * Pay for one bike: shown on a bike that is locked, in its grace days or running out, and right
 * after a bike is added. Paystack sends the owner back to the bike's page.
 */
const props = defineProps<{ billing: BillingOverview; bike: BillingBike }>();

const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const { pay } = useBilling();
const cycle = ref<'MONTHLY' | 'ANNUAL'>('MONTHLY');
const paying = ref(false);

const price = computed(() => (cycle.value === 'ANNUAL' ? props.billing.pricePerBike.annual : props.billing.pricePerBike.monthly));
const yearlySaving = computed(() => {
  const monthly12 = toCents(props.billing.pricePerBike.monthly) * 12;
  const annual = toCents(props.billing.pricePerBike.annual);
  return monthly12 > 0 && annual < monthly12 ? Math.round((1 - annual / monthly12) * 100) : 0;
});

const view = computed(() => {
  const b = props.bike;
  if (b.state === 'LOCKED')
    return {
      tone: 'danger',
      title: b.paidUntil ? `${b.registrationNumber} is locked` : `Pay for ${b.registrationNumber} to start using it`,
      text: b.paidUntil
        ? `Its paid time ended on ${f.date(b.paidUntil)}. Until you pay, it cannot get a rider and its payments cannot be recorded.`
        : 'Until you pay, it cannot get a rider and its payments cannot be recorded.',
    };
  if (b.state === 'GRACE')
    return { tone: 'warning', title: `${b.registrationNumber} is not paid for`, text: `Its paid time ended on ${f.date(b.paidUntil)}. Pay by ${f.date(b.graceEndsAt)} or it will be locked.` };
  return { tone: 'info', title: `${b.registrationNumber} runs out on ${f.date(b.paidUntil)}`, text: 'Pay now and the new month starts when this one ends, so you lose no days.' };
});
/** When the new time would end, to show before paying. */
const until = computed(() => {
  const now = new Date();
  let from = now;
  if (props.billing.trialEndsAt && new Date(props.billing.trialEndsAt) > from) from = new Date(props.billing.trialEndsAt);
  if (props.bike.paidUntil && new Date(props.bike.paidUntil) > from) from = new Date(props.bike.paidUntil);
  const d = new Date(from);
  if (cycle.value === 'ANNUAL') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString();
});

async function payNow() {
  paying.value = true;
  try {
    await pay({ motorbikeIds: [props.bike.id], billingCycle: cycle.value, returnTo: 'bike' });
  } catch (e) {
    toast.error(errorMessage(e));
    paying.value = false;
  }
}
</script>

<template>
  <section
    :class="[
      'rounded-card border p-4 sm:p-5',
      view.tone === 'danger' ? 'border-danger/30 bg-danger-bg' : view.tone === 'warning' ? 'border-warning/30 bg-warning-bg' : 'border-info/30 bg-info-bg',
    ]"
  >
    <div class="flex items-start gap-3">
      <Lock v-if="bike.state === 'LOCKED'" class="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
      <div class="min-w-0">
        <p class="text-h3 font-bold text-ink">{{ view.title }}</p>
        <p class="mt-1 text-body text-ink">{{ view.text }}</p>
      </div>
    </div>

    <template v-if="auth.role === 'OWNER' && billing.onlinePayments">
      <div role="radiogroup" aria-label="How long to pay for" class="mt-4 grid grid-cols-2 gap-2">
        <button
          v-for="o in [
            { value: 'MONTHLY' as const, label: 'A month', price: billing.pricePerBike.monthly, note: '' },
            { value: 'ANNUAL' as const, label: 'A year', price: billing.pricePerBike.annual, note: yearlySaving ? `Save ${yearlySaving}%` : '' },
          ]"
          :key="o.value"
          type="button"
          role="radio"
          :aria-checked="cycle === o.value"
          :class="['relative rounded-card border-2 bg-surface p-3 text-left transition', cycle === o.value ? 'border-brand-600' : 'border-line hover:bg-field']"
          @click="cycle = o.value"
        >
          <span v-if="o.note" class="absolute -top-2.5 right-2 rounded-full bg-success px-2 py-0.5 text-caption font-bold text-white">{{ o.note }}</span>
          <span class="block text-small font-bold text-ink-muted">{{ o.label }}</span>
          <span class="mt-0.5 block text-h3 font-extrabold text-ink bm-tabular">{{ f.money(o.price) }}</span>
        </button>
      </div>
      <BmButton size="lg" :icon="CreditCard" :loading="paying" class="mt-4 w-full sm:w-auto" @click="payNow">Pay {{ f.money(price) }}</BmButton>
      <p class="mt-2 text-small text-ink-muted">Paid until {{ f.date(until) }}.</p>
      <p class="mt-1 flex items-center gap-1.5 text-small text-ink-muted"><Smartphone :size="15" aria-hidden="true" /> M-Pesa or a card, through Paystack.</p>
    </template>
    <p v-else-if="auth.role !== 'OWNER'" class="mt-3 text-small text-ink-muted">Ask the owner to pay. Only the owner can pay for EndeshaPay.</p>
    <p v-else class="mt-3 text-small text-ink-muted">Paying online is not switched on yet. Contact EndeshaPay to pay.</p>
  </section>
</template>
