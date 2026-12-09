'use strict';

// Módulo Plataformas, etapa 4: Hoy, checklist de módulos por cliente y reporte del mes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const T = require('../logica/plataformasTrabajo');
const R = require('../logica/plataformasReportes');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'PLAT_CAPACITACIONES', 'PLAT_ASISTENTES', 'PLAT_SOPORTE',
  'PLAT_MODULOS', 'PLAT_CHECKLIST', 'PLAT_TAREAS', 'PLAT_SESIONES', 'PLAT_RUTAS', 'PLAT_PRACTICAS', 'BIBLIOTECA_MATERIAL', 'BIBLIOTECA_CERTIFICADOS', 'BIBLIOTECA_ENVIOS',
  'CAT_CLIENTES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], rol: 'ADM' };
const CONI = { email: 'coni@homepymes.cl', emails: ['coni@homepymes.cl'], rol: 'DEV' };
const PIA = { email: 'pia@homepymes.cl', emails: ['pia@homepymes.cl'], rol: 'DEV' };
const GER = { email: 'gerente@homepymes.cl', emails: ['gerente@homepymes.cl'], rol: 'GERENCIA' };
const OTRO = { email: 'otro@homepymes.cl', emails: ['otro@homepymes.cl'], rol: 'DEV' };
const hoy = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dias = (n) => new Date(Date.parse(hoy() + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm1', codigo: 'GDE-R1', empresa: 'GDE', titulo: 'Reclutamiento', estado: 'VIGENTE', activa: true });
  P.guardarEquipo(db, { usuario_email: CONI.email, nombre: 'Coni', rol: 'ENCARGADA' }, ADM);
  P.guardarEquipo(db, { usuario_email: PIA.email, nombre: 'Pía', rol: 'PRACTICANTE' }, ADM);
  const a = P.guardarCliente(db, { nombre: 'Constructora Andes SpA', rut: '76.546.752-7', plataformas: ['GDE'] }, ADM).cliente;
  const b = P.guardarCliente(db, { nombre: 'Agrícola Robles', plataformas: ['GDE', 'GI'] }, ADM).cliente;
  return { db, a: a.cliente_id, b: b.cliente_id };
}

test('acceso: fuera del equipo no entra; gerencia ve pero no marca; solo la encargada cambia la lista de módulos', () => {
  const { db, a } = db_();
  assert.equal(R.getHoy(db, {}, OTRO)._forbidden, true);
  assert.equal(R.getChecklist(db, {}, OTRO)._forbidden, true);
  assert.equal(R.getReporte(db, {}, OTRO)._forbidden, true);
  const chk = R.getChecklist(db, {}, GER);
  assert.equal(chk.acceso.edita, false);
  assert.equal(R.guardarChecklist(db, { cliente_id: a, modulo_id: chk.modulos[0].modulo_id, estado: 'PROBADO' }, GER)._forbidden, true);
  assert.equal(R.guardarModulos(db, { plataforma: 'GDE', modulos: ['X'] }, PIA)._forbidden, true);
  assert.equal(R.getChecklist(db, {}, CONI).acceso.evalua, true);
  assert.equal(R.getChecklist(db, {}, PIA).acceso.evalua, false);
});

test('checklist: siembra la propuesta una vez, marca, exige nota en falla y calcula el % de uso', () => {
  const { db, a, b } = db_();
  let chk = R.getChecklist(db, {}, CONI);
  const gde = chk.modulos.filter((m) => m.plataforma === 'GDE');
  assert.equal(gde.length, R.MODULOS_BASE.GDE.length);
  R.getChecklist(db, {}, CONI);
  assert.equal(R.getChecklist(db, {}, CONI).modulos.length, chk.modulos.length, 'no se siembra dos veces');

  const m = gde[0].modulo_id;
  assert.equal(R.guardarChecklist(db, { cliente_id: 'x', modulo_id: m, estado: 'PROBADO' }, PIA)._validationError, true);
  assert.equal(R.guardarChecklist(db, { cliente_id: a, modulo_id: m, estado: 'RARO' }, PIA)._validationError, true);
  assert.equal(R.guardarChecklist(db, { cliente_id: a, modulo_id: m, estado: 'FALLA', nota: '' }, PIA)._validationError, true, 'falla sin explicar');
  assert.equal(R.guardarChecklist(db, { cliente_id: a, modulo_id: m, estado: 'PROBADO' }, PIA).ok, true);
  assert.equal(R.guardarChecklist(db, { cliente_id: b, modulo_id: m, estado: 'NO_USA' }, PIA).ok, true);
  assert.equal(R.guardarChecklist(db, { cliente_id: a, modulo_id: gde[1].modulo_id, estado: 'FALLA', nota: 'No carga el PDF' }, PIA).ok, true);
  chk = R.getChecklist(db, {}, CONI);
  const u0 = chk.uso.find((u) => u.modulo_id === m);
  assert.deepEqual([u0.clientes, u0.cuentan, u0.probados, u0.no_usa, u0.pct], [2, 1, 1, 1, 100], '«no lo usa» no cuenta en el %');
  const u1 = chk.uso.find((u) => u.modulo_id === gde[1].modulo_id);
  assert.deepEqual([u1.fallas, u1.pct], [1, 0]);
  // Cambiar de nuevo la marca actualiza la misma fila.
  R.guardarChecklist(db, { cliente_id: a, modulo_id: m, estado: 'SIN_PROBAR' }, PIA);
  assert.equal(R.getChecklist(db, {}, CONI).marcas.filter((x) => x.cliente_id === a && x.modulo_id === m).length, 1);
  assert.equal(R.getHoy(db, {}, CONI).fallas_abiertas, 1);
});

test('módulos: la encargada edita la lista; lo que saca se desactiva y sale del checklist', () => {
  const { db, a } = db_();
  const antes = R.getChecklist(db, {}, CONI).modulos.filter((m) => m.plataforma === 'GI');
  R.guardarChecklist(db, { cliente_id: a, modulo_id: antes[0].modulo_id, estado: 'PROBADO' }, CONI);
  assert.equal(R.guardarModulos(db, { plataforma: 'NADA', modulos: ['X'] }, CONI)._validationError, true);
  const r = R.guardarModulos(db, { plataforma: 'GI', modulos: ['Charla AST', 'Nuevo módulo', 'nuevo MÓDULO'] }, CONI);
  assert.deepEqual(r.modulos.map((m) => m.nombre), ['Charla AST', 'Nuevo módulo']);
  const despues = R.getChecklist(db, {}, CONI);
  assert.equal(despues.marcas.some((x) => x.modulo_id === antes[0].modulo_id), false, 'la marca del módulo sacado ya no se muestra');
  assert.equal(despues.modulos.find((m) => m.nombre === 'Charla AST').modulo_id, antes.find((m) => m.nombre === 'Charla AST').modulo_id, 'conserva el id');
  // Plataforma sin propuesta: parte vacía y se llena.
  assert.equal(R.guardarModulos(db, { plataforma: 'TASKY', modulos: ['Tareas', 'Calendario'] }, ADM).modulos.length, 2);
});

test('Hoy: capacitaciones de hoy, de la semana y sin cerrar; consultas pendientes y tareas', () => {
  const { db, a } = db_();
  T.guardarCapacitacion(db, { cliente_id: a, fecha: hoy(), hora: '15:00', plataforma: 'GDE', tema: 'Hoy tarde', capacitador_email: CONI.email }, CONI);
  T.guardarCapacitacion(db, { cliente_id: a, fecha: hoy(), hora: '09:00', plataforma: 'GDE', tema: 'Hoy temprano', capacitador_email: PIA.email }, CONI);
  T.guardarCapacitacion(db, { cliente_id: a, fecha: dias(3), plataforma: 'GDE', tema: 'En tres días' }, CONI);
  T.guardarCapacitacion(db, { cliente_id: a, fecha: dias(20), plataforma: 'GDE', tema: 'Lejos' }, CONI);
  T.guardarCapacitacion(db, { cliente_id: a, fecha: dias(-2), plataforma: 'GDE', tema: 'Pasó sin cerrar' }, CONI);
  T.guardarSoporte(db, { cliente_id: a, plataforma: 'GDE', tema: 'Pendiente mía', estado: 'PENDIENTE', atendido_por: PIA.email }, CONI);
  T.guardarSoporte(db, { cliente_id: a, plataforma: 'GDE', tema: 'Resuelta', estado: 'RESUELTO' }, CONI);
  agregarFila_(db, 'PLAT_TAREAS', { tarea_id: 't1', usuario_email: PIA.email, titulo: 'Ver tutorial', estado: 'PENDIENTE', fecha_limite: dias(1), activo: true });
  agregarFila_(db, 'PLAT_TAREAS', { tarea_id: 't2', usuario_email: PIA.email, titulo: 'Entregada', estado: 'ENTREGADA', activo: true });
  const h = R.getHoy(db, {}, PIA);
  assert.deepEqual(h.capacitaciones_hoy.map((c) => c.tema), ['Hoy temprano', 'Hoy tarde']);
  assert.equal(h.capacitaciones_hoy[0].mia, true);
  assert.deepEqual(h.capacitaciones_semana.map((c) => c.tema), ['En tres días']);
  assert.deepEqual(h.sin_cerrar.map((c) => c.tema), ['Pasó sin cerrar']);
  assert.deepEqual(h.soporte_pendiente.map((s) => [s.tema, s.mia]), [['Pendiente mía', true]]);
  assert.deepEqual(h.tareas.map((t) => t.titulo), ['Ver tutorial'], 'la practicante ve sus pendientes');
  assert.deepEqual(R.getHoy(db, {}, CONI).tareas.map((t) => t.titulo), ['Entregada'], 'la encargada ve lo entregado por revisar');
  assert.equal(h.traspaso.total, 2);
});

test('reporte del mes: por encargado, por plataforma, traspasados y material enviado', () => {
  const { db, a, b } = db_();
  const r1 = T.guardarCapacitacion(db, { cliente_id: a, fecha: hoy(), plataforma: 'GDE', tema: 'Ingreso', estado: 'REALIZADA', capacitador_email: CONI.email,
    asistentes: [{ nombre: 'Ana' }, { nombre: 'Beto' }, { nombre: 'Caro', asistio: false }] }, CONI);
  assert.equal(r1.cliente_capacitado, true);
  T.guardarCapacitacion(db, { cliente_id: b, fecha: hoy(), plataforma: 'GI', tema: 'Programada', capacitador_email: CONI.email }, CONI);
  T.guardarSoporte(db, { cliente_id: b, plataforma: 'GI', tema: 'Ticket', ticket: '45', atendido_por: PIA.email, materiales: ['GDE-R1'] }, CONI);
  T.guardarSoporte(db, { cliente_id: b, plataforma: 'GDE', tema: 'Otra', atendido_por: PIA.email, estado: 'PENDIENTE' }, CONI);
  agregarFila_(db, 'BIBLIOTECA_ENVIOS', { envio_id: 'e1', codigo: 'GDE-R1', usuario_email: CONI.email, fecha: new Date().toISOString() });
  agregarFila_(db, 'BIBLIOTECA_ENVIOS', { envio_id: 'e2', codigo: 'GDE-R1', usuario_email: OTRO.email, fecha: new Date().toISOString() });
  const rep = R.getReporte(db, {}, GER);
  const coni = rep.encargados.find((p) => p.email === CONI.email);
  const pia = rep.encargados.find((p) => p.email === PIA.email);
  assert.deepEqual([coni.capacitaciones, coni.personas_capacitadas, coni.clientes_capacitados, coni.traspasados, coni.material_enviado], [1, 2, 1, 1, 1]);
  assert.deepEqual([pia.consultas, pia.consultas_pendientes, pia.material_enviado], [2, 1, 1]);
  assert.equal(rep.encargados.some((p) => p.email === OTRO.email), false, 'lo enviado por alguien fuera del equipo no cuenta');
  assert.equal(rep.total.capacitaciones, 1);
  assert.deepEqual(rep.mas_consultas, [{ cliente: 'Agrícola Robles', consultas: 2 }]);
  const gi = rep.por_plataforma.find((p) => p.id === 'GI');
  assert.deepEqual([gi.clientes, gi.capacitaciones, gi.consultas], [1, 0, 1]);
  assert.equal(rep.avance.semanas.length, 12);
  assert.equal(rep.avance.semanas[11].acumulado, 1);
  assert.ok(rep.uso_modulos.length > 0);
  // Otro mes: vacío.
  assert.equal(R.getReporte(db, { mes: '2020-01' }, GER).total.capacitaciones || 0, 0);
});

test('router: las acciones de la etapa 4 existen', () => {
  ['getHoyPlataformas', 'getChecklistPlataformas', 'guardarChecklistPlataformas', 'guardarModulosPlataformas', 'getReportePlataformas']
    .forEach((n) => assert.equal(typeof ACCIONES[n], 'function', n));
});

test('cierre: envío ligado al cliente, actividad en la ficha y uso por cliente en el reporte', () => {
  const { db, a, b } = db_();
  const B = require('../logica/biblioteca');
  const EQ = require('../logica/plataformasEquipo');
  // El envío calza con el cliente por nombre (sin forma jurídica ni mayúsculas) o por id.
  assert.equal(B.registrarEnvio(db, { material_id: 'm1', canal: 'whatsapp', destinatario: 'constructora andes' }, ADM).registrado, true);
  B.registrarEnvio(db, { material_id: 'm1', canal: 'link', destinatario: 'alguien más', cliente_id: b }, ADM);
  B.registrarEnvio(db, { material_id: 'm1', canal: 'link', destinatario: 'Nadie conocido' }, ADM);
  const envs = require('../db/sqliteRepo').leerFilas_(db, 'BIBLIOTECA_ENVIOS', COLUMNAS.BIBLIOTECA_ENVIOS);
  assert.deepEqual(envs.map((e) => e.cliente_id), [a, b, '']);
  assert.deepEqual(B.getBiblioteca(db, {}, CONI).clientes_plataformas.map((c) => c.nombre).sort(), ['Agrícola Robles', 'Constructora Andes SpA']);
  assert.deepEqual(B.getBiblioteca(db, {}, OTRO).clientes_plataformas, [], 'fuera del módulo no ve los clientes');
  T.guardarCapacitacion(db, { cliente_id: a, fecha: hoy(), plataforma: 'GDE', tema: 'Ingreso', estado: 'REALIZADA', asistentes: [{ nombre: 'Ana' }] }, CONI);
  T.guardarSoporte(db, { cliente_id: a, plataforma: 'GDE', tema: 'Duda', materiales: ['GDE-R1'] }, CONI);
  const act = P.getHistorialCliente(db, { cliente_id: a }, CONI).actividad;
  assert.deepEqual([act.capacitaciones, act.consultas, act.envios], [1, 1, 1]);
  assert.deepEqual(act.items.map((i) => i.tipo).sort(), ['capacitacion', 'envio', 'soporte']);
  // Uso por cliente.
  const chk = R.getChecklist(db, {}, CONI);
  const gde = chk.modulos.filter((m) => m.plataforma === 'GDE');
  R.guardarChecklist(db, { cliente_id: a, modulo_id: gde[0].modulo_id, estado: 'PROBADO' }, CONI);
  R.guardarChecklist(db, { cliente_id: a, modulo_id: gde[1].modulo_id, estado: 'NO_USA' }, CONI);
  const pc = R.getReporte(db, {}, GER).por_cliente.find((c) => c.cliente_id === a);
  assert.deepEqual([pc.modulos, pc.probados, pc.capacitaciones, pc.consultas_mes, pc.envios_mes], [gde.length - 1, 1, 1, 1, 2]);
  // Hoy muestra las sesiones internas de la semana.
  assert.equal(EQ.guardarSesion(db, { usuario_email: PIA.email, fecha: dias(2), tema: 'GDE: ingreso', plataforma: 'GDE' }, CONI).ok, true);
  assert.deepEqual(R.getHoy(db, {}, PIA).sesiones.map((s) => [s.tema, s.mia]), [['GDE: ingreso', true]]);
});

// Plantilla 3.0 (2026-12-09): en Hoy cada total trae sus partes, y las partes suman el total.
test('Hoy 3.0: clientes por etapa, pedidos y habilitaciones suman su total; fuera del equipo no ve pedidos', () => {
  const { db, a, b } = db_();
  ['PLAT_PEDIDOS', 'PLAT_PEDIDOS_HIST', 'PLAT_PEDIDO_TIPOS', 'PLAT_HABILITACIONES', 'NOTIFICACIONES_APP'].forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  P.guardarCliente(db, { cliente_id: b, estado: 'CAPACITADO' }, ADM);
  P.guardarCliente(db, { nombre: 'Servicios Sur Ltda.', estado: 'NO_APLICA' }, ADM);
  const ahora = Date.now(), iso = (ms) => new Date(ms).toISOString();
  const ped = (id, estado, vence, quien) => agregarFila_(db, 'PLAT_PEDIDOS', { pedido_id: id, numero: id, tipo: 'CONSULTA', titulo: 'Pedido ' + id, cliente_nombre: 'Constructora Andes SpA',
    plataforma: 'GDE', solicitante_email: OTRO.email, responsable_email: quien || '', estado, primera_respuesta_en: iso(ahora - 50 * 3600e3), vence_cierre: iso(vence),
    reloj_desde: iso(ahora - 60 * 3600e3), creado_en: iso(ahora - 60 * 3600e3), activo: true });
  ped('A', 'EN_CURSO', ahora - 30 * 3600e3, CONI.email);
  ped('B', 'ASIGNADO', ahora + 6 * 864e5, PIA.email);
  ped('C', 'ESPERANDO', ahora + 6 * 864e5, PIA.email);
  ped('D', 'RECIBIDO', ahora + 6 * 864e5);
  ped('E', 'CERRADO', ahora - 30 * 3600e3, CONI.email);
  agregarFila_(db, 'PLAT_HABILITACIONES', { hab_id: 'h1', usuario_email: CONI.email, plataforma: 'GDE', nivel: 'FORMADORA', activo: true });
  agregarFila_(db, 'PLAT_HABILITACIONES', { hab_id: 'h2', usuario_email: PIA.email, plataforma: 'GDE', nivel: 'FORMACION', activo: true });
  agregarFila_(db, 'PLAT_HABILITACIONES', { hab_id: 'h3', usuario_email: PIA.email, plataforma: 'GI', nivel: '', activo: true });
  agregarFila_(db, 'PLAT_HABILITACIONES', { hab_id: 'h4', usuario_email: 'ya-no-esta@homepymes.cl', plataforma: 'GI', nivel: 'HABILITADA', activo: true });

  const h = R.getHoy(db, {}, CONI);
  const suma = (l) => l.reduce((s, x) => s + x, 0);
  assert.equal(suma(h.por_estado.map((e) => e.n)), h.traspaso.total, 'las etapas suman el total (sin «no aplica»)');
  assert.equal(h.traspaso.total, 2);
  assert.equal(h.pedidos.total, 4, 'el cerrado no cuenta');
  assert.equal(h.pedidos.atrasados + h.pedidos.hoy + h.pedidos.en_plazo + h.pedidos.detenidos, h.pedidos.total);
  assert.deepEqual([h.pedidos.atrasados, h.pedidos.detenidos, h.pedidos.sin_asignar], [1, 1, 1]);
  assert.equal(suma(h.pedidos.por_persona.map((p) => p.abiertos)) + h.pedidos.sin_asignar, h.pedidos.total);
  assert.equal(h.pedidos.urgentes[0].pedido_id, 'A', 'lo atrasado va primero');
  assert.deepEqual(h.habilitaciones, { total: 3, habilitadas: 1, formacion: 1, sin_nivel: 1 }, 'solo el equipo activo; formadora cuenta como habilitada');
  assert.ok(R.getHoy(db, {}, GER).pedidos, 'gerencia ve el resumen');
  assert.equal(require('../logica/plataformasPedidos').resumenHoy_(db, OTRO), null, 'fuera del equipo no hay resumen de pedidos');
  void a;
});
