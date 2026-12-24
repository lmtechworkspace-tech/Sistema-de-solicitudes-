'use strict';

/**
 * 23-12-2026 (dueño): cualquier módulo de la barra se puede dar o quitar a una
 * persona. Quitar cierra también las acciones en el servidor y nunca toca a
 * los demás; devolver deja todo como estaba.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { ejecutarAccion, ACCIONES } = require('../server/router');
const Sesiones = require('../logica/sesiones');
const Portal = require('../logica/portal');
const { OCULTABLES, duenos_ } = require('../logica/modulosOcultos');
const { MODULOS } = require('../logica/personasAccesos');

const ADM = 'admin@empresa.cl', ADM2 = 'admin2@empresa.cl', FELIPE = 'felipe@empresa.cl', GER = 'gerenta@empresa.cl', OTRA = 'otra@empresa.cl';

function db_() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  const vacio = Object.fromEntries(COLUMNAS.CUENTAS_PORTAL.map((c) => [c, '']));
  [[ADM, 'ADM', ['administracion', 'proyectos']], [ADM2, 'ADM', ['administracion']], [FELIPE, 'DEV', ['proyectos']], [GER, 'GERENCIA', ['proyectos']], [OTRA, 'DEV', ['oficina']]]
    .forEach(([e, rol, m]) => agregarFila_(db, 'CUENTAS_PORTAL', Object.assign({}, vacio, {
      cuenta_id: 'c-' + e, usuario: e.split('@')[0], nombre: e.split('@')[0], emails: JSON.stringify([e]), rol, modulos: JSON.stringify(m), activo: true, empresa_id: 'E1' })));
  require('../logica/migracionTrabajadores').getPanel(db, {}, { email: ADM, emails: [ADM], rol: 'ADM' }); // crea sus tablas
  return db;
}
const como = (db, email, action, data) => ejecutarAccion(db, action, Object.assign({ portal_token: Sesiones.crearSesion(db, 'c-' + email) }, data || {}), { ip: '10.0.0.1' });
const cambiar = (db, email, cambios) => como(db, ADM, 'guardarAccesosPersona', { cuenta_id: 'c-' + email, cambios });
const persona = async (db, email) => (await como(db, ADM, 'getPersonasAccesos')).body.data.personas.find((p) => p.emails[0] === email);
const cuenta = (db, email) => leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL).find((c) => c.cuenta_id === 'c-' + email);
const perfil = (db, email) => Portal.perfilPublico(cuenta(db, email), db);

test('la grilla trae todos los módulos de la barra, y todos se pueden quitar a quien los tiene', async () => {
  const db = db_();
  assert.deepEqual(MODULOS.map((m) => m.id).filter((m) => m !== 'administracion').sort(), OCULTABLES.slice().sort());
  for (const e of [FELIPE, GER, ADM]) {
    const p = await persona(db, e);
    Object.keys(p.accesos).filter((m) => m !== 'administracion' && p.accesos[m].n > 0)
      .forEach((m) => assert.ok(p.accesos[m].op.includes(0), e + ' · ' + m));
  }
});

test('dejar a una persona con un solo módulo: los demás no se ven ni responden, y nadie más cambia', async () => {
  const db = db_();
  const antesOtra = JSON.stringify((await persona(db, OTRA)).accesos);
  assert.equal((await como(db, FELIPE, 'getBiblioteca')).status, 200);
  const p = await persona(db, FELIPE);
  const r = await cambiar(db, FELIPE, Object.keys(p.accesos).filter((m) => m !== 'reuniones' && p.accesos[m].n > 0).map((m) => ({ modulo: m, nivel: 0 })));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = await persona(db, FELIPE);
  assert.deepEqual(Object.keys(d.accesos).filter((m) => d.accesos[m].n > 0), ['reuniones']);
  assert.equal((await como(db, FELIPE, 'getBiblioteca')).status, 403);
  assert.equal((await como(db, FELIPE, 'getFeedNovedades')).status, 403);
  assert.equal((await como(db, FELIPE, 'listarReunionesTodas')).status, 200);
  assert.equal((await como(db, FELIPE, 'getInicio', { bloques: ['mis_tareas'] })).status, 200, 'Inicio siempre');
  const pf = perfil(db, FELIPE);
  ['mi_trabajo', 'novedades', 'biblioteca'].forEach((m) => assert.ok(pf.modulos_ocultos.includes(m)));
  assert.equal(JSON.stringify((await persona(db, OTRA)).accesos), antesOtra);
  assert.equal((await como(db, OTRA, 'getBiblioteca')).status, 200);
});

test('devolver un módulo lo deja como estaba, con historial', async () => {
  const db = db_();
  await cambiar(db, FELIPE, [{ modulo: 'biblioteca', nivel: 0 }]);
  const r = await cambiar(db, FELIPE, [{ modulo: 'biblioteca', nivel: 1 }]);
  assert.equal(r.status, 200);
  assert.equal((await como(db, FELIPE, 'getBiblioteca')).status, 200);
  assert.equal(perfil(db, FELIPE).modulos_ocultos, undefined);
  const h = (await como(db, ADM, 'getHistorialAccesos', { cuenta_id: 'c-' + FELIPE })).body.data.cambios;
  assert.deepEqual(h.map((x) => x.nivel_antes + '>' + x.nivel_despues).sort(), ['0>1', '1>0']);
});

test('lo que da el tipo de cuenta también se quita: Checklist y Podcast a Gerencia', async () => {
  const db = db_();
  assert.equal((await como(db, GER, 'listarChecklists')).status, 200);
  const r = await cambiar(db, GER, [{ modulo: 'checklist', nivel: 0 }, { modulo: 'podcast', nivel: 0 }]);
  assert.equal(r.status, 200);
  assert.equal((await como(db, GER, 'listarChecklists')).status, 403);
  assert.equal((await como(db, GER, 'podcastDatos')).status, 403);
});

test('dar Dpto. de Plataformas, Control de trabajadores, Cumplimiento y Respaldo documental', async () => {
  const db = db_();
  assert.equal((await como(db, FELIPE, 'getDeptoPlataformas')).status, 403);
  const r = await cambiar(db, FELIPE, [{ modulo: 'depto_plataformas', nivel: 2 }, { modulo: 'control_trabajadores', nivel: 2 }, { modulo: 'cumplimiento_jefaturas', nivel: 1 }, { modulo: 'respaldo_documental', nivel: 2 }]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const p = await persona(db, FELIPE);
  assert.deepEqual(['depto_plataformas', 'control_trabajadores', 'cumplimiento_jefaturas', 'respaldo_documental'].map((m) => p.accesos[m].n), [2, 2, 1, 2]);
  const pf = perfil(db, FELIPE);
  assert.ok(pf.depto_plataformas && pf.control_trabajadores && pf.cumplimiento_jefaturas);
  assert.equal((await como(db, FELIPE, 'getDeptoPlataformas')).status, 200);
  assert.equal((await como(db, FELIPE, 'cmpInicio')).status, 200);
  // Quitar Cumplimiento cierra el módulo, pero no borra a la persona de la medición.
  await cambiar(db, FELIPE, [{ modulo: 'cumplimiento_jefaturas', nivel: 0 }]);
  assert.equal((await como(db, FELIPE, 'cmpInicio')).status, 403);
  assert.equal(leerFilas_(db, 'CMP_PERSONAS', COLUMNAS.CMP_PERSONAS).filter((x) => x.persona_email === FELIPE).length, 1);
  // Devolverlo a otro nivel cambia el nivel.
  await cambiar(db, FELIPE, [{ modulo: 'cumplimiento_jefaturas', nivel: 2 }]);
  assert.equal((await persona(db, FELIPE)).accesos.cumplimiento_jefaturas.n, 2);
});

test('el portón interno no se abre desde el API, y las bóvedas no se pueden dar', async () => {
  const db = db_();
  assert.equal((await como(db, FELIPE, 'cmpGuardarPersona', { persona_email: FELIPE, nombre: 'F', desdeAccesos: true })).status, 403);
  assert.equal((await como(db, FELIPE, 'guardarMigTrabAcceso', { usuario_email: FELIPE, desdeAccesos: true })).status, 403);
  assert.equal((await como(db, FELIPE, 'guardarAccesosPersona', { cuenta_id: 'c-' + FELIPE, cambios: [{ modulo: 'hompy', nivel: 1 }] })).status, 403);
  assert.notEqual((await cambiar(db, FELIPE, [{ modulo: 'finanzas', nivel: 2 }])).status, 200);
  assert.notEqual((await cambiar(db, FELIPE, [{ modulo: 'credenciales', nivel: 1 }])).status, 200);
});

test('portón del router: acciones compartidas, informes ajenos y nada de administración ni sesión', () => {
  assert.deepEqual(duenos_('marcarVistoBiblioteca'), ['biblioteca', 'depto_plataformas']);
  ['getInicio', 'portalSesion', 'guardarAccesosPersona', 'gestionarCuentaPortal', 'rrhhPlataformas', 'listarActividades', 'registrarUsoModulo'].forEach((a) => assert.deepEqual(duenos_(a), [], a));
  const con = Object.keys(ACCIONES).filter((a) => duenos_(a).length);
  const vistos = new Set(con.flatMap(duenos_));
  ['novedades', 'reuniones', 'cumplimiento_jefaturas', 'checklist', 'depto_plataformas', 'control_trabajadores', 'biblioteca', 'respaldo_documental', 'podcast', 'hompy', 'oficina', 'finanzas', 'credenciales']
    .forEach((m) => assert.ok(vistos.has(m), 'sin acciones: ' + m));
});

test('las rutas fuera del router (ZIP de Respaldo documental) también se cierran', async () => {
  const db = db_();
  await cambiar(db, ADM2, [{ modulo: 'respaldo_documental', nivel: 0 }]);
  const { crearServidor } = require('../server/app');
  const srv = crearServidor(db);
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const pedir = async (email, ruta) => (await fetch('http://127.0.0.1:' + srv.address().port + ruta, { method: 'POST', body: JSON.stringify({ portal_token: Sesiones.crearSesion(db, 'c-' + email), data: {} }) }));
  try {
    const zip = await pedir(ADM2, '/v1/respaldo/zip');
    assert.equal(zip.status, 403);
    assert.match((await zip.json()).message, /activado/);
  } finally { srv.close(); srv.closeAllConnections(); }
});
