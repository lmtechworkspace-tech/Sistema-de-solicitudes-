'use strict';

/**
 * podcastEnvios.js — CONTROL DE ENVÍOS de la invitación por correo (2026-12-22,
 * pedido del dueño: «ir controlando desde el módulo a quiénes envío, enviar
 * masivamente, quiénes abrieron el link»).
 *
 * Cada persona de la lista es una invitación personal (PODCAST_POSTULACIONES con
 * `correo_invitacion`): su correo lleva SU enlace, así se sabe quién lo abrió, quién
 * empezó y quién respondió. Cuántas veces y cuándo se le escribió sale de
 * LOG_NOTIFICACIONES. Lo enviado antes de este control no llevaba enlace propio:
 * aparece como «sin seguimiento».
 *
 * Mide que se abrió el ENLACE, no que se leyó el correo. «No contactar» es
 * definitivo: ni el envío masivo ni un reenvío le vuelven a escribir.
 */

const crypto = require('node:crypto');
const dns = require('node:dns');
const Resend = require('./resend');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const EVENTO = 'PODCAST_INVITACION';
const MAX_LISTA = 500;
// El plan de Resend tiene un tope diario que comparten TODOS los avisos de SIGSO: se dejan libres para ellos.
const TOPE_DIARIO = Number(process.env.RESEND_TOPE_DIARIO) || 100;
const RESERVA = 15;

const correo_ = (v) => String(v || '').trim().toLowerCase();
const esCorreo_ = (v) => v.length <= 160 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/.test(v);
const texto_ = (v, tope) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, tope);
const ahora_ = () => new Date().toISOString();
const activa_ = (f) => f.activa === undefined || f.activa === '' || f.activa === true || f.activa === 'TRUE' || f.activa === 1 || f.activa === 'true';
const errorValidacion_ = (campo, message) => ({ _validationError: true, campo, message });
const sinAcceso_ = () => ({ _forbidden: true, message: 'Las invitaciones las envía el equipo del podcast.' });
const puede_ = (contexto, db) => require('./podcast').puede_(contexto, db);

function postulaciones_(db) { return leerFilas_(db, 'PODCAST_POSTULACIONES', COLUMNAS.PODCAST_POSTULACIONES).filter(activa_); }
function correosLog_(db) { return leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES).filter((f) => f.canal === 'EMAIL'); }

// Lo que se sabe de cada correo: su invitación vigente, si respondió (por su enlace o por el general) y si pidió no más.
function mapa_(db, soloCorreos) {
  const m = new Map();
  const de = (c) => { if (!m.has(c)) m.set(c, { correo: c, fila: null, respuesta: null, no_contactar_en: '', envios: [], fallo: false }); return m.get(c); };
  const interesa = (c) => c && (!soloCorreos || soloCorreos.has(c));
  const filas = postulaciones_(db);
  filas.forEach((p) => {
    const c = correo_(p.correo_invitacion);
    if (!interesa(c)) return;
    const x = de(c);
    if (p.no_contactar_en) x.no_contactar_en = p.no_contactar_en;
    // Manda la vigente; entre iguales, la más nueva.
    const peso = (f) => (f.estado === 'DESCARTADA' && !f.enviado_en ? '0' : '1') + (f.fecha_creacion || '');
    if (!x.fila || peso(p) >= peso(x.fila)) x.fila = p;
    if (p.enviado_en) x.respuesta = p;
  });
  correosLog_(db).filter((f) => f.evento === EVENTO).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))).forEach((f) => {
    const c = correo_(f.destinatario);
    if (!interesa(c)) return;
    const x = de(c);
    if (f.resultado === 'ENVIADO') { x.envios.push(f.timestamp); x.fallo = false; } else if (f.resultado === 'FALLIDO') x.fallo = true;
  });
  filas.forEach((p) => {
    const x = p.enviado_en && m.get(correo_(p.correo));
    if (x && !x.respuesta) x.respuesta = p;
  });
  return m;
}

function cupo_(db) {
  const desde = Date.now() - 86400000;
  const usados = correosLog_(db).filter((f) => f.resultado === 'ENVIADO' && Date.parse(f.timestamp) >= desde).length;
  return { tope: TOPE_DIARIO, usados, disponibles: Math.max(0, TOPE_DIARIO - RESERVA - usados) };
}

