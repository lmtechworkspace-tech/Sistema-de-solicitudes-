'use strict';

/**
 * controlInternoRobot.js — revisiones del robot TGR semiautomático
 * (2026-10-02, opción 2 del dueño). Ver robotTgr.js.
 *
 * La persona elige el cliente, escribe su RUT y su Clave Tributaria y toca
 * "Revisar en la TGR". La pantalla pregunta por el avance y, al terminar, las
 * cuotas pasan por "Recibir desde la TGR" (revisar, asignar, aplicar): nada
 * se escribe en el seguimiento sin que la persona lo apruebe.
 *
 * DÓNDE CORRE. La TGR rechaza las conexiones del servidor (403 "Access
 * Denied", 2-10-2026), así que el robot corre en un PC de la oficina: un
 * "agente" (backend/herramientas/robot-oficina/agente.js) que le pide trabajo
 * a SIGSO con una consulta que espera hasta 20 s (no se abre ningún puerto en
 * el PC). El agente se identifica con su propia llave; aquí se guarda solo su
 * hash. Sin agente conectado, la revisión no se inicia y se dice por qué.
 * (Para pruebas, revisor inyectado o SIGSO_ROBOT_EN_SERVIDOR=1 corre aquí.)
 *
 * LA CLAVE. Llega en la petición, espera en memoria los segundos que tarda
 * el agente en tomarla y se borra en cuanto la toma (o si nadie la toma). No
 * va a la base, al historial ni a logs. El agente la usa una vez y la suelta.
 *
 * Un robot a la vez para todo SIGSO. Los trabajos viven en memoria 30 min.
 *
 * POR LOTE (2026-10-05): la persona escribe varios clientes (RUT y clave de
 * cada uno) y el PC los recorre uno tras otro, con una pausa entre cada uno
 * para no parecer un ataque. El lote completo se le entrega al PC de una vez:
 * las claves salen de la memoria del servidor en ese momento. Si la TGR
 * bloquea o pide CAPTCHA, el PC detiene el resto del lote. Solo lo toma un
 * programa del PC que diga que sabe trabajar por lote (uno antiguo no).
 */

const crypto = require('node:crypto');
const CI = require('./controlInterno');
const Robot = require('./robotTgr');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const VIDA_MS = 30 * 60 * 1000;
const ESPERA_AGENTE_MS = 20 * 1000;      // la consulta del agente queda abierta hasta esto
const CONECTADO_MS = 45 * 1000;          // sin señal en este tiempo = desconectado
const TOMA_MAX_MS = 25 * 1000;           // si nadie toma la revisión, se cancela
const TRABAJO_MAX_MS = 5 * 60 * 1000;    // si el agente no entrega, se da por perdida
const LOTE_MAX = 15;                      // clientes por lote
const PAUSA_LOTE_MS = 20 * 1000;          // entre un cliente y el siguiente (no saturar la TGR)

const trabajos_ = new Map();
let enCurso_ = null;
let revisor_ = null;                      // inyectado en tests
let revisorBanco_ = null;                 // inyectado en tests (cartolas del BCI)
let revisorSii_ = null;                   // inyectado en tests (ventas del SII)
const pendientes_ = [];                   // trabajos esperando agente
const esperando_ = [];                    // consultas de agentes abiertas
const senales_ = new Map();               // agente_id -> último contacto (ms)
const capacidades_ = new Map();           // agente_id -> ['lote'] (lo que dice saber su programa)
const lotes_ = new Map();                 // lote_id -> { lote_id, email, trabajos: [id], pendiente, inicio }
const lotesPendientes_ = [];              // lotes esperando un PC que sepa trabajar por lote

function email_(ctx) { return String((ctx && ctx.email) || '').toLowerCase(); }
function permiso_(db, ctx, que) { return CI.matrizConPermiso_(db, ctx, 'CONVENIOS', que); }
function hash_(t) { return crypto.createHash('sha256').update(String(t || ''), 'utf8').digest('hex'); }
function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1; }
function agentes_(db) {
  try { return leerFilas_(db, 'CI_ROBOT_AGENTES', COLUMNAS.CI_ROBOT_AGENTES).filter((a) => esVerdadero_(a.activo)); } catch (e) { return []; }
}
/** Un agente que está revisando no consulta por trabajo nuevo: sigue conectado mientras tenga uno en curso. */
function trabajando_(agenteId) {
  for (const t of trabajos_.values()) if (t.agente_id === agenteId && t.estado === 'EN_CURSO' && !t.pendiente) return true;
  return false;
}
function conectados_(db) {
  const ahora = Date.now();
  return agentes_(db).filter((a) => (senales_.get(a.agente_id) || 0) > ahora - CONECTADO_MS || trabajando_(a.agente_id));
}
function enServidor_() { return !!revisor_ || !!revisorBanco_ || !!revisorSii_ || process.env.SIGSO_ROBOT_EN_SERVIDOR === '1'; }
/** Pedidos de archivos (cartolas del BCI, ventas del SII): misma cola, mismo ciclo. */
const DESCARGAS = { BCI: { cap: 'bci', que: 'las cartolas', donde: 'al banco' }, SII_VENTAS: { cap: 'sii', que: 'las ventas del SII', donde: 'al SII' } };
const esDescarga_ = (t) => !!DESCARGAS[t && t.tipo];

