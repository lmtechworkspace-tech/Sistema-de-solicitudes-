/**
 * respaldo-publico.js — página del cliente de Respaldo documental (documentos.html#t=<token>).
 *
 * Sin cuenta ni clave: el token del enlace es lo único que identifica el pedido
 * (ver backend/logica/respaldoDocumental.js). Celular primero:
 *  - Cada archivo SUBE APENAS SE ELIGE (cola de 2 a la vez, con barra de avance y
 *    reintento automático). Si se corta la señal o se cierra la pestaña, lo ya
 *    subido queda; la misma `clave` por archivo hace que un reintento no duplique.
 *  - Las fotos se ACHICAN en el teléfono antes de subir (lado mayor 2000 px, JPEG
 *    0,82): una foto de 5 MB queda en ~400 KB, legible y 10 veces más rápida con
 *    datos. Las HEIC del iPhone salen como JPG cuando el navegador las sabe leer.
 *  - En computador se puede ARRASTRAR archivos sobre cada documento.
 * El token va en el fragmento (#t=) a propósito: el navegador no lo manda al
 * servidor de la página ni a otros sitios.
 */
(function () {
  'use strict';

  var CFG = window.SIGSO_CONFIG || {};
  var URL_API = CFG.INTAKE_URL;
  var URL_SUBIR = String(CFG.NODE_API_URL || CFG.INTAKE_URL || '').replace(/\/v1\/accion\/?$/, '/v1/respaldo/subir');
  var TOKEN = leerToken_();
  var LADO_MAX = 2000, CALIDAD = 0.82, ACHICAR_DESDE = 1.2 * 1024 * 1024;
  var ACEPTA = 'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.xml,.csv,.txt';
  var app = document.getElementById('rd-app');

  var pedido_ = null;           // la vista que manda el servidor
  var cola_ = [];               // subidas locales { id, item_id, nombre, estado, pct, error, archivo, clave, intentos }
  var activas_ = 0, enviado_ = false, enviando_ = false, notaAbierta_ = {};

  // ---- utilidades --------------------------------------------------------------------
  function leerToken_() {
    var h = (location.hash || '').replace(/^#/, '');
    var m = /(?:^|&)t=([A-Za-z0-9_-]{20,64})/.exec(h) || /[?&]t=([A-Za-z0-9_-]{20,64})/.exec(location.search || '');
    return m ? m[1] : '';
  }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kb(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function fechaLarga(f) {
    if (!f) return '';
    var M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var p = String(f).slice(0, 10).split('-');
    return Number(p[2]) + ' de ' + M[Number(p[1]) - 1];
  }
  function guardado(k, v) { try { if (v === undefined) return localStorage.getItem('rd_' + k) || ''; localStorage.setItem('rd_' + k, v); } catch (e) { return ''; } return ''; }
  var toastT = null;
  function toast(t) {
    var el = document.getElementById('rd-toast');
    if (!el) { el = document.createElement('div'); el.id = 'rd-toast'; el.className = 'rd-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = t; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 4200);
  }
  var ICO = {
    camara: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    subir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>',
    doc: '<svg class="rd-archivo__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>',
    img: '<svg class="rd-archivo__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></svg>',
    x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    candado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
  };

  // ---- servidor ----------------------------------------------------------------------
  function api(accion, d) {
    return llamarApi(URL_API, accion, Object.assign({ t: TOKEN }, d || {})).then(function (r) {
      if (r && r.ok) return r.data;
      throw new Error((r && (r.message || r.error)) || 'No se pudo conectar.');
    });
  }
  function cargar() {
    if (!TOKEN) return pantallaEstado('Enlace incompleto', 'Abre el enlace completo que te envió HomePymes. Si lo copiaste, revisa que no le falte el final.', 'neutro');
    api('respaldoPublicoVer').then(function (d) { pedido_ = d; pintar(); })
      .catch(function (e) { pantallaEstado('No pudimos abrir tu pedido', e.message, 'neutro'); });
  }

  // ---- pintar ------------------------------------------------------------------------
  function pantallaEstado(titulo, texto, tono, extra) {
    app.innerHTML = '<section class="rd-estado"><div class="rd-estado__ico rd-estado__ico--' + (tono || 'neutro') + '">' + (tono === 'ok' ? ICO.ok : ICO.candado) + '</div>' +
      '<h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p>' + (extra || '') + '</section>';
  }
  function localesDe(itemId) { return cola_.filter(function (u) { return u.item_id === itemId; }); }
  function itemListo(i) { return i.estado !== 'PENDIENTE' && i.estado !== 'OBSERVADO'; }

  function pintar() {
    var p = pedido_;
    if (!p) return;
    if (enviado_) return pintarEnviado();
    // Conserva el foco y lo escrito (pintar reemplaza el HTML).
    var act = document.activeElement, idFoco = act && act.id, selIni = act && act.selectionStart;
    var vals = {};
    Array.prototype.forEach.call(app.querySelectorAll('textarea[id], input[type=text][id]'), function (el) { vals[el.id] = el.value; });

    var pct = p.total ? Math.round(p.listos / p.total * 100) : 0;
    var cerrado = !p.abierto;
    var portada = '<section class="rd-portada" aria-labelledby="rd-empresa">' +
      '<span class="rd-portada__etiqueta">Pedido de documentos · ' + esc(p.periodo_txt) + '</span>' +
      '<h1 id="rd-empresa">' + esc(p.empresa) + '</h1>' +
      '<p class="rd-portada__dato">' + (p.rut ? 'RUT ' + esc(p.rut) + ' · ' : '') + (p.pedido_por ? 'lo pidió ' + esc(p.pedido_por.split(' ')[0]) + ', de HomePymes' : 'HomePymes') + '</p>' +
      (p.mensaje ? '<p class="rd-portada__mensaje">' + esc(p.mensaje) + '</p>' : '') +
      '<div class="rd-avance"><div class="rd-avance__fila"><span>' + p.listos + ' de ' + p.total + ' listos</span>' +
      (p.fecha_limite ? '<span>Fecha límite: ' + esc(fechaLarga(p.fecha_limite)) + '</span>' : '') + '</div>' +
      '<div class="rd-barra" role="progressbar" aria-label="Avance del pedido" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div></div>' +
      (cerrado ? '' : '<p class="rd-portada__dato">No necesitas clave. Cada archivo se guarda apenas lo eliges; si se corta la señal, vuelve a este mismo enlace.' +
        ' Si esta no es tu empresa, no subas nada y avísale a HomePymes.</p>') +
      '</section>';

    var avisoCerrado = cerrado ? '<p class="rd-aviso rd-aviso--alerta">' + (p.estado === 'CERRADO' ? 'Este pedido ya está cerrado: HomePymes recibió todo. ¡Gracias!' :
      'Este enlace venció. Si te falta enviar algo, pídele a HomePymes que lo reabra.') + '</p>' : '';

    var items = p.items.map(function (i) { return tarjetaItem(i, cerrado); }).join('');

    var faltan = p.faltan_obligatorios || [];
    var subiendo = cola_.some(function (u) { return u.estado === 'subiendo' || u.estado === 'esperando'; });
    var envio = cerrado ? '' : '<section class="rd-tarjeta" aria-labelledby="rd-envio-t">' +
      '<h2 id="rd-envio-t" style="margin:0;font-size:17px">Para terminar</h2>' +
      '<div class="rd-campo"><label for="rd-comentario">Comentarios para HomePymes <span style="font-weight:500;color:var(--tenue)">(opcional)</span></label>' +
      '<textarea id="rd-comentario" class="rd-entrada" rows="3" maxlength="2000" placeholder="Ej.: la factura de Copec incluye dos meses; el arriendo subió en noviembre.">' + esc(vals['rd-comentario'] != null ? vals['rd-comentario'] : p.comentario) + '</textarea></div>' +
      '<div class="rd-campo"><label for="rd-nombre">¿Quién envía?</label>' +
      '<input id="rd-nombre" type="text" class="rd-entrada" maxlength="100" autocomplete="name" placeholder="Nombre y apellido" value="' + esc(vals['rd-nombre'] != null ? vals['rd-nombre'] : (p.remitente_nombre || guardado('nombre'))) + '"></div>' +
      '<div class="rd-campo"><label for="rd-contacto">Correo o teléfono <span style="font-weight:500;color:var(--tenue)">(opcional)</span></label>' +
      '<input id="rd-contacto" type="text" class="rd-entrada" maxlength="120" autocomplete="email" placeholder="Para avisarte si algo hay que corregir" value="' + esc(vals['rd-contacto'] != null ? vals['rd-contacto'] : guardado('contacto')) + '">' +
      '<small>Lo recordamos en este dispositivo para la próxima vez.</small></div>' +
      (faltan.length ? '<p class="rd-aviso rd-aviso--alerta">Falta: ' + esc(faltan.join(', ')) + '. Puedes enviar ahora y completar después con este mismo enlace.</p>' : '') +
      '<p class="rd-aviso rd-aviso--error" id="rd-error-envio" hidden></p>' +
      '<button type="button" class="rd-boton rd-boton--marca" data-accion="enviar"' + (subiendo || enviando_ ? ' disabled' : '') + '>' +
      (enviando_ ? 'Enviando…' : subiendo ? 'Esperando que terminen de subir…' : (p.enviado_en ? 'Enviar de nuevo a HomePymes' : 'Enviar a HomePymes')) + '</button>' +
      (p.enviado_en ? '<p class="rd-aviso rd-aviso--ok">Ya enviaste este pedido. Si agregas algo, vuelve a enviarlo para avisarnos.</p>' : '') +
      '</section>';

    app.innerHTML = '<div class="rd-cuerpo"><div class="rd-lateral">' + portada + avisoCerrado + '</div>' +
      '<div class="rd-principal"><div class="rd-items">' + items + '</div>' + envio + '</div></div>';

    if (idFoco) {
      var el = document.getElementById(idFoco);
      if (el) { el.focus(); try { if (selIni != null && el.setSelectionRange) el.setSelectionRange(selIni, selIni); } catch (e) { /* */ } }
    }
  }

  function tarjetaItem(i, cerrado) {
    var locales = localesDe(i.item_id).filter(function (u) { return u.estado !== 'listo'; });
    var chip = i.estado === 'OBSERVADO' ? '<span class="rd-chip rd-chip--obs">Por corregir</span>' :
      itemListo(i) ? '<span class="rd-chip rd-chip--ok">' + (i.estado === 'SIN_MOVIMIENTO' ? 'No tuve' : i.estado === 'APROBADO' ? 'Revisado' : 'Listo') + '</span>' :
        i.obligatorio ? '<span class="rd-chip rd-chip--obl">Obligatorio</span>' : '<span class="rd-chip rd-chip--opc">Opcional</span>';
    var obsArchivos = i.archivos.filter(function (a) { return a.revision === 'OBSERVADO'; });
    var obs = i.observacion ? '<p class="rd-obs"><b>HomePymes te pide</b>' + esc(i.observacion) + '</p>' : '';
    var archivos = i.archivos.map(function (a) {
      var esImg = /\.(jpe?g|png|gif|webp|heic)$/i.test(a.nombre);
      var est = a.revision === 'APROBADO' ? '<span class="rd-archivo__estado es-ok">Revisado por HomePymes</span>' :
        a.revision === 'OBSERVADO' ? '<span class="rd-archivo__estado es-obs">Por corregir: ' + esc(a.observacion) + '</span>' :
          '<span class="rd-archivo__estado es-ok">Guardado · ' + kb(a.bytes) + '</span>';
      return '<li class="rd-archivo">' + (esImg ? ICO.img : ICO.doc) + '<div class="rd-archivo__info"><span class="rd-archivo__nombre">' + esc(a.nombre) + '</span>' + est + '</div>' +
        (a.puede_quitar ? '<button type="button" class="rd-icono-btn" data-accion="quitar" data-archivo="' + esc(a.archivo_id) + '" aria-label="Quitar ' + esc(a.nombre) + '">' + ICO.x + '</button>' : '') + '</li>';
    }).join('') + locales.map(function (u) {
      var est = u.estado === 'error' ? '<span class="rd-archivo__estado es-error">' + esc(u.error) + '</span>' :
        u.estado === 'esperando' ? '<span class="rd-archivo__estado">En espera…</span>' :
          '<div class="rd-mini-barra" aria-hidden="true"><span data-barra="' + u.id + '" style="width:' + u.pct + '%"></span></div><span class="rd-archivo__estado" data-txt="' + u.id + '">' + (u.preparando ? 'Preparando foto…' : 'Subiendo ' + u.pct + '%') + '</span>';
      return '<li class="rd-archivo">' + ICO.doc + '<div class="rd-archivo__info"><span class="rd-archivo__nombre">' + esc(u.nombre) + '</span>' + est + '</div>' +
        (u.estado === 'error' ? (u.reintentable ? '<button type="button" class="rd-reintentar" data-accion="reintentar" data-local="' + u.id + '">Reintentar</button>' : '') +
          '<button type="button" class="rd-icono-btn" data-accion="descartar" data-local="' + u.id + '" aria-label="Descartar">' + ICO.x + '</button>' : '') + '</li>';
    }).join('');
    var hayArchivos = i.archivos.length || locales.length;
    var puedeSubir = !cerrado && !i.sin_movimiento;
    var acciones = puedeSubir ? '<div class="rd-acciones">' +
      '<label class="rd-boton rd-boton--lleno">' + ICO.camara + 'Tomar foto<input type="file" accept="image/*" capture="environment" class="rd-solo-lector" data-item="' + i.item_id + '"></label>' +
      '<label class="rd-boton">' + ICO.subir + 'Elegir archivos<input type="file" multiple accept="' + ACEPTA + '" class="rd-solo-lector" data-item="' + i.item_id + '"></label>' +
      '</div><p class="rd-arrastra">o arrastra los archivos aquí</p>' : '';
    var pregunta = i.pregunta && !i.sin_movimiento ? '<div class="rd-pregunta"><span class="rd-pregunta__txt" id="pq-' + i.item_id + '">' + esc(i.pregunta) + '</span>' +
      '<div class="rd-pregunta__ops" role="group" aria-labelledby="pq-' + i.item_id + '">' +
      ['SI', 'NO'].map(function (v) {
        return '<button type="button" class="rd-op" data-accion="responder" data-item="' + i.item_id + '" data-valor="' + v + '" aria-pressed="' + (i.respuesta === v) + '"' + (cerrado ? ' disabled' : '') + '>' + (v === 'SI' ? 'Sí' : 'No') + '</button>';
      }).join('') + '</div></div>' : '';
    var noTuve = !hayArchivos && !i.es_otros && !cerrado ? '<label class="rd-check"><input type="checkbox" data-accion="no-tuve" data-item="' + i.item_id + '"' + (i.sin_movimiento ? ' checked' : '') + '>Este mes no tuve ' + esc(i.nombre.toLowerCase()) + '</label>' : '';
    var notaVisible = notaAbierta_[i.item_id] || i.nota_cliente;
    var nota = cerrado ? (i.nota_cliente ? '<p class="rd-item__ayuda">Tu nota: ' + esc(i.nota_cliente) + '</p>' : '') :
      notaVisible ? '<div class="rd-campo"><label for="nota-' + i.item_id + '">Nota sobre ' + esc(i.nombre.toLowerCase()) + '</label>' +
        '<textarea id="nota-' + i.item_id + '" class="rd-entrada" rows="2" maxlength="500" data-nota="' + i.item_id + '">' + esc(i.nota_cliente) + '</textarea></div>' :
        '<button type="button" class="rd-nota-btn" data-accion="nota" data-item="' + i.item_id + '">+ Agregar una nota</button>';
    return '<article class="rd-tarjeta rd-item' + (i.es_otros ? ' rd-item--ancho' : '') + '" data-soltar="' + (puedeSubir ? i.item_id : '') + '" aria-labelledby="it-' + i.item_id + '">' +
      '<div class="rd-item__cab"><div><h2 id="it-' + i.item_id + '">' + esc(i.nombre) + '</h2>' + (i.ayuda ? '<p class="rd-item__ayuda">' + esc(i.ayuda) + '</p>' : '') + '</div>' + chip + '</div>' +
      obs + (obsArchivos.length && !i.observacion ? '<p class="rd-obs"><b>HomePymes te pide</b>Corrige el archivo marcado y vuelve a subirlo.</p>' : '') +
      (hayArchivos ? '<ul class="rd-archivos">' + archivos + '</ul>' : '') + acciones + pregunta + noTuve + nota + '</article>';
  }

  function pintarEnviado() {
    var p = pedido_;
    var filas = p.items.map(function (i) {
      var e = i.archivos.length ? i.archivos.length + (i.archivos.length === 1 ? ' archivo' : ' archivos') : i.sin_movimiento ? 'No tuve' : 'Pendiente';
      return '<div class="rd-resumen__fila"><span>' + esc(i.nombre) + '</span><b>' + e + '</b></div>';
    }).join('');
    pantallaEstado('¡Recibido, gracias!', (p.pedido_por ? p.pedido_por.split(' ')[0] + ' ya tiene' : 'HomePymes ya tiene') + ' tus documentos de ' + p.periodo_txt.toLowerCase() +
      '. Si algo hay que corregir, te avisaremos y lo verás en este mismo enlace.', 'ok',
      '<div class="rd-tarjeta rd-resumen"><span style="font-size:13px;color:var(--tenue);font-weight:700">COMPROBANTE ' + esc(p.folio) + '</span>' + filas + '</div>' +
      (p.abierto ? '<button type="button" class="rd-boton" data-accion="volver" style="width:100%;max-width:460px">Agregar algo que me faltó</button>' : ''));
  }

  // ---- fotos: achicar en el teléfono ------------------------------------------------
  function achicar(archivo) {
    var esImagen = /^image\/(jpeg|png|webp|heic|heif)$/i.test(archivo.type) || /\.(heic|heif)$/i.test(archivo.name);
    if (!esImagen || !window.createImageBitmap) return Promise.resolve(archivo);
    var heic = /heic|heif/i.test(archivo.type) || /\.(heic|heif)$/i.test(archivo.name);
    if (!heic && archivo.size < ACHICAR_DESDE) return Promise.resolve(archivo);
    return createImageBitmap(archivo, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(archivo); }).then(function (bmp) {
      var f = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
      var w = Math.round(bmp.width * f), h = Math.round(bmp.height * f);
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return new Promise(function (ok) { c.toBlob(function (b) { ok(b); }, 'image/jpeg', CALIDAD); });
    }).then(function (blob) {
      if (!blob || (!heic && blob.size >= archivo.size)) return archivo;
      var nombre = archivo.name.replace(/\.[^.]+$/, '') + '.jpg';
      try { return new File([blob], nombre, { type: 'image/jpeg' }); } catch (e) { blob.name = nombre; return blob; }
    }).catch(function () { return archivo; }); // si no se puede leer (HEIC en Chrome), va tal cual
  }

  // ---- cola de subida ----------------------------------------------------------------
  function agregarArchivos(itemId, lista) {
    if (!lista || !lista.length) return;
    var max = (pedido_.max_archivo_mb || 25) * 1048576;
    Array.prototype.forEach.call(lista, function (f) {
      var u = { id: uid(), item_id: itemId, nombre: f.name || 'foto.jpg', archivo: f, clave: 'w' + uid(), pct: 0, estado: 'esperando', intentos: 0, preparando: false };
      if (f.size > max * 3) { u.estado = 'error'; u.error = 'Pesa más de ' + pedido_.max_archivo_mb + ' MB.'; }
      cola_.push(u);
    });
    pintar(); siguiente();
  }
  function siguiente() {
    while (activas_ < 2) {
      var u = cola_.filter(function (x) { return x.estado === 'esperando'; })[0];
      if (!u) break;
      subir(u);
    }
    if (!cola_.some(function (x) { return x.estado === 'esperando' || x.estado === 'subiendo'; })) pintar();
  }
  function actualizarBarra(u) {
    var b = app.querySelector('[data-barra="' + u.id + '"]'), t = app.querySelector('[data-txt="' + u.id + '"]');
    if (b) b.style.width = u.pct + '%';
    if (t) t.textContent = u.preparando ? 'Preparando foto…' : 'Subiendo ' + u.pct + '%';
  }
  function subir(u) {
    activas_++; u.estado = 'subiendo'; u.preparando = true; u.pct = 2; pintar();
    achicar(u.archivo).then(function (f) {
      u.preparando = false;
      if (f.size > (pedido_.max_archivo_mb || 25) * 1048576) throw { msg: 'Pesa más de ' + pedido_.max_archivo_mb + ' MB.', final: true };
      u.nombre = f.name || u.nombre;
      return enviarArchivo(u, f);
    }).then(function (r) {
      u.estado = 'listo';
      if (r && r.pedido) pedido_ = r.pedido;
      if (r && r.aviso) toast(r.aviso);
      cola_ = cola_.filter(function (x) { return x !== u; });
    }).catch(function (e) {
      u.intentos++;
      if (e && e.red && u.intentos < 4) { u.estado = 'esperando'; setTimeout(siguiente, 1500 * u.intentos); }
      else { u.estado = 'error'; u.error = (e && e.msg) || 'No se pudo subir.'; u.reintentable = !(e && e.final); }
    }).then(function () { activas_--; pintar(); siguiente(); });
  }
  function enviarArchivo(u, f) {
    return new Promise(function (ok, mal) {
      var x = new XMLHttpRequest();
      x.open('POST', URL_SUBIR);
      x.setRequestHeader('Content-Type', f.type || 'application/octet-stream');
      x.setRequestHeader('X-Respaldo-Token', TOKEN);
      x.setRequestHeader('X-Respaldo-Item', u.item_id);
      x.setRequestHeader('X-Respaldo-Nombre', encodeURIComponent(u.nombre));
      x.setRequestHeader('X-Respaldo-Clave', u.clave);
      x.upload.onprogress = function (ev) { if (ev.lengthComputable) { u.pct = Math.max(3, Math.min(99, Math.round(ev.loaded / ev.total * 100))); actualizarBarra(u); } };
      x.onload = function () {
        var r = null; try { r = JSON.parse(x.responseText); } catch (e) { /* */ }
        if (x.status === 200 && r && r.ok) return ok(r.data);
        if (x.status >= 500 || x.status === 0) return mal({ red: true, msg: 'Problema de conexión.' });
        mal({ msg: (r && r.message) || 'No se pudo subir.', final: x.status === 400 || x.status === 413 });
      };
      x.onerror = function () { mal({ red: true, msg: 'Sin conexión. Reintenta cuando tengas señal.' }); };
      x.ontimeout = x.onerror;
      x.timeout = 5 * 60 * 1000;
      x.send(f);
    });
  }

  // ---- acciones ----------------------------------------------------------------------
  function marcar(datos, msjError) {
    return api('respaldoPublicoMarcar', datos).then(function (d) { pedido_ = d; pintar(); })
      .catch(function (e) { toast(e.message || msjError); pintar(); });
  }
  function enviar() {
    var nombre = (document.getElementById('rd-nombre') || {}).value || '';
    var contacto = (document.getElementById('rd-contacto') || {}).value || '';
    var comentario = (document.getElementById('rd-comentario') || {}).value || '';
    var err = document.getElementById('rd-error-envio');
    if (!nombre.trim()) { err.textContent = 'Escribe tu nombre para saber quién envía.'; err.hidden = false; document.getElementById('rd-nombre').focus(); return; }
    guardado('nombre', nombre.trim()); guardado('contacto', contacto.trim());
    enviando_ = true; pintar();
    api('respaldoPublicoEnviar', { remitente_nombre: nombre, remitente_contacto: contacto, comentario: comentario }).then(function (d) {
      pedido_ = d; enviando_ = false; enviado_ = true; pintar(); window.scrollTo(0, 0);
    }).catch(function (e) {
      enviando_ = false; pintar();
      var el = document.getElementById('rd-error-envio'); if (el) { el.textContent = e.message; el.hidden = false; }
    });
  }

  app.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.type === 'file' && t.dataset.item) { agregarArchivos(t.dataset.item, t.files); t.value = ''; return; }
    if (t.dataset.accion === 'no-tuve') marcar({ item_id: t.dataset.item, sin_movimiento: t.checked }, 'No se pudo guardar.');
  });
  app.addEventListener('focusout', function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.nota) {
      var item = pedido_.items.filter(function (i) { return i.item_id === t.dataset.nota; })[0];
      if (item && item.nota_cliente !== t.value) api('respaldoPublicoMarcar', { item_id: t.dataset.nota, nota: t.value }).then(function (d) { pedido_ = d; }).catch(function (e) { toast(e.message); });
    }
  });
  app.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-accion]');
    if (!b || b.tagName === 'INPUT') return;
    var a = b.dataset.accion;
    if (a === 'enviar') enviar();
    else if (a === 'responder') marcar({ item_id: b.dataset.item, respuesta: b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.valor });
    else if (a === 'quitar') { b.disabled = true; api('respaldoPublicoQuitar', { archivo_id: b.dataset.archivo }).then(function (d) { pedido_ = d; pintar(); }).catch(function (e) { toast(e.message); pintar(); }); }
    else if (a === 'nota') { notaAbierta_[b.dataset.item] = true; pintar(); var n = document.getElementById('nota-' + b.dataset.item); if (n) n.focus(); }
    else if (a === 'reintentar') { cola_.forEach(function (u) { if (u.id === b.dataset.local) { u.estado = 'esperando'; u.intentos = 0; } }); siguiente(); pintar(); }
    else if (a === 'descartar') { cola_ = cola_.filter(function (u) { return u.id !== b.dataset.local; }); pintar(); }
    else if (a === 'volver') { enviado_ = false; pintar(); }
  });
  // Arrastrar y soltar (computador): sobre la tarjeta del documento.
  ['dragenter', 'dragover'].forEach(function (tipo) {
    app.addEventListener(tipo, function (ev) {
      var card = ev.target.closest && ev.target.closest('[data-soltar]');
      if (!card || !card.dataset.soltar || !ev.dataTransfer || Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') === -1) return;
      ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; card.classList.add('es-arrastre');
    });
  });
  app.addEventListener('dragleave', function (ev) {
    var card = ev.target.closest && ev.target.closest('[data-soltar]');
    if (card && !card.contains(ev.relatedTarget)) card.classList.remove('es-arrastre');
  });
  app.addEventListener('drop', function (ev) {
    var card = ev.target.closest && ev.target.closest('[data-soltar]');
    if (!card || !card.dataset.soltar) return;
    ev.preventDefault(); card.classList.remove('es-arrastre');
    agregarArchivos(card.dataset.soltar, ev.dataTransfer.files);
  });
  // Soltar fuera de una tarjeta no debe abrir el archivo en la pestaña (se perdería la página).
  window.addEventListener('dragover', function (ev) { ev.preventDefault(); });
  window.addEventListener('drop', function (ev) { if (!(ev.target.closest && ev.target.closest('[data-soltar]'))) ev.preventDefault(); });
  window.addEventListener('beforeunload', function (ev) {
    if (cola_.some(function (u) { return u.estado === 'subiendo' || u.estado === 'esperando'; })) { ev.preventDefault(); ev.returnValue = ''; }
  });

  cargar();
})();
