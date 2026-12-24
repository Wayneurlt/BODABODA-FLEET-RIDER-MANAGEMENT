<script setup lang="ts">
import { Banknote, Building2, Check, CheckCircle2, ClipboardPaste, Clock3, MoreHorizontal, Smartphone } from 'lucide-vue-next';
import { parseMpesaMessage, toCents, type PaymentListItem, type PaymentMethod, type PaymentSuggestionsDto } from '@endeshapay/shared';
import { declarePaymentSchema, fieldErrors } from '@endeshapay/validation';

definePageMeta({ title: "I've paid", back: '/', width: 'form' });
useHead({ title: "I've paid · EndeshaPay Rider" });

const api = useApi();
const fmt = useFormat();
const online = useOnline();
const idem = useIdempotencyKey();
const { data: dash, refresh: refreshDashboard } = useRiderDashboard();

/** The rider's last payment method, so most riders never have to choose again. */
const METHOD_KEY = 'bm.rider.lastMethod';

const suggestions = ref<PaymentSuggestionsDto | null>(null);
const loadError = ref<string | null>(null);
const loading = ref(true);
const done = ref(false);

const form = reactive({
  amount: '' as string,
  chip: null as string | null,
  method: 'MPESA' as PaymentMethod,
  transactionReference: '',
  note: '',
  paidOn: '' as string,
});
const otherDay = ref(false);
const more = ref(false);
const errors = ref<Record<string, string>>({});
const submitError = ref<string | null>(null);
const submitting = ref(false);
const result = ref<PaymentListItem | null>(null);

async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    suggestions.value = await api.get<PaymentSuggestionsDto>('/me/payments/suggestions');
    // Start with the first suggestion (usually today's amount) already picked.
    const first = suggestions.value.chips[0];
    if (first && !form.amount) pickChip(first.key, first.amount);
  } catch (e: any) {
    loadError.value = e?.message ?? 'Could not load your amounts.';
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  const last = localStorage.getItem(METHOD_KEY) as PaymentMethod | null;
  if (last && methods.some((m) => m.value === last)) form.method = last;
  load();
});

const canAct = computed(() => dash.value?.rider.canAct !== false);

function pickChip(key: string, amount: string) {
  form.chip = key;
  form.amount = amount;
  delete errors.value.amount;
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
    if (cents > toCents(s.max)) return `That is more than allowed. The most is ${fmt.money(s.max)}`;
    if (!s.allowCustom && !s.chips.some((c) => toCents(c.amount) === cents)) return 'Please pick one of the amounts above';
  }
  return undefined;
}

const methods: Array<{ value: PaymentMethod; label: string; icon: any }> = [
  { value: 'MPESA', label: 'M-Pesa', icon: Smartphone },
  { value: 'CASH', label: 'Cash', icon: Banknote },
  { value: 'BANK_TRANSFER', label: 'Bank', icon: Building2 },
  { value: 'OTHER', label: 'Other', icon: MoreHorizontal },
];

// ── Paste the M-Pesa SMS ──
const pasteOpen = ref(false);
const pasteText = ref('');
const pasteNote = ref<string | null>(null);

function applyMessage(raw: string) {
  const m = parseMpesaMessage(raw);
  if (!m.code && !m.amount) {
    pasteNote.value = 'We could not read that message. Type the code instead.';
    return;
  }
  const filled: string[] = [];
  if (m.code) {
    form.transactionReference = m.code;
    filled.push('code');
  }
  if (m.amount && suggestions.value) {
    const cents = toCents(m.amount);
    const chip = suggestions.value.chips.find((c) => toCents(c.amount) === cents);
    if (chip) pickChip(chip.key, chip.amount);
    else if (suggestions.value.allowCustom) {
      form.chip = 'custom';
      form.amount = m.amount;
    }
    filled.push('amount');
  }
  const today = dash.value?.today.date;
  if (m.date && today && m.date < today) {
    otherDay.value = true;
    more.value = true;
    form.paidOn = m.date;
    filled.push('day');
  }
  pasteOpen.value = false;
  pasteText.value = '';
  pasteNote.value = `Filled in the ${filled.join(', ')} from your message. Check them below.`;
}

async function pasteFromPhone() {
  pasteNote.value = null;
  try {
    const clip = await navigator.clipboard?.readText?.();
    if (clip && clip.trim()) return applyMessage(clip);
  } catch {
    // The phone did not allow reading the clipboard; let the rider paste by hand.
  }
  pasteOpen.value = true;
}

