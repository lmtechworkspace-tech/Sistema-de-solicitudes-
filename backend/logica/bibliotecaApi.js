'use strict';

/**
 * bibliotecaApi.js — API de solo lectura de los videos de la Biblioteca
 * (2026-12-07), para que otro sistema interno del grupo muestre o copie los
 * videos sin entrar a SIGSO.
 *
 *   GET /v1/biblioteca/videos            todos los videos que se pueden compartir
 *   GET /v1/biblioteca/videos/<CÓDIGO>   uno solo (GDE-13, RLD-01…)
 *
 * Acceso con una CLAVE DE API (cabecera «Authorization: Bearer <clave>» o
 * «X-Api-Key: <clave>»; nunca en la URL, para que no quede en registros). Las
 * claves las crea y revoca un administrador desde Biblioteca › Catálogo; se
 * muestran UNA sola vez y aquí se guarda solo su huella (SHA-256).
 *
 * Qué sale: lo mismo que el personal puede enviar a un cliente — material
 * VIGENTE, con link, para todo el personal (no restringido) y que no es
 * Interno. Lo retirado, interno, en revisión o sin archivo NO sale nunca.
 *
 * Estable: el código de cada video no cambia y el link de Drive tampoco
 * (las versiones nuevas se suben encima del mismo archivo). Rápido: ETag
 * (responde 304 sin cuerpo si nada cambió), Cache-Control de 60 s y filtro
 * «desde» para traer solo lo actualizado.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const B = require('./biblioteca');

const PREFIJO = 'sigso_bib_';
const LIMITE_POR_MINUTO = 300;

function leerSeguro_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function huella_(clave) { return crypto.createHash('sha256').update(String(clave)).digest('hex'); }

// --- Claves ---------------------------------------------------------------------------------
// Solo super admin o ADM: una clave abre el catálogo a otro sistema.
function puedeGestionar_(contexto) { return !!contexto && (contexto.super_admin === true || contexto.rol === 'ADM'); }
function sinPermiso_() { return { _forbidden: true, message: 'Solo un administrador de SIGSO gestiona las claves de API.' }; }

// Alcance de la clave (2026-12-14): 'clientes' (lo que se envía a clientes) o
// 'clientes+interno' (además el material interno: para plataformas internas del grupo,
// como la intranet de RLD). Las claves de antes ('biblioteca') son solo clientes.
const ALCANCE_INTERNO = 'clientes+interno';
function incluyeInterno_(c) { return !!c && c.alcance === ALCANCE_INTERNO; }
function vistaClave_(c) {
  return {
    clave_id: c.clave_id, nombre: c.nombre, prefijo: c.prefijo, creada_por: c.creada_por, creada_en: c.creada_en,
    ultimo_uso: c.ultimo_uso || '', activa: esVerdadero_(c.activa), revocada_en: c.revocada_en || '',
    incluye_interno: incluyeInterno_(c)
  };
}
function siNo_(v) { return v === true || v === 'true' || v === 'on' || v === 1 || v === '1'; }

function getClaves(db, data, contexto) {
  if (!puedeGestionar_(contexto)) return sinPermiso_();
  const lista = leerSeguro_(db, 'API_CLAVES').map(vistaClave_)
    .sort((a, b) => (b.activa - a.activa) || String(b.creada_en).localeCompare(String(a.creada_en)));
  return { claves: lista, base: 'https://api.ctrly.cl/v1/biblioteca/videos' };
}

/** Crea una clave: se devuelve completa SOLO esta vez. */
function crearClave(db, data, contexto) {
  if (!puedeGestionar_(contexto)) return sinPermiso_();
  const nombre = texto_(data && data.nombre, 80);
  if (!nombre) return { _validationError: true, message: 'Ponle un nombre: el sistema o la persona que la usará.', fields: { nombre: 'requerido' } };
  const clave = PREFIJO + crypto.randomBytes(24).toString('base64url');
  const fila = {
    clave_id: crypto.randomUUID(), nombre, prefijo: clave.slice(0, PREFIJO.length + 6), hash: huella_(clave), alcance: siNo_(data && data.incluye_interno) ? ALCANCE_INTERNO : 'clientes',
    creada_por: String(contexto.email || '').toLowerCase(), creada_en: new Date().toISOString(), ultimo_uso: '', usos: 0, activa: true,
    revocada_por: '', revocada_en: ''
  };
  agregarFila_(db, 'API_CLAVES', fila);
  return { clave, ...vistaClave_(fila) };
}

