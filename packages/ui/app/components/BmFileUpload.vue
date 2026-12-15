<script setup lang="ts">
import { ref } from 'vue';
import { FileText, LoaderCircle, Upload } from 'lucide-vue-next';
import type { UploadedFile } from '@bodamanager/shared';
import { ApiError } from '../utils/api-error';

const props = withDefaults(
  defineProps<{ accept?: string; endpoint: string; label?: string; hint?: string; fields?: Record<string, string | null | undefined>; maxMb?: number }>(),
  { accept: 'image/jpeg,image/png,image/webp,application/pdf', label: 'Upload a file', hint: 'JPG, PNG, WEBP or PDF up to 10 MB', maxMb: 10 },
);
const emit = defineEmits<{ uploaded: [file: UploadedFile & Record<string, unknown>] }>();
const api = useApi();
const toast = useToast();
const busy = ref(false);
const dragging = ref(false);
const error = ref('');
const input = ref<HTMLInputElement | null>(null);

async function send(file: File) {
  error.value = '';
  if (file.size > props.maxMb * 1024 * 1024) {
    error.value = `File is larger than ${props.maxMb} MB`;
    return;
  }
  const form = new FormData();
  form.append('file', file);
  for (const [k, v] of Object.entries(props.fields ?? {})) if (v) form.append(k, v);
  busy.value = true;
  try {
    const res = await api.upload<UploadedFile & Record<string, unknown>>(props.endpoint, form);
    emit('uploaded', res);
    toast.success('File uploaded', file.name);
  } catch (e) {
    error.value = ApiError.from(e).message;
  } finally {
    busy.value = false;
    if (input.value) input.value.value = '';
  }
}
function onChange(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void send(f);
}
function onDrop(e: DragEvent) {
  dragging.value = false;
  const f = e.dataTransfer?.files?.[0];
  if (f) void send(f);
}
</script>

<template>
  <div>
    <label
      :class="[
        'flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed px-6 py-6 text-center transition',
        dragging ? 'border-brand-400 bg-brand-50 dark:bg-brand-950/40' : 'border-line hover:border-brand-300 hover:bg-hover',
      ]"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <span class="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
        <LoaderCircle v-if="busy" :size="20" class="animate-spin" />
        <Upload v-else :size="20" />
      </span>
      <span class="text-body font-semibold text-ink">{{ busy ? 'Uploading…' : label }}</span>
      <span class="flex items-center gap-1 text-small text-ink-faint"><FileText :size="13" /> {{ hint }}</span>
      <input ref="input" type="file" class="sr-only" :accept="accept" :disabled="busy" @change="onChange" />
    </label>
    <p v-if="error" class="mt-2 text-small font-medium text-danger" role="alert">{{ error }}</p>
  </div>
</template>