// --- ciclo de un trabajo ------------------------------------------------------------------
function terminar_(db, t, r, contexto) {
  if (t.estado === 'LISTO' || t.estado === 'DETENIDO') return;
  t.clave = '';
  if (esDescarga_(t)) return terminarBanco_(t, r);
  const ok = r && r.estado === 'OK';
  const convenios = ((r && r.convenios) || []).filter((c) => c && Array.isArray(c.cuotas));
  t.resultado = {
    estado: (r && r.estado) || 'ERROR', mensaje: String((r && r.mensaje) || '').slice(0, 400),
    convenios: convenios.map((c) => ({ resolucion: String(c.resolucion || '').slice(0, 20), cuotas: c.cuotas.length, pagadas: c.cuotas.filter((q) => q.tgr === 'SI').length })),
    texto: ok ? Robot.comoTexto(convenios.map((c) => ({ resolucion: String(c.resolucion || '').replace(/\D/g, ''), cuotas: c.cuotas.filter(cuotaValida_) }))) : '',
    diagnostico: diagnosticoSeguro_(r && r.diagnostico)
  };
  t.estado = ok ? 'LISTO' : 'DETENIDO';
  t.fin = new Date().toISOString();
  if (enCurso_ === t.trabajo_id) enCurso_ = null;
  if (t.lote_id && enCurso_ === 'lote:' + t.lote_id) {
    const l = lotes_.get(t.lote_id);
    if (!l || l.trabajos.every((id) => { const x = trabajos_.get(id); return !x || x.estado !== 'EN_CURSO'; })) enCurso_ = null;
  }
  // Constancia de uso: quién revisó a qué cliente, desde dónde y cómo terminó (nunca la clave).
  try {
    CI.historial_(db, 'ROBOT_TGR', 'REVISION', (t.cliente ? t.cliente.nombre + ' · ' : '') + 'RUT ' + t.rut + (t.agente ? ' · ' + t.agente : '') + ' · ' + t.resultado.estado +
      (t.resultado.estado === 'OK' ? ' · ' + t.resultado.convenios.length + ' convenios' : ' · ' + t.resultado.mensaje), contexto || { email: t.email });
  } catch (e) { /* sin historial no se pierde la revisión */ }
  const v = setTimeout(() => trabajos_.delete(t.trabajo_id), VIDA_MS);
  if (v.unref) v.unref();
}
// Lo que entrega el agente se valida: cuotas con forma conocida, diagnóstico acotado.
function cuotaValida_(q) {
  return q && Number.isInteger(q.n) && q.n > 0 && q.n < 100 && /^\d{4}-\d{2}-\d{2}$/.test(String(q.vencimiento || '')) && isFinite(Number(q.monto)) && (q.tgr === 'SI' || q.tgr === 'NO');
}
function diagnosticoSeguro_(d) {
  if (!d || typeof d !== 'object') return null;
  const captura = typeof d.captura === 'string' && /^[A-Za-z0-9+/=]+$/.test(d.captura) && d.captura.length < 3000000 ? d.captura : '';
  // Texto y botones de la página donde se detuvo: para ajustar el lector a la TGR real.
  const textos = (Array.isArray(d.textos) ? d.textos : []).slice(0, 4).map((t) => String(t || '').slice(0, 2500));
  const elementos = (Array.isArray(d.elementos) ? d.elementos : []).slice(0, 80).map((t) => String(t || '').slice(0, 60));
  return { url: String(d.url || '').slice(0, 300), captura, textos, elementos };
}

/** Inicia una revisión. data: { cliente_id?, rut, clave }. */
function revisar(db, data, contexto) {
  const x = permiso_(db, contexto, 'registra');
  if (x.error) return x.error;
  const d = data || {};
  const rut = Robot.rutFormulario_(d.rut);
  if (!rut) return { ok: false, message: 'Escribe el RUT con que el cliente entra al SII (ej.: 76123456-7).' };
  if (typeof d.clave !== 'string' || !d.clave || d.clave.length > 64) return { ok: false, message: 'Escribe la Clave Tributaria del cliente.' };
  let cliente = null;
  if (d.cliente_id) {
    const c = CI.clientes_(db).find((k) => k.cliente_id === String(d.cliente_id));
    if (!c) return { ok: false, message: 'El cliente no está en el catálogo.' };
    cliente = { cliente_id: c.cliente_id, nombre: c.nombre, rut: c.rut };
  }
  if (enCurso_) return { ok: false, ocupado: true, message: 'El robot está revisando otro cliente. Espera que termine (1 a 2 minutos) y vuelve a intentar.' };
  const local = enServidor_();
  if (!local && !conectados_(db).length) {
    d.clave = '';
    return { ok: false, sin_agente: true, message: 'El robot de la oficina no está conectado: enciende el programa en el PC de la oficina, o usa el marcador "Enviar a SIGSO".' };
  }

  const t = { trabajo_id: crypto.randomUUID(), email: email_(contexto), cliente, rut, estado: 'EN_CURSO', paso: local ? 'Preparando' : 'Esperando al robot de la oficina', inicio: new Date().toISOString(), fin: '', resultado: null, agente: '', clave: d.clave };
  d.clave = '';
  trabajos_.set(t.trabajo_id, t);
  enCurso_ = t.trabajo_id;

  if (local) {
    const revisor = revisor_ || Robot.revisarCliente;
    const clave = t.clave;
    t.clave = '';
    t.promesa = Promise.resolve()
      .then(() => revisor({ rut, clave }, { alPaso: (p) => { t.paso = String(p || '').slice(0, 120); } }))
      .then((r) => terminar_(db, t, r, contexto))
      .catch((e) => terminar_(db, t, { estado: 'ERROR', mensaje: 'El robot falló: ' + String((e && e.message) || e).slice(0, 200) }, contexto));
    return { ok: true, trabajo_id: t.trabajo_id };
  }

  // Al agente: si hay una consulta abierta se le entrega ya; si no, queda en cola.
  t.pendiente = true;
  pendientes_.push(t.trabajo_id);
  despachar_(db);
  t.promesa = new Promise((fin) => { t._fin = fin; });
  const v1 = setTimeout(() => { if (t.pendiente) { quitar_(t.trabajo_id); terminar_(db, t, { estado: 'SIN_AGENTE', mensaje: 'El robot de la oficina no tomó la revisión: puede estar apagado o sin internet.' }, contexto); t._fin(); } }, TOMA_MAX_MS);
  const v2 = setTimeout(() => { if (t.estado === 'EN_CURSO') { terminar_(db, t, { estado: 'SIN_RESPUESTA', mensaje: 'El robot de la oficina no terminó la revisión a tiempo.' }, contexto); t._fin(); } }, TRABAJO_MAX_MS);
  [v1, v2].forEach((v) => { if (v.unref) v.unref(); });
  return { ok: true, trabajo_id: t.trabajo_id };
}
function soporta_(agenteId, cap) { return (capacidades_.get(agenteId) || []).includes(cap); }
/** Las cartolas del BCI solo las toma un programa del PC que diga que sabe hacerlo (uno antiguo no); varios meses, uno que sepa de meses. */
function compatible_(t, agenteId) { return !esDescarga_(t) || (soporta_(agenteId, DESCARGAS[t.tipo].cap) && (!(t.n_meses > 1) || soporta_(agenteId, 'meses'))); }
function quitar_(id) { const i = pendientes_.indexOf(id); if (i !== -1) pendientes_.splice(i, 1); }
function paraAgente_(t) {
  const hasta = t.hasta && t.hasta !== t.periodo ? { hasta: t.hasta } : {};
  if (t.tipo === 'SII_VENTAS') return Object.assign({ trabajo_id: t.trabajo_id, tipo: 'SII_VENTAS', periodo: t.periodo, rut: t.rut, clave: t.clave }, hasta);
  return t.tipo === 'BCI' ? Object.assign({ trabajo_id: t.trabajo_id, tipo: 'BCI', periodo: t.periodo, rut: t.rut, rut_empresa: t.rut_empresa || '', clave: t.clave }, hasta)
    : { trabajo_id: t.trabajo_id, rut: t.rut, clave: t.clave };
}
function despachar_(db) {
  for (let i = 0; i < pendientes_.length && esperando_.length; i++) {
    const t = trabajos_.get(pendientes_[i]);
    if (!t || !t.pendiente) { pendientes_.splice(i--, 1); continue; } // cancelada: la consulta del agente sigue esperando
    const j = esperando_.findIndex((w) => compatible_(t, w.agente.agente_id));
    if (j === -1) continue;
    const w = esperando_.splice(j, 1)[0];
    pendientes_.splice(i--, 1);
    tomar_(t, w.agente);
    w.responder({ trabajo: paraAgente_(t) });
    t.clave = '';
  }
}
function tomar_(t, agente) {
  t.pendiente = false;
  t.agente = agente.nombre;
  t.agente_id = agente.agente_id;
  t.paso = 'El robot de la oficina tomó la revisión';
}

