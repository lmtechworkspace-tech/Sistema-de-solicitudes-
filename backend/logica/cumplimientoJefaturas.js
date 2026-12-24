'use strict';

/**
 * cumplimientoJefaturas.js — acciones del módulo «% de cumplimiento de
 * jefaturas» (pedido del Director, 14-12-2026; reemplaza a Minutas).
 * Etapa 1 del SPEC (documentacion/modulo-cumplimiento-jefaturas/paquete/SPEC.md §14):
 * personas, compromisos y sus estados, reglas 1–10, importación, proceso de
 * vencidos, componente compromisos, tablero y «Mis compromisos». Las tablas de
 * funciones ya existen (etapa 2) y el motor ya las sabe calcular.
 *
 * Todo el cálculo lo hace cumplimientoJefaturasMotor.js (puro y probado): aquí
 * solo se leen las tablas, se arman sus entradas y se guardan los cambios con
 * bitácora. La columna `estado` de CMP_COMPROMISOS es un caché para listar; la
 * verdad son las fechas (límite, cierre, reprogramaciones aprobadas, bloqueos
 * validados), así el resultado se puede reproducir.
 *
 * Roles (SPEC §4), resueltos en el servidor en cada llamada:
 *  - director: el correo en CMP_AJUSTES.director_email;
 *  - administrador: CMP_AJUSTES.administradores (mientras no haya ninguno, un
 *    ADM de SIGSO puede dejarlo configurado);
 *  - jefatura / integrante: CMP_PERSONAS (es_jefatura).
 * Regla de integridad (análisis B4): nadie aprueba ni valida algo propio.
 * 20-12-2026: el administrador resuelve como el Director (antes, lo de una
 * jefatura quedaba solo para el Director); lo propio lo resuelve el otro.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');
const Utils = require('./utils');
const M = require('./cumplimientoJefaturasMotor');
const Correo = require('./correoJefaturas');
const { analizarImportacion } = require('./cumplimientoJefaturasImportar');
const Almacenamiento = require('./almacenamiento');
const ArchivosSolicitud = require('./archivosSolicitud');

const TZ = 'America/Santiago';
const SISTEMA = 'sistema';
const ORIGENES = ['reunion', 'minuta_importada', 'tarea_directa', 'bloqueo', 'tarea_fija'];
// 2026-12-17 (D2 A): el % del módulo es el promedio de fijas y variables. El
// motor conserva la fórmula del SPEC ('pesos') para sus pruebas.
const DEFECTO_MODULO = { formula: 'fijas_variables' };
const GENERICOS = /^(encargados?|todos|jefes? de departamento|jefaturas?|equipo|varios)$/i;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

// Reloj inyectable para las pruebas (el resto del sistema usa new Date()).
let reloj_ = () => new Date();
function _fijarReloj(fn) { reloj_ = fn || (() => new Date()); }
function ahora_() { return reloj_().toISOString(); }
function hoy_() { return Utils.claveDia_(reloj_(), TZ); }

// ---------------------------------------------------------------- utilidades
function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function uuid_() { return crypto.randomUUID(); }
function texto_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 1500); }
function arreglo_(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim().charAt(0) === '[') { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
  return [];
}
function objeto_(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim().charAt(0) === '{') { try { return JSON.parse(v); } catch (e) { return {}; } }
  return {};
}
function fecha_(v) { const s = String(v || '').slice(0, 10); return FECHA_RE.test(s) ? s : ''; }
function errorCodigo_(campo, mensaje, codigo, extra) { return Object.assign(errorValidacion(campo, mensaje), { codigo }, extra || {}); }

function bitacora_(db, entidad, id, accion, antes, despues, por) {
  agregarFila_(db, 'CMP_BITACORA', {
    bitacora_id: uuid_(), entidad, entidad_id: id, accion,
    antes: antes === undefined ? '' : antes, despues: despues === undefined ? '' : despues,
    por: por || SISTEMA, en: ahora_()
  });
}

// ---------------------------------------------------------------- ajustes y roles
function ajuste_(db, clave) {
  const f = leer_(db, 'CMP_AJUSTES').filter((a) => a.clave === clave).pop();
  return f ? f.valor : '';
}
function guardarAjuste_(db, clave, valor, por) {
  const existe = leer_(db, 'CMP_AJUSTES').some((a) => a.clave === clave);
  const fila = { clave, valor, actualizado_por: por, actualizado_en: ahora_() };
  if (existe) actualizarFilaPorId_(db, 'CMP_AJUSTES', 'clave', clave, fila);
  else agregarFila_(db, 'CMP_AJUSTES', fila);
}
function correosDe_(ctx) {
  const lista = arreglo_(ctx && ctx.emails).concat(ctx && ctx.email ? [ctx.email] : []).map(norm_).filter(Boolean);
  return lista.filter((e, i) => lista.indexOf(e) === i);
}
function personasModulo_(db) {
  return leer_(db, 'CMP_PERSONAS').filter((p) => p.persona_email && p.activo !== false && p.activo !== 'FALSE');
}
function roles_(db, ctx) {
  const mios = correosDe_(ctx);
  const director = norm_(ajuste_(db, 'director_email'));
  const admins = arreglo_(ajuste_(db, 'administradores')).map(norm_);
  const esAdmSigso = !!ctx && (ctx.rol === 'ADM' || ctx.super_admin === true);
  const persona = personasModulo_(db).find((p) => mios.indexOf(norm_(p.persona_email)) !== -1) || null;
  const r = {
    email: persona ? norm_(persona.persona_email) : (mios[0] || ''),
    correos: mios,
    director: !!director && mios.indexOf(director) !== -1,
    admin: admins.some((a) => mios.indexOf(a) !== -1) || (!admins.length && esAdmSigso),
    jefatura: !!persona && verdadero_(persona.es_jefatura),
    persona: !!persona,
    sin_administradores: !admins.length
  };
  r.gestiona = r.admin || r.director;
  r.ve = r.gestiona || r.persona;
  return r;
}
function esMio_(r, correo) { return r.correos.indexOf(norm_(correo)) !== -1; }

// ---------------------------------------------------------------- personas, cuentas y equipo
function cuentasActivas_(db) {
  const Portal = require('./portal');
  const m = {};
  leer_(db, 'CUENTAS_PORTAL').forEach((c) => {
    if (c.activo === false || c.activo === 'FALSE') return;
    Portal.parsearListaPortal(c.emails).forEach((e) => { m[norm_(e)] = { nombre: c.nombre || '', cargo: c.cargo || '' }; });
  });
  return m;
}
function nombres_(db) {
  const m = {};
  leer_(db, 'USUARIOS').forEach((u) => { if (u.email) m[norm_(u.email)] = u.nombre || u.email; });
  const c = cuentasActivas_(db);
  Object.keys(c).forEach((e) => { if (c[e].nombre) m[e] = c[e].nombre; });
  personasModulo_(db).forEach((p) => { if (p.nombre) m[norm_(p.persona_email)] = p.nombre; });
  return m;
}
function jefeDe_(db, email) {
  try { return norm_(require('./jefatura').jefeDeSubordinado_(db, email)); } catch (e) { return ''; }
}
function equipoDe_(db, email) {
  try { return require('./jefatura').obtenerEquipoJefe_(db, email).map(norm_); } catch (e) { return []; }
}

// ---------------------------------------------------------------- filas → entradas del motor
function compromisosVivos_(db) { return leer_(db, 'CMP_COMPROMISOS').filter(activa_); }
function porCompromiso_(filas) {
  const m = {};
  filas.forEach((f) => { (m[f.compromiso_id] = m[f.compromiso_id] || []).push(f); });
  return m;
}
function aMotor_(c, reprogs, bloqueos) {
  return {
    id: c.compromiso_id,
    codigo: c.codigo,
    tipo: c.tipo === 'fija' ? 'fija' : '',
    responsables_principales: arreglo_(c.responsables).map(norm_),
    fecha_limite: fecha_(c.fecha_limite) || null,
    fecha_limite_original: fecha_(c.fecha_limite_original) || null,
    reprogramaciones: (reprogs || []).filter((r) => r.estado === 'APROBADA')
      .map((r) => ({ fecha_anterior: r.fecha_anterior, fecha_nueva: r.fecha_nueva, solicitado_en: r.solicitado_en, aprobado_en: r.resuelto_en, numero: Number(r.numero) || 0 })),
    avance_en: c.avance_en || null,
    fecha_cierre_real: c.fecha_cierre_real || null,
    anulado_en: c.anulado_en || null,
    bloqueos: (bloqueos || []).filter((b) => b.estado === 'VALIDADO')
      .map((b) => ({ responsable_id: norm_(b.responsable_email), bloqueado_por_id: norm_(b.bloqueado_por_email), validado_en: b.resuelto_en }))
  };
}
function datos_(db) {
  const filas = compromisosVivos_(db);
  const reprogs = porCompromiso_(leer_(db, 'CMP_REPROGRAMACIONES'));
  const bloqueos = porCompromiso_(leer_(db, 'CMP_BLOQUEOS'));
  const motor = filas.map((c) => aMotor_(c, reprogs[c.compromiso_id], bloqueos[c.compromiso_id]));
  const cuentas = cuentasActivas_(db);
  const nombres = nombres_(db);
  const roster = personasModulo_(db);
  const correos = new Set(roster.map((p) => norm_(p.persona_email)));
  motor.forEach((c) => c.responsables_principales.forEach((e) => correos.add(e)));
  const porEmail = {};
  roster.forEach((p) => { porEmail[norm_(p.persona_email)] = p; });
  const personas = Array.from(correos).map((e) => {
    const p = porEmail[e];
    return {
      id: e, nombre: (p && p.nombre) || nombres[e] || e, area: (p && p.area) || '', cargo: (p && p.cargo) || (cuentas[e] && cuentas[e].cargo) || '',
      es_jefatura: !!(p && verdadero_(p.es_jefatura)), en_modulo: !!p, orden: p ? Number(p.orden) || 0 : 999,
      tiene_cuenta: !!cuentas[e], activo: true, jefatura_id: jefeDe_(db, e) || null
    };
  });
  const feriados = feriados_(db);
  const cfg = M.configurar(configPara_(db, M.periodoDe(hoy_()).id).valores);
  const reglaDe = {};
  leer_(db, 'CMP_PLANTILLAS_FIJAS').forEach((p) => { reglaDe[p.plantilla_id] = p.regla; });
  return { filas, reprogs, bloqueos, motor, personas, nombres, cuentas, feriados, cfg, reglaDe, pruebaDe: pruebasDeCierre_(db) };
}
function personasPorId_(personas) { const m = {}; personas.forEach((p) => { m[p.id] = p; }); return m; }
function feriados_(db) { return leer_(db, 'CONFIG_FERIADOS').map((f) => fecha_(f.fecha)).filter(Boolean); }

function configPara_(db, periodoId) {
  const vigentes = leer_(db, 'CMP_CONFIG')
    .filter((c) => verdadero_(c.aprobado_por_director) && M.idPeriodo(c.vigente_desde) && M.idPeriodo(c.vigente_desde) <= M.idPeriodo(periodoId))
    .sort((a, b) => (M.idPeriodo(a.vigente_desde) < M.idPeriodo(b.vigente_desde) ? -1 : M.idPeriodo(a.vigente_desde) > M.idPeriodo(b.vigente_desde) ? 1 : String(a.creado_en) < String(b.creado_en) ? -1 : 1));
  const ultima = vigentes.pop();
  return { config_id: ultima ? ultima.config_id : '', valores: Object.assign({}, DEFECTO_MODULO, ultima ? objeto_(ultima.valores) : {}) };
}
function funcionesMotor_(db) {
  return leer_(db, 'CMP_FUNCIONES').filter(activa_).map((f) => ({
    id: f.funcion_id, persona_id: norm_(f.persona_email), nombre: f.nombre, frecuencia: f.frecuencia,
    meta: f.meta === '' || f.meta === null ? null : Number(f.meta), dia_semana: f.dia_semana ? Number(f.dia_semana) : null,
    aprobada_por_director: verdadero_(f.aprobada_por_director), vigente_desde: fecha_(f.vigente_desde) || null
  }));
}
function registrosMotor_(db) {
  return leer_(db, 'CMP_REGISTROS_FUNCION').filter(activa_)
    .map((r) => ({ funcion_id: r.funcion_id, persona_id: norm_(r.persona_email), periodo_id: r.periodo_id, cantidad: Number(r.cantidad) || 0 }));
}
function entradaMotor_(db, d, periodoId, opciones) {
  const cfg = configPara_(db, periodoId);
  return Object.assign({
    personas: d.personas, compromisos: d.motor, funciones: funcionesMotor_(db), registros: registrosMotor_(db), asistencia: {},
    periodo: periodoId, hoy: hoy_(), feriados: feriados_(db), config: cfg.valores
  }, opciones || {});
}
function periodoCerrado_(db, periodoId) {
  return leer_(db, 'CMP_PERIODOS').find((p) => p.periodo_id === periodoId && p.estado === 'CERRADO') || null;
}

// Estado de hoy (vista del día: lo que vence hoy sigue pendiente).
function estadoHoy_(c, d) {
  return M.estadoEn(c, hoy_(), { personasPorId: personasPorId_(d.personas), config: d.cfg, feriados: d.feriados });
}
function recalcularEstado_(db, compromisoId, por) {
  const d = datos_(db);
  const c = d.motor.find((x) => x.id === compromisoId);
  const fila = d.filas.find((x) => x.compromiso_id === compromisoId);
  if (!c || !fila) return null;
  const nuevo = estadoHoy_(c, d).estado;
  if (nuevo !== fila.estado) {
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', compromisoId, { estado: nuevo });
    bitacora_(db, 'compromiso', compromisoId, 'estado', fila.estado || '', nuevo, por);
  }
  return nuevo;
}

// ---------------------------------------------------------------- prueba del cierre y reinicio (21-12-2026)
// Hasta el 20-12 una tarea se cerraba con un comentario, y los acuerdos que la
// minuta ya traía hechos entraron cumplidos con «Marcado hecho en la minuta».
// «Con prueba» = un enlace, un archivo o un comentario que trae una dirección.
function tienePrueba_(evs) {
  return evs.some((e) => e.tipo === 'enlace' || e.tipo === 'archivo' || (e.tipo === 'comentario' && /https?:\/\/\S+/i.test(String(e.contenido || ''))));
}
/** compromiso_id → true/false: si su cierre vigente (evidencias de cierre no objetadas) trae prueba. */
function pruebasDeCierre_(db) {
  const por = {};
  leer_(db, 'CMP_EVIDENCIAS').forEach((e) => {
    if (!verdadero_(e.es_cierre) || e.objetada_en) return;
    (por[e.compromiso_id] = por[e.compromiso_id] || []).push(e);
  });
  const m = {};
  Object.keys(por).forEach((id) => { m[id] = tienePrueba_(por[id]); });
  return m;
}
/** La tarea quedó en «Falta la prueba» y todavía está dentro del plazo para regularizarla. */
function enRegularizacion_(fila, hoy) {
  const hasta = fecha_(fila.regularizar_hasta);
  return !!(hasta && fecha_(fila.cierre_previo) && !fecha_(fila.fecha_cierre_real) && hoy <= hasta);
}

// ---------------------------------------------------------------- enlace con Minutas (E2-b)
// Un acuerdo traído de una minuta («Traer acuerdos») queda enlazado por
// relacionado_con = 'MINUTA:<compromiso_id>'. Cumplimiento manda: lo que se
// mide es el compromiso; la tarea de la minuta lo sigue. Cerrarlo aquí la deja
// terminada allá, y objetar la evidencia la reabre. Si la minuta no tiene tarea
// (responsable sin cuenta), se marca hecho el compromiso de la minuta.
function compromisoMinuta_(db, fila) {
  const rel = String(fila.relacionado_con || '');
  if (rel.indexOf('MINUTA:') !== 0) return null;
  return leer_(db, 'MINUTA_COMPROMISOS').find((m) => m.compromiso_id === rel.slice(7)) || null;
}
function seguirEnMinuta_(db, fila, cerrado, por) {
  try {
    const mc = compromisoMinuta_(db, fila);
    if (!mc) return false;
    const A = require('./actividades');
    const quien = { email: por === SISTEMA ? '' : por, nombre: por === SISTEMA ? 'SIGSO' : '' };
    const act = mc.actividad_id ? A.buscarActividad_(db, mc.actividad_id) : null;
    const ahora = ahora_();
    if (act) {
      if (cerrado && !A.esEstadoTerminal_(act.estado)) {
        actualizarFilaPorId_(db, 'ACTIVIDADES', 'actividad_id', act.actividad_id, { estado: 'TERMINADA', fecha_terminada: fila.fecha_cierre_real || ahora, avance_pct: 100, ultima_actualizacion: ahora });
        A.registrarEventoActividad_(db, act.actividad_id, 'CAMBIO_ESTADO', quien, 'Terminada desde Cumplimiento de jefaturas (' + (fila.codigo || 'compromiso') + ').');
        return true;
      }
      if (!cerrado && act.estado === 'TERMINADA') {
        actualizarFilaPorId_(db, 'ACTIVIDADES', 'actividad_id', act.actividad_id, { estado: 'EN_CURSO', fecha_terminada: '', ultima_actualizacion: ahora });
        A.registrarEventoActividad_(db, act.actividad_id, 'CAMBIO_ESTADO', quien, 'Reabierta: en Cumplimiento de jefaturas se objetó la evidencia (' + (fila.codigo || 'compromiso') + ').');
        return true;
      }
      return false;
    }
    if (cerrado && !fecha_(mc.hecho_en)) {
      actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', mc.compromiso_id, { hecho_en: fecha_(fila.fecha_cierre_real) || hoy_(), hecho_por: por === SISTEMA ? '' : por });
      return true;
    }
    if (!cerrado && fecha_(mc.hecho_en)) {
      actualizarFilaPorId_(db, 'MINUTA_COMPROMISOS', 'compromiso_id', mc.compromiso_id, { hecho_en: '', hecho_por: '' });
      return true;
    }
    return false;
  } catch (e) { return false; } // el enlace nunca impide cerrar ni objetar
}

// ---------------------------------------------------------------- vistas
function vistaCompromiso_(fila, c, d, extra) {
  const reprogs = (d.reprogs[fila.compromiso_id] || []).slice().sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0));
  const bloqueos = d.bloqueos[fila.compromiso_id] || [];
  const est = estadoHoy_(c, d);
  const q = M.periodoQueCuenta(c, hoy_());
  return Object.assign({
    compromiso_id: fila.compromiso_id, codigo: fila.codigo, texto: fila.texto, detalle: fila.detalle || '',
    tipo: fila.tipo === 'fija' ? 'fija' : 'variable', plantilla_id: fila.plantilla_id || '',
    frecuencia: fila.tipo === 'fija' ? (frecuenciaDeRegla_((d.reglaDe || {})[fila.plantilla_id]) || 'mensual') : '',
    origen_tipo: fila.origen_tipo || '', origen_ref: fila.origen_ref || '',
    responsables: c.responsables_principales.map((e) => ({ email: e, nombre: d.nombres[e] || e, con_cuenta: !!d.cuentas[e] })),
    apoyos: arreglo_(fila.apoyos).map((a) => ({ email: a.indexOf('@') !== -1 ? norm_(a) : '', nombre: d.nombres[norm_(a)] || a })),
    plazo_texto: fila.plazo_texto || '',
    fecha_limite: c.fecha_limite, fecha_limite_original: c.fecha_limite_original,
    estado: est.estado, motivo_estado: est.motivo || '',
    periodo: q ? q.id : null,
    fecha_cierre_real: fecha_(c.fecha_cierre_real) || null,
    reprogramaciones: reprogs.map((r) => ({ reprogramacion_id: r.reprogramacion_id, numero: Number(r.numero) || 0, fecha_anterior: r.fecha_anterior, fecha_nueva: r.fecha_nueva, motivo: r.motivo, estado: r.estado, solicitado_por: r.solicitado_por, resuelto_por: r.resuelto_por })),
    reprogramacion_pendiente: reprogs.some((r) => r.estado === 'PENDIENTE'),
    bloqueos: bloqueos.map((b) => ({ bloqueo_id: b.bloqueo_id, responsable_email: b.responsable_email, bloqueado_por_email: b.bloqueado_por_email, bloqueado_por: d.nombres[norm_(b.bloqueado_por_email)] || b.bloqueado_por_email, motivo: b.motivo, estado: b.estado, compromiso_trasladado_id: b.compromiso_trasladado_id || '' })),
    relacionado_con: fila.relacionado_con || '', bloqueo_de: fila.bloqueo_de || '',
    anulado_motivo: fila.anulado_motivo || '',
    // 2026-12-21: cumplida sin enlace, foto ni archivo; y la reabierta por el reinicio.
    sin_prueba: (est.estado === 'cumplido_a_tiempo' || est.estado === 'cumplido_con_atraso') && !(d.pruebaDe || {})[fila.compromiso_id],
    falta_prueba: fecha_(fila.cierre_previo) && fecha_(fila.regularizar_hasta) && !fecha_(fila.fecha_cierre_real) && est.estado !== 'anulado'
      ? { hasta: fecha_(fila.regularizar_hasta), cierre_previo: fecha_(fila.cierre_previo), vigente: hoy_() <= fecha_(fila.regularizar_hasta) } : null
  }, extra || {});
}
function buscar_(d, id) {
  const fila = d.filas.find((f) => f.compromiso_id === id || (id && f.codigo === id));
  if (!fila) return null;
  return { fila, c: d.motor.find((x) => x.id === fila.compromiso_id) };
}

// Quién puede VER un compromiso: gestión, sus responsables y apoyos, y la jefatura de un responsable.
function puedeVer_(db, r, c, fila) {
  if (r.gestiona) return true;
  const gente = c.responsables_principales.concat(arreglo_(fila.apoyos).map(norm_));
  if (gente.some((e) => esMio_(r, e))) return true;
  if (r.jefatura) {
    const equipo = equipoDe_(db, r.email);
    return c.responsables_principales.some((e) => equipo.indexOf(e) !== -1);
  }
  return false;
}
function esResponsable_(r, c) { return c.responsables_principales.some((e) => esMio_(r, e)); }
/** ¿Puede ver las tareas (ficha) de esta persona? Ella misma, su jefatura directa y la gestión. */
function puedeVerPersona_(db, r, email, p) {
  if (r.gestiona || esMio_(r, email)) return true;
  if (!r.jefatura) return false;
  const jefe = p && p.jefatura_id ? p.jefatura_id : jefeDe_(db, email);
  return !!jefe && esMio_(r, jefe);
}
/**
 * Para una jefatura (no gestión) el resumen muestra el % de todas (eso
 * incentiva la competencia, pidió el Director), pero los conteos y tareas
 * solo de ella y de su gente. Las tarjetas ajenas quedan con el % y nada más.
 */
const CAMPOS_PCT_ = ['persona_id', 'nombre', 'area', 'pct_total', 'pct_total_mostrado', 'pct_fijas', 'pct_variables', 'semaforo', 'sin_medicion', 'diferencia'];
function recortarTablero_(db, t, r, d) {
  if (r.gestiona) { t.alcance = 'todo'; return t; }
  const porId = personasPorId_(d.personas);
  t.tarjetas = (t.tarjetas || []).map((x) => {
    if (puedeVerPersona_(db, r, x.persona_id, porId[x.persona_id])) return Object.assign({}, x, { propia: esMio_(r, x.persona_id), privada: false });
    const y = { privada: true, propia: false };
    CAMPOS_PCT_.forEach((k) => { if (x[k] !== undefined) y[k] = x[k]; });
    return y;
  });
  // Los totales de arriba (cumplidas, vencidas, por vencer) son los suyos y los de su gente.
  const visibles = vistasVivas_(d).filter((v) => v.responsables.some((x) => puedeVerPersona_(db, r, x.email, porId[x.email])));
  t.tareas = contar_(visibles, hoy_(), d.cfg, t.periodo && t.periodo.id);
  t.alcance = 'propio';
  delete t.responsables_sin_tarjeta;
  return t;
}
/**
 * Quién aprueba algo de este compromiso (reprogramación, bloqueo, anulación,
 * objeción): el administrador; el Director si algún responsable es jefatura o
 * si quien resuelve es responsable (nadie se aprueba a sí mismo).
 */
// 20-12-2026 (pedido de Luis): el administrador del módulo observa, corrige y
// resuelve todo igual que el Director. Se mantiene una sola regla: nadie
// resuelve lo propio (lo de cada uno lo resuelve el otro de la gestión).
function puedeAprobar_(r, c) {
  return (r.director || r.admin) && !esResponsable_(r, c);
}
function mensajeAprobador_(r, c) {
  return esResponsable_(r, c) ? 'Es un compromiso tuyo: lo resuelve otra persona de la gestión (Director o administrador).' : 'Lo resuelve el Director o el administrador del módulo.';
}

