'use strict';

// Módulo Plataformas, etapa 2: practicantes — nota 1-7 con 40 % evaluaciones del material,
// 30 % tareas y 30 % evaluación de la encargada (decisión del dueño 08-12).
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const F = require('../logica/plataformasFormacion');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'PLAT_PRACTICAS', 'PLAT_TAREAS',
  'BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_INTENTOS', 'BIBLIOTECA_CERTIFICADOS', 'BIBLIOTECA_VERSIONES',
  'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], rol: 'ADM' };
const CONI = { email: 'coni@homepymes.cl', emails: ['coni@homepymes.cl'], rol: 'DEV' };
const APOYO = { email: 'hernan@homepymes.cl', emails: ['hernan@homepymes.cl'], rol: 'DEV' };
const PRA = { email: 'pia@homepymes.cl', emails: ['pia@homepymes.cl'], rol: 'DEV' };
const PRB = { email: 'beto@homepymes.cl', emails: ['beto@homepymes.cl'], rol: 'DEV' };
const GER = { email: 'gerente@homepymes.cl', emails: ['gerente@homepymes.cl'], rol: 'GERENCIA' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  // Dos videos con evaluación, para todos; uno obligatorio.
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm1', codigo: 'RLD-06', empresa: 'RLD', titulo: 'Tut 1', estado: 'VIGENTE', activa: true, obligatorio: true, acceso_modo: 'todos' });
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm2', codigo: 'RLD-08', empresa: 'RLD', titulo: 'Tut 2', estado: 'VIGENTE', activa: true, obligatorio: false, acceso_modo: 'todos' });
  P.guardarEquipo(db, { usuario_email: CONI.email, nombre: 'Coni', rol: 'ENCARGADA' }, ADM);
  P.guardarEquipo(db, { usuario_email: APOYO.email, nombre: 'Hernán', rol: 'APOYO' }, ADM);
  P.guardarEquipo(db, { usuario_email: PRA.email, nombre: 'Pía', rol: 'PRACTICANTE' }, ADM);
  P.guardarEquipo(db, { usuario_email: PRB.email, nombre: 'Beto', rol: 'PRACTICANTE' }, ADM);
  return db;
}

test('nota desde porcentaje: escala chilena al 60 %', () => {
  assert.equal(F.notaDePct_(0), 1);
  assert.equal(F.notaDePct_(60), 4);
  assert.equal(F.notaDePct_(80), 5.5);
  assert.equal(F.notaDePct_(100), 7);
});

test('nota final 40/30/30; parcial si falta una parte', () => {
  assert.deepEqual(F.notaFinal_(7, 5, 6), { valor: 6.1, parcial: false, aprobado: true });
  assert.equal(F.notaFinal_(null, 5, null).valor, 5);
  assert.equal(F.notaFinal_(null, 5, null).parcial, true);
  assert.equal(F.notaFinal_(null, null, null).valor, null);
  assert.equal(F.notaFinal_(3, 3, 4).aprobado, false);
});

test('quién ve: encargada, apoyo y gerencia ven a todos; la practicante solo a sí misma', () => {
  const db = db_();
  assert.equal(F.getFormacion(db, {}, { email: 'otro@x.cl', emails: ['otro@x.cl'], rol: 'DEV' })._forbidden, true);
  assert.equal(F.getFormacion(db, {}, CONI).practicantes.length, 2);
  assert.equal(F.getFormacion(db, {}, CONI).acceso.evalua, true);
  assert.equal(F.getFormacion(db, {}, APOYO).acceso.evalua, false);
  assert.equal(F.getFormacion(db, {}, GER).practicantes.length, 2);
  const mia = F.getFormacion(db, {}, PRA);
  assert.equal(mia.practicantes.length, 1);
  assert.equal(mia.practicantes[0].email, PRA.email);
  assert.equal(mia.equipo.length, 0);
  assert.equal(F.getFormacion(db, {}, CONI).equipo.length, 2, 'encargada y apoyo, sin practicantes');
});

