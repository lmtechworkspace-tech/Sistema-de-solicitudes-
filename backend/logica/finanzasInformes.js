'use strict';

/**
 * finanzasInformes.js — Los informes de Finanzas, construidos sobre la planilla del banco (v5, 22-10-2026).
 *
 * La planilla BANCOS y la de SIGECO tenían el mismo problema: se llenaban, pero no decían qué significaban los datos.
 * Este módulo convierte la planilla en información, con las MISMAS reglas que ya usa la hoja (finanzasHoja), de modo
 * que cada cifra del informe se puede rastrear hasta sus filas:
 *
 *   - Honorarios = filas con OBS ABONO / ABONO RENTA que entran + lo que sobró de un grupo y se cobró como honorario.
 *   - Gastos     = filas con OBS ABONO que salen (por plan de cuenta).
 *   - Resultado  = honorarios − gastos. Desde el 15-12-2026 manda la CLASIFICACIÓN del movimiento: un préstamo o traspaso
 *                  (aunque la planilla diga ABONO) no es resultado, ni un pago por cuenta de un cliente. Lo que da la
 *                  planilla (ABONO + ABONO RENTA, como el Excel) sigue en «planilla», para comparar.
 *   - Empresas del grupo (fichas GRUPO y empresas del catálogo): fuera de cobranza, concentración y fondos de clientes.
 *   - Fondos de clientes, traspasos y lo sin completar van aparte: no son de la empresa.
 *   - Custodia   = por cliente, lo recibido − lo pagado por él − lo cobrado de lo que sobró (acumulado); se suman los
 *                  saldos a favor. Caja libre = saldo del banco + lo del mes que el banco registró después del cierre −
 *                  custodia (28-12-2026: sin ese paso, los pagos del último día quedaban como plata de la empresa).
 *   - Verificación con la cartola: lo anotado a mano que el banco confirma, lo que espera, lo que el banco trae sin
 *                  anotar, posibles montos mal digitados y la cadena de saldos.
 *
 * Cada informe trae, además de las cifras, las filas que las componen (para «¿cómo se calculó?»), comentarios
 * automáticos con su explicación y la calidad de los datos (completo o provisorio, y por qué).
 */

const B = require('./finanzasBoveda');
const F = require('./finanzasBancos');
const H = require('./finanzasHoja');
const { errorValidacion } = require('./errores');

const I = F.interno;
const txt_ = (v) => String(v == null ? '' : v).trim();
const N = (s) => I.normalizar_(s);
const PER_ = /^\d{4}-\d{2}$/;
const MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MAX_RANGO = 24, MAX_HISTORIA = 36;

// Gastos que se repiten todos los meses (por contrato): una estimación por el plan de cuenta, se explica como tal.
const FIJOS_ = /SUELDO|REMUNERAC|ARRIENDO|SERVIDOR|SISTEMA|INTERNET|TELEFON|CUENTAS BASICAS|PATENTE|LEASING|SEGURO|CONTADOR/;
// Honorarios que se cobran todos los meses (igualas): el resto es puntual (renta, asesorías, otros).
const RECURRENTES_ = /MENSUAL/;

function hoy_() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
function mesMas_(p, n) { const [a, m] = p.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); }
function ultimoDia_(p) { const [a, m] = p.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); }
function rango_(desde, hasta) { const out = []; for (let p = desde; p <= hasta && out.length < 600; p = mesMas_(p, 1)) out.push(p); return out; }
function nombreMes_(p) { return MESES_[Number(p.slice(5, 7)) - 1] + ' ' + p.slice(0, 4); }
function plata_(n) { const v = Math.round(Number(n) || 0); return (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('es-CL'); }
function pct_(a, b) { return b ? Math.round((a / b) * 1000) / 10 : null; }
function sumar_(o, k, v) { o[k] = (o[k] || 0) + v; }
function dias_(a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) / 864e5; }

// ---------------------------------------------------------------- un mes

/**
 * Las cifras de un mes (de las cuentas elegidas), con cada fila de la planilla clasificada en una categoría:
 *   hon (honorario), hon_grupo (sobrante de un grupo cobrado), gas (gasto), fon_rec / fon_pag (fondos de clientes),
 *   favor (sobrante que queda a favor del cliente), pend (grupo abierto), tra (traspaso o préstamo), sin (sin completar).
 */
/** Un nombre de la planilla es cliente si tiene ficha en el maestro (un «ARRIENDO» que entra no es un cliente). */
function esCliente_(ctx, n) {
  if (!ctx.clientes || !ctx.clientes.length) return true;
  if (!ctx.maestro_) ctx.maestro_ = new Set(ctx.clientes.map((c) => c.n));
  return !!n && ctx.maestro_.has(N(n));
}
/** ¿El nombre es la misma empresa dueña de la cuenta? («AYS» en la cuenta de HomePymes). */
function propia_(ctx, cu, nombre) {
  const E = require('./finanzasEntreEmpresas');
  if (!ctx.empresas_) ctx.empresas_ = E.empresas_();
  const e = E.empresaDeNombre_(ctx.empresas_, nombre);
  return !!e && N(e) === N(cu.empresa);
}
function mes_(db, ctx, cuentas, periodo) {
  const filas = [];
  const m = {
    periodo, honorarios: 0, gastos: 0, resultado: 0, fondos_recibidos: 0, fondos_pagados: 0, traspasos: 0, sin_completar: 0, n_sin_completar: 0,
    planilla: { honorarios: 0, gastos: 0, resultado: 0 }, entre_empresas: 0,
    a_favor: 0, pendiente: 0, neto: 0, deuda_anterior: 0, hon_plan: {}, hon_cliente: {}, ing_otros: {}, gas_plan: {}, recurrentes: 0, gastos_fijos: 0, n_filas: 0,
    banco: { saldo_inicial: 0, saldo_final: 0, movimientos: 0, cuadra: true, cortes: 0, repetidos: 0, cuentas_sin_cartola: [], cuentas: 0, por_registrar: 0 },
    verif: { ok: 0, esperando: 0, falta: 0, por_completar: 0, m_ok: 0, m_esperando: 0, m_falta: 0, diferencias: [] }
  };
  const internos = ctx.internos || (ctx.internos = H.internos_(db));
  cuentas.forEach((cu) => {
    const h = H.construir_(db, cu, periodo, ctx);
    const cuenta = cu.banco + ' ···' + cu.ultimos4;
    // Un grupo es de un solo cliente: si una fila lo escribe distinto («ARMANDO LAEL» y «CONST ARMANDO Y LAEL»), sus
    // fondos se cuentan con el nombre del grupo y no aparece una deuda falsa de un «cliente» que solo pagó.
    const delGrupo = new Map(h.grupos.filter((g) => g.cliente).map((g) => [g.letra, g.cliente]));
    h.filas.forEach((f0) => {
      H.desglose_(f0).forEach((f) => {
      const fila = { p: periodo, id: f.id, f: f.fecha, fb: f.fecha_banco || '', n: (f.grupo && delGrupo.get(f.grupo)) || f.cliente || f.nombre || '', nom: f.nombre || '', o: f.obs || '', pl: f.plan || '', m: f.monto, c: 'sin', b: f.banco, g: f.grupo || '', cu: cuenta, gl: f.glosa || '' };
      // B3: plata con una empresa del grupo (fondos de un «cliente» interno o préstamo): no es de clientes.
      // Un grupo es de un solo cliente: se decide por el cliente del grupo, no fila por fila (si no, queda medio grupo).
      if (f.grupo ? internos.es({ nombre: fila.n }) : (internos.es(f) || f.tipo_mov === 'PRESTAMO')) fila.int = 1;
      // B1 (15-12-2026): manda la clasificación del movimiento (H.operativo_); «sp» = lo que decía la planilla.
      const o = H.operativo_(f, ctx.aprendido || (ctx.aprendido = H.aprendidoGastos_()));
      if (o.sp) fila.sp = o.sp === 'ing' ? 'hon' : o.sp === 'gas' ? 'gas' : 'fon';
      if (f.grupo) { fila.c = f.monto > 0 ? 'fon_rec' : 'fon_pag'; delete fila.sp; }
      else if (o.k === 'ing') { fila.c = 'hon'; fila.pl = o.pl || 'Otros Ingresos'; }
      else if (o.k === 'gas') { fila.c = 'gas'; fila.pl = o.pl || 'Sin plan de cuenta'; }
      else if (o.k === 'fon') { fila.c = f.monto > 0 ? 'fon_rec' : 'fon_pag'; fila.pl = f.plan || f.obs || 'Fondos de cliente'; }
      else if (o.k === 'tra') { fila.c = 'tra'; fila.pl = o.sp ? o.t + (f.empresa_mov ? ' · ' + f.empresa_mov : '') : f.que.t; }
      if (f.parte) fila.pt = 1;
      if (f.fact) fila.fa = 1; // trae su N° de factura
      if (f.tipo_mov === 'TRASPASO' || propia_(ctx, cu, fila.n)) fila.pr = 1; // plata entre cuentas de la misma empresa
      filas.push(fila);
      });
      const f = f0; // la cuenta de filas y la verificación van por movimiento, no por parte
      m.n_filas++;
      m.verif[f.banco === 'ok' ? 'ok' : f.banco === 'esperando' ? 'esperando' : 'falta']++;
      m.verif[f.banco === 'ok' ? 'm_ok' : f.banco === 'esperando' ? 'm_esperando' : 'm_falta'] += f.monto;
    });
    h.grupos.forEach((g) => {
      const v = H.valorGrupo_(g);
      const base = { p: periodo, id: 'g:' + cu.id + ':' + g.letra, f: '', int: internos.es({ nombre: g.cliente, cliente_id: g.cliente_id }) ? 1 : 0, n: g.cliente || 'sin nombre', o: g.decision, m: v, b: 'grupo', g: g.letra, cu: cuenta, gl: 'Grupo ' + g.letra + ': entró ' + plata_(g.entra) + ', salió ' + plata_(g.sale) };
      if (g.decision === 'ABONO' || g.decision === 'ABONO RENTA') filas.push(Object.assign(base, { c: 'hon_grupo', pl: g.decision === 'ABONO RENTA' ? 'Servicio Renta' : 'Servicio Mensual' }));
      else if (g.decision === 'SALDO') filas.push(Object.assign(base, { c: 'favor', pl: 'A favor del cliente' }));
      else filas.push(Object.assign(base, { c: 'pend', pl: 'Grupo abierto' }));
    });
    m.verif.por_completar += h.estado.por_completar;
    m.neto += h.totales.TOTAL;
    m.banco.cuentas++;
    if (h.cartola) {
      m.banco.saldo_inicial += h.cartola.saldo_inicial; m.banco.saldo_final += h.cartola.saldo_final; m.banco.movimientos += h.cartola.movimientos; m.banco.por_registrar += h.cartola.por_registrar || 0;
      if (!h.cartola.cuadra) m.banco.cuadra = false;
      m.banco.cortes += h.cartola.n_cortes || 0; m.banco.repetidos += (h.cartola.repetidos || []).length;
    } else if (h.filas.length) m.banco.cuentas_sin_cartola.push(cuenta);
    m.verif.diferencias = m.verif.diferencias.concat(diferencias_(h.filas, cuenta));
  });
  filas.forEach((x) => {
    const sp = x.sp || x.c;
    if (sp === 'hon' || sp === 'hon_grupo') m.planilla.honorarios += x.m; else if (sp === 'gas') m.planilla.gastos -= x.m;
    if (x.int && x.c === 'tra') m.entre_empresas += x.m;
    if (x.c === 'hon' || x.c === 'hon_grupo') {
      m.honorarios += x.m; sumar_(m.hon_plan, x.pl, x.m); if (!x.int) { if (esCliente_(ctx, x.n)) sumar_(m.hon_cliente, x.n, x.m); else sumar_(m.ing_otros, x.n || 'Sin nombre', x.m); }
      if (N(x.pl) === N(DEUDA_PLAN_)) m.deuda_anterior += x.m; // ingreso sin factura del mes: cobro de una deuda de antes
      if (RECURRENTES_.test(N(x.pl))) m.recurrentes += x.m;
    } else if (x.c === 'gas') { m.gastos -= x.m; sumar_(m.gas_plan, x.pl, -x.m); if (FIJOS_.test(N(x.pl))) m.gastos_fijos -= x.m; }
    else if (x.c === 'fon_rec') m.fondos_recibidos += x.m;
    else if (x.c === 'fon_pag') m.fondos_pagados -= x.m;
    else if (x.c === 'tra') m.traspasos += x.m;
    else if (x.c === 'favor') m.a_favor += x.m;
    else if (x.c === 'pend') m.pendiente += x.m;
    else if (x.c === 'sin') { m.sin_completar += x.m; m.n_sin_completar++; }
  });
  m.resultado = m.honorarios - m.gastos;
  m.planilla.resultado = m.planilla.honorarios - m.planilla.gastos;
  m.margen = m.honorarios ? Math.round((m.resultado / m.honorarios) * 1000) / 10 : null;
  if (m.banco.cuentas_sin_cartola.length || !m.n_filas) { m.banco.saldo_final_conocido = false; }
  else m.banco.saldo_final_conocido = true;
  m.verificado = m.n_filas ? Math.round((m.verif.ok / m.n_filas) * 1000) / 10 : null;
  return { m, filas };
}