function revocarClave(db, data, contexto) {
  if (!puedeGestionar_(contexto)) return sinPermiso_();
  const id = texto_(data && data.clave_id, 60);
  const c = leerSeguro_(db, 'API_CLAVES').find((x) => x.clave_id === id);
  if (!c) return { _validationError: true, message: 'Esa clave no existe.' };
  actualizarFilaPorId_(db, 'API_CLAVES', 'clave_id', id, { activa: false, revocada_por: String(contexto.email || '').toLowerCase(), revocada_en: new Date().toISOString() });
  cacheClaves_.clear();
  return { revocada: true };
}

/** Cambiar qué entrega una clave que ya existe (sin cambiar la clave misma). */
function cambiarAlcance(db, data, contexto) {
  if (!puedeGestionar_(contexto)) return sinPermiso_();
  const id = texto_(data && data.clave_id, 60);
  const c = leerSeguro_(db, 'API_CLAVES').find((x) => x.clave_id === id);
  if (!c) return { _validationError: true, message: 'Esa clave no existe.' };
  if (!esVerdadero_(c.activa)) return { _validationError: true, message: 'Esa clave está revocada.' };
  const alcance = siNo_(data && data.incluye_interno) ? ALCANCE_INTERNO : 'clientes';
  actualizarFilaPorId_(db, 'API_CLAVES', 'clave_id', id, { alcance });
  cacheClaves_.clear();
  return { incluye_interno: alcance === ALCANCE_INTERNO };
}

// Huella → clave, por 30 s (para no leer la tabla en cada pedido). Revocar limpia el caché.
const cacheClaves_ = new Map();
const usoAnotado_ = new Map();
const ventanas_ = new Map();

/** Valida la clave del pedido. Devuelve { clave } o { status, error }. */
function autenticar(db, cabeceras) {
  const auth = String(cabeceras.authorization || '');
  const valor = (/^Bearer\s+(\S+)$/i.exec(auth) || [])[1] || String(cabeceras['x-api-key'] || '').trim();
  if (!valor) return { status: 401, error: 'Falta la clave de API (cabecera Authorization: Bearer <clave>).' };
  const h = huella_(valor);
  let c = cacheClaves_.get(h);
  if (!c || Date.now() - c.leida > 30000) {
    const fila = leerSeguro_(db, 'API_CLAVES').find((x) => x.hash === h);
    c = { fila: fila || null, leida: Date.now() };
    cacheClaves_.set(h, c);
  }
  if (!c.fila || !esVerdadero_(c.fila.activa)) return { status: 401, error: 'Clave de API inválida o revocada.' };
  // Límite simple por clave: protege al servidor si el otro sistema entra en un bucle.
  const minuto = Math.floor(Date.now() / 60000);
  const v = ventanas_.get(h);
  if (!v || v.minuto !== minuto) ventanas_.set(h, { minuto, n: 1 });
  else if (++v.n > LIMITE_POR_MINUTO) return { status: 429, error: 'Demasiadas consultas: máximo ' + LIMITE_POR_MINUTO + ' por minuto.' };
  // Último uso: se anota a lo más una vez por minuto (no escribir en cada pedido).
  if ((usoAnotado_.get(h) || 0) < Date.now() - 60000) {
    usoAnotado_.set(h, Date.now());
    try {
      actualizarFilaPorId_(db, 'API_CLAVES', 'clave_id', c.fila.clave_id, { ultimo_uso: new Date().toISOString(), usos: (Number(c.fila.usos) || 0) + 1 });
      c.fila.usos = (Number(c.fila.usos) || 0) + 1;
    } catch (err) { /* el pedido vale aunque no se anote */ }
  }
  return { clave: c.fila };
}

