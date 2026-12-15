<script setup lang="ts">
withDefaults(defineProps<{ items: Array<{ label: string; value: string | number | null | undefined }>; columns?: 1 | 2 | 3 }>(), { columns: 2 });
</script>

<template>
  <dl :class="['grid gap-x-6 gap-y-4', { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' }[columns]]">
    <div v-for="item in items" :key="item.label" class="min-w-0">
      <dt class="bm-eyebrow">{{ item.label }}</dt>
      <dd class="mt-1 break-words text-body font-medium text-ink">
        <slot :name="`item-${item.label}`" :item="item">{{ item.value === null || item.value === undefined || item.value === '' ? '—' : item.value }}</slot>
      </dd>
    </div>
  </dl>
</template>
