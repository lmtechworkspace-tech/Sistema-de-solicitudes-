'use strict';

/**
 * bibliotecaCentro.js — Biblioteca como centro multimedia del grupo (26-12-2026).
 *
 * Una portada con todas las empresas y, por empresa, su material en secciones (videos,
 * presentaciones, flyers, publicaciones, capacitación, logos, fotos y documentos), sus
 * versiones o ramas (p. ej. Gestión Integral: constructoras y agrícola) y sus redes sociales.
 *
 *   - BIBLIOTECA_PIEZAS: una fila por material. Solo guarda el LINK (nunca el archivo). Una
 *     carpeta de Drive (un carrusel, un día de estados, una campaña) es una sola pieza con su
 *     cantidad de archivos.
 *   - BIBLIOTECA_EMPRESAS: lo que se cambió de una empresa (descripción, ramas, redes). Lo que no
 *     se ha tocado sale de EMPRESAS_BASE.
 *
 * Los videos con código (GDE-14, RLD-01…) siguen en BIBLIOTECA_MATERIAL (biblioteca.js): la
 * pantalla los suma a la página de su empresa. Aquí no se duplican.
 *
 * Quién ve qué: igual que los videos, lo que la cuenta no puede ver no sale del servidor (ni su
 * link). Sin decisión guardada, las publicaciones de redes son de Marketing y lo demás, de todos.
 * Lo marcado «No publicar» o «Por revisar» lo ven Marketing y quien administra.
 *
 * CLAVES: aquí no se guarda ninguna. Las de redes y plataformas viven en el módulo Credenciales
 * (cifrado, con segundo factor y bitácora); la pantalla solo muestra el acceso a quien lo tiene.
 *
 * Los links de Drive NO están en el repositorio (es público): se cargan con importarPiezas o desde
 * la pantalla. Los de EMPRESAS_BASE son páginas y perfiles públicos.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, agregarFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');

const SECCIONES = [
  ['videos', 'Videos'], ['presentaciones', 'Presentaciones'], ['flyers', 'Flyers e impresos'], ['publicaciones', 'Publicaciones'],
  ['catalogos', 'Catálogos'], ['capacitacion', 'Capacitación'], ['mascotas', 'Mascotas y stickers'], ['logos', 'Logos y marca'], ['fotos', 'Fotos y capturas'], ['documentos', 'Documentos']
];
const REDES = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['web', 'Página web'], ['youtube', 'YouTube'], ['tiktok', 'TikTok']];
const ESTADOS_RED = [['activo', 'Activa'], ['inactivo', 'Inactiva'], ['proceso', 'En activación'], ['no_tiene', 'No tiene']];
const ESTADOS = [['VIGENTE', 'Vigente'], ['REVISAR', 'Por revisar'], ['NO_PUBLICAR', 'No publicar']];
const FORMATOS = ['video', 'imagen', 'pdf', 'presentacion', 'documento', 'planilla', 'web', 'zip', 'editable', 'carpeta', 'dia', 'archivo'];
const GRUPOS = [['plataformas', 'Plataformas'], ['homebusiness', 'Grupo HomeBusiness'], ['otras', 'Otras marcas'], ['interno', 'Uso interno']];
// Quién lo ve, en palabras: cada opción es un modo + áreas (las mismas de «¿Quién ve qué?» más PLATAFORMAS).
const ACCESOS = {
  todos: { nombre: 'Todo el personal', modo: 'todos', areas: [] },
  marketing: { nombre: 'Marketing', modo: 'restringido', areas: ['MARKETING'] },
  ventas: { nombre: 'Marketing, jefaturas y gerencia', modo: 'restringido', areas: ['MARKETING', 'JEFATURA', 'GERENCIA'] },
  equipo: { nombre: 'Dpto. de Plataformas y Marketing', modo: 'restringido', areas: ['PLATAFORMAS', 'MARKETING'] },
  admin: { nombre: 'Solo quien administra la Biblioteca', modo: 'restringido', areas: [] }
};

function red_(facebook, instagram, linkedin, web) {
  const una = (red, v) => (v ? { red, estado: v[0], url: v[1] || '' } : null);
  return [una('facebook', facebook), una('instagram', instagram), una('linkedin', linkedin), una('web', web)].filter(Boolean);
}
const NO = ['no_tiene'];
// Las empresas y marcas del grupo con sus redes, como las entregó la dirección el 26-12-2026.
const EMPRESAS_BASE = [
  { empresa_id: 'gde', nombre: 'GDE', grupo: 'plataformas', logo: 'assets/marcas/gde.png', color: '#013c2d', marca_video: 'gde',
    descripcion: 'Gestión Digital Empresarial: personas, firma y prevención en una sola plataforma.',
    ramas: [['agricola', 'Agrícola']],
    redes: red_(['activo', 'https://www.facebook.com/profile.php?id=61595667297860'], ['activo', 'https://www.instagram.com/gde_gestion'],
      ['activo', 'https://www.linkedin.com/company/gde-gesti%C3%B3n-digital-empresarial/'], ['inactivo', 'https://web.gd-e.cl/']) },
  { empresa_id: 'admgde', nombre: 'ADM GDE', grupo: 'plataformas', logo: '', color: '#5b6b8c', marca_video: '',
    descripcion: 'La plataforma interna desde donde se administra a los clientes de GDE.', ramas: [], redes: [] },
  { empresa_id: 'rld', nombre: 'RLD', grupo: 'plataformas', logo: 'assets/marcas/rld.png', color: '#1f4e96', marca_video: '',
    descripcion: 'Respaldo Legal de Documentos. Los videos, tutoriales y testimonios están en Gestión Integral, su plataforma.', ramas: [],
    redes: red_(['inactivo', 'https://www.facebook.com/RespaldoLegaldeDocumentos'], ['inactivo', 'https://www.instagram.com/rld_chile'],
      ['activo', 'https://www.linkedin.com/company/rld-gesti%C3%B3n-documental/'], ['activo', 'https://web.rld.cl/']) },
  { empresa_id: 'gi', nombre: 'Gestión Integral', grupo: 'plataformas', logo: 'assets/marcas/gi.png', color: '#1b2b44', marca_video: 'gi',
    descripcion: 'Plataforma de RLD para controlar contratistas. La versión original es para constructoras; la agrícola es una versión aparte.',
    ramas: [['constructoras', 'Constructoras (original)'], ['agricola', 'Agrícola'], ['municipal', 'Municipalidades']],
    redes: red_(NO, NO, NO, ['activo', 'https://rldintegral.cl/']) },
  { empresa_id: 'econtratistas', nombre: 'E-Contratistas', grupo: 'plataformas', logo: 'assets/marcas/econtratistas.png', color: '#f0820f', marca_video: '',
    descripcion: 'El portal de la construcción: contratistas, licitaciones y profesionales.', ramas: [],
    redes: red_(['inactivo', 'https://www.facebook.com/Econtratistaschile'], ['inactivo', 'https://www.instagram.com/econtratistas'],
      ['activo', 'https://www.linkedin.com/company/econtratistas/'], ['activo', 'https://www.econtratistas.cl/']) },
  { empresa_id: 'portalasesor', nombre: 'Portal Asesor', grupo: 'plataformas', logo: 'assets/marcas/portalasesor.png', color: '#1c8840', marca_video: '',
    descripcion: 'El portal de los asesores: prevención, legal y contabilidad.', ramas: [],
    redes: red_(null, null, null, ['activo', 'https://portalasesor.cl/']) },
  { empresa_id: 'homepymes', nombre: 'HomePymes', grupo: 'homebusiness', logo: 'assets/homepymes/logo-homepymes.png', color: '#d98b10', marca_video: 'hp',
    descripcion: 'Asesoría integral a pymes: contabilidad, recursos humanos y prevención de riesgos.',
    ramas: [['digital', 'HomePymes Digital'], ['contabilidad', 'Contabilidad'], ['rrhh', 'Recursos Humanos'], ['prevencion', 'Prevención'], ['agricola', 'Agrícola']],
    redes: red_(['activo', 'https://www.facebook.com/homepymes/'], ['activo', 'https://www.instagram.com/homepymes'],
      ['proceso', 'https://www.linkedin.com/company/homepymes-spa/'], ['activo', 'https://homepymes.cl/']) },
  { empresa_id: 'homeprevise', nombre: 'HomePrevise', grupo: 'homebusiness', logo: 'assets/marcas/homeprevise.png', color: '#2f8f3a', marca_video: '',
    descripcion: 'Asesoría en prevención de riesgos.', ramas: [],
    redes: red_(['inactivo', 'https://www.facebook.com/Homeprevise/'], ['inactivo', 'https://www.instagram.com/homeprevise_'],
      ['inactivo', 'https://www.linkedin.com/company/homeprevise/'], ['inactivo', 'https://www.homeprevise.cl/']) },
  { empresa_id: 'homeconsulting', nombre: 'HomeConsulting', grupo: 'homebusiness', logo: 'assets/marcas/homeconsulting.png', color: '#2b8fc4', marca_video: '',
    descripcion: 'Asesorías contables y tributarias.', ramas: [],
    redes: red_(['inactivo', 'https://www.facebook.com/homeconsultingcl/'], ['inactivo', 'https://www.instagram.com/homeconsulting_'],
      ['inactivo', 'https://www.linkedin.com/company/homeconsultingspa/home/'], ['inactivo', 'https://homeconsulting.cl/index.html']) },
  { empresa_id: 'virtualbaas', nombre: 'Virtual BaaS', grupo: 'homebusiness', logo: 'assets/marcas/virtualbaas.png', color: '#e07a3a', marca_video: '',
    descripcion: '', ramas: [],
    redes: red_(NO, ['inactivo', 'https://www.instagram.com/virtualbaas'], ['inactivo', 'https://www.linkedin.com/company/virtualbaas/'], ['inactivo', 'https://virtualbaas.cl/']) },
  { empresa_id: 'homebusiness', nombre: 'HomeBusiness', grupo: 'homebusiness', logo: '', color: '#33415c', marca_video: '',
    descripcion: 'La marca del grupo: lo que vale para todas las empresas.', ramas: [],
    redes: red_(NO, ['inactivo', 'https://www.instagram.com/grupo.homebusiness'], NO, ['inactivo', 'https://homebusiness.cl/']) },
  { empresa_id: 'ayb', nombre: 'AyB', grupo: 'otras', logo: 'assets/marcas/ayb.png', color: '#a81d1d', marca_video: 'ayb',
    descripcion: 'AyB Servicios Agrícolas.', ramas: [], redes: [] },
  { empresa_id: 'vdc', nombre: 'Vida de Contratistas', grupo: 'otras', logo: 'assets/podcast/logo-vdc.webp', color: '#b0542a', marca_video: 'vdc',
    descripcion: 'El podcast: capítulos completos, reels de cada entrevista y sus portadas.', ramas: [], redes: [] },
  { empresa_id: 'faas', nombre: 'FAAS', grupo: 'otras', logo: '', color: '#4a5568', marca_video: '', descripcion: 'FAAS Ltda.', ramas: [], redes: [] },
  { empresa_id: 'procae', nombre: 'Procae', grupo: 'otras', logo: '', color: '#1f2138', marca_video: '', descripcion: '', ramas: [],
    redes: red_(NO, ['inactivo', 'https://www.instagram.com/procaecl'], NO, NO) },
  { empresa_id: 'interno', nombre: 'SIGSO y procesos internos', grupo: 'interno', logo: '', color: '#0d6b86', marca_video: 'interno',
    descripcion: 'Cómo trabajamos por dentro. No se envía a clientes.', ramas: [], redes: [], solo_con_material: true }
];

const P = require('./bibliotecaPresentaciones');

function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 200); }
function json_(v, d) { if (v && typeof v === 'object') return v; try { return JSON.parse(v) || d; } catch (err) { return d; } }
function slug_(v) { return texto_(v, 60).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
function link_(v) { const s = texto_(v, 600); return /^https:\/\/[^\s"'<>\\]+$/.test(s) ? s : ''; }
function en_(lista, v) { return lista.some((x) => x[0] === v); }
function idDrive_(link) { const m = /^https:\/\/(?:drive|docs)\.google\.com\/(?:file|document|spreadsheets|presentation)\/d\/([\w-]{10,})/.exec(link || ''); return m ? m[1] : ''; }
function idCarpeta_(link) { const m = /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/.exec(link || ''); return m ? m[1] : ''; }
/** Una imagen para logo, foto o mascota: link de Drive o archivo del sitio. '' si viene vacía, null si no sirve. */
function imagenLink_(v, transparente) {
  const s = texto_(v, 600);
  if (!s) return '';
  if (/^assets\/[\w./-]+$/.test(s) && s.indexOf('..') === -1) return s;
  if (!link_(s)) return null;
  const m = /^https:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([\w-]{10,})/.exec(s), id = idDrive_(s) || (m && m[1]);
  if (id) return 'https://lh3.googleusercontent.com/d/' + id + '=w800' + (transparente ? '-pp' : '');
  return /^https:\/\/lh3\.googleusercontent\.com\//.test(s) ? s : null;
}
/** Las mascotas de partida con lo que se cambió, más las agregadas. */
function mascotas_(db) {
  const filas = leer_(db, 'BIBLIOTECA_MASCOTAS'), por = new Map(filas.map((m) => [m.mascota_id, m]));
  const arma = (f) => ({ id: f.mascota_id, nombre: f.nombre, que: f.que || '', descripcion: f.descripcion || '', imagen: f.imagen || '', color: f.color || '#4a5568', empresas: json_(f.empresas, []), redes: json_(f.redes, []) });
  return P.MASCOTAS.filter((m) => !por.has(m.id) || esVerdadero_(por.get(m.id).activa)).map((m) => (por.has(m.id) ? arma(por.get(m.id)) : m))
    .concat(filas.filter((f) => esVerdadero_(f.activa) && !P.MASCOTAS.some((m) => m.id === f.mascota_id)).map(arma));
}
/** Qué es, por su link, cuando nadie lo dijo. */
function formatoDe_(link) {
  if (idCarpeta_(link)) return 'carpeta';
  if (/docs\.google\.com\/document/.test(link)) return 'documento';
  if (/docs\.google\.com\/spreadsheets/.test(link)) return 'planilla';
  if (/docs\.google\.com\/presentation/.test(link)) return 'presentacion';
  return idDrive_(link) ? 'archivo' : 'web';
}

