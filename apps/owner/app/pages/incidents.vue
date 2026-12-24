<script setup lang="ts">
import { Camera, MapPin, Plus, ShieldAlert, Smartphone, TriangleAlert } from 'lucide-vue-next';
import { INCIDENT_STATUSES, type IncidentDto, type Paginated } from '@endeshapay/shared';
import { updateIncidentSchema } from '@endeshapay/validation';

useHead({ title: 'Incidents' });

const api = useApi();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();
const lookups = useLookups();

const filters = reactive({
  status: typeof route.query.status === 'string' ? route.query.status : '',
  riderId: typeof route.query.riderId === 'string' ? route.query.riderId : '',
  motorbikeId: typeof route.query.motorbikeId === 'string' ? route.query.motorbikeId : '',
});
const page = ref(1);
watch(
  () => ({ ...filters }),
  () => (page.value = 1),
);

const list = useApiQuery(
  () => api.get<Paginated<IncidentDto>>('/org/incidents', { ...filters, page: page.value, pageSize: 20, sort: 'occurredAt:desc' }),
  { watch: [page, () => ({ ...filters })] },
);

const statusOptions = INCIDENT_STATUSES.map((s) => ({ value: s, label: statusMeta('incident', s).label }));

const newOpen = ref(route.query.new === '1');
watch(newOpen, (o) => {
  if (!o && route.query.new) void router.replace({ query: { ...route.query, new: undefined } });
});

// Update modal
const editOpen = ref(false);
const editing = ref<IncidentDto | null>(null);
const form = useForm(updateIncidentSchema, { status: 'OPEN', actionTaken: '', severity: 'MEDIUM' });
function edit(i: IncidentDto) {
  editing.value = i;
  form.reset({ status: i.status, actionTaken: i.actionTaken ?? '', severity: i.severity });
  editOpen.value = true;
}
async function saveEdit() {
  const i = editing.value;
  if (!i) return;
  const res = await form.submit((data) => api.patch<IncidentDto>(`/org/incidents/${i.id}`, data));
  if (res) {
    toast.success('Incident updated', statusMeta('incident', res.status).label);
    editOpen.value = false;
    void list.refresh();
  }
}

onMounted(() => {
  void lookups.loadRiders().catch(() => undefined);
  void lookups.loadMotorbikes().catch(() => undefined);
});
</script>

