'use strict';

/**
 * deptoPlataformas.js — Departamento de Plataformas (19-12-2026, propuesta aprobada por el dueño).
 *
 * Solo lo que el Intranet RLD no cubre. Las capacitaciones a clientes, el soporte, los tickets,
 * las mejoras y las empresas se registran en el Intranet (acuerdo del 15-12 y decisión del 19-12);
 * aquí no se repiten. Lo que sí vive aquí es el control del departamento:
 *
 *   Plataformas    cada plataforma pasa al departamento en 5 pasos (entregas de la jefatura,
 *                  nivelación, ruta de capacitación, opera acompañada, opera sola). Su ficha
 *                  reúne las entregas, la ruta (videos de la Biblioteca + sesiones técnicas,
 *                  sobre PLAT_CURSOS) y el procedimiento escrito («procesos, no personas»).
 *   Equipo         tareas del día, nivel por plataforma (PLAT_HABILITACIONES) y la nota interna
 *                  de práctica: 70 % evaluaciones de las rutas + 30 % jefatura (acordado el 19-12).
 *   Bitácora       lo que el equipo aprende, paso a paso; la jefatura del departamento lo revisa.
 *   Migración GDE  los clientes al GDE nuevo, con sus 4 partes. Meta: todos, con su información.
 *   Acceso         quién entra y con qué rol (PLAT_EQUIPO). Lo da la jefatura del departamento.
 *
 * Roles (19-12). Los códigos son los de PLAT_EQUIPO, que también usa la formación de la Biblioteca:
 *   ENCARGADA = jefatura del departamento (Constanza): todo y en todas las plataformas.
 *   JEFATURA  = jefatura de plataforma (quien la entrega: Hernán, Camila, Lisseth): solo en las
 *               plataformas donde figura.
 *   PRACTICANTE y APOYO = el equipo (Carolina, Catalina). Quien administra la Biblioteca
 *   (ADMIN) puede lo mismo que la jefatura del departamento. Gerencia
 * (Dirección) solo mira. Nadie más ve el módulo: los videos para todos están en la Biblioteca.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_, eliminarFilasPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const PASOS = [
  [1, 'Entregas de la jefatura', 'Funciones, planificación, horarios, material y reportabilidad'],
  [2, 'Nivelación', 'Prueba al equipo: qué sabe hoy'],
  [3, 'Ruta de capacitación', 'Videos de la Biblioteca y sesiones técnicas'],
  [4, 'Opera acompañada', 'Con la jefatura al lado'],
  [5, 'Opera sola', 'La jefatura la suelta']
];
const ROLES = [['ENCARGADA', 'Jefatura del departamento'], ['JEFATURA', 'Jefatura de plataforma'], ['PRACTICANTE', 'Practicante'], ['APOYO', 'Apoyo']];
const PARTES = [['empresa', 'Empresa'], ['trabajadores', 'Trabajadores'], ['documentos', 'Documentos'], ['usuarios', 'Usuarios']];
const PESO_EVAL = 0.7;
const NOTA_MODULO = 80;

// Lo acordado en las minutas del 15-12 y el 18-12 (y Convenciones, el 19-12). Se carga una sola vez.
const BASE = [
  { id: 'GDE', nombre: 'GDE', turno: 'Turno 1', responsable: 'Camila y Lisseth', paso: 1,
    descripcion: 'RR.HH. y Prevención. Migración al GDE nuevo antes de febrero; canal oficial desde marzo.',
    entregas: [['Lista de funciones del departamento en GDE', 'Camila y Lisseth', '2026-12-23'], ['Planificación y horarios de capacitación', 'Camila y Lisseth', '2026-12-31'],
      ['Material de capacitación (videos en la Biblioteca)', 'Camila', '2026-12-31'], ['Reportabilidad: clientes y servicios', 'Lisseth', '2026-12-31'],
      ['Prueba de nivelación del equipo', 'Camila', '2026-12-31'], ['Cronograma de migración de clientes', 'Camila', '2026-12-31']] },
  { id: 'GI', nombre: 'Gestión Integral', turno: 'Turno 1', responsable: 'Hernán', paso: 1,
    descripcion: 'Junto con GDE. La parametrización la sigue haciendo RLD.',
    entregas: [['Lista de funciones del departamento en Gestión Integral', 'Hernán', '2026-12-23'], ['Capacitación técnica: centro de costo, administrador y superusuario', 'Hernán', '2026-12-31'],
      ['Material de capacitación (videos en la Biblioteca)', 'Hernán', '2026-12-31'], ['Reportabilidad: obras, clientes y servicios', 'Hernán', '2026-12-31'],
      ['Calendario de salidas a terreno con la practicante', 'Hernán', '2026-12-31']] },
  { id: 'NAV', nombre: 'Navieras', turno: 'Turno 2', responsable: 'Hernán', paso: 0, descripcion: 'La siguiente después de GDE (Director, 15-12).', entregas: [] },
  { id: 'CONV', nombre: 'Convenciones', turno: 'Por fijar', responsable: 'Felipe y Hernán', paso: 0, descripcion: 'Pasa al departamento (acordado el 19-12). Falta definir qué se entrega y en qué turno.', entregas: [] },
  { id: 'EXT', nombre: 'Plataformas externas', turno: 'Turno 2', responsable: 'RR.HH., Administración y Prevención', paso: 0, descripcion: 'Subcontrata Ley, Ceres, Tasky y AZEMI: cargas con calendario.', entregas: [] },
  { id: 'OTRAS', nombre: 'Otras de RLD', turno: 'Más adelante', responsable: 'Hernán', paso: 0, descripcion: 'Procedimientos, Auditoría, Inspecciones, Beneficios y las demás.', entregas: [] }
];

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function vivo_(r) { return r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo); }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
let reloj_ = () => Date.now();
function ahora_() { return new Date(reloj_()).toISOString(); }
function hoy_() { return new Date(reloj_() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
function fecha_(v) { const s = texto_(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function json_(v, def) { if (v && typeof v === 'object') return v; try { const x = JSON.parse(v || ''); return x === null || x === undefined ? def : x; } catch (err) { return def; } }
function misCorreos_(c) { return [...new Set([].concat(c.emails || [], c.email || []).map(correo_).filter(Boolean))]; }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Este módulo es del Departamento de Plataformas.' }; }
function enlace_(v) { const s = texto_(v, 500); return !s || /^https?:\/\//i.test(s) ? s : ''; }
function P_() { return require('./plataformas'); }
function C_() { return require('./plataformasCursos'); }
function MT_() { return require('./migracionTrabajadores'); }

// --- Quién es ---------------------------------------------------------------------------------
function equipo_(db) {
  return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo))
    .map((e) => ({ equipo_id: e.equipo_id, usuario_email: correo_(e.usuario_email), nombre: e.nombre || e.usuario_email, rol: e.rol || 'APOYO' }));
}
function administra_(db, contexto) {
  try { return require('./biblioteca').administra_(db, contexto); } catch (err) { return contexto.super_admin === true || contexto.rol === 'ADM'; }
}
/** Rol de quien pregunta: el del equipo; ADMIN si administra la Biblioteca y no está en él; DIRECCION si es Gerencia. */
function acceso_(db, contexto) {
  if (!contexto || !contexto.email) return { ve: false };
  const mios = new Set(misCorreos_(contexto));
  const yo = equipo_(db).find((e) => mios.has(e.usuario_email));
  const adm = administra_(db, contexto);
  let rol = yo ? yo.rol : '';
  if (adm && rol !== 'ENCARGADA') rol = 'ADMIN';
  if (!rol && contexto.rol === 'GERENCIA') rol = 'DIRECCION';
  // depto: jefatura del departamento (o administración); plat: jefatura de plataforma.
  const depto = rol === 'ENCARGADA' || rol === 'ADMIN', plat = rol === 'JEFATURA', prac = rol === 'PRACTICANTE' || rol === 'APOYO';
  return {
    ve: !!rol, rol, mios, email: correo_(contexto.email), nombre: (yo && yo.nombre) || contexto.nombre || contexto.email, administra: adm,
    depto, jefatura_plat: plat, practicante: prac, direccion: rol === 'DIRECCION',
    puede: {
      acceso: depto, plataformas: depto, recibir: depto, tareas: depto, revisar: depto, nota: depto,
      procedimiento: depto || plat || prac, bitacora: depto || prac, migracion: depto || prac
    }
  };
}
// Quien manda en una plataforma: la jefatura del departamento (en todas) o la jefatura de
// plataforma que figura en ella.
function esJefaturaDe_(a, plat) {
  if (a.depto) return true;
  if (!a.jefatura_plat) return false;
  return json_(plat.jefaturas, []).some((j) => a.mios.has(correo_(j)));
}
// Fase 3 (20-12): fechas meta de cada paso (calendario del traspaso) y plantillas al crear.
function metas_(v) {
  const m = json_(v, {}), r = {};
  ['1', '2', '3', '4', '5'].forEach((k) => { const f = fecha_(m && m[k]); if (f) r[k] = f; });
  return r;
}
function sumarDias_(dia, n) { const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// Traspaso estándar: lo que cada jefatura entrega (minuta 18-12) y metas a 2, 3, 6, 9 y 12 semanas.
const PLANTILLA_ENTREGAS = [['Lista de funciones del departamento en {P}', 14], ['Planificación y horarios de capacitación', 14],
  ['Material de capacitación (videos en la Biblioteca)', 21], ['Reportabilidad: clientes y servicios', 21], ['Prueba de nivelación del equipo', 21]];
const PLANTILLA_METAS = { 1: 14, 2: 21, 3: 42, 4: 63, 5: 84 };
function aplicarPlantilla_(db, a, id, nombre, responsable, plantilla) {
  const hoy = hoy_(), ahora = ahora_();
  const ents = [];
  let mods = [];
  if (plantilla === 'estandar') {
    PLANTILLA_ENTREGAS.forEach(([t, d]) => ents.push([t.replace('{P}', nombre), sumarDias_(hoy, d)]));
  } else if (/^copiar:/.test(plantilla)) {
    const origen = plataforma_(db, plantilla.slice(7));
    if (!origen) return {};
    const viejas = leer_(db, 'DP_ENTREGAS').filter(vivo_).filter((e) => e.plataforma_id === origen.plataforma_id).sort((x, y) => (Number(x.orden) || 0) - (Number(y.orden) || 0));
    viejas.forEach((e, i) => ents.push([String(e.titulo || '').split(origen.nombre).join(nombre), sumarDias_(hoy, i < 1 ? 14 : 21)]));
    const curso = cursoDe_(db, origen.plataforma_id);
    if (curso) mods = leer_(db, 'PLAT_CURSO_MODULOS').filter(vivo_).filter((m) => m.curso_id === curso.curso_id).sort((x, y) => (Number(x.orden) || 0) - (Number(y.orden) || 0));
  } else return {};
  ents.forEach(([titulo, plazo], j) => agregarFila_(db, 'DP_ENTREGAS', { entrega_id: id_('de'), plataforma_id: id, titulo, responsable: responsable || '', plazo, enlace: '', nota: '',
    estado: 'PENDIENTE', orden: j + 1, activo: 'TRUE', creado_en: ahora, creado_por: a.email }));
  if (mods.length) {
    // La ruta se copia con sus módulos, sin los videos: cada plataforma tiene los suyos.
    let curso = cursoDe_(db, id);
    if (!curso) {
      curso = { curso_id: id_('cur'), plataforma: id, tipo: 'PLATAFORMA', titulo: 'Ruta ' + nombre, descripcion: '', orden: leer_(db, 'PLAT_CURSOS').length + 1,
        activo: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: a.email };
      agregarFila_(db, 'PLAT_CURSOS', curso);
    }
    const base = leer_(db, 'PLAT_CURSO_MODULOS').filter(vivo_).filter((m) => m.curso_id === curso.curso_id).length;
    mods.forEach((m, i) => agregarFila_(db, 'PLAT_CURSO_MODULOS', { modulo_id: id_('mod'), curso_id: curso.curso_id, orden: base + i + 1, titulo: m.titulo,
      descripcion: m.descripcion || '', codigos: '[]', tipo: m.tipo === 'PREPARACION' ? 'PREPARACION' : 'OBLIGATORIO', version: 1, vigente_desde: ahora, activo: 'TRUE',
      creado_en: ahora, actualizado_en: ahora, actualizado_por: a.email }));
  }
  const metas = {}; Object.keys(PLANTILLA_METAS).forEach((k) => { metas[k] = sumarDias_(hoy, PLANTILLA_METAS[k]); });
  return { entregas: ents.length, modulos: mods.length, metas };
}
// Informe semanal (fase 3): lo que cambió esta semana en cada plataforma, desde el historial.
const ACCION_TXT = { CREADA: 'Se creó la plataforma', PASO: 'Avanzó de paso', SUBIDA: 'Entrega subida', RECIBIDA: 'Entrega recibida',
  NO_RECIBIDA: 'Entrega devuelta', NIVEL: 'Nivel del equipo', PROC_APROBADO: 'Procedimiento aprobado', PROC_DEVUELTO: 'Procedimiento devuelto' };
function informeSemana_(db, sem, plats, nombres) {
  const ids = new Set(plats.map((p) => p.id));
  const hechos = leer_(db, 'DP_HIST').filter((h) => { const d = String(h.fecha || '').slice(0, 10); return d >= sem.desde && d <= sem.hasta && ACCION_TXT[h.accion] && ids.has(h.plataforma_id); })
    .sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)))
    .map((h) => ({ fecha: String(h.fecha).slice(0, 10), plataforma_id: h.plataforma_id || '', accion: h.accion, accion_txt: ACCION_TXT[h.accion] || h.accion,
      texto: h.texto || '', quien: nombres[correo_(h.usuario_email)] || correo_(h.usuario_email) }));
  return { desde: sem.desde, hasta: sem.hasta, hechos };
}
function hist_(db, a, plataforma, accion, txt) {
  agregarFila_(db, 'DP_HIST', { hist_id: id_('dh'), fecha: ahora_(), usuario_email: a.email, plataforma_id: plataforma || '', accion, texto: texto_(txt, 500) });
}

