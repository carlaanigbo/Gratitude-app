// Keeps the app shell on the phone so it opens instantly and works offline.
// Bump VERSION whenever you change any file so phones pick up the new version.
const VERSION = 'gratitude-v12';
const SHELL = ['./', 'index.html', 'styles.css', 'config.js', 'vendor/supabase.js', 'js/app.js', 'js/content.js', 'js/sound.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.hostname.endsWith('supabase.co')) return; // live data always comes from the network
  // Network first for our own files (so updates show), cache as fallback when offline.
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })));
  }
});

// Daily gratitude reminder: show the notification, and open today's Journal when it is tapped.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Gratitude app', {
    body: d.body || 'Take a moment to give thanks today.', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
    tag: d.tag || 'gratitude-reminder', data: { url: d.url || './?tab=journal' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ open: 'journal' }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
