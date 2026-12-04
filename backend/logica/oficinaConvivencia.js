'use strict';

/**
 * oficinaConvivencia.js — la parte «para convivir» de la Oficina virtual
 * (2026-12-04, pedido del dueño: que no sea solo información, que sea un lugar
 * donde se celebren cumpleaños, se organicen fiestas y pausas activas).
 *
 *  · Eventos (OFICINA_EVENTOS): fiesta, cumpleaños, pausa activa, desayuno o
 *    celebración, en una sala del plano, con hora de inicio y término. Los
 *    organiza cualquiera; se suma quien quiera; cancela quien lo organizó o
 *    quien ordena la oficina. Mientras dura, la sala se decora y quienes se
 *    sumaron aparecen ahí. Al crearse, a todos los que tienen la oficina abierta
 *    les llega el aviso al instante (canal en vivo).
 *  · Cumpleaños (OFICINA_CUMPLEANOS): SOLO día y mes (nunca el año: la edad no
 *    se publica). Lo pone cada uno; quien ordena puede ponerlo por otro. Solo
 *    salen los de hoy y los de los próximos 45 días.
 *  · Saludos (OFICINA_MENSAJES): la tarjeta de cumpleaños (por año) o el muro de
 *    un evento. Texto corto; lo borra quien lo escribió o quien ordena.
 *
 * Personas: se identifican igual que en el resto de la oficina (su ficha, su
 * fantasma o 'cuenta:<id>' si no tiene ficha, como las practicantes).
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Oficina = require('./oficinaVirtual');

const TIPOS_EVENTO = {
  FIESTA: 'Fiesta', CUMPLEANOS: 'Cumpleaños', PAUSA_ACTIVA: 'Pausa activa', DESAYUNO: 'Desayuno', CELEBRACION: 'Celebración'
};
// Donde se puede hacer un evento: todo menos los baños, los basureros y el almacén.
const SALAS_EVENTO = ['comedor', 'reuniones', 'recepcion', 'podcast', 'operativo', 'jefaturas', 'prevencion', 'plataformas'];
const DIA_MS = 86400000;

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1; }
function leerSeguro_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function listaJson_(v) { if (Array.isArray(v)) return v; try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch (err) { return []; } }
const sinSesion = () => ({ _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' });
const texto_ = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

function quien_(db, contexto) {
  const yo = Oficina.organizador_(db, contexto);
  return { persona_id: yo.persona_id || '', nombre: yo.nombre || contexto.nombre || '' };
}
function eventosActivos_(db) { return leerSeguro_(db, 'OFICINA_EVENTOS').filter((e) => esVerdadero_(e.activa)); }
function formatoEvento_(e) {
  return { evento_id: e.evento_id, tipo: e.tipo, titulo: e.titulo, descripcion: e.descripcion || '', sala_id: e.sala_id,
    inicio: e.inicio, fin: e.fin, organizador_id: e.organizador_id, organizador_nombre: e.organizador_nombre || '',
    festejado_id: e.festejado_id || '', asistentes: listaJson_(e.asistentes) };
}

// ---------- cumpleaños: hoy y los próximos (día y mes, en hora de Chile) ----------
function hoyChile_(ahora) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(ahora)).split('-').map(Number);
  return { y, m, d };
}
const bisiesto = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
function diasHasta_(dia, mes, hoy) {
  const en = (y) => Date.UTC(y, mes - 1, mes === 2 && dia === 29 && !bisiesto(y) ? 28 : dia);
  const h = Date.UTC(hoy.y, hoy.m - 1, hoy.d);
  let t = en(hoy.y); if (t < h) t = en(hoy.y + 1);
  return Math.round((t - h) / DIA_MS);
}
function cumpleanos_(db, ahora) {
  const hoy = hoyChile_(ahora), porPersona = new Map();
  for (const c of leerSeguro_(db, 'OFICINA_CUMPLEANOS')) if (esVerdadero_(c.activa)) porPersona.set(c.persona_id, c);
  const lista = [...porPersona.values()].map((c) => ({ persona_id: c.persona_id, dia: Number(c.dia), mes: Number(c.mes) }))
    .filter((c) => c.dia >= 1 && c.mes >= 1).map((c) => Object.assign(c, { en_dias: diasHasta_(c.dia, c.mes, hoy) }));
  return {
    hoy: lista.filter((c) => c.en_dias === 0).map((c) => c.persona_id),
    proximos: lista.filter((c) => c.en_dias > 0 && c.en_dias <= 45).sort((a, b) => a.en_dias - b.en_dias)
  };
}

/** Lo que la oficina pinta: eventos próximos y en curso, cumpleaños y el mío (para editarlo). */
function resumen_(db, contexto, ahora = Date.now()) {
  const eventos = eventosActivos_(db)
    .filter((e) => new Date(e.fin).getTime() > ahora - 30 * 60000 && new Date(e.inicio).getTime() < ahora + 30 * DIA_MS)
    .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio))).slice(0, 30).map(formatoEvento_);
  const cumpleanos = cumpleanos_(db, ahora);
  const anio = hoyChile_(ahora).y;
  // cuántos saludos lleva la tarjeta de cada cumpleañero de hoy
  const saludos = {};
  if (cumpleanos.hoy.length) {
    for (const m of leerSeguro_(db, 'OFICINA_MENSAJES')) {
      if (esVerdadero_(m.activa) && m.para_tipo === 'CUMPLEANOS' && Number(m.anio) === anio && cumpleanos.hoy.indexOf(m.para_id) !== -1) saludos[m.para_id] = (saludos[m.para_id] || 0) + 1;
    }
  }
  cumpleanos.saludos = saludos;
  let mio = null;
  if (contexto) {
    const yo = quien_(db, contexto);
    const c = yo.persona_id && leerSeguro_(db, 'OFICINA_CUMPLEANOS').filter((x) => esVerdadero_(x.activa) && x.persona_id === yo.persona_id).pop();
    if (c) mio = { dia: Number(c.dia), mes: Number(c.mes) };
  }
  cumpleanos.mio = mio;
  return { eventos, cumpleanos };
}

