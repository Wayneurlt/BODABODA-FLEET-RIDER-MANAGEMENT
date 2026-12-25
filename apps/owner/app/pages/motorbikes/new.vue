<script setup lang="ts">
import type { MotorbikeDetail } from '@endeshapay/shared';
import { createMotorbikeSchema } from '@endeshapay/validation';

useHead({ title: 'Add motorbike' });

const api = useApi();
const toast = useToast();
const lookups = useLookups();
const { load: loadOrg } = useOrg();
const f = useFormat();

// Per-bike billing: after the trial a new bike is paid for straight after it is added (on its page).
const { billing, load: loadBilling } = useBilling();
const paysAfter = computed(() => !!billing.value && billing.value.enforced && billing.value.perBike && !billing.value.trial);
onMounted(() => void loadBilling().catch(() => undefined));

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
    if (Object.keys(form.errors).some((k) => k !== '_form')) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  lookups.invalidate();
  void loadOrg(true).catch(() => undefined);
  if (paysAfter.value) {
    await loadBilling().catch(() => undefined);
    toast.success(`${res.registrationNumber} added`, 'Pay for it to start using it.');
  } else toast.success(`${res.registrationNumber} added`, 'Assign a rider to start collecting.');
  await navigateTo(`/motorbikes/${res.id}`);
}
</script>

<template>
  <div class="max-w-5xl">
    <BmPageHeader title="Add a motorbike" description="Only the plate, make and model are required. Add expiry dates to get reminders." back="/motorbikes" back-label="Motorbikes" />

    <p v-if="paysAfter && billing" class="mb-4 max-w-2xl rounded-card border border-info/30 bg-info-bg px-4 py-3 text-body text-ink">
      Each bike costs <strong>{{ f.money(billing.pricePerBike.monthly) }} a month</strong> or {{ f.money(billing.pricePerBike.annual) }} a year. You pay for this one straight after you add it,
      and its month starts that day.
    </p>

    <form novalidate @submit.prevent="save">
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