function soportaLote_(agenteId) { return soporta_(agenteId, 'lote'); }
function cancelarLote_(db, l, estadoFin, mensaje) {
  l.pendiente = false;
  l.trabajos.forEach((id) => { const t = trabajos_.get(id); if (t && t.estado === 'EN_CURSO') { t.clave = ''; terminar_(db, t, { estado: estadoFin, mensaje }, { email: t.email }); if (t._fin) t._fin(); } });
}
function paraAgenteLote_(l) {
  return { lote_id: l.lote_id, pausa_ms: PAUSA_LOTE_MS, trabajos: l.trabajos.map((id) => { const t = trabajos_.get(id); return { trabajo_id: id, rut: t.rut, clave: t.clave }; }) };
}
function tomarLote_(l, agente) {
  l.pendiente = false;
  l.trabajos.forEach((id, i) => { const t = trabajos_.get(id); tomar_(t, agente); t.paso = i ? 'En cola (' + (i + 1) + ' de ' + l.trabajos.length + ')' : 'El robot de la oficina tomó el lote'; });
}
function soltarClavesLote_(l) { l.trabajos.forEach((id) => { const t = trabajos_.get(id); if (t) t.clave = ''; }); }

/**
 * Revisión por lote. data: { clientes: [{ cliente_id?, rut, clave }] } (hasta 15).
 * Mismas reglas que una revisión: la clave no se guarda; el lote entero se le
 * entrega al PC y desde ese momento el servidor no tiene ninguna clave.
 */
function revisarLote(db, data, contexto) {
  const x = permiso_(db, contexto, 'registra');
  if (x.error) return x.error;
  const lista = Array.isArray(data && data.clientes) ? data.clientes : [];
  const borrar = () => lista.forEach((c) => { if (c) c.clave = ''; });
  if (!lista.length) return { ok: false, message: 'Agrega al menos un cliente.' };
  if (lista.length > LOTE_MAX) { borrar(); return { ok: false, message: 'Hasta ' + LOTE_MAX + ' clientes por lote.' }; }
  const catalogo = CI.clientes_(db);
  const items = [];
  for (let i = 0; i < lista.length; i++) {
    const c = lista[i] || {};
    const rut = Robot.rutFormulario_(c.rut);
    if (!rut) { borrar(); return { ok: false, fila: i, message: 'Fila ' + (i + 1) + ': escribe el RUT con que el cliente entra al SII.' }; }
    if (typeof c.clave !== 'string' || !c.clave || c.clave.length > 64) { borrar(); return { ok: false, fila: i, message: 'Fila ' + (i + 1) + ': escribe la Clave Tributaria.' }; }
    let cliente = null;
    if (c.cliente_id) {
      const k = catalogo.find((y) => y.cliente_id === String(c.cliente_id));
      if (!k) { borrar(); return { ok: false, fila: i, message: 'Fila ' + (i + 1) + ': el cliente no está en el catálogo.' }; }
      cliente = { cliente_id: k.cliente_id, nombre: k.nombre, rut: k.rut };
    }
    if (items.some((y) => y.rut === rut)) { borrar(); return { ok: false, fila: i, message: 'Fila ' + (i + 1) + ': ese RUT ya está en el lote.' }; }
    items.push({ rut, clave: c.clave, cliente });
  }
  if (enCurso_) { borrar(); return { ok: false, ocupado: true, message: 'El robot está revisando otro cliente o lote. Espera que termine y vuelve a intentar.' }; }
  const con = conectados_(db);
  if (!enServidor_() && !con.length) { borrar(); return { ok: false, sin_agente: true, message: 'El robot de la oficina no está conectado: enciende el programa en el PC de la oficina.' }; }
  if (!enServidor_() && !con.some((a) => soportaLote_(a.agente_id))) { borrar(); return { ok: false, sin_lote: true, message: 'El programa del PC de la oficina es de una versión anterior: reinícialo (Ctrl+C y volver a abrirlo) para revisar varios clientes.' }; }

  const lote = { lote_id: crypto.randomUUID(), email: email_(contexto), trabajos: [], pendiente: true, inicio: new Date().toISOString() };
  items.forEach((it, i) => {
    const t = { trabajo_id: crypto.randomUUID(), lote_id: lote.lote_id, email: lote.email, cliente: it.cliente, rut: it.rut, estado: 'EN_CURSO', paso: 'Esperando al robot de la oficina', inicio: lote.inicio, fin: '', resultado: null, agente: '', clave: it.clave };
    t.promesa = new Promise((fin) => { t._fin = fin; });
    trabajos_.set(t.trabajo_id, t);
    lote.trabajos.push(t.trabajo_id);
    // Cada cliente tiene su propio plazo: el del lugar que ocupa en la fila.
    const v = setTimeout(() => { if (t.estado === 'EN_CURSO') { t.clave = ''; terminar_(db, t, { estado: 'SIN_RESPUESTA', mensaje: 'El robot de la oficina no terminó esta revisión a tiempo.' }, contexto); t._fin(); } }, (i + 1) * (TRABAJO_MAX_MS + PAUSA_LOTE_MS));
    if (v.unref) v.unref();
  });
  borrar();
  items.forEach((it) => { it.clave = ''; });
  lotes_.set(lote.lote_id, lote);
  enCurso_ = 'lote:' + lote.lote_id;

  if (enServidor_()) {
    // Pruebas (o servidor con robot): se recorre aquí mismo, uno tras otro.
    lote.pendiente = false;
    const revisor = revisor_ || Robot.revisarCliente;
    lote.promesa = lote.trabajos.reduce((p, id) => p.then(() => {
      const t = trabajos_.get(id);
      if (!t || t.estado !== 'EN_CURSO') return null;
      const clave = t.clave; t.clave = '';
      return Promise.resolve().then(() => revisor({ rut: t.rut, clave }, { alPaso: (q) => { t.paso = String(q || '').slice(0, 120); } }))
        .then((r) => { terminar_(db, t, r, contexto); t._fin(); if (r && (r.estado === 'BLOQUEADO' || r.estado === 'CAPTCHA')) cancelarLote_(db, lote, 'DETENIDO', 'No se revisó: el lote se detuvo porque la TGR ' + (r.estado === 'CAPTCHA' ? 'pidió un CAPTCHA' : 'rechazó el acceso') + '.'); })
        .catch((e) => { terminar_(db, t, { estado: 'ERROR', mensaje: 'El robot falló: ' + String((e && e.message) || e).slice(0, 200) }, contexto); t._fin(); });
    }), Promise.resolve());
    return { ok: true, lote_id: lote.lote_id, trabajos: lote.trabajos };
  }
  lotesPendientes_.push(lote.lote_id);
  despacharLote_();
  const v1 = setTimeout(() => { if (lote.pendiente) { const i = lotesPendientes_.indexOf(lote.lote_id); if (i !== -1) lotesPendientes_.splice(i, 1); cancelarLote_(db, lote, 'SIN_AGENTE', 'El robot de la oficina no tomó el lote: puede estar apagado o sin internet.'); } }, TOMA_MAX_MS);
  if (v1.unref) v1.unref();
  return { ok: true, lote_id: lote.lote_id, trabajos: lote.trabajos };
}
function despacharLote_() {
  for (let i = 0; i < esperando_.length && lotesPendientes_.length; i++) {
    const w = esperando_[i];
    if (!soportaLote_(w.agente.agente_id)) continue;
    const l = lotes_.get(lotesPendientes_.shift());
    if (!l || !l.pendiente) { i--; continue; }
    esperando_.splice(i, 1); i--;
    tomarLote_(l, w.agente);
    w.responder({ lote: paraAgenteLote_(l) });
    soltarClavesLote_(l);
  }
}
/** Avance de un lote: cada cliente con su estado (solo quien lo inició, o un ADM). */
function estadoLote(db, data, contexto) {
  const x = permiso_(db, contexto, 've');
  if (x.error) return x.error;
  const l = lotes_.get(String((data && data.lote_id) || ''));
  if (!l) return { ok: false, message: 'Ese lote ya no está disponible (se guarda 30 minutos).' };
  if (l.email !== email_(contexto) && !(contexto && contexto.rol === 'ADM')) return { _forbidden: true, message: 'Este lote lo inició otra persona.' };
  const items = l.trabajos.map((id) => { const t = trabajos_.get(id); return t ? { trabajo_id: id, estado: t.estado, paso: t.paso, cliente: t.cliente, rut: t.rut, fin: t.fin, resultado: t.resultado } : { trabajo_id: id, estado: 'VENCIDO' }; });
  return { ok: true, lote_id: l.lote_id, inicio: l.inicio, terminado: items.every((t) => t.estado !== 'EN_CURSO'), items };
}

