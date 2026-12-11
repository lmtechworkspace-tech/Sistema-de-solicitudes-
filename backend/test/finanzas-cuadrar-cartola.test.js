'use strict';

/**
 * Cuadrar un mes con sus cartolas (dic-2026): un mes cargado primero desde el Excel BANCOS quedó con saldos que no son
 * los del banco; al llegar la cartola, sus movimientos se tomaron como «ya estaban» y el saldo malo se quedó. Además
 * quedaron filas que el banco no tiene (una pasada en realidad al día siguiente, en el mes que sigue). Cuadrar:
 * corrige los saldos, lleva lo anotado al movimiento real y deja «sin cartola» lo demás, sin borrar nada anotado.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const B = require('../logica/finanzasBoveda');

const I = F.interno;
const SEP1 = [['02/09/2026', 'TRANSFER DE ANDES MONTAJE', 0, 500000, '11'], ['10/09/2026', 'PAGO PREVIRED', 200000, 0, '12']];
const SEP2 = [['20/09/2026', 'TRANSFER DE OSSES', 0, 80000, '13'], ['20/09/2026', 'PAGO CUENTAS VIA INTERNET', 10000, 0, '801'], ['30/09/2026', 'PAGO CUENTAS VIA INTERNET', 20000, 0, '801']];
const OCT = [['01/10/2026', 'TRASPASO FONDOS OTRO BANCO', 150000, 0, '77']];

function fila_(cuenta, fecha, datos) {
  const id = crypto.randomUUID();
  B.dbFin().prepare('INSERT INTO FIN_MOVIMIENTOS (id, cuenta_ref, fecha, periodo, orden, huella, estado, datos, importacion_id, actualizado_en, actualizado_por) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, cuenta, fecha, fecha.slice(0, 7), 9999, I.hmac_('prueba|' + id), 'CONFIRMADO', I.cif_(datos), 'excel', new Date().toISOString(), 'prueba');
  return id;
}
const datosDe_ = (id) => I.des_(B.dbFin().prepare('SELECT datos FROM FIN_MOVIMIENTOS WHERE id = ?').get(id).datos);

function escenario(t) {
  const p = preparar(t);
  const c1 = cartola(SEP1, { periodo: '31-08-2026 al 16-09-2026', anterior: 1000000 });
  const c2 = cartola(SEP2, { periodo: '16-09-2026 al 30-09-2026', anterior: 1300000 });
  const c3 = cartola(OCT, { periodo: '30-09-2026 al 19-10-2026', anterior: 1350000 });
  F.importarCartola(p.db, p.D({ empresa: 'HomePymes', filas: c1 }), p.ctx);
  F.importarCartola(p.db, p.D({ filas: c2 }), p.ctx);
  F.importarCartola(p.db, p.D({ filas: c3 }), p.ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  // Saldos «del Excel» en lo que ya estaba (como quedó septiembre en producción).
  // …y en otro orden que el del banco (el 30-09 trae dos movimientos: el del Excel los puso al revés).
  B.dbFin().prepare("SELECT id, datos, orden FROM FIN_MOVIMIENTOS WHERE periodo = '2026-09' ORDER BY orden").all().forEach((r, i, l) => {
    const d = I.des_(r.datos); d.saldo = -5000 * (i + 1); d.planilla = { alias: 'X' + i, obs: 'GASTOS' };
    B.dbFin().prepare('UPDATE FIN_MOVIMIENTOS SET datos = ?, orden = ? WHERE id = ?').run(I.cif_(d), l[l.length - 1 - i].orden + 1000, r.id);
  });
  // Lo que el banco no tiene: una anotada el 30-09 que el banco pasó el 01-10 (mismo documento) y otra que no existe.
  const corrida = fila_(cuenta, '2026-09-30', { glosa: 'TRASPASO FONDOS OTRO BANCO', doc: '77', cargo: 150000, abono: 0, saldo: -999, planilla: { alias: 'ARRIENDO', obs: 'GASTOS' }, clasif: null });
  const fantasma = fila_(cuenta, '2026-09-22', { glosa: 'PAGO CUENTAS VIA INTERNET', doc: '801', cargo: 100000, abono: 0, saldo: -888, planilla: { alias: 'LUZ', obs: 'GASTOS' }, clasif: null });
  return Object.assign(p, { c1, c2, c3, cuenta, corrida, fantasma });
}

test('cuadrar con cartolas · sin «aplicar» solo informa y no cambia nada', (t) => {
  const e = escenario(t);
  const antes = H.hoja(e.db, e.D({ periodo: '2026-09', cuenta_ref: e.cuenta }), e.ctx).cartola;
  assert.equal(antes.cuadra, false, 'el escenario parte descuadrado');
  const r = F.cuadrarConCartolas(e.db, e.D({ cartolas: [e.c2, e.c1] }), e.ctx);
  assert.ok(!r._validationError, r.message);
  assert.equal(r.aplicado, false);
  assert.deepEqual([r.en_cartola, r.en_sigso, r.saldos_a_corregir, r.faltan.length], [5, 5, 5, 0]);
  assert.deepEqual(r.se_mueven.map((x) => [x.fecha, x.al, x.monto]), [['2026-09-30', '2026-10-01', -150000]]);
  assert.deepEqual(r.quedan_sin_cartola.map((x) => [x.fecha, x.monto, x.anotada]), [['2026-09-22', -100000, true]]);
  assert.equal(datosDe_(e.fantasma).saldo, -888, 'nada cambió');
});

test('cuadrar con cartolas · corrige saldos, lleva lo anotado al día del banco y deja lo demás «sin cartola»', (t) => {
  const e = escenario(t);
  const r = F.cuadrarConCartolas(e.db, e.D({ cartolas: [e.c1, e.c2], aplicar: true }), e.ctx);
  assert.ok(!r._validationError, r.message);
  assert.equal(r.aplicado, true);
  assert.equal(r.saldos_corregidos, 5);
  assert.ok(r.ordenados > 0, 'quedaron en el orden del banco');
  const sep = H.hoja(e.db, e.D({ periodo: '2026-09', cuenta_ref: e.cuenta }), e.ctx);
  assert.equal(sep.cartola.cuadra, true, 'septiembre cuadra');
  assert.equal(sep.cartola.n_cortes, 0);
  assert.deepEqual([sep.cartola.saldo_inicial, sep.cartola.saldo_final], [1000000, 1350000]);
  // Las 4 del banco + la que espera al banco + la anotada el 30-09 que el banco pasó el 01-10 (se ve en su mes anotado).
  assert.equal(sep.filas.length, 7, 'nada anotado se borró');
  const f = datosDe_(e.fantasma);
  assert.equal(f.sin_cartola, true);
  assert.equal(f.planilla.alias, 'LUZ', 'lo anotado sigue');
  assert.equal(f.fuera_de_cartola.saldo, -888, 'queda el saldo anterior por si hay que revisarlo');
  // La del 30-09 pasó a ser el movimiento del 01-10, con lo anotado; octubre no la tiene dos veces.
  const fila = B.dbFin().prepare('SELECT fecha, periodo FROM FIN_MOVIMIENTOS WHERE id = ?').get(e.corrida);
  assert.deepEqual([fila.fecha, fila.periodo], ['2026-10-01', '2026-10']);
  const oct = B.dbFin().prepare("SELECT COUNT(*) AS n FROM FIN_MOVIMIENTOS WHERE periodo = '2026-10'").get().n;
  assert.equal(oct, 1);
  assert.equal(datosDe_(e.corrida).planilla.alias, 'ARRIENDO');
  const o = H.hoja(e.db, e.D({ periodo: '2026-10', cuenta_ref: e.cuenta }), e.ctx);
  assert.equal(o.cartola.cuadra, true, 'octubre sigue cuadrando');
  // Hacerlo otra vez no cambia nada.
  const r2 = F.cuadrarConCartolas(e.db, e.D({ cartolas: [e.c1, e.c2], aplicar: true }), e.ctx);
  assert.deepEqual([r2.saldos_corregidos, r2.ordenados, r2.se_mueven.length, r2.quedan_sin_cartola.length], [0, 0, 0, 0]);
});

test('cuadrar con cartolas · cartolas no seguidas o de un mes cerrado no se aplican', (t) => {
  const e = escenario(t);
  const r = F.cuadrarConCartolas(e.db, e.D({ cartolas: [e.c1, e.c3] }), e.ctx);
  assert.ok(r._validationError);
  assert.match(r.message, /no son seguidas/);
});

test('importar una cartola repetida corrige el saldo de lo que ya estaba', (t) => {
  const e = escenario(t);
  const r = F.importarCartola(e.db, e.D({ filas: e.c1 }), e.ctx);
  assert.ok(!r._validationError, r.message);
  assert.equal(r.nuevas, 0);
  assert.equal(r.saldos_corregidos, 2);
  const saldos = B.dbFin().prepare("SELECT datos FROM FIN_MOVIMIENTOS WHERE fecha <= '2026-09-16'").all().map((x) => I.des_(x.datos).saldo).sort();
  assert.deepEqual(saldos, [1300000, 1500000]);
});
