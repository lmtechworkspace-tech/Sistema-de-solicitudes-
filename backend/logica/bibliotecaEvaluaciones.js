'use strict';

/**
 * bibliotecaEvaluaciones.js — evaluaciones y certificados de la Biblioteca (2026-12-08).
 *
 * Para capacitar al PERSONAL de la empresa con los tutoriales de Gestión Integral:
 *   1. La persona abre el video en la Biblioteca (queda como visto).
 *   2. Rinde la evaluación de ese video: preguntas de alternativas, el SERVIDOR corrige
 *      (las respuestas correctas viven en bibliotecaEvaluacionesBanco.js y nunca salen).
 *   3. Si aprueba (NOTA_MINIMA %), se emite un CERTIFICADO personalizado en PDF, con
 *      folio y código de verificación. Cualquiera puede comprobarlo en
 *      https://api.ctrly.cl/v1/certificado/<código> (muestra nombre, capacitación y fecha).
 *
 * Tablas: BIBLIOTECA_INTENTOS (cada intento, con la nota) y BIBLIOTECA_CERTIFICADOS
 * (uno por persona y material; si vuelve a aprobar una versión nueva se actualiza).
 * Quien administra la Biblioteca ve los resultados de todos (vista «Evaluaciones»).
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { BANCO, NOTA_MINIMA } = require('./bibliotecaEvaluacionesBanco');
const B = require('./biblioteca');

const URL_PUBLICA = (process.env.SIGSO_URL_PUBLICA || 'https://api.ctrly.cl').replace(/\/+$/, '');
const ESPERA_MIN = 2;          // minutos entre intentos reprobados seguidos (que no se adivine)
const MAX_INTENTOS_DIA = 5;    // por persona y evaluación

function leerSeguro_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function misCorreos_(c) { return [...new Set([].concat(c.emails || [], c.email || []).map(correo_).filter(Boolean))]; }
function sinSesion_() { return { _forbidden: true, message: 'Ingresa a SIGSO para rendir la evaluación.' }; }
function esc_(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function material_(db, id) {
  const x = texto_(id, 80);
  return B.materiales_(db).find((m) => m.material_id === x || m.codigo === x) || null;
}
// Quién es: nombre, RUT y cargo desde su ficha de Calidad › Personas (si tiene).
function persona_(db, contexto) {
  const mios = new Set(misCorreos_(contexto));
  const ficha = leerSeguro_(db, 'SGC_PERSONAS').find((p) => esVerdadero_(p.activa) && mios.has(correo_(p.usuario_email)));
  const cuenta = leerSeguro_(db, 'CUENTAS_PORTAL').find((c) => c.cuenta_id === contexto.cuenta_id);
  return {
    nombre: texto_((ficha && ficha.nombre) || (cuenta && cuenta.nombre) || contexto.nombre || contexto.email, 140),
    rut: texto_(ficha && ficha.rut, 20),
    cargo: texto_((ficha && ficha.cargo) || (cuenta && cuenta.cargo), 120)
  };
}
function vio_(db, contexto, m) {
  const mios = new Set(misCorreos_(contexto));
  return leerSeguro_(db, 'BIBLIOTECA_VISTAS').some((v) => v.material_id === m.material_id && mios.has(correo_(v.usuario_email)));
}
function intentosDe_(db, mios, codigo) {
  return leerSeguro_(db, 'BIBLIOTECA_INTENTOS').filter((i) => i.codigo === codigo && mios.has(correo_(i.usuario_email)))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
}
function certificadoDe_(db, mios, codigo) {
  return leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').find((c) => c.codigo === codigo && esVerdadero_(c.activo) && mios.has(correo_(c.usuario_email))) || null;
}
function publicoCert_(c) {
  return c ? { certificado_id: c.certificado_id, folio: c.folio, codigo_verificacion: c.codigo_verificacion, fecha: c.fecha, pct: Number(c.pct) || 0,
    url_verificacion: URL_PUBLICA + '/v1/certificado/' + c.codigo_verificacion } : null;
}

/** Resumen de evaluaciones para la lista de la Biblioteca (lo llama getBiblioteca). */
function resumenPara(db, contexto, lista) {
  const mios = new Set(misCorreos_(contexto));
  const certs = leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => esVerdadero_(c.activo) && mios.has(correo_(c.usuario_email)));
  const intentos = leerSeguro_(db, 'BIBLIOTECA_INTENTOS').filter((i) => mios.has(correo_(i.usuario_email)));
  lista.forEach((m) => {
    const ev = BANCO[m.codigo];
    if (!ev) return;
    const cert = certs.find((c) => c.codigo === m.codigo);
    const suyos = intentos.filter((i) => i.codigo === m.codigo);
    const mejor = suyos.reduce((a, i) => Math.max(a, Number(i.pct) || 0), 0);
    m.evaluacion = { preguntas: ev.preguntas.length, nota_minima: NOTA_MINIMA, aprobada: !!cert, intentos: suyos.length, mejor_pct: mejor, certificado: publicoCert_(cert) };
  });
}