function perfil_(db, contexto) {
  const Biblioteca = require('./biblioteca');
  const p = Biblioteca.perfil_(db, contexto);
  if (leer_(db, 'PLAT_EQUIPO').some((e) => esVerdadero_(e.activo) && p.correos.has(String(e.usuario_email || '').trim().toLowerCase()))) p.areas.add('PLATAFORMAS');
  return p;
}
function acceso_(p) {
  if (p.acceso_modo === 'todos' || p.acceso_modo === 'restringido') return { modo: p.acceso_modo, areas: json_(p.acceso_areas, []).map(String), personas: json_(p.acceso_personas, []).map((c) => String(c).toLowerCase()) };
  return p.seccion === 'publicaciones' ? { modo: 'restringido', areas: ['MARKETING'], personas: [] } : { modo: 'todos', areas: [], personas: [] };
}
function puedeVer_(p, perfil) {
  if (perfil.administra) return true;
  if (p.estado === 'NO_PUBLICAR' || p.estado === 'REVISAR') { if (!perfil.areas.has('MARKETING')) return false; }
  const a = acceso_(p);
  return a.modo === 'todos' || a.areas.some((x) => perfil.areas.has(x)) || a.personas.some((c) => perfil.correos.has(c));
}
/** La opción de ACCESOS que calza con lo guardado ('' = una mezcla hecha a mano). */
function accesoId_(p) {
  const a = acceso_(p);
  if (a.personas.length) return '';
  const llave = a.areas.slice().sort().join(',');
  return Object.keys(ACCESOS).find((k) => ACCESOS[k].modo === a.modo && ACCESOS[k].areas.slice().sort().join(',') === llave) || '';
}