/** Avance de una revisión (solo quien la inició, o un ADM). */
function estado(db, data, contexto) {
  const x = permiso_(db, contexto, 've');
  if (x.error) return x.error;
  const t = trabajos_.get(String((data && data.trabajo_id) || ''));
  if (!t) return { ok: false, message: 'Esa revisión ya no está disponible (se guarda 30 minutos). Vuelve a revisar.' };
  if (t.email !== email_(contexto) && !(contexto && contexto.rol === 'ADM')) return { _forbidden: true, message: 'Esta revisión la inició otra persona.' };
  return { ok: true, trabajo_id: t.trabajo_id, estado: t.estado, paso: t.paso, cliente: t.cliente, rut: t.rut, agente: t.agente, inicio: t.inicio, fin: t.fin, resultado: t.resultado };
}

/** Para la tarjeta: ¿hay robot de la oficina conectado? */
function general(db, data, contexto) {
  const x = permiso_(db, contexto, 've');
  if (x.error) return x.error;
  const con = conectados_(db);
  return { ok: true, en_servidor: enServidor_(), conectado: con.length > 0, agentes_conectados: con.map((a) => a.nombre), ocupado: !!enCurso_,
    lote: enServidor_() || con.some((a) => soportaLote_(a.agente_id)), lote_max: LOTE_MAX };
}

// --- agentes (equipos de la oficina) -------------------------------------------------------
function soloAdm_(ctx) { return ctx && ctx.rol === 'ADM' ? null : { _forbidden: true, message: 'Solo un administrador configura el robot de la oficina.' }; }
function publicoAgente_(db, a) {
  const s = senales_.get(a.agente_id) || 0;
  return { agente_id: a.agente_id, nombre: a.nombre, fecha_creacion: a.fecha_creacion, ultimo_contacto: s ? new Date(s).toISOString() : (a.ultimo_contacto || ''), conectado: s > Date.now() - CONECTADO_MS || trabajando_(a.agente_id) };
}
function listarAgentes(db, data, contexto) {
  const no = soloAdm_(contexto);
  if (no) return no;
  return { ok: true, agentes: agentes_(db).map((a) => publicoAgente_(db, a)) };
}
/** Crea un agente y devuelve su llave UNA vez (se guarda solo su hash). */
function crearAgente(db, data, contexto) {
  const no = soloAdm_(contexto);
  if (no) return no;
  const nombre = String((data && data.nombre) || '').trim().slice(0, 60) || 'PC de la oficina';
  const llave = 'sgr_' + crypto.randomBytes(32).toString('base64url');
  const a = { agente_id: crypto.randomUUID(), nombre, token_hash: hash_(llave), creado_por: email_(contexto), fecha_creacion: new Date().toISOString(), ultimo_contacto: '', activo: true };
  agregarFila_(db, 'CI_ROBOT_AGENTES', a);
  CI.historial_(db, 'ROBOT_TGR', 'AGENTE', 'Equipo autorizado: ' + nombre, contexto);
  return { ok: true, agente: publicoAgente_(db, a), llave };
}
function revocarAgente(db, data, contexto) {
  const no = soloAdm_(contexto);
  if (no) return no;
  const a = agentes_(db).find((k) => k.agente_id === String((data && data.agente_id) || ''));
  if (!a) return { ok: false, message: 'No se encontró ese equipo.' };
  actualizarFilaPorId_(db, 'CI_ROBOT_AGENTES', 'agente_id', a.agente_id, { activo: false });
  senales_.delete(a.agente_id);
  CI.historial_(db, 'ROBOT_TGR', 'AGENTE', 'Equipo dado de baja: ' + a.nombre, contexto);
  return { ok: true, message: 'Listo: ese equipo ya no puede tomar revisiones.' };
}
function agentePorLlave_(db, llave) {
  if (typeof llave !== 'string' || !/^sgr_[A-Za-z0-9_-]{40,}$/.test(llave)) return null;
  const h = hash_(llave);
  return agentes_(db).find((a) => a.token_hash.length === h.length && crypto.timingSafeEqual(Buffer.from(a.token_hash), Buffer.from(h))) || null;
}
function senal_(db, a) {
  const antes = senales_.get(a.agente_id) || 0;
  senales_.set(a.agente_id, Date.now());
  // A la base, como mucho una vez por minuto.
  if (Date.now() - antes > 60 * 1000) { try { actualizarFilaPorId_(db, 'CI_ROBOT_AGENTES', 'agente_id', a.agente_id, { ultimo_contacto: new Date().toISOString() }); } catch (e) { /* */ } }
}

