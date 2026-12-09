'use strict';

// Módulo Plataformas: formación del equipo (ruta por persona y sesiones internas con nota).
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const EQ = require('../logica/plataformasEquipo');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_RUTAS', 'PLAT_SESIONES', 'BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VISTAS',
  'BIBLIOTECA_INTENTOS', 'CAT_CLIENTES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], rol: 'ADM' };
const CONI = { email: 'coni@homepymes.cl', emails: ['coni@homepymes.cl'], rol: 'DEV' };
const PIA = { email: 'pia@homepymes.cl', emails: ['pia@homepymes.cl'], rol: 'DEV' };
const LIS = { email: 'lis@homepymes.cl', emails: ['lis@homepymes.cl'], rol: 'DEV' };
const GER = { email: 'gerente@homepymes.cl', emails: ['gerente@homepymes.cl'], rol: 'GERENCIA' };
const OTRO = { email: 'otro@homepymes.cl', emails: ['otro@homepymes.cl'], rol: 'DEV' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  [['GDE-01', 'Ingreso', 'GDE'], ['GDE-02', 'Asistencia', 'GDE'], ['RLD-06', 'Charla AST', 'RLD'], ['GDE-99', 'Viejo', 'GDE', 'RETIRADO']].forEach(([c, t, e, est], i) =>
    agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm' + i, codigo: c, titulo: t, empresa: e, estado: est || 'VIGENTE', activa: true }));
  P.guardarEquipo(db, { usuario_email: CONI.email, nombre: 'Coni', rol: 'ENCARGADA' }, ADM);
  P.guardarEquipo(db, { usuario_email: PIA.email, nombre: 'Pía', rol: 'PRACTICANTE' }, ADM);
  P.guardarEquipo(db, { usuario_email: LIS.email, nombre: 'Lis', rol: 'APOYO' }, ADM);
  return db;
}

test('acceso: la encargada arma; cada uno ve lo suyo; apoyo y gerencia ven todo; fuera del equipo no entra', () => {
  const db = db_();
  assert.equal(EQ.getEquipoFormacion(db, {}, OTRO)._forbidden, true);
  assert.deepEqual(EQ.getEquipoFormacion(db, {}, PIA).personas.map((p) => p.nombre), ['Pía']);
  assert.equal(EQ.getEquipoFormacion(db, {}, PIA).acceso.edita, false);
  assert.equal(EQ.getEquipoFormacion(db, {}, LIS).personas.length, 3);
  assert.equal(EQ.getEquipoFormacion(db, {}, GER).personas.length, 3);
  assert.equal(EQ.getEquipoFormacion(db, {}, CONI).acceso.edita, true);
  assert.equal(EQ.guardarRuta(db, { usuario_email: PIA.email, codigos: ['GDE-01'] }, PIA)._forbidden, true);
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-05', tema: 'X' }, LIS)._forbidden, true);
});

test('ruta: valida códigos, quita duplicados y el avance sale de lo visto y lo evaluado', () => {
  const db = db_();
  assert.equal(EQ.guardarRuta(db, { usuario_email: OTRO.email, codigos: ['GDE-01'] }, CONI)._validationError, true);
  assert.match(EQ.guardarRuta(db, { usuario_email: PIA.email, codigos: ['GDE-01', 'NO-EXISTE', 'GDE-99'] }, CONI).message, /NO-EXISTE, GDE-99/);
  assert.equal(EQ.guardarRuta(db, { usuario_email: PIA.email, codigos: ['gde-01', 'RLD-06', 'GDE-01', 'GDE-02'] }, CONI).total, 3);
  agregarFila_(db, 'BIBLIOTECA_VISTAS', { vista_id: 'v1', codigo: 'GDE-01', usuario_email: PIA.email, fecha: '2026-12-20T10:00:00Z' });
  agregarFila_(db, 'BIBLIOTECA_VISTAS', { vista_id: 'v2', codigo: 'GDE-02', usuario_email: CONI.email, fecha: '2026-12-20T10:00:00Z' });
  agregarFila_(db, 'BIBLIOTECA_INTENTOS', { intento_id: 'i1', codigo: 'GDE-01', usuario_email: PIA.email, pct: 60, aprobado: false });
  agregarFila_(db, 'BIBLIOTECA_INTENTOS', { intento_id: 'i2', codigo: 'GDE-01', usuario_email: PIA.email, pct: 90, aprobado: true });
  const r = EQ.getEquipoFormacion(db, {}, PIA).personas[0].ruta;
  assert.deepEqual(r.codigos, ['GDE-01', 'RLD-06', 'GDE-02'], 'conserva el orden');
  assert.deepEqual([r.total, r.vistos, r.pct], [3, 1, 33], 'lo que vio otra persona no cuenta');
  assert.deepEqual([r.items[0].evaluacion, r.items[0].aprobado], [90, true]);
  // Rehacer la ruta actualiza la misma fila.
  EQ.guardarRuta(db, { usuario_email: PIA.email, codigos: ['GDE-02'] }, ADM);
  assert.equal(require('../db/sqliteRepo').leerFilas_(db, 'PLAT_RUTAS', COLUMNAS.PLAT_RUTAS).length, 1);
});

test('sesiones: validaciones, nota solo al realizarse, promedio y anular', () => {
  const db = db_();
  assert.equal(EQ.guardarSesion(db, { usuario_email: OTRO.email, fecha: '2027-01-05', tema: 'X' }, CONI)._validationError, true);
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, tema: 'X' }, CONI)._validationError, true, 'sin fecha');
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-05' }, CONI)._validationError, true, 'sin tema');
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-05', tema: 'X', plataforma: 'NADA' }, CONI)._validationError, true);
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-05', tema: 'X', nota: '6' }, CONI)._validationError, true, 'nota sin realizar');
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-05', tema: 'X', estado: 'REALIZADA', nota: '8' }, CONI)._validationError, true);
  const s1 = EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-05', hora: '10:00', tema: 'GDE: ingreso', plataforma: 'GDE', instructor: 'Lisseth' }, CONI);
  EQ.guardarSesion(db, { sesion_id: s1.sesion_id, usuario_email: PIA.email, fecha: '2027-01-05', hora: '10:00', tema: 'GDE: ingreso', plataforma: 'GDE', instructor: 'Lisseth', estado: 'REALIZADA', nota: '6,5' }, CONI);
  EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-04', tema: 'Gestión Integral', plataforma: 'GI', estado: 'REALIZADA', nota: 5.5 }, CONI);
  const s3 = EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: '2027-01-08', tema: 'Para anular' }, CONI);
  let p = EQ.getEquipoFormacion(db, {}, CONI).personas.find((x) => x.usuario_email === PIA.email);
  assert.deepEqual(p.sesiones.map((s) => s.tema), ['Gestión Integral', 'GDE: ingreso', 'Para anular'], 'por fecha');
  assert.deepEqual([p.sesiones_realizadas, p.promedio_sesiones], [2, 6]);
  assert.equal(EQ.guardarSesion(db, { sesion_id: s3.sesion_id, anular: true }, CONI).ok, true);
  p = EQ.getEquipoFormacion(db, {}, CONI).personas.find((x) => x.usuario_email === PIA.email);
  assert.equal(p.sesiones.length, 2);
  assert.equal(EQ.guardarSesion(db, { sesion_id: 'nada', tema: 'x' }, CONI)._validationError, true);
});

test('router: las acciones de formación del equipo existen', () => {
  ['getEquipoFormacionPlataformas', 'guardarRutaPlataformas', 'guardarSesionPlataformas'].forEach((n) => assert.equal(typeof ACCIONES[n], 'function', n));
});
