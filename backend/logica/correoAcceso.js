'use strict';

/**
 * Correo «Tus datos para entrar a SIGSO» (2026-12-28, pedido del dueño: bueno,
 * sobrio y sin iconos). Lo manda la administración desde Credenciales › Claves
 * de SIGSO, persona por persona. Mismo azul y tipografía que la plataforma.
 *
 * Tablas y estilos en línea, sin imágenes: se ve igual en Gmail, Outlook y el
 * celular, y no depende de que la persona «muestre las imágenes».
 */

const F = "'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const AZUL = '#1D4E89', TINTA = '#111827', TEXTO = '#374151', TENUE = '#5B6472', BORDE = '#D9DEE6', FONDO = '#F1F3F6';
const ASUNTO = 'Tus datos para entrar a SIGSO';

const esc = (v) => String(v === undefined || v === null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const p_ = (html, mas) => '<p style="margin:0 0 16px;font:400 16px/1.6 ' + F + ';color:' + TEXTO + ';' + (mas || '') + '">' + html + '</p>';

/** El valor va dentro de un enlace propio: si no, Gmail convierte el correo en un enlace azul de «escribir a». */
function dato_(etiqueta, valor, enlace, primero) {
  return '<tr><td style="padding:16px 20px;' + (primero ? '' : 'border-top:1px solid ' + BORDE + ';') + '">' +
    '<div style="font:400 13px/1.4 ' + F + ';color:' + TENUE + ';">' + etiqueta + '</div>' +
    '<div style="margin-top:4px;font:600 18px/1.4 ' + F + ';color:' + TINTA + ';word-break:break-word;">' +
      '<a href="' + enlace + '" style="color:' + TINTA + ';text-decoration:none;">' + esc(valor) + '</a></div></td></tr>';
}

/** @param {{nombre?:string, usuario:string, clave:string, enlace:string}} d */
function correoAcceso(d) {
  const nombre = String(d.nombre || '').trim().split(/\s+/)[0] || '';
  const igual = String(d.usuario).toLowerCase() === String(d.clave).toLowerCase();
  const saludo = nombre ? 'Hola, ' + nombre + ':' : 'Hola:';
  const intro = 'Estos son tus datos para entrar a SIGSO, la plataforma de trabajo de la empresa. Si tenías otros, ya no funcionan.';
  const nota = igual ? 'Por ahora, tu clave es tu mismo correo.' : '';
  const porque = igual
    ? 'Cualquiera que conozca tu correo podría entrar con él, así que elige una clave propia apenas entres:'
    : 'Te recomendamos elegir una clave propia apenas entres:';
  const pasos = ['Entra a SIGSO y pulsa tu nombre o tu foto, arriba a la derecha.', 'Abre Mi perfil y pulsa Cambiar contraseña.', 'Escribe tu clave actual y la nueva, de 8 caracteres o más.'];
  const enlace = esc(d.enlace);

  const html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light only"><title>' + ASUNTO + '</title>' +
    '<style>@media (max-width:620px){.fondo{padding:0!important}.lado{padding-left:24px!important;padding-right:24px!important}}</style></head>' +
    '<body style="margin:0;padding:0;background:' + FONDO + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Tu usuario, tu clave y cómo cambiarla.' + '&#8199;&#65279;&#847;'.repeat(30) + '</div>' +
    '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="' + FONDO + '"><tr><td class="fondo" align="center" style="padding:32px 12px;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="#ffffff" style="width:100%;max-width:560px;background:#ffffff;">' +
      '<tr><td class="lado" bgcolor="' + AZUL + '" style="background:' + AZUL + ';padding:20px 40px;">' +
        '<span style="font:700 18px/1.2 ' + F + ';color:#ffffff;">SIGSO</span>' +
        '<span style="font:400 14px/1.2 ' + F + ';color:#D5E1EF;">&nbsp;&nbsp;Control y gestión</span></td></tr>' +
      '<tr><td class="lado" align="left" style="padding:36px 40px 12px;">' +
        '<h1 style="margin:0 0 20px;font:700 24px/1.3 ' + F + ';color:' + TINTA + ';">' + ASUNTO + '</h1>' +
        p_(esc(saludo)) + p_(intro, 'margin-bottom:24px;') +
        '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid ' + BORDE + ';border-radius:6px;border-collapse:separate;">' +
          dato_('Usuario', d.usuario, enlace, true) + dato_('Clave', d.clave, enlace) + '</table>' +
        (nota ? '<p style="margin:12px 0 0;font:400 14px/1.5 ' + F + ';color:' + TENUE + ';">' + nota + '</p>' : '') +
        '<table cellpadding="0" cellspacing="0" role="presentation" style="margin:28px 0 36px;"><tr><td bgcolor="' + AZUL + '" style="background:' + AZUL + ';border-radius:6px;">' +
          '<a href="' + enlace + '" target="_blank" style="display:inline-block;padding:14px 28px;font:600 16px/1.2 ' + F + ';color:#ffffff;text-decoration:none;">Entrar a SIGSO</a></td></tr></table>' +
        '<h2 style="margin:0 0 8px;font:700 17px/1.4 ' + F + ';color:' + TINTA + ';">Cambia tu clave al entrar</h2>' +
        p_(porque, 'margin-bottom:12px;') +
        '<table cellpadding="0" cellspacing="0" role="presentation" style="margin:0 0 24px;">' + pasos.map((t, i) =>
          '<tr><td width="24" valign="top" style="padding:0 0 8px;font:600 16px/1.5 ' + F + ';color:' + AZUL + ';">' + (i + 1) + '.</td>' +
          '<td valign="top" style="padding:0 0 8px;font:400 16px/1.5 ' + F + ';color:' + TEXTO + ';">' + t + '</td></tr>').join('') + '</table>' +
      '</td></tr>' +
      '<tr><td class="lado" style="padding:0 40px 32px;"><div style="border-top:1px solid ' + BORDE + ';padding-top:20px;font:400 13px/1.6 ' + F + ';color:' + TENUE + ';">' +
        'Si el botón no abre, copia esta dirección en tu navegador:<br><a href="' + enlace + '" style="color:' + AZUL + ';word-break:break-all;">' + enlace + '</a>' +
        '<br><br>Este correo se envía desde SIGSO y no recibe respuestas. Si algo no te funciona, avisa a la administración.</div></td></tr>' +
    '</table></td></tr></table></body></html>';

  const texto = saludo + '\n\n' + intro + '\n\nUsuario: ' + d.usuario + '\nClave: ' + d.clave + '\n' + (nota ? nota + '\n' : '') +
    '\nEntrar a SIGSO: ' + d.enlace + '\n\nCAMBIA TU CLAVE AL ENTRAR\n' + porque + '\n' + pasos.map((t, i) => (i + 1) + '. ' + t).join('\n') +
    '\n\nEste correo se envía desde SIGSO y no recibe respuestas. Si algo no te funciona, avisa a la administración.';
  return { asunto: ASUNTO, html, texto };
}

module.exports = { correoAcceso };