// Acciones del agente (públicas: sin sesión de persona, con la llave del equipo).
const SIN_LLAVE = { _forbidden: true, message: 'Llave del robot no válida (o el equipo fue dado de baja).' };

/** El agente pide trabajo: responde de inmediato si hay, o espera hasta 20 s. */
function agenteTomar(db, data) {
  const a = agentePorLlave_(db, data && data.agente_token);
  if (!a) return SIN_LLAVE;
  senal_(db, a);
  capacidades_.set(a.agente_id, String((data && data.capacidades) || '').split(',').map((c) => c.trim()).filter(Boolean));
  if (soportaLote_(a.agente_id)) {
    while (lotesPendientes_.length) {
      const l = lotes_.get(lotesPendientes_.shift());
      if (!l || !l.pendiente) continue;
      tomarLote_(l, a);
      const r = { lote: paraAgenteLote_(l) };
      soltarClavesLote_(l);
      return r;
    }
  }
  const iT = pendientes_.findIndex((id) => { const x = trabajos_.get(id); return x && x.pendiente && compatible_(x, a.agente_id); });
  const t = iT === -1 ? null : trabajos_.get(pendientes_.splice(iT, 1)[0]);
  if (t) {
    tomar_(t, a);
    const r = { trabajo: paraAgente_(t) };
    t.clave = '';
    return r;
  }
  return new Promise((responder) => {
    const w = { agente: a, responder };
    esperando_.push(w);
    despacharLote_();
    const v = setTimeout(() => { const i = esperando_.indexOf(w); if (i !== -1) { esperando_.splice(i, 1); senal_(db, a); responder({ trabajo: null }); } }, ESPERA_AGENTE_MS);
    if (v.unref) v.unref();
  });
}
function trabajoDelAgente_(db, data) {
  const a = agentePorLlave_(db, data && data.agente_token);
  if (!a) return { error: SIN_LLAVE };
  senal_(db, a);
  const t = trabajos_.get(String((data && data.trabajo_id) || ''));
  if (!t || t.agente_id !== a.agente_id || t.estado !== 'EN_CURSO') return { error: { ok: false, message: 'Ese trabajo no es de este equipo o ya terminó.' } };
  return { a, t };
}
function agentePaso(db, data) {
  const r = trabajoDelAgente_(db, data);
  if (r.error) return r.error;
  r.t.paso = String((data && data.paso) || '').slice(0, r.t.tipo ? 160 : 120);
  r.t.senal = Date.now();
  return { ok: true };
}
/**
 * Entrega parcial de una descarga (12-11-2026): el PC manda cada archivo apenas lo baja y cómo quedó cada mes. Así, en un
 * pedido de varios meses, la pantalla muestra lo que va llegando y nada se pierde si el PC o el sitio fallan a mitad.
 */
function agenteParcial(db, data) {
  const r = trabajoDelAgente_(db, data);
  if (r.error) return r.error;
  const t = r.t;
  if (!esDescarga_(t)) return { ok: false, message: 'Ese trabajo no recibe archivos.' };
  t.senal = Date.now();
  const d = data || {};
  if (d.archivo) {
    const f = archivoSeguro_(d.archivo, t.tipo);
    if (!f) return { ok: false, message: 'Archivo no válido.' };
    t.parciales = t.parciales || [];
    if (!t.parciales.some((x) => x.nombre === f.nombre) && t.parciales.length < BANCO_ARCHIVOS) { t.parciales.push(f); avisarArchivo_(t, f); }
  }
  if (d.mes) { const m = mesSeguro_(d.mes); if (m) { t.meses_vistos = t.meses_vistos || {}; t.meses_vistos[m.periodo] = m; } }
  return { ok: true };
}
function agenteEntregar(db, data) {
  const r = trabajoDelAgente_(db, data);
  if (r.error) return r.error;
  terminar_(db, r.t, data && data.resultado, { email: r.t.email });
  if (r.t._fin) r.t._fin();
  return { ok: true };
}

// --- cartolas del BCI (Finanzas, 03-11-2026; robotBci.js) ----------------------------------------
// Mismo PC, misma cola y un robot a la vez. Lo que trae (los Excel de las cartolas) queda en memoria 12 horas y solo
// lo ve quien lo pidió; entra a SIGSO por Finanzas › Subir archivos, revisando antes de importar. La clave del banco,
// si la escribieron, se trata igual que la Clave Tributaria: se va con el trabajo y se borra.
// Varios meses (12-11-2026): un pedido puede cubrir hasta MESES_MAX meses con una sola entrada al banco o al SII. Como puede
// tardar (y la idea es dejarlo trabajando), el plazo ya no es fijo: el pedido se da por perdido si el PC pasa SIN_SENAL_MS sin
// dar noticias (cada paso y cada archivo cuentan), con un tope total. Lo traído se guarda DESCARGA_VIDA_MS en memoria.
const BANCO_MAX_MS = 2 * 60 * 60 * 1000;  // tope total de un pedido (12 meses con paciencia)
const SIN_SENAL_MS = 8 * 60 * 1000;        // 4 min para entrar a mano + margen: sin noticias del PC en este tiempo = perdido
const DESCARGA_VIDA_MS = 12 * 60 * 60 * 1000;
const MESES_MAX = 12;
const BANCO_ARCHIVOS = 80;                // 12 meses × hasta 6 cartolas, con holgura

