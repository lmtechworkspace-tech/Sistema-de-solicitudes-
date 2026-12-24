'use strict';

// Cruce de la planilla con el listado de GDE (24-12-2026). Personas y empresas ficticias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/migracionTrabajadores');
const C = require('../logica/cruceGde');
const { ACCIONES } = require('../server/router');

const T = Object.keys(COLUMNAS).filter((h) => /^(DP_|PLAT_|BIBLIOTECA_)/.test(h)).concat(['CAT_CLIENTES', 'CUENTAS_PORTAL', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CONFIG_FERIADOS', 'LOG_SISTEMA']);
const c_ = (email, mas) => Object.assign({ email, emails: [email], rol: 'DEV' }, mas || {});
const ADM = c_('admin@ej.cl', { rol: 'ADM', super_admin: true }), SUP = c_('sup@ej.cl'), ANA = c_('ana@ej.cl'), BRU = c_('bruno@ej.cl');
const HOY = '2026-12-24';
const bien = (r) => { assert.ok(r && !r._validationError && !r._forbidden, JSON.stringify(r)); return r; };
const mal = (r, re) => { assert.equal(r._validationError, true, JSON.stringify(r)); if (re) assert.match(r.message, re); };
const veta = (r) => assert.equal(r._forbidden, true, JSON.stringify(r));
const R = (n) => n + '-' + M.dvDe_(n);
const CAB = 'RUT\tDV\t1er APELLIDO\t2do APELLIDO\tNOMBRES\tFECHA CONTRATO\tSUELDO BASE\tCENTRO DE COSTO\tCARGO\tFIN DE PLAZO\tFINIQUITO\tCAUSAL';
const linea = (n, x) => { x = Object.assign({ a: 'Rojas', b: 'Soto', n: 'Persona' + n, con: '01/12/2026', cc: 'OBRA UNO', car: 'Jornal', fin: 'Indef', fq: 'Activo', cau: '' }, x); return [n, x.dv || M.dvDe_(n), x.a, x.b, x.n, x.con, '$600.000', x.cc, x.car, x.fin, x.fq, x.cau].join('\t'); };
const CG = 'RUT\tNombre\tCentro de costo\tFecha contrato\tFecha término\tEstado\tCausal';
const gde = (n, x) => { x = Object.assign({ rut: R(n), nom: 'PERSONA' + n + ' ROJAS SOTO', cc: 'OBRA UNO', con: '01-12-2026', ter: '', est: 'Activo', cau: '' }, x); return [x.rut, x.nom, x.cc, x.con, x.ter, x.est, x.cau].join('\t'); };
const lst = (l) => [CG].concat(l).join('\n');

test.beforeEach(() => M._fijarReloj(() => Date.parse(HOY + 'T15:00:00Z')));
test.after(() => M._fijarReloj(null));

function db_(lineas) {
  const db = abrirDb_();
  T.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  [SUP, ANA, BRU].forEach((x, i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c' + i, emails: JSON.stringify([x.email]), rol: 'DEV' }));
  bien(M.guardarAcceso(db, { usuario_email: SUP.email, nombre: 'Supervisión', rol: 'SUPERVISOR' }, ADM));
  [ANA, BRU].forEach((x) => bien(M.guardarAcceso(db, { usuario_email: x.email, nombre: x.email, rol: 'REVISOR' }, SUP)));
  bien(M.repartir(db, { lista: 'Empresa Uno SpA\nEmpresa Dos', personas: [ANA.email, BRU.email], por_dia: 1, desde: '2026-12-22', confirmar: true }, SUP));
  const id = M.getPanel(db, {}, SUP).empresas.find((e) => e.nombre === 'Empresa Uno SpA').empresa_id;
  bien(M.cargarPlanilla(db, { empresa_id: id, texto: [CAB].concat(lineas).join('\n'), esperadas: lineas.length, confirmar: true }, ANA));
  return { db, id, ver: () => M.getEmpresa(db, { empresa_id: id }, SUP), cruza: (l, q) => bien(M.cruzarGde(db, { empresa_id: id, texto: lst(l), confirmar: true }, q || ANA)).resumen,
    tareas: () => M.getPanel(db, {}, ANA).tareas.ahora.map((t) => t.tipo) };
}
/** Solo reglas: una fila contra una lista de contratos. */
function uno(l, g, o) {
  const p = M.leerPlanilla_([CAB].concat(l).join('\n')).filas.map((x, i) => ({ fila_id: 'f' + i, planilla: x })), x = C.leerListado_(lst(g));
  return C.cruzar_(p, x.contratos, Object.assign({ cols: x.cols, hoy: HOY, rutOk: M.rutOk_ }, o || {}));
}

test('listado: títulos en cualquier orden, fechas de Excel y avisos de lo que no se entiende', () => {
  const l = C.leerListado_('Personal de la empresa\n\nEstado\tFecha Ingreso\tRut\tNombre Completo\tCentro Costo\nActivo\t46357\t' + R(11111111) + '\tANA SOTO\tOBRA\nPostergado\t01-12-2026\t' + R(12222222) + '\tLUIS SOTO\tOBRA\nRaro\t31-02-2026\t' + R(13333333) + '\tEVA SOTO\tOBRA\nActivo\t\t\tSIN RUT\tOBRA');
  assert.deepEqual(l.cols, ['rut', 'nom', 'est', 'cc', 'con']); assert.equal(l.contratos.length, 3); assert.equal(l.contratos[0].con, '2026-12-01'); assert.equal(l.contratos[1].est, 'POSTERGADO');
  assert.equal(l.problemas.length, 3); assert.equal(C.leerListado_('a\tb\n1\t2').cabecera, false);
  assert.deepEqual(['159-1', 'Art. 159 N° 1', '1591', '159', 'x'].map(C.causal_), ['159-1', '159-1', '159-1', '159', '']);
  assert.deepEqual(['Traslado', 'Traslado pendiente firma', 'Finiquitado159-4', 'Sin Ingreso'].map(C.estado_), ['TRASLADO', 'TRASLADO_PENDIENTE', 'FINIQUITADO', 'SIN_INGRESO']);
});

test('reglas: cada caso sugiere lo que corresponde y ante la duda pregunta', () => {
  const s = (l, g) => { const r = uno([l], g).filas.f0; return [r.r, r.sug.salida, r.sug.gestiones.join()]; }, n = 11111111;
  assert.deepEqual(s(linea(n), [gde(n)]), ['COINCIDE', 'NADA', '']);
  assert.deepEqual(s(linea(n), [gde(12222222)]), ['NO_ESTA', 'GDE', 'INGRESAR']);
  assert.deepEqual(s(linea(n, { car: '' }), [gde(12222222)]), ['NO_ESTA', 'PREGUNTA', '']);
  assert.deepEqual(s(linea(n, { fq: '20/12/2026', cau: '159-4' }), [gde(n)]), ['DIFIERE', 'GDE', 'FINIQUITAR']);
  assert.deepEqual(s(linea(n, { fq: '20/12/2026' }), [gde(n)]), ['DIFIERE', 'PREGUNTA', ''], 'sin causal no se finiquita');
  assert.deepEqual(s(linea(n, { fq: '20/11/2026', cau: '159-4' }), [gde(n)]), ['DIFIERE', 'PREGUNTA', ''], 'finiquito anterior al contrato');
  assert.deepEqual(s(linea(n, { fq: 'Sin ingreso' }), [gde(n)]), ['DIFIERE', 'GDE', 'SIN_INGRESO']);
  assert.deepEqual(s(linea(n, { fq: 'Sin ingreso' }), [gde(12222222)]), ['COINCIDE', 'NADA', '']);
  assert.deepEqual(s(linea(n), [gde(n, { con: '03-12-2026' })]), ['DIFIERE', 'PREGUNTA', '']);
  assert.deepEqual(s(linea(n), [gde(n, { est: 'Postergado' })]), ['DIFIERE', 'PREGUNTA', '']);
  assert.deepEqual(s(linea(n), [gde(n, { con: '01-03-2026', cc: 'OTRA' })]), ['FALTA_CONTRATO', 'PREGUNTA', '']);
  assert.deepEqual(s(linea(n), [gde(n, { con: '01-03-2026', ter: '01-06-2026', est: 'Finiquitado' })]), ['FALTA_CONTRATO', 'GDE', 'ACTIVAR'], 'terminó antes: es otro contrato aunque sea la misma obra');
  const v = uno([linea(n, { fin: '20/12/2026' })], [gde(n, { ter: '20-12-2026' })]).filas.f0;
  assert.equal(v.r, 'COINCIDE'); assert.equal(v.sug.urgente, true); assert.equal(v.basta, false, 'plazo vencido no se da por listo');
});

test('RUT distinto y ficha doble: se encuentra por nombre y no se propone ingresar', () => {
  const l = linea(11111111, { a: 'Pérez', b: 'Díaz', n: 'Juan José' });
  let r = uno([l], [gde(12222222, { nom: 'JUAN JOSE PEREZ DIAZ' })]);
  assert.equal(r.filas.f0.por, 'NOMBRE'); assert.equal(r.filas.f0.sug.salida, 'PREGUNTA'); assert.equal(r.filas.f0.dif[0].id, 'rut'); assert.equal(r.sobran.length, 0, 'no se cuenta además como sobrante');
  r = uno([l], [gde(11111111, { nom: 'JUAN JOSE PEREZ DIAZ' }), gde(12222222, { nom: 'PEREZ DIAZ JUAN JOSE' })]);
  assert.equal(r.filas.f0.r, 'COINCIDE'); assert.equal(r.filas.f0.basta, false); assert.equal(r.filas.f0.sug.asunto, 'Ficha doble');
  assert.equal(uno([l], [gde(12222222, { nom: 'JUAN PEREZ' })]).filas.f0.r, 'NO_ESTA', 'dos palabras iguales no bastan');
});

test('dos contratos de la misma persona: cada fila toma el suyo', () => {
  const n = 11111111, r = uno([linea(n, { con: '01/03/2026', cc: 'OBRA DOS', fq: '01/09/2026', cau: '159-5' }), linea(n)], [gde(n), gde(n, { con: '01-03-2026', cc: 'OBRA DOS', est: 'Finiquitado', ter: '01-09-2026', cau: '159-5' })]);
  assert.deepEqual([r.filas.f0.r, r.filas.f1.r, r.filas.f0.basta, r.filas.f1.basta], ['COINCIDE', 'COINCIDE', true, true]);
});

test('solo se da por igual lo que el listado trae', () => {
  const x = C.leerListado_('RUT\tNombre\tEstado\n' + R(11111111) + '\tPERSONA11111111 ROJAS SOTO\tActivo'), p = M.leerPlanilla_(CAB + '\n' + linea(11111111)).filas[0];
  const r = C.cruzar_([{ fila_id: 'a', planilla: p }], x.contratos, { cols: x.cols, hoy: HOY, rutOk: M.rutOk_ }).filas.a;
  assert.equal(r.r, 'COINCIDE'); assert.equal(r.basta, false); assert.equal(r.chk.centro, 'SIN_VER'); assert.equal(r.chk.sueldo, 'SIN_VER');
});

test('cruce: vista previa sin guardar, permisos y listado equivocado', () => {
  const { db, id, ver } = db_([linea(11111111), linea(12222222)]);
  assert.equal(typeof ACCIONES.cruzarMigTrabGde, 'function');
  const d = { empresa_id: id, texto: lst([gde(11111111), gde(14444444)]) };
  const v = bien(M.cruzarGde(db, d, ANA)); assert.equal(v.vista_previa, true); assert.equal(v.resumen.listas, 1); assert.equal(v.sobran.length, 1); assert.equal(ver().filas[0].gde, null); assert.equal(ver().fuera.length, 0);
  veta(M.cruzarGde(db, d, BRU));
  mal(M.cruzarGde(db, { empresa_id: id, texto: lst([gde(15555555)]) }, ANA), /Ninguna persona/); mal(M.cruzarGde(db, { empresa_id: id, texto: 'hola' }, ANA), /títulos/);
  mal(M.cruzarGde(db, { empresa_id: id, texto: 'RUT\tNombre\tCentro\n' + R(11111111) + '\tX\tY' }, ANA), /Estado/);
});

test('primer cruce: lo que coincide queda listo, lo demás por revisar, y los que sobran se anotan', () => {
  const { ver, cruza, tareas } = db_([linea(11111111), linea(12222222), linea(13333333)]);
  assert.ok(tareas().includes('CRUZAR'));
  const res = cruza([gde(11111111), gde(12222222, { cc: 'OTRA OBRA' }), gde(14444444), gde(15555555, { est: 'Finiquitado', ter: '05-12-2026' }), gde(16666666, { rut: '16666666-1', est: 'Postergado' })]);
  assert.deepEqual([res.listas, res.revisar, res.sobran_abiertos, res.sobran_cerrados], [1, 2, 2, 1]);
  const x = ver(), [a, b, c] = x.filas;
  assert.equal(a.estado, 'CORRECTO'); assert.equal(a.chk.sueldo, 'SIN_VER'); assert.equal(a.revisado_por, ANA.email); assert.deepEqual(a.falta, []);
  assert.equal(b.estado, 'SIN_REVISAR'); assert.equal(b.gde.gde.cc, 'OTRA OBRA'); assert.equal(b.chk.centro, 'DIFIERE'); assert.match(b.hallazgo, /OTRA OBRA/); assert.equal(c.est_gde, 'NO_ESTA');
  assert.equal(x.empresa.listado, 'ENTREGADO'); assert.deepEqual(x.fuera.map((f) => f.est_gde), ['Activo', 'Postergado']); assert.match(x.fuera[1].observacion, /no es válido/);
  assert.ok(!tareas().includes('CRUZAR') && !tareas().includes('LISTADO')); assert.deepEqual(tareas(), ['COMPARAR', 'CORREO'], 'primero las diferencias: así sale un solo correo');
  // Repetir el mismo listado no duplica; si uno ya no sobra, sale de la lista.
  cruza([gde(11111111), gde(12222222, { cc: 'OTRA OBRA' }), gde(14444444)]); assert.deepEqual(ver().fuera.map((f) => f.rut), [R(14444444)]);
});

test('una fila dada por buena a mano vuelve si GDE muestra otra cosa, y no insiste si se acepta', () => {
  const { db, ver, cruza } = db_([linea(11111111), linea(12222222)]), OK = { nombre: 'OK', centro: 'OK', tipo: 'OK', fecha: 'OK', sueldo: 'OK', cargo: 'OK', afp: 'OK', cuenta: 'OK' };
  const guarda = (d) => { const f = ver().filas[0]; return M.guardarFila(db, Object.assign({ fila_id: f.fila_id, version: f.version }, d), ANA); };
  bien(guarda({ est_gde: 'ACTIVO', chk: OK, estado: 'CORRECTO' }));
  const l = [gde(11111111, { con: '05-12-2026' }), gde(12222222)];
  assert.equal(cruza(l).devueltas, 1); assert.equal(ver().filas[0].decision, 'DEVUELTA'); assert.match(ver().filas[0].decision_obs, /05-12-2026/);
  bien(guarda({ est_gde: 'ACTIVO', chk: OK, estado: 'CORRECTO', hallazgo: 'La empresa confirmó el 05-12.' })); assert.equal(ver().filas[0].decision, '');
  assert.equal(cruza(l).devueltas, 0, 'la misma diferencia ya aceptada');
  assert.equal(cruza([gde(11111111, { con: '09-12-2026' }), gde(12222222)]).devueltas, 1, 'una diferencia nueva sí');
});

test('segundo cruce: comprueba lo hecho y devuelve lo que no quedó guardado', () => {
  const { db, id, ver, cruza, tareas } = db_([linea(11111111, { fq: 'Sin ingreso' }), linea(12222222)]);
  cruza([gde(11111111), gde(12222222)]);
  const f = () => ver().filas[0], v = (d) => Object.assign({ fila_id: f().fila_id, version: f().version }, d);
  assert.equal(f().gde.sug.gestiones[0], 'SIN_INGRESO');
  bien(M.guardarFila(db, v({ estado: 'POR_HACER', gestiones: ['SIN_INGRESO'], hacer: 'Marcar', chk: Object.assign({}, f().chk) }), ANA)); assert.equal(f().aut, 'PEDIDA');
  bien(M.decidirFila(db, v({ accion: 'AUTORIZAR' }), SUP)); bien(M.terminarFila(db, v({ hecho: 'Marcada', gestion_en: HOY, verificado: true }), ANA));
  assert.equal(f().estado, 'HECHO'); assert.equal(ver().empresa.por_comprobar, 1); assert.match(ver().empresa.falta.join(), /otro cruce/); assert.deepEqual(tareas(), ['COMPROBAR']);
  mal(M.decidirEmpresa(db, { empresa_id: id, accion: 'CERRAR' }, SUP));
  assert.equal(cruza([gde(11111111), gde(12222222)]).devueltas, 1); assert.equal(f().decision, 'DEVUELTA'); assert.match(f().decision_obs, /no quedó en GDE/);
  const r = cruza([gde(11111111, { est: 'Sin ingreso' }), gde(12222222)]); assert.equal(r.devueltas, 0); assert.equal(f().decision, ''); assert.equal(ver().empresa.por_comprobar, 0); assert.equal(ver().empresa.estado, 'EN_REVISION');
});

test('lo que alguien está resolviendo no cambia de estado con un cruce', () => {
  const { db, ver, cruza } = db_([linea(11111111), linea(12222222)]), l = [gde(11111111, { cc: 'OTRA' }), gde(12222222)];
  cruza(l); const f = ver().filas[0];
  bien(M.preguntarFila(db, { fila_id: f.fila_id, version: f.version, asunto: 'Centro', texto: '¿Cuál vale?' }, ANA)); cruza(l);
  assert.equal(ver().filas[0].estado, 'POR_CONSULTAR'); assert.equal(ver().filas[0].hallazgo, f.hallazgo);
});

test('la misma obra con dos nombres: lo decide la supervisión y se vuelve a comparar', () => {
  const { db, id, ver, cruza } = db_([linea(11111111), linea(12222222)]);
  const r = cruza([gde(11111111, { cc: 'EDIFICIO UNO' }), gde(12222222, { cc: 'EDIFICIO UNO' })]);
  assert.deepEqual(r.centros, [{ excel: 'OBRA UNO', gde: 'EDIFICIO UNO', n: 2 }]);
  const o = { empresa_id: id, obra: { excel: 'OBRA UNO', gde: 'EDIFICIO UNO' } };
  veta(M.guardarEmpresa(db, o, ANA)); assert.equal(bien(M.guardarEmpresa(db, o, SUP)).listas, 2);
  assert.deepEqual(ver().filas.map((f) => f.estado), ['CORRECTO', 'CORRECTO']);
});

test('corregir la planilla rehace la comparación sin volver a pedir el listado', () => {
  const { db, ver, cruza } = db_([linea(11111111), linea(12222222)]); cruza([gde(11111111, { con: '05-12-2026' }), gde(12222222)]);
  const f = ver().filas[0]; bien(M.guardarFila(db, { fila_id: f.fila_id, version: f.version, planilla: { con: '05-12-2026' } }, ANA)); assert.equal(ver().filas[0].gde.r, 'COINCIDE'); assert.equal(ver().filas[0].chk.fecha, 'OK');
});

test('un listado sin centro ni fecha no da por buena a la persona: hay que mirar esos datos', () => {
  const { db, id, ver } = db_([linea(11111111)]);
  bien(M.cruzarGde(db, { empresa_id: id, texto: 'RUT\tNombre\tEstado\n' + R(11111111) + '\tPERSONA11111111 ROJAS SOTO\tActivo', confirmar: true }, ANA));
  const f = ver().filas[0]; assert.equal(f.estado, 'SIN_REVISAR'); assert.equal(f.chk.centro, undefined); assert.match(f.gde.sug.regla, /Falta mirar/);
  mal(M.guardarFila(db, { fila_id: f.fila_id, version: f.version, estado: 'CORRECTO' }, ANA), /comparar/);
});

test('a mano no se puede marcar «No viene en el listado»', () => {
  const { db, ver } = db_([linea(11111111)]), f = ver().filas[0]; mal(M.guardarFila(db, { fila_id: f.fila_id, version: f.version, chk: { sueldo: 'SIN_VER' } }, ANA), /ficha/);
});

test('fuera de la planilla: acepta el RUT mal escrito y la segunda ficha, pero pide confirmarlo', () => {
  const { db, id, ver } = db_([linea(11111111)]), d = { empresa_id: id, nombre: 'Eva', rut: '14444444-1', est_gde: 'Activo' };
  mal(M.guardarFuera(db, d, ANA), /no es válido/); bien(M.guardarFuera(db, Object.assign({ aunque: true }, d), ANA));
  mal(M.guardarFuera(db, Object.assign({}, d, { rut: R(15555555) , nombre: '' }), ANA)); bien(M.guardarFuera(db, Object.assign({}, d, { rut: R(15555555) }), ANA));
  mal(M.guardarFuera(db, Object.assign({}, d, { rut: R(15555555) }), ANA), /ya está/); bien(M.guardarFuera(db, Object.assign({}, d, { rut: R(15555555), aunque: true }), ANA)); assert.equal(ver().fuera.length, 3);
  mal(M.guardarFuera(db, Object.assign({}, d, { rut: 'abc', aunque: true }), ANA));
});
