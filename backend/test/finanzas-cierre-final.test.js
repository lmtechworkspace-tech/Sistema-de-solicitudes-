'use strict';

/**
 * Cierre de los meses (28-12-2026): el resultado que queda firme es el del informe, los saldos iniciales se pueden aprobar
 * (y cuentan en el saldo del cliente) y un gasto habitual que falta se puede dejar con constancia. Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const Inf = require('../logica/finanzasInformes');
const Fo = require('../logica/finanzasFondos');
const Ci = require('../logica/finanzasCierre');
const A = require('../logica/finanzasAreas');

const ULT = { '03': '31', '04': '30', '05': '31', '06': '30', '07': '31' };
function base(t, porMes, opciones) {
  const p = preparar(t, opciones), { db, ctx, D } = p;
  let saldo = 1000000;
  porMes.forEach(([per, movs]) => {
    const [a, m] = per.split('-');
    const filas = movs.map((x, i) => [x[0] + '/' + m + '/' + a, x[1], x[2] < 0 ? -x[2] : 0, x[2] > 0 ? x[2] : 0, String(i + 1)]);
    const r = F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola(filas, { periodo: '01-' + m + '-' + a + ' al ' + ULT[m] + '-' + m + '-' + a, anterior: saldo }) }), ctx);
    assert.ok(!r._validationError, r.message);
    saldo += movs.reduce((s, x) => s + x[2], 0);
    movs.forEach((x) => {
      const f = H.hoja(db, D({ periodo: per }), ctx).filas.find((y) => y.monto === x[2]);
      const g = H.guardar(db, D({ id: f.id, expected_version: f.version, campos: x[3] }), ctx);
      assert.ok(!g._validationError, g.message);
      if (!x[4]) return;
      const v = H.hoja(db, D({ periodo: per }), ctx).filas.find((y) => y.id === f.id).version;
      assert.deepEqual(F.clasificar(db, D({ items: [Object.assign({ id: f.id, expected_version: v, recordar: false }, x[4])] }), ctx).errores, []);
    });
  });
  return p;
}
const hon = (m) => ['05', 'TRANSFER DE ANDES MONTAJE', m, { nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' }, { tipo: 'INGRESO', cuenta: 'Servicio Mensual', cliente_id: 'CL-1' }];
const arr = (m) => ['06', 'PAGO ARRIENDO', -m, { nombre: 'ARRIENDO', obs: 'ABONO', plan: 'Arriendo Mensual' }, { tipo: 'EGRESO', cuenta: 'Arriendo Mensual' }];
const fondo = (m, g) => ['10', m > 0 ? 'TRANSFER DE CONSTRUCTORA NORTE' : 'PAGO PREVIRED', m, { nombre: 'CONSTRUCTORA NORTE', obs: 'IMPOSICIONES', plan: 'IMPOSICIONES', grupo: g || '' },
  { tipo: m > 0 ? 'FONDO_RECIBIDO' : 'FONDO_PAGADO', cuenta: 'Imposiciones', cliente_id: 'CL-2' }];
const TITULOS = ['cliente', 'empresa', 'fecha de corte', 'monto', 'moneda', 'fuente'];

test('cierre · el resultado que queda firme es el del informe, con lo que sobró de los grupos', (t) => {
  const { db, ctx, D } = base(t, [['2026-06', [hon(1000000), arr(300000), fondo(500000, 'A'), fondo(-450000, 'A')]]]);
  const cuenta = H.hoja(db, D({ periodo: '2026-06' }), ctx);
  const g = H.decidirGrupo(db, D({ cuenta_ref: F.interno.cuentasMapa_().keys().next().value, periodo: '2026-06', letra: cuenta.grupos[0].letra, decision: 'ABONO' }), ctx);
  assert.ok(!g._validationError, g.message);
  const m = Inf.informe(db, D({ desde: '2026-06', hasta: '2026-06' }), ctx).meses.find((x) => x.periodo === '2026-06');
  assert.deepEqual([m.honorarios, m.gastos, m.resultado], [1050000, 300000, 750000]);
  // Para cerrar hace falta el saldo inicial del cliente con fondos.
  const no = Ci.cerrar(db, D({ periodo: '2026-06' }), ctx);
  assert.match(no.message, /saldos iniciales/);
  const filas = [TITULOS, ['CL-2', 'HomePymes', '2026-05-31', '0', 'CLP', 'Planilla de prueba']];
  const rev = Fo.revisarAperturas(db, D({ filas }), ctx);
  const pro = Fo.proponerAperturas(db, D({ filas, token: rev.token, idempotency_key: 'k1' }), ctx);
  assert.equal(Fo.aprobarAperturas(db, D({ ids: pro.ids }), ctx).aprobadas, 1);
  const c = Ci.cerrar(db, D({ periodo: '2026-06' }), ctx);
  assert.equal(c.estado, 'CERRADO', c.message);
  assert.deepEqual([c.foto.ingresos, c.foto.egresos, c.foto.resultado], [1050000, 300000, 750000]);
  const v = Ci.versionCierre(db, D({ periodo: '2026-06', version: 1 }), ctx);
  assert.equal(v.informe.mes.resultado, 750000, 'la versión guardada trae el informe');
  assert.ok(v.informe.filas.length >= 4);
});

test('saldos iniciales · se aprueban en lote, cuentan en el saldo del cliente y no se aprueban dos veces', (t) => {
  const { db, ctx, ctx2, D, D2 } = base(t, [['2026-06', [hon(1000000), fondo(-13504)]]], { soloLectura: true });
  const informe = () => Inf.informe(db, D({ desde: '2026-06', hasta: '2026-06' }), ctx);
  assert.equal(informe().clientes.deben[0].saldo, -13504);
  const filas = [TITULOS, ['CL-2', 'HomePymes', '2026-05-31', '13504', 'CLP', 'Planilla de prueba'], ['CL-1', 'HomePymes', '2026-05-31', '0', 'CLP', 'Planilla de prueba']];
  const rev = Fo.revisarAperturas(db, D({ filas }), ctx);
  assert.deepEqual([rev.aceptadas, rev.por_aprobar], [2, []]);
  const pro = Fo.proponerAperturas(db, D({ filas, token: rev.token, idempotency_key: 'k2' }), ctx);
  assert.equal(informe().clientes.deben.length, 1, 'propuesto todavía no cuenta');
  assert.deepEqual(Fo.revisarAperturas(db, D({ filas }), ctx).por_aprobar.sort(), [...pro.ids].sort());
  assert.ok(Fo.aprobarAperturas(db, D2({ ids: pro.ids }), ctx2)._forbidden, 'solo lectura no aprueba');
  assert.ok(Fo.aprobarAperturas(db, D({ ids: pro.ids.concat('no-existe') }), ctx).message, 'o todos o ninguno');
  assert.equal(informe().clientes.deben.length, 1);
  assert.deepEqual(Fo.aprobarAperturas(db, D({ ids: pro.ids }), ctx), { aprobadas: 2, total: 13504 });
  assert.equal(informe().clientes.deben.length, 0);
  assert.equal(H.clientes(db, D({ periodo: '2026-06' }), ctx).clientes.find((x) => x.cliente_id === 'CL-2').saldo, 0, 'el saldo por cliente dice lo mismo');
  assert.ok(Fo.aprobarAperturas(db, D({ ids: pro.ids }), ctx).message);
  assert.equal(A.areaDe_('finanzasAprobarAperturas'), 'SALDOS');
});

test('constancia · el gasto que falta deja de ser pendiente, queda a la vista y se puede quitar', (t) => {
  const { db, ctx, ctx2, D, D2 } = base(t, [['2026-03', [hon(1000000)]], ['2026-04', [hon(1000001)]], ['2026-05', [hon(1000002), arr(700000)]], ['2026-06', [hon(1000003), arr(700000)]], ['2026-07', [hon(1000004), arr(700000)]]], { soloLectura: true });
  const informe = () => Inf.informe(db, D({ desde: '2026-03', hasta: '2026-07' }), ctx);
  const antes = informe();
  assert.deepEqual(antes.gastos_faltan[0].meses, ['2026-03', '2026-04']);
  const datos = { plan: 'Arriendo Mensual', meses: ['2026-03'], motivo: 'Revisado en la cartola: no hay pago' };
  assert.ok(Ci.constanciaGasto(db, D2(datos), ctx2)._forbidden, 'solo quien cierra');
  assert.ok(Ci.constanciaGasto(db, D(Object.assign({}, datos, { motivo: 'ok' })), ctx)._validationError);
  assert.ok(Ci.constanciaGasto(db, D(Object.assign({}, datos, { plan: 'Otros Egresos' })), ctx)._validationError);
  assert.ok(!Ci.constanciaGasto(db, D(datos), ctx)._validationError);
  let r = informe();
  assert.deepEqual([r.gastos_faltan[0].meses, r.gastos_constancia[0].meses, r.calidad.estado], [['2026-04'], ['2026-03'], 'PROVISORIO'], 'solo cubre el mes revisado');
  assert.match(r.comentarios.find((c) => c.id === 'gastos_faltan').titulo, /en 1 mes/);
  Ci.constanciaGasto(db, D(Object.assign({}, datos, { meses: ['2026-03', '2026-04'] })), ctx);
  r = informe();
  assert.deepEqual([r.gastos_faltan, r.calidad.estado, r.gastos_constancia.length], [[], 'COMPLETO', 1]);
  assert.match(r.gastos_constancia[0].motivo, /no hay pago/);
  assert.equal(r.gastos_constancia[0].por, 'Persona Uno');
  assert.equal(r.comentarios.find((c) => c.id === 'gastos_constancia').nivel, 'info');
  assert.match(r.comentarios.find((c) => c.id === 'mejor_peor').titulo, /mayo|junio|julio/, 'los meses con constancia siguen sin competir');
  const suma = (x) => x.meses.reduce((a, m) => a + m.resultado, 0);
  assert.equal(suma(r), suma(antes), 'no cambia ninguna cifra');
  Ci.constanciaGasto(db, D(Object.assign({}, datos, { meses: ['2026-04'], quitar: true, motivo: 'Apareció el pago' })), ctx);
  assert.deepEqual(informe().gastos_faltan[0].meses, ['2026-04']);
  assert.equal(A.areaDe_('finanzasConstanciaGasto'), 'INFORMES');
});
