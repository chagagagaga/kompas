/* Компас: офлайн-оболочка (сначала сеть, потом кэш = само обновляется) + уведомления. */
const V = 'kompas-92a79649a4';
const SHELL = ['./', 'index.html', 'app.js?v=92a79649a4', 'style.css?v=92a79649a4', 'manifest.webmanifest', 'icons/icon-192.png', 'vendor/qrcode.min.js'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // сначала сеть, но при плохой связи через 3 с отдаём кэш (сеть дозагрузит кэш в фоне)
  const net = fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); }
    return r;
  });
  const cached = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'));
  e.respondWith(new Promise((ok) => {
    let done = false;
    const fin = (r) => { if (!done && r) { done = true; ok(r); } };
    const t = setTimeout(() => cached().then((r) => { if (r) fin(r); }), 3000);
    net.then((r) => { clearTimeout(t); fin(r); }).catch(() => { clearTimeout(t); cached().then((r) => fin(r || Response.error())); });
  }));
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Компас', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Компас', {
    body: d.body || '', tag: d.tag || undefined, icon: 'icons/icon-192.png', badge: 'icons/badge-72.png',
    data: { v: d.v || 'now' }, renotify: !!d.tag
  }));
});
/* Нажатие на уведомление: открыть нужный экран (вечер → «День», остальное → «Сейчас»). Ключ хранится на устройстве. */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const v = ((e.notification.data || {}).v || 'now').replace(/[^a-z]/g, '');
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) { c.postMessage({ go: v }); return c.focus(); } }
    return clients.openWindow('./?v=' + v);
  }));
});
