'use strict';

/**
 * 28-12-2026: la sesión ya no se cierra a las 12 horas (30 días, se renueva con el
 * uso) y los avisos de la campana llegan al celular y al computador (Web Push).
 * El servicio de avisos del navegador se simula reemplazando fetch.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { ejecutarAccion } = require('../server/router');
const Sesiones = require('../logica/sesiones');
const NotificacionesApp = require('../logica/notificacionesApp');

const DIA = 24 * 3600 * 1000;
function base() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  ['ana', 'beto'].forEach((u) => agregarFila_(db, 'CUENTAS_PORTAL', Object.assign(
    Object.fromEntries(COLUMNAS.CUENTAS_PORTAL.map((c) => [c, ''])),
    { cuenta_id: 'c-' + u, usuario: u, nombre: u, emails: JSON.stringify([u + '@x.cl']), rol: 'DEV', activo: true, modulos: '[]' })));
  return db;
}
const filas = (db, h) => leerFilas_(db, h, COLUMNAS[h]);
const vence = (db, t) => new Date(filas(db, 'SESIONES_PORTAL').find((s) => s.token === t).expira).getTime() - Date.now();
const poner = (db, t, ms) => actualizarFilaPorId_(db, 'SESIONES_PORTAL', 'token', t, { expira: new Date(Date.now() + ms).toISOString() });
const pedir = (db, token, accion, data) => ejecutarAccion(db, accion, Object.assign({ portal_token: token }, data || {}), { ip: '1.1.1.1' });
function sus(n) {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  return { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function conFetch(fn, estado) {
  const llamadas = [], orig = global.fetch;
  global.fetch = async (url, o) => { llamadas.push({ url, o }); return { status: estado || 201 }; };
  // Espera a que salgan n avisos (hasta 5 s) y un poco más, por si saliera alguno de sobra.
  const esperar = async (n) => { for (let i = 0; i < 500 && llamadas.length < n; i++) await pausa(10); await pausa(60); };
  try { await fn(llamadas, esperar); } finally { global.fetch = orig; }
}
const aviso = (db, quien, extra) => NotificacionesApp.encolarLote(db, [Object.assign({ destinatario: quien + '@x.cl', tipo: 'T', titulo: 'Tarea nueva', mensaje: 'Revisa', modulo_id: 'proyectos' }, extra)]);

test('sesión: dura 30 días, se renueva con el uso y no se escribe en cada petición', () => {
  const db = base(), t = Sesiones.crearSesion(db, 'c-ana');
  assert.ok(vence(db, t) > 29.9 * DIA);
  poner(db, t, 3600 * 1000); // las sesiones de 12 h abiertas antes del cambio también se alargan
  assert.equal(Sesiones.resolverCuentaPorToken(db, t).cuenta_id, 'c-ana');
  assert.ok(vence(db, t) > 29.9 * DIA);
  poner(db, t, 29.5 * DIA);
  Sesiones.resolverCuentaPorToken(db, t);
  assert.ok(vence(db, t) < 29.6 * DIA);
});

test('sesión: vencida, cerrada o de una cuenta desactivada no revive', () => {
  const db = base(), a = Sesiones.crearSesion(db, 'c-ana'), b = Sesiones.crearSesion(db, 'c-ana'), c = Sesiones.crearSesion(db, 'c-beto');
  poner(db, a, -1000); Sesiones.revocarSesion(db, b); actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', 'c-beto', { activo: false });
  [a, b, c].forEach((t) => assert.equal(Sesiones.resolverCuentaPorToken(db, t), null));
  assert.ok(vence(db, a) < 0 && vence(db, b) < 0);
  assert.equal(Sesiones.purgarExpiradas(db).borradas, 2);
});

test('avisos: llegan solo a los equipos de la persona, y «celular» se reconoce', () => conFetch(async (ll, esperar) => {
  const db = base(), ana = Sesiones.crearSesion(db, 'c-ana'), beto = Sesiones.crearSesion(db, 'c-beto');
  assert.equal((await pedir(db, ana, 'avisosEquipoClave')).body.data.celular, false);
  assert.equal((await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: Object.assign(sus(0), { endpoint: 'https://169.254.169.254/x' }) })).status, 400);
  assert.equal((await pedir(db, 'nada', 'avisosEquipoSuscribir', { suscripcion: sus(0) })).status, 403);
  await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: sus('ana'), dispositivo: 'Android' });
  await pedir(db, beto, 'avisosEquipoSuscribir', { suscripcion: sus('beto'), dispositivo: 'Computador' });
  assert.equal((await pedir(db, ana, 'avisosEquipoClave')).body.data.celular, true);
  assert.equal((await pedir(db, beto, 'avisosEquipoClave')).body.data.celular, false);
  aviso(db, 'ana', { vidaHoras: 1 }); await esperar(1);
  assert.deepEqual(ll.map((x) => x.url.split('/').pop()), ['ana']);
  assert.ok(Number(ll[0].o.headers.TTL) <= 3600, 'no se guarda más que la vida del aviso');
  // Nadie apaga ni prueba el equipo de otra persona.
  await pedir(db, beto, 'avisosEquipoQuitar', { endpoint: 'https://fcm.googleapis.com/fcm/send/ana' });
  assert.equal((await pedir(db, beto, 'avisosEquipoProbar', { endpoint: 'https://fcm.googleapis.com/fcm/send/ana' })).status, 400);
  aviso(db, 'ana'); await esperar(2);
  assert.equal(ll.length, 2);
}));

test('avisos: al cerrar sesión se cortan, y un equipo compartido pasa a quien entra', () => conFetch(async (ll, esperar) => {
  const db = base(), s = sus('pc'), ana = Sesiones.crearSesion(db, 'c-ana');
  await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: s });
  await pedir(db, ana, 'portalLogout', { token: ana });
  aviso(db, 'ana'); await esperar(0);
  assert.equal(ll.length, 0);
  const beto = Sesiones.crearSesion(db, 'c-beto');
  await pedir(db, beto, 'avisosEquipoSuscribir', { suscripcion: s });
  Sesiones.crearSesion(db, 'c-ana');
  aviso(db, 'ana'); aviso(db, 'beto'); await esperar(1);
  assert.equal(ll.length, 1);
  assert.equal(filas(db, 'AVISOS_EQUIPOS').length, 1);
}));

test('avisos: el equipo que el navegador dio de baja se apaga, sin romper la campana', () => conFetch(async (ll, esperar) => {
  const db = base(), ana = Sesiones.crearSesion(db, 'c-ana');
  await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: sus('viejo') });
  assert.equal(aviso(db, 'ana').encolado, 1); await esperar(1);
  aviso(db, 'ana'); await esperar(1);
  assert.equal(ll.length, 1);
  assert.equal(filas(db, 'NOTIFICACIONES_APP').length, 2);
  // Al volver a entrar no se revive la suscripción muerta: se le pide al equipo una nueva.
  const muerta = { endpoint: 'https://fcm.googleapis.com/fcm/send/viejo', keys: sus('n').keys };
  assert.equal((await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: muerta })).body.data.renovar, true);
  assert.equal((await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: sus('nuevo') })).body.data.renovar, undefined);
}, 410));

test('avisos: lo de Finanzas y Credenciales sale sin contenido', async () => {
  const Push = require('../logica/portalPush'), orig = Push.enviar_, vistos = [];
  Push.enviar_ = async (db, s, a) => { vistos.push(a); return { ok: true }; };
  try {
    const db = base(), ana = Sesiones.crearSesion(db, 'c-ana');
    await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: sus('x') });
    aviso(db, 'ana', { modulo_id: 'finanzas', titulo: 'Saldo $5.000.000', mensaje: 'secreto' }); aviso(db, 'ana');
    for (let i = 0; i < 500 && vistos.length < 2; i++) await pausa(10);
    assert.equal(vistos[0].titulo, 'SIGSO');
    assert.ok(!/secreto|Saldo/.test(JSON.stringify(vistos[0])));
    assert.equal(vistos[1].titulo, 'Tarea nueva');
  } finally { Push.enviar_ = orig; }
});

test('avisos: un corte de red se reintenta una vez', async () => {
  const orig = global.fetch; let n = 0;
  global.fetch = async () => { n += 1; if (n === 1) throw new Error('corte'); return { status: 201 }; };
  try {
    const db = base(), ana = Sesiones.crearSesion(db, 'c-ana');
    await pedir(db, ana, 'avisosEquipoSuscribir', { suscripcion: sus('x') });
    assert.equal((await pedir(db, ana, 'avisosEquipoProbar', { endpoint: sus('x').endpoint })).status, 200);
    assert.equal(n, 2);
  } finally { global.fetch = orig; }
});