// ---------- eventos ----------
function crearEvento(db, data, contexto) {
  if (!contexto) return sinSesion();
  data = data || {};
  const tipo = String(data.tipo || '').toUpperCase();
  if (!TIPOS_EVENTO[tipo]) return { _validationError: true, campo: 'tipo', message: 'Elige qué es: fiesta, cumpleaños, pausa activa, desayuno o celebración.' };
  const sala = String(data.sala_id || 'comedor');
  if (SALAS_EVENTO.indexOf(sala) === -1) return { _validationError: true, campo: 'sala_id', message: 'Elige una sala de la oficina para el evento.' };
  const ini = new Date(data.inicio).getTime(), fin = new Date(data.fin).getTime(), ahora = Date.now();
  if (isNaN(ini) || isNaN(fin)) return { _validationError: true, campo: 'inicio', message: 'Indica el día y las horas.' };
  if (fin <= ini) return { _validationError: true, campo: 'fin', message: 'La hora de término tiene que ser después de la de inicio.' };
  if (fin - ini > 8 * 3600000) return { _validationError: true, campo: 'fin', message: 'Un evento dura como máximo 8 horas.' };
  if (ini < ahora - 10 * 60000) return { _validationError: true, campo: 'inicio', message: 'No se puede organizar en el pasado.' };
  if (ini > ahora + 90 * DIA_MS) return { _validationError: true, campo: 'inicio', message: 'Se organiza con hasta tres meses de anticipación.' };
  const festejado = texto_(data.festejado_id, 80);
  if (tipo === 'CUMPLEANOS' && !festejado) return { _validationError: true, campo: 'festejado_id', message: 'Elige a quién se le celebra el cumpleaños.' };
  const yo = quien_(db, contexto);
  const titulo = texto_(data.titulo, 80) || TIPOS_EVENTO[tipo];
  const fila = {
    evento_id: crypto.randomUUID(), tipo, titulo, descripcion: texto_(data.descripcion, 300), sala_id: sala,
    inicio: new Date(ini).toISOString(), fin: new Date(fin).toISOString(),
    organizador_id: yo.persona_id, organizador_nombre: yo.nombre, festejado_id: festejado,
    asistentes: JSON.stringify(yo.persona_id ? [yo.persona_id] : []),
    creado_por: String(contexto.email || '').toLowerCase(), fecha_creacion: new Date().toISOString(), activa: true
  };
  agregarFila_(db, 'OFICINA_EVENTOS', fila);
  const evento = formatoEvento_(fila);
  Oficina.avisarTodos({ tipo: 'evento', accion: 'nuevo', evento }); // les llega al instante a todos
  return evento;
}

