<script setup lang="ts">
import { ArrowRightLeft, Motorbike, Plus, TriangleAlert, Unlink } from 'lucide-vue-next';
import type { AssignmentDto, Paginated } from '@bodamanager/shared';

useHead({ title: 'Assignments' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();

type Tab = 'current' | 'history';
const tab = ref<Tab>(route.query.tab === 'history' ? 'history' : 'current');
const page = ref(1);
watch(tab, (t) => {
  page.value = 1;
  void router.replace({ query: { ...route.query, tab: t === 'current' ? undefined : t } });
});

const list = useApiQuery(
  () => api.get<Paginated<AssignmentDto>>('/org/assignments', { active: tab.value === 'current' ? 'true' : 'false', page: page.value, pageSize: 25 }),
  { watch: [tab, page] },
);

// "Assign" modal, optionally opened from a rider (?assign=riderId) or bike (?bike=motorbikeId).
const assignOpen = ref(false);
const preRider = ref<string | undefined>();
const preBike = ref<string | undefined>();
onMounted(() => {
  if (typeof route.query.assign === 'string' || typeof route.query.bike === 'string') {
    preRider.value = typeof route.query.assign === 'string' ? route.query.assign : undefined;
    preBike.value = typeof route.query.bike === 'string' ? route.query.bike : undefined;
    assignOpen.value = true;
    void router.replace({ query: { ...route.query, assign: undefined, bike: undefined } });
  }
});
function openAssign() {
  preRider.value = undefined;
  preBike.value = undefined;
  assignOpen.value = true;
}

// End assignment
const endTarget = ref<AssignmentDto | null>(null);
const endOpen = ref(false);
const ending = ref(false);
function askEnd(a: AssignmentDto) {
  endTarget.value = a;
  endOpen.value = true;
}
async function endAssignment(reason?: string) {
  if (!endTarget.value) return;
  ending.value = true;
  try {
    await api.post(`/org/assignments/${endTarget.value.id}/end`, { reason });
    toast.success('Assignment ended', `${endTarget.value.motorbike.registrationNumber} is free for another rider.`);
    endOpen.value = false;
    useLookups().invalidate();
    void list.refresh();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    ending.value = false;
  }
}
</script>

<template>
  <div>
    <BmPageHeader title="Assignments" description="Which rider is on which bike. Reassigning ends the old assignment in the same step.">
      <template #actions>
        <BmButton v-if="auth.can('assignments.manage')" :icon="Plus" @click="openAssign">Assign bike</BmButton>
      </template>
    </BmPageHeader>

    <BmTabs
      v-model="tab"
      class="mb-4"
      :tabs="[
        { key: 'current', label: 'Current', count: tab === 'current' ? (list.data.value?.meta.total ?? null) : null },
        { key: 'history', label: 'History' },
      ]"
    />

    <BmCard v-if="list.error.value && !list.data.value">
      <BmEmptyState :icon="TriangleAlert" title="We couldn't load assignments" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <BmCard v-else padding="none">
      <BmTable
        :columns="[
          { key: 'rider', label: 'Rider' },
          { key: 'motorbike', label: 'Motorbike' },
          { key: 'type', label: 'Type', hideBelow: 'md' },
          { key: 'startsAt', label: 'Since', hideBelow: 'sm' },
          { key: 'end', label: tab === 'current' ? 'Planned end' : 'Ended', hideBelow: 'lg' },
          { key: 'actions', label: '', align: 'right' },
        ]"
        :rows="list.data.value?.data"
        :loading="list.pending.value"
        :empty-icon="ArrowRightLeft"
        :empty-title="tab === 'current' ? 'No bikes assigned' : 'No past assignments'"
        :empty-description="tab === 'current' ? 'Assign a motorbike to a rider so their payments are linked to it.' : undefined"
      >
        <template #cell-rider="{ row }">
          <NuxtLink :to="`/riders/${row.rider.id}`" class="flex items-center gap-3 hover:underline">
            <BmAvatar :name="row.rider.fullName" :src="row.rider.photoUrl" size="sm" />
            <span class="font-semibold">{{ row.rider.fullName }}</span>
          </NuxtLink>
        </template>
        <template #cell-motorbike="{ row }">
          <NuxtLink :to="`/motorbikes/${row.motorbike.id}`" class="font-semibold text-brand-700 hover:underline dark:text-brand-300">{{ row.motorbike.registrationNumber }}</NuxtLink>
          <p class="text-small text-ink-faint">{{ row.motorbike.make }} {{ row.motorbike.model }}</p>
        </template>
        <template #cell-type="{ row }"><BmBadge :tone="row.type === 'TEMPORARY' ? 'info' : 'neutral'" size="sm">{{ f.label(row.type) }}</BmBadge></template>
        <template #cell-startsAt="{ row }"><BmDate :value="row.startsAt" /></template>
        <template #cell-end="{ row }">
          <template v-if="row.active"><BmDate v-if="row.plannedEndAt" :value="row.plannedEndAt" /><span v-else class="text-ink-faint">—</span></template>
          <template v-else>
            <BmDate :value="row.endsAt" />
            <p v-if="row.endedReason" class="text-small text-ink-faint">{{ row.endedReason }}</p>
          </template>
        </template>
        <template #cell-actions="{ row }">
          <BmButton v-if="row.active && auth.can('assignments.manage')" size="sm" variant="outline" :icon="Unlink" @click="askEnd(row)">End</BmButton>
        </template>

        <template #mobile="{ row }">
          <div class="flex items-start gap-3">
            <BmAvatar :name="row.rider.fullName" :src="row.rider.photoUrl" />
            <div class="min-w-0 flex-1">
              <NuxtLink :to="`/riders/${row.rider.id}`" class="block truncate text-body font-semibold text-ink">{{ row.rider.fullName }}</NuxtLink>
              <NuxtLink :to="`/motorbikes/${row.motorbike.id}`" class="mt-0.5 inline-flex items-center gap-1.5 text-small font-semibold text-brand-700 dark:text-brand-300">
                <Motorbike :size="14" /> {{ row.motorbike.registrationNumber }}
              </NuxtLink>
              <p class="mt-1 text-small text-ink-faint">
                {{ f.label(row.type) }} · {{ f.date(row.startsAt, 'short') }} – {{ row.active ? (row.plannedEndAt ? f.date(row.plannedEndAt, 'short') : 'now') : f.date(row.endsAt, 'short') }}
              </p>
              <p v-if="!row.active && row.endedReason" class="truncate text-small text-ink-faint">{{ row.endedReason }}</p>
            </div>
            <BmButton v-if="row.active && auth.can('assignments.manage')" size="sm" variant="outline" class="shrink-0" @click="askEnd(row)">End</BmButton>
          </div>
        </template>
      </BmTable>
      <BmPagination v-if="list.data.value" :page="page" :page-size="list.data.value.meta.pageSize" :total="list.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>

    <AssignmentModal v-model:open="assignOpen" :rider-id="preRider" :motorbike-id="preBike" @saved="list.refresh" />
    <BmConfirmDialog
      v-model:open="endOpen"
      :title="endTarget ? `Take ${endTarget.motorbike.registrationNumber} from ${endTarget.rider.fullName}?` : 'End assignment?'"
      message="New dues stop being linked to this bike. The rider's balance and history stay."
      confirm-label="End assignment"
      tone="danger"
      require-reason
      reason-label="Reason"
      reason-placeholder="e.g. Bike going for repairs"
      :loading="ending"
      @confirm="endAssignment"
    />
  </div>
</template>
