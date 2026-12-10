/**
 * finanzas-hoja-vista.js — La planilla del banco de Finanzas, pieza «vista»: abrir y pintar la planilla: barra del mes, resumen, banco, camino del mes, revisión y recorrido.
 *
 * H13 (09-12-2026): la planilla era un solo archivo de 2.269 líneas; se separó en 5 piezas que se cargan
 * en orden (base → vista → tabla → reportes → v4). Comparten un espacio común, H: lo que una pieza usa de
 * otra se escribe H.nombre, y cada pieza publica al final lo suyo que usan las demás. Lo que cambia mientras
 * se usa (la pantalla abierta, el catálogo, lo que se rescata, la cola de guardado y los menús) vive solo en H.
 */
(function () {
  'use strict';

  var H = window.SigsoFinanzasHojaPiezas || (window.SigsoFinanzasHojaPiezas = {});
  var U = UIv2;

  function ver(x) {
    H.x_ = x; H.enlazar();
    var c = x.contexto();
    H.est_.periodo = c.periodo_hoja || H.est_.periodo || '';
    H.est_.cuenta = c.cuenta_ref || H.est_.cuenta || '';
    H.est_.extras = c.meses_extra || H.est_.extras || [];
    H.est_.editando = null; H.cerrarAc();
    var t = x.turno();
    // Ya en la planilla (cambio de mes o de cuenta): se atenúa lo que hay y se reemplaza al llegar, sin pantalla en blanco.
    var montada = cuerpoPlanilla();
    if (montada) montada.classList.add('fin5-cargando'); else x.pagina(x.cab('planilla') + U.esqueleto('tabla', 14));
    Promise.all([x.catalogo(), x.api('finanzasHoja', { periodo: H.est_.periodo, cuenta_ref: H.est_.cuenta })]).then(function (rs) {
      if (!x.vigente(t)) return;
      H.cat_ = rs[0];
      var r = rs[1];
      if (!r || !r.ok) { if (r && !r.boveda_cerrada) x.pagina(x.cab('planilla') + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir la planilla', texto: (r && r.message) || '', accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>' }) })); return; }
      tomar(r.data);
      pintar(true);
      H.seleccionar(lineas().length - 1, editable() ? 0 : 1, true);
      if (H.est_.aplicarRescate) { H.est_.aplicarRescate = false; if (H.rescate_ && H.rescate_.periodo === H.est_.periodo && H.rescate_.cuenta === H.est_.cuenta) H.recuperar(); return; }
      // v6: «El mes» pide un paso (anotar, completar, grupos, cuadrar): se abre ahí directo, sin el recorrido.
      var paso = x.contexto().paso_hoja;
      if (paso) { x.contexto({ paso_hoja: '' }); setTimeout(function () { if (cuerpoPlanilla()) irPaso(paso); }, 80); return; }
      if (r.data.filas && r.data.filas.length) setTimeout(function () { if (cuerpoPlanilla()) tour(false); }, 1100);
    });
  }
  function cuerpoPlanilla() { var r = H.x_ && H.x_.raiz(); return r ? r.querySelector('.fin5[data-vista="planilla"]') : null; }
  function tomar(d) { (d.filas || []).forEach(function (f, k) { f._n = k + 1; }); H.est_.datos = d; H.est_.temporales = []; H.est_.periodo = d.periodo; H.est_.cuenta = d.cuenta_ref; H.x_.contexto({ periodo_hoja: d.periodo, cuenta_ref: d.cuenta_ref }); }
  // Tras guardar: se piden los datos y se cambian solo las partes que cambiaron (sin repintar la página).
  function recargar(enfocarId, col, destello) {
    var x = H.x_, t = H.x_.turno();
    return H.x_.api('finanzasHoja', { periodo: H.est_.periodo, cuenta_ref: H.est_.cuenta }).then(function (r) {
      if (!x.vigente(t) || !r || !r.ok) return;
      tomar(r.data);
      if (!cuerpoPlanilla()) { pintar(false); return; }
      H.parchar([].concat(destello || [], enfocarId || []));
      var l = lineas(), i = enfocarId ? l.findIndex(function (z) { return z.f && z.f.id === enfocarId; }) : -1;
      if (!H.est_.editando) H.seleccionar(i === -1 ? Math.min(H.est_.sel.r, l.length - 1) : i, col === undefined ? H.est_.sel.c : col, true);
    });
  }
  function editable() { return H.puede('REGISTRAR') && H.est_.datos && !H.est_.datos.cerrado && H.est_.datos.cuenta_ref; }
  // Las líneas de la hoja: las filas del servidor, las que se están guardando y la fila nueva al final.
  function lineas() {
    var l = (H.est_.datos.filas || []).filter(function (f) { return pasaFiltro(f) && pasaBusca(f); }).map(function (f) { return { f: f }; });
    (H.est_.temporales || []).forEach(function (f) { l.push({ f: f }); });
    if (editable()) l.push({ nueva: true });
    return l;
  }
  // Filtros de la planilla (solo cambian lo que se ve; los totales siguen siendo del mes completo).
  var FILTROS = [['todas', 'Todas'], ['falta', 'Falta anotar'], ['completar', 'Por completar'], ['factura', 'Factura sugerida'], ['esperando', 'Esperan cartola'], ['ok', 'En el banco']];
  function pasaFiltro(f, k) {
    k = k || H.est_.filtro;
    if (k === 'falta') return f.banco === 'falta';
    if (k === 'completar') return !!(f.que && (f.que.k === 'rev' || / · sin /.test(f.que.t)));
    if (k === 'esperando') return f.banco === 'esperando';
    if (k === 'factura') return !!(f.sug_fact && !f.fact);
    if (k === 'ok') return f.banco === 'ok';
    return true;
  }
  function pasaBusca(f) {
    var q = H.norm(H.est_.busca).trim(); if (!q) return true;
    var digitos = q.replace(/[^0-9]/g, '');
    var h = H.norm([f.nombre, f.obs, f.plan, f.glosa, f.fact, f.grupo, f.cliente, f.nota].join(' '));
    return h.indexOf(q) !== -1 || (digitos.length >= 3 && String(Math.abs(f.monto)).indexOf(digitos) !== -1);
  }

  function pintar(animar) {
    var d = H.est_.datos;
    var acciones = (editable() ? U.boton({ texto: 'Pegar desde Excel', icono: 'copiar', sm: true, variante: 'secundario', clase: 'js-f4-pegar' }) : '') +
      (d.cuenta_ref && d.filas.length ? U.boton({ texto: 'Descargar Excel', icono: 'descargar', sm: true, variante: 'secundario', clase: 'js-f4-excel', datos: { cap: 'EXPORTAR' } }) : '') +
      U.boton({ texto: 'Subir cartola', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f4-cargar', datos: { cap: 'REGISTRAR' } });
    if (H.est_.filtro !== 'todas' && !d.filas.some(function (f) { return pasaFiltro(f); })) H.est_.filtro = 'todas';
    var interior = d.cuentas.length ? barraHtml(d, mesesVisibles(d)) + resumenHtml(d) +
        '<div class="fin7-totales js-f7-totales"' + (H.PREF_.totales ? '' : ' hidden') + '>' + caminoHtml(d) + kpisHtml(d) + '</div>' +
        '<div class="fin5-planilla-env' + H.prefClases() + '"><div class="fin5-planilla"><div class="fin5-principal">' + H.rescateHtml(d) + guiaHtml(d) + H.hojaHtml(d, animar) + '</div>' +
        '<aside class="fin5-lado" id="fin7-lado" aria-label="Banco y grupos"><div class="fin7-lado__cab"><h2>Banco y grupos</h2><button type="button" class="fin7-lado__cerrar js-f7-lado" aria-label="Cerrar el panel">' + U.ico('equis', 16) + '</button></div>' +
        bancoHtml(d) + H.pasoHtml(d) + H.gruposHtml(d) + H.atajosHtml() + '</aside></div></div>'
      : H.vacioHtml('subir', 'Todavía no hay una cuenta del banco', 'Sube la primera cartola del banco: con ella se crea la cuenta y empieza la planilla.', U.boton({ texto: 'Subir cartola', icono: 'subir', variante: 'primario', clase: 'js-f4-cargar' }));
    var c = cuerpoPlanilla();
    if (c) {
      // Misma pantalla: solo cambia el cuerpo (la cabecera y la columna de navegación no se tocan ni se animan de nuevo).
      c.setAttribute('data-quieto', '1');
      c.innerHTML = interior;
      c.classList.remove('fin5-cargando');
      if (H.est_.accPrevias !== acciones) {
        var tmp = document.createElement('div'); tmp.innerHTML = H.x_.cab('planilla', acciones);
        var nuevas = tmp.querySelector('.sx2-cabecera__acciones'), viejas = H.x_.raiz().querySelector('.sx2-cabecera__acciones');
        if (nuevas && viejas) viejas.innerHTML = nuevas.innerHTML;
      }
    } else H.x_.pagina(H.x_.cab('planilla', acciones) + '<div class="sx2-pagina__cuerpo fin4 fin5" data-vista="planilla">' + interior + '</div>');
    H.est_.accPrevias = acciones;
    H.x_.aplicarCapacidades(H.x_.raiz());
    H.activar(cuerpoPlanilla() || H.x_.raiz());
    observarResumen();
    if (d.cuentas.length) celebrar(d);
    var sel = H.x_.raiz().querySelector('.fin5-mes[aria-selected="true"]'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  // Meses en las pestañas: los que tienen datos, los que se abrieron a mano y el elegido.
  function mesesVisibles(d) {
    var m = {}; (d.meses || []).concat(H.est_.extras || [], [d.periodo]).forEach(function (p) { if (/^\d{4}-\d{2}$/.test(p)) m[p] = 1; });
    return Object.keys(m).sort();
  }
  function barraHtml(d, meses) {
    // E3: el mes con flechas (antes, una pestaña por mes); el nombre abre la lista de meses («+ Mes»).
    var k = meses.indexOf(d.periodo), ant = k > 0 ? meses[k - 1] : '', sig = k >= 0 && k < meses.length - 1 ? meses[k + 1] : '';
    var sinDatos = (d.meses_con_datos || d.meses || []).indexOf(d.periodo) === -1;
    return '<div class="fin5-barra fin7-barra fin5-entra" style="--i:0">' +
      '<div class="fin7-mes" role="group" aria-label="Mes">' +
        '<button type="button" class="fin7-mes__flecha js-f4-mes" data-mes="' + ant + '"' + (ant ? ' aria-label="Mes anterior: ' + H.txt(H.mesLargo(ant)) + '"' : ' disabled aria-label="No hay mes anterior"') + '>‹</button>' +
        '<button type="button" class="fin7-mes__nombre js-f5-mes-mas" aria-haspopup="dialog" title="Elegir otro mes"' + (sinDatos ? ' data-vacio="1"' : '') + '>' + H.txt(H.mesLargo(d.periodo)) + '</button>' +
        '<button type="button" class="fin7-mes__flecha js-f4-mes" data-mes="' + sig + '"' + (sig ? ' aria-label="Mes siguiente: ' + H.txt(H.mesLargo(sig)) + '"' : ' disabled aria-label="No hay mes siguiente"') + '>›</button></div>' +
      (d.cuentas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f4-cuenta" aria-label="Cuenta del banco">' + d.cuentas.map(function (c) { return '<option value="' + H.txt(c.id) + '"' + (c.id === d.cuenta_ref ? ' selected' : '') + '>' + H.txt(c.empresa + ' · ' + c.nombre) + '</option>'; }).join('') + '</select></label>'
        : (d.cuentas[0] ? '<span class="fin5-pildora fin5-pildora--suave">' + U.ico('empresa', 14) + H.txt(d.cuentas[0].empresa + ' · ' + d.cuentas[0].nombre) + '</span>' : '')) +
      (d.cerrado ? '<span class="fin5-pildora fin5-pildora--neutro">' + U.ico('candado', 14) + 'Mes cerrado</span><button type="button" class="fin5-mini fin5-mini--acento js-f5-portada">' + U.ico('documento', 13) + 'Portada del mes</button>' : '') +
      H.filtrosHtml(d) +
    '</div>';
  }
  // E3: una línea con lo esencial del mes; «Ver totales y pasos» despliega las tarjetas y el camino de 6 pasos.
  // Filas sin anotar con una sugerencia segura (documento del banco o lo anotado antes con ese texto del banco).
  function seguras(d) { return d.filas.filter(function (x) { return x.banco === 'falta' && x.sug_doc && x.sug_doc.nombre && x.sug_doc.certeza === 'alta'; }).length; }
  function resumenHtml(d) {
    var t = d.totales || {}, e = d.estado || {}, c = d.cartola, cuadra = !!c && !e.falta && !e.esperando;
    var comp = d.filas.filter(function (f) { return pasaFiltro(f, 'completar'); }).length, ga = gruposAbiertos(d).length;
    var act = caminoPasos(d).filter(function (p) { return !p.hecho; })[0];
    var pend = [e.falta ? e.falta + ' por anotar' : '', comp ? comp + ' por completar' : '', ga ? ga + (ga === 1 ? ' grupo abierto' : ' grupos abiertos') : ''].filter(Boolean).join(' · ');
    return '<div class="fin7-resumen" aria-label="Resumen del mes">' +
      '<span>ABONO <b>' + H.txt(H.plata(t.ABONO)) + '</b></span><span>ABONO RENTA <b>' + H.txt(H.plata(t['ABONO RENTA'])) + '</b></span><span>TOTAL <b>' + H.txt(H.plata(t.TOTAL)) + '</b></span>' +
      '<span class="fin7-resumen__' + (cuadra ? 'ok' : c ? 'alerta' : 'neutro') + '">' + U.ico(cuadra ? 'check' : 'alerta', 13) + (cuadra ? 'Cuadra con la cartola' : c ? 'No cuadra todavía' : 'Falta la cartola') + '</span>' +
      (pend ? '<span class="fin7-resumen__alerta">' + H.txt(pend) + '</span>' : '') +
      (seguras(d) && editable() ? '<button type="button" class="fin5-mini fin5-mini--acento js-f5-doc-todas" title="Anota de una vez las filas que SIGSO reconoce con certeza: por el historial del banco o por cómo se anotó ese mismo texto del banco los meses anteriores">' + U.ico('check', 13) + 'Completar lo seguro (' + seguras(d) + ')</button>' : '') +
      '<span class="fin7-resumen__der"><button type="button" class="fin7-resumen__ver js-f7-totales-btn" aria-expanded="' + !!H.PREF_.totales + '"' + (act ? ' title="Ahora: ' + H.txt(act.t) + '"' : '') + '>' + (H.PREF_.totales ? 'Ocultar totales y pasos ▴' : 'Ver totales y pasos ▾') + '</button>' +
      '<button type="button" class="fin7-lado-btn js-f7-lado" aria-controls="fin7-lado" aria-expanded="' + !!H.PREF_.lado + '">' + U.ico('panel', 14) + 'Banco y grupos' + (ga ? ' <span class="fin7-lado-btn__n" aria-label="' + ga + ' por decidir">' + ga + '</span>' : '') + '</button></span></div>';
  }
  function kpisHtml(d) {
    var t = d.totales, e = d.estado;
    var hon = t.HONORARIOS, gas = -t.GASTOS, base = hon + gas;
    var split = base ? '<div class="fin5-split" aria-hidden="true"><span class="fin5-split__a"' + H.crece('split-a', hon / base * 100, 'width') + '></span><span class="fin5-split__b"' + H.crece('split-b', gas / base * 100, 'width') + '></span></div>' : '';
    var l = [
      { clave: 'abono', t: 'ABONO', v: t.ABONO, ico: 'dinero', tono: 'ok', sub: 'entró ' + H.plata(hon) + ' · gastos ' + H.plata(gas), barra: split },
      { clave: 'renta', t: 'ABONO RENTA', v: t['ABONO RENTA'], ico: 'recibo', tono: 'info', sub: 'honorarios de renta' },
      { clave: 'saldo', t: 'SALDO', v: t.SALDO, ico: 'persona', tono: 'info', sub: 'a favor de clientes' },
      { clave: 'pend', t: 'PENDIENTE', v: t.PENDIENTE, ico: 'reloj', tono: 'alerta', sub: 'grupos abiertos' }
    ];
    if (t.FONDOS) l.push({ clave: 'fondos', t: 'IVA e imposiciones', v: t.FONDOS, ico: 'caja', tono: 'neutro', sub: 'dinero de clientes sin grupo' });
    if (t.OTRO_MES) l.push({ clave: 'otro', t: 'De otros meses', v: t.OTRO_MES, ico: 'calendario', tono: 'neutro', sub: 'grupos que cierran en otro mes' });
    if (t.TRASPASOS) l.push({ clave: 'tras', t: 'Traspasos', v: t.TRASPASOS, ico: 'derivar', tono: 'neutro', sub: 'entre empresas del grupo' });
    if (t.SIN_COMPLETAR) l.push({ clave: 'sinc', t: 'Sin completar', v: t.SIN_COMPLETAR, ico: 'alerta', tono: 'critico', sub: (e.por_completar + e.falta) + ' fila(s) por anotar' });
    l.push({ clave: 'total', t: 'TOTAL', v: t.TOTAL, ico: 'tendencia', tono: 'acento', sub: '= neto del banco del mes' });
    // v6: las cifras del Excel BANCOS en una fila compacta (antes, tarjetas grandes que empujaban la planilla hacia abajo).
    return '<section class="fin5-kpis fin6-kpis" aria-label="Resumen del mes">' + l.map(function (o, i) { return H.kpi(o, i + 1); }).join('') + '</section>';
  }

  function bancoHtml(d) {
    var c = d.cartola, e = d.estado, n = e.ok + e.esperando + e.falta, p = n ? Math.round(e.ok / n * 100) : 0;
    var cuadra = c && !e.falta && !e.esperando;
    var m = !d.filas.length ? ['neutro', 'info', 'Sin movimientos en ' + H.txt(H.mesLargo(d.periodo)) + '. Escribe la primera fila o sube la cartola.']
      : !c ? ['alerta', 'reloj', '<b>Sin cartola todavía.</b> Lo anotado se comprueba cuando la subas.']
        : cuadra ? ['ok', 'check', '<b>Cuadra con la cartola.</b> Todo lo anotado está en el banco.']
          : ['alerta', 'alerta', '<b>Falta para cuadrar:</b> ' + [e.falta ? e.falta + ' del banco sin anotar' : '', e.esperando ? e.esperando + ' anotada(s) que el banco no trae' : ''].filter(Boolean).join(' · ') + '.'];
    function dato(t2, v, clave) { return '<div><dt>' + H.txt(t2) + '</dt><dd>' + (v === null || v === undefined ? '<span class="fin5-tenue">—</span>' : H.cuenta(clave, v)) + '</dd></div>'; }
    // Revisiones de la cartola: que esté completa (saldo inicial + movimientos = saldo final) y que la cadena de saldos
    // no se corte (un corte es un movimiento repetido o que falta), y lo que se ve en otro mes por su fecha.
    var notas = '';
    if (c && !c.cuadra) notas += '<div class="fin5-aviso fin5-aviso--critico">' + U.ico('alerta', 16) + '<span><b>La cartola no cuadra:</b> saldo inicial + movimientos no da el saldo final. Revisa que se haya subido completa.</span></div>';
    if (c && c.n_cortes) notas += '<div class="fin5-aviso fin5-aviso--critico">' + U.ico('alerta', 16) + '<span><b>La cadena de saldos se corta en ' + c.n_cortes + ' fila(s)</b> (la primera, ' + H.txt(H.corta(c.cortes[0].fecha)) + ' por ' + H.plata(c.cortes[0].monto) + '): puede haber movimientos repetidos o faltantes.' +
      (c.repetidos.length ? ' Se repiten: ' + c.repetidos.slice(0, 4).map(function (r) { return H.txt(H.corta(r.fecha)) + ' ' + H.plata(r.monto) + ' ×' + r.veces; }).join(', ') + '.' : '') + '</span></div>';
    if (c && c.cuadra && !c.n_cortes) notas += '<p class="fin5-nota fin5-nota--ok">' + U.ico('check', 13) + ' Cartola completa: ' + c.filas + ' movimientos, sin repetidos ni faltantes.</p>';
    var deOtro = d.filas.filter(function (f) { return f.fecha_banco && f.fecha_banco.slice(0, 7) !== d.periodo; });
    if (c && c.en_otro_mes && c.en_otro_mes.filas) notas += '<p class="fin5-nota">' + U.ico('calendario', 13) + ' ' + c.en_otro_mes.filas + ' movimiento(s) de esta cartola (' + H.plata(c.en_otro_mes.monto) + ') se ven en otro mes por su fecha de transacción.</p>';
    if (deOtro.length) notas += '<p class="fin5-nota">' + U.ico('calendario', 13) + ' ' + deOtro.length + ' fila(s) que el banco contabilizó en otro mes se ven aquí por su fecha.</p>';
    // Lo de los primeros días sin anotar y sin fecha de transacción: casi siempre es del último día del mes anterior.
    var ini = d.filas.filter(function (f) { return f.banco === 'falta' && !f.con_fecha_tx && !f.movida && Number(String(f.fecha).slice(8)) <= 3; });
    var ant = H.mesVecino(d.periodo, -1);
    var sug = ini.length && editable() ? '<div class="fin5-sugerencia"><span class="fin5-sugerencia__ico">' + U.ico('bombilla', 16) + '</span><div><b>' + ini.length + ' movimiento(s) sin anotar de los primeros días</b> (' + H.plata(ini.reduce(function (s, f) { return s + f.monto; }, 0)) + ') no tienen fecha de transacción. El banco suele contabilizar ahí lo del último día de ' + H.txt(H.MESES_[Number(ant.slice(5)) - 1]) + '.' +
      '<div class="fin5-sugerencia__acc"><button type="button" class="sx2-enlace js-f5-ver-ini">Ver cuáles</button><button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-f5-mover-ini" data-p="' + ant + '" data-ids="' + H.txt(ini.map(function (f) { return f.id; }).join(',')) + '">Pasarlos a ' + H.txt(H.mesLargo(ant)) + '</button></div></div></div>' : '';
    return '<section class="fin5-card fin5-banco fin5-entra" style="--i:3">' +
      '<header class="fin5-card__cab"><h2>Banco · cartola</h2><span class="fin5-pildora fin5-pildora--' + m[0] + '">' + (cuadra ? U.ico('check', 13) + 'Cuadra' : c ? 'Por cuadrar' : 'Sin cartola') + '</span></header>' +
      '<div class="fin5-banco__cuerpo">' +
        '<div class="fin5-anillo" role="img" aria-label="' + p + '% de las filas ya está en el banco"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="fin5-anillo__fondo" cx="40" cy="40" r="34"/><circle class="fin5-anillo__valor fin5-anillo--' + m[0] + '" cx="40" cy="40" r="34"' + H.crece('anillo', p, 'anillo') + '/></svg>' +
          '<div class="fin5-anillo__txt"><b>' + H.cuenta('anillo-p', p, '%') + '</b><small>en banco</small></div></div>' +
        '<dl class="fin5-banco__cifras">' + dato('Saldo inicial', c ? c.saldo_inicial : null, 'b-ini') + dato('Movimientos', c ? c.movimientos : null, 'b-mov') + dato('Saldo final', c ? c.saldo_final : null, 'b-fin') + '</dl>' +
      '</div>' +
      '<div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>' + e.ok + ' en banco</span><span><i class="fin5-pt fin5-pt--info"></i>' + e.esperando + ' esperando</span><span><i class="fin5-pt fin5-pt--alerta"></i>' + e.falta + ' falta anotar</span></div>' +
      '<div class="fin5-aviso fin5-aviso--' + m[0] + '">' + U.ico(m[1], 16) + '<span>' + m[2] + '</span></div>' + notas + sug +
    '</section>';
  }
  // ---- El camino del mes: los pasos para dejarlo listo, con lo que falta en cada uno ---------------
  function faltaDe(f) {
    if (!f || f.temp || !f.que) return null;
    if (f.banco === 'falta') return { t: 'Falta anotar', col: 'nombre' };
    if (f.que.t === 'Falta OBS') return { t: 'Falta la OBS', col: 'obs', tipo: 'obs' };
    if (/ · sin plan/.test(f.que.t)) return { t: f.que.t.replace(' · sin plan', ' · falta el plan'), col: 'plan', tipo: 'plan' };
    if (/ · sin nombre/.test(f.que.t)) return { t: f.que.t.replace(' · sin nombre', ' · falta el nombre'), col: 'nombre', tipo: 'nombre' };
    return null;
  }
  function gruposAbiertos(d) { return (d.grupos || []).filter(function (g) { return g.decision === 'PENDIENTE' && g.suma; }); }
  function caminoPasos(d) {
    var e = d.estado, c = d.cartola;
    var comp = d.filas.filter(function (f) { return pasaFiltro(f, 'completar'); }).length, ga = gruposAbiertos(d).length;
    var cuadra = !!c && !e.falta && !e.esperando;
    return [
      { id: 'cartola', t: 'Sube la cartola', hecho: !!c, sub: c ? 'Cargada' : 'Del banco, en Excel', guia: 'Sube la cartola del banco en Excel (botón «Subir cartola» arriba). Con ella SIGSO comprueba cada fila.' },
      { id: 'falta', t: 'Anota lo del banco', hecho: !!c && !e.falta, n: e.falta, sub: e.falta ? e.falta + ' sin anotar' : c ? 'Todo anotado' : 'Espera la cartola', guia: 'El banco trae movimientos que nadie anotó (en naranjo). Escribe quién es y la OBS: SIGSO te sugiere el nombre.' },
      { id: 'completar', t: 'Completa los datos', hecho: !comp && d.filas.length > 0, n: comp, sub: comp ? comp + ' por completar' : d.filas.length ? 'Nada pendiente' : 'Sin filas', guia: 'A algunas filas les falta un dato. En la columna «Qué es» el texto naranjo dice cuál (el plan, la OBS o el nombre): tócalo y SIGSO te lleva a la celda.' },
      { id: 'grupos', t: 'Decide los grupos', hecho: !ga, n: ga, sub: ga ? ga + ' con dinero por decidir' : 'Todos resueltos', guia: 'Hay grupos donde sobró o faltó dinero. En el panel «Grupos de fondos» elige qué pasa con lo que sobra (se cobra o queda a favor del cliente).' },
      { id: 'esperando', t: 'Cuadra con el banco', hecho: cuadra, n: e.esperando, sub: cuadra ? 'Cuadra' : e.esperando ? e.esperando + ' esperan la cartola' : 'Faltan pasos', guia: e.esperando ? 'Hay filas anotadas que el banco no trae. Si ya subiste la cartola completa, revisa su fecha o su monto.' : 'Cuando todo lo anotado esté en el banco, el mes cuadra.' },
      { id: 'cierre', t: 'Revisa y cierra', hecho: !!d.cerrado, sub: d.cerrado ? 'Cerrado' : estadoRev(d) === 'EN_REVISION' ? 'En revisión' : estadoRev(d) === 'OBSERVADO' ? 'Con observaciones' : 'Al final', guia: estadoRev(d) === 'EN_REVISION' ? 'El mes está en revisión: quien revisa lo cierra o lo devuelve con observaciones.' : 'Todo listo: toca «Revisa y cierra» para ver la revisión final, enviarlo a revisión o cerrarlo.' }
    ];
  }
  function caminoHtml(d) {
    var ed = editable(), pasos = caminoPasos(d);
    var actual = -1; pasos.forEach(function (p, i) { if (actual === -1 && !p.hecho) actual = i; });
    var listos = pasos.filter(function (p) { return p.hecho; }).length;
    var guia = actual === -1 ? 'El mes está completo y cerrado.' : pasos[actual].guia;
    // v6: una sola franja (antes una tarjeta de 6 cajas). Los pasos completos, con sus botones, viven en «El mes».
    return '<nav class="fin5-camino fin6-franja fin5-entra" style="--i:1" aria-label="Pasos para dejar listo el mes">' +
      '<ol class="fin6-franja__pasos" aria-label="' + listos + ' de ' + pasos.length + ' pasos listos">' + pasos.map(function (p, i) {
        var estado = p.hecho ? 'hecho' : i === actual ? 'actual' : 'pendiente';
        return '<li><button type="button" class="fin5-paso fin6-punto js-f5-paso" data-paso="' + p.id + '" data-estado="' + estado + '"' + (i === actual ? ' aria-current="step"' : '') + (!ed && p.id === 'cartola' ? ' disabled' : '') +
          ' title="' + H.txt(p.t + ': ' + p.sub) + '" aria-label="' + H.txt((i + 1) + '. ' + p.t + ': ' + p.sub) + '"><span class="fin5-paso__n">' + (p.hecho ? U.ico('check', 12) : i + 1) + '</span></button></li>';
      }).join('') + '</ol>' +
      '<p class="fin5-camino__guia">' + U.ico(actual === -1 ? 'check' : 'bombilla', 15) + '<span>' + (actual === -1 ? '' : '<b>Ahora: ' + H.txt(pasos[actual].t) + (pasos[actual].n ? ' (' + pasos[actual].n + ')' : '') + '.</b> ') + H.txt(guia) + '</span></p>' +
      '<span class="fin6-franja__enl"><button type="button" class="sx2-enlace js-f5-revisar">Revisar el mes</button><button type="button" class="sx2-enlace js-f6-elmes">Pasos del mes</button><button type="button" class="sx2-enlace js-f5-tour">Recorrido</button></span>' +
      estadoRevHtml(d) + '</nav>';
  }
  // Explicación sobre la tabla cuando se filtra por algo pendiente: qué significa y cómo se resuelve.
  function guiaHtml(d) {
    var f = H.est_.filtro, h = '';
    if (f === 'completar') {
      var cuenta_ = { plan: 0, obs: 0, nombre: 0 };
      d.filas.forEach(function (x) { var q = faltaDe(x); if (q && q.tipo) cuenta_[q.tipo]++; });
      var l = [];
      if (cuenta_.plan) l.push('<li><b>' + cuenta_.plan + ' gasto(s) sin plan de cuenta</b>: escribe en «Plan de cuenta» en qué se gastó (Sueldos, Comisión Banco, Caja Chica…). Si pones el mismo plan en varias parecidas, SIGSO te ofrece copiarlo a las demás.</li>');
      if (cuenta_.obs) l.push('<li><b>' + cuenta_.obs + ' fila(s) sin OBS</b>: escribe de quién es el dinero. Si es parte de un grupo, usa la misma OBS del resto del grupo.</li>');
      if (cuenta_.nombre) l.push('<li><b>' + cuenta_.nombre + ' fila(s) sin nombre</b>: escribe quién mandó o a quién se pagó.</li>');
      h = '<h3>Qué falta completar</h3><ul>' + l.join('') + '</ul><p>Toca el texto naranjo de «Qué es» en cada fila para ir directo a la celda.</p>';
    } else if (f === 'falta') {
      var cd = d.filas.filter(function (x) { return x.banco === 'falta' && x.sug_doc && x.sug_doc.nombre; }), seg = cd.filter(function (x) { return x.sug_doc.certeza === 'alta'; }).length;
      h = '<h3>Movimientos del banco sin anotar</h3><p>Están en la cartola y nadie los escribió en la planilla. La fecha y el monto ya vienen del banco: completa <b>quién es</b> y la <b>OBS</b>. Si el nombre aparece sugerido, Enter lo acepta.</p>' +
        (cd.length ? '<p><b>' + cd.length + ' tienen sugerencia</b> (del historial de pagos o transferencias del BCI, o de cómo se anotó ese mismo texto del banco los meses anteriores): en «Qué es» se ve de quién son. Tócala para aceptarla' + (seg ? ', o completa de una vez las ' + seg + ' seguras.' : '.') + ' Las que digan «por confirmar» revísalas una a una.</p>' +
          (seg && editable() ? '<p><button type="button" class="sx2-boton sx2-boton--primario sx2-boton--sm js-f5-doc-todas">' + U.ico('check', 14) + 'Completar las ' + seg + ' seguras</button></p>' : '') : '');
    }
    else if (f === 'factura') {
      var segs = d.filas.filter(function (x) { return x.sug_fact && !x.fact && x.sug_fact.certeza === 'alta'; }).length, med = d.filas.filter(function (x) { return x.sug_fact && !x.fact && x.sug_fact.certeza !== 'alta'; }).length;
      h = '<h3>Abonos con su factura sugerida</h3><p>SIGSO encontró la factura que paga cada abono: mismo cliente y mismo monto' + (med ? ', o solo el mismo monto cuando paga otra persona (esas confírmalas una a una)' : '') + '. Con el N° puesto, la factura queda pagada en Cobranza. Toca la celda «N° factura» y Enter acepta la sugerencia.</p>' +
        (segs && editable() ? '<p><button type="button" class="sx2-boton sx2-boton--primario sx2-boton--sm js-f5-fact-todas">' + U.ico('check', 14) + 'Poner las ' + segs + ' sugerencias seguras</button></p>' : '');
    }
    else if (f === 'esperando') h = '<h3>Anotadas que el banco todavía no trae</h3><p>Si ya subiste la cartola completa del mes, revisa la fecha y el monto: puede haber un número mal escrito, o el banco lo registró en otro mes.</p>';
    return '<div class="fin5-guia"' + (h ? '' : ' hidden') + '>' + (h ? U.ico('bombilla', 18) + '<div>' + h + '</div>' : '') + '</div>';
  }
  /** E3: abre o cierra el panel «Banco y grupos» sin repintar la tabla. */
  function abrirLado(si) {
    H.PREF_.lado = !!si; H.guardarPref();
    var env = H.x_.raiz().querySelector('.fin5-planilla-env'); if (env) env.className = 'fin5-planilla-env' + H.prefClases();
    Array.prototype.forEach.call(H.x_.raiz().querySelectorAll('.fin7-lado-btn'), function (b) { b.setAttribute('aria-expanded', String(!!si)); });
    if (si) { var c = H.x_.raiz().querySelector('.fin7-lado__cerrar'); if (c) c.focus(); }
  }
  function irPaso(id) {
    var raiz = H.x_.raiz();
    if (id === 'cartola') { H.x_.ir('cargas'); return; }
    if (id === 'cierre') { abrirRevision(); return; }
    if (id === 'grupos') {
      if (!H.PREF_.lado) abrirLado(true);
      var ab = gruposAbiertos(H.est_.datos)[0], card = raiz.querySelector(ab ? '.fin5-grupo[data-letra="' + ab.letra + '"]' : '.fin5-grupos');
      if (card) { card.scrollIntoView({ block: 'center', behavior: H.reducido() ? 'auto' : 'smooth' }); card.classList.remove('fin5-resalta'); void card.offsetWidth; card.classList.add('fin5-resalta'); }
      return;
    }
    H.est_.filtro = H.est_.datos.filas.some(function (f) { return pasaFiltro(f, id); }) ? id : 'todas';
    H.filtrar();
    var t = raiz.querySelector('.fin5-barra'); if (t) t.scrollIntoView({ block: 'start', behavior: H.reducido() ? 'auto' : 'smooth' });
    var l = lineas(), i = l.findIndex(function (z) { return z.f && faltaDe(z.f); });
    if (i >= 0) { var q = faltaDe(l[i].f); H.seleccionar(i, H.colDe(q.col), true); }
  }
  // ---- Barra compacta: cuando el resumen sale de la vista, arriba queda lo esencial del mes ----------------
  function miniHtml(d) {
    if (!d.totales) return '<div class="fin5-mini-env"></div>';
    var pasos = caminoPasos(d), act = pasos.filter(function (p) { return !p.hecho; })[0];
    var t = d.totales, comp = d.filas.filter(function (f) { return pasaFiltro(f, 'completar'); }).length;
    return '<div class="fin5-mini-env"><div class="fin5-mini-barra' + (H.est_.miniVer ? ' fin5-mini-barra--ver' : '') + '" aria-hidden="' + !H.est_.miniVer + '">' +
      '<b class="fin5-mini-barra__mes">' + H.txt(H.mesLargo(d.periodo)) + '</b>' +
      '<span><small>ABONO</small>' + H.txt(H.plata(t.ABONO)) + '</span><span><small>ABONO RENTA</small>' + H.txt(H.plata(t['ABONO RENTA'])) + '</span><span><small>TOTAL</small>' + H.txt(H.plata(t.TOTAL)) + '</span>' +
      (comp ? '<span class="fin5-mini-barra__pend">' + comp + ' por completar</span>' : '') +
      (act ? '<button type="button" class="fin5-mini-barra__paso js-f5-paso" data-paso="' + act.id + '" tabindex="' + (H.est_.miniVer ? 0 : -1) + '">' + U.ico('bombilla', 13) + 'Ahora: ' + H.txt(act.t) + '</button>' : '<span class="fin5-mini-barra__ok">' + U.ico('check', 13) + 'Mes completo</span>') +
      '<button type="button" class="fin5-mini js-f5-arriba" tabindex="' + (H.est_.miniVer ? 0 : -1) + '" title="Volver arriba">' + U.ico('arriba', 13) + '</button></div></div>';
  }
  var io_ = null;
  function observarResumen() {
    if (io_) { io_.disconnect(); io_ = null; }
    var k = H.x_.raiz().querySelector('.fin5-kpis'); if (!k || !window.IntersectionObserver) return;
    io_ = new IntersectionObserver(function (es) {
      var ver = !es[0].isIntersecting && es[0].boundingClientRect.top < 0;
      if (ver === !!H.est_.miniVer) return;
      H.est_.miniVer = ver;
      var b = H.x_.raiz().querySelector('.fin5-mini-barra'); if (!b) return;
      b.classList.toggle('fin5-mini-barra--ver', ver); b.setAttribute('aria-hidden', String(!ver));
      Array.prototype.forEach.call(b.querySelectorAll('button'), function (x) { x.tabIndex = ver ? 0 : -1; });
    });
    io_.observe(k);
  }
  // ---- Celebraciones: un paso del camino recién logrado se anima; cuadrar el mes trae confeti ----------------
  var hechos_ = {};
  function celebrar(d) {
    var clave = d.periodo + '|' + d.cuenta_ref, ahora = caminoPasos(d).filter(function (p) { return p.hecho; }).map(function (p) { return p.id; });
    var antes = hechos_[clave]; hechos_[clave] = ahora;
    if (!antes) return;
    var nuevos = ahora.filter(function (id) { return antes.indexOf(id) === -1; });
    if (!nuevos.length) return;
    nuevos.forEach(function (id) {
      var b = H.x_.raiz().querySelector('.fin5-camino .js-f5-paso[data-paso="' + id + '"]'); if (!b) return;
      b.classList.remove('fin5-paso--logro'); void b.offsetWidth; b.classList.add('fin5-paso--logro');
      confeti(b, nuevos.indexOf('esperando') !== -1 || nuevos.indexOf('cierre') !== -1 ? 34 : 14);
    });
    var t = { falta: 'Todo lo del banco quedó anotado', completar: 'Todas las filas tienen sus datos', grupos: 'Grupos resueltos', esperando: '¡El mes cuadra con el banco!', cierre: '¡Mes cerrado!' };
    var ult = nuevos[nuevos.length - 1]; if (t[ult]) H.mensaje(t[ult]);
  }
  function confeti(el, n) {
    if (H.reducido() || !el) return;
    var r = el.getBoundingClientRect(), cont = document.createElement('div');
    cont.className = 'fin5-confeti'; cont.style.left = (r.left + r.width / 2) + 'px'; cont.style.top = (r.top + r.height / 2) + 'px';
    var colores = ['var(--sx-ok)', 'var(--fin)', 'var(--fin5-violeta)', 'var(--sx-alerta)', '#F43F5E'];
    for (var k = 0; k < n; k++) {
      var a = Math.random() * Math.PI * 2, dist = 40 + Math.random() * (n > 20 ? 120 : 60), sp = document.createElement('i');
      sp.style.cssText = '--dx:' + Math.round(Math.cos(a) * dist) + 'px;--dy:' + Math.round(Math.sin(a) * dist - 30) + 'px;--r:' + Math.round(Math.random() * 540) + 'deg;background:' + colores[k % colores.length] + ';animation-delay:' + Math.round(Math.random() * 90) + 'ms';
      cont.appendChild(sp);
    }
    (cuerpoPlanilla() || document.body).appendChild(cont);
    setTimeout(function () { if (cont.parentNode) cont.parentNode.removeChild(cont); }, 1400);
  }
  // ---- Portada del mes: una hoja para compartir o guardar en PDF, con el resultado y quién lo revisó ----------------
  function portada() {
    var d = H.est_.datos; if (!d || !d.totales) return;
    var t = d.totales, c = d.cartola, e = d.estado, r = d.revision || {}, cuenta = (d.cuentas || []).filter(function (x) { return x.id === d.cuenta_ref; })[0] || {};
    var n = e.ok + e.esperando + e.falta, cuadra = !!c && !e.falta && !e.esperando;
    var tile = function (t2, v, sub, tono) { return '<div class="t ' + (tono || '') + '"><small>' + H.txt(t2) + '</small><b>' + H.txt(H.plata(v)) + '</b>' + (sub ? '<span>' + H.txt(sub) + '</span>' : '') + '</div>'; };
    var html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + H.txt('Planilla ' + H.mesLargo(d.periodo)) + '</title><style>' +
      '*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;background:#eef2f7}' +
      '.hoja{max-width:860px;margin:24px auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 50px -20px rgba(15,23,42,.35)}' +
      '.cab{padding:28px 32px;color:#fff;background:linear-gradient(135deg,#1e3a8a,#2563eb 60%,#7c3aed)}.cab small{opacity:.8;letter-spacing:.08em;text-transform:uppercase;font-weight:700;font-size:11px}' +
      '.cab h1{margin:6px 0 2px;font-size:30px;text-transform:capitalize}.cab p{margin:0;opacity:.85}' +
      '.res{display:flex;align-items:center;gap:18px;margin:-1px 0 0;padding:22px 32px;background:#f8fafc;border-bottom:1px solid #e2e8f0}.res b{font-size:34px;color:#15803d}.res span{color:#475569}' +
      '.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:22px 32px}.t{padding:14px;border:1px solid #e2e8f0;border-radius:14px}.t small{display:block;color:#64748b;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}' +
      '.t b{display:block;font-size:19px;margin-top:4px}.t span{font-size:12px;color:#64748b}.t.ok b{color:#15803d}.t.mal b{color:#b91c1c}.t.ac{background:#eff6ff;border-color:#bfdbfe}' +
      '.sec{padding:4px 32px 22px;display:grid;grid-template-columns:1fr 1fr;gap:12px}.box{padding:14px 16px;border-radius:14px;background:#f8fafc}.box h3{margin:0 0 6px;font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.06em}' +
      '.sello{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:99px;font-weight:700;font-size:12px}.sello.ok{background:#dcfce7;color:#15803d}.sello.no{background:#fef3c7;color:#92400e}' +
      '.pie{padding:14px 32px;color:#94a3b8;font-size:12px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between}' +
      '.acc{max-width:860px;margin:0 auto 24px;text-align:right}.acc button{font:inherit;font-weight:600;padding:10px 18px;border-radius:10px;border:0;background:#2563eb;color:#fff;cursor:pointer}' +
      '@media print{body{background:#fff}.hoja{box-shadow:none;margin:0;border-radius:0}.acc{display:none}}@media(max-width:640px){.grid{grid-template-columns:1fr 1fr}.sec{grid-template-columns:1fr}}' +
      '</style></head><body><div class="hoja">' +
      '<div class="cab"><small>Planilla del banco · ' + H.txt(d.empresa || cuenta.empresa || '') + '</small><h1>' + H.txt(H.mesLargo(d.periodo)) + '</h1><p>' + H.txt(cuenta.nombre || '') + ' · ' + n + ' movimientos</p></div>' +
      '<div class="res"><div><span>Resultado del mes (ABONO + ABONO RENTA)</span><br><b>' + H.txt(H.plata(t.ABONO + t['ABONO RENTA'])) + '</b></div><div style="margin-left:auto"><span class="sello ' + (cuadra ? 'ok">✓ Cuadra con el banco' : 'no">Por cuadrar') + '</span></div></div>' +
      '<div class="grid">' + tile('Honorarios', t.HONORARIOS, 'lo que entró de la empresa', 'ok') + tile('Gastos', t.GASTOS, 'lo que salió de la empresa', 'mal') + tile('ABONO', t.ABONO, 'honorarios − gastos') + tile('ABONO RENTA', t['ABONO RENTA'], 'honorarios de renta') +
        tile('SALDO', t.SALDO, 'a favor de clientes') + tile('PENDIENTE', t.PENDIENTE, 'grupos abiertos') + tile('Saldo final del banco', c ? c.saldo_final : 0, c ? 'inicial ' + H.plata(c.saldo_inicial) : 'sin cartola') + tile('TOTAL', t.TOTAL, 'neto del banco del mes', 'ac') + '</div>' +
      '<div class="sec"><div class="box"><h3>Verificación con la cartola</h3>' + e.ok + ' de ' + n + ' filas coinciden con el banco' + (e.esperando ? ' · ' + e.esperando + ' esperando' : '') + (e.falta ? ' · ' + e.falta + ' sin anotar' : '') + '.</div>' +
        '<div class="box"><h3>Revisión</h3>' + (r.revision ? 'Preparó: ' + H.txt(r.revision.enviado_por) + ' (' + H.txt(fechaCorta(r.revision.en)) + ')<br>' : '') + (r.estado === 'CERRADO' ? 'Cerró: ' + H.txt(r.cerrado_por) + ' (' + H.txt(fechaCorta(r.en)) + ')' : 'Estado: ' + H.txt(r.nombre || 'Abierto')) + '</div></div>' +
      '<div class="pie"><span>SIGSO · Finanzas</span><span>Generado el ' + H.txt(H.hoy().split('-').reverse().join('-')) + '</span></div></div>' +
      '<div class="acc"><button onclick="window.print()">Imprimir o guardar PDF</button></div></body></html>';
    var w = window.open('', '_blank');
    if (!w) { H.x_.aviso('El navegador bloqueó la ventana: permite ventanas emergentes para SIGSO.', 'alerta'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }
  // ---- Revisión del mes: pasos, avisos, nombres parecidos y enviar / devolver / cerrar --------------------
  function estadoRev(d) { return (d && d.revision && d.revision.estado) || 'ABIERTO'; }
  function fechaCorta(iso) { return iso ? String(iso).slice(8, 10) + '-' + String(iso).slice(5, 7) : ''; }
  function estadoRevHtml(d) {
    var r = d.revision; if (!r || r.estado === 'ABIERTO' || r.estado === 'CERRADO') return '';
    var abiertas = (r.observaciones || []).filter(function (o) { return !o.resuelta; });
    if (r.estado === 'EN_REVISION') return '<div class="fin5-revest fin5-revest--info">' + U.ico('reloj', 16) + '<span><b>En revisión.</b> ' + H.txt((r.revision && r.revision.enviado_por) || 'Alguien') + ' lo envió el ' + H.txt(fechaCorta(r.revision && r.revision.en)) + (r.revision && r.revision.nota ? ': «' + H.txt(r.revision.nota) + '»' : '.') + (H.puede('CIERRE') ? ' Te toca revisarlo y cerrarlo, o devolverlo con observaciones.' : ' Quien revisa lo cerrará o lo devolverá con observaciones.') + '</span><button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-f5-revisar">Abrir la revisión</button></div>';
    return '<div class="fin5-revest fin5-revest--alerta">' + U.ico('alerta', 16) + '<div><b>Devuelto con observaciones.</b> Corrige lo que se pide y márcalo como corregido:' +
      '<ul>' + abiertas.map(function (o) { return '<li>«' + H.txt(o.texto) + '» <small>— ' + H.txt(o.por) + ', ' + H.txt(fechaCorta(o.en)) + '</small>' + (H.puede('CONFIRMAR') ? ' <button type="button" class="fin5-mini js-f5-resolver" data-i="' + o.indice + '">' + U.ico('check', 12) + 'Corregido</button>' : '') + '</li>'; }).join('') + '</ul></div></div>';
  }
  var rev_ = null;
  function abrirRevision() {
    var dr = U.drawer({ titulo: 'Revisar ' + H.mesLargo(H.est_.periodo), subtitulo: '<span class="fin2-ayuda">Lo que hay que mirar antes de cerrar el mes</span>', cuerpo: U.esqueleto('lista', 6), alCerrar: function () { rev_ = null; } });
    dr.el.querySelector('.sx2-drawer__panel').classList.add('fin5-rev-panel');
    rev_ = { dr: dr, eleccion: {} };
    cargarRevision();
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-rv-ir')) { var id = b.dataset.paso; dr.cerrar(); setTimeout(function () { irPaso(id); }, 240); }
      else if (b.classList.contains('js-rv-unificar')) unificar(+b.dataset.k);
      else if (b.classList.contains('js-rv-enviar')) accionRevision('enviar');
      else if (b.classList.contains('js-rv-observar')) accionRevision('observar');
      else if (b.classList.contains('js-rv-cerrar')) accionRevision('cerrar');
      else if (b.classList.contains('js-f5-resolver')) resolverObs(+b.dataset.i);
      else if (b.classList.contains('js-f5-portada')) portada();
    });
    dr.el.addEventListener('change', function (ev) { var t = ev.target; if (t.name && t.name.indexOf('rv-par-') === 0) rev_.eleccion[t.name.slice(7)] = t.value; });
  }
  function cargarRevision() {
    if (!rev_) return;
    H.x_.api('finanzasHojaRevision', { periodo: H.est_.periodo, cuenta_ref: H.est_.cuenta }).then(function (r) {
      if (!rev_) return;
      if (!r || !r.ok) { rev_.dr.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo revisar el mes', texto: (r && r.message) || '' })); return; }
      rev_.d = r.data; pintarRevision();
    });
  }
  function pintarRevision() {
    var v = rev_.d, c = v.cierre, pz = v.puede, ok = v.pasos.filter(function (p) { return p.ok; }).length;
    var pasos = v.pasos.map(function (p) {
      return '<li class="fin5-rv-paso" data-ok="' + p.ok + '"><span class="fin5-rv-paso__ico">' + U.ico(p.ok ? 'check' : 'alerta', 14) + '</span><div><b>' + H.txt(p.titulo) + '</b><small>' + H.txt(p.detalle) + '</small></div>' +
        (!p.ok && p.id !== 'cartola' ? '<button type="button" class="fin5-mini js-rv-ir" data-paso="' + p.id + '">Ir a corregir</button>' : !p.ok ? '<button type="button" class="fin5-mini js-rv-ir" data-paso="cartola">Subir cartola</button>' : '') + '</li>';
    }).join('');
    var par = v.parecidos.map(function (g, k) {
      var elegido = rev_.eleccion[k] || g.sugerido;
      return '<div class="fin5-rv-par"><p class="fin5-rv-par__motivo">' + H.txt(g.motivo) + '</p>' + g.nombres.map(function (n) {
        return '<label class="fin5-rv-op"><input type="radio" name="rv-par-' + k + '" value="' + H.txt(n.nombre) + '"' + (n.nombre === elegido ? ' checked' : '') + (pz.editar ? '' : ' disabled') + '><span>' + H.txt(n.nombre) + '</span><small>' + n.filas + ' fila(s)</small></label>';
      }).join('') + (pz.editar && !H.est_.datos.cerrado ? '<button type="button" class="fin5-mini fin5-mini--acento js-rv-unificar" data-k="' + k + '">Dejar todo con el nombre elegido</button>' : '') + '</div>';
    }).join('');
    var avisos = v.avisos.filter(function (a) { return a.id !== 'nombres'; }).map(function (a) { return '<li><b>' + H.txt(a.titulo) + '</b><small>' + H.txt(a.detalle) + '</small></li>'; }).join('');
    var otros = v.otros_pasos.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>Para cerrar el mes completo también falta: ' + H.txt(v.otros_pasos.join(', ').toLowerCase()) + '. Se ve en «El mes → Cerrar el mes».</span></div>' : '';
    var obs = (c.observaciones || []).length ? '<section class="fin5-rv-sec"><h3>Observaciones</h3><ul class="fin5-rv-obs">' + c.observaciones.map(function (o) {
      return '<li data-resuelta="' + !!o.resuelta + '">' + U.ico(o.resuelta ? 'check' : 'alerta', 13) + '<div>«' + H.txt(o.texto) + '» <small>' + H.txt(o.por) + ' · ' + H.txt(fechaCorta(o.en)) + (o.resuelta ? ' · corregida por ' + H.txt(o.resuelta_por || '') : '') + '</small></div>' +
        (!o.resuelta && pz.enviar ? '<button type="button" class="fin5-mini js-f5-resolver" data-i="' + o.indice + '">Corregido</button>' : '') + '</li>';
    }).join('') + '</ul></section>' : '';
    // Qué puede hacer cada quien: quien anota lo envía a revisión; quien revisa lo devuelve o lo cierra.
    var abiertas = (c.observaciones || []).filter(function (o) { return !o.resuelta; }).length;
    var acciones = '', estadoTxt = '';
    if (c.estado === 'CERRADO') { estadoTxt = 'Cerrado por ' + (c.cerrado_por || '—') + ' el ' + fechaCorta(c.en) + '. Para cambiar algo hay que reabrirlo en «El mes → Cerrar el mes».'; acciones = U.boton({ texto: 'Ver la portada del mes', icono: 'documento', variante: 'primario', clase: 'js-f5-portada' }); }
    else {
      estadoTxt = c.estado === 'EN_REVISION' ? 'En revisión: lo envió ' + ((c.revision && c.revision.enviado_por) || '—') + ' el ' + fechaCorta(c.revision && c.revision.en) + '.' : c.estado === 'OBSERVADO' ? 'Devuelto con observaciones (' + abiertas + ' sin corregir).' : 'Abierto: se puede seguir anotando.';
      // Enviar y cerrar piden el mes completo: mientras falte algo, los botones se ven pero dicen por qué no.
      var listoTodo = v.listo && v.cierre_listo, por = listoTodo ? '' : ' disabled title="Primero completa los pasos de arriba"';
      if (pz.enviar && c.estado !== 'EN_REVISION') acciones += U.boton({ texto: 'Enviar a revisión', icono: 'derivar', variante: listoTodo ? 'primario' : 'secundario', clase: 'js-rv-enviar' }).replace('<button', '<button' + por);
      if (pz.revisar && c.estado === 'EN_REVISION') acciones += U.boton({ texto: 'Devolver con observaciones', icono: 'editar', variante: 'secundario', clase: 'js-rv-observar' });
      if (pz.revisar && (c.estado === 'EN_REVISION' || !c.politica.exige_revision)) acciones += U.boton({ texto: 'Cerrar el mes', icono: 'candado', variante: c.estado === 'EN_REVISION' && listoTodo ? 'primario' : 'secundario', clase: 'js-rv-cerrar' }).replace('<button', '<button' + por);
      if (!listoTodo && acciones) acciones += '<p class="fin2-ayuda fin5-rv-nota">' + U.ico('info', 13) + ' Para enviar o cerrar, primero deja los pasos de arriba en verde' + (v.cierre_faltan.length && v.listo ? ' (falta: ' + H.txt(v.cierre_faltan.map(function (x) { return x.nombre.toLowerCase(); }).join(', ')) + ')' : '') + '.</p>';
    }
    var resumen = v.listo ? '<div class="fin5-rv-res fin5-rv-res--ok">' + U.ico('check', 22) + '<div><b>La planilla de ' + H.txt(v.nombre_mes) + ' está lista.</b><span>' + H.txt(v.cuenta) + ' · los ' + v.pasos.length + ' pasos completos.</span></div></div>'
      : '<div class="fin5-rv-res">' + '<b class="fin5-rv-res__n">' + ok + '/' + v.pasos.length + '</b><div><b>' + (v.pasos.length - ok === 1 ? 'Falta 1 paso' : 'Faltan ' + (v.pasos.length - ok) + ' pasos') + ' para dejarla lista.</b><span>Toca «Ir a corregir» y SIGSO te lleva a las filas.</span></div></div>';
    rev_.dr.cuerpo('<div class="fin5-rv">' + resumen +
      '<section class="fin5-rv-sec"><h3>Pasos</h3><ul class="fin5-rv-pasos">' + pasos + '</ul></section>' +
      (par ? '<section class="fin5-rv-sec"><h3>Un mismo cliente escrito de varias formas</h3><p class="fin2-ayuda">Elige cómo queda el nombre: se cambia en todas sus filas de este mes. Así los saldos por cliente y los informes no lo cuentan como dos clientes distintos.</p>' + par + '</section>' : '') +
      (avisos ? '<section class="fin5-rv-sec"><h3>Para mirar (no impiden cerrar)</h3><ul class="fin5-rv-avisos">' + avisos + '</ul></section>' : '') +
      obs + otros +
      '<section class="fin5-rv-sec fin5-rv-estado"><h3>Estado del mes</h3><p>' + H.txt(estadoTxt) + '</p><p class="fin2-ayuda">' + H.txt(c.politica.texto) + '</p>' + (acciones ? '<div class="fin5-rv-acc">' + acciones + '</div>' : '') + '</section></div>');
  }
  function accionRevision(tipo) {
    var p = H.est_.periodo, fin = function () { cargarRevision(); recargar(null); };
    if (tipo === 'enviar') U.formulario({ titulo: 'Enviar ' + H.mesLargo(p) + ' a revisión', boton: 'Enviar', campos: U.campo('Nota para quien revisa (opcional)', '<input name="nota" class="sx2-input" maxlength="500" placeholder="Por ejemplo: quedó pendiente confirmar el grupo AD">', 'Quien revisa recibe un aviso en la campana de SIGSO.'),
      enviar: function (d) { return H.x_.api('finanzasEnviarRevision', { periodo: p, nota: d.nota }); }, aviso: 'Enviado a revisión.', listo: function () { abrirRevision(); recargar(null); } });
    else if (tipo === 'observar') U.formulario({ titulo: 'Devolver con observaciones', boton: 'Devolver', campos: U.campo('Qué hay que corregir', '<textarea name="observacion" class="sx2-input" rows="3" required></textarea>', 'Quien lo envió recibe un aviso. Mientras haya observaciones sin corregir, el mes no se puede cerrar.'),
      enviar: function (d) { return H.x_.api('finanzasObservarCierre', { periodo: p, observacion: d.observacion }); }, aviso: 'Devuelto con observaciones.', listo: function () { abrirRevision(); recargar(null); } });
    else U.confirmar({ titulo: '¿Cerrar ' + H.mesLargo(p) + '?', texto: 'El mes queda fijo: nadie podrá cambiar su planilla sin reabrirlo con un motivo. Se guarda una versión del informe tal como está.', boton: 'Cerrar el mes' }).then(function (si) {
      if (!si) return;
      H.x_.api('finanzasCerrarMes', { periodo: p }).then(function (r) { if (!r || !r.ok) { H.error(r, 'No se pudo cerrar.'); return; } H.x_.aviso(H.mesLargo(p) + ' quedó cerrado.', 'exito'); fin(); });
    });
  }
  function resolverObs(i) {
    H.x_.api('finanzasResolverObservacion', { periodo: H.est_.periodo, indice: i, respuesta: 'Corregido en la planilla' }).then(function (r) {
      if (!r || !r.ok) { H.error(r, 'No se pudo marcar.'); return; }
      H.mensaje('Observación marcada como corregida'); recargar(null); if (rev_) cargarRevision();
    });
  }
  // Unificar nombres: el elegido queda en todas las filas del mes que usan las otras formas.
  function unificar(k) {
    var g = rev_ && rev_.d.parecidos[k]; if (!g) return;
    var a = rev_.eleccion[k] || g.sugerido, otros = g.nombres.map(function (n) { return n.nombre; }).filter(function (n) { return n !== a; });
    var filas = H.est_.datos.filas.filter(function (f) { return otros.indexOf(H.norm(f.nombre)) !== -1 && f.banco !== 'falta'; });
    if (!filas.length) return;
    U.confirmar({ titulo: '¿Dejar «' + a + '»?', texto: 'Se cambia el nombre de ' + filas.length + ' fila(s) que dicen ' + otros.map(function (o) { return '«' + o + '»'; }).join(', ') + '.', boton: 'Unificar' }).then(function (si) {
      if (!si) return;
      var hechos = 0;
      filas.forEach(function (f) {
        H.encolar(function () {
          return H.x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: { nombre: a } }).then(function (r) {
            if (!r || !r.ok) { H.error(r, 'No se pudo cambiar el nombre.'); return; }
            f.nombre = a; hechos++; if (r.data && r.data.version !== undefined) f.version = r.data.version; H.est_.guardados.push(f.id);
          });
        });
      });
      H.cola_.then(function () { H.mensaje(hechos + ' fila(s) quedaron como «' + a + '»'); delete rev_.eleccion[k]; cargarRevision(); });
    });
  }
  // ---- Recorrido de la primera vez: marca cada parte de la planilla y explica para qué sirve ----------------
  var TOUR_ = [
    ['.fin7-barra', 'La barra de trabajo', 'Cambia de mes con las flechas ‹ › (o toca el nombre del mes para elegir otro), filtra lo pendiente y busca.'],
    ['.fin7-resumen', 'El resumen del mes', 'Como arriba en el Excel: ABONO, ABONO RENTA y el TOTAL, si cuadra con la cartola y lo que falta. «Ver totales y pasos» abre las tarjetas y el camino del mes.'],
    ['.fin4-hoja thead', 'Las columnas y sus «?»', 'Cada columna tiene un «?»: tócalo y explica qué va ahí, cómo se escribe y un ejemplo.'],
    ['.fin4-fila--nueva', 'Aquí se anota', 'Haz clic en la fila nueva y escribe como en Excel: día, nombre, OBS (una letra basta) y monto. Enter guarda y baja.'],
    ['.js-f5-completar', 'Lo que falta, en naranjo', 'En «Estado» lo pendiente sale en naranjo. Tócalo y SIGSO te lleva a la celda que hay que llenar.'],
    ['.fin7-lado-btn', 'Banco y grupos', 'Abre el panel con la cartola, los grupos de fondos y los atajos. Si un grupo tiene dinero por decidir, el botón muestra cuántos.']
  ];
  var tour_ = null;
  function tourVisto() { try { return !!localStorage.getItem('sigso_fin_tour_planilla_2'); } catch (e) { return true; } }
  function tourMarcar() { try { localStorage.setItem('sigso_fin_tour_planilla_2', '1'); } catch (e) { /* sin almacenamiento */ } }
  function tour(forzar) {
    if (tour_ || (!forzar && (tourVisto() || !editable()))) return;
    var pasos = TOUR_.filter(function (t) { var e = H.x_.raiz().querySelector(t[0]); return e && e.getClientRects().length; });
    if (!pasos.length) return;
    var el = document.createElement('div'); el.className = 'fin5-tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Recorrido por la planilla');
    el.innerHTML = '<div class="fin5-tour__foco"></div><div class="fin5-tour__card" tabindex="-1"></div>';
    document.body.appendChild(el);
    tour_ = { el: el, i: 0, pasos: pasos };
    function fin() { tourMarcar(); window.removeEventListener('resize', ubicar); document.removeEventListener('scroll', ubicar, true); document.removeEventListener('keydown', tecla, true); if (el.parentNode) el.parentNode.removeChild(el); tour_ = null; }
    function ubicar() {
      if (!tour_) return;
      var t = H.x_.raiz().querySelector(pasos[tour_.i][0]); if (!t) return;
      var r = t.getBoundingClientRect(), foco = el.querySelector('.fin5-tour__foco'), card = el.querySelector('.fin5-tour__card');
      var alto = Math.min(r.height, window.innerHeight * 0.6);
      foco.style.cssText = 'top:' + (r.top - 6) + 'px;left:' + (r.left - 6) + 'px;width:' + (r.width + 12) + 'px;height:' + (alto + 12) + 'px';
      var cw = Math.min(360, window.innerWidth - 24), ch = card.offsetHeight || 180;
      var top = r.top + alto + 16 + ch < window.innerHeight ? r.top + alto + 16 : Math.max(12, r.top - ch - 16);
      card.style.cssText = 'top:' + top + 'px;left:' + Math.max(12, Math.min(r.left, window.innerWidth - cw - 12)) + 'px;width:' + cw + 'px';
    }
    function mostrar() {
      var p = pasos[tour_.i], t = H.x_.raiz().querySelector(p[0]);
      if (t) t.scrollIntoView({ block: 'center', behavior: 'auto' });
      var card = el.querySelector('.fin5-tour__card');
      card.innerHTML = '<small class="fin5-tour__n">Paso ' + (tour_.i + 1) + ' de ' + pasos.length + '</small><b>' + H.txt(p[1]) + '</b><p>' + H.txt(p[2]) + '</p>' +
        '<div class="fin5-tour__acc"><button type="button" class="sx2-enlace js-tour-fin">Saltar</button><span></span>' +
        (tour_.i ? '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-tour-ant">Anterior</button>' : '') +
        '<button type="button" class="sx2-boton sx2-boton--primario sx2-boton--sm js-tour-sig">' + (tour_.i === pasos.length - 1 ? 'Listo' : 'Siguiente') + '</button></div>';
      requestAnimationFrame(ubicar);
      var sig = card.querySelector('.js-tour-sig'); if (sig) sig.focus();
    }
    function tecla(ev) { if (ev.key === 'Escape') { ev.stopPropagation(); fin(); } else if (ev.key === 'ArrowRight') { ev.stopPropagation(); ev.preventDefault(); avanzar(1); } else if (ev.key === 'ArrowLeft') { ev.stopPropagation(); ev.preventDefault(); avanzar(-1); } }
    function avanzar(n) { var j = tour_.i + n; if (j >= pasos.length) { fin(); return; } if (j < 0) return; tour_.i = j; mostrar(); }
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-tour-fin')) fin(); else if (b.classList.contains('js-tour-sig')) avanzar(1); else if (b.classList.contains('js-tour-ant')) avanzar(-1);
    });
    window.addEventListener('resize', ubicar);
    document.addEventListener('scroll', ubicar, true);
    document.addEventListener('keydown', tecla, true);
    mostrar();
  }

  // Lo que usan las otras piezas.
  H.FILTROS = FILTROS;
  H.abrirLado = abrirLado;
  H.abrirRevision = abrirRevision;
  H.bancoHtml = bancoHtml;
  H.caminoHtml = caminoHtml;
  H.caminoPasos = caminoPasos;
  H.celebrar = celebrar;
  H.cuerpoPlanilla = cuerpoPlanilla;
  H.editable = editable;
  H.faltaDe = faltaDe;
  H.gruposAbiertos = gruposAbiertos;
  H.guiaHtml = guiaHtml;
  H.irPaso = irPaso;
  H.kpisHtml = kpisHtml;
  H.resumenHtml = resumenHtml;
  H.lineas = lineas;
  H.miniHtml = miniHtml;
  H.observarResumen = observarResumen;
  H.pasaFiltro = pasaFiltro;
  H.portada = portada;
  H.recargar = recargar;
  H.resolverObs = resolverObs;
  H.tour = tour;
  H.ver = ver;
})();