// --- Carga inicial ------------------------------------------------------------------------------
// Fase 1 (20-12): las entregas sembradas antes del cambio de roles decían «de la encargada».
function corregirTitulos_(db) {
  leer_(db, 'DP_ENTREGAS').filter((e) => /de la encargada/i.test(e.titulo || '')).forEach((e) => {
    actualizarFilaPorId_(db, 'DP_ENTREGAS', 'entrega_id', e.entrega_id, { titulo: String(e.titulo).replace(/de la encargada/i, 'del departamento') });
  });
}
function sembrar_(db) {
  corregirTitulos_(db);
  if (leer_(db, 'DP_PLATAFORMAS').length) return;
  const ahora = ahora_();
  BASE.forEach((p, i) => {
    agregarFila_(db, 'DP_PLATAFORMAS', { plataforma_id: p.id, nombre: p.nombre, descripcion: p.descripcion, turno: p.turno, orden: i + 1, responsable: p.responsable,
      jefaturas: '[]', paso: p.paso, paso_en: p.paso ? ahora : '', activo: 'TRUE', creado_en: ahora, creado_por: 'carga inicial', actualizado_en: ahora, actualizado_por: 'carga inicial' });
    p.entregas.forEach(([titulo, resp, plazo], j) => agregarFila_(db, 'DP_ENTREGAS', {
      entrega_id: id_('de'), plataforma_id: p.id, titulo, responsable: resp, plazo, enlace: '', nota: '', estado: 'PENDIENTE', orden: j + 1,
      activo: 'TRUE', creado_en: ahora, creado_por: 'carga inicial' }));
  });
}
function plataformas_(db) {
  return leer_(db, 'DP_PLATAFORMAS').filter(vivo_).sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0));
}
function plataforma_(db, id) { return plataformas_(db).find((p) => p.plataforma_id === id) || null; }

// --- Ruta de capacitación (sobre PLAT_CURSOS, la misma de «Mi formación») ------------------------
function cursoDe_(db, platId) { return leer_(db, 'PLAT_CURSOS').filter(vivo_).find((c) => c.plataforma === platId) || null; }
function rutaDe_(db, cache, platId, personas, marcas) {
  const curso = cache.cursos.find((c) => c.plataforma === platId);
  const mods = curso ? cache.modulos.filter((m) => m.curso_id === curso.curso_id) : [];
  const porPersona = {};
  personas.forEach((p) => {
    const mios = new Set([p.usuario_email]);
    const vistos = new Set(cache.vistas.filter((v) => correo_(v.usuario_email) === p.usuario_email).map((v) => v.material_id));
    porPersona[p.usuario_email] = mods.map((m) => {
      const s = C_().estadoModulo_(m, cache, mios, vistos);
      const marca = marcas.find((x) => x.modulo_id === m.modulo_id && correo_(x.usuario_email) === p.usuario_email);
      return { modulo_id: m.modulo_id, listo: s.listo || !!marca, estado: marca && !s.listo ? 'HECHO' : s.estado, pct: s.mejor_pct, marcado: !!marca };
    });
  });
  const obligatorios = mods.filter((m) => m.tipo !== 'PREPARACION');
  return {
    curso_id: curso ? curso.curso_id : '',
    modulos: mods.map((m) => {
      const mats = json_(m.codigos, []);
      const preguntas = cache.nPreg[m.modulo_id] || 0;
      const listos = personas.filter((p) => (porPersona[p.usuario_email].find((x) => x.modulo_id === m.modulo_id) || {}).listo).length;
      return { modulo_id: m.modulo_id, titulo: m.titulo, descripcion: m.descripcion || '', tipo: m.tipo, codigos: mats, preguntas,
        fuente: mats.length ? 'Biblioteca ' + mats.join(', ') : 'Sesión con la jefatura', prueba: preguntas >= 4 ? preguntas + ' preguntas' : (mats.length ? 'Ver el video' : 'Práctica'), listos };
    }),
    personas: personas.map((p) => {
      const es = porPersona[p.usuario_email];
      const hechos = es.filter((x) => obligatorios.some((m) => m.modulo_id === x.modulo_id) && x.listo).length;
      const pcts = es.filter((x) => x.pct !== null && x.pct !== undefined).map((x) => Number(x.pct));
      return { usuario_email: p.usuario_email, nombre: p.nombre, rol: p.rol, modulos: es, hechos, total: obligatorios.length,
        completa: obligatorios.length > 0 && hechos === obligatorios.length, eval_pct: pcts.length ? Math.round(pcts.reduce((x, y) => x + y, 0) / pcts.length) : null };
    })
  };
}
function habilitaciones_(db) { return leer_(db, 'PLAT_HABILITACIONES').filter(vivo_); }
function nivelDe_(habs, email, plat) {
  const h = habs.find((x) => correo_(x.usuario_email) === email && x.plataforma === plat);
  return h ? (h.nivel || 'FORMACION') : 'FORMACION';
}
// % → nota chilena con 60 % de exigencia.
function notaDePct_(pct) {
  if (pct === null || pct === undefined) return null;
  const n = pct < 60 ? 1 + 3 * pct / 60 : 4 + 3 * (pct - 60) / 40;
  return Math.round(Math.max(1, Math.min(7, n)) * 10) / 10;
}

