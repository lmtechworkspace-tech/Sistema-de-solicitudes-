'use strict';

// Dotación GDE: recibir el correo, repartir y preguntar (25-12-2026). Personas y empresas ficticias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/migracionTrabajadores');

const T = Object.keys(COLUMNAS).filter((h) => /^(DP_|PLAT_|BIBLIOTECA_)/.test(h)).concat(['CAT_CLIENTES', 'CUENTAS_PORTAL', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CONFIG_FERIADOS', 'LOG_SISTEMA']);
const c_ = (email, mas) => Object.assign({ email, emails: [email], rol: 'DEV' }, mas || {});
const ADM = c_('admin@ej.cl', { rol: 'ADM', super_admin: true }), SUP = c_('sup@ej.cl'), ANA = c_('ana@ej.cl'), BRU = c_('bruno@ej.cl');
const bien = (r) => { assert.ok(r && !r._validationError && !r._forbidden, JSON.stringify(r)); return r; };
const mal = (r, re) => { assert.equal(r._validationError, true, JSON.stringify(r)); if (re) assert.match(r.message, re); };
const veta = (r) => assert.equal(r._forbidden, true, JSON.stringify(r));
const dia = (f) => M._fijarReloj(() => Date.parse(f + 'T15:00:00Z'));
test.beforeEach(() => dia('2026-12-21')); test.after(() => M._fijarReloj(null));

const CAB = 'Sel.\tRUT\tDV\t1er Apellido\t2do Apellido\tNombres\tFecha Contrato\tSueldo Base\tC. Costos.\tCargo\tFecha Fin Plazo\tFecha Finiquito\tcausal\tEstado\tFecha Nacimiento\tafp\tfonasa';
const li = (n, x) => { x = Object.assign({ con: '46357', cc: 'OBRA UNO', car: 'Jornal', fq: '', cau: '', est: 'Activo', nac: '33000' }, x); return ['', n, M.dvDe_(n), 'Rojas', 'Soto', 'Persona' + n, x.con, '553553', x.cc, x.car, '', x.fq, x.cau, x.est, x.nac, 'Modelo', 'Fonasa'].join('\t'); };
const hoja = (...l) => ['Constructora X', '', CAB].concat(l).join('\n');
const varias = (desde, n) => hoja(...Array.from({ length: n }, (_, i) => li(desde + i)));
function db_() {
  const db = abrirDb_(); T.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  [SUP, ANA, BRU].forEach((x, i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c' + i, emails: JSON.stringify([x.email]), rol: 'DEV' }));
  agregarFila_(db, 'CONFIG_FERIADOS', { fecha: '2026-12-25', nombre: 'Navidad' });
  bien(M.guardarAcceso(db, { usuario_email: SUP.email, nombre: 'Supervisión', rol: 'SUPERVISOR' }, ADM));
  [[ANA, 'Ana'], [BRU, 'Bruno']].forEach(([x, n]) => bien(M.guardarAcceso(db, { usuario_email: x.email, nombre: n, rol: 'REVISOR' }, SUP)));
  const correo = { recibido: '2026-12-21', remitente: 'Marta Administración', remitente_email: 'marta@ej.cl', asunto: 'Personal' };
  const o = { db, correo, reg: (empresas, mas) => M.registrarLote(db, Object.assign({ empresas }, correo, mas), SUP), panel: (q) => M.getPanel(db, {}, q || SUP), emp: (n) => o.panel().empresas.find((e) => e.nombre === n), sup: () => o.panel().tareas.sup.map((t) => t.tipo),
    ver: (n) => M.getEmpresa(db, { empresa_id: o.emp(n).empresa_id }, SUP) };
  return o;
}

test('solo la supervisión recibe, reparte y pregunta', () => {
  const { db, correo } = db_();
  ['registrarLote', 'moverLote', 'asignar', 'enviarPreguntas', 'responderPreguntas'].forEach((a) => veta(M[a](db, Object.assign({ empresas: [{ nombre: 'X' }] }, correo), ANA)));
  assert.deepEqual([M.getPanel(db, {}, ANA).lotes, M.getPanel(db, {}, ANA).preguntas], [[], []]);
});

test('registrar: primero muestra, después guarda todo o nada, y anota la empresa cuyo archivo no llegó', () => {
  const x = db_(), es = [{ nombre: 'Alerce', archivo: 'Alerce.xlsx', texto: hoja(li(11111111), li(12222222)) }, { nombre: 'Pehuén' }];
  const v = bien(x.reg(es)); assert.deepEqual([v.vista_previa, v.filas, v.sin_archivo], [true, 2, 1]); assert.equal(x.panel().empresas.length, 0, 'la vista previa no guarda');
  mal(x.reg(es, { recibido: '2026-12-22' }), /fecha/); mal(x.reg(es, { remitente: '' }), /quién/); mal(x.reg(es.concat({ nombre: 'alerce' }), { confirmar: true }), /dos veces/); mal(x.reg([]), /al menos/);
  mal(x.reg(es.concat({ nombre: 'Rota', archivo: 'r', texto: 'hola' }), { confirmar: true }), /Rota/); assert.equal(x.panel().empresas.length, 0);
  bien(x.reg(es, { confirmar: true }));
  const l = x.panel().lotes[0]; assert.equal(l.falta, 1); assert.deepEqual(l.empresas.map((e) => [e.nombre, e.filas, e.falta_archivo]), [['Alerce', 2, false], ['Pehuén', 0, true]]);
  const f = x.ver('Alerce').filas[0]; assert.deepEqual([f.planilla.con, f.planilla.nac, f.planilla.afp, f.planilla.sal, f.planilla.fq], ['2026-12-01', '1990-05-07', 'Modelo', 'Fonasa', 'Activo']);
  assert.deepEqual(x.panel(ANA).empresas, [], 'nadie más la ve hasta asignarla'); assert.deepEqual(x.sup(), ['PEDIR_FALTA', 'ASIGNAR']);
});

test('avisos: año imposible, vacíos, RUT malo, repetidas y personas sin RUT', () => {
  const x = db_(), mala = li(14444444).replace('\t' + M.dvDe_(14444444) + '\t', '\t' + (M.dvDe_(14444444) === '1' ? '2' : '1') + '\t');
  const v = bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: hoja(li(11111111, { con: '01-12-2925' }), li(12222222, { cc: '', car: '' }), li(12222222, { con: '05-12-2026' }), li(13333333, { fq: '20-12-2026' }), mala, '\t\t\tMora\tLagos\tRita\t\t\tOBRA\tJornal') }]));
  assert.deepEqual(v.empresas[0].avisos.map((a) => [a.id, a.n]), [['SIN_RUT', 1], ['RUT', 1], ['FECHA', 1], ['CENTRO', 1], ['CARGO', 1], ['CAUSAL', 1], ['REPETIDA', 2]]);
  assert.deepEqual(v.empresas[0].avisos.filter((a) => !a.pide).map((a) => a.id), ['REPETIDA']);
  assert.match(v.empresas[0].avisos.find((a) => a.id === 'FECHA').personas[0], /\(01-12-2925\)$/);
  const n = bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: hoja(li(11111111, { cc: '' }), li(12222222, { cc: '' })) }])); assert.equal(n.empresas[0].avisos[0].texto, 'Ninguna trae centro de costo');
});

