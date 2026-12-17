'use strict';

/**
 * plataformasFormacion.js — Módulo Plataformas, etapa 2 (2026-12-08): Formación y practicantes.
 *
 * El director pidió (WhatsApp 08-12) una evaluación final de práctica «con varios puntos que dé
 * la nota». Decisión del dueño (08-12): nota de 1 a 7 con
 *   40 % evaluaciones del material  (lo que rindió en la Biblioteca: mejor intento de cada video)
 *   30 % tareas                     (las que le pone la encargada, con nota 1-7)
 *   30 % evaluación de la encargada (5 criterios de 1 a 7)
 * Aprueba con 4,0. El porcentaje de una evaluación pasa a nota con la escala chilena al 60 %.
 *
 *   PLAT_PRACTICAS  una por practicante (correo): institución, fechas, tutora, criterios,
 *                   comentario, estado (EN_CURSO/CERRADA) y la nota congelada al cerrar.
 *   PLAT_TAREAS     tareas de cada practicante: la encargada las crea y las califica; la
 *                   practicante las marca como entregadas (con un comentario o un link).
 *
 * Practicantes = personas del equipo (PLAT_EQUIPO) con rol PRACTICANTE.
 * Quién ve a todos: quien administra, Gerencia, la encargada y el apoyo del equipo.
 * Quién evalúa (tareas, criterios, cerrar): quien administra y la encargada.
 * La practicante ve solo su propia práctica y entrega sus tareas.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const PESOS = { evaluaciones: 0.4, tareas: 0.3, encargada: 0.3 };
const CRITERIOS = [
  ['responsabilidad', 'Responsabilidad y puntualidad'],
  ['plataformas', 'Dominio de las plataformas'],
  ['clientes', 'Atención a clientes y contratistas'],
  ['equipo', 'Trabajo en equipo y comunicación'],
  ['iniciativa', 'Iniciativa y resolución de problemas']
];
const NOTA_APRUEBA = 4.0;
const EXIGENCIA = 60; // % para el 4,0

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function misCorreos_(c) { return [...new Set([].concat(c.emails || [], c.email || []).map(correo_).filter(Boolean))]; }
function ahora_() { return new Date().toISOString(); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function fecha_(v) { const s = texto_(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function objJson_(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  try { const p = JSON.parse(v || '{}'); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch (err) { return {}; }
}
function redondear_(n) { return Math.round(n * 10) / 10; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Esta sección es del Departamento de Plataformas.' }; }
function invalido_(m) { return { _validationError: true, message: m }; }
// Nota 1-7 válida (acepta coma decimal); null si viene vacía; NaN si es inválida.
function nota_(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return n >= 1 && n <= 7 ? redondear_(n) : NaN;
}
// Escala chilena: EXIGENCIA % = 4,0; 0 % = 1,0; 100 % = 7,0.
function notaDePct_(pct) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return redondear_(p < EXIGENCIA ? 1 + (3 * p) / EXIGENCIA : 4 + (3 * (p - EXIGENCIA)) / (100 - EXIGENCIA));
}
function promedio_(lista) { return lista.length ? redondear_(lista.reduce((a, b) => a + b, 0) / lista.length) : null; }

// --- Quién -------------------------------------------------------------------------------
function equipo_(db) { return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo)); }
function acceso_(db, contexto) {
  const P = require('./plataformas');
  const a = P.acceso_(db, contexto);
  const mios = new Set(misCorreos_(contexto || {}));
  const yo = equipo_(db).find((e) => mios.has(correo_(e.usuario_email)));
  const rol = yo ? yo.rol : '';
  const evalua = a.administra || rol === 'ENCARGADA';
  const veTodo = a.administra || (contexto && contexto.rol === 'GERENCIA') || rol === 'ENCARGADA' || rol === 'APOYO';
  return { ve: a.ve, veTodo, evalua, administra: a.administra, mios, rol };
}

// Cuenta de SIGSO de un correo (para saber qué material le toca y su nombre).
function listaCorreos_(valor) {
  let l = valor;
  if (typeof l === 'string') { try { l = JSON.parse(l); } catch (err) { l = l.split(/[,;\s]+/); } }
  return (Array.isArray(l) ? l : []).map(correo_).filter(Boolean);
}
function cuentaDe_(db, email) {
  const k = correo_(email);
  const c = leer_(db, 'CUENTAS_PORTAL').find((x) => listaCorreos_(x.emails).indexOf(k) !== -1 || correo_(x.usuario) === k);
  const correos = c ? listaCorreos_(c.emails) : [];
  if (correos.indexOf(k) === -1) correos.unshift(k);
  return { correos, ctx: { email: k, emails: correos, rol: c ? c.rol : '', super_admin: c ? esVerdadero_(c.super_admin) : false }, nombre: c ? c.nombre : '' };
}

// Formación de una persona en el material: inducción, evaluaciones que le tocan y sus notas.
function formacionDe_(db, email, cache) {
  const B = require('./biblioteca');
  let BANCO = {};
  try { BANCO = require('./bibliotecaEvaluacionesBanco').BANCO; } catch (err) { BANCO = {}; }
  const cu = cuentaDe_(db, email);
  const mios = new Set(cu.correos);
  const pf = B.perfil_(db, cu.ctx);
  const visibles = cache.materiales.filter((m) => B.puedeVer_(m, pf) && m.estado !== 'RETIRADO');
  const oblig = visibles.filter((m) => esVerdadero_(m.obligatorio));
  // 17-12 (U1): la inducción cuenta lo CONFIRMADO, igual que la Biblioteca.
  const niveles = require('./biblioteca').nivelesDe_(db, mios, cache.vistas, cache.certs);
  const vistos = new Set([...niveles.keys()].filter((id) => niveles.get(id).nivel === 'CONFIRMADO'));
  const evaluables = visibles.filter((m) => BANCO[m.codigo]);
  // 09-12 (decisión 10): si tiene plataformas asignadas, el 40 % toma las notas de los módulos
  // obligatorios de esas plataformas (plataformasCursos.js); si no, las de la Biblioteca.
  let dePlataforma = null;
  try { dePlataforma = require('./plataformasCursos').notasParaPractica_(db, email); } catch (err) { dePlataforma = null; }
  const detalle = dePlataforma ? dePlataforma.map((d) => Object.assign({}, d, { nota: d.rendida ? notaDePct_(d.mejor_pct) : null })) : evaluables.map((m) => {
    const suyos = cache.intentos.filter((i) => i.codigo === m.codigo && mios.has(correo_(i.usuario_email)));
    const mejor = suyos.reduce((x, i) => Math.max(x, Number(i.pct) || 0), 0);
    return {
      codigo: m.codigo, titulo: (BANCO[m.codigo] && BANCO[m.codigo].titulo) || m.titulo,
      rendida: suyos.length > 0, intentos: suyos.length, mejor_pct: suyos.length ? mejor : null,
      nota: suyos.length ? notaDePct_(mejor) : null,
      certificado: cache.certs.some((c) => c.codigo === m.codigo && mios.has(correo_(c.usuario_email)))
    };
  });
  const rendidas = detalle.filter((d) => d.rendida);
  return {
    nombre: cu.nombre,
    induccion: { total: oblig.length, vistos: oblig.filter((m) => vistos.has(m.material_id)).length,
      pct: oblig.length ? Math.round((oblig.filter((m) => vistos.has(m.material_id)).length * 100) / oblig.length) : 0 },
    evaluaciones: { asignadas: detalle.length, rendidas: rendidas.length, certificados: detalle.filter((d) => d.certificado).length,
      detalle, nota: promedio_(rendidas.map((d) => d.nota)),
      // Al cerrar, lo que no rindió cuenta con 1,0.
      nota_cierre: detalle.length ? promedio_(detalle.map((d) => (d.rendida ? d.nota : 1))) : null }
  };
}

function cache_(db) {
  const B = require('./biblioteca');
  return {
    materiales: B.materiales_(db),
    vistas: leer_(db, 'BIBLIOTECA_VISTAS'),
    intentos: leer_(db, 'BIBLIOTECA_INTENTOS'),
    certs: leer_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => esVerdadero_(c.activo))
  };
}

function practica_(db, email) { return leer_(db, 'PLAT_PRACTICAS').find((p) => correo_(p.usuario_email) === correo_(email)) || null; }
function tareas_(db, email) {
  return leer_(db, 'PLAT_TAREAS').filter((t) => correo_(t.usuario_email) === correo_(email) && esVerdadero_(t.activo))
    .sort((a, b) => String(a.fecha_limite || '9').localeCompare(String(b.fecha_limite || '9')) || String(a.creado_en).localeCompare(String(b.creado_en)));
}
function publicaTarea_(t) {
  return { tarea_id: t.tarea_id, titulo: t.titulo || '', detalle: t.detalle || '', fecha_limite: t.fecha_limite || '',
    estado: t.estado || 'PENDIENTE', entrega: t.entrega || '', entregada_en: t.entregada_en || '',
    nota: t.nota === '' || t.nota === null || t.nota === undefined ? null : Number(t.nota), comentario: t.comentario || '',
    revisada_en: t.revisada_en || '' };
}

// Nota final: 40/30/30. Si falta una parte, se muestra la nota parcial con lo que hay (pesos
// repartidos) y se marca como parcial. Al cerrar se congela con lo no rendido en 1,0.
function notaFinal_(ev, tareasNota, encargadaNota) {
  const partes = [[ev, PESOS.evaluaciones], [tareasNota, PESOS.tareas], [encargadaNota, PESOS.encargada]].filter((p) => p[0] !== null && p[0] !== undefined);
  if (!partes.length) return { valor: null, parcial: true, aprobado: false };
  const peso = partes.reduce((a, p) => a + p[1], 0);
  const valor = redondear_(partes.reduce((a, p) => a + p[0] * p[1], 0) / peso);
  return { valor, parcial: partes.length < 3, aprobado: partes.length === 3 && valor >= NOTA_APRUEBA };
}

function fichaPracticante_(db, e, cache, veTodo) {
  const email = correo_(e.usuario_email);
  const f = formacionDe_(db, email, cache);
  const p = practica_(db, email) || {};
  const ts = tareas_(db, email).map(publicaTarea_);
  const criterios = objJson_(p.criterios);
  const notasCrit = CRITERIOS.map(([k]) => nota_(criterios[k])).filter((n) => n !== null && !Number.isNaN(n));
  const encargadaNota = notasCrit.length === CRITERIOS.length ? promedio_(notasCrit) : null;
  const tareasNota = promedio_(ts.filter((t) => t.nota !== null).map((t) => t.nota));
  const cerrada = p.estado === 'CERRADA';
  const nota = cerrada
    ? { valor: Number(p.nota_final), parcial: false, aprobado: Number(p.nota_final) >= NOTA_APRUEBA, congelada: true }
    : notaFinal_(f.evaluaciones.nota, tareasNota, encargadaNota);
  return {
    email, nombre: e.nombre || f.nombre || email,
    practica: {
      institucion: p.institucion || '', carrera: p.carrera || '', fecha_inicio: p.fecha_inicio || '', fecha_termino: p.fecha_termino || '',
      tutor_email: p.tutor_email || '', estado: p.estado || 'EN_CURSO', cerrada_en: p.cerrada_en || '', cerrada_por: p.cerrada_por || '',
      // La practicante ve los criterios y el comentario solo cuando la práctica se cierra.
      criterios: veTodo || cerrada ? criterios : {}, comentario: veTodo || cerrada ? (p.comentario || '') : ''
    },
    induccion: f.induccion, evaluaciones: f.evaluaciones, tareas: ts,
    // Cerrada: las tres partes son las congeladas al cierre (lo no rendido contó 1,0).
    notas: cerrada
      ? { evaluaciones: Number(p.nota_evaluaciones), tareas: Number(p.nota_tareas), encargada: Number(p.nota_encargada), evaluaciones_cierre: Number(p.nota_evaluaciones) }
      : { evaluaciones: f.evaluaciones.nota, tareas: tareasNota, encargada: veTodo ? encargadaNota : null, evaluaciones_cierre: f.evaluaciones.nota_cierre },
    nota
  };
}

function getFormacion(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const cache = cache_(db);
  const eq = equipo_(db);
  const practicantes = eq.filter((e) => e.rol === 'PRACTICANTE' && (a.veTodo || a.mios.has(correo_(e.usuario_email))))
    .map((e) => fichaPracticante_(db, e, cache, a.veTodo))
    .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  // Formación del resto del equipo (inducción y certificados): solo para quien ve a todos.
  const equipo = a.veTodo ? eq.filter((e) => e.rol !== 'PRACTICANTE').map((e) => {
    const f = formacionDe_(db, e.usuario_email, cache);
    return { email: correo_(e.usuario_email), nombre: e.nombre || f.nombre || e.usuario_email, rol: e.rol, induccion: f.induccion,
      evaluaciones: { asignadas: f.evaluaciones.asignadas, rendidas: f.evaluaciones.rendidas, certificados: f.evaluaciones.certificados } };
  }).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')) : [];
  return {
    acceso: { ve_todo: a.veTodo, evalua: a.evalua, administra: a.administra },
    pesos: PESOS, criterios: CRITERIOS.map(([id, nombre]) => ({ id, nombre })), nota_aprueba: NOTA_APRUEBA, exigencia: EXIGENCIA,
    practicantes, equipo
  };
}

function esPracticante_(db, email) {
  return equipo_(db).some((e) => e.rol === 'PRACTICANTE' && correo_(e.usuario_email) === correo_(email));
}

function guardarPractica(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.evalua) return prohibido_('Solo la encargada del departamento o quien administra evalúan la práctica.');
  data = data || {};
  const email = correo_(data.email);
  if (!esPracticante_(db, email)) return invalido_('Esa persona no está en el equipo como practicante.');
  const actual = practica_(db, email);
  if (actual && actual.estado === 'CERRADA') return invalido_('La práctica ya está cerrada. Reábrela para cambiarla.');
  const cambios = {};
  ['institucion', 'carrera'].forEach((k) => { if (data[k] !== undefined) cambios[k] = texto_(data[k], 160); });
  ['fecha_inicio', 'fecha_termino'].forEach((k) => { if (data[k] !== undefined) cambios[k] = fecha_(data[k]); });
  if (data.tutor_email !== undefined) cambios.tutor_email = correo_(data.tutor_email).slice(0, 160);
  if (data.comentario !== undefined) cambios.comentario = texto_(data.comentario, 2000);
  if (cambios.fecha_inicio && cambios.fecha_termino && cambios.fecha_termino < cambios.fecha_inicio) return invalido_('La fecha de término es anterior a la de inicio.');
  if (data.criterios !== undefined) {
    const entrada = objJson_(data.criterios);
    const crit = {};
    for (const [k, nombre] of CRITERIOS) {
      const n = nota_(entrada[k]);
      if (Number.isNaN(n)) return invalido_('«' + nombre + '» debe ser una nota de 1 a 7.');
      if (n !== null) crit[k] = n;
    }
    cambios.criterios = JSON.stringify(crit);
  }
  cambios.actualizado_en = ahora_();
  cambios.actualizado_por = correo_(contexto.email);
  if (actual) actualizarFilaPorId_(db, 'PLAT_PRACTICAS', 'practica_id', actual.practica_id, cambios);
  else agregarFila_(db, 'PLAT_PRACTICAS', Object.assign({ practica_id: id_('PP'), usuario_email: email, estado: 'EN_CURSO', criterios: '{}', creado_en: ahora_() }, cambios));
  return { ok: true };
}

function guardarTarea(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  data = data || {};
  const todas = leer_(db, 'PLAT_TAREAS');
  const actual = data.tarea_id ? todas.find((t) => t.tarea_id === data.tarea_id && esVerdadero_(t.activo)) : null;
  if (data.tarea_id && !actual) return invalido_('La tarea ya no existe.');
  const email = actual ? correo_(actual.usuario_email) : correo_(data.email);
  const p = practica_(db, email);
  if (p && p.estado === 'CERRADA') return invalido_('La práctica ya está cerrada.');

  // La practicante solo entrega sus propias tareas.
  if (!a.evalua) {
    if (!actual || !a.mios.has(email)) return prohibido_('Solo la encargada crea y califica tareas.');
    if (!data.entregar) return prohibido_('Solo la encargada califica tareas.');
    if (actual.estado === 'REVISADA') return invalido_('Esa tarea ya fue revisada.');
    actualizarFilaPorId_(db, 'PLAT_TAREAS', 'tarea_id', actual.tarea_id, { estado: 'ENTREGADA', entrega: texto_(data.entrega, 1000), entregada_en: ahora_() });
    return { ok: true };
  }
  if (data.eliminar && actual) {
    actualizarFilaPorId_(db, 'PLAT_TAREAS', 'tarea_id', actual.tarea_id, { activo: false });
    return { ok: true };
  }
  if (!esPracticante_(db, email)) return invalido_('Esa persona no está en el equipo como practicante.');
  const cambios = {};
  if (data.titulo !== undefined) cambios.titulo = texto_(data.titulo, 200);
  if (data.detalle !== undefined) cambios.detalle = texto_(data.detalle, 2000);
  if (data.fecha_limite !== undefined) cambios.fecha_limite = fecha_(data.fecha_limite);
  if (data.comentario !== undefined) cambios.comentario = texto_(data.comentario, 1000);
  if (data.nota !== undefined) {
    const n = nota_(data.nota);
    if (Number.isNaN(n)) return invalido_('La nota de la tarea debe ser de 1 a 7.');
    cambios.nota = n === null ? '' : n;
    if (n !== null) { cambios.estado = 'REVISADA'; cambios.revisada_en = ahora_(); cambios.revisada_por = correo_(contexto.email); }
    else if (actual && actual.estado === 'REVISADA') cambios.estado = actual.entregada_en ? 'ENTREGADA' : 'PENDIENTE';
  }
  if (actual) {
    if (cambios.titulo === '') return invalido_('La tarea necesita un título.');
    actualizarFilaPorId_(db, 'PLAT_TAREAS', 'tarea_id', actual.tarea_id, cambios);
    return { ok: true, tarea_id: actual.tarea_id };
  }
  if (!cambios.titulo) return invalido_('Escribe el título de la tarea.');
  const fila = Object.assign({ tarea_id: id_('PT'), usuario_email: email, titulo: '', detalle: '', fecha_limite: '', estado: 'PENDIENTE',
    entrega: '', entregada_en: '', nota: '', comentario: '', revisada_en: '', revisada_por: '',
    creado_en: ahora_(), creado_por: correo_(contexto.email), activo: true }, cambios);
  agregarFila_(db, 'PLAT_TAREAS', fila);
  return { ok: true, tarea_id: fila.tarea_id };
}

// Cerrar congela la nota (lo no rendido cuenta 1,0). Exige los 5 criterios y al menos una
// tarea calificada. Reabrir: solo quien administra.
function cerrarPractica(db, data, contexto) {
  const a = acceso_(db, contexto);
  data = data || {};
  const email = correo_(data.email);
  if (!esPracticante_(db, email)) return invalido_('Esa persona no está en el equipo como practicante.');
  const p = practica_(db, email);
  if (data.reabrir) {
    if (!a.administra) return prohibido_('Solo quien administra reabre una práctica cerrada.');
    if (!p || p.estado !== 'CERRADA') return invalido_('La práctica no está cerrada.');
    actualizarFilaPorId_(db, 'PLAT_PRACTICAS', 'practica_id', p.practica_id, { estado: 'EN_CURSO', nota_final: '', cerrada_en: '', cerrada_por: '' });
    return { ok: true };
  }
  if (!a.evalua) return prohibido_('Solo la encargada o quien administra cierran la práctica.');
  if (!p) return invalido_('Primero completa los datos y la evaluación de la encargada.');
  if (p.estado === 'CERRADA') return invalido_('La práctica ya está cerrada.');
  const ficha = fichaPracticante_(db, { usuario_email: email, nombre: '' }, cache_(db), true);
  if (ficha.notas.encargada === null) return invalido_('Faltan criterios de la evaluación de la encargada (son ' + CRITERIOS.length + ').');
  if (ficha.notas.tareas === null) return invalido_('Califica al menos una tarea antes de cerrar.');
  if (ficha.notas.evaluaciones_cierre === null) return invalido_('No tiene evaluaciones del material asignadas: no se puede calcular el 40 %.');
  const final = notaFinal_(ficha.notas.evaluaciones_cierre, ficha.notas.tareas, ficha.notas.encargada);
  actualizarFilaPorId_(db, 'PLAT_PRACTICAS', 'practica_id', p.practica_id, {
    estado: 'CERRADA', nota_final: final.valor, nota_evaluaciones: ficha.notas.evaluaciones_cierre, nota_tareas: ficha.notas.tareas,
    nota_encargada: ficha.notas.encargada, cerrada_en: ahora_(), cerrada_por: correo_(contexto.email)
  });
  return { ok: true, nota: final.valor, aprobado: final.valor >= NOTA_APRUEBA };
}

module.exports = { acceso_, getFormacion, guardarPractica, guardarTarea, cerrarPractica, notaDePct_, notaFinal_, PESOS, CRITERIOS };
