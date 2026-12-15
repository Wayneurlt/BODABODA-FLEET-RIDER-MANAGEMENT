<script setup lang="ts">
withDefaults(defineProps<{ tabs: Array<{ key: string; label: string; count?: number | null }>; variant?: 'underline' | 'pill' }>(), { variant: 'underline' });
const model = defineModel<string>();
</script>

<template>
  <div
    role="tablist"
    :class="variant === 'underline' ? 'bm-scroll-x flex gap-1 border-b border-line' : 'bm-scroll-x inline-flex max-w-full gap-1 rounded-full bg-field p-1'"
  >
    <button
      v-for="t in tabs"
      :key="t.key"
      type="button"
      role="tab"
      :aria-selected="model === t.key"
      :class="[
        'inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold transition',
        variant === 'underline'
          ? ['-mb-px border-b-2 px-3 py-3 text-body', model === t.key ? 'border-brand-600 text-ink' : 'border-transparent text-ink-muted hover:text-ink']
          : ['min-h-10 rounded-full px-4 py-2 text-small', model === t.key ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink'],
      ]"
      @click="model = t.key"
    >
      {{ t.label }}
      <span
        v-if="t.count !== undefined && t.count !== null"
        :class="['bm-tabular rounded-full px-2 py-0.5 text-caption', model === t.key ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-200' : 'bg-field text-ink-muted']"
        >{{ t.count }}</span
      >
    </button>
  </div>
</template>
