/* Esogram Web Push Service Worker — handles background notifications even when all tabs are closed. */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function resolveTargetUrl(data, fcmLink) {
  const origin = self.location.origin;
  const rawUrl = typeof data?.url === 'string' ? data.url.trim() : '';
  if (rawUrl) {
    if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
      return rawUrl;
    }
    if (rawUrl.startsWith('/')) {
      return `${origin}${rawUrl}`;
    }
    if (rawUrl.startsWith('esogram://')) {
      const path = rawUrl.slice('esogram://'.length).replace(/^\/+/, '');
      return `${origin}/${path}`;
    }
  }
  if (typeof fcmLink === 'string' && fcmLink.trim()) {
    return fcmLink.trim();
  }
  const threadId = typeof data?.threadId === 'string' ? data.threadId.trim() : '';
  if (threadId) return `${origin}/direct/t/${encodeURIComponent(threadId)}`;
  const reelId = typeof data?.reelId === 'string' ? data.reelId.trim() : '';
  if (reelId) return `${origin}/reel/${encodeURIComponent(reelId)}`;
  const postId = typeof data?.postId === 'string' ? data.postId.trim() : '';
  if (postId) return `${origin}/post/${encodeURIComponent(postId)}`;
  const username = typeof data?.username === 'string' ? data.username.replace(/^@/, '').trim() : '';
  if (username) return `${origin}/profile/${encodeURIComponent(username)}`;
  const notificationId = typeof data?.notificationId === 'string' ? data.notificationId.trim() : '';
  if (notificationId) return `${origin}/notifications/${encodeURIComponent(notificationId)}`;
  return `${origin}/notifications`;
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      try {
        payload = { notification: { title: 'Esogram', body: event.data.text() } };
      } catch {
        payload = {};
      }
    }
  }

  const notification = payload.notification && typeof payload.notification === 'object' ? payload.notification : {};
  const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
  const fcmOptions = payload.fcmOptions && typeof payload.fcmOptions === 'object' ? payload.fcmOptions : {};

  const title =
    (typeof notification.title === 'string' && notification.title.trim()) ||
    (typeof data.title === 'string' && data.title.trim()) ||
    'Esogram';
  const body =
    (typeof notification.body === 'string' && notification.body.trim()) ||
    (typeof data.body === 'string' && data.body.trim()) ||
    (typeof data.message === 'string' && data.message.trim()) ||
    'You have a new notification';

  const targetUrl = resolveTargetUrl(data, fcmOptions.link);
  const tag =
    (typeof data.eventId === 'string' && data.eventId) ||
    (typeof data.notificationId === 'string' && data.notificationId) ||
    (typeof data.threadId === 'string' && `dm-${data.threadId}`) ||
    'esogram-push';

  const options = {
    body,
    icon: (typeof notification.icon === 'string' && notification.icon) || '/assets/images/icon.png',
    badge: '/assets/images/icon.png',
    tag,
    renotify: true,
    data: {
      ...data,
      targetUrl,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification?.data && typeof event.notification.data.targetUrl === 'string'
      ? event.notification.data.targetUrl
      : '') || `${self.location.origin}/notifications`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).then((navigated) => (navigated ? navigated.focus() : client.focus()));
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
