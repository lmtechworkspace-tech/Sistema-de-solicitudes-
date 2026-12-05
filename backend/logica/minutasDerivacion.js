'use strict';

/**
 * minutasDerivacion.js — DERIVACIÓN A COMERCIAL de una minuta (2026-12-05).
 *
 * Decisión del dueño (05-12): NO hay módulo comercial. Lo que el entrevistador
 * del podcast anota para comercial (datos del invitado, acuerdos, contactos
 * que nombró, oportunidades por línea, próximo paso) se llena en SIGSO, dentro
 * de la minuta del capítulo, y se DESCARGA en Word editable (o PDF) para
 * enviarlo al equipo comercial, que no necesita entrar a SIGSO.
 *
 * Reglas:
 *  - SIGSO es el registro fiel: las correcciones de contenido se hacen aquí y
 *    se vuelve a descargar; Word queda para retoques antes de enviar.
 *  - Cada descarga queda anotada (envios). La VERSIÓN sube solo cuando se
 *    descarga con contenido distinto al de la descarga anterior (firma).
 *  - «Resultado» (contactado, reunión, estado de la oportunidad) lo anota
 *    producción en los seguimientos G+14/G+30/G+60 preguntándole a comercial.
 *  - La edita quien gestiona minutas o quien participa en ESA minuta (el
 *    entrevistador no siempre gestiona minutas); la ven además quienes ven
 *    las minutas.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const LINEAS = ['RLD Gestión Integral', 'GDE', 'HomePymes', 'Prevención'];
const INTERES = ['alto', 'medio', 'bajo'];
const SI_NO = ['si', 'no'];
const AUTORIZA = ['si', 'no', 'consultar'];
const ESTADOS = { abierta: 'Oportunidad abierta', ganada: 'Se concretó', perdida: 'No se concretó', sin_interes: 'Sin interés por ahora' };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function verdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function activa_(f) { return f.activa === undefined || f.activa === '' || verdadero_(f.activa); }
function t_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 300); }
function uno_(v, lista) { const s = norm_(v); return lista.indexOf(s) !== -1 ? s : ''; }
function fecha_(v) { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function objeto_(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim().charAt(0) === '{') { try { const x = JSON.parse(v); return x && typeof x === 'object' ? x : {}; } catch (e) { return {}; } }
  return {};
}
function arreglo_(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim().charAt(0) === '[') { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
  return [];
}
function errorValidacion_(campo, message) { return { _validationError: true, campo, message }; }
function fLarga_(d) { return d ? Number(d.slice(8, 10)) + ' de ' + MESES[Number(d.slice(5, 7)) - 1] + ' de ' + d.slice(0, 4) : ''; }

// --- datos: forma y limpieza ------------------------------------------------------------------
function limpiar_(d) {
  d = objeto_(d);
  const inv = objeto_(d.invitado);
  const opIn = objeto_(d.oportunidades);
  const op = {};
  LINEAS.forEach((l) => { const x = objeto_(opIn[l]); op[l] = { interes: uno_(x.interes, INTERES), nota: t_(x.nota, 600) }; });
  const pp = objeto_(d.proximo_paso);
  const res = objeto_(d.resultado);
  return {
    invitado: { nombre: t_(inv.nombre, 120), cargo: t_(inv.cargo, 120), empresa: t_(inv.empresa, 160), rubro: t_(inv.rubro, 120),
      telefono: t_(inv.telefono, 60), correo: t_(inv.correo, 160), preferencia: t_(inv.preferencia, 200) },
    acuerdos: arreglo_(d.acuerdos).map((a) => ({ que: t_(a && a.que, 600), con_quien: t_(a && a.con_quien, 160), para_cuando: t_(a && a.para_cuando, 80) }))
      .filter((a) => a.que).slice(0, 30),
    contactos: arreglo_(d.contactos).map((c) => ({ nombre: t_(c && c.nombre, 120), empresa: t_(c && c.empresa, 160), cargo: t_(c && c.cargo, 120),
      telefono: t_(c && c.telefono, 60), correo: t_(c && c.correo, 160), relacion: t_(c && c.relacion, 200), autoriza: uno_(c && c.autoriza, AUTORIZA) }))
      .filter((c) => c.nombre).slice(0, 40),
    oportunidades: op,
    proximo_paso: { texto: t_(pp.texto, 600), fecha: fecha_(pp.fecha) },
    observaciones: t_(d.observaciones, 3000),
    preparado_por: t_(d.preparado_por, 120),
    resultado: { contactado: uno_(res.contactado, SI_NO), reunion: uno_(res.reunion, SI_NO), estado: ESTADOS[res.estado] ? res.estado : '', nota: t_(res.nota, 1500) }
  };
}
function firma_(datos) { return crypto.createHash('sha1').update(JSON.stringify(datos)).digest('hex').slice(0, 16); }

// --- acceso -----------------------------------------------------------------------------------
function acceso_(db, minutaId, contexto) {
  const M = require('./minutas');
  const m = leer_(db, 'MINUTAS').find((x) => x.minuta_id === minutaId && activa_(x));
  if (!m) return { error: errorValidacion_('minuta_id', 'La minuta no existe.') };
  const p = M.permisosMinuta_(db, contexto, m);
  const participa = arreglo_(m.participantes).some((x) => norm_(x.email) && norm_(x.email) === norm_(contexto && contexto.email));
  const edita = p.gestiona || participa;
  const ve = edita || p.ve || M.involucrado_(m, leer_(db, 'MINUTA_COMPROMISOS').filter((c) => activa_(c) && c.minuta_id === m.minuta_id), contexto && contexto.email);
  if (!ve) return { error: { _forbidden: true, message: 'No participas en esta minuta.' } };
  return { m, edita };
}
function filaDe_(db, minutaId) { return leer_(db, 'MINUTA_DERIVACIONES').find((x) => x.minuta_id === minutaId && activa_(x)); }

// La vista para la pantalla (también la usa minutas.obtener).
function vista_(db, minutaId, edita) {
  const f = filaDe_(db, minutaId);
  if (!f) return null;
  const datos = limpiar_(f.datos);
  const envios = arreglo_(f.envios);
  const version = Number(f.version) || 0;
  return {
    derivacion_id: f.derivacion_id, datos, version, envios: envios.slice(-12).reverse(),
    // Cambió desde la última descarga: la próxima sale como versión nueva.
    cambios_sin_descargar: version > 0 && firma_(datos) !== f.firma,
    actualizado_en: f.actualizado_en || f.fecha_creacion || '', puede_editar: !!edita,
    lineas: LINEAS, estados: ESTADOS
  };
}

// Crea la derivación (vacía o con lo que ya se sabe). Si ya existe, la devuelve.
function crearPara_(db, m, inicial, contexto) {
  const previa = filaDe_(db, m.minuta_id);
  if (previa) return previa;
  const fila = {
    derivacion_id: crypto.randomUUID(), minuta_id: m.minuta_id, datos: limpiar_(inicial || {}), version: 0, firma: '', envios: [],
    creado_por: norm_(contexto && contexto.email), fecha_creacion: new Date().toISOString(),
    actualizado_por: norm_(contexto && contexto.email), actualizado_en: new Date().toISOString(), activa: true
  };
  agregarFila_(db, 'MINUTA_DERIVACIONES', fila);
  return fila;
}

// --- acciones ---------------------------------------------------------------------------------
function obtener(db, data, contexto) {
  const a = acceso_(db, (data || {}).minuta_id, contexto);
  if (a.error) return a.error;
  return { derivacion: vista_(db, a.m.minuta_id, a.edita) };
}

// Crea la derivación de una minuta que no la tiene (las del podcast nacen con ella).
function crear(db, data, contexto) {
  const a = acceso_(db, (data || {}).minuta_id, contexto);
  if (a.error) return a.error;
  if (!a.edita) return { _forbidden: true, message: 'La derivación la edita quien gestiona minutas o participa en esta.' };
  crearPara_(db, a.m, { preparado_por: '' }, contexto);
  return { derivacion: vista_(db, a.m.minuta_id, true) };
}

function guardar(db, data, contexto) {
  const d = data || {};
  const a = acceso_(db, d.minuta_id, contexto);
  if (a.error) return a.error;
  if (!a.edita) return { _forbidden: true, message: 'La derivación la edita quien gestiona minutas o participa en esta.' };
  const f = crearPara_(db, a.m, {}, contexto);
  const previos = limpiar_(f.datos);
  // Se puede guardar por partes (p. ej. solo el resultado): lo que no viene se mantiene.
  const entra = objeto_(d.datos);
  const juntos = Object.assign({}, previos);
  Object.keys(previos).forEach((k) => { if (entra[k] !== undefined) juntos[k] = entra[k]; });
  const datos = limpiar_(juntos);
  if (!datos.invitado.nombre) return errorValidacion_('invitado', 'Escribe el nombre del invitado.');
  actualizarFilaPorId_(db, 'MINUTA_DERIVACIONES', 'derivacion_id', f.derivacion_id, { datos, actualizado_por: norm_(contexto.email), actualizado_en: new Date().toISOString() });
  return { derivacion: vista_(db, a.m.minuta_id, true) };
}

/**
 * Registra una descarga y, si es Word, arma el archivo. `formato` = 'docx' | 'pdf'
 * (el PDF lo imprime la pantalla con SigsoReportes; aquí solo se anota).
 */
