// Network first, saved copy when there is no signal.
const C = 'uos-nav';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    try { const r = await Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(no, 6000))]); if (r.ok) c.put(u.pathname, r.clone()); return r; }
    catch { return (await c.match(u.pathname)) || fetch(e.request); }
  })());
});
