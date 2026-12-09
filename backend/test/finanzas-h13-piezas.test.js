'use strict';
/**
 * H13 (09-12-2026): la planilla del banco dejó de ser un archivo de 2.269 líneas y quedó en 5 piezas que comparten
 * window.SigsoFinanzasHojaPiezas (H). Esta prueba vigila que la separación siga sana:
 *  - plataforma.html carga las piezas en orden (base → vista → tabla → reportes → v4);
 *  - ninguna pieza vuelve a crecer como archivo único (máximo 900 líneas);
 *  - todo H.nombre que una pieza lee, alguna pieza lo publica («H.nombre = nombre;») o lo asigna (lo que vive solo en H);
 *  - una pieza no publica un nombre que no declara.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..', '..', 'frontend');
const PIEZAS = ['finanzas-hoja-base.js', 'finanzas-hoja-vista.js', 'finanzas-hoja-tabla.js', 'finanzas-hoja-reportes.js', 'finanzas-hoja-v4.js'];
const leer = (n) => fs.readFileSync(path.join(RAIZ, 'js', n), 'utf8');
// Sin comentarios, para no confundir «H.algo» escrito en un comentario: bloques /* */ y líneas que son solo
// comentario. Los textos no se tocan (un «//» dentro de una URL o de una regex no es un comentario).
const codigo = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*$/gm, '');

test('H13 · plataforma.html carga las 5 piezas de la planilla, en orden', () => {
  const html = fs.readFileSync(path.join(RAIZ, 'plataforma.html'), 'utf8');
  const pos = PIEZAS.map((n) => html.indexOf('src="js/' + n));
  assert.ok(pos.every((p) => p > 0), 'falta alguna pieza: ' + PIEZAS.filter((n, i) => pos[i] < 0).join(', '));
  assert.deepEqual(pos.slice().sort((a, b) => a - b), pos, 'las piezas deben cargarse en orden');
});

test('H13 · ninguna pieza vuelve a ser un archivo gigante', () => {
  for (const n of PIEZAS) { const l = leer(n).split('\n').length; assert.ok(l <= 900, n + ' tiene ' + l + ' líneas'); }
});

test('H13 · todo lo que una pieza lee de H, otra lo publica o lo asigna', () => {
  const publica = new Set(), asigna = new Set(), lee = new Map();
  for (const n of PIEZAS) {
    const s = codigo(leer(n));
    assert.match(s, /var H = window\.SigsoFinanzasHojaPiezas \|\| \(window\.SigsoFinanzasHojaPiezas = \{\}\);/, n + ': sin el espacio común');
    for (const m of s.matchAll(/^ {2}H\.([\w$]+) = \1;$/gm)) {
      publica.add(m[1]);
      assert.match(s, new RegExp('(?:function|var|,)\\s+' + m[1].replace(/\$/g, '\\$') + '\\b'), n + ' publica «' + m[1] + '» sin declararlo');
    }
    for (const m of s.matchAll(/\bH\.([\w$]+)\s*=(?!=)/g)) asigna.add(m[1]);
    for (const m of s.matchAll(/\bH\.([\w$]+)/g)) { if (!lee.has(m[1])) lee.set(m[1], n); }
  }
  const sinDueño = [...lee.keys()].filter((k) => !publica.has(k) && !asigna.has(k));
  assert.deepEqual(sinDueño, [], 'H.nombre que nadie publica: ' + sinDueño.map((k) => k + ' (' + lee.get(k) + ')').join(', '));
  assert.ok(publica.size > 100, 'se publican ' + publica.size);
});

test('H13 · la planilla sigue publicando lo mismo para el resto de Finanzas', () => {
  const s = leer('finanzas-hoja-v4.js');
  for (const k of ['ver', 'verFlujo', 'verSaldos', 'verCobros', 'verFacturas', 'verClientes', 'verDeudas', 'verSii', 'pasos', 'elegirCobros'])
    assert.match(s, new RegExp('window\\.SigsoFinanzasHoja = \\{[\\s\\S]*\\b' + k + ':'), 'falta ' + k);
});
