
self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.map((n) => caches.delete(n))))
      .then(() => clients.claim())
  );
});

// Safe Fetch Handler
self.addEventListener('fetch', (e) => {
  const request = e.request;

  // Do not intercept non-GET requests
  if (request.method !== 'GET') return;

  // Ignore browser extensions and unsupported schemes
  if (!request.url.startsWith('http')) return;

  e.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        return response;
      } catch (error) {
        // Try cache only when network fails
        try {
          const cachedResponse = await caches.match(request);

          if (cachedResponse) {
            return cachedResponse;
          }
        } catch (cacheError) {
          console.error('[SW] Cache error:', cacheError);
        }

        // Navigation fallback
        if (request.mode === 'navigate') {
          return new Response(
            'Network connection failed. Please check your internet and reload Twelo.',
            {
              status: 503,
              statusText: 'Service Unavailable',
              headers: {
                'Content-Type': 'text/plain; charset=utf-8',
                'Cache-Control': 'no-store'
              }
            }
          );
        }

        // Return a valid error response
        return Response.error();
      }
    })()
  );
});

// IndexedDB store for push notification session
function _idb(mode, value) {
  return new Promise((resolve, reject) => {
    const openReq = indexedDB.open('twelo_push', 1);

    openReq.onupgradeneeded = () => {
      if (!openReq.result.objectStoreNames.contains('auth')) {
        openReq.result.createObjectStore('auth');
      }
    };

    openReq.onerror = () => reject(openReq.error);

    openReq.onsuccess = () => {
      const db = openReq.result;

      const tx = db.transaction('auth', mode);
      const store = tx.objectStore('auth');

      const req =
        mode === 'readwrite'
          ? (value === null
              ? store.delete('session')
              : store.put(value, 'session'))
          : store.get('session');

      req.onsuccess = () => {
        resolve(req.result);
        db.close();
      };

      req.onerror = () => {
        reject(req.error);
        db.close();
      };
    };
  });
}

// Push notification handler
self.addEventListener('push', function(e) {
  let payload = {
    title: 'Notification',
    body: 'You have a new message',
    icon: '/icon-192.png'
  };

  if (e.data) {
    try {
      payload = {
        ...payload,
        ...e.data.json()
      };
    } catch (err) {
      payload.body = e.data.text();
    }
  }

  e.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    }).then((clientList) => {

      const isAppFocused = clientList.some(
        client => client.visibilityState === 'visible'
      );

      if (isAppFocused) {
        return;
      }

      const notificationTag = 'chat-' + payload.title;

      return self.registration
        .getNotifications({ tag: notificationTag })
        .then((notifications) => {

          let newBody = payload.body;

          if (notifications.length > 0) {
            const existingBody = notifications[0].body;
            const messages = existingBody.split('\n');
            const lastMessage = messages[messages.length - 1];

            if (lastMessage !== payload.body) {
              newBody = existingBody + '\n' + payload.body;
            } else {
              newBody = existingBody;
            }

            notifications[0].close();
          }

          const options = {
            body: newBody,
            icon: payload.icon || '/icon-192.png',
            badge: '/icon-192.png',
            tag: notificationTag,
            vibrate: [200, 100, 200],
            renotify: true,
            data: {
              url: payload.url || '/'
            }
          };

          const chatMatch = String(payload.url || '')
            .match(/chat=([^&]+)/);

          if (chatMatch) {
            options.data.chatId = chatMatch[1];

            options.actions = [{
              action: 'reply',
              type: 'text',
              title: 'Reply',
              placeholder: 'Type a reply…'
            }];
          }

          return self.registration.showNotification(
            payload.title,
            options
          );
        });
    })
  );
});

// Notification click handler
self.addEventListener('notificationclick', function(e) {

  if (e.action === 'reply') {
    e.notification.close();

    const text = String(e.reply || '').trim();

    const chatId =
      (e.notification.data && e.notification.data.chatId) || '';

    e.waitUntil(
      text && chatId
        ? _sendReply(chatId, text)
        : Promise.resolve()
    );

    return;
  }

  e.notification.close();

  const targetUrl =
    e.notification.data?.url || '/';

  e.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    }).then(function(clientList) {

      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];

        if ('focus' in client) {
          client.postMessage({
            type: 'PUSH_NAVIGATE',
            url: targetUrl
          });

          return client.focus();
        }
      }

      if (clients.openWindow) {
        return clients.openWindow(
          new URL(targetUrl, self.location.origin).href
        );
      }
    })
  );
});

// App message handler
self.addEventListener('message', function(e) {

  if (e.data && e.data.type === 'CLEAR_NOTIFICATIONS') {
    e.waitUntil(
      self.registration.getNotifications()
        .then((notifications) => {
          notifications.forEach(n => n.close());
        })
    );
  }

  if (e.data && e.data.type === 'PUSH_AUTH' && e.data.token) {
    e.waitUntil(
      _idb('readwrite', {
        token: e.data.token,
        apiBase: e.data.apiBase || ''
      }).catch(() => {})
    );
  }

  if (e.data && e.data.type === 'CLEAR_PUSH_AUTH') {
    e.waitUntil(
      Promise.all([
        _idb('readwrite', null).catch(() => {}),
        self.registration.getNotifications()
          .then(ns => ns.forEach(n => n.close()))
          .catch(() => {})
      ])
    );
  }
});

// Send inline chat reply
async function _sendReply(chatId, text) {
  try {
    const auth = await _idb('readonly');

    if (!auth || !auth.token) {
      throw new Error('No cached session');
    }

    const apiBase = String(auth.apiBase || '').replace(/\/+$/, '');

    if (!apiBase) {
      throw new Error('API base URL missing');
    }

    const r = await fetch(
      `${apiBase}/api/push/reply`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`
        },
        body: JSON.stringify({
          to: chatId,
          text: text
        })
      }
    );

    if (r.ok) {
      await self.registration.showNotification(
        'Reply sent',
        {
          body: text,
          icon: '/icon-192.png',
          tag: 'reply-sent'
        }
      );
    } else {
      await self.registration.showNotification(
        'Reply not sent',
        {
          body: r.status === 401
            ? 'Your session expired — open Twelo and reply from the chat.'
            : 'Could not send your reply — open Twelo to try again.',
          icon: '/icon-192.png',
          tag: 'reply-failed'
        }
      );
    }

  } catch (err) {
    console.error('[SW] Reply error:', err);

    await self.registration.showNotification(
      'Reply not sent',
      {
        body: 'Open Twelo and reply from the chat.',
        icon: '/icon-192.png',
        tag: 'reply-failed'
      }
    );
  }
}
