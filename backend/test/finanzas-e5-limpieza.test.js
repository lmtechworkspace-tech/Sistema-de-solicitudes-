'use strict';
/**
 * E5 «limpieza» (09-12-2026, auditoría de Finanzas H10 y H11).
 *  - Las acciones de versiones anteriores que ninguna pantalla llamaba ya no existen en el servidor
 *    ni en el mapa de áreas (no vuelven por descuido).
 *  - Ninguna pantalla llama una acción de Finanzas que el servidor no tenga.
 *  - La bitácora muestra cada código en palabras y oculta las consultas salvo que se pidan.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ACCIONES } = require('../server/router');

const RAIZ = path.join(__dirname, '..', '..');
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), 'utf8');
const RETIRADAS = ['finanzasConfirmarSugeridas', 'finanzasCobranza', 'finanzasElMes', 'finanzasConciliacion', 'finanzasFondos', 'finanzasFichaFondos', 'finanzasGuardarGestion', 'finanzasEstadoGestion', 'finanzasAsignarGestion', 'finanzasGuardarApertura', 'finanzasDecidirApertura', 'finanzasReasignar', 'finanzasAnularReasignacion', 'finanzasDecidirRemanente', 'finanzasGestionDesdePieza', 'finanzasCorregirApertura', 'finanzasConvertirRemanente', 'finanzasPendientes', 'finanzasPrevisualizarReparto', 'finanzasGastosCompartidos', 'finanzasGuardarGastoCompartido', 'finanzasVincularGasto', 'finanzasPrestamos', 'finanzasGuardarPrestamo', 'finanzasVincularPrestamo', 'finanzasProvisiones', 'finanzasGuardarProvision', 'finanzasCompromisos', 'finanzasGuardarCompromiso', 'finanzasProyeccion', 'finanzasLibro', 'finanzasLibroAgrupar', 'finanzasLibroSacarDeGrupo', 'finanzasRegistroCorregir', 'finanzasRegistroBorrar', 'finanzasLibroReaplicar', 'finanzasLibroNombres', 'finanzasLibroFlujo', 'finanzasReporte', 'finanzasReporteDetalle', 'finanzasInformePdf'];

test('E5 · las acciones retiradas no están en el servidor ni en las áreas', () => {
  const areas = leer('backend/logica/finanzasAreas.js');
  assert.deepEqual(RETIRADAS.filter((a) => ACCIONES[a]), []);
  assert.deepEqual(RETIRADAS.filter((a) => areas.includes("'" + a + "'")), []);
});

test('E5 · toda acción de Finanzas que llama una pantalla existe en el servidor', () => {
  const dir = path.join(RAIZ, 'frontend', 'js');
  const js = fs.readdirSync(dir).filter((f) => /^finanzas-.*\.js$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const pedidas = new Set([...js.matchAll(/api\(\s*'(finanzas[A-Za-z]+)'/g)].map((m) => m[1]));
  assert.ok(pedidas.size > 40, 'se encontraron ' + pedidas.size);
  assert.deepEqual([...pedidas].filter((a) => !ACCIONES[a]), []);
});

test('E5 · el «Informe en PDF» largo ya no tiene código en la pantalla', () => {
  const inf = leer('frontend/js/finanzas-informes-v2.js');
  assert.ok(!/finanzasReporte|finanzasInformePdf/.test(inf));
  assert.match(inf, /verExportar/);
  assert.ok(!/tablero: function/.test(leer('frontend/js/finanzas-v2.js')));
});

test('E5 · la bitácora: códigos en palabras y consultas ocultas por defecto', () => {
  const v2 = leer('frontend/js/finanzas-v2.js');
  const i = v2.indexOf('NOMBRES_ACCION = {');
  const conocidos = new Set([...v2.slice(i, v2.indexOf('};', i)).matchAll(/([A-Z][A-Z0-9_]+):\s*\[/g)].map((m) => m[1]));
  const dir = path.join(RAIZ, 'backend', 'logica');
  const fijos = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => /^finanzas/.test(x))) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of s.matchAll(/(?:conBoveda\(|registrar\()\s*'([A-Z][A-Z0-9_]*[A-Z0-9])'/g)) fijos.add(m[1]);
  }
  assert.ok(fijos.size > 40, 'códigos encontrados: ' + fijos.size);
  assert.deepEqual([...fijos].filter((c) => !conocidos.has(c)), []);
  assert.match(v2, /var verConsultas_ = false;/);
  assert.match(v2, /function nombreAccion\(c\)/);
});
