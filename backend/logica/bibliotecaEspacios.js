'use strict';
/**
 * bibliotecaEspacios.js — lo que rodea al material de la Biblioteca (27-12-2026):
 *
 *  Comentarios   cualquiera avisa que un material está viejo, tiene un error o le falta algo. Lo ve
 *                quien lo escribió y quien revisa; al responder se le avisa a la persona.
 *  Ideas         «necesito tal capacitación»: todo el personal las ve, las propone y las apoya.
 *                Quien revisa responde, pone a alguien a cargo y deja el link cuando está lista.
 *  Publicaciones el calendario de lo que se sube a cada red. Solo Marketing.
 *  Contactos     personas por empresa con cargo y correo: el directorio de SIGSO más lo agregado
 *                aquí. Son datos personales: Marketing, jefaturas, gerencia y a quien se le dé permiso.
 *  Permisos      quien administra la Biblioteca puede dar REVISAR, PUBLICACIONES o CONTACTOS.
 *
 * Lo que una cuenta no puede ver no sale del servidor.
 */
const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, agregarFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('./bibliotecaCentro');

const TIPOS_COMENTARIO = [['ACTUALIZAR', 'Está desactualizado'], ['ERROR', 'Tiene un error'], ['SUGERENCIA', 'Sugerencia'], ['PREGUNTA', 'Pregunta']];
const ESTADOS_COMENTARIO = [['NUEVO', 'Por revisar'], ['EN_CURSO', 'Se está corrigiendo'], ['LISTO', 'Resuelto'], ['DESCARTADO', 'No se hará']];
const TIPOS_IDEA = [['capacitacion', 'Capacitación'], ['video', 'Video'], ['presentacion', 'Presentación'], ['flyer', 'Flyer o impreso'], ['publicacion', 'Publicación o reel'],
  ['catalogo', 'Catálogo'], ['sticker', 'Stickers o mascota'], ['documento', 'Documento o guía'], ['otro', 'Otra cosa']];
const ESTADOS_IDEA = [['NUEVA', 'Nueva'], ['APROBADA', 'Se va a hacer'], ['EN_CURSO', 'Haciéndose'], ['LISTA', 'Lista'], ['DESCARTADA', 'No se hará']];
const REDES_PUB = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['linkedin', 'LinkedIn'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['whatsapp', 'WhatsApp'], ['web', 'Página web']];
const FORMATOS_PUB = [['POST', 'Publicación'], ['REEL', 'Reel'], ['CARRUSEL', 'Carrusel'], ['HISTORIA', 'Historia'], ['VIDEO', 'Video'], ['ESTADO', 'Estado de WhatsApp']];
const ESTADOS_PUB = [['IDEA', 'Idea'], ['PREPARACION', 'En preparación'], ['APROBADA', 'Aprobada'], ['PROGRAMADA', 'Programada'], ['PUBLICADA', 'Publicada']];
const PERMISOS = [['REVISAR', 'Revisar comentarios e ideas'], ['PUBLICACIONES', 'Manejar el calendario de publicaciones'], ['CONTACTOS', 'Ver los contactos']];

const { texto_, link_, dia_ } = C;
function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function si_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function en_(l, v) { return l.some((x) => x[0] === v); }
function lista_(v) { if (Array.isArray(v)) return v; try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch (e) { return []; } }
function mal_(campo, m) { return { _validationError: true, campo, message: m }; }
function no_(m) { return { _forbidden: true, message: m }; }
const SIN_SESION = 'Ingresa a SIGSO para usar la biblioteca.';