function archivoSeguro_(f, tipo) {
  if (!f || typeof f.base64 !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(f.base64) || f.base64.length > 11000000) return null;
  const nombre = String(f.nombre || '').replace(/[^\w .°-]/g, '').trim().slice(0, 120);
  if (tipo === 'SII_VENTAS') {
    // El detalle del Registro de Ventas: un CSV con el nombre del SII (de ahí SIGSO saca la empresa y el período).
    if (!/^RCV_VENTA_\d{7,8}-[\dkK]_20\d{4}\.csv$/i.test(nombre)) return null;
    return { nombre, rut: String(f.rut || '').replace(/[^\dkK-]/g, '').slice(0, 12), periodo: /^\d{4}-\d{2}$/.test(String(f.periodo || '')) ? f.periodo : '', base64: f.base64 };
  }
  if (f.base64.length > 4500000) return null;
  if (!/\.xlsx?$/i.test(nombre)) return null;
  return { nombre, numero: String(f.numero || '').replace(/\D/g, '').slice(0, 6), fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(f.fecha || '')) ? f.fecha : '', base64: f.base64 };
}
/**
 * Cada archivo que llega se entrega a quien hizo el pedido (Finanzas lo guarda en la bóveda hasta importarlo, E1 09-12-2026):
 * así no depende de la memoria del servidor. Nunca detiene al robot.
 */
function avisarArchivo_(t, f) { try { if (t.alArchivo) t.alArchivo(f); } catch (e) { /* lo traído sigue en el pedido */ } }
/** Cómo quedó un mes (lo que dice el PC), acotado. */
function mesSeguro_(m) {
  if (!m || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m.periodo || ''))) return null;
  return { periodo: m.periodo, estado: String(m.estado || '').replace(/[^A-Z_]/g, '').slice(0, 20) || 'OK', mensaje: String(m.mensaje || '').slice(0, 300),
    numeros: (Array.isArray(m.numeros) ? m.numeros : []).slice(0, 12).map((x) => String(x || '').replace(/\D/g, '').slice(0, 6)) };
}
/** Los meses de un rango ('2026-01' a '2026-03' → 3 meses). */
function listaMeses_(desde, hasta) {
  const out = [];
  let [a, m] = desde.split('-').map(Number);
  for (let k = 0; k < 60; k++) {
    const p = a + '-' + String(m).padStart(2, '0');
    if (p > hasta) break;
    out.push(p);
    if (++m > 12) { m = 1; a++; }
  }
  return out;
}
function terminarBanco_(t, r) {
  const ok = r && r.estado === 'OK';
  // Lo que llegó por partes primero; después lo de la entrega final que no estaba (sin repetir).
  const archivos = (t.parciales || []).slice();
  ((r && r.archivos) || []).slice(0, BANCO_ARCHIVOS).map((f) => archivoSeguro_(f, t.tipo)).filter(Boolean)
    .forEach((f) => { if (archivos.length < BANCO_ARCHIVOS && !archivos.some((x) => x.nombre === f.nombre)) { archivos.push(f); avisarArchivo_(t, f); } });
  t.parciales = null;
  const disponibles = ((r && r.disponibles) || []).slice(0, 60).map((d) => ({ numero: String((d && d.numero) || '').replace(/\D/g, '').slice(0, 6), fecha: /^\d{4}-\d{2}-\d{2}$/.test(String((d && d.fecha) || '')) ? d.fecha : '' }));
  const dg = r && r.diagnostico && typeof r.diagnostico === 'object'
    ? { url: String(r.diagnostico.url || '').slice(0, 300), elementos: (Array.isArray(r.diagnostico.elementos) ? r.diagnostico.elementos : []).slice(0, 80).map((x) => String(x || '').slice(0, 60)),
      formulario: (Array.isArray(r.diagnostico.formulario) ? r.diagnostico.formulario : []).slice(0, 20).map((x) => String(x || '').slice(0, 140)),
      recorrido: (Array.isArray(r.diagnostico.recorrido) ? r.diagnostico.recorrido : []).slice(-40).map((x) => String(x || '').slice(0, 160)) } : null;
  const ruts = ((r && r.ruts) || []).slice(0, 20).map((x) => String(x || '').replace(/[^\dkK-]/g, '').slice(0, 12)).filter(Boolean);
  // Cada mes pedido con su estado: lo que dijo el PC al final, o lo que fue avisando; un mes sin noticias, «sin respuesta».
  const vistos = Object.assign({}, t.meses_vistos || {});
  ((r && r.meses) || []).map(mesSeguro_).filter(Boolean).forEach((m) => { vistos[m.periodo] = m; });
  const meses = t.n_meses > 1 || Object.keys(vistos).length ? listaMeses_(t.periodo, t.hasta || t.periodo).map((p) => vistos[p] || { periodo: p, estado: ok ? 'SIN_DATOS' : 'NO_PEDIDO', mensaje: ok ? '' : 'No alcanzó a pedirse.', numeros: [] }) : [];
  // Un pedido que trajo algo es bueno aunque algo haya faltado (se dice en el mensaje y en cada mes).
  const estado = archivos.length ? 'OK' : ok ? 'SIN_ARCHIVOS' : String((r && r.estado) || 'ERROR').slice(0, 30);
  t.resultado = { estado, mensaje: (String((r && r.mensaje) || '') + (archivos.length && !ok ? ' · ' + archivos.length + ' archivo(s) alcanzaron a llegar antes de que se detuviera.' : '')).slice(0, 400), archivos, disponibles, ruts, meses, diagnostico: dg };
  t.estado = t.resultado.estado === 'OK' ? 'LISTO' : 'DETENIDO';
  t.fin = new Date().toISOString();
  if (enCurso_ === t.trabajo_id) enCurso_ = null;
  try { if (t.alTerminar) t.alTerminar(t.resultado); } catch (e) { /* sin bitácora no se pierden las cartolas */ }
  t.alTerminar = null;
  if (t.vigia) { clearInterval(t.vigia); t.vigia = null; }
  const v = setTimeout(() => trabajos_.delete(t.trabajo_id), DESCARGA_VIDA_MS);
  if (v.unref) v.unref();
}
/** ¿Hay un PC conectado que sepa traer cartolas (o ventas)? ¿Y varios meses de una vez? */
function generalBanco_(db, tipo) {
  const con = conectados_(db);
  const cap = (DESCARGAS[tipo] || DESCARGAS.BCI).cap;
  const sabe = con.some((a) => soporta_(a.agente_id, cap));
  const meses = enServidor_() || con.some((a) => soporta_(a.agente_id, cap) && soporta_(a.agente_id, 'meses'));
  return { en_servidor: enServidor_(), conectado: enServidor_() || sabe, conectado_antiguo: !enServidor_() && con.length > 0 && !sabe, ocupado: !!enCurso_,
    ocupado_en: ocupadoEn_(), meses, meses_max: meses ? MESES_MAX : 1 };
}
/** Qué está haciendo el robot (para la tarjeta del otro robot): «cartolas del BCI 2026-01 a 2026-06», o ''. */
function ocupadoEn_() {
  const t = enCurso_ && trabajos_.get(enCurso_);
  if (!t) return enCurso_ ? 'otra tarea' : '';
  if (!t.tipo) return 'una revisión de la TGR';
  return DESCARGAS[t.tipo].que + ' de ' + t.periodo + (t.hasta && t.hasta !== t.periodo ? ' a ' + t.hasta : '');
}
/**
 * Pide las cartolas de un mes o de varios. d: { email, periodo, hasta?, rut?, rut_empresa?, clave?, alTerminar? }. rut_empresa:
 * con qué empresa entrar cuando el usuario del banco tiene varias («Convenios Relacionados al Usuario»). Sin clave, el robot
 * espera a que alguien entre a mano en el PC de la oficina. Los permisos los revisa Finanzas (bóveda y capacidad).
 */
