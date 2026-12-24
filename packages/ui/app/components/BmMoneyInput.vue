<script setup lang="ts">
import { computed, useId } from 'vue';

const props = withDefaults(
  defineProps<{ label?: string; hint?: string; error?: string; currency?: string; placeholder?: string; required?: boolean; disabled?: boolean; id?: string; size?: 'md' | 'lg' }>(),
  { currency: 'KES', placeholder: '0', size: 'md' },
);
const model = defineModel<string | number | null | undefined>();
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);

function onInput(e: Event) {
  const raw = (e.target as HTMLInputElement).value.replace(/[^\d.]/g, '');
  const [whole = '', ...rest] = raw.split('.');
  model.value = rest.length ? `${whole}.${rest.join('').slice(0, 2)}` : whole;
}
function onBlur() {
  if (!model.value) return;
  const n = Number(model.value);
  if (Number.isFinite(n)) model.value = Number.isInteger(n) ? String(n) : n.toFixed(2);
}
const display = computed(() => (model.value === null || model.value === undefined ? '' : String(model.value)));
</script>

<template>
  <BmField :label="label" :hint="hint" :error="error" :for-id="inputId" :required="required">
    <div
      :class="[
        'flex items-center gap-3 rounded-full bg-field px-5 ring-2 ring-transparent transition focus-within:bg-surface focus-within:ring-brand-400',
        size === 'lg' ? 'h-16' : 'h-[52px]',
        error ? 'ring-danger/70!' : '',
      ]"
    >
      <span class="text-small font-bold tracking-wide text-ink-faint">{{ currency }}</span>
      <input
        :aria-label="($attrs['aria-label'] as string | undefined)"
        :id="inputId"
        :value="display"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        :placeholder="placeholder"
        :required="required"
        :disabled="disabled"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined"
        :class="['bm-tabular h-full min-w-0 flex-1 bg-transparent font-bold text-ink outline-none placeholder:text-ink-faint', size === 'lg' ? 'text-h1' : 'text-body-lg']"
        @input="onInput"
        @blur="onBlur"
      />
    </div>
  </BmField>
</template>
