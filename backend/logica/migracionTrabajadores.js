'use strict';

/**
 * migracionTrabajadores.js — Dotación GDE, antes «Control de trabajadores» (21-12-2026).
 *
 * Reemplaza la planilla con que RR.HH. compara a cada trabajador con su ficha de GDE. SIGSO no se
 * conecta con GDE: la persona gestiona allá y anota aquí. Por empresa: la planilla (se pega una vez),
 * los 8 datos comparados por trabajador, las consultas a la empresa, quienes están en GDE y no en la
 * planilla, y el cierre, que solo da la supervisión.
 *
 * Cruce (24-12-2026, cruceGde.js): el listado que se baja de GDE se compara solo con la planilla. Lo que coincide queda
 * listo; lo demás se revisa de a una persona, con una acción sugerida. Un segundo cruce comprueba lo que se hizo.
 *
 * Checklist (25-12-2026): cada fila lleva sus etapas (comparado, duda, hecho en GDE, comprobado) y un solo color, que calcula
 * el sistema (etapas_). Una fila con una pregunta sin responder nunca figura como lista.
 *
 * Entrada ordenada (25-12-2026): cada correo de Administración es un lote (MT_LOTES) con sus empresas. SIGSO valida los Excel,
 * la supervisión asigna por cantidad de filas y envía un solo correo con las preguntas de todas las empresas: es el único
 * canal con Administración. Del Excel se guardan las filas, no el archivo.
 *
 * PRIVACIDAD. Hay RUT, sueldos y causales de término:
 *   - Entra solo quien está en MT_ACCESO. El revisor ve únicamente las empresas que tiene asignadas.
 *   - El resto del departamento y Dirección ven el avance por empresa, sin personas (resumenPublico_).
 *   - Las tablas MT_* NO están en COLUMNAS (schema.js) a propósito: así no las lista el Panel de datos
 *     de Administración ni nada que recorra ese esquema. Este módulo crea las suyas.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_, asegurarTabla_, asegurarColumnas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const cruce_ = require('./cruceGde');

const TABLAS = {
  MT_LOTES: ['lote_id', 'numero', 'recibido', 'remitente', 'remitente_email', 'asunto', 'nota', 'empresas', 'pedido_en', 'pedido_por', 'activo', 'creado_en', 'creado_por', 'actualizado_en'],
  MT_ACCESO: ['acceso_id', 'usuario_email', 'nombre', 'rol', 'activo', 'creado_en', 'creado_por'],
  MT_EMPRESAS: ['empresa_id', 'cliente_id', 'nombre', 'rut', 'responsable_email', 'asignada', 'limite', 'filas_planilla', 'listado', 'decision', 'decision_obs',
    'cerrada_en', 'cerrada_por', 'nota', 'activo', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'contacto_nombre', 'contacto_email',
    'cruce_en', 'cruce_por', 'cruce', 'obras', 'lote_id', 'archivo', 'avisos'],
  MT_FILAS: ['fila_id', 'empresa_id', 'orden', 'planilla', 'est_gde', 'chk', 'hallazgo', 'hacer', 'quien', 'prioridad', 'gestiones', 'aut', 'aut_por', 'aut_en',
    'estado', 'hecho', 'gestion_en', 'revisado_por', 'revisado_en', 'decision', 'decision_obs', 'decision_por', 'decision_en', 'version', 'activo', 'creado_en', 'actualizado_en', 'gde', 'prov'],
  MT_CONSULTAS: ['consulta_id', 'numero', 'empresa_id', 'prioridad', 'asunto', 'texto', 'filas', 'personas', 'interna', 'estado', 'enviada_por', 'enviada_en', 'insistida_en',
    'respuesta', 'respondida_en', 'cerrada_en', 'activo', 'creado_en', 'creado_por', 'motivo', 'regla'],
  MT_FUERA: ['fuera_id', 'empresa_id', 'rut', 'nombre', 'centro', 'est_gde', 'observacion', 'estado', 'resultado', 'activo', 'creado_en', 'creado_por', 'gde'],
  MT_DIARIO: ['diario_id', 'usuario_email', 'fecha', 'texto', 'actualizado_en'],
  MT_HIST: ['hist_id', 'fecha', 'usuario_email', 'empresa_id', 'fila_id', 'accion', 'texto']
};

const DATOS = [['nombre', 'Nombre, RUT y nacimiento'], ['centro', 'Centro de costo'], ['tipo', 'Tipo y término'], ['fecha', 'Fecha de contrato'],
  ['sueldo', 'Sueldo base'], ['cargo', 'Cargo'], ['afp', 'AFP y salud'], ['cuenta', 'Cuenta bancaria']];
const CHK = [['OK', 'Coincide'], ['DIFIERE', 'Difiere'], ['FALTA', 'Falta'], ['NA', 'No aplica'], ['SIN_VER', 'No viene en el listado']];
const EST_GDE = [['ACTIVO', 'Activo'], ['FINIQUITADO', 'Finiquitado'], ['NO_ESTA', 'No está'], ['OTRO_CONTRATO', 'Otro contrato'], ['FALTA_CONTRATO', 'Falta este contrato'], ['SIN_INGRESO', 'Sin ingreso'],
  ['POSTERGADO', 'Postergado'], ['TRASLADO_PENDIENTE', 'Traslado pendiente de firma']];
const ESTADOS = [['SIN_REVISAR', 'Sin revisar'], ['POR_HACER', 'Por hacer'], ['POR_CONSULTAR', 'Por consultar'], ['ESPERANDO', 'Esperando respuesta'], ['HECHO', 'Hecho'], ['CORRECTO', 'Correcto']];
// El tercer dato dice si exige autorización previa de la supervisión.
const GESTIONES = [['INGRESAR', 'Ingresar personal', false], ['CORREGIR', 'Corregir datos', false], ['FINIQUITAR', 'Finiquitar', true], ['SIN_INGRESO', 'Marcar «Sin ingreso»', true],
  ['TRASLADAR', 'Trasladar de centro', true], ['ACTIVAR', 'Activar personal', true], ['CAMBIAR_RUT', 'Cambiar RUT', true], ['FIRMA_INGRESO', 'Firma ingreso', false]];
const PRIORIDADES = [['URGENTE', 'Urgente'], ['ALTA', 'Alta'], ['MEDIA', 'Media'], ['BAJA', 'Baja']];
const CONSULTA = [['POR_ENVIAR', 'Por enviar'], ['ENVIADA', 'Enviada'], ['RESPONDIDA', 'Respondida'], ['APLICADA', 'Aplicada en GDE'], ['ANULADA', 'Anulada']];
// Motivos de duda. El tercer dato dice si la resuelve la supervisión (true) o la empresa.
const DUDAS = [['CENTRO', 'Centro de costo', false], ['CARGO', 'Cargo', false], ['CONTRATO', 'Contrato anterior sin finiquitar', false], ['DOBLE', 'RUT o ficha repetida', true], ['FECHA', 'Fecha o causal de término', false],
  ['SIN_INGRESO', '«Sin ingreso» y activa en GDE', false], ['FIRMA', 'Postergada o firma pendiente', true], ['DATOS', 'Faltan AFP, salud u otros datos', false], ['OTRO', 'Otra duda', true]];
// Lo que se puede ingresar provisorio mientras la empresa manda el dato real, con el valor que se usa.
const PROV = [['afp', 'AFP', 'AFP Uno'], ['salud', 'Salud', 'Fonasa'], ['cargo', 'Cargo', '']];
const SEMAFORO = [['DEVUELTO', 'Devuelto'], ['DUDA', 'Con duda'], ['ESPERANDO', 'Esperando respuesta'], ['POR_HACER', 'Por hacer'], ['SIN_COMPARAR', 'Por comparar'], ['POR_COMPROBAR', 'Por comprobar'], ['LISTO', 'Listo']];
const LISTADO = [['', 'Falta'], ['ENTREGADO', 'Entregado'], ['NO_HAY', 'No hay']];
const FUERA = [['POR_INFORMAR', 'Por informar'], ['INFORMADA', 'Informada'], ['RESUELTA', 'Resuelta']];
const CAMPOS = [['rut', 'RUT'], ['dv', 'DV'], ['a1', 'Primer apellido'], ['a2', 'Segundo apellido'], ['n', 'Nombres'], ['con', 'Fecha de contrato'], ['su', 'Sueldo base'],
  ['cc', 'Centro de costo'], ['car', 'Cargo'], ['fin', 'Fin de plazo'], ['fq', 'Finiquito'], ['cau', 'Causal'], ['nac', 'Nacimiento'], ['afp', 'AFP'], ['sal', 'Salud']];
const OPCIONALES = ['nac', 'afp', 'sal']; // que no vengan no es un problema de la planilla

const DIAS_AVISO = 10;       // un contrato por vencer se avisa con esta anticipación
const DIAS_INSISTIR = 2;     // días hábiles sin respuesta antes de insistir
const DIAS_LIMITE = 3;       // días hábiles para dejar una empresa lista
const MUESTRA_PCT = 0.2;     // filas que la supervisión revisa antes de cerrar
const MUESTRA_MIN = 3;
const SUELDO_MINIMO = 553553; // Ley 21.830, desde el 01-05-2026 (jornada completa)
const MAX_FILAS = 1500;

// --- Utilidades ---------------------------------------------------------------------------------
let reloj_ = () => Date.now();
function ahora_() { return new Date(reloj_()).toISOString(); }
function hoy_() { return new Date(reloj_() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
function dia_(iso) { return iso ? (String(iso).length > 10 ? new Date(Date.parse(iso) - 3 * 3600 * 1000).toISOString().slice(0, 10) : String(iso)) : ''; }
function v_(x) { return x === true || x === 'TRUE' || x === 1 || x === '1' || x === 'true'; }
function correo_(x) { return String(x || '').trim().toLowerCase(); }
function texto_(x, max) { return String(x === null || x === undefined ? '' : x).trim().slice(0, max || 300); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function json_(x, def) { if (x && typeof x === 'object') return x; try { const r = JSON.parse(x || ''); return r === null || r === undefined ? def : r; } catch (e) { return def; } }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'No tienes acceso a Dotación GDE.' }; }
function nombreDe_(lista, k) { const x = lista.find((y) => y[0] === k); return x ? x[1] : ''; }
function vale_(lista, k) { return lista.some((x) => x[0] === k); }
function norm_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function esFecha_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const d = new Date(s + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
function sumar_(f, n) { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dias_(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }
function feriados_(db) { try { return new Set(leerFilas_(db, 'CONFIG_FERIADOS', COLUMNAS.CONFIG_FERIADOS).map((f) => String(f.fecha).slice(0, 10))); } catch (e) { return new Set(); } }
function habil_(f, fer) { return ![0, 6].includes(new Date(f + 'T12:00:00Z').getUTCDay()) && !fer.has(f); }
function enHabil_(f, fer) { while (!habil_(f, fer)) f = sumar_(f, 1); return f; }
function sumarHabiles_(f, n, fer) { while (n > 0) { f = sumar_(f, 1); if (habil_(f, fer)) n -= 1; } return f; }
function habilesEntre_(a, b, fer) { let n = 0; while (a < b) { a = sumar_(a, 1); if (habil_(a, fer)) n += 1; } return n; }

const listas_ = new WeakSet();
function tablas_(db) {
  if (listas_.has(db)) return;
  Object.keys(TABLAS).forEach((t) => { asegurarTabla_(db, t, TABLAS[t]); asegurarColumnas_(db, t, TABLAS[t]); });
  listas_.add(db);
}
function leer_(db, t) { tablas_(db); return leerFilas_(db, t, TABLAS[t]); }
function vivas_(db, t) { return leer_(db, t).filter((x) => v_(x.activo)); }
function hist_(db, a, empresa, fila, accion, txt) {
  agregarFila_(db, 'MT_HIST', { hist_id: id_('mh'), fecha: ahora_(), usuario_email: a.email, empresa_id: empresa || '', fila_id: fila || '', accion, texto: texto_(txt, 1000) });
}
/** Todo o nada: si algo falla a mitad de camino, no queda una empresa cargada por partes. */
function junto_(db, fn) {
  db.exec('SAVEPOINT mt');
  try { const r = fn(); db.exec('RELEASE mt'); return r; } catch (err) { db.exec('ROLLBACK TO mt'); db.exec('RELEASE mt'); throw err; }
}

function dvDe_(num) {
  let s = 0, m = 2;
  String(num).split('').reverse().forEach((c) => { s += Number(c) * m; m = m === 7 ? 2 : m + 1; });
  const r = 11 - (s % 11);
  return r === 11 ? '0' : r === 10 ? 'K' : String(r);
}
function rutOk_(rut, dv) { return /^\d{6,9}$/.test(String(rut || '')) && dvDe_(rut) === String(dv || '').toUpperCase(); }
function partirRut_(x) { const s = String(x || '').replace(/[^0-9kK]/g, '').toUpperCase(); return { rut: s.slice(0, -1), dv: s.slice(-1) }; }

// --- Quién es -------------------------------------------------------------------------------------
function acceso_(db, contexto) {
  if (!contexto || !contexto.email) return { ve: false, rol: '' };
  const mios = new Set([].concat(contexto.emails || [], contexto.email).map(correo_).filter(Boolean));
  const yo = vivas_(db, 'MT_ACCESO').find((x) => mios.has(correo_(x.usuario_email)));
  const rol = yo ? yo.rol : '';
  return { ve: !!rol, rol, sup: rol === 'SUPERVISOR', email: yo ? correo_(yo.usuario_email) : correo_(contexto.email), nombre: (yo && yo.nombre) || contexto.nombre || contexto.email,
    mios, da_acceso: rol === 'SUPERVISOR' || contexto.super_admin === true };
}
function esSuya_(a, e) { return a.sup || a.mios.has(correo_(e.responsable_email)); }
function empresaDe_(db, a, id) { const e = vivas_(db, 'MT_EMPRESAS').find((x) => x.empresa_id === id); return e && esSuya_(a, e) ? e : null; }
const NO_ES = 'Esa empresa no está entre las tuyas.';
const CERRADA = 'La empresa está cerrada. La supervisión tiene que reabrirla.';

// --- Reglas de una fila ---------------------------------------------------------------------------
function plazo_(p, est, hoy) {
  if (!esFecha_(p.fin) || esFecha_(p.fq) || /sin ingreso/i.test(p.fq || '') || est === 'FINIQUITADO' || est === 'SIN_INGRESO') return null;
  const faltan = dias_(hoy, p.fin);
  return faltan < 0 ? { tipo: 'VENCIDO', faltan } : faltan <= DIAS_AVISO ? { tipo: 'VENCE', faltan } : { tipo: '', faltan };
}
function delicadas_(gestiones) { return GESTIONES.filter((g) => g[2] && gestiones.indexOf(g[0]) !== -1); }
/** Lo que le falta al registro para darlo por bueno. Vacío = completo. */
function falta_(f, consultas) {
  if (f.estado === 'SIN_REVISAR') return ['revisar'];
  const r = [];
  if (!f.est_gde) r.push('estado en GDE');
  const sinVer = DATOS.filter(([k]) => !f.chk[k]).length;
  if (sinVer) r.push('comparar ' + sinVer + (sinVer === 1 ? ' dato' : ' datos'));
  const malos = DATOS.some(([k]) => f.chk[k] === 'DIFIERE' || f.chk[k] === 'FALTA');
  if (f.estado !== 'CORRECTO' && !f.hallazgo) r.push('qué se encontró');
  if (f.estado === 'CORRECTO' && malos) r.push('resolver las diferencias');
  if (f.estado === 'POR_HACER' && !f.hacer) r.push('qué hacer');
  if ((f.estado === 'POR_HACER' || f.estado === 'HECHO') && !f.gestiones.length) r.push('elegir la gestión');
  // La planilla dice que terminó y en GDE sigue activo: no se cierra como una simple corrección.
  else if (f.estado === 'HECHO' && f.est_gde === 'ACTIVO' && esFecha_((f.planilla || {}).fq) && f.gestiones.indexOf('FINIQUITAR') === -1) r.push('marcar «Finiquitar» como gestión');
  if (f.estado === 'POR_CONSULTAR' && !consultas.some((c) => c.estado !== 'ANULADA')) r.push('la consulta');
  if (lista_(f) && (f.prov || []).length) r.push('cambiar el dato provisorio (' + f.prov.map((x) => nombreDe_(PROV, x.k)).join(', ') + ')');
  if (f.estado === 'HECHO') {
    if (!f.hecho) r.push('qué se hizo');
    if (!f.gestion_en) r.push('fecha de la gestión');
    if (delicadas_(f.gestiones).length && f.aut !== 'AUTORIZADA') r.push('la autorización');
  }
  return r;
}
/** Preguntas de una fila que siguen sin respuesta. */
function sinResponder_(cs) { return cs.filter((c) => c.estado === 'POR_ENVIAR' || c.estado === 'ENVIADA'); }
/** El checklist de una fila: sale de lo registrado, nadie lo pinta a mano. */
function etapas_(f, cs) {
  const pend = sinResponder_(cs), espera = pend.length > 0 && pend.every((c) => c.estado === 'ENVIADA' && !c.interna), dev = f.decision === 'DEVUELTA', lista = lista_(f), ok = lista && !f.falta.length;
  const comparado = f.estado === 'SIN_REVISAR' ? (f.gde ? 'REVISAR' : 'PEND') : !f.est_gde || DATOS.some(([k]) => !f.chk[k]) ? 'PEND' : f.gde ? 'CRUCE' : 'MANO';
  const duda = pend.length ? (espera ? 'ESPERA' : 'ABIERTA') : f.estado === 'POR_CONSULTAR' ? 'ABIERTA' : cs.some((c) => c.estado === 'RESPONDIDA') && !lista ? 'RESPONDIDA' : cs.some((c) => c.respuesta) ? 'RESUELTA' : 'NO';
  const gde = lista ? (f.hecho ? 'OK' : 'NA') : f.estado === 'POR_HACER' && f.gestiones.length ? (f.aut === 'PEDIDA' ? 'PERMISO' : 'HACER') : f.hecho ? 'PARTE' : '';
  const comprobado = dev ? 'DEVUELTA' : !ok || pend.length ? '' : f.gde && f.gde.por_comprobar ? 'PEND' : f.gde && f.gde.r === 'COINCIDE' ? 'CRUCE' : 'MANO';
  const color = dev ? 'DEVUELTO' : duda === 'ABIERTA' ? 'DUDA' : duda === 'ESPERA' || gde === 'PERMISO' ? 'ESPERANDO' : f.estado === 'SIN_REVISAR' ? 'SIN_COMPARAR' : !ok ? 'POR_HACER' : comprobado === 'PEND' ? 'POR_COMPROBAR' : 'LISTO';
  return { color, comparado, duda, gde, comprobado };
}
function filaDe_(x, consultas, repetidos, hoy) {
  const p = json_(x.planilla, {});
  const f = { fila_id: x.fila_id, empresa_id: x.empresa_id, orden: Number(x.orden) || 0, planilla: p, est_gde: x.est_gde || '', chk: json_(x.chk, {}), hallazgo: x.hallazgo || '', hacer: x.hacer || '',
    quien: x.quien || '', prioridad: x.prioridad || '', gestiones: json_(x.gestiones, []), aut: x.aut || '', aut_por: x.aut_por || '', estado: x.estado || 'SIN_REVISAR', hecho: x.hecho || '', gestion_en: x.gestion_en || '',
    revisado_por: x.revisado_por || '', revisado_en: x.revisado_en || '', decision: x.decision || '', decision_obs: x.decision_obs || '', version: Number(x.version) || 1, gde: json_(x.gde, null), prov: json_(x.prov, []) };
  const cs = consultas.filter((c) => c.filas.indexOf(x.fila_id) !== -1);
  f.nombre = [p.n, p.a1, p.a2].filter(Boolean).join(' ');
  f.consultas = cs.map((c) => ({ consulta_id: c.consulta_id, numero: c.numero, estado: c.estado }));
  f.falta = falta_(f, cs);
  f.etapas = etapas_(f, cs);
  f.plazo = plazo_(p, f.est_gde, hoy);
  f.avisos = [];
  if (!rutOk_(p.rut, p.dv)) f.avisos.push('RUT no válido');
  if ((repetidos[p.rut] || 0) > 1) f.avisos.push('RUT repetido');
  if (Number(p.su) > 0 && Number(p.su) < SUELDO_MINIMO && !esFecha_(p.fq) && !/sin ingreso/i.test(p.fq || '')) f.avisos.push('Sueldo bajo el mínimo');
  return f;
}
function consultaDe_(x, hoy, fer) {
  const c = { consulta_id: x.consulta_id, numero: x.numero, empresa_id: x.empresa_id, prioridad: x.prioridad || 'MEDIA', asunto: x.asunto || '', texto: x.texto || '', filas: json_(x.filas, []), personas: x.personas || '',
    interna: v_(x.interna), estado: x.estado || 'POR_ENVIAR', enviada_por: x.enviada_por || '', enviada_en: x.enviada_en || '', insistida_en: x.insistida_en || '', respuesta: x.respuesta || '', respondida_en: x.respondida_en || '', motivo: x.motivo || '', regla: v_(x.regla), creado_por: x.creado_por || '', creado_en: x.creado_en || '' };
  const desde = dia_(c.insistida_en || c.enviada_en);
  c.esperando = c.estado === 'ENVIADA' && desde ? habilesEntre_(desde, hoy, fer) : 0;
  c.insistir = c.estado === 'ENVIADA' && c.esperando >= DIAS_INSISTIR;
  c.abierta = c.estado !== 'APLICADA' && c.estado !== 'ANULADA';
  return c;
}
function muestra_(n) { return Math.min(n, Math.max(MUESTRA_MIN, Math.ceil(n * MUESTRA_PCT))); }