function iniciarBanco_(db, d) {
  const borrar = () => { d.clave = ''; };
  const tipo = d.tipo === 'SII_VENTAS' ? 'SII_VENTAS' : 'BCI', D = DESCARGAS[tipo];
  const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
  if (!MES.test(String(d.periodo || ''))) { borrar(); return { ok: false, message: tipo === 'BCI' ? 'Elige el mes de las cartolas.' : 'Elige el mes de las ventas.' }; }
  const hasta = d.hasta ? String(d.hasta) : d.periodo;
  if (!MES.test(hasta)) { borrar(); return { ok: false, message: 'Elige hasta qué mes.' }; }
  if (hasta < d.periodo) { borrar(); return { ok: false, message: '«Hasta» no puede ser antes de «Desde».' }; }
  const nMeses = listaMeses_(d.periodo, hasta).length;
  if (nMeses > MESES_MAX) { borrar(); return { ok: false, message: 'Hasta ' + MESES_MAX + ' meses por pedido.' }; }
  const clave = typeof d.clave === 'string' ? d.clave : '';
  if (clave.length > 64) { borrar(); return { ok: false, message: 'La clave es demasiado larga.' }; }
  // En el SII el RUT es el de la empresa: con clave es el de ingreso; sin clave, cuál elegir en el RCV (si se dio).
  const rut = clave || (tipo === 'SII_VENTAS' && d.rut) ? Robot.rutFormulario_(d.rut) : '';
  if (tipo === 'SII_VENTAS' && d.rut && !rut) { borrar(); return { ok: false, message: 'El RUT de la empresa no es válido (ej.: 76123456-7).' }; }
  if (clave && !rut) { borrar(); return { ok: false, message: tipo === 'BCI' ? 'Escribe el RUT con que se entra al banco (ej.: 12345678-9).' : 'Escribe el RUT de la empresa con que se entra al SII (ej.: 76123456-7).' }; }
  const rutEmpresa = d.rut_empresa ? Robot.rutFormulario_(d.rut_empresa) : '';
  if (d.rut_empresa && !rutEmpresa) { borrar(); return { ok: false, message: 'El RUT de la empresa no es válido (ej.: 76123456-7).' }; }
  if (enCurso_) { borrar(); return { ok: false, ocupado: true, message: 'El robot de la oficina está ocupado con ' + ocupadoEn_() + '. Espera que termine y vuelve a intentar.' }; }
  const g = generalBanco_(db, tipo);
  if (!g.conectado) {
    borrar();
    return { ok: false, sin_agente: true, message: g.conectado_antiguo ? 'El programa del PC de la oficina es de una versión anterior: actualízalo y reinícialo para traer ' + D.que + '.' : 'El robot de la oficina no está conectado: enciende el programa en el PC de la oficina.' };
  }
  if (nMeses > 1 && !g.meses) { borrar(); return { ok: false, sin_agente: true, message: 'El programa del PC de la oficina todavía no sabe traer varios meses de una vez (se actualiza solo en unos minutos). Mientras, pide un mes.' }; }
  const t = { trabajo_id: crypto.randomUUID(), tipo, email: String(d.email || '').toLowerCase(), periodo: d.periodo, hasta, n_meses: nMeses, rut, rut_empresa: rutEmpresa, cliente: null, estado: 'EN_CURSO',
    paso: 'Esperando al robot de la oficina', inicio: new Date().toISOString(), fin: '', resultado: null, agente: '', clave, asistido: !clave, alTerminar: d.alTerminar || null, alArchivo: d.alArchivo || null, senal: Date.now() };
  borrar();
  trabajos_.set(t.trabajo_id, t);
  enCurso_ = t.trabajo_id;
  t.promesa = new Promise((fin) => { t._fin = fin; });
  if (enServidor_()) {
    const revisor = tipo === 'SII_VENTAS' ? (revisorSii_ || require('./robotSii').traerVentas) : (revisorBanco_ || require('./robotBci').traerCartolas);
    const c = t.clave;
    t.clave = '';
    const parte = (data) => { if (t.estado === 'EN_CURSO') agenteParcialLocal_(t, data); };
    Promise.resolve().then(() => revisor({ rut, clave: c, periodo: t.periodo, hasta: t.hasta, rutEmpresa }, {
      alPaso: (p) => { t.paso = String(p || '').slice(0, 160); t.senal = Date.now(); },
      alArchivo: (f) => parte({ archivo: f }), alMes: (m) => parte({ mes: m })
    }))
      .then((r) => terminar_(db, t, r), (e) => terminar_(db, t, { estado: 'ERROR', mensaje: 'El robot falló: ' + String((e && e.message) || e).slice(0, 200) }))
      .then(() => t._fin());
    return { ok: true, trabajo_id: t.trabajo_id };
  }
  t.pendiente = true;
  pendientes_.push(t.trabajo_id);
  despachar_(db);
  const v1 = setTimeout(() => { if (t.pendiente) { quitar_(t.trabajo_id); terminar_(db, t, { estado: 'SIN_AGENTE', mensaje: 'El robot de la oficina no tomó el pedido: puede estar apagado o sin internet.' }); t._fin(); } }, TOMA_MAX_MS);
  if (v1.unref) v1.unref();
  // Vigía: sin noticias del PC por un rato (o pasado el tope total), el pedido se da por perdido; lo ya llegado se conserva.
  const tope = Date.now() + BANCO_MAX_MS;
  t.vigia = setInterval(() => {
    if (t.estado !== 'EN_CURSO') { clearInterval(t.vigia); return; }
    if (Date.now() - t.senal > SIN_SENAL_MS || Date.now() > tope) {
      terminar_(db, t, { estado: 'SIN_RESPUESTA', mensaje: Date.now() > tope ? 'El pedido superó el tiempo máximo (2 horas).' : 'El robot de la oficina dejó de dar noticias por más de ' + Math.round(SIN_SENAL_MS / 60000) + ' minutos (¿se apagó el PC o se cortó internet?).' });
      t._fin();
    }
  }, 15 * 1000);
  if (t.vigia.unref) t.vigia.unref();
  return { ok: true, trabajo_id: t.trabajo_id };
}
/** Lo mismo que agenteParcial, cuando el robot corre aquí (pruebas). */
function agenteParcialLocal_(t, d) {
  t.senal = Date.now();
  if (d.archivo) { const f = archivoSeguro_(d.archivo, t.tipo); if (f) { t.parciales = t.parciales || []; if (!t.parciales.some((x) => x.nombre === f.nombre)) { t.parciales.push(f); avisarArchivo_(t, f); } } }
  if (d.mes) { const m = mesSeguro_(d.mes); if (m) { t.meses_vistos = t.meses_vistos || {}; t.meses_vistos[m.periodo] = m; } }
}
/** Los archivos sin su contenido (la pantalla pregunta seguido: el contenido se pide aparte, uno a uno). */
function sinContenido_(l) { return (l || []).map((f) => { const c = Object.assign({}, f); delete c.base64; c.kb = Math.max(1, Math.round((f.base64 || '').length * 0.75 / 1024)); return c; }); }
/** Avance de un pedido (solo quien lo pidió): lo que ya llegó, mes a mes, aunque siga trabajando. */
function estadoBanco_(id, email, tipo) {
  const tp = tipo === 'SII_VENTAS' ? 'SII_VENTAS' : 'BCI';
  const t = trabajos_.get(String(id || ''));
  if (!t || t.tipo !== tp) return { ok: false, message: 'Ese pedido ya no está disponible (se guarda 12 horas). Vuelve a pedir ' + DESCARGAS[tp].que + '.' };
  if (t.email !== String(email || '').toLowerCase()) return { _forbidden: true, message: 'Ese pedido lo hizo otra persona.' };
  const resultado = t.resultado ? Object.assign({}, t.resultado, { archivos: sinContenido_(t.resultado.archivos) }) : null;
  const avance = t.estado === 'EN_CURSO' ? { archivos: sinContenido_(t.parciales), meses: Object.values(t.meses_vistos || {}) } : null;
  return { ok: true, trabajo_id: t.trabajo_id, periodo: t.periodo, hasta: t.hasta || t.periodo, n_meses: t.n_meses || 1, asistido: t.asistido, estado: t.estado, paso: t.paso, agente: t.agente,
    inicio: t.inicio, fin: t.fin, resultado, avance };
}
/** El contenido de un archivo traído (por su nombre), solo para quien lo pidió. Sirve mientras trabaja y después. */
function archivoBanco_(id, email, tipo, nombre) {
  const tp = tipo === 'SII_VENTAS' ? 'SII_VENTAS' : 'BCI';
  const t = trabajos_.get(String(id || ''));
  if (!t || t.tipo !== tp) return { ok: false, message: 'Ese pedido ya no está disponible (se guarda 12 horas).' };
  if (t.email !== String(email || '').toLowerCase()) return { _forbidden: true, message: 'Ese pedido lo hizo otra persona.' };
  const f = ((t.resultado && t.resultado.archivos) || t.parciales || []).find((x) => x.nombre === String(nombre || ''));
  if (!f) return { ok: false, message: 'Ese archivo no está en el pedido.' };
  return { ok: true, archivo: f };
}
/**
 * El último pedido de esta persona (de las 12 horas que se guardan), o null. Sirve cuando la respuesta de «Traer» no llegó
 * a la pantalla (internet lento, servidor reiniciando) y para volver a la pantalla después de dejar al robot trabajando.
 */
