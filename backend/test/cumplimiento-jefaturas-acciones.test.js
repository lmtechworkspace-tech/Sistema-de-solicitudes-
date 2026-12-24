'use strict';

/**
 * % de cumplimiento de jefaturas — acciones (etapa 1): roles, compromisos,
 * evidencia, reprogramación, bloqueo, anulación, proceso de vencidos, cierre
 * congelado del mes, importación y visibilidad. El cálculo en sí está
 * probado en cumplimiento-jefaturas-motor.test.js.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/cumplimientoJefaturas');
const { ACCIONES } = require('../server/router');

const fs_ = require('node:fs');
const PAQ = path.join(__dirname, '..', '..', 'documentacion', 'modulo-cumplimiento-jefaturas', 'paquete', 'data');

const DIRECTOR = 'director@homepymes.cl';
const ADMIN = 'luis@homepymes.cl';
const LIS = 'lisseth@homepymes.cl'; // jefatura
const ANA = 'ana@homepymes.cl'; // integrante del equipo de Lisseth
const HER = 'hernan@homepymes.cl'; // jefatura
const PEDRO = 'pedro@homepymes.cl'; // integrante del equipo de Hernán
const SINCTA = 'barbara@homepymes.cl'; // sin cuenta

function ctx(email, rol) { return { email, emails: [email], rol: rol || 'DEV', modulos: [] }; }
function enChile(fechaHora) { return () => new Date(fechaHora + '-03:00'); }
function relojEn(fechaHora) { C._fijarReloj(enChile(fechaHora)); }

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
  // Al comienzo no hay administradores: un ADM de SIGSO deja el módulo configurado.
  const r = C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro-adm@homepymes.cl', 'ADM'));
  assert.ok(!r._forbidden, r.message);
  const A = ctx(ADMIN);
  [[DIRECTOR, 'Rogelio', false, 0], [ADMIN, 'Luis', true, 1], [LIS, 'Lisseth', true, 2], [HER, 'Hernán', true, 3], [ANA, 'Ana', false, 9], [PEDRO, 'Pedro', false, 9]]
    .forEach(([e, n, j, o]) => assert.ok(!C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: o }, A)._validationError));
  return db;
}
function bitacoraDe(db, id) { return leerFilas_(db, 'CMP_BITACORA', COLUMNAS.CMP_BITACORA).filter((b) => b.entidad_id === id); }

test.afterEach(() => C._fijarReloj(null));

test('A01 · las acciones están en el router y los roles se resuelven en el servidor', () => {
  ['cmpInicio', 'cmpCrearCompromiso', 'cmpCerrarCompromiso', 'cmpTablero', 'cmpImportarCompromisos', 'cmpCerrarPeriodo'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
  const db = crearDb();
  // Ya hay administrador: un ADM de SIGSO que no lo es ya no cambia los ajustes.
  assert.ok(C.guardarAjustes(db, { administradores: ['x@y.cl'] }, ctx('otro-adm@homepymes.cl', 'ADM'))._forbidden);
  assert.ok(C.inicio(db, {}, ctx('extrano@homepymes.cl'))._forbidden, 'quien no está en el módulo no entra');
  const yo = C.inicio(db, {}, ctx(LIS));
  assert.deepEqual([yo.roles.jefatura, yo.roles.admin, yo.roles.director], [true, false, false]);
  assert.ok(C.inicio(db, {}, ctx(DIRECTOR)).roles.director);
  assert.equal(C.inicio(db, {}, ctx(ANA)).personas.find((p) => p.email === ANA).jefatura_email, LIS, 'el equipo sale del organigrama');
  // El menú (la sesión) muestra el módulo solo a quien está en él.
  assert.equal(C.accesoMenu_(db, ctx(ANA)), true);
  assert.equal(C.accesoMenu_(db, ctx('extrano@homepymes.cl', 'ADM')), false, 'con administradores ya definidos, un ADM ajeno no lo ve');
  const { perfilPublico } = require('../logica/portal');
  const cuenta = (e) => leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL).find((c) => JSON.stringify(c.emails).indexOf(e) !== -1);
  assert.equal(perfilPublico(cuenta(ANA), db).cumplimiento_jefaturas, true, 'la sesión trae el módulo');
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'CX', usuario: 'x@homepymes.cl', nombre: 'X', emails: ['x@homepymes.cl'], rol: 'DEV', modulos: [], activo: true });
  assert.equal(perfilPublico(cuenta('x@homepymes.cl'), db).cumplimiento_jefaturas, undefined, 'a quien no está, ni aparece');
  // Solo el administrador registra compromisos.
  assert.ok(C.crearCompromiso(db, { texto: 'Enviar matriz', responsables: [ANA], fecha_limite: '2026-12-18' }, ctx(LIS))._forbidden);
});

test('A02 · crear: reglas 1, 2, 3 y 8; borrador sin cuenta o sin fecha; correlativo', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  assert.match(C.crearCompromiso(db, { texto: 'Enviar matriz', responsables: ['Encargados'], fecha_limite: '2026-12-18' }, A).message, /genérico/);
  assert.match(C.crearCompromiso(db, { texto: 'Enviar matriz', responsables: [ANA, LIS, HER], fecha_limite: '2026-12-18' }, A).message, /Máximo 2/);
  assert.match(C.crearCompromiso(db, { texto: 'Enviar matriz', responsables: [ANA], fecha_limite: '2026-12-10' }, A).message, /anterior a hoy/);
  const a = C.crearCompromiso(db, { texto: 'Enviar la matriz de riesgos firmada', responsables: [ANA], plazo_texto: 'Semana del 21-12' }, A);
  assert.equal(a.codigo, 'CMP-2026-0001');
  assert.equal(a.fecha_limite, '2026-12-24', 'semana del 21 con el 25 feriado → jueves 24');
  assert.equal(a.estado, 'pendiente');
  const b = C.crearCompromiso(db, { texto: 'Traer propuesta de uniformes', responsables: [ANA], plazo_texto: 'Lo antes posible' }, A);
  assert.equal(b.estado, 'borrador');
  assert.match(b.avisos[0], /no aceptado/);
  const c = C.crearCompromiso(db, { texto: 'Revisar la ficha de Bárbara', responsables: [SINCTA], fecha_limite: '2026-12-18' }, A);
  assert.equal(c.estado, 'borrador');
  assert.match(c.avisos.join(' '), /Sin cuenta/);
  // Regla 8: el mismo compromiso no se crea dos veces sin confirmarlo.
  const dup = C.crearCompromiso(db, { texto: 'Enviar la matriz de riesgos firmada al Director', responsables: [ANA], fecha_limite: '2026-12-24' }, A);
  assert.equal(dup.codigo, 'POSIBLE_DUPLICADO');
  assert.equal(dup.duplicados[0].codigo, 'CMP-2026-0001');
  assert.equal(C.crearCompromiso(db, { texto: 'Enviar la matriz de riesgos firmada al Director', responsables: [ANA], fecha_limite: '2026-12-24', confirmar_duplicado: true }, A).codigo, 'CMP-2026-0004');
  // Un publicado no cambia de fecha editándolo (regla 6).
  assert.equal(C.actualizarCompromiso(db, { compromiso_id: a.compromiso_id, fecha_limite: '2026-12-30' }, A).codigo, 'USAR_REPROGRAMACION');
  // Al borrador sí se le fija la fecha y queda publicado.
  assert.equal(C.actualizarCompromiso(db, { compromiso_id: b.compromiso_id, fecha_limite: '2026-12-30' }, A).estado, 'pendiente');
  const lista = C.listarCompromisos(db, {}, A);
  assert.equal(lista.cuadratura.total, 3, '4 creados; el borrador sin cuenta queda fuera del total');
  assert.equal(lista.cuadratura.borradores_fuera_del_total, 1);
  assert.ok(lista.cuadratura.cuadra);
});

test('A03 · cerrar exige evidencia, la fecha la pone el servidor y el sistema decide a tiempo / con atraso', () => {
  const db = crearDb();
  const c = C.crearCompromiso(db, { texto: 'Enviar matriz firmada', responsables: [ANA], fecha_limite: '2026-12-15' }, ctx(ADMIN));
  assert.ok(C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id }, ctx(PEDRO))._forbidden, 'otro no lo cierra');
  assert.match(C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { tipo: 'comentario', contenido: '' } }, ctx(ANA)).message, /qué hiciste/);
  // 20-12: el texto solo no alcanza; hace falta un enlace, una foto o un archivo.
  const soloTexto = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'La envié' } }, ctx(ANA));
  assert.equal(soloTexto.codigo, 'FALTA_PRUEBA');
  assert.match(soloTexto.message, /foto o un archivo/);
  relojEn('2026-12-16T09:30:00');
  const r = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { tipo: 'enlace', contenido: 'https://drive/matriz.pdf' }, fecha_cierre_real: '2026-12-14' }, ctx(ANA));
  assert.equal(r.estado, 'cumplido_con_atraso', 'la fecha mandada por el cliente se ignora');
  assert.equal(r.fecha_cierre_real, '2026-12-16');
  assert.ok(bitacoraDe(db, c.compromiso_id).some((b) => b.accion === 'cerrar'));
  assert.match(C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { tipo: 'enlace', contenido: 'otra' } }, ctx(ANA)).message, /cerrado/);
  // La objeción reabre (el mes aún no está congelado): vuelve a vencido.
  const o = C.objetarCierre(db, { compromiso_id: c.compromiso_id, motivo: 'El enlace no abre' }, ctx(ADMIN));
  assert.equal(o.estado, 'vencido');
});

test('A04 · reprogramación: la pide el responsable, la aprueba la gestión; lo propio, el otro de la gestión', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const c = C.crearCompromiso(db, { texto: 'Enviar matriz', responsables: [ANA], fecha_limite: '2026-12-15' }, A);
  assert.match(C.solicitarReprogramacion(db, { compromiso_id: c.compromiso_id, fecha_nueva: '2027-01-05' }, ctx(ANA)).message, /motivo/);
  const s = C.solicitarReprogramacion(db, { compromiso_id: c.compromiso_id, fecha_nueva: '2027-01-05', motivo: 'Falta la firma del cliente' }, ctx(ANA));
  assert.equal(s.estado, 'PENDIENTE');
  assert.ok(C.resolverReprogramacion(db, { reprogramacion_id: s.reprogramacion_id, aprobar: true }, ctx(ANA))._forbidden, 'nadie se aprueba a sí mismo');
  const ok = C.resolverReprogramacion(db, { reprogramacion_id: s.reprogramacion_id, aprobar: true }, A);
  assert.equal(ok.fecha_limite, '2027-01-05');
  assert.equal(ok.fecha_limite_original, '2026-12-15');
  assert.equal(ok.periodo, '2027-01', 'se reprogramó antes del cierre: cuenta en el mes nuevo');
  // Segunda reprogramación: se avisa que contará con atraso.
  assert.match(C.solicitarReprogramacion(db, { compromiso_id: c.compromiso_id, fecha_nueva: '2027-01-12', motivo: 'Cliente de vacaciones' }, ctx(ANA)).aviso, /con atraso/);
  // Compromiso de una jefatura: desde el 20-12 el administrador también lo resuelve (controla como el Director).
  const j = C.crearCompromiso(db, { texto: 'Presentar plan de Plataformas', responsables: [LIS], fecha_limite: '2026-12-18' }, A);
  const sj = C.solicitarReprogramacion(db, { compromiso_id: j.compromiso_id, fecha_nueva: '2026-12-23', motivo: 'Espera reunión con Rogelio' }, ctx(LIS));
  assert.ok(C.resolverReprogramacion(db, { reprogramacion_id: sj.reprogramacion_id, aprobar: true }, ctx(HER))._forbidden, 'otra jefatura no aprueba');
  assert.equal(C.resolverReprogramacion(db, { reprogramacion_id: sj.reprogramacion_id, aprobar: true }, A).fecha_limite, '2026-12-23');
  // Compromiso del propio administrador: lo resuelve el Director.
  // (Luis deja de ser jefatura para que sea solo la regla «nadie se aprueba a sí mismo» la que frena.)
  C.guardarPersona(db, { persona_email: ADMIN, es_jefatura: false }, A);
  const l = C.crearCompromiso(db, { texto: 'Cargar los 44 compromisos', responsables: [ADMIN], fecha_limite: '2026-12-18' }, A);
  const sl = C.solicitarReprogramacion(db, { compromiso_id: l.compromiso_id, fecha_nueva: '2026-12-22', motivo: 'Faltan cuentas' }, A);
  assert.match(C.resolverReprogramacion(db, { reprogramacion_id: sl.reprogramacion_id, aprobar: true }, A).message, /tuyo/);
  assert.equal(C.resolverReprogramacion(db, { reprogramacion_id: sl.reprogramacion_id, aprobar: true }, ctx(DIRECTOR)).fecha_limite, '2026-12-22');
});

test('A05 · bloqueo validado: sale del cálculo del responsable y nace uno que cuenta para quien bloqueó', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const c = C.crearCompromiso(db, { texto: 'Publicar el manual de Plataformas', responsables: [ANA], fecha_limite: '2026-12-15' }, A);
  assert.ok(C.marcarBloqueado(db, { compromiso_id: c.compromiso_id, bloqueado_por_email: PEDRO, motivo: 'Falta el insumo' }, ctx(LIS))._forbidden, 'lo marca el responsable');
  const b = C.marcarBloqueado(db, { compromiso_id: c.compromiso_id, bloqueado_por_email: PEDRO, motivo: 'Pedro no ha enviado las capturas' }, ctx(ANA));
  assert.equal(b.estado, 'PENDIENTE');
  const v = C.resolverBloqueo(db, { bloqueo_id: b.bloqueo_id, validar: true }, A);
  assert.equal(v.estado, 'VALIDADO');
  const nuevo = C.getCompromiso(db, { compromiso_id: v.compromiso_trasladado_id }, A);
  assert.deepEqual(nuevo.responsables.map((x) => x.email), [PEDRO]);
  assert.equal(nuevo.bloqueo_de, c.compromiso_id);
  // A mitad de diciembre: para Ana queda fuera (bloqueado); para Pedro, vencido.
  relojEn('2026-12-16T10:00:00');
  const ana = C.detalleJefatura(db, { persona_email: ANA, periodo_id: '2026-12' }, A);
  assert.deepEqual(ana.compromisos.map((f) => [f.en_calculo, f.fuera]), [[false, 'bloqueado']]);
  const pedro = C.detalleJefatura(db, { persona_email: PEDRO, periodo_id: '2026-12' }, A);
  assert.deepEqual(pedro.compromisos.map((f) => [f.estado, f.puntaje]), [['vencido', 0]]);
});

test('A06 · proceso diario: vencidos con bitácora, idempotente; el día 1 congela el mes anterior y lo congelado no cambia', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const c1 = C.crearCompromiso(db, { texto: 'Enviar matriz firmada', responsables: [LIS], fecha_limite: '2026-12-31' }, A);
  const c2 = C.crearCompromiso(db, { texto: 'Traer propuesta de credencial', responsables: [LIS], fecha_limite: '2026-12-31' }, A);
  // A mitad de mes el proceso ya no cierra quincenas: solo congela el mes anterior, una vez.
  assert.equal(C.procesoDiario(db, enChile('2026-12-16T09:05:00')()).cierre.periodo_id, '2026-11', 'congela el mes anterior al que corre');
  assert.equal(C.procesoDiario(db, enChile('2026-12-17T09:05:00')()).cierre, null);
  relojEn('2026-12-31T17:00:00');
  C.cerrarCompromiso(db, { compromiso_id: c2.compromiso_id, evidencia: { comentario: 'credencial.pdf', enlace: 'https://drive.google.com/evidencia' } }, ctx(LIS));
  // 00:05 del 1: c1 vence; aún no se congela (antes de las 09:00).
  let r = C.procesoDiario(db, enChile('2027-01-01T00:05:00')());
  assert.equal(r.estados_actualizados, 1);
  assert.equal(r.cierre, null);
  assert.equal(C.procesoDiario(db, enChile('2027-01-01T00:06:00')()).estados_actualizados, 0, 'repetirlo no duplica');
  assert.equal(bitacoraDe(db, c1.compromiso_id).filter((b) => b.despues === 'vencido').length, 1);
  // 09:00: se congela diciembre.
  r = C.procesoDiario(db, enChile('2027-01-01T09:01:00')());
  assert.equal(r.cierre.periodo_id, '2026-12');
  assert.equal(C.procesoDiario(db, enChile('2027-01-01T09:03:00')()).cierre, null, 'no se congela dos veces');
  relojEn('2027-01-01T10:00:00');
  const t = C.tablero(db, { periodo_id: '2026-12' }, ctx(HER));
  assert.equal(t.provisional, false);
  const lis = t.tarjetas.find((x) => x.persona_id === LIS);
  assert.equal(lis.pct_total, 50, '1 a tiempo (100) + 1 vencido (0)');
  assert.equal(lis.semaforo, 'rojo');
  // Lo congelado no se toca: cerrar ahora c1 no cambia diciembre y no se puede anular.
  C.cerrarCompromiso(db, { compromiso_id: c1.compromiso_id, evidencia: { comentario: 'matriz.pdf', enlace: 'https://drive.google.com/evidencia' } }, ctx(LIS));
  assert.equal(C.tablero(db, { periodo_id: '2026-12' }, ctx(HER)).tarjetas.find((x) => x.persona_id === LIS).pct_total, 50);
  assert.equal(C.tablero(db, { periodo_id: '2026-12-Q2' }, ctx(HER)).periodo.id, '2026-12', 'un id viejo de quincena se lee como su mes');
  assert.match(C.anularCompromiso(db, { compromiso_id: c1.compromiso_id, motivo: 'Ya no aplica' }, ctx(DIRECTOR)).message, /cumplido/);
  assert.match(C.objetarCierre(db, { compromiso_id: c2.compromiso_id, motivo: 'no sirve' }, ctx(DIRECTOR)).message, /cerrado/);
  assert.match(C.cerrarPeriodo(db, { periodo_id: '2027-01' }, A).message, /todavía no termina/);
});

test('A07 · visibilidad: el integrante ve lo suyo; la jefatura, su equipo; el detalle de otro equipo no', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  C.crearCompromiso(db, { texto: 'Tarea de Ana', responsables: [ANA], fecha_limite: '2026-12-18' }, A);
  C.crearCompromiso(db, { texto: 'Tarea de Pedro', responsables: [PEDRO], fecha_limite: '2026-12-18' }, A);
  C.crearCompromiso(db, { texto: 'Tarea de Hernán', responsables: [HER], fecha_limite: '2026-12-18' }, A);
  assert.deepEqual(C.listarCompromisos(db, {}, ctx(ANA)).compromisos.map((x) => x.texto), ['Tarea de Ana']);
  assert.deepEqual(C.listarCompromisos(db, {}, ctx(LIS)).compromisos.map((x) => x.texto), ['Tarea de Ana']);
  assert.equal(C.listarCompromisos(db, {}, ctx(DIRECTOR)).compromisos.length, 3);
  assert.ok(C.tablero(db, {}, ctx(ANA))._forbidden, 'el tablero es de jefaturas');
  assert.ok(C.detalleJefatura(db, { persona_email: PEDRO }, ctx(LIS))._forbidden);
  // 2026-12-20: entre jefaturas se comparte el %, no las tareas.
  assert.ok(C.detalleJefatura(db, { persona_email: HER }, ctx(LIS))._forbidden, 'una jefatura no abre la ficha de otra');
  assert.ok(!C.detalleJefatura(db, { persona_email: HER }, ctx(DIRECTOR))._forbidden, 'el Director sí');
  assert.ok(!C.detalleJefatura(db, { persona_email: LIS }, ctx(LIS))._forbidden, 'la propia sí');
  assert.ok(!C.detalleJefatura(db, { persona_email: ANA }, ctx(LIS))._forbidden);
  const mios = C.misCompromisos(db, {}, ctx(ANA));
  assert.equal(mios.esta_semana.length, 1);
});

// Los datos reales (paquete/data) no se versionan: sin ellos esta prueba se salta.
const SIN_DATOS_A08 = fs_.existsSync(path.join(PAQ, 'compromisos_abiertos.json')) && fs_.existsSync(path.join(PAQ, 'personas.json')) ? false : 'sin los datos reales del paquete (no se versionan)';
test('A08 · importación de los 44: simulación, carga idempotente y cuadre con el paquete', { skip: SIN_DATOS_A08 }, () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const archivo = require(path.join(PAQ, 'compromisos_abiertos.json'));
  const personas = require(path.join(PAQ, 'personas.json'));
  const lista = Array.isArray(personas) ? personas : personas.personas;
  const mapa = {};
  lista.forEach((p) => { mapa[p.id] = p.id.toLowerCase() + '@homepymes.cl'; });
  // Todos con cuenta salvo Bárbara (P12).
  lista.filter((p) => p.id !== 'P12').forEach((p, i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'I' + i, usuario: mapa[p.id], nombre: p.nombre, emails: [mapa[p.id]], rol: 'DEV', modulos: [], activo: true }));
  assert.equal(C.importarCompromisos(db, { archivo, mapa_personas: {} }, A).codigo, 'FALTA_MAPA');
  assert.ok(C.importarCompromisos(db, { archivo, mapa_personas: mapa }, ctx(LIS))._forbidden);
  const sim = C.importarCompromisos(db, { archivo, mapa_personas: mapa, simular: true }, A);
  assert.equal(sim.simulado, true);
  assert.equal(sim.resumen.total, 44);
  assert.equal(sim.resumen.publicados_pendiente, 28, 'sin cuenta Bárbara: 28 publicados');
  assert.equal(leerFilas_(db, 'CMP_COMPROMISOS', COLUMNAS.CMP_COMPROMISOS).length, 0, 'simular no escribe');
  const r = C.importarCompromisos(db, { archivo, mapa_personas: mapa }, A);
  assert.equal(r.creados.length, 44);
  const otra = C.importarCompromisos(db, { archivo, mapa_personas: mapa }, A);
  assert.deepEqual([otra.creados.length, otra.omitidos.length], [0, 44], 'importar de nuevo no duplica');
  const l = C.listarCompromisos(db, {}, A);
  assert.equal(l.cuadratura.total, 28);
  assert.equal(l.cuadratura.borradores_fuera_del_total, 16);
  assert.ok(l.cuadratura.cuadra);
  // Al darle cuenta a Bárbara, sus compromisos se publican solos.
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'IB', usuario: mapa.P12, nombre: 'Bárbara', emails: [mapa.P12], rol: 'DEV', modulos: [], activo: true });
  assert.equal(C.listarCompromisos(db, {}, A).cuadratura.total, 29);
});

test('A09 · parámetros: un cambio aplica desde el mes siguiente y solo con aprobación del Director', () => {
  const db = crearDb();
  const pend = C.guardarConfig(db, { valores: { semaforo: { base: 'mostrado' } } }, ctx(ADMIN));
  assert.equal(pend.vigente_desde, '2027-01');
  assert.equal(pend.aprobado_por_director, false);
  assert.equal(C.getConfig(db, { periodo_id: '2027-01' }, ctx(ADMIN)).valores.semaforo.base, 'decimal', 'sin aprobar no aplica');
  assert.match(C.guardarConfig(db, { valores: {}, vigente_desde: '2026-12' }, ctx(ADMIN)).message, /siguiente/);
  assert.ok(C.guardarConfig(db, { valores: { pesos: { compromisos: 0.9, funciones: 0.3, equipo: 0.2 } } }, ctx(ADMIN))._validationError);
  assert.ok(C.aprobarConfig(db, { config_id: pend.config_id }, ctx(ADMIN))._forbidden);
  C.aprobarConfig(db, { config_id: pend.config_id }, ctx(DIRECTOR));
  assert.equal(C.getConfig(db, { periodo_id: '2027-01' }, ctx(ADMIN)).valores.semaforo.base, 'mostrado');
  assert.equal(C.getConfig(db, { periodo_id: '2026-12' }, ctx(ADMIN)).valores.semaforo.base, 'decimal', 'el mes en curso no cambia');
  // Una versión vieja guardada por quincena se lee como su mes.
  agregarFila_(db, 'CMP_CONFIG', { config_id: 'VIEJA', vigente_desde: '2026-12-Q1', valores: { semaforo: { verde_desde: 95 } }, aprobado_por_director: true, creado_en: '2026-12-14T12:00:00Z' });
  assert.equal(C.getConfig(db, { periodo_id: '2026-12' }, ctx(ADMIN)).valores.semaforo.verde_desde, 95);
});

test('A10 · recordatorios de las 09:00: vencido, vence hoy y próximos días; uno por jefatura, también a la que está al día', () => {
  const N = require('../logica/notificaciones');
  const original = N.enviarCorreoModulo;
  const enviados = [];
  N.enviarCorreoModulo = (db, o) => { enviados.push(o); return Promise.resolve({ enviado: true }); };
  try {
    const db = crearDb();
    const A = ctx(ADMIN);
    C.crearCompromiso(db, { texto: 'Matriz de riesgos', responsables: [ANA], fecha_limite: '2026-12-15' }, A); // vence hoy
    C.crearCompromiso(db, { texto: 'Informe de visitas', responsables: [ANA], fecha_limite: '2026-12-17' }, A); // en 2 días
    C.crearCompromiso(db, { texto: 'Planilla de turnos', responsables: [PEDRO], fecha_limite: '2026-12-14' }, A); // venció ayer
    C.crearCompromiso(db, { texto: 'Cotización lejana', responsables: [HER], fecha_limite: '2026-12-29' }, A); // nada que avisar
    const cerrado = C.crearCompromiso(db, { texto: 'Ya cerrado', responsables: [LIS], fecha_limite: '2026-12-15' }, A);
    C.cerrarCompromiso(db, { compromiso_id: cerrado.compromiso_id, evidencia: { tipo: 'enlace', contenido: 'https://drive/x' } }, ctx(LIS));
    C.procesoDiario(db, enChile('2026-12-15T00:10:00')());
    const r = C.recordatoriosDiarios(db, enChile('2026-12-15T09:00:00')());
    assert.deepEqual(r.enviados.map((x) => x.email).sort(), [ADMIN, LIS, HER].sort(), 'lo de Ana y Pedro (no son jefatura) le llega a su jefatura');
    const ana = enviados.find((o) => o.destinatario === LIS && o.evento === 'CMP_RECORDATORIO');
    assert.match(ana.cuerpo, /Vence hoy:[\s\S]*Matriz de riesgos/);
    assert.match(ana.cuerpo, /Vence en los próximos días:[\s\S]*Informe de visitas/);
    assert.equal(ana.solicitudId, 'CMP_RECORDATORIO:' + LIS + ':2026-12-15', 'clave diaria: repetirlo el mismo día no duplica');
    assert.match(enviados.find((o) => o.destinatario === HER && o.evento === 'CMP_RECORDATORIO').cuerpo, /Vencido sin cerrar[\s\S]*Planilla de turnos/);
    assert.ok(!enviados.some((o) => o.destinatario === ANA || o.destinatario === PEDRO));
  } finally {
    N.enviarCorreoModulo = original;
  }
});

test('A11 · la evidencia pide qué se hizo y una prueba: enlace, foto o archivo (20-12)', () => {
  const db = crearDb();
  const c = C.crearCompromiso(db, { texto: 'Enviar matriz', responsables: [ANA], fecha_limite: '2026-12-18' }, ctx(ADMIN));
  const r = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Enviada', enlace: 'drive carpeta' } }, ctx(ANA));
  assert.match(r.message, /https/, 'un enlace sin dirección completa no vale');
  assert.match(C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Enviada', archivos: ['no-existe'] } }, ctx(ANA)).message, /vuelve a subirlo/);
  const ok = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Enviada al Director', enlace: 'https://drive.google.com/x' } }, ctx(ANA));
  assert.equal(ok.estado, 'cumplido_a_tiempo');
  const ev = C.getCompromiso(db, { compromiso_id: c.compromiso_id }, ctx(ANA)).evidencias.map((e) => e.tipo);
  assert.deepEqual(ev, ['comentario', 'enlace'], 'queda qué se hizo y la prueba, por separado');
});

test('A12 · el promedio trimestral trae el historial de meses congelados de la persona (sin las quincenas viejas)', () => {
  const db = crearDb();
  const c = C.crearCompromiso(db, { texto: 'Matriz', responsables: [LIS], fecha_limite: '2026-12-15' }, ctx(ADMIN));
  C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Entregada en la reunión', enlace: 'https://drive.google.com/evidencia' } }, ctx(LIS));
  agregarFila_(db, 'CMP_RESULTADOS', { resultado_id: 'VIEJO', periodo_id: '2026-11-Q2', persona_email: LIS, pct_total: 10, pct_total_mostrado: 10, semaforo: 'rojo' });
  C.procesoDiario(db, enChile('2027-01-01T09:30:00')());
  relojEn('2027-01-01T10:00:00');
  const p = C.promedioTrimestral(db, { persona_email: LIS, trimestre: '2026-T4' }, ctx(LIS));
  assert.deepEqual(p.historial.map((h) => h.periodo_id), ['2026-12']);
  assert.equal(p.historial[0].pct_total_mostrado, 100);
  assert.equal(p.pct, 100);
  assert.ok(C.promedioTrimestral(db, { persona_email: LIS }, ctx(HER))._forbidden, 'otra jefatura no lo ve');
});


// ---------------------------------------------------------------- tareas (2026-12-15)
function conCorreos(fn) {
  const N = require('../logica/notificaciones');
  const original = N.enviarCorreoModulo;
  const enviados = [];
  N.enviarCorreoModulo = (db, o) => { enviados.push(o); return Promise.resolve({ enviado: true }); };
  try { return fn(enviados); } finally { N.enviarCorreoModulo = original; }
}

test('A13 · agregar las tareas de una reunión: valida todo antes, crea todas y avisa a cada uno', () => conCorreos((enviados) => {
  const db = crearDb();
  assert.ok(C.crearVarios(db, { origen_ref: 'Reunión semanal 18-12', tareas: [{ texto: 'Cotizar', responsables: [ANA] }] }, ctx(LIS))._forbidden, 'solo el administrador');
  const malo = C.crearVarios(db, { origen_ref: 'Reunión semanal 18-12', tareas: [
    { texto: 'Enviar la cotización a Precon', responsables: [LIS], fecha_limite: '2026-12-18' },
    { texto: 'Algo', responsables: [], fecha_limite: '2026-12-10' }
  ] }, ctx(ADMIN));
  assert.equal(malo.codigo, 'LINEAS_CON_ERROR');
  assert.match(malo.message, /Línea 2/);
  assert.equal(C.listarCompromisos(db, {}, ctx(ADMIN)).compromisos.length, 0, 'con un error no se crea ninguna');
  const ok = C.crearVarios(db, { origen_ref: 'Reunión semanal 18-12', tareas: [
    { texto: 'Enviar la cotización a Precon', responsables: [LIS], fecha_limite: '2026-12-18' },
    { texto: 'Entregar el informe de visitas', responsables: [ANA, LIS], fecha_limite: '2026-12-22' },
    { texto: 'Definir el plan de salida a terreno', responsables: [HER] }
  ] }, ctx(ADMIN));
  assert.equal(ok.creadas.length, 3);
  assert.equal(ok.creadas[2].estado, 'borrador', 'sin fecha queda en borrador');
  const lista = C.listarCompromisos(db, {}, ctx(ADMIN)).compromisos;
  assert.ok(lista.every((v) => v.origen_ref === 'Reunión semanal 18-12'));
  assert.deepEqual(enviados.map((o) => o.destinatario).sort(), [LIS, HER, LIS].sort(), 'lo de Ana le llega a su jefatura');
  assert.match(enviados.find((o) => o.destinatario === LIS).asunto, /2 tareas nuevas/);
}));

test('A14 · derivar: el responsable la pasa a otra persona; lo vencido no se deriva; avisa a quien la recibe', () => conCorreos((enviados) => {
  const db = crearDb();
  const c = C.crearCompromiso(db, { texto: 'Entregar la planificación 2027', responsables: [HER], fecha_limite: '2026-12-18' }, ctx(ADMIN));
  assert.ok(C.derivarCompromiso(db, { compromiso_id: c.compromiso_id, a_email: LIS, motivo: 'vacaciones' }, ctx(ANA))._forbidden, 'otro no la deriva');
  assert.ok(C.derivarCompromiso(db, { compromiso_id: c.compromiso_id, a_email: LIS, motivo: '' }, ctx(HER))._validationError, 'pide motivo');
  const v = C.derivarCompromiso(db, { compromiso_id: c.compromiso_id, a_email: LIS, motivo: 'Vacaciones del 21-12 al 4-01' }, ctx(HER));
  assert.deepEqual(v.responsables.map((x) => x.email), [LIS]);
  assert.ok(bitacoraDe(db, c.compromiso_id).some((b) => b.accion === 'derivar'));
  assert.ok(enviados.some((o) => o.destinatario === LIS && /derivaron/.test(o.asunto)));
  const vieja = C.crearCompromiso(db, { texto: 'Listado de OT', responsables: [HER], fecha_limite: '2026-12-14' }, ctx(ADMIN));
  C.procesoDiario(db, enChile('2026-12-15T00:10:00')());
  relojEn('2026-12-15T10:00:00');
  assert.match(C.derivarCompromiso(db, { compromiso_id: vieja.compromiso_id, a_email: LIS, motivo: 'vacaciones' }, ctx(HER)).message, /vencida ya contó/);
}));

test('A15 · conteos por persona y por reunión, y el detalle trae todas sus tareas', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const a = C.crearCompromiso(db, { texto: 'Listado de OT', responsables: [HER], fecha_limite: '2026-12-14', origen_ref: 'Reunión 14-12' }, A);
  const b = C.crearCompromiso(db, { texto: 'Planificación 2027', responsables: [HER], fecha_limite: '2026-12-15', origen_ref: 'Reunión 14-12' }, A);
  C.crearCompromiso(db, { texto: 'Demos de Gestión Integral', responsables: [HER], fecha_limite: '2026-12-29', origen_ref: 'Reunión 14-12' }, A);
  C.crearCompromiso(db, { texto: 'Informe de herramientas', responsables: [HER], origen_ref: 'Reunión 11-12' }, A);
  C.cerrarCompromiso(db, { compromiso_id: b.compromiso_id, evidencia: { comentario: 'Entregada al Director', enlace: 'https://drive.google.com/evidencia' } }, ctx(HER));
  C.procesoDiario(db, enChile('2026-12-15T00:10:00')());
  relojEn('2026-12-15T10:00:00');
  assert.ok(a);
  const t = C.tablero(db, {}, ctx(DIRECTOR));
  const her = t.tarjetas.find((x) => x.persona_id === HER);
  assert.deepEqual([her.tareas.total, her.tareas.cumplidas, her.tareas.atrasadas, her.tareas.por_venir, her.tareas.sin_fecha], [4, 1, 1, 1, 1]);
  assert.equal(her.tareas.pct, 50, 'a tiempo 100 + vencido 0 → 50');
  assert.equal(t.tareas.total, 4);
  const det = C.detalleJefatura(db, { persona_email: HER }, ctx(DIRECTOR));
  assert.equal(det.tareas.length, 4, 'el Director ve todas sus tareas en la reunión');
  assert.ok(C.detalleJefatura(db, { persona_email: HER }, ctx(LIS))._forbidden, 'otra jefatura ya no');
  const reu = C.reuniones(db, {}, ctx(ADMIN));
  const r14 = reu.reuniones.find((x) => x.nombre === 'Reunión 14-12');
  assert.deepEqual([r14.conteo.total, r14.conteo.cumplidas, r14.conteo.atrasadas], [3, 1, 1]);
  assert.ok(reu.reuniones.some((x) => x.nombre === 'Reunión 11-12'));
});

test('A16 · traer los acuerdos de una minuta: solo con responsable del módulo, sin repetir; lo hecho entra cumplido', () => conCorreos(() => {
  const db = crearDb();
  agregarFila_(db, 'MINUTAS', { minuta_id: 'M1', correlativo: 'MIN-2026-04', titulo: 'Reunión semanal', fecha: '2026-12-11', activa: true });
  [
    { compromiso_id: 'K1', numero: 1, texto: 'Enviar la cotización a Precon', responsables: [{ email: LIS, nombre: 'Lisseth' }], fecha_limite: '2026-12-18' },
    { compromiso_id: 'K2', numero: 2, texto: 'Comprar la pizarra', responsables: [{ nombre: 'Marisol' }], fecha_limite: '2026-12-18' },
    { compromiso_id: 'K3', numero: 3, texto: 'Catálogo terminado', responsables: [{ email: LIS }], fecha_limite: '2026-12-12', hecho_en: '2026-12-12T10:00:00Z' },
    { compromiso_id: 'K4', numero: 4, texto: 'Plan de salida a terreno', responsables: [{ email: HER }, { email: ANA }] }
  ].forEach((c) => agregarFila_(db, 'MINUTA_COMPROMISOS', Object.assign({ minuta_id: 'M1', activa: true }, c)));
  const lista = C.reuniones(db, {}, ctx(ADMIN)).minutas;
  assert.deepEqual([lista[0].correlativo, lista[0].acuerdos, lista[0].ya_traidos], ['MIN-2026-04', 4, 0]);
  const sim = C.traerMinuta(db, { minuta_id: 'M1', simular: true }, ctx(ADMIN));
  assert.equal(sim.a_traer.length, 3);
  assert.equal(sim.omitidos.length, 1);
  assert.equal(sim.acuerdos.find((x) => x.compromiso_id === 'K3').hecho_en, '2026-12-12');
  const r = C.traerMinuta(db, { minuta_id: 'M1' }, ctx(ADMIN));
  assert.equal(r.creadas.length, 3);
  const k3 = r.creadas.find((x) => x.texto === 'Catálogo terminado');
  assert.equal(k3.estado, 'cumplido_a_tiempo', 'lo hecho en la minuta entra cumplido, con su día');
  assert.equal(r.origen_ref, 'MIN-2026-04 · Reunión semanal · 2026-12-11');
  assert.equal(C.traerMinuta(db, { minuta_id: 'M1' }, ctx(ADMIN)).creadas.length, 0, 'traerla de nuevo no duplica');
  assert.equal(C.reuniones(db, {}, ctx(ADMIN)).minutas[0].ya_traidos, 3);
}));

test('A17 · traer una minuta con responsables solo por nombre, parecidas y fechas pasadas', () => conCorreos(() => {
  const db = crearDb();
  const A = ctx(ADMIN);
  assert.ok(!C.guardarPersona(db, { persona_email: HER, nombre: 'Hernán González', es_jefatura: true, orden: 3 }, A)._validationError);
  C.crearCompromiso(db, { texto: 'Enviar la cotización de GDE a Precon o cerrar el tema formalmente', responsables: [LIS], fecha_limite: '2026-12-22' }, A);
  agregarFila_(db, 'MINUTAS', { minuta_id: 'M2', correlativo: 'MIN-2026-03', titulo: 'Planificación 2027', fecha: '2026-12-07', activa: true });
  [
    { compromiso_id: 'N1', numero: 1, texto: 'Capacitación técnica de Gestión Integral a Constanza', responsables: [{ nombre: 'Hernan' }], fecha_limite: '2026-12-20' },
    { compromiso_id: 'N2', numero: 2, texto: 'Confirmar el intercambio de oficinas', responsables: [{ nombre: 'Director' }] },
    { compromiso_id: 'N3', numero: 3, texto: 'Enviar a Precon la cotización de GDE o cerrar el tema', responsables: [{ nombre: 'Lisseth' }] },
    { compromiso_id: 'N4', numero: 4, texto: 'Revisar el contrato de la patente', responsables: [{ nombre: 'Hernán González' }, { nombre: 'Encargados de plataformas' }], fecha_limite: '2026-12-10' },
    { compromiso_id: 'N5', numero: 5, texto: 'Traspasar los clientes', responsables: [{ nombre: 'Encargados de plataformas' }] }
  ].forEach((c) => agregarFila_(db, 'MINUTA_COMPROMISOS', Object.assign({ minuta_id: 'M2', activa: true }, c)));
  const sim = C.traerMinuta(db, { minuta_id: 'M2', simular: true }, A);
  const por = {}; sim.acuerdos.forEach((x) => { por[x.compromiso_id] = x; });
  assert.deepEqual(por.N1.responsables, ['Hernán González'], 'un nombre suelto y sin tilde encuentra a la persona');
  assert.deepEqual(por.N2.responsables, ['Rogelio'], '«Director» es el Director del módulo');
  assert.ok(por.N3.parecida_a && /Precon/.test(por.N3.parecida_a.texto), 'marca la parecida a una tarea que ya existe');
  assert.equal(por.N3.sugerido, false);
  assert.equal(por.N4.fecha_limite, null, 'una fecha ya pasada no se copia');
  assert.equal(por.N4.fecha_pasada, '2026-12-10');
  assert.deepEqual(por.N4.quedan_fuera, ['Encargados de plataformas']);
  assert.equal(sim.omitidos.length, 1);
  assert.match(sim.omitidos[0].motivo, /Encargados de plataformas/);
  assert.equal(sim.a_traer.length, 3, 'sin elegir, la parecida no entra');
  const r = C.traerMinuta(db, { minuta_id: 'M2', ids: ['N1', 'N3'] }, A);
  assert.equal(r.creadas.length, 2, 'con ids entra lo elegido, aunque sea parecida');
  const r2 = C.traerMinuta(db, { minuta_id: 'M2' }, A);
  assert.deepEqual(r2.creadas.map((x) => x.texto).sort(), ['Confirmar el intercambio de oficinas', 'Revisar el contrato de la patente']);
  assert.equal(r2.ya_traidos, 2);
}));
