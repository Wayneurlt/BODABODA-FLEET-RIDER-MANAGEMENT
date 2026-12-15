<script setup lang="ts">
/**
 * One-tap light/dark switch, as in the owner top bar. "System" stays in the
 * account menu. `ghost` = borderless (top bars); default = outlined (sign-in screens).
 */
import { Moon, Sun } from 'lucide-vue-next';

const props = defineProps<{ ghost?: boolean }>();
const theme = useTheme();
const isDark = computed(() => theme.resolved.value === 'dark');
</script>

<template>
  <button
    type="button"
    :class="[
      'grid size-11 place-items-center rounded-full text-ink-muted transition hover:bg-field hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime',
      props.ghost ? 'sm:size-10' : 'border border-line bg-surface',
    ]"
    :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
    :title="isDark ? 'Light mode' : 'Dark mode'"
    @click="theme.set(isDark ? 'light' : 'dark', $event)"
  >
    <Sun v-if="isDark" :size="20" aria-hidden="true" />
    <Moon v-else :size="20" aria-hidden="true" />
  </button>
</template>
