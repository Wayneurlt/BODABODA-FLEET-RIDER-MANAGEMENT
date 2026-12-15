<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ values: number[] }>();
const W = 96;
const H = 32;
const pts = computed(() => {
  const v = props.values;
  if (!v.length) return [];
  const max = Math.max(...v);
  const min = Math.min(...v);
  const span = max - min || 1;
  return v.map((x, i) => [v.length === 1 ? W / 2 : (i / (v.length - 1)) * (W - 6) + 3, H - 4 - ((x - min) / span) * (H - 8)] as const);
});
const d = computed(() => pts.value.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(''));
const last = computed(() => pts.value[pts.value.length - 1]);
</script>

<template>
  <svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true">
    <path :d="d" fill="none" stroke="var(--color-ink-faint)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    <circle v-if="last" :cx="last[0]" :cy="last[1]" r="3" fill="var(--color-series-1)" stroke="var(--color-surface)" stroke-width="1.5" />
  </svg>
</template>
