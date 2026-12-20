'use strict';
/**
 * bibliotecaRevision.js — U2 «Filtro de aprobación» (propuesta «Uso de SIGSO y videos
 * validados», aprobada por el dueño 17-12-2026, todas A).
 *
 * Regla de aprobación (acordada 19-12, fase 3 20-12): aprueba la JEFATURA DE LA PLATAFORMA (los
 * revisores de esa empresa; basta una) + LISSETH O CAMILA (los revisores de «todos los videos»;
 * basta una). Un revisor sumado a una revisión puntual debe aprobar él mismo. Una observación de
 * cualquiera lo devuelve. Las revisiones abiertas antes de esta regla siguen con «todos aprueban».
 *
 * Cada video NUEVO y cada VERSIÓN nueva pasa por revisión antes de quedar para todos:
 *
 *   1. Se sube: quien administra la Biblioteca lo registra como siempre. Si hay revisores
 *      configurados, queda «En revisión» (BIBLIOTECA_MATERIAL.revision): solo lo ven quien
 *      administra y sus revisores. Una versión nueva no se aplica todavía: la gente sigue
 *      viendo la anterior (D10).
 *   2. Revisan: cada revisor recibe un aviso y lo tiene en Mi trabajo con plazo de 2 días
 *      hábiles. Comenta con el minuto del video.
 *   3. Deciden: todos deben aprobar (D7); una observación lo devuelve a quien lo subió, que
 *      corrige y lo reenvía (ronda nueva: todos vuelven a aprobar). Los comentarios quedan.
 *   4. Publicado: con todas las aprobaciones pasa a disponible, se avisa y entra al contador.
 *
 * Revisores (D6): lista fija en Configuración › Revisión de videos (para todos los videos o
 * para una empresa), y se pueden sumar más a una revisión puntual. Quien sube no se revisa a
 * sí mismo. Sin revisores configurados no hay filtro: se publica como antes.
 * Si un revisor no responde: recordatorio diario desde el plazo, y ADM (o super admin) puede
 * aprobar en su lugar; queda escrito quién lo hizo (en_lugar_de).
 * Los 79 videos de antes quedan aprobados tal como están (D8): el filtro corre desde ahora.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const PLAZO_DIAS_HABILES = 2;
const ABIERTAS = ['EN_REVISION', 'OBSERVADO'];
const MINUTO_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;

function B() { return require('./biblioteca'); }
function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function lista_(v) {
  if (Array.isArray(v)) return v.map(correo_).filter(Boolean);
  try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p.map(correo_).filter(Boolean) : []; } catch (e) { return []; }
}
function misCorreos_(ctx) { return [...new Set([].concat((ctx && ctx.emails) || [], (ctx && ctx.email) || []).map(correo_).filter(Boolean))]; }
function esAdm_(ctx) { return !!ctx && (ctx.super_admin === true || ctx.rol === 'ADM'); }
function sinSesion_() { return { _forbidden: true, message: 'Ingresa a SIGSO para revisar videos.' }; }

// --- Días (hora de Chile) --------------------------------------------------------------
function diaChile_(fecha) {
  const d = fecha instanceof Date ? fecha : new Date(fecha || Date.now());
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function feriados_(db) { try { return new Set(require('./cumplimiento').obtenerFeriados(db).map((f) => String(f).slice(0, 10))); } catch (e) { return new Set(); } }
function esHabil_(dia, feriados) {
  const dow = new Date(dia + 'T12:00:00Z').getUTCDay();
  return dow !== 0 && dow !== 6 && !feriados.has(dia);
}
function sumarDia_(dia, n) { const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** El 2.º día hábil después del día en que se envió a revisión (aaaa-mm-dd). */
function plazoDesde_(desde, feriados) {
  let dia = diaChile_(desde), faltan = PLAZO_DIAS_HABILES;
  while (faltan > 0) { dia = sumarDia_(dia, 1); if (esHabil_(dia, feriados)) faltan--; }
  return dia;
}

// --- Personas ----------------------------------------------------------------------------
function cuentasActivas_(db) {
  const fichas = new Map(leer_(db, 'SGC_PERSONAS').filter((p) => verdadero_(p.activa)).map((p) => [correo_(p.usuario_email), p]));
  return leer_(db, 'CUENTAS_PORTAL').filter((c) => verdadero_(c.activo)).map((c) => {
    let l = c.emails;
    if (typeof l === 'string') { try { l = JSON.parse(l); } catch (e) { l = l.split(/[,;\s]+/); } }
    const correos = [...new Set((Array.isArray(l) ? l : []).map(correo_).filter((x) => x.indexOf('@') !== -1))];
    const email = correos[0] || correo_(c.usuario);
    const ficha = correos.map((x) => fichas.get(x)).find(Boolean);
    return { email, correos, nombre: (ficha && ficha.nombre) || c.nombre || c.usuario || email, cargo: (ficha && ficha.cargo) || c.cargo || '',
      rol: c.rol, super_admin: verdadero_(c.super_admin) };
  }).filter((p) => p.email);
}
function nombres_(db) {
  const m = new Map();
  cuentasActivas_(db).forEach((p) => p.correos.concat([p.email]).forEach((c) => m.set(c, p.nombre)));
  return m;
}
// El nombre de quien actúa: el de la sesión o, si no viene, el de su cuenta.
function quien_(db, ctx) {
  if (texto_(ctx && ctx.nombre, 120)) return texto_(ctx.nombre, 120);
  const n = nombres_(db);
  return misCorreos_(ctx).map((c) => n.get(c)).find(Boolean) || correo_(ctx && ctx.email);
}

