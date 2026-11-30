'use strict';

/**
 * «Cuadrar con el SII» (29-11-2026; finanzasCotejoSii.js): el resumen del mes como el del SII, el cotejo folio por folio
 * con el CSV de «Descargar Detalles», el cotejo tipo por tipo con el resumen pegado de la página y la constancia del mes.
 * Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar } = require('./_finanzasPrueba');
const { ACCIONES } = require('../server/router');
const ejecutar = (db, n, data, ctx) => ACCIONES[n](db, data, ctx);

const ENC = 'Nro;Tipo Doc;Tipo Venta;Rut cliente;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse Recibo;Fecha Reclamo;Monto Exento;Monto Neto;Monto IVA;Monto total\r\n';
const fila = (n, tipo, folio, fecha, neto, iva, total, rut, razon) =>
  [n, tipo, 'Del Giro', rut || '76086428-5', razon || 'ANDES MONTAJES INDUSTRIALES SPA', folio, fecha, fecha + ' 10:00:00', '', '', 0, neto, iva, total].join(';') + '\r\n';
const NOMBRE = 'RCV_VENTA_76748513-1_202609.csv';
// Lo que el robot trajo: dos facturas y una nota de crédito de septiembre.
const TRAIDO = ENC + fila(1, 33, 1201, '05/09/2026', 100000, 19000, 119000) + fila(2, 33, 1202, '12/09/2026', 200000, 38000, 238000, '77123456-1', 'CONSTRUCTORA NORTE SPA') +
  fila(3, 61, 55, '20/09/2026', 50000, 9500, 59500);

function conVentas(t) {
  const p = preparar(t);
  const v = ejecutar(p.db, 'finanzasImportarVentas', p.D({ texto: TRAIDO, nombre: NOMBRE, empresa: 'HomePymes' }), p.ctx);
  assert.equal(v.nuevas, 3, JSON.stringify(v));
  return p;
}

test('el resumen del mes es como la pantalla del SII: una fila por tipo, notas de crédito restan en el total', (t) => {
  const { db, ctx, D } = conVentas(t);
  const r = ejecutar(db, 'finanzasCotejoSiiResumen', D({}), ctx);
  assert.equal(r.empresa, 'HomePymes');
  assert.equal(r.periodo, '2026-09', 'sin elegir: el mes más reciente con ventas del SII');
  assert.deepEqual(r.filas.map((f) => [f.tipo_doc, f.nombre, f.documentos, f.neto, f.iva, f.total]), [
    [33, 'Factura Electrónica', 2, 300000, 57000, 357000],
    [61, 'Nota de Crédito Electrónica', 1, 50000, 9500, 59500]
  ]);
  assert.deepEqual(r.totales, { documentos: 3, total: 297500 });
  assert.deepEqual(r.meses.map((m) => [m.empresa, m.periodo, m.documentos, m.constancia]), [['HomePymes', '2026-09', 3, null]]);
  assert.equal(r.otras_fuentes, 0);
  // Un mes sin ventas del SII: vacío, sin error.
  const vacio = ejecutar(db, 'finanzasCotejoSiiResumen', D({ empresa: 'HomePymes', periodo: '2026-08' }), ctx);
  assert.deepEqual([vacio.periodo, vacio.filas.length, vacio.totales.documentos], ['2026-08', 0, 0]);
});

test('el mismo CSV del SII cuadra y deja constancia del mes', (t) => {
  const { db, ctx, D } = conVentas(t);
  const c = ejecutar(db, 'finanzasCotejarSii', D({ texto: TRAIDO, nombre: NOMBRE }), ctx);
  assert.equal(c.cuadra, true, JSON.stringify(c));
  assert.deepEqual([c.empresa, c.periodo, c.nivel, c.guardado], ['HomePymes', '2026-09', 'detalle', true], 'empresa y mes salen del archivo');
  assert.deepEqual([c.faltan.length, c.sobran.length, c.distintos.length], [0, 0, 0]);
  assert.equal(c.constancia.cuadra, true);
  assert.equal(c.constancia.por, 'Persona Uno');
  const r = ejecutar(db, 'finanzasCotejoSiiResumen', D({}), ctx);
  assert.equal(r.meses[0].constancia.cuadra, true, 'la lista de meses muestra la constancia');
  const bit = ejecutar(db, 'finanzasBitacora', D({}), ctx).filas.find((f) => f.accion === 'COTEJO_SII');
  assert.match(bit.detalle, /HomePymes 2026-09 · detalle · cuadra/);
});

test('folio por folio: lo que falta en SIGSO, lo que sobra y los montos distintos', (t) => {
  const { db, ctx, D } = conVentas(t);
  // El SII (bajado a mano): la 1201 con otro monto, la 1202 no está (anulada o mal traída), y hay una 1203 que SIGSO no tiene.
  const delSii = ENC + fila(1, 33, 1201, '05/09/2026', 110000, 20900, 130900) + fila(2, 61, 55, '20/09/2026', 50000, 9500, 59500) +
    fila(3, 33, 1203, '28/09/2026', 80000, 15200, 95200, '76543210-3', 'PANADERIA SOL DE MAYO SPA');
  const c = ejecutar(db, 'finanzasCotejarSii', D({ texto: delSii, nombre: NOMBRE }), ctx);
  assert.equal(c.cuadra, false);
  assert.deepEqual(c.faltan.map((x) => [x.tipo_doc, x.folio, x.total, x.razon_social]), [[33, '1203', 95200, 'PANADERIA SOL DE MAYO SPA']]);
  assert.deepEqual(c.sobran.map((x) => [x.tipo_doc, x.folio, x.total]), [[33, '1202', 238000]]);
  assert.deepEqual(c.distintos.map((x) => [x.folio, x.campos.map((k) => [k.campo, k.sigso, k.sii])]), [['1201', [['neto', 100000, 110000], ['iva', 19000, 20900], ['total', 119000, 130900]]]]);
  const fac = c.filas.find((f) => f.tipo_doc === 33);
  assert.deepEqual([fac.cuadra, fac.sigso.documentos, fac.sii.documentos], [false, 2, 2], 'misma cantidad, otros montos');
  assert.equal(c.filas.find((f) => f.tipo_doc === 61).cuadra, true);
  assert.equal(c.resumen_dif, '1 falta(n) en SIGSO · 1 sobra(n) en SIGSO · 1 con otro monto');
  assert.equal(c.constancia.cuadra, false);
});

test('una factura que falta en el mes pero está en SIGSO con otra fecha lo dice', (t) => {
  const { db, ctx, D } = conVentas(t);
  ejecutar(db, 'finanzasImportarVentas', D({ texto: ENC + fila(1, 33, 1300, '30/08/2026', 10000, 1900, 11900), nombre: 'RCV_VENTA_76748513-1_202608.csv', empresa: 'HomePymes' }), ctx);
  const c = ejecutar(db, 'finanzasCotejarSii', D({ texto: TRAIDO + fila(4, 33, 1300, '01/09/2026', 10000, 1900, 11900), nombre: NOMBRE }), ctx);
  assert.equal(c.faltan.length, 1);
  assert.equal(c.faltan[0].donde, 'Está en SIGSO en 2026-08.');
});

test('el resumen copiado de la página del SII se coteja tipo por tipo', (t) => {
  const { db, ctx, D } = conVentas(t);
  const pegado = 'Registro de Ventas · Período 2026-09\n' +
    'Tipo Documento\tTotal Documentos\tMonto Exento\tMonto Neto\tMonto IVA\tMonto Total\n' +
    'Factura Electrónica (33)\t2\t0\t300.000\t57.000\t357.000\n' +
    'Nota de Crédito Electrónica (61)\t1\t0\t50.000\t9.500\t59.500\n';
  const c = ejecutar(db, 'finanzasCotejarSii', D({ texto: pegado, empresa: 'HomePymes' }), ctx);
  assert.deepEqual([c.nivel, c.periodo, c.cuadra], ['resumen', '2026-09', true], JSON.stringify(c));

  const otro = pegado.replace('300.000\t57.000\t357.000', '310.000\t58.900\t368.900').replace('(33)\t2', '(33)\t3');
  const n = ejecutar(db, 'finanzasCotejarSii', D({ texto: otro, empresa: 'HomePymes' }), ctx);
  assert.equal(n.cuadra, false);
  assert.deepEqual(n.filas.find((f) => f.tipo_doc === 33).distintos, ['documentos', 'neto', 'iva', 'total']);
  assert.equal(n.resumen_dif, '1 tipo(s) de documento no cuadran');
});

test('corregir con el SII: agrega lo que falta, corrige montos y deja historial; anular lo que sobra lo saca del cotejo', (t) => {
  const { db, ctx, D } = conVentas(t);
  const delSii = ENC + fila(1, 33, 1201, '05/09/2026', 110000, 20900, 130900) + fila(2, 61, 55, '20/09/2026', 50000, 9500, 59500) +
    fila(3, 33, 1203, '28/09/2026', 80000, 15200, 95200, '76543210-3', 'PANADERIA SOL DE MAYO SPA');
  // Con el resumen no se puede corregir.
  assert.match(ejecutar(db, 'finanzasCorregirConSii', D({ texto: 'Período 2026-09\nFactura Electrónica (33)\t1\t0\t1\t1\t1\n', empresa: 'HomePymes' }), ctx).message, /Descargar Detalles/);
  const c = ejecutar(db, 'finanzasCorregirConSii', D({ texto: delSii, nombre: NOMBRE }), ctx);
  assert.deepEqual([c.agregadas, c.corregidas, c.omitidas.length, c.sobran], [1, 1, 0, 1], JSON.stringify(c));
  const f1201 = ejecutar(db, 'finanzasFacturas', D({ estado: 'todas' }), ctx).facturas.find((f) => f.folio === '1201');
  assert.equal(f1201.total, 130900, 'la 1201 queda con el monto del SII');
  const bit = ejecutar(db, 'finanzasBitacora', D({}), ctx).filas.find((f) => f.accion === 'CORREGIR_CON_SII');
  assert.match(bit.detalle, /HomePymes 2026-09 · 1 agregada\(s\), 1 corregida\(s\)/);
  // Queda solo la 1202, que sobra: se anula en Facturas y el mes cuadra.
  let r = ejecutar(db, 'finanzasCotejarSii', D({ texto: delSii, nombre: NOMBRE }), ctx);
  assert.deepEqual([r.cuadra, r.faltan.length, r.distintos.length, r.sobran.map((x) => x.folio)], [false, 0, 0, ['1202']]);
  const f1202 = ejecutar(db, 'finanzasFacturas', D({ estado: 'todas' }), ctx).facturas.find((f) => f.folio === '1202');
  const an = ejecutar(db, 'finanzasEstadoFactura', D({ id: f1202.id, estado: 'ANULADA', nota: 'No existe en el SII', expected_version: f1202.version }), ctx);
  assert.ok(an.ok, JSON.stringify(an));
  r = ejecutar(db, 'finanzasCotejarSii', D({ texto: delSii, nombre: NOMBRE }), ctx);
  assert.equal(r.cuadra, true, JSON.stringify(r.sobran));
  assert.equal(r.anuladas, 1);
  // Una anulada que SÍ está en el SII se informa, y corregir no la toca.
  const soloLa1202 = delSii + fila(4, 33, 1202, '12/09/2026', 200000, 38000, 238000, '77123456-1', 'CONSTRUCTORA NORTE SPA');
  r = ejecutar(db, 'finanzasCotejarSii', D({ texto: soloLa1202, nombre: NOMBRE }), ctx);
  assert.equal(r.faltan[0].donde, 'Está en SIGSO marcada como anulada.');
  const c2 = ejecutar(db, 'finanzasCorregirConSii', D({ texto: soloLa1202, nombre: NOMBRE }), ctx);
  assert.deepEqual([c2.agregadas, c2.omitidas.map((o) => o.folio)], [0, ['1202']]);
});

test('archivos que no sirven, mes desconocido y solo lectura', (t) => {
  const { db, ctx, ctx2, D, D2 } = preparar(t, { soloLectura: true });
  ejecutar(db, 'finanzasImportarVentas', D({ texto: TRAIDO, nombre: NOMBRE, empresa: 'HomePymes' }), ctx);
  assert.ok(ejecutar(db, 'finanzasCotejarSii', D({ texto: '' }), ctx)._validationError);
  assert.match(ejecutar(db, 'finanzasCotejarSii', D({ texto: 'hola' }), ctx).message, /No reconozco/);
  const compras = 'Nro;Tipo Doc;Tipo Compra;RUT Proveedor;Razon Social;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA Recuperable;Monto total\r\n1;33;Del Giro;76086428-5;X;10;05/09/2026;0;100;19;119\r\n';
  assert.match(ejecutar(db, 'finanzasCotejarSii', D({ texto: compras, nombre: 'RCV_COMPRA_76748513-1_202609.csv' }), ctx).message, /COMPRA/);
  const sinMes = 'Factura Electrónica (33)\t2\t0\t300.000\t57.000\t357.000\n';
  assert.match(ejecutar(db, 'finanzasCotejarSii', D({ texto: sinMes, empresa: 'HomePymes' }), ctx).message, /qué mes/);
  assert.match(ejecutar(db, 'finanzasCotejarSii', D({ texto: sinMes, periodo: '2026-09' }), ctx).message, /empresa/);
  // Solo lectura: ve el resultado, no deja constancia.
  const c = ejecutar(db, 'finanzasCotejarSii', D2({ texto: TRAIDO, nombre: NOMBRE }), ctx2);
  assert.deepEqual([c.cuadra, c.guardado, c.constancia], [true, false, null]);
});
