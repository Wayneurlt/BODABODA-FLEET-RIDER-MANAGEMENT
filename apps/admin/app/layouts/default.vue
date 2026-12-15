<script setup lang="ts">
/** Laptop: fixed 264px sidebar like the owner app. Phone/tablet: hamburger drawer. */
const mobileOpen = ref(false);
const route = useRoute();
watch(() => route.fullPath, () => (mobileOpen.value = false));
</script>

<template>
  <div class="min-h-dvh lg:pl-[264px]">
    <aside class="fixed inset-y-0 left-0 z-50 hidden lg:block" aria-label="Main navigation">
      <AdminSidebar />
    </aside>
    <Transition name="fade">
      <div v-if="mobileOpen" class="fixed inset-0 z-50 lg:hidden">
        <div class="absolute inset-0 bg-black/50" aria-hidden="true" @click="mobileOpen = false" />
        <div class="relative h-full w-[264px] max-w-[85vw] animate-[bm-fade-in_160ms_ease-out] shadow-pop" role="dialog" aria-modal="true" aria-label="Navigation">
          <AdminSidebar @navigate="mobileOpen = false" />
        </div>
      </div>
    </Transition>
    <AdminTopbar @menu="mobileOpen = true" />
    <main class="mx-auto w-full max-w-[1600px] px-4 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8 lg:pb-8">
      <slot />
    </main>
  </div>
</template>
