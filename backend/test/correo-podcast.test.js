'use strict';

/** Invitación por correo del podcast: remitente propio, redes, sin repetir y solo para el equipo. Resend va simulado. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Resend = require('../logica/resend');
const C = require('../logica/correoPodcast');
require('../logica/podcastEnvios').Dominio.recibe = async () => true; // sin salir a internet

const EQUIPO = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  return db;
}

test('la plantilla lleva el botón, las redes y escapa el nombre', () => {
  const h = C.htmlInvitacion({ nombre: '<b>Juan Pérez' });
  assert.ok(h.includes('href="https://podcast.ctrly.cl"') && h.includes('Quiero participar'));
  C.REDES.forEach((r) => assert.ok(h.includes(r[2]), r[1]));
  ['audio', 'llamada', 'formulario'].forEach((m) => assert.ok(h.includes('podcast.ctrly.cl/?modo=' + m), m));
  assert.ok(!h.includes('Hola, <b>Juan'));
  assert.ok(!/youtube\.com\/watch/.test(h), 'sin videos sueltos');
  assert.ok(C.htmlInvitacion({}).includes('Hola:'));
  assert.ok(h.length < 90000, 'Gmail corta sobre 102 KB');
});

test('el asunto lleva el nombre si se conoce y se entiende sin él', () => {
  assert.equal(C.asunto_({}), 'Te guardamos una silla en el podcast');
  assert.equal(C.asunto_({ nombre: 'Juan Pérez' }), 'Juan, te guardamos una silla en el podcast');
  assert.equal(C.asunto_({ nombre: 'Ana', recordatorio: true }), 'Ana, tu silla en el podcast sigue libre');
  assert.ok(!/[<>]/.test(C.asunto_({ nombre: '<Juan>' })));
  assert.ok(C.htmlInvitacion({ nombre: 'Juan' }).includes('<title>Juan, te guardamos'));
});

test('envía desde podcast@ctrly.cl, no repite, valida y solo lo hace el equipo', async () => {
  const db = crearDb(), salidas = [], real = Resend.enviarCorreoResend_;
  Resend.enviarCorreoResend_ = async (p) => { if (p.to[0].startsWith('falla')) throw new Error('x'); salidas.push(p); return { id: '1' }; };
  try {
    assert.ok((await C.enviarInvitaciones(db, { lista: [{ correo: 'a@b.cl' }] }, { email: 'x@x.cl', rol: 'DEV', modulos: [] }))._forbidden);
    assert.ok((await C.enviarInvitaciones(db, { lista: [] }, EQUIPO))._validationError);
    assert.ok((await C.enviarInvitaciones(db, { lista: Array(6).fill({ correo: 'a@b.cl' }) }, EQUIPO))._validationError);
    const r = await C.enviarInvitaciones(db, { lista: [{ nombre: 'Juan Pérez', correo: 'Juan@Obra.cl' }, { correo: 'juan@obra.cl' }, { correo: 'malo' }, { correo: 'falla@obra.cl' }] }, EQUIPO);
    assert.deepEqual(r.resultados.map((x) => x.estado), ['ENVIADO', 'YA_ENVIADO', 'INVALIDO', 'FALLIDO']);
    assert.equal(salidas[0].from, 'Vida de Contratistas <podcast@ctrly.cl>');
    assert.equal(salidas[0].reply_to, 'podcast@ctrly.cl');
    assert.ok(salidas[0].html.includes('Hola, Juan:'));
    assert.equal((await C.enviarInvitaciones(db, { lista: [{ correo: 'juan@obra.cl' }] }, EQUIPO)).enviados, 0);
    assert.equal((await C.enviarInvitaciones(db, { lista: [{ correo: 'juan@obra.cl' }], reenviar: true }, EQUIPO)).enviados, 1);
    assert.equal((await C.enviarInvitaciones(db, { lista: [{ correo: 'falla@obra.cl' }] }, EQUIPO)).resultados[0].estado, 'FALLIDO', 'lo fallido se puede reintentar');
    assert.equal(leerFilas_(db, 'LOG_NOTIFICACIONES').length, 4);
  } finally { Resend.enviarCorreoResend_ = real; }
});

test('el correo de barracas es general, lleva el enlace propio y se envía con su asunto', async () => {
  const c = C.contenido_('barracas', { nombre: 'Juan Pérez', token: 'abc', recordatorio: true });
  assert.equal(c.asunto, 'El fierro también tiene historia. ¿Nos cuentan la suya?');
  assert.ok(c.html.includes('Hola:') && !c.html.includes('Juan') && !c.texto.includes('Juan'), 'no nombra a nadie');
  ['audio', 'llamada', 'formulario'].forEach((m) => assert.ok(c.html.includes('?i=abc&amp;modo=' + m), m));
  assert.ok(c.html.includes('href="https://podcast.ctrly.cl/?i=abc"') && c.texto.includes('https://podcast.ctrly.cl/?i=abc'));
  C.REDES.forEach((r) => assert.ok(c.html.includes(r[2]), r[1]));
  const imgs = [...c.html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(imgs.length >= 10);
  imgs.forEach((u) => assert.ok(u.startsWith('https://sigso.ctrly.cl/') && require('node:fs').existsSync(require('node:path').join(__dirname, '../../frontend', new URL(u).pathname)), u));
  assert.ok(!/undefined|\[object/.test(c.html + c.texto) && c.html.length < 90000);

  const db = crearDb(), salidas = [], real = Resend.enviarCorreoResend_;
  Resend.enviarCorreoResend_ = async (p) => { salidas.push(p); return { id: '1' }; };
  try {
    assert.equal((await C.enviarInvitaciones(db, { lista: [{ correo: 'ventas@barraca.cl' }], formato: 'barracas' }, EQUIPO)).enviados, 1);
    assert.equal((await C.enviarInvitaciones(db, { lista: [{ correo: 'otro@obra.cl' }] }, EQUIPO)).enviados, 1);
    assert.equal(salidas[0].subject, c.asunto);
    assert.ok(salidas[0].html.includes('El fierro también tiene historia') && salidas[0].text.includes('barracas de fierro'));
    assert.equal(salidas[1].subject, 'Te guardamos una silla en el podcast');
  } finally { Resend.enviarCorreoResend_ = real; }
});
