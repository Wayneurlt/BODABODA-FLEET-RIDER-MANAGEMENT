<script setup lang="ts">
import { HandCoins, Home, ReceiptText, UserRound } from 'lucide-vue-next';

/** Four tabs, one job each. "I've paid" is the filled one: it is what riders come to do. */
const route = useRoute();
const { data: dash } = useRiderDashboard();
const unread = computed(() => dash.value?.unreadNotifications ?? 0);
const tabs = [
  { to: '/', label: 'Home', icon: Home, match: (p: string) => p === '/' },
  { to: '/pay', label: "I've paid", icon: HandCoins, main: true, match: (p: string) => p === '/pay' },
  { to: '/payments', label: 'History', icon: ReceiptText, match: (p: string) => p.startsWith('/payments') },
  {
    to: '/profile',
    label: 'Me',
    icon: UserRound,
    badge: true,
    match: (p: string) =>
      ['/profile', '/notifications', '/announcements', '/leave', '/sick-off', '/time-off', '/change-password'].some((x) => p.startsWith(x)),
  },
];
</script>

<template>
  <nav
    aria-label="Main"
    class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[480px] border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
  >
    <ul class="grid h-[68px] grid-cols-4">
      <li v-for="t in tabs" :key="t.to" class="flex items-stretch justify-center">
        <NuxtLink
          :to="t.to"
          class="relative flex w-full flex-col items-center justify-center gap-1 text-[13px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-lime"
          :class="t.match(route.path) ? 'text-brand-700' : 'text-ink-muted hover:text-ink'"
          :aria-current="t.match(route.path) ? 'page' : undefined"
        >
          <span
            class="flex h-8 w-14 items-center justify-center rounded-full transition-colors"
            :class="t.main ? 'bg-gradient-to-br from-brand-600 to-brand-400 text-white shadow-cta' : t.match(route.path) ? 'bg-brand-100' : ''"
          >
            <component :is="t.icon" class="size-[22px]" aria-hidden="true" />
          </span>
          {{ t.label }}
          <span
            v-if="t.badge && unread"
            class="absolute right-[calc(50%-26px)] top-2 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] leading-5 text-white"
          >
            {{ unread > 9 ? '9+' : unread }}<span class="sr-only"> unread messages</span>
          </span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
