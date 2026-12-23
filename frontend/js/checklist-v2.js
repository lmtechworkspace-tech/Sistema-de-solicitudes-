/**
 * checklist-v2.js — módulo «Checklist» (23-12-2026, backend checklist.js).
 *
 * Una lista, cinco maneras de mirarla:
 *   Lista        marcar «Hecho» y «Probado», con la ficha del punto al lado.
 *   Tablero      las cuatro etapas; se arrastra de una a otra.
 *   Seguimiento  qué necesita atención y qué se movió, con resumen para copiar.
 *   Resumen      tickets, compromisos y avance por tema, responsable y fase.
 *   Reunión      un punto a la vez, en grande.
 * Cada seguimiento puede llevar links, fotos y archivos (botones, arrastrar o Ctrl+V).
 * La etapa dice en qué va; «Detenida» es una marca aparte, con motivo. Las listas se crean
 * a mano o se traen de un Excel.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ESTADO = {
    PENDIENTE: { n: 'Pendiente', tono: 'neutro' }, EN_CURSO: { n: 'En curso', tono: 'info' }, POR_PROBAR: { n: 'Por probar', tono: 'alerta' },
    LISTO: { n: 'Cumplida', tono: 'ok' }, DESCARTADO: { n: 'Descartada', tono: 'neutro' }
  };
  var ETAPAS = ['PENDIENTE', 'EN_CURSO', 'POR_PROBAR', 'LISTO'];
  var AVANCE = ['LISTO', 'POR_PROBAR', 'EN_CURSO', 'PENDIENTE'];
  var PRIORIDADES = ['Urgente', 'Alta', 'Media', 'Baja'];
  var GRUPOS = [{ id: 'fase', texto: 'Fase', vacio: 'Sin fase' }, { id: 'tema', texto: 'Tema', vacio: 'Sin tema' }, { id: 'responsable', texto: 'Responsable', vacio: 'Sin responsable' }, { id: 'prioridad', texto: 'Prioridad', vacio: 'Sin prioridad' }];
  var VISTAS = [['lista', 'Lista', 'lista'], ['tablero', 'Tablero', 'kanban'], ['seguimiento', 'Seguimiento', 'actividad'], ['resumen', 'Resumen', 'grafico'], ['reunion', 'Reunión', 'equipo']];
  var SENALES = [['urgente', 'Urgentes'], ['atrasada', 'Atrasadas'], ['detenida', 'Detenidas'], ['fallo', 'No quedaron']];
  var PERIODOS = [['1', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['0', 'Todo']];
  var COLAS = [['atencion', 'Necesitan atención'], ['POR_PROBAR', 'Por probar'], ['urgente', 'Urgentes abiertas'], ['atrasada', 'Atrasadas'], ['detenida', 'Detenidas'], ['EN_CURSO', 'En curso'], ['abiertas', 'Todas las abiertas']];
  // Días sin moverse desde los que un punto pide atención.
  var QUIETO = { EN_CURSO: 7, POR_PROBAR: 3, PENDIENTE: 3 };
  var ACEPTA = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.pptx', MAX_ADJ = 10;
  var LLAVE = 'sigso_checklist_vista';
  var DESHECHO = 'Se deshizo el cambio';

  var listas_ = null, datos_ = null, listaId_ = '', turno_ = 0, vista_ = 'lista';
  var estado_ = '', senal_ = '', grupo_ = 'fase', resp_ = '', q_ = '', cerrados_ = {};
  var panelId_ = '', panelCerrado_ = false, ficha_ = null, fichaId_ = '', modo_ = '', marcando_ = {}, movido_ = '';
  var seleccion_ = false, marcas_ = {}, periodo_ = '7', persona_ = '', cola_ = '', reunionId_ = '', reunionPos_ = 0;
  // adj_: lo adjuntado y aún sin guardar, por formulario. verHist_ y verMov_: qué se muestra del historial.
  var adj_ = {}, linkAbierto_ = '', verHist_ = '', verMov_ = '', topeMov_ = 200;
  try {
    var g_ = JSON.parse(localStorage.getItem(LLAVE) || '{}');
    listaId_ = g_.lista || '';
    if (GRUPOS.some(function (x) { return x.id === g_.grupo; })) grupo_ = g_.grupo;
    if (VISTAS.some(function (v) { return v[0] === g_.vista; })) vista_ = g_.vista;
  } catch (e) { /* sin storage */ }

  // --- utilidades ---------------------------------------------------------------------
  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function aviso(texto, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: texto, tipo: tipo || 'exito' }); }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function recordar() { try { localStorage.setItem(LLAVE, JSON.stringify({ lista: listaId_, grupo: grupo_, vista: vista_ })); } catch (e) { /* sin storage */ } }
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function fecha(k) { return /^\d{4}-\d{2}-\d{2}/.test(k || '') ? Number(k.slice(8, 10)) + ' ' + MES[Number(k.slice(5, 7)) - 1] : ''; }
  var DIA_CL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' });
  function dia(iso) { var d = new Date(iso); return isNaN(d) ? '' : DIA_CL.format(d); }
  function hoy() { return DIA_CL.format(new Date()); }
  function entre(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function dias(iso) { var d = dia(iso); return d ? Math.max(0, entre(d, hoy())) : 0; }
  function hace(iso) { var n = dias(iso); return n === 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días'; }
  function hora(iso) { return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)); }
  function cuando(iso) { return dia(iso) ? fecha(dia(iso)) + ', ' + hora(iso) : ''; }
  function cerrado(x) { return x.estado === 'LISTO' || x.estado === 'DESCARTADO'; }
  function hecho(x) { return x.estado === 'POR_PROBAR' || x.estado === 'LISTO'; }
  function vencido(x) { return !!x.fecha_compromiso && !cerrado(x) && x.fecha_compromiso < hoy(); }
  function tiene(x, s) {
    return s === 'urgente' ? x.prioridad === 'Urgente' && !cerrado(x) : s === 'atrasada' ? vencido(x) : s === 'detenida' ? !!x.detenida_en : s === 'fallo' ? x.fallas > 0 && x.estado === 'EN_CURSO' : false;
  }
  function vivos() { return datos_.items.filter(function (x) { return x.estado !== 'DESCARTADO'; }); }
  function cuantos(l, e) { return l.filter(function (x) { return x.estado === e; }).length; }
  function buscarItem(id) { return ((datos_ && datos_.items) || []).filter(function (x) { return x.item_id === id; })[0]; }
  function porNumero(n) { return datos_.items.filter(function (x) { return x.numero === n; })[0]; }
  function distintos(campo) {
    var v = {};
    datos_.items.forEach(function (x) { if (x[campo]) v[x[campo]] = 1; });
    return Object.keys(v).sort(function (a, b) { return a.localeCompare(b, 'es', { numeric: true }); });
  }
  function nTickets(x) { return (x.tickets.match(/#/g) || []).length; }
  function rango(x) { var i = PRIORIDADES.indexOf(x.prioridad); return i === -1 ? 9 : i; }
  function porPrioridad(a, b) { return rango(a) - rango(b) || nTickets(b) - nTickets(a); }

  /** Lo que hay que mirar, con el motivo a la vista. Primero lo más grave. */
  function atencion(items) {
    return items.map(function (x) {
      var m = [], peso = 0;
      function motivo(texto, tono, p) { m.push({ texto: texto, tono: tono }); peso += p; }
      if (cerrado(x)) return null;
      if (vencido(x)) { var n = entre(x.fecha_compromiso, hoy()); motivo('Atrasada ' + plural(n, 'día', 'días'), 'critico', 40 + Math.min(n, 20)); }
      if (x.detenida_en) motivo('Detenida' + (dias(x.detenida_en) ? ' hace ' + plural(dias(x.detenida_en), 'día', 'días') : ' desde hoy') + ': ' + x.detenida_motivo, 'critico', 35);
      if (tiene(x, 'fallo')) motivo(x.fallas === 1 ? 'No quedó al probarla' : 'No quedó ' + x.fallas + ' veces', 'alerta', 25 + 5 * x.fallas);
      if (!x.detenida_en && dias(x.ultimo_en) >= QUIETO[x.estado] && (x.estado !== 'PENDIENTE' || x.prioridad === 'Urgente')) {
        var d = plural(dias(x.ultimo_en), 'día', 'días');
        motivo(x.estado === 'POR_PROBAR' ? 'Espera la prueba hace ' + d : x.estado === 'EN_CURSO' ? 'Sin novedades hace ' + d : 'Urgente sin empezar hace ' + d, 'alerta', 20);
      }
      var f = x.fecha_compromiso ? entre(hoy(), x.fecha_compromiso) : -1;
      if (f >= 0 && f <= 2) motivo(f === 0 ? 'Vence hoy' : f === 1 ? 'Vence mañana' : 'Vence en 2 días', 'info', 15);
      if (x.prioridad === 'Urgente' && !x.responsable) motivo('Urgente sin responsable', 'alerta', 20);
      return m.length ? { x: x, motivos: m, peso: peso + (x.prioridad === 'Urgente' ? 30 : x.prioridad === 'Alta' ? 10 : 0) } : null;
    }).filter(Boolean).sort(function (a, b) { return b.peso - a.peso; });
  }
  /** Días que pasó en cada etapa, según el seguimiento. */
  function recorrido(x) {
    var pasos = x.seguimiento.slice().reverse(), r = {}, etapa = 'PENDIENTE', desde = '';
    pasos.forEach(function (s) {
      if (s.tipo === 'CREADO' && !desde) { etapa = s.despues || 'PENDIENTE'; desde = s.en; return; }
      if (s.tipo !== 'ESTADO' && s.tipo !== 'NO_QUEDO') return;
      if (desde) r[etapa] = (r[etapa] || 0) + entre(dia(desde), dia(s.en));
      etapa = s.despues; desde = s.en;
    });
    if (desde && etapa !== 'LISTO') r[etapa] = (r[etapa] || 0) + entre(dia(desde), hoy());
    return r;
  }

  // --- piezas -------------------------------------------------------------------------
  function caja() {
    var s = document.getElementById('modulo-checklist');
    if (!s) return null;
    var c = document.getElementById('checklist-v2');
    if (!c) { c = document.createElement('div'); c.id = 'checklist-v2'; c.className = 'sx2'; s.appendChild(c); }
    return c;
  }
  function check(x, cual, grande) {
    var on = cual === 'hecho' ? hecho(x) : x.estado === 'LISTO', txt = cual === 'hecho' ? 'Hecho' : 'Probado';
    var ayuda = cual === 'hecho' ? (on ? (x.hecho_por ? x.hecho_por + ', ' + fecha(dia(x.hecho_en)) : 'Listo') : 'Falta hacerlo') : (on ? (x.probado_por ? x.probado_por + ', ' + fecha(dia(x.probado_en)) : 'Funciona') : 'Falta probarlo');
    return '<button type="button" role="checkbox" aria-checked="' + on + '" class="' + (grande ? 'ck-gran' : 'ck-paso') + ' ck--' + cual + ' js-ck-check" data-item="' + U.esc(x.item_id) + '" data-cual="' + cual + '"' +
      (x.estado === 'DESCARTADO' || marcando_[x.item_id] ? ' aria-disabled="true"' : '') + (grande ? '' : ' title="' + txt + '" aria-label="' + txt + ': ' + U.esc(x.titulo) + '"') + '><i>' + U.ico('check', grande ? 16 : 14) + '</i>' + (grande ? '<span>' + txt + '<small>' + U.esc(ayuda) + '</small></span>' : '') + '</button>';
  }
  function pasos(x) { return '<span class="ck-pasos ck-pasos--' + x.estado + '">' + check(x, 'hecho') + '<b></b>' + check(x, 'probado') + '</span>'; }
  function prioridad(x) {
    if (!x.prioridad) return '<span class="ck-prio"></span>';
    var n = 4 - rango(x), b = '';
    for (var i = 0; i < 4; i++) b += '<rect x="' + i * 4.6 + '" y="' + (10 - i * 3) + '" width="3.2" height="' + (4 + i * 3) + '" rx="1" fill="currentColor"' + (i < n ? '' : ' opacity=".22"') + '/>';
    return '<span class="ck-prio' + (x.prioridad === 'Urgente' ? ' ck-prio--urgente' : '') + '"><svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">' + b + '</svg>' + U.esc(x.prioridad) + '</span>';
  }
  function responsable(x, corto) {
    var n = x.responsable;
    return '<span class="ck-quien' + (n ? '' : ' ck-quien--nadie') + '" title="' + U.esc(n || 'Sin responsable') + '"><i>' + U.esc(n ? n.slice(0, 2) : '?') + '</i>' + (corto ? '' : '<span>' + U.esc(n || 'Sin asignar') + '</span>') + '</span>';
  }
  function compromiso(x) {
    return '<span class="ck-fecha' + (vencido(x) ? ' ck-fecha--mal' : '') + '">' + (x.fecha_compromiso ? U.esc(fecha(x.fecha_compromiso)) + (vencido(x) ? '<small>atrasada</small>' : x.aplazos ? '<small>corrida ' + plural(x.aplazos, 'vez', 'veces') + '</small>' : '') : 'Sin fecha') + '</span>';
  }
  function estadoDe(x) {
    return '<span class="ck-estado">' + U.badge(ESTADO[x.estado].n, ESTADO[x.estado].tono) + '<small' + (x.detenida_en ? ' class="ck-mal"' : '') + '>' + (x.detenida_en ? 'detenida ' + hace(x.detenida_en) : (x.estado === 'LISTO' ? '' : 'desde ') + (dias(x.estado_desde) ? hace(x.estado_desde) : 'hoy')) + '</small></span>';
  }
  function senales(x) {
    return (x.detenida_en ? '<span class="ck-senal ck-senal--critico">' + U.ico('pausado', 12) + U.esc(x.detenida_motivo) + '</span>' : '') +
      (tiene(x, 'fallo') ? '<span class="ck-senal ck-senal--alerta">' + U.ico('alerta', 12) + (x.fallas === 1 ? 'No quedó' : 'No quedó ' + x.fallas + ' veces') + '</span>' : '');
  }
  function tramos(l) {
    return '<span class="ck-tramos" role="img" aria-label="' + AVANCE.map(function (e) { return ESTADO[e].n + ' ' + cuantos(l, e); }).join(', ') + '">' +
      AVANCE.map(function (e) { var n = cuantos(l, e); return n ? '<i class="ck-t--' + e + '" style="flex:' + n + '"></i>' : ''; }).join('') + '</span>';
  }
  function meta(x, sinTema) { return [x.numero ? 'N° ' + x.numero : '', sinTema ? x.fase : x.tema, nTickets(x) ? plural(nTickets(x), 'ticket', 'tickets') : ''].filter(Boolean).join(', '); }
  function cuentas(x) {
    return [[notas(x).length, 'comentario', 'seguimiento', 'seguimientos'], [adjuntos(x).length, 'adjunto', 'adjunto', 'adjuntos']].map(function (c) { var t = plural(c[0], c[2], c[3]); return c[0] ? '<span class="ck-cuenta" title="' + t + '">' + U.ico(c[1], 13) + '<span aria-hidden="true">' + c[0] + '</span><span class="sx2-oculto-visual">' + t + '</span></span>' : ''; }).join('');
  }
  function notas(x) { return x.seguimiento.filter(function (s) { return s.tipo === 'NOTA' && !s.anulado; }); }
  function adjuntos(x) { var v = []; x.seguimiento.forEach(function (s) { (s.adjuntos || []).forEach(function (a) { v.push({ a: a, s: s }); }); }); return v; }

  // --- cabecera -----------------------------------------------------------------------
  function banda() {
    var l = datos_ && datos_.lista, k = datos_ && datos_.conteo;
    var h = '<header class="ck-banda"><div class="ck-banda__tope"><div class="ck-banda__txt"><nav class="gde-migas" aria-label="Ruta"><span>Gestión</span>' + U.ico('derecha', 12) + '<span>Checklist</span></nav>' +
      '<h1>' + U.esc(l ? l.nombre : 'Checklist') + '</h1>' + (l && l.descripcion ? '<p>' + U.esc(l.descripcion) + '</p>' : '') + '</div>';
    if (!l) return h + '</div></header>';
    h += '<div class="ck-banda__acc">' + (listas_.length > 1 ? '<select id="ck-lista" class="ck-selector" aria-label="Cambiar de lista">' + listas_.map(function (o) { return '<option value="' + U.esc(o.lista_id) + '"' + (o.lista_id === listaId_ ? ' selected' : '') + '>' + U.esc(o.nombre) + ' (' + o.conteo.LISTO + '/' + o.conteo.total + ')</option>'; }).join('') + '</select>' : '') +
      U.boton({ texto: 'Agregar punto', icono: 'nueva', variante: 'primario', clase: 'js-ck-nuevo' }) + U.boton({ texto: 'Traer de Excel', icono: 'subir', clase: 'js-ck-excel' }) + U.boton({ texto: 'Nueva lista', clase: 'js-ck-lista-nueva' }) +
      U.boton({ soloIcono: true, icono: 'ajustes', titulo: 'Nombre de la lista y otras opciones', clase: 'js-ck-lista-editar' }) + '</div></div>';
    h += '<div class="ck-mapa"><p class="ck-total"><b>' + k.LISTO + ' de ' + k.total + '</b><span>cumplidas, ' + (k.total ? Math.round(k.LISTO * 100 / k.total) : 0) + '%</span></p>' + ETAPAS.map(function (e) {
      var l2 = datos_.items.filter(function (x) { return x.estado === e; }).sort(porPrioridad), det = l2.filter(function (x) { return x.detenida_en; }).length;
      return '<button type="button" class="ck-etapa js-ck-etapa" data-estado="' + e + '" aria-pressed="' + (estado_ === e) + '"><span class="ck-etapa__t"><b>' + l2.length + '</b>' + ESTADO[e].n + (det ? '<small>' + plural(det, 'detenida', 'detenidas') + '</small>' : '') + '</span><span class="ck-cuadros" aria-hidden="true">' +
        l2.slice(0, 120).map(function (x) { return '<i class="ck-c--' + e + (x.prioridad === 'Urgente' && !cerrado(x) ? ' ck-c--urgente' : '') + (x.detenida_en ? ' ck-c--detenida' : '') + (x.item_id === movido_ ? ' ck-c--nuevo' : '') + '" title="' + U.esc((x.numero ? x.numero + '. ' : '') + x.titulo) + '"></i>'; }).join('') + '</span></button>';
    }).join('') + '</div>';
    var na = atencion(datos_.items).length;
    return h + '<div class="ck-vistas" role="tablist" aria-label="Vistas">' + VISTAS.map(function (v) {
      return '<button type="button" role="tab" aria-selected="' + (v[0] === vista_) + '" class="js-ck-vista" data-vista="' + v[0] + '">' + U.ico(v[2], 16) + v[1] + (v[0] === 'seguimiento' && na ? '<em title="Necesitan atención">' + na + '</em>' : '') + '</button>';
    }).join('') + '</div></header>';
  }

  // --- lista --------------------------------------------------------------------------
  function visibles() {
    var q = norm(q_);
    return datos_.items.filter(function (x) {
      if (estado_ ? x.estado !== estado_ : x.estado === 'DESCARTADO') return false;
      if (senal_ && !tiene(x, senal_)) return false;
      if (resp_ && (resp_ === '-' ? x.responsable : x.responsable !== resp_)) return false;
      return !q || norm([x.numero, x.titulo, x.tema, x.ubicacion, x.problema, x.propuesta, x.tickets, x.afecta, x.detenida_motivo].join(' ')).indexOf(q) !== -1;
    });
  }
  function filtros() {
    var k = datos_.conteo;
    return '<div class="ck-filtros"><input id="ck-q" class="sx2-input" type="search" placeholder="Buscar punto, módulo o problema" aria-label="Buscar en la lista" value="' + U.esc(q_) + '">' +
      '<select id="ck-resp" class="sx2-select" aria-label="Responsable"><option value="">Todos los responsables</option>' + distintos('responsable').map(function (r) { return '<option' + (resp_ === r ? ' selected' : '') + '>' + U.esc(r) + '</option>'; }).join('') + '<option value="-"' + (resp_ === '-' ? ' selected' : '') + '>Sin responsable</option></select>' +
      SENALES.map(function (s) { var n = datos_.items.filter(function (x) { return tiene(x, s[0]); }).length; return n || senal_ === s[0] ? U.chip({ texto: s[1], n: n, activo: senal_ === s[0], clase: 'js-ck-senal', datos: { senal: s[0] } }) : ''; }).join('') +
      (k.DESCARTADO || estado_ === 'DESCARTADO' ? U.chip({ texto: 'Descartadas', n: k.DESCARTADO, activo: estado_ === 'DESCARTADO', clase: 'js-ck-etapa', datos: { estado: 'DESCARTADO' } }) : '') +
      (vista_ === 'lista' ? '<div class="ck-filtros__der"><label class="ck-agrupar"><span>Agrupar por</span><select id="ck-grupo" class="sx2-select">' + GRUPOS.map(function (g) { return '<option value="' + g.id + '"' + (grupo_ === g.id ? ' selected' : '') + '>' + g.texto + '</option>'; }).join('') + '</select></label>' +
        U.boton({ texto: seleccion_ ? 'Terminar selección' : 'Seleccionar varios', clase: 'js-ck-seleccion' }) + '</div>' : '') + '</div>';
  }
  function fila(x) {
    return '<li class="ck-fila' + (cerrado(x) ? ' ck-fila--cerrada' : '') + (x.item_id === panelId_ && conPanel() ? ' ck-fila--activa' : '') + '" data-fila="' + U.esc(x.item_id) + '">' +
      (seleccion_ ? '<input type="checkbox" class="ck-marca js-ck-marca" data-item="' + U.esc(x.item_id) + '" aria-label="Seleccionar ' + U.esc(x.titulo) + '"' + (marcas_[x.item_id] ? ' checked' : '') + '>' : '') + pasos(x) +
      '<div class="ck-punto"><button type="button" class="js-ck-abrir" data-item="' + U.esc(x.item_id) + '">' + U.esc(x.titulo) + '</button><p><span>' + U.esc(meta(x, grupo_ === 'tema')) + '</span>' + cuentas(x) + senales(x) + '</p></div>' +
      prioridad(x) + responsable(x) + compromiso(x) + estadoDe(x) + '</li>';
  }
  function grupos(lista) {
    var g = GRUPOS.filter(function (x) { return x.id === grupo_; })[0], mapa = {};
    lista.forEach(function (x) { var k = x[grupo_] || ''; (mapa[k] = mapa[k] || []).push(x); });
    return Object.keys(mapa).sort(function (a, b) {
      if (!a || !b) return a ? -1 : 1;
      if (grupo_ === 'prioridad') return PRIORIDADES.indexOf(a) - PRIORIDADES.indexOf(b);
      // «Fase 1, Fase 2» primero; las otras etapas, después.
      if (grupo_ === 'fase' && /\d/.test(a) !== /\d/.test(b)) return /\d/.test(a) ? -1 : 1;
      return a.localeCompare(b, 'es', { numeric: true });
    }).map(function (k) {
      var todos = vivos().filter(function (x) { return (x[grupo_] || '') === k; });
      return '<details class="ck-grupo" data-grupo="' + U.esc(k) + '"' + (cerrados_[k] ? '' : ' open') + '><summary>' + U.ico('abajo', 16) + '<h2>' + U.esc(k || g.vacio) + '</h2>' + tramos(todos) + '<span>' + cuantos(todos, 'LISTO') + ' de ' + todos.length + '</span></summary>' +
        '<ul>' + mapa[k].slice().sort(porPrioridad).map(fila).join('') + '</ul></details>';
    }).join('');
  }
  function sinResultados() {
    if (!datos_.items.length) return U.vacio({ icono: 'lista', titulo: 'Esta lista está vacía', texto: 'Agrega el primer punto o tráelos de un Excel.' });
    return U.vacio({ icono: 'lupa', titulo: 'Nada con ese filtro', texto: 'Cambia la búsqueda o quita los filtros.', accion: U.boton({ texto: 'Quitar filtros', clase: 'js-ck-limpiar' }) });
  }
  function cuerpoLista() { var l = visibles(); return l.length ? grupos(l) : sinResultados(); }
  // La ficha va al lado solo si caben las dos cosas; si no, se abre encima.
  function ancha() { var c = caja(); return !!c && c.clientWidth >= 1080; }
  function conPanel() { return vista_ === 'lista' && !panelCerrado_ && ancha() && !!buscarItem(panelId_); }
  function vistaLista() {
    if (!buscarItem(panelId_) && !panelCerrado_ && ancha()) { var p = visibles().sort(porPrioridad)[0]; panelId_ = p ? p.item_id : ''; }
    var panel = conPanel();
    return filtros() + '<div class="ck-dos' + (panel ? ' ck-dos--panel' : '') + (seleccion_ ? ' ck-dos--sel' : '') + '"><section class="ck-caja ck-tabla js-ck-cuerpo">' + cuerpoLista() + '</section>' +
      (panel ? '<aside class="ck-caja ck-panel" data-scroll="panel" aria-label="Ficha del punto">' + htmlFicha(buscarItem(panelId_), true) + '</aside>' : '') + '</div>' + lote();
  }
  function lote() {
    if (!seleccion_) return '';
    var n = Object.keys(marcas_).length, d = n ? '' : ' disabled';
    return '<div class="ck-lote"><b>' + (n ? plural(n, 'seleccionado', 'seleccionados') : 'Marca los puntos de la lista') + '</b>' + U.boton({ texto: 'Todos los visibles', clase: 'js-ck-todos' }) +
      '<label>Responsable <input id="ck-l-resp" class="sx2-input" list="ck-dl-lote" data-borrador="l-resp" autocomplete="off"' + d + '></label><datalist id="ck-dl-lote">' + distintos('responsable').map(function (o) { return '<option value="' + U.esc(o) + '">'; }).join('') + '</datalist>' +
      '<label>Compromiso <input id="ck-l-fecha" type="date" class="sx2-input" data-borrador="l-fecha"' + d + '></label>' +
      '<label>Prioridad <select id="ck-l-prio" class="sx2-select" data-borrador="l-prio"' + d + '><option value="">Sin cambio</option>' + PRIORIDADES.map(function (p) { return '<option>' + p + '</option>'; }).join('') + '</select></label>' +
      '<button type="button" class="sx2-boton sx2-boton--primario js-ck-aplicar"' + d + '>Aplicar</button></div>';
  }

  // --- tablero ------------------------------------------------------------------------
  function cuerpoTablero() {
    var l = visibles();
    return ETAPAS.map(function (e) {
      var c = l.filter(function (x) { return x.estado === e; }).sort(porPrioridad);
      return '<section class="ck-col ck-col--' + e + '" data-col="' + e + '"><h2>' + ESTADO[e].n + '<span>' + c.length + '</span></h2>' + c.map(function (x) {
        return '<article class="ck-tarjeta" draggable="true" data-arrastra="' + U.esc(x.item_id) + '"><button type="button" class="js-ck-abrir" data-item="' + U.esc(x.item_id) + '">' + U.esc(x.titulo) + '</button><p><span>' + U.esc(meta(x)) + '</span>' + cuentas(x) + senales(x) + '</p>' +
          '<footer>' + prioridad(x) + compromiso(x) + responsable(x, true) + '</footer></article>';
      }).join('') + (c.length ? '' : '<p class="ck-col__vacia">Arrastra un punto hasta aquí</p>') + '</section>';
    }).join('');
  }

  // --- seguimiento --------------------------------------------------------------------
  function frase(s) {
    var e = function (k) { return (ESTADO[k] || {}).n; };
    if (s.tipo === 'NO_QUEDO') return ['No quedó al probarla', 'critico', 'alerta'];
    if (s.tipo === 'DETENIDA') return ['Quedó detenida', 'critico', 'pausado'];
    if (s.tipo === 'RETOMADA') return ['Se retomó', 'info', 'rayo'];
    if (s.anulado) return ['Quitó un seguimiento', 'neutro', 'equis'];
    if (s.tipo === 'NOTA') return ['Seguimiento', 'primario', 'comentario'];
    if (s.tipo === 'CREADO') return [s.texto || 'Agregó el punto', 'neutro', 'nueva'];
    if (s.tipo === 'FECHA') return [!s.despues ? 'Quitó la fecha de compromiso' : !s.antes ? 'Compromiso para el ' + fecha(s.despues) : 'Compromiso del ' + fecha(s.antes) + ' al ' + fecha(s.despues), s.antes && s.despues > s.antes ? 'alerta' : 'neutro', 'calendario'];
    if (s.tipo !== 'ESTADO') return [s.texto, 'neutro', 'editar'];
    if (s.despues === 'LISTO') return ['Probada, quedó cumplida', 'ok', 'check'];
    if (s.despues === 'DESCARTADO') return ['Se descartó', 'neutro', 'equis'];
    if (s.despues === 'POR_PROBAR' && s.antes !== 'LISTO') return ['Hecha, queda por probar', 'alerta', 'check'];
    if (s.despues === 'EN_CURSO' && s.antes === 'PENDIENTE') return ['Empezó', 'info', 'rayo'];
    return ['Volvió de «' + e(s.antes) + '» a «' + e(s.despues) + '»', 'neutro', 'izquierda'];
  }
  function cita(s) { return s.texto && s.tipo !== 'CREADO' && s.tipo !== 'EDITADO' ? '<q>' + conLinks(s.texto) + '</q>' : ''; }
  /** Las direcciones escritas en el texto se pueden abrir. */
  function conLinks(t) {
    return String(t).split(/(https?:\/\/[^\s<>"«»]+)/).map(function (p, i) {
      if (i % 2 === 0) return U.esc(p);
      var fin = (p.match(/[.,;:!?)\]]+$/) || [''])[0], u = p.slice(0, p.length - fin.length);
      return '<a href="' + U.esc(u) + '" target="_blank" rel="noopener noreferrer">' + U.esc(u) + '</a>' + U.esc(fin);
    }).join('');
  }
  function sitio(url) { try { var u = new URL(url); return u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? decodeURI(u.pathname) : ''); } catch (e) { return url; } }
  function peso(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function urlSegura(u) { return /^https?:\/\//i.test(u || '') ? u : '#'; }
  function adjunto(a, pie) {
    var foto = a.tipo === 'foto', nombre = a.nombre || sitio(a.url), detalle = pie || (a.tipo === 'enlace' ? (a.nombre ? sitio(a.url) : 'Link') : peso(a.bytes));
    return '<li><a class="ck-adj' + (foto ? ' ck-adj--foto' : '') + '" href="' + U.esc(urlSegura(a.url)) + '" target="_blank" rel="noopener noreferrer" title="Abrir ' + U.esc(nombre) + '">' +
      (foto ? '<img src="' + U.esc(urlSegura(a.url)) + '" alt="" loading="lazy">' : '<i>' + U.ico(a.tipo === 'enlace' ? 'enlace' : 'documento', 18) + '</i>') + '<span><b>' + U.esc(nombre) + '</b><small>' + U.esc(detalle) + '</small></span></a></li>';
  }
  function adjuntosDe(s) { return (s.adjuntos || []).length ? '<ul class="ck-adjs">' + s.adjuntos.map(function (a) { return adjunto(a); }).join('') + '</ul>' : ''; }
  function desdeDia() { return periodo_ === '0' ? '' : new Date(Date.parse(hoy() + 'T12:00:00Z') - (Number(periodo_) - 1) * 864e5).toISOString().slice(0, 10); }
  function movimientos() {
    var d = desdeDia(), v = [];
    datos_.items.forEach(function (x) {
      var saltar = false;
      x.seguimiento.forEach(function (s) {
        // Lo que se marcó y se deshizo no es un movimiento: se omiten los dos (la ficha los conserva).
        if (s.texto === DESHECHO) { saltar = true; return; }
        if (saltar && s.tipo === 'ESTADO') { saltar = false; return; }
        if (s.anulado) return;
        if (dia(s.en) >= d && (!persona_ || s.por === persona_)) v.push({ x: x, s: s });
      });
    });
    return v.sort(function (a, b) { return a.s.en < b.s.en ? 1 : a.s.en > b.s.en ? -1 : 0; });
  }
  /** Qué pasó en el período. Cada punto cuenta una vez y por cómo está ahora. */
  function balance(movs) {
    var r = { cumplidas: {}, hechas: {}, fallaron: {}, empezadas: {} };
    movs.forEach(function (m) {
      var s = m.s, x = m.x;
      if (s.tipo === 'NO_QUEDO') { if (!r.fallaron[x.item_id]) r.fallaron[x.item_id] = m; return; }
      if (s.tipo !== 'ESTADO' || s.despues !== x.estado) return;
      var k = { LISTO: 'cumplidas', POR_PROBAR: 'hechas', EN_CURSO: 'empezadas' }[x.estado];
      if (k && !r[k][x.item_id]) r[k][x.item_id] = m;
    });
    Object.keys(r).forEach(function (k) { r[k] = Object.keys(r[k]).map(function (id) { return r[k][id]; }); });
    return r;
  }
  function textoPeriodo() { return periodo_ === '1' ? 'hoy, ' + fecha(hoy()) : periodo_ === '0' ? 'desde el inicio' : 'del ' + fecha(desdeDia()) + ' al ' + fecha(hoy()); }
  function textoResumen() {
    var movs = movimientos(), b = balance(movs), k = datos_.conteo, t = [datos_.lista.nombre + ': seguimiento ' + textoPeriodo(), 'Avance: ' + k.LISTO + ' de ' + k.total + ' cumplidas (' + (k.total ? Math.round(k.LISTO * 100 / k.total) : 0) + '%)'];
    function linea(x, extra) { return '- ' + (x.numero ? x.numero + '. ' : '') + x.titulo + (x.responsable ? ' (' + x.responsable + ')' : '') + (extra ? ': ' + extra : ''); }
    function bloque(titulo, l) { if (l.length) t.push('', titulo + ' (' + l.length + ')', l.join('\n')); }
    bloque('Cumplidas', b.cumplidas.map(function (m) { return linea(m.x); }));
    bloque('Hechas, falta probar', b.hechas.map(function (m) { return linea(m.x); }));
    bloque('No quedaron al probarlas', b.fallaron.map(function (m) { return linea(m.x, m.s.texto); }));
    bloque('Empezadas', b.empezadas.map(function (m) { return linea(m.x); }));
    bloque('Seguimientos anotados', movs.filter(function (m) { return m.s.tipo === 'NOTA'; }).map(function (m) {
      // Los links van completos. Fotos y archivos solo se cuentan: su dirección abre sin clave.
      var a = m.s.adjuntos || [], links = a.filter(function (y) { return y.tipo === 'enlace'; }).map(function (y) { return y.url; }), n = a.length - links.length;
      return linea(m.x, [m.s.texto, links.join(' '), n ? '(' + plural(n, 'archivo', 'archivos') + ' en SIGSO)' : ''].filter(Boolean).join(' '));
    }));
    bloque('Detenidas ahora', datos_.items.filter(function (x) { return x.detenida_en; }).map(function (x) { return linea(x, x.detenida_motivo); }));
    bloque('Atrasadas ahora', datos_.items.filter(vencido).map(function (x) { return linea(x, 'era para el ' + fecha(x.fecha_compromiso)); }));
    return t.join('\n');
  }
  // Lo mismo hecho a muchos puntos el mismo día (traer el Excel, poner fechas) es una sola línea.
  function agrupar(movs) {
    var v = [], idx = {};
    movs.forEach(function (m) {
      var s = m.s, k = ['CREADO', 'EDITADO', 'FECHA'].indexOf(s.tipo) === -1 ? '' : [dia(s.en), s.por, s.tipo, s.tipo === 'CREADO' ? '' : s.texto, s.antes && s.tipo === 'FECHA' ? s.antes : '', s.tipo === 'FECHA' ? s.despues : ''].join('|');
      if (k && idx[k]) { if (idx[k].puntos.indexOf(m.x) === -1) idx[k].puntos.push(m.x); return; }
      var g = { s: s, puntos: [m.x] };
      if (k) idx[k] = g;
      v.push(g);
    });
    return v;
  }
  function movimiento(g) {
    var f = frase(g.s), n = g.puntos.length, x = g.puntos[0];
    var titulo = n === 1 ? '<button type="button" class="ck-enlace js-ck-abrir" data-item="' + U.esc(x.item_id) + '">' + U.esc((x.numero ? x.numero + '. ' : '') + x.titulo) + '</button>' : '<b>' + n + ' puntos</b>';
    return '<li class="ck-mov sx2-tono-' + f[1] + '"><i>' + U.ico(f[2], 14) + '</i><div><p><strong>' + U.esc(n > 1 && g.s.tipo === 'CREADO' ? 'Agregó' : f[0]) + '</strong> ' + titulo + '</p>' + cita(g.s) + adjuntosDe(g.s) + '<small>' + U.esc(g.s.por) + ', ' + hora(g.s.en) + '</small></div></li>';
  }
  function segmento(clase, actual, op) {
    return '<div class="ck-segmento" role="group" aria-label="Qué se muestra">' + op.map(function (o) { return '<button type="button" class="' + clase + '" data-ver="' + o[0] + '" aria-pressed="' + (actual === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function vistaSeguimiento() {
    var at = atencion(datos_.items), movs = movimientos(), b = balance(movs), sin = datos_.items.filter(function (x) { return !cerrado(x) && !x.fecha_compromiso; }).length, porDia = {}, orden = [];
    var ver = agrupar(movs.filter(function (m) { return !verMov_ || (verMov_ === 'nota' ? m.s.tipo === 'NOTA' : (m.s.adjuntos || []).length); }));
    ver.slice(0, topeMov_).forEach(function (g) { var d = dia(g.s.en); if (!porDia[d]) { porDia[d] = []; orden.push(d); } porDia[d].push(g); });
    var gente = {};
    datos_.items.forEach(function (x) { x.seguimiento.forEach(function (s) { gente[s.por] = 1; }); });
    var cifras = [['cumplidas', 'cumplida', 'cumplidas', 'ok'], ['hechas', 'hecha, por probar', 'hechas, por probar', 'alerta'], ['fallaron', 'no quedó', 'no quedaron', 'critico'], ['empezadas', 'empezada', 'empezadas', 'info']];
    return '<div class="ck-seg"><section class="ck-caja ck-balance"><div class="ck-balance__cab"><div class="ck-segmento" role="group" aria-label="Período">' + PERIODOS.map(function (p) { return '<button type="button" class="js-ck-periodo" data-periodo="' + p[0] + '" aria-pressed="' + (periodo_ === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div>' +
        '<select id="ck-persona" class="sx2-select" aria-label="Quién lo hizo"><option value="">Todo el equipo</option>' + Object.keys(gente).filter(Boolean).sort().map(function (p) { return '<option' + (persona_ === p ? ' selected' : '') + '>' + U.esc(p) + '</option>'; }).join('') + '</select>' + U.boton({ texto: 'Copiar resumen', icono: 'copiar', variante: 'primario', clase: 'js-ck-copiar' }) + '</div>' +
      '<dl>' + cifras.map(function (c) { var n = b[c[0]].length; return '<div class="sx2-tono-' + c[3] + (n ? '' : ' ck-cero') + '"><dt>' + (n === 1 ? c[1] : c[2]) + '</dt><dd>' + n + '</dd></div>'; }).join('') + '</dl></section>' +
      '<section class="ck-caja ck-atencion"><h2>' + (at.length ? plural(at.length, 'punto necesita atención', 'puntos necesitan atención') : 'Nada necesita atención') + '</h2>' +
        (at.length ? '<ul>' + at.map(function (a) {
          return '<li><button type="button" class="js-ck-abrir" data-item="' + U.esc(a.x.item_id) + '">' + U.esc((a.x.numero ? a.x.numero + '. ' : '') + a.x.titulo) + '</button>' + a.motivos.map(function (m) { return '<span class="ck-senal ck-senal--' + m.tono + '">' + U.esc(m.texto) + '</span>'; }).join('') + '<small>' + U.esc([ESTADO[a.x.estado].n, a.x.responsable || 'Sin responsable'].join(', ')) + '</small></li>';
        }).join('') + '</ul>' : '<p class="ck-tenue">Aquí aparece lo atrasado, lo detenido, lo que no quedó y lo que lleva días sin moverse.</p>') +
        (sin ? '<p class="ck-sinfecha"><span>' + (sin === 1 ? 'Un punto abierto no tiene' : sin + ' puntos abiertos no tienen') + ' fecha de compromiso, así que no se puede saber si van atrasados.</span>' + U.boton({ texto: 'Poner fechas', clase: 'js-ck-fechas' }) + '</p>' : '') + '</section>' +
      '<section class="ck-caja ck-actividad"><h2>Qué se movió ' + U.esc(textoPeriodo()) + '</h2>' + segmento('js-ck-vermov', verMov_, [['', 'Todo'], ['nota', 'Solo seguimientos'], ['adj', 'Con adjuntos']]) + (orden.length ? orden.map(function (d) {
        return '<h3>' + (d === hoy() ? 'Hoy' : entre(d, hoy()) === 1 ? 'Ayer' : fecha(d)) + '</h3><ol>' + porDia[d].map(movimiento).join('') + '</ol>';
      }).join('') + (ver.length > topeMov_ ? U.boton({ texto: 'Ver más antiguos', clase: 'js-ck-masmov' }) : '') : '<p class="ck-tenue">' + (verMov_ === 'nota' ? 'Nadie anotó seguimientos en este período.' : verMov_ ? 'No hay fotos, archivos ni links en este período.' : 'Sin movimientos en este período.') + '</p>') + '</section></div>';
  }

  // --- resumen ------------------------------------------------------------------------
  function vistaResumen() {
    var todos = vivos(), abiertos = todos.filter(function (x) { return !cerrado(x); });
    var suma = function (l) { return l.reduce(function (s, x) { return s + nTickets(x); }, 0); }, tt = suma(todos), ta = suma(abiertos);
    var top = abiertos.filter(nTickets).sort(function (a, b) { return nTickets(b) - nTickets(a); }).slice(0, 7), max = top.length ? nTickets(top[0]) : 1;
    var con = abiertos.filter(function (x) { return x.fecha_compromiso; }).sort(function (a, b) { return a.fecha_compromiso < b.fecha_compromiso ? -1 : 1; }), at = con.filter(vencido).length, sin = abiertos.length - con.length;
    function por(campo, vacio) {
      var m = {};
      todos.forEach(function (x) { var k = x[campo] || ''; (m[k] = m[k] || []).push(x); });
      return Object.keys(m).sort(function (a, b) { return m[b].length - m[a].length; }).map(function (k) {
        return '<button type="button" class="ck-barra js-ck-ir" data-campo="' + campo + '" data-valor="' + U.esc(k) + '"><b>' + U.esc(k || vacio) + '</b>' + tramos(m[k]) + '<span>' + cuantos(m[k], 'LISTO') + ' de ' + m[k].length + '</span></button>';
      }).join('');
    }
    var carga = {};
    abiertos.forEach(function (x) { if (x.responsable) carga[x.responsable] = (carga[x.responsable] || 0) + 1; });
    var mayor = Object.keys(carga).sort(function (a, b) { return carga[b] - carga[a]; })[0];
    return '<div class="ck-res">' +
      (tt ? '<section class="ck-caja ck-7"><h2>' + (ta === tt ? 'Los puntos abiertos suman ' + tt + ' tickets' : 'Quedan ' + ta + ' de los ' + tt + ' tickets sin resolver') + '. Estos pesan más</h2>' + top.map(function (x) {
        return '<button type="button" class="ck-dura js-ck-abrir" data-item="' + U.esc(x.item_id) + '"><span><b>' + U.esc(x.titulo) + '</b><small>' + U.esc(ESTADO[x.estado].n + ', ' + (x.responsable || 'sin responsable')) + '</small></span><span class="ck-dura__b"><i style="width:' + Math.round(nTickets(x) * 82 / max) + '%"></i>' + nTickets(x) + '</span></button>';
      }).join('') + '</section>' : '') +
      '<section class="ck-caja ' + (tt ? 'ck-5' : 'ck-12') + '"><h2>' + (!abiertos.length ? 'No quedan puntos abiertos' : !con.length ? 'Ningún punto abierto tiene fecha de compromiso' : (at ? plural(at, 'punto atrasado', 'puntos atrasados') : 'Nada atrasado') + (sin ? ' y ' + sin + ' sin fecha' : '')) + '</h2>' +
        (con.length ? con.slice(0, 8).map(function (x) { return '<button type="button" class="ck-dura ck-dura--fecha js-ck-abrir" data-item="' + U.esc(x.item_id) + '"><span><b>' + U.esc(x.titulo) + '</b><small>' + U.esc(x.responsable || 'Sin responsable') + '</small></span>' + compromiso(x) + '</button>'; }).join('')
          : abiertos.length ? '<p class="ck-tenue">Sin fechas no se puede saber qué va atrasado. Puedes ponerlas a varios puntos de una vez.</p><p>' + U.boton({ texto: 'Poner fechas', variante: 'primario', clase: 'js-ck-fechas' }) + '</p>' : '') + '</section>' +
      '<section class="ck-caja ck-7"><h2>Avance por tema</h2>' + por('tema', 'Sin tema') + '<p class="ck-leyenda">' + AVANCE.map(function (e) { return '<span><i class="ck-t--' + e + '"></i>' + ESTADO[e].n + '</span>'; }).join('') + '</p></section>' +
      '<section class="ck-caja ck-5"><h2>' + (mayor ? U.esc(mayor) + ' tiene ' + carga[mayor] + ' de los ' + abiertos.length + ' puntos abiertos' : 'Avance por responsable') + '</h2>' + por('responsable', 'Sin responsable') + '<h2 class="ck-otro">Avance por fase</h2>' + por('fase', 'Sin fase') + '</section></div>';
  }

  // --- reunión ------------------------------------------------------------------------
  function enCola(c) {
    if (c === 'atencion') return atencion(datos_.items).map(function (a) { return a.x; });
    return datos_.items.filter(function (x) { return !cerrado(x) && (c === 'abiertas' || (ESTADO[c] ? x.estado === c : tiene(x, c))); }).sort(porPrioridad);
  }
  function vistaReunion() {
    if (!cola_) cola_ = COLAS.filter(function (c) { return enCola(c[0]).length; }).map(function (c) { return c[0]; })[0] || 'abiertas';
    var l = enCola(cola_);
    if (!buscarItem(reunionId_)) reunionId_ = l.length ? l[0].item_id : '';
    var x = buscarItem(reunionId_), i = l.indexOf(x);
    if (i !== -1) reunionPos_ = i;
    return '<div class="ck-caja ck-reu"><div class="ck-cola"><select id="ck-cola" class="sx2-select" aria-label="Qué se revisa">' + COLAS.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === cola_ ? ' selected' : '') + '>' + c[1] + ' (' + enCola(c[0]).length + ')</option>'; }).join('') + '</select>' +
      '<ul data-scroll="cola">' + l.map(function (y) { return '<li><button type="button" class="js-ck-reu" data-item="' + U.esc(y.item_id) + '"' + (y === x ? ' aria-current="true"' : '') + '><i class="ck-t--' + y.estado + '"></i>' + U.esc(y.titulo) + '</button></li>'; }).join('') + '</ul>' + U.boton({ texto: 'Terminar y ver resumen', clase: 'js-ck-terminar' }) + '</div>' +
      (x ? '<div class="ck-grande js-ck-ficha" data-item="' + U.esc(x.item_id) + '"><div class="ck-grande__lin"><span>' + (x.numero ? 'N° ' + U.esc(x.numero) : '') + '</span>' + prioridad(x) + responsable(x) + compromiso(x) + estadoDe(x) + '</div><h2>' + U.esc(x.titulo) + '</h2>' + detencion(x) +
        '<div class="ck-grande__txt">' + (x.problema ? '<div><h3>Problema</h3><p>' + U.esc(x.problema) + '</p></div>' : '') + (x.propuesta ? '<div><h3>Propuesta</h3><p>' + U.esc(x.propuesta) + '</p></div>' : '') + '</div>' +
        '<div class="ck-grande__seg"><h3>Lo último</h3><ol class="ck-linea">' + x.seguimiento.slice(0, 2).map(suceso).join('') + '</ol></div>' +
        '<div class="ck-grande__pie"><div class="ck-gran-fila">' + check(x, 'hecho', true) + check(x, 'probado', true) + '</div>' + acciones(x) + notaForm(x, 'Acuerdo o avance de la reunión') +
        '<div class="ck-nav">' + U.boton({ texto: 'Anterior', clase: 'js-ck-paso-ant' }) + U.boton({ texto: 'Siguiente', variante: 'primario', clase: 'js-ck-paso-sig' }) + '<span>' + (i === -1 ? 'Ya no está en este grupo' : (i + 1) + ' de ' + l.length) + '</span><small><kbd>H</kbd> hecho <kbd>P</kbd> probado <kbd>←</kbd> <kbd>→</kbd> cambiar</small></div></div></div>'
        : U.vacio({ icono: 'check', titulo: 'No queda nada por revisar aquí', texto: 'Elige otro grupo en la lista.' })) + '</div>';
  }

  // --- pintar -------------------------------------------------------------------------
  function selectorDe(el) {
    if (el.id) return '#' + el.id;
    var js = Array.prototype.filter.call(el.classList, function (c) { return c.indexOf('js-') === 0; })[0], s = js ? '.' + js : '';
    if (!s && el.getAttribute('data-borrador')) s = '[data-borrador]';
    Object.keys(el.dataset).forEach(function (k) { s += '[data-' + k.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }) + '="' + CSS.escape(el.dataset[k]) + '"]'; });
    return s;
  }
  /** Repinta sin perder lo que se está escribiendo, el foco ni la posición. */
  function conservar(raiz, fn) {
    var act = document.activeElement, foco = act && raiz.contains(act) ? selectorDe(act) : '', textos = {}, alto = {};
    raiz.querySelectorAll('[data-borrador]').forEach(function (e) { if (e.value) textos[e.getAttribute('data-borrador')] = e.value; });
    raiz.querySelectorAll('[data-scroll]').forEach(function (e) { alto[e.getAttribute('data-scroll')] = e.scrollTop; });
    fn();
    raiz.querySelectorAll('[data-borrador]').forEach(function (e) { var v = textos[e.getAttribute('data-borrador')]; if (v) e.value = v; });
    raiz.querySelectorAll('[data-scroll]').forEach(function (e) { e.scrollTop = alto[e.getAttribute('data-scroll')] || 0; });
    var f = foco && raiz.querySelector(foco);
    if (f) f.focus({ preventScroll: true });
  }
  function pintar() {
    var c = caja();
    if (!c || !listas_) return;
    if (!datos_) {
      c.innerHTML = '<div class="ck">' + banda() + '<div class="ck-caja ck-solo">' + U.vacio({ icono: 'lista', titulo: 'Todavía no hay listas', texto: 'Trae una matriz de Excel y cada fila queda como un punto para marcar. También puedes partir de cero.',
        accion: '<span class="ck-vacio">' + U.boton({ texto: 'Traer de Excel', icono: 'subir', variante: 'primario', clase: 'js-ck-excel' }) + U.boton({ texto: 'Crear lista vacía', clase: 'js-ck-lista-nueva' }) + '</span>' }) + '</div></div>';
      return;
    }
    conservar(c, function () {
      var v = vista_ === 'tablero' ? filtros() + '<div class="ck-tablero js-ck-cuerpo" data-scroll="tablero">' + cuerpoTablero() + '</div>' : vista_ === 'seguimiento' ? vistaSeguimiento() : vista_ === 'resumen' ? vistaResumen() : vista_ === 'reunion' ? vistaReunion() : vistaLista();
      c.innerHTML = '<div class="ck ck--' + vista_ + '">' + banda() + v + '</div>';
    });
    movido_ = '';
  }
  function mostrarError(m) {
    var c = caja();
    if (c) c.innerHTML = '<div class="ck">' + banda() + '<div class="ck-caja ck-solo">' + U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: m || 'Inténtalo de nuevo.', accion: U.boton({ texto: 'Reintentar', clase: 'js-ck-recargar' }) }) + '</div></div>';
  }
  function cargar(silencioso) {
    var c = caja();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso) c.innerHTML = '<div class="ck">' + banda() + '<div class="ck-caja ck-solo">' + U.esqueleto('tabla', 8) + '</div></div>';
    return api('listarChecklists').then(function (r) {
      if (t !== turno_) return;
      if (!r.ok) { if (!silencioso) mostrarError(r.message); return; }
      listas_ = r.data.listas;
      if (!listas_.length) { datos_ = null; listaId_ = ''; pintar(); return; }
      if (!listas_.some(function (l) { return l.lista_id === listaId_; })) listaId_ = listas_[0].lista_id;
      return api('getChecklist', { lista_id: listaId_ }).then(function (d) {
        if (t !== turno_) return;
        if (!d.ok) { if (!silencioso) mostrarError(d.message); return; }
        datos_ = d.data;
        recordar();
        pintar();
        pintarFicha();
      });
    });
  }
  function abrirLista(id) {
    listaId_ = id; estado_ = senal_ = resp_ = q_ = panelId_ = reunionId_ = cola_ = persona_ = modo_ = ''; cerrados_ = {}; marcas_ = {}; seleccion_ = false; panelCerrado_ = false; datos_ = null;
    cargar(false);
  }
  function irA(v) { vista_ = v; modo_ = ''; seleccion_ = false; marcas_ = {}; recordar(); pintar(); }

  // --- ficha del punto ----------------------------------------------------------------
  function dato(et, v) { return v ? '<div><dt>' + et + '</dt><dd>' + v + '</dd></div>' : ''; }
  function suceso(s) {
    var f = frase(s);
    return '<li class="sx2-tono-' + f[1] + '"><p><strong>' + U.esc(f[0]) + '</strong></p>' + cita(s) + adjuntosDe(s) + '<small>' + U.esc(s.por) + ', ' + (dias(s.en) < 2 ? hace(s.en) + ' ' + hora(s.en) : cuando(s.en)) + (s.puede_quitar ? ' <button type="button" class="ck-enlace js-ck-quitar-seg" data-seg="' + U.esc(s.id) + '">Quitar</button>' : '') + '</small></li>';
  }
  function detencion(x) {
    return x.detenida_en ? '<div class="ck-detenida">' + U.ico('pausado', 18) + '<p><b>Detenida ' + hace(x.detenida_en) + '</b>' + U.esc(x.detenida_motivo) + '</p>' + U.boton({ texto: 'Retomar', clase: 'js-ck-retomar' }) + '</div>' : '';
  }
  function motivoForm(x, modo, pregunta, boton, dejar) {
    return '<form class="ck-motivo js-ck-motivo" data-modo="' + modo + '"><label for="ck-m-' + modo + '">' + pregunta + '</label><div><input id="ck-m-' + modo + '" class="sx2-input" name="nota" maxlength="400" autocomplete="off" data-borrador="' + modo + '-' + U.esc(x.item_id) + '">' + U.boton({ texto: boton, tipo: 'submit' }) + (dejar ? U.boton({ texto: 'Cancelar', variante: 'fantasma', clase: 'js-ck-modo' }) : '') + '</div>' + (modo === 'fallo' ? barraAdjuntos('fallo-' + x.item_id) : '') + '</form>';
  }
  /** Lo que se puede hacer según el estado: solo se ofrece lo que corresponde. */
  function acciones(x) {
    if (modo_ === 'detener' && !cerrado(x)) return motivoForm(x, 'detener', '¿Qué se está esperando?', 'Detener', true);
    if (modo_ === 'descartar' && !cerrado(x)) return motivoForm(x, 'descartar', '¿Por qué no se va a hacer?', 'Descartar', true);
    if (modo_ === 'fallo' && x.estado === 'LISTO') return motivoForm(x, 'fallo', '¿Qué volvió a fallar? El punto vuelve a «En curso».', 'Reabrir', true);
    var b = function (t, modo, ico) { return '<button type="button" class="ck-accion js-ck-modo" data-modo="' + modo + '">' + U.ico(ico, 14) + t + '</button>'; };
    var anotar = vista_ === 'reunion' && !ficha_ ? '' : '<button type="button" class="ck-accion js-ck-anotar">' + U.ico('comentario', 14) + 'Anotar seguimiento</button>';
    return (x.estado === 'POR_PROBAR' ? motivoForm(x, 'fallo', '¿No quedó bien? Escribe qué falló y vuelve a «En curso».', 'No quedó') : '') + '<div class="ck-acciones">' +
      (x.estado === 'PENDIENTE' ? '<button type="button" class="ck-accion ck-accion--fuerte js-ck-poner" data-estado="EN_CURSO">' + U.ico('rayo', 14) + 'Empezar</button>' : '') + anotar +
      (x.estado === 'LISTO' ? b('Volvió a fallar', 'fallo', 'alerta') : x.estado === 'DESCARTADO' ? '<button type="button" class="ck-accion js-ck-poner" data-estado="PENDIENTE">' + U.ico('rayo', 14) + 'Volver a considerar</button>' : (x.detenida_en ? '' : b('Quedó detenida', 'detener', 'pausado')) + b('Descartar', 'descartar', 'equis')) + '</div>';
  }
  function notaForm(x, texto) {
    var k = 'nota-' + x.item_id;
    return '<form class="ck-nota js-ck-nota"><textarea class="sx2-input" name="texto" rows="2" maxlength="2000" data-borrador="' + U.esc(k) + '" placeholder="' + texto + '" aria-label="' + texto + '"></textarea>' + barraAdjuntos(k, U.boton({ texto: 'Guardar', tipo: 'submit', variante: 'primario' })) + '</form>';
  }
  /** Foto, Archivo y Link. Sirve para cualquier formulario; `k` es la llave de lo que aún no se guarda. */
  function barraAdjuntos(k, final) {
    var e = U.esc(k), b = function (ico, t, mas) { return '<label class="ck-accion">' + U.ico(ico, 14) + t + '<input type="file" class="js-ck-file" multiple ' + mas + '></label>'; };
    return '<div class="ck-adjuntar" data-adj="' + e + '"><ul class="ck-porsubir js-ck-porsubir" aria-live="polite">' + porSubir(k) + '</ul>' +
      '<div class="ck-link"' + (linkAbierto_ === k ? '' : ' hidden') + '><input class="sx2-input js-ck-link-url" type="text" inputmode="url" autocomplete="off" maxlength="1000" data-borrador="url-' + e + '" placeholder="Pega el link" aria-label="Link"><input class="sx2-input js-ck-link-nom" type="text" autocomplete="off" maxlength="120" data-borrador="nom-' + e + '" placeholder="Nombre (opcional)" aria-label="Nombre del link">' + U.boton({ texto: 'Agregar', clase: 'js-ck-link-ok' }) + '</div>' +
      '<div class="ck-adjuntar__fila">' + b('camara', 'Foto', 'accept="image/*"') + b('adjunto', 'Archivo', 'accept="' + ACEPTA + '"') + '<button type="button" class="ck-accion js-ck-link">' + U.ico('enlace', 14) + 'Link</button>' + (final || '') + '</div></div>';
  }
  function porSubir(k) {
    return (adj_[k] || []).map(function (a, i) {
      return '<li class="' + (a.error ? 'ck-porsubir--mal' : '') + '">' + (a.vista ? '<img src="' + U.esc(a.vista) + '" alt="">' : '<i>' + U.ico(a.url && !a.archivo_id ? 'enlace' : 'documento', 16) + '</i>') + '<span><b>' + U.esc(a.nombre || sitio(a.url)) + '</b><small>' + U.esc(a.error || (a.subiendo ? 'Subiendo…' : a.archivo_id ? 'Listo, ' + peso(a.bytes) : 'Link')) + '</small></span>' +
        '<button type="button" class="js-ck-adj-quitar" data-i="' + i + '" aria-label="Quitar ' + U.esc(a.nombre || a.url) + '">' + U.ico('equis', 14) + '</button></li>';
    }).join('');
  }
  function pintarAdj(k) { document.querySelectorAll('[data-adj="' + CSS.escape(k) + '"] .js-ck-porsubir').forEach(function (u) { u.innerHTML = porSubir(k); }); }
  function soltarVista(a) { if (a.vista) URL.revokeObjectURL(a.vista); }
  function limpiarAdj(k) { (adj_[k] || []).forEach(soltarVista); delete adj_[k]; if (linkAbierto_ === k) linkAbierto_ = ''; }
  // Las fotos grandes se achican antes de subir (1920 px); los formatos raros se pasan a JPG.
  function preparar(f) {
    var tal = function () { return U.leerBase64(f).then(function (b) { return { b64: b, nombre: f.name }; }); };
    if (!/^image\//.test(f.type) || f.type === 'image/gif' || !window.createImageBitmap || (/jpeg|png/.test(f.type) && f.size < 1200000)) return tal();
    return createImageBitmap(f).then(function (img) {
      var r = Math.min(1, 1920 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      var g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return { b64: c.toDataURL('image/jpeg', 0.85).split(',')[1], nombre: f.name.replace(/\.\w+$/, '') + '.jpg' };
    }).catch(tal);
  }
  function agregarArchivos(k, archivos) {
    var id = k.slice(k.indexOf('-') + 1), l = adj_[k] = adj_[k] || [];
    Array.prototype.forEach.call(archivos, function (f) {
      if (l.length >= MAX_ADJ) { aviso('El máximo es ' + MAX_ADJ + ' adjuntos por seguimiento.', 'error'); return; }
      var a = { nombre: f.name || 'foto.png', bytes: f.size, subiendo: true, vista: /^image\//.test(f.type) ? URL.createObjectURL(f) : '' };
      l.push(a);
      a.espera = (f.size > 10485760 && !a.vista ? Promise.resolve({ ok: false, message: 'Pesa más de 10 MB. Súbelo a Drive y pega el link.' }) : preparar(f).then(function (p) {
        return api('subirArchivoChecklist', { item_id: id, nombre_archivo: p.nombre, contenido_base64: p.b64 });
      })).catch(function () { return { ok: false, message: 'No se pudo leer el archivo.' }; }).then(function (r) {
        a.subiendo = false;
        if (r.ok) { a.archivo_id = r.data.archivo_id; a.nombre = r.data.nombre; a.bytes = r.data.bytes; } else a.error = r.message || 'No se pudo subir.';
        pintarAdj(k);
      });
    });
    pintarAdj(k);
  }
  /** Agrega el link escrito. Devuelve false si está mal escrito. */
  function agregarLink(zona) {
    var k = zona.getAttribute('data-adj'), u = zona.querySelector('.js-ck-link-url'), n = zona.querySelector('.js-ck-link-nom'), v = u.value.trim();
    if (!v) { u.focus(); return true; }
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    var bien = false;
    try { bien = !/\s/.test(v) && new URL(v).hostname.indexOf('.') > 0; } catch (e) { /* mal escrito */ }
    if (!bien) { aviso('Revisa el link: debe ser una dirección completa.', 'error'); u.focus(); return false; }
    adj_[k] = adj_[k] || [];
    if (adj_[k].length >= MAX_ADJ) { aviso('El máximo es ' + MAX_ADJ + ' adjuntos por seguimiento.', 'error'); return false; }
    adj_[k].push({ url: v, nombre: n.value.trim() });
    u.value = n.value = ''; linkAbierto_ = ''; zona.querySelector('.ck-link').hidden = true;
    pintarAdj(k);
    return true;
  }
  /** Espera lo que se está subiendo y lo entrega listo para guardar; null si algo no subió. */
  function reunirAdj(k) {
    var l = adj_[k] || [];
    return Promise.all(l.map(function (a) { return a.espera; })).then(function () {
      l = adj_[k] || [];
      if (l.some(function (a) { return a.error; })) { aviso('Un archivo no se pudo subir. Quítalo o vuelve a elegirlo.', 'error'); return null; }
      return l.map(function (a) { return a.archivo_id ? { archivo_id: a.archivo_id } : { url: a.url, nombre: a.nombre }; });
    });
  }
  function historial(x) {
    var n = notas(x).length, a = adjuntos(x), v = verHist_;
    var l = v === 'nota' ? notas(x) : x.seguimiento;
    return '<div class="ck-hist"><h3>Historial</h3>' + segmento('js-ck-verhist', v, [['', 'Todo'], ['nota', 'Seguimientos (' + n + ')'], ['adj', 'Adjuntos (' + a.length + ')']]) + '</div>' +
      (v === 'adj' ? (a.length ? '<ul class="ck-adjs ck-adjs--todos">' + a.map(function (y) { return adjunto(y.a, y.s.por + ', ' + fecha(dia(y.s.en))); }).join('') + '</ul>' : '<p class="ck-tenue">Aquí se juntan las fotos, archivos y links de todos los seguimientos.</p>')
        : l.length ? '<ol class="ck-linea">' + l.map(suceso).join('') + '</ol>' : '<p class="ck-tenue">Todavía no hay seguimientos.</p>');
  }
  function etapas(x) {
    var r = recorrido(x), va = ETAPAS.indexOf(x.estado);
    return '<ol class="ck-camino">' + ETAPAS.map(function (e, i) {
      var pie = e === 'LISTO' ? (x.probado_en ? fecha(dia(x.probado_en)) : '') : r[e] === undefined ? '' : r[e] === 0 ? (i === va ? 'desde hoy' : 'mismo día') : plural(r[e], 'día', 'días');
      return '<li class="ck-camino--' + e + (i === va ? ' ck-camino--aqui' : i < va ? ' ck-camino--pasado' : '') + '"><button type="button" class="js-ck-poner" data-estado="' + e + '"' + (i === va ? ' aria-current="step"' : ' title="Pasar a «' + ESTADO[e].n + '»"') + '>' + ESTADO[e].n + '<small>' + pie + '</small></button></li>';
    }).join('') + '</ol>';
  }
  function htmlFicha(x, panel) {
    var rel = (x.relacionada.match(/\d+/g) || []).filter(function (n) { return n !== x.numero; }).map(function (n) {
      var r = porNumero(n);
      return r ? '<button type="button" class="ck-enlace js-ck-abrir" data-item="' + U.esc(r.item_id) + '">N° ' + U.esc(n) + ' ' + U.esc(r.titulo) + '</button>' : '<span>N° ' + U.esc(n) + ' (no está en la lista)</span>';
    }).join('');
    var ico = function (i, t, c) { return U.boton({ soloIcono: true, icono: i, titulo: t, variante: 'fantasma', clase: c }); };
    return '<div class="ck-ficha js-ck-ficha" data-item="' + U.esc(x.item_id) + '"><div class="ck-ficha__cab"><span>' + (x.numero ? 'N° ' + U.esc(x.numero) : '') + '</span>' + prioridad(x) + '<span class="ck-ficha__bot">' + ico('editar', 'Editar', 'js-ck-editar') + ico('basura', 'Eliminar', 'js-ck-eliminar') + (panel ? ico('equis', 'Cerrar ficha', 'js-ck-cerrar-panel') : '') + '</span></div>' +
      (panel ? '<h2>' + U.esc(x.titulo) + '</h2>' : '') + (x.estado === 'DESCARTADO' ? '<p class="ck-descartada">Descartada. No cuenta para el avance.</p>' : etapas(x) + detencion(x) + '<div class="ck-gran-fila">' + check(x, 'hecho', true) + check(x, 'probado', true) + '</div>') + acciones(x) +
      '<div class="ck-ficha__datos">' + '<label>Responsable<input class="sx2-input js-ck-campo" name="responsable" list="ck-dl-ficha" autocomplete="off" value="' + U.esc(x.responsable) + '" placeholder="Sin asignar"></label><datalist id="ck-dl-ficha">' + distintos('responsable').map(function (o) { return '<option value="' + U.esc(o) + '">'; }).join('') + '</datalist>' +
        '<label>Compromiso' + (x.aplazos ? ' <em>corrida ' + plural(x.aplazos, 'vez', 'veces') + '</em>' : '') + '<input type="date" class="sx2-input js-ck-campo" name="fecha_compromiso" value="' + U.esc(x.fecha_compromiso) + '"></label></div>' +
      (x.problema ? '<h3>Problema</h3><p>' + U.esc(x.problema) + '</p>' : '') + (x.propuesta ? '<div class="ck-propuesta"><h3>Propuesta</h3><p>' + U.esc(x.propuesta) + '</p></div>' : '') + (x.observaciones ? '<h3>Observaciones</h3><p>' + U.esc(x.observaciones) + '</p>' : '') +
      '<h3>Nuevo seguimiento</h3>' + notaForm(x, '¿Qué pasó? ¿En qué quedó?') + historial(x) +
      '<h3>Más datos</h3><dl>' + dato('Fase', U.esc(x.fase)) + dato('Tema', U.esc(x.tema)) + dato('Tipo', U.esc(x.tipo)) + dato('Dónde', U.esc(x.ubicacion)) + dato('Origen', U.esc(x.origen)) + dato('Afecta a', U.esc(x.afecta)) + dato(nTickets(x) ? plural(nTickets(x), 'ticket', 'tickets') : 'Tickets', U.esc(x.tickets)) + dato('Relacionada con', rel) + '</dl></div>';
  }
  function abrirFicha(id, modo) {
    var x = buscarItem(id);
    if (!x) return;
    modo_ = modo || '';
    if (vista_ === 'lista' && ancha() && !ficha_) {
      panelId_ = id; panelCerrado_ = false;
      pintar();
      var p = caja().querySelector('.ck-panel');
      if (p) p.scrollTop = 0;
      return;
    }
    if (ficha_) ficha_.cerrar(true);
    fichaId_ = id;
    var d = U.drawer({ titulo: x.titulo, cuerpo: htmlFicha(x), alCerrar: function () { if (ficha_ === d) { ficha_ = null; fichaId_ = ''; modo_ = ''; } } });
    ficha_ = d;
    d.el.classList.add('ck-drawer');
    d.el.addEventListener('click', alClic);
    d.el.addEventListener('submit', alEnviar);
    d.el.addEventListener('change', alCambiar);
    enfocarModo();
  }
  function pintarFicha() {
    if (!ficha_) return;
    var x = buscarItem(fichaId_);
    if (!x) { ficha_.cerrar(); return; }
    conservar(ficha_.el, function () { ficha_.cuerpo(htmlFicha(x)); });
  }
  function enfocarModo() { var f = modo_ && document.getElementById('ck-m-' + modo_); if (f) f.focus(); }
  function todo() { pintar(); pintarFicha(); }

  // --- acciones -----------------------------------------------------------------------
  var tAviso_ = null;
  function avisoDeshacer(texto, fn) {
    var a = document.getElementById('ck-aviso');
    if (!a) { a = document.createElement('div'); a.id = 'ck-aviso'; a.className = 'ck-aviso'; a.setAttribute('role', 'status'); document.body.appendChild(a); }
    a.innerHTML = '<span>' + U.esc(texto) + '</span><button type="button">Deshacer</button>';
    a.hidden = false;
    a.querySelector('button').onclick = function () { a.hidden = true; fn(); };
    clearTimeout(tAviso_);
    tAviso_ = setTimeout(function () { a.hidden = true; }, 7000);
  }
  function marcar(id, estado, extra, sinDeshacer) {
    var x = buscarItem(id);
    if (!x || marcando_[id] || x.estado === estado) return Promise.resolve(false);
    var antes = x.estado, motivo = x.detenida_motivo;
    marcando_[id] = true;
    return api('marcarItemChecklist', Object.assign({ item_id: id, estado: estado }, extra || {})).then(function (r) {
      delete marcando_[id];
      if (!r.ok) { aviso(r.message || 'No se pudo guardar.', 'error'); todo(); return false; }
      x = buscarItem(id);
      if (x && x.estado !== estado) {
        datos_.conteo[x.estado]--; datos_.conteo[estado]++;
        datos_.conteo.total = datos_.items.length - datos_.conteo.DESCARTADO;
        x.estado = estado; x.detenida_en = x.detenida_motivo = ''; x.estado_desde = x.ultimo_en = new Date().toISOString();
      }
      modo_ = ''; movido_ = id;
      todo();
      if (!sinDeshacer && !(extra && extra.no_quedo)) avisoDeshacer((x && x.numero ? 'N° ' + x.numero : 'El punto') + ' pasó a «' + ESTADO[estado].n + '»', function () {
        marcar(id, antes, { nota: DESHECHO }, true).then(function (si) { if (si && motivo) api('detenerItemChecklist', { item_id: id, motivo: motivo }).then(function () { cargar(true); }); });
      });
      cargar(true);
      return true;
    });
  }
  function tocarCheck(b) {
    var x = buscarItem(b.getAttribute('data-item'));
    if (!x || b.getAttribute('aria-disabled')) return;
    var on = b.getAttribute('aria-checked') === 'true';
    marcar(x.item_id, b.getAttribute('data-cual') === 'hecho' ? (on ? 'EN_CURSO' : 'POR_PROBAR') : (on ? 'POR_PROBAR' : 'LISTO'));
  }
  function detener(id, datos) {
    return api('detenerItemChecklist', Object.assign({ item_id: id }, datos)).then(function (r) {
      if (!r.ok) { aviso(r.message, 'error'); return; }
      modo_ = '';
      aviso(datos.retomar ? 'El punto se retomó.' : 'El punto quedó detenido.');
      return cargar(true);
    });
  }
  function quitarSeguimiento(id) {
    U.confirmar({ titulo: 'Quitar este seguimiento', texto: 'Se deja de ver el texto y sus adjuntos. En el historial queda anotado que se quitó.', boton: 'Quitar', peligro: true }).then(function (si) {
      if (si) api('quitarSeguimientoChecklist', { seguimiento_id: id }).then(function (r) { if (!r.ok) { aviso(r.message, 'error'); return; } aviso('Seguimiento quitado.'); cargar(true); });
    });
  }
  function guardarVarios(ids, cambios, texto) {
    return api('guardarVariosChecklist', Object.assign({ item_ids: ids }, cambios)).then(function (r) {
      if (!r.ok) { aviso(r.message, 'error'); return false; }
      aviso(texto || (r.data.cambiados ? plural(r.data.cambiados, 'punto actualizado', 'puntos actualizados') + '.' : 'No había nada que cambiar.'));
      return cargar(true);
    });
  }
  function copiar() {
    var t = textoResumen(), listo = function () { aviso('Resumen copiado. Pégalo en el correo, la minuta o WhatsApp.'); };
    var manual = function () { U.formulario({ titulo: 'Resumen para copiar', boton: 'Cerrar', campos: '<textarea class="sx2-input" rows="18" readonly>' + U.esc(t) + '</textarea>', enviar: function () { return Promise.resolve({ ok: true }); } }); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(listo, manual); else manual();
  }
  function pasoReunion(n) {
    var l = enCola(cola_), i = l.indexOf(buscarItem(reunionId_));
    if (!l.length) { reunionId_ = ''; pintar(); return; }
    // Si el punto salió del grupo al marcarlo, el siguiente ocupa su lugar.
    var p = i === -1 ? (n > 0 ? reunionPos_ : reunionPos_ - 1) : i + n;
    reunionId_ = l[(p + l.length) % l.length].item_id; modo_ = '';
    pintar();
  }
  function entrada(nombre, v, mas) { return '<input class="sx2-input" name="' + nombre + '" value="' + U.esc(v || '') + '" autocomplete="off"' + (mas || '') + '>'; }
  function conLista(nombre, v) {
    return entrada(nombre, v, ' list="ck-dl-' + nombre + '"') + '<datalist id="ck-dl-' + nombre + '">' + distintos(nombre).map(function (o) { return '<option value="' + U.esc(o) + '">'; }).join('') + '</datalist>';
  }
  function area(nombre, v) { return '<textarea class="sx2-input" name="' + nombre + '" rows="3">' + U.esc(v || '') + '</textarea>'; }
  function editarPunto(x) {
    x = x || {};
    U.formulario({
      titulo: x.item_id ? 'Editar punto' : 'Agregar punto', boton: x.item_id ? 'Guardar' : 'Agregar',
      campos: U.campo('Qué hay que hacer', entrada('titulo', x.titulo, ' maxlength="240"')) +
        U.campo('Responsable', conLista('responsable', x.responsable)) +
        U.campo('Fecha de compromiso', '<input type="date" class="sx2-input" name="fecha_compromiso" value="' + U.esc(x.fecha_compromiso || '') + '">') +
        U.campo('Prioridad', '<select class="sx2-select" name="prioridad"><option value="">Sin definir</option>' + PRIORIDADES.map(function (p) { return '<option' + (x.prioridad === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>') +
        U.campo('Fase', conLista('fase', x.fase)) + U.campo('Tema', conLista('tema', x.tema)) +
        U.campo('Problema', area('problema', x.problema)) + U.campo('Propuesta', area('propuesta', x.propuesta)) + U.campo('Observaciones', area('observaciones', x.observaciones)) +
        U.campo('Dónde', entrada('ubicacion', x.ubicacion)) + U.campo('Tickets', entrada('tickets', x.tickets)) +
        U.campo('Relacionada con', entrada('relacionada', x.relacionada), 'Los números de otros puntos, separados por coma.'),
      preparar: function (d) { return d.titulo ? d : 'Escribe qué hay que hacer.'; },
      enviar: function (d) { return api('guardarItemChecklist', Object.assign(d, x.item_id ? { item_id: x.item_id } : { lista_id: listaId_ })); },
      aviso: x.item_id ? 'Punto guardado.' : 'Punto agregado.',
      listo: function () { cargar(true); }
    });
  }
  function editarLista(l) {
    var d = U.formulario({
      titulo: l ? 'Opciones de la lista' : 'Nueva lista', boton: l ? 'Guardar' : 'Crear lista',
      campos: U.campo('Nombre', entrada('nombre', l && l.nombre, ' maxlength="120"')) + U.campo('Descripción', area('descripcion', l && l.descripcion), 'Opcional.') +
        (l && datos_.puede_eliminar ? '<p>' + U.boton({ texto: 'Eliminar esta lista', icono: 'basura', variante: 'fantasma', clase: 'js-ck-lista-eliminar' }) + '</p>' : ''),
      preparar: function (v) { return v.nombre ? v : 'Escribe el nombre de la lista.'; },
      enviar: function (v) { return api('guardarChecklist', l ? Object.assign(v, { lista_id: l.lista_id }) : v); },
      aviso: l ? 'Lista guardada.' : 'Lista creada.',
      listo: function (r) { if (l) cargar(true); else abrirLista(r.data.lista_id); }
    });
    var b = d.el.querySelector('.js-ck-lista-eliminar');
    if (b) b.addEventListener('click', function () {
      U.confirmar({ titulo: 'Eliminar «' + l.nombre + '»', texto: 'La lista y sus ' + plural(datos_.items.length, 'punto', 'puntos') + ' dejan de verse para todos.', boton: 'Eliminar lista', peligro: true }).then(function (si) {
        if (!si) return;
        api('eliminarChecklist', { lista_id: l.lista_id }).then(function (r) {
          if (!r.ok) { aviso(r.message, 'error'); return; }
          d.cerrar(); aviso('Lista eliminada.'); abrirLista('');
        });
      });
    });
  }

  // --- Excel --------------------------------------------------------------------------
  // Título de columna (sin tildes ni signos) → campo. La primera coincidencia manda.
  var COLUMNAS = {
    numero: ['n', 'no', 'nro', 'numero', 'item'], titulo: ['mejora', 'punto', 'titulo', 'tarea', 'actividad', 'que hay que hacer', 'nombre'], tema: ['paquete', 'tema', 'categoria', 'area'],
    modulo: ['modulo'], submodulo: ['submodulo'], seccion: ['seccion'], tipo: ['tipo'], problema: ['problema situacion', 'problema', 'situacion', 'descripcion', 'detalle'],
    propuesta: ['propuesta de solucion', 'propuesta', 'solucion'], prioridad: ['prioridad'], fase: ['fase', 'etapa'], origen: ['origen'], contratistas: ['contratistas', 'contra tistas'],
    profesionales: ['profesionales', 'profe sionales'], constructoras: ['constructoras afectadas'], relacionada: ['relacionada con n', 'relacionada con'], responsable: ['responsable', 'encargado'],
    estado: ['estado'], fecha_compromiso: ['fecha compromiso', 'fecha de compromiso', 'plazo'], observaciones: ['observaciones', 'comentarios'], tickets: ['tickets']
  };
  function clave(t) { return norm(t).replace(/[^a-z0-9]+/g, ' ').trim(); }
  function fechaExcel(v) {
    v = String(v || '').trim();
    if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Math.round((Math.floor(Number(v)) - 25569) * 864e5)).toISOString().slice(0, 10);
    var m = v.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
    return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : v;
  }
  /** Busca en las hojas visibles la fila de títulos y devuelve { items, titulo } o null. */
  function interpretar(hojas) {
    for (var h = 0; h < hojas.length; h++) {
      if (hojas[h].oculta) continue;
      var filas = hojas[h].filas;
      for (var i = 0; i < Math.min(filas.length, 20); i++) {
        var col = {}, titulos = Array.from(filas[i] || [], clave);
        Object.keys(COLUMNAS).forEach(function (c) {
          COLUMNAS[c].some(function (alias) { var p = titulos.indexOf(alias); if (p !== -1) { col[c] = p; return true; } return false; });
        });
        if (col.titulo === undefined || Object.keys(col).length < 3) continue;
        var items = [];
        filas.slice(i + 1).forEach(function (f) {
          var v = function (c) { return col[c] === undefined ? '' : String(f[col[c]] === undefined ? '' : f[col[c]]).trim(); };
          if (!v('titulo')) return;
          var sitio = [v('modulo'), v('submodulo'), v('seccion')].filter(function (s, n, a) { return s && a.indexOf(s) === n; }).join(' › ');
          var reportes = [Number(v('contratistas')) ? plural(Number(v('contratistas')), 'contratista', 'contratistas') : '', Number(v('profesionales')) ? plural(Number(v('profesionales')), 'profesional', 'profesionales') : ''].filter(Boolean).join(' y ');
          items.push({
            numero: v('numero'), titulo: v('titulo'), tema: v('tema'), ubicacion: sitio, tipo: v('tipo'), problema: v('problema'), propuesta: v('propuesta'), prioridad: v('prioridad'), fase: v('fase'), origen: v('origen'),
            afecta: [v('constructoras'), reportes].filter(Boolean).join('. '), relacionada: v('relacionada'), responsable: v('responsable'), estado: v('estado'), fecha_compromiso: fechaExcel(v('fecha_compromiso')), observaciones: v('observaciones'), tickets: v('tickets')
          });
        });
        if (items.length) return { items: items, titulo: i > 0 && filas[0] && filas[0][0] ? String(filas[0][0]).trim() : hojas[h].hoja };
      }
    }
    return null;
  }
  function traerExcel() {
    var leido = null;
    U.formulario({
      titulo: 'Traer de Excel', boton: 'Traer puntos', ocupado: 'Trayendo…',
      campos: U.campo('Archivo .xlsx', '<input type="file" class="sx2-input js-ck-archivo" accept=".xlsx">', 'Una fila por punto, con una columna «Mejora», «Tarea» o «Título».') +
        '<p class="ck-leido js-ck-leido" role="status"></p>' +
        (datos_ ? U.campo('Dónde quedan', '<select class="sx2-select" name="destino"><option value="">En una lista nueva</option><option value="' + U.esc(listaId_) + '">Actualizar «' + U.esc(datos_.lista.nombre) + '»</option></select>', 'Al actualizar se agregan los puntos nuevos y se corrige la descripción de los que ya están. Los checks, responsables y fechas de SIGSO no cambian.') : '') +
        '<div class="js-ck-nombre">' + U.campo('Nombre de la lista', entrada('nombre', '', ' maxlength="120"')) + '</div>',
      alMontar: function (form) {
        var info = form.querySelector('.js-ck-leido');
        form.querySelector('.js-ck-archivo').addEventListener('change', function (ev) {
          var a = ev.target.files[0];
          leido = null;
          info.textContent = a ? 'Leyendo…' : '';
          if (!a) return;
          SigsoLectorXlsx.leer(a).then(function (hojas) {
            leido = interpretar(hojas);
            info.textContent = leido ? 'Se encontraron ' + plural(leido.items.length, 'punto', 'puntos') + '.' : 'No se encontró una tabla con una columna «Mejora», «Tarea» o «Título».';
            if (leido && !form.elements.nombre.value) form.elements.nombre.value = leido.titulo.slice(0, 120);
          }).catch(function () { info.textContent = 'No se pudo leer. Revisa que sea un archivo .xlsx.'; });
        });
        if (form.elements.destino) form.elements.destino.addEventListener('change', function () { form.querySelector('.js-ck-nombre').hidden = !!form.elements.destino.value; });
      },
      preparar: function (d) { return !leido ? 'Elige un archivo con puntos para traer.' : (!d.destino && !d.nombre ? 'Escribe el nombre de la lista.' : d); },
      enviar: function (d) { return api('importarChecklist', { lista_id: d.destino || '', nombre: d.nombre, items: leido.items }); },
      aviso: function (r) { return !r.data.nuevos && !r.data.actualizados ? 'El Excel no trae cambios.' : r.data.actualizados || r.data.sin_cambios ? plural(r.data.nuevos, 'punto nuevo', 'puntos nuevos') + ' y ' + plural(r.data.actualizados, 'actualizado', 'actualizados') + '.' : plural(r.data.nuevos, 'punto agregado', 'puntos agregados') + '.'; },
      listo: function (r) { abrirLista(r.data.lista_id); }
    });
  }

  // --- eventos ------------------------------------------------------------------------
  function idFicha(t) { var f = t.closest('.js-ck-ficha'); return f ? f.getAttribute('data-item') : ''; }
  function alClic(ev) {
    var t = ev.target, b;
    if ((b = t.closest('.js-ck-check'))) { tocarCheck(b); return; }
    if (t.closest('.js-ck-marca')) return;
    if ((b = t.closest('.js-ck-abrir'))) { abrirFicha(b.getAttribute('data-item')); return; }
    if ((b = t.closest('.js-ck-vista'))) { irA(b.getAttribute('data-vista')); return; }
    if ((b = t.closest('.js-ck-etapa'))) { var e = b.getAttribute('data-estado'); estado_ = estado_ === e ? '' : e; if (vista_ !== 'lista' && vista_ !== 'tablero') irA('lista'); else pintar(); return; }
    if ((b = t.closest('.js-ck-senal'))) { var s = b.getAttribute('data-senal'); senal_ = senal_ === s ? '' : s; pintar(); return; }
    if ((b = t.closest('.js-ck-periodo'))) { periodo_ = b.getAttribute('data-periodo'); pintar(); return; }
    if ((b = t.closest('.js-ck-reu'))) { reunionId_ = b.getAttribute('data-item'); modo_ = ''; pintar(); return; }
    if ((b = t.closest('.js-ck-poner'))) { marcar(idFicha(b), b.getAttribute('data-estado')); return; }
    if ((b = t.closest('.js-ck-modo'))) { modo_ = b.getAttribute('data-modo') || ''; todo(); enfocarModo(); return; }
    if ((b = t.closest('.js-ck-ir'))) {
      var campo = b.getAttribute('data-campo'), valor = b.getAttribute('data-valor');
      estado_ = senal_ = resp_ = q_ = ''; grupo_ = campo; cerrados_ = {};
      distintos(campo).concat('').forEach(function (v) { if (v !== valor) cerrados_[v] = true; });
      irA('lista');
      return;
    }
    if ((b = t.closest('.js-ck-anotar'))) { var ta = b.closest('.js-ck-ficha').querySelector('.js-ck-nota textarea'); ta.scrollIntoView({ block: 'center' }); ta.focus({ preventScroll: true }); return; }
    if ((b = t.closest('.js-ck-verhist'))) { verHist_ = b.getAttribute('data-ver'); todo(); return; }
    if ((b = t.closest('.js-ck-vermov'))) { verMov_ = b.getAttribute('data-ver'); topeMov_ = 200; pintar(); return; }
    if (t.closest('.js-ck-masmov')) { topeMov_ += 200; pintar(); return; }
    if ((b = t.closest('.js-ck-quitar-seg'))) { quitarSeguimiento(b.getAttribute('data-seg')); return; }
    var zona = t.closest('[data-adj]'), k = zona && zona.getAttribute('data-adj');
    if (zona && t.closest('.js-ck-link')) { var l = zona.querySelector('.ck-link'); l.hidden = !l.hidden; linkAbierto_ = l.hidden ? '' : k; if (!l.hidden) l.querySelector('input').focus(); return; }
    if (zona && t.closest('.js-ck-link-ok')) { agregarLink(zona); return; }
    if (zona && (b = t.closest('.js-ck-adj-quitar'))) { adj_[k].splice(Number(b.getAttribute('data-i')), 1).forEach(soltarVista); pintarAdj(k); return; }
    if (t.closest('.js-ck-retomar')) { detener(idFicha(t), { retomar: true }); return; }
    if (t.closest('.js-ck-cerrar-panel')) { panelCerrado_ = true; panelId_ = ''; pintar(); return; }
    if (t.closest('.js-ck-paso-ant')) { pasoReunion(-1); return; }
    if (t.closest('.js-ck-paso-sig')) { pasoReunion(1); return; }
    if (t.closest('.js-ck-terminar')) { periodo_ = '1'; persona_ = ''; irA('seguimiento'); return; }
    if (t.closest('.js-ck-copiar')) { copiar(); return; }
    if (t.closest('.js-ck-seleccion')) { seleccion_ = !seleccion_; marcas_ = {}; pintar(); return; }
    if (t.closest('.js-ck-fechas')) { estado_ = senal_ = resp_ = q_ = ''; irA('lista'); seleccion_ = true; pintar(); return; }
    if (t.closest('.js-ck-todos')) { visibles().forEach(function (x) { marcas_[x.item_id] = true; }); pintar(); return; }
    if (t.closest('.js-ck-aplicar')) {
      var c = {}, v = function (id) { return document.getElementById(id).value.trim(); };
      if (v('ck-l-resp')) c.responsable = v('ck-l-resp');
      if (v('ck-l-fecha')) c.fecha_compromiso = v('ck-l-fecha');
      if (v('ck-l-prio')) c.prioridad = v('ck-l-prio');
      if (!Object.keys(c).length) { aviso('Elige un responsable, una fecha o una prioridad.', 'error'); return; }
      guardarVarios(Object.keys(marcas_), c).then(function (si) { if (si !== false) { seleccion_ = false; marcas_ = {}; pintar(); } });
      return;
    }
    if (t.closest('.js-ck-recargar')) { cargar(false); return; }
    if (t.closest('.js-ck-limpiar')) { estado_ = senal_ = resp_ = q_ = ''; pintar(); return; }
    if (t.closest('.js-ck-nuevo')) { editarPunto(); return; }
    if (t.closest('.js-ck-excel')) { traerExcel(); return; }
    if (t.closest('.js-ck-lista-nueva')) { editarLista(null); return; }
    if (t.closest('.js-ck-lista-editar')) { editarLista(datos_.lista); return; }
    if (t.closest('.js-ck-editar')) { editarPunto(buscarItem(idFicha(t))); return; }
    if (t.closest('.js-ck-eliminar')) {
      var x = buscarItem(idFicha(t));
      U.confirmar({ titulo: 'Eliminar este punto', texto: '«' + x.titulo + '» deja de verse para todos. Si solo no se va a hacer, usa «Descartar».', boton: 'Eliminar punto', peligro: true }).then(function (si) {
        if (si) api('eliminarItemChecklist', { item_id: x.item_id }).then(function (r) { if (!r.ok) { aviso(r.message, 'error'); return; } aviso('Punto eliminado.'); cargar(true); });
      });
      return;
    }
    // Tocar cualquier parte de la fila abre el punto.
    if ((b = t.closest('.ck-fila')) && !t.closest('button, input')) abrirFicha(b.getAttribute('data-fila'));
  }
  function alEnviar(ev) {
    var f = ev.target;
    if (!f.matches('.js-ck-nota, .js-ck-motivo')) return;
    ev.preventDefault();
    var campo = f.querySelector('textarea, input'), texto = campo.value.trim(), id = idFicha(f), modo = f.getAttribute('data-modo'), boton = f.querySelector('button[type=submit]');
    var zona = f.querySelector('[data-adj]'), k = zona ? zona.getAttribute('data-adj') : '';
    // Un link escrito y no agregado también cuenta: nadie espera perderlo.
    if (zona && zona.querySelector('.js-ck-link-url').value.trim() && !agregarLink(zona)) return;
    if (!texto && (modo || !(adj_[k] || []).length)) { campo.focus(); if (!modo) aviso('Escribe qué pasó o agrega una foto, un archivo o un link.', 'error'); return; }
    boton.disabled = true;
    var fin = function () { boton.disabled = false; };
    if (modo === 'descartar') { marcar(id, 'DESCARTADO', { nota: texto }).then(fin); return; }
    if (modo === 'detener') { detener(id, { motivo: texto }).then(fin); return; }
    reunirAdj(k).then(function (adjuntos) {
      if (!adjuntos) { fin(); return; }
      if (modo === 'fallo') return marcar(id, 'EN_CURSO', { no_quedo: true, nota: texto, adjuntos: adjuntos }).then(function (si) { fin(); if (si) { limpiarAdj(k); todo(); } });
      return api('comentarItemChecklist', { item_id: id, texto: texto, adjuntos: adjuntos }).then(function (r) {
        fin();
        if (!r.ok) { aviso(r.message, 'error'); return; }
        // El formulario pudo repintarse mientras se guardaba: se limpia el que esté a la vista.
        document.querySelectorAll('[data-borrador="' + CSS.escape(k) + '"]').forEach(function (e) { e.value = ''; });
        limpiarAdj(k); pintarAdj(k);
        if (verHist_ === 'adj' && !adjuntos.length) verHist_ = '';
        aviso('Seguimiento guardado.');
        return cargar(true);
      });
    });
  }
  function alCambiar(ev) {
    var t = ev.target, c = {};
    if (t.matches('.js-ck-file')) { agregarArchivos(t.closest('[data-adj]').getAttribute('data-adj'), t.files); t.value = ''; return; }
    if (!t.matches('.js-ck-campo')) return;
    // Una fecha a medio escribir llega vacía: solo se borra si el campo quedó realmente vacío.
    if (t.validity && t.validity.badInput) return;
    c[t.name] = t.value.trim();
    guardarVarios([idFicha(t)], c, t.name === 'responsable' ? 'Responsable guardado.' : 'Fecha guardada.');
  }
  var espera_ = null, espAncho_ = null, eraAncha_ = null, arrastra_ = '';
  function dentro(ev) { var c = document.getElementById('checklist-v2'); return !!c && c.contains(ev.target); }
  document.addEventListener('click', function (ev) { if (dentro(ev)) alClic(ev); });
  document.addEventListener('submit', function (ev) { if (dentro(ev)) alEnviar(ev); });
  document.addEventListener('input', function (ev) {
    if (ev.target.id !== 'ck-q') return;
    q_ = ev.target.value;
    clearTimeout(espera_);
    // Solo la lista: repintar el buscador mientras se escribe mueve el cursor.
    espera_ = setTimeout(function () { var z = document.querySelector('#checklist-v2 .js-ck-cuerpo'); if (z && datos_) z.innerHTML = vista_ === 'tablero' ? cuerpoTablero() : cuerpoLista(); }, 150);
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!dentro(ev)) return;
    if (t.id === 'ck-lista') abrirLista(t.value);
    if (t.id === 'ck-resp') { resp_ = t.value; pintar(); }
    if (t.id === 'ck-grupo') { grupo_ = t.value; cerrados_ = {}; recordar(); pintar(); }
    if (t.id === 'ck-persona') { persona_ = t.value; pintar(); }
    if (t.id === 'ck-cola') { cola_ = t.value; reunionId_ = ''; modo_ = ''; pintar(); }
    if (t.matches('.js-ck-marca')) { var id = t.getAttribute('data-item'); if (t.checked) marcas_[id] = true; else delete marcas_[id]; pintar(); }
    alCambiar(ev);
  });
  document.addEventListener('toggle', function (ev) {
    if (ev.target.matches && ev.target.matches('.ck-grupo')) cerrados_[ev.target.getAttribute('data-grupo')] = !ev.target.open;
  }, true);
  // En la ficha (al lado o en el cajón): Enter agrega el link; se puede pegar una captura o soltar archivos.
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || !ev.target.matches || !ev.target.matches('.js-ck-link-url, .js-ck-link-nom')) return;
    ev.preventDefault();
    agregarLink(ev.target.closest('[data-adj]'));
  });
  function zonaDe(t) {
    if (!t.closest) return null;
    var f = t.closest('.js-ck-nota, .js-ck-motivo') || t.closest('.js-ck-ficha');
    return f && (f.matches('.js-ck-ficha') ? f.querySelector('.js-ck-nota [data-adj]') : f.querySelector('[data-adj]'));
  }
  document.addEventListener('paste', function (ev) {
    var z = ev.clipboardData && ev.clipboardData.files.length && !ev.clipboardData.getData('text/plain') && zonaDe(ev.target);
    if (!z) return;
    ev.preventDefault();
    agregarArchivos(z.getAttribute('data-adj'), ev.clipboardData.files);
  });
  function traeArchivos(ev) { return !arrastra_ && ev.dataTransfer && Array.prototype.indexOf.call(ev.dataTransfer.types, 'Files') !== -1; }
  function marcarSoltar(z) { document.querySelectorAll('.ck-soltar').forEach(function (e) { if (!z || e !== z.closest('form')) e.classList.remove('ck-soltar'); }); if (z) z.closest('form').classList.add('ck-soltar'); }
  document.addEventListener('dragover', function (ev) { if (!traeArchivos(ev)) return; var z = zonaDe(ev.target); marcarSoltar(z); if (z) ev.preventDefault(); });
  document.addEventListener('dragleave', function (ev) { if (!ev.relatedTarget) marcarSoltar(null); });
  document.addEventListener('drop', function (ev) {
    var z = traeArchivos(ev) && zonaDe(ev.target);
    marcarSoltar(null);
    if (!z) return;
    ev.preventDefault();
    agregarArchivos(z.getAttribute('data-adj'), ev.dataTransfer.files);
  });
  // Atajos de la reunión, solo si el módulo está a la vista y no se está escribiendo.
  document.addEventListener('keydown', function (ev) {
    var c = document.getElementById('checklist-v2');
    if (vista_ !== 'reunion' || !c || !c.offsetParent || !datos_ || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector('.sx2-drawer, .sx2-dialogo') || /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
    var k = ev.key.toLowerCase(), b = k === 'h' || k === 'p' ? c.querySelector('.ck-grande .ck--' + (k === 'h' ? 'hecho' : 'probado')) : null;
    if (b) tocarCheck(b);
    if (k === 'arrowleft' || k === 'arrowright') { ev.preventDefault(); pasoReunion(k === 'arrowleft' ? -1 : 1); }
  });
  // Arrastrar entre etapas. Sacar algo de «Por probar» a «En curso» pregunta qué falló.
  document.addEventListener('dragstart', function (ev) {
    var c = ev.target.closest && ev.target.closest('.ck-tarjeta[data-arrastra]');
    if (!c) return;
    arrastra_ = c.getAttribute('data-arrastra');
    ev.dataTransfer.setData('text/plain', c.querySelector('button').textContent);
    ev.dataTransfer.effectAllowed = 'move';
    c.classList.add('ck-tarjeta--va');
  });
  function soltarColumnas(menos) { document.querySelectorAll('.ck-col--sobre').forEach(function (c) { if (c !== menos) c.classList.remove('ck-col--sobre'); }); }
  document.addEventListener('dragend', function () { arrastra_ = ''; soltarColumnas(); document.querySelectorAll('.ck-tarjeta--va').forEach(function (c) { c.classList.remove('ck-tarjeta--va'); }); });
  document.addEventListener('dragover', function (ev) {
    if (!arrastra_) return;
    var c = ev.target.closest && ev.target.closest('.ck-col');
    soltarColumnas(c);
    if (c) { ev.preventDefault(); c.classList.add('ck-col--sobre'); }
  });
  document.addEventListener('drop', function (ev) {
    var c = arrastra_ && ev.target.closest && ev.target.closest('.ck-col'), x = c && buscarItem(arrastra_);
    if (!x) return;
    ev.preventDefault();
    var a = c.getAttribute('data-col');
    if (hecho(x) && a === 'EN_CURSO') { abrirFicha(x.item_id, 'fallo'); enfocarModo(); return; }
    marcar(x.item_id, a);
  });
  // Al cruzar el ancho en que cabe la ficha al lado, se reacomoda.
  window.addEventListener('resize', function () {
    clearTimeout(espAncho_);
    espAncho_ = setTimeout(function () { var c = document.getElementById('checklist-v2'); if (!c || !c.offsetParent || !datos_) return; var a = ancha(); if (a !== eraAncha_) { eraAncha_ = a; pintar(); } }, 150);
  });

  window.SigsoChecklist = {
    cargar: function () { cargar(false); },
    refrescar: function () {
      var a = document.activeElement;
      if (document.querySelector('.sx2-drawer, .sx2-dialogo') || arrastra_ || (a && dentro({ target: a }) && /INPUT|SELECT|TEXTAREA/.test(a.tagName))) return;
      cargar(true);
    },
    interpretar: interpretar
  };
})();
