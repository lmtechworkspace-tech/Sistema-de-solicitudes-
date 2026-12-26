'use strict';

/**
 * encargos.js — Encargos (26-12-2026). Reemplaza la pantalla «Dotación GDE».
 *
 * Una lista que se reparte y se revisa fila por fila, como la planilla que ya usaban: se marca, se anota y se sigue.
 * El primer tipo es la revisión de trabajadores de una empresa contra GDE (T); cualquier otra lista también sirve (L).
 *
 *   - Una sola hoja por encargo. La duda se escribe en la fila, llega a la supervisión y la respuesta vuelve a la fila.
 *   - Quien revisa ve solo lo suyo; la supervisión ve todo. Lo decide este archivo, no la pantalla.
 *   - El tiempo sale de las marcas (EN_EVENTOS): lo que pasa entre una y la siguiente, con tope de 20 minutos. El trabajo
 *     ocurre en GDE, así que es una aproximación: por eso el reporte lo muestra junto a los aciertos.
 *   - Lee los Excel con migracionTrabajadores.js y compara con cruceGde.js. El equipo es el mismo (MT_ACCESO).
 *
 * PRIVACIDAD. Hay RUT y sueldos: las tablas EN_* no están en schema.js a propósito, igual que las MT_*.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_, asegurarTabla_, asegurarColumnas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const MT = require('./migracionTrabajadores');
const cruce_ = require('./cruceGde');

const TABLAS = {
  EN_ENCARGOS: ['encargo_id', 'tipo', 'nombre', 'rut', 'cliente_id', 'responsable_email', 'plazo', 'archivo', 'obras', 'columnas', 'apuntes', 'enviado_en', 'cruce_en', 'muestra', 'entregado_en', 'cerrado_en', 'cerrado_por', 'devoluciones', 'origen', 'activo', 'creado_en', 'creado_por'],
  EN_FILAS: ['fila_id', 'encargo_id', 'orden', 'datos', 'marca', 'obs', 'gde', 'nota', 'fuera', 'corregir', 'pedido', 'control', 'primero', 'marcada_por', 'marcada_en', 'evento_id', 'activo'],
  EN_DUDAS: ['duda_id', 'encargo_id', 'fila_id', 'usuario_email', 'motivo', 'texto', 'estado', 'respuesta', 'creada_en', 'consultada_en', 'respondida_en', 'activo'],
  EN_EVENTOS: ['evento_id', 'usuario_email', 'encargo_id', 'fila_id', 'tipo', 'marca', 'fecha', 'seg', 'junta', 'antes', 'activo'],
  EN_REGLAS: ['regla_id', 'motivo', 'texto', 'activo', 'creada_en', 'creada_por'],
  EN_AJUSTES: ['clave', 'valor'],
  EN_HIST: ['hist_id', 'fecha', 'usuario_email', 'encargo_id', 'fila_id', 'accion', 'texto']
};
const CLAVE = { EN_ENCARGOS: 'encargo_id', EN_FILAS: 'fila_id', EN_DUDAS: 'duda_id', EN_EVENTOS: 'evento_id', EN_REGLAS: 'regla_id', EN_AJUSTES: 'clave' };

const MARCAS = { T: [['R', 'Revisado'], ['I', 'Ingresado'], ['C', 'Corregido'], ['F', 'Finiquitado'], ['D', 'Consultar']], L: [['R', 'Listo'], ['F', 'No aplica'], ['D', 'Consultar']] };
const MOTIVOS = [['CONTRATO', 'Contrato anterior abierto', 'GDE tiene un contrato anterior sin finiquitar. ¿Con qué fecha y causal se cierra?'],
  ['CENTRO', 'Centro de costo', 'El centro de costo del Excel no existe en GDE. ¿Se crea o corresponde a otro?'],
  ['FECHA', 'Fecha de término', 'La fecha de término no calza con el contrato. ¿Cuál es la correcta?'],
  ['DATOS', 'Faltan datos', 'El Excel no trae AFP ni salud. ¿Nos envían los datos?'],
  ['REPETIDO', 'RUT repetido', 'El RUT aparece con dos fichas. ¿Cuál queda vigente?'],
  ['OTRO', 'Otra', '']];
const TOPE_SEG = 1200;      // lo más que suma una pausa entre dos marcas
const MUESTRA_PCT = 0.2, MUESTRA_MIN = 3;
const MAX_FILAS = 1500, MAX_ARCHIVOS = 40;

let reloj_ = () => Date.now();
const ahora_ = () => new Date(reloj_()).toISOString();
const dia_ = (iso) => (iso ? new Date(Date.parse(iso) - 3 * 3600 * 1000).toISOString().slice(0, 10) : '');
const hoy_ = () => dia_(ahora_());
const v_ = (x) => x === true || x === 1 || x === '1' || x === 'TRUE' || x === 'true';
const correo_ = (x) => String(x || '').trim().toLowerCase();
const texto_ = (x, max) => String(x === null || x === undefined ? '' : x).trim().slice(0, max || 300);
const id_ = (p) => p + '-' + crypto.randomBytes(6).toString('hex');
const json_ = (x, def) => { try { const r = JSON.parse(x || ''); return r === null ? def : r; } catch (e) { return def; } };
const norm_ = cruce_.norm_;
const invalido_ = (m) => ({ _validationError: true, message: m });
const prohibido_ = (m) => ({ _forbidden: true, message: m || 'No tienes acceso a Encargos.' });
const esDia_ = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T12:00:00Z')) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
const fecha_ = (iso) => (esDia_(iso) ? iso.split('-').reverse().join('-') : iso || '');
const nombre_ = (p) => (p.nom !== undefined ? p.nom : [p.n, p.a1, p.a2].filter(Boolean).join(' '));

const listas_ = new WeakSet();
function leer_(db, t) {
  if (!listas_.has(db)) { Object.keys(TABLAS).forEach((x) => { asegurarTabla_(db, x, TABLAS[x]); asegurarColumnas_(db, x, TABLAS[x]); }); listas_.add(db); }
  return leerFilas_(db, t, TABLAS[t]);
}
function vivas_(db, t) { return leer_(db, t).filter((x) => v_(x.activo)); }
function pon_(db, t, f) { leer_(db, t); agregarFila_(db, t, f); return f; }
function cambia_(db, t, id, c) { actualizarFilaPorId_(db, t, CLAVE[t], id, c); }
function hist_(db, a, encargo, fila, accion, txt) { pon_(db, 'EN_HIST', { hist_id: id_('eh'), fecha: ahora_(), usuario_email: a.email, encargo_id: encargo || '', fila_id: fila || '', accion, texto: texto_(txt, 1000) }); }
/** Todo o nada. */
function junto_(db, fn) {
  leer_(db, 'EN_ENCARGOS');
  db.exec('SAVEPOINT en');
  try { const r = fn(); db.exec('RELEASE en'); return r; } catch (err) { db.exec('ROLLBACK TO en'); db.exec('RELEASE en'); throw err; }
}

// --- Quién es ------------------------------------------------------------------------------------------
const acceso_ = MT.acceso_;
function equipo_(db) { return MT.equipo_(db); }
function suyo_(a, e) { return a.mios.has(correo_(e.responsable_email)); }
function encargo_(db, a, id) { const e = vivas_(db, 'EN_ENCARGOS').find((x) => x.encargo_id === id); return e && (a.sup || suyo_(a, e)) ? e : null; }
const NO_ES = 'Ese encargo no está entre los tuyos.';
/** El encargo que esta persona puede marcar ahora, o el motivo por el que no. */
function paraMarcar_(db, contexto, id) {
  const a = acceso_(db, contexto);
  if (!a.ve) return { no: prohibido_() };
  const e = encargo_(db, a, id);
  if (!e) return { no: prohibido_(NO_ES) };
  if (!suyo_(a, e)) return { no: prohibido_('Solo lo marca la persona que lo tiene asignado.') };
  if (e.cerrado_en) return { no: invalido_('El encargo está cerrado.') };
  if (e.entregado_en) return { no: invalido_('Ya lo entregaste. Si hay que cambiar algo, pide que te lo devuelvan.') };
  return { a, e };
}
function soloSup_(db, contexto) { const a = acceso_(db, contexto); return a.sup ? { a } : { no: prohibido_('Eso lo hace la supervisión.') }; }

// --- Armar -----------------------------------------------------------------------------------------------
function filaPublica_(x, dudas) {
  const p = json_(x.datos, {}), g = json_(x.gde, null), d = dudas[x.fila_id] || null;
  const f = { fila_id: x.fila_id, orden: Number(x.orden) || 0, nombre: nombre_(p), datos: p, marca: x.marca || '', obs: x.obs || '', nota: x.nota || '', fuera: v_(x.fuera), corregir: x.corregir || '', pedido: x.pedido || '', control: x.control || '', primero: x.primero || '', marcada_por: x.marcada_por || '', marcada_en: x.marcada_en || '',
    gde: g ? { r: g.r, dif: g.dif, basta: !!g.basta, regla: g.sug && g.sug.salida !== 'NADA' ? g.sug.regla : '', pregunta: g.sug && g.sug.texto ? g.sug.texto : '' } : null,
    duda: d ? { duda_id: d.duda_id, motivo: d.motivo, texto: d.texto, estado: d.estado, respuesta: d.respuesta || '' } : null };
  f.respondida = f.marca === 'D' && !!f.duda && f.duda.estado === 'RESPONDIDA';
  f.pendiente = !f.marca || !!f.corregir || f.respondida;
  return f;
}
const ABIERTAS = ['ABIERTA', 'CONSULTADA'];
function estado_(e, f) {
  if (e.cerrado_en) return 'CERRADO';
  if (e.entregado_en) return 'POR_REVISAR';
  if (!e.responsable_email) return 'SIN_ASIGNAR';
  if (f.some((x) => x.corregir)) return 'DEVUELTO';
  if (!f.some((x) => x.marca)) return 'SIN_EMPEZAR';
  if (f.some((x) => x.pendiente)) return 'EN_CURSO';
  return f.some((x) => x.marca === 'D') ? 'ESPERANDO' : 'COMPLETO';
}
/** Todo de una lectura: encargos con sus filas, dudas y tiempo. */
function armar_(db, filtro) {
  const F = {}, D = {}, S = {};
  vivas_(db, 'EN_DUDAS').forEach((d) => { if (d.estado !== 'ANULADA') D[d.fila_id] = d; });
  vivas_(db, 'EN_FILAS').forEach((x) => { (F[x.encargo_id] = F[x.encargo_id] || []).push(x); });
  leer_(db, 'EN_EVENTOS').forEach((x) => { S[x.encargo_id] = (S[x.encargo_id] || 0) + (Number(x.seg) || 0); });
  return vivas_(db, 'EN_ENCARGOS').filter(filtro || (() => true)).map((e) => {
    const filas = (F[e.encargo_id] || []).map((x) => filaPublica_(x, D)).sort((x, y) => x.orden - y.orden), est = estado_(e, filas), n = {};
    filas.forEach((f) => { const k = f.corregir ? 'X' : f.marca || '-'; n[k] = (n[k] || 0) + 1; });
    return { crudo: e, filas, encargo: { encargo_id: e.encargo_id, tipo: e.tipo || 'T', nombre: e.nombre, rut: e.rut || '', responsable_email: correo_(e.responsable_email), plazo: e.plazo || '', estado: est, total: filas.length, marcados: filas.filter((f) => f.marca).length, pendientes: filas.filter((f) => f.pendiente).length,
      respondidas: filas.filter((f) => f.respondida).length, dudas: filas.filter((f) => f.marca === 'D' && !f.respondida).length, n, tira: filas.map((f) => (f.corregir ? 'X' : f.marca || '-')).join(''), seg: S[e.encargo_id] || 0,
      atrasado: !e.entregado_en && !e.cerrado_en && !!e.plazo && e.plazo < hoy_(), entregado_en: e.entregado_en || '', cerrado_en: e.cerrado_en || '', cerrado_por: e.cerrado_por || '', muestra: json_(e.muestra, []), obras: json_(e.obras, []), columnas: json_(e.columnas, []), apuntes: json_(e.apuntes, []), fuera: filas.filter((f) => f.fuera).length, fuera_abiertas: filas.filter((f) => f.fuera && f.pendiente && !f.marca).length, enviado_en: e.enviado_en || '', cruce_en: e.cruce_en || '', creado_en: e.creado_en } };
  });
}
function reglas_(db) { return vivas_(db, 'EN_REGLAS').map((r) => ({ regla_id: r.regla_id, motivo: r.motivo, texto: r.texto })); }
function meta_(db) { const x = leer_(db, 'EN_AJUSTES').find((y) => y.clave === 'meta'); return x ? Number(x.valor) || 0 : 50; }

