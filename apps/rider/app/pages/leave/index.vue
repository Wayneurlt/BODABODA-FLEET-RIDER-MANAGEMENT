<script setup lang="ts">
import { CalendarDays, CalendarPlus, Thermometer } from 'lucide-vue-next';
import type { LeaveRequestDto, Paginated } from '@bodamanager/shared';

useHead({ title: 'Leave · BodaManager Rider' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const online = useOnline();
const { data: dash } = useRiderDashboard();

const items = ref<LeaveRequestDto[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const cancelling = ref<LeaveRequestDto | null>(null);
const cancelBusy = ref(false);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    items.value = (await api.get<Paginated<LeaveRequestDto>>('/me/leave', { pageSize: 50 })).data;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load your leave.';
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
    toast.success('Leave request cancelled.');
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
    <h1 class="text-h1 font-extrabold tracking-tight">Time off</h1>

    <div class="grid grid-cols-2 gap-3">
      <NuxtLink
        :to="canAct ? '/leave/new' : ''"
        class="flex min-h-28 flex-col justify-between rounded-card bg-gradient-to-br from-brand-800 to-brand-500 p-4 text-white shadow-cta"
        :class="canAct ? '' : 'pointer-events-none opacity-50'"
      >
        <CalendarPlus class="size-7" aria-hidden="true" />
        <span class="text-h3 font-bold">Ask for leave</span>
      </NuxtLink>
      <NuxtLink to="/sick-off" class="flex min-h-28 flex-col justify-between rounded-card border border-line bg-surface p-4">
        <Thermometer class="size-7 text-info" aria-hidden="true" />
        <span class="text-h3 font-bold">I'm sick</span>
      </NuxtLink>
    </div>

    <h2 class="mt-2 text-h3 font-bold">My leave requests</h2>
    <template v-if="loading">
      <BmSkeleton class="h-20 rounded-card" />
      <BmSkeleton class="h-20 rounded-card" />
    </template>
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
    </div>
    <BmEmptyState v-else-if="!items.length" :icon="CalendarDays" title="No leave requests" description="When you ask for time off, you can follow it here." />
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
      title="Cancel this leave request?"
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
