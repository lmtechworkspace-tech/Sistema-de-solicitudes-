'use strict';

/**
 * Correo de invitación a «Vida de Contratistas» (2026-12-22, pedido del dueño).
 * Lo recibe un contratista, profesional o proveedor: portada, un botón grande a
 * podcast.ctrly.cl, las tres formas de participar y las redes.
 *
 * Tablas y estilos en línea; las imágenes viven en frontend/assets/podcast/correo.
 * En celular las columnas se apilan (media query en <head>); donde no se respeta,
 * se sigue leyendo bien. Con las imágenes apagadas quedan los textos y el botón.
 */

const crypto = require('crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const Resend = require('./resend');

const PAGINA = 'https://podcast.ctrly.cl';
const IMG = 'https://sigso.ctrly.cl/assets/podcast/correo/';
const CORREO = 'podcast@ctrly.cl';
const ASUNTO = 'Tu historia merece un micrófono';
const REDES = [
  ['youtube', 'YouTube', 'Los capítulos completos', 'https://www.youtube.com/@VidadeContratistas'],
  ['tiktok', 'TikTok', 'Los mejores momentos', 'https://www.tiktok.com/@vidadecontratista'],
  ['facebook', 'Facebook', 'Novedades y videos', 'https://www.facebook.com/profile.php?id=61594160575720'],
  ['linkedin', 'LinkedIn', 'La red de profesionales', 'https://www.linkedin.com/company/vidadecontratistas-podscast/']
];

const F = "Archivo,'Helvetica Neue',Helvetica,Arial,sans-serif";
const T = "Archivo,'Arial Black','Helvetica Neue',Arial,sans-serif";
const C = { tinta: '#17130F', naranja: '#FC6902', ambar: '#F2B01E', gris: '#E3E5E4', texto: '#4A4540', claro: '#D9D2C9' };

const esc = (v) => String(v === undefined || v === null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const tabla_ = (dentro, extra) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"' + (extra || '') + '>' + dentro + '</table>';

function boton_(texto, fondo, color) {
  return tabla_('<tr><td align="center" bgcolor="' + fondo + '" style="background-color:' + fondo + ';border-radius:40px;">' +
    '<a href="' + PAGINA + '" target="_blank" style="display:block;padding:24px 14px;font:800 23px/1.15 ' + F + ';color:' + color + ';text-decoration:none;border-radius:40px;">' +
    '<span style="color:' + color + ';">' + texto + '</span></a></td></tr>');
}
function titulo_(texto, color) {
  return '<div class="tit" style="font:900 30px/1.06 ' + T + ';font-stretch:125%;letter-spacing:-1px;color:' + color + ';">' + texto + '</div>';
}
function forma_(titulo, texto) {
  return '<tr><td style="padding:0 0 20px;"><a href="' + PAGINA + '" target="_blank" style="text-decoration:none;">' +
    '<span style="display:block;font:800 20px/1.25 ' + F + ';color:' + C.tinta + ';">' + titulo + '</span>' +
    '<span style="display:block;padding-top:3px;font:400 17px/1.4 ' + F + ';color:' + C.texto + ';">' + texto + '</span></a></td></tr>';
}
function red_(r) {
  return '<td class="col" width="50%" valign="top" style="width:50%;padding:0 0 18px;"><a href="' + esc(r[3]) + '" target="_blank" style="text-decoration:none;">' +
    tabla_('<tr><td width="48" valign="middle" style="width:48px;"><img src="' + IMG + 'red-' + r[0] + '.png" width="48" height="48" alt="' + r[1] + '" style="display:block;width:48px;height:48px;border:0;" /></td>' +
      '<td valign="middle" style="padding-left:12px;"><span style="display:block;font:800 18px/1.2 ' + F + ';color:' + C.tinta + ';">' + r[1] + '</span>' +
      '<span style="display:block;font:400 15px/1.35 ' + F + ';color:' + C.texto + ';">' + r[2] + '</span></td></tr>') + '</a></td>';
}

function htmlInvitacion(d) {
  const nombre = String((d && d.nombre) || '').trim().split(/\s+/)[0];
  const saludo = nombre ? 'Hola, ' + esc(nombre) + ':' : 'Hola:';
  const p = 'font:400 19px/1.5 ' + F + ';color:#FFFFFF;';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>' + ASUNTO + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..900&display=swap" rel="stylesheet">' +
    '<style>:root{color-scheme:light}@media(max-width:540px){.col{display:block!important;width:100%!important;box-sizing:border-box}.pad{padding-left:22px!important;padding-right:22px!important}.tit{font-size:28px!important}.tel img{width:100%!important;height:auto!important}.lado{padding:28px 22px 14px!important}.fuera{padding:0!important}}</style></head>' +
    '<body style="margin:0;padding:0;background-color:' + C.gris + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;color:' + C.gris + ';">Mándanos un audio de un minuto y conversemos en el podcast de los que construyen Chile.' + '&#8199;&#847; '.repeat(40) + '</div>' +
    tabla_('<tr><td class="fuera" align="center" style="padding:24px 0;">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;">' +
      // Portada + botón
      '<tr><td bgcolor="' + C.naranja + '" style="background-color:' + C.naranja + ';"><a href="' + PAGINA + '" target="_blank" style="color:' + C.tinta + ';font:900 40px/1.1 ' + T + ';text-decoration:none;"><img src="' + IMG + 'portada.jpg" width="600" alt="Tu historia merece un micrófono. Vida de Contratistas, el podcast" style="display:block;width:100%;height:auto;border:0;" /></a></td></tr>' +
      '<tr><td class="pad" bgcolor="' + C.tinta + '" style="background-color:' + C.tinta + ';padding:26px 36px 36px;">' +
        boton_('Quiero participar', C.naranja, C.tinta) +
        '<div style="padding:14px 0 0;text-align:center;font:400 17px/1.4 ' + F + ';color:' + C.claro + ';">o entra a <a href="' + PAGINA + '" target="_blank" style="color:' + C.ambar + ';font-weight:800;text-decoration:underline;">podcast.ctrly.cl</a></div>' +
        '<div style="' + p + 'padding:30px 0 0;">' + saludo + '</div>' +
        '<div style="' + p + 'padding:12px 0 0;">Queremos invitarte a <b>Vida de Contratistas</b>, el podcast donde conversamos con contratistas, profesionales y proveedores sobre cómo es de verdad la vida en obra.</div>' +
        '<div style="' + p + 'padding:12px 0 0;">Cuéntanos quién eres en un audio de un minuto. Con eso partimos.</div>' +
      '</td></tr>' +
      // Tres formas, con la pantalla real
      '<tr><td bgcolor="' + C.ambar + '" style="background-color:' + C.ambar + ';">' + tabla_('<tr>' +
        '<td class="col tel" width="43%" valign="bottom" style="width:43%;"><a href="' + PAGINA + '" target="_blank"><img src="' + IMG + 'tel.jpg" width="260" alt="La página en el celular: grabar un audio, que te llamen o escribirlo" style="display:block;width:100%;max-width:390px;height:auto;border:0;margin:0 auto;" /></a></td>' +
        '<td class="col lado" valign="middle" style="padding:30px 30px 14px 14px;">' + titulo_('Parte desde tu celular', C.tinta) + '<div style="height:20px;line-height:20px;">&nbsp;</div>' +
        tabla_(forma_('Graba un audio', 'Un minuto, con las preguntas en pantalla.') + forma_('Pide que te llamemos', 'Déjanos solo tu teléfono.') + forma_('Escríbelo', 'Un formulario de 10 minutos.')) + '</td></tr>') + '</td></tr>' +
      // El set
      '<tr><td bgcolor="' + C.tinta + '" style="background-color:' + C.tinta + ';"><img src="' + IMG + 'set.jpg" width="600" alt="Grabación de un capítulo en el set de Vida de Contratistas" style="display:block;width:100%;height:auto;border:0;" /></td></tr>' +
      '<tr><td class="pad" style="padding:34px 36px 34px;">' + titulo_('Tú conversas.<br>Nosotros hacemos el resto.', C.tinta) +
        '<div style="padding:14px 0 24px;font:400 18px/1.5 ' + F + ';color:' + C.texto + ';">Es cerca de una hora con Felipe Álvarez, en nuestro set de Av. Grecia 1938. Grabamos, editamos y publicamos tu capítulo, con el nombre de tu empresa.</div>' +
        boton_('Grabar mi audio', C.tinta, '#FFFFFF') + '</td></tr>' +
      // Redes
      '<tr><td class="pad" bgcolor="' + C.gris + '" style="background-color:' + C.gris + ';padding:34px 36px 18px;">' + titulo_('Conócenos primero', C.tinta) + '<div style="height:22px;line-height:22px;">&nbsp;</div>' +
        tabla_('<tr>' + red_(REDES[0]) + red_(REDES[1]) + '</tr><tr>' + red_(REDES[2]) + red_(REDES[3]) + '</tr>') + '</td></tr>' +
      // Pie
      '<tr><td class="pad" align="center" bgcolor="' + C.tinta + '" style="background-color:' + C.tinta + ';padding:30px 36px 32px;font:400 15px/1.6 ' + F + ';color:' + C.claro + ';">' +
        '<img src="' + IMG + 'logo.png" width="120" alt="Vida de Contratistas" style="display:block;margin:0 auto 16px;width:120px;height:auto;border:0;" />' +
        '¿Dudas? Responde este correo o escríbenos a <a href="mailto:' + CORREO + '" style="color:' + C.ambar + ';">' + CORREO + '</a><br>' +
        'Si no quieres más invitaciones, respóndenos «No, gracias» y no te escribimos de nuevo.</td></tr>' +
      '</table></td></tr>', ' style="background-color:' + C.gris + ';"') + '</body></html>';
}

function textoInvitacion(d) {
  const nombre = String((d && d.nombre) || '').trim().split(/\s+/)[0];
  return 'Hola' + (nombre ? ', ' + nombre : '') + ':\n\n' +
    'Queremos invitarte a Vida de Contratistas, el podcast donde conversamos con contratistas, profesionales y proveedores sobre cómo es de verdad la vida en obra.\n\n' +
    'QUIERO PARTICIPAR: ' + PAGINA + '\n\n' +
    'Puedes partir como te acomode:\n- Graba un audio de un minuto.\n- Pide que te llamemos.\n- Escríbelo en un formulario de 10 minutos.\n\n' +
    'Después conversamos cerca de una hora con Felipe Álvarez, en nuestro set de Av. Grecia 1938. Grabamos, editamos y publicamos tu capítulo.\n\n' +
    'Conócenos:\n' + REDES.map((r) => r[1] + ': ' + r[3]).join('\n') + '\n\n' +
    '¿Dudas? Responde este correo.\nSi no quieres más invitaciones, respóndenos «No, gracias».';
}

// --- Envío ------------------------------------------------------------------------------------
// De a pocos por llamada (la pantalla manda la lista por tandas): cada correo queda en
// LOG_NOTIFICACIONES y a quien ya lo recibió no se le vuelve a mandar salvo `reenviar`.
const TANDA = 5;
const PAUSA_MS = 600; // Resend acepta 2 por segundo
const EVENTO = 'PODCAST_INVITACION';
const enCurso_ = new Set();
const correo_ = (v) => String(v || '').trim().toLowerCase();
const esCorreo_ = (v) => v.length <= 160 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/.test(v);

async function enviarInvitaciones(db, data, contexto) {
  const P = require('./podcast');
  if (!P.puede_(contexto, db)) return { _forbidden: true, message: 'Las invitaciones las envía el equipo del podcast.' };
  const d = data || {};
  const lista = Array.isArray(d.lista) ? d.lista : [];
  if (!lista.length) return { _validationError: true, campo: 'lista', message: 'Escribe al menos un correo.' };
  if (lista.length > TANDA) return { _validationError: true, campo: 'lista', message: 'Máximo ' + TANDA + ' correos por tanda.' };
  const ya = new Set(leerFilas_(db, 'LOG_NOTIFICACIONES').filter((f) => f.evento === EVENTO && f.resultado === 'ENVIADO').map((f) => correo_(f.destinatario)));
  const resultados = [];
  let enviados = 0;
  for (const x of lista) {
    const para = correo_(x && x.correo);
    const nombre = String((x && x.nombre) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!esCorreo_(para)) { resultados.push({ correo: para, estado: 'INVALIDO' }); continue; }
    if (enCurso_.has(para) || (ya.has(para) && d.reenviar !== true)) { resultados.push({ correo: para, estado: 'YA_ENVIADO' }); continue; }
    enCurso_.add(para);
    const id = crypto.randomUUID();
    const texto = textoInvitacion({ nombre });
    try {
      if (enviados) await new Promise((r) => setTimeout(r, PAUSA_MS));
      agregarFila_(db, 'LOG_NOTIFICACIONES', { log_id: id, timestamp: new Date().toISOString(), solicitud_id: '', canal: 'EMAIL', destinatario: para, evento: EVENTO, resultado: 'ENVIANDO', reintentos: 0, asunto: ASUNTO, cuerpo: texto });
      await Resend.enviarCorreoResend_({
        from: 'Vida de Contratistas <' + CORREO + '>', to: [para], reply_to: CORREO, subject: ASUNTO,
        html: htmlInvitacion({ nombre }), text: texto,
        headers: { 'List-Unsubscribe': '<mailto:' + CORREO + '?subject=No%2C%20gracias>' }
      });
      enviados++; ya.add(para);
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', id, { resultado: 'ENVIADO' });
      resultados.push({ correo: para, estado: 'ENVIADO' });
    } catch (e) {
      actualizarFilaPorId_(db, 'LOG_NOTIFICACIONES', 'log_id', id, { resultado: 'FALLIDO' });
      console.error('Invitación del podcast:', e && e.message);
      resultados.push({ correo: para, estado: 'FALLIDO' });
    } finally { enCurso_.delete(para); }
  }
  return { resultados, enviados };
}

module.exports = { htmlInvitacion, textoInvitacion, enviarInvitaciones, ASUNTO, CORREO, REDES, TANDA };