function getEncargos(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve && !a.da_acceso) return prohibido_();
  const yo = { email: a.email, nombre: a.nombre, rol: a.rol, da_acceso: a.da_acceso }, cat = { marcas: MARCAS, motivos: MOTIVOS };
  if (!a.ve) return { yo, cat, equipo: equipo_(db), encargos: [], dudas: [], reglas: [], hoy: hoy_() };
  const todo = armar_(db, (e) => a.sup || suyo_(a, e)), dudas = [];
  if (a.sup) todo.forEach((x) => x.filas.forEach((f) => { if (f.marca === 'D' && f.duda && ABIERTAS.includes(f.duda.estado)) dudas.push(Object.assign({ encargo_id: x.encargo.encargo_id, encargo: x.encargo.nombre, tipo: x.encargo.tipo, de: x.encargo.responsable_email, nombre: f.nombre, rut: rut_(f.datos), pregunta: pregunta_(f.duda) }, f.duda)); }));
  const r = { yo, cat, hoy: hoy_(), encargos: todo.map((x) => x.encargo), dudas, reglas: reglas_(db), equipo: a.sup || a.da_acceso ? equipo_(db) : [], meta: a.sup ? meta_(db) : 0 };
  if (a.sup) r.anterior = anteriores_(db).length;
  // Lo propio de hoy: es lo único que ve de sus tiempos quien revisa.
  const dia = leer_(db, 'EN_EVENTOS').filter((x) => dia_(x.fecha) === hoy_()), marca = (x) => x.tipo === 'MARCA' && v_(x.activo), ev = dia.filter((x) => a.mios.has(correo_(x.usuario_email))), hechas = new Set(ev.filter(marca).map((x) => x.fila_id)).size;
  r.mio = { hoy: hechas, seg: ev.reduce((n, x) => n + (Number(x.seg) || 0), 0) };
  // Filas marcadas hoy por encargo: sale de aquí el ritmo que pide cada plazo. Cada quien recibe solo sus encargos.
  const suyos = new Set(todo.map((x) => x.encargo.encargo_id)), de = {};
  dia.filter((x) => marca(x) && suyos.has(x.encargo_id)).forEach((x) => { (de[x.encargo_id] = de[x.encargo_id] || new Set()).add(x.fila_id); });
  r.hoy_en = {}; Object.keys(de).forEach((k) => { r.hoy_en[k] = de[k].size; });
  return r;
}
const rut_ = (p) => (p.rut ? p.rut + '-' + (p.dv || '') : '');

function getEncargo(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const e = encargo_(db, a, data.encargo_id);
  if (!e) return prohibido_(NO_ES);
  // Abrirlo es el punto de partida del reloj. Volver a entrar al mismo a los pocos minutos no lo reinicia.
  if (v_(data.abre) && suyo_(a, e) && !e.entregado_en && !e.cerrado_en) {
    const u = ultimo_(db, a.email);
    if (!u || u.encargo_id !== e.encargo_id || segundos_(u.fecha) > TOPE_SEG) evento_(db, a, e.encargo_id, '', 'ABRE', '', 0);
  }
  return entero_(db, a, e.encargo_id);
}
function entero_(db, a, id) {
  const x = armar_(db, (e) => e.encargo_id === id)[0];
  const r = { encargo: x.encargo, filas: x.filas, centros: [] };
  // Quien revisa no ve la muestra ni quién la hizo: solo lo que tiene que corregir.
  if (!a.sup) { x.encargo.muestra = []; x.filas.forEach((f) => { f.control = ''; f.primero = ''; }); }
  if (!x.encargo.entregado_en && !x.encargo.cerrado_en) r.centros = centros_(x.filas);
  if (x.encargo.tipo === 'T') { const por = {}; x.filas.forEach((f) => { if (!f.fuera && f.datos.rut) (por[f.datos.rut] = por[f.datos.rut] || []).push(f); }); x.filas.forEach((f) => { f.alertas = f.fuera ? [] : alertas_(f, por[f.datos.rut] || [f]); }); }
  if (x.encargo.cerrado_en) r.dudas_total = leer_(db, 'EN_DUDAS').filter((d) => d.encargo_id === id && d.estado !== 'ANULADA').map((d) => ({ motivo: d.motivo, texto: d.texto, respuesta: d.respuesta || '' }));
  return r;
}
// Cargos que GDE no tiene con ese nombre y cuál se usó en su lugar.
const CARGOS = [[/jefe de terreno/, 'Jefe de Obra'], [/profesional de obra/, 'Jefe de Obra'], [/rastrillero/, 'Maestro en asfalto']];
/**
 * Lo que se sabe de una fila antes de abrir GDE, con las reglas del manual y las acordadas en la reunión del 24-12-2026.
 * n: C hay que consultar, H qué hacer, I para tener en cuenta. q: la pregunta ya escrita.
 */
function alertas_(f, suyas) {
  const p = f.datos, r = [], hoy = hoy_(), pon = (n, t, q) => r.push(q ? { n, t, q } : { n, t }), fin = esDia_(p.fq), si = /^sin ingreso/.test(norm_(p.fq)), termina = fin || /^finiquit/.test(norm_(p.fq)), activa = !termina && !si;
  if (p.rut && !MT.rutOk_(p.rut, p.dv)) pon('C', 'El RUT no es válido: no ingresar hasta tener el correcto.', 'El RUT ' + p.rut + '-' + (p.dv || '') + ' no es válido. ¿Cuál es el correcto?');
  const mala = [['con', 'contrato'], ['fin', 'fin de plazo'], ['fq', 'término']].filter(([k]) => /\d/.test(p[k] || '') && !MT.fechaBuena_(p[k])); if (mala.length) pon('C', 'La fecha de ' + mala[0][1] + ' no puede ser: ' + fecha_(p[mala[0][0]]) + '.', 'La fecha de ' + mala[0][1] + ' dice ' + fecha_(p[mala[0][0]]) + '. ¿Cuál es la correcta?');
  if (termina && !p.cau) pon('C', 'Trae término sin causal.', 'El Excel trae término' + (fin ? ' el ' + fecha_(p.fq) : '') + ' sin causal. ¿Cuál corresponde?');
  if (fin && esDia_(p.con) && p.fq < p.con) pon('C', 'El término es anterior al contrato: no finiquitar.', 'El término (' + fecha_(p.fq) + ') es anterior al contrato (' + fecha_(p.con) + '). ¿Cuál es la fecha correcta?');
  else if (fin && p.cau) pon('H', 'Finiquitar en GDE con fecha ' + fecha_(p.fq) + ' y causal ' + p.cau + '.');
  if (si) pon('H', 'El Excel dice «Sin ingreso»: marcarla así en GDE. Si ahí figura activa, consultar antes.');
  if (suyas.length > 1) {
    const l = suyas.slice().sort((x, y) => String(x.datos.con || '').localeCompare(String(y.datos.con || ''))), ult = l[l.length - 1] === f;
    pon('H', 'Viene ' + l.length + ' veces en el Excel. ' + (ult ? 'Este es el contrato más reciente' + (activa ? ': queda activo.' : '.') : 'Este es más antiguo' + (activa ? ': se finiquita por mutuo acuerdo (159-1).' : '.')));
    if (!ult && activa) pon('C', 'Falta la fecha de término de este contrato.', 'Tiene un contrato más nuevo. ¿Con qué fecha termina el del ' + fecha_(p.con) + '?');
  }
  if (activa) {
    const no = [['con', 'fecha de contrato'], ['cc', 'centro de costo'], ['car', 'cargo'], ['su', 'sueldo']].filter(([k]) => !/[a-z0-9]/i.test(p[k] || '')).map((x) => x[1]);
    if (no.length) pon('C', 'Falta ' + no.join(', ') + ': sin eso no se puede ingresar.', 'El Excel no trae ' + no.join(', ') + '. ¿Nos envían el dato?');
    if (esDia_(p.fin) && p.fin === p.con) pon('C', 'El plazo termina el mismo día en que parte el contrato.', 'El fin de plazo es igual a la fecha de contrato (' + fecha_(p.con) + '). ¿Cuál es la correcta?');
    else if (esDia_(p.fin) && p.fin < hoy) pon('I', 'El plazo venció el ' + fecha_(p.fin) + ' y sigue activa: consulta si se renovó.');
    const c = CARGOS.find(([re]) => re.test(norm_(p.car))); if (c) pon('I', 'GDE no tiene ese cargo: se ha usado «' + c[1] + '».');
    if (esDia_(p.nac) && !MT.fechaBuena_(p.nac)) pon('I', 'El nacimiento ' + fecha_(p.nac) + ' es un relleno: en GDE va 09-09-1999, y se anota que es provisorio.');
    if (!p.afp || !p.sal) pon('I', 'Sin ' + [p.afp ? '' : 'AFP', p.sal ? '' : 'salud'].filter(Boolean).join(' ni ') + ': va ' + [p.afp ? '' : 'AFP Uno', p.sal ? '' : 'Fonasa'].filter(Boolean).join(' y ') + ', y se anota que es provisorio.');
    const m = (p.mas || []).find((x) => /movil|celular|telefono/.test(norm_(x[0]))), d = m ? m[1].replace(/\D/g, '').replace(/^56(?=\d{9}$)/, '') : ''; if (d && d.length !== 9) pon('I', 'El móvil trae ' + d.length + ' dígitos: deberían ser 9.');
  }
  return r;
}
/** La misma persona con el RUT mal escrito: casi el mismo número, o el mismo nombre completo. */
function parecido_(p, filas) {
  const T = norm_(p.nom).split(' ').filter((w) => w.length > 2);
  return filas.find((q) => { const n = norm_(nombre_(q)).split(' ').filter((w) => w.length > 2), c = T.filter((w) => n.includes(w)).length, a = String(p.rut), b = String(q.rut || ''), cerca = a.length === b.length && [...a].filter((x, i) => x !== b[i]).length === 1; return a !== b && ((cerca && c >= 2) || (c >= 3 && c === Math.min(T.length, n.length))); });
}
function centros_(filas) {
  const c = {};
  filas.forEach((f) => { const d = f.gde && !f.marca && f.gde.dif.find((x) => x.id === 'centro'); if (d) { const k = norm_(d.excel) + '|' + norm_(d.gde); c[k] = c[k] || { excel: d.excel, gde: d.gde, n: 0 }; c[k].n += 1; } });
  return Object.values(c).filter((x) => x.n > 1).sort((x, y) => y.n - x.n).slice(0, 5);
}

// --- Reloj y marcas --------------------------------------------------------------------------------------------
function segundos_(desde) { return Math.max(0, Math.round((reloj_() - Date.parse(desde)) / 1000)); }
function ultimo_(db, email) { let u = null; leer_(db, 'EN_EVENTOS').forEach((x) => { if (correo_(x.usuario_email) === email && (!u || x.fecha >= u.fecha)) u = x; }); return u; }
function evento_(db, a, encargo, fila, tipo, marca, seg, mas) { return pon_(db, 'EN_EVENTOS', Object.assign({ evento_id: id_('ev'), usuario_email: a.email, encargo_id: encargo, fila_id: fila, tipo, marca, fecha: ahora_(), seg, junta: 'FALSE', antes: '', activo: 'TRUE' }, mas || {})); }

