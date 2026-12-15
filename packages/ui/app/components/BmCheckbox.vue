<script setup lang="ts">
import { Check } from 'lucide-vue-next';

defineProps<{ label?: string; description?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ default: false });
</script>

<template>
  <label :class="['inline-flex cursor-pointer items-start gap-3', disabled ? 'cursor-not-allowed opacity-60' : '']">
    <span class="relative mt-px inline-flex">
      <input v-model="model" type="checkbox" class="peer sr-only" :disabled="disabled" />
      <span
        class="flex size-[22px] items-center justify-center rounded-[6px] border-2 border-line bg-surface transition peer-checked:border-brand-400 peer-checked:bg-brand-400 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-400"
      >
        <Check v-if="model" :size="15" :stroke-width="3" class="text-brand-900" aria-hidden="true" />
      </span>
    </span>
    <span v-if="label || description || $slots.default" class="flex flex-col">
      <span class="text-body font-medium text-ink-muted"><slot>{{ label }}</slot></span>
      <span v-if="description" class="text-small text-ink-faint">{{ description }}</span>
    </span>
  </label>
</template>
