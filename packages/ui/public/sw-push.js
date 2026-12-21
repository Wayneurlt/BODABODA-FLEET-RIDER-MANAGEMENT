/* EndeshaPay phone notifications (Web Push). Imported by every app's service worker.
 * The server sends { title, body, url, tag, badge } (apps/api/src/modules/push). */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'EndeshaPay';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    timestamp: Date.now(),
    data: { url: data.url || '/notifications' },
  };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      setBadge(data.badge),
      // Open tabs refresh their bell and lists straight away.
      self.clients.matchAll({ type: 'window' }).then((list) => list.forEach((c) => c.postMessage({ type: 'push-received' }))),
    ]).catch(() => undefined),
  );
});

function setBadge(count) {
  const nav = self.navigator;
  if (!nav || !('setAppBadge' in nav)) return Promise.resolve();
  return (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge()).catch(() => undefined);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === url.origin);
      if (open) {
        // The app's router takes it from here (no reload, keeps the session).
        open.postMessage({ type: 'open-url', url: url.pathname + url.search });
        return open.focus();
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
