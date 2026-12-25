<script setup lang="ts">
import {
  ChevronDown,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  Check,
  Search as SearchIcon,
} from 'lucide-vue-next';
import type { Component } from 'vue';
import type { NotificationDto } from '@endeshapay/shared';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const theme = useTheme();
const { org, load: loadOrg } = useOrg();
const { counts, refresh: refreshCounts } = usePendingCounts();
const search = ref('');

const { groups, quickItems } = useOwnerNav();



const userItems = computed(() => [
  { key: 'password', label: 'Change password', icon: KeyRound, to: '/change-password' },
  { key: 'settings', label: 'Settings', icon: Settings, to: '/settings' },
  { key: 'd1', label: '', divider: true },
  { key: 'logout', label: 'Sign out', icon: LogOut, danger: true },
]);

const themeOptions: Array<{ key: 'light' | 'dark' | 'system'; icon: Component; label: string }> = [
  { key: 'light', icon: Sun, label: 'Light' },
  { key: 'dark', icon: Moon, label: 'Dark' },
  { key: 'system', icon: Monitor, label: 'System' },
];

function onUserMenu(key: string) {
  if (key === 'logout') void auth.logout();
}

function submitSearch() {
  const q = search.value.trim();
  if (!q) return;
  const looksLikePlate = /^k[a-z]{2,3}\s?\d/i.test(q);
  void router.push({ path: looksLikePlate ? '/motorbikes' : '/riders', query: { q } });
  search.value = '';
}

function openNotification(n: NotificationDto) {
  const map: Record<string, string> = { DailySummary: '/', Payment: '/payments', LeaveRequest: '/leave', SickOffRequest: '/leave?tab=sickoff', Motorbike: '/motorbikes', Rider: '/riders', Incident: '/incidents', MaintenanceRecord: '/maintenance' };
  const base = n.entityType ? map[n.entityType] : undefined;
  if (!base) return void router.push('/notifications');
  if ((n.entityType === 'Motorbike' || n.entityType === 'Rider') && n.entityId) return void router.push(`${base}/${n.entityId}`);
  if (n.entityType === 'Payment' && n.entityId) return void router.push({ path: '/payments', query: { open: n.entityId } });
  void router.push(base);
}

const usage = computed(() => org.value?.usage);
// While EndeshaPay is free (billing not enforced) there is no plan or trial to show.
const planName = computed(() =>
  usage.value && !usage.value.billingEnforced ? 'Free' : (org.value?.subscription?.plan.name ?? (org.value?.status === 'TRIAL' ? 'Trial' : 'No plan')),
);
const usagePct = (used: number, max: number | null) => (max ? Math.min(1, used / max) : 0);

/** Payment reminder on every page (not on Billing itself): trial ending soon, or bikes locked or running out. */
const { billing: bill, load: loadBill } = useBilling();
const billingNotice = computed(() => {
  if (!usage.value?.billingEnforced || route.path === '/billing') return null;
  const s = org.value?.subscription;
  const daysTo = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (s?.status === 'TRIALING') {
    const days = daysTo(s.currentPeriodEnd);
    if (days > 3) return null;
    return { tone: 'info', text: days <= 0 ? 'Your free trial ends today. Then each bike is paid for on its own.' : `Your free trial ends in ${days} ${days === 1 ? 'day' : 'days'}.` };
  }
  const x = bill.value;
  if (!x) return null;
  if (x.olderPlan) {
    const days = daysTo(x.olderPlan.paidUntil);
    return days <= 3 ? { tone: 'info', text: `Your ${x.olderPlan.name} plan ends in ${Math.max(0, days)} ${days === 1 ? 'day' : 'days'}. Then you pay per bike.` } : null;
  }
  const n = (state: string) => x.bikes.filter((b) => b.state === state).length;
  const bikes = (k: number) => `${k} ${k === 1 ? 'bike is' : 'bikes are'}`;
  const [locked, grace, soon] = [n('LOCKED'), n('GRACE'), n('DUE_SOON')];
  if (locked) return { tone: 'danger', text: `${bikes(locked)} locked until paid for.` };
  if (grace) return { tone: 'warning', text: `${bikes(grace)} not paid for and will be locked soon.` };
  if (soon) return { tone: 'info', text: `${soon} ${soon === 1 ? 'bike runs' : 'bikes run'} out in the next 3 days.` };
  return null;
});
const trialDaysLeft = computed(() => {
  const end = org.value?.subscription?.trialEndsAt ?? org.value?.trialEndsAt;
  if (!usage.value?.billingEnforced) return null;
  if (!end || (org.value?.subscription && org.value.subscription.status !== 'TRIALING')) return null;
  return Math.max(0, Math.ceil((new Date(end).getTime() - Date.now()) / 86_400_000));
});