/**
 * Posibles montos mal digitados: una fila anotada que el banco no trae y un movimiento del banco sin anotar, del mismo
 * sentido, con fechas cercanas y montos parecidos (diferencia de hasta 10 %). No se cambia nada: se avisa.
 */
function diferencias_(filas, cuenta) {
  const esp = filas.filter((f) => f.banco === 'esperando'), fal = filas.filter((f) => f.banco === 'falta');
  const usados = new Set(), out = [];
  esp.forEach((e) => {
    let mejor = null;
    fal.forEach((b) => {
      if (usados.has(b.id) || Math.sign(b.monto) !== Math.sign(e.monto) || b.monto === e.monto || dias_(b.fecha, e.fecha) > 5) return;
      const r = Math.abs(b.monto - e.monto) / Math.max(Math.abs(b.monto), Math.abs(e.monto));
      if (r <= 0.1 && (!mejor || r < mejor.r)) mejor = { b, r };
    });
    if (mejor) { usados.add(mejor.b.id); out.push({ cuenta, anotada: { id: e.id, fecha: e.fecha, nombre: e.nombre, monto: e.monto }, banco: { id: mejor.b.id, fecha: mejor.b.fecha, glosa: mejor.b.glosa, monto: mejor.b.monto }, diferencia: mejor.b.monto - e.monto }); }
  });
  return out;
}

// ---------------------------------------------------------------- comentarios automáticos

/** Un comentario: qué pasa (titulo), por qué importa (texto), cómo se calculó (como) y qué filas mirar (filtro). */
function c_(nivel, id, titulo, texto, como, filtro) { return { id, nivel, titulo, texto, como, filtro: filtro || null }; }
const ORDEN_ = { critico: 0, alerta: 1, ok: 2, info: 3 };

function variacion_(actual, base) {
  if (base === null || base === undefined) return null;
  if (!base) return actual ? { dif: actual, pct: null } : { dif: 0, pct: 0 };
  return { dif: actual - base, pct: Math.round(((actual - base) / Math.abs(base)) * 1000) / 10 };
}
function mayorCambio_(a, b) {
  const ks = new Set(Object.keys(a || {}).concat(Object.keys(b || {})));
  let top = null;
  ks.forEach((k) => { const d = (a[k] || 0) - ((b || {})[k] || 0); if (!top || Math.abs(d) > Math.abs(top.d)) top = { k, d, actual: a[k] || 0, antes: (b || {})[k] || 0 }; });
  return top && top.d ? top : null;
}
function top_(o, n) { return Object.keys(o).map((k) => ({ k, v: o[k] })).filter((x) => x.v).sort((a, b) => b.v - a.v).slice(0, n); }

