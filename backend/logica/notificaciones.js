'use strict';

/**
 * notificaciones.js — puerto de backend/intake/Notificaciones.gs +
 * backend/backoffice/Notificaciones.gs (el nucleo de envio real / cola de
 * reintentos / dedup / plantilla HTML branded, el digest diario de
 * Jefatura y las alertas de patron; los demas digests -- Actividades,
 * Proyectos -- quedan para cuando se porten los modulos que los disparan).
 *
 * Envio real via Resend (backend/logica/resend.js), HTTP puro con fetch
 * nativo, sin SDK.
 *
 * Diferencia deliberada de diseno respecto del .gs (documentada, no
 * fingida): alla casi todo se intentaba enviar EN el momento, bloqueando la
 * peticion en MailApp.sendEmail -- salvo notificarCambioEstado (Fase 10.2),
 * la unica que se encolaba a proposito por ser la mas frecuente y la mas
 * lenta en la practica. Aqui se replica ESE MISMO contrato funcion por
 * funcion (no se homogeniza todo a "siempre cola"): las funciones que en
 * el .gs enviaban sincrono siguen intentando un envio real de inmediato
 * (ahora con `await`, porque en Node la red es async); notificarCambioEstado
 * se sigue encolando sin intentar nada, igual que antes.
 *
 * RN-026 (dedup): no se reenvia el mismo evento a la misma solicitud/
 * destinatario dentro de una ventana de 30 minutos. No estaba portado antes
 * de este turno (el modulo 3 solo encolaba, nunca reenviaba de verdad, asi
 * que la regla no tenia nada que evitar todavia).
 *
 * A-12 (cola de reintentos): las filas PENDIENTE_REINTENTO (fallo de Resend,
 * o RESEND_API_KEY todavia sin configurar) se reintentan hasta
 * MAX_REINTENTOS_CORREO veces. No hay Triggers.gs en Node -- lo dispara un
 * setInterval en server/index.js, misma cadencia (5 min) que ya usaba
 * procesarColaCorreoTrigger.
 */

const crypto = require('node:crypto');
const { agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { EMAIL_DESARROLLO, ETIQUETA_ESTADO, estadoVisible_, etiquetaVisible_ } = require('./constantesSolicitudes');
const Resend = require('./resend');
const { correoPermitido } = require('./correosPermitidos');
const { claveDia_, sumarDiasHabiles_ } = require('./utils');
const Jefatura = require('./jefatura');
const Dashboard = require('./dashboard');
const Gerencia = require('./gerencia');
const DirectorioPersonal = require('./directorioPersonal');
const NotificacionesApp = require('./notificacionesApp');

const VENTANA_DEDUP_MINUTOS = 30;
// v4.2: "SLA vencido"/digests diarios notifican como mucho 1 vez/dia -- se
// aproxima con una ventana deslizante de 24h (mas simple que anclar al dia
// calendario de Chile, y cumple igual la intencion de no saturar de correos).
const VENTANA_DEDUP_DIARIA_MINUTOS = 24 * 60;
const MAX_REINTENTOS_CORREO = 3;
const REMITENTE_POR_DEFECTO = 'SIGSO — Control y Gestión Empresarial <notificaciones@ctrly.cl>';

function remitente_() {
  return process.env.RESEND_FROM || REMITENTE_POR_DEFECTO;
}

// RN-026: solo cuenta como "ya notificado" lo que de verdad se envio
// (ENVIADO) -- una fila PENDIENTE_REINTENTO no debe bloquear el reintento.
// ventanaMinutos es inyectable (igual que en backend/backoffice/Notificaciones.gs):
// los digests diarios usan una ventana de 24h en vez de los 30 min por defecto.
// v7.5 (canales de alerta configurables desde Admin, puerto Fase 3a):
// agrupa los eventos de correo en categorias que el Admin puede apagar/
// encender sin tocar codigo. Los avisos al SOLICITANTE EXTERNO (compromiso
// de fecha, recordatorio de validacion, cambio de estado, acuse) NO estan
// en ninguna categoria a proposito -- esa gente nunca tiene SIGSO abierto,
// el correo es su UNICO canal, nunca se bloquean (categoriaDeEvento_ ->
// null -> siempre se envia). Mismo catalogo que Notificaciones.gs.
const CANALES_ALERTA = [
  { clave: 'PAUSAS', nombre: 'Pausas activas', tiene_en_vivo: true,
    descripcion: 'Recordatorio, "¡es ahora!" y avisos de coordinación de las pausas.',
    prefijos: ['PAUSA'] },
  { clave: 'ACTIVIDADES', nombre: 'Mi trabajo / Actividades', tiene_en_vivo: true,
    descripcion: 'Pedidos de actualización y el resumen diario de tus actividades.',
    prefijos: ['PEDIR_ACTUALIZACION_ACTIVIDAD', 'ALERTAS_ACTIVIDADES'] },
  { clave: 'NOVEDADES', nombre: 'Novedades', tiene_en_vivo: true,
    descripcion: 'Avisos y logros publicados, novedades por aprobar y recordatorios de acuse.',
    prefijos: ['NOVEDAD'] },
  { clave: 'SOLICITUDES', nombre: 'Solicitudes (equipo)', tiene_en_vivo: false,
    descripcion: 'Pedidos nuevos a tu departamento, derivaciones a tu bandeja y avisos de documento listo.',
    prefijos: ['DERIVACION', 'DOC_LISTO', 'FALLO_DOCUMENTO', 'PEDIDO_DEPTO', 'PEDIDO_DIRECTO'] },
  { clave: 'SLA', nombre: 'SLA y vencimientos (equipo)', tiene_en_vivo: false,
    descripcion: 'SLA próximo o vencido, fecha comprometida en riesgo y alertas de patrón. Hoy solo por correo.',
    prefijos: ['SLA_PROXIMO', 'SLA_VENCIDO', 'FECHA_EN_RIESGO', 'ALERTA_PATRON'] },
  { clave: 'CUMPLIMIENTO', nombre: 'Índice de cumplimiento', tiene_en_vivo: true,
    descripcion: 'Aviso de los lunes: tu índice, lo que vence y lo atrasado; el resumen del equipo para jefaturas y el de la empresa para gerencia.',
    prefijos: ['CUMPLIMIENTO_'] },
  { clave: 'REPORTES', nombre: 'Reportes', tiene_en_vivo: false,
    descripcion: 'Reporte ejecutivo, resumen semanal/mensual y digest de jefatura. Hoy solo por correo.',
    prefijos: ['RESUMEN_SEMANAL', 'REPORTE_MENSUAL', 'REPORTE_EJECUTIVO', 'DIGEST_JEFATURA'] }
];

function categoriaDeEvento_(evento) {
  const ev = String(evento || '');
  const encontrado = CANALES_ALERTA.find((c) => c.prefijos.some((p) => ev.indexOf(p) === 0));
  return encontrado ? encontrado.clave : null;
}

// Lee CONFIG_NOTIFICACIONES.activo del registro CANAL_CORREO_<clave>. Sin
// registro (o sin hoja) = ENCENDIDO -- el registro se crea recien cuando
// el Admin apaga uno por primera vez.
function canalCorreoActivo_(db, clave) {
  let filas;
  try { filas = leerFilas_(db, 'CONFIG_NOTIFICACIONES', COLUMNAS.CONFIG_NOTIFICACIONES); } catch (err) { return true; }
  const fila = filas.find((f) => f.notif_id === 'CANAL_CORREO_' + clave);
  if (!fila) return true;
  const v = fila.activo;
  return !(v === false || v === 'FALSE' || v === 0 || v === '0');
}

function correoActivoParaEvento_(db, evento) {
  if (!correoPermitido(evento)) return false;
  const clave = categoriaDeEvento_(evento);
  if (!clave) return true;
  return canalCorreoActivo_(db, clave);
}

function listarCanalesAlerta(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede configurar los canales de alerta.' };
  }
  return {
    canales: CANALES_ALERTA.map((c) => ({
      clave: c.clave, nombre: c.nombre, descripcion: c.descripcion,
      tiene_en_vivo: c.tiene_en_vivo, correo_activo: correoPermitido(c.prefijos[0]) && canalCorreoActivo_(db, c.clave),
      // 2026-12-23: solo salen Cumplimiento de jefaturas y el podcast (correosPermitidos.js).
      bloqueado: !correoPermitido(c.prefijos[0])
    }))
  };
}

function guardarCanalAlerta(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede configurar los canales de alerta.' };
  }
  const clave = data && data.clave;
  const canal = CANALES_ALERTA.find((c) => c.clave === clave);
  const conocido = !!canal;
  if (!conocido) return { _validationError: true, message: 'Canal de alerta desconocido.', fields: [{ campo: 'clave', mensaje: 'Canal de alerta desconocido.' }] };
  const valor = (data.activo === true || data.activo === 'true' || data.activo === 1 || data.activo === '1');
  if (valor && !correoPermitido(canal.prefijos[0])) {
    const m = 'Por ahora SIGSO solo envía los correos de Cumplimiento de jefaturas y del podcast.';
    return { _validationError: true, message: m, fields: [{ campo: 'activo', mensaje: m }] };
  }
  const notifId = 'CANAL_CORREO_' + clave;
  const actualizado = actualizarFilaPorId_(db, 'CONFIG_NOTIFICACIONES', 'notif_id', notifId, { activo: valor });
  if (!actualizado) {
    agregarFila_(db, 'CONFIG_NOTIFICACIONES', { notif_id: notifId, evento: 'Canal de correo: ' + clave, rol_destinatario: '', emails_extra: '', activo: valor });
  }
  return { ok: true, clave, correo_activo: valor };
}

// 'ENVIANDO' cuenta como "ya notificado reciente" a proposito (ver
// enviarCorreo_): es la reserva sincrona que evita que dos llamadas casi
// simultaneas pasen ambas este chequeo antes de que ninguna haya
// terminado de enviar.
function yaNotificadoRecientemente_(db, solicitudId, evento, destinatario, ventanaMinutos, resultados) {
  const cuentan = resultados || ['ENVIADO', 'ENVIANDO'];
  const ventana = ventanaMinutos || VENTANA_DEDUP_MINUTOS;
  const ahora = Date.now();
  return leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES).some((fila) => {
    if (
      fila.solicitud_id !== solicitudId || fila.evento !== evento ||
      fila.destinatario !== destinatario ||
      cuentan.indexOf(fila.resultado) === -1
    ) {
      return false;
    }
    const minutosTranscurridos = (ahora - new Date(fila.timestamp).getTime()) / 60000;
    return minutosTranscurridos < ventana;
  });
}

function pieCorreo_() {
  return '\n\n' +
    '--------------------------------------------------\n' +
    'Este es un mensaje automatico del sistema SIGSO.\n' +
    'Por favor no responda directamente a este correo.\n' +
    'Equipo SIGSO — Control y Gestión Empresarial';
}

