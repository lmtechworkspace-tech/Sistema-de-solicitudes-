'use strict';

/**
 * Finanzas v6 (30-11-2026) · ¿quedan listas las planillas?: el estado de cada planilla, poner de una vez las facturas
 * seguras de todos los meses y «Traer lo que falta» con un mes sin cartola en medio. Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const Base = require('../logica/finanzasBase');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const C = require('../logica/finanzasCobranza');
const B = require('../logica/finanzasBoveda');
const Falta = require('../logica/finanzasRobotFalta');
const { ACCIONES } = require('../server/router');
const ejecutar = (db, n, data, ctx) => ACCIONES[n](db, data, ctx);

const VENTAS = ['Nro;Tipo Doc;Tipo Venta;Rut cliente;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse Recibo;Fecha Reclamo;Monto Exento;Monto Neto;Monto IVA;Monto total',
  '1;33;Del Giro;76543210-3;PANADERIA SOL DE MAYO SPA;9016;01/09/2026;;;;0;1260504;239496;1500000',
  '2;33;Del Giro;76086428-5;ANDES MONTAJES INDUSTRIALES SPA;9020;05/09/2026;;;;0;252101;47899;300000'].join('\n');

function base(t) {
  const p = preparar(t);
  const { db, ctx, D } = p;
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/08/2026', 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  const g = (campos, extra) => { const r = H.guardar(db, D(Object.assign({ cuenta_ref: cuenta, campos }, extra || {})), ctx); assert.ok(!r._validationError, r.message); return r; };
  return Object.assign(p, { cuenta, g });
}

test('estado de las planillas: qué falta en cada mes y si se puede cerrar', (t) => {
  const { db, ctx, D, g } = base(t);
  g({ fecha: '2026-09-10', monto: 1500000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO' });
  const r = ejecutar(db, 'finanzasEstadoPlanillas', D({}), ctx);
  const ago = r.planillas.find((p) => p.periodo === '2026-08'), sep = r.planillas.find((p) => p.periodo === '2026-09');
  assert.deepEqual([ago.falta_anotar, ago.cartola && ago.cartola.cuadra, ago.listo], [1, true, false], JSON.stringify(ago));
  assert.deepEqual([sep.esperan_cartola, sep.cartola, sep.listo], [1, null, false], 'septiembre: anotado, sin cartola');
  // 09-12-2026: los meses terminados después de septiembre, sin filas, salen como «sin datos» (antes no aparecían).
  const conDatos = r.planillas.filter((p) => !p.sin_datos);
  assert.equal(conDatos[0].periodo, '2026-09', 'el mes más nuevo primero');
  assert.ok(r.planillas.every((p, i) => !i || r.planillas[i - 1].periodo >= p.periodo), 'del más nuevo al más viejo');
  assert.ok(r.planillas.some((p) => p.sin_datos && p.periodo > '2026-09'), 'el mes sin cartola se ve');
  assert.ok(Array.isArray(sep.cierre_falta) && sep.cierre_falta.length, 'dice qué requisito del cierre falta');
});

test('poner de una vez las facturas seguras de todos los meses (las de «solo mismo monto» no se tocan)', (t) => {
  const { db, ctx, D, g } = base(t);
  const imp = C.importarVentas(db, D({ texto: VENTAS, nombre: 'RCV_VENTA_77000000-0_202609.csv', empresa: 'HomePymes' }), ctx);
  assert.ok(!imp._validationError, imp.message);
  g({ fecha: '2026-09-10', monto: 1500000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO' });
  g({ fecha: '2026-09-11', monto: 300000, nombre: 'LOGISTICA SUR', obs: 'ABONO' });
  let r = ejecutar(db, 'finanzasEstadoPlanillas', D({}), ctx);
  assert.equal(r.facturas_seguras, 1);
  const vista = ejecutar(db, 'finanzasFacturasSeguras', D({}), ctx);
  assert.deepEqual([vista.total, vista.por_mes.map((m) => [m.periodo, m.n])], [1, [['2026-09', 1]]], 'sin aplicar: solo cuenta');
  const ap = ejecutar(db, 'finanzasFacturasSeguras', D({ aplicar: true }), ctx);
  assert.deepEqual([ap.puestas, ap.errores], [1, 0], JSON.stringify(ap));
  const h = H.hoja(db, D({ periodo: '2026-09', cuenta_ref: g && B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id }), ctx);
  assert.equal(h.filas.find((f) => f.monto === 1500000).fact, '9016', 'la segura quedó puesta');
  assert.equal(h.filas.find((f) => f.monto === 300000).fact || '', '', 'la de «solo mismo monto» se confirma a mano');
  r = ejecutar(db, 'finanzasEstadoPlanillas', D({}), ctx);
  assert.equal(r.facturas_seguras, 0);
  const bit = ejecutar(db, 'finanzasBitacora', D({}), ctx).filas.find((f) => f.accion === 'FACTURAS_SEGURAS');
  assert.match(bit.detalle, /1 N° de factura puestos en 1 mes/);
});

test('«Traer lo que falta» ve un mes sin cartola en medio (anotado en la planilla, pero el banco no está)', (t) => {
  const { db, ctx, D, g } = base(t);
  const hoy = Base.hoy_;
  Base.hoy_ = () => '2026-11-12';
  try {
    // Cartola de agosto ya está (por base). Se anota septiembre sin su cartola y llega la de octubre completa.
    g({ fecha: '2026-09-10', monto: 50000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO' });
    F.importarCartola(db, D({ filas: cartola([['15/10/2026', 'HONORARIOS', 0, 10000]], { anterior: 1000000, periodo: '01-10-2026 al 31-10-2026' }) }), ctx);
    const r = Falta.calcular_({ tipo: 'BCI' });
    assert.deepEqual(r.huecos, ['2026-09'], JSON.stringify(r));
    assert.equal(r.desde, '2026-09', 'parte desde el hueco, no desde la última cartola');
    const f = ejecutar(db, 'finanzasFuentesEstado', D({}), ctx).empresas.find((e) => e.empresa === 'HomePymes');
    assert.deepEqual(f.cuentas[0].huecos, ['2026-09']);
    assert.equal(f.cuentas[0].al_dia, false);
  } finally { Base.hoy_ = hoy; }
});

test('15-12 · un cliente que paga lo mismo cada mes: cada pago lleva su propia factura (antes todos la más antigua)', (t) => {
  const { db, ctx, D, g, cuenta } = base(t);
  const V = ['Nro;Tipo Doc;Tipo Venta;Rut cliente;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse Recibo;Fecha Reclamo;Monto Exento;Monto Neto;Monto IVA;Monto total',
    '1;33;Del Giro;76543210-3;PANADERIA SOL DE MAYO SPA;101;02/08/2026;;;;0;1260504;239496;1500000',
    '2;33;Del Giro;76543210-3;PANADERIA SOL DE MAYO SPA;102;02/09/2026;;;;0;1260504;239496;1500000',
    '3;33;Del Giro;76543210-3;PANADERIA SOL DE MAYO SPA;103;02/10/2026;;;;0;1260504;239496;1500000'].join('\n');
  assert.ok(!C.importarVentas(db, D({ texto: V, nombre: 'RCV_VENTA_77000000-0_202610.csv', empresa: 'HomePymes' }), ctx)._validationError);
  ['2026-08-20', '2026-09-20', '2026-10-20'].forEach((f) => g({ fecha: f, monto: 1500000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO' }));
  const ap = ejecutar(db, 'finanzasFacturasSeguras', D({ aplicar: true }), ctx);
  assert.equal(ap.puestas, 3, JSON.stringify(ap));
  const fact = ['2026-08', '2026-09', '2026-10'].map((p) => H.hoja(db, D({ periodo: p, cuenta_ref: cuenta }), ctx).filas.find((f) => f.monto === 1500000).fact);
  assert.deepEqual(fact, ['101', '102', '103']);
  const T = H.cobranza(db, D({ estado: 'todas' }), ctx).totales;
  assert.equal(T.por_cobrar, 0, 'las tres quedan pagadas');
});

test('15-12 · se puede corregir un pago de fin de mes que el banco contabilizó al mes siguiente', (t) => {
  const { db, ctx, D, g, cuenta } = base(t);
  const r = g({ fecha: '2026-08-31', monto: 450000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO' });
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['01/09/2026', 'TRANSFER DE PANADERIA SOL', 0, 450000, '2']]) }), ctx);
  const fila = H.hoja(db, D({ periodo: '2026-08', cuenta_ref: cuenta }), ctx).filas.find((f) => f.monto === 450000);
  assert.ok(fila, 'se ve en agosto');
  const mov = B.dbFin().prepare('SELECT periodo FROM FIN_MOVIMIENTOS WHERE id = ?').get(fila.id);
  assert.equal(mov.periodo, '2026-09', 'el banco lo contabilizó en septiembre');
  const e = H.guardar(db, D({ id: fila.id, campos: { fact: '9016' } }), ctx);
  assert.ok(!e._validationError, e.message);
  assert.equal(H.hoja(db, D({ periodo: '2026-08', cuenta_ref: cuenta }), ctx).filas.find((f) => f.id === fila.id).fact, '9016');
  assert.ok(r);
});

test('15-12 · cambiar el plan de un pago de fin de mes no lo mueve al mes del banco', (t) => {
  const { db, ctx, D, g, cuenta } = base(t);
  g({ fecha: '2026-08-31', monto: -600000, nombre: 'ANA ROJAS', obs: 'ABONO' });
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['01/09/2026', 'TRANSFERENCIA A ANA ROJAS', 600000, 0, '3']]) }), ctx);
  const fila = H.hoja(db, D({ periodo: '2026-08', cuenta_ref: cuenta }), ctx).filas.find((f) => f.monto === -600000);
  assert.ok(fila, 'se ve en agosto');
  const e = H.guardar(db, D({ id: fila.id, campos: { plan: 'SUELDO' } }), ctx);
  assert.ok(!e._validationError, e.message);
  const ago = H.hoja(db, D({ periodo: '2026-08', cuenta_ref: cuenta }), ctx).filas.find((f) => f.id === fila.id);
  assert.ok(ago, 'sigue en agosto');
  assert.equal(ago.plan, 'SUELDO');
});

test('15-12 · una factura con abono y fecha de pago pasada cuenta como vencida en Cobranza (igual que en el Informe)', (t) => {
  const { db, ctx, D, g } = base(t);
  const imp = C.importarVentas(db, D({ texto: VENTAS, nombre: 'RCV_VENTA_77000000-0_202609.csv', empresa: 'HomePymes' }), ctx);
  assert.ok(!imp._validationError, imp.message);
  g({ fecha: '2026-09-10', monto: 500000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO', fact: '9016' });
  const cob = H.cobranza(db, D({}), ctx);
  const f = cob.facturas.find((x) => x.folio === '9016');
  assert.deepEqual([f.estado, f.saldo, f.vencida], ['Parcial', 1000000, true], JSON.stringify(f));
  assert.equal(cob.totales.vencido, 1000000 + 300000, 'el saldo de la parcial + la impaga');
  const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()).slice(0, 7);
  const inf = ejecutar(db, 'finanzasInforme', D({ desde: mes, hasta: mes }), ctx);
  assert.equal(inf.cobranza.vencido, cob.totales.vencido, 'Informe del mes en curso y Cobranza dicen lo mismo');
  // 28-12-2026: un mes terminado se mira a su último día; el 30-09 esas facturas todavía no vencían.
  const sep = ejecutar(db, 'finanzasInforme', D({ desde: '2026-09', hasta: '2026-09' }), ctx).cobranza;
  assert.deepEqual([sep.corte, sep.vencido], ['2026-09-30', 0]);
});

test('15-12 · Presupuesto muestra lo real con las mismas cifras que el Informe del mes', (t) => {
  const { db, ctx, D, g } = base(t);
  g({ fecha: '2026-09-10', monto: 1500000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'ABONO' });
  g({ fecha: '2026-08-28', monto: -600000, nombre: 'ANA ROJAS', obs: 'ABONO', plan: 'SUELDO' });
  // Septiembre sin plan: la planilla lo reconoce como sueldo por el historial (mismo nombre y monto).
  g({ fecha: '2026-09-28', monto: -600000, nombre: 'ANA ROJAS', obs: 'ABONO' });
  g({ fecha: '2026-09-29', monto: 400000, nombre: 'PANADERIA SOL DE MAYO SPA', obs: 'IVA' });
  // Pagado el 30-09, contabilizado por el banco el 01-10: la planilla lo deja en septiembre.
  g({ fecha: '2026-09-30', monto: -250000, nombre: 'PEDRO SOTO', obs: 'ABONO', plan: 'SUELDO' });
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['01/10/2026', 'TRASPASO FONDOS OTRO BANCO', 250000, 0, '9']]) }), ctx);
  const inf = ejecutar(db, 'finanzasInforme', D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  const m = inf.meses.find((x) => x.periodo === '2026-09');
  const pp = ejecutar(db, 'finanzasPresupuesto', D({ anio: 2026 }), ctx);
  const real = (tipo) => pp.filas.filter((f) => f.tipo === tipo).reduce((a, f) => a + f.real[8], 0);
  assert.deepEqual([real('INGRESO'), real('EGRESO')], [m.honorarios, m.gastos], 'mismos totales de septiembre');
  const sue = pp.filas.find((f) => f.cuenta === 'Sueldos');
  assert.deepEqual([sue.real[8], sue.real[9]], [850000, 0], 'el sueldo del 30-09 va en septiembre, como en el Informe');
  assert.equal(real('INGRESO'), 1500000, 'los fondos del cliente no son ingreso');
  const otros = pp.filas.find((f) => f.cuenta === 'Otros Egresos');
  assert.equal(otros ? otros.real[8] : 0, 0, 'nada queda en Otros Egresos');
});
