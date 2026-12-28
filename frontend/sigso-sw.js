/**
 * sigso-sw.js — trabajador en segundo plano de SIGSO (2026-12-28).
 * Solo muestra el aviso que manda el servidor (avisosTelefono.js) y, al
 * tocarlo, abre el módulo. No guarda páginas ni intercepta la red: SIGSO
 * siempre se ve con su última versión. Alcance: solo plataforma.html (el
 * portal del contratista tiene el suyo, portal-sw.js).
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (ev) { ev.waitUntil(self.clients.claim()); });

function ventanas_() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (vs) {
    return vs.filter(function (v) { return v.url.indexOf('plataforma.html') !== -1; });
  });
}

self.addEventListener('push', function (ev) {
  var d = {};
  try { d = ev.data ? ev.data.json() : {}; } catch (e) { d = {}; }
  ev.waitUntil(Promise.all([
    self.registration.showNotification(d.titulo || 'SIGSO', {
      body: d.cuerpo || 'Tienes un aviso nuevo.',
      icon: 'assets/sigso/icono-192.png',
      badge: 'assets/sigso/insignia-96.png',
      tag: d.tag || 'sigso',
      lang: 'es-CL',
      data: { modulo: d.modulo || '', notif: d.tag || '' }
    }),
    // Si SIGSO está abierto, la campana se actualiza al tiro.
    ventanas_().then(function (vs) { vs.forEach(function (v) { v.postMessage({ tipo: 'aviso-nuevo' }); }); })
  ]));
});

self.addEventListener('notificationclick', function (ev) {
  ev.notification.close();
  var d = ev.notification.data || {};
  ev.waitUntil(ventanas_().then(function (vs) {
    if (vs[0]) { vs[0].postMessage({ tipo: 'abrir-aviso', modulo: d.modulo || '', notif: d.notif || '' }); return vs[0].focus(); }
    return self.clients.openWindow(new URL('plataforma.html' + (d.modulo ? '#/' + encodeURIComponent(d.modulo) : ''), self.registration.scope).href);
  }));
});
