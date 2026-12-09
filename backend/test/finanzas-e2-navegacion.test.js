'use strict';

/**
 * Finanzas 7 · E2 «Ordenar» (09-12-2026; frontend/js/finanzas-v2.js): 5 áreas y 11 pantallas a la vista, y ninguna
 * pantalla de la v6 quedó fuera (las demás son subpantallas de una pestaña de su misma área).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const fuente = fs.readFileSync(path.join(__dirname, '../../frontend/js/finanzas-v2.js'), 'utf8');
const AREAS = vm.runInNewContext('(' + fuente.match(/var AREAS = (\[[\s\S]*?\n {2}\]);/)[1] + ')');
const visibles = (a) => a.vistas.filter((v) => !(v[2] && (v[2].oculta || v[2].de)));

// Las 20 pantallas de la v6 (más la ficha del cliente, que se abre desde Clientes).
const V6 = ['elmes', 'cierre', 'planilla', 'cobros', 'panorama', 'saldos', 'deudas', 'cobranza', 'sii', 'clientes', 'informe', 'flujo',
  'presupuesto', 'tablero', 'exportar', 'cargas', 'bancos', 'catalogos', 'reglas', 'inicio', 'bitacora'];

test('5 áreas y 11 pestañas a la vista', () => {
  assert.equal(AREAS.map((a) => a.texto).join('|'), ['El mes', 'Banco', 'Cobranza', 'Informes', 'Configuración'].join('|'));
  assert.equal(AREAS.reduce((n, a) => n + visibles(a).length, 0), 11);
  assert.ok(!AREAS.some((a) => a.id === 'traer'), '«Traer datos» ya no es un área');
});

// E4 (09-12-2026): el «Informe en PDF» largo se retiró; su enlace abre el Informe del mes.
const RETIRADAS = vm.runInNewContext('(' + fuente.match(/var RETIRADAS = (\{[\s\S]*?\});/)[1] + ')');

test('ninguna pantalla de la v6 quedó fuera; cada subpantalla cuelga de una pestaña de su área', () => {
  const todas = AREAS.flatMap((a) => a.vistas.map((v) => v[0]));
  assert.deepEqual(V6.filter((v) => todas.indexOf(v) === -1 && !RETIRADAS[v]), []);
  assert.equal(RETIRADAS.tablero, 'informe');
  assert.equal(new Set(todas).size, todas.length, 'sin repetidas');
  AREAS.forEach((a) => a.vistas.forEach((v) => {
    if (!v[2] || !v[2].de) return;
    assert.ok(visibles(a).some((p) => p[0] === v[2].de), v[0] + ' cuelga de ' + v[2].de + ', que es pestaña de ' + a.texto);
  }));
  const de = (id) => AREAS.flatMap((a) => a.vistas).find((v) => v[0] === id)[2].de;
  assert.deepEqual(['cargas', 'cobranza', 'saldos', 'deudas', 'flujo', 'exportar', 'reglas', 'bitacora'].map(de),
    ['elmes', 'cobros', 'panorama', 'panorama', 'informe', 'informe', 'catalogos', 'inicio']);
});

test('E4: Informes tiene 2 pestañas y sin segunda fila (FLUJO y Descargar son botones del informe)', () => {
  const inf = AREAS.find((a) => a.id === 'informes');
  assert.equal(visibles(inf).map((v) => v[1]).join('|'), 'Informe del mes|Presupuesto');
  assert.ok(inf.vistas.filter((v) => v[2] && v[2].de === 'informe').every((v) => v[2].oculta), 'sin subpestañas a la vista');
  const informe = fs.readFileSync(path.join(__dirname, '../../frontend/js/finanzas-informe-v5.js'), 'utf8');
  for (const pieza of ["datos: { v: 'flujo' }", "datos: { v: 'exportar' }", 'PDF para gerencia', 'function revisar(', 'function masDetalle(', 'function presupuesto(']) assert.ok(informe.includes(pieza), 'falta ' + pieza);
});