// --- Revisores configurados (D6) ---------------------------------------------------------
function revisoresConfig_(db) { return leer_(db, 'BIBLIOTECA_REVISORES').filter((r) => verdadero_(r.activo)); }
/** Quiénes revisan un video de esta empresa: los de todos los videos + los de su empresa + los sumados, sin quien lo subió. */
function revisoresPara_(db, empresa, subidoPor, extras) {
  const mios = new Set(subidoPor);
  const l = revisoresConfig_(db).filter((r) => !r.empresa || r.empresa === empresa).map((r) => correo_(r.usuario_email))
    .concat(lista_(extras));
  return [...new Set(l)].filter((c) => c && !mios.has(c));
}
function hayFiltro_(db) { return revisoresConfig_(db).length > 0; }
/** El grupo de cada revisor: PLATAFORMA (jefatura de esa empresa), GENERAL (todos los videos) o EXTRA (sumado). */
function gruposPara_(db, empresa, revisores, extras) {
  const conf = revisoresConfig_(db);
  const plat = new Set(conf.filter((r) => r.empresa && r.empresa === empresa).map((r) => correo_(r.usuario_email)));
  const gen = new Set(conf.filter((r) => !r.empresa).map((r) => correo_(r.usuario_email)));
  const g = {};
  revisores.forEach((c) => { g[c] = plat.has(c) ? 'PLATAFORMA' : gen.has(c) ? 'GENERAL' : 'EXTRA'; });
  lista_(extras).forEach((c) => { if (g[c] && !plat.has(c) && !gen.has(c)) g[c] = 'EXTRA'; });
  return g;
}
function gruposDe_(rev) {
  try { const g = JSON.parse(rev.grupos || '{}'); return g && typeof g === 'object' && !Array.isArray(g) ? g : {}; } catch (e) { return {}; }
}
/** ¿Ya está aprobada? Cada estado es APROBADO o NO_HACE_FALTA (otro de su grupo ya aprobó). */
function completa_(estados) { return estados.length > 0 && estados.every((x) => x.estado === 'APROBADO' || x.estado === 'NO_HACE_FALTA'); }

function revisiones_(db) { return leer_(db, 'BIBLIOTECA_REVISIONES'); }
function notas_(db) { return leer_(db, 'BIBLIOTECA_REVISION_NOTAS'); }
function abiertas_(db) { return revisiones_(db).filter((r) => ABIERTAS.indexOf(r.estado) !== -1); }
function buscar_(db, id) { const x = texto_(id, 80); return revisiones_(db).find((r) => r.revision_id === x) || null; }

/** Cómo va la ronda actual: quién aprobó, quién observó y quién falta. */
function ronda_(rev, notas) {
  const ronda = Number(rev.ronda) || 1;
  const decisiones = {};
  notas.filter((n) => n.revision_id === rev.revision_id && (Number(n.ronda) || 1) === ronda)
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
    .forEach((n) => {
      if (n.tipo === 'APROBADO' || n.tipo === 'OBSERVADO') decisiones[correo_(n.usuario_email)] = n;
      if (n.tipo === 'APROBADO_ADM') decisiones[correo_(n.en_lugar_de)] = n;
    });
  const grupos = gruposDe_(rev);
  const estados = lista_(rev.revisores).map((email) => {
    const d = decisiones[email];
    return { email, grupo: grupos[email] || '', estado: d ? (d.tipo === 'OBSERVADO' ? 'OBSERVADO' : 'APROBADO') : 'PENDIENTE', por_adm: !!d && d.tipo === 'APROBADO_ADM',
      fecha: d ? d.fecha : '', quien: d && d.tipo === 'APROBADO_ADM' ? (d.persona_nombre || d.usuario_email) : '' };
  });
  // Regla por grupos: en PLATAFORMA y en GENERAL basta una aprobación; al resto del grupo ya no le hace falta.
  ['PLATAFORMA', 'GENERAL'].forEach((g) => {
    if (estados.some((x) => x.grupo === g && x.estado === 'APROBADO')) estados.forEach((x) => { if (x.grupo === g && x.estado === 'PENDIENTE') x.estado = 'NO_HACE_FALTA'; });
  });
  return estados;
}

