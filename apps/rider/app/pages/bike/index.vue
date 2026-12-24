<script setup lang="ts">
import { Bike, Camera, ChevronDown, ClipboardList, FileText, Siren, Wrench } from 'lucide-vue-next';
import type { AttachmentDto, IncidentDto, MaintenanceRecordDto, Paginated } from '@endeshapay/shared';

useHead({ title: 'My bike · EndeshaPay Rider' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const words = useBikeReports();
const { data: dash } = useRiderDashboard();

interface Row {
  id: string;
  kind: 'incident' | 'maintenance';
  at: string; // sort key
  title: string;
  sub: string;
  status: { label: string; tone: 'success' | 'danger' | 'warning' | 'info' | 'neutral' };
  body: string | null;
  extra: string[];
  attachments: AttachmentDto[];
}

const rows = ref<Row[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const open = ref<string | null>(null);
const urls = ref<Record<string, string>>({});

const incidentsOn = computed(() => dash.value?.features?.incidents !== false);
const maintenanceOn = computed(() => dash.value?.features?.maintenance !== false);
const canAct = computed(() => dash.value?.rider.canAct !== false);

function fromIncident(i: IncidentDto): Row {
  return {
    id: i.id,
    kind: 'incident',
    at: i.occurredAt,
    title: words.incidentLabel(i.type),
    sub: `${fmt.date(i.occurredAt.slice(0, 10))}${i.location ? ` · ${i.location}` : ''}`,
    status: words.incidentStatus[i.status],
    body: i.description,
    extra: [i.actionTaken ? `Boss: ${i.actionTaken}` : '', i.costAmount ? `Cost: ${fmt.money(i.costAmount)}` : ''].filter(Boolean),
    attachments: i.attachments,
  };
}
function fromRecord(r: MaintenanceRecordDto): Row {
  const paid = Number(r.totalCost) > 0;
  return {
    id: r.id,
    kind: 'maintenance',
    at: `${r.serviceDate}T12:00:00`,
    title: r.title,
    sub: `${words.maintenanceLabel(r.type)} · ${fmt.date(r.serviceDate)}${r.odometerKm ? ` · ${r.odometerKm.toLocaleString()} km` : ''}`,
    status: words.maintenanceStatus[r.status],
    body: r.description,
    extra: [r.garage ? `Garage: ${r.garage}` : '', paid ? `You paid ${fmt.money(r.totalCost)}${r.expenseId ? '. Boss has noted it.' : ''}` : ''].filter(Boolean),
    attachments: r.attachments,
  };
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const [inc, rec] = await Promise.all([
      api.get<Paginated<IncidentDto>>('/me/incidents', { pageSize: 30 }),
      api.get<Paginated<MaintenanceRecordDto>>('/me/maintenance', { pageSize: 30 }),
    ]);
    rows.value = [...inc.data.map(fromIncident), ...rec.data.map(fromRecord)].sort((a, b) => b.at.localeCompare(a.at));
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load your reports.';
  } finally {
    loading.value = false;
  }
}
onMounted(load);

/** Photos load only when a report is opened: signed links are short-lived and cost data. */
async function toggle(r: Row) {
  open.value = open.value === r.id ? null : r.id;
  if (open.value !== r.id) return;
  await Promise.all(
    r.attachments
      .filter((a) => !urls.value[a.fileId])
      .map(async (a) => {
        try {
          urls.value[a.fileId] = (await api.get<{ url: string }>(`/me/files/${a.fileId}/url`)).url;
        } catch {
          /* shown as a file tile */
        }
      }),
  );
}
function openFile(a: AttachmentDto) {
  const url = urls.value[a.fileId];
  if (url) window.open(url, '_blank', 'noopener');
  else toast.error('Could not open the photo.');
}

const toneClass = {
  success: 'bg-success-bg text-success',
  danger: 'bg-danger-bg text-danger',
  warning: 'bg-warning-bg text-warning',
  info: 'bg-info-bg text-info',
  neutral: 'bg-neutral-bg text-neutral',
};
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <h1 class="text-h1 font-extrabold tracking-tight">My bike</h1>
      <p class="mt-0.5 flex items-center gap-1.5 text-body text-ink-muted">
        <Bike class="size-4" aria-hidden="true" />
        {{ dash?.motorbike ? `${dash.motorbike.registrationNumber} · ${dash.motorbike.make} ${dash.motorbike.model}` : 'No bike given to you yet' }}
      </p>
    </div>

    <div v-if="canAct && (incidentsOn || maintenanceOn)" class="flex flex-col gap-3">
      <NuxtLink v-if="incidentsOn" to="/bike/incident" class="flex min-h-24 items-center gap-4 rounded-card border-2 border-danger/30 bg-surface p-4 hover:border-danger/60">
        <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-danger-bg text-danger">
          <Siren class="size-7" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-h3 font-bold">Report a problem</span>
          <span class="block text-body text-ink-muted">Accident, damage, theft or police. Add photos.</span>
        </span>
      </NuxtLink>
      <NuxtLink v-if="maintenanceOn && dash?.motorbike" to="/bike/maintenance" class="flex min-h-24 items-center gap-4 rounded-card border-2 border-line bg-surface p-4 hover:border-brand-300">
        <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
          <Wrench class="size-7" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-h3 font-bold">Repair or service</span>
          <span class="block text-body text-ink-muted">Log work done, or tell boss what the bike needs.</span>
        </span>
      </NuxtLink>
    </div>

    <h2 class="mt-2 text-h3 font-bold">My reports</h2>
    <template v-if="loading">
      <BmSkeleton class="h-20 rounded-card" />
      <BmSkeleton class="h-20 rounded-card" />
    </template>
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
    </div>
    <BmEmptyState v-else-if="!rows.length" :icon="ClipboardList" title="Nothing reported yet" description="Problems and repairs you send to your boss show here." />
    <ul v-else class="flex flex-col gap-2">
      <li v-for="r in rows" :key="r.id" class="overflow-hidden rounded-card border border-line bg-surface">
        <button type="button" class="flex w-full items-center gap-3 p-4 text-left hover:bg-hover" :aria-expanded="open === r.id" @click="toggle(r)">
          <Siren v-if="r.kind === 'incident'" class="size-5 shrink-0 text-danger" aria-hidden="true" />
          <Wrench v-else class="size-5 shrink-0 text-brand-600" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-bold">{{ r.title }}</span>
            <span class="block truncate text-small text-ink-muted">{{ r.sub }}</span>
          </span>
          <span v-if="r.attachments.length" class="flex shrink-0 items-center gap-0.5 text-small text-ink-muted" :aria-label="`${r.attachments.length} photos`">
            <Camera class="size-4" aria-hidden="true" />{{ r.attachments.length }}
          </span>
          <span class="shrink-0 rounded-full px-2 py-0.5 text-small font-bold" :class="toneClass[r.status.tone]">{{ r.status.label }}</span>
          <ChevronDown class="size-5 shrink-0 text-ink-faint transition-transform" :class="open === r.id && 'rotate-180'" aria-hidden="true" />
        </button>
        <div v-if="open === r.id" class="flex flex-col gap-3 border-t border-line px-4 pb-4 pt-3">
          <p v-if="r.body" class="whitespace-pre-line text-body">{{ r.body }}</p>
          <p v-for="x in r.extra" :key="x" class="text-body text-ink-muted">{{ x }}</p>
          <ul v-if="r.attachments.length" class="grid grid-cols-3 gap-2">
            <li v-for="a in r.attachments" :key="a.id">
              <button type="button" class="block aspect-square w-full overflow-hidden rounded-control border border-line bg-field" :aria-label="`Open ${a.fileName}`" @click="openFile(a)">
                <img v-if="urls[a.fileId] && a.mimeType.startsWith('image/')" :src="urls[a.fileId]" :alt="a.fileName" class="size-full object-cover" loading="lazy" />
                <span v-else class="flex size-full flex-col items-center justify-center gap-1 p-1 text-center text-small text-ink-muted">
                  <FileText class="size-6" aria-hidden="true" /><span class="line-clamp-2 break-all">{{ a.fileName }}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
      </li>
    </ul>
  </div>
</template>
