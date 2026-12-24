<script setup lang="ts">
import { CalendarDays, HandCoins, Home, ReceiptText, UserRound } from 'lucide-vue-next';

/** "I've paid" is the big round button in the middle: it is what riders come to do. */
const route = useRoute();
const { data: dash } = useRiderDashboard();
const unread = computed(() => dash.value?.unreadNotifications ?? 0);
const tabs = [
  { to: '/', label: 'Home', icon: Home, match: (p: string) => p === '/' },
  { to: '/payments', label: 'History', icon: ReceiptText, match: (p: string) => p.startsWith('/payments') },
  { to: '/pay', label: "I've paid", icon: HandCoins, fab: true, match: (p: string) => p === '/pay' },
  { to: '/leave', label: 'Days off', icon: CalendarDays, match: (p: string) => ['/leave', '/sick-off', '/time-off'].some((x) => p.startsWith(x)) },
  {
    to: '/profile',
    label: 'Me',
    icon: UserRound,
    badge: true,
    match: (p: string) => ['/profile', '/notifications', '/announcements', '/change-password', '/bike'].some((x) => p.startsWith(x)),
  },
];
</script>

<template>
  <nav
    aria-label="Main"
    class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
  >
    <ul class="grid h-[68px] grid-cols-5">
      <li v-for="t in tabs" :key="t.to" class="flex items-stretch justify-center">
        <NuxtLink
          v-if="t.fab"
          :to="t.to"
          class="-mt-7 flex size-[72px] flex-col items-center justify-center gap-0.5 rounded-full bg-gradient-to-br from-brand-600 to-brand-400 text-white shadow-cta ring-4 ring-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          :aria-current="t.match(route.path) ? 'page' : undefined"
        >
          <component :is="t.icon" class="size-7" aria-hidden="true" />
          <span class="text-[11px] font-extrabold leading-none">{{ t.label }}</span>
        </NuxtLink>
        <NuxtLink
          v-else
          :to="t.to"
          class="relative flex w-full flex-col items-center justify-center gap-1 text-[12px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-lime"
          :class="t.match(route.path) ? 'text-brand-700' : 'text-ink-muted hover:text-ink'"
          :aria-current="t.match(route.path) ? 'page' : undefined"
        >
          <span class="flex h-8 w-12 items-center justify-center rounded-full transition-colors" :class="t.match(route.path) ? 'bg-brand-100' : ''">
            <component :is="t.icon" class="size-[22px]" aria-hidden="true" />
          </span>
          {{ t.label }}
          <span
            v-if="t.badge && unread"
            class="absolute right-[calc(50%-24px)] top-2 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] leading-5 text-white"
          >
            {{ unread > 9 ? '9+' : unread }}<span class="sr-only"> unread messages</span>
          </span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
