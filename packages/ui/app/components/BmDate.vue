<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{ value: string | Date | null | undefined; format?: 'date' | 'datetime' | 'relative' | 'short' | 'long' | 'time' }>(), { format: 'date' });
const f = useFormat();
const text = computed(() => {
  switch (props.format) {
    case 'datetime':
      return f.dateTime(props.value);
    case 'relative':
      return f.relative(props.value);
    case 'short':
      return f.date(props.value, 'short');
    case 'long':
      return f.date(props.value, 'long');
    case 'time':
      return f.time(props.value);
    default:
      return f.date(props.value);
  }
});
const iso = computed(() => (props.value instanceof Date ? props.value.toISOString() : props.value ?? undefined));
</script>

<template>
  <time :datetime="iso" :title="format === 'relative' ? f.dateTime(value) : undefined" class="whitespace-nowrap">{{ text }}</time>
</template>
