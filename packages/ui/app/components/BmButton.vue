<script setup lang="ts">
import { computed, type Component } from 'vue';
import { LoaderCircle } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
    size?: 'sm' | 'md' | 'lg';
    loading?: boolean;
    disabled?: boolean;
    block?: boolean;
    icon?: Component;
    iconRight?: Component;
    to?: string;
    type?: 'button' | 'submit' | 'reset';
  }>(),
  { variant: 'primary', size: 'md', type: 'button' },
);

const classes = computed(() => [
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400',
  'disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55',
  {
    sm: 'h-9 px-4 text-small',
    md: 'h-11 px-5 text-body',
    lg: 'h-[52px] px-6 text-body-lg',
  }[props.size],
  {
    primary: 'bm-gradient-cta text-white shadow-cta hover:brightness-[1.06] active:brightness-95',
    secondary: 'bg-field text-ink hover:bg-line/70',
    ghost: 'text-ink-muted hover:bg-field hover:text-ink',
    danger: 'bg-danger text-white hover:brightness-110 dark:text-[#1a0d0b]',
    outline: 'border border-line bg-surface text-ink hover:bg-hover',
  }[props.variant],
  props.block ? 'w-full' : '',
]);

const iconSize = computed(() => (props.size === 'sm' ? 16 : props.size === 'lg' ? 20 : 18));
const isDisabled = computed(() => props.disabled || props.loading);
</script>

<template>
  <NuxtLink v-if="to" :to="to" :class="classes" :aria-disabled="isDisabled || undefined">
    <component :is="icon" v-if="icon" :size="iconSize" aria-hidden="true" />
    <slot />
    <component :is="iconRight" v-if="iconRight" :size="iconSize" aria-hidden="true" />
  </NuxtLink>
  <button v-else :type="type" :class="classes" :disabled="isDisabled" :aria-busy="loading || undefined">
    <span :class="['inline-flex items-center gap-2', loading ? 'invisible' : '']">
      <component :is="icon" v-if="icon" :size="iconSize" aria-hidden="true" />
      <slot />
      <component :is="iconRight" v-if="iconRight" :size="iconSize" aria-hidden="true" />
    </span>
    <span v-if="loading" class="absolute inset-0 flex items-center justify-center">
      <LoaderCircle :size="iconSize + 2" class="animate-spin" aria-hidden="true" />
      <span class="sr-only">Working…</span>
    </span>
  </button>
</template>
