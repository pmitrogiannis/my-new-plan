// Cache-first για να δουλεύει η εφαρμογή και χωρίς σύνδεση (και η δημιουργία PDF).
// Αλλάζεις το VERSION σε κάθε νέα έκδοση ώστε να ανανεώνεται η αποθηκευμένη κρυφή μνήμη.
const VERSION = 'v6';
const FILES = ['./', 'index.html', 'app.js', 'stats.js', 'pkg.js', 'backup.js', 'report.js', 'office-config.js', 'admin.html', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png',
  'vendor/jspdf.umd.min.js', 'fonts/DejaVuSans.ttf', 'fonts/DejaVuSans-Bold.ttf'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && new URL(e.request.url).origin === location.origin) { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); }
    return r;
  }).catch(() => caches.match('index.html'))));
});
