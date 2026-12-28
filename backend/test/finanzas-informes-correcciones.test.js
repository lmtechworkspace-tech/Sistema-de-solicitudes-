'use strict';

/**
 * Informes de Finanzas, correcciones del 28-12-2026: la caja libre descuenta lo del mes que el banco registró después del
 * cierre, un cargo repartido cuenta cada parte por lo que es, y la cobranza de un mes terminado se mira a su último día.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const Inf = require('../logica/finanzasInformes');
const C = require('../logica/finanzasCobranza');
const B = require('../logica/finanzasBoveda');

function base(t, filas, per) {
  const p = preparar(t);
  F.importarCartola(p.db, p.D({ empresa: 'HomePymes', filas: cartola(filas, { periodo: per }) }), p.ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  return Object.assign(p, { cuenta });
}
const mesDe = (r, p) => r.meses.find((m) => m.periodo === p);
const fila = (db, D, ctx, p, monto) => H.hoja(db, D({ periodo: p }), ctx).filas.find((f) => f.monto === monto);

test('caja libre · un pago del 31 que el banco registra el 1 ya no cuenta como plata propia', (t) => {
  const { db, ctx, D } = base(t, [['03/08/2026', 'TRANSFER DE ANDES MONTAJE', 0, 900000, '1']], '01-08-2026 al 31-08-2026');
  const antes = mesDe(Inf.informe(db, D({ desde: '2026-08', hasta: '2026-08' }), ctx), '2026-08');
  assert.equal(antes.banco.por_registrar, 0);
  F.importarCartola(db, D({ filas: cartola([['01/09/2026', 'PAGO SUELDOS', 700000, 0, '2'], ['04/09/2026', 'OTRO PAGO', 50000, 0, '3']], { periodo: '01-09-2026 al 30-09-2026' }) }), ctx);
  const s = fila(db, D, ctx, '2026-09', -700000);
  const r0 = H.moverMes(db, D({ ids: [s.id], periodo: '2026-08' }), ctx);
  assert.ok(!r0._validationError, r0.message);
  const r = Inf.informe(db, D({ desde: '2026-08', hasta: '2026-09' }), ctx);
  const ago = mesDe(r, '2026-08'), sep = mesDe(r, '2026-09');
  assert.equal(ago.banco.por_registrar, -700000, 'solo lo de agosto que salió en septiembre');
  assert.equal(ago.caja_libre, ago.banco.saldo_final - 700000 - ago.custodia);
  assert.equal(sep.banco.por_registrar, 0, 'en septiembre el banco ya lo registró');
  assert.equal(sep.caja_libre, sep.banco.saldo_final - sep.custodia);
});

test('partes · un cargo repartido entre gasto y préstamo: solo la parte gasto baja el resultado, en el informe y en FLUJO', (t) => {
  const { db, ctx, D } = base(t, [['05/08/2026', 'TRANSFERENCIA A TERCERO', 600000, 0, '1']], '01-08-2026 al 31-08-2026');
  let f = fila(db, D, ctx, '2026-08', -600000);
  const g = H.guardar(db, D({ id: f.id, expected_version: f.version, campos: { nombre: 'REEMBOLSO', obs: 'ABONO', plan: 'Otros Egresos' } }), ctx);
  assert.ok(!g._validationError, g.message);
  f = fila(db, D, ctx, '2026-08', -600000);
  const c = F.clasificar(db, D({ items: [{ id: f.id, expected_version: f.version, recordar: false, partes: [
    { monto: 200000, tipo: 'EGRESO', cuenta: 'Otros Egresos' }, { monto: 100000, tipo: 'EGRESO', cuenta: 'IVA' }, { monto: 300000, tipo: 'PRESTAMO', empresa: 'RLD' }] }] }), ctx);
  assert.deepEqual([c.hechos, c.errores], [1, []]);
  const r = Inf.informe(db, D({ desde: '2026-08', hasta: '2026-08' }), ctx), m = mesDe(r, '2026-08');
  assert.equal(m.gastos, 300000);
  assert.deepEqual([m.gas_plan['Otros Egresos'], m.gas_plan.IVA], [200000, 100000]);
  assert.equal(m.traspasos, -300000);
  assert.equal(m.n_filas, 1, 'sigue siendo un solo movimiento');
  assert.equal(r.filas.reduce((s, x) => s + x.m, 0), -600000, 'las partes suman el cargo');
  const fl = H.flujo(db, D({ hasta: '2026-08', meses: 1 }), ctx);
  assert.equal(fl.egresos.reduce((s, x) => s + (x.valores['2026-08'] || 0), 0), 300000);
  assert.equal(fl.otros.prestamos_salen['2026-08'], 300000);
  assert.equal(H.hoja(db, D({ periodo: '2026-08' }), ctx).totales.GASTOS, -600000, 'la planilla no cambia');
});

test('cobranza · un mes terminado muestra las facturas y los pagos de ese día, no los de hoy', (t) => {
  const { db, ctx, D } = base(t, [['03/08/2026', 'TRANSFER DE ANDES MONTAJE', 0, 100000, '1'], ['10/09/2026', 'TRANSFER DE ANDES MONTAJE', 0, 238000, '2']], '01-08-2026 al 30-09-2026');
  const ins = (folio, fecha, neto, iva) => {
    const [aa, mm, dd] = fecha.split('-');
    const texto = 'Nro;Tipo Doc;Tipo Venta;Rut cliente;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse Recibo;Fecha Reclamo;Monto Exento;Monto Neto;Monto IVA;Monto total\n' +
      '1;33;Del Giro;76543210-3;ANDES MONTAJES INDUSTRIALES SPA;' + folio + ';' + dd + '/' + mm + '/' + aa + ';;;;0;' + neto + ';' + iva + ';' + (neto + iva);
    const r = C.importarVentas(db, D({ texto, nombre: 'RCV_VENTA_77000000-0_' + aa + mm + '.csv', empresa: 'HomePymes' }), ctx);
    assert.ok(!r._validationError, r.message);
  };
  ins('501', '2026-07-01', 200000, 38000);
  ins('502', '2026-09-05', 100000, 19000);
  const f = fila(db, D, ctx, '2026-09', 238000);
  const g = H.guardar(db, D({ id: f.id, expected_version: f.version, campos: { nombre: 'ANDES MONTAJES', obs: 'ABONO', fact: '501' } }), ctx);
  assert.ok(!g._validationError, g.message);
  const ago = Inf.informe(db, D({ desde: '2026-08', hasta: '2026-08' }), ctx).cobranza;
  assert.deepEqual([ago.corte, ago.por_cobrar, ago.vencido], ['2026-08-31', 238000, 238000], 'al 31-08 la 501 estaba vencida y la 502 no existía');
  const sep = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx).cobranza;
  assert.deepEqual([sep.por_cobrar, sep.vencido], [119000, 0]);
  assert.equal(H.facturas_(db, null).filter((x) => x.saldo > 0).length, 1, 'sin corte, la cobranza sigue a hoy');
});
