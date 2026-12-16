'use strict';

/**
 * Finanzas · B7: «Otros Egresos» se ordena solo. Sin plan que lo diga manda el nombre anotado (por palabra completa) y,
 * si aun así no se sabe, cómo se anotó antes ese nombre por el mismo monto (±5 %). Un plan escrito se respeta.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const Lb = require('../logica/finanzasLibro');
const B = require('../logica/finanzasBoveda');
const Inf = require('../logica/finanzasInformes');

test('B7 · la cuenta de gasto por el nombre anotado, por palabra completa', (t) => {
  preparar(t);
  const c = (plan, nombre) => Lb.cuentaGasto_({ plan, nombre });
  assert.equal(c('', 'IMPOSICIONES'), 'Imposiciones');
  assert.equal(c('', 'AYS -FINIQUITO'), 'Finiquitos');
  assert.equal(c('', 'IVA VB'), 'IVA');
  assert.equal(c('', 'FELIPE CONVEIO'), 'Convenios');
  assert.equal(c('', 'PRT AUDITORES'), 'Asesorías y Certificación');
  assert.equal(c('ISO 9001', 'PRT'), 'Asesorías y Certificación');
  assert.equal(c('', 'CURSO RENTA'), 'Capacitación');
  assert.equal(c('CONVENIO', 'HP'), 'Convenios');
  assert.equal(c('', 'OLIVARES'), 'Otros Egresos', '«OLIVARES» no es IVA');
  assert.equal(c('CAJA CHICA', 'IMPOSICIONES'), 'Caja Chica', 'el plan manda sobre el nombre');
});

test('B7 · sin plan, el mismo nombre por el mismo monto que un sueldo anotado antes es sueldo; un plan escrito se respeta', (t) => {
  const { db, ctx, D } = preparar(t);
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/08/2026', 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  const g = (campos) => { const r = H.guardar(db, D({ cuenta_ref: cuenta, campos }), ctx); assert.ok(!r._validationError, r.message); };
  g({ fecha: '2026-08-30', monto: -634906, nombre: 'ANA ROJAS', obs: 'ABONO', plan: 'SUELDO' });
  g({ fecha: '2026-08-12', monto: -40000, nombre: 'ANA ROJAS', obs: 'ABONO', plan: 'CAJA CHICA' });
  g({ fecha: '2026-09-30', monto: -613744, nombre: 'ANA ROJAS', obs: 'ABONO' });          // −3,3 %: sueldo
  g({ fecha: '2026-09-15', monto: -41000, nombre: 'ANA ROJAS', obs: 'ABONO' });           // caja chica
  g({ fecha: '2026-09-20', monto: -6000000, nombre: 'ANA ROJAS', obs: 'ABONO' });         // no se parece a nada
  g({ fecha: '2026-09-21', monto: -634906, nombre: 'ANA ROJAS', obs: 'ABONO', plan: 'CUOTA' }); // plan escrito: se respeta
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  const sep = r.meses.find((m) => m.periodo === '2026-09');
  assert.equal(sep.gas_plan['Sueldos'], 613744);
  assert.equal(sep.gas_plan['Caja Chica'], 41000);
  assert.equal(sep.gas_plan['Otros Egresos'], 6634906);
  const fl = H.flujo(db, D({ hasta: '2026-09', meses: 2 }), ctx);
  assert.ok(!fl._validationError, fl.message);
  assert.match(JSON.stringify(fl), /Sueldos/);
});

test('revisión 15-12 · cobranza no confiable si menos del 80 % de lo facturado está unido a su pago', () => {
  assert.deepEqual(H.confianzaCobranza_([{ total: 100, pagado: 10 }, { total: 100, pagado: 0 }]), { confiable: false, pct_pagado: 5 });
  assert.deepEqual(H.confianzaCobranza_([{ total: 100, pagado: 100 }, { total: 100, pagado: 22 }]), { confiable: false, pct_pagado: 61 });
  assert.deepEqual(H.confianzaCobranza_([{ total: 100, pagado: 100 }, { total: 100, pagado: 60 }]), { confiable: true, pct_pagado: 80 });
  assert.deepEqual(H.confianzaCobranza_([{ total: 100, pagado: 0, estado: 'Incobrable' }]), { confiable: true, pct_pagado: 0 });
});

test('revisión 15-12 · un ingreso de un nombre sin ficha (ARRIENDO) no entra al ranking de clientes, pero sí a los honorarios', (t) => {
  const { db, ctx, D } = preparar(t);
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/08/2026', 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  const g = (campos) => { const r = H.guardar(db, D({ cuenta_ref: cuenta, campos }), ctx); assert.ok(!r._validationError, r.message); };
  g({ fecha: '2026-09-05', monto: 300000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-09-06', monto: 200000, nombre: 'ARRIENDO', obs: 'ABONO', plan: 'Otros Ingresos' });
  const m = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx).meses.find((x) => x.periodo === '2026-09');
  assert.equal(m.honorarios, 500000);
  assert.ok(!Object.keys(m.hon_cliente).some((k) => /ARRIENDO/.test(k)));
  assert.equal(m.ing_otros.ARRIENDO, 200000);
});
