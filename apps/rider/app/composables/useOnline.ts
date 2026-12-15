import { onBeforeUnmount, onMounted, ref } from 'vue';

/** Reactive navigator.onLine. Shared so every screen agrees on connectivity. */
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine);
let listeners = 0;
const update = () => (online.value = navigator.onLine);

export function useOnline() {
  onMounted(() => {
    if (listeners++ === 0) {
      window.addEventListener('online', update);
      window.addEventListener('offline', update);
      update();
    }
  });
  onBeforeUnmount(() => {
    if (--listeners === 0) {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    }
  });
  return online;
}
