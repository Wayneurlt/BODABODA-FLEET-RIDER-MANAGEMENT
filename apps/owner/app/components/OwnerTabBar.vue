<script setup lang="ts">
/** Phone and tablet navigation (below lg). One thumb reaches the daily jobs. */
const { tabs, isActive } = useOwnerNav();
</script>

<template>
  <nav aria-label="Main" class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
    <ul class="mx-auto grid h-16 max-w-xl grid-cols-5">
      <li v-for="t in tabs" :key="t.to" class="flex">
        <NuxtLink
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
</template>
