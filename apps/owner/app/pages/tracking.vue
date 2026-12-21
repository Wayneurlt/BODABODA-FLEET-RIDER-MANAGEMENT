<script setup lang="ts">
import type { TrackingHistory, TrackingLiveItem, TrackingSettingsDto } from '@endeshapay/shared';
import { MapPin, MapPinOff, Route, Settings2 } from 'lucide-vue-next';
import type { MapMarker } from '~/components/tracking/TrackingMap.vue';

useHead({ title: 'Tracking' });

const api = useApi();
const auth = useAuthStore();
const f = useFormat();
const canManage = computed(() => auth.can('org.update'));

const settings = ref<TrackingSettingsDto | null>(null);
const live = ref<TrackingLiveItem[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const view = ref<'live' | 'history'>('live');
const selected = ref<string | null>(null);
const settingsOpen = ref(false);
const mapRef = ref<{ center: () => { lat: number; lng: number } | null } | null>(null);

/** A position older than this is shown grey: the rider's app is probably closed. */
const FRESH_MS = 10 * 60_000;
const isFresh = (at: string) => Date.now() - new Date(at).getTime() < FRESH_MS;

async function loadLive() {
  try {
    live.value = await api.get<TrackingLiveItem[]>('/org/tracking/live');
    error.value = null;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load the map.';
  }
}

async function load() {
  loading.value = true;
  try {
    settings.value = await api.get<TrackingSettingsDto>('/org/tracking/settings');
    if (settings.value.enabled) await loadLive();
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load tracking.';
  } finally {
    loading.value = false;
  }
}

// Live view refreshes every 30 s while the page is on screen.
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  void load();
  timer = setInterval(() => {
    if (view.value === 'live' && settings.value?.enabled && document.visibilityState === 'visible') void loadLive();
  }, 30_000);
});
onBeforeUnmount(() => clearInterval(timer));

const onMap = computed(() => live.value.filter((r) => r.location));
const notSharing = computed(() => live.value.filter((r) => !r.sharing));
const markers = computed<MapMarker[]>(() =>
  onMap.value.map((r) => ({
    id: r.riderId,
    lat: r.location!.lat,
    lng: r.location!.lng,
    label: `${r.riderName}${r.motorbike ? ` · ${r.motorbike.registrationNumber}` : ''}`,
    tone: r.location!.outsideZone ? 'alert' : isFresh(r.location!.recordedAt) ? 'live' : 'stale',
  })),
);
const liveFitKey = computed(() => `${onMap.value.length}`);

// ── History ──
const today = todayInTz(auth.timezone);
const historyRider = ref<string | null>(null);
const historyDate = ref<string | null>(today);
const history = ref<TrackingHistory | null>(null);
const historyLoading = ref(false);
const riderOptions = computed(() => live.value.map((r) => ({ label: `${r.riderName}${r.motorbike ? ` · ${r.motorbike.registrationNumber}` : ''}`, value: r.riderId })));

async function loadHistory() {
  if (!historyRider.value || !historyDate.value) return;
  historyLoading.value = true;
  try {
    history.value = await api.get<TrackingHistory>('/org/tracking/history', { date: historyDate.value, riderId: historyRider.value });
  } catch (e: any) {
    history.value = null;
    error.value = e?.message ?? 'Could not load the route.';
  } finally {
    historyLoading.value = false;
  }
}
watch([historyRider, historyDate], () => void loadHistory());
const route = computed(() => history.value?.points.map(([lat, lng]) => [lat, lng] as [number, number]) ?? []);

function showRoute(riderId: string) {
  historyRider.value = riderId;
  view.value = 'history';
}
watch(view, (v) => {
  if (v === 'history' && !historyRider.value && live.value[0]) historyRider.value = selected.value ?? live.value[0].riderId;
});

