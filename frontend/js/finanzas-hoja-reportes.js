/**
 * finanzas-hoja-reportes.js — La planilla del banco de Finanzas, pieza «reportes»: reportes que salen de la hoja: FLUJO, saldo por cliente, cobranza, SII, clientes y deudas anteriores.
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

  // =====================================================================================
  //  Reportes: FLUJO, saldo por cliente y cobranza
  // =====================================================================================
  var rep_ = { pano: null, filtroPano: 'todos', empresaPano: '', buscaPano: '', fin: null, flujoVista: 'real', flujoCuenta: '', cobVista: 'facturas', deudas: null, filtroDeuda: 'debe', buscaDeuda: '', hasta: '', meses: 6, empresa: '', periodo: '', facturas: 'abiertas', vacias: false, buscaCli: '', buscaFact: '', saldos: null, cobros: null };
  function selectorMes(clase, actual, meses, etiqueta) { return '<label class="fin5-select">' + U.ico('calendario', 15) + '<select class="' + clase + '" aria-label="' + H.txt(etiqueta || 'Mes') + '">' + meses.map(function (m) { return '<option value="' + m + '"' + (m === actual ? ' selected' : '') + '>' + H.txt(H.mesLargo(m)) + '</option>'; }).join('') + '</select></label>'; }
  function ultimosMeses(n) { var out = [], a = H.hoy().slice(0, 7).split('-').map(Number); for (var i = 0; i < n; i++) { var d = new Date(Date.UTC(a[0], a[1] - 1 - i, 1)); out.push(d.toISOString().slice(0, 7)); } return out; }
  // Mismo reporte con otro filtro: se atenúa lo que hay (sin pantalla en blanco) y se cambia solo el cuerpo al llegar.
  function atenuar(vista) { var c = H.x_.raiz() && H.x_.raiz().querySelector('.fin5[data-vista="' + vista + '"]'); if (c) c.classList.add('fin5-cargando'); return !!c; }
  function paginaVista(vista, html) {
    var c = H.x_.raiz() && H.x_.raiz().querySelector('.fin5[data-vista="' + vista + '"]');
    var t = document.createElement('div'); t.innerHTML = html;
    var cuerpo = t.querySelector('.sx2-pagina__cuerpo');
    if (c && cuerpo) { c.setAttribute('data-quieto', '1'); c.innerHTML = cuerpo.innerHTML; c.classList.remove('fin5-cargando'); return; }
    H.x_.pagina(html);
    var nuevo = H.x_.raiz().querySelector('.sx2-pagina__cuerpo.fin5'); if (nuevo) nuevo.setAttribute('data-vista', vista);
  }
  function falla(x, vista, titulo, r) { if (r && !r.boveda_cerrada) x.pagina(x.cab(vista) + H.vacioHtml('alerta', titulo, (r && r.message) || 'Inténtalo de nuevo.', '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>')); }

  // ---- FLUJO ------------------------------------------------------------------------------
  function verFlujo(x) {
    H.x_ = x; H.enlazar();
    // v6: el mes es uno solo para todo Finanzas (el que se eligió en la planilla, el informe o el cierre).
    rep_.hasta = H.mesComun(x) || rep_.hasta || H.hoy().slice(0, 7);
    var t = x.turno();
    if (!atenuar('flujo')) x.pagina(x.cab('flujo') + U.esqueleto('tabla', 14));
    x.api('finanzasHojaFlujo', { hasta: rep_.hasta, meses: rep_.meses, empresa: rep_.empresa, cuenta_ref: rep_.flujoCuenta }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'flujo', 'No se pudo armar el FLUJO', r); return; }
      rep_.flujo = r.data;
      pintarFlujo();
    });
  }
  function pintarFlujo() {
    var x = H.x_, d = rep_.flujo, M = d.meses;
    var tot = function (val) { return M.reduce(function (s, m) { return s + ((val || {})[m] || 0); }, 0); };
    function suma(lista) { var o = {}; lista.forEach(function (l) { M.forEach(function (m) { o[m] = (o[m] || 0) + (l.valores[m] || 0); }); }); return o; }
    var ti = suma(d.ingresos), te = suma(d.egresos), mg = {}; M.forEach(function (m) { mg[m] = (ti[m] || 0) - (te[m] || 0); });
    var ocultas = 0;
    function fila(nombre, val, clase, tono, siempre) {
      var vs = M.map(function (m) { return (val || {})[m] || 0; }), total = vs.reduce(function (a, b) { return a + b; }, 0);
      if (!siempre && !rep_.vacias && !vs.some(Boolean)) { ocultas++; return ''; }
      var max = Math.max.apply(null, vs.map(Math.abs).concat([1]));
      return '<tr' + (clase ? ' class="' + clase + '"' : '') + (tono ? ' data-tono="' + tono + '"' : '') + '><th>' + H.txt(nombre) + '</th>' +
        vs.map(function (v) { return '<td class="fin4-n' + (v ? '' : ' fin4-cero') + '"' + (v && tono && !clase ? ' style="--h:' + (Math.abs(v) / max).toFixed(2) + '"' : '') + '>' + H.plata(v, '—') + '</td>'; }).join('') +
        '<td class="fin4-n fin4-tot' + (total < 0 ? ' fin2-neg' : '') + '">' + H.plata(total, '—') + '</td></tr>';
    }
    var sec = function (t2, ico) { return '<tr class="fin4-sec"><th colspan="' + (M.length + 2) + '"><span>' + U.ico(ico, 14) + H.txt(t2) + '</span></th></tr>'; };
    var avisos = M.filter(function (m) { var z = d.resumen[m]; return z.por_completar || z.falta; }).map(function (m) { var z = d.resumen[m]; return H.mesLargo(m) + ': ' + [z.falta ? z.falta + ' del banco sin anotar' : '', z.por_completar ? z.por_completar + ' fila(s) por completar' : ''].filter(Boolean).join(', '); });
    var max = Math.max.apply(null, M.map(function (m) { return Math.max(ti[m] || 0, te[m] || 0); }).concat([1]));
    var tI = tot(ti), tE = tot(te), tM = tI - tE;
    var cuerpo = sec('Ingresos', 'tendencia') + d.ingresos.map(function (l) { return fila(l.plan, l.valores, '', 'ok'); }).join('') + fila('Total ingresos', ti, 'fin4-subt', '', true) +
      sec('Egresos', 'dinero') + d.egresos.map(function (l) { return fila(l.plan, l.valores, '', 'critico'); }).join('') + fila('Total egresos', te, 'fin4-subt', '', true) +
      fila('Margen del mes', mg, 'fin4-res', '', true) +
      sec('Fondos de clientes (no son de la empresa)', 'caja') + fila('Recibido de clientes', d.fondos.recibido, '', 'info') + fila('Pagado por cuenta de clientes', d.fondos.pagado, '', 'info') + fila('Lo que sobró, cobrado como honorario', d.fondos.honorario, '', 'ok') + fila('Lo que sobró, a favor del cliente', d.fondos.a_favor, '', 'info') +
      sec('Otros (no son ingreso ni gasto)', 'capas') + fila('Traspasos entre cuentas', d.otros.traspasos, '', 'neutro') + fila('Préstamos recibidos', d.otros.prestamos_entran, '', 'neutro') + fila('Devoluciones de préstamos', d.otros.prestamos_salen, '', 'neutro') + fila('Aportes de socios', d.otros.aportes || {}, '', 'neutro') + fila('Sin completar', d.otros.sin_completar, '', 'alerta');
    var comparar = rep_.flujoVista === 'comparar', proy = rep_.flujoVista === 'proyectos', prest = rep_.flujoVista === 'prestamos', grupo = rep_.flujoVista === 'grupo';
    paginaVista('flujo', x.cab('flujo') + '<div class="sx2-pagina__cuerpo fin4 fin5">' +
      '<div class="fin5-barra fin5-entra" style="--i:0">' + selectorMes('js-f4-hasta', rep_.hasta, ultimosMeses(18), 'Hasta') +
        '<div class="fin5-seg" role="group" aria-label="Meses">' + [3, 6, 12].map(function (n) { return '<button type="button" class="js-f5-nmeses" data-n="' + n + '" aria-pressed="' + (n === rep_.meses) + '">' + n + ' meses</button>'; }).join('') + '</div>' +
        '<label class="fin5-select">' + U.ico('caja', 15) + '<select class="js-f4-flujo-cuenta" aria-label="Cuenta"><option value="">Todas las cuentas</option>' + (d.cuentas || []).map(function (c) { return '<option value="' + H.txt(c.id) + '"' + (c.id === d.cuenta_ref ? ' selected' : '') + '>' + H.txt(c.nombre) + '</option>'; }).join('') + '</select></label>' +
        (d.cuenta_ref ? '' : '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f4-empresa" aria-label="Empresa"><option value="">Todo el grupo</option>' + d.empresas.map(function (e) { return '<option' + (e === rep_.empresa ? ' selected' : '') + '>' + H.txt(e) + '</option>'; }).join('') + '</select></label>') +
        U.segmento([{ id: 'real', texto: 'Real', icono: 'tabla' }, { id: 'comparar', texto: 'Proyectado vs real', icono: 'diana' }, { id: 'proyectos', texto: 'Proyectos', icono: 'bandera' }, { id: 'grupo', texto: 'Entre empresas', icono: 'empresa' }, { id: 'prestamos', texto: 'Préstamos y aportes', icono: 'dinero' }], rep_.flujoVista, 'js-f5-flujo-vista') +
      '</div>' + (comparar ? flujoComparar(d, ti, te) + '</div>' : proy ? proyectosHtml() + '</div>' : prest ? prestamosHtml() + '</div>' : grupo ? grupoHtml() + '</div>' : '') +
      (comparar || proy || prest || grupo ? '' : '<section class="fin5-kpis" aria-label="Totales del período">' +
        H.kpi({ clave: 'fl-i', t: 'Ingresos', v: tI, ico: 'tendencia', tono: 'ok', sub: M.length + ' meses' }, 1) + H.kpi({ clave: 'fl-e', t: 'Egresos', v: -tE, ico: 'dinero', tono: 'critico', sub: 'gastos con plan de cuenta' }, 2) +
        H.kpi({ clave: 'fl-m', t: 'Margen', v: tM, ico: 'destello', tono: 'acento', sub: tI ? Math.round(tM / tI * 100) + '% de los ingresos' : '' }, 3) + H.kpi({ clave: 'fl-f', t: 'Fondos de clientes', v: tot(d.fondos.recibido), ico: 'caja', tono: 'info', sub: 'recibidos (aparte)' }, 4) +
      '</section>' +
      (avisos.length ? '<div class="fin5-aviso fin5-aviso--alerta fin5-entra" style="--i:4">' + U.ico('alerta', 16) + '<span><b>Hay filas sin completar</b> que todavía no entran al FLUJO. ' + H.txt(avisos.join(' · ')) + '</span></div>' : '') +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Ingresos y egresos por mes</h2><div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>Ingresos</span><span><i class="fin5-pt fin5-pt--critico"></i>Egresos</span><span><i class="fin5-pt fin5-pt--acento"></i>Margen</span></div></header>' +
        '<div class="fin5-graf" role="img" aria-label="Ingresos y egresos de los últimos ' + M.length + ' meses">' + M.map(function (m, k) {
          var a = ti[m] || 0, b = te[m] || 0, g = mg[m];
          return '<div class="fin5-graf__col" style="--i:' + k + '" tabindex="0"><div class="fin5-graf__barras">' +
            '<span class="fin5-bar fin5-bar--ing"' + H.crece('fi-' + m + rep_.empresa, a / max * 100, 'height') + '></span><span class="fin5-bar fin5-bar--egr"' + H.crece('fe-' + m + rep_.empresa, b / max * 100, 'height') + '></span>' +
            '<div class="fin5-graf__tip" role="tooltip"><b>' + H.txt(H.mesLargo(m)) + '</b><span><i class="fin5-pt fin5-pt--ok"></i>Ingresos ' + H.plata(a) + '</span><span><i class="fin5-pt fin5-pt--critico"></i>Egresos ' + H.plata(b) + '</span><span><i class="fin5-pt fin5-pt--acento"></i>Margen ' + H.plata(g) + '</span></div></div>' +
            '<b class="fin5-graf__m' + (g < 0 ? ' fin2-neg' : '') + '">' + (g > 0 ? '+' : '') + H.plata(g, '—') + '</b><span class="fin5-graf__mes">' + H.txt(H.mesCorto(m)) + '</span></div>';
        }).join('') + '</div></section>' +
      '<section class="fin5-card fin5-entra" style="--i:6"><header class="fin5-card__cab"><h2>Por plan de cuenta</h2><button type="button" class="fin5-chip js-f5-vacias" aria-pressed="' + rep_.vacias + '">' + U.ico(rep_.vacias ? 'ojo' : 'filtro', 13) + '<b class="js-f5-vacias-t"></b></button></header>' +
        '<div class="fin4-rep fin5-flujo"><table class="fin4-tab"><thead><tr><th>Plan de cuenta</th>' + M.map(function (m) { return '<th class="fin4-n">' + H.txt(H.mesCorto(m)) + '</th>'; }).join('') + '<th class="fin4-n">Total</th></tr></thead><tbody>' + cuerpo + '</tbody></table></div></section>' +
      '<p class="fin5-nota">Sale solo de la planilla: cada fila cae en su plan de cuenta. El dinero de los clientes (IVA, imposiciones), los traspasos entre cuentas y los préstamos van aparte, para no inflar los ingresos ni los gastos.</p></div>'));
    var bt = x.raiz().querySelector('.js-f5-vacias-t'); if (bt) bt.textContent = rep_.vacias ? 'Ocultar planes sin movimiento' : 'Mostrar ' + ocultas + ' plan(es) sin movimiento';
    H.activar(x.raiz());
  }

  // Proyectado (presupuesto) frente a lo real, por plan de cuenta y por mes.
  function flujoComparar(d, ti, te) {
    var P = d.proyectado || { ingresos: {}, egresos: {}, estado: 'SIN_PRESUPUESTO' };
    // Solo los meses que ya tienen planilla: un mes sin datos no es «0 % cumplido», es un mes sin anotar.
    var M = d.meses.filter(function (m) { return (ti[m] || 0) || (te[m] || 0); }), sinDatos = d.meses.length - M.length;
    if (!M.length && P.estado !== 'SIN_PRESUPUESTO') return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('diana', 26) + '</span><h3>Todavía no hay meses con planilla para comparar</h3><p>Elige otro período o completa la planilla.</p></div>';
    if (P.estado === 'SIN_PRESUPUESTO') return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('diana', 26) + '</span><h3>Todavía no hay flujo proyectado</h3><p>El proyectado sale del presupuesto de la empresa: cuánto se espera de cada ingreso y gasto, mes a mes (sueldos, arriendo, imposiciones, IVA…). Cárgalo una vez y aquí se compara solo con lo real de la planilla.</p>' + U.boton({ texto: 'Ir a Presupuesto', icono: 'derecha', variante: 'primario', clase: 'js-f5-ir-presupuesto' }) + '</div>';
    var tot = function (o) { return M.reduce(function (s, m) { return s + ((o || {})[m] || 0); }, 0); };
    var suma = function (obj) { var o = {}; Object.keys(obj).forEach(function (k) { M.forEach(function (m) { o[m] = (o[m] || 0) + ((obj[k] || {})[m] || 0); }); }); return o; };
    var pi = suma(P.ingresos), pe = suma(P.egresos);
    var real = function (lista) { var o = {}; lista.forEach(function (l) { o[l.plan] = l.valores; }); return o; };
    var ri = real(d.ingresos), re = real(d.egresos);
    function tabla(proy, rea, gasto) {
      var planes = Object.keys(proy).concat(Object.keys(rea).filter(function (k) { return tot(rea[k]) && !proy[k]; }));
      return planes.filter(function (k) { return tot(proy[k]) || tot(rea[k]); }).map(function (k) {
        var p = tot(proy[k]), r = tot(rea[k]), dif = r - p, pc = p ? Math.round(r / p * 100) : null, malo = gasto ? dif > 0 : dif < 0;
        return '<tr><th>' + H.txt(k) + (proy[k] ? '' : ' <small class="fin5-tenue">sin proyectar</small>') + '</th><td class="fin4-n">' + H.plata(p, '—') + '</td><td class="fin4-n">' + H.plata(r, '—') + '</td>' +
          '<td class="fin4-n ' + (dif ? (malo ? 'fin2-neg' : 'fin2-pos') : '') + '">' + (dif > 0 ? '+' : '') + H.plata(dif, '—') + '</td>' +
          '<td><div class="fin5-cumple"><span class="fin5-cumple__b fin5-cumple__b--' + (malo ? 'mal' : 'bien') + '" style="width:' + Math.min(100, pc === null ? 100 : pc) + '%"></span></div><small>' + (pc === null ? 'no proyectado' : pc + ' %') + '</small></td></tr>';
      }).join('');
    }
    var PI = tot(pi), PE = tot(pe), RI = tot(ti), RE = tot(te);
    var pct = function (r, p) { return p ? Math.round(r / p * 100) + ' % de lo proyectado' : 'sin proyectar'; };
    var meses = '<table class="fin4-tab fin5-comp-mes"><thead><tr><th></th>' + M.map(function (m) { return '<th class="fin4-n">' + H.txt(H.mesCorto(m)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      [['Ingresos proyectados', pi, ''], ['Ingresos reales', ti, 'ok'], ['Egresos proyectados', pe, ''], ['Egresos reales', te, 'critico']].map(function (r) { return '<tr' + (r[2] ? ' data-tono="' + r[2] + '"' : ' class="fin5-tenue"') + '><th>' + r[0] + '</th>' + M.map(function (m) { return '<td class="fin4-n">' + H.plata((r[1] || {})[m] || 0, '—') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '<tr class="fin4-res"><th>Margen real − proyectado</th>' + M.map(function (m) { var v = ((ti[m] || 0) - (te[m] || 0)) - ((pi[m] || 0) - (pe[m] || 0)); return '<td class="fin4-n ' + (v < 0 ? 'fin2-neg' : v > 0 ? 'fin2-pos' : '') + '">' + (v > 0 ? '+' : '') + H.plata(v, '—') + '</td>'; }).join('') + '</tr></tbody></table>';
    var cab = '<thead><tr><th>Plan de cuenta</th><th class="fin4-n">Proyectado</th><th class="fin4-n">Real</th><th class="fin4-n">Diferencia</th><th>Cumplimiento</th></tr></thead>';
    return (P.estado === 'BORRADOR' ? '<div class="fin5-aviso fin5-aviso--alerta fin5-entra">' + U.ico('info', 16) + '<span>El proyectado es un <b>borrador</b> del presupuesto (todavía no se aprueba). Se aprueba en Informes → Presupuesto.</span></div>' : '') +
      (sinDatos ? '<p class="fin5-nota">' + U.ico('info', 13) + ' Se comparan solo los ' + M.length + ' mes(es) con planilla (' + M.map(H.mesCorto).join(', ') + '); ' + sinDatos + ' mes(es) del período todavía no tienen movimientos anotados.</p>' : '') +
      '<section class="fin5-kpis" aria-label="Proyectado vs real">' +
        H.kpi({ clave: 'fc-i', t: 'Ingresos reales', v: RI, ico: 'tendencia', tono: 'ok', sub: pct(RI, PI) + ' (' + H.plata(PI) + ')' }, 1) +
        H.kpi({ clave: 'fc-e', t: 'Egresos reales', v: -RE, ico: 'dinero', tono: 'critico', sub: pct(RE, PE) + ' (' + H.plata(PE) + ')' }, 2) +
        H.kpi({ clave: 'fc-m', t: 'Margen real', v: RI - RE, ico: 'destello', tono: 'acento', sub: 'proyectado ' + H.plata(PI - PE) }, 3) +
        H.kpi({ clave: 'fc-d', t: 'Diferencia de margen', v: (RI - RE) - (PI - PE), ico: 'diana', tono: (RI - RE) >= (PI - PE) ? 'ok' : 'critico', sub: (RI - RE) >= (PI - PE) ? 'mejor que lo proyectado' : 'peor que lo proyectado' }, 4) +
      '</section>' +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Mes a mes</h2></header><div class="fin4-rep">' + meses + '</div></section>' +
      '<section class="fin5-card fin5-entra" style="--i:6"><header class="fin5-card__cab"><h2>Por plan de cuenta (total del período)</h2></header><div class="fin4-rep fin5-flujo"><table class="fin4-tab fin5-comp">' + cab + '<tbody>' +
        '<tr class="fin4-sec"><th colspan="5"><span>' + U.ico('tendencia', 14) + 'Ingresos</span></th></tr>' + tabla(P.ingresos, ri, false) +
        '<tr class="fin4-sec"><th colspan="5"><span>' + U.ico('dinero', 14) + 'Egresos</span></th></tr>' + tabla(P.egresos, re, true) + '</tbody></table></div></section>' +
      '<p class="fin5-nota">Lo proyectado sale del presupuesto (Informes → Presupuesto); lo real, de la planilla. En verde, lo que va mejor que lo proyectado (más ingresos o menos gastos). <button type="button" class="sx2-enlace js-f5-ir-presupuesto">Editar el presupuesto</button></p>';
  }
  // Proyectos financiados por clientes: meta mensual, aporte de cada cliente (su % de lo que paga) y cumplimiento.
  function pedirFinanciamiento() {
    H.x_.api('finanzasFinanciamiento', { hasta: rep_.hasta, meses: rep_.meses }).then(function (r) {
      if (!r || !r.ok) { H.error(r, 'No se pudieron calcular los proyectos.'); return; }
      rep_.fin = r.data; rep_.finClave = rep_.hasta + '|' + rep_.meses; if (rep_.flujoVista === 'proyectos') pintarFlujo();
    });
  }
  function proyectosHtml() {
    if (!rep_.fin || rep_.finClave !== rep_.hasta + '|' + rep_.meses) { pedirFinanciamiento(); return U.esqueleto('tabla', 6); }
    var d = rep_.fin, M = d.meses_con_datos.length ? d.meses_con_datos : d.meses, ult = d.ultimo;
    var pl = H.puede('PLANIFICAR'), pc = H.puede('CLIENTES');
    var agregar = pl ? U.boton({ texto: 'Agregar proyecto a financiar', icono: 'nueva', sm: true, variante: 'primario', clase: 'js-f5-proy-nuevo' }) : '';
    if (!d.proyectos.length) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('bandera', 26) + '</span><h3>Todavía no hay proyectos financiados por clientes</h3><p>Por ejemplo, el podcast: se le pone una meta mensual y se eligen los clientes que lo financian con un porcentaje de lo que pagan. SIGSO suma lo que aporta cada uno según la planilla y muestra si se cumple la meta.</p>' + agregar + '</div>';
    var MT = d.proyectos.reduce(function (a, p) { return a + p.meta_mensual; }, 0), AT = d.proyectos.reduce(function (a, p) { return a + p.aporte_mes; }, 0);
    return '<section class="fin5-kpis" aria-label="Proyectos">' +
        H.kpi({ clave: 'pr-n', t: 'Proyectos', v: d.proyectos.length, fmt: 'n', ico: 'bandera', tono: 'neutro', sub: d.proyectos.reduce(function (a, p) { return a + p.clientes.length; }, 0) + ' cliente(s) los financian' }, 1) +
        H.kpi({ clave: 'pr-m', t: 'Meta mensual', v: MT, ico: 'diana', tono: 'acento', sub: 'la suma de las metas' }, 2) +
        H.kpi({ clave: 'pr-a', t: 'Aportado en ' + mesNombreLargo(ult), v: AT, ico: 'dinero', tono: AT >= MT && MT ? 'ok' : 'alerta', sub: MT ? Math.round(AT / MT * 100) + ' % de la meta' : 'sin meta' }, 3) +
      '</section>' +
      '<div class="fin5-proy-acc">' + agregar + '</div>' +
      '<div class="fin5-proy-lista">' + d.proyectos.map(function (p, k) {
        var pct = p.cumplimiento_mes, max = Math.max.apply(null, M.map(function (m) { return p.por_mes[m] || 0; }).concat([p.meta_mensual, 1]));
        return '<article class="fin5-card fin5-proy fin5-entra" style="--i:' + (k + 4) + '"><header class="fin5-card__cab"><div><h2>' + H.txt(p.nombre) + '</h2><small class="fin5-tenue">' + H.txt([p.codigo, p.fuente].filter(Boolean).join(' · ')) + '</small></div>' +
            (pl ? '<button type="button" class="fin5-mini js-f5-proy-meta" data-id="' + H.txt(p.id) + '">' + U.ico('diana', 13) + 'Meta</button>' : '') + (pc ? '<button type="button" class="fin5-mini js-f5-proy-cli" data-id="' + H.txt(p.id) + '">' + U.ico('nueva', 13) + 'Cliente</button>' : '') + '</header>' +
          '<div class="fin5-proy__meta"><div><small>Aportado en ' + H.txt(mesNombreLargo(ult)) + '</small><b>' + H.plata(p.aporte_mes) + '</b><span>' + (p.meta_mensual ? 'de ' + H.plata(p.meta_mensual) + ' al mes' : 'sin meta mensual') + '</span></div>' +
            (pct !== null ? '<div class="fin5-proy__pct fin5-proy__pct--' + (pct >= 100 ? 'ok' : pct >= 60 ? 'medio' : 'bajo') + '"><b>' + pct + ' %</b><small>de la meta</small></div>' : '') + '</div>' +
          (p.meta_mensual ? '<div class="fin5-progreso fin5-progreso--' + (pct >= 100 ? 'ok' : 'info') + '"><span style="width:' + Math.min(100, pct || 0) + '%"></span></div>' : '') +
          (p.meta_total ? '<p class="fin5-nota">Acumulado ' + H.plata(p.aporte_total) + ' de ' + H.plata(p.meta_total) + ' (' + (p.avance_total || 0) + ' %).</p>' : '') +
          '<div class="fin5-proy__meses" role="img" aria-label="Aporte por mes">' + M.map(function (m) { var v = p.por_mes[m] || 0; return '<div><span class="fin5-proy__bar' + (p.meta_mensual && v < p.meta_mensual ? ' fin5-proy__bar--bajo' : '') + '" style="height:' + Math.max(3, v / max * 100).toFixed(0) + '%" title="' + H.txt(H.mesCorto(m) + ': ' + H.plata(v)) + '"></span><small>' + H.txt(H.mesCorto(m)) + '</small></div>'; }).join('') +
            (p.meta_mensual ? '<i class="fin5-proy__linea" style="bottom:' + (16 + p.meta_mensual / max * 80).toFixed(0) + 'px" title="Meta mensual"></i>' : '') + '</div>' +
          (p.clientes.length ? '<table class="fin4-tab fin5-proy__cli"><thead><tr><th>Cliente</th><th class="fin4-n">%</th><th class="fin4-n">Esperado</th><th class="fin4-n">Aportó en ' + H.txt(H.mesCorto(ult)) + '</th><th class="fin4-n">Acumulado</th></tr></thead><tbody>' + p.clientes.map(function (c) {
            return '<tr><th>' + H.txt(c.cliente) + (c.vigente && !c.aporte_mes ? ' ' + U.badge('sin aporte', 'alerta') : '') + '</th><td class="fin4-n">' + c.porcentaje + ' %</td><td class="fin4-n">' + H.plata(c.esperado_mes, '—') + '</td><td class="fin4-n">' + H.plata(c.aporte_mes, '—') + '</td><td class="fin4-n">' + H.plata(c.aporte_total, '—') + '</td></tr>';
          }).join('') + '</tbody></table>' : '<p class="fin5-nota">Todavía no tiene clientes que lo financien.</p>') +
          (p.sin_aportar.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>En ' + H.txt(mesNombreLargo(ult)) + ' no aportaron: ' + H.txt(p.sin_aportar.join(', ')) + ' (no pagaron honorarios ese mes).</span></div>' : '') +
        '</article>';
      }).join('') + '</div>' +
      '<p class="fin5-nota">' + H.txt(d.formulas.aporte) + '. Esperado: ' + H.txt(d.formulas.esperado).toLowerCase() + '. Los porcentajes se cambian con fecha («Cliente»), así la historia no cambia.</p>';
  }
  // v5.9 · Préstamos y aportes: la plata que entra «de afuera» (gerencia, socios, terceros) y lo que falta devolver.
  var EST_PREST_ = { POR_DEVOLVER: ['Por devolver', 'alerta'], VENCIDO: ['Vencido', 'critico'], DEVUELTO: ['Devuelto', 'ok'], APORTE: ['Aporte', 'info'], SIN_MOVIMIENTO: ['Sin movimientos', 'neutro'] };
  function pedirPrestamos() {
    H.x_.api('finanzasPrestamosSocios', {}).then(function (r) {
      if (!r || !r.ok) { H.error(r, 'No se pudieron calcular los préstamos.'); return; }
      rep_.pres = r.data; if (rep_.flujoVista === 'prestamos') pintarFlujo();
    });
  }
  function prestamosHtml() {
    if (!rep_.pres) { pedirPrestamos(); return U.esqueleto('tabla', 6); }
    var d = rep_.pres, T = d.totales, pl = H.puede('PLANIFICAR');
    var agregar = pl ? U.boton({ texto: 'Ficha de un prestamista', icono: 'nueva', sm: true, variante: 'primario', clase: 'js-f5-pres-ficha' }) : '';
    var como = '<p class="fin5-nota">' + U.ico('info', 13) + ' ' + H.txt(d.como) + '</p>';
    if (!d.prestamistas.length) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('dinero', 26) + '</span><h3>Todavía no hay préstamos ni aportes anotados</h3><p>' + H.txt(d.como) + '</p>' + agregar + '</div>';
    return '<section class="fin5-kpis" aria-label="Préstamos y aportes">' +
        H.kpi({ clave: 'pr-d', t: 'Por devolver', v: T.por_devolver, ico: 'reloj', tono: T.por_devolver ? 'alerta' : 'ok', sub: T.prestamistas + ' prestamista(s)' + (T.vencido ? ' · vencido ' + H.plata(T.vencido) : '') }, 1) +
        H.kpi({ clave: 'pr-e', t: 'Prestado en total', v: T.entro, ico: 'dinero', tono: 'neutro', sub: 'devuelto ' + H.plata(T.devuelto) }, 2) +
        H.kpi({ clave: 'pr-a', t: 'Aportes de socios', v: T.aportes, ico: 'equipo', tono: 'info', sub: 'no se devuelven' }, 3) +
      '</section><div class="fin5-proy-acc">' + agregar + '</div>' +
      '<div class="fin5-proy-lista">' + d.prestamistas.map(function (g, k) {
        var e = EST_PREST_[g.estado] || ['', 'neutro'];
        return '<article class="fin5-card fin5-proy fin5-entra" style="--i:' + (k + 4) + '"><header class="fin5-card__cab"><div><h2>' + H.txt(g.nombre) + ' ' + U.badge(e[0], e[1]) + '</h2><small class="fin5-tenue">' + H.txt(g.tipo_nombre + (g.fecha_devolucion ? ' · devolver antes del ' + H.corta(g.fecha_devolucion) + '-' + g.fecha_devolucion.slice(2, 4) : '') + (g.nota ? ' · ' + g.nota : '')) + '</small></div>' +
            (pl ? '<button type="button" class="fin5-mini js-f5-pres-ficha" data-n="' + H.txt(g.nombre) + '">' + U.ico('editar', 13) + 'Ficha</button>' : '') + '</header>' +
          '<div class="fin5-proy__meta"><div><small>Falta devolver</small><b class="' + (g.saldo > 0 ? 'fin2-neg' : '') + '">' + H.plata(g.saldo) + '</b><span>prestó ' + H.plata(g.entro) + ' · devuelto ' + H.plata(g.devuelto) + (g.acordado ? ' · acordado ' + H.plata(g.acordado) : '') + '</span></div>' +
            (g.aportes ? '<div class="fin5-proy__pct fin5-proy__pct--medio"><b>' + H.txt(H.compacto(g.aportes)) + '</b><small>aportes</small></div>' : '') + '</div>' +
          (g.entro ? '<div class="fin5-progreso fin5-progreso--' + (g.saldo > 0 ? 'info' : 'ok') + '"><span style="width:' + Math.min(100, Math.round(g.devuelto / g.entro * 100)) + '%"></span></div>' : '') +
          (g.movimientos.length ? '<table class="fin4-tab fin5-proy__cli"><thead><tr><th>Fecha</th><th>Qué</th><th>Cuenta</th><th class="fin4-n">Monto</th></tr></thead><tbody>' + g.movimientos.map(function (m) {
            return '<tr><td class="fin2-num">' + H.txt(H.corta(m.fecha) + '-' + String(m.fecha).slice(2, 4)) + '</td><td>' + H.txt(m.tipo === 'entra' ? 'Préstamo recibido' : m.tipo === 'devuelve' ? 'Devolución' : 'Aporte') + '</td><td>' + H.txt(m.cuenta) + '</td><td class="fin4-n ' + (m.monto < 0 ? 'fin2-neg' : 'fin2-pos') + '">' + H.plata(m.monto) + '</td></tr>';
          }).join('') + '</tbody></table>' : '<p class="fin5-nota">Sin movimientos en la planilla todavía.</p>') +
          (g.vencido ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>Pasó la fecha acordada y faltan ' + H.plata(g.saldo) + ' por devolver.</span></div>' : '') +
        '</article>';
      }).join('') + '</div>' + como;
  }
  // B2 (15-12-2026) · Cuenta corriente entre empresas del grupo: préstamos y lo pagado por cuenta de otra empresa.
  function pedirGrupo() {
    H.x_.api('finanzasEntreEmpresas', {}).then(function (r) {
      if (!r || !r.ok) { H.error(r, 'No se pudo calcular la cuenta entre empresas.'); return; }
      rep_.grupo = r.data; if (rep_.flujoVista === 'grupo') pintarFlujo();
    });
  }
  function fechaCorta(f) { return f ? H.corta(f) + '-' + String(f).slice(2, 4) : ''; }
  function grupoHtml() {
    if (!rep_.grupo) { pedirGrupo(); return U.esqueleto('tabla', 6); }
    var d = rep_.grupo, T = d.totales;
    var como = '<p class="fin5-nota">' + U.ico('info', 13) + ' ' + H.txt(d.como) + '</p>';
    if (!d.empresas.length) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('empresa', 26) + '</span><h3>No hay movimientos entre empresas</h3><p>' + H.txt(d.como) + '</p></div>';
    return '<section class="fin5-kpis" aria-label="Cuenta entre empresas">' +
        H.kpi({ clave: 'ge-d', t: 'Le deben', v: T.le_deben, ico: 'reloj', tono: T.le_deben ? 'alerta' : 'ok', sub: 'empresas del grupo que deben' }, 1) +
        H.kpi({ clave: 'ge-p', t: 'Debe a otras', v: T.debe, ico: 'dinero', tono: 'neutro', sub: 'lo que entró y hay que devolver' }, 2) +
        H.kpi({ clave: 'ge-n', t: 'Neto', v: -T.neto, ico: 'capas', tono: 'acento', sub: T.neto <= 0 ? 'a favor de la cuenta' : 'en contra de la cuenta' }, 3) +
      '</section>' +
      (T.sin_verificar ? '<div class="fin5-aviso fin5-aviso--info">' + U.ico('info', 15) + '<span>' + T.sin_verificar + ' movimiento(s) todavía esperan la cartola: el saldo puede cambiar.</span></div>' : '') +
      '<div class="fin5-proy-lista">' + d.empresas.map(function (g, k) {
        var debe = g.saldo < 0, txtSaldo = debe ? g.empresa + ' le debe a ' + g.de : g.saldo > 0 ? g.de + ' le debe a ' + g.empresa : 'Al día';
        var est = !g.saldo ? ['Al día', 'ok'] : g.dias > 60 ? ['Más de 60 días', 'critico'] : g.dias > 30 ? ['Más de 30 días', 'alerta'] : ['Reciente', 'info'];
        return '<article class="fin5-card fin5-proy fin5-entra" style="--i:' + (k + 4) + '"><header class="fin5-card__cab"><div><h2>' + H.txt(g.empresa) + ' ' + U.badge(est[0], est[1]) + '</h2><small class="fin5-tenue">' +
            H.txt(txtSaldo + (g.desde && g.saldo ? ' · desde el ' + fechaCorta(g.desde) + ' (' + g.dias + ' días)' : '') + (g.ultimo_pago ? ' · último pago recibido ' + fechaCorta(g.ultimo_pago) : ' · nunca ha devuelto')) + '</small></div></header>' +
          '<div class="fin5-proy__meta"><div><small>Saldo</small><b class="' + (debe ? 'fin2-neg' : '') + '">' + H.plata(Math.abs(g.saldo)) + '</b><span>salió ' + H.plata(g.salio) + ' · entró ' + H.plata(g.entro) + '</span></div></div>' +
          '<table class="fin4-tab fin5-proy__cli"><thead><tr><th>De qué</th><th class="fin4-n">Salió</th><th class="fin4-n">Entró</th><th class="fin4-n">Saldo</th></tr></thead><tbody>' + g.conceptos.map(function (c) {
            return '<tr><td>' + H.txt(c.concepto) + ' <small class="fin5-tenue">(' + c.n + ')</small></td><td class="fin4-n">' + H.plata(c.salio) + '</td><td class="fin4-n">' + H.plata(c.entro) + '</td><td class="fin4-n ' + (c.saldo < 0 ? 'fin2-neg' : 'fin2-pos') + '">' + H.plata(c.saldo) + '</td></tr>';
          }).join('') + '</tbody></table>' +
          '<details class="fin2-p"><summary>Ver los ' + g.movimientos.length + ' movimientos</summary><table class="fin4-tab fin5-proy__cli"><thead><tr><th>Fecha</th><th>De qué</th><th>Detalle</th><th class="fin4-n">Monto</th></tr></thead><tbody>' + g.movimientos.map(function (m) {
            return '<tr><td class="fin2-num">' + H.txt(fechaCorta(m.fecha)) + (m.verificado ? '' : ' ' + U.badge('sin cartola', 'neutro')) + '</td><td>' + H.txt(m.concepto) + '</td><td>' + H.txt(m.nota || m.nombre || m.glosa) + '</td><td class="fin4-n ' + (m.monto < 0 ? 'fin2-neg' : 'fin2-pos') + '">' + H.plata(m.monto) + '</td></tr>';
          }).join('') + '</tbody></table></details>' +
        '</article>';
      }).join('') + '</div>' + como;
  }
  function formPrestamista(nombre) {
    var d = rep_.pres || { prestamistas: [], tipos: {} }, g = nombre ? d.prestamistas.filter(function (x) { return x.nombre === nombre; })[0] : null;
    U.formulario({ titulo: g ? 'Ficha de ' + g.nombre : 'Ficha de un prestamista', boton: 'Guardar',
      campos: U.campo('Nombre (como va en la planilla)', '<input name="nombre" class="sx2-input" maxlength="120" required value="' + H.txt(g ? g.nombre : '') + '"' + (g ? ' readonly' : '') + ' placeholder="ROGELIO">', 'El mismo texto de la columna NOMBRE.') +
        U.campo('Quién es', '<select name="tipo" class="sx2-input"><option value="">Sin definir</option>' + Object.keys(d.tipos || {}).map(function (k) { return '<option value="' + k + '"' + (g && g.tipo === k ? ' selected' : '') + '>' + H.txt(d.tipos[k]) + '</option>'; }).join('') + '</select>') +
        U.campo('Monto acordado (opcional)', '<input name="acordado" class="sx2-input" inputmode="decimal" value="' + (g && g.acordado ? H.plata(g.acordado) : '') + '" placeholder="$2.000.000">') +
        U.campo('Devolver antes del (opcional)', '<input name="fecha_devolucion" type="date" class="sx2-input" value="' + H.txt(g ? g.fecha_devolucion : '') + '">', 'Si pasa la fecha y queda saldo, se marca vencido.') +
        U.campo('Nota', '<input name="nota" class="sx2-input" maxlength="300" value="' + H.txt(g ? g.nota : '') + '" placeholder="Para sueldos de octubre">'),
      enviar: function (v) { return H.x_.api('finanzasGuardarPrestamista', v); },
      aviso: 'Guardado.', listo: function () { rep_.pres = null; pintarFlujo(); } });
  }
  function mesNombreLargo(p) { return H.mesLargo(p).split(' ')[0]; }
  function formMetaProyecto(id) {
    var d = rep_.fin, p = id ? d.proyectos.filter(function (x) { return x.id === id; })[0] : null;
    var campos = (p ? '' : U.campo('Proyecto', '<select name="proyecto_id" class="sx2-input"><option value="">Uno nuevo…</option>' + d.disponibles.map(function (q) { return '<option value="' + H.txt(q.id) + '">' + H.txt(q.nombre + (q.codigo ? ' (' + q.codigo + ')' : '')) + '</option>'; }).join('') + '</select>', 'Los proyectos de SIGSO, o uno nuevo solo para Finanzas.') +
        U.campo('Nombre del proyecto nuevo', '<input name="nombre" class="sx2-input" maxlength="160" placeholder="Podcast">') + U.campo('Código', '<input name="codigo" class="sx2-input" maxlength="20" placeholder="POD">')) +
      U.campo('Meta mensual', '<input name="meta_mensual" class="sx2-input" inputmode="decimal" value="' + (p && p.meta_mensual ? H.plata(p.meta_mensual) : '') + '" placeholder="$500.000">', 'Cuánto debe financiarse cada mes.') +
      U.campo('Meta total (opcional)', '<input name="meta_total" class="sx2-input" inputmode="decimal" value="' + (p && p.meta_total ? H.plata(p.meta_total) : '') + '" placeholder="$6.000.000">') +
      U.campo('Nota', '<input name="nota" class="sx2-input" maxlength="300" value="' + H.txt(p ? p.nota : '') + '">');
    U.formulario({ titulo: p ? 'Meta de ' + p.nombre : 'Proyecto a financiar', boton: 'Guardar', campos: campos,
      enviar: function (v) {
        var pid = p ? p.id : v.proyecto_id;
        var meta = function (idp) { return H.x_.api('finanzasGuardarMetaProyecto', { proyecto_id: idp, meta_mensual: v.meta_mensual, meta_total: v.meta_total, nota: v.nota }); };
        if (pid) return meta(pid);
        if (!v.nombre || !v.codigo) return Promise.resolve({ ok: false, message: 'Elige un proyecto o escribe el nombre y el código del nuevo.' });
        return H.x_.api('finanzasGuardarProyecto', { codigo: v.codigo, nombre: v.nombre }).then(function (r) { return r && r.ok ? meta('leg:' + v.codigo.trim().slice(0, 20)) : r; });
      }, aviso: 'Guardado.', listo: function () { rep_.fin = null; pintarFlujo(); } });
  }
  function formClienteProyecto(id) {
    var d = rep_.fin, p = d.proyectos.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    U.formulario({ titulo: 'Cliente que financia ' + p.nombre, boton: 'Guardar',
      campos: U.campo('Cliente', '<select name="cliente_id" class="sx2-input" required><option value="">Elige…</option>' + d.clientes.map(function (c) { return '<option value="' + H.txt(c.id) + '">' + H.txt(c.nombre) + '</option>'; }).join('') + '</select>') +
        U.campo('Porcentaje de lo que paga', '<input name="porcentaje" class="sx2-input" inputmode="decimal" required placeholder="20">', 'Qué parte de sus honorarios va a este proyecto.') +
        U.campo('Desde', '<input name="desde" type="date" class="sx2-input" value="' + H.hoy() + '">', 'Si ya financiaba el proyecto, el porcentaje anterior se cierra el día antes.'),
      enviar: function (v) { return H.x_.api('finanzasGuardarAsignacion', { cliente_id: v.cliente_id, proyecto_id: p.id, porcentaje: v.porcentaje, desde: v.desde }); },
      aviso: 'Guardado.', listo: function () { rep_.fin = null; pintarFlujo(); } });
  }
  // ---- Saldo por cliente ----------------------------------------------------------------
  function verSaldos(x) {
    H.x_ = x; H.enlazar();
    rep_.periodo = H.mesComun(x) || rep_.periodo || H.hoy().slice(0, 7);
    var t = x.turno();
    if (!atenuar('saldos')) x.pagina(x.cab('saldos') + U.esqueleto('tabla', 12));
    x.api('finanzasHojaClientes', { periodo: rep_.periodo }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'saldos', 'No se pudo calcular', r); return; }
      rep_.saldos = r.data;
      var d = r.data, l = d.clientes;
      var tot = l.reduce(function (s, c) { s.saldo += c.saldo; s.deuda += c.deuda; s.hon += c.honorarios_mes; if (c.saldo < 0) s.neg++; return s; }, { saldo: 0, deuda: 0, hon: 0, neg: 0 });
      paginaVista('saldos', x.cab('saldos') + '<div class="sx2-pagina__cuerpo fin4 fin5">' +
        '<div class="fin5-barra fin5-entra" style="--i:0">' + selectorMes('js-f4-periodo', rep_.periodo, ultimosMeses(18), 'Hasta') + '<span class="fin5-barra__mes">Saldo acumulado desde ' + H.txt(H.mesLargo(d.desde)) + '</span></div>' +
        '<section class="fin5-kpis" aria-label="Totales">' +
          H.kpi({ clave: 'sc-s', t: 'Dinero de clientes en la cuenta', v: tot.saldo, ico: 'caja', tono: 'acento', sub: 'recibido − pagado − cobrado' }, 1) +
          H.kpi({ clave: 'sc-h', t: 'Honorarios de ' + H.mesLargo(d.periodo), v: tot.hon, ico: 'dinero', tono: 'ok' }, 2) +
          H.kpi({ clave: 'sc-d', t: 'Facturas por cobrar', v: tot.deuda, ico: 'recibo', tono: 'alerta' }, 3) +
          H.kpi({ clave: 'sc-n', t: 'Clientes en negativo', v: tot.neg, fmt: 'n', ico: 'alerta', tono: tot.neg ? 'critico' : 'neutro', sub: 'se pagó más de lo que mandaron' }, 4) +
        '</section>' +
        (l.length ? '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>' + l.length + ' cliente(s)</h2><label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-cli" placeholder="Buscar cliente…" value="' + H.txt(rep_.buscaCli) + '" aria-label="Buscar cliente"></label></header>' +
          '<div class="fin4-rep"><table class="fin4-tab fin5-tab-cli"><thead><tr><th>Cliente</th><th class="fin4-n">Honorarios del mes</th><th class="fin4-n">Fondos recibidos</th><th class="fin4-n">Pagado por él</th><th class="fin4-n">Sobró, cobrado</th><th class="fin5-col-saldo">Saldo de fondos</th><th class="fin4-n">Debe en facturas</th></tr></thead><tbody class="js-f5-cli">' + cuerpoSaldos() + '</tbody></table></div></section>'
          : H.vacioHtml('equipo', 'Sin clientes con movimiento', 'Aparecen cuando la planilla tiene filas con su nombre.')) +
        '<p class="fin5-nota">Saldo de fondos = lo que el cliente mandó para sus obligaciones − lo que se pagó por él − lo que sobró y se cobró como honorario. Un saldo negativo es dinero que hay que pedirle. «Sin ficha»: el nombre de la planilla no está enlazado a un cliente de SIGSO.</p></div>');
      H.activar(x.raiz());
    });
  }
  function cuerpoSaldos() {
    var l = rep_.saldos.clientes, q = H.norm(rep_.buscaCli).trim();
    var max = Math.max.apply(null, l.map(function (c) { return Math.abs(c.saldo); }).concat([1]));
    var ver = l.filter(function (c) { return !q || H.norm(c.cliente).indexOf(q) !== -1; });
    if (!ver.length) return '<tr class="fin5-sin"><td colspan="7">' + U.ico('lupa', 16) + ' Ningún cliente coincide con «' + H.txt(rep_.buscaCli) + '».</td></tr>';
    return ver.map(function (c, i) {
      var pct = Math.abs(c.saldo) / max * 50;
      return '<tr style="--i:' + Math.min(i, 24) + '"><th><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (c.cliente.charCodeAt(0) % 5) + '">' + H.txt(H.iniciales(c.cliente)) + '</span><span class="fin5-cli__n">' + H.txt(c.cliente) + (c.sin_ficha ? '<small class="fin5-etq">sin ficha</small>' : '') + '</span></span></th>' +
        '<td class="fin4-n">' + H.plata(c.honorarios_mes, '—') + '</td><td class="fin4-n">' + H.plata(c.recibido, '—') + '</td><td class="fin4-n">' + H.plata(c.pagado, '—') + '</td><td class="fin4-n">' + H.plata(c.cobrado, '—') + '</td>' +
        '<td class="fin5-col-saldo"><div class="fin5-saldo"><div class="fin5-div"><span class="fin5-div__eje"></span><span class="fin5-div__bar fin5-div__bar--' + (c.saldo < 0 ? 'neg' : 'pos') + '" style="width:' + pct.toFixed(1) + '%"></span></div><b class="' + (c.saldo < 0 ? 'fin2-neg' : '') + '">' + H.plata(c.saldo, '—') + '</b></div></td>' +
        '<td class="fin4-n ' + (c.deuda ? 'fin2-neg' : '') + '">' + H.plata(c.deuda, '—') + (c.facturas ? ' <small class="fin5-etq">' + c.facturas + '</small>' : '') + '</td></tr>';
    }).join('');
  }

  // ---- Cobranza ---------------------------------------------------------------------------
  function segCobros() { if (H.x_ && H.x_.pestanas) return ''; return '<div class="fin5-cob-seg fin5-entra">' + U.segmento([{ id: 'facturas', texto: 'Facturas', icono: 'recibo' }, { id: 'deudas', texto: 'Deudas anteriores', icono: 'reloj' }, { id: 'clientes', texto: 'Todos los clientes', icono: 'equipo' }, { id: 'sii', texto: 'Cuadrar con el SII', icono: 'check' }], rep_.cobVista, 'js-f5-cobvista') + '</div>'; }
  function verCobros(x) {
    H.x_ = x; H.enlazar();
    if (rep_.cobVista === 'deudas') { verDeudas(x); return; }
    if (rep_.cobVista === 'clientes') { verPanorama(x); return; }
    if (rep_.cobVista === 'sii') { verSii(x); return; }
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 12));
    x.api('finanzasHojaCobranza', { estado: rep_.facturas }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudo cargar la cobranza', r); return; }
      rep_.cobros = r.data;
      var d = r.data, T = d.totales;
      var porVencer = Math.max(0, T.por_cobrar - T.vencido), base = T.pagado + T.por_cobrar || 1;
      var seg = function (cl, v, clave) { return v ? '<span class="fin5-pila__' + cl + '"' + H.crece(clave, v / base * 100, 'width') + ' title="' + H.plata(v) + '"></span>' : ''; };
      paginaVista('cobros', x.cab('cobros', U.boton({ texto: 'Subir facturas o ventas del SII', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f4-cargar', datos: { cap: 'REGISTRAR' } })) + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
        noConfiable(T) +
        '<section class="fin5-kpis" aria-label="Totales de cobranza">' +
          H.kpi({ clave: 'co-f', t: 'Facturado', v: T.facturado, ico: 'recibo', tono: 'neutro', sub: d.total_facturas + ' factura(s)' }, 1) +
          H.kpi({ clave: 'co-p', t: 'Pagado', v: T.pagado, ico: 'check', tono: 'ok', sub: T.facturado ? Math.round(T.pagado / T.facturado * 100) + '% de lo facturado' : '' }, 2) +
          H.kpi({ clave: 'co-c', t: 'Por cobrar', v: T.por_cobrar, ico: 'reloj', tono: 'acento' }, 3) +
          H.kpi({ clave: 'co-v', t: 'Vencido', v: T.vencido, ico: 'alerta', tono: T.vencido && T.confiable !== false ? 'critico' : 'neutro', sub: T.por_cobrar ? Math.round(T.vencido / T.por_cobrar * 100) + '% de lo por cobrar' : '' }, 4) +
        '</section>' +
        (T.facturado ? '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Estado de lo facturado</h2><div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>Pagado ' + H.plata(T.pagado) + '</span><span><i class="fin5-pt fin5-pt--info"></i>Por vencer ' + H.plata(porVencer) + '</span><span><i class="fin5-pt fin5-pt--critico"></i>Vencido ' + H.plata(T.vencido) + '</span></div></header>' +
          '<div class="fin5-pila" role="img" aria-label="Pagado ' + H.plata(T.pagado) + ', por vencer ' + H.plata(porVencer) + ', vencido ' + H.plata(T.vencido) + '">' + seg('ok', T.pagado, 'pila-p') + seg('info', porVencer, 'pila-v') + seg('critico', T.vencido, 'pila-x') + '</div></section>' : '') +
        '<section class="fin5-card fin5-entra" style="--i:6"><header class="fin5-card__cab">' + U.segmento([{ id: 'abiertas', texto: 'Por cobrar' }, { id: 'todas', texto: 'Todas' }], rep_.facturas, 'js-f4-fact') +
          '<span class="fin5-barra__mes">' + d.facturas.length + ' de ' + d.total_facturas + ' factura(s)</span>' +
          '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-fact" placeholder="Buscar folio, cliente o empresa…" value="' + H.txt(rep_.buscaFact) + '" aria-label="Buscar factura"></label></header>' +
          (d.facturas.length ? '<div class="fin4-rep"><table class="fin4-tab fin5-tab-fact"><thead><tr><th>N°</th><th>Cliente</th><th>Empresa</th><th>Emisión</th><th>Vence</th><th class="fin4-n">Total</th><th class="fin5-col-pago">Pagado</th><th class="fin4-n">Saldo</th><th>Estado</th></tr></thead><tbody class="js-f5-fact">' + cuerpoCobros() + '</tbody></table></div>'
            : H.vacioHtml('recibo', rep_.facturas === 'abiertas' ? 'No hay facturas por cobrar' : 'Todavía no hay facturas', 'Las facturas entran con el Registro de Ventas del SII o la hoja FACTURAS de la planilla, en «Traer datos».')) +
        '</section>' +
        '<p class="fin5-nota">Una factura queda pagada cuando, en la planilla, la fila del abono lleva su número en la columna «N° factura» (varias: «1052-1053»). No hay otra hoja de pagos que llenar.</p></div>');
      x.aplicarCapacidades(x.raiz());
      H.activar(x.raiz());
    });
  }
  // ---- Cuadrar con el SII: el resumen del mes como lo muestra el SII y el cotejo con su archivo (29-11-2026) -----------
  var sii_ = { empresa: '', periodo: '', datos: null, cotejo: null, archivo: null };
  function fechaHora(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function nDoc(n) { return Number(n || 0).toLocaleString('es-CL'); }
  function selloSii(c) {
    if (!c) return '<div class="fin5-sii-sello fin5-sii-sello--sin">' + U.ico('reloj', 18) + '<div><b>Sin comprobar</b><span>Este mes todavía no se cuadra con un archivo del SII.</span></div></div>';
    var detalle = (c.cuadra || !c.resumen_dif ? '' : c.resumen_dif + ' · ') + 'comprobado el ' + fechaHora(c.en) + (c.por ? ' por ' + c.por : '') + (c.nivel === 'resumen' ? ' (con el resumen)' : ' (folio por folio)');
    return '<div class="fin5-sii-sello fin5-sii-sello--' + (c.cuadra ? 'ok' : 'mal') + '">' + U.ico(c.cuadra ? 'check' : 'alerta', 18) + '<div><b>' + (c.cuadra ? 'Cuadra con el SII' : 'No cuadra con el SII') + '</b><span>' + H.txt(detalle) + '</span></div></div>';
  }
  function verSii(x) {
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 8));
    x.api('finanzasCotejoSiiResumen', { empresa: sii_.empresa, periodo: sii_.periodo }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudo armar el resumen del SII', r); return; }
      sii_.datos = r.data; sii_.empresa = r.data.empresa; sii_.periodo = r.data.periodo;
      if (sii_.cotejo && (sii_.cotejo.empresa !== sii_.empresa || sii_.cotejo.periodo !== sii_.periodo)) sii_.cotejo = null;
      pintarSii(x);
    });
  }
  function pintarSii(x) {
    var d = sii_.datos;
    if (!d.meses.length) {
      paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
        H.vacioHtml('recibo', 'Todavía no hay ventas del SII', 'Trae las ventas con el robot o sube el CSV del Registro de Ventas en «Traer datos». Después vuelve aquí para cuadrarlas con el SII.',
          U.boton({ texto: 'Subir archivos', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f4-cargar' })) + '</div>');
      return;
    }
    var empresas = d.meses.map(function (m) { return m.empresa; }).filter(function (e, i, a) { return a.indexOf(e) === i; });
    var meses = d.meses.filter(function (m) { return m.empresa === d.empresa; });
    var chips = meses.map(function (m) {
      var c = m.constancia, marca = !c ? '·' : (c.cuadra ? '✓' : '✗');
      return '<button type="button" class="fin5-chip js-f5-sii-mes' + (c && !c.cuadra ? ' fin5-chip--alerta' : '') + '" data-p="' + m.periodo + '" aria-pressed="' + (m.periodo === d.periodo) + '" title="' + nDoc(m.documentos) + ' documento(s) · ' + (!c ? 'sin comprobar' : c.cuadra ? 'cuadra con el SII' : 'no cuadra') + '"><b>' + H.txt(H.mesLargo(m.periodo)) + '</b><span>' + marca + '</span></button>';
    }).join('');
    var celdas = function (f) { return '<td class="fin4-n">' + nDoc(f.documentos) + '</td><td class="fin4-n">' + H.plata(f.exento, '0') + '</td><td class="fin4-n">' + H.plata(f.neto, '0') + '</td><td class="fin4-n">' + H.plata(f.iva, '0') + '</td><td class="fin4-n"><b>' + H.plata(f.total, '0') + '</b></td>'; };
    var cab = '<thead><tr><th>Tipo de documento</th><th class="fin4-n">Total documentos</th><th class="fin4-n">Monto exento</th><th class="fin4-n">Monto neto</th><th class="fin4-n">Monto IVA</th><th class="fin4-n">Monto total</th></tr></thead>';
    var tabla = d.filas.length ? '<div class="fin4-rep"><table class="fin4-tab fin5-sii-tab">' + cab + '<tbody>' + d.filas.map(function (f) { return '<tr><td>' + H.txt(f.nombre) + ' <small class="fin5-tenue">(' + f.tipo_doc + ')</small></td>' + celdas(f) + '</tr>'; }).join('') + '</tbody>' +
        '<tfoot><tr><td><b>Total del mes</b> <small class="fin5-tenue">(las notas de crédito restan)</small></td><td class="fin4-n"><b>' + nDoc(d.totales.documentos) + '</b></td><td colspan="3"></td><td class="fin4-n"><b>' + H.plata(d.totales.total, '0') + '</b></td></tr></tfoot></table></div>'
      : '<p class="fin5-nota">No hay ventas del SII de ' + H.txt(H.mesLargo(d.periodo)) + ' para ' + H.txt(d.empresa) + '.</p>';
    paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
      '<section class="fin5-card fin5-entra" style="--i:1"><header class="fin5-card__cab"><div class="fin5-chips" role="group" aria-label="Mes">' + chips + '</div>' +
        (empresas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f5-sii-empresa" aria-label="Empresa">' + empresas.map(function (e) { return '<option' + (e === d.empresa ? ' selected' : '') + '>' + H.txt(e) + '</option>'; }).join('') + '</select></label>' : '<span class="fin5-etq">' + H.txt(d.empresa) + '</span>') +
      '</header>' + selloSii(d.constancia) + '</section>' +
      '<section class="fin5-card fin5-entra" style="--i:2"><header class="fin5-card__cab"><h2>Registro de Ventas en SIGSO · ' + H.txt(H.mesLargo(d.periodo)) + ' · ' + H.txt(d.empresa) + '</h2></header>' + tabla +
        (d.otras_fuentes ? '<p class="fin5-nota">' + U.ico('info', 14) + ' Además hay ' + d.otras_fuentes + ' factura(s) de este mes que vinieron de la planilla, no del SII: no se cuentan aquí.</p>' : '') +
        (d.anuladas ? '<p class="fin5-nota">' + U.ico('info', 14) + ' ' + d.anuladas + ' factura(s) de este mes están anuladas en SIGSO: no se cuentan.</p>' : '') + '</section>' +
      '<section class="fin5-card fin5-entra fin5-sii-pasos" style="--i:3"><header class="fin5-card__cab"><h2>Comprobar con el SII</h2></header>' +
        '<ol><li>En el SII entra a <b>Registro de Compras y Ventas</b>, elige <b>' + H.txt(H.mesLargo(d.periodo)) + '</b>, aprieta <b>Consultar</b> y abre la pestaña <b>VENTA</b>.</li>' +
        '<li><b>A simple vista:</b> la tabla del SII debe tener los mismos documentos y montos por tipo que la de arriba.</li>' +
        '<li><b>Seguro, folio por folio:</b> en el SII aprieta «Descargar Detalles» y sube aquí ese archivo. También sirve copiar la tabla del resumen y pegarla. SIGSO dice qué falta, qué sobra y qué monto es distinto.</li></ol>' +
        '<div class="fin5-sii-acciones"><label class="sx2-boton sx2-boton--primario sx2-boton--sm fin5-sii-subir">' + U.ico('subir', 15) + '<span>Subir el CSV del SII</span><input type="file" accept=".csv,text/csv,text/plain" class="js-f5-sii-archivo" hidden></label>' +
        U.boton({ texto: 'Pegar el resumen del SII', icono: 'tabla', sm: true, variante: 'secundario', clase: 'js-f5-sii-pegar' }) + '</div></section>' +
      (sii_.cotejo ? resultadoSii(sii_.cotejo) : '') +
      '</div>');
    x.aplicarCapacidades(x.raiz());
    enlazarSii(x);
  }
  function resultadoSii(c) {
    var campo = function (f, k, fmt) {
      var a = f.sigso[k], b = f.sii[k], dist = f.distintos.indexOf(k) !== -1;
      return '<td class="fin4-n' + (dist ? ' fin5-sii-dif' : '') + '">' + fmt(a) + (dist ? '<small>SII: ' + fmt(b) + '</small>' : '') + '</td>';
    };
    var m = function (v) { return H.plata(v, '0'); };
    var filas = c.filas.map(function (f) {
      return '<tr><td>' + U.ico(f.cuadra ? 'check' : 'alerta', 14) + ' ' + H.txt(f.nombre) + ' <small class="fin5-tenue">(' + f.tipo_doc + ')</small></td>' + campo(f, 'documentos', nDoc) + campo(f, 'exento', m) + campo(f, 'neto', m) + campo(f, 'iva', m) + campo(f, 'total', m) + '</tr>';
    }).join('');
    var lista = function (titulo, ayuda, items, cols) {
      if (!items.length) return '';
      return '<h3 class="fin5-sii-sub">' + H.txt(titulo) + ' <span class="fin5-etq">' + items.length + '</span></h3><p class="fin5-nota">' + H.txt(ayuda) + '</p><div class="fin4-rep"><table class="fin4-tab fin5-sii-tab"><thead><tr>' + cols.map(function (k) { return '<th' + (k[2] ? ' class="fin4-n"' : '') + '>' + k[0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        items.map(function (it) { return '<tr>' + cols.map(function (k) { return '<td' + (k[2] ? ' class="fin4-n"' : '') + '>' + k[1](it) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    };
    var tipoFolio = ['Documento', function (it) { return H.txt(it.nombre) + ' N° <b>' + H.txt(it.folio) + '</b>'; }];
    var cliente = ['Cliente', function (it) { return H.txt(it.razon_social || ''); }];
    var fecha = ['Fecha', function (it) { return H.txt(H.corta(it.fecha)); }];
    var total = ['Total', function (it) { return H.plata(it.total, '0'); }, true];
    var NOMBRE_CAMPO = { exento: 'exento', neto: 'neto', iva: 'IVA', total: 'total' };
    return '<section class="fin5-card fin5-entra fin5-sii-res fin5-sii-res--' + (c.cuadra ? 'ok' : 'mal') + '" style="--i:4"><header class="fin5-card__cab"><h2>Resultado del cotejo · ' + (c.nivel === 'detalle' ? 'folio por folio' : 'con el resumen') + '</h2>' +
        U.badge(c.cuadra ? 'Cuadra con el SII' : 'No cuadra', c.cuadra ? 'ok' : 'critico') + '</header>' +
      (c.archivo ? '<p class="fin5-nota">Archivo: ' + H.txt(c.archivo) + (c.guardado ? ' · quedó como constancia del mes.' : ' · tu acceso es de solo lectura: el resultado no se guarda.') + '</p>' : (c.guardado ? '<p class="fin5-nota">Quedó como constancia del mes.</p>' : '')) +
      '<p class="fin5-nota">En cada celda va lo de SIGSO; si el SII dice otra cosa, aparece debajo en rojo.</p>' +
      '<div class="fin4-rep"><table class="fin4-tab fin5-sii-tab"><thead><tr><th>Tipo de documento</th><th class="fin4-n">Documentos</th><th class="fin4-n">Exento</th><th class="fin4-n">Neto</th><th class="fin4-n">IVA</th><th class="fin4-n">Total</th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      lista('Están en el SII y faltan en SIGSO', '«Corregir con el SII» las agrega. Las que dicen dónde están en SIGSO se revisan a mano.', c.faltan, [tipoFolio, cliente, fecha, total, ['', function (it) { return it.donde ? '<small class="fin5-tenue">' + H.txt(it.donde) + '</small>' : ''; }]]) +
      lista('Están en SIGSO y no en el SII', 'Revisa si son de otro mes o de otra empresa. Si de verdad no existen, anúlalas en la pestaña Aplicar pagos (tocando la factura): dejan de contarse aquí.', c.sobran, [tipoFolio, cliente, fecha, total]) +
      lista('Montos distintos', 'El SII manda: «Corregir con el SII» les pone el monto del SII y lo deja en su historial.', c.distintos, [tipoFolio, cliente, ['Diferencia', function (it) { return it.campos.map(function (k) { return NOMBRE_CAMPO[k.campo] + ': SIGSO ' + H.plata(k.sigso, '0') + ' · SII <b>' + H.plata(k.sii, '0') + '</b>'; }).join('<br>'); }]]) +
      (c.nivel === 'detalle' && (c.faltan.length || c.distintos.length) && sii_.archivo ? '<div class="fin5-sii-acciones">' + U.boton({ texto: 'Corregir con el SII', icono: 'check', sm: true, variante: 'primario', clase: 'js-f5-sii-corregir', datos: { cap: 'REGISTRAR' } }) +
        '<span class="fin5-nota">Agrega lo que falta y corrige los montos con el archivo del SII. Lo que sobra no se borra.</span></div>' : '') +
      '</section>';
  }
  function corregirSii() {
    var c = sii_.cotejo, a = sii_.archivo;
    var partes = [];
    if (c.faltan.length) partes.push('agregar ' + c.faltan.length + ' factura(s) que faltan');
    if (c.distintos.length) partes.push('corregir el monto de ' + c.distintos.length);
    U.confirmar({ titulo: '¿Corregir ' + H.mesLargo(c.periodo) + ' con el SII?', texto: 'Se van a ' + partes.join(' y ') + ', usando el archivo ' + (a.nombre || 'del SII') + '. Queda en la bitácora y en el historial de cada factura.', boton: 'Corregir' }).then(function (si) {
      if (!si) return;
      H.x_.api('finanzasCorregirConSii', { texto: a.texto, nombre: a.nombre, empresa: sii_.empresa, periodo: sii_.periodo }).then(function (r) {
        if (!r || !r.ok) { H.error(r, 'No se pudo corregir.'); return; }
        var d = r.data;
        H.x_.aviso(d.agregadas + ' agregada(s) y ' + d.corregidas + ' corregida(s).' + (d.omitidas.length ? ' Sin tocar: ' + d.omitidas.map(function (o) { return 'N° ' + o.folio + ' (' + o.motivo + ')'; }).join('; ') : ''), d.omitidas.length ? 'alerta' : 'exito');
        cotejarSii(a.texto, a.nombre);   // se coteja de nuevo y queda la constancia al día
      });
    });
  }
  function cotejarSii(texto, nombre) {
    H.x_.api('finanzasCotejarSii', { texto: texto, nombre: nombre || '', empresa: sii_.empresa, periodo: sii_.periodo }).then(function (r) {
      if (!r || !r.ok) { H.error(r, 'No se pudo cotejar con el SII.'); return; }
      var c = r.data;
      if (c.empresa !== sii_.empresa || c.periodo !== sii_.periodo) H.x_.aviso('El archivo es de ' + c.empresa + ', ' + H.mesLargo(c.periodo) + ': se muestra ese mes.', 'info');
      sii_.cotejo = c; sii_.empresa = c.empresa; sii_.periodo = c.periodo;
      // El archivo se guarda solo en esta pantalla (para «Corregir con el SII»); no queda en ningún otro lado.
      sii_.archivo = c.nivel === 'detalle' ? { texto: texto, nombre: nombre || '' } : null;
      H.x_.aviso(c.cuadra ? H.mesLargo(c.periodo) + ' cuadra con el SII.' : 'No cuadra: ' + c.resumen_dif + '.', c.cuadra ? 'exito' : 'alerta');
      verSii(H.x_);
    });
  }
  function enlazarSii(x) {
    var raiz = x.raiz();
    Array.prototype.forEach.call(raiz.querySelectorAll('.js-f5-sii-mes'), function (b) {
      b.addEventListener('click', function () { if (b.dataset.p !== sii_.periodo) { sii_.periodo = b.dataset.p; verSii(x); } });
    });
    var sel = raiz.querySelector('.js-f5-sii-empresa');
    if (sel) sel.addEventListener('change', function () { sii_.empresa = sel.value; sii_.periodo = ''; verSii(x); });
    var arch = raiz.querySelector('.js-f5-sii-archivo');
    if (arch) arch.addEventListener('change', function () {
      var f = arch.files && arch.files[0]; if (!f) return;
      f.arrayBuffer().then(function (b) { var t = new TextDecoder('utf-8').decode(b); if (t.indexOf('�') !== -1) t = new TextDecoder('windows-1252').decode(b); cotejarSii(t, f.name); });
      arch.value = '';
    });
    var peg = raiz.querySelector('.js-f5-sii-pegar');
    if (peg) peg.addEventListener('click', function () {
      var dr = U.drawer({ titulo: 'Pegar el resumen del SII', subtitulo: '<span class="fin2-ayuda">En el SII, pestaña VENTA de ' + H.txt(H.mesLargo(sii_.periodo)) + ': selecciona la tabla del resumen (desde «Tipo Documento» hasta la última fila), cópiala y pégala aquí.</span>',
        cuerpo: '<div class="fin2-p"><label class="fin2-campo"><span>Resumen copiado</span><textarea class="fin2-input fin4-pegado js-f5-sii-texto" rows="9" placeholder="Factura Electrónica (33)   12   0   1.000.000   190.000   1.190.000"></textarea></label></div>',
        pie: U.boton({ texto: 'Cotejar', icono: 'check', variante: 'primario', clase: 'js-f5-sii-texto-ok' }) });
      dr.el.querySelector('.js-f5-sii-texto-ok').addEventListener('click', function () { var t = dr.el.querySelector('.js-f5-sii-texto').value; if (!t.trim()) return; dr.cerrar(); cotejarSii(t, ''); });
      dr.el.querySelector('.js-f5-sii-texto').focus();
    });
    var cor = raiz.querySelector('.js-f5-sii-corregir');
    if (cor) cor.addEventListener('click', corregirSii);
  }
  // ---- Todos los clientes: activos, sin movimiento, los que se fueron, y cuánto debe cada uno --------------------
  var ESTADO_TONO_ = { ACTIVO: 'ok', SIN_MOVIMIENTO: 'neutro', SE_FUE: 'alerta', SUSPENDIDO: 'alerta', PROSPECTO: 'info' };
  function verPanorama(x) {
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 10));
    x.api('finanzasPanoramaClientes', {}).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudo armar la lista de clientes', r); return; }
      rep_.pano = r.data; pintarPanorama(x);
    });
  }
  // 15-12-2026: mientras los pagos no lleven su N° de factura, lo «vencido» y «lo que deben» no son reales: se dice arriba.
  function noConfiable(T) {
    if (!T || T.confiable !== false) return '';
    return '<div class="fin5-inf-calidad fin5-inf-calidad--prov fin5-entra" role="note">' + U.ico('info', 16) + '<span><b>Estas cifras todavía no son reales.</b> Solo el ' + T.pct_pagado +
      ' % de lo facturado aparece pagado: la mayoría de los pagos no lleva su N° de factura en la planilla. Se arregla en Planillas › Estado con «Poner los N° de factura seguros».</span></div>';
  }
  function pintarPanorama(x) {
    var d = rep_.pano, T = d.totales;
    var filtros = [['todos', 'Todos'], ['deben', 'Deben'], ['ACTIVO', 'Activos'], ['SIN_MOVIMIENTO', 'Sin movimiento'], ['SE_FUE', 'Se fueron']];
    paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
      noConfiable(T) +
      '<section class="fin5-kpis" aria-label="Clientes">' +
        H.kpi({ clave: 'pa-d', t: 'Lo que deben', v: T.total_debe, ico: 'reloj', tono: T.confiable === false ? 'neutro' : T.total_debe ? 'critico' : 'ok', sub: T.deben + ' cliente(s) · vencido ' + H.plata(T.vencido) }, 1) +
        H.kpi({ clave: 'pa-f', t: 'De clientes que se fueron', v: T.debe_se_fueron, ico: 'salir', tono: 'alerta', sub: T.se_fueron + ' se fueron' + (T.anterior ? ' · deudas anteriores ' + H.plata(T.anterior) : '') }, 2) +
        H.kpi({ clave: 'pa-a', t: 'Clientes activos', v: T.activos, fmt: 'n', ico: 'equipo', tono: 'ok', sub: 'pagaron en ' + d.meses_actividad.map(H.mesCorto).join(', ') + ' o tienen servicio vigente' }, 3) +
        H.kpi({ clave: 'pa-s', t: 'Sin movimiento', v: T.sin_movimiento, fmt: 'n', ico: 'pausado', tono: 'neutro', sub: 'sin pagos en esos meses' }, 4) +
      '</section>' +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><div class="fin5-chips" role="group" aria-label="Filtrar clientes">' + filtros.map(function (f) { return '<button type="button" class="fin5-chip js-f5-pano-filtro" data-f="' + f[0] + '" aria-pressed="' + (rep_.filtroPano === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
        (d.empresas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f5-pano-empresa" aria-label="Empresa"><option value="">Todas las empresas</option>' + d.empresas.map(function (e) { return '<option' + (e === rep_.empresaPano ? ' selected' : '') + '>' + H.txt(e) + '</option>'; }).join('') + '</select></label>' : '') +
        '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-pano" placeholder="Buscar cliente o RUT…" value="' + H.txt(rep_.buscaPano) + '" aria-label="Buscar cliente"></label>' +
        U.boton({ texto: 'Fichas del mes', icono: 'documento', sm: true, variante: 'secundario', clase: 'js-f6-fichas', titulo: 'Las fichas comerciales: honorarios del mes, servicios, documentos y proyectos de cada cliente' }) + '</header>' +
        '<div class="fin4-rep"><table class="fin4-tab fin5-tab-fact"><thead><tr><th>Cliente</th><th>Estado</th><th>Empresa</th><th class="fin4-n">Mensual</th><th>Último pago</th><th class="fin4-n">Pagó (3 meses)</th><th class="fin4-n">Facturas por cobrar</th><th class="fin4-n">Deuda anterior</th><th class="fin4-n">Debe en total</th></tr></thead><tbody class="js-f5-pano">' + cuerpoPanorama() + '</tbody></table></div>' +
      '</section>' +
      '<p class="fin5-nota"><b>Activo</b>: pagó en los últimos meses con planilla o tiene un servicio vigente. <b>Se fue</b>: su ficha dice «Terminado», su deuda anterior dice «se fue» o está inactivo en el maestro. <b>Debe en total</b> = facturas por cobrar + deudas anteriores. El estado y la empresa se corrigen en la ficha: toca el cliente.</p></div>');
    x.aplicarCapacidades(x.raiz()); H.activar(x.raiz());
  }
  function cuerpoPanorama() {
    var d = rep_.pano, q = H.norm(rep_.buscaPano).trim(), f = rep_.filtroPano;
    var l = d.clientes.filter(function (c) {
      if (f === 'deben' && !c.debe) return false; if (f !== 'todos' && f !== 'deben' && c.estado !== f) return false;
      if (rep_.empresaPano && c.empresa !== rep_.empresaPano) return false;
      return !q || H.norm(c.cliente + ' ' + c.rut).indexOf(q) !== -1;
    });
    if (!l.length) return '<tr class="fin5-sin"><td colspan="9">' + U.ico('lupa', 16) + ' Ningún cliente con ese filtro.</td></tr>';
    return l.slice(0, 400).map(function (c, i) {
      // v6: un cliente del maestro abre su ficha (servicios, documentos, cobranza y fondos) al tocarlo.
      var abre = c.cliente_id && !/^n:/.test(c.cliente_id);
      return '<tr style="--i:' + Math.min(i, 24) + '"' + (abre ? ' class="fin5-fila-clic js-f5-pano-ficha" data-id="' + H.txt(c.cliente_id) + '" tabindex="0" title="Ver la ficha de ' + H.txt(c.cliente) + '"' : '') + '><td><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (String(c.cliente || '?').charCodeAt(0) % 5) + '">' + H.txt(H.iniciales(c.cliente)) + '</span><span class="fin5-cli__n">' + H.txt(c.cliente) + '<small>' + H.txt(c.rut || '') + (c.sin_ficha ? ' · no está en el maestro' : '') + '</small></span></span></td>' +
        '<td>' + U.badge(d.estados[c.estado] || c.estado, ESTADO_TONO_[c.estado] || 'neutro') + '</td><td>' + (c.empresa ? '<span class="fin5-etq">' + H.txt(c.empresa) + '</span>' : '') + '</td>' +
        '<td class="fin4-n">' + H.plata(c.mensual, '—') + '</td><td class="fin2-num">' + H.txt(c.ultimo_pago ? H.corta(c.ultimo_pago) + '-' + c.ultimo_pago.slice(2, 4) : '—') + '</td>' +
        '<td class="fin4-n">' + H.plata(c.pagado_3m, '—') + '</td>' +
        '<td class="fin4-n">' + H.plata(c.por_cobrar, '—') + (c.vencido ? '<small class="fin5-atraso">vencido ' + H.plata(c.vencido) + '</small>' : '') + '</td>' +
        '<td class="fin4-n">' + H.plata(c.deuda_anterior, '—') + (c.deuda_codigos.length ? '<small class="fin5-tenue">' + H.txt(c.deuda_codigos.join(', ')) + '</small>' : '') + '</td>' +
        '<td class="fin4-n"><b class="' + (c.debe ? 'fin2-neg' : '') + '">' + H.plata(c.debe, '—') + '</b></td></tr>';
    }).join('');
  }
  // ---- Deudas anteriores: clientes de antes o que se fueron que quedaron debiendo (código DA001… en la planilla) ----
  function verDeudas(x) {
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 10));
    x.api('finanzasDeudas', {}).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudieron cargar las deudas anteriores', r); return; }
      rep_.deudas = r.data; pintarDeudas(x);
    });
  }
  function pintarDeudas(x) {
    var d = rep_.deudas, T = d.totales, ed = H.puede('APLICAR');
    var acciones = ed ? U.boton({ texto: 'Agregar deuda', icono: 'nueva', sm: true, variante: 'secundario', clase: 'js-f5-deuda-nueva' }) + U.boton({ texto: 'Cargar desde Excel', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f5-deuda-excel' }) : '';
    var filtros = [['debe', 'Deben'], ['SE_FUE', 'Se fueron'], ['ACTIVO', 'Siguen'], ['pagadas', 'Pagadas'], ['todas', 'Todas']];
    paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
      '<section class="fin5-kpis" aria-label="Totales de deudas anteriores">' +
        H.kpi({ clave: 'da-s', t: 'Por cobrar', v: T.saldo, ico: 'reloj', tono: T.saldo ? 'critico' : 'ok', sub: T.clientes + ' cliente(s) deben' }, 1) +
        H.kpi({ clave: 'da-f', t: 'De clientes que se fueron', v: T.se_fueron, ico: 'salir', tono: 'alerta', sub: T.saldo ? Math.round(T.se_fueron / T.saldo * 100) + '% de lo por cobrar' : '' }, 2) +
        H.kpi({ clave: 'da-a', t: 'De clientes que siguen', v: T.activos, ico: 'persona', tono: 'info' }, 3) +
        H.kpi({ clave: 'da-c', t: 'Ya cobrado', v: T.abonado, ico: 'check', tono: 'ok', sub: T.adeudado ? Math.round(T.abonado / T.adeudado * 100) + '% de lo adeudado' : '' }, 4) +
      '</section>' +
      (d.sueltos.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 16) + '<span><b>' + d.sueltos.length + ' abono(s) anotados como «' + H.txt(d.plan) + '» sin el código de la deuda</b> (' + d.sueltos.slice(0, 3).map(function (s) { return H.txt(s.nombre || 'sin nombre') + ' ' + H.plata(s.monto); }).join(', ') + '). Escribe en su «N° factura» el código (DA…) para que descuente la deuda.</span></div>' : '') +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><div class="fin5-chips" role="group" aria-label="Filtrar deudas">' + filtros.map(function (f) { return '<button type="button" class="fin5-chip js-f5-deuda-filtro" data-f="' + f[0] + '" aria-pressed="' + (rep_.filtroDeuda === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
        '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-deuda" placeholder="Buscar cliente, RUT o código…" value="' + H.txt(rep_.buscaDeuda) + '" aria-label="Buscar deuda"></label>' + (acciones ? '<span class="fin5-deuda-acc">' + acciones + '</span>' : '') + '</header>' +
        (d.deudas.length ? '<div class="fin4-rep"><table class="fin4-tab fin5-tab-fact"><thead><tr><th>Código</th><th>Cliente</th><th>Origen</th><th>Año</th><th>Estado</th><th class="fin4-n">Adeudado</th><th class="fin5-col-pago">Cobrado</th><th class="fin4-n">Por cobrar</th><th>Último abono</th></tr></thead><tbody class="js-f5-deudas">' + cuerpoDeudas() + '</tbody></table></div>'
          : H.vacioHtml('reloj', 'Todavía no hay deudas anteriores', 'Carga el Excel con los clientes de antes (o los que se fueron) y lo que quedó debiendo cada uno: CLIENTE, RUT, EMPRESA, AÑO, MONTO y ESTADO.', ed ? U.boton({ texto: 'Cargar desde Excel', icono: 'subir', variante: 'primario', clase: 'js-f5-deuda-excel' }) : '')) +
      '</section>' +
      '<section class="fin5-card fin5-cob-como fin5-entra" style="--i:6"><h3>' + U.ico('bombilla', 16) + ' Cuando un cliente abona una deuda anterior</h3><ol><li>En la planilla, anota el abono como siempre (fecha, nombre, OBS <b>ABONO</b>, monto).</li><li>En <b>Plan de cuenta</b> elige <b>' + H.txt(d.plan) + '</b>.</li><li>En <b>N° factura</b> escribe el código de su deuda (<b>DA001</b>…). SIGSO te lo sugiere: Enter lo acepta.</li></ol><p>Así el abono descuenta la deuda aquí, y en los informes se ve aparte de las ventas del mes.</p></section></div>');
    x.aplicarCapacidades(x.raiz());
    H.activar(x.raiz());
  }
  function deudasVisibles() {
    var q = H.norm(rep_.buscaDeuda).trim(), f = rep_.filtroDeuda;
    return rep_.deudas.deudas.filter(function (x) {
      if (f === 'debe' && !x.saldo) return false; if (f === 'pagadas' && x.saldo) return false; if ((f === 'SE_FUE' || f === 'ACTIVO') && (x.estado_cliente !== f || !x.saldo)) return false;
      return !q || H.norm([x.codigo, x.cliente, x.rut, x.rut_visible, x.origen, x.nota].join(' ')).indexOf(q) !== -1;
    });
  }
  function cuerpoDeudas() {
    var l = deudasVisibles();
    if (!l.length) return '<tr class="fin5-sin"><td colspan="9">' + U.ico('lupa', 16) + ' Ninguna deuda con ese filtro.</td></tr>';
    return l.map(function (x, i) {
      var pct = x.monto ? Math.min(100, x.abonado / x.monto * 100) : 0;
      return '<tr class="fin5-deuda js-f5-deuda" data-id="' + H.txt(x.id) + '" tabindex="0" style="--i:' + Math.min(i, 24) + '"><th class="fin5-folio">' + H.txt(x.codigo) + '</th>' +
        '<td><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (String(x.cliente || '?').charCodeAt(0) % 5) + '">' + H.txt(H.iniciales(x.cliente)) + '</span><span class="fin5-cli__n">' + H.txt(x.cliente) + (x.rut_visible ? '<small>' + H.txt(x.rut_visible) + (x.rut_invalido ? ' · RUT por revisar' : '') + '</small>' : '') + '</span></span></td>' +
        '<td>' + (x.origen ? '<span class="fin5-etq">' + H.txt(x.origen) + '</span>' : '') + '</td><td class="fin2-num">' + H.txt(x.anio || '') + '</td>' +
        '<td>' + U.badge(x.estado_cliente === 'SE_FUE' ? 'Se fue' : 'Sigue', x.estado_cliente === 'SE_FUE' ? 'alerta' : 'info') + '</td>' +
        '<td class="fin4-n">' + H.plata(x.monto) + '</td>' +
        '<td class="fin5-col-pago"><div class="fin5-progreso fin5-progreso--' + (pct >= 100 ? 'ok' : 'info') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div><small>' + H.plata(x.abonado, '—') + '</small></td>' +
        '<td class="fin4-n"><b class="' + (x.saldo ? 'fin2-neg' : 'fin2-pos') + '">' + H.plata(x.saldo, 'Pagada') + '</b></td>' +
        '<td class="fin2-num">' + H.txt(x.ultimo_abono ? H.corta(x.ultimo_abono) + '-' + x.ultimo_abono.slice(2, 4) : '—') + '</td></tr>';
    }).join('');
  }
  function formDeuda(x0) {
    x0 = x0 || {};
    var v = function (k) { return H.txt(x0[k] == null ? '' : x0[k]); };
    U.formulario({ titulo: x0.id ? 'Deuda ' + x0.codigo : 'Agregar deuda anterior', subtitulo: '<span class="fin2-ayuda">' + (x0.id ? 'Corregir los datos (lo cobrado sale de la planilla)' : 'Un cliente de antes que quedó debiendo') + '</span>', boton: x0.id ? 'Guardar' : 'Agregar',
      campos: U.campo('Cliente', '<input name="cliente" class="sx2-input" required maxlength="160" value="' + v('cliente') + '">') +
        U.campo('RUT', '<input name="rut" class="sx2-input" maxlength="14" value="' + v('rut_visible') + '" placeholder="76.543.210-3">', 'Con el RUT se reconoce al cliente aunque el banco acorte su nombre.') +
        U.campo('Empresa de origen', '<input name="origen" class="sx2-input" maxlength="80" value="' + v('origen') + '" placeholder="HomePymes 2025">') +
        U.campo('Año de la deuda', '<input name="anio" class="sx2-input" inputmode="numeric" maxlength="4" value="' + v('anio') + '" placeholder="2025">') +
        U.campo('Monto adeudado', '<input name="monto" class="sx2-input" inputmode="decimal" required value="' + (x0.monto ? H.plata(x0.monto) : '') + '" placeholder="$500.000">') +
        U.campo('¿Sigue como cliente?', '<select name="estado_cliente" class="sx2-input"><option value="ACTIVO"' + (x0.estado_cliente !== 'SE_FUE' ? ' selected' : '') + '>Sí, sigue</option><option value="SE_FUE"' + (x0.estado_cliente === 'SE_FUE' ? ' selected' : '') + '>No, se fue</option></select>') +
        U.campo('Nombre corto en la planilla (opcional)', '<input name="alias" class="sx2-input" maxlength="60" value="' + v('alias') + '" placeholder="RIO CLARO">', 'Si en la planilla lo anotan con otro nombre, así SIGSO sugiere su código.') +
        U.campo('Nota', '<textarea name="nota" class="sx2-input" rows="2" maxlength="500">' + v('nota') + '</textarea>'),
      enviar: function (dd) { return H.x_.api('finanzasGuardarDeuda', Object.assign(dd, x0.id ? { id: x0.id, expected_version: x0.version } : {})); },
      aviso: x0.id ? 'Deuda actualizada.' : 'Deuda agregada.', listo: function () { verDeudas(H.x_); } });
  }
  function verDeuda(id) {
    var x0 = rep_.deudas.deudas.filter(function (y) { return y.id === id; })[0]; if (!x0) return;
    var ed = H.puede('APLICAR');
    var dr = U.drawer({ titulo: x0.codigo + ' · ' + x0.cliente, subtitulo: '<span class="fin2-ayuda">' + H.txt([x0.origen, x0.anio, x0.estado_cliente === 'SE_FUE' ? 'se fue' : 'sigue como cliente'].filter(Boolean).join(' · ')) + '</span>',
      cuerpo: '<div class="fin5-inf-fondos"><div class="fin5-inf-mini"><span>Adeudado</span><b>' + H.plata(x0.monto) + '</b></div><div class="fin5-inf-mini"><span>Cobrado</span><b class="fin2-pos">' + H.plata(x0.abonado) + '</b></div><div class="fin5-inf-mini"><span>Por cobrar</span><b class="fin2-neg">' + H.plata(x0.saldo) + '</b></div></div>' +
        (x0.rut_invalido ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>El RUT ' + H.txt(x0.rut_visible) + ' no es válido (dígito verificador). Revísalo.</span></div>' : '') +
        '<h3 class="fin5-inf-h3">Abonos (desde la planilla)</h3>' + (x0.abonos.length ? '<ul class="fin5-inf-lista">' + x0.abonos.map(function (a) { return '<li><span>' + H.txt(H.corta(a.fecha) + '-' + a.fecha.slice(2, 4)) + ' · ' + H.txt(a.nombre || 'sin nombre') + '</span><b>' + H.plata(a.monto) + '</b></li>'; }).join('') + '</ul>'
          : '<p class="fin2-ayuda">Todavía sin abonos. Cuando abone, anótalo en la planilla con el plan «' + H.txt(rep_.deudas.plan) + '» y el código <b>' + H.txt(x0.codigo) + '</b> en N° factura.</p>') +
        (x0.nota ? '<p class="fin2-ayuda">' + H.txt(x0.nota) + '</p>' : ''),
      pie: ed ? '<span style="flex:1"></span>' + (x0.abonos.length ? '' : U.boton({ texto: 'Quitar', icono: 'basura', variante: 'fantasma', clase: 'js-f5-deuda-quitar' })) + U.boton({ texto: 'Editar', icono: 'editar', variante: 'primario', clase: 'js-f5-deuda-editar' }) : '' });
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-f5-deuda-editar')) { dr.cerrar(); setTimeout(function () { formDeuda(x0); }, 230); }
      else if (b.classList.contains('js-f5-deuda-quitar')) U.confirmar({ titulo: '¿Quitar la deuda ' + x0.codigo + '?', texto: x0.cliente + ' · ' + H.plata(x0.monto) + '. Sale de la lista (queda en la bitácora).', boton: 'Quitar', peligro: true }).then(function (si) {
        if (!si) return;
        H.x_.api('finanzasBorrarDeuda', { id: x0.id }).then(function (r) { if (!r || !r.ok) { H.error(r, 'No se pudo quitar.'); return; } dr.cerrar(); H.x_.aviso('Deuda quitada.', 'exito'); verDeudas(H.x_); });
      });
    });
  }
  // Cargar desde Excel: se lee en el navegador, se muestra lo que entraría y recién ahí se guarda.
  function cargarDeudasExcel() {
    var dr = U.drawer({ titulo: 'Cargar deudas anteriores', subtitulo: '<span class="fin2-ayuda">Excel con una fila por cliente</span>',
      cuerpo: '<p class="fin2-ayuda">La primera fila debe decir al menos <b>CLIENTE</b> (o <b>RUT</b>) y <b>MONTO</b>. También se leen <b>RUT</b>, <b>EMPRESA</b> u <b>ORIGEN</b>, <b>AÑO</b>, <b>ESTADO</b> (sigue / se fue) y <b>NOTA</b>. Las que ya estén cargadas no se duplican.</p>' +
        '<label class="fin5-deuda-archivo">' + U.ico('subir', 18) + '<span>Elegir el Excel (.xlsx)</span><input type="file" accept=".xlsx,.xlsm" class="js-f5-deuda-archivo"></label>' +
        '<p class="fin2-ayuda">O pega las filas copiadas del Excel (con su fila de títulos):</p><textarea class="sx2-input js-f5-deuda-pegado" rows="6" placeholder="CLIENTE&#9;RUT&#9;EMPRESA&#9;AÑO&#9;MONTO&#9;ESTADO"></textarea>' +
        '<div class="js-f5-deuda-prev"></div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Revisar', icono: 'lupa', variante: 'secundario', clase: 'js-f5-deuda-revisar' }) + U.boton({ texto: 'Cargar', icono: 'check', variante: 'primario', clase: 'js-f5-deuda-cargar' }) });
    var filas = null, archivo = '';
    var prev = dr.el.querySelector('.js-f5-deuda-prev'), cargar = dr.el.querySelector('.js-f5-deuda-cargar');
    cargar.disabled = true;
    function revisar() {
      var t = dr.el.querySelector('.js-f5-deuda-pegado').value;
      if (!filas && t.trim()) { filas = t.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return l.split('\t'); }); archivo = 'pegado'; }
      if (!filas) { prev.innerHTML = '<p class="fin5-ayuda-err">' + U.ico('alerta', 13) + 'Elige el Excel o pega las filas.</p>'; return; }
      H.x_.api('finanzasImportarDeudas', { filas: filas, revisar: true }).then(function (r) {
        if (!r || !r.ok) { prev.innerHTML = '<div class="fin5-aviso fin5-aviso--critico">' + U.ico('alerta', 15) + '<span>' + H.txt((r && r.message) || 'No se pudo leer.') + '</span></div>'; cargar.disabled = true; return; }
        var v = r.data;
        prev.innerHTML = '<div class="fin5-aviso fin5-aviso--' + (v.nuevas.length ? 'ok' : 'alerta') + '">' + U.ico(v.nuevas.length ? 'check' : 'info', 15) + '<span><b>' + v.nuevas.length + ' deuda(s) nueva(s) por ' + H.plata(v.total) + '</b>' + (v.en_maestro ? ' · ' + v.en_maestro + ' reconocida(s) en el maestro de clientes' : '') + (v.repetidas.length ? ' · ' + v.repetidas.length + ' ya cargada(s)' : '') + (v.rut_invalido ? ' · ' + v.rut_invalido + ' con RUT por revisar' : '') + '.</span></div>' +
          (v.errores.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>' + v.errores.slice(0, 6).map(function (e) { return 'Fila ' + e.fila + ': ' + H.txt(e.error); }).join('<br>') + (v.errores.length > 6 ? '<br>y ' + (v.errores.length - 6) + ' más' : '') + '</span></div>' : '') +
          (v.nuevas.length ? '<ul class="fin5-inf-lista">' + v.nuevas.slice(0, 12).map(function (y) { return '<li><span>' + H.txt(y.cliente) + ' <small>' + H.txt([y.origen, y.anio, y.estado_cliente === 'SE_FUE' ? 'se fue' : 'sigue'].filter(Boolean).join(' · ')) + '</small></span><b>' + H.plata(y.monto) + '</b></li>'; }).join('') + (v.nuevas.length > 12 ? '<li><span>y ' + (v.nuevas.length - 12) + ' más</span></li>' : '') + '</ul>' : '');
        cargar.disabled = !v.nuevas.length;
      });
    }
    dr.el.addEventListener('change', function (ev) {
      var inp = ev.target; if (!inp.classList.contains('js-f5-deuda-archivo') || !inp.files[0]) return;
      var f = inp.files[0]; archivo = f.name; prev.innerHTML = '<p class="fin2-ayuda">Leyendo ' + H.txt(f.name) + '…</p>';
      SigsoLectorXlsx.leer(f, {}).then(function (hojas) { var h = hojas.filter(function (x) { return !x.oculta; })[0] || hojas[0]; filas = h ? h.filas : null; revisar(); }, function () { prev.innerHTML = '<p class="fin5-ayuda-err">No se pudo leer el archivo.</p>'; });
    });
    dr.el.addEventListener('input', function (ev) { if (ev.target.classList.contains('js-f5-deuda-pegado')) { filas = null; cargar.disabled = true; } });
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-f5-deuda-revisar')) revisar();
      else if (b.classList.contains('js-f5-deuda-cargar') && filas) {
        b.disabled = true;
        H.x_.api('finanzasImportarDeudas', { filas: filas, archivo: archivo }).then(function (r) {
          if (!r || !r.ok) { b.disabled = false; H.error(r, 'No se pudo cargar.'); return; }
          dr.cerrar(); H.x_.aviso(r.data.creadas + ' deuda(s) cargada(s) por ' + H.plata(r.data.total) + '.', 'exito'); rep_.filtroDeuda = 'debe'; verDeudas(H.x_);
        });
      }
    });
  }
  function diasDesde(iso) { var a = Date.parse(iso + 'T00:00:00Z'), b = Date.parse(H.hoy() + 'T00:00:00Z'); return isNaN(a) ? 0 : Math.round((b - a) / 864e5); }
  function cuerpoCobros() {
    var q = H.norm(rep_.buscaFact).trim();
    var tono = { Pagada: 'ok', Parcial: 'info', Vencida: 'critico', Pendiente: 'neutro', Incobrable: 'neutro' };
    var ver = rep_.cobros.facturas.filter(function (f) { return !q || H.norm([f.folio, f.cliente, f.empresa].join(' ')).indexOf(q) !== -1; });
    if (!ver.length) return '<tr class="fin5-sin"><td colspan="9">' + U.ico('lupa', 16) + ' Ninguna factura coincide con «' + H.txt(rep_.buscaFact) + '».</td></tr>';
    return ver.map(function (f, i) {
      var pct = f.total ? Math.min(100, f.pagado / f.total * 100) : 0, dias = f.estado === 'Vencida' ? diasDesde(f.vence) : 0;
      return '<tr style="--i:' + Math.min(i, 24) + '"' + (f.estado === 'Vencida' ? ' class="fin5-fila-vencida"' : '') + '><th class="fin5-folio">' + H.txt(f.folio) + '</th>' +
        '<td><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (String(f.cliente || '?').charCodeAt(0) % 5) + '">' + H.txt(H.iniciales(f.cliente)) + '</span><span class="fin5-cli__n">' + H.txt(f.cliente) + '</span></span></td>' +
        '<td><span class="fin5-etq">' + H.txt(f.empresa) + '</span></td><td class="fin2-num">' + H.txt(H.corta(f.fecha) + '-' + String(f.fecha).slice(2, 4)) + '</td>' +
        '<td class="fin2-num">' + H.txt(f.vence ? H.corta(f.vence) + '-' + String(f.vence).slice(2, 4) : '') + (dias > 0 ? '<small class="fin5-atraso">hace ' + dias + ' d</small>' : '') + '</td>' +
        '<td class="fin4-n">' + H.plata(f.total) + '</td>' +
        '<td class="fin5-col-pago"><div class="fin5-progreso fin5-progreso--' + (pct >= 100 ? 'ok' : 'info') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div><small>' + H.plata(f.pagado, '—') + '</small></td>' +
        '<td class="fin4-n"><b>' + H.plata(f.saldo, '—') + '</b></td><td>' + U.badge(f.estado, tono[f.estado] || 'neutro') + '</td></tr>';
    }).join('');
  }

  // Lo que usan las otras piezas.
  H.cargarDeudasExcel = cargarDeudasExcel;
  H.cuerpoCobros = cuerpoCobros;
  H.cuerpoDeudas = cuerpoDeudas;
  H.cuerpoPanorama = cuerpoPanorama;
  H.cuerpoSaldos = cuerpoSaldos;
  H.formClienteProyecto = formClienteProyecto;
  H.formDeuda = formDeuda;
  H.formMetaProyecto = formMetaProyecto;
  H.formPrestamista = formPrestamista;
  H.pintarFlujo = pintarFlujo;
  H.rep_ = rep_;
  H.ultimosMeses = ultimosMeses;
  H.verCobros = verCobros;
  H.verDeuda = verDeuda;
  H.verFlujo = verFlujo;
  H.verSaldos = verSaldos;
})();
