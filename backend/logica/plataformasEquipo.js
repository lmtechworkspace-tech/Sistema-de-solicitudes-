'use strict';

/**
 * plataformasEquipo.js — Módulo Plataformas (2026-12-09): formación del equipo del departamento.
 *
 *   Ruta por persona   la lista de videos y cursos de la Biblioteca que cada integrante tiene
 *                      que ver (p. ej. «Constanza · Plataformas»: GDE y Gestión Integral antes del
 *                      04-01, MIN-2026-03 compromiso 4). El avance sale solo de lo que la persona ya
 *                      vio en la Biblioteca y de sus evaluaciones; nadie lo marca a mano.
 *   Sesiones internas  el calendario de capacitación del equipo (MIN-2026-03 compromisos 2 y 3):
 *                      fecha, quién la da, tema, plataforma y, al terminar, nota 1-7 y comentario.
 *
 * Quién: la encargada y quien administra arman rutas y sesiones; cada integrante ve lo suyo;
 * gerencia y el rol Apoyo ven todo. Usa el mismo acceso que Practicantes (plataformasFormacion).
 *
 *   PLAT_RUTAS     una fila por persona: codigos (JSON, en orden).
 *   PLAT_SESIONES  cada sesión: persona, fecha, hora, plataforma, tema, quién la da, estado, nota.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const ESTADOS = [['PROGRAMADA', 'Programada'], ['REALIZADA', 'Realizada'], ['CANCELADA', 'Cancelada']];
const MAX_RUTA = 120;

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function ahora_() { return new Date().toISOString(); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function fecha_(v) { const s = texto_(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function hora_(v) { const s = texto_(v, 5); return /^\d{2}:\d{2}$/.test(s) ? s : ''; }
function vivo_(r) { return r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo); }
function lista_(v) { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch (err) { return []; } }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Esta sección es del Departamento de Plataformas.' }; }
function F_() { return require('./plataformasFormacion'); }
function P_() { return require('./plataformas'); }
function equipo_(db) { return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo)); }

function acceso_(db, contexto) {
  const a = F_().acceso_(db, contexto);
  return a;
}
function nota_(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  if (!isFinite(n) || n < 1 || n > 7) return NaN;
  return Math.round(n * 10) / 10;
}

// Material vigente de la Biblioteca (sin lo retirado ni lo que no tiene archivo).
function materiales_(db) {
  return leer_(db, 'BIBLIOTECA_MATERIAL').filter((m) => esVerdadero_(m.activa) && m.estado !== 'RETIRADO' && m.estado !== 'NO_ENCONTRADO' && m.revision !== 'EN_REVISION' && m.revision !== 'OBSERVADO')
    .map((m) => ({ codigo: m.codigo, titulo: m.titulo, empresa: m.empresa || '', tipo: m.tipo || '', duracion: m.duracion || '', obligatorio: esVerdadero_(m.obligatorio) }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
}

function rutaDe_(db, email, mats, vistas, intentos) {
  const fila = leer_(db, 'PLAT_RUTAS').find((r) => correo_(r.usuario_email) === email);
  const porCodigo = new Map(mats.map((m) => [m.codigo, m]));
  const items = (fila ? lista_(fila.codigos) : []).filter((c) => porCodigo.has(c)).map((c) => {
    const m = porCodigo.get(c);
    const vista = vistas.filter((v) => v.codigo === c && correo_(v.usuario_email) === email).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)))[0];
    const ints = intentos.filter((i) => i.codigo === c && correo_(i.usuario_email) === email);
    const mejor = ints.length ? Math.max.apply(null, ints.map((i) => Number(i.pct) || 0)) : null;
    return { codigo: c, titulo: m.titulo, empresa: m.empresa, tipo: m.tipo, duracion: m.duracion,
      visto: !!vista, visto_en: vista ? vista.fecha : '', evaluacion: mejor, aprobado: ints.some((i) => esVerdadero_(i.aprobado)) };
  });
  const vistos = items.filter((i) => i.visto).length;
  return { codigos: items.map((i) => i.codigo), items, total: items.length, vistos, pct: items.length ? Math.round(vistos * 100 / items.length) : 0,
    actualizado_en: fila ? fila.actualizado_en || '' : '', actualizado_por: fila ? fila.actualizado_por || '' : '' };
}

function sesionPublica_(s) {
  return { sesion_id: s.sesion_id, usuario_email: correo_(s.usuario_email), fecha: s.fecha || '', hora: s.hora || '', plataforma: s.plataforma || '',
    tema: s.tema || '', instructor: s.instructor || '', estado: s.estado || 'PROGRAMADA', nota: s.nota === '' || s.nota === null || s.nota === undefined ? null : Number(s.nota),
    comentario: s.comentario || '' };
}
function sesiones_(db) { return leer_(db, 'PLAT_SESIONES').filter(vivo_).map(sesionPublica_); }

function getEquipoFormacion(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const mats = materiales_(db);
  const vistas = leer_(db, 'BIBLIOTECA_VISTAS');
  const intentos = leer_(db, 'BIBLIOTECA_INTENTOS');
  const todas = sesiones_(db);
  const personas = equipo_(db).filter((e) => a.veTodo || a.mios.has(correo_(e.usuario_email))).map((e) => {
    const email = correo_(e.usuario_email);
    const ses = todas.filter((s) => s.usuario_email === email).sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
    const notas = ses.filter((s) => s.estado === 'REALIZADA' && s.nota !== null).map((s) => s.nota);
    return { usuario_email: email, nombre: e.nombre || email, rol: e.rol || '', yo: a.mios.has(email),
      ruta: rutaDe_(db, email, mats, vistas, intentos), sesiones: ses,
      sesiones_realizadas: ses.filter((s) => s.estado === 'REALIZADA').length,
      promedio_sesiones: notas.length ? Math.round(notas.reduce((x, y) => x + y, 0) / notas.length * 10) / 10 : null };
  }).sort((x, y) => (y.yo - x.yo) || x.nombre.localeCompare(y.nombre, 'es'));
  return {
    acceso: { edita: !!a.evalua, ve_todo: !!a.veTodo },
    personas, materiales: mats,
    plataformas: P_().PLATAFORMAS_LISTA.map(([id, nombre]) => ({ id, nombre })),
    estados: ESTADOS.map(([id, nombre]) => ({ id, nombre })),
    instructores: equipo_(db).map((e) => e.nombre || e.usuario_email)
  };
}

function guardarRuta(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.evalua) return prohibido_('Solo la encargada o quien administra arma las rutas.');
  data = data || {};
  const email = correo_(data.usuario_email);
  if (!equipo_(db).some((e) => correo_(e.usuario_email) === email)) return invalido_('Esa persona no está en el equipo de Plataformas.');
  const vigentes = new Set(materiales_(db).map((m) => m.codigo));
  const codigos = [...new Set((Array.isArray(data.codigos) ? data.codigos : []).map((c) => texto_(c, 20).toUpperCase()).filter(Boolean))];
  const malos = codigos.filter((c) => !vigentes.has(c));
  if (malos.length) return invalido_('No están en la Biblioteca (o están retirados): ' + malos.join(', ') + '.');
  if (codigos.length > MAX_RUTA) return invalido_('Una ruta de más de ' + MAX_RUTA + ' materiales no se alcanza a ver: divídela.');
  const actual = leer_(db, 'PLAT_RUTAS').find((r) => correo_(r.usuario_email) === email);
  const cambios = { codigos: JSON.stringify(codigos), actualizado_en: ahora_(), actualizado_por: correo_(contexto.email) };
  if (actual) actualizarFilaPorId_(db, 'PLAT_RUTAS', 'ruta_id', actual.ruta_id, cambios);
  else agregarFila_(db, 'PLAT_RUTAS', Object.assign({ ruta_id: id_('RUTA'), usuario_email: email }, cambios));
  return { ok: true, total: codigos.length };
}

function guardarSesion(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.evalua) return prohibido_('Solo la encargada o quien administra agenda las sesiones.');
  data = data || {};
  const actual = data.sesion_id ? leer_(db, 'PLAT_SESIONES').find((s) => s.sesion_id === data.sesion_id && vivo_(s)) : null;
  if (data.sesion_id && !actual) return invalido_('Esa sesión ya no existe.');
  const quien = correo_(contexto.email);
  if (data.anular) {
    actualizarFilaPorId_(db, 'PLAT_SESIONES', 'sesion_id', actual.sesion_id, { activo: false, actualizado_en: ahora_(), actualizado_por: quien });
    return { ok: true };
  }
  const email = correo_(data.usuario_email);
  if (!equipo_(db).some((e) => correo_(e.usuario_email) === email)) return invalido_('Elige a quién va dirigida la sesión.');
  const fecha = fecha_(data.fecha);
  if (!fecha) return invalido_('Falta la fecha.');
  const tema = texto_(data.tema, 200);
  if (!tema) return invalido_('Falta el tema.');
  const plat = texto_(data.plataforma, 10);
  if (plat && !P_().PLATAFORMAS_LISTA.some((p) => p[0] === plat)) return invalido_('Plataforma no válida.');
  const estado = ESTADOS.some((e) => e[0] === data.estado) ? data.estado : 'PROGRAMADA';
  const nota = nota_(data.nota);
  if (Number.isNaN(nota)) return invalido_('La nota va de 1,0 a 7,0.');
  if (nota !== null && estado !== 'REALIZADA') return invalido_('La nota se pone cuando la sesión ya se hizo: márcala como realizada.');
  const fila = { usuario_email: email, fecha, hora: hora_(data.hora), plataforma: plat, tema, instructor: texto_(data.instructor, 120), estado,
    nota: nota === null ? '' : nota, comentario: texto_(data.comentario, 1000), actualizado_en: ahora_(), actualizado_por: quien };
  if (actual) { actualizarFilaPorId_(db, 'PLAT_SESIONES', 'sesion_id', actual.sesion_id, fila); return { ok: true, sesion_id: actual.sesion_id }; }
  const nueva = Object.assign({ sesion_id: id_('SES'), creado_en: ahora_(), creado_por: quien, activo: true }, fila);
  agregarFila_(db, 'PLAT_SESIONES', nueva);
  return { ok: true, sesion_id: nueva.sesion_id };
}

// Para «Hoy»: las sesiones programadas de los próximos días (las propias, o todas si evalúa).
function sesionesProximas_(db, contexto, desde, hasta) {
  const a = acceso_(db, contexto);
  const nombres = new Map(equipo_(db).map((e) => [correo_(e.usuario_email), e.nombre || e.usuario_email]));
  return sesiones_(db).filter((s) => s.estado === 'PROGRAMADA' && s.fecha >= desde && s.fecha <= hasta && (a.veTodo || a.mios.has(s.usuario_email)))
    .map((s) => Object.assign(s, { persona: nombres.get(s.usuario_email) || s.usuario_email, mia: a.mios.has(s.usuario_email) }))
    .sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
}

module.exports = { getEquipoFormacion, guardarRuta, guardarSesion, sesionesProximas_ };
