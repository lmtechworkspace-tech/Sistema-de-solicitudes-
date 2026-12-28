/**
 * instalar-v2.js — activar los avisos e instalar SIGSO en el celular (2026-12-28).
 *
 * Tres puertas, para que se note sin estorbar:
 *  1. Al ingresar, una ventana con lo que falte en ese equipo (una vez al día).
 *  2. Mientras falte algo, una franja arriba del contenido («Ahora no» la guarda hasta mañana).
 *  3. Siempre, en el menú de la cuenta: «Avisos e instalar en el celular».
 *
 * Los avisos llegan aunque SIGSO esté cerrado (sigso-sw.js + avisosTelefono.js).
 * En iPhone el sistema exige instalar primero; en el navegador interno de
 * WhatsApp no existen, y se explica cómo salir de ahí.
 */
(function () {
  'use strict';

  var U = window.UIv2;
  var ENLACE = 'https://sigso.ctrly.cl/plataforma.html?instalar=1';
  var LL = { ventana: 'sigso_ins_ventana', franja: 'sigso_ins_franja', apagado: 'sigso_avisos_apagados', instalado: 'sigso_ins_celular' };
  var ST = {
    soporta: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    reg: null, sub: null, pedir: null, ocupado: false, conectando: false, celular: false, dentro: false, forzar: false, dlg: null, msg: ''
  };

  // ---- este equipo ------------------------------------------------------
  function leer(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function guardar(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } }
  function hoy() { return new Date().toDateString(); }
  function esIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function esAndroid() { return /Android/.test(navigator.userAgent); }
  function esCelular() { return esIOS() || esAndroid(); }
  function instalada() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function enWebView() { var u = navigator.userAgent || ''; return /; wv\)|FBAN|FBAV|Instagram|WhatsApp/.test(u) || (esIOS() && !/Safari\//.test(u) && !instalada()); }
  function dispositivo() { return esIOS() ? 'iPhone' : esAndroid() ? 'Android' : 'Computador'; }

  function estadoAvisos() {
    if (enWebView()) return 'webview';
    if (esIOS() && !instalada()) return 'instalar-antes';
    if (!ST.soporta) return 'no-soporta';
    if (Notification.permission === 'denied') return 'bloqueado';
    if (ST.conectando) return 'conectando';
    return ST.sub && Notification.permission === 'granted' ? 'activo' : 'apagado';
  }
  function faltaInstalar() { return esCelular() ? !instalada() && !leer(LL.instalado) : !ST.celular && !leer(LL.instalado); }
  function faltaAvisos() { return ['activo', 'conectando', 'no-soporta'].indexOf(estadoAvisos()) === -1; }

  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {})
      .catch(function () { return { ok: false, message: 'No se pudo conectar. Inténtalo de nuevo.' }; });
  }

  // ---- avisos -----------------------------------------------------------
  function bytes(s) {
    var b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  function registrar() {
    if (ST.reg) return Promise.resolve(ST.reg);
    return navigator.serviceWorker.register('sigso-sw.js', { scope: './plataforma.html' })
      .then(function (r) { ST.reg = r; return r; });
  }
  // subscribe() exige un trabajador ya activo; recién registrado puede seguir instalándose.
  function activo(reg) {
    if (reg.active) return Promise.resolve(reg);
    return new Promise(function (ok) {
      var sw = reg.installing || reg.waiting;
      if (!sw) { ok(reg); return; }
      sw.addEventListener('statechange', function () { if (sw.state === 'activated') ok(reg); });
    });
  }
  // La primera vez en un navegador, el servicio de avisos puede tardar hasta medio minuto
  // en responder (medido: 30 s en un Chrome nuevo; después es inmediato). Nada espera por esto.
  function suscribir() {
    ST.conectando = true; pintar();
    return conectar().then(function () { ST.conectando = false; }, function (e) { ST.conectando = false; throw e; });
  }
  function conectar() {
    return registrar().then(activo).then(function (reg) {
      return Promise.all([reg.pushManager.getSubscription(), api('avisosEquipoClave')]).then(function (x) {
        var sub = x[0], r = x[1];
        if (!r || !r.ok) throw new Error((r && r.message) || 'No se pudo conectar. Inténtalo de nuevo.');
        var llave = bytes(r.data.publica);
        function nueva() { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave }); }
        if (!sub) return nueva();
        // Hecha con otra llave del servidor: los avisos no llegarían. Se rehace.
        var usada = sub.options && sub.options.applicationServerKey;
        if (usada && String(new Uint8Array(usada)) !== String(llave)) return sub.unsubscribe().then(nueva);
        return sub;
      });
    }).then(function (sub) { return informar(sub, true); });
  }
  function informar(sub, primera) {
    return api('avisosEquipoSuscribir', { suscripcion: sub.toJSON(), dispositivo: dispositivo() }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.message) || 'No se pudo activar los avisos.');
        // La dieron de baja: se saca otra (una sola vez).
        if (r.data.renovar) {
          if (!primera) throw new Error('No se pudo activar los avisos. Inténtalo de nuevo en un rato.');
          var llave = sub.options.applicationServerKey;
          return sub.unsubscribe().then(function () { return ST.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave }); })
            .then(function (otra) { return informar(otra, false); });
        }
        ST.sub = sub;
      });
  }
  function activar() {
    if (ST.ocupado || !ST.soporta) return Promise.resolve();
    ST.ocupado = true; ST.msg = ''; pintar();
    // El permiso se pide en el mismo toque (Safari lo exige).
    return Notification.requestPermission().then(function (p) {
      api('reportarPermisoNotificacionesSO', { permiso: p });
      if (p !== 'granted') throw new Error(p === 'denied' ? '' : 'No se activaron: falta elegir «Permitir» en el mensaje del navegador.');
      guardar(LL.apagado, '');
      return suscribir();
    }).then(function () {
      return api('avisosEquipoProbar', { endpoint: ST.sub.endpoint });
    }).then(function (r) {
      ST.msg = r && r.ok ? 'Listo. Te mandamos un aviso de prueba.' : 'Quedaron activados, pero el aviso de prueba no salió. Prueba de nuevo en un rato.';
    }).catch(function (e) {
      ST.msg = e && e.name && e.name !== 'Error' ? 'Este navegador no dejó activar los avisos. Prueba con Chrome o Edge.' : ((e && e.message) || '');
    }).then(function () { ST.ocupado = false; pintar(); });
  }
  function apagar() {
    var sub = ST.sub; if (!sub) return;
    ST.sub = null; ST.msg = 'Avisos apagados en este equipo.';
    guardar(LL.apagado, '1'); pintar();
    api('avisosEquipoQuitar', { endpoint: sub.endpoint }).then(function () { return sub.unsubscribe(); }).catch(function () { /* ya no estaba */ });
  }

  // ---- instalar ---------------------------------------------------------
  window.addEventListener('beforeinstallprompt', function (ev) { ev.preventDefault(); ST.pedir = ev; pintar(); });
  window.addEventListener('appinstalled', function () {
    ST.pedir = null;
    if (esCelular()) guardar(LL.instalado, '1');
    ST.msg = 'Listo. SIGSO quedó instalado: ábrelo desde su ícono.'; pintar();
  });
  function instalar() {
    if (!ST.pedir) return;
    var p = ST.pedir; ST.pedir = null; // el navegador permite usarlo una sola vez
    p.prompt();
    p.userChoice.then(function () { pintar(); }).catch(function () { pintar(); });
  }

  // ---- ventana ----------------------------------------------------------
  function pasos(l) { return '<ol class="ins2-pasos">' + l.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>'; }
  function bloque(icono, titulo, listo, html) {
    return '<section class="ins2-bloque' + (listo ? ' ins2-bloque--ok' : '') + '"><span class="ins2-ico">' + U.ico(listo ? 'check' : icono, 22) + '</span>' +
      '<div class="ins2-txt"><h3>' + titulo + '</h3>' + html + '</div></section>';
  }
  function bloqueAvisos() {
    var e = estadoAvisos();
    var t = {
      activo: '<p>Activadas en este equipo. Te llegan aunque SIGSO esté cerrado.</p>',
      apagado: '<p>Te llegan tareas, plazos y pausas aunque SIGSO esté cerrado. Cuando el navegador pregunte, elige <b>Permitir</b>.</p>',
      conectando: '<p>Conectando este equipo. La primera vez puede tardar hasta un minuto; puedes seguir trabajando.</p>',
      bloqueado: '<p>Están bloqueadas en este equipo. Para activarlas:</p>' + (instalada() && esCelular()
        ? pasos(['Abre los <b>Ajustes</b> del teléfono.', 'Entra a <b>Notificaciones › SIGSO</b> y permítelas.', 'Vuelve a abrir SIGSO.'])
        : pasos(['Toca el ícono que está junto a la dirección de la página.', 'En <b>Notificaciones</b>, elige <b>Permitir</b>.', 'Recarga la página.'])),
      'instalar-antes': '<p>En iPhone se activan después de instalar SIGSO: ábrelo desde el ícono nuevo y te lo pedirá ahí.</p>',
      webview: '<p>Aquí no se pueden activar. Primero abre SIGSO en ' + (esIOS() ? 'Safari' : 'Chrome') + '.</p>',
      'no-soporta': '<p>Este navegador no permite notificaciones. Usa Chrome, Edge o Safari actualizado.</p>'
    }[e];
    if (e === 'apagado') t += U.boton({ texto: ST.ocupado ? 'Activando…' : 'Activar notificaciones', icono: 'campana', variante: 'primario', clase: 'js-ins2-activar', deshabilitado: ST.ocupado });
    if (e === 'activo') t += '<div class="ins2-fila">' + U.boton({ texto: 'Enviar una prueba', sm: true, clase: 'js-ins2-probar' }) + U.boton({ texto: 'Apagar', sm: true, variante: 'fantasma', clase: 'js-ins2-apagar' }) + '</div>';
    return bloque('campana', { activo: 'Notificaciones activadas', conectando: 'Activando las notificaciones' }[e] || 'Activa las notificaciones', e === 'activo', t);
  }
  function bloqueInstalar() {
    if (instalada()) return esCelular() ? bloque('descargar', 'SIGSO está instalado', true, '<p>Lo estás usando desde su ícono.</p>') : bloqueQR();
    if (enWebView()) {
      return bloque('descargar', 'Instala SIGSO en tu celular', false, '<p>Estás dentro de otra aplicación. Copia el enlace y ábrelo en ' + (esIOS() ? 'Safari' : 'Chrome') + ' para instalarlo.</p>' +
        U.boton({ texto: 'Copiar el enlace', icono: 'copiar', variante: 'primario', clase: 'js-ins2-copiar' }));
    }
    if (esIOS()) {
      return bloque('descargar', 'Instala SIGSO en tu iPhone', false, pasos(['Toca <b>Compartir</b> ' + U.ico('subir', 16) + ' en Safari.', 'Elige <b>Agregar a inicio</b> y luego <b>Agregar</b>.', 'Abre SIGSO desde el ícono nuevo e ingresa.']));
    }
    if (esAndroid()) {
      return bloque('descargar', 'Instala SIGSO en tu celular', false, ST.pedir
        ? '<p>Queda con su ícono, como cualquier aplicación. No ocupa espacio ni pasa por la tienda.</p>' + U.boton({ texto: 'Instalar SIGSO', icono: 'descargar', variante: 'primario', clase: 'js-ins2-instalar' })
        : pasos(['Toca los tres puntos <b>⋮</b> del navegador.', 'Elige <b>Instalar aplicación</b> o <b>Agregar a la pantalla principal</b>.', 'Abre SIGSO desde el ícono nuevo.']));
    }
    return bloqueQR();
  }
  function bloqueQR() {
    if (ST.celular || leer(LL.instalado)) {
      return bloque('descargar', 'SIGSO en tu celular', true, '<p>Ya lo tienes en tu celular. Para otro teléfono, escanea este código.</p>' + qr() + pc());
    }
    return bloque('descargar', 'Instala SIGSO en tu celular', false, '<p>Escanea el código con la cámara del celular, ingresa y sigue los pasos en pantalla.</p>' + qr() +
      '<div class="ins2-fila">' + U.boton({ texto: 'Ya lo tengo en mi celular', sm: true, variante: 'fantasma', clase: 'js-ins2-yatengo' }) + '</div>' + pc());
  }
  function qr() { return '<img class="ins2-qr" src="assets/sigso/qr-instalar.svg" width="168" height="168" alt="Código QR para abrir SIGSO en el celular" />'; }
  function pc() { return ST.pedir ? '<div class="ins2-fila">' + U.boton({ texto: 'Instalar también en este computador', sm: true, icono: 'descargar', clase: 'js-ins2-instalar' }) + '</div>' : ''; }

  function cuerpo() {
    // En iPhone (y dentro de WhatsApp) instalar va primero: sin eso no hay avisos.
    var antes = ['instalar-antes', 'webview'].indexOf(estadoAvisos()) !== -1;
    return (antes ? bloqueInstalar() + bloqueAvisos() : bloqueAvisos() + bloqueInstalar()) + '<p class="ins2-msg" role="status">' + U.esc(ST.msg) + '</p>';
  }
  function abrir() {
    if (ST.dlg) return;
    ST.msg = '';
    guardar(LL.ventana, hoy());
    var antes = document.activeElement;
    var el = document.createElement('div');
    el.className = 'sx2 sx2-dialogo ins2';
    el.innerHTML = '<div class="sx2-drawer__telon js-ins2-cerrar"></div>' +
      '<div class="sx2-dialogo__caja ins2-caja" role="dialog" aria-modal="true" aria-labelledby="ins2-t">' +
      '<div class="ins2-cab"><h2 class="sx2-dialogo__titulo" id="ins2-t" tabindex="-1">Que no se te pase nada</h2>' +
      U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-ins2-cerrar' }) + '</div>' +
      '<div class="ins2-cuerpo"></div><div class="sx2-dialogo__acciones">' + U.boton({ texto: 'Ahora no', clase: 'js-ins2-cerrar js-ins2-pie' }) + '</div></div>';
    function tecla(ev) {
      if (ev.key === 'Escape') { cerrar(); return; }
      if (ev.key !== 'Tab') return;
      var f = Array.prototype.filter.call(el.querySelectorAll('button'), function (b) { return !b.disabled; });
      var i = f.indexOf(document.activeElement);
      if (ev.shiftKey ? i <= 0 : i === f.length - 1) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
    }
    function cerrar() {
      document.removeEventListener('keydown', tecla);
      el.remove(); ST.dlg = null; ST.msg = ''; pintar();
      if (antes && antes.isConnected && antes.focus) antes.focus();
    }
    el.addEventListener('click', function (ev) { if (ev.target.closest('.js-ins2-cerrar')) cerrar(); else acciones(ev); });
    document.addEventListener('keydown', tecla);
    document.body.appendChild(el);
    ST.dlg = { el: el, cerrar: cerrar };
    pintar();
    el.querySelector('#ins2-t').focus();
  }
  function acciones(ev) {
    var t = ev.target;
    if (t.closest('.js-ins2-activar')) activar();
    else if (t.closest('.js-ins2-instalar')) instalar();
    else if (t.closest('.js-ins2-apagar')) apagar();
    else if (t.closest('.js-ins2-yatengo')) { guardar(LL.instalado, '1'); pintar(); }
    else if (t.closest('.js-ins2-probar')) {
      api('avisosEquipoProbar', { endpoint: ST.sub && ST.sub.endpoint }).then(function (r) { ST.msg = r && r.ok ? 'Enviado. Debería llegarte en unos segundos.' : ((r && r.message) || 'No salió. Inténtalo en un rato.'); pintar(); });
    } else if (t.closest('.js-ins2-copiar')) {
      (navigator.clipboard ? navigator.clipboard.writeText(ENLACE) : Promise.reject()).then(function () { ST.msg = 'Enlace copiado.'; }, function () { ST.msg = 'Escribe esta dirección en el navegador: sigso.ctrly.cl'; }).then(pintar);
    }
  }

  // ---- franja sobre el contenido -----------------------------------------
  function pintarFranja() {
    var main = document.querySelector('#vista-shell main.sigso-contenido');
    if (!main) return;
    var f = document.getElementById('ins2-franja'), a = faltaAvisos(), i = faltaInstalar();
    if (!ST.dentro || (!a && !i) || leer(LL.franja) === hoy()) { if (f) f.remove(); return; }
    if (!f) {
      f = document.createElement('div'); f.id = 'ins2-franja'; f.className = 'sx2 ins2-franja';
      f.addEventListener('click', function (ev) {
        if (ev.target.closest('.js-ins2-abrir')) abrir();
        else if (ev.target.closest('.js-ins2-despues')) { guardar(LL.franja, hoy()); pintarFranja(); }
      });
      main.parentNode.insertBefore(f, main);
    }
    var txt = a && i ? 'Activa las notificaciones e instala SIGSO en tu celular' : a ? 'Activa las notificaciones en este equipo' : 'Instala SIGSO en tu celular';
    f.innerHTML = '<span class="ins2-franja__ico">' + U.ico(a ? 'campana' : 'descargar', 18) + '</span><strong>' + txt + '</strong>' +
      '<span class="ins2-franja__acc">' + U.boton({ texto: a ? 'Activar' : 'Instalar', sm: true, variante: 'primario', clase: 'js-ins2-abrir' }) +
      U.boton({ texto: 'Ahora no', sm: true, variante: 'fantasma', clase: 'js-ins2-despues' }) + '</span>';
  }
  function pintar() {
    if (ST.dlg) {
      ST.dlg.el.querySelector('.ins2-cuerpo').innerHTML = cuerpo();
      ST.dlg.el.querySelector('.js-ins2-pie').textContent = faltaAvisos() || faltaInstalar() ? 'Ahora no' : 'Listo';
    }
    pintarFranja();
  }

  // ---- al ingresar --------------------------------------------------------
  // Espera a que no haya otra ventana encima (recorrido de bienvenida, un aviso, un panel).
  function abrirCuandoSePueda(vueltas) {
    var shell = document.getElementById('vista-shell'), tour = document.getElementById('tour-bienvenida');
    if (!ST.dentro || !shell || shell.hidden || vueltas > 300) return;
    if ((tour && !tour.hidden) || document.querySelector('.sigso-modal-fondo, .sx2-dialogo, .sx2-drawer')) {
      setTimeout(function () { abrirCuandoSePueda(vueltas + 1); }, 1000); return;
    }
    abrir();
  }
  function alEntrar() {
    ST.dentro = true;
    var listo = api('avisosEquipoClave').then(function (r) { ST.celular = !!(r && r.ok && r.data && r.data.celular); });
    // Con el permiso ya dado se conecta solo, y el equipo queda atado a la sesión de quien entró.
    if (ST.soporta && Notification.permission === 'granted' && !leer(LL.apagado)) {
      suscribir().catch(function () { ST.sub = null; }).then(pintar);
    }
    listo.then(function () {
      pintar();
      var e = estadoAvisos();
      var toca = (['apagado', 'instalar-antes', 'webview'].indexOf(e) !== -1 && !leer(LL.apagado)) || faltaInstalar();
      if (ST.forzar || (toca && leer(LL.ventana) !== hoy())) { ST.forzar = false; setTimeout(function () { abrirCuandoSePueda(0); }, 900); }
    });
  }

  try {
    var q = new URLSearchParams(location.search);
    if (q.get('instalar')) {
      ST.forzar = true; q.delete('instalar');
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    }
  } catch (e) { /* navegador antiguo */ }
  document.addEventListener('sigso:shell-listo', alEntrar);
  document.addEventListener('sigso:sesion-cerrada', function () { ST.dentro = false; ST.sub = null; ST.celular = false; if (ST.dlg) ST.dlg.cerrar(); pintarFranja(); });
  if (ST.soporta) {
    navigator.serviceWorker.addEventListener('message', function (ev) {
      var d = ev.data || {};
      if (ST.dentro && (d.tipo === 'aviso-nuevo' || d.tipo === 'abrir-aviso')) document.dispatchEvent(new CustomEvent('sigso:' + d.tipo, { detail: d }));
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('btn-menu-instalar'), ico = document.getElementById('ico-instalar');
    if (ico) ico.innerHTML = Iconos.svg('campana', { tam: 15 });
    if (b) b.addEventListener('click', function () { document.getElementById('menu-usuario').classList.add('sigso-oculto'); document.getElementById('btn-menu-usuario').setAttribute('aria-expanded', 'false'); abrir(); });
  });

  window.SigsoInstalar = { abrir: abrir, activar: activar, conectado: function () { return !!ST.sub; } };
})();
