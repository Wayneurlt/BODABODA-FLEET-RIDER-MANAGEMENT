<script setup lang="ts">
import { computed } from 'vue';
import { statusMeta, type StatusKind } from '../composables/useStatusMeta';

const props = withDefaults(defineProps<{ kind: StatusKind; status: string | null | undefined; audience?: 'owner' | 'rider'; size?: 'sm' | 'md' }>(), { audience: 'owner', size: 'md' });
const meta = computed(() => statusMeta(props.kind, props.status, props.audience));
</script>

<template>
  <BmBadge :tone="meta.tone" :icon="meta.icon" :size="size">{{ meta.label }}</BmBadge>
</template>