function validarResponsables_(lista, d, max) {
  const correos = arreglo_(lista).map((x) => (typeof x === 'object' && x ? x.email : x)).map((x) => String(x || '').trim()).filter(Boolean);
  if (!correos.length) return { error: errorValidacion('responsables', 'Indica al menos un responsable principal con nombre.') };
  const genericos = correos.filter((x) => GENERICOS.test(x));
  if (genericos.length) return { error: errorValidacion('responsables', 'Responsable genérico no permitido (regla 2): ' + genericos.join(', ') + '. Crea un compromiso por persona.') };
  if (correos.some((x) => x.indexOf('@') === -1)) return { error: errorValidacion('responsables', 'Cada responsable principal debe ser una persona con correo.') };
  const unicos = correos.map(norm_).filter((e, i, a) => a.indexOf(e) === i);
  if (unicos.length > max) return { error: errorValidacion('responsables', 'Máximo ' + max + ' responsables principales (regla 3). Si es para más personas, crea un compromiso por persona.') };
  return { correos: unicos, sin_cuenta: unicos.filter((e) => !d.cuentas[e]) };
}
function siguienteCodigo_(db, anio) {
  const prefijo = 'CMP-' + anio + '-';
  const max = leer_(db, 'CMP_COMPROMISOS').reduce((m, c) => {
    const s = String(c.codigo || '');
    return s.indexOf(prefijo) === 0 ? Math.max(m, Number(s.slice(prefijo.length)) || 0) : m;
  }, 0);
  return prefijo + String(max + 1).padStart(4, '0');
}
function palabras_(t) {
  return new Set(String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9ñ]+/).filter((w) => w.length > 4));
}
function parecido_(a, b) {
  const A = palabras_(a); const B = palabras_(b);
  const inter = Array.from(A).filter((w) => B.has(w)).length;
  const union = A.size + B.size - inter;
  return union ? inter / union : 0;
}
// Regla 8: texto parecido, algún responsable en común y fechas cercanas (±30 días o sin fecha).
function posiblesDuplicados_(d, texto, correos, fecha, excluirId) {
  return d.filas.filter((f) => f.compromiso_id !== excluirId && !f.anulado_en).filter((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    if (!c.responsables_principales.some((e) => correos.indexOf(e) !== -1)) return false;
    if (parecido_(f.texto, texto) < 0.5) return false;
    if (!fecha || !c.fecha_limite) return true;
    const dias = Math.abs((Date.parse(fecha) - Date.parse(c.fecha_limite)) / 86400000);
    return dias <= 30;
  }).map((f) => ({ compromiso_id: f.compromiso_id, codigo: f.codigo, texto: f.texto, fecha_limite: f.fecha_limite || null }));
}

/** ¿Se le muestra el módulo en el menú? (la sesión; cada acción vuelve a verificar). */
function accesoMenu_(db, ctx) {
  const r = roles_(db, ctx);
  return r.ve || (r.sin_administradores && !!ctx && ctx.rol === 'ADM');
}

// ================================================================= ACCIONES
function inicio(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!accesoMenu_(db, ctx)) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const hoy = hoy_();
  const q = M.periodoDe(hoy);
  const d = datos_(db);
  return {
    roles: { director: r.director, admin: r.admin, jefatura: r.jefatura, persona: r.persona, email: r.email },
    hoy, periodo: q, periodo_cerrado: !!periodoCerrado_(db, q.id),
    director_email: ajuste_(db, 'director_email') || '',
    administradores: arreglo_(ajuste_(db, 'administradores')),
    aviso_fechas_hasta: fecha_(ajuste_(db, 'aviso_fechas_hasta')),
    avisos: avisosDe_(d, r.email),
    personas: d.personas.filter((p) => p.en_modulo).sort((a, b) => a.orden - b.orden || (a.nombre < b.nombre ? -1 : 1))
      .map((p) => ({ email: p.id, nombre: p.nombre, area: p.area, cargo: p.cargo, es_jefatura: p.es_jefatura, tiene_cuenta: p.tiene_cuenta, jefatura_email: p.jefatura_id || '' }))
  };
}

/** director_email y administradores. Los fija el Director o un administrador; al comienzo, un ADM de SIGSO. */
function guardarAjustes(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Solo el Director o el administrador del módulo cambia estos ajustes.');
  const por = r.email;
  if (data.director_email !== undefined) {
    const e = norm_(data.director_email);
    if (e && e.indexOf('@') === -1) return errorValidacion('director_email', 'Correo inválido.');
    if (ajuste_(db, 'director_email') && !r.director && norm_(ajuste_(db, 'director_email')) !== e) return errorForbidden('Solo el Director cambia el correo del Director.');
    bitacora_(db, 'ajuste', 'director_email', 'cambiar', ajuste_(db, 'director_email'), e, por);
    guardarAjuste_(db, 'director_email', e, por);
  }
  if (data.administradores !== undefined) {
    const lista = arreglo_(data.administradores).map(norm_).filter((e) => e.indexOf('@') !== -1);
    bitacora_(db, 'ajuste', 'administradores', 'cambiar', JSON.stringify(arreglo_(ajuste_(db, 'administradores'))), JSON.stringify(lista), por);
    guardarAjuste_(db, 'administradores', lista, por);
  }
  if (data.aviso_fechas_hasta !== undefined) {
    const f = fecha_(data.aviso_fechas_hasta);
    if (data.aviso_fechas_hasta && !f) return errorValidacion('aviso_fechas_hasta', 'Fecha inválida.');
    bitacora_(db, 'ajuste', 'aviso_fechas_hasta', 'cambiar', ajuste_(db, 'aviso_fechas_hasta') || '', f, por);
    guardarAjuste_(db, 'aviso_fechas_hasta', f, por);
  }
  return { director_email: ajuste_(db, 'director_email'), administradores: arreglo_(ajuste_(db, 'administradores')), aviso_fechas_hasta: fecha_(ajuste_(db, 'aviso_fechas_hasta')) };
}

// desdeAccesos: lo pasa solo personasAccesos.js (ya verificó que es un Administrador de SIGSO); el router nunca.
function guardarPersona(db, data, ctx, desdeAccesos) {
  const r = roles_(db, ctx);
  if (!r.admin && desdeAccesos !== true) return errorForbidden('Solo el administrador del módulo edita las personas.');
  const email = norm_(data.persona_email);
  if (!email || email.indexOf('@') === -1) return errorValidacion('persona_email', 'Indica el correo de la persona.');
  const previa = leer_(db, 'CMP_PERSONAS').find((p) => norm_(p.persona_email) === email);
  const fila = {
    persona_email: email,
    nombre: texto_(data.nombre !== undefined ? data.nombre : previa && previa.nombre, 120),
    cargo: texto_(data.cargo !== undefined ? data.cargo : previa && previa.cargo, 120),
    area: texto_(data.area !== undefined ? data.area : previa && previa.area, 120),
    empresa: texto_(data.empresa !== undefined ? data.empresa : previa && previa.empresa, 60),
    es_jefatura: data.es_jefatura !== undefined ? verdadero_(data.es_jefatura) : !!(previa && verdadero_(previa.es_jefatura)),
    orden: data.orden !== undefined ? Number(data.orden) || 0 : (previa ? Number(previa.orden) || 0 : 0),
    nota: texto_(data.nota !== undefined ? data.nota : previa && previa.nota, 400),
    activo: data.activo !== undefined ? verdadero_(data.activo) : true,
    actualizado_por: r.email, actualizado_en: ahora_()
  };
  if (!fila.nombre) return errorValidacion('nombre', 'Indica el nombre.');
  if (previa) actualizarFilaPorId_(db, 'CMP_PERSONAS', 'persona_email', previa.persona_email, fila);
  else agregarFila_(db, 'CMP_PERSONAS', fila);
  bitacora_(db, 'persona', email, previa ? 'editar' : 'crear', previa ? JSON.stringify({ es_jefatura: previa.es_jefatura, activo: previa.activo, area: previa.area }) : '', JSON.stringify({ es_jefatura: fila.es_jefatura, activo: fila.activo, area: fila.area }), r.email);
  return Object.assign({}, fila, { tiene_cuenta: !!cuentasActivas_(db)[email], jefatura_email: jefeDe_(db, email) });
}

function getConfig(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const periodo = M.idPeriodo(data.periodo_id) || M.periodoDe(hoy_()).id;
  const vig = configPara_(db, periodo);
  return {
    periodo_id: periodo, config_id: vig.config_id, valores: M.configurar(vig.valores), por_defecto: M.configurar(DEFECTO_MODULO),
    versiones: leer_(db, 'CMP_CONFIG').map((c) => ({ config_id: c.config_id, vigente_desde: c.vigente_desde, valores: objeto_(c.valores), nota: c.nota, aprobado_por_director: verdadero_(c.aprobado_por_director), creado_por: c.creado_por, creado_en: c.creado_en }))
  };
}
/** Una versión nueva de los parámetros. Aplica desde el mes siguiente (§8.5) y solo cuando la aprueba el Director. */
function guardarConfig(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Solo el administrador o el Director cambian los parámetros del cálculo.');
  const valores = objeto_(data.valores);
  try { M.configurar(valores); } catch (e) { return errorValidacion('valores', e.message); }
  const siguiente = M.periodoSiguiente(M.periodoDe(hoy_())).id;
  const desde = data.vigente_desde ? M.idPeriodo(data.vigente_desde) : siguiente;
  if (!desde) return errorValidacion('vigente_desde', 'Mes inválido (AAAA-MM).');
  if (desde < siguiente) return errorValidacion('vigente_desde', 'Un cambio aplica desde el mes siguiente (' + siguiente + '); no cambia un mes en curso ni uno pasado.');
  const fila = { config_id: uuid_(), vigente_desde: desde, valores, nota: texto_(data.nota, 600), aprobado_por_director: r.director, creado_por: r.email, creado_en: ahora_() };
  agregarFila_(db, 'CMP_CONFIG', fila);
  bitacora_(db, 'config', fila.config_id, r.director ? 'crear_aprobada' : 'crear_pendiente', '', JSON.stringify({ vigente_desde: desde, valores }), r.email);
  return fila;
}
function aprobarConfig(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.director) return errorForbidden('Los parámetros los aprueba el Director.');
  const f = leer_(db, 'CMP_CONFIG').find((c) => c.config_id === data.config_id);
  if (!f) return errorValidacion('config_id', 'No existe esa versión.');
  if (M.idPeriodo(f.vigente_desde) <= M.periodoDe(hoy_()).id) return errorValidacion('config_id', 'Ya empezó el mes desde el que aplicaba: crea una versión nueva.');
  actualizarFilaPorId_(db, 'CMP_CONFIG', 'config_id', f.config_id, { aprobado_por_director: true });
  bitacora_(db, 'config', f.config_id, 'aprobar', '', '', r.email);
  return { config_id: f.config_id, aprobado_por_director: true };
}

// ---------------------------------------------------------------- compromisos
function crearCompromiso(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Las tareas las registran el Director o el administrador del módulo.');
  const d = datos_(db);
  const texto = texto_(data.texto, 400);
  if (texto.length < 5) return errorValidacion('texto', 'Escribe el compromiso: verbo + resultado verificable.');
  const cfg = M.configurar(configPara_(db, M.periodoDe(hoy_()).id).valores);
  const resp = validarResponsables_(data.responsables, d, cfg.max_responsables_principales);
  if (resp.error) return resp.error;
  let fecha = fecha_(data.fecha_limite);
  const plazo = texto_(data.plazo_texto, 120);
  let avisoPlazo = '';
  if (!fecha && plazo) {
    const p = M.fechaDesdePlazo(plazo, hoy_(), feriados_(db));
    if (p.fecha) fecha = p.fecha; else avisoPlazo = p.motivo;
  }
  if (fecha && fecha < hoy_()) return errorValidacion('fecha_limite', 'La fecha límite no puede ser anterior a hoy.');
  const origen = ORIGENES.indexOf(data.origen_tipo) !== -1 ? data.origen_tipo : 'reunion';
  const dups = posiblesDuplicados_(d, texto, resp.correos, fecha, null);
  if (dups.length && !verdadero_(data.confirmar_duplicado)) {
    return errorCodigo_('texto', 'Puede que este compromiso ya exista (regla 8: una sola fuente): ' + dups.map((x) => x.codigo + ' «' + x.texto + '»').join(' · ') + '.', 'POSIBLE_DUPLICADO', { duplicados: dups });
  }
  const fila = {
    compromiso_id: uuid_(), codigo: siguienteCodigo_(db, hoy_().slice(0, 4)), texto, detalle: texto_(data.detalle, 3000),
    origen_tipo: origen, origen_ref: texto_(data.origen_ref, 200), responsables: resp.correos,
    apoyos: arreglo_(data.apoyos).map((a) => texto_(typeof a === 'object' && a ? (a.email || a.nombre) : a, 120)).filter(Boolean),
    plazo_texto: plazo, fecha_limite: fecha, fecha_limite_original: '', estado: '', avance_en: '', fecha_cierre_real: '', cerrado_por: '',
    anulado_en: '', anulado_por: '', anulado_motivo: '', relacionado_con: texto_(data.relacionado_con, 60), bloqueo_de: '',
    creado_por: r.email, creado_en: ahora_(), actualizado_por: r.email, actualizado_en: ahora_(), activa: true
  };
  agregarFila_(db, 'CMP_COMPROMISOS', fila);
  bitacora_(db, 'compromiso', fila.compromiso_id, 'crear', '', JSON.stringify({ codigo: fila.codigo, responsables: fila.responsables, fecha_limite: fecha }), r.email);
  recalcularEstado_(db, fila.compromiso_id, r.email);
  const d2 = datos_(db);
  const b = buscar_(d2, fila.compromiso_id);
  const avisos = [];
  if (avisoPlazo) avisos.push(avisoPlazo + ' — queda en borrador hasta tener fecha.');
  if (resp.sin_cuenta.length) avisos.push('Sin cuenta en SIGSO: ' + resp.sin_cuenta.join(', ') + ' — queda en borrador hasta que tenga cuenta.');
  return vistaCompromiso_(b.fila, b.c, d2, { avisos });
}

