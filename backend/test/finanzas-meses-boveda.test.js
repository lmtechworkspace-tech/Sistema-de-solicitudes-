'use strict';

/**
 * 09-12-2026 · revisión de Finanzas con datos reales: «noviembre se eliminó».
 *  - No se borró nada: la planilla y «El mes» solo listaban los meses con movimientos más el actual, así que un mes
 *    sin cartola desaparecía apenas empezaba el siguiente. Ahora se ven todos desde el último con datos.
 *  - «Sigo aquí»: escribir sin guardar renueva la bóveda sin dejar línea en la bitácora.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const EP = require('../logica/finanzasEstadoPlanillas');
const B = require('../logica/finanzasBoveda');

function mesMas(p, n) { const [a, m] = p.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); }
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()).slice(0, 7);

test('meses visibles · el mes sin cartola entre el último con datos y el actual no desaparece', () => {
  // Los meses reales de producción el 09-12-2026 (noviembre sin ninguna fila).
  assert.deepEqual(H.mesesVisibles_(['2025-12', '2026-07', '2026-08', '2026-09', '2026-10'], ['2026-12', '2026-10']),
    ['2025-12', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  // Hueco corto entre meses con datos: se muestra; hueco largo de antes (cartola vieja suelta): no llena la barra.
  assert.deepEqual(H.mesesVisibles_(['2026-07', '2026-09'], ['2026-09']), ['2026-07', '2026-08', '2026-09']);
  assert.deepEqual(H.mesesVisibles_(['2026-01', '2026-06'], ['2026-06']), ['2026-01', '2026-06']);
  // Sin datos: solo el mes pedido.
  assert.deepEqual(H.mesesVisibles_([], ['2026-12']), ['2026-12']);
});

test('planilla y estado · un mes terminado sin filas se ve («sin datos»), no se borra de la lista', (t) => {
  const { db, ctx, D } = preparar(t);
  const viejo = mesMas(HOY, -4);
  const [a, m] = viejo.split('-');
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/' + m + '/' + a, 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const h = H.hoja(db, D({ periodo: viejo }), ctx);
  assert.ok(!h._validationError && !h._forbidden, JSON.stringify(h).slice(0, 200));
  assert.deepEqual(h.meses_con_datos, [viejo]);
  [mesMas(HOY, -3), mesMas(HOY, -2), mesMas(HOY, -1), HOY].forEach((p) => assert.ok(h.meses.includes(p), 'falta ' + p + ' en ' + h.meses.join(',')));
  // El mes vacío se abre (sin filas) en vez de no existir.
  const vacio = H.hoja(db, D({ periodo: mesMas(HOY, -1) }), ctx);
  assert.equal(vacio.filas.length, 0);
  assert.ok(vacio.meses.includes(viejo));

  const e = EP.estado(db, D({}), ctx);
  const porMes = Object.fromEntries(e.planillas.map((p) => [p.periodo, p]));
  assert.ok(porMes[viejo] && !porMes[viejo].sin_datos, 'el mes con datos sigue');
  [mesMas(HOY, -3), mesMas(HOY, -2), mesMas(HOY, -1)].forEach((p) => {
    assert.ok(porMes[p], 'el mes ' + p + ' aparece en «¿Quedan listas las planillas?»');
    assert.equal(porMes[p].sin_datos, true);
    assert.equal(porMes[p].listo, false);
  });
  assert.ok(!porMes[HOY], 'el mes en curso no se exige todavía');
});

test('«Sigo aquí» · renueva la bóveda abierta sin dejar línea en la bitácora; cerrada, avisa que se cerró', (t) => {
  const { db, ctx, D } = preparar(t);
  const antes = B.dbFin().prepare('SELECT COUNT(*) AS n FROM FIN_BITACORA').get().n;
  const r = B.sigo(db, D({}), ctx);
  assert.equal(r.inactividad_min, 15);
  assert.equal(B.dbFin().prepare('SELECT COUNT(*) AS n FROM FIN_BITACORA').get().n, antes);
  const cerrada = B.sigo(db, D({ boveda_token: 'no-existe' }), ctx);
  assert.equal(cerrada.boveda_cerrada, true);
});
