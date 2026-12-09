'use strict';

/**
 * plataformasTrabajo.js — Módulo Plataformas, etapa 3 (2026-12-09): Capacitaciones y Soporte.
 *
 * El director pidió (MIN-2026-01 §12) que cada encargado reporte capacitaciones, contratistas
 * atendidos e información entregada. Todo se anota CONTRA UN CLIENTE de «Clientes y plataformas».
 *
 *   PLAT_CAPACITACIONES  cada capacitación: cliente, fecha, plataforma, tema, modalidad, quién
 *                        capacitó, estado (programada / realizada / cancelada).
 *   PLAT_ASISTENTES      quiénes asistieron (nombre, RUT, correo, cargo), si asistió, nota de la
 *                        evaluación (%) y su certificado.
 *   PLAT_SOPORTE         cada consulta atendida: cliente, canal, quién consultó, tema, resumen,
 *                        material enviado (códigos de la Biblioteca), n.º de ticket y estado.
 *
 * Decisiones del dueño (08-12): registran Constanza, Lisseth, Camila y Hernán (el equipo del
 * departamento); las consultas de RLD ya van a los tickets de la intranet, así que en Soporte se
 * guarda solo el resumen con el N.º DE TICKET (se exige para Gestión Integral).
 * Al marcar una capacitación como realizada, el cliente sube a «Capacitado» (si estaba por
 * traspasar o cargado). El certificado es el mismo de la Biblioteca (bibliotecaEvaluaciones.js),
 * con código «PLAT-…»: dice «Capacitación realizada» y lo emite el Departamento de Plataformas;
 * se verifica en la misma página pública.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const MODALIDADES = [['MEET', 'Videollamada'], ['PRESENCIAL', 'Presencial en oficina'], ['TERRENO', 'En terreno'], ['TELEFONO', 'Teléfono']];
const ESTADOS_CAP = [['PROGRAMADA', 'Programada'], ['REALIZADA', 'Realizada'], ['CANCELADA', 'Cancelada']];
const CANALES = [['WHATSAPP', 'WhatsApp'], ['CORREO', 'Correo'], ['LLAMADA', 'Llamada'], ['MEET', 'Videollamada'], ['TERRENO', 'En terreno'], ['TICKET', 'Ticket de la intranet']];
const ESTADOS_SOP = [['PENDIENTE', 'Pendiente'], ['RESUELTO', 'Resuelto']];
const MAX_ASISTENTES = 200;

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function ahora_() { return new Date().toISOString(); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function fecha_(v) { const s = texto_(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function hora_(v) { const s = texto_(v, 5); return /^\d{2}:\d{2}$/.test(s) ? s : ''; }
function enLista_(v, lista) { return lista.some((x) => x[0] === v) ? v : ''; }
function vivo_(r) { return r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo); }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Esta sección es del Departamento de Plataformas.' }; }
function P_() { return require('./plataformas'); }
function nombrePlat_(id) { const p = P_().PLATAFORMAS_LISTA.find((x) => x[0] === id); return p ? p[1] : ''; }
function pct_(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(',', '.').replace('%', ''));
  return n >= 0 && n <= 100 ? Math.round(n) : NaN;
}

// Lo común de las dos vistas: clientes (para elegir), equipo y plataformas.
function base_(db, a) {
  const P = P_();
  return {
    acceso: { edita: a.edita, administra: a.administra },
    clientes: P.clientesPublicos_(db).map((c) => ({ cliente_id: c.cliente_id, nombre: c.nombre, rut: c.rut, plataformas: c.plataformas, estado: c.estado })),
    equipo: leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo)).map((e) => ({ usuario_email: correo_(e.usuario_email), nombre: e.nombre || e.usuario_email })),
    plataformas: P.PLATAFORMAS_LISTA.map(([id, nombre]) => ({ id, nombre }))
  };
}
function clienteDe_(db, id) { return P_().clientesPublicos_(db).find((c) => c.cliente_id === id) || null; }

// --- Capacitaciones ---------------------------------------------------------------------------
function publicaCap_(c, asis, nombres, certs) {
  const lista = asis.filter((x) => x.capacitacion_id === c.capacitacion_id && vivo_(x)).map((x) => ({
    asistente_id: x.asistente_id, nombre: x.nombre || '', rut: x.rut || '', correo: x.correo || '', cargo: x.cargo || '',
    asistio: esVerdadero_(x.asistio), evaluacion: x.evaluacion === '' || x.evaluacion === null || x.evaluacion === undefined ? null : Number(x.evaluacion),
    certificado: x.certificado_id && certs.get(x.certificado_id) ? certs.get(x.certificado_id) : null
  }));
  return {
    capacitacion_id: c.capacitacion_id, cliente_id: c.cliente_id, cliente: nombres.get(c.cliente_id) || '(cliente quitado)',
    fecha: c.fecha || '', hora: c.hora || '', plataforma: c.plataforma || '', tema: c.tema || '', modalidad: c.modalidad || '',
    capacitador_email: c.capacitador_email || '', estado: c.estado || 'PROGRAMADA', notas: c.notas || '',
    asistentes: lista, asistieron: lista.filter((x) => x.asistio).length,
    creado_por: c.creado_por || '', actualizado_en: c.actualizado_en || c.creado_en || ''
  };
}
function getCapacitaciones(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const b = base_(db, a);
  const nombres = new Map(b.clientes.map((c) => [c.cliente_id, c.nombre]));
  const asis = leer_(db, 'PLAT_ASISTENTES');
  const certs = new Map(leer_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => esVerdadero_(c.activo) && String(c.codigo || '').indexOf('PLAT-') === 0)
    .map((c) => [c.certificado_id, { certificado_id: c.certificado_id, folio: c.folio, codigo_verificacion: c.codigo_verificacion }]));
  const caps = leer_(db, 'PLAT_CAPACITACIONES').filter(vivo_).map((c) => publicaCap_(c, asis, nombres, certs))
    .sort((x, y) => (y.fecha + y.hora).localeCompare(x.fecha + x.hora));
  return Object.assign(b, {
    modalidades: MODALIDADES.map(([id, nombre]) => ({ id, nombre })), estados: ESTADOS_CAP.map(([id, nombre]) => ({ id, nombre })),
    capacitaciones: caps
  });
}

function guardarCapacitacion(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas registra capacitaciones.');
  data = data || {};
  const actual = data.capacitacion_id ? leer_(db, 'PLAT_CAPACITACIONES').find((c) => c.capacitacion_id === data.capacitacion_id && vivo_(c)) : null;
  if (data.capacitacion_id && !actual) return invalido_('Esa capacitación ya no existe.');
  if (data.anular) {
    if (!actual) return invalido_('Esa capacitación ya no existe.');
    actualizarFilaPorId_(db, 'PLAT_CAPACITACIONES', 'capacitacion_id', actual.capacitacion_id, { activo: false, actualizado_en: ahora_(), actualizado_por: correo_(contexto.email) });
    return { ok: true };
  }
  const clienteId = texto_(data.cliente_id || (actual && actual.cliente_id), 40);
  const cliente = clienteDe_(db, clienteId);
  if (!cliente) return invalido_('Elige el cliente de la lista de Clientes y plataformas.');
  const fila = {
    cliente_id: clienteId,
    fecha: fecha_(data.fecha), hora: hora_(data.hora),
    plataforma: enLista_(data.plataforma, P_().PLATAFORMAS_LISTA),
    tema: texto_(data.tema, 200), modalidad: enLista_(data.modalidad, MODALIDADES) || 'MEET',
    capacitador_email: correo_(data.capacitador_email).slice(0, 160) || correo_(contexto.email),
    estado: enLista_(data.estado, ESTADOS_CAP) || 'PROGRAMADA', notas: texto_(data.notas, 2000),
    actualizado_en: ahora_(), actualizado_por: correo_(contexto.email)
  };
  if (!fila.fecha) return invalido_('Indica la fecha de la capacitación.');
  if (!fila.plataforma) return invalido_('Indica en qué plataforma fue la capacitación.');
  if (!fila.tema) return invalido_('Escribe el tema de la capacitación.');
  // Asistentes: se reemplaza la lista completa (los que no vienen se quitan; los certificados quedan).
  const entrada = Array.isArray(data.asistentes) ? data.asistentes.slice(0, MAX_ASISTENTES + 1) : null;
  if (entrada && entrada.length > MAX_ASISTENTES) return invalido_('Son más de ' + MAX_ASISTENTES + ' asistentes: divide la capacitación.');
  const limpios = [];
  if (entrada) {
    for (const x of entrada) {
      const nombre = texto_(x && x.nombre, 160);
      if (!nombre) continue;
      const ev = pct_(x.evaluacion);
      if (Number.isNaN(ev)) return invalido_('La evaluación de ' + nombre + ' debe ser un porcentaje de 0 a 100.');
      let rut = '';
      if (x.rut) { rut = P_().normRut_(x.rut); if (!rut) return invalido_('El RUT de ' + nombre + ' no es válido.'); }
      limpios.push({ asistente_id: texto_(x.asistente_id, 40), nombre, rut, correo: correo_(x.correo).slice(0, 160), cargo: texto_(x.cargo, 120),
        asistio: x.asistio === undefined ? true : esVerdadero_(x.asistio), evaluacion: ev === null ? '' : ev });
    }
    if (fila.estado === 'REALIZADA' && !limpios.some((x) => x.asistio)) return invalido_('Una capacitación realizada necesita al menos un asistente que haya asistido.');
  }
  let id = actual ? actual.capacitacion_id : id_('CAP');
  if (actual) actualizarFilaPorId_(db, 'PLAT_CAPACITACIONES', 'capacitacion_id', id, fila);
  else agregarFila_(db, 'PLAT_CAPACITACIONES', Object.assign({ capacitacion_id: id, creado_en: ahora_(), creado_por: correo_(contexto.email), activo: true }, fila));
  if (entrada) {
    const previos = leer_(db, 'PLAT_ASISTENTES').filter((x) => x.capacitacion_id === id && vivo_(x));
    const quedan = new Set();
    limpios.forEach((x) => {
      const p = x.asistente_id && previos.find((y) => y.asistente_id === x.asistente_id);
      const cambios = { nombre: x.nombre, rut: x.rut, correo: x.correo, cargo: x.cargo, asistio: x.asistio, evaluacion: x.evaluacion };
      if (p) { actualizarFilaPorId_(db, 'PLAT_ASISTENTES', 'asistente_id', p.asistente_id, cambios); quedan.add(p.asistente_id); }
      else agregarFila_(db, 'PLAT_ASISTENTES', Object.assign({ asistente_id: id_('AS'), capacitacion_id: id, certificado_id: '', activo: true }, cambios));
    });
    previos.filter((p) => !quedan.has(p.asistente_id)).forEach((p) => actualizarFilaPorId_(db, 'PLAT_ASISTENTES', 'asistente_id', p.asistente_id, { activo: false }));
  }
  // Realizada → el cliente queda «Capacitado» (si estaba por traspasar o cargado), salvo que se pida lo contrario.
  let clienteCapacitado = false;
  if (fila.estado === 'REALIZADA' && data.marcar_cliente !== false) clienteCapacitado = P_().marcarCapacitado_(db, clienteId, contexto);
  return { ok: true, capacitacion_id: id, cliente_capacitado: clienteCapacitado };
}

// Un certificado por asistente que asistió (si tiene evaluación, debe tener 80 % o más).
// No duplica: quien ya tiene el suyo lo conserva (se actualiza nombre/RUT si cambiaron).
function emitirCertificados(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas emite certificados.');
  const cap = leer_(db, 'PLAT_CAPACITACIONES').find((c) => c.capacitacion_id === (data && data.capacitacion_id) && vivo_(c));
  if (!cap) return invalido_('Esa capacitación ya no existe.');
  if (cap.estado !== 'REALIZADA') return invalido_('Marca la capacitación como realizada antes de emitir certificados.');
  const E = require('./bibliotecaEvaluaciones');
  const cliente = clienteDe_(db, cap.cliente_id);
  const asis = leer_(db, 'PLAT_ASISTENTES').filter((x) => x.capacitacion_id === cap.capacitacion_id && vivo_(x));
  let emitidos = 0, omitidos = 0;
  asis.forEach((x) => {
    const ev = x.evaluacion === '' || x.evaluacion === null || x.evaluacion === undefined ? null : Number(x.evaluacion);
    if (!esVerdadero_(x.asistio) || (ev !== null && ev < E.NOTA_MINIMA)) { omitidos++; return; }
    if (x.certificado_id) {
      actualizarFilaPorId_(db, 'BIBLIOTECA_CERTIFICADOS', 'certificado_id', x.certificado_id, { persona_nombre: x.nombre, persona_rut: x.rut ? rutBonito_(x.rut) : '', pct: ev === null ? '' : ev });
      return;
    }
    const cert = {
      certificado_id: crypto.randomUUID(), folio: folioPlat_(db), codigo_verificacion: E.codigoVerificacion_(),
      codigo: 'PLAT-' + (cap.plataforma || 'OTRA'), material_id: cap.capacitacion_id, titulo: cap.tema, area: nombrePlat_(cap.plataforma) || 'Plataformas',
      horas: '', usuario_email: x.correo || '', persona_nombre: x.nombre, persona_rut: x.rut ? rutBonito_(x.rut) : '',
      cargo: [x.cargo, cliente && cliente.nombre].filter(Boolean).join(' · '),
      fecha: cap.fecha ? cap.fecha + 'T15:00:00.000Z' : ahora_(), pct: ev === null ? '' : ev, version: '', activo: 'TRUE'
    };
    agregarFila_(db, 'BIBLIOTECA_CERTIFICADOS', cert);
    actualizarFilaPorId_(db, 'PLAT_ASISTENTES', 'asistente_id', x.asistente_id, { certificado_id: cert.certificado_id });
    emitidos++;
  });
  return { emitidos, omitidos };
}
function rutBonito_(r) { const p = String(r).split('-'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + p[1]; }
function folioPlat_(db) {
  const anio = new Date().getFullYear();
  const n = leer_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => String(c.folio || '').indexOf('PL-' + anio + '-') === 0).length + 1;
  return 'PL-' + anio + '-' + String(n).padStart(4, '0');
}

async function descargarCertificado(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const c = leer_(db, 'BIBLIOTECA_CERTIFICADOS').find((x) => esVerdadero_(x.activo) && x.certificado_id === (data && data.certificado_id) && String(x.codigo || '').indexOf('PLAT-') === 0);
  if (!c) return invalido_('No encontramos ese certificado.');
  const E = require('./bibliotecaEvaluaciones');
  const Motor = require('./pdfChromium');
  if (!Motor.disponible()) return invalido_('Este servidor todavía no tiene el generador de PDF.');
  try {
    const buf = await Motor.htmlAPdf(E.certificadoHtml(c), { horizontal: true, margen: { top: '0', bottom: '0', left: '0', right: '0' }, tamanosCss: true });
    const nombre = ('Certificado ' + c.titulo + ' - ' + c.persona_nombre).replace(/[^\wÁÉÍÓÚÑáéíóúñ .-]/g, '').slice(0, 120) + '.pdf';
    return { pdf_base64: buf.toString('base64'), filename: nombre };
  } catch (e) {
    if (e && e.codigo === 'OCUPADO') return invalido_('El generador de PDF está ocupado. Intenta en unos segundos.');
    return invalido_('No se pudo generar el certificado. Intenta de nuevo.');
  }
}

// --- Soporte ------------------------------------------------------------------------------
function getSoporte(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const b = base_(db, a);
  const nombres = new Map(b.clientes.map((c) => [c.cliente_id, c.nombre]));
  const mats = new Map();
  try { require('./biblioteca').materiales_(db).filter((m) => m.estado !== 'RETIRADO').forEach((m) => mats.set(m.codigo, m.titulo)); } catch (err) { /* sin biblioteca */ }
  const lista = leer_(db, 'PLAT_SOPORTE').filter(vivo_).map((s) => ({
    soporte_id: s.soporte_id, cliente_id: s.cliente_id, cliente: nombres.get(s.cliente_id) || '(cliente quitado)',
    fecha: s.fecha || '', plataforma: s.plataforma || '', canal: s.canal || '', consulta_de: s.consulta_de || '',
    tema: s.tema || '', resumen: s.resumen || '', ticket: s.ticket || '', estado: s.estado || 'RESUELTO',
    materiales: listaJson_(s.materiales).map((c) => ({ codigo: c, titulo: mats.get(c) || c })),
    atendido_por: s.atendido_por || '', actualizado_en: s.actualizado_en || s.creado_en || ''
  })).sort((x, y) => (y.fecha + y.actualizado_en).localeCompare(x.fecha + x.actualizado_en));
  return Object.assign(b, {
    canales: CANALES.map(([id, nombre]) => ({ id, nombre })), estados: ESTADOS_SOP.map(([id, nombre]) => ({ id, nombre })),
    // Material de la Biblioteca para anotar «qué se envió».
    materiales: [...mats].map(([codigo, titulo]) => ({ codigo, titulo })),
    soporte: lista
  });
}
function listaJson_(v) {
  if (Array.isArray(v)) return v;
  try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch (err) { return []; }
}

