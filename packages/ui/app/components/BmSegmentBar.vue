<script setup lang="ts">
import { computed } from 'vue';

/** Tall segmented bar: one whole split into parts (e.g. payment status mix). */
const props = withDefaults(
  defineProps<{ segments: Array<{ label: string; value: number; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }>; format?: (n: number) => string; showLegend?: boolean }>(),
  { format: (n: number) => new Intl.NumberFormat('en-KE').format(n), showLegend: true },
);
const FILL: Record<string, { bg: string; ink: string }> = {
  success: { bg: 'var(--color-brand-600)', ink: '#ffffff' },
  warning: { bg: '#fbb315', ink: '#0b0b0b' },
  danger: { bg: '#dc3c3d', ink: '#ffffff' },
  info: { bg: '#257de0', ink: '#ffffff' },
  neutral: { bg: '#b6bdaa', ink: '#0b0b0b' },
};
const total = computed(() => props.segments.reduce((s, x) => s + Math.max(0, x.value), 0));
const parts = computed(() =>
  props.segments
    .filter((s) => s.value > 0)
    .map((s) => ({ ...s, share: total.value ? s.value / total.value : 0, fill: FILL[s.tone]! })),
);
const pct = (n: number) => `${Math.round(n * 100)}%`;
</script>

<template>
  <div>
    <div v-if="total > 0" class="flex h-7 w-full gap-[2px] overflow-hidden" role="img" :aria-label="parts.map((p) => `${p.label} ${format(p.value)} (${pct(p.share)})`).join(', ')">
      <div
        v-for="p in parts"
        :key="p.label"
        class="flex h-full min-w-[4px] items-center rounded-[4px] px-2"
        :style="{ width: `${p.share * 100}%`, background: p.fill.bg }"
        :title="`${p.label}: ${format(p.value)} (${pct(p.share)})`"
      >
        <span v-if="p.share >= 0.12" class="bm-tabular text-caption font-bold" :style="{ color: p.fill.ink }">{{ pct(p.share) }}</span>
      </div>
    </div>
    <div v-else class="h-7 w-full rounded-[4px] bg-field" />
    <ul v-if="showLegend" class="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-small">
      <li v-for="s in segments" :key="s.label" class="inline-flex items-center gap-2 text-ink-muted">
        <span class="size-2.5 rounded-[3px]" :style="{ background: FILL[s.tone]!.bg }" aria-hidden="true" />
        {{ s.label }} <span class="bm-tabular font-semibold text-ink">{{ format(s.value) }}</span>
      </li>
    </ul>
  </div>
</template>
