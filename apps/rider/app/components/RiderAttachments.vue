<script setup lang="ts">
import { Paperclip, X } from 'lucide-vue-next';
import type { UploadedFile } from '@bodamanager/shared';

/** Upload up to `max` supporting documents via /me/files; v-model is the list of uploaded files. */
const model = defineModel<UploadedFile[]>({ default: () => [] });
const props = withDefaults(defineProps<{ max?: number; label?: string; hint?: string }>(), { max: 5 });

function add(file: UploadedFile) {
  if (model.value.length < props.max) model.value = [...model.value, file];
}
function remove(id: string) {
  model.value = model.value.filter((f) => f.id !== id);
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <ul v-if="model.length" class="flex flex-col gap-2">
      <li v-for="f in model" :key="f.id" class="flex items-center gap-2 rounded-control bg-field px-3 py-2 text-body">
        <Paperclip class="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate">{{ f.originalName }}</span>
        <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-hover" :aria-label="`Remove ${f.originalName}`" @click="remove(f.id)">
          <X class="size-4" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <BmFileUpload
      v-if="model.length < max"
      endpoint="/me/files"
      accept="image/jpeg,image/png,image/webp,application/pdf"
      :label="label ?? 'Add a photo or PDF (optional)'"
      @uploaded="add"
    />
    <p v-if="hint" class="text-small text-ink-muted">{{ hint }}</p>
  </div>
</template>