// --- Mi ruta (fase 2, 20-12) ----------------------------------------------------------------------
// La ruta de quien mira, con lo necesario para hacerla dentro del módulo: cada módulo con su estado,
// sus videos (vista previa, duración y cuánto lleva visto de cada uno) y si tiene prueba. Los
// videos se registran en la Biblioteca (la misma constancia «Lo vi completo») y la prueba es la de
// «Mi formación» (plataformasCursos.js): todo cuenta igual en los dos lugares.
function enRuta_(equipo, a) { return equipo.find((e) => a.mios.has(e.usuario_email) && (e.rol === 'PRACTICANTE' || e.rol === 'APOYO')) || null; }
function miRuta_(db, a, cache, marcas, habs) {
  const B = require('./biblioteca');
  const vistos = new Set(cache.vistas.filter((v) => a.mios.has(correo_(v.usuario_email))).map((v) => v.material_id));
  const niveles = B.nivelesDe_(db, a.mios, cache.vistas);
  const porCodigo = new Map(cache.materiales.map((m) => [m.codigo, m]));
  return plataformas_(db).map((p) => {
    const curso = cache.cursos.find((c) => c.plataforma === p.plataforma_id);
    const mods = curso ? cache.modulos.filter((m) => m.curso_id === curso.curso_id) : [];
    if (!mods.length) return null;
    const modulos = mods.map((m) => {
      const s = C_().estadoModulo_(m, cache, a.mios, vistos);
      const marca = marcas.find((x) => x.modulo_id === m.modulo_id && a.mios.has(correo_(x.usuario_email)));
      const videos = json_(m.codigos, []).map((cod) => {
        const mat = porCodigo.get(cod);
        if (!mat) return { codigo: cod, titulo: cod, falta: true };
        const n = niveles.get(mat.material_id);
        return { codigo: cod, material_id: mat.material_id, titulo: mat.titulo, duracion: mat.duracion || '', link: mat.link || '',
          vista_previa: B.vistaPrevia_(mat.link), vertical: /^\s*9\s*:\s*16/.test(String(mat.formato || '')), umbral: B.umbralDe_(mat),
          nivel: n ? n.nivel : '', segundos: n ? n.segundos : 0 };
      });
      return { modulo_id: m.modulo_id, titulo: m.titulo, descripcion: m.descripcion || '', tipo: m.tipo, evaluable: s.evaluable, preguntas: s.preguntas,
        estado: marca && !s.listo ? 'HECHO' : s.estado, listo: s.listo || !!marca, marcado: !!marca, mejor_pct: s.mejor_pct, intentos: s.intentos,
        vio_todo: s.vio_todo, videos };
    });
    const oblig = modulos.filter((m) => m.tipo !== 'PREPARACION');
    const hechos = oblig.filter((m) => m.listo).length;
    return { plataforma_id: p.plataforma_id, nombre: p.nombre, nivel: nivelDe_(habs, a.email, p.plataforma_id), hechos, total: oblig.length,
      completa: oblig.length > 0 && hechos === oblig.length, modulos };
  }).filter(Boolean);
}
/** Para «Mi formación» de la Biblioteca: el avance de la ruta, con la misma cuenta que «Mi ruta». */
function getMiRuta(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve || !enRuta_(equipo_(db), a)) return { en_ruta: false, plataformas: [] };
  sembrar_(db);
  try { C_().sembrar_(db); } catch (err) { /* sin cursos base */ }
  const ruta = miRuta_(db, a, C_().cache_(db), leer_(db, 'DP_AVANCE'), habilitaciones_(db));
  return { en_ruta: true, plataformas: ruta.map((p) => ({ plataforma_id: p.plataforma_id, nombre: p.nombre, nivel: p.nivel, hechos: p.hechos, total: p.total, completa: p.completa })) };
}
// Lunes y domingo de la semana de una fecha (AAAA-MM-DD).
function semanaDe_(hoy) {
  const dia = new Date(hoy + 'T12:00:00Z').getUTCDay();
  const lunes = sumarDias_(hoy, dia === 0 ? -6 : 1 - dia);
  return { desde: lunes, hasta: sumarDias_(lunes, 6) };
}