<template>
  <div>
    <BmPageHeader title="Incidents" description="Accidents, offences, theft and complaints, with what was done about them.">
      <template #actions>
        <BmButton :icon="Plus" @click="newOpen = true">Report incident</BmButton>
      </template>
    </BmPageHeader>

    <BmFilterBar>
      <BmSelect v-model="filters.status" size="sm" class="sm:w-44" :options="[{ label: 'All statuses', value: '' }, ...statusOptions]" aria-label="Status" />
      <BmSelect v-model="filters.riderId" size="sm" class="sm:w-56" :options="[{ label: 'All riders', value: '' }, ...lookups.riderOptions.value]" aria-label="Rider" />
      <BmSelect v-model="filters.motorbikeId" size="sm" class="sm:w-56" :options="[{ label: 'All motorbikes', value: '' }, ...lookups.motorbikeOptions.value]" aria-label="Motorbike" />
    </BmFilterBar>

    <div v-if="list.pending.value && !list.data.value" class="grid gap-3 lg:grid-cols-2">
      <div v-for="i in 4" :key="i" class="bm-skeleton h-36 rounded-card!" />
    </div>
    <BmCard v-else-if="list.error.value && !list.data.value">
      <BmEmptyState :icon="TriangleAlert" title="Couldn't load incidents" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>
    <BmCard v-else-if="!list.data.value?.data.length">
      <BmEmptyState :icon="ShieldAlert" title="No incidents" description="Nothing reported. Keep it that way." />
    </BmCard>
    <ul v-else :class="['grid gap-3 lg:grid-cols-2', list.pending.value ? 'opacity-60' : '']">
      <li v-for="i in list.data.value.data" :key="i.id">
        <button type="button" class="bm-card flex h-full w-full flex-col gap-3 p-4 text-left transition hover:shadow-pop sm:p-5" @click="edit(i)">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-body font-bold text-ink">{{ humanise(i.type) }}</span>
            <BmStatusBadge kind="severity" :status="i.severity" size="sm" />
            <span v-if="i.reportedByRider" class="inline-flex items-center gap-1 rounded-full bg-info-bg px-2 py-0.5 text-small font-semibold text-info"><Smartphone :size="12" />From rider</span>
            <BmStatusBadge kind="incident" :status="i.status" size="sm" class="ml-auto" />
          </div>
          <p class="line-clamp-3 text-body text-ink-muted">{{ i.description }}</p>
          <div class="flex flex-wrap gap-x-4 gap-y-1 text-small text-ink-faint">
            <span>{{ f.dateTime(i.occurredAt) }}</span>
            <span v-if="i.location" class="inline-flex items-center gap-1"><MapPin :size="13" />{{ i.location }}</span>
            <span v-if="i.attachments.length" class="inline-flex items-center gap-1 font-semibold text-ink-muted"><Camera :size="13" />{{ i.attachments.length }} {{ i.attachments.length === 1 ? 'photo' : 'photos' }}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-small">
            <span v-if="i.rider" class="inline-flex items-center gap-1.5 font-semibold text-ink"><BmAvatar :name="i.rider.fullName" size="xs" />{{ i.rider.fullName }}</span>
            <span v-if="i.motorbike" class="rounded-full bg-field px-2.5 py-0.5 font-semibold text-ink">{{ i.motorbike.registrationNumber }}</span>
            <span v-if="i.costAmount" class="ml-auto font-semibold text-ink"><BmMoney :value="i.costAmount" /></span>
          </div>
          <p v-if="i.actionTaken" class="rounded-control bg-canvas px-3 py-2 text-small text-ink-muted"><span class="font-semibold text-ink">Action:</span> {{ i.actionTaken }}</p>
        </button>
      </li>
    </ul>
    <BmPagination
      v-if="(list.data.value?.meta.total ?? 0) > (list.data.value?.meta.pageSize ?? 20)"
      class="mt-4"
      :page="page"
      :page-size="list.data.value!.meta.pageSize"
      :total="list.data.value!.meta.total"
      @update:page="(p) => (page = p)"
    />

    <OpsIncidentDrawer v-model:open="newOpen" @saved="list.refresh" />

    <BmModal v-model:open="editOpen" title="Update incident" :description="editing ? `${humanise(editing.type)} · ${f.dateTime(editing.occurredAt)}` : undefined">
      <form id="incident-edit" class="flex flex-col gap-4" novalidate @submit.prevent="saveEdit">
        <p v-if="editing" class="whitespace-pre-line rounded-control bg-canvas px-4 py-3 text-small text-ink-muted">{{ editing.description }}</p>
        <p v-if="editing?.reportedByRider" class="text-small text-ink-muted">Reported by {{ editing.rider?.fullName ?? 'the rider' }} from the Rider app<template v-if="editing.location"> · {{ editing.location }}</template>.</p>
        <div v-if="editing?.attachments.length">
          <p class="mb-2 text-small font-semibold text-ink">Photos</p>
          <OpsEvidence :attachments="editing.attachments" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <BmSelect v-model="form.values.status" label="Status" :options="statusOptions" :error="form.errors.status" />
          <BmSelect v-model="form.values.severity" label="Severity" :options="severityOptions" :error="form.errors.severity" />
        </div>
        <BmTextarea v-model="form.values.actionTaken" label="Action taken" :rows="3" :error="form.errors.actionTaken" />
        <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="editOpen = false">Cancel</BmButton>
        <BmButton type="submit" form="incident-edit" :loading="form.submitting.value">Save</BmButton>
      </template>
    </BmModal>
  </div>
</template>
