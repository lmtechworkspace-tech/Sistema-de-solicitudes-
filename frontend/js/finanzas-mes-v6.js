/**
 * finanzas-mes-v6.js — «El mes»: la portada de Finanzas (v6, 30-11-2026).
 *
 * Aprobado por el dueño con el prototipo «Finanzas más simple». Una sola pantalla dice qué falta para dejar listo el
 * mes, en orden, y cada paso abre donde se hace:
 *   1. Traer los datos (cartola del banco, robot del BCI, ventas del SII y si cuadran con el SII)
 *   2-5. Lo de la planilla (anotar, completar, grupos, cuadrar con el banco): los mismos pasos que la planilla calcula
 *   6. Revisar la cobranza (no bloquea el cierre)
 *   7. Revisar y cerrar
 * A la derecha, el mes en números y las fechas que vienen. Todo se calcula con lo que ya está guardado: nada se marca
 * a mano. Si a la persona le falta un apartado (por ejemplo, no ve la cobranza), ese paso simplemente no aparece.
 */
(function () {
  'use strict';
  var U = window.UIv2;
  var x_ = null;
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function plata(n) { var v = Math.round(Number(n) || 0); return (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('es-CL'); }
  function mesLargo(p) { var a = String(p || '').split('-'); return a.length === 2 ? MESES[Number(a[1]) - 1] + ' ' + a[0] : p; }
  function Mayus(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function corta(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? Number(p[2]) + ' ' + MESES[Number(p[1]) - 1].slice(0, 3) : ''; }
  function hoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
  function vecino(p, n) { var a = p.split('-').map(Number), d = new Date(Date.UTC(a[0], a[1] - 1 + n, 1)); return d.toISOString().slice(0, 7); }
  function dias(desde, hasta) { return Math.round((Date.parse(hasta + 'T12:00:00Z') - Date.parse(desde + 'T12:00:00Z')) / 864e5); }
  function ok(r) { return r && r.ok ? r.data : null; }

  function ver(x) {
    x_ = x;
    var c = x.contexto();
    var t = x.turno();
    if (!document.querySelector('.fin6-mes')) x.pagina(x.cab('elmes') + U.esqueleto('tarjetas', 3));
    else document.querySelector('.fin6-mes').classList.add('fin5-cargando');
    x.api('finanzasHoja', { periodo: c.mes || c.periodo_hoja || '', cuenta_ref: c.cuenta_ref || '' }).then(function (r) {
      if (!x.vigente(t)) return;
      var d = ok(r);
      if (!d) {
        if (r && !r.boveda_cerrada) x.pagina(x.cab('elmes') + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo armar el mes', texto: (r && r.message) || 'Inténtalo de nuevo.', accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>' }) }));
        return;
      }
      x.contexto({ mes: d.periodo, cuenta_ref: d.cuenta_ref });
      // Lo demás se pide en paralelo y cada parte que falle (o que la persona no pueda ver) solo se omite.
      Promise.all([
        x.api('finanzasCotejoSiiResumen', { periodo: d.periodo }),
        x.api('finanzasHojaCobranza', { estado: 'abiertas' }),
        x.api('finanzasRobotFalta', { tipo: 'BCI' }),
        x.api('finanzasAvisosSemana', {}),
        x.api('finanzasEstadoPlanillas', {})
      ]).then(function (rs) {
        if (!x.vigente(t)) return;
        pintar(d, ok(rs[0]), ok(rs[1]), ok(rs[2]), ok(rs[3]), ok(rs[4]));
      });
    });
  }

  // ---- Los pasos ---------------------------------------------------------------------------
  function pasos(d, sii, cob, bci) {
    var l = [];
    var hoja = (window.SigsoFinanzasHoja && SigsoFinanzasHoja.pasos) ? SigsoFinanzasHoja.pasos(d) : [];
    var porId = {}; hoja.forEach(function (p) { porId[p.id] = p; });
    var c = d.cartola;
    // 1. Traer los datos: la cartola del mes y, si hay ventas del SII del mes, que estén comprobadas.
    var ventas = sii ? sii.meses.filter(function (m) { return m.periodo === d.periodo; }) : [];
    var fuentes = [];
    fuentes.push(c ? ['ok', 'Cartola cargada' + (c.cuadra === false ? ' · no cuadra' : '')] : ['al', 'Falta la cartola del mes']);
    if (bci && !bci.sin_historial) fuentes.push(bci.al_dia ? ['ok', 'BCI al día hasta ' + corta(bci.ultimo)] : ['al', 'BCI: falta desde ' + mesLargo(bci.desde)]);
    ventas.forEach(function (v) {
      var k = v.constancia ? (v.constancia.cuadra ? 'ok' : 'mal') : 'neutro';
      fuentes.push([k, 'Ventas SII ' + v.empresa + ': ' + v.documentos + ' doc. · ' + (!v.constancia ? 'sin comprobar' : v.constancia.cuadra ? 'cuadra con el SII' : 'no cuadra')]);
    });
    if (sii && !ventas.length) fuentes.push(['neutro', 'Sin ventas del SII de este mes']);
    var siiPend = ventas.filter(function (v) { return !v.constancia || !v.constancia.cuadra; }).length;
    l.push({ id: 'traer', t: 'Traer los datos del mes', hecho: !!c && siiPend === 0,
      sub: !c ? 'Sube o trae con el robot la cartola del banco.' : siiPend ? 'Las ventas del SII de este mes están sin comprobar o no cuadran.' : 'La cartola y las ventas del mes ya están en SIGSO.',
      fuentes: fuentes,
      acciones: [['cargas', !c ? 'Traer la cartola' : 'Traer datos', !c], siiPend ? ['sii', 'Cuadrar con el SII', true] : null] });
    // 2-5. La planilla: los mismos pasos que calcula la planilla (una sola regla para las dos pantallas).
    [['falta', 'Anotar lo del banco'], ['completar', 'Completar los datos'], ['grupos', 'Decidir los grupos'], ['esperando', 'Cuadrar con el banco']].forEach(function (k) {
      var p = porId[k[0]]; if (!p) return;
      l.push({ id: k[0], t: k[1], hecho: p.hecho, n: p.n, sub: p.hecho ? p.sub : p.guia, corto: p.sub, acciones: [['planilla', p.hecho ? 'Ver la planilla' : 'Ir a la planilla', !p.hecho, k[0]]] });
    });
    // 6. La cobranza: informa, no bloquea el cierre.
    if (cob) {
      var venc = cob.facturas.filter(function (f) { return f.vencida || f.estado === 'Vencida'; }).length;
      l.push({ id: 'cobranza', t: 'Revisar la cobranza', informativo: true, hecho: !cob.totales.vencido,
        sub: cob.totales.vencido ? venc + ' factura(s) vencida(s) por ' + plata(cob.totales.vencido) + ' · por cobrar en total ' + plata(cob.totales.por_cobrar) + '.' : cob.totales.por_cobrar ? 'Nada vencido. Por cobrar: ' + plata(cob.totales.por_cobrar) + '.' : 'No hay facturas por cobrar.',
        acciones: [['cobros', 'Ver lo por cobrar', !!cob.totales.vencido]] });
    }
    // 7. Revisar y cerrar.
    var ci = porId.cierre;
    if (ci) l.push({ id: 'cierre', t: 'Revisar y cerrar el mes', hecho: ci.hecho, sub: ci.hecho ? 'El mes está cerrado: la planilla y los informes ya no cambian.' : ci.guia, corto: ci.sub, acciones: [['cierre', ci.hecho ? 'Ver el cierre' : 'Revisar y cerrar', false]] });
    var actual = l.filter(function (p) { return !p.hecho && !p.informativo; })[0];
    l.forEach(function (p) { p.estado = p.hecho ? 'hecho' : p === actual ? 'ahora' : p.informativo ? 'aviso' : 'pendiente'; });
    return { lista: l, actual: actual };
  }

  function pasoHtml(p, i) {
    var acc = (p.acciones || []).filter(Boolean).map(function (a) {
      return '<button type="button" class="sx2-boton sx2-boton--sm ' + (a[2] && p.estado === 'ahora' ? 'sx2-boton--primario' : 'sx2-boton--secundario') + ' js-fm-ir" data-v="' + a[0] + '"' + (a[3] ? ' data-paso="' + a[3] + '"' : '') + '>' + txt(a[1]) + '</button>';
    }).join('');
    var marca = p.hecho ? U.ico('check', 15) : p.informativo ? U.ico('info', 15) : String(i + 1);
    return '<li class="fin6-paso" data-estado="' + p.estado + '"' + (p.estado === 'ahora' ? ' aria-current="step"' : '') + '>' +
      '<span class="fin6-paso__n" aria-hidden="true">' + marca + '</span>' +
      '<div class="fin6-paso__txt"><div class="fin6-paso__tit"><b>' + txt(p.t) + '</b>' + (p.estado === 'ahora' ? '<span class="fin6-ahora">Ahora</span>' : '') + (!p.hecho && p.n ? '<span class="fin6-cuenta">' + p.n + '</span>' : '') + '</div>' +
        '<p>' + txt(p.sub) + '</p>' +
        (p.fuentes ? '<div class="fin6-fuentes">' + p.fuentes.map(function (f) { return '<span class="fin6-fuente fin6-fuente--' + f[0] + '">' + txt(f[1]) + '</span>'; }).join('') + '</div>' : '') +
      '</div><div class="fin6-paso__acc">' + acc + '</div></li>';
  }

  // ---- Números y fechas ----------------------------------------------------------------------
  function numerosHtml(d) {
    var entra = 0, sale = 0;
    (d.filas || []).forEach(function (f) { if (f.monto > 0) entra += f.monto; else sale += f.monto; });
    var t = d.totales || {}, e = d.estado || {};
    var hon = (t.ABONO || 0) + (t['ABONO RENTA'] || 0);
    var cifra = function (tit, v, sub, tono) { return '<div class="fin6-cifra' + (tono ? ' fin6-cifra--' + tono : '') + '"><span>' + txt(tit) + '</span><b>' + txt(v) + '</b><small>' + txt(sub) + '</small></div>'; };
    return '<section class="fin5-card fin6-numeros fin5-entra" style="--i:3"><header class="fin5-card__cab"><h2>El mes en números</h2></header><div class="fin6-cifras">' +
      cifra('Entró al banco', plata(entra), (d.filas || []).filter(function (f) { return f.monto > 0; }).length + ' movimiento(s)', 'ok') +
      cifra('Salió del banco', plata(sale), (d.filas || []).filter(function (f) { return f.monto < 0; }).length + ' movimiento(s)', 'mal') +
      // ABONO ya es neto (honorarios menos gastos), como en el Excel BANCOS: por eso puede ser negativo.
      cifra('Resultado de la empresa', plata(hon), 'ABONO + ABONO RENTA (honorarios − gastos)', hon < 0 ? 'mal' : hon > 0 ? 'ok' : '') +
      cifra('Sin anotar', plata(t.SIN_COMPLETAR || 0), ((e.falta || 0) + (e.por_completar || 0)) + ' fila(s)', t.SIN_COMPLETAR ? 'al' : '') +
      '</div>' + (d.cartola ? '<p class="fin5-nota">Saldo del banco al cierre del mes: <b>' + plata(d.cartola.saldo_final) + '</b>.</p>' : '') +
      '<button type="button" class="sx2-enlace js-fm-ir" data-v="informe">Ver el informe del mes →</button></section>';
  }
  function fechasHtml() {
    var h = hoy(), m = h.slice(0, 7), l = [];
    [m, vecino(m, 1)].forEach(function (p) {
      var ant = mesLargo(vecino(p, -1));
      l.push([p + '-03', 'Cartolas de ' + ant]); l.push([p + '-05', 'Cerrar ' + ant]);
      l.push([p + '-10', 'Previred de los clientes (13 si es electrónico)']); l.push([p + '-20', 'IVA (F29) de los clientes']);
    });
    l = l.filter(function (f) { return f[0] >= h; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }).slice(0, 4);
    return '<section class="fin5-card fin6-fechas fin5-entra" style="--i:4"><header class="fin5-card__cab"><h2>Fechas que vienen</h2></header><ul>' + l.map(function (f) {
      var n = dias(h, f[0]);
      return '<li><span class="fin6-fecha"><b>' + Number(f[0].slice(8)) + '</b>' + MESES[Number(f[0].slice(5, 7)) - 1].slice(0, 3) + '</span><span>' + txt(f[1]) + '<small>' + (n === 0 ? 'hoy' : n === 1 ? 'mañana' : 'en ' + n + ' días') + '</small></span></li>';
    }).join('') + '</ul></section>';
  }

  // Lo mismo que llega los lunes a la campana: cuántas cosas hay que mirar y dónde (de todos los meses, no solo este).
  var IR_AVISO = { vencidas: 'cobros', sin_anotar: 'planilla', cartolas: 'cargas', sii: 'sii', cierre: 'cierre', traidos: 'cargas', robot: 'cargas', no_pagaron: 'informe', fondo_negativo: 'informe', grupo_60: 'flujo', caja: 'informe', gasto_raro: 'informe' };
  function avisosHtml(av) {
    if (!av || !av.avisos || !av.avisos.length) return '';
    return '<section class="fin5-card fin6-avisos fin5-entra" style="--i:2"><header class="fin5-card__cab"><h2>Para revisar</h2><span class="fin6-cuenta">' + av.avisos.length + '</span></header><ul>' +
      av.avisos.map(function (a) { return '<li><button type="button" class="js-fm-ir" data-v="' + (IR_AVISO[a.id] || 'elmes') + '"' + (a.id === 'sin_anotar' ? ' data-paso="falta"' : '') + '>' + U.ico('alerta', 14) + '<span>' + txt(a.texto) + '</span></button></li>'; }).join('') +
      '</ul><p class="fin5-nota">Los lunes a las 8:00 esto mismo llega a la campana de quienes tienen acceso a Finanzas.</p></section>';
  }

  // ---- Pantalla --------------------------------------------------------------------------------
  // ---- ¿Quedan listas las planillas? Todas las cuentas y meses, con lo que falta en cada uno -------------------------
  function planillasHtml(ep, actual) {
    if (!ep || !ep.planillas || !ep.planillas.length) return '';
    var celda = function (n, tono) { return n ? '<span class="fin6-cuenta fin6-cuenta--' + (tono || 'al') + '">' + n + '</span>' : '<span class="fin6-cero">✓</span>'; };
    var filas = ep.planillas.map(function (p) {
      if (p.sin_datos) {
        // Mes terminado sin ninguna fila (ni del banco ni anotada): no se borró, falta traer su cartola.
        return '<tr' + (p.periodo === actual ? ' class="fin6-actual"' : '') + '><td><button type="button" class="sx2-enlace js-fm-mes" data-p="' + p.periodo + '"><b>' + txt(Mayus(mesLargo(p.periodo))) + '</b></button><small>' + txt(p.cuenta) + '</small></td>' +
          '<td><span class="fin6-fuente fin6-fuente--al">Falta</span></td><td colspan="6"><span class="fin6-falta">Sin datos: todavía no se trae la cartola de este mes ni se anotó nada</span></td></tr>';
      }
      var cart = !p.cartola ? '<span class="fin6-fuente fin6-fuente--al">Falta</span>' : p.cartola.cortes || !p.cartola.cuadra ? '<span class="fin6-fuente fin6-fuente--mal">No cuadra' + (p.cartola.cortes ? ' · ' + p.cartola.cortes + ' cortes' : '') + '</span>' : '<span class="fin6-fuente fin6-fuente--ok">Cuadra</span>';
      var estado = p.cerrado ? '<span class="fin6-pildora fin6-pildora--neutro">Cerrado</span>' : p.listo ? '<span class="fin6-pildora fin6-pildora--ok">Lista para cerrar</span>'
        : '<span class="fin6-falta" title="' + txt(p.cierre_falta.join(' · ')) + '">' + (p.cierre_falta.length ? txt(p.cierre_falta[0]) + (p.cierre_falta.length > 1 ? ' y ' + (p.cierre_falta.length - 1) + ' más' : '') : 'Faltan pasos') + '</span>';
      return '<tr' + (p.periodo === actual ? ' class="fin6-actual"' : '') + '><td><button type="button" class="sx2-enlace js-fm-mes" data-p="' + p.periodo + '"><b>' + txt(Mayus(mesLargo(p.periodo))) + '</b></button><small>' + txt(p.cuenta) + '</small></td>' +
        '<td>' + cart + '</td><td class="fin6-n">' + celda(p.falta_anotar) + '</td><td class="fin6-n">' + celda(p.esperan_cartola, 'info') + '</td><td class="fin6-n">' + celda(p.por_completar) + '</td>' +
        '<td class="fin6-n">' + celda(p.grupos_abiertos) + '</td><td class="fin6-n">' + celda(p.facturas_sugeridas, 'info') + '</td><td>' + estado + '</td></tr>';
    }).join('');
    var listas = ep.planillas.filter(function (p) { return p.listo || p.cerrado; }).length;
    return '<section class="fin5-card fin6-planillas fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>¿Quedan listas las planillas?</h2>' +
        '<span class="fin5-nota">' + listas + ' de ' + ep.planillas.length + ' lista(s) o cerrada(s)</span>' +
        (ep.facturas_seguras ? '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fm-facturas" data-cap="REGISTRAR">' + U.ico('recibo', 14) + ' Poner ' + ep.facturas_seguras + ' N° de factura seguros</button>' : '') + '</header>' +
      '<div class="fin6-planillas__env"><table class="fin6-planillas__tab"><thead><tr><th>Mes</th><th>Cartola</th><th class="fin6-n">Sin anotar</th><th class="fin6-n">Esperan cartola</th><th class="fin6-n">Por completar</th><th class="fin6-n">Grupos</th><th class="fin6-n">Factura sugerida</th><th>Para cerrar falta</th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<p class="fin5-nota">Toca un mes para verlo. «Esperan cartola» son filas anotadas que el banco aún no trae: falta subir esa cartola. «Factura sugerida» son abonos con su N° de factura propuesto: con el botón se ponen de una vez los seguros (mismo cliente y mismo monto).</p></section>';
  }

  function pintar(d, sii, cob, bci, av, ep) {
    var P = pasos(d, sii, cob, bci), l = P.lista;
    var req = l.filter(function (p) { return !p.informativo; }), listos = req.filter(function (p) { return p.hecho; }).length;
    var meses = (d.meses || []).slice(); if (meses.indexOf(d.periodo) === -1) meses.push(d.periodo); meses.sort();
    var i = meses.indexOf(d.periodo), ant = meses[i - 1] || vecino(d.periodo, -1), sig = meses[i + 1] || '';
    var estado = d.cerrado ? ['neutro', 'Cerrado'] : listos === req.length ? ['ok', 'Listo para cerrar'] : ['info', 'Abierto'];
    var frase = d.cerrado ? 'Este mes ya está cerrado. Puedes ver sus informes o reabrirlo dando el motivo.'
      : P.actual ? 'Te ' + (req.length - listos === 1 ? 'falta 1 paso' : 'faltan ' + (req.length - listos) + ' pasos') + '. Ahora toca: ' + P.actual.t.toLowerCase() + '.' : 'Todo listo.';
    var pct = Math.round(listos / req.length * 100);
    var accionActual = P.actual && (P.actual.acciones || []).filter(Boolean)[0];
    var cuenta = d.cuentas && d.cuentas.length ? d.cuentas.filter(function (k) { return k.id === d.cuenta_ref; })[0] || d.cuentas[0] : null;
    var html = '<div class="sx2-pagina__cuerpo fin4 fin5 fin6-mes">' +
      '<section class="fin6-hero fin5-entra" style="--i:0">' +
        '<div class="fin6-hero__mes"><button type="button" class="fin6-flecha js-fm-mes" data-p="' + ant + '" aria-label="Mes anterior: ' + txt(mesLargo(ant)) + '">' + U.ico('izquierda', 16) + '</button>' +
          '<div><h2>' + txt(Mayus(mesLargo(d.periodo))) + '</h2><span class="fin6-pildora fin6-pildora--' + estado[0] + '">' + estado[1] + '</span>' + (cuenta ? '<span class="fin6-cuenta-banco">' + U.ico('empresa', 13) + txt(cuenta.empresa + ' · ' + cuenta.nombre) + '</span>' : '') + '</div>' +
          '<button type="button" class="fin6-flecha js-fm-mes" data-p="' + sig + '"' + (sig ? ' aria-label="Mes siguiente: ' + txt(mesLargo(sig)) + '"' : ' disabled aria-label="No hay un mes siguiente con datos"') + '>' + U.ico('derecha', 16) + '</button></div>' +
        '<div class="fin6-hero__avance"><p>' + txt(frase) + '</p><div class="fin6-barra" role="progressbar" aria-valuemin="0" aria-valuemax="' + req.length + '" aria-valuenow="' + listos + '" aria-label="Pasos listos"><i style="width:' + pct + '%"></i></div><small>' + listos + ' de ' + req.length + ' pasos listos</small></div>' +
        (accionActual && !d.cerrado ? '<button type="button" class="sx2-boton sx2-boton--primario fin6-hero__seguir js-fm-ir" data-v="' + accionActual[0] + '"' + (accionActual[3] ? ' data-paso="' + accionActual[3] + '"' : '') + '>Seguir: ' + txt(P.actual.t) + ' ' + U.ico('derecha', 15) + '</button>' : '') +
      '</section>' +
      '<div class="fin6-mes__grid">' +
        '<section class="fin5-card fin6-pasos-card fin5-entra" style="--i:1"><header class="fin5-card__cab"><h2>Pasos del mes</h2><span class="fin5-nota">Cada paso abre donde se hace</span></header><ol class="fin6-pasos">' + l.map(pasoHtml).join('') + '</ol></section>' +
        '<div class="fin6-mes__lado">' + avisosHtml(av) + numerosHtml(d) + fechasHtml() + '</div>' +
      '</div>' + planillasHtml(ep, d.periodo) + '</div>';
    var c = document.querySelector('.fin6-mes');
    if (c) { var tmp = document.createElement('div'); tmp.innerHTML = html; c.replaceWith(tmp.firstChild); }
    else x_.pagina(x_.cab('elmes') + html);
    x_.aplicarCapacidades(x_.raiz());
    enlazar();
  }

  var enlazado_ = false;
  function enlazar() {
    if (enlazado_) return; enlazado_ = true;
    document.getElementById('modulo-finanzas').addEventListener('click', function (ev) {
      if (!document.querySelector('.fin6-mes')) return;
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-fm-mes') && b.dataset.p) { x_.contexto({ mes: b.dataset.p }); ver(x_); return; }
      if (b.classList.contains('js-fm-ir') && b.dataset.v) { x_.ir(b.dataset.v, b.dataset.paso ? { paso_hoja: b.dataset.paso } : null); return; }
      if (b.classList.contains('js-fm-facturas')) { ponerFacturas(); }
    });
  }
  // Pone en todos los meses abiertos los N° de factura seguros (mismo cliente y mismo monto). Pregunta antes.
  function ponerFacturas() {
    x_.api('finanzasFacturasSeguras', {}).then(function (r) {
      if (!r || !r.ok) { x_.aviso((r && r.message) || 'No se pudo revisar.', 'error'); return; }
      var v = r.data; if (!v.total) { x_.aviso('No hay N° de factura seguros por poner.', 'info'); return; }
      U.confirmar({ titulo: '¿Poner ' + v.total + ' N° de factura?', texto: 'En ' + v.por_mes.map(function (m) { return mesLargo(m.periodo) + ' (' + m.n + ')'; }).join(', ') + '. Son los que SIGSO encontró con el mismo cliente y el mismo monto; quedan pagadas en Cobranza. Los de «solo el mismo monto» se siguen confirmando de a uno en la planilla.', boton: 'Ponerlos' }).then(function (si) {
        if (!si) return;
        x_.api('finanzasFacturasSeguras', { aplicar: true }).then(function (r2) {
          if (!r2 || !r2.ok) { x_.aviso((r2 && r2.message) || 'No se pudo.', 'error'); return; }
          x_.aviso(r2.data.puestas + ' N° de factura puestos' + (r2.data.errores ? '; ' + r2.data.errores + ' no se pudieron (revísalos en la planilla).' : '.'), r2.data.errores ? 'info' : 'exito');
          ver(x_);
        });
      });
    });
  }

  window.SigsoFinanzasMes = { ver: ver };
})();