// --- Lectura: todo el módulo en una llamada ------------------------------------------------------
function getDepto(db, data, contexto) {
  const a = acceso_(db, contexto);
  const mt = MT_().ve_(db, contexto) || (contexto && contexto.super_admin === true);
  // Quien solo está en el control de trabajadores entra directo a él: nada más del departamento viaja.
  if (!a.ve && mt) return { solo_trabajadores: true, trabajadores: { entra: true }, yo: { email: correo_(contexto.email), nombre: contexto.nombre || contexto.email, rol: '', puede: {} } };
  if (!a.ve) return prohibido_('Este módulo es del Departamento de Plataformas. Los videos están en la Biblioteca.');
  sembrar_(db);
  try { C_().sembrar_(db); } catch (err) { /* sin cursos base: la ruta parte vacía */ }
  const equipo = equipo_(db);
  // La ruta es del equipo que se forma: las jefaturas (del departamento y de plataforma) no la hacen.
  const personas = equipo.filter((e) => e.rol !== 'JEFATURA' && e.rol !== 'ENCARGADA');
  const verTodo = !a.practicante;
  const cache = C_().cache_(db);
  const marcas = leer_(db, 'DP_AVANCE');
  const habs = habilitaciones_(db);
  const entregas = leer_(db, 'DP_ENTREGAS').filter(vivo_);
  const procs = leer_(db, 'DP_PROCEDIMIENTOS').filter(vivo_);
  const plats = plataformas_(db).map((p) => {
    const ruta = rutaDe_(db, cache, p.plataforma_id, personas, marcas);
    ruta.personas.forEach((x) => { x.nivel = nivelDe_(habs, x.usuario_email, p.plataforma_id); });
    if (!verTodo) ruta.personas = ruta.personas.filter((x) => a.mios.has(x.usuario_email));
    const ents = entregas.filter((e) => e.plataforma_id === p.plataforma_id).sort((x, y) => (Number(x.orden) || 0) - (Number(y.orden) || 0)).map((e) => ({
      entrega_id: e.entrega_id, titulo: e.titulo, responsable: e.responsable || '', plazo: e.plazo || '', enlace: e.enlace || '', nota: e.nota || '',
      estado: e.estado || 'PENDIENTE', subida_en: e.subida_en || '', recibida_en: e.recibida_en || '', vencida: (e.estado || 'PENDIENTE') === 'PENDIENTE' && !!e.plazo && e.plazo < hoy_() }));
    return {
      id: p.plataforma_id, nombre: p.nombre, descripcion: p.descripcion || '', turno: p.turno || '', orden: Number(p.orden) || 0, responsable: p.responsable || '',
      jefaturas: json_(p.jefaturas, []), paso: Number(p.paso) || 0, paso_en: p.paso_en || '', soy_jefatura: esJefaturaDe_(a, p), metas: metas_(p.metas),
      entregas: ents, entregas_recibidas: ents.filter((e) => e.estado === 'RECIBIDA').length,
      ruta, procedimientos: procs.filter((x) => x.plataforma_id === p.plataforma_id && (x.estado === 'APROBADO' || !a.practicante || a.mios.has(correo_(x.autor_email))))
        .map((x) => ({ proc_id: x.proc_id, titulo: x.titulo, resumen: x.resumen || '', contenido: x.contenido || '', estado: x.estado || 'BORRADOR',
          autor_email: correo_(x.autor_email), actualizado_en: x.actualizado_en || '', aprobado_en: x.aprobado_en || '' }))
    };
  });
  const hoy = hoy_();
  const tareas = leer_(db, 'DP_TAREAS').filter(vivo_).filter((t) => verTodo || a.mios.has(correo_(t.usuario_email)))
    .filter((t) => !esVerdadero_(t.hecha) || (t.fecha || '') >= hoy || String(t.hecha_en || '').slice(0, 10) === hoy)
    .sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)))
    .map((t) => ({ tarea_id: t.tarea_id, usuario_email: correo_(t.usuario_email), plataforma_id: t.plataforma_id || '', titulo: t.titulo, fecha: t.fecha || '', hecha: esVerdadero_(t.hecha), atrasada: !esVerdadero_(t.hecha) && (t.fecha || '') < hoy }));
  const notas = leer_(db, 'DP_NOTAS');
  // Fase 2: las observaciones de práctica las leen las jefaturas y Dirección (la practicante no).
  const nombresEq = {}; equipo.forEach((e) => { nombresEq[e.usuario_email] = e.nombre; });
  const obs = a.practicante ? [] : leer_(db, 'DP_OBSERVACIONES').filter((o) => esVerdadero_(o.activo));
  const sem = semanaDe_(hoy);
  const tareasTodas = leer_(db, 'DP_TAREAS').filter(vivo_);
  const bitTodas = leer_(db, 'DP_BITACORA').filter(vivo_);
  const team = equipo.filter((e) => verTodo || a.mios.has(e.usuario_email)).map((e) => {
    const nj = notas.filter((n) => correo_(n.usuario_email) === e.usuario_email).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha))).pop();
    const pcts = plats.map((p) => (p.ruta.personas.find((x) => x.usuario_email === e.usuario_email) || {}).eval_pct).filter((x) => x !== null && x !== undefined);
    const evalPct = pcts.length ? Math.round(pcts.reduce((x, y) => x + y, 0) / pcts.length) : null;
    const notaEval = notaDePct_(evalPct);
    const notaJef = nj ? Number(nj.nota) : null;
    const final = notaEval !== null && notaJef !== null ? Math.round((PESO_EVAL * notaEval + (1 - PESO_EVAL) * notaJef) * 10) / 10 : null;
    return { usuario_email: e.usuario_email, nombre: e.nombre, rol: e.rol, yo: a.mios.has(e.usuario_email),
      niveles: plats.map((p) => { const r = p.ruta.personas.find((x) => x.usuario_email === e.usuario_email); return { plataforma: p.id, nivel: nivelDe_(habs, e.usuario_email, p.id), hechos: r ? r.hechos : 0, total: r ? r.total : 0 }; }),
      nota_eval: notaEval, nota_jefatura: notaJef, nota_comentario: nj ? nj.comentario || '' : '', nota_final: final, practica: e.rol === 'PRACTICANTE',
      nota_fecha: nj ? nj.fecha || '' : '',
      observaciones: a.practicante ? null : obs.filter((o) => correo_(o.usuario_email) === e.usuario_email)
        .sort((x, y) => String(y.fecha).localeCompare(String(x.fecha))).slice(0, 30)
        .map((o) => ({ obs_id: o.obs_id, texto: o.texto, fecha: o.fecha || '', por_email: correo_(o.por_email), por_nombre: nombresEq[correo_(o.por_email)] || correo_(o.por_email),
          mia: a.mios.has(correo_(o.por_email)) || a.depto })),
      semana: (() => {
        const ts = tareasTodas.filter((t) => correo_(t.usuario_email) === e.usuario_email && (t.fecha || '') >= sem.desde && (t.fecha || '') <= sem.hasta);
        const bs = bitTodas.filter((b) => correo_(b.usuario_email) === e.usuario_email && String(b.fecha || b.creado_en || '').slice(0, 10) >= sem.desde && String(b.fecha || b.creado_en || '').slice(0, 10) <= sem.hasta);
        return { desde: sem.desde, hasta: sem.hasta, tareas_hechas: ts.filter((t) => esVerdadero_(t.hecha)).length, tareas_total: ts.length, bitacora: bs.length };
      })() };
  });
  const bitacora = leer_(db, 'DP_BITACORA').filter(vivo_).filter((b) => verTodo || a.mios.has(correo_(b.usuario_email)))
    .sort((x, y) => String(y.creado_en).localeCompare(String(x.creado_en))).slice(0, 200)
    .map((b) => ({ bit_id: b.bit_id, usuario_email: correo_(b.usuario_email), fecha: b.fecha || '', plataforma_id: b.plataforma_id || '', texto: b.texto,
      estado: b.estado || 'PENDIENTE', comentario: b.comentario || '', revisada_por: correo_(b.revisada_por) }));
  const mig = migracion_(db);
  const nombres = {}; equipo.forEach((e) => { nombres[e.usuario_email] = e.nombre; });
  // Fase 2: avanzar en la ruta es también mirar sus videos y rendir sus pruebas (en «Mi ruta»).
  const actividad = {};
  const anotar = (email, f) => { f = String(f || '').slice(0, 10); if (f && (!actividad[email] || f > actividad[email])) actividad[email] = f; };
  const codigosRuta = new Set(); cache.modulos.forEach((m) => json_(m.codigos, []).forEach((c) => codigosRuta.add(c)));
  marcas.forEach((m) => anotar(correo_(m.usuario_email), m.fecha));
  cache.intentos.forEach((i) => anotar(correo_(i.usuario_email), i.fecha));
  cache.vistas.filter((v) => codigosRuta.has(v.codigo)).forEach((v) => anotar(correo_(v.usuario_email), v.actualizado_en || v.fecha));
  const hoyData = hoyDe_(a, plats, tareas, team, bitacora, actividad, hoy);
  return {
    hoy: hoyData,
    trabajadores: { entra: !!mt, avance: require('./encargos').resumenPublico_(db) },
    yo: { email: a.email, nombre: a.nombre, rol: a.rol, puede: a.puede },
    pasos: PASOS.map(([n, titulo, sub]) => ({ n, titulo, sub })), roles: ROLES.map(([id, nombre]) => ({ id, nombre })), partes: PARTES.map(([id, nombre]) => ({ id, nombre })),
    plataformas: plats, tareas, equipo: team, bitacora, migracion: mig, nombres,
    mi_ruta: enRuta_(equipo, a) ? miRuta_(db, a, cache, marcas, habs) : null,
    // Fase 3: lo que pasó esta semana, para el informe a Dirección (no lo ven las practicantes).
    informe: verTodo ? informeSemana_(db, sem, plats, nombres) : null,
    resumen: {
      traspasadas: plats.filter((p) => p.paso >= 5).length, total_plataformas: plats.length,
      entregas_recibidas: plats.reduce((x, p) => x + p.entregas_recibidas, 0), entregas_total: plats.reduce((x, p) => x + p.entregas.length, 0),
      entregas_vencidas: plats.reduce((x, p) => x + p.entregas.filter((e) => e.vencida).length, 0),
      habilitadas: team.filter((t) => t.niveles.some((n) => n.nivel === 'HABILITADA' || n.nivel === 'FORMADORA')).length, equipo: team.filter((t) => t.rol !== 'JEFATURA' && t.rol !== 'ENCARGADA').length,
      clientes_completos: mig.completos, clientes_total: mig.total,
      procedimientos_por_aprobar: plats.reduce((x, p) => x + p.procedimientos.filter((q) => q.estado === 'PROPUESTO').length, 0),
      bitacora_por_revisar: bitacora.filter((b) => b.estado !== 'REVISADA').length
    }
  };
}

