'use strict';

/**
 * finanzasRobotBci.js — «Traer del BCI» en Finanzas › Subir archivos (03-11-2026).
 *
 * Le pide al robot del PC de la oficina (controlInternoRobot.js + robotBci.js) las cartolas de un mes del BCI Pyme.
 * Lo que vuelve son los mismos Excel que hoy se descargan a mano, y la pantalla los pasa por el cuadro «Subir un
 * archivo» de siempre: se revisa cada cartola y se importa con su botón. Nada entra solo.
 *
 * Quién: quien está en la bóveda y puede REGISTRAR (igual que importar una cartola). Queda en la bitácora de Finanzas
 * quién pidió qué mes y cómo terminó; nunca la clave del banco (si la escribieron, se trata como la Clave Tributaria
 * del robot TGR: viaja con el pedido y se borra apenas el PC la toma).
 */

const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const RB = require('./controlInternoRobot');
const Traidos = require('./finanzasTraidos');
const { errorValidacion } = require('./errores');

const email_ = (contexto) => String((contexto && contexto.email) || '').toLowerCase();

/** ¿Está el robot de la oficina conectado y sabe traer cartolas? */
const general = B.conBoveda('', function (db) {
  return RB.generalBanco_(db);
});

/** Pide las cartolas de un mes. data: { periodo: 'AAAA-MM', rut?, rut_empresa?, clave? } (sin clave: alguien entra a mano en el PC). */
const iniciar = B.conBoveda('', function (db, data, contexto, x) {
  const d = data || {};
  const e_ = Base.exigir_(contexto, 'REGISTRAR');
  if (e_) { d.clave = ''; return e_; }
  const pedido = { email: email_(contexto), periodo: String(d.periodo || ''), hasta: d.hasta ? String(d.hasta) : '', rut: d.rut, rut_empresa: d.rut_empresa, clave: typeof d.clave === 'string' ? d.clave : '' };
  d.clave = '';
  const asistido = !pedido.clave;
  const rango = pedido.periodo + (pedido.hasta && pedido.hasta !== pedido.periodo ? ' a ' + pedido.hasta : '');
  pedido.alTerminar = (r) => x.registrar('ROBOT_BCI', rango + ' · ' + r.estado + (r.estado === 'OK' ? ' · ' + r.archivos.map((a) => 'N° ' + a.numero).join(', ') : ' · ' + r.mensaje.slice(0, 120)));
  pedido.alArchivo = (a) => Traidos.guardar_('BCI', pedido.email, a);
  const r = RB.iniciarBanco_(db, pedido);
  if (!r.ok) return Object.assign(errorValidacion('robot', r.message), { codigo: r.ocupado ? 'OCUPADO' : r.sin_agente ? 'SIN_AGENTE' : undefined });
  x.registrar('ROBOT_BCI', 'Pidió las cartolas de ' + rango + (asistido ? ' (entrada a mano en el PC de la oficina)' : ''));
  return { trabajo_id: r.trabajo_id };
});

/** Avance del pedido; al terminar trae los Excel (solo a quien lo pidió). */
const estado = B.conBoveda('', function (db, data, contexto) {
  const r = RB.estadoBanco_(data && data.trabajo_id, email_(contexto));
  if (r._forbidden) return r;
  if (!r.ok) return errorValidacion('trabajo_id', r.message);
  delete r.ok;
  return r;
});

/** El contenido de un archivo traído (por su nombre): la pantalla lo pide al revisarlo. */
const archivo = B.conBoveda('', function (db, data, contexto) {
  const r = RB.archivoBanco_(data && data.trabajo_id, email_(contexto), 'BCI', data && data.nombre);
  if (r._forbidden) return r;
  if (!r.ok) return errorValidacion('nombre', r.message);
  return { archivo: r.archivo };
});

/** El último pedido de esta persona (o { trabajo: null }): para retomarlo si la respuesta de «Traer cartolas» se perdió. */
const ultimo = B.conBoveda('', function (db, data, contexto) {
  const r = RB.ultimoBanco_(email_(contexto));
  if (!r || !r.ok) return { trabajo: null };
  delete r.ok;
  return { trabajo: r };
});

module.exports = { general, iniciar, estado, archivo, ultimo };