function empresas_(db) {
  const filas = leer_(db, 'BIBLIOTECA_EMPRESAS').filter((e) => e.empresa_id);
  const por = new Map(filas.map((e) => [e.empresa_id, e])), mascotas = mascotas_(db);
  const arma = (base, f) => ({
    empresa_id: base.empresa_id, nombre: (f && f.nombre) || base.nombre, grupo: (f && f.grupo) || base.grupo || 'otras', logo: (f && f.logo) || base.logo || '',
    color: (f && f.color) || base.color || '#4a5568', marca_video: base.marca_video || '', solo_con_material: base.solo_con_material === true,
    descripcion: f ? f.descripcion || '' : base.descripcion || '',
    ramas: (f ? json_(f.ramas, []) : base.ramas).map((r) => ({ id: r[0], nombre: r[1] })),
    redes: f ? json_(f.redes, []) : base.redes || [],
    pres: f && f.presentacion ? P.limpiar(json_(f.presentacion, {}), P.base(base.empresa_id), mascotas) : P.base(base.empresa_id)
  });
  const lista = EMPRESAS_BASE.filter((b) => !por.has(b.empresa_id) || esVerdadero_(por.get(b.empresa_id).activa)).map((b) => arma(b, por.get(b.empresa_id)));
  filas.filter((f) => esVerdadero_(f.activa) && !EMPRESAS_BASE.some((b) => b.empresa_id === f.empresa_id)).forEach((f) => lista.push(arma({ empresa_id: f.empresa_id, nombre: f.nombre }, f)));
  return lista;
}

