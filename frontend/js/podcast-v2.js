/**
 * podcast-v2.js — Podcast «Vida de Contratistas» (2026-12-05).
 *
 * Módulo aparte (decisión del dueño 05-12): todo lo del podcast vive aquí y nada
 * llega a Mi trabajo ni a Calidad.
 *   Capítulos       publicados (miniatura, vistas) y en preparación (avance, etapa, próximo paso).
 *   Lo mío         los pasos pendientes de quien entra, de todos los capítulos.
 *   Equipo          las personas del podcast, su cargo (editable) y qué funciones cumplen.
 *   Procedimiento   el estándar de punta a punta, en 5 etapas, y la lista «Todo listo para grabar».
 * Un capítulo: el episodio arriba y tres pestañas: Recorrido (los pasos con su
 * responsable y fecha), Todo listo para grabar y Derivación y notas (la minuta
 * del capítulo, montada con SigsoCalidadMinutasV2.montar en modo incrustado).
 * Lo ven ADM, gerencia, el equipo del podcast y quienes tienen el módulo `podcast`.
 */
(function () {
  'use strict';

  var U = UIv2;
  var esc = U.esc;
  var datos_ = null, turno_ = 0, vista_ = 'capitulos', abierto_ = '', pestana_ = 'recorrido';
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var ESTADO = { PUBLICADO: ['Publicado', 'ok'], GRABADO: ['Grabado, por publicar', 'alerta'], PREPARACION: ['En preparación', 'primario'] };
  var RESULTADO = { abierta: ['Oportunidad abierta', 'alerta'], ganada: ['Ganada', 'ok'], perdida: ['Perdida', 'neutro'], sin_interes: ['Sin interés', 'neutro'] };
  var VISTAS = [
    { id: 'capitulos', texto: 'Capítulos', icono: 'megafono' },
    { id: 'mio', texto: 'Lo mío', icono: 'check' },
    { id: 'equipo', texto: 'Equipo', icono: 'equipo' },
    { id: 'procedimiento', texto: 'Procedimiento', icono: 'documento' }
  ];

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
  function fechaCorta(iso) {
    if (!iso) return 'sin fecha';
    var d = new Date(iso + 'T12:00:00');
    return DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MESES[d.getMonth()];
  }
  function miles(n) { return n == null ? '—' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function miniatura(id) { return 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/mqdefault.jpg'; }
  function porId(id) { return ((datos_ && datos_.capitulos) || []).filter(function (c) { return c.capitulo_id === id; })[0]; }
  function etapaNombre(clave) { var e = ((datos_ && datos_.etapas) || []).filter(function (x) { return x.clave === clave; })[0]; return e ? e.nombre : ''; }
  function funcionNombre(clave) { var f = ((datos_ && datos_.funciones) || []).filter(function (x) { return x.clave === clave; })[0]; return f ? f.nombre : clave; }
  function quienesHacen(funcion) {
    return ((datos_ && datos_.equipo) || []).filter(function (m) { return m.funciones.indexOf(funcion) !== -1; }).map(function (m) { return m.nombre; });
  }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function conservarScroll(fn) { var y = window.scrollY; fn(); window.scrollTo(0, y); }

  // --- marco del módulo -------------------------------------------------------------------
  function cabecera(acciones) {
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Podcast</span>' +
      '<h1>Vida de Contratistas</h1><span class="sx2-tenue" style="font-size:.875rem">Historias de los que construyen Chile: capítulos, el procedimiento de cada uno y lo que se deriva a comercial.</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }
  function accionesPortada() {
    return '<a class="sx2-boton sx2-boton--fantasma" href="' + esc((datos_ && datos_.canal) || 'https://www.youtube.com/@VidadeContratistas') + '" target="_blank" rel="noopener">' + U.ico('enlace') + '<span>Ver canal</span></a>' +
      U.boton({ texto: 'Nuevo capítulo', icono: 'nueva', variante: 'primario', clase: 'js-pc-nuevo' });
  }
  function pestanas() {
    var nMio = (datos_ && datos_.mio || []).length;
    var ops = VISTAS.map(function (v) { return v.id === 'mio' && nMio ? { id: v.id, icono: v.icono, texto: v.texto + ' (' + nMio + ')' } : v; });
    return '<nav class="pc2-tabs sx2-entra">' + U.segmento(ops, vista_, 'js-pc-vista') + '</nav>';
  }
  function pintar() {
    var c = contenedor();
    if (!c || !datos_) return;
    if (abierto_ && porId(abierto_)) { pintarCapitulo(); return; }
    abierto_ = '';
    var cuerpo = vista_ === 'mio' ? vistaMio() : vista_ === 'equipo' ? vistaEquipo() : vista_ === 'procedimiento' ? vistaProcedimiento() : vistaCapitulos();
    c.innerHTML = '<div class="sx2-pagina pc2">' + cabecera(accionesPortada()) + pestanas() + cuerpo + '</div>';
    U.animar(c);
  }

  // --- Capítulos ---------------------------------------------------------------------------
  function kpis() {
    var r = datos_.resumen;
    return '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'megafono', tono: 'primario', etiqueta: 'Capítulos publicados', valor: r.publicados }) +
      U.kpi({ i: 1, icono: 'ojo', tono: 'neutro', etiqueta: 'Vistas totales', valor: miles(r.vistas), unidad: r.vistas_al ? 'al ' + fechaTxt(r.vistas_al) : '' }) +
      U.kpi({ i: 2, icono: 'calendario', tono: r.en_curso ? 'alerta' : 'neutro', etiqueta: 'En preparación', valor: r.en_curso }) +
      U.kpi({ i: 3, icono: 'alerta', tono: r.atrasados ? 'critico' : 'ok', etiqueta: 'Pasos atrasados', valor: r.atrasados }) +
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
        (c.derivacion || (c.avance && c.avance.vencidos) ? '<span class="pc2-ep__badges">' + badgeDerivacion(c) +
          (c.avance && c.avance.vencidos ? U.badge(plural(c.avance.vencidos, 'paso atrasado', 'pasos atrasados'), 'critico') : '') + '</span>' : '') +
      '</span></button>';
  }
  function tarjetaPreparacion(c, i) {
    var a = c.avance;
    var pr = a && a.proximo;
    var quien = [c.cargo, c.empresa].filter(Boolean).join(' · ');
    return '<button type="button" class="pc2-prep sx2-entra js-pc-abrir" style="--i:' + i + '" data-id="' + esc(c.capitulo_id) + '">' +
      '<span class="pc2-prep__cab"><span class="pc2-prep__cap">' + cap2(c.numero) + '</span>' + U.badge(ESTADO[c.estado][0], ESTADO[c.estado][1]) + '</span>' +
      '<span class="pc2-ep__titulo">' + esc(c.invitado) + '</span>' +
      (quien ? '<span class="sx2-tenue pc2-prep__quien">' + esc(quien) + '</span>' : '') +
      '<span class="pc2-prep__fecha">' + U.ico('calendario', 13) + ' Grabación ' + esc(c.fecha_grabacion ? fechaTxt(c.fecha_grabacion) : 'por definir') + '</span>' +
      (a ? '<span class="pc2-prep__avance"><span>Etapa: <b>' + esc(etapaNombre(a.etapa)) + '</b> · ' + a.hechos + ' de ' + a.total + ' pasos' +
        (a.vencidos ? ' · <b class="pc2-rojo">' + plural(a.vencidos, 'atrasado', 'atrasados') + '</b>' : '') + '</span>' + U.barra(a.pct, a.vencidos ? 'alerta' : 'primario') + '</span>' : '') +
      (pr ? '<span class="pc2-prep__prox' + (pr.vencido ? ' pc2-prep__prox--vencido' : '') + '"><b>Próximo:</b> ' + esc(pr.texto) +
        '<span class="sx2-tenue">' + esc([pr.responsable, pr.fecha ? fechaCorta(pr.fecha) : ''].filter(Boolean).join(' · ')) + (pr.vencido ? ' · atrasado' : '') + '</span></span>' : '') +
      '</button>';
  }
  function vistaCapitulos() {
    var caps = datos_.capitulos || [];
    var prep = caps.filter(function (x) { return x.estado !== 'PUBLICADO'; }).sort(function (a, b) { return a.numero - b.numero; });
    var pub = caps.filter(function (x) { return x.estado === 'PUBLICADO'; }).sort(function (a, b) { return b.numero - a.numero; });
    return kpis() +
      U.card({ i: 5, titulo: 'En preparación', icono: 'calendario', sub: prep.length ? plural(prep.length, 'capítulo', 'capítulos') : '',
        cuerpo: prep.length ? '<div class="pc2-preps">' + prep.map(tarjetaPreparacion).join('') + '</div>'
          : U.vacio({ icono: 'megafono', titulo: 'No hay capítulos en preparación', texto: 'Con «Nuevo capítulo» parte el procedimiento: cada paso con su responsable y su fecha, contada desde la grabación.',
            accion: U.boton({ texto: 'Nuevo capítulo', icono: 'nueva', variante: 'primario', clase: 'js-pc-nuevo' }) }) }) +
      U.card({ i: 6, titulo: 'Publicados', icono: 'megafono', sub: plural(pub.length, 'capítulo', 'capítulos') + ' en YouTube',
        accion: { texto: 'Actualizar vistas', clase: 'js-pc-vistas' },
        cuerpo: pub.length ? '<div class="pc2-eps">' + pub.map(tarjetaPublicado).join('') + '</div>' : U.vacio({ icono: 'megafono', titulo: 'Aún no hay capítulos publicados' }) });
  }

  // --- Lo mío ------------------------------------------------------------------------------
  function filaMio(p) {
    var solo = !!p.auto;
    return '<li class="pc2-mio__fila' + (p.vencido ? ' pc2-mio__fila--vencida' : '') + '">' +
      (solo ? '<span class="pc2-check pc2-check--auto" title="Se marca solo">' + U.ico('rayo', 14) + '</span>'
        : '<button type="button" class="pc2-check js-pc-paso" aria-label="Marcar hecho" data-cap="' + esc(p.capitulo_id) + '" data-clave="' + esc(p.clave) + '" data-hecho="1"></button>') +
      '<div class="pc2-mio__txt"><span>' + esc(p.texto) + '</span>' +
        '<span class="sx2-tenue"><button type="button" class="pc2-enlace js-pc-abrir" data-id="' + esc(p.capitulo_id) + '">' + cap2(p.numero) + ' · ' + esc(p.invitado) + '</button> · ' + esc(etapaNombre(p.etapa)) + (solo ? ' · se marca solo' : '') + '</span></div>' +
      '<span class="pc2-mio__fecha">' + esc(fechaCorta(p.fecha)) + (p.vencido ? '<b>Atrasado</b>' : '') + '</span></li>';
  }
  function vistaMio() {
    var L = datos_.mio || [];
    var yo = ((datos_.equipo || []).filter(function (m) { return m.email && m.email === datos_.yo; })[0]);
    var intro = yo ? '<p class="pc2-ayuda">Eres <b>' + esc(yo.cargo) + '</b> del podcast: ' + esc(yo.funciones.map(funcionNombre).join(', ') || 'sin funciones asignadas') + '. Estos son tus pasos pendientes de todos los capítulos.</p>'
      : '<p class="pc2-ayuda">No estás en el equipo del podcast con tu cuenta, así que no tienes pasos asignados. El equipo se ordena en la pestaña «Equipo».</p>';
    if (!L.length) return U.card({ cuerpo: intro + U.vacio({ icono: 'check', titulo: 'Nada pendiente', texto: 'Cuando haya un capítulo en preparación, aquí aparecen tus pasos con su fecha.' }) });
    var hoy = datos_.hoy, en7 = new Date(hoy + 'T12:00:00'); en7.setDate(en7.getDate() + 7);
    var lim = en7.toISOString().slice(0, 10);
    var grupos = [['Atrasados', L.filter(function (p) { return p.vencido; })], ['Esta semana', L.filter(function (p) { return !p.vencido && p.fecha && p.fecha <= lim; })],
      ['Más adelante', L.filter(function (p) { return !p.vencido && (!p.fecha || p.fecha > lim); })]];
    return U.card({ titulo: 'Mis pasos del podcast', icono: 'check', sub: plural(L.length, 'pendiente', 'pendientes'), cuerpo: intro +
      grupos.filter(function (g) { return g[1].length; }).map(function (g) { return '<h3 class="pc2-sub">' + g[0] + ' <span class="sx2-tenue">' + g[1].length + '</span></h3><ul class="pc2-mio">' + g[1].map(filaMio).join('') + '</ul>'; }).join('') });
  }

  // --- Equipo ------------------------------------------------------------------------------
  function iniciales(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (x) { return x[0]; }).join('').toUpperCase(); }
  function vistaEquipo() {
    var eq = datos_.equipo || [];
    var tarjetas = eq.map(function (m, i) {
      return '<article class="pc2-persona sx2-entra" style="--i:' + i + '"><span class="pc2-persona__av">' + esc(iniciales(m.nombre)) + '</span>' +
        '<div class="pc2-persona__txt"><b>' + esc(m.nombre) + '</b><span class="pc2-persona__cargo">' + esc(m.cargo) + '</span>' +
        '<span class="pc2-persona__fn">' + (m.funciones.length ? m.funciones.map(function (f) { return U.badge(funcionNombre(f), 'primario', true); }).join('') : U.badge('Sin funciones', 'neutro', true)) +
          (m.con_cuenta ? '' : U.badge('Sin cuenta en SIGSO', 'alerta', true)) + '</span>' +
        (m.descripcion ? '<span class="sx2-tenue pc2-persona__desc">' + esc(m.descripcion) + '</span>' : '') + '</div>' +
        U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar a ' + m.nombre, variante: 'fantasma', sm: true, clase: 'js-pc-miembro', datos: { id: m.miembro_id } }) + '</article>';
    }).join('');
    var fns = (datos_.funciones || []).map(function (f) {
      var q = quienesHacen(f.clave);
      return '<li><b>' + esc(f.nombre) + '</b> <span class="sx2-tenue">— ' + esc(f.ayuda) + '</span><span class="pc2-fn__quien' + (q.length ? '' : ' pc2-rojo') + '">' + esc(q.length ? q.join(' y ') : 'Nadie asignado') + '</span></li>';
    }).join('');
    return U.card({ titulo: 'Equipo del podcast', icono: 'equipo', sub: plural(eq.length, 'persona', 'personas'), accion: { texto: 'Agregar persona', clase: 'js-pc-miembro' },
        cuerpo: '<p class="pc2-ayuda">Cada paso del procedimiento es de una <b>función</b>, no de una persona: si cambia quién la cumple, se cambia aquí y todos los capítulos lo toman. Quien tiene cuenta ve sus pasos en «Lo mío».</p>' +
          '<div class="pc2-personas">' + tarjetas + '</div>' }) +
      U.card({ titulo: 'Funciones del procedimiento', icono: 'tareas', cuerpo: '<ul class="pc2-fns">' + fns + '</ul>' });
  }

  // --- Procedimiento -----------------------------------------------------------------------
  function vistaProcedimiento() {
    var pasos = datos_.procedimiento || [];
    var etapas = (datos_.etapas || []).map(function (e, i) {
      var ps = pasos.filter(function (p) { return p.etapa === e.clave; });
      return '<section class="pc2-etapa sx2-entra" style="--i:' + i + '"><header class="pc2-etapa__cab"><span class="pc2-etapa__n">' + (i + 1) + '</span><div><h3>' + esc(e.nombre) + '</h3><span class="sx2-tenue">' + esc(e.bajada) + '</span></div></header>' +
        '<ol class="pc2-proc">' + ps.map(function (p) {
          var q = quienesHacen(p.funcion);
          return '<li><span class="pc2-proc__cuando">' + esc(p.cuando) + '</span><div><span>' + esc(p.texto.replace(/(^| )a \{invitado\}/g, '$1al invitado').replace(/(^| )de \{invitado\}/g, '$1del invitado').replace(/\{invitado\}/g, 'el invitado').replace(/\{empresa_de\}/g, '')) + '</span>' +
            (p.detalle ? '<span class="sx2-tenue pc2-proc__det">' + esc(p.detalle) + '</span>' : '') + '</div>' +
            '<span class="pc2-proc__quien">' + esc(funcionNombre(p.funcion)) + '<b>' + esc(q.join(' y ') || 'Nadie asignado') + '</b></span></li>';
        }).join('') + '</ol></section>';
    }).join('');
    return U.card({ titulo: 'Procedimiento estándar', icono: 'documento', sub: plural(pasos.length, 'paso', 'pasos') + ' en 5 etapas',
        cuerpo: '<p class="pc2-ayuda">Del primer contacto con el invitado hasta la relación que sigue después del capítulo. Cada capítulo nuevo lo sigue completo; las fechas se cuentan desde el día de grabación y quién lo hace sale del Equipo.</p>' + etapas }) +
      U.card({ titulo: 'Todo listo para grabar', icono: 'check', sub: plural((datos_.lista_set || []).length, 'punto', 'puntos'), accion: { texto: 'Editar la lista', clase: 'js-pc-editar-lista' },
        cuerpo: '<p class="pc2-ayuda">Se revisa el día de grabación, antes de encender las cámaras. Se marca en cada capítulo (pestaña «Todo listo para grabar»).</p>' + listaAgrupada(null) });
  }
  function listaAgrupada(cap) {
    var items = datos_.lista_set || [];
    var grupos = [];
    items.forEach(function (it) { if (grupos.indexOf(it.grupo) === -1) grupos.push(it.grupo); });
    var marcas = cap ? cap.lista.marcas || {} : null;
    return '<div class="pc2-lista">' + grupos.map(function (g) {
      return '<div class="pc2-lista__grupo"><h4>' + esc(g) + '</h4><ul>' + items.filter(function (it) { return it.grupo === g; }).map(function (it) {
        if (!cap) return '<li><span class="pc2-punto"></span>' + esc(it.texto) + '</li>';
        var ok = !!marcas[it.id];
        return '<li><button type="button" class="pc2-check js-pc-lista' + (ok ? ' pc2-check--ok' : '') + '" aria-pressed="' + ok + '" data-item="' + esc(it.id) + '" data-hecho="' + (ok ? '' : '1') + '">' + (ok ? U.ico('check', 14) : '') + '</button>' +
          '<span class="' + (ok ? 'pc2-tachado' : '') + '">' + esc(it.texto) + '</span></li>';
      }).join('') + '</ul></div>';
    }).join('') + '</div>';
  }

  // --- Capítulo ----------------------------------------------------------------------------
  function bloqueEpisodio(c) {
    var quien = [c.cargo, c.empresa].filter(Boolean).join(' · ');
    var datos = [
      ['Estado', U.badge(ESTADO[c.estado][0], ESTADO[c.estado][1])],
      ['Grabación', esc(fechaTxt(c.fecha_grabacion) || 'por definir')],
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
  function filaPaso(p) {
    var resp = p.responsables.map(function (r) { return r.nombre; }).join(' y ') || 'Nadie en esta función';
    var marca = p.hecho_solo ? '<span class="pc2-check pc2-check--ok pc2-check--auto" title="Se marcó solo">' + U.ico('rayo', 14) + '</span>'
      : p.omitido ? '<span class="pc2-check pc2-check--omitido" title="No aplica">–</span>'
      : '<button type="button" class="pc2-check js-pc-paso' + (p.hecho ? ' pc2-check--ok' : '') + '" aria-pressed="' + p.hecho + '" aria-label="' + (p.hecho ? 'Marcar pendiente' : 'Marcar hecho') + '" data-clave="' + esc(p.clave) + '" data-hecho="' + (p.hecho ? '' : '1') + '">' + (p.hecho ? U.ico('check', 14) : '') + '</button>';
    var estado = p.hecho ? (p.hecho_solo ? 'Se marcó solo' : 'Hecho ' + fechaCorta(p.hecho_en)) : p.omitido ? 'No aplica' : p.vencido ? 'Atrasado' : '';
    return '<li class="pc2-paso' + (p.hecho ? ' pc2-paso--hecho' : '') + (p.vencido ? ' pc2-paso--vencido' : '') + (p.omitido ? ' pc2-paso--omitido' : '') + '">' + marca +
      '<div class="pc2-paso__txt"><span class="pc2-paso__texto">' + esc(p.texto) + '</span>' +
        '<span class="pc2-paso__meta">' + U.ico('persona', 12) + ' ' + esc(resp) + (p.asignado ? ' <span class="sx2-tenue">(cambiado)</span>' : '') +
          ' · ' + U.ico('calendario', 12) + ' ' + esc(p.fecha ? fechaCorta(p.fecha) : 'sin fecha') + (estado ? ' · <b>' + esc(estado) + '</b>' : '') + '</span>' +
        (p.detalle && !p.hecho ? '<span class="sx2-tenue pc2-paso__det">' + esc(p.detalle) + '</span>' : '') +
        (p.nota ? '<span class="pc2-paso__nota">' + U.ico('comentario', 12) + ' ' + esc(p.nota) + '</span>' : '') + '</div>' +
      U.boton({ soloIcono: true, icono: 'editar', titulo: 'Nota, responsable o no aplica', variante: 'fantasma', sm: true, clase: 'js-pc-paso-editar', datos: { clave: p.clave } }) + '</li>';
  }
  function recorrido(c) {
    var a = c.avance;
    var etapas = (datos_.etapas || []).map(function (e, i) {
      var ps = c.pasos.filter(function (p) { return p.etapa === e.clave; });
      var h = ps.filter(function (p) { return p.hecho || p.omitido; }).length;
      return '<section class="pc2-etapa' + (a.etapa === e.clave ? ' pc2-etapa--actual' : '') + '"><header class="pc2-etapa__cab"><span class="pc2-etapa__n' + (h === ps.length ? ' pc2-etapa__n--ok' : '') + '">' + (h === ps.length ? U.ico('check', 14) : (i + 1)) + '</span>' +
        '<div><h3>' + esc(e.nombre) + ' <span class="sx2-tenue">' + h + '/' + ps.length + '</span></h3><span class="sx2-tenue">' + esc(e.bajada) + '</span></div></header>' +
        '<ul class="pc2-pasos">' + ps.map(filaPaso).join('') + '</ul></section>';
    }).join('');
    return '<div class="pc2-avance"><div><b>' + a.hechos + ' de ' + a.total + ' pasos</b> · etapa actual: ' + esc(etapaNombre(a.etapa)) +
      (a.vencidos ? ' · <b class="pc2-rojo">' + plural(a.vencidos, 'atrasado', 'atrasados') + '</b>' : '') + (c.fecha_grabacion ? '' : ' · <b class="pc2-rojo">falta la fecha de grabación</b>') + '</div>' + U.barra(a.pct, a.vencidos ? 'alerta' : 'primario', true) + '</div>' + etapas;
  }
  function pintarCapitulo() {
    var c = porId(abierto_), el = contenedor();
    if (!c || !el) return;
    var conProc = !!c.pasos;
    if (!conProc && pestana_ !== 'derivacion') pestana_ = 'derivacion';
    var ops = conProc ? [{ id: 'recorrido', texto: 'Recorrido (' + c.avance.hechos + '/' + c.avance.total + ')', icono: 'tareas' },
      { id: 'lista', texto: 'Todo listo para grabar (' + c.lista.hechos + '/' + c.lista.total + ')', icono: 'check' }, { id: 'derivacion', texto: 'Derivación y notas', icono: 'derivar' }]
      : [{ id: 'derivacion', texto: 'Derivación y notas', icono: 'derivar' }];
    var cuerpo;
    if (pestana_ === 'recorrido') cuerpo = U.card({ cuerpo: recorrido(c) });
    else if (pestana_ === 'lista') cuerpo = U.card({ titulo: 'Todo listo para grabar', icono: 'check', sub: c.lista.hechos + ' de ' + c.lista.total,
      cuerpo: (c.lista.completa ? '<p class="pc2-listo">' + U.ico('check', 18) + ' Todo listo: se puede grabar.</p>' : '<p class="pc2-ayuda">Revisar el día de grabación, antes de encender las cámaras. Al completarla se marca solo el paso del recorrido.</p>') + listaAgrupada(c) });
    else cuerpo = (c.minuta_id ? '<div class="pc2-deriv js-pc-deriv"></div>'
      : U.card({ titulo: 'Derivación y notas', icono: 'derivar', cuerpo: '<p class="pc2-ayuda">' + (conProc ? '' : 'Este capítulo se grabó antes del procedimiento estándar, así que no tiene sus pasos. ') +
        'Aquí van la <b>derivación a comercial</b> (Word editable para enviar al equipo comercial), su resultado, la ficha del invitado y las notas.</p>' +
        U.boton({ texto: 'Activar derivación y notas', icono: 'derivar', variante: 'primario', clase: 'js-pc-seguimiento', datos: { id: c.capitulo_id } }) }));
    el.innerHTML = '<div class="sx2-pagina pc2">' +
      '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Podcast · Vida de Contratistas</span><h1>' + esc(cap2(c.numero) + ' · ' + c.invitado) + '</h1></div>' +
      '<div class="sx2-cabecera__acciones">' + U.boton({ texto: 'Capítulos', icono: 'izquierda', variante: 'fantasma', clase: 'js-pc-volver' }) + '</div></header>' +
      bloqueEpisodio(c) + '<nav class="pc2-tabs">' + U.segmento(ops, pestana_, 'js-pc-pestana') + '</nav>' + cuerpo + '</div>';
    U.animar(el);
    var dv = el.querySelector('.js-pc-deriv');
    if (dv && window.SigsoCalidadMinutasV2 && SigsoCalidadMinutasV2.montar) {
      SigsoCalidadMinutasV2.montar(dv, c.minuta_id, { incrustada: true, migas: 'Podcast', titulo: cap2(c.numero), textoVolver: 'Capítulos', volver: function () { cargar(true); } });
    }
  }
  function abrir(id, pestana) {
    if (!porId(id)) return;
    abierto_ = id;
    var c = porId(id);
    pestana_ = pestana || (c.pasos ? 'recorrido' : 'derivacion');
    window.scrollTo(0, 0);
    pintarCapitulo();
  }

  // --- Formularios -------------------------------------------------------------------------
  function formNuevo() {
    U.formulario({
      titulo: 'Nuevo capítulo', boton: 'Crear capítulo', ancho: true,
      campos: '<p class="pc2-ayuda">El capítulo sigue el procedimiento estándar completo: ' + plural((datos_.procedimiento || []).length, 'paso', 'pasos') + ' en 5 etapas, cada uno con su responsable según el Equipo y su fecha contada desde la grabación. Nada llega a Mi trabajo: se marcan aquí.</p>' +
        '<div class="pc2-form-fila">' + U.campo('Número', '<input class="sx2-input" type="number" min="1" name="numero" value="' + (datos_.siguiente_numero || '') + '">') +
        U.campo('Fecha de grabación', '<input class="sx2-input" type="date" name="fecha_grabacion">', 'Si aún no está, se pone después.') + '</div>' +
        U.campo('Invitado', '<input class="sx2-input" name="invitado" required maxlength="160" placeholder="Nombre y apellido">') +
        '<div class="pc2-form-fila">' + U.campo('Cargo u oficio', '<input class="sx2-input" name="cargo" maxlength="160">') +
        U.campo('Empresa', '<input class="sx2-input" name="empresa" maxlength="160">') + '</div>' +
        U.campo('Título tentativo', '<input class="sx2-input" name="titulo" maxlength="200" placeholder="Opcional: se puede poner al publicar">'),
      enviar: function (x) {
        if (!x.invitado) return Promise.resolve({ ok: false, message: 'Escribe el nombre del invitado.' });
        return api('podcastNuevoCapitulo', x);
      },
      aviso: 'Capítulo creado con su procedimiento.',
      listo: function (r) { cargar(true).then(function () { if (r && r.data) abrir(r.data.capitulo_id, 'recorrido'); }); }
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
        U.campo('Enlace de YouTube', '<input class="sx2-input" name="youtube" value="' + esc(c.url) + '" placeholder="https://www.youtube.com/watch?v=…">', 'Con el enlace y la fecha de publicación, el capítulo pasa a «Publicado» y el paso de publicar se marca solo.') +
        '<div class="pc2-form-fila">' + U.campo('Fecha de grabación', '<input class="sx2-input" type="date" name="fecha_grabacion" value="' + esc(c.fecha_grabacion) + '">', c.pasos ? 'Las fechas de los pasos se recalculan solas.' : '') +
        U.campo('Fecha de publicación', '<input class="sx2-input" type="date" name="fecha_publicacion" value="' + esc(c.fecha_publicacion) + '">') + '</div>' +
        U.campo('Vistas', '<input class="sx2-input" type="number" min="0" name="vistas" value="' + (c.vistas == null ? '' : c.vistas) + '">', '«Actualizar vistas» en Capítulos las trae solas desde YouTube.') +
        U.campo('Descripción', '<textarea class="sx2-input" name="descripcion" rows="3" maxlength="1500">' + esc(c.descripcion) + '</textarea>'),
      enviar: function (x) { x.capitulo_id = c.capitulo_id; return api('podcastGuardarCapitulo', x); },
      aviso: 'Guardado.', listo: function () { cargar(true); }
    });
  }
  function formPaso(c, p) {
    var eq = datos_.equipo || [];
    var ids = p.asignado ? p.responsables.map(function (r) { return r.miembro_id; }) : [];
    U.formulario({
      titulo: 'Paso del recorrido', subtitulo: esc(p.texto), boton: 'Guardar',
      campos: U.campo('Nota', '<textarea class="sx2-input" name="nota" rows="3" maxlength="600" placeholder="Lo que conviene que sepa el resto del equipo">' + esc(p.nota) + '</textarea>') +
        '<fieldset class="pc2-fieldset"><legend>¿Quién lo hace en este capítulo?</legend><p class="pc2-ayuda">Sin marcar a nadie, lo hace quien cumple la función «' + esc(funcionNombre(p.funcion)) + '» en el Equipo (' + esc(quienesHacen(p.funcion).join(' y ') || 'nadie') + ').</p>' +
          eq.map(function (m) { return '<label class="pc2-opcion"><input type="checkbox" name="miembro" value="' + esc(m.miembro_id) + '"' + (ids.indexOf(m.miembro_id) !== -1 ? ' checked' : '') + '> ' + esc(m.nombre) + ' <span class="sx2-tenue">· ' + esc(m.cargo) + '</span></label>'; }).join('') + '</fieldset>' +
        '<label class="pc2-opcion"><input type="checkbox" name="omitido" value="1"' + (p.omitido ? ' checked' : '') + '> No aplica en este capítulo</label>',
      enviar: function (x, form) {
        var sel = [].slice.call(form.querySelectorAll('input[name=miembro]:checked')).map(function (i) { return i.value; });
        return api('podcastMarcarPaso', { capitulo_id: c.capitulo_id, clave: p.clave, nota: x.nota, miembros: sel, omitido: !!form.querySelector('input[name=omitido]:checked') });
      },
      aviso: 'Guardado.', listo: function () { cargar(true); }
    });
  }
  function formMiembro(m) {
    var nuevo = !m;
    m = m || { nombre: '', email: '', cargo: '', funciones: [], descripcion: '' };
    U.formulario({
      titulo: nuevo ? 'Agregar persona al equipo' : 'Editar a ' + m.nombre, boton: 'Guardar',
      campos: U.campo('Cuenta en SIGSO', '<select class="sx2-select" name="email"><option value="">— Sin cuenta (solo el nombre) —</option>' + (datos_.personas || []).map(function (p) {
          return '<option value="' + esc(p.email) + '"' + (p.email === m.email ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') + '</select>', 'Con cuenta, la persona ve sus pasos en «Lo mío».') +
        U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="120" value="' + esc(m.nombre) + '" placeholder="Si eliges la cuenta, se toma su nombre">') +
        U.campo('Cargo', '<input class="sx2-input" name="cargo" required maxlength="120" value="' + esc(m.cargo) + '" placeholder="Ej.: Coordinadora del podcast">') +
        '<fieldset class="pc2-fieldset"><legend>Funciones que cumple</legend>' + (datos_.funciones || []).map(function (f) {
          return '<label class="pc2-opcion"><input type="checkbox" name="funcion" value="' + esc(f.clave) + '"' + (m.funciones.indexOf(f.clave) !== -1 ? ' checked' : '') + '> <b>' + esc(f.nombre) + '</b> <span class="sx2-tenue">— ' + esc(f.ayuda) + '</span></label>'; }).join('') + '</fieldset>' +
        U.campo('Descripción', '<textarea class="sx2-input" name="descripcion" rows="2" maxlength="400" placeholder="Opcional: qué hace en el podcast">' + esc(m.descripcion) + '</textarea>') +
        (nuevo ? '' : '<label class="pc2-opcion"><input type="checkbox" name="quitar" value="1"> Quitar del equipo</label>'),
      enviar: function (x, form) {
        if (x.quitar) return api('podcastGuardarMiembro', { miembro_id: m.miembro_id, quitar: true });
        var fns = [].slice.call(form.querySelectorAll('input[name=funcion]:checked')).map(function (i) { return i.value; });
        return api('podcastGuardarMiembro', { miembro_id: m.miembro_id || '', email: x.email, nombre: x.nombre, cargo: x.cargo, funciones: fns, descripcion: x.descripcion });
      },
      aviso: 'Equipo actualizado.', listo: function () { cargar(true); }
    });
  }
  function formLista() {
    var texto = (datos_.lista_set || []).map(function (it) { return it.grupo + ': ' + it.texto; }).join('\n');
    U.formulario({
      titulo: 'Editar «Todo listo para grabar»', boton: 'Guardar', ancho: true,
      campos: '<p class="pc2-ayuda">Un punto por línea, con su grupo antes de los dos puntos. Ej.: <i>Set: Televisor encendido con el logo</i>. Vale para todos los capítulos; lo ya marcado en un capítulo se mantiene si el punto sigue igual.</p>' +
        U.campo('Lista', '<textarea class="sx2-input" name="lista" rows="18">' + esc(texto) + '</textarea>'),
      enviar: function (x) {
        var previos = datos_.lista_set || [];
        var items = x.lista.split('\n').map(function (l) {
          l = l.trim(); if (!l) return null;
          var i = l.indexOf(':'); var grupo = i > 0 ? l.slice(0, i).trim() : 'Otros'; var t = i > 0 ? l.slice(i + 1).trim() : l;
          var antes = previos.filter(function (p) { return p.texto === t; })[0];
          return { id: antes ? antes.id : '', grupo: grupo, texto: t };
        }).filter(Boolean);
        return api('podcastGuardarLista', { items: items });
      },
      aviso: 'Lista guardada.', listo: function () { cargar(true); }
    });
  }

  // --- Carga -------------------------------------------------------------------------------
  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return Promise.resolve();
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina pc2">' + cabecera('') + U.esqueleto('kpis', 5) + U.esqueleto('tarjetas', 6) + '</div>';
    return api('podcastDatos', {}).then(function (r) {
      if (t !== turno_) return;
      if (!r || !r.ok) {
        if (silencioso && datos_) { aviso((r && r.message) || 'No se pudo actualizar.', 'error'); return; }
        c.innerHTML = '<div class="sx2-pagina pc2">' + cabecera('') + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar el podcast',
          texto: (r && r.message) || 'Inténtalo de nuevo.', accion: U.boton({ texto: 'Reintentar', icono: 'tendencia', clase: 'js-pc-recargar' }) }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      if (silencioso) conservarScroll(pintar); else pintar();
    });
  }
  function marcar(accion, d, boton) {
    if (boton) boton.disabled = true;
    return api(accion, d).then(function (r) {
      if (!r || !r.ok) { if (boton) boton.disabled = false; aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
      return cargar(true);
    });
  }

  document.addEventListener('click', function (ev) {
    var raiz = ev.target.closest && ev.target.closest('#podcast-v2');
    if (!raiz || ev.target.closest('#podcast-mn2')) return;
    var b = ev.target.closest('button');
    if (!b) return;
    var cl = b.classList, id = b.getAttribute('data-id');
    if (cl.contains('js-pc-vista')) { vista_ = id; abierto_ = ''; pintar(); }
    else if (cl.contains('js-pc-pestana')) { pestana_ = id; conservarScroll(pintarCapitulo); }
    else if (cl.contains('js-pc-abrir')) abrir(id);
    else if (cl.contains('js-pc-volver')) { abierto_ = ''; window.scrollTo(0, 0); pintar(); cargar(true); }
    else if (cl.contains('js-pc-nuevo')) formNuevo();
    else if (cl.contains('js-pc-editar')) { var c = porId(id); if (c) formEditar(c); }
    else if (cl.contains('js-pc-recargar')) cargar(false);
    else if (cl.contains('js-pc-miembro')) formMiembro(id ? (datos_.equipo || []).filter(function (m) { return m.miembro_id === id; })[0] : null);
    else if (cl.contains('js-pc-editar-lista')) formLista();
    else if (cl.contains('js-pc-paso')) {
      var cap = b.getAttribute('data-cap') || abierto_;
      marcar('podcastMarcarPaso', { capitulo_id: cap, clave: b.getAttribute('data-clave'), hecho: !!b.getAttribute('data-hecho') }, b);
    } else if (cl.contains('js-pc-paso-editar')) {
      var cc = porId(abierto_), clave = b.getAttribute('data-clave');
      var p = cc && (cc.pasos || []).filter(function (x) { return x.clave === clave; })[0];
      if (p) formPaso(cc, p);
    } else if (cl.contains('js-pc-lista')) marcar('podcastMarcarLista', { capitulo_id: abierto_, item: b.getAttribute('data-item'), hecho: !!b.getAttribute('data-hecho') }, b);
    else if (cl.contains('js-pc-seguimiento')) {
      marcar('podcastActivarSeguimiento', { capitulo_id: id }, b).then(function () { aviso('Listo: ya puedes preparar la derivación.'); });
    } else if (cl.contains('js-pc-vistas')) {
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
    refrescar: function () { if (!abierto_ && !document.querySelector('.sx2-drawer')) cargar(true); },
    abrir: abrir
  };
})();
