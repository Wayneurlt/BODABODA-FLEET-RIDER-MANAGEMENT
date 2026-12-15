<script setup lang="ts">
import type { Component } from 'vue';

/**
 * Laptop sidebar shared by the owner, rider and console apps.
 *
 * Anatomy: a brand-gradient "hero" card (wordmark + who is signed in — echoes the
 * sign-in screens), grouped pill rows, and an optional footer card. The active row is
 * the app's primary gradient pill (`bm-gradient-cta`), so each app keeps its own
 * identity for free: olive/lime for owner and console, navy/orange for riders
 * (see apps/rider/app/assets/css/rider.css).
 *
 * Positioning is the caller's job (fixed aside on lg+, or inside a phone drawer).
 */
export interface BmSidebarItem {
  to: string;
  label: string;
  icon: Component;
  /** Count shown as a pill; 0 hides it. */
  badge?: number | (() => number);
  /** Match only the exact path (for "/"). */
  exact?: boolean;
  /** Custom active test (overrides `exact`). */
  match?: (path: string) => boolean;
}
export interface BmSidebarGroup {
  label: string;
  items: BmSidebarItem[];
}

const props = defineProps<{ groups: BmSidebarGroup[]; label?: string }>();
const emit = defineEmits<{ navigate: [] }>();
const route = useRoute();

function active(item: BmSidebarItem) {
  if (item.match) return item.match(route.path);
  if (item.exact || item.to === '/') return route.path === item.to;
  return route.path === item.to || route.path.startsWith(`${item.to}/`);
}
function badge(item: BmSidebarItem) {
  const n = typeof item.badge === 'function' ? item.badge() : (item.badge ?? 0);
  return n > 99 ? '99+' : n > 0 ? String(n) : '';
}
</script>

<template>
  <div class="flex h-full w-[264px] flex-col border-r border-line bg-surface">
    <!-- Hero -->
    <div class="bm-gradient relative m-3 mb-1.5 shrink-0 overflow-hidden rounded-[22px] px-4 pt-3.5 pb-3 text-white shadow-cta">
      <span class="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full bg-white/10" aria-hidden="true" />
      <span class="pointer-events-none absolute -right-2 -bottom-12 size-20 rounded-full bg-white/5" aria-hidden="true" />
      <div class="relative flex items-center gap-2">
        <slot name="brand" />
      </div>
      <div v-if="$slots.identity" class="relative mt-2.5">
        <slot name="identity" />
      </div>
    </div>

    <!-- Navigation -->
    <nav :aria-label="props.label ?? 'Main navigation'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div v-for="g in props.groups" :key="g.label" class="mt-2.5 first:mt-1">
        <p class="px-3 pb-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-faint">{{ g.label }}</p>
        <ul class="flex flex-col gap-0.5">
          <li v-for="item in g.items" :key="item.to">
            <NuxtLink
              :to="item.to"
              :aria-current="active(item) ? 'page' : undefined"
              :class="[
                'group flex h-10 items-center gap-2.5 rounded-full pr-3 pl-1.5 text-[14px] font-semibold transition lg:h-8',
                active(item) ? 'bm-gradient-cta text-white shadow-cta' : 'text-ink-muted hover:bg-hover hover:text-ink',
              ]"
              @click="emit('navigate')"
            >
              <span
                :class="[
                  'grid size-7 shrink-0 lg:size-6 place-items-center rounded-full transition',
                  active(item) ? 'bg-white/15 text-white' : 'text-ink-faint group-hover:bg-field group-hover:text-brand-600 dark:group-hover:text-brand-300',
                ]"
              >
                <component :is="item.icon" :size="16" aria-hidden="true" />
              </span>
              <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
              <span
                v-if="badge(item)"
                :class="[
                  'bm-tabular min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold',
                  active(item) ? 'bg-white/20 text-white' : 'bg-warning-bg text-warning',
                ]"
              >{{ badge(item) }}</span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </nav>

    <div v-if="$slots.footer" class="shrink-0 px-3 pb-3">
      <slot name="footer" />
    </div>
  </div>
</template>
