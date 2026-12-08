'use strict';

// Módulo Plataformas, etapa 1: clientes y plataformas, cruce de las tres listas
// (SIGSO, planilla HomePymes, intranet RLD), estados del traspaso y quién ve qué.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'CAT_CLIENTES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], nombre: 'Admin', rol: 'ADM' };
const CONI = { email: 'coni@homepymes.cl', emails: ['coni@homepymes.cl'], nombre: 'Encargada', rol: 'DEV' };
const GER = { email: 'gerente@homepymes.cl', emails: ['gerente@homepymes.cl'], nombre: 'Gerente', rol: 'GERENCIA' };
const OTRO = { email: 'otro@homepymes.cl', emails: ['otro@homepymes.cl'], nombre: 'Otro', rol: 'DEV' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k1', razon_social: 'Constructora Andes SpA', rut: '76.546.752-7', estado: 'Activo', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k2', razon_social: 'Servicios Sur Ltda.', rut: '11.111.111-1', estado: 'Activo', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k3', razon_social: 'Cliente Bloqueado', rut: '12.345.678-5', estado: 'Activo', bloqueo: 'bloqueado', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k4', razon_social: 'Cliente Inactivo', rut: '', estado: 'Inactivo', activo: true });
  return db;
}

test('RUT: normaliza formatos y rechaza el dígito verificador malo', () => {
  assert.equal(P.normRut_('76.546.752-7'), '76546752-7');
  assert.equal(P.normRut_('765467527'), '76546752-7');
  assert.equal(P.normRut_(' 11111111-1 '), '11111111-1');
  assert.equal(P.normRut_('76.546.752-8'), '');
  assert.equal(P.normRut_('abc'), '');
});

test('nombre: sin tildes, puntuación ni forma jurídica', () => {
  assert.equal(P.normNombre_('Constructora Andes SpA'), 'constructora andes');
  assert.equal(P.normNombre_('CONSTRUCTORA ANDES S.P.A.'), 'constructora andes');
  assert.equal(P.normNombre_('Servicios Sur Ltda.'), 'servicios sur');
  assert.equal(P.normNombre_('Ingeniería Él'), 'ingenieria el');
});

test('acceso: admin y equipo editan, gerencia solo ve, el resto no entra', () => {
  const db = db_();
  assert.equal(P.getPlataformas(db, {}, OTRO)._forbidden, true);
  assert.equal(P.guardarEquipo(db, { usuario_email: 'coni@homepymes.cl', rol: 'ENCARGADA' }, CONI)._forbidden, true);
  P.guardarEquipo(db, { usuario_email: 'Coni@HomePymes.cl', nombre: 'Coni', rol: 'ENCARGADA' }, ADM);
  const r = P.getPlataformas(db, {}, CONI);
  assert.equal(r.acceso.edita, true);
  assert.equal(r.equipo.length, 1);
  const g = P.getPlataformas(db, {}, GER);
  assert.equal(g.acceso.edita, false);
  assert.equal(P.guardarCliente(db, { nombre: 'X' }, GER)._forbidden, true);
});

test('cruce: SIGSO (vigentes) + HomePymes + RLD se juntan por RUT y luego por nombre', () => {
  const db = db_();
  const s = P.traerSigso(db, {}, ADM);
  assert.equal(s.leidos, 2, 'solo los vigentes: ni bloqueados ni inactivos');
  assert.equal(s.nuevos, 2);

  // Planilla HomePymes: título arriba, encabezado en la fila 3; Andes con otro formato de RUT,
  // Sur sin RUT pero con el mismo nombre, y un cliente que solo está en HomePymes.
  const hp = P.importarLista(db, { fuente: 'HP', filas: [
    ['Clientes HomePymes'], [],
    ['N°', 'RUT', 'Razón social', 'Plan'],
    ['1', '765467527', 'CONSTRUCTORA ANDES S.P.A.', 'GDE'],
    ['2', '', 'Servicios Sur Limitada', 'GDE'],
    ['3', '12.345.678-5', 'Solo HomePymes SpA', 'GDE'],
    ['', '', '', '']
  ] }, ADM);
  assert.equal(hp.leidos, 3);
  assert.equal(hp.nuevos, 1);

  const rld = P.importarLista(db, { fuente: 'RLD', filas: [['Empresa', 'Rut'], ['Constructora Andes', '76546752-7'], ['Solo RLD', '']] }, ADM);
  assert.equal(rld.nuevos, 1);

  const r = P.getPlataformas(db, {}, ADM);
  assert.equal(r.clientes.length, 4);
  const andes = r.clientes.find((c) => c.rut === '76546752-7');
  assert.deepEqual(andes.fuentes, { SIGSO: true, HP: true, RLD: true });
  const sur = r.clientes.find((c) => c.rut === '11111111-1');
  assert.deepEqual(sur.fuentes, { SIGSO: true, HP: true, RLD: false });
  assert.equal(r.ultima_importacion.HP.leidos, 3);

  // Una nueva planilla RLD sin Andes: Andes pierde la marca RLD (la lista reemplaza).
  const rld2 = P.importarLista(db, { fuente: 'RLD', filas: [['Empresa'], ['Solo RLD']] }, ADM);
  assert.equal(rld2.quitados, 1);
  const andes2 = P.getPlataformas(db, {}, ADM).clientes.find((c) => c.rut === '76546752-7');
  assert.equal(andes2.fuentes.RLD, false);
});