const DEUDA_PLAN_ = 'Cobro deuda anterior';
function comentariosMes_(m, ant, prom3, extra) {
  const out = [], P = nombreMes_(m.periodo);
  if (m.deuda_anterior > 0) out.push(c_('info', 'deuda_anterior', 'Se cobraron ' + plata_(m.deuda_anterior) + ' de deudas anteriores',
    'Son abonos de clientes que debían desde antes (sin factura en el libro actual). Están dentro de los honorarios del mes, pero no son ventas de ' + P + '.',
    'Suma de las filas con el plan «' + DEUDA_PLAN_ + '». Cada una lleva en «N° factura» el código de la deuda (DA001…), que la descuenta en «Deudas anteriores».', { c: ['hon'] }));
  // Resultado del mes
  if (m.honorarios || m.gastos) {
    if (m.resultado < 0) out.push(c_('critico', 'resultado', 'El mes cerró con pérdida de ' + plata_(-m.resultado), 'Los gastos (' + plata_(m.gastos) + ') superaron a los honorarios (' + plata_(m.honorarios) + '). Para cubrirlos faltaron ' + plata_(-m.resultado) + '.',
      'Honorarios ' + plata_(m.honorarios) + ' − gastos ' + plata_(m.gastos) + ' = ' + plata_(m.resultado) + '. Es el ABONO + ABONO RENTA del resumen de la planilla.', { c: ['hon', 'hon_grupo', 'gas'] }));
    else out.push(c_('ok', 'resultado', 'El mes dejó ' + plata_(m.resultado) + ' a favor', 'De cada $100 de honorarios quedaron $' + Math.round(m.margen || 0) + ' después de pagar los gastos (margen ' + (m.margen || 0) + ' %).',
      'Honorarios ' + plata_(m.honorarios) + ' − gastos ' + plata_(m.gastos) + ' = ' + plata_(m.resultado) + '; margen = resultado ÷ honorarios.', { c: ['hon', 'hon_grupo', 'gas'] }));
  }
  // Honorarios vs mes anterior
  const vh = ant ? variacion_(m.honorarios, ant.honorarios) : null;
  if (vh && vh.pct !== null && Math.abs(vh.pct) >= 15) {
    const t = mayorCambio_(m.hon_cliente, ant.hon_cliente);
    out.push(c_(vh.pct < 0 ? 'alerta' : 'ok', 'honorarios_var', 'Los honorarios ' + (vh.pct < 0 ? 'bajaron ' : 'subieron ') + Math.abs(vh.pct) + ' % respecto de ' + nombreMes_(ant.periodo),
      'Pasaron de ' + plata_(ant.honorarios) + ' a ' + plata_(m.honorarios) + ' (' + (vh.dif < 0 ? '' : '+') + plata_(vh.dif) + ').' + (t ? ' El cliente que más explica el cambio es ' + t.k + ' (' + plata_(t.antes) + ' → ' + plata_(t.actual) + ').' : ''),
      'Variación = (honorarios del mes − honorarios del mes anterior) ÷ honorarios del mes anterior. El cliente que más explica el cambio es el de mayor diferencia entre los dos meses.', { c: ['hon', 'hon_grupo'] }));
  }
  // Gastos vs mes anterior y gastos inusuales
  const vg = ant ? variacion_(m.gastos, ant.gastos) : null;
  if (vg && vg.pct !== null && vg.pct >= 15 && vg.dif > 100000) {
    const t = mayorCambio_(m.gas_plan, ant.gas_plan);
    out.push(c_('alerta', 'gastos_var', 'Los gastos subieron ' + vg.pct + ' % respecto de ' + nombreMes_(ant.periodo),
      'Pasaron de ' + plata_(ant.gastos) + ' a ' + plata_(m.gastos) + ' (+' + plata_(vg.dif) + ').' + (t && t.d > 0 ? ' El mayor aumento está en «' + t.k + '»: ' + plata_(t.antes) + ' → ' + plata_(t.actual) + '.' : ''),
      'Variación = (gastos del mes − gastos del mes anterior) ÷ gastos del mes anterior; el plan de cuenta que más subió es el de mayor diferencia.', { c: ['gas'], pl: t ? t.k : '' }));
  } else if (vg && vg.pct !== null && vg.pct <= -15 && ant.gastos) {
    out.push(c_('ok', 'gastos_var', 'Los gastos bajaron ' + Math.abs(vg.pct) + ' % respecto de ' + nombreMes_(ant.periodo), 'Pasaron de ' + plata_(ant.gastos) + ' a ' + plata_(m.gastos) + '.', 'Variación = (gastos del mes − gastos del mes anterior) ÷ gastos del mes anterior.', { c: ['gas'] }));
  }
  if (prom3) {
    Object.keys(m.gas_plan).forEach((k) => {
      const v = m.gas_plan[k], base = prom3.gas_plan[k] || 0;
      if (v > 150000 && v > base * 2) out.push(c_('alerta', 'gasto_inusual:' + k, base ? '«' + k + '» fue más alto de lo habitual' : '«' + k + '» es un gasto nuevo', plata_(v) + ' este mes; ' + (base ? 'el promedio de los meses anteriores fue ' + plata_(base) : 'no aparecía en los meses anteriores') + '.',
        'Se avisa cuando un plan de cuenta supera el doble de su promedio de los meses anteriores con gastos (al menos 2 de los últimos 3) y pasa de $150.000.', { c: ['gas'], pl: k }));
    });
  }
  // Concentración de clientes
  const tops = top_(m.hon_cliente, 3);
  if (m.honorarios > 0 && tops.length) {
    const p1 = pct_(tops[0].v, m.honorarios), p3 = pct_(tops.reduce((s, x) => s + x.v, 0), m.honorarios);
    if (p1 >= 30) out.push(c_('alerta', 'concentracion', tops[0].k + ' explica el ' + p1 + ' % de los honorarios', 'Depender tanto de un cliente es un riesgo: si se atrasa o se va, el mes cambia mucho. Los tres mayores suman el ' + p3 + ' %.',
      'Participación = honorarios del cliente ÷ honorarios del mes. Se avisa desde el 30 %.', { c: ['hon', 'hon_grupo'], n: tops[0].k }));
  }
  // Fondos de clientes y caja libre
  if (extra.deudores && extra.deudores.n) out.push(c_('critico', 'deudores', extra.deudores.n + ' cliente(s) deben ' + plata_(extra.deudores.monto) + ' de fondos', 'Se pagó por ellos más de lo que mandaron: ese dinero salió de la empresa (o de otros clientes) y hay que pedírsela. El mayor: ' + extra.deudores.top + '.',
    'Por cliente, acumulado desde ' + nombreMes_(extra.deudores.desde) + ': recibido − pagado por él − lo que sobró y se cobró. Un saldo negativo es una deuda del cliente. Ojo: si el cliente mandó el dinero antes de ' + nombreMes_(extra.deudores.desde) + ' (meses no cargados en SIGSO), aparece como deuda sin serlo: carga esos meses o revisa su grupo.', { vista: 'clientes' }));
  if (extra.caja_libre !== null && extra.caja_libre !== undefined) {
    const pr = extra.por_registrar || 0, casiCero = extra.gasto_prom && -extra.caja_libre < extra.gasto_prom * 0.05;
    if (extra.caja_libre < 0) out.push(c_(casiCero ? 'alerta' : 'critico', 'caja_libre', casiCero ? 'La caja propia quedó prácticamente en cero' : 'La caja propia quedó en negativo: faltan ' + plata_(-extra.caja_libre),
      'Al cierre, el banco tenía ' + plata_(extra.saldo) + (pr ? '; ' + (pr < 0 ? 'faltaba que registrara salidas por ' + plata_(-pr) : 'faltaba que registrara entradas por ' + plata_(pr)) + ' (neto) de movimientos de ese mes' : '') + ' y ' + plata_(extra.custodia) + ' eran de clientes. Quedan ' + plata_(extra.caja_libre) + ' propios.',
      'Caja libre = saldo final de la cartola + lo del mes que el banco registró después del cierre − suma de los saldos a favor de los clientes.', { vista: 'clientes' }));
    else if (extra.meses_caja !== null && extra.meses_caja < 1) out.push(c_('alerta', 'meses_caja', 'El dinero propio alcanza para menos de un mes de gastos', 'Caja libre ' + plata_(extra.caja_libre) + ' frente a gastos promedio de ' + plata_(extra.gasto_prom) + ' al mes.',
      'Meses de caja = caja libre ÷ gastos promedio de los últimos 3 meses.', null));
  }
  // Cobranza
  if (extra.cobranza && extra.cobranza.vencido > 0 && extra.cobranza.confiable === false) {
    const cb = extra.cobranza;
    out.push(c_('info', 'vencido', plata_(cb.vencido) + ' figuran vencidos, pero la cifra todavía no es real', 'Solo el ' + cb.pct_pagado + ' % de lo facturado aparece pagado: la mayoría de los pagos no lleva su N° de factura en la planilla. Se arregla en Planillas › Estado con «Poner los N° de factura seguros».',
      'Una factura queda pagada cuando la fila del abono lleva su N° en la planilla. Mientras menos del 80 % de lo facturado esté unido a su pago, lo vencido no se toma como alerta.', { vista: 'cobranza' }));
  } else if (extra.cobranza && extra.cobranza.vencido > 0) {
    const cb = extra.cobranza, p = pct_(cb.vencido, cb.por_cobrar);
    out.push(c_(p >= 30 ? 'critico' : 'alerta', 'vencido', plata_(cb.vencido) + ' en facturas vencidas', 'Es el ' + p + ' % de lo por cobrar (' + plata_(cb.por_cobrar) + ')' + (cb.corte ? ' al ' + cb.corte.split('-').reverse().join('-') : '') + '.' + (cb.top ? ' El mayor deudor: ' + cb.top + '.' : ''),
      'Facturas con saldo cuya fecha de vencimiento ya pasó, con las facturas y los pagos hasta la fecha del informe (un mes terminado se mira a su último día). Una factura queda pagada cuando la fila del abono lleva su N° en la planilla.', { vista: 'cobranza' }));
  }
  // Verificación con la cartola
  const v = m.verif;
  if (!m.banco.cuadra || m.banco.cortes) out.push(c_('critico', 'cartola', 'La cartola de ' + P + ' no cuadra', m.banco.cortes ? 'La cadena de saldos se corta en ' + m.banco.cortes + ' fila(s): puede haber movimientos repetidos o faltantes.' : 'Saldo inicial + movimientos no da el saldo final.',
    'Cada saldo de la cartola debe ser el anterior más el movimiento; y saldo inicial + suma de movimientos = saldo final.', { b: ['ok', 'falta'] }));
  if (v.falta || v.esperando) out.push(c_('alerta', 'verificacion', 'Hay ' + (v.falta + v.esperando) + ' fila(s) sin verificar contra la cartola', (v.falta ? v.falta + ' movimiento(s) del banco sin anotar (' + plata_(v.m_falta) + ')' : '') + (v.falta && v.esperando ? ' y ' : '') + (v.esperando ? v.esperando + ' anotada(s) que el banco no trae (' + plata_(v.m_esperando) + ')' : '') + '. Mientras existan, las cifras del mes son provisorias.',
    'Una fila está verificada cuando lo anotado coincide con un movimiento de la cartola (mismo monto, hasta 3 días de diferencia).', { b: ['falta', 'esperando'] }));
  else if (m.n_filas && m.banco.saldo_final_conocido) out.push(c_('ok', 'verificacion', 'Todo lo anotado está en la cartola', 'Las ' + m.n_filas + ' filas del mes coinciden con el banco.', 'Una fila está verificada cuando coincide con un movimiento de la cartola.', null));
  if (v.diferencias.length) out.push(c_('alerta', 'digitacion', v.diferencias.length + ' posible(s) monto(s) mal digitado(s)', v.diferencias.slice(0, 3).map((d) => 'anotado ' + plata_(d.anotada.monto) + ' (' + (d.anotada.nombre || 'sin nombre') + ') y el banco trae ' + plata_(d.banco.monto)).join('; ') + '.',
    'Una fila anotada que el banco no trae y un movimiento del banco sin anotar, del mismo sentido, con fechas a 5 días o menos y montos que difieren en 10 % o menos.', { b: ['falta', 'esperando'] }));
  if (m.n_sin_completar) out.push(c_('info', 'sin_completar', m.n_sin_completar + ' fila(s) sin completar (' + plata_(m.sin_completar) + ')', 'Les falta la OBS o el nombre: no entran a honorarios ni a gastos hasta completarlas.', 'Filas sin OBS (o del banco sin anotar). Se completan en la planilla.', { c: ['sin'] }));
  if (m.pendiente) out.push(c_('info', 'pendiente', plata_(m.pendiente) + ' en grupos abiertos', 'Lo que sobró de esos grupos todavía no se decide (honorario, a favor del cliente o pendiente).', 'Suma de lo que sobra de los grupos marcados PENDIENTE.', { c: ['pend'] }));
  if (m.honorarios > 0) {
    const pr = pct_(m.recurrentes, m.honorarios);
    out.push(c_('info', 'recurrentes', pr + ' % de los honorarios son mensuales (recurrentes)', 'Los honorarios mensuales dan estabilidad; el resto (renta, asesorías puntuales) varía de un mes a otro.', 'Honorarios con plan «Servicio Mensual» (incluye lo cobrado de los grupos) ÷ honorarios del mes.', { c: ['hon', 'hon_grupo'] }));
  }
  return out.sort((a, b) => ORDEN_[a.nivel] - ORDEN_[b.nivel]);
}