function actualizarCompromiso(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Solo el Director o el administrador del módulo editan tareas.');
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  const est = estadoHoy_(b.c, d).estado;
  const cerrado = est === 'cumplido_a_tiempo' || est === 'cumplido_con_atraso' || est === 'anulado';
  const cambios = { actualizado_por: r.email, actualizado_en: ahora_() };
  if (data.detalle !== undefined) cambios.detalle = texto_(data.detalle, 3000);
  if (!cerrado) {
    if (data.texto !== undefined) { const t = texto_(data.texto, 400); if (t.length < 5) return errorValidacion('texto', 'Texto muy corto.'); cambios.texto = t; }
    if (data.origen_ref !== undefined) cambios.origen_ref = texto_(data.origen_ref, 200);
    if (data.apoyos !== undefined) cambios.apoyos = arreglo_(data.apoyos).map((a) => texto_(typeof a === 'object' && a ? (a.email || a.nombre) : a, 120)).filter(Boolean);
    if (data.responsables !== undefined) {
      const cfg = M.configurar(configPara_(db, M.periodoDe(hoy_()).id).valores);
      const resp = validarResponsables_(data.responsables, d, cfg.max_responsables_principales);
      if (resp.error) return resp.error;
      if (!texto_(data.motivo, 400) && est !== 'borrador') return errorValidacion('motivo', 'Cambiar el responsable de un compromiso publicado es una delegación: indica el motivo.');
      cambios.responsables = resp.correos;
      bitacora_(db, 'compromiso', b.fila.compromiso_id, 'delegar', JSON.stringify(b.c.responsables_principales), JSON.stringify(resp.correos) + (data.motivo ? ' · ' + texto_(data.motivo, 400) : ''), r.email);
    }
    if (data.fecha_limite !== undefined || data.plazo_texto !== undefined) {
      if (b.c.fecha_limite) return errorCodigo_('fecha_limite', 'Un compromiso publicado cambia de fecha solo con una reprogramación aprobada (regla 6).', 'USAR_REPROGRAMACION');
      let fecha = fecha_(data.fecha_limite);
      if (!fecha && data.plazo_texto) { const p = M.fechaDesdePlazo(data.plazo_texto, hoy_(), feriados_(db)); if (!p.fecha) return errorValidacion('plazo_texto', p.motivo); fecha = p.fecha; }
      if (fecha && fecha < hoy_()) return errorValidacion('fecha_limite', 'La fecha límite no puede ser anterior a hoy.');
      cambios.fecha_limite = fecha;
      if (data.plazo_texto !== undefined) cambios.plazo_texto = texto_(data.plazo_texto, 120);
      bitacora_(db, 'compromiso', b.fila.compromiso_id, 'fijar_fecha', '', fecha, r.email);
    }
  } else if (Object.keys(data).some((k) => ['texto', 'responsables', 'fecha_limite', 'apoyos'].indexOf(k) !== -1)) {
    return errorValidacion('compromiso_id', 'El compromiso ya está cerrado o anulado: solo se puede editar el detalle.');
  }
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', b.fila.compromiso_id, cambios);
  recalcularEstado_(db, b.fila.compromiso_id, r.email);
  const d2 = datos_(db);
  const b2 = buscar_(d2, b.fila.compromiso_id);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

function abierto_(est) { return est === 'pendiente' || est === 'en_curso' || est === 'vencido'; }

function registrarAvance(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  if (!esResponsable_(r, b.c) && !r.admin) return errorForbidden('Solo un responsable del compromiso registra avances.');
  const est = estadoHoy_(b.c, d).estado;
  if (!abierto_(est)) return errorValidacion('compromiso_id', 'Solo se registra avance en un compromiso publicado y abierto.');
  const comentario = texto_(data.comentario, 2000);
  if (!comentario) return errorValidacion('comentario', 'Cuenta qué avanzaste.');
  agregarFila_(db, 'CMP_EVIDENCIAS', { evidencia_id: uuid_(), compromiso_id: b.fila.compromiso_id, tipo: 'avance', contenido: comentario, es_cierre: false, subido_por: r.email, subido_en: ahora_(), objetada_por: '', objetada_en: '', objecion_motivo: '' });
  if (!b.fila.avance_en) actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', b.fila.compromiso_id, { avance_en: ahora_(), actualizado_por: r.email, actualizado_en: ahora_() });
  recalcularEstado_(db, b.fila.compromiso_id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, b.fila.compromiso_id);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

// ---------------------------------------------------------------- evidencia (20-12-2026)
// Pedido de Luis: «que quede evidencia de que claramente se completó». Antes
// bastaba un texto; ahora el cierre pide qué se hizo (comentario) Y una prueba:
// un enlace (Drive, correo, plataforma), una foto o un archivo. Los archivos
// van al mismo almacén que los adjuntos de solicitudes (R2) y se abren con la
// misma URL con llave (/v1/archivo/<id>?k=…): quien no tiene el enlace no los ve.
const CARPETA_EVIDENCIA = 'cmp-evidencias';
const TOPE_ARCHIVOS_DIA = 60;
const TOPE_ARCHIVOS_CIERRE = 10;
function nombreArchivo_(n) { return String(n || 'archivo').replace(/[\\/\u0000-\u001f"]/g, '_').slice(0, 180) || 'archivo'; }
function archivoEvidencia_(a) {
  return { archivo_id: a.archivo_id, url: a.url, nombre: a.nombre_original || 'archivo', tipo_mime: a.tipo_mime || '', tamano_bytes: Number(a.tamano_bytes) || 0, es_imagen: /^image\//.test(a.tipo_mime || '') };
}

/**
 * Sube una foto o un archivo de evidencia y devuelve su referencia, para
 * mandarla después al cerrar. data = { compromiso_id?, nombre_archivo, contenido_base64 }.
 * Sin compromiso_id sirve para «Marcar hechas» (la misma prueba para varias).
 */
async function subirEvidencia(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  if (data.compromiso_id) {
    const d = datos_(db);
    const b = buscar_(d, data.compromiso_id);
    if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
    if (!esResponsable_(r, b.c) && !r.gestiona) return errorForbidden('Solo un responsable de la tarea sube su evidencia.');
  }
  if (!data.nombre_archivo || !data.contenido_base64) return errorValidacion('archivo', 'Falta el archivo.');
  let bytes;
  try { bytes = Buffer.from(String(data.contenido_base64), 'base64'); } catch (e) { bytes = null; }
  if (!bytes || !bytes.length) return errorValidacion('archivo', 'El archivo llegó vacío: vuelve a elegirlo.');
  const tipo = ArchivosSolicitud.resolverTipo_(bytes, data.nombre_archivo);
  if (!tipo) return errorValidacion('archivo', 'Formato no admitido: fotos JPG, PNG o GIF; documentos PDF, Word, Excel o PowerPoint.');
  const tope = ArchivosSolicitud.LIMITES_TAMANO[tipo.categoria];
  if (bytes.length > tope) return errorValidacion('archivo', 'El archivo pesa más de ' + Math.round(tope / 1048576) + ' MB.');
  const hoy = hoy_();
  const hoyMios = leer_(db, 'ARCHIVOS').filter((a) => a.solicitud_id === CARPETA_EVIDENCIA && norm_(a.subido_por) === r.email && Utils.claveDia_(new Date(a.fecha_subida), TZ) === hoy).length;
  if (hoyMios >= TOPE_ARCHIVOS_DIA) return errorValidacion('archivo', 'Llegaste al máximo de ' + TOPE_ARCHIVOS_DIA + ' archivos de evidencia por día.');
  const archivoId = uuid_();
  const subida = await Almacenamiento.subirArchivo_('solicitudes/' + CARPETA_EVIDENCIA + '/' + archivoId, bytes.toString('base64'), tipo.mime);
  if (!subida || !subida.ok) return errorValidacion('archivo', (subida && subida.message) || 'No se pudo guardar el archivo.');
  const url = ArchivosSolicitud.URL_PUBLICA + '/v1/archivo/' + archivoId + '?k=' + crypto.randomBytes(24).toString('base64url');
  const fila = {
    archivo_id: archivoId, solicitud_id: CARPETA_EVIDENCIA, subsolicitud_id: texto_(data.compromiso_id, 60),
    nombre_original: nombreArchivo_(data.nombre_archivo), url, tipo_mime: tipo.mime, tamano_bytes: bytes.length,
    fecha_subida: ahora_(), subido_por: r.email
  };
  agregarFila_(db, 'ARCHIVOS', fila);
  return archivoEvidencia_(fila);
}

/**
 * Lee la evidencia de un cierre: { comentario, enlace?, archivos?: [archivo_id] }.
 * Acepta también el formato anterior { tipo, contenido } (un enlace solo vale
 * como prueba). Con `exigirPrueba`, el texto solo ya no alcanza.
 */
function evidenciaCierre_(db, valor, exigirPrueba) {
  const ev = objeto_(valor);
  let comentario = texto_(ev.comentario, 2000);
  let enlace = texto_(ev.enlace, 1000);
  if (!comentario && !enlace && ev.contenido !== undefined) {
    const c = texto_(ev.contenido, 2000);
    if (ev.tipo === 'enlace' || /^https?:\/\/\S+$/i.test(c)) { enlace = c; comentario = c; } else comentario = c;
  }
  if (enlace && !/^https?:\/\/\S+$/i.test(enlace)) return { error: errorValidacion('enlace', 'El enlace debe ser una dirección completa (https://…), sin espacios.') };
  const ids = arreglo_(ev.archivos).map(String).filter((x, i, a) => x && a.indexOf(x) === i);
  if (ids.length > TOPE_ARCHIVOS_CIERRE) return { error: errorValidacion('archivos', 'Máximo ' + TOPE_ARCHIVOS_CIERRE + ' archivos por cierre.') };
  const todos = ids.length ? leer_(db, 'ARCHIVOS').filter((a) => a.solicitud_id === CARPETA_EVIDENCIA) : [];
  const archivos = ids.map((id) => todos.find((a) => a.archivo_id === id));
  if (archivos.some((a) => !a)) return { error: errorValidacion('archivos', 'Uno de los archivos no se encontró: vuelve a subirlo.') };
  if (comentario.length < 3) return { error: errorValidacion('comentario', 'Cuenta en una línea qué hiciste.') };
  if (exigirPrueba && !enlace && !archivos.length) {
    return { error: errorCodigo_('evidencia', 'Para marcarla cumplida deja una prueba: un enlace (Drive, correo, plataforma), una foto o un archivo. El texto solo no alcanza.', 'FALTA_PRUEBA') };
  }
  const filas = [];
  if (comentario && comentario !== enlace) filas.push({ tipo: 'comentario', contenido: comentario });
  if (enlace) filas.push({ tipo: 'enlace', contenido: enlace });
  archivos.forEach((a) => filas.push({ tipo: 'archivo', contenido: JSON.stringify(archivoEvidencia_(a)) }));
  return { filas };
}
function guardarEvidenciaCierre_(db, compromisoId, filas, por, cuando) {
  filas.forEach((x) => agregarFila_(db, 'CMP_EVIDENCIAS', { evidencia_id: uuid_(), compromiso_id: compromisoId, tipo: x.tipo, contenido: x.contenido, es_cierre: true, subido_por: por, subido_en: cuando, objetada_por: '', objetada_en: '', objecion_motivo: '' }));
}
function vistaEvidencia_(e) {
  const v = { evidencia_id: e.evidencia_id, tipo: e.tipo, contenido: e.contenido, es_cierre: verdadero_(e.es_cierre), subido_por: e.subido_por, subido_en: e.subido_en, objetada_en: e.objetada_en || '', objecion_motivo: e.objecion_motivo || '' };
  if (e.tipo === 'archivo') {
    try { v.archivo = JSON.parse(e.contenido); v.contenido = v.archivo.nombre || 'archivo'; } catch (err) { v.archivo = null; }
  }
  return v;
}

/** Regla 4: sin evidencia no se cierra; la fecha real la pone el servidor (no editable). El sistema decide a tiempo / con atraso. */
function cerrarCompromiso(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  const propio = esResponsable_(r, b.c);
  if (!propio && !r.gestiona) return errorForbidden('Solo un responsable del compromiso lo cierra.');
  // 2026-12-21: cerrar la tarea de otra persona exige motivo (queda en la bitácora).
  const motivoAjeno = propio ? '' : texto_(data.motivo, 600);
  if (!propio && motivoAjeno.length < 5) return errorValidacion('motivo', 'Es una tarea de otra persona: escribe por qué la cierras tú (queda en la bitácora).');
  const est = estadoHoy_(b.c, d).estado;
  if (est === 'borrador') return errorValidacion('compromiso_id', 'Una tarea sin fecha no se cierra: primero ponle fecha.');
  if (!abierto_(est)) return errorValidacion('compromiso_id', 'El compromiso ya está cerrado o anulado.');
  const ev = evidenciaCierre_(db, data.evidencia, true);
  if (ev.error) return ev.error;
  const ahora = ahora_();
  // Reinicio del 21-12: si sube la prueba dentro del plazo, recupera el cierre que tenía.
  const regulariza = enRegularizacion_(b.fila, hoy_());
  const cierre = regulariza ? b.fila.cierre_previo : ahora;
  guardarEvidenciaCierre_(db, b.fila.compromiso_id, ev.filas, r.email, ahora);
  const cambiosCierre = { fecha_cierre_real: cierre, cerrado_por: r.email, actualizado_por: r.email, actualizado_en: ahora };
  if (regulariza) cambiosCierre.regularizar_hasta = '';
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', b.fila.compromiso_id, cambiosCierre);
  bitacora_(db, 'compromiso', b.fila.compromiso_id, regulariza ? 'regularizar_prueba' : 'cerrar', est, cierre + (motivoAjeno ? ' · ' + motivoAjeno : ''), r.email);
  // Si tenía una reprogramación pendiente, ya no corresponde.
  (d.reprogs[b.fila.compromiso_id] || []).filter((x) => x.estado === 'PENDIENTE').forEach((x) => {
    actualizarFilaPorId_(db, 'CMP_REPROGRAMACIONES', 'reprogramacion_id', x.reprogramacion_id, { estado: 'RECHAZADA', resuelto_por: SISTEMA, resuelto_en: ahora, motivo_rechazo: 'El compromiso se cerró.' });
  });
  recalcularEstado_(db, b.fila.compromiso_id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, b.fila.compromiso_id);
  seguirEnMinuta_(db, b2.fila, true, r.email);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

/** Objeción a la evidencia (análisis B6): reabre el compromiso si su mes no está congelado. */
function objetarCierre(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  if (!puedeAprobar_(r, b.c, d)) return errorForbidden(r.gestiona ? mensajeAprobador_(r, b.c) : 'Solo el administrador o el Director objetan una evidencia.');
  if (!b.c.fecha_cierre_real) return errorValidacion('compromiso_id', 'El compromiso no está cerrado.');
  const q = M.periodoQueCuenta(b.c, hoy_());
  if (q && periodoCerrado_(db, q.id)) return errorValidacion('compromiso_id', 'Su mes (' + q.id + ') ya está cerrado: una corrección ahora es un ajuste auditado del Director.');
  const motivo = texto_(data.motivo, 600);
  if (!motivo) return errorValidacion('motivo', 'Indica por qué la evidencia no sirve.');
  const ahora = ahora_();
  leer_(db, 'CMP_EVIDENCIAS').filter((e) => e.compromiso_id === b.fila.compromiso_id && verdadero_(e.es_cierre) && !e.objetada_en)
    .forEach((e) => actualizarFilaPorId_(db, 'CMP_EVIDENCIAS', 'evidencia_id', e.evidencia_id, { objetada_por: r.email, objetada_en: ahora, objecion_motivo: motivo }));
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', b.fila.compromiso_id, { fecha_cierre_real: '', cerrado_por: '', actualizado_por: r.email, actualizado_en: ahora });
  bitacora_(db, 'compromiso', b.fila.compromiso_id, 'objetar_cierre', b.fila.fecha_cierre_real, motivo, r.email);
  recalcularEstado_(db, b.fila.compromiso_id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, b.fila.compromiso_id);
  seguirEnMinuta_(db, b2.fila, false, r.email);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

function solicitarReprogramacion(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  if (!esResponsable_(r, b.c) && !r.admin) return errorForbidden('Solo un responsable del compromiso pide reprogramarlo.');
  const est = estadoHoy_(b.c, d).estado;
  if (!abierto_(est)) return errorValidacion('compromiso_id', 'Solo se reprograma un compromiso publicado y abierto.');
  // 2026-12-21: el más plazo se pide antes de que venza (para que las fechas no se muevan después).
  if (enRegularizacion_(b.fila, hoy_())) return errorValidacion('compromiso_id', 'Esta tarea ya se hizo y solo le falta la prueba: súbela, no necesita más plazo.');
  if (est === 'vencido') return errorCodigo_('compromiso_id', 'Ya venció: el más plazo se pide antes de la fecha. Ciérrala con su prueba (cuenta con atraso); si la fecha estaba mal, pídele a la gestión que la corrija.', 'YA_VENCIDA');
  if ((d.reprogs[b.fila.compromiso_id] || []).some((x) => x.estado === 'PENDIENTE')) return errorValidacion('compromiso_id', 'Ya hay una reprogramación esperando aprobación.');
  const nueva = fecha_(data.fecha_nueva);
  if (!nueva) return errorValidacion('fecha_nueva', 'Indica la fecha nueva.');
  if (nueva <= hoy_() || nueva === b.c.fecha_limite) return errorValidacion('fecha_nueva', 'La fecha nueva debe ser posterior a hoy y distinta de la actual.');
  const motivo = texto_(data.motivo, 800);
  if (motivo.length < 5) return errorValidacion('motivo', 'La reprogramación requiere motivo (regla 6).');
  const numero = (d.reprogs[b.fila.compromiso_id] || []).filter((x) => x.estado === 'APROBADA').length + 1;
  const fila = { reprogramacion_id: uuid_(), compromiso_id: b.fila.compromiso_id, numero, fecha_anterior: b.c.fecha_limite, fecha_nueva: nueva, motivo, estado: 'PENDIENTE', solicitado_por: r.email, solicitado_en: ahora_(), resuelto_por: '', resuelto_en: '', motivo_rechazo: '' };
  agregarFila_(db, 'CMP_REPROGRAMACIONES', fila);
  bitacora_(db, 'compromiso', b.fila.compromiso_id, 'solicitar_reprogramacion', b.c.fecha_limite, nueva, r.email);
  const cfg = M.configurar(configPara_(db, M.periodoDe(hoy_()).id).valores);
  const aviso = numero > cfg.max_reprogramaciones_sin_castigo ? 'Es la reprogramación n.º ' + numero + ': si se aprueba, al cerrarse contará como «con atraso» (regla 6).' : '';
  return Object.assign({}, fila, { aviso });
}

function resolverReprogramacion(db, data, ctx) {
  const r = roles_(db, ctx);
  const rep = leer_(db, 'CMP_REPROGRAMACIONES').find((x) => x.reprogramacion_id === data.reprogramacion_id);
  if (!rep) return errorValidacion('reprogramacion_id', 'No existe la solicitud.');
  if (rep.estado !== 'PENDIENTE') return errorValidacion('reprogramacion_id', 'La solicitud ya se resolvió.');
  const d = datos_(db);
  const b = buscar_(d, rep.compromiso_id);
  if (!puedeAprobar_(r, b.c, d)) return errorForbidden(r.gestiona ? mensajeAprobador_(r, b.c) : 'Las reprogramaciones las aprueba el administrador o el Director.');
  const ahora = ahora_();
  if (!verdadero_(data.aprobar)) {
    const motivo = texto_(data.motivo, 600);
    if (!motivo) return errorValidacion('motivo', 'Indica por qué se rechaza.');
    actualizarFilaPorId_(db, 'CMP_REPROGRAMACIONES', 'reprogramacion_id', rep.reprogramacion_id, { estado: 'RECHAZADA', resuelto_por: r.email, resuelto_en: ahora, motivo_rechazo: motivo });
    bitacora_(db, 'compromiso', rep.compromiso_id, 'rechazar_reprogramacion', rep.fecha_anterior, rep.fecha_nueva + ' · ' + motivo, r.email);
    return { reprogramacion_id: rep.reprogramacion_id, estado: 'RECHAZADA' };
  }
  if (b.c.fecha_limite !== rep.fecha_anterior) return errorValidacion('reprogramacion_id', 'La fecha del compromiso cambió desde que se pidió: pide una nueva.');
  if (rep.fecha_nueva < hoy_()) return errorValidacion('reprogramacion_id', 'La fecha nueva ya pasó: pide una nueva.');
  actualizarFilaPorId_(db, 'CMP_REPROGRAMACIONES', 'reprogramacion_id', rep.reprogramacion_id, { estado: 'APROBADA', resuelto_por: r.email, resuelto_en: ahora });
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', rep.compromiso_id, {
    fecha_limite: rep.fecha_nueva, fecha_limite_original: b.fila.fecha_limite_original || rep.fecha_anterior, actualizado_por: r.email, actualizado_en: ahora
  });
  bitacora_(db, 'compromiso', rep.compromiso_id, 'aprobar_reprogramacion', rep.fecha_anterior, rep.fecha_nueva, r.email);
  recalcularEstado_(db, rep.compromiso_id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, rep.compromiso_id);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

function marcarBloqueado(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  const responsable = b.c.responsables_principales.find((e) => esMio_(r, e));
  if (!responsable) return errorForbidden('Solo un responsable marca «bloqueado por».');
  if (!abierto_(estadoHoy_(b.c, d).estado)) return errorValidacion('compromiso_id', 'Solo se marca un compromiso publicado y abierto.');
  const quien = norm_(data.bloqueado_por_email);
  if (!quien || quien.indexOf('@') === -1) return errorValidacion('bloqueado_por_email', 'Indica a la persona de la que depende.');
  if (b.c.responsables_principales.indexOf(quien) !== -1) return errorValidacion('bloqueado_por_email', 'No puede estar bloqueado por un responsable del mismo compromiso.');
  if (!d.cuentas[quien]) return errorValidacion('bloqueado_por_email', 'Esa persona no tiene cuenta en SIGSO.');
  const motivo = texto_(data.motivo, 800);
  if (motivo.length < 5) return errorValidacion('motivo', 'Explica qué depende de esa persona.');
  if ((d.bloqueos[b.fila.compromiso_id] || []).some((x) => norm_(x.responsable_email) === responsable && x.estado !== 'RECHAZADO')) return errorValidacion('compromiso_id', 'Ya marcaste un bloqueo en este compromiso.');
  const fila = { bloqueo_id: uuid_(), compromiso_id: b.fila.compromiso_id, responsable_email: responsable, bloqueado_por_email: quien, motivo, estado: 'PENDIENTE', marcado_en: ahora_(), resuelto_por: '', resuelto_en: '', compromiso_trasladado_id: '' };
  agregarFila_(db, 'CMP_BLOQUEOS', fila);
  bitacora_(db, 'compromiso', b.fila.compromiso_id, 'marcar_bloqueo', '', quien + ' · ' + motivo, r.email);
  return fila;
}

/** Regla 7: validado, sale del cálculo del responsable y se crea (o asocia) uno a cargo de quien bloqueó, que sí cuenta. */
function resolverBloqueo(db, data, ctx) {
  const r = roles_(db, ctx);
  const bl = leer_(db, 'CMP_BLOQUEOS').find((x) => x.bloqueo_id === data.bloqueo_id);
  if (!bl) return errorValidacion('bloqueo_id', 'No existe el bloqueo.');
  if (bl.estado !== 'PENDIENTE') return errorValidacion('bloqueo_id', 'El bloqueo ya se resolvió.');
  const d = datos_(db);
  const b = buscar_(d, bl.compromiso_id);
  if (!puedeAprobar_(r, b.c, d)) return errorForbidden(r.gestiona ? mensajeAprobador_(r, b.c) : 'Los bloqueos los valida el administrador o el Director.');
  const ahora = ahora_();
  if (!verdadero_(data.validar)) {
    actualizarFilaPorId_(db, 'CMP_BLOQUEOS', 'bloqueo_id', bl.bloqueo_id, { estado: 'RECHAZADO', resuelto_por: r.email, resuelto_en: ahora });
    bitacora_(db, 'compromiso', bl.compromiso_id, 'rechazar_bloqueo', '', texto_(data.motivo, 600), r.email);
    return { bloqueo_id: bl.bloqueo_id, estado: 'RECHAZADO' };
  }
  const cfg = M.configurar(configPara_(db, M.periodoDe(hoy_()).id).valores);
  if (cfg.bloqueo_propio_equipo === 'no_validar' && jefeDe_(db, bl.bloqueado_por_email) === norm_(bl.responsable_email)) {
    return errorCodigo_('bloqueo_id', 'Quien bloqueó es del propio equipo del responsable: con la regla vigente, el compromiso sigue contando para la jefatura.', 'BLOQUEO_PROPIO_EQUIPO');
  }
  let trasladado = '';
  if (data.compromiso_asociado_id) {
    const asoc = buscar_(d, data.compromiso_asociado_id);
    if (!asoc || asoc.c.responsables_principales.indexOf(norm_(bl.bloqueado_por_email)) === -1) return errorValidacion('compromiso_asociado_id', 'El compromiso asociado debe ser de la persona que bloqueó.');
    trasladado = asoc.fila.compromiso_id;
  } else {
    const nuevo = {
      compromiso_id: uuid_(), codigo: siguienteCodigo_(db, hoy_().slice(0, 4)),
      texto: 'Destrabar: ' + b.fila.texto, detalle: 'Bloqueo validado de ' + b.fila.codigo + ': ' + bl.motivo,
      origen_tipo: 'bloqueo', origen_ref: b.fila.codigo, responsables: [norm_(bl.bloqueado_por_email)], apoyos: [norm_(bl.responsable_email)],
      plazo_texto: '', fecha_limite: b.c.fecha_limite, fecha_limite_original: '', estado: '', avance_en: '', fecha_cierre_real: '', cerrado_por: '',
      anulado_en: '', anulado_por: '', anulado_motivo: '', relacionado_con: b.fila.compromiso_id, bloqueo_de: b.fila.compromiso_id,
      creado_por: r.email, creado_en: ahora, actualizado_por: r.email, actualizado_en: ahora, activa: true
    };
    agregarFila_(db, 'CMP_COMPROMISOS', nuevo);
    bitacora_(db, 'compromiso', nuevo.compromiso_id, 'crear_por_bloqueo', '', b.fila.codigo, r.email);
    trasladado = nuevo.compromiso_id;
    recalcularEstado_(db, nuevo.compromiso_id, r.email);
  }
  actualizarFilaPorId_(db, 'CMP_BLOQUEOS', 'bloqueo_id', bl.bloqueo_id, { estado: 'VALIDADO', resuelto_por: r.email, resuelto_en: ahora, compromiso_trasladado_id: trasladado });
  bitacora_(db, 'compromiso', bl.compromiso_id, 'validar_bloqueo', '', bl.bloqueado_por_email + ' → ' + trasladado, r.email);
  return { bloqueo_id: bl.bloqueo_id, estado: 'VALIDADO', compromiso_trasladado_id: trasladado };
}

function anularCompromiso(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  const est = estadoHoy_(b.c, d).estado;
  // Un borrador lo puede descartar el administrador (nunca entró a ningún conteo).
  if (est !== 'borrador' && !puedeAprobar_(r, b.c, d)) return errorForbidden(r.gestiona ? mensajeAprobador_(r, b.c) : 'Anular requiere la aprobación del administrador o del Director.');
  if (est === 'borrador' && !r.gestiona) return errorForbidden('Solo la gestión del módulo descarta borradores.');
  if (est === 'cumplido_a_tiempo' || est === 'cumplido_con_atraso') return errorValidacion('compromiso_id', 'Un compromiso cumplido no se anula.');
  if (est === 'anulado') return errorValidacion('compromiso_id', 'Ya está anulado.');
  const motivo = texto_(data.motivo, 800);
  if (motivo.length < 5) return errorValidacion('motivo', 'Anular requiere motivo.');
  const q = M.periodoQueCuenta(b.c, hoy_());
  if (q && periodoCerrado_(db, q.id)) return errorValidacion('compromiso_id', 'Ya contó en un mes cerrado (' + q.id + '): no se anula.');
  const ahora = ahora_();
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', b.fila.compromiso_id, { anulado_en: ahora, anulado_por: r.email, anulado_motivo: motivo, actualizado_por: r.email, actualizado_en: ahora });
  bitacora_(db, 'compromiso', b.fila.compromiso_id, 'anular', est, motivo, r.email);
  recalcularEstado_(db, b.fila.compromiso_id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, b.fila.compromiso_id);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

// ---------------------------------------------------------------- control de la gestión (20-12-2026)
// Pedido de Luis: con su usuario administrador quiere «observar, editar y
// controlar» las tareas de todos: cambiar fechas y estados. Siempre con motivo
// (queda en la bitácora con su nombre), nunca sobre lo propio y nunca sobre lo
// que ya contó en un mes cerrado.
function controlGestion_(db, r, data) {
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return { error: errorValidacion('compromiso_id', 'No existe la tarea.') };
  if (!r.gestiona) return { error: errorForbidden('Solo el Director o el administrador del módulo corrigen tareas.') };
  if (esResponsable_(r, b.c)) return { error: errorForbidden('Es una tarea tuya: la corrige otra persona de la gestión.') };
  const motivo = texto_(data.motivo, 600);
  if (motivo.length < 5) return { error: errorValidacion('motivo', 'Escribe el motivo del cambio (queda en la bitácora).') };
  const q = M.periodoQueCuenta(b.c, hoy_());
  if (q && periodoCerrado_(db, q.id)) return { error: errorValidacion('compromiso_id', 'Ya contó en un mes cerrado (' + q.id + '): no se cambia.') };
  return { d, b, motivo, est: estadoHoy_(b.c, d).estado };
}
function rechazarPedidosPendientes_(db, d, compromisoId, motivo, ahora) {
  (d.reprogs[compromisoId] || []).filter((x) => x.estado === 'PENDIENTE').forEach((x) => {
    actualizarFilaPorId_(db, 'CMP_REPROGRAMACIONES', 'reprogramacion_id', x.reprogramacion_id, { estado: 'RECHAZADA', resuelto_por: SISTEMA, resuelto_en: ahora, motivo_rechazo: motivo });
  });
}

/**
 * Cambiar la fecha límite. data = { compromiso_id, fecha_limite, motivo, como_reprogramacion }.
 * Corrección (por defecto): la fecha estaba mal; no cuenta como reprogramación.
 * Como reprogramación: queda aprobada a nombre de quien la hace y cuenta para la regla 6.
 */
function cambiarFecha(db, data, ctx) {
  const r = roles_(db, ctx);
  const x = controlGestion_(db, r, data);
  if (x.error) return x.error;
  const { d, b, motivo, est } = x;
  if (est === 'anulado') return errorValidacion('compromiso_id', 'Está anulada: no tiene fecha que cambiar.');
  const nueva = fecha_(data.fecha_limite);
  if (!nueva) return errorValidacion('fecha_limite', 'Elige la fecha nueva.');
  if (periodoCerrado_(db, M.periodoDe(nueva).id)) return errorValidacion('fecha_limite', 'La fecha nueva cae en un mes cerrado.');
  const id = b.fila.compromiso_id;
  const vigente = M.fechaVigenteEn(b.c, hoy_()) || '';
  if (nueva === vigente) return errorValidacion('fecha_limite', 'Es la misma fecha que tiene.');
  const ahora = ahora_();
  const reprogs = d.reprogs[id] || [];
  const aprobadas = reprogs.filter((y) => y.estado === 'APROBADA').sort((a, c) => (Number(a.numero) || 0) - (Number(c.numero) || 0));
  const comoReprog = verdadero_(data.como_reprogramacion) && !!vigente;
  if (comoReprog) {
    const numero = reprogs.reduce((m, y) => Math.max(m, Number(y.numero) || 0), 0) + 1;
    agregarFila_(db, 'CMP_REPROGRAMACIONES', {
      reprogramacion_id: uuid_(), compromiso_id: id, numero, fecha_anterior: vigente, fecha_nueva: nueva, motivo, estado: 'APROBADA',
      solicitado_por: r.email, solicitado_en: ahora, resuelto_por: r.email, resuelto_en: ahora, motivo_rechazo: ''
    });
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, { fecha_limite: nueva, fecha_limite_original: b.fila.fecha_limite_original || vigente, actualizado_por: r.email, actualizado_en: ahora });
  } else if (aprobadas.length) {
    // La última reprogramación aprobada es la que manda: se corrige su fecha.
    const ult = aprobadas[aprobadas.length - 1];
    actualizarFilaPorId_(db, 'CMP_REPROGRAMACIONES', 'reprogramacion_id', ult.reprogramacion_id, { fecha_nueva: nueva });
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, { fecha_limite: nueva, actualizado_por: r.email, actualizado_en: ahora });
  } else {
    const cambios = { fecha_limite: nueva, actualizado_por: r.email, actualizado_en: ahora };
    if (b.fila.fecha_limite_original) cambios.fecha_limite_original = nueva;
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, cambios);
  }
  rechazarPedidosPendientes_(db, d, id, 'La fecha la cambió la gestión del módulo.', ahora);
  bitacora_(db, 'compromiso', id, comoReprog ? 'reprogramar_gestion' : 'corregir_fecha', vigente, nueva + ' · ' + motivo, r.email);
  recalcularEstado_(db, id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, id);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

/**
 * Cambiar el estado. data = { compromiso_id, estado: 'abierta'|'cumplida'|'anulada', motivo,
 * fecha_cierre? (cumplida: el día en que se hizo, hasta hoy), enlace?, archivos? }.
 */
function cambiarEstado(db, data, ctx) {
  const r = roles_(db, ctx);
  const a = String(data.estado || '');
  if (['abierta', 'cumplida', 'anulada'].indexOf(a) === -1) return errorValidacion('estado', 'Elige el estado: abierta, cumplida o anulada.');
  if (a === 'anulada') {
    const y = controlGestion_(db, r, data);
    if (y.error) return y.error;
    return anularCompromiso(db, { compromiso_id: data.compromiso_id, motivo: data.motivo }, ctx);
  }
  const x = controlGestion_(db, r, data);
  if (x.error) return x.error;
  const { d, b, motivo, est } = x;
  const id = b.fila.compromiso_id;
  const ahora = ahora_();
  if (a === 'abierta') {
    if (abierto_(est) || est === 'borrador') return errorValidacion('estado', 'Ya está abierta.');
    const cambios = { actualizado_por: r.email, actualizado_en: ahora };
    if (b.fila.fecha_cierre_real) {
      leer_(db, 'CMP_EVIDENCIAS').filter((e) => e.compromiso_id === id && verdadero_(e.es_cierre) && !e.objetada_en)
        .forEach((e) => actualizarFilaPorId_(db, 'CMP_EVIDENCIAS', 'evidencia_id', e.evidencia_id, { objetada_por: r.email, objetada_en: ahora, objecion_motivo: 'Reabierta: ' + motivo }));
      Object.assign(cambios, { fecha_cierre_real: '', cerrado_por: '' });
    }
    if (b.fila.anulado_en) Object.assign(cambios, { anulado_en: '', anulado_por: '', anulado_motivo: '' });
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, cambios);
    bitacora_(db, 'compromiso', id, 'reabrir', est, motivo, r.email);
    recalcularEstado_(db, id, r.email);
    const d2 = datos_(db); const b2 = buscar_(d2, id);
    seguirEnMinuta_(db, b2.fila, false, r.email);
    return vistaCompromiso_(b2.fila, b2.c, d2);
  }
  // cumplida: la registra la gestión, con el día en que se hizo.
  if (!abierto_(est)) return errorValidacion('estado', est === 'borrador' ? 'Primero ponle fecha: un borrador no se cierra.' : 'Solo se marca cumplida una tarea abierta.');
  const dia = fecha_(data.fecha_cierre) || hoy_();
  if (dia > hoy_()) return errorValidacion('fecha_cierre', 'El día en que se hizo no puede ser futuro.');
  if (periodoCerrado_(db, M.periodoDe(dia).id)) return errorValidacion('fecha_cierre', 'Ese día cae en un mes cerrado.');
  const ev = evidenciaCierre_(db, { comentario: 'Registrada por la gestión: ' + motivo, enlace: data.enlace, archivos: data.archivos }, false);
  if (ev.error) return ev.error;
  const cierre = dia === hoy_() ? ahora : dia + 'T16:00:00.000Z';
  guardarEvidenciaCierre_(db, id, ev.filas, r.email, ahora);
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, { fecha_cierre_real: cierre, cerrado_por: r.email, actualizado_por: r.email, actualizado_en: ahora });
  rechazarPedidosPendientes_(db, d, id, 'La tarea se cerró.', ahora);
  bitacora_(db, 'compromiso', id, 'cerrar_gestion', est, dia + ' · ' + motivo, r.email);
  recalcularEstado_(db, id, r.email);
  const d2 = datos_(db); const b2 = buscar_(d2, id);
  seguirEnMinuta_(db, b2.fila, true, r.email);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

// ---------------------------------------------------------------- listas
function visiblesPara_(db, r, d) {
  if (r.gestiona) return d.filas;
  const equipo = r.jefatura ? equipoDe_(db, r.email) : [];
  return d.filas.filter((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    return puedeVer_(db, r, c, f) || c.responsables_principales.some((e) => equipo.indexOf(e) !== -1);
  });
}

/** Lista + conteo por estado CUADRADO (§11). Filtros: persona, estado, periodo_id, texto. */
function listarCompromisos(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const d = datos_(db);
  const persona = norm_(data.persona);
  const q = data.periodo_id ? M.periodoPorId(data.periodo_id) : null;
  if (data.periodo_id && !q) return errorValidacion('periodo_id', 'Mes inválido (AAAA-MM).');
  const buscarTxt = texto_(data.texto, 100).toLowerCase();
  let vistas = visiblesPara_(db, r, d).map((f) => vistaCompromiso_(f, d.motor.find((x) => x.id === f.compromiso_id), d));
  if (persona) vistas = vistas.filter((v) => v.responsables.some((x) => x.email === persona));
  if (data.tipo === 'fija' || data.tipo === 'variable') vistas = vistas.filter((v) => v.tipo === data.tipo);
  if (q) vistas = vistas.filter((v) => v.periodo === q.id);
  if (buscarTxt) vistas = vistas.filter((v) => (v.codigo + ' ' + v.texto).toLowerCase().indexOf(buscarTxt) !== -1);
  const cuad = M.cuadratura(vistas.map((v) => v.estado));
  if (data.estado) vistas = vistas.filter((v) => v.estado === data.estado);
  vistas.sort((a, b) => (a.fecha_limite || '9999') < (b.fecha_limite || '9999') ? -1 : (a.fecha_limite || '9999') > (b.fecha_limite || '9999') ? 1 : (a.codigo < b.codigo ? -1 : 1));
  return { compromisos: vistas, cuadratura: cuad, filtro_estado: data.estado || '' };
}

function getCompromiso(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe el compromiso.');
  if (!puedeVer_(db, r, b.c, b.fila)) return errorForbidden('No puedes ver este compromiso.');
  const evidencias = leer_(db, 'CMP_EVIDENCIAS').filter((e) => e.compromiso_id === b.fila.compromiso_id).map(vistaEvidencia_);
  const bit = r.gestiona ? leer_(db, 'CMP_BITACORA').filter((x) => x.entidad_id === b.fila.compromiso_id) : [];
  return vistaCompromiso_(b.fila, b.c, d, {
    evidencias, bitacora: bit,
    puede: {
      avanzar: (esResponsable_(r, b.c) || r.gestiona), cerrar: (esResponsable_(r, b.c) || r.gestiona),
      reprogramar: (esResponsable_(r, b.c) || r.gestiona), bloquear: esResponsable_(r, b.c),
      aprobar: puedeAprobar_(r, b.c, d), editar: r.gestiona,
      // 20-12: la gestión corrige fecha y estado de lo ajeno (con motivo, queda en la bitácora).
      corregir: r.gestiona && !esResponsable_(r, b.c)
    }
  });
}

/** «Mis compromisos» (SPEC §9 «Mi trabajo»): vencidos, esta semana, próximas, más adelante; y los borradores aparte. */
function misCompromisos(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.correos.length) return errorForbidden('Sesión sin correo.');
  const d = datos_(db);
  const hoy = hoy_();
  const finSemana = M.sumarDias(hoy, (7 - M.diaSemana(hoy)) % 7);
  const grupos = { vencidos: [], esta_semana: [], proximas: [], mas_adelante: [], borradores: [], cerrados_recientes: [] };
  d.filas.forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    if (!esResponsable_(r, c)) return;
    const v = vistaCompromiso_(f, c, d);
    if (v.estado === 'anulado') return;
    if (v.estado === 'borrador') grupos.borradores.push(v);
    else if (v.estado === 'vencido') grupos.vencidos.push(v);
    else if (v.estado === 'cumplido_a_tiempo' || v.estado === 'cumplido_con_atraso') { if (v.fecha_cierre_real && v.fecha_cierre_real >= M.sumarDias(hoy, -15)) grupos.cerrados_recientes.push(v); }
    else if (v.fecha_limite <= finSemana) grupos.esta_semana.push(v);
    else if (v.fecha_limite <= M.sumarDias(hoy, 21)) grupos.proximas.push(v);
    else grupos.mas_adelante.push(v);
  });
  Object.keys(grupos).forEach((k) => grupos[k].sort((a, b) => ((a.fecha_limite || '9999') < (b.fecha_limite || '9999') ? -1 : 1)));
  return Object.assign({ hoy }, grupos);
}

function proximosVencimientos(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const d = datos_(db);
  const hoy = hoy_();
  const hasta = M.sumarDias(hoy, Number(data.dias) > 0 ? Math.min(Number(data.dias), 60) : 7);
  const porResp = {};
  visiblesPara_(db, r, d).forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    const v = vistaCompromiso_(f, c, d);
    if ((v.estado !== 'pendiente' && v.estado !== 'en_curso') || v.fecha_limite > hasta) return;
    v.responsables.forEach((x) => { (porResp[x.email] = porResp[x.email] || { email: x.email, nombre: x.nombre, compromisos: [] }).compromisos.push(v); });
  });
  return { desde: hoy, hasta, responsables: Object.keys(porResp).map((k) => porResp[k]).sort((a, b) => (a.nombre < b.nombre ? -1 : 1)) };
}

