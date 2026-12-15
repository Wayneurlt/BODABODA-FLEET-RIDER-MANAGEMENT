<script setup lang="ts">
import { ref, watch } from 'vue';
import { Search, X } from 'lucide-vue-next';

withDefaults(defineProps<{ placeholder?: string; size?: 'sm' | 'md' }>(), { placeholder: 'Search…', size: 'sm' });
const model = defineModel<string>({ default: '' });
const local = ref(model.value);
let t: ReturnType<typeof setTimeout> | undefined;
watch(local, (v) => {
  clearTimeout(t);
  t = setTimeout(() => (model.value = v), 300);
});
watch(model, (v) => {
  if (v !== local.value) local.value = v;
});
</script>

<template>
  <div :class="['flex items-center gap-2 rounded-full bg-field px-4 ring-2 ring-transparent transition focus-within:bg-surface focus-within:ring-brand-400', size === 'sm' ? 'h-11 sm:h-10' : 'h-[52px]']">
    <Search :size="16" class="shrink-0 text-ink-faint" aria-hidden="true" />
    <input v-model="local" type="search" :placeholder="placeholder" :aria-label="placeholder" class="h-full min-w-0 flex-1 bg-transparent text-base font-medium sm:text-small text-ink outline-none placeholder:text-ink-faint [&::-webkit-search-cancel-button]:hidden" />
    <button v-if="local" type="button" class="-mr-2 flex size-9 items-center justify-center rounded-full text-ink-faint hover:text-ink" aria-label="Clear search" @click="local = ''"><X :size="14" /></button>
  </div>
</template>