/** Lee todo una vez y arma cada empresa con sus filas, consultas, fuera de planilla y lo que impide cerrarla. */
function armar_(db, filtro) {
  const hoy = hoy_(), fer = feriados_(db);
  const por = (lista) => lista.reduce((m, x) => { (m[x.empresa_id] = m[x.empresa_id] || []).push(x); return m; }, {});
  const F = por(vivas_(db, 'MT_FILAS')), C = por(vivas_(db, 'MT_CONSULTAS')), U = por(vivas_(db, 'MT_FUERA'));
  return vivas_(db, 'MT_EMPRESAS').filter(filtro || (() => true)).map((e) => {
    const consultas = (C[e.empresa_id] || []).map((x) => consultaDe_(x, hoy, fer)).sort((x, y) => x.numero - y.numero);
    const rep = {};
    (F[e.empresa_id] || []).forEach((x) => { const r = json_(x.planilla, {}).rut; rep[r] = (rep[r] || 0) + 1; });
    const filas = (F[e.empresa_id] || []).map((x) => filaDe_(x, consultas, rep, hoy)).sort((x, y) => x.orden - y.orden);
    const fuera = (U[e.empresa_id] || []).map((x) => ({ fuera_id: x.fuera_id, rut: x.rut || '', nombre: x.nombre || '', centro: x.centro || '', est_gde: x.est_gde || '', observacion: x.observacion || '', estado: x.estado || 'POR_INFORMAR', resultado: x.resultado || '', gde: json_(x.gde, null) }));
    const n = {}; ESTADOS.forEach(([k]) => { n[k] = filas.filter((f) => f.estado === k).length; });
    const total = filas.length, planilla = Number(e.filas_planilla) || 0, listas = filas.filter(terminada_).length;
    const incompletas = filas.filter((f) => f.estado !== 'SIN_REVISAR' && f.falta.length).length;
    const aprobadas = filas.filter((f) => f.decision === 'APROBADA').length, devueltas = filas.filter((f) => f.decision === 'DEVUELTA').length;
    // Lo que tiene que resolver quien revisa; la muestra es de la supervisión.
    const falta = [];
    if (!total) falta.push('Cargar la planilla');
    if (total && planilla !== total) falta.push('Hay ' + total + ' filas y la planilla trae ' + planilla);
    if (total - listas) falta.push((total - listas) + (total - listas === 1 ? ' fila por terminar' : ' filas por terminar'));
    const incListas = filas.filter((f) => (f.estado === 'HECHO' || f.estado === 'CORRECTO') && f.falta.length).length;
    if (incListas) falta.push(incListas + ' con el registro incompleto');
    const abiertas = consultas.filter((c) => c.abierta).length;
    if (abiertas) falta.push(abiertas + (abiertas === 1 ? ' consulta abierta' : ' consultas abiertas'));
    const porComprobar = filas.filter((f) => f.gde && f.gde.por_comprobar).length;
    if (porComprobar) falta.push('Comprobar con otro cruce ' + porComprobar + (porComprobar === 1 ? ' cambio' : ' cambios'));
    if (!e.listado) falta.push('Decir si hay personas en GDE fuera de la planilla');
    const porInformar = fuera.filter((f) => f.estado !== 'RESUELTA').length;
    if (porInformar) falta.push(porInformar + ' fuera de planilla sin resolver');
    if (devueltas) falta.push(devueltas + (devueltas === 1 ? ' fila devuelta' : ' filas devueltas'));
    if (e.decision === 'DEVUELTA') falta.push('Corregir lo que devolvió la supervisión');
    const cerrada = !!e.cerrada_en, muestra = muestra_(total), av = json_(e.avisos, {});
    const estado = cerrada ? 'CERRADA' : !total ? 'SIN_PLANILLA' : !falta.length ? (aprobadas >= muestra ? 'POR_CERRAR' : 'EN_REVISION')
      : n.SIN_REVISAR === total ? 'SIN_EMPEZAR' : n.ESPERANDO && !n.SIN_REVISAR && !n.POR_HACER && !n.POR_CONSULTAR ? 'ESPERANDO' : 'EN_CURSO';
    const empresa = { empresa_id: e.empresa_id, cliente_id: e.cliente_id || '', nombre: e.nombre, rut: e.rut || '', responsable_email: correo_(e.responsable_email), asignada: e.asignada || '', limite: e.limite || '',
      filas_planilla: planilla, listado: e.listado || '', decision: e.decision || '', decision_obs: e.decision_obs || '', cerrada_en: e.cerrada_en || '', cerrada_por: e.cerrada_por || '', nota: e.nota || '', contacto_nombre: e.contacto_nombre || '', contacto_email: e.contacto_email || '',
      total, n, listas, pct: total ? Math.floor(listas * 100 / total) : 0, incompletas, aprobadas, devueltas, muestra, falta, estado,
      atrasada: !cerrada && !!e.limite && e.limite < hoy && estado !== 'EN_REVISION' && estado !== 'POR_CERRAR',
      vencidos: filas.filter((f) => f.plazo && f.plazo.tipo === 'VENCIDO').length, por_vencer: filas.filter((f) => f.plazo && f.plazo.tipo === 'VENCE').length, fuera: fuera.length, consultas_abiertas: abiertas,
      cruce_en: e.cruce_en || '', cruce_por: e.cruce_por || '', cruce: json_(e.cruce, null), obras: json_(e.obras, []), por_comprobar: porComprobar,
      lote_id: e.lote_id || '', archivo: e.archivo || '', avisos_ok: !!av.ok, avisos: cerrada || av.ok ? [] : revisar_(filas.filter((f) => !lista_(f)).map((f) => f.planilla), av.sin_rut) };
    return { empresa, filas, consultas, fuera };
  });
}
const ESTADO_EMPRESA = [['SIN_PLANILLA', 'Falta la planilla'], ['SIN_EMPEZAR', 'Sin empezar'], ['EN_CURSO', 'En curso'], ['ESPERANDO', 'Esperando respuesta'], ['EN_REVISION', 'Lista para revisar'], ['POR_CERRAR', 'Lista para cerrar'], ['CERRADA', 'Cerrada']];

/** Para el resto del departamento y Dirección: avance por empresa, sin personas. */
function resumenPublico_(db) {
  const emps = armar_(db).map((x) => x.empresa);
  return { total: emps.length, cerradas: emps.filter((e) => e.estado === 'CERRADA').length,
    empresas: emps.map((e) => ({ cliente_id: e.cliente_id, nombre: e.nombre, estado: e.estado, pct: e.pct, listas: e.listas, total: e.total })) };
}

// --- La cola de trabajo (22-12-2026) ------------------------------------------------------------------
// Preguntar → esperar → decidir → (autorizar) → hacer en GDE → cerrar. De lo guardado sale, para cada empresa,
// qué toca ahora, qué se está esperando y qué le toca a la supervisión. `orden` es el orden en que conviene hacerlo:
// primero lo que venció o devolvieron, y las preguntas antes que GDE, porque una respuesta tarda días.
function delicadaPendiente_(f) { return delicadas_(f.gestiones).length > 0 && f.aut !== 'AUTORIZADA'; }
function terminada_(f) { return lista_(f) && f.etapas.duda !== 'ABIERTA' && f.etapas.duda !== 'ESPERA'; }
function lista_(f) { return f.estado === 'HECHO' || f.estado === 'CORRECTO'; }
function tareas_({ empresa: e, filas, consultas, fuera }) {
  const ahora = [], espera = [], sup = [];
  if (e.estado === 'CERRADA' || !e.responsable_email) return { ahora, espera, sup };
  const base = { empresa_id: e.empresa_id, empresa: e.nombre, responsable_email: e.responsable_email, limite: e.limite };
  const pon = (lista, tipo, fase, orden, d) => lista.push(Object.assign({ id: [tipo, d.fila_id || d.consulta_id || e.empresa_id].join(':'), tipo, fase, orden, n: 1, urgente: false }, base, d));
  const deFila = (f) => ({ fila_id: f.fila_id, titulo: f.nombre, urgente: f.prioridad === 'URGENTE' || !!(f.plazo && f.plazo.tipo === 'VENCIDO') });
  const gest = (f) => f.gestiones.map((g) => nombreDe_(GESTIONES, g)).join(' y ');
  if (e.decision === 'DEVUELTA') pon(ahora, 'EMPRESA_DEVUELTA', 'gde', 0, { titulo: 'Corrige lo que devolvió la supervisión', detalle: e.decision_obs });
  if (!e.total) { pon(ahora, 'PLANILLA', 'gde', 1, { titulo: 'Carga la planilla de la empresa', detalle: 'Se copia desde Excel y se pega.' }); return { ahora, espera, sup }; }
  // Preguntas: las envía la supervisión, todas las empresas en un correo (generales_). Aquí solo se espera.
  const externas = consultas.filter((c) => !c.interna), porEnviar = externas.filter((c) => c.estado === 'POR_ENVIAR'), enviadas = externas.filter((c) => c.estado === 'ENVIADA');
  const informar = fuera.filter((x) => x.estado === 'POR_INFORMAR'), informadas = fuera.filter((x) => x.estado === 'INFORMADA');
  if (porEnviar.length || informar.length) {
    const urg = porEnviar.filter((c) => c.prioridad === 'URGENTE');
    pon(espera, 'CORREO', 'espera', 0, { titulo: e.nombre, n: porEnviar.length, fuera: informar.length, urgente: urg.length > 0, vence: vence_(urg, filas) });
  }
  if (!e.cruce_en && !e.listado) pon(ahora, 'CRUZAR', 'gde', 2.5, { titulo: 'Cruza la planilla con GDE', detalle: 'Carga el listado de personal que se baja de GDE.' });
  else if (!e.listado) pon(ahora, 'LISTADO', 'gde', 2.5, { titulo: '¿Sobra alguien en GDE?', detalle: 'Compara los activos de GDE con la planilla.' });
  // Con todo hecho, un segundo cruce comprueba que los cambios quedaron guardados.
  if (e.por_comprobar && e.listas === e.total && !e.devueltas) pon(ahora, 'COMPROBAR', 'gde', 9, { titulo: 'Comprueba con otro cruce', n: e.por_comprobar, detalle: 'Baja de nuevo el listado de GDE: SIGSO revisa si los cambios quedaron guardados.' });
  if (enviadas.length || informadas.length) pon(espera, 'RESPUESTA', 'espera', 1, { titulo: e.nombre, n: enviadas.length, fuera: informadas.length, dias: Math.max(0, ...enviadas.map((c) => c.esperando)) });
  consultas.filter((c) => c.interna && (c.estado === 'POR_ENVIAR' || c.estado === 'ENVIADA')).forEach((c) => {
    pon(espera, 'SUPERVISION', 'espera', 2, { titulo: c.asunto, consulta_id: c.consulta_id });
    pon(sup, 'RESPONDER', 'decidir', 1, { titulo: c.asunto, consulta_id: c.consulta_id, detalle: c.texto, urgente: c.prioridad === 'URGENTE' });
  });
  let sinRevisar = 0;
  filas.forEach((f) => {
    const d = deFila(f);
    if (f.estado === 'SIN_REVISAR') { sinRevisar += 1; return; }
    if (f.decision === 'DEVUELTA') return pon(ahora, 'DEVUELTA', 'gde', 0, Object.assign(d, { detalle: f.decision_obs }));
    if (f.estado === 'POR_HACER') {
      if (!f.gestiones.length) return pon(ahora, 'DECIDIR', 'gde', 5, Object.assign(d, { detalle: consultas.some((c) => c.estado === 'RESPONDIDA' && c.filas.indexOf(f.fila_id) !== -1) ? 'Llegó la respuesta: decide qué corresponde.' : 'Falta decidir qué hacer en GDE.' }));
      if (delicadas_(f.gestiones).length && f.aut === 'RECHAZADA') return pon(ahora, 'RECHAZADA', 'gde', 2, Object.assign(d, { detalle: f.decision_obs }));
      if (delicadas_(f.gestiones).length && f.aut === 'PEDIDA') {
        pon(espera, 'AUTORIZACION', 'espera', 3, Object.assign({}, d, { detalle: gest(f) }));
        return pon(sup, 'AUTORIZAR', 'decidir', 2, Object.assign({}, d, { detalle: gest(f) }));
      }
      if (delicadaPendiente_(f)) return pon(ahora, 'COMPLETAR', 'gde', 5.5, Object.assign(d, { detalle: 'Falta: ' + f.falta.join(', ') }));
      return pon(ahora, 'HACER', 'gde', f.aut === 'AUTORIZADA' ? 2 : 6, Object.assign(d, { detalle: gest(f), autorizada: f.aut === 'AUTORIZADA' && delicadas_(f.gestiones).length > 0 }));
    }
    if (f.estado === 'POR_CONSULTAR' && f.falta.indexOf('la consulta') !== -1) return pon(ahora, 'DECIDIR', 'gde', 5, Object.assign(d, { detalle: 'Quedó sin pregunta: escríbela o decide qué hacer.' }));
    if (lista_(f) && f.falta.length) pon(ahora, 'COMPLETAR', 'gde', 7, Object.assign(d, { urgente: false, detalle: 'Falta: ' + f.falta.join(', ') }));
  });
  if (sinRevisar) { const f = filas.find((x) => x.estado === 'SIN_REVISAR'); /* Con el cruce hecho, las diferencias van antes que el correo: así sale uno solo. */ pon(ahora, 'COMPARAR', 'gde', f.gde ? 0.5 : 8, { titulo: f.nombre, fila_id: f.fila_id, n: sinRevisar, cruzada: !!f.gde, detalle: f.gde ? 'El cruce encontró algo distinto.' : 'Compara su ficha de GDE con la planilla.' }); }
  // Respuesta que ya no mueve a nadie: hay que confirmarla a mano.
  const pend = {}; filas.forEach((f) => { pend[f.fila_id] = !lista_(f); });
  externas.concat(consultas.filter((c) => c.interna)).filter((c) => c.estado === 'RESPONDIDA' && !c.filas.some((x) => pend[x])).forEach((c) => pon(ahora, 'APLICAR', 'gde', 5, { titulo: c.asunto, consulta_id: c.consulta_id, detalle: 'Llegó la respuesta. Aplícala y márcala como terminada.' }));
  if (e.estado === 'EN_REVISION') { pon(espera, 'CIERRE', 'espera', 4, { titulo: e.nombre }); pon(sup, 'REVISAR', 'decidir', 3, { titulo: 'Revisa una muestra', n: e.muestra - e.aprobadas, detalle: 'Aprobar ' + (e.muestra - e.aprobadas) + ' de ' + e.total }); }
  if (e.estado === 'POR_CERRAR') { pon(espera, 'CIERRE', 'espera', 4, { titulo: e.nombre }); pon(sup, 'CERRAR', 'decidir', 4, { titulo: 'Cierra la empresa', detalle: 'Está todo listo.' }); }
  return { ahora, espera, sup };
}
/** El plazo más próximo de las preguntas urgentes: el término de contrato de sus filas o la fecha escrita en la pregunta. */
function vence_(cs, filas) {
  const l = [];
  cs.forEach((c) => {
    filas.forEach((f) => { const fin = String((f.planilla || {}).fin || ''); if (c.filas.includes(f.fila_id) && /^\d{4}-\d{2}-\d{2}$/.test(fin)) l.push(fin); });
    (String(c.texto || '').match(/\b\d{2}-\d{2}-\d{4}\b/g) || []).forEach((d) => l.push(d.split('-').reverse().join('-')));
  });
  return l.sort()[0] || '';
}
function ordenar_(l) { return l.sort((x, y) => (y.urgente - x.urgente) * (Math.min(x.orden, y.orden) >= 1 ? 1 : 0) || x.orden - y.orden || (x.vence || '9').localeCompare(y.vence || '9') || (x.limite || '9').localeCompare(y.limite || '9') || x.empresa.localeCompare(y.empresa, 'es')); }

/** Lo de la supervisión que no es de una empresa: el correo recibido, el reparto y las preguntas a Administración. */
function generales_(todo, lotes) {
  const l = [], pon = (tipo, ir, orden, d) => l.push(Object.assign({ id: tipo + ':' + (d.lote_id || 'todas'), tipo, ir, fase: 'decidir', orden, n: 1, urgente: false, empresa_id: '', empresa: '', responsable_email: '', limite: '' }, d));
  lotes.filter((x) => x.falta && (!x.pedido_en || x.insistir)).forEach((x) => pon(x.pedido_en ? 'INSISTIR_FALTA' : 'PEDIR_FALTA', 'recepcion', 0.5, { lote_id: x.lote_id, n: x.falta, dias: x.dias, detalle: 'Correo del ' + x.recibido.split('-').reverse().join('-') + ' · ' + x.remitente }));
  const sin = todo.filter((x) => porAsignar_(x.empresa));
  if (sin.length) pon('ASIGNAR', 'asignar', 0.6, { n: sin.length, detalle: sin.reduce((n, x) => n + x.empresa.total, 0) + ' trabajadores por repartir' });
  const pr = todo.map(preguntas_).filter(Boolean), van = pr.filter((x) => x.por_enviar && (!x.por_comparar || x.urgente)), ins = pr.filter((x) => x.insistir);
  if (van.length) pon('PREGUNTAR', 'preguntas', 1.5, { n: van.reduce((n, x) => n + x.por_enviar, 0), empresas: van.length, urgente: van.some((x) => x.urgente), detalle: van.map((x) => x.empresa).join(', ') });
  if (ins.length) pon('INSISTIR', 'preguntas', 1.6, { n: ins.reduce((n, x) => n + x.insistir, 0), empresas: ins.length, detalle: ins.map((x) => x.empresa).join(', ') });
  return l;
}
function porAsignar_(e) { return !e.responsable_email && e.total > 0 && e.estado !== 'CERRADA'; }
/** Las preguntas a Administración de una empresa. null si no hay ninguna por enviar ni en espera. */
function preguntas_({ empresa: e, filas, consultas, fuera }) {
  if (e.estado === 'CERRADA') return null;
  const nom = {}; filas.forEach((f) => { nom[f.fila_id] = f.nombre; });
  const O = { URGENTE: 0, ALTA: 1, MEDIA: 2, BAJA: 3 };
  const cs = consultas.filter((c) => !c.interna && (c.estado === 'POR_ENVIAR' || c.estado === 'ENVIADA')).sort((x, y) => O[x.prioridad] - O[y.prioridad] || x.numero - y.numero)
    .map((c) => ({ consulta_id: c.consulta_id, numero: Number(c.numero), asunto: c.asunto, texto: c.texto, prioridad: c.prioridad, estado: c.estado, enviada_en: c.enviada_en, esperando: c.esperando, insistir: c.insistir, personas: c.filas.map((x) => nom[x]).filter(Boolean) }));
  const fs = fuera.filter((x) => x.estado === 'POR_INFORMAR' || x.estado === 'INFORMADA').map((x) => ({ fuera_id: x.fuera_id, nombre: x.nombre, rut: x.rut, centro: x.centro, est_gde: x.est_gde, estado: x.estado }));
  if (!cs.length && !fs.length) return null;
  const n = (l, est) => l.filter((x) => x.estado === est).length;
  return { empresa_id: e.empresa_id, empresa: e.nombre, lote_id: e.lote_id, responsable_email: e.responsable_email, por_comparar: e.n.SIN_REVISAR, consultas: cs, fuera: fs, por_enviar: n(cs, 'POR_ENVIAR') + n(fs, 'POR_INFORMAR'), esperando: n(cs, 'ENVIADA') + n(fs, 'INFORMADA'),
    insistir: cs.filter((c) => c.insistir).length, urgente: cs.some((c) => c.estado === 'POR_ENVIAR' && c.prioridad === 'URGENTE') };
}

