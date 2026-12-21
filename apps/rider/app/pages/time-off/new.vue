<script setup lang="ts">
import { CalendarDays, ChevronRight, Thermometer } from 'lucide-vue-next';

/** One door for every kind of day off: the rider only answers "why?". */
definePageMeta({ title: 'Ask for a day off', back: '/leave', width: 'form' });
useHead({ title: 'Ask for a day off · EndeshaPay Rider' });

const { data: dash } = useRiderDashboard();
const canAct = computed(() => dash.value?.rider.canAct !== false);
</script>

<template>
  <div class="flex flex-col gap-5">
    <h1 class="text-h1 font-extrabold tracking-tight">Why do you need time off?</h1>
    <p v-if="!canAct" role="alert" class="rounded-card bg-neutral-bg p-4 text-body text-neutral">
      Your account cannot send requests right now. Talk to your boss.
    </p>
    <div class="flex flex-col gap-3" :class="!canAct && 'pointer-events-none opacity-50'">
      <NuxtLink to="/sick-off/new" class="flex min-h-24 items-center gap-4 rounded-card border-2 border-line bg-surface p-5 hover:border-brand-300">
        <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-info-bg text-info">
          <Thermometer class="size-7" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-h3 font-bold">I am sick</span>
          <span class="block text-body text-ink-muted">Tell your boss today. You can add a doctor's note later.</span>
        </span>
        <ChevronRight class="size-6 shrink-0 text-ink-faint" aria-hidden="true" />
      </NuxtLink>
      <NuxtLink to="/leave/new" class="flex min-h-24 items-center gap-4 rounded-card border-2 border-line bg-surface p-5 hover:border-brand-300">
        <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
          <CalendarDays class="size-7" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-h3 font-bold">Planned day off</span>
          <span class="block text-body text-ink-muted">A family matter, travel, or a rest you plan ahead.</span>
        </span>
        <ChevronRight class="size-6 shrink-0 text-ink-faint" aria-hidden="true" />
      </NuxtLink>
    </div>
  </div>
</template>
