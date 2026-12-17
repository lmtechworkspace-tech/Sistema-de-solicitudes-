'use strict';

/**
 * E3 «Reuniones: un solo lugar» (aprobada 17-12-2026, todas A):
 *  - listarReunionesTodas junta minutas y semanales con los permisos de cada fuente;
 *  - cada acuerdo de minuta se puede medir en Cumplimiento (enlazado, sin duplicar);
 *  - Cumplimiento › Reuniones enlaza de vuelta a la minuta;
 *  - la reunión semanal es una minuta «Semanal» con su agenda automática, y la
 *    pantalla antigua queda de solo lectura;
 *  - Reuniones aparece en la grilla de Personas y accesos.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/cumplimientoJefaturas');
const Minutas = require('../logica/minutas');
const RC = require('../logica/reunionCoordinacion');
const Reuniones = require('../logica/reuniones');
const { ACCIONES } = require('../server/router');

const DIRECTOR = 'director@homepymes.cl';
const ADMIN = 'luis@homepymes.cl';
const LIS = 'lisseth@homepymes.cl';
const ANA = 'ana@homepymes.cl';
const OTRO = 'otro@homepymes.cl';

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
  [[DIRECTOR, 'Rogelio'], [ADMIN, 'Luis'], [LIS, 'Lisseth'], [ANA, 'Ana'], [OTRO, 'Otro']].forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  C._fijarReloj(enChile('2026-12-14T10:00:00'));
  assert.ok(!C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro-adm@homepymes.cl', 'ADM'))._forbidden);
  [[DIRECTOR, 'Rogelio', false, 0], [ADMIN, 'Luis', true, 1], [LIS, 'Lisseth', true, 2]]
    .forEach(([e, n, j, o]) => assert.ok(!C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: o }, ctx(ADMIN))._validationError));
  // Minuta con un acuerdo de Lisseth (está en Cumplimiento) y otro de Ana (no está).
  agregarFila_(db, 'MINUTAS', { minuta_id: 'M1', correlativo: 'MIN-2026-04', titulo: 'Coordinación de diciembre', fecha: '2026-12-11',
    participantes: [{ email: LIS, nombre: 'Lisseth' }], activa: true });
  agregarFila_(db, 'MINUTA_COMPROMISOS', { compromiso_id: 'K1', minuta_id: 'M1', numero: 1, texto: 'Enviar la cotización', responsables: [{ email: LIS }], fecha_limite: '2026-12-18', activa: true });
  agregarFila_(db, 'MINUTA_COMPROMISOS', { compromiso_id: 'K2', minuta_id: 'M1', numero: 2, texto: 'Ordenar la bodega', responsables: [{ email: ANA }], fecha_limite: '2026-12-19', activa: true });
  return db;
}
const ADM = () => ctx(ADMIN, 'ADM');

test.afterEach(() => C._fijarReloj(null));

test('E3-01 · la lista única trae la minuta a quien la gestiona y a quien participa; a nadie más', () => {
  assert.equal(typeof ACCIONES.listarReunionesTodas, 'function');
  const db = crearDb();
  const adm = Reuniones.listar(db, {}, ADM());
  const m = adm.reuniones.find((x) => x.tipo === 'minuta' && x.id === 'M1');
  assert.ok(m, 'el administrador ve la minuta');
  assert.equal(m.codigo, 'MIN-2026-04');
  assert.equal(m.abrir.modulo, 'reuniones');
  assert.equal(adm.puede_gestionar, true);
  assert.ok(Reuniones.listar(db, {}, ctx(LIS)).reuniones.some((x) => x.id === 'M1'), 'participa: la ve');
  assert.ok(!Reuniones.listar(db, {}, ctx(OTRO)).reuniones.some((x) => x.id === 'M1'), 'no participa: no la ve');
  assert.deepEqual(Reuniones.listar(db, {}, null).reuniones, []);
});

test('E3-02 · «Se mide en Cumplimiento»: entra enlazado una vez y la minuta lo muestra', () => {
  assert.equal(typeof ACCIONES.cmpMedirCompromisoMinuta, 'function');
  const db = crearDb();
  let v = Minutas.obtener(db, { minuta_id: 'M1' }, ADM());
  assert.equal(v.medicion.puede, true);
  assert.equal(v.medicion.compromisos.K1.medible, true);
  assert.equal(v.medicion.compromisos.K2.medible, false, 'Ana no está en el módulo');
  const r = conCorreos(() => C.medirCompromisoMinuta(db, { compromiso_id: 'K1' }, ADM()));
  assert.ok(r.codigo, r.message);
  const cmp = leerFilas_(db, 'CMP_COMPROMISOS', COLUMNAS.CMP_COMPROMISOS).filter((c) => c.relacionado_con === 'MINUTA:K1');
  assert.equal(cmp.length, 1);
  v = Minutas.obtener(db, { minuta_id: 'M1' }, ADM());
  assert.equal(v.medicion.compromisos.K1.codigo, r.codigo);
  const otraVez = conCorreos(() => C.medirCompromisoMinuta(db, { compromiso_id: 'K1' }, ADM()));
  assert.ok(otraVez._validationError, 'no se duplica');
  const ana = conCorreos(() => C.medirCompromisoMinuta(db, { compromiso_id: 'K2' }, ADM()));
  assert.ok(ana._validationError && /no está en el módulo/.test(ana.message));
  assert.ok(C.medirCompromisoMinuta(db, { compromiso_id: 'K1' }, ctx(LIS))._forbidden, 'solo el administrador del módulo');
});

test('E3-03 · Cumplimiento › Reuniones enlaza de vuelta a la minuta', () => {
  const db = crearDb();
  conCorreos(() => C.medirCompromisoMinuta(db, { compromiso_id: 'K1' }, ADM()));
  const g = C.reuniones(db, {}, ctx(ADMIN)).reuniones.find((x) => /MIN-2026-04/.test(x.nombre));
  assert.ok(g);
  assert.equal(g.minuta_id, 'M1');
});

test('E3-04 · la minuta «Semanal» arma su agenda, cierra la anterior y no se repite en la pantalla antigua', () => {
  assert.equal(typeof ACCIONES.crearMinutaSemanal, 'function');
  assert.equal(typeof ACCIONES.guardarPuntoSemanalMinuta, 'function');
  const db = crearDb();
  assert.ok(Minutas.crearSemanal(db, {}, ctx(LIS))._forbidden, 'una jefatura no la crea');
  // Una semanal antigua abierta, con un atraso.
  const vieja = RC.crear(db, { fecha: '2026-12-07' }, ADM());
  assert.ok(vieja.reunion);
  const s1 = Minutas.crearSemanal(db, { fecha: '2026-12-14' }, ADM());
  assert.ok(s1.minuta_id, s1.message);
  const rcs = leerFilas_(db, 'REUNIONES_COORD', COLUMNAS.REUNIONES_COORD);
  assert.equal(rcs.find((r) => r.reunion_id === vieja.reunion.reunion_id).estado, 'CERRADA', 'la anterior se cierra');
  const nueva = rcs.find((r) => r.minuta === 'MINUTA:' + s1.minuta_id);
  assert.ok(nueva && nueva.estado === 'ABIERTA');
  // La agenda se ve y se responde desde la minuta.
  agregarFila_(db, 'REUNION_COORD_ITEMS', { item_id: 'IT1', reunion_id: nueva.reunion_id, tipo: 'ATRASO', origen: 'ACTIVIDAD', ref_id: 'A1', titulo: 'Informe mensual',
    responsable_email: LIS, meta: '2026-12-10', dias: 4, activa: true });
  let v = Minutas.obtener(db, { minuta_id: s1.minuta_id }, ADM());
  assert.equal(v.semanal.reunion_id, nueva.reunion_id);
  assert.equal(v.semanal.puede, true);
  assert.equal(v.semanal.pendientes, 1);
  assert.equal(v.semanal.items[0].responsable, 'Lisseth');
  assert.ok(Minutas.guardarPuntoSemanal(db, { item_id: 'IT1', causa: 'SOBRECARGA' }, ctx(LIS))._forbidden);
  const g = Minutas.guardarPuntoSemanal(db, { item_id: 'IT1', causa: 'SOBRECARGA', como_se_cubre: 'Apoya Contabilidad', nueva_fecha: '2026-12-22' }, ADM());
  assert.equal(g.causa, 'SOBRECARGA');
  v = Minutas.obtener(db, { minuta_id: s1.minuta_id }, ADM());
  assert.equal(v.semanal.pendientes, 0);
  // Guardar otras secciones no borra el enlace a la agenda.
  assert.ok(!Minutas.guardar(db, { minuta_id: s1.minuta_id, secciones: { cierre: 'Fin' } }, ADM())._validationError);
  assert.ok(Minutas.obtener(db, { minuta_id: s1.minuta_id }, ADM()).semanal);
  // Pantalla antigua: solo lectura y sin la que vive en la minuta.
  const l = RC.listar(db, {}, ADM());
  assert.equal(l.puede_gestionar, false);
  assert.equal(l.solo_lectura, true);
  assert.ok(!l.reuniones.some((r) => r.reunion_id === nueva.reunion_id));
  assert.ok(l.reuniones.some((r) => r.reunion_id === vieja.reunion.reunion_id));
  // La lista única no la cuenta dos veces.
  const todas = Reuniones.listar(db, {}, ADM()).reuniones;
  assert.equal(todas.filter((x) => x.id === nueva.reunion_id).length, 0);
  assert.equal(todas.filter((x) => x.id === s1.minuta_id).length, 1);
  // Una segunda semanal cierra la primera: sus causas cuentan en «Por qué no se cumple».
  const s2 = Minutas.crearSemanal(db, { fecha: '2026-12-21' }, ADM());
  assert.ok(s2.minuta_id);
  assert.equal(Minutas.obtener(db, { minuta_id: s1.minuta_id }, ADM()).semanal.abierta, false);
  assert.equal(RC.listar(db, {}, ADM()).estadistica.total, 1);
});

test('E3-05 · Reuniones está en la grilla de Personas y accesos, para todos', () => {
  const P = require('../logica/personasAccesos');
  assert.ok(P.MODULOS.some((m) => m.id === 'reuniones'));
  assert.ok(P.COMUNES.indexOf('reuniones') !== -1);
});
