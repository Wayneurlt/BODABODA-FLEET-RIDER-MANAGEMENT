<script setup lang="ts">
import { FileText, ImageOff } from 'lucide-vue-next';
import type { AttachmentDto, FileUrl } from '@endeshapay/shared';

/** Evidence photos on an incident or maintenance record. Signed links are fetched when shown; tap opens the full-screen viewer (PDFs open in a new tab). */
const props = defineProps<{ attachments: AttachmentDto[] }>();
const api = useApi();
const toast = useToast();
const urls = ref<Record<string, string | null>>({});

watch(
  () => props.attachments.map((a) => a.fileId).join(),
  () => {
    for (const a of props.attachments) {
      if (a.fileId in urls.value) continue;
      urls.value[a.fileId] = null;
      api
        .get<FileUrl>(`/org/files/${a.fileId}/url`)
        .then((r) => (urls.value[a.fileId] = r.url))
        .catch(() => undefined);
    }
  },
  { immediate: true },
);

const isImage = (a: AttachmentDto) => a.mimeType.startsWith('image/');
/** Photos with a link, in order, for the viewer. */
const photos = computed(() =>
  props.attachments.filter((a) => isImage(a) && urls.value[a.fileId]).map((a) => ({ id: a.fileId, url: urls.value[a.fileId]!, name: a.fileName })),
);
const viewing = ref<number | null>(null);

function open(a: AttachmentDto) {
  const url = urls.value[a.fileId];
  if (!url) return toast.error('Could not open this file. Try again in a moment.');
  if (!isImage(a)) return void window.open(url, '_blank', 'noopener');
  viewing.value = photos.value.findIndex((p) => p.id === a.fileId);
}
</script>

<template>
  <ul v-if="attachments.length" class="grid grid-cols-3 gap-2 sm:grid-cols-4">
    <li v-for="a in attachments" :key="a.id">
      <button type="button" class="block aspect-square w-full overflow-hidden rounded-control border border-line bg-field hover:opacity-90" :aria-label="`Open ${a.fileName}`" @click="open(a)">
        <img v-if="urls[a.fileId] && a.mimeType.startsWith('image/')" :src="urls[a.fileId]!" :alt="a.fileName" class="size-full object-cover" loading="lazy" />
        <span v-else class="flex size-full flex-col items-center justify-center gap-1 p-1 text-center text-small text-ink-muted">
          <FileText v-if="a.mimeType === 'application/pdf'" :size="22" />
          <ImageOff v-else :size="22" />
          <span class="line-clamp-2 break-all">{{ a.fileName }}</span>
        </span>
      </button>
    </li>
  </ul>
  <p v-else class="text-small text-ink-muted">No photos.</p>
  <OpsPhotoViewer v-model="viewing" :photos="photos" />
</template>