/** Quién mira y qué puede: una sola vez por pedido. */
function quien_(db, ctx) {
  const p = C.perfil_(db, ctx);
  const dados = new Set(leer_(db, 'BIBLIOTECA_PERMISOS').filter((x) => si_(x.activo) && p.correos.has(correo_(x.usuario_email))).map((x) => x.permiso));
  const mkt = p.areas.has('MARKETING');
  return { perfil: p, email: correo_(ctx.email), nombre: texto_(ctx.nombre, 120) || nombres_(db, [ctx.email])[correo_(ctx.email)] || correo_(ctx.email), administra: p.administra,
    revisa: p.administra || dados.has('REVISAR'),
    publicaciones: p.administra || mkt || dados.has('PUBLICACIONES'), publica: p.administra || dados.has('PUBLICACIONES'),
    contactos: p.administra || mkt || p.areas.has('JEFATURA') || p.areas.has('GERENCIA') || dados.has('CONTACTOS') };
}
function nombres_(db, correos) {
  try { const f = require('./directorioPersonas').fichas(db, correos); const r = {}; Object.keys(f).forEach((k) => { r[k] = f[k].nombre; }); return r; } catch (e) { return {}; }
}
/** Quienes revisan: los que tienen el permiso dado; si no hay ninguno, quienes administran por Marketing. */
function revisores_(db) {
  const dados = leer_(db, 'BIBLIOTECA_PERMISOS').filter((x) => si_(x.activo) && x.permiso === 'REVISAR').map((x) => correo_(x.usuario_email));
  if (dados.length) return dados;
  return leer_(db, 'CI_MIEMBROS').filter((m) => si_(m.activa) && m.depto === 'MARKETING' && (m.rol === 'JEFATURA' || m.rol === 'REGISTRA')).map((m) => correo_(m.usuario_email));
}
function avisar_(db, correos, yo, titulo, mensaje) {
  const items = [...new Set(correos.map(correo_))].filter((c) => c && c !== yo.email)
    .map((c) => ({ destinatario: c, tipo: 'BIBLIOTECA', titulo, mensaje: texto_(mensaje, 200), modulo_id: 'biblioteca', texto_accion: 'Abrir', vidaHoras: 24 * 7 }));
  if (!items.length) return;
  try { require('./notificacionesApp').encolarLote(db, items); } catch (e) { /* sin campana: lo guardado queda igual */ }
}
function buscar_(db, hoja, campo, id) { return leer_(db, hoja).find((x) => x[campo] === texto_(id, 80) && si_(x.activa)) || null; }
const ahora_ = () => new Date().toISOString();

// --- Leer todo de una vez ----------------------------------------------------------------
function getEspacios(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const yo = quien_(db, ctx), mio = (c) => yo.perfil.correos.has(correo_(c));
  const r = {
    puede: { administra: yo.administra, revisa: yo.revisa, publicaciones: yo.publicaciones, publica: yo.publica, contactos: yo.contactos },
    listas: { comentario: TIPOS_COMENTARIO, estado_comentario: ESTADOS_COMENTARIO, idea: TIPOS_IDEA, estado_idea: ESTADOS_IDEA, redes: REDES_PUB, formato: FORMATOS_PUB, estado_pub: ESTADOS_PUB, permisos: PERMISOS },
    comentarios: leer_(db, 'BIBLIOTECA_COMENTARIOS').filter((c) => si_(c.activa) && (yo.revisa || mio(c.autor_email))).map((c) => ({
      id: c.comentario_id, destino: c.destino, destino_id: c.destino_id, titulo: c.titulo, empresa_id: c.empresa_id, tipo: c.tipo, texto: c.texto, autor: c.autor_nombre, mio: mio(c.autor_email),
      fecha: c.fecha, estado: c.estado, respuesta: c.respuesta || '', respondido_por: c.respondido_por || '', respondido_en: c.respondido_en || '' })).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))),
    ideas: leer_(db, 'BIBLIOTECA_IDEAS').filter((i) => si_(i.activa)).map((i) => { const v = lista_(i.votos).map(correo_); return {
      id: i.idea_id, empresa_id: i.empresa_id, tipo: i.tipo, titulo: i.titulo, idea: i.idea, para_quien: i.para_quien || '', consideraciones: i.consideraciones || '', referencia: i.referencia || '',
      para_cuando: i.para_cuando || '', estado: i.estado, votos: v.length, votada: v.some(mio), autor: i.autor_nombre, mia: mio(i.autor_email), fecha: i.fecha, responsable: i.responsable || '',
      respuesta: i.respuesta || '', resultado_link: i.resultado_link || '' }; }).sort((a, b) => b.votos - a.votos || String(b.fecha).localeCompare(String(a.fecha)))
  };
  if (yo.publicaciones) r.publicaciones = leer_(db, 'BIBLIOTECA_PUBLICACIONES').filter((p) => si_(p.activa)).map((p) => ({
    id: p.publicacion_id, empresa_id: p.empresa_id, titulo: p.titulo, redes: lista_(p.redes), formato: p.formato, fecha: p.fecha || '', hora: p.hora || '', texto: p.texto || '', link_material: p.link_material || '',
    campana: p.campana || '', responsable: p.responsable || '', estado: p.estado, link_publicado: p.link_publicado || '', notas: p.notas || '' }))
    .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || a.hora.localeCompare(b.hora));
  if (yo.contactos) r.contactos = contactos_(db);
  if (yo.administra) r.permisos = leer_(db, 'BIBLIOTECA_PERMISOS').filter((x) => si_(x.activo)).map((x) => ({ correo: x.usuario_email, nombre: x.nombre, permiso: x.permiso }));
  return r;
}

