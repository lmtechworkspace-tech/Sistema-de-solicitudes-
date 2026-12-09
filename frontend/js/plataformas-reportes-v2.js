/**
 * plataformas-reportes-v2.js — Módulo Plataformas, etapa 4 (2026-12-09): Hoy, Checklist y Reporte.
 *
 *   hoyplat      lo que toca hoy y en la semana: capacitaciones (y las que pasaron sin cerrar),
 *                consultas pendientes, tareas de práctica y cuánto falta para la meta del traspaso.
 *   checklist    por plataforma: clientes × módulos, cada celda «probado / falla / no lo usa».
 *                Arriba de cada módulo, el % de uso. La encargada edita la lista de módulos.
 *   reporteplat  el mes: por encargado, por plataforma, avance semanal del traspaso, % de uso
 *                por módulo y los clientes que más consultan. Sale de lo anotado en el día a día.
 * Backend: backend/logica/plataformasReportes.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = null; // { api, aviso, recargar, pintar, datos(vista), guardar(vista, data) }
  var platChk_ = '', buscaChk_ = '', soloFallas_ = false;
  var TONO_CHK = { SIN_PROBAR: 'neutro', PROBADO: 'ok', FALLA: 'critico', NO_USA: 'info' };
  var CORTO = { SIN_PROBAR: '—', PROBADO: 'Probado', FALLA: 'Falla', NO_USA: 'No usa' };
  var NOMBRE_PLAT = { GDE: 'GDE', GI: 'Gestión Integral', HPD: 'HomePymes Digital', TASKY: 'Tasky', AZEMI: 'AZEMI', OTRA: 'Otra' };
  function plat(id) { return NOMBRE_PLAT[id] || id; }
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function d(v) { return ctx_ && ctx_.datos ? ctx_.datos(v) : null; }
  function fecha(iso) {
    if (!iso) return '—';
    var x = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    return isNaN(x) ? '—' : x.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function nombreMes(m) { var p = String(m || '').split('-'); return p.length === 2 ? MESES[Number(p[1]) - 1] + ' ' + p[0] : m; }
  function texto(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function dias(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function barraPct(pct, tono) {
    pct = Math.max(0, Math.min(100, Number(pct) || 0));
    return '<span class="pr-barra pr-barra--' + (tono || 'primario') + '"><span style="width:' + pct + '%"></span></span>';
  }
  function ir(vista, txt) { return '<button type="button" class="sx2-enlace js-bb-ir" data-vista="' + vista + '">' + U.esc(txt) + U.ico('derecha', 14) + '</button>'; }

  // --- Hoy -----------------------------------------------------------------------------------
  function lista(items, fila, vacioTxt) {
    return items.length ? '<ul class="pr-lista">' + items.map(fila).join('') + '</ul>' : '<p class="sx2-tenue pr-nada">' + U.esc(vacioTxt) + '</p>';
  }
  function filaCap(c, conDia) {
    return '<li' + (c.mia ? ' class="pr-mia"' : '') + '><span class="pr-cuando">' + (conDia ? fecha(c.fecha) + ' ' : '') + U.esc(c.hora || (conDia ? '' : 'sin hora')) + '</span>' +
      '<span class="pr-que"><b>' + U.esc(c.tema) + '</b><span class="sx2-tenue">' + U.esc(c.cliente) + ' · ' + U.esc(c.plataforma) + (c.mia ? ' · la das tú' : '') + '</span></span></li>';
  }
  // --- Hoy (Mesa de control v3, 2026-12-09) ---------------------------------------------------
  // Se lee de una mirada: una frase con lo de hoy (cada número es una puerta), el gráfico del
  // traspaso con una línea por cliente, lo del día y la semana, y una línea por cada otra pestaña.
  var RANGO_ET = { PENDIENTE: 0, CARGADO: 1, CAPACITADO: 2, OPERANDO: 3 };
  var NOMBRE_ET = { PENDIENTE: 'Por traspasar', CARGADO: 'Cargado', CAPACITADO: 'Capacitado', OPERANDO: 'Opera solo' };
  function diaMes(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? Number(p[2]) + ' ' + MESES[Number(p[1]) - 1].slice(0, 3) : ''; }
  function masDias(iso, n) { return new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function puerta(vista, txt, tono) { return '<button type="button" class="pr3-puerta' + (tono ? ' pr3-puerta--' + tono : '') + ' js-bb-ir" data-vista="' + vista + '">' + txt + '</button>'; }
  function marca(t, x, y) {
    if (t === 'CARGADO') return '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#fff" stroke="#2F8DA3" stroke-width="2"/>';
    if (t === 'CAPACITADO') return '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#fff" stroke="#0B6478" stroke-width="2"/><path d="M' + x + ' ' + (y - 5) + 'a5 5 0 0 1 0 10z" fill="#0B6478"/>';
    if (t === 'OPERANDO') return '<circle cx="' + x + '" cy="' + y + '" r="7.5" fill="#fff" stroke="#0B6478" stroke-width="1.4"/><circle cx="' + x + '" cy="' + y + '" r="4.6" fill="#0B6478"/>';
    if (t === 'PROG') return '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#fff" stroke="#2F8DA3" stroke-width="1.6" stroke-dasharray="2.6 2"/>';
    return '<path d="M' + x + ' ' + (y - 6) + 'l6 10.5h-12z" fill="#B42318"/><path d="M' + x + ' ' + (y - 2) + 'v3.2" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>';
  }
  function graficoTraspaso(x) {
    var L = x.lineas || [];
    if (!L.length) return '<p class="sx2-tenue pr-nada">Todavía no hay clientes en el traspaso. ' + ir('cruce', 'Cargar las listas') + '</p>';
    var filas = L.slice().sort(function (a, b) { return (RANGO_ET[b.estado] - RANGO_ET[a.estado]) || a.nombre.localeCompare(b.nombre, 'es'); });
    var fechas = [];
    filas.forEach(function (c) { ['CARGADO', 'CAPACITADO', 'OPERANDO'].forEach(function (e) { if (c.hitos[e]) fechas.push(c.hitos[e]); }); if (c.sin_cerrar) fechas.push(c.sin_cerrar); });
    var desde = fechas.concat([masDias(x.hoy, -28)]).sort()[0];
    if (desde < masDias(x.hoy, -90)) desde = masDias(x.hoy, -90);
    var hasta = masDias(x.tope || x.meta, 3);
    var VW = 760, X0 = 186, X1 = VW - 108, TOP = 38, FH = 34, VH = TOP + filas.length * FH + 26;
    var total = dias(desde, hasta) || 1;
    var px = function (iso) { var dd = Math.max(0, Math.min(total, dias(desde, iso))); return Math.round((X0 + dd * (X1 - X0) / total) * 10) / 10; };
    var corta = function (s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    var s = '<svg class="pr3-graf" viewBox="0 0 ' + VW + ' ' + VH + '" role="img" aria-label="Traspaso por cliente: ' +
      U.esc(filas.map(function (c) { return c.nombre + ', ' + (c.sin_cerrar ? 'capacitación sin cerrar' : NOMBRE_ET[c.estado]); }).join('; ')) + '">' +
      '<defs><pattern id="pr3-rayas" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#F3F5F8"/><path d="M0 0v6" stroke="#DCE1E8" stroke-width="2"/></pattern></defs>';
    // Tope: lo que va de la meta al último día posible, rayado.
    s += '<rect x="' + px(x.meta) + '" y="' + (TOP - 10) + '" width="' + Math.max(0, px(x.tope || x.meta) - px(x.meta)) + '" height="' + (filas.length * FH + 10) + '" fill="url(#pr3-rayas)"/>';
    // Semanas (lunes) con su fecha arriba.
    var lun = desde; while (new Date(lun + 'T12:00:00Z').getUTCDay() !== 1) lun = masDias(lun, 1);
    for (; lun <= hasta; lun = masDias(lun, 7)) {
      s += '<line x1="' + px(lun) + '" x2="' + px(lun) + '" y1="' + (TOP - 10) + '" y2="' + (TOP + filas.length * FH) + '" stroke="#E6EAEF"/>' +
        '<text x="' + px(lun) + '" y="' + (TOP - 16) + '" class="pr3-eje" text-anchor="middle">' + diaMes(lun) + '</text>';
    }
    filas.forEach(function (c, i) {
      var y = TOP + i * FH + FH / 2, h = c.hitos || {}, ini = h.CARGADO || h.CAPACITADO || h.OPERANDO;
      var fin = c.estado === 'OPERANDO' && h.OPERANDO ? h.OPERANDO : x.hoy;
      s += '<g class="pr3-fila js-pr-cli js-bb-ir" data-vista="plataformas" data-pc="' + U.esc(c.cliente_id) + '" tabindex="0" role="link" aria-label="Abrir la ficha de ' + U.esc(c.nombre) + '">' +
        '<rect x="0" y="' + (y - FH / 2) + '" width="' + VW + '" height="' + FH + '" fill="transparent"/>' +
        '<text x="0" y="' + (y + 4) + '" class="pr3-nom">' + U.esc(corta(c.nombre, 26)) + '</text>' +
        '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + y + '" y2="' + y + '" stroke="#E6EAEF" stroke-width="1"/>';
      if (ini) s += '<line x1="' + px(ini) + '" x2="' + px(fin) + '" y1="' + y + '" y2="' + y + '" stroke="#0B6478" stroke-width="2.4" stroke-linecap="round"/>';
      if (c.programada) s += '<line x1="' + px(x.hoy) + '" x2="' + px(c.programada) + '" y1="' + y + '" y2="' + y + '" stroke="#2F8DA3" stroke-width="1.6" stroke-dasharray="3 3"/>' + marca('PROG', px(c.programada), y);
      ['CARGADO', 'CAPACITADO', 'OPERANDO'].forEach(function (e) { if (h[e]) s += marca(e, px(h[e]), y); });
      if (c.sin_cerrar) s += marca('FALLA', px(c.sin_cerrar), y);
      s += '<text x="' + VW + '" y="' + (y + 4) + '" text-anchor="end" class="pr3-et' + (c.sin_cerrar ? ' pr3-et--er' : c.estado === 'PENDIENTE' ? ' pr3-et--mu' : '') + '">' + (c.sin_cerrar ? 'Sin cerrar' : NOMBRE_ET[c.estado]) + '</text></g>';
    });
    var yb = TOP + filas.length * FH;
    s += '<line x1="' + px(x.meta) + '" x2="' + px(x.meta) + '" y1="' + (TOP - 10) + '" y2="' + yb + '" stroke="#0B6478" stroke-width="1.4" stroke-dasharray="4 3"/>' +
      '<text x="' + px(x.meta) + '" y="' + (yb + 18) + '" text-anchor="middle" class="pr3-meta">Meta ' + diaMes(x.meta) + '</text>' +
      '<line x1="' + px(x.hoy) + '" x2="' + px(x.hoy) + '" y1="' + (TOP - 10) + '" y2="' + yb + '" stroke="#16202F" stroke-width="1.6"/>' +
      '<rect x="' + (px(x.hoy) - 18) + '" y="' + (yb + 5) + '" width="36" height="18" rx="5" fill="#16202F"/><text x="' + px(x.hoy) + '" y="' + (yb + 18) + '" text-anchor="middle" class="pr3-hoy">Hoy</text>';
    return s + '</svg>';
  }
  function leyenda() {
    var g = function (t, txt) { return '<span><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">' + marca(t, 9, 9.5) + '</svg>' + txt + '</span>'; };
    return '<p class="pr3-ley">' + g('CARGADO', 'Cargado') + g('CAPACITADO', 'Capacitado') + g('OPERANDO', 'Opera solo') + g('PROG', 'Capacitación programada') + g('FALLA', 'Pasó sin cerrar') + '</p>';
  }
  function vistaHoy(x) {
    var faltan = dias(x.hoy, x.meta);
    var t = x.traspaso;
    var frase = [];
    if (x.sin_cerrar.length) frase.push(puerta('capacitaciones', x.sin_cerrar.length + (x.sin_cerrar.length === 1 ? ' capacitación sin cerrar' : ' capacitaciones sin cerrar'), 'er'));
    if (x.capacitaciones_hoy.length) frase.push(puerta('capacitaciones', x.capacitaciones_hoy.length === 1 ? '1 capacitación a las ' + (x.capacitaciones_hoy[0].hora || 'hora por fijar') : x.capacitaciones_hoy.length + ' capacitaciones'));
    if (x.soporte_pendiente.length) frase.push(puerta('soporte', x.soporte_pendiente.length + (x.soporte_pendiente.length === 1 ? ' consulta por responder' : ' consultas por responder')));
    var unir = function (l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; };
    var estado = '<p class="pr3-estado sx2-entra">' + (frase.length ? 'Hoy: ' + unir(frase) + '. ' : 'Hoy no hay nada pendiente. ') +
      (faltan < 0 ? '<b class="pr3-rojo">La meta del traspaso venció hace ' + Math.abs(faltan) + ' días.</b>' : 'Meta del traspaso en ' + faltan + (faltan === 1 ? ' día.' : ' días.')) + '</p>';

    var porCapacitar = t.total - t.listos;
    var lectura = (porCapacitar ? 'Faltan <b>' + porCapacitar + '</b> ' + (porCapacitar === 1 ? 'cliente' : 'clientes') + ' por capacitar' + (faltan >= 0 ? ' y quedan ' + faltan + ' días para la meta.' : '.') : 'Todos los clientes están capacitados u operando.') +
      (x.sin_cerrar.length ? ' Cerrar ' + (x.sin_cerrar.length === 1 ? 'la capacitación pendiente' : 'las capacitaciones pendientes') + ' es lo que más acerca la meta.' : '');
    var traspaso = '<section class="pr3-panel sx2-entra" aria-labelledby="pr3-t-tras">' +
      '<div class="pr3-panel__lado"><h2 id="pr3-t-tras">Traspaso a plataforma</h2>' +
        '<p class="pr3-cifra"><button type="button" class="pr3-cifra__n js-bb-ir" data-vista="plataformas">' + t.listos + '</button><span>de ' + t.total + ' clientes capacitados u operando</span></p>' +
        '<p class="pr3-lectura">' + lectura + '</p>' + leyenda() + '</div>' +
      '<div class="pr3-panel__graf">' + graficoTraspaso(x) + '</div></section>';

    var item = function (cuando, titulo, sub, accion, cls) {
      return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span class="pr3-cuando">' + cuando + '</span><span class="pr3-que"><b>' + titulo + '</b><span>' + sub + '</span></span>' + (accion || '') + '</li>';
    };
    var boton = function (txt, vista, primario) { return U.boton({ texto: txt, sm: true, variante: primario ? 'primario' : 'secundario', clase: 'js-bb-ir', datos: { vista: vista } }); };
    var frena = x.sin_cerrar.map(function (c) {
      return item(fecha(c.fecha), 'Cerrar «' + U.esc(c.tema) + '»', U.esc(c.cliente) + ', ' + U.esc(plat(c.plataforma)) + '. Sin marcar asistentes, el cliente no cuenta como capacitado.', boton('Marcar asistentes', 'capacitaciones', true), 'pr3-er');
    }).join('');
    var delDia = x.capacitaciones_hoy.map(function (c) {
      return item(U.esc(c.hora || 'Hoy'), U.esc(c.tema), U.esc(c.cliente) + ', ' + U.esc(plat(c.plataforma)) + (c.mia ? '. La das tú.' : '.'), boton('Abrir', 'capacitaciones'));
    }).concat(x.soporte_pendiente.slice(0, 4).map(function (s2) {
      return item(fecha(s2.fecha), 'Responder: ' + U.esc(s2.tema), U.esc(s2.cliente) + ', ' + U.esc(plat(s2.plataforma)) + (s2.ticket ? ', ticket ' + U.esc(s2.ticket) : '') + (s2.mia ? '. Es tuya.' : '.'), boton('Responder', 'soporte'));
    })).concat(x.tareas.slice(0, 3).map(function (t2) {
      return item(t2.fecha_limite ? fecha(t2.fecha_limite) : 'Sin plazo', U.esc(t2.titulo), t2.mia ? 'Tu tarea de práctica.' : U.esc(t2.practicante) + ' la entregó.', boton(x.evalua ? 'Revisar' : 'Abrir', 'practicantes'));
    })).join('');
    var hoyCol = '<section class="pr3-col sx2-entra" aria-labelledby="pr3-t-hoy"><h2 id="pr3-t-hoy">Para hoy</h2><p class="pr3-sub">' + fecha(x.hoy) + '</p>' +
      (frena ? '<h3 class="pr3-h3 pr3-h3--er">' + U.ico('alerta', 14) + 'Frena la meta</h3><ul class="pr3-lista">' + frena + '</ul>' : '') +
      (delDia ? '<h3 class="pr3-h3">Del día</h3><ul class="pr3-lista">' + delDia + '</ul>' : (frena ? '' : '<p class="pr3-nada">Nada para hoy. Buen momento para avanzar con los clientes por traspasar.</p>')) + '</section>';

    var semana = x.capacitaciones_semana.map(function (c) { return { f: c.fecha, h: c.hora, t: c.tema, s: c.cliente, eq: false }; })
      .concat((x.sesiones || []).map(function (s3) { return { f: s3.fecha, h: s3.hora, t: s3.tema, s: s3.mia ? 'Tu sesión interna' : 'Sesión interna de ' + s3.persona, eq: true }; }))
      .sort(function (a, b) { return (a.f + (a.h || '')).localeCompare(b.f + (b.h || '')); });
    var porDia = {}; semana.forEach(function (e) { (porDia[e.f] = porDia[e.f] || []).push(e); });
    var semCol = '<section class="pr3-col sx2-entra" aria-labelledby="pr3-t-sem"><h2 id="pr3-t-sem">Esta semana</h2><p class="pr3-sub">Capacitaciones con clientes y sesiones del equipo, próximos 7 días</p>' +
      (semana.length ? '<ol class="pr3-sem">' + Object.keys(porDia).sort().map(function (f) {
        return '<li><span class="pr3-sem__dia">' + fecha(f) + '</span><ul>' + porDia[f].map(function (e) {
          return '<li class="' + (e.eq ? 'pr3-sem__eq' : '') + '"><span>' + U.esc(e.h || '') + '</span><b>' + U.esc(e.t) + '</b><small>' + U.esc(e.s) + '</small></li>';
        }).join('') + '</ul></li>';
      }).join('') + '</ol>' : '<p class="pr3-nada">Nada agendado esta semana.</p>') +
      '<p class="pr3-pie">' + ir('capacitaciones', 'Ver todas las capacitaciones') + '</p></section>';

    var otra = function (titulo, vista, cifra, unidad, nota, tono) {
      return '<button type="button" class="pr3-otra js-bb-ir" data-vista="' + vista + '"><span class="pr3-otra__t">' + titulo + U.ico('derecha', 14) + '</span>' +
        '<span class="pr3-otra__c' + (tono ? ' pr3-otra__c--' + tono : '') + '">' + cifra + ' <small>' + unidad + '</small></span><span class="pr3-otra__n">' + nota + '</span></button>';
    };
    var otras = '<div class="pr3-otras sx2-entra">' +
      otra('Soporte', 'soporte', x.soporte_pendiente.length, x.soporte_pendiente.length === 1 ? 'consulta por responder' : 'consultas por responder', x.soporte_pendiente.some(function (s4) { return s4.mia; }) ? 'Hay consultas tuyas.' : 'Todas las consultas del equipo.') +
      otra('Equipo', 'equipoform', (x.sesiones || []).length, (x.sesiones || []).length === 1 ? 'sesión esta semana' : 'sesiones esta semana', 'Formación del equipo y practicantes.') +
      otra('Módulos de clientes', 'checklist', x.fallas_abiertas, x.fallas_abiertas === 1 ? 'falla abierta' : 'fallas abiertas', t.sin_plataforma ? t.sin_plataforma + (t.sin_plataforma === 1 ? ' cliente sin plataforma anotada.' : ' clientes sin plataforma anotada.') : 'Todos los clientes con su plataforma.', x.fallas_abiertas ? 'er' : '') +
      '</div>';
    return estado + traspaso + '<div class="pr3-cols">' + hoyCol + semCol + '</div>' + otras;
  }

  // --- Checklist -----------------------------------------------------------------------------
  function vistaChecklist(x) {
    var plats = (x.plataformas || []).filter(function (p) { return x.modulos.some(function (m) { return m.plataforma === p.id; }); });
    if (!platChk_ || !plats.some(function (p) { return p.id === platChk_; })) platChk_ = plats.length ? plats[0].id : '';
    var mods = x.modulos.filter(function (m) { return m.plataforma === platChk_; });
    var uso = {}; (x.uso || []).forEach(function (u) { uso[u.modulo_id] = u; });
    var marca = {}; (x.marcas || []).forEach(function (m) { marca[m.cliente_id + '|' + m.modulo_id] = m; });
    var q = texto(buscaChk_);
    var clientes = (x.clientes || []).filter(function (c) { return (c.plataformas || []).indexOf(platChk_) !== -1; });
    var visibles = clientes.filter(function (c) {
      if (q && texto(c.nombre).indexOf(q) === -1) return false;
      if (soloFallas_ && !mods.some(function (m) { var k = marca[c.cliente_id + '|' + m.modulo_id]; return k && k.estado === 'FALLA'; })) return false;
      return true;
    });
    var nPlat = function (id) { return (x.clientes || []).filter(function (c) { return (c.plataformas || []).indexOf(id) !== -1; }).length; };
    var chips = '<div class="pc-filtros sx2-entra" style="--i:1">' + plats.map(function (p) {
      return U.chip({ texto: p.nombre, n: nPlat(p.id), activo: p.id === platChk_, clase: 'js-pr-plat', datos: { v: p.id } });
    }).join('') + '</div>';
    var probados = 0, cuentan = 0, fallas = 0;
    mods.forEach(function (m) { var u = uso[m.modulo_id] || {}; probados += u.probados || 0; cuentan += u.cuentan || 0; fallas += u.fallas || 0; });
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'empresa', tono: 'primario', etiqueta: 'Clientes con ' + platChk_, valor: clientes.length }) +
      U.kpi({ i: 1, icono: 'ajustes', tono: 'neutro', etiqueta: 'Módulos', valor: mods.length }) +
      U.kpi({ i: 2, icono: 'check', tono: 'ok', etiqueta: 'Uso promedio', valor: (cuentan ? Math.round(probados * 100 / cuentan) : 0) + ' %', unidad: probados + ' de ' + cuentan + ' marcas' }) +
      U.kpi({ i: 3, icono: 'alerta', tono: fallas ? 'critico' : 'ok', etiqueta: 'Fallas', valor: fallas, unidad: 'para desarrollo', filtro: 'fallas', activo: soloFallas_ }) +
      '</div>';
    if (!clientes.length || !mods.length) {
      return chips + kpis + U.card({ cuerpo: U.vacio({ icono: 'ajustes', titulo: !mods.length ? 'Esta plataforma no tiene módulos' : 'Ningún cliente tiene ' + platChk_,
        texto: !mods.length ? 'La encargada arma la lista con «Módulos».' : 'Anota la plataforma de cada cliente en la pestaña Clientes.' }) });
    }
    var barra = '<div class="pc-barra sx2-entra" style="--i:2"><input type="search" class="sx2-input js-pr-busca" id="pr-busca" placeholder="Buscar cliente…" value="' + U.esc(buscaChk_) + '" />' +
      '<span class="sx2-tenue pr-ayuda">Elige el estado en cada casilla. «Falla» pide contar qué pasa.</span></div>';
    var edita = x.acceso.edita;
    var cab = '<tr><th class="pr-chk-cli">Cliente</th>' + mods.map(function (m) {
      var u = uso[m.modulo_id] || { pct: 0, probados: 0, cuentan: 0 };
      return '<th class="pr-chk-mod" title="' + U.esc(m.nombre) + ': ' + u.probados + ' de ' + u.cuentan + ' clientes lo probaron"><span>' + U.esc(m.nombre) + '</span>' + barraPct(u.pct, u.pct >= 80 ? 'ok' : u.pct >= 40 ? 'primario' : 'alerta') + '<small>' + u.pct + ' %</small></th>';
    }).join('') + '</tr>';
    var filas = visibles.map(function (c) {
      return '<tr><td class="pr-chk-cli">' + U.esc(c.nombre) + '</td>' + mods.map(function (m) {
        var k = marca[c.cliente_id + '|' + m.modulo_id] || { estado: 'SIN_PROBAR', nota: '' };
        var tit = k.nota ? ' title="' + U.esc(k.nota) + '"' : '';
        if (!edita) return '<td' + tit + '><span class="pr-celda pr-celda--' + k.estado.toLowerCase() + '">' + CORTO[k.estado] + '</span></td>';
        return '<td' + tit + '><select class="pr-celda pr-celda--' + k.estado.toLowerCase() + ' js-pr-celda" data-cli="' + U.esc(c.cliente_id) + '" data-mod="' + U.esc(m.modulo_id) + '" data-nota="' + U.esc(k.nota) + '" aria-label="' + U.esc(c.nombre + ' · ' + m.nombre) + '">' +
          x.estados.map(function (e) { return '<option value="' + e.id + '"' + (e.id === k.estado ? ' selected' : '') + '>' + CORTO[e.id] + '</option>'; }).join('') + '</select></td>';
      }).join('') + '</tr>';
    }).join('');
    return chips + kpis + barra + '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:3"><div class="bb-tabla-caja pr-chk-caja"><table class="bb-tabla pr-chk"><thead>' + cab + '</thead><tbody>' +
      (filas || '<tr><td colspan="' + (mods.length + 1) + '" class="sx2-tenue" style="text-align:center;padding:24px">Nada con esos filtros.</td></tr>') +
      '</tbody></table></div><p class="pc-pie sx2-tenue">' + visibles.length + ' de ' + clientes.length + ' clientes · El % de cada módulo no cuenta a quien «no lo usa».</p></section>';
  }
  function marcar(sel) {
    var estado = sel.value, nota;
    if (estado === 'FALLA') {
      nota = window.prompt('¿Qué falla en este módulo? (lo verá desarrollo)', sel.getAttribute('data-nota') || '');
      if (nota === null || !nota.trim()) { ctx_.pintar(); return; }
    }
    sel.disabled = true;
    var datos = { cliente_id: sel.getAttribute('data-cli'), modulo_id: sel.getAttribute('data-mod'), estado: estado };
    if (nota !== undefined) datos.nota = nota.trim(); else if (estado !== 'FALLA') datos.nota = '';
    ctx_.api('guardarChecklistPlataformas', datos).then(function (r) {
      if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo guardar.', 'error'); ctx_.pintar(); return; }
      // Se actualiza lo local para no esperar la recarga.
      var x = d('checklist');
      var m = x.marcas.filter(function (k) { return k.cliente_id === datos.cliente_id && k.modulo_id === datos.modulo_id; })[0];
      if (m) { m.estado = estado; if (datos.nota !== undefined) m.nota = datos.nota; } else x.marcas.push({ cliente_id: datos.cliente_id, modulo_id: datos.modulo_id, estado: estado, nota: datos.nota || '' });
      recalcularUso(x);
      ctx_.pintar();
    });
  }
  function recalcularUso(x) {
    var marca = {}; x.marcas.forEach(function (m) { marca[m.cliente_id + '|' + m.modulo_id] = m.estado; });
    x.uso = x.modulos.map(function (m) {
      var suyos = x.clientes.filter(function (c) { return (c.plataformas || []).indexOf(m.plataforma) !== -1; });
      var est = suyos.map(function (c) { return marca[c.cliente_id + '|' + m.modulo_id] || 'SIN_PROBAR'; });
      var cuentan = est.filter(function (e) { return e !== 'NO_USA'; }).length, probados = est.filter(function (e) { return e === 'PROBADO'; }).length;
      return { modulo_id: m.modulo_id, plataforma: m.plataforma, nombre: m.nombre, clientes: suyos.length, cuentan: cuentan, probados: probados,
        fallas: est.filter(function (e) { return e === 'FALLA'; }).length, no_usa: est.filter(function (e) { return e === 'NO_USA'; }).length, pct: cuentan ? Math.round(probados * 100 / cuentan) : 0 };
    });
  }
  function modulosForm() {
    var x = d('checklist');
    var plat = platChk_ || (x.plataformas[0] || {}).id;
    var lista = function (p) { return x.modulos.filter(function (m) { return m.plataforma === p; }).map(function (m) { return m.nombre; }).join('\n'); };
    U.formulario({
      titulo: 'Módulos de cada plataforma',
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Uno por línea, en el orden en que se enseñan. Lo que saques deja de aparecer en el checklist (lo ya marcado se guarda).</span>',
      campos: U.campo('Plataforma', '<select class="sx2-input" name="plataforma">' + x.plataformas.map(function (p) { return '<option value="' + p.id + '"' + (p.id === plat ? ' selected' : '') + '>' + U.esc(p.nombre) + '</option>'; }).join('') + '</select>') +
        U.campo('Módulos', '<textarea class="sx2-input" name="modulos" rows="12">' + U.esc(lista(plat)) + '</textarea>'),
      boton: 'Guardar módulos', aviso: 'Módulos guardados.',
      alMontar: function (form) {
        form.querySelector('[name=plataforma]').addEventListener('change', function (ev) { form.querySelector('[name=modulos]').value = lista(ev.target.value); });
      },
      enviar: function (datos) {
        platChk_ = datos.plataforma;
        return ctx_.api('guardarModulosPlataformas', { plataforma: datos.plataforma, modulos: String(datos.modulos || '').split('\n') });
      },
      listo: function () { ctx_.recargar(); }
    });
  }

  // --- Reporte del mes -----------------------------------------------------------------------
  function vistaReporte(x) {
    var t = x.total || {};
    var selector = '<div class="pc-barra sx2-entra" style="--i:0"><label class="pr-mes">Mes <select class="sx2-input js-pr-mes">' + (x.meses || [x.mes]).map(function (m) {
      return '<option value="' + m + '"' + (m === x.mes ? ' selected' : '') + '>' + U.esc(nombreMes(m)) + '</option>'; }).join('') + '</select></label>' +
      '<span class="sx2-tenue pr-ayuda">Sale de lo anotado en Capacitaciones, Soporte, el checklist y los envíos de material. Nadie llena un informe.</span></div>';
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 1, icono: 'calendario', tono: 'primario', etiqueta: 'Capacitaciones', valor: t.capacitaciones || 0, unidad: (t.personas_capacitadas || 0) + ' personas' }) +
      U.kpi({ i: 2, icono: 'comentario', tono: 'info', etiqueta: 'Consultas atendidas', valor: t.consultas || 0, unidad: (t.consultas_pendientes || 0) + ((t.consultas_pendientes || 0) === 1 ? ' sigue pendiente' : ' siguen pendientes') }) +
      U.kpi({ i: 3, icono: 'check', tono: 'ok', etiqueta: 'Clientes traspasados', valor: t.traspasados || 0, unidad: 'en el mes' }) +
      U.kpi({ i: 4, icono: 'libro', tono: 'neutro', etiqueta: 'Material enviado', valor: t.material_enviado || 0, unidad: 'videos y guías' }) +
      '</div>';
    var enc = (x.encargados || []).map(function (p) {
      return '<tr><td><b>' + U.esc(p.nombre) + '</b>' + (p.rol ? '<span class="pc-rut">' + U.esc(p.rol === 'ENCARGADA' ? 'Encargada' : p.rol === 'PRACTICANTE' ? 'Practicante' : 'Apoyo') + '</span>' : '') + '</td>' +
        '<td>' + p.capacitaciones + '</td><td>' + p.personas_capacitadas + '</td><td>' + p.clientes_capacitados + '</td><td>' + p.consultas + (p.consultas_pendientes ? ' <span class="sx2-tenue">(' + p.consultas_pendientes + ' pend.)</span>' : '') + '</td>' +
        '<td>' + p.material_enviado + '</td><td>' + p.traspasados + '</td><td>' + p.checklist + '</td></tr>';
    }).join('');
    var tablaEnc = '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:5"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">' + U.ico('equipo', 18) + 'Por encargado</h2></div>' +
      '<div class="bb-tabla-caja"><table class="bb-tabla pr-num"><thead><tr><th>Persona</th><th>Capacitaciones</th><th>Personas</th><th>Clientes</th><th>Consultas</th><th>Material</th><th>Traspasados</th><th>Checklist</th></tr></thead><tbody>' +
      (enc || '<tr><td colspan="8" class="sx2-tenue" style="text-align:center;padding:20px">Nada anotado en ' + U.esc(nombreMes(x.mes)) + '.</td></tr>') + '</tbody></table></div></section>';
    var sem = (x.avance && x.avance.semanas) || [];
    var maxN = Math.max.apply(null, [1].concat(sem.map(function (s) { return s.nuevos; })));
    var avance = U.card({ titulo: 'Avance semanal del traspaso', icono: 'tendencia', i: 6, sub: (x.avance ? x.avance.total : 0) + ' clientes', cuerpo:
      '<div class="pr-semanas">' + sem.map(function (s) {
        return '<div class="pr-semana" title="Semana del ' + fecha(s.semana) + ': ' + s.nuevos + ' nuevos · ' + s.acumulado + ' en total (' + s.pct + ' %)">' +
          '<span class="pr-semana__n">' + (s.nuevos || '') + '</span><span class="pr-semana__col"><span style="height:' + Math.round(s.nuevos * 100 / maxN) + '%"></span></span>' +
          '<span class="pr-semana__pct">' + s.pct + '%</span><span class="pr-semana__f">' + U.esc(s.semana.slice(8, 10) + '/' + s.semana.slice(5, 7)) + '</span></div>';
      }).join('') + '</div><p class="sx2-tenue pr-nota">Barra: clientes que pasaron a capacitado u operando esa semana. Abajo: % acumulado del total.</p>' });
    var porPlat = U.card({ titulo: 'Por plataforma', icono: 'empresa', i: 7, cuerpo: (x.por_plataforma || []).length ?
      '<table class="bb-tabla pr-num pr-mini"><thead><tr><th>Plataforma</th><th>Clientes</th><th>Capacitaciones</th><th>Consultas</th></tr></thead><tbody>' + x.por_plataforma.map(function (p) {
        return '<tr><td>' + U.esc(p.nombre) + '</td><td>' + p.clientes + '</td><td>' + p.capacitaciones + '</td><td>' + p.consultas + '</td></tr>'; }).join('') + '</tbody></table>'
      : '<p class="sx2-tenue pr-nada">Sin datos.</p>' });
    var masC = U.card({ titulo: 'Clientes que más consultan', icono: 'comentario', i: 8, sub: 'dónde reforzar la capacitación', cuerpo: (x.mas_consultas || []).length ?
      '<ul class="pr-lista">' + x.mas_consultas.map(function (c) { return '<li><span class="pr-cuando">' + c.consultas + '</span><span class="pr-que"><b>' + U.esc(c.cliente) + '</b></span></li>'; }).join('') + '</ul>'
      : '<p class="sx2-tenue pr-nada">Ninguna consulta en el mes.</p>' });
    var porPlatUso = {};
    (x.uso_modulos || []).forEach(function (u) { (porPlatUso[u.plataforma] = porPlatUso[u.plataforma] || []).push(u); });
    var uso = U.card({ titulo: '% de uso por módulo', icono: 'check', i: 9, sub: 'del checklist, a hoy', cuerpo: Object.keys(porPlatUso).length ? Object.keys(porPlatUso).map(function (p) {
      return '<h3 class="pr-sub">' + U.esc(plat(p)) + '</h3><ul class="pr-uso">' + porPlatUso[p].map(function (u) {
        return '<li><span>' + U.esc(u.nombre) + (u.fallas ? ' <span class="pr-falla">' + u.fallas + ' falla' + (u.fallas === 1 ? '' : 's') + '</span>' : '') + '</span>' + barraPct(u.pct, u.pct >= 80 ? 'ok' : u.pct >= 40 ? 'primario' : 'alerta') +
          '<b>' + u.pct + ' %</b><span class="sx2-tenue">' + u.probados + '/' + u.cuentan + '</span></li>';
      }).join('') + '</ul>';
    }).join('') + '<p class="pr-pie">' + ir('checklist', 'Ir al checklist') + '</p>' : '<p class="sx2-tenue pr-nada">Todavía no hay clientes con plataforma y módulos.</p>' });
    var pcs = x.por_cliente || [];
    var porCli = '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:10"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">' + U.ico('empresa', 18) + 'Uso por cliente</h2>' +
      '<span class="sx2-card__sub">módulos probados a hoy · consultas y material de ' + U.esc(nombreMes(x.mes)) + '</span></div>' +
      (pcs.length ? '<div class="bb-tabla-caja"><table class="bb-tabla pr-num"><thead><tr><th>Cliente</th><th>Plataformas</th><th>Encargado</th><th>Uso de módulos</th><th>Fallas</th><th>Capacitaciones</th><th>Consultas</th><th>Material</th></tr></thead><tbody>' +
        pcs.map(function (c) {
          return '<tr><td><b>' + U.esc(c.nombre) + '</b></td><td style="text-align:left">' + U.esc((c.plataformas || []).map(plat).join(', ') || '—') + '</td><td style="text-align:left">' + U.esc(c.encargado || '—') + '</td>' +
            '<td><span class="pr-uso-cli">' + (c.modulos ? barraPct(c.pct, c.pct >= 80 ? 'ok' : c.pct >= 40 ? 'primario' : 'alerta') + '<b>' + c.pct + ' %</b>' : '<span class="sx2-tenue">sin módulos</span>') + '</span></td>' +
            '<td>' + (c.fallas ? '<span class="pr-falla">' + c.fallas + '</span>' : '0') + '</td><td>' + c.capacitaciones + '</td><td>' + c.consultas_mes + '</td><td>' + c.envios_mes + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="sx2-tenue" style="margin:0 18px 18px">Todavía no hay clientes cargados.</p>') + '</section>';
    return selector + kpis + tablaEnc + '<div class="pr-columnas"><div>' + avance + uso + '</div><div>' + porPlat + masC + '</div></div>' + porCli;
  }

  // --- Eventos -------------------------------------------------------------------------------
  function click(ev) {
    var t = ev.target;
    var p = t.closest('.js-pr-plat'); if (p) { platChk_ = p.getAttribute('data-v'); ctx_.pintar(); return true; }
    if (t.closest('.pr-vista--checklist') && t.closest('.sx2-kpi--clic[data-filtro="fallas"]')) { soloFallas_ = !soloFallas_; ctx_.pintar(); return true; }
    if (t.closest('.js-pr-modulos')) { modulosForm(); return true; }
    // Una línea del gráfico del traspaso: deja lista la ficha de ese cliente; la navegación a
    // Clientes la hace biblioteca-v2.js con el mismo clic (js-bb-ir), por eso se devuelve false.
    var cli = t.closest('.js-pr-cli');
    if (cli && window.SigsoPlatClientes && SigsoPlatClientes.enfocar) SigsoPlatClientes.enfocar(cli.getAttribute('data-pc'));
    return false;
  }
  // Las líneas del gráfico se abren también con Enter o la barra espaciadora.
  document.addEventListener('keydown', function (ev) {
    var g = ev.target && ev.target.closest && ev.target.closest('.js-pr-cli');
    if (!g || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  function cambio(ev) {
    var t = ev.target;
    if (t.matches('.js-pr-celda')) { marcar(t); return true; }
    if (t.matches('.js-pr-mes')) {
      var mes = t.value; t.disabled = true;
      ctx_.api('getReportePlataformas', { mes: mes }).then(function (r) {
        if (r && r.ok) ctx_.guardar('reporteplat', r.data); else ctx_.aviso((r && r.message) || 'No se pudo cargar.', 'error');
        ctx_.pintar();
      });
      return true;
    }
    return false;
  }
  var espera_ = null;
  function entrada(ev) {
    var t = ev.target;
    if (!t.matches('.js-pr-busca')) return false;
    buscaChk_ = t.value;
    clearTimeout(espera_);
    espera_ = setTimeout(function () {
      ctx_.pintar();
      var j = document.getElementById('pr-busca');
      if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); }
    }, 220);
    return true;
  }

  window.SigsoPlatReportes = {
    conectar: function (ctx) { ctx_ = ctx; },
    acciones: function (vista, x) {
      if (vista === 'checklist' && x && !x.error && x.acceso && x.acceso.evalua) return U.boton({ texto: 'Módulos', icono: 'ajustes', variante: 'fantasma', clase: 'js-pr-modulos' });
      return '';
    },
    html: function (vista, x) {
      if (!x) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
      if (x.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
      var cuerpo = vista === 'checklist' ? vistaChecklist(x) : vista === 'reporteplat' ? vistaReporte(x) : vistaHoy(x);
      return '<div class="pc-vista pr-vista--' + vista + '">' + cuerpo + '</div>';
    },
    click: click, cambio: cambio, entrada: entrada
  };
})();
