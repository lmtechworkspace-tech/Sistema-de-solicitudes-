'use strict';

/**
 * Correo de invitación a «Vida de Contratistas» (2026-12-22, pedido del dueño).
 * Lo recibe un contratista, profesional o proveedor: portada, un botón grande a
 * podcast.ctrly.cl, las tres formas de participar y las redes.
 *
 * Tablas y estilos en línea; las imágenes viven en frontend/assets/podcast/correo.
 * Una columna pensada para el celular, sin depender de media queries. Con las
 * imágenes apagadas quedan los textos y los botones.
 */

const crypto = require('crypto');
const { agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const Resend = require('./resend');
const Envios = require('./podcastEnvios');

const PAGINA = 'https://podcast.ctrly.cl';
const IMG = 'https://sigso.ctrly.cl/assets/podcast/correo/';
const CORREO = 'podcast@ctrly.cl';
const ASUNTO = 'Te guardamos una silla en el podcast';
const ASUNTO_RECORDATORIO = 'Tu silla en el podcast sigue libre';
const WHATSAPP = '+56 9 3423 8639';
const REDES = [
  ['youtube', 'YouTube', 'https://www.youtube.com/@VidadeContratistas'],
  ['tiktok', 'TikTok', 'https://www.tiktok.com/@vidadecontratista'],
  ['facebook', 'Facebook', 'https://www.facebook.com/profile.php?id=61594160575720'],
  ['linkedin', 'LinkedIn', 'https://www.linkedin.com/company/vidadecontratistas-podscast/'],
  ['whatsapp', 'WhatsApp', 'https://wa.me/56934238639?text=Hola%2C%20les%20escribo%20por%20el%20podcast%20Vida%20de%20Contratistas.']
];

const F = "Archivo,'Helvetica Neue',Helvetica,Arial,sans-serif";
const T = "Archivo,'Arial Black','Helvetica Neue',Arial,sans-serif";
const C = { tinta: '#17130F', naranja: '#FC6902', ambar: '#F2B01E', gris: '#E3E5E4', texto: '#4A4540', claro: '#D9D2C9' };

const esc = (v) => String(v === undefined || v === null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Con `token`, el enlace es el de esa persona: así se sabe quién lo abrió. `modo` abre directo una de las tres formas.
const enlace_ = (d, modo) => {
  const q = [d && d.token ? 'i=' + encodeURIComponent(d.token) : '', modo ? 'modo=' + modo : ''].filter(Boolean).join('&');
  return PAGINA + (q ? '/?' + q : '');
};
const primero_ = (d) => String((d && d.nombre) || '').trim().split(/\s+/)[0];
// El asunto lleva el nombre si se conoce: «Juan, te guardamos una silla en el podcast». Es la silla que aparece al final de la portada de la página.
function asunto_(d) {
  const base = d && d.recordatorio ? ASUNTO_RECORDATORIO : ASUNTO, nombre = primero_(d).replace(/[^\p{L}'’.-]/gu, '');
  return nombre ? nombre + ', ' + base[0].toLowerCase() + base.slice(1) : base;
}
const INTRO = {
  nueva: 'Queremos invitarte a <b>Vida de Contratistas</b>, el podcast donde conversamos con contratistas, profesionales y proveedores sobre cómo es de verdad la vida en obra.',
  recordatorio: 'Te escribimos hace poco para invitarte a <b>Vida de Contratistas</b>, el podcast donde conversamos con contratistas, profesionales y proveedores. Nos gustaría escuchar tu historia.'
};
const tabla_ = (dentro, extra) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"' + (extra || '') + '>' + dentro + '</table>';

function boton_(texto, fondo, color, url) {
  return tabla_('<tr><td align="center" bgcolor="' + fondo + '" style="background-color:' + fondo + ';border-radius:40px;">' +
    '<a href="' + esc(url) + '" target="_blank" style="display:block;padding:24px 14px;font:800 23px/1.15 ' + F + ';color:' + color + ';text-decoration:none;border-radius:40px;">' +
    '<span style="color:' + color + ';">' + texto + '</span></a></td></tr>');
}
function titulo_(texto, color) {
  return '<div class="tit" style="font:900 32px/1.06 ' + T + ';font-stretch:125%;letter-spacing:-1px;color:' + color + ';">' + texto + '</div>';
}
// Cada forma es una fila grande para tocar con el dedo y abre directo esa opción en la página.
function forma_(d, modo, titulo, texto) {
  const url = esc(enlace_(d, modo));
  return '<tr><td style="padding:0 0 10px;">' + tabla_('<tr>' +
    '<td width="68" valign="middle" style="width:68px;padding:14px 0 14px 14px;"><a href="' + url + '" target="_blank"><img src="' + IMG + 'ico-' + modo + '.png" width="54" height="54" alt="" style="display:block;width:54px;height:54px;border:0;" /></a></td>' +
    '<td valign="middle"><a href="' + url + '" target="_blank" style="display:block;padding:16px 14px 16px 2px;text-decoration:none;">' +
    '<span style="display:block;font:800 21px/1.2 ' + F + ';color:' + C.tinta + ';">' + titulo + '</span>' +
    '<span style="display:block;padding-top:3px;font:400 17px/1.35 ' + F + ';color:' + C.texto + ';">' + texto + '</span></a></td></tr>',
    ' bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:18px;"') + '</td></tr>';
}
function red_(r) {
  return '<td width="20%" align="center" valign="top" style="width:20%;"><a href="' + esc(r[2]) + '" target="_blank" style="display:block;padding:4px 0;text-decoration:none;">' +
    '<img src="' + IMG + 'red-' + r[0] + '.png" width="56" height="56" alt="" style="display:block;margin:0 auto;width:56px;height:56px;border:0;" />' +
    '<span style="display:block;padding-top:8px;font:700 13px/1.2 ' + F + ';color:' + C.tinta + ';">' + r[1] + '</span></a></td>';
}

// Una sola columna fluida: se ve igual en cualquier celular aunque la app de correo ignore el <style>.
function htmlInvitacion(d) {
  const nombre = primero_(d);
  const saludo = nombre ? 'Hola, ' + esc(nombre) + ':' : 'Hola:';
  const url = enlace_(d);
  const p = 'font:400 19px/1.5 ' + F + ';color:#FFFFFF;';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>' + esc(asunto_(d)) + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..900&display=swap" rel="stylesheet">' +
    '<style>:root{color-scheme:light}@media(max-width:620px){.fuera{padding:0!important}}@media(min-width:621px){.pad{padding-left:44px!important;padding-right:44px!important}.tit{font-size:36px!important}}</style></head>' +
    '<body style="margin:0;padding:0;background-color:' + C.gris + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;color:' + C.gris + ';">Queremos que cuentes cómo llegaste a la construcción. Partes con un audio de un minuto, desde tu celular.' + '&#8199;&#847; '.repeat(40) + '</div>' +
    tabla_('<tr><td class="fuera" align="center" style="padding:24px 0;">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;">' +
      // Portada + botón
      '<tr><td bgcolor="' + C.naranja + '" style="background-color:' + C.naranja + ';"><a href="' + esc(url) + '" target="_blank" style="color:' + C.tinta + ';font:900 40px/1.1 ' + T + ';text-decoration:none;"><img src="' + IMG + 'portada-2.jpg" width="600" alt="Tu historia merece un micrófono. Vida de Contratistas, el podcast" style="display:block;width:100%;height:auto;border:0;" /></a></td></tr>' +
      '<tr><td class="pad" bgcolor="' + C.tinta + '" style="background-color:' + C.tinta + ';padding:24px 20px 36px;">' +
        boton_('Quiero participar', C.naranja, C.tinta, url) +
        '<div style="padding:14px 0 0;text-align:center;font:400 17px/1.4 ' + F + ';color:' + C.claro + ';">o entra a <a href="' + esc(url) + '" target="_blank" style="color:' + C.ambar + ';font-weight:800;text-decoration:underline;">podcast.ctrly.cl</a></div>' +
        '<div style="' + p + 'padding:30px 0 0;">' + saludo + '</div>' +
        '<div style="' + p + 'padding:12px 0 0;">' + (d && d.recordatorio ? INTRO.recordatorio : INTRO.nueva) + '</div>' +
        '<div style="' + p + 'padding:12px 0 0;">Cuéntanos quién eres en un audio de un minuto. Con eso partimos.</div>' +
      '</td></tr>' +
      // Tres formas
      '<tr><td class="pad" bgcolor="' + C.ambar + '" style="background-color:' + C.ambar + ';padding:36px 20px 28px;">' + titulo_('Elige cómo partir', C.tinta) + '<div style="height:20px;line-height:20px;">&nbsp;</div>' +
        tabla_(forma_(d, 'audio', 'Graba un audio', 'Un minuto, desde tu celular') + forma_(d, 'llamada', 'Pide que te llamemos', 'Déjanos solo tu teléfono') + forma_(d, 'formulario', 'Escríbelo', 'Un formulario de 10 minutos')) + '</td></tr>' +
      // El set
      '<tr><td bgcolor="' + C.tinta + '" style="background-color:' + C.tinta + ';"><img src="' + IMG + 'set-3.jpg" width="600" alt="Invitado y entrevistador conversando en el set de Vida de Contratistas" style="display:block;width:100%;height:auto;border:0;" /></td></tr>' +
      '<tr><td class="pad" style="padding:34px 20px 38px;">' + titulo_('Tú conversas.<br>Nosotros hacemos el resto.', C.tinta) +
        '<div style="padding:14px 0 24px;font:400 18px/1.5 ' + F + ';color:' + C.texto + ';">Es cerca de una hora con Felipe Álvarez, en nuestro set en la comuna de Ñuñoa. Grabamos, editamos y publicamos tu capítulo, con el nombre de tu empresa.</div>' +
        boton_('Grabar mi audio', C.tinta, '#FFFFFF', enlace_(d, 'audio')) + '</td></tr>' +
      // Redes
      '<tr><td class="pad" bgcolor="' + C.gris + '" style="background-color:' + C.gris + ';padding:34px 6px 32px;">' + '<div style="text-align:center;">' + titulo_('Conócenos primero', C.tinta) + '</div>' + '<div style="height:22px;line-height:22px;">&nbsp;</div>' +
        tabla_('<tr>' + REDES.map(red_).join('') + '</tr>') + '</td></tr>' +
      // Pie
      '<tr><td class="pad" align="center" bgcolor="' + C.tinta + '" style="background-color:' + C.tinta + ';padding:32px 20px 34px;font:400 16px/1.6 ' + F + ';color:' + C.claro + ';">' +
        '<img src="' + IMG + 'logo.png" width="120" alt="Vida de Contratistas" style="display:block;margin:0 auto 16px;width:120px;height:auto;border:0;" />' +
        '¿Dudas? Responde este correo, escríbenos por WhatsApp al <a href="' + esc(REDES[4][2]) + '" target="_blank" style="color:' + C.ambar + ';white-space:nowrap;">' + WHATSAPP + '</a> o a <a href="mailto:' + CORREO + '" style="color:' + C.ambar + ';">' + CORREO + '</a><br>' +
        'Si no quieres más invitaciones, respóndenos «No, gracias» y no te escribimos de nuevo.</td></tr>' +
      '</table></td></tr>', ' style="background-color:' + C.gris + ';"') + '</body></html>';
}

// La «carta»: el mismo mensaje como lo escribiría una persona, sin imágenes y con un solo botón. Se parece menos a publicidad.
function htmlCarta(d) {
  const nombre = primero_(d), url = esc(enlace_(d));
  const p = (t) => '<p style="margin:0 0 18px;">' + t + '</p>';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(asunto_(d)) + '</title></head>' +
    '<body style="margin:0;padding:20px;background-color:#FFFFFF;"><div style="max-width:560px;font:400 17px/1.55 Arial,Helvetica,sans-serif;color:#222222;">' +
    p(nombre ? 'Hola, ' + esc(nombre) + ':' : 'Hola:') + p(d && d.recordatorio ? INTRO.recordatorio : INTRO.nueva) +
    p('Para partir basta un audio de un minuto contándonos quién eres. Si prefieres, pides que te llamemos o lo escribes.') +
    '<p style="margin:0 0 22px;"><a href="' + url + '" target="_blank" style="display:inline-block;padding:15px 26px;background-color:' + C.naranja + ';color:' + C.tinta + ';font-weight:bold;text-decoration:none;border-radius:8px;">Quiero participar</a></p>' +
    p('Después conversamos cerca de una hora con Felipe Álvarez, en nuestro set en la comuna de Ñuñoa. Nosotros grabamos, editamos y publicamos tu capítulo.') +
    p('Si tienes dudas, responde este correo o escríbenos por WhatsApp al ' + WHATSAPP + '.') +
    p('Un abrazo,<br>Equipo de Vida de Contratistas') +
    '<p style="margin:0;font-size:14px;color:#666666;">Si no quieres más invitaciones, respóndenos «No, gracias» y no te escribimos de nuevo.</p></div></body></html>';
}

function textoInvitacion(d) {
  const nombre = primero_(d);
  return 'Hola' + (nombre ? ', ' + nombre : '') + ':\n\n' +
    (d && d.recordatorio ? INTRO.recordatorio : INTRO.nueva).replace(/<\/?b>/g, '') + '\n\n' +
    'QUIERO PARTICIPAR: ' + enlace_(d) + '\n\n' +
    'Puedes partir como te acomode:\n- Graba un audio de un minuto.\n- Pide que te llamemos.\n- Escríbelo en un formulario de 10 minutos.\n\n' +
    'Después conversamos cerca de una hora con Felipe Álvarez, en nuestro set en la comuna de Ñuñoa. Grabamos, editamos y publicamos tu capítulo.\n\n' +
    'Conócenos:\n' + REDES.map((r) => r[1] + ': ' + (r[0] === 'whatsapp' ? WHATSAPP + ' ' : '') + r[2]).join('\n') + '\n\n' +
    '¿Dudas? Responde este correo.\nSi no quieres más invitaciones, respóndenos «No, gracias».';
}

// El correo por rubro: barracas de fierro y maestranzas.
const Barracas = require('./correoBarracas')({ F, T, C, IMG, esc, enlace_, tabla_, boton_, titulo_, red_, REDES, WHATSAPP, CORREO });
// Asunto, diseño y texto plano según el correo elegido en la pantalla.
function contenido_(formato, d) {
  if (formato === 'barracas') return { asunto: Barracas.ASUNTO, html: Barracas.html(d), texto: Barracas.texto(d) };
  return { asunto: asunto_(d), html: formato === 'carta' ? htmlCarta(d) : htmlInvitacion(d), texto: textoInvitacion(d) };
}

// --- Envío ------------------------------------------------------------------------------------
// De a pocos por llamada (la pantalla manda la lista por tandas): cada correo queda en
// LOG_NOTIFICACIONES y a quien ya lo recibió no se le vuelve a mandar salvo `reenviar`, que
// sale como recordatorio. Nunca a quien ya respondió ni a quien pidió que no le escriban.
const TANDA = 5;
const PAUSA_MS = 600; // Resend acepta 2 por segundo
const enCurso_ = new Set();
// Lo que se le dice al equipo cuando un correo no sale.
function motivo_(e) {
  const s = e && e.status;
  if (s === 422 || s === 400) return 'La dirección no es válida';
  if (s === 401 || s === 403 || (e && e.codigo === 'SIN_API_KEY')) return 'El servicio de correo rechazó a SIGSO: avisa al administrador';
  return 'El servicio de correo no respondió: vuelve a intentarlo';
}
async function mandar_(payload) {
  try { return await Resend.enviarCorreoResend_(payload); } catch (e) {
    // Muy seguido: se espera un poco y se intenta una vez más. El tope del día no se arregla esperando.
    if (!e || e.status !== 429 || /quota/i.test(e.message)) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    return Resend.enviarCorreoResend_(payload);
  }
}

async function enviarInvitaciones(db, data, contexto) {
  const P = require('./podcast');
  if (!P.puede_(contexto, db)) return { _forbidden: true, message: 'Las invitaciones las envía el equipo del podcast.' };
  const d = data || {};
  const lista = Array.isArray(d.lista) ? d.lista : [];
  if (!lista.length) return { _validationError: true, campo: 'lista', message: 'Escribe al menos un correo.' };
  if (lista.length > TANDA) return { _validationError: true, campo: 'lista', message: 'Máximo ' + TANDA + ' correos por tanda.' };
  const resultados = [];
  let enviados = 0;
  for (const x of lista) {
    const para = Envios.correo_(x && x.correo);
    const sale = (estado, motivo) => resultados.push(motivo ? { correo: para, estado, motivo } : { correo: para, estado });
    if (!Envios.esCorreo_(para)) { sale('INVALIDO'); continue; }
    if (enCurso_.has(para)) { sale('YA_ENVIADO'); continue; }
    enCurso_.add(para);
    const id = crypto.randomUUID();
    let anotado = false;
    try {
      if (enviados) await new Promise((r) => setTimeout(r, PAUSA_MS));
      // Se mira justo antes de escribirle: pudo responder o pedir que no le escriban mientras corría la tanda.
      const info = Envios.mapa_(db, new Set([para])).get(para);
      if (info && info.no_contactar_en) { sale('NO_CONTACTAR'); continue; }
      if (info && info.respuesta) { sale('YA_RESPONDIO'); continue; }
      if (info && Envios.estado_(info) === 'REBOTO') { sale('REBOTO'); continue; }
      const recordatorio = !!(info && info.envios.length);
      if (recordatorio && d.reenviar !== true) { sale('YA_ENVIADO'); continue; }
      if (!Envios.cupo_(db).disponibles) { sale('SIN_CUPO'); continue; }
      const p = Envios.preparar_(db, { correo: para, nombre: x.nombre, empresa: x.empresa }, info, contexto);
      const datos = { nombre: p.nombre, token: p.token, recordatorio }, { asunto, html, texto } = contenido_(d.formato, datos);
      const existe = await Envios.Dominio.recibe(para);
      agregarFila_(db, 'LOG_NOTIFICACIONES', { log_id: id, timestamp: new Date().toISOString(), solicitud_id: '', canal: 'EMAIL', destinatario: para, evento: Envios.EVENTO, resultado: existe ? 'ENVIANDO' : 'FALLIDO', reintentos: 0, asunto, cuerpo: texto });
      if (!existe) { sale('FALLIDO', 'No existe «' + para.split('@')[1] + '»: revisa cómo está escrito'); continue; }
      anotado = true;
      const hecho = await mandar_({
        from: 'Vida de Contratistas <' + CORREO + '>', to: [para], reply_to: CORREO, subject: asunto,
        html, text: texto,
        headers: { 'List-Unsubscribe': '<mailto:' + CORREO + '?subject=No%2C%20gracias>' }
      });
      enviados++;
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', id, { resultado: 'ENVIADO' });
      Envios.marcarEnviada_(db, p, hecho && hecho.id);
      sale('ENVIADO');
    } catch (e) {
      const tope = e && e.status === 429 && /quota/i.test(e.message);
      if (anotado) actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', id, { resultado: tope ? 'SIN_CUPO' : 'FALLIDO' });
      console.error('Invitación del podcast:', e && e.message);
      if (tope) sale('SIN_CUPO'); else sale('FALLIDO', motivo_(e));
    } finally { enCurso_.delete(para); }
  }
  return { resultados, enviados };
}

module.exports = { contenido_, htmlInvitacion, htmlCarta, textoInvitacion, enviarInvitaciones, asunto_, ASUNTO, ASUNTO_RECORDATORIO, CORREO, REDES, TANDA };
