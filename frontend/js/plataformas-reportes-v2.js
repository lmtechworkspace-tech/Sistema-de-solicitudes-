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
  function vistaHoy(x) {
    var faltan = dias(x.hoy, x.meta);
    var t = x.traspaso, pct = t.total ? Math.round(t.listos * 100 / t.total) : 0;
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'calendario', tono: 'primario', etiqueta: 'Capacitaciones hoy', valor: x.capacitaciones_hoy.length, unidad: x.capacitaciones_semana.length + ' más esta semana' }) +
      U.kpi({ i: 1, icono: 'comentario', tono: x.soporte_pendiente.length ? 'alerta' : 'ok', etiqueta: 'Consultas pendientes', valor: x.soporte_pendiente.length, unidad: 'por resolver' }) +
      U.kpi({ i: 2, icono: 'check', tono: pct >= 100 ? 'ok' : 'info', etiqueta: 'Traspaso', valor: pct + ' %', unidad: t.listos + ' de ' + t.total + ' clientes' }) +
      U.kpi({ i: 3, icono: faltan < 0 ? 'alerta' : 'reloj', tono: faltan < 0 ? 'critico' : faltan <= 14 ? 'alerta' : 'neutro', etiqueta: 'Meta ' + fecha(x.meta),
        valor: Math.abs(faltan), unidad: faltan < 0 ? 'días de atraso' : faltan === 1 ? 'día' : 'días' }) +
      '</div>';
    var avisos = [];
    if (x.sin_cerrar.length) avisos.push('<strong>' + x.sin_cerrar.length + (x.sin_cerrar.length === 1 ? ' capacitación ya pasó y sigue «programada».</strong> Ciérrala:' : ' capacitaciones ya pasaron y siguen «programadas».</strong> Ciérralas:') + ' marca quién asistió para que el cliente quede como capacitado.');
    if (t.sin_plataforma) avisos.push('<strong>' + t.sin_plataforma + (t.sin_plataforma === 1 ? ' cliente' : ' clientes') + ' sin plataforma anotada.</strong> Sin eso no entran al checklist ni a los reportes por plataforma.');
    if (x.fallas_abiertas) avisos.push('<strong>' + x.fallas_abiertas + (x.fallas_abiertas === 1 ? ' módulo marcado con falla' : ' módulos marcados con falla') + '</strong> en el checklist de clientes.');
    var caja = avisos.length ? '<div class="pr-avisos sx2-entra" style="--i:2">' + avisos.map(function (a) { return '<p>' + U.ico('alerta', 16) + '<span>' + a + '</span></p>'; }).join('') + '</div>' : '';
    var col1 = U.card({ titulo: 'Hoy', icono: 'calendario', i: 3, cuerpo: lista(x.capacitaciones_hoy, function (c) { return filaCap(c, false); }, 'No hay capacitaciones para hoy.') +
        (x.sin_cerrar.length ? '<h3 class="pr-sub pr-sub--alerta">Pasaron sin cerrar</h3>' + lista(x.sin_cerrar, function (c) { return filaCap(c, true); }, '') : '') +
        '<h3 class="pr-sub">Próximos 7 días</h3>' + lista(x.capacitaciones_semana, function (c) { return filaCap(c, true); }, 'Nada agendado esta semana.') +
        '<p class="pr-pie">' + ir('capacitaciones', 'Ir a capacitaciones') + '</p>' });
    var col2 = U.card({ titulo: 'Consultas pendientes', icono: 'comentario', i: 4, cuerpo: lista(x.soporte_pendiente, function (s) {
        return '<li' + (s.mia ? ' class="pr-mia"' : '') + '><span class="pr-cuando">' + fecha(s.fecha) + '</span><span class="pr-que"><b>' + U.esc(s.tema) + '</b><span class="sx2-tenue">' +
          U.esc(s.cliente) + ' · ' + U.esc(s.plataforma) + (s.ticket ? ' · ticket ' + U.esc(s.ticket) : '') + (s.mia ? ' · tuya' : '') + '</span></span></li>';
      }, 'Nada pendiente.') + '<p class="pr-pie">' + ir('soporte', 'Ir a soporte') + '</p>' }) +
      (x.tareas.length || x.evalua ? U.card({ titulo: x.evalua ? 'Tareas por revisar' : 'Mis tareas de práctica', icono: 'medalla', i: 5, cuerpo: lista(x.tareas, function (t2) {
        return '<li><span class="pr-cuando">' + (t2.fecha_limite ? fecha(t2.fecha_limite) : 'sin plazo') + '</span><span class="pr-que"><b>' + U.esc(t2.titulo) + '</b><span class="sx2-tenue">' +
          (t2.mia ? 'Pendiente' : U.esc(t2.practicante) + ' la entregó') + '</span></span></li>';
      }, x.evalua ? 'Nada entregado por revisar.' : 'No tienes tareas pendientes.') + '<p class="pr-pie">' + ir('practicantes', 'Ir a practicantes') + '</p>' }) : '');
    var sesiones = (x.sesiones || []).length ? U.card({ titulo: 'Sesiones internas del equipo', icono: 'medalla', i: 5, sub: 'próximos 7 días', cuerpo: lista(x.sesiones, function (s) {
        return '<li' + (s.mia ? ' class="pr-mia"' : '') + '><span class="pr-cuando">' + fecha(s.fecha) + ' ' + U.esc(s.hora || '') + '</span><span class="pr-que"><b>' + U.esc(s.tema) + '</b><span class="sx2-tenue">' +
          (s.mia ? 'Tu sesión' : 'Para ' + U.esc(s.persona)) + (s.instructor ? ' · la da ' + U.esc(s.instructor) : '') + '</span></span></li>';
      }, '') + '<p class="pr-pie">' + ir('equipoform', 'Ir a formación del equipo') + '</p>' }) : '';
    var traspaso = U.card({ titulo: 'Traspaso de clientes', icono: 'empresa', i: 6, cuerpo:
      '<div class="pr-traspaso">' + barraPct(pct, pct >= 100 ? 'ok' : 'primario') + '<span><b>' + t.listos + '</b> de ' + t.total + ' capacitados u operando · ' + t.sin_empezar + ' sin empezar</span></div>' +
      '<p class="pr-pie">' + ir('plataformas', 'Ver clientes') + '</p>' });
    return kpis + caja + '<div class="pr-columnas"><div>' + col1 + '</div><div>' + col2 + sesiones + traspaso + '</div></div>';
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
        texto: !mods.length ? 'La encargada arma la lista con «Módulos».' : 'Anota la plataforma de cada cliente en Clientes y plataformas.' }) });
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
    return false;
  }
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
