<script setup lang="ts">
import { CreditCard, Motorbike } from 'lucide-vue-next';
import type { MotorbikeDetail } from '@endeshapay/shared';
import { createMotorbikeSchema } from '@endeshapay/validation';

useHead({ title: 'Add motorbike' });

const api = useApi();
const toast = useToast();
const lookups = useLookups();
const { load: loadOrg } = useOrg();
const auth = useAuthStore();
const f = useFormat();

// Per-bike billing: every bike beyond those paid for is paid for first.
const { billing, load: loadBilling, pay, verify } = useBilling();
const checking = ref(false);
const paying = ref(false);
const needsPayment = computed(() => !!billing.value && billing.value.enforced && !billing.value.canAddBikeFree);
onMounted(async () => {
  const reference = takePaystackReference();
  if (reference) {
    checking.value = true;
    try {
      const res = await verify(reference);
      if (res.status === 'PAID') toast.success('Payment received', 'Now add your bike.');
      else if (res.status === 'FAILED') toast.error('The payment did not go through', 'Nothing was charged. Try again.');
      else toast.info('Payment still processing', 'Wait a moment, then try again.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      checking.value = false;
    }
  }
  await loadBilling().catch(() => undefined);
});
async function payForBike() {
  paying.value = true;
  try {
    await pay({ kind: 'ADD_BIKES', bikes: 1, returnTo: 'add-bike' });
  } catch (e) {
    toast.error(errorMessage(e));
    paying.value = false;
  }
}

const form = useForm(createMotorbikeSchema, {
  registrationNumber: '',
  make: '',
  model: '',
  year: null,
  colour: '',
  chassisNumber: '',
  engineNumber: '',
  purchaseDate: null,
  purchasePrice: null,
  condition: 'GOOD',
  insuranceProvider: '',
  insurancePolicyNumber: '',
  insuranceExpiry: null,
  inspectionExpiry: null,
  odometerKm: null,
  notes: '',
});

async function save() {
  // Empty number/money inputs mean "not given".
  for (const k of ['year', 'odometerKm', 'purchasePrice'] as const) if (form.values[k] === '') form.values[k] = null;
  const res = await form.submit((data) => api.post<MotorbikeDetail>('/org/motorbikes', data));
  if (!res) {
    // Paid bikes ran out meanwhile (e.g. a bike added on another phone): show the pay step.
    if (form.errors._form) await loadBilling().catch(() => undefined);
    if (Object.keys(form.errors).some((k) => k !== '_form')) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  lookups.invalidate();
  void loadOrg(true).catch(() => undefined);
  toast.success(`${res.registrationNumber} added`, 'Assign a rider to start collecting.');
  await navigateTo(`/motorbikes/${res.id}`);
}
</script>

<template>
  <div class="max-w-5xl">
    <BmPageHeader title="Add a motorbike" description="Only the plate, make and model are required. Add expiry dates to get reminders." back="/motorbikes" back-label="Motorbikes" />

    <p v-if="checking" role="status" class="mb-4 rounded-card bg-info-bg px-4 py-3 text-body font-semibold text-info">Checking your payment with Paystack…</p>

    <!-- Every paid bike is in use: pay for one more first. -->
    <BmCard v-if="needsPayment && billing && !checking" class="max-w-2xl">
      <div class="flex items-start gap-3">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300"><Motorbike :size="20" aria-hidden="true" /></span>
        <div class="min-w-0">
          <p class="text-h3 font-bold">Pay for this bike first</p>
          <p v-if="billing.addBikePrice" class="mt-1 text-body text-ink-muted">
            You have paid for {{ billing.bikesPaid }} {{ billing.bikesPaid === 1 ? 'bike' : 'bikes' }} and use all of them. One more bike costs
            <strong class="text-ink">{{ f.money(billing.addBikePrice) }}</strong> until {{ f.date(billing.currentPeriodEnd) }}, when your next payment is due.
          </p>
          <p v-else class="mt-1 text-body text-ink-muted">Your EndeshaPay payment is not up to date. Pay for your bikes, then add this one.</p>
        </div>
      </div>
      <div class="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <BmButton variant="secondary" to="/billing" class="w-full sm:w-auto">See billing</BmButton>
        <template v-if="auth.role === 'OWNER'">
          <BmButton v-if="billing.addBikePrice && billing.onlinePayments" :icon="CreditCard" :loading="paying" class="w-full sm:w-auto" @click="payForBike">Pay {{ f.money(billing.addBikePrice) }}</BmButton>
          <BmButton v-else-if="billing.onlinePayments" :icon="CreditCard" to="/billing" class="w-full sm:w-auto">Pay for your bikes</BmButton>
        </template>
      </div>
      <p v-if="auth.role !== 'OWNER'" class="mt-3 text-small text-ink-muted">Ask the owner to pay. Only the owner can pay for EndeshaPay.</p>
      <p v-else-if="!billing.onlinePayments" class="mt-3 text-small text-ink-muted">Paying online is not switched on yet. Contact EndeshaPay to pay.</p>
    </BmCard>

    <form v-else-if="!checking" novalidate @submit.prevent="save">
      <BmCard>
        <MotorbikeFormFields :values="form.values" :errors="form.errors" />
        <p v-if="form.errors._form" role="alert" class="mt-4 rounded-control bg-danger-bg px-4 py-3 text-small font-semibold text-danger">{{ form.errors._form }}</p>
      </BmCard>

      <div
        class="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-4 flex gap-2 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:mx-0 sm:justify-end sm:rounded-card sm:border sm:px-4 lg:bottom-4"
      >
        <BmButton variant="secondary" to="/motorbikes" class="flex-1 sm:flex-none">Cancel</BmButton>
        <BmButton type="submit" :loading="form.submitting.value" class="flex-[2] sm:flex-none">Add motorbike</BmButton>
      </div>
    </form>
  </div>
</template>
