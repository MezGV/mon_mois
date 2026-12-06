const APP_VERSION = '05.12.2026';
$('appVer').textContent = 'Mon mois · version ' + APP_VERSION;
history.replaceState(null, '', '#seance');      // l'application s'ouvre toujours sur le Bilan
try { snapshotDaily(localStorage.getItem(KEY)); } catch (e) {}   // copie du jour, prise à l'ouverture
route(); render();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});   // fonctionnement hors connexion
