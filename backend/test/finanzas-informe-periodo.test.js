'use strict';

/**
 * Comparar períodos (28-12-2026): meses con gastos faltantes, del resultado a la caja, honorarios sin factura y de qué
 * cuentas habla el informe. Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const Inf = require('../logica/finanzasInformes');
const E = require('../logica/finanzasEntreEmpresas');
const B = require('../logica/finanzasBoveda');

const com = (r, id) => r.comentarios.find((c) => c.id === id);

function base(t, porMes) {
  const p = preparar(t), { db, ctx, D } = p;
  let saldo = 1000000;
  porMes.forEach(([per, movs]) => {
    const [a, m] = per.split('-');
    const filas = movs.map((x, i) => [x[0] + '/' + m + '/' + a, x[1], x[2] < 0 ? -x[2] : 0, x[2] > 0 ? x[2] : 0, String(i + 1)]);
    const r = F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola(filas, { periodo: '01-' + m + '-' + a + ' al 28-' + m + '-' + a, anterior: saldo }) }), ctx);
    assert.ok(!r._validationError, r.message);
    saldo += movs.reduce((s, x) => s + x[2], 0);
    H.hoja(db, D({ periodo: per }), ctx).filas.forEach((f) => {
      const x = movs.find((y) => y[2] === f.monto);
      const g = H.guardar(db, D({ id: f.id, expected_version: f.version, campos: x[3] }), ctx);
      assert.ok(!g._validationError, g.message);
      if (x[4]) {
        const v = H.hoja(db, D({ periodo: per }), ctx).filas.find((y) => y.id === f.id).version;
        const c = F.clasificar(db, D({ items: [Object.assign({ id: f.id, expected_version: v, recordar: false }, x[4])] }), ctx);
        assert.deepEqual(c.errores, []);
      }
    });
  });
  return p;
}
const hon = (m) => ['05', 'TRANSFER DE ANDES MONTAJE', m, { nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' }];
const arr = (m) => ['06', 'PAGO ARRIENDO', -m, { nombre: 'ARRIENDO', obs: 'ABONO', plan: 'Arriendo Mensual' }];

test('período · un gasto habitual que falta en algunos meses: se avisa, queda provisorio y esos meses no compiten', (t) => {
  const { db, ctx, D } = base(t, [
    ['2026-03', [hon(1000000)]], ['2026-04', [hon(1000001), arr(700000)]], ['2026-05', [hon(1000002), arr(700000)]],
    ['2026-06', [hon(1000003), arr(700000)]], ['2026-07', [hon(1000004), arr(800000)]]]);
  const r = Inf.informe(db, D({ desde: '2026-03', hasta: '2026-07' }), ctx);
  assert.deepEqual(r.gastos_faltan, [{ plan: 'Arriendo Mensual', meses: ['2026-03'], habitual: 725000 }]);
  assert.equal(com(r, 'gastos_faltan').nivel, 'critico');
  assert.match(com(r, 'gastos_faltan').texto, /marzo 2026.*\$725\.000/);
  assert.equal(r.calidad.estado, 'PROVISORIO');
  assert.ok(r.calidad.razones.some((x) => /Arriendo Mensual.*marzo 2026/.test(x)));
  assert.match(com(r, 'mejor_peor').titulo, /Mejor mes: junio 2026/, 'marzo no gana por no tener arriendo');
  assert.deepEqual(r.cuentas.map((c) => c.empresa), ['HomePymes']);
});

test('período · si el gasto no falta (o es ocasional), no se avisa', () => {
  const m = (p, g) => ({ periodo: p, n_filas: 1, honorarios: 1, gastos: 1, gas_plan: g });
  assert.deepEqual(Inf.gastosFaltantes_([m('2026-01', { Sueldos: 1 }), m('2026-02', { Sueldos: 1 }), m('2026-03', { Sueldos: 1 }), m('2026-04', { Sueldos: 1 })]), []);
  assert.deepEqual(Inf.gastosFaltantes_([m('2026-01', { Sueldos: 1, Finiquitos: 5 }), m('2026-02', { Sueldos: 1, 'Arriendo Mensual': 9 }), m('2026-03', { Sueldos: 1 }), m('2026-04', { Sueldos: 1 })]), [], 'arriendo en 1 de 4 meses no es costumbre');
  assert.deepEqual(Inf.gastosFaltantes_([m('2026-01', {}), m('2026-02', { Sueldos: 1 }), m('2026-03', { Sueldos: 1 })]), [], 'con menos de 4 meses no se opina');
});

test('período · del resultado a la caja: grupo y cuentas propias explican la diferencia, y el grupo es el de «Entre empresas»', (t) => {
  const { db, ctx, D } = base(t, [
    ['2026-05', [hon(1000000)]],
    ['2026-06', [hon(1000001), arr(300000),
      ['07', 'TRANSFERENCIA A RLD', -400000, { nombre: 'RLD', obs: 'ABONO' }, { tipo: 'PRESTAMO', empresa: 'RLD' }]]],
    ['2026-07', [hon(1000002), arr(300000),
      ['08', 'TRASPASO A OTRA CUENTA', -250000, { nombre: 'HOMEPYMES', obs: 'ABONO' }, { tipo: 'TRASPASO', empresa: 'HomePymes' }]]]]);
  const r = Inf.informe(db, D({ desde: '2026-06', hasta: '2026-07' }), ctx), p = r.puente;
  assert.deepEqual([p.resultado, p.empresas, p.propias, p.no_clientes, p.otros], [1400003, -400000, -250000, 0, 0]);
  assert.equal(p.inicio + p.resultado + p.empresas + p.propias + p.no_clientes + p.otros, p.final);
  assert.deepEqual(p.detalle_empresas, [{ nombre: 'RLD', monto: -400000 }]);
  assert.equal(p.empresas, E.calcular_(db, '2026-07-31').totales.neto);
  assert.equal(Inf.informe(db, D({ desde: '2026-07', hasta: '2026-07' }), ctx).puente, null, 'un solo mes: sin cambios');
});

test('planilla · sacar del grupo una fila que vino del Excel: sale de verdad, y un gasto pagado con plata del grupo cuenta como gasto', (t) => {
  const { db, ctx, D } = base(t, [['2026-06', [hon(3000000),
    ['09', 'TRASPASO FONDOS OTRO BANCO', -1087804, { nombre: 'PRT AUDITORES', obs: 'ABONO', plan: 'ISO' }],
    ['14', 'TRANSFER DE RLD SPA', 1078778, { nombre: 'RLD', obs: 'ABONO', plan: 'ISO' }, { tipo: 'PRESTAMO', empresa: 'RLD' }],
    ['15', 'OTRO PAGO', -50000, { nombre: 'PRT AUDITORES', obs: 'ABONO', plan: 'ISO' }]]]]);
  const des = F.interno.des_, cif = F.interno.cif_;
  const fl = (m) => H.hoja(db, D({ periodo: '2026-06' }), ctx).filas.find((f) => f.monto === m);
  // Como queda una fila importada: su grupo es la fórmula UNITARIO del Excel, sin letra propia.
  [-1087804, 1078778, -50000].forEach((m, i) => {
    const id = fl(m).id, x = des(B.dbFin().prepare('SELECT datos FROM FIN_MOVIMIENTOS WHERE id = ?').get(id).datos);
    delete x.planilla.registro; x.planilla.grupo_letra = ''; x.planilla.fila = 10 + i; x.planilla.grupo = { cierre: 12, miembros: [10, 11, 12], incompleto: false, remanente: -59026, obs: 'ABONO' };
    B.dbFin().prepare('UPDATE FIN_MOVIMIENTOS SET datos = ? WHERE id = ?').run(cif(x), id);
  });
  assert.ok(fl(-1087804).grupo && fl(1078778).grupo);
  const quita = (m, extra) => { const f = fl(m); const r = H.guardar(db, D({ id: f.id, expected_version: f.version, campos: Object.assign({ grupo: '' }, extra) }), ctx); assert.ok(!r._validationError, r.message); };
  // Editar otra cosa no la saca del grupo.
  const f0 = fl(1078778); H.guardar(db, D({ id: f0.id, expected_version: f0.version, campos: { nota: 'x' } }), ctx);
  assert.ok(fl(1078778).grupo);
  quita(1078778); quita(-1087804, { plan: 'ISO 9001' });
  assert.deepEqual([fl(1078778).grupo, fl(1078778).tipo_mov, fl(1078778).empresa_mov], ['', 'PRESTAMO', 'RLD']);
  assert.deepEqual([fl(-1087804).grupo, fl(-1087804).que.k], ['', 'gas']);
  const h = H.hoja(db, D({ periodo: '2026-06' }), ctx), g = h.grupos[0];
  assert.deepEqual([h.grupos.length, g.filas, g.suma, g.otro_mes], [1, 1, -50000, false], 'el resto del grupo sigue');
  const m = Inf.informe(db, D({ desde: '2026-06', hasta: '2026-06' }), ctx).meses.find((x) => x.periodo === '2026-06');
  assert.deepEqual([m.gastos, m.traspasos], [1087804, 1078778]);
  assert.equal(h.totales.TOTAL, 3000000 - 1087804 + 1078778 - 50000);
});
