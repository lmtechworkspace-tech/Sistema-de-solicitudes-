/**
 * podcast-testimonio.js — página del testimonio del invitado de Vida de
 * Contratistas (2026-12-07). Llega con `?t=<token>` (el equipo la manda por
 * WhatsApp junto con el agradecimiento). El invitado deja cómo lo vivió
 * (estrellas), lo que más le gustó, su testimonio escrito y/o un video o audio
 * grabado con el celular, un agradecimiento, una frase para redes, una foto y
 * el permiso de publicación. Lo escrito se guarda en este equipo mientras
 * avanza; el video sube con barra de progreso (puede pesar varios MB).
 */
(function () {
  'use strict';

  var URL_API = (window.SIGSO_CONFIG || {}).INTAKE_URL;
  var TOKEN = (new URLSearchParams(location.search).get('t') || '').trim();
  var LLAVE_BORRADOR = 'vdc-testimonio-' + TOKEN;
  var LADO_MAX = 2400;
  var TEXTO_ESTRELLAS = ['', 'Podría haber sido mejor', 'Regular', 'Buena', 'Muy buena', '¡Excelente!'];
  var e = { experiencia: 0, loMejor: [], permiso: '', media: null, foto: null, tieneMedia: false, topeMb: 50, enviando: false };

  var $ = function (id) { return document.getElementById(id); };
  var form = $('vt-form');
  var el = form.elements;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function v(k) { return String((el[k] && el[k].value) || '').trim(); }
  function primerNombre(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  function estado(html) { $('vt-estado').innerHTML = html; }
  function mb(n) { return (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',') + ' MB'; }

  // --- Estrellas, chips y permisos ---
  function pintarEstrellas(hover) {
    var n = hover || e.experiencia;
    [].forEach.call($('vt-estrellas').children, function (b, i) {
      b.classList.toggle('encendida', i < n);
      b.setAttribute('aria-checked', String(i + 1 === e.experiencia));
    });
    $('vt-estrellas-txt').textContent = TEXTO_ESTRELLAS[n] || '';
  }
  function armarEstrellas() {
    var c = $('vt-estrellas');
    c.innerHTML = [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="vt-estrella" role="radio" aria-checked="false" aria-label="' + n + ' de 5" data-n="' + n + '">★</button>'; }).join('');
    c.addEventListener('click', function (ev) { var b = ev.target.closest('.vt-estrella'); if (!b) return; e.experiencia = Number(b.getAttribute('data-n')); limpiarError('experiencia'); pintarEstrellas(); guardarBorrador(); });
    c.addEventListener('mouseover', function (ev) { var b = ev.target.closest('.vt-estrella'); if (b) pintarEstrellas(Number(b.getAttribute('data-n'))); });
    c.addEventListener('mouseleave', function () { pintarEstrellas(); });
  }
  function armarChips(lista) {
    var c = $('vt-lo-mejor');
    c.innerHTML = lista.map(function (x) { return '<button type="button" class="vp-chip" aria-pressed="false" data-v="' + esc(x) + '">' + esc(x) + '</button>'; }).join('');
    c.addEventListener('click', function (ev) {
      var b = ev.target.closest('.vp-chip'); if (!b) return;
      var x = b.getAttribute('data-v'), i = e.loMejor.indexOf(x);
      if (i === -1) e.loMejor.push(x); else e.loMejor.splice(i, 1);
      marcarChips(); guardarBorrador();
    });
  }
  function marcarChips() { [].forEach.call($('vt-lo-mejor').children, function (b) { b.setAttribute('aria-pressed', String(e.loMejor.indexOf(b.getAttribute('data-v')) !== -1)); }); }
  var AYUDA_PERMISO = { nombre: 'Con tu nombre, tu cargo y tu foto, en redes y en nuestro material.', anonimo: 'Usamos tus palabras como «un invitado del podcast», sin tu nombre ni tu imagen.', interno: 'Lo lee solo el equipo del podcast para mejorar.' };
  function armarPermisos(lista) {
    $('vt-permisos').innerHTML = lista.map(function (p) {
      return '<label class="vt-permiso"><input type="radio" name="permiso" value="' + esc(p.clave) + '"><span>' + esc(p.texto) + '<small>' + esc(AYUDA_PERMISO[p.clave] || '') + '</small></span></label>';
    }).join('');
    $('vt-permisos').addEventListener('change', function (ev) { if (ev.target.name === 'permiso') { e.permiso = ev.target.value; limpiarError('permiso'); guardarBorrador(); } });
  }
  function marcarPermiso() { [].forEach.call(form.querySelectorAll('input[name=permiso]'), function (i) { i.checked = i.value === e.permiso; }); }

  // --- Borrador local (solo lo escrito) ---
  var CAMPOS = ['texto', 'agradecimiento', 'frase', 'recomienda'];
  var tGuardar = null;
  function guardarBorrador() {
    clearTimeout(tGuardar);
    tGuardar = setTimeout(function () {
      var b = { experiencia: e.experiencia, lo_mejor: e.loMejor, permiso: e.permiso };
      CAMPOS.forEach(function (k) { b[k] = v(k); });
      try { localStorage.setItem(LLAVE_BORRADOR, JSON.stringify(b)); $('vt-guardado').textContent = 'Guardado en este equipo'; } catch (err) { /* sin almacenamiento */ }
    }, 400);
  }
  function borrador() { try { return JSON.parse(localStorage.getItem(LLAVE_BORRADOR) || 'null'); } catch (err) { return null; } }
  function borrarBorrador() { try { localStorage.removeItem(LLAVE_BORRADOR); } catch (err) { /* */ } }
  function aplicar(b) {
    CAMPOS.forEach(function (k) { if (b[k] != null && el[k]) el[k].value = b[k]; });
    e.experiencia = Number(b.experiencia) || 0;
    e.loMejor = Array.isArray(b.lo_mejor) ? b.lo_mejor.slice() : [];
    e.permiso = b.permiso || '';
    pintarEstrellas(); marcarChips(); marcarPermiso(); contarFrase();
  }
  function contarFrase() { var n = v('frase').length; $('vt-frase-cuenta').textContent = n ? n + ' de 160 caracteres.' : 'Hasta 160 caracteres.'; }
  form.addEventListener('input', function (ev) { if (ev.target.name === 'frase') contarFrase(); if (ev.target.name === 'texto') limpiarError('texto'); guardarBorrador(); });

  // --- Archivos ---
  function aBase64(blob) {
    return new Promise(function (ok, mal) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); };
      fr.onerror = mal;
      fr.readAsDataURL(blob);
    });
  }
  $('vt-media-caja').querySelector('input').addEventListener('change', function () {
    var input = this, a = input.files && input.files[0], aviso = $('vt-media-aviso'), vista = $('vt-media-vista');
    e.media = null; aviso.textContent = ''; aviso.className = 'vp-ayuda'; vista.hidden = true; vista.innerHTML = '';
    limpiarError('media');
    if (!a) return;
    if (!/^(video|audio)\//.test(a.type)) { aviso.textContent = 'Elige un video o un audio.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = ''; return; }
    if (a.size > e.topeMb * 1048576) {
      aviso.textContent = 'Este archivo pesa ' + mb(a.size) + ' y el máximo es ' + e.topeMb + ' MB. Graba uno más corto (30 a 60 segundos) o en menor calidad.';
      aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = ''; return;
    }
    e.media = a;
    var url = URL.createObjectURL(a);
    var video = /^video\//.test(a.type);
    vista.innerHTML = (video ? '<video src="' + url + '" controls playsinline preload="metadata"></video>' : '<audio src="' + url + '" controls></audio>') +
      '<div class="vt-vista__acc"><span>' + esc(a.name || (video ? 'Video' : 'Audio')) + ' · ' + mb(a.size) + '</span><button type="button" class="vp-enlace" id="vt-quitar-media">Quitar</button></div>';
    vista.hidden = false;
    $('vt-media-caja').querySelector('.vp-archivo__texto').textContent = video ? '🎥 Cambiar el video' : '🎙️ Cambiar el audio';
    aviso.textContent = '¡Listo! Se sube al enviar.'; aviso.className = 'vp-ayuda vp-ayuda--ok';
  });
  $('vt-media-vista').addEventListener('click', function (ev) {
    if (ev.target.id !== 'vt-quitar-media') return;
    e.media = null; $('vt-media-caja').querySelector('input').value = '';
    this.hidden = true; this.innerHTML = '';
    $('vt-media-caja').querySelector('.vp-archivo__texto').textContent = e.tieneMedia ? '🎥 Ya nos llegó tu video o audio · toca para cambiarlo' : '🎥 Grabar o elegir un video o audio';
    $('vt-media-aviso').textContent = '';
  });
  $('vt-foto-caja').querySelector('input').addEventListener('change', function () {
    var input = this, a = input.files && input.files[0], caja = $('vt-foto-caja'), img = caja.querySelector('img'), aviso = $('vt-foto-aviso');
    e.foto = null; aviso.textContent = ''; aviso.className = 'vp-ayuda';
    if (!a) return;
    if (!/^image\/(jpeg|png)$/.test(a.type)) { aviso.textContent = 'Sube una imagen JPG o PNG.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = ''; return; }
    var url = URL.createObjectURL(a);
    var im = new Image();
    im.onload = function () {
      img.src = url; img.hidden = false; caja.classList.add('tiene');
      caja.querySelector('.vp-archivo__texto').textContent = 'Toca para cambiarla';
      var lado = Math.max(im.naturalWidth, im.naturalHeight);
      if (lado <= LADO_MAX && a.size <= 8 * 1048576) { e.foto = a; return; }
      // Grande: se achica aquí para que suba rápido.
      var f = LADO_MAX / lado, c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * f); c.height = Math.round(im.naturalHeight * f);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      c.toBlob(function (b) { e.foto = b || a; }, 'image/jpeg', 0.9);
    };
    im.onerror = function () { aviso.textContent = 'No pudimos leer esa imagen. Prueba con otra.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = ''; };
    im.src = url;
  });

  // --- Errores ---
  function limpiarError(campo) {
    var c = form.querySelector('[data-campo="' + campo + '"]');
    if (c) c.classList.remove('vp-campo--error');
    $('vt-error').hidden = true;
  }
  function mostrarError(texto, campo) {
    var c = campo && form.querySelector('[data-campo="' + campo + '"]');
    if (c) { c.classList.add('vp-campo--error'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    $('vt-error').textContent = texto; $('vt-error').hidden = false;
  }
  function validar() {
    if (!e.experiencia) return ['Marca con las estrellas cómo fue tu experiencia.', 'experiencia'];
    if (v('texto').length < 20 && !e.media && !e.tieneMedia) return ['Cuéntanos un poco más con tus palabras, o sube un video o un audio.', 'texto'];
    if (!e.permiso) return ['Elige si podemos publicar tu testimonio.', 'permiso'];
    return null;
  }

  // --- Envío (XHR para mostrar el avance de la subida del video) ---
  function enviarXhr(cuerpo, alAvanzar) {
    return new Promise(function (ok, mal) {
      var x = new XMLHttpRequest();
      x.open('POST', URL_API);
      x.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
      x.upload.onprogress = function (ev) { if (ev.lengthComputable) alAvanzar(ev.loaded / ev.total); };
      x.onload = function () { try { ok(JSON.parse(x.responseText)); } catch (err) { mal(new Error('respuesta')); } };
      x.onerror = function () { mal(new Error('red')); };
      x.ontimeout = function () { mal(new Error('red')); };
      x.send(cuerpo);
    });
  }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (e.enviando) return;
    var err = validar();
    if (err) return mostrarError(err[0], err[1]);
    e.enviando = true;
    var boton = $('vt-enviar');
    boton.disabled = true; boton.textContent = 'Preparando…';
    var d = { token: TOKEN, experiencia: e.experiencia, lo_mejor: e.loMejor, permiso: e.permiso, sitio_web_empresa_2: v('sitio_web_empresa_2') };
    CAMPOS.forEach(function (k) { d[k] = v(k); });
    var tareas = [];
    if (e.media) tareas.push(aBase64(e.media).then(function (b) { d.media = { nombre: e.media.name || 'testimonio', contenido_base64: b }; }));
    if (e.foto) tareas.push(aBase64(e.foto).then(function (b) { d.foto = { nombre: (e.foto.name || 'foto.jpg'), contenido_base64: b }; }));
    var prog = $('vt-progreso');
    Promise.all(tareas).then(function () {
      var grande = !!(e.media || e.foto);
      if (grande) { prog.hidden = false; $('vt-progreso-barra').style.width = '0'; }
      boton.textContent = 'Enviando…';
      return enviarXhr(JSON.stringify({ action: 'podcastEnviarTestimonio', data: d }), function (f) {
        var pct = Math.round(f * 100);
        $('vt-progreso-barra').style.width = pct + '%';
        $('vt-progreso-txt').textContent = pct < 100 ? 'Subiendo… ' + pct + '%' : 'Guardando…';
      });
    }).then(function (r) {
      e.enviando = false; prog.hidden = true;
      if (!r || !r.ok) {
        boton.disabled = false; boton.textContent = 'Enviar mi testimonio';
        var campo = r && r.fields && r.fields[0];
        return mostrarError((r && r.message) || 'No pudimos enviarlo. Intenta de nuevo.', campo);
      }
      borrarBorrador();
      form.hidden = true;
      estado('<div class="vp-estado__icono">🧡</div><h2>¡Gracias, ' + esc(primerNombre((r.data && r.data.nombre) || '')) + '!</h2>' +
        '<p>Recibimos tu testimonio. Lo leemos con cariño y, si nos diste permiso, lo vas a ver en nuestras redes.</p>' +
        '<p>Síguenos para no perderte los próximos capítulos.</p>' + (window.__vtCapitulo || ''));
      $('vt-formulario').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () {
      e.enviando = false; prog.hidden = true;
      boton.disabled = false; boton.textContent = 'Enviar mi testimonio';
      mostrarError('No pudimos enviarlo: revisa tu conexión e intenta de nuevo. Lo que escribiste quedó guardado.' + (e.media ? ' Si el video es muy pesado, prueba con wifi.' : ''));
    });
  });

  // --- Su portada de YouTube en la cabecera: se ve a sí mismo y le dan ganas de responder ---
  // maxresdefault no existe en todos los videos (YouTube responde una imagen gris de 120 px): se prueba y si no, hqdefault.
  function ponerPortada(c) {
    var id = encodeURIComponent(c.youtube_id);
    var probar = function (calidad, siNo) {
      var im = new Image();
      im.onload = function () { if (im.naturalWidth > 200) listo(im.src); else siNo(); };
      im.onerror = siNo;
      im.src = 'https://i.ytimg.com/vi/' + id + '/' + calidad + '.jpg';
    };
    function listo(src) {
      $('vt-portada-img').src = src;
      $('vt-portada-img').alt = 'Portada de tu capítulo' + (c.titulo ? ': ' + c.titulo : '');
      $('vt-portada').href = 'https://www.youtube.com/watch?v=' + id;
      $('vt-portada-etiqueta').textContent = c.numero ? 'Tu capítulo · CAP ' + (c.numero < 10 ? '0' : '') + c.numero : 'Tu capítulo';
      $('vt-portada-titulo').textContent = c.titulo || '';
      $('vt-portada').hidden = false;
      document.querySelector('.vp-hero__foto').style.backgroundImage = 'url("' + src + '")';
      document.querySelector('.vt-hero').classList.add('vt-hero--cap');
    }
    probar('maxresdefault', function () { probar('hqdefault', function () { /* sin portada: queda la foto del set */ }); });
  }

  // --- Carga ---
  function tarjetaCapitulo(c) {
    if (!c || !c.youtube_id) return '';
    return '<a class="vt-cap" href="https://www.youtube.com/watch?v=' + encodeURIComponent(c.youtube_id) + '" target="_blank" rel="noopener">' +
      '<img src="https://i.ytimg.com/vi/' + encodeURIComponent(c.youtube_id) + '/mqdefault.jpg" alt=""><span><small class="vt-opcional">Tu capítulo</small><br><strong>' + esc(c.titulo || 'Ver en YouTube') + '</strong></span></a>';
  }
  function cargar() {
    if (!TOKEN) {
      $('vt-saludo').textContent = 'Tu testimonio';
      return estado('<div class="vp-estado__icono">🔗</div><h2>Falta tu enlace personal</h2><p>Abre el enlace que te mandó el equipo del podcast por WhatsApp.</p>');
    }
    llamarApi(URL_API, 'podcastTestimonioPublico', { token: TOKEN }).then(function (resp) {
      if (!resp || !resp.ok) throw new Error('error');
      var r = resp.data || {};
      if (r.invalido) return estado('<div class="vp-estado__icono">🔗</div><h2>Este enlace ya no está activo</h2><p>Pídele uno nuevo al equipo del podcast.</p>');
      var nom = primerNombre(r.nombre);
      if (nom) $('vt-saludo').textContent = 'Gracias, ' + nom;
      window.__vtCapitulo = tarjetaCapitulo(r.capitulo);
      if (r.capitulo && r.capitulo.youtube_id) { $('vt-ver-cap').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(r.capitulo.youtube_id); $('vt-ver-cap').textContent = 'Ver mi capítulo'; ponerPortada(r.capitulo); }
      if (r.cerrado) return estado('<div class="vp-estado__icono">✅</div><h2>Ya tenemos tu testimonio</h2><p>¡Gracias! Si quieres cambiar algo, escríbele al equipo del podcast.</p>' + window.__vtCapitulo);
      e.topeMb = r.tope_mb || 50;
      armarEstrellas(); armarChips(r.lo_mejor || []); armarPermisos(r.permisos || []);
      var b = borrador();
      if (r.datos) {
        aplicar(r.datos);
        e.tieneMedia = !!r.datos.tiene_media;
        if (e.tieneMedia) $('vt-media-caja').querySelector('.vp-archivo__texto').textContent = '🎥 Ya nos llegó tu video o audio · toca para cambiarlo';
        if (r.datos.tiene_foto) $('vt-foto-caja').querySelector('.vp-archivo__texto').textContent = 'Ya nos llegó tu foto · toca para cambiarla';
        $('vt-intro').textContent = 'Ya nos llegó tu testimonio. Si quieres corregir algo, cámbialo y vuelve a enviarlo: guardamos la última versión.';
      } else if (b) {
        aplicar(b);
        $('vt-guardado').textContent = 'Recuperamos lo que habías escrito';
      } else { pintarEstrellas(); contarFrase(); }
      estado('');
      form.hidden = false;
    }).catch(function () {
      estado('<h2>No pudimos cargar la página</h2><p>Revisa tu conexión y vuelve a abrir el enlace.</p>');
    });
  }
  cargar();
})();
