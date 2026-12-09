'use strict';
// E3 «la planilla primero» (09-12-2026): revisiones estáticas de la pantalla de Finanzas.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const JS = path.join(__dirname, '..', '..', 'frontend', 'js');
const archivos = fs.readdirSync(JS).filter((n) => /^finanzas.*\.js$/.test(n));

test('ningún archivo de Finanzas declara el mismo nombre como función y como variable del módulo', () => {
  // Así se rompió la apertura de pantallas en la demo: «var cargando_ = {}» tapaba «function cargando_()».
  for (const f of archivos) {
    const s = fs.readFileSync(path.join(JS, f), 'utf8');
    const funciones = [...s.matchAll(/^ {2}function\s+([\w$]+)\s*\(/gm)].map((m) => m[1]);
    const variables = [...s.matchAll(/^ {2}var\s+([^;]+);/gm)]
      .flatMap((m) => [...m[1].matchAll(/(?:^|,\s*)([A-Za-z_$][\w$]*)\s*(?==|,|$)/g)].map((x) => x[1]));
    const choque = funciones.filter((n) => variables.includes(n));
    const repetidas = funciones.filter((n, i) => funciones.indexOf(n) !== i);
    assert.strictEqual(choque.join(','), '', f + ': función y variable con el mismo nombre');
    assert.strictEqual(repetidas.join(','), '', f + ': función declarada dos veces');
  }
});

test('la planilla: una columna «Estado», totales plegables y panel a pedido', () => {
  // H13: la planilla está en 5 piezas; se revisan juntas.
  const s = ['base', 'vista', 'tabla', 'reportes'].map((p) => 'finanzas-hoja-' + p + '.js').concat('finanzas-hoja-v4.js')
    .map((n) => fs.readFileSync(path.join(JS, n), 'utf8')).join('\n');
  assert.match(s, /\['que', 'Estado'\]/);
  assert.doesNotMatch(s, /\['banco', 'Banco'\]\]/, 'la columna «Banco» se juntó con «Estado»');
  assert.doesNotMatch(s, /COLS\.length \+ 4/, 'las filas de aviso deben abarcar COLS + #, Saldo y Estado');
  for (const pieza of ['function resumenHtml(', 'function abrirLado(', 'js-f7-totales-btn', 'js-f7-lado']) assert.ok(s.includes(pieza), 'falta ' + pieza);
});