// ---------------------------------------------------------------- tablero y detalle
function sinDetalle_(t) {
  const x = Object.assign({}, t);
  if (x.resultado) { x.resultado = Object.assign({}, x.resultado); delete x.resultado.detalle; }
  return x;
}
function anteriores_(db, periodoId) {
  const prev = M.periodoAnterior(M.periodoPorId(periodoId)).id;
  const m = {};
  leer_(db, 'CMP_RESULTADOS').filter((x) => x.periodo_id === prev).forEach((x) => { m[norm_(x.persona_email)] = x.pct_total === '' ? null : x.pct_total; });
  return m;
}
function tableroCongelado_(db, periodo, d) {
  const resultados = leer_(db, 'CMP_RESULTADOS').filter((x) => x.periodo_id === periodo.periodo_id);
  const porId = personasPorId_(d.personas);
  const anteriores = anteriores_(db, periodo.periodo_id);
  const tarjetas = resultados.filter((x) => porId[norm_(x.persona_email)] && porId[norm_(x.persona_email)].es_jefatura).map((x) => {
    const p = porId[norm_(x.persona_email)];
    const prev = anteriores[norm_(x.persona_email)];
    const pct = x.pct_total === '' ? null : x.pct_total;
    const detalle = objeto_(x.detalle_json);
    return {
      persona_id: p.id, nombre: p.nombre, area: p.area, pct_total: pct, pct_total_mostrado: x.pct_total_mostrado === '' ? null : x.pct_total_mostrado,
      pct_fijas: numONulo_(x.pct_fijas), pct_variables: numONulo_(x.pct_variables),
      semaforo: x.semaforo, sin_medicion: verdadero_(x.sin_medicion),
      diferencia: prev !== undefined && prev !== null && pct !== null ? M.mostrar(pct) - M.mostrar(prev) : null,
      vencidos: arreglo_(detalle.compromisos).filter((f) => f.estado === 'vencido').length, n: objeto_(x.n)
    };
  }).sort((a, b) => ((porId[a.persona_id].orden || 0) - (porId[b.persona_id].orden || 0)) || (a.nombre < b.nombre ? -1 : 1));
  return conTareas_({ periodo: M.periodoPorId(periodo.periodo_id), provisional: false, cerrado_en: periodo.cerrado_en, cerrado_por: periodo.cerrado_por, cuadratura: objeto_(periodo.cuadratura), tarjetas, publicable: true, errores: [] }, d);
}
function puedeVerTablero_(r) { return r.gestiona || r.jefatura; }
function numONulo_(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }

/** Tablero del mes (§9). Cerrada: lo congelado. Abierta: provisional, calculado ahora. Si no cuadra, no se publica. */
function tablero(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!puedeVerTablero_(r)) return errorForbidden('El tablero lo ven las jefaturas, el administrador y el Director.');
  const periodoId = data.periodo_id ? M.idPeriodo(data.periodo_id) : M.periodoDe(hoy_()).id;
  if (!periodoId) return errorValidacion('periodo_id', 'Mes inválido (AAAA-MM).');
  const d = datos_(db);
  const cerrado = periodoCerrado_(db, periodoId);
  if (cerrado) return recortarTablero_(db, tableroCongelado_(db, cerrado, d), r, d);
  const t = M.tablero(entradaMotor_(db, d, periodoId, { anteriores: anteriores_(db, periodoId) }));
  t.tarjetas.sort((a, b) => ((personasPorId_(d.personas)[a.persona_id].orden || 0) - (personasPorId_(d.personas)[b.persona_id].orden || 0)) || (a.nombre < b.nombre ? -1 : 1));
  t.tarjetas = t.tarjetas.map(sinDetalle_);
  conTareas_(t, d);
  if (!t.publicable) {
    const avisados = avisarNoCuadra_(db, periodoId, t.errores);
    if (!r.gestiona) return errorCodigo_('periodo_id', 'El tablero no cuadra y no se publica; ' + (avisados ? 'se avisó por correo al administrador del módulo.' : 'avisa al administrador del módulo.'), 'NO_CUADRA');
  }
  return recortarTablero_(db, t, r, d);
}

function detalleJefatura(db, data, ctx) {
  const r = roles_(db, ctx);
  const persona = norm_(data.persona_email || r.email);
  const periodoId = data.periodo_id ? M.idPeriodo(data.periodo_id) : M.periodoDe(hoy_()).id;
  if (!periodoId) return errorValidacion('periodo_id', 'Mes inválido (AAAA-MM).');
  const d = datos_(db);
  const p = personasPorId_(d.personas)[persona];
  if (!p) return errorValidacion('persona_email', 'Esa persona no está en el módulo.');
  // 2026-12-20: las tareas de una persona las ven ella, su jefatura directa,
  // el administrador y el Director. Entre jefaturas se comparte solo el % (en
  // el resumen), no las tareas: antes cualquier jefatura abría la ficha de otra.
  const permitido = puedeVerPersona_(db, r, persona, p);
  if (!permitido) return errorForbidden('Las tareas de otra jefatura no se comparten: en el resumen ves solo su %.');
  const cerrado = periodoCerrado_(db, periodoId);
  let resultado;
  if (cerrado) {
    const x = leer_(db, 'CMP_RESULTADOS').find((y) => y.periodo_id === periodoId && norm_(y.persona_email) === persona);
    if (!x) return errorValidacion('persona_email', 'Esa persona no tiene resultado en el mes cerrado.');
    resultado = {
      persona_id: persona, periodo_id: periodoId, provisional: false, pct_compromisos: x.pct_compromisos === '' ? null : x.pct_compromisos,
      pct_funciones: x.pct_funciones === '' ? null : x.pct_funciones, pct_equipo: x.pct_equipo === '' ? null : x.pct_equipo,
      pct_fijas: numONulo_(x.pct_fijas), pct_variables: numONulo_(x.pct_variables),
      pct_total: x.pct_total === '' ? null : x.pct_total, pct_total_mostrado: x.pct_total_mostrado === '' ? null : x.pct_total_mostrado,
      semaforo: x.semaforo, sin_medicion: verdadero_(x.sin_medicion), n: objeto_(x.n), detalle: objeto_(x.detalle_json)
    };
  } else {
    resultado = M.resultadoPersona(persona, entradaMotor_(db, d, periodoId));
  }
  // Enriquecer las filas de compromisos con su texto (lo que se proyecta en la reunión).
  const porCodigo = {};
  d.filas.forEach((f) => { porCodigo[f.codigo] = f; });
  const filas = arreglo_(resultado.detalle && resultado.detalle.compromisos).map((f) => {
    const fila = porCodigo[f.compromiso];
    return Object.assign({}, f, fila ? { compromiso_id: fila.compromiso_id, texto: fila.texto } : {});
  });
  const bloqueos = [];
  Object.keys(d.bloqueos).forEach((id) => d.bloqueos[id].forEach((b) => {
    if (norm_(b.responsable_email) === persona || norm_(b.bloqueado_por_email) === persona) {
      const f = d.filas.find((x) => x.compromiso_id === id);
      bloqueos.push({ bloqueo_id: b.bloqueo_id, codigo: f ? f.codigo : '', texto: f ? f.texto : '', responsable: d.nombres[norm_(b.responsable_email)] || b.responsable_email,
        bloqueado_por: d.nombres[norm_(b.bloqueado_por_email)] || b.bloqueado_por_email, motivo: b.motivo, estado: b.estado });
    }
  }));
  const cfgP = M.configurar(cerrado ? objeto_(resultado.detalle && resultado.detalle.config) : configPara_(db, periodoId).valores);
  const pesos = cfgP.pesos;
  const pa = resultado.pesos_normalizados || null;
  // 2026-12-17 (D2 A): fijas + variables = el %; su gente se muestra pero no suma.
  const componentes = cfgP.formula === 'fijas_variables' ? [
    { clave: 'fijas', pct: resultado.pct_fijas === undefined ? null : resultado.pct_fijas, n: objeto_(resultado.n).fijas || 0, suma: true },
    { clave: 'variables', pct: resultado.pct_variables === undefined ? null : resultado.pct_variables, n: objeto_(resultado.n).variables || 0, suma: true },
    { clave: 'equipo', pct: resultado.pct_equipo, n: objeto_(resultado.n).equipo || 0, suma: false }
  ] : [
    { clave: 'compromisos', pct: resultado.pct_compromisos, peso: pesos.compromisos, peso_aplicado: pa ? pa.compromisos || 0 : null },
    { clave: 'funciones', pct: resultado.pct_funciones, peso: pesos.funciones, peso_aplicado: pa ? pa.funciones || 0 : null },
    { clave: 'equipo', pct: resultado.pct_equipo, peso: pesos.equipo, peso_aplicado: pa ? pa.equipo || 0 : null }
  ];
  return {
    persona: { email: p.id, nombre: p.nombre, area: p.area, cargo: p.cargo, es_jefatura: p.es_jefatura },
    periodo: M.periodoPorId(periodoId), provisional: !cerrado,
    formula: cfgP.formula, componentes,
    plantillas: plantillasDe_(db, d, persona, periodoId),
    pct_total: resultado.pct_total, pct_total_mostrado: resultado.pct_total_mostrado, semaforo: resultado.semaforo, sin_medicion: resultado.sin_medicion,
    cuadratura: resultado.cuadratura || null,
    compromisos: filas,
    funciones: arreglo_(resultado.detalle && resultado.detalle.funciones),
    equipo: arreglo_(resultado.detalle && resultado.detalle.equipo).map((e) => Object.assign({}, e, { nombre: d.nombres[e.persona_id] || e.nombre || e.persona_id, tareas: conteoTareas_(d, e.persona_id, periodoId) })),
    bloqueos,
    resumen_tareas: conteoTareas_(d, persona, periodoId),
    tareas: tareasDe_(d, persona)
  };
}

// ---------------------------------------------------------------- importación (§11 importarCompromisos)
/**
 * data.archivo = JSON con el formato de compromisos_abiertos.json;
 * data.mapa_personas = { 'P01': 'correo@…', … } (los id del archivo → correos reales);
 * data.simular = true → solo el análisis, sin escribir.
 * Idempotente: un código que ya existe no se vuelve a crear.
 */
function importarCompromisos(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.admin) return errorForbidden('La importación la hace el administrador del módulo.');
  const archivo = objeto_(data.archivo);
  if (!arreglo_(archivo.compromisos).length) return errorValidacion('archivo', 'El archivo no trae compromisos.');
  const mapa = objeto_(data.mapa_personas);
  const cuentas = cuentasActivas_(db);
  const ids = new Set();
  archivo.compromisos.forEach((c) => arreglo_(c.responsables_principales).forEach((x) => { if (x && x.id && !GENERICOS.test(String(x.nombre || '').trim())) ids.add(x.id); }));
  const sinMapa = Array.from(ids).filter((id) => !norm_(mapa[id]));
  if (sinMapa.length) return errorCodigo_('mapa_personas', 'Falta el correo de: ' + sinMapa.join(', ') + '.', 'FALTA_MAPA', { faltan: sinMapa });
  const personas = Array.from(ids).map((id) => ({ id, nombre: id, tiene_cuenta: !!cuentas[norm_(mapa[id])] }));
  const analisis = analizarImportacion(archivo, { personas, hoy: hoy_(), config: configPara_(db, M.periodoDe(hoy_()).id).valores });
  if (verdadero_(data.simular)) return Object.assign({ simulado: true }, analisis);
  const existentes = new Set(leer_(db, 'CMP_COMPROMISOS').map((c) => c.codigo));
  const creados = [];
  const omitidos = [];
  const ahora = ahora_();
  analisis.filas.forEach((f) => {
    if (f.resultado === 'rechazado') return;
    if (existentes.has(f.codigo)) { omitidos.push(f.codigo); return; }
    const c = archivo.compromisos.find((x) => x.codigo === f.codigo);
    const mapaApoyo = (a) => (mapa[a.id] ? norm_(mapa[a.id]) : (a.nombre || a.id));
    const fila = {
      compromiso_id: uuid_(), codigo: c.codigo, texto: texto_(c.texto, 400), detalle: texto_(c.detalle || c.nota || '', 3000),
      origen_tipo: 'minuta_importada', origen_ref: texto_(c.origen_ref, 200),
      responsables: arreglo_(c.responsables_principales).map((x) => norm_(mapa[x.id])),
      apoyos: arreglo_(c.apoyos).map(mapaApoyo).filter(Boolean),
      plazo_texto: texto_(c.plazo_original, 120), fecha_limite: fecha_(c.fecha_limite), fecha_limite_original: '', estado: '', avance_en: '',
      fecha_cierre_real: '', cerrado_por: '', anulado_en: '', anulado_por: '', anulado_motivo: '', relacionado_con: '', bloqueo_de: '',
      creado_por: r.email, creado_en: ahora, actualizado_por: r.email, actualizado_en: ahora, activa: true
    };
    agregarFila_(db, 'CMP_COMPROMISOS', fila);
    bitacora_(db, 'compromiso', fila.compromiso_id, 'importar', '', JSON.stringify({ codigo: fila.codigo, fecha_limite: fila.fecha_limite }), r.email);
    recalcularEstado_(db, fila.compromiso_id, r.email);
    creados.push(fila.codigo);
  });
  return Object.assign({ simulado: false, creados, omitidos }, analisis);
}

// ---------------------------------------------------------------- cierre del mes y proceso diario
function cerrarPeriodo_(db, periodoId, por) {
  const q = M.periodoPorId(periodoId);
  if (!q) return errorValidacion('periodo_id', 'Mes inválido (AAAA-MM).');
  periodoId = q.id;
  if (hoy_() <= q.fin) return errorValidacion('periodo_id', 'El mes ' + periodoId + ' todavía no termina (corte: ' + q.fin + ' 23:59).');
  if (periodoCerrado_(db, periodoId)) return errorValidacion('periodo_id', 'El mes ya está cerrado.');
  const d = datos_(db);
  const cfg = configPara_(db, periodoId);
  const t = M.tablero(entradaMotor_(db, d, periodoId, { cerrada: true }));
  if (!t.publicable) {
    bitacora_(db, 'periodo', periodoId, 'cierre_bloqueado', '', JSON.stringify(t.errores), por);
    avisarNoCuadra_(db, periodoId, t.errores);
    return errorCodigo_('periodo_id', 'No cuadra: no se congela. ' + t.errores.join(' · '), 'NO_CUADRA', { errores: t.errores });
  }
  const ahora = ahora_();
  // Se congela a TODAS las personas del módulo y responsables (no solo las tarjetas): el trimestre las necesita.
  const ent = entradaMotor_(db, d, periodoId, { cerrada: true });
  const ctxMotor = ent;
  d.personas.forEach((p) => {
    const res = M.resultadoPersona(p.id, ctxMotor);
    if (!p.en_modulo && res.cuadratura.total === 0) return;
    agregarFila_(db, 'CMP_RESULTADOS', {
      resultado_id: uuid_(), periodo_id: periodoId, persona_email: p.id,
      pct_compromisos: res.pct_compromisos, pct_funciones: res.pct_funciones, pct_equipo: res.pct_equipo, pct_total: res.pct_total,
      pct_total_mostrado: res.pct_total_mostrado, semaforo: res.semaforo, sin_medicion: res.sin_medicion, n: res.n,
      detalle_json: res.detalle, calculado_en: ahora, pct_fijas: res.pct_fijas, pct_variables: res.pct_variables
    });
  });
  agregarFila_(db, 'CMP_PERIODOS', { periodo_id: periodoId, inicio: q.inicio, fin: q.fin, estado: 'CERRADO', config_id: cfg.config_id, cuadratura: t.cuadratura, cerrado_por: por, cerrado_en: ahora });
  bitacora_(db, 'periodo', periodoId, 'cerrar', '', t.cuadratura.leyenda, por);
  return { periodo_id: periodoId, cerrado_en: ahora, cuadratura: t.cuadratura, tarjetas: t.tarjetas.length };
}
function cerrarPeriodo(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.admin) return errorForbidden('El mes lo cierra el administrador del módulo (o el proceso automático).');
  return cerrarPeriodo_(db, data.periodo_id || M.periodoAnterior(M.periodoDe(hoy_())).id, r.email);
}

/**
 * Proceso diario (§10): recalcula el estado de todos los compromisos (pendiente
 * o en curso con fecha pasada → vencido, con bitácora) y, desde el día 1 a
 * las 09:00, congela el mes anterior si nadie lo hizo. Idempotente.
 */
function procesoDiario(db, ahora) {
  if (ahora) _fijarReloj(() => ahora);
  try {
    // 2026-12-17: primero las tareas fijas del mes y del siguiente (idempotente).
    let fijas = 0;
    try { fijas = generarFijas_(db, SISTEMA).length; } catch (e) { console.error('tareas fijas:', e && e.message); }
    const d = datos_(db);
    let cambios = 0;
    d.filas.forEach((f) => {
      const c = d.motor.find((x) => x.id === f.compromiso_id);
      const nuevo = estadoHoy_(c, d).estado;
      if (nuevo !== f.estado) {
        actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', f.compromiso_id, { estado: nuevo });
        bitacora_(db, 'compromiso', f.compromiso_id, 'estado', f.estado || '', nuevo, SISTEMA);
        cambios++;
      }
    });
    // E2-b: los acuerdos traídos antes de que existiera el enlace quedan al día
    // (solo cierra lo cerrado aquí; idempotente).
    let enlazados = 0;
    d.filas.forEach((f) => { if (activa_(f) && fecha_(f.fecha_cierre_real) && seguirEnMinuta_(db, f, true, SISTEMA)) enlazados++; });
    let cierre = null;
    // Sin nadie en el módulo ni compromisos (instalación que no lo usa) no se congela nada.
    if (!personasModulo_(db).length && !d.filas.length) return { estados_actualizados: cambios, minutas_enlazadas: enlazados, fijas_creadas: fijas, cierre };
    const hora = Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', hour12: false }).format(reloj_()));
    const anterior = M.periodoAnterior(M.periodoDe(hoy_())).id;
    if (hora >= 9 && !periodoCerrado_(db, anterior)) {
      cierre = cerrarPeriodo_(db, anterior, SISTEMA);
    }
    return { estados_actualizados: cambios, minutas_enlazadas: enlazados, fijas_creadas: fijas, cierre };
  } finally {
    if (ahora) _fijarReloj(null);
  }
}

