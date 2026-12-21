<script setup lang="ts">
/**
 * Signed-in rider shell.
 * - Phones and tablets (below lg): RiderHeader + content + RiderTabBar in a 480px column.
 * - Laptops (lg and up): the owner dashboard's shell, i.e. a 264px grouped sidebar, a 56px
 *   top bar and a wide content area. RiderHeader and RiderTabBar are hidden there.
 * Pages set `definePageMeta({ title, back })` for sub-screens, and `width` for laptops:
 * 'form' (720px, for short forms), 'wide' (the full content width, the home dashboard) or, by
 * default, a 960px reading column. Both narrower widths are centred in the content area.
 */
const route = useRoute();
// Rider identity (navy + boda orange, see assets/css/rider.css) applies only inside the
// signed-in shell; sign-in screens keep the shared brand look.
useHead({ htmlAttrs: { class: 'rider-app' }, meta: [{ name: 'theme-color', content: '#141a2e' }] });
const { refresh } = useRiderDashboard();
// Location sharing runs while the signed-in app is open, on every page; it stops on sign-out.
const sharing = useLocationSharing();
onBeforeUnmount(() => sharing.stop());
onMounted(() => {
  void sharing.load();
  // Shows the saved copy at once (if any) and revalidates; shared with the home page's call.
  void refresh();
});

const widthClass = computed(() => {
  const w = route.meta.width as 'wide' | 'form' | undefined;
  if (w === 'wide') return '';
  return w === 'form' ? 'lg:mx-auto lg:max-w-[720px]' : 'lg:mx-auto lg:max-w-[960px]';
});
</script>

<template>
  <div class="min-h-dvh bg-canvas lg:pl-[264px]">
    <RiderSidebar />
    <RiderTopbar />
    <div class="relative mx-auto flex min-h-dvh max-w-[480px] flex-col bg-canvas shadow-[0_0_0_1px_var(--color-line)] lg:min-h-0 lg:max-w-none lg:shadow-none">
      <RiderHeader class="lg:hidden" :title="route.meta.title as string | undefined" :back="route.meta.back as string | boolean | undefined" />
      <RiderOfflineBanner />
      <main class="flex-1 px-4 pb-28 pt-4 lg:mx-auto lg:w-full lg:max-w-[1600px] lg:px-8 lg:pb-12 lg:pt-8">
        <div :class="widthClass"><slot /></div>
      </main>
      <RiderTabBar class="lg:hidden" />
    </div>
  </div>
</template>
