const CACHE = 'mon-mois-cache';
const FILES = ['./', 'index.html', 'css/app.css', 'apple-touch-icon.png',
  'js/core.js', 'js/ui.js', 'js/bilan.js', 'js/revenus.js', 'js/provisions.js', 'js/depenses.js',
  'js/planning.js', 'js/conges.js', 'js/reglages.js', 'js/app.js'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // fichiers de l'application : réseau d'abord (mises à jour immédiates), copie locale hors connexion
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  } else if (FONT_HOSTS.includes(url.hostname)) {
    // polices : copie locale d'abord, mémorisée à la première utilisation
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