/** Tendencia simple (mínimos cuadrados): cuánto cambia por mes. */
function tendencia_(vals) {
  const n = vals.length; if (n < 3) return null;
  const xm = (n - 1) / 2, ym = vals.reduce((s, v) => s + v, 0) / n;
  let num = 0, den = 0; vals.forEach((v, i) => { num += (i - xm) * (v - ym); den += (i - xm) * (i - xm); });
  const pend = den ? num / den : 0;
  return { por_mes: Math.round(pend), pct: ym ? Math.round((pend / Math.abs(ym)) * 1000) / 10 : null, promedio: Math.round(ym) };
}

// ---------------------------------------------------------------- del resultado a la caja, y meses incompletos (28-12-2026)

/**
 * De la caja libre con que empezó el período a la caja con que terminó: resultado, plata que fue a (o vino de) otras
 * empresas del grupo, otras cuentas propias y pagos que no son de un cliente. Sin esto, un resultado de millones con la
 * caja en cero no se entiende. Lo de las empresas sale de la cuenta corriente (finanzasEntreEmpresas), la misma del
 * tablero: así las dos cifras no se contradicen. «otros» es lo que falta para llegar a la caja final.
 */
function puente_(ini, fin, ms, filas, movs, ctx) {
  const total = (o) => Object.keys(o).reduce((a, k) => a + o[k], 0);
  const lista = (o) => Object.keys(o).map((k) => ({ nombre: k, monto: o[k] })).filter((x) => x.monto).sort((a, b) => a.monto - b.monto);
  const emp = {}, ajenos = {}, ids = new Set();
  movs.forEach((x) => { sumar_(emp, x.empresa, x.monto); ids.add(String(x.id).split(':')[0]); });
  let propias = 0;
  filas.forEach((f) => {
    if (/^g:/.test(f.id) || ['tra', 'fon_rec', 'fon_pag'].indexOf(f.c) === -1 || ids.has(f.id)) return;
    if (f.pr) propias += f.m;
    else if (f.c === 'tra' || (!f.int && !esCliente_(ctx, f.n))) sumar_(ajenos, f.n || 'Sin nombre', f.m);
  });
  // Lo que sobró de un grupo sin cliente y se cobró ya está en el resultado: no se cuenta dos veces.
  filas.forEach((f) => { if (f.c === 'hon_grupo' && !f.int && !esCliente_(ctx, f.n)) sumar_(ajenos, f.n || 'Sin nombre', -f.m); });
  const resultado = ms.reduce((a, m) => a + m.resultado, 0), empresas = total(emp), noClientes = total(ajenos);
  // Sin un mes anterior cargado se parte del saldo inicial de la primera cartola (no se sabe cuánto era de clientes).
  const b0 = ms[0].banco, conAnterior = !!(ini && ini.n_filas && ini.caja_libre !== null);
  const inicio = conAnterior ? ini.caja_libre : b0.saldo_final_conocido && !b0.cuentas_sin_cartola.length ? b0.saldo_inicial : null;
  const conCaja = inicio !== null && fin.caja_libre !== null;
  return { inicio: conCaja ? inicio : null, desde_banco: conCaja && !conAnterior, final: fin.caja_libre, resultado, empresas, detalle_empresas: lista(emp), propias, no_clientes: noClientes, detalle_no_clientes: lista(ajenos).slice(0, 6),
    otros: conCaja ? fin.caja_libre - inicio - resultado - empresas - propias - noClientes : null };
}

/**
 * Meses sin un gasto que se paga casi siempre (arriendo, cuentas básicas, sueldos): si está en 6 de cada 10 meses del
 * período y en alguno no aparece, lo más probable es que se haya pagado desde otra cuenta o que falte clasificarlo.
 * Se pide un período de 4 meses o más: con menos no hay una costumbre que mirar.
 */
const SIEMPRE_ = /ARRIENDO|CUENTAS BASICAS|SUELDO|REMUNERAC/;
function gastosFaltantes_(ms) {
  const con = ms.filter((m) => m.n_filas && (m.honorarios || m.gastos));
  if (con.length < 4) return [];
  const planes = new Set(); con.forEach((m) => Object.keys(m.gas_plan).forEach((k) => { if (SIEMPRE_.test(N(k))) planes.add(k); }));
  const out = [];
  planes.forEach((k) => {
    const si = con.filter((m) => m.gas_plan[k] > 0), no = con.filter((m) => !(m.gas_plan[k] > 0));
    if (no.length && si.length / con.length >= 0.6) out.push({ plan: k, meses: no.map((m) => m.periodo), habitual: Math.round(si.reduce((a, m) => a + m.gas_plan[k], 0) / si.length) });
  });
  return out.sort((a, b) => b.habitual * b.meses.length - a.habitual * a.meses.length);
}
/** Separa lo que falta en lo que sigue pendiente y lo que ya tiene constancia (finanzasCierre.constanciaGasto). */
function conConstancia_(faltan, constancias) {
  const de = (f, mes) => constancias.find((c) => c.mes === mes && N(c.plan) === N(f.plan));
  const pendientes = [], aceptados = [];
  faltan.forEach((f) => {
    const sin = f.meses.filter((p) => !de(f, p)), con = f.meses.filter((p) => de(f, p));
    if (sin.length) pendientes.push(Object.assign({}, f, { meses: sin }));
    const porMotivo = new Map();
    con.forEach((p) => { const c = de(f, p), k = c.motivo + '|' + c.por; const g = porMotivo.get(k) || { plan: f.plan, meses: [], habitual: f.habitual, motivo: c.motivo, por: c.por, en: c.en }; g.meses.push(p); porMotivo.set(k, g); });
    aceptados.push(...porMotivo.values());
  });
  return { pendientes, aceptados };
}
/** «enero, febrero y marzo 2026»: el año una sola vez cuando es el mismo. */
function meses_(l) { const a = [...l].sort(), uno = a.every((p) => p.slice(0, 4) === a[0].slice(0, 4)); return uno && a.length ? lista_(a.map((p) => MESES_[Number(p.slice(5, 7)) - 1])) + ' ' + a[0].slice(0, 4) : lista_(a.map(nombreMes_)); }
function lista_(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; }

