<script setup lang="ts">
import { CheckCircle2, Clock3 } from 'lucide-vue-next';
import type { MaintenanceType, UploadedFile } from '@endeshapay/shared';
import { fieldErrors, riderMaintenanceSchema } from '@endeshapay/validation';

definePageMeta({ title: 'Repair or service', back: '/bike', width: 'form' });
useHead({ title: 'Repair or service · EndeshaPay Rider' });

const api = useApi();
const toast = useToast();
const online = useOnline();
const { data: dash, refresh } = useRiderDashboard();
const words = useBikeReports();
const today = computed(() => dash.value?.today.date ?? new Date().toISOString().slice(0, 10));

const form = reactive({
  status: 'COMPLETED' as 'COMPLETED' | 'SCHEDULED',
  type: 'SERVICE' as MaintenanceType,
  title: '',
  serviceDate: '',
  odometerKm: '',
  garage: '',
  amountPaid: '',
  description: '',
});
onMounted(() => (form.serviceDate = today.value));
const photos = ref<UploadedFile[]>([]);
const uploading = ref(false);
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

const done = computed(() => form.status === 'COMPLETED');
const off = computed(() => dash.value?.features?.maintenance === false);
const noBike = computed(() => dash.value && !dash.value.motorbike);
const canAct = computed(() => dash.value?.rider.canAct !== false);

function pickJob(job: string) {
  form.title = form.title && !words.commonJobs.includes(form.title) ? `${form.title}, ${job.toLowerCase()}` : job;
}

async function submit() {
  formError.value = null;
  if (uploading.value) return (formError.value = 'Wait for the photos to finish uploading.');
  const parsed = riderMaintenanceSchema.safeParse({
    ...form,
    odometerKm: form.odometerKm === '' ? null : form.odometerKm.replace(/[\s,]/g, ''),
    amountPaid: done.value && form.amountPaid !== '' ? form.amountPaid : null,
    attachmentFileIds: photos.value.map((p) => p.id),
  });
  errors.value = parsed.success ? {} : fieldErrors(parsed.error);
  if (!parsed.success) return;
  submitting.value = true;
  try {
    await api.post('/me/maintenance', parsed.data);
    toast.success(done.value ? 'Saved. Your boss can see it.' : 'Sent. Your boss knows the bike needs this.');
    void refresh();
    await navigateTo('/bike');
  } catch (e: any) {
    const fields = (e?.details as { fields?: Record<string, string> } | undefined)?.fields;
    if (fields) errors.value = { ...errors.value, ...fields };
    formError.value = e?.status === 403 ? 'Your boss has switched this off. Call your boss instead.' : e?.message ?? 'Could not send.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div v-if="off || noBike" class="rounded-card border border-line bg-surface p-5 text-center">
    <p class="text-body-lg font-semibold">{{ off ? 'Your boss has switched off repair logs.' : 'You have no bike yet.' }}</p>
    <p class="mt-1 text-body text-ink-muted">{{ off ? 'Tell your boss directly.' : 'When your boss gives you a bike, you can log its repairs here.' }}</p>
  </div>
  <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="submit">
    <p v-if="!canAct" role="alert" class="rounded-card bg-neutral-bg p-4 text-body text-neutral">
      Your account cannot send reports right now. Talk to your boss.
    </p>
    <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>
    <p class="text-body text-ink-muted">For {{ dash?.motorbike?.registrationNumber }}</p>

    <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Is it done?">
      <button
        v-for="o in [
          { value: 'COMPLETED' as const, label: 'Already done', hint: 'I took it to the fundi', icon: CheckCircle2 },
          { value: 'SCHEDULED' as const, label: 'Needs doing', hint: 'Tell boss it needs work', icon: Clock3 },
        ]"
        :key="o.value"
        type="button"
        role="radio"
        :aria-checked="form.status === o.value"
        class="flex min-h-20 flex-col items-start justify-center gap-1 rounded-card border-2 p-3 text-left"
        :class="form.status === o.value ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/50' : 'border-line bg-surface hover:border-brand-300'"
        @click="form.status = o.value"
      >
        <component :is="o.icon" class="size-6" :class="form.status === o.value ? 'text-brand-700' : 'text-ink-muted'" aria-hidden="true" />
        <span class="font-bold leading-tight">{{ o.label }}</span>
        <span class="text-small leading-tight text-ink-muted">{{ o.hint }}</span>
      </button>
    </div>

    <fieldset>
      <legend class="mb-2 text-h3 font-bold">What kind?</legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="t in words.maintenanceTypes"
          :key="t.value"
          type="button"
          class="flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 font-bold"
          :class="form.type === t.value ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-950/50 dark:text-brand-200' : 'border-line bg-surface'"
          :aria-pressed="form.type === t.value"
          @click="form.type = t.value"
        >
          <component :is="t.icon" class="size-4" aria-hidden="true" /> {{ t.label }}
        </button>
      </div>
    </fieldset>

    <div>
      <BmInput
        v-model="form.title"
        :label="done ? 'What was done?' : 'What does the bike need?'"
        placeholder="e.g. Oil change"
        :maxlength="120"
        :error="errors.title"
        required
      />
      <div class="mt-2 flex flex-wrap gap-2" aria-label="Common jobs">
        <button
          v-for="j in words.commonJobs"
          :key="j"
          type="button"
          class="min-h-9 rounded-full bg-field px-3 text-small font-semibold text-ink hover:bg-hover"
          @click="pickJob(j)"
        >
          + {{ j }}
        </button>
      </div>
    </div>

    <div>
      <p class="mb-1 text-h3 font-bold">Photos</p>
      <p class="mb-3 text-body text-ink-muted">{{ done ? 'The receipt, and the new or old parts.' : 'Show the problem, e.g. the worn tyre.' }}</p>
      <RiderEvidence v-model="photos" v-model:busy="uploading" purpose="maintenance" />
    </div>

    <div class="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2">
      <BmDateInput v-model="form.serviceDate" :label="done ? 'Date done' : 'Needed by'" :max="done ? today : undefined" :min="done ? undefined : today" :error="errors.serviceDate" required />
      <BmInput v-model="form.odometerKm" label="Km on the bike (optional)" inputmode="numeric" placeholder="e.g. 12450" :error="errors.odometerKm" />
    </div>
    <template v-if="done">
      <BmInput v-model="form.garage" label="Garage or fundi (optional)" placeholder="e.g. Kamau Motors, Githurai" :maxlength="80" :error="errors.garage" />
      <BmMoneyInput v-model="form.amountPaid" label="How much did you pay? (optional)" hint="Your boss decides whether to pay you back." :error="errors.amountPaid" />
    </template>
    <BmTextarea v-model="form.description" label="Anything else? (optional)" :rows="2" :maxlength="1000" :error="errors.description" />

    <BmButton type="submit" variant="primary" size="lg" block class="!h-14" :loading="submitting" :disabled="!online || !canAct || uploading">
      {{ !online ? 'Offline. Cannot send' : uploading ? 'Uploading photos…' : 'Send to boss' }}
    </BmButton>
  </form>
</template>
