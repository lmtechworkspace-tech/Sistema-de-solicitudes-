'use strict';

/**
 * % de cumplimiento de jefaturas — 2026-12-21 (pedido de Luis):
 *  - reinicio: las cumplidas del mes sin prueba de unas personas vuelven a 0
 *    («Falta la prueba») y, si suben la prueba hasta el plazo, recuperan el
 *    cierre que tenían (ninguna fecha se mueve);
 *  - fechas estables: el responsable pone una vez la fecha de sus tareas sin
 *    fecha (hasta 60 días) y el más plazo se pide antes de vencer;
 *  - avisos: franja con lo que falta, correo de tareas sin fecha, resumen
 *    semanal de pruebas para la gestión;
 *  - permisos: el Director crea tareas; cerrar lo ajeno pide motivo.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/cumplimientoJefaturas');
const N = require('../logica/notificaciones');
const { ACCIONES } = require('../server/router');

const DIRECTOR = 'director@homepymes.cl';
const ADMIN = 'luis@homepymes.cl';
const LIS = 'lisseth@homepymes.cl';
const HER = 'hernan@homepymes.cl';

function ctx(email, rol) { return { email, emails: [email], rol: rol || 'DEV', modulos: [] }; }
function relojEn(fechaHora) { C._fijarReloj(() => new Date(fechaHora + '-03:00')); }
function fila(db, id) { return leerFilas_(db, 'CMP_COMPROMISOS', COLUMNAS.CMP_COMPROMISOS).find((c) => c.compromiso_id === id); }
function bitacora(db, id) { return leerFilas_(db, 'CMP_BITACORA', COLUMNAS.CMP_BITACORA).filter((b) => b.entidad_id === id); }

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[DIRECTOR, 'Rogelio'], [ADMIN, 'Luis Mendoza'], [LIS, 'Lisseth Vílchez'], [HER, 'Hernán González']].forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  relojEn('2026-12-01T10:00:00');
  C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro@homepymes.cl', 'ADM'));
  [[DIRECTOR, 'Rogelio', false, 0], [ADMIN, 'Luis Mendoza', true, 1], [LIS, 'Lisseth Vílchez', true, 2], [HER, 'Hernán González', true, 3]]
    .forEach(([e, n, j, o]) => C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: o }, ctx(ADMIN)));
  return db;
}
function capturarCorreos(fn) {
  const original = N.enviarCorreoModulo;
  const enviados = [];
  N.enviarCorreoModulo = (db, o) => { enviados.push(o); return null; };
  try { fn(enviados); } finally { N.enviarCorreoModulo = original; }
  return enviados;
}

test('R01 · reinicio: solo las cumplidas sin prueba vuelven a 0 y, con prueba dentro del plazo, recuperan su resultado', () => {
  ['cmpReiniciarSinPrueba', 'cmpPonerFechas'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
  const db = crearDb();
  const sinPrueba = C.crearCompromiso(db, { texto: 'Enviar la planilla de apertura', responsables: [LIS], fecha_limite: '2026-12-10' }, ctx(ADMIN));
  const conPrueba = C.crearCompromiso(db, { texto: 'Pagar imposiciones en Previred', responsables: [LIS], fecha_limite: '2026-12-11' }, ctx(ADMIN));
  const atrasada = C.crearCompromiso(db, { texto: 'Cargar la asistencia de noviembre', responsables: [LIS], fecha_limite: '2026-12-05' }, ctx(ADMIN));
  // Cerradas como antes del 20-12: con un comentario.
  relojEn('2026-12-09T12:00:00');
  agregarFila_(db, 'CMP_EVIDENCIAS', { evidencia_id: 'E1', compromiso_id: sinPrueba.compromiso_id, tipo: 'comentario', contenido: 'Enviada por correo', es_cierre: true, subido_por: LIS, subido_en: '2026-12-09T15:00:00Z' });
  require('../db/sqliteRepo').actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', sinPrueba.compromiso_id, { fecha_cierre_real: '2026-12-09T15:00:00Z', cerrado_por: LIS });
  C.cerrarCompromiso(db, { compromiso_id: conPrueba.compromiso_id, evidencia: { comentario: 'Pagadas', enlace: 'https://drive.example/previred.pdf' } }, ctx(LIS));
  relojEn('2026-12-08T12:00:00');
  agregarFila_(db, 'CMP_EVIDENCIAS', { evidencia_id: 'E3', compromiso_id: atrasada.compromiso_id, tipo: 'comentario', contenido: 'Marcado hecho en la minuta MIN-2026-01 el 2026-12-08.', es_cierre: true, subido_por: LIS, subido_en: '2026-12-08T15:00:00Z' });
  require('../db/sqliteRepo').actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', atrasada.compromiso_id, { fecha_cierre_real: '2026-12-08T15:00:00Z', cerrado_por: LIS });

  relojEn('2026-12-21T10:00:00');
  const antes = C.getCompromiso(db, { compromiso_id: sinPrueba.compromiso_id }, ctx(ADMIN));
  assert.equal(antes.estado, 'cumplido_a_tiempo');
  assert.equal(antes.sin_prueba, true);
  assert.equal(C.getCompromiso(db, { compromiso_id: conPrueba.compromiso_id }, ctx(ADMIN)).sin_prueba, false);

  // Simulación: lista exacta, sin tocar nada.
  const sim = C.reiniciarSinPrueba(db, { personas: [LIS], periodo_id: '2026-12', hasta: '2026-12-31', simular: true }, ctx(ADMIN));
  assert.equal(sim.simulado, true);
  assert.deepEqual(sim.tareas.map((t) => t.codigo).sort(), [sinPrueba.codigo, atrasada.codigo].sort());
  assert.equal(C.getCompromiso(db, { compromiso_id: sinPrueba.compromiso_id }, ctx(ADMIN)).estado, 'cumplido_a_tiempo');
  // Validaciones: plazo dentro del mes, nadie se reinicia a sí mismo, solo la gestión.
  assert.match(C.reiniciarSinPrueba(db, { personas: [LIS], periodo_id: '2026-12', hasta: '2027-01-05' }, ctx(ADMIN)).message, /2026-12-31/);
  assert.equal(C.reiniciarSinPrueba(db, { personas: [ADMIN], periodo_id: '2026-12', hasta: '2026-12-31' }, ctx(ADMIN))._forbidden, true);
  assert.equal(C.reiniciarSinPrueba(db, { personas: [HER], periodo_id: '2026-12', hasta: '2026-12-31' }, ctx(LIS))._forbidden, true);

  let r;
  const correos = capturarCorreos(() => { r = C.reiniciarSinPrueba(db, { personas: [LIS], periodo_id: '2026-12', hasta: '2026-12-31' }, ctx(ADMIN)); });
  assert.equal(r.total, 2);
  assert.equal(correos.length, 1);
  assert.equal(correos[0].destinatario, LIS);
  assert.match(correos[0].cuerpo, /2026-12-31/);
  const v = C.getCompromiso(db, { compromiso_id: sinPrueba.compromiso_id }, ctx(ADMIN));
  assert.equal(v.estado, 'vencido');
  assert.deepEqual(v.falta_prueba, { hasta: '2026-12-31', cierre_previo: '2026-12-09', vigente: true });
  assert.equal(fila(db, sinPrueba.compromiso_id).fecha_limite, '2026-12-10', 'la fecha no se mueve');
  assert.ok(bitacora(db, sinPrueba.compromiso_id).some((b) => b.accion === 'reinicio_sin_prueba'));
  assert.equal(C.getCompromiso(db, { compromiso_id: conPrueba.compromiso_id }, ctx(ADMIN)).estado, 'cumplido_a_tiempo', 'la que tenía prueba no se toca');
  const av = C.inicio(db, {}, ctx(LIS)).avisos;
  assert.equal(av.falta_prueba, 2);
  assert.equal(av.falta_prueba_hasta, '2026-12-31');
  // Ya se hizo: no pide más plazo ni se deriva, solo se sube la prueba.
  assert.match(C.solicitarReprogramacion(db, { compromiso_id: sinPrueba.compromiso_id, fecha_nueva: '2026-12-30', motivo: 'Otra semana' }, ctx(LIS)).message, /falta la prueba/);
  assert.match(C.derivarCompromiso(db, { compromiso_id: sinPrueba.compromiso_id, a_email: HER, motivo: 'Vacaciones' }, ctx(LIS)).message, /falta la prueba/);

  // Sube la prueba dentro del plazo: recupera su cierre del 09-12 (a tiempo).
  relojEn('2026-12-22T10:00:00');
  const reg = C.cerrarCompromiso(db, { compromiso_id: sinPrueba.compromiso_id, evidencia: { comentario: 'Correo a los clientes', enlace: 'https://mail.example/apertura' } }, ctx(LIS));
  assert.equal(reg.estado, 'cumplido_a_tiempo');
  assert.equal(reg.fecha_cierre_real, '2026-12-09');
  assert.equal(reg.falta_prueba, null);
  assert.ok(bitacora(db, sinPrueba.compromiso_id).some((b) => b.accion === 'regularizar_prueba'));

  // Pasado el plazo, se cierra como cualquier tarea: hoy, con atraso.
  relojEn('2027-01-02T10:00:00');
  const tarde = C.getCompromiso(db, { compromiso_id: atrasada.compromiso_id }, ctx(ADMIN));
  assert.equal(tarde.falta_prueba.vigente, false);
  C._fijarReloj(null);
});

test('R02 · el reinicio no se hace sobre un mes cerrado', () => {
  const db = crearDb();
  relojEn('2027-01-02T10:00:00');
  agregarFila_(db, 'CMP_PERIODOS', { periodo_id: '2026-12', estado: 'CERRADO', cerrado_en: '2027-01-01T12:00:00Z' });
  assert.match(C.reiniciarSinPrueba(db, { personas: [LIS], periodo_id: '2026-12', hasta: '2027-01-05' }, ctx(ADMIN)).message, /cerrado/);
  C._fijarReloj(null);
});

test('R03 · poner fecha: el responsable una vez (hasta 60 días), la gestión sin tope; después solo con más plazo', () => {
  const db = crearDb();
  relojEn('2026-12-21T10:00:00');
  const a = C.crearCompromiso(db, { texto: 'Ordenar las carpetas de contratos', responsables: [LIS] }, ctx(ADMIN));
  const b = C.crearCompromiso(db, { texto: 'Revisar el reglamento interno', responsables: [LIS] }, ctx(ADMIN));
  const h = C.crearCompromiso(db, { texto: 'Calendario de visitas a obras', responsables: [HER] }, ctx(ADMIN));
  assert.equal(a.estado, 'borrador');
  assert.equal(C.inicio(db, {}, ctx(LIS)).avisos.sin_fecha, 2);
  // Un borrador no se cierra.
  assert.match(C.cerrarCompromiso(db, { compromiso_id: a.compromiso_id, evidencia: { comentario: 'Hecho', enlace: 'https://x.example' } }, ctx(LIS)).message, /sin fecha/);
  // Validaciones (si una falla, no se pone ninguna).
  const malo = C.ponerFechas(db, { fechas: [{ compromiso_id: a.compromiso_id, fecha_limite: '2026-12-28' }, { compromiso_id: b.compromiso_id, fecha_limite: '2027-03-30' }] }, ctx(LIS));
  assert.equal(malo.codigo, 'LINEAS_CON_ERROR');
  assert.equal(fila(db, a.compromiso_id).fecha_limite, '');
  assert.match(C.ponerFechas(db, { fechas: [{ compromiso_id: h.compromiso_id, fecha_limite: '2026-12-28' }] }, ctx(LIS)).message, /no es tuya/);
  assert.match(C.ponerFechas(db, { fechas: [{ compromiso_id: a.compromiso_id, fecha_limite: '2026-12-01' }] }, ctx(LIS)).message, /anterior a hoy/);
  const ok = C.ponerFechas(db, { fechas: [{ compromiso_id: a.compromiso_id, fecha_limite: '2026-12-28' }, { compromiso_id: b.compromiso_id, fecha_limite: '2027-01-15' }] }, ctx(LIS));
  assert.deepEqual(ok.puestas.map((x) => x.estado), ['pendiente', 'pendiente']);
  assert.ok(bitacora(db, a.compromiso_id).some((x) => x.accion === 'fijar_fecha_responsable'));
  assert.equal(C.inicio(db, {}, ctx(LIS)).avisos.sin_fecha, 0);
  // Una sola vez: ya tiene fecha.
  assert.match(C.ponerFechas(db, { fechas: [{ compromiso_id: a.compromiso_id, fecha_limite: '2026-12-30' }] }, ctx(LIS)).message, /ya tiene fecha/);
  // La gestión, sin el tope de 60 días.
  assert.ok(C.ponerFechas(db, { fechas: [{ compromiso_id: h.compromiso_id, fecha_limite: '2027-04-30' }] }, ctx(ADMIN)).puestas);
  C._fijarReloj(null);
});

test('R04 · más plazo solo antes de vencer', () => {
  const db = crearDb();
  relojEn('2026-12-15T10:00:00');
  const c = C.crearCompromiso(db, { texto: 'Entregar el informe de proveedores', responsables: [LIS], fecha_limite: '2026-12-18' }, ctx(ADMIN));
  relojEn('2026-12-21T10:00:00');
  const r = C.solicitarReprogramacion(db, { compromiso_id: c.compromiso_id, fecha_nueva: '2026-12-29', motivo: 'Falta la firma del cliente' }, ctx(LIS));
  assert.equal(r.codigo, 'YA_VENCIDA');
  C._fijarReloj(null);
});

test('R05 · el Director crea tareas; cerrar la tarea de otra persona pide motivo', () => {
  const db = crearDb();
  relojEn('2026-12-21T10:00:00');
  const c = C.crearCompromiso(db, { texto: 'Preparar la propuesta para Ecomac', responsables: [HER], fecha_limite: '2026-12-28' }, ctx(DIRECTOR));
  assert.ok(c.compromiso_id, 'el Director crea');
  const varias = C.crearVarios(db, { origen_ref: 'Reunión semanal 21-12', tareas: [{ texto: 'Revisar contratos de diciembre', responsables: [LIS], fecha_limite: '2026-12-29' }] }, ctx(DIRECTOR));
  assert.equal(varias.creadas.length, 1);
  const sin = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Enviada', enlace: 'https://x.example/p' } }, ctx(ADMIN));
  assert.match(sin.message, /por qué la cierras/);
  const con = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, motivo: 'Hernán la envió y me pidió cerrarla', evidencia: { comentario: 'Enviada', enlace: 'https://x.example/p' } }, ctx(ADMIN));
  assert.equal(con.estado, 'cumplido_a_tiempo');
  assert.ok(bitacora(db, c.compromiso_id).some((x) => x.accion === 'cerrar' && /me pidió/.test(x.despues)));
  C._fijarReloj(null);
});

test('R06 · correos: sin fecha una vez al mes y resumen de pruebas los viernes', () => {
  const db = crearDb();
  relojEn('2026-12-21T10:00:00');
  C.guardarAjustes(db, { aviso_fechas_hasta: '2026-12-31' }, ctx(ADMIN));
  C.crearCompromiso(db, { texto: 'Ordenar las carpetas de contratos', responsables: [LIS] }, ctx(ADMIN));
  const c = C.crearCompromiso(db, { texto: 'Enviar el informe de accidentabilidad', responsables: [HER], fecha_limite: '2026-12-24' }, ctx(ADMIN));
  relojEn('2026-12-23T10:00:00');
  C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Enviado a Mutual', enlace: 'https://mutual.example/informe' } }, ctx(HER));
  relojEn('2026-12-21T08:00:00');
  let lunes;
  const enLunes = capturarCorreos(() => { lunes = C.recordatoriosDiarios(db); });
  const sinFecha = enLunes.filter((x) => x.evento === 'CMP_SIN_FECHA');
  assert.equal(sinFecha.length, 1);
  assert.equal(sinFecha[0].destinatario, LIS);
  assert.match(sinFecha[0].cuerpo, /2026-12-31/);
  assert.match(sinFecha[0].solicitudId, /2026-12$/, 'una vez al mes');
  assert.equal(lunes.semanal, 0);
  relojEn('2026-12-25T08:00:00');
  const viernes = capturarCorreos(() => C.recordatoriosDiarios(db)).filter((x) => x.evento === 'CMP_SEMANAL');
  assert.deepEqual(viernes.map((x) => x.destinatario).sort(), [ADMIN, DIRECTOR].sort());
  assert.match(viernes[0].cuerpo, /\[enlace\]/);
  C._fijarReloj(null);
});

test('R07 · el reinicio puede dejar fuera tareas puntuales de la lista', () => {
  const db = crearDb();
  const repo = require('../db/sqliteRepo');
  const a = C.crearCompromiso(db, { texto: 'Evaluar la herramienta de redes', responsables: [HER], fecha_limite: '2026-12-10' }, ctx(ADMIN));
  const b = C.crearCompromiso(db, { texto: 'Contactar al proveedor de material', responsables: [HER], fecha_limite: '2026-12-11' }, ctx(ADMIN));
  [a, b].forEach((c, i) => {
    agregarFila_(db, 'CMP_EVIDENCIAS', { evidencia_id: 'EX' + i, compromiso_id: c.compromiso_id, tipo: 'comentario', contenido: 'Hecho', es_cierre: true, subido_por: HER, subido_en: '2026-12-09T15:00:00Z' });
    repo.actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', c.compromiso_id, { fecha_cierre_real: '2026-12-09T15:00:00Z', cerrado_por: HER });
  });
  relojEn('2026-12-21T10:00:00');
  let r;
  capturarCorreos(() => { r = C.reiniciarSinPrueba(db, { personas: [HER], periodo_id: '2026-12', hasta: '2026-12-31', excluir: [a.compromiso_id] }, ctx(ADMIN)); });
  assert.deepEqual(r.tareas.map((t) => t.codigo), [b.codigo]);
  assert.equal(C.getCompromiso(db, { compromiso_id: a.compromiso_id }, ctx(ADMIN)).estado, 'cumplido_a_tiempo', 'la excluida no se toca');
  assert.ok(C.getCompromiso(db, { compromiso_id: b.compromiso_id }, ctx(ADMIN)).falta_prueba);
  C._fijarReloj(null);
});
