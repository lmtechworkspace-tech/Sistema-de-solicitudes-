'use strict';

// E4 «Maestro de clientes» (17-12-2026): Administración › Organización › Clientes,
// tres estados con una sola regla de vigente, Plataformas enlazada y Podcast enlazado.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/clientesMaestro');
const P = require('../logica/plataformas');
const { ACCIONES } = require('../server/router');

const TABLAS = ['CAT_CLIENTES', 'PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'PORTAL_CLIENTES', 'PORTAL_REGISTRO',
  'PROYECTOS', 'PODCAST_PROSPECTOS', 'PODCAST_EQUIPO', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@empresa-demo.cl', emails: ['admin@empresa-demo.cl'], nombre: 'Admin', rol: 'ADM' };
const GER = { email: 'gerente@empresa-demo.cl', emails: ['gerente@empresa-demo.cl'], nombre: 'Gerente', rol: 'GERENCIA' };
const PLAT = { email: 'plataformas@empresa-demo.cl', emails: ['plataformas@empresa-demo.cl'], nombre: 'Plataformas', rol: 'DEV' };
const OTRO = { email: 'otro@empresa-demo.cl', emails: ['otro@empresa-demo.cl'], nombre: 'Otro', rol: 'DEV' };
const POD = { email: 'podcast@empresa-demo.cl', emails: ['podcast@empresa-demo.cl'], nombre: 'Podcast', rol: 'DEV', modulos: ['podcast'] };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'PLAT_EQUIPO', { equipo_id: 'e1', usuario_email: PLAT.email, nombre: 'Plataformas', rol: 'EDITOR', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k1', razon_social: 'Constructora Andes SpA', rut: '76.546.752-7', estado: 'Activo', bloqueo: 'Activo', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k2', razon_social: 'Servicios Sur Ltda.', rut: '11.111.111-1', estado: 'ACTIVO', bloqueo: '', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k3', razon_social: 'Activo Bloqueado', rut: '12.345.678-5', estado: 'Activo', bloqueo: 'Bloqueado', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k4', razon_social: 'Inactivo Sin Bloqueo', rut: '', estado: 'Inactivo', bloqueo: 'Activo', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'k5', razon_social: 'Recién Llegado', rut: '', estado: 'Sin asignar', bloqueo: 'Activo', activo: true });
  return db;
}
const cat = (db) => leerFilas_(db, 'CAT_CLIENTES', COLUMNAS.CAT_CLIENTES);

test('E4-01 una sola regla de vigente y las contradicciones se muestran, no se corrigen', () => {
  assert.equal(M.vigente_({ estado: 'Activo', bloqueo: 'Activo' }), true);
  assert.equal(M.vigente_({ estado: 'ACTIVO', bloqueo: '' }), true);
  assert.equal(M.vigente_({ estado: 'Activo', bloqueo: 'Bloqueado' }), false);
  assert.equal(M.vigente_({ estado: 'Inactivo', bloqueo: 'Activo' }), false);
  assert.equal(M.vigente_({ estado: 'Sin asignar' }), false);
  assert.equal(M.vigente_({ estado: 'Activo', activo: false }), false, 'dado de baja');
  // Plataformas y Credenciales usan la misma regla.
  const db = db_();
  const r = M.listar(db, {}, ADM);
  assert.deepEqual(r.resumen, { total: 5, vigentes: 2, sin_rut: 2, por_revisar: 2, sin_asignar: 1 });
  assert.match(r.clientes.find((c) => c.cliente_id === 'k3').revisar, /bloqueado/);
  assert.match(r.clientes.find((c) => c.cliente_id === 'k4').revisar, /no está bloqueado/);
  assert.equal(cat(db).find((c) => c.cliente_id === 'k3').estado, 'Activo', 'no se cambia solo');
});

test('E4-02 «ACTIVO» se escribe «Activo» y es idempotente', () => {
  const db = db_();
  assert.equal(M.ordenarEstados(db), 1);
  assert.equal(cat(db).find((c) => c.cliente_id === 'k2').estado, 'Activo');
  assert.equal(M.ordenarEstados(db), 0);
});

test('E4-03 quién edita y quién solo crea', () => {
  const db = db_();
  assert.equal(M.listar(db, {}, OTRO)._forbidden, true);
  assert.deepEqual(M.listar(db, {}, GER).puede, { edita: true, crea: true });
  assert.deepEqual(M.listar(db, {}, PLAT).puede, { edita: false, crea: true });
  assert.equal(M.listar(db, {}, POD).puede.crea, true);
  // Plataformas crea, con RUT validado y sin repetir…
  assert.equal(M.guardar(db, { datos: { razon_social: 'Nueva', rut: '76.546.752-8' } }, PLAT)._validationError, true, 'RUT malo');
  assert.equal(M.guardar(db, { datos: { razon_social: 'Repetida', rut: '765467527' } }, PLAT)._validationError, true, 'RUT repetido');
  const n = M.guardar(db, { datos: { razon_social: 'Agrícola Demo', rut: '77123456-9' } }, PLAT);
  assert.equal(n.creado, true);
  assert.equal(n.cliente.rut, '77.123.456-9');
  assert.equal(n.cliente.estado, 'Activo');
  assert.equal(n.cliente.cliente_id, 'CLI-77123456');
  // …pero no corrige ni da de baja.
  assert.equal(M.guardar(db, { cliente_id: 'k1', datos: { razon_social: 'Otro nombre' } }, PLAT)._forbidden, true);
  assert.equal(M.guardar(db, { cliente_id: 'k1', datos: { activo: false } }, OTRO)._forbidden, true);
  // Sin RUT solo si se marca, y sin repetir el nombre.
  assert.equal(M.guardar(db, { datos: { razon_social: 'Sin Rut' } }, PLAT)._validationError, true);
  assert.equal(M.guardar(db, { datos: { razon_social: 'Sin Rut', sin_rut: true } }, PLAT).creado, true);
  assert.equal(M.guardar(db, { datos: { razon_social: 'Sin RUT', sin_rut: true } }, PLAT)._validationError, true, 'mismo nombre');
});

