<script setup lang="ts">
import { CircleCheck, CreditCard, Minus, Motorbike, Plus, Receipt, Smartphone } from 'lucide-vue-next';
import { toCents, fromCents } from '@endeshapay/shared';

useHead({ title: 'Billing' });

const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const { billing: b, load, pay, verify } = useBilling();
const { load: loadOrg } = useOrg();

const loading = ref(!b.value);
const error = ref<string | null>(null);
const checking = ref(false);
const paying = ref<'renew' | 'add' | null>(null);
const isOwner = computed(() => auth.role === 'OWNER');

const cycle = ref<'MONTHLY' | 'ANNUAL'>('MONTHLY');
const bikes = ref(1);
const extra = ref(1);
const minBikes = computed(() => Math.max(1, b.value?.bikesInUse ?? 1));
/** Paying ahead in a per-bike period: no more bikes than are paid for now (extra ones are added first). */
const maxBikes = computed(() => (paidPeriod.value && b.value?.bikesPaid ? Math.max(minBikes.value, b.value.bikesPaid) : Infinity));

async function refresh() {
  try {
    error.value = null;
    const data = await load();
    cycle.value = data.billingCycle;
    bikes.value = Math.min(maxBikes.value, Math.max(minBikes.value, data.bikesPaid));
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  const reference = takePaystackReference();
  if (reference) {
    checking.value = true;
    try {
      const res = await verify(reference);
      if (res.status === 'PAID') {
        toast.success('Payment received', res.kind === 'RENEW' ? 'Thank you. Your bikes are paid for.' : 'You can add your new bike now.');
        void loadOrg(true).catch(() => undefined);
      } else if (res.status === 'FAILED') toast.error('The payment did not go through', 'Nothing was charged. Try again.');
      else toast.info('Payment still processing', 'We will update this page when Paystack confirms it.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      checking.value = false;
    }
  }
  await refresh();
});

const unit = computed(() => (b.value ? (cycle.value === 'ANNUAL' ? b.value.pricePerBike.annual : b.value.pricePerBike.monthly) : '0'));
const total = computed(() => fromCents(toCents(unit.value) * bikes.value));
const yearlySaving = computed(() => {
  if (!b.value) return 0;
  const monthly12 = toCents(b.value.pricePerBike.monthly) * 12;
  const annual = toCents(b.value.pricePerBike.annual);
  return monthly12 > 0 && annual < monthly12 ? Math.round((1 - annual / monthly12) * 100) : 0;
});
const extraTotal = computed(() => (b.value?.addBikePrice ? fromCents(toCents(b.value.addBikePrice) * extra.value) : null));
const paidPeriod = computed(() => b.value && (b.value.status === 'ACTIVE' || b.value.status === 'PAST_DUE') && b.value.currentPeriodEnd && new Date(b.value.currentPeriodEnd) > new Date());

const summary = computed(() => {
  const x = b.value;
  if (!x) return { title: '', text: '', tone: 'info' as const };
  if (x.status === 'TRIALING') return { title: 'Free trial', text: `Free until ${f.date(x.trialEndsAt ?? x.currentPeriodEnd)}. Add as many bikes as you like.`, tone: 'info' as const };
  if (x.status === 'ACTIVE' && paidPeriod.value)
    return {
      title: 'Paid',
      // Owners still on an older fixed-price plan have no bike count: their whole fleet is paid for.
      text: x.bikesPaid ? `${x.bikesPaid} ${x.bikesPaid === 1 ? 'bike' : 'bikes'} paid until ${f.date(x.currentPeriodEnd)}.` : `Paid until ${f.date(x.currentPeriodEnd)}.`,
      tone: 'success' as const,
    };
  if (x.status === 'ACTIVE' || x.status === 'PAST_DUE')
    return { title: 'Payment due', text: `Your paid time ended on ${f.date(x.currentPeriodEnd)}. Pay by ${f.date(x.graceEndsAt)} to keep adding bikes and riders.`, tone: 'warning' as const };
  return { title: 'Not paid', text: 'Pay for your bikes to add bikes and riders again. Everything you have keeps working.', tone: 'danger' as const };
});

async function payRenew() {
  paying.value = 'renew';
  try {
    await pay({ kind: 'RENEW', billingCycle: cycle.value, bikes: bikes.value });
  } catch (e) {
    toast.error(errorMessage(e));
    paying.value = null;
  }
}
async function payExtra() {
  paying.value = 'add';
  try {
    await pay({ kind: 'ADD_BIKES', bikes: extra.value });
  } catch (e) {
    toast.error(errorMessage(e));
    paying.value = null;
  }
}

const methodLabel = (m: string, provider: string | null) => (m === 'MPESA' ? 'M-Pesa' : provider === 'paystack' ? 'Card' : m === 'CASH' ? 'Cash' : m === 'BANK_TRANSFER' ? 'Bank' : 'Other');
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <BmPageHeader title="Billing" description="You pay for each bike in your fleet, monthly or yearly." />

    <div v-if="loading || checking" class="flex flex-col gap-4" aria-busy="true">
      <p v-if="checking" role="status" class="rounded-card bg-info-bg px-4 py-3 text-body font-semibold text-info">Checking your payment with Paystack…</p>
      <BmSkeleton class="h-36 rounded-card" />
      <BmSkeleton class="h-72 rounded-card" />
    </div>

    <BmCard v-else-if="error || !b">
      <p role="alert" class="text-body text-danger">{{ error ?? 'Could not load billing.' }}</p>
      <BmButton variant="secondary" class="mt-4" @click="refresh">Try again</BmButton>
    </BmCard>

    <div v-else class="flex flex-col gap-4">
      <!-- Billing switched off: free for everyone. -->
      <BmCard v-if="!b.enforced">
        <div class="flex items-start gap-3">
          <CircleCheck class="mt-0.5 size-6 shrink-0 text-success" aria-hidden="true" />
          <div>
            <p class="text-h3 font-bold">EndeshaPay is free right now</p>
            <p class="mt-1 text-body text-ink-muted">
              There is nothing to pay. When billing starts it will be {{ f.money(b.pricePerBike.monthly) }} per bike a month, or {{ f.money(b.pricePerBike.annual) }} per bike a year.
            </p>
          </div>
        </div>
      </BmCard>

      <template v-else>
        <!-- Where things stand -->
        <section
          :class="[
            'rounded-card border p-4 sm:p-5',
            summary.tone === 'success' ? 'border-success/30 bg-success-bg' : summary.tone === 'warning' ? 'border-warning/30 bg-warning-bg' : summary.tone === 'danger' ? 'border-danger/30 bg-danger-bg' : 'border-info/30 bg-info-bg',
          ]"
        >
          <p class="text-h3 font-extrabold text-ink">{{ summary.title }}</p>
          <p class="mt-1 text-body text-ink">{{ summary.text }}</p>
          <div class="mt-4 grid grid-cols-2 gap-3">
            <div class="rounded-control bg-surface/70 px-3 py-2.5">
              <p class="bm-eyebrow">Bikes you have</p>
              <p class="text-h2 font-extrabold bm-tabular">{{ b.bikesInUse }}</p>
            </div>
            <div class="rounded-control bg-surface/70 px-3 py-2.5">
              <p class="bm-eyebrow">Bikes paid for</p>
              <p class="text-h2 font-extrabold bm-tabular">{{ b.status === 'TRIALING' || (paidPeriod && !b.bikesPaid) ? 'All' : b.bikesPaid }}</p>
            </div>
          </div>
        </section>

        <p v-if="!isOwner" class="rounded-card border border-line bg-surface px-4 py-3 text-body text-ink-muted">Only the owner can pay for EndeshaPay.</p>
        <p v-else-if="!b.onlinePayments" class="rounded-card border border-line bg-surface px-4 py-3 text-body text-ink-muted">
          Paying online is not switched on yet. Contact EndeshaPay to pay.
        </p>

        <!-- More bikes for the rest of this paid period -->
        <BmCard v-if="isOwner && b.onlinePayments && paidPeriod && b.addBikePrice" title="Add more bikes" :description="`Each extra bike costs ${f.money(b.addBikePrice)} until ${f.date(b.currentPeriodEnd)}.`">
          <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div class="flex items-center gap-3">
              <button type="button" class="flex size-11 items-center justify-center rounded-full bg-field text-ink disabled:opacity-40" :disabled="extra <= 1" aria-label="One bike fewer" @click="extra--">
                <Minus :size="18" />
              </button>
              <p class="min-w-[5.5rem] text-center text-body-lg font-bold bm-tabular" aria-live="polite">{{ extra }} {{ extra === 1 ? 'bike' : 'bikes' }}</p>
              <button type="button" class="flex size-11 items-center justify-center rounded-full bg-field text-ink disabled:opacity-40" :disabled="extra >= 50" aria-label="One bike more" @click="extra++">
                <Plus :size="18" />
              </button>
            </div>
            <BmButton :icon="Motorbike" :loading="paying === 'add'" :disabled="paying !== null" class="w-full sm:w-auto" @click="payExtra">Pay {{ f.money(extraTotal) }}</BmButton>
          </div>
        </BmCard>

        <!-- Pay for a period -->
        <BmCard
          v-if="isOwner && b.onlinePayments"
          :title="paidPeriod ? 'Pay for your next period' : 'Pay for your bikes'"
          :description="paidPeriod ? `It starts when this one ends on ${f.date(b.currentPeriodEnd)}.` : b.status === 'TRIALING' ? `It starts when your free trial ends on ${f.date(b.trialEndsAt ?? b.currentPeriodEnd)}.` : 'It starts today.'"
        >
          <div class="flex flex-col gap-5">
            <div role="radiogroup" aria-label="How often to pay" class="grid grid-cols-2 gap-2">
              <button
                v-for="o in [
                  { value: 'MONTHLY' as const, label: 'Monthly', price: b.pricePerBike.monthly, per: 'per bike a month', note: '' },
                  { value: 'ANNUAL' as const, label: 'Yearly', price: b.pricePerBike.annual, per: 'per bike a year', note: yearlySaving ? `Save ${yearlySaving}%` : '' },
                ]"
                :key="o.value"
                type="button"
                role="radio"
                :aria-checked="cycle === o.value"
                :class="['relative rounded-card border-2 p-3 text-left transition', cycle === o.value ? 'border-brand-600 bg-brand-50 dark:bg-brand-950/40' : 'border-line bg-surface hover:bg-field']"
                @click="cycle = o.value"
              >
                <span v-if="o.note" class="absolute -top-2.5 right-2 rounded-full bg-success px-2 py-0.5 text-caption font-bold text-white">{{ o.note }}</span>
                <span class="block text-small font-bold text-ink-muted">{{ o.label }}</span>
                <span class="mt-0.5 block text-h3 font-extrabold text-ink bm-tabular">{{ f.money(o.price) }}</span>
                <span class="block text-caption text-ink-muted">{{ o.per }}</span>
              </button>
            </div>

            <div>
              <p class="text-small font-semibold text-ink">How many bikes</p>
              <div class="mt-2 flex items-center gap-3">
                <button type="button" class="flex size-11 items-center justify-center rounded-full bg-field text-ink disabled:opacity-40" :disabled="bikes <= minBikes" aria-label="One bike fewer" @click="bikes--">
                  <Minus :size="18" />
                </button>
                <p class="min-w-[5.5rem] text-center text-body-lg font-bold bm-tabular" aria-live="polite">{{ bikes }} {{ bikes === 1 ? 'bike' : 'bikes' }}</p>
                <button type="button" class="flex size-11 items-center justify-center rounded-full bg-field text-ink disabled:opacity-40" :disabled="bikes >= maxBikes" aria-label="One bike more" @click="bikes++">
                  <Plus :size="18" />
                </button>
              </div>
              <p v-if="maxBikes !== Infinity" class="mt-2 text-small text-ink-muted">
                This pays for the next {{ cycle === 'ANNUAL' ? 'year' : 'month' }}, after {{ f.date(b.currentPeriodEnd) }}. To have more bikes, use Add more bikes above first.
              </p>
              <p v-else class="mt-2 text-small text-ink-muted">At least {{ minBikes }}: you have {{ b.bikesInUse }} {{ b.bikesInUse === 1 ? 'bike' : 'bikes' }}. Pay for more now if you plan to add bikes.</p>
            </div>

            <div class="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p class="bm-eyebrow">Total</p>
                <p class="text-h2 font-extrabold bm-tabular">{{ f.money(total) }}</p>
                <p class="text-caption text-ink-muted">{{ bikes }} × {{ f.money(unit) }} {{ cycle === 'ANNUAL' ? 'a year' : 'a month' }}</p>
              </div>
              <BmButton size="lg" :icon="CreditCard" :loading="paying === 'renew'" :disabled="paying !== null" class="w-full sm:w-auto" @click="payRenew">Pay {{ f.money(total) }}</BmButton>
            </div>
            <p class="flex items-center gap-1.5 text-small text-ink-muted"><Smartphone :size="15" aria-hidden="true" /> Pay with M-Pesa or a card, through Paystack.</p>
          </div>
        </BmCard>
      </template>

      <!-- Past payments -->
      <BmCard title="Payments" padding="none">
        <BmEmptyState v-if="!b.payments.length" :icon="Receipt" title="No payments yet" compact />
        <ul v-else class="divide-y divide-line">
          <li v-for="p in b.payments" :key="p.id" class="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div class="min-w-0">
              <p class="text-body font-semibold text-ink">{{ f.date(p.paidAt) }} · {{ methodLabel(p.method, p.provider) }}</p>
              <p class="text-small text-ink-muted">
                <template v-if="p.bikes">{{ p.bikes }} {{ p.bikes === 1 ? 'bike' : 'bikes' }} · </template>until {{ f.date(p.periodEnd) }}
              </p>
            </div>
            <p class="shrink-0 text-body font-bold bm-tabular">{{ f.money(p.amount) }}</p>
          </li>
        </ul>
      </BmCard>
    </div>
  </div>
</template>
