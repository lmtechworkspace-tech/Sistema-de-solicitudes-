'use strict';

/**
 * minutas.js — MINUTAS DE REUNIÓN con su lista de compromisos (2026-12-05).
 *
 * Pedido del dueño: las minutas como la de «Cierre de año 2026» (reunión con
 * el Director y sus seguimientos) deben vivir en SIGSO, con el control de qué
 * se cumplió y el PDF que se regenera a medida que avanza.
 * Decisiones (05-12-2026): va en Calidad › Reuniones junto a la Reunión
 * semanal; cada compromiso con responsable con cuenta y fecha es una TAREA
 * real en Mi trabajo (cuenta para su % de cumplimiento) y la minuta se marca
 * sola cuando la tarea se termina; quien no tiene cuenta va con nombre libre y
 * su compromiso se marca a mano dentro de la minuta.
 *
 * Una minuta tiene sesiones (la reunión y sus seguimientos), temas por sesión
 * (texto con viñetas) y compromisos numerados. El estado de cada compromiso:
 *  - con tarea: lo manda la tarea (TERMINADA → hecho con su fecha;
 *    CANCELADA → cancelado; con avance o en curso → en curso);
 *  - sin tarea: hecho_en (marcado a mano) o en_curso (anotado al cargarla).
 * Un compromiso «por definir» (sin fecha) no crea tarea hasta que se le pone
 * fecha: así la minuta empuja a fijar plazos.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const TZ = 'America/Santiago';
const ORIGEN_TAREA = 'MINUTA';
const ESTADO = { HECHO: 'HECHO', CANCELADO: 'CANCELADO', EN_CURSO: 'EN_CURSO', PENDIENTE: 'PENDIENTE' };
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function hoy_() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
function ahora_() { return new Date().toISOString(); }
function uuid_() { return crypto.randomUUID(); }
function texto_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 1500); }
function errorValidacion_(campo, message) { return { _validationError: true, campo, message }; }
function arreglo_(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim().charAt(0) === '[') { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
  return [];
}
function fecha_(v) { const s = String(v || '').slice(0, 10); return FECHA_RE.test(s) ? s : ''; }
function sinTildes_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function usuarios_(db) {
  const m = {};
  leer_(db, 'USUARIOS').forEach((u) => { if (u.email && (u.activo === undefined || u.activo === '' || verdadero_(u.activo))) m[norm_(u.email)] = u.nombre || u.email; });
  return m;
}

// --- permisos ------------------------------------------------------------------------------
// Igual que la Reunión semanal: la gestiona Control de Gestión (gobierno del
// SGC), ADM o gerencia; la ven además las jefaturas y quien ve todo el SGC.
// Quien participa o tiene un compromiso ve ESA minuta (solo lectura).
function permisos_(db, contexto) {
  if (!contexto) return { gestiona: false, ve: false };
  // El módulo Podcast llama con contexto._podcast (lo pone solo podcast.js en el servidor).
  if (contexto._podcast === true) return { gestiona: true, ve: true };
  const C = require('./calidadSgc');
  const gestiona = contexto.rol === 'ADM' || contexto.rol === 'GERENCIA' || C.gobiernaSgc_(db, contexto);
  let jefe = false;
  try { jefe = require('./avisoCumplimiento').jefaturas_(db).indexOf(norm_(contexto.email)) !== -1; } catch (e) { jefe = false; }
  let veTodo = false;
  try { veTodo = C.veTodoSgc_(db, contexto, C.rolSgc_(db, contexto), false); } catch (e) { veTodo = false; }
  return { gestiona, ve: gestiona || jefe || veTodo };
}
// La minuta de un capítulo del podcast la gestiona además quien tiene el
// módulo Podcast (podcast.js); en Calidad › Minutas no se lista.
function permisosMinuta_(db, contexto, m) {
  const base = permisos_(db, contexto);
  if (base.gestiona || !m) return base;
  const P = require('./podcast');
  if (P.puede_(contexto, db) && P.esMinutaDeCapitulo_(db, m.minuta_id)) return { gestiona: true, ve: true };
  return base;
}
function involucrado_(m, compromisos, email) {
  const e = norm_(email);
  if (!e) return false;
  if (arreglo_(m.participantes).some((p) => norm_(p.email) === e)) return true;
  return compromisos.some((c) => arreglo_(c.responsables).some((r) => norm_(r.email) === e));
}

// --- estado de los compromisos --------------------------------------------------------------
function estadoCompromiso_(c, tarea, hoy) {
  let estado = ESTADO.PENDIENTE, hechoEn = '', fecha = fecha_(c.fecha_limite), tareaInfo = null;
  if (tarea) {
    const fechaTarea = fecha_(tarea.fecha_compromiso) || fecha_(tarea.fecha_propuesta);
    if (fechaTarea) fecha = fechaTarea;
    tareaInfo = { actividad_id: tarea.actividad_id, estado: tarea.estado, confirmada: !!tarea.confirmada_en, avance: tarea.avance_pct === '' ? null : Number(tarea.avance_pct) };
    if (tarea.estado === 'TERMINADA') { estado = ESTADO.HECHO; hechoEn = fecha_(tarea.fecha_terminada) || fecha_(tarea.ultima_actualizacion); }
    else if (tarea.estado === 'CANCELADA') estado = ESTADO.CANCELADO;
    else if (tarea.estado !== 'NO_INICIADA' || Number(tarea.avance_pct) > 0) estado = ESTADO.EN_CURSO;
    else if (verdadero_(c.en_curso)) estado = ESTADO.EN_CURSO;
  } else if (fecha_(c.hecho_en)) { estado = ESTADO.HECHO; hechoEn = fecha_(c.hecho_en); }
  else if (verdadero_(c.en_curso)) estado = ESTADO.EN_CURSO;
  const abierto = estado === ESTADO.PENDIENTE || estado === ESTADO.EN_CURSO;
  return { estado, hecho_en: hechoEn, fecha, vencido: abierto && !!fecha && fecha < hoy, tarea: tareaInfo };
}

function vistaCompromiso_(c, tareas, nombres, hoy) {
  const tarea = c.actividad_id ? tareas[c.actividad_id] : null;
  const e = estadoCompromiso_(c, tarea, hoy);
  // Si la tarea se reasignó en Mi trabajo, el responsable principal es el de la tarea.
  let lista = arreglo_(c.responsables);
  const dueno = tarea && norm_(tarea.responsable_email);
  if (dueno && !lista.some((r) => norm_(r.email) === dueno)) {
    const i = lista.findIndex((r) => norm_(r.email));
    lista = lista.slice();
    if (i === -1) lista.unshift({ email: dueno }); else lista[i] = { email: dueno };
  }
  const responsables = lista.map((r) => {
    const email = norm_(r.email);
    return { email, nombre: (email && nombres[email]) || r.nombre || email, con_cuenta: !!(email && nombres[email]) };
  });
  return {
    compromiso_id: c.compromiso_id, numero: Number(c.numero) || 0, sesion_id: c.sesion_id || '', texto: c.texto,
    responsables, plazo_texto: c.plazo_texto || '', fecha_limite: fecha_(c.fecha_limite), en_curso: verdadero_(c.en_curso),
    nota: c.nota || '', tema: c.tema || '', actividad_id: c.actividad_id || '', hecho_por: c.hecho_por || '',
    estado: e.estado, hecho_en: e.hecho_en, fecha: e.fecha, vencido: e.vencido, tarea: e.tarea
  };
}

function resumen_(lista) {
  const vivos = lista.filter((c) => c.estado !== ESTADO.CANCELADO);
  const hechos = vivos.filter((c) => c.estado === ESTADO.HECHO).length;
  return {
    total: vivos.length, hechos, en_curso: vivos.filter((c) => c.estado === ESTADO.EN_CURSO).length,
    pendientes: vivos.filter((c) => c.estado === ESTADO.PENDIENTE).length, vencidos: vivos.filter((c) => c.vencido).length,
    sin_fecha: vivos.filter((c) => c.estado !== ESTADO.HECHO && !c.fecha).length, cancelados: lista.length - vivos.length,
    pct: vivos.length ? Math.round(hechos * 100 / vivos.length) : 0
  };
}

function tareasPorId_(db) {
  const m = {};
  leer_(db, 'ACTIVIDADES').forEach((a) => { if (a.actividad_id) m[a.actividad_id] = a; });
  return m;
}
function compromisosDe_(db, minutaId) {
  return leer_(db, 'MINUTA_COMPROMISOS').filter((c) => activa_(c) && c.minuta_id === minutaId)
    .sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0));
}

// Nombres libres sin cuenta y la persona de SIGSO que probablemente son (para
// «Conectar personas»): nombre completo igual, o un único usuario cuyo nombre
// empieza con lo escrito. Solo es sugerencia: nada se asigna sin confirmar.
function sugerirCuenta_(nombre, nombres) {
  const n = sinTildes_(nombre);
  if (!n) return '';
  const emails = Object.keys(nombres);
  const exacto = emails.filter((e) => sinTildes_(nombres[e]) === n);
  if (exacto.length === 1) return exacto[0];
  const empieza = emails.filter((e) => (sinTildes_(nombres[e]) + ' ').indexOf(n + ' ') === 0);
  return empieza.length === 1 ? empieza[0] : '';
}

function vistaMinuta_(db, m, contexto, p, opts) {
  const hoy = (opts && opts.hoy) || hoy_();
  const nombres = usuarios_(db);
  const tareas = tareasPorId_(db);
  const compromisos = compromisosDe_(db, m.minuta_id).map((c) => vistaCompromiso_(c, tareas, nombres, hoy));
  const participantes = arreglo_(m.participantes).map((x) => {
    const email = norm_(x.email);
    return { email, nombre: (email && nombres[email]) || x.nombre || email, cargo: x.cargo || '', con_cuenta: !!(email && nombres[email]) };
  });
  const libres = {};
  compromisos.forEach((c) => c.responsables.forEach((r) => { if (!r.con_cuenta && r.nombre) libres[r.nombre] = true; }));
  participantes.forEach((x) => { if (!x.con_cuenta && x.nombre) libres[x.nombre] = true; });
  return {
    minuta_id: m.minuta_id, correlativo: m.correlativo, titulo: m.titulo, subtitulo: m.subtitulo || '', fecha: fecha_(m.fecha),
    objetivo: m.objetivo || '', resumen: m.resumen || '', participantes,
    sesiones: arreglo_(m.sesiones), temas: arreglo_(m.temas), secciones: limpiarSecciones_(m.secciones), estado: m.estado || 'ABIERTA',
    creado_por: m.creado_por, actualizado_en: m.actualizado_en || m.fecha_creacion || '',
    compromisos, avance: resumen_(compromisos), hoy,
    sin_cuenta: Object.keys(libres).sort().map((n) => ({ nombre: n, sugerido: sugerirCuenta_(n, nombres) })),
    puede_gestionar: !!(p && p.gestiona)
  };
}

// --- lectura --------------------------------------------------------------------------------
function listar(db, data, contexto) {
  const p = permisos_(db, contexto);
  // Las de capítulos del podcast viven en su módulo.
  const dePodcast = require('./podcast').idsMinutasDeCapitulos_(db);
  const minutas = leer_(db, 'MINUTAS').filter((m) => activa_(m) && !dePodcast.has(m.minuta_id));
  const visibles = minutas.filter((m) => p.ve || involucrado_(m, compromisosDe_(db, m.minuta_id), contexto && contexto.email));
  if (!p.ve && !visibles.length) return { _forbidden: true, message: 'Las minutas las ven Control de Gestión, gerencia, las jefaturas y quienes participan en ellas.' };
  const hoy = hoy_();
  const nombres = usuarios_(db);
  const tareas = tareasPorId_(db);
  return {
    minutas: visibles.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).map((m) => {
      const cs = compromisosDe_(db, m.minuta_id).map((c) => vistaCompromiso_(c, tareas, nombres, hoy));
      const ses = arreglo_(m.sesiones);
      return { minuta_id: m.minuta_id, correlativo: m.correlativo, titulo: m.titulo, subtitulo: m.subtitulo || '', fecha: fecha_(m.fecha),
        ultima_sesion: ses.length ? fecha_(ses[ses.length - 1].fecha) : fecha_(m.fecha), sesiones: ses.length,
        participantes: arreglo_(m.participantes).length, avance: resumen_(cs) };
    }),
    puede_gestionar: p.gestiona
  };
}

function obtener(db, data, contexto) {
  const d = data || {};
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === d.minuta_id && activa_(x));
  if (!m) return errorValidacion_('minuta_id', 'La minuta no existe.');
  const p = permisosMinuta_(db, contexto, m);
  if (!p.ve && !involucrado_(m, compromisosDe_(db, m.minuta_id), contexto && contexto.email)) return { _forbidden: true, message: 'No participas en esta minuta.' };
  const v = vistaMinuta_(db, m, contexto, p);
  v.personas = p.gestiona ? Object.keys(usuarios_(db)).map((e) => ({ email: e, nombre: usuarios_(db)[e] })).sort((a, b) => a.nombre.localeCompare(b.nombre)) : [];
  // Derivación a comercial (podcast): la edita quien gestiona o participa en esta minuta.
  const participa = arreglo_(m.participantes).some((x) => norm_(x.email) && norm_(x.email) === norm_(contexto && contexto.email));
  v.derivacion = require('./minutasDerivacion').vista_(db, m.minuta_id, p.gestiona || participa);
  v.puede_derivar = !!(p.gestiona || participa);
  v.semanal = v.secciones && v.secciones.semanal ? agendaSemanal_(db, v.secciones.semanal.reunion_id, p.gestiona) : null;
  // E3-c: cada acuerdo dice si se mide en Cumplimiento (y si se puede medir). No en las del Podcast.
  v.medicion = null;
  try { if (!require('./podcast').esMinutaDeCapitulo_(db, m.minuta_id)) v.medicion = require('./cumplimientoJefaturas').medicionDeMinuta_(db, contexto, m.minuta_id); } catch (e) { v.medicion = null; }
  return v;
}

// --- escritura ------------------------------------------------------------------------------
function gestionable_(db, minutaId, contexto) {
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === minutaId && activa_(x));
  if (!permisosMinuta_(db, contexto, m).gestiona) return { _forbidden: true, message: 'Las minutas las edita Control de Gestión, ADM o gerencia.' };
  if (!m) return errorValidacion_('minuta_id', 'La minuta no existe.');
  return { m };
}

function limpiarParticipantes_(lista) {
  return arreglo_(lista).map((x) => ({ email: norm_(x && x.email), nombre: texto_(x && x.nombre, 120), cargo: texto_(x && x.cargo, 120) }))
    .filter((x) => x.email || x.nombre).slice(0, 60);
}
function limpiarSesiones_(lista, fechaBase) {
  const s = arreglo_(lista).map((x) => ({ sesion_id: texto_(x && x.sesion_id, 60) || uuid_(), fecha: fecha_(x && x.fecha), titulo: texto_(x && x.titulo, 160) }))
    .filter((x) => x.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 40);
  return s.length ? s : [{ sesion_id: uuid_(), fecha: fechaBase, titulo: 'Reunión' }];
}
function limpiarTemas_(lista, sesiones) {
  const ids = sesiones.map((s) => s.sesion_id);
  return arreglo_(lista).map((x) => ({ tema_id: texto_(x && x.tema_id, 60) || uuid_(), sesion_id: ids.indexOf(x && x.sesion_id) !== -1 ? x.sesion_id : ids[0],
    titulo: texto_(x && x.titulo, 200), intro: texto_(x && x.intro, 1500), cuerpo: texto_(x && x.cuerpo, 12000) }))
    .filter((x) => x.titulo).slice(0, 80);
}
// Las secciones del formato «como el Word» (2026-12-11): ficha de datos,
// fechas mencionadas, pendientes, dudas abiertas, avance respecto de la
// reunión anterior y cierre. Todas opcionales.
function objeto_(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim().charAt(0) === '{') { try { const x = JSON.parse(v); return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; } catch (e) { return {}; } }
  return {};
}
function limpiarSecciones_(v) {
  const s = objeto_(v);
  const av = objeto_(s.avance);
  return {
    ficha: arreglo_(s.ficha).map((x) => ({ k: texto_(x && x.k, 80), v: texto_(x && x.v, 600) })).filter((x) => x.k && x.v).slice(0, 20),
    fechas: arreglo_(s.fechas).map((x) => ({ cuando: texto_(x && x.cuando, 120), que: texto_(x && x.que, 400) })).filter((x) => x.cuando || x.que).slice(0, 60),
    pendientes: arreglo_(s.pendientes).map((x) => (typeof x === 'string' ? { texto: texto_(x, 400), hecho: false } : { texto: texto_(x && x.texto, 400), hecho: verdadero_(x && x.hecho) }))
      .filter((x) => x.texto).slice(0, 60),
    dudas: arreglo_(s.dudas).map((x) => texto_(typeof x === 'string' ? x : x && x.texto, 400)).filter(Boolean).slice(0, 60),
    avance: { titulo: texto_(av.titulo, 160), intro: texto_(av.intro, 600),
      filas: arreglo_(av.filas).map((x) => ({ acuerdo: texto_(x && x.acuerdo, 300), estado: texto_(x && x.estado, 600) })).filter((x) => x.acuerdo).slice(0, 60) },
    cierre: texto_(s.cierre, 2000),
    // E3-b: la minuta «Semanal» guarda dónde está su agenda automática (tablas de la reunión semanal).
    semanal: s.semanal && s.semanal.reunion_id ? { reunion_id: texto_(s.semanal.reunion_id, 60) } : null
  };
}
function limpiarResponsables_(lista) {
  return arreglo_(lista).map((r) => (typeof r === 'string' ? { email: r.indexOf('@') !== -1 ? norm_(r) : '', nombre: r.indexOf('@') !== -1 ? '' : texto_(r, 120) }
    : { email: norm_(r && r.email), nombre: texto_(r && r.nombre, 120) })).filter((r) => r.email || r.nombre).slice(0, 8);
}

function crear(db, data, contexto) {
  if (!permisos_(db, contexto).gestiona) return { _forbidden: true, message: 'Las minutas las crea Control de Gestión, ADM o gerencia.' };
  const d = data || {};
  const titulo = texto_(d.titulo, 160);
  if (!titulo) return errorValidacion_('titulo', 'Escribe el título de la reunión.');
  const fecha = fecha_(d.fecha) || hoy_();
  const anio = fecha.slice(0, 4);
  const n = leer_(db, 'MINUTAS').filter((x) => String(x.correlativo || '').indexOf('MIN-' + anio + '-') === 0).length + 1;
  const sesiones = limpiarSesiones_(d.sesiones, fecha);
  const m = {
    minuta_id: uuid_(), correlativo: 'MIN-' + anio + '-' + String(n).padStart(2, '0'), titulo, subtitulo: texto_(d.subtitulo, 300), fecha,
    objetivo: texto_(d.objetivo, 600), resumen: texto_(d.resumen, 3000), participantes: limpiarParticipantes_(d.participantes),
    sesiones, temas: limpiarTemas_(d.temas, sesiones), secciones: limpiarSecciones_(d.secciones), estado: 'ABIERTA', creado_por: norm_(contexto.email), fecha_creacion: ahora_(),
    actualizado_por: norm_(contexto.email), actualizado_en: ahora_(), activa: true
  };
  agregarFila_(db, 'MINUTAS', m);
  return { minuta_id: m.minuta_id, correlativo: m.correlativo };
}

// --- E3-b (17-12-2026): la reunión semanal como minuta ------------------------------------------
// Al crearla, SIGSO arma la agenda sola (reunionCoordinacion.armarAgenda_: atrasos contra la fecha
// original, compromisos que volvieron a vencer, lo de la semana y lo dormido) y la guarda en las
// tablas de siempre; la minuta la muestra y en cada atraso se anota POR QUÉ y CÓMO SE CUBRE. Los
// acuerdos son los compromisos de la minuta (con «Se mide en Cumplimiento»). La semanal anterior
// que siga abierta se cierra sin correo: así sus «cómo se cubre» con fecha nueva se vigilan
// en la siguiente y sus causas entran a «Por qué no se cumple».
function crearSemanal(db, data, contexto) {
  if (!permisos_(db, contexto).gestiona) return { _forbidden: true, message: 'Las minutas las crea Control de Gestión, ADM o gerencia.' };
  const RC = require('./reunionCoordinacion');
  const fecha = fecha_(data && data.fecha) || hoy_();
  leer_(db, 'REUNIONES_COORD').filter((r) => activa_(r) && r.estado === 'ABIERTA').forEach((r) => {
    actualizarFilaPorId_(db, 'REUNIONES_COORD', 'reunion_id', r.reunion_id, { estado: 'CERRADA', cerrada_por: norm_(contexto.email), fecha_cierre: ahora_() });
  });
  const rc = RC.crear(db, { fecha }, contexto);
  if (!rc || !rc.reunion) return rc;
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const r = crear(db, {
    titulo: 'Reunión semanal · ' + Number(fecha.slice(8, 10)) + ' de ' + meses[Number(fecha.slice(5, 7)) - 1], fecha,
    objetivo: 'Revisar los atrasos de la semana: por qué no se cumplieron y cómo se cubren; acordar lo siguiente con responsable y fecha.',
    participantes: rc.reunion.participantes.map((x) => ({ email: x.email, nombre: x.nombre })),
    secciones: { semanal: { reunion_id: rc.reunion.reunion_id } }
  }, contexto);
  if (!r || !r.minuta_id) return r;
  actualizarFilaPorId_(db, 'REUNIONES_COORD', 'reunion_id', rc.reunion.reunion_id, { minuta: 'MINUTA:' + r.minuta_id, titulo: 'Reunión semanal (' + r.correlativo + ')' });
  return Object.assign({ puntos: rc.items }, r);
}
function agendaSemanal_(db, reunionId, gestiona) {
  const RC = require('./reunionCoordinacion');
  const rc = leer_(db, 'REUNIONES_COORD').find((x) => x.reunion_id === reunionId && activa_(x));
  if (!rc) return null;
  const nombres = usuarios_(db);
  const items = leer_(db, 'REUNION_COORD_ITEMS').filter((i) => activa_(i) && i.reunion_id === reunionId).map((i) => ({
    item_id: i.item_id, tipo: i.tipo, origen: i.origen, titulo: i.titulo, detalle: i.detalle || '', meta: i.meta || '', dias: Number(i.dias) || 0,
    responsable: i.responsable_email ? (nombres[norm_(i.responsable_email)] || i.responsable_email) : (i.area || ''),
    causa: i.causa || '', como_se_cubre: i.como_se_cubre || '', nueva_fecha: i.nueva_fecha || '',
    nuevo_responsable: i.nuevo_responsable ? (nombres[norm_(i.nuevo_responsable)] || i.nuevo_responsable) : ''
  }));
  const explicar = items.filter((i) => i.tipo === 'ATRASO' || i.tipo === 'COMPROMISO');
  return { reunion_id: reunionId, abierta: rc.estado === 'ABIERTA', puede: !!gestiona && rc.estado === 'ABIERTA', causas: RC.CAUSAS, items,
    pendientes: explicar.filter((i) => !i.causa || !(i.como_se_cubre || i.nueva_fecha)).length };
}
function guardarPuntoSemanal(db, data, contexto) {
  if (!permisos_(db, contexto).gestiona) return { _forbidden: true, message: 'La agenda la responde quien conduce la reunión.' };
  return require('./reunionCoordinacion').guardarItem(db, data, contexto);
}

function guardar(db, data, contexto) {
  const d = data || {};
  const ok = gestionable_(db, d.minuta_id, contexto);
  if (!ok.m) return ok;
  const cambios = {};
  if (d.titulo !== undefined) { cambios.titulo = texto_(d.titulo, 160); if (!cambios.titulo) return errorValidacion_('titulo', 'El título no puede quedar vacío.'); }
  if (d.subtitulo !== undefined) cambios.subtitulo = texto_(d.subtitulo, 300);
  if (d.fecha !== undefined) { cambios.fecha = fecha_(d.fecha); if (!cambios.fecha) return errorValidacion_('fecha', 'La fecha no es válida.'); }
  if (d.objetivo !== undefined) cambios.objetivo = texto_(d.objetivo, 600);
  if (d.resumen !== undefined) cambios.resumen = texto_(d.resumen, 3000);
  if (d.participantes !== undefined) cambios.participantes = limpiarParticipantes_(d.participantes);
  // Las secciones se guardan por partes: lo que no viene se conserva.
  if (d.secciones !== undefined) cambios.secciones = limpiarSecciones_(Object.assign({}, limpiarSecciones_(ok.m.secciones), objeto_(d.secciones)));
  const sesiones = d.sesiones !== undefined ? limpiarSesiones_(d.sesiones, cambios.fecha || fecha_(ok.m.fecha)) : arreglo_(ok.m.sesiones);
  if (d.sesiones !== undefined) cambios.sesiones = sesiones;
  if (d.temas !== undefined || d.sesiones !== undefined) cambios.temas = limpiarTemas_(d.temas !== undefined ? d.temas : ok.m.temas, sesiones);
  cambios.actualizado_por = norm_(contexto.email);
  cambios.actualizado_en = ahora_();
  actualizarFilaPorId_(db, 'MINUTAS', 'minuta_id', ok.m.minuta_id, cambios);
  return { minuta_id: ok.m.minuta_id, guardado: Object.keys(cambios) };
}

function tocar_(db, minutaId, contexto) {
  actualizarFilaPorId_(db, 'MINUTAS', 'minuta_id', minutaId, { actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
}

// Crea la tarea del compromiso si corresponde: sin tarea todavía, con fecha y
// con un responsable con cuenta. Devuelve { actividad_id } o { aviso }.
async function asegurarTarea_(db, m, c, contexto) {
  if (c.actividad_id || fecha_(c.hecho_en)) return {};
  // El podcast va aparte (decisión del dueño 05-12): sus minutas no crean tareas en Mi trabajo.
  if (require('./podcast').esMinutaDeCapitulo_(db, m.minuta_id)) return {};
  const fecha = fecha_(c.fecha_limite);
  if (!fecha) return { aviso: 'Sin fecha: la tarea se crea cuando se le ponga plazo.' };
  const nombres = usuarios_(db);
  const resp = arreglo_(c.responsables);
  const principal = resp.find((r) => norm_(r.email) && nombres[norm_(r.email)]);
  if (!principal) return { aviso: 'El responsable no tiene cuenta en SIGSO: se marca a mano en la minuta.' };
  const otros = resp.filter((r) => r !== principal).map((r) => (norm_(r.email) && nombres[norm_(r.email)]) || r.nombre).filter(Boolean);
  const act = await require('./actividades').crear(db, {
    titulo: c.texto, responsable_email: norm_(principal.email), fecha_compromiso: fecha, prioridad: 'P2', origen: 'ASIGNADA', requiere_validacion: false,
    descripcion: 'Compromiso ' + c.numero + ' de la minuta «' + m.titulo + '» (' + m.correlativo + ').' + (otros.length ? ' Junto con: ' + otros.join(', ') + '.' : '') + (c.nota ? ' ' + c.nota : ''),
    sgc_origen_tipo: ORIGEN_TAREA, sgc_origen_id: m.minuta_id
  }, contexto);
  if (!act || act._validationError || act._forbidden) return { aviso: 'No se pudo crear la tarea: ' + ((act && act.message) || 'sin permiso para asignarla.') };
  actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', c.compromiso_id, { actividad_id: act.actividad_id });
  return { actividad_id: act.actividad_id };
}

async function guardarCompromiso(db, data, contexto) {
  const d = data || {};
  const ok = gestionable_(db, d.minuta_id, contexto);
  if (!ok.m) return ok;
  const todos = compromisosDe_(db, ok.m.minuta_id);
  const previo = d.compromiso_id ? todos.find((c) => c.compromiso_id === d.compromiso_id) : null;
  if (d.compromiso_id && !previo) return errorValidacion_('compromiso_id', 'El compromiso no existe.');
  const texto = d.texto !== undefined ? texto_(d.texto, 400) : (previo ? previo.texto : '');
  if (!texto) return errorValidacion_('texto', 'Escribe el compromiso.');
  const sesiones = arreglo_(ok.m.sesiones);
  const fila = {
    texto,
    responsables: d.responsables !== undefined ? limpiarResponsables_(d.responsables) : arreglo_(previo && previo.responsables),
    plazo_texto: d.plazo_texto !== undefined ? texto_(d.plazo_texto, 60) : ((previo && previo.plazo_texto) || ''),
    fecha_limite: d.fecha_limite !== undefined ? fecha_(d.fecha_limite) : fecha_(previo && previo.fecha_limite),
    en_curso: d.en_curso !== undefined ? verdadero_(d.en_curso) : verdadero_(previo && previo.en_curso),
    nota: d.nota !== undefined ? texto_(d.nota, 600) : ((previo && previo.nota) || ''),
    tema: d.tema !== undefined ? texto_(d.tema, 60) : ((previo && previo.tema) || ''),
    sesion_id: sesiones.some((s) => s.sesion_id === d.sesion_id) ? d.sesion_id : ((previo && previo.sesion_id) || (sesiones.length ? sesiones[sesiones.length - 1].sesion_id : ''))
  };
  if (d.fecha_limite && !fila.fecha_limite) return errorValidacion_('fecha_limite', 'La fecha no es válida.');
  if (!fila.responsables.length) return errorValidacion_('responsables', 'Indica al menos un responsable.');
  if (previo && previo.actividad_id) {
    // Con tarea, el plazo y el responsable principal se cambian en la tarea
    // (reprogramar/reasignar en Mi trabajo): así queda la historia y cuenta
    // para el cumplimiento. Aquí solo el texto, la nota y los acompañantes.
    const fechaPrevia = fecha_(previo.fecha_limite);
    if (fila.fecha_limite !== fechaPrevia) return errorValidacion_('fecha_limite', 'Este compromiso ya es una tarea: su fecha se reprograma desde Mi trabajo o la tarea.');
    const principalPrevio = (arreglo_(previo.responsables).find((r) => norm_(r.email)) || {}).email;
    const principalNuevo = (fila.responsables.find((r) => norm_(r.email)) || {}).email;
    if (norm_(principalPrevio) !== norm_(principalNuevo)) return errorValidacion_('responsables', 'Este compromiso ya es una tarea: para cambiar de responsable, reasígnala desde la tarea.');
  }
  let c;
  if (previo) {
    actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', previo.compromiso_id, fila);
    c = Object.assign({}, previo, fila);
  } else {
    const numero = Number(d.numero) > 0 && !todos.some((x) => Number(x.numero) === Number(d.numero)) ? Number(d.numero)
      : todos.reduce((mx, x) => Math.max(mx, Number(x.numero) || 0), 0) + 1;
    c = Object.assign({ compromiso_id: uuid_(), minuta_id: ok.m.minuta_id, numero, actividad_id: '', hecho_en: '', hecho_por: '',
      creado_por: norm_(contexto.email), fecha_creacion: ahora_(), activa: true }, fila);
    agregarFila_(db, 'MINUTA_COMPROMISOS', c);
  }
  const t = await asegurarTarea_(db, ok.m, c, contexto);
  tocar_(db, ok.m.minuta_id, contexto);
  return { compromiso_id: c.compromiso_id, numero: c.numero, actividad_id: t.actividad_id || c.actividad_id || '', aviso: t.aviso || '' };
}

function marcarCompromiso(db, data, contexto) {
  const d = data || {};
  const c = leer_(db, 'MINUTA_COMPROMISOS').find((x) => x.compromiso_id === d.compromiso_id && activa_(x));
  if (!c) return errorValidacion_('compromiso_id', 'El compromiso no existe.');
  const ok = gestionable_(db, c.minuta_id, contexto);
  if (!ok.m) return ok;
  if (c.actividad_id) return errorValidacion_('compromiso_id', 'Este compromiso es una tarea en Mi trabajo: se marca solo cuando el responsable la termina.');
  const hecho = verdadero_(d.hecho);
  const fecha = hecho ? (fecha_(d.fecha) || hoy_()) : '';
  actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', c.compromiso_id, { hecho_en: fecha, hecho_por: hecho ? norm_(contexto.email) : '' });
  tocar_(db, c.minuta_id, contexto);
  return { compromiso_id: c.compromiso_id, hecho_en: fecha };
}

function eliminarCompromiso(db, data, contexto) {
  const d = data || {};
  const c = leer_(db, 'MINUTA_COMPROMISOS').find((x) => x.compromiso_id === d.compromiso_id && activa_(x));
  if (!c) return errorValidacion_('compromiso_id', 'El compromiso no existe.');
  const ok = gestionable_(db, c.minuta_id, contexto);
  if (!ok.m) return ok;
  actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', c.compromiso_id, { activa: false });
  tocar_(db, c.minuta_id, contexto);
  return { compromiso_id: c.compromiso_id, tenia_tarea: !!c.actividad_id };
}

// «Conectar personas»: a un nombre libre se le asigna su cuenta en toda la
// minuta (participantes y compromisos); los compromisos con fecha de esa
// persona pasan a ser tareas en su Mi trabajo.
async function vincularPersonas(db, data, contexto) {
  const d = data || {};
  const ok = gestionable_(db, d.minuta_id, contexto);
  if (!ok.m) return ok;
  const nombres = usuarios_(db);
  const mapa = {};
  Object.keys(d.mapa || {}).forEach((n) => { const e = norm_(d.mapa[n]); if (e && nombres[e]) mapa[sinTildes_(n)] = e; });
  if (!Object.keys(mapa).length) return errorValidacion_('mapa', 'Elige al menos una persona.');
  const cambiar = (r) => (!norm_(r.email) && mapa[sinTildes_(r.nombre)] ? { email: mapa[sinTildes_(r.nombre)], nombre: r.nombre } : r);
  actualizarFilaPorId_(db, 'MINUTAS', 'minuta_id', ok.m.minuta_id, { participantes: arreglo_(ok.m.participantes).map(cambiar), actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
  let tareas = 0;
  const avisos = [];
  for (const c of compromisosDe_(db, ok.m.minuta_id)) {
    const antes = arreglo_(c.responsables);
    const despues = antes.map(cambiar);
    if (JSON.stringify(antes) === JSON.stringify(despues)) continue;
    actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', c.compromiso_id, { responsables: despues });
    const t = await asegurarTarea_(db, ok.m, Object.assign({}, c, { responsables: despues }), contexto);
    if (t.actividad_id) tareas++;
    else if (t.aviso && /No se pudo/.test(t.aviso)) avisos.push('N.º ' + c.numero + ': ' + t.aviso);
  }
  return { vinculados: Object.keys(mapa).length, tareas_creadas: tareas, avisos };
}

function eliminar(db, data, contexto) {
  const d = data || {};
  const ok = gestionable_(db, d.minuta_id, contexto);
  if (!ok.m) return ok;
  actualizarFilaPorId_(db, 'MINUTAS', 'minuta_id', ok.m.minuta_id, { activa: false, actualizado_por: norm_(contexto.email), actualizado_en: ahora_() });
  return { minuta_id: ok.m.minuta_id };
}

// Carga una minuta completa (p. ej. la de cierre de año, armada fuera de
// SIGSO). `data.minuta` = { titulo, subtitulo, fecha, objetivo, resumen,
// participantes, sesiones, temas }; `data.compromisos` = [{ numero, texto,
// responsables, plazo_texto, fecha_limite, en_curso, sesion_id|sesion (índice) }].
async function importar(db, data, contexto) {
  const d = data || {};
  const src = d.minuta || {};
  const r = crear(db, src, contexto);
  if (!r.minuta_id) return r;
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === r.minuta_id);
  const sesiones = arreglo_(m.sesiones);
  // Las sesiones del archivo pueden traer su propio id: se respeta para los
  // temas y compromisos (limpiarSesiones_ lo conserva).
  let tareas = 0;
  const avisos = [];
  for (const c of arreglo_(d.compromisos)) {
    const sesionId = sesiones.some((s) => s.sesion_id === c.sesion_id) ? c.sesion_id
      : (Number.isInteger(c.sesion) && sesiones[c.sesion] ? sesiones[c.sesion].sesion_id : '');
    const g = await guardarCompromiso(db, Object.assign({}, c, { minuta_id: m.minuta_id, compromiso_id: '', sesion_id: sesionId }), contexto);
    if (g._validationError || g._forbidden) { avisos.push('«' + texto_(c.texto, 60) + '»: ' + g.message); continue; }
    if (g.actividad_id) tareas++;
  }
  return { minuta_id: m.minuta_id, correlativo: m.correlativo, compromisos: compromisosDe_(db, m.minuta_id).length, tareas_creadas: tareas, avisos };
}

// --- plantillas (p. ej. «Capítulo de podcast») ------------------------------------------------
// La lista de plantillas con sus roles y las personas para elegir quién
// cumple cada rol (la persona sugerida por nombre, si hay una sola).
function plantillas(db, data, contexto) {
  if (!permisos_(db, contexto).gestiona) return { _forbidden: true, message: 'Las minutas las crea Control de Gestión, ADM o gerencia.' };
  const P = require('./minutasPlantillas');
  const nombres = usuarios_(db);
  const lista = P.resumenPlantillas_().map((p) => Object.assign({}, p, {
    roles: p.roles.map((r) => ({ clave: r.clave, nombre: r.nombre, ayuda: r.ayuda || '', sugerido: r.sugerir ? sugerirCuenta_(r.sugerir, nombres) : '' }))
  }));
  return { plantillas: lista, personas: Object.keys(nombres).map((e) => ({ email: e, nombre: nombres[e] })).sort((a, b) => a.nombre.localeCompare(b.nombre)), hoy: hoy_() };
}

// Crea la minuta de la plantilla: cada paso, un compromiso con el responsable
// de su rol y la fecha desde el día de referencia; con cuenta, tarea en Mi trabajo.
async function crearDesdePlantilla(db, data, contexto) {
  if (!permisos_(db, contexto).gestiona) return { _forbidden: true, message: 'Las minutas las crea Control de Gestión, ADM o gerencia.' };
  const d = Object.assign({}, data || {});
  const nombres = usuarios_(db);
  const roles = {};
  Object.keys(d.roles || {}).forEach((k) => {
    const x = d.roles[k];
    const email = norm_(typeof x === 'string' ? (x.indexOf('@') !== -1 ? x : '') : x && x.email);
    const nombre = typeof x === 'string' ? (x.indexOf('@') !== -1 ? '' : x) : (x && x.nombre) || '';
    // Un correo que no es cuenta de SIGSO se guarda como nombre libre.
    roles[k] = email && nombres[email] ? { email, nombre: nombres[email] } : { email: '', nombre: texto_(nombre || email, 120) };
  });
  d.roles = roles;
  const armado = require('./minutasPlantillas').armar_(d, hoy_());
  if (armado.error) return errorValidacion_('plantilla', armado.error);
  const r = await importar(db, armado, contexto);
  if (r.minuta_id) {
    r.plantilla = d.plantilla;
    // La plantilla del podcast nace con su derivación a comercial (invitado y entrevistador).
    if (armado.derivacion) {
      const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === r.minuta_id);
      require('./minutasDerivacion').crearPara_(db, m, armado.derivacion, contexto);
    }
  }
  return r;
}

module.exports = {
  listar, obtener, crear, guardar, guardarCompromiso, marcarCompromiso, eliminarCompromiso, vincularPersonas, eliminar, importar,
  plantillas, crearDesdePlantilla, crearSemanal, guardarPuntoSemanal, agendaSemanal_,
  estadoCompromiso_, sugerirCuenta_, vistaMinuta_, limpiarSecciones_, permisos_, permisosMinuta_, involucrado_, ESTADO, ORIGEN_TAREA
};
