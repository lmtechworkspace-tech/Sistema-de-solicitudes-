'use strict';

/**
 * E2 «Una sola lista de tareas» (aprobada 16-12-2026, todas A):
 *  - getMiTrabajoOtros junta lo mío que vive fuera de ACTIVIDADES (compromisos
 *    de Cumplimiento, formación de Plataformas, pedidos a mi cargo);
 *  - la tarea de minuta que ya se llevó a Cumplimiento se oculta (una sola vez);
 *  - cerrar en Cumplimiento cierra la tarea de la minuta y objetar la reabre;
 *  - el proceso diario pone al día los enlaces que ya existían;
 *  - Inicio pide el mismo bloque.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/cumplimientoJefaturas');
const O = require('../logica/miTrabajoOtros');
const { ACCIONES } = require('../server/router');

const DIRECTOR = 'director@homepymes.cl';
const ADMIN = 'luis@homepymes.cl';
const LIS = 'lisseth@homepymes.cl';
const ANA = 'ana@homepymes.cl';

function ctx(email, rol) { return { email, emails: [email], rol: rol || 'DEV', modulos: [] }; }
function enChile(fechaHora) { return () => new Date(fechaHora + '-03:00'); }

function conCorreos(fn) {
  const N = require('../logica/notificaciones');
  const original = N.enviarCorreoModulo;
  N.enviarCorreoModulo = () => Promise.resolve({ enviado: true });
  try { return fn(); } finally { N.enviarCorreoModulo = original; }
}

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[DIRECTOR, 'Rogelio'], [ADMIN, 'Luis'], [LIS, 'Lisseth'], [ANA, 'Ana']].forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  agregarFila_(db, 'JEFATURAS', { jefatura_id: 'J1', jefe_email: LIS, subordinado_email: ANA, activo: true });
  C._fijarReloj(enChile('2026-12-14T10:00:00'));
  assert.ok(!C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro-adm@homepymes.cl', 'ADM'))._forbidden);
  [[DIRECTOR, 'Rogelio', false, 0], [ADMIN, 'Luis', true, 1], [LIS, 'Lisseth', true, 2], [ANA, 'Ana', false, 9]]
    .forEach(([e, n, j, o]) => assert.ok(!C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: o }, ctx(ADMIN))._validationError));
  return db;
}
function actividad(db, id) { return leerFilas_(db, 'ACTIVIDADES', COLUMNAS.ACTIVIDADES).find((a) => a.actividad_id === id); }
function compromisoMinuta(db, id) { return leerFilas_(db, 'MINUTA_COMPROMISOS', COLUMNAS.MINUTA_COMPROMISOS).find((a) => a.compromiso_id === id); }

// Minuta con dos acuerdos de Lisseth: K1 ya tiene su tarea en Mi trabajo (ACT1); K2 no tiene tarea.
function sembrarMinuta(db) {
  agregarFila_(db, 'MINUTAS', { minuta_id: 'M1', correlativo: 'MIN-2026-04', titulo: 'Reunión semanal', fecha: '2026-12-11', activa: true });
  agregarFila_(db, 'ACTIVIDADES', { actividad_id: 'ACT1', titulo: 'Enviar la cotización', responsable_email: LIS, estado: 'EN_CURSO', fecha_compromiso: '2026-12-18', activa: true, sgc_origen_tipo: 'MINUTA', sgc_origen_id: 'M1' });
  agregarFila_(db, 'MINUTA_COMPROMISOS', { compromiso_id: 'K1', minuta_id: 'M1', numero: 1, texto: 'Enviar la cotización', responsables: [{ email: LIS }], fecha_limite: '2026-12-18', actividad_id: 'ACT1', activa: true });
  agregarFila_(db, 'MINUTA_COMPROMISOS', { compromiso_id: 'K2', minuta_id: 'M1', numero: 2, texto: 'Ordenar la bodega', responsables: [{ email: LIS }], fecha_limite: '2026-12-19', activa: true });
  const r = conCorreos(() => C.traerMinuta(db, { minuta_id: 'M1' }, ctx(ADMIN)));
  assert.equal(r.creadas.length, 2);
  const cmp = leerFilas_(db, 'CMP_COMPROMISOS', COLUMNAS.CMP_COMPROMISOS);
  return { k1: cmp.find((c) => c.relacionado_con === 'MINUTA:K1'), k2: cmp.find((c) => c.relacionado_con === 'MINUTA:K2') };
}

test.afterEach(() => C._fijarReloj(null));

test('E2-01 · junta compromisos, formación y pedidos de la persona, y nada de otros', () => {
  assert.equal(typeof ACCIONES.getMiTrabajoOtros, 'function');
  const db = crearDb();
  const c = conCorreos(() => C.crearCompromiso(db, { texto: 'Enviar la matriz firmada', responsables: [LIS], fecha_limite: '2026-12-18' }, ctx(ADMIN)));
  assert.ok(c.compromiso_id, c.message);
  conCorreos(() => C.crearCompromiso(db, { texto: 'De Ana', responsables: [ANA], fecha_limite: '2026-12-18' }, ctx(ADMIN)));
  agregarFila_(db, 'PLAT_TAREAS', { tarea_id: 'PT1', usuario_email: LIS, titulo: 'Leer el manual', fecha_limite: '2026-12-20', estado: 'PENDIENTE', activo: true });
  agregarFila_(db, 'PLAT_TAREAS', { tarea_id: 'PT2', usuario_email: LIS, titulo: 'Ya entregada', estado: 'ENTREGADA', activo: true });
  agregarFila_(db, 'PLAT_TAREAS', { tarea_id: 'PT3', usuario_email: ANA, titulo: 'De Ana', estado: 'PENDIENTE', activo: true });
  const manana = new Date(Date.now() + 26 * 3600e3).toISOString();
  agregarFila_(db, 'PLAT_PEDIDOS', { pedido_id: 'PD1', numero: 7, titulo: 'Alta de usuario', cliente_nombre: 'Cliente Demo', responsable_email: LIS, estado: 'ASIGNADO', vence_respuesta: manana, creado_en: new Date().toISOString(), activo: true });
  agregarFila_(db, 'PLAT_PEDIDOS', { pedido_id: 'PD2', numero: 8, titulo: 'Cerrado', responsable_email: LIS, estado: 'CERRADO', activo: true });
  const r = O.listar(db, {}, ctx(LIS));
  assert.deepEqual(r.fallas, []);
  assert.deepEqual(r.items.map((x) => x.origen + ':' + x.titulo).sort(),
    ['cumplimiento:Enviar la matriz firmada', 'formacion:Leer el manual', 'pedido:Alta de usuario']);
  const ped = r.items.find((x) => x.origen === 'pedido');
  assert.equal(ped.codigo, 'P-7');
  assert.equal(ped.detalle, 'Cliente Demo');
  assert.ok(ped.nota, 'el pedido trae el texto de su plazo');
  assert.deepEqual(r.items.find((x) => x.origen === 'cumplimiento').ir, { modulo: 'cumplimiento_jefaturas' });
  assert.deepEqual(O.listar(db, {}, {}).items, [], 'sin sesión no hay nada');
});

test('E2-02 · la tarea de minuta llevada a Cumplimiento se ve una sola vez', () => {
  const db = crearDb();
  const { k1 } = sembrarMinuta(db);
  assert.deepEqual(O.listar(db, {}, ctx(LIS)).ocultar_actividades, ['ACT1']);
  // Si el compromiso se anula, la tarea de la minuta vuelve a verse.
  assert.ok(!C.anularCompromiso(db, { compromiso_id: k1.compromiso_id, motivo: 'Ya no corresponde' }, ctx(DIRECTOR))._validationError);
  assert.deepEqual(O.listar(db, {}, ctx(LIS)).ocultar_actividades, []);
});

test('E2-03 · cerrar en Cumplimiento cierra la tarea de la minuta; objetar la reabre', () => {
  const db = crearDb();
  const { k1, k2 } = sembrarMinuta(db);
  const ev = { comentario: 'Enviada por correo al cliente', enlace: 'https://mail.google.com/x' };
  const r1 = C.cerrarCompromiso(db, { compromiso_id: k1.compromiso_id, evidencia: ev }, ctx(LIS));
  assert.equal(r1.estado, 'cumplido_a_tiempo', r1.message);
  assert.equal(actividad(db, 'ACT1').estado, 'TERMINADA');
  // Sin tarea (K2): se marca hecho el acuerdo de la minuta.
  C.cerrarCompromiso(db, { compromiso_id: k2.compromiso_id, evidencia: ev }, ctx(LIS));
  assert.equal(String(compromisoMinuta(db, 'K2').hecho_en).slice(0, 10), '2026-12-14');
  // Lo de una jefatura lo objeta el Director: la tarea vuelve a quedar abierta.
  const o = C.objetarCierre(db, { compromiso_id: k1.compromiso_id, motivo: 'No se adjuntó el correo' }, ctx(DIRECTOR));
  assert.ok(!o._forbidden && !o._validationError, o.message);
  assert.equal(actividad(db, 'ACT1').estado, 'EN_CURSO');
  C.objetarCierre(db, { compromiso_id: k2.compromiso_id, motivo: 'Falta la foto' }, ctx(DIRECTOR));
  assert.equal(compromisoMinuta(db, 'K2').hecho_en, '');
  const eventos = leerFilas_(db, 'ACTIVIDADES_BITACORA', COLUMNAS.ACTIVIDADES_BITACORA).filter((b) => b.actividad_id === 'ACT1');
  assert.equal(eventos.length, 2, 'la tarea deja escrito por qué se cerró y se reabrió');
});

test('E2-04 · el proceso diario pone al día los acuerdos traídos antes del enlace', () => {
  const db = crearDb();
  const { k1 } = sembrarMinuta(db);
  // Simula un cierre hecho antes de E2: el compromiso cerrado y la tarea de la minuta abierta.
  C.cerrarCompromiso(db, { compromiso_id: k1.compromiso_id, evidencia: { comentario: 'Listo', enlace: 'https://drive.google.com/x' } }, ctx(LIS));
  require('../db/sqliteRepo').actualizarFilaPorId_(db, 'ACTIVIDADES', 'actividad_id', 'ACT1', { estado: 'EN_CURSO', fecha_terminada: '' });
  const p = C.procesoDiario(db, enChile('2026-12-15T08:00:00')());
  assert.equal(p.minutas_enlazadas, 1);
  assert.equal(actividad(db, 'ACT1').estado, 'TERMINADA');
  assert.equal(C.procesoDiario(db, enChile('2026-12-15T08:05:00')()).minutas_enlazadas, 0, 'repetirlo no hace nada');
});

test('E2-05 · Inicio pide el mismo bloque', () => {
  const db = crearDb();
  conCorreos(() => C.crearCompromiso(db, { texto: 'Enviar la matriz firmada', responsables: [LIS], fecha_limite: '2026-12-18' }, ctx(ADMIN)));
  const r = require('../logica/inicio').getResumen(db, { bloques: ['mi_trabajo_otros'] }, ctx(LIS));
  assert.equal(r.bloques.mi_trabajo_otros.ok, true);
  assert.equal(r.bloques.mi_trabajo_otros.data.items.length, 1);
});