// --- Lectura ----------------------------------------------------------------------------------------
function catalogos_() {
  const o = (l) => l.map((x) => ({ id: x[0], nombre: x[1], autoriza: x[2] === true }));
  return { datos: o(DATOS), chk: o(CHK), est_gde: o(EST_GDE), estados: o(ESTADOS), gestiones: o(GESTIONES), prioridades: o(PRIORIDADES), consulta: o(CONSULTA), listado: o(LISTADO), fuera: o(FUERA), semaforo: o(SEMAFORO),
    dudas: DUDAS.map((x) => ({ id: x[0], nombre: x[1], interna: x[2] })), prov: PROV.map((x) => ({ id: x[0], nombre: x[1], valor: x[2] })),
    campos: o(CAMPOS), estado_empresa: o(ESTADO_EMPRESA), dias_limite: DIAS_LIMITE, dias_insistir: DIAS_INSISTIR, sueldo_minimo: SUELDO_MINIMO };
}
function corta_(f, e) { return { fila_id: f.fila_id, empresa_id: e.empresa_id, empresa: e.nombre, nombre: f.nombre, estado: f.estado }; }

function getPanel(db, data, contexto) {
  const a = acceso_(db, contexto);
  const cat = catalogos_();
  const equipo = vivas_(db, 'MT_ACCESO').map((x) => ({ usuario_email: correo_(x.usuario_email), nombre: x.nombre || x.usuario_email, rol: x.rol }));
  // Quien administra SIGSO puede armar el equipo, pero no ve personas hasta que figure en él.
  if (!a.ve) return a.da_acceso ? { yo: { rol: '', da_acceso: true, email: a.email }, cat, equipo } : prohibido_();
  const hoy = hoy_();
  const todo = armar_(db, (e) => esSuya_(a, e));
  const vivas = todo.filter((x) => x.empresa.estado !== 'CERRADA');
  const venc = [], decidir = [], consultas = [];
  vivas.forEach(({ empresa: e, filas, consultas: cs }) => {
    filas.forEach((f) => {
      if (f.plazo && f.plazo.tipo) venc.push(Object.assign(corta_(f, e), { fin: f.planilla.fin, faltan: f.plazo.faltan }));
      if (a.sup && f.aut === 'PEDIDA') decidir.push(Object.assign(corta_(f, e), { tipo: 'AUTORIZAR', texto: delicadas_(f.gestiones).map((g) => g[1]).join(', ') }));
      if (!a.sup && f.decision === 'DEVUELTA') decidir.push(Object.assign(corta_(f, e), { tipo: 'DEVUELTA', texto: f.decision_obs }));
      if (!a.sup && f.aut === 'AUTORIZADA' && f.estado === 'POR_HACER') decidir.push(Object.assign(corta_(f, e), { tipo: 'AUTORIZADA', texto: delicadas_(f.gestiones).map((g) => g[1]).join(', ') }));
      if (!a.sup && f.aut === 'RECHAZADA') decidir.push(Object.assign(corta_(f, e), { tipo: 'RECHAZADA', texto: f.decision_obs }));
    });
    if (a.sup && e.estado === 'EN_REVISION') decidir.push({ tipo: 'REVISAR', empresa_id: e.empresa_id, empresa: e.nombre, texto: 'Aprobar ' + (e.muestra - e.aprobadas) + ' filas de muestra' });
    if (a.sup && e.estado === 'POR_CERRAR') decidir.push({ tipo: 'CERRAR', empresa_id: e.empresa_id, empresa: e.nombre, texto: 'Todo listo para cerrar' });
    if (!a.sup && e.decision === 'DEVUELTA') decidir.push({ tipo: 'EMPRESA_DEVUELTA', empresa_id: e.empresa_id, empresa: e.nombre, texto: e.decision_obs });
    cs.forEach((c) => {
      const tipo = c.insistir ? 'INSISTIR' : c.estado === 'RESPONDIDA' ? 'APLICAR' : c.estado === 'POR_ENVIAR' && c.prioridad === 'URGENTE' ? 'ENVIAR' : '';
      if (tipo) consultas.push({ tipo, consulta_id: c.consulta_id, numero: c.numero, asunto: c.asunto, empresa_id: e.empresa_id, empresa: e.nombre, esperando: c.esperando });
    });
  });
  venc.sort((x, y) => x.faltan - y.faltan);
  const cola = todo.map(tareas_), junta = (k) => ordenar_([].concat(...cola.map((x) => x[k])));
  const lotes = a.sup ? lotes_(db, todo) : [];
  const tareas = { ahora: junta('ahora'), espera: junta('espera'), sup: a.sup ? ordenar_(junta('sup').concat(generales_(todo, lotes))) : [] };
  const personas = equipo.filter((x) => a.sup ? x.rol === 'REVISOR' || todo.some((t) => t.empresa.responsable_email === x.usuario_email) : a.mios.has(x.usuario_email));
  const dentro = (x, email) => x.empresa.responsable_email === email;
  const avance = personas.map((p) => {
    const suyas = todo.filter((x) => dentro(x, p.usuario_email)), fs = [].concat(...suyas.map((x) => x.filas));
    return { usuario_email: p.usuario_email, nombre: p.nombre, empresas: suyas.length, cerradas: suyas.filter((x) => x.empresa.estado === 'CERRADA').length, atrasadas: suyas.filter((x) => x.empresa.atrasada).length,
      filas: fs.length, listas: fs.filter(terminada_).length, por_hacer: fs.filter((f) => f.estado === 'POR_HACER').length,
      por_consultar: fs.filter((f) => f.estado === 'POR_CONSULTAR').length, sin_revisar: fs.filter((f) => f.estado === 'SIN_REVISAR').length, incompletas: suyas.reduce((n, x) => n + x.empresa.incompletas, 0) };
  });
  // Día a día (dos semanas): lo asignado contra lo hecho, y la nota de cierre.
  const diario = leer_(db, 'MT_DIARIO');
  const desde = sumar_(hoy, -13), dias = [];
  for (let d = hoy; d >= desde; d = sumar_(d, -1)) {
    personas.forEach((p) => {
      const suyas = todo.filter((x) => dentro(x, p.usuario_email));
      const fs = [].concat(...todo.map((x) => x.filas)), cs = [].concat(...todo.map((x) => x.consultas));
      const nota = diario.find((x) => x.fecha === d && correo_(x.usuario_email) === p.usuario_email);
      const r = { fecha: d, usuario_email: p.usuario_email, nombre: p.nombre, asignadas: suyas.filter((x) => x.empresa.asignada === d).length,
        revisadas: fs.filter((f) => correo_(f.revisado_por) === p.usuario_email && dia_(f.revisado_en) === d).length,
        gestiones: fs.filter((f) => f.estado === 'HECHO' && correo_(f.revisado_por) === p.usuario_email && f.gestion_en === d).length,
        consultas: cs.filter((c) => correo_(c.creado_por) === p.usuario_email && dia_(c.creado_en) === d).length, nota: nota ? nota.texto : '' };
      if (r.asignadas || r.revisadas || r.gestiones || r.consultas || r.nota || (d === hoy && !a.sup)) dias.push(r);
    });
  }
  const suma = (k) => todo.reduce((n, x) => n + x.empresa.n[k], 0);
  return { yo: { rol: a.rol, email: a.email, nombre: a.nombre, da_acceso: a.da_acceso }, hoy, cat, equipo, empresas: todo.map((x) => x.empresa).sort((x, y) => (x.asignada || '9').localeCompare(y.asignada || '9') || x.nombre.localeCompare(y.nombre, 'es')),
    lotes, preguntas: a.sup ? todo.map(preguntas_).filter(Boolean).sort((x, y) => x.empresa.localeCompare(y.empresa, 'es')) : [],
    tareas, decidir, consultas, vencimientos: venc, avance, dias,
    total: { empresas: todo.length, cerradas: todo.length - vivas.length, atrasadas: vivas.filter((x) => x.empresa.atrasada).length, filas: todo.reduce((n, x) => n + x.empresa.total, 0),
      listas: todo.reduce((n, x) => n + x.empresa.listas, 0), por_hacer: suma('POR_HACER'), por_consultar: suma('POR_CONSULTAR'), esperando: suma('ESPERANDO'), sin_revisar: suma('SIN_REVISAR'), vencidos: venc.filter((x) => x.faltan < 0).length } };
}

function getEmpresa(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const e = empresaDe_(db, a, (data || {}).empresa_id);
  if (!e) return prohibido_(NO_ES);
  const x = armar_(db, (y) => y.empresa_id === e.empresa_id)[0];
  const nombres = {}; leer_(db, 'MT_ACCESO').forEach((p) => { nombres[correo_(p.usuario_email)] = p.nombre || p.usuario_email; });
  x.respuestas = respuestas_(db, a, e.empresa_id);
  const fn = {}; x.filas.forEach((f) => { fn[f.fila_id] = f.nombre; });
  x.historial = leer_(db, 'MT_HIST').filter((h) => h.empresa_id === e.empresa_id).slice(-300).reverse()
    .map((h) => ({ fecha: h.fecha, quien: nombres[correo_(h.usuario_email)] || h.usuario_email, fila_id: h.fila_id, persona: fn[h.fila_id] || '', accion: h.accion, texto: h.texto }));
  return x;
}

/**
 * Lo que ya se respondió, para no preguntarlo dos veces. De la empresa: solo sus propias respuestas. De la supervisión: las de
 * empresas propias, y las que marcó como regla para todo el equipo. De una empresa ajena no sale el nombre ni la pregunta.
 */
function respuestas_(db, a, empresaId) {
  const mias = {}; vivas_(db, 'MT_EMPRESAS').filter((e) => esSuya_(a, e)).forEach((e) => { mias[e.empresa_id] = e.nombre; });
  const ya = new Set(), copia = /^(Igual que en C-\d+|Regla de la supervisión): /; // lo reutilizado no se ofrece otra vez
  return vivas_(db, 'MT_CONSULTAS').filter((c) => c.respuesta && !copia.test(c.respuesta) && c.estado !== 'ANULADA' && c.motivo && c.motivo !== 'OTRO' && (c.empresa_id === empresaId || (v_(c.interna) && (v_(c.regla) || mias[c.empresa_id]))))
    .sort((x, y) => String(y.respondida_en).localeCompare(String(x.respondida_en)))
    .filter((c) => { const k = c.motivo + '|' + norm_(c.respuesta); if (ya.has(k)) return false; ya.add(k); return true; }).slice(0, 80)
    .map((c) => ({ consulta_id: c.consulta_id, motivo: c.motivo, respuesta: c.respuesta, interna: v_(c.interna), regla: v_(c.regla), respondida_en: c.respondida_en, numero: mias[c.empresa_id] ? Number(c.numero) : 0, empresa: mias[c.empresa_id] || '' }));
}

// --- Equipo ------------------------------------------------------------------------------------------
// desdeAccesos: lo pasa solo personasAccesos.js (ya verificó que es un Administrador de SIGSO); el router nunca.
function guardarAcceso(db, data, contexto, desdeAccesos) {
  const a = acceso_(db, contexto);
  if (!a.da_acceso && desdeAccesos !== true) return prohibido_('El acceso lo da la supervisión.');
  data = data || {};
  const email = correo_(data.usuario_email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return invalido_('Escribe el correo de su cuenta de SIGSO.');
  const rol = data.rol === 'SUPERVISOR' ? 'SUPERVISOR' : 'REVISOR';
  const activo = data.activo === undefined ? true : v_(data.activo);
  const actual = leer_(db, 'MT_ACCESO').find((x) => correo_(x.usuario_email) === email);
  if (activo) {
    const cuentas = (() => { try { return leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL); } catch (e) { return []; } })();
    if (!cuentas.some((c) => require('./portal').parsearListaPortal(c.emails).map(correo_).indexOf(email) !== -1)) return invalido_('Ese correo no tiene cuenta en SIGSO. Primero hay que crearla en Administración.');
  } else {
    if (!actual) return { ok: true };
    if (actual.rol === 'SUPERVISOR' && vivas_(db, 'MT_ACCESO').filter((x) => x.rol === 'SUPERVISOR').length <= 1) return invalido_('Tiene que quedar al menos una persona en la supervisión.');
    const suyas = require('./encargos').abiertosDe_(db, email);
    if (suyas) return invalido_('Tiene ' + suyas + (suyas === 1 ? ' encargo abierto.' : ' encargos abiertos.') + ' Asígnalos a otra persona primero.');
  }
  if (actual && activo && v_(actual.activo) && actual.rol === 'SUPERVISOR' && rol !== 'SUPERVISOR' && vivas_(db, 'MT_ACCESO').filter((x) => x.rol === 'SUPERVISOR').length <= 1) return invalido_('Tiene que quedar al menos una persona en la supervisión.');
  if (actual) actualizarFilaPorId_(db, 'MT_ACCESO', 'acceso_id', actual.acceso_id, { nombre: texto_(data.nombre, 120) || actual.nombre, rol, activo: activo ? 'TRUE' : 'FALSE' });
  else agregarFila_(db, 'MT_ACCESO', { acceso_id: id_('ma'), usuario_email: email, nombre: texto_(data.nombre, 120) || email, rol, activo: 'TRUE', creado_en: ahora_(), creado_por: a.email });
  hist_(db, a, '', '', activo ? 'ACCESO' : 'SIN_ACCESO', email + ' · ' + rol);
  return { ok: true };
}
function equipo_(db) { return vivas_(db, 'MT_ACCESO').map((x) => ({ usuario_email: correo_(x.usuario_email), nombre: x.nombre || x.usuario_email, rol: x.rol })); }
function esDelEquipo_(db, email) { return vivas_(db, 'MT_ACCESO').some((x) => correo_(x.usuario_email) === email); }

