<script setup lang="ts">
import type { Component } from 'vue';
import { Inbox } from 'lucide-vue-next';

withDefaults(defineProps<{ icon?: Component; title: string; description?: string; illustration?: boolean; compact?: boolean }>(), { icon: () => Inbox });
</script>

<template>
  <div :class="['flex flex-col items-center text-center', compact ? 'gap-2 px-4 py-8' : 'gap-3 px-6 py-14']">
    <BmRiderIllustration v-if="illustration" class="mb-2 w-52 max-w-full" />
    <span v-else :class="['flex items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300', compact ? 'size-10' : 'size-14']">
      <component :is="icon" :size="compact ? 20 : 26" aria-hidden="true" />
    </span>
    <h3 :class="['font-bold text-ink', compact ? 'text-body' : 'text-h3']">{{ title }}</h3>
    <p v-if="description" class="max-w-sm text-body text-ink-muted">{{ description }}</p>
    <div v-if="$slots.actions" class="mt-2 flex flex-wrap justify-center gap-2"><slot name="actions" /></div>
  </div>
</template>
