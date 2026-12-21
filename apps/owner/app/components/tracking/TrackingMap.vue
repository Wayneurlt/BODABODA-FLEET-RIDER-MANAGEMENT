<script setup lang="ts">
/**
 * OpenStreetMap via Leaflet, loaded only on this page (the library is not in the main bundle).
 * Riders are map pins with a motorbike, drawn as inline SVG (no image files), coloured by state:
 * green live, grey not seen lately, orange alert. Shows riders (live view), a day's route
 * (history view) and the work area.
 *
 * Rider pins are updated in place on each refresh (moved, recoloured, relabelled) rather than
 * rebuilt, so the map doesn't flicker and an open label stays open. Names are set as text,
 * never as HTML.
 */
import type { DivIcon, LayerGroup, Map as LeafletMap, Marker } from 'leaflet';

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
let layer: LayerGroup | null = null; // work area and route: redrawn each time
let bikeLayer: LayerGroup | null = null; // rider pins: updated in place
const markerById = new Map<string, { marker: Marker; key: string; label: string }>();
const NAIROBI: [number, number] = [-1.2864, 36.8172];
const TONE = { live: '#3f8f2a', stale: '#8a8f85', alert: '#c2410c' } as const;
const TONE_LABEL = { live: 'sharing now', stale: 'not seen lately', alert: 'needs attention' } as const;

// A side-on motorbike (wheels, fork, handlebar, tank and seat, engine), white on the pin colour.
const BIKE_SVG =
  '<svg class="bm-bike__glyph" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="5.2" cy="16.6" r="3.1"/><circle cx="18.8" cy="16.6" r="3.1"/>' +
  '<path d="M18.8 16.6 15.9 8.4"/><path d="M14.6 7.9h2.9"/><path d="M5.2 16.6 9.6 13.6"/>' +
  '<path d="M6.6 10.9h4.6l1.5-1.8h3.6l-1.3 3.9H9.3Z" fill="#fff" stroke-width="1.4"/>' +
  '<path d="M9.8 13.9h4.4l-1 2.7h-2.6Z" fill="#fff" stroke-width="1.2"/></svg>';
const pinSvg = (fill: string) =>
  '<svg class="bm-bike__pin" viewBox="0 0 40 50" aria-hidden="true"><path d="M20 48.5c-1.2-3.4-4-6.2-7.6-8.6C6.3 36 2 30.6 2 22.5a18 18 0 0 1 36 0c0 8.1-4.3 13.5-10.4 17.4-3.6 2.4-6.4 5.2-7.6 8.6Z" fill="' +
  fill +
  '" stroke="#fff" stroke-width="2.5"/></svg>';

function bikeIcon(tone: MapMarker['tone'], selected: boolean): DivIcon {
  return L!.divIcon({
    className: 'bm-bike-marker', // replaces Leaflet's white square
    html: '<div class="bm-bike bm-bike--' + tone + (selected ? ' is-selected' : '') + '">' + pinSvg(TONE[tone]) + BIKE_SVG + '</div>',
    iconSize: [40, 50],
    iconAnchor: [20, 49], // the tip of the pin sits on the rider's position
    tooltipAnchor: [0, -46],
  });
}

/** Tooltip content as a text node, so a name can never inject HTML. */
function textLabel(label: string): HTMLElement {
  const span = document.createElement('span');
  span.textContent = label;
  return span;
}

function syncBikes(bounds: Array<[number, number]>) {
  if (!L || !bikeLayer) return;
  const seen = new Set<string>();
  for (const m of props.markers ?? []) {
    if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue; // never let one bad point break the map
    seen.add(m.id);
    bounds.push([m.lat, m.lng]);
    const selected = m.id === props.selected;
    const key = m.tone + (selected ? ':sel' : '');
    const z = selected ? 1000 : m.tone === 'alert' ? 500 : m.tone === 'stale' ? -100 : 0;
    const title = m.label + ', ' + TONE_LABEL[m.tone];
    const existing = markerById.get(m.id);
    if (existing) {
      const at = existing.marker.getLatLng();
      if (at.lat !== m.lat || at.lng !== m.lng) existing.marker.setLatLng([m.lat, m.lng]);
      if (existing.key !== key) {
        existing.marker.setIcon(bikeIcon(m.tone, selected));
        existing.marker.setZIndexOffset(z);
        existing.key = key;
      }
      if (existing.label !== m.label) {
        existing.marker.setTooltipContent(textLabel(m.label));
        existing.label = m.label;
      }
      existing.marker.getElement()?.setAttribute('title', title);
      continue;
    }
    const marker = L.marker([m.lat, m.lng], { icon: bikeIcon(m.tone, selected), zIndexOffset: z, title, alt: title, riseOnHover: true, keyboard: true })
      .bindTooltip(textLabel(m.label), { direction: 'top' })
      .on('click', () => emit('select', m.id))
      .addTo(bikeLayer);
    markerById.set(m.id, { marker, key, label: m.label });
  }
  for (const [id, entry] of markerById) {
    if (seen.has(id)) continue;
    bikeLayer.removeLayer(entry.marker);
    markerById.delete(id);
  }
}

