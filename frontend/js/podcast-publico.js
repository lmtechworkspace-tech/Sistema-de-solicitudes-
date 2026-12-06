/**
 * podcast-publico.js — formulario del invitado del podcast Vida de Contratistas.
 *
 * Dos entradas: con `?i=<token>` es la invitación personal de un capítulo (la
 * manda el equipo del podcast); sin token es la postulación abierta, que solo
 * funciona si el equipo la activó en el módulo. Lo enviado llega a Podcast ›
 * Invitados para revisarlo. La foto grande se achica aquí (lado mayor 2400 px)
 * para que suba rápido sin perder calidad de portada.
 */
(function () {
  'use strict';

  var URL_API = (window.SIGSO_CONFIG || {}).INTAKE_URL;
  var TOKEN = (new URLSearchParams(location.search).get('i') || '').trim();
  var LADO_MAX = 2400;
  var estado = { fotoMinima: 1000, tieneFoto: false, foto: null, logo: null };

  var $ = function (id) { return document.getElementById(id); };
  var form = $('vp-form');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function primerNombre(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }

  function mostrarEstado(html) { $('vp-estado').innerHTML = html; }

  function pintarComun(r) {
    $('vp-rubros').innerHTML = (r.rubros || []).filter(function (x) { return x !== 'Otro'; }).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    var sel = form.elements.rubro;
    (r.rubros || []).forEach(function (x) { var o = document.createElement('option'); o.value = x; o.textContent = x; sel.appendChild(o); });
    var caps = r.capitulos || [];
    if (caps.length) {
      $('vp-caps-sec').hidden = false;
      $('vp-caps').innerHTML = caps.map(function (c) {
        return '<a class="vp-cap" href="https://www.youtube.com/watch?v=' + encodeURIComponent(c.youtube_id) + '" target="_blank" rel="noopener">' +
          '<img loading="lazy" src="https://i.ytimg.com/vi/' + encodeURIComponent(c.youtube_id) + '/hqdefault.jpg" alt="" />' +
          '<div><small>Capítulo ' + esc(c.numero) + '</small><strong>' + esc(c.invitado) + '</strong>' + (c.cargo ? '<span>' + esc(c.cargo) + '</span>' : '') + '</div></a>';
      }).join('');
    }
    $('vp-redes').innerHTML = (r.redes || []).map(function (x) {
      return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"><b>' + esc(x.red) + '</b>' + esc(x.usuario) + '</a>';
    }).join('');
    estado.fotoMinima = r.foto_minima || 1000;
  }

  function rellenar(inv) {
    var el = form.elements;
    el.nombre.value = inv.nombre || '';
    el.cargo.value = inv.cargo || '';
    el.empresa.value = inv.empresa || '';
    var d = inv.datos;
    if (!d) return;
    ['rubro', 'comuna', 'telefono', 'correo', 'anios', 'trayectoria', 'temas', 'anecdota', 'no_tocar', 'disponibilidad', 'referidos', 'como_supo'].forEach(function (k) { if (el[k] && d[k]) el[k].value = d[k]; });
    var redes = d.redes || {};
    ['instagram', 'tiktok', 'linkedin', 'web'].forEach(function (k) { if (redes[k]) el['red_' + k].value = redes[k]; });
    if (!redes.web && redes.facebook) el.red_web.value = redes.facebook;
    estado.tieneFoto = !!d.tiene_foto;
    if (d.tiene_foto) { $('vp-foto-caja').querySelector('.vp-archivo__texto').textContent = 'Ya nos llegó tu foto · toca para cambiarla'; }
    if (d.tiene_logo) { $('vp-logo-caja').querySelector('.vp-archivo__texto').textContent = 'Ya nos llegó tu logo · toca para cambiarlo'; }
  }

  function cargar() {
    llamarApi(URL_API, 'podcastFormularioPublico', TOKEN ? { token: TOKEN } : {}).then(function (resp) {
      if (!resp || !resp.ok) throw new Error((resp && resp.message) || 'error');
      var r = resp.data || {};
      pintarComun(r);
      var inv = r.invitacion;
      if (TOKEN && r.invalida) {
        $('vp-ir').hidden = true;
        return mostrarEstado('<div class="vp-estado__icono">🔗</div><h2>Este enlace ya no está activo</h2><p>Pídele uno nuevo al equipo del podcast. Mientras, mira los capítulos en nuestras redes.</p>');
      }
      if (inv) {
        var nom = primerNombre(inv.nombre);
        $('vp-saludo').textContent = nom ? nom + ', queremos contar tu historia' : 'Queremos contar tu historia';
        $('vp-bajada').textContent = 'Te invitamos a ser parte de Vida de Contratistas, el podcast donde la gente de la construcción cuenta, con sus palabras, cómo es el trabajo en obra.';
        if (inv.cerrada) {
          $('vp-ir').hidden = true;
          return mostrarEstado('<div class="vp-estado__icono">✅</div><h2>Ya tenemos tu formulario</h2><p>Lo revisamos y el equipo del podcast te va a contactar. Si quieres cambiar algo, escríbeles directamente.</p>');
        }
        rellenar(inv);
        if (inv.enviada) {
          $('vp-form-intro').textContent = 'Ya nos llegó tu formulario. Si quieres corregir algo, cámbialo y vuelve a enviarlo: guardamos la última versión.';
          $('vp-ir').textContent = 'Revisar mi formulario';
        }
      } else if (!r.abierta) {
        $('vp-ir').hidden = true;
        return mostrarEstado('<div class="vp-estado__icono">🎙️</div><h2>Por ahora las invitaciones son personales</h2><p>Si quieres participar o recomendar a alguien, escríbenos por Instagram o TikTok a @vidadecontratistas.</p>');
      } else {
        $('vp-form-intro').textContent = 'Postula para ser invitado: el equipo del podcast revisa cada formulario y te contacta si calza con los próximos capítulos.';
      }
      mostrarEstado('');
      form.hidden = false;
    }).catch(function () {
      mostrarEstado('<h2>No pudimos cargar el formulario</h2><p>Revisa tu conexión y vuelve a abrir el enlace.</p>');
    });
  }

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
      estado[clave] = null;
      aviso.textContent = ''; aviso.className = 'vp-ayuda';
      caja.classList.remove('vp-campo--error');
      if (!a) return;
      if (!/^image\/(jpeg|png)$/.test(a.type)) { aviso.textContent = 'Sube una imagen JPG o PNG.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = ''; return; }
      leerComoImagen(a).then(function (r) {
        vista.src = r.url; vista.hidden = false; caja.classList.add('tiene');
        caja.querySelector('.vp-archivo__texto').textContent = 'Toca para cambiarla';
        var lado = Math.max(r.img.naturalWidth, r.img.naturalHeight);
        var grande = lado > LADO_MAX || a.size > tope;
        var listo = grande ? achicar(r.img, a.type === 'image/png' && clave === 'logo' ? 'image/png' : 'image/jpeg') : Promise.resolve(a);
        return listo.then(function (blob) {
          if (!blob || blob.size > 9.5 * 1024 * 1024) throw new Error('grande');
          return aBase64(blob).then(function (b64) {
            var nombre = a.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/png' ? '.png' : '.jpg');
            estado[clave] = { nombre: nombre, contenido_base64: b64 };
            if (clave === 'foto') {
              if (lado < estado.fotoMinima) { aviso.textContent = 'La foto es pequeña (' + r.img.naturalWidth + '×' + r.img.naturalHeight + '). Si tienes una de mejor calidad, súbela: se verá mejor en la portada.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; }
              else { aviso.textContent = '¡Buena foto! Sirve para la portada.'; aviso.className = 'vp-ayuda vp-ayuda--ok'; }
            }
          });
        });
      }).catch(function () {
        aviso.textContent = 'No pudimos leer esa imagen. Prueba con otra.'; aviso.className = 'vp-ayuda vp-ayuda--alerta'; input.value = '';
      });
    });
  }

  // --- Envío ---
  function marcarError(campo) {
    document.querySelectorAll('.vp-campo--error').forEach(function (e) { e.classList.remove('vp-campo--error'); });
    if (!campo) return;
    var el = campo === 'foto' || campo === 'logo' ? $('vp-' + campo + '-caja') : (form.elements[campo] && form.elements[campo].closest('.vp-campo, .vp-check'));
    if (el) { el.classList.add('vp-campo--error'); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
  function error(msg, campo) {
    var e = $('vp-error');
    e.textContent = msg; e.hidden = false;
    marcarError(campo);
    if (!campo) e.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function validar(d) {
    if (!d.nombre) return ['Escribe tu nombre.', 'nombre'];
    if (!d.cargo) return ['Cuéntanos tu cargo u oficio.', 'cargo'];
    if (!d.rubro) return ['Elige tu rubro.', 'rubro'];
    if (!d.telefono && !d.correo) return ['Déjanos un teléfono o un correo para coordinar.', 'telefono'];
    if (d.temas.length < 15) return ['Cuéntanos un poco más de qué te gustaría conversar.', 'temas'];
    if (!d.foto && !estado.tieneFoto) return ['Sube una foto tuya: la usamos para la portada del capítulo.', 'foto'];
    if (!d.autoriza) return ['Para participar necesitamos tu autorización de imagen y voz.', 'autoriza'];
    return null;
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    $('vp-error').hidden = true;
    var el = form.elements;
    var v = function (k) { return String(el[k].value || '').trim(); };
    var d = {
      nombre: v('nombre'), cargo: v('cargo'), empresa: v('empresa'), rubro: v('rubro'), telefono: v('telefono'), correo: v('correo'),
      comuna: v('comuna'), anios: v('anios'), trayectoria: v('trayectoria'), temas: v('temas'), anecdota: v('anecdota'), no_tocar: v('no_tocar'),
      disponibilidad: v('disponibilidad'), referidos: v('referidos'), como_supo: v('como_supo'), sitio_web_empresa_2: v('sitio_web_empresa_2'),
      redes: { instagram: v('red_instagram'), tiktok: v('red_tiktok'), linkedin: v('red_linkedin'), web: v('red_web') },
      autoriza: el.autoriza.checked === true
    };
    if (estado.foto) d.foto = estado.foto;
    if (estado.logo) d.logo = estado.logo;
    if (TOKEN) d.token = TOKEN;
    var falta = validar(d);
    if (falta) return error(falta[0], falta[1]);
    marcarError(null);
    var btn = $('vp-enviar');
    btn.disabled = true; btn.textContent = 'Enviando…';
    llamarApi(URL_API, 'podcastEnviarFormulario', d).then(function (resp) {
      if (!resp || !resp.ok) return error((resp && resp.message) || 'No se pudo enviar. Intenta de nuevo.', resp && resp.fields && resp.fields[0]);
      form.hidden = true;
      $('vp-ir').hidden = true;
      var nom = primerNombre(d.nombre);
      mostrarEstado('<div class="vp-estado__icono">🎙️</div><h2>¡Gracias' + (nom ? ', ' + esc(nom) : '') + '!</h2>' +
        '<p>Nos llegó tu formulario. El equipo del podcast lo revisa y te contacta para coordinar la grabación.</p>' +
        '<p>Mientras, mira los capítulos y síguenos: <a href="https://www.youtube.com/@VidadeContratistas" target="_blank" rel="noopener">YouTube</a> · <a href="https://www.instagram.com/vidadecontratistas/" target="_blank" rel="noopener">Instagram</a> · <a href="https://www.tiktok.com/@vidadecontratistas" target="_blank" rel="noopener">TikTok</a></p>');
      $('vp-formulario').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () {
      error('No se pudo enviar. Revisa tu conexión e intenta de nuevo.');
    }).then(function () { btn.disabled = false; btn.textContent = 'Enviar mi formulario'; });
  });

  prepararArchivo('foto', 9 * 1024 * 1024);
  prepararArchivo('logo', 4.5 * 1024 * 1024);
  cargar();
})();
