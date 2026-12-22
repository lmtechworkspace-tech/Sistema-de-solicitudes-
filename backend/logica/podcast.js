'use strict';

/**
 * podcast.js — módulo PODCAST «Vida de Contratistas» (2026-12-05).
 *
 * Decisiones del dueño (05-12):
 *  - el podcast es algo APARTE: módulo propio con los capítulos del canal
 *    (https://www.youtube.com/@VidadeContratistas) y NADA en Mi trabajo ni en
 *    Calidad; sus pasos se marcan aquí.
 *  - procedimiento estandarizado de punta a punta (podcastProcedimiento.js),
 *    con cargos editables (Equipo) y la lista «Todo listo para grabar».
 *
 * Un capítulo (PODCAST_CAPITULOS) tiene sus datos públicos (número, título,
 * invitado, YouTube, publicación, duración, vistas), el procedimiento que
 * sigue (`procedimiento`, vacío en los 6 grabados antes), el estado de sus
 * pasos (PODCAST_PASOS) y de su lista (`lista`), y su MINUTA (minutas.js) solo
 * como contenedor de la derivación a comercial y las notas: no crea tareas y
 * no se lista en Calidad › Minutas.
 *
 * Acceso: ADM, GERENCIA, el módulo `podcast` de la cuenta o estar en el Equipo.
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
function sinAcceso_() { return { _forbidden: true, message: 'El podcast lo ven ADM, gerencia, el equipo del podcast y quienes tienen el módulo Podcast.' }; }
function json_(v, def) { if (v && typeof v === 'object') return v; try { const x = JSON.parse(v); return x == null ? def : x; } catch (e) { return def; } }

// Con `db`, también puede quien está en el Equipo del podcast (con su cuenta).
function puede_(contexto, db) {
  if (!contexto) return false;
  if (contexto._podcast === true) return true;
  if (contexto.rol === 'ADM' || contexto.rol === 'GERENCIA') return true;
  if (Array.isArray(contexto.modulos) && contexto.modulos.indexOf(MODULO) !== -1) return true;
  const yo = norm_(contexto.email);
  return !!(db && yo && leer_(db, 'PODCAST_EQUIPO').some((m) => activa_(m) && norm_(m.email) === yo));
}
// El contexto con el que este módulo llama a minutas: autoriza a gestionar la
// minuta del capítulo (derivación y notas).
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

const PR = require('./podcastProcedimiento');

function sembrar_(db, contexto) {
  const hay = leer_(db, 'PODCAST_CAPITULOS');
  const ya = new Set(hay.map((c) => c.youtube_id).filter(Boolean));
  SEMILLA.forEach((s) => {
    if (ya.has(s.youtube_id)) return;
    agregarFila_(db, 'PODCAST_CAPITULOS', Object.assign({
      capitulo_id: crypto.randomUUID(), fecha_grabacion: '', minuta_id: '', vistas_al: VISTAS_AL, procedimiento: '', lista: '',
      creado_por: norm_(contexto && contexto.email) || 'sigso', fecha_creacion: ahora_(), actualizado_por: '', actualizado_en: '', activa: true
    }, s));
  });
}

// --- equipo ----------------------------------------------------------------------------------
function usuarios_(db) {
  const m = {};
  leer_(db, 'USUARIOS').forEach((u) => { if (u.email && (u.activo === undefined || u.activo === '' || verdadero_(u.activo))) m[norm_(u.email)] = u.nombre || u.email; });
  return m;
}
function plano_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
// La cuenta de una persona por su nombre: todas sus palabras en el nombre de UNA sola cuenta.
function cuentaPorNombre_(nombre, usuarios) {
  const partes = plano_(nombre).split(' ').filter(Boolean);
  if (!partes.length) return '';
  const hay = Object.keys(usuarios).filter((e) => { const n = plano_(usuarios[e]); return partes.every((p) => n.split(' ').indexOf(p) !== -1); });
  return hay.length === 1 ? hay[0] : '';
}
function sembrarEquipo_(db, contexto) {
  if (leer_(db, 'PODCAST_EQUIPO').length) return;
  const usuarios = usuarios_(db);
  PR.EQUIPO_INICIAL.forEach((p, i) => {
    agregarFila_(db, 'PODCAST_EQUIPO', {
      miembro_id: crypto.randomUUID(), nombre: p.nombre, email: cuentaPorNombre_(p.nombre, usuarios), cargo: p.cargo, funciones: JSON.stringify(p.funciones),
      descripcion: '', orden: i + 1, creado_por: norm_(contexto && contexto.email) || 'sigso', fecha_creacion: ahora_(), actualizado_por: '', actualizado_en: '', activa: true
    });
  });
}
// Comercial (06-12): a un equipo ya creado se le suma, UNA vez, quien cumple la
// función nueva (Valentina). Si después la quitan, no vuelve a aparecer.
function sembrarComercial_(db, contexto) {
  if (config_(db, 'comercial_v1')) return;
  const filas = leer_(db, 'PODCAST_EQUIPO');
  const hay = filas.some((m) => activa_(m) && json_(m.funciones, []).indexOf('comercial') !== -1);
  if (!hay) {
    const p = PR.EQUIPO_INICIAL.find((x) => x.funciones.indexOf('comercial') !== -1);
    agregarFila_(db, 'PODCAST_EQUIPO', {
      miembro_id: crypto.randomUUID(), nombre: p.nombre, email: cuentaPorNombre_(p.nombre, usuarios_(db)), cargo: p.cargo, funciones: JSON.stringify(p.funciones),
      descripcion: '', orden: filas.length + 1, creado_por: norm_(contexto && contexto.email) || 'sigso', fecha_creacion: ahora_(), actualizado_por: '', actualizado_en: '', activa: true
    });
  }
  guardarConfig_(db, 'comercial_v1', { en: ahora_() }, contexto || {});
}
function equipo_(db) {
  const usuarios = usuarios_(db);
  return leer_(db, 'PODCAST_EQUIPO').filter(activa_).sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0)).map((m) => ({
    miembro_id: m.miembro_id, nombre: m.nombre || usuarios[norm_(m.email)] || '', email: norm_(m.email), cargo: m.cargo || '',
    funciones: json_(m.funciones, []).filter((f) => PR.FUNCIONES.some((x) => x.clave === f)), descripcion: m.descripcion || '',
    con_cuenta: !!(m.email && usuarios[norm_(m.email)])
  }));
}

// --- lista «Todo listo para grabar» ----------------------------------------------------------
function config_(db, clave) { const f = leer_(db, 'PODCAST_CONFIG').find((x) => x.clave === clave); return f ? json_(f.valor, null) : null; }
function guardarConfig_(db, clave, valor, contexto) {
  const f = leer_(db, 'PODCAST_CONFIG').find((x) => x.clave === clave);
  const fila = { valor: JSON.stringify(valor), actualizado_por: norm_(contexto.email), actualizado_en: ahora_() };
  if (f) actualizarFilaPorId_(db, 'PODCAST_CONFIG', 'clave', clave, fila);
  else agregarFila_(db, 'PODCAST_CONFIG', Object.assign({ clave }, fila));
}
function listaSet_(db) { const l = config_(db, 'lista_set'); return Array.isArray(l) && l.length ? l : PR.LISTA_SET; }
function estadoLista_(c, items) {
  const marcas = json_(c.lista, {});
  const hechos = items.filter((it) => marcas[it.id]).length;
  return { total: items.length, hechos, completa: items.length > 0 && hechos === items.length, marcas };
}

// --- capítulo --------------------------------------------------------------------------------
function estado_(c, hoy) {
  if (c.youtube_id && fecha_(c.fecha_publicacion) && fecha_(c.fecha_publicacion) <= hoy) return 'PUBLICADO';
  if (fecha_(c.fecha_grabacion) && fecha_(c.fecha_grabacion) <= hoy) return 'GRABADO';
  return 'PREPARACION';
}
// El día en Chile de un instante guardado en UTC (un paso marcado de noche no queda «mañana»).
function diaLocal_(iso) { const d = new Date(iso); return isNaN(d) ? fecha_(iso) : new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); }
function textoPaso_(t, c) {
  return t.replace(/\{invitado\}/g, c.invitado || 'el invitado').replace(/\{empresa_de\}/g, c.empresa ? ' (' + c.empresa + ')' : '');
}
// Los pasos del procedimiento de un capítulo, con quién y cuándo, al día.
function pasos_(db, c, equipo, hoy, auto) {
  if (!c.procedimiento) return null;
  const filas = {};
  leer_(db, 'PODCAST_PASOS').filter((p) => p.capitulo_id === c.capitulo_id).forEach((p) => { filas[p.clave] = p; });
  const G = fecha_(c.fecha_grabacion);
  return PR.PASOS.map((d) => {
    const f = filas[d.clave] || {};
    const asignado = json_(f.asignado, []);
    const resp = asignado.length ? equipo.filter((m) => asignado.indexOf(m.miembro_id) !== -1) : equipo.filter((m) => m.funciones.indexOf(d.funcion) !== -1);
    const solo = !!(d.auto && auto[d.auto]);
    const hecho = !!fecha_(f.hecho_en) || solo;
    const omitido = verdadero_(f.omitido);
    const fecha = G ? PR.sumarDias_(G, d.dia) : '';
    return {
      clave: d.clave, etapa: d.etapa, dia: d.dia, funcion: d.funcion, texto: textoPaso_(d.texto, c), detalle: d.detalle, auto: d.auto,
      fecha, responsables: resp.map((m) => ({ miembro_id: m.miembro_id, nombre: m.nombre, email: m.email, cargo: m.cargo })), asignado: asignado.length > 0,
      hecho, hecho_solo: solo && !fecha_(f.hecho_en), hecho_en: f.hecho_en ? diaLocal_(f.hecho_en) : '', hecho_por: f.hecho_por || '', nota: f.nota || '', omitido,
      vencido: !hecho && !omitido && !!fecha && fecha < hoy
    };
  });
}
function avance_(pasos) {
  if (!pasos) return null;
  const vivos = pasos.filter((p) => !p.omitido);
  const hechos = vivos.filter((p) => p.hecho).length;
  const pend = vivos.filter((p) => !p.hecho).sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || a.dia - b.dia);
  const prox = pend[0] || null;
  const etapa = prox ? prox.etapa : 'relacion';
  return {
    total: vivos.length, hechos, pct: vivos.length ? Math.round(hechos * 100 / vivos.length) : 0, vencidos: vivos.filter((p) => p.vencido).length, etapa,
    proximo: prox ? { clave: prox.clave, texto: prox.texto, fecha: prox.fecha, vencido: prox.vencido, responsable: prox.responsables.map((r) => r.nombre).join(' y ') } : null
  };
}

function vista_(db, c, hoy, equipo, items) {
  const D = require('./minutasDerivacion');
  // Si la minuta se eliminó, el capítulo vuelve a quedar sin seguimiento.
  const m = c.minuta_id ? leer_(db, 'MINUTAS').find((x) => x.minuta_id === c.minuta_id && activa_(x)) : null;
  c = Object.assign({}, c, { minuta_id: m ? c.minuta_id : '' });
  const dv = c.minuta_id ? D.vista_(db, c.minuta_id, true) : null;
  const estado = estado_(c, hoy);
  const lista = estadoLista_(c, items);
  // La ficha del invitado: su invitación / formulario (podcastInvitados.js).
  const invitacion = require('./podcastInvitados').deCapitulo_(db, c.capitulo_id);
  const com = require('./podcastComercial').autoDe_(db, c.capitulo_id);
  const testimonio = require('./podcastTestimonios').deCapitulo_(db, c.capitulo_id);
  const pasos = pasos_(db, c, equipo, hoy, { lista: lista.completa, derivacion: !!(dv && dv.envios.length), publicado: estado === 'PUBLICADO', formulario: !!(invitacion && invitacion.enviado_en && invitacion.modo === 'completo'), gestion: com.gestion, cierre: com.cierre, testimonio: !!(testimonio && testimonio.enviado_en) });
  return {
    capitulo_id: c.capitulo_id, numero: Number(c.numero) || 0, titulo: c.titulo || '', invitado: c.invitado || '', cargo: c.cargo || '', empresa: c.empresa || '',
    youtube_id: c.youtube_id || '', url: c.youtube_id ? 'https://www.youtube.com/watch?v=' + c.youtube_id : '',
    fecha_publicacion: fecha_(c.fecha_publicacion), fecha_grabacion: fecha_(c.fecha_grabacion), duracion: c.duracion || '',
    vistas: c.vistas === '' || c.vistas == null ? null : Number(c.vistas), vistas_al: fecha_(c.vistas_al), descripcion: c.descripcion || '',
    minuta_id: c.minuta_id || '', estado, procedimiento: c.procedimiento || '', pasos, avance: avance_(pasos), lista, invitacion, testimonio,
    pregunta_anterior: require('./podcastInvitados').preguntaAnterior_(db, c),
    derivacion: dv ? { version: dv.version, enviada: dv.envios.length > 0, resultado: dv.datos.resultado.estado || '', estados: dv.estados } : null
  };
}

// --- acciones ---------------------------------------------------------------------------------
function datos(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  sembrar_(db, contexto);
  sembrarEquipo_(db, contexto);
  sembrarComercial_(db, contexto);
  const hoy = hoy_();
  const equipo = equipo_(db);
  const items = listaSet_(db);
  const lista = capitulos_(db).map((c) => vista_(db, c, hoy, equipo, items));
  const publicados = lista.filter((c) => c.estado === 'PUBLICADO');
  const vistas = publicados.reduce((s, c) => s + (c.vistas || 0), 0);
  const yo = norm_(contexto.email);
  // «Lo mío»: los pasos pendientes de quien entra, de todos los capítulos en curso.
  const mio = [];
  lista.forEach((c) => (c.pasos || []).forEach((p) => {
    if (p.hecho || p.omitido || !p.responsables.some((r) => r.email && r.email === yo)) return;
    mio.push({ capitulo_id: c.capitulo_id, numero: c.numero, invitado: c.invitado, clave: p.clave, etapa: p.etapa, texto: p.texto, detalle: p.detalle, fecha: p.fecha, vencido: p.vencido, auto: p.auto });
  }));
  mio.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'));
  const usuarios = usuarios_(db);
  // Comercial (06-12): fichas de prospecto y el provecho de cada invitado.
  const comercial = require('./podcastComercial').vista_(db, lista, equipo, hoy);
  // «Lo mío» de comercial: las próximas acciones de sus fichas abiertas.
  const mio_prospectos = comercial.fichas.filter((x) => !x.cerrado && x.responsable === yo && (x.proxima_accion || x.proxima_fecha))
    .map((x) => ({ capitulo_id: x.capitulo_id, numero: x.numero, invitado: x.invitado, texto: x.proxima_accion || 'Seguir con ' + x.invitado, fecha: x.proxima_fecha, vencido: x.proxima_vencida }))
    .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'));
  return {
    canal: CANAL, hoy, yo, capitulos: lista, mio, mio_prospectos, comercial,
    resumen: {
      publicados: publicados.length, vistas, promedio: publicados.length ? Math.round(vistas / publicados.length) : 0,
      en_curso: lista.filter((c) => c.estado !== 'PUBLICADO').length,
      derivaciones: lista.filter((c) => c.derivacion && c.derivacion.enviada).length,
      por_revisar: require('./podcastInvitados').porRevisar_(db),
      testimonios_por_revisar: require('./podcastTestimonios').porRevisar_(db),
      atrasados: lista.reduce((s, c) => s + ((c.avance && c.avance.vencidos) || 0), 0),
      vistas_al: publicados.reduce((mx, c) => (c.vistas_al > mx ? c.vistas_al : mx), '')
    },
    siguiente_numero: lista.reduce((mx, c) => Math.max(mx, c.numero), 0) + 1,
    equipo, funciones: PR.FUNCIONES, etapas: PR.ETAPAS,
    procedimiento: PR.PASOS.map((p) => Object.assign({}, p, { cuando: PR.etiquetaDia_(p.dia) })),
    lista_set: items,
    personas: Object.keys(usuarios).map((e) => ({ email: e, nombre: usuarios[e] })).sort((a, b) => a.nombre.localeCompare(b.nombre))
  };
}

// La minuta del capítulo: solo contenedor de la derivación a comercial y las notas.
function crearMinuta_(db, c, contexto, publicado) {
  const M = require('./minutas');
  const ctx = ctxPodcast_(contexto);
  const fecha = fecha_(c.fecha_grabacion) || fecha_(c.fecha_publicacion) || hoy_();
  const r = M.crear(db, {
    titulo: 'Podcast CAP ' + String(c.numero).padStart(2, '0') + ' · ' + c.invitado,
    subtitulo: 'Vida de Contratistas' + (c.cargo || c.empresa ? ' · ' + [c.cargo, c.empresa].filter(Boolean).join(', ') : ''),
    fecha,
    objetivo: publicado ? 'Seguimiento del invitado después de publicado el capítulo: derivación a comercial y su resultado.'
      : 'Lo que deja el capítulo: la derivación a comercial, la ficha del invitado y las notas del equipo.',
    resumen: publicado ? 'Capítulo publicado antes del procedimiento estándar: no tiene sus pasos. Aquí van la derivación a comercial y las notas.'
      : 'Los pasos del procedimiento se marcan en el recorrido del capítulo (módulo Podcast). Aquí van la derivación a comercial, la ficha del invitado y las notas.',
    sesiones: [{ sesion_id: 'pl-1', fecha, titulo: publicado ? 'Seguimiento' : 'Grabación' }]
  }, ctx);
  if (!r.minuta_id) return r;
  actualizarFilaPorId_(db, 'PODCAST_CAPITULOS', 'capitulo_id', c.capitulo_id, { minuta_id: r.minuta_id, actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === r.minuta_id);
  require('./minutasDerivacion').crearPara_(db, m, { invitado: { nombre: c.invitado, cargo: c.cargo, empresa: c.empresa } }, ctx);
  return { minuta_id: r.minuta_id };
}

function nuevo(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const invitado = t_(d.invitado, 160);
  if (!invitado) return errorValidacion_('invitado', 'Escribe el nombre del invitado.');
  const fecha = fecha_(d.fecha_grabacion);
  const lista = capitulos_(db);
  const numero = Number(d.numero) > 0 ? Math.floor(Number(d.numero)) : lista.reduce((mx, c) => Math.max(mx, Number(c.numero) || 0), 0) + 1;
  if (lista.some((c) => Number(c.numero) === numero)) return errorValidacion_('numero', 'Ya hay un capítulo ' + numero + '.');
  const c = {
    capitulo_id: crypto.randomUUID(), numero, titulo: t_(d.titulo, 200), invitado, cargo: t_(d.cargo, 160), empresa: t_(d.empresa, 160),
    youtube_id: '', fecha_publicacion: '', fecha_grabacion: fecha, duracion: '', vistas: '', vistas_al: '', descripcion: '', minuta_id: '',
    procedimiento: PR.VERSION, lista: '',
    creado_por: norm_(contexto.email), fecha_creacion: ahora_(), actualizado_por: norm_(contexto.email), actualizado_en: ahora_(), activa: true
  };
  agregarFila_(db, 'PODCAST_CAPITULOS', c);
  const r = crearMinuta_(db, c, contexto, false);
  return { capitulo_id: c.capitulo_id, numero, minuta_id: r.minuta_id || '', pasos: PR.PASOS.length };
}

function guardar(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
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
// derivación a comercial, el resultado y las notas.
function activarSeguimiento(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const c = capitulos_(db).find((x) => x.capitulo_id === (data || {}).capitulo_id);
  if (!c) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  if (c.minuta_id && leer_(db, 'MINUTAS').some((x) => x.minuta_id === c.minuta_id && activa_(x))) return { capitulo_id: c.capitulo_id, minuta_id: c.minuta_id };
  const r = crearMinuta_(db, c, contexto, !c.procedimiento);
  if (!r.minuta_id) return r;
  return { capitulo_id: c.capitulo_id, minuta_id: r.minuta_id };
}

// Marcar un paso del recorrido (hecho / pendiente / no aplica) con nota opcional.
function marcarPaso(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const c = capitulos_(db).find((x) => x.capitulo_id === d.capitulo_id);
  if (!c) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  if (!c.procedimiento) return errorValidacion_('capitulo_id', 'Este capítulo se grabó antes del procedimiento: no tiene pasos.');
  if (!PR.PASOS.some((p) => p.clave === d.clave)) return errorValidacion_('clave', 'El paso no existe.');
  const cambios = { actualizado_por: norm_(contexto.email), actualizado_en: ahora_() };
  if (d.hecho !== undefined) { cambios.hecho_en = d.hecho ? ahora_() : ''; cambios.hecho_por = d.hecho ? norm_(contexto.email) : ''; }
  if (d.omitido !== undefined) cambios.omitido = !!d.omitido;
  if (d.nota !== undefined) cambios.nota = t_(d.nota, 600);
  if (d.miembros !== undefined) {
    const ids = new Set(equipo_(db).map((m) => m.miembro_id));
    const sel = (Array.isArray(d.miembros) ? d.miembros : []).filter((x) => ids.has(x));
    cambios.asignado = sel.length ? JSON.stringify(sel) : '';
  }
  return guardarPaso_(db, c.capitulo_id, d.clave, cambios);
}
function guardarPaso_(db, capituloId, clave, cambios) {
  const f = leer_(db, 'PODCAST_PASOS').find((p) => p.capitulo_id === capituloId && p.clave === clave);
  if (f) actualizarFilaPorId_(db, 'PODCAST_PASOS', 'paso_id', f.paso_id, cambios);
  else agregarFila_(db, 'PODCAST_PASOS', Object.assign({ paso_id: crypto.randomUUID(), capitulo_id: capituloId, clave, hecho_en: '', hecho_por: '', nota: '', asignado: '', omitido: false }, cambios));
  return { capitulo_id: capituloId, clave };
}

// «Todo listo para grabar»: marcar un punto en un capítulo.
function marcarLista(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const c = capitulos_(db).find((x) => x.capitulo_id === d.capitulo_id);
  if (!c) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  if (!listaSet_(db).some((it) => it.id === d.item)) return errorValidacion_('item', 'Ese punto no está en la lista.');
  const marcas = json_(c.lista, {});
  if (d.hecho) marcas[d.item] = { en: ahora_(), por: norm_(contexto.email) }; else delete marcas[d.item];
  actualizarFilaPorId_(db, 'PODCAST_CAPITULOS', 'capitulo_id', c.capitulo_id, { lista: JSON.stringify(marcas), actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
  return { capitulo_id: c.capitulo_id, hechos: listaSet_(db).filter((it) => marcas[it.id]).length };
}

// Editar la lista «Todo listo para grabar» (vale para los capítulos siguientes).
function guardarLista(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const usados = new Set();
  const items = (Array.isArray((data || {}).items) ? data.items : []).map((it) => {
    const texto = t_(it && it.texto, 200);
    if (!texto) return null;
    let id = t_(it.id, 40).replace(/[^\w-]/g, '');
    if (!id || usados.has(id)) id = 'p' + crypto.randomUUID().slice(0, 8);
    usados.add(id);
    return { id, grupo: t_(it.grupo, 60) || 'Otros', texto };
  }).filter(Boolean);
  if (!items.length) return errorValidacion_('items', 'La lista no puede quedar vacía.');
  guardarConfig_(db, 'lista_set', items, contexto);
  return { items: items.length };
}

// Equipo: agregar, editar (cargo, funciones) o quitar a una persona.
function guardarMiembro(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
  const d = data || {};
  const filas = leer_(db, 'PODCAST_EQUIPO');
  const previo = d.miembro_id ? filas.find((m) => m.miembro_id === d.miembro_id && activa_(m)) : null;
  if (d.miembro_id && !previo) return errorValidacion_('miembro_id', 'Esa persona ya no está en el equipo.');
  if (d.quitar) {
    actualizarFilaPorId_(db, 'PODCAST_EQUIPO', 'miembro_id', previo.miembro_id, { activa: false, actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
    return { miembro_id: previo.miembro_id, quitado: true };
  }
  const usuarios = usuarios_(db);
  const email = norm_(d.email);
  if (email && !usuarios[email]) return errorValidacion_('email', 'Ese correo no es una cuenta de SIGSO.');
  const nombre = t_(d.nombre, 120) || (email ? usuarios[email] : '');
  if (!nombre) return errorValidacion_('nombre', 'Escribe el nombre o elige la cuenta.');
  const cargo = t_(d.cargo, 120);
  if (!cargo) return errorValidacion_('cargo', 'Escribe el cargo.');
  const funciones = (Array.isArray(d.funciones) ? d.funciones : []).filter((f) => PR.FUNCIONES.some((x) => x.clave === f));
  const fila = { nombre, email, cargo, funciones: JSON.stringify(funciones), descripcion: t_(d.descripcion, 400), actualizado_por: norm_(contexto.email), actualizado_en: ahora_() };
  if (previo) { actualizarFilaPorId_(db, 'PODCAST_EQUIPO', 'miembro_id', previo.miembro_id, fila); return { miembro_id: previo.miembro_id }; }
  const id = crypto.randomUUID();
  agregarFila_(db, 'PODCAST_EQUIPO', Object.assign({ miembro_id: id, orden: filas.length + 1, creado_por: norm_(contexto.email), fecha_creacion: ahora_(), activa: true }, fila));
  return { miembro_id: id };
}

// Vistas al día desde la página pública de cada video (sin claves de API).
// Si YouTube no responde o cambia su página, se dejan las anotadas.
async function actualizarVistas(db, data, contexto) {
  if (!puede_(contexto, db)) return sinAcceso_();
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

module.exports = {
  datos, nuevo, guardar, activarSeguimiento, marcarPaso, marcarLista, guardarLista, guardarMiembro, actualizarVistas,
  puede_, esMinutaDeCapitulo_, idsMinutasDeCapitulos_, youtubeId_, cuentaPorNombre_, hoy_, SEMILLA, MODULO
};