// --- Comentarios -------------------------------------------------------------------------
/** El material que se comenta, solo si esta cuenta lo puede ver. */
function destino_(db, d, yo, ctx) {
  const id = texto_(d.destino_id, 80);
  if (d.destino === 'pieza') {
    const p = leer_(db, 'BIBLIOTECA_PIEZAS').find((x) => x.pieza_id === id && si_(x.activa));
    return p && C.puedeVer_(p, yo.perfil) ? { titulo: p.titulo, empresa_id: p.empresa_id } : null;
  }
  if (d.destino === 'video') {
    const b = require('./biblioteca').getBiblioteca(db, {}, ctx);
    const m = (b.materiales || b.lista || []).find((x) => x.codigo === id);
    if (!m) return null;
    const e = C.empresas_(db).find((x) => x.marca_video && x.marca_video === m.marca);
    return { titulo: m.titulo, empresa_id: e ? e.empresa_id : '' };
  }
  const e = d.destino === 'empresa' && C.empresas_(db).find((x) => x.empresa_id === id);
  return e ? { titulo: e.nombre, empresa_id: e.empresa_id } : null;
}
function comentar(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const d = data || {}, yo = quien_(db, ctx);
  const que = destino_(db, d, yo, ctx);
  if (!que) return mal_('destino_id', 'Ese material ya no está en la Biblioteca.');
  if (!en_(TIPOS_COMENTARIO, d.tipo)) return mal_('tipo', 'Elige qué pasa con el material.');
  const texto = texto_(d.texto, 1200);
  if (!texto) return mal_('texto', 'Escribe tu comentario.');
  const id = crypto.randomUUID();
  agregarFila_(db, 'BIBLIOTECA_COMENTARIOS', { comentario_id: id, destino: d.destino, destino_id: texto_(d.destino_id, 80), titulo: que.titulo, empresa_id: que.empresa_id, tipo: d.tipo, texto,
    autor_email: yo.email, autor_nombre: yo.nombre, fecha: ahora_(), estado: 'NUEVO', respuesta: '', respondido_por: '', respondido_en: '', activa: true });
  avisar_(db, revisores_(db), yo, 'Comentario en «' + que.titulo + '»', yo.nombre + ': ' + texto);
  return { comentario_id: id };
}
function responderComentario(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const d = data || {}, yo = quien_(db, ctx);
  const c = buscar_(db, 'BIBLIOTECA_COMENTARIOS', 'comentario_id', d.comentario_id);
  // Quien lo escribió puede retirarlo mientras nadie lo ha tomado; responder, solo quien revisa.
  if (d.retirar) {
    if (!c || !(yo.revisa || yo.perfil.correos.has(correo_(c.autor_email)))) return no_('Solo puedes quitar tus comentarios.');
    if (!yo.revisa && c.estado !== 'NUEVO') return mal_('comentario_id', 'Ya lo están revisando: no se puede quitar.');
    actualizarFilaPorId_(db, 'BIBLIOTECA_COMENTARIOS', 'comentario_id', c.comentario_id, { activa: false });
    return { retirado: true };
  }
  if (!yo.revisa) return no_('Solo quien revisa los comentarios puede responder.');
  if (!c) return mal_('comentario_id', 'Ese comentario ya no está.');
  if (!en_(ESTADOS_COMENTARIO, d.estado)) return mal_('estado', 'Elige cómo queda el comentario.');
  const respuesta = texto_(d.respuesta, 1200);
  actualizarFilaPorId_(db, 'BIBLIOTECA_COMENTARIOS', 'comentario_id', c.comentario_id, { estado: d.estado, respuesta, respondido_por: yo.nombre, respondido_en: ahora_() });
  if (d.estado !== c.estado || respuesta !== (c.respuesta || '')) {
    avisar_(db, [c.autor_email], yo, 'Tu comentario en «' + c.titulo + '»: ' + ESTADOS_COMENTARIO.find((x) => x[0] === d.estado)[1].toLowerCase(), respuesta);
  }
  return { comentario_id: c.comentario_id };
}