/** Las preguntas, SIN la respuesta correcta. Pide haber abierto el video antes. */
function getEvaluacion(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const m = material_(db, data && (data.material_id || data.codigo));
  const ev = m && BANCO[m.codigo];
  if (!m || !ev) return { _validationError: true, message: 'Este material no tiene evaluación.' };
  if (!B.puedeVer_(m, B.perfil_(db, contexto))) return { _forbidden: true, message: 'Este material no está disponible para tu cuenta.' };
  const mios = new Set(misCorreos_(contexto));
  return {
    codigo: m.codigo, material_id: m.material_id, titulo: ev.titulo || m.titulo, nota_minima: NOTA_MINIMA, visto: vio_(db, contexto, m),
    preguntas: ev.preguntas.map((p, i) => ({ id: i, texto: p.texto, opciones: p.opciones.slice() })),
    intentos: intentosDe_(db, mios, m.codigo).map((x) => ({ fecha: x.fecha, pct: Number(x.pct) || 0, aprobado: esVerdadero_(x.aprobado) })),
    certificado: publicoCert_(certificadoDe_(db, mios, m.codigo))
  };
}

function folioNuevo_(db) {
  const anio = new Date().getFullYear();
  const n = leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => String(c.folio || '').indexOf('GI-' + anio + '-') === 0).length + 1;
  return 'GI-' + anio + '-' + String(n).padStart(4, '0');
}
function codigoVerificacion_() {
  // 10 caracteres sin letras que se confunden (0/O, 1/I/L).
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(10);
  let s = '';
  for (let i = 0; i < 10; i++) s += abc[b[i] % abc.length];
  return s.slice(0, 5) + '-' + s.slice(5);
}

