'use strict';

// Checklist de Dotación GDE (25-12-2026): etapas, dudas, provisorios, cuadre y respuestas. Personas y empresas ficticias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/migracionTrabajadores');

const T = Object.keys(COLUMNAS).filter((h) => /^(DP_|PLAT_|BIBLIOTECA_)/.test(h)).concat(['CAT_CLIENTES', 'CUENTAS_PORTAL', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CONFIG_FERIADOS', 'LOG_SISTEMA']);
const c_ = (email, mas) => Object.assign({ email, emails: [email], rol: 'DEV' }, mas || {});
const ADM = c_('admin@ej.cl', { rol: 'ADM', super_admin: true }), SUP = c_('sup@ej.cl'), ANA = c_('ana@ej.cl'), BRU = c_('bruno@ej.cl');
const HOY = '2026-12-24';
const bien = (r) => { assert.ok(r && !r._validationError && !r._forbidden, JSON.stringify(r)); return r; };
const mal = (r, re) => { assert.equal(r._validationError, true, JSON.stringify(r)); if (re) assert.match(r.message, re); };
const R = (n) => n + '-' + M.dvDe_(n);
const CAB = 'RUT\tDV\t1er APELLIDO\t2do APELLIDO\tNOMBRES\tFECHA CONTRATO\tSUELDO BASE\tCENTRO DE COSTO\tCARGO\tFIN DE PLAZO\tFINIQUITO\tCAUSAL';
const linea = (n) => [n, M.dvDe_(n), 'Rojas', 'Soto', 'Persona' + n, '01/12/2026', '$600.000', 'OBRA UNO', 'Jornal', 'Indef', 'Activo', ''].join('\t');
const gde = (n, est, cc) => [R(n), 'PERSONA' + n + ' ROJAS SOTO', cc || 'OBRA UNO', '01-12-2026', '', est || 'Activo', ''].join('\t');
const lst = (l) => ['RUT\tNombre\tCentro de costo\tFecha contrato\tFecha término\tEstado\tCausal'].concat(l).join('\n');
const A = 11111111, B = 12222222, C = 13333333, OTRA = 14444444, FIN = 15555555;

test.beforeEach(() => M._fijarReloj(() => Date.parse(HOY + 'T15:00:00Z')));
test.after(() => M._fijarReloj(null));

function db_() {
  const db = abrirDb_();
  T.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  [SUP, ANA, BRU].forEach((x, i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c' + i, emails: JSON.stringify([x.email]), rol: 'DEV' }));
  bien(M.guardarAcceso(db, { usuario_email: SUP.email, nombre: 'Supervisión', rol: 'SUPERVISOR' }, ADM));
  [ANA, BRU].forEach((x) => bien(M.guardarAcceso(db, { usuario_email: x.email, nombre: x.email, rol: 'REVISOR' }, SUP)));
  bien(M.repartir(db, { lista: 'Empresa Uno SpA\nEmpresa Dos', personas: [ANA.email, BRU.email], por_dia: 1, desde: '2026-12-22', confirmar: true }, SUP));
  const ids = {}; M.getPanel(db, {}, SUP).empresas.forEach((e) => { ids[/Uno/.test(e.nombre) ? 'uno' : 'dos'] = e.empresa_id; });
  bien(M.cargarPlanilla(db, { empresa_id: ids.uno, texto: [CAB, linea(A), linea(B), linea(C)].join('\n'), esperadas: 3, confirmar: true }, ANA));
  bien(M.cargarPlanilla(db, { empresa_id: ids.dos, texto: [CAB, linea(A)].join('\n'), esperadas: 1, confirmar: true }, BRU));
  const ver = (k) => M.getEmpresa(db, { empresa_id: ids[k || 'uno'] }, SUP), fila = (n, k) => ver(k).filas.find((f) => f.planilla.rut === String(n));
  return { db, ids, ver, fila, cruza: (l, mas) => bien(M.cruzarGde(db, Object.assign({ empresa_id: ids.uno, texto: lst(l), confirmar: true }, mas), ANA)).resumen,
    dudar: (n, d, q, k) => { const f = fila(n, k); return M.preguntarFila(db, Object.assign({ fila_id: f.fila_id, version: f.version, motivo: 'CENTRO', asunto: 'Centro', texto: '¿Es la misma obra?' }, d), q || ANA); },
    responder: (id, t, mas) => M.moverConsulta(db, Object.assign({ consulta_id: id, accion: 'RESPONDER', respuesta: t }, mas), SUP) };
}

test('etapas: el color sale de lo registrado', () => {
  const x = db_(); assert.deepEqual(x.fila(A).etapas, { color: 'SIN_COMPARAR', comparado: 'PEND', duda: 'NO', gde: '', comprobado: '' });
  x.cruza([gde(A), gde(B, 'Activo', 'OBRA DOS')]);
  assert.deepEqual(x.fila(A).etapas, { color: 'LISTO', comparado: 'CRUCE', duda: 'NO', gde: 'NA', comprobado: 'CRUCE' });
  assert.equal(x.fila(B).etapas.comparado, 'REVISAR'); assert.equal(x.fila(B).etapas.color, 'SIN_COMPARAR');
});

test('una fila con duda nunca queda como lista, ni en el color ni en el avance', () => {
  const x = db_(); x.cruza([gde(A), gde(B), gde(C)]); assert.equal(x.ver().empresa.listas, 3);
  const q = bien(x.dudar(A)); let f = x.fila(A);
  assert.equal(f.etapas.color, 'DUDA'); assert.equal(x.ver().empresa.listas, 2);
  mal(M.guardarFila(x.db, { fila_id: f.fila_id, version: f.version, estado: 'CORRECTO' }, ANA), /sin responder/);
  // También si la pregunta se anota aparte, sin tocar la ficha.
  bien(M.guardarConsulta(x.db, { empresa_id: x.ids.uno, asunto: 'Cargo', texto: '¿Cuál?', filas: [x.fila(B).fila_id] }, ANA));
  assert.equal(x.fila(B).estado, 'CORRECTO'); assert.equal(x.fila(B).etapas.color, 'DUDA'); assert.equal(x.ver().empresa.listas, 1);
  assert.equal(M.getPanel(x.db, {}, ANA).total.listas, 1);
  bien(M.moverConsulta(x.db, { consulta_id: q.consulta_id, accion: 'ENVIAR' }, SUP)); assert.equal(x.fila(A).etapas.color, 'ESPERANDO');
  bien(x.responder(q.consulta_id, 'Sí')); f = x.fila(A); assert.equal(f.etapas.color, 'POR_HACER'); assert.equal(f.etapas.duda, 'RESPONDIDA');
  bien(M.guardarFila(x.db, { fila_id: f.fila_id, version: f.version, estado: 'CORRECTO' }, ANA)); assert.equal(x.fila(A).etapas.duda, 'RESUELTA'); assert.equal(x.fila(A).etapas.color, 'LISTO');
});

test('hecho en GDE queda por comprobar hasta el segundo cruce', () => {
  const x = db_(); x.cruza([gde(A), gde(B)]); let f = x.fila(C);
  bien(M.guardarFila(x.db, { fila_id: f.fila_id, version: f.version, estado: 'POR_HACER', gestiones: ['INGRESAR'], hacer: 'Ingresar' }, ANA)); f = x.fila(C); assert.equal(f.etapas.gde, 'HACER');
  bien(M.terminarFila(x.db, { fila_id: f.fila_id, version: f.version, verificado: true, hecho: 'Ingresada', gestion_en: HOY }, ANA));
  assert.equal(x.fila(C).etapas.color, 'POR_COMPROBAR'); x.cruza([gde(A), gde(B), gde(C)]); assert.equal(x.fila(C).etapas.color, 'LISTO');
});

test('dato provisorio: ingresa, pregunta el real y no queda lista hasta cambiarlo', () => {
  const x = db_(); x.cruza([gde(A), gde(B)]); let f = x.fila(C);
  bien(M.guardarFila(x.db, { fila_id: f.fila_id, version: f.version, estado: 'POR_HACER', gestiones: ['INGRESAR'], hacer: 'Ingresar' }, ANA)); f = x.fila(C);
  const fin = (d) => { f = x.fila(C); return M.terminarFila(x.db, Object.assign({ fila_id: f.fila_id, version: f.version, verificado: true, hecho: 'Hecho', gestion_en: HOY }, d), ANA); };
  mal(fin({ prov: [{ k: 'cargo' }] }), /qué cargo/); assert.equal(x.ver().consultas.length, 0);
  assert.equal(bien(fin({ prov: [{ k: 'afp' }, { k: 'salud' }] })).provisorio, true); f = x.fila(C);
  assert.deepEqual(f.prov, [{ k: 'afp', v: 'AFP Uno' }, { k: 'salud', v: 'Fonasa' }]); assert.equal(f.est_gde, 'ACTIVO'); assert.equal(f.chk.afp, 'FALTA'); assert.equal(f.etapas.color, 'DUDA');
  const q = x.ver().consultas[0]; assert.equal(q.asunto, 'Dato definitivo: AFP y salud'); assert.equal(q.interna, false); assert.match(q.texto, /«AFP Uno» y Salud «Fonasa»/);
  bien(x.responder(q.consulta_id, 'Habitat y Fonasa')); f = x.fila(C);
  mal(M.guardarFila(x.db, { fila_id: f.fila_id, version: f.version, estado: 'CORRECTO', chk: Object.assign({}, f.chk, { afp: 'OK' }) }, ANA), /provisorio/);
  bien(M.guardarFila(x.db, { fila_id: f.fila_id, version: f.version, estado: 'POR_HACER', gestiones: ['CORREGIR'], hacer: 'Cambiar a Habitat' }, ANA));
  mal(fin({ prov: [{ k: 'afp' }] }), /solo para ingresar/);
  assert.equal(bien(fin({ respuesta_aplicada: true })).estado, 'HECHO'); f = x.fila(C); assert.deepEqual(f.prov, []); assert.equal(f.chk.afp, 'OK'); assert.equal(x.ver().consultas[0].estado, 'APLICADA');
});

test('cuadre: cuenta personas por los dos lados y avisa si el listado bajó incompleto', () => {
  const x = db_(), l = [gde(A), gde(A, 'Finiquitado', 'OBRA CERO'), gde(B), gde(OTRA), gde(FIN, 'Finiquitado')], r = x.cruza(l, { total_gde: '4' });
  assert.deepEqual(r.cuadre, { gde: 4, planilla: 3, ambos: 2, solo_planilla: 1, solo_gde: 2, solo_gde_activos: 1, solo_gde_cerrados: 1 });
  assert.equal(r.cuadre.ambos + r.cuadre.solo_gde, r.cuadre.gde); assert.equal(r.cuadre.ambos + r.cuadre.solo_planilla, r.cuadre.planilla);
  assert.equal(r.total_gde, 4); assert.equal(r.contratos, 5);
  // Encontrada por nombre, con otro RUT: es la misma persona en los dos lados.
  const n = x.cruza([gde(A), gde(B), R(16666666) + '\tPERSONA13333333 ROJAS SOTO\tOBRA UNO\t01-12-2026\t\tActivo\t']).cuadre;
  assert.deepEqual([n.gde, n.planilla, n.ambos, n.solo_planilla, n.solo_gde], [3, 3, 3, 0, 0]);
});

test('respuestas: se reutilizan sin mostrar datos de empresas ajenas', () => {
  const x = db_(), para = (q, k) => M.getEmpresa(x.db, { empresa_id: x.ids[k] }, q).respuestas;
  mal(x.dudar(A, { motivo: 'NADA' }), /motivo/);
  const ext = bien(x.dudar(A)), int = bien(x.dudar(B, { motivo: 'DOBLE', interna: true, texto: 'Persona con dos fichas' })), otra = bien(x.dudar(C, { motivo: 'FIRMA', interna: true }));
  bien(x.responder(ext.consulta_id, 'Es la misma obra')); bien(x.responder(int.consulta_id, 'Usar la ficha activa', { regla: true })); bien(x.responder(otra.consulta_id, 'Dejarla así'));
  assert.deepEqual(para(ANA, 'uno').map((r) => r.motivo).sort(), ['CENTRO', 'DOBLE', 'FIRMA']);
  const b = para(BRU, 'dos'); assert.equal(b.length, 1); assert.deepEqual([b[0].motivo, b[0].respuesta, b[0].empresa, b[0].numero, b[0].regla], ['DOBLE', 'Usar la ficha activa', '', 0, true]); assert.doesNotMatch(JSON.stringify(b), /dos fichas/);
  mal(x.dudar(A, { usar: ext.consulta_id }, BRU, 'dos'), /disponible/); mal(x.dudar(A, { motivo: 'CENTRO', usar: int.consulta_id }, BRU, 'dos'), /disponible/);
  bien(x.dudar(A, { motivo: 'DOBLE', usar: int.consulta_id }, BRU, 'dos')); const f = x.fila(A, 'dos');
  assert.equal(f.estado, 'POR_HACER'); assert.equal(f.etapas.duda, 'RESPONDIDA'); assert.match(x.ver('dos').consultas[0].respuesta, /^Regla de la supervisión: Usar/);
  assert.equal(para(BRU, 'dos').length, 1, 'lo reutilizado no se ofrece otra vez');
  // Una regla la deja solo la supervisión, y sobre una duda que le hicieron a ella.
  const q = bien(x.dudar(A, { motivo: 'CARGO' }));
  mal(x.responder(q.consulta_id, 'x', { regla: true }), /Solo la supervisión/);
  const z = bien(x.dudar(A, { motivo: 'DOBLE', interna: true })); assert.equal(M.moverConsulta(x.db, { consulta_id: z.consulta_id, accion: 'RESPONDER', respuesta: 'x', regla: true }, ANA)._forbidden, true);
});
