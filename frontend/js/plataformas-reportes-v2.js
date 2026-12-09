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

  // --- Hoy (plantilla 3.0, 2026-12-09) -------------------------------------------------------
  // Lo mejor de las intranets RLD y GDE con los colores de SIGSO: la cabecera dice lo importante en
  // una frase; cada total trae sus partes (y las partes suman el total); el traspaso es una barra a
  // la meta y una fila por etapa; después lo que toca ahora, por plazo, y la semana.
  var NOMBRE_ET = { PENDIENTE: 'Por traspasar', CARGADO: 'Cargado', CAPACITADO: 'Capacitado', OPERANDO: 'Opera solo' };
  var COLOR_ET = { PENDIENTE: '#CFDDE0', CARGADO: '#9DB8BE', CAPACITADO: '#3E8A9A', OPERANDO: '#0B6478' };
  function diaLargo(iso) {
    var x = new Date(iso + 'T12:00:00');
    return isNaN(x) ? '' : x.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function unirY(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; }
  // Una tarjeta-cifra: total grande, barra con las partes y la leyenda con cada parte.
  function cifra(o) {
    var total = o.partes.reduce(function (s, p) { return s + p.n; }, 0);
    var barra = total ? '<span class="p4-barra" aria-hidden="true">' + o.partes.filter(function (p) { return p.n; }).map(function (p) {
      return '<span style="width:' + (100 * p.n / total).toFixed(1) + '%;background:' + p.color + '"></span>';
    }).join('') + '</span>' : '<span class="p4-barra" aria-hidden="true"></span>';
    var tag = o.vista ? 'button type="button"' : 'div';
    return '<' + tag + ' class="p4-cifra sx2-entra' + (o.vista ? ' js-bb-ir' : '') + '"' + (o.vista ? ' data-vista="' + o.vista + '"' : '') + '>' +
      '<span class="p4-cifra__t"><span class="p4-cifra__ico p4-tono--' + o.tono + '">' + U.ico(o.icono, 18) + '</span>' + U.esc(o.titulo) + '</span>' +
      '<span class="p4-cifra__n">' + total + (o.de ? '<small> ' + U.esc(o.de) + '</small>' : '') + '</span>' + barra +
      '<span class="p4-ley">' + o.partes.map(function (p) {
        return '<span' + (p.alerta && p.n ? ' class="p4-ley--er"' : '') + '><i style="background:' + p.color + '"></i>' + U.esc(p.txt) + '<b>' + p.n + '</b></span>';
      }).join('') + '</span>' + (o.nota ? '<span class="p4-cifra__nota">' + o.nota + '</span>' : '') +
      '</' + (o.vista ? 'button' : 'div') + '>';
  }
  function pill(tono, txt) { return '<span class="p4-pill p4-pill--' + tono + '">' + U.esc(txt) + '</span>'; }
  function vistaHoy(x) {
    var t = x.traspaso, ped = x.pedidos, hab = x.habilitaciones || { total: 0 };
    var faltanDias = dias(x.hoy, x.meta);
    var porEstado = {}; (x.por_estado || []).forEach(function (e) { porEstado[e.estado] = e.n; });

    // 1. Las cifras.
    var tarjetas = [];
    if (ped) tarjetas.push(cifra({ titulo: 'Pedidos abiertos', icono: 'bandeja', tono: ped.atrasados ? 'er' : 'pr', vista: 'bandejaped', partes: [
      { txt: 'Atrasados', n: ped.atrasados, color: '#C2362B', alerta: true }, { txt: 'Vencen hoy', n: ped.hoy, color: '#E0952F' },
      { txt: 'En plazo', n: ped.en_plazo, color: '#0B6478' }, { txt: 'Plazo detenido', n: ped.detenidos, color: '#B8C2CC' }],
      nota: ped.sin_asignar ? plural(ped.sin_asignar, 'sin asignar', 'sin asignar') : '' }));
    else tarjetas.push(cifra({ titulo: 'Consultas por responder', icono: 'comentario', tono: 'pr', vista: 'soporte', partes: [
      { txt: 'Tuyas', n: x.soporte_pendiente.filter(function (s) { return s.mia; }).length, color: '#0B6478' },
      { txt: 'Del equipo', n: x.soporte_pendiente.filter(function (s) { return !s.mia; }).length, color: '#9DB8BE' }] }));
    tarjetas.push(cifra({ titulo: 'Clientes del traspaso', icono: 'empresa', tono: 'pr', vista: 'plataformas', partes: ['PENDIENTE', 'CARGADO', 'CAPACITADO', 'OPERANDO'].map(function (e) {
      return { txt: NOMBRE_ET[e], n: porEstado[e] || 0, color: COLOR_ET[e] };
    }) }));
    tarjetas.push(cifra({ titulo: 'Capacitaciones', icono: 'equipo', tono: x.sin_cerrar.length ? 'er' : 'ok', vista: 'capacitaciones', partes: [
      { txt: 'Pasaron sin cerrar', n: x.sin_cerrar.length, color: '#C2362B', alerta: true }, { txt: 'Hoy', n: x.capacitaciones_hoy.length, color: '#0B6478' },
      { txt: 'Próximos 7 días', n: x.capacitaciones_semana.length, color: '#9DB8BE' }] }));
    tarjetas.push(hab.total ? cifra({ titulo: 'Habilitaciones del equipo', icono: 'medalla', tono: 'mo', vista: 'matrizform', partes: [
      { txt: 'Habilitadas', n: hab.habilitadas, color: '#0B6478' }, { txt: 'En formación', n: hab.formacion, color: '#9DB8BE' },
      { txt: 'Sin nivel', n: hab.sin_nivel, color: '#D5DCE1' }], nota: 'Persona × plataforma asignada' }) :
      '<button type="button" class="p4-cifra p4-cifra--vacia sx2-entra js-bb-ir" data-vista="matrizform"><span class="p4-cifra__t"><span class="p4-cifra__ico p4-tono--mo">' + U.ico('medalla', 18) + '</span>Habilitaciones del equipo</span>' +
      '<span class="p4-cifra__nota">Todavía no hay plataformas asignadas a las personas del equipo. Asígnalas en Equipo › Por plataforma.</span></button>');

    // 2. El traspaso: barra a la meta y una fila por etapa.
    var pct = t.total ? Math.round(100 * t.listos / t.total) : 0;
    var faltan = t.total - t.listos;
    var maxEt = Math.max.apply(null, ['PENDIENTE', 'CARGADO', 'CAPACITADO', 'OPERANDO'].map(function (e) { return porEstado[e] || 0; }).concat([1]));
    var filasEt = ['PENDIENTE', 'CARGADO', 'CAPACITADO', 'OPERANDO'].map(function (e) {
      var n = porEstado[e] || 0, cuenta = e === 'CAPACITADO' || e === 'OPERANDO';
      return '<button type="button" class="p4-et' + (cuenta ? ' p4-et--cuenta' : '') + ' js-bb-ir" data-vista="plataformas"><span>' + NOMBRE_ET[e] + '</span>' +
        '<span class="p4-et__barra"><span style="width:' + (100 * n / maxEt).toFixed(1) + '%;background:' + (cuenta ? '#0B6478' : '#9DB8BE') + '"></span></span><b>' + n + '</b></button>';
    }).join('');
    var lecturaMeta = !t.total ? 'Todavía no hay clientes en el traspaso.' :
      !faltan ? 'Todos los clientes están capacitados u operando.' :
      'Faltan ' + plural(faltan, 'cliente', 'clientes') + (faltanDias >= 0 ? ' y quedan ' + plural(faltanDias, 'día', 'días') + ' para la meta del ' + diaMes(x.meta) + '.' : '. La meta del ' + diaMes(x.meta) + ' ya pasó.');
    var traspaso = '<section class="p4-card p4-tras sx2-entra" aria-labelledby="p4-t-tras">' +
      '<div class="p4-card__cab"><div><h2 id="p4-t-tras">Traspaso a plataforma</h2><p class="p4-sub">Meta: todos capacitados u operando al ' + diaMes(x.meta) + '</p></div>' + ir('plataformas', 'Ver clientes') + '</div>' +
      (t.total ? '<div class="p4-meta"><span class="p4-meta__n">' + t.listos + '</span><span class="p4-meta__de">de ' + t.total + ' · <b>' + pct + ' %</b></span>' +
        pill(faltan && faltanDias < 0 ? 'er' : faltan ? 'am' : 'ok', faltan ? (faltanDias < 0 ? 'Meta vencida' : 'Faltan ' + faltan) : 'Meta cumplida') + '</div>' +
        '<span class="p4-meta__barra" role="img" aria-label="' + t.listos + ' de ' + t.total + ' clientes listos"><span style="width:' + pct + '%"></span></span>' +
        '<p class="p4-sub">' + lecturaMeta + (x.sin_cerrar.length ? ' Cerrar ' + (x.sin_cerrar.length === 1 ? 'la capacitación que pasó' : 'las capacitaciones que pasaron') + ' es lo que más acerca la meta.' : '') + '</p>' +
        '<div class="p4-ets"><div class="p4-ets__cab"><span>Etapa</span><span>Clientes</span></div>' + filasEt +
        '<div class="p4-ets__total"><b>Total</b><span>Capacitado + Opera solo = ' + t.listos + ', lo que cuenta para la meta</span><b>' + t.total + '</b></div></div>'
        : '<p class="p4-nada">Todavía no hay clientes en el traspaso. ' + ir('cruce', 'Cargar las listas') + '</p>') +
      '</section>';

    // 3. Carga del equipo (si hay pedidos asignados).
    var carga = '';
    if (ped && ped.por_persona.length) {
      var maxP = Math.max.apply(null, ped.por_persona.map(function (p) { return p.abiertos; }).concat([1]));
      var suma = ped.por_persona.map(function (p) { return p.abiertos; });
      carga = '<section class="p4-card sx2-entra" aria-labelledby="p4-t-carga"><div class="p4-card__cab"><div><h2 id="p4-t-carga">Carga del equipo</h2><p class="p4-sub">Pedidos abiertos por persona</p></div></div>' +
        '<ul class="p4-carga">' + ped.por_persona.slice(0, 6).map(function (p) {
          return '<li>' + U.avatar({ nombre: p.nombre, email: p.email }, 'sm') + '<span class="p4-carga__q"><span class="p4-carga__fila"><b>' + U.esc(p.nombre) + (p.mia ? ' <small>(tú)</small>' : '') + '</b>' +
            '<span><b>' + p.abiertos + '</b>' + (p.atrasados ? ' · <em>' + plural(p.atrasados, 'atrasado', 'atrasados') + '</em>' : '') + '</span></span>' +
            '<span class="p4-et__barra"><span style="width:' + (100 * p.abiertos / maxP).toFixed(1) + '%"></span></span></span></li>';
        }).join('') + '</ul>' +
        '<p class="p4-sub p4-carga__suma">' + (suma.length > 1 ? suma.join(' + ') + (ped.sin_asignar ? ' + ' + ped.sin_asignar + ' sin asignar' : '') + ' = ' + ped.total + ' abiertos.' : ped.total + ' abiertos.') + '</p></section>';
    }

    // 4. Lo que toca ahora: lo más urgente primero, mezclando pedidos, capacitaciones, soporte y tareas.
    var boton = function (txt, vista, extra) { return '<button type="button" class="p4-btn js-bb-ir' + (extra && extra.clase ? ' ' + extra.clase : '') + '" data-vista="' + vista + '"' + (extra && extra.datos ? extra.datos : '') + '>' + U.esc(txt) + '</button>'; };
    var fila = function (p, titulo, sub, accion) { return '<li>' + p + '<span class="p4-toca__q"><b>' + titulo + '</b><span>' + sub + '</span></span>' + accion + '</li>'; };
    var toca = [];
    x.sin_cerrar.forEach(function (c) { toca.push([0, fila(pill('er', 'Pasó sin cerrar'), 'Cerrar «' + U.esc(c.tema) + '»', U.esc(c.cliente) + ' · ' + U.esc(plat(c.plataforma)) + '. Sin asistentes, el cliente no cuenta como capacitado.', boton('Marcar asistentes', 'capacitaciones'))]); });
    (ped ? ped.urgentes : []).forEach(function (p) {
      if (p.grupo === 'en_plazo' || p.grupo === 'detenidos') return;
      toca.push([p.grupo === 'atrasados' ? 1 : 2, fila(pill(p.grupo === 'atrasados' ? 'er' : 'am', p.plazo.texto), U.esc(p.numero + ' · ' + p.titulo),
        U.esc([p.cliente, plat(p.plataforma), p.responsable ? (p.mio ? 'tú' : p.responsable) : 'sin asignar'].filter(Boolean).join(' · ')),
        boton('Trabajar', 'bandejaped', { clase: 'js-pr-ped', datos: ' data-ped="' + U.esc(p.pedido_id) + '"' }))]);
    });
    if (ped && ped.por_revisar) toca.push([2, fila(pill('am', 'Por revisar'), plural(ped.por_revisar, 'respuesta espera visto bueno', 'respuestas esperan visto bueno'), 'Lo que resolvió alguien aún no habilitado en esa plataforma.', boton('Revisar', 'bandejaped'))]);
    x.capacitaciones_hoy.forEach(function (c) { toca.push([3, fila(pill('pr', 'Hoy ' + (c.hora || '')), U.esc(c.tema), U.esc(c.cliente) + ' · ' + U.esc(plat(c.plataforma)) + (c.mia ? ' · la das tú' : ''), boton('Abrir', 'capacitaciones'))]); });
    x.soporte_pendiente.slice(0, 4).forEach(function (s) { toca.push([4, fila(pill('gr', 'Desde ' + fecha(s.fecha)), 'Responder: ' + U.esc(s.tema), U.esc(s.cliente) + ' · ' + U.esc(plat(s.plataforma)) + (s.ticket ? ' · ticket ' + U.esc(s.ticket) : '') + (s.mia ? ' · es tuya' : ''), boton('Responder', 'soporte'))]); });
    x.tareas.slice(0, 3).forEach(function (k) { toca.push([5, fila(pill('gr', k.fecha_limite ? 'Para ' + fecha(k.fecha_limite) : 'Sin plazo'), U.esc(k.titulo), k.mia ? 'Tu tarea de práctica.' : U.esc(k.practicante) + ' la entregó.', boton(x.evalua ? 'Revisar' : 'Abrir', 'practicantes'))]); });
    toca.sort(function (a, b) { return a[0] - b[0]; });
    var tocaHtml = '<section class="p4-card sx2-entra" aria-labelledby="p4-t-toca"><div class="p4-card__cab"><div><h2 id="p4-t-toca">Lo que toca ahora</h2><p class="p4-sub">Por plazo: lo atrasado primero</p></div>' +
      (ped ? ir('bandejaped', 'Ver todos los pedidos') : '') + '</div>' +
      (toca.length ? '<ul class="p4-toca">' + toca.slice(0, 8).map(function (z) { return z[1]; }).join('') + '</ul>' +
        (toca.length > 8 ? '<p class="p4-sub">Y ' + plural(toca.length - 8, 'cosa más', 'cosas más') + ' en sus pantallas.</p>' : '')
        : '<p class="p4-nada">Nada urgente por ahora. Buen momento para avanzar con los clientes por traspasar.</p>') + '</section>';

    // 5. La semana.
    var semana = x.capacitaciones_hoy.concat(x.capacitaciones_semana).map(function (c) { return { f: c.fecha, h: c.hora, t: c.tema, s: c.cliente + ' · ' + plat(c.plataforma), eq: false }; })
      .concat((x.sesiones || []).map(function (s3) { return { f: s3.fecha, h: s3.hora, t: s3.tema, s: s3.mia ? 'Tu sesión interna' : 'Sesión interna de ' + s3.persona, eq: true }; }))
      .sort(function (a, b) { return (a.f + (a.h || '')).localeCompare(b.f + (b.h || '')); });
    var semHtml = '<section class="p4-card sx2-entra" aria-labelledby="p4-t-sem"><div class="p4-card__cab"><div><h2 id="p4-t-sem">Esta semana</h2><p class="p4-sub">Capacitaciones y sesiones del equipo, próximos 7 días</p></div></div>' +
      (semana.length ? '<ol class="p4-sem">' + semana.slice(0, 7).map(function (e) {
        var dd = new Date(e.f + 'T12:00:00');
        return '<li' + (e.f === x.hoy ? ' class="p4-sem--hoy"' : '') + '><span class="p4-sem__dia"><b>' + dd.getDate() + '</b>' + dd.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '') + '</span>' +
          '<span class="p4-toca__q"><b>' + (e.h ? U.esc(e.h) + ' · ' : '') + U.esc(e.t) + '</b><span>' + U.esc(e.s) + '</span></span></li>';
      }).join('') + '</ol>' : '<p class="p4-nada">Nada agendado esta semana.</p>') +
      '<p class="p4-pie">' + ir('capacitaciones', 'Ver todas las capacitaciones') + '</p></section>';

    // 6. Pie: lo que no es de todos los días.
    var pie = '<p class="p4-otros sx2-entra">' +
      (x.fallas_abiertas ? '<button type="button" class="p4-otro p4-otro--er js-bb-ir" data-vista="checklist">' + U.ico('alerta', 14) + plural(x.fallas_abiertas, 'falla abierta en módulos de clientes', 'fallas abiertas en módulos de clientes') + '</button>' : '') +
      (t.sin_plataforma ? '<button type="button" class="p4-otro js-bb-ir" data-vista="plataformas">' + plural(t.sin_plataforma, 'cliente sin plataforma anotada', 'clientes sin plataforma anotada') + '</button>' : '') +
      '<span>Cada número abre su pantalla y se cuenta con la misma regla que esa pantalla.</span></p>';

    return '<div class="p4-cifras">' + tarjetas.join('') + '</div>' +
      '<div class="p4-fila">' + traspaso + (carga || '') + '</div>' +
      '<div class="p4-fila">' + tocaHtml + semHtml + '</div>' + pie;
  }
  // La frase de la cabecera: lo que más importa hoy, con números.
  function tituloHoy(x) {
    if (!x || x.error || !x.traspaso) return null;
    var partes = [];
    if (x.pedidos && x.pedidos.atrasados) partes.push(plural(x.pedidos.atrasados, 'pedido atrasado', 'pedidos atrasados'));
    if (x.sin_cerrar.length) partes.push(plural(x.sin_cerrar.length, 'capacitación sin cerrar', 'capacitaciones sin cerrar'));
    if (x.capacitaciones_hoy.length) partes.push(plural(x.capacitaciones_hoy.length, 'capacitación hoy', 'capacitaciones hoy'));
    if (!partes.length && x.pedidos && x.pedidos.hoy) partes.push(plural(x.pedidos.hoy, 'pedido vence hoy', 'pedidos vencen hoy'));
    var t = x.traspaso;
    return {
      titulo: partes.length ? 'Hoy: ' + unirY(partes) : 'Hoy no hay nada atrasado',
      sub: diaLargo(x.hoy).replace(/^./, function (c) { return c.toUpperCase(); }) + '. ' +
        (t.total ? 'El traspaso va en ' + t.listos + ' de ' + t.total + ' clientes a la meta del ' + diaMes(x.meta) + '. ' : '') + (partes.length ? 'Lo urgente está abajo, ordenado por plazo.' : 'Nada urgente por ahora.')
    };
  }
  function diaMes(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? Number(p[2]) + ' de ' + MESES[Number(p[1]) - 1] : ''; }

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
    // Un pedido urgente de Hoy: la Bandeja lo abre apenas tenga sus datos; la navegación la hace
    // biblioteca-v2.js con el mismo clic (js-bb-ir), por eso se devuelve false.
    var pd = t.closest('.js-pr-ped');
    if (pd && window.SigsoPlatPedidos && SigsoPlatPedidos.enfocar) SigsoPlatPedidos.enfocar(pd.getAttribute('data-ped'));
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
    click: click, cambio: cambio, entrada: entrada,
    // Plantilla 3.0: la cabecera de Hoy es una frase con lo importante (biblioteca-v2.js la pinta).
    titulo: function (vista, x) { return vista === 'hoyplat' ? tituloHoy(x) : null; }
  };
})();
