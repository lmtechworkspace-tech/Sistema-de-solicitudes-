'use strict';

/**
 * usoSigso.js — la pantalla «Uso de SIGSO» (U3, 17-12-2026; propuesta «Uso de SIGSO y videos
 * validados», documentacion/uso-y-videos/; decisiones D3-A, D4-A y D5-A).
 *
 * Lee lo que junta logica/usoModulos.js (una fila por persona, módulo y día con visitas y
 * segundos a la vista) y el contador de videos de la Biblioteca (U1). Solo lo ve un
 * administrador (ADM o super admin): Administración › Salud y reportes › Uso de SIGSO.
 *  - resumen: por módulo (personas, visitas, tiempo) y por persona (último ingreso, días
 *    activos, módulos que usa y su contador de videos), más las personas activas por día.
 *  - persona: la ficha de una persona: módulos por semana y, en la Biblioteca, qué videos
 *    abrió, vio, confirmó y qué evaluaciones aprobó. La usa también Personas y accesos.
 * No hay datos de qué se escribe ni de qué se mira dentro de cada módulo: solo módulo y tiempo.
 */

const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorForbidden, errorValidacion } = require('./errores');

const PERIODOS = [7, 30, 90];

function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (e) { return []; } }
function si_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function correo_(e) { return String(e || '').trim().toLowerCase(); }
function correos_(v) {
  if (Array.isArray(v)) return v.map(correo_).filter(Boolean);
  const t = String(v || '').trim();
  if (!t) return [];
  try { const j = JSON.parse(t); if (Array.isArray(j)) return j.map(correo_).filter(Boolean); } catch (e) { /* texto */ }
  return t.split(/[,;\s]+/).map(correo_).filter(Boolean);
}
function esAdmin_(ctx) { return !!ctx && (ctx.rol === 'ADM' || ctx.super_admin === true); }
function diaChile_(t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }); }
function periodo_(data) { const d = Number(data && data.dias); return PERIODOS.indexOf(d) !== -1 ? d : 30; }
// Lunes de la semana de una fecha AAAA-MM-DD.
function lunes_(fecha) {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Filas de uso desde una fecha (SQL directo: la tabla crece todos los días). */
function filasUso_(db, desde) {
  let filas;
  try {
    filas = db.prepare('SELECT "usuario_email", "cuenta_id", "modulo", "fecha", "visitas", "segundos", "ultima" FROM "USO_MODULOS" WHERE "fecha" >= ?')
      .all(JSON.stringify(desde));
  } catch (e) { return []; }
  const p = (v) => { try { return JSON.parse(v); } catch (e) { return v; } };
  return filas.map((f) => ({
    email: correo_(p(f.usuario_email)), cuenta_id: String(p(f.cuenta_id) || ''), modulo: String(p(f.modulo) || ''),
    fecha: String(p(f.fecha) || ''), visitas: Number(p(f.visitas)) || 0, segundos: Number(p(f.segundos)) || 0, ultima: String(p(f.ultima) || '')
  }));
}
function desdeRegistro_(db) {
  try {
    const r = db.prepare('SELECT MIN("fecha") AS f FROM "USO_MODULOS"').get();
    return r && r.f ? String(JSON.parse(r.f)) : '';
  } catch (e) { return ''; }
}

/** Cuentas activas con sus correos y su ficha (nombre y cargo del Directorio, si hay). */
function cuentas_(db) {
  const fichas = new Map();
  leer_(db, 'SGC_PERSONAS').filter((p) => si_(p.activa)).forEach((p) => { if (p.usuario_email) fichas.set(correo_(p.usuario_email), p); });
  return leer_(db, 'CUENTAS_PORTAL').filter((c) => c.activo === undefined || c.activo === '' || si_(c.activo)).map((c) => {
    const mails = correos_(c.emails);
    if (!mails.length && c.usuario) mails.push(correo_(c.usuario));
    const ficha = mails.map((m) => fichas.get(m)).find(Boolean);
    return { cuenta_id: c.cuenta_id, correos: mails, nombre: (ficha && ficha.nombre) || c.nombre || mails[0] || c.usuario || '',
      cargo: (ficha && ficha.cargo) || c.cargo || '', rol: c.rol || '', ultimo_acceso: c.ultimo_acceso || '' };
  });
}
function cuentaDe_(cuentas, fila) {
  return cuentas.find((c) => (fila.cuenta_id && c.cuenta_id === fila.cuenta_id) || c.correos.indexOf(fila.email) !== -1) || null;
}
/** El contador de videos de cada persona (U1), por correo principal. */
function contadores_(db, ctx) {
  try {
    const r = require('./biblioteca').getAvance(db, { dias: 90 }, Object.assign({}, ctx, { rol: 'ADM' }));
    if (!r || !r.personas) return new Map();
    return new Map(r.personas.map((p) => [correo_(p.email), { confirmados: p.confirmados, total: p.total_videos, pct: p.pct_videos,
      vistos_sin_confirmar: p.vistos_sin_confirmar, solo_abiertos: p.solo_abiertos }]));
  } catch (e) { return new Map(); }
}

function resumen(db, data, ctx) {
  if (!esAdmin_(ctx)) return errorForbidden('Solo un administrador ve el uso de SIGSO.');
  const dias = periodo_(data);
  const ahora = Date.now();
  const hoy = diaChile_(ahora);
  const desde = diaChile_(ahora - (dias - 1) * 86400000);
  const filas = filasUso_(db, desde);
  const cuentas = cuentas_(db);
  const cont = contadores_(db, ctx);

  const mods = new Map();
  const per = new Map(cuentas.map((c) => [c.cuenta_id, { c, dias: new Set(), visitas: 0, segundos: 0, mods: new Map(), ultima: '' }]));
  const porDia = new Map();
  filas.forEach((f) => {
    const c = cuentaDe_(cuentas, f);
    const quien = c ? c.cuenta_id : 'correo:' + f.email;
    if (!mods.has(f.modulo)) mods.set(f.modulo, { modulo: f.modulo, personas: new Set(), visitas: 0, segundos: 0, ultimo: '' });
    const m = mods.get(f.modulo);
    m.personas.add(quien); m.visitas += f.visitas; m.segundos += f.segundos;
    if (f.ultima > m.ultimo) m.ultimo = f.ultima;
    if (!porDia.has(f.fecha)) porDia.set(f.fecha, new Set());
    porDia.get(f.fecha).add(quien);
    if (!c) return;
    const p = per.get(c.cuenta_id);
    p.dias.add(f.fecha); p.visitas += f.visitas; p.segundos += f.segundos;
    if (f.ultima > p.ultima) p.ultima = f.ultima;
    p.mods.set(f.modulo, (p.mods.get(f.modulo) || 0) + f.segundos + f.visitas * 30);
  });

  const serie = [];
  for (let i = dias - 1; i >= 0; i--) {
    const d = diaChile_(ahora - i * 86400000);
    serie.push({ fecha: d, personas: porDia.has(d) ? porDia.get(d).size : 0 });
  }
  const personas = Array.from(per.values()).map((p) => {
    const ct = p.c.correos.map((m) => cont.get(m)).find(Boolean) || null;
    return {
      cuenta_id: p.c.cuenta_id, nombre: p.c.nombre, cargo: p.c.cargo,
      ultimo_ingreso: p.c.ultimo_acceso || p.ultima, ultimo_uso: p.ultima,
      dias_activos: p.dias.size, visitas: p.visitas, segundos: p.segundos,
      modulos: Array.from(p.mods.entries()).sort((a, b) => b[1] - a[1]).map((x) => x[0]),
      videos: ct
    };
  }).sort((a, b) => b.dias_activos - a.dias_activos || b.segundos - a.segundos || a.nombre.localeCompare(b.nombre, 'es'));

  return {
    dias, desde, hasta: hoy, desde_registro: desdeRegistro_(db),
    resumen: {
      cuentas: cuentas.length,
      activas: personas.filter((p) => p.dias_activos > 0).length,
      sin_uso: personas.filter((p) => !p.dias_activos).length,
      hoy: porDia.has(hoy) ? porDia.get(hoy).size : 0,
      segundos: filas.reduce((s, f) => s + f.segundos, 0)
    },
    modulos: Array.from(mods.values()).map((m) => ({ modulo: m.modulo, personas: m.personas.size, visitas: m.visitas, segundos: m.segundos, ultimo: m.ultimo }))
      .sort((a, b) => b.personas - a.personas || b.segundos - a.segundos),
    personas,
    serie
  };
}

const NIVEL_TXT = { ABIERTO: 'Lo abrió', VISTO: 'Lo vio', CONFIRMADO: 'Lo confirmó' };
const NIVEL_ORDEN = { ABIERTO: 1, VISTO: 2, CONFIRMADO: 3 };

/** La ficha de uso de una persona: módulos por semana y su Biblioteca. */
function persona(db, data, ctx) {
  if (!esAdmin_(ctx)) return errorForbidden('Solo un administrador ve el uso de SIGSO.');
  const id = String((data && data.cuenta_id) || '').trim();
  const cuentas = cuentas_(db);
  const c = cuentas.find((x) => x.cuenta_id === id);
  if (!c) return errorValidacion('cuenta_id', 'Esa cuenta no existe o está desactivada.');
  const ahora = Date.now();
  const semanas = 8;
  const desde = lunes_(diaChile_(ahora - (semanas - 1) * 7 * 86400000));
  const mios = new Set(c.correos);
  const filas = filasUso_(db, desde).filter((f) => f.cuenta_id === c.cuenta_id || mios.has(f.email));

  const lunesLista = [];
  for (let i = semanas - 1; i >= 0; i--) lunesLista.push(lunes_(diaChile_(ahora - i * 7 * 86400000)));
  const porMod = new Map();
  const dias = new Set();
  let ultima = '';
  filas.forEach((f) => {
    dias.add(f.fecha);
    if (f.ultima > ultima) ultima = f.ultima;
    if (!porMod.has(f.modulo)) porMod.set(f.modulo, { modulo: f.modulo, visitas: 0, segundos: 0, ultimo: '', semanas: lunesLista.map(() => 0) });
    const m = porMod.get(f.modulo);
    m.visitas += f.visitas; m.segundos += f.segundos;
    if (f.ultima > m.ultimo) m.ultimo = f.ultima;
    const i = lunesLista.indexOf(lunes_(f.fecha));
    if (i !== -1) m.semanas[i] += f.segundos;
  });

  // Biblioteca: el nivel más alto de cada video y las evaluaciones aprobadas.
  const B = require('./biblioteca');
  const titulos = new Map();
  try { B.materialesTodos_(db).forEach((m) => titulos.set(m.material_id, m)); } catch (e) { /* sin biblioteca */ }
  const porVideo = new Map();
  leer_(db, 'BIBLIOTECA_VISTAS').filter((v) => mios.has(correo_(v.usuario_email))).forEach((v) => {
    const n = String(v.nivel || 'ABIERTO').toUpperCase();
    const prev = porVideo.get(v.material_id);
    if (prev && NIVEL_ORDEN[prev.nivel] >= (NIVEL_ORDEN[n] || 1)) return;
    const m = titulos.get(v.material_id) || {};
    porVideo.set(v.material_id, { codigo: v.codigo || m.codigo || '', titulo: m.titulo || v.codigo || '', empresa: m.empresa || '',
      nivel: NIVEL_ORDEN[n] ? n : 'ABIERTO', nivel_txt: NIVEL_TXT[n] || NIVEL_TXT.ABIERTO,
      fecha: v.confirmado_en || v.visto_en || v.actualizado_en || v.fecha || '' });
  });
  const certificados = leer_(db, 'BIBLIOTECA_CERTIFICADOS').filter((x) => si_(x.activo) && mios.has(correo_(x.usuario_email)))
    .map((x) => ({ folio: x.folio || '', codigo: x.codigo || '', titulo: x.titulo || x.codigo || '', fecha: x.fecha || '', pct: Number(x.pct) || 0 }))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const ct = contadores_(db, ctx);
  return {
    cuenta_id: c.cuenta_id, nombre: c.nombre, cargo: c.cargo, ultimo_ingreso: c.ultimo_acceso || ultima,
    desde_registro: desdeRegistro_(db), semanas: lunesLista,
    dias_activos: dias.size,
    modulos: Array.from(porMod.values()).sort((a, b) => b.segundos - a.segundos || b.visitas - a.visitas),
    videos: c.correos.map((m) => ct.get(m)).find(Boolean) || null,
    biblioteca: Array.from(porVideo.values()).sort((a, b) => NIVEL_ORDEN[b.nivel] - NIVEL_ORDEN[a.nivel] || String(b.fecha).localeCompare(String(a.fecha))),
    certificados
  };
}

module.exports = { resumen, persona, PERIODOS };