/** Marca una o varias filas. Es lo que más se usa: una llamada por persona. */
function marcarEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const { a, e } = q, m = data.marca, ids = new Set([].concat(data.filas || []));
  if (!MARCAS[e.tipo || 'T'].some((x) => x[0] === m)) return invalido_('Esa marca no existe.');
  const filas = vivas_(db, 'EN_FILAS').filter((f) => f.encargo_id === e.encargo_id && ids.has(f.fila_id));
  if (!filas.length || filas.length !== ids.size) return invalido_('Esa fila ya no está en el encargo.');
  let duda = null;
  if (m === 'D') {
    if (filas.length > 1) return invalido_('Las dudas se escriben de a una.');
    const t = texto_((data.duda || {}).texto, 2000), k = (data.duda || {}).motivo;
    if (!t) return invalido_('Escribe la duda.');
    duda = { motivo: MOTIVOS.some((x) => x[0] === k) ? k : 'OTRO', texto: t };
  }
  const p0 = json_(filas[0].datos, {});
  let obs = data.obs === undefined ? undefined : texto_(data.obs, 1000);
  if (m === 'F' && (e.tipo || 'T') === 'T') {
    const f = data.finiquito || {}, fq = f.fecha || (esDia_(p0.fq) ? p0.fq : ''), cau = texto_(f.causal || p0.cau, 40);
    if (filas.length > 1) return invalido_('Los finiquitos se marcan de a uno.');
    if (!esDia_(fq) || !cau) return invalido_('Falta la fecha o la causal del finiquito.');
    obs = ['Finiquito ' + fecha_(fq) + ', causal ' + cau, obs && !/^Finiquito \d/.test(obs) ? obs : ''].filter(Boolean).join('. ');
  }
  return junto_(db, () => {
    const u = ultimo_(db, a.email), seg = Math.round(Math.min(TOPE_SEG, u ? segundos_(u.fecha) : 0) / filas.length), evs = [];
    const D = {}; vivas_(db, 'EN_DUDAS').forEach((d) => { if (ids.has(d.fila_id) && d.estado !== 'ANULADA') D[d.fila_id] = d; });
    filas.forEach((f) => {
      const d = D[f.fila_id];
      const ev = evento_(db, a, e.encargo_id, f.fila_id, 'MARCA', m, seg, { junta: filas.length > 1 ? 'TRUE' : 'FALSE', antes: JSON.stringify({ marca: f.marca || '', obs: f.obs || '', corregir: f.corregir || '', marcada_por: f.marcada_por || '', marcada_en: f.marcada_en || '', evento_id: f.evento_id || '', duda: d ? { duda_id: d.duda_id, estado: d.estado, texto: d.texto, motivo: d.motivo } : null }) });
      evs.push(ev.evento_id);
      if (d && ABIERTAS.includes(d.estado)) { if (m === 'D') cambia_(db, 'EN_DUDAS', d.duda_id, Object.assign({ estado: 'ABIERTA' }, duda)); else cambia_(db, 'EN_DUDAS', d.duda_id, { estado: 'ANULADA' }); }
      else {
        if (d && d.estado === 'RESPONDIDA') cambia_(db, 'EN_DUDAS', d.duda_id, { estado: 'RESUELTA' });
        if (m === 'D') pon_(db, 'EN_DUDAS', Object.assign({ duda_id: id_('ed'), encargo_id: e.encargo_id, fila_id: f.fila_id, usuario_email: a.email, estado: 'ABIERTA', respuesta: '', creada_en: ahora_(), consultada_en: '', respondida_en: '', activo: 'TRUE' }, duda));
      }
      cambia_(db, 'EN_FILAS', f.fila_id, { marca: m, obs: m === 'D' ? '' : obs === undefined ? f.obs || '' : obs, corregir: '', control: '', marcada_por: a.email, marcada_en: ahora_(), evento_id: ev.evento_id });
    });
    return Object.assign(entero_(db, a, e.encargo_id), { eventos: evs });
  });
}
/** Deshace las últimas marcas propias, solo si nada cambió después en esas filas. */
function deshacerEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const { a, e } = q, evs = new Set([].concat(data.eventos || [])), filas = vivas_(db, 'EN_FILAS').filter((f) => f.encargo_id === e.encargo_id && f.evento_id && evs.has(f.evento_id));
  if (!filas.length || filas.length !== evs.size) return invalido_('Ya no se puede deshacer: la fila cambió después.');
  return junto_(db, () => {
    const E = {}; leer_(db, 'EN_EVENTOS').forEach((x) => { E[x.evento_id] = x; });
    for (const f of filas) {
      const x = json_(E[f.evento_id].antes, {}), d0 = x.duda;
      vivas_(db, 'EN_DUDAS').filter((d) => d.fila_id === f.fila_id && d.estado !== 'ANULADA' && (!d0 || d.duda_id !== d0.duda_id) && ABIERTAS.includes(d.estado)).forEach((d) => cambia_(db, 'EN_DUDAS', d.duda_id, { activo: 'FALSE', estado: 'ANULADA' }));
      if (d0) cambia_(db, 'EN_DUDAS', d0.duda_id, { estado: d0.estado, texto: d0.texto, motivo: d0.motivo });
      cambia_(db, 'EN_FILAS', f.fila_id, { marca: x.marca, obs: x.obs, corregir: x.corregir, marcada_por: x.marcada_por, marcada_en: x.marcada_en, evento_id: x.evento_id });
      cambia_(db, 'EN_EVENTOS', f.evento_id, { activo: 'FALSE' });
    }
    return entero_(db, a, e.encargo_id);
  });
}
function anotarEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const f = vivas_(db, 'EN_FILAS').find((x) => x.encargo_id === q.e.encargo_id && x.fila_id === data.fila_id);
  if (!f) return invalido_('Esa fila ya no está en el encargo.');
  cambia_(db, 'EN_FILAS', f.fila_id, { obs: texto_(data.obs, 1000) });
  return { ok: true };
}
function nuevaFila_(encargo, orden, datos, mas) { return Object.assign({ fila_id: id_('ef'), encargo_id: encargo, orden, datos: JSON.stringify(datos), marca: '', obs: '', nota: '', gde: '', fuera: 'FALSE', corregir: '', pedido: '', control: '', primero: '', marcada_por: '', marcada_en: '', evento_id: '', activo: 'TRUE' }, mas || {}); }
const FUERA_Q = 'Figura en GDE y no viene en el Excel. ¿Sigue trabajando? Si no, indicar fecha y causal de término.';
/** Quien está en GDE y no en el Excel siempre se consulta: nace como duda y su respuesta vuelve a quien revisa. */
function consultaFuera_(db, e, fila, estado, texto) {
  cambia_(db, 'EN_FILAS', fila, { marca: 'D', marcada_por: correo_(e.responsable_email), marcada_en: ahora_() });
  pon_(db, 'EN_DUDAS', { duda_id: id_('ed'), encargo_id: e.encargo_id, fila_id: fila, usuario_email: correo_(e.responsable_email), motivo: texto ? 'REPETIDO' : 'OTRO', texto: texto || FUERA_Q, estado: estado || 'ABIERTA', respuesta: '', creada_en: ahora_(), consultada_en: estado === 'CONSULTADA' ? ahora_() : '', respondida_en: '', activo: 'TRUE' });
}
/** Alguien que aparece en GDE y no en el Excel, o un ítem que faltaba. */
function agregarFilaEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const nom = texto_(data.nombre, 160), s = String(data.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
  if (!nom) return invalido_('Escribe el nombre.');
  const p = { nom }; if (s) { p.rut = s.slice(0, -1); p.dv = s.slice(-1); if (!MT.rutOk_(p.rut, p.dv)) return invalido_('Ese RUT no es válido.'); }
  const fs = vivas_(db, 'EN_FILAS').filter((x) => x.encargo_id === q.e.encargo_id);
  if (p.rut && fs.some((x) => json_(x.datos, {}).rut === p.rut)) return invalido_('Ese RUT ya está en la lista.');
  if (fs.length >= MAX_FILAS) return invalido_('La lista es demasiado larga.');
  const f = pon_(db, 'EN_FILAS', nuevaFila_(q.e.encargo_id, fs.reduce((n, x) => Math.max(n, Number(x.orden) || 0), 0) + 1, p, { fuera: 'TRUE' }));
  if ((q.e.tipo || 'T') === 'T') consultaFuera_(db, q.e, f.fila_id);
  hist_(db, q.a, q.e.encargo_id, f.fila_id, 'AGREGA', nom);
  return Object.assign(entero_(db, q.a, q.e.encargo_id), { nueva: f.fila_id });
}

// --- Entregar Excel --------------------------------------------------------------------------------------------------
/** Una planilla con los títulos corridos: se busca el corrimiento con que la columna RUT trae RUT de verdad. */
function acomodar_(txt) {
  const l = String(txt || '').replace(/\r/g, '').split('\n'), i = l.slice(0, 15).findIndex((x) => x.split('\t').some((c) => /^\s*(rut|r\.u\.t\.?)\s*$/i.test(c)));
  if (i < 0) return null;
  const buenos = (t) => { const r = MT.leerPlanilla_(t); return { r, n: r.filas.filter((p) => MT.rutOk_(p.rut, p.dv)).length }; };
  const hay = l.slice(i + 1).filter((x) => x.trim()).length, base = buenos(txt);
  if (base.n * 2 >= hay) return null;
  let mejor = null;
  [1, -1, 2, -2].forEach((s) => {
    const c = l[i].split('\t');
    if (s < 0 && c.slice(0, -s).some((x) => x.trim())) return;
    const t = l.slice(0, i).concat((s > 0 ? Array(s).fill('').concat(c) : c.slice(-s)).join('\t'), l.slice(i + 1)).join('\n'), b = buenos(t);
    if (b.n * 5 >= hay * 4 && (!mejor || b.n > mejor.n)) mejor = { texto: t, n: b.n };
  });
  return mejor;
}
const VIEJAS = [[/consult|duda|pregunt|^ingresar\b/, 'D'], [/finiquit/, 'F'], [/ingre[sd]ad/, 'I'], [/corregid|modificad|actualizad/, 'C'], [/revisad|correct|listo|^ok$/, 'R']];
/** De qué trata la duda que ya venía escrita en la planilla. */
function motivoDe_(t) { t = norm_(t); return /costo|centro|obra/.test(t) ? 'CENTRO' : /dupe|dos veces|repetid|duplicad/.test(t) ? 'REPETIDO' : /afp|salud|fonasa|cargo|dato/.test(t) ? 'DATOS' : /anterior|sin finiquitar/.test(t) ? 'CONTRATO' : 'OTRO'; }
/** La marca, la observación y la duda que trae una fila de la planilla. */
function anotado_(p) {
  const mar = p.mar ? (VIEJAS.find(([re]) => re.test(norm_(p.mar))) || [])[1] || '' : '', jus = p.jus || '', solo = /^(revisad[oa]|finiquitad[oa]|ingre[sd]ad[oa]|corregid[oa]|modificad[oa]|actualizad[oa]|consulta|consultar|duda|listo|ok|correcto)$/.test(norm_(p.mar || ''));
  return { mar, obs: mar === 'D' ? '' : [mar && solo ? '' : p.mar, jus].filter(Boolean).join('. '), duda: mar === 'D' ? texto_([solo ? '' : p.mar, jus].filter(Boolean).join('. ') || p.mar, 2000) : '' };
}
/**
 * Una hoja con varias empresas, una debajo de otra: cada tabla parte con su nombre y repite los títulos.
 * Devuelve [{ nombre, rut, texto }], o null si no hay un nombre escrito sobre la tabla.
 */
