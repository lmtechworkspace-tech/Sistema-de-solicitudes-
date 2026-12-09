'use strict';

// Plataformas 2.0, etapa 1: pedidos al departamento (cualquiera pide, el equipo trabaja,
// plazos en horario hábil que se detienen, revisión de lo que resuelve el practicante).
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const D = require('../logica/plataformasPedidos');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'PLAT_PEDIDOS', 'PLAT_PEDIDOS_HIST', 'PLAT_PEDIDO_TIPOS',
  'NOTIFICACIONES_APP', 'BIBLIOTECA_MATERIAL', 'BIBLIOTECA_CERTIFICADOS', 'CAT_CLIENTES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const yo = (email, rol) => ({ email, emails: [email], rol: rol || 'DEV' });
const ADM = yo('admin@homepymes.cl', 'ADM');
const ENC = yo('encargada@homepymes.cl');
const OPE = yo('operativo@homepymes.cl');
const PRA = yo('practicante@homepymes.cl');
const GER = yo('gerente@homepymes.cl', 'GERENCIA');
const OTRO = yo('comercial@homepymes.cl');

// Miércoles 09-12-2026 10:00 en Chile (UTC-3).
const MIE_10 = Date.parse('2026-12-09T13:00:00Z');
let ahora = MIE_10;
const avanzarHoras = (h) => { ahora = D._sumarHabiles(ahora, h); };

function db_() {
  ahora = MIE_10;
  D._fijarReloj(() => ahora);
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  P.guardarEquipo(db, { usuario_email: ENC.email, nombre: 'Daniela Soto', rol: 'ENCARGADA' }, ADM);
  P.guardarEquipo(db, { usuario_email: OPE.email, nombre: 'Paula R.', rol: 'APOYO' }, ADM);
  P.guardarEquipo(db, { usuario_email: PRA.email, nombre: 'Ignacio M.', rol: 'PRACTICANTE' }, ADM);
  const c = P.guardarCliente(db, { nombre: 'Constructora Andes SpA', rut: '76.546.752-7' }, ADM).cliente;
  return { db, cliente: c.cliente_id };
}
const consulta = (cliente, extra) => Object.assign({ tipo: 'CONSULTA', titulo: 'No puede subir la planilla', cliente_id: cliente, plataforma: 'GDE', detalle: 'Se traba al subir' }, extra || {});
const avisos = (db, email) => leerFilas_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP).filter((n) => n.destinatario_email === email);

test('horario hábil: lunes a viernes de 9 a 18, el fin de semana no cuenta', () => {
  const iso = (ms) => new Date(ms).toISOString();
  assert.equal(iso(D._sumarHabiles(MIE_10, 4)), '2026-12-09T17:00:00.000Z', 'miércoles 14:00');
  assert.equal(iso(D._sumarHabiles(MIE_10, 9)), '2026-12-10T13:00:00.000Z', 'jueves 10:00');
  const vie17 = Date.parse('2026-12-11T20:00:00Z');
  assert.equal(iso(D._sumarHabiles(vie17, 2)), '2026-12-14T13:00:00.000Z', 'viernes 17:00 + 2 h = lunes 10:00');
  const sab = Date.parse('2026-12-12T15:00:00Z');
  assert.equal(iso(D._sumarHabiles(sab, 1)), '2026-12-14T13:00:00.000Z', 'desde el sábado parte el lunes 9:00');
  assert.equal(D._habilesEntre(vie17, Date.parse('2026-12-14T13:00:00Z')), 2);
});

