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
 * «Detenida» no es una etapa: es una marca con motivo sobre la etapa en que va el punto.
 * Se quita sola al avanzar. Descartar también exige el motivo.
 *
 * Acceso: Administrador, Gerencia y las cuentas con el módulo `checklist`. Todos
 * ellos marcan y editan; borrar una lista completa es de quien la creó o del ADM.
 *
 * Cada seguimiento puede llevar links, fotos y archivos. Los archivos van al mismo almacén
 * que los adjuntos de solicitudes y se abren con su dirección con llave (/v1/archivo/<id>?k=…).
 * El router no exige `modulos`, así que puede_ es la verificación que protege.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');
const Almacenamiento = require('./almacenamiento');
const ArchivosSolicitud = require('./archivosSolicitud');

const MODULO = 'checklist';
const ESTADOS = { PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', POR_PROBAR: 'Por probar', LISTO: 'Cumplida', DESCARTADO: 'Descartada' };
const PRIORIDADES = ['Urgente', 'Alta', 'Media', 'Baja'];
const MAX_IMPORTAR = 1000;
const CARPETA = 'chk-seguimientos';
const MAX_ADJUNTOS = 10;
const MAX_ARCHIVOS_DIA = 100;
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
function anotar_(db, item, tipo, texto, ctx, antes, despues, adjuntos) {
  agregarFila_(db, 'CHK_SEGUIMIENTO', {
    seguimiento_id: crypto.randomUUID(), item_id: item.item_id, lista_id: item.lista_id, tipo: tipo, texto: texto || '',
    estado_antes: antes || '', estado_despues: despues || '', por: ctx.email, en: ahora_(),
    adjuntos: adjuntos && adjuntos.length ? JSON.stringify(adjuntos) : ''
  });
}

/**
 * Lo que el seguimiento dice del estado: desde cuándo está en su etapa, cuándo se movió por
 * última vez, cuántas veces falló al probarlo y cuántas se corrió la fecha. Editar un dato
 * no es un avance, así que no cuenta como movimiento.
 */
function resumenSeguimiento_(pasos, creadoEn) {
  const r = { estado_desde: creadoEn || '', ultimo_en: creadoEn || '', fallas: 0, aplazos: 0 };
  pasos.forEach((s) => {
    if (s.anulado) return;
    if (s.tipo === 'ESTADO' || s.tipo === 'NO_QUEDO') r.estado_desde = s.en;
    if (['ESTADO', 'NO_QUEDO', 'NOTA', 'DETENIDA', 'RETOMADA'].indexOf(s.tipo) !== -1) r.ultimo_en = s.en;
    if (s.tipo === 'NO_QUEDO') r.fallas++;
    if (s.tipo === 'FECHA' && s.antes && s.despues > s.antes) r.aplazos++;
  });
  return r;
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
      id: s.seguimiento_id, tipo: s.tipo, texto: s.anulado_en ? '' : s.texto, antes: s.estado_antes, despues: s.estado_despues, por: quien(s.por), en: s.en,
      adjuntos: s.anulado_en ? [] : adjuntosDe_(s), anulado: !!s.anulado_en, puede_quitar: puedeQuitar_(s, ctx)
    });
  });
  const items = leer_(db, 'CHK_ITEMS').filter((i) => i.lista_id === l.lista_id && si_(i.activo))
    .sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0))
    .map((i) => {
      const r = { item_id: i.item_id, titulo: i.titulo, estado: ESTADOS[i.estado] ? i.estado : 'PENDIENTE' };
      Object.keys(REFERENCIA).concat(Object.keys(GESTION)).forEach((k) => { r[k] = i[k] || ''; });
      r.hecho_por = quien(i.hecho_por); r.hecho_en = i.hecho_en || '';
      r.probado_por = quien(i.probado_por); r.probado_en = i.probado_en || '';
      r.detenida_motivo = i.detenida_motivo || ''; r.detenida_en = i.detenida_en || ''; r.detenida_por = quien(i.detenida_por);
      const pasos = notas[i.item_id] || [];
      Object.assign(r, resumenSeguimiento_(pasos, i.creado_en));
      r.seguimiento = pasos.slice().reverse();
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
  editar_(db, it, c, ctx);
  return { item_id: it.item_id };
}
/** Guarda lo que cambió y lo deja escrito. La fecha va aparte: así se sabe cuántas veces se corrió. */
function editar_(db, it, c, ctx) {
  const cambiados = Object.keys(c).filter((k) => String(it[k] || '') !== c[k]);
  if (!cambiados.length) return false;
  actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, Object.assign({}, c, { actualizado_por: ctx.email, actualizado_en: ahora_() }));
  const corto = { responsable: 'Responsable', prioridad: 'Prioridad', fase: 'Fase' };
  const texto = cambiados.filter((k) => k !== 'fecha_compromiso').map((k) => corto[k] ? corto[k] + ': ' + (it[k] || 'sin definir') + ' → ' + (c[k] || 'sin definir') : 'Cambió ' + NOMBRE_CAMPO[k]).join(' · ');
  if (texto) anotar_(db, it, 'EDITADO', texto, ctx);
  if (cambiados.indexOf('fecha_compromiso') !== -1) anotar_(db, it, 'FECHA', '', ctx, it.fecha_compromiso, c.fecha_compromiso);
  return true;
}
/** Responsable, fecha, prioridad o fase para varios puntos a la vez: o quedan todos o ninguno. */
function guardarVarios(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const ids = Array.isArray(data.item_ids) ? Array.from(new Set(data.item_ids.map(String))) : [];
  if (!ids.length) return errorValidacion('item_ids', 'Elige al menos un punto.');
  if (ids.length > MAX_IMPORTAR) return errorValidacion('item_ids', 'Son demasiados puntos.');
  const pedido = {};
  ['responsable', 'fecha_compromiso', 'prioridad', 'fase'].forEach((k) => { if (data[k] !== undefined) pedido[k] = data[k]; });
  if (!Object.keys(pedido).length) return errorValidacion('item_ids', 'Elige qué cambiar.');
  const r = campos_(pedido);
  if (r.error) return r.error;
  const listas = new Set(leer_(db, 'CHK_LISTAS').filter((l) => si_(l.activa)).map((l) => l.lista_id));
  const puntos = leer_(db, 'CHK_ITEMS').filter((i) => ids.indexOf(i.item_id) !== -1 && si_(i.activo) && listas.has(i.lista_id));
  if (puntos.length !== ids.length) return errorValidacion('item_ids', 'Alguno de esos puntos ya no existe. Actualiza la lista.');
  db.exec('BEGIN');
  try {
    const cambiados = puntos.filter((it) => editar_(db, it, r.campos, ctx)).length;
    db.exec('COMMIT');
    return { cambiados };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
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
  if (data.no_quedo && (nuevo !== 'EN_CURSO' || (it.estado !== 'POR_PROBAR' && it.estado !== 'LISTO'))) return errorValidacion('estado', 'Solo lo que ya estaba hecho puede volver porque no quedó.');
  if (nuevo === 'DESCARTADO' && !nota) return errorValidacion('nota', 'Escribe por qué se descarta.');
  const adj = leerAdjuntos_(db, it, data.adjuntos, ctx);
  if (adj.error) return adj.error;
  // Cambiar de etapa es que volvió a moverse: deja de estar detenida.
  const cambios = { estado: nuevo, detenida_motivo: '', detenida_en: '', detenida_por: '', actualizado_por: ctx.email, actualizado_en: ahora_() };
  const hecho = nuevo === 'POR_PROBAR' || nuevo === 'LISTO';
  if (!hecho) Object.assign(cambios, { hecho_por: '', hecho_en: '' });
  else if (!it.hecho_en) Object.assign(cambios, { hecho_por: ctx.email, hecho_en: ahora_() });
  Object.assign(cambios, nuevo === 'LISTO' ? { probado_por: ctx.email, probado_en: ahora_() } : { probado_por: '', probado_en: '' });
  actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, cambios);
  anotar_(db, it, data.no_quedo ? 'NO_QUEDO' : 'ESTADO', nota, ctx, it.estado, nuevo, adj.lista);
  return { estado: nuevo };
}
/** Detener (con motivo) o retomar. La etapa no cambia. */
function detener(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const it = item_(db, data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  const motivo = txt_(data.motivo, 400);
  if (data.retomar) {
    if (!it.detenida_en) return { detenida: false };
    actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, { detenida_motivo: '', detenida_en: '', detenida_por: '', actualizado_por: ctx.email, actualizado_en: ahora_() });
    anotar_(db, it, 'RETOMADA', motivo, ctx);
    return { detenida: false };
  }
  if (it.estado === 'LISTO' || it.estado === 'DESCARTADO') return errorValidacion('item_id', 'Ese punto ya está cerrado.');
  if (!motivo) return errorValidacion('motivo', 'Escribe qué se está esperando.');
  if (it.detenida_en && it.detenida_motivo === motivo) return { detenida: true };
  // Cambiar el motivo no reinicia la cuenta de días detenida.
  actualizarFilaPorId_(db, 'CHK_ITEMS', 'item_id', it.item_id, { detenida_motivo: motivo, detenida_en: it.detenida_en || ahora_(), detenida_por: ctx.email, actualizado_por: ctx.email, actualizado_en: ahora_() });
  anotar_(db, it, 'DETENIDA', motivo, ctx);
  return { detenida: true };
}
function comentar(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const it = item_(db, data && data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  const texto = txt_(data.texto, 2000);
  const adj = leerAdjuntos_(db, it, data.adjuntos, ctx);
  if (adj.error) return adj.error;
  if (!texto && !adj.lista.length) return errorValidacion('texto', 'Escribe qué pasó o agrega una foto, un archivo o un link.');
  anotar_(db, it, 'NOTA', texto, ctx, '', '', adj.lista);
  return { anotado: true };
}

// --- fotos, archivos y links de un seguimiento ----------------------------------------------
function adjuntosDe_(s) {
  try { const v = JSON.parse(s.adjuntos || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
function puedeQuitar_(s, ctx) {
  return s.tipo === 'NOTA' && !s.anulado_en && !!(ctx.super_admin || ctx.rol === 'ADM' || String(s.por).toLowerCase() === String(ctx.email).toLowerCase());
}
function enlace_(url) {
  const u = txt_(url, 1000);
  try { const p = new URL(u); return /^https?:$/.test(p.protocol) && !/\s/.test(u) ? u : ''; } catch (e) { return ''; }
}
/** Lo que manda la pantalla → lo que se guarda. Un archivo solo vale en su punto, para quien lo subió. */
function leerAdjuntos_(db, item, pedidos, ctx) {
  const v = Array.isArray(pedidos) ? pedidos : [];
  if (v.length > MAX_ADJUNTOS) return { error: errorValidacion('adjuntos', 'El máximo es ' + MAX_ADJUNTOS + ' adjuntos por seguimiento.') };
  const mios = v.some((a) => a && a.archivo_id) ? leer_(db, 'ARCHIVOS').filter((a) => a.solicitud_id === CARPETA && a.subsolicitud_id === item.item_id && a.subido_por === ctx.email) : [];
  const lista = [];
  for (const a of v) {
    if (a && a.archivo_id) {
      const f = mios.find((x) => x.archivo_id === a.archivo_id);
      if (!f) return { error: errorValidacion('adjuntos', 'Uno de los archivos no se encontró. Vuelve a subirlo.') };
      if (!lista.some((x) => x.archivo_id === f.archivo_id)) lista.push(vistaArchivo_(f));
      continue;
    }
    const url = enlace_(a && a.url);
    if (!url) return { error: errorValidacion('adjuntos', 'El link debe ser una dirección completa, por ejemplo https://drive.google.com/…') };
    lista.push({ tipo: 'enlace', url, nombre: txt_(a.nombre, 120) });
  }
  return { lista };
}
function vistaArchivo_(f) {
  return { tipo: /^image\//.test(f.tipo_mime) ? 'foto' : 'archivo', archivo_id: f.archivo_id, url: f.url, nombre: f.nombre_original, bytes: Number(f.tamano_bytes) || 0 };
}
/** Sube una foto o un archivo y devuelve su referencia, que después viaja con el seguimiento. */
function subirArchivo(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const it = item_(db, data.item_id);
  if (!it) return errorValidacion('item_id', 'Ese punto ya no existe.');
  const nombre = txt_(data.nombre_archivo, 180).replace(/[\\/"\n\r\t]/g, '_');
  const bytes = Buffer.from(String(data.contenido_base64 || ''), 'base64');
  if (!nombre || !bytes.length) return errorValidacion('archivo', 'El archivo llegó vacío. Vuelve a elegirlo.');
  const tipo = ArchivosSolicitud.resolverTipo_(bytes, nombre);
  if (!tipo) return errorValidacion('archivo', 'Ese formato no se puede subir. Sirven fotos, PDF, Word, Excel y PowerPoint; para un video, pega el link.');
  const tope = ArchivosSolicitud.LIMITES_TAMANO[tipo.categoria];
  if (bytes.length > tope) return errorValidacion('archivo', 'Pesa más de ' + Math.round(tope / 1048576) + ' MB. Súbelo a Drive y pega el link.');
  const ayer = new Date(Date.now() - 864e5).toISOString();
  if (leer_(db, 'ARCHIVOS').filter((a) => a.solicitud_id === CARPETA && a.subido_por === ctx.email && a.fecha_subida > ayer).length >= MAX_ARCHIVOS_DIA) return errorValidacion('archivo', 'Llegaste al máximo de ' + MAX_ARCHIVOS_DIA + ' archivos en un día.');
  return guardarArchivo_(db, it, nombre, bytes, tipo.mime, ctx);
}
async function guardarArchivo_(db, it, nombre, bytes, mime, ctx) {
  const id = crypto.randomUUID();
  const r = await Almacenamiento.subirArchivo_('solicitudes/' + CARPETA + '/' + id, bytes.toString('base64'), mime);
  if (!r || !r.ok) return errorValidacion('archivo', (r && r.message) || 'No se pudo guardar el archivo.');
  const f = {
    archivo_id: id, solicitud_id: CARPETA, subsolicitud_id: it.item_id, nombre_original: nombre, tipo_mime: mime, tamano_bytes: bytes.length,
    url: ArchivosSolicitud.URL_PUBLICA + '/v1/archivo/' + id + '?k=' + crypto.randomBytes(24).toString('base64url'), fecha_subida: ahora_(), subido_por: ctx.email
  };
  agregarFila_(db, 'ARCHIVOS', f);
  return vistaArchivo_(f);
}
/** Quitar un seguimiento propio (el administrador, cualquiera). En el historial queda que se quitó. */
function quitarSeguimiento(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const s = leer_(db, 'CHK_SEGUIMIENTO').find((x) => x.seguimiento_id === (data && data.seguimiento_id));
  if (!s || s.anulado_en || !item_(db, s.item_id)) return errorValidacion('seguimiento_id', 'Ese seguimiento ya no existe.');
  if (s.tipo !== 'NOTA') return errorValidacion('seguimiento_id', 'Los cambios de estado no se quitan del historial.');
  if (!puedeQuitar_(s, ctx)) return errorForbidden('Solo quien lo escribió o un administrador puede quitarlo.');
  actualizarFilaPorId_(db, 'CHK_SEGUIMIENTO', 'seguimiento_id', s.seguimiento_id, { anulado_en: ahora_(), anulado_por: ctx.email });
  return { quitado: true };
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

module.exports = { MODULO, ESTADOS, puede_, listar, obtener, guardarLista, eliminarLista, guardarItem, guardarVarios, eliminarItem, marcar, detener, comentar, subirArchivo, quitarSeguimiento, importar };