function comentariosRango_(todos, x) {
  const out = [];
  x = x || {};
  const faltan = x.faltan || [], constancias = x.constancias || [], incompletos = new Set(faltan.concat(constancias).flatMap((f) => f.meses));
  // Solo cuentan los meses con honorarios o gastos anotados: un mes vacío no es un mes en $0 (daría tendencias falsas).
  const ms = todos.filter((m) => m.honorarios || m.gastos);
  const vacios = todos.filter((m) => !(m.honorarios || m.gastos));
  if (vacios.length) out.push(c_('info', 'meses_sin_datos', vacios.length + ' mes(es) del período sin honorarios ni gastos anotados', vacios.map((m) => nombreMes_(m.periodo)).join(', ') + ': no se usan para promedios, tendencias ni comparaciones.', 'Un mes sin filas de honorarios ni de gastos se deja fuera de los cálculos del período para no confundir «sin datos» con «$0».', null));
  if (!ms.length) return out;
  const P0 = nombreMes_(ms[0].periodo), P1 = nombreMes_(ms[ms.length - 1].periodo);
  const tot = (k) => ms.reduce((s, m) => s + m[k], 0);
  const res = tot('resultado'), hon = tot('honorarios'), gas = tot('gastos');
  out.push(c_(res < 0 ? 'critico' : 'ok', 'resultado_rango', 'Entre ' + P0 + ' y ' + P1 + ' el resultado acumulado fue ' + plata_(res), 'Honorarios ' + plata_(hon) + ' y gastos ' + plata_(gas) + ' en ' + ms.length + ' mes(es) con datos (promedio de ' + plata_(res / ms.length) + ' al mes).',
    'Suma de (honorarios − gastos) de cada mes del período.', { c: ['hon', 'hon_grupo', 'gas'] }));
  const neg = ms.filter((m) => m.resultado < 0);
  if (neg.length) out.push(c_(neg.length > ms.length / 2 ? 'critico' : 'alerta', 'meses_negativos', neg.length + ' de ' + ms.length + ' meses cerraron con pérdida', neg.map((m) => nombreMes_(m.periodo) + ' (' + plata_(m.resultado) + ')').join(', ') + '.', 'Meses en que los gastos superaron a los honorarios.', null));
  // Los meses con gastos faltantes no sirven para comparar gastos ni resultados: parecerían los mejores.
  const enteros = ms.filter((m) => !incompletos.has(m.periodo));
  const sinContar = incompletos.size ? ' No cuenta ' + meses_([...incompletos]) + ', que tienen gastos faltantes.' : '';
  if (constancias.length) {
    const estC = constancias.reduce((a, f) => a + f.habitual * f.meses.length, 0);
    out.push(c_('info', 'gastos_constancia', 'Con constancia: gastos habituales sin pago en ' + meses_([...new Set(constancias.flatMap((f) => f.meses))]),
      constancias.map((f) => '«' + f.plan + '» en ' + meses_(f.meses) + ': ' + f.motivo + ' (' + f.por + ')').join('; ') + '. Como referencia, lo habitual en esos meses serían ' + plata_(estC) + ', que no están en el resultado.',
      'Un gasto de todos los meses que no aparece, ya revisado por quien cierra. La constancia no cambia ninguna cifra: solo deja dicho qué se revisó, quién y cuándo.', null));
  }
  if (faltan.length) {
    const nMeses = new Set(faltan.flatMap((f) => f.meses)).size;
    const est = faltan.reduce((a, f) => a + f.habitual * f.meses.length, 0);
    out.push(c_('critico', 'gastos_faltan', 'Faltan gastos habituales en ' + nMeses + (nMeses === 1 ? ' mes: el' : ' meses: el')+ ' resultado del período se ve mejor de lo que es',
      faltan.map((f) => '«' + f.plan + '» no aparece en ' + meses_(f.meses) + ' (normalmente ' + plata_(f.habitual) + ' al mes)').join('; ') + '. Si se pagaron desde otra cuenta, el resultado real sería unos ' + plata_(est) + ' menor.' +
        (x.puente && x.puente.propias < 0 ? ' En el período salieron ' + plata_(-x.puente.propias) + ' a otras cuentas propias: puede ser esa plata.' : ''),
      'Se avisa cuando un gasto que está en al menos 6 de cada 10 meses del período (arriendo, cuentas básicas o sueldos) no aparece en alguno. El monto es una referencia: lo habitual de ese gasto × los meses en que falta. Se arregla cargando la otra cuenta o corrigiendo el plan en la planilla.', { c: ['tra'] }));
  }
  if (x.puente && Math.abs(x.puente.empresas) > Math.max(1000000, Math.abs(res) * 0.1)) {
    const pe = x.puente, sale = pe.empresas < 0;
    out.push(c_('alerta', 'plata_grupo', plata_(Math.abs(pe.empresas)) + (sale ? ' fueron a otras empresas del grupo' : ' llegaron de otras empresas del grupo'),
      (sale ? 'No es gasto, pero esa plata ya no está en la cuenta. ' : 'No es ingreso: hay que devolverla. ') + 'Neto por empresa: ' + pe.detalle_empresas.map((e) => e.nombre + ' ' + plata_(e.monto)).join(', ') + '.',
      'Préstamos y pagos hechos por otras empresas del grupo − lo que devolvieron, en el período. Es la misma cuenta corriente de FLUJO › Entre empresas.', null));
  }
  if (x.sin_factura && x.sin_factura.monto > hon * 0.1) out.push(c_('alerta', 'sin_factura', plata_(x.sin_factura.monto) + ' de honorarios sin N° de factura',
    'Son ' + x.sin_factura.n + ' abonos (el ' + pct_(x.sin_factura.monto, hon) + ' % de los honorarios). Conviene revisar si falta anotar la factura, si no se emitió o si era plata del cliente para sus pagos.',
    'Filas de honorarios que entraron y no tienen nada en la columna «N° factura». No incluye lo que sobró de los grupos.', { c: ['hon'], sf: 1 }));
  if (x.sii_pendientes && x.sii_pendientes.length) out.push(c_('info', 'sii_sin_comprobar', x.sii_pendientes.length + (x.sii_pendientes.length === 1 ? ' mes' : ' meses') + ' de ventas sin cuadrar con el SII', meses_(x.sii_pendientes) + '. No cambia el resultado (que sale del banco), pero sí la cobranza.',
    'Meses con ventas del SII cargadas que no tienen la comprobación «Cuadra con el SII». Se hace en Cobranza › Cuadrar con el SII.', null));
  const th = tendencia_(ms.map((m) => m.honorarios)), tg = tendencia_(enteros.map((m) => m.gastos));
  if (th && th.pct !== null && Math.abs(th.pct) >= 3) out.push(c_(th.pct < 0 ? 'alerta' : 'ok', 'tendencia_hon', 'Los honorarios van ' + (th.pct < 0 ? 'a la baja' : 'al alza') + ': ' + (th.por_mes < 0 ? '' : '+') + plata_(th.por_mes) + ' por mes', 'Equivale a ' + (th.pct < 0 ? '' : '+') + th.pct + ' % del promedio mensual (' + plata_(th.promedio) + ').',
    'Tendencia lineal (mínimos cuadrados) de los honorarios mes a mes: la recta que mejor sigue los puntos y su pendiente.', { c: ['hon', 'hon_grupo'] }));
  if (tg && tg.pct !== null && tg.pct >= 3) out.push(c_('alerta', 'tendencia_gas', 'Los gastos van al alza: +' + plata_(tg.por_mes) + ' por mes', 'Equivale a +' + tg.pct + ' % del promedio mensual de gastos (' + plata_(tg.promedio) + ').' + sinContar, 'Tendencia lineal de los gastos mes a mes.', { c: ['gas'] }));
  const mejor = enteros.length && enteros.reduce((a, b) => (b.resultado > a.resultado ? b : a)), peor = enteros.length && enteros.reduce((a, b) => (b.resultado < a.resultado ? b : a));
  if (enteros.length > 2) out.push(c_('info', 'mejor_peor', 'Mejor mes: ' + nombreMes_(mejor.periodo) + ' · peor mes: ' + nombreMes_(peor.periodo), 'Resultado de ' + plata_(mejor.resultado) + ' frente a ' + plata_(peor.resultado) + '.' + sinContar, 'Se comparan los resultados (honorarios − gastos) de cada mes.', null));
  if (ms.length >= 4) {
    const mitad = Math.floor(ms.length / 2), mg = Math.floor(enteros.length / 2), a = {}, b = {};
    enteros.slice(0, mg).forEach((m) => Object.keys(m.gas_plan).forEach((k) => sumar_(a, k, m.gas_plan[k] / mg)));
    enteros.slice(mg).forEach((m) => Object.keys(m.gas_plan).forEach((k) => sumar_(b, k, m.gas_plan[k] / (enteros.length - mg))));
    const t = enteros.length >= 4 ? mayorCambio_(b, a) : null;
    if (t && t.d > 100000) out.push(c_('alerta', 'gasto_crece', '«' + t.k + '» es el gasto que más creció', 'Promedio mensual de ' + plata_(t.antes) + ' en la primera mitad del período y de ' + plata_(t.actual) + ' en la segunda.' + sinContar, 'Se compara el promedio mensual de cada plan de cuenta entre la primera y la segunda mitad del período.', { c: ['gas'], pl: t.k }));
    const ca = {}, cb = {};
    ms.slice(0, mitad).forEach((m) => Object.keys(m.hon_cliente).forEach((k) => sumar_(ca, k, m.hon_cliente[k] / mitad)));
    ms.slice(mitad).forEach((m) => Object.keys(m.hon_cliente).forEach((k) => sumar_(cb, k, m.hon_cliente[k] / (ms.length - mitad))));
    const tc = mayorCambio_(cb, ca);
    if (tc && Math.abs(tc.d) > 100000) out.push(c_(tc.d < 0 ? 'alerta' : 'ok', 'cliente_cambia', tc.k + ' es el cliente que más ' + (tc.d < 0 ? 'bajó' : 'creció'), 'Promedio mensual de ' + plata_(tc.antes) + ' en la primera mitad y ' + plata_(tc.actual) + ' en la segunda.', 'Se compara el promedio mensual de honorarios de cada cliente entre la primera y la segunda mitad del período.', { c: ['hon', 'hon_grupo'], n: tc.k }));
  }
  const sinVerif = ms.filter((m) => m.verif.falta || m.verif.esperando);
  if (sinVerif.length) out.push(c_('alerta', 'verificacion_rango', sinVerif.length + ' mes(es) con filas sin verificar contra la cartola', sinVerif.map((m) => nombreMes_(m.periodo) + ': ' + (m.verif.falta + m.verif.esperando)).join(' · ') + '. Esas cifras son provisorias.', 'Filas del banco sin anotar o anotadas que el banco no trae, por mes.', { b: ['falta', 'esperando'] }));
  return out.sort((a, b) => ORDEN_[a.nivel] - ORDEN_[b.nivel]);
}

// ---------------------------------------------------------------- el informe

/**
 * data: { desde 'AAAA-MM', hasta 'AAAA-MM', empresa ('' = todo el grupo) }
 * Un solo mes: desde = hasta. Las series traen además los 5 meses anteriores (para comparar y ver la tendencia).
 */
// ---------------------------------------------------------------- rentabilidad por cliente (B5, 15-12-2026)

/**
 * Cuánto deja cada cliente frente al trabajo que da, en los últimos 6 meses: honorarios cobrados, pagos hechos por su
 * cuenta (IVA, imposiciones, sueldos…) y plata movida. El «honorario por pago» de cada cliente se compara con el de la
 * cartera: muy por debajo = cobra poco para el trabajo que da. «Para llegar al promedio» es cuánto tendría que pagar al
 * mes para quedar en el promedio de la cartera; es una referencia para conversar el precio, no un cálculo de costos.
 */
const RENT_MESES = 6, RENT_MIN_PAGOS = 6;
function rentabilidad_(acum, desde, hasta, maestro) {
  // Solo clientes del maestro: un nombre sin ficha (un trabajador, «ARRIENDO») no es un cliente al que subirle el precio.
  const todos = [...acum.values()].filter((c) => c.pagos >= 3 || c.honorarios > 0);
  const sinFicha = maestro && maestro.size ? todos.filter((c) => !maestro.has(N(c.cliente))) : [];
  const l = todos.filter((c) => sinFicha.indexOf(c) === -1);
  const base = l.filter((c) => c.pagos >= RENT_MIN_PAGOS && c.honorarios > 0);
  const totH = base.reduce((a, c) => a + c.honorarios, 0), totP = base.reduce((a, c) => a + c.pagos, 0);
  const prom = totP ? Math.round(totH / totP) : 0;
  const clientes = l.map((c) => {
    const meses = c.meses.size || 1;
    const porPago = c.pagos ? Math.round(c.honorarios / c.pagos) : null;
    const movido = c.recibido + c.pagado;
    let estado = 'SIN_FONDOS';
    if (c.pagos >= RENT_MIN_PAGOS) estado = c.honorarios <= 0 ? 'SIN_HONORARIO' : porPago < prom * 0.5 ? 'BAJO' : porPago > prom * 1.5 ? 'ALTO' : 'NORMAL';
    else if (c.pagos) estado = 'POCOS_PAGOS';
    const mensual = Math.round(c.honorarios / meses);
    const objetivo = c.pagos >= RENT_MIN_PAGOS && prom ? Math.round((prom * c.pagos) / meses) : null;
    return { cliente: c.cliente, honorarios: c.honorarios, mensual, pagos: c.pagos, pagos_mes: Math.round((c.pagos / meses) * 10) / 10, recibido: c.recibido, pagado: c.pagado, movido,
      por_pago: porPago, pct_movido: movido ? Math.round((c.honorarios / movido) * 1000) / 10 : null, meses, estado,
      objetivo_mensual: objetivo, diferencia_mensual: objetivo !== null && objetivo > mensual ? objetivo - mensual : 0 };
  });
  const orden = { SIN_HONORARIO: 0, BAJO: 1, NORMAL: 2, ALTO: 3, POCOS_PAGOS: 4, SIN_FONDOS: 5 };
  clientes.sort((a, b) => orden[a.estado] - orden[b.estado] || b.diferencia_mensual - a.diferencia_mensual || b.honorarios - a.honorarios);
  const bajos = clientes.filter((c) => c.estado === 'BAJO' || c.estado === 'SIN_HONORARIO');
  return { desde, hasta, meses: RENT_MESES, min_pagos: RENT_MIN_PAGOS, promedio_por_pago: prom, clientes,
    resumen: { clientes: clientes.length, bajos: bajos.length, potencial_mensual: bajos.reduce((a, c) => a + c.diferencia_mensual, 0) },
    sin_ficha: sinFicha.map((c) => ({ nombre: c.cliente, pagos: c.pagos, honorarios: c.honorarios })) };
}