let timer: ReturnType<typeof setInterval> | undefined;
let deferred: ReturnType<typeof setTimeout> | undefined;
onMounted(() => {
  // Badges and the plan card show their last-known values from the device cache straight away.
  // Their refresh waits ~2s so it doesn't compete with the page's own data for connections.
  deferred = setTimeout(() => {
    void loadOrg()
      .then(() => (org.value?.usage?.billingEnforced ? loadBill() : undefined))
      .catch(() => undefined);
    void refreshCounts();
  }, org.value ? 2000 : 0);
  timer = setInterval(() => void refreshCounts(), 60_000);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  clearTimeout(deferred);
});
</script>

<template>
  <div class="min-h-dvh lg:pl-[264px]">
    <!-- Sidebar (desktop). Phones and tablets use OwnerTabBar + /more. -->
    <aside class="fixed inset-y-0 left-0 z-50 hidden lg:block" aria-label="Main navigation">
      <BmSidebar :groups="groups">
        <template #brand>
          <NuxtLink to="/" aria-label="Overview"><BmWordmark tone="light" size="md" /></NuxtLink>
        </template>

        <!-- Organisation (switcher when the user belongs to more than one) -->
        <template #identity>
          <BmMenu
            v-if="(auth.me?.memberships.length ?? 0) > 1"
            align="left"
            width="w-[240px]"
            :items="(auth.me?.memberships ?? []).map((m) => ({ key: m.organization.id, label: m.organization.name, icon: m.organization.id === auth.currentOrgId ? Check : undefined }))"
            @select="(id: string) => { auth.setOrg(id); reloadNuxtApp({ path: '/' }); }"
          >
            <template #trigger>
              <button type="button" class="flex w-[216px] items-center gap-2.5 rounded-2xl bg-white/10 px-2.5 py-2 text-left transition hover:bg-white/15">
                <BmAvatar :name="auth.org?.name ?? '?'" size="sm" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-small font-bold text-white">{{ auth.org?.name }}</span>
                  <span class="block text-caption text-white/70">{{ auth.role === 'OWNER' ? 'Owner' : 'Manager' }}</span>
                </span>
                <ChevronDown :size="16" class="text-white/70" />
              </button>
            </template>
          </BmMenu>
          <div v-else class="flex items-center gap-2.5 rounded-2xl bg-white/10 px-2.5 py-2">
            <BmAvatar :name="auth.org?.name ?? '?'" size="sm" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-small font-bold text-white">{{ auth.org?.name }}</span>
              <span class="block text-caption text-white/70">{{ auth.role === 'OWNER' ? 'Owner' : 'Manager' }}</span>
            </span>
          </div>
        </template>

        <!-- Plan usage: hidden on short screens so navigation keeps the room -->
        <template #footer>
          <NuxtLink v-if="usage" to="/billing" class="block rounded-2xl border border-line bg-canvas px-3 py-2.5 transition hover:bg-field [@media(max-height:800px)]:hidden">
            <div class="flex items-center justify-between gap-2">
              <p class="truncate text-small font-bold text-ink">{{ planName }} plan</p>
              <BmBadge v-if="trialDaysLeft !== null" tone="info" size="sm">{{ trialDaysLeft }}d left</BmBadge>
            </div>
            <div class="mt-1.5 grid grid-cols-2 gap-3 text-[11px] text-ink-muted">
              <div>
                <div class="mb-1 flex justify-between"><span>Bikes</span><span class="bm-tabular font-semibold text-ink">{{ usage.motorbikes }}{{ usage.maxMotorbikes ? `/${usage.maxMotorbikes}` : '' }}</span></div>
                <BmProgress v-if="usage.maxMotorbikes" :value="usagePct(usage.motorbikes, usage.maxMotorbikes)" label="Motorbike limit used" />
              </div>
              <div>
                <div class="mb-1 flex justify-between"><span>Riders</span><span class="bm-tabular font-semibold text-ink">{{ usage.riders }}{{ usage.maxRiders ? `/${usage.maxRiders}` : '' }}</span></div>
                <BmProgress v-if="usage.maxRiders" :value="usagePct(usage.riders, usage.maxRiders)" label="Rider limit used" />
              </div>
            </div>
          </NuxtLink>
        </template>
      </BmSidebar>
    </aside>

    <!-- Top bar -->
    <header class="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-b border-line bg-canvas/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur sm:h-16 sm:gap-3 sm:px-6 lg:h-14 lg:px-8">
      <NuxtLink to="/more" class="flex min-w-0 flex-1 items-center gap-2.5 md:hidden" aria-label="Business and more">
        <BmAvatar :name="auth.org?.name ?? '?'" size="sm" />
        <span class="min-w-0">
          <!-- Long business names wrap to two lines rather than being cut; the role line gives way on small phones. -->
          <span class="line-clamp-2 text-small font-bold leading-tight text-ink min-[400px]:line-clamp-1 min-[400px]:text-body">{{ auth.org?.name }}</span>
          <span class="block text-caption text-ink-faint max-[399px]:sr-only">{{ auth.role === 'OWNER' ? 'Owner' : 'Manager' }}</span>
        </span>
      </NuxtLink>
      <form class="hidden max-w-sm flex-1 md:block" role="search" @submit.prevent="submitSearch">
        <BmInput v-model="search" placeholder="Search riders or plates…" size="sm" :icon="SearchIcon" aria-label="Search riders or motorbikes" />
      </form>
      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
        <BmMenu :items="quickItems" width="w-60" class="max-lg:hidden">
          <template #trigger>
            <BmButton size="sm" :icon="Plus" class="max-sm:size-10 max-sm:px-0" aria-label="New"><span class="max-sm:sr-only">New</span></BmButton>
          </template>
        </BmMenu>
        <!-- Also under More → Appearance; dropped on the narrowest phones to give the business name room. -->
        <OwnerThemeToggle class="max-[399px]:hidden" />
        <BmNotificationBell endpoint="/org/notifications" all-href="/notifications" @open="openNotification" />
        <BmMenu :items="userItems" width="w-64" @select="onUserMenu">
          <template #trigger>
            <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-field sm:size-10" aria-label="Account menu">
              <BmAvatar :name="auth.user?.fullName ?? '?'" size="sm" />
            </button>
          </template>
          <template #header>
            <div class="border-b border-line px-3 pt-2 pb-3">
              <p class="truncate text-body font-bold text-ink">{{ auth.user?.fullName }}</p>
              <p class="truncate text-small text-ink-muted">{{ auth.user?.phone ?? auth.user?.email }}</p>
              <div class="mt-3 grid grid-cols-3 gap-1 rounded-full bg-field p-1">
                <button
                  v-for="o in themeOptions"
                  :key="o.key"
                  type="button"
                  :class="['flex items-center justify-center gap-1 rounded-full py-1.5 text-caption font-semibold', theme.preference.value === o.key ? 'bg-surface text-ink shadow-card' : 'text-ink-muted']"
                  :aria-pressed="theme.preference.value === o.key"
                  @click.stop="theme.set(o.key, $event)"
                >
                  <component :is="o.icon" :size="13" /> {{ o.label }}
                </button>
              </div>
            </div>
          </template>
        </BmMenu>
      </div>
    </header>

    <div v-if="org && (org.status === 'SUSPENDED' || org.status === 'DEACTIVATED')" class="border-b border-danger/30 bg-danger-bg px-4 py-2.5 text-center text-small font-semibold text-danger sm:px-8">
      This organisation is {{ org.status.toLowerCase() }}. Records are read-only — contact EndeshaPay support.
    </div>

    <NuxtLink
      v-if="billingNotice"
      to="/billing"
      :class="[
        'flex items-center justify-center gap-2 border-b px-4 py-2.5 text-center text-small font-semibold sm:px-8',
        billingNotice.tone === 'danger' ? 'border-danger/30 bg-danger-bg text-danger' : billingNotice.tone === 'warning' ? 'border-warning/30 bg-warning-bg text-warning' : 'border-info/30 bg-info-bg text-info',
      ]"
    >
      <span>{{ billingNotice.text }}</span>
      <span class="shrink-0 underline underline-offset-2">{{ auth.role === 'OWNER' ? 'Pay now' : 'See billing' }}</span>
    </NuxtLink>

    <main class="mx-auto w-full max-w-[1600px] px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8 lg:pb-8">
      <OwnerSectionSwitcher />
      <slot />
    </main>

    <OwnerTabBar />
  </div>
</template>
