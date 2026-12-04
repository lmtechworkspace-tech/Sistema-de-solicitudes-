'use strict';

/**
 * Correo de credenciales (2026-12-04, pedido del dueño: «que se vea bastante
 * bueno»). Lo recibe la persona cuando se le crea la cuenta o se le genera una
 * clave temporal nueva: usuario, clave, botón para entrar, los 3 pasos del
 * primer ingreso y lo que encontrará en SIGSO según sus módulos.
 *
 * Hecho a la manera de los correos: tablas, estilos en línea y colores de
 * respaldo (Outlook no pinta degradés; Gmail sí). En celular las columnas se
 * apilan (media query en <head>, que Gmail y Apple Mail respetan).
 */

const FUENTE = "'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "Consolas,'SFMono-Regular',Menlo,'Courier New',monospace";
const C = {
  noche: '#141B45', azul: '#2A5FD6', indigo: '#4F46E5', tinta: '#0F172A', texto: '#334155',
  tenue: '#64748B', borde: '#E2E8F0', fondo: '#EEF2F8', suave: '#F5F8FF', bordeSuave: '#DCE4F7'
};

// Lo que verá, según sus módulos (los 4 primeros que tenga, en este orden).
const MODULOS = [
  ['mi_trabajo', '📋', 'Mi trabajo', 'Tus tareas y pendientes del día, en un solo lugar.', '#EEF2FF'],
  ['oficina', '🏢', 'Oficina virtual 3D', 'Recorre la oficina y conversa con el equipo.', '#FEF3C7'],
  ['asistente', '✨', 'Asistente SIGSO', 'Pregúntale lo que necesites, cuando quieras.', '#F3E8FF'],
  ['mis_solicitudes', '📨', 'Solicitudes', 'Pide lo que necesites y sigue su avance.', '#E0F2FE'],
  ['nueva_solicitud', '📨', 'Solicitudes', 'Pide lo que necesites y sigue su avance.', '#E0F2FE'],
  ['bandeja', '📥', 'Bandeja de trabajo', 'Atiende lo que llega a tu área.', '#DCFCE7'],
  ['proyectos', '🗂️', 'Proyectos', 'Avance, tareas y equipo de cada proyecto.', '#FFE4E6'],
  ['calidad', '✅', 'Calidad (SGC)', 'Documentos, procesos y la norma ISO 9001.', '#DCFCE7'],
  ['pausas', '🧘', 'Pausas activas', 'Tus pausas del día, a un clic.', '#E0F2FE'],
  ['gerencia', '📊', 'Panel de gerencia', 'Indicadores y estado de la empresa.', '#EEF2FF']
];
function modulosQueVe_(modulos) {
  const tiene = new Set(modulos || []);
  const vistos = new Set(), lista = [];
  for (const m of MODULOS) {
    if (!tiene.has(m[0]) || vistos.has(m[2])) continue;
    vistos.add(m[2]); lista.push(m);
    if (lista.length === 4) break;
  }
  return lista;
}

