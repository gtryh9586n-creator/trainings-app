// Erst Netz, ohne Netz der letzte Stand.
const CACHE='training-v17';
const DATEIEN = ['./', 'index.html', 'style.css', 'faceid.js','schluessel.js', 'sicher.js', 'uebungen.js', 'sicherung.js', 'app.js', 'manifest.webmanifest', 'icon-trainings-180.png', 'icon-trainings-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l=>Promise.all(l.filter(k=>k.startsWith('training-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Immer beim Server nachfragen, sonst liefert der Browser-Zwischenspeicher alte Dateien.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const kopie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, kopie)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