test('cualquier persona pide; sin cliente o sin plataforma no se puede; queda sin asignar y avisa a la encargada', () => {
  const { db, cliente } = db_();
  assert.equal(D.crearPedido(db, consulta(cliente), null)._forbidden, true);
  assert.equal(D.crearPedido(db, consulta('', { cliente_id: '' }), OTRO)._validationError, true, 'sin cliente');
  assert.equal(D.crearPedido(db, consulta(cliente, { plataforma: '' }), OTRO)._validationError, true, 'sin plataforma');
  assert.equal(D.crearPedido(db, consulta(cliente, { titulo: '' }), OTRO)._validationError, true, 'sin título');
  assert.equal(D.crearPedido(db, { tipo: 'NADA', titulo: 'x' }, OTRO)._validationError, true);
  assert.equal(D.crearPedido(db, { tipo: 'FALLA', titulo: 'Reporte en blanco', cliente_id: cliente, plataforma: 'GDE' }, OTRO)._validationError, true, 'falla sin «desde cuándo»');
  const r = D.crearPedido(db, consulta(cliente), OTRO);
  assert.equal(r.ok, true);
  assert.equal(r.numero, 'PL-0001');
  assert.equal(r.estado, 'RECIBIDO');
  assert.equal(r.vence_respuesta, '2026-12-09T17:00:00.000Z', 'consulta: primera respuesta en 4 h hábiles');
  assert.equal(D.crearPedido(db, consulta(cliente), OTRO).numero, 'PL-0002');
  assert.equal(avisos(db, ENC.email).length, 2, 'la encargada se entera de lo sin asignar');
  // Quien pidió lo ve en Mis pedidos; no tiene bandeja.
  const suyo = D.getPedidos(db, {}, OTRO);
  assert.equal(suyo.acceso.bandeja, false);
  assert.equal(suyo.bandeja.length, 0);
  assert.equal(suyo.mios.length, 2);
  assert.equal(suyo.mios[0].cliente, 'Constructora Andes SpA');
  // El equipo lo ve en la bandeja.
  assert.equal(D.getPedidos(db, {}, OPE).bandeja.length, 2);
});

test('registrar por un cliente: solo el equipo, con canal y contacto; no aparece en Mis pedidos de nadie', () => {
  const { db, cliente } = db_();
  assert.equal(D.crearPedido(db, consulta(cliente, { por_cliente: true, canal: 'WHATSAPP', contacto: 'Juan' }), OTRO)._forbidden, true);
  assert.equal(D.crearPedido(db, consulta(cliente, { por_cliente: true, contacto: 'Juan' }), OPE)._validationError, true, 'sin canal');
  assert.equal(D.crearPedido(db, consulta(cliente, { por_cliente: true, canal: 'WHATSAPP' }), OPE)._validationError, true, 'sin contacto');
  const r = D.crearPedido(db, consulta(cliente, { por_cliente: true, canal: 'WHATSAPP', contacto: 'Juan Pérez +56 9 1234 5678' }), OPE);
  assert.equal(r.ok, true);
  const x = D.getPedidos(db, {}, OPE);
  assert.equal(x.mios.length, 0);
  const p = x.bandeja[0];
  assert.equal(p.por_cliente, true);
  assert.equal(p.registrado_por_nombre, 'Paula R.');
  assert.match(p.historia[0].texto, /WhatsApp/);
  assert.equal(x.semana.origen.WHATSAPP, 1);
});

test('tipos y plazos: solo la encargada; el tipo con responsable llega asignado y le avisa', () => {
  const { db, cliente } = db_();
  assert.equal(D.guardarTipo(db, { tipo_id: 'CONSULTA', horas_respuesta: 4, horas_cierre: 9, responsable_email: OPE.email }, OPE)._forbidden, true);
  assert.equal(D.guardarTipo(db, { tipo_id: 'CONSULTA', horas_respuesta: 0 }, ENC)._validationError, true);
  assert.equal(D.guardarTipo(db, { tipo_id: 'CONSULTA', horas_respuesta: 9, horas_cierre: 4 }, ENC)._validationError, true, 'cierre antes que respuesta');
  assert.equal(D.guardarTipo(db, { tipo_id: 'CONSULTA', horas_respuesta: 4, responsable_email: OTRO.email }, ENC)._validationError, true, 'no es del equipo');
  const g = D.guardarTipo(db, { tipo_id: 'CONSULTA', horas_respuesta: 2, horas_cierre: '', responsable_email: OPE.email }, ENC);
  const t = g.tipos.find((x) => x.id === 'CONSULTA');
  assert.equal(t.respuesta, 2);
  assert.equal(t.cierre, null, 'sin plazo de cierre');
  const r = D.crearPedido(db, consulta(cliente), OTRO);
  assert.equal(r.estado, 'ASIGNADO');
  assert.equal(r.responsable, 'Paula R.');
  assert.equal(avisos(db, OPE.email).length, 1);
  assert.equal(D.guardarTipo(db, { tipo_id: 'OTRO', horas_respuesta: 9, activo: false }, ENC).ok, true);
  assert.equal(D.crearPedido(db, { tipo: 'OTRO', titulo: 'x' }, OTRO)._validationError, true, 'tipo inactivo');
});

