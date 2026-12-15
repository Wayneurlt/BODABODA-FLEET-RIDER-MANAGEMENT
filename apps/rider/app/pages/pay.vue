<script setup lang="ts">
import { Banknote, Building2, Check, CheckCircle2, Clock3, MoreHorizontal, Smartphone } from 'lucide-vue-next';
import { toCents, type PaymentListItem, type PaymentMethod, type PaymentSuggestionsDto } from '@bodamanager/shared';
import { declarePaymentSchema, fieldErrors } from '@bodamanager/validation';

definePageMeta({ title: "I've paid", back: '/', width: 'form' });
useHead({ title: "I've paid · BodaManager Rider" });

const api = useApi();
const fmt = useFormat();
const text = useRiderText();
const online = useOnline();
const idem = useIdempotencyKey();
const { data: dash, refresh: refreshDashboard } = useRiderDashboard();

type Step = 'amount' | 'method' | 'review' | 'done';
const step = ref<Step>('amount');

const suggestions = ref<PaymentSuggestionsDto | null>(null);
const loadError = ref<string | null>(null);
const loading = ref(true);

const form = reactive({
  amount: '' as string,
  chip: null as string | null,
  method: null as PaymentMethod | null,
  transactionReference: '',
  note: '',
  paidOn: '' as string,
});
const otherDay = ref(false);
const errors = ref<Record<string, string>>({});
const submitError = ref<string | null>(null);
const submitting = ref(false);
const result = ref<PaymentListItem | null>(null);

async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    suggestions.value = await api.get<PaymentSuggestionsDto>('/me/payments/suggestions');
  } catch (e: any) {
    loadError.value = e?.message ?? 'Could not load your amounts.';
  } finally {
    loading.value = false;
  }
}
onMounted(load);

const canAct = computed(() => dash.value?.rider.canAct !== false);

function pickChip(key: string, amount: string) {
  form.chip = key;
  form.amount = amount;
  errors.value = {};
}

function amountError(): string | undefined {
  const s = suggestions.value;
  let cents: number;
  try {
    cents = toCents(form.amount || '0');
  } catch {
    return 'Enter a valid amount, e.g. 500';
  }
  if (cents <= 0) return 'Choose or type the amount you sent';
  if (s) {
    if (cents < toCents(s.min)) return `The smallest amount is ${fmt.money(s.min)}`;
    if (cents > toCents(s.max)) return `That is more than allowed. The most you can enter is ${fmt.money(s.max)}`;
    if (!s.allowCustom && !s.chips.some((c) => toCents(c.amount) === cents)) {
      return 'Please pick one of the amounts above';
    }
  }
  return undefined;
}

function toMethod() {
  const err = amountError();
  errors.value = err ? { amount: err } : {};
  if (!err) step.value = 'method';
}

const methods: Array<{ value: PaymentMethod; label: string; hint: string; icon: any }> = [
  { value: 'MPESA', label: 'M-Pesa', hint: 'Sent to boss by M-Pesa', icon: Smartphone },
  { value: 'CASH', label: 'Cash', hint: 'Handed over in person', icon: Banknote },
  { value: 'BANK_TRANSFER', label: 'Bank', hint: 'Bank transfer', icon: Building2 },
  { value: 'OTHER', label: 'Other', hint: 'Any other way', icon: MoreHorizontal },
];

function payload() {
  return {
    amount: form.amount,
    method: form.method,
    transactionReference: form.transactionReference || null,
    note: form.note || null,
    paidOn: otherDay.value && form.paidOn ? form.paidOn : undefined,
  };
}

function toReview() {
  if (!form.method) {
    errors.value = { method: 'Choose how you sent the money' };
    return;
  }
  const parsed = declarePaymentSchema.safeParse(payload());
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error);
    return;
  }
  errors.value = {};
  step.value = 'review';
}

async function submit() {
  const parsed = declarePaymentSchema.safeParse(payload());
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error);
    step.value = 'method';
    return;
  }
  submitting.value = true;
  submitError.value = null;
  try {
    result.value = await api.post<PaymentListItem>('/me/payments', parsed.data, {
      headers: { 'Idempotency-Key': idem.current() },
    });
    idem.reset();
    step.value = 'done';
    refreshDashboard({ force: true });
  } catch (e: any) {
    // Keep the idempotency key: a retry of this same attempt must not create a second declaration.
    submitError.value =
      e?.code === 'AMOUNT_EXCEEDS_LIMIT'
        ? 'That amount is more than allowed. Go back and change it.'
        : e?.code === 'CUSTOM_AMOUNT_NOT_ALLOWED'
          ? 'Your boss only allows the suggested amounts. Go back and pick one.'
          : e?.code === 'RIDER_NOT_ELIGIBLE'
            ? 'Your account cannot send payments right now. Talk to your boss.'
            : e?.status === undefined || e?.status === 0
              ? 'No connection. Your payment was NOT sent yet. Try again when you are online.'
              : e?.message ?? 'Something went wrong. Try again.';
  } finally {
    submitting.value = false;
  }
}

