<script setup lang="ts">
import { encode } from 'uqr';

/** A crisp, scalable QR code drawn as one SVG path. Always dark on white so every phone camera can read it. */
const props = defineProps<{ value: string; label: string }>();

const qr = computed(() => {
  const { data, size } = encode(props.value, { ecc: 'M', border: 2 });
  let d = '';
  data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return { d, size };
});
</script>

<template>
  <svg :viewBox="`0 0 ${qr.size} ${qr.size}`" role="img" :aria-label="label" shape-rendering="crispEdges" class="block rounded-control bg-white">
    <path :d="qr.d" fill="#111" />
  </svg>
</template>
