<script setup lang="ts">
import { computed, useId } from 'vue';
import { ChevronDown } from 'lucide-vue-next';

const props = defineProps<{
  options: Array<{ label: string; value: string | number | null; disabled?: boolean }>;
  label?: string;
  error?: string;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  size?: 'sm' | 'md';
}>();
const model = defineModel<string | number | null | undefined>();
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);
</script>

<template>
  <BmField :label="label" :hint="hint" :error="error" :for-id="inputId" :required="required">
    <div class="relative">
      <select
        :aria-label="($attrs['aria-label'] as string | undefined)"
        :id="inputId"
        v-model="model"
        :required="required"
        :disabled="disabled"
        :aria-invalid="!!error || undefined"
        :class="[
          'w-full cursor-pointer appearance-none rounded-full bg-field pl-5 pr-11 font-medium text-ink outline-none ring-2 ring-transparent transition focus:bg-surface focus:ring-brand-400 disabled:opacity-60',
          size === 'sm' ? 'h-11 text-base sm:h-10 sm:text-small' : 'h-[52px] text-base sm:text-body',
          error ? 'ring-danger/70' : '',
          model === '' || model === null || model === undefined ? 'text-ink-faint' : '',
        ]"
      >
        <option v-if="placeholder" :value="model === null ? null : ''" disabled>{{ placeholder }}</option>
        <option v-for="o in options" :key="String(o.value)" :value="o.value" :disabled="o.disabled" class="text-ink">{{ o.label }}</option>
      </select>
      <ChevronDown :size="18" class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
    </div>
  </BmField>
</template>