function startAgain() {
  Object.assign(form, { amount: '', chip: null, method: null, transactionReference: '', note: '', paidOn: '' });
  otherDay.value = false;
  result.value = null;
  step.value = 'amount';
  load();
}

const stepIndex = computed(() => ['amount', 'method', 'review'].indexOf(step.value));
const amountCents = computed(() => {
  try {
    return toCents(form.amount || '0');
  } catch {
    return 0;
  }
});
</script>

<template>
  <div class="flex flex-col gap-5">
    <!-- progress -->
    <ol v-if="step !== 'done'" class="flex items-center gap-2" aria-label="Steps">
      <li
        v-for="(label, i) in ['Amount', 'How', 'Check']"
        :key="label"
        class="flex flex-1 flex-col gap-1.5"
        :aria-current="i === stepIndex ? 'step' : undefined"
      >
        <span class="h-1.5 rounded-full" :class="i <= stepIndex ? 'bg-brand-500' : 'bg-field'" />
        <span class="text-small font-semibold" :class="i <= stepIndex ? 'text-brand-700' : 'text-ink-faint'">{{ label }}</span>
      </li>
    </ol>

    <p v-if="!canAct" role="alert" class="rounded-card bg-neutral-bg p-4 text-body text-neutral">
      Your account cannot send payments right now. Talk to your boss.
    </p>

    <!-- STEP 1: amount -->
    <section v-if="step === 'amount'" class="flex flex-col gap-5">
      <div>
        <h1 class="text-h1 font-extrabold tracking-tight">How much did you send?</h1>
        <p class="mt-1 text-body text-ink-muted">Send the money to your boss first, then tell us here.</p>
      </div>

      <template v-if="loading">
        <BmSkeleton class="h-16 rounded-card" />
        <BmSkeleton class="h-16 rounded-card" />
      </template>
      <div v-else-if="loadError" class="rounded-card border border-line bg-surface p-5">
        <p class="text-body">{{ loadError }}</p>
        <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
      </div>
      <template v-else-if="suggestions">
        <div v-if="toCents(suggestions.outstanding) > 0" class="flex justify-between rounded-control bg-field px-4 py-3 text-body">
          <span class="text-ink-muted">You owe</span>
          <span class="font-bold">{{ fmt.money(suggestions.outstanding) }}</span>
        </div>
        <div v-if="toCents(suggestions.pending) > 0" class="flex items-center gap-2 rounded-control bg-warning-bg px-4 py-3 text-body text-warning">
          <Clock3 class="size-4 shrink-0" aria-hidden="true" />
          {{ fmt.money(suggestions.pending) }} is already waiting for confirmation.
        </div>

        <div role="radiogroup" aria-label="Suggested amounts" class="flex flex-col gap-3">
          <button
            v-for="c in suggestions.chips"
            :key="c.key"
            type="button"
            role="radio"
            :aria-checked="form.chip === c.key"
            class="flex min-h-16 items-center justify-between rounded-card border-2 px-5 py-3 text-left transition-colors"
            :class="form.chip === c.key ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface hover:border-brand-300'"
            @click="pickChip(c.key, c.amount)"
          >
            <span>
              <span class="block text-body font-semibold text-ink-muted">{{ c.label }}</span>
              <span class="block text-h2 font-extrabold">{{ fmt.money(c.amount) }}</span>
            </span>
            <span
              class="flex size-7 items-center justify-center rounded-full border-2"
              :class="form.chip === c.key ? 'border-brand-500 bg-brand-500 text-white' : 'border-line'"
            >
              <Check v-if="form.chip === c.key" class="size-4" aria-hidden="true" />
            </span>
          </button>
        </div>

        <div v-if="suggestions.allowCustom" class="flex flex-col gap-2">
          <p class="text-body font-semibold">Or type another amount</p>
          <BmMoneyInput
            :model-value="form.chip === 'custom' ? form.amount : ''"
            label="Amount sent"
            size="lg"
            :placeholder="`${fmt.money(suggestions.min)} to ${fmt.money(suggestions.max)}`"
            @update:model-value="(v?: string | number | null) => { form.chip = 'custom'; form.amount = v == null ? '' : String(v); }"
          />
        </div>
        <p v-if="errors.amount" role="alert" class="text-body font-medium text-danger">{{ errors.amount }}</p>

        <BmButton variant="primary" size="lg" block :disabled="!canAct || amountCents <= 0" @click="toMethod">Next</BmButton>
      </template>
    </section>

    <!-- STEP 2: method -->
    <section v-else-if="step === 'method'" class="flex flex-col gap-5">
      <div>
        <h1 class="text-h1 font-extrabold tracking-tight">How did you send {{ fmt.money(form.amount) }}?</h1>
      </div>
      <div role="radiogroup" aria-label="Payment method" class="grid grid-cols-2 gap-3">
        <button
          v-for="m in methods"
          :key="m.value"
          type="button"
          role="radio"
          :aria-checked="form.method === m.value"
          class="flex min-h-28 flex-col items-start justify-between rounded-card border-2 p-4 text-left transition-colors"
          :class="form.method === m.value ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface hover:border-brand-300'"
          @click="form.method = m.value; errors.method = ''"
        >
          <component :is="m.icon" class="size-7" :class="form.method === m.value ? 'text-brand-700' : 'text-ink-muted'" aria-hidden="true" />
          <span>
            <span class="block text-h3 font-bold">{{ m.label }}</span>
            <span class="block text-small text-ink-muted">{{ m.hint }}</span>
          </span>
        </button>
      </div>
      <p v-if="errors.method" role="alert" class="text-body font-medium text-danger">{{ errors.method }}</p>

      <BmInput size="lg"
        v-if="form.method && form.method !== 'CASH'"
        v-model="form.transactionReference"
        :label="form.method === 'MPESA' ? 'M-Pesa code (optional)' : 'Reference (optional)'"
        autocapitalize="characters"
        autocomplete="off"
        :placeholder="form.method === 'MPESA' ? 'e.g. SGK7H2LQ4P' : ''"
        :hint="form.method === 'MPESA' ? 'The code at the start of your M-Pesa message. It helps your boss confirm faster.' : undefined"
        :error="errors.transactionReference"
      />
      <BmTextarea v-model="form.note" label="Note for your boss (optional)" :rows="2" :error="errors.note" />

      <div class="flex flex-col gap-2">
        <BmCheckbox v-model="otherDay" label="I sent it on another day" />
        <BmDateInput v-if="otherDay" v-model="form.paidOn" label="Day you sent it" :max="dash?.today.date" :error="errors.paidOn" />
      </div>

      <div class="flex gap-3">
        <BmButton variant="secondary" size="lg" @click="step = 'amount'">Back</BmButton>
        <BmButton variant="primary" size="lg" block @click="toReview">Next</BmButton>
      </div>
    </section>

    <!-- STEP 3: review -->
    <section v-else-if="step === 'review'" class="flex flex-col gap-5">
      <h1 class="text-h1 font-extrabold tracking-tight">Check and send</h1>
      <dl class="divide-y divide-line rounded-card border border-line bg-surface">
        <div class="flex justify-between px-5 py-4">
          <dt class="text-ink-muted">Amount</dt>
          <dd class="text-h2 font-extrabold">{{ fmt.money(form.amount) }}</dd>
        </div>
        <div class="flex justify-between px-5 py-4">
          <dt class="text-ink-muted">Sent by</dt>
          <dd class="font-bold">{{ form.method ? text.methodLabel[form.method] : '' }}</dd>
        </div>
        <div v-if="form.transactionReference" class="flex justify-between px-5 py-4">
          <dt class="text-ink-muted">Code</dt>
          <dd class="font-mono font-bold">{{ form.transactionReference.toUpperCase().replace(/\s+/g, '') }}</dd>
        </div>
        <div v-if="otherDay && form.paidOn" class="flex justify-between px-5 py-4">
          <dt class="text-ink-muted">Sent on</dt>
          <dd class="font-bold">{{ fmt.date(form.paidOn) }}</dd>
        </div>
        <div v-if="form.note" class="px-5 py-4">
          <dt class="text-ink-muted">Note</dt>
          <dd class="mt-1">{{ form.note }}</dd>
        </div>
      </dl>
      <p class="flex gap-2 rounded-control bg-warning-bg px-4 py-3 text-body text-warning">
        <Clock3 class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        Your boss must confirm they received it. Until then it shows as "waiting".
      </p>
      <p v-if="submitError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body font-medium text-danger">{{ submitError }}</p>
      <div class="flex gap-3">
        <BmButton variant="secondary" size="lg" :disabled="submitting" @click="step = 'method'">Back</BmButton>
        <BmButton variant="primary" size="lg" block :loading="submitting" :disabled="!online || !canAct" @click="submit">
          {{ online ? 'Send to boss' : 'Offline. Cannot send' }}
        </BmButton>
      </div>
    </section>

    <!-- DONE -->
    <section v-else class="flex flex-col items-center gap-4 pt-6 text-center">
      <span class="flex size-20 items-center justify-center rounded-full bg-warning-bg text-warning">
        <Clock3 class="size-10" aria-hidden="true" />
      </span>
      <h1 class="text-h1 font-extrabold tracking-tight">Sent for confirmation</h1>
      <p class="text-body-lg text-ink-muted">
        We told {{ dash?.organization.ownerName ?? 'your boss' }} you sent
        <strong class="text-ink">{{ result ? fmt.money(result.amount) : fmt.money(form.amount) }}</strong>.
        You'll get a notification when it is confirmed.
      </p>
      <BmStatusBadge v-if="result" kind="payment" :status="result.status" audience="rider" />
      <div class="mt-4 flex w-full flex-col gap-3">
        <BmButton to="/payments" variant="primary" size="lg" block>See my payments</BmButton>
        <BmButton variant="secondary" size="lg" block @click="startAgain">Add another payment</BmButton>
        <NuxtLink to="/" class="py-2 text-body font-bold text-brand-700">
          <CheckCircle2 class="mr-1 inline size-4" aria-hidden="true" />Back home
        </NuxtLink>
      </div>
    </section>
  </div>
</template>
