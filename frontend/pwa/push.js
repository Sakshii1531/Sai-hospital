/* Notifications on the phone or computer, also while the site is closed.
 *
 * Appended to the service worker at build time, and served alone as /sw.js in development
 * (see vite.config.ts), so notifications can be tried there without the offline cache.
 */

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Unreadable: still show something, browsers stop delivering to apps that stay silent.
  }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(message.title || 'New notification', {
        body: message.body || 'Open the app to read it.',
        icon: '/icons/icon-192.png',
        ...(message.tag && { tag: message.tag, renotify: true }),
        data: { link: message.link },
      }),
      // Open pages refresh their bell straight away.
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((pages) => pages.forEach((page) => page.postMessage({ type: 'NEW_NOTIFICATION' }))),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever a page of this site.
  let url = new URL(event.notification.data?.link || '/', self.location.origin);
  if (url.origin !== self.location.origin) url = new URL('/', self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pages) => {
      const open = pages.find((page) => page.url === url.href);
      // Another open page is left alone: someone may be half-way through a form there.
      return open ? open.focus() : self.clients.openWindow(url.href);
    }),
  );
});
