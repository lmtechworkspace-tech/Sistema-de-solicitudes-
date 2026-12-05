/**
 * podcast-v2.js — Podcast «Vida de Contratistas» (2026-12-05).
 *
 * Módulo propio (antes vivía como plantilla dentro de Calidad › Minutas):
 *   portada   los capítulos publicados del canal (miniatura, vistas, invitado) y
 *             los que están en preparación con su avance y el próximo paso.
 *   capítulo  el episodio y, debajo, su minuta (los 25 pasos del procedimiento,
 *             temas y la derivación a comercial). La minuta se monta con el mismo
 *             código de Calidad (SigsoCalidadMinutasV2.montar), pero no se lista allá.
 * Lo ven ADM, gerencia y quienes tienen el módulo `podcast` en su cuenta.
 */
(function () {
  'use strict';

  var U = UIv2;
  var esc = U.esc;
  var datos_ = null, turno_ = 0, abierto_ = '';
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var ESTADO = { PUBLICADO: ['Publicado', 'ok'], GRABADO: ['Grabado, por publicar', 'alerta'], PREPARACION: ['En preparación', 'primario'] };
  var RESULTADO = { abierta: ['Oportunidad abierta', 'alerta'], ganada: ['Ganada', 'ok'], perdida: ['Perdida', 'neutro'], sin_interes: ['Sin interés', 'neutro'] };

  function api(accion, d) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function aviso(texto, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: texto, tipo: tipo || 'exito' }); }
  function contenedor() {
    var s = document.getElementById('modulo-podcast');
    if (!s) return null;
    var c = document.getElementById('podcast-v2');
    if (!c) { c = document.createElement('div'); c.id = 'podcast-v2'; c.className = 'sx2'; s.appendChild(c); }
    return c;
  }
  function cap2(n) { return 'CAP ' + (n < 10 ? '0' : '') + n; }
  function fechaTxt(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1] + ' ' + p[0];
  }
  function miles(n) { return n == null ? '—' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function miniatura(id) { return 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/mqdefault.jpg'; }
  function porId(id) { return ((datos_ && datos_.capitulos) || []).filter(function (c) { return c.capitulo_id === id; })[0]; }

  // --- Portada ---------------------------------------------------------------------------
  function cabecera(acciones) {
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Podcast</span>' +
      '<h1>Vida de Contratistas</h1><span class="sx2-tenue" style="font-size:.875rem">Los capítulos del canal, cómo se prepara cada uno y lo que se deriva a comercial.</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }
  function accionesPortada() {
    return '<a class="sx2-boton sx2-boton--fantasma" href="' + esc((datos_ && datos_.canal) || 'https://www.youtube.com/@VidadeContratistas') + '" target="_blank" rel="noopener">' + U.ico('enlace') + '<span>Ver canal</span></a>' +
      U.boton({ texto: 'Actualizar vistas', icono: 'tendencia', variante: 'fantasma', clase: 'js-pc-vistas' }) +
      U.boton({ texto: 'Nuevo capítulo', icono: 'mas', variante: 'primario', clase: 'js-pc-nuevo' });
  }
  function kpis() {
    var r = datos_.resumen;
    return '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'megafono', tono: 'primario', etiqueta: 'Capítulos publicados', valor: r.publicados }) +
      U.kpi({ i: 1, icono: 'ojo', tono: 'neutro', etiqueta: 'Vistas totales', valor: miles(r.vistas), unidad: r.vistas_al ? 'al ' + fechaTxt(r.vistas_al) : '' }) +
      U.kpi({ i: 2, icono: 'grafico', tono: 'neutro', etiqueta: 'Promedio por capítulo', valor: miles(r.promedio), unidad: 'vistas' }) +
      U.kpi({ i: 3, icono: 'calendario', tono: r.en_curso ? 'alerta' : 'neutro', etiqueta: 'En preparación', valor: r.en_curso }) +
      U.kpi({ i: 4, icono: 'derivar', tono: r.derivaciones ? 'ok' : 'neutro', etiqueta: 'Derivados a comercial', valor: r.derivaciones }) +
      '</div>';
  }
  function badgeDerivacion(c) {
    if (!c.derivacion) return '';
    if (c.derivacion.resultado && RESULTADO[c.derivacion.resultado]) return U.badge(RESULTADO[c.derivacion.resultado][0], RESULTADO[c.derivacion.resultado][1]);
    return c.derivacion.enviada ? U.badge('Derivado a comercial', 'ok') : U.badge('Derivación en borrador', 'neutro');
  }
  function tarjetaPublicado(c, i) {
    var quien = [c.cargo, c.empresa].filter(Boolean).join(' · ');
    return '<button type="button" class="pc2-ep sx2-entra js-pc-abrir" style="--i:' + i + '" data-id="' + esc(c.capitulo_id) + '">' +
      '<span class="pc2-ep__mini">' + (c.youtube_id ? '<img src="' + miniatura(c.youtube_id) + '" alt="" loading="lazy">' : '<span class="pc2-ep__sinmini">' + U.ico('megafono', 26) + '</span>') +
        '<span class="pc2-ep__cap">' + cap2(c.numero) + '</span>' + (c.duracion ? '<span class="pc2-ep__dur">' + esc(c.duracion) + '</span>' : '') + '</span>' +
      '<span class="pc2-ep__cuerpo">' +
        '<span class="pc2-ep__titulo">' + esc(c.titulo || 'Capítulo con ' + c.invitado) + '</span>' +
        '<span class="pc2-ep__invitado">' + esc(c.invitado) + (quien ? ' <span class="sx2-tenue">· ' + esc(quien) + '</span>' : '') + '</span>' +
        '<span class="pc2-ep__meta">' + esc(fechaTxt(c.fecha_publicacion)) + ' · ' + U.ico('ojo', 13) + ' ' + miles(c.vistas) + '</span>' +
        (c.derivacion ? '<span class="pc2-ep__badges">' + badgeDerivacion(c) + '</span>' : '') +
      '</span></button>';
  }
  function tarjetaPreparacion(c, i) {
    var p = c.pasos || { hechos: 0, total: 0, pct: 0 };
    var pr = c.proximo;
    var quien = [c.cargo, c.empresa].filter(Boolean).join(' · ');
    return '<button type="button" class="pc2-prep sx2-entra js-pc-abrir" style="--i:' + i + '" data-id="' + esc(c.capitulo_id) + '">' +
      '<span class="pc2-prep__cab"><span class="pc2-prep__cap">' + cap2(c.numero) + '</span>' + U.badge(ESTADO[c.estado][0], ESTADO[c.estado][1]) + '</span>' +
      '<span class="pc2-ep__titulo">' + esc(c.invitado) + '</span>' +
      (quien ? '<span class="sx2-tenue pc2-prep__quien">' + esc(quien) + '</span>' : '') +
      '<span class="pc2-prep__fecha">' + U.ico('calendario', 13) + ' Grabación ' + esc(fechaTxt(c.fecha_grabacion) || 'sin fecha') + '</span>' +
      (c.pasos ? '<span class="pc2-prep__avance"><span>' + p.hechos + ' de ' + p.total + ' pasos</span>' + U.barra(p.pct, p.pct >= 100 ? 'ok' : 'primario') + '</span>' : '') +
      (pr ? '<span class="pc2-prep__prox' + (pr.vencido ? ' pc2-prep__prox--vencido' : '') + '"><b>Próximo:</b> ' + esc(pr.texto) +
        '<span class="sx2-tenue">' + esc([pr.responsable, pr.fecha ? fechaTxt(pr.fecha) : ''].filter(Boolean).join(' · ')) + (pr.vencido ? ' · atrasado' : '') + '</span></span>' : '') +
      '</button>';
  }
  function pintarPortada() {
    var c = contenedor();
    if (!c) return;
    abierto_ = '';
    var caps = datos_.capitulos || [];
    var prep = caps.filter(function (x) { return x.estado !== 'PUBLICADO'; }).sort(function (a, b) { return a.numero - b.numero; });
    var pub = caps.filter(function (x) { return x.estado === 'PUBLICADO'; }).sort(function (a, b) { return b.numero - a.numero; });
    var html = '<div class="sx2-pagina pc2">' + cabecera(accionesPortada()) + kpis();
    html += U.card({ i: 5, titulo: 'En preparación', icono: 'calendario', sub: prep.length ? prep.length + (prep.length === 1 ? ' capítulo' : ' capítulos') : '',
      cuerpo: prep.length ? '<div class="pc2-preps">' + prep.map(tarjetaPreparacion).join('') + '</div>'
        : U.vacio({ icono: 'megafono', titulo: 'No hay capítulos en preparación', texto: 'Con «Nuevo capítulo» se crean los 25 pasos del procedimiento como tareas de cada responsable.',
          accion: U.boton({ texto: 'Nuevo capítulo', icono: 'mas', variante: 'primario', clase: 'js-pc-nuevo' }) }) });
    html += U.card({ i: 6, titulo: 'Publicados', icono: 'megafono', sub: pub.length + (pub.length === 1 ? ' capítulo' : ' capítulos') + ' en YouTube',
      cuerpo: pub.length ? '<div class="pc2-eps">' + pub.map(tarjetaPublicado).join('') + '</div>' : U.vacio({ icono: 'megafono', titulo: 'Aún no hay capítulos publicados' }) });
    html += '</div>';
    c.innerHTML = html;
    U.animar(c);
  }

  // --- Capítulo -------------------------------------------------------------------------
  function bloqueEpisodio(c) {
    var quien = [c.cargo, c.empresa].filter(Boolean).join(' · ');
    var datos = [
      ['Estado', U.badge(ESTADO[c.estado][0], ESTADO[c.estado][1])],
      ['Grabación', esc(fechaTxt(c.fecha_grabacion) || '—')],
      ['Publicación', esc(fechaTxt(c.fecha_publicacion) || '—')],
      ['Duración', esc(c.duracion || '—')],
      ['Vistas', miles(c.vistas) + (c.vistas_al ? ' <span class="sx2-tenue">al ' + esc(fechaTxt(c.vistas_al)) + '</span>' : '')]
    ];
    return '<section class="sx2-card pc2-epi sx2-entra">' +
      (c.youtube_id
        ? '<a class="pc2-epi__mini" href="' + esc(c.url) + '" target="_blank" rel="noopener" aria-label="Ver el capítulo en YouTube"><img src="' + miniatura(c.youtube_id) + '" alt=""><span class="pc2-epi__play">▶</span></a>'
        : '<div class="pc2-epi__mini pc2-epi__mini--vacia">' + U.ico('megafono', 34) + '<span>Sin publicar</span></div>') +
      '<div class="pc2-epi__txt"><span class="pc2-prep__cap">' + cap2(c.numero) + '</span>' +
        '<h2 class="pc2-epi__titulo">' + esc(c.titulo || 'Capítulo con ' + c.invitado) + '</h2>' +
        '<p class="pc2-epi__invitado"><b>' + esc(c.invitado) + '</b>' + (quien ? ' · ' + esc(quien) : '') + '</p>' +
        (c.descripcion ? '<p class="pc2-epi__desc">' + esc(c.descripcion) + '</p>' : '') +
        '<dl class="pc2-epi__datos">' + datos.map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + d[1] + '</dd></div>'; }).join('') + '</dl>' +
        '<div class="pc2-epi__acciones">' + U.boton({ texto: 'Editar datos del capítulo', icono: 'editar', variante: 'fantasma', sm: true, clase: 'js-pc-editar', datos: { id: c.capitulo_id } }) +
          (c.youtube_id ? '<a class="sx2-boton sx2-boton--fantasma sx2-boton--sm" href="' + esc(c.url) + '" target="_blank" rel="noopener">' + U.ico('enlace') + '<span>Abrir en YouTube</span></a>' : '') + '</div>' +
      '</div></section>';
  }
  function volverPortada() {
    if (window.scrollTo) window.scrollTo(0, 0);
    pintarPortada();
    cargar(true);
  }
  function abrir(id) {
    var c = porId(id);
    var el = contenedor();
    if (!c || !el) return;
    abierto_ = id;
    if (window.scrollTo) window.scrollTo(0, 0);
    if (c.minuta_id && window.SigsoCalidadMinutasV2 && SigsoCalidadMinutasV2.montar) {
      el.innerHTML = '';
      SigsoCalidadMinutasV2.montar(el, c.minuta_id, {
        migas: 'Podcast · Vida de Contratistas', titulo: cap2(c.numero) + ' · ' + c.invitado, textoVolver: 'Capítulos',
        volver: volverPortada,
        extra: function () { var x = porId(id); return x ? bloqueEpisodio(x) : ''; }
      });
      return;
    }
    el.innerHTML = '<div class="sx2-pagina pc2">' +
      '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Podcast · Vida de Contratistas</span><h1>' + esc(cap2(c.numero) + ' · ' + c.invitado) + '</h1></div>' +
      '<div class="sx2-cabecera__acciones">' + U.boton({ texto: 'Capítulos', icono: 'izquierda', variante: 'fantasma', clase: 'js-pc-volver' }) + '</div></header>' +
      bloqueEpisodio(c) +
      U.card({ titulo: 'Seguimiento y derivación a comercial', icono: 'derivar', cuerpo:
        '<p class="pc2-ayuda">Este capítulo se grabó antes del procedimiento estándar, así que no tiene los pasos de preparación. ' +
        'Al activar el seguimiento se abre su minuta con la <b>derivación a comercial</b> (Word editable para enviar al equipo comercial) y el registro del resultado.</p>' +
        U.boton({ texto: 'Activar seguimiento y derivación', icono: 'derivar', variante: 'primario', clase: 'js-pc-seguimiento', datos: { id: c.capitulo_id } }) }) +
      '</div>';
    U.animar(el);
  }

  // --- Formularios -----------------------------------------------------------------------
  function opcionesPersonas(sel) {
    return '<option value="">— Sin asignar —</option>' + ((datos_ && datos_.personas) || []).map(function (p) {
      return '<option value="' + esc(p.email) + '"' + (p.email === sel ? ' selected' : '') + '>' + esc(p.nombre) + '</option>';
    }).join('');
  }
  function formNuevo() {
    var pl = datos_ && datos_.plantilla;
    var roles = (pl && pl.roles) || [];
    U.formulario({
      titulo: 'Nuevo capítulo', boton: 'Crear capítulo', ancho: true,
      campos: '<p class="pc2-ayuda">Se crean los 25 pasos del procedimiento (antes, durante y después de la grabación) con fecha desde el día de grabación; los de quien tiene cuenta quedan como tareas en su Mi trabajo.</p>' +
        '<div class="pc2-form-fila">' + U.campo('Número', '<input class="sx2-input" type="number" min="1" name="numero" value="' + ((datos_ && datos_.siguiente_numero) || '') + '">') +
        U.campo('Fecha de grabación', '<input class="sx2-input" type="date" name="fecha_grabacion" required>') + '</div>' +
        U.campo('Invitado', '<input class="sx2-input" name="invitado" required maxlength="160" placeholder="Nombre y apellido">') +
        '<div class="pc2-form-fila">' + U.campo('Cargo u oficio', '<input class="sx2-input" name="cargo" maxlength="160">') +
        U.campo('Empresa', '<input class="sx2-input" name="empresa" maxlength="160">') + '</div>' +
        U.campo('Título tentativo', '<input class="sx2-input" name="titulo" maxlength="200" placeholder="Opcional: se puede poner al publicar">') +
        (roles.length ? '<h3 class="pc2-form-sub">Quién hace cada parte</h3>' + roles.map(function (r) {
          return U.campo(r.nombre, '<select class="sx2-select" name="rol_' + esc(r.clave) + '">' + opcionesPersonas(r.sugerido) + '</select>', r.ayuda || '');
        }).join('') : ''),
      enviar: function (x) {
        if (!x.invitado) return Promise.resolve({ ok: false, message: 'Escribe el nombre del invitado.' });
        if (!x.fecha_grabacion) return Promise.resolve({ ok: false, message: 'Elige la fecha de grabación.' });
        var rs = {};
        roles.forEach(function (r) { if (x['rol_' + r.clave]) rs[r.clave] = { email: x['rol_' + r.clave] }; });
        return api('podcastNuevoCapitulo', { numero: x.numero, fecha_grabacion: x.fecha_grabacion, invitado: x.invitado, cargo: x.cargo, empresa: x.empresa, titulo: x.titulo, roles: rs });
      },
      aviso: 'Capítulo creado con sus pasos.',
      listo: function (r) { cargar(true, r && r.data && r.data.capitulo_id); }
    });
  }
  function formEditar(c) {
    U.formulario({
      titulo: 'Datos del capítulo', boton: 'Guardar', ancho: true,
      campos: '<div class="pc2-form-fila">' + U.campo('Número', '<input class="sx2-input" type="number" min="1" name="numero" required value="' + esc(c.numero) + '">') +
        U.campo('Duración', '<input class="sx2-input" name="duracion" placeholder="51:43" value="' + esc(c.duracion) + '">') + '</div>' +
        U.campo('Título', '<input class="sx2-input" name="titulo" maxlength="200" value="' + esc(c.titulo) + '">') +
        U.campo('Invitado', '<input class="sx2-input" name="invitado" required maxlength="160" value="' + esc(c.invitado) + '">') +
        '<div class="pc2-form-fila">' + U.campo('Cargo u oficio', '<input class="sx2-input" name="cargo" maxlength="160" value="' + esc(c.cargo) + '">') +
        U.campo('Empresa', '<input class="sx2-input" name="empresa" maxlength="160" value="' + esc(c.empresa) + '">') + '</div>' +
        U.campo('Enlace de YouTube', '<input class="sx2-input" name="youtube" value="' + esc(c.url) + '" placeholder="https://www.youtube.com/watch?v=…">', 'Al pegarlo y poner la fecha de publicación, el capítulo pasa a «Publicado».') +
        '<div class="pc2-form-fila">' + U.campo('Fecha de grabación', '<input class="sx2-input" type="date" name="fecha_grabacion" value="' + esc(c.fecha_grabacion) + '">') +
        U.campo('Fecha de publicación', '<input class="sx2-input" type="date" name="fecha_publicacion" value="' + esc(c.fecha_publicacion) + '">') + '</div>' +
        U.campo('Vistas', '<input class="sx2-input" type="number" min="0" name="vistas" value="' + (c.vistas == null ? '' : c.vistas) + '">', '«Actualizar vistas» en la portada las trae solas desde YouTube.') +
        U.campo('Descripción', '<textarea class="sx2-input" name="descripcion" rows="3" maxlength="1500">' + esc(c.descripcion) + '</textarea>'),
      enviar: function (x) {
        return api('podcastGuardarCapitulo', { capitulo_id: c.capitulo_id, numero: x.numero, titulo: x.titulo, invitado: x.invitado, cargo: x.cargo, empresa: x.empresa,
          youtube: x.youtube, fecha_grabacion: x.fecha_grabacion, fecha_publicacion: x.fecha_publicacion, duracion: x.duracion, vistas: x.vistas, descripcion: x.descripcion });
      },
      aviso: 'Guardado.',
      listo: function () { cargar(true, c.capitulo_id); }
    });
  }

  // --- Carga -----------------------------------------------------------------------------
  // reabrir: tras guardar, vuelve a pintar ese capítulo con los datos nuevos.
  function cargar(silencioso, reabrir) {
    var c = contenedor();
    if (!c) return Promise.resolve();
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina pc2">' + cabecera('') + U.esqueleto('kpis', 5) + U.esqueleto('tarjetas', 6) + '</div>';
    return api('podcastDatos', {}).then(function (r) {
      if (t !== turno_) return;
      if (!r || !r.ok) {
        if (silencioso && datos_) return;
        c.innerHTML = '<div class="sx2-pagina pc2">' + cabecera('') + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar el podcast',
          texto: (r && r.message) || 'Inténtalo de nuevo.', accion: U.boton({ texto: 'Reintentar', icono: 'tendencia', clase: 'js-pc-recargar' }) }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      var ir = reabrir || abierto_;
      if (ir && porId(ir)) {
        if (reabrir) abrir(ir);
        else if (window.SigsoCalidadMinutasV2 && SigsoCalidadMinutasV2.recargar && document.getElementById('podcast-mn2')) SigsoCalidadMinutasV2.recargar();
        return;
      }
      pintarPortada();
    });
  }

  document.addEventListener('click', function (ev) {
    var raiz = ev.target.closest && ev.target.closest('#podcast-v2');
    if (!raiz) return;
    var b = ev.target.closest('.js-pc-abrir, .js-pc-nuevo, .js-pc-editar, .js-pc-volver, .js-pc-seguimiento, .js-pc-vistas, .js-pc-recargar');
    if (!b) return;
    var id = b.getAttribute('data-id');
    if (b.classList.contains('js-pc-abrir')) abrir(id);
    else if (b.classList.contains('js-pc-nuevo')) formNuevo();
    else if (b.classList.contains('js-pc-editar')) { var c = porId(id); if (c) formEditar(c); }
    else if (b.classList.contains('js-pc-volver')) volverPortada();
    else if (b.classList.contains('js-pc-recargar')) cargar(false);
    else if (b.classList.contains('js-pc-seguimiento')) {
      b.disabled = true;
      api('podcastActivarSeguimiento', { capitulo_id: id }).then(function (r) {
        if (!r || !r.ok) { b.disabled = false; aviso((r && r.message) || 'No se pudo activar.', 'error'); return; }
        aviso('Seguimiento activado: ya puedes preparar la derivación.');
        cargar(true, id);
      });
    } else if (b.classList.contains('js-pc-vistas')) {
      b.disabled = true;
      api('podcastActualizarVistas', {}).then(function (r) {
        b.disabled = false;
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudieron traer las vistas.', 'error'); return; }
        var d = r.data || {};
        aviso(d.actualizados ? 'Vistas al día en ' + d.actualizados + ' de ' + d.total + ' capítulos.' : 'YouTube no respondió: se mantienen las vistas anotadas.', d.actualizados ? 'exito' : 'alerta');
        cargar(true);
      });
    }
  });

  window.SigsoPodcast = {
    cargar: function () { abierto_ = ''; return cargar(false); },
    refrescar: function () { if (!abierto_) cargar(true); },
    abrir: abrir
  };
})();