test('quién hace qué: tomar, asignar y la revisión del practicante', () => {
  const { db, cliente } = db_();
  const id = D.crearPedido(db, consulta(cliente), OTRO).pedido_id;
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'tomar' }, PRA)._forbidden, true, 'el practicante no toma');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'tomar' }, GER)._forbidden, true, 'gerencia solo mira');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'asignar', responsable_email: PRA.email }, OPE)._forbidden, true, 'solo la encargada asigna');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'asignar', responsable_email: OTRO.email }, ENC)._validationError, true);
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'asignar', responsable_email: PRA.email }, ENC).estado, 'ASIGNADO');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'resolver' }, OPE)._forbidden, true, 'no es suyo');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'paso', indice: 0, hecho: true }, PRA).estado, 'EN_CURSO');
  let p = D.getPedidos(db, {}, PRA).bandeja[0];
  assert.equal(p.pasos[0].hecho, true);
  assert.ok(p.primera_respuesta_en, 'marcar un paso cuenta como primera respuesta');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'resolver', texto: 'Le envié la cápsula GDE-R1' }, PRA).estado, 'POR_REVISAR');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'visto_bueno' }, OPE)._forbidden, true);
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'corregir' }, ENC)._validationError, true, 'sin decir qué corregir');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'corregir', texto: 'Agrega el enlace corto' }, ENC).estado, 'EN_CURSO');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'resolver' }, PRA).estado, 'POR_REVISAR');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'visto_bueno' }, ENC).estado, 'RESUELTO');
  assert.ok(avisos(db, OTRO.email).some((n) => /resuelto/.test(n.titulo)), 'quien pidió se entera');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'confirmar' }, OPE)._forbidden, true);
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'confirmar' }, OTRO).estado, 'CERRADO');
  p = D.getPedidos(db, {}, OTRO).mios[0];
  assert.equal(p.revisado, true);
  assert.deepEqual(p.historia.map((h) => h.accion), ['CREADO', 'ASIGNAR', 'PASO', 'RESOLVER', 'CORREGIR', 'RESOLVER', 'VISTO_BUENO', 'CONFIRMAR']);
  // El practicante ve solo lo suyo; el operativo resuelve sin revisión.
  const id2 = D.crearPedido(db, consulta(cliente), OTRO).pedido_id;
  assert.equal(D.getPedidos(db, {}, PRA).bandeja.length, 1);
  assert.equal(D.accionPedido(db, { pedido_id: id2, accion: 'tomar' }, OPE).estado, 'EN_CURSO');
  assert.equal(D.accionPedido(db, { pedido_id: id2, accion: 'resolver' }, OPE).estado, 'RESUELTO');
  assert.equal(D.accionPedido(db, { pedido_id: id2, accion: 'reabrir' }, OTRO)._validationError, true, 'sin decir qué no quedó bien');
  assert.equal(D.accionPedido(db, { pedido_id: id2, accion: 'reabrir', texto: 'Sigue sin subir' }, OTRO).estado, 'EN_CURSO');
});

