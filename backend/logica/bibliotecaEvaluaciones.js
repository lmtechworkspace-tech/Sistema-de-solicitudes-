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
// Diseño del certificado (rediseño 2026-12-08): diploma centrado con marco doble, esquinas de
// marca (azul RLD + verde Gestión Integral), fondo guilloché tenue, sello en roseta y franja de
// verificación al pie. Todo vectorial (CSS + SVG) para que el PDF quede nítido a cualquier zoom.
function rosetaSvg_(pct, arriba, abajo, centro, pie) {
  // Borde festoneado de 36 puntas alrededor del sello.
  const n = 36, R1 = 50, R2 = 45.5, pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? R2 : R1, a = (Math.PI * i) / n - Math.PI / 2;
    pts.push((60 + r * Math.cos(a)).toFixed(2) + ',' + (60 + r * Math.sin(a)).toFixed(2));
  }
  return '<svg class="roseta" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="gS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34E0A1"/><stop offset="1" stop-color="#109A6B"/></linearGradient>' +
    '<path id="arcoA" d="M 22 60 A 38 38 0 0 1 98 60"/><path id="arcoB" d="M 25 62 A 35 35 0 0 0 95 62"/></defs>' +
    '<polygon points="' + pts.join(' ') + '" fill="url(#gS)"/>' +
    '<circle cx="60" cy="60" r="41" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="1.5 2.2"/>' +
    '<circle cx="60" cy="60" r="33" fill="#1B2D43"/>' +
    '<circle cx="60" cy="60" r="30.5" fill="none" stroke="#2BD698" stroke-width=".7"/>' +
    '<text font-family="GS,Arial" font-size="6.2" font-weight="600" letter-spacing="1.6" fill="#1B2D43"><textPath href="#arcoA" startOffset="50%" text-anchor="middle">' + esc_(arriba || 'GESTIÓN INTEGRAL') + '</textPath></text>' +
    '<text font-family="GS,Arial" font-size="5.6" font-weight="600" letter-spacing="1.6" fill="#1B2D43"><textPath href="#arcoB" startOffset="50%" text-anchor="middle">' + esc_(abajo || '★ RLD ★') + '</textPath></text>' +
    '<text x="60" y="62" text-anchor="middle" font-family="GS,Arial" font-size="17" font-weight="700" fill="#fff">' + esc_(centro || (pct + '%')) + '</text>' +
    '<text x="60" y="73" text-anchor="middle" font-family="GS,Arial" font-size="5.4" font-weight="600" letter-spacing="1.4" fill="#2BD698">' + esc_(pie || 'APROBADO') + '</text>' +
    '</svg>';
}
// Fondo guilloché: anillos finos concéntricos y desplazados, casi invisibles (marca de agua de seguridad).
function guillocheSvg_() {
  let p = '';
  for (let i = 0; i < 28; i++) {
    const r = 40 + i * 5.5;
    p += '<ellipse cx="' + (148.5 + Math.sin(i / 2) * 6).toFixed(1) + '" cy="' + (105 + Math.cos(i / 3) * 4).toFixed(1) + '" rx="' + r.toFixed(1) + '" ry="' + (r * 0.62).toFixed(1) + '"/>';
  }
  return '<svg class="guilloche" viewBox="0 0 297 210" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none"><g fill="none" stroke="#1B2D43" stroke-width=".18" opacity=".07">' + p + '</g></svg>';
}
function esquinaSvg_(clase) {
  return '<svg class="esq ' + clase + '" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M0 0H60L0 60Z" fill="#1B2D43"/><path d="M0 46L46 0H54L0 54Z" fill="#2BD698"/><path d="M0 34L34 0H38L0 38Z" fill="#fff" opacity=".18"/></svg>';
}
function certificadoBaseHtml_(c) {
  const R = require('./certificadoRecursos');
  // Capacitación a un cliente (Plataformas, código «PLAT-…»): «realizada», sin nota si no hubo evaluación,
  // la emite el Departamento de Plataformas y el logo de RLD solo va si fue en Gestión Integral.
  // Certificado de NIVEL por plataforma (código «HAB-…», 09-12): Habilitada o Formadora, con el color
  // de la plataforma y la firma de la encargada que lo confirmó.
  const hab = String(c.codigo || '').indexOf('HAB-') === 0;
  const plat = hab || String(c.codigo || '').indexOf('PLAT-') === 0;
  const conNota = c.pct !== '' && c.pct !== null && c.pct !== undefined && !isNaN(Number(c.pct));
  const logoRld = !plat || c.codigo === 'PLAT-GI' || c.codigo === 'HAB-GI';
  const url = URL_PUBLICA + '/v1/certificado/' + c.codigo_verificacion;
  const detalle = [
    conNota ? ['Evaluación', esc_(c.pct) + ' %'] : null,
    c.version ? ['Versión', esc_(String(c.version).split(/\s*[·|]\s*/)[0])] : null,
    c.horas ? ['Duración', esc_(c.horas) + ' h'] : null
  ].filter(Boolean);
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><style>' +
    "@font-face{font-family:'GS';src:url(data:font/woff2;base64," + R.GENERAL_SANS_WOFF2 + ") format('woff2');font-weight:200 700}" +
    '@page{size:A4 landscape;margin:0}*{box-sizing:border-box;margin:0;padding:0}' +
    "html,body{width:297mm;height:210mm;font-family:'GS',Arial,sans-serif;color:#1B2D43;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    '.hoja{position:relative;width:297mm;height:210mm;overflow:hidden;background:radial-gradient(120% 90% at 50% 45%,#ffffff 0%,#fbfcfd 60%,#f2f5f8 100%)}' +
    '.guilloche{position:absolute;inset:0;width:100%;height:100%}' +
    '.marco{position:absolute;inset:8mm;border:.9mm solid #1B2D43}' +
    '.marco2{position:absolute;inset:10.2mm;border:.25mm solid #1B2D43;opacity:.55}' +
    '.marco3{position:absolute;inset:11.6mm;border:.45mm solid #2BD698}' +
    '.esq{position:absolute;width:46mm;height:46mm}' +
    '.esq.a{left:8mm;top:8mm}.esq.b{right:8mm;bottom:20.6mm;width:34mm;height:34mm;transform:rotate(180deg)}' +
    '.centro{position:absolute;left:38mm;right:38mm;top:19mm;text-align:center}' +
    '.logo{height:19mm}.marca{height:19mm;display:flex;align-items:center;justify-content:center;font-size:11mm;font-weight:700;letter-spacing:-.3mm;color:#1B2D43}' +
    '.kicker{margin-top:6mm;display:flex;align-items:center;justify-content:center;gap:5mm;font-size:3.6mm;font-weight:600;letter-spacing:1.4mm;text-transform:uppercase;color:#0E8A60}' +
    '.kicker i{display:block;width:24mm;height:.35mm;background:linear-gradient(90deg,transparent,#2BD698)}.kicker i.d{background:linear-gradient(90deg,#2BD698,transparent)}' +
    '.titulo{margin-top:2mm;font-size:15mm;font-weight:600;letter-spacing:-.4mm;line-height:1;color:#1B2D43}' +
    '.otorga{margin-top:7mm;font-size:4.2mm;color:#5d6773;letter-spacing:.2mm}' +
    '.nombre{display:inline-block;margin-top:3mm;padding:0 8mm 2.6mm;font-size:12.5mm;font-weight:600;letter-spacing:-.3mm;line-height:1.05;color:#14243a;' +
      'background:linear-gradient(90deg,transparent,#2BD698 18%,#1B2D43 50%,#2BD698 82%,transparent) bottom/100% .55mm no-repeat}' +
    '.dato{margin-top:2.6mm;font-size:3.7mm;color:#5d6773;letter-spacing:.15mm}' +
    '.texto{margin-top:6mm;font-size:4.2mm;color:#5d6773}' +
    '.curso{margin:2mm auto 0;max-width:190mm;font-size:8mm;font-weight:600;color:#1B2D43;line-height:1.15}' +
    '.area{display:inline-block;margin-top:3mm;padding:1.2mm 4.5mm;border-radius:10mm;background:#E6FBF3;border:.3mm solid #9BEBCB;font-size:3.4mm;font-weight:600;color:#0E8A60;letter-spacing:.3mm}' +
    '.pie{position:absolute;left:30mm;right:30mm;bottom:25mm;display:grid;grid-template-columns:1fr 46mm 1fr;align-items:end;gap:10mm}' +
    '.col{text-align:center;font-size:3.3mm;line-height:1.45;color:#5d6773}' +
    '.col .v{display:block;font-size:4mm;font-weight:600;color:#1B2D43}' +
    '.col .l{display:block;margin:0 auto 1.8mm;width:62mm;height:.3mm;background:#1B2D43;opacity:.7}' +
    '.col .e{display:block;font-size:2.8mm;font-weight:600;letter-spacing:.6mm;text-transform:uppercase;color:#8A96A3;margin-top:.6mm}' +
    '.roseta{display:block;width:46mm;height:46mm;filter:drop-shadow(0 1mm 1.5mm rgba(27,45,67,.25))}' +
    '.franja{position:absolute;left:11.6mm;right:11.6mm;bottom:11.6mm;height:9mm;white-space:nowrap;display:flex;align-items:center;justify-content:space-between;padding:0 8mm;background:#1B2D43;color:#C9D3DE;font-size:2.8mm;letter-spacing:.15mm}' +
    '.franja b{color:#fff;font-weight:600;letter-spacing:.3mm}.franja .g{color:#2BD698;font-weight:600}' +
    '.detalle{display:flex;gap:6mm}.detalle span b{color:#fff;font-weight:600}' +
    '</style></head><body><div class="hoja">' +
    guillocheSvg_() + '<div class="marco"></div><div class="marco2"></div><div class="marco3"></div>' + esquinaSvg_('a') + esquinaSvg_('b') +
    '<div class="centro">' +
      (logoRld ? '<img class="logo" src="data:image/png;base64,' + R.LOGO_PNG + '" alt="">' : '<div class="marca">' + esc_(c.area || 'Plataformas') + '</div>') +
      '<div class="kicker"><i></i>' + (hab ? 'Certificado de nivel' : 'Certificado de capacitación') + '<i class="d"></i></div>' +
      '<div class="titulo">' + (hab ? (c.nivel === 'FORMADORA' ? 'Nivel Formadora' : 'Nivel Habilitada') : plat && !conNota ? 'Capacitación realizada' : 'Capacitación aprobada') + '</div>' +
      '<div class="otorga">Se otorga el presente certificado a</div>' +
      '<div class="nombre">' + esc_(c.persona_nombre) + '</div>' +
      ((c.persona_rut || c.cargo) ? '<div class="dato">' + esc_([c.persona_rut ? 'RUT ' + c.persona_rut : '', c.cargo].filter(Boolean).join('  ·  ')) + '</div>' : '') +
      '<div class="texto">' + (hab ? (c.nivel === 'FORMADORA' ? 'por su dominio y experiencia formando a otras personas en' : 'por cumplir el curso, la práctica y los pedidos revisados en') : plat && !conNota ? 'por haber participado en la capacitación' : 'por haber completado y aprobado la capacitación') + '</div>' +
      '<div class="curso">' + esc_(hab ? (c.area || c.titulo) : c.titulo) + '</div>' +
      '<div class="area">' + esc_(hab ? 'Departamento de Plataformas' : (c.area || 'Gestión Integral')) + '</div>' +
    '</div>' +
    '<div class="pie">' +
      '<div class="col"><span class="v">' + esc_(fechaLarga_(c.fecha)) + '</span><span class="l"></span><span class="e">Fecha de emisión</span></div>' +
      (plat ? rosetaSvg_(c.pct, 'PLATAFORMAS', '★ ' + String(c.area || '').toUpperCase().slice(0, 18) + ' ★', conNota ? '' : '✓', conNota ? '' : 'REALIZADA') : rosetaSvg_(c.pct)) +
      '<div class="col"><span class="v">' + esc_(hab ? (c.firmado_por || 'Departamento de Plataformas') : plat ? 'Departamento de Plataformas' : 'Departamento de Operaciones') + '</span><span class="l"></span><span class="e">' + esc_(hab ? 'Encargada de Plataformas' : plat ? (c.area || 'Plataformas') : 'RLD · Gestión Integral') + '</span></div>' +
    '</div>' +
    '<div class="franja"><span><b>Folio ' + esc_(c.folio) + '</b>  ·  Código <span class="g">' + esc_(c.codigo_verificacion) + '</span>  ·  Verifica en ' + esc_(url.replace(/^https?:\/\//, '')) + '</span>' +
      '<span class="detalle">' + detalle.map((d) => '<span>' + d[0] + ': <b>' + d[1] + '</b></span>').join('') + '</span></div>' +
    '</div></body></html>';
}

/** Certificado: el de nivel de una plataforma que no es Gestión Integral lleva el color de esa plataforma. */
function certificadoHtml(c) {
  const html = certificadoBaseHtml_(c);
  if (String(c.codigo || '').indexOf('HAB-') !== 0 || c.codigo === 'HAB-GI') return html;
  let color = '#0B6478';
  try { color = require('./plataformasCursos').COLORES[c.plataforma || String(c.codigo).slice(4)] || color; } catch (e) { /* color por defecto */ }
  return html.split('#2BD698').join(color).split('#0E8A60').join(color).split('#E6FBF3').join(color + '14').split('#9BEBCB').join(color + '66')
    .split('#34E0A1').join(color).split('#109A6B').join('#1B2D43');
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
  const todos = k ? leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS').filter((x) => String(x.codigo_verificacion).toUpperCase() === k) : [];
  const c = todos.find((x) => esVerdadero_(x.activo));
  const viejo = !c && todos.find((x) => x.reemplazado_por);
  if (viejo) {
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Certificado reemplazado</title>' +
      '<style>body{margin:0;font-family:system-ui,Segoe UI,Arial,sans-serif;background:#F4F6F8;color:#1B2D43;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}' +
      '.t{background:#fff;border-radius:16px;max-width:520px;width:100%;padding:32px;border-top:8px solid #C08A1E}.r{color:#8A5A00;font-weight:700}h1{margin:12px 0 4px;font-size:26px}p{color:#575756}</style></head><body><div class="t">' +
      '<div class="r">Certificado reemplazado</div><h1>' + esc_(viejo.persona_nombre) + '</h1><p>' + esc_(viejo.titulo) + ' · folio ' + esc_(viejo.folio) + '</p>' +
      '<p>Este certificado ya no está vigente: lo reemplazó el certificado folio <b>' + esc_(viejo.reemplazado_por) + '</b>.</p></div></body></html>';
  }
  const hab = c && String(c.codigo || '').indexOf('HAB-') === 0;
  const cuerpo = c
    ? '<div class="ok">✓ Certificado válido</div><h1>' + esc_(c.persona_nombre) + '</h1><p>' + (hab ? 'tiene el nivel' : String(c.codigo || '').indexOf('PLAT-') === 0 && (c.pct === '' || c.pct === null || c.pct === undefined) ? 'participó en la capacitación' : 'aprobó la capacitación') + '</p><h2>' + esc_(c.titulo) + '</h2>' +
      '<dl><dt>Fecha</dt><dd>' + esc_(fechaLarga_(c.fecha)) + '</dd><dt>Folio</dt><dd>' + esc_(c.folio) + '</dd><dt>Código</dt><dd>' + esc_(c.codigo_verificacion) + '</dd></dl>'
    : '<div class="no">✗ No encontramos este certificado</div><p>Revisa que el código esté bien escrito (ejemplo: ABCDE-23456).</p>';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>Verificación de certificado · RLD Gestión Integral</title><style>' +
    'body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;background:#F4F6F8;color:#1B2D43;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}' +
    '.t{background:#fff;border-radius:16px;box-shadow:0 20px 50px -20px rgba(27,45,67,.35);max-width:520px;width:100%;padding:32px;border-top:8px solid #2BD698}' +
    '.ok{color:#0E8A60;font-weight:700}.no{color:#B23535;font-weight:700}h1{margin:12px 0 4px;font-size:28px}h2{margin:4px 0 16px;font-size:20px}p{color:#575756;margin:0}' +
    'dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0;font-size:14px}dt{color:#575756}dd{margin:0;font-weight:600}.pie{margin-top:20px;font-size:12px;color:#8A96A3}' +
    '</style></head><body><div class="t">' + cuerpo + '<div class="pie">' + (c && (hab || String(c.codigo || '').indexOf('PLAT-') === 0) ? 'Departamento de Plataformas · ' + esc_(c.area || '') + (hab && c.firmado_por ? ' · firmado por ' + esc_(c.firmado_por) : '') : 'RLD · Gestión Integral') + '</div></div></body></html>';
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

module.exports = { codigoVerificacion_, getEvaluacion, responderEvaluacion, getMisCertificados, descargarCertificado, getResultados, verificarHtml, certificadoHtml, resumenPara, BANCO, NOTA_MINIMA };