function escaparHtmlCorreo_(valor) {
  return String(valor === undefined || valor === null ? '' : valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Plantilla "corporativo sobrio" del .gs (v7.6), portada UNA sola vez (en
// Apps Script estaba duplicada entre backend/intake y backend/backoffice por
// ser proyectos separados; aqui no hay esa restriccion, asi que hay un solo
// dueño). Estilos inline: los clientes de correo ignoran <style>/CSS externo.
function plantillaCorreoHtml_(titulo, cuerpoHtml) {
  return '<div style="margin:0;padding:0;background:#EEF1F6;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1F6;padding:32px 0;">' +
    '<tr><td align="center">' +
    '<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #E5E7EB;font-family:Arial,Helvetica,sans-serif;">' +
    '<tr><td style="background:#14213D;padding:22px 28px;">' +
    '<table cellpadding="0" cellspacing="0" role="presentation"><tr>' +
    '<td style="width:34px;height:34px;background:#ffffff;text-align:center;vertical-align:middle;font-family:Georgia,\'Times New Roman\',serif;font-weight:bold;font-size:17px;color:#14213D;">S</td>' +
    '<td style="padding-left:12px;vertical-align:middle;">' +
    '<div style="color:#ffffff;font-family:Georgia,\'Times New Roman\',serif;font-size:19px;font-weight:bold;letter-spacing:0.3px;">SIGSO</div>' +
    '<div style="color:#AEB8CC;font-size:11px;letter-spacing:0.3px;">Control y Gestión Empresarial</div>' +
    '</td></tr></table>' +
    '</td></tr>' +
    '<tr><td style="padding:14px 28px;background:#F8FAFC;border-bottom:1px solid #E5E7EB;">' +
    '<span style="display:inline-block;width:3px;height:12px;background:#14213D;margin-right:8px;"></span>' +
    '<span style="font-size:12px;font-weight:bold;letter-spacing:0.8px;color:#374151;text-transform:uppercase;">' + escaparHtmlCorreo_(titulo) + '</span>' +
    '</td></tr>' +
    '<tr><td style="padding:26px 28px;color:#1F2937;font-size:15px;line-height:1.6;">' +
    cuerpoHtml +
    '</td></tr>' +
    '<tr><td style="padding:16px 28px;background:#F8FAFC;border-top:1px solid #E5E7EB;color:#6B7280;font-size:12px;line-height:1.6;">' +
    'Mensaje automático del sistema SIGSO. Por favor no respondas directamente a este correo.<br>' +
    'Equipo SIGSO — Control y Gestión Empresarial' +
    '</td></tr>' +
    '</table></td></tr></table></div>';
}

// Convierte el cuerpo de texto plano (el que ya compone cada metodo de este
// archivo) en el HTML branded, sin reescribir cada correo a mano. Corta el
// pie de texto plano (pieCorreo_) porque la plantilla ya pone su propio pie
// institucional -- mismo criterio que el .gs, para no duplicarlo.
function htmlAutoDesdeTexto_(asunto, textoPlano) {
  let texto = String(textoPlano || '');
  const corte = texto.indexOf('\n--------------------------------------------------');
  if (corte !== -1) texto = texto.slice(0, corte);
  const cuerpoHtml = '<p style="margin:0;">' + escaparHtmlCorreo_(texto.trim()).replace(/\n/g, '<br>') + '</p>';
  const titulo = String(asunto || 'Notificación').replace(/^SIGSO\s*[—-]\s*/, '').trim() || 'Notificación';
  return plantillaCorreoHtml_(titulo, cuerpoHtml);
}

// Un correo que hoy no sale (correosPermitidos.js) queda anotado como APAGADO, sin su
// texto, y una sola vez por ventana: varios módulos mandan la campana solo cuando el correo
// no es repetido, y sin esta marca la repetirían.
function noSale_(db, { solicitudId, destinatario, evento, asunto, ventanaMinutos }) {
  if (yaNotificadoRecientemente_(db, solicitudId, evento, destinatario, ventanaMinutos, ['APAGADO', 'ENVIADO', 'ENVIANDO'])) {
    return { enviado: false, motivo: 'deduplicado' };
  }
  registrar_(db, { solicitudId, destinatario, evento, resultado: 'APAGADO', asunto });
  return { enviado: false, motivo: 'canal_desactivado' };
}

function registrar_(db, { solicitudId, destinatario, evento, resultado, reintentos, asunto, cuerpo }, logId) {
  agregarFila_(db, 'LOG_NOTIFICACIONES', {
    log_id: logId || crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    solicitud_id: solicitudId,
    canal: 'EMAIL',
    destinatario: destinatario,
    evento: evento,
    resultado: resultado,
    reintentos: reintentos || 0,
    asunto: asunto || '',
    cuerpo: cuerpo || ''
  });
}

// Mismo contrato que enviarCorreo_ en backend/intake/Notificaciones.gs:
// intenta un envio real de inmediato; si Resend responde bien, ENVIADO; si
// falla (cuota, dominio, o la API key todavia no esta configurada),
// PENDIENTE_REINTENTO, para que procesarColaCorreo lo reintente despues.
async function enviarCorreo_(db, { solicitudId, destinatario, evento, asunto, cuerpo, html, cc, ventanaMinutos }) {
  if (!destinatario) return { enviado: false, motivo: 'sin_destinatario' };
  // Portal de clientes (2026-10-07): un contratista sin correo queda con una
  // dirección «@portal.invalid» (dominio reservado, RFC 2606). Sus avisos van
  // por el portal; aquí no se intenta enviar ni se cuenta como falla.
  if (/\.invalid$/i.test(String(destinatario).trim())) return { enviado: false, motivo: 'sin_correo' };
  if (!correoPermitido(evento)) return noSale_(db, { solicitudId, destinatario, evento, asunto, ventanaMinutos });
  // v7.5: si el Admin apago el correo de la categoria de este evento, no se
  // manda (la alerta en vivo, si la hay, es una cola aparte y no se toca).
  if (!correoActivoParaEvento_(db, evento)) {
    return { enviado: false, motivo: 'canal_desactivado' };
  }
  if (yaNotificadoRecientemente_(db, solicitudId, evento, destinatario, ventanaMinutos)) {
    return { enviado: false, motivo: 'deduplicado' };
  }
  // Reserva el slot ANTES del await real a Resend -- sin esto, dos
  // llamadas casi simultaneas (doble clic, dos requests) pasan ambas el
  // chequeo de arriba (ninguna habia registrado nada todavia) y ambas
  // terminan mandando el correo, rompiendo la deduplicacion (RN-026) que
  // este mismo archivo documenta. Como esta escritura es sincrona (sin
  // await de por medio), node:sqlite la hace atomica de verdad: la
  // segunda llamada SI encuentra la reserva de la primera.
  const logId = crypto.randomUUID();
  registrar_(db, { solicitudId, destinatario, evento, resultado: 'ENVIANDO', reintentos: 0, asunto, cuerpo }, logId);
  try {
    await Resend.enviarCorreoResend_({
      from: remitente_(),
      to: [destinatario],
      cc: cc ? [cc] : undefined,
      subject: asunto,
      html: html || htmlAutoDesdeTexto_(asunto, cuerpo),
      text: cuerpo
    });
    actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', logId, { resultado: 'ENVIADO' });
    return { enviado: true };
  } catch (err) {
    actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', logId, { resultado: 'PENDIENTE_REINTENTO', reintentos: 1, html: html || '' });
    registrarErrorCorreo_(db, err, destinatario);
    return { enviado: false, motivo: 'error_envio' };
  }
}

// 2026-10-06: desde el 18-sep ningún correo salía (todos FALLIDO) y no
// quedaba en ninguna parte POR QUÉ: el error de Resend se descartaba. Ahora
// queda en LOG_SISTEMA (contexto CORREO_ERROR) y en el log del servidor, y la
// Salud de la configuración lo muestra. Para no llenar la tabla, el mismo
// mensaje se anota a lo más una vez por hora.
const ultimoErrorCorreo_ = new WeakMap(); // por base: { mensaje, ts }
function registrarErrorCorreo_(db, err, destinatario) {
  const mensaje = String((err && err.message) || err || 'error desconocido').slice(0, 500);
  console.error('correo no enviado a ' + destinatario + ': ' + mensaje);
  const ahora = Date.now();
  const ultimo = ultimoErrorCorreo_.get(db);
  if (ultimo && mensaje === ultimo.mensaje && ahora - ultimo.ts < 3600000) return;
  ultimoErrorCorreo_.set(db, { mensaje: mensaje, ts: ahora });
  try {
    agregarFila_(db, 'LOG_SISTEMA', {
      log_id: crypto.randomUUID(), timestamp: new Date(ahora).toISOString(),
      contexto: 'CORREO_ERROR', mensaje: mensaje, ref: String(destinatario || '')
    });
  } catch (e) { /* anotar el error nunca debe romper el envío */ }
}

// Fase 10.2 (backend/backoffice/Notificaciones.gs): se encola directo, SIN
// intentar un envio inmediato -- la optimizacion real que ya traia el .gs
// para el correo mas frecuente del sistema. procesarColaCorreo lo entrega
// despues.
function encolarCorreo_(db, { solicitudId, destinatario, evento, asunto, cuerpo }) {
  if (!destinatario) return { enviado: false, motivo: 'sin_destinatario' };
  if (!correoPermitido(evento)) return noSale_(db, { solicitudId, destinatario, evento, asunto });
  if (!correoActivoParaEvento_(db, evento)) {
    return { enviado: false, motivo: 'canal_desactivado' };
  }
  if (yaNotificadoRecientemente_(db, solicitudId, evento, destinatario)) {
    return { enviado: false, motivo: 'deduplicado' };
  }
  registrar_(db, { solicitudId, destinatario, evento, resultado: 'PENDIENTE_REINTENTO', reintentos: 0, asunto, cuerpo });
  return { encolado: true };
}

async function enviarAcuseRecibo(db, solicitud) {
  const asunto = 'SIGSO — Confirmación de recepción de su solicitud ' + solicitud.solicitud_id;
  const lineasDetalle = [
    '- N° de solicitud: ' + solicitud.solicitud_id,
    solicitud.empresa_id ? '- Empresa: ' + solicitud.empresa_id : '',
    solicitud.prioridad ? '- Prioridad inicial: ' + solicitud.prioridad : '',
    solicitud.total_items ? '- Ítems registrados: ' + solicitud.total_items : ''
  ].filter((l) => l !== '');

  const cuerpo =
    'Estimado/a ' + solicitud.solicitante_nombre + ':\n\n' +
    (solicitud.atencion_directa
      ? 'Confirmamos el registro de su solicitud, que ya fue resuelta mediante ' +
        'atención directa. Queda cerrada en SIGSO como respaldo de lo ' +
        'ocurrido; no requiere ninguna acción adicional.\n\n'
      : 'Confirmamos la recepción de su solicitud, la cual ha sido registrada ' +
        'correctamente en SIGSO y derivada ' +
        'al equipo responsable para su revisión.\n\n') +
    'DETALLE DE LA SOLICITUD\n' + lineasDetalle.join('\n') + '\n\n' +
    'RESUMEN\n' + solicitud.resumen_whatsapp +
    pieCorreo_();

  return enviarCorreo_(db, {
    solicitudId: solicitud.solicitud_id, destinatario: solicitud.solicitante_email,
    evento: 'ACUSE_RECIBO', asunto, cuerpo, cc: solicitud.cc
  });
}

async function enviarAvisoDesarrollo(db, solicitud, motivo, destinatario) {
  const email = destinatario || EMAIL_DESARROLLO;
  // 2026-10-06: también en la campana de SIGSO. Una solicitud a Soporte de
  // plataformas llegaba solo por correo; si el correo fallaba, la persona no
  // se enteraba por ningún lado.
  let conCuenta = false;
  try { conCuenta = tieneCuentaActiva_(db, email); } catch (err) { conCuenta = false; }
  if (conCuenta) {
    NotificacionesApp.encolarLote(db, [{
      destinatario: email, tipo: 'SOLICITUD_ASIGNADA',
      titulo: (solicitud.prioridad === 'P1' ? 'Urgente: ' : 'Solicitud nueva para ti: ') + solicitud.solicitud_id,
      mensaje: motivo || '', modulo_id: 'bandeja', texto_accion: 'Ver la solicitud', vidaHoras: 168
    }]);
  }
  const asunto = 'SIGSO - ' + (solicitud.prioridad === 'P1' ? 'ALERTA P1: ' : 'Nueva solicitud asignada: ') + solicitud.solicitud_id;
  const cuerpo =
    'Estimado/a:\n\n' +
    'Se ha registrado una nueva solicitud dirigida a su bandeja de trabajo.\n\n' +
    'DETALLE\n' +
    '- N° de solicitud: ' + solicitud.solicitud_id + '\n' +
    '- Prioridad: ' + (solicitud.prioridad || 'por definir') + '\n' +
    '- Motivo del aviso: ' + (motivo || 'nueva solicitud') + '\n\n' +
    'ACCIÓN REQUERIDA\n' +
    'Ingrese al Backoffice para revisarla, comprometer una fecha de entrega y gestionar su avance.\n\n' +
    'RESUMEN\n' + solicitud.resumen_whatsapp +
    pieCorreo_();
  return enviarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: email, evento: 'AVISO_DESARROLLO', asunto, cuerpo });
}

/**
 * Etapa 2: llegó un pedido a un departamento.
 * 2026-10-06 (pedido del dueño: «saber… cuáles son las personas que están en
 * ese departamento y les llegan»):
 *  - A la cola (sin persona): correo y campana a TODO el equipo que la
 *    trabaja (antes el correo iba solo a la jefatura). Sin equipo cargado, a
 *    las cuentas ADM para que no se pierda.
 *  - A una persona en particular (item.responsable): correo y campana a esa
 *    persona; la jefatura recibe solo la campana, para estar al tanto.
 */
async function avisarPedidoDepartamento(db, solicitud, depto, items, equipo) {
  const lista = (equipo || []).filter((m) => m.email);
  const jefes = lista.filter((m) => m.rol === 'JEFATURA').map((m) => m.email);
  const urgente = solicitud.prioridad === 'P1' || solicitud.prioridad === 'P2' ? ' (urgente)' : '';
  const enlace = urlPortal_() + '#/bandeja';
  const quien = solicitud.solicitante_nombre || 'Alguien';
  const titulosDe = (l) => l.map((i) => '- ' + (i.titulo || i.subsolicitud_id)).join('\n');
  const conCuenta = (emails) => emails.filter((e) => tieneCuentaActiva_(db, e));
  const resultados = [];
  const campana = [];

  // A la cola del departamento.
  const aCola = (items || []).filter((i) => !i.responsable);
  if (aCola.length) {
    let correo = lista.map((m) => m.email);
    if (!correo.length) {
      try { correo = DirectorioPersonal.emailsPorRol_(db, ['ADM']); } catch (err) { correo = []; }
    }
    conCuenta(lista.map((m) => m.email)).forEach((e) => campana.push({
      destinatario: e, tipo: 'SOLICITUD_DEPTO', titulo: depto.nombre + ': pedido nuevo ' + solicitud.solicitud_id,
      mensaje: aCola[0].titulo || '', modulo_id: 'bandeja', texto_accion: 'Ver la cola', vidaHoras: 168
    }));
    const asunto = 'SIGSO — Pedido nuevo para ' + depto.nombre + ': ' + solicitud.solicitud_id + urgente;
    const cuerpo = 'Hola:\n\n' + quien + ' pidió a ' + depto.nombre + ':\n\n' + titulosDe(aCola) + '\n\n' +
      'Llegó a la cola del departamento, sin asignar. Lo recibe todo el equipo: la jefatura lo reparte o cualquiera lo toma aquí:\n' + enlace + pieCorreo_();
    for (const email of correo) {
      resultados.push(await enviarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: email, evento: 'PEDIDO_DEPTO:' + depto.clave, asunto, cuerpo }));
    }
  }

  // A personas en particular: un aviso por persona con todos sus ítems.
  const porPersona = {};
  (items || []).filter((i) => i.responsable).forEach((i) => { (porPersona[i.responsable] = porPersona[i.responsable] || []).push(i); });
  for (const email of Object.keys(porPersona)) {
    const suyos = porPersona[email];
    conCuenta([email]).forEach((e) => campana.push({
      destinatario: e, tipo: 'SOLICITUD_DEPTO', titulo: 'Te pidieron directamente: ' + solicitud.solicitud_id,
      mensaje: suyos[0].titulo || '', modulo_id: 'bandeja', texto_accion: 'Ver el pedido', vidaHoras: 168
    }));
    conCuenta(jefes.filter((j) => j !== email)).forEach((j) => campana.push({
      destinatario: j, tipo: 'SOLICITUD_DEPTO', titulo: depto.nombre + ': pedido ' + solicitud.solicitud_id + ' enviado a una persona del equipo',
      mensaje: suyos[0].titulo || '', modulo_id: 'bandeja', texto_accion: 'Ver el pedido', vidaHoras: 168
    }));
    const asunto = 'SIGSO — Te pidieron directamente (' + depto.nombre + '): ' + solicitud.solicitud_id + urgente;
    const cuerpo = 'Hola:\n\n' + quien + ' te pidió a ti, en ' + depto.nombre + ':\n\n' + titulosDe(suyos) + '\n\n' +
      'Ya está a tu nombre. Revísalo y empiézalo aquí:\n' + enlace + pieCorreo_();
    resultados.push(await enviarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: email, evento: 'PEDIDO_DIRECTO:' + depto.clave, asunto, cuerpo }));
  }

  if (campana.length) NotificacionesApp.encolarLote(db, campana);
  return resultados;
}