test('el plazo se detiene esperando al cliente y escalado, y vence si nadie responde', () => {
  const { db, cliente } = db_();
  const id = D.crearPedido(db, { tipo: 'ACCESOS', titulo: 'Alta de 3 usuarios', cliente_id: cliente, plataforma: 'HPD', campos: { que: 'Crear', personas: 'Ana, Beto, Caro' } }, OTRO).pedido_id;
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'tomar' }, OPE).estado, 'EN_CURSO');
  const antes = D.getPedidos(db, {}, OPE).bandeja[0].vence_cierre;
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'esperar' }, OPE)._validationError, true, 'sin pregunta');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'esperar', texto: '¿Qué perfil tiene cada uno?' }, OPE).estado, 'ESPERANDO');
  assert.ok(avisos(db, OTRO.email).some((n) => /preguntan/.test(n.titulo)));
  assert.equal(D.getPedidos(db, {}, OPE).bandeja[0].plazo.tono, 'gris');
  avanzarHoras(9); // un día hábil esperando
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'responder', texto: 'Los tres de bodega' }, OPE)._forbidden, true, 'responde quien pidió');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'responder', texto: 'Los tres de bodega' }, OTRO).estado, 'EN_CURSO');
  const despues = D.getPedidos(db, {}, OPE).bandeja[0].vence_cierre;
  assert.equal(D._habilesEntre(Date.parse(antes), Date.parse(despues)), 9, 'el cierre se corrió lo que estuvo detenido');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'escalar' }, OPE)._validationError, true, 'sin n.º de solicitud');
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'escalar', solicitud_ref: 'SOL-2026-0412' }, OPE).estado, 'ESCALADO');
  assert.match(D.getPedidos(db, {}, OPE).bandeja[0].plazo.texto, /escalado/);
  assert.equal(D.accionPedido(db, { pedido_id: id, accion: 'reanudar', texto: 'Ya se arregló' }, OPE).estado, 'EN_CURSO');
  // Una consulta que nadie responde en 4 h hábiles queda vencida.
  const id2 = D.crearPedido(db, consulta(cliente), OTRO).pedido_id;
  avanzarHoras(5);
  const v = D.getPedidos(db, {}, ENC).bandeja.find((p) => p.pedido_id === id2);
  assert.equal(v.plazo.tono, 'er');
  assert.match(v.plazo.texto, /Vencido hace 1 h/);
  assert.equal(D.getPedidos(db, {}, ENC).bandeja[0].pedido_id, id2, 'lo vencido va primero');
  assert.deepEqual(D.contadores_(db, ENC), { sin_asignar: 1, vencidos: 1, por_revisar: 0 });
  assert.equal(D.contadores_(db, OTRO), null);
});

test('cancelar pide motivo; quien pidió solo cancela lo que nadie ha tomado; resuelto se cierra solo a los 3 días', () => {
  const { db, cliente } = db_();
  const a = D.crearPedido(db, consulta(cliente), OTRO).pedido_id;
  assert.equal(D.accionPedido(db, { pedido_id: a, accion: 'cancelar' }, OTRO)._validationError, true);
  assert.equal(D.accionPedido(db, { pedido_id: a, accion: 'cancelar', texto: 'Ya lo resolví' }, OTRO).estado, 'CANCELADO');
  const b = D.crearPedido(db, consulta(cliente), OTRO).pedido_id;
  D.accionPedido(db, { pedido_id: b, accion: 'tomar' }, OPE);
  assert.equal(D.accionPedido(db, { pedido_id: b, accion: 'cancelar', texto: 'x' }, OTRO)._forbidden, true);
  assert.equal(D.accionPedido(db, { pedido_id: b, accion: 'cancelar', texto: 'x' }, OPE)._forbidden, true);
  D.accionPedido(db, { pedido_id: b, accion: 'resolver' }, OPE);
  avanzarHoras(26);
  assert.equal(D.getPedidos(db, {}, OTRO).mios.find((p) => p.pedido_id === b).estado, 'RESUELTO');
  avanzarHoras(2);
  const p = D.getPedidos(db, {}, OTRO).mios.find((x) => x.pedido_id === b);
  assert.equal(p.estado, 'CERRADO');
  assert.match(p.historia[p.historia.length - 1].texto, /solo/);
});

test('demo: el cierre es la fecha de la demo; gerencia ve la bandeja sin editar', () => {
  const { db } = db_();
  assert.equal(D.crearPedido(db, { tipo: 'DEMO', titulo: 'Demo agrícola', plataforma: 'GI', campos: { fecha_demo: '2026-12-15' } }, OTRO)._validationError, true, 'sin cliente');
  const r = D.crearPedido(db, { tipo: 'DEMO', titulo: 'Demo agrícola', cliente_nombre: 'Agrícola Los Robles S.A.', plataforma: 'GI', campos: { fecha_demo: '2026-12-15' } }, OTRO);
  assert.equal(r.vence_cierre, '2026-12-15T12:00:00.000Z');
  const g = D.getPedidos(db, {}, GER);
  assert.equal(g.acceso.rol, 'GERENCIA');
  assert.equal(g.acceso.edita, false);
  assert.equal(g.bandeja.length, 1);
  assert.equal(D.getPedidos(db, {}, ADM).acceso.encarga, true, 'quien administra actúa como encargada');
});

test('el router expone las acciones de pedidos', () => {
  ['getPedidosPlataformas', 'crearPedidoPlataformas', 'accionPedidoPlataformas', 'guardarTipoPedidoPlataformas']
    .forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});
