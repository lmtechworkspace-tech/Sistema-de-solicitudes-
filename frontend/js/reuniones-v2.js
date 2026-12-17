/**
 * reuniones-v2.js — módulo «Reuniones» (E3, aprobada por el dueño 17-12-2026, todas A).
 *
 * Un solo lugar para todas las reuniones (backend reuniones.js):
 *  - «Todas las reuniones»: la lista única con filtros por tipo y buscador.
 *    Cada fila dice qué tipo es, cuándo fue y cómo van sus acuerdos.
 *  - «Minutas»: la pantalla de siempre (calidad-minutas-v2.js), montada aquí.
 *  - «Reunión semanal»: la pantalla de siempre (calidad-reunion-v2.js), con la
 *    sección de este módulo prestada (SigsoCalidadV2.util.anfitrion).
 * Las reuniones de un proyecto y la Revisión por la dirección se listan aquí
 * pero se abren donde viven (su proyecto; Calidad, por el formato ISO).
 * Lo que cada uno ve lo decide el servidor con los permisos de cada fuente.
 */
(function () {
  'use strict';

  var PY = window.PYv2;
  var U = UIv2;
  var TIPOS = {
    minuta: { nombre: 'Minuta', plural: 'Minutas', icono: 'documento', tono: 'primario' },
    semanal: { nombre: 'Reunión semanal', plural: 'Semanales', icono: 'calendario', tono: 'info' },
    proyecto: { nombre: 'Proyecto', plural: 'De proyecto', icono: 'carpeta', tono: 'hito' },
    direccion: { nombre: 'Revisión por la dirección', plural: 'Por la dirección', icono: 'escudo', tono: 'ok' }
  };
  var ARQUITECTURA = [
    { id: 'todas', nombre: 'Todas las reuniones', icono: 'equipo', plano: true, items: [{ id: 'todas', nombre: 'Todas las reuniones' }] },
    { id: 'minutas', nombre: 'Minutas', icono: 'documento', plano: true, items: [{ id: 'minutas', nombre: 'Minutas' }] },
    { id: 'semanal', nombre: 'Reunión semanal', icono: 'calendario', plano: true, items: [{ id: 'semanal', nombre: 'Reunión semanal' }] }
  ];
  var minutaPendiente_ = '';
  var vista_ = 'todas', turno_ = 0, datos_ = null, filtro_ = '', q_ = '';

  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function seccion() { return document.getElementById('modulo-reuniones'); }

  function registrarArbol() {
    if (!window.SigsoNav) return;
    SigsoNav.registrar('reuniones', { nombre: 'Reuniones', submodulos: ARQUITECTURA });
    if (window.SigsoShell && SigsoShell.refrescarArbol) SigsoShell.refrescarArbol();
  }

  // Lo prestado (minutas o reunión semanal) se suelta al volver a la lista.
  function soltar() {
    var caja = document.getElementById('podcast-mn2');
    if (caja && seccion() && seccion().contains(caja)) caja.remove();
    var cal = window.SigsoCalidadV2 && SigsoCalidadV2.util;
    if (cal && cal.anfitrion) cal.anfitrion(null);
  }
  function contenedor() {
    var s = seccion();
    if (!s) return null;
    soltar();
    var c = document.getElementById('reuniones-v2');
    if (!c) { c = document.createElement('div'); c.id = 'reuniones-v2'; c.className = 'sx2'; s.appendChild(c); }
    c.hidden = false;
    return c;
  }
  function ocultarLista() { var c = document.getElementById('reuniones-v2'); if (c) c.hidden = true; }

  function irA(v, minutaId) {
    vista_ = ARQUITECTURA.some(function (a) { return a.id === v; }) ? v : 'todas';
    registrarArbol();
    if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_);
    window.scrollTo(0, 0);
    if (vista_ === 'minutas' || minutaId) return mostrarMinutas(minutaId);
    if (vista_ === 'semanal') return mostrarSemanal();
    cargarLista(!!datos_);
  }
  function mostrarMinutas(minutaId) {
    var s = seccion();
    if (!s || !window.SigsoCalidadMinutasV2) return;
    var cal = window.SigsoCalidadV2 && SigsoCalidadV2.util;
    if (cal && cal.anfitrion) cal.anfitrion(null);
    ocultarLista();
    var desdeLista = !!minutaId;
    SigsoCalidadMinutasV2.montar(s, minutaId || '', {
      migas: 'Reuniones', titulo: desdeLista ? 'Minuta' : 'Minutas',
      textoVolver: desdeLista ? 'Todas las reuniones' : 'Minutas',
      volver: desdeLista ? function () { datos_ = null; irA('todas'); } : null
    });
  }
  function mostrarSemanal() {
    var s = seccion();
    var cal = window.SigsoCalidadV2 && SigsoCalidadV2.util;
    if (!s || !cal || !cal.anfitrion || !window.SigsoCalidadReunionV2) return;
    var caja = document.getElementById('podcast-mn2');
    if (caja && s.contains(caja)) caja.remove();
    ocultarLista();
    cal.anfitrion(s);
    SigsoCalidadReunionV2.mostrar();
  }

  // --- Lista única ------------------------------------------------------------------
  function cabecera(acciones) {
    return '<header class="sx2-cabecera gde-banda sx2-entra"><div class="sx2-cabecera__txt"><nav class="gde-migas" aria-label="Ruta"><span>Gestión</span>' + U.ico('derecha', 12) + '<span>Reuniones</span></nav>' +
      '<h1>Todas las reuniones</h1><span class="sx2-tenue" style="font-size:.875rem">Minutas, reunión semanal, reuniones de proyecto y revisión por la dirección: qué se acordó y cómo va.</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-reu-recargar' }) + '</div></header>';
  }
  function cargarLista(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina reu">' + cabecera() + U.esqueleto('tabla', 6) + '</div>';
    if (silencioso && datos_) pintarLista(true);
    api('listarReunionesTodas', {}).then(function (r) {
      if (t !== turno_ || vista_ !== 'todas') return;
      if (!r || !r.ok) {
        var c2 = contenedor();
        if (c2) c2.innerHTML = '<div class="sx2-pagina reu">' + cabecera() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || 'Inténtalo de nuevo.' }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      pintarLista(!!silencioso);
    });
  }
  function fechaCorta(k) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(k || ''))) return 'Sin fecha';
    var m = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return Number(k.slice(8, 10)) + ' ' + m[Number(k.slice(5, 7)) - 1] + ' ' + k.slice(0, 4);
  }
  function avanceTxt(a) {
    if (!a || !a.total) return 'Sin acuerdos';
    if (a.hechos === null || a.hechos === undefined) return a.total + (a.total === 1 ? ' acuerdo' : ' acuerdos');
    return a.hechos + ' de ' + a.total + (a.total === 1 ? ' acuerdo cumplido' : ' acuerdos cumplidos');
  }
  function fila(x, i) {
    var t = TIPOS[x.tipo] || { nombre: x.tipo, icono: 'equipo', tono: 'neutro' };
    var a = x.avance || {};
    var conPct = a.total && a.pct !== null && a.pct !== undefined;
    var tono = a.vencidos ? 'critico' : (conPct && a.pct === 100 ? 'ok' : t.tono);
    return '<li class="reu-fila sx2-entra" style="--i:' + Math.min(i + 2, 12) + '" data-reu="' + U.esc(x.tipo + '|' + x.id) + '" tabindex="0" role="button">' +
      '<span class="reu-fila__ico sx2-tono-' + t.tono + '">' + U.ico(t.icono, 16) + '</span>' +
      '<span class="reu-fila__cuerpo"><strong class="sx2-cortar">' + U.esc(x.titulo) + '</strong>' +
        '<span class="reu-fila__meta">' + U.esc([t.nombre, x.codigo, x.detalle].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="reu-fila__fecha">' + U.esc(fechaCorta(x.fecha)) + '</span>' +
      '<span class="reu-fila__avance">' + (conPct ? U.barra(a.pct, tono) : '') +
        '<span class="sx2-tenue">' + U.esc(avanceTxt(a)) + (a.vencidos ? ' · <b class="sx2-delta--mal">' + a.vencidos + ' vencido' + (a.vencidos === 1 ? '' : 's') + '</b>' : '') + '</span></span>' +
      U.ico('derecha', 14) +
    '</li>';
  }
  function pintarLista(silencioso) {
    var c = document.getElementById('reuniones-v2');
    if (!c || !datos_) return;
    var todas = datos_.reuniones || [];
    var cuenta = {};
    todas.forEach(function (x) { cuenta[x.tipo] = (cuenta[x.tipo] || 0) + 1; });
    var q = norm(q_);
    var lista = todas.filter(function (x) {
      if (filtro_ && x.tipo !== filtro_) return false;
      return !q || norm([x.titulo, x.codigo, x.detalle].join(' ')).indexOf(q) !== -1;
    });
    var chips = '<div class="sx2-chips reu-filtros sx2-entra" style="--i:1">' +
      U.chip({ texto: 'Todas (' + todas.length + ')', activo: !filtro_, clase: 'js-reu-tipo', datos: { tipo: '' } }) +
      Object.keys(TIPOS).filter(function (k) { return cuenta[k]; }).map(function (k) {
        return U.chip({ texto: TIPOS[k].plural + ' (' + cuenta[k] + ')', icono: TIPOS[k].icono, activo: filtro_ === k, clase: 'js-reu-tipo', datos: { tipo: k } });
      }).join('') +
      '<input class="sx2-input reu-buscar js-reu-q" type="search" placeholder="Buscar por título o código" value="' + U.esc(q_) + '" aria-label="Buscar reuniones">' +
    '</div>';
    var acciones = datos_.puede_gestionar ? U.boton({ texto: 'Nueva reunión', icono: 'nueva', variante: 'primario', clase: 'js-reu-nueva' }) : '';
    var aviso = (datos_.fallas || []).length ? '<p class="sx2-tenue" style="margin:0 0 8px;font-size:.8125rem">' + U.ico('alerta', 13) + ' No se pudo revisar: ' + U.esc(datos_.fallas.join(', ')) + '.</p>' : '';
    var cuerpo = lista.length
      ? U.card({ i: 2, cuerpo: '<ul class="reu-lista">' + lista.map(fila).join('') + '</ul>' })
      : U.card({ i: 2, cuerpo: U.vacio({ icono: 'equipo', titulo: todas.length ? 'Nada con ese filtro' : 'Todavía no hay reuniones',
          texto: todas.length ? 'Quita el filtro o cambia la búsqueda.' : 'Aquí aparecen las reuniones en que participas o tienes un acuerdo.' }) });
    var foco = document.activeElement && document.activeElement.classList.contains('js-reu-q');
    c.innerHTML = '<div class="sx2-pagina reu">' + cabecera(acciones) + chips + aviso + cuerpo + '</div>';
    if (foco) { var inp = c.querySelector('.js-reu-q'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
    if (silencioso) c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; });
    else U.animar(c);
  }

  function abrir(tipo, id) {
    var x = (datos_ && datos_.reuniones || []).filter(function (r) { return r.tipo === tipo && r.id === id; })[0];
    if (!x) return;
    if (tipo === 'minuta') { irA('minutas', id); return; }
    if (tipo === 'semanal') { irA('semanal'); return; }
    if (tipo === 'direccion') { if (window.SigsoShell) SigsoShell.irAItem('calidad', 'revision'); return; }
    if (tipo === 'proyecto' && window.SigsoShell) {
      SigsoShell.irAModulo('proyectos');
      setTimeout(function () { if (window.SigsoProyectosV2 && SigsoProyectosV2.activo() && PY.abrirProyecto) { PY.subSeguimiento = 'reuniones'; PY.abrirProyecto(x.abrir.proyecto_id, { seccion: 'seguimiento' }); } }, 0);
    }
  }

  document.addEventListener('click', function (ev) {
    var raiz = document.getElementById('reuniones-v2');
    if (!raiz || raiz.hidden || !raiz.contains(ev.target)) return;
    var t = ev.target, b;
    if (t.closest('.js-reu-recargar')) { cargarLista(true); return; }
    if ((b = t.closest('.js-reu-tipo'))) { filtro_ = b.getAttribute('data-tipo') || ''; pintarLista(true); return; }
    // Nueva reunión = nueva minuta (E3-b: la minuta es la forma única de registrar).
    if (t.closest('.js-reu-nueva')) {
      irA('minutas');
      setTimeout(function () { var n = document.querySelector('#podcast-mn2 .js-mn2-nueva'); if (n) n.click(); }, 600);
      return;
    }
    if ((b = t.closest('[data-reu]'))) { var p = b.getAttribute('data-reu').split('|'); abrir(p[0], p[1]); }
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('#reuniones-v2 [data-reu]')) { ev.preventDefault(); ev.target.click(); }
  });
  var tq_ = null;
  document.addEventListener('input', function (ev) {
    if (!ev.target.classList || !ev.target.classList.contains('js-reu-q')) return;
    q_ = ev.target.value;
    clearTimeout(tq_);
    tq_ = setTimeout(function () { pintarLista(true); }, 150);
  });

  window.SigsoReuniones = {
    cargar: function () {
      var pedida = (window.SigsoShell && SigsoShell.tomarItemDeRuta) ? SigsoShell.tomarItemDeRuta() : '';
      datos_ = null;
      if (minutaPendiente_) { var id = minutaPendiente_; minutaPendiente_ = ''; irA('minutas', id); return; }
      irA(pedida || vista_);
    },
    // E3-c: desde otro módulo (Cumplimiento › Reuniones), abrir una minuta puntual.
    abrirMinuta: function (id) {
      if (!id || !window.SigsoShell) return;
      minutaPendiente_ = id;
      SigsoShell.irAModulo('reuniones');
      if (minutaPendiente_) { minutaPendiente_ = ''; irA('minutas', id); }
    },
    refrescar: function () { if (vista_ === 'todas' && !document.querySelector('.sx2-drawer')) cargarLista(true); },
    irAItem: function (id) { irA(id); },
    soltar: soltar
  };
  registrarArbol();
})();