// La fila de esa persona, lista para llevar su enlace. Si no tiene (o se anuló), se crea.
function preparar_(db, x, info, contexto) {
  const nombre = texto_(x.nombre, 120), empresa = texto_(x.empresa, 160);
  const f = info && info.fila;
  if (f && f.token && f.estado !== 'DESCARTADA') {
    const c = {};
    if (nombre && !f.nombre) c.nombre = nombre;
    if (empresa && !f.empresa) c.empresa = empresa;
    if (Object.keys(c).length) { actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', f.postulacion_id, c); Object.assign(f, c); }
    return f;
  }
  const p = {
    postulacion_id: crypto.randomUUID(), token: crypto.randomBytes(18).toString('base64url'), origen: 'INVITACION', capitulo_id: '', estado: 'POR_ENVIAR',
    nombre: nombre || (f && f.nombre) || '', empresa: empresa || (f && f.empresa) || '', correo_invitacion: x.correo, envios: 0,
    creado_por: correo_(contexto.email), fecha_creacion: ahora_(), actualizado_en: ahora_(), activa: true
  };
  agregarFila_(db, 'PODCAST_POSTULACIONES', p);
  return p;
}
function marcarEnviada_(db, p, proveedorId) {
  const c = { correo_ultimo_en: ahora_(), correo_proveedor_id: proveedorId || '', correo_entrega: '', actualizado_en: ahora_() };
  if (p.estado === 'POR_ENVIAR') c.estado = 'ENVIADA';
  actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, c);
}

// ¿El dominio existe y recibe correo? Un «gmial.con» se detecta antes de gastar un envío. Ante la duda, sí.
const dominios_ = new Map();
const Dominio = {
  async recibe(correo) {
    const d = correo.split('@')[1];
    if (dominios_.has(d)) return dominios_.get(d);
    const r = new dns.promises.Resolver({ timeout: 2500, tries: 1 });
    if (r.getServers().every((x) => x === '127.0.0.1')) r.setServers(['1.1.1.1', '8.8.8.8']); // equipo sin DNS propio
    const no = (e) => e && (e.code === 'ENOTFOUND' || e.code === 'ENODATA');
    let ok = true;
    try { ok = (await r.resolveMx(d)).some((m) => m.exchange); } catch (e) {
      if (!no(e)) return true;
      try { await r.resolve4(d); } catch (e2) { if (!no(e2)) return true; ok = false; }
    }
    if (dominios_.size > 2000) dominios_.clear();
    dominios_.set(d, ok);
    return ok;
  }
};

// Pregunta a Resend qué pasó con los últimos correos, de a pocos por llamada (la pantalla sigue mientras quede algo).
const ENTREGAS = { delivered: 'ENTREGADO', opened: 'ENTREGADO', clicked: 'ENTREGADO', bounced: 'REBOTADO', suppressed: 'REBOTADO', failed: 'REBOTADO', complained: 'RECLAMO' };
async function revisarEntregas(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const desde = Date.now() - 5 * 86400000, saltar = Math.max(0, Number(data && data.desde) || 0);
  const pend = postulaciones_(db).filter((p) => p.correo_proveedor_id && !p.correo_entrega && Date.parse(p.correo_ultimo_en) >= desde)
    .sort((a, b) => String(b.correo_ultimo_en).localeCompare(String(a.correo_ultimo_en)));
  let cambios = 0;
  const tanda = pend.slice(saltar, saltar + 6);
  for (const p of tanda) {
    let r;
    try { r = await Resend.consultarCorreoResend_(p.correo_proveedor_id); } catch (e) {
      if (e && (e.status === 401 || e.status === 403)) return { disponible: false, cambios, pendientes: 0 };
      continue;
    }
    const entrega = ENTREGAS[r && r.last_event];
    // Mientras se preguntaba pudo salir otro correo: lo que se supo es del anterior.
    const hoy = entrega && postulaciones_(db).find((f) => f.postulacion_id === p.postulacion_id);
    if (hoy && hoy.correo_proveedor_id === p.correo_proveedor_id) {
      const c = { correo_entrega: entrega, actualizado_en: ahora_() };
      // Lo marcó como correo no deseado: es la forma más clara de pedir que no le escriban.
      if (entrega === 'RECLAMO') c.no_contactar_en = ahora_();
      actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, c);
      cambios++;
    }
    await new Promise((s) => setTimeout(s, module.exports.PAUSA_CONSULTA_MS));
  }
  return { disponible: true, cambios, siguiente: saltar + tanda.length - cambios, pendientes: Math.max(0, pend.length - saltar - tanda.length) };
}

function estado_(x) {
  const f = x.fila;
  if (x.no_contactar_en) return 'NO_CONTACTAR';
  if (x.respuesta) return 'RESPONDIO';
  if (f && f.estado === 'DESCARTADA') return 'ANULADA';
  if (f && f.iniciado_en) return 'EMPEZO';
  if (f && Number(f.visitas) > 0) return 'ABRIO';
  if (f && f.correo_entrega === 'REBOTADO') return 'REBOTO';
  if (x.fallo) return 'FALLO';
  return x.envios.length ? 'ENVIADO' : 'POR_ENVIAR';
}

