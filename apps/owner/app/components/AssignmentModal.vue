<script setup lang="ts">
import { TriangleAlert } from 'lucide-vue-next';
import { ASSIGNABLE_MOTORBIKE_STATUSES, type AssignmentDto } from '@bodamanager/shared';
import { createAssignmentSchema } from '@bodamanager/validation';

/** Assign a motorbike to a rider. When the rider already has one, offer to replace it in one step. */
const props = defineProps<{ riderId?: string; motorbikeId?: string }>();
const emit = defineEmits<{ saved: [a: AssignmentDto] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const lookups = useLookups();
const today = computed(() => todayInTz(auth.timezone));

const dates = reactive({ start: today.value, plannedEnd: '' });
function initial() {
  return { riderId: props.riderId ?? '', motorbikeId: props.motorbikeId ?? '', type: 'PERMANENT' as const, notes: '', replaceExisting: false };
}
const form = useForm(createAssignmentSchema, initial());
watch(open, (v) => {
  if (!v) return;
  form.reset(initial());
  dates.start = today.value;
  dates.plannedEnd = '';
  void lookups.loadRiders(true);
  void lookups.loadMotorbikes(true);
});

const riderOptions = computed(() =>
  (lookups.riders.value ?? [])
    .filter((r) => !['TERMINATED', 'SUSPENDED'].includes(r.status))
    .map((r) => ({ label: `${r.fullName}${r.motorbike ? ` · on ${r.motorbike.registrationNumber}` : ''}`, value: r.id })),
);
const bikeOptions = computed(() =>
  (lookups.motorbikes.value ?? [])
    .filter((m) => ASSIGNABLE_MOTORBIKE_STATUSES.includes(m.status) || m.id === form.values.motorbikeId)
    .map((m) => ({ label: `${m.registrationNumber} · ${m.make} ${m.model}${m.riders.length ? ` (${m.riders.map((r) => r.fullName.split(' ')[0]).join(', ')})` : ''}`, value: m.id })),
);
const selectedRider = computed(() => lookups.riders.value?.find((r) => r.id === form.values.riderId) ?? null);
const currentBike = computed(() => (selectedRider.value?.motorbike && selectedRider.value.motorbike.id !== form.values.motorbikeId ? selectedRider.value.motorbike : null));

/** Calendar day in the org's timezone → instant at the start of that day. */
function dayToInstant(d: string) {
  return new Date(`${d}T00:00:00+03:00`).toISOString();
}

async function save() {
  form.values.startsAt = dates.start && dates.start !== today.value ? dayToInstant(dates.start) : undefined;
  form.values.plannedEndAt = form.values.type === 'TEMPORARY' && dates.plannedEnd ? dayToInstant(dates.plannedEnd) : null;
  form.values.replaceExisting = !!currentBike.value && !!form.values.replaceExisting;
  const res = await form.submit((data) => api.post<AssignmentDto>('/org/assignments', data));
  if (res) {
    toast.success('Bike assigned', `${res.rider.fullName} is now on ${res.motorbike.registrationNumber}.`);
    lookups.invalidate();
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmModal v-model:open="open" title="Assign a motorbike" description="Payments the rider declares are linked to this bike from the start date.">
    <form id="assignment-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <BmSelect v-model="form.values.riderId" label="Rider" placeholder="Choose a rider" :options="riderOptions" :error="form.errors.riderId" required />
      <BmSelect v-model="form.values.motorbikeId" label="Motorbike" placeholder="Choose a motorbike" :options="bikeOptions" :error="form.errors.motorbikeId" required />

      <div v-if="currentBike" class="rounded-card border border-warning/30 bg-warning-bg p-4">
        <p class="flex items-start gap-2 text-small font-semibold text-warning">
          <TriangleAlert :size="16" class="mt-0.5 shrink-0" /> {{ selectedRider?.fullName }} is currently on {{ currentBike.registrationNumber }}.
        </p>
        <BmCheckbox v-model="form.values.replaceExisting" class="mt-3" label="End that assignment and move them to this bike" />
      </div>

      <BmSegmented
        v-model="form.values.type"
        aria-label="Assignment type"
        :options="[
          { value: 'PERMANENT', label: 'Permanent' },
          { value: 'TEMPORARY', label: 'Temporary' },
        ]"
      />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmDateInput v-model="dates.start" label="Starts on" :error="form.errors.startsAt" />
        <BmDateInput v-if="form.values.type === 'TEMPORARY'" v-model="dates.plannedEnd" label="Planned end" :min="dates.start" :error="form.errors.plannedEndAt" required />
      </div>
      <BmTextarea v-model="form.values.notes" label="Note (optional)" :rows="2" :error="form.errors.notes" />
      <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="assignment-form" :loading="form.submitting.value" :disabled="!!currentBike && !form.values.replaceExisting">Assign</BmButton>
    </template>
  </BmModal>
</template>