/** Lo que sale a la pantalla: sin campos vacíos, para que la portada pese poco. */
function publica_(p, administra) {
  const r = { id: p.pieza_id, e: p.empresa_id, s: p.seccion, t: p.titulo, l: p.link, f: p.formato };
  if (p.rama) r.r = p.rama;
  if (p.grupo) r.g = p.grupo;
  if (p.detalle) r.d = p.detalle;
  if (Number(p.cantidad)) r.n = Number(p.cantidad);
  if (p.miniatura) r.m = p.miniatura;
  if (p.fecha) r.fe = p.fecha;
  if (p.creado_el) r.fc = p.creado_el;
  if (p.modificado_el) r.fm = p.modificado_el;
  if (p.creado_en) r.c = String(p.creado_en).slice(0, 10);
  if (Number(p.orden)) r.o = Number(p.orden);
  if (p.estado && p.estado !== 'VIGENTE') r.x = p.estado;
  if (esVerdadero_(p.privado)) r.p = 1;
  if (accesoId_(p) !== 'todos') r.i = 1; // de uso interno: se avisa antes de mandarlo a un cliente
  if (administra) { if (p.actualizado_en) r.ed = String(p.actualizado_en).slice(0, 10); r.a = accesoId_(p); if (p.origen) r.or = p.origen; }
  return r;
}

