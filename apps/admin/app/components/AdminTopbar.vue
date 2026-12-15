<script setup lang="ts">
import type { Component } from 'vue';
import { Building2, KeyRound, LogOut, Menu, Monitor, Moon, Plus, Search as SearchIcon, Sun } from 'lucide-vue-next';

/** Console top bar — same anatomy as the owner's: search left; New, theme, account right. */
defineEmits<{ menu: [] }>();
const auth = useAuthStore();
const theme = useTheme();
const router = useRouter();
const t = useAdminText();
const search = ref('');

/** Phone numbers and e-mail addresses find people; anything else finds organisations. */
function submitSearch() {
  const q = search.value.trim();
  if (!q) return;
  const looksLikePerson = q.includes('@') || /^\+?\d[\d\s]{5,}$/.test(q);
  void router.push({ path: looksLikePerson ? '/users' : '/organizations', query: { q } });
  search.value = '';
}

const newItems = [{ key: 'org', label: 'New organisation', icon: Building2, to: '/organizations/new' }];

const menuItems = [
  { key: 'password', label: 'Change password', icon: KeyRound, to: '/change-password' },
  { key: 'd1', label: '', divider: true },
  { key: 'logout', label: 'Sign out', icon: LogOut, danger: true },
];
const themeOptions: Array<{ key: 'light' | 'dark' | 'system'; icon: Component; label: string }> = [
  { key: 'light', icon: Sun, label: 'Light' },
  { key: 'dark', icon: Moon, label: 'Dark' },
  { key: 'system', icon: Monitor, label: 'System' },
];
function onSelect(key: string) {
  if (key === 'logout') void auth.logout();
}
</script>

<template>
  <header class="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-b border-line bg-canvas/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur sm:gap-3 sm:px-6 lg:h-14 lg:px-8">
    <button
      type="button"
      class="-ml-1 flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-field lg:hidden"
      aria-label="Open navigation"
      @click="$emit('menu')"
    >
      <Menu :size="20" aria-hidden="true" />
    </button>
    <NuxtLink to="/" class="flex min-w-0 items-center gap-2 md:hidden" aria-label="Overview">
      <BmWordmark size="sm" />
    </NuxtLink>
    <form class="hidden max-w-sm flex-1 md:block" role="search" @submit.prevent="submitSearch">
      <BmInput v-model="search" placeholder="Search organisations, phones, e-mails…" size="sm" :icon="SearchIcon" aria-label="Search organisations or users" />
    </form>
    <span v-if="auth.role === 'SUPPORT'" class="hidden rounded-badge bg-info-bg px-2 py-0.5 text-[11px] font-bold text-info sm:inline">Read-only</span>
    <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
      <BmMenu v-if="t.canWrite.value" :items="newItems" width="w-60">
        <template #trigger>
          <BmButton size="sm" :icon="Plus" class="max-sm:size-10 max-sm:px-0" aria-label="New"><span class="max-sm:sr-only">New</span></BmButton>
        </template>
      </BmMenu>
      <BmThemeToggle ghost />
      <BmMenu :items="menuItems" width="w-64" @select="onSelect">
        <template #trigger>
          <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-field sm:size-10" aria-label="Account menu">
            <BmAvatar :name="auth.user?.fullName ?? 'Admin'" size="sm" />
          </button>
        </template>
        <template #header>
          <div class="border-b border-line px-3 pt-2 pb-3">
            <p class="truncate text-body font-bold text-ink">{{ auth.user?.fullName }}</p>
            <p class="truncate text-small text-ink-muted">{{ auth.user?.email }}</p>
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
</template>
