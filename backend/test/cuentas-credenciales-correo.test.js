'use strict';
process.env.SIGSO_CORREOS_PERMITIDOS = '*'; // esta prueba mira el correo de su módulo, no qué correos están encendidos

/**
 * 2026-12-04: al crear una cuenta (o generar una clave temporal nueva) las
 * credenciales le llegan a la persona por correo, con el enlace para entrar.
 * La clave va solo en el correo: nunca queda en LOG_NOTIFICACIONES.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const CuentasPortal = require('../logica/cuentasPortal');
const Resend = require('../logica/resend');

const ADMIN = { email: 'admin@homepymes.cl', rol: 'ADM' };

function dbConSchema() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((hoja) => sembrarTabla_(db, hoja, COLUMNAS[hoja], []));
  return db;
}
function espiarResend(t, falla) {
  const enviados = [];
  const orig = Resend.enviarCorreoResend_;
  Resend.enviarCorreoResend_ = async (m) => { if (falla) throw new Error('dominio no verificado'); enviados.push(m); return { id: 'x' }; };
  t.after(() => { Resend.enviarCorreoResend_ = orig; });
  return enviados;
}

test('crear con enviar_correo: le llega usuario, clave y enlace al primer correo', async (t) => {
  const db = dbConSchema();
  const enviados = espiarResend(t);
  const r = await CuentasPortal.gestionar(db, {
    operacion: 'crear', usuario: 'aayala', nombre: 'Andrea Ayala Lobos', cargo: 'Practicante de Prevención de Riesgos',
    emails: 'ayalalobos64@gmail.com, otro@x.cl', rol: 'SOLICITANTE', enviar_correo: true
  }, ADMIN);
  assert.ok(r.password_temporal);
  assert.deepEqual(r.correo, { enviado: true, a: 'ayalalobos64@gmail.com' });
  assert.equal(enviados.length, 1);
  const m = enviados[0];
  assert.deepEqual(m.to, ['ayalalobos64@gmail.com']);
  assert.match(m.subject, /Andrea, tu cuenta en SIGSO ya está lista/);
  assert.ok(m.html.includes(r.password_temporal) && m.text.includes(r.password_temporal));
  assert.ok(m.html.includes('?usuario=aayala'), 'el enlace trae el usuario');
  assert.ok(!/[?&](clave|password)=/.test(m.html), 'la clave nunca va en el enlace');
  assert.ok(m.html.includes('¡Hola, Andrea!') && m.html.includes('Practicante de Prevención de Riesgos'));
  // en el registro queda el envío, pero con la clave tapada
  const log = leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES);
  assert.equal(log.length, 1);
  assert.equal(log[0].resultado, 'ENVIADO');
  assert.ok(!log[0].cuerpo.includes(r.password_temporal));
  assert.match(log[0].cuerpo, /\(clave oculta\)/);
});

test('si el correo falla, la cuenta queda creada y la pantalla lo sabe (sin reintentos con la clave)', async (t) => {
  const db = dbConSchema();
  espiarResend(t, true);
  const r = await CuentasPortal.gestionar(db, {
    operacion: 'crear', usuario: 'anais', nombre: 'Anaís', emails: 'practicahp1@gmail.com', enviar_correo: true
  }, ADMIN);
  assert.ok(r.cuenta_id && r.password_temporal);
  assert.equal(r.correo.enviado, false);
  const log = leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES);
  assert.equal(log[0].resultado, 'FALLIDO', 'no queda en la cola de reintentos');
  assert.ok(!log[0].cuerpo.includes(r.password_temporal));
});

test('sin enviar_correo no se manda nada (como antes)', async (t) => {
  const db = dbConSchema();
  const enviados = espiarResend(t);
  const r = await CuentasPortal.gestionar(db, { operacion: 'crear', usuario: 'leo', nombre: 'Leo', emails: 'leo@rld.cl' }, ADMIN);
  assert.ok(r.password_temporal);
  assert.equal(r.correo, undefined);
  assert.equal(enviados.length, 0);
});

test('clave temporal nueva con enviar_correo: le llega la clave nueva', async (t) => {
  const db = dbConSchema();
  const enviados = espiarResend(t);
  const c = await CuentasPortal.gestionar(db, { operacion: 'crear', usuario: 'leo', nombre: 'Leo', emails: 'leo@rld.cl' }, ADMIN);
  const r = await CuentasPortal.gestionar(db, { operacion: 'resetear_password', cuenta_id: c.cuenta_id, enviar_correo: true }, ADMIN);
  assert.equal(r.correo.enviado, true);
  assert.match(enviados[0].subject, /nueva clave temporal/i);
  assert.ok(enviados[0].text.includes(r.password_temporal));
});

test('un error de validación no intenta mandar correo', async (t) => {
  const db = dbConSchema();
  const enviados = espiarResend(t);
  const r = await CuentasPortal.gestionar(db, { operacion: 'crear', usuario: 'x', nombre: 'X', emails: 'x@x.cl', enviar_correo: true }, ADMIN);
  assert.equal(r._validationError, true);
  assert.equal(enviados.length, 0);
});
