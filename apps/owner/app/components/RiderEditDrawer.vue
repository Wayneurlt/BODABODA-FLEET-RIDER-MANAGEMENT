<script setup lang="ts">
import type { RiderDetail } from '@bodamanager/shared';
import { updateRiderSchema } from '@bodamanager/validation';

const props = defineProps<{ rider: RiderDetail }>();
const emit = defineEmits<{ saved: [rider: RiderDetail] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const canSeeId = computed(() => auth.can('riders.sensitive'));

function initial() {
  const r = props.rider;
  return {
    fullName: r.fullName,
    phone: r.phone,
    email: r.email ?? '',
    ...(canSeeId.value ? { nationalId: r.nationalId } : {}),
    dateOfBirth: r.dateOfBirth,
    emergencyContactName: r.emergencyContactName,
    emergencyContactPhone: r.emergencyContactPhone,
    emergencyContactRelation: r.emergencyContactRelation ?? '',
    residentialArea: r.residentialArea ?? '',
    employedOn: r.employedOn,
    licenceNumber: r.licenceNumber ?? '',
    licenceClass: r.licenceClass ?? '',
    licenceExpiry: r.licenceExpiry,
    notes: r.notes ?? '',
  };
}
const form = useForm(updateRiderSchema, initial());
watch(open, (v) => v && form.reset(initial()));

async function save() {
  const res = await form.submit((data) => api.patch<RiderDetail>(`/org/riders/${props.rider.id}`, data));
  if (res) {
    toast.success('Rider updated');
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmDrawer v-model:open="open" title="Edit rider" :description="rider.riderCode" size="lg">
    <form id="rider-edit" novalidate @submit.prevent="save">
      <RiderFormFields :values="form.values" :errors="form.errors" :hide-national-id="!canSeeId" />
      <p v-if="form.errors._form" class="mt-4 text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="rider-edit" :loading="form.submitting.value">Save changes</BmButton>
    </template>
  </BmDrawer>
</template>
