'use strict';

/** Checklist: acceso, los dos checks (hecho y probado), «no quedó», edición y traer de Excel. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/checklist');
const { ACCIONES } = require('../server/router');

const ANA = { email: 'ana@ejemplo.cl', rol: 'DEV', modulos: ['checklist'] };
const LEO = { email: 'leo@ejemplo.cl', rol: 'DEV', modulos: ['checklist'] };
const GER = { email: 'gerencia@ejemplo.cl', rol: 'GERENCIA', modulos: [] };
const OTRA = { email: 'otra@ejemplo.cl', rol: 'DEV', modulos: ['proyectos'] };

function crear() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'ana', nombre: 'Ana Soto', emails: JSON.stringify(['ana@ejemplo.cl']), activo: true });
  const lista = C.guardarLista(db, { nombre: 'Mejoras' }, ANA).lista_id;
  return { db, lista, ver: () => C.obtener(db, { lista_id: lista }, ANA) };
}

test('sin el módulo no se entra a ninguna acción; Gerencia entra siempre', () => {
  const { db, lista } = crear();
  Object.keys(ACCIONES).filter((a) => /checklists?$/i.test(a)).forEach((a) => {
    assert.equal(ACCIONES[a](db, { lista_id: lista, nombre: 'x' }, OTRA)._forbidden, true, a);
    assert.equal(ACCIONES[a](db, { lista_id: lista, nombre: 'x' }, null)._forbidden, true, a);
  });
  assert.equal(C.listar(db, {}, GER).listas.length, 1);
});

test('hecho deja por probar, probado deja cumplida, y desmarcar limpia quién fue', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'Recuperar contraseña' }, ANA);
  C.marcar(db, { item_id, estado: 'POR_PROBAR' }, ANA);
  assert.equal(ver().items[0].hecho_por, 'Ana Soto');
  assert.equal(ver().conteo.LISTO, 0);
  C.marcar(db, { item_id, estado: 'LISTO' }, LEO);
  const x = ver().items[0];
  assert.deepEqual([x.estado, x.hecho_por, x.probado_por], ['LISTO', 'Ana Soto', 'leo@ejemplo.cl']);
  C.marcar(db, { item_id, estado: 'EN_CURSO' }, ANA);
  const y = ver().items[0];
  assert.deepEqual([y.hecho_en, y.probado_en], ['', '']);
  assert.equal(y.seguimiento.length, 4);
});

test('«no quedó» exige decir qué falló', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'Reporte' }, ANA);
  C.marcar(db, { item_id, estado: 'POR_PROBAR' }, ANA);
  assert.equal(C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true }, ANA)._validationError, true);
  C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true, nota: 'Falta el periodo' }, ANA);
  assert.equal(ver().items[0].estado, 'EN_CURSO');
  assert.equal(ver().items[0].seguimiento[0].texto, 'Falta el periodo');
});

test('lo descartado no cuenta para el avance y lo eliminado no se ve', () => {
  const { db, lista, ver } = crear();
  const a = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA).item_id;
  const b = C.guardarItem(db, { lista_id: lista, titulo: 'B' }, ANA).item_id;
  C.marcar(db, { item_id: a, estado: 'DESCARTADO' }, ANA);
  assert.equal(ver().conteo.total, 1);
  C.eliminarItem(db, { item_id: b }, ANA);
  assert.equal(ver().items.length, 1);
  assert.equal(C.guardarItem(db, { lista_id: lista, titulo: 'C' }, ANA) && ver().items[1].numero, '3');
});

test('editar deja escrito el cambio de responsable y rechaza fechas y prioridades malas', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA);
  C.guardarItem(db, { item_id, responsable: 'Leo' }, ANA);
  assert.match(ver().items[0].seguimiento[0].texto, /Responsable: sin definir → Leo/);
  assert.equal(C.guardarItem(db, { item_id, fecha_compromiso: '2027-02-31' }, ANA)._validationError, true);
  assert.equal(C.guardarItem(db, { item_id, prioridad: 'Altísima' }, ANA)._validationError, true);
});

test('traer de Excel respeta los estados y, al repetir, no pisa lo gestionado en SIGSO', () => {
  const { db } = crear();
  const items = [
    { numero: '1', titulo: 'Duplicados', prioridad: 'urgente', estado: 'Pendiente', responsable: 'Leo', problema: 'v1' },
    { numero: '2', titulo: 'Asistente', estado: 'En curso', observaciones: 'Ya está armado, falta probar' },
    { numero: '3', titulo: 'Reporte', estado: 'En curso' },
    { numero: '4', titulo: 'Link antiguo', estado: 'Por revisar' }
  ];
  const r = C.importar(db, { nombre: 'Matriz', items }, ANA);
  const ver = () => C.obtener(db, { lista_id: r.lista_id }, ANA).items;
  assert.deepEqual(ver().map((x) => x.estado), ['PENDIENTE', 'POR_PROBAR', 'EN_CURSO', 'PENDIENTE']);
  assert.match(ver()[3].seguimiento[0].texto, /Por revisar/);
  C.marcar(db, { item_id: ver()[0].item_id, estado: 'LISTO' }, ANA);
  C.guardarItem(db, { item_id: ver()[0].item_id, responsable: 'Arnold' }, ANA);
  items[0].problema = 'v2'; items[0].numero = '9';
  const r2 = C.importar(db, { lista_id: r.lista_id, items: items.concat({ titulo: 'Nuevo' }) }, ANA);
  assert.deepEqual([r2.nuevos, r2.actualizados, r2.sin_cambios], [1, 1, 3]);
  const x = ver()[0];
  assert.deepEqual([x.estado, x.responsable, x.problema, x.numero], ['LISTO', 'Arnold', 'v2', '9']);
});

test('un Excel con un punto malo no deja nada a medias', () => {
  const { db } = crear();
  const r = C.importar(db, { nombre: 'Mala', items: [{ titulo: 'A' }, { titulo: 'B', prioridad: 'x' }] }, ANA);
  assert.equal(r._validationError, true);
  assert.equal(C.importar(db, { nombre: 'Mala', items: [{ titulo: 'A' }, { titulo: 'a ' }] }, ANA)._validationError, true);
  assert.equal(C.listar(db, {}, ANA).listas.length, 1);
});

test('la lista completa la elimina quien la creó o el administrador', () => {
  const { db, lista } = crear();
  assert.equal(C.eliminarLista(db, { lista_id: lista }, LEO)._forbidden, true);
  assert.equal(C.eliminarLista(db, { lista_id: lista }, ANA).eliminada, true);
  assert.equal(C.listar(db, {}, ANA).listas.length, 0);
});