function nota_(db, rev, ctx, tipo, extra) {
  const fila = Object.assign({
    nota_id: crypto.randomUUID(), revision_id: rev.revision_id, material_id: rev.material_id, ronda: Number(rev.ronda) || 1,
    usuario_email: correo_(ctx.email), persona_nombre: quien_(db, ctx), tipo,
    minuto: '', texto: '', en_lugar_de: '', fecha: new Date().toISOString()
  }, extra || {});
  agregarFila_(db, 'BIBLIOTECA_REVISION_NOTAS', fila);
  return fila;
}
function avisar_(db, destinatarios, titulo, mensaje, accion) {
  const vistos = new Set();
  const items = (destinatarios || []).map(correo_).filter((d) => d && !vistos.has(d) && vistos.add(d))
    .map((d) => ({ destinatario: d, tipo: 'BIBLIOTECA_REVISION', titulo, mensaje: mensaje || '', modulo_id: 'biblioteca', texto_accion: accion || 'Abrir', vidaHoras: 24 * 7 }));
  if (!items.length) return;
  try { require('./notificacionesApp').encolarLote(db, items); } catch (e) { /* sin campana: la revisión sigue */ }
}
function nombreVideo_(rev) { return '«' + (rev.titulo || rev.codigo) + '»' + (rev.tipo === 'VERSION' ? ' (versión ' + rev.version_numero + ')' : ''); }

// --- Inicio (desde biblioteca.js) ---------------------------------------------------------
/**
 * ¿Este video (o esta versión) pasa por revisión? Si hay revisores para él, crea la revisión,
 * avisa y devuelve { revision_id, revisores: [nombres] }. Si no, null (se publica como antes).
 * opciones: { tipo: 'NUEVO'|'VERSION', version: {numero, fecha, duracion, cambios}, link_revision, extras }
 */
function iniciar_(db, material, opciones, ctx) {
  const o = opciones || {};
  const revisores = revisoresPara_(db, material.empresa, misCorreos_(ctx), o.extras);
  if (!revisores.length) return null;
  const ahora = new Date().toISOString();
  const rev = {
    revision_id: crypto.randomUUID(), material_id: material.material_id, codigo: material.codigo, titulo: material.titulo || '',
    empresa: material.empresa || '', tipo: o.tipo === 'VERSION' ? 'VERSION' : 'NUEVO',
    version_numero: o.version ? Number(o.version.numero) || '' : '', datos_version: o.version ? JSON.stringify(o.version) : '',
    link_revision: o.link_revision || '', estado: 'EN_REVISION', revisores, ronda: 1,
    subido_por: correo_(ctx.email), subido_nombre: quien_(db, ctx),
    creado_en: ahora, enviado_en: ahora, plazo: plazoDesde_(ahora, feriados_(db)), cerrado_en: '', cerrado_por: '', recordado_en: ''
  };
  rev.grupos = JSON.stringify(gruposPara_(db, material.empresa, revisores, o.extras));
  agregarFila_(db, 'BIBLIOTECA_REVISIONES', rev);
  if (rev.tipo === 'NUEVO') actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', material.material_id, { revision: 'EN_REVISION' });
  avisar_(db, revisores, 'Video por revisar: ' + nombreVideo_(rev),
    rev.subido_nombre + ' lo subió. Revísalo antes del ' + fechaCorta_(rev.plazo) + ': apruébalo u obsérvalo en Biblioteca › Por revisar.', 'Revisar');
  const nombres = nombres_(db);
  return { revision_id: rev.revision_id, revisores: revisores.map((c) => nombres.get(c) || c), plazo: rev.plazo };
}
function fechaCorta_(dia) { const p = String(dia || '').split('-'); return p.length === 3 ? p[2] + '-' + p[1] : String(dia || ''); }

// --- Lo que ve cada uno (para getBiblioteca) --------------------------------------------------
/**
 * Para la persona de la sesión: si hay filtro, si revisa, cuántas tiene pendientes, y qué
 * materiales en revisión puede ver (revisor o quien lo subió). administra: ve todo.
 */
function estadoPara_(db, ctx, administra) {
  const mios = new Set(misCorreos_(ctx));
  const notas = notas_(db);
  const abiertas = abiertas_(db);
  const veo = new Set(), version = new Map();
  let pendientes = 0, observadas = 0;
  abiertas.forEach((r) => {
    const soyRev = lista_(r.revisores).some((c) => mios.has(c));
    const subi = mios.has(correo_(r.subido_por));
    if (administra || soyRev || subi) {
      veo.add(r.material_id);
      if (r.tipo === 'VERSION') version.set(r.material_id, { estado: r.estado, numero: r.version_numero });
    }
    if (soyRev && r.estado === 'EN_REVISION' && ronda_(r, notas).some((x) => mios.has(x.email) && x.estado === 'PENDIENTE')) pendientes++;
    if (subi && r.estado === 'OBSERVADO') observadas++;
  });
  const soyRevisor = revisoresConfig_(db).some((r) => mios.has(correo_(r.usuario_email))) || abiertas.some((r) => lista_(r.revisores).some((c) => mios.has(c)));
  return { activa: hayFiltro_(db), soy_revisor: soyRevisor, pendientes, observadas, abiertas: abiertas.length, veo, version };
}