/** El día de hoy en Chile (aaaa-mm-dd). */
function hoy_() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
function dia_(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(Date.parse(v)) ? v : ''; }

/** Los episodios que ya están en YouTube (del módulo Podcast): solo lo que cualquiera ve en el canal. */
function episodios_(db) {
  const hoy = hoy_();
  return leer_(db, 'PODCAST_CAPITULOS').filter((c) => esVerdadero_(c.activa) && Number(c.numero) > 0 && c.youtube_id && dia_(c.fecha_publicacion) && c.fecha_publicacion <= hoy)
    .map((c) => ({ n: Number(c.numero), titulo: c.titulo || '', invitado: c.invitado || '', cargo: c.cargo || '', empresa: c.empresa || '', yt: c.youtube_id, fecha: c.fecha_publicacion, duracion: c.duracion || '' })).sort((a, b) => a.n - b.n);
}
function getCentro(db, data, contexto) {
  if (!contexto || !contexto.email) return errorForbidden('Ingresa a SIGSO para ver la biblioteca.');
  const yo = perfil_(db, contexto);
  const piezas = leer_(db, 'BIBLIOTECA_PIEZAS').filter((p) => esVerdadero_(p.activa) && puedeVer_(p, yo)).map((p) => publica_(p, yo.administra))
    .sort((a, b) => (a.o || 0) - (b.o || 0) || a.t.localeCompare(b.t, 'es', { numeric: true }));
  const usos = A.usos_(db); piezas.forEach((p) => { if (usos[p.id]) p.u = usos[p.id]; });
  return { empresas: empresas_(db), piezas, info: A.info_(db, yo.administra ? null : piezas), guardados: A.guardados_(db, yo), secciones: SECCIONES, redes: REDES, estados_red: ESTADOS_RED, estados: ESTADOS, grupos: GRUPOS, formatos: FORMATOS,
    mascotas: mascotas_(db), episodios: episodios_(db), estados_catalogo: P.ESTADOS_CATALOGO, hoy: hoy_(),
    accesos: yo.administra ? Object.keys(ACCESOS).map((k) => [k, ACCESOS[k].nombre]) : [], puede_administrar: yo.administra };
}

