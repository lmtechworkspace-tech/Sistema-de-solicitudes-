'use strict';

/**
 * Finanzas · B2: cuenta corriente entre empresas del grupo, desde la clasificación de cada movimiento (préstamos y lo
 * pagado por cuenta de una empresa del grupo vista como cliente), con desde cuándo viene el saldo.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const E = require('../logica/finanzasEntreEmpresas');
const B = require('../logica/finanzasBoveda');
const { agregarFila_ } = require('../db/sqliteRepo');

test('entre empresas · saldo por empresa, de qué es y desde cuándo; lo de la propia empresa no cuenta', (t) => {
  const { db, ctx, D } = preparar(t);
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/08/2026', 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-9', razon_social: 'RLD SPA', rut: '', codigo_cliente: 'GRUPO', activo: true });
  const g = (campos) => { const r = H.guardar(db, D({ cuenta_ref: cuenta, campos }), ctx); assert.ok(!r._validationError, r.message); };
  g({ fecha: '2026-09-02', monto: -500000, nombre: 'A RLD', obs: 'ABONO', plan: 'Otros Egresos' });
  g({ fecha: '2026-09-05', monto: -200000, nombre: 'IVA RLD', obs: 'IVA' });
  g({ fecha: '2026-09-20', monto: 300000, nombre: 'DE RLD', obs: 'ABONO' });
  g({ fecha: '2026-09-10', monto: -100000, nombre: 'A HC', obs: 'ABONO' });
  g({ fecha: '2026-09-11', monto: -50000, nombre: 'A HP PROPIA', obs: 'ABONO' });
  const filas = H.hoja(db, D({ periodo: '2026-09', cuenta_ref: cuenta }), ctx).filas;
  const it = (n, extra) => { const f = filas.find((x) => x.nombre === n); return Object.assign({ id: f.id, expected_version: f.version, recordar: false }, extra); };
  const c = F.clasificar(db, D({ items: [
    it('A RLD', { tipo: 'PRESTAMO', empresa: 'RLD' }),
    it('IVA RLD', { tipo: 'FONDO_PAGADO', subtipo: 'PAGO_OBLIGACION', cuenta: 'IVA', cliente_id: 'CL-9' }),
    it('DE RLD', { tipo: 'PRESTAMO', empresa: 'RLD' }),
    it('A HC', { tipo: 'PRESTAMO', empresa: 'Homeconsulting' }),
    it('A HP PROPIA', { tipo: 'PRESTAMO', empresa: 'HomePymes' })
  ] }), ctx);
  assert.ok(!c._validationError, c.message);
  const r = E.entreEmpresas(db, D({}), ctx);
  assert.ok(!r._validationError, r.message);
  assert.deepEqual(r.empresas.map((x) => x.empresa), ['RLD', 'Homeconsulting'], 'ordenado por lo que deben; la propia empresa no aparece');
  const rld = r.empresas[0];
  assert.equal(rld.de, 'HomePymes');
  assert.equal(rld.saldo, -400000);
  assert.equal(rld.quien_debe, 'RLD');
  assert.deepEqual(rld.conceptos.map((x) => [x.concepto, x.saldo]).sort(), [['IVA', -200000], ['Préstamo', -200000]]);
  assert.equal(rld.desde, '2026-09-02', 'lo devuelto paga primero lo más antiguo: queda abierto parte del 02-09');
  assert.equal(rld.ultimo_pago, '2026-09-20');
  assert.equal(rld.sin_verificar, 3);
  assert.deepEqual(r.totales, { le_deben: 500000, debe: 0, neto: -500000, empresas: 2, sin_verificar: 4 });
});

test('entre empresas · compensación en orden (cuenta corriente)', () => {
  assert.deepEqual(E.abiertos_([{ fecha: 'a', monto: -100 }, { fecha: 'b', monto: -50 }, { fecha: 'c', monto: 120 }]), [{ fecha: 'b', resto: -30 }]);
  assert.deepEqual(E.abiertos_([{ fecha: 'a', monto: -100 }, { fecha: 'b', monto: 150 }]), [{ fecha: 'b', resto: 50 }]);
  assert.deepEqual(E.abiertos_([{ fecha: 'a', monto: -100 }, { fecha: 'b', monto: 100 }]), []);
});
