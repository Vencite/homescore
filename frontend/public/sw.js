/* global self, URL, Response */
// HomeScore service worker. It shows push notifications and opens their
// target. It does not cache or intercept requests.
const pendingCache = 'homescore-navigation'
const pendingKey = '/pending-notification'

self.addEventListener('install', () => { void self.skipWaiting() })
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()) })

function localPath(value) {
  try {
    const url = new URL(value, self.location.origin)
    return url.origin === self.location.origin ? url.pathname : '/'
  } catch {
    return '/'
  }
}

self.addEventListener('push', event => {
  let message = {}
  try {
    message = event.data?.json() ?? {}
  } catch {
    // Browsers revoke the permission of a worker that receives a push and shows nothing.
  }
  event.waitUntil(self.registration.showNotification(message.title || 'HomeScore', {
    body: message.body || '',
    tag: message.tag || 'homescore',
    renotify: true,
    icon: '/brand/icon-v2-192.png',
    badge: '/brand/badge-96.png',
    data: { path: localPath(message.url || '/') },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const path = localPath(event.notification.data?.path || '/')
  event.waitUntil((async () => {
    // iOS can open an installed app at its start page instead of the requested
    // address, so the app also reads the target from here.
    try {
      const cache = await self.caches.open(pendingCache)
      await cache.put(pendingKey, new Response(JSON.stringify({ path, at: Date.now() })))
    } catch {
      // The message and the address below still work without storage.
    }
    const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!client) return self.clients.openWindow(path)
    client.postMessage({ type: 'homescore-notification' })
    return client.focus()
  })())
})