// ---------------------------------------------------------------- tablero para decidir (B4, 15-12-2026)

/**
 * Siete indicadores del mes, cada uno con su semáforo, lo que dice en una frase y qué hacer. Salen de las mismas cifras
 * del informe (resultado operativo, honorarios por cliente sin las empresas del grupo, caja libre, cobranza) y de la
 * cuenta corriente entre empresas. Un indicador que todavía no es confiable lo dice (nivel «info») en vez de alarmar.
 */
function tablero_(db, porMes, hasta, cob, primerDato, hoy) {
  const M = (k) => porMes[mesMas_(hasta, k)] || null;
  const m = M(0);
  if (!m || !m.n_filas) return [];
  const out = [];
  const enCurso = hasta >= hoy.slice(0, 7);
  const prev = [-1, -2, -3].map(M).filter((x) => x && x.n_filas);
  const ult3 = [m].concat(prev.slice(0, 2));
  const prom = (l, k) => l.length ? l.reduce((a, x) => a + (x[k] || 0), 0) / l.length : 0;

  // 1. Resultado (promedio de 3 meses: un mes solo engaña).
  const res3 = prom(ult3, 'resultado'), hon3 = prom(ult3, 'honorarios');
  const mg3 = hon3 ? Math.round((res3 / hon3) * 1000) / 10 : null;
  out.push({ id: 'resultado', titulo: 'Resultado (promedio 3 meses)', valor: Math.round(res3), formato: 'plata', extra: mg3 === null ? '' : 'margen ' + mg3 + ' %',
    nivel: res3 < 0 ? 'critico' : mg3 !== null && mg3 < 10 ? 'alerta' : 'ok',
    lectura: res3 < 0 ? 'En los últimos 3 meses la empresa gastó más de lo que ganó.' : mg3 !== null && mg3 < 10 ? 'Gana, pero poco: de cada $100 de honorarios quedan menos de $10.' : 'La empresa gana plata de forma sostenida.',
    accion: res3 < 0 || (mg3 !== null && mg3 < 10) ? 'Revisar los gastos que más crecieron y los clientes que pagan poco por el trabajo que dan (Rentabilidad por cliente).' : m.meses_caja !== null && m.meses_caja < 2 ? 'Mantener, y usar el excedente para hacer colchón de caja antes de invertir.' : 'Mantener; decidir en qué invertir el excedente.' });

  // 2. Ingreso mensual recurrente (igualas).
  const rec0 = m.recurrentes, recP = prom(prev, 'recurrentes');
  const varRec = recP ? Math.round(((rec0 - recP) / recP) * 1000) / 10 : null;
  out.push({ id: 'recurrente', titulo: 'Honorarios mensuales (igualas)', valor: rec0, formato: 'plata', extra: varRec === null ? '' : (varRec >= 0 ? '+' : '') + varRec + ' % vs. los 3 meses anteriores',
    nivel: enCurso ? 'info' : varRec !== null && varRec <= -20 ? 'critico' : varRec !== null && varRec <= -10 ? 'alerta' : 'ok',
    lectura: enCurso ? 'El mes todavía no termina: faltan pagos por llegar.' : varRec === null ? 'Sin meses anteriores para comparar.' : varRec < -10 ? 'El ingreso que se repite cada mes bajó.' : 'El ingreso que se repite cada mes se mantiene.',
    accion: varRec !== null && varRec <= -10 && !enCurso ? 'Ver qué clientes dejaron de pagar (indicador siguiente) y llamarlos.' : 'Sin acción.' });

  // 3. Clientes: los que pagan, los nuevos y los que dejaron de pagar.
  const pagan = (x) => new Set(Object.keys((x && x.hon_cliente) || {}).filter((k) => k !== 'Sin nombre' && x.hon_cliente[k] > 0));
  const hoyP = pagan(m), antes = [-1, -2, -3].map((k) => pagan(M(k))), hist = [-1, -2, -3, -4, -5, -6].map((k) => pagan(M(k)));
  const conHistoria = mesMas_(hasta, -3) >= primerDato;
  const nuevos = conHistoria ? [...hoyP].filter((c) => hist.every((s) => !s.has(c))) : [];
  const dejaron = [...new Set(antes.flatMap((s) => [...s]))].filter((c) => !hoyP.has(c) && antes.filter((s) => s.has(c)).length >= 2).map((c) => {
    const montos = [-1, -2, -3].map((k) => ((M(k) || {}).hon_cliente || {})[c] || 0).filter((v) => v > 0);
    const ult = [-1, -2, -3].map((k) => mesMas_(hasta, k)).find((p) => ((porMes[p] || {}).hon_cliente || {})[c] > 0);
    return { cliente: c, mensual: Math.round(montos.reduce((a, v) => a + v, 0) / montos.length), ultimo: ult };
  }).sort((a, b) => b.mensual - a.mensual);
  const enRiesgo = dejaron.reduce((a, x) => a + x.mensual, 0);
  const montoNuevos = nuevos.reduce((a, c) => a + (m.hon_cliente[c] || 0), 0);
  out.push({ id: 'clientes', titulo: 'Clientes que pagan', valor: hoyP.size, formato: 'num',
    extra: (conHistoria ? nuevos.length + ' nuevo(s) · ' : '') + dejaron.length + ' no pagaron este mes',
    nivel: enCurso ? 'info' : enRiesgo > montoNuevos && enRiesgo > 0.05 * (m.honorarios || 1) ? 'alerta' : 'ok',
    lectura: enCurso ? 'El mes todavía no termina: algunos pagan en los primeros días del mes siguiente.'
      : dejaron.length ? dejaron.length + ' cliente(s) que pagaban seguido no pagaron en ' + nombreMes_(hasta) + ': unos ' + plata_(enRiesgo) + ' al mes.' + (conHistoria ? ' Los nuevos suman ' + plata_(montoNuevos) + '.' : '') : 'Todos los que pagaban seguido pagaron.',
    accion: dejaron.length && !enCurso ? 'Llamar primero a los de mayor monto; si se fueron, marcarlos en su ficha.' : 'Sin acción.',
    detalle: dejaron.slice(0, 12).map((x) => ({ nombre: x.cliente, monto: x.mensual, nota: 'último pago ' + nombreMes_(x.ultimo) })),
    nuevos: nuevos.slice(0, 12).map((c) => ({ nombre: c, monto: m.hon_cliente[c] })) });

  // 4. Concentración (honorarios de 3 meses, sin las empresas del grupo).
  const acum = {};
  ult3.forEach((x) => Object.keys(x.hon_cliente).forEach((k) => { if (k !== 'Sin nombre') sumar_(acum, k, x.hon_cliente[k]); }));
  const orden = Object.keys(acum).map((k) => [k, acum[k]]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const tot = orden.reduce((a, x) => a + x[1], 0);
  const top1 = tot ? Math.round((orden[0][1] / tot) * 1000) / 10 : 0, top10 = tot ? Math.round((orden.slice(0, 10).reduce((a, x) => a + x[1], 0) / tot) * 1000) / 10 : 0;
  out.push({ id: 'concentracion', titulo: 'Dependencia del cliente mayor', valor: top1, formato: 'pct', extra: 'los 10 mayores: ' + top10 + ' % · ' + orden.length + ' clientes',
    nivel: top1 > 25 ? 'critico' : top1 > 15 ? 'alerta' : 'ok',
    lectura: orden.length ? orden[0][0] + ' aporta el ' + top1 + ' % de los honorarios de los últimos 3 meses.' : 'Sin honorarios.',
    accion: top1 > 15 ? 'Cuidar esa relación (contrato, servicio) y crecer en clientes medianos para depender menos.' : 'Sin acción.',
    detalle: orden.slice(0, 5).map((x) => ({ nombre: x[0], monto: x[1], nota: Math.round((x[1] / tot) * 1000) / 10 + ' %' })) });

  // 5. Caja.
  out.push({ id: 'caja', titulo: 'Meses de caja', valor: m.meses_caja, formato: 'meses', extra: m.caja_libre === null ? 'falta la cartola' : 'caja libre ' + plata_(m.caja_libre) + ' · gasto ' + plata_(m.gasto_prom) + '/mes',
    nivel: m.meses_caja === null ? 'info' : m.meses_caja < 1 ? 'critico' : m.meses_caja < 2 ? 'alerta' : 'ok',
    lectura: m.meses_caja === null ? 'Sin la cartola de todas las cuentas no se puede calcular.' : m.meses_caja < 1 ? 'La plata libre no alcanza para un mes de gastos.' : m.meses_caja < 2 ? 'Hay poco colchón: un mes malo de cobro se nota de inmediato.' : 'Hay colchón para meses malos.',
    accion: m.meses_caja !== null && m.meses_caja < 2 ? 'Cobrar lo que deben las empresas del grupo y lo vencido; postergar gastos que no sean fijos.' : 'Sin acción.' });

  // 6. Empresas del grupo (cuenta corriente al cierre del mes).
  try {
    const g = require('./finanzasEntreEmpresas').calcular_(db, ultimoDia_(hasta));
    const viejas = g.empresas.filter((e) => e.saldo < 0 && e.dias > 60);
    out.push({ id: 'grupo', titulo: 'Le deben las empresas del grupo', valor: -g.totales.neto, formato: 'plata', extra: g.empresas.filter((e) => e.saldo < 0).length + ' empresa(s) deben' + (viejas.length ? ' · ' + viejas.length + ' hace más de 60 días' : ''),
      nivel: viejas.length ? 'alerta' : 'ok',
      lectura: g.totales.neto < 0 ? 'Es plata de esta cuenta que se usó para otras empresas del grupo.' + (m.gasto_prom ? ' Equivale a ' + Math.round((-g.totales.neto / m.gasto_prom) * 10) / 10 + ' meses de gasto.' : '') : 'Las empresas del grupo no deben.',
      accion: viejas.length ? 'Acordar con cada empresa cuándo devuelve (FLUJO › Entre empresas).' : 'Sin acción.',
      detalle: g.empresas.filter((e) => e.saldo < 0).map((e) => ({ nombre: e.empresa, monto: -e.saldo, nota: e.dias + ' días' })) });
  } catch (e) { /* sin cuenta corriente */ }

  // 7. Cobranza: solo es confiable si los pagos están unidos a sus facturas.
  const unido = cob.facturado ? cob.pagado / cob.facturado : 0;
  const confiable = cob.facturado > 0 && unido >= 0.8;
  // Cobrar rápido lo que se paga no quita que lo pendiente esté vencido: con 30 % o más vencido no va en verde.
  const pVenc = cob.por_cobrar ? Math.round((cob.vencido / cob.por_cobrar) * 100) : 0;
  out.push({ id: 'cobro', titulo: 'Días para cobrar', valor: confiable ? cob.dso : null, formato: 'dias', extra: confiable ? 'vencido ' + plata_(cob.vencido) : 'solo ' + Math.round(unido * 100) + ' % de lo facturado aparece pagado',
    nivel: !confiable ? 'info' : cob.dso > 60 ? 'critico' : cob.dso > 40 || pVenc >= 30 ? 'alerta' : 'ok',
    lectura: !confiable ? 'Todavía no es confiable: los pagos no están unidos a su factura, así que facturas pagadas se ven como deuda.' : 'Lo pendiente equivale a ' + cob.dso + ' días de honorarios.' + (pVenc >= 30 ? ' Pero el ' + pVenc + ' % ya venció.' : ''),
    accion: !confiable ? 'Planillas › Estado: «Poner los N° de factura seguros» en todos los meses.' : cob.dso > 40 || pVenc >= 30 ? 'Cobrar lo vencido de más de 60 días primero.' : 'Sin acción.' });
  return out;
}

/** El informe sin la puerta de la bóveda (lo usan la acción y los avisos de la semana). */
function calcular_(db, data) {
  const ctx = H.contexto_(db);
  const todas = [...ctx.cuentas.values()];
  const empresas = [...new Set(todas.map((c) => c.empresa))].sort();
  const empresa = empresas.indexOf(txt_(data && data.empresa)) !== -1 ? data.empresa : '';
  const cuentas = todas.filter((c) => !empresa || c.empresa === empresa);
  const disponibles = I.db_().prepare('SELECT DISTINCT periodo FROM FIN_MOVIMIENTOS ORDER BY periodo').all().map((r) => r.periodo);
  const ultimo = disponibles[disponibles.length - 1] || hoy_().slice(0, 7);
  const hasta = PER_.test(txt_(data && data.hasta)) ? data.hasta : ultimo;
  const desde = PER_.test(txt_(data && data.desde)) ? data.desde : hasta;
  if (desde > hasta) return errorValidacion('desde', 'El mes «desde» va antes que el mes «hasta».');
  const sel = rango_(desde, hasta);
  if (sel.length > MAX_RANGO) return errorValidacion('desde', 'Elige como máximo ' + MAX_RANGO + ' meses.');
  // Historia: desde el primer mes con datos (para el saldo acumulado de cada cliente), con un tope.
  let inicio = disponibles[0] && disponibles[0] < mesMas_(desde, -5) ? disponibles[0] : mesMas_(desde, -5);
  if (inicio < mesMas_(hasta, -(MAX_HISTORIA - 1))) inicio = mesMas_(hasta, -(MAX_HISTORIA - 1));
  const meses = rango_(inicio, hasta);
  // Desde cuándo se acumulan los saldos de los clientes: lo recibido antes de ese mes no está en SIGSO.
  const primerDato = disponibles.find((p) => p >= inicio) || inicio;
  const porMes = {}, filasSel = [];
  const saldos = new Map(); // cliente → { recibido, pagado, cobrado }
  const custodia = {};
  const rentDesde = mesMas_(hasta, -(RENT_MESES - 1)), rentAcum = new Map();
  // Saldos iniciales aprobados (28-12-2026): lo que el cliente ya tenía al partir. Sin esto, pagar en febrero con plata
  // recibida en diciembre se veía como una deuda del cliente.
  let iniciales = [];
  try { iniciales = require('./finanzasFondos').aperturas_({ hasta: ultimoDia_(hasta) }).filter((a) => a.estado === 'APROBADA' && a.monto && (!empresa || a.empresa === empresa)); } catch (e) { iniciales = []; }
  const nombreCli = new Map(ctx.clientes.map((c) => [c.id, c.nombre]));
  meses.forEach((p, ip) => {
    iniciales.filter((a) => (ip ? a.fecha_corte.slice(0, 7) === p : a.fecha_corte.slice(0, 7) <= p)).forEach((a) => {
      const nom = nombreCli.get(a.cliente_id) || a.cliente, k = N(nom);
      if ((ctx.internos || (ctx.internos = H.internos_(db))).es({ cliente_id: a.cliente_id, cliente: nom })) return;
      let s = saldos.get(k); if (!s) { s = { cliente: nom, recibido: 0, pagado: 0, cobrado: 0 }; saldos.set(k, s); }
      s.recibido += a.monto;
    });
    const r = mes_(db, ctx, cuentas, p);
    porMes[p] = r.m;
    if (sel.indexOf(p) !== -1) r.filas.forEach((f) => filasSel.push(f));
    if (p >= rentDesde) r.filas.forEach((f) => {
      if (!f.n || f.int || f.n === 'sin nombre') return;
      const k = N(f.n);
      let c = rentAcum.get(k); if (!c) { c = { cliente: f.n, honorarios: 0, pagos: 0, recibido: 0, pagado: 0, meses: new Set() }; rentAcum.set(k, c); }
      if (f.c === 'hon' || f.c === 'hon_grupo') { c.honorarios += f.m; c.meses.add(p); }
      else if (f.c === 'fon_pag') { c.pagos++; c.pagado -= f.m; c.meses.add(p); }
      else if (f.c === 'fon_rec') { c.recibido += f.m; c.meses.add(p); }
    });
    r.filas.forEach((f) => {
      if (!f.n || f.int) return; // las empresas del grupo van en la cuenta corriente, no en los fondos de clientes
      const k = N(f.n);
      let s = saldos.get(k); if (!s) { s = { cliente: f.n, recibido: 0, pagado: 0, cobrado: 0 }; saldos.set(k, s); }
      if (f.c === 'fon_rec') s.recibido += f.m; else if (f.c === 'fon_pag') s.pagado -= f.m; else if (f.c === 'hon_grupo') s.cobrado += f.m;
    });
    const lista = [...saldos.values()].map((s) => s.recibido - s.pagado - s.cobrado);
    // Diferencias de menos de $1.000 (redondeos de la planilla) no cuentan como deuda.
    custodia[p] = { a_favor: lista.filter((v) => v > 0).reduce((a, v) => a + v, 0), deben: -lista.filter((v) => v <= -1000).reduce((a, v) => a + v, 0), n_deben: lista.filter((v) => v <= -1000).length };
  });
  // Caja libre y meses de caja por mes (solo con la cartola de todas las cuentas).
  meses.forEach((p, i) => {
    const m = porMes[p], c = custodia[p];
    m.custodia = c.a_favor; m.clientes_deben = c.deben; m.n_clientes_deben = c.n_deben;
    m.caja_libre = m.banco.saldo_final_conocido ? m.banco.saldo_final + m.banco.por_registrar - c.a_favor : null;
    const prev = meses.slice(Math.max(0, i - 2), i + 1).map((q) => porMes[q].gastos).filter((g) => g > 0);
    m.gasto_prom = prev.length ? Math.round(prev.reduce((a, g) => a + g, 0) / prev.length) : 0;
    m.meses_caja = m.caja_libre !== null && m.gasto_prom ? Math.round((m.caja_libre / m.gasto_prom) * 10) / 10 || 0 : null;
  });
  // Clientes al cierre del período: los que deben (negativo) y los de mayor saldo a favor.
  const clientes = [...saldos.values()].map((s) => Object.assign({}, s, { saldo: s.recibido - s.pagado - s.cobrado })).filter((s) => s.saldo >= 1000 || s.saldo <= -1000).sort((a, b) => a.saldo - b.saldo);
  // Cobranza de la empresa elegida. Un mes terminado se mira a su último día (28-12-2026: el informe de marzo mostraba lo
  // vencido en diciembre); el mes en curso, a hoy.
  const hoyReal = hoy_(), hoy = hasta < hoyReal.slice(0, 7) ? ultimoDia_(hasta) : hoyReal;
  const externas_ = (corte) => { try { return H.facturas_(db, null, corte).filter((f) => (!empresa || f.empresa === empresa) && !(ctx.internos || (ctx.internos = H.internos_(db))).es(f)); } catch (e) { return []; } };
  const facturasHoy = externas_(''), facturas = hoy === hoyReal ? facturasHoy : externas_(hoy);
  const aging = { por_vencer: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0 };
  const deudor = {};
  const cob = { corte: hoy, facturado: 0, pagado: 0, por_cobrar: 0, vencido: 0, n_abiertas: 0 };
  facturas.forEach((f) => {
    if (f.estado === 'Incobrable') return;
    cob.facturado += f.total; cob.pagado += f.pagado; cob.por_cobrar += f.saldo;
    if (f.saldo <= 0) return;
    cob.n_abiertas++;
    const d = f.vence && f.vence < hoy ? Math.round((Date.parse(hoy) - Date.parse(f.vence)) / 864e5) : 0;
    if (!d) aging.por_vencer += f.saldo; else { cob.vencido += f.saldo; aging[d <= 30 ? 'd1_30' : d <= 60 ? 'd31_60' : d <= 90 ? 'd61_90' : 'd90'] += f.saldo; }
    sumar_(deudor, f.cliente || 'Sin cliente', f.saldo);
  });
  const topDeudores = top_(deudor, 8).map((x) => ({ cliente: x.k, saldo: x.v }));
  const ult3 = meses.slice(-3).map((p) => porMes[p].honorarios).reduce((a, v) => a + v, 0);
  cob.dso = ult3 > 0 ? Math.round(cob.por_cobrar / (ult3 / 90)) : null;
  cob.aging = aging; cob.top_deudores = topDeudores;
  // Ventas por mes (Registro de Ventas del SII): lo facturado con fecha de emisión en el mes, y cuánto ya se pagó.
  const ventas = {};
  [mesMas_(sel[0], -1)].concat(sel).forEach((p) => {
    const l = facturasHoy.filter((f) => String(f.fecha || '').slice(0, 7) === p && f.estado !== 'Incobrable');
    const porCli = {}; l.forEach((f) => sumar_(porCli, f.cliente || 'Sin cliente', f.total));
    ventas[p] = { periodo: p, facturado: l.reduce((a, f) => a + f.total, 0), n: l.length, pagado: l.reduce((a, f) => a + f.pagado, 0), por_cobrar: l.reduce((a, f) => a + f.saldo, 0),
      vencido: l.filter((f) => f.vencida).reduce((a, f) => a + f.saldo, 0), clientes: top_(porCli, 6).map((x) => ({ cliente: x.k, total: x.v })),
      facturas: l.slice().sort((a, b) => b.total - a.total).slice(0, 40).map((f) => ({ folio: f.folio, cliente: f.cliente, fecha: f.fecha, total: f.total, pagado: f.pagado, saldo: f.saldo, estado: f.estado })) };
  });
  // Deudas anteriores (clientes de antes o que se fueron): lo que falta cobrar hoy.
  let deudasAnt = null;
  try { const l = require('./finanzasDeudas').lista_().deudas; deudasAnt = { saldo: l.reduce((a, x) => a + x.saldo, 0), clientes: l.filter((x) => x.saldo > 0).length, se_fueron: l.filter((x) => x.saldo > 0 && x.estado_cliente === 'SE_FUE').reduce((a, x) => a + x.saldo, 0) }; } catch (e) { deudasAnt = null; }
  // Comentarios
  const ms = sel.map((p) => porMes[p]);
  const fin = porMes[hasta];
  const extra = {
    deudores: fin.n_clientes_deben ? { n: fin.n_clientes_deben, monto: fin.clientes_deben, top: clientes[0] ? clientes[0].cliente + ' (' + plata_(clientes[0].saldo) + ')' : '', desde: primerDato } : null,
    caja_libre: fin.caja_libre, saldo: fin.banco.saldo_final, por_registrar: fin.banco.por_registrar, custodia: fin.custodia, meses_caja: fin.meses_caja, gasto_prom: fin.gasto_prom,
    cobranza: Object.assign({ corte: cob.corte, vencido: cob.vencido, por_cobrar: cob.por_cobrar }, H.confianzaCobranza_(facturas), { top: topDeudores[0] ? topDeudores[0].cliente + ' (' + plata_(topDeudores[0].saldo) + ')' : '' })
  };
  let puente = null, faltan = [], constancias = [], sinFactura = null, siiPend = [];
  if (sel.length > 1) {
    let dejadas = [];
    try { dejadas = require('./finanzasCierre').constanciasGastos_(); } catch (e) { dejadas = []; }
    ({ pendientes: faltan, aceptados: constancias } = conConstancia_(gastosFaltantes_(ms), dejadas));
    let movs = [];
    try { movs = require('./finanzasEntreEmpresas').movimientos_(db, ultimoDia_(hasta)).filter((x) => x.fecha.slice(0, 7) >= desde && cuentas.some((c) => c.banco + ' ···' + c.ultimos4 === x.cuenta && c.empresa === x.de)); } catch (e) { movs = []; }
    puente = puente_(porMes[mesMas_(desde, -1)], fin, ms, filasSel, movs, ctx);
    if (facturas.length) { const l = filasSel.filter((f) => f.c === 'hon' && f.m > 0 && !f.fa); sinFactura = { n: l.length, monto: l.reduce((a, f) => a + f.m, 0) }; }
    try {
      const S = require('./finanzasCotejoSii');
      const emp = [...new Set(cuentas.map((c) => c.empresa))];
      siiPend = sel.filter((p) => emp.some((e) => facturasHoy.some((f) => f.empresa === e && String(f.fecha || '').slice(0, 7) === p) && !((S.ultimaConstancia_(e, p) || {}).cuadra)));
    } catch (e) { siiPend = []; }
  }
  let comentarios;
  if (sel.length === 1) {
    const ant = porMes[mesMas_(hasta, -1)] || null;
    // Lo habitual se mide con al menos 2 de los 3 meses anteriores con gastos anotados; si no, no hay con qué comparar.
    const prev3 = [1, 2, 3].map((k) => porMes[mesMas_(hasta, -k)]).filter((m) => m && m.gastos > 0);
    const prom3 = prev3.length >= 2 ? { gas_plan: prev3.reduce((o, m) => { Object.keys(m.gas_plan).forEach((k) => sumar_(o, k, m.gas_plan[k] / prev3.length)); return o; }, {}) } : null;
    comentarios = comentariosMes_(fin, ant && ant.n_filas ? ant : null, prom3, extra);
  } else {
    comentarios = comentariosRango_(ms, { faltan, constancias, puente, sin_factura: sinFactura, sii_pendientes: siiPend }).concat(comentariosMes_(fin, null, null, extra).filter((c) => /deudores|caja_libre|meses_caja|vencido|cartola|digitacion/.test(c.id))).sort((a, b) => ORDEN_[a.nivel] - ORDEN_[b.nivel]);
  }
  // Calidad: completo solo si en todos los meses elegidos todo está anotado, verificado y la cartola cuadra.
  const razones = [];
  ms.forEach((m) => {
    const P = nombreMes_(m.periodo);
    if (!m.n_filas) razones.push(P + ': sin movimientos');
    if (m.banco.cuentas_sin_cartola.length) razones.push(P + ': sin cartola de ' + m.banco.cuentas_sin_cartola.join(', '));
    if (m.verif.falta) razones.push(P + ': ' + m.verif.falta + ' movimiento(s) del banco sin anotar');
    if (m.verif.esperando) razones.push(P + ': ' + m.verif.esperando + ' fila(s) anotadas que el banco no trae');
    if (m.n_sin_completar) razones.push(P + ': ' + m.n_sin_completar + ' fila(s) sin completar');
    if (!m.banco.cuadra || m.banco.cortes) razones.push(P + ': la cartola no cuadra');
  });
  faltan.forEach((f) => razones.push('«' + f.plan + '» no aparece en ' + meses_(f.meses) + ': puede haberse pagado desde otra cuenta'));
  if (hasta >= hoyReal.slice(0, 7)) razones.push(nombreMes_(hasta) + ' todavía no termina');
  if (primerDato >= desde && ms.some((m) => m.n_clientes_deben || m.custodia)) razones.push('Los saldos de fondos de los clientes parten en ' + nombreMes_(primerDato) + ' (no hay meses anteriores cargados)');
  const serie = meses.filter((p) => p >= mesMas_(desde, -5)).map((p) => porMes[p]);
  return {
    desde, hasta, empresa, empresas, disponibles, hoy: hoyReal, rango: sel,
    cuentas: cuentas.map((c) => ({ empresa: c.empresa, nombre: c.banco + ' ···' + c.ultimos4 })), puente, gastos_faltan: faltan, gastos_constancia: constancias,
    meses: serie, filas: filasSel.slice(0, 8000), filas_truncadas: filasSel.length > 8000,
    clientes: { deben: clientes.filter((c) => c.saldo < 0).slice(0, 15), a_favor: clientes.filter((c) => c.saldo > 0).sort((a, b) => b.saldo - a.saldo).slice(0, 15), desde: primerDato },
    cobranza: cob, ventas, deudas_anteriores: deudasAnt, comentarios, tablero: tablero_(db, porMes, hasta, cob, primerDato, hoyReal), rentabilidad: rentabilidad_(rentAcum, rentDesde < primerDato ? primerDato : rentDesde, hasta, new Set(ctx.clientes.map((c) => c.n))),
    calidad: { estado: razones.length ? 'PROVISORIO' : 'COMPLETO', razones: razones.slice(0, 30) }
  };
}
const informe = B.conBoveda('VER_INFORME', (db, data) => calcular_(db, data));

module.exports = { gastosFaltantes_, puente_, informe, calcular_, mes_, diferencias_, tendencia_, comentariosMes_, comentariosRango_ };