async function avisarAtencionDirectaRegistrada(db, solicitud, atencion, destinatario) {
  const email = destinatario || EMAIL_DESARROLLO;
  const asunto = 'SIGSO — Registro de atención directa: ' + solicitud.solicitud_id;
  const cuerpo =
    'Estimado/a:\n\n' +
    'Se dejó registro en SIGSO de una solicitud que ya fue resuelta fuera del ' +
    'flujo normal (atención directa). No requiere ninguna acción de su parte: queda cerrada.\n\n' +
    'DETALLE\n' +
    '- N° de solicitud: ' + solicitud.solicitud_id + '\n' +
    '- Ítems registrados: ' + (solicitud.total_items || 1) + '\n' +
    '- Registrada por: ' + (solicitud.solicitante_nombre || '') + '\n' +
    '- Resuelta por: ' + atencion.resuelto_por + '\n' +
    '- Fecha de resolución: ' + String(atencion.fecha_resolucion).replace('T', ' ') + '\n\n' +
    'QUÉ SE HIZO\n' + atencion.detalle + '\n\n' +
    'Si algo de este registro no es exacto, puede corregirlo desde el Backoffice.' +
    pieCorreo_();
  return enviarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: email, evento: 'ATENCION_DIRECTA', asunto, cuerpo });
}

// --- Avisos al solicitante (Solicitudes, etapa 1 de la auditoría 2026-10-05) ---------
//
// Antes: un correo por CADA cambio de estado de CADA ítem, con los códigos
// crudos ("Estado anterior: S01 / Estado nuevo: S02"), sin enlace ni la
// pregunta. Ahora (decisión del dueño): correo solo en los hitos que le piden
// algo o le cuentan algo que importa, con nombres, enlace y la pregunta
// escrita; todo cambio va además a la campana de SIGSO si tiene cuenta. Varios
// ítems que llegan al mismo hito juntos (un lote) salen en UN correo.

function etiquetaEstado_(codigo) { return ETIQUETA_ESTADO[codigo] || codigo || '—'; }
function urlPortal_() {
  return process.env.PORTAL_URL || 'https://sigso.ctrly.cl/plataforma.html';
}
// ¿El solicitante entra a SIGSO? Con cuenta, el enlace lleva a Mis solicitudes
// y los avisos van también a la campana; sin cuenta (un cliente), a la
// consulta por número.
function tieneCuentaActiva_(db, email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  return DirectorioPersonal.directorioPersonalActivo_(db).some((p) => String(p.email).toLowerCase() === e);
}
function enlaceSolicitante_(db, solicitud) {
  return tieneCuentaActiva_(db, solicitud.solicitante_email)
    ? urlPortal_() + '#/mis_solicitudes'
    : urlPortal_().replace(/plataforma\.html.*$/, 'estado.html');
}
function fechaCorta_(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}
// Una fecha sin hora (2026-10-15) se lee tal cual: como instante UTC caería el día anterior en Chile.
function fechaDia_(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
  return m ? m[3] + '-' + m[2] + '-' + m[1] : fechaCorta_(v);
}
function feriados_(db) {
  try { return leerFilas_(db, 'CONFIG_FERIADOS', COLUMNAS.CONFIG_FERIADOS).map((f) => f.fecha); } catch (err) { return []; }
}

