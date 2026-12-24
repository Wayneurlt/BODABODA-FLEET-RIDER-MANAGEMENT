<script setup lang="ts">
import { computed, ref } from 'vue';
import { Table as TableIcon, ChartColumn } from 'lucide-vue-next';
import { columnPath, compactAxis, niceTicks } from '../utils/chart';

export interface TrendSeries {
  key: string;
  label: string;
  slot: 1 | 2 | 3;
  values: number[];
  style?: 'line' | 'bar' | 'reference';
}

const props = withDefaults(
  defineProps<{
    labels: string[];
    /** Optional longer labels for tooltips / table (defaults to labels). */
    fullLabels?: string[];
    series: TrendSeries[];
    format?: (n: number) => string;
    height?: number;
    title?: string;
    loading?: boolean;
  }>(),
  { height: 240, format: (n: number) => new Intl.NumberFormat('en-KE').format(n) },
);

const root = ref<HTMLElement | null>(null);
const width = useElementWidth(root, 640);
const showTable = ref(false);
const active = ref<number | null>(null);

const pad = { top: 12, right: 12, bottom: 28, left: 48 };
const plotW = computed(() => Math.max(40, width.value - pad.left - pad.right));
const plotH = computed(() => props.height - pad.top - pad.bottom);
const n = computed(() => props.labels.length);
const band = computed(() => (n.value ? plotW.value / n.value : plotW.value));

const maxValue = computed(() => Math.max(0, ...props.series.flatMap((s) => s.values)));
const ticks = computed(() => niceTicks(maxValue.value || 1));
const yMax = computed(() => ticks.value[ticks.value.length - 1] || 1);
const y = (v: number) => pad.top + plotH.value - (v / yMax.value) * plotH.value;
const cx = (i: number) => pad.left + band.value * i + band.value / 2;

const barSeries = computed(() => props.series.filter((s) => (s.style ?? 'line') === 'bar'));
const barW = computed(() => {
  const k = Math.max(1, barSeries.value.length);
  return Math.max(2, Math.min(24, (band.value * 0.62 - (k - 1) * 2) / k));
});
function barX(i: number, seriesIdx: number) {
  const k = barSeries.value.length;
  const total = k * barW.value + (k - 1) * 2;
  return cx(i) - total / 2 + seriesIdx * (barW.value + 2);
}
function linePath(values: number[]) {
  return values.map((v, i) => `${i ? 'L' : 'M'}${cx(i)},${y(v)}`).join('');
}
function stepPath(values: number[]) {
  const half = Math.min(band.value * 0.42, 18);
  return values.map((v, i) => `M${cx(i) - half},${y(v)}H${cx(i) + half}`).join('');
}

const labelEvery = computed(() => Math.max(1, Math.ceil(n.value / Math.max(1, Math.floor(plotW.value / 56)))));
const colour = (slot: number) => `var(--color-series-${slot})`;
const tooltipLabel = (i: number) => props.fullLabels?.[i] ?? props.labels[i] ?? '';

const tooltipStyle = computed(() => {
  if (active.value === null) return {};
  const x = cx(active.value);
  const left = Math.min(Math.max(x, 90), width.value - 90);
  return { left: `${left}px`, top: `${pad.top}px` };
});

