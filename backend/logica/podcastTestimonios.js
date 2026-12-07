'use strict';

/**
 * podcastTestimonios.js — TESTIMONIOS Y AGRADECIMIENTOS de los invitados del
 * podcast «Vida de Contratistas» (2026-12-07).
 *
 * Pedido (07-12, WhatsApp): «un módulo digital donde dejan su testimonio o
 * agradecimientos los invitados, así después se puede sacar contenido».
 *
 *  - El equipo pide el testimonio desde el capítulo (o desde la pestaña
 *    Testimonios): se crea un enlace personal con token (testimonio.html?t=…) y
 *    se manda por WhatsApp junto con el agradecimiento. Uno vivo por capítulo.
 *  - El invitado deja: cómo vivió la experiencia (1-5), lo que más le gustó,
 *    su testimonio, un agradecimiento o saludo, una frase corta para redes y,
 *    si quiere, un video o un audio grabado con el celular. Él decide el
 *    PERMISO: publicar con su nombre, sin su nombre, o solo para el equipo.
 *  - En el módulo se revisa y se vuelve contenido: «Listo para usar», frase
 *    destacada (editable), tarjeta para redes y registro de dónde se usó
 *    (reel, TikTok, presentación comercial…). Nada se publica sin esa revisión.
 *
 * Seguridad (página sin cuenta, como el formulario del invitado): token por
 * invitado, tope por enlace, campo trampa, video/audio/foto reconocidos por sus
 * bytes y con tope de tamaño; los archivos van al almacén (R2) y se sirven por
 * /v1/archivo/<id>?k=<llave> (fila en ARCHIVOS con solicitud_id
 * «podcast-testimonio-<id>»). La página pública nunca recibe esas direcciones.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Almacenamiento = require('./almacenamiento');

const URL_PUBLICA = (process.env.SIGSO_URL_PUBLICA || 'https://api.ctrly.cl').replace(/\/+$/, '');
const ESTADOS = { PEDIDO: 'Pedido', RECIBIDO: 'Por revisar', LISTO: 'Listo para usar', USADO: 'Usado en contenido', ARCHIVADO: 'Archivado' };
const PERMISOS = {
  nombre: 'Se puede publicar con su nombre y cargo',
  anonimo: 'Se puede publicar sin su nombre',
  interno: 'Solo para el equipo: no publicar'
};
const LO_MEJOR = ['La conversación con Felipe', 'La atención del equipo', 'El set y la producción', 'Contar mi historia', 'Cómo quedó el capítulo', 'Los contactos que hice'];
const CANALES = ['Reel de Instagram', 'TikTok', 'YouTube Shorts', 'Historia de Instagram', 'Publicación en LinkedIn', 'Presentación comercial', 'Sitio web', 'Otro'];
const TOPE_MEDIA = 50 * 1024 * 1024;
const TOPE_FOTO = 10 * 1024 * 1024;

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function t_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 300); }
function ahora_() { return new Date().toISOString(); }
function json_(v, def) { if (v && typeof v === 'object') return v; try { const x = JSON.parse(v); return x == null ? def : x; } catch (e) { return def; } }
function errorValidacion_(campo, message) { return { _validationError: true, campo, fields: [campo], message }; }
function P_() { return require('./podcast'); }
function sinAcceso_() { return { _forbidden: true, message: 'El podcast lo ven ADM, gerencia, el equipo del podcast y quienes tienen el módulo Podcast.' }; }

function testimonios_(db) { return leer_(db, 'PODCAST_TESTIMONIOS').filter(activa_); }
function porToken_(db, token) {
  const t = String(token || '');
  if (!/^[\w-]{20,40}$/.test(t)) return null;
  return testimonios_(db).find((x) => x.token === t) || null;
}
function capitulo_(db, id) { return id ? leer_(db, 'PODCAST_CAPITULOS').find((c) => c.capitulo_id === id && activa_(c)) || null : null; }

// --- topes de la página pública (un solo proceso Node) ------------------------------------
const envios_ = new Map();
function topeSuperado_(llave, max, ventanaMs) {
  const ahora = Date.now();
  const lista = (envios_.get(llave) || []).filter((t) => ahora - t < ventanaMs);
  if (lista.length >= max) { envios_.set(llave, lista); return true; }
  lista.push(ahora);
  envios_.set(llave, lista);
  return false;
}

// --- archivos: se reconocen por sus bytes, nunca por la extensión ---------------------------
function tipoMedia_(b) {
  if (b.length < 12) return '';
  const ascii = (i, n) => b.slice(i, i + n).toString('latin1');
  // MP4 / MOV / M4A (caja «ftyp» en el byte 4).
  if (ascii(4, 4) === 'ftyp') {
    const marca = ascii(8, 4);
    if (/^M4A|^M4B/.test(marca)) return 'audio/mp4';
    if (marca === 'qt  ') return 'video/quicktime';
    return 'video/mp4';
  }
  if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'video/webm'; // WebM / Matroska (grabación del navegador)
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return 'audio/wav';
  if (ascii(0, 3) === 'ID3' || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0)) return 'audio/mpeg';
  return '';
}
function tipoImagen_(b) {
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  return '';
}
const EXT = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/mpeg': '.mp3', 'image/jpeg': '.jpg', 'image/png': '.png' };
function leerArchivo_(x, tope, que, reconocer, mensajeTipo) {
  if (!x || !x.contenido_base64) return { vacia: true };
  let bytes;
  try { bytes = Buffer.from(String(x.contenido_base64), 'base64'); } catch (e) { bytes = null; }
  if (!bytes || !bytes.length) return { error: errorValidacion_(que, 'No se pudo leer el archivo. Prueba con otro.') };
  const mime = reconocer(bytes);
  if (!mime) return { error: errorValidacion_(que, mensajeTipo) };
  if (bytes.length > tope) return { error: errorValidacion_(que, 'El archivo pesa más de ' + Math.round(tope / 1048576) + ' MB. Graba uno más corto.') };
  const base = t_(x.nombre, 100).replace(/\.[^.]*$/, '').replace(/[^\w\- ]/g, '_') || que;
  return { bytes, mime, nombre: base + EXT[mime] };
}
async function guardarArchivo_(db, testimonioId, a) {
  const archivoId = crypto.randomUUID();
  const solicitudId = 'podcast-testimonio-' + testimonioId;
  const r = await Almacenamiento.subirArchivo_('solicitudes/' + solicitudId + '/' + archivoId, a.bytes.toString('base64'), a.mime);
  if (!r || !r.ok) return { error: errorValidacion_('archivo', (r && r.message) || 'No se pudo guardar el archivo.') };
  const llave = crypto.randomBytes(24).toString('base64url');
  const url = URL_PUBLICA + '/v1/archivo/' + archivoId + '?k=' + llave;
  agregarFila_(db, 'ARCHIVOS', {
    archivo_id: archivoId, solicitud_id: solicitudId, subsolicitud_id: '', nombre_original: a.nombre, url, tipo_mime: a.mime,
    tamano_bytes: a.bytes.length, fecha_subida: ahora_(), subido_por: 'podcast:testimonio'
  });
  return { archivo_id: archivoId, url };
}

// --- PÚBLICO: lo que muestra la página del testimonio ----------------------------------------
function paginaPublica(db, data) {
  const d = data || {};
  const base = { lo_mejor: LO_MEJOR, permisos: Object.keys(PERMISOS).map((k) => ({ clave: k, texto: PERMISOS[k] })), tope_mb: Math.round(TOPE_MEDIA / 1048576) };
  const x = porToken_(db, d.token);
  if (!x || x.estado === 'ARCHIVADO') return Object.assign(base, { invalido: true });
  const cap = capitulo_(db, x.capitulo_id);
  const cerrado = x.estado === 'LISTO' || x.estado === 'USADO';
  return Object.assign(base, {
    nombre: x.nombre || '', cerrado,
    capitulo: cap ? { numero: Number(cap.numero) || 0, titulo: cap.titulo || '', youtube_id: cap.youtube_id || '' } : null,
    // Si ya lo envió y aún no se revisa, puede corregirlo: se le devuelve lo suyo (sin los archivos).
    datos: x.enviado_en && !cerrado ? {
      experiencia: Number(x.experiencia) || 0, lo_mejor: json_(x.lo_mejor, []), texto: x.texto || '', agradecimiento: x.agradecimiento || '',
      frase: x.frase || '', recomienda: x.recomienda || '', permiso: x.permiso || '', tiene_media: !!x.media_id, tiene_foto: !!x.foto_id
    } : null
  });
}

// --- PÚBLICO: enviar el testimonio -------------------------------------------------------------
async function enviar(db, data) {
  const d = data || {};
  if (t_(d.sitio_web_empresa_2)) return { recibido: true }; // campo trampa
  const x = porToken_(db, d.token);
  if (!x || x.estado === 'ARCHIVADO') return errorValidacion_('token', 'Este enlace ya no es válido. Pide uno nuevo al equipo del podcast.');
  if (x.estado === 'LISTO' || x.estado === 'USADO') return errorValidacion_('token', 'Ya recibimos y revisamos tu testimonio. ¡Gracias! Si quieres cambiar algo, escríbele al equipo del podcast.');
  if (topeSuperado_('t:' + x.testimonio_id, 8, 3600000)) return errorValidacion_('token', 'Demasiados envíos seguidos. Espera unos minutos.');

  const experiencia = Math.round(Number(d.experiencia) || 0);
  if (experiencia < 1 || experiencia > 5) return errorValidacion_('experiencia', 'Marca con las estrellas cómo fue tu experiencia.');
  const permiso = PERMISOS[d.permiso] ? d.permiso : '';
  if (!permiso) return errorValidacion_('permiso', 'Elige si podemos publicar tu testimonio.');
  const media = leerArchivo_(d.media, TOPE_MEDIA, 'media', tipoMedia_, 'El video o audio debe ser MP4, MOV, WebM, M4A, MP3, OGG o WAV.');
  if (media.error) return media.error;
  const foto = leerArchivo_(d.foto, TOPE_FOTO, 'foto', tipoImagen_, 'La foto debe ser JPG o PNG.');
  if (foto.error) return foto.error;
  const texto = t_(d.texto, 3000);
  const conMedia = !media.vacia || !!x.media_id;
  if (texto.length < 20 && !conMedia) return errorValidacion_('texto', 'Cuéntanos un poco más con tus palabras, o sube un video o un audio.');

  const campos = {
    experiencia, lo_mejor: JSON.stringify((Array.isArray(d.lo_mejor) ? d.lo_mejor : []).filter((v) => LO_MEJOR.indexOf(v) !== -1)),
    texto, agradecimiento: t_(d.agradecimiento, 2000), frase: t_(d.frase, 160), recomienda: t_(d.recomienda, 600), permiso,
    autoriza_en: ahora_(), estado: 'RECIBIDO', enviado_en: ahora_(), envios: (Number(x.envios) || 0) + 1, actualizado_en: ahora_()
  };
  if (!media.vacia) {
    const g = await guardarArchivo_(db, x.testimonio_id, media);
    if (g.error) return g.error;
    Object.assign(campos, { media_id: g.archivo_id, media_url: g.url, media_tipo: media.mime, media_bytes: media.bytes.length });
  }
  if (!foto.vacia) {
    const g = await guardarArchivo_(db, x.testimonio_id, foto);
    if (g.error) return g.error;
    Object.assign(campos, { foto_id: g.archivo_id, foto_url: g.url });
  }
  actualizarFilaPorId_(db, 'PODCAST_TESTIMONIOS', 'testimonio_id', x.testimonio_id, campos);
  return { recibido: true, nombre: x.nombre || '' };
}

// --- MÓDULO -----------------------------------------------------------------------------------
function vista_(x, caps, postulaciones) {
  const cap = x.capitulo_id ? caps.find((c) => c.capitulo_id === x.capitulo_id) : null;
  // La foto para la tarjeta: la que subió aquí, o la del formulario del invitado.
  const post = cap ? postulaciones.find((p) => p.capitulo_id === cap.capitulo_id && p.foto_url && p.estado !== 'DESCARTADA') : null;
  const usos = json_(x.usos, []);
  // El correo: el que dejó en su formulario de invitado (para mandarle el enlace por correo).
  const conCorreo = cap ? postulaciones.find((p) => p.capitulo_id === cap.capitulo_id && p.correo && p.estado !== 'DESCARTADA') : null;
  return {
    testimonio_id: x.testimonio_id, token: x.token || '', estado: x.estado, estado_txt: ESTADOS[x.estado] || x.estado,
    capitulo_id: cap ? cap.capitulo_id : '', capitulo_numero: cap ? Number(cap.numero) || 0 : 0, youtube_id: cap ? cap.youtube_id || '' : '',
    nombre: x.nombre || '', cargo: x.cargo || (cap ? cap.cargo : '') || '', empresa: x.empresa || (cap ? cap.empresa : '') || '', telefono: x.telefono || '', correo: conCorreo ? conCorreo.correo : '',
    experiencia: Number(x.experiencia) || 0, lo_mejor: json_(x.lo_mejor, []), texto: x.texto || '', agradecimiento: x.agradecimiento || '',
    frase: x.frase || '', frase_destacada: x.frase_destacada || '', recomienda: x.recomienda || '',
    permiso: x.permiso || '', permiso_txt: PERMISOS[x.permiso] || '', publicable: x.permiso === 'nombre' || x.permiso === 'anonimo',
    media_url: x.media_url || '', media_tipo: x.media_tipo || '', media_bytes: Number(x.media_bytes) || 0,
    es_video: /^video\//.test(x.media_tipo || ''), es_audio: /^audio\//.test(x.media_tipo || ''),
    foto_url: x.foto_url || '', foto_invitado: post ? post.foto_url : '',
    usos, nota: x.nota || '', enviado_en: x.enviado_en || '', envios: Number(x.envios) || 0, autoriza_en: x.autoriza_en || '',
    revisado_por: x.revisado_por || '', revisado_en: x.revisado_en || '', fecha_creacion: x.fecha_creacion || '', creado_por: x.creado_por || ''
  };
}
function lista(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const caps = leer_(db, 'PODCAST_CAPITULOS').filter(activa_);
  const posts = leer_(db, 'PODCAST_POSTULACIONES').filter(activa_);
  const L = testimonios_(db).map((x) => vista_(x, caps, posts))
    .sort((a, b) => (b.enviado_en || b.fecha_creacion).localeCompare(a.enviado_en || a.fecha_creacion));
  const recibidos = L.filter((x) => x.enviado_en);
  const con = (f) => L.filter(f).length;
  const notas = recibidos.filter((x) => x.experiencia);
  // Capítulos a los que todavía no se les pide testimonio (solo los ya grabados o publicados).
  const pedidos = {};
  L.forEach((x) => { if (x.capitulo_id && x.estado !== 'ARCHIVADO') pedidos[x.capitulo_id] = true; });
  const hoy = P_().hoy_();
  const sinPedir = caps.filter((c) => !pedidos[c.capitulo_id] && (c.youtube_id || (c.fecha_grabacion && String(c.fecha_grabacion).slice(0, 10) <= hoy)))
    .sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0))
    .map((c) => ({ capitulo_id: c.capitulo_id, numero: Number(c.numero) || 0, invitado: c.invitado || '', publicado: !!c.youtube_id }));
  return {
    testimonios: L, sin_pedir: sinPedir, lo_mejor: LO_MEJOR, canales: CANALES, permisos: PERMISOS,
    indicadores: {
      pedidos: L.length, recibidos: recibidos.length, por_revisar: con((x) => x.estado === 'RECIBIDO'), listos: con((x) => x.estado === 'LISTO'),
      usados: con((x) => x.estado === 'USADO'), con_video: con((x) => x.es_video), con_audio: con((x) => x.es_audio),
      publicables: recibidos.filter((x) => x.publicable).length, usos: L.reduce((s, x) => s + x.usos.length, 0),
      experiencia: notas.length ? Math.round(10 * notas.reduce((s, x) => s + x.experiencia, 0) / notas.length) / 10 : null
    }
  };
}
// Para el capítulo y su paso automático: el testimonio vivo del capítulo.
function deCapitulo_(db, capituloId) {
  const xs = testimonios_(db).filter((x) => x.capitulo_id === capituloId && x.estado !== 'ARCHIVADO')
    .sort((a, b) => (b.fecha_creacion || '').localeCompare(a.fecha_creacion || ''));
  if (!xs.length) return null;
  return vista_(xs[0], leer_(db, 'PODCAST_CAPITULOS').filter(activa_), leer_(db, 'PODCAST_POSTULACIONES').filter(activa_));
}
function porRevisar_(db) { return testimonios_(db).filter((x) => x.estado === 'RECIBIDO').length; }

function pedir(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const cap = capitulo_(db, d.capitulo_id);
  if (!cap) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  const ya = testimonios_(db).find((x) => x.capitulo_id === cap.capitulo_id && x.estado !== 'ARCHIVADO');
  if (ya) return { testimonio_id: ya.testimonio_id, token: ya.token, ya_existia: true };
  // El teléfono: el que dejó en su formulario de invitado, si lo hay.
  const post = leer_(db, 'PODCAST_POSTULACIONES').filter(activa_).find((p) => p.capitulo_id === cap.capitulo_id && p.telefono && p.estado !== 'DESCARTADA');
  const x = {
    testimonio_id: crypto.randomUUID(), token: crypto.randomBytes(18).toString('base64url'), capitulo_id: cap.capitulo_id, estado: 'PEDIDO',
    nombre: cap.invitado || '', cargo: cap.cargo || '', empresa: cap.empresa || '', telefono: t_(d.telefono, 40) || (post ? post.telefono : ''),
    envios: 0, usos: '[]', creado_por: norm_(contexto.email), fecha_creacion: ahora_(), actualizado_en: ahora_(), activa: true
  };
  agregarFila_(db, 'PODCAST_TESTIMONIOS', x);
  return { testimonio_id: x.testimonio_id, token: x.token };
}

// Revisión y uso: estado, frase destacada, nota, y registrar dónde se usó.
function guardar(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const x = testimonios_(db).find((y) => y.testimonio_id === d.testimonio_id);
  if (!x) return errorValidacion_('testimonio_id', 'No existe.');
  const cambios = { actualizado_por: norm_(contexto.email), actualizado_en: ahora_() };
  if (d.frase_destacada !== undefined) cambios.frase_destacada = t_(d.frase_destacada, 200);
  if (d.nota !== undefined) cambios.nota = t_(d.nota, 1000);
  if (d.telefono !== undefined) cambios.telefono = t_(d.telefono, 40);
  let estado = x.estado;
  if (d.estado !== undefined) {
    if (!ESTADOS[d.estado]) return errorValidacion_('estado', 'Estado no válido.');
    if (d.estado !== 'ARCHIVADO' && d.estado !== 'PEDIDO' && !x.enviado_en) return errorValidacion_('estado', 'Todavía no llega el testimonio.');
    if ((d.estado === 'LISTO' || d.estado === 'USADO') && x.permiso === 'interno') return errorValidacion_('estado', 'El invitado pidió que sea solo para el equipo: no se puede usar en contenido.');
    if (d.estado === 'PEDIDO' && x.enviado_en) return errorValidacion_('estado', 'Ya llegó: vuelve a «Por revisar».');
    estado = d.estado;
    cambios.estado = estado;
    cambios.revisado_por = norm_(contexto.email);
    cambios.revisado_en = ahora_();
  }
  if (d.uso) {
    if (x.permiso === 'interno') return errorValidacion_('uso', 'El invitado pidió que sea solo para el equipo: no se puede usar en contenido.');
    if (!x.enviado_en) return errorValidacion_('uso', 'Todavía no llega el testimonio.');
    const canal = CANALES.indexOf(d.uso.canal) !== -1 ? d.uso.canal : '';
    if (!canal) return errorValidacion_('canal', 'Elige dónde se usó.');
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d.uso.fecha || '')) ? d.uso.fecha : P_().hoy_();
    const usos = json_(x.usos, []);
    usos.push({ id: crypto.randomUUID().slice(0, 8), canal, fecha, enlace: t_(d.uso.enlace, 300), nota: t_(d.uso.nota, 300), por: norm_(contexto.email), en: ahora_() });
    cambios.usos = JSON.stringify(usos);
    cambios.estado = 'USADO';
  }
  if (d.quitar_uso) {
    const usos = json_(x.usos, []).filter((u) => u.id !== d.quitar_uso);
    cambios.usos = JSON.stringify(usos);
    if (!usos.length && (cambios.estado || x.estado) === 'USADO') cambios.estado = 'LISTO';
  }
  actualizarFilaPorId_(db, 'PODCAST_TESTIMONIOS', 'testimonio_id', x.testimonio_id, cambios);
  return { testimonio_id: x.testimonio_id, estado: cambios.estado || x.estado };
}

// --- ENLACE CON VISTA PREVIA PERSONAL (07-12) -----------------------------------------------
// GitHub Pages es estático: la vista previa de WhatsApp/correo (Open Graph) sería la misma
// para todos. El enlace que se comparte pasa por la API (/t/<token>): devuelve una página
// mínima con SU nombre y la portada de YouTube de SU capítulo, y lleva al instante a
// testimonio.html. Sin token válido, la vista previa genérica y la misma redirección.
const URL_PAGINA = (process.env.PODCAST_TESTIMONIO_URL || 'https://sigso.ctrly.cl/testimonio.html');
const IMG_GENERICA = 'https://sigso.ctrly.cl/assets/podcast/compartir-testimonio.jpg';
const portadas_ = new Map(); // youtube_id -> url (maxres si existe; si no, hq)
async function portadaYoutube_(id) {
  if (!/^[\w-]{6,20}$/.test(id || '')) return '';
  if (portadas_.has(id)) return portadas_.get(id);
  const max = 'https://i.ytimg.com/vi/' + id + '/maxresdefault.jpg';
  let url = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
  try {
    const r = await fetch(max, { method: 'HEAD', signal: AbortSignal.timeout(2500) });
    if (r.ok) url = max;
    portadas_.set(id, url);
  } catch (e) { /* sin red: hq, sin guardar */ }
  return url;
}
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function primerNombre_(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }

