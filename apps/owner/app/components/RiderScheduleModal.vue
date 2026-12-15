<script setup lang="ts">
import type { ScheduleDto } from '@bodamanager/shared';
import { createScheduleSchema } from '@bodamanager/validation';

/** Set or change a rider's remittance target. A new schedule ends the current one the day before it starts. */
const props = defineProps<{ riderId: string; riderName: string; current?: ScheduleDto | null }>();
const emit = defineEmits<{ saved: [schedule: ScheduleDto] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const today = computed(() => todayInTz(auth.timezone));

function initial() {
  const c = props.current;
  return {
    frequency: c?.frequency ?? 'DAILY',
    amount: c?.amount ? String(Number(c.amount)) : '',
    restDays: c ? [...c.restDays] : [0],
    weeklyDueDay: c?.weeklyDueDay ?? 6,
    customIntervalDays: c?.customIntervalDays ?? null,
    dueTime: c?.dueTime ?? '21:00',
    effectiveFrom: today.value,
    notes: '',
  };
}
const form = useForm(createScheduleSchema, initial());
watch(open, (v) => v && form.reset(initial()));

const frequencyOptions = [
  { label: 'Every day', value: 'DAILY' },
  { label: 'Once a week', value: 'WEEKLY' },
  { label: 'Every few days', value: 'CUSTOM' },
];

function toggleRest(d: number) {
  const list: number[] = form.values.restDays ?? [];
  form.values.restDays = list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort();
}

async function save() {
  const values = { ...form.values };
  if (values.frequency !== 'WEEKLY') values.weeklyDueDay = null;
  if (values.frequency !== 'CUSTOM') values.customIntervalDays = null;
  Object.assign(form.values, values);
  const res = await form.submit((data) => api.post<ScheduleDto>(`/org/riders/${props.riderId}/schedules`, data));
  if (res) {
    toast.success('Target saved', `${props.riderName}'s new target starts ${useFormat().date(res.effectiveFrom)}.`);
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmModal v-model:open="open" :title="current ? 'Change target' : 'Set target'" :description="`How much ${riderName} pays you, and how often.`">
    <form id="rider-schedule" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <BmSelect v-model="form.values.frequency" label="How often" :options="frequencyOptions" :error="form.errors.frequency" />
      <BmMoneyInput v-model="form.values.amount" :label="form.values.frequency === 'DAILY' ? 'Amount per day' : 'Amount per period'" :error="form.errors.amount" required />

      <BmSelect v-if="form.values.frequency === 'WEEKLY'" v-model="form.values.weeklyDueDay" label="Due on" :options="weekdayOptions" :error="form.errors.weeklyDueDay" />
      <BmInput
        v-if="form.values.frequency === 'CUSTOM'"
        v-model="(form.values as Record<string, any>).customIntervalDays"
        label="Days per period"
        type="number"
        inputmode="numeric"
        :error="form.errors.customIntervalDays"
      />

      <div v-if="form.values.frequency === 'DAILY'">
        <p class="text-small font-semibold text-ink">Rest days</p>
        <p class="text-small text-ink-faint">Nothing is due on these days.</p>
        <div class="mt-2 grid grid-cols-7 gap-1.5" role="group" aria-label="Rest days">
          <button
            v-for="(d, i) in WEEKDAYS"
            :key="d"
            type="button"
            :aria-pressed="form.values.restDays?.includes(i)"
            :class="[
              'h-11 rounded-full text-small font-semibold ring-1 transition',
              form.values.restDays?.includes(i) ? 'bg-brand-400 text-brand-950 ring-brand-400' : 'bg-surface text-ink-muted ring-line hover:bg-field',
            ]"
            @click="toggleRest(i)"
          >
            {{ d.slice(0, 2) }}
          </button>
        </div>
        <p v-if="form.errors.restDays" class="mt-1.5 text-small font-medium text-danger">{{ form.errors.restDays }}</p>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="form.values.dueTime" label="Due by (time)" type="time" :error="form.errors.dueTime" />
        <BmDateInput v-model="form.values.effectiveFrom" label="Starts on" :error="form.errors.effectiveFrom" />
      </div>
      <BmTextarea v-model="form.values.notes" label="Note (optional)" :rows="2" :error="form.errors.notes" />
      <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="rider-schedule" :loading="form.submitting.value">Save target</BmButton>
    </template>
  </BmModal>
</template>