const A = require('./bibliotecaAdmin');
function soloAdmin_(db, contexto) {
  if (!contexto || !contexto.email || !perfil_(db, contexto).administra) return errorForbidden('Solo quien administra la Biblioteca puede hacer este cambio.');
  return null;
}

/** Valida y arma los campos de una pieza. Devuelve { error } o { fila }. */
function filaDe_(d, empresas) {
  const emp = empresas.find((e) => e.empresa_id === texto_(d.empresa_id, 60));
  if (!emp) return { error: errorValidacion('empresa_id', 'Elige la empresa.') };
  const seccion = texto_(d.seccion, 30);
  if (!en_(SECCIONES, seccion)) return { error: errorValidacion('seccion', 'Elige la sección.') };
  const titulo = texto_(d.titulo, 160);
  if (!titulo) return { error: errorValidacion('titulo', 'Escribe el nombre del material.') };
  const link = link_(d.link);
  if (!link) return { error: errorValidacion('link', 'Pega un link que empiece con https://') };
  const rama = texto_(d.rama, 60);
  if (rama && !emp.ramas.some((r) => r.id === rama)) return { error: errorValidacion('rama', 'Esa versión no existe en ' + emp.nombre + '.') };
  const formato = FORMATOS.indexOf(d.formato) !== -1 ? d.formato : formatoDe_(link);
  const mini = texto_(d.miniatura, 80);
  return { fila: {
    empresa_id: emp.empresa_id, rama, seccion, grupo: texto_(d.grupo, 80), titulo, detalle: texto_(d.detalle, 400), link, formato,
    cantidad: Math.max(0, Math.min(99999, Math.floor(Number(d.cantidad) || 0))),
    // «no»: la imagen de Drive no ayuda (todas iguales): se usa la portada dibujada.
    miniatura: /^[\w-]{10,}$/.test(mini) ? mini : (mini === 'no' || formato === 'web' || formato === 'zip' ? '' : idDrive_(link)),
    fecha: dia_(d.fecha), creado_el: dia_(d.creado_el), modificado_el: dia_(d.modificado_el), orden: Number(d.orden) || 0,
    estado: en_(ESTADOS, d.estado) ? d.estado : 'VIGENTE', privado: esVerdadero_(d.privado)
  } };
}
function aplicarAcceso_(fila, acceso) {
  const a = ACCESOS[acceso];
  if (a) { fila.acceso_modo = a.modo; fila.acceso_areas = JSON.stringify(a.areas); fila.acceso_personas = '[]'; }
  return fila;
}

function guardarPieza(db, data, contexto) {
  const no = soloAdmin_(db, contexto); if (no) return no;
  data = data || {};
  const r = filaDe_(data, empresas_(db));
  if (r.error) return r.error;
  const ahora = new Date().toISOString();
  const fila = aplicarAcceso_(r.fila, data.acceso);
  fila.actualizado_por = contexto.email; fila.actualizado_en = ahora;
  const todas = leer_(db, 'BIBLIOTECA_PIEZAS').filter((p) => esVerdadero_(p.activa));
  const repetida = todas.find((p) => p.link === fila.link && p.pieza_id !== data.pieza_id);
  if (repetida) return errorValidacion('link', 'Ese link ya está en la Biblioteca como «' + repetida.titulo + '».');
  if (data.pieza_id) {
    const antes = todas.find((p) => p.pieza_id === data.pieza_id);
    if (!antes) return errorValidacion('pieza_id', 'Ese material ya no está en la Biblioteca.');
    // El formulario no muestra estos datos: si el link no cambió, se conservan.
    if (antes.link === fila.link) {
      if (data.miniatura === undefined) fila.miniatura = antes.miniatura;
      if (data.cantidad === undefined) fila.cantidad = antes.cantidad;
      if (data.privado === undefined) fila.privado = esVerdadero_(antes.privado);
      if (data.formato === undefined) fila.formato = antes.formato;
    }
    if (data.orden === undefined) fila.orden = antes.orden;
    ['fecha', 'creado_el', 'modificado_el'].forEach((k) => { if (data[k] === undefined) fila[k] = antes[k] || ''; });
    actualizarFilaPorId_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', antes.pieza_id, fila);
    return { pieza_id: antes.pieza_id };
  }
  const id = crypto.randomUUID();
  agregarFila_(db, 'BIBLIOTECA_PIEZAS', Object.assign({ pieza_id: id, clave: idDrive_(fila.link) || idCarpeta_(fila.link) || fila.link, activa: true, creado_por: contexto.email, creado_en: ahora }, fila));
  return { pieza_id: id };
}

