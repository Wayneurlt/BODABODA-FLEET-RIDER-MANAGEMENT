<script setup lang="ts">
import { computed, ref } from 'vue';
import { barPath } from '../utils/chart';

/** Horizontal bars, single series. Value printed at the tip; hover lifts the bar. */
const props = withDefaults(
  defineProps<{ items: Array<{ label: string; value: number; hint?: string }>; format?: (n: number) => string; slot?: 1 | 2 | 3; max?: number }>(),
  { slot: 1, format: (n: number) => new Intl.NumberFormat('en-KE').format(n) },
);
const active = ref<number | null>(null);
const top = computed(() => props.max ?? Math.max(1, ...props.items.map((i) => i.value)));
const pct = (v: number) => Math.max(0, Math.min(1, v / top.value));
</script>

<template>
  <ul class="flex flex-col gap-3" role="list">
    <li
      v-for="(item, i) in items"
      :key="item.label"
      class="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 sm:grid-cols-[minmax(0,12rem)_1fr]"
      tabindex="0"
      :aria-label="`${item.label}: ${format(item.value)}`"
      @pointerenter="active = i"
      @pointerleave="active = null"
      @focus="active = i"
      @blur="active = null"
    >
      <span class="truncate text-small font-medium text-ink" :title="item.hint ?? item.label">{{ item.label }}</span>
      <span class="flex items-center gap-2">
        <svg class="h-4 flex-1 overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 16" aria-hidden="true">
          <path :d="barPath(0, 0, pct(item.value) * 100, 16, 4)" :fill="`var(--color-series-${slot})`" :opacity="active === null || active === i ? 1 : 0.6" vector-effect="non-scaling-stroke" />
        </svg>
        <span class="bm-tabular w-24 shrink-0 text-right text-small font-semibold text-ink">{{ format(item.value) }}</span>
      </span>
    </li>
  </ul>
</template>
