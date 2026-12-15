<script setup lang="ts">
/**
 * Shared sign-in layout for all three products (Rider, Owner, Console).
 *  - Phone: the Rider sign-in, i.e. gradient hero (wordmark, tagline, waving rider) above the form.
 *  - Laptop (lg+): two sides; the gradient brand panel on the left and the form on the right.
 * Every product shows the EndeshaPay wordmark; they differ only in the role chip.
 *   tone "rider"   → chip "Rider"
 *   tone "brand"   → chip "Owner"
 *   tone "console" → chip "Staff only"
 * `compact` hides the illustration on phones (secondary screens such as forgot password).
 */
import { Bike, Briefcase, Lock } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{ tagline?: string; eyebrow?: string; badge?: string; tone?: 'brand' | 'console' | 'rider'; compact?: boolean }>(),
  { tone: 'brand', compact: false },
);

const chip = computed(() => props.badge ?? (props.tone === 'console' ? 'Staff only' : props.tone === 'brand' ? 'Owner' : 'Rider'));
const chipIcon = computed(() => (props.tone === 'console' ? Lock : props.tone === 'brand' ? Briefcase : Bike));
const text = computed(
  () =>
    props.tagline ??
    ({ rider: 'Your daily target, simple and clear.', console: 'Run the platform, safely.', brand: 'Your fleet, every shilling accounted for.' })[props.tone],
);
const year = new Date().getFullYear();

// Paint the status-bar area green on phones; removed again when the sign-in screen unmounts.
useHead({ htmlAttrs: { class: 'bm-auth-page' }, meta: [{ name: 'theme-color', content: '#24360d', key: 'theme-color' }] });
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-surface lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
    <!-- Brand side: top hero on phones, full-height left panel on laptops -->
    <section
      class="relative overflow-hidden rounded-b-hero bg-gradient-to-br from-brand-900 via-brand-700 to-brand-400 px-6 pt-[calc(env(safe-area-inset-top)+2rem)] text-white lg:flex lg:min-h-dvh lg:flex-col lg:rounded-none lg:px-14 lg:pt-14 lg:pb-12"
      :class="compact ? 'pb-6' : 'pb-4'"
    >
      <div class="pointer-events-none absolute -right-28 -bottom-28 hidden size-96 rounded-full bg-white/5 lg:block" aria-hidden="true" />
      <div class="pointer-events-none absolute -top-20 left-1/3 hidden size-64 rounded-full bg-brand-400/15 lg:block" aria-hidden="true" />

      <div class="relative z-10 max-w-[58%] lg:max-w-none">
        <p class="text-[2.125rem] font-extrabold leading-none tracking-tight lg:text-[2.5rem]">
          Endesha<span class="text-lime">Pay</span><span class="text-lime">.</span>
        </p>
        <span
          v-if="chip"
          class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-caption font-bold uppercase tracking-wider text-white"
        >
          <component :is="chipIcon" class="size-3.5" aria-hidden="true" />
          {{ chip }}
        </span>
        <p v-if="eyebrow" class="mt-3 text-caption font-bold uppercase tracking-[0.12em] text-brand-200 lg:mt-16">{{ eyebrow }}</p>
        <p class="mt-2 text-body-lg leading-snug text-white/85 lg:mt-16 lg:max-w-md lg:text-[2.25rem] lg:leading-[1.15] lg:font-extrabold lg:tracking-tight lg:text-white">
          {{ text }}
        </p>
      </div>

      <BmRiderIllustration
        waving
        class="relative z-0 -mt-16 -mr-4 -mb-2 ml-auto block h-48 w-auto lg:m-0 lg:mt-auto lg:h-auto lg:w-full lg:max-w-[34rem] lg:self-center"
        :class="compact ? 'hidden lg:block' : ''"
      />

      <p class="relative z-10 hidden pt-8 text-small text-white/60 lg:block">© {{ year }} EndeshaPay · Built for Kenyan bodaboda businesses</p>
    </section>

    <!-- Form side -->
    <section class="relative flex flex-1 flex-col px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:items-center lg:justify-center lg:px-16 lg:py-12">
      <!-- Light/dark switch: Owner and Console only (the Rider app is light-only, DESIGN_SYSTEM §9). -->
      <div v-if="tone !== 'rider'" class="mb-4 flex justify-end lg:absolute lg:top-6 lg:right-6 lg:mb-0">
        <BmThemeToggle />
      </div>
      <div class="flex w-full flex-1 flex-col lg:max-w-md lg:flex-none">
        <slot />
      </div>
    </section>
  </div>
</template>
