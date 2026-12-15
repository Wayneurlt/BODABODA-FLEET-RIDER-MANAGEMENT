<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'primary' | 'danger';
    requireReason?: boolean;
    reasonLabel?: string;
    reasonPlaceholder?: string;
    loading?: boolean;
  }>(),
  { confirmLabel: 'Confirm', cancelLabel: 'Cancel', tone: 'primary', reasonLabel: 'Reason' },
);
const emit = defineEmits<{ confirm: [reason?: string] }>();
const open = defineModel<boolean>('open', { default: false });
const reason = ref('');
const error = ref('');

watch(open, (v) => {
  if (v) {
    reason.value = '';
    error.value = '';
  }
});

function confirm() {
  if (props.requireReason) {
    if (reason.value.trim().length < 3) {
      error.value = `${props.reasonLabel} must be at least 3 characters`;
      return;
    }
    emit('confirm', reason.value.trim());
  } else {
    emit('confirm');
  }
}
</script>

<template>
  <BmModal v-model:open="open" :title="title" size="sm">
    <p v-if="message" class="text-body text-ink-muted">{{ message }}</p>
    <slot />
    <BmTextarea v-if="requireReason" v-model="reason" class="mt-4" :label="reasonLabel" :placeholder="reasonPlaceholder" :error="error" :rows="3" required />
    <template #footer>
      <BmButton variant="secondary" :disabled="loading" @click="open = false">{{ cancelLabel }}</BmButton>
      <BmButton :variant="tone === 'danger' ? 'danger' : 'primary'" :loading="loading" @click="confirm">{{ confirmLabel }}</BmButton>
    </template>
  </BmModal>
</template>
