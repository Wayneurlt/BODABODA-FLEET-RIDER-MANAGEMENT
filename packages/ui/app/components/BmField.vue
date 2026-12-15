<script setup lang="ts">
import { CircleAlert } from 'lucide-vue-next';

/** Label + hint + error wrapper shared by every input. */
defineProps<{ label?: string; hint?: string; error?: string; forId?: string; required?: boolean }>();
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label v-if="label" :for="forId" class="text-small font-semibold text-ink">
      {{ label }}<span v-if="required" class="ml-0.5 text-danger" aria-hidden="true">*</span>
    </label>
    <slot />
    <p v-if="error" :id="forId ? `${forId}-error` : undefined" class="flex items-start gap-1.5 text-small font-medium text-danger" role="alert">
      <CircleAlert :size="14" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{{ error }}</span>
    </p>
    <p v-else-if="hint" :id="forId ? `${forId}-hint` : undefined" class="text-small text-ink-faint">{{ hint }}</p>
  </div>
</template>
