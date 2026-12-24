<script setup lang="ts">
import { ArrowLeft, ArrowRight, LocateFixed, Phone } from 'lucide-vue-next';
import type { IncidentSeverity, UploadedFile } from '@endeshapay/shared';
import { fieldErrors, riderIncidentSchema } from '@endeshapay/validation';

definePageMeta({ title: 'Report a problem', back: '/bike', width: 'form' });
useHead({ title: 'Report a problem · EndeshaPay Rider' });

const api = useApi();
const toast = useToast();
const online = useOnline();
const { data: dash, refresh } = useRiderDashboard();
const words = useBikeReports();
const route = useRoute();

type Kind = (typeof words.incidentTypes)[number]['value'];
const initial = words.incidentTypes.some((t) => t.value === route.query.type) ? (route.query.type as Kind) : null;
const form = reactive({
  type: initial as Kind | null,
  severity: 'MEDIUM' as IncidentSeverity,
  when: nowLocalInput(),
  location: '',
  description: '',
  costAmount: '',
});
const photos = ref<UploadedFile[]>([]);
const uploading = ref(false);
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);
const locating = ref(false);

/** Three short steps instead of one long page: a shaken rider sees one question at a time. */
const STEPS = ['What happened', 'Photos and story', 'When and where'] as const;
const step = ref(0);
const STEP_OF: Record<string, number> = { type: 0, severity: 0, description: 1, attachmentFileIds: 1, occurredAt: 2, location: 2, costAmount: 2 };
const top = ref<HTMLElement | null>(null);
function goTo(n: number) {
  step.value = n;
  formError.value = null;
  nextTick(() => top.value?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
function next() {
  errors.value = {};
  if (step.value === 0 && !form.type) return (errors.value = { type: 'Choose what happened' });
  if (step.value === 1) {
    if (uploading.value) return (formError.value = 'Wait for the photos to finish uploading.');
    if (!form.description.trim()) return (errors.value = { description: 'Tell your boss what happened' });
  }
  goTo(step.value + 1);
}
const typeLabel = computed(() => words.incidentTypes.find((t) => t.value === form.type)?.label ?? '');
const severityLabel = computed(() => words.severities.find((x) => x.value === form.severity)?.label ?? '');

const off = computed(() => dash.value?.features?.incidents === false);
const canAct = computed(() => dash.value?.rider.canAct !== false);

/** Fills "Where" with the phone's position, so the boss can find the spot on a map. */
function useMyLocation() {
  if (!navigator.geolocation) return toast.error('This phone cannot share its location.');
  locating.value = true;
  navigator.geolocation.getCurrentPosition(
    (p) => {
      const at = `GPS ${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`;
      form.location = form.location && !form.location.startsWith('GPS') ? `${form.location} (${at})`.slice(0, 120) : at;
      locating.value = false;
    },
    () => {
      toast.error('Could not get your location. Type the place instead.');
      locating.value = false;
    },
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
  );
}

async function submit() {
  formError.value = null;
  if (uploading.value) return (formError.value = 'Wait for the photos to finish uploading.');
  const parsed = riderIncidentSchema.safeParse({
    type: form.type ?? undefined,
    severity: form.severity,
    occurredAt: form.when ? new Date(form.when).toISOString() : '',
    location: form.location,
    description: form.description,
    costAmount: form.costAmount === '' ? null : form.costAmount,
    attachmentFileIds: photos.value.map((p) => p.id),
  });
  errors.value = parsed.success ? {} : fieldErrors(parsed.error);
  if (!form.type) errors.value.type = 'Choose what happened';
  if (!parsed.success || !form.type) {
    // Send the rider back to the first step with a problem on it.
    const first = Math.min(...Object.keys(errors.value).map((k) => STEP_OF[k] ?? 2));
    if (first < step.value) goTo(first);
    return;
  }
  submitting.value = true;
  try {
    await api.post('/me/incidents', parsed.data);
    toast.success('Sent to your boss.');
    void refresh();
    await navigateTo('/bike');
  } catch (e: any) {
    const fields = (e?.details as { fields?: Record<string, string> } | undefined)?.fields;
    if (fields) errors.value = { ...errors.value, occurredAt: fields.occurredAt ?? '' };
    formError.value = e?.status === 403 ? 'Your boss has switched off reports. Call your boss instead.' : e?.message ?? 'Could not send.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div v-if="off" class="rounded-card border border-line bg-surface p-5 text-center">
    <p class="text-body-lg font-semibold">Your boss has switched off problem reports.</p>
    <p class="mt-1 text-body text-ink-muted">Call or message your boss directly.</p>
  </div>
  <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="step < STEPS.length - 1 ? next() : submit()">
    <p v-if="!canAct" role="alert" class="rounded-card bg-neutral-bg p-4 text-body text-neutral">
      Your account cannot send reports right now. Talk to your boss.
    </p>
    <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>

    <!-- Progress -->
    <div ref="top" class="scroll-mt-20">
      <p class="text-small font-semibold text-ink-muted" aria-live="polite">Step {{ step + 1 }} of {{ STEPS.length }} · {{ STEPS[step] }}</p>
      <div class="mt-2 grid grid-cols-3 gap-1.5" aria-hidden="true">
        <span v-for="(_, i) in STEPS" :key="i" class="h-1.5 rounded-full" :class="i <= step ? 'bg-brand-500' : 'bg-field'" />
      </div>
    </div>

    <div v-show="step === 0" class="flex flex-col gap-6">
      <fieldset>
        <legend class="mb-2 text-h3 font-bold">What happened?</legend>
        <div class="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
          <button
            v-for="t in words.incidentTypes"
            :key="t.value"
            type="button"
            class="flex min-h-20 flex-col items-center justify-center gap-1 rounded-card border-2 px-2 py-3 text-center"
            :class="form.type === t.value ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-950/50 dark:text-brand-200' : 'border-line bg-surface hover:border-brand-300'"
            :aria-pressed="form.type === t.value"
            @click="form.type = t.value"
          >
            <component :is="t.icon" class="size-7" aria-hidden="true" />
            <span class="font-bold leading-tight">{{ t.label }}</span>
            <span class="text-small leading-tight text-ink-muted">{{ t.hint }}</span>
          </button>
        </div>
        <p v-if="errors.type" class="mt-2 text-small font-semibold text-danger" role="alert">{{ errors.type }}</p>
      </fieldset>

      <div>
        <p class="mb-2 text-h3 font-bold">How bad is it?</p>
        <BmSegmented v-model="form.severity" :options="words.severities" aria-label="How bad is it?" />
        <a
          v-if="form.severity === 'CRITICAL'"
          href="tel:999"
          class="mt-3 flex items-center gap-3 rounded-card bg-danger-bg p-4 font-bold text-danger"
        >
          <Phone class="size-6 shrink-0" aria-hidden="true" />
          <span>If someone is hurt, call 999 or 112 first. Tap to call 999.</span>
        </a>
      </div>
    </div>

    <div v-show="step === 1" class="flex flex-col gap-6">
      <div>
        <p class="mb-1 text-h3 font-bold">Photos</p>
        <p class="mb-3 text-body text-ink-muted">The bike, the place, and the other vehicle's number plate if there was one.</p>
        <RiderEvidence v-model="photos" v-model:busy="uploading" purpose="incident" />
      </div>

      <BmTextarea
        v-model="form.description"
        label="Tell your boss what happened"
        :rows="4"
        :maxlength="2000"
        placeholder="e.g. A car hit my back wheel at Roysambu stage. The mudguard is broken."
        :error="errors.description"
        required
      />
    </div>

    <div v-show="step === 2" class="flex flex-col gap-6">
      <div class="flex flex-col gap-4">
        <BmDateInput v-model="form.when" type="datetime-local" label="When" :max="nowLocalInput()" :error="errors.occurredAt" required />
        <div>
          <BmInput v-model="form.location" label="Where (optional)" placeholder="e.g. Thika Road, Roysambu stage" :maxlength="120" :error="errors.location" />
          <BmButton class="mt-2" variant="outline" :icon="LocateFixed" :loading="locating" @click="useMyLocation">Use where I am now</BmButton>
        </div>
        <BmMoneyInput v-model="form.costAmount" label="Cost so far, if you know (optional)" :error="errors.costAmount" />
      </div>

      <!-- Check before sending -->
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-card border border-line bg-surface p-4 text-body" aria-label="Check before sending">
        <dt class="text-ink-muted">What</dt>
        <dd class="font-semibold">{{ typeLabel }} · {{ severityLabel }}</dd>
        <dt class="text-ink-muted">Photos</dt>
        <dd class="font-semibold">{{ photos.length || 'None' }}</dd>
        <dt class="text-ink-muted">Story</dt>
        <dd class="line-clamp-2 font-semibold">{{ form.description }}</dd>
      </dl>
    </div>

    <div class="flex gap-3">
      <BmButton v-if="step > 0" variant="outline" size="lg" class="!h-14 shrink-0" :icon="ArrowLeft" @click="goTo(step - 1)">Back</BmButton>
      <BmButton v-if="step < STEPS.length - 1" variant="primary" size="lg" block class="!h-14" :disabled="step === 1 && uploading" @click="next">
        {{ step === 1 && uploading ? 'Uploading photos…' : 'Next' }} <ArrowRight v-if="!(step === 1 && uploading)" class="size-5" aria-hidden="true" />
      </BmButton>
      <BmButton v-else type="submit" variant="primary" size="lg" block class="!h-14" :loading="submitting" :disabled="!online || !canAct || uploading">
        {{ !online ? 'Offline. Cannot send' : uploading ? 'Uploading photos…' : 'Send to boss' }}
      </BmButton>
    </div>
  </form>
</template>
