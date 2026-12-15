<script setup lang="ts">
import { ShieldCheck } from 'lucide-vue-next';
import { addDays, type UploadedFile } from '@bodamanager/shared';
import { fieldErrors, reportSickOffSchema } from '@bodamanager/validation';

definePageMeta({ title: 'Report sickness', back: '/sick-off', width: 'form' });
useHead({ title: 'Report sickness · BodaManager Rider' });

const api = useApi();
const toast = useToast();
const online = useOnline();
const { data: dash } = useRiderDashboard();
const today = computed(() => dash.value?.today.date ?? new Date().toISOString().slice(0, 10));

const form = reactive({ startDate: '', expectedReturnDate: '', description: '' });
const files = ref<UploadedFile[]>([]);
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

onMounted(() => {
  form.startDate = today.value;
  form.expectedReturnDate = addDays(today.value, 2);
});

async function submit() {
  formError.value = null;
  const parsed = reportSickOffSchema.safeParse({ ...form, attachmentFileIds: files.value.map((f) => f.id) });
  errors.value = parsed.success ? {} : fieldErrors(parsed.error);
  if (!parsed.success) return;
  submitting.value = true;
  try {
    await api.post('/me/sick-offs', parsed.data);
    toast.success('Sent. Get well soon!');
    await navigateTo('/sick-off');
  } catch (e: any) {
    formError.value =
      e?.code === 'OVERLAPPING_REQUEST' ? 'You already have leave or sick-off on some of these days.' : e?.message ?? 'Could not send.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>
    <div class="grid grid-cols-2 gap-3">
      <BmDateInput v-model="form.startDate" label="Sick since" :error="errors.startDate" />
      <BmDateInput v-model="form.expectedReturnDate" label="Back to work by" :min="form.startDate" :error="errors.expectedReturnDate" />
    </div>
    <BmTextarea
      v-model="form.description"
      label="What happened? (optional)"
      :rows="3"
      placeholder="You only need to share what you are comfortable with."
      :error="errors.description"
    />
    <div>
      <p class="mb-2 text-body font-semibold">Doctor's note or chit (optional)</p>
      <RiderAttachments v-model="files" />
      <p class="mt-2 flex gap-1.5 text-small text-ink-muted">
        <ShieldCheck class="size-4 shrink-0 text-brand-600" aria-hidden="true" />
        Medical documents are private. Only the business owner can open them.
      </p>
    </div>
    <BmButton type="submit" variant="primary" size="lg" block :loading="submitting" :disabled="!online">
      {{ online ? 'Send to boss' : 'Offline. Cannot send' }}
    </BmButton>
  </form>
</template>
