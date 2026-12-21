<script setup lang="ts">
import { Check } from 'lucide-vue-next';
import { addDays, diffDays, type LeaveTypeDto, type UploadedFile } from '@endeshapay/shared';
import { applyLeaveSchema, fieldErrors } from '@endeshapay/validation';

definePageMeta({ title: 'Planned day off', back: '/time-off/new', width: 'form' });
useHead({ title: 'Planned day off · EndeshaPay Rider' });

const api = useApi();
const toast = useToast();
const online = useOnline();
const { data: dash } = useRiderDashboard();

const types = ref<LeaveTypeDto[]>([]);
const loading = ref(true);
const today = computed(() => dash.value?.today.date ?? new Date().toISOString().slice(0, 10));

const form = reactive({ leaveTypeId: '', startDate: '', endDate: '', reason: '' });
const files = ref<UploadedFile[]>([]);
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

onMounted(async () => {
  try {
    const r = await api.get<LeaveTypeDto[] | { data: LeaveTypeDto[] }>('/me/leave-types');
    types.value = (Array.isArray(r) ? r : r.data).filter((t) => t.isActive);
  } catch (e: any) {
    formError.value = e?.message ?? 'Could not load leave types.';
  } finally {
    loading.value = false;
  }
  form.startDate = addDays(today.value, 1);
  form.endDate = form.startDate;
});

watch(() => form.startDate, (s) => {
  if (s && (!form.endDate || form.endDate < s)) form.endDate = s;
});

const selected = computed(() => types.value.find((t) => t.id === form.leaveTypeId));
const days = computed(() => (form.startDate && form.endDate && form.endDate >= form.startDate ? diffDays(form.startDate, form.endDate) + 1 : 0));

async function submit() {
  formError.value = null;
  const parsed = applyLeaveSchema.safeParse({ ...form, attachmentFileIds: files.value.map((f) => f.id) });
  const errs = parsed.success ? {} : fieldErrors(parsed.error);
  if (selected.value?.requiresDocument && !files.value.length) errs.attachmentFileIds = 'This type of leave needs a supporting document';
  errors.value = errs;
  if (!parsed.success || Object.keys(errs).length) return;
  submitting.value = true;
  try {
    await api.post('/me/leave', parsed.data);
    toast.success('Request sent to your boss.');
    await navigateTo('/leave');
  } catch (e: any) {
    formError.value =
      e?.code === 'OVERLAPPING_REQUEST' ? 'You already have leave or sick-off on some of these days.' : e?.message ?? 'Could not send your request.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>

    <fieldset class="flex min-w-0 flex-col gap-3">
      <legend class="mb-2 text-h3 font-bold">What kind of leave?</legend>
      <template v-if="loading">
        <BmSkeleton class="h-16 rounded-card" />
        <BmSkeleton class="h-16 rounded-card" />
      </template>
      <div v-else role="radiogroup" aria-label="Leave type" class="grid grid-cols-2 gap-3">
        <button
          v-for="t in types"
          :key="t.id"
          type="button"
          role="radio"
          :aria-checked="form.leaveTypeId === t.id"
          class="relative flex min-h-20 flex-col justify-center rounded-card border-2 p-3 text-left transition-colors"
          :class="form.leaveTypeId === t.id ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface hover:border-brand-300'"
          @click="form.leaveTypeId = t.id"
        >
          <span class="pr-6 font-bold leading-tight">{{ t.name }}</span>
          <span v-if="!t.waivesRemittance" class="mt-1 text-small text-ink-muted">Target still applies</span>
          <Check v-if="form.leaveTypeId === t.id" class="absolute right-3 top-3 size-5 text-brand-600" aria-hidden="true" />
        </button>
      </div>
      <p v-if="errors.leaveTypeId" role="alert" class="text-body text-danger">Choose a type of leave</p>
    </fieldset>

    <div class="grid grid-cols-2 gap-3">
      <BmDateInput v-model="form.startDate" label="From" :min="today" :error="errors.startDate" />
      <BmDateInput v-model="form.endDate" label="To" :min="form.startDate || today" :error="errors.endDate" />
    </div>
    <p v-if="days" class="-mt-2 text-body text-ink-muted">{{ days }} {{ days === 1 ? 'day' : 'days' }} off</p>

    <BmTextarea v-model="form.reason" label="Why do you need leave?" :rows="3" :error="errors.reason" />

    <div>
      <p class="mb-2 text-body font-semibold">Supporting document {{ selected?.requiresDocument ? '(required)' : '(optional)' }}</p>
      <RiderAttachments v-model="files" />
      <p v-if="errors.attachmentFileIds" role="alert" class="mt-1 text-body text-danger">{{ errors.attachmentFileIds }}</p>
    </div>

    <BmButton type="submit" variant="primary" size="lg" block :loading="submitting" :disabled="!online">
      {{ online ? 'Send request' : 'Offline. Cannot send' }}
    </BmButton>
  </form>
</template>
