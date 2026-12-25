<script setup lang="ts">
import { computed } from 'vue';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';

const props = defineProps<{ page: number; pageSize: number; total: number }>();
const emit = defineEmits<{ 'update:page': [page: number] }>();
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1));
const to = computed(() => Math.min(props.total, props.page * props.pageSize));
</script>

<template>
  <nav v-if="total > 0" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 text-small text-ink-muted sm:px-5" aria-label="Pagination">
    <span class="bm-tabular whitespace-nowrap">{{ from }}–{{ to }} of {{ total.toLocaleString('en-KE') }}</span>
    <div class="flex items-center gap-1">
      <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-field disabled:opacity-40 sm:size-9" :disabled="page <= 1" aria-label="Previous page" @click="emit('update:page', page - 1)">
        <ChevronLeft :size="18" />
      </button>
      <span class="bm-tabular whitespace-nowrap px-2 font-semibold text-ink">{{ page }} / {{ pages }}</span>
      <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-field disabled:opacity-40 sm:size-9" :disabled="page >= pages" aria-label="Next page" @click="emit('update:page', page + 1)">
        <ChevronRight :size="18" />
      </button>
    </div>
  </nav>
</template>