// --- Empresas ------------------------------------------------------------------------------------------
function clientes_(db) { try { return require('./plataformas').clientesPublicos_(db).filter((c) => c.estado !== 'NO_APLICA'); } catch (e) { return []; } }
function soloRut_(x) { return String(x || '').replace(/[^0-9kK]/g, '').toUpperCase(); }
function clienteDe_(lista, nombre, rut) { return (rut && lista.find((c) => soloRut_(c.rut) === soloRut_(rut))) || lista.find((c) => norm_(c.nombre) === norm_(nombre)) || null; }
function nuevaEmpresa_(db, a, d) {
  const e = { empresa_id: id_('me'), cliente_id: d.cliente_id || '', nombre: d.nombre, rut: d.rut || '', responsable_email: d.responsable_email, asignada: d.asignada || '', limite: d.limite || '', lote_id: d.lote_id || '', archivo: '', filas_planilla: 0, listado: '',
    decision: '', decision_obs: '', cerrada_en: '', cerrada_por: '', nota: texto_(d.nota, 1000), activo: 'TRUE', creado_en: ahora_(), creado_por: a.email, actualizado_en: ahora_(), actualizado_por: a.email };
  agregarFila_(db, 'MT_EMPRESAS', e);
  if (d.responsable_email) hist_(db, a, e.empresa_id, '', 'ASIGNADA', d.responsable_email + (d.asignada ? ' · ' + d.asignada : ''));
  return e;
}
/** Empresas que faltan: los clientes de Migración GDE sin control de trabajadores. */
function getPorAsignar(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('Las empresas las reparte la supervisión.');
  const ya = vivas_(db, 'MT_EMPRESAS');
  return { clientes: clientes_(db).filter((c) => !ya.some((e) => e.cliente_id === c.cliente_id || norm_(e.nombre) === norm_(c.nombre) || (e.rut && soloRut_(e.rut) === soloRut_(c.rut)))).map((c) => ({ cliente_id: c.cliente_id, nombre: c.nombre, rut: c.rut || '' })) };
}
/** Reparte una lista: tantas empresas al día por persona, en días hábiles y por turnos. */
function repartir(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('Las empresas las reparte la supervisión.');
  data = data || {};
  const personas = [...new Set([].concat(data.personas || []).map(correo_))].filter(Boolean);
  if (!personas.length) return invalido_('Elige quién las va a revisar.');
  if (personas.some((p) => !esDelEquipo_(db, p))) return invalido_('Hay una persona que no está en el equipo.');
  const porDia = Number(data.por_dia), plazo = Number(data.dias_limite === undefined || data.dias_limite === '' ? DIAS_LIMITE : data.dias_limite);
  if (!Number.isInteger(porDia) || porDia < 1 || porDia > 20) return invalido_('Las empresas por día van de 1 a 20.');
  if (!Number.isInteger(plazo) || plazo < 1 || plazo > 30) return invalido_('El plazo va de 1 a 30 días hábiles.');
  if (!esFecha_(data.desde)) return invalido_('Indica desde qué día.');
  const lineas = String(data.lista || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lineas.length) return invalido_('Escribe o trae las empresas, una por línea.');
  if (lineas.length > 300) return invalido_('Son muchas empresas de una vez (máximo 300).');
  const cli = clientes_(db), ya = vivas_(db, 'MT_EMPRESAS'), vistas = new Set(), nuevas = [], repetidas = [], malas = [];
  lineas.forEach((l) => {
    const m = l.match(/^(.*?)[\t;,\s]+([\d.]{7,12}-?[\dkK])$/);
    const nombre = texto_(m ? m[1] : l, 160), rut = m ? partirRut_(m[2]) : null;
    if (rut && !rutOk_(rut.rut, rut.dv)) { malas.push(nombre); return; }
    const c = clienteDe_(cli, nombre, rut ? rut.rut + rut.dv : '');
    const r = rut ? rut.rut + '-' + rut.dv : (c && c.rut) || '';
    const k = norm_(nombre);
    if (vistas.has(k) || ya.some((e) => norm_(e.nombre) === k || (r && soloRut_(e.rut) === soloRut_(r)) || (c && e.cliente_id === c.cliente_id))) { repetidas.push(nombre); return; }
    vistas.add(k); nuevas.push({ nombre, rut: r, cliente_id: c ? c.cliente_id : '' });
  });
  if (malas.length) return invalido_('Revisa el RUT de: ' + malas.slice(0, 5).join(', ') + '.');
  const fer = feriados_(db);
  let dia = enHabil_(data.desde, fer);
  const plan = nuevas.map((e, i) => {
    if (i && i % (porDia * personas.length) === 0) dia = sumarHabiles_(dia, 1, fer);
    return Object.assign(e, { responsable_email: personas[i % personas.length], asignada: dia, limite: sumarHabiles_(dia, plazo, fer) });
  });
  if (!v_(data.confirmar)) return { vista_previa: true, plan, repetidas, sin_cliente: plan.filter((e) => !e.cliente_id).length };
  junto_(db, () => plan.forEach((e) => nuevaEmpresa_(db, a, e)));
  return { ok: true, creadas: plan.length, repetidas };
}
function guardarEmpresa(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const e = empresaDe_(db, a, data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  const c = {};
  // «Es la misma obra»: dos nombres del mismo centro de costo. Lo decide la supervisión y se vuelve a comparar.
  if (data.obra !== undefined) return mismaObra_(db, a, e, data.obra);
  const deSup = ['nombre', 'rut', 'responsable_email', 'asignada', 'limite', 'filas_planilla'].filter((k) => data[k] !== undefined);
  if (deSup.length && !a.sup) return prohibido_('Eso lo cambia la supervisión.');
  if (e.cerrada_en) return invalido_(CERRADA);
  if (data.nombre !== undefined) { c.nombre = texto_(data.nombre, 160); if (!c.nombre) return invalido_('Falta el nombre.'); }
  if (data.rut !== undefined) { const r = partirRut_(data.rut); if (data.rut && !rutOk_(r.rut, r.dv)) return invalido_('Ese RUT no es válido.'); c.rut = data.rut ? r.rut + '-' + r.dv : ''; }
  if (data.responsable_email !== undefined) { c.responsable_email = correo_(data.responsable_email); if (!esDelEquipo_(db, c.responsable_email)) return invalido_('Esa persona no está en el equipo.'); }
  for (const k of ['asignada', 'limite']) if (data[k] !== undefined) { if (data[k] && !esFecha_(data[k])) return invalido_('Revisa la fecha.'); c[k] = data[k]; }
  if (data.filas_planilla !== undefined) { const n = Number(data.filas_planilla); if (!Number.isInteger(n) || n < 0 || n > MAX_FILAS) return invalido_('Revisa la cantidad de filas.'); c.filas_planilla = n; }
  if (data.nota !== undefined) c.nota = texto_(data.nota, 1000);
  if (data.contacto_nombre !== undefined) c.contacto_nombre = texto_(data.contacto_nombre, 120);
  if (data.contacto_email !== undefined) { c.contacto_email = correo_(data.contacto_email); if (c.contacto_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.contacto_email)) return invalido_('Revisa el correo del contacto.'); }
  if (data.listado !== undefined) {
    if (!vale_(LISTADO, data.listado)) return invalido_('Esa opción no existe.');
    const hay = vivas_(db, 'MT_FUERA').some((x) => x.empresa_id === e.empresa_id);
    if (data.listado === 'NO_HAY' && hay) return invalido_('Hay personas anotadas fuera de la planilla.');
    if (data.listado === 'ENTREGADO' && !hay) return invalido_('Agrega a las personas o marca «No hay».');
    c.listado = data.listado;
  }
  const cambios = Object.keys(c).filter((k) => String(c[k]) !== String(e[k] === undefined ? '' : e[k]));
  if (!cambios.length) return { ok: true };
  actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, Object.assign({}, c, { actualizado_en: ahora_(), actualizado_por: a.email }));
  hist_(db, a, e.empresa_id, '', 'EMPRESA', cambios.map((k) => k + ': ' + (e[k] || '—') + ' → ' + (c[k] || '—')).join(' · '));
  return { ok: true };
}
/** La supervisión cierra, devuelve o reabre. Cerrar marca «Trabajadores» en Migración GDE. */
function decidirEmpresa(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('Las empresas las cierra la supervisión.');
  data = data || {};
  const x = armar_(db, (e) => e.empresa_id === data.empresa_id)[0];
  if (!x) return invalido_('Esa empresa ya no está.');
  const e = x.empresa, obs = texto_(data.observacion, 1000);
  let c;
  if (data.accion === 'CERRAR') {
    if (e.estado === 'CERRADA') return invalido_('Ya está cerrada.');
    if (e.falta.length) return invalido_('Todavía no se puede cerrar: ' + e.falta.join('; ') + '.');
    if (e.aprobadas < e.muestra) return invalido_('Primero aprueba ' + e.muestra + ' filas de muestra. Van ' + e.aprobadas + '.');
    c = { cerrada_en: ahora_(), cerrada_por: a.email, decision: 'APROBADA', decision_obs: obs };
  } else if (data.accion === 'DEVOLVER') {
    if (e.estado === 'CERRADA') return invalido_('Está cerrada: reábrela primero.');
    if (!obs) return invalido_('Escribe qué hay que corregir.');
    c = { decision: 'DEVUELTA', decision_obs: obs };
  } else if (data.accion === 'REABRIR') {
    if (e.estado !== 'CERRADA') return invalido_('No está cerrada.');
    if (!obs) return invalido_('Escribe por qué se reabre.');
    c = { cerrada_en: '', cerrada_por: '', decision: 'DEVUELTA', decision_obs: obs };
  } else return invalido_('Esa acción no existe.');
  return junto_(db, () => {
    actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, Object.assign(c, { actualizado_en: ahora_(), actualizado_por: a.email }));
    hist_(db, a, e.empresa_id, '', { CERRAR: 'CERRADA', DEVOLVER: 'EMPRESA_DEVUELTA', REABRIR: 'REABIERTA' }[data.accion], obs);
    if (data.accion !== 'DEVOLVER') marcarParte_(db, a, e.cliente_id, data.accion === 'CERRAR');
    return { ok: true };
  });
}
/** Quien revisa avisa que ya corrigió lo que devolvió la supervisión. */
function avisarCorregida(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const e = empresaDe_(db, a, (data || {}).empresa_id);
  if (!e) return prohibido_(NO_ES);
  if (e.decision !== 'DEVUELTA' || e.cerrada_en) return invalido_('No hay nada devuelto en esta empresa.');
  actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { decision: '', actualizado_en: ahora_(), actualizado_por: a.email });
  hist_(db, a, e.empresa_id, '', 'CORREGIDA', '');
  return { ok: true };
}
function marcarParte_(db, a, clienteId, lista) {
  if (!clienteId) return;
  const cols = COLUMNAS.DP_MIGRACION;
  const m = leerFilas_(db, 'DP_MIGRACION', cols).find((x) => x.cliente_id === clienteId);
  const partes = json_(m && m.partes, {}); partes.trabajadores = lista;
  const c = { partes: JSON.stringify(partes), actualizado_en: ahora_(), actualizado_por: a.email };
  if (m) actualizarFilaPorId_(db, 'DP_MIGRACION', 'mig_id', m.mig_id, c);
  else agregarFila_(db, 'DP_MIGRACION', Object.assign({ mig_id: id_('dm'), cliente_id: clienteId, encargado_email: '', nota: '' }, c));
}
/** Si el cliente se controla aquí, «Trabajadores» no se marca a mano (deptoPlataformas.guardarMigracion). */
function controlada_(db, clienteId) { try { return vivas_(db, 'MT_EMPRESAS').some((e) => e.cliente_id && e.cliente_id === clienteId); } catch (e) { return false; } }

// --- Planilla --------------------------------------------------------------------------------------------
/** Lo que anotan quienes revisan. En algunas planillas va bajo «Estado», que en otras dice Activo o Sin ingreso. */
const ANOTACION = /revisad|consult|ingre[sd]ad|ingresar|corregid|modificad/;
const CABECERAS = [['rut', /^(rut|rut trabajador|r u t)$/], ['dv', /^(dv|d v|digito|digito verificador)$/], ['a1', /^(a|ap|apellido|1er|1|primer) ?(apellido )?(paterno)?$|^paterno$|^1er apellido$|^primer apellido$/],
  ['a2', /materno|^2do apellido$|^2 apellido$|^segundo apellido$/], ['n', /^nombres?$/], ['con', /fecha.*contr|^contrato$|fecha.*ingreso|^inicio/], ['nac', /nacimiento/], ['afp', /^afp$|^a f p$/], ['sal', /^(salud|fonasa|isapre|prevision de salud)$/], ['est', /^estado$/], ['su', /sueldo/], ['cc', /centro|obra|^c ?costos?$/],
  ['car', /^cargo/], ['fin', /plazo|vencimiento|termino.*contrato|fecha.*termino/], ['fq', /finiq/], ['cau', /causa|^art(iculo)?$/], ['mar', /^(modificacion|marca|revision)$/], ['jus', /^(justificacion|observacion(es)?|comentarios?)$/]];
/** Un año como 2925 es un error de tipeo, aunque la fecha exista. */
function posible_(iso) { const y = Number(String(iso).slice(0, 4)); return y >= 1920 && y <= Number(hoy_().slice(0, 4)) + 10; }
function fechaChile_(x) {
  const s = texto_(x, 40);
  if (!s) return { v: '' };
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/);
  let iso = m ? (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : (m = s.match(/^(\d{4}-\d{2}-\d{2})/)) ? m[1] : '';
  // Excel guarda las fechas como un número: 46357 es el 01-12-2026 y 2958352, el relleno 09-09-9999.
  if (!iso && (/^\d{5}(\.\d+)?$/.test(s) || (/^29\d{5}(\.0+)?$/.test(s) && Number(s) <= 2958465))) iso = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000).toISOString().slice(0, 10);
  return esFecha_(iso) ? { v: iso, mala: !posible_(iso) } : { v: s, mala: /\d/.test(s) };
}
const LISTA_AL_LADO = /^personas en el (excel|e[xc]+el|sis?te?ma)/;
const EMPRESA_RE = /\b(spa|ltda|limitada|eirl)\b/;
/**
 * Lo que quien revisó dejó escrito debajo de la tabla: la lista de quienes están en GDE y no en el Excel, las referencias a una
 * persona y las notas sueltas. `pie` son esas filas; `mios`, los RUT que sí vienen en la tabla.
 */
function leerPie_(pie, mios) {
  const r = { fuera: [], tambien: [], de: {}, apuntes: [], dice: 0 }, rot = [], ya = new Set(), cerrada = (p) => /^finiquit/.test(norm_(p.estado));
  // Una persona puede estar dos veces en GDE: es una sola consulta, con el contrato vigente adelante.
  const suma = (p) => { const i = r.fuera.findIndex((x) => x.rut === p.rut); if (i < 0) { r.fuera.push(p); return; } const x = r.fuera[i], [a, b] = (cerrada(x) && !cerrada(p)) || (/^activ/.test(norm_(p.estado)) && !/^activ/.test(norm_(x.estado))) ? [p, x] : [x, p]; a.nota = [a.nota || b.nota, 'En GDE también figura' + (b.estado ? ' ' + b.estado.toLowerCase() : '') + (b.cc ? ' en ' + b.cc : '') + '.'].filter(Boolean).join(' '); r.fuera[i] = a; };
  pie.forEach((c) => {
    let hubo = false;
    for (let j = 0; j < c.length; j++) {
      const ref = c[j].match(/^(\d{1,2}\.?\d{3}\.?\d{3})-([\dkK])$/);
      if (ref && /[a-z]{3}/i.test(c[j + 1] || '')) { const k = ref[1].replace(/\./g, ''); r.de[k] = [r.de[k], texto_(c[j + 1], 300)].filter(Boolean).join('. '); hubo = true; j += 1; continue; }
      const rut = c[j].replace(/^[°º*\s]+/, '').replace(/\./g, '');
      if (!/^\d{6,8}$/.test(rut) || !/^[\dkK]$/.test(c[j + 1] || '') || !/[a-z]{2}.*\s/i.test(c[j + 2] || '')) continue;
      hubo = true;
      const p = { rut, dv: c[j + 1].toUpperCase(), nom: texto_(c[j + 2], 160), estado: '', cc: '' }; let k = j + 3;
      for (; k < Math.min(c.length, j + 6); k++) { const v = texto_(c[k], 120); if (!v) continue; if (/^\d{6,}$/.test(v)) break; const f = fechaChile_(v); if (esFecha_(f.v)) { p.estado = p.estado || 'Finiquitado'; p.fq = p.fq || f.v; } else if (!p.estado && /^(activ|finiquit|sin ingreso|sin registro|traslad|postergad)/.test(norm_(v))) p.estado = v; else if (/[a-z]{3}/i.test(v) && !p.cc) p.cc = v; }
      // El rótulo más cercano hacia arriba, sobre la misma columna, dice qué lista es.
      const t = rot.filter((x) => Math.abs(x.j - j) <= 1).pop(), sale = t ? t.sale : null, clave = p.rut + '|' + norm_(p.cc) + '|' + norm_(p.estado);
      if (sale !== false && !ya.has(clave)) { ya.add(clave); if (!mios.has(p.rut)) suma(p); else if (sale && !/^finiquit/.test(norm_(p.estado))) r.tambien.push(p); }
      if (sale && t.n) r.dice = t.n;
      j = k - 1;
    }
    if (hubo) return;
    const libres = [];
    c.forEach((v, j) => {
      const n = norm_(v); if (!/[a-z]{3}/.test(n)) return;
      if (/(no .*|fuera .*)\be[xc]+[xce]*l\b/.test(n)) rot.push({ j, sale: true, n: Number((n.match(/^(\d+)/) || [])[1]) || 0 }); else if (/^\d+ .*\be[xc]+[xce]*l\b/.test(n)) rot.push({ j, sale: false }); else if (/^(no estan |en el )en el sistema$|^en el sistema$/.test(n)) return;
      libres.push(texto_(v, 300));
    });
    const t = libres.join(': '); if (t && !/^total (hombres|mujeres)/.test(norm_(t)) && !/^(consultas?|dudas?|notas?|referencias?|totales|correcciones|correciones)$/.test(norm_(t))) r.apuntes.push(t);
  });
  return r;
}
/** Texto pegado desde Excel (con tabulaciones) → filas de la planilla. */
function leerPlanilla_(txt) {
  const filas = String(txt || '').replace(/\r/g, '').split('\n').map((l) => l.split('\t').map((c) => cruce_.celda_(c.trim().replace(/^"(.*)"$/, '$1').replace(/\s+/g, ' '))));
  const titulos = (f) => {
    const m = {}; f.forEach((c, j) => { const k = CABECERAS.find(([id, re]) => m[id] === undefined && re.test(norm_(c))); if (k) m[k[0]] = j; });
    if (m.rut === undefined || Object.keys(m).length < 4) return null;
    // Hay planillas con «Fecha de término» y «Causal» en vez de finiquito: es el mismo dato.
    if (m.fq === undefined && m.fin !== undefined && m.cau !== undefined && /termino/.test(norm_(f[m.fin])) && !/plazo|contrato/.test(norm_(f[m.fin]))) { m.fq = m.fin; delete m.fin; }
    return m;
  };
  // «Personas en el sistema»: una lista puesta al lado de la tabla. No es un dato de la persona de esa fila.
  const alLado = (f, j) => LISTA_AL_LADO.test(norm_(f[j])) || (EMPRESA_RE.test(norm_(f[j])) && filas.some((c) => LISTA_AL_LADO.test(norm_(c[j]))));
  const cabezas = [], pie = [], traeRut = (c) => c.some((v, j) => /^[°º*]?\d{6,8}$/.test(v) && /^[\dkK]$/.test(c[j + 1] || ''));
  const suma_ = (f, m, res, anota) => { const por = {}; Object.keys(m).forEach((k) => { if (!['est', 'mar', 'jus'].includes(k)) por[m[k]] = k; }); f.forEach((t, j) => { const r = res.find((x) => x[0] === j), k = por[j] || ''; if (!t || (!k && !r) || (anota && j === m.est)) return; const x = { k, t: k ? texto_(t, 60) : r[1] }; if (!cabezas.some((y) => (k ? y.k === k : !y.k && y.t === x.t))) cabezas.push(x); }); };
  let mapa = null, desde = 0, otras = 0;
  for (let i = 0; i < Math.min(filas.length, 15) && !mapa; i++) { mapa = titulos(filas[i]); desde = mapa ? i + 1 : 0; }
  const conCab = !!mapa;
  // Lo que no tiene campo propio (dirección, comuna, teléfono, correo…) se guarda con su mismo título: nada del Excel se pierde.
  const resto_ = (f, m) => { const usa = new Set(Object.keys(m).filter((k) => k !== 'est' && k !== 'mar' && k !== 'jus').map((k) => m[k])), ya = {}; [m.mar, m.jus].forEach((j) => usa.add(j)); return f.map((t, j) => { if (usa.has(j) || !t || /^sel\.?$/i.test(t) || alLado(f, j)) return null; ya[t] = (ya[t] || 0) + 1; return [j, texto_(t, 60) + (ya[t] > 1 ? ' ' + ya[t] : '')]; }).filter(Boolean); };
  const extras = []; let resto = conCab ? resto_(filas[desde - 1], mapa) : [], titulo = conCab ? filas[desde - 1] : [], sinTitulo = 0;
  if (!mapa) { mapa = {}; CAMPOS.forEach(([k], j) => { mapa[k] = j; }); }
  const out = [], problemas = [], sinRut = [], marcaEn = new Map();
  /** ¿La columna «Estado» de esta tabla trae las anotaciones de quien revisó? Se decide por tabla, no por celda. */
  const anota_ = (m) => { if (!marcaEn.has(m)) { let si = false, mio = mapa_(m); if (m.est !== undefined && m.mar === undefined) for (let i = mio + 1; i < filas.length && !titulos(filas[i]); i++) if (ANOTACION.test(norm_(filas[i][m.est]))) { si = true; break; } marcaEn.set(m, si); } return marcaEn.get(m); };
  const donde = new Map([[mapa, desde - 1]]), mapa_ = (m) => donde.get(m);
  if (conCab) suma_(titulo, mapa, resto, anota_(mapa));
  filas.slice(desde).forEach((c, i0) => {
    if (!c.some(Boolean)) return;
    // Los mismos títulos repetidos más abajo parten otra tabla.
    const otra = conCab && titulos(c); if (otra) { mapa = otra; donde.set(otra, desde + i0); resto = resto_(c, otra); titulo = c; suma_(c, otra, resto, anota_(otra)); return; }
    const g = (k) => (mapa[k] === undefined ? '' : texto_(c[mapa[k]], 160));
    const p = { rut: g('rut').replace(/[.\s]/g, ''), dv: g('dv').toUpperCase(), a1: g('a1'), a2: g('a2'), n: g('n'), cc: g('cc'), car: g('car'), cau: g('cau'), afp: g('afp'), sal: g('sal') };
    if (/-/.test(p.rut) || (!p.dv && /^\d{7,9}[\dkK]?$/.test(p.rut) && mapa.dv === undefined)) { const r = partirRut_(p.rut); p.rut = r.rut; p.dv = r.dv; }
    p.rut = p.rut.replace(/^0+/, '');
    const quien = [p.n, p.a1].filter(Boolean).join(' ') || 'fila ' + (out.length + 1);
    // Una lista copiada de GDE bajo la planilla trae el estado donde la planilla trae el nombre.
    if (conCab && out.length && [p.a1, p.a2, p.n].some((v) => /^(activo|finiquitado|sin ingreso|sin registro|traslado|postergado)( |$)/.test(norm_(v)))) { if (p.rut && !traeRut(c)) otras += 1; pie.push(c); return; }
    // Un RUT de la tabla repetido abajo, sin ningún otro dato, no es otro contrato.
    if (conCab && c.filter(Boolean).length < 3 && out.some((q) => q.rut === p.rut)) return;
    // Tablas de apoyo pegadas bajo la planilla: en la columna RUT viene otra cosa.
    if (conCab && !/^\d{6,}$/.test(p.rut) && (p.rut || !(p.n && (p.a1 || p.cc || p.car)))) { if (p.rut && p.n && (p.a1 || p.cc || p.car) && !traeRut(c)) otras += 1; pie.push(c); problemas.push({ fila: quien, texto: 'No trae RUT: no se carga' }); return; }
    if (!/^\d+$/.test(p.rut)) { problemas.push({ fila: quien, texto: 'No trae RUT: no se carga' }); if (p.n && (p.a1 || p.cc || p.car)) sinRut.push(quien); return; }
    for (const [k, et] of [['con', 'contrato'], ['fin', 'fin de plazo'], ['fq', 'finiquito'], ['nac', 'nacimiento']]) { const f = fechaChile_(g(k)); p[k] = f.v; if (f.mala) problemas.push({ fila: quien, texto: 'Fecha de ' + et + (esFecha_(f.v) ? ' que no puede ser: ' + f.v.split('-').reverse().join('-') : ' que no se entiende: ' + f.v) }); }
    const anota = conCab && anota_(mapa);
    if (!p.fq && !anota) { const m = norm_(g('est')).match(/^(sin ingreso|finiquitad[oa]|activ[oa])$/); if (m) p.fq = { s: 'Sin ingreso', f: 'Finiquitado', a: 'Activo' }[m[1][0]]; }
    p.su = g('su').replace(/[^\d,]/g, '').split(',')[0];
    const mas = resto.filter(([j]) => !(anota && j === mapa.est)).map(([j, t]) => { const v = texto_(c[j], 300), f = /fecha|nacimiento|vencimiento/.test(norm_(t)) && fechaChile_(v); return [t, f && esFecha_(f.v) ? f.v.split('-').reverse().join('-') : v]; }).filter((x) => x[1]);
    if (mas.length) p.mas = mas;
    mas.forEach(([t]) => { if (!extras.includes(t)) extras.push(t); });
    if (conCab && c.some((v, j) => v && !titulo[j] && !(j && titulo.slice(0, j).some((t, i) => alLado(titulo, i) && !titulo.slice(i + 1, j).some(Boolean))))) sinTitulo += 1;
    // Lo que quien revisa ya había anotado en la planilla.
    if (g('mar')) p.mar = g('mar'); else if (anota && g('est')) p.mar = g('est');
    if (g('jus')) p.jus = g('jus');
    if (!rutOk_(p.rut, p.dv)) problemas.push({ fila: quien, texto: 'RUT no válido: ' + p.rut + '-' + p.dv });
    if (!p.fin && !p.con && !p.cc) problemas.push({ fila: quien, texto: 'Viene casi vacía' });
    out.push(p);
  });
  const P = conCab ? leerPie_(pie, new Set(out.map((p) => p.rut))) : { fuera: [], tambien: [], de: {}, apuntes: [], dice: 0 };
  // Una lista al lado, solo con nombres: se avisa quién sobra; sin RUT ni estado no se puede dar por fuera.
  const G = []; if (conCab) filas.slice(0, desde).forEach((f) => f.forEach((t, j) => { if (/sis?te?ma/.test(norm_(t)) && LISTA_AL_LADO.test(norm_(t))) for (let k = j; k === j || (k < j + 3 && !f[k]); k++) filas.slice(desde).forEach((c) => { const v = c[k] || ''; if (/[a-z]{2,} [a-z]{2,}/.test(norm_(v)) && !LISTA_AL_LADO.test(norm_(v)) && !G.includes(v)) G.push(v); }); }));
  const mias = out.map((p) => norm_([p.n, p.a1, p.a2].filter(Boolean).join(' ')).split(' ')), esMia = (v) => { const t = norm_(v).split(' '); return mias.some((m) => t.filter((w) => m.includes(w)).length >= Math.min(3, t.length)); }, solas = G.filter((v) => !esMia(v));
  P.apuntes = P.apuntes.filter((t) => !t.split(': ').every((v) => G.includes(v) || (norm_(v).split(' ').length > 2 && esMia(v))));
  if (solas.length) P.apuntes.push('Anotadas en el sistema y no en el Excel, sin RUT: ' + solas.join(', '));
  return { cabezas, fuera: P.fuera, tambien: P.tambien, de: P.de, apuntes: P.apuntes, dice: P.dice, filas: out, problemas, sinRut, otras, extras, sinTitulo, titulos: conCab ? ['nac', 'afp', 'sal'].filter((k) => mapa[k] !== undefined) : [], cabecera: conCab, columnas: CAMPOS.filter(([k]) => mapa[k] !== undefined).map((x) => x[1]), faltan: CAMPOS.filter(([k]) => mapa[k] === undefined && !OPCIONALES.includes(k)).map((x) => x[1]) };
}
/** Lo que hay que pedir antes de empezar. `pide` false: solo se avisa. */
function revisar_(filas, sinRut) {
  const r = [], nom = (p) => [p.n, p.a1, p.a2].filter(Boolean).join(' ') || p.rut + '-' + p.dv, fecha = (x) => (esFecha_(x) ? !posible_(x) : /\d/.test(x || ''));
  const veces = {}; filas.forEach((p) => { veces[p.rut] = (veces[p.rut] || 0) + 1; });
  const mira = (id, uno, varios, todas, fn, pide, dato) => { const l = filas.filter(fn); if (l.length) r.push({ id, n: l.length, texto: todas && l.length === filas.length && l.length > 1 ? todas : l.length + ' ' + (l.length === 1 ? uno : varios), personas: [...new Set(l.map((p) => nom(p) + (dato ? ' (' + dato(p) + ')' : '')))].slice(0, 60), pide: pide !== false }); };
  if (sinRut && sinRut.length) r.push({ id: 'SIN_RUT', n: sinRut.length, texto: sinRut.length + (sinRut.length === 1 ? ' persona sin RUT: no se cargó' : ' personas sin RUT: no se cargaron'), personas: sinRut, pide: true });
  mira('RUT', 'RUT no válido', 'RUT no válidos', '', (p) => !rutOk_(p.rut, p.dv));
  mira('FECHA', 'fecha imposible', 'con fechas imposibles', '', (p) => fecha(p.con) || fecha(p.fin) || fecha(p.fq), true, (p) => [p.con, p.fin, p.fq].filter(fecha).map((x) => (esFecha_(x) ? x.split('-').reverse().join('-') : x)).join(', '));
  mira('CONTRATO', 'sin fecha de contrato', 'sin fecha de contrato', 'Ninguna trae fecha de contrato', (p) => !p.con);
  mira('CENTRO', 'sin centro de costo', 'sin centro de costo', 'Ninguna trae centro de costo', (p) => !p.cc);
  mira('CARGO', 'sin cargo', 'sin cargo', 'Ninguna trae cargo', (p) => !p.car);
  mira('CAUSAL', 'finiquito sin causal', 'finiquitos sin causal', '', (p) => (esFecha_(p.fq) || /finiquit/i.test(p.fq || '')) && !p.cau);
  mira('REPETIDA', 'fila de una persona repetida', 'filas de personas repetidas', '', (p) => veces[p.rut] > 1, false);
  return r;
}
function clave_(p) { return [p.rut, p.con, norm_(p.cc)].join('|'); }
function nuevaFila_(empresaId, orden, p, extra) {
  return Object.assign({ fila_id: id_('mf'), empresa_id: empresaId, orden, planilla: JSON.stringify(p), est_gde: '', chk: '{}', hallazgo: '', hacer: '', quien: '', prioridad: '', gestiones: '[]', aut: '', aut_por: '', aut_en: '',
    estado: 'SIN_REVISAR', hecho: '', gestion_en: '', revisado_por: '', revisado_en: '', decision: '', decision_obs: '', decision_por: '', decision_en: '', version: 1, activo: 'TRUE', creado_en: ahora_(), actualizado_en: ahora_() }, extra || {});
}
function cargarPlanilla(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const e = empresaDe_(db, a, data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  if (e.cerrada_en) return invalido_(CERRADA);
  const l = leerPlanilla_(data.texto);
  if (!l.filas.length) return invalido_('No se encontró ninguna fila con RUT. Copia desde Excel, con los títulos.');
  const actuales = vivas_(db, 'MT_FILAS').filter((x) => x.empresa_id === e.empresa_id);
  if (actuales.length + l.filas.length > MAX_FILAS) return invalido_('Son demasiadas filas.');
  const claves = new Set(actuales.map((x) => clave_(json_(x.planilla, {}))));
  const nuevas = [], repetidas = [];
  l.filas.forEach((p) => { const k = clave_(p); if (claves.has(k)) repetidas.push([p.n, p.a1].join(' ')); else { claves.add(k); nuevas.push(p); } });
  const esperadas = Number(data.esperadas);
  if (!v_(data.confirmar)) {
    return { vista_previa: true, leidas: l.filas.length, nuevas: nuevas.length, repetidas, problemas: l.problemas, cabecera: l.cabecera, faltan: l.faltan, muestra: nuevas.slice(0, 5) };
  }
  if (!Number.isInteger(esperadas) || esperadas < 1) return invalido_('Escribe cuántas filas trae la planilla.');
  if (actuales.length + nuevas.length !== esperadas) return invalido_('La planilla trae ' + esperadas + ' filas y quedarían ' + (actuales.length + nuevas.length) + '. Revisa que se haya copiado completa.');
  junto_(db, () => {
    const base = actuales.reduce((n, x) => Math.max(n, Number(x.orden) || 0), 0);
    nuevas.forEach((p, i) => agregarFila_(db, 'MT_FILAS', nuevaFila_(e.empresa_id, base + i + 1, p)));
    actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { filas_planilla: esperadas, actualizado_en: ahora_(), actualizado_por: a.email });
    hist_(db, a, e.empresa_id, '', 'PLANILLA', nuevas.length + ' filas cargadas');
  });
  return { ok: true, cargadas: nuevas.length };
}

