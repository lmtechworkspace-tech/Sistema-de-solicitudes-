'use strict';

/** Control de envíos del podcast: enlace propio por persona, aperturas, recordatorios, «No contactar» y tope diario. Resend va simulado. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Resend = require('../logica/resend');
const C = require('../logica/correoPodcast');
const E = require('../logica/podcastEnvios');
E.Dominio.recibe = async (c) => !c.endsWith('@noexiste.cl'); // sin salir a internet
E.PAUSA_CONSULTA_MS = 0;
const I = require('../logica/podcastInvitados');

const EQUIPO = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
const AJENO = { email: 'x@x.cl', rol: 'DEV', modulos: [] };
function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  return db;
}
async function conCorreo(fn) {
  const salidas = [], real = Resend.enviarCorreoResend_;
  Resend.enviarCorreoResend_ = async (p) => { if (p.to[0].startsWith('falla')) throw new Error('x'); salidas.push(p); return { id: '1' }; };
  try { await fn(salidas); } finally { Resend.enviarCorreoResend_ = real; }
}
const de = (db, correo) => E.lista(db, {}, EQUIPO).envios.find((e) => e.correo === correo);
const mandar = (db, correos, mas) => C.enviarInvitaciones(db, Object.assign({ lista: correos.map((correo) => ({ correo })) }, mas), EQUIPO);

test('la lista se guarda sin escribirle a nadie, sin repetidos y solo el equipo', () => conCorreo(async (salidas) => {
  const db = crearDb();
  for (const f of [E.lista, E.guardar, E.marcar]) assert.ok(f(db, { lista: [{ correo: 'a@b.cl' }] }, AJENO)._forbidden);
  assert.ok(E.guardar(db, { lista: [] }, EQUIPO)._validationError);
  const r = E.guardar(db, { lista: [{ nombre: 'Ana Soto', empresa: 'Obras SpA', correo: 'Ana@Obra.cl' }, { correo: 'ana@obra.cl' }, { correo: 'malo' }] }, EQUIPO);
  assert.deepEqual([r.agregados, r.invalidos], [['ana@obra.cl'], ['malo']]);
  assert.deepEqual(E.guardar(db, { lista: [{ correo: 'ana@obra.cl' }] }, EQUIPO).ya_estaban, ['ana@obra.cl']);
  assert.equal(salidas.length, 0);
  assert.equal(de(db, 'ana@obra.cl').estado, 'POR_ENVIAR');
  // Mientras no se le escribe no es una invitación: no aparece en Invitados ni infla sus números.
  const inv = I.lista(db, {}, EQUIPO);
  assert.equal(inv.postulaciones.length, 0); assert.equal(inv.indicadores.invitaciones, 0);
  E.marcar(db, { correo: 'ana@obra.cl', accion: 'quitar' }, EQUIPO);
  assert.equal(E.lista(db, {}, EQUIPO).envios.length, 0);
}));

test('todos los botones llevan el enlace de esa persona y se sabe quién abrió, empezó y respondió', () => conCorreo(async (salidas) => {
  const db = crearDb();
  E.guardar(db, { lista: [{ nombre: 'Ana Soto', correo: 'ana@obra.cl' }, { correo: 'beto@obra.cl' }] }, EQUIPO);
  await mandar(db, ['ana@obra.cl', 'beto@obra.cl']);
  const ana = de(db, 'ana@obra.cl'), beto = de(db, 'beto@obra.cl');
  assert.equal(ana.estado, 'ENVIADO'); assert.notEqual(ana.token, beto.token);
  assert.ok(salidas[0].html.includes('Hola, Ana:') && salidas[0].text.includes('?i=' + ana.token));
  const enlaces = salidas[0].html.match(/href="https:\/\/podcast\.ctrly\.cl[^"]*"/g);
  assert.equal(enlaces.length, 10);
  enlaces.forEach((h) => assert.ok(h.includes('?i=' + ana.token), h));
  assert.ok(salidas[0].html.includes('?i=' + ana.token + '&amp;modo=audio'));
  // Ver como el equipo no cuenta; la persona sí.
  I.formularioPublico(db, { token: ana.token, vista_equipo: true }, { ip: 'e1' });
  assert.equal(de(db, 'ana@obra.cl').estado, 'ENVIADO');
  const pub = I.formularioPublico(db, { token: ana.token }, { ip: 'e2' });
  assert.equal(pub.invitacion.correo, 'ana@obra.cl');
  assert.equal(de(db, 'ana@obra.cl').estado, 'ABRIO');
  assert.equal(de(db, 'beto@obra.cl').estado, 'ENVIADO');
  I.registrarInicio(db, { token: ana.token }, { ip: 'e2' });
  assert.equal(de(db, 'ana@obra.cl').estado, 'EMPEZO');
  const env = await I.enviarFormulario(db, { token: ana.token, modo: 'llamada', nombre: 'Ana Soto', telefono: '+56 9 1111 2222' }, { ip: 'e2' });
  assert.ok(env.recibido, JSON.stringify(env));
  assert.equal(de(db, 'ana@obra.cl').estado, 'RESPONDIO');
  assert.equal(de(db, 'ana@obra.cl').modo, 'llamada');
  const k = E.lista(db, {}, EQUIPO).indicadores;
  assert.deepEqual([k.invitadas, k.abrieron, k.respondieron, k.sin_abrir], [2, 1, 1, 1]);
  assert.equal((await mandar(db, ['ana@obra.cl'], { reenviar: true })).resultados[0].estado, 'YA_RESPONDIO');
}));

test('el recordatorio conserva el enlace; lo fallido se reintenta y «No contactar» se respeta siempre', () => conCorreo(async (salidas) => {
  const db = crearDb();
  await mandar(db, ['ana@obra.cl', 'falla@obra.cl']);
  const token = de(db, 'ana@obra.cl').token;
  assert.equal(de(db, 'falla@obra.cl').estado, 'FALLO');
  await mandar(db, ['ana@obra.cl'], { reenviar: true });
  assert.equal(salidas[1].subject, C.ASUNTO_RECORDATORIO);
  assert.ok(salidas[1].html.includes('Te escribimos hace poco') && salidas[1].html.includes(token));
  assert.equal(de(db, 'ana@obra.cl').envios, 2);
  E.marcar(db, { correo: 'ana@obra.cl', accion: 'no_contactar' }, EQUIPO);
  assert.equal((await mandar(db, ['ana@obra.cl'], { reenviar: true })).resultados[0].estado, 'NO_CONTACTAR');
  assert.deepEqual(E.guardar(db, { lista: [{ correo: 'ana@obra.cl' }] }, EQUIPO).ya_estaban, ['ana@obra.cl']);
  assert.ok(E.marcar(db, { correo: 'ana@obra.cl', accion: 'quitar' }, EQUIPO)._validationError);
  E.marcar(db, { correo: 'ana@obra.cl', accion: 'contactar' }, EQUIPO);
  assert.equal(de(db, 'ana@obra.cl').estado, 'ENVIADO');
  assert.equal(salidas.length, 2);
}));

test('lo enviado antes del control se ve sin seguimiento, y una respuesta por el enlace general se reconoce', () => conCorreo(async (salidas) => {
  const db = crearDb();
  agregarFila_(db, 'LOG_NOTIFICACIONES', { log_id: 'v', timestamp: '2026-12-01T10:00:00.000Z', canal: 'EMAIL', destinatario: 'viejo@obra.cl', evento: E.EVENTO, resultado: 'ENVIADO' });
  assert.equal(de(db, 'viejo@obra.cl').sin_seguimiento, true);
  assert.equal(E.lista(db, {}, EQUIPO).indicadores.con_seguimiento, 0);
  await mandar(db, ['viejo@obra.cl'], { reenviar: true });
  assert.equal(de(db, 'viejo@obra.cl').sin_seguimiento, false);
  assert.equal(salidas[0].subject, C.ASUNTO_RECORDATORIO);
  I.configurar(db, { abierta: true }, EQUIPO);
  await I.enviarFormulario(db, { modo: 'llamada', nombre: 'Viejo', telefono: '912345678', correo: 'viejo@obra.cl' }, { ip: 'z' });
  assert.equal(de(db, 'viejo@obra.cl').estado, 'RESPONDIO');
}));

test('deja correos libres para los demás avisos de SIGSO', () => conCorreo(async (salidas) => {
  const db = crearDb();
  for (let i = 0; i < 84; i++) agregarFila_(db, 'LOG_NOTIFICACIONES', { log_id: 'l' + i, timestamp: new Date().toISOString(), canal: 'EMAIL', destinatario: 'o@o.cl', evento: 'OTRO', resultado: 'ENVIADO' });
  assert.equal(E.lista(db, {}, EQUIPO).cupo.disponibles, 1);
  const r = await mandar(db, ['a@obra.cl', 'b@obra.cl']);
  assert.deepEqual(r.resultados.map((x) => x.estado), ['ENVIADO', 'SIN_CUPO']);
  assert.equal(salidas.length, 1);
}));

test('cada caso dice por qué no salió: dominio inexistente, dirección rechazada, servicio caído y tope de Resend', async () => {
  const db = crearDb(), real = Resend.enviarCorreoResend_, idas = [];
  const error = (status, m) => Object.assign(new Error(m || 'x'), { status });
  let seguido = 0;
  Resend.enviarCorreoResend_ = async (p) => {
    const c = p.to[0]; idas.push(c);
    if (c === 'mala@obra.cl') throw error(422);
    if (c === 'seguido@obra.cl' && !seguido++) throw error(429, 'rate_limit_exceeded');
    if (c === 'tope@obra.cl') throw error(429, 'daily_quota_exceeded');
    if (c === 'caida@obra.cl') throw new Error('fetch failed');
    return { id: 'r' };
  };
  try {
    const r = await mandar(db, ['a@noexiste.cl', 'mala@obra.cl', 'seguido@obra.cl', 'tope@obra.cl', 'caida@obra.cl']);
    assert.deepEqual(r.resultados.map((x) => x.estado), ['FALLIDO', 'FALLIDO', 'ENVIADO', 'SIN_CUPO', 'FALLIDO']);
    assert.match(r.resultados[0].motivo, /noexiste\.cl/); assert.match(r.resultados[1].motivo, /no es válida/); assert.match(r.resultados[4].motivo, /vuelve a intentarlo/);
    assert.ok(!idas.includes('a@noexiste.cl'), 'no gasta un envío');
    assert.equal(de(db, 'a@noexiste.cl').estado, 'FALLO');
    assert.equal(de(db, 'tope@obra.cl').estado, 'POR_ENVIAR', 'queda para mañana');
  } finally { Resend.enviarCorreoResend_ = real; }
});

test('se sabe si llegó: lo devuelto no se repite, el reclamo no se contacta más y sin permiso de lectura no inventa', async () => {
  const db = crearDb(), real = Resend.enviarCorreoResend_, real2 = Resend.consultarCorreoResend_;
  const eventos = { 'bien@obra.cl': 'delivered', 'nada@obra.cl': 'bounced', 'spam@obra.cl': 'complained', 'espera@obra.cl': 'sent' };
  Resend.enviarCorreoResend_ = async (p) => ({ id: p.to[0] });
  try {
    await mandar(db, Object.keys(eventos));
    Resend.consultarCorreoResend_ = async () => { throw Object.assign(new Error('x'), { status: 401 }); };
    assert.equal((await E.revisarEntregas(db, {}, EQUIPO)).disponible, false);
    assert.equal(de(db, 'nada@obra.cl').estado, 'ENVIADO');
    Resend.consultarCorreoResend_ = async (id) => ({ last_event: eventos[id] });
    assert.ok((await E.revisarEntregas(db, {}, AJENO))._forbidden);
    assert.equal((await E.revisarEntregas(db, {}, EQUIPO)).cambios, 3);
    assert.equal(de(db, 'bien@obra.cl').entregado, true);
    assert.equal(de(db, 'espera@obra.cl').estado, 'ENVIADO');
    assert.equal(de(db, 'nada@obra.cl').estado, 'REBOTO');
    assert.equal(de(db, 'spam@obra.cl').estado, 'NO_CONTACTAR');
    assert.equal((await mandar(db, ['nada@obra.cl'], { reenviar: true })).resultados[0].estado, 'REBOTO');
    E.marcar(db, { correo: 'nada@obra.cl', accion: 'contactar' }, EQUIPO);
    assert.equal((await mandar(db, ['nada@obra.cl'], { reenviar: true })).resultados[0].estado, 'ENVIADO');
  } finally { Resend.enviarCorreoResend_ = real; Resend.consultarCorreoResend_ = real2; }
});

test('la carta sencilla no lleva imágenes y conserva el enlace propio y la salida', () => conCorreo(async (salidas) => {
  const db = crearDb();
  await mandar(db, ['ana@obra.cl'], { formato: 'carta' });
  const h = salidas[0].html;
  assert.ok(!/<img/.test(h) && h.includes('?i=' + de(db, 'ana@obra.cl').token) && h.includes('No, gracias') && h.includes('Hola:'));
}));