// --- «Hoy» (fase 1, 20-12) ---------------------------------------------------------------------
// Lo que espera la decisión de quien mira, con la acción que lo resuelve; las alertas que el
// sistema detecta solo; los próximos plazos y cómo va el equipo hoy.
function sumarDias_(fecha, n) { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// El día hábil anterior (lunes → viernes).
function habilAnterior_(fecha) { let d = sumarDias_(fecha, -1); while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = sumarDias_(d, -1); return d; }
function dm_(f) { return f ? f.slice(8, 10) + '-' + f.slice(5, 7) : ''; }
function hoyDe_(a, plats, tareas, team, bitacora, actividad, hoy) {
  const bandeja = [], alertas = [];
  const enTres = sumarDias_(hoy, 3);
  plats.forEach((p) => {
    if (!p.soy_jefatura) return;
    p.entregas.forEach((e) => {
      if (e.estado === 'SUBIDA' && a.puede.recibir) bandeja.push({ tipo: 'RECIBIR', titulo: e.titulo, sub: p.nombre + ' · ' + (e.responsable || 'jefatura') + ' la subió', plataforma: p.id, ref: e.entrega_id, enlace: e.enlace || '' });
      else if (e.estado === 'PENDIENTE' && a.jefatura_plat) bandeja.push({ tipo: 'SUBIR', titulo: e.titulo, sub: p.nombre + (e.plazo ? ' · plazo ' + dm_(e.plazo) : ''), plataforma: p.id, ref: e.entrega_id });
    });
    p.ruta.personas.forEach((x) => {
      if (x.total && x.hechos >= x.total && (x.nivel === 'FORMACION' || !x.nivel)) bandeja.push({ tipo: 'HABILITAR', titulo: (x.nombre || x.usuario_email) + ' · ruta de ' + p.nombre + ' completa', sub: x.hechos + ' de ' + x.total + ' módulos', plataforma: p.id, ref: x.usuario_email });
    });
    p.procedimientos.filter((q) => q.estado === 'PROPUESTO').forEach((q) => bandeja.push({ tipo: 'APROBAR', titulo: q.titulo, sub: p.nombre + ' · procedimiento propuesto', plataforma: p.id, ref: q.proc_id }));
    // Todas las entregas recibidas y sigue en el paso 1: lista para la nivelación.
    if (p.paso === 1 && p.entregas.length && p.entregas.every((e) => e.estado === 'RECIBIDA') && a.puede.plataformas) bandeja.push({ tipo: 'PASO', titulo: p.nombre + ' · lista para el paso 2', sub: 'Recibiste todas las entregas', plataforma: p.id, ref: p.id });
  });
  if (a.puede.revisar) {
    const porRevisar = bitacora.filter((b) => b.estado !== 'REVISADA');
    if (porRevisar.length) bandeja.push({ tipo: 'REVISAR', titulo: 'Bitácora · ' + porRevisar.length + (porRevisar.length === 1 ? ' entrada' : ' entradas'), sub: 'Lo que el equipo anotó y espera tu lectura', vista: 'bitacora' });
  }
  const practicantes = team.filter((t) => t.rol === 'PRACTICANTE' || t.rol === 'APOYO');
  if (a.puede.nota) {
    practicantes.filter((t) => t.rol === 'PRACTICANTE' && (t.nota_jefatura === null || t.nota_jefatura === undefined)).forEach((t) => {
      bandeja.push({ tipo: 'NOTA', titulo: 'Nota de jefatura · ' + t.nombre, sub: 'Todavía no tiene nota de jefatura', vista: 'equipo', ref: t.usuario_email });
    });
  }
  // Alertas: entregas vencidas o que vencen en 3 días, tareas atrasadas, sin avance y sin bitácora.
  if (!a.practicante) {
    plats.forEach((p) => p.entregas.filter((e) => e.estado === 'PENDIENTE' && e.plazo).forEach((e) => {
      if (e.plazo < hoy) alertas.push({ tono: 'critico', texto: '«' + e.titulo + '» (' + p.nombre + ') venció el ' + dm_(e.plazo) + ' y ' + (e.responsable || 'la jefatura') + ' no la sube.', plataforma: p.id });
      else if (e.plazo <= enTres) alertas.push({ tono: 'alerta', texto: '«' + e.titulo + '» (' + p.nombre + ') vence el ' + dm_(e.plazo) + '.', plataforma: p.id });
    }));
    const ayer = habilAnterior_(hoy), hace3 = sumarDias_(hoy, -3);
    practicantes.forEach((t) => {
      const atrasadas = tareas.filter((x) => x.usuario_email === t.usuario_email && x.atrasada).length;
      if (atrasadas) alertas.push({ tono: 'alerta', texto: t.nombre + ' tiene ' + atrasadas + (atrasadas === 1 ? ' tarea atrasada.' : ' tareas atrasadas.'), vista: 'equipo', persona: t.usuario_email });
      const enRuta = t.niveles.some((n) => n.total && n.hechos < n.total && n.nivel === 'FORMACION');
      const ultimo = actividad[t.usuario_email] || '';
      if (enRuta && !ultimo) alertas.push({ tono: 'info', texto: t.nombre + ' todavía no empieza su ruta.', vista: 'equipo', persona: t.usuario_email });
      else if (enRuta && ultimo < hace3) alertas.push({ tono: 'alerta', texto: t.nombre + ' lleva más de 3 días sin avanzar en su ruta.', vista: 'equipo', persona: t.usuario_email });
      const suyas = bitacora.filter((b) => b.usuario_email === t.usuario_email);
      if (t.rol === 'PRACTICANTE' && !suyas.length) alertas.push({ tono: 'info', texto: t.nombre + ' todavía no escribe en la bitácora.', vista: 'bitacora' });
      else if (t.rol === 'PRACTICANTE' && !suyas.some((b) => (b.fecha || '') >= ayer)) alertas.push({ tono: 'info', texto: t.nombre + ' no escribe en la bitácora desde el ' + dm_(ayer) + '.', vista: 'bitacora' });
    });
  }
  const plazos = [];
  plats.forEach((p) => p.entregas.filter((e) => e.estado !== 'RECIBIDA' && e.plazo && (!a.jefatura_plat || p.soy_jefatura)).forEach((e) => plazos.push({ fecha: e.plazo, titulo: e.titulo, plataforma: p.id, plataforma_nombre: p.nombre, responsable: e.responsable || '', vencida: e.vencida })));
  plazos.sort((x, y) => x.fecha.localeCompare(y.fecha));
  const equipoHoy = practicantes.map((t) => {
    // Las de hoy más las atrasadas que siguen abiertas.
    const hoyT = tareas.filter((x) => x.usuario_email === t.usuario_email && (x.fecha === hoy || x.atrasada));
    const ruta = t.niveles.filter((n) => n.total).map((n) => ({ plataforma: n.plataforma, hechos: n.hechos, total: n.total, nivel: n.nivel }));
    return { usuario_email: t.usuario_email, nombre: t.nombre, tareas_hechas: hoyT.filter((x) => x.hecha).length, tareas_total: hoyT.length, ruta };
  });
  return { bandeja, alertas, plazos: plazos.slice(0, 6), plazos_total: plazos.length, equipo: equipoHoy };
}

function migracion_(db) {
  let clientes = [];
  try { clientes = P_().clientesPublicos_(db).filter((c) => c.estado !== 'NO_APLICA'); } catch (err) { clientes = []; }
  const filas = new Map(leer_(db, 'DP_MIGRACION').map((m) => [m.cliente_id, m]));
  const lista = clientes.map((c) => {
    const m = filas.get(c.cliente_id);
    const partes = json_(m && m.partes, {});
    const listas = PARTES.filter(([k]) => esVerdadero_(partes[k])).length;
    return { cliente_id: c.cliente_id, nombre: c.nombre, rut: c.rut || '', partes: PARTES.reduce((o, [k]) => { o[k] = esVerdadero_(partes[k]); return o; }, {}),
      listas, completo: listas === PARTES.length, encargado_email: (m && correo_(m.encargado_email)) || '', nota: (m && m.nota) || '' };
  });
  return { clientes: lista, total: lista.length, completos: lista.filter((c) => c.completo).length, en_curso: lista.filter((c) => c.listas > 0 && !c.completo).length };
}

// --- Plataformas ---------------------------------------------------------------------------------
function guardarPlataforma(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.puede || !a.puede.plataformas) return prohibido_('Las plataformas las crean y ordenan las jefaturas.');
  sembrar_(db);
  data = data || {};
  const actual = data.plataforma_id ? plataforma_(db, data.plataforma_id) : null;
  if (data.plataforma_id && !actual) return invalido_('Esa plataforma ya no existe.');
  const nombre = texto_(data.nombre, 80);
  if (!nombre && !data.borrar && !actual) return invalido_('Escribe el nombre de la plataforma.');
  const jefaturas = data.jefaturas === undefined ? undefined
    : [...new Set((Array.isArray(data.jefaturas) ? data.jefaturas : String(data.jefaturas).split(/[\s,;]+/)).map(correo_).filter((x) => x.indexOf('@') > 0))];
  const ahora = ahora_();
  if (actual) {
    if (data.borrar) {
      actualizarFilaPorId_(db, 'DP_PLATAFORMAS', 'plataforma_id', actual.plataforma_id, { activo: 'FALSE', actualizado_en: ahora, actualizado_por: a.email });
      hist_(db, a, actual.plataforma_id, 'BORRADA', actual.nombre);
      return { ok: true };
    }
    const cambios = { actualizado_en: ahora, actualizado_por: a.email };
    if (nombre) cambios.nombre = nombre;
    ['descripcion', 'turno', 'responsable'].forEach((k) => { if (data[k] !== undefined) cambios[k] = texto_(data[k], k === 'descripcion' ? 500 : 120); });
    if (data.orden !== undefined && data.orden !== '') cambios.orden = Number(data.orden) || actual.orden;
    if (jefaturas !== undefined) cambios.jefaturas = JSON.stringify(jefaturas);
    if (data.metas !== undefined) {
      const pedidas = json_(data.metas, {}) || {};
      const mal = Object.keys(pedidas).filter((k) => pedidas[k] && !fecha_(pedidas[k]));
      if (mal.length) return invalido_('Revisa las fechas meta.');
      cambios.metas = JSON.stringify(metas_(pedidas));
    }
    actualizarFilaPorId_(db, 'DP_PLATAFORMAS', 'plataforma_id', actual.plataforma_id, cambios);
    sumarJefaturas_(db, a, jefaturas, data.nombres);
    return { ok: true, plataforma_id: actual.plataforma_id };
  }
  let id = nombre.toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'PLAT';
  const ids = new Set(leer_(db, 'DP_PLATAFORMAS').map((p) => p.plataforma_id));
  if (ids.has(id)) { let n = 2; while (ids.has(id + n)) n++; id = id + n; }
  agregarFila_(db, 'DP_PLATAFORMAS', { plataforma_id: id, nombre, descripcion: texto_(data.descripcion, 500), turno: texto_(data.turno, 40) || 'Por fijar',
    orden: plataformas_(db).length + 1, responsable: texto_(data.responsable, 120), jefaturas: JSON.stringify(jefaturas || []), paso: 0, paso_en: '',
    activo: 'TRUE', creado_en: ahora, creado_por: a.email, actualizado_en: ahora, actualizado_por: a.email });
  hist_(db, a, id, 'CREADA', nombre);
  sumarJefaturas_(db, a, jefaturas, data.nombres);
  const pl = data.plantilla ? aplicarPlantilla_(db, a, id, nombre, texto_(data.responsable, 120), String(data.plantilla)) : {};
  if (pl.metas) actualizarFilaPorId_(db, 'DP_PLATAFORMAS', 'plataforma_id', id, { metas: JSON.stringify(pl.metas) });
  return { ok: true, plataforma_id: id, entregas: pl.entregas || 0, modulos: pl.modulos || 0 };
}
// Fase 2 (20-12): quien queda como jefatura de una plataforma entra al módulo con ese rol (si no
// estaba). A quien ya está en el equipo no se le cambia el rol.
function sumarJefaturas_(db, a, jefaturas, nombres) {
  if (!jefaturas || !jefaturas.length) return;
  const filas = leer_(db, 'PLAT_EQUIPO');
  jefaturas.forEach((email) => {
    const fila = filas.find((e) => correo_(e.usuario_email) === email);
    if (fila && esVerdadero_(fila.activo)) return;
    const nombre = texto_((nombres || {})[email], 120) || (fila && fila.nombre) || email;
    if (fila) actualizarFilaPorId_(db, 'PLAT_EQUIPO', 'equipo_id', fila.equipo_id, { activo: true, rol: 'JEFATURA', nombre });
    else agregarFila_(db, 'PLAT_EQUIPO', { equipo_id: id_('PE'), usuario_email: email, nombre, rol: 'JEFATURA', activo: true, creado_en: ahora_(), creado_por: a.email });
    hist_(db, a, '', 'ACCESO', email + ' · JEFATURA');
  });
}

