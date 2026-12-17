'use strict';
/**
 * reuniones.js — E3 «Reuniones: un solo lugar» (aprobada por el dueño 17-12-2026, todas A).
 *
 * Una lista única con TODAS las reuniones que la persona puede ver, de los
 * cinco lugares donde hoy se registran (decisión E3-a: no se mueve ningún dato;
 * cada tipo se sigue abriendo en su pantalla):
 *   - minuta:    Minutas (cualquier reunión; la forma única de registrar, E3-b)
 *   - semanal:   la Reunión semanal de coordinación (plan de control P5)
 *                (solo las antiguas: desde E3-b la semanal es una minuta «Semanal» y
 *                reunionCoordinacion.listar ya no devuelve su agenda, así no sale dos veces)
 *   - proyecto:  las reuniones de cada proyecto
 *   - direccion: la Revisión por la dirección (ISO 9001 §9.3)
 *
 * Los permisos son los de cada fuente, llamando a SU función de lista: así
 * nadie ve aquí algo que su pantalla le negaría (E3-d). Si una fuente falla,
 * las otras igual llegan (`fallas`). Las minutas de capítulos del Podcast no
 * entran: viven en su módulo (decisión del dueño 05-12).
 */

const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function fecha_(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function arreglo_(v) {
  if (Array.isArray(v)) return v;
  try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; }
}
function ok_(r) { return r && !r._forbidden && !r._validationError; }

// Avance de acuerdos que son tareas (actividad_id): hechos = tarea terminada.
function avanceTareas_(lista, tareas) {
  const vivos = lista.filter((a) => {
    const t = a.actividad_id && tareas[a.actividad_id];
    return !(t && t.estado === 'CANCELADA');
  });
  const hechos = vivos.filter((a) => { const t = a.actividad_id && tareas[a.actividad_id]; return t && t.estado === 'TERMINADA'; }).length;
  return { total: vivos.length, hechos, pct: vivos.length ? Math.round(hechos * 100 / vivos.length) : 0 };
}

function minutas_(db, ctx) {
  const r = require('./minutas').listar(db, {}, ctx);
  if (!ok_(r)) return { items: [], gestiona: false };
  return {
    gestiona: !!r.puede_gestionar,
    items: (r.minutas || []).map((m) => ({
      tipo: 'minuta', id: m.minuta_id, codigo: m.correlativo || '', titulo: m.titulo || 'Minuta', detalle: m.subtitulo || '',
      fecha: m.ultima_sesion || m.fecha || '', participantes: m.participantes || 0,
      avance: { total: m.avance.total, hechos: m.avance.hechos, vencidos: m.avance.vencidos, pct: m.avance.pct },
      abrir: { modulo: 'reuniones', item: 'minutas', id: m.minuta_id }
    }))
  };
}

function semanales_(db, ctx, tareas) {
  const r = require('./reunionCoordinacion').listar(db, {}, ctx);
  if (!ok_(r)) return { items: [], gestiona: false };
  const acuerdos = leer_(db, 'REUNION_COORD_ACUERDOS').filter(activa_);
  return {
    gestiona: !!r.puede_gestionar,
    items: (r.reuniones || []).map((x) => ({
      tipo: 'semanal', id: x.reunion_id, codigo: x.correlativo || '', titulo: x.titulo || 'Reunión semanal',
      detalle: x.estado === 'CERRADA' ? 'Cerrada' : 'Abierta', fecha: fecha_(x.fecha), participantes: x.participantes.length,
      avance: avanceTareas_(acuerdos.filter((a) => a.reunion_id === x.reunion_id), tareas),
      abrir: { modulo: 'reuniones', item: 'semanal', id: x.reunion_id }
    }))
  };
}

function deProyectos_(db, ctx) {
  const P = require('./proyectos');
  const visibles = P.listar(db, {}, ctx);
  if (!Array.isArray(visibles)) return { items: [] };
  const nombre = {};
  visibles.forEach((p) => { nombre[p.proyecto_id] = p.nombre || p.codigo || 'Proyecto'; });
  const acuerdos = {};
  leer_(db, 'PROYECTO_REUNION_ACUERDOS').forEach((a) => { acuerdos[a.reunion_id] = (acuerdos[a.reunion_id] || 0) + 1; });
  return {
    items: leer_(db, 'PROYECTO_REUNIONES').filter((x) => nombre[x.proyecto_id]).map((x) => ({
      tipo: 'proyecto', id: x.reunion_id, codigo: '', titulo: x.titulo || 'Reunión del proyecto', detalle: nombre[x.proyecto_id],
      fecha: fecha_(x.fecha), participantes: arreglo_(x.participantes).length,
      avance: { total: acuerdos[x.reunion_id] || 0, hechos: null, pct: null },
      abrir: { modulo: 'proyectos', proyecto_id: x.proyecto_id, seccion: 'reuniones', id: x.reunion_id }
    }))
  };
}

function revisiones_(db, ctx, tareas) {
  const r = require('./revisionDireccionSgc').listar(db, {}, ctx);
  if (!ok_(r)) return { items: [] };
  const acuerdos = leer_(db, 'SGC_REVISION_ACUERDOS').filter(activa_);
  return {
    items: (r.revisiones || []).filter((x) => x.estado !== 'ANULADA').map((x) => ({
      tipo: 'direccion', id: x.revision_id, codigo: x.correlativo || '', titulo: 'Revisión por la dirección' + (x.anio ? ' ' + x.anio : ''),
      detalle: x.estado === 'CERRADA' ? 'Cerrada' : (x.estado === 'PROGRAMADA' ? 'Programada' : (x.estado || '')),
      fecha: fecha_(x.fecha_reunion) || fecha_(x.fecha_programada), participantes: (x.asistentes || []).length,
      avance: avanceTareas_(acuerdos.filter((a) => a.revision_id === x.revision_id), tareas),
      abrir: { modulo: 'calidad', item: 'revision', id: x.revision_id }
    }))
  };
}

function listar(db, data, ctx) {
  const salida = { reuniones: [], puede_gestionar: false, fallas: [] };
  if (!ctx || !ctx.email) return salida;
  const tareas = {};
  leer_(db, 'ACTIVIDADES').forEach((a) => { tareas[a.actividad_id] = a; });
  [['Minutas', () => minutas_(db, ctx)], ['Reunión semanal', () => semanales_(db, ctx, tareas)],
    ['Proyectos', () => deProyectos_(db, ctx)], ['Revisión por la dirección', () => revisiones_(db, ctx, tareas)]]
    .forEach(([nombre, fn]) => {
      try {
        const r = fn();
        salida.reuniones = salida.reuniones.concat(r.items);
        if (r.gestiona) salida.puede_gestionar = true;
      } catch (e) { salida.fallas.push(nombre); }
    });
  salida.reuniones.sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  return salida;
}

module.exports = { listar };
