// Çevrimdışı çalışma + çok çekirdekli WASM için gereken COOP/COEP başlıkları.
const ONBELLEK = 'asistan-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== ONBELLEK) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(ONBELLEK), agir = /\.(onnx|gz|jpg)$|\/ort\//.test(u.pathname);
    let r = agir ? await c.match(e.request.url) : null;
    if (!r) {
      try { r = await fetch(e.request.url, { cache: 'no-cache' }); if (r.status === 200) await c.put(e.request.url, r.clone()); }
      catch (h) { r = await c.match(e.request.url, { ignoreSearch: true }); if (!r) throw h; }
    }
    const b = new Headers(r.headers);
    b.set('Cross-Origin-Opener-Policy', 'same-origin'); b.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: b });
  })());
});
