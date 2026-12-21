<script setup lang="ts">
/**
 * Phones: the pages inside the current tab (e.g. Money → Payments · Expenses · Reports),
 * one tap apart. Desktop has the sidebar, so this hides at lg.
 */
const { currentSection } = useOwnerNav();
const route = useRoute();
const items = computed(() => (currentSection.value && currentSection.value.key !== 'today' && currentSection.value.key !== 'more' ? currentSection.value.items : []));
const isOn = (to: string) => route.path === to || route.path.startsWith(`${to}/`);
</script>

<template>
  <nav v-if="items.length > 1" :aria-label="currentSection?.label" class="-mx-4 -mt-1 mb-4 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:hidden">
    <ul class="flex w-max gap-2">
      <li v-for="i in items" :key="i.to">
        <NuxtLink
          :to="i.to"
          :aria-current="isOn(i.to) ? 'page' : undefined"
          :class="[
            'inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-small font-semibold ring-1 transition-colors',
            isOn(i.to) ? 'bg-brand-700 text-white ring-brand-700' : 'bg-surface text-ink-muted ring-line hover:text-ink',
          ]"
        >
          <component :is="i.icon" :size="16" aria-hidden="true" />
          {{ i.label }}
          <span v-if="i.badge && i.badge() > 0" class="rounded-full bg-warning px-1.5 text-[11px] font-bold leading-5 text-white">{{ i.badge() }}</span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
