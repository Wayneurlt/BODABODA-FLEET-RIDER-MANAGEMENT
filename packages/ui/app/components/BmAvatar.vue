<script setup lang="ts">
import { computed } from 'vue';
import { initials } from '@bodamanager/shared';

const props = withDefaults(defineProps<{ name: string; src?: string | null; size?: 'xs' | 'sm' | 'md' | 'lg' }>(), { size: 'md' });
const text = computed(() => initials(props.name || '?'));
const sizeClass = computed(() => ({ xs: 'size-6 text-[10px]', sm: 'size-8 text-caption', md: 'size-10 text-small', lg: 'size-16 text-h2' })[props.size]);
// Stable tint per name so a rider keeps the same colour everywhere.
const tint = computed(() => {
  const palette = ['bg-brand-100 text-brand-800', 'bg-brand-200 text-brand-900', 'bg-[#e6eef8] text-[#1d4f80]', 'bg-[#f6ecdc] text-[#7a4f12]', 'bg-[#eee9f6] text-[#4b3a7a]'];
  let h = 0;
  for (const c of props.name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
});
</script>

<template>
  <img v-if="src" :src="src" :alt="name" :class="['shrink-0 rounded-full object-cover', sizeClass]" />
  <span v-else :class="['inline-flex shrink-0 items-center justify-center rounded-full font-bold', sizeClass, tint]" :aria-label="name" role="img">{{ text }}</span>
</template>