const esc = (v) => String(v === undefined || v === null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function paso_(n, icono, titulo, texto) {
  return '<td class="col3" width="33%" valign="top" style="padding:0 6px;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#ffffff;border:1px solid ' + C.borde + ';border-radius:14px;">' +
    '<tr><td style="padding:18px 16px 16px;">' +
      '<table cellpadding="0" cellspacing="0" role="presentation"><tr>' +
        '<td width="30" height="30" align="center" valign="middle" bgcolor="' + C.azul + '" style="width:30px;height:30px;border-radius:15px;background:' + C.azul + ';background-image:linear-gradient(135deg,' + C.azul + ',' + C.indigo + ');color:#ffffff;font:700 14px/30px ' + FUENTE + ';">' + n + '</td>' +
        '<td style="padding-left:8px;font-size:20px;line-height:30px;">' + icono + '</td>' +
      '</tr></table>' +
      '<div style="margin:12px 0 4px;font:700 14px/1.3 ' + FUENTE + ';color:' + C.tinta + ';">' + titulo + '</div>' +
      '<div style="font:400 13px/1.5 ' + FUENTE + ';color:' + C.tenue + ';">' + texto + '</div>' +
    '</td></tr></table></td>';
}

function modulo_(m) {
  return '<td class="col2" width="50%" valign="top" style="padding:6px;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid ' + C.borde + ';border-radius:14px;background:#ffffff;">' +
    '<tr><td width="56" valign="top" style="padding:16px 0 16px 16px;">' +
      '<div style="width:40px;height:40px;border-radius:12px;background:' + m[4] + ';text-align:center;font-size:20px;line-height:40px;">' + m[1] + '</div></td>' +
    '<td valign="top" style="padding:16px 16px 16px 12px;">' +
      '<div style="font:700 14px/1.3 ' + FUENTE + ';color:' + C.tinta + ';">' + esc(m[2]) + '</div>' +
      '<div style="margin-top:3px;font:400 12.5px/1.45 ' + FUENTE + ';color:' + C.tenue + ';">' + esc(m[3]) + '</div>' +
    '</td></tr></table></td>';
}

/**
 * @param {{nombre?:string, usuario:string, clave:string, cargo?:string, nueva:boolean, enlace:string, modulos?:string[]}} d
 */
function htmlCredenciales(d) {
  const primerNombre = String(d.nombre || '').trim().split(/\s+/)[0] || '';
  const nueva = d.nueva !== false;
  const titulo = nueva ? 'Tu cuenta en SIGSO ya está lista' : 'Tienes una clave temporal nueva';
  const etiqueta = nueva ? '✨ CUENTA NUEVA' : '🔑 CLAVE NUEVA';
  const bajada = nueva
    ? 'Desde hoy trabajas con el equipo en SIGSO: solicitudes, tareas, documentos y la oficina virtual, todo en un mismo lugar.'
    : 'Se generó una clave temporal nueva para tu cuenta. La clave anterior ya no sirve.';
  const preencabezado = nueva
    ? 'Tu usuario y tu clave temporal para entrar a SIGSO por primera vez.'
    : 'Tu nueva clave temporal para entrar a SIGSO.';
  const mods = nueva ? modulosQueVe_(d.modulos) : [];
  const filasMods = [];
  for (let i = 0; i < mods.length; i += 2) filasMods.push('<tr>' + modulo_(mods[i]) + (mods[i + 1] ? modulo_(mods[i + 1]) : '<td class="col2" width="50%" style="padding:6px;"></td>') + '</tr>');
  const enlace = esc(d.enlace);

  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only">' +
    '<title>' + esc(titulo) + '</title>' +
    '<style>' +
      '@media (max-width:620px){' +
        '.contenedor{width:100%!important}' +
        '.pad{padding-left:22px!important;padding-right:22px!important}' +
        '.col3,.col2{display:block!important;width:100%!important;padding:6px 0!important}' +
        '.titulo{font-size:26px!important}' +
        '.dato{font-size:18px!important}' +
        '.etq{display:none!important}' +
      '}' +
      'a{color:' + C.azul + '}' +
    '</style></head>' +
    '<body style="margin:0;padding:0;background:' + C.fondo + ';">' +
    // texto de vista previa (lo que se ve en la bandeja junto al asunto)
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">' + esc(preencabezado) + '&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>' +
    '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="' + C.fondo + '" style="background:' + C.fondo + ';">' +
    '<tr><td align="center" style="padding:32px 12px 40px;">' +
    '<table class="contenedor" width="600" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;max-width:600px;">' +

    // ---------- portada ----------
    '<tr><td class="pad" bgcolor="' + C.noche + '" style="background:' + C.noche + ';background-image:linear-gradient(135deg,' + C.noche + ' 0%,#1E3A8A 55%,' + C.azul + ' 100%);border-radius:20px 20px 0 0;padding:30px 40px 38px;">' +
      '<table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>' +
        '<td valign="middle"><table cellpadding="0" cellspacing="0" role="presentation"><tr>' +
          '<td width="38" height="38" align="center" valign="middle" bgcolor="#ffffff" style="width:38px;height:38px;border-radius:10px;background:#ffffff;font:800 19px/38px Georgia,\'Times New Roman\',serif;color:' + C.noche + ';">S</td>' +
          '<td style="padding-left:11px;"><div style="font:800 18px/1.1 ' + FUENTE + ';color:#ffffff;letter-spacing:.5px;">SIGSO</div>' +
          '<div style="font:400 11px/1.4 ' + FUENTE + ';color:#AFC0EE;">Control y Gestión Empresarial</div></td>' +
        '</tr></table></td>' +
        '<td class="etq" align="right" valign="middle"><span style="white-space:nowrap;display:inline-block;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);font:700 10.5px/1 ' + FUENTE + ';letter-spacing:1px;color:#ffffff;">' + etiqueta + '</span></td>' +
      '</tr></table>' +
      '<div style="height:30px;line-height:30px;">&nbsp;</div>' +
      '<div style="font:600 16px/1.3 ' + FUENTE + ';color:#C7D5FB;">' + (primerNombre ? '¡Hola, ' + esc(primerNombre) + '! 👋' : '¡Hola! 👋') + '</div>' +
      '<div class="titulo" style="margin-top:8px;font:800 31px/1.18 ' + FUENTE + ';color:#ffffff;letter-spacing:-.3px;">' + esc(titulo) + '</div>' +
      '<div style="margin-top:12px;font:400 15px/1.6 ' + FUENTE + ';color:#D6E0FB;">' + esc(bajada) + '</div>' +
      (d.cargo && nueva ? '<div style="margin-top:18px;"><span style="display:inline-block;padding:8px 14px;border-radius:10px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);font:600 13px/1.2 ' + FUENTE + ';color:#ffffff;">💼 ' + esc(d.cargo) + '</span></div>' : '') +
    '</td></tr>' +

    // ---------- cuerpo ----------
    '<tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:34px 40px 10px;">' +

      // credencial
      '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="' + C.suave + '" style="background:' + C.suave + ';border:1px solid ' + C.bordeSuave + ';border-radius:16px;">' +
        '<tr><td style="padding:18px 22px 4px;font:700 11px/1 ' + FUENTE + ';letter-spacing:1.2px;color:' + C.tenue + ';">🔐&nbsp; TUS DATOS DE ACCESO</td></tr>' +
        '<tr><td style="padding:12px 22px 14px;">' +
          '<div style="font:600 12px/1 ' + FUENTE + ';color:' + C.tenue + ';">Usuario</div>' +
          '<div class="dato" style="margin-top:7px;font:700 21px/1.2 ' + MONO + ';color:' + C.tinta + ';">' + esc(d.usuario) + '</div>' +
        '</td></tr>' +
        '<tr><td style="padding:0 22px;"><div style="border-top:1px dashed ' + C.bordeSuave + ';height:1px;line-height:1px;">&nbsp;</div></td></tr>' +
        '<tr><td style="padding:14px 22px 20px;">' +
          '<div style="font:600 12px/1 ' + FUENTE + ';color:' + C.tenue + ';">Clave temporal</div>' +
          '<div style="margin-top:8px;"><span class="dato" style="display:inline-block;padding:8px 14px;border-radius:10px;background:#ffffff;border:1.5px dashed #9DB2EA;font:700 21px/1.2 ' + MONO + ';letter-spacing:2px;color:' + C.noche + ';">' + esc(d.clave) + '</span></div>' +
          '<div style="margin-top:10px;font:400 12.5px/1.5 ' + FUENTE + ';color:' + C.tenue + ';">Sirve una sola vez: al entrar eliges tu propia clave.</div>' +
        '</td></tr>' +
      '</table>' +

      // botón
      '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin-top:24px;"><tr>' +
        '<td align="center" bgcolor="' + C.azul + '" style="border-radius:14px;background:' + C.azul + ';background-image:linear-gradient(135deg,' + C.azul + ' 0%,' + C.indigo + ' 100%);box-shadow:0 8px 20px rgba(42,95,214,.28);">' +
          '<a href="' + enlace + '" target="_blank" style="display:block;padding:17px 24px;font:700 17px/1.2 ' + FUENTE + ';color:#ffffff;text-decoration:none;border-radius:14px;">Entrar a SIGSO &nbsp;&rarr;</a>' +
        '</td></tr></table>' +
      '<div style="margin:10px 0 0;text-align:center;font:400 12.5px/1.5 ' + FUENTE + ';color:' + C.tenue + ';">Tu usuario ya viene escrito: solo falta la clave.</div>' +
    '</td></tr>' +

    // pasos
    '<tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:26px 34px 8px;">' +
      '<div style="padding:0 6px 14px;font:800 17px/1.3 ' + FUENTE + ';color:' + C.tinta + ';">Tu primer ingreso, en 3 pasos</div>' +
      '<table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>' +
        paso_(1, '🔗', 'Abre SIGSO', 'Toca <strong>Entrar a SIGSO</strong>, en el computador o el celular.') +
        paso_(2, '🔑', 'Escribe la clave', 'Copia la clave temporal de arriba, tal como está.') +
        paso_(3, '🛡️', 'Crea tu clave', 'SIGSO te pide una propia, de 8 caracteres o más.') +
      '</tr></table>' +
    '</td></tr>' +

    // lo que encontrará
    (filasMods.length ? '<tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:26px 34px 6px;">' +
      '<div style="padding:0 6px 8px;font:800 17px/1.3 ' + FUENTE + ';color:' + C.tinta + ';">Lo que te espera en SIGSO</div>' +
      '<table width="100%" cellpadding="0" cellspacing="0" role="presentation">' + filasMods.join('') + '</table>' +
    '</td></tr>' : '') +

    // seguridad + enlace de respaldo
    '<tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:22px 40px 34px;border-radius:0 0 20px 20px;">' +
      '<table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="#FFF8EB" style="background:#FFF8EB;border-radius:12px;border-left:4px solid #F59E0B;">' +
        '<tr><td style="padding:14px 18px;font:400 13px/1.55 ' + FUENTE + ';color:#78350F;">' +
          '<strong>🛡️ Tu clave es personal.</strong> No la compartas con nadie: el equipo de SIGSO nunca te la va a pedir. Si no esperabas este correo, avísale a la administración.' +
        '</td></tr></table>' +
      '<div style="margin-top:18px;font:400 12px/1.6 ' + FUENTE + ';color:' + C.tenue + ';">¿El botón no funciona? Copia este enlace en tu navegador:<br>' +
        '<a href="' + enlace + '" target="_blank" style="color:' + C.azul + ';word-break:break-all;">' + enlace + '</a></div>' +
    '</td></tr>' +

    // pie
    '<tr><td align="center" style="padding:24px 20px 0;">' +
      '<div style="font:700 13px/1.4 ' + FUENTE + ';color:' + C.noche + ';">SIGSO · Control y Gestión Empresarial</div>' +
      '<div style="margin-top:4px;font:400 12px/1.6 ' + FUENTE + ';color:#94A3B8;">Correo automático: por favor no lo respondas.<br>¿Necesitas ayuda? Escríbele a la administración de tu empresa.</div>' +
    '</td></tr>' +

    '</table></td></tr></table></body></html>';
}

module.exports = { htmlCredenciales, modulosQueVe_ };
