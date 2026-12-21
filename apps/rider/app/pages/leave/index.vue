<script setup lang="ts">
import { CalendarDays, CalendarPlus, ChevronRight, MessageCircleQuestion, Thermometer } from 'lucide-vue-next';
import type { LeaveRequestDto, Paginated, SickOffDto } from '@endeshapay/shared';

useHead({ title: 'Days off · EndeshaPay Rider' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const online = useOnline();
const { data: dash } = useRiderDashboard();

const items = ref<LeaveRequestDto[]>([]);
const sick = ref<SickOffDto[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const cancelling = ref<LeaveRequestDto | null>(null);
const cancelBusy = ref(false);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const [leave, sickOffs] = await Promise.all([
      api.get<Paginated<LeaveRequestDto>>('/me/leave', { pageSize: 50 }),
      api.get<Paginated<SickOffDto>>('/me/sick-offs', { pageSize: 10 }),
    ]);
    items.value = leave.data;
    sick.value = sickOffs.data;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load your days off.';
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function confirmCancel() {
  if (!cancelling.value) return;
  cancelBusy.value = true;
  try {
    await api.post(`/me/leave/${cancelling.value.id}/cancel`, {});
    toast.success('Request cancelled.');
    cancelling.value = null;
    load();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not cancel.');
  } finally {
    cancelBusy.value = false;
  }
}

const canAct = computed(() => dash.value?.rider.canAct !== false);
</script>

<template>
  <div class="flex flex-col gap-4">
    <h1 class="text-h1 font-extrabold tracking-tight">Days off</h1>

    <BmButton v-if="canAct" to="/time-off/new" variant="primary" size="lg" block class="!h-14">
      <CalendarPlus class="size-6" aria-hidden="true" /> Ask for a day off
    </BmButton>

    <!-- Sick-offs: short rows; details and answering the boss live on /sick-off -->
    <template v-if="!loading && sick.length">
      <h2 class="mt-2 text-h3 font-bold">Sick days</h2>
      <ul class="flex flex-col gap-2">
        <li v-for="s in sick" :key="s.id">
          <NuxtLink to="/sick-off" class="flex items-center gap-3 rounded-card border bg-surface p-4 hover:bg-hover" :class="s.status === 'CLARIFICATION_REQUESTED' ? 'border-warning' : 'border-line'">
            <MessageCircleQuestion v-if="s.status === 'CLARIFICATION_REQUESTED'" class="size-5 shrink-0 text-warning" aria-hidden="true" />
            <Thermometer v-else class="size-5 shrink-0 text-info" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span class="block font-bold">Sick from {{ fmt.date(s.startDate) }}</span>
              <span class="block text-small text-ink-muted">{{ s.status === 'CLARIFICATION_REQUESTED' ? 'Your boss has a question. Tap to answer.' : `Back by ${fmt.date(s.actualReturnDate ?? s.expectedReturnDate)}` }}</span>
            </span>
            <BmStatusBadge kind="sickoff" :status="s.status" audience="rider" size="sm" />
            <ChevronRight class="size-5 shrink-0 text-ink-faint" aria-hidden="true" />
          </NuxtLink>
        </li>
      </ul>
    </template>

    <h2 class="mt-2 text-h3 font-bold">Planned days off</h2>
    <template v-if="loading">
      <BmSkeleton class="h-20 rounded-card" />
      <BmSkeleton class="h-20 rounded-card" />
    </template>
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
    </div>
    <BmEmptyState v-else-if="!items.length" :icon="CalendarDays" title="No requests yet" description="When you ask for a day off, you can follow it here." />
    <ul v-else class="flex flex-col gap-3">
      <li v-for="l in items" :key="l.id" class="rounded-card border border-line bg-surface p-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="font-bold">{{ l.leaveType.name }}</p>
            <p class="text-body text-ink-muted">
              {{ fmt.date(l.startDate) }}<template v-if="l.endDate !== l.startDate"> to {{ fmt.date(l.endDate) }}</template>
              · {{ l.days }} {{ l.days === 1 ? 'day' : 'days' }}
            </p>
          </div>
          <BmStatusBadge kind="leave" :status="l.status" audience="rider" />
        </div>
        <p class="mt-2 text-body">{{ l.reason }}</p>
        <p v-if="l.status === 'REJECTED' && l.decisionNote" class="mt-2 rounded-control bg-danger-bg px-3 py-2 text-body text-danger">
          Reason: {{ l.decisionNote }}
        </p>
        <p v-else-if="l.status === 'APPROVED' && l.decisionNote" class="mt-2 rounded-control bg-success-bg px-3 py-2 text-body text-success">
          {{ l.decisionNote }}
        </p>
        <BmButton
          v-if="l.status === 'PENDING' && canAct"
          class="mt-3"
          variant="ghost"
          :disabled="!online"
          @click="cancelling = l"
        >
          Cancel request
        </BmButton>
      </li>
    </ul>

    <BmConfirmDialog
      :open="!!cancelling"
      title="Cancel this request?"
      message="Your boss will no longer see it. You can ask again later."
      confirm-label="Yes, cancel it"
      cancel-label="Keep it"
      tone="danger"
      :loading="cancelBusy"
      @update:open="(v) => { if (!v) cancelling = null; }"
      @confirm="confirmCancel"
    />
  </div>
</template>
