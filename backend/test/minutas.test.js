'use strict';

/**
 * Minutas de reunión (Calidad › Reuniones › Minutas): compromisos que son
 * tareas reales y se marcan solos, nombres libres marcados a mano, «por
 * definir» sin tarea hasta tener fecha, permisos e importación.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/minutas');

const SGC = { email: 'luis@homepymes.cl', rol: 'DEV', modulos: [] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const ANA = 'ana@homepymes.cl';

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'SGC_ROLES', { rol_id: 'R1', usuario_email: SGC.email, rol_sgc: 'ENCARGADO_SGC', activo: true });
  [[ANA, 'Ana Pérez'], [SGC.email, 'Luis Cesar'], [OTRA.email, 'Otra Persona']].forEach(([e, n], i) => agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true }));
  return db;
}
function actividad(db, id) { return leerFilas_(db, 'ACTIVIDADES', COLUMNAS.ACTIVIDADES).find((a) => a.actividad_id === id); }

test('crear: correlativo MIN-AAAA-NN y solo quien gestiona', () => {
  const db = crearDb();
  assert.ok(M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01' }, OTRA)._forbidden);
  assert.ok(M.crear(db, { fecha: '2026-12-01' }, SGC)._validationError);
  const a = M.crear(db, { titulo: 'Cierre de año', fecha: '2026-12-01' }, SGC);
  const b = M.crear(db, { titulo: 'Otra', fecha: '2026-12-04' }, SGC);
  assert.equal(a.correlativo, 'MIN-2026-01');
  assert.equal(b.correlativo, 'MIN-2026-02');
  const v = M.obtener(db, { minuta_id: a.minuta_id }, SGC);
  assert.equal(v.sesiones.length, 1, 'sin sesiones se crea la reunión base');
});

test('compromiso con cuenta y fecha → tarea en Mi trabajo; al terminarla la minuta lo marca hecho con su fecha', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre de año', fecha: '2026-12-01' }, SGC);
  const g = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Enviar matriz', responsables: [{ email: ANA }, { nombre: 'Valeria' }], fecha_limite: '2026-12-10' }, SGC);
  assert.ok(g.actividad_id, g.aviso);
  const a = actividad(db, g.actividad_id);
  assert.equal(a.responsable_email, ANA);
  assert.equal(a.sgc_origen_tipo, 'MINUTA');
  assert.match(a.descripcion, /Junto con: Valeria/);
  let v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v.compromisos[0].estado, 'PENDIENTE');
  assert.ok(M.marcarCompromiso(db, { compromiso_id: g.compromiso_id, hecho: true }, SGC)._validationError, 'con tarea no se marca a mano');
  actualizarFilaPorId_(db, 'ACTIVIDADES', 'actividad_id', g.actividad_id, { estado: 'TERMINADA', fecha_terminada: '2026-12-08T15:00:00.000Z' });
  v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v.compromisos[0].estado, 'HECHO');
  assert.equal(v.compromisos[0].hecho_en, '2026-12-08');
  assert.equal(v.avance.pct, 100);
  // La fecha de un compromiso con tarea se cambia en la tarea.
  const r = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, compromiso_id: g.compromiso_id, fecha_limite: '2026-12-20' }, SGC);
  assert.equal(r.campo, 'fecha_limite');
});

test('sin cuenta: se marca a mano; por definir: tarea recién al poner fecha', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01' }, SGC);
  const libre = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Revisar contrato', responsables: ['Diego'], fecha_limite: '2026-12-03' }, SGC);
  assert.equal(libre.actividad_id, '');
  assert.match(libre.aviso, /no tiene cuenta/);
  const pd = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Definir tramos', responsables: [{ email: ANA }], plazo_texto: 'Por definir' }, SGC);
  assert.equal(pd.actividad_id, '');
  assert.match(pd.aviso, /Sin fecha/);
  const v0 = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v0.avance.sin_fecha, 1);
  const pd2 = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, compromiso_id: pd.compromiso_id, fecha_limite: '2027-01-15' }, SGC);
  assert.ok(pd2.actividad_id, 'al ponerle fecha nace la tarea');
  M.marcarCompromiso(db, { compromiso_id: libre.compromiso_id, hecho: true, fecha: '2026-12-02' }, SGC);
  const v = M.obtener(db, { minuta_id: m.minuta_id, }, SGC);
  const c = v.compromisos.find((x) => x.compromiso_id === libre.compromiso_id);
  assert.equal(c.estado, 'HECHO');
  assert.equal(c.hecho_en, '2026-12-02');
  assert.deepEqual(v.sin_cuenta.map((s) => s.nombre), ['Diego']);
});

test('vencido y permisos de lectura: quien tiene un compromiso ve esa minuta, nadie más sin rol', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01' }, SGC);
  await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Algo atrasado', responsables: ['Externo'], fecha_limite: '2020-01-01' }, SGC);
  const v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v.compromisos[0].vencido, true);
  assert.ok(M.obtener(db, { minuta_id: m.minuta_id }, { email: ANA, rol: 'DEV' })._forbidden);
  await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'De Ana', responsables: [{ email: ANA }], fecha_limite: '2027-01-10' }, SGC);
  const deAna = M.obtener(db, { minuta_id: m.minuta_id }, { email: ANA, rol: 'DEV' });
  assert.equal(deAna.puede_gestionar, false);
  assert.equal(M.listar(db, {}, { email: ANA, rol: 'DEV' }).minutas.length, 1);
});

test('conectar personas: el nombre libre pasa a su cuenta y nace la tarea', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01', participantes: [{ nombre: 'Ana' }] }, SGC);
  await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Matriz', responsables: ['Ana'], fecha_limite: '2027-01-10' }, SGC);
  const v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.deepEqual(v.sin_cuenta, [{ nombre: 'Ana', sugerido: ANA }]);
  const r = await M.vincularPersonas(db, { minuta_id: m.minuta_id, mapa: { Ana: ANA } }, SGC);
  assert.equal(r.tareas_creadas, 1);
  const v2 = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v2.sin_cuenta.length, 0);
  assert.ok(v2.compromisos[0].actividad_id);
  assert.equal(v2.participantes[0].nombre, 'Ana Pérez');
});

test('importar una minuta completa con sesiones, temas y compromisos', async () => {
  const db = crearDb();
  const r = await M.importar(db, {
    minuta: { titulo: 'Cierre de año 2026', fecha: '2026-11-27', participantes: [{ nombre: 'Luis', email: SGC.email }],
      sesiones: [{ sesion_id: 's1', fecha: '2026-11-27', titulo: 'Reunión' }, { sesion_id: 's2', fecha: '2026-12-04', titulo: 'Seguimiento' }],
      temas: [{ sesion_id: 's1', titulo: 'Tema 1', cuerpo: '- uno\n- dos' }, { sesion_id: 's2', titulo: 'Tema 2' }] },
    compromisos: [
      { numero: 1, texto: 'Uno', responsables: [{ email: ANA }], fecha_limite: '2026-12-15', sesion_id: 's1' },
      { numero: 2, texto: 'Dos', responsables: ['Valeria'], plazo_texto: 'Por definir', sesion: 1 },
      { numero: 3, texto: 'Tres', responsables: ['Diego'], fecha_limite: '2026-12-01', en_curso: true }
    ]
  }, SGC);
  assert.equal(r.compromisos, 3);
  assert.equal(r.tareas_creadas, 1);
  const v = M.obtener(db, { minuta_id: r.minuta_id }, SGC);
  assert.equal(v.temas.length, 2);
  assert.equal(v.compromisos[1].sesion_id, 's2');
  assert.equal(v.compromisos[2].estado, 'EN_CURSO');
  assert.deepEqual(v.compromisos.map((c) => c.numero), [1, 2, 3]);
});