function onMove(e: PointerEvent) {
  const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
  const x = e.clientX - rect.left - pad.left;
  const i = Math.floor(x / band.value);
  active.value = i >= 0 && i < n.value ? i : null;
}
function onKey(e: KeyboardEvent) {
  if (!n.value) return;
  if (e.key === 'ArrowRight') active.value = Math.min(n.value - 1, (active.value ?? -1) + 1);
  else if (e.key === 'ArrowLeft') active.value = Math.max(0, (active.value ?? n.value) - 1);
  else return;
  e.preventDefault();
}
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <ul v-if="series.length >= 2" class="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-ink-muted">
        <li v-for="s in series" :key="s.key" class="inline-flex items-center gap-2">
          <svg width="16" height="10" aria-hidden="true">
            <rect v-if="(s.style ?? 'line') === 'bar'" x="3" y="0" width="10" height="10" rx="2" :fill="colour(s.slot)" />
            <line v-else-if="s.style === 'reference'" x1="0" y1="5" x2="16" y2="5" stroke="var(--color-ink-muted)" stroke-width="1.5" stroke-dasharray="4 3" />
            <line v-else x1="0" y1="5" x2="16" y2="5" :stroke="colour(s.slot)" stroke-width="2" stroke-linecap="round" />
          </svg>
          {{ s.label }}
        </li>
      </ul>
      <span v-else />
      <button type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-small font-semibold text-ink-muted hover:bg-field hover:text-ink" @click="showTable = !showTable">
        <component :is="showTable ? ChartColumn : TableIcon" :size="14" />
        {{ showTable ? 'View as chart' : 'View as table' }}
      </button>
    </div>

    <div v-if="showTable" class="bm-scroll-x max-h-80 overflow-y-auto rounded-control border border-line">
      <table class="w-full text-small">
        <thead class="sticky top-0 bg-canvas">
          <tr>
            <th class="px-3 py-2 text-left font-semibold text-ink-muted">Period</th>
            <th v-for="s in series" :key="s.key" class="px-3 py-2 text-right font-semibold text-ink-muted">{{ s.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(l, i) in labels" :key="i" class="border-t border-line">
            <td class="px-3 py-2 text-ink">{{ tooltipLabel(i) || l }}</td>
            <td v-for="s in series" :key="s.key" class="bm-tabular px-3 py-2 text-right text-ink">{{ format(s.values[i] ?? 0) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else ref="root" :class="['relative', loading ? 'opacity-60 transition-opacity' : '']">
      <svg
        :width="width"
        :height="height"
        role="img"
        :aria-label="title ?? 'Trend chart'"
        tabindex="0"
        class="block touch-pan-y outline-none focus-visible:outline-2 focus-visible:outline-brand-400"
        @pointermove="onMove"
        @pointerleave="active = null"
        @keydown="onKey"
        @blur="active = null"
      >
        <!-- grid + y ticks -->
        <g>
          <template v-for="t in ticks" :key="t">
            <line :x1="pad.left" :x2="width - pad.right" :y1="y(t)" :y2="y(t)" :stroke="t === 0 ? 'var(--color-ink-faint)' : 'var(--color-grid)'" stroke-width="1" :opacity="t === 0 ? 0.5 : 1" />
            <text :x="pad.left - 8" :y="y(t)" dy="0.32em" text-anchor="end" class="bm-tabular fill-ink-faint text-[11px]">{{ compactAxis(t, yMax) }}</text>
          </template>
        </g>
        <!-- x labels -->
        <g>
          <template v-for="(l, i) in labels" :key="i">
            <text v-if="i % labelEvery === 0 || i === n - 1" :x="cx(i)" :y="height - 8" text-anchor="middle" class="fill-ink-faint text-[11px]">{{ l }}</text>
          </template>
        </g>
        <!-- crosshair -->
        <line v-if="active !== null" :x1="cx(active)" :x2="cx(active)" :y1="pad.top" :y2="pad.top + plotH" stroke="var(--color-ink-faint)" stroke-width="1" />
        <!-- bars -->
        <g v-for="(s, si) in barSeries" :key="s.key">
          <path
            v-for="(v, i) in s.values"
            :key="i"
            :d="columnPath(barX(i, si), y(v), barW, pad.top + plotH - y(v))"
            :fill="colour(s.slot)"
            :opacity="active === null || active === i ? 1 : 0.55"
            class="transition-opacity"
          />
        </g>
        <!-- reference (dashed per-period target) -->
        <path
          v-for="s in series.filter((x) => x.style === 'reference')"
          :key="s.key"
          :d="stepPath(s.values)"
          stroke="var(--color-ink-muted)"
          stroke-width="1.5"
          stroke-dasharray="6 4"
          fill="none"
        />
        <!-- lines -->
        <g v-for="s in series.filter((x) => (x.style ?? 'line') === 'line')" :key="s.key">
          <path :d="linePath(s.values)" :stroke="colour(s.slot)" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round" />
          <circle v-if="s.values.length" :cx="cx(s.values.length - 1)" :cy="y(s.values[s.values.length - 1] ?? 0)" r="4" :fill="colour(s.slot)" stroke="var(--color-surface)" stroke-width="2" />
          <circle v-if="active !== null && s.values[active] !== undefined" :cx="cx(active)" :cy="y(s.values[active] ?? 0)" r="4.5" :fill="colour(s.slot)" stroke="var(--color-surface)" stroke-width="2" />
        </g>
      </svg>

      <div
        v-if="active !== null"
        class="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 rounded-control border border-line bg-surface px-3 py-2.5 shadow-pop"
        :style="tooltipStyle"
        role="status"
      >
        <p class="mb-1.5 text-caption font-semibold text-ink-muted">{{ tooltipLabel(active) }}</p>
        <div v-for="s in series" :key="s.key" class="flex items-center gap-2 py-0.5">
          <svg width="12" height="4" aria-hidden="true">
            <line x1="0" y1="2" x2="12" y2="2" :stroke="s.style === 'reference' ? 'var(--color-ink-muted)' : colour(s.slot)" stroke-width="3" :stroke-dasharray="s.style === 'reference' ? '3 2' : undefined" stroke-linecap="round" />
          </svg>
          <span class="bm-tabular text-small font-bold text-ink">{{ format(s.values[active] ?? 0) }}</span>
          <span class="text-small text-ink-muted">{{ s.label }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
