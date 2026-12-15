<script setup lang="ts">
import type { IncidentDto } from '@bodamanager/shared';
import { incidentSchema } from '@bodamanager/validation';

const props = defineProps<{ riderId?: string; motorbikeId?: string }>();
const emit = defineEmits<{ saved: [incident: IncidentDto] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const toast = useToast();
const lookups = useLookups();

/** datetime-local value in the device's clock, e.g. 2026-12-14T09:30 */
function nowLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
const occurredLocal = ref(nowLocal());
const blank = () => ({
  riderId: props.riderId ?? '',
  motorbikeId: props.motorbikeId ?? '',
  type: 'ACCIDENT' as const,
  severity: 'MEDIUM' as const,
  occurredAt: '',
  location: '',
  description: '',
  actionTaken: '',
  costAmount: '',
});
const form = useForm(incidentSchema, blank());

watch(open, (v) => {
  if (v) {
    form.reset(blank());
    occurredLocal.value = nowLocal();
    void lookups.loadRiders().catch(() => undefined);
    void lookups.loadMotorbikes().catch(() => undefined);
  }
});

// Picking a rider fills in their current bike when none is chosen.
watch(
  () => form.values.riderId,
  (id) => {
    if (!id || form.values.motorbikeId) return;
    const bike = lookups.riders.value?.find((r) => r.id === id)?.motorbike;
    if (bike) form.values.motorbikeId = bike.id;
  },
);

async function save() {
  form.values.occurredAt = occurredLocal.value ? new Date(occurredLocal.value).toISOString() : '';
  if (form.values.riderId === '') form.values.riderId = null;
  if (form.values.motorbikeId === '') form.values.motorbikeId = null;
  if (form.values.costAmount === '') form.values.costAmount = null;
  const res = await form.submit((data) => api.post<IncidentDto>('/org/incidents', data));
  if (!res) {
    if (form.values.riderId === null) form.values.riderId = '';
    if (form.values.motorbikeId === null) form.values.motorbikeId = '';
    return;
  }
  toast.success('Incident reported', humanise(res.type));
  open.value = false;
  emit('saved', res);
}
</script>

<template>
  <BmDrawer v-model:open="open" title="Report an incident" description="Accidents, offences, theft, damage or complaints.">
    <form id="ops-incident" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <div class="grid gap-4 sm:grid-cols-2">
        <BmSelect v-model="form.values.type" label="What happened?" :options="incidentTypeOptions" :error="form.errors.type" required />
        <BmSelect v-model="form.values.severity" label="How serious?" :options="severityOptions" :error="form.errors.severity" />
      </div>
      <BmSelect v-if="!riderId" v-model="form.values.riderId" label="Rider" :options="[{ label: 'No rider involved', value: '' }, ...lookups.riderOptions.value]" :error="form.errors.riderId" />
      <BmSelect v-if="!motorbikeId" v-model="form.values.motorbikeId" label="Motorbike" :options="[{ label: 'No motorbike involved', value: '' }, ...lookups.motorbikeOptions.value]" :error="form.errors.motorbikeId" />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmDateInput v-model="occurredLocal" type="datetime-local" label="When" :error="form.errors.occurredAt" required />
        <BmInput v-model="form.values.location" label="Where (optional)" placeholder="e.g. Thika Road, Roysambu" :error="form.errors.location" />
      </div>
      <BmTextarea v-model="form.values.description" label="Describe it" :rows="4" :maxlength="2000" :error="form.errors.description" required />
      <BmTextarea v-model="form.values.actionTaken" label="Action taken (optional)" :rows="2" :error="form.errors.actionTaken" />
      <BmMoneyInput v-model="form.values.costAmount" label="Cost so far (optional)" :error="form.errors.costAmount" />
      <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="ops-incident" :loading="form.submitting.value">Report incident</BmButton>
    </template>
  </BmDrawer>
</template>
