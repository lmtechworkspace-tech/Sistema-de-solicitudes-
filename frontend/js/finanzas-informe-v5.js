/**
 * finanzas-informe-v5.js — Informes de Finanzas (v5, 22-10-2026; backend/logica/finanzasInformes.js).
 *
 * Convierte la planilla en información. Dos modos:
 *   - Un mes: lo que pasó en una frase, cifras clave con su comparación y tendencia, comentarios automáticos (lo
 *     crítico primero), el recorrido del banco (saldo inicial → saldo final), gastos por plan, honorarios por cliente,
 *     fondos de clientes, cobranza y la verificación de lo anotado contra la cartola.
 *   - Comparar períodos: un rango de meses con el gráfico mes a mes, la tabla comparativa, tendencias, el mapa de
 *     gastos por plan, los clientes que más aportan y la evolución de la caja.
 * Cada cifra tiene «¿Cómo se calculó?»: qué es, la fórmula con los números reales y las filas de la planilla que la
 * componen (y desde ahí, ir a la planilla).
 */
(function () {
  'use strict';

  var U = UIv2;
  var x_ = null;
  var est_ = { modo: 'mes', mes: '', desde: '', hasta: '', empresa: '', datos: null };
  var MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  // ---- formatos ----------------------------------------------------------------------------------------
  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function plata(n, cero) { var v = Math.round(Number(n) || 0); if (!v && cero !== undefined) return cero; return (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('es-CL'); }
  // $8,1 M / $950 mil: para gráficos y frases (el monto exacto siempre está a un clic).
  function corta(n) {
    var v = Math.round(Number(n) || 0), a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return s + '$' + (a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: a >= 1e8 ? 0 : 1 }) + ' M';
    if (a >= 1e3) return s + '$' + Math.round(a / 1e3).toLocaleString('es-CL') + ' mil';
    return s + '$' + a;
  }
  function pct(v) { return v === null || v === undefined || isNaN(v) ? '—' : (Math.round(v * 10) / 10).toLocaleString('es-CL') + ' %'; }
  function mesLargo(p) { var a = String(p || '').split('-'); return a.length === 2 ? MESES_[Number(a[1]) - 1] + ' ' + a[0] : p; }
  function mesCorto(p) { var a = String(p || '').split('-'); return a.length === 2 ? MESES_[Number(a[1]) - 1].slice(0, 3) + ' ' + a[0].slice(2) : p; }
  function mesNombre(p) { return MESES_[Number(String(p).slice(5, 7)) - 1] || p; }
  function mesMas(p, n) { var a = String(p).split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  function diaMes(iso) { var a = String(iso || '').split('-'); return a.length === 3 ? a[2] + '-' + a[1] : ''; }
  function hoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
  function variacion(a, b) { if (b === null || b === undefined) return null; if (!b) return a ? { dif: a, pct: null } : { dif: 0, pct: 0 }; return { dif: a - b, pct: (a - b) / Math.abs(b) * 100 }; }
  /** De qué cuentas habla el informe: «todo el grupo» confundía cuando solo hay una cuenta cargada (28-12-2026). */
  function alcance(d) {
    var l = d.cuentas || [];
    if (!l.length) return d.empresa || 'todas las cuentas cargadas';
    if (l.length === 1) return l[0].empresa + ' · ' + l[0].nombre;
    var emp = l.map(function (c) { return c.empresa; }).filter(function (e, i, a) { return a.indexOf(e) === i; });
    return emp.length === 1 ? emp[0] + ' · ' + l.length + ' cuentas' : l.length + ' cuentas de ' + emp.length + ' empresas';
  }
  function reducido() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  // ---- qué es cada cifra y cómo se calcula (lenguaje claro) ------------------------------------------------
  var DEF = {
    honorarios: { t: 'Honorarios', ico: 'dinero', que: 'El dinero que la empresa ganó por sus servicios.', como: 'Suma de las filas con OBS ABONO o ABONO RENTA que entraron al banco, más lo que sobró de un grupo de fondos y se decidió cobrar como honorario. No cuenta lo que se clasificó como préstamo, traspaso o fondo de un cliente, aunque la planilla diga ABONO.', f: { c: ['hon', 'hon_grupo'] }, bueno: 'sube' },
    gastos: { t: 'Gastos', ico: 'recibo', que: 'Lo que la empresa pagó para funcionar: sueldos, arriendo, servicios, impuestos propios…', como: 'Suma de las filas con OBS ABONO que salieron del banco, agrupadas por su plan de cuenta. No cuenta los préstamos a empresas del grupo, los traspasos entre cuentas ni lo pagado por cuenta de un cliente.', f: { c: ['gas'] }, bueno: 'baja' },
    resultado: { t: 'Resultado', ico: 'tendencia', que: 'Lo que queda después de pagar los gastos con los honorarios. Si es negativo, el mes costó más de lo que dejó.', como: 'Honorarios − gastos, según cómo está clasificado cada movimiento: la plata que va y viene entre empresas del grupo o entre cuentas propias no es resultado. Abajo se ve también el resultado «según planilla» (ABONO + ABONO RENTA, como el Excel), para compararlo.', f: { c: ['hon', 'hon_grupo', 'gas'] }, bueno: 'sube' },
    margen: { t: 'Margen', ico: 'dona', que: 'De cada $100 de honorarios, cuántos quedan después de pagar los gastos.', como: 'Resultado ÷ honorarios × 100.', f: { c: ['hon', 'hon_grupo', 'gas'] }, bueno: 'sube' },
    caja_libre: { t: 'Caja libre', ico: 'caja', que: 'El dinero del banco que de verdad es de la empresa (descontando la de los clientes).', como: 'Saldo final de la cartola + lo de ese mes que el banco registró después del cierre (lo del día 30 suele salir el 1) − lo que los clientes tienen a su favor (fondos que mandaron y todavía no se usan). Solo se calcula con la cartola de todas las cuentas.', f: null, bueno: 'sube' },
    custodia: { t: 'Fondos de clientes', ico: 'equipo', que: 'Dinero de clientes que está en la cuenta para pagar sus obligaciones (imposiciones, IVA…). No es de la empresa.', como: 'Por cliente, acumulado: lo que mandó − lo que se pagó por él − lo que sobró y se cobró como honorario. Se suman los saldos a favor.', f: { c: ['fon_rec', 'fon_pag'] }, bueno: null },
    meses_caja: { t: 'Meses de caja', ico: 'calendario', que: 'Cuántos meses de gastos se podrían pagar solo con la caja libre.', como: 'Caja libre ÷ gasto promedio de los últimos 3 meses.', f: null, bueno: 'sube' },
    verificado: { t: 'Verificado con la cartola', ico: 'check', que: 'Qué parte de lo anotado ya confirmó el banco. Con menos de 100 %, las cifras son provisorias.', como: 'Filas que coinciden con un movimiento de la cartola (mismo monto, hasta 3 días de diferencia) ÷ filas del mes.', f: { b: ['falta', 'esperando'] }, bueno: 'sube' },
    por_cobrar: { t: 'Por cobrar', ico: 'reloj', que: 'Facturas emitidas que todavía no se pagan. Un mes terminado se mira a su último día; el mes en curso, a hoy.', como: 'Total de cada factura − lo pagado según la planilla (columna N° factura) o lo aplicado en Cobranza − notas de crédito.', f: null, bueno: 'baja' },
    recurrentes: { t: 'Honorarios mensuales', ico: 'tendencia', que: 'Los honorarios que se repiten todos los meses (igualas). Dan estabilidad.', como: 'Honorarios con plan «Servicio Mensual» (incluido lo cobrado de los grupos) ÷ honorarios del mes.', f: { c: ['hon', 'hon_grupo'] }, bueno: 'sube' },
    gastos_fijos: { t: 'Gastos fijos', ico: 'candado', que: 'Gastos que se pagan todos los meses aunque baje el trabajo: sueldos, arriendo, sistemas, servicios básicos.', como: 'Gastos cuyo plan de cuenta es Sueldos, Arriendo, Servidores y Sistemas, Cuentas Básicas, Internet o Patente. Es una estimación por el nombre del plan.', f: { c: ['gas'] }, bueno: null },
    fondos: { t: 'Movimiento de fondos de clientes', ico: 'equipo', que: 'Dinero de clientes que entró y que se pagó por ellos. Va aparte de honorarios y gastos.', como: 'Filas con OBS IVA, IMPOSICIONES, SALDO o PENDIENTE, y todas las filas que están en un grupo.', f: { c: ['fon_rec', 'fon_pag'] }, bueno: null }
  };
  var CAT_ = { hon: 'Honorario', hon_grupo: 'Honorario (sobrante de grupo)', gas: 'Gasto', fon_rec: 'Fondos recibidos', fon_pag: 'Pagado por clientes', favor: 'A favor del cliente', pend: 'Grupo abierto', tra: 'Traspaso / préstamo', sin: 'Sin completar' };
  var NIVEL_ = { critico: ['Crítico', 'alerta'], alerta: ['Atención', 'alerta'], ok: ['Bien', 'check'], info: ['Para saber', 'info'] };

  // =====================================================================================
  //  Carga
  // =====================================================================================
  function ver(x) {
    x_ = x; enlazar();
    var c = x.contexto();
    est_.modo = c.informe_modo || est_.modo;
    est_.mes = c.informe_mes || est_.mes;
    est_.desde = c.informe_desde || est_.desde;
    est_.hasta = c.informe_hasta || est_.hasta;
    est_.empresa = c.informe_empresa !== undefined ? c.informe_empresa : est_.empresa;
    pedir();
  }
  function cuerpo() { var r = x_ && x_.raiz(); return r ? r.querySelector('.fin5[data-vista="informe"]') : null; }
  function pedir() {
    var x = x_, t = x.turno();
    var c = cuerpo();
    if (c) c.classList.add('fin5-cargando'); else x.pagina(x.cab('informe') + U.esqueleto('kpis', 6));
    var data = est_.modo === 'rango' ? { desde: est_.desde, hasta: est_.hasta, empresa: est_.empresa } : { desde: est_.mes, hasta: est_.mes, empresa: est_.empresa };
    x.api('finanzasInforme', data).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) {
        if (r && !r.boveda_cerrada) x.pagina(x.cab('informe') + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo armar el informe', texto: (r && r.message) || '', accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>' }) }));
        return;
      }
      var d = r.data;
      est_.datos = d;
      if (est_.modo === 'mes') est_.mes = d.hasta; else { est_.desde = d.desde; est_.hasta = d.hasta; }
      x.contexto({ informe_modo: est_.modo, informe_mes: est_.mes, informe_desde: est_.desde, informe_hasta: est_.hasta, informe_empresa: est_.empresa });
      pintar();
    });
  }

  // =====================================================================================
  //  Pintar
  // =====================================================================================
  function pintar() {
    var d = est_.datos, x = x_;
    // E4 (09-12-2026): FLUJO y Descargar dejaron de ser pestañas; el PDF para gerencia es esta misma página impresa.
    var acciones = U.boton({ texto: 'FLUJO mes a mes', icono: 'tabla', sm: true, variante: 'secundario', clase: 'js-inf-boton', datos: { v: 'flujo' } }) +
      U.boton({ texto: 'Descargar', icono: 'descargar', sm: true, variante: 'secundario', clase: 'js-inf-boton', datos: { v: 'exportar' } }) +
      U.boton({ texto: 'PDF para gerencia', icono: 'imprimir', sm: true, variante: 'primario', clase: 'js-inf-imprimir' });
    var interior = barra(d) + calidad(d) + (est_.modo === 'rango' ? vistaRango(d) : vistaMes(d)) + metodo();
    var c = cuerpo();
    if (c) { c.setAttribute('data-quieto', '1'); c.innerHTML = interior; c.classList.remove('fin5-cargando'); }
    else x.pagina(x.cab('informe', acciones) + '<div class="sx2-pagina__cuerpo fin4 fin5 fin5-inf" data-vista="informe">' + interior + '</div>');
    x.aplicarCapacidades(x.raiz());
    crecer(cuerpo());
    if (est_.modo === 'mes') presupuesto();
  }
  // Las barras crecen al aparecer (y no si se pidió reducir el movimiento).
  function crecer(raiz) {
    if (!raiz) return;
    var els = raiz.querySelectorAll('[data-alto],[data-ancho]');
    var red = reducido();
    Array.prototype.forEach.call(els, function (el) { if (red) aplicar(el); });
    if (red) return;
    requestAnimationFrame(function () { requestAnimationFrame(function () { Array.prototype.forEach.call(els, aplicar); }); });
    function aplicar(el) { if (el.hasAttribute('data-alto')) el.style.height = el.getAttribute('data-alto') + '%'; if (el.hasAttribute('data-ancho')) el.style.width = el.getAttribute('data-ancho') + '%'; }
  }

  function barra(d) {
    var disp = (d.disponibles || []).slice();
    if (disp.indexOf(hoy().slice(0, 7)) === -1) disp.push(hoy().slice(0, 7));
    disp.sort();
    // Todos los meses entre el primero con datos (o el elegido) y hoy, del más nuevo al más antiguo.
    var desdeOp = [disp[0], d.desde].sort()[0], hastaOp = [disp[disp.length - 1], d.hasta].sort()[1], ops = [];
    for (var q = hastaOp; q >= desdeOp && ops.length < 120; q = mesMas(q, -1)) ops.push(q);
    var sel = function (clase, actual, etq) { return '<label class="fin5-select">' + U.ico('calendario', 15) + '<select class="' + clase + '" aria-label="' + txt(etq) + '">' + ops.map(function (m) { return '<option value="' + m + '"' + (m === actual ? ' selected' : '') + '>' + txt(mesLargo(m)) + '</option>'; }).join('') + '</select></label>'; };
    var ultimo = disp[disp.length - 1];
    var presets = [['3', 'Últimos 3'], ['6', 'Últimos 6'], ['12', 'Últimos 12'], ['anio', 'Este año']];
    return '<div class="fin5-barra fin5-entra fin5-no-imprimir" style="--i:0">' +
      U.segmento([{ id: 'mes', texto: 'Un mes', icono: 'calendario' }, { id: 'rango', texto: 'Comparar períodos', icono: 'grafico' }], est_.modo, 'js-inf-modo') +
      (est_.modo === 'mes'
        ? '<div class="fin5-inf-nav"><button type="button" class="fin5-mini js-inf-mes" data-p="' + mesMas(d.hasta, -1) + '" title="Mes anterior">‹</button>' + sel('js-inf-sel-mes', d.hasta, 'Mes') +
          '<button type="button" class="fin5-mini js-inf-mes" data-p="' + mesMas(d.hasta, 1) + '" title="Mes siguiente"' + (d.hasta >= ultimo ? ' disabled' : '') + '>›</button></div>'
        : '<div class="fin5-inf-nav"><span class="fin5-inf-etq">Desde</span>' + sel('js-inf-desde', d.desde, 'Desde') + '<span class="fin5-inf-etq">hasta</span>' + sel('js-inf-hasta', d.hasta, 'Hasta') + '</div>' +
          '<div class="fin5-chips">' + presets.map(function (p) { return '<button type="button" class="fin5-chip js-inf-preset" data-p="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>') +
      (d.empresas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-inf-empresa" aria-label="Empresa"><option value="">Todo el grupo</option>' + d.empresas.map(function (e) { return '<option' + (e === d.empresa ? ' selected' : '') + '>' + txt(e) + '</option>'; }).join('') + '</select></label>' : '') +
    '</div>';
  }

  function lista(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; }
  // Lo que falta y ya se revisó: a la vista en la pantalla y en el PDF, con quién y cuándo (28-12-2026).
  function constancias(cons) {
    if (!cons.length) return '';
    return '<section class="fin5-inf-constancias fin5-entra" style="--i:1" aria-label="Constancias"><b>Constancias del informe</b><ul>' + cons.map(function (f, i) {
      return '<li><b>' + txt(f.plan) + '</b> no aparece en ' + txt(lista(f.meses.map(mesLargo))) + '. ' + txt(f.motivo) + ' <span class="fin5-tenue">' + txt(f.por) + ', ' + txt(String(f.en || '').slice(0, 10).split('-').reverse().join('-')) + '</span> <button type="button" class="sx2-enlace fin5-no-imprimir js-inf-sinconstancia" data-cap="CIERRE" data-i="' + i + '">Quitar</button></li>';
    }).join('') + '</ul></section>';
  }
  function pedirConstancia(f, quitar) {
    U.formulario({ titulo: (quitar ? 'Quitar la constancia de ' : 'Constancia de ') + f.plan, boton: quitar ? 'Quitar' : 'Dejar constancia',
      campos: U.campo(quitar ? 'Por qué se quita' : 'Qué se revisó', '<textarea name="motivo" class="sx2-input" rows="3" required minlength="10" maxlength="300"></textarea>', 'Meses: ' + lista(f.meses.map(mesLargo)) + '. No cambia ninguna cifra: queda en el informe y en el PDF con tu nombre y la fecha.'),
      enviar: function (v) { return x_.api('finanzasConstanciaGasto', { plan: f.plan, meses: f.meses, motivo: v.motivo, quitar: !!quitar }); },
      aviso: quitar ? 'Constancia quitada.' : 'Constancia guardada.', listo: pedir });
  }
  function calidad(d) {
    var cons = d.gastos_constancia || [];
    var q = d.calidad, ok = q.estado === 'COMPLETO', mm = est_.modo === 'mes' ? mesDe(d, d.hasta) : null;
    var verif = mm && mm.n_filas && mm.verificado !== null && mm.verificado !== undefined ? ' · ' + pct(mm.verificado) + ' verificado con la cartola' : '';
    // E4: una línea; las razones de «provisorio» quedan plegadas.
    return '<div class="fin5-inf-calidad fin7-calidad fin5-inf-calidad--' + (ok ? 'ok' : 'prov') + ' fin5-entra" style="--i:1">' + U.ico(ok ? 'check' : 'info', 16) +
      (ok ? '<span><b>Informe completo</b>' + txt(verif) + '. Todo lo anotado coincide con el banco.' + (cons.length ? ' Con ' + cons.length + (cons.length === 1 ? ' constancia.' : ' constancias.') : '') + '</span>'
        : '<details><summary><b>Informe provisorio</b>' + txt(verif) + ' · las cifras pueden cambiar (' + q.razones.length + ' pendiente' + (q.razones.length === 1 ? '' : 's') + ')</summary><ul>' +
          q.razones.slice(0, 8).map(function (r) { return '<li>' + txt(r) + '</li>'; }).join('') + (q.razones.length > 8 ? '<li>y ' + (q.razones.length - 8) + ' más</li>' : '') + '</ul>' +
          (d.gastos_faltan || []).map(function (f, i) { return '<button type="button" class="sx2-enlace fin5-no-imprimir js-inf-constancia" data-cap="CIERRE" data-i="' + i + '">Ya se revisó «' + txt(f.plan) + '»: dejar constancia</button>'; }).join(' ') + '</details>') + '</div>' + constancias(cons);
  }
  // ---- piezas comunes ---------------------------------------------------------------------------------------
  function conDatos(m) { return !!(m && (m.honorarios || m.gastos)); }
  function serieDe(d, k, hasta) { return d.meses.filter(function (m) { return m.periodo <= hasta; }).slice(-6).map(function (m) { return conDatos(m) ? m[k] : null; }); }
  // desdeCero: para comparar montos de un cliente; sin eso, $2,38 M → $2,46 M se dibuja como un salto.
  function sparkline(vals, tono, desdeCero) {
    var v = vals.filter(function (n) { return n !== null && n !== undefined; });
    if (v.length < 2) return '';
    if (desdeCero) v = v.concat([0]);
    var min = Math.min.apply(null, v), max = Math.max.apply(null, v), r = max - min || 1, W = 100, H = 28;
    var pts = vals.map(function (n, i) { return n === null || n === undefined ? null : [(i / (vals.length - 1)) * W, H - 3 - ((n - min) / r) * (H - 6)]; }).filter(Boolean);
    var ult = pts[pts.length - 1];
    return '<svg class="fin5-spark fin5-spark--' + (tono || 'acento') + '" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" vector-effect="non-scaling-stroke"/><circle cx="' + ult[0].toFixed(1) + '" cy="' + ult[1].toFixed(1) + '" r="2.4"/></svg>';
  }
  function delta(v, bueno, unidad) {
    if (!v) return '<span class="fin5-inf-delta fin5-inf-delta--neutro">sin mes anterior</span>';
    if (v.pct === null) return '<span class="fin5-inf-delta fin5-inf-delta--neutro">nuevo</span>';
    var sube = v.dif > 0, cero = Math.abs(v.pct) < 0.5;
    var tono = cero || !bueno ? 'neutro' : (sube === (bueno === 'sube') ? 'bien' : 'mal');
    return '<span class="fin5-inf-delta fin5-inf-delta--' + tono + '">' + (cero ? '= ' : sube ? '▲ ' : '▼ ') + (unidad === 'plata' ? corta(Math.abs(v.dif)) : unidad === 'pp' ? Math.abs(Math.round(v.dif * 10) / 10) + ' pts' : Math.abs(Math.round(v.pct)) + ' %') + ' <small>vs mes anterior</small></span>';
  }
  function kpi(clave, valor, o, i) {
    o = o || {};
    var D = DEF[clave] || { t: clave, ico: 'dinero' };
    var v = valor === null || valor === undefined ? '<span class="fin5-tenue">—</span>' : o.fmt === 'pct' ? pct(valor) : o.fmt === 'n' ? (Math.round(valor * 10) / 10).toLocaleString('es-CL') : plata(valor);
    return '<button type="button" class="fin5-kpi fin5-kpi--' + (o.tono || 'neutro') + ' fin5-inf-kpi fin5-entra js-inf-explicar" data-k="' + clave + '" style="--i:' + (i || 0) + '" title="¿Cómo se calculó?">' +
      '<div class="fin5-kpi__cab"><span class="fin5-kpi__ico">' + U.ico(D.ico, 16) + '</span><span class="fin5-kpi__t">' + txt(o.t || D.t) + '</span><span class="fin5-inf-q" aria-hidden="true">?</span></div>' +
      '<b class="fin5-kpi__v' + (typeof valor === 'number' && valor < 0 && o.fmt !== 'pct' ? ' fin2-neg' : '') + '">' + v + '</b>' +
      (o.delta !== undefined ? delta(o.delta, D.bueno, o.unidad) : '') +
      (o.sub ? '<small class="fin5-kpi__sub">' + txt(o.sub) + '</small>' : '') + (o.serie ? sparkline(o.serie, o.tono === 'acento' ? 'blanco' : o.tono) : '') + '</button>';
  }
  function seccion(titulo, sub, cuerpoHtml, i, clase) {
    return '<section class="fin5-card fin5-inf-sec fin5-entra' + (clase ? ' ' + clase : '') + '" style="--i:' + (i || 0) + '"><header class="fin5-card__cab"><div><h2>' + txt(titulo) + '</h2>' + (sub ? '<p class="fin5-inf-sub">' + sub + '</p>' : '') + '</div></header>' + cuerpoHtml + '</section>';
  }
  // Barras horizontales: cada una abre las filas que la componen.
  function barrasH(lista, total, filtroDe, tono, opts) {
    opts = opts || {};
    if (!lista.length) return '<p class="fin5-nota">' + txt(opts.vacio || 'Sin datos en el período.') + '</p>';
    var max = Math.max.apply(null, lista.map(function (x) { return Math.abs(x.v); }).concat([1]));
    return '<ol class="fin5-inf-barras">' + lista.map(function (x, i) {
      var p = total ? Math.abs(x.v) / total * 100 : 0;
      return '<li><button type="button" class="fin5-inf-barra js-inf-filas" data-f="' + txt(JSON.stringify(filtroDe(x))) + '" data-t="' + txt(x.k) + '" style="--i:' + i + '">' +
        '<span class="fin5-inf-barra__k">' + txt(x.k) + (x.sub ? '<small>' + x.sub + '</small>' : '') + '</span>' +
        '<span class="fin5-inf-barra__pista"><span class="fin5-inf-barra__lleno fin5-inf-barra__lleno--' + (tono || 'acento') + '" data-ancho="' + (Math.abs(x.v) / max * 100).toFixed(1) + '"></span></span>' +
        '<span class="fin5-inf-barra__v">' + plata(x.v) + (total ? '<small>' + pct(p) + '</small>' : '') + '</span></button></li>';
    }).join('') + '</ol>';
  }
  function topObj(o, n) { return Object.keys(o || {}).map(function (k) { return { k: k, v: o[k] }; }).filter(function (x) { return x.v; }).sort(function (a, b) { return b.v - a.v; }).slice(0, n || 99); }
  function comentarios(lista, i) {
    if (!lista.length) return '';
    return seccion('Lo que dicen los datos', 'Comentarios automáticos, lo más importante primero. Cada uno explica cómo se llegó a esa conclusión.',
      '<div class="fin5-inf-coms">' + lista.map(function (c, k) {
        var n = NIVEL_[c.nivel] || NIVEL_.info;
        var accion = c.filtro && (c.filtro.c || c.filtro.b) ? '<button type="button" class="sx2-enlace js-inf-filas" data-f="' + txt(JSON.stringify(c.filtro)) + '" data-t="' + txt(c.titulo) + '">Ver las filas</button>'
          : c.filtro && c.filtro.vista ? '<button type="button" class="sx2-enlace js-inf-ir" data-v="' + (c.filtro.vista === 'clientes' ? 'saldos' : 'cobros') + '">Abrir ' + (c.filtro.vista === 'clientes' ? 'Saldo por cliente' : 'Cobranza') + '</button>' : '';
        return '<article class="fin5-inf-com fin5-inf-com--' + c.nivel + '" style="--i:' + k + '"><span class="fin5-inf-com__ico">' + U.ico(n[1], 16) + '</span><div class="fin5-inf-com__txt">' +
          '<span class="fin5-inf-com__nivel">' + n[0] + '</span><h3>' + txt(c.titulo) + '</h3><p>' + txt(c.texto) + '</p>' +
          '<details><summary>¿Cómo se llegó a esto?</summary><p>' + txt(c.como) + '</p>' + accion + '</details></div></article>';
      }).join('') + '</div>', i);
  }

  // =====================================================================================
  //  Un mes
  // =====================================================================================
  function vistaMes(d) {
    var P = d.hasta, m = mesDe(d, P), a = mesDe(d, mesMas(P, -1));
    if (!m || !m.n_filas) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('grafico', 26) + '</span><h3>' + txt(mesLargo(P)) + ' no tiene movimientos</h3><p>Elige otro mes o anota los movimientos en la planilla: el informe se arma solo con lo que hay ahí.</p></div>';
    var av = conDatos(a) ? a : null;
    var html = '';
    html += heroMes(d, m, av);
    html += '<section class="fin5-kpis fin5-inf-kpis" aria-label="Cifras clave">' +
      kpi('honorarios', m.honorarios, { tono: 'ok', delta: av ? variacion(m.honorarios, av.honorarios) : null, serie: serieDe(d, 'honorarios', P), sub: pct(m.honorarios ? m.recurrentes / m.honorarios * 100 : null) + ' mensuales' }, 1) +
      kpi('gastos', m.gastos, { tono: 'critico', delta: av ? variacion(m.gastos, av.gastos) : null, serie: serieDe(d, 'gastos', P), sub: pct(m.gastos ? m.gastos_fijos / m.gastos * 100 : null) + ' fijos' }, 2) +
      kpi('resultado', m.resultado, { tono: 'acento', delta: av ? variacion(m.resultado, av.resultado) : null, serie: serieDe(d, 'resultado', P), sub: 'margen ' + pct(m.margen) + (m.planilla && Math.round(m.planilla.resultado) !== Math.round(m.resultado) ? ' · según planilla ' + corta(m.planilla.resultado) : '') }, 3) +
      kpi('caja_libre', m.caja_libre, { tono: m.caja_libre !== null && m.caja_libre < 0 ? 'critico' : 'info', delta: av && av.caja_libre !== null && m.caja_libre !== null ? variacion(m.caja_libre, av.caja_libre) : undefined, unidad: 'plata', sub: m.caja_libre === null ? 'falta la cartola' : (m.caja_libre <= 0 ? 'sin caja propia al cierre' : m.meses_caja !== null ? 'alcanza para ' + (m.meses_caja < 0.1 ? 'menos de 0,1' : m.meses_caja.toLocaleString('es-CL')) + ' meses de gastos' : '') }, 4) +
    '</section>';
    html += tablero(d.tablero, 5);
    html += revisar(d.comentarios, 5);
    var nG = topObj(m.gas_plan).length, nH = topObj(m.hon_cliente).length;
    html += '<div class="fin5-inf-grid">' +
      seccion('En qué se gastó', 'Toca una barra para ver sus filas.', gastosBarras(m, av, 5) + (nG > 5 ? '<button type="button" class="sx2-enlace fin5-no-imprimir js-inf-todos" data-q="gastos">Ver los ' + nG + ' planes</button>' : ''), 6) +
      seccion('Quién generó los ingresos', concentracion(m), honorariosBarras(m, 5) + otrosIngresos(m) + (nH > 5 ? '<button type="button" class="sx2-enlace fin5-no-imprimir js-inf-todos" data-q="honorarios">Ver los ' + nH + ' clientes</button>' : ''), 7) +
    '</div>';
    html += rentabilidad(d.rentabilidad, 8);
    html += '<section class="fin5-card fin5-inf-sec fin7-ppto js-inf-ppto fin5-entra" style="--i:8" aria-busy="true"><header class="fin5-card__cab"><div><h2>Presupuesto del mes</h2><p class="fin5-inf-sub">Cargando…</p></div></header></section>';
    html += masDetalle(d, m, P);
    return html;
  }
  function gastosBarras(m, av, n) { return barrasH(topObj(m.gas_plan, n).map(function (x) { return conDelta(x, av && av.gas_plan, true); }), m.gastos, function (x) { return { c: ['gas'], pl: x.k }; }, 'critico', { vacio: 'Sin gastos anotados.' }); }
  function otrosIngresos(m) {
    var l = topObj(m.ing_otros || {}, 4);
    return l.length ? '<p class="fin5-nota">Fuera de la lista porque no son clientes: ' + l.map(function (x) { return txt(x.k || 'Sin nombre') + ' ' + plata(x.v); }).join(', ') + '. Sí suman en los honorarios del mes.</p>' : '';
  }
  function honorariosBarras(m, n) { return barrasH(topObj(m.hon_cliente, n), m.honorarios, function (x) { return { c: ['hon', 'hon_grupo'], n: x.k }; }, 'ok', { vacio: 'Sin honorarios anotados.' }); }
  // B4 (15-12-2026): siete indicadores para decidir, cada uno con su semáforo, lo que dice y qué hacer.
  var NIV_TAB_ = { ok: 'Bien', alerta: 'Atención', critico: 'Crítico', info: 'Ojo' };
  function valorTab(x) {
    if (x.valor === null || x.valor === undefined) return '—';
    if (x.formato === 'plata') return corta(x.valor);
    if (x.formato === 'pct') return pct(x.valor);
    if (x.formato === 'meses') return (Math.round(x.valor * 10) / 10).toLocaleString('es-CL') + ' meses';
    if (x.formato === 'dias') return x.valor + ' días';
    return Number(x.valor).toLocaleString('es-CL');
  }
  function tablero(lista, i) {
    if (!lista || !lista.length) return '';
    var lis = function (l) { return '<ul>' + l.map(function (y) { return '<li><span title="' + txt(y.nombre) + '">' + txt(y.nombre) + (y.nota ? ' <small class="fin5-tenue">' + txt(y.nota) + '</small>' : '') + '</span><b>' + plata(y.monto) + '</b></li>'; }).join('') + '</ul>'; };
    return '<section class="fin5-card fin5-inf-sec fin5-entra" style="--i:' + i + '" aria-label="Para decidir"><header class="fin5-card__cab"><div><h2>Para decidir</h2><p class="fin5-inf-sub">Cada indicador dice cómo está, qué significa y qué hacer.</p></div></header><div class="fin8-tab">' +
      lista.map(function (x) {
        return '<article class="fin8-ind fin8-ind--' + x.nivel + '"><div class="fin8-ind__cab"><span>' + txt(x.titulo) + '</span><span class="fin8-ind__nivel">' + (NIV_TAB_[x.nivel] || '') + '</span></div>' +
          '<div class="fin8-ind__v">' + txt(valorTab(x)) + '</div>' + (x.extra ? '<div class="fin8-ind__extra">' + txt(x.extra) + '</div>' : '') +
          '<p>' + txt(x.lectura) + '</p>' + (x.accion && x.accion !== 'Sin acción.' ? '<div class="fin8-ind__acc"><b>Qué hacer:</b> ' + txt(x.accion) + '</div>' : '') +
          (x.detalle && x.detalle.length ? '<details><summary>Ver ' + x.detalle.length + '</summary>' + lis(x.detalle) + '</details>' : '') +
          (x.nuevos && x.nuevos.length ? '<details><summary>Nuevos (' + x.nuevos.length + ')</summary>' + lis(x.nuevos) + '</details>' : '') +
        '</article>';
      }).join('') + '</div></section>';
  }
  // B5 (15-12-2026): cuánto deja cada cliente frente al trabajo que da (pagos hechos por su cuenta), para revisar precios.
  var EST_RENT_ = { SIN_HONORARIO: ['Sin honorario', 'critico'], BAJO: ['Cobra poco', 'alerta'], NORMAL: ['Normal', 'ok'], ALTO: ['Rinde bien', 'info'], POCOS_PAGOS: ['Pocos pagos', 'neutro'], SIN_FONDOS: ['Solo honorarios', 'neutro'] };
  function rentabilidad(R, i) {
    if (!R || !R.clientes || !R.clientes.length) return '';
    var fila = function (c) {
      var e = EST_RENT_[c.estado] || ['', 'neutro'];
      return '<tr><td>' + txt(c.cliente) + '<br>' + U.badge(e[0], e[1]) + '</td><td class="fin4-n">' + (c.pagos ? String(c.pagos_mes).replace('.', ',') : '—') + '</td><td class="fin4-n">' + plata(c.mensual) + '</td><td class="fin4-n">' + (c.por_pago === null ? '—' : plata(c.por_pago)) + '</td>' +
        '<td class="fin4-n">' + (c.diferencia_mensual ? '<b class="fin2-pos">+' + plata(c.diferencia_mensual) + '</b>' : '—') + '</td></tr>';
    };
    var cab = '<thead><tr><th>Cliente</th><th class="fin4-n">Pagos al mes</th><th class="fin4-n">Honorario al mes</th><th class="fin4-n">Por pago</th><th class="fin4-n">Para llegar al promedio</th></tr></thead>';
    var bajos = R.clientes.filter(function (c) { return c.estado === 'BAJO' || c.estado === 'SIN_HONORARIO'; });
    var S = R.resumen;
    var intro = 'En promedio, cada pago que se hace por un cliente deja <b>' + plata(R.promedio_por_pago) + '</b> de honorario (clientes con ' + R.min_pagos + ' o más pagos, desde ' + txt(mesLargo(R.desde)) + '). ' +
      (bajos.length ? '<b>' + bajos.length + '</b> cliente(s) dejan menos de la mitad; si llegaran al promedio serían <b class="fin2-pos">+' + plata(S.potencial_mensual) + '</b> al mes.' : 'Ningún cliente queda muy por debajo del promedio.');
    return '<section class="fin5-card fin5-inf-sec fin5-entra" style="--i:' + i + '" aria-label="Rentabilidad por cliente"><header class="fin5-card__cab"><div><h2>Rentabilidad por cliente</h2><p class="fin5-inf-sub">Últimos ' + R.meses + ' meses: honorarios frente a los pagos que se hacen por cada cliente (IVA, imposiciones, sueldos…).</p></div></header>' +
      '<p class="fin5-nota">' + intro + '</p>' +
      (bajos.length ? '<div class="fin2-tabla-envoltura"><table class="fin4-tab fin8-rent">' + cab + '<tbody>' + bajos.slice(0, 12).map(fila).join('') + '</tbody></table></div>' : '') +
      '<details class="fin2-p"><summary>Ver los ' + R.clientes.length + ' clientes</summary><div class="fin2-tabla-envoltura"><table class="fin4-tab fin8-rent">' + cab + '<tbody>' + R.clientes.map(fila).join('') + '</tbody></table></div></details>' +
      (R.sin_ficha && R.sin_ficha.length ? '<p class="fin5-nota">Fuera de la lista por no tener ficha de cliente: ' + txt(R.sin_ficha.map(function (x) { return x.nombre; }).join(', ')) + '. Si alguno es cliente, créale su ficha o enséñale el nombre en Nombres.</p>' : '') +
      '<p class="fin5-nota">«Para llegar al promedio» es cuánto más tendría que pagar al mes para quedar en el promedio de la cartera. Es una referencia para conversar el precio, no un cálculo de costos: no mide el tiempo de cada trámite.</p></section>';
  }
  // E4: lo que hay que revisar, en una línea cada uno (los 3 primeros); el resto, en un cajón.
  function revisar(lista, i) {
    var malos = lista.filter(function (c) { return c.nivel === 'critico' || c.nivel === 'alerta'; }), buenos = lista.length - malos.length;
    var fila = function (c) {
      var n = NIVEL_[c.nivel] || NIVEL_.info;
      var acc = c.filtro && (c.filtro.c || c.filtro.b) ? '<button type="button" class="sx2-enlace fin5-no-imprimir js-inf-filas" data-f="' + txt(JSON.stringify(c.filtro)) + '" data-t="' + txt(c.titulo) + '">Ver filas</button>' : '';
      return '<li class="fin7-rev fin7-rev--' + c.nivel + '"><span class="fin7-rev__nivel">' + n[0] + '</span><span class="fin7-rev__txt"><b>' + txt(c.titulo) + '</b> — ' + txt(c.texto) + '</span>' + acc + '</li>';
    };
    return '<section class="fin5-card fin5-inf-sec fin7-revisar fin5-entra" style="--i:' + i + '"><header class="fin5-card__cab"><div><h2>Lo que hay que revisar</h2></div>' +
      (lista.length ? '<button type="button" class="sx2-enlace fin5-no-imprimir js-inf-todos" data-q="comentarios">Ver los ' + lista.length + ' comentarios</button>' : '') + '</header>' +
      (malos.length ? '<ul class="fin7-rev-lista">' + malos.slice(0, 3).map(fila).join('') + '</ul>' + (malos.length > 3 ? '<p class="fin5-inf-sub">y ' + (malos.length - 3) + ' más en «Ver los comentarios».</p>' : '')
        : '<p class="fin5-inf-cuadre">' + U.ico('check', 14) + 'Nada crítico este mes' + (buenos ? ': ' + buenos + ' comentario' + (buenos === 1 ? '' : 's') + ' de que todo va bien.' : '.') + '</p>') + '</section>';
  }
  // E4: el detalle que antes ocupaba 3 pantallas, plegado; cada uno con su resumen en una línea.
  function masDetalle(d, m, P) {
    var b = m.banco || {}, v = (d.ventas || {})[P], c = d.cobranza || {}, x = d.deudas_anteriores, sinVer = m.verif ? m.verif.falta + m.verif.esperando : 0;
    var pp = v && v.facturado ? Math.round(v.pagado / v.facturado * 100) : 0;
    var det = function (id, t, res, html) { return '<details class="fin7-det" data-det="' + id + '"><summary><b>' + txt(t) + '</b><span>' + txt(res) + '</span></summary>' + html + '</details>'; };
    return '<section class="fin5-card fin7-mas fin5-no-imprimir fin5-entra" style="--i:9" aria-label="Más detalle"><h2>Más detalle <small>se abre el que se necesite</small></h2>' +
      det('banco', 'Recorrido del banco', b.saldo_final_conocido ? 'saldo inicial ' + corta(b.saldo_inicial) + ' → saldo final ' + corta(b.saldo_final) : 'falta la cartola para conocer el saldo', cascada(m, 0)) +
      det('verificacion', 'Verificación con la cartola', pct(m.verificado) + ' verificado' + (sinVer ? ' · ' + sinVer + ' fila' + (sinVer === 1 ? '' : 's') + ' sin verificar' : ' · todo coincide'), verificacion(m, 0)) +
      det('fondos', 'Fondos de clientes', corta(m.custodia) + ' de clientes en la cuenta' + (m.n_clientes_deben ? ' · ' + m.n_clientes_deben + ' deben ' + corta(m.clientes_deben) : ''), fondos(d, m, 0)) +
      det('cobranza', 'Cobranza', c.por_cobrar ? corta(c.por_cobrar) + ' por cobrar ' + fechaCorte(c) + (c.vencido ? ' · ' + corta(c.vencido) + ' vencido' : '') : 'nada por cobrar', cobranza(d, 0)) +
      det('ventas', 'Ventas del SII', v && v.n ? v.n + ' factura' + (v.n === 1 ? '' : 's') + ' por ' + corta(v.facturado) + ' · ' + pp + ' % pagado' : 'sin facturas emitidas en el mes', ventas(d, P, 0)) +
      det('deudas', 'Deudas anteriores', x && x.saldo ? corta(x.saldo) + ' por cobrar' + (m.deuda_anterior ? ' · cobrado ' + corta(m.deuda_anterior) : '') : 'sin deudas anteriores', deudasAnt(d, m, 0)) +
    '</section>';
  }
  // E4: presupuesto contra lo real del mes, en la base del presupuesto (lo mismo que muestra la pantalla Presupuesto).
  function presupuesto() {
    var d = est_.datos, P = d.hasta, sec = function () { var c = cuerpo(); return c && c.querySelector('.js-inf-ppto'); };
    x_.api('finanzasPresupuesto', { anio: Number(P.slice(0, 4)), empresa: d.empresa || '' }).then(function (r) {
      var s = sec(); if (!s || est_.datos !== d) return;
      s.removeAttribute('aria-busy');
      if (!r || !r.ok) { s.remove(); return; }
      var p = r.data, i = Number(P.slice(5, 7)) - 1, cab = '<header class="fin5-card__cab"><div><h2>Presupuesto del mes</h2></div><button type="button" class="sx2-enlace fin5-no-imprimir js-inf-boton" data-v="presupuesto">' + (p.cargado ? 'Editar el presupuesto' : 'Cargar el presupuesto') + '</button></header>';
      if (!p.cargado) { s.innerHTML = cab + '<p class="fin5-inf-cuadre">' + U.ico('info', 14) + 'No hay presupuesto aprobado para ' + p.anio + (d.empresa ? ' en ' + txt(d.empresa) : '') + '.</p>'; return; }
      if (p.base_no_comparable) { s.innerHTML = cab + '<p class="fin5-inf-cuadre">' + U.ico('info', 14) + txt(p.base_no_comparable) + '</p>'; return; }
      var suma = function (tipo, k) { return p.filas.filter(function (f) { return f.tipo === tipo && f.comparable !== false; }).reduce(function (a, f) { return a + (Number(f[k][i]) || 0); }, 0); };
      var L = [['Ingresos', suma('INGRESO', 'ppto'), suma('INGRESO', 'real'), 'sube'], ['Egresos', suma('EGRESO', 'ppto'), suma('EGRESO', 'real'), 'baja']];
      L.push(['Resultado', L[0][1] - L[1][1], L[0][2] - L[1][2], 'sube']);
      var dif = function (l) { var df = l[2] - l[1], bien = l[3] === 'sube' ? df >= 0 : df <= 0, pc = l[1] ? Math.round(df / Math.abs(l[1]) * 100) : null;
        return '<td class="' + (df ? (bien ? 'fin5-inf-ok' : 'fin2-neg') : '') + '">' + (df >= 0 ? '+' : '−') + txt(plata(Math.abs(df))) + (pc !== null && df ? ' (' + (pc >= 0 ? '+' : '') + pc + ' %)' : '') + '</td>'; };
      s.innerHTML = cab + '<table class="fin7-ppto__tabla"><thead><tr><th></th><th>Presupuestado</th><th>Real</th><th>Diferencia</th></tr></thead><tbody>' +
        L.map(function (l, k) { return '<tr' + (k === 2 ? ' class="fin7-ppto__total"' : '') + '><th scope="row">' + l[0] + '</th><td>' + txt(plata(l[1])) + '</td><td>' + txt(plata(l[2])) + '</td>' + dif(l) + '</tr>'; }).join('') + '</tbody></table>';
    });
  }
  // E4: «Ver todos» abre la lista completa en un cajón.
  function verTodos(q) {
    var d = est_.datos, m = mesDe(d, d.hasta), av = mesDe(d, mesMas(d.hasta, -1));
    if (q === 'comentarios') abrirCajon('Lo que dicen los datos', mesLargo(d.hasta), comentarios(d.comentarios, 0), d.hasta);
    else if (q === 'gastos') abrirCajon('En qué se gastó', mesLargo(d.hasta) + ' · ' + plata(m.gastos), gastosBarras(m, conDatos(av) ? av : null, 99), d.hasta);
    else abrirCajon('Quién generó los ingresos', mesLargo(d.hasta) + ' · ' + plata(m.honorarios), honorariosBarras(m, 99), d.hasta);
  }
  // Ventas del mes: lo facturado (Registro de Ventas del SII) con fecha de emisión en el mes y cuánto ya se pagó.
  function ventas(d, P, i) {
    var v = (d.ventas || {})[P], a = (d.ventas || {})[mesMas(P, -1)];
    if (!v || !v.n) return seccion('Ventas del mes', 'Lo facturado en ' + txt(mesNombre(P)) + ' según el Registro de Ventas del SII.',
      '<p class="fin5-inf-cuadre">' + U.ico('info', 14) + 'No hay facturas emitidas en ' + txt(mesNombre(P)) + '. Si se facturó, sube el Registro de Ventas del SII en «Traer datos».</p>', i);
    var dv = a && a.n ? variacion(v.facturado, a.facturado) : null, pp = v.facturado ? Math.round(v.pagado / v.facturado * 100) : 0;
    return seccion('Ventas del mes', 'Lo facturado en ' + txt(mesNombre(P)) + ' según el Registro de Ventas del SII' + (dv ? ': ' + (dv.dif >= 0 ? '<b class="fin5-inf-ok">' + corta(dv.dif) + ' más</b>' : '<b class="fin2-neg">' + corta(-dv.dif) + ' menos</b>') + ' que ' + txt(mesNombre(mesMas(P, -1))) + '.' : '.'),
      '<div class="fin5-inf-fondos"><div class="fin5-inf-mini"><span>Facturado · ' + v.n + ' factura' + (v.n === 1 ? '' : 's') + '</span><b>' + plata(v.facturado) + '</b></div>' +
        '<div class="fin5-inf-mini"><span>Ya pagado</span><b class="fin5-inf-ok">' + plata(v.pagado) + '</b></div><div class="fin5-inf-mini"><span>Por cobrar</span><b class="' + (v.vencido ? 'fin2-neg' : '') + '">' + plata(v.por_cobrar) + '</b></div></div>' +
      '<div class="fin5-pila fin5-inf-pila" role="img" aria-label="' + pp + '% pagado"><span class="fin5-pila__ok" data-ancho="' + pp + '"></span><span class="fin5-pila__info" data-ancho="' + (100 - pp) + '"></span></div>' +
      '<p class="fin5-inf-sub">' + pp + ' % de lo facturado en el mes ya está pagado (abonos con su N° de factura en la planilla).</p>' +
      (v.clientes.length ? '<h3 class="fin5-inf-h3">A quién se le facturó</h3><ul class="fin5-inf-lista">' + v.clientes.map(function (x) { return '<li><span>' + txt(x.cliente) + '</span><b>' + plata(x.total) + '</b></li>'; }).join('') + '</ul>' : '') +
      '<button type="button" class="sx2-enlace js-inf-ir" data-v="cobros">Ver las facturas en Cobranza →</button>', i);
  }
  // Deudas anteriores: clientes de antes (o que se fueron) que quedaron debiendo, y lo cobrado de eso en el mes.
  function deudasAnt(d, m, i) {
    var x = d.deudas_anteriores;
    if (!x || (!x.saldo && !m.deuda_anterior)) return seccion('Deudas anteriores', 'Clientes de antes o que se fueron y quedaron debiendo.',
      '<p class="fin5-inf-cuadre">' + U.ico('info', 14) + 'Todavía no hay deudas anteriores cargadas. Se cargan en Cobranza → Deudas anteriores.</p><button type="button" class="sx2-enlace js-inf-ir" data-v="cobros" data-sub="deudas">Abrir Deudas anteriores →</button>', i);
    return seccion('Deudas anteriores', 'Lo que quedó debiendo la cartera de antes. No son facturas del libro actual: cada abono se anota en la planilla con el plan «Cobro deuda anterior» y su código (DA001…).',
      '<div class="fin5-inf-fondos"><div class="fin5-inf-mini"><span>Por cobrar · ' + x.clientes + ' cliente' + (x.clientes === 1 ? '' : 's') + '</span><b class="fin2-neg">' + plata(x.saldo) + '</b></div>' +
        '<div class="fin5-inf-mini"><span>De clientes que se fueron</span><b>' + plata(x.se_fueron) + '</b></div><div class="fin5-inf-mini"><span>Cobrado en ' + txt(mesNombre(m.periodo)) + '</span><b class="fin5-inf-ok">' + plata(m.deuda_anterior || 0) + '</b></div></div>' +
      '<button type="button" class="sx2-enlace js-inf-ir" data-v="cobros" data-sub="deudas">Abrir Deudas anteriores →</button>', i);
  }
  // Lo del mes que el banco registró después del cierre (neto): explica la diferencia entre el saldo y la caja libre.
  function porRegistrar(m) { return Math.round((m && m.banco && m.banco.por_registrar) || 0); }
  function fechaCorte(c) { var a = String((c && c.corte) || '').split('-'); return a.length === 3 && c.corte !== hoy() ? 'al ' + a[2] + '-' + a[1] + '-' + a[0] : 'a hoy'; }
  function mesDe(d, p) { for (var i = 0; i < d.meses.length; i++) if (d.meses[i].periodo === p) return d.meses[i]; return null; }
  function conDelta(x, base, gasto) {
    if (!base) return x;
    var b = base[x.k] || 0, v = variacion(x.v, b);
    if (!v || v.pct === null) { x.sub = b ? '' : 'nuevo este mes'; return x; }
    if (Math.abs(v.pct) >= 10) x.sub = (v.dif > 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(v.pct)) + ' % vs mes anterior';
    return x;
  }
  function concentracion(m) {
    var t = topObj(m.hon_cliente, 3), tot = m.honorarios;
    if (!tot || !t.length) return '';
    return 'Los 3 mayores son el ' + pct(t.reduce(function (s, x) { return s + x.v; }, 0) / tot * 100) + ' del total.';
  }

  // La frase del mes: lo esencial, en palabras.
  function heroMes(d, m, a) {
    var P = mesLargo(m.periodo), frases = [];
    frases.push('En ' + P + ' la empresa ganó <b>' + corta(m.honorarios) + '</b> en honorarios y gastó <b>' + corta(m.gastos) + '</b>: ' +
      (m.resultado >= 0 ? 'quedó un resultado positivo de <b class="fin5-inf-ok">' + corta(m.resultado) + '</b> (de cada $100, quedaron $' + Math.round(m.margen || 0) + ').' : 'el mes cerró con una pérdida de <b class="fin2-neg">' + corta(-m.resultado) + '</b>.'));
    if (a) {
      var vh = variacion(m.honorarios, a.honorarios), vg = variacion(m.gastos, a.gastos);
      if (vh && vh.pct !== null && vg && vg.pct !== null) frases.push('Frente a ' + mesNombre(a.periodo) + ', los honorarios ' + (Math.abs(vh.pct) < 2 ? 'se mantuvieron' : (vh.dif > 0 ? 'subieron ' : 'bajaron ') + Math.abs(Math.round(vh.pct)) + ' %') + ' y los gastos ' + (Math.abs(vg.pct) < 2 ? 'se mantuvieron' : (vg.dif > 0 ? 'subieron ' : 'bajaron ') + Math.abs(Math.round(vg.pct)) + ' %') + '.');
    }
    if (m.banco.saldo_final_conocido) {
      var pr = porRegistrar(m);
      frases.push('Al cierre el banco tenía <b>' + corta(m.banco.saldo_final) + '</b>' + (pr ? '; ' + (pr < 0 ? 'faltaba que registrara salidas por ' : 'faltaba que registrara entradas por ') + corta(Math.abs(pr)) + ' de ese mes' : '') + ' y ' + corta(m.custodia) + ' eran de clientes: la caja libre de la empresa es <b' + (m.caja_libre < 0 ? ' class="fin2-neg"' : '') + '>' + corta(m.caja_libre) + '</b>.');
    }
    return '<section class="fin5-inf-hero fin5-entra" style="--i:1"><div class="fin5-inf-hero__txt"><span class="fin5-inf-hero__ceja">' + U.ico('destello', 14) + 'Informe de ' + txt(P) + ' · ' + txt(alcance(d)) + '</span><p>' + frases.join(' ') + '</p></div>' +
      '<div class="fin5-inf-hero__semaforo">' + ['critico', 'alerta', 'ok'].map(function (n) { var k = d.comentarios.filter(function (c) { return c.nivel === n; }).length; return '<span class="fin5-inf-sem fin5-inf-sem--' + n + '"><b>' + k + '</b>' + NIVEL_[n][0].toLowerCase() + (n === 'critico' && k ? '' : '') + '</span>'; }).join('') + '</div>' +
      '</section>'; // E4: «lo primero a revisar» vive en su propia sección, justo debajo de las cifras.
  }

  // Cómo se movió el banco: saldo inicial → cada tipo de movimiento → saldo final (y si calza con la cartola).
  function cascada(m, i) {
    if (!m.banco.saldo_final_conocido) return seccion('Cómo se movió el dinero del banco', 'Falta la cartola de ' + txt(m.banco.cuentas_sin_cartola.join(', ') || 'este mes') + ': sin ella no se conoce el saldo.', '<p class="fin5-nota">Sube la cartola en «Traer datos» y este gráfico muestra cómo se pasó del saldo inicial al final.</p>', i);
    var pasos = [
      ['Saldo inicial', m.banco.saldo_inicial, 'total'], ['Honorarios', m.honorarios, 'mov', { c: ['hon'] }], ['Gastos', -m.gastos, 'mov', { c: ['gas'] }],
      ['Fondos recibidos', m.fondos_recibidos, 'mov', { c: ['fon_rec'] }], ['Pagado por clientes', -m.fondos_pagados, 'mov', { c: ['fon_pag'] }]
    ];
    // Lo cobrado de los grupos no pasa por el banco (ya entró como fondos): se descuenta de honorarios para el recorrido.
    var cobradoGrupos = 0; (est_.datos.filas || []).forEach(function (f) { if (f.p === m.periodo && f.c === 'hon_grupo') cobradoGrupos += f.m; });
    pasos[1][1] = m.honorarios - cobradoGrupos;
    if (m.traspasos) pasos.push(['Traspasos y préstamos', m.traspasos, 'mov', { c: ['tra'] }]);
    if (m.sin_completar) pasos.push(['Sin completar', m.sin_completar, 'mov', { c: ['sin'] }]);
    var acc = 0, puntos = [];
    pasos.forEach(function (p) { var ini = p[2] === 'total' ? 0 : acc; acc = p[2] === 'total' ? p[1] : acc + p[1]; puntos.push({ k: p[0], v: p[1], ini: ini, fin: acc, tipo: p[2], f: p[3] }); });
    var calculado = acc;
    puntos.push({ k: 'Saldo final', v: calculado, ini: 0, fin: calculado, tipo: 'total' });
    var vals = []; puntos.forEach(function (p) { vals.push(p.ini, p.fin); });
    var min = Math.min.apply(null, vals.concat([0])), max = Math.max.apply(null, vals), r = max - min || 1;
    var y = function (v) { return (v - min) / r * 100; };
    var dif = m.banco.saldo_final - calculado;
    return seccion('Cómo se movió el dinero del banco', 'Del saldo inicial al final, por tipo de movimiento (lo cobrado de los grupos no se suma aquí: ya entró como fondos). Toca una barra para ver sus filas.',
      '<div class="fin5-inf-cascada" role="img" aria-label="Saldo inicial ' + plata(m.banco.saldo_inicial) + ', saldo final ' + plata(calculado) + '">' + puntos.map(function (p, k) {
        var lo = Math.min(p.ini, p.fin), hi = Math.max(p.ini, p.fin);
        var tono = p.tipo === 'total' ? 'total' : p.v >= 0 ? 'sube' : 'baja';
        return '<button type="button" class="fin5-inf-cas' + (p.f ? ' js-inf-filas' : '') + '"' + (p.f ? ' data-f="' + txt(JSON.stringify(p.f)) + '" data-t="' + txt(p.k) + '"' : ' tabindex="-1"') + ' style="--i:' + k + '">' +
          '<span class="fin5-inf-cas__v' + (p.v < 0 ? ' fin2-neg' : '') + '">' + (p.tipo === 'total' ? '' : p.v >= 0 ? '+' : '') + corta(p.v) + '</span>' +
          '<span class="fin5-inf-cas__area"><span class="fin5-inf-cas__barra fin5-inf-cas__barra--' + tono + '" style="bottom:' + y(lo).toFixed(1) + '%" data-alto="' + Math.max(0.8, y(hi) - y(lo)).toFixed(1) + '"></span></span>' +
          '<span class="fin5-inf-cas__k">' + txt(p.k) + '</span></button>';
      }).join('') + '</div>' +
      '<p class="fin5-inf-cuadre fin5-inf-cuadre--' + (Math.abs(dif) < 1 ? 'ok' : 'dif') + '">' + U.ico(Math.abs(dif) < 1 ? 'check' : 'info', 14) + '<span>' +
        (Math.abs(dif) < 1 ? 'El saldo final calculado desde la planilla es igual al de la cartola (' + plata(m.banco.saldo_final) + ').'
          : 'Saldo final según la cartola: <b>' + plata(m.banco.saldo_final) + '</b>; según la planilla: <b>' + plata(calculado) + '</b>. La diferencia de ' + plata(dif) + ' se explica por: ' +
            [m.verif.m_esperando ? 'filas anotadas que el banco todavía no trae (' + plata(-m.verif.m_esperando) + ')' : '', Math.abs(dif + m.verif.m_esperando) >= 1 ? 'movimientos que se ven en otro mes por su fecha (' + plata(dif + m.verif.m_esperando) + ')' : ''].filter(Boolean).join(' y ') + '.') + '</span></p>', i);
  }

  // Lo anotado a mano contra la cartola: qué coincide, qué falta y qué parece mal digitado.
  function verificacion(m, i) {
    var v = m.verif, n = m.n_filas || 1, p = Math.round(v.ok / n * 100);
    var circ = 213.63;
    var item = function (ico, tono, t, cant, monto, f) {
      return '<button type="button" class="fin5-inf-ver js-inf-filas fin5-inf-ver--' + tono + '" data-f="' + txt(JSON.stringify(f)) + '" data-t="' + txt(t) + '"' + (cant ? '' : ' disabled') + '><span class="fin5-inf-ver__ico">' + U.ico(ico, 15) + '</span><span class="fin5-inf-ver__t">' + txt(t) + '</span><b>' + cant + '</b><small>' + plata(monto, '—') + '</small></button>';
    };
    return seccion('Verificación con la cartola', '¿Lo que se anotó a mano coincide con lo que dice el banco?',
      '<div class="fin5-inf-verif"><div class="fin5-anillo" role="img" aria-label="' + p + '% verificado"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="fin5-anillo__fondo" cx="40" cy="40" r="34"/><circle class="fin5-anillo__valor fin5-anillo--' + (p === 100 ? 'ok' : 'alerta') + '" cx="40" cy="40" r="34" style="stroke-dashoffset:' + (circ * (1 - p / 100)).toFixed(2) + '"/></svg><div class="fin5-anillo__txt"><b>' + p + '%</b><small>verificado</small></div></div>' +
        '<div class="fin5-inf-ver-lista">' +
          item('check', 'ok', 'Coincide con la cartola', v.ok, v.m_ok, { b: ['ok'] }) +
          item('reloj', 'info', 'Anotado, el banco no lo trae', v.esperando, v.m_esperando, { b: ['esperando'] }) +
          item('alerta', 'alerta', 'En el banco, sin anotar', v.falta, v.m_falta, { b: ['falta'] }) +
        '</div></div>' +
      (v.diferencias.length ? '<div class="fin5-inf-difs"><h3>' + U.ico('alerta', 14) + 'Posibles montos mal digitados</h3><ul>' + v.diferencias.map(function (x) {
        return '<li><span>' + txt(diaMes(x.anotada.fecha)) + ' · anotado <b>' + plata(x.anotada.monto) + '</b> (' + txt(x.anotada.nombre || 'sin nombre') + ')</span><span>banco <b>' + plata(x.banco.monto) + '</b> · ' + txt(x.banco.glosa) + '</span><em>diferencia ' + plata(x.diferencia) + '</em></li>';
      }).join('') + '</ul><p class="fin5-nota">Si es el mismo movimiento, corrige el monto en la planilla: se unirá con el banco.</p></div>' : '') +
      '<p class="fin5-inf-cuadre fin5-inf-cuadre--' + (m.banco.cuadra && !m.banco.cortes ? 'ok' : 'dif') + '">' + U.ico(m.banco.cuadra && !m.banco.cortes ? 'check' : 'alerta', 14) +
        (!m.banco.saldo_final_conocido ? 'Falta la cartola para revisar la cadena de saldos.' : m.banco.cuadra && !m.banco.cortes ? 'La cartola está completa: saldo inicial + movimientos = saldo final, sin repetidos ni faltantes.' : 'La cartola no cuadra: hay ' + m.banco.cortes + ' corte(s) en la cadena de saldos (movimientos repetidos o faltantes).') + '</p>', i);
  }

  function fondos(d, m, i) {
    var deben = d.clientes.deben || [], favor = d.clientes.a_favor || [];
    var fila = function (c) { return '<li><span>' + txt(c.cliente) + '</span><small>recibido ' + corta(c.recibido) + ' · pagado ' + corta(c.pagado) + (c.cobrado ? ' · cobrado ' + corta(c.cobrado) : '') + '</small><b class="' + (c.saldo < 0 ? 'fin2-neg' : '') + '">' + plata(c.saldo) + '</b></li>'; };
    return seccion('Fondos de clientes', 'Dinero de clientes en la cuenta (no es de la empresa). Saldos acumulados desde ' + txt(mesLargo(d.clientes.desde)) + '.',
      '<div class="fin5-inf-fondos"><div class="fin5-inf-mini"><span>Recibido en el mes</span><b>' + plata(m.fondos_recibidos) + '</b></div><div class="fin5-inf-mini"><span>Pagado por ellos</span><b>' + plata(m.fondos_pagados) + '</b></div><div class="fin5-inf-mini"><span>A favor de clientes</span><b>' + plata(m.custodia) + '</b></div></div>' +
      (deben.length ? '<h3 class="fin5-inf-h3 fin5-inf-h3--mal">' + U.ico('alerta', 14) + 'Clientes que deben (se pagó más de lo que mandaron)</h3><ul class="fin5-inf-lista">' + deben.slice(0, 8).map(fila).join('') + '</ul>' : '<p class="fin5-inf-cuadre fin5-inf-cuadre--ok">' + U.ico('check', 14) + 'Ningún cliente debe fondos.</p>') +
      (favor.length ? '<h3 class="fin5-inf-h3">Mayores saldos a favor</h3><ul class="fin5-inf-lista">' + favor.slice(0, 5).map(fila).join('') + '</ul>' : '') +
      '<button type="button" class="sx2-enlace js-inf-ir" data-v="saldos">Ver el saldo de todos los clientes →</button>', i);
  }

  function cobranza(d, i) {
    var c = d.cobranza, a = c.aging, tot = c.por_cobrar || 1;
    var seg = function (k, tono, t) { return a[k] ? '<span class="fin5-pila__' + tono + '" data-ancho="' + (a[k] / tot * 100).toFixed(1) + '" title="' + txt(t) + ': ' + plata(a[k]) + '"></span>' : ''; };
    return seccion('Cobranza (' + fechaCorte(c) + ')', 'Facturas emitidas que faltan por pagar. ' + (c.dso ? 'Lo pendiente equivale a unos <b>' + c.dso + ' días</b> de honorarios.' : ''),
      (c.por_cobrar ? '<div class="fin5-inf-fondos"><div class="fin5-inf-mini"><span>Por cobrar</span><b>' + plata(c.por_cobrar) + '</b></div><div class="fin5-inf-mini"><span>Vencido</span><b class="' + (c.vencido ? 'fin2-neg' : '') + '">' + plata(c.vencido) + '</b></div><div class="fin5-inf-mini"><span>Facturas abiertas</span><b>' + c.n_abiertas + '</b></div></div>' +
        '<div class="fin5-pila fin5-inf-pila">' + seg('por_vencer', 'info', 'Por vencer') + seg('d1_30', 'alerta', '1 a 30 días') + seg('d31_60', 'naranjo', '31 a 60 días') + seg('d61_90', 'critico', '61 a 90 días') + seg('d90', 'oscuro', 'más de 90 días') + '</div>' +
        '<div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--info"></i>por vencer ' + corta(a.por_vencer) + '</span><span><i class="fin5-pt fin5-pt--alerta"></i>1–30 días ' + corta(a.d1_30) + '</span><span><i class="fin5-pt fin5-inf-pt--naranjo"></i>31–60 ' + corta(a.d31_60) + '</span><span><i class="fin5-pt fin5-pt--critico"></i>61–90 ' + corta(a.d61_90) + '</span><span><i class="fin5-pt fin5-inf-pt--oscuro"></i>+90 ' + corta(a.d90) + '</span></div>' +
        (c.top_deudores.length ? '<h3 class="fin5-inf-h3">Quién debe más</h3><ul class="fin5-inf-lista">' + c.top_deudores.slice(0, 5).map(function (x) { return '<li><span>' + txt(x.cliente) + '</span><b>' + plata(x.saldo) + '</b></li>'; }).join('') + '</ul>' : '')
        : '<p class="fin5-inf-cuadre fin5-inf-cuadre--ok">' + U.ico('check', 14) + 'No hay facturas por cobrar.</p>') +
      '<button type="button" class="sx2-enlace js-inf-ir" data-v="cobros">Abrir Cobranza →</button>', i);
  }

  // =====================================================================================
  //  Comparar períodos
  // =====================================================================================
  function vistaRango(d) {
    var ms = d.rango.map(function (p) { return mesDe(d, p) || { periodo: p, honorarios: 0, gastos: 0, resultado: 0, n_filas: 0, gas_plan: {}, hon_cliente: {}, verif: { ok: 0, esperando: 0, falta: 0 }, banco: {} }; });
    var con = ms.filter(function (m) { return m.n_filas; });
    var datos = ms.filter(conDatos);
    if (!datos.length) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('grafico', 26) + '</span><h3>No hay movimientos entre ' + txt(mesLargo(d.desde)) + ' y ' + txt(mesLargo(d.hasta)) + '</h3><p>Elige otro período.</p></div>';
    var tot = function (k) { return ms.reduce(function (s, m) { return s + (m[k] || 0); }, 0); };
    var H = tot('honorarios'), G = tot('gastos'), R = H - G, n = Math.max(1, datos.length);
    var RP = ms.some(function (m) { return m.planilla; }) ? ms.reduce(function (s, m) { return s + (m.planilla ? m.planilla.resultado : 0); }, 0) : null;
    var fin = ms[ms.length - 1], ini = ms[0], largo = ms.length > 5;
    // Con o sin constancia, esos meses no compiten; la frase en rojo es solo por lo que nadie ha revisado.
    var inc = {}, pend = {}; (d.gastos_faltan || []).concat(d.gastos_constancia || []).forEach(function (f) { f.meses.forEach(function (p) { (inc[p] = inc[p] || []).push(f.plan); }); });
    (d.gastos_faltan || []).forEach(function (f) { f.meses.forEach(function (p) { pend[p] = 1; }); });
    var html = '';
    var frases = ['Entre <b>' + txt(mesLargo(d.desde)) + '</b> y <b>' + txt(mesLargo(d.hasta)) + '</b> (' + (datos.length === ms.length ? ms.length + (ms.length === 1 ? ' mes' : ' meses') : datos.length + ' de ' + ms.length + ' meses con datos') + ') los honorarios sumaron <b>' + corta(H) + '</b> y los gastos <b>' + corta(G) + '</b>: ' +
      (R >= 0 ? 'un resultado acumulado de <b class="fin5-inf-ok">' + corta(R) + '</b>' : 'una pérdida acumulada de <b class="fin2-neg">' + corta(-R) + '</b>') + ', en promedio ' + corta(R / n) + ' al mes.'];
    var neg = datos.filter(function (m) { return m.resultado < 0; });
    frases.push(neg.length ? (neg.length === 1 ? '1 mes cerró' : neg.length + ' meses cerraron') + ' con pérdida.' : 'Ningún mes cerró con pérdida.');
    var nInc = Object.keys(pend).length;
    if (nInc) frases.push('<b class="fin2-neg">Ojo:</b> en ' + nInc + (nInc === 1 ? ' mes falta' : ' meses faltan') + ' gastos habituales, así que el resultado real es menor.');
    html += '<section class="fin5-inf-hero fin5-entra" style="--i:1"><div class="fin5-inf-hero__txt"><span class="fin5-inf-hero__ceja">' + U.ico('grafico', 14) + 'Comparación de ' + ms.length + (ms.length === 1 ? ' mes' : ' meses') + ' · ' + txt(alcance(d)) + '</span><p>' + frases.join(' ') + '</p></div></section>';
    html += '<section class="fin5-kpis fin5-inf-kpis fin5-inf-kpis--rango" aria-label="Totales del período">' +
      kpi('honorarios', H, { tono: 'ok', sub: 'promedio ' + corta(H / n) + ' al mes', serie: ms.map(function (m) { return conDatos(m) ? m.honorarios : null; }) }, 1) +
      kpi('gastos', G, { tono: 'critico', sub: 'promedio ' + corta(G / n) + ' al mes', serie: ms.map(function (m) { return conDatos(m) ? m.gastos : null; }) }, 2) +
      kpi('resultado', R, { tono: 'acento', sub: 'margen ' + pct(H ? R / H * 100 : null) + (RP !== null && Math.round(RP) !== Math.round(R) ? ' · según planilla ' + corta(RP) : ''), serie: ms.map(function (m) { return conDatos(m) ? m.resultado : null; }) }, 3) +
      kpi('caja_libre', fin.caja_libre, { tono: fin.caja_libre !== null && fin.caja_libre < 0 ? 'critico' : 'info', t: 'Caja libre', sub: ini.caja_libre !== null && fin.caja_libre !== null && ini.caja_libre !== undefined ? 'a fin de ' + mesNombre(ini.periodo) + ' ' + corta(ini.caja_libre) : 'falta la cartola en algún mes', serie: ms.map(function (m) { return m.caja_libre; }) }, 4) +
      kpi('custodia', fin.custodia, { tono: 'neutro', t: 'Fondos de clientes', sub: 'al cierre del período', serie: ms.map(function (m) { return m.n_filas ? m.custodia : null; }) }, 5) +
      kpi('verificado', con.reduce(function (s, m) { return s + m.verif.ok; }, 0) / Math.max(1, con.reduce(function (s, m) { return s + m.n_filas; }, 0)) * 100, { tono: 'alerta', fmt: 'pct', t: 'Verificado', sub: 'en el período' }, 6) +
    '</section>';
    html += seccion('Mes a mes', 'Honorarios y gastos de cada mes; el punto es el resultado (rojo y bajo la línea = pérdida). Pasa el mouse para ver el detalle.', combo(ms, inc), 7);
    html += puente(d.puente, 8);
    html += comentarios(d.comentarios, 8);
    html += seccion('Tabla comparativa', (largo ? '<b>En miles de pesos.</b> ' : '') + 'Cada fila es una cifra; cada columna, un mes. Verde: el mejor mes; rojo: el peor.', tablaRango(ms, inc, largo), 9);
    html += '<div class="fin5-inf-grid' + (largo ? ' fin5-inf-grid--una' : '') + '">' + seccion('Gastos por plan de cuenta, mes a mes', 'Más intenso = más gasto. Toca una celda para ver sus filas.', mapaGastos(ms), 10) +
      seccion('Clientes que más aportan', 'Honorarios del período por cliente y su evolución (la línea parte en $0). La flecha compara los últimos 3 meses con los 3 primeros.', clientesRango(ms, H), 11) + '</div>';
    html += seccion('Caja y fondos de clientes', 'Saldo del banco al cierre de cada mes, cuánto es de clientes y la caja libre.', lineas(ms), 12);
    return html;
  }

  // Barras de honorarios y gastos por mes con el resultado como punto (y la línea que los une).
  function puente(p, i) {
    if (!p) return '';
    var fila = function (t, v, sub, cl) { return '<li' + (cl ? ' class="' + cl + '"' : '') + '><span>' + txt(t) + (sub ? '<small>' + txt(sub) + '</small>' : '') + '</span><b' + (v < 0 ? ' class="fin2-neg"' : '') + '>' + (cl || v < 0 ? '' : '+') + plata(v) + '</b></li>'; };
    var det = function (l) { return l.map(function (x) { return x.nombre + ' ' + corta(x.monto); }).join(' · '); };
    var sale = p.empresas <= 0;
    var li = (p.inicio !== null ? fila(p.desde_banco ? 'Saldo del banco al empezar' : 'Caja libre al empezar', p.inicio, p.desde_banco ? 'no hay un mes anterior cargado: puede incluir plata de clientes' : '', 'fin5-inf-puente__tot') : '') +
      fila('Resultado del período', p.resultado, 'honorarios − gastos') +
      (p.empresas ? fila(sale ? 'A otras empresas del grupo' : 'De otras empresas del grupo', p.empresas, det(p.detalle_empresas)) : '') +
      (p.propias ? fila(p.propias < 0 ? 'A otras cuentas propias' : 'De otras cuentas propias', p.propias, 'traspasos: lo que se pagó desde esas cuentas no está en este informe') : '') +
      (p.no_clientes ? fila('Pagos y abonos que no son de un cliente', p.no_clientes, det(p.detalle_no_clientes)) : '') +
      (p.otros ? fila('Otros', p.otros, 'fondos de clientes por cobrar y diferencias') : '') +
      (p.final !== null ? fila('Caja libre al terminar', p.final, '', 'fin5-inf-puente__tot') : '');
    return seccion('A dónde se fue la plata', 'Por qué el resultado no es lo mismo que lo que queda en el banco. Con signo menos: salió de la cuenta.', '<ul class="fin5-inf-puente">' + li + '</ul>', i);
  }

  function combo(ms, inc) {
    inc = inc || {};
    var max = Math.max.apply(null, ms.map(function (m) { return Math.max(m.honorarios, m.gastos); }).concat([1]));
    // Con meses en pérdida la línea del cero sube y el punto queda bajo ella: antes la pérdida se dibujaba en cero.
    var min = Math.min.apply(null, ms.map(function (m) { return conDatos(m) ? m.resultado : 0; }).concat([0])) * 1.08, r = max - min; // un respiro bajo el punto más bajo
    var y = function (v) { return (v - min) / r * 100; }, cero = y(0);
    var pts = ms.map(function (m, i) { return conDatos(m) ? [(i + 0.5) / ms.length * 100, 100 - y(m.resultado)] : null; }).filter(Boolean);
    return '<div class="fin5-inf-combo"><div class="fin5-inf-combo__area">' +
      '<svg class="fin5-inf-combo__linea" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + (min < 0 ? '<line class="fin5-inf-combo__cero" x1="0" x2="100" y1="' + (100 - cero).toFixed(2) + '" y2="' + (100 - cero).toFixed(2) + '" vector-effect="non-scaling-stroke"/>' : '') + '<polyline points="' + pts.map(function (p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }).join(' ') + '" vector-effect="non-scaling-stroke"/></svg>' +
      ms.map(function (m, i) {
        return '<div class="fin5-inf-combo__col" tabindex="0" style="--i:' + i + '"><div class="fin5-inf-combo__barras">' +
          '<span class="fin5-bar fin5-bar--ing" style="bottom:' + cero.toFixed(1) + '%" data-alto="' + (m.honorarios / r * 100).toFixed(1) + '"></span><span class="fin5-bar fin5-bar--egr" style="bottom:' + cero.toFixed(1) + '%" data-alto="' + (m.gastos / r * 100).toFixed(1) + '"></span>' +
          (conDatos(m) ? '<span class="fin5-inf-combo__punto' + (m.resultado < 0 ? ' fin5-inf-combo__punto--neg' : '') + '" style="bottom:' + y(m.resultado).toFixed(1) + '%"></span>' : '') +
          '<div class="fin5-graf__tip" role="tooltip"><b>' + txt(mesLargo(m.periodo)) + '</b><span><i class="fin5-pt fin5-pt--ok"></i>Honorarios ' + plata(m.honorarios) + '</span><span><i class="fin5-pt fin5-pt--critico"></i>Gastos ' + plata(m.gastos) + '</span><span><i class="fin5-pt fin5-pt--acento"></i>Resultado ' + plata(m.resultado) + '</span>' + (conDatos(m) ? '' : '<span>sin honorarios ni gastos anotados</span>') + (inc[m.periodo] ? '<span>Falta: ' + txt(inc[m.periodo].join(', ')) + '</span>' : '') + '</div></div>' +
          '<b class="fin5-graf__m' + (m.resultado < 0 ? ' fin2-neg' : '') + '">' + (conDatos(m) ? corta(m.resultado) + (inc[m.periodo] ? '*' : '') : 'sin datos') + '</b><span class="fin5-graf__mes">' + txt(mesCorto(m.periodo)) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>Honorarios</span><span><i class="fin5-pt fin5-pt--critico"></i>Gastos</span><span><i class="fin5-pt fin5-pt--acento"></i>Resultado</span>' + (Object.keys(inc).length ? '<span>* faltan gastos habituales</span>' : '') + '</div></div>';
  }

  // miles: con 6 meses o más los montos van en miles de pesos, para que todos los meses quepan en la pantalla y en el PDF.
  function tablaRango(ms, inc, miles) {
    var filas = [
      ['Honorarios', 'honorarios', 'plata', 'sube'], ['· mensuales (recurrentes)', 'recurrentes', 'plata', 'sube'], ['Gastos', 'gastos', 'plata', 'baja'], ['· fijos', 'gastos_fijos', 'plata', 'baja'],
      ['Resultado', 'resultado', 'plata', 'sube', true], ['Margen', 'margen', 'pct', 'sube'], ['Fondos recibidos', 'fondos_recibidos', 'plata'], ['Pagado por clientes', 'fondos_pagados', 'plata'],
      ['Fondos de clientes (cierre)', 'custodia', 'plata'], ['Saldo del banco (cierre)', 'saldo', 'plata'], ['Registrado después del cierre', 'por_registrar', 'plata'], ['Caja libre (cierre)', 'caja_libre', 'plata', 'sube'], ['Verificado', 'verificado', 'pct', 'sube'], ['Filas sin verificar', 'sinverif', 'n', 'baja']
    ];
    var val = function (m, k) { if (!m.n_filas && k !== 'custodia') return null; if (!conDatos(m) && /honorarios|recurrentes|gastos|resultado|margen|fondos_/.test(k)) return null; if (k === 'por_registrar') return m.banco && m.banco.saldo_final_conocido ? porRegistrar(m) : null; if (k === 'saldo') return m.banco && m.banco.saldo_final_conocido ? m.banco.saldo_final : null; if (k === 'sinverif') return m.verif.falta + m.verif.esperando; return m[k] === undefined ? null : m[k]; };
    var fmt = function (v, t) { return v === null ? '<span class="fin5-tenue">—</span>' : t === 'pct' ? pct(v) : t === 'n' ? v : miles ? '<span title="' + plata(v) + '">' + (Math.round(v / 1000) < 0 ? '−' : '') + '$' + Math.abs(Math.round(v / 1000)).toLocaleString('es-CL') + '</span>' : plata(v); };
    var esStock = function (k) { return /custodia|saldo|caja_libre|por_registrar|margen|verificado/.test(k); };
    var suma = function (g) { return ms.reduce(function (s, m) { return s + (g(m) || 0); }, 0); };
    // Margen y verificado del período completo (antes la columna repetía el último mes).
    var delPeriodo = { margen: suma(function (m) { return m.honorarios; }) ? suma(function (m) { return m.resultado; }) / suma(function (m) { return m.honorarios; }) * 100 : null,
      verificado: suma(function (m) { return m.n_filas; }) ? suma(function (m) { return m.verif.ok; }) / suma(function (m) { return m.n_filas; }) * 100 : null };
    var hayInc = Object.keys(inc).length > 0;
    return '<div class="fin4-rep fin5-inf-tabla' + (miles ? ' fin5-inf-tabla--densa' : '') + '"><table class="fin4-tab"><thead><tr><th>Cifra</th>' + ms.map(function (m) { return '<th class="fin4-n">' + txt(mesCorto(m.periodo)) + (inc[m.periodo] ? '*' : '') + '</th>'; }).join('') + '<th class="fin4-n">Total / promedio</th><th class="fin4-n">Cambio</th></tr></thead><tbody>' +
      filas.map(function (f) {
        // Un mes con gastos faltantes no compite por «mejor mes» ni se usa para el cambio de gastos y resultado.
        var sensible = /^(gastos|gastos_fijos|resultado|margen)$/.test(f[1]);
        var vs = ms.map(function (m) { return val(m, f[1]); }), nums = vs.filter(function (v) { return v !== null; });
        var comp = vs.filter(function (v, i) { return v !== null && !(sensible && inc[ms[i].periodo]); });
        var mejor = f[3] && comp.length > 1 ? (f[3] === 'sube' ? Math.max.apply(null, comp) : Math.min.apply(null, comp)) : null;
        var peor = f[3] && comp.length > 1 ? (f[3] === 'sube' ? Math.min.apply(null, comp) : Math.max.apply(null, comp)) : null;
        var resumen = !nums.length ? null : delPeriodo[f[1]] !== undefined ? delPeriodo[f[1]] : esStock(f[1]) ? nums[nums.length - 1] : nums.reduce(function (a, b) { return a + b; }, 0);
        var primero = comp[0], ultimo = comp[comp.length - 1], cambio = comp.length > 1 ? variacion(ultimo, primero) : null;
        return '<tr' + (f[4] ? ' class="fin4-res"' : '') + '><th>' + txt(f[0]) + '</th>' + vs.map(function (v, i) {
          var cl = sensible && inc[ms[i].periodo] ? ' fin5-inf-inc' : v !== null && mejor !== peor && v === mejor ? ' fin5-inf-mejor' : v !== null && mejor !== peor && v === peor ? ' fin5-inf-peor' : '';
          return '<td class="fin4-n' + cl + (v !== null && v < 0 && f[2] !== 'pct' ? ' fin2-neg' : '') + '">' + fmt(v, f[2]) + '</td>';
        }).join('') + '<td class="fin4-n fin4-tot">' + fmt(resumen, f[2]) + (esStock(f[1]) || !nums.length ? '' : '<small class="fin5-inf-prom">prom. ' + fmt(resumen / nums.length, f[2]) + '</small>') + '</td>' +
          '<td class="fin4-n">' + (cambio && cambio.pct !== null && f[2] !== 'pct' && f[2] !== 'n' ? '<span class="fin5-inf-delta fin5-inf-delta--' + (!f[3] || Math.abs(cambio.pct) < 0.5 ? 'neutro' : (cambio.dif > 0) === (f[3] === 'sube') ? 'bien' : 'mal') + '">' + (cambio.dif > 0 ? '▲ ' : cambio.dif < 0 ? '▼ ' : '= ') + Math.abs(Math.round(cambio.pct)) + ' %</span>' : '<span class="fin5-tenue">—</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="fin5-nota">Total para los montos; margen y verificado, del período completo; para los saldos, el último mes. «Cambio»: último mes frente al primero' + (hayInc ? ' (en gastos y resultado, sin los meses con *). * Faltan gastos habituales: ' + txt(ms.filter(function (m) { return inc[m.periodo]; }).map(function (m) { return mesCorto(m.periodo) + ' sin ' + inc[m.periodo].join(' ni '); }).join('; ')) : '') + '.</p>';
  }

  function mapaGastos(ms) {
    var tot = {}; ms.forEach(function (m) { Object.keys(m.gas_plan || {}).forEach(function (k) { tot[k] = (tot[k] || 0) + m.gas_plan[k]; }); });
    var planes = topObj(tot, 12);
    if (!planes.length) return '<p class="fin5-nota">Sin gastos en el período.</p>';
    return '<div class="fin4-rep fin5-inf-mapa"><table class="fin4-tab"><thead><tr><th>Plan</th>' + ms.map(function (m) { return '<th class="fin4-n">' + txt(mesCorto(m.periodo)) + '</th>'; }).join('') + '<th class="fin4-n">Total</th></tr></thead><tbody>' +
      planes.map(function (p) {
        var max = Math.max.apply(null, ms.map(function (m) { return (m.gas_plan || {})[p.k] || 0; }).concat([1]));
        return '<tr><th>' + txt(p.k) + '</th>' + ms.map(function (m) { var v = (m.gas_plan || {})[p.k] || 0; return '<td class="fin4-n' + (v ? ' js-inf-filas fin5-inf-celda' : ' fin4-cero') + '"' + (v ? ' data-f="' + txt(JSON.stringify({ c: ['gas'], pl: p.k, p: m.periodo })) + '" data-t="' + txt(p.k + ' · ' + mesLargo(m.periodo)) + '" style="--h:' + (v / max).toFixed(2) + '"' : '') + '>' + (v ? corta(v) : '—') + '</td>'; }).join('') + '<td class="fin4-n fin4-tot">' + corta(p.v) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function clientesRango(ms, H) {
    var tot = {}; ms.forEach(function (m) { Object.keys(m.hon_cliente || {}).forEach(function (k) { tot[k] = (tot[k] || 0) + m.hon_cliente[k]; }); });
    var top = topObj(tot, 10);
    if (!top.length) return '<p class="fin5-nota">Sin honorarios en el período.</p>';
    return '<ol class="fin5-inf-clientes">' + top.map(function (c) {
      var serie = ms.map(function (m) { return (m.hon_cliente || {})[c.k] || 0; });
      // Flecha: promedio de los últimos 3 meses frente a los 3 primeros; menos de 10 % es «igual».
      var n3 = Math.min(3, Math.floor(serie.length / 2)), pro = function (l) { return l.reduce(function (a, b) { return a + b; }, 0) / (l.length || 1); };
      var p0 = pro(serie.slice(0, n3)), p1 = pro(serie.slice(-n3)), t = !n3 || Math.abs(p1 - p0) < 0.1 * Math.max(p0, p1) ? 0 : p1 - p0;
      return '<li><button type="button" class="js-inf-filas" data-f="' + txt(JSON.stringify({ c: ['hon', 'hon_grupo'], n: c.k })) + '" data-t="' + txt(c.k) + '"><span class="fin5-inf-clientes__n">' + txt(c.k) + '<small>' + pct(H ? c.v / H * 100 : null) + ' del período</small></span>' + sparkline(serie, 'ok', true) +
        '<span class="fin5-inf-clientes__v">' + plata(c.v) + '<small class="fin5-inf-delta fin5-inf-delta--' + (t > 0 ? 'bien' : t < 0 ? 'mal' : 'neutro') + '">' + (t > 0 ? '▲' : t < 0 ? '▼' : '=') + '</small></span></button></li>';
    }).join('') + '</ol>';
  }

  // Líneas: saldo del banco, fondos de clientes y caja libre al cierre de cada mes.
  function lineas(ms) {
    var series = [['Saldo del banco', function (m) { return m.banco && m.banco.saldo_final_conocido ? m.banco.saldo_final : null; }, 'acento'], ['Fondos de clientes', function (m) { return m.n_filas ? m.custodia : null; }, 'violeta'], ['Caja libre', function (m) { return m.caja_libre === undefined ? null : m.caja_libre; }, 'ok']];
    var todos = []; series.forEach(function (s) { ms.forEach(function (m) { var v = s[1](m); if (v !== null) todos.push(v); }); });
    if (!todos.length) return '<p class="fin5-nota">Falta la cartola de los meses del período: sin ella no se conoce el saldo.</p>';
    var min = Math.min.apply(null, todos.concat([0])), max = Math.max.apply(null, todos), r = max - min || 1, W = 100, Hh = 60;
    var X = function (i) { return ms.length === 1 ? 50 : 4 + i / (ms.length - 1) * 92; }, Y = function (v) { return 4 + (1 - (v - min) / r) * (Hh - 8); };
    var cero = min < 0 ? '<line class="fin5-inf-lin__cero" x1="0" x2="100" y1="' + Y(0).toFixed(2) + '" y2="' + Y(0).toFixed(2) + '" vector-effect="non-scaling-stroke"/>' : '';
    return '<div class="fin5-inf-lin"><svg viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none" aria-hidden="true">' + cero + series.map(function (s) {
      var tramos = [], act = [];
      ms.forEach(function (m, i) { var v = s[1](m); if (v === null) { if (act.length) tramos.push(act); act = []; } else act.push(X(i).toFixed(2) + ',' + Y(v).toFixed(2)); });
      if (act.length) tramos.push(act);
      return tramos.map(function (t) { return '<polyline class="fin5-inf-lin__' + s[2] + '" points="' + t.join(' ') + '" vector-effect="non-scaling-stroke"/>'; }).join('');
    }).join('') + '</svg><div class="fin5-inf-lin__meses">' + ms.map(function (m) {
      return '<div class="fin5-inf-lin__mes" tabindex="0"><span>' + txt(mesCorto(m.periodo)) + '</span><div class="fin5-graf__tip" role="tooltip"><b>' + txt(mesLargo(m.periodo)) + '</b>' + series.map(function (s) { var v = s[1](m); return '<span><i class="fin5-pt fin5-inf-pt--' + s[2] + '"></i>' + s[0] + ' ' + (v === null ? '—' : plata(v)) + '</span>'; }).join('') + '</div></div>';
    }).join('') + '</div><div class="fin5-leyenda">' + series.map(function (s) { return '<span><i class="fin5-pt fin5-inf-pt--' + s[2] + '"></i>' + s[0] + '</span>'; }).join('') + '</div></div>';
  }

  // ---- cómo se lee este informe -------------------------------------------------------------------------------
  function metodo() {
    var claves = ['honorarios', 'gastos', 'resultado', 'margen', 'recurrentes', 'gastos_fijos', 'fondos', 'custodia', 'caja_libre', 'meses_caja', 'verificado', 'por_cobrar'];
    return '<details class="fin5-card fin5-inf-metodo fin5-entra" style="--i:14"><summary>' + U.ico('libro', 16) + '<b>Cómo se arma este informe</b><span>Definiciones y fórmulas de cada cifra</span></summary>' +
      '<p class="fin5-nota">Todo sale de la planilla del banco, con sus mismas reglas: el OBS dice qué es cada fila (ABONO = de la empresa; IVA, IMPOSICIONES, SALDO y PENDIENTE = de clientes) y la cartola confirma lo anotado. Los montos son en pesos, por la fecha de cada fila en la planilla.</p>' +
      '<dl class="fin5-inf-defs">' + claves.map(function (k) { var D = DEF[k]; return '<div><dt>' + U.ico(D.ico, 14) + txt(D.t) + '</dt><dd>' + txt(D.que) + ' <em>' + txt(D.como) + '</em></dd></div>'; }).join('') + '</dl></details>';
  }

  // =====================================================================================
  //  ¿Cómo se calculó? (cajón con la explicación y las filas)
  // =====================================================================================
  function filtrar(f) {
    var d = est_.datos;
    return (d.filas || []).filter(function (x) {
      if (f.c && f.c.indexOf(x.c) === -1) return false;
      if (f.b && f.b.indexOf(x.b) === -1) return false;
      if (f.sf && (x.fa || x.m <= 0)) return false; // honorarios sin N° de factura
      if (f.pl && x.pl !== f.pl) return false;
      if (f.n && x.n !== f.n) return false;
      if (f.p && x.p !== f.p) return false;
      if (est_.modo === 'mes' && x.p !== d.hasta) return false;
      return true;
    });
  }
  function tablaFilas(l) {
    if (!l.length) return '<p class="fin5-nota">No hay filas.</p>';
    var orden = l.slice().sort(function (a, b) { return Math.abs(b.m) - Math.abs(a.m); });
    var total = l.reduce(function (s, x) { return s + x.m; }, 0);
    return '<div class="fin5-inf-filas"><table class="fin4-tab"><thead><tr><th>Fecha</th><th>Nombre</th><th>OBS</th><th>Plan</th><th class="fin4-n">Monto</th><th>Banco</th></tr></thead><tbody>' +
      orden.slice(0, 400).map(function (x) {
        return '<tr><td class="fin2-num">' + (x.f ? txt(diaMes(x.f)) : '<span class="fin5-tenue">grupo ' + txt(x.g) + '</span>') + (est_.modo === 'rango' ? '<small class="fin5-tenue"> ' + txt(mesCorto(x.p)) + '</small>' : '') + '</td><td><b>' + txt(x.n || x.nom || '—') + '</b><small class="fin5-inf-glosa">' + txt(x.gl) + '</small></td><td>' + txt(x.o) + '</td><td>' + txt(x.pl) + '</td>' +
          '<td class="fin4-n' + (x.m < 0 ? ' fin2-neg' : ' fin2-pos') + '">' + plata(x.m) + '</td><td>' + (x.b === 'ok' ? '<span class="fin4-chip fin4-chip--ok"><i></i>en banco</span>' : x.b === 'esperando' ? '<span class="fin4-chip fin4-chip--esp"><i></i>esperando</span>' : x.b === 'falta' ? '<span class="fin4-chip fin4-chip--falta"><i></i>sin anotar</span>' : '<span class="fin5-tenue">—</span>') + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><th colspan="4">' + l.length + ' fila(s)' + (l.length > 400 ? ' (se muestran las 400 de mayor monto)' : '') + '</th><th class="fin4-n">' + plata(total) + '</th><th></th></tr></tfoot></table></div>';
  }
  function abrirCajon(titulo, sub, cuerpoHtml, p) {
    var dr = U.drawer({ titulo: titulo, subtitulo: sub ? '<span class="fin2-ayuda">' + sub + '</span>' : '', cuerpo: '<div class="fin4 fin5 fin5-inf-cajon">' + cuerpoHtml + '</div>',
      pie: U.boton({ texto: 'Abrir ' + mesLargo(p) + ' en la planilla', icono: 'tabla', variante: 'secundario', clase: 'js-inf-cajon-planilla' }) });
    crecer(dr.el);
    dr.el.addEventListener('click', function (ev) {
      var t = ev.target.closest('.js-inf-filas, .js-inf-ir'); if (!t) return;
      if (t.classList.contains('js-inf-filas')) { try { verFilas(JSON.parse(t.dataset.f), t.dataset.t || 'Filas'); } catch (e) { /* filtro inválido */ } return; }
      dr.cerrar(); if (t.dataset.v === 'cobros' && window.SigsoFinanzasHoja && SigsoFinanzasHoja.elegirCobros) SigsoFinanzasHoja.elegirCobros(t.dataset.sub || 'facturas'); x_.ir(t.dataset.v);
    });
    var b = dr.el.querySelector('.js-inf-cajon-planilla');
    if (b) b.addEventListener('click', function () { dr.cerrar(); x_.ir('planilla', { periodo_hoja: p }); });
  }
  function explicar(k) {
    var D = DEF[k]; if (!D) return;
    var d = est_.datos, P = d.hasta, m = mesDe(d, P) || {}, rng = est_.modo === 'rango';
    var ms = d.rango.map(function (p) { return mesDe(d, p); }).filter(Boolean);
    var sum = function (c) { return ms.reduce(function (s, x) { return s + (x[c] || 0); }, 0); };
    var M = rng ? { honorarios: sum('honorarios'), gastos: sum('gastos'), recurrentes: sum('recurrentes'), gastos_fijos: sum('gastos_fijos'), fondos_recibidos: sum('fondos_recibidos'), fondos_pagados: sum('fondos_pagados') } : m;
    var calc = {
      honorarios: 'Honorarios = ' + plata(M.honorarios) + (rng ? ' en ' + ms.length + ' meses' : ''),
      gastos: 'Gastos = ' + plata(M.gastos),
      resultado: plata(M.honorarios) + ' − ' + plata(M.gastos) + ' = <b>' + plata(M.honorarios - M.gastos) + '</b>',
      margen: plata(M.honorarios - M.gastos) + ' ÷ ' + plata(M.honorarios) + ' × 100 = <b>' + pct(M.honorarios ? (M.honorarios - M.gastos) / M.honorarios * 100 : null) + '</b>',
      caja_libre: m.caja_libre === null || m.caja_libre === undefined ? 'No se puede calcular: falta la cartola de ' + txt((m.banco && m.banco.cuentas_sin_cartola || []).join(', ') || 'alguna cuenta') + '.' : plata(m.banco.saldo_final) + ' (saldo de la cartola)' + (porRegistrar(m) ? (porRegistrar(m) < 0 ? ' − ' : ' + ') + plata(Math.abs(porRegistrar(m))) + ' (del mes, registrado por el banco después del cierre)' : '') + ' − ' + plata(m.custodia) + ' (de clientes) = <b>' + plata(m.caja_libre) + '</b>',
      custodia: 'A favor de clientes al cierre de ' + mesLargo(P) + ': <b>' + plata(m.custodia) + '</b>' + (m.clientes_deben ? '. Además, ' + m.n_clientes_deben + ' cliente(s) deben ' + plata(m.clientes_deben) + ' (no se restan de lo anterior).' : ''),
      meses_caja: m.meses_caja === null || m.meses_caja === undefined ? 'No se puede calcular sin caja libre.' : plata(m.caja_libre) + ' ÷ ' + plata(m.gasto_prom) + ' (gasto promedio) = <b>' + m.meses_caja.toLocaleString('es-CL') + ' meses</b>',
      verificado: m.verif ? m.verif.ok + ' de ' + m.n_filas + ' filas coinciden con la cartola = <b>' + pct(m.verificado) + '</b>' : '',
      por_cobrar: 'Por cobrar ' + fechaCorte(d.cobranza) + ': <b>' + plata(d.cobranza.por_cobrar) + '</b> (vencido ' + plata(d.cobranza.vencido) + ')',
      recurrentes: plata(M.recurrentes) + ' ÷ ' + plata(M.honorarios) + ' = <b>' + pct(M.honorarios ? M.recurrentes / M.honorarios * 100 : null) + '</b>',
      gastos_fijos: plata(M.gastos_fijos) + ' de ' + plata(M.gastos) + ' = <b>' + pct(M.gastos ? M.gastos_fijos / M.gastos * 100 : null) + '</b>',
      fondos: 'Recibido ' + plata(M.fondos_recibidos) + ' · pagado por clientes ' + plata(M.fondos_pagados)
    }[k] || '';
    var filas = D.f ? filtrar(D.f) : [];
    if (k === 'recurrentes') filas = filas.filter(function (x) { return /MENSUAL/i.test(x.pl); });
    if (k === 'gastos_fijos') filas = filas.filter(function (x) { return /SUELDO|REMUNERAC|ARRIENDO|SERVIDOR|SISTEMA|INTERNET|TELEFON|CUENTAS B|PATENTE|LEASING|SEGURO|CONTADOR/i.test(String(x.pl).normalize('NFD').replace(/[̀-ͯ]/g, '')); });
    abrirCajon(D.t, rng ? mesLargo(d.desde) + ' a ' + mesLargo(d.hasta) : mesLargo(P),
      '<div class="fin5-inf-exp"><h3>Qué es</h3><p>' + txt(D.que) + '</p><h3>Cómo se calcula</h3><p>' + txt(D.como) + '</p>' + (calc ? '<div class="fin5-inf-formula">' + calc + '</div>' : '') + '</div>' +
      (D.f ? '<h3 class="fin5-inf-h3">Las filas de la planilla que la componen</h3>' + tablaFilas(filas) : ''), P);
  }
  function verFilas(f, titulo) {
    var d = est_.datos, l = filtrar(f);
    var cats = (f.c || []).map(function (c) { return CAT_[c]; }).join(', ');
    abrirCajon(titulo, (est_.modo === 'rango' && !f.p ? mesLargo(d.desde) + ' a ' + mesLargo(d.hasta) : mesLargo(f.p || d.hasta)) + (cats ? ' · ' + cats : ''), tablaFilas(l), f.p || d.hasta);
  }

  // =====================================================================================
  //  Eventos
  // =====================================================================================
  var enlazado_ = false;
  function enlazar() {
    if (enlazado_) return; enlazado_ = true;
    var raiz = document.getElementById('modulo-finanzas');
    raiz.addEventListener('click', function (ev) {
      if (!ev.target.closest('.fin5-inf') && !ev.target.closest('.js-inf-planilla, .js-inf-imprimir, .js-inf-boton')) return;
      var b = ev.target.closest('button, td.js-inf-filas'); if (!b) return;
      if (b.classList.contains('js-inf-modo')) { var nm = b.dataset.id; if (nm === est_.modo) return; est_.modo = nm; if (nm === 'rango' && !est_.desde) { est_.hasta = est_.mes || est_.datos.hasta; var dsp = (est_.datos.disponibles || []).filter(function (p) { return p <= est_.hasta; }); est_.desde = dsp.length >= 3 ? dsp[dsp.length - 3] : (dsp[0] || mesMas(est_.hasta, -2)); } if (nm === 'mes') est_.mes = est_.hasta || est_.mes; pedir(); return; }
      if (b.classList.contains('js-inf-mes')) { est_.mes = b.dataset.p; pedir(); return; }
      if (b.classList.contains('js-inf-preset')) {
        var u = (est_.datos.disponibles || []).slice(-1)[0] || hoy().slice(0, 7), p = b.dataset.p;
        est_.hasta = u; est_.desde = p === 'anio' ? u.slice(0, 4) + '-01' : mesMas(u, -(Number(p) - 1)); pedir(); return;
      }
      if (b.classList.contains('js-inf-constancia')) { pedirConstancia(est_.datos.gastos_faltan[Number(b.dataset.i)], false); return; }
      if (b.classList.contains('js-inf-sinconstancia')) { pedirConstancia(est_.datos.gastos_constancia[Number(b.dataset.i)], true); return; }
      if (b.classList.contains('js-inf-explicar')) { explicar(b.dataset.k); return; }
      if (b.classList.contains('js-inf-filas')) { try { verFilas(JSON.parse(b.dataset.f), b.dataset.t || 'Filas'); } catch (e) { /* filtro inválido */ } return; }
      if (b.classList.contains('js-inf-ir')) { if (b.dataset.v === 'cobros' && window.SigsoFinanzasHoja && SigsoFinanzasHoja.elegirCobros) SigsoFinanzasHoja.elegirCobros(b.dataset.sub || 'facturas'); x_.ir(b.dataset.v); return; }
      if (b.classList.contains('js-inf-planilla')) { x_.ir('planilla', { periodo_hoja: est_.modo === 'rango' ? est_.hasta : est_.mes }); return; }
      if (b.classList.contains('js-inf-imprimir')) { imprimir(); return; }
      if (b.classList.contains('js-inf-boton')) { x_.ir(b.dataset.v, { volver_a: 'informe' }); return; }
      if (b.classList.contains('js-inf-todos')) { verTodos(b.dataset.q); return; }
    });
    raiz.addEventListener('change', function (ev) {
      var t = ev.target; if (!t.closest('.fin5-inf')) return;
      if (t.classList.contains('js-inf-sel-mes')) { est_.mes = t.value; pedir(); }
      else if (t.classList.contains('js-inf-desde')) { est_.desde = t.value; if (est_.desde > est_.hasta) est_.hasta = est_.desde; pedir(); }
      else if (t.classList.contains('js-inf-hasta')) { est_.hasta = t.value; if (est_.desde > est_.hasta) est_.desde = est_.hasta; pedir(); }
      else if (t.classList.contains('js-inf-empresa')) { est_.empresa = t.value; pedir(); }
    });
  }
  // E4: el PDF para gerencia es esta misma página, corta (en modo «varios meses» se abren los «¿cómo se llegó?»).
  function imprimir() {
    var c = cuerpo(); if (!c) return;
    var cerrados = est_.modo === 'mes' ? [] : Array.prototype.filter.call(c.querySelectorAll('.fin5-inf-calidad details'), function (d) { return !d.open; }); // el «¿cómo se llegó?» queda solo en pantalla
    cerrados.forEach(function (d) { d.open = true; });
    document.body.classList.add('fin5-imprimiendo');
    setTimeout(function () { window.print(); document.body.classList.remove('fin5-imprimiendo'); cerrados.forEach(function (d) { d.open = false; }); }, 50);
  }

  window.SigsoFinanzasInforme = { ver: ver };
})();