function unirseEvento(db, data, contexto) {
  if (!contexto) return sinSesion();
  const e = eventosActivos_(db).find((x) => x.evento_id === String((data && data.evento_id) || ''));
  if (!e) return { _validationError: true, campo: 'evento_id', message: 'Ese evento ya no existe.' };
  if (new Date(e.fin).getTime() < Date.now()) return { _validationError: true, message: 'Ese evento ya terminó.' };
  const yo = quien_(db, contexto);
  if (!yo.persona_id) return { _validationError: true, message: 'Para sumarte necesitas tu ficha en Calidad → Personas o tu puesto en la oficina.' };
  const unirse = !(data && data.unirse === false);
  let asistentes = listaJson_(e.asistentes).filter((x) => x !== yo.persona_id);
  if (unirse) asistentes = asistentes.concat(yo.persona_id).slice(-80);
  actualizarFilaPorId_(db, 'OFICINA_EVENTOS', 'evento_id', e.evento_id, { asistentes: JSON.stringify(asistentes) });
  const evento = formatoEvento_(Object.assign({}, e, { asistentes: JSON.stringify(asistentes) }));
  Oficina.avisarTodos({ tipo: 'evento', accion: 'cambio', evento, quien: yo.nombre.split(' ')[0], unirse });
  return evento;
}

