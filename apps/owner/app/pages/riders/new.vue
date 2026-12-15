<script setup lang="ts">
import type { RiderCredentials, RiderDetail } from '@bodamanager/shared';
import { createRiderSchema } from '@bodamanager/validation';

useHead({ title: 'Add rider' });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const lookups = useLookups();
const { load: loadOrg } = useOrg();

const form = useForm(createRiderSchema, {
  fullName: '',
  phone: '',
  email: '',
  nationalId: '',
  dateOfBirth: null,
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelation: '',
  residentialArea: '',
  employedOn: todayInTz(auth.timezone),
  licenceNumber: '',
  licenceClass: '',
  licenceExpiry: null,
  notes: '',
  createLogin: true,
});

const created = ref<RiderDetail | null>(null);
const credentials = ref<RiderCredentials | null>(null);
const showCredentials = ref(false);

async function save() {
  const res = await form.submit((data) => api.post<{ rider: RiderDetail; credentials: RiderCredentials | null }>('/org/riders', data));
  if (!res) {
    if (Object.keys(form.errors).some((k) => k !== '_form')) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  lookups.invalidate();
  void loadOrg(true).catch(() => undefined);
  created.value = res.rider;
  toast.success(`${res.rider.fullName} added`, `Rider code ${res.rider.riderCode}`);
  if (res.credentials) {
    credentials.value = res.credentials;
    showCredentials.value = true;
  } else {
    await navigateTo(`/riders/${res.rider.id}`);
  }
}
</script>

<template>
  <div class="max-w-5xl">
    <BmPageHeader title="Add a rider" description="Their details, emergency contact and licence. You can set their daily target next." back="/riders" back-label="Riders" />

    <form novalidate @submit.prevent="save">
      <BmCard>
        <RiderFormFields :values="form.values" :errors="form.errors" show-login-toggle />
        <p v-if="form.errors._form" role="alert" class="mt-4 rounded-control bg-danger-bg px-4 py-3 text-small font-semibold text-danger">{{ form.errors._form }}</p>
      </BmCard>

      <!-- Sticky action bar: sits above the phone tab bar, inline on desktop. -->
      <div
        class="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-4 flex gap-2 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:mx-0 sm:justify-end sm:rounded-card sm:border sm:px-4 lg:bottom-4"
      >
        <BmButton variant="secondary" to="/riders" class="flex-1 sm:flex-none">Cancel</BmButton>
        <BmButton type="submit" :loading="form.submitting.value" class="flex-[2] sm:flex-none">Add rider</BmButton>
      </div>
    </form>

    <RiderCredentialsModal
      v-if="credentials && created"
      v-model:open="showCredentials"
      :rider-name="created.fullName"
      :phone="credentials.phone"
      :password="credentials.temporaryPassword"
      done-label="Go to rider"
      @done="navigateTo(`/riders/${created.id}`)"
    />
  </div>
</template>
