import { computed, reactive, shallowRef } from 'vue';

/**
 * Phone notifications (Web Push) and "install the app" support, shared by all three apps.
 *
 * Platform rules worth knowing:
 *  - Android/desktop Chrome, Edge, Firefox: push works in the browser tab and in the installed app.
 *  - iPhone/iPad (iOS 16.4+): push only works once the app is added to the Home Screen and
 *    opened from there. In Safari the card shows "Add to Home Screen" steps instead.
 *  - Permission must be asked from a tap (enable() is called from a button).
 */

interface PushState {
  ready: boolean;
  serverEnabled: boolean;
  publicKey: string | null;
  subscribed: boolean;
  permission: NotificationPermission | 'unsupported';
  busy: boolean;
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const state = reactive<PushState>({ ready: false, serverEnabled: false, publicKey: null, subscribed: false, permission: 'default', busy: false });
/** Chrome/Edge/Android's install offer, captured by the pwa plugin. */
export const installPrompt = shallowRef<InstallPromptEvent | null>(null);
const installed = shallowRef(false);

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(sub: PushSubscription, publicKey: string): boolean {
  const k = sub.options?.applicationServerKey;
  if (!k) return true; // browser doesn't expose it: assume it matches
  const a = new Uint8Array(k);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export function usePush() {
  const api = useApi();
  const auth = useAuthStore();

  const supported = computed(() => import.meta.client && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  const isIOS = computed(() => import.meta.client && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)));
  const isStandalone = computed(
    () => installed.value || (import.meta.client && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)),
  );
  /** iPhone in Safari: must be added to the Home Screen before notifications can be turned on. */
  const needsInstallFirst = computed(() => isIOS.value && !isStandalone.value);
  const canInstall = computed(() => !!installPrompt.value && !isStandalone.value);

  /** Reads the current state: server config, permission and this browser's subscription. */
  async function refresh(): Promise<void> {
    if (!import.meta.client) return;
    if (!supported.value) {
      state.permission = 'unsupported';
      state.ready = true;
      return;
    }
    try {
      if (!state.publicKey) {
        const cfg = await api.get<{ enabled: boolean; publicKey: string | null }>('/push/config');
        state.serverEnabled = cfg.enabled;
        state.publicKey = cfg.publicKey;
      }
      state.permission = Notification.permission;
      const reg = await registration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      state.subscribed = !!sub && state.permission === 'granted';
    } catch {
      /* offline: keep last known state */
    } finally {
      state.ready = true;
    }
  }

  async function save(sub: PushSubscription): Promise<void> {
    const json = sub.toJSON();
    await api.post('/push/subscriptions', { endpoint: json.endpoint, keys: json.keys, app: auth.appKind });
  }

  /** Asks for permission (must run from a tap), subscribes this browser and tells the server. */
  async function enable(): Promise<boolean> {
    if (!supported.value || state.busy) return false;
    state.busy = true;
    try {
      await refresh();
      if (!state.serverEnabled || !state.publicKey) throw new Error('Phone notifications are not set up on the server yet.');
      const permission = await Notification.requestPermission();
      state.permission = permission;
      if (permission !== 'granted') return false;
      const reg = (await registration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub, state.publicKey)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(state.publicKey) });
      await save(sub);
      state.subscribed = true;
      return true;
    } finally {
      state.busy = false;
    }
  }

  /** Stops notifications on this browser (other devices keep theirs). */
  async function disable(): Promise<void> {
    if (state.busy) return;
    state.busy = true;
    try {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub) {
        await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
      }
      state.subscribed = false;
    } finally {
      state.busy = false;
    }
  }

  async function sendTest(): Promise<number> {
    const res = await api.post<{ delivered: number }>('/push/test');
    return res.delivered;
  }

  /**
   * After sign-in: if this browser is already subscribed, (re)attach it to the signed-in user.
   * Keeps the server in step when the browser rotated the subscription or someone else signed in.
   */
  async function sync(): Promise<void> {
    await refresh();
    if (!state.subscribed || !state.serverEnabled || !state.publicKey) return;
    try {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub && sameKey(sub, state.publicKey)) await save(sub);
    } catch {
      /* next start retries */
    }
  }

  async function install(): Promise<boolean> {
    const evt = installPrompt.value;
    if (!evt) return false;
    installPrompt.value = null;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === 'accepted') installed.value = true;
    return outcome === 'accepted';
  }

  return { state, supported, isIOS, isStandalone, needsInstallFirst, canInstall, refresh, enable, disable, sendTest, sync, install };
}

/** Sign-out on a shared phone: the next person must not get the previous person's alerts. */
export async function unsubscribePushOnLogout(apiBase: string, accessToken: string | null): Promise<void> {
  try {
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) return;
    if (accessToken) {
      await $fetch('/push/unsubscribe', { baseURL: apiBase, method: 'POST', body: { endpoint: sub.endpoint }, headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => undefined);
    }
    await sub.unsubscribe();
    state.subscribed = false;
  } catch {
    /* never block sign-out */
  }
}

export function markInstalled(): void {
  installed.value = true;
  installPrompt.value = null;
}
