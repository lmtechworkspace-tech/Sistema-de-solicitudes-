'use strict';
/**
 * miTrabajoOtros.js — E2 «Una sola lista de tareas» (aprobada por el dueño 16-12-2026, todas A).
 *
 * Mi trabajo es el lugar único para VER y ACTUAR sobre lo que una persona tiene
 * que hacer, pero cada origen conserva su tabla y sus reglas (decisión E2-a).
 * Este archivo solo LEE: junta, para la persona de la sesión, lo que vive fuera
 * de ACTIVIDADES y lo devuelve en una forma común:
 *
 *   - cumplimiento: los compromisos de Cumplimiento de jefaturas donde es
 *     responsable (abiertos, vencidos o en borrador). Se cierran con evidencia.
 *   - formacion:    sus tareas de práctica de Plataformas por entregar.
 *   - pedido:       los pedidos de Plataformas a su cargo, con su plazo.
 *   - revision:     los videos que tiene que revisar (y los suyos que le observaron), U2 17-12.
 *
 * Y además `ocultar_actividades`: las tareas de minuta que ya se llevaron a
 * Cumplimiento (decisión E2-b). Ese compromiso es lo que se mide, así que en Mi
 * trabajo aparece una sola vez: como compromiso de Cumplimiento.
 *
 * Cada fuente se lee por separado: si una falla, las demás igual llegan
 * (`fallas` dice cuál no se pudo revisar).
 */

const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function vivo_(f) { return f.activo === undefined || f.activo === '' || verdadero_(f.activo); }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function fecha_(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function correos_(ctx) {
  const l = [].concat((ctx && ctx.emails) || [], (ctx && ctx.email) || []).map(norm_).filter(Boolean);
  return l.filter((e, i) => l.indexOf(e) === i);
}
// Hora de Chile para pasar un vencimiento (ISO) a día; el mismo desfase que usa Pedidos.
const OFF = 3 * 3600e3;
function diaChile_(iso) { const ms = Date.parse(iso || ''); return isNaN(ms) ? '' : new Date(ms - OFF).toISOString().slice(0, 10); }

const ESTADO_CMP = { pendiente: 'Pendiente', en_curso: 'En curso', vencido: 'Vencido', borrador: 'Borrador · falta la fecha' };

function compromisos_(db, ctx) {
  const r = require('./cumplimientoJefaturas').misCompromisos(db, {}, ctx);
  if (!r || r._forbidden || r._validationError) return [];
  const filas = [].concat(r.vencidos || [], r.esta_semana || [], r.proximas || [], r.mas_adelante || [], r.borradores || []);
  return filas.map((c) => ({
    origen: 'cumplimiento', id: c.compromiso_id, codigo: c.codigo || '', titulo: c.texto || '', detalle: c.detalle || '',
    fecha: fecha_(c.fecha_limite), vencido: c.estado === 'vencido', borrador: c.estado === 'borrador',
    estado: c.estado, estado_txt: ESTADO_CMP[c.estado] || c.estado,
    nota: c.reprogramacion_pendiente ? 'Cambio de fecha por aprobar' : '',
    de_minuta: String(c.relacionado_con || '').indexOf('MINUTA:') === 0,
    ir: { modulo: 'cumplimiento_jefaturas' }
  }));
}

function formacion_(db, yo) {
  return leer_(db, 'PLAT_TAREAS')
    .filter((t) => vivo_(t) && yo.indexOf(norm_(t.usuario_email)) !== -1 && (t.estado || 'PENDIENTE') === 'PENDIENTE')
    .map((t) => ({
      origen: 'formacion', id: t.tarea_id, codigo: '', titulo: t.titulo || '', detalle: t.detalle || '',
      fecha: fecha_(t.fecha_limite), vencido: false, estado: 'PENDIENTE', estado_txt: 'Por entregar',
      nota: t.comentario ? 'La encargada comentó: ' + t.comentario : '',
      ir: { modulo: 'biblioteca', item: 'practicantes' }
    }));
}

function pedidos_(db, yo) {
  const P = require('./plataformasPedidos');
  const ahora = Date.now();
  return leer_(db, 'PLAT_PEDIDOS')
    .filter((p) => vivo_(p) && yo.indexOf(norm_(p.responsable_email)) !== -1 && P.ABIERTOS.indexOf(p.estado) !== -1)
    .map((p) => {
      const pl = P._plazo(p, ahora) || {};
      const vence = p.primera_respuesta_en ? p.vence_cierre : p.vence_respuesta;
      const nombre = (P.ESTADOS.find((e) => e[0] === p.estado) || [])[1] || p.estado;
      return {
        origen: 'pedido', id: p.pedido_id, codigo: p.numero ? 'P-' + p.numero : '', titulo: p.titulo || '',
        detalle: p.cliente_nombre || '', fecha: diaChile_(vence), vencido: !!pl.vencido,
        estado: p.estado, estado_txt: nombre, nota: pl.texto || '', tono: pl.tono || '',
        ir: { modulo: 'biblioteca', item: 'midia' }
      };
    });
}

// Tareas de minuta que ya viven como compromiso de Cumplimiento (traídas con
// «Traer acuerdos»): en Mi trabajo no se repiten.
function actividadesYaEnCumplimiento_(db) {
  const traidos = {};
  leer_(db, 'CMP_COMPROMISOS').forEach((c) => {
    const rel = String(c.relacionado_con || '');
    if (activa_(c) && rel.indexOf('MINUTA:') === 0 && c.estado !== 'anulado' && !c.anulado_en) traidos[rel.slice(7)] = true;
  });
  return leer_(db, 'MINUTA_COMPROMISOS')
    .filter((m) => traidos[m.compromiso_id] && m.actividad_id)
    .map((m) => m.actividad_id);
}

function listar(db, data, ctx) {
  const yo = correos_(ctx);
  const salida = { items: [], ocultar_actividades: [], fallas: [] };
  if (!yo.length) return salida;
  [['Cumplimiento', () => compromisos_(db, ctx)], ['Formación', () => formacion_(db, yo)], ['Pedidos', () => pedidos_(db, yo)],
    ['Revisión de videos', () => require('./bibliotecaRevision').pendientesDe(db, ctx)]]
    .forEach(([nombre, fn]) => {
      try { salida.items = salida.items.concat(fn()); } catch (e) { salida.fallas.push(nombre); }
    });
  try { salida.ocultar_actividades = actividadesYaEnCumplimiento_(db); } catch (e) { /* sin esto solo se ve repetido */ }
  salida.items.sort((a, b) => (a.fecha || '9999') < (b.fecha || '9999') ? -1 : (a.fecha || '9999') > (b.fecha || '9999') ? 1 : 0);
  return salida;
}

module.exports = { listar, actividadesYaEnCumplimiento_ };