test('flujo completo: evaluaciones + tareas + criterios → cerrar congela la nota', () => {
  const db = db_();
  // Rindió RLD-06 dos veces (mejor 100 %) y no rindió RLD-08.
  agregarFila_(db, 'BIBLIOTECA_INTENTOS', { intento_id: 'i1', codigo: 'RLD-06', material_id: 'm1', usuario_email: PRA.email, fecha: '2027-01-05T10:00:00Z', pct: 60, aprobado: 'FALSE' });
  agregarFila_(db, 'BIBLIOTECA_INTENTOS', { intento_id: 'i2', codigo: 'RLD-06', material_id: 'm1', usuario_email: PRA.email, fecha: '2027-01-05T11:00:00Z', pct: 100, aprobado: 'TRUE' });
  // 17-12 (U1): la inducción cuenta lo confirmado («Lo vi completo»).
  agregarFila_(db, 'BIBLIOTECA_VISTAS', { vista_id: 'v1', material_id: 'm1', usuario_email: PRA.email, fecha: '2027-01-05', nivel: 'CONFIRMADO' });

  // Solo la encargada crea tareas; la practicante no.
  assert.equal(F.guardarTarea(db, { email: PRA.email, titulo: 'X' }, PRA)._forbidden, true);
  assert.equal(F.guardarTarea(db, { email: PRA.email, titulo: 'X' }, APOYO)._forbidden, true);
  assert.equal(F.guardarTarea(db, { email: PRA.email, titulo: '' }, CONI)._validationError, true);
  assert.equal(F.guardarTarea(db, { email: 'nadie@x.cl', titulo: 'X' }, CONI)._validationError, true);
  const t = F.guardarTarea(db, { email: PRA.email, titulo: 'Cargar 5 clientes', fecha_limite: '2027-01-08' }, CONI);
  assert.ok(t.tarea_id);
  // La practicante entrega; no puede calificarse.
  assert.equal(F.guardarTarea(db, { tarea_id: t.tarea_id, nota: 7 }, PRA)._forbidden, true);
  assert.equal(F.guardarTarea(db, { tarea_id: t.tarea_id, entregar: true, entrega: 'Listo' }, PRB)._forbidden, true, 'otra practicante no');
  assert.equal(F.guardarTarea(db, { tarea_id: t.tarea_id, entregar: true, entrega: 'Listo, los 5' }, PRA).ok, true);
  assert.equal(F.guardarTarea(db, { tarea_id: t.tarea_id, nota: 8 }, CONI)._validationError, true);
  assert.equal(F.guardarTarea(db, { tarea_id: t.tarea_id, nota: '6,0', comentario: 'Bien' }, CONI).ok, true);

  let ficha = F.getFormacion(db, {}, CONI).practicantes.find((p) => p.email === PRA.email);
  assert.equal(ficha.evaluaciones.asignadas, 2);
  assert.equal(ficha.evaluaciones.rendidas, 1);
  assert.equal(ficha.notas.evaluaciones, 7, 'mejor intento 100 %');
  assert.equal(ficha.notas.evaluaciones_cierre, 4, 'lo no rendido cuenta 1,0 al cerrar: (7+1)/2');
  assert.equal(ficha.induccion.pct, 100);
  assert.equal(ficha.tareas[0].estado, 'REVISADA');
  assert.equal(ficha.nota.parcial, true);

  // Cerrar exige los 5 criterios.
  assert.equal(F.cerrarPractica(db, { email: PRA.email }, CONI)._validationError, true);
  assert.equal(F.guardarPractica(db, { email: PRA.email, criterios: { responsabilidad: 9 } }, CONI)._validationError, true);
  assert.equal(F.guardarPractica(db, { email: PRA.email, institucion: 'INACAP', fecha_inicio: '2027-01-04', fecha_termino: '2027-01-02' }, CONI)._validationError, true);
  assert.equal(F.guardarPractica(db, { email: PRA.email, institucion: 'INACAP', fecha_inicio: '2027-01-04', fecha_termino: '2027-03-01',
    criterios: { responsabilidad: 6, plataformas: 6, clientes: 6, equipo: 6, iniciativa: 6 }, comentario: 'Buen trabajo' }, CONI).ok, true);
  assert.equal(F.guardarPractica(db, { email: PRA.email, institucion: 'Otra' }, APOYO)._forbidden, true);

  // La practicante no ve los criterios hasta el cierre.
  const propia = F.getFormacion(db, {}, PRA).practicantes[0];
  assert.deepEqual(propia.practica.criterios, {});
  assert.equal(propia.notas.encargada, null);

  const c = F.cerrarPractica(db, { email: PRA.email }, CONI);
  // 0,4·4 + 0,3·6 + 0,3·6 = 5,2
  assert.equal(c.nota, 5.2);
  assert.equal(c.aprobado, true);
  ficha = F.getFormacion(db, {}, PRA).practicantes[0];
  assert.equal(ficha.nota.valor, 5.2);
  assert.equal(ficha.nota.congelada, true);
  assert.equal(ficha.practica.comentario, 'Buen trabajo');
  assert.equal(ficha.notas.evaluaciones, 4, 'cerrada: la parte congelada, no la de hoy');
  assert.equal(ficha.notas.encargada, 6);
  // Cerrada: no se cambia; reabrir solo quien administra.
  assert.equal(F.guardarPractica(db, { email: PRA.email, comentario: 'x' }, CONI)._validationError, true);
  assert.equal(F.guardarTarea(db, { email: PRA.email, titulo: 'Otra' }, CONI)._validationError, true);
  assert.equal(F.cerrarPractica(db, { email: PRA.email, reabrir: true }, CONI)._forbidden, true);
  assert.equal(F.cerrarPractica(db, { email: PRA.email, reabrir: true }, ADM).ok, true);
  assert.equal(F.getFormacion(db, {}, CONI).practicantes.find((p) => p.email === PRA.email).practica.estado, 'EN_CURSO');
});

test('router: las cuatro acciones existen', () => {
  ['getFormacionPlataformas', 'guardarPracticaPlataformas', 'guardarTareaPlataformas', 'cerrarPracticaPlataformas']
    .forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});
