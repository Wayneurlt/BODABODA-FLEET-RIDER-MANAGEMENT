<script setup lang="ts">
import { Check, CircleCheck, CreditCard, Lock, Receipt, Smartphone } from 'lucide-vue-next';
import { toCents, fromCents, type BillingBike } from '@endeshapay/shared';

useHead({ title: 'Billing' });

const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const { billing: b, load, pay, verify } = useBilling();
const { load: loadOrg } = useOrg();

const loading = ref(!b.value);
const error = ref<string | null>(null);
const checking = ref(false);
const paying = ref(false);
const isOwner = computed(() => auth.role === 'OWNER');
const canPay = computed(() => isOwner.value && !!b.value?.onlinePayments);

const cycle = ref<'MONTHLY' | 'ANNUAL'>('MONTHLY');
/** The bikes ticked to pay for. Those that need paying are ticked to start with. */
const chosen = ref<Set<string>>(new Set());
const needs = (x: BillingBike) => x.state === 'LOCKED' || x.state === 'GRACE' || x.state === 'DUE_SOON';

async function refresh() {
  try {
    error.value = null;
    const data = await load();
    chosen.value = new Set(data.bikes.filter(needs).map((x) => x.id));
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
        toast.success('Payment received', res.motorbikeIds.length === 1 ? 'Thank you. Your bike is paid for.' : `Thank you. ${res.motorbikeIds.length} bikes are paid for.`);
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

function toggle(id: string) {
  if (!canPay.value) return;
  const next = new Set(chosen.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  chosen.value = next;
}
const allChosen = computed(() => !!b.value?.bikes.length && chosen.value.size === b.value.bikes.length);
function chooseAll() {
  chosen.value = allChosen.value ? new Set() : new Set(b.value?.bikes.map((x) => x.id) ?? []);
}

const unit = computed(() => (b.value ? (cycle.value === 'ANNUAL' ? b.value.pricePerBike.annual : b.value.pricePerBike.monthly) : '0'));
const total = computed(() => fromCents(toCents(unit.value) * chosen.value.size));
const yearlySaving = computed(() => {
  if (!b.value) return 0;
  const monthly12 = toCents(b.value.pricePerBike.monthly) * 12;
  const annual = toCents(b.value.pricePerBike.annual);
  return monthly12 > 0 && annual < monthly12 ? Math.round((1 - annual / monthly12) * 100) : 0;
});

const summary = computed(() => {
  const x = b.value;
  if (!x) return { title: '', text: '', tone: 'info' as const };
  if (x.olderPlan) return { title: `${x.olderPlan.name} plan`, text: `Paid until ${f.date(x.olderPlan.paidUntil)}. After that you pay for each bike.`, tone: 'success' as const };
  if (x.trial)
    return { title: 'Free trial', text: `Free until ${f.date(x.trialEndsAt)}. Every bike works until then. A bike you pay for now starts its month when the trial ends.`, tone: 'info' as const };
  const count = (s: BillingBike['state']) => x.bikes.filter((y) => y.state === s).length;
  const n = (k: number) => `${k} ${k === 1 ? 'bike' : 'bikes'}`;
  const [locked, grace, soon] = [count('LOCKED'), count('GRACE'), count('DUE_SOON')];
  if (locked) return { title: `${n(locked)} locked`, text: 'A locked bike cannot get a rider and its payments cannot be recorded. Pay for it to unlock it.', tone: 'danger' as const };
  if (grace) return { title: `${n(grace)} not paid for`, text: 'They still work for a few days, then they are locked. Pay for them now.', tone: 'warning' as const };
  if (soon) return { title: `${n(soon)} running out soon`, text: 'Pay now and the new month starts when the current one ends, so you lose no days.', tone: 'info' as const };
  if (!x.bikes.length) return { title: 'No bikes yet', text: 'You pay for each bike when you add it.', tone: 'info' as const };
  return { title: 'All bikes paid for', text: 'You get a reminder 3 days before a bike runs out.', tone: 'success' as const };
});

const stateText = (x: BillingBike) => {
  if (x.state === 'LOCKED') return x.paidUntil ? `Locked since ${f.date(x.paidUntil)}` : 'Locked: not paid for';
  if (x.state === 'GRACE') return `Locked after ${f.date(x.graceEndsAt)}`;
  if (x.state === 'TRIAL') return 'Free trial';
  return `Paid until ${f.date(x.paidUntil)}`;
};
const stateTone = (x: BillingBike) => (x.state === 'LOCKED' ? 'text-danger' : x.state === 'GRACE' ? 'text-warning' : x.state === 'DUE_SOON' ? 'text-info' : 'text-ink-muted');

async function payNow() {
  if (!chosen.value.size) return;
  paying.value = true;
  try {
    await pay({ motorbikeIds: [...chosen.value], billingCycle: cycle.value });
  } catch (e) {
    toast.error(errorMessage(e));
    paying.value = false;
  }
}

const methodLabel = (m: string, provider: string | null) => (m === 'MPESA' ? 'M-Pesa' : provider === 'paystack' ? 'Card' : m === 'CASH' ? 'Cash' : m === 'BANK_TRANSFER' ? 'Bank' : 'Other');
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <BmPageHeader title="Billing" description="You pay for each bike on its own. Its month starts the day you pay for it." />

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
          <p class="mt-3 text-small text-ink-muted">
            {{ f.money(b.pricePerBike.monthly) }} per bike a month, or {{ f.money(b.pricePerBike.annual) }} a year<template v-if="b.customPrice"> (your special price)</template>.
          </p>
        </section>

        <p v-if="!isOwner" class="rounded-card border border-line bg-surface px-4 py-3 text-body text-ink-muted">Only the owner can pay for EndeshaPay.</p>
        <p v-else-if="!b.onlinePayments" class="rounded-card border border-line bg-surface px-4 py-3 text-body text-ink-muted">
          Paying online is not switched on yet. Contact EndeshaPay to pay.
        </p>

        <!-- Choose bikes and pay -->
        <BmCard v-if="b.perBike && b.bikes.length" padding="none">
          <div class="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <p class="text-h3 font-bold">Your bikes</p>
            <button v-if="canPay" type="button" class="min-h-11 px-1 text-small font-semibold text-brand-700 hover:underline dark:text-brand-300" @click="chooseAll">
              {{ allChosen ? 'Clear' : 'Choose all' }}
            </button>
          </div>
          <ul class="divide-y divide-line">
            <li v-for="x in b.bikes" :key="x.id">
              <button
                type="button"
                role="checkbox"
                :aria-checked="chosen.has(x.id)"
                :disabled="!canPay"
                class="flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-field sm:px-5"
                @click="toggle(x.id)"
              >
                <span
                  v-if="canPay"
                  :class="['flex size-6 shrink-0 items-center justify-center rounded-md border-2', chosen.has(x.id) ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-surface']"
                  aria-hidden="true"
                >
                  <Check v-if="chosen.has(x.id)" :size="16" :stroke-width="3" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-1.5 text-body font-semibold text-ink">
                    {{ x.registrationNumber }}
                    <Lock v-if="x.state === 'LOCKED'" :size="14" class="text-danger" aria-label="Locked" />
                  </span>
                  <span class="block truncate text-small text-ink-muted">{{ x.make }} {{ x.model }}</span>
                </span>
                <span :class="['max-w-[45%] shrink-0 text-right text-small font-semibold', stateTone(x)]">{{ stateText(x) }}</span>
              </button>
            </li>
          </ul>

          <div v-if="canPay" class="flex flex-col gap-4 border-t border-line p-4 sm:p-5">
            <div role="radiogroup" aria-label="How long to pay for" class="grid grid-cols-2 gap-2">
              <button
                v-for="o in [
                  { value: 'MONTHLY' as const, label: 'A month each', price: b.pricePerBike.monthly, note: '' },
                  { value: 'ANNUAL' as const, label: 'A year each', price: b.pricePerBike.annual, note: yearlySaving ? `Save ${yearlySaving}%` : '' },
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
                <span class="block text-caption text-ink-muted">per bike</span>
              </button>
            </div>
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p class="bm-eyebrow">Total</p>
                <p class="text-h2 font-extrabold bm-tabular">{{ f.money(total) }}</p>
                <p class="text-caption text-ink-muted">{{ chosen.size }} {{ chosen.size === 1 ? 'bike' : 'bikes' }} × {{ f.money(unit) }}</p>
              </div>
              <BmButton size="lg" :icon="CreditCard" :loading="paying" :disabled="!chosen.size || paying" class="w-full sm:w-auto" @click="payNow">
                {{ chosen.size ? `Pay ${f.money(total)}` : 'Choose bikes to pay for' }}
              </BmButton>
            </div>
            <p class="text-small text-ink-muted">
              Each bike gets a {{ cycle === 'ANNUAL' ? 'year' : 'month' }} from today, or from the day its paid time ends if that is still ahead.
            </p>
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
