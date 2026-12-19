'use strict';
/**
 * Respaldo documental v19: el cliente ve el departamento que pide, no el nombre de la persona.
 * La lista de departamentos se edita en el Catálogo y se elige al crear el pedido.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const R = require('../logica/respaldoDocumental');
const { ejecutarAccion } = require('../server/router');

const FRANCISCA = { email: 'francisca@homepymes.cl', rol: 'DEV', modulos: ['respaldo_documental'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: ['proyectos'] };
const CEL = { ip: '10.0.0.9', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' };
const invalido = (r) => r && r._validationError === true;
const rechazado = (r) => r && r._forbidden === true;

function crear() {
  R.limpiarTopes_();
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'francisca', nombre: 'Francisca Rojas', emails: JSON.stringify(['francisca@homepymes.cl']), activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-1', razon_social: 'Constructora Los Aromos SpA', rut: '765432103', correo: 'contacto@losaromos.cl', estado: 'Activo', bloqueo: '', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-3', razon_social: 'Panadería El Trigal Ltda', rut: '771234565', correo: '', estado: 'Activo', bloqueo: '', activo: true });
  return db;
}
const pedir = (db, extra) => R.crearPedido(db, Object.assign({ cliente_id: 'CL-1', periodo: '2026-11', items: [{ tipo_id: 'RDT-bol', obligatorio: true }] }, extra || {}), FRANCISCA);

test('departamentos: lista inicial, editar, validar y proponer el último usado', () => {
  const db = crear();
  assert.deepEqual(R.catalogo(db, {}, FRANCISCA).departamentos, ['Departamento de Contabilidad']);
  const d0 = R.datos(db, {}, FRANCISCA);
  assert.equal(d0.departamento_sugerido, 'Departamento de Contabilidad');

  assert.ok(invalido(R.guardarDepartamentos(db, { departamentos: [] }, FRANCISCA)), 'al menos uno');
  assert.ok(invalido(R.guardarDepartamentos(db, { departamentos: ['Depto Contable', 'depto contable'] }, FRANCISCA)), 'repetido');
  assert.ok(rechazado(R.guardarDepartamentos(db, { departamentos: ['X de Y'] }, OTRA)), 'sin el módulo');

  const cat = R.guardarDepartamentos(db, { departamentos: [' Departamento de Contabilidad ', 'Departamento de Remuneraciones', ''] }, FRANCISCA);
  assert.deepEqual(cat.departamentos, ['Departamento de Contabilidad', 'Departamento de Remuneraciones']);

  assert.ok(invalido(pedir(db, { departamento: 'Gerencia inventada' })), 'solo de la lista');
  const r = pedir(db, { departamento: 'Departamento de Remuneraciones' });
  assert.equal(r.pedido.departamento, 'Departamento de Remuneraciones');
  assert.equal(R.datos(db, {}, FRANCISCA).departamento_sugerido, 'Departamento de Remuneraciones', 'propone el último que usó');
  // Sin indicar departamento, usa el sugerido.
  const r2 = R.crearPedido(db, { cliente_id: 'CL-3', periodo: '2026-11', items: [{ tipo_id: 'RDT-bol' }] }, FRANCISCA);
  assert.equal(r2.pedido.departamento, 'Departamento de Remuneraciones');
});

test('el cliente ve el departamento y nunca el nombre de la persona', () => {
  const db = crear();
  const r = pedir(db);
  const t = r.enlace.split('#t=')[1];
  const v = R.publicoVer(db, { t }, CEL);
  assert.equal(v.departamento, 'Departamento de Contabilidad');
  assert.ok(!JSON.stringify(v).includes('Francisca'), 'el enlace público no expone el nombre');
  assert.equal(v.pedido_por, undefined);
  // El equipo sí sigue viendo quién lo creó.
  assert.equal(r.pedido.creado_por_nombre, 'Francisca Rojas');
});

test('cambiar el departamento de un pedido queda en el registro', () => {
  const db = crear();
  R.guardarDepartamentos(db, { departamentos: ['Departamento de Contabilidad', 'Departamento Tributario'] }, FRANCISCA);
  const r = pedir(db);
  assert.ok(invalido(R.gestionarPedido(db, { pedido_id: r.pedido.pedido_id, accion: 'DEPARTAMENTO', departamento: 'Otro' }, FRANCISCA)));
  const d = R.gestionarPedido(db, { pedido_id: r.pedido.pedido_id, accion: 'DEPARTAMENTO', departamento: 'Departamento Tributario' }, FRANCISCA);
  assert.equal(d.departamento, 'Departamento Tributario');
  assert.ok(d.registro.some((x) => x.accion === 'DEPARTAMENTO' && /Tributario/.test(x.detalle)));
  // Renombrar o quitar de la lista no cambia los pedidos ya creados.
  R.guardarDepartamentos(db, { departamentos: ['Departamento de Contabilidad'] }, FRANCISCA);
  assert.equal(R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).departamento, 'Departamento Tributario');
});

test('pedidos anteriores a v19 (sin departamento) muestran «HomePymes»', () => {
  const db = crear();
  const r = pedir(db);
  const { actualizarFilaPorId_ } = require('../db/sqliteRepo');
  actualizarFilaPorId_(db, 'RD_PEDIDOS', 'pedido_id', r.pedido.pedido_id, { departamento: '' });
  const v = R.publicoVer(db, { t: r.enlace.split('#t=')[1] }, CEL);
  assert.equal(v.departamento, 'HomePymes');
});

test('router: respaldoGuardarDepartamentos pide sesión', async () => {
  const db = crear();
  const r = await ejecutarAccion(db, 'respaldoGuardarDepartamentos', { departamentos: ['Departamento de Contabilidad'] }, CEL);
  assert.notEqual(r.status, 200, 'sin sesión no guarda');
});