// --- Ideas y pedidos ---------------------------------------------------------------------
function guardarIdea(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const d = data || {}, yo = quien_(db, ctx);
  const antes = d.idea_id ? buscar_(db, 'BIBLIOTECA_IDEAS', 'idea_id', d.idea_id) : null;
  if (d.idea_id && !antes) return mal_('idea_id', 'Esa idea ya no está.');
  if (antes && !(yo.revisa || yo.perfil.correos.has(correo_(antes.autor_email)))) return no_('Solo quien la propuso puede cambiarla.');
  if (antes && !yo.revisa && antes.estado !== 'NUEVA') return mal_('idea_id', 'Ya la están viendo: deja lo nuevo en otra idea.');
  if (d.retirar) {
    if (!antes) return mal_('idea_id', 'Esa idea ya no está.');
    actualizarFilaPorId_(db, 'BIBLIOTECA_IDEAS', 'idea_id', antes.idea_id, { activa: false, actualizado_en: ahora_() });
    return { retirada: true };
  }
  const emp = texto_(d.empresa_id, 60);
  if (emp && !C.empresas_(db).some((e) => e.empresa_id === emp)) return mal_('empresa_id', 'Elige la empresa.');
  if (!en_(TIPOS_IDEA, d.tipo)) return mal_('tipo', 'Elige qué se necesita.');
  const titulo = texto_(d.titulo, 160), idea = texto_(d.idea, 2000);
  if (!titulo) return mal_('titulo', 'Escribe qué se necesita.');
  if (!idea) return mal_('idea', 'Cuenta la idea principal.');
  const referencia = texto_(d.referencia, 600);
  if (referencia && !link_(referencia)) return mal_('referencia', 'La referencia debe ser un link que empiece con https://');
  const fila = { empresa_id: emp, tipo: d.tipo, titulo, idea, para_quien: texto_(d.para_quien, 300), consideraciones: texto_(d.consideraciones, 2000), referencia, para_cuando: dia_(d.para_cuando), actualizado_en: ahora_() };
  if (antes) { actualizarFilaPorId_(db, 'BIBLIOTECA_IDEAS', 'idea_id', antes.idea_id, fila); return { idea_id: antes.idea_id }; }
  const id = crypto.randomUUID();
  agregarFila_(db, 'BIBLIOTECA_IDEAS', Object.assign({ idea_id: id, estado: 'NUEVA', votos: JSON.stringify([yo.email]), autor_email: yo.email, autor_nombre: yo.nombre, fecha: ahora_(),
    responsable: '', respuesta: '', resultado_link: '', respondido_por: '', activa: true }, fila));
  avisar_(db, revisores_(db), yo, 'Nueva idea: ' + titulo, yo.nombre + ': ' + idea);
  return { idea_id: id };
}
function votarIdea(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const yo = quien_(db, ctx), i = buscar_(db, 'BIBLIOTECA_IDEAS', 'idea_id', data && data.idea_id);
  if (!i) return mal_('idea_id', 'Esa idea ya no está.');
  const v = lista_(i.votos).map(correo_), sin = v.filter((c) => !yo.perfil.correos.has(c));
  const nuevos = sin.length === v.length ? v.concat([yo.email]) : sin;
  actualizarFilaPorId_(db, 'BIBLIOTECA_IDEAS', 'idea_id', i.idea_id, { votos: JSON.stringify(nuevos) });
  return { votos: nuevos.length, votada: nuevos.length > v.length };
}
function responderIdea(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const d = data || {}, yo = quien_(db, ctx);
  if (!yo.revisa) return no_('Solo quien revisa las ideas puede responder.');
  const i = buscar_(db, 'BIBLIOTECA_IDEAS', 'idea_id', d.idea_id);
  if (!i) return mal_('idea_id', 'Esa idea ya no está.');
  if (!en_(ESTADOS_IDEA, d.estado)) return mal_('estado', 'Elige cómo queda la idea.');
  const link = texto_(d.resultado_link, 600);
  if (link && !link_(link)) return mal_('resultado_link', 'El link debe empezar con https://');
  actualizarFilaPorId_(db, 'BIBLIOTECA_IDEAS', 'idea_id', i.idea_id, { estado: d.estado, respuesta: texto_(d.respuesta, 1200), responsable: texto_(d.responsable, 120), resultado_link: link, respondido_por: yo.nombre, actualizado_en: ahora_() });
  if (d.estado !== i.estado) avisar_(db, [i.autor_email].concat(d.estado === 'LISTA' ? lista_(i.votos) : []), yo, 'Idea «' + i.titulo + '»: ' + ESTADOS_IDEA.find((x) => x[0] === d.estado)[1].toLowerCase(), d.respuesta);
  return { idea_id: i.idea_id };
}

