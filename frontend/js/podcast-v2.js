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
  var inv_ = null, filtroInv_ = 'RECIBIDA', cargandoInv_ = false, buscaInv_ = '';
  var tes_ = null, filtroTes_ = 'RECIBIDO', cargandoTes_ = false;
  var FILTROS_INV = [['RECIBIDA', 'Por revisar'], ['ENVIADA', 'Invitaciones enviadas'], ['EN_ESPERA', 'En espera'], ['APROBADA', 'Aprobadas'], ['DESCARTADA', 'Descartadas']];
  var TONO_INV = { RECIBIDA: 'alerta', ENVIADA: 'primario', EN_ESPERA: 'neutro', APROBADA: 'ok', DESCARTADA: 'neutro' };
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var ESTADO = { PUBLICADO: ['Publicado', 'ok'], GRABADO: ['Grabado, por publicar', 'alerta'], PREPARACION: ['En preparación', 'primario'] };
  var RESULTADO = { abierta: ['Oportunidad abierta', 'alerta'], ganada: ['Ganada', 'ok'], perdida: ['Perdida', 'neutro'], sin_interes: ['Sin interés', 'neutro'] };
  var VISTAS = [
    { id: 'capitulos', texto: 'Capítulos', icono: 'megafono' },
    { id: 'invitados', texto: 'Invitados', icono: 'persona' },
    { id: 'envios', texto: 'Envíos', icono: 'correo' },
    { id: 'testimonios', texto: 'Testimonios', icono: 'corazon' },
    { id: 'comercial', texto: 'Comercial', icono: 'maletin' },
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
  // Un instante ISO (UTC) como día de Chile (AAAA-MM-DD), para que «llegó» no muestre el día siguiente.
  function diaLocal(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso).slice(0, 10);
    return d.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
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
    return '<a class="sx2-boton sx2-boton--secundario" href="#/biblioteca/capitulos">' + U.ico('carpeta') + '<span>Material para publicar</span></a><a class="sx2-boton sx2-boton--fantasma" href="' + esc((datos_ && datos_.canal) || 'https://www.youtube.com/@VidadeContratistas') + '" target="_blank" rel="noopener">' + U.ico('enlace') + '<span>Ver canal</span></a>' +
      U.boton({ texto: 'Nuevo capítulo', icono: 'nueva', variante: 'primario', clase: 'js-pc-nuevo' });
  }
  function pestanas() {
    var nMio = (datos_ && datos_.mio || []).length + (datos_ && datos_.mio_prospectos || []).length;
    var nCom = (datos_ && datos_.comercial && datos_.comercial.totales && datos_.comercial.totales.vencidas) || 0;
    var nRev = (datos_ && datos_.resumen && datos_.resumen.por_revisar) || 0;
    var ops = VISTAS.map(function (v) {
      var nTes = (datos_ && datos_.resumen && datos_.resumen.testimonios_por_revisar) || 0;
      var n = v.id === 'mio' ? nMio : v.id === 'invitados' ? nRev : v.id === 'testimonios' ? nTes : v.id === 'comercial' ? nCom : 0;
      return n ? { id: v.id, icono: v.icono, texto: v.texto + ' (' + n + ')' } : v;
    });
    return '<nav class="pc2-tabs sx2-entra">' + U.segmento(ops, vista_, 'js-pc-vista') + '</nav>';
  }
  function pintar() {
    var c = contenedor();
    if (!c || !datos_) return;
    if (abierto_ && porId(abierto_)) { pintarCapitulo(); return; }
    abierto_ = '';
    var cuerpo = vista_ === 'mio' ? vistaMio() : vista_ === 'invitados' ? vistaInvitados() : vista_ === 'envios' ? vistaEnvios() : vista_ === 'testimonios' ? vistaTestimonios() : vista_ === 'comercial' ? vistaComercial() : vista_ === 'equipo' ? vistaEquipo() : vista_ === 'procedimiento' ? vistaProcedimiento() : vistaCapitulos();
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
  // Las próximas acciones de las fichas de prospecto que lleva quien entra (Comercial).
  function cardMisProspectos() {
    var P = datos_.mio_prospectos || [];
    if (!P.length) return '';
    return U.card({ titulo: 'Mis prospectos', icono: 'maletin', sub: plural(P.length, 'próxima acción', 'próximas acciones'), cuerpo: '<ul class="pc2-mio">' + P.map(function (p) {
      return '<li class="pc2-mio__fila' + (p.vencido ? ' pc2-mio__fila--vencida' : '') + '"><span class="pc2-check pc2-check--auto">' + U.ico('maletin', 14) + '</span>' +
        '<div class="pc2-mio__txt"><span>' + esc(p.texto) + '</span><span class="sx2-tenue"><button type="button" class="pc2-enlace js-pc-prospecto" data-id="' + esc(p.capitulo_id) + '">' + cap2(p.numero) + ' · ' + esc(p.invitado) + '</button> · ficha de prospecto</span></div>' +
        '<span class="pc2-mio__fecha">' + esc(fechaCorta(p.fecha)) + (p.vencido ? '<b>Atrasada</b>' : '') + '</span></li>';
    }).join('') + '</ul>' });
  }
  function vistaMio() {
    var L = datos_.mio || [];
    var yo = ((datos_.equipo || []).filter(function (m) { return m.email && m.email === datos_.yo; })[0]);
    var intro = yo ? '<p class="pc2-ayuda">Eres <b>' + esc(yo.cargo) + '</b> del podcast: ' + esc(yo.funciones.map(funcionNombre).join(', ') || 'sin funciones asignadas') + '. Estos son tus pasos pendientes de todos los capítulos.</p>'
      : '<p class="pc2-ayuda">No estás en el equipo del podcast con tu cuenta, así que no tienes pasos asignados. El equipo se ordena en la pestaña «Equipo».</p>';
    if (!L.length) return U.card({ cuerpo: intro + U.vacio({ icono: 'check', titulo: 'Nada pendiente', texto: 'Cuando haya un capítulo en preparación, aquí aparecen tus pasos con su fecha.' }) }) + cardMisProspectos();
    var hoy = datos_.hoy, en7 = new Date(hoy + 'T12:00:00'); en7.setDate(en7.getDate() + 7);
    var lim = en7.toISOString().slice(0, 10);
    var grupos = [['Atrasados', L.filter(function (p) { return p.vencido; })], ['Esta semana', L.filter(function (p) { return !p.vencido && p.fecha && p.fecha <= lim; })],
      ['Más adelante', L.filter(function (p) { return !p.vencido && (!p.fecha || p.fecha > lim); })]];
    return U.card({ titulo: 'Mis pasos del podcast', icono: 'check', sub: plural(L.length, 'pendiente', 'pendientes'), cuerpo: intro +
      grupos.filter(function (g) { return g[1].length; }).map(function (g) { return '<h3 class="pc2-sub">' + g[0] + ' <span class="sx2-tenue">' + g[1].length + '</span></h3><ul class="pc2-mio">' + g[1].map(filaMio).join('') + '</ul>'; }).join('') }) + cardMisProspectos();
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
        '<p><a class="sx2-enlace" href="#/biblioteca/capitulos:' + Number(c.numero) + '">Ver sus reels, portada y textos en Biblioteca</a></p>' +
        (c.descripcion ? '<p class="pc2-epi__desc">' + esc(c.descripcion) + '</p>' : '') +
        '<dl class="pc2-epi__datos">' + datos.map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + d[1] + '</dd></div>'; }).join('') + '</dl>' +
        '<div class="pc2-epi__acciones">' + U.boton({ texto: 'Editar datos del capítulo', icono: 'editar', variante: 'fantasma', sm: true, clase: 'js-pc-editar', datos: { id: c.capitulo_id } }) +
          (fichaPros(c.capitulo_id) ? U.boton({ texto: 'Ficha de prospecto · ' + nombreDe(com().estados, fichaPros(c.capitulo_id).estado), icono: 'maletin', variante: 'fantasma', sm: true, clase: 'js-pc-prospecto', datos: { id: c.capitulo_id } }) : '') +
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
    if (!conProc && pestana_ !== 'derivacion' && pestana_ !== 'testimonio') pestana_ = 'derivacion';
    var opTes = { id: 'testimonio', texto: 'Testimonio' + (c.testimonio && c.testimonio.estado === 'RECIBIDO' ? ' (por revisar)' : ''), icono: 'corazon' };
    var ops = conProc ? [{ id: 'recorrido', texto: 'Recorrido (' + c.avance.hechos + '/' + c.avance.total + ')', icono: 'tareas' },
      { id: 'invitado', texto: 'Ficha del invitado' + (c.invitacion && c.invitacion.estado === 'RECIBIDA' ? ' (por revisar)' : ''), icono: 'persona' },
      { id: 'lista', texto: 'Todo listo para grabar (' + c.lista.hechos + '/' + c.lista.total + ')', icono: 'check' }, { id: 'derivacion', texto: 'Derivación y notas', icono: 'derivar' }, opTes]
      : [{ id: 'derivacion', texto: 'Derivación y notas', icono: 'derivar' }, opTes];
    var cuerpo;
    if (pestana_ === 'recorrido') cuerpo = U.card({ cuerpo: recorrido(c) });
    else if (pestana_ === 'testimonio') cuerpo = tabTestimonio(c);
    else if (pestana_ === 'invitado') cuerpo = tabInvitado(c);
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

  // --- Invitados: formulario del invitado, revisión y filtro ------------------------------
  function enlaceFormulario(token) {
    // En producción se comparte el dominio corto (Cloudflare lo redirige a podcast.html y conserva ?i=).
    var base = location.hostname === 'sigso.ctrly.cl' ? 'https://podcast.ctrly.cl/' : location.origin + location.pathname.replace(/[^/]*$/, '') + 'podcast.html';
    return token ? base + '?i=' + encodeURIComponent(token) : base;
  }
  // «Ver como el invitado» no suma a las aperturas del enlace.
  function comoEquipo(url) { return /podcast\.(html|ctrly\.cl)/.test(url) ? url + (url.indexOf('?') === -1 ? '?' : '&') + 'ver=equipo' : url; }
  var MENSAJE_ABIERTO = '¿Trabajas en la construcción y tienes una historia que contar? Participa en Vida de Contratistas, el podcast de los que construyen Chile. Envíanos un audio de 1 a 2 minutos o completa el formulario: ';
  function usoEnlace(p) {
    if (p.enviado_en) return '';
    if (p.iniciado_en) return 'Empezó a responder';
    return p.visitas ? 'Abrió el enlace ' + (p.visitas === 1 ? '1 vez' : p.visitas + ' veces') : 'Aún no abre el enlace';
  }
  function urlRed(red, v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    var u = v.replace(/^@/, '');
    if (red === 'instagram') return 'https://www.instagram.com/' + encodeURIComponent(u) + '/';
    if (red === 'tiktok') return 'https://www.tiktok.com/@' + encodeURIComponent(u);
    return /\./.test(v) ? 'https://' + v : '';
  }
  var NOMBRE_RED = { instagram: 'Instagram', tiktok: 'TikTok', linkedin: 'LinkedIn', facebook: 'Facebook', web: 'Web' };
  function cargarInvitados() {
    if (cargandoInv_) return;
    cargandoInv_ = true;
    api('podcastInvitados', {}).then(function (r) {
      cargandoInv_ = false;
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudieron cargar los invitados.', 'error'); return; }
      inv_ = r.data;
      if (datos_ && datos_.resumen) datos_.resumen.por_revisar = inv_.por_revisar;
      if (vista_ === 'invitados' && !abierto_) conservarScroll(pintar);
    });
  }
  // Estrellas de la valoración del equipo (0 = sin valorar).
  function estrellas(n) {
    n = Number(n) || 0;
    if (!n) return '';
    var s = '';
    for (var k = 1; k <= 5; k++) s += k <= n ? '★' : '☆';
    return '<span class="pc2-estrellas" title="Valoración del equipo: ' + n + ' de 5">' + s + '</span>';
  }
  function haceDias(n) { return n === 0 ? 'hoy' : n === 1 ? 'hace 1 día' : 'hace ' + n + ' días'; }
  function primerNombre(n) { return String(n || '').split(/\s+/)[0] || ''; }
  // Recordatorio por WhatsApp: directo a su número si lo tenemos.
  function enlaceRecordatorio(p) {
    var num = String(p.telefono || '').replace(/\D/g, '');
    if (num.length === 9 && num[0] === '9') num = '56' + num;
    var txt = 'Hola ' + primerNombre(p.nombre) + ', te escribimos de Vida de Contratistas. Te recordamos la invitación al podcast: puedes responder con un audio de 1 a 2 minutos o con el formulario: ' + enlaceFormulario(p.token);
    return 'https://wa.me/' + (num.length >= 8 ? num : '') + '?text=' + encodeURIComponent(txt);
  }
  function filaInvitado(p, i) {
    var foto = p.foto_url ? '<img class="pc2-inv__foto" src="' + esc(p.foto_url) + '" alt="" loading="lazy">' : '<span class="pc2-inv__foto pc2-inv__foto--ini">' + esc(iniciales(p.nombre)) + '</span>';
    var sub = [p.cargo, p.empresa].filter(Boolean).join(' · ');
    var marcas = (p.origen === 'ABIERTA' ? U.badge('Postulación abierta', 'neutro', true) : '') +
      (p.capitulo_numero ? U.badge(cap2(p.capitulo_numero), 'primario', true) : '') +
      (p.sin_respuesta ? U.badge('Sin respuesta ' + haceDias(p.dias_esperando), 'alerta', true) : '') +
      (p.referido_por ? U.badge('Referido por ' + p.referido_por, 'neutro', true) : '') +
      (p.modo === 'audio' ? U.badge('Solo audio', 'primario', true) : p.modo === 'llamada' ? U.badge('Pide que lo llamen', 'alerta', true) : '') +
      (p.estado === 'ENVIADA' ? U.badge(usoEnlace(p), p.iniciado_en || p.visitas ? 'ok' : 'neutro', true) : '') +
      (p.foto_baja ? U.badge('Foto pequeña', 'alerta', true) : '') +
      (p.etiquetas || []).map(function (e) { return U.badge(e, e === 'Falta información' ? 'alerta' : 'ok', true); }).join('');
    var cuando = p.enviado_en ? 'Llegó ' + fechaCorta(diaLocal(p.enviado_en)) : p.estado === 'ENVIADA' ? 'Enviada ' + haceDias(p.dias_esperando) : 'Creada ' + fechaCorta(diaLocal(p.fecha_creacion));
    return '<button type="button" class="pc2-inv sx2-entra js-pc-postulacion" style="--i:' + i + '" data-id="' + esc(p.postulacion_id) + '">' + foto +
      '<span class="pc2-inv__txt"><strong>' + esc(p.nombre || 'Sin nombre') + ' ' + estrellas(p.valoracion) + '</strong><span class="sx2-tenue">' + esc(sub || p.rubro || '—') + (sub && p.rubro ? ' · ' + esc(p.rubro) : '') + '</span>' +
      (marcas ? '<span class="pc2-inv__marcas">' + marcas + '</span>' : '') + '</span>' +
      '<span class="pc2-inv__cuando sx2-tenue">' + esc(cuando) + '</span></button>';
  }
  function normaliza(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function invitadosVisibles() {
    var q = normaliza(buscaInv_).trim();
    return ((inv_ && inv_.postulaciones) || []).filter(function (p) {
      if (q) return normaliza([p.nombre, p.cargo, p.empresa, p.rubro, p.comuna, p.temas, (p.etiquetas || []).join(' '), p.referido_por].join(' ')).indexOf(q) !== -1;
      return p.estado === filtroInv_;
    });
  }
  function listaInvitados() {
    var vis = invitadosVisibles();
    var vacioTxt = { RECIBIDA: 'Cuando un invitado envíe su formulario aparece aquí para revisarlo.', ENVIADA: 'Las invitaciones que aún no se completan.', EN_ESPERA: 'Nadie en espera.', APROBADA: 'Todavía no se aprueba a nadie.', DESCARTADA: 'Nada descartado.' };
    if (buscaInv_.trim()) {
      return vis.length ? '<p class="pc2-ayuda">' + plural(vis.length, 'resultado', 'resultados') + ' en todos los estados.</p><div class="pc2-invs">' + vis.map(filaInvitado).join('') + '</div>'
        : U.vacio({ icono: 'persona', titulo: 'Sin resultados', texto: 'Nadie coincide con «' + buscaInv_.trim() + '».' });
    }
    var aviso = filtroInv_ === 'ENVIADA' && inv_.indicadores && inv_.indicadores.sin_respuesta
      ? '<p class="pc2-recordar">' + U.ico('reloj') + ' ' + plural(inv_.indicadores.sin_respuesta, 'invitación lleva', 'invitaciones llevan') + ' ' + inv_.dias_sin_respuesta + ' días o más sin respuesta. Ábrela para enviarle un recordatorio por WhatsApp.</p>' : '';
    return vis.length ? aviso + '<div class="pc2-invs">' + vis.map(filaInvitado).join('') + '</div>'
      : U.vacio({ icono: 'persona', titulo: 'Sin invitados aquí', texto: vacioTxt[filtroInv_] });
  }
  function kpisInvitados() {
    var k = inv_.indicadores || {};
    var tasa = k.invitaciones ? Math.round(100 * (k.respondidas_inv || 0) / k.invitaciones) : null;
    return '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'alerta', tono: k.por_revisar ? 'alerta' : 'ok', etiqueta: 'Por revisar', valor: k.por_revisar || 0 }) +
      U.kpi({ i: 1, icono: 'reloj', tono: k.sin_respuesta ? 'critico' : 'neutro', etiqueta: 'Esperando respuesta', valor: k.esperando || 0, unidad: k.sin_respuesta ? k.sin_respuesta + ' sin respuesta' : '' }) +
      U.kpi({ i: 5, icono: 'ojo', tono: 'neutro', etiqueta: 'Abrieron su invitación', valor: k.abiertas_inv || 0, unidad: 'de ' + (k.invitaciones || 0) + ' · ' + (k.iniciadas_inv || 0) + ' empezaron' }) +
      U.kpi({ i: 2, icono: 'check', tono: 'ok', etiqueta: 'Aprobados', valor: k.aprobadas || 0 }) +
      U.kpi({ i: 3, icono: 'documento', tono: 'primario', etiqueta: 'Formularios recibidos', valor: k.respondidas || 0, unidad: tasa != null ? Math.min(tasa, 100) + '% de las invitaciones' : '' }) +
      U.kpi({ i: 4, icono: 'equipo', tono: k.referidos ? 'ok' : 'neutro', etiqueta: 'Llegaron por referido', valor: k.referidos || 0 }) +
      '</div>';
  }
  function vistaInvitados() {
    if (!inv_) { cargarInvitados(); return U.esqueleto('tarjetas', 3); }
    var L = inv_.postulaciones || [];
    var ops = FILTROS_INV.map(function (f) {
      var n = L.filter(function (p) { return p.estado === f[0]; }).length;
      return { id: f[0], texto: f[1] + (n ? ' (' + n + ')' : '') };
    });
    var lista = '<div class="pc2-inv-busca"><input class="sx2-input js-pc-busca-inv" type="search" placeholder="Buscar por nombre, empresa, rubro, comuna, tema o etiqueta…" value="' + esc(buscaInv_) + '" aria-label="Buscar invitados"></div>' +
      '<div id="pc2-inv-lista">' + listaInvitados() + '</div>';
    var abierta = !!inv_.abierta;
    var uso = inv_.uso_abierta || {}, urlAb = enlaceFormulario('');
    var publica = '<div class="pc2-abierta">' +
      '<div><strong>Postulación abierta: ' + (abierta ? 'activada' : 'desactivada') + '</strong><p class="pc2-ayuda">' +
      (abierta ? 'Cualquiera con el enlace general puede postular para ser invitado; llega aquí a «Por revisar».' : 'Por ahora solo responden quienes reciben una invitación personal. Cuando el podcast crezca, se activa para recibir postulaciones.') + '</p>' +
      (abierta ? '<code class="pc2-enlace-caja">' + esc(urlAb) + '</code><p class="pc2-ayuda">' + plural(uso.visitas || 0, 'apertura', 'aperturas') + ' · ' + plural(uso.iniciados || 0, 'empezó', 'empezaron') + ' a responder · ' + plural(uso.enviados || 0, 'enviado', 'enviados') + '</p>' +
        '<div class="pc2-enlace-inv__acc">' + botonesCompartir({ url: urlAb, asunto: '¿Quieres participar en Vida de Contratistas?', wsp: 'https://wa.me/?text=' + encodeURIComponent(MENSAJE_ABIERTO + urlAb), mensaje: MENSAJE_ABIERTO + urlAb }) + '</div>' : '') + '</div>' +
      '<div class="pc2-abierta__acc">' +
      U.boton({ texto: abierta ? 'Desactivar' : 'Activar', variante: abierta ? 'fantasma' : 'secundario', sm: true, clase: 'js-pc-abierta' }) + '</div></div>';
    return kpisInvitados() + U.card({ titulo: 'Formulario del invitado', icono: 'persona',
      accion: { texto: 'Invitar a alguien', clase: 'js-pc-invitar' },
      cuerpo: '<p class="pc2-ayuda">El invitado responde desde su enlace: con un audio de presentación de 1 a 2 minutos, o con el formulario completo (datos, temas, foto para la portada, logo y redes). Aquí se revisa y se filtra.</p>' +
        '<nav class="pc2-tabs' + (buscaInv_.trim() ? ' pc2-tabs--apagado' : '') + '">' + U.segmento(ops, filtroInv_, 'js-pc-filtro-inv') + '</nav>' + lista }) +
      U.card({ titulo: 'Invitación por correo', icono: 'correo', accion: { texto: 'Ir a Envíos', clase: 'js-pc-correo' },
        cuerpo: '<p class="pc2-ayuda">Manda el correo de «Vida de Contratistas» desde <b>podcast@ctrly.cl</b>, con el botón a podcast.ctrly.cl. Desde «Envíos» se manda a muchas personas a la vez y se ve quién abrió su enlace y quién respondió.</p>' }) +
      U.card({ cuerpo: publica });
  }
  // La ficha que mandó el invitado: se usa en el panel de revisión y en el capítulo.
  function fichaInvitado(p) {
    var redes = Object.keys(p.redes || {}).map(function (k) {
      var u = urlRed(k, p.redes[k]);
      return '<li><b>' + esc(NOMBRE_RED[k] || k) + '</b> ' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(p.redes[k]) + '</a>' : esc(p.redes[k])) + '</li>';
    }).join('');
    var imgs = '<div class="pc2-ficha__imgs">' +
      (p.foto_url ? '<figure><a href="' + esc(p.foto_url) + '" target="_blank" rel="noopener"><img src="' + esc(p.foto_url) + '" alt="Foto de ' + esc(p.nombre) + '"></a>' +
        '<figcaption>Foto' + (p.foto_dims ? ' · ' + esc(p.foto_dims.replace('x', '×')) : '') + (p.foto_baja ? ' · ' + U.badge('pequeña para portada', 'alerta', true) : '') +
        ' · <a href="' + esc(p.foto_url) + '" target="_blank" rel="noopener" download>Descargar</a></figcaption></figure>' : '<figure class="pc2-ficha__sin">Sin foto</figure>') +
      (p.logo_url ? '<figure class="pc2-ficha__logo"><a href="' + esc(p.logo_url) + '" target="_blank" rel="noopener"><img src="' + esc(p.logo_url) + '" alt="Logo"></a>' +
        '<figcaption>Logo · <a href="' + esc(p.logo_url) + '" target="_blank" rel="noopener" download>Descargar</a></figcaption></figure>' : '<figure class="pc2-ficha__sin">Sin logo</figure>') + '</div>';
    var datos = [['Cargo u oficio', p.cargo], ['Empresa', p.empresa], ['Rubro', p.rubro], ['Comuna', p.comuna], ['Años en la construcción', p.anios],
      ['Teléfono', p.telefono ? '<a href="tel:' + esc(p.telefono.replace(/\s+/g, '')) + '">' + esc(p.telefono) + '</a>' : ''],
      ['Correo', p.correo ? '<a href="mailto:' + esc(p.correo) + '">' + esc(p.correo) + '</a>' : ''], ['Cómo conoció el podcast', p.como_supo]]
      .filter(function (d) { return d[1]; }).map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + (/^</.test(d[1]) ? d[1] : esc(d[1])) + '</dd></div>'; }).join('');
    var textos = [['De qué quiere conversar', p.temas], ['Su historia', p.trayectoria], ['Una anécdota de obra', p.anecdota], ['Prefiere no tocar', p.no_tocar],
      ['Disponibilidad para grabar', p.disponibilidad], ['Su pregunta para el próximo invitado', p.pregunta_siguiente]]
      .filter(function (d) { return d[1]; }).map(function (d) { return '<h4>' + d[0] + '</h4><p>' + esc(d[1]) + '</p>'; }).join('');
    var refs = referidosDe(p);
    if (refs.length) {
      textos += '<h4>A quién nos recomienda invitar</h4><ul class="pc2-refs">' + refs.map(function (r, k) {
        return '<li><span><b>' + esc(r.nombre) + '</b>' + (r.contacto ? ' <span class="sx2-tenue">· ' + esc(r.contacto) + '</span>' : '') + '</span>' +
          (r.invitado ? U.badge('Ya invitado', 'ok', true) : U.boton({ texto: 'Invitar', icono: 'enlace', variante: 'fantasma', sm: true, clase: 'js-pc-invitar-ref', datos: { id: p.postulacion_id, n: String(k) } })) + '</li>';
      }).join('') + '</ul>';
    }
    var revision = (p.valoracion || (p.etiquetas || []).length || p.referido_por)
      ? '<div class="pc2-ficha__rev">' + (p.valoracion ? estrellas(p.valoracion) : '') +
        (p.etiquetas || []).map(function (e) { return U.badge(e, e === 'Falta información' ? 'alerta' : 'ok', true); }).join('') +
        (p.referido_por ? U.badge('Referido por ' + p.referido_por, 'neutro', true) : '') + '</div>' : '';
    var audio = p.audio_url ? '<h4>Audio de presentación</h4><audio class="pc2-tes__audio" src="' + esc(p.audio_url) + '" controls preload="metadata"></audio>' : '';
    if (p.modo === 'audio') {
      imgs = '';
      audio += '<p class="pc2-ayuda">Solo mandó su audio: faltan sus temas, la foto y la autorización de imagen. Si sigue adelante, envíale el enlace para completar el formulario.</p>';
    }
    if (p.modo === 'llamada') {
      imgs = '';
      audio = '<p class="pc2-ayuda"><b>Pidió que lo llamen' + (p.telefono ? ' al ' + esc(p.telefono) : '') + '.</b> Prefirió no grabar ni escribir: conversen por teléfono y, si sigue adelante, completen juntos el formulario con su enlace.</p>';
    }
    return '<div class="pc2-ficha">' + revision + audio + imgs + '<dl class="pc2-epi__datos">' + datos + '</dl>' +
      (redes ? '<h4>Redes</h4><ul class="pc2-ficha__redes">' + redes + '</ul>' : '') + textos +
      '<p class="pc2-ayuda">' + (p.autoriza_en ? 'Autorizó el uso de su imagen y voz el ' + esc(fechaTxt(diaLocal(p.autoriza_en))) + '. ' : '') +
      (p.envios > 1 ? 'Lo envió ' + p.envios + ' veces (vale la última). ' : '') +
      (p.revisado_en ? 'Revisado el ' + esc(fechaTxt(diaLocal(p.revisado_en))) + (p.nota_revision ? ': «' + esc(p.nota_revision) + '»' : '') + '.' : '') + '</p></div>';
  }
  // Los referidos llegan del formulario como líneas «Nombre — contacto».
  function referidosDe(p) {
    var ya = ((inv_ && inv_.postulaciones) || []).filter(function (x) { return x.referido_de === p.postulacion_id; }).map(function (x) { return normaliza(x.nombre); });
    return String(p.referidos || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var partes = l.split(/\s+[—–-]\s+/);
      var nombre = (partes.shift() || '').trim(), contacto = partes.join(' — ').trim();
      var solo = normaliza(nombre.split(',')[0]).trim();
      return { nombre: nombre, contacto: contacto, invitado: ya.some(function (n) { return n === solo || n === normaliza(nombre); }) };
    });
  }
  function invitarReferido(p, k) {
    var r = referidosDe(p)[k];
    if (!r) return;
    var tel = /^[+\d][\d\s()-]{6,}$/.test(r.contacto) ? r.contacto : '';
    // El formulario pide «Nombre y cargo»: «Pedro Rojas, capataz» se separa.
    var partes = r.nombre.split(/\s*,\s*/);
    formInvitar({ referido_de: p.postulacion_id, referido_por: p.nombre, nombre: partes[0], cargo: partes.slice(1).join(', '), telefono: tel, nota: tel ? '' : r.contacto });
  }

  // Portada sugerida: la foto del invitado con la marca del podcast, 1280×720 (miniatura de YouTube).
  function rutaRecurso(rel) {
    var css = document.querySelector('link[href*="podcast-v2.css"]');
    try { return new URL('../../' + rel, css ? css.href : location.href).href; } catch (e) { return rel; }
  }
  function cargarImg(src) {
    return new Promise(function (ok) {
      if (!src) return ok(null);
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () { ok(im); };
      im.onerror = function () { ok(null); };
      im.src = src;
    });
  }
  function lineas(ctx, texto, ancho, max) {
    var palabras = String(texto || '').split(/\s+/), L = [], act = '';
    palabras.forEach(function (w) {
      var prueba = act ? act + ' ' + w : w;
      if (ctx.measureText(prueba).width > ancho && act) { L.push(act); act = w; } else act = prueba;
    });
    if (act) L.push(act);
    return L.slice(0, max);
  }
  function portadaSugerida(p, boton) {
    if (boton) boton.disabled = true;
    var cap = p.capitulo_numero ? cap2(p.capitulo_numero) : (datos_ && datos_.siguiente_numero ? cap2(datos_.siguiente_numero) : '');
    Promise.all([cargarImg(p.foto_url), cargarImg(rutaRecurso('assets/podcast/logo-vdc.webp')), cargarImg(p.logo_url)]).then(function (imgs) {
      if (boton) boton.disabled = false;
      var foto = imgs[0], logo = imgs[1], logoEmp = imgs[2];
      if (!foto) { aviso('No se pudo cargar la foto del invitado.', 'error'); return; }
      var W = 1280, H = 720, c = document.createElement('canvas');
      c.width = W; c.height = H;
      var x = c.getContext('2d');
      x.fillStyle = '#111'; x.fillRect(0, 0, W, H);
      // Foto a la derecha, cubriendo 60 % del ancho, con el rostro arriba.
      var fx = W * 0.4, fw = W - fx, esc_ = Math.max(fw / foto.width, H / foto.height);
      var dw = foto.width * esc_, dh = foto.height * esc_;
      // La foto queda recortada a su mitad: no invade el lado del texto.
      x.save(); x.beginPath(); x.rect(fx, 0, fw, H); x.clip();
      x.drawImage(foto, fx + (fw - dw) / 2, Math.min(0, (H - dh) * 0.25), dw, dh);
      x.restore();
      var g = x.createLinearGradient(fx, 0, fx + 280, 0);
      g.addColorStop(0, '#111'); g.addColorStop(1, 'rgba(17,17,17,0)');
      x.fillStyle = g; x.fillRect(fx, 0, 280, H);
      // Franjas naranjas de obra, abajo y solo del lado del texto.
      var FR = 96;
      x.save(); x.beginPath(); x.rect(0, H - FR, fx, FR); x.clip();
      x.fillStyle = '#f26a1b'; x.globalAlpha = 0.9;
      for (var s = -FR; s < fx + FR; s += 44) { x.beginPath(); x.moveTo(s, H); x.lineTo(s + 22, H); x.lineTo(s + 22 + FR, H - FR); x.lineTo(s + FR, H - FR); x.closePath(); x.fill(); }
      x.restore(); x.globalAlpha = 1;
      if (logo) x.drawImage(logo, 56, 36, 150, 150);
      if (cap) { x.font = '700 30px "Archivo Black", Arial Black, sans-serif'; x.fillStyle = '#f26a1b'; x.fillText(cap, 230, 124); }
      // Nombre y cargo: el tamaño se ajusta para que entren entre el logo y las franjas.
      var ancho = fx - 90, tam = 76, nom, sub;
      do {
        x.font = '900 ' + tam + 'px "Archivo Black", Arial Black, sans-serif';
        nom = lineas(x, String(p.nombre || '').toUpperCase(), ancho, 3);
        x.font = '600 28px Arial, sans-serif';
        sub = lineas(x, [p.cargo, p.empresa].filter(Boolean).join(' · ').toUpperCase(), ancho, 2);
        var alto = nom.length * tam * 1.05 + 18 + sub.length * 36;
        tam -= 4;
      } while (alto > H - FR - 40 - 230 && tam > 40);
      tam += 4;
      var y = 230 + tam;
      x.fillStyle = '#fff'; x.font = '900 ' + tam + 'px "Archivo Black", Arial Black, sans-serif';
      nom.forEach(function (l) { x.fillText(l, 56, y); y += tam * 1.05; });
      y += 18 - tam * 1.05 + 36;
      x.font = '600 28px Arial, sans-serif'; x.fillStyle = '#f5d0b5';
      sub.forEach(function (l) { x.fillText(l, 56, y); y += 36; });
      if (logoEmp) {
        var lh = 70, lw = Math.min(200, logoEmp.width * lh / logoEmp.height);
        x.fillStyle = 'rgba(255,255,255,.92)'; x.fillRect(W - lw - 60, H - lh - 60, lw + 24, lh + 24);
        x.drawImage(logoEmp, W - lw - 48, H - lh - 48, lw, lh);
      }
      try {
        c.toBlob(function (b) {
          if (!b) { aviso('El navegador no permitió armar la portada.', 'error'); return; }
          var a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = 'portada-' + (cap ? cap.replace(' ', '') + '-' : '') + normaliza(p.nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
          aviso('Portada sugerida descargada. Es un borrador para el editor.');
        }, 'image/png');
      } catch (e) { aviso('El navegador no permitió armar la portada.', 'error'); }
    });
  }
  function accionesFicha(p) {
    return '<div class="pc2-ficha__acc">' +
      (p.foto_url ? U.boton({ texto: 'Portada sugerida (PNG)', icono: 'descargar', variante: 'secundario', sm: true, clase: 'js-pc-portada', datos: { id: p.postulacion_id } }) : '') +
      (p.enviado_en ? U.boton({ texto: 'Invitar a alguien que recomendó', icono: 'enlace', variante: 'fantasma', sm: true, clase: 'js-pc-invitar-de', datos: { id: p.postulacion_id } }) : '') +
      '</div>';
  }
  // Mandó solo su audio o pidió que lo llamen: el formulario completo viene después.
  function soloContacto(p) { return p.modo === 'audio' || p.modo === 'llamada'; }
  function cajaEnlace(p) {
    var url = enlaceFormulario(p.token);
    var wsp = p.modo === 'audio'
      ? 'Hola ' + primerNombre(p.nombre) + ', escuchamos tu audio, ¡gracias! Para preparar tu capítulo en Vida de Contratistas, completa este formulario (toma unos 10 minutos): ' + url
      : p.modo === 'llamada'
      ? 'Hola ' + primerNombre(p.nombre) + ', te escribimos de Vida de Contratistas, el podcast de los que construyen Chile. Nos pediste que te llamáramos: ¿a qué hora te acomoda? Si prefieres adelantar tus datos, aquí está el formulario: ' + url
      : 'Hola ' + primerNombre(p.nombre) + ', te invitamos a Vida de Contratistas, el podcast de los que construyen Chile. Cuéntanos de ti con un audio de 1 a 2 minutos o completando el formulario: ' + url;
    var num = String(p.telefono || '').replace(/\D/g, '');
    if (num.length === 9 && num[0] === '9') num = '56' + num;
    var esperando = p.estado === 'ENVIADA' && p.dias_esperando > 0;
    return '<div class="pc2-enlace-inv">' +
      (p.referido_por ? '<p class="pc2-ayuda">' + U.badge('Referido por ' + p.referido_por, 'neutro', true) + '</p>' : '') +
      (esperando ? '<p class="pc2-recordar">' + U.ico('reloj') + ' Enviada ' + haceDias(p.dias_esperando) + ' y aún no responde.' + (p.sin_respuesta ? ' Conviene un recordatorio.' : '') + '</p>' : '') +
      '<p class="pc2-ayuda">Envíale este enlace a <b>' + esc(p.nombre) + '</b>. Lo puede completar solo o con ayuda de alguien del podcast; al enviarlo llega a «Por revisar»' + (p.capitulo_id ? ' y el paso del recorrido se marca solo' : '') + '.</p>' +
      (p.estado === 'ENVIADA' ? '<p class="pc2-ayuda"><b>' + esc(usoEnlace(p)) + '</b>' + (p.ultima_visita_en ? ' · última vez el ' + esc(fechaTxt(diaLocal(p.ultima_visita_en))) : '') + '</p>' : '') +
      '<code class="pc2-enlace-caja">' + esc(url) + '</code><div class="pc2-enlace-inv__acc">' +
      botonesCompartir({ url: url, correo: p.correo, asunto: esperando ? 'Recordatorio: tu formulario de Vida de Contratistas' : 'Te invitamos a Vida de Contratistas',
        wsp: esperando ? enlaceRecordatorio(p) : 'https://wa.me/' + (num.length >= 8 ? num : '') + '?text=' + encodeURIComponent(wsp), textoWsp: esperando ? 'Recordar por WhatsApp' : '',
        mensaje: esperando ? decodeURIComponent(enlaceRecordatorio(p).split('?text=')[1]) : wsp }) + '</div>' +
      '<p class="pc2-ayuda">El enlace se ve con imagen y título al compartirlo por WhatsApp o correo.</p></div>';
  }
  function copiar(url, boton) {
    var ok = function () { aviso('Enlace copiado.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { window.prompt('Copia el enlace:', url); });
    else window.prompt('Copia el enlace:', url);
  }
  function postulacion(id) { return ((inv_ && inv_.postulaciones) || []).filter(function (p) { return p.postulacion_id === id; })[0]; }
  function refrescarTodo() { inv_ = null; return cargar(true).then(function () { cargarInvitados(); }); }
  function abrirPostulacion(p) {
    var revisable = p.estado === 'RECIBIDA' || p.estado === 'EN_ESPERA';
    var pie = '<span style="flex:1"></span>' +
      (p.estado === 'ENVIADA' ? U.boton({ texto: 'Anular invitación', icono: 'basura', variante: 'fantasma', clase: 'js-rev', datos: { estado: 'DESCARTADA' } }) : '') +
      (revisable ? U.boton({ texto: 'Descartar', variante: 'fantasma', clase: 'js-rev', datos: { estado: 'DESCARTADA' } }) : '') +
      (p.estado === 'RECIBIDA' ? U.boton({ texto: 'Valorar', variante: 'fantasma', clase: 'js-rev', datos: { estado: 'RECIBIDA' } }) + U.boton({ texto: 'En espera', icono: 'reloj', variante: 'fantasma', clase: 'js-rev', datos: { estado: 'EN_ESPERA' } }) : '') +
      (p.estado === 'DESCARTADA' && p.enviado_en || p.estado === 'APROBADA' && !p.capitulo_id ? U.boton({ texto: 'Volver a revisar', variante: 'fantasma', clase: 'js-rev', datos: { estado: 'RECIBIDA' } }) : '') +
      (revisable ? U.boton({ texto: p.capitulo_id ? 'Aprobar' : 'Aprobar y crear capítulo', icono: 'check', variante: 'primario', clase: 'js-rev', datos: { estado: 'APROBADA' } }) : '') +
      (p.capitulo_id ? U.boton({ texto: 'Ir al ' + cap2(p.capitulo_numero), icono: 'derecha', variante: 'secundario', clase: 'js-ir-cap' }) : '');
    var d = U.drawer({
      titulo: p.nombre || 'Invitado',
      subtitulo: '<span class="pc2-inv__marcas">' + U.badge(p.estado_txt, TONO_INV[p.estado] || 'neutro') + (p.origen === 'ABIERTA' ? U.badge('Postulación abierta', 'neutro', true) : '') + '</span>',
      cuerpo: p.estado === 'ENVIADA' ? cajaEnlace(p) : accionesFicha(p) + fichaInvitado(p) + (p.token && (revisable || soloContacto(p) && p.estado === 'APROBADA') ? '<details class="pc2-detalles"' + (soloContacto(p) ? ' open' : '') + '><summary>' + (soloContacto(p) ? 'Pedirle el formulario completo' : 'Enlace del formulario') + '</summary>' + cajaEnlace(p) + '</details>' : ''),
      pie: pie
    });
    d.el.classList.add('sx2-drawer--ancho');
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('js-pc-copiar')) copiar(b.getAttribute('data-url'), b);
      else if (b.classList.contains('js-pc-copiar-msj')) copiarTexto(b.getAttribute('data-msj'), 'Mensaje copiado: pégalo donde quieras.');
      else if (b.classList.contains('js-pc-portada')) portadaSugerida(p, b);
      else if (b.classList.contains('js-pc-invitar-ref')) { d.cerrar(true); invitarReferido(p, Number(b.getAttribute('data-n'))); }
      else if (b.classList.contains('js-pc-invitar-de')) { d.cerrar(true); formInvitar({ referido_de: p.postulacion_id, referido_por: p.nombre }); }
      else if (b.classList.contains('js-ir-cap')) { d.cerrar(true); abrir(p.capitulo_id, 'invitado'); }
      else if (b.classList.contains('js-rev')) { d.cerrar(true); formRevision(p, b.getAttribute('data-estado')); }
    });
  }
  function formRevision(p, estado) {
    var crear = estado === 'APROBADA' && !p.capitulo_id;
    // Valorar sin decidir todavía: mismo estado «Por revisar», solo estrellas, etiquetas y nota.
    var soloValorar = estado === 'RECIBIDA' && p.estado === 'RECIBIDA';
    var valorable = !!p.enviado_en && (estado === 'APROBADA' || estado === 'EN_ESPERA' || soloValorar);
    var titulos = { APROBADA: crear ? 'Aprobar y crear el capítulo' : 'Aprobar a ' + p.nombre, EN_ESPERA: 'Dejar en espera', DESCARTADA: p.estado === 'ENVIADA' ? 'Anular la invitación' : 'Descartar', RECIBIDA: soloValorar ? 'Valorar a ' + p.nombre : 'Volver a «Por revisar»' };
    var ayuda = { APROBADA: crear ? 'Se crea el capítulo con su procedimiento estándar y los datos que mandó.' : 'Se completan en el capítulo el cargo y la empresa que mandó, si faltaban. Su enlace queda cerrado.',
      EN_ESPERA: 'Para un próximo ciclo de capítulos. Su enlace queda cerrado.', DESCARTADA: 'El enlace deja de funcionar.', RECIBIDA: soloValorar ? 'Sigue en «Por revisar»: así el equipo deja su opinión antes de decidir.' : '' };
    U.formulario({
      titulo: titulos[estado], boton: titulos[estado].split(' ')[0] === 'Aprobar' ? 'Aprobar' : 'Guardar', ancho: crear,
      campos: (ayuda[estado] ? '<p class="pc2-ayuda">' + ayuda[estado] + '</p>' : '') +
        (crear ? '<div class="pc2-form-fila">' + U.campo('Número', '<input class="sx2-input" type="number" min="1" name="numero" value="' + (datos_.siguiente_numero || '') + '">') +
          U.campo('Fecha de grabación', '<input class="sx2-input" type="date" name="fecha_grabacion">', 'Si aún no está, se pone después.') + '</div>' : '') +
        (valorable ? U.campo('¿Qué tan buen invitado es?', '<div class="pc2-estrellas-in" role="radiogroup" aria-label="Valoración">' + [5, 4, 3, 2, 1].map(function (n) {
          return '<input type="radio" name="valoracion" id="pc2-val-' + n + '" value="' + n + '"' + (p.valoracion === n ? ' checked' : '') + '><label for="pc2-val-' + n + '" title="' + n + ' de 5">★</label>';
        }).join('') + '</div>', 'Para comparar invitados y elegir el orden de los capítulos.') +
          '<fieldset class="pc2-fieldset"><legend>Etiquetas</legend><div class="pc2-etiq-in">' + ((inv_ && inv_.etiquetas) || []).map(function (e) {
            return '<label class="pc2-opcion"><input type="checkbox" name="etiqueta" value="' + esc(e) + '"' + ((p.etiquetas || []).indexOf(e) !== -1 ? ' checked' : '') + '> ' + esc(e) + '</label>';
          }).join('') + '</div></fieldset>' : '') +
        U.campo('Nota de la revisión', '<textarea class="sx2-input" name="nota" rows="3" maxlength="1000" placeholder="Opcional: por qué, qué falta, qué temas tomar…">' + esc(p.nota_revision || '') + '</textarea>'),
      enviar: function (x, form) {
        var d = { postulacion_id: p.postulacion_id, estado: estado, nota: x.nota, crear_capitulo: crear, numero: x.numero, fecha_grabacion: x.fecha_grabacion };
        if (valorable) {
          if (x.valoracion) d.valoracion = Number(x.valoracion);
          d.etiquetas = [].slice.call(form.querySelectorAll('input[name=etiqueta]:checked')).map(function (i) { return i.value; });
        }
        return api('podcastRevisarPostulacion', d);
      },
      aviso: estado === 'APROBADA' ? (crear ? 'Aprobado: capítulo creado.' : 'Aprobado.') : 'Guardado.',
      listo: function (r) {
        refrescarTodo().then(function () { if (estado === 'APROBADA' && r && r.data && r.data.capitulo_id) abrir(r.data.capitulo_id, 'invitado'); });
      }
    });
  }
  function formInvitar(pre) {
    pre = pre || {};
    var val = function (k) { return pre[k] ? ' value="' + esc(pre[k]) + '"' : ''; };
    U.formulario({
      titulo: pre.referido_por ? 'Invitar a un referido de ' + primerNombre(pre.referido_por) : 'Invitar a alguien', boton: 'Crear enlace',
      campos: (pre.referido_por
        ? '<p class="pc2-ayuda">Queda registrado que llegó recomendado por <b>' + esc(pre.referido_por) + '</b>: así se ve la cadena de invitados y cuántos llegan por referido.' + (pre.nota ? ' Contacto que dejó: <b>' + esc(pre.nota) + '</b>.' : '') + '</p>'
        : '<p class="pc2-ayuda">Se crea un enlace personal al formulario del podcast. Si el invitado ya tiene capítulo, mejor envíalo desde el capítulo (pestaña «Ficha del invitado»): así queda ligado y el paso se marca solo.</p>') +
        U.campo('Nombre del invitado', '<input class="sx2-input" name="nombre" required maxlength="120"' + val('nombre') + '>') +
        '<div class="pc2-form-fila">' + U.campo('Cargo u oficio', '<input class="sx2-input" name="cargo" maxlength="120"' + val('cargo') + '>') + U.campo('Empresa', '<input class="sx2-input" name="empresa" maxlength="160">') + '</div>' +
        U.campo('Teléfono', '<input class="sx2-input" name="telefono" maxlength="40"' + val('telefono') + '>', 'Solo para el equipo; el invitado lo confirma en el formulario.'),
      enviar: function (x) {
        if (!x.nombre) return Promise.resolve({ ok: false, message: 'Escribe el nombre del invitado.' });
        if (pre.referido_de) x.referido_de = pre.referido_de;
        return api('podcastCrearInvitacion', x);
      },
      listo: function (r) {
        filtroInv_ = 'ENVIADA';
        inv_ = null;
        api('podcastInvitados', {}).then(function (rr) {
          if (rr && rr.ok) inv_ = rr.data;
          if (vista_ === 'invitados' && !abierto_) pintar();
          var p = postulacion(r.data && r.data.postulacion_id);
          if (p) abrirPostulacion(p);
        });
      }
    });
  }
  function enviarFormularioCapitulo(c, boton) {
    if (boton) boton.disabled = true;
    api('podcastCrearInvitacion', { capitulo_id: c.capitulo_id }).then(function (r) {
      if (!r || !r.ok) { if (boton) boton.disabled = false; aviso((r && r.message) || 'No se pudo crear el enlace.', 'error'); return; }
      inv_ = null;
      cargar(true).then(function () { pestana_ = 'invitado'; conservarScroll(pintarCapitulo); });
    });
  }
  function tabInvitado(c) {
    var a = c.pregunta_anterior;
    return (a ? U.card({ titulo: 'Pregunta del invitado anterior', icono: 'comentario', cuerpo: '<p>«' + esc(a.pregunta) + '»</p><p class="pc2-ayuda">La dejó ' + esc(a.invitado) + ' (' + cap2(a.numero) + ') para que Felipe se la haga a ' + esc(c.invitado || 'este invitado') + '.</p>' }) : '') + fichaDelCapitulo(c);
  }
  function fichaDelCapitulo(c) {
    var p = c.invitacion;
    if (!p) {
      return U.card({ titulo: 'Ficha del invitado', icono: 'persona', cuerpo: '<p class="pc2-ayuda">Envíale a ' + esc(c.invitado) + ' el formulario del podcast: sus datos, de qué quiere conversar, una foto buena para la portada, su logo y sus redes. ' +
        'Lo completa solo o con ayuda de alguien del podcast, y llega aquí para revisarlo.</p>' +
        U.boton({ texto: 'Enviar formulario', icono: 'enlace', variante: 'primario', clase: 'js-pc-invitar-cap', datos: { id: c.capitulo_id } }) });
    }
    if (p.estado === 'ENVIADA') {
      return U.card({ titulo: 'Ficha del invitado', icono: 'persona', sub: 'Esperando que la complete', cuerpo: cajaEnlace(p) });
    }
    var revisar = (p.estado === 'RECIBIDA' || p.estado === 'EN_ESPERA') ? U.boton({ texto: 'Revisar', icono: 'check', variante: 'primario', sm: true, clase: 'js-pc-postulacion', datos: { id: p.postulacion_id } }) : '';
    return U.card({ titulo: 'Ficha del invitado', icono: 'persona', sub: p.estado_txt,
      cuerpo: (revisar ? '<div class="pc2-epi__acciones" style="margin-bottom:12px">' + revisar + '</div>' : '') + accionesFicha(p) + fichaInvitado(p) +
        (soloContacto(p) && p.estado !== 'EN_ESPERA' ? cajaEnlace(p) : '') });
  }

  // --- Envíos: a quién se le escribe, en masa, y quién abrió, empezó o respondió (22-12) -----
  var env_ = null, cargandoEnv_ = false, filtroEnv_ = 'TODOS', buscaEnv_ = '', selEnv_ = {}, enviando_ = null, ultimoEnv_ = null, formatoEnv_ = 'diseno', revisando_ = false;
  var ESTADO_ENV = { POR_ENVIAR: ['Por enviar', 'primario'], ENVIADO: ['Sin abrir', 'neutro'], ABRIO: ['Abrió el enlace', 'alerta'], EMPEZO: ['Empezó a responder', 'alerta'],
    RESPONDIO: ['Respondió', 'ok'], FALLO: ['No se pudo enviar', 'critico'], REBOTO: ['No le llegó', 'critico'], NO_CONTACTAR: ['No contactar', 'neutro'], ANULADA: ['Anulada', 'neutro'] };
  var FILTROS_ENV = [['TODOS', 'Todos'], ['POR_ENVIAR', 'Por enviar'], ['ENVIADO', 'Sin abrir'], ['ABRIERON', 'Abrieron, sin responder'], ['RESPONDIO', 'Respondieron'], ['FALLO', 'Con problemas'], ['NO_CONTACTAR', 'No contactar']];
  var FORMA_RESP = { audio: 'con un audio', llamada: 'pidiendo que lo llamen', completo: 'con el formulario' };
  function enFiltroEnv(e, f) { return f === 'TODOS' || (f === 'ABRIERON' ? e.estado === 'ABRIO' || e.estado === 'EMPEZO' : f === 'FALLO' ? e.estado === 'FALLO' || e.estado === 'REBOTO' : e.estado === f); }
  function escribible(e) { return ['RESPONDIO', 'REBOTO', 'NO_CONTACTAR', 'ANULADA'].indexOf(e.estado) === -1; }
  function envio(correo) { return ((env_ && env_.envios) || []).filter(function (e) { return e.correo === correo; })[0]; }
  function momento(iso) {
    if (!iso) return '';
    var d = new Date(iso), dia = diaLocal(iso), hoy = diaLocal(new Date().toISOString());
    return (dia === hoy ? 'hoy' : 'el ' + fechaCorta(dia)) + ' a las ' + d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' });
  }
  function cargarEnvios() {
    if (cargandoEnv_) return cargandoEnv_;
    return (cargandoEnv_ = api('podcastEnvios', {}).then(function (r) {
      cargandoEnv_ = false;
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudieron cargar los envíos.', 'error'); return; }
      env_ = r.data;
      Object.keys(selEnv_).forEach(function (c) { var e = envio(c); if (!e || !escribible(e)) delete selEnv_[c]; });
      if (vista_ === 'envios' && !abierto_) conservarScroll(pintar);
    }));
  }
  // Pregunta por los correos recién enviados: si llegaron o la dirección los devolvió.
  function revisarEntregas() {
    if (revisando_) return;
    revisando_ = true;
    var hubo = 0, vueltas = 0;
    var fin = function () { revisando_ = false; if (hubo && !enviando_) cargarEnvios(); };
    var paso = function (desde) {
      return api('podcastRevisarEntregas', { desde: desde }).then(function (r) {
        if (!r || !r.ok || !r.data.disponible) return fin();
        hubo += r.data.cambios;
        return r.data.pendientes && ++vueltas < 20 ? paso(r.data.siguiente) : fin();
      });
    };
    paso(0);
  }
  function enviosVisibles() {
    var q = normaliza(buscaEnv_).trim();
    return ((env_ && env_.envios) || []).filter(function (e) {
      return q ? normaliza([e.nombre, e.empresa, e.correo].join(' ')).indexOf(q) !== -1 : enFiltroEnv(e, filtroEnv_);
    });
  }
  function detalleEnvio(e) {
    if (e.estado === 'NO_CONTACTAR') return 'No se le escribe más';
    if (e.respondio_en) return 'Respondió ' + (FORMA_RESP[e.modo] || '') + ' ' + momento(e.respondio_en);
    if (e.visitas) return e.visitas > 1 ? 'Abrió ' + e.visitas + ' veces, la última ' + momento(e.ultima_visita_en) : 'Abrió 1 vez, ' + momento(e.ultima_visita_en);
    if (e.estado === 'REBOTO') return 'La dirección devolvió el correo: revisa cómo está escrita';
    if (!e.envios) return e.fallo ? 'Revisa el correo o vuelve a intentar' : 'Aún no se le escribe';
    return (e.entregado ? 'Entregado ' : 'Enviado ') + momento(e.ultimo_envio_en) + (e.envios > 1 ? ', ' + e.envios + ' correos' : '') + (e.sin_seguimiento ? ' (sin seguimiento)' : '');
  }
  function insigniaEnvio(e) {
    return e.sin_seguimiento && e.estado === 'ENVIADO' ? U.badge('Enviado', 'neutro', true) : U.badge(ESTADO_ENV[e.estado][0], ESTADO_ENV[e.estado][1], true);
  }
  function filaEnvio(e) {
    return '<li class="pc2-env' + (selEnv_[e.correo] ? ' pc2-env--sel' : '') + '">' +
      '<label class="pc2-env__check"><input type="checkbox" class="js-env-sel" value="' + esc(e.correo) + '"' + (selEnv_[e.correo] ? ' checked' : '') + (escribible(e) && !enviando_ ? '' : ' disabled') + ' aria-label="Elegir a ' + esc(e.nombre || e.correo) + '"></label>' +
      '<button type="button" class="pc2-env__fila js-env-abrir" data-id="' + esc(e.correo) + '">' +
      '<span class="pc2-env__quien"><strong>' + esc(e.nombre || e.correo) + '</strong><span class="sx2-tenue">' + esc([e.empresa, e.nombre ? e.correo : ''].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="pc2-env__estado">' + insigniaEnvio(e) + '</span><span class="pc2-env__detalle sx2-tenue">' + esc(detalleEnvio(e)) + '</span></button></li>';
  }
  function barraEnvios() {
    if (enviando_) {
      var pct = Math.round(100 * enviando_.hechos / enviando_.total);
      return '<div class="pc2-env-barra" role="status"><span class="pc2-env-barra__txt"><b>Enviando ' + enviando_.hechos + ' de ' + enviando_.total + '</b> Deja esta página abierta hasta que termine.</span>' +
        '<span class="pc2-env-barra__avance"><i style="width:' + pct + '%"></i></span></div>';
    }
    var elegibles = enviosVisibles().filter(escribible);
    var sel = Object.keys(selEnv_).map(envio).filter(Boolean), n = sel.length;
    var todos = elegibles.length > 0 && elegibles.every(function (e) { return selEnv_[e.correo]; });
    var ningunoEscrito = sel.every(function (e) { return !e.envios; }), yaEscritos = n && sel.every(function (e) { return e.envios > 0; });
    return '<div class="pc2-env-barra"><label class="pc2-env-barra__todos"><input type="checkbox" class="js-env-todos"' + (todos ? ' checked' : '') + (elegibles.length ? '' : ' disabled') + '> ' +
      (n ? '<b>' + plural(n, 'persona elegida', 'personas elegidas') + '</b>' : 'Elegir ' + (elegibles.length === 1 ? 'a 1 persona' : 'a las ' + elegibles.length)) + '</label>' +
      U.boton({ texto: !n ? 'Enviar invitación' : (yaEscritos ? 'Enviar recordatorio a ' : ningunoEscrito ? 'Enviar invitación a ' : 'Enviar a ') + n, icono: 'correo', variante: 'primario', clase: 'js-env-enviar' }) +
      '<label class="pc2-env-barra__formato">Correo <select class="sx2-input js-env-formato"><option value="diseno">Con diseño</option><option value="carta"' + (formatoEnv_ === 'carta' ? ' selected' : '') + '>Carta sencilla</option><option value="barracas"' + (formatoEnv_ === 'barracas' ? ' selected' : '') + '>Barracas de fierro</option></select></label></div>';
  }
  function listaEnvios() {
    var vis = enviosVisibles();
    if (!vis.length) {
      return (Object.keys(selEnv_).length || enviando_ ? barraEnvios() : '') + U.vacio(buscaEnv_.trim() ? { icono: 'lupa', titulo: 'Sin resultados', texto: 'Nadie coincide con «' + buscaEnv_.trim() + '».' }
        : { icono: 'correo', titulo: 'Nadie en este grupo', texto: env_.envios.length ? 'Cambia el filtro para ver a las demás personas.' : 'Pega los correos de quienes quieres invitar o sube un Excel. No hace falta saber sus nombres.',
          accion: env_.envios.length ? '' : U.boton({ texto: 'Invitar personas', icono: 'nueva', variante: 'primario', clase: 'js-env-agregar' }) });
    }
    return barraEnvios() + '<ul class="pc2-envs">' + vis.map(filaEnvio).join('') + '</ul>';
  }
  // Qué pasó con cada persona del último envío. Queda a la vista hasta que se cierra.
  function resultadoEnvio() {
    var u = ultimoEnv_;
    if (!u) return '';
    var de = function (estados) { return u.res.filter(function (z) { return estados.indexOf(z.estado) !== -1; }); };
    var ok = de(['ENVIADO']).length, mal = de(['FALLIDO', 'INVALIDO', 'REBOTO']), faltan = u.faltan;
    var fila = function (z, txt) { return '<li><b>' + esc(z.correo || 'Sin correo') + '</b> ' + esc(txt) + '</li>'; };
    var lis = mal.map(function (z) { return fila(z, z.estado === 'INVALIDO' ? 'No es un correo válido' : z.estado === 'REBOTO' ? 'Esa dirección devolvió el correo anterior' : z.motivo || 'No se pudo enviar'); })
      .concat(de(['YA_RESPONDIO']).map(function (z) { return fila(z, 'Ya respondió: no se le escribe'); }), de(['NO_CONTACTAR']).map(function (z) { return fila(z, 'Pidió que no le escriban'); }),
        de(['YA_ENVIADO']).map(function (z) { return fila(z, 'Ya la había recibido: no se le repitió'); }));
    return '<section class="pc2-env-res' + (mal.length || faltan || !ok ? ' pc2-env-res--mal' : '') + '" role="status"><div><strong>' + (ok ? plural(ok, 'correo enviado', 'correos enviados') : 'No salió ningún correo') + ' ' + momento(u.en) + '</strong>' +
      (faltan ? '<p>' + plural(faltan, 'quedó pendiente', 'quedaron pendientes') + (u.error ? ': ' + esc(u.error) : ' por el tope diario. Siguen en la lista para enviarlos mañana.') + '</p>' : '') +
      (lis.length ? '<ul>' + lis.slice(0, 30).join('') + (lis.length > 30 ? '<li>Y ' + (lis.length - 30) + ' más.</li>' : '') + '</ul>' : '') +
      (ok ? '<p>Si alguien dice que no lo ve, que busque «Vida de Contratistas» en Promociones y en Correo no deseado.</p>' : '') + '</div>' +
      U.boton({ texto: 'Cerrar', variante: 'fantasma', sm: true, clase: 'js-env-res-cerrar' }) + '</section>';
  }
  function repintarListaEnvios() { var c = document.getElementById('pc2-env-lista'); if (c) c.innerHTML = listaEnvios(); }
  function vistaEnvios() {
    if (!env_) { cargarEnvios(); return U.esqueleto('tarjetas', 3); }
    var k = env_.indicadores, cu = env_.cupo;
    var ops = FILTROS_ENV.map(function (f) {
      var n = env_.envios.filter(function (e) { return enFiltroEnv(e, f[0]); }).length;
      return { id: f[0], texto: f[1] + (n ? ' (' + n + ')' : ''), n: n };
    }).filter(function (o) { return o.n || o.id === 'TODOS' || o.id === filtroEnv_; });
    var pct = function (n, de) { return de ? Math.round(100 * n / de) + '%' : ''; };
    return '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'correo', tono: 'primario', etiqueta: 'Personas invitadas', valor: k.invitadas }) +
      U.kpi({ i: 1, icono: 'ojo', tono: 'neutro', etiqueta: 'Abrieron el enlace', valor: k.abrieron, unidad: k.con_seguimiento ? 'de ' + k.con_seguimiento + ' (' + pct(k.abrieron, k.con_seguimiento) + ')' : '' }) +
      U.kpi({ i: 2, icono: 'check', tono: 'ok', etiqueta: 'Con respuesta', valor: k.respondieron, unidad: k.invitadas ? 'de ' + k.invitadas + ' (' + pct(k.respondieron, k.invitadas) + ')' : '' }) +
      U.kpi({ i: 3, icono: 'reloj', tono: 'neutro', etiqueta: 'Sin abrir', valor: k.sin_abrir }) + '</div>' +
      U.card({ titulo: 'Invitaciones por correo', icono: 'correo',
        cuerpo: '<div class="pc2-env-cab"><p class="pc2-ayuda">Salen desde <b>podcast@ctrly.cl</b> y cada persona recibe su propio enlace: así se sabe quién lo abrió, aunque no si solo leyó el correo. ' + (cu.disponibles ? 'Ahora puedes enviar hasta <b>' + plural(cu.disponibles, 'correo', 'correos') + '</b>.' : '<b>Por hoy no quedan correos disponibles.</b>') + '</p><div class="pc2-env-cab__acc">' +
          U.boton({ texto: 'Actualizar', icono: 'reloj', variante: 'fantasma', sm: true, clase: 'js-env-actualizar' }) +
          (env_.envios.length ? U.boton({ texto: 'Descargar', icono: 'descargar', variante: 'fantasma', sm: true, clase: 'js-env-descargar' }) : '') +
          U.boton({ texto: 'Invitar personas', icono: 'nueva', variante: 'secundario', sm: true, clase: 'js-env-agregar' }) + '</div></div>' +
          '<div class="pc2-inv-busca"><input class="sx2-input js-env-busca" type="search" placeholder="Buscar por nombre, empresa o correo…" value="' + esc(buscaEnv_) + '" aria-label="Buscar en los envíos"></div>' +
          '<nav class="pc2-tabs pc2-env-filtros' + (buscaEnv_.trim() ? ' pc2-tabs--apagado' : '') + '">' + U.segmento(ops, filtroEnv_, 'js-env-filtro') + '</nav>' + resultadoEnvio() + '<div id="pc2-env-lista">' + listaEnvios() + '</div>' });
  }
  // Basta con los correos: uno por línea o todos seguidos. También una planilla pegada: el correo se reconoce solo; con encabezados se usan sus columnas.
  function leerListaCorreos(txt) {
    var vistos = {}, malas = 0, repetidas = 0, lista = [], col = null;
    var RE = /[^\s@<>",;]+@[^\s@<>",;]+\.[A-Za-z]{2,}/;
    var celdas = function (l) { return l.split(l.indexOf('\t') !== -1 ? '\t' : l.indexOf(';') !== -1 ? ';' : ',').map(function (c) { return c.replace(/^\s*"|"\s*$/g, '').trim(); }); };
    String(txt || '').split(/\r?\n/).forEach(function (l) {
      if (!l.replace(/[\s,;]/g, '')) return;
      var cs = celdas(l), m = l.match(RE);
      if (!m) {
        if (!lista.length && !col && /correo|mail/i.test(l)) {
          var busca = function (re) { for (var i = 0; i < cs.length; i++) if (re.test(cs[i])) return i; return -1; };
          col = { nombre: busca(/nombre|contacto|invitad/i), empresa: busca(/empresa|raz[oó]n|constructora/i) };
        } else malas++;
        return;
      }
      var suma = function (correo, nombre, empresa) {
        var c = correo.toLowerCase();
        if (vistos[c]) { repetidas++; return; }
        vistos[c] = 1;
        lista.push({ correo: c, nombre: nombre || '', empresa: empresa || '' });
      };
      var todos = l.match(new RegExp(RE.source, 'g'));
      // Varios correos seguidos, como se copian del campo «Para»: a@x.cl, Ana <b@x.cl>; c@x.cl
      if (todos.length > 1 && l.indexOf('\t') === -1) {
        l.split(/[,;]/).forEach(function (t) {
          var cs2 = t.match(new RegExp(RE.source, 'g')) || [];
          cs2.forEach(function (c) { suma(c, cs2.length === 1 ? t.replace(c, '').replace(/[<>"]/g, '').trim() : ''); });
        });
        return;
      }
      var resto = cs.map(function (x) { return todos.reduce(function (y, c) { return y.replace(c, ''); }, x).replace(/[<>"]/g, '').trim(); });
      var libres = resto.filter(function (x) { return /[A-Za-zÁÉÍÓÚÑáéíóúñ]{2}/.test(x) && !RE.test(x); });
      var con = col && (col.nombre !== -1 || col.empresa !== -1);
      todos.forEach(function (c) { suma(c, con ? resto[col.nombre] : libres[0], con ? resto[col.empresa] : libres[1]); });
    });
    // Dominios mal tecleados de los correos más comunes.
    var DUDA = [[/^(gmial|gmai|gmal|gamil|gnail|gmaill|gmeil)\.\w+$|^gmail\.(con|co|cl|cm|om|es)$/, 'gmail.com'], [/^(hotmial|hotmal|hotmai|hotmil|homail)\.\w+$|^hotmail\.(con|co|cm)$/, 'hotmail.com'], [/^(outlok|outloo|oulook)\.\w+$|^outlook\.(con|co|cm)$/, 'outlook.com'], [/^(yaho|yahooo)\.\w+$|^yahoo\.con$/, 'yahoo.com']];
    var dudas = lista.map(function (x) {
      var d = x.correo.split('@')[1], h = DUDA.filter(function (z) { return z[0].test(d); })[0];
      return h ? x.correo + ' (¿' + h[1] + '?)' : /\.con$/.test(d) ? x.correo + ' (¿.com?)' : '';
    }).filter(Boolean);
    return { lista: lista, malas: malas, repetidas: repetidas, dudas: dudas };
  }
  function leerArchivoLista(archivo) {
    if (/\.xlsx$/i.test(archivo.name)) {
      if (!window.SigsoLectorXlsx) return Promise.reject(new Error('No se pudo cargar el lector de Excel. Recarga la página.'));
      return SigsoLectorXlsx.leer(archivo).then(function (hojas) {
        return [].concat.apply([], (hojas || []).map(function (h) { return h.filas || []; })).map(function (f) {
          return [].map.call(f || [], function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' ').trim(); }).join('\t');
        }).filter(function (l) { return l.trim(); }).join('\n');
      });
    }
    if (!/\.(csv|txt|tsv)$/i.test(archivo.name)) return Promise.reject(new Error('Sube un Excel (.xlsx) o un .csv.'));
    return archivo.arrayBuffer().then(function (b) {
      var t = new TextDecoder('utf-8').decode(b);
      return (t.indexOf('�') !== -1 ? new TextDecoder('windows-1252').decode(b) : t).replace(/^﻿/, '');
    });
  }
  function formAgregarEnvios() {
    var enviarYa = false;
    U.formulario({
      titulo: 'Invitar personas', boton: 'Continuar', ancho: true,
      campos:
        U.campo('Correos', '<textarea class="sx2-input" name="lista" rows="8" placeholder="contacto@empresa.cl&#10;ventas@constructora.cl&#10;juan@obra.cl"></textarea>', 'Basta con el correo: uno por línea o todos seguidos, separados por coma. Si sabes el nombre o la empresa, agrégalos en la misma línea y el saludo saldrá con su nombre.') +
        '<p class="pc2-env-archivo"><label class="sx2-boton sx2-boton--secundario sx2-boton--sm">' + U.ico('subir', 14) + '<span>Subir Excel o CSV</span><input type="file" class="js-env-archivo" accept=".xlsx,.csv,.txt,.tsv"></label></p>' +
        '<div class="js-env-previa" aria-live="polite"></div>' +
        '<label class="pc2-env-ya"><input type="checkbox" name="ya" checked> <span><b>Enviarles la invitación ahora</b><br>Antes de enviar te mostramos cuántos correos salen. Si la desmarcas, solo quedan en la lista.</span></label>',
      alMontar: function (form) {
        var ta = form.querySelector('textarea'), previa = form.querySelector('.js-env-previa'), arch = form.querySelector('.js-env-archivo');
        var ver = function () {
          var L = leerListaCorreos(ta.value), hay = L.lista.length;
          if (!ta.value.trim()) { previa.innerHTML = ''; return; }
          var conNombre = L.lista.some(function (x) { return x.nombre; }), conEmpresa = L.lista.some(function (x) { return x.empresa; });
          var notas = [L.repetidas ? plural(L.repetidas, 'repetido', 'repetidos') : '', L.malas ? plural(L.malas, 'línea sin correo válido, se omite', 'líneas sin correo válido, se omiten') : ''].filter(Boolean).join(', ');
          previa.innerHTML = '<p class="pc2-ayuda"><b>' + plural(hay, 'correo reconocido', 'correos reconocidos') + '</b>' + (notas ? ' (' + notas + ')' : '') + '</p>' +
            (L.dudas.length ? '<p class="pc2-recordar">' + U.ico('alerta') + ' Revisa si están bien escritos: ' + esc(L.dudas.slice(0, 8).join(', ')) + '</p>' : '') +
            (hay ? '<div class="pc2-env-previa"><table><thead><tr><th>Correo</th>' + (conNombre ? '<th>Nombre</th>' : '') + (conEmpresa ? '<th>Empresa</th>' : '') + '</tr></thead><tbody>' + L.lista.slice(0, 6).map(function (x) {
              return '<tr><td>' + esc(x.correo) + '</td>' + (conNombre ? '<td>' + esc(x.nombre || '—') + '</td>' : '') + (conEmpresa ? '<td>' + esc(x.empresa || '—') + '</td>' : '') + '</tr>';
            }).join('') + '</tbody></table></div>' + (hay > 6 ? '<p class="pc2-ayuda">Y ' + (hay - 6) + ' más.</p>' : '') : '');
        };
        ta.addEventListener('input', ver);
        arch.addEventListener('change', function () {
          var f = arch.files && arch.files[0];
          if (!f) return;
          leerArchivoLista(f).then(function (t) { ta.value = t; ver(); }, function (e) { aviso((e && e.message) || 'No se pudo leer el archivo.', 'error'); });
          arch.value = '';
        });
      },
      enviar: function (x) {
        var L = leerListaCorreos(x.lista).lista;
        if (!L.length) return Promise.resolve({ ok: false, message: 'No hay ningún correo válido. Revisa la lista.' });
        if (L.length > 500) return Promise.resolve({ ok: false, message: 'Son ' + L.length + ' personas. Agrega hasta 500 por vez.' });
        enviarYa = !!x.ya;
        return api('podcastGuardarEnvios', { lista: L });
      },
      listo: function (r) {
        var a = r.data.agregados, ya = r.data.ya_estaban;
        if (!enviarYa) aviso((a.length ? plural(a.length, 'persona agregada', 'personas agregadas') : 'No se agregó a nadie nuevo') + (ya.length ? '. ' + plural(ya.length, 'ya estaba', 'ya estaban') + ' en la lista' : '') + '.', a.length ? 'exito' : 'alerta');
        // Si había una carga en camino, trae la lista de antes: se espera y se pide de nuevo.
        Promise.resolve(cargandoEnv_).then(cargarEnvios).then(function () {
          var L = a.concat(ya).map(envio).filter(function (e) { return e && escribible(e); });
          var sinEscribir = L.filter(function (e) { return !e.envios; }), escritas = L.length - sinEscribir.length;
          // A quien ya la recibió no se le repite, salvo que solo se hayan escrito esas direcciones: ahí se ofrece el recordatorio.
          var van = sinEscribir.length ? sinEscribir : L;
          if (!van.length) { if (enviarYa) aviso('A esas personas no se les puede escribir: ya respondieron, pidieron no recibir más o su dirección devolvió el correo.', 'alerta'); return; }
          selEnv_ = {}; van.forEach(function (e) { selEnv_[e.correo] = 1; });
          filtroEnv_ = sinEscribir.length && sinEscribir.every(function (e) { return e.estado === 'POR_ENVIAR'; }) ? 'POR_ENVIAR' : 'TODOS'; buscaEnv_ = '';
          if (vista_ === 'envios' && !abierto_) conservarScroll(pintar);
          if (enviarYa) enviarElegidos(Object.keys(selEnv_), sinEscribir.length && escritas ? ' ' + plural(escritas, 'ya la había recibido y no se le repite', 'ya la habían recibido y no se les repite') + '.' : '');
        });
      }
    });
  }
  function enviarElegidos(correos, nota) {
    if (enviando_) { aviso('Hay un envío en curso. Espera a que termine.', 'alerta'); return; }
    var L = correos.map(envio).filter(function (e) { return e && escribible(e); });
    if (!L.length) { aviso('Primero marca a quién escribirle en la lista.', 'alerta'); return; }
    var rec = L.filter(function (e) { return e.envios > 0; }).length, nuevas = L.length - rec, cupo = env_.cupo.disponibles;
    if (!cupo) { aviso('Por hoy no quedan correos disponibles. Vuelve a intentarlo mañana: la lista queda guardada.', 'error'); return; }
    var partes = [nuevas ? plural(nuevas, 'persona recibe la invitación', 'personas reciben la invitación') : '', rec ? plural(rec, 'persona recibe un recordatorio', 'personas reciben un recordatorio') : ''].filter(Boolean).join(' y ') + '.';
    U.confirmar({ titulo: '¿Enviar ' + plural(L.length, 'correo', 'correos') + '?', boton: 'Enviar', texto: partes + (nota || '') +
      (L.length > cupo ? ' Ahora se pueden enviar ' + cupo + ': las demás quedan en la lista para mañana.' : '') + (L.length === 1 ? ' Va a ' + L[0].correo + '.' : '') }).then(function (si) {
      if (!si || enviando_) return;
      var res = [], antes = {};
      L.forEach(function (e) { antes[e.correo] = e.envios; });
      enviando_ = { hechos: 0, total: L.length };
      repintarListaEnvios();
      // Primero las nuevas y después los recordatorios, sin mezclarlas en una tanda.
      var nuevasL = L.filter(function (e) { return !e.envios; }), recL = L.filter(function (e) { return e.envios > 0; }), hechasAntes = 0;
      var correr = function (grupo) {
        var base = hechasAntes, total = nuevas + rec;
        var paso = function (i) {
          if (i >= grupo.length || res.some(function (z) { return z.estado === 'SIN_CUPO'; })) { hechasAntes = base + grupo.length; return Promise.resolve(''); }
          return api('podcastEnviarInvitaciones', { lista: grupo.slice(i, i + 5).map(function (e) { return { correo: e.correo }; }), reenviar: grupo === recL, formato: formatoEnv_ }).then(function (r) {
            if (!r || !r.ok) return (r && r.message) || 'No se pudo enviar.';
            res = res.concat(r.data.resultados);
            enviando_ = { hechos: Math.min(total, base + i + 5), total: total };
            if (vista_ === 'envios' && !abierto_) repintarListaEnvios();
            return paso(i + 5);
          });
        };
        return paso(0);
      };
      correr(nuevasL).then(function (error) { return error || correr(recL); }).then(function (error) {
        enviando_ = null;
        // Quedan elegidas solo las que faltan: apretar otra vez no le repite a nadie.
        res.forEach(function (z) { if (z.estado !== 'SIN_CUPO') delete selEnv_[z.correo]; });
        var n = function (e) { return res.filter(function (z) { return z.estado === e; }).length; };
        var mal = n('FALLIDO') + n('INVALIDO'), faltan = nuevas + rec - res.length + n('SIN_CUPO');
        aviso(plural(n('ENVIADO'), 'correo enviado', 'correos enviados') + (mal ? '. ' + plural(mal, 'no se pudo enviar', 'no se pudieron enviar') : '') +
          (faltan ? '. ' + plural(faltan, 'quedó pendiente', 'quedaron pendientes') + (error ? ': ' + error : ' por el tope diario') : '') + (/\.$/.test(error) && faltan ? '' : '.'), mal || faltan ? 'error' : 'exito');
        ultimoEnv_ = { en: new Date().toISOString(), res: res, faltan: faltan, error: error || '' };
        filtroEnv_ = 'TODOS';
        // Si se cortó la conexión después de enviar, el correo sí salió: se desmarca para no repetirlo.
        Promise.resolve(cargarEnvios()).then(function () {
          Object.keys(selEnv_).forEach(function (c) { var e = envio(c); if (antes[c] !== undefined && e && e.envios > antes[c]) delete selEnv_[c]; });
          if (vista_ === 'envios' && !abierto_) repintarListaEnvios();
          // Las direcciones que no existen suelen devolver el correo en segundos.
          if (n('ENVIADO')) { setTimeout(revisarEntregas, 8000); setTimeout(revisarEntregas, 60000); }
        });
      });
    });
  }
  function abrirEnvio(e) {
    var pasos = [
      ['Correo enviado', e.envios ? (e.envios > 1 ? 'El primero ' : '') + momento(e.primer_envio_en) + (e.envios > 1 ? '. El último ' + momento(e.ultimo_envio_en) + ', ' + e.envios + ' en total' : '') : 'Todavía no se le escribe', e.envios],
      ['Abrió el enlace', e.sin_seguimiento ? 'No se sabe: ese correo salió sin enlace propio. El próximo sí lo lleva' : e.visitas > 1 ? e.visitas + ' veces. La primera ' + momento(e.primera_visita_en) + ' y la última ' + momento(e.ultima_visita_en) : e.visitas ? '1 vez, ' + momento(e.primera_visita_en) : 'Aún no', e.visitas],
      ['Empezó a responder', e.iniciado_en ? momento(e.iniciado_en) : e.respondio_en ? '' : 'Aún no', e.iniciado_en || e.respondio_en],
      ['Respondió', e.respondio_en ? (FORMA_RESP[e.modo] || '') + ', ' + momento(e.respondio_en) : 'Aún no', e.respondio_en]
    ];
    var puede = escribible(e) && !enviando_;
    var d = U.drawer({
      titulo: e.nombre || e.correo, subtitulo: '<span class="pc2-inv__marcas">' + insigniaEnvio(e) + '</span>',
      cuerpo: '<p class="pc2-env-datos">' + (e.empresa ? '<b>' + esc(e.empresa) + '</b><br>' : '') + '<a href="mailto:' + esc(e.correo) + '">' + esc(e.correo) + '</a></p>' +
        '<ol class="pc2-env-pasos">' + pasos.map(function (p) { return '<li class="' + (p[2] ? 'pc2-env-paso--si' : '') + '"><strong>' + p[0] + '</strong><span class="sx2-tenue">' + esc(p[1]) + '</span></li>'; }).join('') + '</ol>' +
        (e.fallo ? '<p class="pc2-recordar">' + U.ico('alerta') + ' El último correo no se pudo enviar. Revisa que la dirección esté bien escrita.</p>' : '') +
        (e.token && e.estado !== 'NO_CONTACTAR' ? '<div class="pc2-ficha__acc">' + U.boton({ texto: 'Copiar su enlace', icono: 'enlace', variante: 'fantasma', sm: true, clase: 'js-pc-copiar', datos: { url: enlaceFormulario(e.token) } }) + '</div>' : ''),
      pie: '<span style="flex:1"></span>' +
        (e.estado === 'REBOTO' ? U.boton({ texto: 'Volver a intentar', clase: 'js-env-marca', datos: { a: 'contactar' } }) : e.estado === 'NO_CONTACTAR' ? U.boton({ texto: 'Volver a contactar', clase: 'js-env-marca', datos: { a: 'contactar' } }) : U.boton({ texto: 'No contactar', variante: 'fantasma', clase: 'js-env-marca', datos: { a: 'no_contactar' } })) +
        (e.estado === 'POR_ENVIAR' || e.estado === 'FALLO' && !e.envios ? U.boton({ texto: 'Quitar', icono: 'basura', variante: 'fantasma', clase: 'js-env-marca', datos: { a: 'quitar' } }) : '') +
        (e.respondio_en ? U.boton({ texto: 'Ver su respuesta', icono: 'derecha', variante: 'primario', clase: 'js-env-respuesta' }) : '') +
        (puede ? U.boton({ texto: e.envios ? 'Enviar recordatorio' : 'Enviar invitación', icono: 'correo', variante: 'primario', clase: 'js-env-uno' }) : '')
    });
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('js-pc-copiar')) copiar(b.getAttribute('data-url'), b);
      else if (b.classList.contains('js-env-uno')) { d.cerrar(true); enviarElegidos([e.correo]); }
      else if (b.classList.contains('js-env-respuesta')) {
        b.disabled = true;
        api('podcastInvitados', {}).then(function (r) {
          if (r && r.ok) inv_ = r.data;
          var p = postulacion(e.postulacion_id);
          if (p) { d.cerrar(true); abrirPostulacion(p); } else { b.disabled = false; aviso('No se pudo abrir la respuesta.', 'error'); }
        });
      } else if (b.classList.contains('js-env-marca')) {
        var a = b.getAttribute('data-a');
        b.disabled = true;
        api('podcastMarcarEnvio', { correo: e.correo, accion: a }).then(function (r) {
          if (!r || !r.ok) { b.disabled = false; aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
          delete selEnv_[e.correo];
          d.cerrar();
          aviso(a === 'quitar' ? 'Persona quitada de la lista.' : a === 'contactar' ? 'Ya se le puede volver a escribir.' : 'Listo: no se le escribe más.');
          cargarEnvios();
        });
      }
    });
  }
  function descargarEnvios() {
    var hora = function (iso) { return iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'America/Santiago' }).slice(0, 16) : ''; };
    // Un texto que parte con = + - @ se ejecutaría como fórmula al abrirlo en Excel.
    var celda = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var filas = [['Nombre', 'Empresa', 'Correo', 'Estado', 'Correos enviados', 'Último envío', 'Veces que abrió', 'Última apertura', 'Respondió']].concat(enviosVisibles().map(function (e) {
      return [e.nombre, e.empresa, e.correo, e.sin_seguimiento && e.estado === 'ENVIADO' ? 'Enviado (sin seguimiento)' : ESTADO_ENV[e.estado][0], e.envios, hora(e.ultimo_envio_en), e.visitas, hora(e.ultima_visita_en), hora(e.respondio_en)];
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + filas.map(function (f) { return f.map(celda).join(';'); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'envios-podcast-' + diaLocal(new Date().toISOString()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // --- Testimonios y agradecimientos de los invitados (07-12): para sacar contenido --------
  var FILTROS_TES = [['RECIBIDO', 'Por revisar'], ['LISTO', 'Listos para usar'], ['USADO', 'Usados'], ['PEDIDO', 'Pedidos sin respuesta'], ['ARCHIVADO', 'Archivados']];
  var TONO_TES = { PEDIDO: 'primario', RECIBIDO: 'alerta', LISTO: 'ok', USADO: 'ok', ARCHIVADO: 'neutro' };
  var TONO_PERMISO = { nombre: 'ok', anonimo: 'primario', interno: 'alerta' };
  var CORTO_PERMISO = { nombre: 'Publicable con nombre', anonimo: 'Publicable sin nombre', interno: 'Solo interno' };
  // Pasa por la API (/t/<token>): así WhatsApp y el correo muestran SU nombre y la portada de SU capítulo (07-12).
  function enlaceTestimonio(token) {
    var api = ''; try { api = new URL((window.SIGSO_CONFIG || {}).NODE_API_URL).origin; } catch (e) { /* */ }
    return api ? api + '/t/' + encodeURIComponent(token) : location.origin + location.pathname.replace(/[^/]*$/, '') + 'testimonio.html?t=' + encodeURIComponent(token);
  }
  function numeroWsp(tel) {
    var num = String(tel || '').replace(/\D/g, '');
    if (num.length === 9 && num[0] === '9') num = '56' + num;
    return num.length >= 8 ? num : '';
  }
  function mensajeTestimonio(t) {
    return 'Hola ' + primerNombre(t.nombre) + ', ¡muchas gracias por ser parte de Vida de Contratistas! Fue un gusto tenerte en el podcast. ' +
      'Si puedes, déjanos tu testimonio: cómo lo viviste, en pocas palabras o con un video corto desde el celular (toma 5 minutos). Nos ayuda mucho a que más gente se anime a contar su historia: ' + enlaceTestimonio(t.token);
  }
  function wspTestimonio(t) { return 'https://wa.me/' + numeroWsp(t.telefono) + '?text=' + encodeURIComponent(mensajeTestimonio(t)); }
  // Correo con el mismo mensaje, firmado por el podcast (se abre en el correo de quien lo manda).
  function correoDe(destino, asunto, cuerpo) {
    return 'mailto:' + encodeURIComponent(destino || '') + '?subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent(cuerpo + '\n\nUn abrazo,\nEquipo de Vida de Contratistas\nyoutube.com/@VidadeContratistas · @vidadecontratistas');
  }
  // Botones para compartir el enlace: WhatsApp, correo y copiar el mensaje (para cualquier otra vía).
  function botonesCompartir(o) {
    return '<a class="sx2-boton sx2-boton--primario sx2-boton--sm" href="' + esc(o.wsp) + '" target="_blank" rel="noopener">' + U.ico('comentario') + '<span>' + (o.textoWsp || 'Enviar por WhatsApp') + '</span></a>' +
      '<a class="sx2-boton sx2-boton--secundario sx2-boton--sm" href="' + esc(correoDe(o.correo, o.asunto, o.mensaje)) + '">' + U.ico('correo') + '<span>Enviar por correo</span></a>' +
      U.boton({ texto: 'Copiar mensaje', icono: 'copiar', variante: 'fantasma', sm: true, clase: 'js-pc-copiar-msj', datos: { msj: o.mensaje } }) +
      U.boton({ texto: 'Copiar enlace', icono: 'enlace', variante: 'fantasma', sm: true, clase: 'js-pc-copiar', datos: { url: o.url } }) +
      '<a class="sx2-boton sx2-boton--fantasma sx2-boton--sm" href="' + esc(comoEquipo(o.url)) + '" target="_blank" rel="noopener">' + U.ico('ojo') + '<span>Ver como el invitado</span></a>';
  }
  function cargarTestimonios() {
    if (cargandoTes_) return;
    cargandoTes_ = true;
    api('podcastTestimonios', {}).then(function (r) {
      cargandoTes_ = false;
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudieron cargar los testimonios.', 'error'); return; }
      tes_ = r.data;
      if (datos_ && datos_.resumen) datos_.resumen.testimonios_por_revisar = tes_.indicadores.por_revisar;
      if (vista_ === 'testimonios' && !abierto_) conservarScroll(pintar);
    });
  }
  function testimonio(id) { return ((tes_ && tes_.testimonios) || []).filter(function (t) { return t.testimonio_id === id; })[0]; }
  // La frase que se usa en contenido: la que dejó el equipo, la del invitado, o el inicio del testimonio.
  function fraseDe(t) {
    if (t.frase_destacada) return t.frase_destacada;
    if (t.frase) return t.frase;
    var s = (String(t.texto || '').match(/^[\s\S]*?[.!?](?=\s|$)/) || [String(t.texto || '')])[0].trim();
    return s.length > 180 ? s.slice(0, 177).replace(/\s+\S*$/, '') + '…' : s;
  }
  function badgeMedia(t) { return t.es_video ? U.badge('Video', 'primario', true) : t.es_audio ? U.badge('Audio', 'primario', true) : ''; }
  function filaTestimonio(t, i) {
    var foto = t.foto_url || t.foto_invitado;
    var img = foto ? '<img class="pc2-inv__foto" src="' + esc(foto) + '" alt="" loading="lazy">' : '<span class="pc2-inv__foto pc2-inv__foto--ini">' + esc(iniciales(t.nombre)) + '</span>';
    var marcas = (t.capitulo_numero ? U.badge(cap2(t.capitulo_numero), 'primario', true) : '') + badgeMedia(t) +
      (t.permiso ? U.badge(CORTO_PERMISO[t.permiso], TONO_PERMISO[t.permiso], true) : '') +
      (t.usos.length ? U.badge(plural(t.usos.length, 'uso', 'usos'), 'ok', true) : '');
    var frase = t.enviado_en ? fraseDe(t) : '';
    var cuando = t.enviado_en ? 'Llegó ' + fechaCorta(diaLocal(t.enviado_en)) : 'Pedido ' + fechaCorta(diaLocal(t.fecha_creacion));
    return '<button type="button" class="pc2-inv sx2-entra js-pc-testimonio" style="--i:' + i + '" data-id="' + esc(t.testimonio_id) + '">' + img +
      '<span class="pc2-inv__txt"><strong>' + esc(t.nombre || 'Invitado') + ' ' + estrellas(t.experiencia) + '</strong>' +
      (frase ? '<span class="pc2-tes__frase">«' + esc(frase) + '»</span>' : '<span class="sx2-tenue">' + esc([t.cargo, t.empresa].filter(Boolean).join(' · ') || 'Esperando su testimonio') + '</span>') +
      (marcas ? '<span class="pc2-inv__marcas">' + marcas + '</span>' : '') + '</span>' +
      '<span class="pc2-inv__cuando sx2-tenue">' + esc(cuando) + '</span></button>';
  }
  function vistaTestimonios() {
    if (!tes_) { cargarTestimonios(); return U.esqueleto('tarjetas', 3); }
    var k = tes_.indicadores || {}, L = tes_.testimonios || [];
    var kp = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'alerta', tono: k.por_revisar ? 'alerta' : 'ok', etiqueta: 'Por revisar', valor: k.por_revisar || 0 }) +
      U.kpi({ i: 1, icono: 'corazon', tono: 'primario', etiqueta: 'Testimonios recibidos', valor: k.recibidos || 0, unidad: 'de ' + plural(k.pedidos || 0, 'pedido', 'pedidos') }) +
      U.kpi({ i: 2, icono: 'estrella', tono: k.experiencia >= 4 ? 'ok' : k.experiencia ? 'alerta' : 'neutro', etiqueta: 'Experiencia promedio', valor: k.experiencia != null ? String(k.experiencia).replace('.', ',') + ' / 5' : '—' }) +
      U.kpi({ i: 3, icono: 'megafono', tono: k.con_video ? 'ok' : 'neutro', etiqueta: 'Con video o audio', valor: (k.con_video || 0) + (k.con_audio || 0), unidad: (k.con_video || 0) + ' video · ' + (k.con_audio || 0) + ' audio' }) +
      U.kpi({ i: 4, icono: 'check', tono: k.usos ? 'ok' : 'neutro', etiqueta: 'Usados en contenido', valor: k.usos || 0, unidad: (k.listos || 0) + ' listos para usar' }) +
      '</div>';
    var ops = FILTROS_TES.map(function (f) {
      var n = L.filter(function (t) { return t.estado === f[0]; }).length;
      return { id: f[0], texto: f[1] + (n ? ' (' + n + ')' : '') };
    });
    var vis = L.filter(function (t) { return t.estado === filtroTes_; });
    var vacio = { RECIBIDO: 'Cuando un invitado deje su testimonio aparece aquí para revisarlo.', LISTO: 'Los testimonios aprobados para hacer contenido.', USADO: 'Todavía no se registra ningún uso.', PEDIDO: 'No hay pedidos esperando respuesta.', ARCHIVADO: 'Nada archivado.' };
    var lista = vis.length ? '<div class="pc2-invs">' + vis.map(filaTestimonio).join('') + '</div>' : U.vacio({ icono: 'corazon', titulo: 'Nada aquí', texto: vacio[filtroTes_] });
    var sinPedir = (tes_.sin_pedir || []);
    var pedir = sinPedir.length ? U.card({ titulo: 'Pedir testimonio', icono: 'comentario', sub: plural(sinPedir.length, 'invitado sin pedir', 'invitados sin pedir'),
      cuerpo: '<p class="pc2-ayuda">Se crea un enlace personal y se le manda por WhatsApp junto con el agradecimiento. Lo ideal: 2 días después de grabar. También sirve para los invitados de capítulos anteriores.</p>' +
        '<ul class="pc2-tes-pedir">' + sinPedir.map(function (c) {
          return '<li><span><b>' + esc(cap2(c.numero)) + '</b> · ' + esc(c.invitado || 'Sin invitado') + (c.publicado ? '' : ' <span class="sx2-tenue">· por publicar</span>') + '</span>' +
            U.boton({ texto: 'Pedir', icono: 'enlace', variante: 'fantasma', sm: true, clase: 'js-pc-pedir-tes', datos: { id: c.capitulo_id } }) + '</li>';
        }).join('') + '</ul>' }) : '';
    return kp + U.card({ titulo: 'Testimonios y agradecimientos', icono: 'corazon',
      cuerpo: '<p class="pc2-ayuda">Lo que los invitados cuentan de su experiencia, con su permiso de publicación. Aquí se revisa, se elige la frase y se registra dónde se usó (reels, TikTok, presentaciones…).</p>' +
        '<nav class="pc2-tabs">' + U.segmento(ops, filtroTes_, 'js-pc-filtro-tes') + '</nav>' + lista }) + pedir;
  }
  function cajaPedido(t) {
    var url = enlaceTestimonio(t.token);
    return '<div class="pc2-enlace-inv"><p class="pc2-ayuda">Envíale este enlace a <b>' + esc(t.nombre || 'el invitado') + '</b> (va con el agradecimiento). Puede escribir su testimonio o grabarse con el celular; al enviarlo llega a «Por revisar»' + (t.capitulo_id ? ' y el paso del recorrido se marca solo' : '') + '.</p>' +
      '<code class="pc2-enlace-caja">' + esc(url) + '</code><div class="pc2-enlace-inv__acc">' +
      botonesCompartir({ url: url, wsp: wspTestimonio(t), correo: t.correo, asunto: 'Gracias por ser parte de Vida de Contratistas', mensaje: mensajeTestimonio(t) }) + '</div>' +
      '<p class="pc2-ayuda">' + [numeroWsp(t.telefono) ? '' : 'No tenemos su teléfono: WhatsApp te pedirá elegir el contacto.', t.correo ? '' : 'No tenemos su correo: escríbelo al abrir el correo.'].filter(Boolean).join(' ') +
      ' Al compartirlo, el enlace se ve con su nombre y la portada de su capítulo.</p></div>';
  }
  function fichaTestimonio(t) {
    var media = t.media_url ? (t.es_video
      ? '<video class="pc2-tes__video" src="' + esc(t.media_url) + '" controls playsinline preload="metadata"></video>'
      : '<audio class="pc2-tes__audio" src="' + esc(t.media_url) + '" controls preload="metadata"></audio>') +
      '<p class="pc2-ayuda"><a href="' + esc(t.media_url) + '" target="_blank" rel="noopener" download>Descargar ' + (t.es_video ? 'el video' : 'el audio') + '</a>' + (t.media_bytes ? ' · ' + (t.media_bytes / 1048576).toFixed(1).replace('.', ',') + ' MB' : '') + '</p>' : '';
    var foto = t.foto_url ? '<figure class="pc2-tes__foto"><a href="' + esc(t.foto_url) + '" target="_blank" rel="noopener"><img src="' + esc(t.foto_url) + '" alt="Foto que mandó ' + esc(t.nombre) + '"></a><figcaption>Foto que mandó · <a href="' + esc(t.foto_url) + '" target="_blank" rel="noopener" download>Descargar</a></figcaption></figure>' : '';
    var bloques = [['Su testimonio', t.texto], ['Agradecimiento o saludo', t.agradecimiento], ['Recomienda invitar a', t.recomienda]]
      .filter(function (d) { return d[1]; }).map(function (d) { return '<h4>' + d[0] + '</h4><p class="pc2-tes__texto">' + esc(d[1]) + '</p>'; }).join('');
    var usos = t.usos.length ? '<h4>Dónde se usó</h4><ul class="pc2-tes-usos">' + t.usos.map(function (u) {
      return '<li><span><b>' + esc(u.canal) + '</b> · ' + esc(fechaCorta(u.fecha)) + (u.enlace ? ' · <a href="' + esc(/^https?:/i.test(u.enlace) ? u.enlace : 'https://' + u.enlace) + '" target="_blank" rel="noopener">ver</a>' : '') + (u.nota ? ' <span class="sx2-tenue">· ' + esc(u.nota) + '</span>' : '') + '</span>' +
        U.boton({ texto: 'Quitar', variante: 'fantasma', sm: true, clase: 'js-tes-quitar-uso', datos: { u: u.id } }) + '</li>';
    }).join('') + '</ul>' : '';
    return '<div class="pc2-ficha">' +
      '<div class="pc2-ficha__rev">' + estrellas(t.experiencia) + (t.permiso ? U.badge(t.permiso_txt, TONO_PERMISO[t.permiso]) : '') + '</div>' +
      (t.permiso === 'interno' ? '<p class="pc2-recordar">' + U.ico('alerta') + ' Pidió que sea solo para el equipo: no se usa en contenido.</p>' : t.permiso === 'anonimo' ? '<p class="pc2-recordar">' + U.ico('alerta') + ' Se puede publicar, pero sin su nombre ni su imagen.</p>' : '') +
      (fraseDe(t) ? '<blockquote class="pc2-tes__cita">«' + esc(fraseDe(t)) + '»' + (t.frase_destacada ? '<small>Frase elegida por el equipo</small>' : t.frase ? '<small>Su frase para redes</small>' : '<small>Inicio de su testimonio</small>') + '</blockquote>' : '') +
      media + bloques +
      ((t.lo_mejor || []).length ? '<h4>Lo que más le gustó</h4><p>' + t.lo_mejor.map(function (x) { return U.badge(x, 'neutro', true); }).join(' ') + '</p>' : '') +
      foto + usos +
      '<p class="pc2-ayuda">' + (t.autoriza_en ? 'Dio su permiso el ' + esc(fechaTxt(diaLocal(t.autoriza_en))) + '. ' : '') + (t.envios > 1 ? 'Lo envió ' + t.envios + ' veces (vale la última). ' : '') +
      (t.nota ? 'Nota del equipo: «' + esc(t.nota) + '».' : '') + '</p></div>';
  }
  function accionesTestimonio(t) {
    if (!t.enviado_en) return '';
    var usable = t.publicable;
    return '<div class="pc2-ficha__acc">' +
      (usable ? U.boton({ texto: 'Tarjeta para redes (PNG)', icono: 'descargar', variante: 'secundario', sm: true, clase: 'js-tes-tarjeta' }) : '') +
      U.boton({ texto: 'Copiar texto', icono: 'copiar', variante: 'fantasma', sm: true, clase: 'js-tes-copiar' }) +
      U.boton({ texto: 'Elegir la frase', icono: 'editar', variante: 'fantasma', sm: true, clase: 'js-tes-frase' }) +
      (usable ? U.boton({ texto: 'Registrar uso', icono: 'megafono', variante: 'fantasma', sm: true, clase: 'js-tes-uso' }) : '') + '</div>';
  }
  function guardarTes(d, msj) {
    return api('podcastGuardarTestimonio', d).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return r; }
      if (msj) aviso(msj);
      tes_ = null;
      cargar(true).then(function () { if (vista_ === 'testimonios' && !abierto_) cargarTestimonios(); });
      return r;
    });
  }
  function abrirTestimonio(t) {
    var recibido = !!t.enviado_en, usable = t.publicable;
    var pie = '<span style="flex:1"></span>' +
      (t.estado !== 'ARCHIVADO' ? U.boton({ texto: recibido ? 'Archivar' : 'Anular pedido', icono: 'basura', variante: 'fantasma', clase: 'js-tes-estado', datos: { estado: 'ARCHIVADO' } }) : '') +
      (t.estado === 'ARCHIVADO' ? U.boton({ texto: 'Recuperar', variante: 'fantasma', clase: 'js-tes-estado', datos: { estado: recibido ? 'RECIBIDO' : 'PEDIDO' } }) : '') +
      (t.estado === 'LISTO' || t.estado === 'USADO' ? U.boton({ texto: 'Volver a revisar', variante: 'fantasma', clase: 'js-tes-estado', datos: { estado: 'RECIBIDO' } }) : '') +
      (t.estado === 'RECIBIDO' && usable ? U.boton({ texto: 'Listo para usar', icono: 'check', variante: 'primario', clase: 'js-tes-estado', datos: { estado: 'LISTO' } }) : '') +
      (t.estado === 'RECIBIDO' && !usable ? U.boton({ texto: 'Revisado', icono: 'check', variante: 'primario', clase: 'js-tes-estado', datos: { estado: 'ARCHIVADO' } }) : '') +
      (t.capitulo_id && !abierto_ ? U.boton({ texto: 'Ir al ' + cap2(t.capitulo_numero), icono: 'derecha', variante: 'secundario', clase: 'js-tes-cap' }) : '');
    var d = U.drawer({
      titulo: t.nombre || 'Testimonio',
      subtitulo: '<span class="pc2-inv__marcas">' + U.badge(t.estado_txt, TONO_TES[t.estado] || 'neutro') + (t.capitulo_numero ? U.badge(cap2(t.capitulo_numero), 'primario', true) : '') + badgeMedia(t) + '</span>',
      cuerpo: recibido ? accionesTestimonio(t) + fichaTestimonio(t) : cajaPedido(t),
      pie: pie
    });
    d.el.classList.add('sx2-drawer--ancho');
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('js-pc-copiar')) copiar(b.getAttribute('data-url'), b);
      else if (b.classList.contains('js-pc-copiar-msj')) copiarTexto(b.getAttribute('data-msj'), 'Mensaje copiado: pégalo donde quieras.');
      else if (b.classList.contains('js-tes-copiar')) copiarTexto(textoParaCopiar(t), 'Texto copiado.');
      else if (b.classList.contains('js-tes-tarjeta')) tarjetaTestimonio(t, b);
      else if (b.classList.contains('js-tes-frase')) { d.cerrar(true); formFrase(t); }
      else if (b.classList.contains('js-tes-uso')) { d.cerrar(true); formUso(t); }
      else if (b.classList.contains('js-tes-quitar-uso')) { d.cerrar(true); guardarTes({ testimonio_id: t.testimonio_id, quitar_uso: b.getAttribute('data-u') }, 'Uso quitado.'); }
      else if (b.classList.contains('js-tes-cap')) { d.cerrar(true); abrir(t.capitulo_id, 'testimonio'); }
      else if (b.classList.contains('js-tes-estado')) {
        var est = b.getAttribute('data-estado');
        d.cerrar(true);
        guardarTes({ testimonio_id: t.testimonio_id, estado: est }, est === 'LISTO' ? 'Listo para usar en contenido.' : est === 'ARCHIVADO' ? 'Archivado.' : 'Guardado.');
      }
    });
  }
  function textoParaCopiar(t) {
    var firma = t.permiso === 'anonimo' ? 'Invitado de Vida de Contratistas' : [t.nombre, [t.cargo, t.empresa].filter(Boolean).join(', ')].filter(Boolean).join(' — ');
    return [fraseDe(t) ? '«' + fraseDe(t) + '»' : '', t.texto, t.agradecimiento, firma + (t.capitulo_numero ? ' · ' + cap2(t.capitulo_numero) : '')].filter(Boolean).join('\n\n');
  }
  function copiarTexto(txt, ok) {
    var listo = function () { aviso(ok || 'Copiado.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(listo, function () { window.prompt('Copia el texto:', txt); });
    else window.prompt('Copia el texto:', txt);
  }
  function formFrase(t) {
    U.formulario({
      titulo: 'La frase para el contenido', boton: 'Guardar',
      campos: '<p class="pc2-ayuda">La que va en la tarjeta para redes y al copiar. Si la dejas vacía se usa ' + (t.frase ? 'la frase que escribió el invitado' : 'el inicio de su testimonio') + '. Respeta sus palabras: puedes acortar, no inventar.</p>' +
        U.campo('Frase destacada', '<textarea class="sx2-input" name="frase_destacada" rows="3" maxlength="200">' + esc(t.frase_destacada || t.frase || fraseDe(t)) + '</textarea>') +
        U.campo('Nota del equipo', '<textarea class="sx2-input" name="nota" rows="2" maxlength="1000" placeholder="Opcional: minuto del video que sirve, idea de reel…">' + esc(t.nota || '') + '</textarea>'),
      enviar: function (x) { return api('podcastGuardarTestimonio', { testimonio_id: t.testimonio_id, frase_destacada: x.frase_destacada, nota: x.nota }); },
      aviso: 'Guardado.',
      listo: function () { tes_ = null; cargar(true).then(function () { cargarTestimonios(); }); }
    });
  }
  function formUso(t) {
    U.formulario({
      titulo: 'Registrar dónde se usó', boton: 'Registrar',
      campos: '<p class="pc2-ayuda">Así se sabe cuánto contenido sale de los testimonios. El testimonio pasa a «Usados».</p>' +
        U.campo('Dónde', '<select class="sx2-input" name="canal">' + ((tes_ && tes_.canales) || ['Reel de Instagram', 'TikTok', 'Otro']).map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select>') +
        '<div class="pc2-form-fila">' + U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" value="' + esc((datos_ && datos_.hoy) || '') + '">') +
        U.campo('Enlace', '<input class="sx2-input" name="enlace" maxlength="300" placeholder="Opcional">') + '</div>' +
        U.campo('Nota', '<input class="sx2-input" name="nota" maxlength="300" placeholder="Opcional: qué parte se usó">'),
      enviar: function (x) { return api('podcastGuardarTestimonio', { testimonio_id: t.testimonio_id, uso: x }); },
      aviso: 'Uso registrado.',
      listo: function () { tes_ = null; filtroTes_ = 'USADO'; cargar(true).then(function () { cargarTestimonios(); }); }
    });
  }
  function pedirTestimonio(capituloId, boton) {
    if (boton) boton.disabled = true;
    api('podcastPedirTestimonio', { capitulo_id: capituloId }).then(function (r) {
      if (!r || !r.ok) { if (boton) boton.disabled = false; aviso((r && r.message) || 'No se pudo crear el enlace.', 'error'); return; }
      tes_ = null;
      cargar(true).then(function () {
        var c = porId(capituloId);
        if (abierto_) { pestana_ = 'testimonio'; conservarScroll(pintarCapitulo); }
        api('podcastTestimonios', {}).then(function (rr) {
          if (rr && rr.ok) tes_ = rr.data;
          if (vista_ === 'testimonios' && !abierto_) { filtroTes_ = 'PEDIDO'; conservarScroll(pintar); }
          var t = testimonio(r.data.testimonio_id) || (c && c.testimonio);
          if (t && !abierto_) abrirTestimonio(t);
        });
      });
    });
  }
  function tabTestimonio(c) {
    var t = c.testimonio;
    if (!t) {
      return U.card({ titulo: 'Testimonio del invitado', icono: 'corazon', cuerpo: '<p class="pc2-ayuda">Pídele a ' + esc(c.invitado || 'el invitado') + ' que deje su testimonio o agradecimiento: cómo vivió el podcast, en texto, audio o video, con su permiso de publicación. ' +
        'Se manda por WhatsApp junto con el agradecimiento y llega a Podcast › Testimonios para sacar contenido.</p>' +
        U.boton({ texto: 'Pedir testimonio', icono: 'corazon', variante: 'primario', clase: 'js-pc-pedir-tes', datos: { id: c.capitulo_id } }) });
    }
    if (!t.enviado_en) return U.card({ titulo: 'Testimonio del invitado', icono: 'corazon', sub: 'Esperando que lo deje', cuerpo: cajaPedido(t) });
    return U.card({ titulo: 'Testimonio del invitado', icono: 'corazon', sub: t.estado_txt,
      accion: { texto: 'Abrir', clase: 'js-pc-testimonio', datos: { id: t.testimonio_id } },
      cuerpo: accionesTestimonio(t) + fichaTestimonio(t) });
  }
  // Tarjeta para redes 1080×1350 (formato de Instagram): la frase, quién la dijo y la marca.
  function tarjetaTestimonio(t, boton) {
    if (!t.publicable) return;
    var anon = t.permiso === 'anonimo';
    var fotoSrc = anon ? '' : (t.foto_url || t.foto_invitado || (t.youtube_id ? 'https://i.ytimg.com/vi/' + encodeURIComponent(t.youtube_id) + '/hqdefault.jpg' : ''));
    if (boton) boton.disabled = true;
    Promise.all([cargarImg(rutaRecurso('assets/podcast/logo-vdc.webp')), cargarImg(fotoSrc)]).then(function (imgs) {
      if (boton) boton.disabled = false;
      var logo = imgs[0], foto = imgs[1];
      var W = 1080, H = 1350, c = document.createElement('canvas');
      c.width = W; c.height = H;
      var x = c.getContext('2d');
      x.fillStyle = '#0E0F12'; x.fillRect(0, 0, W, H);
      // Franjas de obra en la esquina de abajo.
      x.save(); x.beginPath(); x.rect(0, H - 120, W, 120); x.clip();
      x.fillStyle = '#FC6902'; x.globalAlpha = 0.9;
      for (var s = -120; s < W + 120; s += 56) { x.beginPath(); x.moveTo(s, H); x.lineTo(s + 28, H); x.lineTo(s + 148, H - 120); x.lineTo(s + 120, H - 120); x.closePath(); x.fill(); }
      x.restore(); x.globalAlpha = 1;
      if (logo) x.drawImage(logo, 72, 64, 170, 170);
      x.font = 'italic 44px Norican, "Brush Script MT", cursive'; x.fillStyle = '#FC6902';
      x.fillText('Lo que dicen nuestros invitados', 270, 168);
      // Comillas y la frase: el tamaño baja hasta que entra.
      // La frase va centrada entre la cabecera y quién lo dice, con las comillas encima.
      var frase = fraseDe(t), tam = 80, L, alto;
      var arriba = 300, abajo = H - 120 - 250, tope = abajo - arriba - 150;
      do {
        x.font = '800 ' + tam + 'px "Archivo", "Arial Black", Arial, sans-serif';
        L = lineas(x, frase, W - 160, 9);
        alto = L.length * tam * 1.18;
        tam -= 4;
      } while (alto > tope && tam > 36);
      tam += 4;
      var y0 = arriba + 150 + Math.max(0, (abajo - arriba - 150 - alto) / 2);
      x.font = '900 220px "Archivo Black", "Arial Black", sans-serif'; x.fillStyle = '#FC6902';
      x.fillText('“', 60, y0 + 20);
      x.font = '800 ' + tam + 'px "Archivo", "Arial Black", Arial, sans-serif';
      x.fillStyle = '#F2F0EC';
      var y = y0 + tam;
      L.forEach(function (l) { x.fillText(l, 80, y); y += tam * 1.18; });
      // Quién lo dice.
      var yf = H - 120 - 210, xt = 80;
      if (foto) {
        var r = 78, cx = 80 + r, cy = yf + r;
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.closePath(); x.clip();
        var k = Math.max(2 * r / foto.width, 2 * r / foto.height);
        x.drawImage(foto, cx - foto.width * k / 2, cy - foto.height * k / 2.6, foto.width * k, foto.height * k);
        x.restore();
        x.strokeStyle = '#FC6902'; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
        xt = 80 + 2 * r + 36;
      }
      x.fillStyle = '#FFFFFF'; x.font = '900 46px "Archivo", "Arial Black", sans-serif';
      lineas(x, anon ? 'Invitado del podcast' : String(t.nombre || '').toUpperCase(), W - xt - 80, 1).forEach(function (l) { x.fillText(l, xt, yf + 70); });
      x.fillStyle = '#F5D0B5'; x.font = '600 32px Arial, sans-serif';
      var sub = anon ? (t.capitulo_numero ? cap2(t.capitulo_numero) : '') : [[t.cargo, t.empresa].filter(Boolean).join(' · '), t.capitulo_numero ? cap2(t.capitulo_numero) : ''].filter(Boolean).join('  ·  ');
      lineas(x, sub, W - xt - 80, 2).forEach(function (l, i) { x.fillText(l, xt, yf + 118 + i * 40); });
      x.fillStyle = '#A7A9B0'; x.font = '600 28px Arial, sans-serif';
      x.fillText('@vidadecontratistas', W - 80 - x.measureText('@vidadecontratistas').width, H - 150);
      try {
        c.toBlob(function (b) {
          if (!b) { aviso('El navegador no permitió armar la tarjeta.', 'error'); return; }
          var a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = 'testimonio-' + (t.capitulo_numero ? cap2(t.capitulo_numero).replace(' ', '') + '-' : '') + normaliza(anon ? 'invitado' : t.nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
          aviso('Tarjeta descargada (1080×1350, para Instagram).' + (foto || anon ? '' : ' Sin foto: no se pudo cargar.'));
        }, 'image/png');
      } catch (e) { aviso('El navegador no permitió armar la tarjeta.', 'error'); }
    });
  }

  // --- Comercial: ficha de prospecto de cada invitado y el provecho (06-12) -----------------
  var TONO_PROS = { nuevo: 'neutro', contactado: 'primario', reunion: 'primario', propuesta: 'alerta', cliente: 'ok', no_se_dio: 'neutro' };
  function com() { return (datos_ && datos_.comercial) || { fichas: [], totales: {}, estados: [], tipos: [], lineas: [], por_linea: {} }; }
  function fichaPros(id) { return com().fichas.filter(function (x) { return x.capitulo_id === id; })[0]; }
  function nombreDe(lista, clave) { var x = (lista || []).filter(function (e) { return e.clave === clave; })[0]; return x ? x.nombre : clave; }
  function pesos(n) { return '$' + miles(Math.round(Number(n) || 0)); }
  function pesosCorto(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return '$' + String(Math.round(n / 1e5) / 10).replace('.', ',') + ' M';
    return pesos(n);
  }
  function badgePros(x) { return U.badge(nombreDe(com().estados, x.estado), TONO_PROS[x.estado] || 'neutro'); }
  var TONO_POT = { alto: 'ok', medio: 'alerta', bajo: 'neutro' };
  var filtroClase_ = '';
  // La clasificación de la ficha: tipo de prospecto y potencial (sin clasificar se avisa).
  function badgesClase(x) {
    if (!x.tipo && !x.potencial) return U.badge('Sin clasificar', 'alerta', true);
    return (x.tipo ? U.badge(nombreDe(com().clases, x.tipo), 'primario', true) : '') + (x.potencial ? U.badge('Potencial ' + nombreDe(com().potenciales, x.potencial).toLowerCase(), TONO_POT[x.potencial], true) : '');
  }
  function vistaComercial() {
    var C = com(), T = C.totales || {};
    var resp = quienesHacen('comercial');
    var kp = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'dinero', tono: T.monto ? 'ok' : 'neutro', etiqueta: 'Vendido', valor: pesosCorto(T.monto), unidad: plural(T.ventas || 0, 'venta', 'ventas') }) +
      U.kpi({ i: 1, icono: 'maletin', tono: T.clientes ? 'ok' : 'neutro', etiqueta: 'Invitados clientes', valor: T.clientes || 0, unidad: (T.conversion || 0) + '% de ' + (T.invitados || 0) }) +
      U.kpi({ i: 2, icono: 'persona', tono: 'primario', etiqueta: 'Contactos y oportunidades', valor: (T.contactos || 0) + ' · ' + (T.oportunidades || 0), unidad: 'nombrados · líneas con interés' }) +
      U.kpi({ i: 3, icono: 'equipo', tono: T.referidos ? 'ok' : 'neutro', etiqueta: 'Referidos al podcast', valor: T.referidos || 0 }) +
      U.kpi({ i: 4, icono: 'ojo', tono: 'neutro', etiqueta: 'Alcance de los capítulos', valor: miles(T.vistas || 0), unidad: 'vistas' }) +
      '</div>';
    // El embudo: cuántos invitados llegaron a cada estado.
    var maxN = Math.max(1, T.invitados || 0);
    var embudo = [['Invitados', T.invitados], ['Contactados', T.contactados], ['Con reunión', T.reuniones], ['Con propuesta', T.propuestas], ['Clientes', T.clientes]].map(function (e, i) {
      return '<li><span>' + esc(e[0]) + '</span>' + U.barra(100 * (e[1] || 0) / maxN, i === 4 ? 'ok' : 'primario') + '<b>' + (e[1] || 0) + '</b></li>';
    }).join('') + (T.no_se_dio ? '<li class="sx2-tenue"><span>No se dio</span><span></span><b>' + T.no_se_dio + '</b></li>' : '');
    var lineas = (C.lineas || []).map(function (l) {
      var x = C.por_linea[l] || {};
      return '<tr><td>' + esc(l) + '</td><td>' + (x.oportunidades || 0) + '</td><td>' + (x.ventas || 0) + '</td><td>' + (x.monto ? pesos(x.monto) : '—') + '</td></tr>';
    }).join('');
    var orden = ['propuesta', 'reunion', 'contactado', 'nuevo', 'cliente', 'no_se_dio'], ordPot = ['alto', 'medio', 'bajo', ''];
    var todas = C.fichas || [];
    var fichas = todas.filter(function (x) { return !filtroClase_ || x.tipo === filtroClase_; }).sort(function (a, b) {
      return (b.proxima_vencida ? 1 : 0) - (a.proxima_vencida ? 1 : 0) || orden.indexOf(a.estado) - orden.indexOf(b.estado) || ordPot.indexOf(a.potencial) - ordPot.indexOf(b.potencial) || b.numero - a.numero;
    });
    var opsClase = [{ id: '', texto: 'Todos (' + todas.length + ')' }].concat((C.clases || []).map(function (k) { var n = (T.por_clase || {})[k.clave] || 0; return { id: k.clave, texto: k.nombre + (n ? ' (' + n + ')' : '') }; }));
    var completar = C.por_completar ? '<div class="pc2-completar"><div><b>' + plural(C.por_completar, 'ficha puede completarse', 'fichas pueden completarse') + ' con lo que el invitado contó en su capítulo.</b>' +
      '<p class="pc2-ayuda">Perfil, necesidades, cómo abordarlo, redes y una clasificación sugerida (tipo, potencial y líneas). Solo se llena lo que está vacío: nada de lo anotado se cambia. Después se revisa y se corrige en cada ficha.</p></div>' +
      U.boton({ texto: 'Completar con lo que contaron en el podcast', icono: 'destello', variante: 'primario', clase: 'js-pc-completar' }) + '</div>' : '';
    var filas = fichas.map(function (x, i) {
      var quien = [x.cargo, x.empresa].filter(Boolean).join(' · ');
      var prox = x.cerrado ? '' : (x.proxima_accion || x.proxima_fecha)
        ? '<span class="pc2-pros__prox' + (x.proxima_vencida ? ' pc2-rojo' : '') + '">' + U.ico('calendario', 12) + ' ' + esc(x.proxima_accion || 'Próxima acción') + (x.proxima_fecha ? ' · ' + esc(fechaCorta(x.proxima_fecha)) : '') + (x.proxima_vencida ? ' · atrasada' : '') + '</span>'
        : '<span class="sx2-tenue pc2-pros__prox">Sin próxima acción</span>';
      return '<button type="button" class="pc2-pros sx2-entra js-pc-prospecto" style="--i:' + i + '" data-id="' + esc(x.capitulo_id) + '">' +
        '<span class="pc2-pros__quien"><span class="pc2-prep__cap">' + cap2(x.numero) + '</span><strong>' + esc(x.invitado) + '</strong>' + (quien ? '<span class="sx2-tenue">' + esc(quien) + '</span>' : '') + prox + '</span>' +
        '<span class="pc2-pros__estado">' + badgePros(x) + '<span class="pc2-inv__marcas">' + badgesClase(x) + '</span>' + (x.lineas.length ? '<span class="pc2-inv__marcas">' + x.lineas.map(function (l) { return U.badge(l, 'primario', true); }).join('') + '</span>' : '') + '</span>' +
        '<span class="pc2-pros__num" title="Contactos que nombró · oportunidades · referidos que trajo · vistas del capítulo">' +
          U.ico('persona', 12) + ' ' + x.contactos.length + ' · ' + U.ico('diana', 12) + ' ' + x.oportunidades.length + ' · ' + U.ico('equipo', 12) + ' ' + x.referidos.length + ' · ' + U.ico('ojo', 12) + ' ' + miles(x.vistas || 0) + '</span>' +
        '<span class="pc2-pros__monto">' + (x.monto ? '<b>' + pesos(x.monto) + '</b>' : '<span class="sx2-tenue">—</span>') + '</span></button>';
    }).join('');
    return kp +
      '<div class="pc2-com-grilla">' +
      U.card({ i: 5, titulo: 'Embudo de los invitados', icono: 'tendencia', cuerpo: '<ul class="pc2-embudo">' + embudo + '</ul>' }) +
      U.card({ i: 6, titulo: 'Por línea de negocio', icono: 'maletin', cuerpo: '<table class="pc2-tabla"><thead><tr><th>Línea</th><th>Oportunidades</th><th>Ventas</th><th>Monto</th></tr></thead><tbody>' + lineas + '</tbody></table>' }) +
      '</div>' +
      U.card({ i: 7, titulo: 'Fichas de prospecto', icono: 'maletin', sub: plural(fichas.length, 'invitado', 'invitados') + (T.vencidas ? ' · ' + plural(T.vencidas, 'acción atrasada', 'acciones atrasadas') : ''),
        cuerpo: '<p class="pc2-ayuda">Cada invitado es un prospecto. ' + (resp.length ? '<b>' + esc(resp.join(' y ')) + '</b> (Comercial)' : 'Quien cumple la función Comercial') +
          ' lo llama en los días siguientes a la grabación, con la derivación en la mano, y anota aquí cada gestión, lo que se le propone y lo que se vende. Con «Editar ficha» lo clasifica: qué tipo de prospecto es y cuánto potencial tiene.</p>' +
          completar + '<nav class="pc2-tabs">' + U.segmento(opsClase, filtroClase_, 'js-pc-clase') + '</nav>' +
          (filas ? '<div class="pc2-prosl">' + filas + '</div>' : U.vacio({ icono: 'maletin', titulo: filtroClase_ ? 'Nadie con esta clasificación' : 'Aún no hay invitados' })) });
  }
  function abrirProspecto(id) {
    var x = fichaPros(id);
    if (!x) return;
    var C = com();
    var tel = String(x.telefono || '').replace(/\D/g, '');
    if (tel.length === 9 && tel[0] === '9') tel = '56' + tel;
    var datos = [['Empresa', esc(x.empresa)], ['Rubro', esc(x.rubro)],
      ['Teléfono', x.telefono ? '<a href="tel:' + esc(x.telefono.replace(/\s+/g, '')) + '">' + esc(x.telefono) + '</a>' + (tel.length >= 8 ? ' · <a href="https://wa.me/' + tel + '" target="_blank" rel="noopener">WhatsApp</a>' : '') : ''],
      ['Correo', x.correo ? '<a href="mailto:' + esc(x.correo) + '">' + esc(x.correo) + '</a>' : ''],
      ['¿Ya era cliente?', x.es_cliente === 'si' ? 'Sí' + (x.cliente_nombre ? ' · ' + esc(x.cliente_nombre) : ' <span class="sx2-tenue">(falta elegir cuál en el maestro)</span>') : x.es_cliente === 'no' ? 'No' : ''],
      ['Responsable', esc(x.responsable_nombre || x.responsable)],
      ['Próxima acción', x.cerrado ? '' : esc([x.proxima_accion, x.proxima_fecha ? fechaCorta(x.proxima_fecha) : ''].filter(Boolean).join(' · ')) + (x.proxima_vencida ? ' <b class="pc2-rojo">atrasada</b>' : '')]]
      .filter(function (d) { return d[1]; }).map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + d[1] + '</dd></div>'; }).join('');
    var provecho = '<div class="pc2-provecho">' + [[pesos(x.monto), 'vendido'], [x.contactos.length, 'contactos nombrados'], [x.oportunidades.length, 'oportunidades'], [x.referidos.length, 'referidos al podcast'], [miles(x.vistas || 0), 'vistas del capítulo']]
      .map(function (k) { return '<span><b>' + esc(k[0]) + '</b>' + esc(k[1]) + '</span>'; }).join('') + '</div>';
    var der = (x.contactos.length || x.oportunidades.length)
      ? '<h4>Lo que dejó la derivación</h4>' +
        (x.oportunidades.length ? '<ul class="pc2-refs">' + x.oportunidades.map(function (o) { return '<li><span><b>' + esc(o.linea) + '</b> <span class="sx2-tenue">· interés ' + esc(o.interes) + (o.nota ? ' · ' + esc(o.nota) : '') + '</span></span></li>'; }).join('') + '</ul>' : '') +
        (x.contactos.length ? '<p class="pc2-ayuda" style="margin-top:8px">Personas que nombró:</p><ul class="pc2-refs">' + x.contactos.map(function (c) {
          return '<li><span><b>' + esc(c.nombre) + '</b> <span class="sx2-tenue">' + esc([c.cargo, c.empresa, c.telefono, c.correo].filter(Boolean).join(' · ')) + (c.autoriza === 'no' ? ' · no autoriza usar su nombre' : c.autoriza === 'consultar' ? ' · consultar antes de nombrarlo' : '') + '</span></span></li>';
        }).join('') + '</ul>' : '')
      : '<h4>Lo que dejó la derivación</h4><p class="pc2-ayuda">' + (x.derivacion ? 'La derivación de este capítulo todavía no tiene contactos ni oportunidades.' : 'Este capítulo aún no tiene derivación a comercial.') + '</p>';
    var refs = x.referidos.length ? '<h4>Referidos que trajo al podcast</h4><ul class="pc2-refs">' + x.referidos.map(function (r) { return '<li><span><b>' + esc(r.nombre) + '</b></span>' + U.badge(r.capitulo ? 'Con capítulo' : 'Invitado', r.capitulo ? 'ok' : 'neutro', true) + '</li>'; }).join('') + '</ul>' : '';
    var gest = '<h4>Gestiones <span class="sx2-tenue">' + x.gestiones.length + '</span></h4>' + (x.gestiones.length ? '<ul class="pc2-gest">' + x.gestiones.map(function (g) {
      return '<li><span class="pc2-gest__cab"><b>' + esc(nombreDe(C.tipos, g.tipo)) + '</b> · ' + esc(fechaCorta(g.fecha)) + (g.con ? ' · con ' + esc(g.con) : '') + '</span><span>' + esc(g.nota) + '</span>' +
        U.boton({ soloIcono: true, icono: 'basura', titulo: 'Quitar esta gestión', variante: 'fantasma', sm: true, clase: 'js-pros-quitar-g', datos: { id: g.id } }) + '</li>';
    }).join('') + '</ul>' : '<p class="pc2-ayuda">Todavía no hay gestiones. La primera deja al prospecto «Contactado» y marca sola el paso «Llamar al invitado».</p>');
    var ventas = '<h4>Ventas <span class="sx2-tenue">' + (x.monto ? pesos(x.monto) : '') + '</span></h4>' + (x.ventas.length ? '<ul class="pc2-gest">' + x.ventas.map(function (v) {
      return '<li><span class="pc2-gest__cab"><b>' + pesos(v.monto) + '</b> · ' + esc(v.linea) + ' · ' + esc(fechaCorta(v.fecha)) + (v.cliente ? ' · ' + esc(v.cliente) : '') + '</span>' + (v.detalle ? '<span>' + esc(v.detalle) + '</span>' : '') +
        U.boton({ soloIcono: true, icono: 'basura', titulo: 'Quitar esta venta', variante: 'fantasma', sm: true, clase: 'js-pros-quitar-v', datos: { id: v.id } }) + '</li>';
    }).join('') + '</ul>' : '<p class="pc2-ayuda">Sin ventas anotadas. Una venta deja al prospecto «Cliente».</p>');
    var d = U.drawer({
      titulo: x.invitado,
      subtitulo: '<span class="pc2-inv__marcas">' + badgePros(x) + U.badge(cap2(x.numero), 'primario', true) + badgesClase(x) + x.lineas.map(function (l) { return U.badge(l, 'neutro', true); }).join('') + '</span>',
      cuerpo: '<div class="pc2-pros-ficha">' + provecho + '<dl class="pc2-epi__datos">' + datos + '</dl>' + (x.nota ? '<p class="pc2-paso__nota">' + U.ico('comentario', 12) + ' ' + esc(x.nota) + '</p>' : '') +
        sabido(x) + gest + ventas + der + refs + '</div>',
      pie: U.boton({ texto: 'Ir al ' + cap2(x.numero), icono: 'derecha', variante: 'fantasma', clase: 'js-pros-cap' }) + '<span style="flex:1"></span>' +
        U.boton({ texto: 'Editar ficha', icono: 'editar', variante: 'fantasma', clase: 'js-pros-editar' }) +
        U.boton({ texto: 'Anotar venta', icono: 'dinero', variante: 'secundario', clase: 'js-pros-venta' }) +
        U.boton({ texto: 'Anotar gestión', icono: 'comentario', variante: 'primario', clase: 'js-pros-gestion' })
    });
    d.el.classList.add('sx2-drawer--ancho');
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (!b) return;
      var cl = b.classList;
      if (cl.contains('js-pros-gestion')) { d.cerrar(true); formGestion(x); }
      else if (cl.contains('js-pros-venta')) { d.cerrar(true); formVenta(x); }
      else if (cl.contains('js-pros-editar')) { d.cerrar(true); formProspecto(x); }
      else if (cl.contains('js-pros-cap')) { d.cerrar(true); abrir(x.capitulo_id); }
      else if (cl.contains('js-pros-quitar-g') || cl.contains('js-pros-quitar-v')) {
        var gasto = cl.contains('js-pros-quitar-v');
        U.confirmar({ titulo: gasto ? 'Quitar esta venta' : 'Quitar esta gestión', texto: 'Se quita de la ficha de ' + x.invitado + '.', boton: 'Quitar', peligro: true }).then(function (si) {
          if (!si) return;
          var dd = { capitulo_id: x.capitulo_id };
          dd[gasto ? 'quitar_venta' : 'quitar_gestion'] = b.getAttribute('data-id');
          guardarProspecto(dd, x.capitulo_id);
        });
      }
    });
  }
  // Lo que se sabe del invitado por su capítulo: perfil, necesidades, cómo abordarlo y redes.
  function sabido(x) {
    var tx = [['Quién es', x.perfil], ['Qué necesita o le preocupa', x.necesidades], ['Cómo abordarlo', x.abordaje], ['Redes', x.redes]].filter(function (k) { return k[1]; });
    if (!tx.length) return '';
    return tx.map(function (k) { return '<h4>' + k[0] + '</h4><p class="pc2-texto">' + esc(k[1]).replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') + '</p>'; }).join('') +
      (x.fuente ? '<p class="sx2-tenue pc2-fuente">Fuente: ' + esc(x.fuente) + (x.url ? ' · <a href="' + esc(x.url) + '" target="_blank" rel="noopener">ver el capítulo</a>' : '') + '</p>' : '');
  }
  function guardarProspecto(d, reabrir) {
    return api('podcastGuardarProspecto', d).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return r; }
      return cargar(true).then(function () { if (reabrir) abrirProspecto(reabrir); return r; });
    });
  }
  function opciones(lista, actual) { return lista.map(function (e) { return '<option value="' + esc(e.clave) + '"' + (e.clave === actual ? ' selected' : '') + '>' + esc(e.nombre) + '</option>'; }).join(''); }
  function nombresContactos(x) { return x.contactos.map(function (c) { return c.nombre; }); }
  function formGestion(x) {
    var C = com();
    var conOps = [x.invitado].concat(nombresContactos(x));
    U.formulario({
      titulo: 'Anotar gestión', subtitulo: '<span class="sx2-tenue">' + esc(cap2(x.numero) + ' · ' + x.invitado) + '</span>', boton: 'Anotar',
      campos: '<div class="pc2-form-fila">' + U.campo('¿Cómo fue?', '<select class="sx2-select" name="tipo">' + opciones(C.tipos, 'llamada') + '</select>') +
          U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" value="' + esc(datos_.hoy) + '">') + '</div>' +
        U.campo('Con quién', '<input class="sx2-input" name="con" list="pc2-con" maxlength="120" value="' + esc(x.invitado) + '"><datalist id="pc2-con">' + conOps.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>', 'El invitado o una de las personas que nombró.') +
        U.campo('Qué se conversó', '<textarea class="sx2-input" name="nota" rows="4" maxlength="1500" required placeholder="Qué necesita, qué se le ofreció, cómo quedó…"></textarea>') +
        '<div class="pc2-form-fila">' + U.campo('Estado del prospecto', '<select class="sx2-select" name="estado">' + opciones(C.estados, x.estado === 'nuevo' ? 'contactado' : x.estado) + '</select>') +
          U.campo('Próxima acción', '<input class="sx2-input" name="proxima_accion" maxlength="300" value="' + esc(x.proxima_accion) + '" placeholder="Ej.: enviar propuesta GDE">') + '</div>' +
        U.campo('Fecha de la próxima acción', '<input class="sx2-input" type="date" name="proxima_fecha" value="' + esc(x.proxima_fecha) + '">', 'Aparece en «Lo mío» de quien lleva la ficha.'),
      enviar: function (v) {
        if (!v.nota) return Promise.resolve({ ok: false, message: 'Escribe qué se conversó.' });
        return api('podcastGuardarProspecto', { capitulo_id: x.capitulo_id, gestion: { tipo: v.tipo, fecha: v.fecha, con: v.con, nota: v.nota }, estado: v.estado, proxima_accion: v.proxima_accion, proxima_fecha: v.proxima_fecha });
      },
      aviso: 'Gestión anotada.', listo: function () { cargar(true).then(function () { abrirProspecto(x.capitulo_id); }); }
    });
  }
  function formVenta(x) {
    var C = com();
    U.formulario({
      titulo: 'Anotar venta', subtitulo: '<span class="sx2-tenue">' + esc(cap2(x.numero) + ' · ' + x.invitado) + '</span>', boton: 'Anotar',
      campos: '<p class="pc2-ayuda">Lo que se vendió gracias a este invitado: a él o a alguien que nombró o recomendó. Así se mide el provecho del capítulo.</p>' +
        '<div class="pc2-form-fila">' + U.campo('Línea', '<select class="sx2-select" name="linea">' + (C.lineas || []).map(function (l) { return '<option' + (x.lineas[0] === l ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>') +
          U.campo('Monto (pesos)', '<input class="sx2-input" name="monto" inputmode="numeric" required placeholder="1.200.000">') + '</div>' +
        '<div class="pc2-form-fila">' + U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" value="' + esc(datos_.hoy) + '">') +
          U.campo('A quién', '<input class="sx2-input" name="cliente" list="pc2-cli" maxlength="160" value="' + esc(x.empresa || x.invitado) + '"><datalist id="pc2-cli">' + [x.empresa || x.invitado].concat(nombresContactos(x)).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>') + '</div>' +
        U.campo('Detalle', '<textarea class="sx2-input" name="detalle" rows="2" maxlength="600" placeholder="Opcional: plan, cantidad, contrato…"></textarea>'),
      enviar: function (v) { return api('podcastGuardarProspecto', { capitulo_id: x.capitulo_id, venta: v }); },
      aviso: 'Venta anotada.', listo: function () { cargar(true).then(function () { abrirProspecto(x.capitulo_id); }); }
    });
  }
  function formProspecto(x) {
    var C = com();
    U.formulario({
      titulo: 'Ficha de prospecto', subtitulo: '<span class="sx2-tenue">' + esc(cap2(x.numero) + ' · ' + x.invitado) + '</span>', boton: 'Guardar', ancho: true,
      campos: '<div class="pc2-form-fila">' + U.campo('Tipo de prospecto', '<select class="sx2-select" name="tipo"><option value="">Sin clasificar</option>' + opciones(C.clases || [], x.tipo) + '</select>', (C.clases || []).map(function (k) { return k.nombre + ': ' + k.ayuda; }).join(' ')) +
          U.campo('Potencial', '<select class="sx2-select" name="potencial"><option value="">Sin clasificar</option>' + opciones(C.potenciales || [], x.potencial) + '</select>') + '</div>' +
        '<div class="pc2-form-fila">' + U.campo('Estado', '<select class="sx2-select" name="estado">' + opciones(C.estados, x.estado) + '</select>') +
          U.campo('¿Ya era cliente?', '<select class="sx2-select" name="es_cliente"><option value="">Sin revisar</option><option value="si"' + (x.es_cliente === 'si' ? ' selected' : '') + '>Sí</option><option value="no"' + (x.es_cliente === 'no' ? ' selected' : '') + '>No</option></select>', 'Lo que se revisa antes de la grabación para Felipe.') + '</div>' +
        // E4-d (17-12-2026): si ya es cliente, cuál es en el maestro de clientes de SIGSO.
        '<div class="js-pc2-maestro"' + (x.es_cliente === 'si' ? '' : ' hidden') + '>' + U.campo('Cliente en el maestro',
          '<select class="sx2-select" name="cliente_id"><option value="">— Elegir —</option>' + (x.cliente_id ? '<option value="' + esc(x.cliente_id) + '" selected>' + esc(x.cliente_nombre || x.cliente_id) + '</option>' : '') + '</select>',
          (window.SigsoAdminClientes ? '¿No está? <a href="#" class="js-pc2-maestro-nuevo">Créalo en el maestro</a> (se guarda la ficha y queda enlazado).' : '')) + '</div>' +
        '<fieldset class="pc2-fieldset"><legend>Líneas de interés</legend>' + (C.lineas || []).map(function (l) {
          return '<label class="pc2-opcion"><input type="checkbox" name="linea" value="' + esc(l) + '"' + (x.lineas.indexOf(l) !== -1 ? ' checked' : '') + '> ' + esc(l) + '</label>'; }).join('') + '</fieldset>' +
        '<div class="pc2-form-fila">' + U.campo('Próxima acción', '<input class="sx2-input" name="proxima_accion" maxlength="300" value="' + esc(x.proxima_accion) + '">') +
          U.campo('Fecha', '<input class="sx2-input" type="date" name="proxima_fecha" value="' + esc(x.proxima_fecha) + '">') + '</div>' +
        '<div class="pc2-form-fila">' + U.campo('Rubro', '<input class="sx2-input" name="rubro" maxlength="160" value="' + esc(x.rubro) + '">') +
          U.campo('Teléfono', '<input class="sx2-input" name="telefono" maxlength="60" value="' + esc(x.telefono) + '">') + '</div>' +
        '<div class="pc2-form-fila">' + U.campo('Empresa', '<input class="sx2-input" name="empresa" maxlength="160" value="' + esc(x.empresa) + '">') +
          U.campo('Correo', '<input class="sx2-input" type="email" name="correo" maxlength="160" value="' + esc(x.correo) + '">') + '</div>' +
        U.campo('Quién es', '<textarea class="sx2-input" name="perfil" rows="4" maxlength="3000">' + esc(x.perfil) + '</textarea>') +
        U.campo('Qué necesita o le preocupa', '<textarea class="sx2-input" name="necesidades" rows="4" maxlength="3000">' + esc(x.necesidades) + '</textarea>') +
        U.campo('Cómo abordarlo', '<textarea class="sx2-input" name="abordaje" rows="4" maxlength="3000">' + esc(x.abordaje) + '</textarea>') +
        U.campo('Redes', '<input class="sx2-input" name="redes" maxlength="600" value="' + esc(x.redes) + '">') +
        U.campo('Responsable', '<select class="sx2-select" name="responsable"><option value="">— Sin responsable —</option>' + (datos_.personas || []).map(function (p) {
          return '<option value="' + esc(p.email) + '"' + (p.email === x.responsable ? ' selected' : '') + '>' + esc(p.nombre) + '</option>'; }).join('') + '</select>', 'Ve las próximas acciones en «Lo mío».') +
        U.campo('Nota', '<textarea class="sx2-input" name="nota" rows="3" maxlength="2000" placeholder="Lo que conviene saber de este prospecto">' + esc(x.nota) + '</textarea>'),
      enviar: function (v, form) {
        v.capitulo_id = x.capitulo_id;
        v.lineas = [].slice.call(form.querySelectorAll('input[name=linea]:checked')).map(function (i) { return i.value; });
        delete v.linea;
        if (v.es_cliente !== 'si') v.cliente_id = '';
        return api('podcastGuardarProspecto', v);
      },
      alMontar: function (form, d) {
        var caja = form.querySelector('.js-pc2-maestro'), sel = form.querySelector('[name=cliente_id]');
        form.querySelector('[name=es_cliente]').addEventListener('change', function (ev) { caja.hidden = ev.target.value !== 'si'; });
        if (window.SigsoAdminClientes) SigsoAdminClientes.lista().then(function (l) {
          sel.innerHTML = '<option value="">— Elegir —</option>' + l.filter(function (c) { return c.activo || c.cliente_id === x.cliente_id; }).map(function (c) {
            return '<option value="' + esc(c.cliente_id) + '"' + (c.cliente_id === x.cliente_id ? ' selected' : '') + '>' + esc(c.razon_social + (c.rut ? ' · ' + c.rut : '')) + '</option>'; }).join('');
        });
        var nuevo = form.querySelector('.js-pc2-maestro-nuevo');
        if (nuevo) nuevo.addEventListener('click', function (ev) {
          ev.preventDefault();
          d.cerrar();
          SigsoAdminClientes.nuevo(function (c) {
            api('podcastGuardarProspecto', { capitulo_id: x.capitulo_id, es_cliente: 'si', cliente_id: c.cliente_id }).then(function () { cargar(true).then(function () { abrirProspecto(x.capitulo_id); }); });
          }, x.empresa);
        });
      },
      aviso: 'Ficha guardada.', listo: function () { cargar(true).then(function () { abrirProspecto(x.capitulo_id); }); }
    });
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

  // Envíos: elegir personas y buscar, repintando solo la lista.
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t.classList || !env_) return;
    if (t.classList.contains('js-env-formato')) { formatoEnv_ = t.value; return; }
    if (t.classList.contains('js-env-sel')) { if (t.checked) selEnv_[t.value] = 1; else delete selEnv_[t.value]; }
    else if (t.classList.contains('js-env-todos')) enviosVisibles().filter(escribible).forEach(function (e) { if (t.checked) selEnv_[e.correo] = 1; else delete selEnv_[e.correo]; });
    else return;
    var foco = t.classList.contains('js-env-sel') ? t.value : '';
    repintarListaEnvios();
    var v = [].filter.call(document.querySelectorAll(foco ? '.js-env-sel' : '.js-env-todos'), function (x) { return !foco || x.value === foco; })[0];
    if (v) v.focus({ preventScroll: true });
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t.classList || !t.classList.contains('js-env-busca') || !env_) return;
    buscaEnv_ = t.value;
    repintarListaEnvios();
    var nav = document.querySelector('.pc2-env-filtros');
    if (nav) nav.classList.toggle('pc2-tabs--apagado', !!buscaEnv_.trim());
  });
  // Cerrar la página a mitad de un envío deja personas sin su correo: se avisa.
  window.addEventListener('beforeunload', function (ev) { if (enviando_) { ev.preventDefault(); ev.returnValue = ''; } });

  // Búsqueda de invitados: repinta solo la lista para no perder el foco del campo.
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t.classList || !t.classList.contains('js-pc-busca-inv') || !inv_) return;
    buscaInv_ = t.value;
    var caja = document.getElementById('pc2-inv-lista');
    if (caja) caja.innerHTML = listaInvitados();
    var nav = document.querySelector('#podcast-v2 .pc2-tabs');
    if (nav) nav.classList.toggle('pc2-tabs--apagado', !!buscaInv_.trim());
  });

  document.addEventListener('click', function (ev) {
    var raiz = ev.target.closest && ev.target.closest('#podcast-v2');
    if (!raiz || ev.target.closest('#podcast-mn2')) return;
    var b = ev.target.closest('button');
    if (!b) return;
    var cl = b.classList, id = b.getAttribute('data-id');
    if (cl.contains('js-pc-vista')) { vista_ = id; abierto_ = ''; pintar(); if (id === 'envios' && !enviando_) { cargarEnvios(); revisarEntregas(); } }
    else if (cl.contains('js-pc-pestana')) { pestana_ = id; conservarScroll(pintarCapitulo); }
    else if (cl.contains('js-pc-abrir')) abrir(id);
    else if (cl.contains('js-pc-prospecto')) abrirProspecto(id);
    else if (cl.contains('js-pc-clase')) { filtroClase_ = id || ''; conservarScroll(pintar); }
    else if (cl.contains('js-pc-completar')) {
      b.disabled = true;
      api('podcastCompletarFichas', {}).then(function (r) {
        if (!r || !r.ok) { b.disabled = false; aviso((r && r.message) || 'No se pudieron completar.', 'error'); return; }
        aviso(r.data.fichas ? plural(r.data.fichas, 'ficha completada', 'fichas completadas') + ' con lo que contaron en el podcast.' : 'No había nada que completar.');
        cargar(true);
      });
    }
    else if (cl.contains('js-pc-volver')) { abierto_ = ''; window.scrollTo(0, 0); pintar(); cargar(true); }
    else if (cl.contains('js-pc-nuevo')) formNuevo();
    else if (cl.contains('js-pc-editar')) { var c = porId(id); if (c) formEditar(c); }
    else if (cl.contains('js-pc-recargar')) cargar(false);
    else if (cl.contains('js-pc-miembro')) formMiembro(id ? (datos_.equipo || []).filter(function (m) { return m.miembro_id === id; })[0] : null);
    else if (cl.contains('js-pc-editar-lista')) formLista();
    else if (cl.contains('js-pc-filtro-inv')) { filtroInv_ = id; conservarScroll(pintar); }
    else if (cl.contains('js-pc-filtro-tes')) { filtroTes_ = id; conservarScroll(pintar); }
    else if (cl.contains('js-pc-pedir-tes')) pedirTestimonio(id, b);
    else if (cl.contains('js-pc-testimonio')) {
      var ct = abierto_ && porId(abierto_);
      var tt = testimonio(id) || (ct && ct.testimonio && ct.testimonio.testimonio_id === id ? ct.testimonio : null);
      if (tt) abrirTestimonio(tt);
    }
    else if (cl.contains('js-tes-tarjeta') || cl.contains('js-tes-copiar') || cl.contains('js-tes-frase') || cl.contains('js-tes-uso')) {
      // Botones de la ficha dentro de la pestaña «Testimonio» del capítulo (fuera del panel).
      var cx = abierto_ && porId(abierto_);
      var tx = cx && cx.testimonio;
      if (!tx || b.closest('.sx2-drawer')) return;
      if (cl.contains('js-tes-tarjeta')) tarjetaTestimonio(tx, b);
      else if (cl.contains('js-tes-copiar')) copiarTexto(textoParaCopiar(tx), 'Texto copiado.');
      else if (cl.contains('js-tes-frase')) formFrase(tx);
      else formUso(tx);
    }
    else if (cl.contains('js-tes-quitar-uso') && !b.closest('.sx2-drawer')) {
      var cq = abierto_ && porId(abierto_);
      if (cq && cq.testimonio) guardarTes({ testimonio_id: cq.testimonio.testimonio_id, quitar_uso: b.getAttribute('data-u') }, 'Uso quitado.');
    }
    else if (cl.contains('js-pc-invitar')) formInvitar();
    else if (cl.contains('js-pc-correo')) { vista_ = 'envios'; window.scrollTo(0, 0); pintar(); cargarEnvios(); }
    else if (cl.contains('js-env-agregar')) formAgregarEnvios();
    else if (cl.contains('js-env-filtro')) { filtroEnv_ = id; buscaEnv_ = ''; conservarScroll(pintar); }
    else if (cl.contains('js-env-abrir')) { var en = envio(id); if (en) abrirEnvio(en); }
    else if (cl.contains('js-env-enviar')) enviarElegidos(Object.keys(selEnv_));
    else if (cl.contains('js-env-actualizar')) { b.disabled = true; cargarEnvios(); revisarEntregas(); }
    else if (cl.contains('js-env-res-cerrar')) { ultimoEnv_ = null; conservarScroll(pintar); }
    else if (cl.contains('js-env-descargar')) descargarEnvios();
    else if (cl.contains('js-pc-invitar-cap')) { var ci = porId(id); if (ci) enviarFormularioCapitulo(ci, b); }
    else if (cl.contains('js-pc-copiar')) copiar(b.getAttribute('data-url'), b);
    else if (cl.contains('js-pc-copiar-msj')) copiarTexto(b.getAttribute('data-msj'), 'Mensaje copiado: pégalo donde quieras.');
    else if (cl.contains('js-pc-abierta')) {
      b.disabled = true;
      api('podcastConfigInvitados', { abierta: !(inv_ && inv_.abierta) }).then(function (r) {
        b.disabled = false;
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
        inv_.abierta = !!r.data.abierta;
        aviso(inv_.abierta ? 'Postulación abierta activada.' : 'Postulación abierta desactivada.');
        conservarScroll(pintar);
      });
    } else if (cl.contains('js-pc-portada') || cl.contains('js-pc-invitar-ref') || cl.contains('js-pc-invitar-de')) {
      var cf = abierto_ && porId(abierto_);
      var pf = postulacion(id) || (cf && cf.invitacion && cf.invitacion.postulacion_id === id ? cf.invitacion : null);
      if (!pf) return;
      if (cl.contains('js-pc-portada')) portadaSugerida(pf, b);
      else if (cl.contains('js-pc-invitar-ref')) invitarReferido(pf, Number(b.getAttribute('data-n')));
      else formInvitar({ referido_de: pf.postulacion_id, referido_por: pf.nombre });
    } else if (cl.contains('js-pc-postulacion')) {
      var cp = abierto_ && porId(abierto_);
      var pp = postulacion(id) || (cp && cp.invitacion && cp.invitacion.postulacion_id === id ? cp.invitacion : null);
      if (pp) abrirPostulacion(pp);
    }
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
    cargar: function () { abierto_ = ''; inv_ = null; return cargar(false); },
    refrescar: function () { if (!abierto_ && !document.querySelector('.sx2-drawer')) cargar(true); },
    abrir: abrir
  };
})();
