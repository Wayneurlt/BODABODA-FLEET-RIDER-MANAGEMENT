<script setup lang="ts">
import { ASSIGNABLE_MOTORBIKE_STATUSES, toCents, type RiderCredentials, type RiderDetail } from '@endeshapay/shared';
import { createRiderSchema } from '@endeshapay/validation';

useHead({ title: 'Add rider' });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const lookups = useLookups();
const { org, load: loadOrg } = useOrg();

// One form: the rider, their bike and what they pay. The last two are optional and saved right after.
const work = reactive({ motorbikeId: '', amount: '' as string | number | null });
const workErrors = reactive<{ amount?: string }>({});
onMounted(() => {
  void lookups.loadMotorbikes(true);
  void loadOrg().catch(() => undefined);
});
const freeBikes = computed(() =>
  (lookups.motorbikes.value ?? [])
    .filter((m) => ASSIGNABLE_MOTORBIKE_STATUSES.includes(m.status) && !m.riders.length)
    .map((m) => ({ label: `${m.registrationNumber} · ${m.make} ${m.model}`, value: m.id })),
);
const restDays = computed(() => org.value?.settings.defaultRestDays ?? [0]);
const dueTime = computed(() => org.value?.settings.defaultDueTime ?? '21:00');
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const restText = computed(() => (restDays.value.length ? `every day except ${restDays.value.map((d) => DAY[d]).join(' and ')}` : 'every day'));
const followUp = ref<string[]>([]);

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
  workErrors.amount = undefined;
  const amount = work.amount === null || work.amount === '' ? '' : String(work.amount);
  if (amount) {
    let ok = false;
    try {
      ok = toCents(amount) > 0;
    } catch {}
    if (!ok) {
      workErrors.amount = 'Enter an amount like 500, or leave it empty';
      return;
    }
  }
  const res = await form.submit((data) => api.post<{ rider: RiderDetail; credentials: RiderCredentials | null }>('/org/riders', data));
  if (!res) {
    if (Object.keys(form.errors).some((k) => k !== '_form')) window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  lookups.invalidate();
  void loadOrg(true).catch(() => undefined);
  created.value = res.rider;
  // Bike and daily amount: separate calls so the rider is never lost if one of them fails.
  followUp.value = [];
  if (work.motorbikeId) {
    try {
      await api.post('/org/assignments', { riderId: res.rider.id, motorbikeId: work.motorbikeId, type: 'PERMANENT' });
    } catch (e) {
      followUp.value.push(`Bike not given: ${errorMessage(e)}`);
    }
  }
  if (amount) {
    try {
      await api.post(`/org/riders/${res.rider.id}/schedules`, {
        frequency: 'DAILY',
        amount,
        restDays: restDays.value,
        dueTime: dueTime.value,
        effectiveFrom: todayInTz(auth.timezone),
      });
    } catch (e) {
      followUp.value.push(`Daily amount not set: ${errorMessage(e)}`);
    }
  }
  if (followUp.value.length) toast.error('Rider added, but one step needs doing again', followUp.value.join(' · '));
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
    <BmPageHeader title="Add a rider" description="Who they are, which bike they ride and how much they pay you each day." back="/riders" back-label="Riders" />

    <form novalidate @submit.prevent="save">
      <BmCard class="mb-4" title="Bike and daily amount" description="Optional. You can change both later on the rider's page.">
        <div class="grid gap-4 sm:grid-cols-2">
          <BmSelect
            v-model="work.motorbikeId"
            label="Bike they ride"
            :options="[{ label: freeBikes.length ? 'No bike yet' : 'No free bikes. Add one first', value: '' }, ...freeBikes]"
          />
          <BmMoneyInput v-model="work.amount" label="They pay you each day" placeholder="e.g. 500" :error="workErrors.amount" :hint="`Due by ${dueTime}, ${restText}. Change this in Settings.`" />
        </div>
      </BmCard>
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
      :text-sent="credentials.textSent"
      done-label="Go to rider"
      @done="navigateTo(`/riders/${created.id}`)"
    />
  </div>
</template>
