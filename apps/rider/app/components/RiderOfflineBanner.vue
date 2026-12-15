<script setup lang="ts">
import { WifiOff } from 'lucide-vue-next';

const online = useOnline();
</script>

<template>
  <Transition name="fade">
    <div
      v-if="!online"
      role="status"
      class="flex items-center gap-2 bg-warning-bg px-4 py-2.5 text-small font-semibold text-warning"
    >
      <WifiOff class="size-4 shrink-0" aria-hidden="true" />
      You're offline. Showing your last update.
    </div>
  </Transition>
</template>