test('títulos corridos: si la columna RUT trae otra cosa no se carga nada', () => {
  const x = db_(), t = 'Estado\tCentro de Costo\tNombre\tRut\tFecha de termino\tCausal de termino\n\tOBRA\tx\tPERSONA UNO\t111111111\tsin ingreso';
  assert.match(bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: t }])).empresas[0].problema, /cada título/);
  const ok = bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: 'Estado\tCentro de Costo\tNombre\tRut\tFecha de termino\tCausal de termino\n\tOBRA\tPersona Uno\t11.111.111-1\t20-12-2026\t159-2' }], { confirmar: true }));
  assert.equal(ok.filas, 1); assert.deepEqual([x.ver('Alerce').filas[0].planilla.fq, x.ver('Alerce').filas[0].planilla.fin], ['2026-12-20', '']);
});

test('el archivo que faltaba llega después; un Excel corregido reemplaza solo si nadie empezó', () => {
  const x = db_(); bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: hoja(li(11111111, { cc: '' }), li(12222222)) }, { nombre: 'Pehuén' }], { confirmar: true }));
  const id = x.panel().lotes[0].lote_id, mas = (e, c) => M.registrarLote(x.db, { lote_id: id, empresas: [e], confirmar: c }, SUP);
  bien(M.moverLote(x.db, { lote_id: id, accion: 'PEDIDO' }, SUP)); assert.deepEqual(x.sup(), ['ASIGNAR']);
  dia('2026-12-23'); assert.ok(x.sup().includes('INSISTIR_FALTA'));
  bien(mas({ nombre: 'Pehuén', archivo: 'p', texto: hoja(li(13333333)) }, true)); assert.equal(x.panel().lotes[0].falta, 1);
  const nuevo = { nombre: 'Alerce', archivo: 'a2', texto: hoja(li(11111111), li(12222222)) };
  let v = bien(mas(nuevo)).empresas[0]; assert.deepEqual([v.puede_reemplazar, v.nuevas, v.ya_cargadas], [true, 1, 1]);
  bien(mas(Object.assign({ modo: 'REEMPLAZAR' }, nuevo), true)); assert.equal(x.ver('Alerce').filas.length, 2); assert.equal(x.panel().lotes[0].falta, 0); assert.equal(x.panel().lotes.length, 1);
  bien(M.asignar(x.db, { asignaciones: [{ empresa_id: x.emp('Alerce').empresa_id, responsable_email: ANA.email }] }, SUP));
  bien(M.guardarConsulta(x.db, { empresa_id: x.emp('Alerce').empresa_id, asunto: 'Cargo', texto: '¿Cuál?', filas: [x.ver('Alerce').filas[0].fila_id] }, ANA));
  v = bien(mas(Object.assign({ modo: 'REEMPLAZAR' }, nuevo))).empresas[0]; assert.equal(v.puede_reemplazar, false); assert.match(v.problema, /Ya empezaron/);
});

