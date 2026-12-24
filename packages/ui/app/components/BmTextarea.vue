<script setup lang="ts">
import { computed, useId } from 'vue';

const props = withDefaults(defineProps<{ label?: string; error?: string; hint?: string; rows?: number; placeholder?: string; required?: boolean; maxlength?: number; id?: string }>(), { rows: 3 });
const model = defineModel<string | null | undefined>();
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);
</script>

<template>
  <BmField :label="label" :hint="hint" :error="error" :for-id="inputId" :required="required">
    <textarea
      :aria-label="($attrs['aria-label'] as string | undefined)"
      :id="inputId"
      v-model="model"
      :rows="rows"
      :placeholder="placeholder"
      :required="required"
      :maxlength="maxlength"
      :aria-invalid="!!error || undefined"
      :class="[
        'w-full resize-y rounded-[16px] bg-field px-5 py-3.5 text-base font-medium sm:text-body text-ink outline-none ring-2 ring-transparent transition placeholder:font-normal placeholder:text-ink-faint focus:bg-surface focus:ring-brand-400',
        error ? 'ring-danger/70' : '',
      ]"
    />
  </BmField>
</template>