/** Corrige, guarda el intento y, si aprueba, emite (o renueva) el certificado. */
function responderEvaluacion(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const m = material_(db, data && (data.material_id || data.codigo));
  const ev = m && BANCO[m.codigo];
  if (!m || !ev) return { _validationError: true, message: 'Este material no tiene evaluación.' };
  if (!B.puedeVer_(m, B.perfil_(db, contexto))) return { _forbidden: true, message: 'Este material no está disponible para tu cuenta.' };
  if (!vio_(db, contexto, m)) return { _validationError: true, message: 'Primero mira el video: la evaluación se habilita después de abrirlo.' };
  const resp = (data && data.respuestas) || {};
  const faltan = ev.preguntas.filter((p, i) => resp[i] === undefined || resp[i] === null || resp[i] === '').length;
  if (faltan) return { _validationError: true, message: 'Responde todas las preguntas (faltan ' + faltan + ').' };
  const mios = new Set(misCorreos_(contexto));
  const previos = intentosDe_(db, mios, m.codigo);
  const hoy = new Date().toISOString().slice(0, 10);
  if (previos.filter((x) => String(x.fecha).slice(0, 10) === hoy).length >= MAX_INTENTOS_DIA && !certificadoDe_(db, mios, m.codigo)) {
    return { _validationError: true, message: 'Llegaste a ' + MAX_INTENTOS_DIA + ' intentos hoy. Vuelve a ver el video y prueba mañana.' };
  }
  const ultimo = previos[previos.length - 1];
  if (ultimo && !esVerdadero_(ultimo.aprobado) && Date.now() - Date.parse(ultimo.fecha) < ESPERA_MIN * 60000) {
    return { _validationError: true, message: 'Espera ' + ESPERA_MIN + ' minutos antes de volver a intentarlo: aprovecha de repasar el video.' };
  }
  const detalle = ev.preguntas.map((p, i) => ({ id: i, ok: Number(resp[i]) === p.correcta }));
  const correctas = detalle.filter((d) => d.ok).length;
  const total = ev.preguntas.length;
  const pct = Math.round((correctas * 100) / total);
  const aprobado = pct >= NOTA_MINIMA;
  const yo = correo_(contexto.email);
  const quien = persona_(db, contexto);
  const ahora = new Date().toISOString();
  agregarFila_(db, 'BIBLIOTECA_INTENTOS', {
    intento_id: crypto.randomUUID(), codigo: m.codigo, material_id: m.material_id, usuario_email: yo, persona_nombre: quien.nombre,
    fecha: ahora, correctas, total, pct, aprobado: aprobado ? 'TRUE' : 'FALSE', respuestas: JSON.stringify(resp).slice(0, 2000)
  });
  let cert = certificadoDe_(db, mios, m.codigo);
  if (aprobado) {
    const version = Number(m.version) || leerSeguro_(db, 'BIBLIOTECA_VERSIONES').filter((v) => v.material_id === m.material_id).length || 1;
    if (!cert) {
      const fila = {
        certificado_id: crypto.randomUUID(), folio: folioNuevo_(db), codigo_verificacion: codigoVerificacion_(),
        codigo: m.codigo, material_id: m.material_id, titulo: ev.titulo || m.titulo, area: ev.area || '', horas: ev.horas || '',
        usuario_email: yo, persona_nombre: quien.nombre, persona_rut: quien.rut, cargo: quien.cargo,
        fecha: ahora, pct, version, activo: 'TRUE'
      };
      agregarFila_(db, 'BIBLIOTECA_CERTIFICADOS', fila);
      cert = fila;
    } else if (pct > (Number(cert.pct) || 0)) {
      // Mejora su nota: se conserva el folio y el código; se actualiza la nota y la fecha.
      actualizarFilaPorId_(db, 'BIBLIOTECA_CERTIFICADOS', 'certificado_id', cert.certificado_id, { pct, fecha: ahora, persona_nombre: quien.nombre, persona_rut: quien.rut, cargo: quien.cargo });
      cert = Object.assign({}, cert, { pct, fecha: ahora });
    }
  }
  return {
    aprobado, pct, correctas, total, nota_minima: NOTA_MINIMA,
    // Qué preguntas estuvieron bien o mal (sin revelar cuál era la correcta).
    detalle,
    certificado: aprobado ? publicoCert_(cert) : null
  };
}

/** Mis certificados (para la vista «Mis certificados»). */
function getMisCertificados(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const mios = new Set(misCorreos_(contexto));
  const lista = leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => esVerdadero_(c.activo) && mios.has(correo_(c.usuario_email)))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
    .map((c) => Object.assign(publicoCert_(c), { codigo: c.codigo, titulo: c.titulo, area: c.area }));
  // Lo que le falta: evaluaciones de material que puede ver y todavía no aprueba.
  const perfil = B.perfil_(db, contexto);
  const aprobados = new Set(lista.map((c) => c.codigo));
  const pendientes = B.materiales_(db).filter((m) => BANCO[m.codigo] && m.estado !== 'RETIRADO' && B.puedeVer_(m, perfil) && !aprobados.has(m.codigo))
    .map((m) => ({ codigo: m.codigo, material_id: m.material_id, titulo: BANCO[m.codigo].titulo || m.titulo, visto: vio_(db, contexto, m) }));
  return { certificados: lista, pendientes, total_evaluaciones: lista.length + pendientes.length };
}

