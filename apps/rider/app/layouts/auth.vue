<template>
  <!-- Sign-in screens: full width so BmAuthLayout can split into two sides on laptops. -->
  <div class="min-h-dvh bg-surface">
    <RiderOfflineBanner />
    <slot />
  </div>
</template>