// --- Por revisar (pantalla) -------------------------------------------------------------------
function puedeVerRevision_(rev, mios, administra) {
  return administra || mios.has(correo_(rev.subido_por)) || lista_(rev.revisores).some((c) => mios.has(c));
}
/** Las revisiones abiertas y las cerradas de los últimos 30 días que la persona puede ver. */
function listar(db, data, ctx) {
  if (!ctx || !ctx.email) return sinSesion_();
  const administra = B().administra_(db, ctx);
  const adm = esAdm_(ctx);
  const mios = new Set(misCorreos_(ctx));
  const notas = notas_(db);
  const nombres = nombres_(db);
  const mats = new Map(leer_(db, 'BIBLIOTECA_MATERIAL').map((m) => [m.material_id, m]));
  const desde = Date.now() - 30 * 86400000;
  const hoy = diaChile_(new Date());
  const filas = revisiones_(db).filter((r) => puedeVerRevision_(r, mios, administra))
    .filter((r) => ABIERTAS.indexOf(r.estado) !== -1 || Date.parse(r.cerrado_en || r.creado_en) >= desde)
    .map((r) => {
      const m = mats.get(r.material_id) || {};
      const estados = ronda_(r, notas).map((x) => Object.assign(x, { nombre: nombres.get(x.email) || x.email }));
      const yoRev = estados.find((x) => mios.has(x.email));
      const abierta = ABIERTAS.indexOf(r.estado) !== -1;
      let datosVersion = null;
      try { datosVersion = r.datos_version ? JSON.parse(r.datos_version) : null; } catch (e) { datosVersion = null; }
      const link = r.link_revision || m.link || '';
      return {
        revision_id: r.revision_id, material_id: r.material_id, codigo: r.codigo, titulo: m.titulo || r.titulo, empresa: m.empresa || r.empresa,
        tipo: r.tipo, version_numero: r.version_numero, version: datosVersion, estado: r.estado, ronda: Number(r.ronda) || 1,
        subido_por: nombres.get(correo_(r.subido_por)) || r.subido_nombre || r.subido_por, subi: mios.has(correo_(r.subido_por)), enviado_en: r.enviado_en, creado_en: r.creado_en,
        plazo: r.plazo, vencida: abierta && r.estado === 'EN_REVISION' && hoy > r.plazo, cerrado_en: r.cerrado_en, cerrado_por: r.cerrado_por,
        duracion: (datosVersion && datosVersion.duracion) || m.duracion || '', link, link_nuevo: !!r.link_revision,
        vista_previa: B().vistaPrevia_(link), resumen: m.resumen || '',
        revisores: estados,
        notas: notas.filter((n) => n.revision_id === r.revision_id).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
          .map((n) => ({ tipo: n.tipo, ronda: Number(n.ronda) || 1, persona: nombres.get(correo_(n.usuario_email)) || n.persona_nombre || n.usuario_email, minuto: n.minuto || '', texto: n.texto || '',
            en_lugar_de: n.en_lugar_de ? (nombres.get(correo_(n.en_lugar_de)) || n.en_lugar_de) : '', fecha: n.fecha })),
        puedo: {
          decidir: abierta && r.estado === 'EN_REVISION' && !!yoRev && yoRev.estado === 'PENDIENTE',
          comentar: abierta,
          reenviar: r.estado === 'OBSERVADO' && (administra || mios.has(correo_(r.subido_por))),
          aprobar_en_lugar: abierta && r.estado === 'EN_REVISION' && adm,
          sumar: abierta && administra,
          descartar: abierta && administra
        }
      };
    })
    .sort((a, b) => (ABIERTAS.indexOf(b.estado) !== -1) - (ABIERTAS.indexOf(a.estado) !== -1) ||
      (b.puedo.decidir - a.puedo.decidir) || String(b.enviado_en).localeCompare(String(a.enviado_en)));
  const salida = { revisiones: filas, activa: hayFiltro_(db), plazo_dias: PLAZO_DIAS_HABILES };
  if (administra) salida.personas = cuentasActivas_(db).map((p) => ({ email: p.email, nombre: p.nombre, cargo: p.cargo })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return salida;
}

function abierta_(db, data, ctx) {
  if (!ctx || !ctx.email) return { error: sinSesion_() };
  const rev = buscar_(db, data && data.revision_id);
  if (!rev) return { error: { _validationError: true, message: 'Esa revisión ya no existe.' } };
  const mios = new Set(misCorreos_(ctx));
  const administra = B().administra_(db, ctx);
  if (!puedeVerRevision_(rev, mios, administra)) return { error: { _forbidden: true, message: 'Esta revisión no es tuya.' } };
  return { rev, mios, administra };
}
function minuto_(v) {
  const s = texto_(v, 8).replace(/\./g, ':');
  if (!s) return '';
  return MINUTO_RE.test(s) ? s : null;
}

/** Comentar (con el minuto, opcional). Revisores, quien subió y quien administra. */
function comentar(db, data, ctx) {
  const a = abierta_(db, data, ctx);
  if (a.error) return a.error;
  const { rev, mios } = a;
  if (ABIERTAS.indexOf(rev.estado) === -1) return { _validationError: true, message: 'Esta revisión ya terminó.' };
  const texto = texto_(data && data.texto, 1000);
  if (!texto) return { _validationError: true, message: 'Escribe el comentario.', fields: { texto: 'requerido' } };
  const minuto = minuto_(data && data.minuto);
  if (minuto === null) return { _validationError: true, message: 'El minuto va como 0:45 o 1:20.', fields: { minuto: 'formato' } };
  const n = nota_(db, rev, ctx, 'COMENTARIO', { minuto, texto });
  // Quien subió se entera de lo que comentan; los revisores, de lo que contesta quien subió.
  const otros = mios.has(correo_(rev.subido_por)) ? lista_(rev.revisores) : [rev.subido_por];
  avisar_(db, otros.filter((c) => !mios.has(correo_(c))), 'Comentario en ' + nombreVideo_(rev), n.persona_nombre + (minuto ? ' (en ' + minuto + ')' : '') + ': ' + texto.slice(0, 160), 'Ver');
  return { comentado: true };
}

/**
 * Aprobar u observar.
 *   { revision_id, decision: 'APROBAR'|'OBSERVAR', texto, minuto }
 *   { revision_id, decision: 'APROBAR', en_lugar_de: correo }  ← solo ADM / super admin
 */
function decidir(db, data, ctx) {
  const a = abierta_(db, data, ctx);
  if (a.error) return a.error;
  const { rev, mios } = a;
  if (rev.estado !== 'EN_REVISION') return { _validationError: true, message: rev.estado === 'OBSERVADO' ? 'Está observado: espera que lo corrijan y lo reenvíen.' : 'Esta revisión ya terminó.' };
  const decision = data && data.decision === 'OBSERVAR' ? 'OBSERVAR' : data && data.decision === 'APROBAR' ? 'APROBAR' : '';
  if (!decision) return { _validationError: true, message: 'Elige aprobar u observar.' };
  const estados = ronda_(rev, notas_(db));
  const texto = texto_(data && data.texto, 1000);
  const minuto = minuto_(data && data.minuto);
  if (minuto === null) return { _validationError: true, message: 'El minuto va como 0:45 o 1:20.', fields: { minuto: 'formato' } };
  const enLugar = correo_(data && data.en_lugar_de);
  if (enLugar) {
    if (!esAdm_(ctx)) return { _forbidden: true, message: 'Solo un administrador aprueba en lugar de un revisor.' };
    if (decision !== 'APROBAR') return { _validationError: true, message: 'En lugar de otro solo se puede aprobar.' };
    const x = estados.find((e) => e.email === enLugar);
    if (!x || x.estado !== 'PENDIENTE') return { _validationError: true, message: x && x.estado === 'NO_HACE_FALTA' ? 'Ya aprobó otra persona de su grupo.' : 'Esa persona ya decidió o no revisa este video.' };
    nota_(db, rev, ctx, 'APROBADO_ADM', { texto, en_lugar_de: enLugar });
  } else {
    const yo = estados.find((e) => mios.has(e.email));
    if (!yo) return { _forbidden: true, message: 'No eres revisor de este video.' };
    if (yo.estado === 'NO_HACE_FALTA') return { _validationError: true, message: 'Ya lo aprobó otra persona de tu grupo: tu aprobación no hace falta. Si ves un problema, coméntalo.' };
    if (yo.estado !== 'PENDIENTE') return { _validationError: true, message: 'Ya decidiste en esta ronda.' };
    if (decision === 'OBSERVAR' && !texto) return { _validationError: true, message: 'Cuenta qué hay que corregir (y en qué minuto, si aplica).', fields: { texto: 'requerido' } };
    nota_(db, rev, ctx, decision === 'APROBAR' ? 'APROBADO' : 'OBSERVADO', { texto, minuto, usuario_email: yo.email });
  }
  if (decision === 'OBSERVAR') {
    actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', rev.revision_id, { estado: 'OBSERVADO' });
    if (rev.tipo === 'NUEVO') actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', rev.material_id, { revision: 'OBSERVADO' });
    avisar_(db, [rev.subido_por], 'Observaron ' + nombreVideo_(rev),
      quien_(db, ctx) + (minuto ? ' (en ' + minuto + ')' : '') + ': ' + texto.slice(0, 200) + ' — Corrígelo y reenvíalo desde Por revisar.', 'Corregir');
    return { estado: 'OBSERVADO' };
  }
  const despues = ronda_(buscar_(db, rev.revision_id), notas_(db));
  if (completa_(despues)) return Object.assign({ estado: 'APROBADO' }, publicar_(db, rev, ctx));
  return { estado: 'EN_REVISION', faltan: despues.filter((x) => x.estado === 'PENDIENTE').length };
}

/** Todos aprobaron: el video (o la versión) queda para todos y se avisa. */
function publicar_(db, rev, ctx) {
  const ahora = new Date().toISOString();
  actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', rev.revision_id, { estado: 'APROBADO', cerrado_en: ahora, cerrado_por: correo_(ctx.email) });
  const m = leer_(db, 'BIBLIOTECA_MATERIAL').find((x) => x.material_id === rev.material_id);
  if (!m) return { publicado: false };
  let avisarA;
  if (rev.tipo === 'VERSION') {
    let v = {};
    try { v = JSON.parse(rev.datos_version || '{}'); } catch (e) { v = {}; }
    B().aplicarVersion_(db, m, v, rev.subido_por, rev.link_revision);
    // A quienes ya lo habían abierto o confirmado: hay una versión nueva que ver.
    const conVista = new Set(leer_(db, 'BIBLIOTECA_VISTAS').filter((x) => x.material_id === m.material_id).map((x) => correo_(x.usuario_email)));
    avisarA = cuentasActivas_(db).filter((p) => p.correos.concat([p.email]).some((c) => conVista.has(c))).map((p) => p.email);
    avisar_(db, avisarA, 'Versión nueva: ' + (m.titulo || m.codigo), 'Se aprobó la versión ' + v.numero + (v.cambios ? ': ' + String(v.cambios).slice(0, 160) : '') + '. Velo de nuevo y confirma con «Lo vi completo».', 'Ver');
  } else {
    // Publicado hoy: cuenta como «nuevo» desde la publicación, no desde que se subió.
    actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', m.material_id, { revision: '', creado_en: ahora });
    const miembros = leer_(db, 'CI_MIEMBROS');
    avisarA = cuentasActivas_(db).filter((p) => B().puedeVer_(m, B().perfil_(db, { emails: p.correos, email: p.email, rol: p.rol, super_admin: p.super_admin }, miembros))).map((p) => p.email);
    avisar_(db, avisarA, 'Video nuevo: ' + (m.titulo || m.codigo), 'Ya está en la Biblioteca. Míralo y confirma con «Lo vi completo».', 'Ver');
  }
  avisar_(db, [rev.subido_por].filter((c) => correo_(c) !== correo_(ctx.email)), 'Se publicó ' + nombreVideo_(rev), 'Se completaron las aprobaciones. Ya está disponible para todos.', 'Ver');
  return { publicado: true, avisados: (avisarA || []).length };
}

/** Quien subió (o quien administra) lo corrigió: vuelve a revisión, todos aprueban de nuevo. */
function reenviar(db, data, ctx) {
  const a = abierta_(db, data, ctx);
  if (a.error) return a.error;
  const { rev, mios, administra } = a;
  if (rev.estado !== 'OBSERVADO') return { _validationError: true, message: 'Solo se reenvía lo que está observado.' };
  if (!administra && !mios.has(correo_(rev.subido_por))) return { _forbidden: true, message: 'Lo reenvía quien lo subió o quien administra la Biblioteca.' };
  const texto = texto_(data && data.texto, 1000);
  const ahora = new Date().toISOString();
  const ronda = (Number(rev.ronda) || 1) + 1;
  const cambios = { estado: 'EN_REVISION', ronda, enviado_en: ahora, plazo: plazoDesde_(ahora, feriados_(db)), recordado_en: '' };
  const link = texto_(data && data.link, 400);
  if (link) {
    if (!/^https:\/\//i.test(link)) return { _validationError: true, message: 'El link debe empezar con https://', fields: { link: 'formato' } };
    cambios.link_revision = link;
  }
  actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', rev.revision_id, cambios);
  if (rev.tipo === 'NUEVO') actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', rev.material_id, { revision: 'EN_REVISION' });
  nota_(db, Object.assign({}, rev, { ronda }), ctx, 'REENVIADO', { texto: texto || 'Corregido y reenviado.' });
  avisar_(db, lista_(rev.revisores), 'Corregido, por revisar de nuevo: ' + nombreVideo_(rev),
    quien_(db, ctx) + ' lo corrigió' + (texto ? ': ' + texto.slice(0, 160) : '') + '. Revísalo antes del ' + fechaCorta_(cambios.plazo) + '.', 'Revisar');
  return { estado: 'EN_REVISION', ronda };
}

/** Sumar un revisor a esta revisión (quien administra). Revisa desde la ronda actual. */
function sumarRevisor(db, data, ctx) {
  const a = abierta_(db, data, ctx);
  if (a.error) return a.error;
  const { rev, administra } = a;
  if (!administra) return { _forbidden: true, message: 'Solo quien administra la Biblioteca suma revisores.' };
  if (ABIERTAS.indexOf(rev.estado) === -1) return { _validationError: true, message: 'Esta revisión ya terminó.' };
  const quien = correo_(data && data.email);
  const persona = cuentasActivas_(db).find((p) => p.email === quien || p.correos.indexOf(quien) !== -1);
  if (!persona) return { _validationError: true, message: 'Elige a una persona con cuenta activa.' };
  const revisores = lista_(rev.revisores);
  if (revisores.indexOf(persona.email) !== -1) return { _validationError: true, message: persona.nombre + ' ya revisa este video.' };
  if (correo_(rev.subido_por) === persona.email) return { _validationError: true, message: 'Quien lo subió no se revisa a sí mismo.' };
  revisores.push(persona.email);
  const cambios = { revisores };
  const grupos = gruposDe_(rev);
  if (Object.keys(grupos).length) { grupos[persona.email] = 'EXTRA'; cambios.grupos = JSON.stringify(grupos); }
  actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', rev.revision_id, cambios);
  nota_(db, rev, ctx, 'COMENTARIO', { texto: 'Sumó a ' + persona.nombre + ' como revisor.' });
  avisar_(db, [persona.email], 'Video por revisar: ' + nombreVideo_(rev), 'Te sumaron como revisor. Revísalo en Biblioteca › Por revisar.', 'Revisar');
  return { revisores: revisores.length };
}

/** Descartar (quien administra): un video nuevo queda retirado; una versión nueva no se aplica. */
function descartar(db, data, ctx) {
  const a = abierta_(db, data, ctx);
  if (a.error) return a.error;
  const { rev, administra } = a;
  if (!administra) return { _forbidden: true, message: 'Solo quien administra la Biblioteca descarta una revisión.' };
  if (ABIERTAS.indexOf(rev.estado) === -1) return { _validationError: true, message: 'Esta revisión ya terminó.' };
  const ahora = new Date().toISOString();
  actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', rev.revision_id, { estado: 'DESCARTADO', cerrado_en: ahora, cerrado_por: correo_(ctx.email) });
  if (rev.tipo === 'NUEVO') actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', rev.material_id, { revision: '', estado: 'RETIRADO', obligatorio: false });
  nota_(db, rev, ctx, 'COMENTARIO', { texto: 'Descartó la revisión' + (texto_(data && data.texto, 300) ? ': ' + texto_(data.texto, 300) : '.') });
  return { estado: 'DESCARTADO' };
}

/** Un video nuevo que se retira estando en revisión: la revisión se cierra sola. */
function cerrarPorRetiro_(db, materialId, ctx) {
  abiertas_(db).filter((r) => r.material_id === materialId).forEach((r) => {
    actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', r.revision_id, { estado: 'DESCARTADO', cerrado_en: new Date().toISOString(), cerrado_por: correo_(ctx && ctx.email) });
  });
  actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', materialId, { revision: '' });
}

// --- Configuración: quiénes revisan ---------------------------------------------------------
function getRevisores(db, data, ctx) {
  if (!B().administra_(db, ctx)) return { _forbidden: true, message: 'Solo quien administra la Biblioteca elige a los revisores.' };
  const nombres = nombres_(db);
  return {
    revisores: revisoresConfig_(db).map((r) => ({ email: correo_(r.usuario_email), nombre: nombres.get(correo_(r.usuario_email)) || r.nombre || r.usuario_email, empresa: r.empresa || '' }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    personas: cuentasActivas_(db).map((p) => ({ email: p.email, nombre: p.nombre, cargo: p.cargo })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    empresas: require('./biblioteca').EMPRESAS || [],
    plazo_dias: PLAZO_DIAS_HABILES
  };
}
/** Guarda la lista completa: { revisores: [{ email, empresa }] }. Quien sale queda inactivo (no se borra). */
function guardarRevisores(db, data, ctx) {
  if (!B().administra_(db, ctx)) return { _forbidden: true, message: 'Solo quien administra la Biblioteca elige a los revisores.' };
  const personas = cuentasActivas_(db);
  const empresas = new Set(require('./biblioteca').EMPRESAS || []);
  const pedidos = (Array.isArray(data && data.revisores) ? data.revisores : []).map((r) => {
    const c = correo_(r && r.email);
    const p = personas.find((x) => x.email === c || x.correos.indexOf(c) !== -1);
    return p ? { email: p.email, nombre: p.nombre, empresa: empresas.has(r.empresa) ? r.empresa : '' } : null;
  });
  if (pedidos.some((x) => !x)) return { _validationError: true, message: 'Alguien de la lista no tiene una cuenta activa.' };
  if (pedidos.length > 20) return { _validationError: true, message: 'Son demasiados revisores.' };
  const clave = (r) => r.email + '|' + (r.empresa || '');
  const quiero = new Set(pedidos.map(clave));
  const ahora = new Date().toISOString();
  let quitados = 0, agregados = 0;
  const actuales = revisoresConfig_(db);
  actuales.forEach((r) => {
    if (!quiero.has(correo_(r.usuario_email) + '|' + (r.empresa || ''))) { actualizarFilaPorId_(db, 'BIBLIOTECA_REVISORES', 'revisor_id', r.revisor_id, { activo: false }); quitados++; }
  });
  const ya = new Set(actuales.map((r) => correo_(r.usuario_email) + '|' + (r.empresa || '')));
  pedidos.filter((r, i) => pedidos.findIndex((x) => clave(x) === clave(r)) === i && !ya.has(clave(r))).forEach((r) => {
    agregarFila_(db, 'BIBLIOTECA_REVISORES', { revisor_id: crypto.randomUUID(), usuario_email: r.email, nombre: r.nombre, empresa: r.empresa, activo: true,
      agregado_por: correo_(ctx.email), agregado_en: ahora });
    agregados++;
  });
  return { agregados, quitados, total: quiero.size };
}

// --- Mi trabajo (miTrabajoOtros.js) -------------------------------------------------------------
function pendientesDe(db, ctx) {
  const mios = new Set(misCorreos_(ctx));
  if (!mios.size) return [];
  const notas = notas_(db);
  const hoy = diaChile_(new Date());
  const items = [];
  abiertas_(db).forEach((r) => {
    if (r.estado === 'EN_REVISION' && ronda_(r, notas).some((x) => mios.has(x.email) && x.estado === 'PENDIENTE')) {
      items.push({ origen: 'revision', id: r.revision_id, codigo: r.codigo || '', titulo: 'Revisar ' + nombreVideo_(r), detalle: r.subido_nombre || '',
        fecha: r.plazo || '', vencido: hoy > r.plazo, estado: 'EN_REVISION', estado_txt: 'Por revisar',
        nota: (Number(r.ronda) || 1) > 1 ? 'Lo corrigieron: revísalo de nuevo' : '', ir: { modulo: 'biblioteca', item: 'porrevisar' } });
    }
    if (r.estado === 'OBSERVADO' && mios.has(correo_(r.subido_por))) {
      const obs = notas.filter((n) => n.revision_id === r.revision_id && n.tipo === 'OBSERVADO').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
      items.push({ origen: 'revision', id: r.revision_id, codigo: r.codigo || '', titulo: 'Corregir ' + nombreVideo_(r), detalle: '',
        fecha: '', vencido: false, estado: 'OBSERVADO', estado_txt: 'Observado',
        nota: obs ? (obs.persona_nombre || obs.usuario_email) + ': ' + String(obs.texto || '').slice(0, 120) : '', ir: { modulo: 'biblioteca', item: 'porrevisar' } });
    }
  });
  return items;
}

// --- Recordatorio diario (server/index.js, 09:00) ------------------------------------------------
/** Desde el día del plazo, cada día hábil: aviso a quien aún no decide. El primer día, también a quien lo subió. */
function recordatorios(db, ahora) {
  const hoy = diaChile_(ahora || new Date());
  const feriados = feriados_(db);
  if (!esHabil_(hoy, feriados)) return { avisados: 0 };
  const notas = notas_(db);
  const nombres = nombres_(db);
  let avisados = 0;
  abiertas_(db).filter((r) => r.estado === 'EN_REVISION' && hoy >= r.plazo && r.recordado_en !== hoy).forEach((r) => {
    const faltan = ronda_(r, notas).filter((x) => x.estado === 'PENDIENTE').map((x) => x.email);
    if (!faltan.length) return;
    avisar_(db, faltan, 'Recordatorio: falta tu revisión de ' + nombreVideo_(r), 'El plazo era el ' + fechaCorta_(r.plazo) + '. Apruébalo u obsérvalo en Biblioteca › Por revisar.', 'Revisar');
    if (!r.recordado_en) {
      avisar_(db, [r.subido_por], 'Falta revisión de ' + nombreVideo_(r), 'Aún no deciden: ' + faltan.map((c) => nombres.get(c) || c).join(', ') + '. Un administrador puede aprobar en su lugar.', 'Ver');
    }
    actualizarFilaPorId_(db, 'BIBLIOTECA_REVISIONES', 'revision_id', r.revision_id, { recordado_en: hoy });
    avisados += faltan.length;
  });
  return { avisados };
}

module.exports = {
  listar, comentar, decidir, reenviar, sumarRevisor, descartar, getRevisores, guardarRevisores, pendientesDe, recordatorios,
  iniciar_, estadoPara_, hayFiltro_, cerrarPorRetiro_, plazoDesde_, ronda_, completa_, gruposPara_, PLAZO_DIAS_HABILES
};
