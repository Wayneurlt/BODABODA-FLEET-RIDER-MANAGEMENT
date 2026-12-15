<script setup lang="ts">
import { onBeforeUnmount, ref, watch, type Component } from 'vue';

/** Popover menu. Items with `to` navigate; others emit `select`. */
const props = withDefaults(defineProps<{ items: Array<{ key: string; label: string; icon?: Component; to?: string; danger?: boolean; disabled?: boolean; divider?: boolean }>; align?: 'left' | 'right'; width?: string }>(), { align: 'right', width: 'w-56' });
const emit = defineEmits<{ select: [key: string] }>();
const open = ref(false);
const root = ref<HTMLElement | null>(null);

function onDoc(e: MouseEvent) {
  if (root.value && !root.value.contains(e.target as Node)) open.value = false;
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false;
}
watch(open, (v) => {
  if (!import.meta.client) return;
  if (v) {
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
  } else {
    document.removeEventListener('mousedown', onDoc);
    document.removeEventListener('keydown', onKey);
  }
});
onBeforeUnmount(() => {
  if (!import.meta.client) return;
  document.removeEventListener('mousedown', onDoc);
  document.removeEventListener('keydown', onKey);
});
function pick(key: string) {
  open.value = false;
  emit('select', key);
}
defineExpose({ close: () => (open.value = false) });
void props;
</script>

<template>
  <div ref="root" class="relative inline-flex">
    <div @click="open = !open"><slot name="trigger" :open="open" /></div>
    <Transition enter-from-class="opacity-0 -translate-y-1" enter-active-class="transition duration-150" leave-to-class="opacity-0" leave-active-class="transition duration-100">
      <div v-if="open" role="menu" :class="['absolute top-full z-40 mt-2 max-w-[calc(100vw-1.5rem)] rounded-control border border-line bg-surface p-1.5 shadow-pop', width, align === 'right' ? 'right-0' : 'left-0']">
        <slot name="header" />
        <template v-for="item in items" :key="item.key">
          <div v-if="item.divider" class="my-1.5 h-px bg-line" />
          <NuxtLink
            v-else-if="item.to"
            :to="item.to"
            role="menuitem"
            class="flex min-h-11 w-full items-center gap-2.5 rounded-badge px-3 py-2 text-body font-medium text-ink hover:bg-field sm:min-h-0"
            @click="open = false"
          >
            <component :is="item.icon" v-if="item.icon" :size="16" class="text-ink-muted" />
            {{ item.label }}
          </NuxtLink>
          <button
            v-else
            type="button"
            role="menuitem"
            :disabled="item.disabled"
            :class="['flex min-h-11 w-full items-center gap-2.5 rounded-badge px-3 py-2 text-left sm:min-h-0 text-body font-medium hover:bg-field disabled:opacity-50', item.danger ? 'text-danger' : 'text-ink']"
            @click="pick(item.key)"
          >
            <component :is="item.icon" v-if="item.icon" :size="16" :class="item.danger ? 'text-danger' : 'text-ink-muted'" />
            {{ item.label }}
          </button>
        </template>
        <slot name="footer" />
      </div>
    </Transition>
  </div>
</template>