// Qué cambio de estado es un hito para el solicitante (null = solo campana).
// Etapa 3: se mira el estado VISIBLE. "En curso" es un hito solo al salir de
// Nueva (recibida y asignada / tomada); moverse dentro de En curso (Recibida
// → Aprobada → En desarrollo), o volver a él tras una respuesta o reapertura,
// no lo es.
function hitoSolicitante_(anterior, nuevo) {
  const va = estadoVisible_(anterior), vn = estadoVisible_(nuevo);
  if (vn === 'EN_CURSO' && (!anterior || va === 'NUEVA')) return 'EN_CURSO';
  if (nuevo === 'S06') return 'PREGUNTA';
  if (nuevo === 'S08') return 'RESUELTA';
  if (nuevo === 'S09') return 'CERRADA';
  if (nuevo === 'S10') return 'RECHAZADA';
  if (nuevo === 'S11') return 'CANCELADA';
  return null;
}
const MARCA_ITEMS_ = 'Ítems:\n';
function cuerpoHito_(hito, solicitud, item, opciones) {
  const hola = 'Hola' + (solicitud.solicitante_nombre ? ' ' + solicitud.solicitante_nombre : '') + ':\n\n';
  const items = MARCA_ITEMS_ + '- ' + (item.titulo || item.subsolicitud_id) + '\n\n';
  const enlace = opciones.enlace;
  const id = solicitud.solicitud_id;
  switch (hito) {
    case 'EN_CURSO':
      return { asunto: 'SIGSO — Tu solicitud ' + id + ' está en curso',
        cuerpo: hola + (opciones.responsable ? opciones.responsable + ' recibió tu solicitud ' + id + ' y está a cargo.' : 'El equipo recibió tu solicitud ' + id + ' y ya está en curso.') + '\n\n' + items + 'Puedes ver cómo va y escribirle al equipo aquí:\n' + enlace };
    case 'PREGUNTA':
      return { asunto: 'SIGSO — Necesitamos un dato para seguir con tu solicitud ' + id,
        cuerpo: hola + 'Para seguir con "' + (item.titulo || id) + '" el equipo necesita:\n\n«' + (opciones.comentario || 'Revisa la pregunta en SIGSO.') + '»\n\n' +
          'Responde desde aquí:\n' + enlace + '\n\nMientras no respondas, este ítem queda en pausa.' };
    case 'RESUELTA':
      return { asunto: 'SIGSO — Tu solicitud ' + id + ' está resuelta: confírmalo',
        cuerpo: hola + 'El equipo marcó como resuelto lo que pediste en la solicitud ' + id + '.\n\n' + items +
          (opciones.comentario ? 'Lo que se hizo:\n«' + opciones.comentario + '»\n\n' : '') +
          'Revisa que haya quedado bien y confírmalo (o cuéntanos qué falta):\n' + enlace + '\n\n' +
          'Si no recibimos respuesta, se cerrará automáticamente' + (opciones.cierre ? ' el ' + opciones.cierre : ' en 5 días hábiles') + '.' };
    case 'CERRADA':
      return { asunto: 'SIGSO — Solicitud ' + id + ' cerrada',
        cuerpo: hola + (opciones.automatico
          ? 'Cerramos tu solicitud ' + id + ' porque no recibimos respuesta en 5 días hábiles desde que se marcó como resuelta.\n\n' + items + 'Si algo quedó pendiente, crea una solicitud nueva y la retomamos.'
          : 'Tu solicitud ' + id + ' quedó cerrada.\n\n' + items + 'Puedes ver el detalle aquí:\n' + enlace) };
    case 'RECHAZADA':
    case 'CANCELADA':
      return { asunto: 'SIGSO — Solicitud ' + id + (hito === 'RECHAZADA' ? ' rechazada' : ' cancelada'),
        cuerpo: hola + 'Lo siguiente de tu solicitud ' + id + ' fue ' + (hito === 'RECHAZADA' ? 'rechazado' : 'cancelado') + ':\n\n' + items +
          (opciones.comentario ? 'Motivo:\n«' + opciones.comentario + '»\n\n' : '') +
          'Puedes ver el detalle aquí:\n' + enlace + '\n\nSi tienes dudas, escribe al equipo desde SIGSO.' };
    default:
      return null;
  }
}

/**
 * Aviso al solicitante de un cambio de estado. Se encola (no espera a Resend).
 * opciones: { comentario (lo que escribió el equipo al pasar a "Esperando
 * información"), automatico (cierre por falta de respuesta) }.
 */
const VIDA_CAMPANA_SOLICITUD_H = 168;
function campanaEstado_(db, destinatario, solicitudId, estado, tituloItem) {
  const titulo = solicitudId + ': ' + estado;
  const email = String(destinatario || '').trim().toLowerCase();
  let previa = null;
  try {
    const ahora = Date.now();
    previa = leerFilas_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP).find((n) =>
      n.tipo === 'SOLICITUD_ESTADO' && String(n.destinatario_email || '').toLowerCase() === email &&
      String(n.titulo || '').indexOf(solicitudId + ':') === 0 &&
      !(n.leida === true || n.leida === 'TRUE') && (!n.expira_en || new Date(n.expira_en).getTime() > ahora));
  } catch (err) { previa = null; }
  if (previa) {
    const ahora = new Date();
    actualizarFilaPorId_(db, 'NOTIFICACIONES_APP', 'notif_id', previa.notif_id, {
      titulo, mensaje: tituloItem, creada_en: ahora.toISOString(),
      expira_en: new Date(ahora.getTime() + VIDA_CAMPANA_SOLICITUD_H * 3600000).toISOString()
    });
    return;
  }
  NotificacionesApp.encolarLote(db, [{
    destinatario, tipo: 'SOLICITUD_ESTADO', titulo, mensaje: tituloItem,
    modulo_id: 'mis_solicitudes', texto_accion: 'Ver mi solicitud', vidaHoras: VIDA_CAMPANA_SOLICITUD_H
  }]);
}

// 2026-10-08: pedidos del portal de clientes → además, aviso al teléfono del
// contratista (portalPush.js). En sus palabras, corto; nunca frena lo demás.
function avisoTelefono_(db, solicitudId, titulo, cuerpo) {
  try { require('./portalPush').avisarPedido(db, solicitudId, { titulo, cuerpo }); } catch (err) { console.error('aviso al teléfono:', err); }
}
const AVISO_HITO_ = {
  EN_CURSO: (o, it) => [(o.responsable || 'El equipo') + ' está con tu pedido', it.titulo || ''],
  PREGUNTA: (o, it) => ['Te hicieron una pregunta', (o.comentario ? '«' + o.comentario + '»' : it.titulo || '') ],
  RESUELTA: (o, it) => ['¡Tu pedido está listo!', (it.titulo || '') + '. Revísalo y confírmanos que quedó bien.'],
  CERRADA: (o, it) => ['Pedido cerrado', it.titulo || ''],
  RECHAZADA: (o, it) => ['No se pudo hacer tu pedido', (it.titulo || '') + (o.comentario ? ': ' + o.comentario : '')],
  CANCELADA: (o, it) => ['Pedido cancelado', it.titulo || '']
};

function notificarCambioEstado(db, solicitudId, subsolicitudId, estadoAnterior, estadoNuevo, opciones) {
  const opts = opciones || {};
  const solicitud = leerFilas_(db, 'SOLICITUDES', COLUMNAS.SOLICITUDES).find((s) => s.solicitud_id === solicitudId);
  if (!solicitud) return { enviado: false, motivo: 'solicitud_no_encontrada' };
  if (!solicitud.solicitante_email) return { enviado: false, motivo: 'sin_destinatario' };
  const item = leerFilas_(db, 'SUBSOLICITUDES', COLUMNAS.SUBSOLICITUDES).find((s) => s.subsolicitud_id === subsolicitudId) || { subsolicitud_id: subsolicitudId, titulo: '' };
  const conCuenta = tieneCuentaActiva_(db, solicitud.solicitante_email);

  // Campana: todo cambio, con nombre de estado (vive 7 días). UNA por
  // solicitud: si ya hay un aviso sin leer de esta solicitud, se actualiza en
  // vez de sumar otro (probado en el sandbox: sin esto, recibir/aprobar/
  // iniciar varios ítems dejaba 72 avisos a una sola persona).
  if (conCuenta && estadoVisible_(estadoAnterior) !== estadoVisible_(estadoNuevo)) {
    campanaEstado_(db, solicitud.solicitante_email, solicitudId, etiquetaVisible_(estadoNuevo), item.titulo || '');
  }

  const hito = hitoSolicitante_(estadoAnterior, estadoNuevo);
  if (!hito) return { enviado: false, motivo: 'no_es_hito', campana: conCuenta };
  if (solicitud.origen === 'PORTAL' && AVISO_HITO_[hito] && !(hito === 'CERRADA' && !opts.automatico)) {
    const responsableAviso = hito === 'EN_CURSO' ? nombreDe_(db, item.desarrollador_asignado) : '';
    const t = AVISO_HITO_[hito](Object.assign({}, opts, { responsable: responsableAviso }), item);
    avisoTelefono_(db, solicitudId, t[0], t[1]);
  }

  // Cada pregunta es distinta: una por ítem. Los demás hitos, uno por solicitud.
  const evento = 'HITO:' + hito + ':' + (hito === 'PREGUNTA' ? subsolicitudId : solicitudId);
  const destinatario = solicitud.solicitante_email;
  const pendiente = hito === 'PREGUNTA' ? null : leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES).find((f) =>
    f.solicitud_id === solicitudId && f.evento === evento && f.destinatario === destinatario &&
    f.resultado === 'PENDIENTE_REINTENTO' && !Number(f.reintentos));
  if (pendiente) {
    // Todavía no sale: se le suma este ítem al mismo correo.
    const linea = '- ' + (item.titulo || subsolicitudId) + '\n';
    if (String(pendiente.cuerpo).indexOf(linea) === -1 && String(pendiente.cuerpo).indexOf(MARCA_ITEMS_) !== -1) {
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', pendiente.log_id, { cuerpo: String(pendiente.cuerpo).replace(MARCA_ITEMS_, MARCA_ITEMS_ + linea) });
    }
    return { agrupado: true };
  }

  let cierre = '';
  if (hito === 'RESUELTA') cierre = fechaCorta_(sumarDiasHabiles_(new Date().toISOString(), 5, { feriados: feriados_(db) }));
  let responsable = '';
  if (hito === 'EN_CURSO') {
    const a = String(item.desarrollador_asignado || '').trim().toLowerCase();
    if (a) { try { responsable = (DirectorioPersonal.directorioPersonalActivo_(db).find((p) => String(p.email).toLowerCase() === a) || {}).nombre || ''; } catch (err) { responsable = ''; } }
  }
  const texto = cuerpoHito_(hito, solicitud, item, { enlace: enlaceSolicitante_(db, solicitud), comentario: opts.comentario, automatico: !!opts.automatico, cierre, responsable });
  const resultado = encolarCorreo_(db, { solicitudId, destinatario, evento, asunto: texto.asunto, cuerpo: texto.cuerpo + pieCorreo_() });
  return resultado.encolado ? { encolado: true } : resultado;
}

