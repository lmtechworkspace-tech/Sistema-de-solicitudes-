/**
 * checklist-v2.js — módulo «Checklist» (23-12-2026, backend checklist.js).
 *
 * Una pantalla: la lista con sus puntos agrupados y dos checks por fila, «Hecho» y
 * «Probado». Lo demás (problema, propuesta, tickets, seguimiento) está en la ficha
 * que se abre al tocar el punto. Las listas se crean a mano o se traen de un Excel.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ESTADO = {
    PENDIENTE: { n: 'Pendiente', tab: 'Pendientes', tono: 'neutro' },
    EN_CURSO: { n: 'En curso', tab: 'En curso', tono: 'info' },
    POR_PROBAR: { n: 'Por probar', tab: 'Por probar', tono: 'alerta' },
    LISTO: { n: 'Cumplida', tab: 'Cumplidas', tono: 'ok' },
    DESCARTADO: { n: 'Descartada', tab: 'Descartadas', tono: 'neutro' }
  };
  var ORDEN_PRIORIDAD = { Urgente: 0, Alta: 1, Media: 2, Baja: 3 };
  var TONO_PRIORIDAD = { Urgente: 'critico', Alta: 'alerta', Media: 'info', Baja: 'neutro' };
  var GRUPOS = [{ id: 'fase', texto: 'Fase', vacio: 'Sin fase' }, { id: 'tema', texto: 'Tema', vacio: 'Sin tema' }, { id: 'responsable', texto: 'Responsable', vacio: 'Sin responsable' }];
  var LLAVE = 'sigso_checklist_vista';

  var listas_ = null, datos_ = null, listaId_ = '', turno_ = 0;
  var estado_ = '', grupo_ = 'fase', resp_ = '', q_ = '', cerrados_ = {};
  var ficha_ = null, fichaId_ = '', marcando_ = {};
  try { var g_ = JSON.parse(localStorage.getItem(LLAVE) || '{}'); listaId_ = g_.lista || ''; if (GRUPOS.some(function (x) { return x.id === g_.grupo; })) grupo_ = g_.grupo; } catch (e) { /* sin storage */ }

  // --- utilidades ---------------------------------------------------------------------
  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function aviso(texto, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: texto, tipo: tipo || 'exito' }); }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function recordar() { try { localStorage.setItem(LLAVE, JSON.stringify({ lista: listaId_, grupo: grupo_ })); } catch (e) { /* sin storage */ } }
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function fecha(k) { return /^\d{4}-\d{2}-\d{2}/.test(k || '') ? Number(k.slice(8, 10)) + ' ' + MES[Number(k.slice(5, 7)) - 1] : ''; }
  function hoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
  function cuando(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return fecha(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(d)) + ', ' + new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  }
  function cerrado(x) { return x.estado === 'LISTO' || x.estado === 'DESCARTADO'; }
  function vencido(x) { return !!x.fecha_compromiso && !cerrado(x) && x.fecha_compromiso < hoy(); }
  function buscarItem(id) { return ((datos_ && datos_.items) || []).filter(function (x) { return x.item_id === id; })[0]; }
  function porNumero(n) { return datos_.items.filter(function (x) { return x.numero === n; })[0]; }
  function distintos(campo) {
    var v = {};
    datos_.items.forEach(function (x) { if (x[campo]) v[x[campo]] = 1; });
    return Object.keys(v).sort(function (a, b) { return a.localeCompare(b, 'es', { numeric: true }); });
  }
  function nTickets(x) { return (x.tickets.match(/#/g) || []).length; }

  function caja() {
    var s = document.getElementById('modulo-checklist');
    if (!s) return null;
    var c = document.getElementById('checklist-v2');
    if (!c) { c = document.createElement('div'); c.id = 'checklist-v2'; c.className = 'sx2'; s.appendChild(c); }
    return c;
  }
  function cabecera(acciones) {
    var l = datos_ && datos_.lista;
    return '<header class="sx2-cabecera gde-banda"><div class="sx2-cabecera__txt"><nav class="gde-migas" aria-label="Ruta"><span>Gestión</span>' + U.ico('derecha', 12) + '<span>Checklist</span></nav>' +
      '<h1>' + U.esc(l ? l.nombre : 'Checklist') + '</h1>' + (l && l.descripcion ? '<span class="sx2-tenue ck-desc">' + U.esc(l.descripcion) + '</span>' : '') + '</div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }

  // --- carga --------------------------------------------------------------------------
  function mostrarError(m) {
    var c = caja();
    if (c) c.innerHTML = '<div class="sx2-pagina ck">' + cabecera() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: m || 'Inténtalo de nuevo.', accion: U.boton({ texto: 'Reintentar', clase: 'js-ck-recargar' }) }) }) + '</div>';
  }
  function cargar(silencioso) {
    var c = caja();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso) c.innerHTML = '<div class="sx2-pagina ck">' + cabecera() + U.esqueleto('tabla', 8) + '</div>';
    api('listarChecklists').then(function (r) {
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
  function abrirLista(id) { listaId_ = id; estado_ = ''; resp_ = ''; q_ = ''; cerrados_ = {}; datos_ = null; cargar(false); }

  // --- pantalla -----------------------------------------------------------------------
  function check(x, cual) {
    var on = cual === 'hecho' ? (x.estado === 'POR_PROBAR' || x.estado === 'LISTO') : x.estado === 'LISTO';
    var txt = cual === 'hecho' ? 'Hecho' : 'Probado';
    return '<button type="button" role="checkbox" aria-checked="' + on + '" class="ck-check ck-check--' + cual + ' js-ck-check" data-item="' + U.esc(x.item_id) + '" data-cual="' + cual + '"' +
      (x.estado === 'DESCARTADO' ? ' disabled' : '') + ' aria-label="' + txt + ': ' + U.esc(x.titulo) + '"><span class="ck-check__caja">' + U.ico('check', 14) + '</span><span class="ck-check__txt">' + txt + '</span></button>';
  }
  function avance(k) {
    var pct = k.total ? Math.round(k.LISTO * 100 / k.total) : 0;
    var tramo = function (e) { return k[e] ? '<span class="ck-tramo ck-tramo--' + e + '" style="flex:' + k[e] + '" title="' + ESTADO[e].n + ': ' + k[e] + '"></span>' : ''; };
    return '<section class="ck-avance"><p class="ck-avance__txt"><b>' + k.LISTO + ' de ' + k.total + '</b> cumplidas <span>' + pct + '%</span></p>' +
      '<div class="ck-tramos" role="img" aria-label="' + ['LISTO', 'POR_PROBAR', 'EN_CURSO', 'PENDIENTE'].map(function (e) { return ESTADO[e].n + ' ' + k[e]; }).join(', ') + '">' +
      ['LISTO', 'POR_PROBAR', 'EN_CURSO', 'PENDIENTE'].map(tramo).join('') + '</div></section>';
  }
  function fila(x) {
    var meta = [x.numero ? 'N° ' + x.numero : '', grupo_ === 'tema' ? '' : x.tema, nTickets(x) ? plural(nTickets(x), 'ticket', 'tickets') : ''].filter(Boolean).join(' · ');
    return '<li class="ck-fila' + (cerrado(x) ? ' ck-fila--cerrada' : '') + '">' + check(x, 'hecho') + check(x, 'probado') +
      '<button type="button" class="ck-punto js-ck-abrir" data-item="' + U.esc(x.item_id) + '"><span class="ck-punto__t">' + U.esc(x.titulo) + '</span><span class="ck-punto__m">' + U.esc(meta) + '</span></button>' +
      '<span class="ck-prioridad">' + (x.prioridad ? U.badge(x.prioridad, TONO_PRIORIDAD[x.prioridad]) : '') + '</span>' +
      '<span class="ck-resp">' + (x.responsable ? U.esc(x.responsable) : '<i>Sin responsable</i>') + '</span>' +
      '<span class="ck-fecha' + (vencido(x) ? ' ck-fecha--mal' : '') + '">' + (x.fecha_compromiso ? U.esc(fecha(x.fecha_compromiso)) + (vencido(x) ? ', atrasada' : '') : '<i>Sin fecha</i>') + '</span>' +
      '<span class="ck-estado">' + U.badge(ESTADO[x.estado].n, ESTADO[x.estado].tono) + '</span></li>';
  }
  function visibles() {
    var q = norm(q_);
    return datos_.items.filter(function (x) {
      if (estado_ ? x.estado !== estado_ : x.estado === 'DESCARTADO') return false;
      if (resp_ && (resp_ === '-' ? x.responsable : x.responsable !== resp_)) return false;
      return !q || norm([x.numero, x.titulo, x.tema, x.ubicacion, x.problema, x.propuesta, x.tickets, x.afecta].join(' ')).indexOf(q) !== -1;
    });
  }
  function grupos(lista) {
    var g = GRUPOS.filter(function (x) { return x.id === grupo_; })[0], mapa = {};
    lista.forEach(function (x) { var k = x[grupo_] || ''; (mapa[k] = mapa[k] || []).push(x); });
    return Object.keys(mapa).sort(function (a, b) {
      if (!a || !b) return a ? -1 : 1;
      // «Fase 1, Fase 2» primero; las otras etapas, en el orden en que vienen.
      if (grupo_ === 'fase' && /\d/.test(a) !== /\d/.test(b)) return /\d/.test(a) ? -1 : 1;
      return a.localeCompare(b, 'es', { numeric: true });
    }).map(function (k) {
      var items = mapa[k].slice().sort(function (a, b) {
        return (ORDEN_PRIORIDAD[a.prioridad] === undefined ? 9 : ORDEN_PRIORIDAD[a.prioridad]) - (ORDEN_PRIORIDAD[b.prioridad] === undefined ? 9 : ORDEN_PRIORIDAD[b.prioridad]);
      });
      var todos = datos_.items.filter(function (x) { return (x[grupo_] || '') === k && x.estado !== 'DESCARTADO'; });
      var listos = todos.filter(function (x) { return x.estado === 'LISTO'; }).length;
      return '<details class="ck-grupo" data-grupo="' + U.esc(k) + '"' + (cerrados_[k] ? '' : ' open') + '><summary>' + U.ico('abajo', 16) + '<h2>' + U.esc(k || g.vacio) + '</h2><span>' + listos + ' de ' + todos.length + ' cumplidas</span></summary>' +
        '<ul>' + items.map(fila).join('') + '</ul></details>';
    }).join('');
  }
  function cuerpoLista() {
    var lista = visibles();
    if (!datos_.items.length) return U.vacio({ icono: 'lista', titulo: 'Esta lista está vacía', texto: 'Agrega el primer punto o tráelos de un Excel.' });
    if (!lista.length) return U.vacio({ icono: 'lupa', titulo: 'Nada con ese filtro', texto: 'Cambia la búsqueda o elige otro estado.', accion: U.boton({ texto: 'Quitar filtros', clase: 'js-ck-limpiar' }) });
    return '<div class="ck-titulos" aria-hidden="true"><span>Hecho</span><span>Probado</span><span>Punto</span><span>Prioridad</span><span>Responsable</span><span>Compromiso</span><span>Estado</span></div>' + grupos(lista);
  }
  function pintar() {
    var c = caja();
    if (!c || !listas_) return;
    if (!datos_) {
      c.innerHTML = '<div class="sx2-pagina ck">' + cabecera() + U.card({ cuerpo: U.vacio({ icono: 'lista', titulo: 'Todavía no hay listas', texto: 'Trae una matriz de Excel y cada fila queda como un punto para marcar. También puedes partir de cero.',
        accion: '<span class="ck-vacio">' + U.boton({ texto: 'Traer de Excel', icono: 'subir', variante: 'primario', clase: 'js-ck-excel' }) + U.boton({ texto: 'Crear lista vacía', clase: 'js-ck-lista-nueva' }) + '</span>' }) }) + '</div>';
      return;
    }
    var k = datos_.conteo;
    var tabs = [['', 'Todas', k.total]].concat(Object.keys(ESTADO).filter(function (e) { return e !== 'DESCARTADO' || k[e] || estado_ === e; }).map(function (e) { return [e, ESTADO[e].tab, k[e]]; }));
    var foco = document.activeElement, conFoco = foco && c.contains(foco) ? (foco.id ? '#' + foco.id : foco.getAttribute('data-item') ? '[data-item="' + foco.getAttribute('data-item') + '"]' + (foco.getAttribute('data-cual') ? '[data-cual="' + foco.getAttribute('data-cual') + '"]' : '.js-ck-abrir') : '') : '';
    c.innerHTML = '<div class="sx2-pagina ck">' +
      cabecera(U.boton({ texto: 'Agregar punto', icono: 'nueva', variante: 'primario', clase: 'js-ck-nuevo' }) + U.boton({ texto: 'Traer de Excel', icono: 'subir', clase: 'js-ck-excel' }) + U.boton({ texto: 'Nueva lista', clase: 'js-ck-lista-nueva' }) + U.boton({ soloIcono: true, icono: 'ajustes', titulo: 'Nombre de la lista y otras opciones', clase: 'js-ck-lista-editar' })) +
      (listas_.length > 1 ? '<div class="ck-listas">' + listas_.map(function (l) { return U.chip({ texto: l.nombre, n: l.conteo.LISTO + '/' + l.conteo.total, activo: l.lista_id === listaId_, clase: 'js-ck-lista', datos: { lista: l.lista_id } }); }).join('') + '</div>' : '') +
      '<section class="sx2-card ck-tarjeta">' + avance(k) +
        '<div class="ck-filtros"><div class="sx2-chips">' + tabs.map(function (t) { return U.chip({ texto: t[1], n: t[2], activo: estado_ === t[0], clase: 'js-ck-estado', datos: { estado: t[0] } }); }).join('') + '</div>' +
          '<div class="ck-filtros__der"><input id="ck-q" class="sx2-input" type="search" placeholder="Buscar" aria-label="Buscar en la lista" value="' + U.esc(q_) + '">' +
          '<select id="ck-resp" class="sx2-select" aria-label="Responsable"><option value="">Todos los responsables</option>' + distintos('responsable').map(function (r) { return '<option' + (resp_ === r ? ' selected' : '') + '>' + U.esc(r) + '</option>'; }).join('') + '<option value="-"' + (resp_ === '-' ? ' selected' : '') + '>Sin responsable</option></select>' +
          '<label class="ck-agrupar"><span>Agrupar por</span><select id="ck-grupo" class="sx2-select">' + GRUPOS.map(function (g) { return '<option value="' + g.id + '"' + (grupo_ === g.id ? ' selected' : '') + '>' + g.texto + '</option>'; }).join('') + '</select></label></div></div>' +
        '<div class="js-ck-cuerpo">' + cuerpoLista() + '</div></section></div>';
    if (conFoco) { var f = c.querySelector(conFoco); if (f) f.focus({ preventScroll: true }); }
  }

  // --- ficha del punto ----------------------------------------------------------------
  function dato(et, v) { return v ? '<div><dt>' + et + '</dt><dd>' + v + '</dd></div>' : ''; }
  function suceso(s) {
    var t = s.tipo === 'NO_QUEDO' ? 'Se probó y no quedó' : s.tipo === 'ESTADO' ? (ESTADO[s.antes] || {}).n + ' → ' + (ESTADO[s.despues] || {}).n : '';
    return '<li class="ck-suceso ck-suceso--' + U.esc(s.tipo) + '">' + (t ? '<b>' + U.esc(t) + '</b>' : '') + (s.texto ? '<p>' + U.esc(s.texto) + '</p>' : '') + '<small>' + U.esc(s.por) + ', ' + U.esc(cuando(s.en)) + '</small></li>';
  }
  function htmlFicha(x) {
    var rel = (x.relacionada.match(/\d+/g) || []).filter(function (n) { return n !== x.numero; }).map(function (n) {
      var r = porNumero(n);
      return r ? '<button type="button" class="ck-rel js-ck-abrir" data-item="' + U.esc(r.item_id) + '">N° ' + U.esc(n) + ' ' + U.esc(r.titulo) + '</button>' : '<span class="ck-rel">N° ' + U.esc(n) + ' (no está en la lista)</span>';
    }).join('');
    return '<div class="ck-ficha">' +
      '<div class="ck-ficha__checks">' + check(x, 'hecho') + check(x, 'probado') + '<label class="ck-ficha__estado"><span>Estado</span><select class="sx2-select js-ck-estado-item">' +
        Object.keys(ESTADO).map(function (e) { return '<option value="' + e + '"' + (x.estado === e ? ' selected' : '') + '>' + ESTADO[e].n + '</option>'; }).join('') + '</select></label></div>' +
      (x.estado === 'POR_PROBAR' ? '<form class="ck-noquedo js-ck-noquedo"><label for="ck-falla">Si al probarlo no quedó bien, escribe qué falló y vuelve a «En curso».</label><div><input id="ck-falla" class="sx2-input" name="nota" maxlength="2000" autocomplete="off">' + U.boton({ texto: 'No quedó', tipo: 'submit' }) + '</div></form>' : '') +
      (x.problema ? '<h3>Problema</h3><p>' + U.esc(x.problema) + '</p>' : '') +
      (x.propuesta ? '<h3>Propuesta</h3><p>' + U.esc(x.propuesta) + '</p>' : '') +
      (x.observaciones ? '<h3>Observaciones</h3><p>' + U.esc(x.observaciones) + '</p>' : '') +
      '<dl>' + dato('Responsable', U.esc(x.responsable || 'Sin responsable')) + dato('Compromiso', x.fecha_compromiso ? U.esc(fecha(x.fecha_compromiso) + ' ' + x.fecha_compromiso.slice(0, 4)) : 'Sin fecha') +
        dato('Prioridad', U.esc(x.prioridad)) + dato('Fase', U.esc(x.fase)) + dato('Tema', U.esc(x.tema)) + dato('Tipo', U.esc(x.tipo)) + dato('Dónde', U.esc(x.ubicacion)) + dato('Origen', U.esc(x.origen)) +
        dato('Afecta a', U.esc(x.afecta)) + dato(nTickets(x) ? plural(nTickets(x), 'ticket', 'tickets') : 'Tickets', U.esc(x.tickets)) +
        dato('Hecho', x.hecho_en ? U.esc(x.hecho_por + ', ' + cuando(x.hecho_en)) : '') + dato('Probado', x.probado_en ? U.esc(x.probado_por + ', ' + cuando(x.probado_en)) : '') + dato('Relacionada con', rel) + '</dl>' +
      '<h3>Seguimiento</h3><form class="ck-nota js-ck-nota"><textarea class="sx2-input" name="texto" rows="2" maxlength="2000" placeholder="Anota un avance" aria-label="Anota un avance"></textarea>' + U.boton({ texto: 'Anotar', tipo: 'submit' }) + '</form>' +
      '<ol class="ck-sucesos">' + x.seguimiento.map(suceso).join('') + '</ol></div>';
  }
  function abrirFicha(id) {
    var x = buscarItem(id);
    if (!x) return;
    if (ficha_) ficha_.cerrar(true);
    fichaId_ = id;
    var d = U.drawer({
      titulo: (x.numero ? x.numero + '. ' : '') + x.titulo, cuerpo: htmlFicha(x),
      pie: U.boton({ texto: 'Eliminar', icono: 'basura', variante: 'fantasma', clase: 'js-ck-eliminar' }) + '<span style="flex:1"></span>' + U.boton({ texto: 'Editar', icono: 'editar', clase: 'js-ck-editar' }),
      alCerrar: function () { if (ficha_ === d) { ficha_ = null; fichaId_ = ''; } }
    });
    ficha_ = d;
    d.el.classList.add('ck-drawer');
    d.el.addEventListener('click', alClic);
    d.el.addEventListener('submit', alEnviar);
    d.el.addEventListener('change', function (ev) { if (ev.target.matches('.js-ck-estado-item')) marcar(fichaId_, ev.target.value); });
  }
  // Repinta la ficha abierta sin perder lo que se esté escribiendo.
  function pintarFicha() {
    if (!ficha_) return;
    var x = buscarItem(fichaId_);
    if (!x) { ficha_.cerrar(); return; }
    var nota = ficha_.el.querySelector('.js-ck-nota textarea'), falla = ficha_.el.querySelector('#ck-falla');
    var vNota = nota ? nota.value : '', vFalla = falla ? falla.value : '';
    var activo = document.activeElement === nota ? '.js-ck-nota textarea' : document.activeElement === falla && falla ? '#ck-falla' : '';
    ficha_.cuerpo(htmlFicha(x));
    ficha_.el.querySelector('.js-ck-nota textarea').value = vNota;
    var f2 = ficha_.el.querySelector('#ck-falla');
    if (f2) f2.value = vFalla;
    var a = activo && ficha_.el.querySelector(activo);
    if (a) a.focus();
  }

  // --- acciones -----------------------------------------------------------------------
  function marcar(id, estado, extra) {
    if (marcando_[id]) return Promise.resolve(false);
    marcando_[id] = true;
    pintar();
    return api('marcarItemChecklist', Object.assign({ item_id: id, estado: estado }, extra || {})).then(function (r) {
      delete marcando_[id];
      if (!r.ok) { aviso(r.message || 'No se pudo guardar.', 'error'); pintar(); pintarFicha(); return false; }
      var x = buscarItem(id);
      if (x) {
        datos_.conteo[x.estado]--; datos_.conteo[estado]++;
        datos_.conteo.total = datos_.items.length - datos_.conteo.DESCARTADO;
        x.estado = estado;
      }
      pintar();
      cargar(true);
      return true;
    });
  }
  function tocarCheck(b) {
    var x = buscarItem(b.getAttribute('data-item'));
    if (!x) return;
    var on = b.getAttribute('aria-checked') === 'true';
    marcar(x.item_id, b.getAttribute('data-cual') === 'hecho' ? (on ? 'EN_CURSO' : 'POR_PROBAR') : (on ? 'POR_PROBAR' : 'LISTO'));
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
        U.campo('Prioridad', '<select class="sx2-select" name="prioridad"><option value="">Sin definir</option>' + Object.keys(ORDEN_PRIORIDAD).map(function (p) { return '<option' + (x.prioridad === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>') +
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
  function alClic(ev) {
    var t = ev.target, b;
    if ((b = t.closest('.js-ck-check'))) { tocarCheck(b); return; }
    if ((b = t.closest('.js-ck-abrir'))) { abrirFicha(b.getAttribute('data-item')); return; }
    if ((b = t.closest('.js-ck-estado'))) { estado_ = b.getAttribute('data-estado') || ''; pintar(); return; }
    if ((b = t.closest('.js-ck-lista'))) { abrirLista(b.getAttribute('data-lista')); return; }
    if (t.closest('.js-ck-recargar')) { cargar(false); return; }
    if (t.closest('.js-ck-limpiar')) { estado_ = ''; resp_ = ''; q_ = ''; pintar(); return; }
    if (t.closest('.js-ck-nuevo')) { editarPunto(); return; }
    if (t.closest('.js-ck-excel')) { traerExcel(); return; }
    if (t.closest('.js-ck-lista-nueva')) { editarLista(null); return; }
    if (t.closest('.js-ck-lista-editar')) { editarLista(datos_.lista); return; }
    if (t.closest('.js-ck-editar')) { editarPunto(buscarItem(fichaId_)); return; }
    if (t.closest('.js-ck-eliminar')) {
      var x = buscarItem(fichaId_);
      U.confirmar({ titulo: 'Eliminar este punto', texto: '«' + x.titulo + '» deja de verse para todos. Si solo no se va a hacer, márcalo como «Descartada».', boton: 'Eliminar punto', peligro: true }).then(function (si) {
        if (si) api('eliminarItemChecklist', { item_id: x.item_id }).then(function (r) { if (!r.ok) { aviso(r.message, 'error'); return; } aviso('Punto eliminado.'); cargar(true); });
      });
    }
  }
  function alEnviar(ev) {
    var f = ev.target;
    if (!f.matches('.js-ck-nota, .js-ck-noquedo')) return;
    ev.preventDefault();
    var campo = f.querySelector('textarea, input'), texto = campo.value.trim();
    if (!texto) { campo.focus(); return; }
    var boton = f.querySelector('button');
    boton.disabled = true;
    if (f.matches('.js-ck-noquedo')) { marcar(fichaId_, 'EN_CURSO', { no_quedo: true, nota: texto }).then(function () { boton.disabled = false; }); return; }
    api('comentarItemChecklist', { item_id: fichaId_, texto: texto }).then(function (r) {
      boton.disabled = false;
      if (!r.ok) { aviso(r.message, 'error'); return; }
      campo.value = '';
      cargar(true);
    });
  }
  var espera_ = null;
  document.addEventListener('click', function (ev) { var c = document.getElementById('checklist-v2'); if (c && c.contains(ev.target)) alClic(ev); });
  document.addEventListener('input', function (ev) {
    if (ev.target.id !== 'ck-q') return;
    q_ = ev.target.value;
    clearTimeout(espera_);
    // Solo la lista: repintar el buscador mientras se escribe mueve el cursor.
    espera_ = setTimeout(function () { var z = document.querySelector('#checklist-v2 .js-ck-cuerpo'); if (z && datos_) z.innerHTML = cuerpoLista(); }, 150);
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'ck-resp') { resp_ = ev.target.value; pintar(); }
    if (ev.target.id === 'ck-grupo') { grupo_ = ev.target.value; cerrados_ = {}; recordar(); pintar(); }
  });
  document.addEventListener('toggle', function (ev) {
    if (ev.target.matches && ev.target.matches('.ck-grupo')) cerrados_[ev.target.getAttribute('data-grupo')] = !ev.target.open;
  }, true);

  window.SigsoChecklist = {
    cargar: function () { cargar(false); },
    refrescar: function () { if (!document.querySelector('.sx2-drawer, .sx2-dialogo') && document.activeElement.id !== 'ck-q') cargar(true); },
    interpretar: interpretar
  };
})();
