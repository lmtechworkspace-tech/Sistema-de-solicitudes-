/**
 * podcast-publico.js — formulario del invitado del podcast Vida de Contratistas.
 *
 * Tres formas de participar: un audio de un minuto, pedir que lo llamen (nombre y
 * teléfono, para quien no se maneja con la tecnología) o el formulario completo.
 * Lo visual (video, voces, grúa y ondas) vive en podcast-vivo.js.
 *
 * Dos entradas: con `?i=<token>` es la invitación personal (la manda el equipo
 * del podcast); sin token es la postulación abierta, que solo funciona si el
 * equipo la activó. Va por pasos (Sobre ti · Tu historia · Foto y redes ·
 * Coordinar · Revisar), guarda el borrador en este equipo mientras avanza (las
 * imágenes no: se vuelven a elegir) y muestra una referencia de la portada.
 * La foto grande se achica aquí (lado mayor 2400 px) para que suba rápido.
 */
(function () {
  'use strict';

  var URL_API = (window.SIGSO_CONFIG || {}).INTAKE_URL;
  var TOKEN = (new URLSearchParams(location.search).get('i') || '').trim();
  var LLAVE_BORRADOR = 'vdc-formulario-' + (TOKEN || 'abierta');
  var VISTA_EQUIPO = new URLSearchParams(location.search).get('ver') === 'equipo'; // «Ver como el invitado»: no cuenta como apertura
  var MODO_PEDIDO = (/[?&]modo=(audio|llamada|formulario)(&|$)/.exec(location.search) || [])[1]; // desde el correo: abre directo esa opción
  var LADO_MAX = 2400;
  var PASOS = ['Sobre ti', 'Tu historia', 'Foto y redes', 'Coordinar', 'Revisar'];
  var DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var JORNADAS = ['Mañana', 'Tarde'];
  var IDEAS = ['Cómo partí en la construcción', 'Lo que aprendí liderando equipos', 'La seguridad en obra', 'Errores que no repetiría',
    'Consejos para los que recién parten', 'Cómo ha cambiado la construcción', 'Tecnología en obra', 'La familia y la vida en obra',
    'Emprender como contratista', 'La obra más difícil que me tocó'];
  var e = { paso: 0, fotoMinima: 1000, tieneFoto: false, foto: null, logo: null, rubro: '', dias: [], jornadas: [], enviando: false };

  var $ = function (id) { return document.getElementById(id); };
  var form = $('vp-form');
  var el = form.elements;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function primerNombre(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  function v(k) { return String((el[k] && el[k].value) || '').trim(); }
  function mostrarEstado(html) { $('vp-estado').innerHTML = html; }

  // --- Piezas que se arman una vez ---
  function chips(contenedor, lista, multi, alElegir) {
    contenedor.innerHTML = lista.map(function (x) {
      return '<button type="button" class="vp-chip" role="' + (multi ? 'button' : 'radio') + '" ' + (multi ? 'aria-pressed' : 'aria-checked') + '="false" data-v="' + esc(x) + '">' + esc(x) + '</button>';
    }).join('');
    contenedor.addEventListener('click', function (ev) {
      var b = ev.target.closest('.vp-chip');
      if (b) alElegir(b.getAttribute('data-v'));
    });
  }
  function marcarChips(contenedor, elegidos, multi) {
    [].forEach.call(contenedor.querySelectorAll('.vp-chip'), function (b) {
      b.setAttribute(multi ? 'aria-pressed' : 'aria-checked', String(elegidos.indexOf(b.getAttribute('data-v')) !== -1));
    });
  }
  function alternar(lista, x) { var i = lista.indexOf(x); if (i === -1) lista.push(x); else lista.splice(i, 1); }

  function pintarProgreso() {
    $('vp-progreso').innerHTML = PASOS.map(function (p, i) {
      var cl = i < e.paso ? 'hecho' : i === e.paso ? 'actual' : '';
      return '<li class="' + cl + '"><button type="button" data-ir="' + i + '"' + (i < e.paso ? '' : ' disabled') + '>' + (i + 1) + '. <span>' + p + '</span></button></li>';
    }).join('');
  }
  function irA(i, sinScroll) {
    e.paso = i;
    [].forEach.call(form.querySelectorAll('.vp-paso'), function (f) { f.hidden = Number(f.getAttribute('data-paso')) !== i; });
    $('vp-atras').hidden = i === 0;
    $('vp-siguiente').hidden = i === PASOS.length - 1;
    $('vp-enviar').hidden = i !== PASOS.length - 1;
    $('vp-error').hidden = true;
    if (i === PASOS.length - 1) pintarResumen();
    pintarProgreso();
    if (!sinScroll) $('vp-formulario').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function referidosFilas(lista) {
    var filas = (lista && lista.length ? lista : [{ nombre: '', contacto: '' }]);
    $('vp-referidos').innerHTML = filas.map(function (r) {
      return '<div class="vp-referido"><input data-ref="nombre" maxlength="120" placeholder="Nombre y cargo" value="' + esc(r.nombre) + '" /><input data-ref="contacto" maxlength="120" placeholder="Teléfono o empresa" value="' + esc(r.contacto) + '" /></div>';
    }).join('');
  }
  function leerReferidos() {
    return [].map.call($('vp-referidos').querySelectorAll('.vp-referido'), function (f) {
      return { nombre: f.querySelector('[data-ref=nombre]').value.trim(), contacto: f.querySelector('[data-ref=contacto]').value.trim() };
    }).filter(function (r) { return r.nombre || r.contacto; });
  }
  function textoReferidos() { return leerReferidos().map(function (r) { return r.nombre + (r.contacto ? ' — ' + r.contacto : ''); }).join('\n'); }
  function textoDisponibilidad() {
    var partes = [];
    if (e.dias.length) partes.push('Días: ' + e.dias.join(', '));
    if (e.jornadas.length) partes.push('Horario: ' + e.jornadas.join(' y '));
    if (v('disp_nota')) partes.push(v('disp_nota'));
    return partes.join(' · ');
  }
  // Lo guardado vuelve a sus piezas (días, horario y la nota).
  function leerDisponibilidad(txt) {
    var nota = [];
    String(txt || '').split(' · ').forEach(function (p) {
      if (/^Días: /.test(p)) e.dias = p.slice(6).split(', ').filter(function (d) { return DIAS.indexOf(d) !== -1; });
      else if (/^Horario: /.test(p)) e.jornadas = p.slice(9).split(' y ').filter(function (j) { return JORNADAS.indexOf(j) !== -1; });
      else if (p) nota.push(p);
    });
    el.disp_nota.value = nota.join(' · ');
  }
  function leerTextoReferidos(txt) {
    return String(txt || '').split('\n').filter(Boolean).map(function (l) {
      var i = l.indexOf(' — ');
      return i === -1 ? { nombre: l, contacto: '' } : { nombre: l.slice(0, i), contacto: l.slice(i + 3) };
    });
  }

  // --- Portada de referencia ---
  function pintarPortada() {
    $('vp-portada-nombre').textContent = v('nombre') || 'Tu nombre';
    $('vp-portada-cargo').textContent = [v('cargo'), v('empresa')].filter(Boolean).join(' · ') || 'Tu cargo';
  }

  // --- Borrador en este equipo ---
  var CAMPOS = ['nombre', 'cargo', 'empresa', 'comuna', 'telefono', 'correo', 'anios', 'trayectoria', 'temas', 'anecdota', 'no_tocar',
    'red_instagram', 'red_tiktok', 'red_linkedin', 'red_web', 'disp_nota', 'como_supo', 'pregunta_siguiente'];
  var tGuardar = null;
  // Al primer dato (o al grabar) se avisa que empezó: solo el hecho, sin lo que escribe.
  var inicioAvisado = false;
  function avisarInicio() {
    if (inicioAvisado || VISTA_EQUIPO) return;
    inicioAvisado = true;
    llamarApi(URL_API, 'podcastFormularioInicio', TOKEN ? { token: TOKEN } : {}).catch(function () { /* no afecta a la persona */ });
  }
  function guardarBorrador() {
    clearTimeout(tGuardar);
    tGuardar = setTimeout(function () {
      var b = { rubro: e.rubro, dias: e.dias, jornadas: e.jornadas, referidos: leerReferidos(), paso: e.paso };
      CAMPOS.forEach(function (k) { b[k] = v(k); });
      try { localStorage.setItem(LLAVE_BORRADOR, JSON.stringify(b)); $('vp-guardado').textContent = 'Borrador guardado en este equipo'; } catch (err) { /* sin storage */ }
    }, 400);
  }
  function aplicar(b) {
    CAMPOS.forEach(function (k) { if (b[k] != null && el[k]) el[k].value = b[k]; });
    if (b.rubro) e.rubro = b.rubro;
    if (b.dias) e.dias = b.dias;
    if (b.jornadas) e.jornadas = b.jornadas;
    referidosFilas(b.referidos);
  }
  function borradorLocal() { try { return JSON.parse(localStorage.getItem(LLAVE_BORRADOR) || 'null'); } catch (err) { return null; } }
  function borrarBorrador() { try { localStorage.removeItem(LLAVE_BORRADOR); } catch (err) { /* */ } }

  function pintarComun(r) {
    chips($('vp-rubros'), r.rubros || [], false, function (x) { e.rubro = x; marcarChips($('vp-rubros'), [x], false); limpiarError('rubro'); guardarBorrador(); });
    var caps = r.capitulos || [];
    if (caps.length) {
      $('vp-caps-sec').hidden = false;
      $('vp-caps').innerHTML = caps.map(function (c) {
        return '<a class="vp-cap" href="https://www.youtube.com/watch?v=' + encodeURIComponent(c.youtube_id) + '" target="_blank" rel="noopener">' +
          '<img loading="lazy" src="https://i.ytimg.com/vi/' + encodeURIComponent(c.youtube_id) + '/maxresdefault.jpg" alt="" width="1280" height="720" />' +
          '<div><strong>' + esc(c.titulo || c.invitado) + '</strong><span>Capítulo ' + esc(c.numero) + ', con ' + esc(c.invitado) + '</span></div></a>';
      }).join('');
    }
    $('vp-redes').innerHTML = (r.redes || []).map(function (x) {
      return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"><b>' + esc(x.red) + '</b>' + esc(x.usuario) + '</a>';
    }).join('');
    e.fotoMinima = r.foto_minima || 1000;
  }

  function cargar() {
    llamarApi(URL_API, 'podcastFormularioPublico', { token: TOKEN, vista_equipo: VISTA_EQUIPO }).then(function (resp) {
      if (!resp || !resp.ok) throw new Error((resp && resp.message) || 'error');
      var r = resp.data || {};
      pintarComun(r);
      var inv = r.invitacion;
      if (TOKEN && r.invalida) {
        sinInvitar();
        return mostrarEstado('<h2>Este enlace ya no está activo</h2><p>Pídele uno nuevo al equipo del podcast. Mientras, mira los capítulos en nuestras redes.</p>');
      }
      if (!inv && !r.abierta) {
        sinInvitar();
        return mostrarEstado('<h2>Por ahora las invitaciones son personales</h2><p>Si quieres participar o recomendar a alguien, escríbenos por <a href="https://wa.me/56934238639?text=Hola%2C%20les%20escribo%20por%20el%20podcast%20Vida%20de%20Contratistas." target="_blank" rel="noopener">WhatsApp al +56 9 3423 8639</a>.</p>');
      }
      if (inv) {
        var nom = primerNombre(inv.nombre);
        $('vp-saludo').textContent = nom ? nom + ', queremos contar tu historia' : 'Queremos contar tu historia';
        $('vp-bajada').textContent = 'Te invitamos a ser parte de Vida de Contratistas, el podcast donde la gente de la construcción cuenta, con sus palabras, cómo es el trabajo en obra. Mándanos un audio de un minuto y conversemos.';
        if (inv.cerrada) {
          sinInvitar();
          return mostrarEstado('<h2>Ya tenemos tu formulario</h2><p>Lo revisamos y el equipo del podcast te va a contactar. Si quieres cambiar algo, escríbeles directamente.</p>');
        }
      } else {
        $('vp-form-intro').textContent = 'Postula para ser invitado: el equipo del podcast revisa cada formulario y te contacta si calza con los próximos capítulos. Toma unos 10 minutos.';
      }
      // Qué se carga: lo enviado (si lo está corrigiendo), si no el borrador de este equipo, si no lo que puso el equipo al invitar.
      var b = borradorLocal();
      if (inv && inv.datos) {
        var d = inv.datos;
        aplicar({ nombre: inv.nombre, cargo: inv.cargo, empresa: inv.empresa, comuna: d.comuna, telefono: d.telefono, correo: d.correo, anios: d.anios, trayectoria: d.trayectoria,
          temas: d.temas, anecdota: d.anecdota, no_tocar: d.no_tocar, como_supo: d.como_supo, pregunta_siguiente: d.pregunta_siguiente, rubro: d.rubro, referidos: leerTextoReferidos(d.referidos),
          red_instagram: (d.redes || {}).instagram, red_tiktok: (d.redes || {}).tiktok, red_linkedin: (d.redes || {}).linkedin, red_web: (d.redes || {}).web || (d.redes || {}).facebook });
        leerDisponibilidad(d.disponibilidad);
        e.tieneFoto = !!d.tiene_foto;
        if (d.tiene_foto) $('vp-foto-caja').querySelector('.vp-archivo__texto').textContent = 'Ya nos llegó tu foto · toca para cambiarla';
        if (d.tiene_logo) $('vp-logo-caja').querySelector('.vp-archivo__texto').textContent = 'Ya nos llegó tu logo · toca para cambiarlo';
        $('vp-form-intro').textContent = 'Ya nos llegó tu formulario. Si quieres corregir algo, cámbialo y vuelve a enviarlo: guardamos la última versión.';
        textoIr('Revisar mi formulario');
      } else if (b) {
        aplicar(b);
        $('vp-guardado').textContent = 'Recuperamos lo que habías escrito';
      } else {
        aplicar({ nombre: inv ? inv.nombre : '', cargo: inv ? inv.cargo : '', empresa: inv ? inv.empresa : '', telefono: inv ? inv.telefono : '', correo: inv ? inv.correo : '' });
      }
      marcarChips($('vp-rubros'), [e.rubro], false);
      marcarChips($('vp-dias'), e.dias, true);
      marcarChips($('vp-jornadas'), e.jornadas, true);
      pintarIdeas();
      pintarPortada();
      mostrarEstado('');
      e.audioMax = r.audio_max_seg || 300; e.audioMb = r.audio_max_mb || 20;
      irA(0, true);
      // Con el formulario ya enviado, o con su audio ya recibido, se va directo al formulario.
      if (inv && inv.solo_audio) $('vp-form-intro').textContent = 'Ya nos llegó tu audio, ¡gracias! Ahora completa tus datos, los temas y una foto para preparar tu capítulo.';
      if (inv && inv.solo_llamada) $('vp-form-intro').textContent = 'Completa tus datos, los temas y una foto para preparar tu capítulo. Si algo te complica, lo vemos por teléfono.';
      if (inv && (inv.solo_audio || inv.solo_llamada)) textoIr('Completar mis datos');
      e.puedeElegir = !(inv && (inv.datos || inv.solo_audio || inv.solo_llamada));
      ['nombre', 'cargo', 'telefono', 'correo'].forEach(function (k) { fa.elements[k].value = v(k); if (fl.elements[k]) fl.elements[k].value = v(k); });
      // Quien ya había empezado a escribir vuelve a su formulario; el resto parte por el audio.
      var pedido = e.puedeElegir && MODO_PEDIDO;
      verModo(pedido || (e.puedeElegir && !(b && (b.temas || b.trayectoria)) ? 'audio' : 'formulario'), true);
      if (pedido) setTimeout(function () { $('vp-elegir').scrollIntoView({ block: 'start' }); }, 350);
      if (VIVO) VIVO.listo(!!e.puedeElegir);
    }).catch(function () {
      mostrarEstado('<h2>No pudimos cargar el formulario</h2><p>Revisa tu conexión y vuelve a abrir el enlace.</p>');
    });
  }

  // --- Ideas de temas ---
  function pintarIdeas() {
    var t = v('temas').toLowerCase();
    $('vp-ideas').innerHTML = IDEAS.map(function (x) {
      var usada = t.indexOf(x.toLowerCase()) !== -1;
      return '<button type="button" class="vp-idea" data-idea="' + esc(x) + '"' + (usada ? ' disabled' : '') + '>+ ' + esc(x) + '</button>';
    }).join('');
  }
  $('vp-ideas').addEventListener('click', function (ev) {
    var b = ev.target.closest('.vp-idea');
    if (!b || b.disabled) return;
    var actual = el.temas.value.replace(/\s+$/, '');
    el.temas.value = (actual ? actual + '\n' : '') + b.getAttribute('data-idea');
    limpiarError('temas');
    pintarIdeas();
    guardarBorrador();
  });

  // --- Audio o formulario ---
  var fa = $('vp-form-audio'), fl = $('vp-form-llamada'), VIVO = window.VdcVivo;
  function textoIr(t) { $('vp-ir').querySelector('span').textContent = t; }
  // Nada que enviar (enlace vencido, ya recibido o recién enviado): se quitan los botones que invitan a grabar.
  function sinInvitar() { $('vp-ir').hidden = true; $('vp-elegir').hidden = true; if (VIVO) VIVO.listo(false); }
  function verModo(modo, sinScroll) {
    e.modo = modo;
    $('vp-elegir').hidden = !e.puedeElegir;
    [].forEach.call($('vp-elegir').querySelectorAll('[data-modo]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-modo') === modo)); });
    fa.hidden = modo !== 'audio';
    fl.hidden = modo !== 'llamada';
    $('vp-asistente').hidden = modo !== 'formulario';
    if (modo !== 'audio' && grabadora) detener();
    if (modo === 'formulario') irA(e.paso, true);
    if (!sinScroll) $('vp-formulario').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('vp-elegir').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-modo]');
    if (b) verModo(b.getAttribute('data-modo'), true);
  });
  // Contratista, profesional o proveedor: cambia las preguntas de ayuda y propone el rubro (se puede cambiar).
  var RUBRO_DE = { contratista: 'Contratista / subcontratista', profesional: 'Servicios profesionales y tecnología', proveedor: 'Proveedor o arriendo' };
  var CARGO_DE = { contratista: 'Contratista o maestro', profesional: 'Profesional', proveedor: 'Proveedor' };
  document.addEventListener('vdc:perfil', function (ev) {
    e.perfil = ev.detail;
    if (!e.rubro) { e.rubro = RUBRO_DE[e.perfil] || ''; marcarChips($('vp-rubros'), [e.rubro], false); }
  });
  document.addEventListener('vdc:audio', function () { if (e.puedeElegir) verModo('audio', true); });
  function cargoO(x) { return x || CARGO_DE[e.perfil] || ''; }

  // --- Audio de presentación: grabado aquí o elegido (por ejemplo, una nota de voz guardada) ---
  var grabadora = null, flujo = null, reloj = null, desde = 0, urlAudio = '';
  function mmss(s) { return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); }
  function avisoAudio(txt, tipo) { var a = $('vp-audio-aviso'); a.textContent = txt; a.className = 'vp-ayuda' + (tipo ? ' vp-ayuda--' + tipo : ''); }
  function ponerAudio(blob, nombre) {
    if (urlAudio) URL.revokeObjectURL(urlAudio);
    e.audio = blob ? { blob: blob, nombre: nombre } : null;
    $('vp-cabina').setAttribute('data-estado', blob ? 'grabado' : 'listo');
    fa.classList.toggle('con-audio', !!blob);
    if (!blob) { if (VIVO) VIVO.sinAudio(); return; }
    urlAudio = URL.createObjectURL(blob);
    if (VIVO) VIVO.conAudio(urlAudio, blob);
    errorAudio('');
  }
  function detener() {
    clearInterval(reloj);
    if (grabadora && grabadora.state !== 'inactive') grabadora.stop();
    if (flujo) flujo.getTracks().forEach(function (t) { t.stop(); });
    flujo = null; grabadora = null;
    $('vp-grabar').classList.remove('grabando'); $('vp-grabar-txt').textContent = 'Grabar de nuevo';
    if ($('vp-cabina').getAttribute('data-estado') === 'grabando') $('vp-cabina').setAttribute('data-estado', 'listo');
    if (VIVO) VIVO.finGrabar();
    $('vp-tiempo').hidden = true;
  }
  // Dentro de Instagram, Facebook o LinkedIn el micrófono suele venir bloqueado.
  var EN_APP = /FBAN|FBAV|Instagram|LinkedInApp/i.test(navigator.userAgent);
  var SIN_MICROFONO = EN_APP ? 'Esta aplicación no deja usar el micrófono. Abre esta página en Chrome o Safari, o toca «Que me llamen».' : 'No pudimos usar el micrófono. Permite el acceso cuando tu teléfono lo pregunte, elige un audio ya grabado o toca «Que me llamen».';
  $('vp-grabar').addEventListener('click', function () {
    if (grabadora) return detener();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return avisoAudio(SIN_MICROFONO, 'alerta');
    var b = $('vp-grabar'); b.disabled = true;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      var partes = [], g = new MediaRecorder(s);
      flujo = s; grabadora = g;
      ponerAudio(null);
      g.ondataavailable = function (ev) { if (ev.data && ev.data.size) partes.push(ev.data); };
      g.onstop = function () {
        var dur = (Date.now() - desde) / 1000;
        if (!partes.length || dur < 5) return avisoAudio('Quedó muy corto. Graba al menos unos segundos.', 'alerta');
        ponerAudio(new Blob(partes, { type: g.mimeType || 'audio/webm' }), 'presentacion');
        avisoAudio('Listo, quedaron ' + mmss(dur) + '. Escúchate y, si te gusta, envíalo.', 'ok');
      };
      g.start(1000);
      desde = Date.now();
      avisarInicio();
      avisoAudio('');
      b.disabled = false; b.classList.add('grabando'); $('vp-grabar-txt').textContent = 'Terminar';
      $('vp-cabina').setAttribute('data-estado', 'grabando');
      if (VIVO) VIVO.grabar(s);
      $('vp-tiempo').hidden = false; $('vp-tiempo').textContent = '0:00';
      reloj = setInterval(function () {
        var seg = (Date.now() - desde) / 1000;
        $('vp-tiempo').textContent = mmss(seg);
        if (seg >= 45 && !$('vp-audio-aviso').textContent) avisoAudio('Con esto ya basta. Termina cuando quieras.', 'ok');
        if (seg >= e.audioMax) detener();
      }, 250);
    }).catch(function () {
      b.disabled = false;
      avisoAudio(SIN_MICROFONO, 'alerta');
    });
  });
  $('vp-audio-archivo').addEventListener('change', function () {
    var input = this, a = input.files && input.files[0];
    input.value = '';
    if (!a) return;
    if (grabadora) detener();
    if (a.type && !/^(audio\/|application\/ogg|video\/(mp4|webm|ogg))/.test(a.type)) return avisoAudio('Elige un archivo de audio.', 'alerta');
    if (a.size > e.audioMb * 1048576) return avisoAudio('El audio pesa más de ' + e.audioMb + ' MB. Graba uno más corto.', 'alerta');
    var prueba = new Audio(), u = URL.createObjectURL(a);
    var listo = function (dur) {
      URL.revokeObjectURL(u);
      if (isFinite(dur) && dur > e.audioMax + 5) return avisoAudio('Dura ' + mmss(dur) + ' y el máximo son ' + Math.round(e.audioMax / 60) + ' minutos.', 'alerta');
      ponerAudio(a, a.name);
      avisarInicio();
      avisoAudio('Audio listo.', 'ok');
    };
    prueba.onloadedmetadata = function () { listo(prueba.duration); };
    prueba.onerror = function () { listo(NaN); }; // el servidor revisa el formato
    prueba.src = u;
  });
  function errorAudio(msg, campo) {
    var x = $('vp-audio-error');
    x.textContent = msg; x.hidden = !msg;
    [].forEach.call(fa.querySelectorAll('.vp-campo--error'), function (c) { c.classList.remove('vp-campo--error'); });
    var c = campo && fa.querySelector('[data-audio="' + campo + '"]');
    if (c) { c.classList.add('vp-campo--error'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); var f = c.querySelector('input:not([type=file]), button'); if (f) f.focus({ preventScroll: true }); }
  }
  // XHR y no llamarApi: un audio por datos móviles puede tardar más que su tope de espera.
  function subir(cuerpo, alAvanzar) {
    return new Promise(function (ok, mal) {
      var x = new XMLHttpRequest();
      x.open('POST', URL_API);
      x.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
      x.upload.onprogress = function (ev) { if (ev.lengthComputable) alAvanzar(ev.loaded / ev.total); };
      x.onload = function () { try { ok(JSON.parse(x.responseText)); } catch (err) { mal(err); } };
      x.onerror = function () { mal(new Error('red')); };
      x.send(cuerpo);
    });
  }
  // --- Que me llamen: solo nombre y teléfono ---
  function errorLlamada(msg, campo) {
    var x = $('vp-llamada-error'); x.textContent = msg; x.hidden = !msg;
    [].forEach.call(fl.querySelectorAll('.vp-campo--error'), function (c) { c.classList.remove('vp-campo--error'); });
    var c = campo && fl.querySelector('[data-llamada="' + campo + '"]');
    if (c) { c.classList.add('vp-campo--error'); c.querySelector('input').focus(); }
  }
  fl.addEventListener('input', function (ev) { avisarInicio(); var c = ev.target.closest('.vp-campo'); if (c) c.classList.remove('vp-campo--error'); });
  fl.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (e.enviando) return;
    var val = function (k) { return fl.elements[k].value.trim(); };
    if (!val('nombre')) return errorLlamada('Escribe tu nombre.', 'nombre');
    if (val('telefono').replace(/\D/g, '').length < 8) return errorLlamada('Escribe tu teléfono completo.', 'telefono');
    errorLlamada('');
    var btn = $('vp-llamada-enviar'), d = { modo: 'llamada', nombre: val('nombre'), telefono: val('telefono'), cargo: cargoO(val('cargo')), sitio_web_empresa_2: val('sitio_web_empresa_2') };
    if (TOKEN) d.token = TOKEN;
    e.enviando = true; btn.disabled = true; btn.textContent = 'Enviando…';
    llamarApi(URL_API, 'podcastEnviarFormulario', d).then(function (r) {
      if (!r || !r.ok) return errorLlamada((r && r.message) || 'No se pudo enviar. Intenta de nuevo.', r && r.fields && r.fields[0]);
      gracias(val('nombre'), 'Te vamos a llamar al ' + val('telefono') + '. Conversamos, resolvemos tus dudas y, si te acomoda, agendamos.');
    }).catch(function () {
      errorLlamada('No se pudo enviar. Revisa tu conexión e intenta de nuevo.');
    }).then(function () { e.enviando = false; btn.disabled = false; btn.textContent = 'Pedir que me llamen'; });
  });
  function gracias(nombre, texto) {
    fa.hidden = true; fl.hidden = true; e.puedeElegir = false; sinInvitar();
    mostrarEstado('<h2>¡Gracias, ' + esc(primerNombre(nombre)) + '!</h2><p>' + esc(texto) + '</p>');
    $('vp-formulario').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (VIVO) VIVO.celebrar();
  }

  fa.addEventListener('input', function (ev) { avisarInicio(); var c = ev.target.closest('.vp-campo'); if (c) c.classList.remove('vp-campo--error'); });
  fa.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (e.enviando) return;
    var val = function (k) { return fa.elements[k].value.trim(); };
    if (grabadora) return errorAudio('Detén la grabación antes de enviar.', 'audio');
    if (!e.audio) return errorAudio('Graba o elige tu audio.', 'audio');
    if (!val('nombre')) return errorAudio('Escribe tu nombre.', 'nombre');
    if (!val('telefono') && !val('correo')) return errorAudio('Déjanos un teléfono o un correo para contactarte.', 'telefono');
    errorAudio('');
    var btn = $('vp-audio-enviar'), prog = $('vp-audio-subida');
    e.enviando = true; btn.disabled = true; btn.textContent = 'Enviando…';
    aBase64(e.audio.blob).then(function (b64) {
      var d = { modo: 'audio', nombre: val('nombre'), cargo: cargoO(val('cargo')), telefono: val('telefono'), correo: val('correo'), sitio_web_empresa_2: val('sitio_web_empresa_2'), audio: { nombre: e.audio.nombre, contenido_base64: b64 } };
      if (TOKEN) d.token = TOKEN;
      return subir(JSON.stringify({ action: 'podcastEnviarFormulario', data: d }), function (f) { prog.textContent = f < 1 ? 'Subiendo ' + Math.round(f * 100) + '%' : 'Guardando…'; });
    }).then(function (r) {
      if (!r || !r.ok) return errorAudio((r && r.message) || 'No se pudo enviar. Intenta de nuevo.', r && r.fields && r.fields[0]);
      gracias(val('nombre'), 'Nos llegó tu audio. El equipo del podcast lo escucha y, si tu historia calza con los próximos capítulos, te contacta para coordinar.');
    }).catch(function () {
      errorAudio('No se pudo enviar. Revisa tu conexión e intenta de nuevo.');
    }).then(function () { e.enviando = false; btn.disabled = false; btn.textContent = 'Enviar mi audio'; prog.textContent = 'Lo escucha solo el equipo del podcast. No se publica.'; });
  });

  // --- Imágenes: vista previa, aviso de resolución y achicado ---
  function leerComoImagen(archivo) {
    return new Promise(function (ok, mal) {
      var url = URL.createObjectURL(archivo);
      var img = new Image();
      img.onload = function () { ok({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('imagen')); };
      img.src = url;
    });
  }
  function aBase64(blob) {
    return new Promise(function (ok, mal) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); };
      fr.onerror = mal;
      fr.readAsDataURL(blob);
    });
  }
  function achicar(img, tipo) {
    var lado = Math.max(img.naturalWidth, img.naturalHeight);
    var f = LADO_MAX / lado;
    var c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok) { c.toBlob(ok, tipo, 0.9); });
  }
  function prepararArchivo(clave, tope) {
    var caja = $('vp-' + clave + '-caja'), input = caja.querySelector('input'), vista = caja.querySelector('img'), aviso = $('vp-' + clave + '-aviso');
    input.addEventListener('change', function () {
      var a = input.files && input.files[0];
      e[clave] = null;
      aviso.textContent = ''; aviso.className = 'vp-ayuda';
      limpiarError(clave);
      if (!a) return;
      if (!/^image\/(jpeg|png)$/.test(a.type)) { aviso.textContent = 'Sube una imagen JPG o PNG.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = ''; return; }
      leerComoImagen(a).then(function (r) {
        vista.src = r.url; vista.hidden = false; caja.classList.add('tiene');
        caja.querySelector('.vp-archivo__texto').textContent = 'Toca para cambiarla';
        if (clave === 'foto') { var pf = $('vp-portada-foto'); pf.style.backgroundImage = 'url("' + r.url + '")'; pf.classList.add('tiene'); }
        else { var pl = $('vp-portada-logo'); pl.src = r.url; pl.hidden = false; }
        var lado = Math.max(r.img.naturalWidth, r.img.naturalHeight);
        var grande = lado > LADO_MAX || a.size > tope;
        var listo = grande ? achicar(r.img, a.type === 'image/png' && clave === 'logo' ? 'image/png' : 'image/jpeg') : Promise.resolve(a);
        return listo.then(function (blob) {
          if (!blob || blob.size > 9.5 * 1024 * 1024) throw new Error('grande');
          return aBase64(blob).then(function (b64) {
            e[clave] = { nombre: a.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/png' ? '.png' : '.jpg'), contenido_base64: b64 };
            if (clave === 'foto') {
              if (lado < e.fotoMinima) { aviso.textContent = 'La foto es pequeña (' + r.img.naturalWidth + '×' + r.img.naturalHeight + '): en la portada se verá borrosa. Si tienes una de mejor calidad, súbela.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; }
              else { aviso.textContent = '¡Buena foto! Sirve para la portada.'; aviso.className = 'vp-ayuda vp-ayuda--ok'; }
            } else aviso.textContent = 'Logo listo.';
          });
        });
      }).catch(function () {
        aviso.textContent = 'No pudimos leer esa imagen. Prueba con otra.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = '';
      });
    });
  }

  // --- Validación por paso ---
  function campoDe(nombre) {
    var x = form.querySelector('[data-campo="' + nombre + '"]');
    if (x) return x;
    return el[nombre] && el[nombre].closest('.vp-campo, .vp-check');
  }
  function limpiarError(nombre) { var c = campoDe(nombre); if (c) c.classList.remove('vp-campo--error'); }
  function error(msg, campo) {
    var x = $('vp-error');
    x.textContent = msg; x.hidden = false;
    [].forEach.call(form.querySelectorAll('.vp-campo--error'), function (c) { c.classList.remove('vp-campo--error'); });
    var c = campo && campoDe(campo);
    if (c) { c.classList.add('vp-campo--error'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); var f = c.querySelector('input, textarea, select, button'); if (f && f.focus) f.focus({ preventScroll: true }); }
    else x.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function faltaEn(i) {
    if (i === 0) {
      if (!v('nombre')) return ['Escribe tu nombre.', 'nombre'];
      if (!v('cargo')) return ['Cuéntanos tu cargo u oficio.', 'cargo'];
      if (!e.rubro) return ['Elige tu rubro.', 'rubro'];
      if (!v('telefono') && !v('correo')) return ['Déjanos un teléfono o un correo para coordinar.', 'telefono'];
      if (v('correo') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('correo'))) return ['Revisa el correo.', 'correo'];
    }
    if (i === 1 && v('temas').length < 15) return ['Cuéntanos un poco más de qué te gustaría conversar.', 'temas'];
    if (i === 2 && !e.foto && !e.tieneFoto) return ['Sube una foto tuya: la usamos para la portada del capítulo.', 'foto'];
    if (i === 4 && !el.autoriza.checked) return ['Para participar necesitamos tu autorización de imagen y voz.', 'autoriza'];
    return null;
  }
  // El servidor nombra el campo con problema: se vuelve a su paso.
  var PASO_DE = { nombre: 0, cargo: 0, rubro: 0, telefono: 0, correo: 0, temas: 1, foto: 2, logo: 2, autoriza: 4 };

  // --- Resumen antes de enviar ---
  function pintarResumen() {
    var redes = [['Instagram', v('red_instagram')], ['TikTok', v('red_tiktok')], ['LinkedIn', v('red_linkedin')], ['Web', v('red_web')]].filter(function (r) { return r[1]; });
    var bloques = [
      [0, 'Sobre ti', [['Nombre', v('nombre')], ['Cargo', v('cargo')], ['Empresa', v('empresa')], ['Rubro', e.rubro], ['Teléfono', v('telefono')], ['Correo', v('correo')], ['Comuna', v('comuna')], ['Años en la construcción', v('anios')]]],
      [1, 'Tu historia', [['Trayectoria', v('trayectoria')], ['Temas', v('temas')], ['Anécdota', v('anecdota')], ['Prefieres no tocar', v('no_tocar')]]],
      [2, 'Foto, logo y redes', [['Foto', e.foto ? 'Lista' : e.tieneFoto ? 'La que ya nos enviaste' : ''], ['Logo', e.logo ? 'Listo' : '']].concat(redes)],
      [3, 'Para coordinar', [['Disponibilidad', textoDisponibilidad()], ['Recomiendas invitar a', textoReferidos()], ['Tu pregunta al próximo invitado', v('pregunta_siguiente')], ['Cómo nos conociste', v('como_supo')]]]
    ];
    $('vp-resumen').innerHTML = bloques.map(function (b) {
      var filas = b[2].filter(function (f) { return f[1]; });
      return '<section><header><h3>' + b[1] + '</h3><button type="button" class="vp-enlace" data-ir="' + b[0] + '">Editar</button></header>' +
        (filas.length ? '<dl>' + filas.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('') + '</dl>' : '<p class="vacio">Sin datos.</p>') + '</section>';
    }).join('');
  }

  // --- Navegación ---
  $('vp-siguiente').addEventListener('click', function () {
    var falta = faltaEn(e.paso);
    if (falta) return error(falta[0], falta[1]);
    irA(e.paso + 1);
    guardarBorrador();
  });
  $('vp-atras').addEventListener('click', function () { irA(Math.max(0, e.paso - 1)); });
  form.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-ir]');
    if (b && !b.disabled) irA(Number(b.getAttribute('data-ir')));
  });
  $('vp-progreso').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-ir]');
    if (b && !b.disabled) irA(Number(b.getAttribute('data-ir')));
  });
  $('vp-mas-referido').addEventListener('click', function () {
    var actuales = leerReferidos();
    actuales.push({ nombre: '', contacto: '' });
    referidosFilas(actuales.length > 1 ? actuales : [{}, {}]);
    var ult = $('vp-referidos').lastElementChild; if (ult) ult.querySelector('input').focus();
  });
  form.addEventListener('input', function (ev) {
    var n = ev.target.name;
    if (n) limpiarError(n);
    avisarInicio();
    if (n === 'nombre' || n === 'cargo' || n === 'empresa') pintarPortada();
    if (n === 'temas') pintarIdeas();
    guardarBorrador();
  });
  form.addEventListener('keydown', function (ev) {
    // Enter en un campo de una línea avanza de paso en vez de enviar.
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'checkbox' && e.paso < PASOS.length - 1) { ev.preventDefault(); $('vp-siguiente').click(); }
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (e.enviando) return;
    for (var i = 0; i < PASOS.length; i++) {
      var falta = faltaEn(i);
      if (falta) { if (i !== e.paso) irA(i, true); return error(falta[0], falta[1]); }
    }
    var d = {
      nombre: v('nombre'), cargo: v('cargo'), empresa: v('empresa'), rubro: e.rubro, telefono: v('telefono'), correo: v('correo'),
      comuna: v('comuna'), anios: v('anios'), trayectoria: v('trayectoria'), temas: v('temas'), anecdota: v('anecdota'), no_tocar: v('no_tocar'),
      disponibilidad: textoDisponibilidad(), referidos: textoReferidos(), como_supo: v('como_supo'), pregunta_siguiente: v('pregunta_siguiente'), sitio_web_empresa_2: v('sitio_web_empresa_2'),
      redes: { instagram: v('red_instagram'), tiktok: v('red_tiktok'), linkedin: v('red_linkedin'), web: v('red_web') },
      autoriza: el.autoriza.checked === true
    };
    if (e.foto) d.foto = e.foto;
    if (e.logo) d.logo = e.logo;
    if (TOKEN) d.token = TOKEN;
    var btn = $('vp-enviar');
    e.enviando = true; btn.disabled = true; btn.textContent = 'Enviando…';
    llamarApi(URL_API, 'podcastEnviarFormulario', d).then(function (resp) {
      if (!resp || !resp.ok) {
        var campo = resp && resp.fields && resp.fields[0];
        if (campo && PASO_DE[campo] !== undefined && PASO_DE[campo] !== e.paso) irA(PASO_DE[campo], true);
        return error((resp && resp.message) || 'No se pudo enviar. Intenta de nuevo.', campo);
      }
      borrarBorrador();
      if (VIVO) VIVO.celebrar();
      $('vp-asistente').hidden = true;
      sinInvitar();
      var nom = primerNombre(d.nombre);
      mostrarEstado('<h2>¡Gracias' + (nom ? ', ' + esc(nom) : '') + '!</h2>' +
        '<p>Nos llegó tu formulario. Esto es lo que sigue:</p>' +
        '<ol class="vp-siguen"><li><b>1</b><span>El equipo del podcast revisa tu formulario.</span></li><li><b>2</b><span>Te llamamos para coordinar el día, la hora y los temas.</span></li><li><b>3</b><span>Grabamos tu capítulo con Felipe y te lo enviamos al publicarlo.</span></li></ol>' +
        '<p>Mientras, mira los capítulos y síguenos: <a href="https://www.youtube.com/@VidadeContratistas" target="_blank" rel="noopener">YouTube</a> · <a href="https://www.instagram.com/vidadecontratistas/" target="_blank" rel="noopener">Instagram</a> · <a href="https://www.tiktok.com/@vidadecontratista" target="_blank" rel="noopener">TikTok</a> · <a href="https://wa.me/56934238639?text=Hola%2C%20les%20escribo%20por%20el%20podcast%20Vida%20de%20Contratistas." target="_blank" rel="noopener">WhatsApp</a></p>');
      $('vp-formulario').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () {
      error('No se pudo enviar. Revisa tu conexión e intenta de nuevo.');
    }).then(function () { e.enviando = false; btn.disabled = false; btn.textContent = 'Enviar mi formulario'; });
  });

  chips($('vp-dias'), DIAS, true, function (x) { alternar(e.dias, x); marcarChips($('vp-dias'), e.dias, true); guardarBorrador(); });
  chips($('vp-jornadas'), JORNADAS, true, function (x) { alternar(e.jornadas, x); marcarChips($('vp-jornadas'), e.jornadas, true); guardarBorrador(); });
  referidosFilas([]);
  prepararArchivo('foto', 9 * 1024 * 1024);
  prepararArchivo('logo', 4.5 * 1024 * 1024);
  cargar();
})();