function cancelarEvento(db, data, contexto) {
  if (!contexto) return sinSesion();
  const e = eventosActivos_(db).find((x) => x.evento_id === String((data && data.evento_id) || ''));
  if (!e) return { _validationError: true, campo: 'evento_id', message: 'Ese evento ya no existe.' };
  const yo = quien_(db, contexto);
  const suyo = (yo.persona_id && e.organizador_id === yo.persona_id) || String(e.creado_por) === String(contexto.email || '').toLowerCase();
  if (!suyo && !Oficina.puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo quien lo organizó (o quien ordena la oficina) puede cancelarlo.' };
  actualizarFilaPorId_(db, 'OFICINA_EVENTOS', 'evento_id', e.evento_id, { activa: false });
  Oficina.avisarTodos({ tipo: 'evento', accion: 'cancelado', evento: { evento_id: e.evento_id, titulo: e.titulo } });
  return { evento_id: e.evento_id, cancelado: true };
}

// ---------- cumpleaños ----------
function guardarCumpleanos(db, data, contexto) {
  if (!contexto) return sinSesion();
  data = data || {};
  const yo = quien_(db, contexto);
  const destino = String(data.persona_id || yo.persona_id || '');
  if (!destino) return { _validationError: true, message: 'Necesitas tu ficha en Calidad → Personas o tu puesto en la oficina.' };
  if (destino !== yo.persona_id && !Oficina.puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo puedes poner tu propio cumpleaños.' };
  const quitar = data.quitar === true;
  const dia = Number(data.dia), mes = Number(data.mes);
  const maxDia = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1];
  if (!quitar && (!Number.isInteger(dia) || !Number.isInteger(mes) || !maxDia || dia < 1 || dia > maxDia)) {
    return { _validationError: true, campo: 'dia', message: 'Ese día no existe. Indica día y mes (el año no se pide).' };
  }
  leerSeguro_(db, 'OFICINA_CUMPLEANOS').filter((c) => c.persona_id === destino && esVerdadero_(c.activa))
    .forEach((c) => actualizarFilaPorId_(db, 'OFICINA_CUMPLEANOS', 'cumple_id', c.cumple_id, { activa: false }));
  if (quitar) return { persona_id: destino, quitado: true };
  agregarFila_(db, 'OFICINA_CUMPLEANOS', { cumple_id: crypto.randomUUID(), persona_id: destino, dia, mes,
    actualizado_por: String(contexto.email || '').toLowerCase(), fecha: new Date().toISOString(), activa: true });
  return { persona_id: destino, dia, mes };
}

// ---------- saludos: tarjeta de cumpleaños y muro de los eventos ----------
function anioDe_(paraTipo) { return paraTipo === 'CUMPLEANOS' ? hoyChile_(Date.now()).y : 0; }
function dejarSaludo(db, data, contexto) {
  if (!contexto) return sinSesion();
  data = data || {};
  const tipo = String(data.para_tipo || '').toUpperCase();
  const para = texto_(data.para_id, 80);
  if (['CUMPLEANOS', 'EVENTO'].indexOf(tipo) === -1 || !para) return { _validationError: true, message: 'Saludo sin destino.' };
  if (tipo === 'EVENTO' && !eventosActivos_(db).some((e) => e.evento_id === para)) return { _validationError: true, message: 'Ese evento ya no existe.' };
  const texto = texto_(data.texto, 240);
  if (!texto) return { _validationError: true, campo: 'texto', message: 'Escribe tu saludo.' };
  const yo = quien_(db, contexto);
  const fila = { mensaje_id: crypto.randomUUID(), para_tipo: tipo, para_id: para, anio: anioDe_(tipo),
    autor_id: yo.persona_id, autor_nombre: yo.nombre, texto, creado_por: String(contexto.email || '').toLowerCase(),
    fecha: new Date().toISOString(), activa: true };
  agregarFila_(db, 'OFICINA_MENSAJES', fila);
  Oficina.avisarTodos({ tipo: 'tarjeta', para_tipo: tipo, para_id: para, de: yo.nombre.split(' ')[0] });
  return { mensaje_id: fila.mensaje_id, autor_nombre: fila.autor_nombre, texto, fecha: fila.fecha };
}
function getSaludos(db, data, contexto) {
  if (!contexto) return sinSesion();
  const tipo = String((data && data.para_tipo) || '').toUpperCase(), para = String((data && data.para_id) || '');
  const yo = quien_(db, contexto), ordena = Oficina.puedeOrdenar_(db, contexto);
  const anio = anioDe_(tipo);
  const saludos = leerSeguro_(db, 'OFICINA_MENSAJES')
    .filter((m) => esVerdadero_(m.activa) && m.para_tipo === tipo && m.para_id === para && Number(m.anio || 0) === anio)
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).slice(-100)
    .map((m) => ({ mensaje_id: m.mensaje_id, autor_id: m.autor_id, autor_nombre: m.autor_nombre, texto: m.texto, fecha: m.fecha,
      puede_borrar: ordena || (!!yo.persona_id && m.autor_id === yo.persona_id) || String(m.creado_por) === String(contexto.email || '').toLowerCase() }));
  return { saludos };
}
function borrarSaludo(db, data, contexto) {
  if (!contexto) return sinSesion();
  const m = leerSeguro_(db, 'OFICINA_MENSAJES').find((x) => esVerdadero_(x.activa) && x.mensaje_id === String((data && data.mensaje_id) || ''));
  if (!m) return { _validationError: true, message: 'Ese saludo ya no está.' };
  const yo = quien_(db, contexto);
  const suyo = (yo.persona_id && m.autor_id === yo.persona_id) || String(m.creado_por) === String(contexto.email || '').toLowerCase();
  if (!suyo && !Oficina.puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo quien lo escribió puede borrarlo.' };
  actualizarFilaPorId_(db, 'OFICINA_MENSAJES', 'mensaje_id', m.mensaje_id, { activa: false });
  return { mensaje_id: m.mensaje_id, borrado: true };
}

module.exports = { resumen_, crearEvento, unirseEvento, cancelarEvento, guardarCumpleanos, dejarSaludo, getSaludos, borrarSaludo,
  TIPOS_EVENTO, SALAS_EVENTO, diasHasta_ };
