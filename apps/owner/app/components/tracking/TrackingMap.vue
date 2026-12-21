<script setup lang="ts">
/**
 * OpenStreetMap via Leaflet, loaded only on this page (the library is not in the main bundle).
 * Markers are drawn as circles, so no marker images are needed. Shows riders (live view), a
 * day's route (history view) and the work area.
 */
import type { CircleMarker, LayerGroup, Map as LeafletMap } from 'leaflet';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  tone: 'live' | 'stale' | 'alert';
}

const props = defineProps<{
  markers?: MapMarker[];
  route?: Array<[number, number]>;
  zone?: { lat: number; lng: number; radiusKm: number } | null;
  /** Change this to re-fit the view to the markers/route (e.g. after choosing another rider or day). */
  fitKey?: string | number;
  selected?: string | null;
}>();
const emit = defineEmits<{ select: [id: string] }>();

const el = ref<HTMLDivElement | null>(null);
let L: typeof import('leaflet') | null = null;
let map: LeafletMap | null = null;
let layer: LayerGroup | null = null;
const markerById = new Map<string, CircleMarker>();
const NAIROBI: [number, number] = [-1.2864, 36.8172];
const TONE = { live: '#3f8f2a', stale: '#8a8f85', alert: '#c2410c' } as const;

function draw(refit: boolean) {
  if (!L || !map || !layer) return;
  layer.clearLayers();
  markerById.clear();
  const bounds: Array<[number, number]> = [];

  if (props.zone) {
    L.circle([props.zone.lat, props.zone.lng], { radius: props.zone.radiusKm * 1000, color: '#3d5c17', weight: 1.5, dashArray: '6 6', fillOpacity: 0.04 }).addTo(layer);
  }
  if (props.route?.length) {
    L.polyline(props.route, { color: '#3d5c17', weight: 4, opacity: 0.85 }).addTo(layer);
    const first = props.route[0]!;
    const last = props.route[props.route.length - 1]!;
    L.circleMarker(first, { radius: 7, color: '#fff', weight: 2, fillColor: '#8a8f85', fillOpacity: 1 }).bindTooltip('Start').addTo(layer);
    L.circleMarker(last, { radius: 8, color: '#fff', weight: 2, fillColor: '#3f8f2a', fillOpacity: 1 }).bindTooltip('Last position').addTo(layer);
    bounds.push(...props.route);
  }
  for (const m of props.markers ?? []) {
    const c = L.circleMarker([m.lat, m.lng], {
      radius: m.id === props.selected ? 11 : 9,
      color: '#fff',
      weight: 2.5,
      fillColor: TONE[m.tone],
      fillOpacity: 1,
    })
      .bindTooltip(m.label, { direction: 'top', offset: [0, -8] })
      .on('click', () => emit('select', m.id))
      .addTo(layer);
    markerById.set(m.id, c);
    bounds.push([m.lat, m.lng]);
  }
  if (refit) {
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    else if (bounds.length === 1) map.setView(bounds[0]!, 15);
    else if (props.zone) map.setView([props.zone.lat, props.zone.lng], 12);
  }
}

onMounted(async () => {
  L = await import('leaflet');
  await import('leaflet/dist/leaflet.css');
  if (!el.value) return;
  map = L.map(el.value, { zoomControl: true, attributionControl: true }).setView(NAIROBI, 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  draw(true);
});
onBeforeUnmount(() => {
  map?.remove();
  map = null;
});

watch(() => [props.markers, props.route, props.zone, props.selected], () => draw(false), { deep: true });
watch(() => props.fitKey, () => draw(true));
watch(
  () => props.selected,
  (id) => {
    const m = id ? markerById.get(id) : null;
    if (m && map) map.setView(m.getLatLng(), Math.max(map.getZoom(), 15));
  },
);

/** The point at the centre of the map, used to place the work area. */
function center(): { lat: number; lng: number } | null {
  const c = map?.getCenter();
  return c ? { lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5 } : null;
}
defineExpose({ center });
</script>

<template>
  <div ref="el" class="isolate z-0 h-full w-full bg-field" role="application" aria-label="Map" />
</template>