test('avisos resueltos y empresas anotadas por error', () => {
  const x = db_(); bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: hoja(li(11111111, { cc: '' })) }, { nombre: 'Error' }], { confirmar: true }));
  const l = x.panel().lotes[0], de = (n) => l.empresas.find((e) => e.nombre === n).empresa_id, mv = (n, accion) => M.moverLote(x.db, { lote_id: l.lote_id, empresa_id: de(n), accion }, SUP);
  mal(mv('Alerce', 'QUITAR'), /cargados/); bien(mv('Error', 'QUITAR')); assert.equal(x.emp('Error'), undefined); bien(mv('Alerce', 'RESUELTO')); assert.equal(x.panel().lotes[0].falta, 0); assert.deepEqual(x.sup(), ['ASIGNAR']);
});

test('reparto: por trabajadores, considera lo pendiente y salta los feriados', () => {
  const x = db_(); bien(x.reg([{ nombre: 'Grande', archivo: 'a', texto: varias(11111111, 10) }, { nombre: 'Media', archivo: 'b', texto: varias(12222222, 6) }, { nombre: 'Chica', archivo: 'c', texto: varias(13333333, 5) }, { nombre: 'Vacía' }], { confirmar: true }));
  const id = (n) => x.emp(n).empresa_id, plan = bien(M.asignar(x.db, { sugerir: true }, SUP)).plan, de = (n) => plan.find((p) => p.empresa_id === id(n)).responsable_email;
  assert.equal(plan.length, 3); assert.equal(de('Media'), de('Chica')); assert.notEqual(de('Grande'), de('Media'));
  mal(M.asignar(x.db, { asignaciones: [{ empresa_id: id('Vacía'), responsable_email: ANA.email }] }, SUP), /archivo/); mal(M.asignar(x.db, { asignaciones: [{ empresa_id: id('Grande'), responsable_email: 'otra@ej.cl' }] }, SUP), /equipo/); mal(M.asignar(x.db, { asignaciones: plan, dias_limite: 0 }, SUP), /plazo/);
  dia('2026-12-23'); const r = bien(M.asignar(x.db, { asignaciones: plan }, SUP)); assert.deepEqual([r.asignada, r.limite], ['2026-12-23', '2026-12-29']);
  assert.equal(x.panel(ANA).empresas.length + x.panel(BRU).empresas.length, 3); assert.ok(!x.sup().includes('ASIGNAR'));
});