function partir_(txt) {
  const l = String(txt || '').replace(/\r/g, '').split('\n'), C = l.map((x) => x.split('\t').map((c) => c.trim())), cabs = [];
  C.forEach((c, i) => { if (c.some((x) => /^(rut|r\.?u\.?t\.?)$/i.test(x)) && c.filter(Boolean).length >= 4) cabs.push(i); });
  // Sobre la tabla puede haber nombre, RUT y dirección: gana lo que suena a empresa; si nada suena, lo más cercano.
  const nom = (i) => {
    let cerca = null;
    for (let j = i - 1, v = 0; j >= 0 && v < 5 && !cabs.includes(j); j--) {
      const k = C[j].findIndex(Boolean); if (k < 0 || k > 2) continue;
      const x = C[j][k]; v += 1; if (x.length < 4 || /^[\d.\s]+(-\s?[\dkK])?$/.test(x) || /^(tabla|resumen|consulta|duda|nota|referencia)/i.test(x)) continue;
      const t = { fila: j, nombre: texto_(x.replace(/\s+\d[\d.]{6,}-?\s?[\dkK]\s*$/, '').replace(/\s+/g, ' '), 160) };
      if (/\b(spa|ltda|limitada|eirl|s\.?a\.?|construc\w*|ingenier\w*|empresa|servicios|inmobiliaria|pavimentos)(?=\W|$)/i.test(x)) return t;
      if (!cerca) cerca = t;
    }
    return cerca;
  };
  const rut = (i) => { for (let j = i - 1, v = 0; j >= 0 && v < 5 && !cabs.includes(j); j--) { const t = C[j].slice(0, 3).join(' ').trim(); if (!t) continue; v += 1; const m = t.match(/(?:^|\s)(\d{1,2}\.?\d{3}\.?\d{3})-\s?([\dkK])(?=\s|$)/); if (m && MT.rutOk_(m[1].replace(/\./g, ''), m[2])) return m[1].replace(/\./g, '') + '-' + m[2].toUpperCase(); } return ''; };
  const P = cabs.map((i) => ({ i, t: nom(i) })), con = P.filter((x) => x.t);
  if (!con.length || (cabs.length > 1 && con.length < 2)) return null;
  return con.map((x, k) => ({ nombre: x.t.nombre, rut: rut(x.i), texto: l.slice(x.i, con[k + 1] ? con[k + 1].t.fila : l.length).join('\n') }));
}
/** El encargo abierto que ya tiene a esta gente: el mismo Excel no puede quedar dos veces. */
function yaEsta_(E, r) {
  const m = new Set(r.filas.map((p) => p.rut)); let mejor = null;
  E.forEach((x) => { const s = new Set(x.filas.filter((f) => !f.fuera && f.datos.rut).map((f) => f.datos.rut)), n = [...m].filter((y) => s.has(y)).length; if (s.size && n * 2 >= Math.min(m.size, s.size) && n * 2 >= m.size && (!mejor || n > mejor.n)) mejor = { x, n }; });
  return mejor && mejor.x;
}
/** Junta el Excel nuevo con lo que ya estaba: calza por RUT y contrato, y nunca pisa lo que se marcó en SIGSO. */
function juntar_(x, filas) {
  const libres = x.filas.filter((f) => !f.fuera), usa = (fn) => { const i = libres.findIndex(fn); return i < 0 ? null : libres.splice(i, 1)[0]; };
  const con = filas.map((p) => ({ p, f: usa((f) => f.datos.rut === p.rut && (f.datos.con || '') === (p.con || '') && (f.datos.fq || '') === (p.fq || '')) }));
  con.forEach((y) => { if (!y.f) y.f = usa((f) => f.datos.rut === y.p.rut); });
  // Quien estaba «en GDE y no en el Excel» y ahora sí viene, deja de estar fuera.
  const fuera = x.filas.filter((f) => f.fuera);
  con.forEach((y) => { if (!y.f) { const i = fuera.findIndex((f) => f.datos.rut && f.datos.rut === y.p.rut); if (i >= 0) y.f = fuera.splice(i, 1)[0]; } });
  return { con, sobran: libres };
}
function leerItem_(tipo, x) {
  const nombre = texto_(x.nombre, 160), r = { nombre, rut: /^\d{7,8}-[\dK]$/.test(x.rut || '') ? x.rut : '', fuera: [], apuntes: [], filas: [], avisos: [], problema: '', corrido: false };
  if (!nombre) { r.problema = 'Escribe el nombre.'; return r; }
  if (tipo === 'L') {
    r.filas = String(x.texto || '').replace(/\r/g, '').split('\n').map((l) => l.split('\t').map((c) => c.trim())).filter((c) => c.some(Boolean)).map((c) => ({ nom: texto_(c[0] || c.find(Boolean), 200), det: texto_(c.slice(1).filter(Boolean).join(' · '), 400) }));
    if (!r.filas.length) r.problema = 'La lista está vacía.';
  } else {
    let t = x.texto; const ac = acomodar_(t);
    if (ac) { r.corrido = true; if (v_(x.acomodar)) t = ac.texto; else { r.problema = 'Los títulos están corridos: en «RUT» viene otro dato.'; r.filas = Array(ac.n).fill({}); return r; } }
    const l = MT.leerPlanilla_(t);
    if (!l.cabecera) { r.problema = 'No se encontraron los títulos. La primera fila tiene que decir RUT, nombres, contrato y centro de costo.'; return r; }
    if (!l.filas.length) { r.problema = 'Ninguna fila trae un RUT que se entienda.'; return r; }
    // Las mismas columnas del Excel, en su orden y con sus títulos; también las que vienen vacías.
    r.columnas = l.cabezas; r.dice = l.dice;
    l.filas.forEach((p) => { const t = [l.de[p.rut]].concat(l.tambien.filter((q) => q.rut === p.rut).map((q) => 'En GDE también figura' + (q.estado ? ' ' + q.estado.toLowerCase() : '') + (q.cc ? ' en ' + q.cc : '') + '.')).filter(Boolean); if (t.length) p.nota = texto_(t.join(' '), 1000); });
    // De quienes están en GDE y no en el Excel se consulta a los vigentes; de los finiquitados basta saber cuántos son.
    r.fuera = l.fuera.filter((p) => !/^finiquit/.test(norm_(p.estado))); r.finiq = l.fuera.length - r.fuera.length;
    r.apuntes = l.apuntes.slice(0, 40);
    r.filas = l.filas; r.avisos = MT.revisar_(l.filas, l.sinRut).map((v) => ({ texto: v.texto, personas: v.personas, dato: v.id !== 'SIN_RUT' }));
    if (l.otras) r.avisos.push({ texto: l.otras + (l.otras === 1 ? ' fila no trae' : ' filas no traen') + ' un RUT: no se cargan', personas: [] });
    if (l.sinTitulo) r.avisos.push({ texto: l.sinTitulo + (l.sinTitulo === 1 ? ' fila trae' : ' filas traen') + ' datos en una columna sin título: esa columna no se carga', personas: [] });
    r.traen = l.filas.filter((p) => p.mar).length;
  }
  if (r.filas.length > MAX_FILAS) r.problema = 'Trae más de ' + MAX_FILAS + ' filas.';
  return r;
}
/** Dos archivos de la misma empresa (el original y el que se anotó): manda el anotado y el otro le completa lo que falte. */
function unir_(L) {
  L.forEach((r, i) => {
    if (r.problema || r.unida) return;
    const mios = new Set(r.filas.map((p) => p.rut));
    const j = L.findIndex((x, k) => { if (k >= i || x.problema || x.unida) return false; const s = new Set(x.filas.map((p) => p.rut)), n = [...mios].filter((y) => s.has(y)).length; return n > 0 && (norm_(x.nombre) === norm_(r.nombre) || n * 2 >= Math.max(mios.size, s.size)); });
    if (j < 0) return;
    const [A, B] = (r.traen || 0) > (L[j].traen || 0) ? [r, L[j]] : [L[j], r], libres = A.filas.slice(), toma = (fn) => { const k = libres.findIndex(fn); return k < 0 ? null : libres.splice(k, 1)[0]; }, veces = {};
    B.filas.forEach((q) => { veces[q.rut] = (veces[q.rut] || 0) + 1; });
    const par = B.filas.map((q) => [q, toma((p) => p.rut === q.rut && (p.con || '') === (q.con || '') && (p.fq || '') === (q.fq || ''))]); par.forEach((x) => { if (!x[1]) x[1] = toma((p) => p.rut === x[0].rut); });
    par.forEach(([q, p]) => {
      if (!p) { A.filas.push(q); return; }
      // Si los dos archivos no dicen lo mismo, queda a la vista; un RUT mal copiado se corrige con el válido.
      const no = [];
      if (q.dv !== p.dv && MT.rutOk_(q.rut, q.dv) && !MT.rutOk_(p.rut, p.dv)) { no.push('el RUT venía ' + p.rut + '-' + p.dv + ' en un archivo y ' + q.rut + '-' + q.dv + ' en el otro: se usa el válido'); p.dv = q.dv; }
      [['con', 'contrato'], ['fin', 'fin de plazo'], ['fq', 'término'], ['cau', 'causal'], ['cc', 'centro'], ['car', 'cargo'], ['su', 'sueldo']].forEach(([k, t]) => { const a = String(p[k] || ''), b = String(q[k] || ''); if (/[a-z0-9]/i.test(a) && /[a-z0-9]/i.test(b) && norm_(a) !== norm_(b)) no.push(t + ' «' + fecha_(a) + '», en el otro «' + fecha_(b) + '»'); });
      if (no.length) p.nota = texto_([p.nota, 'Los dos Excel no coinciden: ' + no.join('; ') + '.'].filter(Boolean).join(' '), 1000);
      Object.keys(q).forEach((k) => { if (!['mas', 'mar', 'jus', 'nota', 'rut', 'dv'].includes(k) && !p[k]) p[k] = q[k]; });
      (q.mas || []).forEach((x) => { if (!(p.mas || []).some((y) => y[0] === x[0])) p.mas = (p.mas || []).concat([x]); });
    });
    const igual = (c) => (y) => (c.k ? y.k === c.k : !y.k && norm_(y.t) === norm_(c.t));
    B.columnas.forEach((c, k) => { if (!A.columnas.some(igual(c))) A.columnas.splice(k ? A.columnas.findIndex(igual(B.columnas[k - 1])) + 1 : 0, 0, c); });
    B.fuera.forEach((p) => { if (![...A.fuera, ...A.filas].some((y) => y.rut === p.rut)) A.fuera.push(p); });
    A.apuntes = [...new Set(A.apuntes.concat(B.apuntes))]; A.rut = A.rut || B.rut; A.finiq = Math.max(A.finiq || 0, B.finiq || 0); B.unida = A.nombre; A.une = true;
  });
}
/** Una lista de «en GDE y no en el Excel» repetida en dos empresas se pegó por error: vale donde calza con la cantidad anotada. */
function sinRepetir_(L) {
  const con = L.filter((r) => !r.unida && r.fuera.length), n = (r) => r.fuera.length + (r.finiq || 0);
  con.forEach((r, i) => con.slice(0, i).forEach((x) => {
    const s = new Set(x.fuera.map((p) => p.rut)), c = r.fuera.filter((p) => s.has(p.rut)).length; if (c < 3 || c * 2 < Math.min(r.fuera.length, x.fuera.length)) return;
    const mal = x.dice && x.dice !== n(x) && r.dice === n(r) ? x : r, bien = mal === r ? x : r;
    mal.avisos.push({ texto: 'La lista de «en el sistema y no en el Excel» es la misma de ' + bien.nombre + ': parece pegada por error y no se carga', personas: [] }); mal.fuera = []; mal.finiq = 0;
  }));
}
function crearEncargos(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  const a = s.a; data = data || {};
  const tipo = data.tipo === 'L' ? 'L' : 'T', items = [].concat(data.items || []), eq = new Set(equipo_(db).map((x) => x.usuario_email));
  if (!items.length || items.length > MAX_ARCHIVOS) return invalido_(items.length ? 'Son demasiados archivos de una vez.' : 'Falta la lista.');
  const ya = new Set(vivas_(db, 'EN_ENCARGOS').filter((e) => (e.tipo || 'T') === tipo && (tipo === 'T' || !e.cerrado_en)).map((e) => norm_(e.nombre)));
  const E = tipo === 'T' ? armar_(db, (e) => (e.tipo || 'T') === 'T' && !e.cerrado_en) : [], usados = new Set();
  const leidos = items.map((x) => leerItem_(tipo, x || {})); if (tipo === 'T') { unir_(leidos); sinRepetir_(leidos); }
  const L = leidos.map((r) => {
    const k = norm_(r.nombre); if (r.problema || r.unida) return r;
    if (tipo === 'T') {
      r.avisos = MT.revisar_(r.filas, []).map((v) => ({ texto: v.texto, personas: v.personas })).concat(r.avisos.filter((v) => !v.dato));
      if (r.fuera.length) r.avisos.push({ texto: r.fuera.length + ' en GDE y no en el Excel: se ' + (r.fuera.length === 1 ? 'consulta' : 'consultan'), personas: r.fuera.map((p) => p.nom) });
      if (r.finiq) r.apuntes.push('En GDE y no en el Excel hay ' + r.finiq + (r.finiq === 1 ? ' persona finiquitada.' : ' personas finiquitadas.'));
    }
    const y = r.filas.length ? yaEsta_(E, r) : null;
    if (y) {
      if (usados.has(y.encargo.encargo_id)) r.problema = 'Repite trabajadores de «' + y.encargo.nombre + '», que ya viene en otro archivo.';
      else if (y.encargo.entregado_en) r.problema = '«' + y.encargo.nombre + '» ya está entregada: devuélvela antes de actualizarla.';
      usados.add(y.encargo.encargo_id); r.ya = y; r.junta = juntar_(y, r.filas); return r;
    }
    if (ya.has(k)) r.problema = 'Ya hay un encargo con ese nombre.'; ya.add(k); return r;
  });
  if (!v_(data.confirmar)) return { vista_previa: true, items: L.map((r, i) => ({ nombre: r.nombre, filas: r.filas.length, avisos: r.avisos, problema: r.problema, corrido: r.corrido, traen: r.traen || 0, columnas: (r.columnas || []).map((c) => c.t), unida: r.unida || '', fuera: r.fuera.length, apuntes: r.apuntes, partes: tipo === 'T' && !(items[i] || {}).partida ? partir_((items[i] || {}).texto) : null,
    actualiza: r.ya ? { nombre: r.ya.encargo.nombre, responsable_email: r.ya.encargo.responsable_email, calzan: r.junta.con.filter((y) => y.f).length, nuevas: r.junta.con.filter((y) => !y.f).length, sobran: r.junta.sobran.length, notas: r.junta.con.filter((y) => y.f && delControl_(y.f)).length } : null })) };
  const malo = L.find((r) => r.problema); if (malo) return invalido_((malo.nombre ? malo.nombre + ': ' : '') + malo.problema);
  if (!esDia_(data.plazo) || data.plazo < hoy_()) return invalido_('Elige un plazo desde hoy.');
  if (items.some((x, i) => !L[i].unida && !eq.has(correo_(x.responsable_email)))) return invalido_('Falta elegir a quién va cada encargo.');
  const cli = tipo === 'T' ? MT.clientes_(db) : [];
  return junto_(db, () => {
    L.forEach((r, i) => {
      if (r.unida) return null;
      if (r.ya) return actualizar_(db, a, r, items[i]);
      const x = items[i], c = tipo === 'T' ? MT.clienteDe_(cli, r.nombre, '') : null;
      const e = nuevo_(db, a, { tipo, nombre: r.nombre, rut: (c && c.rut) || r.rut || '', apuntes: JSON.stringify(r.apuntes || []), cliente_id: c ? c.cliente_id : '', responsable_email: correo_(x.responsable_email), plazo: data.plazo, archivo: texto_(x.archivo, 160), columnas: JSON.stringify(r.columnas || []) });
      r.filas.forEach((p, j) => {
        const { mar, obs, duda } = anotado_(p), q = datos_(p);
        // Lo que ya venía anotado en la planilla se conserva; no cuenta para los tiempos.
        const f = pon_(db, 'EN_FILAS', nuevaFila_(e.encargo_id, j + 1, q, { nota: p.nota || '', marca: mar, obs, marcada_por: mar ? e.responsable_email : '', marcada_en: mar ? ahora_() : '' }));
        if (mar === 'D') pon_(db, 'EN_DUDAS', { duda_id: id_('ed'), encargo_id: e.encargo_id, fila_id: f.fila_id, usuario_email: e.responsable_email, motivo: motivoDe_(duda), texto: duda, estado: 'ABIERTA', respuesta: '', creada_en: ahora_(), consultada_en: '', respondida_en: '', activo: 'TRUE' });
      });
      if (tipo === 'T') ponFuera_(db, e, r, r.filas.length);
      hist_(db, a, e.encargo_id, '', 'ENTREGA_A', e.responsable_email + ' · ' + r.filas.length + ' filas · plazo ' + data.plazo);
    });
    return { ok: true, creados: L.filter((r) => !r.ya && !r.unida).length, actualizados: L.filter((r) => r.ya).length };
  });
}
function datos_(p) { const q = Object.assign({}, p); ['mar', 'jus', 'nota'].forEach((k) => delete q[k]); return q; }
/** Agrega a quienes la lista anotó en GDE y no en el Excel, cada quien con su consulta. */
function ponFuera_(db, e, r, orden) {
  r.fuera.forEach((p) => {
    const q = parecido_(p, r.filas), f = pon_(db, 'EN_FILAS', nuevaFila_(e.encargo_id, ++orden, { nom: p.nom, rut: p.rut, dv: p.dv, cc: p.cc, estado: p.estado }, { fuera: 'TRUE', nota: p.nota || '' }));
    consultaFuera_(db, e, f.fila_id, '', q ? 'En GDE figura con el RUT ' + p.rut + '-' + p.dv + ' y el Excel trae ' + q.rut + '-' + q.dv + ' para ' + nombre_(q) + '. ' + (MT.rutOk_(q.rut, q.dv) && !MT.rutOk_(p.rut, p.dv) ? 'El de GDE no es válido. ' : '') + '¿Es la misma persona? ¿Cuál es el RUT correcto?' : '');
  });
}
/** Marcas que no puso una persona del equipo en SIGSO: vienen del control anterior. */
function delControl_(f) { return !!f.marca && !/@/.test(f.marcada_por); }
function actualizar_(db, a, r, x) {
  const e = r.ya.encargo, para = correo_(x.responsable_email) || e.responsable_email, F = {}; vivas_(db, 'EN_FILAS').forEach((f) => { F[f.fila_id] = f; });
  let orden = r.ya.filas.reduce((n, f) => Math.max(n, f.orden), 0);
  r.junta.con.forEach(({ p, f }) => {
    const n = anotado_(p), q = datos_(p), dice = p.nota || '';
    const duda = (fila) => pon_(db, 'EN_DUDAS', { duda_id: id_('ed'), encargo_id: e.encargo_id, fila_id: fila, usuario_email: para, motivo: motivoDe_(n.duda), texto: n.duda, estado: 'ABIERTA', respuesta: '', creada_en: ahora_(), consultada_en: '', respondida_en: '', activo: 'TRUE' });
    const marca = { marca: n.mar, obs: n.obs, marcada_por: n.mar ? para : '', marcada_en: n.mar ? ahora_() : '' };
    if (!f) { const y = pon_(db, 'EN_FILAS', nuevaFila_(e.encargo_id, ++orden, q, Object.assign({ nota: dice }, marca))); if (n.mar === 'D') duda(y.fila_id); return; }
    const c = { datos: JSON.stringify(q) }, crudo = F[f.fila_id]; if (crudo.gde) c.gde = JSON.stringify(compara_(r.ya.crudo, { datos: c.datos }, json_(crudo.gde, {})));
    // Lo que vino del control anterior pasa a nota; la marca es la de quien revisa. Una respuesta ya recibida no se toca.
    if (f.fuera) c.fuera = 'FALSE';
    const suya = f.fuera && f.duda && f.duda.texto === FUERA_Q, igual = f.marca === n.mar && (n.mar === 'D' ? !!f.duda && f.duda.texto === n.duda : !!f.obs || !n.obs);
    // Sin marca nueva, lo que ya traía un Excel anterior se queda como estaba.
    if ((!crudo.evento_id || suya) && !f.respondida && !(igual && f.marca && !delControl_(f)) && (delControl_(f) || !f.marca || suya || n.mar)) {
      const d = f.marca === 'D' && f.duda && ABIERTAS.includes(f.duda.estado) ? f.duda : null, nota = !delControl_(f) ? '' : d ? d.texto : f.obs;
      if (d) cambia_(db, 'EN_DUDAS', d.duda_id, { estado: 'ANULADA' });
      Object.assign(c, marca, { nota: [f.nota, nota].filter(Boolean).join(' ') });
      if (n.mar === 'D') duda(f.fila_id);
    }
    const nota = c.nota === undefined ? f.nota : c.nota; if (dice && !String(nota).includes(dice)) c.nota = [nota, dice].filter(Boolean).join(' ');
    cambia_(db, 'EN_FILAS', f.fila_id, c);
  });
  // Quien ya estaba como «en GDE y no en el Excel» sin pregunta también se consulta.
  const calza = new Set(r.junta.con.filter((y) => y.f).map((y) => y.f.fila_id));
  r.ya.filas.filter((f) => f.fuera && !f.marca && !calza.has(f.fila_id)).forEach((f) => consultaFuera_(db, { encargo_id: e.encargo_id, responsable_email: para }, f.fila_id));
  const hay = new Set(r.ya.filas.map((f) => f.datos.rut)); r.fuera = r.fuera.filter((p) => !hay.has(p.rut)); ponFuera_(db, { encargo_id: e.encargo_id, responsable_email: para }, r, orden);
  cambia_(db, 'EN_ENCARGOS', e.encargo_id, { apuntes: JSON.stringify([...new Set((e.apuntes || []).concat(r.apuntes))]), rut: e.rut || r.rut, columnas: JSON.stringify(r.columnas || []), archivo: texto_(x.archivo, 160), responsable_email: para });
  hist_(db, a, e.encargo_id, '', 'ACTUALIZA', r.junta.con.length + ' filas' + (para !== e.responsable_email ? ' · pasa a ' + para : ''));
}
function nuevo_(db, a, d) { return pon_(db, 'EN_ENCARGOS', Object.assign({ encargo_id: id_('en'), tipo: 'T', nombre: '', rut: '', cliente_id: '', responsable_email: '', plazo: '', archivo: '', obras: '[]', columnas: '[]', apuntes: '[]', enviado_en: '', cruce_en: '', muestra: '[]', entregado_en: '', cerrado_en: '', cerrado_por: '', devoluciones: 0, origen: '', activo: 'TRUE', creado_en: ahora_(), creado_por: a.email }, d)); }