// --- Recepción y reparto (25-12-2026) ------------------------------------------------------------------------------
const SUP_LOTE = 'Los correos los registra la supervisión.';
function lotes_(db, todo) {
  const hoy = hoy_(), fer = feriados_(db), por = {}; todo.forEach((x) => { por[x.empresa.empresa_id] = x.empresa; });
  return vivas_(db, 'MT_LOTES').map((l) => {
    const es = json_(l.empresas, []).map((x) => { const e = por[x.empresa_id]; return e ? { empresa_id: e.empresa_id, nombre: e.nombre, archivo: x.archivo || '', filas: e.total, responsable_email: e.responsable_email, limite: e.limite, estado: e.estado, listas: e.listas, avisos: e.lote_id === l.lote_id ? e.avisos : [], falta_archivo: !e.total && e.estado !== 'CERRADA' } : null; }).filter(Boolean);
    const falta = es.filter((e) => e.falta_archivo || e.avisos.some((v) => v.pide)).length, dias = l.pedido_en ? habilesEntre_(dia_(l.pedido_en), hoy, fer) : 0;
    return { lote_id: l.lote_id, numero: Number(l.numero), recibido: l.recibido, remitente: l.remitente, remitente_email: l.remitente_email || '', asunto: l.asunto || '', nota: l.nota || '', pedido_en: l.pedido_en || '', dias, insistir: !!l.pedido_en && falta > 0 && dias >= DIAS_INSISTIR, empresas: es, falta, sin_asignar: es.filter((e) => e.filas && !e.responsable_email && e.estado !== 'CERRADA').length };
  }).sort((x, y) => y.recibido.localeCompare(x.recibido) || y.numero - x.numero);
}
const COMUNES = new Set('spa sa ltda limitada eirl e i r l s a y de del la las los el constructora construcciones construccion empresa empresas servicios servicio obras montajes ingenieria inversiones sociedad comercial'.split(' '));
/** «Kraken» y «Construcciones Kraken SpA»: puede ser la misma. Se avisa, no se decide. */
function parecida_(nombre, lista) {
  const p = (s) => norm_(s).split(' ').filter((w) => w.length > 2 && !COMUNES.has(w)), x = p(nombre);
  return x.length ? lista.find((e) => { const y = p(e.nombre), c = x.length <= y.length ? x : y, o = c === x ? y : x; return y.length && c.every((w) => o.includes(w)); }) || null : null;
}
/** Nadie ha trabajado en ella: se puede cambiar el Excel completo sin perder nada. */
function intacta_(db, id) {
  const de = (t) => vivas_(db, t).filter((x) => x.empresa_id === id), fs = de('MT_FILAS');
  return fs.length > 0 && fs.every((f) => f.estado === 'SIN_REVISAR' && !f.gde && Number(f.version) === 1) && !de('MT_CONSULTAS').length && !de('MT_FUERA').length;
}
/** Registra un correo con sus empresas y Excel, o suma archivos a uno ya registrado (lote_id). Primero muestra y después guarda. */
function registrarLote(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_(SUP_LOTE);
  data = data || {};
  const lote = data.lote_id ? vivas_(db, 'MT_LOTES').find((x) => x.lote_id === data.lote_id) : null;
  if (data.lote_id && !lote) return invalido_('Ese correo ya no está.');
  const d = { recibido: String(data.recibido || ''), remitente: texto_(data.remitente, 120), remitente_email: correo_(data.remitente_email), asunto: texto_(data.asunto, 200), nota: texto_(data.nota, 1000) };
  if (!lote) {
    if (!esFecha_(d.recibido) || d.recibido > hoy_()) return invalido_('Revisa la fecha en que llegó el correo.');
    if (!d.remitente) return invalido_('Escribe quién envió el correo.');
    if (d.remitente_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.remitente_email)) return invalido_('Revisa el correo de quien lo envió.');
  }
  const items = [].concat(data.empresas || []).filter((x) => x && (texto_(x.nombre, 160) || x.texto));
  if (!items.length) return invalido_('Agrega al menos una empresa.');
  if (items.length > 60) return invalido_('Son muchas empresas para un correo (máximo 60).');
  const cli = clientes_(db), ya = vivas_(db, 'MT_EMPRESAS'), vistos = new Set(), plan = [];
  for (const x of items) {
    const nombre = texto_(x.nombre, 160);
    if (!nombre) return invalido_('Falta el nombre de la empresa de ' + (texto_(x.archivo, 160) || 'un archivo') + '.');
    const c = clienteDe_(cli, nombre, ''), e = ya.find((y) => norm_(y.nombre) === norm_(nombre)) || (c && ya.find((y) => y.cliente_id === c.cliente_id)) || null, k = e ? e.empresa_id : norm_(nombre);
    if (vistos.has(k)) return invalido_(nombre + ' está dos veces. Deja un solo archivo por empresa.');
    vistos.add(k);
    const l = x.texto ? leerPlanilla_(x.texto) : null, r = { nombre: e ? e.nombre : c ? c.nombre : nombre, archivo: texto_(x.archivo, 160), existe: !!e, cerrada: !!(e && e.cerrada_en), responsable_email: e ? correo_(e.responsable_email) : '', leidas: 0, nuevas: 0, ya_cargadas: 0, puede_reemplazar: false, reemplaza: false, avisos: [], faltan: [], problema: '', parecida: '' };
    if (!e && !c) { const p = parecida_(nombre, ya.concat(cli)); if (p) r.parecida = p.nombre; }
    if (r.cerrada) r.problema = 'Está cerrada. Reábrela primero o quítala de este correo.';
    else if (l && !l.filas.length) r.problema = l.problemas.length ? 'La columna «RUT» no trae números de RUT. Revisa que cada título esté sobre su dato.' : 'No se encontró ninguna fila con RUT.';
    else if (l && !l.cabecera) r.problema = 'No se reconocen los títulos. Tienen que estar RUT, nombre, contrato, centro y cargo.';
    else if (l && l.filas.length > MAX_FILAS) r.problema = 'Trae demasiadas filas.';
    else if (l) {
      const act = e ? vivas_(db, 'MT_FILAS').filter((f) => f.empresa_id === e.empresa_id) : [];
      r.puede_reemplazar = !!e && intacta_(db, e.empresa_id); r.reemplaza = r.puede_reemplazar && x.modo === 'REEMPLAZAR';
      if (x.modo === 'REEMPLAZAR' && !r.puede_reemplazar) r.problema = 'Ya empezaron a revisarla: solo se pueden sumar filas.';
      const claves = new Set(r.reemplaza ? [] : act.map((f) => clave_(json_(f.planilla, {}))));
      l.filas.forEach((p) => { const q = clave_(p); if (claves.has(q)) r.ya_cargadas += 1; else { claves.add(q); r.nuevas += 1; } });
      r.leidas = l.filas.length; r.avisos = revisar_(l.filas, l.sinRut); r.faltan = l.faltan; r.actuales = act.length; r.quedan = (r.reemplaza ? 0 : act.length) + r.nuevas;
    }
    plan.push({ r, e, c, x, l });
  }
  const mal = plan.filter((p) => p.r.problema);
  if (!v_(data.confirmar)) return { vista_previa: true, empresas: plan.map((p) => p.r), filas: plan.reduce((n, p) => n + p.r.nuevas, 0), sin_archivo: plan.filter((p) => !p.l).length, con_problemas: mal.length };
  if (mal.length) return invalido_(mal[0].r.nombre + ': ' + mal[0].r.problema);
  return todoONada_(db, (ok) => {
    const id = lote ? lote.lote_id : id_('ml'), lista = lote ? json_(lote.empresas, []) : [];
    plan.forEach(({ r, e, c, x, l }) => {
      const emp = e || nuevaEmpresa_(db, a, { nombre: r.nombre, cliente_id: c ? c.cliente_id : '', rut: (c && c.rut) || '', responsable_email: '', lote_id: id }), cambio = { lote_id: id, actualizado_en: ahora_(), actualizado_por: a.email };
      if (l) {
        if (r.reemplaza) { vivas_(db, 'MT_FILAS').filter((f) => f.empresa_id === emp.empresa_id).forEach((f) => actualizarFilaPorId_(db, 'MT_FILAS', 'fila_id', f.fila_id, { activo: 'FALSE', actualizado_en: ahora_() })); hist_(db, a, emp.empresa_id, '', 'PLANILLA', 'Se reemplazaron ' + r.actuales + ' filas que nadie había revisado'); }
        ok(cargarPlanilla(db, { empresa_id: emp.empresa_id, texto: x.texto, esperadas: r.quedan, confirmar: true }, contexto));
        Object.assign(cambio, { archivo: r.archivo, avisos: JSON.stringify({ sin_rut: l.sinRut }) });
      }
      actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', emp.empresa_id, cambio);
      hist_(db, a, emp.empresa_id, '', 'RECIBIDA', l ? (r.archivo || 'Pegada desde Excel') + ' · ' + r.leidas + ' filas' : 'Nombrada en el correo, sin archivo');
      const y = lista.find((z) => z.empresa_id === emp.empresa_id);
      if (!y) lista.push({ empresa_id: emp.empresa_id, archivo: r.archivo }); else if (l) y.archivo = r.archivo;
    });
    if (lote) actualizarFilaPorId_(db, 'MT_LOTES', 'lote_id', id, { empresas: JSON.stringify(lista), actualizado_en: ahora_() });
    else agregarFila_(db, 'MT_LOTES', Object.assign({ lote_id: id, numero: leer_(db, 'MT_LOTES').reduce((n, x) => Math.max(n, Number(x.numero) || 0), 0) + 1, empresas: JSON.stringify(lista), pedido_en: '', pedido_por: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email, actualizado_en: ahora_() }, d));
    return { ok: true, lote_id: id, empresas: plan.length, filas: plan.reduce((n, p) => n + p.r.nuevas, 0) };
  });
}
/** PEDIDO: ya se pidió lo que falta. RESUELTO: los avisos de una empresa ya no importan. QUITAR: una empresa que se anotó por error. */
function moverLote(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_(SUP_LOTE);
  data = data || {};
  const l = vivas_(db, 'MT_LOTES').find((x) => x.lote_id === data.lote_id);
  if (!l) return invalido_('Ese correo ya no está.');
  if (data.accion === 'PEDIDO') { actualizarFilaPorId_(db, 'MT_LOTES', 'lote_id', l.lote_id, { pedido_en: ahora_(), pedido_por: a.email, actualizado_en: ahora_() }); return { ok: true }; }
  const lista = json_(l.empresas, []), e = lista.some((x) => x.empresa_id === data.empresa_id) && empresaDe_(db, a, data.empresa_id);
  if (!e) return invalido_('Esa empresa no es de este correo.');
  return junto_(db, () => {
    if (data.accion === 'RESUELTO') { actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { avisos: JSON.stringify(Object.assign(json_(e.avisos, {}), { ok: true })) }); hist_(db, a, e.empresa_id, '', 'RECIBIDA', 'Avisos de la planilla resueltos'); return { ok: true }; }
    if (data.accion !== 'QUITAR') return invalido_('Esa acción no existe.');
    if (vivas_(db, 'MT_FILAS').some((f) => f.empresa_id === e.empresa_id)) return invalido_('Ya tiene trabajadores cargados: no se puede quitar.');
    actualizarFilaPorId_(db, 'MT_LOTES', 'lote_id', l.lote_id, { empresas: JSON.stringify(lista.filter((x) => x.empresa_id !== e.empresa_id)), actualizado_en: ahora_() });
    // Solo se borra la que nació con este correo; una que ya se controlaba antes sigue en su lugar.
    if (e.lote_id === l.lote_id && !e.responsable_email) actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { activo: 'FALSE', actualizado_en: ahora_(), actualizado_por: a.email });
    hist_(db, a, e.empresa_id, '', 'RECIBIDA', 'Quitada del correo'); return { ok: true };
  });
}
/** Reparte por cantidad de trabajadores: la empresa más grande a quien tiene menos pendiente. */
function reparto_(empresas, personas) {
  const carga = personas.map((p) => ({ email: p.email, n: p.pendientes }));
  return empresas.slice().sort((x, y) => y.total - x.total || x.nombre.localeCompare(y.nombre, 'es')).map((e) => { const m = carga.reduce((x, y) => (y.n < x.n ? y : x)); m.n += e.total; return { empresa_id: e.empresa_id, responsable_email: m.email }; });
}
function asignar(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('Las empresas las reparte la supervisión.');
  data = data || {};
  const todo = armar_(db).map((x) => x.empresa);
  if (v_(data.sugerir)) {
    const ps = vivas_(db, 'MT_ACCESO').filter((x) => x.rol === 'REVISOR').map((x) => { const email = correo_(x.usuario_email); return { email, pendientes: todo.filter((e) => e.responsable_email === email && e.estado !== 'CERRADA').reduce((n, e) => n + e.total - e.listas, 0) }; });
    if (!ps.length) return invalido_('Primero agrega en «Equipo» a quienes van a revisar.');
    return { plan: reparto_(todo.filter(porAsignar_), ps) };
  }
  const l = [].concat(data.asignaciones || []).filter((x) => x && x.empresa_id && x.responsable_email), plazo = Number(data.dias_limite === undefined || data.dias_limite === '' ? DIAS_LIMITE : data.dias_limite);
  if (!l.length) return invalido_('Elige quién revisa al menos una empresa.');
  if (!Number.isInteger(plazo) || plazo < 1 || plazo > 30) return invalido_('El plazo va de 1 a 30 días hábiles.');
  for (const x of l) {
    const e = todo.find((y) => y.empresa_id === x.empresa_id);
    if (!e) return invalido_('Hay una empresa que ya no está. Actualiza la página.');
    if (e.estado === 'CERRADA') return invalido_(e.nombre + ' está cerrada.');
    if (!e.total) return invalido_(e.nombre + ' todavía no tiene su archivo.');
    if (!esDelEquipo_(db, correo_(x.responsable_email))) return invalido_('Hay una persona que no está en el equipo.');
  }
  const fer = feriados_(db), dia = enHabil_(hoy_(), fer), limite = sumarHabiles_(dia, plazo, fer);
  junto_(db, () => l.forEach((x) => {
    const r = correo_(x.responsable_email);
    actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', x.empresa_id, { responsable_email: r, asignada: dia, limite, actualizado_en: ahora_(), actualizado_por: a.email });
    hist_(db, a, x.empresa_id, '', 'ASIGNADA', r + ' · ' + dia);
  }));
  return { ok: true, asignadas: l.length, asignada: dia, limite };
}