test('E4-04 Gerencia resuelve una contradicción y queda en la bitácora', () => {
  const db = db_();
  const r = M.guardar(db, { cliente_id: 'k3', datos: { estado: 'Activo', bloqueado: false, razon_social: 'Activo Bloqueado' } }, GER);
  assert.deepEqual(r.cambiados, ['bloqueo']);
  assert.equal(r.cliente.vigente, true);
  assert.equal(r.cliente.revisar, '');
  assert.equal(M.guardar(db, { cliente_id: 'k1', datos: { estado: 'Pendiente' } }, ADM)._validationError, true);
  // No se puede dejar una contradicción nueva: Inactivo sin bloquear se rechaza; Inactivo y bloqueado, sí.
  assert.equal(M.guardar(db, { cliente_id: 'k1', datos: { estado: 'Inactivo', bloqueado: false } }, ADM)._validationError, true);
  assert.deepEqual(M.guardar(db, { cliente_id: 'k1', datos: { estado: 'Inactivo', bloqueado: true } }, ADM).cambiados, ['estado', 'bloqueo']);
  assert.deepEqual(M.guardar(db, { cliente_id: 'k4', datos: { telefono: '+56 2 2345 6789' } }, ADM).cambiados, ['telefono'], 'otro dato de uno por revisar sí se guarda');
  const reg = leerFilas_(db, 'PORTAL_REGISTRO', COLUMNAS.PORTAL_REGISTRO).filter((x) => x.cliente_id === 'k3');
  assert.equal(reg.length, 1);
  assert.equal(reg[0].accion, 'MAESTRO_EDITADO');
  // Dar de baja no borra; con el portal habilitado, no se deja.
  agregarFila_(db, 'PORTAL_CLIENTES', { cliente_id: 'k1', habilitado: true });
  assert.equal(M.guardar(db, { cliente_id: 'k1', datos: { activo: false } }, ADM)._validationError, true);
  assert.deepEqual(M.guardar(db, { cliente_id: 'k2', datos: { activo: false } }, ADM).cambiados, ['activo']);
  assert.equal(cat(db).length, 5);
});

test('E4-05 Plataformas cuelga del maestro: enlace por RUT, nombre del maestro y lo nuevo nace «Sin asignar»', () => {
  const db = db_();
  // Un cliente de Plataformas viejo, sin enlace y con otro nombre.
  agregarFila_(db, 'PLAT_CLIENTES', { cliente_id: 'PC-1', rut: '76546752-7', nombre: 'CONSTRUCTORA ANDES', nombre_norm: 'constructora andes', plataformas: '[]', estado: 'PENDIENTE', activo: true });
  assert.deepEqual(M.enlazarPlataformas(db), { enlazados: 1, creados: 0 });
  assert.deepEqual(M.enlazarPlataformas(db), { enlazados: 0, creados: 0 }, 'idempotente');
  const andes = P.getPlataformas(db, {}, ADM).clientes.find((c) => c.cliente_id === 'PC-1');
  assert.equal(andes.cat_cliente_id, 'k1');
  assert.equal(andes.nombre, 'Constructora Andes SpA', 'el nombre viene del maestro');
  // Importar HomePymes: lo que no está nace en el maestro como «Sin asignar».
  const r = P.importarLista(db, { fuente: 'HP', filas: [['Empresa', 'Rut'], ['Constructora Andes', '76546752-7'], ['Transportes Demo', '77.123.456-9'], ['Solo Nombre', '']] }, ADM);
  assert.equal(r._validationError, undefined, JSON.stringify(r));
  const nuevos = cat(db).filter((c) => c.estado === 'Sin asignar' && ['Transportes Demo', 'Solo Nombre'].indexOf(c.razon_social) !== -1);
  assert.equal(nuevos.length, 2);
  const reg = leerFilas_(db, 'PORTAL_REGISTRO', COLUMNAS.PORTAL_REGISTRO).filter((x) => x.accion === 'MAESTRO_NUEVO');
  assert.ok(reg.every((x) => /desde/.test(x.detalle)), 'queda de qué lista vino');
  assert.ok(P.getPlataformas(db, {}, ADM).clientes.every((c) => c.cat_cliente_id), 'todos enlazados');
  // Crear a mano en Plataformas también crea en el maestro.
  const m = P.guardarCliente(db, { nombre: 'Manual Demo', rut: '9.876.543-3' }, ADM);
  assert.equal(m.creado, true, JSON.stringify(m));
  assert.ok(cat(db).some((c) => c.razon_social === 'Manual Demo' && c.estado === 'Activo'));
  // Dónde aparece.
  const k1 = M.listar(db, {}, ADM).clientes.find((c) => c.cliente_id === 'k1');
  assert.deepEqual(k1.aparece, [{ modulo: 'Clientes y plataformas', n: 1 }]);
});

test('E4-06 acciones en el router y el prospecto del Podcast enlazado', () => {
  assert.equal(typeof ACCIONES.clientesMaestro, 'function');
  assert.equal(typeof ACCIONES.guardarClienteMaestro, 'function');
  assert.ok(COLUMNAS.PODCAST_PROSPECTOS.indexOf('cliente_id') !== -1);
});