function nombreDe_(db, email) {
  const a = String(email || '').trim().toLowerCase();
  if (!a) return '';
  try { return (DirectorioPersonal.directorioPersonalActivo_(db).find((p) => String(p.email).toLowerCase() === a) || {}).nombre || ''; } catch (err) { return ''; }
}

/** Un mensaje del equipo (comentario no interno) le llega al solicitante. */
async function avisarMensajeEquipo(db, comentario) {
  const solicitud = leerFilas_(db, 'SOLICITUDES', COLUMNAS.SOLICITUDES).find((s) => s.solicitud_id === comentario.solicitud_id);
  if (!solicitud || !solicitud.solicitante_email) return { enviado: false, motivo: 'sin_destinatario' };
  const autor = String(comentario.usuario || '').trim().toLowerCase();
  if (autor && autor === String(solicitud.solicitante_email).trim().toLowerCase()) return { enviado: false, motivo: 'es_del_solicitante' };
  const nombre = (DirectorioPersonal.directorioPersonalActivo_(db).find((p) => String(p.email).toLowerCase() === autor) || {}).nombre || 'El equipo';
  if (tieneCuentaActiva_(db, solicitud.solicitante_email)) {
    NotificacionesApp.encolarLote(db, [{
      destinatario: solicitud.solicitante_email, tipo: 'SOLICITUD_MENSAJE', titulo: solicitud.solicitud_id + ': mensaje de ' + nombre,
      mensaje: String(comentario.texto || '').slice(0, 140), modulo_id: 'mis_solicitudes', texto_accion: 'Ver mi solicitud', vidaHoras: 168
    }]);
  }
  if (solicitud.origen === 'PORTAL') {
    const doc = /:\s+.+\.(pdf|docx?|xlsx?|jpe?g|png|gif)$/i.test(String(comentario.texto || '').trim());
    avisoTelefono_(db, solicitud.solicitud_id, nombre + (doc ? ' te mandó un documento' : ' te escribió'), String(comentario.texto || '').slice(0, 180));
  }
  const asunto = 'SIGSO — Mensaje sobre tu solicitud ' + solicitud.solicitud_id;
  const cuerpo = 'Hola' + (solicitud.solicitante_nombre ? ' ' + solicitud.solicitante_nombre : '') + ':\n\n' +
    nombre + ' te escribió sobre tu solicitud ' + solicitud.solicitud_id + ':\n\n«' + String(comentario.texto || '') + '»\n\n' +
    'Puedes verlo aquí:\n' + enlaceSolicitante_(db, solicitud) + pieCorreo_();
  return enviarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: solicitud.solicitante_email, evento: 'MENSAJE:' + comentario.comentario_id, asunto, cuerpo });
}

/**
 * Aviso previo al cierre automático (2 días hábiles antes). Uno por solicitud
 * con todos sus ítems resueltos sin confirmar; el evento queda registrado y es
 * lo que habilita el cierre (cierreAutomaticoSolicitudes.js).
 */
function avisarCierreProximo(db, solicitud, items, fechaCierreIso) {
  if (!solicitud.solicitante_email) return { enviado: false, motivo: 'sin_destinatario' };
  const fecha = fechaCorta_(fechaCierreIso);
  if (tieneCuentaActiva_(db, solicitud.solicitante_email)) {
    NotificacionesApp.encolarLote(db, [{
      destinatario: solicitud.solicitante_email, tipo: 'SOLICITUD_CIERRE', titulo: solicitud.solicitud_id + ': se cerrará el ' + fecha,
      mensaje: 'Confirma que quedó resuelto o cuéntanos qué falta.', modulo_id: 'mis_solicitudes', texto_accion: 'Validar', vidaHoras: 168
    }]);
  }
  if (solicitud.origen === 'PORTAL') avisoTelefono_(db, solicitud.solicitud_id, 'Confírmanos tu pedido', 'Está listo y se cerrará solo el ' + fecha + '. Tócalo para revisarlo.');
  const asunto = 'SIGSO — Tu solicitud ' + solicitud.solicitud_id + ' se cerrará el ' + fecha;
  const cuerpo = 'Hola' + (solicitud.solicitante_nombre ? ' ' + solicitud.solicitante_nombre : '') + ':\n\n' +
    'Lo siguiente de tu solicitud ' + solicitud.solicitud_id + ' está resuelto y espera tu confirmación:\n\n' +
    items.map((i) => '- ' + (i.titulo || i.subsolicitud_id)).join('\n') + '\n\n' +
    'Si no nos respondes, se cerrará automáticamente el ' + fecha + '. Confirma o cuéntanos qué falta aquí:\n' + enlaceSolicitante_(db, solicitud) + pieCorreo_();
  return encolarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: solicitud.solicitante_email, evento: 'AVISO_CIERRE:' + solicitud.solicitud_id + ':' + claveDia_(new Date(), 'America/Santiago'), asunto, cuerpo });
}

/**
 * 2026-10-07 (camino del ítem): «Recibir y dar fecha». UN aviso a quien pidió
 * con quién lo recibió y para cuándo estará cada ítem (en vez de un correo por
 * ítem y otro por la fecha). items: [{ titulo, fecha_comprometida }].
 */
async function avisarRecepcion(db, solicitud, items, quienEmail) {
  if (!solicitud.solicitante_email || !items.length) return { enviado: false, motivo: 'sin_destinatario' };
  let quien = 'El equipo';
  const q = String(quienEmail || '').trim().toLowerCase();
  if (q) { try { quien = (DirectorioPersonal.directorioPersonalActivo_(db).find((p) => String(p.email).toLowerCase() === q) || {}).nombre || quien; } catch (err) { /* queda «El equipo» */ } }
  const lineas = items.map((i) => '- ' + (i.titulo || i.subsolicitud_id) + (i.fecha_comprometida ? ': estará para el ' + fechaDia_(i.fecha_comprometida) : ''));
  if (tieneCuentaActiva_(db, solicitud.solicitante_email)) {
    campanaEstado_(db, solicitud.solicitante_email, solicitud.solicitud_id, 'recibida por ' + quien, items.length === 1 ? (items[0].titulo || '') : items.length + ' ítems con fecha');
  }
  if (solicitud.origen === 'PORTAL') {
    const conFecha = items.filter((i) => i.fecha_comprometida).map((i) => fechaDia_(i.fecha_comprometida)).sort();
    avisoTelefono_(db, solicitud.solicitud_id, quien + ' recibió tu pedido', conFecha.length ? 'Estará para el ' + conFecha[conFecha.length - 1] + '.' : 'Te avisaremos cuando esté listo.');
  }
  const asunto = 'SIGSO — ' + quien + ' recibió tu solicitud ' + solicitud.solicitud_id;
  const cuerpo = 'Hola' + (solicitud.solicitante_nombre ? ' ' + solicitud.solicitante_nombre : '') + ':\n\n' +
    quien + ' recibió tu solicitud ' + solicitud.solicitud_id + ' y está a cargo.\n\n' + lineas.join('\n') + '\n\n' +
    'Te avisaremos cuando esté resuelto para que lo confirmes. Puedes ver cómo va y escribirle al equipo aquí:\n' + enlaceSolicitante_(db, solicitud) + pieCorreo_();
  return encolarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: solicitud.solicitante_email, evento: 'HITO:RECIBIDA:' + solicitud.solicitud_id + ':' + items.map((i) => i.subsolicitud_id).join(','), asunto, cuerpo });
}

async function avisarCompromisoFecha(db, solicitud, subsolicitud, fechaComprometida) {
  if (!solicitud.solicitante_email) return { enviado: false, motivo: 'sin_destinatario' };
  const asunto = 'SIGSO — Fecha comprometida para su solicitud ' + solicitud.solicitud_id;
  const cuerpo =
    'Estimado/a ' + (solicitud.solicitante_nombre || '') + ':\n\n' +
    'Le informamos que el equipo responsable ha comprometido una fecha de entrega para el siguiente ítem de su solicitud:\n\n' +
    'DETALLE\n- Ítem: ' + subsolicitud.subsolicitud_id + ' — ' + subsolicitud.titulo +
    '\n- Solicitud: ' + solicitud.solicitud_id +
    '\n- Fecha comprometida de entrega: ' + String(fechaComprometida).replace('T', ' ') + '\n\n' +
    'Le avisaremos cuando el trabajo esté terminado para su validación.' +
    pieCorreo_();
  // D-005 E2-5: el aviso es de ESE ítem y ESA fecha (la categoría se reconoce por el prefijo):
  // otro ítem o un nuevo compromiso se avisan; reintentar el mismo no se duplica (RN-026).
  const evento = 'COMPROMISO_FECHA:' + subsolicitud.subsolicitud_id + ':' + String(fechaComprometida);
  return enviarCorreo_(db, { solicitudId: solicitud.solicitud_id, destinatario: solicitud.solicitante_email, evento, asunto, cuerpo });
}

// derivadas: array de { solicitud_id, ... } ya escritas (aplicarDerivacion_).
// Un solo correo agrupado al nuevo responsable, no uno por solicitud.
async function notificarDerivacion(db, derivadas, responsableNuevo, motivo, usuario) {
  if (!responsableNuevo || !derivadas.length) return { enviado: false, motivo: 'sin_destinatario' };
  const ids = derivadas.map((d) => d.solicitud_id);
  const asunto = 'SIGSO - Se ha derivado trabajo a tu bandeja (' + ids.length + (ids.length === 1 ? ' solicitud' : ' solicitudes') + ')';
  const cuerpo = 'Se ha derivado a tu bandeja: ' + ids.join(', ') + '.\nMotivo: ' + motivo + '\nDerivado por: ' + usuario + pieCorreo_();
  return enviarCorreo_(db, { solicitudId: ids[0], destinatario: responsableNuevo, evento: 'DERIVACION', asunto, cuerpo });
}

// v3.0 (Fase 3, "Mis solicitudes", §4): codigo de un solo uso para ver la
// lista de solicitudes propias. El evento incluye el codigo (no solo el
// correo) para que dos pedidos seguidos del mismo correo no deduplique el
// segundo -- cada codigo es distinto, cada uno debe llegar.
async function enviarCodigoAcceso(db, email, codigo) {
  const asunto = 'SIGSO — Código de acceso a Mis solicitudes: ' + codigo;
  const cuerpo =
    'Estimado/a:\n\n' +
    'Ha solicitado acceder a la vista "Mis solicitudes" del sistema SIGSO. ' +
    'Su código de verificación es:\n\n' +
    '    ' + codigo + '\n\n' +
    'El código es válido por 10 minutos y de un solo uso. Si usted no lo ' +
    'solicitó, puede ignorar este correo con tranquilidad.' +
    pieCorreo_();
  return enviarCorreo_(db, { solicitudId: email, destinatario: email, evento: 'CODIGO_ACCESO:' + codigo, asunto, cuerpo });
}