// --- Cruce con GDE (24-12-2026) ------------------------------------------------------------------------------
function otraVez_(p, g, obras) {
  const r = cruce_.evaluar_(p, g, { alias: obras, hoy: hoy_(), rutOk: rutOk_ });
  ['en', 'por_comprobar', 'aceptada'].forEach((k) => { if (g[k] !== undefined) r[k] = g[k]; });
  return r;
}
function dicho_(g) {
  if (g.r === 'NO_ESTA') return 'No está en GDE, ni por RUT ni por nombre.';
  if (g.r === 'FALTA_CONTRATO') return 'En GDE no está este contrato.';
  const f = (x) => (esFecha_(x) ? x.split('-').reverse().join('-') : x || 'vacío');
  return g.dif.map((d) => (DIF[d.id] || d.id) + ': GDE dice ' + f(d.gde) + '; la planilla, ' + f(d.excel) + '.').join(' ');
}
const DIF = { rut: 'RUT', nombre: 'Nombre', estado: 'Estado', fecha: 'Fecha de contrato', centro: 'Centro de costo', finiquito: 'Finiquito', causal: 'Causal', plazo: 'Fin de plazo', cargo: 'Cargo', sueldo: 'Sueldo' };
/** Lo que el cruce cambia en una fila. Lo que alguien ya está resolviendo no se toca: solo se actualiza el dato de GDE. */
function efecto_(f, r) {
  const g = Object.assign({}, r, { en: ahora_() }), c = { gde: g };
  if (f.estado === 'SIN_REVISAR') {
    c.est_gde = r.est_gde || ''; c.chk = r.chk || DATOS.reduce((o, [k]) => { o[k] = 'NA'; return o; }, {}); c.hallazgo = dicho_(r);
    if (r.basta) { c.estado = 'CORRECTO'; c.hallazgo = r.gde ? 'Coincide con el listado de GDE.' : 'Sin ingreso, y no está en GDE.'; g.aceptada = r.firma; return { tipo: 'lista', c }; }
    // Coincide solo en parte: lo que el listado no trae hay que mirarlo en la ficha.
    if (r.r === 'COINCIDE' && !r.avisos.length) Object.keys(c.chk).forEach((k) => { if (c.chk[k] === 'SIN_VER') delete c.chk[k]; });
    return { tipo: 'revisar', c };
  }
  const del = f.decision === 'DEVUELTA' && f.decision_por === 'CRUCE';
  if (r.r === 'COINCIDE' && lista_(f)) { if (del) { c.decision = ''; c.decision_obs = ''; } if (f.estado === 'CORRECTO') g.aceptada = r.firma; return { tipo: 'comprobada', c }; }
  // Distinto de lo que se dio por bueno, o hecho pero sin guardar en GDE: vuelve.
  if (lista_(f) && !(f.estado === 'CORRECTO' && f.gde && f.gde.aceptada === r.firma)) {
    if (f.estado === 'HECHO') g.por_comprobar = true;
    c.decision = 'DEVUELTA'; c.decision_por = 'CRUCE'; c.decision_en = ahora_();
    c.decision_obs = (f.estado === 'HECHO' ? 'El cruce muestra que el cambio no quedó en GDE. ' : 'Estaba lista, pero el cruce muestra algo distinto. ') + dicho_(r);
    return { tipo: 'devuelta', c };
  }
  if (f.gde && f.gde.aceptada) g.aceptada = f.gde.aceptada;
  return { tipo: 'igual', c };
}
function cruzarGde(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const e = empresaDe_(db, a, data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  if (e.cerrada_en) return invalido_(CERRADA);
  const filas = vivas_(db, 'MT_FILAS').filter((x) => x.empresa_id === e.empresa_id).map((x) => Object.assign(filaDe_(x, [], {}, hoy_()), { decision_por: x.decision_por || '' })).sort((x, y) => x.orden - y.orden);
  if (!filas.length) return invalido_('Primero carga la planilla de la empresa.');
  const l = cruce_.leerListado_(data.texto);
  if (!l.cabecera) return invalido_('No se reconocieron los títulos. El listado tiene que traer al menos RUT y Estado, con sus títulos.');
  if (!l.cols.includes('est')) return invalido_('El listado no trae la columna Estado: sin ella no se sabe quién está activo.');
  if (!l.contratos.length) return invalido_('No se encontró ninguna persona con RUT en el listado.');
  if (l.contratos.length > 20000) return invalido_('El listado es demasiado grande.');
  const obras = json_(e.obras, []), q = cruce_.cruzar_(filas, l.contratos, { cols: l.cols, alias: obras, hoy: hoy_(), rutOk: rutOk_ });
  // Con el listado de otra empresa, todos quedarían como «No está».
  if (!q.resumen.encontrados && !q.resumen.por_nombre) return invalido_('Ninguna persona de la planilla está en ese listado. Revisa que sea el de ' + e.nombre + '.');
  const ef = filas.map((f) => ({ f, e: efecto_(f, q.filas[f.fila_id]) })), cuenta = (t) => ef.filter((x) => x.e.tipo === t).length;
  const abiertos = q.sobran.filter((x) => x.abierto), totalGde = Math.min(99999, Number(String(data.total_gde || '').replace(/\D/g, '')) || 0);
  const res = Object.assign({}, q.resumen, { listas: cuenta('lista'), revisar: cuenta('revisar'), devueltas: cuenta('devuelta'), comprobadas: cuenta('comprobada'), cols: l.cols, faltan: l.faltan, problemas: l.problemas.length, total_gde: totalGde });
  if (!v_(data.confirmar)) {
    return { vista_previa: true, resumen: res, problemas: l.problemas, columnas: l.columnas, faltan: l.faltan, centros: q.centros, ajeno: q.resumen.encontrados * 2 < q.resumen.ruts,
      sobran: abiertos.map((x) => ({ nombre: x.nombre, rut: x.rut + '-' + x.dv, est: cruce_.nombreEst_(x.est) || 'Sin estado' })),
      filas: ef.map(({ f, e: y }) => ({ nombre: f.nombre, r: q.filas[f.fila_id].r, tipo: y.tipo, dicho: q.filas[f.fila_id].r === 'COINCIDE' ? '' : dicho_(q.filas[f.fila_id]) })).filter((x) => x.r !== 'COINCIDE') };
  }
  const ahora = ahora_();
  return junto_(db, () => {
    ef.forEach(({ f, e: y }) => {
      const c = Object.assign({}, y.c, { version: f.version + 1, actualizado_en: ahora });
      if (y.tipo === 'lista') { c.revisado_por = a.email; c.revisado_en = ahora; }
      ['gde', 'chk'].forEach((k) => { if (c[k]) c[k] = JSON.stringify(c[k]); });
      actualizarFilaPorId_(db, 'MT_FILAS', 'fila_id', f.fila_id, c);
      if (y.tipo === 'devuelta') hist_(db, a, e.empresa_id, f.fila_id, 'DEVUELTA', c.decision_obs);
    });
    // Los activos que no vienen en la planilla. Uno ya anotado se actualiza; uno que ya no sobra se quita si nadie preguntó por él.
    const est = vivas_(db, 'MT_FUERA').filter((x) => x.empresa_id === e.empresa_id), vistos = new Set();
    let nuevos = 0;
    abiertos.forEach((x) => {
      const rut = x.rut + '-' + x.dv, mio = est.find((y) => !vistos.has(y.fuera_id) && y.rut === rut && norm_(y.nombre) === norm_(x.nombre || rut)) || est.find((y) => !vistos.has(y.fuera_id) && y.rut === rut && !json_(y.gde, null));
      const d = { centro: texto_(x.centro, 160), est_gde: cruce_.nombreEst_(x.est) || 'Sin estado', gde: JSON.stringify(Object.assign({}, x, { en: ahora })) };
      if (mio) { vistos.add(mio.fuera_id); actualizarFilaPorId_(db, 'MT_FUERA', 'fuera_id', mio.fuera_id, d); return; }
      nuevos += 1;
      agregarFila_(db, 'MT_FUERA', Object.assign({ fuera_id: id_('mu'), empresa_id: e.empresa_id, rut, nombre: texto_(x.nombre, 160) || rut, observacion: x.rutMalo ? 'El RUT que figura en GDE no es válido.' : '', estado: 'POR_INFORMAR', resultado: '', activo: 'TRUE', creado_en: ahora, creado_por: a.email }, d));
    });
    est.filter((y) => !vistos.has(y.fuera_id) && json_(y.gde, null) && (y.estado || 'POR_INFORMAR') === 'POR_INFORMAR').forEach((y) => { vistos.add(y.fuera_id); actualizarFilaPorId_(db, 'MT_FUERA', 'fuera_id', y.fuera_id, { activo: 'FALSE' }); hist_(db, a, e.empresa_id, '', 'FUERA', y.nombre + ' · ya no sobra según el cruce'); });
    const quedan = vivas_(db, 'MT_FUERA').some((y) => y.empresa_id === e.empresa_id);
    res.sobran_nuevos = nuevos; res.centros = q.centros;
    actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { cruce_en: ahora, cruce_por: a.email, cruce: JSON.stringify(res), listado: quedan ? 'ENTREGADO' : 'NO_HAY', actualizado_en: ahora, actualizado_por: a.email });
    hist_(db, a, e.empresa_id, '', 'CRUCE', res.coinciden + ' coinciden · ' + (res.filas - res.coinciden) + ' con diferencias · ' + res.sobran_abiertos + ' fuera de la planilla' + (res.devueltas ? ' · ' + res.devueltas + ' vuelven' : ''));
    aplicarSolas_(db, a, e.empresa_id);
    return { ok: true, resumen: res };
  });
}
/** «Es la misma obra»: se guarda la equivalencia y se vuelve a comparar con lo que ya se trajo de GDE. */
function mismaObra_(db, a, e, d) {
  if (!a.sup) return prohibido_('Eso lo decide la supervisión.');
  if (e.cerrada_en) return invalido_(CERRADA);
  const x = texto_((d || {}).excel, 160), y = texto_((d || {}).gde, 160), quitar = v_((d || {}).quitar);
  if (!norm_(x) || !norm_(y)) return invalido_('Faltan los dos nombres de la obra.');
  const igual = (o) => norm_(o[0]) === norm_(x) && norm_(o[1]) === norm_(y), antes = json_(e.obras, []);
  if (!quitar && antes.some(igual)) return { ok: true, listas: 0 };
  const obras = quitar ? antes.filter((o) => !igual(o)) : antes.concat([[x, y]]);
  return junto_(db, () => {
    let listas = 0;
    actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { obras: JSON.stringify(obras), actualizado_en: ahora_(), actualizado_por: a.email });
    vivas_(db, 'MT_FILAS').filter((f) => f.empresa_id === e.empresa_id && json_(f.gde, null)).forEach((z) => {
      const f = filaDe_(z, [], {}, hoy_()), r = otraVez_(f.planilla, f.gde, obras);
      if (r.firma === f.gde.firma) return;
      const c = { version: f.version + 1, actualizado_en: ahora_() };
      if (f.estado === 'SIN_REVISAR') { const q = efecto_(f, r); q.c.gde.en = f.gde.en; Object.assign(c, q.c); if (q.tipo === 'lista') { listas += 1; c.revisado_por = a.email; c.revisado_en = ahora_(); } }
      else { c.gde = r; if (r.chk && !lista_(f)) c.chk = r.chk; }
      ['gde', 'chk'].forEach((k) => { if (c[k]) c[k] = JSON.stringify(c[k]); });
      actualizarFilaPorId_(db, 'MT_FILAS', 'fila_id', f.fila_id, c);
    });
    hist_(db, a, e.empresa_id, '', 'EMPRESA', x + (quitar ? ' ya no es la misma obra que ' : ' es la misma obra que ') + y);
    return { ok: true, listas };
  });
}

// --- Trabajadores ------------------------------------------------------------------------------------------
function filaMia_(db, a, id) {
  const x = vivas_(db, 'MT_FILAS').find((y) => y.fila_id === id);
  const e = x && empresaDe_(db, a, x.empresa_id);
  return e ? { x, e } : null;
}
function consultasDe_(db, empresaId) { const hoy = hoy_(), fer = feriados_(db); return vivas_(db, 'MT_CONSULTAS').filter((c) => c.empresa_id === empresaId).map((c) => consultaDe_(c, hoy, fer)); }