// ---------------------------------------------------------------- avisos por correo
// ================================================================= TAREAS (2026-12-15)
// El módulo se usa como lista de tareas asignadas en reuniones: cada compromiso
// es una tarea. Estas funciones dan los conteos por persona y por reunión,
// derivan tareas, traen los acuerdos de una minuta y crean varias a la vez.
const CUMPLIDOS_ = ['cumplido_a_tiempo', 'cumplido_con_atraso'];
function vistasVivas_(d) {
  return d.filas.map((f) => vistaCompromiso_(f, d.motor.find((x) => x.id === f.compromiso_id), d)).filter((v) => v.estado !== 'anulado');
}
/** Conteo de una lista de tareas: lo que se ve en el resumen y en cada ficha. */
function contar_(lista, hoy, cfg, periodoId) {
  const finSemana = M.sumarDias(hoy, 7);
  const q = periodoId || M.periodoDe(hoy).id;
  // q_*: lo que se decidió en el mes (lo mismo que mide el %); el resto, el estado de hoy.
  const n = { total: 0, cumplidas: 0, a_tiempo: 0, con_atraso: 0, atrasadas: 0, por_venir: 0, vencen_hoy: 0, vencen_semana: 0, sin_fecha: 0, pct: null, periodo_id: q, q_total: 0, q_cumplidas: 0, q_a_tiempo: 0, q_con_atraso: 0, q_atrasadas: 0, q_pendientes: 0, q_fijas: 0, q_fijas_cumplidas: 0, q_variables: 0, q_vencen_semana: 0 };
  lista.forEach((v) => {
    n.total++;
    if (v.periodo === q && v.estado !== 'borrador') {
      n.q_total++;
      // Carga (P3): fijas y variables del mes, y lo abierto que vence en 7 días.
      if (v.tipo === 'fija') { n.q_fijas++; if (CUMPLIDOS_.indexOf(v.estado) !== -1) n.q_fijas_cumplidas++; } else n.q_variables++;
      if ((v.estado === 'pendiente' || v.estado === 'en_curso') && v.fecha_limite && v.fecha_limite >= hoy && v.fecha_limite <= finSemana) n.q_vencen_semana++;
      if (v.estado === 'cumplido_a_tiempo') { n.q_cumplidas++; n.q_a_tiempo++; }
      else if (v.estado === 'cumplido_con_atraso') { n.q_cumplidas++; n.q_con_atraso++; }
      else if (v.estado === 'vencido') n.q_atrasadas++;
      else n.q_pendientes++;
    }
    if (v.estado === 'cumplido_a_tiempo') { n.cumplidas++; n.a_tiempo++; }
    else if (v.estado === 'cumplido_con_atraso') { n.cumplidas++; n.con_atraso++; }
    else if (v.estado === 'vencido') n.atrasadas++;
    else if (v.estado === 'borrador' || !v.fecha_limite) n.sin_fecha++;
    else {
      n.por_venir++;
      if (v.fecha_limite === hoy) n.vencen_hoy++;
      if (v.fecha_limite <= finSemana) n.vencen_semana++;
    }
  });
  // Mismos puntajes del cálculo: a tiempo 100, con atraso 50 (configurable), vencido 0.
  const base = n.cumplidas + n.atrasadas;
  const p = (cfg && cfg.puntajes) || M.CONFIG_DEFECTO.puntajes;
  if (base) n.pct = Math.round((n.a_tiempo * p.cumplido_a_tiempo + n.con_atraso * p.cumplido_con_atraso + n.atrasadas * p.vencido) / base);
  return n;
}
function tareasDe_(d, email) {
  const e = norm_(email);
  return vistasVivas_(d).filter((v) => v.responsables.some((x) => x.email === e))
    .sort((a, b) => ((a.fecha_limite || '9999') < (b.fecha_limite || '9999') ? -1 : (a.fecha_limite || '9999') > (b.fecha_limite || '9999') ? 1 : (a.codigo < b.codigo ? -1 : 1)));
}
function conteoTareas_(d, email, periodoId) { return contar_(tareasDe_(d, email), hoy_(), d.cfg, periodoId); }
function conTareas_(t, d) {
  const q = t.periodo && t.periodo.id;
  (t.tarjetas || []).forEach((x) => { x.tareas = conteoTareas_(d, x.persona_id, q); });
  t.tareas = contar_(vistasVivas_(d), hoy_(), d.cfg, q);
  return t;
}

/**
 * Derivar una tarea (p. ej. antes de vacaciones): la pasa de un responsable a
 * otra persona del módulo. Lo hace el propio responsable o el administrador;
 * no se deriva lo vencido (ya contó) ni lo cerrado. Queda en la bitácora y le
 * llega un correo a quien la recibe.
 */
function derivarCompromiso(db, data, ctx) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const b = buscar_(d, data.compromiso_id);
  if (!b) return errorValidacion('compromiso_id', 'No existe la tarea.');
  const propio = esResponsable_(r, b.c);
  if (!propio && !r.admin) return errorForbidden('Deriva la tarea su responsable o el administrador del módulo.');
  const est = estadoHoy_(b.c, d).estado;
  if (enRegularizacion_(b.fila, hoy_())) return errorValidacion('compromiso_id', 'Esta tarea ya se hizo y solo le falta la prueba: no se deriva.');
  if (est === 'vencido') return errorValidacion('compromiso_id', 'Una tarea vencida ya contó como atrasada: ciérrala o pide más plazo antes de derivarla.');
  if (est !== 'pendiente' && est !== 'en_curso' && est !== 'borrador') return errorValidacion('compromiso_id', 'Solo se deriva una tarea abierta.');
  const a = norm_(data.a_email);
  const porId = personasPorId_(d.personas);
  if (!a || !porId[a] || !porId[a].en_modulo) return errorValidacion('a_email', 'Elige a una persona del módulo.');
  if (b.c.responsables_principales.indexOf(a) !== -1) return errorValidacion('a_email', 'Esa persona ya es responsable de la tarea.');
  const de = propio ? b.c.responsables_principales.find((e) => esMio_(r, e)) : norm_(data.de_email || b.c.responsables_principales[0]);
  if (b.c.responsables_principales.indexOf(de) === -1) return errorValidacion('de_email', 'Esa persona no es responsable de la tarea.');
  const motivo = texto_(data.motivo, 400);
  if (motivo.length < 3) return errorValidacion('motivo', 'Indica el motivo (por ejemplo: vacaciones del 4 al 18 de enero).');
  const nuevos = b.c.responsables_principales.map((e) => (e === de ? a : e));
  actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', b.fila.compromiso_id, { responsables: nuevos, actualizado_por: r.email, actualizado_en: ahora_() });
  bitacora_(db, 'compromiso', b.fila.compromiso_id, 'derivar', de, a + ' · ' + motivo, r.email);
  recalcularEstado_(db, b.fila.compromiso_id, r.email);
  if (d.cuentas[a]) {
    enviarAJefatura_(db, d, a, {
      solicitudId: 'CMP_DERIVADA:' + b.fila.compromiso_id + ':' + a, evento: 'CMP_DERIVADA',
      asunto: 'SIGSO — Te derivaron una tarea: ' + b.fila.codigo,
      cuerpo: (d.nombres[de] || de) + ' te derivó esta tarea:\n\n' + b.fila.codigo + ' — ' + b.fila.texto + '\nFecha límite: ' + (b.c.fecha_limite || 'sin fecha') +
        '\nMotivo: ' + motivo + '\n\nDesde hoy cuenta en tu cumplimiento. La ves en SIGSO > Cumplimiento > Mis tareas.',
      ventanaMinutos: 60
    });
  }
  const d2 = datos_(db); const b2 = buscar_(d2, b.fila.compromiso_id);
  return vistaCompromiso_(b2.fila, b2.c, d2);
}

/** Reuniones: cada origen con sus tareas y su %. Al administrador, también las minutas de SIGSO que puede traer. */
function reuniones(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const d = datos_(db);
  const hoy = hoy_();
  // 2026-12-20: una jefatura ve en cada reunión solo sus tareas y las de su gente.
  const visibles = r.gestiona ? d.filas : visiblesPara_(db, r, d);
  const grupos = {};
  const minutaDe_ = {};
  leer_(db, 'MINUTA_COMPROMISOS').forEach((c) => { minutaDe_[c.compromiso_id] = c.minuta_id; });
  visibles.forEach((f) => {
    const v = vistaCompromiso_(f, d.motor.find((x) => x.id === f.compromiso_id), d);
    if (v.estado === 'anulado') return;
    const clave = v.origen_ref || 'Sin reunión indicada';
    const g = (grupos[clave] = grupos[clave] || { nombre: clave, tareas: [], personas: {}, desde: f.creado_en || '', minuta_id: '' });
    g.tareas.push(v);
    // E3-c: el grupo que vino de una minuta enlaza de vuelta a ella (módulo Reuniones).
    const rel = String(f.relacionado_con || '');
    if (!g.minuta_id && rel.indexOf('MINUTA:') === 0) { const mc = minutaDe_[rel.slice(7)]; if (mc) g.minuta_id = mc; }
    v.responsables.forEach((x) => { g.personas[x.email] = x.nombre; });
    if (f.creado_en && f.creado_en < g.desde) g.desde = f.creado_en;
  });
  const lista = Object.keys(grupos).map((k) => {
    const g = grupos[k];
    return { nombre: g.nombre, creada_en: g.desde, minuta_id: g.minuta_id, personas: Object.keys(g.personas).map((e) => g.personas[e]), conteo: contar_(g.tareas, hoy, d.cfg),
      tareas: g.tareas.sort((a, b) => ((a.fecha_limite || '9999') < (b.fecha_limite || '9999') ? -1 : 1)) };
  }).sort((a, b) => (a.creada_en < b.creada_en ? 1 : -1));
  let minutas = [];
  if (r.gestiona) {
    const traidos = {};
    d.filas.forEach((f) => { if (String(f.relacionado_con || '').indexOf('MINUTA:') === 0) traidos[f.relacionado_con.slice(7)] = true; });
    const comps = leer_(db, 'MINUTA_COMPROMISOS').filter(activa_);
    minutas = leer_(db, 'MINUTAS').filter(activa_).map((m) => {
      const cs = comps.filter((c) => c.minuta_id === m.minuta_id);
      return { minuta_id: m.minuta_id, correlativo: m.correlativo, titulo: m.titulo, fecha: fecha_(m.fecha), acuerdos: cs.length, ya_traidos: cs.filter((c) => traidos[c.compromiso_id]).length };
    }).filter((m) => m.acuerdos).sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, 12);
  }
  return { hoy, reuniones: lista, minutas };
}

function filaNueva_(r, datos) {
  return Object.assign({
    compromiso_id: uuid_(), codigo: '', texto: '', detalle: '', origen_tipo: 'reunion', origen_ref: '', responsables: [], apoyos: [],
    plazo_texto: '', fecha_limite: '', fecha_limite_original: '', estado: '', avance_en: '', fecha_cierre_real: '', cerrado_por: '',
    anulado_en: '', anulado_por: '', anulado_motivo: '', relacionado_con: '', bloqueo_de: '',
    creado_por: r.email, creado_en: ahora_(), actualizado_por: r.email, actualizado_en: ahora_(), activa: true
  }, datos);
}
/** Un correo por persona con las tareas nuevas que le quedaron. */
function avisarNuevas_(db, d, creadas, origen) {
  const porPersona = {};
  creadas.forEach((v) => v.responsables.forEach((x) => { if (d.cuentas[x.email]) (porPersona[x.email] = porPersona[x.email] || []).push(v); }));
  Object.keys(porPersona).forEach((e) => {
    const l = porPersona[e];
    enviarAJefatura_(db, d, e, {
      solicitudId: 'CMP_NUEVAS:' + e + ':' + l.map((v) => v.codigo).join(','), evento: 'CMP_NUEVAS',
      asunto: 'SIGSO — ' + (l.length === 1 ? 'Tienes una tarea nueva' : 'Tienes ' + l.length + ' tareas nuevas') + (origen ? ' (' + origen + ')' : ''),
      cuerpo: 'Quedaron a tu cargo' + (origen ? ' en «' + origen + '»' : '') + ':\n\n' +
        l.map((v) => '- ' + v.codigo + ' — ' + v.texto + ' (' + (v.fecha_limite ? 'para el ' + v.fecha_limite : 'sin fecha todavía') + ')').join('\n') +
        '\n\nLas ves y las marcas cumplidas en SIGSO > Cumplimiento > Mis tareas.',
      ventanaMinutos: 60
    });
  });
}

/**
 * Agregar las tareas de una reunión de una vez: data.origen_ref (la reunión),
 * data.tareas = [{ texto, responsables: [correo], fecha_limite }]. Se valida
 * todo antes de crear: si una línea tiene un error, no se crea ninguna.
 */
function crearVarios(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Las tareas las registran el Director o el administrador del módulo.');
  const origen = texto_(data.origen_ref, 200);
  if (origen.length < 3) return errorValidacion('origen_ref', 'Indica de qué reunión salen (por ejemplo: Reunión semanal 18-12).');
  const lista = arreglo_(data.tareas);
  if (!lista.length) return errorValidacion('tareas', 'Agrega al menos una tarea.');
  if (lista.length > 60) return errorValidacion('tareas', 'Máximo 60 tareas por vez.');
  const d = datos_(db);
  const hoy = hoy_();
  const errores = [];
  lista.forEach((t, i) => {
    const n = 'Línea ' + (i + 1) + ': ';
    if (texto_(t.texto, 400).length < 5) errores.push(n + 'escribe la tarea.');
    const resp = validarResponsables_(t.responsables, d, d.cfg.max_responsables_principales);
    if (resp.error) errores.push(n + resp.error.message);
    const fch = fecha_(t.fecha_limite);
    if (t.fecha_limite && !fch) errores.push(n + 'la fecha no es válida.');
    if (fch && fch < hoy) errores.push(n + 'la fecha no puede ser anterior a hoy.');
  });
  if (errores.length) return Object.assign(errorValidacion('tareas', errores.join(' ')), { codigo: 'LINEAS_CON_ERROR', errores });
  if (verdadero_(data.simular)) return { simulado: true, total: lista.length };
  const creadas = [];
  lista.forEach((t) => {
    const v = crearCompromiso(db, { texto: t.texto, responsables: t.responsables, fecha_limite: fecha_(t.fecha_limite), origen_tipo: 'reunion', origen_ref: origen, confirmar_duplicado: true }, ctx);
    if (v && v.compromiso_id) creadas.push(v);
  });
  avisarNuevas_(db, datos_(db), creadas, origen);
  return { creadas: creadas.map((v) => ({ codigo: v.codigo, texto: v.texto, estado: v.estado })), origen_ref: origen };
}

/**
 * Traer los acuerdos de una minuta de SIGSO (Calidad › Reuniones › Minutas)
 * como tareas. Idempotente: un acuerdo ya traído no se repite.
 * - En las minutas los responsables casi siempre van SOLO con nombre
 *   («Hernán», «Camila Peña», «Director»): se busca por correo y, si no hay,
 *   por nombre entre las personas del módulo (sin tildes; un nombre suelto
 *   vale si es único). «Director» es el Director del módulo.
 * - Los ya hechos en la minuta entran CUMPLIDOS (cierre = día en que se
 *   marcaron, evidencia «Marcado hecho en la minuta…»), para que cuenten.
 * - No se traen los sin nadie del módulo.
 * - «parecida_a»: si se parece a una tarea que ya existe (mismas palabras
 *   importantes), no se trae salvo que el administrador la elija en `ids`.
 * - Una fecha ya pasada NO se copia (la tarea nacería vencida y bajaría el %):
 *   queda sin fecha, para ponerle una nueva.
 * simular: devuelve cada acuerdo con lo que pasaría. ids: los compromiso_id a
 * traer (sin ids, se traen los nuevos que no son parecidos).
 */
function sinTildes_(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ@. ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function buscadorPersonas_(db) {
  const lista = personasModulo_(db).map((p) => ({ email: norm_(p.persona_email), nombre: p.nombre || '', toks: sinTildes_(p.nombre).split(' ').filter(Boolean) }));
  const director = norm_(ajuste_(db, 'director_email'));
  return function (resp) {
    const email = norm_(resp && resp.email);
    if (email && lista.some((p) => p.email === email)) return email;
    const n = sinTildes_(resp && (resp.nombre || resp.email));
    if (!n) return '';
    if ((n === 'director' || n === 'el director' || n === 'gerente general') && director && lista.some((p) => p.email === director)) return director;
    const exacto = lista.filter((p) => sinTildes_(p.nombre) === n);
    if (exacto.length === 1) return exacto[0].email;
    const toks = n.split(' ');
    const cand = lista.filter((p) => toks.every((t) => p.toks.indexOf(t) !== -1));
    if (cand.length === 1) return cand[0].email;
    if (cand.length) return '';
    // «Valentina Caballero» en la minuta y «Valentina» en el módulo.
    const inv = lista.filter((p) => p.toks.length && p.toks.every((t) => toks.indexOf(t) !== -1));
    return inv.length === 1 ? inv[0].email : '';
  };
}
function parecidaA_(d, texto) {
  const A = palabras_(texto);
  let mejor = null;
  d.filas.filter((f) => !f.anulado_en).forEach((f) => {
    const B = palabras_(f.texto);
    const comunes = Array.from(A).filter((w) => B.has(w)).length;
    const cubre = comunes / (Math.min(A.size, B.size) || 1);
    if (comunes >= 2 && cubre >= 0.5 && (!mejor || cubre > mejor.cubre)) mejor = { cubre, codigo: f.codigo, texto: f.texto };
  });
  return mejor ? { codigo: mejor.codigo, texto: mejor.texto } : null;
}
/**
 * E3-c (17-12-2026): qué acuerdos de una minuta ya se miden en Cumplimiento y
 * cuáles se podrían medir (su responsable está en el módulo). La minuta lo
 * muestra en cada acuerdo; marcar uno = traerlo (traerMinuta con ese id).
 */
function medicionDeMinuta_(db, ctx, minutaId) {
  const r = roles_(db, ctx);
  const d = datos_(db);
  const buscar = buscadorPersonas_(db);
  const medidos = {};
  d.filas.forEach((f) => {
    const rel = String(f.relacionado_con || '');
    if (rel.indexOf('MINUTA:') !== 0 || !activa_(f)) return;
    const v = vistaCompromiso_(f, d.motor.find((x) => x.id === f.compromiso_id), d);
    if (v.estado !== 'anulado') medidos[rel.slice(7)] = { codigo: v.codigo, estado: v.estado, compromiso_id: f.compromiso_id };
  });
  const compromisos = {};
  leer_(db, 'MINUTA_COMPROMISOS').filter((c) => c.minuta_id === minutaId && activa_(c)).forEach((c) => {
    compromisos[c.compromiso_id] = medidos[c.compromiso_id] || { medible: arreglo_(c.responsables).some((x) => !!buscar(x)) };
  });
  return { puede: !!r.admin, compromisos };
}
function medirCompromisoMinuta(db, data, ctx) {
  const c = leer_(db, 'MINUTA_COMPROMISOS').find((x) => x.compromiso_id === data.compromiso_id && activa_(x));
  if (!c) return errorValidacion('compromiso_id', 'No existe el acuerdo.');
  const r = traerMinuta(db, { minuta_id: c.minuta_id, ids: [c.compromiso_id] }, ctx);
  if (!r || r._forbidden || r._validationError) return r;
  if (!r.creadas.length) return errorValidacion('compromiso_id', r.omitidos.length ? 'Su responsable no está en el módulo de Cumplimiento: ' + r.omitidos[0].motivo + '.' : 'Ese acuerdo ya se mide en Cumplimiento.');
  return r.creadas[0];
}

function traerMinuta(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Lo hacen el Director o el administrador del módulo.');
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === data.minuta_id && activa_(x));
  if (!m) return errorValidacion('minuta_id', 'No existe la minuta.');
  const d = datos_(db);
  const buscar = buscadorPersonas_(db);
  const hoy = hoy_();
  const traidos = {};
  d.filas.forEach((f) => { if (String(f.relacionado_con || '').indexOf('MINUTA:') === 0) traidos[f.relacionado_con.slice(7)] = true; });
  const origen = [m.correlativo, m.titulo, fecha_(m.fecha)].filter(Boolean).join(' · ');
  const elegidos = Array.isArray(data.ids) ? data.ids.map(String) : null;
  const max = d.cfg.max_responsables_principales;
  const items = [], omitidos = [];
  let ya = 0;
  leer_(db, 'MINUTA_COMPROMISOS').filter((c) => c.minuta_id === m.minuta_id && activa_(c))
    .sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0)).forEach((c) => {
      if (traidos[c.compromiso_id]) { ya++; return; }
      const correos = [], sinModulo = [];
      arreglo_(c.responsables).forEach((x) => {
        const e = buscar(x);
        if (e) { if (correos.indexOf(e) === -1) correos.push(e); } else sinModulo.push((x && (x.nombre || x.email)) || '');
      });
      if (!correos.length) { omitidos.push({ texto: c.texto, motivo: 'nadie del módulo: ' + (sinModulo.filter(Boolean).join(', ') || 'sin responsable') }); return; }
      const fecha = fecha_(c.fecha_limite);
      // Hecho en la minuta: entra CUMPLIDA, cerrada el día que se marcó; si no
      // tenía fecha límite, la fecha es ese mismo día (cuenta a tiempo).
      const hecho = fecha_(c.hecho_en);
      items.push({
        c, correos: correos.slice(0, max), fuera: correos.slice(max).map((e) => d.nombres[e] || e).concat(sinModulo.filter(Boolean)),
        hecho, fecha: hecho ? (fecha || hecho) : (fecha && fecha >= hoy ? fecha : ''), fecha_pasada: !hecho && fecha && fecha < hoy ? fecha : '',
        parecida_a: parecidaA_(d, c.texto)
      });
    });
  const vaAEntrar = (x) => (elegidos ? elegidos.indexOf(String(x.c.compromiso_id)) !== -1 : !x.parecida_a);
  if (verdadero_(data.simular)) {
    return {
      simulado: true, origen_ref: origen, ya_traidos: ya, omitidos,
      acuerdos: items.map((x) => ({
        compromiso_id: x.c.compromiso_id, texto: x.c.texto, responsables: x.correos.map((e) => d.nombres[e] || e), quedan_fuera: x.fuera,
        fecha_limite: x.fecha || null, fecha_pasada: x.fecha_pasada || null, hecho_en: x.hecho || null, parecida_a: x.parecida_a, sugerido: !x.parecida_a
      })),
      a_traer: items.filter(vaAEntrar).map((x) => ({ texto: x.c.texto, responsables: x.correos.map((e) => d.nombres[e] || e), fecha_limite: x.fecha || null }))
    };
  }
  const anio = hoy.slice(0, 4);
  const creadas = [];
  items.filter(vaAEntrar).forEach((x) => {
    const fila = filaNueva_(r, {
      codigo: siguienteCodigo_(db, anio), texto: texto_(x.c.texto, 400), origen_tipo: 'minuta_importada', origen_ref: origen,
      responsables: x.correos, plazo_texto: x.fecha_pasada ? '' : texto_(x.c.plazo_texto, 120), fecha_limite: x.fecha, relacionado_con: 'MINUTA:' + x.c.compromiso_id
    });
    if (x.hecho) {
      const cierre = x.hecho + 'T12:00:00.000Z';
      const quien = norm_(x.c.hecho_por) || r.email;
      fila.fecha_cierre_real = cierre; fila.cerrado_por = quien;
      agregarFila_(db, 'CMP_EVIDENCIAS', { evidencia_id: uuid_(), compromiso_id: fila.compromiso_id, tipo: 'comentario', es_cierre: true, subido_por: quien, subido_en: cierre,
        contenido: 'Marcado hecho en la minuta ' + origen + ' el ' + x.hecho + (x.c.nota ? '. Nota: ' + texto_(x.c.nota, 300) : '') + '.', objetada_por: '', objetada_en: '', objecion_motivo: '' });
    }
    agregarFila_(db, 'CMP_COMPROMISOS', fila);
    bitacora_(db, 'compromiso', fila.compromiso_id, 'traer_de_minuta', '', origen + (x.hecho ? ' (ya hecho en la minuta el ' + x.hecho + ')' : '') + (x.fecha_pasada ? ' (fecha de la minuta ' + x.fecha_pasada + ' ya pasada: queda sin fecha)' : ''), r.email);
    recalcularEstado_(db, fila.compromiso_id, r.email);
    creadas.push(fila.compromiso_id);
  });
  const d2 = datos_(db);
  const vistas = creadas.map((id) => { const b = buscar_(d2, id); return vistaCompromiso_(b.fila, b.c, d2); });
  const abiertas = vistas.filter((v) => !/^cumplido/.test(v.estado));
  if (abiertas.length) avisarNuevas_(db, d2, abiertas, origen);
  return { origen_ref: origen, creadas: vistas.map((v) => ({ codigo: v.codigo, texto: v.texto, estado: v.estado })), omitidos, ya_traidos: ya };
}

