'use strict';

/**
 * Motor del módulo «% de cumplimiento de jefaturas».
 *  - T01–T16: los casos de aceptación del paquete; el valor ESPERADO se lee de
 *    documentacion/modulo-cumplimiento-jefaturas/paquete/tests/casos_prueba.json.
 *    2026-12-15: el período pasó de la quincena al MES (decisión de Luis); los
 *    casos que dependían de la quincena se rehicieron con fechas de fin de mes.
 *  - T17 en adelante: los casos nuevos del análisis
 *    (documentacion/modulo-cumplimiento-jefaturas/ANALISIS-construccion.md).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../logica/cumplimientoJefaturasMotor');
const { analizarImportacion } = require('../logica/cumplimientoJefaturasImportar');

const PAQUETE = path.join(__dirname, '..', '..', 'documentacion', 'modulo-cumplimiento-jefaturas', 'paquete');
const leer = (rel) => JSON.parse(fs.readFileSync(path.join(PAQUETE, rel), 'utf8'));
const CASOS = leer('tests/casos_prueba.json');
const esperado = (id) => CASOS.casos.find((c) => c.id === id).esperado;
// Los datos reales (paquete/data) no se versionan (.gitignore: datos de personas): sin ellos, las pruebas que los
// usan se saltan (en el servidor de despliegue no están y bloqueaban todo despliegue).
const HAY_DATOS = fs.existsSync(path.join(PAQUETE, 'data', 'compromisos_abiertos.json')) && fs.existsSync(path.join(PAQUETE, 'data', 'personas.json'));
const ABIERTOS = HAY_DATOS ? leer('data/compromisos_abiertos.json') : null;
const PERSONAS_JSON = HAY_DATOS ? leer('data/personas.json').personas : null;
const SIN_DATOS = HAY_DATOS ? false : 'sin los datos reales del paquete (no se versionan)';
const FERIADOS = ['2026-12-08', '2026-12-25', '2027-01-01'];

function cerca(real, esp, msg) {
  assert.ok(real !== null && Math.abs(real - esp) <= 0.01, (msg || '') + ' esperado ' + esp + ', salió ' + real);
}
function persona(id, extra) {
  return Object.assign({ id, nombre: id, jefatura_id: null, es_jefatura: false, tiene_cuenta: true, activo: true }, extra);
}
let n = 0;
function cmp(responsables, extra) {
  n++;
  return Object.assign({ codigo: 'CMP-T-' + n, responsables_principales: [].concat(responsables), reprogramaciones: [], bloqueos: [] }, extra);
}
function personasDelPaquete(sinCuenta) {
  return PERSONAS_JSON.map((p) => persona(p.id, { nombre: p.nombre, jefatura_id: p.jefatura_id, es_jefatura: p.es_jefatura,
    area: p.area, tiene_cuenta: (sinCuenta || []).indexOf(p.id) === -1 }));
}

// ---------------------------------------------------------------- T01–T16
test('T01 · cálculo completo (Lisseth, diciembre cerrado)', () => {
  const E = esperado('T01');
  const lis = persona('LIS', { es_jefatura: true });
  const equipo = [persona('A', { jefatura_id: 'LIS' }), persona('B', { jefatura_id: 'LIS' })];
  const compromisos = [];
  for (let i = 1; i <= 7; i++) compromisos.push(cmp('LIS', { fecha_limite: '2026-12-0' + i, fecha_cierre_real: '2026-12-0' + i }));
  compromisos.push(cmp('LIS', { fecha_limite: '2026-12-09', fecha_cierre_real: '2026-12-11', evidencia: 'x' }));
  compromisos.push(cmp('LIS', { fecha_limite: '2026-12-10' }));
  const funciones = [1, 2, 3, 4].map((k) => ({ id: 'F' + k, persona_id: 'LIS', frecuencia: 'mensual', meta: 1, aprobada_por_director: true }));
  const registros = [1, 2, 3].map((k) => ({ funcion_id: 'F' + k, persona_id: 'LIS', periodo_id: '2026-12', cantidad: 1 }));
  const asistencia = { A: { '2026-12': { dias_trabajados: 10, dias_a_tiempo: 9 } }, B: { '2026-12': { dias_trabajados: 10, dias_a_tiempo: 7 } } };
  const r = M.resultadoPersona('LIS', { personas: [lis].concat(equipo), compromisos, funciones, registros, asistencia,
    periodo: '2026-12', hoy: '2027-01-02', feriados: FERIADOS });
  cerca(r.pct_compromisos, E.pct_compromisos, 'compromisos');
  cerca(r.pct_funciones, E.pct_funciones, 'funciones');
  cerca(r.pct_equipo, E.pct_equipo, 'equipo');
  cerca(r.pct_total, E.pct_total, 'total');
  assert.equal(r.pct_total_mostrado, E.pct_total_mostrado);
  assert.equal(r.semaforo, E.semaforo);
  assert.equal(r.provisional, false);
  assert.equal(r.cuadratura.cuadra, true);
  assert.equal(r.n.compromisos, 9);
  assert.equal(r.detalle.compromisos[0].estado, 'vencido', 'primero lo que falló');
});

test('T02 · jefatura sin equipo: el peso del equipo se reparte', () => {
  const E = esperado('T02');
  const r = M.combinar({ compromisos: 83.33, funciones: 75, equipo: null });
  cerca(r.pesos_normalizados.compromisos, E.pesos_normalizados.compromisos);
  cerca(r.pesos_normalizados.funciones, E.pesos_normalizados.funciones);
  cerca(r.pct_total, E.pct_total);
  assert.equal(r.pct_total_mostrado, E.pct_total_mostrado);
  assert.equal(r.semaforo, E.semaforo);
});

test('T03 · sin ningún dato: «sin medición» (ni 0 ni 100)', () => {
  const E = esperado('T03');
  const r = M.resultadoPersona('X', { personas: [persona('X', { es_jefatura: true })], periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(r.pct_total, E.pct_total);
  assert.equal(r.sin_medicion, true);
  assert.equal(r.semaforo, 'sin_medicion');
  assert.equal(E.mostrar, 'sin medición');
});

test('T04 · compartido cuenta entero para cada responsable', () => {
  const E = esperado('T04');
  const personas = [persona('CAM', { es_jefatura: true }), persona('LIS', { es_jefatura: true })];
  const compromisos = [cmp(['CAM', 'LIS'], { fecha_limite: '2026-12-18', fecha_cierre_real: '2026-12-17' })];
  const ent = { personas, compromisos, periodo: '2026-12', hoy: '2027-01-02' };
  for (const [id, clave] of [['CAM', 'Camila'], ['LIS', 'Lisseth']]) {
    const c = M.componenteCompromisos(id, ent);
    assert.equal(c.n, E[clave].compromisos_en_calculo);
    assert.equal(c.pct, E[clave].pct_compromisos);
  }
  const t = M.tablero(ent);
  assert.equal(t.cuadratura.unicos.total, 1);
  assert.equal(t.cuadratura.asignaciones.total, 2);
  assert.equal(t.publicable, true);
});

test('T05 · primera reprogramación aprobada no castiga y cuenta en el mes de la fecha nueva', () => {
  const E = esperado('T05');
  const c = cmp('P', { fecha_limite: '2027-01-06', fecha_cierre_real: '2027-01-05',
    reprogramaciones: [{ fecha_anterior: '2026-12-30', fecha_nueva: '2027-01-06', aprobado_en: '2026-12-29' }] });
  const est = M.estadoEn(c, '2027-01-31', { finDelDia: true });
  assert.equal(est.estado, E.estado);
  assert.equal(M.CONFIG_DEFECTO.puntajes[est.estado], E.puntaje);
  const q = M.periodoQueCuenta(c);
  assert.equal(q.inicio + ' al ' + q.fin, '2027-01-01 al 2027-01-31');
});

test('T06 · segunda reprogramación: se cierra como con atraso', () => {
  const E = esperado('T06');
  const c = cmp('P', { fecha_limite: '2026-12-30', fecha_cierre_real: '2026-12-29', reprogramaciones: [
    { fecha_anterior: '2026-12-16', fecha_nueva: '2026-12-23', aprobado_en: '2026-12-15', numero: 1 },
    { fecha_anterior: '2026-12-23', fecha_nueva: '2026-12-30', aprobado_en: '2026-12-22', numero: 2 }] });
  const est = M.estadoEn(c, '2026-12-31', { finDelDia: true });
  assert.equal(est.estado, E.estado);
  assert.equal(M.CONFIG_DEFECTO.puntajes[est.estado], E.puntaje);
});

test('T07 · vencido al cierre del mes y cerrado después: lo congelado no cambia', () => {
  const c = cmp('P', { fecha_limite: '2026-12-31', fecha_cierre_real: '2027-01-04' });
  const personas = [persona('P', { es_jefatura: true })];
  const dic = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(dic.filas[0].estado, 'vencido');
  assert.equal(dic.filas[0].puntaje, 0);
  // Recalcular diciembre DESPUÉS del cierre real da lo mismo (corte fijo).
  const dicTarde = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2026-12', hoy: '2027-01-10' });
  assert.equal(dicTarde.filas[0].estado, 'vencido');
  const ene = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2027-01', hoy: '2027-02-02' });
  assert.equal(ene.filas.length, 0, 'no vuelve a contar en enero');
  assert.equal(M.estadoEn(c, '2027-01-05').estado, 'cumplido_con_atraso');
});

test('T08 · vencido pero cerrado antes del cierre de su quincena', () => {
  const E = esperado('T08');
  const c = cmp('P', { fecha_limite: '2026-12-10', fecha_cierre_real: '2026-12-12' });
  const r = M.componenteCompromisos('P', { personas: [persona('P')], compromisos: [c], periodo: '2026-12', hoy: '2026-12-16' });
  assert.equal(r.filas[0].estado, E.estado);
  assert.equal(r.filas[0].puntaje, E.puntaje);
});

function casoBloqueo(config) {
  const personas = [persona('LIS', { es_jefatura: true }), persona('VAN', { jefatura_id: 'LIS' })];
  const original = cmp('LIS', { fecha_limite: '2026-12-10', bloqueos: [{ responsable_id: 'LIS', bloqueado_por_id: 'VAN', validado_en: '2026-12-11' }] });
  const delQueBloqueo = cmp('VAN', { fecha_limite: '2026-12-10' });
  return { personas, compromisos: [original, delQueBloqueo], periodo: '2026-12', hoy: '2026-12-16', config };
}
test('T09 · bloqueo validado traslada el atraso (SPEC)', () => {
  const E = esperado('T09');
  const ent = casoBloqueo();
  const lis = M.componenteCompromisos('LIS', ent);
  assert.equal(lis.n > 0, E.Lisseth.cuenta);
  assert.equal(lis.filas[0].fuera, 'bloqueado');
  assert.equal(lis.cuadratura.cuadra, true, 'el bloqueado sigue en el total, fuera del cálculo');
  const van = M.componenteCompromisos('VAN', ent);
  assert.equal(van.n > 0, E.Vanessa.cuenta);
  assert.equal(van.pct, E.Vanessa.puntaje);
});

test('T10 · función con más de lo pedido se topa en 100', () => {
  const E = esperado('T10');
  const r = M.componenteFunciones('P', { personas: [persona('P')], periodo: '2026-12', hoy: '2027-01-02',
    funciones: [{ id: 'F', persona_id: 'P', frecuencia: 'mensual', meta: 4 }],
    registros: [{ funcion_id: 'F', persona_id: 'P', periodo_id: '2026-12', cantidad: 6 }] });
  assert.equal(r.filas[0].logro, E.logro);
});

test('T11 · borrador no cuenta ni en el total ni en el cálculo', () => {
  const E = esperado('T11');
  const c = cmp('P', { fecha_limite: null });
  assert.equal(M.estadoEn(c, '2026-12-20').estado, E.estado);
  const r = M.componenteCompromisos('P', { personas: [persona('P')], compromisos: [c], periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(r.cuadratura.total > 0, E.cuenta_en_total);
  assert.equal(r.n > 0, E.cuenta_en_calculo);
});

test('T12 · cierre en la fecha límite (se compara por día, hora de Chile)', () => {
  const E = esperado('T12');
  const c = cmp('P', { fecha_limite: '2026-12-18', fecha_cierre_real: '2026-12-18T23:59' });
  assert.equal(M.estadoEn(c, '2026-12-31', { finDelDia: true }).estado, E.estado);
  // 23:30 del 18 en Chile = 02:30 del 19 en UTC: sigue siendo a tiempo.
  const utc = cmp('P', { fecha_limite: '2026-12-18', fecha_cierre_real: '2026-12-19T02:30:00Z' });
  assert.equal(M.estadoEn(utc, '2026-12-31', { finDelDia: true }).estado, 'cumplido_a_tiempo');
  assert.equal(M.CONFIG_DEFECTO.puntajes.cumplido_a_tiempo, E.puntaje);
});

test('T13 · bordes del semáforo (SPEC: sobre el decimal)', () => {
  const E = esperado('T13');
  assert.deepEqual(CASOS.casos.find((c) => c.id === 'T13').entrada.valores.map((v) => M.semaforo(v)), E.semaforo);
});

test('T14 · cuadratura con los datos de MIN-2026-04', () => {
  const E = esperado('T14');
  const estados = ['en_curso'].concat(Array(6).fill('pendiente'), Array(4).fill('borrador'));
  const c = M.cuadratura(estados);
  assert.equal(c.suma, E.suma_estados_publicados);
  assert.equal(c.total, E.total_publicados);
  assert.equal(c.borradores_fuera_del_total, E.borradores_fuera_del_total);
  assert.equal(c.cuadra, E.cuadra);
});

test('T15 · importación de los compromisos abiertos', { skip: SIN_DATOS }, () => {
  const E = esperado('T15');
  const r = analizarImportacion(ABIERTOS, { personas: personasDelPaquete(), hoy: '2026-12-14' });
  assert.equal(r.resumen.total, E.total);
  assert.equal(r.resumen.publicados_pendiente, E.publicados_pendiente);
  assert.equal(r.resumen.borradores_sin_fecha, E.borradores_sin_fecha);
  assert.equal(r.resumen.rechazados, E.rechazados);
  assert.equal(r.resumen.cuadra, true);
});

test('T16 · anulado: en el total y fuera del cálculo', () => {
  const E = esperado('T16');
  const c = cmp('P', { fecha_limite: '2026-12-18', anulado_en: '2026-12-17' });
  const r = M.componenteCompromisos('P', { personas: [persona('P')], compromisos: [c], periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(r.n > 0, E.cuenta_en_calculo);
  assert.equal(r.cuadratura.total > 0, E.cuenta_en_total);
  assert.equal(r.cuadratura.por_estado.anulado, 1);
});

// ---------------------------------------------------------------- nuevos (análisis)
test('T17 · cuadratura doble con los 44 reales: únicos ≠ asignaciones', { skip: SIN_DATOS }, () => {
  const personas = personasDelPaquete();
  const compromisos = ABIERTOS.compromisos.map((c) => ({ codigo: c.codigo, responsables_principales: c.responsables_principales.map((r) => r.id), fecha_limite: c.fecha_limite }));
  const t = M.tablero({ personas, compromisos, periodo: '2026-12', hoy: '2026-12-16', feriados: FERIADOS });
  assert.ok(t.cuadratura.asignaciones.total > t.cuadratura.unicos.total, 'hay compartidos');
  assert.equal(t.cuadratura.leyenda, t.cuadratura.unicos.total + ' compromisos · ' + t.cuadratura.asignaciones.total + ' asignaciones (' + t.cuadratura.asignaciones.compartidos + ' compartidos)');
  assert.equal(t.publicable, true);
  // Las tarjetas + quienes no tienen tarjeta suman las asignaciones, nunca los únicos.
  const enTarjetas = t.tarjetas.reduce((a, x) => a + x.resultado.cuadratura.total, 0) + t.responsables_sin_tarjeta.reduce((a, x) => a + x.compromisos, 0);
  assert.equal(enTarjetas, t.cuadratura.asignaciones.total);
  assert.ok(t.responsables_sin_tarjeta.some((x) => x.persona_id === 'P12'), 'Bárbara tiene compromisos y no es jefatura');
  // En todo el horizonte, mes a mes: 29 únicos y 42 asignaciones (cada uno cuenta en un solo mes).
  let unicos = 0, asign = 0;
  for (let q = M.periodoPorId('2026-12'); q.inicio <= '2027-06-30'; q = M.periodoSiguiente(q)) {
    const tq = M.tablero({ personas, compromisos, periodo: q.id, hoy: '2026-12-14' });
    unicos += tq.cuadratura.unicos.total;
    asign += tq.cuadratura.asignaciones.total;
  }
  assert.equal(unicos, 29);
  assert.equal(asign, 42);
});

test('T18 · primer tablero: Valentina, Leo y Constanza «sin medición»; el Director sin tarjeta', { skip: SIN_DATOS }, () => {
  const personas = personasDelPaquete();
  const compromisos = ABIERTOS.compromisos.map((c) => ({ codigo: c.codigo, responsables_principales: c.responsables_principales.map((r) => r.id), fecha_limite: c.fecha_limite }));
  const t = M.tablero({ personas, compromisos, periodo: '2026-12', hoy: '2027-01-02' });
  const sin = t.tarjetas.filter((x) => x.sin_medicion).map((x) => x.persona_id).sort();
  assert.deepEqual(sin, ['P06', 'P07', 'P08']);
  const q1 = M.tablero({ personas, compromisos, periodo: '2026-12', hoy: '2026-12-16' });
  assert.ok(q1.responsables_sin_tarjeta.some((x) => x.persona_id === 'P01'));
  // Cerrada sin que nadie haya cerrado nada: todo lo que vencía está vencido y aun así cuadra.
  assert.equal(q1.cuadratura.unicos.por_estado.vencido, 9);
  assert.equal(q1.publicable, true);
});

test('T19 · reprogramar un vencido después del cierre de su mes no vuelve a contar', () => {
  const c = cmp('P', { fecha_limite: '2027-01-24', fecha_cierre_real: '2027-01-23',
    reprogramaciones: [{ fecha_anterior: '2026-12-10', fecha_nueva: '2027-01-24', aprobado_en: '2027-01-05' }] });
  const personas = [persona('P')];
  const dic = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(dic.filas[0].estado, 'vencido');
  const ene = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2027-01', hoy: '2027-02-02' });
  assert.equal(ene.filas.length, 0, 'cuenta una sola vez (regla 9)');
});

test('T20 · reprogramación tardía: libre según SPEC, con atraso con la opción', () => {
  const c = cmp('P', { fecha_limite: '2026-12-14', fecha_cierre_real: '2026-12-13',
    reprogramaciones: [{ fecha_anterior: '2026-12-10', fecha_nueva: '2026-12-14', solicitado_en: '2026-12-11', aprobado_en: '2026-12-11' }] });
  assert.equal(M.estadoEn(c, '2026-12-15', { finDelDia: true }).estado, 'cumplido_a_tiempo');
  const cfg = M.configurar({ reprogramacion_tardia: 'con_atraso' });
  assert.equal(M.estadoEn(c, '2026-12-15', { finDelDia: true, config: cfg }).estado, 'cumplido_con_atraso');
  // Pedida con 1 día hábil de anticipación cuando se exigen 2: también tardía.
  const c2 = cmp('P', { fecha_limite: '2026-12-14', fecha_cierre_real: '2026-12-13',
    reprogramaciones: [{ fecha_anterior: '2026-12-10', fecha_nueva: '2026-12-14', solicitado_en: '2026-12-09', aprobado_en: '2026-12-09' }] });
  const cfg2 = M.configurar({ reprogramacion_tardia: 'con_atraso', reprogramacion_anticipacion_dias_habiles: 2 });
  assert.equal(M.estadoEn(c2, '2026-12-15', { finDelDia: true, config: cfg2 }).estado, 'cumplido_con_atraso');
});

test('T21 · corte fijo: cerrar el mes el día 3 no da 3 días más', () => {
  const c = cmp('P', { fecha_limite: '2026-12-31', fecha_cierre_real: '2027-01-01' });
  const r = M.componenteCompromisos('P', { personas: [persona('P')], compromisos: [c], periodo: '2026-12', hoy: '2027-01-03' });
  assert.equal(r.filas[0].estado, 'vencido');
  assert.equal(r.filas[0].puntaje, 0);
});

test('T22 · meta semanal con viernes feriado (reunión de los viernes 12:00)', () => {
  const f = [{ id: 'REU', persona_id: 'P', frecuencia: 'semanal', meta: 1, dia_semana: 5 }];
  const dic = M.componenteFunciones('P', { personas: [persona('P')], funciones: f, periodo: '2026-12', hoy: '2027-01-02', feriados: FERIADOS,
    registros: [{ funcion_id: 'REU', periodo_id: '2026-12', cantidad: 3 }] });
  assert.equal(dic.filas[0].ocurrencias, 3, '4, 11 y 18-12; el 25-12 es feriado');
  assert.equal(dic.pct, 100);
  const ene = M.componenteFunciones('P', { personas: [persona('P')], funciones: f, periodo: '2027-01', hoy: '2027-02-02', feriados: FERIADOS,
    registros: [{ funcion_id: 'REU', periodo_id: '2027-01', cantidad: 2 }] });
  assert.equal(ene.filas[0].ocurrencias, 4, '01-01 feriado; 8, 15, 22 y 29');
  assert.equal(ene.pct, 50);
});

test('T23 · funciones del mes: la quincenal se cumple dos veces y los registros viejos por quincena suman a su mes', () => {
  const f = [{ id: 'AP', persona_id: 'P', frecuencia: 'mensual', meta: 2 }, { id: 'QU', persona_id: 'P', frecuencia: 'quincenal', meta: 1 }];
  const reg = [{ funcion_id: 'AP', periodo_id: '2027-01', cantidad: 1 }, { funcion_id: 'AP', periodo_id: '2027-01', cantidad: 1 },
    { funcion_id: 'QU', periodo_id: '2027-01', cantidad: 1 }];
  const r = M.componenteFunciones('P', { personas: [persona('P')], funciones: f, registros: reg, periodo: '2027-01', hoy: '2027-02-05' });
  assert.deepEqual(r.filas.map((x) => [x.funcion, x.meta, x.realizado, x.logro]), [['AP', 2, 2, 100], ['QU', 2, 1, 50]]);
  assert.equal(r.pct, 75);
});

test('T24 · regla 1: los plazos en texto del paquete dan las fechas del JSON', { skip: SIN_DATOS }, () => {
  const malos = [];
  ABIERTOS.compromisos.forEach((c) => {
    const r = M.fechaDesdePlazo(c.plazo_original, '2026-12-14', FERIADOS);
    if ((r.fecha || null) !== (c.fecha_limite || null)) malos.push(c.codigo + ' «' + c.plazo_original + '» → ' + r.fecha + ' (JSON ' + c.fecha_limite + ')');
  });
  assert.deepEqual(malos, []);
  assert.equal(M.fechaDesdePlazo('Lo antes posible', '2026-12-14').fecha, null);
  assert.equal(M.fechaDesdePlazo('Fin de mes', '2027-04-05', ['2027-04-30']).fecha, '2027-04-29');
});

test('T25 · semáforo sobre el valor mostrado (opción): «90» nunca amarillo', () => {
  assert.equal(M.semaforo(89.6), 'amarillo');
  assert.equal(M.semaforo(89.6, M.configurar({ semaforo: { base: 'mostrado' } })), 'verde');
  assert.equal(M.semaforo(69.4, M.configurar({ semaforo: { base: 'mostrado' } })), 'rojo');
});

test('T26 · promedio trimestral: solo meses cerrados con medición; simple o ponderado', () => {
  const rs = [
    { periodo_id: '2027-01', pct_total: 100, n: { compromisos: 1, funciones: 0, equipo: 0 } },
    { periodo_id: '2027-02', pct_total: 50, n: { compromisos: 9, funciones: 0, equipo: 0 } },
    { periodo_id: '2027-03', pct_total: null },
    { periodo_id: '2027-03', pct_total: 0, provisional: true },
    { periodo_id: '2027-04', pct_total: 0 }
  ];
  const s = M.promedioTrimestral(rs, '2027-T1');
  assert.equal(s.pct, 75);
  assert.equal(s.meses, 2);
  assert.equal(M.promedioTrimestral(rs, '2027-T1', { promedio_trimestral: 'ponderado' }).pct, 55);
  assert.equal(M.promedioTrimestral([], '2027-T1').sin_medicion, true);
});

test('T27 · equipo directo: la practicante de Vanessa no entra al equipo de Lisseth', { skip: SIN_DATOS }, () => {
  const personas = personasDelPaquete();
  assert.deepEqual(M.equipoDe('P05', personas).map((p) => p.id), ['P11']);
  assert.deepEqual(M.equipoDe('P08', personas).map((p) => p.id), ['P09', 'P10']);
});

test('T28 · bloqueo por alguien del propio equipo no se valida (opción)', () => {
  const ent = casoBloqueo({ bloqueo_propio_equipo: 'no_validar' });
  const lis = M.componenteCompromisos('LIS', ent);
  assert.equal(lis.n, 1);
  assert.equal(lis.pct, 0);
  assert.match(lis.filas[0].aviso, /propio equipo/);
});

test('T29 · configuración inválida se rechaza', () => {
  assert.throws(() => M.configurar({ pesos: { compromisos: 0.6, funciones: 0.3, equipo: 0.2 } }), /sumar 1/);
  assert.throws(() => M.configurar({ semaforo: { verde_desde: 60 } }), /verde/);
});

test('T30 · meses: febrero, bisiesto, cambio de año e ids viejos de quincena', () => {
  assert.deepEqual(M.periodoDe('2027-02-20'), { id: '2027-02', inicio: '2027-02-01', fin: '2027-02-28' });
  assert.equal(M.periodoDe('2028-02-16').fin, '2028-02-29');
  assert.equal(M.periodoDe('2026-12-15').id, '2026-12');
  assert.equal(M.periodoSiguiente(M.periodoDe('2026-12-20')).id, '2027-01');
  assert.equal(M.periodoAnterior(M.periodoDe('2027-01-01')).id, '2026-12');
  assert.equal(M.trimestreDe(M.periodoDe('2027-03-20')), '2027-T1');
  assert.equal(M.periodoPorId('2026-12').id, '2026-12', 'un id viejo de quincena se lee como su mes');
  assert.equal(M.idPeriodo('2026-12'), '2026-12');
  assert.equal(M.periodoPorId('2026-13'), null);
  assert.equal(M.idPeriodo('diciembre'), '');
});

test('T31 · frecuencia «semestral» del catálogo borrador no se evalúa (y se marca error)', () => {
  const r = M.componenteFunciones('P03', { personas: [persona('P03')], periodo: '2027-01', hoy: '2027-02-01',
    funciones: [{ id: 'DEMOS', persona_id: 'P03', frecuencia: 'semestral', meta: 4 }, { id: 'TERRENO', persona_id: 'P03', frecuencia: 'mensual', meta: null }] });
  assert.equal(r.sin_datos, true);
  assert.equal(r.filas[0].error, true);
  assert.equal(r.filas[1].motivo, 'meta por definir');
});

test('T32 · puntualidad propia como función (opción)', () => {
  const ent = { personas: [persona('P', { es_jefatura: true })], periodo: '2027-03', hoy: '2027-03-16',
    asistencia: { P: { '2027-03': { dias_trabajados: 10, dias_a_tiempo: 8 } } } };
  assert.equal(M.resultadoPersona('P', ent).sin_medicion, true);
  const r = M.resultadoPersona('P', Object.assign({ config: { puntualidad_propia: true } }, ent));
  assert.equal(r.pct_funciones, 80);
  assert.equal(r.pct_total, 80);
});

test('T33 · adelantar la fecha a un mes anterior cuenta allá', () => {
  const c = cmp('P', { fecha_limite: '2026-12-28', reprogramaciones: [{ fecha_anterior: '2027-01-20', fecha_nueva: '2026-12-28', aprobado_en: '2026-12-20' }] });
  assert.equal(M.periodoQueCuenta(c).id, '2026-12');
  // Antes de aprobarse, sigue en enero.
  assert.equal(M.periodoQueCuenta(c, '2026-12-19').id, '2027-01');
});

test('T37 · reprogramada a tiempo al mes siguiente: sale del suyo y cuenta en el nuevo', () => {
  const c = cmp('P', { fecha_limite: '2027-01-05', fecha_cierre_real: '2027-01-04',
    reprogramaciones: [{ fecha_anterior: '2026-12-30', fecha_nueva: '2027-01-05', aprobado_en: '2026-12-29' }] });
  const personas = [persona('P')];
  assert.equal(M.periodoQueCuenta(c).id, '2027-01');
  const dic = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(dic.filas.length, 0);
  const ene = M.componenteCompromisos('P', { personas, compromisos: [c], periodo: '2027-01', hoy: '2027-02-02' });
  assert.deepEqual(ene.filas.map((f) => [f.estado, f.puntaje]), [['cumplido_a_tiempo', 100]]);
});

test('T34 · reprogramación sin aprobar no cambia la fecha (criterio 6)', () => {
  const c = cmp('P', { fecha_limite: '2026-12-10', reprogramaciones: [{ fecha_anterior: '2026-12-10', fecha_nueva: '2026-12-30' }] });
  assert.equal(M.fechaVigenteEn(c, '2026-12-20'), '2026-12-10');
  assert.equal(M.estadoEn(c, '2026-12-11').estado, 'vencido');
});

test('T35 · mes en curso: lo pendiente del mes cuenta 0 hasta cumplirse (o queda fuera con la opción del SPEC)', () => {
  const personas = [persona('P')];
  const compromisos = [cmp('P', { fecha_limite: '2026-12-21' }), cmp('P', { fecha_limite: '2026-12-22', avance_en: '2026-12-20' }), cmp('P', { fecha_limite: '2026-12-28' })];
  const r = M.componenteCompromisos('P', { personas, compromisos, periodo: '2026-12', hoy: '2026-12-22' });
  assert.deepEqual(r.filas.map((f) => f.estado), ['vencido', 'en_curso', 'pendiente']);
  assert.equal(r.n, 3);
  assert.equal(r.pct, 0);
  assert.deepEqual(r.cuadratura.fuera_por_motivo, {});
  assert.equal(r.cuadratura.cuadra, true);
  const spec = M.componenteCompromisos('P', { personas, compromisos, periodo: '2026-12', hoy: '2026-12-22', config: { pendientes_del_periodo: 'fuera' } });
  assert.equal(spec.n, 1);
  assert.deepEqual(spec.cuadratura.fuera_por_motivo, { aun_no_vence: 2 });
  assert.equal(spec.cuadratura.cuadra, true);
});

test('T38 · % del mes = lo cumplido sobre todo lo que vence en el mes (como el avance de una minuta)', () => {
  const personas = [persona('P', { es_jefatura: true })];
  const compromisos = [
    cmp('P', { fecha_limite: '2026-12-05', fecha_cierre_real: '2026-12-04' }),
    cmp('P', { fecha_limite: '2026-12-11', fecha_cierre_real: '2026-12-11' }),
    cmp('P', { fecha_limite: '2026-12-31' }),
    cmp('P', { fecha_limite: '2026-12-31' }),
    cmp('P', { fecha_limite: '2027-01-15' })
  ];
  const r = M.resultadoPersona('P', { personas, compromisos, periodo: '2026-12', hoy: '2026-12-15' });
  assert.equal(r.provisional, true);
  assert.equal(r.n.compromisos, 4, 'la de enero cuenta en enero');
  assert.equal(r.pct_compromisos, 50);
  assert.equal(r.pct_total, 50);
  // Al cerrar el mes sin cumplir las dos del 31, siguen en 0: 2 de 4.
  const cierre = M.resultadoPersona('P', { personas, compromisos, periodo: '2026-12', hoy: '2027-01-02' });
  assert.equal(cierre.pct_compromisos, 50);
  assert.equal(cierre.vencidos, 2);
});

test('T36 · importación: Bárbara sin cuenta, carga tardía y notas pendientes', { skip: SIN_DATOS }, () => {
  const sinCuenta = analizarImportacion(ABIERTOS, { personas: personasDelPaquete(['P12']), hoy: '2026-12-14' });
  assert.equal(sinCuenta.resumen.publicados_pendiente, 28);
  assert.equal(sinCuenta.resumen.borradores_sin_cuenta, 1);
  assert.equal(sinCuenta.filas.find((f) => f.codigo === 'CMP-2026-0019').resultado, 'borrador');
  assert.equal(sinCuenta.resumen.cuadra, true);
  const tarde = analizarImportacion(ABIERTOS, { personas: personasDelPaquete(), hoy: '2026-12-16' });
  assert.equal(tarde.avisos.filter((a) => a.tipo === 'vence_antes_de_cargar').length, 9);
  assert.ok(tarde.avisos.filter((a) => a.tipo === 'nota_pendiente').length >= 5);
  const generico = analizarImportacion({ compromisos: [{ codigo: 'X', texto: 'Algo', responsables_principales: [{ id: 'Z', nombre: 'Encargados' }], fecha_limite: '2026-12-20' }] }, {});
  assert.equal(generico.resumen.rechazados, 1);
});