test('importar: rechaza una planilla sin columna de nombre o de fuente desconocida', () => {
  const db = db_();
  assert.equal(P.importarLista(db, { fuente: 'HP', filas: [['A', 'B'], ['1', '2']] }, ADM)._validationError, true);
  assert.equal(P.importarLista(db, { fuente: 'XX', filas: [['Nombre'], ['A']] }, ADM)._validationError, true);
});

test('cliente: plataformas, estado con historial y avance semanal', () => {
  const db = db_();
  const n = P.guardarCliente(db, { nombre: 'Agrícola Norte', rut: '76.546.752-7' }, ADM);
  assert.equal(n.creado, true);
  assert.equal(P.guardarCliente(db, { nombre: 'Agricola Norte SpA' }, ADM)._validationError, true, 'repetido por nombre... o RUT');
  assert.equal(P.guardarCliente(db, { nombre: 'Otra', rut: '76.546.752-8' }, ADM)._validationError, true, 'RUT malo');

  const id = n.cliente.cliente_id;
  assert.equal(P.guardarCliente(db, { cliente_id: id, plataformas: ['GDE'], plataforma_otra: 'Excel' }, ADM)._validationError, true);
  const e = P.guardarCliente(db, { cliente_id: id, plataformas: ['GDE', 'GI', 'NOEXISTE', 'GDE'], estado: 'CAPACITADO', encargado_email: 'Coni@homepymes.cl' }, ADM);
  assert.deepEqual(e.cliente.plataformas, ['GDE', 'GI']);
  assert.equal(e.cliente.estado, 'CAPACITADO');
  assert.equal(e.cliente.encargado_email, 'coni@homepymes.cl');

  const h = P.getHistorialCliente(db, { cliente_id: id }, ADM).historial;
  assert.ok(h.some((x) => x.campo === 'estado' && x.despues === 'CAPACITADO'));
  assert.ok(h.some((x) => x.campo === 'plataformas'));

  const r = P.getPlataformas(db, {}, ADM);
  const ultima = r.avance.semanas[r.avance.semanas.length - 1];
  assert.equal(ultima.nuevos, 1);
  assert.equal(ultima.acumulado, 1);
  assert.equal(ultima.pct, 100);
  assert.equal(r.avance.semanas.length, 8);

  // Pasar a OPERANDO después no se cuenta dos veces.
  P.guardarCliente(db, { cliente_id: id, estado: 'OPERANDO' }, ADM);
  assert.equal(P.getPlataformas(db, {}, ADM).avance.semanas[7].acumulado, 1);
});

test('lunes de la semana', () => {
  assert.equal(P.lunes_('2026-12-09T15:00:00Z'), '2026-12-07');
  assert.equal(P.lunes_('2026-12-07T12:00:00Z'), '2026-12-07');
  assert.equal(P.lunes_('2026-12-13T20:00:00Z'), '2026-12-07');
});

test('router: las acciones del módulo están registradas', () => {
  ['getPlataformas', 'guardarClientePlataformas', 'getHistorialClientePlataformas', 'importarListaPlataformas', 'traerSigsoPlataformas', 'guardarEquipoPlataformas']
    .forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
  const db = db_();
  assert.equal(leerFilas_(db, 'PLAT_CLIENTES', COLUMNAS.PLAT_CLIENTES).length, 0);
});