// Fase "Recuperar contraseña" (documento "Arquitectura de Accesos",
// 2026-09-19): enlace de un solo uso para restablecer la contraseña.
// resetId (único por solicitud) entra en `evento` para que RN-026 (dedup
// de 30 min) nunca colapse dos pedidos de recuperación distintos y
// legítimos -- el límite que de verdad aplica a este flujo es el propio
// de recuperarPassword.js (persistido en RESETS_PASSWORD), no este dedup
// general.
async function enviarCorreoRecuperacion(db, destinatario, resetId, enlace, minutosVigencia) {
  const asunto = 'SIGSO — Restablecer tu contraseña';
  const cuerpo =
    'Solicitaste restablecer tu contraseña en SIGSO.\n\n' +
    'Para elegir una nueva, entra a este enlace (válido por ' + minutosVigencia + ' minutos, de un solo uso):\n\n' +
    '    ' + enlace + '\n\n' +
    'Si no fuiste tú quien lo solicitó, puedes ignorar este correo con tranquilidad: tu contraseña actual sigue funcionando.' +
    pieCorreo_();
  return enviarCorreo_(db, { solicitudId: destinatario, destinatario, evento: 'RESET_PASSWORD:' + resetId, asunto, cuerpo });
}

// 2026-12-04 (pedido del dueño): al crear una cuenta (o generarle una clave
// temporal nueva) le llega a la persona un correo con su usuario, su clave
// temporal y el botón para entrar. La clave va SOLO en el correo: no queda en
// LOG_NOTIFICACIONES (se anota con la clave tapada) y por eso este correo no
// entra a la cola de reintentos -- si falla, la pantalla lo dice y la
// administración entrega la clave por otro canal.
function enlaceIngreso_(usuario) {
  return urlPortal_().replace(/[?#].*$/, '') + '?usuario=' + encodeURIComponent(usuario);
}
async function enviarCredencialesCuenta(db, { destinatario, nombre, usuario, clave, cargo, motivo, modulos }) {
  if (!destinatario) return { enviado: false, motivo: 'sin_destinatario' };
  if (/\.invalid$/i.test(String(destinatario).trim())) return { enviado: false, motivo: 'sin_correo' };
  const nueva = motivo !== 'clave';
  const primerNombre = String(nombre || '').trim().split(/\s+/)[0] || '';
  const enlace = enlaceIngreso_(usuario);
  const asunto = nueva ? (primerNombre ? primerNombre + ', tu' : 'Tu') + ' cuenta en SIGSO ya está lista ✨' : 'Tu nueva clave temporal de SIGSO 🔑';
  const html = require('./correoCredenciales').htmlCredenciales({ nombre, usuario, clave, cargo, nueva, enlace, modulos });
  const texto =
    'Hola' + (primerNombre ? ' ' + primerNombre : '') + ',\n\n' +
    (nueva ? 'Tu cuenta de SIGSO está lista' + (cargo ? ' (' + cargo + ')' : '') + '.' : 'Se generó una clave temporal nueva para tu cuenta de SIGSO.') + '\n\n' +
    'Usuario: ' + usuario + '\nClave temporal: ' + clave + '\n\n' +
    'Entra aquí: ' + enlace + '\n' +
    'Al entrar, SIGSO te pedirá elegir tu propia clave (mínimo 8 caracteres).\n\n' +
    'La clave es personal: no la compartas.' + pieCorreo_();
  const evento = (nueva ? 'CUENTA_CREADA:' : 'CLAVE_TEMPORAL:') + usuario;
  // Apagado: la pantalla le dice a la administración que entregue la clave por otro canal.
  if (!correoPermitido(evento)) return Object.assign(noSale_(db, { solicitudId: usuario, destinatario, evento, asunto, ventanaMinutos: 1 }), { a: destinatario, motivo: 'canal_desactivado' });
  const tapado = texto.split(clave).join('(clave oculta)');
  const logId = crypto.randomUUID();
  registrar_(db, { solicitudId: usuario, destinatario, evento, resultado: 'ENVIANDO', reintentos: 0, asunto, cuerpo: tapado }, logId);
  try {
    await Resend.enviarCorreoResend_({
      from: remitente_(), to: [destinatario], subject: asunto,
      html, text: texto
    });
    actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', logId, { resultado: 'ENVIADO' });
    return { enviado: true, a: destinatario };
  } catch (err) {
    actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', logId, { resultado: 'FALLIDO' });
    registrarErrorCorreo_(db, err, destinatario);
    return { enviado: false, a: destinatario, motivo: 'error_envio' };
  }
}

// 2026-12-28: los datos de acceso que la administración manda desde Credenciales ›
// Claves de SIGSO. No entra a la cola de reintentos (la clave no se guarda en el
// registro): si falla, la pantalla lo dice y se vuelve a mandar.
async function enviarAcceso(db, { cuentaId, destinatario, nombre, usuario, clave }) {
  if (!destinatario || /\.invalid$/i.test(String(destinatario).trim())) return { enviado: false, motivo: 'sin_correo' };
  const evento = 'ACCESO_SIGSO';
  const m = require('./correoAcceso').correoAcceso({ nombre, usuario, clave, enlace: enlaceIngreso_(usuario) });
  if (!correoPermitido(evento)) return noSale_(db, { solicitudId: cuentaId, destinatario, evento, asunto: m.asunto, ventanaMinutos: 1 });
  const anotar = (resultado) => registrar_(db, { solicitudId: cuentaId, destinatario, evento, resultado, reintentos: 0, asunto: m.asunto, cuerpo: '' });
  try {
    await Resend.enviarCorreoResend_({ from: remitente_(), to: [destinatario], subject: m.asunto, html: m.html, text: m.texto });
  } catch (err) {
    anotar('FALLIDO');
    registrarErrorCorreo_(db, err, destinatario);
    return { enviado: false, motivo: 'error_envio' };
  }
  anotar('ENVIADO');
  return { enviado: true };
}

// RN-201 (v2.0, Sprint 1): avisa al responsable del item cuando el
// solicitante valida un item "Terminada" -- confirmando el cierre,
// reabriendolo con un motivo, o cerrandolo directo (atencion directa desde
// "Mis solicitudes"). Sin este aviso, el equipo no se entera hasta que
// vuelve a mirar el panel.
async function notificarValidacionSolicitante(db, solicitud, subsolicitud, accion, destinatario) {
  const email = destinatario || EMAIL_DESARROLLO;
  const esConfirmacion = accion === 'confirmar';
  const esCierreDirecto = accion === 'cerrar_directo';
  const asunto = 'SIGSO - ' + (esCierreDirecto
    ? 'Cerrado por atención directa'
    : (esConfirmacion ? 'Cierre confirmado' : 'Ítem reabierto por el solicitante')) +
    ': ' + subsolicitud.subsolicitud_id;
  const cuerpo =
    'Estimado/a:\n\n' +
    (esCierreDirecto
      ? 'El solicitante indicó que el ítem ya fue resuelto fuera del flujo (atención directa) y lo cerró, dejando el registro correspondiente. El ítem pasa a estado Cerrada; no se requieren más acciones.'
      : esConfirmacion
        ? 'El solicitante confirmó que el ítem indicado quedó resuelto satisfactoriamente. El ítem pasa a estado Cerrada; no se requieren más acciones.'
        : 'El solicitante indicó que el ítem NO quedó resuelto y lo reabrió. El ítem vuelve a estado En desarrollo; se requiere su revisión.') + '\n\n' +
    'DETALLE\n' +
    '- Ítem: ' + subsolicitud.subsolicitud_id + (subsolicitud.titulo ? ' — ' + subsolicitud.titulo : '') + '\n' +
    '- Solicitud: ' + solicitud.solicitud_id + '\n' +
    '- Solicitante: ' + (solicitud.solicitante_nombre || solicitud.solicitante_email || '') +
    pieCorreo_();
  return enviarCorreo_(db, {
    solicitudId: solicitud.solicitud_id, destinatario: email,
    evento: 'VALIDACION_SOLICITANTE:' + subsolicitud.subsolicitud_id + ':' + accion, asunto, cuerpo
  });
}

// P5 (v2.0, Sprint 3): avisa al responsable cuando el solicitante responde
// una pregunta ("esperando informacion", S06). destinatarios es un array
// (uno por cada responsable distinto involucrado); si viene vacio, cae al
// buzon por defecto EMAIL_DESARROLLO (retrocompatible).
async function notificarRespuestaSolicitante(db, solicitud, subsolicitudId, texto, destinatarios) {
  const emails = (destinatarios && destinatarios.length > 0) ? destinatarios : [EMAIL_DESARROLLO];
  const asunto = 'SIGSO - Respuesta del solicitante: ' + (subsolicitudId || solicitud.solicitud_id);
  const cuerpo =
    'Estimado/a:\n\n' +
    'El solicitante ha respondido a la información pendiente de la solicitud ' +
    solicitud.solicitud_id + (subsolicitudId ? ' (ítem ' + subsolicitudId + ')' : '') + '.\n\n' +
    'RESPUESTA DEL SOLICITANTE\n' +
    '"' + texto + '"\n\n' +
    'El ítem volvió a "En curso": revise la respuesta en la Bandeja de trabajo y continúe.\n' +
    pieCorreo_();
  const resultados = [];
  for (const email of emails) {
    resultados.push(await enviarCorreo_(db, {
      solicitudId: solicitud.solicitud_id, destinatario: email,
      evento: 'RESPUESTA_SOLICITANTE:' + (subsolicitudId || solicitud.solicitud_id), asunto, cuerpo
    }));
  }
  return resultados;
}

/**
 * Etapa 3: el solicitante escribió en la conversación. Campana a quienes
 * atienden (o, si nadie lo tiene aún, al equipo del departamento). El correo
 * queda solo para la respuesta a una pregunta (notificarRespuestaSolicitante).
 */
function avisarMensajeAlEquipo(db, solicitud, texto, destinatarios) {
  const lista = Array.from(new Set((destinatarios || []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)))
    .filter((e) => tieneCuentaActiva_(db, e));
  if (!lista.length) return { encolado: 0 };
  return NotificacionesApp.encolarLote(db, lista.map((e) => ({
    destinatario: e, tipo: 'SOLICITUD_MENSAJE_EQUIPO',
    titulo: solicitud.solicitud_id + ': ' + (solicitud.solicitante_nombre || 'El solicitante') + ' escribió',
    mensaje: String(texto || '').slice(0, 140), modulo_id: 'bandeja', texto_accion: 'Ver la conversación', vidaHoras: 168
  })));
}

// v4.2 (§4): formatea la lista compacta de items (hoy.nuevas/cerradas/...
// de Jefatura.getPanel) para el cuerpo de texto plano del digest.
function listarItems_(items) {
  return items.map((i) => '- ' + i.solicitud_id + '-' + i.numero_item + ' — ' + i.titulo +
    ' (' + i.solicitante_nombre + ', ' + i.semaforo + ')').join('\n');
}

// v4.2 (§4, "al finalizar el dia poder ver que ocurrio en su departamento"):
// un correo por jefe activo, con el mismo resumen "hoy" que ya ve en su
// panel (Jefatura.getPanel, ya portado). No manda nada si el jefe no tiene
// equipo o si hoy no paso nada de relevancia -- un digest siempre vacio
// entrena a la gente a ignorarlo. Sin Triggers.gs en Node, quien la dispara
// es server/index.js (una vez al dia, ~18:00 America/Santiago); el dedup
// diario (VENTANA_DEDUP_DIARIA_MINUTOS + claveDia_ en el evento) hace que
// llamarla de mas no reenvie nada.
async function enviarDigestJefatura(db) {
  const jefes = {};
  leerFilas_(db, 'JEFATURAS', COLUMNAS.JEFATURAS).forEach((j) => {
    const activo = j.activo === true || j.activo === 'TRUE' || j.activo === 1;
    if (activo) jefes[j.jefe_email] = true;
  });

  const resultados = [];
  for (const jefeEmail of Object.keys(jefes)) {
    const panel = Jefatura.getPanel(db, {}, { email: jefeEmail, rol: 'JEFATURA' });
    const r = panel.hoy.resumen;
    const huboAlgo = r.nuevas > 0 || r.avanzaron > 0 || r.cerradas > 0 || r.en_riesgo > 0 || r.requieren_accion > 0;
    if (!huboAlgo) {
      resultados.push({ jefe: jefeEmail, enviado: false, motivo: 'sin_novedades' });
      continue;
    }
    const asunto = 'SIGSO — Hoy en tu departamento (' + r.nuevas + ' nuevas, ' + r.cerradas + ' cerradas)';
    const cuerpo =
      'Resumen del día en tu departamento:\n\n' +
      '- Nuevas solicitudes: ' + r.nuevas + '\n' +
      '- Avanzaron de estado: ' + r.avanzaron + '\n' +
      '- Se cerraron: ' + r.cerradas + '\n' +
      '- En riesgo o vencidas: ' + r.en_riesgo + '\n' +
      '- Esperan validación de tu equipo: ' + r.requieren_accion + '\n\n' +
      (panel.hoy.nuevas.length ? 'NUEVAS\n' + listarItems_(panel.hoy.nuevas) + '\n\n' : '') +
      (panel.hoy.cerradas.length ? 'CERRADAS HOY\n' + listarItems_(panel.hoy.cerradas) + '\n\n' : '') +
      (panel.hoy.en_riesgo_o_vencidas.length ? 'EN RIESGO O VENCIDAS\n' + listarItems_(panel.hoy.en_riesgo_o_vencidas) + '\n\n' : '') +
      (panel.hoy.requieren_accion.length ? 'ESPERANDO VALIDACIÓN DE TU EQUIPO\n' + listarItems_(panel.hoy.requieren_accion) + '\n\n' : '') +
      'Puedes ver el detalle completo en tu Panel de Jefatura.' +
      pieCorreo_();
    const claveEvento = 'DIGEST_JEFATURA:' + claveDia_(new Date(), 'America/Santiago');
    const resultado = await enviarCorreo_(db, {
      solicitudId: 'DIGEST_JEFATURA', destinatario: jefeEmail, evento: claveEvento, asunto, cuerpo,
      ventanaMinutos: VENTANA_DEDUP_DIARIA_MINUTOS
    });
    resultados.push(Object.assign({ jefe: jefeEmail }, resultado));
  }
  return resultados;
}

// P7 (v2.0, Sprint 3): avisa a Gerencia/Admin cuando un (modulo, tipo)
// supera el umbral de patron (Dashboard.calcularAlertasPatron_, ya
// portado). No usa un solicitud_id real (es un aviso agregado, no de una
// solicitud puntual) -- el "solicitud_id" del log es un tag descriptivo.
async function notificarPatron(db, alerta) {
  const destinatarios = DirectorioPersonal.emailsPorRol_(db, ['GERENCIA', 'ADM']);
  const asunto = 'SIGSO - Patron detectado: ' + alerta.modulo + ' / ' + alerta.tipo;
  const cuerpo =
    'El modulo "' + alerta.modulo + '" acumula ' + alerta.cantidad + ' reportes de tipo "' + alerta.tipo +
    '" en los ultimos ' + Dashboard.PATRON_VENTANA_DIAS + ' dias, de ' + alerta.solicitantes_distintos +
    ' solicitantes distintos.\n\nPosible causa raiz -- no lo trates como casos aislados.';
  const resultados = [];
  for (const email of destinatarios) {
    resultados.push(await enviarCorreo_(db, {
      solicitudId: 'PATRON:' + alerta.modulo + ':' + alerta.tipo, destinatario: email,
      evento: 'ALERTA_PATRON:' + alerta.modulo + ':' + alerta.tipo, asunto, cuerpo
    }));
  }
  return resultados;
}

// P7: recorre las alertas de patron vigentes (Dashboard.calcularAlertasPatron_,
// mismo umbral que se muestra en el Dashboard) y avisa por correo las que no
// se hayan avisado ya HOY (dedup via LOG_SISTEMA, contexto ALERTA_PATRON,
// ref = modulo||tipo) -- evita mandar el mismo aviso cada dia mientras el
// patron siga activo sin que nadie lo resuelva. Equivalente de
// Triggers.detectarPatrones; disparada por server/index.js (09:00
// America/Santiago, mismo horario que el .gs).
async function detectarPatrones(db) {
  const hoy = claveDia_(new Date(), 'America/Santiago');
  const yaAvisadosHoy = {};
  leerFilas_(db, 'LOG_SISTEMA', COLUMNAS.LOG_SISTEMA).forEach((log) => {
    if (log.contexto === 'ALERTA_PATRON' && claveDia_(new Date(log.timestamp), 'America/Santiago') === hoy) {
      yaAvisadosHoy[log.ref] = true;
    }
  });

  const avisados = [];
  for (const alerta of Dashboard.calcularAlertasPatron_(db)) {
    const clave = alerta.modulo + '||' + alerta.tipo;
    if (yaAvisadosHoy[clave]) continue;
    await notificarPatron(db, alerta);
    agregarFila_(db, 'LOG_SISTEMA', {
      log_id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      contexto: 'ALERTA_PATRON',
      mensaje: alerta.modulo + ' acumula ' + alerta.cantidad + ' reportes de tipo ' + alerta.tipo +
        ' (' + alerta.solicitantes_distintos + ' solicitantes distintos) en los ultimos ' + Dashboard.PATRON_VENTANA_DIAS + ' dias.',
      ref: clave
    });
    avisados.push(clave);
  }
  return { avisados: avisados.length, patrones: avisados };
}

// A-12: reintenta filas PENDIENTE_REINTENTO (fallo transitorio de Resend, o
// RESEND_API_KEY todavia sin configurar), hasta MAX_REINTENTOS_CORREO veces.
async function procesarColaCorreo(db) {
  const pendientes = leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES)
    .filter((n) => n.resultado === 'PENDIENTE_REINTENTO' && Number(n.reintentos) < MAX_REINTENTOS_CORREO);

  const resultados = [];
  for (const n of pendientes) {
    // Lo que quedó en cola antes de apagarse tampoco sale.
    if (!correoPermitido(n.evento)) {
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', n.log_id, { resultado: 'APAGADO', html: '' });
      resultados.push({ log_id: n.log_id, resultado: 'APAGADO' });
      continue;
    }
    try {
      const asunto = n.asunto || ('[Reintento] ' + n.evento);
      const cuerpo = n.cuerpo || ('Reintento de notificación para ' + n.solicitud_id);
      await Resend.enviarCorreoResend_({
        from: remitente_(),
        to: [n.destinatario],
        subject: asunto,
        html: n.html || htmlAutoDesdeTexto_(asunto, cuerpo),
        text: cuerpo
      });
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', n.log_id, { resultado: 'ENVIADO', html: '' });
      resultados.push({ log_id: n.log_id, resultado: 'ENVIADO' });
    } catch (err) {
      registrarErrorCorreo_(db, err, n.destinatario);
      const reintentos = Number(n.reintentos) + 1;
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', n.log_id, {
        reintentos: reintentos,
        resultado: reintentos >= MAX_REINTENTOS_CORREO ? 'FALLIDO' : 'PENDIENTE_REINTENTO'
      });
      resultados.push({ log_id: n.log_id, resultado: 'ERROR' });
    }
  }
  return resultados;
}

