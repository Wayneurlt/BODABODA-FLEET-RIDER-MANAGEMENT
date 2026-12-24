<script setup lang="ts">
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-vue-next';

/**
 * Full-screen photo viewer: swipe or use the arrows to move, Esc or × to close.
 * Sits above any open modal, and keeps Esc for itself so the modal underneath stays open.
 */
const props = defineProps<{ photos: Array<{ url: string; name: string }> }>();
const index = defineModel<number | null>({ required: true });

const closeBtn = ref<HTMLButtonElement | null>(null);
let returnFocus: HTMLElement | null = null;
const current = computed(() => (index.value === null ? null : props.photos[index.value] ?? null));
const many = computed(() => props.photos.length > 1);

function close() {
  index.value = null;
}
function step(by: number) {
  if (index.value === null || !many.value) return;
  index.value = (index.value + by + props.photos.length) % props.photos.length;
}
function onKey(e: KeyboardEvent) {
  if (index.value === null) return;
  if (e.key === 'Escape') close();
  else if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'Tab') {
    // Keep focus inside the viewer.
    const items = [...document.querySelectorAll<HTMLElement>('[data-photo-viewer] button, [data-photo-viewer] a')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length];
    next?.focus();
  } else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

// Swipe: a mostly-sideways drag of 50px or more moves one photo.
let startX = 0;
let startY = 0;
const dragX = ref(0);
function down(e: PointerEvent) {
  startX = e.clientX;
  startY = e.clientY;
}
function move(e: PointerEvent) {
  if (!startX) return;
  const dx = e.clientX - startX;
  if (Math.abs(dx) > Math.abs(e.clientY - startY)) dragX.value = dx;
}
function up() {
  if (Math.abs(dragX.value) > 50) step(dragX.value < 0 ? 1 : -1);
  dragX.value = 0;
  startX = 0;
}

watch(
  () => index.value !== null,
  (isOpen) => {
    if (!import.meta.client) return;
    if (isOpen) {
      returnFocus = document.activeElement as HTMLElement | null;
      window.addEventListener('keydown', onKey, true);
      nextTick(() => closeBtn.value?.focus());
    } else {
      window.removeEventListener('keydown', onKey, true);
      returnFocus?.focus?.();
    }
  },
);
onBeforeUnmount(() => import.meta.client && window.removeEventListener('keydown', onKey, true));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="current"
      data-photo-viewer
      class="fixed inset-0 z-[60] flex flex-col bg-black/95 text-white"
      role="dialog"
      aria-modal="true"
      :aria-label="`Photo ${index! + 1} of ${photos.length}`"
    >
      <div class="flex items-center justify-between gap-2 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <p class="min-w-0 truncate px-2 text-small text-white/80" aria-live="polite">
          <span v-if="many" class="font-semibold text-white">{{ index! + 1 }} of {{ photos.length }} · </span>{{ current.name }}
        </p>
        <div class="flex shrink-0 gap-1">
          <a :href="current.url" target="_blank" rel="noopener" class="flex size-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Open the original in a new tab">
            <ExternalLink :size="20" />
          </a>
          <button ref="closeBtn" type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Close photo" @click="close">
            <X :size="24" />
          </button>
        </div>
      </div>

      <div
        class="relative flex min-h-0 flex-1 touch-pan-y select-none items-center justify-center"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @click.self="close"
      >
        <img
          :key="current.url"
          :src="current.url"
          :alt="current.name"
          draggable="false"
          class="max-h-full max-w-full object-contain"
          :style="{ transform: `translateX(${dragX}px)`, transition: dragX ? 'none' : 'transform 0.2s ease-out' }"
        />
        <template v-if="many">
          <button type="button" class="absolute left-2 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/70" aria-label="Previous photo" @click="step(-1)">
            <ChevronLeft :size="26" />
          </button>
          <button type="button" class="absolute right-2 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/70" aria-label="Next photo" @click="step(1)">
            <ChevronRight :size="26" />
          </button>
        </template>
      </div>

      <div v-if="many" class="flex justify-center gap-1.5 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" aria-hidden="true">
        <span v-for="(_, i) in photos" :key="i" class="size-2 rounded-full" :class="i === index ? 'bg-white' : 'bg-white/35'" />
      </div>
    </div>
  </Teleport>
</template>
