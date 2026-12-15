<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next';

defineProps<{ title: string; description?: string; back?: string; backLabel?: string }>();
</script>

<template>
  <header class="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
    <div class="min-w-0">
      <NuxtLink v-if="back" :to="back" class="-my-2 mb-1 inline-flex min-h-11 items-center gap-1.5 sm:my-0 sm:mb-3 sm:min-h-0 text-small font-semibold text-ink-muted hover:text-ink">
        <ArrowLeft :size="16" aria-hidden="true" /> {{ backLabel ?? 'Back' }}
      </NuxtLink>
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-[1.5rem] leading-8 font-bold tracking-tight break-words sm:text-h1">{{ title }}</h1>
        <slot name="meta" />
      </div>
      <p v-if="description" class="mt-1 max-w-2xl text-body text-ink-muted">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 [&>*]:flex-1 sm:[&>*]:flex-none"><slot name="actions" /></div>
  </header>
</template>
