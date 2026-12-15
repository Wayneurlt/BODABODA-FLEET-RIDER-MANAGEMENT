<script setup lang="ts">
import { computed } from 'vue';
import { toCents } from '@bodamanager/shared';

const props = defineProps<{ value: string | number | null | undefined; compact?: boolean; signed?: boolean; tone?: 'auto' | 'none' }>();
const f = useFormat();
const text = computed(() => f.money(props.value, { compact: props.compact, signed: props.signed }));
const toneClass = computed(() => {
  if (props.tone !== 'auto' || props.value === null || props.value === undefined || props.value === '') return '';
  const c = toCents(props.value);
  return c > 0 ? 'text-danger' : c < 0 ? 'text-success' : 'text-ink-muted';
});
</script>

<template>
  <span :class="['bm-tabular whitespace-nowrap', toneClass]">{{ text }}</span>
</template>