function onSaved(s: TrackingSettingsDto) {
  settings.value = s;
  if (s.enabled) void loadLive();
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Tracking" description="Where your riders and bikes are, from the riders’ phones.">
      <template v-if="canManage && settings?.enabled" #actions>
        <BmButton variant="secondary" :icon="Settings2" @click="settingsOpen = true">Settings</BmButton>
      </template>
    </BmPageHeader>

    <BmSkeleton v-if="loading" class="h-[60vh] rounded-card" />

    <!-- Off -->
    <div v-else-if="settings && !settings.enabled" class="bm-card p-2">
      <BmEmptyState
        :icon="MapPin"
        title="Tracking is off"
        :description="canManage
          ? 'Turn it on and your riders will be asked in their app to share their location while they work. You then see their bikes on a map and where they went each day.'
          : 'The owner can turn tracking on in this page.'"
      >
        <template v-if="canManage" #actions>
          <BmButton @click="settingsOpen = true">Turn on tracking</BmButton>
        </template>
      </BmEmptyState>
    </div>

    <template v-else-if="settings">
      <p v-if="error" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ error }}</p>

      <BmSegmented
        v-model="view"
        aria-label="View"
        :options="[{ value: 'live', label: 'Live map', icon: MapPin }, { value: 'history', label: 'Day route', icon: Route }]"
      />

      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <!-- Map -->
        <div class="h-[55vh] min-h-80 overflow-hidden rounded-card border border-line lg:sticky lg:top-20 lg:h-[calc(100dvh-12rem)]">
          <TrackingMap
            ref="mapRef"
            :markers="view === 'live' ? markers : []"
            :route="view === 'history' ? route : []"
            :zone="settings.zone"
            :selected="view === 'live' ? selected : null"
            :fit-key="view === 'live' ? `live-${liveFitKey}` : `h-${historyRider}-${historyDate}-${history?.summary.pointCount ?? 0}`"
            @select="(id) => (selected = id)"
          />
        </div>

        <!-- Side panel -->
        <div class="flex min-w-0 flex-col gap-4">
          <template v-if="view === 'live'">
            <div class="bm-card divide-y divide-line">
              <p class="px-4 py-3 text-small font-bold text-ink-muted">On the map ({{ onMap.length }})</p>
              <p v-if="!onMap.length" class="px-4 py-4 text-body text-ink-muted">
                No positions yet. Riders appear here once they turn on sharing and open their app.
              </p>
              <button
                v-for="r in onMap"
                :key="r.riderId"
                type="button"
                class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-hover"
                :class="selected === r.riderId && 'bg-hover'"
                @click="selected = r.riderId"
              >
                <span
                  class="size-2.5 shrink-0 rounded-full"
                  :class="r.location!.outsideZone ? 'bg-[#c2410c]' : isFresh(r.location!.recordedAt) ? 'bg-[#3f8f2a]' : 'bg-[#8a8f85]'"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-semibold">{{ r.riderName }}</span>
                  <span class="block truncate text-small text-ink-muted">
                    {{ r.motorbike?.registrationNumber ?? 'No bike' }} · {{ f.relative(r.location!.recordedAt) }}
                    <template v-if="r.location!.outsideZone"> · outside area</template>
                  </span>
                </span>
                <BmButton size="sm" variant="ghost" :icon="Route" aria-label="Day route" @click.stop="showRoute(r.riderId)" />
              </button>
            </div>

            <div v-if="notSharing.length" class="bm-card divide-y divide-line">
              <p class="flex items-center gap-2 px-4 py-3 text-small font-bold text-ink-muted"><MapPinOff class="size-4" aria-hidden="true" /> Not sharing ({{ notSharing.length }})</p>
              <p v-for="r in notSharing" :key="r.riderId" class="truncate px-4 py-2.5 text-body">
                {{ r.riderName }} <span class="text-ink-muted">· {{ r.motorbike?.registrationNumber ?? 'No bike' }}</span>
              </p>
            </div>
            <p class="px-1 text-small text-ink-faint">Grey bikes were last seen more than 10 minutes ago: the rider’s app is probably closed. Phones only share while the app is open.</p>
          </template>

          <template v-else>
            <div class="bm-card flex flex-col gap-4 p-4">
              <BmSelect v-model="historyRider" :options="riderOptions" label="Rider" />
              <BmDateInput v-model="historyDate" label="Day" :max="today" />
            </div>
            <div class="bm-card p-4">
              <BmSkeleton v-if="historyLoading" class="h-16" />
              <p v-else-if="!history || !history.summary.pointCount" class="text-body text-ink-muted">No positions for this day.</p>
              <dl v-else class="grid grid-cols-2 gap-4">
                <div>
                  <dt class="text-small text-ink-muted">Distance</dt>
                  <dd class="text-h2 font-bold bm-tabular">{{ history.summary.distanceKm }} km</dd>
                </div>
                <div>
                  <dt class="text-small text-ink-muted">Positions</dt>
                  <dd class="text-h2 font-bold bm-tabular">{{ history.summary.pointCount }}</dd>
                </div>
                <div>
                  <dt class="text-small text-ink-muted">First seen</dt>
                  <dd class="font-semibold">{{ f.time(history.summary.firstAt) }}</dd>
                </div>
                <div>
                  <dt class="text-small text-ink-muted">Last seen</dt>
                  <dd class="font-semibold">{{ f.time(history.summary.lastAt) }}</dd>
                </div>
              </dl>
            </div>
            <p class="px-1 text-small text-ink-faint">Gaps in the route are times the rider’s app was closed.</p>
          </template>
        </div>
      </div>
    </template>

    <TrackingSettingsDrawer
      v-if="settings && canManage"
      v-model:open="settingsOpen"
      :settings="settings"
      :map-center="() => mapRef?.center() ?? null"
      @saved="onSaved"
    />
  </div>
</template>
