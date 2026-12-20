'use strict';

/**
 * % de cumplimiento de jefaturas — 2026-12-20:
 *  - privacidad: entre jefaturas se comparte el %, no las tareas (el resumen,
 *    la ficha y las reuniones);
 *  - reunión de jefaturas 18-12: «dos partes del %: actividades diarias según
 *    el descriptor de cargo y tareas extra». Regla «cada día hábil», lectura
 *    del descriptor vigente con su frecuencia sugerida y conversión en
 *    actividades del cargo;
 *  - marcar varias tareas hechas con un solo comentario.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/cumplimientoJefaturas');
const M = require('../logica/cumplimientoJefaturasMotor');
const { ACCIONES } = require('../server/router');

const DIRECTOR = 'director@homepymes.cl';
const ADMIN = 'luis@homepymes.cl';
const LIS = 'lisseth@homepymes.cl'; // jefatura
const ANA = 'ana@homepymes.cl'; // de Lisseth
const HER = 'hernan@homepymes.cl'; // jefatura
const PEDRO = 'pedro@homepymes.cl'; // de Hernán

function ctx(email, rol) { return { email, emails: [email], rol: rol || 'DEV', modulos: [] }; }
function relojEn(fechaHora) { C._fijarReloj(() => new Date(fechaHora + '-03:00')); }
function compromisos(db) { return leerFilas_(db, 'CMP_COMPROMISOS', COLUMNAS.CMP_COMPROMISOS); }

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[DIRECTOR, 'Rogelio'], [ADMIN, 'Luis'], [LIS, 'Lisseth'], [ANA, 'Ana'], [HER, 'Hernán'], [PEDRO, 'Pedro']].forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  agregarFila_(db, 'JEFATURAS', { jefatura_id: 'J1', jefe_email: LIS, subordinado_email: ANA, activo: true });
  agregarFila_(db, 'JEFATURAS', { jefatura_id: 'J2', jefe_email: HER, subordinado_email: PEDRO, activo: true });
  ['2026-12-08', '2026-12-25', '2027-01-01'].forEach((f, i) => agregarFila_(db, 'CONFIG_FERIADOS', { feriado_id: 'F' + i, fecha: f, nombre: 'feriado' }));
  relojEn('2026-12-14T10:00:00');
  C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro@homepymes.cl', 'ADM'));
  [[DIRECTOR, 'Rogelio', false, 0], [ADMIN, 'Luis', true, 1], [LIS, 'Lisseth', true, 2], [HER, 'Hernán', true, 3], [ANA, 'Ana', false, 9], [PEDRO, 'Pedro', false, 9]]
    .forEach(([e, n, j, o]) => C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: o }, ctx(ADMIN)));
  return db;
}
function conTareas(db) {
  const A = ctx(ADMIN);
  const t = (texto, quien, fecha, ref) => C.crearCompromiso(db, { texto, responsables: [quien], fecha_limite: fecha, origen_ref: ref || 'Reunión 14-12', confirmar_duplicado: true }, A);
  const lis1 = t('Enviar planilla de vacaciones', LIS, '2026-12-15');
  t('Revisar contratos de Precon', LIS, '2026-12-28');
  const her1 = t('Listado de OT para contratistas', HER, '2026-12-15');
  t('Planificación Gestión Integral 2027', HER, '2026-12-29');
  t('Capacitar a Pedro en GDE', PEDRO, '2026-12-22');
  t('Ordenar carpetas de clientes', ANA, '2026-12-22');
  C.cerrarCompromiso(db, { compromiso_id: lis1.compromiso_id, evidencia: { comentario: 'Enviada a RR.HH.', enlace: 'https://drive.google.com/evidencia' } }, ctx(LIS));
  relojEn('2026-12-16T10:00:00'); // vence lo de Hernán del 15
  C.procesoDiario(db, new Date('2026-12-16T10:00:00-03:00'));
  relojEn('2026-12-16T10:00:00');
  return { her1 };
}

test.afterEach(() => C._fijarReloj(null));

test('P01 · el resumen: una jefatura ve el % de todas, pero las tareas y conteos solo suyos y de su gente', () => {
  const db = crearDb();
  conTareas(db);
  const t = C.tablero(db, { periodo_id: '2026-12' }, ctx(LIS));
  assert.equal(t.alcance, 'propio');
  const her = t.tarjetas.find((x) => x.persona_id === HER);
  const lis = t.tarjetas.find((x) => x.persona_id === LIS);
  assert.equal(her.privada, true);
  assert.equal(her.pct_total, 0, 'el % de otra jefatura sí se ve (incentiva la competencia)');
  ['tareas', 'vencidos', 'n', 'resultado'].forEach((k) => assert.equal(her[k], undefined, 'no viaja ' + k + ' de otra jefatura'));
  assert.equal(lis.privada, false);
  assert.equal(lis.propia, true);
  assert.ok(lis.tareas && lis.tareas.total === 2, 'lo suyo viene completo');
  // Arriba, los totales son los de Lisseth y Ana (2 + 1); los de Hernán y Pedro no.
  assert.equal(t.tareas.total, 3);
  // El Director ve todo.
  const td = C.tablero(db, { periodo_id: '2026-12' }, ctx(DIRECTOR));
  assert.equal(td.alcance, 'todo');
  assert.equal(td.tareas.total, 6);
  assert.ok(td.tarjetas.every((x) => !x.privada && x.tareas));
});

test('P02 · la ficha: la propia, la de su gente y la gestión; la de otra jefatura o su gente no', () => {
  const db = crearDb();
  conTareas(db);
  assert.ok(!C.detalleJefatura(db, { persona_email: LIS }, ctx(LIS))._forbidden);
  assert.ok(!C.detalleJefatura(db, { persona_email: ANA }, ctx(LIS))._forbidden, 'su gente sí');
  assert.ok(C.detalleJefatura(db, { persona_email: HER }, ctx(LIS))._forbidden, 'otra jefatura no');
  assert.ok(C.detalleJefatura(db, { persona_email: PEDRO }, ctx(LIS))._forbidden, 'la gente de otra jefatura no');
  assert.ok(C.detalleJefatura(db, { persona_email: LIS }, ctx(ANA))._forbidden, 'un integrante no ve a su jefa');
  assert.ok(!C.detalleJefatura(db, { persona_email: HER }, ctx(ADMIN))._forbidden);
  assert.match(C.detalleJefatura(db, { persona_email: HER }, ctx(LIS)).message, /solo su %/);
});

test('P03 · reuniones: cada jefatura ve solo sus tareas y las de su gente en cada reunión', () => {
  const db = crearDb();
  const { her1 } = conTareas(db);
  const lis = C.reuniones(db, {}, ctx(LIS));
  const textos = lis.reuniones.reduce((a, g) => a.concat(g.tareas.map((x) => x.texto)), []);
  assert.deepEqual(textos.sort(), ['Enviar planilla de vacaciones', 'Ordenar carpetas de clientes', 'Revisar contratos de Precon']);
  assert.ok(!lis.reuniones.some((g) => g.personas.indexOf('Hernán') !== -1), 'ni el nombre de Hernán aparece en sus reuniones');
  assert.equal(C.reuniones(db, {}, ctx(DIRECTOR)).reuniones[0].tareas.length, 6);
  // Y la tarea de otra jefatura tampoco se abre por su id.
  assert.ok(C.getCompromiso(db, { compromiso_id: her1.compromiso_id }, ctx(LIS))._forbidden);
});

test('P04 · regla «cada día hábil»: todos los hábiles del mes, y se crean solo los próximos 7 días', () => {
  // Diciembre 2026 con el 8 y el 25 feriados: 23 hábiles - 2 = 21.
  const dias = M.fechasDePlantilla({ regla: 'diaria' }, '2026-12', ['2026-12-08', '2026-12-25']);
  assert.equal(dias.length, 21);
  assert.ok(dias.indexOf('2026-12-08') === -1 && dias.indexOf('2026-12-12') === -1);
  assert.equal(M.describirRegla({ regla: 'diaria' }), 'Cada día hábil');
  assert.equal(M.validarRegla({ regla: 'diaria' }), '');

  const db = crearDb();
  relojEn('2026-12-21T09:00:00'); // lunes
  const v = C.guardarPlantillaFija(db, { persona_email: LIS, texto: 'Revisar la asistencia del personal', regla: 'diaria', dia: 9, ajuste: 'antes' }, ctx(DIRECTOR));
  assert.equal(v.estado, 'APROBADA');
  assert.equal(v.frecuencia, 'diaria');
  assert.equal(v.dia, null, 'la diaria no guarda día');
  // 21 al 28 de diciembre: 21, 22, 23, 24, (25 feriado), 28 → 5.
  const creadas = compromisos(db).filter((c) => c.plantilla_id === v.plantilla_id).map((c) => c.fecha_limite).sort();
  assert.deepEqual(creadas, ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28']);
  assert.match(compromisos(db).find((c) => c.fecha_limite === '2026-12-21').texto, /· 21-12$/);
  // Al día siguiente el proceso diario agrega el que entra a la ventana, sin repetir.
  C.procesoDiario(db, new Date('2026-12-22T00:10:00-03:00'));
  const despues = compromisos(db).filter((c) => c.plantilla_id === v.plantilla_id).map((c) => c.fecha_limite).sort();
  assert.deepEqual(despues, ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29']);
  // En la vista viene como actividad del cargo diaria.
  relojEn('2026-12-22T10:00:00');
  const mias = C.detalleJefatura(db, { persona_email: LIS }, ctx(LIS)).tareas.filter((x) => x.plantilla_id === v.plantilla_id);
  assert.ok(mias.length && mias.every((x) => x.tipo === 'fija' && x.frecuencia === 'diaria'));
});

test('P05 · frecuencia sugerida desde el texto del descriptor', () => {
  const r = (t) => { const x = C.reglaSugerida_(t); return x ? x.regla + (x.dia ? ':' + x.dia : '') : 'eventual'; };
  assert.equal(r('Revisar diariamente la asistencia del personal'), 'diaria');
  assert.equal(r('Controlar todos los días el correo de clientes'), 'diaria');
  assert.equal(r('Reunión semanal con el equipo de terreno'), 'semanal:1');
  assert.equal(r('Enviar el informe cada viernes'), 'semanal:5');
  assert.equal(r('Preparar la planilla de apertura el día 30 de cada mes'), 'dia_mes:30');
  assert.equal(r('Cierre de mes de las cuentas'), 'ultimo_habil');
  assert.equal(r('Atender reclamos cuando se presenten'), 'eventual');
  assert.equal(r('Emitir liquidaciones de sueldo'), 'dia_habil:5');
});

function conDescriptor(db, email, cargo, funciones, items) {
  const pid = 'P-' + email;
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: pid, usuario_email: email, nombre: email, cargo, activa: true, estado: 'ACTIVA' });
  agregarFila_(db, 'SGC_DESCRIPTORES', { descriptor_id: 'D-' + email, persona_id: pid, version: 'v02', funciones, items_responsabilidades: JSON.stringify(items || []), vigente: true, fecha: '2026-11-01' });
}

test('P06 · descriptores: estado por persona, funciones con su regla y conversión en actividades del cargo', () => {
  const db = crearDb();
  relojEn('2026-12-21T09:00:00');
  conDescriptor(db, LIS, 'Encargada de Administración',
    '- Revisar diariamente la asistencia del personal\n- Emitir liquidaciones de sueldo\n- Atender requerimientos cuando se presenten',
    ['Enviar el F30 de cada cliente el día 10', 'Revisar diariamente la asistencia del personal']);
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'P-her', usuario_email: HER, nombre: 'Hernán', cargo: 'Operaciones', activa: true });
  const A = ctx(ADMIN);
  let x = C.descriptores(db, {}, A);
  const est = (e) => x.personas.find((p) => p.email === e).estado;
  assert.equal(est(LIS), 'sin_actividades');
  assert.equal(est(HER), 'sin_descriptor', 'Hernán tiene ficha pero no descriptor (el que faltaba el 18-12)');
  assert.equal(est(PEDRO), 'sin_ficha');
  assert.ok(x.resumen.sin_descriptor >= 2);
  assert.ok(!x.personas.some((p) => p.email === DIRECTOR), 'el Director no se mide: no aparece en descriptores');
  assert.equal(x.personas[0].estado, 'sin_actividades', 'primero lo que se puede pasar ya');
  // Detalle de Lisseth: 4 funciones (la repetida en funciones e ítems va una vez), una eventual.
  x = C.descriptores(db, { persona_email: LIS }, A);
  const f = x.personas[0].funciones;
  assert.equal(f.length, 4);
  assert.equal(f.find((y) => /asistencia/.test(y.texto)).regla_sugerida, 'diaria');
  assert.equal(f.find((y) => /F30/.test(y.texto)).regla_sugerida, 'dia_mes');
  assert.ok(f.find((y) => /cuando/.test(y.texto)).eventual);
  // El administrador convierte dos: desde el 20-12 quedan aprobadas y crean sus tareas.
  const r = C.crearDesdeDescriptor(db, { persona_email: LIS, items: [
    { texto: 'Revisar la asistencia del personal', regla: 'diaria' },
    { texto: 'Enviar el F30 de cada cliente', regla: 'dia_mes', dia: 10 }
  ] }, A);
  assert.equal(r.creadas.length, 2);
  assert.ok(r.creadas.every((c) => c.estado === 'APROBADA'));
  assert.ok(r.aprobadas);
  assert.ok(r.tareas_nuevas >= 5);
  x = C.descriptores(db, { persona_email: LIS }, A);
  assert.equal(x.personas[0].estado, 'parcial');
  assert.equal(x.personas[0].actividades.aprobadas, 2);
  assert.ok(x.personas[0].funciones.find((y) => /asistencia/.test(y.texto)).ya_es_fija);
  // Una línea mala: no se crea ninguna.
  const malo = C.crearDesdeDescriptor(db, { persona_email: LIS, items: [{ texto: 'Emitir liquidaciones', regla: 'dia_habil', dia: 5 }, { texto: 'Algo', regla: 'semanal', dia: 9 }] }, A);
  assert.equal(malo.codigo, 'LINEAS_CON_ERROR');
  assert.equal(leerFilas_(db, 'CMP_PLANTILLAS_FIJAS', COLUMNAS.CMP_PLANTILLAS_FIJAS).length, 2);
  // Solo la gestión convierte; una jefatura ve su propio estado, no el de otra.
  assert.ok(C.crearDesdeDescriptor(db, { persona_email: LIS, items: [{ texto: 'x x x x x', regla: 'diaria' }] }, ctx(LIS))._forbidden);
  const suyo = C.descriptores(db, {}, ctx(LIS)).personas.map((p) => p.email).sort();
  assert.deepEqual(suyo, [ANA, LIS].sort());
  assert.ok(compromisos(db).some((c) => c.tipo === 'fija' && c.fecha_limite === '2027-01-08'), 'F30: el 10 de enero es domingo → viernes 8');
  assert.ok(compromisos(db).filter((c) => /asistencia/.test(c.texto)).length >= 5);
});

test('P07 · marcar varias hechas con un comentario; lo ajeno no se cierra', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const a = C.crearCompromiso(db, { texto: 'Revisar planillas de IVA', responsables: [LIS], fecha_limite: '2026-12-18' }, A);
  const b = C.crearCompromiso(db, { texto: 'Subir estados de pago', responsables: [LIS], fecha_limite: '2026-12-18' }, A);
  const h = C.crearCompromiso(db, { texto: 'Visita a obra Precon', responsables: [HER], fecha_limite: '2026-12-18' }, A);
  // 20-12: el comentario solo no alcanza: la misma prueba (enlace o archivos) vale para todas.
  assert.equal(C.cerrarVarios(db, { ids: [a.compromiso_id], comentario: 'Hecho' }, ctx(LIS)).codigo, 'FALTA_PRUEBA');
  const r = C.cerrarVarios(db, { ids: [a.compromiso_id, b.compromiso_id, h.compromiso_id], evidencia: { comentario: 'Hecho y subido a la carpeta de diciembre', enlace: 'https://drive.google.com/dic' } }, ctx(LIS));
  assert.equal(r.hechas.length, 2);
  assert.equal(r.a_tiempo, 2);
  assert.equal(r.no_cerradas.length, 1);
  assert.equal(r.no_cerradas[0].compromiso_id, h.compromiso_id);
  assert.match(C.cerrarVarios(db, { ids: [a.compromiso_id], comentario: '' }, ctx(LIS)).message, /qué hiciste/);
  const ev = leerFilas_(db, 'CMP_EVIDENCIAS', COLUMNAS.CMP_EVIDENCIAS).filter((e) => e.es_cierre === true || e.es_cierre === 'TRUE' || e.es_cierre === 1);
  assert.equal(ev.length, 4, 'cada una con su comentario y su enlace');
  ['cmpDescriptores', 'cmpCrearDesdeDescriptor', 'cmpCerrarVarios'].forEach((k) => assert.equal(typeof ACCIONES[k], 'function', k));
});
