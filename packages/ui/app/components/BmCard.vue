<script setup lang="ts">
withDefaults(defineProps<{ title?: string; description?: string; padding?: 'none' | 'sm' | 'md' }>(), { padding: 'md' });
</script>

<template>
  <section class="bm-card flex flex-col">
    <header v-if="title || $slots.actions || $slots.header" :class="['flex flex-wrap items-start justify-between gap-3', padding === 'none' ? 'px-5 pt-5 pb-4 sm:px-6' : padding === 'sm' ? 'px-4 pt-4' : 'px-5 pt-5 sm:px-6 sm:pt-6']">
      <slot name="header">
        <div class="min-w-0">
          <h2 class="text-h3 font-bold text-ink">{{ title }}</h2>
          <p v-if="description" class="mt-0.5 text-small text-ink-muted">{{ description }}</p>
        </div>
      </slot>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2"><slot name="actions" /></div>
    </header>
    <div :class="['flex-1', padding === 'none' ? '' : padding === 'sm' ? 'p-4' : 'p-5 sm:p-6', (title || $slots.actions) && padding !== 'none' ? 'pt-4!' : '']">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="border-t border-line px-5 py-3.5 sm:px-6"><slot name="footer" /></footer>
  </section>
</template>
