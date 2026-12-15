<script setup lang="ts" generic="T extends string">
import type { Component } from 'vue';

/** Compact one-tap choice (e.g. attendance status). */
defineProps<{ options: Array<{ value: T; label: string; short?: string; tone?: 'success' | 'danger' | 'warning' | 'info' | 'neutral'; icon?: Component }>; size?: 'sm' | 'md'; ariaLabel?: string }>();
const model = defineModel<T | null>();
const toneClass = {
  success: 'bg-success-bg text-success ring-success/40',
  danger: 'bg-danger-bg text-danger ring-danger/40',
  warning: 'bg-warning-bg text-warning ring-warning/40',
  info: 'bg-info-bg text-info ring-info/40',
  neutral: 'bg-neutral-bg text-neutral ring-neutral/40',
};
</script>

<template>
  <div role="radiogroup" :aria-label="ariaLabel" class="inline-flex flex-wrap gap-1">
    <button
      v-for="o in options"
      :key="o.value"
      type="button"
      role="radio"
      :aria-checked="model === o.value"
      :title="o.label"
      :class="[
        'inline-flex items-center gap-1 rounded-full font-semibold ring-1 transition',
        size === 'sm' ? 'h-10 px-3 text-caption sm:h-8' : 'h-11 px-3.5 text-small sm:h-9',
        model === o.value ? toneClass[o.tone ?? 'neutral'] : 'bg-surface text-ink-muted ring-line hover:bg-field',
      ]"
      @click="model = o.value"
    >
      <component :is="o.icon" v-if="o.icon" :size="13" aria-hidden="true" />
      <span class="hidden md:inline">{{ o.label }}</span><span class="md:hidden">{{ o.short ?? o.label }}</span>
    </button>
  </div>
</template>
