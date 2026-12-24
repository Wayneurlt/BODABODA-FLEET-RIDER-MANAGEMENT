<script setup lang="ts">
import { computed, ref, useId, type Component } from 'vue';
import { Eye, EyeOff } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    label?: string;
    hint?: string;
    error?: string;
    type?: string;
    placeholder?: string;
    icon?: Component;
    inputmode?: 'text' | 'decimal' | 'numeric' | 'tel' | 'email' | 'search' | 'url' | 'none';
    autocomplete?: string;
    required?: boolean;
    disabled?: boolean;
    id?: string;
    maxlength?: number;
    readonly?: boolean;
    size?: 'sm' | 'md' | 'lg';
  }>(),
  { type: 'text', size: 'md' },
);
const model = defineModel<string | number | null | undefined>();
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);
const reveal = ref(false);
const isPassword = computed(() => props.type === 'password');
const actualType = computed(() => (isPassword.value && reveal.value ? 'text' : props.type));
</script>

<template>
  <BmField :label="label" :hint="hint" :error="error" :for-id="inputId" :required="required">
    <div
      :class="[
        'group flex items-center gap-3 rounded-full bg-field ring-2 ring-transparent transition',
        size === 'sm' ? 'h-10 px-4' : size === 'lg' ? 'h-14 px-5' : 'h-[52px] px-5',
        'focus-within:bg-surface focus-within:ring-brand-400',
        error ? 'ring-danger/70!' : '',
        disabled ? 'opacity-60' : '',
      ]"
    >
      <slot name="leading">
        <component :is="icon" v-if="icon" :size="18" class="shrink-0 text-ink-faint" aria-hidden="true" />
      </slot>
      <input
        :aria-label="($attrs['aria-label'] as string | undefined)"
        :id="inputId"
        v-model="model"
        :type="actualType"
        :placeholder="placeholder"
        :inputmode="inputmode"
        :autocomplete="autocomplete"
        :required="required"
        :disabled="disabled"
        :readonly="readonly"
        :maxlength="maxlength"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined"
        class="h-full min-w-0 flex-1 bg-transparent text-base font-medium text-ink outline-none sm:text-body placeholder:font-normal placeholder:text-ink-faint"
      />
      <slot name="trailing">
        <button
          v-if="isPassword"
          type="button"
          class="-mr-1 rounded-full p-1.5 text-ink-faint hover:text-ink"
          :aria-label="reveal ? 'Hide password' : 'Show password'"
          @click="reveal = !reveal"
        >
          <EyeOff v-if="reveal" :size="18" />
          <Eye v-else :size="18" />
        </button>
      </slot>
    </div>
  </BmField>
</template>