async function vistaPreviaHtml(db, token) {
  const x = porToken_(db, token);
  const destino = URL_PAGINA + (x ? '?t=' + encodeURIComponent(x.token) : '');
  const cap = x ? capitulo_(db, x.capitulo_id) : null;
  const nombre = primerNombre_((x && x.nombre) || (cap && cap.invitado));
  let titulo = 'Deja tu testimonio · Vida de Contratistas';
  let desc = 'Gracias por ser parte del podcast. Cuéntanos cómo lo viviste, en palabras o con un video corto: toma 5 minutos.';
  let img = IMG_GENERICA; let ancho = 1200; let alto = 630;
  if (x) {
    if (nombre) titulo = nombre + ', deja tu testimonio · Vida de Contratistas';
    if (cap && (cap.numero || cap.titulo)) desc = 'Tu capítulo' + (Number(cap.numero) ? ' ' + String(cap.numero).padStart(2, '0') : '') + (cap.titulo ? ': «' + String(cap.titulo).trim().replace(/^[«"“]+|[»"”]+$/g, '') + '»' : '') + '. Cuéntanos cómo lo viviste, en palabras o con un video corto: toma 5 minutos.';
    const yt = cap ? await portadaYoutube_(cap.youtube_id) : '';
    if (yt) { img = yt; ancho = /maxres/.test(yt) ? 1280 : 480; alto = /maxres/.test(yt) ? 720 : 360; }
  }
  return '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex">' +
    '<title>' + esc_(titulo) + '</title>' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Vida de Contratistas">' +
    '<meta property="og:title" content="' + esc_(titulo) + '">' +
    '<meta property="og:description" content="' + esc_(desc) + '">' +
    '<meta property="og:image" content="' + esc_(img) + '">' +
    '<meta property="og:image:width" content="' + ancho + '"><meta property="og:image:height" content="' + alto + '">' +
    '<meta property="og:locale" content="es_CL"><meta name="twitter:card" content="summary_large_image">' +
    '<meta http-equiv="refresh" content="0;url=' + esc_(destino) + '">' +
    '</head><body style="background:#0E0F12;color:#F2F0EC;font-family:sans-serif;text-align:center;padding:40px">' +
    '<p><a style="color:#FC6902" href="' + esc_(destino) + '">Abrir mi testimonio</a></p></body></html>';
}

module.exports = {
  vistaPreviaHtml,
  paginaPublica, enviar, lista, pedir, guardar, deCapitulo_, porRevisar_, tipoMedia_,
  ESTADOS, PERMISOS, LO_MEJOR, CANALES, _reiniciarTopes: () => envios_.clear()
};
