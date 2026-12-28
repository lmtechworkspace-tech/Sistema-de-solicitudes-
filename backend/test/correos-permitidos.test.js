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

test('solo se permiten Cumplimiento de jefaturas, el podcast y los accesos que manda la administración', () => {
  ['CMP_RECORDATORIO', 'CMP_DIRECTOR', 'CMP_SEMANAL', 'PODCAST_INVITACION', 'ACCESO_SIGSO'].forEach((e) => assert.equal(correoPermitido(e), true, e));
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

test('09:00: cada jefatura recibe lo suyo y lo de su gente; el Director, un solo correo con todas', async (t) => {
  const enviados = capturar(t), db = conJefaturas(), A = ctx(LUIS);
  C.crearCompromiso(db, { texto: 'Enviar reporte <b>videos</b>', responsables: [LUIS], fecha_limite: '2026-12-15' }, A);
  C.crearCompromiso(db, { texto: 'Cerrar liquidaciones', responsables: [VANE], fecha_limite: '2026-12-17' }, A);
  C.crearCompromiso(db, { texto: 'Conciliar bancos', responsables: [BARB], fecha_limite: '2026-12-14' }, A);
  await espera(); enviados.length = 0;
  C.procesoDiario(db, new Date('2026-12-15T00:10:00-03:00'));
  C.recordatoriosDiarios(db, new Date('2026-12-15T09:00:00-03:00'));
  await espera();
  const para = enviados.map((e) => e.to[0]).sort();
  assert.deepEqual(para, [DIRECTOR, HER, LIS, LUIS].sort(), 'ni Vanessa ni Bárbara (no son jefatura); Hernán sí, aunque esté al día');
  const lis = enviados.find((e) => e.to[0] === LIS);
  assert.match(lis.html, /Cerrar liquidaciones/); assert.match(lis.html, /Vanessa Sepúlveda/);
  assert.doesNotMatch(lis.html, /videos/, 'no ve lo de otra jefatura');
  const dir = enviados.find((e) => e.to[0] === DIRECTOR);
  ['videos', 'Cerrar liquidaciones', 'Conciliar bancos', 'Hernán González'].forEach((x) => assert.ok(dir.html.includes(x) && (x === 'Hernán González' || dir.text.includes(x)), x));
  assert.ok(!dir.html.includes('<b>videos</b>'), 'el texto se escapa');
  C.recordatoriosDiarios(db, new Date('2026-12-15T09:04:00-03:00'));
  await espera();
  assert.match(enviados.find((e) => e.to[0] === HER).subject, /al día/);
  assert.equal(enviados.length, 4, 'repetirlo el mismo día no duplica');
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

test('horarios: 09:00 y 16:00 solo en días hábiles; el lunes trae lo del fin de semana y la tarde, lo cerrado', async (t) => {
  const enviados = capturar(t), db = conJefaturas(), A = ctx(LUIS);
  agregarFila_(db, 'CONFIG_FERIADOS', { feriado_id: 'N', fecha: '2026-12-25', nombre: 'Navidad' });
  const enviar = async (dia, momento) => {
    enviados.length = 0;
    C.recordatoriosDiarios(db, new Date(dia + 'T' + (momento === 'tarde' ? '16' : '09') + ':00:00-03:00'), momento);
    await espera();
    return enviados.slice();
  };
  C.crearCompromiso(db, { texto: 'Informe del domingo', responsables: [LUIS], fecha_limite: '2026-12-20' }, A);
  const c = C.crearCompromiso(db, { texto: 'Pagar imposiciones', responsables: [LIS], fecha_limite: '2026-12-21' }, A);
  await espera();
  for (const dia of ['2026-12-19', '2026-12-20', '2026-12-25']) for (const m of ['manana', 'tarde']) assert.equal((await enviar(dia, m)).length, 0, dia + ' ' + m);
  const viernes = await enviar('2026-12-18', 'manana');
  assert.match(viernes.find((e) => e.to[0] === LUIS).html, /Informe del domingo/, 'lo que vence el domingo se avisa el viernes');
  const lunes = await enviar('2026-12-21', 'manana');
  assert.match(lunes.find((e) => e.to[0] === LUIS).text, /Vencido sin cerrar[\s\S]*Informe del domingo/);
  reloj('2026-12-21T12:00:00');
  C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Lista', enlace: 'https://drive.google.com/x' } }, ctx(LIS));
  const tarde = await enviar('2026-12-21', 'tarde');
  assert.deepEqual(tarde.map((e) => e.to[0]).sort(), [DIRECTOR, HER, LIS, LUIS].sort(), 'la tarde sale aunque ya salió la mañana');
  assert.match(tarde.find((e) => e.to[0] === LIS).subject, /Hoy cerraste 1 tarea/);
  assert.match(tarde.find((e) => e.to[0] === DIRECTOR).html, /Hoy las jefaturas cerraron 1 tarea/);
  assert.equal((await enviar('2026-12-21', 'tarde')).length, 0, 'no se repite');
  const cierre = await enviar('2026-12-24', 'tarde');
  assert.equal(cierre.length, 4, 'un solo correo por persona el último día hábil');
  assert.match(cierre.find((e) => e.to[0] === DIRECTOR).subject, /Así cerró la semana/);
  viernes.concat(lunes, tarde, cierre).forEach((e) => assert.doesNotMatch(e.html, /NaN|undefined|null/));
});
