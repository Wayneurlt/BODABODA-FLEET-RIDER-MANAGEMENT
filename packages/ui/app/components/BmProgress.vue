<script setup lang="ts">
import { computed } from 'vue';

/** Meter: fill on a lighter track of the same ramp. */
const props = withDefaults(defineProps<{ value: number; tone?: 'brand' | 'onDark'; label?: string }>(), { tone: 'brand' });
const pct = computed(() => Math.max(0, Math.min(100, Math.round(props.value * 100))));
</script>

<template>
  <div
    role="progressbar"
    :aria-valuenow="pct"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-label="label"
    :class="['h-2.5 w-full overflow-hidden rounded-full', tone === 'onDark' ? 'bg-white/20' : 'bg-brand-100 dark:bg-brand-950']"
  >
    <div :class="['h-full rounded-full transition-[width] duration-500', tone === 'onDark' ? 'bg-brand-400' : 'bg-brand-600']" :style="{ width: `${pct}%` }" />
  </div>
</template>
