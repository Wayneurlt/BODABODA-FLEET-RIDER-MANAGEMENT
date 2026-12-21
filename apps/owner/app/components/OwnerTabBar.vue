<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next';

/** Phone and tablet navigation (below lg): Today · Money · New · Fleet · More. */
const { tabs, quickItems, isActive } = useOwnerNav();
const newOpen = ref(false);
const route = useRoute();
watch(() => route.fullPath, () => (newOpen.value = false));
</script>

<template>
  <nav aria-label="Main" class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
    <ul class="mx-auto grid h-16 max-w-xl grid-cols-5">
      <li v-for="t in tabs" :key="t.label" class="flex justify-center">
        <button
          v-if="t.fab"
          type="button"
          class="-mt-6 flex size-16 flex-col items-center justify-center gap-0.5 rounded-full bg-gradient-to-br from-brand-700 to-brand-500 text-white shadow-cta ring-4 ring-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400"
          :aria-expanded="newOpen"
          aria-haspopup="dialog"
          @click="newOpen = true"
        >
          <component :is="t.icon" :size="26" aria-hidden="true" />
          <span class="text-[11px] font-bold leading-none">{{ t.label }}</span>
        </button>
        <NuxtLink
          v-else
          :to="t.to"
          :aria-current="isActive(t.to) ? 'page' : undefined"
          :class="['flex w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors', isActive(t.to) ? 'text-brand-700 dark:text-brand-300' : 'text-ink-faint hover:text-ink-muted']"
        >
          <span :class="['relative flex h-7 w-12 items-center justify-center rounded-full transition-colors', isActive(t.to) ? 'bg-brand-100 dark:bg-brand-950' : '']">
            <component :is="t.icon" :size="20" aria-hidden="true" />
            <span
              v-if="t.badge && t.badge() > 0"
              class="bm-tabular absolute -top-1 right-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-warning px-1 text-[10px] leading-[18px] font-bold text-white ring-2 ring-surface dark:text-[#1a1200]"
              >{{ t.badge() > 99 ? '99+' : t.badge() }}<span class="sr-only"> waiting</span></span
            >
          </span>
          {{ t.label }}
        </NuxtLink>
      </li>
    </ul>
  </nav>

  <BmModal v-model:open="newOpen" title="Add something" size="sm">
    <ul class="-mx-2 flex flex-col">
      <li v-for="q in quickItems" :key="q.key">
        <NuxtLink :to="q.to" class="flex min-h-14 items-center gap-3 rounded-control px-2 hover:bg-hover">
          <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
            <component :is="q.icon" :size="20" aria-hidden="true" />
          </span>
          <span class="flex-1 text-body font-semibold text-ink">{{ q.label }}</span>
          <ChevronRight :size="18" class="text-ink-faint" aria-hidden="true" />
        </NuxtLink>
      </li>
    </ul>
  </BmModal>
</template>
