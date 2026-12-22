'use strict';

// Control de trabajadores de la Migración GDE (21-12-2026). Personas y empresas ficticias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/migracionTrabajadores');
const D = require('../logica/deptoPlataformas');
const Panel = require('../logica/superAdminPanel');
const { ACCIONES } = require('../server/router');

const T = Object.keys(COLUMNAS).filter((h) => /^(DP_|PLAT_|BIBLIOTECA_)/.test(h)).concat(['CAT_CLIENTES', 'CUENTAS_PORTAL', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CONFIG_FERIADOS', 'LOG_SISTEMA']);
const c_ = (email, rol, mas) => Object.assign({ email, emails: [email], rol: rol || 'DEV' }, mas || {});
const ADM = c_('admin@ej.cl', 'ADM', { super_admin: true }), SUP = c_('sup@ej.cl'), ANA = c_('ana@ej.cl'), BRU = c_('bruno@ej.cl'), JEFA = c_('jefa@ej.cl'), GER = c_('gerente@ej.cl', 'GERENCIA'), OTRO = c_('otro@ej.cl');
const HOY = '2026-12-22';
const rut = (n) => n + '\t' + M.dvDe_(n);
const CAB = 'RUT\tDV\t1er APELLIDO\t2do APELLIDO\tNOMBRES\tFECHA CONTRATO\tSUELDO BASE\tCENTRO DE COSTO\tCARGO\tFIN DE PLAZO\tFINIQUITO\tCAUSAL';
const linea = (n, x) => { x = x || {}; return [rut(n), x.a || 'Rojas', 'Soto', 'Persona' + n, x.con || '01/12/2026', x.su || '$553.553', x.cc || 'OBRA UNO', 'Jornal', x.fin || 'Indef', x.fq || 'Activo', x.cau || ''].join('\t'); };
const OKS = { nombre: 'OK', centro: 'OK', tipo: 'OK', fecha: 'OK', sueldo: 'OK', cargo: 'OK', afp: 'OK', cuenta: 'OK' };
const bien = (r) => { assert.ok(r && !r._validationError && !r._forbidden, JSON.stringify(r)); return r; };
const mal = (r, re) => { assert.equal(r._validationError, true, JSON.stringify(r)); if (re) assert.match(r.message, re); };
const veta = (r) => assert.equal(r._forbidden, true, JSON.stringify(r));

test.beforeEach(() => M._fijarReloj(() => Date.parse(HOY + 'T15:00:00Z')));
test.after(() => M._fijarReloj(null));

function db_() {
  const db = abrirDb_();
  T.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  [SUP, ANA, BRU, JEFA, OTRO].forEach((x, i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c' + i, emails: JSON.stringify([x.email]), rol: 'DEV' }));
  agregarFila_(db, 'CONFIG_FERIADOS', { fecha: '2026-12-25', nombre: 'Navidad' });
  agregarFila_(db, 'PLAT_CLIENTES', { cliente_id: 'cli1', nombre: 'Empresa Uno SpA', rut: '76000001-' + M.dvDe_(76000001), plataformas: '["GDE"]', estado: 'PENDIENTE', activo: 'TRUE' });
  bien(D.guardarMiembro(db, { usuario_email: JEFA.email, nombre: 'Jefa', rol: 'ENCARGADA' }, ADM));
  bien(M.guardarAcceso(db, { usuario_email: SUP.email, nombre: 'Supervisión', rol: 'SUPERVISOR' }, ADM));
  bien(M.guardarAcceso(db, { usuario_email: ANA.email, nombre: 'Ana', rol: 'REVISOR' }, SUP));
  bien(M.guardarAcceso(db, { usuario_email: BRU.email, nombre: 'Bruno', rol: 'REVISOR' }, SUP));
  bien(M.repartir(db, { lista: 'Empresa Uno SpA\nEmpresa Dos', personas: [ANA.email, BRU.email], por_dia: 1, desde: HOY, confirmar: true }, SUP));
  return db;
}
const emp = (db, nombre) => M.getPanel(db, {}, SUP).empresas.find((e) => e.nombre === nombre);
function conFilas(db, lineas, n) {
  const e = emp(db, 'Empresa Uno SpA');
  bien(M.cargarPlanilla(db, { empresa_id: e.empresa_id, texto: [CAB].concat(lineas).join('\n'), esperadas: n || lineas.length, confirmar: true }, ANA));
  return e.empresa_id;
}
const filas = (db, id) => M.getEmpresa(db, { empresa_id: id }, SUP).filas;
const guarda = (db, f, d, quien) => M.guardarFila(db, Object.assign({ fila_id: f.fila_id, version: M.getEmpresa(db, { empresa_id: f.empresa_id }, SUP).filas.find((x) => x.fila_id === f.fila_id).version }, d), quien || ANA);

test('las acciones están en el router', () => {
  ['getMigTrabPanel', 'getMigTrabEmpresa', 'getMigTrabPorAsignar', 'repartirMigTrab', 'guardarMigTrabEmpresa', 'decidirMigTrabEmpresa', 'avisarMigTrabCorregida', 'cargarMigTrabPlanilla', 'guardarMigTrabFila', 'decidirMigTrabFila',
    'guardarMigTrabConsulta', 'moverMigTrabConsulta', 'guardarMigTrabFuera', 'guardarMigTrabDia', 'guardarMigTrabAcceso', 'exportarMigTrab', 'importarMigTrab', 'enviarMigTrabCorreo', 'responderMigTrabCorreo', 'preguntarMigTrabFila', 'terminarMigTrabFila'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});

test('privacidad: cada quien ve lo suyo y nadie más ve personas', () => {
  const db = db_(), id = conFilas(db, [linea(11111111), linea(12222222)]);
  const f = filas(db, id)[0], dos = emp(db, 'Empresa Dos').empresa_id;
  assert.deepEqual(M.getPanel(db, {}, ANA).empresas.map((e) => e.nombre), ['Empresa Uno SpA']);
  assert.deepEqual(M.getPanel(db, {}, BRU).empresas.map((e) => e.nombre), ['Empresa Dos']);
  assert.equal(JSON.stringify(M.getPanel(db, {}, BRU)).includes('11111111'), false);
  [[M.getEmpresa, { empresa_id: id }], [M.cargarPlanilla, { empresa_id: id, texto: 'x' }], [M.guardarFila, { fila_id: f.fila_id, version: 1 }], [M.guardarConsulta, { empresa_id: id, asunto: 'a', texto: 'b' }], [M.guardarFuera, { empresa_id: id }], [M.guardarEmpresa, { empresa_id: id, nota: 'x' }], [M.avisarCorregida, { empresa_id: id }]]
    .forEach(([fn, d]) => { veta(fn(db, d, BRU)); veta(fn(db, d, OTRO)); veta(fn(db, d, JEFA)); veta(fn(db, d, GER)); veta(fn(db, d, ADM)); });
  veta(M.guardarEmpresa(db, { empresa_id: dos, responsable_email: ANA.email }, ANA));
  // Lo que decide la supervisión no lo hace quien revisa.
  [[M.decidirFila, { fila_id: f.fila_id, accion: 'APROBAR' }], [M.decidirEmpresa, { empresa_id: id, accion: 'CERRAR' }], [M.repartir, {}], [M.exportar, {}], [M.importar, {}], [M.getPorAsignar, {}], [M.guardarAcceso, { usuario_email: OTRO.email }]].forEach(([fn, d]) => veta(fn(db, d, ANA)));
  veta(M.guardarEmpresa(db, { empresa_id: id, limite: '2027-01-30' }, ANA));
  // Quien administra SIGSO arma el equipo, pero no ve personas.
  const adm = M.getPanel(db, {}, ADM); assert.equal(adm.yo.da_acceso, true); assert.equal(adm.empresas, undefined);
  veta(M.getPanel(db, {}, OTRO));
});

test('privacidad: el departamento y Dirección ven solo el avance; el Panel de datos no lista las tablas', () => {
  const db = db_(); conFilas(db, [linea(11111111)]);
  [JEFA, GER].forEach((x) => {
    const r = D.getDepto(db, {}, x), s = JSON.stringify(r);
    assert.equal(r.trabajadores.entra, false); assert.equal(r.trabajadores.avance.total, 2);
    ['11111111', 'Persona', '553553'].forEach((t) => assert.equal(s.includes(t), false, t));
  });
  Object.keys(M.TABLAS).forEach((t) => { assert.equal(COLUMNAS[t], undefined); assert.equal(Panel.listarFilasTabla(db, { tabla: t }, ADM)._validationError, true); });
  // Quien solo está en este control entra directo, sin datos del departamento.
  const ana = D.getDepto(db, {}, ANA); assert.equal(ana.solo_trabajadores, true); assert.equal(ana.equipo, undefined);
  assert.equal(D.veDepto_(db, ANA), true); assert.equal(D.veDepto_(db, OTRO), false);
});

test('equipo: pide cuenta, conserva una supervisión y no deja empresas huérfanas', () => {
  const db = db_();
  mal(M.guardarAcceso(db, { usuario_email: 'nadie@ej.cl' }, SUP), /cuenta en SIGSO/);
  mal(M.guardarAcceso(db, { usuario_email: SUP.email, activo: false }, SUP), /al menos una/);
  mal(M.guardarAcceso(db, { usuario_email: SUP.email, rol: 'REVISOR' }, SUP), /al menos una/);
  mal(M.guardarAcceso(db, { usuario_email: ANA.email, activo: false }, SUP), /1 empresa abierta/);
  bien(M.guardarEmpresa(db, { empresa_id: emp(db, 'Empresa Uno SpA').empresa_id, responsable_email: BRU.email }, SUP));
  bien(M.guardarAcceso(db, { usuario_email: ANA.email, activo: false }, SUP)); veta(M.getPanel(db, {}, ANA));
});

test('repartir: por turnos, días hábiles, sin feriados ni repetidas', () => {
  const db = db_();
  const d = { lista: 'A1\nA2\nA3\nA4\nA5\nA6\nA7\nEmpresa Dos\nA1', personas: [ANA.email, BRU.email], por_dia: 1, desde: '2026-12-24' };
  const r = bien(M.repartir(db, d, SUP));
  assert.deepEqual(r.plan.map((e) => e.asignada), ['2026-12-24', '2026-12-24', '2026-12-28', '2026-12-28', '2026-12-29', '2026-12-29', '2026-12-30']);
  assert.equal(r.plan[0].limite, '2026-12-30'); assert.deepEqual(r.repetidas, ['Empresa Dos', 'A1']);
  assert.equal(M.getPanel(db, {}, SUP).empresas.length, 2, 'la vista previa no guarda');
  assert.equal(bien(M.repartir(db, Object.assign({ confirmar: true }, d), SUP)).creadas, 7);
  mal(M.repartir(db, Object.assign({}, d, { lista: 'X 76000001-0' }), SUP), /RUT/);
  mal(M.repartir(db, Object.assign({}, d, { personas: [OTRO.email] }), SUP));
});

test('planilla: lee fechas y montos, avisa problemas, cuadra el total y no duplica', () => {
  const db = db_(), id = emp(db, 'Empresa Uno SpA').empresa_id;
  const texto = ['PLANILLA DICIEMBRE', CAB, linea(11111111, { fin: '30/12/2026' }), linea(12222222, { con: '31/02/2026' }), '13333333\t' + (M.dvDe_(13333333) === '1' ? '2' : '1') + '\tMalo\t\tDv\t\t\tOBRA\t\t\t\t', 'TOTAL\t\t\t', ''].join('\n');
  const p = bien(M.cargarPlanilla(db, { empresa_id: id, texto }, ANA));
  assert.equal(p.vista_previa, true); assert.equal(p.nuevas, 3); assert.equal(p.cabecera, true); assert.deepEqual(p.faltan, []);
  assert.equal(p.muestra[0].fin, '2026-12-30'); assert.equal(p.muestra[0].su, '553553'); assert.equal(p.muestra[0].cc, 'OBRA UNO');
  assert.ok(p.problemas.some((x) => /no se entiende/.test(x.texto))); assert.ok(p.problemas.some((x) => /RUT no válido/.test(x.texto))); assert.ok(p.problemas.some((x) => /No trae RUT/.test(x.texto)));
  mal(M.cargarPlanilla(db, { empresa_id: id, texto, esperadas: 4, confirmar: true }, ANA), /trae 4 filas y quedarían 3/);
  assert.equal(filas(db, id).length, 0);
  bien(M.cargarPlanilla(db, { empresa_id: id, texto, esperadas: 3, confirmar: true }, ANA));
  assert.equal(bien(M.cargarPlanilla(db, { empresa_id: id, texto }, ANA)).nuevas, 0);
  const fs = filas(db, id); assert.deepEqual(fs[0].plazo, { tipo: 'VENCE', faltan: 8 }); assert.ok(fs[2].avisos.includes('RUT no válido'));
  // Sin títulos y con el RUT completo en una celda.
  assert.equal(M.leerPlanilla_(linea(11111111)).filas[0].a1, 'Rojas');
  const j = M.leerPlanilla_('RUT\tNombres\tCargo\tSueldo\n11.111.111-1\tEva\tJornal\t600000').filas[0]; assert.equal(j.rut + j.dv, '111111111');
});

test('una fila no se da por buena si está incompleta', () => {
  const db = db_(), id = conFilas(db, [linea(11111111), linea(12222222)]), [f, g] = filas(db, id);
  mal(guarda(db, f, { estado: 'CORRECTO' }), /estado en GDE, comparar 8 datos/);
  mal(guarda(db, f, { estado: 'CORRECTO', est_gde: 'ACTIVO', chk: Object.assign({}, OKS, { sueldo: 'DIFIERE' }) }), /diferencias/);
  bien(guarda(db, f, { estado: 'CORRECTO', est_gde: 'ACTIVO', chk: OKS }));
  mal(guarda(db, g, { estado: 'ESPERANDO', est_gde: 'NO_ESTA' }), /se marca solo/);
  assert.deepEqual(bien(guarda(db, g, { estado: 'POR_CONSULTAR', est_gde: 'NO_ESTA', hallazgo: 'No está; falta AFP' })).falta, ['la consulta']);
  assert.equal(filas(db, id)[1].chk.afp, 'NA', 'sin ficha no hay qué comparar');
  mal(guarda(db, g, { estado: 'HECHO', hecho: 'Ingresada', gestion_en: '2026-12-23' }), /futura/);
  mal(M.guardarFila(db, { fila_id: f.fila_id, version: 1, hallazgo: 'x' }, ANA), /Otra persona/);
});

test('lo delicado pide autorización antes de quedar hecho', () => {
  const db = db_(), id = conFilas(db, [linea(11111111, { fq: '10/12/2026', cau: '159-1' })]), f = filas(db, id)[0];
  const base = { est_gde: 'ACTIVO', chk: Object.assign({}, OKS, { tipo: 'DIFIERE' }), hallazgo: 'Sigue activa', hacer: 'Finiquitar el 10-12-2026, 159-1', gestiones: ['FINIQUITAR'] };
  assert.deepEqual(bien(guarda(db, f, Object.assign({ estado: 'POR_HACER' }, base, { gestiones: [] }))).falta, ['elegir la gestión']);
  mal(guarda(db, f, Object.assign({}, base, { gestiones: ['CORREGIR'], estado: 'HECHO', hecho: 'x', gestion_en: HOY })), /«Finiquitar»/);
  assert.equal(bien(guarda(db, f, Object.assign({ estado: 'POR_HACER' }, base))).aut, 'PEDIDA');
  assert.equal(M.getPanel(db, {}, SUP).decidir[0].tipo, 'AUTORIZAR');
  mal(guarda(db, f, { estado: 'HECHO', hecho: 'Finiquitada', gestion_en: HOY }), /autorización/);
  mal(M.decidirFila(db, { fila_id: f.fila_id, accion: 'RECHAZAR' }, SUP), /por qué/);
  bien(M.decidirFila(db, { fila_id: f.fila_id, accion: 'RECHAZAR', observacion: 'Falta confirmar la fecha' }, SUP));
  assert.equal(M.getPanel(db, {}, ANA).decidir[0].tipo, 'RECHAZADA');
  assert.equal(bien(guarda(db, f, { hallazgo: 'La empresa confirmó la fecha' })).aut, 'PEDIDA');
  bien(M.decidirFila(db, { fila_id: f.fila_id, accion: 'AUTORIZAR' }, SUP));
  assert.equal(M.getPanel(db, {}, ANA).decidir[0].tipo, 'AUTORIZADA');
  // Sumar otra gestión delicada invalida el permiso dado.
  assert.equal(bien(guarda(db, f, { gestiones: ['FINIQUITAR', 'TRASLADAR'] })).aut, 'PEDIDA');
  bien(M.decidirFila(db, { fila_id: f.fila_id, accion: 'AUTORIZAR' }, SUP));
  bien(guarda(db, f, { estado: 'HECHO', hecho: 'Trasladada y finiquitada', gestion_en: HOY }));
  assert.ok(M.getEmpresa(db, { empresa_id: id }, SUP).historial.some((h) => h.accion === 'AUTORIZADA'));
});

test('consultas: al enviar y responder, las filas se mueven solas; a los 2 días hábiles hay que insistir', () => {
  const db = db_(), id = conFilas(db, [linea(11111111), linea(12222222)]), [f, g] = filas(db, id);
  [f, g].forEach((x) => bien(guarda(db, x, { estado: 'POR_CONSULTAR', est_gde: 'NO_ESTA', hallazgo: 'Falta AFP' })));
  const a = bien(M.guardarConsulta(db, { empresa_id: id, asunto: 'AFP', texto: '¿AFP y salud?', prioridad: 'URGENTE', filas: [f.fila_id, g.fila_id] }, ANA));
  const b = bien(M.guardarConsulta(db, { empresa_id: id, asunto: 'Plazo', texto: '¿Se renueva?', filas: [g.fila_id] }, ANA));
  assert.equal(b.numero, a.numero + 1); assert.equal(M.getPanel(db, {}, ANA).consultas[0].tipo, 'ENVIAR');
  mal(M.guardarConsulta(db, { empresa_id: id, asunto: 'x', texto: 'y', filas: ['otra'] }, ANA));
  const est = () => filas(db, id).map((x) => x.estado);
  bien(M.moverConsulta(db, { consulta_id: a.consulta_id, accion: 'ENVIAR' }, ANA)); assert.deepEqual(est(), ['ESPERANDO', 'POR_CONSULTAR']);
  bien(M.moverConsulta(db, { consulta_id: b.consulta_id, accion: 'ENVIAR' }, ANA)); assert.deepEqual(est(), ['ESPERANDO', 'ESPERANDO']);
  mal(M.guardarConsulta(db, { consulta_id: a.consulta_id, texto: 'otra' }, ANA), /Ya se envió/);
  M._fijarReloj(() => Date.parse('2026-12-24T15:00:00Z')); assert.equal(M.getPanel(db, {}, ANA).consultas.filter((x) => x.tipo === 'INSISTIR').length, 2);
  bien(M.moverConsulta(db, { consulta_id: a.consulta_id, accion: 'INSISTIR' }, ANA)); assert.equal(M.getPanel(db, {}, ANA).consultas.filter((x) => x.tipo === 'INSISTIR').length, 1);
  mal(M.moverConsulta(db, { consulta_id: a.consulta_id, accion: 'APLICAR' }, ANA)); mal(M.moverConsulta(db, { consulta_id: a.consulta_id, accion: 'RESPONDER' }, ANA));
  bien(M.moverConsulta(db, { consulta_id: a.consulta_id, accion: 'RESPONDER', respuesta: 'Modelo y Fonasa' }, ANA)); assert.deepEqual(est(), ['POR_HACER', 'ESPERANDO']);
  bien(M.moverConsulta(db, { consulta_id: b.consulta_id, accion: 'ANULAR' }, ANA)); assert.deepEqual(est(), ['POR_HACER', 'POR_HACER']);
});

test('cierre: solo con todo resuelto y la muestra aprobada; marca «Trabajadores» en Migración GDE', () => {
  const db = db_(), id = conFilas(db, [1, 2, 3, 4].map((i) => linea(11111110 + i)));
  const cerrar = () => M.decidirEmpresa(db, { empresa_id: id, accion: 'CERRAR' }, SUP);
  mal(cerrar(), /4 filas por terminar/);
  filas(db, id).forEach((f) => bien(guarda(db, f, { estado: 'CORRECTO', est_gde: 'ACTIVO', chk: OKS })));
  mal(cerrar(), /fuera de la planilla/);
  mal(M.guardarEmpresa(db, { empresa_id: id, listado: 'ENTREGADO' }, ANA));
  const fu = { empresa_id: id, nombre: 'Eva Fuera', rut: '14444444-' + M.dvDe_(14444444) };
  bien(M.guardarFuera(db, fu, ANA)); mal(M.guardarFuera(db, fu, ANA), /ya está/); mal(M.guardarEmpresa(db, { empresa_id: id, listado: 'NO_HAY' }, ANA));
  bien(M.guardarEmpresa(db, { empresa_id: id, listado: 'ENTREGADO' }, ANA)); mal(cerrar(), /sin resolver/);
  const u = M.getEmpresa(db, { empresa_id: id }, ANA).fuera[0]; mal(M.guardarFuera(db, { fuera_id: u.fuera_id, estado: 'RESUELTA' }, ANA)); bien(M.guardarFuera(db, { fuera_id: u.fuera_id, estado: 'RESUELTA', resultado: 'Sigue; se suma' }, ANA));
  assert.equal(emp(db, 'Empresa Uno SpA').estado, 'EN_REVISION'); mal(cerrar(), /3 filas de muestra/);
  const fs = filas(db, id);
  fs.slice(0, 3).forEach((f) => bien(M.decidirFila(db, { fila_id: f.fila_id, accion: 'APROBAR' }, SUP)));
  assert.equal(emp(db, 'Empresa Uno SpA').estado, 'POR_CERRAR');
  bien(guarda(db, fs[0], { hallazgo: 'cambio' })); assert.equal(emp(db, 'Empresa Uno SpA').aprobadas, 2, 'si cambia, hay que volver a aprobarla');
  bien(M.decidirFila(db, { fila_id: fs[3].fila_id, accion: 'APROBAR' }, SUP));
  const parte = () => D.getDepto(db, {}, JEFA).migracion.clientes[0].partes.trabajadores;
  assert.equal(D.guardarMigracion(db, { cliente_id: 'cli1', parte: 'trabajadores', lista: true }, JEFA)._validationError, true); assert.equal(parte(), false);
  bien(cerrar()); assert.equal(parte(), true); assert.equal(emp(db, 'Empresa Uno SpA').estado, 'CERRADA');
  mal(guarda(db, fs[1], { hallazgo: 'x' }), /cerrada/); mal(M.guardarConsulta(db, { empresa_id: id, asunto: 'a', texto: 'b' }, ANA), /cerrada/);
  mal(M.decidirEmpresa(db, { empresa_id: id, accion: 'REABRIR' }, SUP)); bien(M.decidirEmpresa(db, { empresa_id: id, accion: 'REABRIR', observacion: 'Falta una persona' }, SUP));
  assert.equal(parte(), false); assert.equal(M.getPanel(db, {}, ANA).decidir[0].tipo, 'EMPRESA_DEVUELTA');
  bien(M.avisarCorregida(db, { empresa_id: id }, ANA)); assert.equal(emp(db, 'Empresa Uno SpA').estado, 'POR_CERRAR');
});

test('la planilla se corrige con historial y el aviso de plazo se actualiza', () => {
  const db = db_(), id = conFilas(db, [linea(11111111, { fin: '20/12/2026', su: '500000' })]), f = filas(db, id)[0];
  assert.equal(f.plazo.tipo, 'VENCIDO'); assert.ok(f.avisos.includes('Sueldo bajo el mínimo'));
  mal(guarda(db, f, { planilla: { fin: '31-02-2027' } })); mal(guarda(db, f, { planilla: { dv: '9' } }), /RUT/);
  bien(guarda(db, f, { planilla: { fin: '30-03-2027', su: '$553.553' } }));
  const g = filas(db, id)[0]; assert.equal(g.plazo.tipo, ''); assert.deepEqual(g.avisos, []);
  assert.match(M.getEmpresa(db, { empresa_id: id }, SUP).historial[0].texto, /2026-12-20 → 2027-03-30/);
});

test('quitar una fila baja también el total esperado', () => {
  const db = db_(), id = conFilas(db, [linea(11111111), linea(12222222)]), f = filas(db, id)[0];
  mal(M.decidirFila(db, { fila_id: f.fila_id, version: f.version, accion: 'QUITAR' }, SUP));
  bien(M.decidirFila(db, { fila_id: f.fila_id, version: f.version, accion: 'QUITAR', observacion: 'Es de otra empresa' }, SUP));
  const e = M.getEmpresa(db, { empresa_id: id }, SUP).empresa;
  assert.equal(e.filas_planilla, 1); assert.equal(e.total, 1); assert.equal(e.falta.some((x) => /planilla trae/.test(x)), false);
});

test('flujo: un correo por empresa, respuesta, decisión, autorización, GDE y cierre', () => {
  const db = db_(), id = conFilas(db, [linea(11111111), linea(12222222), linea(13333333), linea(14444444)]);
  const cola = (q) => M.getPanel(db, {}, q || ANA).tareas, tipos = (l) => l.map((t) => t.tipo), f = (i) => filas(db, id)[i];
  assert.deepEqual(tipos(cola().ahora), ['LISTADO', 'COMPARAR']); assert.equal(cola().ahora[1].n, 4); assert.deepEqual(cola().sup, []);
  bien(M.guardarEmpresa(db, { empresa_id: id, listado: 'NO_HAY', contacto_email: 'RRHH@ej.cl' }, ANA)); mal(M.guardarEmpresa(db, { empresa_id: id, contacto_email: 'malo' }, ANA));
  // 1. Compara: una igual, una por corregir con pregunta abierta, una que depende de la empresa y una con duda interna.
  bien(guarda(db, f(0), { est_gde: 'ACTIVO', chk: OKS, estado: 'CORRECTO' }));
  bien(guarda(db, f(1), { est_gde: 'ACTIVO', chk: Object.assign({}, OKS, { sueldo: 'DIFIERE' }), hallazgo: 'Sueldo distinto', hacer: 'Corregir', gestiones: ['CORREGIR'], estado: 'POR_HACER' }));
  bien(M.guardarConsulta(db, { empresa_id: id, asunto: 'Cargo', texto: '¿Cargo?', filas: [f(1).fila_id] }, ANA));
  const dosP = { fila_id: f(2).fila_id, version: f(2).version, est_gde: 'ACTIVO', chk: OKS, hallazgo: 'Plazo vencido', asunto: 'Plazo', texto: '¿Terminó?', prioridad: 'URGENTE' };
  veta(M.preguntarFila(db, dosP, BRU)); bien(M.preguntarFila(db, dosP, ANA));
  mal(M.preguntarFila(db, { fila_id: f(3).fila_id, version: 99, asunto: 'x', texto: 'y' }, ANA)); assert.equal(M.getEmpresa(db, { empresa_id: id }, ANA).consultas.length, 2, 'si falla, no queda la pregunta suelta');
  bien(M.preguntarFila(db, { fila_id: f(3).fila_id, version: f(3).version, asunto: 'Duda', texto: '¿Qué hago?', interna: true }, ANA));
  let c = cola(); assert.deepEqual(tipos(c.ahora), ['CORREO', 'HACER']); assert.equal(c.ahora[0].n, 2); assert.equal(c.ahora[0].urgente, true); assert.deepEqual(tipos(c.espera), ['SUPERVISION']);
  assert.deepEqual(tipos(cola(SUP).sup), ['RESPONDER']); assert.deepEqual(cola(BRU).ahora.map((t) => t.empresa), ['Empresa Dos']);
  // 2. Hace en GDE lo que ya puede: no queda lista, porque falta la respuesta.
  const cons = () => M.getEmpresa(db, { empresa_id: id }, ANA).consultas, fin = (i, d) => M.terminarFila(db, Object.assign({ fila_id: f(i).fila_id, version: f(i).version, hecho: 'Hecho', gestion_en: HOY, verificado: true }, d), ANA);
  mal(fin(1, { verificado: false }), /Vuelve a abrir/); mal(fin(2), /Primero decide/); assert.equal(bien(fin(1)).estado, 'POR_CONSULTAR');
  // 3. Un solo correo.
  const ids = cons().filter((x) => !x.interna).map((x) => x.consulta_id), interna = cons().find((x) => x.interna).consulta_id;
  veta(M.enviarCorreo(db, { empresa_id: id, consultas: ids }, BRU)); mal(M.enviarCorreo(db, { empresa_id: id, consultas: ids.concat(interna) }, ANA)); mal(M.enviarCorreo(db, { empresa_id: id }, ANA));
  assert.equal(cons().filter((x) => x.estado === 'ENVIADA').length, 0); bien(M.enviarCorreo(db, { empresa_id: id, consultas: ids }, ANA)); mal(M.enviarCorreo(db, { empresa_id: id, consultas: ids }, ANA));
  assert.deepEqual([f(1).estado, f(2).estado], ['ESPERANDO', 'ESPERANDO']); assert.deepEqual(tipos(cola().ahora), []); assert.deepEqual(tipos(cola().espera), ['RESPUESTA', 'SUPERVISION']);
  M._fijarReloj(() => Date.parse('2026-12-28T15:00:00Z')); assert.deepEqual(tipos(cola().ahora), ['INSISTIR']); bien(M.enviarCorreo(db, { empresa_id: id, consultas: ids, accion: 'INSISTIR' }, ANA)); assert.deepEqual(tipos(cola().ahora), []);
  // 4. Llega la respuesta de una; la otra sigue esperando.
  veta(M.responderCorreo(db, { empresa_id: id, respuestas: [{ id: ids[1], texto: 'x' }] }, BRU)); mal(M.responderCorreo(db, { empresa_id: id, respuestas: [{ id: ids[1], texto: ' ' }] }, ANA));
  bien(M.responderCorreo(db, { empresa_id: id, respuestas: [{ id: ids[0], texto: '' }, { id: ids[1], texto: 'Terminó el 15' }] }, ANA));
  assert.deepEqual(tipos(cola().ahora), ['DECIDIR']); assert.equal(f(1).estado, 'ESPERANDO');
  bien(M.moverConsulta(db, { consulta_id: interna, accion: 'RESPONDER', respuesta: 'Déjala' }, SUP)); assert.deepEqual(tipos(cola(SUP).sup), []); assert.deepEqual(tipos(cola().ahora), ['DECIDIR', 'DECIDIR']);
  bien(guarda(db, f(3), { est_gde: 'ACTIVO', chk: OKS, estado: 'CORRECTO' })); assert.equal(cons().find((x) => x.interna).estado, 'APLICADA', 'se aplica sola');
  // 5. Decide algo delicado: no se puede terminar sin permiso.
  bien(guarda(db, f(2), { hacer: 'Finiquitar', gestiones: ['FINIQUITAR'], estado: 'POR_HACER' })); assert.deepEqual(tipos(cola().ahora), []); assert.deepEqual(tipos(cola(SUP).sup), ['AUTORIZAR']);
  mal(fin(2), /no está autorizada/); bien(M.decidirFila(db, { fila_id: f(2).fila_id, accion: 'AUTORIZAR' }, SUP)); assert.equal(cola().ahora[0].autorizada, true);
  assert.equal(bien(fin(2)).por_aplicar, true, 'la respuesta todavía no se aplica'); assert.deepEqual(tipos(cola().ahora), ['DECIDIR']);
  bien(guarda(db, f(2), { gestiones: ['FINIQUITAR'], estado: 'POR_HACER' })); bien(M.decidirFila(db, { fila_id: f(2).fila_id, accion: 'AUTORIZAR' }, SUP));
  assert.equal(bien(fin(2, { respuesta_aplicada: true })).estado, 'HECHO'); assert.equal(f(2).est_gde, 'FINIQUITADO'); assert.equal(f(2).hecho, 'Hecho\nHecho');
  bien(M.responderCorreo(db, { empresa_id: id, respuestas: [{ id: ids[0], texto: 'Jornal' }] }, ANA)); assert.deepEqual(f(1).gestiones, []); bien(guarda(db, f(1), { gestiones: ['CORREGIR'], estado: 'POR_HACER' })); bien(fin(1, { respuesta_aplicada: true }));
  assert.equal(f(1).chk.sueldo, 'OK'); assert.equal(cons().every((x) => x.estado === 'APLICADA'), true);
  // 6. Muestra y cierre.
  assert.deepEqual(tipos(cola().espera), ['CIERRE']); assert.deepEqual(tipos(cola(SUP).sup), ['REVISAR']);
  [0, 1, 2].forEach((i) => bien(M.decidirFila(db, { fila_id: f(i).fila_id, accion: 'APROBAR' }, SUP))); assert.deepEqual(tipos(cola(SUP).sup), ['CERRAR']);
  bien(M.decidirEmpresa(db, { empresa_id: id, accion: 'CERRAR' }, SUP)); assert.deepEqual(cola(SUP).sup, []); mal(M.enviarCorreo(db, { empresa_id: id, consultas: ids }, ANA));
});

test('menú: el equipo tiene entrada propia y quien solo está ahí no ve el departamento', () => {
  const db = db_(), P = require('../logica/portal'), D2 = require('../logica/deptoPlataformas');
  assert.equal(D2.veDeptoPropio_(db, ANA), false); assert.equal(M.ve_(db, ANA), true); assert.equal(D2.veDeptoPropio_(db, JEFA), true); assert.equal(M.ve_(db, JEFA), false); assert.equal(typeof P.sesion, 'function');
});

test('día a día y respaldo', () => {
  const db = db_(), id = conFilas(db, [linea(11111111)]), f = filas(db, id)[0];
  bien(guarda(db, f, { estado: 'CORRECTO', est_gde: 'ACTIVO', chk: OKS })); bien(M.guardarDia(db, { texto: 'Sin trabas' }, ANA)); bien(M.guardarDia(db, { texto: 'Falta una' }, ANA));
  const d = M.getPanel(db, {}, SUP).dias.find((x) => x.usuario_email === ANA.email); assert.equal(d.revisadas, 1); assert.equal(d.asignadas, 1); assert.equal(d.nota, 'Falta una');
  assert.equal(M.getPanel(db, {}, BRU).dias.some((x) => x.usuario_email === ANA.email), false);
  const x = bien(M.exportar(db, { empresa_id: id }, SUP)); assert.equal(x.filas.length, 1); assert.equal(x.filas[0].length, x.cabecera.length);
});

test('carga inicial: vista previa, todo o nada y nunca dos veces', () => {
  const db = db_(), p = { rut: '15555555', dv: M.dvDe_(15555555), n: 'Iris', a1: 'Mora', fin: 'Indef', fq: 'Activo' };
  const q = { formato: 'migracion-trabajadores/1', revisado_por: 'Control', revisado_en: '2026-12-21T12:00:00Z', empresas: [{ nombre: 'Empresa Tres', responsable: 'Ana', asignada: HOY, limite: '2026-12-30', listado: '',
    filas: [{ ref: 'a', planilla: p, est_gde: 'ACTIVO', chk: OKS, estado: 'POR_CONSULTAR', hallazgo: 'x' }], consultas: [{ numero: 1, asunto: 'A', texto: 'B', prioridad: 'ALTA', filas: ['a'] }], fuera: [{ rut: '1-9', nombre: 'Z' }] }] };
  const r = bien(M.importar(db, { paquete: q }, SUP)); assert.deepEqual(r.responsables, ['Ana']);
  mal(M.importar(db, { paquete: q, confirmar: true }, SUP), /cada responsable/);
  const roto = JSON.parse(JSON.stringify(q)); roto.empresas[0].consultas[0].filas = ['zz'];
  mal(M.importar(db, { paquete: roto, responsables: { Ana: ANA.email }, confirmar: true }, SUP), /no existe/); assert.equal(emp(db, 'Empresa Tres'), undefined, 'no queda a medias');
  const h = bien(M.importar(db, { paquete: q, responsables: { Ana: ANA.email }, confirmar: true }, SUP)); assert.deepEqual([h.filas, h.consultas, h.fuera], [1, 1, 1]);
  mal(M.importar(db, { paquete: q, responsables: { Ana: ANA.email }, confirmar: true }, SUP), /Ya están/); mal(M.importar(db, { paquete: { a: 1 } }, SUP));
  assert.equal(M.getEmpresa(db, { empresa_id: emp(db, 'Empresa Tres').empresa_id }, ANA).filas[0].falta.length, 0);
});

test('orden: entre dos correos urgentes va primero el contrato que vence antes', () => {
  const { ordenar_, vence_ } = require('../logica/migracionTrabajadores.js');
  const filas = [{ fila_id: 'a', planilla: { fin: '2026-12-24' } }, { fila_id: 'b', planilla: { fin: 'Indef' } }];
  assert.equal(vence_([{ filas: ['a', 'b'], texto: '' }], filas), '2026-12-24');
  assert.equal(vence_([{ filas: [], texto: '¿Se renueva? Vence el 22-12-2026.' }], filas), '2026-12-22');
  assert.equal(vence_([{ filas: ['b'], texto: '' }], filas), '');
  const t = (empresa, vence) => ({ empresa, vence, urgente: true, orden: 1, limite: '2026-12-30' });
  assert.deepEqual(ordenar_([t('A', '2026-12-24'), t('J', '2026-12-22')]).map((x) => x.empresa), ['J', 'A']);
});