/** Los datos provisorios que llegan de la pantalla, limpios. null: falta decir qué cargo se puso. */
function provisorios_(l) {
  const r = PROV.map(([k, , def]) => { const x = [].concat(l || []).find((y) => y && y.k === k); return x ? { k, v: texto_(x.v, 120) || def } : null; }).filter(Boolean);
  return r.some((x) => !x.v) ? null : r;
}
function guardarFila(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const m = filaMia_(db, a, data.fila_id);
  if (!m) return prohibido_('Esa persona no está entre las tuyas.');
  if (m.e.cerrada_en) return invalido_(CERRADA);
  const cs = consultasDe_(db, m.e.empresa_id);
  const v = filaDe_(m.x, cs, {}, hoy_());
  if (Number(data.version) !== v.version) return invalido_('Otra persona guardó cambios en esta ficha. Ciérrala y vuelve a abrirla para no perder nada.');
  const c = {}, notas = [];
  if (data.est_gde !== undefined) { if (data.est_gde && !vale_(EST_GDE, data.est_gde)) return invalido_('Ese estado en GDE no existe.'); c.est_gde = data.est_gde; }
  const est = c.est_gde !== undefined ? c.est_gde : v.est_gde;
  if (data.chk !== undefined) {
    const chk = {};
    for (const [k] of DATOS) { const y = (data.chk || {})[k]; if (y && !vale_(CHK, y)) return invalido_('Esa marca no existe.'); if (y) chk[k] = y; }
    // «No viene en el listado» lo pone el cruce; a mano hay que comparar.
    if (DATOS.some(([k]) => chk[k] === 'SIN_VER' && v.chk[k] !== 'SIN_VER')) return invalido_('Ese dato hay que mirarlo en la ficha.');
    c.chk = chk;
  }
  // No hay ficha que comparar: los 8 datos no aplican.
  if (est === 'NO_ESTA' || est === 'FALTA_CONTRATO') c.chk = DATOS.reduce((o, [k]) => { o[k] = 'NA'; return o; }, {});
  for (const [k, max] of [['hallazgo', 2000], ['hacer', 2000], ['hecho', 2000], ['quien', 60]]) if (data[k] !== undefined) c[k] = texto_(data[k], max);
  if (data.prioridad !== undefined) { if (data.prioridad && !vale_(PRIORIDADES, data.prioridad)) return invalido_('Esa prioridad no existe.'); c.prioridad = data.prioridad; }
  if (data.gestion_en !== undefined) { if (data.gestion_en && (!esFecha_(data.gestion_en) || data.gestion_en > hoy_())) return invalido_('La fecha de la gestión no puede ser futura.'); c.gestion_en = data.gestion_en; }
  if (data.gestiones !== undefined) {
    const g = [...new Set([].concat(data.gestiones || []))];
    if (g.some((x) => !vale_(GESTIONES, x))) return invalido_('Esa gestión no existe.');
    c.gestiones = g;
    // Si aparece una gestión delicada que no estaba autorizada, hay que pedir permiso otra vez.
    const antes = delicadas_(v.gestiones).map((x) => x[0]), ahora = delicadas_(g).map((x) => x[0]);
    if (ahora.some((x) => antes.indexOf(x) === -1) || !ahora.length) { c.aut = ''; c.aut_por = ''; c.aut_en = ''; }
  }
  if (data.planilla !== undefined) {
    const p = Object.assign({}, v.planilla), n = data.planilla || {};
    for (const [k, et] of CAMPOS) {
      if (n[k] === undefined) continue;
      let y = texto_(n[k], 160);
      if (k === 'con' || k === 'fin' || k === 'fq') { const f = fechaChile_(y); if (f.mala) return invalido_('Revisa ' + et.toLowerCase() + ': dd-mm-aaaa.'); y = f.v; }
      if (k === 'su') y = y.replace(/\D/g, '');
      if (k === 'rut') y = y.replace(/\D/g, '');
      if (k === 'dv') y = y.toUpperCase();
      if (y !== (p[k] || '')) { notas.push(et + ' de la planilla: ' + (p[k] || '—') + ' → ' + (y || '—')); p[k] = y; }
    }
    if (notas.length) { if (!rutOk_(p.rut, p.dv) && (n.rut !== undefined || n.dv !== undefined) && (p.rut !== v.planilla.rut || p.dv !== v.planilla.dv)) return invalido_('Ese RUT no es válido.'); c.planilla = p; }
  }
  if (data.estado !== undefined) { if (!vale_(ESTADOS, data.estado)) return invalido_('Ese estado no existe.'); c.estado = data.estado; }
  if (data.prov !== undefined) { const pr = provisorios_(data.prov); if (!pr) return invalido_('Escribe qué cargo pusiste provisorio.'); c.prov = pr; }
  const f = Object.assign({}, v, c);
  const suyas = cs.filter((x) => x.filas.indexOf(v.fila_id) !== -1);
  f.falta = falta_(f, suyas);
  if ((f.estado === 'HECHO' || f.estado === 'CORRECTO') && f.falta.length) return invalido_('Para marcar «' + nombreDe_(ESTADOS, f.estado) + '» falta: ' + f.falta.join(', ') + '.');
  // Una duda abierta no se tapa marcando la fila como lista.
  if (lista_(f) && !lista_(v) && sinResponder_(suyas).length) return invalido_('Tiene una pregunta sin responder. Espera la respuesta o anúlala en «Consultas».');
  if (f.estado === 'ESPERANDO' && !suyas.some((x) => x.estado === 'ENVIADA')) return invalido_('«Esperando respuesta» se marca solo al enviar la consulta.');
  // Pide autorización apenas la gestión delicada queda clara.
  if (f.estado === 'POR_HACER' && !f.falta.length && delicadas_(f.gestiones).length && !f.aut) { c.aut = 'PEDIDA'; notas.push('Pide autorización: ' + delicadas_(f.gestiones).map((x) => x[1]).join(', ')); }
  if (v.aut === 'RECHAZADA' && c.aut === undefined && f.estado === 'POR_HACER' && delicadas_(f.gestiones).length && ['hallazgo', 'hacer'].some((k) => c[k] !== undefined && c[k] !== v[k])) { c.aut = 'PEDIDA'; notas.push('Vuelve a pedir autorización'); }
  // Si se corrigió la planilla, la comparación con lo que ya se trajo de GDE se rehace. Lo hecho queda por comprobar.
  const vuelve = f.estado !== v.estado || (v.decision === 'DEVUELTA' && data.estado !== undefined);
  if (v.gde && (c.planilla || (vuelve && (lista_(f) || lista_(v))))) {
    const g = c.planilla ? otraVez_(c.planilla, v.gde, json_(m.e.obras, [])) : Object.assign({}, v.gde);
    if (vuelve || c.planilla) g.por_comprobar = f.estado === 'HECHO';
    if (f.estado === 'CORRECTO') g.aceptada = g.firma; else delete g.aceptada;
    c.gde = g;
    if (c.planilla && data.chk === undefined && g.chk && !lista_(f)) c.chk = g.chk;
  }
  const iguales = (k) => JSON.stringify(c[k]) === JSON.stringify(v[k]);
  const cambiados = Object.keys(c).filter((k) => !iguales(k));
  if (!cambiados.length) return { ok: true, version: v.version };
  // Lo aprobado o devuelto vale para lo que se vio: si cambia, se vuelve a mirar.
  if (v.decision && !a.sup) { c.decision = ''; if (v.decision === 'APROBADA') notas.push('Cambió después de aprobada'); }
  const guardar = Object.assign({}, c, { version: v.version + 1, actualizado_en: ahora_() });
  if (c.estado !== 'SIN_REVISAR' && f.estado !== 'SIN_REVISAR' && !a.sup) { guardar.revisado_por = a.email; guardar.revisado_en = ahora_(); }
  else if (a.sup && !v.revisado_por) { guardar.revisado_por = a.email; guardar.revisado_en = ahora_(); }
  for (const k of ['chk', 'gestiones', 'planilla', 'gde', 'prov']) if (guardar[k] !== undefined) guardar[k] = JSON.stringify(guardar[k]);
  actualizarFilaPorId_(db, 'MT_FILAS', 'fila_id', v.fila_id, guardar);
  if (f.estado !== v.estado) notas.unshift(nombreDe_(ESTADOS, v.estado) + ' → ' + nombreDe_(ESTADOS, f.estado));
  if (c.hecho && c.hecho !== v.hecho) notas.push('Se hizo: ' + c.hecho);
  if (!notas.length) notas.push('Actualizó ' + cambiados.filter((k) => k !== 'decision' && k !== 'gde').map((k) => ({ est_gde: 'estado en GDE', chk: 'los datos comparados', hallazgo: 'qué se encontró', hacer: 'qué hacer', quien: 'quién resuelve', prioridad: 'la prioridad', gestiones: 'las gestiones', gestion_en: 'la fecha', prov: 'el dato provisorio' })[k] || k).join(', '));
  hist_(db, a, m.e.empresa_id, v.fila_id, 'FILA', notas.join(' · '));
  if (lista_(f)) aplicarSolas_(db, a, m.e.empresa_id);
  return { ok: true, version: v.version + 1, falta: f.falta, aut: c.aut !== undefined ? c.aut : v.aut };
}
function decidirFila(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('Eso lo decide la supervisión.');
  data = data || {};
  const m = filaMia_(db, a, data.fila_id);
  if (!m) return invalido_('Esa persona ya no está.');
  if (m.e.cerrada_en) return invalido_(CERRADA);
  const f = filaDe_(m.x, consultasDe_(db, m.e.empresa_id), {}, hoy_()), obs = texto_(data.observacion, 1000), ahora = ahora_();
  if (data.version !== undefined && Number(data.version) !== f.version) return invalido_('La ficha cambió mientras la mirabas. Vuelve a abrirla.');
  let c;
  if (data.accion === 'AUTORIZAR' || data.accion === 'RECHAZAR') {
    if (!delicadas_(f.gestiones).length) return invalido_('Esta gestión no necesita autorización.');
    if (data.accion === 'RECHAZAR' && !obs) return invalido_('Escribe por qué no se autoriza.');
    c = { aut: data.accion === 'AUTORIZAR' ? 'AUTORIZADA' : 'RECHAZADA', aut_por: a.email, aut_en: ahora, decision_obs: obs };
  } else if (data.accion === 'APROBAR') {
    if (f.estado !== 'HECHO' && f.estado !== 'CORRECTO') return invalido_('Se aprueba cuando está «Hecho» o «Correcto».');
    if (f.falta.length) return invalido_('El registro está incompleto: ' + f.falta.join(', ') + '.');
    c = { decision: 'APROBADA', decision_obs: obs, decision_por: a.email, decision_en: ahora };
  } else if (data.accion === 'DEVOLVER') {
    if (!obs) return invalido_('Escribe qué hay que corregir.');
    c = { decision: 'DEVUELTA', decision_obs: obs, decision_por: a.email, decision_en: ahora };
  } else if (data.accion === 'QUITAR') {
    if (!obs) return invalido_('Escribe por qué se quita.');
    c = { activo: 'FALSE' };
    // La supervisión decidió que esa fila no va: el total esperado baja con ella.
    const esperadas = Number(m.e.filas_planilla) || 0;
    if (esperadas) actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', m.e.empresa_id, { filas_planilla: esperadas - 1 });
  } else return invalido_('Esa acción no existe.');
  actualizarFilaPorId_(db, 'MT_FILAS', 'fila_id', f.fila_id, Object.assign(c, { version: f.version + 1, actualizado_en: ahora }));
  hist_(db, a, m.e.empresa_id, f.fila_id, { AUTORIZAR: 'AUTORIZADA', RECHAZAR: 'RECHAZADA', APROBAR: 'APROBADA', DEVOLVER: 'DEVUELTA', QUITAR: 'QUITADA' }[data.accion], (data.accion === 'QUITAR' ? f.nombre + ' · ' : '') + obs);
  return { ok: true };
}

// --- Consultas ------------------------------------------------------------------------------------------------
function guardarConsulta(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const actual = data.consulta_id ? vivas_(db, 'MT_CONSULTAS').find((x) => x.consulta_id === data.consulta_id) : null;
  if (data.consulta_id && !actual) return invalido_('Esa consulta ya no está.');
  const e = empresaDe_(db, a, actual ? actual.empresa_id : data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  if (e.cerrada_en) return invalido_(CERRADA);
  const c = {};
  if (data.asunto !== undefined || !actual) { c.asunto = texto_(data.asunto, 160); if (!c.asunto) return invalido_('Escribe el asunto.'); }
  if (data.texto !== undefined || !actual) { c.texto = texto_(data.texto, 4000); if (!c.texto) return invalido_('Escribe la pregunta.'); }
  if (data.prioridad !== undefined || !actual) c.prioridad = vale_(PRIORIDADES, data.prioridad) ? data.prioridad : 'MEDIA';
  if (data.motivo !== undefined || !actual) { if (data.motivo && !vale_(DUDAS, data.motivo)) return invalido_('Ese motivo no existe.'); c.motivo = data.motivo || ''; }
  const deEmpresa = new Set(vivas_(db, 'MT_FILAS').filter((f) => f.empresa_id === e.empresa_id).map((f) => f.fila_id));
  if (data.filas !== undefined || !actual) { const fs = [...new Set([].concat(data.filas || []))]; if (fs.some((x) => !deEmpresa.has(x))) return invalido_('Hay una persona que no es de esta empresa.'); c.filas = JSON.stringify(fs); }
  if (actual) {
    if (actual.estado !== 'POR_ENVIAR') return invalido_('Ya se envió: no se puede cambiar. Anúlala y crea otra.');
    actualizarFilaPorId_(db, 'MT_CONSULTAS', 'consulta_id', actual.consulta_id, c);
    hist_(db, a, e.empresa_id, '', 'CONSULTA', 'C-' + String(actual.numero).padStart(3, '0') + ' editada');
    return { ok: true, consulta_id: actual.consulta_id };
  }
  const numero = leer_(db, 'MT_CONSULTAS').reduce((n, x) => Math.max(n, Number(x.numero) || 0), 0) + 1;
  const fila = Object.assign({ consulta_id: id_('mc'), numero, empresa_id: e.empresa_id, personas: '', interna: v_(data.interna) ? 'TRUE' : 'FALSE', estado: 'POR_ENVIAR', enviada_por: '', enviada_en: '', insistida_en: '', respuesta: '', respondida_en: '', cerrada_en: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email }, c);
  agregarFila_(db, 'MT_CONSULTAS', fila);
  hist_(db, a, e.empresa_id, '', 'CONSULTA', 'C-' + String(numero).padStart(3, '0') + ' · ' + c.asunto);
  return { ok: true, consulta_id: fila.consulta_id, numero };
}
/** Enviar, insistir, responder, aplicar o anular. Mueve solas las filas que dependen de la respuesta. */
const CANAL = 'Las preguntas las envía y las responde la supervisión.';
// yaRespondida: lo pasa solo preguntarFila, al reutilizar una respuesta; el router nunca.
function moverConsulta(db, data, contexto, yaRespondida) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  if (!a.sup && !yaRespondida && ['ENVIAR', 'INSISTIR', 'RESPONDER'].includes(data.accion)) return prohibido_(CANAL);
  const x = vivas_(db, 'MT_CONSULTAS').find((y) => y.consulta_id === data.consulta_id);
  const e = x && empresaDe_(db, a, x.empresa_id);
  if (!e) return prohibido_('Esa consulta no está entre las tuyas.');
  if (e.cerrada_en) return invalido_(CERRADA);
  const est = x.estado || 'POR_ENVIAR', ahora = ahora_(), num = 'C-' + String(x.numero).padStart(3, '0');
  let c, txt;
  if (data.accion === 'ENVIAR') { if (est !== 'POR_ENVIAR') return invalido_('Ya se había enviado.'); c = { estado: 'ENVIADA', enviada_por: a.email, enviada_en: ahora }; txt = 'enviada'; }
  else if (data.accion === 'INSISTIR') { if (est !== 'ENVIADA') return invalido_('No está esperando respuesta.'); c = { insistida_en: ahora }; txt = 'se insistió'; }
  else if (data.accion === 'RESPONDER') {
    if (est !== 'ENVIADA' && est !== 'POR_ENVIAR') return invalido_('Ya tiene respuesta.');
    const r = texto_(data.respuesta, 4000); if (!r) return invalido_('Copia la respuesta.');
    c = { estado: 'RESPONDIDA', respuesta: r, respondida_en: ahora }; txt = 'respondida';
    // Solo la supervisión convierte su respuesta en regla: la verá todo el equipo.
    if (v_(data.regla)) { if (!a.sup || !v_(x.interna)) return invalido_('Solo la supervisión puede dejar su respuesta como regla.'); if (!x.motivo || x.motivo === 'OTRO') return invalido_('Una regla necesita un motivo.'); c.regla = 'TRUE'; txt += ' y queda como regla'; }
  } else if (data.accion === 'APLICAR') { if (est !== 'RESPONDIDA') return invalido_('Primero registra la respuesta.'); c = { estado: 'APLICADA', cerrada_en: ahora }; txt = 'aplicada en GDE'; }
  else if (data.accion === 'ANULAR') { if (est === 'APLICADA' || est === 'ANULADA') return invalido_('Ya está terminada.'); c = { estado: 'ANULADA', cerrada_en: ahora }; txt = 'anulada'; }
  else return invalido_('Esa acción no existe.');
  let movidas = 0;
  junto_(db, () => {
    actualizarFilaPorId_(db, 'MT_CONSULTAS', 'consulta_id', x.consulta_id, c);
    hist_(db, a, e.empresa_id, '', 'CONSULTA', num + ' ' + txt);
    const ids = new Set(json_(x.filas, []));
    const otras = consultasDe_(db, e.empresa_id);
    vivas_(db, 'MT_FILAS').filter((f) => ids.has(f.fila_id)).forEach((f) => {
      const suyas = otras.filter((q) => q.filas.indexOf(f.fila_id) !== -1);
      const porEnviar = suyas.some((q) => q.estado === 'POR_ENVIAR'), enviada = suyas.some((q) => q.estado === 'ENVIADA'), respondida = suyas.some((q) => q.estado === 'RESPONDIDA');
      let nuevo = '';
      if (f.estado === 'POR_CONSULTAR' && !porEnviar) nuevo = enviada ? 'ESPERANDO' : respondida ? 'POR_HACER' : '';
      else if (f.estado === 'ESPERANDO' && !enviada) nuevo = porEnviar ? 'POR_CONSULTAR' : respondida ? 'POR_HACER' : 'POR_CONSULTAR';
      if (!nuevo) return;
      movidas += 1;
      // Con la respuesta en la mano se decide de nuevo: lo elegido o autorizado antes ya no vale.
      actualizarFilaPorId_(db, 'MT_FILAS', 'fila_id', f.fila_id, Object.assign({ estado: nuevo, version: (Number(f.version) || 1) + 1, actualizado_en: ahora }, nuevo === 'POR_HACER' ? { gestiones: '[]', aut: '', aut_por: '', aut_en: '' } : {}));
      hist_(db, a, e.empresa_id, f.fila_id, 'FILA', nombreDe_(ESTADOS, f.estado) + ' → ' + nombreDe_(ESTADOS, nuevo) + ' (' + num + ' ' + txt + ')');
    });
  });
  return { ok: true, movidas };
}