function draw(refit: boolean) {
  if (!L || !map || !layer) return;
  layer.clearLayers();
  const bounds: Array<[number, number]> = [];

  if (props.zone) {
    L.circle([props.zone.lat, props.zone.lng], { radius: props.zone.radiusKm * 1000, color: '#3d5c17', weight: 1.5, dashArray: '6 6', fillOpacity: 0.04 }).addTo(layer);
  }
  if (props.route?.length) {
    L.polyline(props.route, { color: '#3d5c17', weight: 4, opacity: 0.85 }).addTo(layer);
    const first = props.route[0]!;
    const last = props.route[props.route.length - 1]!;
    L.circleMarker(first, { radius: 7, color: '#fff', weight: 2, fillColor: '#8a8f85', fillOpacity: 1 }).bindTooltip('Start').addTo(layer);
    L.marker(last, { icon: bikeIcon('live', false), title: 'Last position', alt: 'Last position', keyboard: false }).bindTooltip('Last position', { direction: 'top' }).addTo(layer);
    bounds.push(...props.route);
  }
  syncBikes(bounds);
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
  bikeLayer = L.layerGroup().addTo(map);
  draw(true);
});
onBeforeUnmount(() => {
  map?.remove();
  map = null;
  markerById.clear();
});

watch(() => [props.markers, props.route, props.zone, props.selected], () => draw(false), { deep: true });
watch(() => props.fitKey, () => draw(true));
watch(
  () => props.selected,
  (id) => {
    const m = id ? markerById.get(id)?.marker : null;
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

<style>
/* Rider pins (not scoped: Leaflet adds the marker HTML outside this component). */
.bm-bike-marker {
  background: none;
  border: 0;
}
.bm-bike {
  position: relative;
  width: 40px;
  height: 50px;
  cursor: pointer;
  transform-origin: 50% 100%;
  transition: transform 0.15s ease;
  filter: drop-shadow(0 3px 4px rgb(0 0 0 / 0.35));
}
.bm-bike__pin {
  position: absolute;
  inset: 0;
  width: 40px;
  height: 50px;
}
.bm-bike__glyph {
  position: absolute;
  top: 6px;
  left: 6px;
  width: 28px;
  height: 28px;
}
.bm-bike.is-selected {
  transform: scale(1.22);
}
.leaflet-marker-icon:hover .bm-bike:not(.is-selected),
.leaflet-marker-icon:focus-visible .bm-bike:not(.is-selected) {
  transform: scale(1.1);
}
.leaflet-marker-icon:focus-visible {
  outline: none;
}
.leaflet-marker-icon:focus-visible .bm-bike {
  filter: drop-shadow(0 0 0 #fff) drop-shadow(0 0 3px #3d5c17);
}
.bm-bike--stale {
  opacity: 0.85;
}
/* Alerts get a soft pulse under the pin so they are found at a glance. */
.bm-bike--alert::before {
  content: '';
  position: absolute;
  left: 50%;
  bottom: -4px;
  width: 22px;
  height: 10px;
  margin-left: -11px;
  border-radius: 50%;
  background: rgb(194 65 12 / 0.45);
  animation: bm-bike-pulse 1.6s ease-out infinite;
}
@keyframes bm-bike-pulse {
  from {
    transform: scale(0.6);
    opacity: 1;
  }
  to {
    transform: scale(2.2);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .bm-bike {
    transition: none;
  }
  .bm-bike--alert::before {
    animation: none;
  }
}
</style>
