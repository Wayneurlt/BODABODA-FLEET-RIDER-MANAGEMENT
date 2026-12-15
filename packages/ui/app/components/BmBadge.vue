<script setup lang="ts">
import type { Component } from 'vue';
import type { Tone } from '../composables/useStatusMeta';

withDefaults(defineProps<{ tone?: Tone; icon?: Component; size?: 'sm' | 'md' }>(), { tone: 'neutral', size: 'md' });
</script>

<template>
  <span
    :class="[
      'inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold',
      size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-caption',
      {
        success: 'bg-success-bg text-success',
        warning: 'bg-warning-bg text-warning',
        danger: 'bg-danger-bg text-danger',
        info: 'bg-info-bg text-info',
        neutral: 'bg-neutral-bg text-neutral',
        brand: 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-200',
      }[tone],
    ]"
  >
    <component :is="icon" v-if="icon" :size="size === 'sm' ? 11 : 13" :stroke-width="2.5" aria-hidden="true" />
    <slot />
  </span>
</template>
