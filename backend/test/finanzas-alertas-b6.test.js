'use strict';

/**
 * Finanzas · B6: alertas del negocio en los avisos de la semana (campana y «El mes › Para revisar»): clientes que dejaron
 * de pagar, fondos en negativo, empresas del grupo con deuda vieja, caja corta y gastos muy por sobre lo habitual.
 * Sin montos ni nombres (la campana está fuera de la bóveda).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const B = require('../logica/finanzasBoveda');
const Avisos = require('../logica/finanzasAvisosSemana');

test('B6 · alertas del mes pasado: no pagaron, fondo negativo y gasto fuera de lo habitual; sin montos ni nombres', (t) => {
  const { db, ctx, D } = preparar(t);
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/08/2026', 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  const g = (campos) => { const r = H.guardar(db, D({ cuenta_ref: cuenta, campos }), ctx); assert.ok(!r._validationError, r.message); };
  ['2026-08', '2026-09', '2026-10'].forEach((p) => {
    g({ fecha: p + '-05', monto: 1000000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
    g({ fecha: p + '-06', monto: 300000, nombre: 'PANADERIA SOL', obs: 'ABONO', plan: 'Servicio Mensual' });
    g({ fecha: p + '-10', monto: -400000, nombre: 'ARRIENDO', obs: 'ABONO', plan: 'Arriendo Mensual' });
  });
  g({ fecha: '2026-11-05', monto: 1000000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-11-10', monto: -400000, nombre: 'ARRIENDO', obs: 'ABONO', plan: 'Arriendo Mensual' });
  g({ fecha: '2026-11-12', monto: -900000, nombre: 'ASESOR', obs: 'ABONO', plan: 'Otros Egresos' });
  g({ fecha: '2026-11-15', monto: -200000, nombre: 'ELECTRICA PACIFICO', obs: 'IVA' });
  const l = Avisos.avisos_(db, '2026-12-09');
  const a = (id) => l.find((x) => x.id === id);
  assert.equal(a('no_pagaron').n, 1, 'la panadería pagaba todos los meses y en noviembre no');
  assert.match(a('no_pagaron').texto, /noviembre 2026/);
  assert.equal(a('fondo_negativo').n, 1, 'se pagó IVA por un cliente que no mandó plata');
  assert.equal(a('gasto_raro').n, 1, 'un plan nuevo de $900.000');
  assert.ok(!a('grupo_60'));
  l.filter((x) => ['no_pagaron', 'fondo_negativo', 'gasto_raro', 'caja', 'grupo_60'].indexOf(x.id) !== -1).forEach((x) => {
    assert.ok(!/\$|\d{3}\.\d{3}|PANADERIA|ELECTRICA|ASESOR/i.test(x.texto), 'sin montos ni nombres: ' + x.texto);
  });
});

test('B6 · gasto fuera de lo habitual: 1,5 veces el promedio y al menos $500.000 más, o uno nuevo grande', () => {
  const m = (p, gp) => ({ periodo: p, n_filas: 1, gastos: 1, gas_plan: gp });
  const meses = [m('2026-08', { Sueldos: 1000000, Arriendo: 400000 }), m('2026-09', { Sueldos: 1000000, Arriendo: 400000 }), m('2026-10', { Sueldos: 1000000, Arriendo: 400000 }),
    m('2026-11', { Sueldos: 1600000, Arriendo: 700000, Multas: 600000, Caja: 100000 })];
  assert.deepEqual(Avisos.gastosFuera_(meses, '2026-11').sort(), ['Multas', 'Sueldos'], 'Arriendo subió 75 % pero solo $300.000; Caja es nuevo pero chico');
  assert.deepEqual(Avisos.gastosFuera_(meses.slice(2), '2026-11'), [], 'sin al menos 2 meses anteriores no se compara');
});
