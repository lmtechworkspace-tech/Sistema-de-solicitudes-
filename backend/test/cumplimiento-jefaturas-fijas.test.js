'use strict';

/**
 * % de cumplimiento de jefaturas — tareas fijas (2026-12-17, reunión de
 * jefaturas del 15-12; decisiones D1 A, D2 A y D3 A):
 *  - reglas de fecha de una tarea fija (motor puro);
 *  - el administrador carga la plantilla, el Director la aprueba y SIGSO crea
 *    la tarea de cada mes con su fecha (sin duplicar ni crear fechas pasadas);
 *  - el % final es el promedio de fijas y variables (sin fijas = variables) y
 *    el equipo se muestra pero no suma;
 *  - la carga del mes (fijas, variables, vencen en 7 días) y la baja.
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
const LIS = 'lisseth@homepymes.cl';
const ANA = 'ana@homepymes.cl';

function ctx(email, rol) { return { email, emails: [email], rol: rol || 'DEV', modulos: [] }; }
function relojEn(fechaHora) { C._fijarReloj(() => new Date(fechaHora + '-03:00')); }
function compromisos(db) { return leerFilas_(db, 'CMP_COMPROMISOS', COLUMNAS.CMP_COMPROMISOS); }

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[DIRECTOR, 'Rogelio'], [ADMIN, 'Luis'], [LIS, 'Lisseth'], [ANA, 'Ana']].forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  agregarFila_(db, 'JEFATURAS', { jefatura_id: 'J1', jefe_email: LIS, subordinado_email: ANA, activo: true });
  ['2026-12-08', '2026-12-25', '2027-01-01'].forEach((f, i) => agregarFila_(db, 'CONFIG_FERIADOS', { feriado_id: 'F' + i, fecha: f, nombre: 'feriado' }));
  relojEn('2026-12-17T10:00:00');
  C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro@homepymes.cl', 'ADM'));
  [[DIRECTOR, 'Rogelio', false], [ADMIN, 'Luis', true], [LIS, 'Lisseth', true], [ANA, 'Ana', false]]
    .forEach(([e, n, j]) => C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j }, ctx(ADMIN)));
  return db;
}

test.afterEach(() => C._fijarReloj(null));

test('F01 · reglas de fecha: día del mes, último hábil, día hábil n.º y semanal', () => {
  // Día 30 en febrero 2027 → 28 (domingo) → el hábil anterior, viernes 26.
  assert.deepEqual(M.fechasDePlantilla({ regla: 'dia_mes', dia: 30 }, '2027-02', []), ['2027-02-26']);
  // Día 1 que cae feriado/sábado: el hábil anterior está en el mes previo → el siguiente del mes.
  assert.deepEqual(M.fechasDePlantilla({ regla: 'dia_mes', dia: 1 }, '2027-05', ['2027-05-01']), ['2027-05-03']);
  assert.deepEqual(M.fechasDePlantilla({ regla: 'dia_mes', dia: 25, ajuste: 'despues' }, '2026-12', ['2026-12-25']), ['2026-12-28']);
  assert.deepEqual(M.fechasDePlantilla({ regla: 'dia_mes', dia: 25, ajuste: 'ninguno' }, '2026-12', ['2026-12-25']), ['2026-12-25']);
  assert.deepEqual(M.fechasDePlantilla({ regla: 'ultimo_habil' }, '2027-01', []), ['2027-01-29']);
  // 10.º día hábil de diciembre 2026 con el 8 feriado: 1,2,3,4,7,9,10,11,14,15.
  assert.deepEqual(M.fechasDePlantilla({ regla: 'dia_habil', dia: 10 }, '2026-12', ['2026-12-08']), ['2026-12-15']);
  assert.deepEqual(M.fechasDePlantilla({ regla: 'semanal', dia: 1 }, '2026-12', []), ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  // Viernes 25 feriado: esa semana pasa al lunes 28 (semanal corre hacia adelante).
  assert.deepEqual(M.fechasDePlantilla({ regla: 'semanal', dia: 5 }, '2026-12', ['2026-12-25']), ['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-28']);
  assert.equal(M.describirRegla({ regla: 'dia_mes', dia: 30 }), 'Día 30 de cada mes (si no es hábil, el hábil anterior)');
  assert.match(M.validarRegla({ regla: 'semanal', dia: 6 }), /lunes a viernes/);
  assert.equal(M.validarRegla({ regla: 'ultimo_habil' }), '');
});

test('F02 · el % final es el promedio de fijas y variables; sin fijas, el de variables', () => {
  const personas = [{ id: 'L', nombre: 'L', tiene_cuenta: true, es_jefatura: true }];
  const c = (id, tipo, cierre) => ({ id, tipo, responsables_principales: ['L'], fecha_limite: '2026-12-10', fecha_cierre_real: cierre || null });
  const cfg = { formula: 'fijas_variables' };
  const base = { personas, periodo: '2026-12', hoy: '2026-12-31', cerrada: true, config: cfg };
  // Fijas: 2 de 2 a tiempo (100). Variables: 1 a tiempo y 1 vencida (50). Final 75.
  let r = M.resultadoPersona('L', Object.assign({ compromisos: [c('a', 'fija', '2026-12-09'), c('b', 'fija', '2026-12-10'), c('c', '', '2026-12-05'), c('d', '')] }, base));
  assert.deepEqual([r.pct_fijas, r.pct_variables, r.pct_total, r.n.fijas, r.n.variables], [100, 50, 75, 2, 2]);
  // Sin fijas: el final es el de variables.
  r = M.resultadoPersona('L', Object.assign({ compromisos: [c('c', '', '2026-12-05'), c('d', '')] }, base));
  assert.deepEqual([r.pct_fijas, r.pct_total], [null, 50]);
  // La fórmula del SPEC sigue disponible (y es la del motor por defecto).
  r = M.resultadoPersona('L', Object.assign({}, base, { config: {}, compromisos: [c('a', 'fija', '2026-12-09'), c('d', '')] }));
  assert.equal(r.formula, 'pesos');
  assert.equal(r.pct_total, 50);
});

test('F03 · la gestión carga la fija y queda aprobada (salvo la propia, que aprueba el otro); se crean sus tareas con fecha', () => {
  ['cmpPlantillasFijas', 'cmpGuardarPlantillaFija', 'cmpResolverPlantillaFija', 'cmpBajaPlantillaFija'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
  const db = crearDb();
  assert.ok(C.guardarPlantillaFija(db, { persona_email: ANA, texto: 'Enviar planilla de apertura', regla: 'dia_mes', dia: 30 }, ctx(LIS))._forbidden, 'una jefatura no carga fijas');
  assert.ok(C.guardarPlantillaFija(db, { persona_email: ANA, texto: 'Enviar planilla', regla: 'semanal', dia: 7 }, ctx(ADMIN))._validationError);
  assert.ok(C.guardarPlantillaFija(db, { persona_email: 'nadie@x.cl', texto: 'Enviar planilla', regla: 'ultimo_habil' }, ctx(ADMIN))._validationError);
  // La propia del administrador espera al Director (nadie aprueba lo suyo).
  const propia = C.guardarPlantillaFija(db, { persona_email: ADMIN, texto: 'Preparar el informe de control', regla: 'ultimo_habil' }, ctx(ADMIN));
  assert.equal(propia.estado, 'PENDIENTE');
  assert.equal(propia.tareas_nuevas, 0, 'sin aprobar no crea tareas');
  assert.match(C.resolverPlantillaFija(db, { plantilla_id: propia.plantilla_id, aprobar: true }, ctx(ADMIN)).message, /tuya/);
  assert.equal(C.resolverPlantillaFija(db, { plantilla_id: propia.plantilla_id, aprobar: true }, ctx(DIRECTOR)).estado, 'APROBADA');
  // 20-12: la de otra persona, cargada por el administrador, queda aprobada al tiro.
  const ok = C.guardarPlantillaFija(db, { persona_email: LIS, texto: 'Enviar planilla de apertura del mes', regla: 'dia_mes', dia: 30, fuente: 'Descriptor Jefa RR.HH.' }, ctx(ADMIN));
  const p = ok;
  assert.equal(ok.estado, 'APROBADA');
  assert.deepEqual(ok.proximas, ['2026-12-30', '2027-01-29'], 'enero 30 es sábado: el viernes 29');
  assert.equal(ok.tareas_nuevas, 2, 'este mes y el siguiente');
  const fijas = compromisos(db).filter((c) => c.plantilla_id === p.plantilla_id).sort((a, b) => (a.fecha_limite < b.fecha_limite ? -1 : 1));
  assert.deepEqual(fijas.map((c) => [c.tipo, c.fecha_limite, c.texto]), [
    ['fija', '2026-12-30', 'Enviar planilla de apertura del mes · diciembre 2026'],
    ['fija', '2027-01-29', 'Enviar planilla de apertura del mes · enero 2027']
  ]);
  assert.match(fijas[0].detalle, /Día 30 de cada mes.*Descriptor Jefa RR\.HH\./s);
  // Idempotente: el proceso diario no duplica.
  assert.equal(C.procesoDiario(db, new Date('2026-12-17T10:00:00-03:00')).fijas_creadas, 0);
  // La lista: la ve el Director (las dos); Ana no ve la de Lisseth; Lisseth sí.
  assert.equal(C.plantillasFijas(db, {}, ctx(DIRECTOR)).plantillas.length, 2);
  assert.equal(C.plantillasFijas(db, {}, ctx(ANA)).plantillas.length, 0);
  assert.equal(C.plantillasFijas(db, {}, ctx(LIS)).plantillas[0].tareas_creadas, 2);
});

test('F04 · una fecha que ya pasó no se crea; el mes siguiente se crea al llegar su turno', () => {
  const db = crearDb();
  // Día 1 de cada mes: el 1-12 ya pasó (hoy es 17-12) → solo enero.
  const p = C.guardarPlantillaFija(db, { persona_email: LIS, texto: 'Revisar la planilla del mes', regla: 'dia_mes', dia: 1 }, ctx(DIRECTOR));
  assert.equal(p.estado, 'APROBADA', 'la del Director queda aprobada al guardarla');
  assert.deepEqual(compromisos(db).filter((c) => c.plantilla_id === p.plantilla_id).map((c) => c.fecha_limite), ['2027-01-04'], 'el 1 es feriado y el 2-3 fin de semana → el lunes 4');
  // En enero el proceso crea febrero.
  relojEn('2027-01-05T00:10:00');
  assert.equal(C.procesoDiario(db).fijas_creadas, 1);
  assert.deepEqual(compromisos(db).filter((c) => c.plantilla_id === p.plantilla_id).map((c) => c.fecha_limite).sort(), ['2027-01-04', '2027-02-01']);
});

test('F05 · editar lo medido rehace lo que viene (aprobado por la gestión, o espera si es lo propio); rechazo con motivo; baja', () => {
  const db = crearDb();
  const p = C.guardarPlantillaFija(db, { persona_email: ANA, texto: 'Subir asistencia a plataformas', regla: 'semanal', dia: 1 }, ctx(DIRECTOR));
  assert.equal(p.tareas_nuevas, 2 + 4, 'lunes 21 y 28 de diciembre + los 4 lunes de enero');
  // El administrador cambia solo el detalle: sigue aprobada.
  assert.equal(C.guardarPlantillaFija(db, { plantilla_id: p.plantilla_id, detalle: 'En Mutual y SEREMI' }, ctx(ADMIN)).estado, 'APROBADA');
  // Cambia la regla una jefatura… no puede; la cambia la gestión y queda aprobada (20-12).
  assert.ok(C.guardarPlantillaFija(db, { plantilla_id: p.plantilla_id, dia: 2 }, ctx(LIS))._forbidden);
  assert.equal(C.guardarPlantillaFija(db, { plantilla_id: p.plantilla_id, dia: 2 }, ctx(ADMIN)).estado, 'APROBADA');
  // Lo que viene se rehace con la regla nueva: los lunes se anulan y nacen los martes.
  const vivas = () => compromisos(db).filter((c) => c.plantilla_id === p.plantilla_id && !c.anulado_en).map((c) => c.fecha_limite).sort();
  assert.deepEqual(vivas(), ['2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12', '2027-01-19', '2027-01-26']);
  // Si la persona pasa a ser el propio administrador, el cambio espera al Director y lo que venía se anula.
  const e = C.guardarPlantillaFija(db, { plantilla_id: p.plantilla_id, persona_email: ADMIN, dia: 3 }, ctx(ADMIN));
  assert.equal(e.estado, 'PENDIENTE');
  assert.deepEqual(vivas(), [], 'sin aprobar no quedan tareas de la regla anterior');
  assert.ok(C.resolverPlantillaFija(db, { plantilla_id: p.plantilla_id, aprobar: false }, ctx(DIRECTOR))._validationError, 'rechazar pide motivo');
  assert.equal(C.resolverPlantillaFija(db, { plantilla_id: p.plantilla_id, aprobar: false, motivo: 'Se queda el lunes' }, ctx(DIRECTOR)).estado, 'RECHAZADA');
  // Baja: ya no queda nada por delante que anular.
  const b = C.bajaPlantillaFija(db, { plantilla_id: p.plantilla_id, motivo: 'Ya no corresponde' }, ctx(ADMIN));
  assert.equal(b.anuladas.length, 0);
  assert.equal(C.plantillasFijas(db, {}, ctx(ADMIN)).plantillas.length, 0);
  assert.equal(C.procesoDiario(db, new Date('2026-12-18T00:10:00-03:00')).fijas_creadas, 0, 'dada de baja no crea más');
});

test('F06 · tablero y ficha: fijas, variables y final; su gente no suma; la carga del mes', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  // Lisseth: una fija (día 18) y dos variables.
  C.guardarPlantillaFija(db, { persona_email: LIS, texto: 'Enviar el informe de remuneraciones', regla: 'dia_mes', dia: 18 }, ctx(DIRECTOR));
  C.crearCompromiso(db, { texto: 'Actualizar la matriz de riesgos', responsables: [LIS], fecha_limite: '2026-12-18' }, A);
  C.crearCompromiso(db, { texto: 'Preparar la capacitación de enero', responsables: [LIS], fecha_limite: '2026-12-21' }, A);
  // Ana (su equipo): una vencida que no debe bajar el % de Lisseth.
  C.crearCompromiso(db, { texto: 'Ordenar las carpetas de los clientes', responsables: [ANA], fecha_limite: '2026-12-17' }, A);
  const fija = compromisos(db).find((c) => c.tipo === 'fija' && c.fecha_limite === '2026-12-18');
  const variable = compromisos(db).find((c) => c.texto === 'Actualizar la matriz de riesgos');
  relojEn('2026-12-18T11:00:00');
  C.cerrarCompromiso(db, { compromiso_id: fija.compromiso_id, evidencia: { comentario: 'Enviado por correo', enlace: 'https://drive.google.com/evidencia' } }, ctx(LIS));
  C.cerrarCompromiso(db, { compromiso_id: variable.compromiso_id, evidencia: { comentario: 'Matriz al día', enlace: 'https://drive.google.com/evidencia' } }, ctx(LIS));
  relojEn('2026-12-19T10:00:00');
  const t = C.tablero(db, { periodo_id: '2026-12' }, ctx(DIRECTOR));
  const lis = t.tarjetas.find((x) => x.persona_id === LIS);
  // Fijas 1/1 = 100; variables 1 de 2 (la otra aún en plazo, cuenta 0) = 50; final 75.
  assert.deepEqual([lis.pct_fijas, lis.pct_variables, lis.pct_total], [100, 50, 75]);
  assert.deepEqual([lis.tareas.q_total, lis.tareas.q_fijas, lis.tareas.q_variables, lis.tareas.q_vencen_semana], [3, 1, 2, 1]);
  const det = C.detalleJefatura(db, { persona_email: LIS, periodo_id: '2026-12' }, ctx(DIRECTOR));
  assert.equal(det.formula, 'fijas_variables');
  assert.deepEqual(det.componentes.map((x) => [x.clave, x.pct, x.suma]), [['fijas', 100, true], ['variables', 50, true], ['equipo', 0, false]]);
  assert.equal(det.plantillas.length, 1);
  assert.deepEqual(det.plantillas[0].del_mes.map((x) => x.estado), ['cumplido_a_tiempo']);
  assert.equal(det.tareas.find((x) => x.compromiso_id === fija.compromiso_id).tipo, 'fija');
  assert.equal(C.listarCompromisos(db, { tipo: 'fija' }, ctx(ADMIN)).compromisos.length, 2, 'diciembre y enero');
  // Al cerrar el mes quedan congelados los dos %.
  relojEn('2027-01-02T10:00:00');
  C.procesoDiario(db);
  const res = leerFilas_(db, 'CMP_RESULTADOS', COLUMNAS.CMP_RESULTADOS).find((x) => x.periodo_id === '2026-12' && x.persona_email === LIS);
  assert.equal(Number(res.pct_fijas), 100);
  const cong = C.tablero(db, { periodo_id: '2026-12' }, ctx(DIRECTOR)).tarjetas.find((x) => x.persona_id === LIS);
  assert.deepEqual([cong.pct_fijas, cong.pct_variables], [100, 50]);
});

test('F07 · sugerencias desde el descriptor de cargo vigente', () => {
  const db = crearDb();
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'SP1', usuario_email: LIS, nombre: 'Lisseth', cargo: 'Jefa de RR.HH.', activa: true });
  agregarFila_(db, 'SGC_DESCRIPTORES', { descriptor_id: 'D1', persona_id: 'SP1', version: '2', vigente: true, fecha: '2026-10-01',
    funciones: '- Enviar la planilla de apertura del mes\n- Calcular las liquidaciones de sueldo\n• Pagar las imposiciones;Emitir el F30' });
  C.guardarPlantillaFija(db, { persona_email: LIS, texto: 'Calcular las liquidaciones de sueldo', regla: 'ultimo_habil' }, ctx(ADMIN));
  const s = C.plantillasFijas(db, { persona_email: LIS }, ctx(ADMIN)).sugerencias;
  assert.equal(s.descriptor.cargo, 'Jefa de RR.HH.');
  assert.deepEqual(s.funciones.map((f) => [f.texto, f.ya_es_fija]), [
    ['Enviar la planilla de apertura del mes', false], ['Calcular las liquidaciones de sueldo', true], ['Pagar las imposiciones', false], ['Emitir el F30', false]
  ]);
  assert.equal(C.plantillasFijas(db, { persona_email: LIS }, ctx(LIS)).sugerencias, undefined, 'solo gestión ve las sugerencias');
});