/** La jefatura de la plataforma confirma un paso (o lo devuelve). */
function cambiarPaso(db, data, contexto) {
  const a = acceso_(db, contexto);
  sembrar_(db);
  const p = plataforma_(db, (data || {}).plataforma_id);
  if (!p) return invalido_('Elige la plataforma.');
  if (!esJefaturaDe_(a, p)) return prohibido_('El paso lo confirma la jefatura de la plataforma.');
  const paso = Number(data.paso);
  if (!Number.isInteger(paso) || paso < 0 || paso > 5) return invalido_('El paso va de 0 a 5.');
  actualizarFilaPorId_(db, 'DP_PLATAFORMAS', 'plataforma_id', p.plataforma_id, { paso, paso_en: ahora_(), actualizado_en: ahora_(), actualizado_por: a.email });
  hist_(db, a, p.plataforma_id, 'PASO', 'Paso ' + paso + (paso ? ': ' + PASOS[paso - 1][1] : ': no empieza'));
  return { ok: true, paso };
}

// --- Entregas de la jefatura ---------------------------------------------------------------------
function guardarEntrega(db, data, contexto) {
  const a = acceso_(db, contexto);
  sembrar_(db);
  data = data || {};
  const actual = data.entrega_id ? leer_(db, 'DP_ENTREGAS').filter(vivo_).find((e) => e.entrega_id === data.entrega_id) : null;
  if (data.entrega_id && !actual) return invalido_('Esa entrega ya no existe.');
  const p = plataforma_(db, actual ? actual.plataforma_id : data.plataforma_id);
  if (!p) return invalido_('Elige la plataforma.');
  const ahora = ahora_();
  // Recibir: la jefatura del departamento marca que llegó (o lo deshace).
  if (data.recibir !== undefined) {
    if (!a.puede || !a.puede.recibir) return prohibido_('La recibe la jefatura del departamento.');
    if (!actual) return invalido_('Elige la entrega.');
    const si = esVerdadero_(data.recibir);
    actualizarFilaPorId_(db, 'DP_ENTREGAS', 'entrega_id', actual.entrega_id, si
      ? { estado: 'RECIBIDA', recibida_en: ahora, recibida_por: a.email }
      : { estado: actual.subida_en ? 'SUBIDA' : 'PENDIENTE', recibida_en: '', recibida_por: '' });
    hist_(db, a, p.plataforma_id, si ? 'RECIBIDA' : 'NO_RECIBIDA', actual.titulo);
    return { ok: true };
  }
  if (!esJefaturaDe_(a, p)) return prohibido_('Las entregas las sube la jefatura de la plataforma.');
  if (actual && data.borrar) {
    actualizarFilaPorId_(db, 'DP_ENTREGAS', 'entrega_id', actual.entrega_id, { activo: 'FALSE' });
    return { ok: true };
  }
  const titulo = texto_(data.titulo, 200);
  if (!titulo && !actual) return invalido_('Escribe qué se entrega.');
  if (data.enlace && !enlace_(data.enlace)) return invalido_('El link debe empezar con http:// o https://.');
  const cambios = {};
  if (titulo) cambios.titulo = titulo;
  if (data.responsable !== undefined) cambios.responsable = texto_(data.responsable, 120);
  if (data.plazo !== undefined) cambios.plazo = fecha_(data.plazo);
  if (data.nota !== undefined) cambios.nota = texto_(data.nota, 1000);
  if (data.enlace !== undefined) {
    cambios.enlace = enlace_(data.enlace);
    if (cambios.enlace && (!actual || actual.estado !== 'RECIBIDA')) { cambios.estado = 'SUBIDA'; cambios.subida_en = ahora; cambios.subida_por = a.email; }
  }
  if (actual) {
    actualizarFilaPorId_(db, 'DP_ENTREGAS', 'entrega_id', actual.entrega_id, cambios);
    if (cambios.estado === 'SUBIDA') hist_(db, a, p.plataforma_id, 'SUBIDA', actual.titulo);
    return { ok: true, entrega_id: actual.entrega_id };
  }
  const orden = leer_(db, 'DP_ENTREGAS').filter((e) => e.plataforma_id === p.plataforma_id && vivo_(e)).length + 1;
  const fila = Object.assign({ entrega_id: id_('de'), plataforma_id: p.plataforma_id, titulo, responsable: '', plazo: '', enlace: '', nota: '', estado: 'PENDIENTE',
    orden, activo: 'TRUE', creado_en: ahora, creado_por: a.email }, cambios);
  agregarFila_(db, 'DP_ENTREGAS', fila);
  return { ok: true, entrega_id: fila.entrega_id };
}

// --- Ruta y habilitación --------------------------------------------------------------------------
function guardarModuloRuta(db, data, contexto) {
  const a = acceso_(db, contexto);
  sembrar_(db);
  data = data || {};
  const p = plataforma_(db, data.plataforma_id);
  if (!p) return invalido_('Elige la plataforma.');
  if (!esJefaturaDe_(a, p)) return prohibido_('La ruta la arma la jefatura de la plataforma.');
  const ahora = ahora_();
  let curso = cursoDe_(db, p.plataforma_id);
  if (!curso) {
    curso = { curso_id: id_('cur'), plataforma: p.plataforma_id, tipo: 'PLATAFORMA', titulo: 'Ruta ' + p.nombre, descripcion: '', orden: leer_(db, 'PLAT_CURSOS').length + 1,
      activo: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: a.email };
    agregarFila_(db, 'PLAT_CURSOS', curso);
  }
  const codigos = [...new Set((Array.isArray(data.codigos) ? data.codigos : String(data.codigos || '').split(/[\s,;]+/))
    .map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z0-9-]{2,20}$/.test(c)))].slice(0, 20);
  const m = data.modulo_id ? leer_(db, 'PLAT_CURSO_MODULOS').filter(vivo_).find((x) => x.modulo_id === data.modulo_id && x.curso_id === curso.curso_id) : null;
  if (data.modulo_id && !m) return invalido_('Ese módulo ya no existe.');
  if (m && data.borrar) {
    actualizarFilaPorId_(db, 'PLAT_CURSO_MODULOS', 'modulo_id', m.modulo_id, { activo: 'FALSE', actualizado_en: ahora, actualizado_por: a.email });
    return { ok: true };
  }
  const titulo = texto_(data.titulo, 160);
  if (!titulo) return invalido_('Escribe el nombre del módulo.');
  if (codigos.length) {
    const vigentes = new Set(leer_(db, 'BIBLIOTECA_MATERIAL').filter((x) => esVerdadero_(x.activa) && x.estado !== 'RETIRADO').map((x) => String(x.codigo).toUpperCase()));
    const malos = codigos.filter((c) => !vigentes.has(c));
    if (malos.length) return invalido_('No están en la Biblioteca: ' + malos.join(', ') + '.');
  }
  const tipo = data.tipo === 'PREPARACION' ? 'PREPARACION' : 'OBLIGATORIO';
  if (m) {
    actualizarFilaPorId_(db, 'PLAT_CURSO_MODULOS', 'modulo_id', m.modulo_id, { titulo, descripcion: texto_(data.descripcion, 1000), codigos: JSON.stringify(codigos), tipo,
      actualizado_en: ahora, actualizado_por: a.email });
    return { ok: true, modulo_id: m.modulo_id };
  }
  const orden = leer_(db, 'PLAT_CURSO_MODULOS').filter((x) => x.curso_id === curso.curso_id && vivo_(x)).length + 1;
  const fila = { modulo_id: id_('mod'), curso_id: curso.curso_id, orden, titulo, descripcion: texto_(data.descripcion, 1000), codigos: JSON.stringify(codigos), tipo,
    version: 1, vigente_desde: ahora, activo: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: a.email };
  agregarFila_(db, 'PLAT_CURSO_MODULOS', fila);
  return { ok: true, modulo_id: fila.modulo_id };
}

