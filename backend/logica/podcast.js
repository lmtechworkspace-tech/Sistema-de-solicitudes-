'use strict';

/**
 * podcast.js — módulo PODCAST «Vida de Contratistas» (2026-12-05).
 *
 * Pedido del dueño (05-12): el podcast es algo aparte, no una sub-sección de
 * Calidad › Reuniones › Minutas; que sea un módulo propio con los capítulos
 * del canal (https://www.youtube.com/@VidadeContratistas) a la vista.
 *
 * Un capítulo (PODCAST_CAPITULOS) tiene sus datos públicos (número, título,
 * invitado, video de YouTube, publicación, duración, vistas) y, opcional, su
 * MINUTA (minutas.js): los 25 pasos del procedimiento como tareas y la
 * derivación a comercial (minutasDerivacion.js). Las minutas de capítulos
 * viven en este módulo y no se listan en Calidad › Minutas.
 *  - Capítulo nuevo: crea la minuta desde la plantilla «Capítulo de podcast».
 *  - Capítulo ya publicado (los 6 primeros): sin pasos; «Activar
 *    seguimiento» le crea una minuta vacía para la derivación y el resultado.
 *
 * Acceso: ADM, GERENCIA o el módulo `podcast` de la cuenta. Quien tiene el
 * módulo gestiona las minutas de capítulos y puede asignar sus pasos como
 * tareas (contexto._podcast, que solo pone este archivo en el servidor).
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const MODULO = 'podcast';
const CANAL = 'https://www.youtube.com/@VidadeContratistas';
const TZ = 'America/Santiago';

// Los capítulos publicados al 05-12-2026 (vistas a esa fecha). Se cargan una
// sola vez, solos, la primera vez que alguien abre el módulo.
const SEMILLA = [
  { numero: 1, youtube_id: 'Hi2aN2iNiCA', fecha_publicacion: '2026-11-10', duracion: '40:04', vistas: 201,
    titulo: 'Lo que nadie te enseña de la bodega de obra', invitado: 'Nelson Melo', cargo: 'Jefe de bodega', empresa: '',
    descripcion: '25 años en la construcción: de ayudante a jefe de bodega. Cómo se controla lo que entra y sale de la obra, el moldaje y los andamios, y los equipos arrendados que se pierden.' },
  { numero: 2, youtube_id: 'zHe9Cs8XYnA', fecha_publicacion: '2026-11-12', duracion: '59:16', vistas: 177,
    titulo: 'Más de 50 años en construcción', invitado: 'Ramón Burgos', cargo: 'Contratista', empresa: 'D&A Burgos',
    descripcion: 'Llegó de Lautaro y entró a la construcción en 1973: ayudante, soldador y carpintero, hasta dirigir su propia empresa.' },
  { numero: 3, youtube_id: 'crxw1MsYg24', fecha_publicacion: '2026-11-13', duracion: '41:26', vistas: 335,
    titulo: '¿Qué pasa en una obra si un trazo queda corrido?', invitado: 'Pablo Gutiérrez', cargo: 'Trazador', empresa: 'FG',
    descripcion: '20 años en obra. Por qué nada se hace sin un trazo, cómo avanza la obra gruesa y cómo se trazaba con plomo y lienza.' },
  { numero: 4, youtube_id: 'oJ93DF5MK5c', fecha_publicacion: '2026-11-20', duracion: '51:43', vistas: 143,
    titulo: 'Prevención con humor: «nos ven como que trancamos la pelota»', invitado: 'Miguel Soto', cargo: 'Ingeniero en prevención de riesgos («El Badulake»)', empresa: '',
    descripcion: 'Las leyes que rigen la obra (Ley 16.744, DS 594 y el nuevo DS 44), qué pasa cuando llega un fiscalizador y la prevención contada con humor.' },
  { numero: 5, youtube_id: 'DhZU3jqTc1Y', fecha_publicacion: '2026-11-30', duracion: '54:53', vistas: 97,
    titulo: '«El conocimiento lo tiene cualquiera»: estudiar construcción en tiempos de IA', invitado: 'Pablo Sanhueza', cargo: 'Director de carrera de Construcción', empresa: 'INACAP Santiago Centro',
    descripcion: 'Quiénes estudian construcción hoy y cómo un trabajador puede pasar de la obra a técnico en un año.' },
  { numero: 6, youtube_id: 'AOcTpU4wEko', fecha_publicacion: '2026-12-04', duracion: '27:46', vistas: 32,
    titulo: '«Inspeccionar no es un gasto, es una inversión»', invitado: 'Osvaldo Muñoz', cargo: 'Inspector técnico de obra (ITO)', empresa: '',
    descripcion: 'Constructor civil: partió como ayudante de trazador y jornal. Qué revisa una inspección de vivienda y por qué conviene inspeccionar.' }
];
const VISTAS_AL = '2026-12-05';

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function t_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 300); }
function fecha_(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function hoy_() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
function ahora_() { return new Date().toISOString(); }
function errorValidacion_(campo, message) { return { _validationError: true, campo, message }; }
function sinAcceso_() { return { _forbidden: true, message: 'El podcast lo ven ADM, gerencia y quienes tienen el módulo Podcast.' }; }

function puede_(contexto) {
  if (!contexto) return false;
  if (contexto._podcast === true) return true;
  if (contexto.rol === 'ADM' || contexto.rol === 'GERENCIA') return true;
  return Array.isArray(contexto.modulos) && contexto.modulos.indexOf(MODULO) !== -1;
}
// El contexto con el que este módulo llama a minutas: autoriza a gestionar la
// minuta del capítulo y a asignar sus pasos como tareas.
function ctxPodcast_(contexto) { return Object.assign({}, contexto, { _podcast: true }); }

// Del enlace o el id de YouTube, el id de 11 caracteres.
function youtubeId_(v) {
  const s = String(v || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})/);
  return m ? m[1] : '';
}
function duracion_(v) { const s = String(v || '').trim(); return /^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(s) ? s : ''; }

function capitulos_(db) {
  return leer_(db, 'PODCAST_CAPITULOS').filter(activa_).sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0));
}
// ¿Esta minuta es la de un capítulo? (la usan minutas.js y la derivación).
function esMinutaDeCapitulo_(db, minutaId) {
  return !!minutaId && leer_(db, 'PODCAST_CAPITULOS').some((c) => activa_(c) && c.minuta_id === minutaId);
}
function idsMinutasDeCapitulos_(db) {
  const s = new Set();
  leer_(db, 'PODCAST_CAPITULOS').forEach((c) => { if (activa_(c) && c.minuta_id) s.add(c.minuta_id); });
  return s;
}

function sembrar_(db, contexto) {
  const hay = leer_(db, 'PODCAST_CAPITULOS');
  const ya = new Set(hay.map((c) => c.youtube_id).filter(Boolean));
  SEMILLA.forEach((s) => {
    if (ya.has(s.youtube_id)) return;
    agregarFila_(db, 'PODCAST_CAPITULOS', Object.assign({
      capitulo_id: crypto.randomUUID(), fecha_grabacion: '', minuta_id: '', vistas_al: VISTAS_AL,
      creado_por: norm_(contexto && contexto.email) || 'sigso', fecha_creacion: ahora_(), actualizado_por: '', actualizado_en: '', activa: true
    }, s));
  });
}

function estado_(c, hoy) {
  if (c.youtube_id && fecha_(c.fecha_publicacion) && fecha_(c.fecha_publicacion) <= hoy) return 'PUBLICADO';
  if (fecha_(c.fecha_grabacion) && fecha_(c.fecha_grabacion) <= hoy) return 'GRABADO';
  return 'PREPARACION';
}

function vista_(db, c, hoy, contexto) {
  const M = require('./minutas');
  const D = require('./minutasDerivacion');
  let pasos = null, proximo = null;
  // Si la minuta se eliminó, el capítulo vuelve a quedar sin seguimiento.
  const m = c.minuta_id ? leer_(db, 'MINUTAS').find((x) => x.minuta_id === c.minuta_id && activa_(x)) : null;
  c = Object.assign({}, c, { minuta_id: m ? c.minuta_id : '' });
  {
    if (m) {
      const v = M.vistaMinuta_(db, m, contexto, { gestiona: true }, { hoy });
      pasos = v.avance;
      proximo = v.compromisos.filter((x) => x.estado === 'PENDIENTE' || x.estado === 'EN_CURSO')
        .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'))[0] || null;
      if (proximo) proximo = { texto: proximo.texto, fecha: proximo.fecha, vencido: proximo.vencido, responsable: (proximo.responsables[0] || {}).nombre || '' };
    }
  }
  const dv = c.minuta_id ? D.vista_(db, c.minuta_id, true) : null;
  return {
    capitulo_id: c.capitulo_id, numero: Number(c.numero) || 0, titulo: c.titulo || '', invitado: c.invitado || '', cargo: c.cargo || '', empresa: c.empresa || '',
    youtube_id: c.youtube_id || '', url: c.youtube_id ? 'https://www.youtube.com/watch?v=' + c.youtube_id : '',
    fecha_publicacion: fecha_(c.fecha_publicacion), fecha_grabacion: fecha_(c.fecha_grabacion), duracion: c.duracion || '',
    vistas: c.vistas === '' || c.vistas == null ? null : Number(c.vistas), vistas_al: fecha_(c.vistas_al), descripcion: c.descripcion || '',
    minuta_id: c.minuta_id || '', estado: estado_(c, hoy), pasos, proximo,
    derivacion: dv ? { version: dv.version, enviada: dv.envios.length > 0, resultado: dv.datos.resultado.estado || '', estados: dv.estados } : null
  };
}

// --- acciones ---------------------------------------------------------------------------------
function datos(db, data, contexto) {
  if (!puede_(contexto)) return sinAcceso_();
  sembrar_(db, contexto);
  const hoy = hoy_();
  const lista = capitulos_(db).map((c) => vista_(db, c, hoy, contexto));
  const publicados = lista.filter((c) => c.estado === 'PUBLICADO');
  const vistas = publicados.reduce((s, c) => s + (c.vistas || 0), 0);
  // Para «Nuevo capítulo»: la plantilla (roles con la persona sugerida) y las personas.
  const pl = require('./minutas').plantillas(db, {}, ctxPodcast_(contexto));
  const plantilla = (pl.plantillas || []).find((p) => p.id === 'podcast') || null;
  return {
    canal: CANAL, hoy, capitulos: lista,
    resumen: {
      publicados: publicados.length, vistas, promedio: publicados.length ? Math.round(vistas / publicados.length) : 0,
      en_curso: lista.filter((c) => c.estado !== 'PUBLICADO').length,
      derivaciones: lista.filter((c) => c.derivacion && c.derivacion.enviada).length,
      vistas_al: publicados.reduce((mx, c) => (c.vistas_al > mx ? c.vistas_al : mx), '')
    },
    siguiente_numero: lista.reduce((mx, c) => Math.max(mx, c.numero), 0) + 1,
    plantilla, personas: pl.personas || []
  };
}

async function nuevo(db, data, contexto) {
  if (!puede_(contexto)) return sinAcceso_();
  const d = data || {};
  const invitado = t_(d.invitado, 160);
  if (!invitado) return errorValidacion_('invitado', 'Escribe el nombre del invitado.');
  const fecha = fecha_(d.fecha_grabacion);
  if (!fecha) return errorValidacion_('fecha_grabacion', 'Elige la fecha de grabación.');
  const lista = capitulos_(db);
  const numero = Number(d.numero) > 0 ? Math.floor(Number(d.numero)) : lista.reduce((mx, c) => Math.max(mx, Number(c.numero) || 0), 0) + 1;
  if (lista.some((c) => Number(c.numero) === numero)) return errorValidacion_('numero', 'Ya hay un capítulo ' + numero + '.');
  const r = await require('./minutas').crearDesdePlantilla(db, {
    plantilla: 'podcast', fecha, invitado, cargo: t_(d.cargo, 160), empresa: t_(d.empresa, 160), roles: d.roles || {}
  }, ctxPodcast_(contexto));
  if (!r || !r.minuta_id) return r;
  // La minuta lleva el número del capítulo en su título.
  require('../db/sqliteRepo').actualizarFilaPorId_(db, 'MINUTAS', 'minuta_id', r.minuta_id, { titulo: 'Podcast CAP ' + String(numero).padStart(2, '0') + ' · ' + invitado });
  const c = {
    capitulo_id: crypto.randomUUID(), numero, titulo: t_(d.titulo, 200), invitado, cargo: t_(d.cargo, 160), empresa: t_(d.empresa, 160),
    youtube_id: '', fecha_publicacion: '', fecha_grabacion: fecha, duracion: '', vistas: '', vistas_al: '', descripcion: '',
    minuta_id: r.minuta_id, creado_por: norm_(contexto.email), fecha_creacion: ahora_(), actualizado_por: norm_(contexto.email), actualizado_en: ahora_(), activa: true
  };
  agregarFila_(db, 'PODCAST_CAPITULOS', c);
  return { capitulo_id: c.capitulo_id, minuta_id: r.minuta_id, numero, compromisos: r.compromisos, tareas_creadas: r.tareas_creadas, avisos: r.avisos || [] };
}

function guardar(db, data, contexto) {
  if (!puede_(contexto)) return sinAcceso_();
  const d = data || {};
  const c = capitulos_(db).find((x) => x.capitulo_id === d.capitulo_id);
  if (!c) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  const cambios = {};
  if (d.numero !== undefined) {
    const n = Math.floor(Number(d.numero));
    if (!(n > 0)) return errorValidacion_('numero', 'El número no es válido.');
    if (capitulos_(db).some((x) => x.capitulo_id !== c.capitulo_id && Number(x.numero) === n)) return errorValidacion_('numero', 'Ya hay un capítulo ' + n + '.');
    cambios.numero = n;
  }
  ['titulo', 'invitado', 'cargo', 'empresa'].forEach((k) => { if (d[k] !== undefined) cambios[k] = t_(d[k], 200); });
  if (d.descripcion !== undefined) cambios.descripcion = t_(d.descripcion, 1500);
  if (cambios.invitado === '') return errorValidacion_('invitado', 'El invitado no puede quedar vacío.');
  if (d.youtube !== undefined) {
    const id = youtubeId_(d.youtube);
    if (String(d.youtube || '').trim() && !id) return errorValidacion_('youtube', 'No reconozco ese enlace de YouTube.');
    cambios.youtube_id = id;
  }
  if (d.fecha_publicacion !== undefined) cambios.fecha_publicacion = fecha_(d.fecha_publicacion);
  if (d.fecha_grabacion !== undefined) cambios.fecha_grabacion = fecha_(d.fecha_grabacion);
  if (d.duracion !== undefined) cambios.duracion = duracion_(d.duracion);
  if (d.vistas !== undefined) {
    const v = String(d.vistas).trim() === '' ? '' : Math.max(0, Math.floor(Number(d.vistas)) || 0);
    if (String(v) !== String(c.vistas)) { cambios.vistas = v; cambios.vistas_al = v === '' ? '' : hoy_(); }
  }
  cambios.actualizado_por = norm_(contexto.email);
  cambios.actualizado_en = ahora_();
  actualizarFilaPorId_(db, 'PODCAST_CAPITULOS', 'capitulo_id', c.capitulo_id, cambios);
  return { capitulo_id: c.capitulo_id };
}

// Un capítulo ya publicado sin minuta: se le crea una (sin pasos) para la
// derivación a comercial, el resultado y lo que se quiera anotar.
function activarSeguimiento(db, data, contexto) {
  if (!puede_(contexto)) return sinAcceso_();
  const c = capitulos_(db).find((x) => x.capitulo_id === (data || {}).capitulo_id);
  if (!c) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  if (c.minuta_id && leer_(db, 'MINUTAS').some((x) => x.minuta_id === c.minuta_id && activa_(x))) return { capitulo_id: c.capitulo_id, minuta_id: c.minuta_id };
  const M = require('./minutas');
  const ctx = ctxPodcast_(contexto);
  const fecha = fecha_(c.fecha_grabacion) || fecha_(c.fecha_publicacion) || hoy_();
  const r = M.crear(db, {
    titulo: 'Podcast CAP ' + String(c.numero).padStart(2, '0') + ' · ' + c.invitado,
    subtitulo: 'Vida de Contratistas' + (c.cargo || c.empresa ? ' · ' + [c.cargo, c.empresa].filter(Boolean).join(', ') : ''),
    fecha, objetivo: 'Seguimiento del invitado después de publicado el capítulo: derivación a comercial y su resultado.',
    resumen: 'Capítulo publicado antes del procedimiento estándar: no tiene los pasos de preparación. Aquí van la derivación a comercial y los compromisos de seguimiento que se agreguen.',
    sesiones: [{ sesion_id: 'pl-2', fecha, titulo: 'Seguimiento' }]
  }, ctx);
  if (!r.minuta_id) return r;
  actualizarFilaPorId_(db, 'PODCAST_CAPITULOS', 'capitulo_id', c.capitulo_id, { minuta_id: r.minuta_id, actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === r.minuta_id);
  require('./minutasDerivacion').crearPara_(db, m, { invitado: { nombre: c.invitado, cargo: c.cargo, empresa: c.empresa } }, ctx);
  return { capitulo_id: c.capitulo_id, minuta_id: r.minuta_id };
}

// Vistas al día desde la página pública de cada video (sin claves de API).
// Si YouTube no responde o cambia su página, se dejan las anotadas.
async function actualizarVistas(db, data, contexto) {
  if (!puede_(contexto)) return sinAcceso_();
  const lista = capitulos_(db).filter((c) => c.youtube_id);
  let ok = 0;
  const hoy = hoy_();
  for (const c of lista) {
    try {
      const ctl = new AbortController();
      const reloj = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch('https://www.youtube.com/watch?v=' + c.youtube_id, { signal: ctl.signal, headers: { 'accept-language': 'es-CL,es;q=0.9' } });
      clearTimeout(reloj);
      const html = await r.text();
      const m = html.match(/"viewCount":"(\d+)"/);
      if (!m) continue;
      actualizarFilaPorId_(db, 'PODCAST_CAPITULOS', 'capitulo_id', c.capitulo_id, { vistas: Number(m[1]), vistas_al: hoy });
      ok++;
    } catch (e) { /* se deja la anotada */ }
  }
  return { actualizados: ok, total: lista.length };
}

module.exports = { datos, nuevo, guardar, activarSeguimiento, actualizarVistas, puede_, esMinutaDeCapitulo_, idsMinutasDeCapitulos_, youtubeId_, SEMILLA, MODULO };
