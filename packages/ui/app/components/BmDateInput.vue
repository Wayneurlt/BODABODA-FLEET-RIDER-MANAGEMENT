<script setup lang="ts">
import { computed, useId } from 'vue';
import { CalendarDays } from 'lucide-vue-next';

const props = defineProps<{ label?: string; error?: string; hint?: string; min?: string; max?: string; required?: boolean; id?: string; type?: 'date' | 'datetime-local'; size?: 'sm' | 'md' }>();
const model = defineModel<string | null | undefined>();
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);
</script>

<template>
  <BmField :label="label" :hint="hint" :error="error" :for-id="inputId" :required="required">
    <div
      :class="[
        'flex items-center gap-3 rounded-full bg-field px-4 ring-2 sm:px-5 ring-transparent transition focus-within:bg-surface focus-within:ring-brand-400',
        size === 'sm' ? 'h-11 sm:h-10' : 'h-[52px]',
        error ? 'ring-danger/70!' : '',
      ]"
    >
      <!-- The browser draws its own calendar button; on phones ours would take the room the date needs. -->
      <CalendarDays :size="18" class="shrink-0 text-ink-faint max-sm:hidden" aria-hidden="true" />
      <input
        :aria-label="($attrs['aria-label'] as string | undefined)"
        :id="inputId"
        v-model="model"
        :type="type ?? 'date'"
        :min="min"
        :max="max"
        :required="required"
        :aria-invalid="!!error || undefined"
        :class="['h-full min-w-0 flex-1 bg-transparent font-medium text-ink outline-none [color-scheme:inherit]', size === 'sm' ? 'text-base sm:text-small' : 'text-base sm:text-body']"
      />
    </div>
  </BmField>
</template>
