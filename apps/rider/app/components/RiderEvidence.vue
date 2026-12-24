<script setup lang="ts">
import { Camera, FileText, ImagePlus, LoaderCircle, RotateCw, X } from 'lucide-vue-next';
import type { UploadedFile } from '@endeshapay/shared';

/**
 * Evidence photos for a report. Phones first:
 *  - "Take photo" opens the camera straight away (capture), "From gallery" picks saved photos or a PDF;
 *  - photos are shrunk on the phone (long side 1600px, JPEG) before upload: a 6 MB camera shot
 *    becomes ~300 KB, which saves data and stays far under the 10 MB limit;
 *  - each photo uploads on its own, shows progress, and can be retried or removed.
 * v-model holds the uploaded files; `busy` is true while any upload is still running.
 */
const model = defineModel<UploadedFile[]>({ default: () => [] });
const busy = defineModel<boolean>('busy', { default: false });
const props = withDefaults(defineProps<{ purpose: 'incident' | 'maintenance'; max?: number; hint?: string }>(), { max: 6 });

const api = useApi();
const online = useOnline();

interface Item {
  key: string;
  name: string;
  preview: string | null; // object URL for images
  state: 'uploading' | 'done' | 'failed';
  error?: string;
  blob: Blob;
  file?: UploadedFile;
}
const items = ref<Item[]>([]);
const camera = ref<HTMLInputElement | null>(null);
const gallery = ref<HTMLInputElement | null>(null);
const notice = ref('');

const room = computed(() => props.max - items.value.length);
watch(
  items,
  (list) => {
    busy.value = list.some((i) => i.state === 'uploading');
    model.value = list.filter((i) => i.state === 'done' && i.file).map((i) => i.file!);
  },
  { deep: true },
);

/** Shrink a photo on the phone. Falls back to the original when the browser cannot decode it. */
async function shrink(file: File): Promise<{ blob: Blob; name: string }> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return { blob: file, name: file.name };
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.8));
    if (!blob || blob.size >= file.size) return { blob: file, name: file.name };
    return { blob, name: `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg` };
  } catch {
    return { blob: file, name: file.name };
  }
}

async function send(item: Item) {
  item.state = 'uploading';
  item.error = undefined;
  const form = new FormData();
  form.append('purpose', props.purpose);
  form.append('file', item.blob, item.name);
  try {
    item.file = await api.upload<UploadedFile>('/me/files', form);
    item.state = 'done';
  } catch (e: any) {
    item.state = 'failed';
    // Short words: this sits on top of a small thumbnail.
    item.error =
      e?.code === 'NETWORK_ERROR' || !online.value ? 'No internet'
      : /Only JPG/.test(e?.message ?? '') ? 'Not a photo or PDF'
      : /10 MB/.test(e?.message ?? '') ? 'Too big'
      : 'Upload failed';
  }
}

async function onPick(e: Event) {
  const input = e.target as HTMLInputElement;
  const picked = [...(input.files ?? [])];
  input.value = '';
  notice.value = picked.length > room.value ? `Only ${props.max} photos per report. The first ${Math.max(room.value, 0)} were added.` : '';
  for (const f of picked.slice(0, Math.max(room.value, 0))) {
    const { blob, name } = await shrink(f);
    if (blob.size > 10 * 1024 * 1024) {
      notice.value = `${f.name} is too big (over 10 MB).`;
      continue;
    }
    const item = reactive<Item>({
      key: `${Date.now()}-${Math.random()}`,
      name,
      preview: blob.type.startsWith('image/') ? URL.createObjectURL(blob) : null,
      state: 'uploading',
      blob,
    });
    items.value.push(item);
    void send(item);
  }
}

function remove(key: string) {
  const i = items.value.find((x) => x.key === key);
  if (i?.preview) URL.revokeObjectURL(i.preview);
  items.value = items.value.filter((x) => x.key !== key);
}
onBeforeUnmount(() => items.value.forEach((i) => i.preview && URL.revokeObjectURL(i.preview)));
</script>

<template>
  <div class="flex flex-col gap-3">
    <ul v-if="items.length" class="grid grid-cols-3 gap-2" aria-label="Photos added">
      <li v-for="i in items" :key="i.key" class="relative aspect-square overflow-hidden rounded-control border border-line bg-field">
        <img v-if="i.preview" :src="i.preview" :alt="i.name" class="size-full object-cover" />
        <span v-else class="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-small text-ink-muted">
          <FileText class="size-6" aria-hidden="true" />
          <span class="line-clamp-2 break-all">{{ i.name }}</span>
        </span>
        <span v-if="i.state === 'uploading'" class="absolute inset-0 flex items-center justify-center bg-black/40 text-white" role="status">
          <LoaderCircle class="size-7 animate-spin" aria-hidden="true" /><span class="sr-only">Uploading {{ i.name }}</span>
        </span>
        <button
          v-else-if="i.state === 'failed'"
          type="button"
          class="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 px-1 text-center text-small font-bold text-white"
          @click="send(i)"
        >
          <RotateCw class="size-6" aria-hidden="true" />
          {{ i.error }}. Tap to retry
        </button>
        <button
          type="button"
          class="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-black/60 text-white"
          :aria-label="`Remove ${i.name}`"
          @click="remove(i.key)"
        >
          <X class="size-5" aria-hidden="true" />
        </button>
      </li>
    </ul>

    <div v-if="room > 0" class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="flex min-h-20 flex-col items-center justify-center gap-1 rounded-card border-2 border-dashed border-brand-300 bg-brand-50 px-2 py-3 font-bold text-brand-800 hover:border-brand-400 dark:bg-brand-950/40 dark:text-brand-200"
        @click="camera?.click()"
      >
        <Camera class="size-7" aria-hidden="true" />
        Take photo
      </button>
      <button
        type="button"
        class="flex min-h-20 flex-col items-center justify-center gap-1 rounded-card border-2 border-dashed border-line bg-surface px-2 py-3 font-bold text-ink hover:border-brand-300"
        @click="gallery?.click()"
      >
        <ImagePlus class="size-7 text-ink-muted" aria-hidden="true" />
        From gallery
      </button>
      <input ref="camera" type="file" class="sr-only" accept="image/*" capture="environment" tabindex="-1" aria-hidden="true" @change="onPick" />
      <input ref="gallery" type="file" class="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" multiple tabindex="-1" aria-hidden="true" @change="onPick" />
    </div>
    <p class="text-small text-ink-muted">
      {{ hint }}<template v-if="hint"> </template>{{ items.length }} of {{ max }} added.
    </p>
    <p v-if="notice" role="alert" class="text-small font-semibold text-warning">{{ notice }}</p>
  </div>
</template>
