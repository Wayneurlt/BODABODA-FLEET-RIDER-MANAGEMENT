<script setup lang="ts">
import { MessageCircleQuestion, Thermometer } from 'lucide-vue-next';
import type { Paginated, SickOffDto, UploadedFile } from '@bodamanager/shared';
import { fieldErrors, sickOffResponseSchema } from '@bodamanager/validation';

definePageMeta({ title: 'Sick-off', back: '/leave' });
useHead({ title: 'Sick-off · BodaManager Rider' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const online = useOnline();
const { data: dash } = useRiderDashboard();

const items = ref<SickOffDto[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    items.value = (await api.get<Paginated<SickOffDto>>('/me/sick-offs', { pageSize: 50 })).data;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load.';
  } finally {
    loading.value = false;
  }
}
onMounted(load);

// Respond to a clarification request
const responding = ref<SickOffDto | null>(null);
const note = ref('');
const files = ref<UploadedFile[]>([]);
const noteError = ref<string | undefined>();
const busy = ref(false);

function openRespond(s: SickOffDto) {
  responding.value = s;
  note.value = '';
  files.value = [];
  noteError.value = undefined;
}

async function respond() {
  const parsed = sickOffResponseSchema.safeParse({ note: note.value, attachmentFileIds: files.value.map((f) => f.id) });
  if (!parsed.success) {
    noteError.value = fieldErrors(parsed.error).note;
    return;
  }
  busy.value = true;
  try {
    await api.post(`/me/sick-offs/${responding.value!.id}/respond`, parsed.data);
    toast.success('Answer sent to your boss.');
    responding.value = null;
    load();
  } catch (e: any) {
    noteError.value = e?.message ?? 'Could not send.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="rounded-card bg-info-bg p-5">
      <p class="text-h3 font-bold text-info">Feeling unwell?</p>
      <p class="mt-1 text-body text-ink">Tell your boss as early as you can. Your health comes first.</p>
      <BmButton v-if="dash?.rider.canAct !== false" to="/sick-off/new" variant="primary" size="lg" block class="mt-4">
        Report sickness
      </BmButton>
    </div>

    <h2 class="text-h3 font-bold">My sick-offs</h2>
    <template v-if="loading">
      <BmSkeleton class="h-20 rounded-card" />
    </template>
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
    </div>
    <BmEmptyState v-else-if="!items.length" :icon="Thermometer" title="No sick-offs" description="Sick-offs you report will show here." />
    <ul v-else class="flex flex-col gap-3">
      <li v-for="s in items" :key="s.id" class="rounded-card border border-line bg-surface p-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="font-bold">From {{ fmt.date(s.startDate) }}</p>
            <p class="text-body text-ink-muted">
              Back {{ s.actualReturnDate ? `on ${fmt.date(s.actualReturnDate)}` : `by ${fmt.date(s.expectedReturnDate)} (expected)` }}
            </p>
          </div>
          <BmStatusBadge kind="sickoff" :status="s.status" audience="rider" />
        </div>
        <p v-if="s.description" class="mt-2 text-body">{{ s.description }}</p>
        <div v-if="s.status === 'CLARIFICATION_REQUESTED'" class="mt-3 rounded-control bg-warning-bg p-3">
          <p class="flex items-center gap-1.5 font-semibold text-warning">
            <MessageCircleQuestion class="size-4" aria-hidden="true" /> Your boss asks:
          </p>
          <p class="mt-1 text-body">{{ s.clarificationNote }}</p>
          <BmButton class="mt-3" variant="primary" :disabled="!online" @click="openRespond(s)">Answer</BmButton>
        </div>
        <p v-if="s.status === 'REJECTED' && s.decisionNote" class="mt-2 rounded-control bg-danger-bg px-3 py-2 text-body text-danger">
          Reason: {{ s.decisionNote }}
        </p>
        <p v-if="s.attachmentCount" class="mt-2 text-small text-ink-faint">{{ s.attachmentCount }} document(s) attached</p>
      </li>
    </ul>

    <BmModal :open="!!responding" title="Answer your boss" @update:open="(v) => { if (!v) responding = null; }">
      <p v-if="responding?.clarificationNote" class="rounded-control bg-field px-3 py-2 text-body">{{ responding.clarificationNote }}</p>
      <BmTextarea v-model="note" class="mt-4" label="Your answer" :rows="3" :error="noteError" />
      <div class="mt-4"><RiderAttachments v-model="files" /></div>
      <template #footer>
        <BmButton variant="secondary" @click="responding = null">Cancel</BmButton>
        <BmButton variant="primary" :loading="busy" @click="respond">Send</BmButton>
      </template>
    </BmModal>
  </div>
</template>
