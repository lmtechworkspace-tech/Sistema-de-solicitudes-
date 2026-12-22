'use strict';

/**
 * podcastInvitados.js — FORMULARIO DEL INVITADO del podcast «Vida de
 * Contratistas» y su REVISIÓN (2026-12-05, etapa 2).
 *
 * Pedido del dueño (05-12): que el formulario lo pueda completar alguien del
 * podcast o el propio entrevistado, «mandar ese link… para que ellos mismos
 * llenen el formulario y que nos llegue a nosotros, para hacer una revisión y
 * filtro»; con una foto bastante buena, su logo y sus redes (para la portada);
 * con la estética del podcast, a qué rubro va, cómo se hace, los capítulos ya
 * publicados y las redes. Hoy se invita persona a persona; cuando crezca,
 * se abren las postulaciones.
 *
 *  - Invitación PERSONAL: el equipo crea un enlace con token (podcast.html?i=…),
 *    opcionalmente ligado a un capítulo (su paso «Pedirle sus datos…» se marca
 *    solo al recibirlo). Se puede reenviar mientras no se haya revisado.
 *  - Postulación ABIERTA: podcast.html sin token; solo si el módulo la activó.
 *  - Todo llega a Podcast › Invitados: Por revisar → Aprobar (crea o completa el
 *    capítulo), Dejar en espera o Descartar. Nada se publica sin esa revisión.
 *
 *  - Dos formas de responder (2026-12-22, acordado con el Director): el formulario completo
 *    o solo un AUDIO de presentación (1 a 2 minutos, máximo 5) con nombre y contacto. El audio
 *    es interno, no trae autorización de imagen: el formulario completo se pide después, con el
 *    mismo enlace, que sigue abierto aunque ya se haya aprobado.
 *  - O pedir que lo LLAMEN (2026-12-22): solo nombre y teléfono, para quien no se maneja con
 *    la tecnología. Se trata igual que el audio: el formulario completo se pide después.
 *  - Queda registro de quién abre el enlace, cuántas veces y si empezó a responder.
 *
 * Seguridad (formulario sin cuenta, como el de quejas): tope por IP y por
 * enlace, campo trampa, solo imágenes JPG/PNG reconocidas por sus bytes (no por
 * la extensión), con tope de tamaño; las imágenes se guardan en el almacén (R2)
 * y se sirven por /v1/archivo/<id>?k=<llave> (mismo mecanismo que los adjuntos
 * de solicitudes: la fila va a ARCHIVOS con solicitud_id «podcast-<id>»). La
 * página pública nunca recibe esas direcciones ni datos de otros invitados.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Almacenamiento = require('./almacenamiento');

const TZ = 'America/Santiago';
const URL_PUBLICA = (process.env.SIGSO_URL_PUBLICA || 'https://api.ctrly.cl').replace(/\/+$/, '');
const REDES = [
  { red: 'YouTube', usuario: '@VidadeContratistas', url: 'https://www.youtube.com/@VidadeContratistas' },
  { red: 'Instagram', usuario: '@vidadecontratistas', url: 'https://www.instagram.com/vidadecontratistas/' },
  { red: 'TikTok', usuario: '@vidadecontratista', url: 'https://www.tiktok.com/@vidadecontratista' },
  { red: 'WhatsApp', usuario: '+56 9 3423 8639', url: 'https://wa.me/56934238639?text=Hola%2C%20les%20escribo%20por%20el%20podcast%20Vida%20de%20Contratistas.' }
];
const RUBROS = ['Obra gruesa', 'Terminaciones', 'Instalaciones (eléctricas, sanitarias, gas)', 'Bodega y logística', 'Prevención de riesgos', 'Inspección técnica (ITO)',
  'Topografía y trazado', 'Maquinaria', 'Contratista / subcontratista', 'Proveedor o arriendo', 'Servicios profesionales y tecnología', 'Formación y educación', 'Otro'];
// POR_ENVIAR: en la lista de Envíos (podcastEnvios.js), todavía sin escribirle; no cuenta como invitación.
const ESTADOS = { POR_ENVIAR: 'Por enviar', ENVIADA: 'Invitación enviada', RECIBIDA: 'Por revisar', APROBADA: 'Aprobada', EN_ESPERA: 'En espera', DESCARTADA: 'Descartada' };
const TOPE_FOTO = 10 * 1024 * 1024;
const TOPE_LOGO = 5 * 1024 * 1024;
const TOPE_AUDIO = 20 * 1024 * 1024;
const AUDIO_MAX_SEG = 300;
const FOTO_MINIMA = 1000; // lado mayor en px para que sirva en la portada (1280×720)

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function t_(v, tope) { return String(v == null ? '' : v).replace(/\s+$/g, '').trim().slice(0, tope || 300); }
function ahora_() { return new Date().toISOString(); }
function json_(v, def) { if (v && typeof v === 'object') return v; try { const x = JSON.parse(v); return x == null ? def : x; } catch (e) { return def; } }
function errorValidacion_(campo, message) { return { _validationError: true, campo, fields: [campo], message }; }
function P_() { return require('./podcast'); }
function sinAcceso_() { return { _forbidden: true, message: 'El podcast lo ven ADM, gerencia, el equipo del podcast y quienes tienen el módulo Podcast.' }; }

function postulaciones_(db) { return leer_(db, 'PODCAST_POSTULACIONES').filter(activa_); }
function porToken_(db, token) {
  const t = String(token || '');
  if (!/^[\w-]{20,40}$/.test(t)) return null;
  return postulaciones_(db).find((p) => p.token === t) || null;
}
function abierta_(db) {
  const f = leer_(db, 'PODCAST_CONFIG').find((x) => x.clave === 'postulacion_abierta');
  return !!(f && json_(f.valor, false) === true);
}

// --- topes del formulario público (un solo proceso Node) ----------------------------------
const envios_ = new Map();
function topeSuperado_(llave, max, ventanaMs) {
  const ahora = Date.now();
  const lista = (envios_.get(llave) || []).filter((t) => ahora - t < ventanaMs);
  if (lista.length >= max) { envios_.set(llave, lista); return true; }
  lista.push(ahora);
  envios_.set(llave, lista);
  return false;
}

// --- imágenes ------------------------------------------------------------------------------
// Ancho y alto desde los bytes (PNG: IHDR; JPEG: el primer SOF). null si no se puede leer.
function dimensiones_(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) };
  if (b[0] === 0xFF && b[1] === 0xD8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
function tipoImagen_(b) {
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  return '';
}
function leerImagen_(x, tope, que) {
  if (!x || !x.contenido_base64) return { vacia: true };
  let bytes;
  try { bytes = Buffer.from(String(x.contenido_base64), 'base64'); } catch (e) { bytes = null; }
  if (!bytes || !bytes.length) return { error: errorValidacion_(que, 'No se pudo leer la imagen. Prueba con otra.') };
  const mime = tipoImagen_(bytes);
  if (!mime) return { error: errorValidacion_(que, 'La imagen debe ser JPG o PNG.') };
  if (bytes.length > tope) return { error: errorValidacion_(que, 'La imagen pesa más de ' + Math.round(tope / 1048576) + ' MB.') };
  return { bytes, mime, dims: dimensiones_(bytes), nombre: t_(x.nombre, 120).replace(/[^\w.\- ]/g, '_') || (que + (mime === 'image/png' ? '.png' : '.jpg')) };
}
// El audio de presentación: se reconoce por sus bytes. Las grabaciones del navegador llegan en
// un contenedor de video (WebM/MP4) sin imagen: se guardan como audio.
function leerAudio_(x) {
  if (!x || !x.contenido_base64) return { vacia: true };
  let bytes;
  try { bytes = Buffer.from(String(x.contenido_base64), 'base64'); } catch (e) { bytes = null; }
  if (!bytes || !bytes.length) return { error: errorValidacion_('audio', 'No se pudo leer el audio. Prueba con otro.') };
  const tipo = require('./podcastTestimonios').tipoMedia_(bytes);
  const mime = { 'video/webm': 'audio/webm', 'video/mp4': 'audio/mp4' }[tipo] || tipo;
  if (!/^audio\//.test(mime)) return { error: errorValidacion_('audio', 'El audio debe ser M4A, MP3, OGG, WAV o WebM.') };
  if (bytes.length > TOPE_AUDIO) return { error: errorValidacion_('audio', 'El audio pesa más de ' + Math.round(TOPE_AUDIO / 1048576) + ' MB. Graba uno más corto.') };
  const ext = { 'audio/webm': '.webm', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/mpeg': '.mp3' }[mime];
  return { bytes, mime, nombre: 'presentacion' + ext };
}

// --- uso del enlace: veces abierto y si empezó a responder ----------------------------------
// El enlace personal lo guarda en su fila; el general, sumado en PODCAST_CONFIG. Una misma
// conexión cuenta una vez cada 30 minutos, y «Ver como el invitado» del equipo no cuenta.
function usoAbierta_(db) {
  const f = leer_(db, 'PODCAST_CONFIG').find((x) => x.clave === 'uso_enlace_abierto');
  const u = f ? json_(f.valor, {}) : {};
  return { visitas: Number(u.visitas) || 0, iniciados: Number(u.iniciados) || 0 };
}
function sumarUsoAbierta_(db, campo) {
  const u = usoAbierta_(db);
  u[campo] += 1;
  const fila = { valor: JSON.stringify(u), actualizado_por: 'formulario', actualizado_en: ahora_() };
  if (leer_(db, 'PODCAST_CONFIG').some((x) => x.clave === 'uso_enlace_abierto')) actualizarFilaPorId_(db, 'PODCAST_CONFIG', 'clave', 'uso_enlace_abierto', fila);
  else agregarFila_(db, 'PODCAST_CONFIG', Object.assign({ clave: 'uso_enlace_abierto' }, fila));
}
function registrarVisita_(db, p, meta) {
  const ip = String((meta && meta.ip) || 'sin-ip');
  if (topeSuperado_('v:' + (p ? p.postulacion_id : 'abierta') + ':' + ip, 1, 1800000)) return;
  if (!p) return sumarUsoAbierta_(db, 'visitas');
  actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id,
    { visitas: (Number(p.visitas) || 0) + 1, primera_visita_en: p.primera_visita_en || ahora_(), ultima_visita_en: ahora_() });
}
// PÚBLICO: la persona empezó a escribir o a grabar. No recibe ni devuelve datos.
function registrarInicio(db, data, meta) {
  const d = data || {};
  const p = d.token ? porToken_(db, d.token) : null;
  if (d.token ? !p || p.estado === 'DESCARTADA' : !abierta_(db)) return { ok: true };
  if (p) {
    if (!p.iniciado_en) actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, { iniciado_en: ahora_() });
  } else if (!topeSuperado_('i:' + String((meta && meta.ip) || 'sin-ip'), 1, 1800000)) sumarUsoAbierta_(db, 'iniciados');
  return { ok: true };
}

async function guardarImagen_(db, postulacionId, img) {
  const archivoId = crypto.randomUUID();
  const solicitudId = 'podcast-' + postulacionId;
  const r = await Almacenamiento.subirArchivo_('solicitudes/' + solicitudId + '/' + archivoId, img.bytes.toString('base64'), img.mime);
  if (!r || !r.ok) return { error: errorValidacion_('archivo', (r && r.message) || 'No se pudo guardar la imagen.') };
  const llave = crypto.randomBytes(24).toString('base64url');
  const url = URL_PUBLICA + '/v1/archivo/' + archivoId + '?k=' + llave;
  agregarFila_(db, 'ARCHIVOS', {
    archivo_id: archivoId, solicitud_id: solicitudId, subsolicitud_id: '', nombre_original: img.nombre, url, tipo_mime: img.mime,
    tamano_bytes: img.bytes.length, fecha_subida: ahora_(), subido_por: 'podcast:invitado'
  });
  return { archivo_id: archivoId, url };
}

// --- PÚBLICO: lo que muestra la página del formulario ----------------------------------------
function formularioPublico(db, data, meta) {
  const d = data || {};
  const caps = leer_(db, 'PODCAST_CAPITULOS').filter((c) => activa_(c) && c.youtube_id && c.fecha_publicacion)
    .sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0))
    .map((c) => ({ numero: Number(c.numero) || 0, titulo: c.titulo || '', invitado: c.invitado || '', cargo: c.cargo || '', youtube_id: c.youtube_id }));
  const base = { redes: REDES, rubros: RUBROS, capitulos: caps, abierta: abierta_(db), foto_minima: FOTO_MINIMA, audio_max_seg: AUDIO_MAX_SEG, audio_max_mb: Math.round(TOPE_AUDIO / 1048576) };
  if (!d.token && base.abierta && !d.vista_equipo) registrarVisita_(db, null, meta);
  if (!d.token) return Object.assign(base, { invitacion: null });
  const p = porToken_(db, d.token);
  if (!p || p.estado === 'DESCARTADA') return Object.assign(base, { invalida: true, invitacion: null });
  if (!d.vista_equipo) registrarVisita_(db, p, meta);
  const cerrada = cerrada_(p);
  const soloAudio = p.modo === 'audio', soloContacto = soloContacto_(p);
  return Object.assign(base, {
    invitacion: {
      nombre: p.nombre || '', cargo: p.cargo || '', empresa: p.empresa || '', enviada: !!p.enviado_en, cerrada, solo_audio: soloAudio, solo_llamada: p.modo === 'llamada',
      // El teléfono que anotó el equipo al invitar es el suyo: se le muestra para que lo confirme.
      telefono: p.enviado_en && !soloContacto ? '' : p.telefono || '', correo: soloContacto ? p.correo || '' : p.enviado_en ? '' : p.correo_invitacion || '',
      // Si ya lo envió y aún no se revisa, puede corregirlo: se le devuelve lo suyo (nunca las imágenes).
      datos: p.enviado_en && !cerrada && !soloContacto ? {
        rubro: p.rubro, comuna: p.comuna, telefono: p.telefono, correo: p.correo, anios: p.anios, trayectoria: p.trayectoria, temas: p.temas,
        anecdota: p.anecdota, no_tocar: p.no_tocar, disponibilidad: p.disponibilidad, redes: json_(p.redes, {}), referidos: p.referidos, como_supo: p.como_supo, pregunta_siguiente: p.pregunta_siguiente || '',
        tiene_foto: !!p.foto_id, tiene_logo: !!p.logo_id
      } : null
    }
  });
}

// Quien solo mandó su audio o pidió que lo llamen puede completar después el formulario, incluso ya aprobado.
function soloContacto_(p) { return p.modo === 'audio' || p.modo === 'llamada'; }
function cerrada_(p) { return p.estado === 'EN_ESPERA' || (p.estado === 'APROBADA' && !soloContacto_(p)); }

// --- PÚBLICO: enviar el formulario -------------------------------------------------------------
async function enviarFormulario(db, data, meta) {
  const d = data || {};
  // Campo trampa: una persona no lo ve ni lo llena.
  if (t_(d.sitio_web_empresa_2)) return { recibido: true };
  const ip = String((meta && meta.ip) || 'sin-ip');
  let p = null;
  if (d.token) {
    p = porToken_(db, d.token);
    if (!p || p.estado === 'DESCARTADA') return errorValidacion_('token', 'Este enlace ya no es válido. Pide uno nuevo al equipo del podcast.');
    if (cerrada_(p)) return errorValidacion_('token', 'Ya revisamos tu formulario. Si quieres cambiar algo, escríbele al equipo del podcast.');
    if (topeSuperado_('t:' + p.postulacion_id, 10, 3600000)) return errorValidacion_('token', 'Demasiados envíos seguidos. Espera unos minutos.');
  } else {
    if (!abierta_(db)) return errorValidacion_('token', 'Por ahora las invitaciones al podcast son personales.');
    if (topeSuperado_('ip:' + ip, 4, 3600000)) return errorValidacion_('token', 'Demasiados envíos desde esta conexión. Intenta más tarde.');
  }
  // Si deja el teléfono en blanco, se conserva el que anotó el equipo al invitar.
  const nombre = t_(d.nombre, 120), cargo = t_(d.cargo, 120), telefono = t_(d.telefono, 40) || (p && p.telefono) || '', correo = norm_(d.correo).slice(0, 160);
  if (!nombre) return errorValidacion_('nombre', 'Escribe tu nombre.');
  if (d.modo === 'audio' || d.modo === 'llamada') return enviarAudio_(db, p, { nombre, cargo: cargo || (p && p.cargo) || '', empresa: t_(d.empresa, 160) || (p && p.empresa) || '', telefono, correo: correo || (p && p.correo) || '' }, d, ip);
  if (!cargo) return errorValidacion_('cargo', 'Cuéntanos tu cargo u oficio.');
  if (!telefono && !correo) return errorValidacion_('telefono', 'Déjanos un teléfono o un correo para coordinar.');
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return errorValidacion_('correo', 'Revisa el correo.');
  const rubro = RUBROS.indexOf(d.rubro) !== -1 ? d.rubro : '';
  if (!rubro) return errorValidacion_('rubro', 'Elige tu rubro.');
  const temas = t_(d.temas, 2000);
  if (temas.length < 15) return errorValidacion_('temas', 'Cuéntanos un poco más de qué te gustaría conversar.');
  if (d.autoriza !== true) return errorValidacion_('autoriza', 'Para participar necesitamos tu autorización de imagen y voz.');
  const foto = leerImagen_(d.foto, TOPE_FOTO, 'foto');
  if (foto.error) return foto.error;
  if (foto.vacia && !(p && p.foto_id)) return errorValidacion_('foto', 'Sube una foto tuya: la usamos para la portada del capítulo.');
  const logo = leerImagen_(d.logo, TOPE_LOGO, 'logo');
  if (logo.error) return logo.error;

  const r = d.redes || {};
  const redes = {};
  ['instagram', 'tiktok', 'facebook', 'linkedin', 'web'].forEach((k) => { const v = t_(r[k], 200); if (v) redes[k] = v; });
  const campos = {
    nombre, cargo, empresa: t_(d.empresa, 160), rubro, comuna: t_(d.comuna, 80), telefono, correo, anios: t_(d.anios, 20),
    trayectoria: t_(d.trayectoria, 2000), temas, anecdota: t_(d.anecdota, 2000), no_tocar: t_(d.no_tocar, 1000), disponibilidad: t_(d.disponibilidad, 600),
    redes: JSON.stringify(redes), referidos: t_(d.referidos, 1500), como_supo: t_(d.como_supo, 200),
    pregunta_siguiente: t_(d.pregunta_siguiente, 400), modo: 'completo',
    // Aprobado con su audio: al completar los datos sigue aprobado.
    autoriza_en: ahora_(), estado: p && p.estado === 'APROBADA' ? 'APROBADA' : 'RECIBIDA', enviado_en: ahora_(), ip: ip.slice(0, 60), actualizado_en: ahora_()
  };
  // Postulación abierta: la fila se crea al final, cuando las imágenes ya se guardaron.
  const nueva = !p;
  if (nueva) p = { postulacion_id: crypto.randomUUID(), token: '', origen: 'ABIERTA', capitulo_id: '', envios: 0, creado_por: 'formulario', fecha_creacion: ahora_(), activa: true };
  if (!foto.vacia) {
    const g = await guardarImagen_(db, p.postulacion_id, foto);
    if (g.error) return g.error;
    Object.assign(campos, { foto_id: g.archivo_id, foto_url: g.url, foto_dims: foto.dims ? foto.dims.ancho + 'x' + foto.dims.alto : '' });
  }
  if (!logo.vacia) {
    const g = await guardarImagen_(db, p.postulacion_id, logo);
    if (g.error) return g.error;
    Object.assign(campos, { logo_id: g.archivo_id, logo_url: g.url });
  }
  campos.envios = (Number(p.envios) || 0) + 1;
  if (nueva) agregarFila_(db, 'PODCAST_POSTULACIONES', Object.assign({}, p, campos));
  else actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, campos);
  if (campos.estado === 'APROBADA' && p.capitulo_id) {
    // Lo que el capítulo no tenía, con lo que recién completó.
    const cap = leer_(db, 'PODCAST_CAPITULOS').find((c) => c.capitulo_id === p.capitulo_id && activa_(c));
    const comp = {};
    if (cap && !cap.cargo) comp.cargo = campos.cargo;
    if (cap && !cap.empresa && campos.empresa) comp.empresa = campos.empresa;
    if (Object.keys(comp).length) actualizarFilaPorId_(db, 'PODCAST_CAPITULOS', 'capitulo_id', cap.capitulo_id, Object.assign(comp, { actualizado_en: ahora_() }));
  }
  return { recibido: true, nombre };
}

// Solo el audio de presentación, o solo el teléfono para que lo llamen. Sin autorización de imagen ni foto: eso va en el formulario completo.
async function enviarAudio_(db, p, quien, d, ip) {
  const llamada = d.modo === 'llamada';
  if (llamada && quien.telefono.replace(/\D/g, '').length < 8) return errorValidacion_('telefono', 'Escribe tu teléfono completo para poder llamarte.');
  if (!quien.telefono && !quien.correo) return errorValidacion_('telefono', 'Déjanos un teléfono o un correo para contactarte.');
  if (quien.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quien.correo)) return errorValidacion_('correo', 'Revisa el correo.');
  if (p && p.estado === 'APROBADA') return errorValidacion_('audio', 'Ya revisamos lo que nos enviaste. Ahora completa el formulario.');
  if (p && p.enviado_en && !soloContacto_(p)) return errorValidacion_('audio', 'Ya nos llegó tu formulario completo: no hace falta nada más.');
  const audio = llamada ? null : leerAudio_(d.audio);
  if (audio && audio.error) return audio.error;
  if (audio && audio.vacia) return errorValidacion_('audio', 'Graba o elige tu audio.');
  const nueva = !p;
  // Con token propio también en la postulación abierta: es el enlace para pedirle después el formulario.
  if (nueva) p = { postulacion_id: crypto.randomUUID(), token: crypto.randomBytes(18).toString('base64url'), origen: 'ABIERTA', capitulo_id: '', envios: 0, creado_por: 'formulario', fecha_creacion: ahora_(), activa: true };
  const g = audio ? await guardarImagen_(db, p.postulacion_id, audio) : {};
  if (g.error) return g.error;
  const campos = Object.assign({}, quien, audio
    ? { modo: 'audio', audio_id: g.archivo_id, audio_url: g.url, audio_tipo: audio.mime, audio_bytes: audio.bytes.length }
    : { modo: p.modo === 'audio' ? 'audio' : 'llamada' }, {
    estado: 'RECIBIDA', enviado_en: ahora_(), envios: (Number(p.envios) || 0) + 1, ip: ip.slice(0, 60), actualizado_en: ahora_()
  });
  if (nueva) agregarFila_(db, 'PODCAST_POSTULACIONES', Object.assign({}, p, campos));
  else actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, campos);
  return { recibido: true, nombre: quien.nombre, modo: campos.modo };
}

// --- MÓDULO: invitaciones y revisión ----------------------------------------------------------
// Etiquetas de la revisión: lo que el equipo marca al filtrar (cerradas, para poder contarlas).
const ETIQUETAS = ['Buena historia', 'Foto apta para portada', 'Potencial comercial', 'Rubro nuevo para el podcast', 'Puede traer referidos', 'Falta información'];
const DIAS_SIN_RESPUESTA = 3;
function diasDesde_(iso) {
  const t = Date.parse(iso || '');
  return isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000));
}
function vista_(p, capitulos, todas) {
  const dims = String(p.foto_dims || '').split('x').map(Number);
  const cap = p.capitulo_id ? capitulos.find((c) => c.capitulo_id === p.capitulo_id) : null;
  const origen = p.referido_de && todas ? todas.find((x) => x.postulacion_id === p.referido_de) : null;
  const esperando = p.estado === 'ENVIADA' ? diasDesde_(p.correo_ultimo_en || p.fecha_creacion) : 0;
  return {
    valoracion: Math.max(0, Math.min(5, Number(p.valoracion) || 0)), etiquetas: json_(p.etiquetas, []).filter((e) => ETIQUETAS.indexOf(e) !== -1),
    referido_de: p.referido_de || '', referido_por: origen ? origen.nombre || '' : '',
    dias_esperando: esperando, sin_respuesta: p.estado === 'ENVIADA' && !p.no_contactar_en && esperando >= DIAS_SIN_RESPUESTA,
    postulacion_id: p.postulacion_id, token: p.token || '', origen: p.origen, estado: p.estado, estado_txt: ESTADOS[p.estado] || p.estado,
    capitulo_id: cap ? cap.capitulo_id : '', capitulo_numero: cap ? Number(cap.numero) || 0 : 0,
    nombre: p.nombre || '', cargo: p.cargo || '', empresa: p.empresa || '', rubro: p.rubro || '', comuna: p.comuna || '', telefono: p.telefono || '', correo: p.correo || p.correo_invitacion || '', por_correo: !!p.correo_invitacion, no_contactar: !!p.no_contactar_en,
    anios: p.anios || '', trayectoria: p.trayectoria || '', temas: p.temas || '', anecdota: p.anecdota || '', no_tocar: p.no_tocar || '', disponibilidad: p.disponibilidad || '',
    redes: json_(p.redes, {}), referidos: p.referidos || '', como_supo: p.como_supo || '', autoriza_en: p.autoriza_en || '',
    foto_url: p.foto_url || '', foto_dims: p.foto_dims || '', foto_baja: !!(p.foto_dims && Math.max(dims[0] || 0, dims[1] || 0) < FOTO_MINIMA), logo_url: p.logo_url || '',
    modo: soloContacto_(p) ? p.modo : p.enviado_en ? 'completo' : '', audio_url: p.audio_url || '', audio_tipo: p.audio_tipo || '', pregunta_siguiente: p.pregunta_siguiente || '',
    visitas: Number(p.visitas) || 0, ultima_visita_en: p.ultima_visita_en || '', iniciado_en: p.iniciado_en || '',
    enviado_en: p.enviado_en || '', envios: Number(p.envios) || 0, nota_revision: p.nota_revision || '', revisado_por: p.revisado_por || '', revisado_en: p.revisado_en || '',
    fecha_creacion: p.fecha_creacion || '', creado_por: p.creado_por || ''
  };
}
function lista(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const caps = leer_(db, 'PODCAST_CAPITULOS').filter(activa_);
  const todas = postulaciones_(db);
  const L = todas.filter((p) => p.estado !== 'POR_ENVIAR').map((p) => vista_(p, caps, todas)).sort((a, b) => (b.enviado_en || b.fecha_creacion).localeCompare(a.enviado_en || a.fecha_creacion));
  const cuenta = (f) => L.filter(f).length;
  const indicadores = {
    por_revisar: cuenta((p) => p.estado === 'RECIBIDA'),
    esperando: cuenta((p) => p.estado === 'ENVIADA'),
    sin_respuesta: cuenta((p) => p.sin_respuesta),
    aprobadas: cuenta((p) => p.estado === 'APROBADA'),
    respondidas: cuenta((p) => !!p.enviado_en),
    invitaciones: cuenta((p) => p.origen === 'INVITACION'),
    respondidas_inv: cuenta((p) => p.origen === 'INVITACION' && !!p.enviado_en),
    referidos: cuenta((p) => !!p.referido_de),
    con_audio: cuenta((p) => p.modo === 'audio'),
    abiertas_inv: cuenta((p) => p.origen === 'INVITACION' && p.visitas > 0),
    iniciadas_inv: cuenta((p) => p.origen === 'INVITACION' && !!(p.iniciado_en || p.enviado_en))
  };
  const uso_abierta = Object.assign(usoAbierta_(db), { enviados: cuenta((p) => p.origen === 'ABIERTA') });
  return { postulaciones: L, abierta: abierta_(db), uso_abierta, por_revisar: indicadores.por_revisar, indicadores, rubros: RUBROS, etiquetas: ETIQUETAS, dias_sin_respuesta: DIAS_SIN_RESPUESTA };
}
// Para el capítulo: su invitación (la más reciente) y si el formulario ya llegó.
function deCapitulo_(db, capituloId) {
  const caps = leer_(db, 'PODCAST_CAPITULOS').filter(activa_);
  const todas = postulaciones_(db);
  const ps = todas.filter((p) => p.capitulo_id === capituloId && p.estado !== 'DESCARTADA')
    .sort((a, b) => (b.fecha_creacion || '').localeCompare(a.fecha_creacion || ''));
  return ps.length ? vista_(ps[0], caps, todas) : null;
}
// La pregunta que dejó el invitado del capítulo anterior, para hacérsela a este.
function preguntaAnterior_(db, capitulo) {
  const n = Number(capitulo.numero) || 0;
  const ant = n > 1 ? leer_(db, 'PODCAST_CAPITULOS').find((c) => activa_(c) && Number(c.numero) === n - 1) : null;
  const p = ant ? postulaciones_(db).find((x) => x.capitulo_id === ant.capitulo_id && x.pregunta_siguiente && x.estado !== 'DESCARTADA') : null;
  return p ? { numero: n - 1, invitado: ant.invitado || p.nombre || '', pregunta: p.pregunta_siguiente } : null;
}
function porRevisar_(db) { return postulaciones_(db).filter((p) => p.estado === 'RECIBIDA').length; }

function crearInvitacion(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  let cap = null;
  if (d.capitulo_id) {
    cap = leer_(db, 'PODCAST_CAPITULOS').find((c) => c.capitulo_id === d.capitulo_id && activa_(c));
    if (!cap) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
    // Una invitación viva por capítulo: si ya hay, se devuelve la misma.
    const ya = postulaciones_(db).find((p) => p.capitulo_id === cap.capitulo_id && p.estado !== 'DESCARTADA');
    if (ya) return { postulacion_id: ya.postulacion_id, token: ya.token, ya_existia: true };
  }
  const nombre = t_(d.nombre, 120) || (cap ? cap.invitado : '');
  if (!nombre) return errorValidacion_('nombre', 'Escribe el nombre del invitado.');
  const p = {
    postulacion_id: crypto.randomUUID(), token: crypto.randomBytes(18).toString('base64url'), origen: 'INVITACION', capitulo_id: cap ? cap.capitulo_id : '', estado: 'ENVIADA',
    nombre, cargo: t_(d.cargo, 120) || (cap ? cap.cargo : ''), empresa: t_(d.empresa, 160) || (cap ? cap.empresa : ''), telefono: t_(d.telefono, 40), envios: 0,
    creado_por: norm_(contexto.email), fecha_creacion: ahora_(), actualizado_en: ahora_(), activa: true,
    // Un referido: queda ligado a quien lo recomendó (la cadena de invitados).
    referido_de: d.referido_de && postulaciones_(db).some((x) => x.postulacion_id === d.referido_de) ? d.referido_de : ''
  };
  agregarFila_(db, 'PODCAST_POSTULACIONES', p);
  return { postulacion_id: p.postulacion_id, token: p.token };
}

// Aprobar (y crear o completar el capítulo), dejar en espera, descartar o volver a «por revisar».
function revisar(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const p = postulaciones_(db).find((x) => x.postulacion_id === d.postulacion_id);
  if (!p) return errorValidacion_('postulacion_id', 'No existe.');
  if (['APROBADA', 'EN_ESPERA', 'DESCARTADA', 'RECIBIDA'].indexOf(d.estado) === -1) return errorValidacion_('estado', 'Estado no válido.');
  if (d.estado !== 'DESCARTADA' && !p.enviado_en) return errorValidacion_('estado', 'Todavía no llega el formulario de esta invitación.');
  const cambios = { estado: d.estado, nota_revision: t_(d.nota, 1000), revisado_por: norm_(contexto.email), revisado_en: ahora_(), actualizado_en: ahora_() };
  if (d.valoracion !== undefined && d.valoracion !== '') cambios.valoracion = Math.max(0, Math.min(5, Math.round(Number(d.valoracion) || 0)));
  if (Array.isArray(d.etiquetas)) cambios.etiquetas = JSON.stringify(d.etiquetas.filter((e) => ETIQUETAS.indexOf(e) !== -1));
  let capituloId = p.capitulo_id || '';
  if (d.estado === 'APROBADA') {
    const P = P_();
    const caps = leer_(db, 'PODCAST_CAPITULOS').filter(activa_);
    const cap = capituloId ? caps.find((c) => c.capitulo_id === capituloId) : null;
    if (cap) {
      // Completa lo que el capítulo no tenía con lo que mandó el invitado.
      const comp = {};
      if (!cap.cargo && p.cargo) comp.cargo = p.cargo;
      if (!cap.empresa && p.empresa) comp.empresa = p.empresa;
      if (Object.keys(comp).length) P.guardar(db, Object.assign({ capitulo_id: cap.capitulo_id }, comp), contexto);
    } else if (d.crear_capitulo) {
      const r = P.nuevo(db, { invitado: p.nombre, cargo: p.cargo, empresa: p.empresa, numero: d.numero, fecha_grabacion: d.fecha_grabacion }, contexto);
      if (!r.capitulo_id) return r;
      capituloId = r.capitulo_id;
      cambios.capitulo_id = capituloId;
    }
  }
  actualizarFilaPorId_(db, 'PODCAST_POSTULACIONES', 'postulacion_id', p.postulacion_id, cambios);
  return { postulacion_id: p.postulacion_id, estado: d.estado, capitulo_id: capituloId };
}

function configurar(db, data, contexto) {
  if (!P_().puede_(contexto, db)) return sinAcceso_();
  const valor = !!(data && data.abierta === true);
  const f = leer_(db, 'PODCAST_CONFIG').find((x) => x.clave === 'postulacion_abierta');
  const fila = { valor: JSON.stringify(valor), actualizado_por: norm_(contexto.email), actualizado_en: ahora_() };
  if (f) actualizarFilaPorId_(db, 'PODCAST_CONFIG', 'clave', 'postulacion_abierta', fila);
  else agregarFila_(db, 'PODCAST_CONFIG', Object.assign({ clave: 'postulacion_abierta' }, fila));
  return { abierta: valor };
}

module.exports = {
  formularioPublico, registrarInicio, preguntaAnterior_, enviarFormulario, lista, crearInvitacion, revisar, configurar,
  deCapitulo_, porRevisar_, dimensiones_, RUBROS, REDES, ESTADOS, ETIQUETAS, _reiniciarTopes: () => envios_.clear()
};
