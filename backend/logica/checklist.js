'use strict';

/**
 * checklist.js — módulo «Checklist» (23-12-2026).
 *
 * Listas de puntos que se van tiqueando, con seguimiento. Nace para la matriz de
 * mejoras de Gestión Integral («dejarla como un check en SIGSO, para ir tiqueando lo
 * que se va cumpliendo»), pero sirve para cualquier lista: se crea a mano o se trae
 * de un Excel.
 *
 * Cada punto tiene DOS checks, porque que algo esté hecho no significa que funcione:
 *   Hecho   → queda «Por probar»
 *   Probado → queda «Cumplida»
 * Si al probar no quedó bien, vuelve a «En curso» y hay que decir qué falló.
 *
 * Acceso: Administrador, Gerencia y las cuentas con el módulo `checklist`. Todos
 * ellos marcan y editan; borrar una lista completa es de quien la creó o del ADM.
 * El router no exige `modulos`, así que puede_ es la verificación que protege.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');

const MODULO = 'checklist';
const ESTADOS = { PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', POR_PROBAR: 'Por probar', LISTO: 'Cumplida', DESCARTADO: 'Descartada' };
const PRIORIDADES = ['Urgente', 'Alta', 'Media', 'Baja'];
const MAX_IMPORTAR = 1000;
// Texto que describe el punto: al volver a traer el Excel, esto se actualiza.
const REFERENCIA = { numero: 12, tema: 80, ubicacion: 240, tipo: 60, problema: 3000, propuesta: 3000, origen: 80, afecta: 600, tickets: 1500, relacionada: 200 };
// Lo que se gestiona en SIGSO: el Excel solo lo llena la primera vez.
const GESTION = { prioridad: 20, fase: 60, responsable: 80, fecha_compromiso: 10, observaciones: 3000 };
const LIMITES = Object.assign({ titulo: 240 }, REFERENCIA, GESTION);
const NOMBRE_CAMPO = {
  titulo: 'el título', numero: 'el número', tema: 'el tema', ubicacion: 'la ubicación', tipo: 'el tipo', problema: 'el problema', propuesta: 'la propuesta',
  origen: 'el origen', afecta: 'a quién afecta', tickets: 'los tickets', relacionada: 'los puntos relacionados', prioridad: 'la prioridad', fase: 'la fase',
  responsable: 'el responsable', fecha_compromiso: 'la fecha de compromiso', observaciones: 'las observaciones'
};

function ahora_() { return new Date().toISOString(); }
function si_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function txt_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max); }
function llave_(v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function leer_(db, t) { return leerFilas_(db, t, COLUMNAS[t]); }
function fechaValida_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
function puede_(ctx) {
  if (!ctx || !ctx.email) return false;
  if (ctx.super_admin || ctx.rol === 'ADM' || ctx.rol === 'GERENCIA') return true;
  return Array.isArray(ctx.modulos) && ctx.modulos.indexOf(MODULO) !== -1;
}
function sinAcceso_() { return errorForbidden('Checklist es solo para quienes tienen el módulo activado.'); }
function puedeBorrarLista_(lista, ctx) { return !!(ctx.super_admin || ctx.rol === 'ADM' || String(lista.creado_por).toLowerCase() === String(ctx.email).toLowerCase()); }

function nombres_(db) {
  const m = {};
  leer_(db, 'CUENTAS_PORTAL').forEach((c) => {
    let emails = [];
    try { emails = JSON.parse(c.emails || '[]'); } catch (e) { emails = String(c.emails || '').split(/[,;\s]+/); }
    (Array.isArray(emails) ? emails : []).forEach((e) => { if (e && c.nombre) m[String(e).trim().toLowerCase()] = String(c.nombre).trim(); });
  });
  return m;
}
function lista_(db, id) { return leer_(db, 'CHK_LISTAS').find((l) => l.lista_id === id && si_(l.activa)); }
function item_(db, id) {
  const it = leer_(db, 'CHK_ITEMS').find((x) => x.item_id === id && si_(x.activo));
  return it && lista_(db, it.lista_id) ? it : null;
}
function conteo_(items) {
  const c = { total: 0, PENDIENTE: 0, EN_CURSO: 0, POR_PROBAR: 0, LISTO: 0, DESCARTADO: 0 };
  items.forEach((i) => { c[ESTADOS[i.estado] ? i.estado : 'PENDIENTE']++; });
  // Lo descartado no se va a hacer: no cuenta para el avance.
  c.total = items.length - c.DESCARTADO;
  return c;
}
function anotar_(db, item, tipo, texto, ctx, antes, despues) {
  agregarFila_(db, 'CHK_SEGUIMIENTO', {
    seguimiento_id: crypto.randomUUID(), item_id: item.item_id, lista_id: item.lista_id, tipo: tipo, texto: texto || '',
    estado_antes: antes || '', estado_despues: despues || '', por: ctx.email, en: ahora_()
  });
}

// --- lectura --------------------------------------------------------------------------------
function listar(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const items = leer_(db, 'CHK_ITEMS').filter((i) => si_(i.activo));
  return {
    listas: leer_(db, 'CHK_LISTAS').filter((l) => si_(l.activa)).map((l) => ({
      lista_id: l.lista_id, nombre: l.nombre, descripcion: l.descripcion || '', creado_en: l.creado_en,
      conteo: conteo_(items.filter((i) => i.lista_id === l.lista_id))
    })).sort((a, b) => String(a.creado_en).localeCompare(String(b.creado_en)))
  };
}

function obtener(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const l = lista_(db, data && data.lista_id);
  if (!l) return errorValidacion('lista_id', 'Esa lista ya no existe.');
  const nombres = nombres_(db);
  const quien = (e) => nombres[String(e || '').toLowerCase()] || e || '';
  const notas = {};
  leer_(db, 'CHK_SEGUIMIENTO').filter((s) => s.lista_id === l.lista_id).forEach((s) => {
    (notas[s.item_id] = notas[s.item_id] || []).push({
      tipo: s.tipo, texto: s.texto, antes: s.estado_antes, despues: s.estado_despues, por: quien(s.por), en: s.en
    });
  });
  const items = leer_(db, 'CHK_ITEMS').filter((i) => i.lista_id === l.lista_id && si_(i.activo))
    .sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0))
    .map((i) => {
      const r = { item_id: i.item_id, titulo: i.titulo, estado: ESTADOS[i.estado] ? i.estado : 'PENDIENTE' };
      Object.keys(REFERENCIA).concat(Object.keys(GESTION)).forEach((k) => { r[k] = i[k] || ''; });
      r.hecho_por = quien(i.hecho_por); r.hecho_en = i.hecho_en || '';
      r.probado_por = quien(i.probado_por); r.probado_en = i.probado_en || '';
      r.seguimiento = (notas[i.item_id] || []).slice().reverse();
      return r;
    });
  return {
    lista: { lista_id: l.lista_id, nombre: l.nombre, descripcion: l.descripcion || '' },
    items: items, conteo: conteo_(items), puede_eliminar: puedeBorrarLista_(l, ctx)
  };
}

// --- listas ---------------------------------------------------------------------------------
function crearLista_(db, nombre, descripcion, ctx) {
  const id = crypto.randomUUID();
  agregarFila_(db, 'CHK_LISTAS', { lista_id: id, nombre: nombre, descripcion: descripcion, activa: true, creado_por: ctx.email, creado_en: ahora_(), actualizado_por: ctx.email, actualizado_en: ahora_() });
  return id;
}
function guardarLista(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const nombre = txt_(data.nombre, 120), descripcion = txt_(data.descripcion, 400);
  if (!nombre) return errorValidacion('nombre', 'Escribe el nombre de la lista.');
  if (!data.lista_id) return { lista_id: crearLista_(db, nombre, descripcion, ctx) };
  if (!lista_(db, data.lista_id)) return errorValidacion('lista_id', 'Esa lista ya no existe.');
  actualizarFilaPorId_(db, 'CHK_LISTAS', 'lista_id', data.lista_id, { nombre, descripcion, actualizado_por: ctx.email, actualizado_en: ahora_() });
  return { lista_id: data.lista_id };
}
// Borrado lógico: la lista deja de verse, sus filas quedan en la base.
function eliminarLista(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const l = lista_(db, data && data.lista_id);
  if (!l) return errorValidacion('lista_id', 'Esa lista ya no existe.');
  if (!puedeBorrarLista_(l, ctx)) return errorForbidden('Solo quien creó la lista o un administrador puede eliminarla.');
  actualizarFilaPorId_(db, 'CHK_LISTAS', 'lista_id', l.lista_id, { activa: false, actualizado_por: ctx.email, actualizado_en: ahora_() });
  return { eliminada: true };
}

// --- puntos ---------------------------------------------------------------------------------
/** Limpia los campos presentes en `data`. Devuelve { campos } o { error }. */
function campos_(data) {
  const campos = {};
  Object.keys(LIMITES).forEach((k) => { if (data[k] !== undefined) campos[k] = txt_(data[k], LIMITES[k]); });
  if (campos.prioridad) {
    const p = PRIORIDADES.find((x) => llave_(x) === llave_(campos.prioridad));
    if (!p) return { error: errorValidacion('prioridad', 'La prioridad debe ser Urgente, Alta, Media o Baja.') };
    campos.prioridad = p;
  }
  if (campos.fecha_compromiso && !fechaValida_(campos.fecha_compromiso)) return { error: errorValidacion('fecha_compromiso', 'La fecha de compromiso no es válida.') };
  return { campos };
}
function guardarItem(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const r = campos_(data);
  if (r.error) return r.error;
  const c = r.campos;
  if (!data.item_id) {
    if (!lista_(db, data.lista_id)) return errorValidacion('lista_id', 'Esa lista ya no existe.');
    if (!c.titulo) return errorValidacion('titulo', 'Escribe qué hay que hacer.');
    // También cuentan los eliminados: un número ya usado no se repite.
    const hermanos = leer_(db, 'CHK_ITEMS').filter((i) => i.lista_id === data.lista_id);
    const max = (k) => hermanos.reduce((m, i) => Math.max(m, Number(i[k]) || 0), 0);
    const item = Object.assign({
      item_id: crypto.randomUUID(), lista_id: data.lista_id, orden: max('orden') + 1, estado: 'PENDIENTE', activo: true,
      creado_por: ctx.email, creado_en: ahora_()
    }, c, { numero: c.numero || String(max('numero') + 1) });
    agregarFila_(db, 'CHK_ITEMS', item);
    anotar_(db, item, 'CREADO', 'Agregó el punto', ctx);
    return { item_id: item.item_id };
  }
  const it = item_(db, data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  if (c.titulo === '') return errorValidacion('titulo', 'Escribe qué hay que hacer.');
  const cambiados = Object.keys(c).filter((k) => String(it[k] || '') !== c[k]);
  if (cambiados.length) {
    actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, Object.assign({}, c, { actualizado_por: ctx.email, actualizado_en: ahora_() }));
    const corto = { responsable: 'Responsable', fecha_compromiso: 'Fecha de compromiso', prioridad: 'Prioridad', fase: 'Fase' };
    const texto = cambiados.map((k) => corto[k] ? corto[k] + ': ' + (it[k] || 'sin definir') + ' → ' + (c[k] || 'sin definir') : 'Cambió ' + NOMBRE_CAMPO[k]).join(' · ');
    anotar_(db, it, 'EDITADO', texto, ctx);
  }
  return { item_id: it.item_id };
}
function eliminarItem(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const it = item_(db, data && data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, { activo: false, actualizado_por: ctx.email, actualizado_en: ahora_() });
  anotar_(db, it, 'ELIMINADO', 'Eliminó el punto', ctx);
  return { eliminado: true };
}