function payload() {
  return {
    amount: form.amount,
    method: form.method,
    transactionReference: form.method === 'CASH' ? null : form.transactionReference || null,
    note: form.note || null,
    paidOn: otherDay.value && form.paidOn ? form.paidOn : undefined,
  };
}

async function submit() {
  const aErr = amountError();
  const parsed = declarePaymentSchema.safeParse(payload());
  const errs: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
  if (aErr) errs.amount = aErr;
  errors.value = errs;
  if (Object.keys(errs).length || !parsed.success) {
    if (errs.note || errs.paidOn) more.value = true;
    return;
  }
  submitting.value = true;
  submitError.value = null;
  try {
    result.value = await api.post<PaymentListItem>('/me/payments', parsed.data, {
      headers: { 'Idempotency-Key': idem.current() },
    });
    idem.reset();
    localStorage.setItem(METHOD_KEY, form.method);
    done.value = true;
    refreshDashboard({ force: true });
  } catch (e: any) {
    // Keep the idempotency key: a retry of this same attempt must not create a second declaration.
    submitError.value =
      e?.code === 'AMOUNT_EXCEEDS_LIMIT'
        ? 'That amount is more than allowed. Change it and try again.'
        : e?.code === 'CUSTOM_AMOUNT_NOT_ALLOWED'
          ? 'Your boss only allows the amounts shown. Pick one.'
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
  Object.assign(form, { amount: '', chip: null, transactionReference: '', note: '', paidOn: '' });
  otherDay.value = false;
  more.value = false;
  pasteNote.value = null;
  result.value = null;
  done.value = false;
  load();
}

const amountCents = computed(() => {
  try {
    return toCents(form.amount || '0');
  } catch {
    return 0;
  }
});
const methodLabel = computed(() => methods.find((m) => m.value === form.method)?.label ?? '');
</script>

<template>
  <div class="flex flex-col gap-5">
    <p v-if="!canAct" role="alert" class="rounded-card bg-neutral-bg p-4 text-body text-neutral">
      Your account cannot send payments right now. Talk to your boss.
    </p>

    <form v-if="!done" class="flex flex-col gap-6" novalidate @submit.prevent="submit">
      <p class="text-body text-ink-muted">Send the money to your boss first. Then fill this in and tap Send.</p>

      <template v-if="loading">
        <BmSkeleton class="h-24 rounded-card" />
        <BmSkeleton class="h-20 rounded-card" />
      </template>
      <div v-else-if="loadError" class="rounded-card border border-line bg-surface p-5">
        <p class="text-body">{{ loadError }}</p>
        <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
      </div>

      <template v-else-if="suggestions">
        <p v-if="toCents(suggestions.pending) > 0" class="flex items-center gap-2 rounded-control bg-warning-bg px-4 py-3 text-body text-warning">
          <Clock3 class="size-4 shrink-0" aria-hidden="true" />
          {{ fmt.money(suggestions.pending) }} is already waiting for boss.
        </p>

        <!-- 1. How much -->
        <fieldset class="flex min-w-0 flex-col gap-3">
          <legend class="mb-3 text-h3 font-bold">How much did you send?</legend>
          <div role="radiogroup" aria-label="Amount" class="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <button
              v-for="c in suggestions.chips"
              :key="c.key"
              type="button"
              role="radio"
              :aria-checked="form.chip === c.key"
              class="relative flex min-h-20 flex-col justify-center rounded-card border-2 px-4 py-3 text-left transition-colors"
              :class="form.chip === c.key ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface hover:border-brand-300'"
              @click="pickChip(c.key, c.amount)"
            >
              <span class="block pr-5 text-small font-semibold leading-tight text-ink-muted">{{ c.label }}</span>
              <span class="block truncate text-h3 font-extrabold">{{ fmt.money(c.amount) }}</span>
              <Check v-if="form.chip === c.key" class="absolute right-3 top-3 size-5 text-brand-600" aria-hidden="true" />
            </button>
          </div>
          <BmMoneyInput
            v-if="suggestions.allowCustom"
            :model-value="form.chip === 'custom' ? form.amount : ''"
            label="Another amount"
            size="lg"
            :placeholder="`${Number(suggestions.min).toLocaleString()} to ${Number(suggestions.max).toLocaleString()}`"
            @update:model-value="(v?: string | number | null) => { form.chip = 'custom'; form.amount = v == null ? '' : String(v); }"
          />
          <p v-if="errors.amount" role="alert" class="text-body font-medium text-danger">{{ errors.amount }}</p>
        </fieldset>

        <!-- 2. How -->
        <fieldset class="flex min-w-0 flex-col gap-3">
          <legend class="mb-3 text-h3 font-bold">How did you send it?</legend>
          <div role="radiogroup" aria-label="Payment method" class="grid grid-cols-4 gap-2">
            <button
              v-for="m in methods"
              :key="m.value"
              type="button"
              role="radio"
              :aria-checked="form.method === m.value"
              class="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-card border-2 px-1 text-center transition-colors"
              :class="form.method === m.value ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-line bg-surface text-ink-muted hover:border-brand-300'"
              @click="form.method = m.value"
            >
              <component :is="m.icon" class="size-6" aria-hidden="true" />
              <span class="text-small font-bold">{{ m.label }}</span>
            </button>
          </div>

          <template v-if="form.method === 'MPESA'">
            <BmButton type="button" variant="secondary" size="lg" block :icon="ClipboardPaste" @click="pasteFromPhone">Paste M-Pesa message</BmButton>
            <div v-if="pasteOpen" class="flex flex-col gap-2 rounded-card border border-line bg-surface p-3">
              <BmTextarea v-model="pasteText" label="Paste the M-Pesa message here" :rows="3" placeholder="Long-press here and tap Paste" />
              <BmButton type="button" variant="primary" :disabled="!pasteText.trim()" @click="applyMessage(pasteText)">Use this message</BmButton>
            </div>
            <p v-if="pasteNote" role="status" class="text-small text-ink-muted">{{ pasteNote }}</p>
          </template>

          <BmInput
            v-if="form.method !== 'CASH'"
            v-model="form.transactionReference"
            size="lg"
            :label="form.method === 'MPESA' ? 'M-Pesa code (optional)' : 'Reference (optional)'"
            autocapitalize="characters"
            autocomplete="off"
            :placeholder="form.method === 'MPESA' ? 'e.g. SGK7H2LQ4P' : ''"
            :hint="form.method === 'MPESA' ? 'It helps your boss confirm faster.' : undefined"
            :error="errors.transactionReference"
          />
        </fieldset>

        <!-- Rarely needed -->
        <div>
          <button type="button" class="min-h-11 text-left text-body font-bold text-brand-700" :aria-expanded="more" @click="more = !more">
            {{ more ? 'Hide extra options' : 'Sent on another day, or want to add a note?' }}
          </button>
          <div v-if="more" class="mt-3 flex flex-col gap-3">
            <BmCheckbox v-model="otherDay" label="I sent it on another day" />
            <BmDateInput v-if="otherDay" v-model="form.paidOn" label="Day you sent it" :max="dash?.today.date" :error="errors.paidOn" />
            <BmTextarea v-model="form.note" label="Note for your boss (optional)" :rows="2" :error="errors.note" />
          </div>
        </div>

        <p v-if="submitError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body font-medium text-danger">{{ submitError }}</p>

        <div class="flex flex-col gap-2">
          <BmButton type="submit" variant="primary" size="lg" block class="!h-14" :loading="submitting" :disabled="!online || !canAct || amountCents <= 0">
            {{ online ? `Send ${amountCents > 0 ? fmt.money(form.amount) : ''} to boss` : 'Offline. Cannot send' }}
          </BmButton>
          <p class="flex items-center justify-center gap-1.5 text-center text-small text-ink-muted">
            <Clock3 class="size-4 shrink-0" aria-hidden="true" />
            {{ methodLabel }} · It shows as "waiting" until your boss confirms.
          </p>
        </div>
      </template>
    </form>

    <!-- DONE -->
    <section v-else class="flex flex-col items-center gap-4 pt-6 text-center">
      <span class="flex size-20 items-center justify-center rounded-full bg-warning-bg text-warning">
        <Clock3 class="size-10" aria-hidden="true" />
      </span>
      <h1 class="text-h1 font-extrabold tracking-tight">Sent to your boss</h1>
      <p class="text-body-lg text-ink-muted">
        We told {{ dash?.organization.ownerName ?? 'your boss' }} you sent
        <strong class="text-ink">{{ result ? fmt.money(result.amount) : fmt.money(form.amount) }}</strong>.
        You'll get a message when they confirm it.
      </p>
      <BmStatusBadge v-if="result" kind="payment" :status="result.status" audience="rider" />
      <div class="mt-4 flex w-full flex-col gap-3">
        <BmButton to="/" variant="primary" size="lg" block><CheckCircle2 class="size-5" aria-hidden="true" /> Back home</BmButton>
        <BmButton variant="secondary" size="lg" block @click="startAgain">Add another payment</BmButton>
      </div>
    </section>
  </div>
</template>