function guardarSoporte(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas registra atenciones.');
  data = data || {};
  const actual = data.soporte_id ? leer_(db, 'PLAT_SOPORTE').find((s) => s.soporte_id === data.soporte_id && vivo_(s)) : null;
  if (data.soporte_id && !actual) return invalido_('Esa atención ya no existe.');
  if (data.anular) {
    if (!actual) return invalido_('Esa atención ya no existe.');
    actualizarFilaPorId_(db, 'PLAT_SOPORTE', 'soporte_id', actual.soporte_id, { activo: false, actualizado_en: ahora_(), actualizado_por: correo_(contexto.email) });
    return { ok: true };
  }
  const clienteId = texto_(data.cliente_id || (actual && actual.cliente_id), 40);
  if (!clienteDe_(db, clienteId)) return invalido_('Elige el cliente de la lista de Clientes y plataformas.');
  let codigos = listaJson_(data.materiales).map((c) => texto_(c, 20).toUpperCase()).filter(Boolean);
  try {
    const validos = new Set(require('./biblioteca').materiales_(db).map((m) => m.codigo));
    const malos = codigos.filter((c) => !validos.has(c));
    if (malos.length) return invalido_('No están en la Biblioteca: ' + malos.join(', ') + '.');
  } catch (err) { /* sin biblioteca: se guardan tal cual */ }
  codigos = codigos.filter((c, i, l) => l.indexOf(c) === i).slice(0, 20);
  const fila = {
    cliente_id: clienteId, fecha: fecha_(data.fecha) || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10),
    plataforma: enLista_(data.plataforma, P_().PLATAFORMAS_LISTA), canal: enLista_(data.canal, CANALES) || 'WHATSAPP',
    consulta_de: texto_(data.consulta_de, 160), tema: texto_(data.tema, 200), resumen: texto_(data.resumen, 2000),
    ticket: texto_(data.ticket, 40), estado: enLista_(data.estado, ESTADOS_SOP) || 'RESUELTO', materiales: JSON.stringify(codigos),
    atendido_por: correo_(data.atendido_por).slice(0, 160) || (actual && actual.atendido_por) || correo_(contexto.email),
    actualizado_en: ahora_(), actualizado_por: correo_(contexto.email)
  };
  if (!fila.plataforma) return invalido_('Indica sobre qué plataforma fue la consulta.');
  if (!fila.tema) return invalido_('Escribe el tema de la consulta.');
  // Decisión del dueño: las de RLD (Gestión Integral) ya están en los tickets de la intranet → solo resumen + n.º de ticket.
  if (fila.plataforma === 'GI' && !fila.ticket) return invalido_('Las consultas de Gestión Integral ya van a la intranet de RLD: anota el n.º de ticket.');
  if (actual) { actualizarFilaPorId_(db, 'PLAT_SOPORTE', 'soporte_id', actual.soporte_id, fila); return { ok: true, soporte_id: actual.soporte_id }; }
  const id = id_('SOP');
  agregarFila_(db, 'PLAT_SOPORTE', Object.assign({ soporte_id: id, creado_en: ahora_(), creado_por: correo_(contexto.email), activo: true }, fila));
  return { ok: true, soporte_id: id };
}

module.exports = { getCapacitaciones, guardarCapacitacion, emitirCertificados, descargarCertificado, getSoporte, guardarSoporte };
