'use strict';

/**
 * 2026-12-23 (pedido del dueño): de SIGSO solo salen los correos de
 * Cumplimiento de jefaturas y la invitación del podcast. Los de jefaturas
 * llegan a cada jefatura y al Director, con su visual propia.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const N = require('../logica/notificaciones');
const C = require('../logica/cumplimientoJefaturas');
const Resend = require('../logica/resend');
const { correoPermitido } = require('../logica/correosPermitidos');

const DIRECTOR = 'director@homepymes.cl', LUIS = 'luis@homepymes.cl', LIS = 'lisseth@homepymes.cl', VANE = 'vanessa@homepymes.cl', BARB = 'barbara@homepymes.cl', HER = 'hernan@homepymes.cl';
const ctx = (email, rol) => ({ email, emails: [email], rol: rol || 'DEV', modulos: [] });
const reloj = (f) => C._fijarReloj(() => new Date(f + '-03:00'));
const log = (db) => leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES);

function base() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  return db;
}
function conJefaturas() {
  const db = base();
  const gente = [[DIRECTOR, 'Rogelio Álvarez', false], [LUIS, 'Luis Mendoza', true], [LIS, 'Lisseth Vílchez', true], [HER, 'Hernán González', true], [VANE, 'Vanessa Sepúlveda', false], [BARB, 'Bárbara', false]];
  gente.forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  [[DIRECTOR, LUIS], [DIRECTOR, LIS], [LIS, VANE]].forEach(([j, s], i) => agregarFila_(db, 'JEFATURAS', { jefatura_id: 'J' + i, jefe_email: j, subordinado_email: s, activo: true }));
  reloj('2026-12-14T10:00:00');
  C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [LUIS] }, ctx('otro@homepymes.cl', 'ADM'));
  gente.forEach(([e, n, j], i) => C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: i }, ctx(LUIS)));
  return db;
}
function capturar(t) {
  const enviados = [], previo = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 'prueba';
  t.mock.method(Resend, 'enviarCorreoResend_', async (p) => { enviados.push(p); return { id: 'x' }; });
  t.after(() => { C._fijarReloj(null); if (previo === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = previo; });
  return enviados;
}
const espera = () => new Promise((r) => setTimeout(r, 30));

test('solo se permiten Cumplimiento de jefaturas y el podcast', () => {
  ['CMP_RECORDATORIO', 'CMP_DIRECTOR', 'CMP_SEMANAL', 'PODCAST_INVITACION'].forEach((e) => assert.equal(correoPermitido(e), true, e));
  ['CUMPLIMIENTO_SEMANAL', 'CUMPLIMIENTO_GERENCIA', 'SGC_NC_VENCIDA', 'SGC_OBJETIVOS_PENDIENTES', 'PAUSA_RECORDATORIO', 'RESET_PASSWORD:1', 'ALERTA_ADMIN:1', 'NOVEDAD_PUBLICADA', '', undefined]
    .forEach((e) => assert.equal(correoPermitido(e), false, String(e)));
});

test('lo apagado no sale, queda anotado una vez sin su texto, y la cola antigua tampoco sale', async (t) => {
  const enviados = capturar(t), db = base();
  const o = { solicitudId: 'S1', destinatario: 'a@b.cl', evento: 'SGC_NC_VENCIDA', asunto: 'NC', cuerpo: 'secreto' };
  assert.equal((await N.enviarCorreoModulo(db, o)).motivo, 'canal_desactivado');
  assert.equal((await N.enviarCorreoModulo(db, o)).motivo, 'deduplicado', 'así la campana no se repite');
  assert.deepEqual(log(db).map((l) => [l.resultado, l.cuerpo]), [['APAGADO', '']]);
  agregarFila_(db, 'LOG_NOTIFICACIONES', { log_id: 'VIEJO', timestamp: new Date().toISOString(), solicitud_id: 'S2', canal: 'EMAIL', destinatario: 'a@b.cl', evento: 'PAUSA_RECORDATORIO', resultado: 'PENDIENTE_REINTENTO', reintentos: 1, asunto: 'x', cuerpo: 'y' });
  await N.procesarColaCorreo(db);
  assert.equal(log(db).find((l) => l.log_id === 'VIEJO').resultado, 'APAGADO');
  const cred = await N.enviarCredencialesCuenta(db, { destinatario: 'a@b.cl', nombre: 'A', usuario: 'a', clave: 'Clave-123', motivo: 'nueva' });
  assert.equal(cred.enviado, false);
  assert.ok(!JSON.stringify(log(db)).includes('Clave-123'));
  assert.equal(enviados.length, 0);
});

test('08:00: cada jefatura recibe lo suyo y lo de su gente; el Director, un solo correo con todas', async (t) => {
  const enviados = capturar(t), db = conJefaturas(), A = ctx(LUIS);
  C.crearCompromiso(db, { texto: 'Enviar reporte <b>videos</b>', responsables: [LUIS], fecha_limite: '2026-12-15' }, A);
  C.crearCompromiso(db, { texto: 'Cerrar liquidaciones', responsables: [VANE], fecha_limite: '2026-12-17' }, A);
  C.crearCompromiso(db, { texto: 'Conciliar bancos', responsables: [BARB], fecha_limite: '2026-12-14' }, A);
  await espera(); enviados.length = 0;
  C.procesoDiario(db, new Date('2026-12-15T00:10:00-03:00'));
  C.recordatoriosDiarios(db, new Date('2026-12-15T08:00:00-03:00'));
  await espera();
  const para = enviados.map((e) => e.to[0]).sort();
  assert.deepEqual(para, [DIRECTOR, LIS, LUIS].sort(), 'ni Vanessa ni Bárbara (no son jefatura) ni Hernán (sin nada hoy)');
  const lis = enviados.find((e) => e.to[0] === LIS);
  assert.match(lis.html, /Cerrar liquidaciones/); assert.match(lis.html, /Vanessa Sepúlveda/);
  assert.doesNotMatch(lis.html, /videos/, 'no ve lo de otra jefatura');
  const dir = enviados.find((e) => e.to[0] === DIRECTOR);
  ['videos', 'Cerrar liquidaciones', 'Conciliar bancos', 'Hernán González'].forEach((x) => assert.ok(dir.html.includes(x) && (x === 'Hernán González' || dir.text.includes(x)), x));
  assert.ok(!dir.html.includes('<b>videos</b>'), 'el texto se escapa');
  C.recordatoriosDiarios(db, new Date('2026-12-15T08:04:00-03:00'));
  await espera();
  assert.equal(enviados.length, 3, 'repetirlo el mismo día no duplica');
});

test('una tarea nueva de alguien del equipo se avisa a su jefatura; un reintento conserva la visual', async (t) => {
  const db = conJefaturas(); let falla = true; const enviados = [];
  process.env.RESEND_API_KEY = 'prueba';
  t.after(() => { delete process.env.RESEND_API_KEY; C._fijarReloj(null); });
  t.mock.method(Resend, 'enviarCorreoResend_', async (p) => { if (falla) throw new Error('caído'); enviados.push(p); return {}; });
  t.mock.method(console, 'error', () => {});
  C.crearVarios(db, { origen_ref: 'Reunión 14-12', tareas: [{ texto: 'Ordenar contratos', responsables: [VANE], fecha_limite: '2026-12-20' }] }, ctx(LUIS));
  await espera();
  falla = false;
  await N.procesarColaCorreo(db);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].to[0], LIS);
  assert.match(enviados[0].subject, /Vanessa Sepúlveda/);
  assert.match(enviados[0].html, /Cumplimiento de jefaturas/);
  assert.equal(log(db).find((l) => l.evento === 'CMP_NUEVAS').html, '', 'la visual no se queda guardada');
});

test('nadie manda por Resend sin pasar por el filtro', () => {
  const dir = path.join(__dirname, '..', 'logica');
  const directos = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'resend.js' && /enviarCorreoResend_\(/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  directos.filter((f) => f !== 'correoPodcast.js').forEach((f) => assert.match(fs.readFileSync(path.join(dir, f), 'utf8'), /correosPermitidos/, f));
});

test('cierre de la semana: felicita a cada jefatura y al Director; si el viernes es feriado, sale el jueves', async (t) => {
  const enviados = capturar(t), db = conJefaturas(), A = ctx(LUIS);
  agregarFila_(db, 'CONFIG_FERIADOS', { feriado_id: 'N', fecha: '2026-12-25', nombre: 'Navidad' });
  const crear = (texto, quien) => C.crearCompromiso(db, { texto, responsables: [quien], fecha_limite: '2026-12-23' }, A);
  const a = crear('Entregar minuta', LUIS), b = crear('Pagar imposiciones', LIS); crear('Informe secreto de Hernán', HER);
  reloj('2026-12-22T12:00:00');
  [[a, LUIS], [b, LIS]].forEach(([c, q]) => assert.equal(C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Lista', enlace: 'https://drive.google.com/x' } }, ctx(q)).estado, 'cumplido_a_tiempo'));
  await espera(); enviados.length = 0;
  assert.equal(C.felicitacionesSemana(db, new Date('2026-12-23T16:00:00-03:00')).enviados, 0, 'miércoles: todavía no');
  assert.equal(C.felicitacionesSemana(db, new Date('2026-12-25T16:00:00-03:00')).enviados, 0, 'feriado: no');
  C.felicitacionesSemana(db, new Date('2026-12-24T16:00:00-03:00'));
  C.felicitacionesSemana(db, new Date('2026-12-24T16:04:00-03:00'));
  await espera();
  assert.deepEqual(enviados.map((e) => e.to[0]).sort(), [DIRECTOR, HER, LIS, LUIS].sort(), 'uno por persona, sin repetir');
  assert.match(enviados.find((e) => e.to[0] === LUIS).subject, /Felicitaciones, Luis/);
  assert.match(enviados.find((e) => e.to[0] === LIS).html, /Compartes el primer lugar/, 'los empates comparten el puesto');
  enviados.forEach((e) => { assert.doesNotMatch(e.html, /secreto/, 'el marcador no muestra tareas'); assert.doesNotMatch(e.html, /NaN|undefined|null/); });
});

test('incentivo: el correo dice a cuánto sube el % si cierra hoy sus tareas, y no promete nada si no sube', () => {
  const Correo = require('../logica/correoJefaturas.js');
  const t = { codigo: 'CMP-2026-0001', texto: 'Enviar el informe', fecha: '2026-12-22', quien: '' };
  const yo = { email: 'a@x.cl', nombre: 'Ana Soto', pct: 67, lugar: 2, atrasadas: 0, semana: { cerradas: 0, a_tiempo: 0 } };
  const base = { nombre: 'Ana Soto', hoy: '2026-12-22', p: { ayer: [], hoy: [t], en2: [] }, mes: { pct: 67, semaforo: 'rojo', a_tiempo: 2, con_atraso: 0, atrasadas: 0, pendientes: 1, total: 3 },
    marcador: [Object.assign({}, yo, { email: 'b@x.cl', nombre: 'Berta', pct: 80, lugar: 1 }), yo], yo };
  assert.match(Correo.htmlPersona(Object.assign({ meta: { pct: 90, tareas: 1, lugar: 1 } }, base)), /subes a 90 % y pasas al 1\.º lugar/);
  assert.doesNotMatch(Correo.htmlPersona(Object.assign({ meta: null }, base)), /subes a/);
});