/** Los dos checks y los demás estados. Devolver a curso algo por probar exige decir qué falló. */
function marcar(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const it = item_(db, data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  const nuevo = String(data.estado || ''), nota = txt_(data.nota, 2000);
  if (!ESTADOS[nuevo]) return errorValidacion('estado', 'Estado desconocido.');
  if (data.no_quedo && !nota) return errorValidacion('nota', 'Escribe qué falló al probarlo.');
  if (nuevo === it.estado) return { estado: nuevo };
  const cambios = { estado: nuevo, actualizado_por: ctx.email, actualizado_en: ahora_() };
  const hecho = nuevo === 'POR_PROBAR' || nuevo === 'LISTO';
  if (!hecho) Object.assign(cambios, { hecho_por: '', hecho_en: '' });
  else if (!it.hecho_en) Object.assign(cambios, { hecho_por: ctx.email, hecho_en: ahora_() });
  Object.assign(cambios, nuevo === 'LISTO' ? { probado_por: ctx.email, probado_en: ahora_() } : { probado_por: '', probado_en: '' });
  actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, cambios);
  anotar_(db, it, data.no_quedo ? 'NO_QUEDO' : 'ESTADO', nota, ctx, it.estado, nuevo);
  return { estado: nuevo };
}
function comentar(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const it = item_(db, data && data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  const texto = txt_(data.texto, 2000);
  if (!texto) return errorValidacion('texto', 'Escribe el avance.');
  anotar_(db, it, 'NOTA', texto, ctx);
  return { anotado: true };
}

// --- traer de un Excel ----------------------------------------------------------------------
/** Estado del Excel → estado del checklist. «En curso» con la nota «falta probar» ya está hecho. */
function estadoImportado_(texto, observaciones) {
  const k = llave_(texto);
  if (['listo', 'lista', 'cumplida', 'cumplido', 'terminado', 'terminada', 'ok'].indexOf(k) !== -1) return 'LISTO';
  if (k === 'descartado' || k === 'descartada') return 'DESCARTADO';
  if (k === 'por probar') return 'POR_PROBAR';
  if (k === 'en curso' || k === 'en proceso') return /falta probar/.test(llave_(observaciones)) ? 'POR_PROBAR' : 'EN_CURSO';
  return 'PENDIENTE';
}
/**
 * data: { nombre } crea una lista nueva, o { lista_id } actualiza una existente. Un punto se
 * reconoce por su TÍTULO (los números de la planilla cambian entre versiones). En los que ya
 * estaban solo se actualiza la descripción: lo marcado y gestionado en SIGSO no se toca.
 */
function importar(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const filas = Array.isArray(data.items) ? data.items : [];
  if (!filas.length) return errorValidacion('items', 'El archivo no trae puntos.');
  if (filas.length > MAX_IMPORTAR) return errorValidacion('items', 'Son demasiados puntos: el máximo es ' + MAX_IMPORTAR + '.');
  if (data.lista_id && !lista_(db, data.lista_id)) return errorValidacion('lista_id', 'Esa lista ya no existe.');
  const nombre = txt_(data.nombre, 120);
  if (!data.lista_id && !nombre) return errorValidacion('nombre', 'Escribe el nombre de la lista.');
  // Se revisa todo antes de escribir: o entra completo o no entra nada.
  const limpias = [], vistos = new Set();
  for (let n = 0; n < filas.length; n++) {
    const f = filas[n] || {}, r = campos_(f);
    if (r.error) return errorValidacion('items', 'Punto ' + (txt_(f.numero, 12) || n + 1) + ': ' + r.error.message);
    const k = llave_(r.campos.titulo);
    if (!k) return errorValidacion('items', 'El punto ' + (txt_(f.numero, 12) || n + 1) + ' no tiene título.');
    if (vistos.has(k)) return errorValidacion('items', 'El punto «' + r.campos.titulo + '» está repetido en el archivo.');
    vistos.add(k);
    limpias.push({ k, c: r.campos, estadoTexto: txt_(f.estado, 40) });
  }
  db.exec('BEGIN');
  try {
    const listaId = data.lista_id || crearLista_(db, nombre, txt_(data.descripcion, 400), ctx);
    const actuales = leer_(db, 'CHK_ITEMS').filter((i) => i.lista_id === listaId && si_(i.activo));
    const porTitulo = new Map(actuales.map((i) => [llave_(i.titulo), i]));
    let orden = actuales.reduce((m, i) => Math.max(m, Number(i.orden) || 0), 0), nuevos = 0, actualizados = 0;
    limpias.forEach((x) => {
      const previo = porTitulo.get(x.k);
      if (previo) {
        const cambios = {};
        Object.keys(REFERENCIA).forEach((k) => { if (x.c[k] && x.c[k] !== String(previo[k] || '')) cambios[k] = x.c[k]; });
        if (!Object.keys(cambios).length) return;
        actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', previo.item_id, Object.assign(cambios, { actualizado_por: ctx.email, actualizado_en: ahora_() }));
        anotar_(db, previo, 'EDITADO', 'Actualizó la descripción desde el Excel', ctx);
        actualizados++;
        return;
      }
      const estado = estadoImportado_(x.estadoTexto, x.c.observaciones);
      const item = Object.assign({ item_id: crypto.randomUUID(), lista_id: listaId, orden: ++orden, activo: true, creado_por: ctx.email, creado_en: ahora_() }, x.c, { estado });
      agregarFila_(db, 'CHK_ITEMS', item);
      anotar_(db, item, 'CREADO', 'Vino del Excel' + (x.estadoTexto ? ' como «' + x.estadoTexto + '»' : ', sin estado'), ctx, '', estado);
      nuevos++;
    });
    db.exec('COMMIT');
    return { lista_id: listaId, nuevos, actualizados, sin_cambios: limpias.length - nuevos - actualizados };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { MODULO, ESTADOS, puede_, listar, obtener, guardarLista, eliminarLista, guardarItem, eliminarItem, marcar, comentar, importar };