// --- Certificado en PDF -----------------------------------------------------------------
function fechaLarga_(iso) {
  try { return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)); }
  catch (e) { return String(iso).slice(0, 10); }
}
function certificadoHtml(c) {
  const R = require('./certificadoRecursos');
  const url = URL_PUBLICA + '/v1/certificado/' + c.codigo_verificacion;
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><style>' +
    "@font-face{font-family:'GS';src:url(data:font/woff2;base64," + R.GENERAL_SANS_WOFF2 + ") format('woff2');font-weight:200 700}" +
    '@page{size:A4 landscape;margin:0}*{box-sizing:border-box;margin:0;padding:0}' +
    "html,body{width:297mm;height:210mm;font-family:'GS',Arial,sans-serif;color:#1B2D43;background:#fff}" +
    '.hoja{position:relative;width:297mm;height:210mm;overflow:hidden}' +
    '.marco{position:absolute;inset:9mm;border:1.2mm solid #1B2D43;border-radius:3mm}' +
    '.marco2{position:absolute;inset:11.5mm;border:.35mm solid #2BD698;border-radius:2mm}' +
    '.banda{position:absolute;right:-30mm;top:-20mm;width:120mm;height:260mm;transform:skewX(-20deg);background:#1B2D43}' +
    '.banda2{position:absolute;right:62mm;top:-20mm;width:16mm;height:260mm;transform:skewX(-20deg);background:#2BD698}' +
    '.contenido{position:absolute;left:26mm;top:22mm;width:170mm}' +
    '.logo{height:24mm}' +
    '.kicker{margin-top:9mm;font-size:4.2mm;font-weight:600;letter-spacing:.9mm;text-transform:uppercase;color:#0E8A60}' +
    '.titulo{margin-top:2mm;font-size:13mm;font-weight:600;letter-spacing:-.4mm;line-height:1}' +
    '.otorga{margin-top:9mm;font-size:4.6mm;color:#575756}' +
    '.nombre{margin-top:2.5mm;font-size:11mm;font-weight:600;letter-spacing:-.3mm;line-height:1.05;border-bottom:.5mm solid #2BD698;padding-bottom:2.5mm}' +
    '.dato{margin-top:2.5mm;font-size:4mm;color:#575756}' +
    '.texto{margin-top:6mm;font-size:4.6mm;color:#575756;line-height:1.45}' +
    '.curso{margin-top:1.5mm;font-size:7.5mm;font-weight:600;color:#1B2D43;line-height:1.15}' +
    '.area{margin-top:1.5mm;font-size:4mm;color:#0E8A60;font-weight:600}' +
    '.pie{position:absolute;left:26mm;bottom:27mm;width:170mm;display:flex;gap:12mm;align-items:flex-end}' +
    '.firma{width:70mm;border-top:.35mm solid #1B2D43;padding-top:2mm;font-size:3.4mm;line-height:1.35;color:#1B2D43}' +
    '.firma b{display:block;font-size:3.8mm}' +
    '.ficha{font-size:3.3mm;line-height:1.5;color:#575756}' +
    '.ficha b{color:#1B2D43}' +
    '.sello{position:absolute;right:30mm;bottom:28mm;width:52mm;height:52mm;border-radius:50%;background:#2BD698;color:#1B2D43;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;box-shadow:0 0 0 2.5mm #fff,0 0 0 3.2mm #2BD698}' +
    '.sello .p{font-size:12mm;font-weight:700;line-height:1}.sello .t{font-size:3.2mm;font-weight:600;letter-spacing:.4mm;text-transform:uppercase;margin-top:1.5mm}' +
    '.verif{position:absolute;left:26mm;bottom:13mm;width:150mm;font-size:2.9mm;line-height:1.4;color:#8A96A3}' +
    '.verif b{color:#1B2D43;font-weight:600;margin-right:2mm;letter-spacing:.15mm}' +
    '</style></head><body><div class="hoja">' +
    '<div class="banda"></div><div class="banda2"></div><div class="marco"></div><div class="marco2"></div>' +
    '<div class="contenido">' +
      '<img class="logo" src="data:image/png;base64,' + R.LOGO_PNG + '" alt="">' +
      '<div class="kicker">Certificado de capacitación</div>' +
      '<div class="titulo">Capacitación aprobada</div>' +
      '<div class="otorga">Se certifica que</div>' +
      '<div class="nombre">' + esc_(c.persona_nombre) + '</div>' +
      ((c.persona_rut || c.cargo) ? '<div class="dato">' + esc_([c.persona_rut ? 'RUT ' + c.persona_rut : '', c.cargo].filter(Boolean).join(' · ')) + '</div>' : '') +
      '<div class="texto">completó y aprobó la capacitación</div>' +
      '<div class="curso">' + esc_(c.titulo) + '</div>' +
      '<div class="area">' + esc_(c.area || 'Gestión Integral') + '</div>' +
    '</div>' +
    '<div class="pie">' +
      '<div class="firma"><b>Departamento de Operaciones</b>RLD · Gestión Integral</div>' +
      '<div class="ficha"><b>Fecha:</b> ' + esc_(fechaLarga_(c.fecha)) + '<br><b>Evaluación:</b> ' + esc_(c.pct) + ' % de respuestas correctas' +
        (c.version ? '<br><b>Versión del contenido:</b> ' + esc_(c.version) : '') + (c.horas ? '<br><b>Duración referencial:</b> ' + esc_(c.horas) + ' h' : '') + '</div>' +
    '</div>' +
    '<div class="verif"><b>Folio ' + esc_(c.folio) + ' · Código ' + esc_(c.codigo_verificacion) + '</b><br>Verifica este certificado en ' + esc_(url.replace(/^https?:\/\//, '')) + '</div>' +
    '<div class="sello"><div class="p">' + esc_(c.pct) + '%</div><div class="t">Aprobado</div></div>' +
    '</div></body></html>';
}

/** PDF del certificado: la propia persona, o quien administra la Biblioteca. */
async function descargarCertificado(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const id = texto_(data && (data.certificado_id || data.codigo), 80);
  const mios = new Set(misCorreos_(contexto));
  const todos = leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => esVerdadero_(c.activo));
  let c = todos.find((x) => x.certificado_id === id) || todos.find((x) => x.codigo === id && mios.has(correo_(x.usuario_email)));
  if (!c) return { _validationError: true, message: 'No encontramos ese certificado.' };
  if (!mios.has(correo_(c.usuario_email)) && !B.administra_(db, contexto)) return { _forbidden: true, message: 'Ese certificado es de otra persona.' };
  const Motor = require('./pdfChromium');
  if (!Motor.disponible()) return { _validationError: true, message: 'Este servidor todavía no tiene el generador de PDF.' };
  try {
    const buf = await Motor.htmlAPdf(certificadoHtml(c), { horizontal: true, margen: { top: '0', bottom: '0', left: '0', right: '0' }, tamanosCss: true });
    const nombre = ('Certificado ' + c.titulo + ' - ' + c.persona_nombre).replace(/[^\wÁÉÍÓÚÑáéíóúñ .-]/g, '').slice(0, 120) + '.pdf';
    return { pdf_base64: buf.toString('base64'), filename: nombre };
  } catch (e) {
    if (e && e.codigo === 'OCUPADO') return { _validationError: true, message: 'El generador de PDF está ocupado. Intenta en unos segundos.' };
    console.error('[certificado] no se pudo generar:', e && e.message);
    return { _validationError: true, message: 'No se pudo generar el certificado. Intenta de nuevo.' };
  }
}

/** Página pública de verificación (sin sesión): solo nombre, capacitación, fecha y folio. */
function verificarHtml(db, codigo) {
  const k = String(codigo || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  const c = k && leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').find((x) => esVerdadero_(x.activo) && String(x.codigo_verificacion).toUpperCase() === k);
  const cuerpo = c
    ? '<div class="ok">✓ Certificado válido</div><h1>' + esc_(c.persona_nombre) + '</h1><p>aprobó la capacitación</p><h2>' + esc_(c.titulo) + '</h2>' +
      '<dl><dt>Fecha</dt><dd>' + esc_(fechaLarga_(c.fecha)) + '</dd><dt>Folio</dt><dd>' + esc_(c.folio) + '</dd><dt>Código</dt><dd>' + esc_(c.codigo_verificacion) + '</dd></dl>'
    : '<div class="no">✗ No encontramos este certificado</div><p>Revisa que el código esté bien escrito (ejemplo: ABCDE-23456).</p>';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>Verificación de certificado · RLD Gestión Integral</title><style>' +
    'body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;background:#F4F6F8;color:#1B2D43;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}' +
    '.t{background:#fff;border-radius:16px;box-shadow:0 20px 50px -20px rgba(27,45,67,.35);max-width:520px;width:100%;padding:32px;border-top:8px solid #2BD698}' +
    '.ok{color:#0E8A60;font-weight:700}.no{color:#B23535;font-weight:700}h1{margin:12px 0 4px;font-size:28px}h2{margin:4px 0 16px;font-size:20px}p{color:#575756;margin:0}' +
    'dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0;font-size:14px}dt{color:#575756}dd{margin:0;font-weight:600}.pie{margin-top:20px;font-size:12px;color:#8A96A3}' +
    '</style></head><body><div class="t">' + cuerpo + '<div class="pie">RLD · Gestión Integral</div></div></body></html>';
}

/** Resultados de todos (quien administra la Biblioteca). */
function getResultados(db, data, contexto) {
  if (!B.administra_(db, contexto)) return { _forbidden: true, message: 'Solo quien administra la Biblioteca ve los resultados de todos.' };
  const certs = leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => esVerdadero_(c.activo));
  const intentos = leerSeguro_(db, 'BIBLIOTECA_INTENTOS');
  const evaluaciones = Object.keys(BANCO).map((cod) => {
    const m = B.materiales_(db).find((x) => x.codigo === cod);
    const suyos = intentos.filter((i) => i.codigo === cod);
    const personas = new Set(suyos.map((i) => correo_(i.usuario_email)));
    return { codigo: cod, titulo: BANCO[cod].titulo, en_biblioteca: !!m, preguntas: BANCO[cod].preguntas.length,
      aprobados: certs.filter((c) => c.codigo === cod).length, rindieron: personas.size, intentos: suyos.length };
  });
  // Por persona: qué aprobó, con qué nota, y lo que rindió sin aprobar.
  const porPersona = new Map();
  intentos.forEach((i) => {
    const k = correo_(i.usuario_email);
    if (!porPersona.has(k)) porPersona.set(k, { email: k, nombre: i.persona_nombre || k, resultados: {} });
    const r = porPersona.get(k).resultados[i.codigo] || { intentos: 0, mejor: 0, aprobado: false };
    r.intentos++; r.mejor = Math.max(r.mejor, Number(i.pct) || 0); r.aprobado = r.aprobado || esVerdadero_(i.aprobado);
    porPersona.get(k).resultados[i.codigo] = r;
  });
  certs.forEach((c) => {
    const p = porPersona.get(correo_(c.usuario_email));
    if (p && p.resultados[c.codigo]) { p.resultados[c.codigo].folio = c.folio; p.resultados[c.codigo].certificado_id = c.certificado_id; p.nombre = c.persona_nombre || p.nombre; }
  });
  return { evaluaciones, personas: [...porPersona.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), nota_minima: NOTA_MINIMA };
}

module.exports = { getEvaluacion, responderEvaluacion, getMisCertificados, descargarCertificado, getResultados, verificarHtml, certificadoHtml, resumenPara, BANCO, NOTA_MINIMA };