// --- Videos ---------------------------------------------------------------------------------
function driveId_(link) { return (/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(link || '') || [])[1] || ''; }
function youtubeId_(link) { return (/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(link || '') || [])[1] || ''; }
function enlaces_(link) {
  const id = driveId_(link);
  if (!id) {
    // YouTube (capítulos del podcast) o una página web (cursos): sin descarga directa.
    const yt = youtubeId_(link);
    if (yt) return { fuente: 'youtube', drive_id: null, ver: 'https://www.youtube.com/watch?v=' + yt, incrustar: 'https://www.youtube.com/embed/' + yt, descargar: null, miniatura: 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg' };
    if (/^https:\/\/[^\s"'<>]+$/.test(link || '')) return { fuente: 'web', drive_id: null, ver: link, incrustar: null, descargar: null, miniatura: null };
    return null;
  }
  return {
    fuente: 'drive',
    drive_id: id,
    ver: 'https://drive.google.com/file/d/' + id + '/view',
    incrustar: 'https://drive.google.com/file/d/' + id + '/preview',
    descargar: null, // 23-12: los videos son solo para ver; el campo sigue para no romper a quien ya lo lee
    miniatura: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w640'
  };
}
function segundos_(d) {
  const p = String(d || '').split(':').map(Number);
  if (!p.length || p.some((x) => !Number.isFinite(x))) return null;
  return p.reduce((acc, x) => acc * 60 + x, 0);
}
// Fecha dd/mm/aaaa → aaaa-mm-dd (para que el otro sistema no tenga que adivinar el formato).
function iso_(f) { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(f || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : (f || ''); }

function esInterno_(m) { return m.empresa === 'Interno' || m.tipo === 'interno' || m.estado === 'INTERNO'; }
/**
 * ¿Sale por la API? conInterno: la clave también recibe el material interno (vigente o
 * marcado «Interno», con link). Lo restringido a mano a ciertas personas o áreas no sale
 * nunca; lo interno sin decisión guardada (por defecto solo administración) sí, a esas claves.
 */
function seComparte_(m, conInterno) {
  if (!esVerdadero_(m.activa) || !enlaces_(m.link)) return false;
  // 17-12 (U2): un video nuevo en revisión todavía no existe para otros sistemas.
  if (B.enRevision_(m)) return false;
  if (esInterno_(m)) {
    if (!conInterno || (m.estado !== 'VIGENTE' && m.estado !== 'INTERNO')) return false;
    const a = B.acceso_(m);
    return a.modo === 'todos' || a.por_defecto;
  }
  return m.estado === 'VIGENTE' && B.acceso_(m).modo === 'todos';
}
// La marca del material interno sale de su grupo o título («Procesos internos RLD»).
function marca_(m) {
  if (!esInterno_(m)) return m.empresa;
  const t = (m.grupo || '') + ' ' + (m.titulo || '') + ' ' + (m.publico || '');
  if (/\bRLD\b|Gesti[oó]n Integral/i.test(t)) return 'RLD';
  if (/\bGDE\b/i.test(t)) return 'GDE';
  if (/HomePymes|\bHP\b/i.test(t)) return 'HomePymes Digital';
  if (/\bAyB\b/i.test(t)) return 'AyB';
  return '';
}

function versiones_(db) {
  const por = new Map();
  leerSeguro_(db, 'BIBLIOTECA_VERSIONES').forEach((v) => {
    if (!por.has(v.material_id)) por.set(v.material_id, []);
    por.get(v.material_id).push({ numero: Number(v.numero) || 0, fecha: iso_(v.fecha), cambios: v.cambios || '' });
  });
  por.forEach((l) => l.sort((a, b) => b.numero - a.numero));
  return por;
}

const TIPOS = { comercial: 'Comercial', capacitacion: 'Capacitación', soporte: 'Soporte', redes: 'Redes sociales', curso: 'Curso web', interno: 'Interno' };

function video_(m, vers) {
  const historial = vers.get(m.material_id) || [];
  const wa = enlaces_(m.link_whatsapp);
  return {
    // uso: 'clientes' (se puede mostrar o enviar a clientes) o 'interno' (solo personal del grupo).
    uso: esInterno_(m) ? 'interno' : 'clientes', marca: marca_(m),
    codigo: m.codigo, titulo: m.titulo, empresa: m.empresa, tipo: m.tipo, tipo_nombre: TIPOS[m.tipo] || '', grupo: m.grupo || '',
    para_quien: m.publico || '', cuando_enviarlo: m.cuando || '',
    duracion: m.duracion || '', duracion_segundos: segundos_(m.duracion), formato: m.formato || '',
    version: historial.length ? historial[0].numero : 1, version_fecha: iso_(m.version_fecha),
    actualizado_en: m.fecha_actualizacion || m.creado_en || '',
    ...enlaces_(m.link),
    whatsapp: wa,
    resumen: m.resumen || '',
    claves: String(m.claves || '').split(/\r?\n|•/).map((x) => x.trim()).filter(Boolean),
    enviar_a: m.enviar_a || '', no_enviar: m.no_enviar || '',
    relacionados: String(m.relacionados || '').split(/[\s,;]+/).filter(Boolean),
    versiones: historial
  };
}

const ORDEN_EMPRESAS = ['GDE', 'RLD', 'HomePymes Digital', 'AyB', 'Vida de Contratistas'];

/**
 * Lista con filtros opcionales: empresa (también la marca de lo interno), tipo, uso
 * (clientes | interno) y desde (ISO: actualizados desde esa fecha). opciones.interno:
 * la clave recibe también el material interno.
 */
function listar(db, filtros, opciones) {
  const f = filtros || {};
  const conInterno = !!(opciones && opciones.interno);
  const empresa = texto_(f.empresa, 60).toLowerCase();
  const tipo = texto_(f.tipo, 30).toLowerCase();
  const uso = texto_(f.uso, 20).toLowerCase();
  const desde = f.desde ? Date.parse(f.desde) : NaN;
  if (f.desde && isNaN(desde)) return { status: 400, error: 'El parámetro «desde» debe ser una fecha ISO (2026-12-01 o 2026-12-01T10:00:00Z).' };
  const vers = versiones_(db);
  const todos = leerSeguro_(db, 'BIBLIOTECA_MATERIAL').filter((m) => seComparte_(m, conInterno));
  const videos = todos
    .filter((m) => !empresa || String(m.empresa).toLowerCase() === empresa || String(marca_(m)).toLowerCase() === empresa)
    .filter((m) => !tipo || m.tipo === tipo)
    .filter((m) => !uso || (uso === 'interno') === esInterno_(m))
    .map((m) => video_(m, vers))
    .filter((v) => isNaN(desde) || Date.parse(v.actualizado_en) >= desde)
    .sort((a, b) => ORDEN_EMPRESAS.indexOf(a.empresa) - ORDEN_EMPRESAS.indexOf(b.empresa) || a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
  // Lo que ya no se puede compartir (retirado, interno…): para que el otro sistema lo saque.
  const visibles = new Set(todos.map((m) => m.codigo));
  // (A una clave solo de clientes, los internos ni se nombran: nunca salieron por ahí.)
  const no_disponibles = leerSeguro_(db, 'BIBLIOTECA_MATERIAL').filter((m) => (conInterno || !esInterno_(m)) && !B.enRevision_(m))
    .map((m) => m.codigo).filter((c) => c && !visibles.has(c)).sort();
  return { data: { total: videos.length, incluye_interno: conInterno, videos, no_disponibles, generado_en: new Date().toISOString() } };
}

function uno(db, codigo, opciones) {
  const c = texto_(codigo, 20).toUpperCase();
  const m = leerSeguro_(db, 'BIBLIOTECA_MATERIAL').find((x) => String(x.codigo).toUpperCase() === c);
  if (!m || !seComparte_(m, !!(opciones && opciones.interno))) return { status: 404, error: 'No hay un video disponible con el código ' + c + '.' };
  return { data: video_(m, versiones_(db)) };
}

module.exports = { getClaves, crearClave, revocarClave, cambiarAlcance, incluyeInterno_, autenticar, listar, uno, seComparte_, PREFIJO, LIMITE_POR_MINUTO };
