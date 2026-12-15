<script setup lang="ts">
import type { MotorbikeDetail } from '@bodamanager/shared';
import { updateMotorbikeSchema } from '@bodamanager/validation';

const props = defineProps<{ motorbike: MotorbikeDetail }>();
const emit = defineEmits<{ saved: [m: MotorbikeDetail] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const toast = useToast();

function initial() {
  const m = props.motorbike;
  return {
    registrationNumber: m.registrationNumber,
    make: m.make,
    model: m.model,
    year: m.year,
    colour: m.colour ?? '',
    chassisNumber: m.chassisNumber ?? '',
    engineNumber: m.engineNumber ?? '',
    purchaseDate: m.purchaseDate,
    purchasePrice: m.purchasePrice ? String(Number(m.purchasePrice)) : null,
    condition: m.condition,
    insuranceProvider: m.insuranceProvider ?? '',
    insurancePolicyNumber: m.insurancePolicyNumber ?? '',
    insuranceExpiry: m.insuranceExpiry,
    inspectionExpiry: m.inspectionExpiry,
    odometerKm: m.odometerKm,
    notes: m.notes ?? '',
  };
}
const form = useForm(updateMotorbikeSchema, initial());
watch(open, (v) => v && form.reset(initial()));

async function save() {
  for (const k of ['year', 'odometerKm', 'purchasePrice'] as const) if (form.values[k] === '') form.values[k] = null;
  const res = await form.submit((data) => api.patch<MotorbikeDetail>(`/org/motorbikes/${props.motorbike.id}`, data));
  if (res) {
    toast.success('Motorbike updated');
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmDrawer v-model:open="open" title="Edit motorbike" :description="motorbike.registrationNumber" size="lg">
    <form id="motorbike-edit" novalidate @submit.prevent="save">
      <MotorbikeFormFields :values="form.values" :errors="form.errors" />
      <p v-if="form.errors._form" class="mt-4 text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="motorbike-edit" :loading="form.submitting.value">Save changes</BmButton>
    </template>
  </BmDrawer>
</template>