/** Una sesión técnica o práctica no tiene prueba: la jefatura del departamento o la de la plataforma la marca como hecha. */
function marcarModulo(db, data, contexto) {
  const a = acceso_(db, contexto);
  data = data || {};
  const p = plataforma_(db, data.plataforma_id);
  if (!p) return invalido_('Elige la plataforma.');
  if (!esJefaturaDe_(a, p)) return prohibido_('La marca la jefatura del departamento o la de la plataforma.');
  const email = correo_(data.usuario_email);
  if (!equipo_(db).some((e) => e.usuario_email === email)) return invalido_('Esa persona no está en el equipo.');
  const curso = cursoDe_(db, p.plataforma_id);
  const m = curso && leer_(db, 'PLAT_CURSO_MODULOS').filter(vivo_).find((x) => x.modulo_id === data.modulo_id && x.curso_id === curso.curso_id);
  if (!m) return invalido_('Ese módulo no es de la ruta.');
  const actual = leer_(db, 'DP_AVANCE').find((x) => x.modulo_id === m.modulo_id && correo_(x.usuario_email) === email);
  if (esVerdadero_(data.hecho) && !actual) agregarFila_(db, 'DP_AVANCE', { avance_id: id_('da'), plataforma_id: p.plataforma_id, modulo_id: m.modulo_id, usuario_email: email, fecha: ahora_(), por_email: a.email });
  if (!esVerdadero_(data.hecho) && actual) eliminarFilasPorId_(db, 'DP_AVANCE', 'avance_id', actual.avance_id);
  return { ok: true };
}

/** La jefatura de la plataforma confirma la habilitación cuando la ruta está completa. */
function habilitar(db, data, contexto) {
  const a = acceso_(db, contexto);
  data = data || {};
  const p = plataforma_(db, data.plataforma_id);
  if (!p) return invalido_('Elige la plataforma.');
  if (!esJefaturaDe_(a, p)) return prohibido_('La habilitación la confirma la jefatura de la plataforma.');
  const email = correo_(data.usuario_email);
  const persona = equipo_(db).find((e) => e.usuario_email === email);
  if (!persona) return invalido_('Esa persona no está en el equipo.');
  const nivel = data.nivel === 'FORMADORA' ? 'FORMADORA' : data.nivel === 'FORMACION' ? 'FORMACION' : 'HABILITADA';
  if (nivel !== 'FORMACION') {
    const ruta = rutaDe_(db, C_().cache_(db), p.plataforma_id, [persona], leer_(db, 'DP_AVANCE')).personas[0];
    if (!ruta.completa) return invalido_('Le faltan ' + (ruta.total - ruta.hechos) + ' módulo' + (ruta.total - ruta.hechos === 1 ? '' : 's') + ' de la ruta.');
  }
  const ahora = ahora_();
  const h = habilitaciones_(db).find((x) => correo_(x.usuario_email) === email && x.plataforma === p.plataforma_id);
  const cambios = { nivel, confirmado_por: a.email, actualizado_en: ahora, actualizado_por: a.email, declarado: 'FALSE' };
  if (nivel === 'HABILITADA') cambios.habilitada_en = ahora;
  if (nivel === 'FORMADORA') cambios.formadora_en = ahora;
  if (h) actualizarFilaPorId_(db, 'PLAT_HABILITACIONES', 'hab_id', h.hab_id, cambios);
  else agregarFila_(db, 'PLAT_HABILITACIONES', Object.assign({ hab_id: id_('hab'), usuario_email: email, nombre: persona.nombre, plataforma: p.plataforma_id,
    asignado_en: ahora, asignado_por: a.email, activo: 'TRUE' }, cambios));
  hist_(db, a, p.plataforma_id, 'NIVEL', persona.nombre + ': ' + nivel);
  return { ok: true, nivel };
}

// --- Procedimiento ---------------------------------------------------------------------------------
function guardarProcedimiento(db, data, contexto) {
  const a = acceso_(db, contexto);
  data = data || {};
  const actual = data.proc_id ? leer_(db, 'DP_PROCEDIMIENTOS').filter(vivo_).find((x) => x.proc_id === data.proc_id) : null;
  if (data.proc_id && !actual) return invalido_('Ese procedimiento ya no existe.');
  const p = plataforma_(db, actual ? actual.plataforma_id : data.plataforma_id);
  if (!p) return invalido_('Elige la plataforma.');
  const ahora = ahora_();
  if (data.aprobar !== undefined) {
    if (!esJefaturaDe_(a, p)) return prohibido_('Lo aprueba la jefatura de la plataforma.');
    const si = esVerdadero_(data.aprobar);
    actualizarFilaPorId_(db, 'DP_PROCEDIMIENTOS', 'proc_id', actual.proc_id, si
      ? { estado: 'APROBADO', aprobado_en: ahora, aprobado_por: a.email, actualizado_en: ahora, actualizado_por: a.email }
      : { estado: 'BORRADOR', aprobado_en: '', aprobado_por: '', actualizado_en: ahora, actualizado_por: a.email });
    hist_(db, a, p.plataforma_id, si ? 'PROC_APROBADO' : 'PROC_DEVUELTO', actual.titulo);
    return { ok: true };
  }
  if (!a.puede || !a.puede.procedimiento) return prohibido_('El procedimiento lo escribe el equipo del departamento.');
  if (actual && a.practicante && correo_(actual.autor_email) !== a.email) return prohibido_('Solo puedes editar lo que propusiste.');
  if (actual && data.borrar) {
    if (!esJefaturaDe_(a, p) && correo_(actual.autor_email) !== a.email) return prohibido_('No puedes borrarlo.');
    actualizarFilaPorId_(db, 'DP_PROCEDIMIENTOS', 'proc_id', actual.proc_id, { activo: 'FALSE', actualizado_en: ahora, actualizado_por: a.email });
    return { ok: true };
  }
  const titulo = texto_(data.titulo, 160);
  if (!titulo) return invalido_('Escribe el título.');
  const contenido = texto_(data.contenido, 20000);
  // Quien lo cambia lo deja propuesto: la jefatura lo vuelve a aprobar.
  const estado = esJefaturaDe_(a, p) ? 'APROBADO' : 'PROPUESTO';
  const cambios = { titulo, resumen: texto_(data.resumen, 300), contenido, estado, actualizado_en: ahora, actualizado_por: a.email,
    aprobado_en: estado === 'APROBADO' ? ahora : '', aprobado_por: estado === 'APROBADO' ? a.email : '' };
  if (actual) { actualizarFilaPorId_(db, 'DP_PROCEDIMIENTOS', 'proc_id', actual.proc_id, cambios); return { ok: true, proc_id: actual.proc_id, estado }; }
  const fila = Object.assign({ proc_id: id_('dp'), plataforma_id: p.plataforma_id, autor_email: a.email, activo: 'TRUE', creado_en: ahora }, cambios);
  agregarFila_(db, 'DP_PROCEDIMIENTOS', fila);
  return { ok: true, proc_id: fila.proc_id, estado };
}

// --- Tareas de hoy ----------------------------------------------------------------------------------
function guardarTarea(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const actual = data.tarea_id ? leer_(db, 'DP_TAREAS').filter(vivo_).find((t) => t.tarea_id === data.tarea_id) : null;
  if (data.tarea_id && !actual) return invalido_('Esa tarea ya no existe.');
  if (actual && data.hecha !== undefined) {
    if (!a.puede.tareas && !a.mios.has(correo_(actual.usuario_email))) return prohibido_('Solo quien la tiene la marca.');
    const si = esVerdadero_(data.hecha);
    actualizarFilaPorId_(db, 'DP_TAREAS', 'tarea_id', actual.tarea_id, { hecha: si ? 'TRUE' : 'FALSE', hecha_en: si ? ahora_() : '' });
    return { ok: true };
  }
  if (!a.puede.tareas) return prohibido_('Las tareas las asigna la jefatura del departamento.');
  if (actual && data.borrar) { actualizarFilaPorId_(db, 'DP_TAREAS', 'tarea_id', actual.tarea_id, { activo: 'FALSE' }); return { ok: true }; }
  const email = correo_(data.usuario_email || (actual && actual.usuario_email));
  if (!equipo_(db).some((e) => e.usuario_email === email)) return invalido_('Elige a quién va la tarea.');
  const titulo = texto_(data.titulo, 200);
  if (!titulo) return invalido_('Escribe la tarea.');
  const plat = data.plataforma_id ? plataforma_(db, data.plataforma_id) : null;
  const cambios = { usuario_email: email, titulo, fecha: fecha_(data.fecha) || hoy_(), plataforma_id: plat ? plat.plataforma_id : '' };
  if (actual) { actualizarFilaPorId_(db, 'DP_TAREAS', 'tarea_id', actual.tarea_id, cambios); return { ok: true, tarea_id: actual.tarea_id }; }
  const fila = Object.assign({ tarea_id: id_('dt'), hecha: 'FALSE', hecha_en: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email }, cambios);
  agregarFila_(db, 'DP_TAREAS', fila);
  return { ok: true, tarea_id: fila.tarea_id };
}