// --- Calendario de publicaciones ------------------------------------------------------------
function filaPub_(db, d) {
  if (!C.empresas_(db).some((e) => e.empresa_id === texto_(d.empresa_id, 60))) return { error: mal_('empresa_id', 'Elige la empresa.') };
  const titulo = texto_(d.titulo, 160);
  if (!titulo) return { error: mal_('titulo', 'Escribe de qué es la publicación.') };
  const redes = [...new Set(lista_(d.redes).filter((r) => en_(REDES_PUB, r)))];
  if (!redes.length) return { error: mal_('redes', 'Marca al menos una red.') };
  const estado = en_(ESTADOS_PUB, d.estado) ? d.estado : 'IDEA';
  const fecha = dia_(d.fecha), hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(d.hora || '') ? d.hora : '';
  if ((estado === 'PROGRAMADA' || estado === 'PUBLICADA') && !fecha) return { error: mal_('fecha', 'Ponle la fecha en que se publica.') };
  for (const k of ['link_material', 'link_publicado']) if (texto_(d[k], 600) && !link_(d[k])) return { error: mal_(k, 'El link debe empezar con https://') };
  return { fila: { empresa_id: texto_(d.empresa_id, 60), titulo, redes: JSON.stringify(redes), formato: en_(FORMATOS_PUB, d.formato) ? d.formato : 'POST', fecha, hora, texto: texto_(d.texto, 4000),
    link_material: link_(d.link_material), campana: texto_(d.campana, 100), responsable: texto_(d.responsable, 120), estado, link_publicado: link_(d.link_publicado), notas: texto_(d.notas, 1000) } };
}
const NO_PUBLICA = 'Solo Marketing puede cambiar el calendario de publicaciones.';
function guardarPublicacion(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const d = data || {}, yo = quien_(db, ctx);
  if (!yo.publica) return no_(NO_PUBLICA);
  const antes = d.publicacion_id ? buscar_(db, 'BIBLIOTECA_PUBLICACIONES', 'publicacion_id', d.publicacion_id) : null;
  if (d.publicacion_id && !antes) return mal_('publicacion_id', 'Esa publicación ya no está.');
  const r = filaPub_(db, d);
  if (r.error) return r.error;
  Object.assign(r.fila, { actualizado_por: yo.email, actualizado_en: ahora_() });
  if (antes) { actualizarFilaPorId_(db, 'BIBLIOTECA_PUBLICACIONES', 'publicacion_id', antes.publicacion_id, r.fila); return { publicacion_id: antes.publicacion_id }; }
  const id = crypto.randomUUID();
  agregarFila_(db, 'BIBLIOTECA_PUBLICACIONES', Object.assign({ publicacion_id: id, creado_por: yo.email, creado_nombre: yo.nombre, creado_en: ahora_(), activa: true }, r.fila));
  return { publicacion_id: id };
}
/** Cambiar solo la etapa, o quitarla del calendario. */
function moverPublicacion(db, data, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  const d = data || {}, yo = quien_(db, ctx);
  if (!yo.publica) return no_(NO_PUBLICA);
  const p = buscar_(db, 'BIBLIOTECA_PUBLICACIONES', 'publicacion_id', d.publicacion_id);
  if (!p) return mal_('publicacion_id', 'Esa publicación ya no está.');
  const sello = { actualizado_por: yo.email, actualizado_en: ahora_() };
  if (d.retirar) { actualizarFilaPorId_(db, 'BIBLIOTECA_PUBLICACIONES', 'publicacion_id', p.publicacion_id, Object.assign({ activa: false }, sello)); return { retirada: true }; }
  if (!en_(ESTADOS_PUB, d.estado)) return mal_('estado', 'Elige la etapa.');
  if ((d.estado === 'PROGRAMADA' || d.estado === 'PUBLICADA') && !p.fecha) return mal_('fecha', 'Ponle primero la fecha en que se publica.');
  actualizarFilaPorId_(db, 'BIBLIOTECA_PUBLICACIONES', 'publicacion_id', p.publicacion_id, Object.assign({ estado: d.estado }, sello));
  return { publicacion_id: p.publicacion_id };
}