// ================================================================= TAREAS FIJAS (2026-12-17)
// Reunión de jefaturas 15-12: el % se divide en tareas FIJAS (salen del
// descriptor de cargo y tienen fecha todos los meses) y VARIABLES (las que se
// acuerdan en el camino); el final es el promedio de las dos (D2 A).
// D1 A: cada fija es una plantilla con una regla de fecha y SIGSO crea la
// tarea cada mes. D3 A: la carga el administrador desde el descriptor y la
// aprueba el Director; solo las aprobadas crean tareas. Una fecha que ya pasó
// no se crea (la tarea nacería vencida).
const MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const AJUSTES_FIJA = ['antes', 'despues', 'ninguno'];
function plantillasVivas_(db) { return leer_(db, 'CMP_PLANTILLAS_FIJAS').filter(activa_); }
function vigenteEnMes_(p, mesId) {
  const desde = M.idPeriodo(p.vigente_desde);
  const hasta = M.idPeriodo(p.vigente_hasta);
  return (!desde || desde <= mesId) && (!hasta || hasta >= mesId);
}
function textoOcurrencia_(p, fecha) {
  const [y, m, d] = fecha.split('-');
  return p.regla === 'semanal' || p.regla === 'diaria' ? p.texto + ' · ' + Number(d) + '-' + m : p.texto + ' · ' + MESES_[Number(m) - 1] + ' ' + y;
}
// Las diarias se crean de a poco (los próximos días hábiles), no el mes entero:
// así la lista de cada uno muestra lo de esta semana y no 40 casillas.
const VENTANA_DIARIA_DIAS = 7;
function frecuenciaDeRegla_(regla) { return regla === 'diaria' ? 'diaria' : regla === 'semanal' ? 'semanal' : regla ? 'mensual' : ''; }
/**
 * Crea las tareas fijas que faltan del mes en curso y del siguiente.
 * Idempotente: una (plantilla, fecha) ya creada —aunque después se anule— no
 * se vuelve a crear. Devuelve los compromiso_id creados.
 */
function generarFijas_(db, por) {
  const hoy = hoy_();
  const q = M.periodoDe(hoy);
  const meses = [q, M.periodoSiguiente(q)];
  const feriados = feriados_(db);
  const ya = new Set(leer_(db, 'CMP_COMPROMISOS').filter((c) => c.plantilla_id && !(c.anulado_en && c.anulado_motivo === MOTIVO_REHACER)).map((c) => c.plantilla_id + '|' + fecha_(c.ocurrencia)));
  const quien = { email: por || SISTEMA };
  const creadas = [];
  plantillasVivas_(db).filter((p) => p.estado === 'APROBADA').forEach((p) => {
    meses.forEach((mes) => {
      if (!vigenteEnMes_(p, mes.id)) return;
      const tope = p.regla === 'diaria' ? M.sumarDias(hoy, VENTANA_DIARIA_DIAS) : '9999-12-31';
      M.fechasDePlantilla(p, mes, feriados).forEach((f) => {
        if (f < hoy || f > tope || ya.has(p.plantilla_id + '|' + f)) return;
        ya.add(p.plantilla_id + '|' + f);
        const fila = filaNueva_(quien, {
          codigo: siguienteCodigo_(db, hoy.slice(0, 4)), texto: texto_(textoOcurrencia_(p, f), 400),
          detalle: texto_([p.detalle, 'Tarea fija del cargo: ' + M.describirRegla(p) + '.' + (p.fuente ? ' Sale de: ' + p.fuente + '.' : '')].filter(Boolean).join('\n\n'), 3000),
          origen_tipo: 'tarea_fija', origen_ref: 'Tareas fijas del cargo', responsables: [norm_(p.persona_email)],
          fecha_limite: f, tipo: 'fija', plantilla_id: p.plantilla_id, ocurrencia: f
        });
        agregarFila_(db, 'CMP_COMPROMISOS', fila);
        bitacora_(db, 'compromiso', fila.compromiso_id, 'crear_fija', '', p.plantilla_id + ' · ' + f, quien.email);
        recalcularEstado_(db, fila.compromiso_id, quien.email);
        creadas.push(fila.compromiso_id);
      });
    });
  });
  return creadas;
}
function vistaPlantilla_(p, d, feriados) {
  const hoy = hoy_();
  const q = M.periodoDe(hoy);
  const proximas = [q, M.periodoSiguiente(q)].filter((m) => vigenteEnMes_(p, m.id))
    .reduce((a, m) => a.concat(M.fechasDePlantilla(p, m, feriados)), []).filter((f) => f >= hoy).slice(0, 3);
  const tareas = d.filas.filter((f) => f.plantilla_id === p.plantilla_id && !f.anulado_en);
  const e = norm_(p.persona_email);
  return {
    plantilla_id: p.plantilla_id, persona_email: e, persona: d.nombres[e] || e, texto: p.texto, detalle: p.detalle || '',
    regla: p.regla, dia: Number(p.dia) || null, ajuste: p.ajuste || '', regla_texto: M.describirRegla(p), frecuencia: frecuenciaDeRegla_(p.regla),
    vigente_desde: M.idPeriodo(p.vigente_desde) || '', vigente_hasta: M.idPeriodo(p.vigente_hasta) || '', fuente: p.fuente || '',
    estado: p.estado, aprobada_por: p.aprobada_por || '', aprobada_en: p.aprobada_en || '', motivo_rechazo: p.motivo_rechazo || '',
    activa: activa_(p), proximas, tareas_creadas: tareas.length, creado_por: p.creado_por || '', creado_en: p.creado_en || ''
  };
}
/** Las fijas de una persona con lo que les tocó en el mes (ficha). */
function plantillasDe_(db, d, email, periodoId) {
  const feriados = feriados_(db);
  return plantillasVivas_(db).filter((p) => norm_(p.persona_email) === email).map((p) => {
    const v = vistaPlantilla_(p, d, feriados);
    v.del_mes = d.filas.filter((f) => f.plantilla_id === p.plantilla_id && !f.anulado_en).map((f) => {
      const c = d.motor.find((x) => x.id === f.compromiso_id);
      return { compromiso_id: f.compromiso_id, codigo: f.codigo, fecha_limite: c.fecha_limite, estado: estadoHoy_(c, d).estado, periodo: (M.periodoQueCuenta(c, hoy_()) || {}).id || '' };
    }).filter((x) => x.periodo === periodoId).sort((a, b) => (a.fecha_limite < b.fecha_limite ? -1 : 1));
    return v;
  });
}
// ================================================================= DESCRIPTOR DE CARGO (2026-12-20)
// Reunión de jefaturas 18-12 (MIN del 18-12, punto 1): «Dos partes del %:
// actividades diarias según el descriptor de cargo y tareas extra que asigna
// el Director». El descriptor vive en Calidad › Personas (SGC_DESCRIPTORES):
// aquí se lee, se sugiere cada cuánto se repite cada función y, con un clic,
// se convierte en «actividad del cargo» (plantilla fija). Faltaban los de
// Hernán y Leo, y el de Constanza había que crearlo: la vista lo muestra.
const DIAS_TXT_ = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5 };
/**
 * Regla probable según el texto de la función (la persona que la carga la
 * corrige). null = eventual: se hace cuando aparece y no se programa.
 */
function reglaSugerida_(texto) {
  const s = sinTildes_(texto);
  if (/\b(diari\w*|cada dia|todos los dias|a diario|dia a dia)\b/.test(s)) return { regla: 'diaria', dia: '' };
  const dia = Object.keys(DIAS_TXT_).find((k) => new RegExp('\\b' + k + '\\b').test(s));
  if (/\b(semanal\w*|cada semana|todas las semanas)\b/.test(s) || dia) return { regla: 'semanal', dia: DIAS_TXT_[dia] || 1 };
  const n = /\b(?:el )?dia (\d{1,2})\b/.exec(s);
  if (n && Number(n[1]) >= 1 && Number(n[1]) <= 31) return { regla: 'dia_mes', dia: Number(n[1]) };
  if (/\b(fin de mes|cierre de mes|cierre mensual|ultimo dia)\b/.test(s)) return { regla: 'ultimo_habil', dia: '' };
  if (/\b(cuando|ante |en caso|eventual\w*|segun se requiera|si corresponde|a solicitud)\b/.test(s)) return null;
  if (/\b(mensual\w*|cada mes|todos los meses|del mes|liquidacion\w*|imposicion\w*|f30|iva|planilla\w*)\b/.test(s)) return { regla: 'dia_habil', dia: 5 };
  return { regla: 'dia_habil', dia: 5 };
}
// 20-12-2026: cada función del descriptor tiene una clave estable (su texto
// normalizado, sin numeración ni punto final). Con ella una actividad del cargo
// recuerda de qué funciones sale aunque se haya reescrito, y las funciones
// repetidas («1) Derivar…» y «Derivar…») son una sola.
function normalFuncion_(t) { return sinTildes_(String(t || '').replace(/^[\s\-*·–\d.)]+/, '')).replace(/[ .]+$/, ''); }
function claveFuncion_(t) { return crypto.createHash('sha1').update(normalFuncion_(t)).digest('hex').slice(0, 12); }
function lineasDescriptor_(desc) {
  const deTexto = (v) => String(v || '').split(/\r?\n|;|•/).map((l) => l.replace(/^[\s\-*·–\d.)]+/, '').trim());
  let items = desc.items_responsabilidades;
  if (typeof items === 'string') { try { items = JSON.parse(items); } catch (e) { items = items.split('\n'); } }
  const deItems = (Array.isArray(items) ? items : []).map((x) => (x && typeof x === 'object' ? (x.texto || x.descripcion || x.nombre || '') : x)).map((x) => String(x || '').replace(/^[\s\-*·–\d.)]+/, '').trim());
  const todas = deTexto(desc.funciones).map((t) => ({ texto: t, origen: 'funciones' }))
    .concat(deItems.map((t) => ({ texto: t, origen: 'responsabilidades' })))
    .concat(deTexto(desc.responsabilidades).map((t) => ({ texto: t, origen: 'responsabilidades' })))
    .filter((x) => x.texto.length >= 5);
  const vistos = new Set();
  return todas.map((x) => Object.assign(x, { clave: claveFuncion_(x.texto) }))
    .filter((x) => { if (vistos.has(x.clave)) return false; vistos.add(x.clave); return true; }).slice(0, 80);
}
/** El descriptor vigente de una persona (por su correo) y su ficha de Calidad. */
// 20-12-2026: la ficha de Calidad se toma del vínculo hecho en el módulo
// (CMP_PERSONAS.sgc_persona_id) y, si no hay, de la ficha con su correo.
function vinculoFicha_(db, email) {
  const p = personasModulo_(db).find((x) => norm_(x.persona_email) === email);
  return p ? String(p.sgc_persona_id || '') : '';
}
function fichaActiva_(p) { return p.activa !== false && p.activa !== 'FALSE'; }
function descriptorDe_(db, email) {
  const vinc = vinculoFicha_(db, email);
  const todas = leer_(db, 'SGC_PERSONAS').filter(fichaActiva_);
  const per = vinc ? todas.filter((p) => p.persona_id === vinc) : todas.filter((p) => norm_(p.usuario_email) === email);
  if (!per.length) return { ficha: false, descriptor: null, persona: null, vinculo: '' };
  const ids = per.map((p) => p.persona_id);
  const desc = leer_(db, 'SGC_DESCRIPTORES').filter((x) => ids.indexOf(x.persona_id) !== -1 && verdadero_(x.vigente)).pop() || null;
  return { ficha: true, descriptor: desc, persona: (desc && per.find((p) => p.persona_id === desc.persona_id)) || per[0], vinculo: vinc ? 'manual' : 'correo' };
}
// Nombre comparable: sin tildes, en minúsculas, por palabras.
function palabrasNombre_(n) { return sinTildes_(n).split(' ').filter((w) => w.length > 1); }
function nombreCalza_(a, b) {
  const x = palabrasNombre_(a), y = palabrasNombre_(b);
  if (!x.length || !y.length) return false;
  const [corto, largo] = x.length <= y.length ? [x, y] : [y, x];
  return corto.every((w) => largo.indexOf(w) !== -1);
}
/** Las fichas de Calidad › Personas, para elegir con cuál se vincula a alguien del módulo. */
function fichasSgc_(db, personasModulo) {
  const descs = leer_(db, 'SGC_DESCRIPTORES').filter((x) => verdadero_(x.vigente));
  const vinculos = {};
  personasModulo.forEach((p) => {
    const v = vinculoFicha_(db, p.id);
    if (v) (vinculos[v] = vinculos[v] || []).push(p.id);
  });
  return leer_(db, 'SGC_PERSONAS').filter(fichaActiva_).map((f) => {
    const d = descs.filter((x) => x.persona_id === f.persona_id).pop() || null;
    return {
      persona_id: f.persona_id, nombre: f.nombre || '', cargo: f.cargo || '', usuario_email: norm_(f.usuario_email),
      descriptor: d ? { version: d.version || '', fecha: fecha_(d.fecha), cargo: f.cargo || '' } : null,
      vinculada_a: (vinculos[f.persona_id] || []).concat(personasModulo.filter((p) => !vinculoFicha_(db, p.id) && norm_(f.usuario_email) === p.id).map((p) => p.id))
    };
  }).sort((a, b) => (b.descriptor ? 1 : 0) - (a.descriptor ? 1 : 0) || (a.nombre < b.nombre ? -1 : 1));
}
/**
 * Vincular a una persona del módulo con su ficha de Calidad › Personas (donde
 * vive su descriptor). data = { persona_email, sgc_persona_id } ('' = quitar).
 */
function vincularFicha(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('El vínculo con la ficha de Calidad lo hace el Director o el administrador del módulo.');
  const email = norm_(data.persona_email);
  const fila = personasModulo_(db).find((x) => norm_(x.persona_email) === email);
  if (!fila) return errorValidacion('persona_email', 'Elige a una persona del módulo.');
  const sgc = texto_(data.sgc_persona_id, 80);
  if (sgc && !leer_(db, 'SGC_PERSONAS').some((p) => p.persona_id === sgc && fichaActiva_(p))) return errorValidacion('sgc_persona_id', 'Esa ficha no existe en Calidad › Personas.');
  actualizarFilaPorId_(db, 'CMP_PERSONAS', 'persona_email', fila.persona_email, { sgc_persona_id: sgc, actualizado_por: r.email, actualizado_en: ahora_() });
  bitacora_(db, 'persona', email, sgc ? 'vincular_ficha' : 'quitar_ficha', String(fila.sgc_persona_id || ''), sgc, r.email);
  return descriptores(db, { persona_email: email }, ctx);
}
/** Funciones del descriptor de cargo vigente (Calidad › Personas), con su regla sugerida y si ya son actividad. */
function noProgramadas_(db, email) {
  const p = personasModulo_(db).find((x) => norm_(x.persona_email) === email);
  return p ? arreglo_(p.funciones_no_programadas).map(String) : [];
}
function sugerenciasDescriptor_(db, email, existentes) {
  const x = descriptorDe_(db, email);
  const fuera = noProgramadas_(db, email);
  const vinc = { vinculo: x.vinculo || '', sgc_persona_id: (x.persona && x.persona.persona_id) || '' };
  if (!x.descriptor) return Object.assign({ descriptor: null, ficha: x.ficha, funciones: [] }, vinc);
  return Object.assign(vinc, {
    ficha: true,
    descriptor: { descriptor_id: x.descriptor.descriptor_id || '', cargo: (x.persona && x.persona.cargo) || '', version: x.descriptor.version || '', fecha: fecha_(x.descriptor.fecha), objetivo: texto_(x.descriptor.objetivo, 600) },
    funciones: lineasDescriptor_(x.descriptor).map((l) => {
      // Cubierta: una actividad la nombra como origen; si la actividad no dice de dónde sale (las de antes), por texto parecido.
      const cubren = existentes.filter((p) => arreglo_(p.funciones_origen).length ? arreglo_(p.funciones_origen).indexOf(l.clave) !== -1 : parecido_(p.texto, l.texto) >= 0.5);
      const igual = cubren[0] || null;
      const sug = reglaSugerida_(l.texto);
      return {
        texto: l.texto.slice(0, 400), origen: l.origen, clave: l.clave, ya_es_fija: !!igual, plantilla_id: igual ? igual.plantilla_id : '',
        cubierta_por: cubren.map((p) => ({ plantilla_id: p.plantilla_id, texto: p.texto, estado: p.estado, por_origen: arreglo_(p.funciones_origen).indexOf(l.clave) !== -1 })),
        no_se_programa: !igual && fuera.indexOf(l.clave) !== -1,
        regla_sugerida: sug ? sug.regla : '', dia_sugerido: sug ? sug.dia : '', eventual: !sug,
        regla_texto: sug ? M.describirRegla(sug) : 'Eventual: se hace cuando aparece (no se programa)'
      };
    })
  });
}

function clavesValidas_(v) { return Array.from(new Set(arreglo_(v).map(String).filter((k) => /^[0-9a-f]{12}$/.test(k)))).slice(0, 40); }
/**
 * Una función del descriptor «no se programa» (un deber general o algo que
 * pasa cuando corresponde): sale del cálculo de funciones por cubrir.
 * data = { persona_email, clave, no_se_programa: true|false }.
 */
function marcarFuncion(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Lo decide el Director o el administrador del módulo.');
  const email = norm_(data.persona_email);
  const fila = personasModulo_(db).find((x) => norm_(x.persona_email) === email);
  if (!fila) return errorValidacion('persona_email', 'No es una persona del módulo.');
  const x = descriptorDe_(db, email);
  const f = x.descriptor ? lineasDescriptor_(x.descriptor).find((l) => l.clave === String(data.clave || '')) : null;
  if (!f) return errorValidacion('clave', 'Esa función no está en su descriptor vigente.');
  const fuera = arreglo_(fila.funciones_no_programadas).map(String).filter((k) => k !== f.clave);
  if (data.no_se_programa) fuera.push(f.clave);
  actualizarFilaPorId_(db, 'CMP_PERSONAS', 'persona_email', fila.persona_email, { funciones_no_programadas: fuera, actualizado_por: r.email, actualizado_en: ahora_() });
  bitacora_(db, 'persona', email, data.no_se_programa ? 'funcion_no_programar' : 'funcion_programar', '', f.texto.slice(0, 200), r.email);
  return descriptores(db, { persona_email: email }, ctx);
}
/**
 * De qué funciones del descriptor sale una actividad del cargo. Es un dato de
 * referencia: no cambia la regla ni la aprobación. data = { plantilla_id, funciones: [clave] }.
 */
function origenActividad(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Lo decide el Director o el administrador del módulo.');
  const p = plantillasVivas_(db).find((x) => x.plantilla_id === data.plantilla_id);
  if (!p) return errorValidacion('plantilla_id', 'No existe esa actividad del cargo.');
  const email = norm_(p.persona_email);
  const x = descriptorDe_(db, email);
  const validas = new Set(x.descriptor ? lineasDescriptor_(x.descriptor).map((l) => l.clave) : []);
  const claves = clavesValidas_(data.funciones).filter((k) => validas.has(k));
  actualizarFilaPorId_(db, 'CMP_PLANTILLAS_FIJAS', 'plantilla_id', p.plantilla_id, { funciones_origen: claves, actualizado_por: r.email, actualizado_en: ahora_() });
  bitacora_(db, 'plantilla', p.plantilla_id, 'origen_funciones', JSON.stringify(arreglo_(p.funciones_origen)), JSON.stringify(claves), r.email);
  // Una función que ya cubre una actividad deja de estar «no se programa».
  const fila = personasModulo_(db).find((y) => norm_(y.persona_email) === email);
  if (fila && claves.length) {
    const fuera = arreglo_(fila.funciones_no_programadas).map(String);
    if (fuera.some((k) => claves.indexOf(k) !== -1)) actualizarFilaPorId_(db, 'CMP_PERSONAS', 'persona_email', fila.persona_email, { funciones_no_programadas: fuera.filter((k) => claves.indexOf(k) === -1) });
  }
  return descriptores(db, { persona_email: email }, ctx);
}

/**
 * Estado de los descriptores de las personas del módulo: quién tiene
 * descriptor, cuántas de sus funciones ya son actividades del cargo y cuáles
 * faltan. Gestión: todas; una jefatura: ella y su gente; los demás: lo suyo.
 */
function descriptores(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const d = datos_(db);
  const vivas = plantillasVivas_(db);
  const pedida = norm_(data.persona_email);
  // El Director asigna y revisa: no se mide, así que no tiene actividades del cargo que cargar.
  const director = norm_(ajuste_(db, 'director_email'));
  const lista = d.personas.filter((p) => p.en_modulo && p.id !== director && puedeVerPersona_(db, r, p.id, p) && (!pedida || p.id === pedida))
    .sort((a, b) => (a.orden - b.orden) || (a.nombre < b.nombre ? -1 : 1));
  const personas = lista.map((p) => {
    const suyas = vivas.filter((x) => norm_(x.persona_email) === p.id);
    const s = sugerenciasDescriptor_(db, p.id, suyas);
    const total = s.funciones.length;
    // Fuera del cálculo: las marcadas «no se programa» y las que parecen eventuales (si nadie las cubre).
    const fueraF = s.funciones.filter((f) => !f.ya_es_fija && (f.no_se_programa || f.eventual));
    const cubiertas = s.funciones.filter((f) => f.ya_es_fija).length;
    const programables = total - fueraF.length;
    const estado = !s.ficha ? 'sin_ficha' : !s.descriptor ? 'sin_descriptor' : !total ? 'sin_funciones' : !suyas.length ? 'sin_actividades' : cubiertas >= programables ? 'completo' : 'parcial';
    const out = {
      email: p.id, nombre: p.nombre, cargo: p.cargo || (s.descriptor && s.descriptor.cargo) || '', es_jefatura: p.es_jefatura, jefatura_email: p.jefatura_id || '',
      estado, descriptor: s.descriptor, vinculo: s.vinculo || '', sgc_persona_id: s.sgc_persona_id || '',
      funciones_total: total, funciones_programables: programables, funciones_cubiertas: cubiertas,
      funciones_no_programadas: s.funciones.filter((f) => f.no_se_programa).length, funciones_eventuales: fueraF.filter((f) => !f.no_se_programa).length,
      actividades: { aprobadas: suyas.filter((x) => x.estado === 'APROBADA').length, por_aprobar: suyas.filter((x) => x.estado === 'PENDIENTE').length, total: suyas.length,
        diarias: suyas.filter((x) => x.regla === 'diaria' && x.estado === 'APROBADA').length }
    };
    if (pedida) {
      out.funciones = s.funciones;
      out.actividades_lista = suyas.map((x) => ({ plantilla_id: x.plantilla_id, texto: x.texto, estado: x.estado, regla_texto: M.describirRegla(x), funciones_origen: arreglo_(x.funciones_origen) }));
    }
    return out;
  });
  // Primero lo que se puede hacer ya (pasar funciones), después lo que espera un descriptor, al final lo que está al día.
  const PRIORIDAD = { sin_actividades: 0, parcial: 1, sin_funciones: 2, sin_descriptor: 3, sin_ficha: 4, completo: 5 };
  personas.sort((a, b) => (b.es_jefatura - a.es_jefatura) || (PRIORIDAD[a.estado] - PRIORIDAD[b.estado]));
  // La gestión ve las fichas de Calidad para vincular; a quien no tiene, se le sugiere la de su nombre.
  let fichas = [];
  if (r.gestiona) {
    fichas = fichasSgc_(db, d.personas.filter((p) => p.en_modulo));
    personas.forEach((p) => {
      if (p.estado !== 'sin_ficha' && p.estado !== 'sin_descriptor') return;
      const libre = fichas.filter((f) => f.descriptor && f.persona_id !== p.sgc_persona_id && !f.vinculada_a.length && nombreCalza_(f.nombre, p.nombre));
      if (libre.length === 1) p.ficha_sugerida = { persona_id: libre[0].persona_id, nombre: libre[0].nombre, cargo: libre[0].cargo, version: libre[0].descriptor.version };
    });
  }
  const cuenta = (e) => personas.filter((x) => x.estado === e).length;
  return {
    personas, fichas,
    resumen: { total: personas.length, sin_descriptor: cuenta('sin_ficha') + cuenta('sin_descriptor') + cuenta('sin_funciones'), sin_actividades: cuenta('sin_actividades'), parcial: cuenta('parcial'), completo: cuenta('completo') },
    reglas: M.REGLAS_FIJAS,
    puede: { crear: r.gestiona, aprobar: r.director }
  };
}

/**
 * Convertir varias funciones del descriptor en actividades del cargo de una
 * vez. data = { persona_email, items: [{ texto, regla, dia, ajuste }] }. Se
 * valida todo antes de guardar: con una línea mala no se crea ninguna. Lo del
 * Director queda aprobado; lo del administrador espera su aprobación.
 */