function descargar(db, data, contexto) {
  const d = data || {};
  const a = acceso_(db, d.minuta_id, contexto);
  if (a.error) return a.error;
  const f = filaDe_(db, a.m.minuta_id);
  if (!f) return errorValidacion_('minuta_id', 'Esta minuta no tiene derivación a comercial.');
  const formato = d.formato === 'pdf' ? 'pdf' : 'docx';
  const datos = limpiar_(f.datos);
  if (!datos.invitado.nombre) return errorValidacion_('invitado', 'Antes de descargar, escribe al menos el nombre del invitado.');
  const firma = firma_(datos);
  const version = firma !== f.firma ? (Number(f.version) || 0) + 1 : (Number(f.version) || 1);
  const ahora = new Date().toISOString();
  const envios = arreglo_(f.envios).concat([{ version, fecha: ahora, por: norm_(contexto.email), formato }]).slice(-50);
  actualizarFilaPorId_(db, 'MINUTA_DERIVACIONES', 'derivacion_id', f.derivacion_id, { version, firma, envios });
  const nombre = 'Derivacion comercial ' + a.m.correlativo + ' ' + datos.invitado.nombre + ' v' + version;
  const r = { version, preparado: datos.preparado_por || nombreDe_(db, contexto.email), nombre_archivo: nombre.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.' + formato };
  if (formato === 'docx') {
    const buf = require('./docxSimple').construirDocx_(documento_(a.m, datos, version, ahora.slice(0, 10), nombreDe_(db, contexto.email)));
    r.contenido_base64 = buf.toString('base64');
    r.mime = require('./docxSimple').MIME_DOCX;
  }
  return r;
}
function nombreDe_(db, email) {
  const u = leer_(db, 'USUARIOS').find((x) => norm_(x.email) === norm_(email));
  return (u && u.nombre) || email || '';
}

// --- el documento -----------------------------------------------------------------------------
function etiAutoriza_(v) { return v === 'si' ? 'Sí' : v === 'no' ? 'No' : v === 'consultar' ? 'Consultar antes' : ''; }
function etiSiNo_(v) { return v === 'si' ? 'Sí' : v === 'no' ? 'No' : ''; }

function documento_(m, datos, version, hoy, quien) {
  const i = datos.invitado;
  const entrevistador = (arreglo_(m.participantes).find((p) => /entrevistador/i.test(p.cargo || '')) || {}).nombre || '';
  const B = [];
  B.push({ tipo: 'eti', texto: 'Derivación a comercial · ' + (m.correlativo || '') });
  B.push({ tipo: 'titulo', texto: i.nombre + (i.empresa ? ' — ' + i.empresa : '') });
  B.push({ tipo: 'tenue', texto: [m.titulo, m.fecha ? 'grabado el ' + fLarga_(fecha_(m.fecha)) : '', entrevistador ? 'entrevistador: ' + entrevistador : ''].filter(Boolean).join(' · ') });

  B.push({ tipo: 'h1', texto: 'Datos del invitado' });
  B.push({ tipo: 'tabla', clave: true, columnas: [{ ancho: 2800 }, { ancho: 6838 }], filas: [
    ['Nombre', i.nombre], ['Cargo', i.cargo], ['Empresa', i.empresa], ['Rubro', i.rubro], ['Teléfono', i.telefono], ['Correo', i.correo],
    ['Cómo prefiere que lo contacten', i.preferencia]
  ] });

  B.push({ tipo: 'h1', texto: 'Acuerdos' });
  if (datos.acuerdos.length) {
    B.push({ tipo: 'tabla', columnas: [{ titulo: 'N.º', ancho: 600 }, { titulo: 'Qué se acordó', ancho: 5038 }, { titulo: 'Con quién', ancho: 2200 }, { titulo: 'Para cuándo', ancho: 1800 }],
      filas: datos.acuerdos.map((a, k) => [String(k + 1), a.que, a.con_quien, a.para_cuando]) });
  } else B.push({ tipo: 'tenue', texto: 'Sin acuerdos anotados.' });

  B.push({ tipo: 'h1', texto: 'Contactos que nombró' });
  if (datos.contactos.length) {
    B.push({ tipo: 'tabla', columnas: [{ titulo: 'Nombre', ancho: 1900 }, { titulo: 'Empresa y cargo', ancho: 2100 }, { titulo: 'Teléfono / correo', ancho: 2200 },
      { titulo: 'Relación con el invitado', ancho: 2038 }, { titulo: '¿Se puede contactar?', ancho: 1400 }],
    filas: datos.contactos.map((c) => [c.nombre, [c.empresa, c.cargo].filter(Boolean).join('\n'), [c.telefono, c.correo].filter(Boolean).join('\n'), c.relacion, etiAutoriza_(c.autoriza)]) });
  } else B.push({ tipo: 'tenue', texto: 'No nombró contactos.' });

  B.push({ tipo: 'h1', texto: 'Oportunidades' });
  const ops = LINEAS.filter((l) => datos.oportunidades[l].interes || datos.oportunidades[l].nota);
  if (ops.length) {
    B.push({ tipo: 'tabla', columnas: [{ titulo: 'Línea', ancho: 2400 }, { titulo: 'Interés', ancho: 1300 }, { titulo: 'Qué se habló', ancho: 5938 }],
      filas: ops.map((l) => { const o = datos.oportunidades[l]; return [l, o.interes ? o.interes.charAt(0).toUpperCase() + o.interes.slice(1) : '', o.nota]; }) });
  } else B.push({ tipo: 'tenue', texto: 'Sin oportunidades anotadas.' });

  B.push({ tipo: 'h1', texto: 'Próximo paso sugerido' });
  B.push({ tipo: 'p', texto: (datos.proximo_paso.texto || 'Por definir con comercial.') + (datos.proximo_paso.fecha ? ' (' + fLarga_(datos.proximo_paso.fecha) + ')' : '') });

  if (datos.observaciones) {
    B.push({ tipo: 'h1', texto: 'Observaciones del entrevistador' });
    B.push({ tipo: 'p', texto: datos.observaciones });
  }

  const r = datos.resultado;
  B.push({ tipo: 'h1', texto: 'Resultado' });
  B.push({ tipo: 'tenue', texto: 'Lo completa comercial y se informa a producción en los seguimientos.' });
  B.push({ tipo: 'tabla', clave: true, columnas: [{ ancho: 2800 }, { ancho: 6838 }], filas: [
    ['¿Se contactó al invitado?', etiSiNo_(r.contactado)], ['¿Hubo reunión o visita?', etiSiNo_(r.reunion)],
    ['Estado de la oportunidad', ESTADOS[r.estado] || ''], ['Comentarios', r.nota]
  ] });

  B.push({ tipo: 'espacio' });
  B.push({ tipo: 'tenue', partes: [{ texto: 'Preparado por ' }, { texto: datos.preparado_por || quien, negrita: true }, { texto: ' · descargado de SIGSO el ' + fLarga_(hoy) + ' · versión ' + version }] });
  return { titulo: 'Derivación a comercial — ' + i.nombre, bloques: B, pie: 'Derivación a comercial · ' + (m.correlativo || '') + ' · ' + i.nombre + ' · versión ' + version };
}

module.exports = { obtener, crear, guardar, descargar, vista_, crearPara_, limpiar_, documento_, LINEAS, ESTADOS };