test('preguntas: un envío con varias empresas, todo o nada, y las respuestas vuelven a cada una', () => {
  const x = db_(); bien(x.reg([{ nombre: 'Alerce', archivo: 'a', texto: hoja(li(11111111)) }, { nombre: 'Pehuén', archivo: 'b', texto: hoja(li(12222222), li(13333333)) }], { confirmar: true }));
  const id = (n) => x.emp(n).empresa_id; bien(M.asignar(x.db, { asignaciones: [{ empresa_id: id('Alerce'), responsable_email: ANA.email }, { empresa_id: id('Pehuén'), responsable_email: BRU.email }] }, SUP));
  const duda = (n, q, i) => { const f = x.ver(n).filas[i || 0]; return bien(M.preguntarFila(x.db, { fila_id: f.fila_id, version: f.version, est_gde: 'NO_ESTA', hallazgo: 'x', asunto: 'Cargo', texto: '¿Qué cargo tiene?' }, q)).consulta_id; };
  const a = duda('Alerce', ANA), b = duda('Pehuén', BRU);
  let t = x.panel().tareas.sup.find((y) => y.tipo === 'PREGUNTAR'); assert.deepEqual([t.n, t.empresas], [1, 1], 'Pehuén sigue comparando: su pregunta espera');
  const c = duda('Pehuén', BRU, 1); t = x.panel().tareas.sup.find((y) => y.tipo === 'PREGUNTAR'); assert.deepEqual([t.n, t.empresas], [3, 2]);
  assert.deepEqual(x.panel(ANA).tareas.espera.map((y) => y.tipo), ['CORREO']); assert.equal(x.panel(ANA).dias[0].consultas, 1);
  const fu = { empresa_id: id('Pehuén'), nombre: 'Eva Fuera', rut: '14444444-' + M.dvDe_(14444444) }; bien(M.guardarFuera(x.db, fu, BRU)); const u = x.ver('Pehuén').fuera[0].fuera_id; veta(M.guardarFuera(x.db, { fuera_id: u, estado: 'INFORMADA' }, BRU));
  mal(M.enviarPreguntas(x.db, { consultas: [a, 'nada'] }, SUP), /ya no está/); mal(M.enviarPreguntas(x.db, {}, SUP), /al menos/);
  assert.deepEqual([bien(M.enviarPreguntas(x.db, { consultas: [a, b, c], fuera: [u] }, SUP))].map((r) => [r.empresas, r.preguntas, r.fuera]), [[2, 3, 1]]);
  mal(M.enviarPreguntas(x.db, { consultas: [a] }, SUP)); assert.equal(x.panel().preguntas.reduce((n, g) => n + g.esperando, 0), 4);
  dia('2026-12-23'); assert.ok(x.sup().includes('INSISTIR')); bien(M.enviarPreguntas(x.db, { consultas: [a, b, c], accion: 'INSISTIR' }, SUP)); assert.ok(!x.sup().includes('INSISTIR'));
  mal(M.responderPreguntas(x.db, { respuestas: [{ id: a, texto: ' ' }] }, SUP), /al menos/); veta(M.responderPreguntas(x.db, { respuestas: [{ id: a, texto: 'x' }] }, ANA));
  mal(M.responderPreguntas(x.db, { respuestas: [{ id: a, texto: 'Jornal' }, { id: 'zz', texto: 'x' }] }, SUP)); assert.equal(x.ver('Alerce').consultas[0].estado, 'ENVIADA', 'si una falla no queda a medias');
  const r = bien(M.responderPreguntas(x.db, { respuestas: [{ id: a, texto: 'Jornal' }, { id: b, texto: '' }, { id: c, texto: 'Capataz' }] }, SUP)); assert.deepEqual([r.empresas, r.respuestas, r.movidas], [2, 2, 2]);
  assert.deepEqual(x.panel(ANA).tareas.ahora.filter((y) => y.tipo === 'DECIDIR').length, 1); assert.equal(x.ver('Pehuén').consultas.find((y) => y.consulta_id === b).estado, 'ENVIADA');
});

test('nombre parecido: avisa que puede ser la misma empresa, no la junta sola', () => {
  const x = db_(); bien(x.reg([{ nombre: 'Construcciones Alerce SpA', archivo: 'a', texto: hoja(li(11111111)) }], { confirmar: true }));
  assert.equal(bien(x.reg([{ nombre: 'Alerce' }])).empresas[0].parecida, 'Construcciones Alerce SpA'); assert.equal(bien(x.reg([{ nombre: 'Constructora Roble' }])).empresas[0].parecida, '');
});
