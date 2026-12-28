'use strict';

/**
 * Claves de SIGSO del equipo (2026-12-27): la que pone la administración se
 * puede volver a ver con la bóveda abierta; la que elige la persona, nunca.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Hash = require('../logica/passwordHash');
const { ejecutarAccion } = require('../server/router');
const C = require('../logica/credenciales');
const B = require('../logica/finanzasBoveda');

const CLAVE = 'Clave-Segura-123';
const llamar = (db, accion, token, extra) => ejecutarAccion(db, accion, Object.assign({ portal_token: token, equipo: 'eq-1' }, extra || {}), { ip: '10.0.0.9' });
const entrar = (db, usuario, password) => ejecutarAccion(db, 'portalLogin', { usuario, password }, { ip: '10.0.0.1' });
const estadoDe = async (db, token, id) => (await llamar(db, 'credPersonasDatos', token)).body.data.personas.find((p) => p.cuenta_id === id).estado;
const fila = (id) => C.dbCred().prepare('SELECT * FROM CRED_PERSONAS WHERE cuenta_id = ?').get(id);

async function preparar(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigso-credper-'));
  const claves = ['SIGSO_CREDENCIALES_DB_PATH', 'SIGSO_CREDENCIALES_LLAVE'], previo = claves.map((k) => process.env[k]);
  process.env.SIGSO_CREDENCIALES_DB_PATH = path.join(dir, 'credenciales.db');
  process.env.SIGSO_CREDENCIALES_LLAVE = crypto.randomBytes(32).toString('base64');
  C.reiniciarParaPruebas_();
  t.after(() => { C.reiniciarParaPruebas_(); claves.forEach((k, i) => { if (previo[i] === undefined) delete process.env[k]; else process.env[k] = previo[i]; }); });
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  const cuenta = (id, usuario, extra) => {
    const salt = Hash.generarSalt();
    agregarFila_(db, 'CUENTAS_PORTAL', Object.assign({ cuenta_id: id, usuario, nombre: usuario, cargo: '', emails: JSON.stringify([usuario + '@demo.cl']), rol: 'DEV', modulos: '[]', empresa_id: 'HP',
      activo: true, salt, hash_password: Hash.hashPassword(CLAVE, salt), debe_cambiar_password: false }, extra || {}));
  };
  cuenta('C-DUE', 'dueno', { rol: 'ADM', super_admin: true });
  cuenta('C-ADM', 'admin', { rol: 'ADM' });
  cuenta('C-ANA', 'ana');
  cuenta('C-EX', 'ex', { activo: false });
  const token = (await entrar(db, 'dueno', CLAVE)).body.data.token;
  const p = await llamar(db, 'credPrepararAutenticador', token, { password: CLAVE });
  const a = await llamar(db, 'credActivarAutenticador', token, { codigo: B.codigoTotp(p.body.data.clave.replace(/\s/g, ''), B.contadorActual_()) });
  return { db, token, boveda_token: a.body.data.boveda_token };
}

test('solo el super admin: para otro ADM y para el equipo las tres acciones no existen', async (t) => {
  const { db, boveda_token } = await preparar(t);
  for (const u of ['admin', 'ana']) {
    const tk = (await entrar(db, u, CLAVE)).body.data.token;
    for (const accion of ['credPersonasDatos', 'credPersonaVerClave', 'credPersonaAsignar']) {
      assert.equal((await llamar(db, accion, tk, { boveda_token, cuenta_id: 'C-ANA' })).status, 404, u + ' ' + accion);
    }
  }
  assert.equal((await entrar(db, 'ana', CLAVE)).status, 200, 'nadie le cambió la clave');
});

test('asignar una vez: la persona entra sin que le pidan cambiarla y la clave se vuelve a ver', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  assert.equal(await estadoDe(db, token, 'C-ANA'), 'SIN_GUARDAR');
  const vieja = (await entrar(db, 'ana', CLAVE)).body.data.token;
  assert.equal((await llamar(db, 'credPersonaAsignar', token, { cuenta_id: 'C-ANA', clave: 'Limones-2026' })).body.boveda_cerrada, true);
  const r = await llamar(db, 'credPersonaAsignar', token, { boveda_token, cuenta_id: 'C-ANA', clave: 'Limones-2026' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.guardada, true);
  assert.notEqual((await ejecutarAccion(db, 'portalSesion', { token: vieja }, {})).status, 200, 'la sesión anterior se cerró');
  const e = await entrar(db, 'ana', 'Limones-2026');
  assert.equal(e.status, 200);
  assert.equal(e.body.data.cuenta.debe_cambiar_password, false);
  assert.match(fila('C-ANA').secreto, /^v1:/);
  const lista = await llamar(db, 'credPersonasDatos', token);
  assert.ok(!JSON.stringify(lista.body).includes('Limones'));
  assert.equal((await llamar(db, 'credPersonaVerClave', token, { cuenta_id: 'C-ANA' })).status, 403, 'con la bóveda cerrada no se ve');
  for (let i = 0; i < 2; i++) assert.equal((await llamar(db, 'credPersonaVerClave', token, { boveda_token, cuenta_id: 'C-ANA' })).body.data.clave, 'Limones-2026');
  const b = (await llamar(db, 'credBitacora', token, { boveda_token })).body.data;
  assert.equal(b.filas.filter((f) => f.accion === 'VER_CLAVE_PERSONA').length, 2);
  assert.ok(b.cadena.ok && !JSON.stringify(b).includes('Limones'));
});

test('si la persona cambia su clave, la copia se borra y la suya nunca se guarda', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  await llamar(db, 'credPersonaAsignar', token, { boveda_token, cuenta_id: 'C-ANA', clave: 'Limones-2026' });
  const tk = (await entrar(db, 'ana', 'Limones-2026')).body.data.token;
  assert.equal((await ejecutarAccion(db, 'portalCambiarPassword', { token: tk, password_actual: 'Limones-2026', password_nueva: 'Mi-Secreto-9' }, {})).status, 200);
  assert.equal((await llamar(db, 'credPersonaVerClave', token, { boveda_token, cuenta_id: 'C-ANA' })).status, 400);
  assert.equal(await estadoDe(db, token, 'C-ANA'), 'PROPIA');
  assert.equal(fila('C-ANA').secreto, null);
});

test('la temporal de Personas y accesos también queda; al eliminar la cuenta se borra', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  const tk = (await entrar(db, 'admin', CLAVE)).body.data.token;
  const r = await llamar(db, 'gestionarCuentaPortal', tk, { operacion: 'resetear_password', cuenta_id: 'C-ANA' });
  assert.equal(await estadoDe(db, token, 'C-ANA'), 'TEMPORAL');
  assert.equal((await llamar(db, 'credPersonaVerClave', token, { boveda_token, cuenta_id: 'C-ANA' })).body.data.clave, r.body.data.password_temporal);
  await llamar(db, 'gestionarCuentaPortal', tk, { operacion: 'eliminar', cuenta_id: 'C-ANA' });
  await llamar(db, 'credPersonasDatos', token);
  assert.equal(fila('C-ANA'), undefined);
});

test('no se asigna a super admin ni a desactivadas, ni claves cortas; sin clave escrita SIGSO crea una', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  const poner = (cuenta_id, clave) => llamar(db, 'credPersonaAsignar', token, { boveda_token, cuenta_id, clave });
  assert.equal((await poner('C-DUE', 'Otra-Clave-1')).status, 400);
  assert.equal((await poner('C-EX', 'Otra-Clave-1')).status, 400);
  assert.equal((await poner('C-ANA', 'corta')).status, 400);
  assert.equal((await entrar(db, 'ana', CLAVE)).status, 200);
  const r = await poner('C-ANA', '');
  assert.equal(r.body.data.clave.length, 10);
  assert.equal((await entrar(db, 'ana', r.body.data.clave)).status, 200);
  assert.ok(!(await llamar(db, 'credPersonasDatos', token)).body.data.personas.some((p) => p.cuenta_id === 'C-DUE'));
  assert.equal(leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL).length, 4);
});

test('correo como usuario y clave: entran con él, el dueño queda fuera y es todas o ninguna', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  const usar = (cuenta_ids, extra) => llamar(db, 'credPersonasUsarCorreo', token, Object.assign({ boveda_token, cuenta_ids }, extra));
  const adm = (await entrar(db, 'admin', CLAVE)).body.data.token;
  assert.equal((await llamar(db, 'credPersonasUsarCorreo', adm, { boveda_token, cuenta_ids: ['C-ANA'] })).status, 404);
  assert.equal((await usar(['C-ANA'], { boveda_token: '' })).status, 403);
  assert.equal((await usar([])).status, 400);
  assert.equal((await usar(['C-ANA', 'C-DUE'])).status, 400, 'el super admin no se toca');
  assert.equal((await usar(['C-ANA', 'C-EX'])).status, 400, 'una desactivada frena todo');
  assert.equal((await entrar(db, 'ana', CLAVE)).status, 200, 'nada cambió');
  const r = await usar(['C-ANA', 'C-ADM']);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.aplicadas, 2);
  const e = await entrar(db, 'Ana@Demo.cl', 'ana@demo.cl');
  assert.equal(e.status, 200, 'el usuario no distingue mayúsculas');
  assert.equal(e.body.data.cuenta.debe_cambiar_password, false);
  assert.notEqual((await entrar(db, 'ana', CLAVE)).status, 200);
  assert.notEqual((await ejecutarAccion(db, 'portalSesion', { token: adm }, {})).status, 200, 'sesión anterior cerrada');
  assert.equal((await entrar(db, 'dueno', CLAVE)).status, 200);
  assert.equal((await llamar(db, 'credPersonaVerClave', token, { boveda_token, cuenta_id: 'C-ANA' })).body.data.clave, 'ana@demo.cl');
  assert.equal((await ejecutarAccion(db, 'portalCambiarPassword', { token: e.body.data.token, password_actual: 'ana@demo.cl', password_nueva: 'A-Mi-Gusto-1' }, {})).status, 200);
  assert.equal((await entrar(db, 'ana@demo.cl', 'A-Mi-Gusto-1')).status, 200, 'después la cambia a su gusto');
});

test('enviar acceso: le llega solo lo suyo, queda anotado sin la clave y la que eligió la persona no se manda', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  const Resend = require('../logica/resend'), enviados = []; let falla = false;
  t.mock.method(Resend, 'enviarCorreoResend_', async (m) => { if (falla) throw new Error('caído'); enviados.push(m); return { id: 'x' }; });
  t.mock.method(console, 'error', () => {});
  const enviar = (cuenta_id, extra) => llamar(db, 'credPersonaEnviarAcceso', token, Object.assign({ boveda_token, cuenta_id }, extra));
  const aviso = async () => (await llamar(db, 'credPersonasDatos', token)).body.data.personas.find((p) => p.cuenta_id === 'C-ANA').avisada_en;
  const adm = (await entrar(db, 'admin', CLAVE)).body.data.token;
  assert.equal((await llamar(db, 'credPersonaEnviarAcceso', adm, { boveda_token, cuenta_id: 'C-ANA' })).status, 404);
  assert.equal((await enviar('C-ANA')).status, 400, 'sin clave guardada no sale');
  await llamar(db, 'credPersonaAsignar', token, { boveda_token, cuenta_id: 'C-ANA', clave: 'Limones-2026' });
  assert.equal((await enviar('C-ANA', { boveda_token: '' })).status, 403);
  assert.equal((await enviar('C-DUE')).status, 400);
  falla = true;
  assert.equal((await enviar('C-ANA')).status, 400);
  assert.equal(await aviso(), '', 'si falla no se da por enviado');
  falla = false;
  const r = await enviar('C-ANA');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(enviados.length, 1);
  const m = enviados[0];
  assert.deepEqual(m.to, ['ana@demo.cl']);
  [m.html, m.text].forEach((x) => assert.ok(x.includes('Limones-2026') && x.includes('?usuario=ana')));
  assert.doesNotMatch(m.html + m.subject + m.text, /\p{Extended_Pictographic}/u, 'sin iconos');
  assert.ok(await aviso());
  assert.ok(!JSON.stringify(leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES)).includes('Limones'));
  await llamar(db, 'credPersonaAsignar', token, { boveda_token, cuenta_id: 'C-ANA', clave: 'Peras-2026' });
  assert.equal(await aviso(), '', 'con clave nueva hay que avisar de nuevo');
  const tk = (await entrar(db, 'ana', 'Peras-2026')).body.data.token;
  await ejecutarAccion(db, 'portalCambiarPassword', { token: tk, password_actual: 'Peras-2026', password_nueva: 'Mi-Secreto-9' }, {});
  assert.equal((await enviar('C-ANA')).status, 400);
  assert.equal(enviados.length, 1);
});

test('dos cuentas con el mismo correo no pueden usarlo como usuario', async (t) => {
  const { db, token, boveda_token } = await preparar(t);
  const { actualizarFilaPorId_ } = require('../db/sqliteRepo');
  actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', 'C-ADM', { emails: JSON.stringify(['ana@demo.cl']) });
  const p = (await llamar(db, 'credPersonasDatos', token)).body.data.personas.find((x) => x.cuenta_id === 'C-ANA');
  assert.match(p.correo_impide, /mismo correo/);
  assert.equal((await llamar(db, 'credPersonasUsarCorreo', token, { boveda_token, cuenta_ids: ['C-ANA'] })).status, 400);
});
