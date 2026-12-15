<script setup lang="ts">
import { resolveComponent, type Component } from 'vue';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-vue-next';

defineProps<{
  label: string;
  value: string | number | null | undefined;
  delta?: string;
  deltaTone?: 'good' | 'bad' | 'neutral';
  deltaDirection?: 'up' | 'down' | 'flat';
  hint?: string;
  icon?: Component;
  trend?: number[];
  loading?: boolean;
  to?: string;
}>();
const NuxtLinkCmp = resolveComponent('NuxtLink');
</script>

<template>
  <component
    :is="to ? NuxtLinkCmp : 'div'"
    :to="to"
    :class="['bm-card flex flex-col gap-3 p-5', to ? 'transition hover:-translate-y-px hover:shadow-pop' : '']"
  >
    <div class="flex items-start justify-between gap-3">
      <p class="text-small font-semibold text-ink-muted">{{ label }}</p>
      <span v-if="icon" class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
        <component :is="icon" :size="18" aria-hidden="true" />
      </span>
    </div>
    <div v-if="loading" class="bm-skeleton h-8 w-28" />
    <p v-else class="text-figure font-bold tracking-tight text-ink">{{ value ?? '—' }}</p>
    <div v-if="!loading && (delta || hint || trend?.length)" class="flex items-end justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-0.5">
        <span
          v-if="delta"
          :class="[
            'inline-flex items-center gap-1 text-small font-semibold',
            deltaTone === 'good' ? 'text-success' : deltaTone === 'bad' ? 'text-danger' : 'text-ink-muted',
          ]"
        >
          <ArrowUpRight v-if="deltaDirection === 'up'" :size="14" aria-hidden="true" />
          <ArrowDownRight v-else-if="deltaDirection === 'down'" :size="14" aria-hidden="true" />
          <Minus v-else-if="deltaDirection === 'flat'" :size="14" aria-hidden="true" />
          {{ delta }}
        </span>
        <span v-if="hint" class="truncate text-small text-ink-faint">{{ hint }}</span>
      </div>
      <BmSparkline v-if="trend?.length" :values="trend" class="h-8 w-24 shrink-0" />
    </div>
  </component>
</template>
