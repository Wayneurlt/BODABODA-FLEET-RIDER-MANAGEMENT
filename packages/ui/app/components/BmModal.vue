<script setup lang="ts">
import { nextTick, ref, watch, onBeforeUnmount } from 'vue';
import { X } from 'lucide-vue-next';

const props = withDefaults(defineProps<{ title?: string; description?: string; size?: 'sm' | 'md' | 'lg'; dismissible?: boolean }>(), { size: 'md', dismissible: true });
const open = defineModel<boolean>('open', { default: false });
const panel = ref<HTMLElement | null>(null);
let lastFocus: HTMLElement | null = null;

function close() {
  if (props.dismissible) open.value = false;
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') close();
  if (e.key === 'Tab' && panel.value) {
    const f = panel.value.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
    if (!f.length) return;
    const first = f[0]!;
    const last = f[f.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      last.focus();
      e.preventDefault();
    } else if (!e.shiftKey && document.activeElement === last) {
      first.focus();
      e.preventDefault();
    }
  }
}
watch(
  open,
  async (v) => {
    if (!import.meta.client) return;
    if (v) {
      lastFocus = document.activeElement as HTMLElement;
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', onKey);
      await nextTick();
      panel.value?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')?.focus();
    } else {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      lastFocus?.focus?.();
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (import.meta.client) {
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition enter-from-class="opacity-0" enter-active-class="transition duration-150" leave-to-class="opacity-0" leave-active-class="transition duration-100">
      <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center bg-brand-950/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" @mousedown.self="close">
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          :class="[
            'flex max-h-[calc(100dvh-env(safe-area-inset-top)-1rem)] w-full animate-slide-up flex-col overscroll-contain rounded-t-[24px] bg-surface shadow-pop sm:max-h-[92dvh] sm:rounded-modal',
            { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-3xl' }[size],
          ]"
        >
          <div class="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden="true" />
          <header v-if="title" class="flex items-start justify-between gap-4 px-5 pt-4 sm:px-6 sm:pt-6">
            <div class="min-w-0">
              <h2 class="text-h2 font-bold">{{ title }}</h2>
              <p v-if="description" class="mt-1 text-body text-ink-muted">{{ description }}</p>
            </div>
            <button v-if="dismissible" data-close type="button" class="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-field hover:text-ink sm:size-9" aria-label="Close" @click="close">
              <X :size="20" />
            </button>
          </header>
          <div :class="['overflow-y-auto overscroll-contain px-5 py-5 sm:px-6', $slots.footer ? '' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]']"><slot /></div>
          <footer v-if="$slots.footer" class="flex flex-col-reverse gap-2 border-t border-line px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6 sm:pb-4 [&>*]:w-full sm:[&>*]:w-auto"><slot name="footer" /></footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
