'use strict';

// 17-12 (U1/U3 «Uso de SIGSO»): a qué módulo entra cada persona — una fila por persona,
// módulo y día con visitas y segundos a la vista; nada de lo que se escribe.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const U = require('../logica/usoModulos');
const { ACCIONES } = require('../server/router');

const ANA = { email: 'Ana@Empresa.cl', cuenta_id: 'c1', nombre: 'Ana' };
function db_() { const db = abrirDb_(); sembrarTabla_(db, 'USO_MODULOS', COLUMNAS.USO_MODULOS, []); return db; }

test('suma visitas y segundos en una sola fila por persona, módulo y día', () => {
  const db = db_();
  assert.equal(U.registrar(db, { modulo: 'biblioteca', visita: true }, ANA).registrado, true);
  U.registrar(db, { modulo: 'biblioteca', segundos: 60 }, ANA);
  U.registrar(db, { modulo: 'biblioteca', visita: true, segundos: 45 }, ANA);
  U.registrar(db, { modulo: 'mi_trabajo', visita: true }, ANA);
  const filas = leerFilas_(db, 'USO_MODULOS', COLUMNAS.USO_MODULOS);
  assert.equal(filas.length, 2);
  const b = filas.find((f) => f.modulo === 'biblioteca');
  assert.deepEqual([Number(b.visitas), Number(b.segundos), b.usuario_email, b.cuenta_id, b.fecha], [2, 105, 'ana@empresa.cl', 'c1', U.hoyChile_()]);
});

test('recorta los segundos, rechaza módulos raros y exige sesión', () => {
  const db = db_();
  U.registrar(db, { modulo: 'home', segundos: 99999 }, ANA);
  assert.equal(Number(leerFilas_(db, 'USO_MODULOS', COLUMNAS.USO_MODULOS)[0].segundos), U.MAX_SEGUNDOS_POR_LLAMADA);
  assert.equal(U.registrar(db, { modulo: '<script>' }, ANA)._validationError, true);
  assert.equal(U.registrar(db, { modulo: 'home', visita: true }, null)._forbidden, true);
  assert.equal(U.registrar(db, { modulo: 'home' }, ANA).registrado, false, 'sin visita ni tiempo no escribe');
  assert.equal(typeof ACCIONES.registrarUsoModulo, 'function');
});
