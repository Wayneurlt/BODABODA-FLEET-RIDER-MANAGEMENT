<script setup lang="ts">
import { Check, ChevronRight, KeyRound, LogOut, Monitor, Moon, Sun } from 'lucide-vue-next';
import type { Component } from 'vue';

useHead({ title: 'More' });

const auth = useAuthStore();
const theme = useTheme();
const { org, load } = useOrg();
const { moreGroups } = useOwnerNav();

onMounted(() => void load().catch(() => undefined));

// Desktop has the sidebar; send anyone who lands here on a wide screen to the overview.
onMounted(() => {
  if (window.matchMedia('(min-width: 1024px)').matches) void navigateTo('/', { replace: true });
});

const themeOptions: Array<{ key: 'light' | 'dark' | 'system'; icon: Component; label: string }> = [
  { key: 'light', icon: Sun, label: 'Light' },
  { key: 'dark', icon: Moon, label: 'Dark' },
  { key: 'system', icon: Monitor, label: 'Auto' },
];

const usage = computed(() => org.value?.usage);
const planName = computed(() =>
  org.value?.usage && !org.value.usage.billingEnforced ? 'Free' : (org.value?.subscription?.plan.name ?? (org.value?.status === 'TRIAL' ? 'Trial' : 'No')),
);

function switchOrg(id: string) {
  auth.setOrg(id);
  reloadNuxtApp({ path: '/' });
}
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-5">
    <!-- Business card -->
    <section class="bm-card flex items-center gap-4 p-4">
      <BmAvatar :name="auth.org?.name ?? '?'" size="lg" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-h3 font-bold text-ink">{{ auth.org?.name }}</p>
        <p class="truncate text-small text-ink-muted">{{ auth.user?.fullName }} · {{ auth.role === 'OWNER' ? 'Owner' : 'Manager' }}</p>
        <p v-if="usage" class="mt-1 text-caption text-ink-faint">
          {{ planName }} plan · {{ usage.motorbikes }}{{ usage.maxMotorbikes ? `/${usage.maxMotorbikes}` : '' }} bikes · {{ usage.riders }}{{ usage.maxRiders ? `/${usage.maxRiders}` : '' }} riders
        </p>
      </div>
    </section>

    <!-- Switch business (only when the user belongs to several) -->
    <section v-if="(auth.me?.memberships.length ?? 0) > 1">
      <h2 class="bm-eyebrow mb-2 px-1">Switch business</h2>
      <ul class="bm-card divide-y divide-line overflow-hidden">
        <li v-for="m in auth.me?.memberships" :key="m.organization.id">
          <button type="button" class="flex min-h-14 w-full items-center gap-3 px-4 text-left active:bg-hover" @click="switchOrg(m.organization.id)">
            <BmAvatar :name="m.organization.name" size="sm" />
            <span class="min-w-0 flex-1 truncate text-body font-semibold">{{ m.organization.name }}</span>
            <Check v-if="m.organization.id === auth.currentOrgId" :size="18" class="text-brand-600" aria-label="Current" />
          </button>
        </li>
      </ul>
    </section>

    <!-- Sections -->
    <section v-for="g in moreGroups" :key="g.label">
      <h2 class="bm-eyebrow mb-2 px-1">{{ g.label }}</h2>
      <ul class="bm-card divide-y divide-line overflow-hidden">
        <li v-for="item in g.items" :key="item.to">
          <NuxtLink :to="item.to" class="flex min-h-[60px] items-center gap-3.5 px-4 py-2.5 transition-colors hover:bg-hover active:bg-hover">
            <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              <component :is="item.icon" :size="19" aria-hidden="true" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-body font-semibold text-ink">{{ item.label }}</span>
              <span v-if="item.description" class="block truncate text-small text-ink-muted">{{ item.description }}</span>
            </span>
            <span v-if="item.badge && item.badge() > 0" class="bm-tabular rounded-full bg-warning-bg px-2 py-0.5 text-caption font-bold text-warning">{{ item.badge() }}</span>
            <ChevronRight :size="18" class="shrink-0 text-ink-faint" aria-hidden="true" />
          </NuxtLink>
        </li>
      </ul>
    </section>

    <!-- Account -->
    <section>
      <h2 class="bm-eyebrow mb-2 px-1">Account</h2>
      <div class="bm-card overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span class="text-body font-semibold text-ink">Appearance</span>
          <div class="grid grid-cols-3 gap-1 rounded-full bg-field p-1" role="radiogroup" aria-label="Appearance">
            <button
              v-for="o in themeOptions"
              :key="o.key"
              type="button"
              role="radio"
              :aria-checked="theme.preference.value === o.key"
              :class="['flex h-10 min-w-11 items-center justify-center gap-1 rounded-full px-2.5 text-caption font-semibold', theme.preference.value === o.key ? 'bg-surface text-ink shadow-card' : 'text-ink-muted']"
              @click="theme.set(o.key, $event)"
            >
              <component :is="o.icon" :size="14" aria-hidden="true" /> {{ o.label }}
            </button>
          </div>
        </div>
        <NuxtLink to="/change-password" class="flex min-h-14 items-center gap-3 border-t border-line px-4 hover:bg-hover active:bg-hover">
          <KeyRound :size="18" class="text-ink-muted" aria-hidden="true" />
          <span class="flex-1 text-body font-semibold">Change password</span>
          <ChevronRight :size="18" class="text-ink-faint" aria-hidden="true" />
        </NuxtLink>
        <button type="button" class="flex min-h-14 w-full items-center gap-3 border-t border-line px-4 text-left text-danger hover:bg-hover active:bg-hover" @click="auth.logout()">
          <LogOut :size="18" aria-hidden="true" />
          <span class="flex-1 text-body font-semibold">Sign out</span>
        </button>
      </div>
    </section>
  </div>
</template>