/** Cambiar de persona, plazo o nombre, o quitarlo si nadie lo empezó. */
function editarEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  data = data || {};
  const e = encargo_(db, s.a, data.encargo_id); if (!e) return prohibido_(NO_ES);
  if (v_(data.quitar)) {
    if (vivas_(db, 'EN_FILAS').some((f) => f.encargo_id === e.encargo_id && f.marca)) return invalido_('Ya tiene filas marcadas: no se puede quitar.');
    cambia_(db, 'EN_ENCARGOS', e.encargo_id, { activo: 'FALSE' }); hist_(db, s.a, e.encargo_id, '', 'QUITA', e.nombre); return { ok: true };
  }
  if (e.cerrado_en) return invalido_('El encargo está cerrado.');
  const c = {}, r = correo_(data.responsable_email), n = texto_(data.nombre, 160);
  if (data.responsable_email !== undefined && r !== correo_(e.responsable_email)) { if (!equipo_(db).some((x) => x.usuario_email === r)) return invalido_('Esa persona no está en el equipo.'); c.responsable_email = r; }
  if (data.plazo !== undefined && data.plazo !== e.plazo) { if (!esDia_(data.plazo)) return invalido_('Ese plazo no es una fecha.'); c.plazo = data.plazo; }
  if (data.nombre !== undefined && n !== e.nombre) { if (!n) return invalido_('Escribe el nombre.'); c.nombre = n; }
  if (Object.keys(c).length) { cambia_(db, 'EN_ENCARGOS', e.encargo_id, c); hist_(db, s.a, e.encargo_id, '', 'CAMBIA', Object.keys(c).map((k) => k.replace('_email', '') + ': ' + c[k]).join(' · ')); }
  return { ok: true };
}
function ajustarEncargos(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  const n = Number((data || {}).meta);
  if (!Number.isInteger(n) || n < 1 || n > 5000) return invalido_('Escribe cuántas empresas son en total.');
  if (leer_(db, 'EN_AJUSTES').some((x) => x.clave === 'meta')) cambia_(db, 'EN_AJUSTES', 'meta', { valor: n }); else pon_(db, 'EN_AJUSTES', { clave: 'meta', valor: n });
  return { ok: true };
}

// --- Listado de GDE ------------------------------------------------------------------------------------------------------
function compara_(e, x, g) { return cruce_.evaluar_(json_(x.datos, {}), g, { alias: json_(e.obras, []), hoy: hoy_(), rutOk: MT.rutOk_ }); }
/** Pone al lado de cada fila lo que dice GDE. No marca a nadie: eso lo decide la persona. */
function compararEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const { a, e } = q; if ((e.tipo || 'T') !== 'T') return invalido_('Esta lista no se compara con GDE.');
  const l = cruce_.leerListado_(data.texto);
  if (!l.cabecera || !l.cols.includes('est')) return invalido_('No se reconoció el listado. Tiene que traer al menos las columnas RUT y Estado, con sus títulos.');
  if (!l.contratos.length) return invalido_('El listado no trae a nadie con RUT.');
  if (l.contratos.length > 20000) return invalido_('El listado es demasiado grande.');
  const xs = vivas_(db, 'EN_FILAS').filter((x) => x.encargo_id === e.encargo_id), con = xs.filter((x) => json_(x.datos, {}).rut), mias = con.filter((x) => !v_(x.fuera));
  const z = cruce_.cruzar_(mias.map((x) => ({ fila_id: x.fila_id, planilla: json_(x.datos, {}) })), l.contratos, { cols: l.cols, alias: json_(e.obras, []), hoy: hoy_(), rutOk: MT.rutOk_ });
  if (!z.resumen.encontrados && !z.resumen.por_nombre) return invalido_('Nadie de este Excel está en ese listado. Revisa que sea el de ' + e.nombre + '.');
  return junto_(db, () => {
    mias.forEach((x) => cambia_(db, 'EN_FILAS', x.fila_id, { gde: JSON.stringify(z.filas[x.fila_id]) }));
    let n = xs.reduce((m, x) => Math.max(m, Number(x.orden) || 0), 0), nuevos = 0;
    const ya = new Set(con.map((x) => json_(x.datos, {}).rut));
    z.sobran.filter((s) => s.abierto && !ya.has(s.rut)).forEach((s) => { nuevos += 1; const y = pon_(db, 'EN_FILAS', nuevaFila_(e.encargo_id, ++n, { nom: s.nombre || s.rut + '-' + s.dv, rut: s.rut, dv: s.dv, cc: s.centro || '', con: s.con || '', estado: cruce_.nombreEst_(s.est) }, { fuera: 'TRUE' })); consultaFuera_(db, e, y.fila_id); });
    cambia_(db, 'EN_ENCARGOS', e.encargo_id, { cruce_en: ahora_() });
    hist_(db, a, e.encargo_id, '', 'COMPARA', z.resumen.coinciden + ' coinciden de ' + z.resumen.filas + ' · ' + nuevos + ' fuera del Excel');
    return Object.assign(entero_(db, a, e.encargo_id), { resumen: { coinciden: z.resumen.coinciden, filas: z.resumen.filas, nuevos, personas_gde: z.resumen.personas_gde } });
  });
}
/** «Es la misma obra»: GDE y el Excel la llaman distinto. */
function mismaObraEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const x = texto_(data.excel, 160), y = texto_(data.gde, 160), { a, e } = q;
  if (!norm_(x) || !norm_(y)) return invalido_('Faltan los dos nombres de la obra.');
  return junto_(db, () => {
    e.obras = JSON.stringify(json_(e.obras, []).concat([[x, y]]));
    cambia_(db, 'EN_ENCARGOS', e.encargo_id, { obras: e.obras });
    vivas_(db, 'EN_FILAS').filter((f) => f.encargo_id === e.encargo_id && f.gde).forEach((f) => cambia_(db, 'EN_FILAS', f.fila_id, { gde: JSON.stringify(compara_(e, f, json_(f.gde, {}))) }));
    hist_(db, a, e.encargo_id, '', 'OBRA', x + ' es ' + y);
    return entero_(db, a, e.encargo_id);
  });
}

