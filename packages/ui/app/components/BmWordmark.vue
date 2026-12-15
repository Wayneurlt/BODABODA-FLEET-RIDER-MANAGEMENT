<script setup lang="ts">
withDefaults(defineProps<{ size?: 'sm' | 'md' | 'lg' | 'xl'; tone?: 'dark' | 'light' }>(), { size: 'md', tone: 'dark' });
</script>

<template>
  <span
    :class="[
      'inline-flex items-baseline font-extrabold tracking-[-0.03em] leading-none',
      { sm: 'text-[18px]', md: 'text-[22px]', lg: 'text-[30px]', xl: 'text-display' }[size],
      tone === 'light' ? 'text-white' : 'text-brand-950 dark:text-ink',
    ]"
    aria-label="BodaManager"
  >
    Boda<span class="text-brand-400">Manager</span><span class="text-brand-400">.</span>
  </span>
</template>
