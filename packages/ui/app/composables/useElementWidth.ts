import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

export function useElementWidth(el: Ref<HTMLElement | null>, fallback = 600) {
  const width = ref(fallback);
  let ro: ResizeObserver | undefined;
  onMounted(() => {
    if (!el.value) return;
    width.value = el.value.clientWidth || fallback;
    ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) width.value = w;
    });
    ro.observe(el.value);
  });
  onBeforeUnmount(() => ro?.disconnect());
  return width;
}
