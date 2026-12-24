<script setup lang="ts">
import type { NuxtError } from '#app';
import { CloudOff, Compass, RotateCw, TriangleAlert } from 'lucide-vue-next';

/**
 * Shared error page for the owner, rider and admin apps: a wrong link, a lost connection or a
 * crash gets a plain-language screen in the app's own look, with one big way out.
 * Technical details never reach the screen; they stay in the console for whoever is debugging.
 */
const props = defineProps<{ error: NuxtError }>();

const notFound = computed(() => props.error.statusCode === 404);
const offline = ref(import.meta.client && !navigator.onLine);

const view = computed(() => {
  if (notFound.value) return { icon: Compass, title: 'This page does not exist', body: 'The link may be old or typed wrong. Your information is safe.' };
  if (offline.value) return { icon: CloudOff, title: 'No internet connection', body: 'Check your data or Wi-Fi, then try again.' };
  return { icon: TriangleAlert, title: 'Something went wrong', body: 'This was our mistake, not yours. Try again, or go back to the start.' };
});

useHead({ title: () => view.value.title });
if (import.meta.client && !notFound.value) console.error(props.error);

const goHome = () => clearError({ redirect: '/' });
const retry = () => window.location.reload();
</script>

<template>
  <main class="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 py-12 text-center text-ink">
    <span class="flex size-20 items-center justify-center rounded-full bg-field text-ink-muted">
      <component :is="view.icon" :size="36" aria-hidden="true" />
    </span>
    <h1 class="mt-6 max-w-sm text-h2 font-bold">{{ view.title }}</h1>
    <p class="mt-2 max-w-sm text-body-lg text-ink-muted">{{ view.body }}</p>
    <div class="mt-8 flex w-full max-w-xs flex-col gap-3">
      <BmButton variant="primary" size="lg" block @click="goHome">Go to the start</BmButton>
      <BmButton v-if="!notFound" variant="outline" size="lg" block :icon="RotateCw" @click="retry">Try again</BmButton>
    </div>
    <p v-if="notFound" class="mt-6 text-small text-ink-faint">Error 404</p>
  </main>
</template>
