<script setup lang="ts">
import { CalendarDays, Home, Plus, ReceiptText, UserRound } from 'lucide-vue-next';

const route = useRoute();
const tabs = [
  { to: '/', label: 'Home', icon: Home, match: (p: string) => p === '/' },
  { to: '/payments', label: 'Payments', icon: ReceiptText, match: (p: string) => p.startsWith('/payments') },
  { to: '/pay', label: 'Pay', icon: Plus, fab: true, match: (p: string) => p.startsWith('/pay') && !p.startsWith('/payments') },
  { to: '/leave', label: 'Leave', icon: CalendarDays, match: (p: string) => p.startsWith('/leave') || p.startsWith('/sick-off') },
  { to: '/profile', label: 'Profile', icon: UserRound, match: (p: string) => p.startsWith('/profile') || p.startsWith('/notifications') || p.startsWith('/announcements') },
];
</script>

<template>
  <nav
    aria-label="Main"
    class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
  >
    <ul class="grid h-16 grid-cols-5">
      <li v-for="t in tabs" :key="t.to" class="flex items-stretch justify-center">
        <NuxtLink
          v-if="t.fab"
          :to="t.to"
          class="-mt-6 flex size-16 flex-col items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-400 text-white shadow-cta ring-4 ring-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          :aria-current="t.match(route.path) ? 'page' : undefined"
        >
          <component :is="t.icon" class="size-7" aria-hidden="true" />
          <span class="text-[11px] font-bold leading-none">I've paid</span>
        </NuxtLink>
        <NuxtLink
          v-else
          :to="t.to"
          class="flex w-full flex-col items-center justify-center gap-1 text-[12px] font-semibold transition-colors"
          :class="t.match(route.path) ? 'text-brand-700' : 'text-ink-faint hover:text-ink-muted'"
          :aria-current="t.match(route.path) ? 'page' : undefined"
        >
          <span
            class="flex h-7 w-12 items-center justify-center rounded-full transition-colors"
            :class="t.match(route.path) ? 'bg-brand-100' : ''"
          >
            <component :is="t.icon" class="size-5" aria-hidden="true" />
          </span>
          {{ t.label }}
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
