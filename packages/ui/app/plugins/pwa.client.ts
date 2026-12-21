import { watch } from 'vue';
import { installPrompt, markInstalled, usePush } from '../composables/usePush';

/**
 * Installable app + phone notifications, for every app on the layer.
 *  - Registers /sw.js in production builds only (dev HMR and SW caching don't mix).
 *  - Keeps the browser's "Install app" offer for the install buttons.
 *  - A tap on a notification opens the right page through the router (no reload).
 *  - A push that arrives while the app is open refreshes the bell (event 'bm:push').
 *  - After sign-in, re-attaches this browser's push subscription to the signed-in user.
 */
export default defineNuxtPlugin(() => {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own button instead of the mini-infobar
    installPrompt.value = e as never;
  });
  window.addEventListener('appinstalled', () => markInstalled());

  if (!('serviceWorker' in navigator)) return;

  if (!import.meta.dev) {
    const register = () =>
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* non-fatal: the app works without offline support */
      });
    // The SPA often boots after 'load' has already fired: register now in that case.
    if (document.readyState === 'complete') void register();
    else window.addEventListener('load', () => void register(), { once: true });
  }

  const router = useRouter();
  navigator.serviceWorker.addEventListener('message', (event) => {
    const msg = event.data as { type?: string; url?: string } | null;
    if (msg?.type === 'open-url' && typeof msg.url === 'string' && msg.url.startsWith('/')) void router.push(msg.url);
    if (msg?.type === 'push-received') window.dispatchEvent(new Event('bm:push'));
  });

  const auth = useAuthStore();
  const push = usePush();
  let syncedFor: string | null = null;
  watch(
    () => (auth.isAuthenticated ? auth.user?.id ?? null : null),
    (userId) => {
      if (!userId || userId === syncedFor) return;
      syncedFor = userId;
      void push.sync();
    },
    { immediate: true },
  );
});
