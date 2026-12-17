// Η εφαρμογή δουλεύει και χωρίς σύνδεση.
// Κώδικας (σελίδες, .js, manifest): πρώτα από το δίκτυο, ώστε κάθε νέα έκδοση να φτάνει αμέσως· χωρίς σύνδεση, από την κρυφή μνήμη.
// Εικονίδια, γραμματοσειρές, βιβλιοθήκες: πρώτα από την κρυφή μνήμη (δεν αλλάζουν συχνά).
// Αλλάζεις το VERSION σε κάθε νέα έκδοση ώστε να ανανεώνεται η αποθηκευμένη κρυφή μνήμη.
const VERSION = 'v10';
const FILES = ['./', 'index.html', 'app.js', 'stats.js', 'pkg.js', 'backup.js', 'report.js', 'preview.js', 'docx.js', 'office-config.js', 'admin.html', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png',
  'vendor/jspdf.umd.min.js', 'fonts/DejaVuSans.ttf', 'fonts/DejaVuSans-Bold.ttf'];
// Η προεπισκόπηση PDF (vendor/pdfjs, ~1,8 MB) αποθηκεύεται την πρώτη φορά που χρησιμοποιείται.

self.addEventListener('install', e => {
  // cache:'reload' = παράκαμψη της κρυφής μνήμης του browser, ώστε να μην αποθηκευτούν παλιά αρχεία στη νέα έκδοση
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isCode = u => u.origin === location.origin && (/\/$|\.(html|js|mjs|webmanifest)$/.test(u.pathname));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  const put = r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); } return r; };
  if (e.request.mode === 'navigate' || (isCode(u) && !u.pathname.includes('/vendor/'))) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(put)
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(put)));
});
