// Mon mois n'utilise plus de service worker.
// Ce fichier remplace l'ancien : il vide ses copies en cache, se désinstalle
// et recharge l'application pour qu'elle charge la dernière version publiée.
// Il peut être supprimé du dépôt une fois l'application rouverte sur chaque appareil.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({type: 'window'})) c.navigate(c.url);
  })());
});