// --- Bitácora -----------------------------------------------------------------------------------------
function guardarBitacora(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const actual = data.bit_id ? leer_(db, 'DP_BITACORA').filter(vivo_).find((b) => b.bit_id === data.bit_id) : null;
  if (data.bit_id && !actual) return invalido_('Esa entrada ya no existe.');
  if (actual && (data.revisar !== undefined || data.comentario !== undefined) && !a.mios.has(correo_(actual.usuario_email))) {
    if (!a.puede.revisar) return prohibido_('La bitácora la revisa la jefatura del departamento.');
    actualizarFilaPorId_(db, 'DP_BITACORA', 'bit_id', actual.bit_id, { estado: 'REVISADA', comentario: texto_(data.comentario, 1000), revisada_en: ahora_(), revisada_por: a.email });
    return { ok: true };
  }
  if (!a.puede.bitacora) return prohibido_('La bitácora la escriben el equipo y su jefatura.');
  if (actual && !a.mios.has(correo_(actual.usuario_email))) return prohibido_('Solo puedes editar lo tuyo.');
  if (actual && data.borrar) { actualizarFilaPorId_(db, 'DP_BITACORA', 'bit_id', actual.bit_id, { activo: 'FALSE' }); return { ok: true }; }
  const txt = texto_(data.texto, 4000);
  if (txt.length < 10) return invalido_('Cuenta qué hiciste o aprendiste, paso a paso.');
  const plat = data.plataforma_id ? plataforma_(db, data.plataforma_id) : null;
  if (actual) {
    actualizarFilaPorId_(db, 'DP_BITACORA', 'bit_id', actual.bit_id, { texto: txt, plataforma_id: plat ? plat.plataforma_id : '', estado: 'PENDIENTE' });
    return { ok: true, bit_id: actual.bit_id };
  }
  const fila = { bit_id: id_('db'), usuario_email: a.email, fecha: fecha_(data.fecha) || hoy_(), plataforma_id: plat ? plat.plataforma_id : '', texto: txt,
    estado: a.depto ? 'REVISADA' : 'PENDIENTE', comentario: '', revisada_en: '', revisada_por: '', activo: 'TRUE', creado_en: ahora_() };
  agregarFila_(db, 'DP_BITACORA', fila);
  return { ok: true, bit_id: fila.bit_id };
}

// --- Nota de jefatura (30 %) -----------------------------------------------------------------------------
function guardarNota(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.puede || !a.puede.nota) return prohibido_('La nota de jefatura la pone la jefatura del departamento.');
  data = data || {};
  const email = correo_(data.usuario_email);
  if (!equipo_(db).some((e) => e.usuario_email === email)) return invalido_('Esa persona no está en el equipo.');
  if (a.mios.has(email)) return invalido_('No puedes ponerte nota a ti misma.');
  const n = Number(String(data.nota).replace(',', '.'));
  if (!isFinite(n) || n < 1 || n > 7) return invalido_('La nota va de 1,0 a 7,0.');
  agregarFila_(db, 'DP_NOTAS', { nota_id: id_('dn'), usuario_email: email, nota: Math.round(n * 10) / 10, comentario: texto_(data.comentario, 1000), fecha: ahora_(), por_email: a.email });
  return { ok: true };
}

// --- Observaciones de práctica (fase 2, 20-12) ---------------------------------------------------------
// Lo que las jefaturas anotan de cada persona: queda en su ficha con fecha y autor. Las escriben la
// jefatura del departamento y las jefaturas de plataforma; Dirección las lee; la practicante no.
function guardarObservacion(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve || !(a.depto || a.jefatura_plat)) return prohibido_('Las observaciones las escriben las jefaturas.');
  data = data || {};
  if (data.obs_id) {
    const o = leer_(db, 'DP_OBSERVACIONES').find((x) => x.obs_id === data.obs_id && esVerdadero_(x.activo));
    if (!o) return invalido_('Esa observación ya no está.');
    if (!a.depto && !a.mios.has(correo_(o.por_email))) return prohibido_('Solo quien la escribió o la jefatura del departamento puede borrarla.');
    actualizarFilaPorId_(db, 'DP_OBSERVACIONES', 'obs_id', o.obs_id, { activo: 'FALSE' });
    return { ok: true };
  }
  const email = correo_(data.usuario_email);
  if (!equipo_(db).some((e) => e.usuario_email === email && e.rol !== 'JEFATURA')) return invalido_('Esa persona no está en el equipo.');
  if (a.mios.has(email)) return invalido_('No puedes escribir observaciones sobre ti misma.');
  const txt = texto_(data.texto, 1000);
  if (!txt) return invalido_('Escribe la observación.');
  const fila = { obs_id: id_('do'), usuario_email: email, texto: txt, fecha: ahora_(), por_email: a.email, activo: 'TRUE' };
  agregarFila_(db, 'DP_OBSERVACIONES', fila);
  return { ok: true, obs_id: fila.obs_id };
}

// --- Acceso al módulo ------------------------------------------------------------------------------------
function guardarMiembro(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.puede || !a.puede.acceso) return prohibido_('El acceso lo da la jefatura del departamento.');
  data = data || {};
  const email = correo_(data.usuario_email);
  if (!email || email.indexOf('@') === -1) return invalido_('Escribe el correo de la persona (el de su cuenta de SIGSO).');
  const rol = ROLES.some((r) => r[0] === data.rol) ? data.rol : 'PRACTICANTE';
  const actual = leer_(db, 'PLAT_EQUIPO').find((e) => correo_(e.usuario_email) === email);
  if (a.mios.has(email) && data.activo !== undefined && !esVerdadero_(data.activo)) return invalido_('No puedes quitarte el acceso a ti misma.');
  const activo = data.activo === undefined ? true : esVerdadero_(data.activo);
  if (actual) {
    actualizarFilaPorId_(db, 'PLAT_EQUIPO', 'equipo_id', actual.equipo_id, { nombre: texto_(data.nombre, 120) || actual.nombre, rol, activo });
  } else {
    if (!activo) return { ok: true };
    agregarFila_(db, 'PLAT_EQUIPO', { equipo_id: id_('PE'), usuario_email: email, nombre: texto_(data.nombre, 120) || email, rol, activo: true, creado_en: ahora_(), creado_por: a.email });
  }
  hist_(db, a, '', activo ? 'ACCESO' : 'SIN_ACCESO', email + ' · ' + rol);
  return { ok: true };
}

// --- Migración al GDE nuevo ---------------------------------------------------------------------------------
function guardarMigracion(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.puede || !a.puede.migracion) return prohibido_('La migración la lleva el equipo del departamento.');
  data = data || {};
  let clientes = [];
  try { clientes = P_().clientesPublicos_(db); } catch (err) { clientes = []; }
  const c = clientes.find((x) => x.cliente_id === data.cliente_id);
  if (!c) return invalido_('Ese cliente no está en la lista.');
  const actual = leer_(db, 'DP_MIGRACION').find((m) => m.cliente_id === c.cliente_id);
  const partes = json_(actual && actual.partes, {});
  if (data.parte !== undefined) {
    if (!PARTES.some(([k]) => k === data.parte)) return invalido_('Esa parte no existe.');
    if (data.parte === 'trabajadores' && (MT_().controlada_(db, c.cliente_id) || require('./encargos').controlada_(db, c.cliente_id))) return invalido_('«Trabajadores» se marca solo al cerrar la empresa en Encargos.');
    partes[data.parte] = esVerdadero_(data.lista);
  }
  const cambios = { partes: JSON.stringify(partes), actualizado_en: ahora_(), actualizado_por: a.email };
  if (data.encargado_email !== undefined) cambios.encargado_email = correo_(data.encargado_email);
  if (data.nota !== undefined) cambios.nota = texto_(data.nota, 500);
  if (actual) actualizarFilaPorId_(db, 'DP_MIGRACION', 'mig_id', actual.mig_id, cambios);
  else agregarFila_(db, 'DP_MIGRACION', Object.assign({ mig_id: id_('dm'), cliente_id: c.cliente_id, encargado_email: '', nota: '' }, cambios));
  return { ok: true, completo: PARTES.every(([k]) => esVerdadero_(partes[k])) };
}

/** Para el menú: ¿esta cuenta ve el módulo? */
function veDepto_(db, contexto) { try { return acceso_(db, contexto).ve || MT_().ve_(db, contexto); } catch (err) { return false; } }

/** Sin contar a quien solo está en el control de trabajadores, que tiene su propia entrada en el menú. */
function veDeptoPropio_(db, contexto) { try { return !!acceso_(db, contexto).ve; } catch (err) { return false; } }

module.exports = {
  getDepto, guardarPlataforma, cambiarPaso, guardarEntrega, guardarModuloRuta, marcarModulo, habilitar,
  guardarProcedimiento, guardarTarea, guardarBitacora, guardarNota, guardarMiembro, guardarMigracion,
  guardarObservacion, getMiRuta,
  veDepto_, veDeptoPropio_, acceso_, notaDePct_, sembrar_, PASOS, PARTES,
  _fijarReloj: (f) => { reloj_ = f || (() => Date.now()); }
};
