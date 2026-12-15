<script setup lang="ts">
import { ChevronLeft, KeyRound, LogOut, Plus, UserRound } from 'lucide-vue-next';

/**
 * Laptop top bar (lg and up), matching the owner dashboard's: page title on the left, then the
 * main action, notifications and the account menu. Phones use RiderHeader instead.
 */
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const fmt = useFormat();
const { data: dash } = useRiderDashboard();

const title = computed(() => route.meta.title as string | undefined);
const back = computed(() => route.meta.back as string | boolean | undefined);
const name = computed(() => auth.user?.fullName ?? dash.value?.rider.fullName ?? '');
const canAct = computed(() => dash.value?.rider.canAct !== false);

const userItems = [
  { key: 'profile', label: 'My profile', icon: UserRound, to: '/profile' },
  { key: 'password', label: 'Change password', icon: KeyRound, to: '/change-password' },
  { key: 'd1', label: '', divider: true },
  { key: 'logout', label: 'Sign out', icon: LogOut, danger: true },
];

async function onUserMenu(key: string) {
  if (key !== 'logout') return;
  await auth.logout(true);
  navigator.serviceWorker?.controller?.postMessage('clear-data');
  clearRiderDashboard();
}

function goBack() {
  if (typeof back.value === 'string') router.push(back.value);
  else if (window.history.length > 1) router.back();
  else router.push('/');
}
</script>

<template>
  <header class="sticky top-0 z-30 hidden h-14 items-center gap-3 border-b border-line bg-canvas/90 px-8 backdrop-blur lg:flex">
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <template v-if="title">
        <button
          v-if="back"
          type="button"
          class="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-field hover:text-ink"
          aria-label="Go back"
          @click="goBack"
        >
          <ChevronLeft :size="20" aria-hidden="true" />
        </button>
        <h1 class="truncate text-h3 font-bold text-ink">{{ title }}</h1>
      </template>
      <p v-else class="truncate text-small font-semibold text-ink-muted">{{ fmt.date(new Date(), 'long') }}</p>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <BmButton v-if="canAct && route.path !== '/pay'" to="/pay" size="sm" :icon="Plus">I've paid</BmButton>
      <BmNotificationBell endpoint="/me/notifications" all-href="/notifications" @open="router.push('/notifications')" />
      <BmMenu :items="userItems" width="w-64" @select="onUserMenu">
        <template #trigger>
          <button type="button" class="flex size-10 items-center justify-center rounded-full hover:bg-field" aria-label="Account menu">
            <BmAvatar :name="name || 'R'" size="sm" />
          </button>
        </template>
        <template #header>
          <div class="border-b border-line px-3 pt-2 pb-3">
            <p class="truncate text-body font-bold text-ink">{{ name }}</p>
            <p class="truncate text-small text-ink-muted">{{ auth.user?.phone }}</p>
          </div>
        </template>
      </BmMenu>
    </div>
  </header>
</template>