// RF-019: vista de logs de automatizaciones. Solo Admin, mas recientes primero.
function listarLogs(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede ver los logs de automatizaciones.' };
  }
  const limite = (data && data.limite) ? Number(data.limite) : 100;
  return leerFilas_(db, 'LOG_NOTIFICACIONES', COLUMNAS.LOG_NOTIFICACIONES)
    .slice()
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, limite)
    .map((l) => { const r = Object.assign({}, l); delete r.html; return r; });
}

// Envio de correo generico para otros modulos (Novedades, etc.): mismo
// transporte/dedup/cola que el resto, sin componer un texto especifico
// aqui. El HTML branded lo genera htmlAutoDesdeTexto_ a partir del cuerpo
// de texto plano -- se prefiere sobre portar el HTML hecho a mano de cada
// correo del .gs (mismo criterio de "no re-portar cada plantilla": el
// correo sale igual de branded, generado desde el texto).
function enviarCorreoModulo(db, opciones) {
  return enviarCorreo_(db, opciones);
}

// v7.5 Fase 2 (puerto Fase 3a): "Enviar alerta" desde Administracion -- un
// megafono manual del Admin a quien elija, por alerta EN VIVO y/o CORREO.
// Distinto de Novedades (feed durable con acuse y aprobacion): esto es
// inmediato y directo. Los canales los elige el Admin en CADA envio, asi
// que NO lo limitan los interruptores de "Canales de alerta" (evento
// ALERTA_ADMIN:<uuid> no matchea ninguna categoria -> nunca se bloquea).

// Datos para poblar los selectores del formulario "Enviar alerta". ADM-only.
function getDirectorioAlerta(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede enviar alertas.' };
  }
  const personas = DirectorioPersonal.directorioPersonalActivo_(db);
  const empresas = {};
  personas.forEach((p) => { if (p.empresa_id) empresas[p.empresa_id] = true; });
  return {
    personas: personas.slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))),
    empresas: Object.keys(empresas).sort()
  };
}