/** Sale de la Biblioteca (la fila queda; el archivo en Drive no se toca). */
function retirarPieza(db, data, contexto) {
  const no = soloAdmin_(db, contexto); if (no) return no;
  const p = leer_(db, 'BIBLIOTECA_PIEZAS').find((x) => x.pieza_id === (data && data.pieza_id) && esVerdadero_(x.activa));
  if (!p) return errorValidacion('pieza_id', 'Ese material ya no está en la Biblioteca.');
  actualizarFilaPorId_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', p.pieza_id, { activa: false, actualizado_por: contexto.email, actualizado_en: new Date().toISOString() });
  return { retirada: true };
}

/**
 * Carga de una vez (la clasificación de los Drive). «clave» identifica cada archivo o carpeta: volver
 * a importar actualiza lo que nadie ha tocado, respeta lo editado a mano y no revive lo retirado.
 */
function importarPiezas(db, data, contexto) {
  const no = soloAdmin_(db, contexto); if (no) return no;
  const lista = data && Array.isArray(data.piezas) ? data.piezas : null;
  if (!lista || !lista.length) return errorValidacion('piezas', 'El archivo no trae materiales.');
  if (lista.length > 3000) return errorValidacion('piezas', 'Son demasiados materiales para una sola carga (máximo 3.000).');
  const empresas = empresas_(db), ahora = new Date().toISOString();
  const por = new Map(leer_(db, 'BIBLIOTECA_PIEZAS').map((p) => [p.clave, p]));
  const nuevas = [], errores = []; let actualizadas = 0, respetadas = 0, iguales = 0;
  const cambios = [];
  lista.forEach((d, i) => {
    const r = filaDe_(d || {}, empresas);
    if (r.error) { errores.push({ fila: i + 1, titulo: texto_(d && d.titulo, 80), motivo: r.error.message }); return; }
    const clave = texto_(d.clave, 200) || idDrive_(r.fila.link) || idCarpeta_(r.fila.link) || r.fila.link;
    const fila = aplicarAcceso_(Object.assign(r.fila, { origen: texto_(d.origen, 80) }), d.acceso);
    const antes = por.get(clave);
    if (!antes) {
      const f = Object.assign({ pieza_id: crypto.randomUUID(), clave, activa: true, creado_por: contexto.email, creado_en: ahora, actualizado_por: '', actualizado_en: ahora }, fila);
      por.set(clave, f); nuevas.push(f);
    } else if (antes.actualizado_por || !esVerdadero_(antes.activa) || nuevas.indexOf(antes) !== -1) respetadas++;
    else if (Object.keys(fila).every((k) => String(antes[k] === undefined ? '' : antes[k]) === String(fila[k]))) iguales++;
    else { cambios.push([antes.pieza_id, Object.assign(fila, { actualizado_en: ahora })]); actualizadas++; }
  });
  // Todo o nada: si algo falla, no queda una carga a medias (y es una sola escritura a disco).
  db.exec('BEGIN');
  try {
    agregarFilas_(db, 'BIBLIOTECA_PIEZAS', nuevas);
    cambios.forEach((c) => actualizarFilaPorId_(db, 'BIBLIOTECA_PIEZAS', 'pieza_id', c[0], c[1]));
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return { nuevas: nuevas.length, actualizadas, respetadas, iguales, errores: errores.slice(0, 50), con_error: errores.length };
}

function guardarEmpresa(db, data, contexto) {
  const no = soloAdmin_(db, contexto); if (no) return no;
  data = data || {};
  const actuales = empresas_(db);
  const nombre = texto_(data.nombre, 80);
  if (!nombre) return errorValidacion('nombre', 'Escribe el nombre de la empresa.');
  const id = data.empresa_id ? texto_(data.empresa_id, 60) : slug_(nombre);
  const antes = actuales.find((e) => e.empresa_id === id);
  if (data.empresa_id && !antes) return errorValidacion('empresa_id', 'Esa empresa ya no está.');
  if (!data.empresa_id && (antes || !id)) return errorValidacion('nombre', 'Ya hay una empresa con ese nombre.');
  // Ramas: una por línea. La que ya existía conserva su id aunque cambien mayúsculas o tildes.
  const previas = antes ? antes.ramas : [];
  const ramas = [];
  (Array.isArray(data.ramas) ? data.ramas : String(data.ramas || '').split(/\r?\n/)).map((r) => texto_(r, 60)).filter(Boolean).forEach((n) => {
    const p = previas.find((x) => slug_(x.nombre) === slug_(n));
    const rid = p ? p.id : slug_(n);
    if (rid && !ramas.some((x) => x[0] === rid)) ramas.push([rid, n]);
  });
  const piezas = leer_(db, 'BIBLIOTECA_PIEZAS').filter((p) => esVerdadero_(p.activa) && p.empresa_id === id && p.rama);
  const huerfana = previas.find((r) => !ramas.some((x) => x[0] === r.id) && piezas.some((p) => p.rama === r.id));
  if (huerfana) return errorValidacion('ramas', 'La versión «' + huerfana.nombre + '» todavía tiene material. Cámbialo de versión antes de quitarla.');
  const redes = [];
  for (const r of Array.isArray(data.redes) ? data.redes : []) {
    if (!r || !en_(REDES, r.red) || !en_(ESTADOS_RED, r.estado) || redes.some((x) => x.red === r.red)) continue;
    const url = r.estado === 'no_tiene' ? '' : link_(r.url);
    if (r.estado !== 'no_tiene' && !url) return errorValidacion('redes', 'Falta el link de ' + REDES.find((x) => x[0] === r.red)[1] + ' (debe empezar con https://).');
    redes.push({ red: r.red, estado: r.estado, url });
  }
  const logo = data.logo === undefined ? (antes ? antes.logo : '') : imagenLink_(data.logo);
  if (logo === null) return errorValidacion('logo', 'El logo debe ser el link de una imagen que esté en Drive.');
  const fila = { nombre, color: /^#[0-9a-f]{6}$/i.test(data.color || '') ? data.color.toLowerCase() : (antes ? antes.color : ''), logo, descripcion: texto_(data.descripcion, 300), grupo: en_(GRUPOS, data.grupo) ? data.grupo : (antes ? antes.grupo : 'otras'),
    presentacion: JSON.stringify(P.limpiar(data.presentacion, antes ? antes.pres : null, mascotas_(db))),
    ramas: JSON.stringify(ramas), redes: JSON.stringify(redes), activa: true, actualizado_por: contexto.email, actualizado_en: new Date().toISOString() };
  if (leer_(db, 'BIBLIOTECA_EMPRESAS').some((e) => e.empresa_id === id)) actualizarFilaPorId_(db, 'BIBLIOTECA_EMPRESAS', 'empresa_id', id, fila);
  else agregarFila_(db, 'BIBLIOTECA_EMPRESAS', Object.assign({ empresa_id: id }, fila));
  return { empresa_id: id };
}

// Se completa el objeto (no se reemplaza): bibliotecaAdmin.js y este archivo se usan entre sí.
Object.assign(module.exports, { leer_, esVerdadero_, json_, slug_, idDrive_, imagenLink_, mascotas_, aplicarAcceso_, soloAdmin_, ESTADOS, perfil_, puedeVer_, empresas_, texto_, link_, dia_, hoy_, getCentro, guardarPieza, retirarPieza, importarPiezas, guardarEmpresa, EMPRESAS_BASE, SECCIONES, ACCESOS });