function crearDesdeDescriptor(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Las actividades del cargo las carga el administrador del módulo y las aprueba el Director.');
  const persona = norm_(data.persona_email);
  const d = datos_(db);
  const p = personasPorId_(d.personas)[persona];
  if (!p || !p.en_modulo) return errorValidacion('persona_email', 'Elige a una persona del módulo.');
  const items = arreglo_(data.items);
  if (!items.length) return errorValidacion('items', 'Marca al menos una función.');
  if (items.length > 40) return errorValidacion('items', 'Máximo 40 por vez.');
  const s = sugerenciasDescriptor_(db, persona, plantillasVivas_(db).filter((x) => norm_(x.persona_email) === persona));
  const fuente = s.descriptor ? texto_('Descriptor de cargo' + (s.descriptor.cargo ? ' ' + s.descriptor.cargo : '') + (s.descriptor.version ? ' (' + s.descriptor.version + ')' : ''), 200) : 'Descriptor de cargo';
  const errores = [];
  items.forEach((it, i) => {
    const sinDia = it.regla === 'ultimo_habil' || it.regla === 'diaria';
    const malo = M.validarRegla({ regla: it.regla, dia: sinDia ? '' : it.dia });
    if (texto_(it.texto, 300).length < 5) errores.push('Línea ' + (i + 1) + ': escribe la actividad.');
    else if (malo) errores.push('Línea ' + (i + 1) + ' («' + texto_(it.texto, 40) + '»): ' + malo);
  });
  if (errores.length) return Object.assign(errorValidacion('items', errores.join(' ')), { codigo: 'LINEAS_CON_ERROR', errores });
  const creadas = [];
  let tareas = 0;
  items.forEach((it) => {
    const v = guardarPlantillaFija(db, { persona_email: persona, texto: it.texto, regla: it.regla, dia: it.dia, ajuste: it.ajuste || '', fuente, detalle: texto_(it.detalle, 1500), funciones_origen: clavesValidas_(it.funciones) }, ctx);
    if (v && v.plantilla_id) { creadas.push({ plantilla_id: v.plantilla_id, texto: v.texto, estado: v.estado, regla_texto: v.regla_texto }); tareas += v.tareas_nuevas || 0; }
  });
  return { persona_email: persona, creadas, tareas_nuevas: tareas, aprobadas: creadas.length > 0 && creadas.every((x) => x.estado === 'APROBADA') };
}

/**
 * «Marcar hechas» varias tareas propias de una vez, con un solo comentario
 * (el uso diario que pidió la reunión del 18-12: «cada jefatura entra,
 * comenta lo que hizo y marca sus tareas»). Cada una se cierra con la misma
 * regla que cerrarCompromiso; las que no se puedan se informan sin frenar al resto.
 */
function cerrarVarios(db, data, ctx) {
  const r = roles_(db, ctx);
  const ids = arreglo_(data.ids).map(String).filter((x, i, a) => x && a.indexOf(x) === i);
  if (!ids.length) return errorValidacion('ids', 'Marca al menos una tarea.');
  if (ids.length > 60) return errorValidacion('ids', 'Máximo 60 por vez.');
  const evidencia = data.evidencia ? objeto_(data.evidencia) : { comentario: texto_(data.comentario, 2000), enlace: /^https?:\/\/\S+$/i.test(texto_(data.comentario, 2000)) ? texto_(data.comentario, 2000) : '' };
  const ev = evidenciaCierre_(db, evidencia, true);
  if (ev.error) return ev.error;
  const hechas = [], no = [];
  ids.forEach((id) => {
    const v = cerrarCompromiso(db, { compromiso_id: id, evidencia }, ctx);
    if (v && v.compromiso_id) hechas.push({ compromiso_id: v.compromiso_id, codigo: v.codigo, estado: v.estado });
    else no.push({ compromiso_id: id, motivo: (v && v.message) || 'No se pudo.' });
  });
  return { hechas, no_cerradas: no, a_tiempo: hechas.filter((x) => x.estado === 'cumplido_a_tiempo').length };
}

/** Lista de tareas fijas. Gestión: todas; una jefatura: las suyas y las de su equipo; cada persona: las suyas. */
function plantillasFijas(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.ve) return errorForbidden('No tienes acceso al módulo de cumplimiento.');
  const d = datos_(db);
  const feriados = feriados_(db);
  const equipo = r.jefatura ? equipoDe_(db, r.email) : [];
  const persona = norm_(data.persona_email);
  let lista = plantillasVivas_(db).filter((p) => r.gestiona || esMio_(r, p.persona_email) || equipo.indexOf(norm_(p.persona_email)) !== -1);
  if (persona) lista = lista.filter((p) => norm_(p.persona_email) === persona);
  const out = {
    plantillas: lista.map((p) => vistaPlantilla_(p, d, feriados)).sort((a, b) => (a.persona < b.persona ? -1 : a.persona > b.persona ? 1 : (a.texto < b.texto ? -1 : 1))),
    reglas: M.REGLAS_FIJAS, mes_actual: M.periodoDe(hoy_()).id,
    puede: { crear: r.gestiona, aprobar: r.director }
  };
  if (r.gestiona && persona) out.sugerencias = sugerenciasDescriptor_(db, persona, lista);
  return out;
}

/**
 * Crea o edita una tarea fija. La del Director queda aprobada al guardarla;
 * la del administrador espera su aprobación. Editar el texto, la persona o la
 * regla de una aprobada la devuelve a «por aprobar» (lo ya creado queda).
 */
function guardarPlantillaFija(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Las tareas fijas las carga el administrador del módulo y las aprueba el Director.');
  const previa = data.plantilla_id ? plantillasVivas_(db).find((p) => p.plantilla_id === data.plantilla_id) : null;
  if (data.plantilla_id && !previa) return errorValidacion('plantilla_id', 'No existe esa tarea fija.');
  const val = (k) => (data[k] !== undefined ? data[k] : previa ? previa[k] : '');
  const persona = norm_(val('persona_email'));
  const d = datos_(db);
  const p = personasPorId_(d.personas)[persona];
  if (!p || !p.en_modulo) return errorValidacion('persona_email', 'Elige a una persona del módulo.');
  const texto = texto_(val('texto'), 300);
  if (texto.length < 5) return errorValidacion('texto', 'Escribe la tarea: verbo + resultado («Enviar la planilla de apertura del mes»).');
  const sinDia = val('regla') === 'ultimo_habil' || val('regla') === 'diaria';
  const regla = { regla: String(val('regla') || ''), dia: sinDia ? '' : Number(val('dia')) || '', ajuste: val('regla') !== 'diaria' && AJUSTES_FIJA.indexOf(val('ajuste')) !== -1 ? val('ajuste') : '' };
  const malo = M.validarRegla(regla);
  if (malo) return errorValidacion('regla', malo);
  const mesActual = M.periodoDe(hoy_()).id;
  const desde = val('vigente_desde') ? M.idPeriodo(val('vigente_desde')) : mesActual;
  if (!desde) return errorValidacion('vigente_desde', 'Mes inválido (AAAA-MM).');
  const fila = {
    persona_email: persona, texto, detalle: texto_(val('detalle'), 1500), regla: regla.regla, dia: regla.dia, ajuste: regla.ajuste,
    vigente_desde: desde, fuente: texto_(val('fuente'), 200), actualizado_por: r.email, actualizado_en: ahora_()
  };
  if (data.funciones_origen !== undefined || !previa) fila.funciones_origen = clavesValidas_(val('funciones_origen'));
  const cambiaLoMedido = !previa || ['persona_email', 'texto', 'regla', 'dia', 'ajuste', 'vigente_desde'].some((k) => String(fila[k]) !== String(k === 'persona_email' ? norm_(previa[k]) : previa[k] || ''));
  const apruebaYa = (r.director || r.admin) && !esMio_(r, persona);
  if (cambiaLoMedido || previa.estado === 'RECHAZADA') {
    Object.assign(fila, apruebaYa
      ? { estado: 'APROBADA', aprobada_por: r.email, aprobada_en: ahora_(), motivo_rechazo: '' }
      : { estado: 'PENDIENTE', aprobada_por: '', aprobada_en: '', motivo_rechazo: '' });
  }
  let id;
  if (previa) {
    id = previa.plantilla_id;
    actualizarFilaPorId_(db, 'CMP_PLANTILLAS_FIJAS', 'plantilla_id', id, fila);
    if (cambiaLoMedido && previa.estado === 'APROBADA') anularOcurrenciasFuturas_(db, id, r.email, MOTIVO_REHACER);
    bitacora_(db, 'plantilla', id, 'editar', JSON.stringify({ texto: previa.texto, regla: previa.regla, dia: previa.dia, estado: previa.estado }), JSON.stringify({ texto, regla: fila.regla, dia: fila.dia, estado: fila.estado || previa.estado }), r.email);
  } else {
    id = uuid_();
    agregarFila_(db, 'CMP_PLANTILLAS_FIJAS', Object.assign({ plantilla_id: id, vigente_hasta: '', baja_motivo: '', creado_por: r.email, creado_en: ahora_(), activa: true }, fila));
    bitacora_(db, 'plantilla', id, apruebaYa ? 'crear_aprobada' : 'crear_pendiente', '', JSON.stringify({ persona, texto, regla: fila.regla, dia: fila.dia }), r.email);
  }
  const creadas = generarFijas_(db, r.email);
  const ahora = plantillasVivas_(db).find((x) => x.plantilla_id === id);
  return Object.assign(vistaPlantilla_(ahora, datos_(db), feriados_(db)), { tareas_nuevas: creadas.length });
}

/** El Director aprueba (y desde ese momento se crean sus tareas) o rechaza con motivo. */
function resolverPlantillaFija(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('Las actividades del cargo las aprueba el Director o el administrador del módulo.');
  const p = plantillasVivas_(db).find((x) => x.plantilla_id === data.plantilla_id);
  if (!p) return errorValidacion('plantilla_id', 'No existe esa tarea fija.');
  if (esMio_(r, p.persona_email)) return errorForbidden('Es una actividad tuya: la aprueba otra persona de la gestión.');
  if (p.estado !== 'PENDIENTE') return errorValidacion('plantilla_id', 'Esa tarea fija no está esperando aprobación.');
  const ahora = ahora_();
  if (!verdadero_(data.aprobar)) {
    const motivo = texto_(data.motivo, 600);
    if (!motivo) return errorValidacion('motivo', 'Indica por qué no se aprueba.');
    actualizarFilaPorId_(db, 'CMP_PLANTILLAS_FIJAS', 'plantilla_id', p.plantilla_id, { estado: 'RECHAZADA', motivo_rechazo: motivo, actualizado_por: r.email, actualizado_en: ahora });
    bitacora_(db, 'plantilla', p.plantilla_id, 'rechazar', '', motivo, r.email);
    return { plantilla_id: p.plantilla_id, estado: 'RECHAZADA' };
  }
  actualizarFilaPorId_(db, 'CMP_PLANTILLAS_FIJAS', 'plantilla_id', p.plantilla_id, { estado: 'APROBADA', aprobada_por: r.email, aprobada_en: ahora, motivo_rechazo: '', actualizado_por: r.email, actualizado_en: ahora });
  bitacora_(db, 'plantilla', p.plantilla_id, 'aprobar', '', '', r.email);
  const creadas = generarFijas_(db, r.email);
  const v = plantillasVivas_(db).find((x) => x.plantilla_id === p.plantilla_id);
  return Object.assign(vistaPlantilla_(v, datos_(db), feriados_(db)), { tareas_nuevas: creadas.length });
}

/**
 * Dar de baja una tarea fija (ya no corresponde al cargo): deja de crear
 * tareas y se anulan las que tenía por delante y abiertas (lo vencido o
 * cumplido queda como está: ya contó).
 */
function bajaPlantillaFija(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('La baja la hace el administrador o el Director.');
  const p = plantillasVivas_(db).find((x) => x.plantilla_id === data.plantilla_id);
  if (!p) return errorValidacion('plantilla_id', 'No existe esa tarea fija.');
  const motivo = texto_(data.motivo, 600);
  if (motivo.length < 3) return errorValidacion('motivo', 'Indica por qué se da de baja.');
  const ahora = ahora_();
  const hoy = hoy_();
  actualizarFilaPorId_(db, 'CMP_PLANTILLAS_FIJAS', 'plantilla_id', p.plantilla_id, { activa: false, vigente_hasta: M.periodoDe(hoy).id, baja_motivo: motivo, actualizado_por: r.email, actualizado_en: ahora });
  bitacora_(db, 'plantilla', p.plantilla_id, 'baja', '', motivo, r.email);
  const anuladas = anularOcurrenciasFuturas_(db, p.plantilla_id, r.email, 'Tarea fija dada de baja: ' + motivo);
  return { plantilla_id: p.plantilla_id, activa: false, anuladas };
}
// Las tareas que vienen (abiertas, de hoy en adelante) de una plantilla se anulan.
const MOTIVO_REHACER = 'Cambió la actividad del cargo: se rehace con la regla nueva.';
function anularOcurrenciasFuturas_(db, plantillaId, por, motivo) {
  const d = datos_(db);
  const hoy = hoy_();
  const ahora = ahora_();
  const anuladas = [];
  d.filas.filter((f) => f.plantilla_id === plantillaId && !f.anulado_en).forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    const est = estadoHoy_(c, d).estado;
    if ((est !== 'pendiente' && est !== 'en_curso' && est !== 'borrador') || (c.fecha_limite && c.fecha_limite < hoy)) return;
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', f.compromiso_id, { anulado_en: ahora, anulado_por: por, anulado_motivo: motivo, actualizado_por: por, actualizado_en: ahora });
    bitacora_(db, 'compromiso', f.compromiso_id, 'anular', est, motivo, por);
    recalcularEstado_(db, f.compromiso_id, por);
    anuladas.push(f.codigo);
  });
  return anuladas;
}

function notificaciones_() { return require('./notificaciones'); }
/**
 * 2026-12-23 (pedido del dueño): los correos llegan a las JEFATURAS y al
 * Director. La jefatura de una persona es ella misma si lo es; si no, la
 * primera hacia arriba en el organigrama. '' = no tiene (solo la ve el Director).
 */
function jefaturaDe_(d, email) {
  const porId = personasPorId_(d.personas);
  let e = norm_(email);
  for (let i = 0; e && i < 6; i++) {
    const p = porId[e];
    if (!p) return '';
    if (p.es_jefatura) return e;
    e = p.jefatura_id;
  }
  return '';
}
/** Un aviso sobre `email`: le llega a su jefatura (o al Director si es suyo). */
function enviarAJefatura_(db, d, email, opciones) {
  const dest = email === norm_(ajuste_(db, 'director_email')) ? email : jefaturaDe_(d, email);
  if (!dest || !d.cuentas[dest]) return null;
  if (dest === email) return enviar_(db, Object.assign({}, opciones, { destinatario: dest }));
  const nombre = d.nombres[email] || email;
  return enviar_(db, Object.assign({}, opciones, { destinatario: dest, asunto: opciones.asunto + ' · ' + nombre,
    cuerpo: 'Este aviso es por ' + nombre + ', de tu equipo.\n\n' + opciones.cuerpo.replace(/^Hola [^\n]+,\n+/, '') }));
}
function enviar_(db, opciones) {
  try {
    const o = opciones.html ? opciones : Object.assign({ html: Correo.htmlAviso({ asunto: opciones.asunto, cuerpo: opciones.cuerpo, hoy: hoy_() }) }, opciones);
    const p = notificaciones_().enviarCorreoModulo(db, o);
    if (p && typeof p.catch === 'function') p.catch((e) => console.error('correo de cumplimiento:', e && e.message));
    return p;
  } catch (e) { console.error('correo de cumplimiento:', e && e.message); return null; }
}
/**
 * §10 «si no cuadra, bloquea la publicación y avisa a Luis»: correo a los
 * administradores del módulo (o al Director si aún no hay). Uno por día y
 * mes (dedup por clave). Devuelve a cuántos se avisó.
 */
function avisarNoCuadra_(db, periodoId, errores) {
  const admins = arreglo_(ajuste_(db, 'administradores')).map(norm_).filter(Boolean);
  const destinos = admins.length ? admins : [norm_(ajuste_(db, 'director_email'))].filter(Boolean);
  const hoy = hoy_();
  if (!M.esHabil(hoy, feriados_(db))) return 0; // ningún correo automático en fin de semana ni feriado
  const cuerpo = 'El tablero de cumplimiento de jefaturas del mes ' + periodoId + ' no cuadra, así que no se publica a las jefaturas' +
    ' (ni se congela).\n\nLo que no cuadra:\n- ' + (errores || []).join('\n- ') +
    '\n\nEntra a SIGSO > Cumplimiento > Compromisos, corrige los datos y el tablero vuelve a publicarse solo.';
  destinos.forEach((email) => enviar_(db, {
    solicitudId: 'CMP_NO_CUADRA:' + periodoId + ':' + email + ':' + hoy, destinatario: email, evento: 'CMP_NO_CUADRA',
    asunto: 'SIGSO — El mes ' + periodoId + ' no cuadra', cuerpo, ventanaMinutos: 24 * 60
  }));
  return destinos.length;
}

/**
 * Lo del día, por jefatura (lo suyo y lo de su gente): `ayer` = vencido sin
 * cerrar, `hoy` = vence hoy, `en2` = vence hasta el segundo día hábil
 * siguiente (así lo de un fin de semana o feriado se avisa antes) y
 * `cerradas` = cerrado hoy. Están todas las jefaturas, aunque no tengan nada.
 */
function delDia_(db, d, hoy) {
  const feriados = feriados_(db);
  let hasta = hoy;
  for (let n = 0; n < 2;) { hasta = M.sumarDias(hasta, 1); if (M.esHabil(hasta, feriados)) n++; }
  const porPersona = {};
  const de = (j) => (porPersona[j] = porPersona[j] || { ayer: [], hoy: [], en2: [], cerradas: [] });
  d.personas.forEach((p) => { if (p.es_jefatura && p.en_modulo) de(p.id); });
  d.filas.forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    if (!c || f.anulado_en) return;
    const est = estadoHoy_(c, d).estado, abierta = est === 'pendiente' || est === 'en_curso';
    let tipo = '';
    if (fecha_(f.fecha_cierre_real) === hoy) tipo = 'cerradas';
    else if (!c.fecha_limite) return;
    else if (abierta && c.fecha_limite === hoy) tipo = 'hoy';
    else if (abierta && c.fecha_limite > hoy && c.fecha_limite <= hasta) tipo = 'en2';
    else if (est === 'vencido' && c.fecha_limite < hoy) tipo = 'ayer';
    if (!tipo) return;
    const vistas = {};
    c.responsables_principales.forEach((e) => {
      const j = jefaturaDe_(d, e) || e;
      if (vistas[j]) return; // de dos responsables del mismo equipo, una vez
      vistas[j] = true;
      de(j)[tipo].push({ codigo: f.codigo, texto: f.texto, fecha: c.fecha_limite, quien: j === e ? '' : d.nombres[e] || e });
    });
  });
  // Lo vencido hace menos, primero; lo próximo, por fecha.
  Object.keys(porPersona).forEach((e) => {
    porPersona[e].ayer.sort((a, b) => (a.fecha > b.fecha ? -1 : a.fecha < b.fecha ? 1 : 0));
    porPersona[e].en2.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  });
  return porPersona;
}

/**
 * §10 Recordatorios (2026-12-23, pedido del dueño): dos al día, 09:00 y 16:00,
 * solo en días hábiles (ni sábados, ni domingos, ni feriados), aunque no venza
 * nada. A cada jefatura con cuenta, lo suyo y lo de su gente; al Director, uno
 * solo con todas. El de las 16:00 (momento = 'tarde') suma lo cerrado hoy, y el
 * último día hábil de la semana lo reemplaza el de felicitaciones. Uno por
 * persona y horario (dedup).
 */
function recordatoriosDiarios(db, ahora, momento) {
  if (ahora) _fijarReloj(() => ahora);
  try {
    const hoy = hoy_(), tarde = momento === 'tarde';
    const nada = { fecha: hoy, enviados: [], director: 0, sin_fecha: 0, semanal: 0 };
    if (!M.esHabil(hoy, feriados_(db))) return nada;
    if (tarde && felicitacionesSemana(db).enviados) return Object.assign(nada, { felicitaciones: true });
    const d = datos_(db);
    const porPersona = delDia_(db, d, hoy);
    const clave = hoy + (tarde ? ':tarde' : '');
    const director = norm_(ajuste_(db, 'director_email'));
    const { marcador, mesDe, siCierra } = marcadorDe_(db, d, hoy);
    const linea = (t) => t.codigo + ' — ' + t.texto + (t.quien ? ' (' + t.quien + ')' : '');
    const enviados = [];
    Object.keys(porPersona).forEach((email) => {
      const p = porPersona[email];
      // Sin jefatura en el módulo (o el propio Director): va solo en el resumen del Director.
      if (email === director || jefaturaDe_(d, email) !== email || !d.cuentas[email]) return;
      const partes = [];
      if (tarde && p.cerradas.length) partes.push('Cerrado hoy:\n- ' + p.cerradas.map(linea).join('\n- '));
      if (p.ayer.length) partes.push('Vencido sin cerrar (resta puntaje hasta cerrarlo):\n- ' + p.ayer.map(linea).join('\n- '));
      if (p.hoy.length) partes.push('Vence hoy:\n- ' + p.hoy.map(linea).join('\n- '));
      if (p.en2.length) partes.push('Vence en los próximos días:\n- ' + p.en2.map(linea).join('\n- '));
      const n = p.ayer.length + p.hoy.length + p.en2.length;
      if (!n) partes.push('No tienes tareas vencidas ni por vencer en los próximos días.');
      const nombre = String(d.nombres[email] || '').split(' ')[0];
      const cuerpo = (nombre ? 'Hola ' + nombre + ',\n\n' : '') + partes.join('\n\n') +
        (n ? '\n\nPara marcarla cumplida cuenta qué hiciste y deja la prueba: un enlace (Drive, correo, plataforma), una foto o un archivo. Si no alcanzas, pide más plazo antes de que venza: después ya no se puede.' : '') +
        '\n\nEntra a SIGSO > Cumplimiento de jefaturas > Mis tareas.';
      const html = Correo.htmlPersona({ nombre: d.nombres[email], hoy, p, mes: mesDe(email), marcador, yo: marcador.find((x) => x.email === email), tarde,
        meta: siCierra(email, [].concat(p.ayer, p.hoy, p.en2).map((t) => t.codigo)) });
      enviar_(db, { solicitudId: 'CMP_RECORDATORIO:' + email + ':' + clave, destinatario: email, evento: 'CMP_RECORDATORIO', asunto: Correo.asuntoPersona(p, tarde), cuerpo, html, ventanaMinutos: 24 * 60 });
      enviados.push({ email, compromisos: n });
    });
    const alDirector = director ? avisarDirector_(db, d, hoy, director, porPersona, marcador, linea, tarde) : 0;
    // Una vez al mes lo que no tiene fecha y, al cierre de la semana, el resumen de pruebas: solo con el de la mañana.
    const sin_fecha = tarde ? 0 : avisarSinFecha_(db, d, hoy);
    const semanal = !tarde && cierraSemana_(db, hoy) ? resumenSemanalPruebas_(db, d, hoy) : 0;
    return { fecha: hoy, enviados, director: alDirector, sin_fecha, semanal };
  } finally {
    if (ahora) _fijarReloj(null);
  }
}

/**
 * El marcador de las jefaturas (2026-12-23, pedido del dueño: incentivar la
 * competencia): % del mes, puesto (los empates lo comparten) y lo cerrado en la
 * semana. Mismo % que el tablero; si el mes no cuadra no se publica, y queda vacío.
 */
function marcadorDe_(db, d, hoy) {
  const entrada = entradaMotor_(db, d, M.periodoDe(hoy).id);
  const publicable = M.tablero(entrada).publicable;
  const lunes = M.sumarDias(hoy, -((M.diaSemana(hoy) + 6) % 7));
  const mesDe = (e) => {
    const n = conteoTareas_(d, e), r = M.resultadoPersona(e, entrada), pct = publicable ? r.pct_total_mostrado : null;
    return { pct: pct === undefined ? null : pct, semaforo: publicable ? r.semaforo : 'sin_medicion', a_tiempo: n.q_a_tiempo, con_atraso: n.q_con_atraso, atrasadas: n.q_atrasadas, pendientes: n.q_pendientes, total: n.q_total };
  };
  const marcador = !publicable ? [] : d.personas.filter((p) => p.es_jefatura && p.en_modulo).map((p) => {
    const mes = mesDe(p.id);
    const cerradas = tareasDe_(d, p.id).filter((v) => CUMPLIDOS_.indexOf(v.estado) !== -1 && v.fecha_cierre_real >= lunes && v.fecha_cierre_real <= hoy);
    return { email: p.id, nombre: p.nombre, pct: mes.pct, atrasadas: mes.atrasadas, lugar: null, orden: p.orden,
      semana: { cerradas: cerradas.length, a_tiempo: cerradas.filter((v) => v.estado === 'cumplido_a_tiempo').length } };
  }).sort((a, b) => ((b.pct === null ? -1 : b.pct) - (a.pct === null ? -1 : a.pct)) || (a.orden - b.orden));
  marcador.forEach((x) => { if (x.pct !== null) x.lugar = 1 + marcador.filter((y) => y.pct !== null && y.pct > x.pct).length; });
  // «Si cierras hoy estas tareas, subes a…»: el mismo cálculo, con esas tareas cerradas hoy.
  const siCierra = (e, codigos) => {
    if (!publicable) return null;
    const suyas = d.motor.filter((c) => codigos.indexOf(c.codigo) !== -1 && c.responsables_principales.indexOf(e) !== -1).map((c) => c.id);
    if (!suyas.length) return null;
    const d2 = Object.assign({}, d, { motor: d.motor.map((c) => (suyas.indexOf(c.id) === -1 ? c : Object.assign({}, c, { fecha_cierre_real: hoy }))) });
    const antes = mesDe(e).pct, pct = M.resultadoPersona(e, entradaMotor_(db, d2, M.periodoDe(hoy).id)).pct_total_mostrado;
    if (pct === null || pct === undefined || antes === null || pct <= antes) return null;
    return { pct, tareas: suyas.length, lugar: 1 + marcador.filter((y) => y.email !== e && y.pct !== null && y.pct > pct).length };
  };
  return { marcador, mesDe, siCierra };
}

