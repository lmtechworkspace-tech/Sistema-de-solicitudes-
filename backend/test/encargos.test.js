'use strict';

// Encargos: repartir listas, marcarlas fila por fila, dudas, control y reporte (26-12-2026). Todo ficticio.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/migracionTrabajadores');
const E = require('../logica/encargos');
const { ACCIONES } = require('../server/router');

const T = Object.keys(COLUMNAS).filter((h) => /^(DP_|PLAT_|BIBLIOTECA_)/.test(h)).concat(['CAT_CLIENTES', 'CUENTAS_PORTAL', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CONFIG_FERIADOS', 'LOG_SISTEMA']);
const c_ = (email, mas) => Object.assign({ email, emails: [email], rol: 'DEV' }, mas || {});
const ADM = c_('admin@ej.cl', { rol: 'ADM', super_admin: true }), SUP = c_('sup@ej.cl'), ANA = c_('ana@ej.cl'), BRU = c_('bruno@ej.cl'), OTRO = c_('otro@ej.cl');
const bien = (r) => { assert.ok(r && !r._validationError && !r._forbidden, JSON.stringify(r)); return r; };
const mal = (r, re) => { assert.equal(r._validationError, true, JSON.stringify(r)); if (re) assert.match(r.message, re); };
const veta = (r) => assert.equal(r._forbidden, true, JSON.stringify(r).slice(0, 200));
let t0; const hora = (iso) => { t0 = Date.parse(iso); [E, M].forEach((x) => x._fijarReloj(() => t0)); }, pasa = (seg) => { t0 += seg * 1000; };
test.beforeEach(() => hora('2026-12-28T12:00:00Z')); test.after(() => [E, M].forEach((x) => x._fijarReloj(null)));

const CAB = 'RUT\tDV\t1er Apellido\t2do Apellido\tNombres\tFecha Contrato\tSueldo Base\tC. Costos.\tCargo\tFecha Fin Plazo\tFecha Finiquito\tcausal';
const li = (n, x) => { x = Object.assign({ con: '01-12-2026', cc: 'OBRA UNO', car: 'Jornal', fq: '', cau: '' }, x); return [n, M.dvDe_(n), 'Rojas', 'Soto', 'Persona' + n, x.con, '553553', x.cc, x.car, '', x.fq, x.cau].join('\t'); };
const hoja = (...l) => ['Constructora X', CAB].concat(l).join('\n'), varias = (d, n) => hoja(...Array.from({ length: n }, (_, i) => li(d + i)));
function mundo(items) {
  const db = abrirDb_(); T.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  [SUP, ANA, BRU].forEach((x, i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c' + i, emails: JSON.stringify([x.email]), rol: 'DEV' }));
  bien(M.guardarAcceso(db, { usuario_email: SUP.email, nombre: 'Marta', rol: 'SUPERVISOR' }, ADM));
  [[ANA, 'Ana'], [BRU, 'Bruno']].forEach(([x, n]) => bien(M.guardarAcceso(db, { usuario_email: x.email, nombre: n, rol: 'REVISOR' }, SUP)));
  const crea = (its, mas) => E.crearEncargos(db, Object.assign({ items: its, plazo: '2026-12-30', confirmar: true }, mas), SUP);
  if (items) bien(crea(items));
  const o = { db, crea, id: (n) => E.getEncargos(db, {}, SUP).encargos.find((e) => e.nombre === n).encargo_id, ver: (n, q) => bien(E.getEncargo(db, { encargo_id: o.id(n) }, q || SUP)),
    marca: (n, i, marca, mas, q) => { const x = o.ver(n); return E.marcarEncargo(db, Object.assign({ encargo_id: x.encargo.encargo_id, filas: [].concat(i).map((j) => x.filas[j].fila_id), marca }, mas), q || ANA); } };
  return o;
}
const A = (texto, mas) => Object.assign({ nombre: 'Alerce', texto, responsable_email: ANA.email }, mas);

test('las acciones están en el router y nadie entra sin estar en el equipo', () => {
  const x = mundo([A(varias(11111111, 2))]);
  const as = Object.keys(ACCIONES).filter((k) => /Encargos?$/.test(k)); assert.equal(as.length, 22);
  as.forEach((k) => veta(ACCIONES[k](x.db, { encargo_id: x.id('Alerce') }, OTRO)));
});

test('cada practicante ve solo lo suyo; la supervisión ve todo', () => {
  const x = mundo([A(varias(11111111, 2)), A(varias(12222222, 2), { nombre: 'Boldo', responsable_email: BRU.email })]);
  assert.deepEqual(E.getEncargos(x.db, {}, ANA).encargos.map((e) => e.nombre), ['Alerce']); assert.equal(E.getEncargos(x.db, {}, SUP).encargos.length, 2);
  const b = x.id('Boldo'), f = x.ver('Boldo').filas[0].fila_id;
  ['getEncargo', 'marcarEncargo', 'anotarEncargo', 'exportarEncargo', 'entregarEncargo', 'deshacerEncargo', 'agregarFilaEncargo', 'compararEncargo'].forEach((k) => veta(E[k](x.db, { encargo_id: b, filas: [f], fila_id: f, marca: 'R' }, ANA)));
  ['crearEncargos', 'editarEncargo', 'getReporteEncargos', 'responderDudaEncargo', 'consultarDudasEncargo', 'decidirEncargo', 'controlarFilaEncargo', 'quitarReglaEncargo', 'ajustarEncargos', 'traerAnteriorEncargos'].forEach((k) => veta(E[k](x.db, { encargo_id: x.id('Alerce') }, ANA)));
  veta(x.marca('Alerce', 0, 'R', {}, SUP)); assert.deepEqual(E.getEncargos(x.db, {}, ANA).equipo, []);
});

test('entregar: revisa antes de guardar, todo o nada, sin repetidos', () => {
  const x = mundo(), v = bien(x.crea([A(varias(11111111, 3)), A('hola', { nombre: 'Boldo' })], { confirmar: false }));
  assert.deepEqual(v.items.map((i) => [i.filas, !!i.problema]), [[3, false], [0, true]]);
  mal(x.crea([A(varias(11111111, 3)), A('hola', { nombre: 'Boldo' })]), /Boldo/); assert.equal(E.getEncargos(x.db, {}, SUP).encargos.length, 0);
  mal(x.crea([A(varias(11111111, 2), { responsable_email: '' })]), /quién/); mal(x.crea([A(varias(11111111, 2))], { plazo: '2026-12-01' }), /plazo/); mal(x.crea([A(varias(11111111, 2)), A(varias(12222222, 2))]), /Ya hay/);
  bien(x.crea([A(varias(11111111, 2))])); mal(x.crea([A(varias(12222222, 2))]), /Ya hay/);
});

test('títulos corridos: los detecta y los acomoda si se le pide', () => {
  const l = 'Estado\tCentro de Costo\tNombre\tRut\tFecha de termino\tCausal de termino', f = (n) => '\tActivo\tOBRA\tPersona ' + n + '\t' + n + '-' + M.dvDe_(n) + '\t\t';
  const x = mundo(), t = [l, f(11111111), f(12222222), f(13333333)].join('\n');
  const v = bien(x.crea([A(t)], { confirmar: false })).items[0]; assert.equal(v.corrido, true); assert.match(v.problema, /corridos/); mal(x.crea([A(t)]), /corridos/);
  assert.equal(bien(x.crea([A(t, { acomodar: true })], { confirmar: false })).items[0].problema, ''); bien(x.crea([A(t, { acomodar: true })]));
  assert.deepEqual(x.ver('Alerce').filas.map((q) => [q.nombre, q.datos.rut, q.datos.cc]), [['Persona 11111111', '11111111', 'OBRA'], ['Persona 12222222', '12222222', 'OBRA'], ['Persona 13333333', '13333333', 'OBRA']]);
  assert.equal(bien(x.crea([A(varias(11111111, 3), { nombre: 'Normal' })], { confirmar: false })).items[0].corrido, false);
});

test('la planilla ya trabajada conserva sus marcas y justificaciones', () => {
  const x = mundo(), t = [CAB + '\tModificacion\tJustificacion', li(11111111) + '\tRevisado\t', li(12222222) + '\tFiniquitado\tSe finiquita', li(13333333) + '\tConsulta\tNo me deja finiquitar', li(14444444) + '\t\t'].join('\n');
  bien(x.crea([A(t)])); const v = x.ver('Alerce');
  assert.deepEqual(v.filas.map((f) => [f.marca, f.obs]), [['R', ''], ['F', 'Se finiquita'], ['D', ''], ['', '']]); assert.equal(v.filas[2].duda.texto, 'No me deja finiquitar'); assert.equal(v.encargo.seg, 0); assert.equal(E.getEncargos(x.db, {}, SUP).dudas.length, 1);
  assert.equal(v.filas[0].datos.mar, undefined);
});

test('marcar: finiquito toma lo del Excel o lo pide, varias juntas y deshacer', () => {
  const x = mundo([A(hoja(li(11111111), li(12222222, { fq: '20-12-2026', cau: '159-4' }), li(13333333), li(14444444)))]);
  mal(x.marca('Alerce', 0, 'F'), /fecha/); mal(x.marca('Alerce', 0, 'Z')); mal(x.marca('Alerce', 0, 'D'), /duda/); mal(x.marca('Alerce', [0, 1], 'F'), /uno/);
  assert.equal(bien(x.marca('Alerce', 1, 'F')).filas[1].obs, 'Finiquito 20-12-2026, causal 159-4');
  assert.equal(bien(x.marca('Alerce', 0, 'F', { finiquito: { fecha: '2026-12-15', causal: '159-5' } })).filas[0].obs, 'Finiquito 15-12-2026, causal 159-5');
  const r = bien(x.marca('Alerce', [2, 3], 'R')); assert.equal(r.encargo.pendientes, 0); assert.equal(r.encargo.estado, 'COMPLETO');
  const d = bien(E.deshacerEncargo(x.db, { encargo_id: r.encargo.encargo_id, eventos: r.eventos }, ANA)); assert.equal(d.encargo.pendientes, 2);
  mal(E.deshacerEncargo(x.db, { encargo_id: r.encargo.encargo_id, eventos: r.eventos }, ANA), /deshacer/);
});

test('la duda va, vuelve a la misma fila y la respuesta puede quedar para siempre', () => {
  const x = mundo([A(varias(11111111, 2))]); bien(x.marca('Alerce', 0, 'R'));
  const r = bien(x.marca('Alerce', 1, 'D', { duda: { motivo: 'CONTRATO', texto: '¿Con qué fecha?' } })); assert.equal(r.encargo.estado, 'ESPERANDO'); mal(E.entregarEncargo(x.db, { encargo_id: r.encargo.encargo_id }, ANA), /dudas/);
  let d = E.getEncargos(x.db, {}, SUP).dudas[0]; assert.deepEqual([d.encargo, d.de, d.motivo, d.estado], ['Alerce', ANA.email, 'CONTRATO', 'ABIERTA']);
  bien(E.consultarDudasEncargo(x.db, { dudas: [d.duda_id] }, SUP)); assert.equal(E.getEncargos(x.db, {}, SUP).dudas[0].estado, 'CONSULTADA');
  mal(E.responderDudaEncargo(x.db, { duda_id: d.duda_id }, SUP)); bien(E.responderDudaEncargo(x.db, { duda_id: d.duda_id, respuesta: 'Con el último día', siempre: true }, SUP));
  const v = x.ver('Alerce', ANA); assert.deepEqual([v.encargo.estado, v.encargo.respondidas, v.filas[1].respondida, v.filas[1].duda.respuesta], ['EN_CURSO', 1, true, 'Con el último día']);
  assert.equal(E.getEncargos(x.db, {}, ANA).reglas[0].texto, 'Con el último día'); assert.equal(E.getEncargos(x.db, {}, SUP).dudas.length, 0);
  const y = bien(x.marca('Alerce', 1, 'C')); assert.equal(y.encargo.estado, 'COMPLETO'); assert.equal(bien(E.deshacerEncargo(x.db, { encargo_id: y.encargo.encargo_id, eventos: y.eventos }, ANA)).filas[1].respondida, true);
});

test('control: muestra, devolver, corregir y cerrar; quien revisa no ve la muestra', () => {
  const x = mundo([A(varias(11111111, 10))]), id = x.id('Alerce'); mal(E.entregarEncargo(x.db, { encargo_id: id }, ANA), /10 por marcar/);
  bien(x.marca('Alerce', [0, 1, 2, 3, 4, 5, 6, 7], 'R')); bien(x.marca('Alerce', 8, 'F', { finiquito: { fecha: '2026-12-15', causal: '159-5' } })); bien(x.marca('Alerce', 9, 'I')); bien(E.entregarEncargo(x.db, { encargo_id: id }, ANA)); mal(x.marca('Alerce', 0, 'C'), /entregaste/);
  const v = x.ver('Alerce'), m = v.encargo.muestra; assert.equal(m.length, 3); assert.ok(m.includes(v.filas[8].fila_id) && m.includes(v.filas[9].fila_id), 'siempre mira un finiquito y un ingreso'); assert.deepEqual(x.ver('Alerce', ANA).encargo.muestra, []);
  const ctl = (f, b, t) => E.controlarFilaEncargo(x.db, { encargo_id: id, fila_id: f, bien: b, texto: t }, SUP), dec = (accion) => E.decidirEncargo(x.db, { encargo_id: id, accion }, SUP);
  mal(dec('CERRAR'), /3 personas/); mal(ctl(m[0], false), /corregir/); bien(ctl(m[0], false, 'Causal equivocada')); bien(ctl(m[1], true)); bien(ctl(m[2], true)); mal(dec('CERRAR'), /errores/); bien(dec('DEVOLVER'));
  const w = x.ver('Alerce', ANA); assert.equal(w.encargo.estado, 'DEVUELTO'); const i = w.filas.findIndex((f) => f.corregir); assert.equal(w.filas[i].corregir, 'Causal equivocada');
  bien(x.marca('Alerce', i, 'C')); bien(E.entregarEncargo(x.db, { encargo_id: id }, ANA)); mal(dec('CERRAR'), /1 persona/); bien(ctl(m[0], true)); bien(dec('CERRAR'));
  assert.equal(x.ver('Alerce').encargo.estado, 'CERRADO'); const p = E.getReporteEncargos(x.db, {}, SUP).personas.find((q) => q.email === ANA.email); assert.deepEqual([p.comprobadas, p.bien, p.terminados, p.filas], [3, 2, 1, 10], 'el error sigue contando aunque se corrija');
  bien(dec('REABRIR')); assert.equal(x.ver('Alerce').encargo.estado, 'COMPLETO');
});

test('tiempo: cuenta entre marcas, con tope, y no se reinicia al volver a entrar', () => {
  const x = mundo([A(varias(11111111, 6))]), id = x.id('Alerce'), abre = () => bien(E.getEncargo(x.db, { encargo_id: id, abre: true }, ANA)); abre();
  pasa(60); abre(); pasa(60); bien(x.marca('Alerce', 0, 'R')); assert.equal(x.ver('Alerce').encargo.seg, 120); pasa(5 * 3600); bien(x.marca('Alerce', 1, 'R')); assert.equal(x.ver('Alerce').encargo.seg, 1320, 'una pausa larga suma 20 minutos como máximo');
  pasa(30); bien(x.marca('Alerce', 2, 'R')); pasa(300); bien(x.marca('Alerce', 3, 'I')); pasa(100); bien(x.marca('Alerce', [4, 5], 'R')); assert.equal(E.getEncargos(x.db, {}, ANA).mio.seg, 1750);
  const r = E.getReporteEncargos(x.db, {}, SUP), p = r.personas[0]; assert.deepEqual(p.por_marca.find((m) => m.marca === 'R'), { marca: 'R', n: 3, seg: 450 }, 'las marcadas juntas no entran al promedio'); assert.equal(p.por_marca.find((m) => m.marca === 'I').seg, 300); assert.deepEqual(r.personas.map((q) => q.nombre), ['Ana', 'Bruno']);
  assert.equal(E.getReporteEncargos(x.db, { desde: '2027-01-01' }, SUP).personas[0].filas, 0);
});

test('listado de GDE: muestra diferencias, consulta por quien no está en el Excel y no marca a nadie más', () => {
  const x = mundo([A(hoja(li(11111111), li(12222222), li(13333333, { cc: 'OBRA DOS' }), li(15555555, { cc: 'OBRA DOS' })))]), id = x.id('Alerce'), g = (n, cc) => [n + '-' + M.dvDe_(n), 'Persona' + n + ' Rojas Soto', 'Activo', cc, '01-12-2026', ''].join('\t');
  const l = ['RUT\tNombre\tEstado\tCentro de Costo\tFecha Contrato\tFecha Término', g(11111111, 'OBRA UNO'), g(13333333, 'OB. DOS'), g(15555555, 'OB. DOS'), g(14444444, 'OBRA UNO')].join('\n');
  mal(E.compararEncargo(x.db, { encargo_id: id, texto: 'hola' }, ANA), /listado/); mal(E.compararEncargo(x.db, { encargo_id: id, texto: l.split('\n')[0] + '\n' + g(16666666, 'X') }, ANA), /Nadie/);
  const r = bien(E.compararEncargo(x.db, { encargo_id: id, texto: l }, ANA)); assert.deepEqual(r.filas.map((f) => (f.gde ? f.gde.r : 'FUERA')), ['COINCIDE', 'NO_ESTA', 'DIFIERE', 'DIFIERE', 'FUERA']); assert.deepEqual(r.filas.map((f) => f.marca), ['', '', '', '', 'D']); assert.equal(r.filas[0].gde.basta, true);
  assert.deepEqual(r.centros, [{ excel: 'OBRA DOS', gde: 'OB. DOS', n: 2 }]); const o = bien(E.mismaObraEncargo(x.db, { encargo_id: id, excel: 'OBRA DOS', gde: 'OB. DOS' }, ANA)); assert.equal(o.filas.filter((f) => f.gde && f.gde.basta).length, 3);
  assert.equal(bien(E.compararEncargo(x.db, { encargo_id: id, texto: l }, ANA)).filas.length, 5, 'repetir no duplica');
});

test('otra lista, agregar filas, editar y quitar', () => {
  const x = mundo(); bien(x.crea([{ nombre: 'Contratos', texto: 'Uno\tcaja 1\n\nDos', responsable_email: BRU.email }], { tipo: 'L' })); const id = x.id('Contratos'), v = x.ver('Contratos');
  assert.deepEqual(v.filas.map((f) => [f.nombre, f.datos.det]), [['Uno', 'caja 1'], ['Dos', '']]); mal(x.marca('Contratos', 0, 'I', {}, BRU)); bien(x.marca('Contratos', 0, 'F', {}, BRU)); mal(E.editarEncargo(x.db, { encargo_id: id, quitar: true }, SUP), /marcadas/);
  mal(E.agregarFilaEncargo(x.db, { encargo_id: id, nombre: 'Tres', rut: '1-1' }, BRU), /RUT/); assert.equal(bien(E.agregarFilaEncargo(x.db, { encargo_id: id, nombre: 'Tres' }, BRU)).filas.length, 3);
  mal(E.editarEncargo(x.db, { encargo_id: id, responsable_email: 'x@x.cl' }, SUP)); bien(E.editarEncargo(x.db, { encargo_id: id, responsable_email: ANA.email, plazo: '2027-01-04' }, SUP)); veta(E.getEncargo(x.db, { encargo_id: id }, BRU));
  mal(M.guardarAcceso(x.db, { usuario_email: ANA.email, activo: false }, SUP), /1 encargo abierto/); bien(M.guardarAcceso(x.db, { usuario_email: BRU.email, activo: false }, SUP));
});

test('descarga: la planilla con marca y observación', () => {
  const x = mundo([A(varias(11111111, 2))]); bien(x.marca('Alerce', 0, 'C', { obs: 'Se cambió el centro' })); const r = bien(E.exportarEncargo(x.db, { encargo_id: x.id('Alerce') }, ANA));
  assert.ok(r.filas.every((f) => f.length === r.cabecera.length)); const c = (n) => r.filas[0][r.cabecera.indexOf(n)]; assert.deepEqual([c('Marca'), c('Observación'), c('Revisó'), c('Fecha Contrato')], ['Corregido', 'Se cambió el centro', 'Ana', '01-12-2026']); assert.equal(r.filas[1][r.cabecera.indexOf('Marca')], 'Pendiente');
});

test('trae lo del control anterior una sola vez y sin tocarlo', () => {
  const x = mundo(); bien(M.repartir(x.db, { lista: 'Vieja', personas: [ANA.email], por_dia: 2, desde: '2026-12-28', confirmar: true }, SUP)); const id = M.getPanel(x.db, {}, SUP).empresas[0].empresa_id;
  bien(M.cargarPlanilla(x.db, { empresa_id: id, texto: varias(11111111, 2), esperadas: 2, confirmar: true }, ANA)); const f = M.getEmpresa(x.db, { empresa_id: id }, SUP).filas[0]; bien(M.guardarConsulta(x.db, { empresa_id: id, asunto: 'Cargo', texto: '¿Cuál?', filas: [f.fila_id] }, ANA));
  const antes = JSON.stringify(leerFilas_(x.db, 'MT_FILAS', M.TABLAS.MT_FILAS)); assert.equal(E.getEncargos(x.db, {}, SUP).anterior, 1); bien(E.traerAnteriorEncargos(x.db, {}, SUP)); mal(E.traerAnteriorEncargos(x.db, {}, SUP), /nada/);
  const v = x.ver('Vieja'); assert.deepEqual(v.filas.map((q) => q.marca), ['D', '']); assert.equal(v.filas[0].duda.texto, '¿Cuál?'); assert.equal(v.encargo.responsable_email, ANA.email); assert.equal(JSON.stringify(leerFilas_(x.db, 'MT_FILAS', M.TABLAS.MT_FILAS)), antes);
});

test('el resto del departamento ve el avance, sin personas', () => {
  const x = mundo([A(varias(11111111, 2))]); bien(x.marca('Alerce', 0, 'R')); const r = E.resumenPublico_(x.db); assert.deepEqual([r.total, r.cerradas, r.empresas[0].pct], [1, 0, 50]); assert.ok(!/Persona|11111111/.test(JSON.stringify(r)));
});

test('números como los guarda Google Sheets y tablas pegadas bajo la planilla', () => {
  const x = mundo(), n = (r) => (r / 1e7) + 'E7', f = (r) => [n(r), M.dvDe_(r) + (M.dvDe_(r) === 'K' ? '' : '.0'), 'Rojas', 'Soto', 'Persona', '46357.0', '553553.0', 'OBRA', 'Jornal', '', '', ''].join('\t');
  const t = [CAB, f(11111111), f(12222222), '', '1.1111111E7\t1.0', n(11111111) + '\t1.0\tPersona Uno\tActivo\tOBRA', '\t', 'N°\t5.0\tPersona Dos\tActivo\tOBRA'].join('\n');
  const v = bien(x.crea([A(t)], { confirmar: false })).items[0]; assert.ok(!v.avisos.some((a) => /no válido/.test(a.texto)), JSON.stringify(v.avisos)); assert.ok(v.avisos.some((a) => /1 fila no trae un RUT/.test(a.texto)));
  bien(x.crea([A(t)])); const d = x.ver('Alerce').filas[0].datos; assert.deepEqual([d.rut, d.dv, d.con, d.su], ['11111111', '1', '2026-12-01', '553553']);
});

test('todas las columnas del Excel se guardan con su título, se ven y se descargan', () => {
  const x = mundo(), t = [CAB + '\tEstado\tDirección Personal\tComuna Trabajo\tMóvil\tEmail\tFecha Nacimiento\tafp\tsalud\tFecha Examen\t', li(11111111) + '\tActivo\tCalle 1\tTalca\t9.11111111E8\teva@ej.cl\t33239.0\tModelo\tFonasa\t46357.0\tsuelto', li(12222222) + '\tSin ingreso\t\tCuricó\t\t\t\t\t\t\t'].join('\n');
  const v = bien(x.crea([A(t)], { confirmar: false })).items[0]; assert.equal(v.columnas.length, 21); assert.equal(v.columnas[0], 'RUT'); assert.ok(v.avisos.some((a) => /columna sin título/.test(a.texto)));
  bien(x.crea([A(t)])); const e = x.ver('Alerce', ANA); assert.deepEqual(e.encargo.columnas.map((c) => c.t), t.split('\n')[0].split('\t').filter(Boolean)); assert.deepEqual(e.encargo.columnas.slice(-4), [{ k: 'nac', t: 'Fecha Nacimiento' }, { k: 'afp', t: 'afp' }, { k: 'sal', t: 'salud' }, { k: '', t: 'Fecha Examen' }]);
  assert.deepEqual(Object.fromEntries(e.filas[0].datos.mas), { Estado: 'Activo', 'Dirección Personal': 'Calle 1', 'Comuna Trabajo': 'Talca', 'Móvil': '911111111', Email: 'eva@ej.cl', 'Fecha Examen': '01-12-2026' }); assert.equal(e.filas[0].datos.nac, '1991-01-01');
  const d = bien(E.exportarEncargo(x.db, { encargo_id: e.encargo.encargo_id }, ANA)); assert.equal(d.filas[1][d.cabecera.indexOf('Comuna Trabajo')], 'Curicó'); assert.ok(d.filas.every((f) => f.length === d.cabecera.length));
});

test('documento: dudas y quienes están en GDE sin venir en el Excel, por empresa', () => {
  const x = mundo([A(varias(11111111, 2)), A(varias(12222222, 1), { nombre: 'Boldo', responsable_email: BRU.email })]), id = x.id('Alerce'), doc = (d, q) => E.documentoEncargo(x.db, d, q || SUP);
  veta(doc({ encargos: [id] }, ANA)); mal(doc({ encargos: [id] }), /no tienen/); mal(doc({}), /Elige/);
  bien(x.marca('Alerce', 0, 'D', { duda: { motivo: 'CENTRO', texto: '¿Qué centro es?' } })); bien(E.agregarFilaEncargo(x.db, { encargo_id: id, nombre: 'Rita Sobra', rut: '14444444-' + M.dvDe_(14444444) }, ANA));
  const r = bien(doc({ encargos: [id, x.id('Boldo')], formato: 'TEXTO' })); assert.match(r.texto, /ALERCE\n\n1\. ¿Qué centro es\?\n   - Persona11111111 Rojas Soto, RUT 11\.111\.111-1, OBRA UNO\n\n2\. Figuran en GDE.*\n   - Rita Sobra, RUT 14\.444\.444/); assert.ok(!/BOLDO/.test(r.texto)); assert.equal(E.getEncargos(x.db, {}, SUP).dudas[0].estado, 'ABIERTA');
  const w = bien(doc({ encargos: [id], consultar: true })), z = Buffer.from(w.contenido_base64, 'base64').toString('utf8'); assert.equal(w.nombre_archivo, 'Consultas Alerce 28-12-2026.docx'); assert.equal(Buffer.from(w.contenido_base64, 'base64').subarray(0, 2).toString(), 'PK'); assert.equal(z.length > 1000, true);
  const g = E.getEncargos(x.db, {}, SUP); assert.equal(g.dudas[0].estado, 'CONSULTADA'); assert.ok(g.encargos.find((e) => e.nombre === 'Alerce').enviado_en);
});

test('el Excel de quien revisa: marcas en «Estado» y varias empresas en una hoja', () => {
  const cab = CAB + '\tEstado\tAFP', t = ['Tabla resumen', 'Construcciones Uno SPA    77111222-3', '', cab, li(11111111) + '\tRevisado\tUno', li(12222222) + '\tConsultar+C.costos\tModelo', li(13333333) + '\tIngresado y finiquitado\t', '\t\t\t', 'En el sistema\tNo están', 'Servicios Dos Ltda', cab, li(15555555) + '\tIngresar+consultar cargo\tUno', li(16666666) + '\t\tUno'].join('\n');
  const x = mundo(), v = bien(x.crea([A(t, { nombre: '2112' })], { confirmar: false })).items[0];
  assert.deepEqual(v.partes.map((p) => p.nombre), ['Construcciones Uno SPA', 'Servicios Dos Ltda']);
  bien(x.crea(v.partes.map((p) => A(p.texto, { nombre: p.nombre, partida: true }))));
  const a = x.ver('Construcciones Uno SPA').filas, b = x.ver('Servicios Dos Ltda').filas;
  assert.deepEqual(a.map((f) => f.marca), ['R', 'D', 'F']); assert.equal(a[1].duda.motivo, 'CENTRO'); assert.ok(!(a[0].datos.mas || []).some((m) => m[1] === 'Revisado'));
  assert.deepEqual(b.map((f) => f.marca), ['D', '']); assert.equal(b[0].duda.motivo, 'DATOS');
  // Un «Estado» que dice si la persona está activa sigue siendo un dato, no una marca.
  const w = mundo([A([cab, li(11111111) + '\tActivo\tUno', li(12222222) + '\tSin ingreso\tUno'].join('\n'))]); assert.deepEqual(w.ver('Alerce').filas.map((f) => f.marca), ['', '']);
  assert.equal(bien(w.crea([A(varias(17777777, 2), { nombre: 'Normal' })], { confirmar: false })).items[0].partes.length, 1);
});

test('subir de nuevo el Excel actualiza la empresa sin pisar lo marcado en SIGSO', () => {
  const x = mundo([A(varias(11111111, 4))]), F = () => leerFilas_(x.db, 'EN_FILAS').sort((p, q) => p.orden - q.orden), up = (id, c) => actualizarFilaPorId_(x.db, 'EN_FILAS', 'fila_id', id, c);
  bien(x.marca('Alerce', 0, 'C', { obs: 'Cambié el cargo' })); bien(x.marca('Alerce', 1, 'D', { duda: { motivo: 'OTRO', texto: 'Mía' } }));
  // Así quedaron las que trajo el control anterior: marcadas por él, no por una persona.
  const f2 = F()[2]; up(f2.fila_id, { marca: 'D', marcada_por: 'Control 21-12' }); agregarFila_(x.db, 'EN_DUDAS', { duda_id: 'ed-c', encargo_id: f2.encargo_id, fila_id: f2.fila_id, usuario_email: ANA.email, motivo: 'OTRO', texto: 'Revisar plazo', estado: 'CONSULTADA', respuesta: '', activo: 'TRUE' });
  const cab = CAB + '\tEstado\tComuna', t = [cab].concat([[11111111, 'Revisado'], [11111112, 'Revisado'], [11111113, 'Revisado'], [11111115, 'Ingresado']].map(([n, m]) => li(n) + '\t' + m + '\tMaipú')).join('\n'), it = A(t, { nombre: 'Otro nombre', responsable_email: BRU.email });
  const p = bien(x.crea([it], { confirmar: false })).items[0]; assert.deepEqual(p.actualiza, { nombre: 'Alerce', responsable_email: ANA.email, calzan: 3, nuevas: 1, sobran: 1, notas: 1 });
  const r = bien(x.crea([it])); assert.deepEqual([r.creados, r.actualizados], [0, 1]);
  const v = x.ver('Alerce'); assert.equal(E.getEncargos(x.db, {}, SUP).encargos.length, 1); assert.equal(v.encargo.responsable_email, BRU.email);
  assert.deepEqual(v.filas.map((f) => [f.marca, f.obs, f.nota]), [['C', 'Cambié el cargo', ''], ['D', '', ''], ['R', '', 'Revisar plazo'], ['', '', ''], ['I', '', '']]);
  assert.equal(v.filas[1].duda.texto, 'Mía'); assert.deepEqual(v.filas[0].datos.mas, [['Comuna', 'Maipú']]); assert.equal(E.getEncargos(x.db, {}, SUP).dudas.length, 1);
  assert.equal(bien(x.crea([it, Object.assign({}, it, { nombre: 'Copia' })], { confirmar: false })).items[1].unida, 'Otro nombre');
});

test('una respuesta sirve para todas las personas con la misma duda, y el documento la pregunta una vez', () => {
  const x = mundo([A(varias(11111111, 3))]); [0, 1, 2].forEach((i) => bien(x.marca('Alerce', i, 'D', { duda: { motivo: 'CENTRO', texto: 'Consultar+C.costos' } })));
  const ds = E.getEncargos(x.db, {}, SUP).dudas.map((d) => d.duda_id), t = bien(E.documentoEncargo(x.db, { encargos: [x.id('Alerce')], formato: 'TEXTO' }, SUP)).texto;
  assert.equal(t.split('¿Cuál es el centro de costo correcto?').length, 2); assert.equal(t.split('   - ').length, 4); assert.ok(!/C\.costos/.test(t));
  mal(E.responderDudaEncargo(x.db, { duda_id: ds.concat('otra'), respuesta: 'Bodega' }, SUP)); bien(E.responderDudaEncargo(x.db, { duda_id: ds, respuesta: 'Bodega' }, SUP));
  assert.ok(x.ver('Alerce', ANA).filas.every((f) => f.respondida && f.duda.respuesta === 'Bodega')); assert.equal(E.getEncargos(x.db, {}, SUP).dudas.length, 0);
});

test('subir un Excel más nuevo pone al día lo anotado en el anterior', () => {
  const cab = CAB + '\tEstado', ex = (l) => A([cab].concat(l.map(([n, m]) => li(n) + '\t' + m)).join('\n')), x = mundo([ex([[11111111, 'Revisado'], [12222222, 'Consultar cargo'], [13333333, ''], [15555555, 'Revisado']])]);
  bien(x.marca('Alerce', 3, 'C', { obs: 'Lo cambié' })); const f = x.ver('Alerce').filas; bien(E.anotarEncargo(x.db, { encargo_id: x.id('Alerce'), fila_id: f[0].fila_id, obs: 'Mi nota' }, ANA));
  bien(E.agregarFilaEncargo(x.db, { encargo_id: x.id('Alerce'), nombre: 'Rita Sobra', rut: '14444444-' + M.dvDe_(14444444) }, ANA));
  bien(x.crea([ex([[11111111, 'Revisado'], [12222222, 'Ingresado'], [13333333, 'Consultar+C.costos'], [15555555, 'Revisado'], [14444444, '']])]));
  const v = x.ver('Alerce').filas; assert.equal(v.length, 5);
  assert.deepEqual(v.map((q) => [q.marca, q.obs, q.nota, q.fuera]), [['R', 'Mi nota', '', false], ['I', '', '', false], ['D', '', '', false], ['C', 'Lo cambié', '', false], ['', '', '', false]]);
  assert.deepEqual(E.getEncargos(x.db, {}, SUP).dudas.map((d) => d.pregunta), ['¿Cuál es el centro de costo correcto?']);
});

test('quien está en GDE y no en el Excel se consulta, y cada persona puede tener su respuesta', () => {
  const x = mundo([A(varias(11111111, 1))]), id = x.id('Alerce'); [14444444, 16666666].forEach((n) => bien(E.agregarFilaEncargo(x.db, { encargo_id: id, nombre: 'Persona ' + n, rut: n + '-' + M.dvDe_(n) }, ANA)));
  const ds = E.getEncargos(x.db, {}, SUP).dudas; assert.equal(ds.length, 2); assert.match(ds[0].pregunta, /Sigue trabajando/);
  mal(E.responderDudaEncargo(x.db, { respuestas: [{ duda_id: ds[0].duda_id, respuesta: 'Sí' }, { duda_id: ds[1].duda_id, respuesta: ' ' }] }, SUP), /Escribe/); mal(E.responderDudaEncargo(x.db, { respuestas: [] }, SUP));
  assert.equal(bien(E.responderDudaEncargo(x.db, { respuestas: [{ duda_id: ds[0].duda_id, respuesta: 'Sigue' }] }, SUP)).n, 1);
  const t = bien(E.documentoEncargo(x.db, { encargos: [id], formato: 'TEXTO', consultar: true }, SUP)).texto; assert.ok(!t.includes('14.444.444')); assert.ok(t.includes('16.666.666'));
  bien(E.responderDudaEncargo(x.db, { respuestas: [{ duda_id: ds[1].duda_id, respuesta: 'Renunció el 10-12, 159-2' }] }, SUP));
  assert.deepEqual(x.ver('Alerce', ANA).filas.slice(1).map((f) => [f.respondida, f.duda.respuesta]), [[true, 'Sigue'], [true, 'Renunció el 10-12, 159-2']]);
});

test('el Word del documento se vuelve a leer con su empresa, pregunta y respuesta', async () => {
  const x = mundo([A(varias(11111111, 2))]); bien(x.marca('Alerce', 0, 'D', { duda: { motivo: 'CENTRO', texto: '¿Qué centro es?' } }));
  const w = Buffer.from(bien(E.documentoEncargo(x.db, { encargos: [x.id('Alerce')] }, SUP)).contenido_base64, 'base64'), l = await require('../../frontend/js/lector-xlsx').word(w.buffer.slice(w.byteOffset, w.byteOffset + w.length));
  assert.ok(l.some((b) => b.p === 'Alerce') && l.some((b) => b.p === '1. ¿Qué centro es?')); assert.deepEqual(l.filter((b) => b.fila).map((b) => b.fila), [['Trabajador', 'RUT', 'Centro de costo', 'Respuesta'], ['Persona11111111 Rojas Soto', '11.111.111-1', 'OBRA UNO', '']]);
});

test('lo marcado hoy se cuenta por encargo, y cada quien recibe solo los suyos', () => {
  const x = mundo([A(varias(11111111, 3)), A(varias(12222222, 2), { nombre: 'Boldo', responsable_email: BRU.email })]), a = x.id('Alerce'), b = x.id('Boldo');
  bien(x.marca('Alerce', 0, 'R')); bien(x.marca('Alerce', 0, 'C')); bien(x.marca('Alerce', 1, 'R')); bien(x.marca('Boldo', 0, 'R', {}, BRU));
  assert.deepEqual(E.getEncargos(x.db, {}, SUP).hoy_en, { [a]: 2, [b]: 1 }); assert.deepEqual(E.getEncargos(x.db, {}, ANA).hoy_en, { [a]: 2 });
  hora('2026-12-29T15:00:00Z'); assert.deepEqual(E.getEncargos(x.db, {}, SUP).hoy_en, {});
});

test('el original y el anotado de la misma empresa se juntan: marcas de uno, columnas del otro', () => {
  const ori = [CAB + '\tTeléfono\tMóvil\tEmail'].concat([11111111, 12222222].map((n) => li(n) + '\t\t911111111\ta@ej.cl')).join('\n'), ano = [CAB + '\tEstado\tEmail'].concat([11111111, 12222222].map((n) => li(n) + '\tRevisado\t')).join('\n');
  const x = mundo(), l = [A(ori, { nombre: 'original' }), A(ano, { nombre: 'Alerce', responsable_email: BRU.email })], v = bien(x.crea(l, { confirmar: false })).items; assert.deepEqual(v.map((r) => r.unida), ['Alerce', '']);
  assert.deepEqual(bien(x.crea(l)).creados, 1); const e = x.ver('Alerce'); assert.deepEqual(e.filas.map((f) => [f.marca, Object.fromEntries(f.datos.mas).Email]), [['R', 'a@ej.cl'], ['R', 'a@ej.cl']]);
  assert.deepEqual(e.encargo.columnas.slice(-3).map((c) => c.t), ['Teléfono', 'Móvil', 'Email']);
});

test('el Excel de revisión deja cada respuesta y hallazgo en su trabajador, y no se repite ni se pisa', () => {
  const x = mundo([A(varias(11111111, 4), { nombre: 'CONSTRUCTORA ALERCE SPA' })]), R = (n) => n + '-' + M.dvDe_(n), h = (hoja, l) => ({ hoja, texto: ['Título', '', ...l.map((c) => c.join('\t'))].join('\n') }), N = 'CONSTRUCTORA ALERCE SPA', ver = () => x.ver(N).filas;
  bien(x.marca(N, 0, 'D', { duda: { motivo: 'OTRO', texto: 'Consultar' } })); bien(x.marca(N, 1, 'R')); bien(x.marca(N, 2, 'D', { duda: { motivo: 'OTRO', texto: '¿Y esta?' } }));
  const hojas = [h('Control', [['N°', 'Empresa', 'Trabajador', 'RUT', 'Situación', 'Qué hacer o preguntar', 'Estado', 'Avance'], ['1', 'Alerce', 'Uno', R(11111111), 'Falta el contrato.', '¿Qué cargo tiene?', 'Falta un dato', 'Pendiente'], ['2', 'Alerce', 'Dos', R(11111112), 'Sigue activa.', 'Finiquitar.', 'Se puede hacer ya', 'Pendiente'], ['3', 'Alerce y Boldo', '9 trabajadores', '', 'Sin AFP.', 'Pedirla.', 'Falta un dato', ''], ['4', 'Pehuén', 'Otra', R(19999999), 'x', 'y', 'Falta un dato', '']]),
    h('Reunión 24-12', [['Empresa', 'RUT', 'Trabajador', 'Respuesta', 'Qué falta'], [N, R(11111111), 'Uno', 'Va en Bodega', 'El cargo'], [N, R(11111113), 'Tres', 'Dejarla igual.', 'Nada']]), h('En GDE, no en Excel', [['Empresa', 'RUT', 'Trabajador', 'Estado en GDE (anotado)', 'Centro de costo en GDE', 'Observación'], [N, R(14444444), 'Rita Sobra', 'Activo', 'OBRA DOS', 'Desde marzo'], [N, R(15555555), 'Luis Ido', 'Finiquitado', 'OBRA DOS', '']]), h('Detalle', [['Empresa', 'RUT', 'Trabajador', 'Detalle GDE'], [N, R(11111114), 'Cuatro', 'Tiene dos fichas.']])];
  const f = (d, q) => E.cargarRevisionEncargos(x.db, Object.assign({ hojas }, d), q || SUP); veta(f({}, ANA)); mal(E.cargarRevisionEncargos(x.db, { hojas: [] }, SUP), /no trae/);
  const v = bien(f({})); assert.deepEqual([v.preguntas.length, v.respuestas.length, v.nuevas.length, v.notas.length, v.apuntes, v.sin_empresa], [1, 2, 1, 1, 1, ['Pehuén']]); assert.equal(v.respuestas[0].cambia, 'R'); assert.equal(ver().length, 4);
  bien(f({ confirmar: true })); const l = ver(); assert.deepEqual(l.map((q) => [q.marca, q.respondida]), [['D', false], ['D', true], ['D', true], ['', false], ['D', false]]);
  assert.equal(l[0].duda.texto, 'Falta el contrato. ¿Qué cargo tiene?'); assert.match(l[0].nota, /En la reunión: Va en Bodega/); assert.match(l[1].nota, /Antes estaba en «Revisado»/); assert.match(l[2].duda.respuesta, /Dejarla igual/); assert.match(l[3].nota, /dos fichas/); assert.ok(l[4].fuera);
  assert.equal(bien(f({})).total, 0); mal(f({ confirmar: true }), /ya está cargado/);
  bien(x.crea([A([CAB + '\tEstado'].concat([0, 1, 2, 3].map((i) => li(11111111 + i) + '\tRevisado')).join('\n'), { nombre: N })])); assert.deepEqual(ver().map((q) => q.marca), ['D', 'D', 'D', 'R', 'D']); assert.equal(x.ver(N).encargo.apuntes.length, 1);
});

test('al juntar dos Excel gana el RUT válido y las diferencias quedan a la vista', () => {
  const a = li(11111111).split('\t'), b = a.slice(); b[1] = '9'; b[CAB.split('\t').findIndex((c) => /cargo/i.test(c))] = 'Capataz';
  const x = mundo(); bien(x.crea([A([CAB, a.join('\t')].join('\n'), { nombre: 'Alerce' }), A([CAB + '\tEstado', b.join('\t') + '\tRevisado'].join('\n'), { nombre: 'Alerce' })]));
  const f = x.ver('Alerce').filas[0]; assert.equal(f.datos.dv, '1'); assert.equal(f.datos.car, 'Capataz'); assert.match(f.nota, /se usa el válido; cargo «Capataz», en el otro/); assert.ok(!f.alertas.some((q) => /RUT no es válido/.test(q.t)));
});

test('lo anotado bajo la tabla: personas en GDE y no en el Excel, referencias y notas', () => {
  const dv = (n) => M.dvDe_(n), t = [CAB, li(11111111), li(12222222), '', 'nota\tvan con Fonasa provisorio', '5 en el sistema pero no en el excel\t\t\t\t\t\t2 en el excel',
    ['°14444444', dv(14444444), 'Rita Sobra Mora', 'Activo', 'OBRA DOS', '', '11111111', dv(11111111), 'Persona11111111 Rojas', 'Activo'].join('\t'), ['°14444444', dv(14444444), 'Rita Sobra Mora', 'SIn registro', 'OBRA TRES'].join('\t'), ['15555555', dv(15555555), 'Luis Ido Paz', 'Finiquitado', 'OBRA DOS'].join('\t'),
    ['12222222', dv(12222222), 'Persona12222222 Rojas', 'Activo', 'OBRA DOS'].join('\t'), ['11111112', dv(11111112), 'Persona11111111 Rojas Soto', 'Activo', 'OBRA DOS'].join('\t'), 'Referencia\t11.111.111-' + dv(11111111) + '\tquedó como Jefe de Obra'].join('\n');
  const x = mundo([A(t)]), e = x.ver('Alerce'), f = e.filas; assert.equal(f.length, 4); assert.match(f[0].nota, /Jefe de Obra/); assert.match(f[1].nota, /también figura activo en OBRA DOS/);
  assert.deepEqual(f.slice(2).map((q) => [q.fuera, q.marca, q.datos.estado]), [[true, 'D', 'Activo'], [true, 'D', 'Activo']]); assert.match(f[2].nota, /sin registro en OBRA TRES/); assert.match(f[3].duda.texto, /11111112.*11111111.*misma persona/);
  assert.ok(e.encargo.apuntes.some((a) => /Fonasa provisorio/.test(a))); assert.ok(e.encargo.apuntes.some((a) => /1 persona finiquitada/.test(a)));
  bien(x.crea([A(t)])); assert.equal(x.ver('Alerce').filas.length, 4);
});

test('avisos por fila: lo que hay que consultar y lo que hay que hacer', () => {
  const y = (o) => { const c = li(11111111).split('\t'); Object.keys(o).forEach((k) => { c[k] = o[k]; }); return c.join('\t'); }, al = (l) => { const x = mundo([A([CAB].concat(l).join('\n'))]); return x.ver('Alerce').filas.map((f) => f.alertas.map((a) => a.n + ' ' + a.t).join(' | ')); };
  assert.match(al([y({ 1: '9' })])[0], /C El RUT no es válido/); const K = CAB.split('\t').map((c) => c.toLowerCase()), i = (re) => K.findIndex((c) => re.test(c)), fq = i(/finiquito/), cau = i(/causal/), con = i(/contrato/), car = i(/cargo/);
  assert.match(al([y({ [fq]: '20/12/2026', [cau]: '' })])[0], /C Trae término sin causal/); assert.match(al([y({ [fq]: '20/12/2026', [cau]: '159-4' })])[0], /H Finiquitar en GDE con fecha 20-12-2026 y causal 159-4/);
  assert.match(al([y({ [fq]: '01/01/2020', [cau]: '159-4' })])[0], /C El término es anterior/); ['', '.'].forEach((v) => assert.match(al([y({ [car]: v })])[0], /C Falta cargo/)); assert.match(al([y({ [fq]: 'Sin ingreso', [cau]: '' })])[0], /H El Excel dice «Sin ingreso»/);
  const nac = mundo([A([CAB + '\tFecha Nacimiento', li(11111111) + '\t2958352.0'].join('\n'))]).ver('Alerce').filas[0]; assert.equal(nac.datos.nac, '9999-09-09'); assert.ok(nac.alertas.some((a) => /es un relleno/.test(a.t)));
  const d = al([y({ [con]: '01/03/2025' }), y({ [con]: '01/12/2026' })]); assert.match(d[0], /más antiguo.*159-1.*C Falta la fecha/); assert.match(d[1], /más reciente: queda activo/);
});

test('lee el Excel antiguo (.xls), también con un texto partido entre dos registros, y el .xls que es una página web', async () => {
  const LX = require('../../frontend/js/lector-xlsx.js'), n2 = (n) => [n & 255, n >> 8 & 255], n4 = (n) => [...n2(n), ...n2(n >>> 16)], reg = (t, d) => [...n2(t), ...n2(d.length), ...d], du = (n) => [...Buffer.from(new Float64Array([n]).buffer)], u = (s) => [...Buffer.from(s, 'utf16le')], bof = (t) => reg(0x809, [0, 6, ...n2(t), ...Array(12).fill(0)]);
  const sst = [...reg(0xFC, [...n4(2), ...n4(2), ...n2(3), 0, ...Buffer.from('RUT'), ...n2(5), 1, ...u('Peñ')]), ...reg(0x3C, [0, ...Buffer.from('as')])], cab = (p) => [...bof(5), ...reg(0x85, [...n4(p), 0, 0, 5, 0, ...Buffer.from('Hoja1')]), ...sst, ...reg(0x0A, [])], ini = cab(0).length;
  let wb = [...cab(ini), ...bof(0x10), ...reg(0xFD, [0, 0, 0, 0, 0, 0, ...n4(0)]), ...reg(0xFD, [0, 0, 2, 0, 0, 0, ...n4(1)]), ...reg(0x27E, [1, 0, 0, 0, 0, 0, ...n4((11111111 << 2 | 2) >>> 0)]), ...reg(0x203, [1, 0, 2, 0, 0, 0, ...du(46357.5)]), ...reg(0x0A, [])]; wb = wb.concat(Array(4608 - wb.length).fill(0));
  const dir = (n, t, i, l) => { const b = Buffer.alloc(128); b.write(n, 'utf16le'); b.writeUInt16LE((n.length + 1) * 2, 64); b[66] = t; b.writeUInt32LE(i, 116); b.writeUInt32LE(l, 120); return b; }, h = Buffer.alloc(512, 255); Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h); h.writeUInt16LE(9, 30); h.writeUInt16LE(6, 32); h.writeUInt32LE(1, 48); h.writeUInt32LE(4096, 56); h.writeUInt32LE(0xFFFFFFFE, 60); h.writeUInt32LE(0xFFFFFFFE, 68); h.writeUInt32LE(0, 76);
  const fat = Buffer.alloc(512, 255); [0xFFFFFFFD, 0xFFFFFFFE, 3, 4, 5, 6, 7, 8, 9, 10, 0xFFFFFFFE].forEach((v, i) => fat.writeUInt32LE(v, i * 4)); const z = Buffer.concat([h, fat, dir('Root Entry', 5, 0xFFFFFFFE, 0), dir('Workbook', 2, 2, 4608), Buffer.alloc(256), Buffer.from(wb)]), ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const r = await LX.leer(ab(z)); assert.equal(r[0].hoja, 'Hoja1'); assert.deepEqual(r[0].filas.map((f) => Array.from(f, (c) => c || '')), [['RUT', '', 'Peñas'], ['11111111', '', '46357.5']]);
  const w = await LX.leer(ab(Buffer.from('<html><table><tr><th colspan=2>RUT</th><th>Nombre</th></tr><tr><td>1</td><td>9</td><td>Ana&nbsp;Paz</td></tr></table></html>'))); assert.deepEqual(w[0].filas, [['RUT', '', 'Nombre'], ['1', '9', 'Ana Paz']]);
});

test('al actualizar, quien ya estaba en GDE y no en el Excel sin marca pasa a Consultar una sola vez', () => {
  const x = mundo([A(varias(11111111, 2), { nombre: 'Alerce' })]), id = x.id('Alerce'), sin = () => x.ver('Alerce').filas.filter((f) => f.fuera);
  bien(E.agregarFilaEncargo(x.db, { encargo_id: id, nombre: 'Rita Sobra', rut: '14444444-' + M.dvDe_(14444444) }, ANA));
  const f = sin()[0]; const du = () => leerFilas_(x.db, 'EN_DUDAS').filter((d) => d.fila_id === f.fila_id);
  actualizarFilaPorId_(x.db, 'EN_FILAS', 'fila_id', f.fila_id, { marca: '', marcada_por: '' }); du().forEach((d) => actualizarFilaPorId_(x.db, 'EN_DUDAS', 'duda_id', d.duda_id, { estado: 'ANULADA' }));
  assert.equal(sin()[0].marca, '');
  for (let i = 0; i < 2; i++) bien(x.crea([A(varias(11111111, 2), { nombre: 'Alerce' })]));
  const l = sin(); assert.equal(l.length, 1); assert.equal(l[0].marca, 'D'); assert.match(l[0].duda.texto, /no viene en el Excel/);
  assert.equal(du().filter((d) => d.estado === 'ABIERTA').length, 1);
});

test('la pantalla no define dos veces la misma función', () => {
  const s = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../frontend/js/encargos-v2.js'), 'utf8'), n = (s.match(/^ {2}function \w+/gm) || []);
  assert.deepEqual(n.filter((x, i) => n.indexOf(x) !== i), []);
});

test('un .csv se separa bien aunque un nombre traiga un tabulador escondido', () => {
  const { csv } = require('../../frontend/js/lector-xlsx.js'), n = 11111111;
  const f = [CAB].concat([0, 1, 2].map((i) => li(n + i))).map((l) => l.split('\t'));
  f[2][4] = '"Persona Dos\t"'; f[3][8] = '"Jornal; ""turno"" A"';
  const t = ['Constructora X SPA' + ';'.repeat(11), ''].concat(f.map((x) => x.join(';'))).join('\r\n');
  const l = M.leerPlanilla_(csv(t).map((x) => x.join('\t')).join('\n'));
  assert.equal(l.cabecera, true); assert.equal(l.filas.length, 3);
  assert.equal(l.filas[1].n, 'Persona Dos'); assert.equal(l.filas[1].cc, 'OBRA UNO'); assert.equal(l.filas[2].car, 'Jornal; "turno" A');
  // Windows-1252, separado por tabulaciones y por comas.
  assert.equal(csv(new Uint8Array(Buffer.from('RUT;Nombres\n1;MU\u00d1OZ', 'latin1')).buffer)[1][1], 'MU\u00d1OZ');
  assert.deepEqual(csv('RUT\tNombres\n1\tAna; Eva'), [['RUT', 'Nombres'], ['1', 'Ana; Eva']]);
  assert.deepEqual(csv('RUT,Nombres\n1,"sin cerrar'), [['RUT', 'Nombres'], ['1', '"sin cerrar']]);
});
