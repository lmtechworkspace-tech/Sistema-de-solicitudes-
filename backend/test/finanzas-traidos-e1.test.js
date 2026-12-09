'use strict';

/**
 * Finanzas 7 · E1 (09-12-2026; finanzasTraidos.js): lo que traen los robots no se pierde.
 *  - Cada archivo que llega queda guardado en la bóveda, cifrado, aunque el servidor se reinicie (antes: 12 horas en memoria).
 *  - Lo ve todo el equipo con bóveda (no solo quien lo pidió); el contenido se puede leer para revisarlo.
 *  - Importar la cartola lo marca solo; «nada nuevo» y «descartar» se marcan a mano (descartar pide REGISTRAR y queda en la bitácora).
 *  - El mes › Para revisar avisa lo traído y sin importar, y el robot que lleva días sin conectarse.
 * Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const RB = require('../logica/controlInternoRobot');
const B = require('../logica/finanzasBoveda');
const Traidos = require('../logica/finanzasTraidos');
const Avisos = require('../logica/finanzasAvisosSemana');
const { ACCIONES } = require('../server/router');
const ejecutar = (db, n, data, ctx) => ACCIONES[n](db, data, ctx);

const b64 = (s) => Buffer.from(s).toString('base64');
const archivoBci = (n, f) => ({ nombre: 'Cartola BCI N° ' + n + ' del ' + f + '.xlsx', numero: n, fecha: f, base64: b64('PK-' + n) });

test('lo traído queda guardado aunque el servidor se reinicie; lo ve el equipo y se puede leer', async (t) => {
  const { db, ctx, ctx2, D, D2 } = preparar(t, { soloLectura: true });
  RB._reiniciar();
  RB._usarBanco(async (datos, o) => {
    await o.alArchivo(archivoBci('017', '2026-08-14'));
    return { estado: 'OK', mensaje: '2 cartolas', archivos: [archivoBci('017', '2026-08-14'), archivoBci('019', '2026-09-16')], meses: [] };
  });
  try {
    const r = ejecutar(db, 'finanzasRobotBciIniciar', D({ periodo: '2026-08', hasta: '2026-09' }), ctx);
    assert.ok(r.trabajo_id, r.message);
    await RB._esperar(r.trabajo_id);
    RB._reiniciar(); // como una publicación: la memoria del servidor se vacía
    assert.equal(ejecutar(db, 'finanzasRobotBciEstado', D({ trabajo_id: r.trabajo_id }), ctx)._validationError, true, 'el pedido en memoria ya no está');

    const l = ejecutar(db, 'finanzasTraidos', D2({}), ctx2); // otra persona del equipo, solo lectura
    assert.deepEqual(l.pendientes.map((p) => [p.tipo, p.numero, p.periodo]), [['BCI', '017', '2026-08'], ['BCI', '019', '2026-09']]);
    assert.equal(l.pendientes[0].base64, undefined, 'la lista no trae el contenido');
    const a = ejecutar(db, 'finanzasTraidoArchivo', D2({ id: l.pendientes[1].id }), ctx2);
    assert.equal(Buffer.from(a.archivo.base64, 'base64').toString(), 'PK-019');
    const crudo = B.dbFin().prepare('SELECT datos FROM FIN_TRAIDOS WHERE id = ?').get(l.pendientes[1].id).datos;
    assert.ok(!crudo.includes(b64('PK-019')), 'el contenido se guarda cifrado');

    // El mismo archivo traído otra vez no se repite.
    assert.equal(Traidos.guardar_('BCI', 'uno@demo.cl', archivoBci('019', '2026-09-16')), l.pendientes[1].id);
    assert.equal(ejecutar(db, 'finanzasTraidos', D({ tipo: 'BCI' }), ctx).pendientes.length, 2);
    assert.equal(ejecutar(db, 'finanzasTraidos', D({ tipo: 'SII' }), ctx).pendientes.length, 0);
  } finally { RB._reiniciar(); }
});

test('importar la cartola la marca; «nada nuevo» y «descartar» a mano; descartar pide REGISTRAR y queda en la bitácora', (t) => {
  const { db, ctx, ctx2, D, D2 } = preparar(t, { soloLectura: true });
  const nombre = 'Cartola BCI N° 020 del 2026-08-19.xlsx';
  Traidos.guardar_('BCI', 'uno@demo.cl', { nombre, numero: '020', fecha: '2026-08-19', base64: b64('PK-020') });
  const idNada = Traidos.guardar_('BCI', 'uno@demo.cl', archivoBci('021', '2026-08-31'));
  const idMalo = Traidos.guardar_('BCI', 'uno@demo.cl', archivoBci('022', '2026-09-30'));
  const sii = Traidos.guardar_('SII_VENTAS', 'uno@demo.cl', { nombre: 'RCV_VENTA_78194394-0_202611.csv', rut: '78194394-0', periodo: '2026-11', base64: b64('1;2;3') });
  assert.equal(Traidos.pendientes_().length, 4);
  assert.equal(Traidos.pendientes_('SII').map((p) => p.id)[0], sii);

  const imp = ejecutar(db, 'finanzasImportarCartola', D({ empresa: 'HomePymes', nombre_archivo: nombre,
    filas: cartola([['05/08/2026', 'HONORARIOS', 0, 500000], ['19/08/2026', 'SUELDOS', 300000, 0]], { periodo: '01-08-2026 al 19-08-2026' }) }), ctx);
  assert.ok(imp.nuevas, JSON.stringify(imp));
  assert.ok(!Traidos.pendientes_('BCI').some((p) => p.nombre === nombre), 'importada: deja de estar pendiente');

  assert.equal(ejecutar(db, 'finanzasTraidoMarcar', D2({ id: idMalo, estado: 'DESCARTADO' }), ctx2).codigo, 'PERMISO', 'solo lectura no descarta');
  assert.equal(ejecutar(db, 'finanzasTraidoMarcar', D({ id: idNada, estado: 'BORRADO' }), ctx)._validationError, true);
  assert.equal(ejecutar(db, 'finanzasTraidoMarcar', D({ id: idNada, estado: 'IMPORTADO', nota: 'nada nuevo' }), ctx).estado, 'IMPORTADO');
  assert.equal(ejecutar(db, 'finanzasTraidoMarcar', D({ id: idMalo, estado: 'DESCARTADO' }), ctx).estado, 'DESCARTADO');
  assert.equal(ejecutar(db, 'finanzasTraidoMarcar', D({ id: idMalo, estado: 'IMPORTADO' }), ctx).sin_cambio, true, 'lo resuelto no cambia');
  assert.deepEqual(Traidos.pendientes_().map((p) => p.id), [sii]);
  const bit = B.dbFin().prepare("SELECT detalle FROM FIN_BITACORA WHERE accion = 'DESCARTAR_TRAIDO'").all().map((x) => x.detalle);
  assert.deepEqual(bit, ['Cartola del BCI · Cartola BCI N° 022 del 2026-09-30.xlsx']);

  // Lo resuelto se borra pasado el plazo; lo pendiente nunca.
  B.dbFin().prepare("UPDATE FIN_TRAIDOS SET resuelto_en = '2026-01-01T00:00:00.000Z' WHERE estado <> 'PENDIENTE'").run();
  assert.equal(Traidos.limpiar_(), 3);
  assert.equal(Traidos.pendientes_().length, 1);
});

test('El mes › Para revisar: lo traído sin importar y el robot sin conectarse', (t) => {
  const { db } = preparar(t);
  assert.ok(!Avisos.avisos_(db, '2026-12-09').some((a) => a.id === 'traidos' || a.id === 'robot'), 'sin nada traído ni robot dado de alta, nada que avisar');
  Traidos.guardar_('BCI', 'uno@demo.cl', archivoBci('030', '2026-11-15'));
  Traidos.guardar_('SII_VENTAS', 'uno@demo.cl', { nombre: 'RCV_VENTA_78194394-0_202611.csv', periodo: '2026-11', base64: b64('x') });
  const a = Avisos.avisos_(db, '2026-12-09').find((x) => x.id === 'traidos');
  assert.ok(a);
  assert.equal(a.n, 2);
  assert.match(a.texto, /2 archivos traídos por el robot sin importar \(1 cartola del BCI y 1 de ventas del SII/);

  RB._reiniciar();
  try {
    RB.crearAgente(db, { nombre: 'PC oficina' }, { email: 'admin@homepymes.cl', rol: 'ADM', modulos: [] });
    assert.equal(Avisos.robotDesconectado_(db), '-', 'dado de alta y nunca conectado');
    const { leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
    const id = leerFilas_(db, 'CI_ROBOT_AGENTES', require('../db/schema').COLUMNAS.CI_ROBOT_AGENTES)[0].agente_id;
    actualizarFilaPorId_(db, 'CI_ROBOT_AGENTES', 'agente_id', id, { ultimo_contacto: '2026-12-01T10:00:00.000Z' });
    assert.equal(Avisos.robotDesconectado_(db, Date.parse('2026-12-09T10:00:00Z')), '01-12');
    assert.equal(Avisos.robotDesconectado_(db, Date.parse('2026-12-02T10:00:00Z')), '', 'hace un día: todavía no se avisa');
    assert.match(Avisos.avisos_(db, '2026-12-09').find((x) => x.id === 'robot').texto, /no se conecta desde el 01-12/);
  } finally { RB._reiniciar(); }
});