/** ¿Hoy cierra la semana laboral? El viernes o, si es feriado, el último día hábil antes. */
function cierraSemana_(db, hoy) {
  const feriados = feriados_(db);
  if (!M.esHabil(hoy, feriados)) return false;
  for (let f = M.sumarDias(hoy, 1); M.diaSemana(f) >= 1 && M.diaSemana(f) <= 5; f = M.sumarDias(f, 1)) if (M.esHabil(f, feriados)) return false;
  return true;
}

/**
 * Cierre de la semana (16:00): felicitaciones y marcador a cada jefatura y al
 * Director, en vez del recordatorio de la tarde. Uno por semana. A cada
 * jefatura le suma lo que aún le vence hoy.
 */
function felicitacionesSemana(db, ahora) {
  if (ahora) _fijarReloj(() => ahora);
  try {
    const hoy = hoy_();
    if (!cierraSemana_(db, hoy)) return { fecha: hoy, enviados: 0 };
    const d = datos_(db);
    const { marcador } = marcadorDe_(db, d, hoy);
    // Con menos de dos jefaturas medidas (primeros días del mes) no hay marcador que mostrar.
    if (marcador.filter((x) => x.lugar !== null).length < 2) return { fecha: hoy, enviados: 0 };
    const director = norm_(ajuste_(db, 'director_email'));
    const lista = marcador.map((x) => (x.lugar ? x.lugar + '.º ' : '- ') + x.nombre + ': ' + (x.pct === null ? 'aún sin tareas medidas' : x.pct + ' %')).join('\n');
    const premios = Correo.reconocimientos(marcador).map((x) => x[0] + ': ' + x[1] + ' (' + x[2] + ')').join('\n');
    const destinos = marcador.filter((x) => d.cuentas[x.email] && x.email !== director).map((x) => ({ email: x.email, yo: x }));
    if (director) destinos.push({ email: director, yo: null });
    const porPersona = delDia_(db, d, hoy);
    destinos.forEach(({ email, yo }) => {
      const venceHoy = yo && porPersona[email] ? porPersona[email].hoy : [];
      const titulo = Correo.tituloViernes(yo);
      enviar_(db, { solicitudId: 'CMP_FELICITACIONES:' + hoy, destinatario: email, evento: 'CMP_FELICITACIONES', asunto: titulo,
        cuerpo: titulo + '\n\nMarcador de ' + nombreMes_(M.periodoDe(hoy).id) + ':\n' + lista + (premios ? '\n\nReconocimientos de la semana:\n' + premios : '') +
          (venceHoy.length ? '\n\nVence hoy:\n' + venceHoy.map((t) => '- ' + t.codigo + ' — ' + t.texto).join('\n') : '') + '\n\nEntra a SIGSO > Cumplimiento de jefaturas.',
        html: Correo.htmlViernes({ hoy, marcador, yo, venceHoy }), ventanaMinutos: 24 * 60 });
    });
    return { fecha: hoy, enviados: destinos.length };
  } finally {
    if (ahora) _fijarReloj(null);
  }
}

/** El correo del Director: todas las jefaturas (y quien no tenga una) con lo del día. */
function avisarDirector_(db, d, hoy, director, porPersona, marcador, linea, tarde) {
  const vacio = { ayer: [], hoy: [], en2: [], cerradas: [] };
  const personas = d.personas.filter((p) => p.en_modulo && p.es_jefatura || porPersona[p.id])
    .sort((a, b) => (Number(b.es_jefatura) - Number(a.es_jefatura)) || (a.orden - b.orden) || (a.nombre < b.nombre ? -1 : 1))
    .map((p) => ({ nombre: p.nombre, area: p.area, p: porPersona[p.id] || vacio }));
  if (!personas.length) return 0;
  const suma = (k) => personas.reduce((s, x) => s + x.p[k].length, 0);
  const con = personas.filter((x) => x.p.ayer.length || x.p.hoy.length || x.p.en2.length || (tarde && x.p.cerradas.length));
  const cuerpo = (con.length ? 'Tareas de las jefaturas:\n\n' + con.map((x) => x.nombre + ':\n' +
    [].concat(tarde ? x.p.cerradas.map((t) => '- Cerrada hoy: ' + linea(t)) : [], x.p.ayer.map((t) => '- Vencida: ' + linea(t)), x.p.hoy.map((t) => '- Vence hoy: ' + linea(t)), x.p.en2.map((t) => '- Próxima: ' + linea(t))).join('\n')).join('\n\n')
    : 'Las jefaturas están al día: no hay tareas vencidas ni por vencer en los próximos días.') +
    '\n\nEntra a SIGSO > Cumplimiento de jefaturas > Resumen.';
  const resumen = Correo.resumenTxt({ ayer: suma('ayer'), hoy: suma('hoy'), en2: suma('en2') }) || 'todo al día';
  const cerradas = suma('cerradas');
  enviar_(db, { solicitudId: 'CMP_DIRECTOR:' + hoy + (tarde ? ':tarde' : ''), destinatario: director, evento: 'CMP_DIRECTOR',
    asunto: tarde ? 'SIGSO — Cómo va el día: ' + (cerradas === 1 ? '1 tarea cerrada' : cerradas + ' tareas cerradas') + ' · ' + resumen : 'SIGSO — Jefaturas hoy: ' + resumen,
    cuerpo, html: Correo.htmlDirector({ hoy, personas, marcador, tarde }), ventanaMinutos: 24 * 60 });
  return con.length;
}

// ================================================================= REINICIO, FECHAS Y AVISOS (2026-12-21)
// Pedido de Luis tras ver el resumen: Hernán, Camila, Lisseth y Valentina
// tenían cumplidas sin prueba. Se reabren («Falta la prueba», valen 0) y, si
// suben la prueba dentro del plazo, recuperan el cierre que tenían: ninguna
// fecha se mueve. Además, cada responsable pone una vez la fecha de sus tareas
// sin fecha y el más plazo se pide antes de vencer.
const PLAZO_FECHA_RESPONSABLE = 60;

/** Avisos de la persona para la franja del módulo y de Inicio. */
function avisosDe_(d, email) {
  const e = norm_(email);
  if (!e) return { sin_fecha: 0, falta_prueba: 0, falta_prueba_hasta: '' };
  let sinFecha = 0, falta = 0, hasta = '';
  const hoy = hoy_();
  d.filas.forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    if (!c || c.responsables_principales.indexOf(e) === -1 || f.anulado_en) return;
    if (!c.fecha_limite && !fecha_(f.fecha_cierre_real)) sinFecha++;
    if (enRegularizacion_(f, hoy)) { falta++; if (!hasta || fecha_(f.regularizar_hasta) < hasta) hasta = fecha_(f.regularizar_hasta); }
  });
  return { sin_fecha: sinFecha, falta_prueba: falta, falta_prueba_hasta: hasta };
}

/**
 * data = { personas: [correo], periodo_id: 'AAAA-MM', hasta: 'AAAA-MM-DD', simular }.
 * Reabre las cumplidas del mes sin prueba de esas personas. Lo hace la gestión,
 * nunca sobre lo propio; el mes no puede estar cerrado.
 */
function reiniciarSinPrueba(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('El reinicio lo hacen el Director o el administrador del módulo.');
  const q = M.periodoPorId(data.periodo_id || M.periodoDe(hoy_()).id);
  if (!q) return errorValidacion('periodo_id', 'Mes inválido (AAAA-MM).');
  if (periodoCerrado_(db, q.id)) return errorValidacion('periodo_id', 'El mes ' + q.id + ' ya está cerrado: no se reabre.');
  const hasta = fecha_(data.hasta);
  if (!hasta) return errorValidacion('hasta', 'Indica hasta cuándo pueden subir la prueba.');
  if (hasta < hoy_()) return errorValidacion('hasta', 'El plazo no puede ser anterior a hoy.');
  if (hasta > q.fin) return errorValidacion('hasta', 'El plazo no puede pasar del ' + q.fin + ': el mes se congela el día 1 y lo que llegue después ya no cambia su %.');
  const d = datos_(db);
  const porId = personasPorId_(d.personas);
  const personas = arreglo_(data.personas).map(norm_).filter(Boolean);
  if (!personas.length) return errorValidacion('personas', 'Elige al menos una persona.');
  const malas = personas.filter((e) => !porId[e] || !porId[e].en_modulo);
  if (malas.length) return errorValidacion('personas', 'No están en el módulo: ' + malas.join(', ') + '.');
  if (personas.some((e) => esMio_(r, e))) return errorForbidden('Tus propias tareas las reinicia otra persona de la gestión.');
  const evidencias = leer_(db, 'CMP_EVIDENCIAS');
  // 2026-12-21: la gestión puede dejar fuera tareas puntuales de la lista (p. ej. una compartida con el Director).
  const excluir = arreglo_(data.excluir).map(String);
  const candidatas = [];
  d.filas.forEach((f) => {
    if (excluir.indexOf(f.compromiso_id) !== -1 || excluir.indexOf(f.codigo) !== -1) return;
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    if (!c || !c.responsables_principales.some((e) => personas.indexOf(e) !== -1)) return;
    if (esResponsable_(r, c)) return;
    const v = vistaCompromiso_(f, c, d);
    if (v.periodo !== q.id || CUMPLIDOS_.indexOf(v.estado) === -1 || !v.sin_prueba) return;
    const ev = evidencias.filter((x) => x.compromiso_id === f.compromiso_id && verdadero_(x.es_cierre) && !x.objetada_en);
    candidatas.push({ f, v, evidencia: ev.map((x) => String(x.contenido || '')).join(' · ').slice(0, 240) });
  });
  const lista = candidatas.map((x) => ({
    compromiso_id: x.f.compromiso_id, codigo: x.f.codigo, texto: x.f.texto, responsables: x.v.responsables.map((y) => y.nombre),
    estado: x.v.estado, fecha_limite: x.v.fecha_limite, cierre: fecha_(x.f.fecha_cierre_real), evidencia: x.evidencia
  }));
  const porPersona = {};
  personas.forEach((e) => { porPersona[e] = { nombre: porId[e].nombre, tareas: 0 }; });
  candidatas.forEach((x) => x.v.responsables.forEach((y) => { if (porPersona[y.email]) porPersona[y.email].tareas++; }));
  const resumen = { periodo_id: q.id, hasta, total: lista.length, personas: Object.keys(porPersona).map((e) => Object.assign({ email: e }, porPersona[e])), tareas: lista };
  if (verdadero_(data.simular)) return Object.assign({ simulado: true }, resumen);
  const motivo = 'Reinicio del ' + hoy_() + ': falta la prueba. Si se sube hasta el ' + hasta + ', recupera su resultado.';
  const ahora = ahora_();
  candidatas.forEach((x) => {
    const id = x.f.compromiso_id;
    evidencias.filter((e) => e.compromiso_id === id && verdadero_(e.es_cierre) && !e.objetada_en)
      .forEach((e) => actualizarFilaPorId_(db, 'CMP_EVIDENCIAS', 'evidencia_id', e.evidencia_id, { objetada_por: r.email, objetada_en: ahora, objecion_motivo: motivo }));
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, {
      cierre_previo: x.f.fecha_cierre_real, regularizar_hasta: hasta, fecha_cierre_real: '', cerrado_por: '', actualizado_por: r.email, actualizado_en: ahora
    });
    bitacora_(db, 'compromiso', id, 'reinicio_sin_prueba', x.f.fecha_cierre_real, motivo, r.email);
    recalcularEstado_(db, id, r.email);
    const d2 = datos_(db); const b2 = buscar_(d2, id);
    seguirEnMinuta_(db, b2.fila, false, r.email);
  });
  // Un correo a cada persona con lo que le quedó por regularizar.
  const porCorreo = {};
  candidatas.forEach((x) => x.v.responsables.forEach((y) => { if (porPersona[y.email] && d.cuentas[y.email]) (porCorreo[y.email] = porCorreo[y.email] || []).push(x.f); }));
  Object.keys(porCorreo).forEach((e) => {
    const l = porCorreo[e];
    const nombre = String(d.nombres[e] || '').split(' ')[0];
    enviarAJefatura_(db, d, e, {
      solicitudId: 'CMP_REINICIO:' + e + ':' + q.id, evento: 'CMP_REINICIO',
      asunto: 'SIGSO — ' + (l.length === 1 ? 'Una tarea cumplida necesita su prueba' : l.length + ' tareas cumplidas necesitan su prueba'),
      cuerpo: (nombre ? 'Hola ' + nombre + ',\n\n' : '') + 'Estas tareas se marcaron cumplidas sin prueba y quedaron en «Falta la prueba» (valen 0 en tu % de ' + nombreMes_(q.id) + '):\n\n' +
        l.map((f) => '- ' + f.codigo + ' — ' + f.texto).join('\n') +
        '\n\nSi subes la prueba (un enlace, una foto o un archivo) hasta el ' + hasta + ', cada una recupera el resultado que tenía (a tiempo o con atraso) y no cambia ninguna fecha. Después de esa fecha quedan en 0.' +
        '\n\nEntra a SIGSO > Cumplimiento de jefaturas > Mis tareas.',
      ventanaMinutos: 24 * 60
    });
  });
  return Object.assign({ simulado: false }, resumen);
}
function nombreMes_(periodoId) { const p = String(periodoId || '').split('-'); return (MESES_[Number(p[1]) - 1] || '') + ' ' + (p[0] || ''); }

/**
 * El responsable pone la fecha de sus tareas sin fecha (una vez: después solo
 * cambia con más plazo aprobado). data.fechas = [{ compromiso_id, fecha_limite }].
 * Hasta ${PLAZO_FECHA_RESPONSABLE} días adelante; la gestión, sin ese tope.
 */
function ponerFechas(db, data, ctx) {
  const r = roles_(db, ctx);
  const lista = arreglo_(data.fechas).filter((x) => x && x.compromiso_id);
  if (!lista.length) return errorValidacion('fechas', 'Elige al menos una tarea con su fecha.');
  if (lista.length > 60) return errorValidacion('fechas', 'Máximo 60 por vez.');
  const d = datos_(db);
  const hoy = hoy_();
  const tope = M.sumarDias(hoy, PLAZO_FECHA_RESPONSABLE);
  const errores = [];
  const ok = [];
  lista.forEach((x) => {
    const b = buscar_(d, x.compromiso_id);
    const nom = b ? b.fila.codigo : String(x.compromiso_id);
    if (!b) { errores.push(nom + ': no existe.'); return; }
    const propio = esResponsable_(r, b.c);
    if (!propio && !r.gestiona) { errores.push(nom + ': no es tuya.'); return; }
    if (b.c.fecha_limite) { errores.push(nom + ': ya tiene fecha (se cambia pidiendo más plazo).'); return; }
    if (b.fila.anulado_en || fecha_(b.fila.fecha_cierre_real)) { errores.push(nom + ': está cerrada o anulada.'); return; }
    const f = fecha_(x.fecha_limite);
    if (!f) { errores.push(nom + ': elige la fecha.'); return; }
    if (f < hoy) { errores.push(nom + ': la fecha no puede ser anterior a hoy.'); return; }
    if (propio && !r.gestiona && f > tope) { errores.push(nom + ': hasta ' + PLAZO_FECHA_RESPONSABLE + ' días adelante (' + tope + '); si necesita más, conversa con la gestión.'); return; }
    if (periodoCerrado_(db, M.periodoDe(f).id)) { errores.push(nom + ': la fecha cae en un mes cerrado.'); return; }
    ok.push({ b, f, propio });
  });
  if (errores.length) return Object.assign(errorValidacion('fechas', errores.join(' ')), { codigo: 'LINEAS_CON_ERROR', errores });
  const ahora = ahora_();
  ok.forEach((x) => {
    const id = x.b.fila.compromiso_id;
    actualizarFilaPorId_(db, 'CMP_COMPROMISOS', 'compromiso_id', id, { fecha_limite: x.f, actualizado_por: r.email, actualizado_en: ahora });
    bitacora_(db, 'compromiso', id, x.propio ? 'fijar_fecha_responsable' : 'fijar_fecha', '', x.f, r.email);
    recalcularEstado_(db, id, r.email);
  });
  const d2 = datos_(db);
  return { puestas: ok.map((x) => { const b2 = buscar_(d2, x.b.fila.compromiso_id); return { codigo: b2.fila.codigo, fecha_limite: x.f, estado: estadoHoy_(b2.c, d2).estado }; }) };
}

/** Correo (uno al mes por persona) con sus tareas sin fecha. */
function avisarSinFecha_(db, d, hoy) {
  const porPersona = {};
  d.filas.forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    if (!c || c.fecha_limite || f.anulado_en || fecha_(f.fecha_cierre_real)) return;
    c.responsables_principales.forEach((e) => { if (d.cuentas[e]) (porPersona[e] = porPersona[e] || []).push(f); });
  });
  const hasta = fecha_(ajuste_(db, 'aviso_fechas_hasta'));
  let n = 0;
  Object.keys(porPersona).forEach((e) => {
    const l = porPersona[e];
    const nombre = String(d.nombres[e] || '').split(' ')[0];
    enviarAJefatura_(db, d, e, {
      solicitudId: 'CMP_SIN_FECHA:' + e + ':' + hoy.slice(0, 7), evento: 'CMP_SIN_FECHA',
      asunto: 'SIGSO — ' + (l.length === 1 ? 'Una tarea tuya no tiene fecha' : l.length + ' tareas tuyas no tienen fecha'),
      cuerpo: (nombre ? 'Hola ' + nombre + ',\n\n' : '') + 'Estas tareas no tienen fecha y por eso no cuentan en tu %' + (hasta ? '. Ponles fecha antes del ' + hasta : '') + ':\n\n' +
        l.map((f) => '- ' + f.codigo + ' — ' + f.texto).join('\n') +
        '\n\nLa fecha la pones tú una vez (hasta ' + PLAZO_FECHA_RESPONSABLE + ' días adelante); después solo cambia pidiendo más plazo antes de que venza.' +
        '\n\nEntra a SIGSO > Cumplimiento de jefaturas > Mis tareas > «Ponerles fecha».',
      ventanaMinutos: 31 * 24 * 60
    });
    n++;
  });
  return n;
}

/** Viernes: al Director y a los administradores, lo que se cerró en la semana y con qué prueba. */
function resumenSemanalPruebas_(db, d, hoy) {
  const desde = M.sumarDias(hoy, -6);
  const evs = leer_(db, 'CMP_EVIDENCIAS').filter((e) => verdadero_(e.es_cierre) && !e.objetada_en);
  const filas = d.filas.filter((f) => { const c = fecha_(f.fecha_cierre_real); return c && c >= desde && c <= hoy && !f.anulado_en; });
  const destinatarios = [norm_(ajuste_(db, 'director_email'))].concat(arreglo_(ajuste_(db, 'administradores')).map(norm_)).filter((e, i, a) => e && a.indexOf(e) === i);
  if (!filas.length || !destinatarios.length) return 0;
  const porPersona = {};
  filas.forEach((f) => {
    const c = d.motor.find((x) => x.id === f.compromiso_id);
    const ev = evs.filter((e) => e.compromiso_id === f.compromiso_id);
    const prueba = ev.some((e) => e.tipo === 'archivo') ? 'archivo' : ev.some((e) => e.tipo === 'enlace') ? 'enlace' : tienePrueba_(ev) ? 'enlace en el comentario' : 'SIN PRUEBA';
    const que = (ev.find((e) => e.tipo === 'comentario') || {}).contenido || '';
    (c ? c.responsables_principales : []).forEach((e) => {
      (porPersona[e] = porPersona[e] || []).push('- ' + f.codigo + ' — ' + f.texto + ' [' + prueba + ']' + (que ? '\n    «' + String(que).slice(0, 160) + '»' : ''));
    });
  });
  const cuerpo = 'Lo que se marcó cumplido entre el ' + desde + ' y el ' + hoy + ', con su prueba. Si una no sirve, ábrela en SIGSO y usa «Objetar» o «Cambiar estado».\n\n' +
    Object.keys(porPersona).sort((a, b) => ((d.nombres[a] || a) < (d.nombres[b] || b) ? -1 : 1)).map((e) => (d.nombres[e] || e) + ' (' + porPersona[e].length + ')\n' + porPersona[e].join('\n')).join('\n\n');
  destinatarios.forEach((e) => enviar_(db, {
    solicitudId: 'CMP_SEMANAL:' + e + ':' + hoy, destinatario: e, evento: 'CMP_SEMANAL',
    asunto: 'SIGSO — Cumplimiento: ' + filas.length + ' tareas cerradas esta semana', cuerpo, ventanaMinutos: 24 * 60
  }));
  return destinatarios.length;
}

function promedioTrimestral(db, data, ctx) {
  const r = roles_(db, ctx);
  const persona = norm_(data.persona_email || r.email);
  if (!r.gestiona && !esMio_(r, persona)) return errorForbidden('El promedio trimestral lo ven la persona, el administrador y el Director.');
  const trimestre = data.trimestre || M.trimestreDe(M.periodoDe(hoy_()));
  const resultados = leer_(db, 'CMP_RESULTADOS').filter((x) => norm_(x.persona_email) === persona && /^\d{4}-\d{2}$/.test(String(x.periodo_id)))
    .map((x) => ({ periodo_id: x.periodo_id, pct_total: x.pct_total === '' ? null : x.pct_total, n: objeto_(x.n) }));
  const ultima = M.periodosDelTrimestre(trimestre).slice(-1)[0];
  const cfg = ultima ? configPara_(db, ultima.id).valores : {};
  // Historial: los últimos meses congelados de la persona (la más reciente primero; las quincenas viejas no se mezclan).
  const historial = leer_(db, 'CMP_RESULTADOS').filter((x) => norm_(x.persona_email) === persona && /^\d{4}-\d{2}$/.test(String(x.periodo_id)))
    .map((x) => ({ periodo_id: x.periodo_id, pct_total: x.pct_total === '' ? null : x.pct_total, pct_total_mostrado: x.pct_total_mostrado === '' ? null : x.pct_total_mostrado, semaforo: x.semaforo, sin_medicion: verdadero_(x.sin_medicion) }))
    .sort((a, b) => (a.periodo_id < b.periodo_id ? 1 : -1)).slice(0, 6);
  return Object.assign({ persona_email: persona, trimestre, historial }, M.promedioTrimestral(resultados, trimestre, cfg));
}

function bitacora(db, data, ctx) {
  const r = roles_(db, ctx);
  if (!r.gestiona) return errorForbidden('La bitácora la ven el administrador y el Director.');
  let filas = leer_(db, 'CMP_BITACORA');
  if (data.entidad_id) filas = filas.filter((x) => x.entidad_id === data.entidad_id);
  if (data.entidad) filas = filas.filter((x) => x.entidad === data.entidad);
  return { filas: filas.slice(-500).reverse() };
}

module.exports = {
  inicio, guardarAjustes, guardarPersona, getConfig, guardarConfig, aprobarConfig,
  crearCompromiso, actualizarCompromiso, registrarAvance, cerrarCompromiso, objetarCierre,
  solicitarReprogramacion, resolverReprogramacion, marcarBloqueado, resolverBloqueo, anularCompromiso,
  listarCompromisos, getCompromiso, misCompromisos, proximosVencimientos,
  tablero, detalleJefatura, importarCompromisos, derivarCompromiso, reuniones, crearVarios, traerMinuta, medirCompromisoMinuta, medicionDeMinuta_, cerrarPeriodo, procesoDiario, recordatoriosDiarios, felicitacionesSemana, promedioTrimestral, bitacora,
  plantillasFijas, guardarPlantillaFija, resolverPlantillaFija, bajaPlantillaFija, generarFijas_,
  descriptores, crearDesdeDescriptor, cerrarVarios, reglaSugerida_, marcarFuncion, origenActividad, claveFuncion_,
  subirEvidencia, cambiarFecha, cambiarEstado, vincularFicha, reiniciarSinPrueba, ponerFechas, avisosDe_, enRegularizacion_,
  accesoMenu_, roles_, _fijarReloj, seguirEnMinuta_, CARPETA_EVIDENCIA
};