function lista(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const L = [...mapa_(db).values()].map((x) => {
    const f = x.fila || {}, r = x.respuesta || {};
    return {
      correo: x.correo, nombre: f.nombre || r.nombre || '', empresa: f.empresa || r.empresa || '', estado: estado_(x), fallo: x.fallo, entregado: f.correo_entrega === 'ENTREGADO',
      envios: x.envios.length, primer_envio_en: x.envios[0] || '', ultimo_envio_en: x.envios[x.envios.length - 1] || '',
      visitas: Number(f.visitas) || 0, primera_visita_en: f.primera_visita_en || '', ultima_visita_en: f.ultima_visita_en || '', iniciado_en: f.iniciado_en || '',
      respondio_en: r.enviado_en || '', modo: r.enviado_en ? r.modo || 'completo' : '', postulacion_id: r.postulacion_id || '',
      no_contactar_en: x.no_contactar_en, token: f.estado === 'DESCARTADA' ? '' : f.token || '', sin_seguimiento: !x.fila && x.envios.length > 0, agregado_en: f.fecha_creacion || x.envios[0] || ''
    };
  }).sort((a, b) => (b.ultimo_envio_en || b.agregado_en).localeCompare(a.ultimo_envio_en || a.agregado_en) || a.correo.localeCompare(b.correo));
  const n = (fn) => L.filter(fn).length;
  return {
    envios: L, cupo: cupo_(db),
    indicadores: {
      // Las proporciones se calculan sobre quienes recibieron un enlace propio: del resto no se puede saber.
      invitadas: n((e) => e.envios > 0), con_seguimiento: n((e) => e.envios > 0 && !e.sin_seguimiento),
      abrieron: n((e) => e.envios > 0 && !e.sin_seguimiento && (e.visitas > 0 || e.iniciado_en || e.respondio_en)),
      respondieron: n((e) => e.envios > 0 && !!e.respondio_en), sin_abrir: n((e) => e.estado === 'ENVIADO' && !e.sin_seguimiento), por_enviar: n((e) => e.estado === 'POR_ENVIAR')
    }
  };
}

// Suma personas a la lista SIN escribirles todavía.
function guardar(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const entrada = data && Array.isArray(data.lista) ? data.lista : [];
  if (!entrada.length) return errorValidacion_('lista', 'Escribe al menos un correo.');
  if (entrada.length > MAX_LISTA) return errorValidacion_('lista', 'Agrega hasta ' + MAX_LISTA + ' personas por vez.');
  const m = mapa_(db), hechos = new Set();
  const r = { agregados: [], ya_estaban: [], invalidos: [] };
  entrada.forEach((x) => {
    const correo = correo_(x && x.correo);
    if (!esCorreo_(correo)) { r.invalidos.push(correo); return; }
    if (hechos.has(correo)) return;
    hechos.add(correo);
    const info = m.get(correo);
    if (info && estado_(info) !== 'ANULADA') { r.ya_estaban.push(correo); return; }
    preparar_(db, { correo, nombre: x.nombre, empresa: x.empresa }, info, contexto);
    r.agregados.push(correo);
  });
  return r;
}

// «No contactar» (o deshacerlo) y quitar de la lista a quien aún no se le escribe.
function marcar(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const d = data || {}, correo = correo_(d.correo);
  if (['no_contactar', 'contactar', 'quitar'].indexOf(d.accion) === -1) return errorValidacion_('accion', 'Acción no válida.');
  const info = mapa_(db).get(correo);
  if (!info) return errorValidacion_('correo', 'Esa persona no está en la lista.');
  if (d.accion === 'quitar') {
    if (info.envios.length || info.no_contactar_en || !info.fila || info.fila.estado !== 'POR_ENVIAR') return errorValidacion_('correo', 'Solo se quita a quien todavía no se le ha escrito.');
    actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', info.fila.postulacion_id, { activa: false, actualizado_en: ahora_() });
    return { correo };
  }
  if (d.accion === 'no_contactar') {
    const p = info.fila || preparar_(db, { correo }, info, contexto);
    actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, { no_contactar_en: ahora_(), actualizado_en: ahora_() });
  } else {
    postulaciones_(db).filter((p) => correo_(p.correo_invitacion) === correo && (p.no_contactar_en || p.correo_entrega === 'REBOTADO')).forEach((p) =>
      actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, { no_contactar_en: '', correo_entrega: '', correo_proveedor_id: '', actualizado_en: ahora_() }));
  }
  return { correo };
}

module.exports = { PAUSA_CONSULTA_MS: 550, Dominio, revisarEntregas, estado_, lista, guardar, marcar, mapa_, cupo_, preparar_, marcarEnviada_, correo_, esCorreo_, EVENTO };
