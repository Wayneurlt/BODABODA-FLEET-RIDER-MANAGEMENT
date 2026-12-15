<script setup lang="ts">
// Pages set a short title ("Riders"); the brand is appended once. The static HTML keeps the plain
// "EndeshaPay" from nuxt.config, so no page ever reads "EndeshaPay · EndeshaPay".
useHead({ titleTemplate: (title) => (title && title !== 'EndeshaPay' ? `${title} · EndeshaPay` : 'EndeshaPay') });
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <BmToaster />
  <BmSplash />
</template>
