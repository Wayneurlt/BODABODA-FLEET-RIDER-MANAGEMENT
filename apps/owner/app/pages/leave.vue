<script setup lang="ts">
import { CalendarClock, Check, CheckCheck, HeartPulse, MessageCircleQuestion, Paperclip, TriangleAlert, Undo2, X } from 'lucide-vue-next';
import { LEAVE_STATUSES, SICK_OFF_STATUSES, type AttachmentDto, type FileUrl, type LeaveRequestDto, type Paginated, type SickOffDto } from '@endeshapay/shared';

useHead({ title: 'Days off' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();
const { refresh: refreshCounts } = usePendingCounts();

type Tab = 'leave' | 'sickoff';
const tab = ref<Tab>(route.query.tab === 'sickoff' ? 'sickoff' : 'leave');
const status = ref<string>('PENDING');
const page = ref(1);

watch(tab, (t) => {
  status.value = 'PENDING';
  page.value = 1;
  void router.replace({ query: { ...route.query, tab: t === 'sickoff' ? 'sickoff' : undefined } });
});
watch(status, () => (page.value = 1));

const leave = useApiQuery(() => api.get<Paginated<LeaveRequestDto>>('/org/leave', { status: status.value || undefined, page: page.value, pageSize: 20 }), {
  watch: [status, page],
  immediate: tab.value === 'leave',
});
const sick = useApiQuery(() => api.get<Paginated<SickOffDto>>('/org/sick-offs', { status: status.value || undefined, page: page.value, pageSize: 20 }), {
  watch: [status, page],
  immediate: tab.value === 'sickoff',
});
watch(tab, (t) => void (t === 'leave' ? leave.refresh() : sick.refresh()));

const current = computed(() => (tab.value === 'leave' ? leave : sick));
const tabs = computed(() => [
  { key: 'leave', label: 'Leave' },
  { key: 'sickoff', label: 'Sick-off' },
]);
const statusOptions = computed(() => [
  { label: 'All statuses', value: '' },
  ...(tab.value === 'leave' ? LEAVE_STATUSES : SICK_OFF_STATUSES).map((s) => ({ value: s, label: statusMeta(tab.value === 'leave' ? 'leave' : 'sickoff', s).label })),
]);

const canDecide = computed(() => auth.can('leave.decide'));
const busyId = ref<string | null>(null);

function afterChange() {
  void current.value.refresh();
  void refreshCounts();
}

async function approve(kind: 'leave' | 'sick-offs', id: string, name: string) {
  busyId.value = id;
  try {
    await api.post(`/org/${kind}/${id}/approve`, {});
    toast.success(kind === 'leave' ? 'Leave approved' : 'Sick-off approved', `${name} has been notified.`);
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

// Reject (both kinds)
const rejectOpen = ref(false);
const rejectTarget = ref<{ kind: 'leave' | 'sick-offs'; id: string; name: string } | null>(null);
function askReject(kind: 'leave' | 'sick-offs', id: string, name: string) {
  rejectTarget.value = { kind, id, name };
  rejectOpen.value = true;
}
async function reject(reason?: string) {
  const t = rejectTarget.value;
  if (!t) return;
  busyId.value = t.id;
  try {
    await api.post(`/org/${t.kind}/${t.id}/reject`, { reason });
    toast.info('Request rejected', `${t.name} can see your reason.`);
    rejectOpen.value = false;
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

// Clarification (sick-off)
const clarifyOpen = ref(false);
const clarifyTarget = ref<SickOffDto | null>(null);
async function clarify(note?: string) {
  const s = clarifyTarget.value;
  if (!s) return;
  busyId.value = s.id;
  try {
    await api.post(`/org/sick-offs/${s.id}/request-clarification`, { note });
    toast.info('Question sent', `${s.rider.fullName} will answer in the rider app.`);
    clarifyOpen.value = false;
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

// Record return (sick-off)
const returnOpen = ref(false);
const returnTarget = ref<SickOffDto | null>(null);
const returnDate = ref('');
const returnError = ref('');
function askReturn(s: SickOffDto) {
  returnTarget.value = s;
  const t = todayInTz(auth.timezone);
  returnDate.value = s.expectedReturnDate <= t ? s.expectedReturnDate : t;
  returnError.value = '';
  returnOpen.value = true;
}
async function recordReturn() {
  const s = returnTarget.value;
  if (!s) return;
  if (!returnDate.value || returnDate.value < s.startDate) {
    returnError.value = 'Return date must be on or after the start date';
    return;
  }
  busyId.value = s.id;
  try {
    await api.post(`/org/sick-offs/${s.id}/record-return`, { actualReturnDate: returnDate.value });
    toast.success('Return recorded', `${s.rider.fullName} is back at work.`);
    returnOpen.value = false;
    afterChange();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busyId.value = null;
  }
}

async function openAttachment(a: AttachmentDto) {
  try {
    const res = await api.get<FileUrl>(`/org/files/${a.fileId}/url`);
    window.open(res.url, '_blank', 'noopener');
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

const days = (from: string, to: string) => Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000) + 1;
</script>

<template>
  <div>
    <BmPageHeader title="Days off" description="Leave and sick days. Say yes and the day is marked on the register; it can also cancel that day's amount." />

    <BmTabs v-model="tab" :tabs="tabs" class="mb-5" />

    <BmFilterBar>
      <BmSelect v-model="status" size="sm" class="sm:w-56" :options="statusOptions" aria-label="Status" />
    </BmFilterBar>

    <!-- States -->
    <div v-if="current.pending.value && !current.data.value" class="grid gap-3 lg:grid-cols-2">
      <div v-for="i in 4" :key="i" class="bm-skeleton h-40 rounded-card!" />
    </div>
    <BmCard v-else-if="current.error.value && !current.data.value">
      <BmEmptyState :icon="TriangleAlert" title="Couldn't load requests" :description="current.error.value.message">
        <template #actions><BmButton variant="secondary" @click="current.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>
    <BmCard v-else-if="!current.data.value?.data.length">
      <BmEmptyState
        :icon="status === 'PENDING' ? CheckCheck : tab === 'leave' ? CalendarClock : HeartPulse"
        :title="status === 'PENDING' ? 'Nothing waiting for you' : 'No requests here'"
        :description="tab === 'leave' ? 'Riders apply for leave from the rider app. New requests appear here.' : 'Riders report sick-off from the rider app. New reports appear here.'"
      />
    </BmCard>

    <!-- Leave -->
    <ul v-else-if="tab === 'leave'" :class="['grid gap-3 lg:grid-cols-2 [&>*]:min-w-0', current.pending.value ? 'opacity-60' : '']">
      <li v-for="l in leave.data.value?.data" :key="l.id" class="bm-card flex flex-col gap-4 p-4 sm:p-5">
        <div class="flex flex-wrap items-start gap-3">
          <BmAvatar :name="l.rider.fullName" :src="l.rider.photoUrl" />
          <div class="min-w-0 flex-1">
            <NuxtLink :to="`/riders/${l.rider.id}`" class="-my-2 block truncate py-2 text-body font-bold text-ink hover:underline">{{ l.rider.fullName }}</NuxtLink>
            <p class="text-small text-ink-muted">{{ l.leaveType.name }} · {{ l.days }} day{{ l.days === 1 ? '' : 's' }}</p>
          </div>
          <BmStatusBadge kind="leave" :status="l.status" size="sm" />
        </div>
        <div class="rounded-control bg-canvas px-4 py-3">
          <p class="bm-tabular text-body font-semibold text-ink">{{ f.date(l.startDate, 'short') }} – {{ f.date(l.endDate) }}</p>
          <p class="mt-1 text-small text-ink-muted">“{{ l.reason }}”</p>
        </div>
        <div v-if="l.attachments.length" class="flex flex-wrap gap-2">
          <button v-for="a in l.attachments" :key="a.id" type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-field px-4 text-small font-semibold text-ink hover:bg-line/70 sm:min-h-9" @click="openAttachment(a)">
            <Paperclip :size="14" /> <span class="max-w-40 truncate">{{ a.fileName }}</span>
          </button>
        </div>
        <p v-if="l.decidedAt" class="text-small text-ink-faint">
          {{ statusMeta('leave', l.status).label }} by {{ l.decidedByName ?? 'someone' }} · <BmDate :value="l.decidedAt" format="relative" />
          <template v-if="l.decisionNote"> · “{{ l.decisionNote }}”</template>
        </p>
        <p v-else class="text-small text-ink-faint">Applied <BmDate :value="l.createdAt" format="relative" /></p>
        <div v-if="l.status === 'PENDING' && canDecide" class="grid grid-cols-2 gap-2 border-t border-line pt-4">
          <BmButton variant="secondary" :icon="X" :disabled="busyId === l.id" @click="askReject('leave', l.id, l.rider.fullName)">No</BmButton>
          <BmButton :icon="Check" :loading="busyId === l.id" @click="approve('leave', l.id, l.rider.fullName)">Yes</BmButton>
        </div>
      </li>
    </ul>

    <!-- Sick-off -->
    <ul v-else :class="['grid gap-3 lg:grid-cols-2 [&>*]:min-w-0', current.pending.value ? 'opacity-60' : '']">
      <li v-for="s in sick.data.value?.data" :key="s.id" class="bm-card flex flex-col gap-4 p-4 sm:p-5">
        <div class="flex flex-wrap items-start gap-3">
          <BmAvatar :name="s.rider.fullName" :src="s.rider.photoUrl" />
          <div class="min-w-0 flex-1">
            <NuxtLink :to="`/riders/${s.rider.id}`" class="-my-2 block truncate py-2 text-body font-bold text-ink hover:underline">{{ s.rider.fullName }}</NuxtLink>
            <p class="text-small text-ink-muted">Sick-off · {{ days(s.startDate, s.actualReturnDate ?? s.expectedReturnDate) }} days</p>
          </div>
          <BmStatusBadge kind="sickoff" :status="s.status" size="sm" />
        </div>
        <div class="rounded-control bg-canvas px-4 py-3">
          <p class="bm-tabular text-body font-semibold text-ink">
            From {{ f.date(s.startDate, 'short') }} · {{ s.actualReturnDate ? 'returned' : 'back' }} {{ f.date(s.actualReturnDate ?? s.expectedReturnDate) }}
          </p>
          <p v-if="s.description" class="mt-1 text-small text-ink-muted">“{{ s.description }}”</p>
        </div>
        <p v-if="s.clarificationNote" class="flex items-start gap-2 rounded-control bg-info-bg px-4 py-3 text-small text-info">
          <MessageCircleQuestion :size="16" class="mt-0.5 shrink-0" /> <span>{{ s.clarificationNote }}</span>
        </p>
        <div v-if="s.attachments.length" class="flex flex-wrap gap-2">
          <button v-for="a in s.attachments" :key="a.id" type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-field px-4 text-small font-semibold text-ink hover:bg-line/70 sm:min-h-9" @click="openAttachment(a)">
            <Paperclip :size="14" /> <span class="max-w-40 truncate">{{ a.fileName }}</span>
          </button>
        </div>
        <p v-else-if="s.attachmentCount" class="text-small text-ink-faint"><Paperclip :size="13" class="inline" /> {{ s.attachmentCount }} medical file{{ s.attachmentCount === 1 ? '' : 's' }} (owner only)</p>
        <p v-if="s.decidedAt" class="text-small text-ink-faint">
          {{ statusMeta('sickoff', s.status).label }} by {{ s.decidedByName ?? 'someone' }} · <BmDate :value="s.decidedAt" format="relative" />
          <template v-if="s.decisionNote"> · “{{ s.decisionNote }}”</template>
        </p>
        <p v-else class="text-small text-ink-faint">Reported <BmDate :value="s.createdAt" format="relative" /></p>

        <div v-if="canDecide && (s.status === 'PENDING' || s.status === 'CLARIFICATION_REQUESTED')" class="grid grid-cols-2 gap-2 border-t border-line pt-4">
          <BmButton variant="secondary" :icon="X" :disabled="busyId === s.id" @click="askReject('sick-offs', s.id, s.rider.fullName)">No</BmButton>
          <BmButton :icon="Check" :loading="busyId === s.id" @click="approve('sick-offs', s.id, s.rider.fullName)">Yes</BmButton>
          <BmButton v-if="s.status === 'PENDING'" variant="ghost" class="col-span-2" :icon="MessageCircleQuestion" :disabled="busyId === s.id" @click="clarifyTarget = s; clarifyOpen = true">Ask a question</BmButton>
        </div>
        <div v-else-if="canDecide && s.status === 'APPROVED' && !s.actualReturnDate" class="border-t border-line pt-4">
          <BmButton variant="secondary" block :icon="Undo2" :disabled="busyId === s.id" @click="askReturn(s)">Record return to work</BmButton>
        </div>
      </li>
    </ul>

    <BmPagination
      v-if="(current.data.value?.meta.total ?? 0) > (current.data.value?.meta.pageSize ?? 20)"
      class="mt-4"
      :page="page"
      :page-size="current.data.value!.meta.pageSize"
      :total="current.data.value!.meta.total"
      @update:page="(p) => (page = p)"
    />

    <BmConfirmDialog
      v-model:open="rejectOpen"
      :title="rejectTarget?.kind === 'leave' ? 'Reject leave request?' : 'Reject sick-off?'"
      :message="rejectTarget ? `${rejectTarget.name} will see your reason in the rider app.` : undefined"
      confirm-label="Reject"
      tone="danger"
      require-reason
      reason-placeholder="e.g. Too many riders off this week"
      :loading="!!busyId"
      @confirm="reject"
    />
    <BmConfirmDialog
      v-model:open="clarifyOpen"
      title="Ask a question"
      :message="clarifyTarget ? `${clarifyTarget.rider.fullName} will answer in the rider app, then the request comes back to you.` : undefined"
      confirm-label="Send question"
      require-reason
      reason-label="Question"
      reason-placeholder="e.g. Please upload the clinic note"
      :loading="!!busyId"
      @confirm="clarify"
    />
    <BmModal v-model:open="returnOpen" title="Record return to work" :description="returnTarget ? `When did ${returnTarget.rider.fullName} come back?` : undefined" size="sm">
      <BmDateInput v-model="returnDate" label="Back at work on" :min="returnTarget?.startDate" :max="todayInTz(auth.timezone)" :error="returnError" required />
      <template #footer>
        <BmButton variant="secondary" @click="returnOpen = false">Cancel</BmButton>
        <BmButton :loading="!!busyId" @click="recordReturn">Record return</BmButton>
      </template>
    </BmModal>
  </div>
</template>