// --- Contactos ------------------------------------------------------------------------------
const llano_ = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
/** Los agregados aquí más el directorio de SIGSO (sin RUT). Una persona con el mismo correo sale una vez. */
function contactos_(db) {
  const empresas = C.empresas_(db);
  const catalogo = new Map(leer_(db, 'CAT_EMPRESAS').map((e) => [e.empresa_id, e.nombre || '']));
  const deEmpresa = (id) => { const n = llano_(catalogo.get(id) || id); const e = n && empresas.find((x) => llano_(x.nombre) === n || llano_(x.empresa_id) === n); return e ? { empresa_id: e.empresa_id } : { empresa_id: '', empresa: catalogo.get(id) || '' }; };
  const filas = leer_(db, 'BIBLIOTECA_CONTACTOS');
  const propios = filas.filter((c) => si_(c.activa)).map((c) => ({ id: c.contacto_id, empresa_id: c.empresa_id, nombre: c.nombre, cargo: c.cargo || '', area: c.area || '',
    correo: c.correo || '', telefono: c.telefono || '', credencial: si_(c.credencial), nota: c.nota || '',
    foto: c.foto || '', credencial_link: c.credencial_link || '', sigso: /^sigso:/.test(c.clave || '') }));
  // Del directorio no sale quien ya está aquí ni quien se quitó de aquí (aunque siga con cuenta en SIGSO).
  const vistos = new Set(filas.map((c) => correo_(c.correo)).filter(Boolean)), porNombre = new Set(filas.map((c) => llano_(c.nombre))), claves = new Set(filas.map((c) => c.clave).filter(Boolean));
  leer_(db, 'DIRECTORIO_PERSONAS').filter((p) => si_(p.activa) && p.nombre).forEach((p) => {
    const correos = lista_(p.emails).map(correo_).filter(Boolean);
    if (claves.has('sigso:' + p.persona_id) || correos.some((c) => vistos.has(c)) || porNombre.has(llano_(p.nombre))) return;
    propios.push(Object.assign({ id: 'sigso:' + p.persona_id, nombre: p.nombre, cargo: p.cargo_principal || '', area: '', correo: correos[0] || '', telefono: '', credencial: false, nota: '', sigso: true }, deEmpresa(p.empresa_id)));
  });
  return propios.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
function filaContacto_(empresas, d) {
  const emp = texto_(d.empresa_id, 60);
  if (!empresas.some((e) => e.empresa_id === emp)) return { error: mal_('empresa_id', 'Elige la empresa.') };
  const nombre = texto_(d.nombre, 120), correo = correo_(texto_(d.correo, 160)), telefono = texto_(d.telefono, 40);
  if (!nombre) return { error: mal_('nombre', 'Escribe el nombre.') };
  if (correo && !/^[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}$/.test(correo)) return { error: mal_('correo', 'Revisa el correo.') };
  if (telefono && !/^[+\d][\d\s()-]{5,}$/.test(telefono)) return { error: mal_('telefono', 'Revisa el teléfono.') };
  const foto = C.imagenLink_(d.foto), cred = texto_(d.credencial_link, 600);
  if (foto === null) return { error: mal_('foto', 'La foto debe ser el link de una imagen que esté en Drive.') };
  if (cred && !link_(cred)) return { error: mal_('credencial_link', 'El link de la credencial debe empezar con https://') };
  return { fila: { foto, credencial_link: cred, empresa_id: emp, nombre, cargo: texto_(d.cargo, 120), area: texto_(d.area, 80), correo, telefono, credencial: si_(d.credencial) || !!cred, nota: texto_(d.nota, 400) } };
}
function soloAdmin_(db, ctx) {
  if (!ctx || !ctx.email) return no_(SIN_SESION);
  return C.perfil_(db, ctx).administra ? null : no_('Solo quien administra la Biblioteca puede hacer este cambio.');
}
function guardarContacto(db, data, ctx) {
  const no = soloAdmin_(db, ctx); if (no) return no;
  const d = data || {}, sello = { actualizado_por: ctx.email, actualizado_en: ahora_() };
  // Quien viene del directorio de SIGSO se corrige o se oculta con una fila propia; su cuenta no se toca.
  if (/^sigso:/.test(d.contacto_id || '')) {
    const p = contactos_(db).find((c) => c.id === d.contacto_id);
    if (!p) return mal_('contacto_id', 'Esa persona ya no está en los contactos.');
    const r = d.retirar ? { fila: { empresa_id: p.empresa_id, nombre: p.nombre, cargo: p.cargo, area: '', correo: p.correo, telefono: '', credencial: false, nota: '', foto: '', credencial_link: '' } } : filaContacto_(C.empresas_(db), d);
    if (r.error) return r.error;
    const nuevo = crypto.randomUUID();
    agregarFila_(db, 'BIBLIOTECA_CONTACTOS', Object.assign({ contacto_id: nuevo, clave: d.contacto_id, activa: !d.retirar, creado_por: ctx.email, creado_en: ahora_() }, sello, r.fila));
    return d.retirar ? { retirado: true } : { contacto_id: nuevo };
  }
  const antes = d.contacto_id ? buscar_(db, 'BIBLIOTECA_CONTACTOS', 'contacto_id', d.contacto_id) : null;
  if (d.contacto_id && !antes) return mal_('contacto_id', 'Ese contacto ya no está.');
  if (d.retirar) {
    if (!antes) return mal_('contacto_id', 'Ese contacto ya no está.');
    actualizarFilaPorId_(db, 'BIBLIOTECA_CONTACTOS', 'contacto_id', antes.contacto_id, Object.assign({ activa: false }, sello));
    return { retirado: true };
  }
  const r = filaContacto_(C.empresas_(db), d);
  if (r.error) return r.error;
  if (antes) { actualizarFilaPorId_(db, 'BIBLIOTECA_CONTACTOS', 'contacto_id', antes.contacto_id, Object.assign(r.fila, sello)); return { contacto_id: antes.contacto_id }; }
  const id = crypto.randomUUID();
  agregarFila_(db, 'BIBLIOTECA_CONTACTOS', Object.assign({ contacto_id: id, clave: '', activa: true, creado_por: ctx.email, creado_en: ahora_(), actualizado_por: '', actualizado_en: ahora_() }, r.fila));
  return { contacto_id: id };
}
/** Carga desde el archivo. Se repite sin duplicar: lo editado o quitado a mano se respeta. */
function importarContactos(db, data, ctx) {
  const no = soloAdmin_(db, ctx); if (no) return no;
  const lista = data && Array.isArray(data.contactos) ? data.contactos : [];
  if (!lista.length || lista.length > 1000) return mal_('contactos', 'El archivo debe traer entre 1 y 1.000 contactos.');
  const empresas = C.empresas_(db), hay = new Set();
  leer_(db, 'BIBLIOTECA_CONTACTOS').forEach((c) => { hay.add(c.clave); hay.add(c.empresa_id + '|' + llano_(c.nombre)); });
  const nuevos = [], errores = []; let respetados = 0;
  lista.forEach((d, i) => {
    const r = filaContacto_(empresas, d || {});
    if (r.error) { errores.push({ fila: i + 1, titulo: texto_(d && d.nombre, 80), motivo: r.error.message }); return; }
    const clave = r.fila.empresa_id + '|' + llano_(r.fila.nombre);
    if (hay.has(clave)) { respetados++; return; }
    hay.add(clave);
    nuevos.push(Object.assign({ contacto_id: crypto.randomUUID(), clave, activa: true, creado_por: ctx.email, creado_en: ahora_(), actualizado_por: '', actualizado_en: ahora_() }, r.fila));
  });
  if (nuevos.length) agregarFilas_(db, 'BIBLIOTECA_CONTACTOS', nuevos);
  return { nuevos: nuevos.length, respetados, errores: errores.slice(0, 50), con_error: errores.length };
}

// --- Permisos ---------------------------------------------------------------------------------
function guardarPermiso(db, data, ctx) {
  const no = soloAdmin_(db, ctx); if (no) return no;
  const d = data || {}, correo = correo_(texto_(d.correo, 160));
  if (!en_(PERMISOS, d.permiso)) return mal_('permiso', 'Elige el permiso.');
  const fila = leer_(db, 'BIBLIOTECA_PERMISOS').find((x) => correo_(x.usuario_email) === correo && x.permiso === d.permiso);
  if (d.quitar) {
    if (fila) actualizarFilaPorId_(db, 'BIBLIOTECA_PERMISOS', 'permiso_id', fila.permiso_id, { activo: false, dado_por: ctx.email, dado_en: ahora_() });
    return { quitado: true };
  }
  const cuenta = leer_(db, 'CUENTAS_PORTAL').find((c) => si_(c.activo) && (lista_(c.emails).map(correo_).includes(correo) || correo_(c.usuario) === correo));
  if (!correo || !cuenta) return mal_('correo', 'Ese correo no tiene una cuenta activa en SIGSO.');
  const datos = { nombre: cuenta.nombre || correo, activo: true, dado_por: ctx.email, dado_en: ahora_() };
  if (fila) actualizarFilaPorId_(db, 'BIBLIOTECA_PERMISOS', 'permiso_id', fila.permiso_id, datos);
  else agregarFila_(db, 'BIBLIOTECA_PERMISOS', Object.assign({ permiso_id: crypto.randomUUID(), usuario_email: correo, permiso: d.permiso }, datos));
  return { correo, nombre: datos.nombre };
}

module.exports = { getEspacios, comentar, responderComentario, guardarIdea, votarIdea, responderIdea, guardarPublicacion, moverPublicacion, guardarContacto, importarContactos, guardarPermiso };
