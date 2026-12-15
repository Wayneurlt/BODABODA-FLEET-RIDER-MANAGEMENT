<script setup lang="ts">
import { watch, onBeforeUnmount } from 'vue';
import { X } from 'lucide-vue-next';

withDefaults(defineProps<{ title?: string; description?: string; size?: 'sm' | 'md' | 'lg' }>(), { size: 'md' });
const open = defineModel<boolean>('open', { default: false });

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false;
}
watch(
  open,
  (v) => {
    if (!import.meta.client) return;
    document.body.style.overflow = v ? 'hidden' : '';
    if (v) document.addEventListener('keydown', onKey);
    else document.removeEventListener('keydown', onKey);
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
      <div v-if="open" class="fixed inset-0 z-50 bg-brand-950/40 backdrop-blur-[2px]" @mousedown.self="open = false">
        <aside
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          :class="['absolute inset-y-0 right-0 flex w-full animate-slide-in-right flex-col bg-surface shadow-pop', { sm: 'sm:max-w-[400px]', md: 'sm:max-w-[480px]', lg: 'sm:max-w-[640px]' }[size]]"
        >
          <header class="flex items-start justify-between gap-4 border-b border-line px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:px-6 sm:py-5">
            <div class="min-w-0">
              <slot name="header">
                <h2 class="text-h2 font-bold">{{ title }}</h2>
                <p v-if="description" class="mt-0.5 text-small text-ink-muted">{{ description }}</p>
              </slot>
            </div>
            <button type="button" class="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-field hover:text-ink sm:size-9" aria-label="Close" @click="open = false">
              <X :size="20" />
            </button>
          </header>
          <div :class="['flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6', $slots.footer ? '' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]']"><slot /></div>
          <footer v-if="$slots.footer" class="flex flex-col-reverse gap-2 border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:justify-end sm:px-6 sm:py-4 [&>*]:w-full sm:[&>*]:w-auto"><slot name="footer" /></footer>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>
