'use strict';

/**
 * podcastComercial.js — COMERCIAL del podcast «Vida de Contratistas» (2026-12-06).
 *
 * Pedido del Director (WhatsApp 06-12): «debería haber alguien de comercial
 * para que conozca al invitado y así poder seguir más adelante… cada invitado
 * deberíamos hacer una ficha como prospecto y después llevar estadística de
 * qué tanto provecho sacamos de ese invitado».
 *
 * Decisiones del dueño (06-12):
 *  - la encargada es Valentina Caballero (ejecutiva de ventas), con la función
 *    «Comercial» del equipo del podcast. NO va al set: llama o escribe al
 *    invitado en los días siguientes, con la derivación en la mano.
 *  - la ficha de prospecto llega HASTA LA VENTA CON MONTO: estado (nuevo →
 *    contactado → reunión → propuesta → cliente / no se dio), líneas de
 *    interés, próxima acción con fecha, gestiones anotadas y lo vendido.
 *  - el «provecho» se mide con todo: ventas y montos, contactos y
 *    oportunidades, referidos que trajo al podcast y alcance del capítulo.
 *
 * Una ficha por capítulo (PODCAST_PROSPECTOS). Mientras nadie la toca se
 * muestra en «Nuevo» con lo que ya se sabe (capítulo, formulario del invitado
 * y derivación); la fila se crea al primer guardado.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const ESTADOS = [
  { clave: 'nuevo', nombre: 'Nuevo' },
  { clave: 'contactado', nombre: 'Contactado' },
  { clave: 'reunion', nombre: 'Reunión' },
  { clave: 'propuesta', nombre: 'Propuesta' },
  { clave: 'cliente', nombre: 'Cliente' },
  { clave: 'no_se_dio', nombre: 'No se dio' }
];
const CERRADOS = ['cliente', 'no_se_dio'];
const TIPOS = [
  { clave: 'llamada', nombre: 'Llamada' },
  { clave: 'whatsapp', nombre: 'WhatsApp' },
  { clave: 'correo', nombre: 'Correo' },
  { clave: 'reunion', nombre: 'Reunión' },
  { clave: 'visita', nombre: 'Visita' }
];
const SI_NO = ['si', 'no'];
// Clasificación (07-12): qué tipo de prospecto es y cuánto potencial tiene.
const CLASES = [
  { clave: 'cliente', nombre: 'Cliente directo', ayuda: 'Puede comprar él mismo (su empresa o su emprendimiento).' },
  { clave: 'puerta', nombre: 'Puerta a su empresa', ayuda: 'No decide la compra, pero puede presentarnos a quien decide.' },
  { clave: 'aliado', nombre: 'Aliado', ayuda: 'Institución o profesional con quien conviene una alianza (contenidos, alumnos, referidos).' },
  { clave: 'difusor', nombre: 'Difusor', ayuda: 'Tiene audiencia en redes que es nuestro público.' }
];
const POTENCIAL = [{ clave: 'alto', nombre: 'Alto' }, { clave: 'medio', nombre: 'Medio' }, { clave: 'bajo', nombre: 'Bajo' }];
const TEXTOS = { perfil: 3000, necesidades: 3000, abordaje: 3000, redes: 600 };
function esDe_(lista, v) { return lista.some((x) => x.clave === v); }

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function t_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 300); }
function fecha_(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function ahora_() { return new Date().toISOString(); }
function json_(v, def) { if (v && typeof v === 'object') return v; try { const x = JSON.parse(v); return x == null ? def : x; } catch (e) { return def; } }
function errorValidacion_(campo, message) { return { _validationError: true, campo, message }; }
function lineas_() { return require('./minutasDerivacion').LINEAS; }
function monto_(v) { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d-]/g, ''))); return n > 0 ? n : 0; }
function esEstado_(e) { return ESTADOS.some((x) => x.clave === e); }

function filas_(db) { return leer_(db, 'PODCAST_PROSPECTOS').filter(activa_); }
function filaDe_(db, capituloId) { return filas_(db).find((p) => p.capitulo_id === capituloId) || null; }

// ¿Paso automático cumplido? (los usa el recorrido del capítulo en podcast.js)
function autoDe_(db, capituloId) {
  const f = filaDe_(db, capituloId);
  return { gestion: !!(f && json_(f.gestiones, []).length), cierre: !!(f && CERRADOS.indexOf(f.estado) !== -1) };
}

// La ficha de prospecto de un capítulo (`c` es la vista del capítulo de podcast.js).
// Lo que no se anotó en la ficha se completa con el formulario del invitado y la derivación.
// E4-d: nombre del cliente en el maestro.
function nombreMaestro_(db, id) { const m = leer_(db, 'CAT_CLIENTES').find((x) => x.cliente_id === id); return m ? (m.razon_social || id) : ''; }
function ficha_(db, c, fila, postulaciones, equipo) {
  const f = fila || {};
  const inv = c.invitacion || {};
  const D = require('./minutasDerivacion');
  const dv = c.minuta_id ? D.vista_(db, c.minuta_id, true) : null;
  const der = dv ? dv.datos : null;
  const dInv = der ? der.invitado : {};
  const contactos = der ? der.contactos : [];
  const oportunidades = der ? lineas_().filter((l) => der.oportunidades[l] && der.oportunidades[l].interes).map((l) => ({ linea: l, interes: der.oportunidades[l].interes, nota: der.oportunidades[l].nota })) : [];
  const gestiones = json_(f.gestiones, []).slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const ventas = json_(f.ventas, []).slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  // Referidos que trajo al podcast: invitaciones o postulaciones que vienen de su formulario.
  const referidos = inv.postulacion_id ? postulaciones.filter((p) => p.referido_de === inv.postulacion_id && p.estado !== 'DESCARTADA')
    .map((p) => ({ nombre: p.nombre || '', estado: p.estado || '', capitulo: !!p.capitulo_id })) : [];
  const estado = esEstado_(f.estado) ? f.estado : 'nuevo';
  const lineasFicha = json_(f.lineas, null);
  const lineas = Array.isArray(lineasFicha) ? lineasFicha.filter((l) => lineas_().indexOf(l) !== -1) : oportunidades.map((o) => o.linea);
  const resp = norm_(f.responsable) || ((equipo.find((m) => m.funciones.indexOf('comercial') !== -1) || {}).email || '');
  const respM = equipo.find((m) => m.email && m.email === resp);
  const monto = ventas.reduce((s, v) => s + (Number(v.monto) || 0), 0);
  return {
    prospecto_id: f.prospecto_id || '', capitulo_id: c.capitulo_id, numero: c.numero, estado_capitulo: c.estado, titulo: c.titulo,
    invitado: c.invitado, cargo: c.cargo, empresa: f.empresa || c.empresa || inv.empresa || dInv.empresa || '',
    tipo: esDe_(CLASES, f.tipo) ? f.tipo : '', potencial: esDe_(POTENCIAL, f.potencial) ? f.potencial : '',
    perfil: f.perfil || '', necesidades: f.necesidades || '', abordaje: f.abordaje || '', redes: f.redes || '', fuente: f.fuente || '',
    youtube_id: c.youtube_id || '',
    empresa_capitulo: c.empresa || '',
    rubro: f.rubro || inv.rubro || dInv.rubro || '', telefono: f.telefono || inv.telefono || dInv.telefono || '', correo: f.correo || inv.correo || dInv.correo || '',
    es_cliente: SI_NO.indexOf(f.es_cliente) !== -1 ? f.es_cliente : '',
    cliente_id: f.es_cliente === 'si' ? (f.cliente_id || '') : '', cliente_nombre: f.es_cliente === 'si' && f.cliente_id ? nombreMaestro_(db, f.cliente_id) : '',
    estado, cerrado: CERRADOS.indexOf(estado) !== -1, lineas,
    proxima_accion: f.proxima_accion || '', proxima_fecha: fecha_(f.proxima_fecha), nota: f.nota || '',
    responsable: resp, responsable_nombre: respM ? respM.nombre : '',
    gestiones, ventas, monto,
    contactos: contactos.map((x) => ({ nombre: x.nombre, empresa: x.empresa, cargo: x.cargo, telefono: x.telefono, correo: x.correo, autoriza: x.autoriza })),
    oportunidades, referidos,
    vistas: c.vistas, url: c.url, derivacion: !!dv, derivacion_enviada: !!(dv && dv.envios.length), minuta_id: c.minuta_id || '',
    actualizado_en: f.actualizado_en || ''
  };
}

// La pestaña Comercial: las fichas y el «provecho» de cada invitado y del total.
function vista_(db, capitulos, equipo, hoy) {
  const filas = {};
  filas_(db).forEach((p) => { filas[p.capitulo_id] = p; });
  const postulaciones = leer_(db, 'PODCAST_POSTULACIONES').filter(activa_);
  const fichas = capitulos.map((c) => {
    const x = ficha_(db, c, filas[c.capitulo_id], postulaciones, equipo);
    x.proxima_vencida = !x.cerrado && !!x.proxima_fecha && x.proxima_fecha < hoy;
    x.reuniones = x.gestiones.filter((g) => g.tipo === 'reunion' || g.tipo === 'visita').length;
    return x;
  });
  const orden = ESTADOS.map((e) => e.clave);
  const llego = (x, e) => orden.indexOf(x.estado) >= orden.indexOf(e) && x.estado !== 'no_se_dio';
  const por_linea = {};
  lineas_().forEach((l) => { por_linea[l] = { oportunidades: 0, ventas: 0, monto: 0 }; });
  fichas.forEach((x) => {
    x.oportunidades.forEach((o) => { if (por_linea[o.linea]) por_linea[o.linea].oportunidades++; });
    x.ventas.forEach((v) => { if (por_linea[v.linea]) { por_linea[v.linea].ventas++; por_linea[v.linea].monto += Number(v.monto) || 0; } });
  });
  const suma = (fn) => fichas.reduce((s, x) => s + fn(x), 0);
  const clientes = fichas.filter((x) => x.estado === 'cliente').length;
  return {
    fichas, estados: ESTADOS, tipos: TIPOS, lineas: lineas_(), clases: CLASES, potenciales: POTENCIAL,
    // Fichas a las que aún les falta lo que el invitado contó en su capítulo (botón «Completar»).
    por_completar: fichas.filter((x) => FICHAS_[x.youtube_id] && faltaAlgo_(x, FICHAS_[x.youtube_id])).length,
    totales: {
      invitados: fichas.length,
      contactados: fichas.filter((x) => x.estado !== 'nuevo').length,
      reuniones: fichas.filter((x) => llego(x, 'reunion') || x.reuniones > 0).length,
      propuestas: fichas.filter((x) => llego(x, 'propuesta')).length,
      clientes, no_se_dio: fichas.filter((x) => x.estado === 'no_se_dio').length,
      ventas: suma((x) => x.ventas.length), monto: suma((x) => x.monto),
      contactos: suma((x) => x.contactos.length), oportunidades: suma((x) => x.oportunidades.length),
      referidos: suma((x) => x.referidos.length), vistas: suma((x) => x.vistas || 0),
      gestiones: suma((x) => x.gestiones.length),
      conversion: fichas.length ? Math.round(clientes * 100 / fichas.length) : 0,
      vencidas: fichas.filter((x) => x.proxima_vencida).length,
      por_clase: CLASES.reduce((o, k) => { o[k.clave] = fichas.filter((x) => x.tipo === k.clave).length; return o; }, {}),
      por_potencial: POTENCIAL.reduce((o, k) => { o[k.clave] = fichas.filter((x) => x.potencial === k.clave).length; return o; }, {}),
      sin_clasificar: fichas.filter((x) => !x.tipo || !x.potencial).length
    },
    por_linea
  };
}

// Guardar la ficha: sus datos, o agregar / quitar una gestión o una venta.
function guardar(db, data, contexto) {
  const P = require('./podcast');
  if (!P.puede_(contexto, db)) return { _forbidden: true, message: 'El podcast lo ven ADM, gerencia, el equipo del podcast y quienes tienen el módulo Podcast.' };
  const d = data || {};
  const c = leer_(db, 'PODCAST_CAPITULOS').find((x) => x.capitulo_id === d.capitulo_id && activa_(x));
  if (!c) return errorValidacion_('capitulo_id', 'El capítulo no existe.');
  const yo = norm_(contexto.email);
  const previa = filaDe_(db, c.capitulo_id);
  const cambios = {};
  if (d.estado !== undefined) {
    if (!esEstado_(d.estado)) return errorValidacion_('estado', 'Ese estado no existe.');
    cambios.estado = d.estado;
  }
  ['rubro', 'telefono', 'correo', 'empresa'].forEach((k) => { if (d[k] !== undefined) cambios[k] = t_(d[k], 160); });
  Object.keys(TEXTOS).forEach((k) => { if (d[k] !== undefined) cambios[k] = t_(d[k], TEXTOS[k]); });
  if (d.tipo !== undefined) cambios.tipo = esDe_(CLASES, d.tipo) ? d.tipo : '';
  if (d.potencial !== undefined) cambios.potencial = esDe_(POTENCIAL, d.potencial) ? d.potencial : '';
  if (d.es_cliente !== undefined) cambios.es_cliente = SI_NO.indexOf(d.es_cliente) !== -1 ? d.es_cliente : '';
  // E4-d: si ya es cliente, cuál es en el maestro; si deja de serlo, se suelta el enlace.
  if (d.cliente_id !== undefined) {
    const id = t_(d.cliente_id, 80);
    if (id && !leer_(db, 'CAT_CLIENTES').some((x) => x.cliente_id === id)) return errorValidacion_('cliente_id', 'Ese cliente no está en el maestro.');
    cambios.cliente_id = id;
  }
  if (cambios.es_cliente !== undefined && cambios.es_cliente !== 'si') cambios.cliente_id = '';
  if (d.lineas !== undefined) cambios.lineas = JSON.stringify((Array.isArray(d.lineas) ? d.lineas : []).filter((l) => lineas_().indexOf(l) !== -1));
  if (d.proxima_accion !== undefined) cambios.proxima_accion = t_(d.proxima_accion, 300);
  if (d.proxima_fecha !== undefined) cambios.proxima_fecha = fecha_(d.proxima_fecha);
  if (d.nota !== undefined) cambios.nota = t_(d.nota, 2000);
  if (d.responsable !== undefined) {
    const r = norm_(d.responsable);
    if (r && !leer_(db, 'USUARIOS').some((u) => norm_(u.email) === r)) return errorValidacion_('responsable', 'Ese correo no es una cuenta de SIGSO.');
    cambios.responsable = r;
  }
  let gestiones = json_(previa && previa.gestiones, []);
  let ventas = json_(previa && previa.ventas, []);
  if (d.gestion) {
    const g = d.gestion;
    const nota = t_(g.nota, 1500);
    if (!nota) return errorValidacion_('gestion', 'Escribe qué se conversó.');
    if (!TIPOS.some((x) => x.clave === g.tipo)) return errorValidacion_('gestion', 'Elige cómo fue el contacto.');
    gestiones = gestiones.concat([{ id: crypto.randomUUID().slice(0, 8), fecha: fecha_(g.fecha) || require('./podcast').hoy_(), tipo: g.tipo, con: t_(g.con, 120), nota, por: yo, en: ahora_() }]);
    cambios.gestiones = JSON.stringify(gestiones);
    // La primera gestión deja al prospecto «Contactado» si seguía en «Nuevo».
    if (cambios.estado === undefined && (!previa || !esEstado_(previa.estado) || previa.estado === 'nuevo')) cambios.estado = 'contactado';
  }
  if (d.quitar_gestion) { gestiones = gestiones.filter((g) => g.id !== d.quitar_gestion); cambios.gestiones = JSON.stringify(gestiones); }
  if (d.venta) {
    const v = d.venta;
    const monto = monto_(v.monto);
    if (lineas_().indexOf(v.linea) === -1) return errorValidacion_('venta', 'Elige la línea de lo que se vendió.');
    if (!monto) return errorValidacion_('venta', 'Escribe el monto vendido (en pesos).');
    ventas = ventas.concat([{ id: crypto.randomUUID().slice(0, 8), fecha: fecha_(v.fecha) || require('./podcast').hoy_(), linea: v.linea, monto, cliente: t_(v.cliente, 160), detalle: t_(v.detalle, 600), por: yo, en: ahora_() }]);
    cambios.ventas = JSON.stringify(ventas);
    // Una venta lo deja «Cliente».
    if (cambios.estado === undefined) cambios.estado = 'cliente';
  }
  if (d.quitar_venta) { ventas = ventas.filter((v) => v.id !== d.quitar_venta); cambios.ventas = JSON.stringify(ventas); }
  cambios.actualizado_por = yo;
  cambios.actualizado_en = ahora_();
  if (previa) { actualizarFilaPorId_(db, 'PODCAST_PROSPECTOS', 'prospecto_id', previa.prospecto_id, cambios); return { prospecto_id: previa.prospecto_id, estado: cambios.estado || previa.estado }; }
  const fila = Object.assign({
    prospecto_id: crypto.randomUUID(), capitulo_id: c.capitulo_id, estado: 'nuevo', rubro: '', telefono: '', correo: '', es_cliente: '', lineas: '',
    proxima_accion: '', proxima_fecha: '', nota: '', responsable: '', gestiones: '[]', ventas: '[]', creado_por: yo, fecha_creacion: ahora_(), activa: true,
    empresa: '', tipo: '', potencial: '', perfil: '', necesidades: '', abordaje: '', redes: '', fuente: ''
  }, cambios);
  agregarFila_(db, 'PODCAST_PROSPECTOS', fila);
  return { prospecto_id: fila.prospecto_id, estado: fila.estado };
}

// --- Completar con lo que contaron en el podcast (07-12) -----------------------------------------
const FICHAS_ = require('./podcastComercialFichas').FICHAS;
const CAMPOS_FICHA = ['empresa', 'rubro', 'telefono', 'tipo', 'potencial', 'perfil', 'necesidades', 'abordaje', 'redes', 'proxima_accion', 'proxima_fecha'];
// ¿Le falta a la ficha algo que la ficha armada sí trae? (vacío en la ficha, lleno en la armada)
function faltaAlgo_(x, s) {
  return CAMPOS_FICHA.some((k) => s[k] && !x[k] && !(k === 'empresa' && x.empresa_capitulo)) || (s.lineas && s.lineas.length && !x.lineas.length);
}
// Llena SOLO lo vacío de cada ficha con lo que el invitado contó en su capítulo; nunca pisa lo anotado.
function completar(db, data, contexto) {
  const P = require('./podcast');
  if (!P.puede_(contexto, db)) return { _forbidden: true, message: 'El podcast lo ven ADM, gerencia, el equipo del podcast y quienes tienen el módulo Podcast.' };
  const caps = leer_(db, 'PODCAST_CAPITULOS').filter((c) => activa_(c) && FICHAS_[c.youtube_id]);
  let fichas = 0, campos = 0;
  caps.forEach((c) => {
    const s = FICHAS_[c.youtube_id];
    const f = filaDe_(db, c.capitulo_id) || {};
    const d = { capitulo_id: c.capitulo_id };
    CAMPOS_FICHA.forEach((k) => {
      if (!s[k] || String(f[k] || '').trim()) return;
      if (k === 'empresa' && String(c.empresa || '').trim()) return; // la del capítulo ya está
      d[k] = s[k];
    });
    // Líneas: solo si la ficha nunca las anotó (vacío = toma las de la derivación).
    if (s.lineas && s.lineas.length && !json_(f.lineas, null)) d.lineas = s.lineas;
    const n = Object.keys(d).length - 1;
    if (!n) return;
    const r = guardar(db, d, contexto);
    if (r && (r._validationError || r._forbidden)) return;
    if (!String(f.fuente || '').trim()) actualizarFilaPorId_(db, 'PODCAST_PROSPECTOS', 'prospecto_id', r.prospecto_id, { fuente: require('./podcastComercialFichas').FUENTE });
    fichas++; campos += n;
  });
  return { fichas, campos };
}

module.exports = { vista_, guardar, completar, autoDe_, ESTADOS, TIPOS, CERRADOS, CLASES, POTENCIAL };
