<script setup lang="ts">
import { Moon, Sun } from 'lucide-vue-next';

/** One-tap light/dark switch for the top bar. "Auto" stays available in More → Appearance. */
const theme = useTheme();
const isDark = computed(() => theme.resolved.value === 'dark');
</script>

<template>
  <button
    type="button"
    class="flex size-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-field hover:text-ink sm:size-10"
    :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
    :title="isDark ? 'Light mode' : 'Dark mode'"
    @click="theme.set(isDark ? 'light' : 'dark', $event)"
  >
    <Sun v-if="isDark" :size="20" aria-hidden="true" />
    <Moon v-else :size="20" aria-hidden="true" />
  </button>
</template>
