/**
 * respaldo-publico.js — página del cliente de Respaldo documental (documentos.html#t=<token>).
 *
 * Sin cuenta ni clave: el token del enlace es lo único que identifica el pedido
 * (ver backend/logica/respaldoDocumental.js). Celular primero:
 *  - Cada archivo SUBE APENAS SE ELIGE (cola de 2 a la vez, con barra de avance y
 *    reintento automático). Si se corta la señal o se cierra la pestaña, lo ya
 *    subido queda; la misma `clave` por archivo hace que un reintento no duplique.
 *  - iPhone (v18): Safari deja ILEGIBLE el archivo elegido cuando el <input> se
 *    limpia o se saca de la página (y la página se redibuja en cada cambio). Por
 *    eso cada archivo se COPIA A MEMORIA apenas se elige, antes de tocar nada; si no,
 *    la subida fallaba como «sin conexión» solo en iPhone. Además, al volver a la
 *    página (después de la cámara o de otra app) o al recuperar señal, lo que quedó
 *    a medias se reintenta solo.
 *  - Las fotos se ACHICAN en el teléfono antes de subir (lado mayor 2000 px, JPEG
 *    0,82): una foto de 5 MB queda en ~400 KB. Las HEIC del iPhone salen como JPG.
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
  var LADO_MAX = 2000, CALIDAD = 0.82, ACHICAR_DESDE = 1.2 * 1024 * 1024, REINTENTOS_RED = 6;
  var ACEPTA = 'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.xml,.csv,.txt';
  var app = document.getElementById('rd-app');

  var pedido_ = null;           // la vista que manda el servidor
  var cola_ = [];               // subidas locales { id, item_id, nombre, estado, pct, error, blob, clave, intentos }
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
  function pesos(n) { var s = String(n == null ? '' : n).replace(/\D/g, ''); return s ? '$' + Number(s).toLocaleString('es-CL') : ''; }
  function fechaLarga(f) {
    if (!f) return '';
    var M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var p = String(f).slice(0, 10).split('-');
    return Number(p[2]) + ' de ' + M[Number(p[1]) - 1];
  }
  function diasHasta(f) {
    if (!f) return null;
    var hoy = new Date(); hoy.setHours(12, 0, 0, 0);
    return Math.round((new Date(String(f).slice(0, 10) + 'T12:00:00') - hoy) / 864e5);
  }
  function guardado(k, v) { try { if (v === undefined) return localStorage.getItem('rd_' + k) || ''; localStorage.setItem('rd_' + k, v); } catch (e) { return ''; } return ''; }
  var toastT = null;
  function toast(t) {
    var el = document.getElementById('rd-toast');
    if (!el) { el = document.createElement('div'); el.id = 'rd-toast'; el.className = 'rd-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = t; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 4200);
  }
  // v19: el cliente ve el departamento que pide («el Departamento de Contabilidad»), no una persona.
  function quienPide(d) {
    d = String(d || '').trim() || 'HomePymes';
    return /^(departamento|equipo|área|area)\b/i.test(d) ? 'el ' + d : d;
  }
  var ICO = {
    camara: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    subir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>',
    doc: '<svg class="rd-archivo__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>',
    img: '<svg class="rd-archivo__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></svg>',
    x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    candado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    edificio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20.5h16M6 20.5V5.5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M15 9.5h2a1 1 0 0 1 1 1v10M9 8h2M9 11.5h2M9 15h2"/></svg>',
    reloj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17h.01"/></svg>',
    escudo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/></svg>',
    flecha: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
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
      .catch(function (e) {
        pantallaEstado('No pudimos abrir tu pedido', e.message, 'neutro',
          '<button type="button" class="rd-boton" data-accion="recargar">Intentar de nuevo</button>');
      });
  }

  // ---- pintar ------------------------------------------------------------------------
  function pantallaEstado(titulo, texto, tono, extra) {
    app.innerHTML = '<section class="rd-estado"><div class="rd-estado__ico rd-estado__ico--' + (tono || 'neutro') + '">' + (tono === 'ok' ? ICO.ok : ICO.candado) + '</div>' +
      '<h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p>' + (extra || '') + '</section>';
    pintarBarraFija(false);
  }
  function localesDe(itemId) { return cola_.filter(function (u) { return u.item_id === itemId; }); }
  function itemListo(i) { return i.estado !== 'PENDIENTE' && i.estado !== 'OBSERVADO'; }
  function subiendo() { return cola_.some(function (u) { return u.estado === 'subiendo' || u.estado === 'esperando' || u.estado === 'leyendo'; }); }

  function anillo(listos, total) {
    var r = 26, c = 2 * Math.PI * r, pct = total ? listos / total : 0;
    return '<div class="rd-anillo" role="img" aria-label="' + listos + ' de ' + total + ' documentos listos">' +
      '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="' + r + '" class="rd-anillo__fondo"/>' +
      '<circle cx="32" cy="32" r="' + r + '" class="rd-anillo__valor" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - pct)).toFixed(1) + '"/></svg>' +
      '<span><b>' + listos + '</b>/' + total + '</span></div>';
  }

  function pintar() {
    var p = pedido_;
    if (!p) return;
    if (enviado_) return pintarEnviado();
    // Conserva el foco y lo escrito (pintar reemplaza el HTML).
    var act = document.activeElement, idFoco = act && act.id, selIni = act && act.selectionStart;
    var vals = {};
    Array.prototype.forEach.call(app.querySelectorAll('textarea[id], input[type=text][id], input[inputmode][id]'), function (el) { vals[el.id] = el.value; });

    var cerrado = !p.abierto;
    var dias = diasHasta(p.fecha_limite);
    var plazo = p.fecha_limite ? '<span class="rd-plazo' + (dias != null && dias <= 2 ? ' rd-plazo--urgente' : '') + '">' + ICO.reloj +
      (dias == null ? '' : dias < 0 ? 'El plazo era el ' + esc(fechaLarga(p.fecha_limite)) : dias === 0 ? 'El plazo es hoy' : dias === 1 ? 'El plazo es mañana' : 'Plazo: ' + esc(fechaLarga(p.fecha_limite))) + '</span>' : '';
    var portada = '<section class="rd-portada" aria-labelledby="rd-empresa">' +
      
      '<span class="rd-portada__etiqueta">Pedido de documentos · ' + esc(p.periodo_txt) + '</span>' +
      '<div class="rd-portada__fila"><div class="rd-portada__txt"><h1 id="rd-empresa">' + esc(p.empresa) + '</h1>' +
      '<p class="rd-portada__dato">' + (p.rut ? 'RUT ' + esc(p.rut) : 'Folio ' + esc(p.folio)) + '</p></div>' + anillo(p.listos, p.total) + '</div>' +
      '<div class="rd-portada__chips"><span class="rd-quien">' + ICO.edificio + 'Te lo pide ' + esc(quienPide(p.departamento)) + '</span>' + plazo + '</div>' +
      (p.mensaje ? '<p class="rd-portada__mensaje">' + esc(p.mensaje) + '</p>' : '') +
      '</section>';
    var pasos = cerrado ? '' : '<ol class="rd-pasos" aria-label="Cómo funciona">' +
      '<li><span>1</span><b>Sube</b> fotos o archivos de cada documento</li>' +
      '<li><span>2</span><b>Marca</b> lo que este mes no tuviste</li>' +
      '<li><span>3</span><b>Envía</b> y te avisamos si falta algo</li></ol>' +
      '<p class="rd-seguro">' + ICO.escudo + '<span>No necesitas clave. Cada archivo se guarda apenas lo eliges: si se corta la señal, vuelve a este mismo enlace. Si esta no es tu empresa, no subas nada y avísanos.</span></p>';

    var avisoCerrado = cerrado ? '<p class="rd-aviso rd-aviso--alerta">' + (p.estado === 'CERRADO' ? 'Este pedido ya está cerrado: HomePymes recibió todo. ¡Gracias!' :
      'Este enlace venció. Si te falta enviar algo, pídele a HomePymes que lo reabra.') + '</p>' : '';

    var items = p.items.map(function (i) { return tarjetaItem(i, cerrado, vals); }).join('');

    var faltan = p.faltan_obligatorios || [];
    var sube = subiendo();
    var envio = cerrado ? '' : '<section class="rd-tarjeta rd-final" id="rd-final" aria-labelledby="rd-envio-t">' +
      '<h2 id="rd-envio-t">Para terminar</h2>' +
      '<div class="rd-campo"><label for="rd-comentario">Comentarios para HomePymes <span class="rd-opcional">(opcional)</span></label>' +
      '<textarea id="rd-comentario" class="rd-entrada" rows="3" maxlength="2000" placeholder="Ej.: la factura de Copec incluye dos meses; el arriendo subió en noviembre.">' + esc(vals['rd-comentario'] != null ? vals['rd-comentario'] : p.comentario) + '</textarea></div>' +
      '<div class="rd-campo"><label for="rd-nombre">¿Quién envía?</label>' +
      '<input id="rd-nombre" type="text" class="rd-entrada" maxlength="100" autocomplete="name" placeholder="Nombre y apellido" value="' + esc(vals['rd-nombre'] != null ? vals['rd-nombre'] : (p.remitente_nombre || guardado('nombre'))) + '"></div>' +
      '<div class="rd-campo"><label for="rd-contacto">Correo <span class="rd-opcional">(opcional)</span></label>' +
      '<input id="rd-contacto" type="text" class="rd-entrada" maxlength="120" inputmode="email" autocomplete="email" placeholder="Para avisarte si algo hay que corregir" value="' + esc(vals['rd-contacto'] != null ? vals['rd-contacto'] : guardado('contacto')) + '">' +
      '<small>Lo recordamos en este dispositivo para la próxima vez.</small></div>' +
      (faltan.length ? '<p class="rd-aviso rd-aviso--alerta">' + ICO.alerta + '<span>Falta: ' + esc(faltan.join(', ')) + '. Puedes enviar ahora y completar después con este mismo enlace.</span></p>' : '') +
      '<p class="rd-aviso rd-aviso--error" id="rd-error-envio" hidden></p>' +
      '<button type="button" class="rd-boton rd-boton--marca" data-accion="enviar"' + (sube || enviando_ ? ' disabled' : '') + '>' +
      (enviando_ ? 'Enviando…' : sube ? 'Esperando que terminen de subir…' : (p.enviado_en ? 'Enviar de nuevo a HomePymes' : 'Enviar a HomePymes')) + (sube || enviando_ ? '' : ICO.flecha) + '</button>' +
      (p.enviado_en ? '<p class="rd-aviso rd-aviso--ok">' + ICO.ok + '<span>Ya enviaste este pedido. Si agregas algo, vuelve a enviarlo para avisarnos.</span></p>' : '') +
      '</section>';

    app.innerHTML = '<div class="rd-cuerpo"><div class="rd-lateral">' + portada + avisoCerrado + pasos + '</div>' +
      '<div class="rd-principal"><div class="rd-items">' + items + '</div>' + envio + '</div></div>';
    pintarBarraFija(!cerrado);

    if (idFoco) {
      var el = document.getElementById(idFoco);
      if (el) { el.focus({ preventScroll: true }); try { if (selIni != null && el.setSelectionRange) el.setSelectionRange(selIni, selIni); } catch (e) { /* */ } }
    }
  }

  // Barra fija abajo en el celular: avance y atajo a «Enviar».
  function pintarBarraFija(ver) {
    var b = document.getElementById('rd-barra-fija');
    if (!ver || !pedido_) { if (b) b.hidden = true; document.body.classList.remove('con-barra'); return; }
    if (!b) { b = document.createElement('div'); b.id = 'rd-barra-fija'; b.className = 'rd-barra-fija'; document.body.appendChild(b); }
    var p = pedido_, sube = subiendo();
    b.hidden = false; document.body.classList.add('con-barra');
    b.innerHTML = '<div class="rd-barra-fija__txt"><b>' + p.listos + ' de ' + p.total + ' listos</b><span>' + (sube ? 'Subiendo archivos…' : p.enviado_en ? 'Ya enviado' : 'Cuando termines, envía') + '</span></div>' +
      '<button type="button" class="rd-boton rd-boton--marca rd-boton--sm" data-accion="ir-final">' + (p.enviado_en ? 'Revisar envío' : 'Enviar') + ICO.flecha + '</button>';
  }

  function preguntaHtml(i, cerrado, vals) {
    if (!i.pregunta || i.sin_movimiento) return '';
    var rt = i.respuesta_tipo || 'SINO';
    if (rt === 'SINO') {
      return '<div class="rd-pregunta"><span class="rd-pregunta__txt" id="pq-' + i.item_id + '">' + esc(i.pregunta) + '</span>' +
        '<div class="rd-pregunta__ops" role="group" aria-labelledby="pq-' + i.item_id + '">' +
        ['SI', 'NO'].map(function (v) {
          return '<button type="button" class="rd-op" data-accion="responder" data-item="' + i.item_id + '" data-valor="' + v + '" aria-pressed="' + (i.respuesta === v) + '"' + (cerrado ? ' disabled' : '') + '>' + (v === 'SI' ? 'Sí' : 'No') + '</button>';
        }).join('') + '</div></div>';
    }
    var id = 'resp-' + i.item_id, valor = vals[id] != null ? vals[id] : (rt === 'MONTO' ? pesos(i.respuesta) : i.respuesta);
    return '<div class="rd-pregunta rd-pregunta--campo"><label class="rd-pregunta__txt" for="' + id + '">' + esc(i.pregunta) + '</label>' +
      '<div class="rd-pregunta__fila"><input id="' + id + '" class="rd-entrada" data-respuesta="' + i.item_id + '" data-tipo="' + rt + '"' +
      (rt === 'MONTO' ? ' inputmode="numeric" autocomplete="off" placeholder="$0" maxlength="20"' : ' type="text" maxlength="200" placeholder="Escribe aquí"') +
      ' value="' + esc(valor) + '"' + (cerrado ? ' disabled' : '') + '>' +
      (i.respuesta ? '<span class="rd-pregunta__ok">' + ICO.ok + 'Guardado</span>' : '') + '</div>' +
      (rt === 'MONTO' && !cerrado ? '<small>Si no tienes el comprobante, con el monto basta.</small>' : '') + '</div>';
  }

  function tarjetaItem(i, cerrado, vals) {
    var locales = localesDe(i.item_id).filter(function (u) { return u.estado !== 'listo'; });
    var listo = itemListo(i);
    var est = i.estado === 'OBSERVADO' ? 'obs' : listo ? 'ok' : 'pend';
    var chip = i.estado === 'OBSERVADO' ? '<span class="rd-chip rd-chip--obs">Por corregir</span>' :
      listo ? '<span class="rd-chip rd-chip--ok">' + ICO.ok + (i.estado === 'SIN_MOVIMIENTO' ? 'No tuve' : i.estado === 'APROBADO' ? 'Revisado' : i.estado === 'RESPONDIDO' ? 'Respondido' : 'Listo') + '</span>' :
        i.obligatorio ? '<span class="rd-chip rd-chip--obl">Obligatorio</span>' : '<span class="rd-chip rd-chip--opc">Opcional</span>';
    var obsArchivos = i.archivos.filter(function (a) { return a.revision === 'OBSERVADO'; });
    var obs = i.observacion ? '<p class="rd-obs"><b>HomePymes te pide</b>' + esc(i.observacion) + '</p>' : '';
    var archivos = i.archivos.map(function (a) {
      var esImg = /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(a.nombre);
      var e = a.revision === 'APROBADO' ? '<span class="rd-archivo__estado es-ok">Revisado por HomePymes</span>' :
        a.revision === 'OBSERVADO' ? '<span class="rd-archivo__estado es-obs">Por corregir: ' + esc(a.observacion) + '</span>' :
          '<span class="rd-archivo__estado es-ok">Guardado · ' + kb(a.bytes) + '</span>';
      return '<li class="rd-archivo">' + (esImg ? ICO.img : ICO.doc) + '<div class="rd-archivo__info"><span class="rd-archivo__nombre">' + esc(a.nombre) + '</span>' + e + '</div>' +
        (a.puede_quitar ? '<button type="button" class="rd-icono-btn" data-accion="quitar" data-archivo="' + esc(a.archivo_id) + '" aria-label="Quitar ' + esc(a.nombre) + '">' + ICO.x + '</button>' : '') + '</li>';
    }).join('') + locales.map(function (u) {
      var e = u.estado === 'error' ? '<span class="rd-archivo__estado es-error">' + esc(u.error) + '</span>' :
        u.estado === 'leyendo' ? '<span class="rd-archivo__estado">Leyendo del teléfono…</span>' :
          u.estado === 'esperando' ? '<span class="rd-archivo__estado">' + (u.intentos ? 'Reintentando… (se cortó la conexión)' : 'En espera…') + '</span>' :
            '<div class="rd-mini-barra" aria-hidden="true"><span data-barra="' + u.id + '" style="width:' + u.pct + '%"></span></div><span class="rd-archivo__estado" data-txt="' + u.id + '">' + (u.preparando ? 'Preparando foto…' : 'Subiendo ' + u.pct + '%') + '</span>';
      return '<li class="rd-archivo rd-archivo--local">' + ICO.doc + '<div class="rd-archivo__info"><span class="rd-archivo__nombre">' + esc(u.nombre) + '</span>' + e + '</div>' +
        (u.estado === 'error' ? (u.reintentable ? '<button type="button" class="rd-reintentar" data-accion="reintentar" data-local="' + u.id + '">Reintentar</button>' : '') +
          '<button type="button" class="rd-icono-btn" data-accion="descartar" data-local="' + u.id + '" aria-label="Descartar">' + ICO.x + '</button>' : '') + '</li>';
    }).join('');
    var hayArchivos = i.archivos.length || locales.length;
    var puedeSubir = !cerrado && !i.sin_movimiento;
    var acciones = puedeSubir ? '<div class="rd-acciones">' +
      '<label class="rd-boton rd-boton--lleno">' + ICO.camara + 'Tomar foto<input type="file" accept="image/*" capture="environment" class="rd-solo-lector" data-item="' + i.item_id + '"></label>' +
      '<label class="rd-boton">' + ICO.subir + 'Subir archivos<input type="file" multiple accept="' + ACEPTA + '" class="rd-solo-lector" data-item="' + i.item_id + '"></label>' +
      '</div><p class="rd-arrastra">o arrastra los archivos aquí</p>' : '';
    var nombreMin = i.nombre.charAt(0).toLowerCase() + i.nombre.slice(1);
    var noTuve = !hayArchivos && !i.es_otros && !cerrado && !(i.respuesta_tipo !== 'SINO' && i.respuesta) ? '<label class="rd-check"><input type="checkbox" data-accion="no-tuve" data-item="' + i.item_id + '"' + (i.sin_movimiento ? ' checked' : '') + '>Este período no tuve ' + esc(nombreMin) + '</label>' : '';
    var notaVisible = notaAbierta_[i.item_id] || i.nota_cliente;
    var nota = cerrado ? (i.nota_cliente ? '<p class="rd-item__ayuda">Tu nota: ' + esc(i.nota_cliente) + '</p>' : '') :
      notaVisible ? '<div class="rd-campo"><label for="nota-' + i.item_id + '">Nota sobre ' + esc(nombreMin) + '</label>' +
        '<textarea id="nota-' + i.item_id + '" class="rd-entrada" rows="2" maxlength="500" data-nota="' + i.item_id + '">' + esc(vals['nota-' + i.item_id] != null ? vals['nota-' + i.item_id] : i.nota_cliente) + '</textarea></div>' :
        '<button type="button" class="rd-nota-btn" data-accion="nota" data-item="' + i.item_id + '">+ Agregar una nota</button>';
    return '<article class="rd-tarjeta rd-item rd-item--' + est + (i.es_otros ? ' rd-item--ancho' : '') + '" data-soltar="' + (puedeSubir ? i.item_id : '') + '" aria-labelledby="it-' + i.item_id + '">' +
      '<div class="rd-item__cab"><div><h2 id="it-' + i.item_id + '">' + esc(i.nombre) + '</h2>' + (i.ayuda ? '<p class="rd-item__ayuda">' + esc(i.ayuda) + '</p>' : '') + '</div>' + chip + '</div>' +
      obs + (obsArchivos.length && !i.observacion ? '<p class="rd-obs"><b>HomePymes te pide</b>Corrige el archivo marcado y vuelve a subirlo.</p>' : '') +
      (hayArchivos ? '<ul class="rd-archivos">' + archivos + '</ul>' : '') + acciones + preguntaHtml(i, cerrado, vals) + noTuve + nota + '</article>';
  }

  function pintarEnviado() {
    var p = pedido_;
    var filas = p.items.map(function (i) {
      var e = i.archivos.length ? i.archivos.length + (i.archivos.length === 1 ? ' archivo' : ' archivos') : i.sin_movimiento ? 'No tuve' :
        i.estado === 'RESPONDIDO' ? (i.respuesta_tipo === 'MONTO' ? pesos(i.respuesta) : 'Respondido') : 'Pendiente';
      return '<div class="rd-resumen__fila"><span>' + esc(i.nombre) + '</span><b' + (e === 'Pendiente' ? ' class="es-pend"' : '') + '>' + esc(e) + '</b></div>';
    }).join('');
    var quien = quienPide(p.departamento);
    pantallaEstado('¡Recibido, gracias!', quien.charAt(0).toUpperCase() + quien.slice(1) + ' ya tiene tus documentos de ' + p.periodo_txt.toLowerCase() +
      '. Si algo hay que corregir, te avisaremos y lo verás en este mismo enlace.', 'ok',
      '<div class="rd-tarjeta rd-resumen"><div class="rd-resumen__cab"><span>Comprobante</span><b>' + esc(p.folio) + '</b></div><p class="rd-resumen__emp">' + esc(p.empresa) + ' · ' + esc(p.periodo_txt) + '</p>' + filas + '</div>' +
      (p.abierto ? '<button type="button" class="rd-boton" data-accion="volver">Agregar algo que me faltó</button>' : ''));
  }

  // ---- archivos: copiar a memoria (iPhone) y achicar fotos ---------------------------
  function tipoPorNombre(n) {
    var e = (String(n).match(/\.([a-z0-9]+)$/i) || [])[1];
    return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp', pdf: 'application/pdf' }[String(e).toLowerCase()] || '';
  }
  /** Copia los bytes YA: en Safari el archivo deja de leerse cuando el <input> cambia. */
  function copiar(f) {
    var leer = f.arrayBuffer ? f.arrayBuffer() : new Promise(function (ok, mal) {
      var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { mal(r.error); }; r.readAsArrayBuffer(f);
    });
    return leer.then(function (buf) {
      return { blob: new Blob([buf], { type: f.type || tipoPorNombre(f.name) }), nombre: f.name || 'foto.jpg' };
    }, function () { return { error: true, nombre: f.name || 'archivo' }; });
  }
  function decodificar(blob) {
    var conBitmap = window.createImageBitmap ? createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(blob); }) : Promise.reject();
    // Si createImageBitmap no puede (p. ej. HEIC en algunos Safari), una <img> sí suele poder.
    return conBitmap.catch(function () {
      return new Promise(function (ok, mal) {
        var url = URL.createObjectURL(blob), img = new Image();
        img.onload = function () { ok({ img: img, width: img.naturalWidth, height: img.naturalHeight, liberar: function () { URL.revokeObjectURL(url); } }); };
        img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('no se pudo leer la imagen')); };
        img.src = url;
      });
    });
  }
  function achicar(blob, nombre) {
    var heic = /heic|heif/i.test(blob.type) || /\.(heic|heif)$/i.test(nombre);
    var esImagen = /^image\/(jpeg|png|webp|heic|heif)$/i.test(blob.type) || heic;
    if (!esImagen || (!heic && blob.size < ACHICAR_DESDE)) return Promise.resolve({ blob: blob, nombre: nombre });
    return decodificar(blob).then(function (bmp) {
      var f = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
      var w = Math.max(1, Math.round(bmp.width * f)), h = Math.max(1, Math.round(bmp.height * f));
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp.img || bmp, 0, 0, w, h);
      if (bmp.close) bmp.close(); if (bmp.liberar) bmp.liberar();
      return new Promise(function (ok) { c.toBlob(function (b) { c.width = c.height = 0; ok(b); }, 'image/jpeg', CALIDAD); });
    }).then(function (nuevo) {
      if (!nuevo || (!heic && nuevo.size >= blob.size)) return { blob: blob, nombre: nombre };
      return { blob: nuevo, nombre: nombre.replace(/\.[^.]+$/, '') + '.jpg' };
    }).catch(function () { return { blob: blob, nombre: nombre }; }); // si no se puede leer, va tal cual
  }

  // ---- cola de subida ----------------------------------------------------------------
  function agregarArchivos(itemId, lista, limpiar) {
    var archivos = Array.prototype.slice.call(lista || []);
    if (!archivos.length) { if (limpiar) limpiar(); return; }
    var max = (pedido_.max_archivo_mb || 25) * 1048576;
    var nuevos = archivos.map(function (f) {
      var u = { id: uid(), item_id: itemId, nombre: f.name || 'foto.jpg', blob: null, clave: 'w' + uid(), pct: 0, estado: 'leyendo', intentos: 0, preparando: false };
      if (f.size > max * 3) { u.estado = 'error'; u.error = 'Pesa más de ' + pedido_.max_archivo_mb + ' MB.'; }
      return { u: u, f: f };
    });
    // Primero se copian TODOS los bytes; recién después se limpia el <input> y se redibuja.
    Promise.all(nuevos.map(function (x) { return x.u.estado === 'error' ? null : copiar(x.f); })).then(function (copias) {
      if (limpiar) limpiar();
      nuevos.forEach(function (x, i) {
        var c = copias[i];
        if (c && c.error) { x.u.estado = 'error'; x.u.reintentable = false; x.u.error = 'No pudimos leer este archivo desde tu teléfono. Si está en iCloud, ábrelo primero en Fotos y vuelve a elegirlo.'; }
        else if (c) { x.u.blob = c.blob; x.u.estado = 'esperando'; }
        cola_.push(x.u);
      });
      pintar(); siguiente();
    });
  }
  function siguiente() {
    while (activas_ < 2) {
      var u = cola_.filter(function (x) { return x.estado === 'esperando' && !x.pausa; })[0];
      if (!u) break;
      subir(u);
    }
    if (!subiendo()) pintar();
  }
  function actualizarBarra(u) {
    var b = app.querySelector('[data-barra="' + u.id + '"]'), t = app.querySelector('[data-txt="' + u.id + '"]');
    if (b) b.style.width = u.pct + '%';
    if (t) t.textContent = u.preparando ? 'Preparando foto…' : 'Subiendo ' + u.pct + '%';
  }
  function subir(u) {
    activas_++; u.estado = 'subiendo'; u.preparando = true; u.pct = 2; pintar();
    var listo = u.listoParaSubir ? Promise.resolve(u.listoParaSubir) : achicar(u.blob, u.nombre);
    listo.then(function (x) {
      u.preparando = false; u.listoParaSubir = x;
      if (x.blob.size > (pedido_.max_archivo_mb || 25) * 1048576) throw { msg: 'Pesa más de ' + pedido_.max_archivo_mb + ' MB.', final: true };
      u.nombre = x.nombre || u.nombre;
      return enviarArchivo(u, x.blob);
    }).then(function (r) {
      u.estado = 'listo'; u.blob = null; u.listoParaSubir = null;
      if (r && r.pedido) pedido_ = r.pedido;
      if (r && r.aviso) toast(r.aviso);
      cola_ = cola_.filter(function (x) { return x !== u; });
    }).catch(function (e) {
      u.intentos++;
      if (e && e.red && u.intentos < REINTENTOS_RED) {
        u.estado = 'esperando'; u.pausa = true;
        setTimeout(function () { u.pausa = false; siguiente(); }, Math.min(15000, 1500 * u.intentos));
      } else {
        u.estado = 'error'; u.reintentable = !(e && e.final); u.red = !!(e && e.red);
        u.error = (e && e.msg) || 'No se pudo subir.';
      }
    }).then(function () { activas_--; pintar(); siguiente(); });
  }
  function enviarArchivo(u, blob) {
    return new Promise(function (ok, mal) {
      var x = new XMLHttpRequest();
      x.open('POST', URL_SUBIR);
      x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
      x.setRequestHeader('X-Respaldo-Token', TOKEN);
      x.setRequestHeader('X-Respaldo-Item', u.item_id);
      x.setRequestHeader('X-Respaldo-Nombre', encodeURIComponent(u.nombre));
      x.setRequestHeader('X-Respaldo-Clave', u.clave);
      x.upload.onprogress = function (ev) { if (ev.lengthComputable) { u.pct = Math.max(3, Math.min(99, Math.round(ev.loaded / ev.total * 100))); actualizarBarra(u); } };
      x.onload = function () {
        var r = null; try { r = JSON.parse(x.responseText); } catch (e) { /* */ }
        if (x.status === 200 && r && r.ok) return ok(r.data);
        if (x.status >= 500 || x.status === 0) return mal({ red: true, msg: 'Se cortó la conexión. Toca «Reintentar» cuando tengas señal.' });
        mal({ msg: (r && r.message) || 'No se pudo subir.', final: x.status === 400 || x.status === 413 });
      };
      x.onerror = function () { mal({ red: true, msg: 'Se cortó la conexión. Toca «Reintentar» cuando tengas señal.' }); };
      x.ontimeout = x.onerror;
      x.timeout = 5 * 60 * 1000;
      x.send(blob);
    });
  }
  /** Al volver a la página o recuperar señal: lo que falló por la red se reintenta solo. */
  function reanudar() {
    var hubo = false;
    cola_.forEach(function (u) { if (u.estado === 'error' && u.red && u.blob) { u.estado = 'esperando'; u.intentos = 0; u.pausa = false; hubo = true; } });
    if (hubo) { pintar(); siguiente(); }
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
  function guardarRespuesta(t) {
    var item = pedido_.items.filter(function (i) { return i.item_id === t.dataset.respuesta; })[0];
    if (!item) return;
    var valor = t.dataset.tipo === 'MONTO' ? t.value.replace(/\D/g, '') : t.value.trim();
    if (String(item.respuesta || '') === String(valor ? (t.dataset.tipo === 'MONTO' ? String(Number(valor)) : valor) : '')) return;
    marcar({ item_id: item.item_id, respuesta: valor }, 'No se pudo guardar.');
  }

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!app.contains(t)) return;
    if (t.type === 'file' && t.dataset.item) { agregarArchivos(t.dataset.item, t.files, function () { t.value = ''; }); return; }
    if (t.dataset.accion === 'no-tuve') marcar({ item_id: t.dataset.item, sin_movimiento: t.checked }, 'No se pudo guardar.');
  });
  app.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.tipo === 'MONTO') {
      var fin = t.value.length - (t.selectionStart || 0);
      t.value = pesos(t.value);
      try { var pos = Math.max(0, t.value.length - fin); t.setSelectionRange(pos, pos); } catch (e) { /* */ }
    }
  });
  app.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.respuesta) { ev.preventDefault(); ev.target.blur(); }
  });
  app.addEventListener('focusout', function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.respuesta) return guardarRespuesta(t);
    if (t.dataset && t.dataset.nota) {
      var item = pedido_.items.filter(function (i) { return i.item_id === t.dataset.nota; })[0];
      if (item && item.nota_cliente !== t.value) api('respaldoPublicoMarcar', { item_id: t.dataset.nota, nota: t.value }).then(function (d) { pedido_ = d; }).catch(function (e) { toast(e.message); });
    }
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-accion]');
    if (!b || b.tagName === 'INPUT') return;
    var a = b.dataset.accion;
    if (a === 'enviar') enviar();
    else if (a === 'ir-final') { var f = document.getElementById('rd-final'); if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
    else if (a === 'recargar') location.reload();
    else if (a === 'responder') marcar({ item_id: b.dataset.item, respuesta: b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.valor });
    else if (a === 'quitar') { b.disabled = true; api('respaldoPublicoQuitar', { archivo_id: b.dataset.archivo }).then(function (d) { pedido_ = d; pintar(); }).catch(function (e) { toast(e.message); pintar(); }); }
    else if (a === 'nota') { notaAbierta_[b.dataset.item] = true; pintar(); var n = document.getElementById('nota-' + b.dataset.item); if (n) n.focus(); }
    else if (a === 'reintentar') { cola_.forEach(function (u) { if (u.id === b.dataset.local) { u.estado = 'esperando'; u.intentos = 0; u.pausa = false; } }); siguiente(); pintar(); }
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
    if (subiendo()) { ev.preventDefault(); ev.returnValue = ''; }
  });
  window.addEventListener('online', reanudar);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reanudar(); });
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) reanudar(); });

  cargar();
})();