// --- Entrega y control ---------------------------------------------------------------------------------------------------------
/** Al azar, pero siempre con al menos un finiquito y un ingreso si los hay: son los que más cuesta deshacer. */
function elegir_(filas) {
  const k = Math.min(filas.length, Math.max(MUESTRA_MIN, Math.ceil(filas.length * MUESTRA_PCT))), l = filas.map((f) => [crypto.randomInt(1e9), f]).sort((x, y) => x[0] - y[0]).map((x) => x[1]), r = [];
  ['F', 'I'].forEach((m) => { const f = l.find((x) => x.marca === m); if (f && r.length < k) r.push(f); });
  l.forEach((f) => { if (r.length < k && !r.includes(f)) r.push(f); });
  return r.map((f) => f.fila_id);
}
function entregarEncargo(db, data, contexto) {
  data = data || {};
  const q = paraMarcar_(db, contexto, data.encargo_id); if (q.no) return q.no;
  const x = armar_(db, (e) => e.encargo_id === q.e.encargo_id)[0];
  if (x.encargo.pendientes) return invalido_('Quedan ' + x.encargo.pendientes + ' por marcar.');
  if (x.encargo.dudas) return invalido_('Hay dudas sin responder.');
  // Lo que se devolvió vuelve a la muestra: hay que mirar que se haya corregido.
  const antes = json_(q.e.muestra, []).filter((id) => x.filas.some((f) => f.fila_id === id));
  cambia_(db, 'EN_ENCARGOS', q.e.encargo_id, { entregado_en: ahora_(), muestra: JSON.stringify(antes.length ? antes : elegir_(x.filas)) });
  hist_(db, q.a, q.e.encargo_id, '', 'ENTREGA', '');
  return { ok: true };
}
function controlarFilaEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  data = data || {};
  const e = encargo_(db, s.a, data.encargo_id); if (!e) return prohibido_(NO_ES);
  if (!e.entregado_en || e.cerrado_en) return invalido_('El encargo no está por revisar.');
  const f = vivas_(db, 'EN_FILAS').find((x) => x.encargo_id === e.encargo_id && x.fila_id === data.fila_id), t = texto_(data.texto, 1000), bien = v_(data.bien);
  if (!f) return invalido_('Esa fila ya no está en el encargo.');
  if (!bien && !t) return invalido_('Escribe qué hay que corregir.');
  const m = json_(e.muestra, []);
  if (!m.includes(f.fila_id)) cambia_(db, 'EN_ENCARGOS', e.encargo_id, { muestra: JSON.stringify(m.concat(f.fila_id)) });
  cambia_(db, 'EN_FILAS', f.fila_id, { control: bien ? 'BIEN' : 'MAL|' + t, primero: f.primero || (bien ? 'BIEN' : 'MAL') });
  return entero_(db, s.a, e.encargo_id);
}
function decidirEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  data = data || {};
  const a = s.a, e = encargo_(db, a, data.encargo_id); if (!e) return prohibido_(NO_ES);
  const fs = vivas_(db, 'EN_FILAS').filter((f) => f.encargo_id === e.encargo_id), malas = fs.filter((f) => /^MAL\|/.test(f.control || '')), m = json_(e.muestra, []);
  if (data.accion === 'REABRIR') {
    if (!e.cerrado_en) return invalido_('El encargo no está cerrado.');
    return junto_(db, () => { cambia_(db, 'EN_ENCARGOS', e.encargo_id, { cerrado_en: '', cerrado_por: '', entregado_en: '' }); MT.marcarParte_(db, a, e.cliente_id, false); hist_(db, a, e.encargo_id, '', 'REABRE', ''); return { ok: true }; });
  }
  if (!e.entregado_en || e.cerrado_en) return invalido_('El encargo no está por revisar.');
  if (data.accion === 'DEVOLVER') {
    if (!malas.length) return invalido_('Marca primero qué hay que corregir.');
    return junto_(db, () => {
      fs.forEach((f) => { if (f.control) cambia_(db, 'EN_FILAS', f.fila_id, /^MAL\|/.test(f.control) ? { corregir: f.control.slice(4), pedido: f.control.slice(4), control: '' } : {}); });
      cambia_(db, 'EN_ENCARGOS', e.encargo_id, { entregado_en: '', devoluciones: (Number(e.devoluciones) || 0) + 1 }); hist_(db, a, e.encargo_id, '', 'DEVUELVE', malas.length + ' por corregir'); return { ok: true };
    });
  }
  if (data.accion !== 'CERRAR') return invalido_('Esa acción no existe.');
  if (malas.length) return invalido_('Hay errores en la muestra: devuélvelo para corregir.');
  const faltan = m.filter((id) => !fs.some((f) => f.fila_id === id && f.control === 'BIEN')).length;
  if (faltan) return invalido_('Te ' + (faltan === 1 ? 'falta 1 persona' : 'faltan ' + faltan + ' personas') + ' por comprobar.');
  return junto_(db, () => { cambia_(db, 'EN_ENCARGOS', e.encargo_id, { cerrado_en: ahora_(), cerrado_por: a.email }); if ((e.tipo || 'T') === 'T') MT.marcarParte_(db, a, e.cliente_id, true); hist_(db, a, e.encargo_id, '', 'CIERRA', ''); return { ok: true }; });
}

// --- Dudas -------------------------------------------------------------------------------------------------------------------------
function responderDudaEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  data = data || {};
  // Una respuesta para varias personas (duda_id, respuesta) o cada una con la suya (respuestas: [{ duda_id, respuesta }]).
  const resp = new Map(Array.isArray(data.respuestas) ? data.respuestas.map((x) => [(x || {}).duda_id, texto_((x || {}).respuesta, 2000)]) : [].concat(data.duda_id || []).map((id) => [id, texto_(data.respuesta, 2000)]));
  const l = vivas_(db, 'EN_DUDAS').filter((x) => resp.has(x.duda_id)), d = l[0];
  if (!d || l.length !== resp.size || l.some((x) => !ABIERTAS.includes(x.estado))) return invalido_('Esa duda ya no está abierta.');
  if ([...resp.values()].some((t) => !t)) return invalido_('Escribe la respuesta.');
  return junto_(db, () => {
    l.forEach((x) => cambia_(db, 'EN_DUDAS', x.duda_id, { estado: 'RESPONDIDA', respuesta: resp.get(x.duda_id), respondida_en: ahora_() }));
    if (v_(data.siempre) && !data.respuestas) pon_(db, 'EN_REGLAS', { regla_id: id_('er'), motivo: d.motivo, texto: resp.get(d.duda_id), activo: 'TRUE', creada_en: ahora_(), creada_por: s.a.email });
    l.forEach((x) => hist_(db, s.a, x.encargo_id, x.fila_id, 'RESPONDE', resp.get(x.duda_id))); return { ok: true, n: l.length };
  });
}
// --- El Excel de revisión: lo que se respondió en la reunión y lo que se vio en GDE ---------------------------------------------------
const GENERICAS = new Set('construcciones constructora construccion ingenieria pavimentos asfalticos servicios spa ltda limitada eirl sociedad empresa'.split(' '));
const propias_ = (t) => norm_(t).split(' ').filter((w) => w.length > 2 && !GENERICAS.has(w));
/** Las hojas con título en alguna de las primeras filas → { nombre: [{ columna: valor }] }. */
function hojasRevision_(hojas) {
  const r = {};
  [].concat(hojas || []).slice(0, 30).forEach((h) => {
    const L = String((h || {}).texto || '').slice(0, 2e6).split('\n').map((l) => l.split('\t').map((c) => c.trim())), i = L.slice(0, 12).findIndex((c) => c.some((x) => norm_(x) === 'rut') && c.some((x) => norm_(x) === 'empresa')); if (i < 0) return;
    const C = L[i].map(norm_); r[norm_(h.hoja)] = L.slice(i + 1).filter((c) => c.some(Boolean)).map((c) => { const o = {}; C.forEach((t, j) => { if (t && o[t] === undefined) o[t] = texto_(c[j], 1500); }); return o; });
  });
  return r;
}
/** Muestra (y con confirmar, guarda) lo que el Excel de revisión dice de cada trabajador. Se puede subir de nuevo: no repite nada. */
function cargarRevisionEncargos(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  const H = hojasRevision_((data || {}).hojas), de = (re) => Object.keys(H).filter((k) => re.test(k)).reduce((l, k) => l.concat(H[k]), []);
  const control = de(/^control/), reunion = de(/^reunion/), dudas = de(/^dudas/), fuera = de(/^en gde/), detalle = de(/^detalle/);
  if (!control.length && !reunion.length) return invalido_('Ese Excel no trae las hojas «Control» ni «Reunión».');
  const rut = (x) => String(x.rut || '').replace(/[.\s°]/g, '').split('-')[0], todas = [...control, ...reunion, ...dudas, ...fuera, ...detalle], largas = [...new Set([...reunion, ...dudas, ...fuera, ...detalle].map((x) => x.empresa).filter(Boolean))];
  // «Edifica» en una hoja y «CONSTRUCTORA EDIFICA SPA» en otra son la misma empresa.
  const larga = (e) => largas.find((t) => norm_(t) === norm_(e)) || largas.find((t) => { const w = propias_(t); const q = propias_(e); return q.length > 0 && q.every((x) => w.includes(x)); }) || e;
  const E = armar_(db, (e) => (e.tipo || 'T') === 'T'), ya = {}, sin = new Set();
  const enc = (empresa) => {
    const t = larga(empresa); if (ya[t] !== undefined) return ya[t];
    const w = propias_(t), rs = new Set([...detalle, ...dudas, ...reunion].filter((x) => larga(x.empresa) === t).map(rut).filter(Boolean)), n = (x) => new Set(x.filas.map((f) => f.datos.rut).filter((r) => rs.has(r))).size;
    ya[t] = E.find((x) => { const q = propias_(x.encargo.nombre); return w.length > 0 && w.every((y) => q.includes(y)); }) || E.slice().sort((x, y) => n(y) - n(x)).find((x) => rs.size > 1 && n(x) * 2 >= rs.size) || null;
    if (!ya[t]) sin.add(t); return ya[t];
  };
  const fechas = (t) => (String(t).match(/\d{2}\/\d{2}\/\d{4}/g) || []).map((d) => d.split('/').reverse().join('-'));
  /** Con dos contratos, la fila es la de las fechas que nombra el texto; si no, la que tiene duda; si no, la más reciente. */
  const fila = (x, r, txt) => { const l = x.filas.filter((f) => f.datos.rut === r).sort((a, b) => String(b.datos.con || '').localeCompare(String(a.datos.con || ''))), d = fechas(txt); return l.find((f) => d.includes(f.datos.con)) || l.find((f) => d.includes(f.datos.fq)) || l.find((f) => f.marca === 'D') || l[0]; };
  const P = new Map(), noEsta = [], nuevas = [], apuntes = new Map(), une = (l) => l.filter(Boolean).map((t) => t.trim()).map((t) => (/[.?!]$/.test(t) ? t : t + '.')).join(' ');
  const plan = (x, f) => { if (!P.has(f.fila_id)) P.set(f.fila_id, { x, f, notas: [] }); return P.get(f.fila_id); }, contestada = {}, vistos = new Set();
  reunion.forEach((q) => { const r = rut(q); if (r && q.respuesta && !/^sin respuesta/i.test(q.respuesta)) contestada[larga(q.empresa) + r] = q; });
  control.forEach((q) => {
    if (!q.trabajador || !q['que hacer o preguntar']) return; const r = rut(q), hecho = q.avance && !/^(pendiente|en curso|consult)/.test(norm_(q.avance));
    if (!r && hecho) return;
    if (!r) { E.filter((x) => { const w = propias_(x.encargo.nombre), k = String(q.empresa).split(/\s+y\s+|,/).map(propias_); return k.some((v) => v.length && v.every((y) => w.includes(y))); }).forEach((x) => { const l = apuntes.get(x) || []; l.push(texto_(q.trabajador + ': ' + une([q.situacion, q['que hacer o preguntar']]), 300)); apuntes.set(x, l); }); return; }
    const x = enc(q.empresa); if (!x) return; const f = fila(x, r, q.situacion + ' ' + q['que hacer o preguntar']); if (!f) { noEsta.push(q.trabajador + ' (' + x.encargo.nombre + ')'); return; }
    const p = plan(x, f), c = contestada[larga(q.empresa) + r]; vistos.add(larga(q.empresa) + r); if (c) p.notas.push('En la reunión: ' + une([c.respuesta])); if (q.comentario) p.notas.push(q.comentario);
    const t = texto_(une([q.situacion, q['que hacer o preguntar']]), 2000); if (hecho) p.notas.push(t); else if (/^se puede/.test(norm_(q.estado))) p.responde = t; else p.pregunta = t;
  });
  const resuelve = (q, t) => { const r = rut(q), k = larga(q.empresa) + r; if (!r || !t || vistos.has(k)) return; const x = enc(q.empresa), f = x && fila(x, r, t); if (!f) return; if (f.duda && f.duda.respuesta === t) { vistos.add(k); return; } vistos.add(k); const p = plan(x, f); if (f.marca === 'D' && !f.respondida) p.responde = t; else p.notas.push(t); };
  reunion.forEach((q) => { if (contestada[larga(q.empresa) + rut(q)] === q) resuelve(q, 'En la reunión: ' + une([q.respuesta, /^nada/i.test(q['que falta'] || '') ? '' : q['que falta']])); });
  dudas.forEach((q) => { if (/^resuelto/i.test(q.respuesta || '')) resuelve(q, q.respuesta); });
  const cita = control.map((q) => q.situacion).join(' ');
  fuera.forEach((q) => {
    const r = rut(q), est = q['estado en gde anotado'] || '', x = r && enc(q.empresa); if (!x || /^finiquit/.test(norm_(est))) return;
    const f = x.filas.find((y) => y.datos.rut === r), t = texto_(une([String(q.observacion || '').replace(/^Está activo en GDE y no viene en el Excel: [^.]*\.\s*/, '')]), 1000);
    if (f) { if (cita.includes(r + '-') && f.fuera) plan(x, f).responde = 'Es la segunda ficha de otra persona de la lista: se ve en la fila de esa persona.'; else if (t && !vistos.has(larga(q.empresa) + r)) plan(x, f).notas.push(t); return; }
    if (!cita.includes(r + '-') && !nuevas.some((y) => y.x === x && y.p.rut === r)) nuevas.push({ x, p: { rut: r, dv: String(q.rut).split('-')[1] || '', nom: q.trabajador, estado: est, cc: q['centro de costo en gde'] || '', nota: t } });
  });
  detalle.forEach((q) => { const r = rut(q), t = q['detalle gde']; if (!r || !t || vistos.has(larga(q.empresa) + r)) return; const x = enc(q.empresa), con = /^\d{5}/.test(q['fecha contrato'] || '') ? new Date(Date.UTC(1899, 11, 30) + parseInt(q['fecha contrato'], 10) * 864e5).toISOString().slice(0, 10) : '', f = x && (x.filas.find((y) => y.datos.rut === r && con && y.datos.con === con) || fila(x, r, '')); if (f) plan(x, f).notas.push('En GDE: ' + t); });
  // Lo que ya se cargó antes no se repite, aunque la fila haya cambiado de marca desde entonces.
  const D = vivas_(db, 'EN_DUDAS'), dud = (id, fn) => D.some((d) => d.fila_id === id && fn(d)), abierto = (x) => !x.crudo.entregado_en && !x.crudo.cerrado_en;
  const L = [...P.values()].map((p) => { const n = [...new Set(p.notas)].filter((t) => !String(p.f.nota || '').includes(t)); let { pregunta, responde } = p; if (!abierto(p.x)) { [pregunta, responde].filter(Boolean).forEach((t) => { if (!String(p.f.nota || '').includes(t)) n.push(t); }); pregunta = responde = ''; } if (pregunta && dud(p.f.fila_id, (d) => d.texto === pregunta)) pregunta = ''; if (responde && dud(p.f.fila_id, (d) => d.respuesta === responde)) responde = ''; return { x: p.x, f: p.f, notas: n, pregunta, responde }; }).filter((p) => p.notas.length || p.pregunta || p.responde);
  const N = nuevas.filter((y) => abierto(y.x)), A = [...apuntes].map(([x, l]) => [x, l.filter((t) => !x.encargo.apuntes.includes(t))]).filter((y) => y[1].length);
  const que = (p) => ({ empresa: p.x.encargo.nombre, nombre: p.f.nombre, texto: p.pregunta || p.responde || p.notas.join(' '), cambia: (p.pregunta || p.responde) && p.f.marca && p.f.marca !== 'D' ? p.f.marca : '' });
  const r = { ok: true, preguntas: L.filter((p) => p.pregunta).map(que), respuestas: L.filter((p) => p.responde).map(que), notas: L.filter((p) => !p.pregunta && !p.responde).map(que), nuevas: N.map((y) => ({ empresa: y.x.encargo.nombre, nombre: y.p.nom, texto: y.p.estado + (y.p.cc ? ' en ' + y.p.cc : '') })), apuntes: A.reduce((n, y) => n + y[1].length, 0), sin_empresa: [...sin], sin_fila: noEsta, total: L.length + N.length + A.length, leidas: todas.length };
  if (!v_((data || {}).confirmar)) return r;
  if (!r.total) return invalido_('Todo lo de ese Excel ya está cargado.');
  return junto_(db, () => {
    L.forEach(({ x, f, notas, pregunta, responde }) => {
      const c = {}, d = D.filter((y) => y.fila_id === f.fila_id && ABIERTAS.includes(y.estado)).pop();
      if (pregunta || responde) {
        if (f.marca && f.marca !== 'D') notas.push('Antes estaba en «' + ((MARCAS.T.find((m) => m[0] === f.marca) || [])[1] || f.marca) + '».');
        const base = { texto: pregunta || (d && d.texto) || 'Revisado con la supervisión', estado: responde ? 'RESPONDIDA' : 'ABIERTA', respuesta: responde || '', respondida_en: responde ? ahora_() : '' };
        if (d) cambia_(db, 'EN_DUDAS', d.duda_id, base); else pon_(db, 'EN_DUDAS', Object.assign({ duda_id: id_('ed'), encargo_id: x.encargo.encargo_id, fila_id: f.fila_id, usuario_email: x.encargo.responsable_email, motivo: 'OTRO', creada_en: ahora_(), consultada_en: '', activo: 'TRUE' }, base));
        Object.assign(c, { marca: 'D', marcada_por: s.a.email, marcada_en: ahora_(), evento_id: 'REVISION' });
      }
      if (notas.length) c.nota = texto_([f.nota].concat(notas).filter(Boolean).join(' '), 3000);
      cambia_(db, 'EN_FILAS', f.fila_id, c); hist_(db, s.a, x.encargo.encargo_id, f.fila_id, 'REVISION', pregunta || responde || notas.join(' '));
    });
    E.forEach((x) => { const l = N.filter((y) => y.x === x).map((y) => y.p); if (l.length) ponFuera_(db, x.crudo, { fuera: l, filas: x.filas.filter((f) => !f.fuera).map((f) => f.datos) }, x.filas.reduce((n, f) => Math.max(n, f.orden), 0)); });
    A.forEach(([x, l]) => cambia_(db, 'EN_ENCARGOS', x.encargo.encargo_id, { apuntes: JSON.stringify(x.encargo.apuntes.concat(l)) }));
    return r;
  });
}
/** SIGSO no envía el correo: la supervisión lo copia, lo manda y aquí queda anotado. */
function consultarDudasEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  const ids = new Set([].concat((data || {}).dudas || [])), l = vivas_(db, 'EN_DUDAS').filter((x) => ids.has(x.duda_id) && x.estado === 'ABIERTA');
  if (!l.length) return invalido_('Elige al menos una duda.');
  return junto_(db, () => { l.forEach((d) => cambia_(db, 'EN_DUDAS', d.duda_id, { estado: 'CONSULTADA', consultada_en: ahora_() })); hist_(db, s.a, '', '', 'CONSULTA', l.length + ' dudas'); return { ok: true, n: l.length }; });
}
/** Una anotación corta («Consultar+C.costos») se entiende puertas adentro; hacia afuera va como pregunta. */
function pregunta_(d) {
  const t = String(d.texto || '').trim(), n = norm_(t);
  if (t.length > 70 || /[?¿]/.test(t) || !/^(consult|ingresar|c ?costo)/.test(n)) return t;
  if (/costo|centro/.test(n)) return '¿Cuál es el centro de costo correcto?';
  if (/cargo/.test(n)) return '¿Cuál es el cargo correcto?';
  if (/dupe|dos veces|repetid|duplicad/.test(n)) return 'La persona aparece con dos contratos. ¿Cuál queda vigente y con qué fecha y causal termina el otro?';
  if (/anterior|sin finiquitar/.test(n)) return 'Tiene un contrato anterior sin finiquitar en GDE. ¿Con qué fecha y causal se cierra?';
  return t;
}
/** Una pregunta, una vez, con todas las personas a las que se refiere. */
function porPregunta_(l) { const g = new Map(); l.forEach((f) => { const t = pregunta_(f.duda), k = norm_(t); if (!g.has(k)) g.set(k, { texto: t, filas: [] }); g.get(k).filas.push(f); }); return [...g.values()].sort((x, y) => y.filas.length - x.filas.length); }
/**
 * Lo que se responde a la empresa, por empresa y en un solo archivo: 1) las dudas sin respuesta y 2) quienes están en GDE y no
 * venían en el Excel (lo pide el manual). Word para adjuntar o texto para pegar. SIGSO no lo envía.
 */
function documentoEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  data = data || {};
  const ids = new Set([].concat(data.encargos || []));
  const abierta = (f) => f.marca === 'D' && !!f.duda && ABIERTAS.includes(f.duda.estado), deFuera = (f) => f.fuera && f.duda.texto === FUERA_Q;
  const E = armar_(db, (e) => ids.has(e.encargo_id)).map((x) => ({ id: x.encargo.encargo_id, crudo: x.crudo, nombre: x.encargo.nombre, L: x.encargo.tipo === 'L', dudas: x.filas.filter((f) => abierta(f) && !deFuera(f)), fuera: x.encargo.tipo === 'L' ? [] : x.filas.filter((f) => f.fuera && (!f.marca || (abierta(f) && deFuera(f)))), todas: x.filas.filter((f) => f.marca === 'D' && f.duda && f.duda.estado === 'ABIERTA') })).filter((x) => x.dudas.length || x.fuera.length).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  if (!E.length) return invalido_(ids.size ? 'Las empresas elegidas no tienen dudas ni personas fuera del Excel.' : 'Elige al menos una empresa.');
  E.forEach((x) => { x.preguntas = porPregunta_(x.dudas); });
  const puntos = (f) => (f.datos.rut ? String(f.datos.rut).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + (f.datos.dv || '') : ''), suma = (fn) => E.reduce((n, x) => n + fn(x), 0), np = suma((x) => x.preguntas.length), nd = suma((x) => x.dudas.length), nf = suma((x) => x.fuera.length);
  const T2 = 'Figuran en GDE y no vienen en el Excel', P2 = '¿Siguen trabajando? Si no, indicar fecha y causal de término.';
  const nombre = (E.length === 1 ? 'Consultas ' + E[0].nombre : 'Consultas de ' + E.length + ' empresas') + ' ' + fecha_(hoy_()), r = { ok: true, dudas: nd, fuera: nf };
  if (data.formato === 'TEXTO') {
    const uno = (f) => '   - ' + [f.nombre + (puntos(f) ? ', RUT ' + puntos(f) : ''), f.datos.cc].filter(Boolean).join(', ');
    r.texto = 'Hola:\n\nPara seguir con el ingreso del personal en GDE necesitamos su respuesta sobre lo siguiente.\n' + E.map((x) => '\n' + x.nombre.toUpperCase() + '\n' + x.preguntas.map((g, k) => '\n' + (k + 1) + '. ' + g.texto + '\n' + g.filas.map(uno).join('\n') + '\n').join('') + (x.fuera.length ? '\n' + (x.preguntas.length + 1) + '. ' + T2 + '. ' + P2 + '\n' + x.fuera.map(uno).join('\n') + '\n' : '')).join('') + '\nQuedamos atentos.\nSaludos.';
  } else {
    const col = (l) => l.map(([titulo, ancho]) => ({ titulo, ancho })), b = [{ tipo: 'titulo', texto: E.length === 1 ? E[0].nombre : 'Consultas sobre el personal' }, { tipo: 'tenue', texto: 'Ingreso de personal en GDE · ' + fecha_(hoy_()) }, { tipo: 'p', texto: 'Para seguir con el ingreso necesitamos resolver ' + [np ? np + (np === 1 ? ' pregunta' : ' preguntas') : '', nf ? 'confirmar ' + nf + (nf === 1 ? ' persona que figura' : ' personas que figuran') + ' en GDE y no en el Excel' : ''].filter(Boolean).join(' y ') + '. Se puede responder en la última columna de cada tabla.' }];
    if (E.length > 1) b.push({ tipo: 'tabla', columnas: col([['Empresa', 4638], ['Preguntas', 1500], ['Personas', 1500], ['En GDE y no en el Excel', 2000]]), filas: E.map((x) => [x.nombre, x.preguntas.length, x.dudas.length, x.fuera.length]).concat([['Total', np, nd, nf]]) });
    E.forEach((x) => {
      if (E.length > 1) b.push({ tipo: 'h1', texto: x.nombre });
      x.preguntas.forEach((g, k) => b.push({ tipo: 'pregunta', texto: (k + 1) + '. ' + g.texto }, { tipo: 'tabla', columnas: col([[x.L ? 'Ítem' : 'Trabajador', 3150], [x.L ? 'Detalle' : 'RUT', 1450], [x.L ? '' : 'Centro de costo', 2238], ['Respuesta', 2800]]), filas: g.filas.map((f) => [f.nombre, x.L ? f.datos.det || '' : puntos(f), f.datos.cc || '', '']) }));
      if (x.fuera.length) b.push({ tipo: 'pregunta', texto: (x.preguntas.length + 1) + '. ' + T2 + '. ' + P2 }, { tipo: 'tabla', columnas: col([['Trabajador', 3150], ['RUT', 1450], ['Centro en GDE', 2238], ['Respuesta', 2800]]), filas: x.fuera.map((f) => [f.nombre, puntos(f), f.datos.cc || '', '']) });
    });
    const W = require('./docxSimple');
    Object.assign(r, { nombre_archivo: nombre.replace(/[\\/:*?"<>|]+/g, ' ') + '.docx', mime: W.MIME_DOCX, contenido_base64: W.construirDocx_({ titulo: nombre, bloques: b, pie: 'Contiene datos personales: compartir solo con quien corresponda' }).toString('base64') });
  }
  junto_(db, () => {
    if (v_(data.consultar)) E.forEach((x) => { x.fuera.filter((f) => !f.marca).forEach((f) => consultaFuera_(db, x.crudo, f.fila_id, 'CONSULTADA')); x.todas.forEach((f) => cambia_(db, 'EN_DUDAS', f.duda.duda_id, { estado: 'CONSULTADA', consultada_en: ahora_() })); cambia_(db, 'EN_ENCARGOS', x.id, { enviado_en: ahora_() }); });
    E.forEach((x) => hist_(db, s.a, x.id, '', 'DOCUMENTO', x.dudas.length + ' dudas · ' + x.fuera.length + ' fuera del Excel'));
  });
  return r;
}
function quitarReglaEncargo(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  const r = vivas_(db, 'EN_REGLAS').find((x) => x.regla_id === (data || {}).regla_id); if (!r) return invalido_('Esa respuesta ya no está.');
  cambia_(db, 'EN_REGLAS', r.regla_id, { activo: 'FALSE' }); return { ok: true };
}

// --- Reporte --------------------------------------------------------------------------------------------------------------------------
function getReporteEncargos(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  data = data || {};
  const de = esDia_(data.desde) ? data.desde : '', a_ = esDia_(data.hasta) ? data.hasta : '', entra = (iso) => { const x = dia_(iso); return !!x && (!de || x >= de) && (!a_ || x <= a_); };
  const todo = armar_(db), P = {}, prom = (l) => (l.length ? l.reduce((n, x) => n + x, 0) / l.length : null);
  const ev = leer_(db, 'EN_EVENTOS').filter((x) => entra(x.fecha)), dud = leer_(db, 'EN_DUDAS').filter((d) => d.estado !== 'ANULADA' && entra(d.creada_en));
  const tipo = {}; todo.forEach((x) => { tipo[x.encargo.encargo_id] = x.encargo.tipo; });
  equipo_(db).filter((x) => x.rol !== 'SUPERVISOR' || ev.some((y) => correo_(y.usuario_email) === x.usuario_email)).forEach((x) => { P[x.usuario_email] = x.nombre; });
  const dias = [...new Set(ev.filter((x) => x.tipo === 'MARCA').map((x) => dia_(x.fecha)))].sort();
  const personas = Object.keys(P).map((em) => {
    const mios = ev.filter((x) => correo_(x.usuario_email) === em), marcas = mios.filter((x) => x.tipo === 'MARCA' && v_(x.activo)), solas = marcas.filter((x) => !v_(x.junta) && Number(x.seg) > 0 && tipo[x.encargo_id] === 'T');
    const term = todo.filter((x) => x.encargo.responsable_email === em && x.encargo.entregado_en && entra(x.encargo.entregado_en)), filas = new Set(marcas.map((x) => x.fila_id));
    const comp = todo.reduce((l, x) => l.concat(x.encargo.responsable_email === em ? x.filas.filter((f) => f.primero && entra(x.encargo.entregado_en || x.encargo.cerrado_en || ahora_())) : []), []), d = dud.filter((x) => correo_(x.usuario_email) === em).length;
    return { email: em, nombre: P[em], terminados: term.length, filas: filas.size, seg: mios.reduce((n, x) => n + (Number(x.seg) || 0), 0), seg_encargo: prom(term.map((x) => x.encargo.seg)), comprobadas: comp.length, bien: comp.filter((f) => f.primero === 'BIEN').length, dudas: d, a_tiempo: term.filter((x) => !x.encargo.plazo || dia_(x.encargo.entregado_en) <= x.encargo.plazo).length,
      por_marca: MARCAS.T.map(([k]) => { const l = solas.filter((x) => x.marca === k); return { marca: k, n: l.length, seg: prom(l.map((x) => Number(x.seg))) }; }),
      por_dia: dias.map((q) => { const l = solas.filter((x) => x.marca === 'R' && dia_(x.fecha) === q); return l.length >= 3 ? Math.round(prom(l.map((x) => Number(x.seg)))) : null; }) };
  });
  const mot = {}; dud.forEach((d) => { mot[d.motivo] = (mot[d.motivo] || 0) + 1; });
  return { personas, dias, dudas: Object.keys(mot).map((k) => ({ motivo: k, n: mot[k] })).sort((x, y) => y.n - x.n), con_regla: reglas_(db).map((r) => r.motivo),
    encargos: todo.map((x) => x.encargo).filter((e) => e.entregado_en && entra(e.entregado_en) && e.seg > 0).map((e) => ({ encargo_id: e.encargo_id, nombre: e.nombre, responsable_email: e.responsable_email, total: e.total, seg: e.seg })).sort((x, y) => y.seg - x.seg) };
}

// --- Descargar --------------------------------------------------------------------------------------------------------------------------
const COLS = [['rut', 'RUT'], ['dv', 'DV'], ['a1', '1er Apellido'], ['a2', '2do Apellido'], ['n', 'Nombres'], ['con', 'Fecha Contrato'], ['su', 'Sueldo Base'], ['cc', 'C. Costos'], ['car', 'Cargo'], ['fin', 'Fecha Fin Plazo'], ['fq', 'Fecha Finiquito'], ['cau', 'Causal'], ['nac', 'Fecha Nacimiento'], ['afp', 'AFP'], ['sal', 'Salud']];
/** La misma planilla, con la marca y la observación al lado. */
function exportarEncargo(db, data, contexto) {
  const a = acceso_(db, contexto); if (!a.ve) return prohibido_();
  const e = encargo_(db, a, (data || {}).encargo_id); if (!e) return prohibido_(NO_ES);
  const x = armar_(db, (y) => y.encargo_id === e.encargo_id)[0], tipo = x.encargo.tipo, nom = {}; equipo_(db).forEach((p) => { nom[p.usuario_email] = p.nombre; });
  const M = (k) => (MARCAS[tipo].find((y) => y[0] === k) || ['', 'Pendiente'])[1], fin = (f) => [M(f.marca), [f.obs, f.nota && 'Del control: ' + f.nota].filter(Boolean).join('. '), f.duda ? f.duda.texto : '', f.duda ? f.duda.respuesta : '', f.marca ? nom[f.marcada_por] || f.marcada_por : '', f.marcada_en ? fecha_(dia_(f.marcada_en)) : ''];
  // En el orden y con los títulos del Excel; los encargos antiguos solo guardaban los títulos sin campo propio.
  const cs = x.encargo.columnas, nuevas = cs.some((c) => c && c.k !== undefined), C = nuevas ? cs.slice() : COLS.map(([k, t]) => ({ k, t })).concat(cs.filter((t) => !['nac', 'afp', 'sal'].includes(t)).map((t) => ({ k: '', t })));
  if (nuevas && !C.some((c) => c.k === 'dv')) C.splice(C.findIndex((c) => c.k === 'rut') + 1, 0, { k: 'dv', t: 'DV' });
  const de = (f, t) => ((f.datos.mas || []).find((y) => y[0] === t) || ['', ''])[1], cab = tipo === 'L' ? ['Ítem', 'Detalle'] : C.map((c) => c.t).concat('En el Excel');
  hist_(db, a, e.encargo_id, '', 'DESCARGA', x.filas.length + ' filas');
  return { nombre: e.nombre, cabecera: cab.concat(['Marca', 'Observación', 'Duda', 'Respuesta', 'Revisó', 'Fecha']),
    filas: x.filas.map((f) => (tipo === 'L' ? [f.nombre, f.datos.det || ''] : C.map(({ k, t }) => (!k ? de(f, t) : k === 'n' && f.datos.nom !== undefined ? f.datos.nom : k === 'fq' && f.fuera ? f.datos.estado || '' : fecha_(f.datos[k] || ''))).concat(f.fuera ? 'No' : 'Sí')).concat(fin(f))) };
}

// --- Lo del control anterior -------------------------------------------------------------------------------------------------------------
function anteriores_(db) { const ya = new Set(leer_(db, 'EN_ENCARGOS').map((e) => e.origen).filter(Boolean)); return MT.vivasMT_(db, 'MT_EMPRESAS').filter((e) => !ya.has(e.empresa_id)); }
/** Copia lo que ya se había trabajado en «Dotación GDE». No borra ni cambia nada allá. */
function traerAnteriorEncargos(db, data, contexto) {
  const s = soloSup_(db, contexto); if (s.no) return s.no;
  const es = anteriores_(db); if (!es.length) return invalido_('No queda nada por traer.');
  const F = MT.vivasMT_(db, 'MT_FILAS'), C = MT.vivasMT_(db, 'MT_CONSULTAS'), U = MT.vivasMT_(db, 'MT_FUERA');
  const M = { CENTRO: 'CENTRO', CONTRATO: 'CONTRATO', FECHA: 'FECHA', DATOS: 'DATOS', DOBLE: 'REPETIDO' };
  return junto_(db, () => {
    es.forEach((m) => {
      const e = nuevo_(db, s.a, { nombre: m.nombre, rut: m.rut || '', cliente_id: m.cliente_id || '', responsable_email: correo_(m.responsable_email), plazo: m.limite || '', archivo: m.archivo || '', obras: m.obras || '[]', cruce_en: m.cruce_en || '', entregado_en: m.cerrada_en || '', cerrado_en: m.cerrada_en || '', cerrado_por: m.cerrada_por || '', origen: m.empresa_id, creado_en: m.creado_en });
      const cs = C.filter((c) => c.empresa_id === m.empresa_id && c.estado !== 'ANULADA');
      let n = 0;
      F.filter((f) => f.empresa_id === m.empresa_id).sort((x, y) => Number(x.orden) - Number(y.orden)).forEach((f) => {
        const g = json_(f.gestiones, []), c = cs.filter((x) => json_(x.filas, []).includes(f.fila_id)).pop(), abierta = c && ['POR_ENVIAR', 'ENVIADA', 'RESPONDIDA'].includes(c.estado) && !m.cerrada_en;
        const marca = abierta || (!c && f.estado === 'POR_CONSULTAR') ? 'D' : f.estado === 'CORRECTO' ? 'R' : f.estado === 'HECHO' ? (g.some((x) => x === 'FINIQUITAR' || x === 'SIN_INGRESO') ? 'F' : g.includes('INGRESAR') ? 'I' : 'C') : '';
        const obs = [f.hecho, f.hallazgo, marca ? '' : f.hacer].map((x) => texto_(x, 500)).filter(Boolean).join('. ');
        const x = pon_(db, 'EN_FILAS', nuevaFila_(e.encargo_id, ++n, json_(f.planilla, {}), { marca, obs: marca === 'D' ? '' : obs, gde: f.gde || '', marcada_por: marca ? f.revisado_por || e.responsable_email : '', marcada_en: marca ? f.revisado_en || '' : '' }));
        if (c || marca === 'D') pon_(db, 'EN_DUDAS', { duda_id: id_('ed'), encargo_id: e.encargo_id, fila_id: x.fila_id, usuario_email: e.responsable_email, motivo: M[c && c.motivo] || 'OTRO', texto: texto_(c ? c.texto : obs || 'Quedó por consultar.', 2000), estado: marca !== 'D' ? 'RESUELTA' : !c || c.estado === 'POR_ENVIAR' ? 'ABIERTA' : c.estado === 'ENVIADA' ? 'CONSULTADA' : 'RESPONDIDA', respuesta: (c && c.respuesta) || '', creada_en: (c && c.creado_en) || ahora_(), consultada_en: (c && c.enviada_en) || '', respondida_en: (c && c.respondida_en) || '', activo: 'TRUE' });
      });
      U.filter((u) => u.empresa_id === m.empresa_id).forEach((u) => { const q = String(u.rut || '').replace(/[^0-9kK]/g, '').toUpperCase(); pon_(db, 'EN_FILAS', nuevaFila_(e.encargo_id, ++n, { nom: u.nombre, rut: q.slice(0, -1), dv: q.slice(-1), cc: u.centro || '', estado: u.est_gde || '' }, { fuera: 'TRUE', marca: u.estado === 'RESUELTA' || m.cerrada_en ? 'R' : '', obs: [u.observacion, u.resultado].filter(Boolean).join('. '), marcada_por: u.estado === 'RESUELTA' ? e.responsable_email : '' })); });
      hist_(db, s.a, e.encargo_id, '', 'TRAE', 'Desde Dotación GDE');
    });
    return { ok: true, n: es.length };
  });
}

// --- Para el resto de SIGSO -----------------------------------------------------------------------------------------------------------------
/** El avance por empresa, sin personas: lo que ve el resto del departamento. */
function resumenPublico_(db) {
  const l = armar_(db, (e) => (e.tipo || 'T') === 'T').map((x) => x.encargo);
  return { total: l.length, cerradas: l.filter((e) => e.estado === 'CERRADO').length, empresas: l.map((e) => ({ nombre: e.nombre, estado: e.estado, marcados: e.marcados, total: e.total, pct: e.total ? Math.floor(((e.total - e.pendientes) * 100) / e.total) : 0 })) };
}
function controlada_(db, clienteId) { try { return vivas_(db, 'EN_ENCARGOS').some((e) => e.cliente_id && e.cliente_id === clienteId); } catch (e) { return false; } }
function abiertosDe_(db, email) { return vivas_(db, 'EN_ENCARGOS').filter((e) => !e.cerrado_en && correo_(e.responsable_email) === correo_(email)).length; }

module.exports = {
  getEncargos, getEncargo, marcarEncargo, deshacerEncargo, anotarEncargo, agregarFilaEncargo, crearEncargos, editarEncargo, ajustarEncargos, compararEncargo, mismaObraEncargo, entregarEncargo, controlarFilaEncargo, decidirEncargo,
  cargarRevisionEncargos, responderDudaEncargo, consultarDudasEncargo, documentoEncargo, quitarReglaEncargo, getReporteEncargos, exportarEncargo, traerAnteriorEncargos,
  resumenPublico_, controlada_, abiertosDe_, TABLAS,
  _fijarReloj: (f) => { reloj_ = f || (() => Date.now()); }
};
