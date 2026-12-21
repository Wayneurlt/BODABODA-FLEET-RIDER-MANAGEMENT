<script setup lang="ts">
import type { TrackingSettingsDto } from '@endeshapay/shared';
import { Crosshair, LocateFixed } from 'lucide-vue-next';

/** Owner-only: turn tracking on, set a work area and the "not moving" alert. */
const props = defineProps<{ settings: TrackingSettingsDto; mapCenter: () => { lat: number; lng: number } | null }>();
const emit = defineEmits<{ saved: [TrackingSettingsDto] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const toast = useToast();
const saving = ref(false);
const error = ref<string | null>(null);

const enabled = ref(false);
const useZone = ref(false);
const zone = reactive({ lat: null as number | null, lng: null as number | null, radiusKm: 10 as number | string });
const idle = ref<string>('off');

watch(open, (o) => {
  if (!o) return;
  const s = props.settings;
  enabled.value = s.enabled;
  useZone.value = !!s.zone;
  zone.lat = s.zone?.lat ?? null;
  zone.lng = s.zone?.lng ?? null;
  zone.radiusKm = s.zone?.radiusKm ?? 10;
  idle.value = s.idleAlertHours ? String(s.idleAlertHours) : 'off';
  error.value = null;
});

function useMapCentre() {
  const c = props.mapCenter();
  if (c) {
    zone.lat = Math.round(c.lat * 1e5) / 1e5;
    zone.lng = Math.round(c.lng * 1e5) / 1e5;
  }
}

const locating = ref(false);
function useMyLocation() {
  if (!navigator.geolocation) {
    error.value = 'This browser cannot read your location. Use the map centre instead.';
    return;
  }
  locating.value = true;
  navigator.geolocation.getCurrentPosition(
    (p) => {
      zone.lat = Math.round(p.coords.latitude * 1e5) / 1e5;
      zone.lng = Math.round(p.coords.longitude * 1e5) / 1e5;
      locating.value = false;
    },
    () => {
      error.value = 'Could not read your location. Allow location access, or use the map centre.';
      locating.value = false;
    },
    { enableHighAccuracy: true, timeout: 15000 },
  );
}

async function save() {
  error.value = null;
  const radius = Number(zone.radiusKm);
  if (useZone.value && (zone.lat === null || zone.lng === null)) {
    error.value = 'Choose the middle of the work area first.';
    return;
  }
  if (useZone.value && !(radius >= 0.5 && radius <= 500)) {
    error.value = 'The area size must be between 0.5 and 500 km.';
    return;
  }
  saving.value = true;
  try {
    const saved = await api.put<TrackingSettingsDto>('/org/tracking/settings', {
      enabled: enabled.value,
      zone: useZone.value ? { lat: zone.lat, lng: zone.lng, radiusKm: radius } : null,
      idleAlertHours: idle.value === 'off' ? null : Number(idle.value),
    });
    emit('saved', saved);
    toast.success('Tracking settings saved');
    open.value = false;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not save the settings.';
  } finally {
    saving.value = false;
  }
}

const idleOptions = [
  { label: 'Off', value: 'off' },
  ...[1, 2, 3, 4, 6].map((h) => ({ label: `${h} hour${h === 1 ? '' : 's'}`, value: String(h) })),
];
</script>

<template>
  <BmDrawer v-model:open="open" title="Tracking settings" description="Only riders who agree share their location, and only while their app is open.">
    <div class="flex flex-col gap-6">
      <p v-if="error" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ error }}</p>

      <BmCheckbox
        v-model="enabled"
        label="Turn on tracking"
        description="Riders are asked in their app whether to share their location while they work. They can turn it off at any time."
      />

      <fieldset :disabled="!enabled" class="flex flex-col gap-4" :class="!enabled && 'opacity-50'">
        <BmCheckbox v-model="useZone" label="Alert me when a rider leaves the work area" description="A circle on the map. You get a notification when a rider goes outside it." />
        <div v-if="useZone" class="flex flex-col gap-3 rounded-card border border-line bg-canvas p-4">
          <p class="text-small text-ink-muted">
            Set the middle of the area: stand there and use your location, or centre the map on it first.
          </p>
          <div class="flex flex-wrap gap-2">
            <BmButton variant="secondary" :icon="LocateFixed" :loading="locating" @click="useMyLocation">Use my location</BmButton>
            <BmButton v-if="mapCenter()" variant="secondary" :icon="Crosshair" @click="useMapCentre">Use the map centre</BmButton>
          </div>
          <p v-if="zone.lat !== null" class="text-small text-ink-muted">Centre: {{ zone.lat }}, {{ zone.lng }}</p>
          <BmInput v-model="zone.radiusKm" type="number" label="Distance from the centre (km)" :min="0.5" :max="500" inputmode="decimal" />
        </div>

        <BmSelect v-model="idle" :options="idleOptions" label="Alert me when a rider has not moved for" hint="Only while their phone is sharing a position." />
      </fieldset>
    </div>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton :loading="saving" @click="save">Save</BmButton>
    </template>
  </BmDrawer>
</template>
