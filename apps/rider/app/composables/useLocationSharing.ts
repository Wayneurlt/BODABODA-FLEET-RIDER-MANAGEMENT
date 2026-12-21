import { distanceKm, type MyTrackingDto } from '@endeshapay/shared';

/**
 * Location sharing from the rider's phone (only when the fleet turned tracking on AND the rider
 * agreed). Browsers give a position only while this app is open on screen, so sharing pauses
 * when the phone is locked or the app is closed, and resumes when it is opened again.
 *
 * Light on data and battery: a position is kept at most every 20 s (sooner if the bike moved
 * 50 m), and the kept positions are sent together about once a minute, and when the app is hidden.
 * Positions that could not be sent (no network) are kept and sent with the next batch.
 */
const SEND_EVERY_MS = 60_000;
const MIN_GAP_MS = 20_000;
const MIN_MOVE_KM = 0.05;
const MAX_BUFFER = 500;

type Status = 'off' | 'starting' | 'on' | 'blocked' | 'unsupported';
interface Point {
  lat: number;
  lng: number;
  accuracyM: number | null;
  speedKmh: number | null;
  recordedAt: string;
}

let watchId: number | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let buffer: Point[] = [];
let lastKept: { lat: number; lng: number; t: number } | null = null;
let sending = false;

export function useLocationSharing() {
  const api = useApi();
  const auth = useAuthStore();
  const state = useState<MyTrackingDto | null>('rider-tracking', () => null);
  const status = useState<Status>('rider-tracking-status', () => 'off');

  function onPosition(p: GeolocationPosition) {
    status.value = 'on';
    const { latitude: lat, longitude: lng, accuracy, speed } = p.coords;
    const t = p.timestamp;
    if (lastKept && t - lastKept.t < MIN_GAP_MS && distanceKm(lastKept, { lat, lng }) < MIN_MOVE_KM) return;
    lastKept = { lat, lng, t };
    buffer.push({
      lat,
      lng,
      accuracyM: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
      speedKmh: speed !== null && Number.isFinite(speed) ? Math.round(speed * 3.6 * 10) / 10 : null,
      recordedAt: new Date(t).toISOString(),
    });
    if (buffer.length > MAX_BUFFER) buffer = buffer.slice(-MAX_BUFFER);
  }

  function onError(e: GeolocationPositionError) {
    if (e.code === e.PERMISSION_DENIED) status.value = 'blocked';
  }

  async function send() {
    if (sending || !buffer.length) return;
    if (!auth.accessToken) {
      buffer = []; // signed out: never send one person's positions under another session
      return;
    }
    sending = true;
    const batch = buffer.splice(0, buffer.length);
    try {
      await api.post('/me/tracking/points', { points: batch });
    } catch (e: any) {
      if (e?.status === 0) {
        buffer = [...batch, ...buffer].slice(-MAX_BUFFER); // offline: try again with the next batch
      } else if (e?.status === 403 || e?.status === 409) {
        void load(); // the fleet turned tracking off, or consent changed elsewhere
      }
    } finally {
      sending = false;
    }
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') void send();
  }

  function start() {
    if (!import.meta.client || watchId !== null) return;
    if (!('geolocation' in navigator)) {
      status.value = 'unsupported';
      return;
    }
    status.value = 'starting';
    watchId = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true, maximumAge: 15_000, timeout: 60_000 });
    timer = setInterval(() => void send(), SEND_EVERY_MS);
    document.addEventListener('visibilitychange', onVisibility);
  }

  function stop() {
    if (!import.meta.client) return;
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    if (timer) clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    void send();
    watchId = null;
    timer = null;
    lastKept = null;
    status.value = 'off';
  }

  function sync() {
    if (state.value?.enabled && state.value.consent) start();
    else stop();
  }

  async function load() {
    try {
      state.value = await api.get<MyTrackingDto>('/me/tracking');
    } catch {
      return; // keep the last known state when offline
    }
    sync();
  }

  async function setConsent(consent: boolean) {
    state.value = await api.post<MyTrackingDto>('/me/tracking/consent', { consent });
    if (!consent) buffer = [];
    sync();
  }

  return { state, status, load, setConsent, stop };
}