// --- Los pasos del flujo: cada uno es una sola acción, completa o nada (22-12-2026) ------------------------------
function todoONada_(db, fn) {
  const ok = (r) => { if (r && (r._validationError || r._forbidden)) { const err = new Error('paso'); err.paso = r; throw err; } return r; };
  try { return junto_(db, () => fn(ok)); } catch (err) { if (err.paso) return err.paso; throw err; }
}
/** Un correo por empresa: anota de una vez todas las preguntas y las personas fuera de planilla que iban en él. */
function enviarCorreo(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_(CANAL);
  data = data || {};
  const e = empresaDe_(db, a, data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  if (e.cerrada_en) return invalido_(CERRADA);
  const insistir = data.accion === 'INSISTIR', ids = [...new Set([].concat(data.consultas || []))], us = insistir ? [] : [...new Set([].concat(data.fuera || []))];
  if (!ids.length && !us.length) return invalido_('Elige al menos una pregunta.');
  const cs = consultasDe_(db, e.empresa_id), fs = vivas_(db, 'MT_FUERA').filter((x) => x.empresa_id === e.empresa_id);
  if (ids.some((i) => !cs.some((c) => c.consulta_id === i && !c.interna)) || us.some((i) => !fs.some((x) => x.fuera_id === i))) return invalido_('Hay una pregunta que no es de esta empresa.');
  return todoONada_(db, (ok) => {
    ids.forEach((i) => ok(moverConsulta(db, { consulta_id: i, accion: insistir ? 'INSISTIR' : 'ENVIAR' }, contexto)));
    us.forEach((i) => ok(guardarFuera(db, { fuera_id: i, estado: 'INFORMADA' }, contexto)));
    if (us.length && !e.listado) ok(guardarEmpresa(db, { empresa_id: e.empresa_id, listado: 'ENTREGADO' }, contexto));
    return { ok: true, preguntas: ids.length, fuera: us.length };
  });
}
/** Llegó la respuesta: se copia lo que contestaron a cada pregunta; lo que no contestaron sigue esperando. */
function responderCorreo(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_(CANAL);
  data = data || {};
  const e = empresaDe_(db, a, data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  const con = (l) => [].concat(l || []).filter((x) => x && texto_(x.texto, 4000)), cs = con(data.respuestas), fs = con(data.fuera);
  if (!cs.length && !fs.length) return invalido_('Copia al menos una respuesta.');
  const mias = consultasDe_(db, e.empresa_id), fuera = vivas_(db, 'MT_FUERA').filter((x) => x.empresa_id === e.empresa_id);
  if (cs.some((x) => !mias.some((c) => c.consulta_id === x.id)) || fs.some((x) => !fuera.some((c) => c.fuera_id === x.id))) return invalido_('Hay una respuesta que no es de esta empresa.');
  return todoONada_(db, (ok) => {
    let movidas = 0;
    cs.forEach((x) => { movidas += ok(moverConsulta(db, { consulta_id: x.id, accion: 'RESPONDER', respuesta: x.texto }, contexto)).movidas; });
    fs.forEach((x) => ok(guardarFuera(db, { fuera_id: x.id, estado: 'RESUELTA', resultado: x.texto }, contexto)));
    return { ok: true, respuestas: cs.length + fs.length, movidas };
  });
}
/** El correo a Administración: las preguntas de varias empresas a la vez. Todo o nada. */
function deVarias_(db, grupos, contexto, fn) {
  return todoONada_(db, (ok) => { const t = { ok: true, empresas: 0, preguntas: 0, fuera: 0, respuestas: 0, movidas: 0 };
    grupos.forEach((g) => { const r = ok(fn(db, g, contexto)); t.empresas += 1; ['preguntas', 'fuera', 'respuestas', 'movidas'].forEach((k) => { t[k] += r[k] || 0; }); }); return t; });
}
/** Junta por empresa lo que viene suelto; null si algo no existe. */
function porEmpresa_(db, consultas, fuera, id) {
  const C = vivas_(db, 'MT_CONSULTAS'), U = vivas_(db, 'MT_FUERA'), g = {}; let falta = false;
  const mete = (l, T, k, campo) => l.forEach((x) => { const y = T.find((z) => z[k] === id(x)); if (!y) { falta = true; return; } g[y.empresa_id] = g[y.empresa_id] || { empresa_id: y.empresa_id, consultas: [], fuera: [] }; g[y.empresa_id][campo].push(x); });
  mete(consultas, C, 'consulta_id', 'consultas'); mete(fuera, U, 'fuera_id', 'fuera');
  return falta ? null : Object.keys(g).map((k) => g[k]);
}
function enviarPreguntas(db, data, contexto) {
  if (!acceso_(db, contexto).sup) return prohibido_(CANAL);
  data = data || {};
  const g = porEmpresa_(db, [...new Set([].concat(data.consultas || []))], [...new Set([].concat(data.fuera || []))], (x) => x);
  if (!g) return invalido_('Hay una pregunta que ya no está. Actualiza la página.');
  if (!g.length) return invalido_('Elige al menos una pregunta.');
  return deVarias_(db, g.map((x) => Object.assign(x, { accion: data.accion === 'INSISTIR' ? 'INSISTIR' : 'ENVIAR' })), contexto, enviarCorreo);
}
function responderPreguntas(db, data, contexto) {
  if (!acceso_(db, contexto).sup) return prohibido_(CANAL);
  data = data || {};
  const con = (l) => [].concat(l || []).filter((x) => x && texto_(x.texto, 4000)), g = porEmpresa_(db, con(data.respuestas), con(data.fuera), (x) => x.id);
  if (!g) return invalido_('Hay una respuesta de una pregunta que ya no está. Actualiza la página.');
  if (!g.length) return invalido_('Copia al menos una respuesta.');
  return deVarias_(db, g.map((x) => ({ empresa_id: x.empresa_id, respuestas: x.consultas, fuera: x.fuera })), contexto, responderCorreo);
}
/** Falta un dato: crea la pregunta (a la empresa o, si es interna, a la supervisión) y deja a la persona esperando. */
function preguntarFila(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const m = filaMia_(db, a, data.fila_id);
  if (!m) return prohibido_('Esa persona no está entre las tuyas.');
  // «Me sirve esta respuesta»: queda la pregunta y, enseguida, lo que ya se había contestado.
  const usa = data.usar ? respuestas_(db, a, m.e.empresa_id).find((x) => x.consulta_id === data.usar) : null;
  if (data.usar && (!usa || usa.motivo !== data.motivo)) return invalido_('Esa respuesta ya no está disponible.');
  return todoONada_(db, (ok) => {
    const q = ok(guardarConsulta(db, { empresa_id: m.e.empresa_id, motivo: data.motivo, asunto: data.asunto, texto: data.texto, prioridad: data.prioridad || 'MEDIA', interna: usa ? usa.interna : data.interna, filas: [m.x.fila_id] }, contexto));
    const d = { fila_id: m.x.fila_id, version: data.version, estado: 'POR_CONSULTAR' };
    ['est_gde', 'chk', 'hallazgo', 'hacer'].forEach((k) => { if (data[k] !== undefined) d[k] = data[k]; });
    ok(guardarFila(db, d, contexto));
    if (usa) ok(moverConsulta(db, { consulta_id: q.consulta_id, accion: 'RESPONDER', respuesta: (usa.numero ? 'Igual que en ' + 'C-' + String(usa.numero).padStart(3, '0') : 'Regla de la supervisión') + ': ' + usa.respuesta }, contexto, true));
    return { ok: true, consulta_id: q.consulta_id, numero: q.numero };
  });
}
/** Ya se hizo en GDE. El estado que queda lo decide el sistema: si falta una respuesta, la persona no se da por lista. */
function terminarFila(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const m = filaMia_(db, a, data.fila_id);
  if (!m) return prohibido_('Esa persona no está entre las tuyas.');
  const cs = consultasDe_(db, m.e.empresa_id), f = filaDe_(m.x, cs, {}, hoy_());
  if (f.estado !== 'POR_HACER' || !f.gestiones.length) return invalido_('Primero decide qué hay que hacer en GDE.');
  if (delicadaPendiente_(f)) return invalido_('Todavía no está autorizada: no la hagas en GDE.');
  if (!v_(data.verificado)) return invalido_('Vuelve a abrir la ficha en GDE y confirma que quedó guardado.');
  const hecho = texto_(data.hecho, 900);
  if (!hecho) return invalido_('Escribe qué hiciste.');
  if (!data.gestion_en) return invalido_('Indica qué día lo hiciste.');
  const abiertas = cs.filter((c) => c.abierta && c.filas.indexOf(f.fila_id) !== -1), g = (k) => f.gestiones.indexOf(k) !== -1;
  const prov = provisorios_(data.prov);
  if (!prov) return invalido_('Escribe qué cargo pusiste provisorio.');
  if (prov.length && !g('INGRESAR') && !g('ACTIVAR')) return invalido_('Los datos provisorios son solo para ingresar a alguien.');
  const espera = prov.length || abiertas.some((c) => c.estado === 'POR_ENVIAR') ? 'POR_CONSULTAR' : abiertas.some((c) => c.estado === 'ENVIADA') ? 'ESPERANDO' : '';
  const porAplicar = !espera && abiertas.length > 0 && !v_(data.respuesta_aplicada);
  const d = { fila_id: f.fila_id, version: data.version, hecho: [f.hecho, hecho].filter(Boolean).join('\n'), gestion_en: data.gestion_en, est_gde: g('SIN_INGRESO') ? 'SIN_INGRESO' : g('FINIQUITAR') ? 'FINIQUITADO' : g('INGRESAR') || g('ACTIVAR') || g('FIRMA_INGRESO') ? 'ACTIVO' : f.est_gde };
  if (espera) d.estado = espera;
  else if (porAplicar) { d.estado = 'POR_HACER'; d.gestiones = []; }
  else {
    d.estado = 'HECHO'; d.prov = [];
    d.chk = {}; DATOS.forEach(([k]) => { const x = f.chk[k]; d.chk[k] = (x === 'NA' && !g('INGRESAR')) || x === 'SIN_VER' ? x : 'OK'; });
  }
  if (!prov.length) { const r = guardarFila(db, d, contexto); return r.ok ? { ok: true, estado: d.estado, por_aplicar: porAplicar } : r; }
  // Entró con un dato provisorio: no queda lista hasta que la empresa mande el real y se cambie en GDE.
  d.prov = prov; d.chk = {};
  const nom = prov.map((x) => nombreDe_(PROV, x.k)), y = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0]);
  DATOS.forEach(([k]) => { d.chk[k] = prov.some((x) => (x.k === 'cargo' ? 'cargo' : 'afp') === k) ? 'FALTA' : 'OK'; });
  return todoONada_(db, (ok) => {
    ok(guardarConsulta(db, { empresa_id: m.e.empresa_id, motivo: 'DATOS', prioridad: 'ALTA', filas: [f.fila_id], asunto: 'Dato definitivo: ' + y(nom.map((x) => (x === 'AFP' ? x : x.toLowerCase()))),
      texto: 'Ingresamos a ' + f.nombre + ' con datos provisorios, porque no venían en la planilla: ' + y(prov.map((x) => nombreDe_(PROV, x.k) + ' «' + x.v + '»')) + '. ¿Cuáles son los correctos?' }, contexto));
    ok(guardarFila(db, d, contexto));
    return { ok: true, estado: d.estado, provisorio: true };
  });
}
/** Una respuesta queda «Aplicada» sola cuando todas sus personas están listas. */
function aplicarSolas_(db, a, empresaId) {
  const listas = new Set(vivas_(db, 'MT_FILAS').filter((f) => f.empresa_id === empresaId && lista_(f)).map((f) => f.fila_id));
  consultasDe_(db, empresaId).filter((c) => c.estado === 'RESPONDIDA' && c.filas.length && c.filas.every((x) => listas.has(x))).forEach((c) => {
    actualizarFilaPorId_(db, 'MT_CONSULTAS', 'consulta_id', c.consulta_id, { estado: 'APLICADA', cerrada_en: ahora_() });
    hist_(db, a, empresaId, '', 'CONSULTA', 'C-' + String(c.numero).padStart(3, '0') + ' aplicada en GDE');
  });
}

// --- Fuera de planilla y cierre del día ---------------------------------------------------------------------------
function guardarFuera(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const actual = data.fuera_id ? vivas_(db, 'MT_FUERA').find((x) => x.fuera_id === data.fuera_id) : null;
  if (data.fuera_id && !actual) return invalido_('Ya no está en la lista.');
  const e = empresaDe_(db, a, actual ? actual.empresa_id : data.empresa_id);
  if (!e) return prohibido_(NO_ES);
  if (e.cerrada_en) return invalido_(CERRADA);
  if (actual && v_(data.borrar)) { actualizarFilaPorId_(db, 'MT_FUERA', 'fuera_id', actual.fuera_id, { activo: 'FALSE' }); hist_(db, a, e.empresa_id, '', 'FUERA', actual.nombre + ' · quitada'); return { ok: true }; }
  const c = {};
  for (const [k, max] of [['nombre', 160], ['centro', 160], ['est_gde', 60], ['observacion', 1000], ['resultado', 1000]]) if (data[k] !== undefined) c[k] = texto_(data[k], max);
  // GDE tiene fichas con RUT mal escrito y personas con dos fichas: se anotan igual, pero hay que confirmarlo.
  const asi = v_(data.aunque), PIDE = ' Si así figura en GDE, marca «Así figura en GDE» y guarda.';
  if (data.rut !== undefined) {
    const r = partirRut_(data.rut); if (!/^\d{5,9}$/.test(r.rut) || !r.dv) return invalido_('Escribe el RUT con su dígito verificador.');
    c.rut = r.rut + '-' + r.dv;
    if (!rutOk_(r.rut, r.dv) && !asi && !(actual && actual.rut === c.rut)) return invalido_('Ese RUT no es válido.' + PIDE);
  }
  if (data.estado !== undefined) { if (!vale_(FUERA, data.estado)) return invalido_('Ese estado no existe.'); if (data.estado === 'INFORMADA' && !a.sup && !(actual && actual.estado === 'INFORMADA')) return prohibido_(CANAL); c.estado = data.estado; }
  const f = Object.assign({ nombre: '', rut: '', resultado: '', estado: 'POR_INFORMAR' }, actual || {}, c);
  if (!f.nombre || !f.rut) return invalido_('Faltan el nombre y el RUT.');
  if (f.estado === 'RESUELTA' && !f.resultado) return invalido_('Escribe en qué quedó.');
  if (actual) actualizarFilaPorId_(db, 'MT_FUERA', 'fuera_id', actual.fuera_id, c);
  else {
    if (vivas_(db, 'MT_FUERA').some((x) => x.empresa_id === e.empresa_id && x.rut === f.rut) && !asi) return invalido_('Ese RUT ya está en la lista.' + PIDE);
    agregarFila_(db, 'MT_FUERA', Object.assign({ fuera_id: id_('mu'), empresa_id: e.empresa_id, centro: '', est_gde: '', observacion: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email }, f));
    if (e.listado === 'NO_HAY') actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', e.empresa_id, { listado: '' });
  }
  hist_(db, a, e.empresa_id, '', 'FUERA', f.nombre + ' · ' + nombreDe_(FUERA, f.estado));
  return { ok: true };
}
function guardarDia(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const t = texto_((data || {}).texto, 2000), hoy = hoy_();
  const x = leer_(db, 'MT_DIARIO').find((y) => y.fecha === hoy && correo_(y.usuario_email) === a.email);
  if (x) actualizarFilaPorId_(db, 'MT_DIARIO', 'diario_id', x.diario_id, { texto: t, actualizado_en: ahora_() });
  else if (t) agregarFila_(db, 'MT_DIARIO', { diario_id: id_('mi'), usuario_email: a.email, fecha: hoy, texto: t, actualizado_en: ahora_() });
  return { ok: true };
}

// --- Respaldo y carga inicial -----------------------------------------------------------------------------------------
function deGde_(g) { const c = (g && g.gde) || {}; return [c.rut ? c.rut + '-' + c.dv : '', c.con || '', c.cc || '', c.fq || c.fin || '', c.cau || '', g ? { COINCIDE: 'Coincide', DIFIERE: 'Difiere', NO_ESTA: 'No está', FALTA_CONTRATO: 'Falta este contrato' }[g.r] : '', g ? dia_(g.en) : '']; }
/** Una empresa o todas, para descargar en CSV. Solo la supervisión, y queda registrado. */
function exportar(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('El respaldo lo descarga la supervisión.');
  const id = (data || {}).empresa_id || '';
  const nombres = {}; leer_(db, 'MT_ACCESO').forEach((p) => { nombres[correo_(p.usuario_email)] = p.nombre; });
  const cab = ['Empresa', 'Responsable'].concat(CAMPOS.map((x) => x[1]), ['Estado en GDE', 'GDE: RUT', 'GDE: contrato', 'GDE: centro', 'GDE: término', 'GDE: causal', 'Resultado del cruce', 'Fecha del cruce'], DATOS.map((x) => x[1]), ['Qué se encontró', 'Qué hacer', 'Quién resuelve', 'Prioridad', 'Checklist', 'Dato provisorio', 'Estado', 'Falta', 'Consultas', 'Qué se hizo', 'Fecha gestión', 'Revisado por', 'Supervisión', 'Observación']);
  const filas = [];
  armar_(db, (e) => !id || e.empresa_id === id).forEach(({ empresa: e, filas: fs }) => fs.forEach((f) => filas.push([e.nombre, nombres[e.responsable_email] || e.responsable_email].concat(
    CAMPOS.map(([k]) => f.planilla[k] || ''), [nombreDe_(EST_GDE, f.est_gde)], deGde_(f.gde), DATOS.map(([k]) => nombreDe_(CHK, f.chk[k])),
    [f.hallazgo, f.hacer, f.quien, nombreDe_(PRIORIDADES, f.prioridad), nombreDe_(SEMAFORO, f.etapas.color), f.prov.map((x) => nombreDe_(PROV, x.k) + ': ' + x.v).join(', '), nombreDe_(ESTADOS, f.estado), f.falta.join(', '), f.consultas.map((c) => 'C-' + String(c.numero).padStart(3, '0')).join(', '), f.hecho, f.gestion_en, nombres[correo_(f.revisado_por)] || f.revisado_por, f.decision, f.decision_obs]))));
  hist_(db, a, id, '', 'RESPALDO', filas.length + ' filas');
  return { cabecera: cab, filas };
}
/** Carga inicial: lo ya revisado fuera de SIGSO, desde un archivo. Todo o nada, y nunca pisa una empresa existente. */
function importar(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.sup) return prohibido_('La carga la hace la supervisión.');
  data = data || {};
  const q = json_(data.paquete, null);
  if (!q || q.formato !== 'migracion-trabajadores/1' || !Array.isArray(q.empresas)) return invalido_('Ese archivo no es una carga de este módulo.');
  const quienes = [...new Set(q.empresas.map((e) => e.responsable))], mapa = data.responsables || {};
  const ya = vivas_(db, 'MT_EMPRESAS');
  const repetidas = q.empresas.filter((e) => ya.some((x) => norm_(x.nombre) === norm_(e.nombre) || (e.rut && soloRut_(x.rut) === soloRut_(e.rut)))).map((e) => e.nombre);
  const resumen = { responsables: quienes, repetidas, empresas: q.empresas.map((e) => ({ nombre: e.nombre, responsable: e.responsable, filas: (e.filas || []).length, consultas: (e.consultas || []).length, fuera: (e.fuera || []).length })) };
  if (!v_(data.confirmar)) return Object.assign({ vista_previa: true }, resumen);
  if (repetidas.length) return invalido_('Ya están cargadas: ' + repetidas.join(', ') + '.');
  if (quienes.some((x) => !esDelEquipo_(db, correo_(mapa[x])))) return invalido_('Indica quién es cada responsable.');
  const cli = clientes_(db);
  const malo = (m) => { const err = new Error(m); err.carga = true; throw err; };
  try {
    return junto_(db, () => {
      let nf = 0, nc = 0, nu = 0;
      const base = leer_(db, 'MT_CONSULTAS').reduce((n, x) => Math.max(n, Number(x.numero) || 0), 0);
      q.empresas.forEach((e) => {
        const c = clienteDe_(cli, e.nombre, e.rut);
        const nueva = nuevaEmpresa_(db, a, { nombre: texto_(e.nombre, 160), rut: e.rut || (c && c.rut) || '', cliente_id: c ? c.cliente_id : '', responsable_email: correo_(mapa[e.responsable]), asignada: e.asignada, limite: e.limite, nota: e.nota });
        const ids = {};
        (e.filas || []).forEach((f, i) => {
          if (!vale_(ESTADOS, f.estado) || (f.est_gde && !vale_(EST_GDE, f.est_gde)) || Object.keys(f.chk || {}).some((k) => !vale_(DATOS, k) || !vale_(CHK, f.chk[k])) || (f.gestiones || []).some((g) => !vale_(GESTIONES, g))) malo('Hay datos que no se entienden en ' + e.nombre + ', fila ' + (i + 1) + '.');
          const x = nuevaFila_(nueva.empresa_id, i + 1, f.planilla, { est_gde: f.est_gde || '', chk: JSON.stringify(f.chk || {}), hallazgo: texto_(f.hallazgo, 2000), hacer: texto_(f.hacer, 2000), quien: texto_(f.quien, 60), prioridad: vale_(PRIORIDADES, f.prioridad) ? f.prioridad : '',
            gestiones: JSON.stringify(f.gestiones || []), estado: f.estado, revisado_por: texto_(q.revisado_por, 60) || a.email, revisado_en: q.revisado_en || ahora_() });
          if (delicadas_(f.gestiones || []).length && f.estado === 'POR_HACER') x.aut = 'PEDIDA';
          ids[f.ref] = x.fila_id; agregarFila_(db, 'MT_FILAS', x); nf += 1;
        });
        (e.consultas || []).forEach((k) => {
          const fs = (k.filas || []).map((r) => ids[r] || malo('Una consulta de ' + e.nombre + ' apunta a una fila que no existe.'));
          agregarFila_(db, 'MT_CONSULTAS', { consulta_id: id_('mc'), numero: base + Number(k.numero), empresa_id: nueva.empresa_id, prioridad: vale_(PRIORIDADES, k.prioridad) ? k.prioridad : 'MEDIA', asunto: texto_(k.asunto, 160), texto: texto_(k.texto, 4000), filas: JSON.stringify(fs), personas: texto_(k.personas, 1000),
            interna: k.interna ? 'TRUE' : 'FALSE', estado: 'POR_ENVIAR', enviada_por: '', enviada_en: '', insistida_en: '', respuesta: '', respondida_en: '', cerrada_en: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email }); nc += 1;
        });
        (e.fuera || []).forEach((k) => { agregarFila_(db, 'MT_FUERA', { fuera_id: id_('mu'), empresa_id: nueva.empresa_id, rut: texto_(k.rut, 14), nombre: texto_(k.nombre, 160), centro: texto_(k.centro, 160), est_gde: texto_(k.est_gde, 60), observacion: texto_(k.observacion, 1000), estado: 'POR_INFORMAR', resultado: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email }); nu += 1; });
        actualizarFilaPorId_(db, 'MT_EMPRESAS', 'empresa_id', nueva.empresa_id, { filas_planilla: (e.filas || []).length, listado: (e.fuera || []).length ? 'ENTREGADO' : vale_(LISTADO, e.listado) ? e.listado : '' });
        hist_(db, a, nueva.empresa_id, '', 'CARGA', (e.filas || []).length + ' filas ya revisadas');
      });
      return { ok: true, empresas: q.empresas.length, filas: nf, consultas: nc, fuera: nu };
    });
  } catch (err) { if (err.carga) return invalido_(err.message); throw err; }
}

/** Para el menú. */
function ve_(db, contexto) { try { const a = acceso_(db, contexto); return a.ve; } catch (e) { return false; } }

module.exports = {
  getPanel, getEmpresa, getPorAsignar, repartir, guardarEmpresa, decidirEmpresa, avisarCorregida, cargarPlanilla, cruzarGde, guardarFila, decidirFila,
  guardarConsulta, moverConsulta, enviarCorreo, responderCorreo, preguntarFila, terminarFila, guardarFuera, guardarDia, guardarAcceso, exportar, importar,
  registrarLote, moverLote, asignar, enviarPreguntas, responderPreguntas,
  resumenPublico_, controlada_, ve_, acceso_, equipo_, revisar_, clientes_, clienteDe_, marcarParte_, vivasMT_: vivas_, leerPlanilla_, rutOk_, fechaBuena_: (x) => esFecha_(x) && posible_(x), dvDe_, ordenar_, vence_, TABLAS,
  _fijarReloj: (f) => { reloj_ = f || (() => Date.now()); }
};