function ultimoBanco_(email, tipo) {
  const tp = tipo === 'SII_VENTAS' ? 'SII_VENTAS' : 'BCI';
  const e = String(email || '').toLowerCase();
  let ult = null;
  for (const t of trabajos_.values()) if (t.tipo === tp && t.email === e && (!ult || t.inicio > ult.inicio)) ult = t;
  return ult ? estadoBanco_(ult.trabajo_id, e, tp) : null;
}

// Solo para tests.
function _usarBanco(revisor) { revisorBanco_ = revisor || null; }
function _usarSii(revisor) { revisorSii_ = revisor || null; }
function _usar(revisor) { revisor_ = revisor || null; }
function _esperar(id) { const t = trabajos_.get(id); return t ? t.promesa : Promise.resolve(); }
function _reiniciar() { trabajos_.clear(); enCurso_ = null; pendientes_.length = 0; esperando_.length = 0; senales_.clear(); revisor_ = null; revisorBanco_ = null; revisorSii_ = null; capacidades_.clear(); lotes_.clear(); lotesPendientes_.length = 0; }
function _esperarLote(id) { const l = lotes_.get(id); return l ? Promise.all(l.trabajos.map((t) => _esperar(t))).then(() => l.promesa) : Promise.resolve(); }

module.exports = { iniciarBanco_, estadoBanco_, archivoBanco_, ultimoBanco_, generalBanco_, agenteParcial, _usarBanco, _usarSii, revisarLote, estadoLote, _esperarLote, revisar, estado, general, listarAgentes, crearAgente, revocarAgente, agenteTomar, agentePaso, agenteEntregar, _usar, _esperar, _reiniciar };