// audiencia_tipo: 'TODOS' | 'EMPRESA' | 'SELECCION'.
async function enviarAlertaManual(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede enviar alertas.' };
  }
  data = data || {};
  const titulo = String(data.titulo || '').trim();
  const mensaje = String(data.mensaje || '').trim();
  if (titulo.length < 3) return { _validationError: true, message: 'Escribe un título (mínimo 3 caracteres).', fields: [{ campo: 'titulo', mensaje: 'Escribe un título (mínimo 3 caracteres).' }] };
  if (mensaje.length < 3) return { _validationError: true, message: 'Escribe el mensaje de la alerta.', fields: [{ campo: 'mensaje', mensaje: 'Escribe el mensaje de la alerta.' }] };
  const porCorreo = data.por_correo !== false;
  const porEnVivo = data.por_en_vivo !== false;
  if (!porCorreo && !porEnVivo) return { _validationError: true, message: 'Elige al menos un canal (en vivo o correo).', fields: [{ campo: 'canales', mensaje: 'Elige al menos un canal (en vivo o correo).' }] };

  const todos = DirectorioPersonal.directorioPersonalActivo_(db);
  const tipo = data.audiencia_tipo || 'TODOS';
  let destinatarios;
  if (tipo === 'EMPRESA') {
    const emp = String(data.empresa_id || '');
    destinatarios = todos.filter((p) => p.empresa_id === emp);
  } else if (tipo === 'SELECCION') {
    const elegidos = {};
    (Array.isArray(data.destinatarios) ? data.destinatarios : []).forEach((e) => { elegidos[String(e).toLowerCase()] = true; });
    destinatarios = todos.filter((p) => elegidos[p.email.toLowerCase()]);
  } else {
    destinatarios = todos;
  }
  if (!destinatarios.length) return { _validationError: true, message: 'No hay destinatarios para esa audiencia.', fields: [{ campo: 'audiencia', mensaje: 'No hay destinatarios para esa audiencia.' }] };

  // UUID en el evento: nunca se deduplica contra otro envio ni contra los
  // interruptores de canales (ALERTA_ADMIN no tiene categoria).
  const evento = 'ALERTA_ADMIN:' + crypto.randomUUID();
  let enVivo = 0, correo = 0;

  if (porEnVivo) {
    const r = NotificacionesApp.encolarLote(db, destinatarios.map((p) => ({
      destinatario: p.email, tipo: 'ALERTA_ADMIN', titulo, mensaje, modulo_id: '', texto_accion: '', vidaHoras: 72
    })));
    enVivo = (r && r.encolado) || 0;
  }
  if (porCorreo) {
    for (const p of destinatarios) {
      const res = await enviarCorreo_(db, { solicitudId: 'ALERTA_ADMIN', destinatario: p.email, evento, asunto: 'SIGSO — ' + titulo, cuerpo: mensaje });
      if (res.enviado) correo++;
    }
  }

  try {
    agregarFila_(db, 'LOG_SISTEMA', {
      log_id: crypto.randomUUID(), timestamp: new Date().toISOString(), contexto: 'ALERTA_ADMIN',
      mensaje: contexto.email + ' → ' + destinatarios.length + ' persona(s) [' +
        (porEnVivo ? 'en vivo' : '') + (porEnVivo && porCorreo ? '+' : '') + (porCorreo ? 'correo' : '') + ']: ' + titulo,
      ref: evento
    });
  } catch (err) { /* trazabilidad best-effort */ }

  return { ok: true, destinatarios: destinatarios.length, en_vivo: enVivo, correo: correo };
}

// v7.3 (Nivel 0, puerto Fase 3a): el cliente reporta cada vez que cambia
// (o al cargar) el permiso de notificaciones del navegador -- best-effort,
// nunca rompe la carga de SIGSO si algo falla.
function reportarPermisoNotificacionesSO(db, data, contexto) {
  const valor = String((data && data.permiso) || '').trim();
  if (['granted', 'denied', 'default'].indexOf(valor) === -1) {
    return { _validationError: true, message: 'Valor de permiso inválido.', fields: [{ campo: 'permiso', mensaje: 'Valor de permiso inválido.' }] };
  }
  try {
    const fila = { email: contexto.email, permiso: valor, actualizado_en: new Date().toISOString() };
    const actualizado = actualizarFilaPorId_(db, 'NOTIF_PERMISOS_SO', 'email', contexto.email, fila);
    if (!actualizado) agregarFila_(db, 'NOTIF_PERMISOS_SO', fila);
  } catch (err) { /* hoja no existe todavia -- no romper la carga de SIGSO */ }
  return { ok: true };
}

// v7.3 (Nivel 0): panel de Administración -- "quién nunca aceptó el permiso
// del navegador" (la causa más probable de "a unos les llega la alerta y a
// otros no"). Cruza el personal ACTIVO (USUARIOS + CUENTAS_PORTAL) con lo
// último reportado en NOTIF_PERMISOS_SO -- si nunca reportó nada, aparece
// como 'sin_datos'. ADM-only.
function listarPermisosNotificacionesSO(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede ver el estado de las alertas.' };
  }
  const permisoPorEmail = {};
  leerFilas_(db, 'NOTIF_PERMISOS_SO', COLUMNAS.NOTIF_PERMISOS_SO).forEach((p) => { permisoPorEmail[String(p.email).toLowerCase()] = p; });

  const personas = DirectorioPersonal.directorioPersonalActivo_(db);
  const lista = personas.map((persona) => {
    const reportado = permisoPorEmail[persona.email.toLowerCase()];
    return {
      email: persona.email, nombre: persona.nombre, origen: persona.origen,
      permiso: reportado ? reportado.permiso : 'sin_datos',
      actualizado_en: reportado ? reportado.actualizado_en : ''
    };
  });
  // Los que faltan activar primero (sin_datos, luego denied, luego
  // default); granted al final -- ya estan bien, no necesitan atencion.
  const ORDEN = { sin_datos: 0, denied: 1, default: 2, granted: 3 };
  lista.sort((a, b) => {
    const diff = ORDEN[a.permiso] - ORDEN[b.permiso];
    return diff !== 0 ? diff : String(a.nombre).localeCompare(String(b.nombre));
  });
  return { personas: lista };
}

// v5.2 (§4.2): envio MANUAL del reporte ejecutivo a Gerencia+ADM de cada
// empresa (puerto Fase 3a). La clave de evento usa un UUID: nunca se
// deduplica contra el envio semanal/mensual programado (no portado) ni
// contra un envio manual anterior del mismo día -- si el Admin lo pide,
// sale sí o sí.
function formatearCuerpoEjecutivo_(panel) {
  const kpis = panel.kpis || {};
  const items = panel.items || [];
  const atrasadas = items.filter((i) => i.cumplimiento && i.cumplimiento.codigo === 'ATRASADA_DESARROLLADOR').length;
  const enRiesgo = items.filter((i) => i.cumplimiento && i.cumplimiento.codigo === 'EN_RIESGO').length;

  const semaforo = atrasadas > 0
    ? '🔴 Hay solicitudes atrasadas que necesitan atención'
    : (enRiesgo > 0 ? '🟡 Al día, pero hay ítems cerca de vencer' : '🟢 Todo al día');

  const cumplimientoTxt = (kpis.pct_cumplimiento_desarrollador === null || kpis.pct_cumplimiento_desarrollador === undefined)
    ? '—' : kpis.pct_cumplimiento_desarrollador + '%';

  const lineas = [
    (kpis.atrasadas_activas || 0) + ' solicitud(es) ya pasaron su fecha comprometida y siguen sin entregarse.',
    (kpis.esperando_validacion || 0) + ' ítem(s) están listos y esperan que el solicitante confirme que quedaron bien.',
    (kpis.sin_comprometer || 0) + ' solicitud(es) todavía no tienen fecha comprometida por el equipo.'
  ];
  if (cumplimientoTxt !== '—') lineas.push('De lo entregado, el ' + cumplimientoTxt + ' se entregó a tiempo.');

  return 'Reporte ejecutivo SIGSO\n\n' +
    semaforo + '\n\n' +
    'Cumplimiento: ' + cumplimientoTxt + '\n' +
    'Atrasadas: ' + (kpis.atrasadas_activas || 0) + '\n' +
    'Por validar: ' + (kpis.esperando_validacion || 0) + '\n\n' +
    'Qué necesita tu atención:\n' +
    lineas.map((l) => '- ' + l).join('\n');
}

function obtenerEmailsPorRol_(db, empresaId, roles) {
  return DirectorioPersonal.emailsPorRol_(db, roles, empresaId);
}

async function enviarReporteGerenciaAhora(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') {
    return { _forbidden: true, message: 'Solo un Administrador puede enviar el reporte a Gerencia.' };
  }
  const empresas = {};
  DirectorioPersonal.cuentasActivasConRol_(db).forEach((c) => { if (c.empresa_id) empresas[c.empresa_id] = true; });

  const resultados = [];
  for (const empresaId of Object.keys(empresas)) {
    const panel = Gerencia.getPanel(db, { empresa_id: empresaId }, { rol: 'ADM', email: '' });
    const asunto = 'SIGSO — Reporte ejecutivo (' + empresaId + ')';
    const cuerpo = formatearCuerpoEjecutivo_(panel) + '\n\nEnviado a pedido desde el Panel de Gerencia.' + pieCorreo_();
    const claveEvento = 'REPORTE_EJECUTIVO_MANUAL:' + empresaId + ':' + crypto.randomUUID();
    for (const email of obtenerEmailsPorRol_(db, empresaId, ['GERENCIA', 'ADM'])) {
      resultados.push(await enviarCorreo_(db, { solicitudId: 'REPORTE:' + empresaId, destinatario: email, evento: claveEvento, asunto, cuerpo }));
    }
  }
  return { enviados: resultados.filter((r) => r.enviado).length, total: resultados.length };
}

module.exports = {
  enviarAcuseRecibo, enviarAvisoDesarrollo, avisarAtencionDirectaRegistrada, avisarPedidoDepartamento, avisarMensajeAlEquipo,
  notificarCambioEstado, avisarCompromisoFecha, avisarRecepcion, notificarDerivacion, enviarCodigoAcceso,
  // Solicitudes, etapa 1 (2026-10-05): mensajes del equipo y aviso previo al cierre automático.
  avisarMensajeEquipo, avisarCierreProximo, hitoSolicitante_, etiquetaEstado_,
  enviarCorreoRecuperacion, enviarCredencialesCuenta, enviarAcceso,
  notificarValidacionSolicitante, notificarRespuestaSolicitante, enviarDigestJefatura,
  notificarPatron, detectarPatrones, enviarCorreoModulo,
  procesarColaCorreo, listarLogs,
  // Canales de alerta (Fase 3a).
  listarCanalesAlerta, guardarCanalAlerta,
  // Disparadores manuales de ADM (Fase 3a).
  getDirectorioAlerta, enviarAlertaManual, enviarReporteGerenciaAhora,
  // Permisos de notificaciones del navegador (Fase 3a).
  reportarPermisoNotificacionesSO, listarPermisosNotificacionesSO,
  MAX_REINTENTOS_CORREO
};
