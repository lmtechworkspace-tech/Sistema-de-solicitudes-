'use strict';

/**
 * correoBarracas.js — La invitación del podcast para barracas de fierro y maestranzas
 * (2026-12-29, pedido de la reunión: «como si fuese masivo, pero específico» del rubro).
 * El mismo mensaje para todas: no nombra a nadie, ni siquiera en un reenvío. Usa las
 * piezas y el envío de correoPodcast.js.
 */

const ASUNTO = 'El fierro también tiene historia. ¿Nos cuentan la suya?';
const P1 = "En <b>Vida de Contratistas</b>, el podcast de la gente que construye Chile, buscamos historias de empresas proveedoras. Sobre todo, de barracas de fierro y maestranzas.";
const P2 = 'Antes de que una obra se levante, el fierro pasa por sus manos. Queremos saber cómo partió todo.';
const P3 = "Por su mesón pasan contratistas, maestros y constructoras. Ustedes saben cosas de la obra que casi nadie cuenta.";
const TEMAS = [["Cómo partió la empresa","Quién la empezó y qué ha cambiado desde entonces"],["El pedido más difícil","Ese trabajo que parecía imposible de cortar, doblar o despachar"],["Comprar bien el fierro","Lo que un contratista debería saber antes de cotizar"]];

module.exports = (K) => {
const { F, T, C, IMG, esc, enlace_, tabla_, boton_, titulo_, red_, REDES, WHATSAPP, CORREO } = K;
const forma = (e,m,t,x)=>{const u=esc(enlace_(e,m));return'<tr><td style="padding:0 0 10px;">'+tabla_('<tr><td width="68" valign="middle" style="width:68px;padding:14px 0 14px 14px;"><a href="'+u+'" target="_blank"><img src="'+IMG+'ico-'+m+'.png" width="54" height="54" alt="" style="display:block;width:54px;height:54px;border:0;" /></a></td><td valign="middle"><a href="'+u+'" target="_blank" style="display:block;padding:16px 14px 16px 2px;text-decoration:none;"><span style="display:block;font:800 21px/1.2 '+F+';color:'+C.tinta+';">'+t+'</span><span style="display:block;padding-top:3px;font:400 17px/1.35 '+F+';color:'+C.texto+';">'+x+'</span></a></td></tr>',' bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:18px;"')+'</td></tr>'};
function html(e){const url=enlace_(e),p='font:400 19px/1.5 '+F+';color:#FFFFFF;';
return'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>'+esc(ASUNTO)+'</title><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..900&display=swap" rel="stylesheet"><style>:root{color-scheme:light}@media(max-width:620px){.fuera{padding:0!important}}@media(min-width:621px){.pad{padding-left:44px!important;padding-right:44px!important}.tit{font-size:36px!important}}</style></head><body style="margin:0;padding:0;background-color:'+C.gris+';">'+
'<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;color:'+C.gris+';">Queremos conversar con quienes le ponen el fierro a la obra. Parten con un audio de un minuto.'+'&#8199;&#847; '.repeat(40)+'</div>'+
tabla_('<tr><td class="fuera" align="center" style="padding:24px 0;"><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;">'+
'<tr><td bgcolor="'+C.naranja+'" style="background-color:'+C.naranja+';"><a href="'+esc(url)+'" target="_blank" style="color:'+C.tinta+';font:900 40px/1.1 '+T+';text-decoration:none;"><img src="'+IMG+'portada-barraca.jpg" width="600" alt="El fierro también tiene historia. Vida de Contratistas, el podcast" style="display:block;width:100%;height:auto;border:0;" /></a></td></tr>'+
'<tr><td class="pad" bgcolor="'+C.tinta+'" style="background-color:'+C.tinta+';padding:30px 20px 36px;"><div style="'+p+'">Hola:</div>'+[P1,P2,P3].map(t=>'<div style="'+p+'padding:14px 0 0;">'+t+'</div>').join("")+'<div style="height:26px;line-height:26px;">&nbsp;</div>'+boton_('Queremos participar',C.naranja,C.tinta,url)+'<div style="padding:14px 0 0;text-align:center;font:400 17px/1.4 '+F+';color:'+C.claro+';">o entren a <a href="'+esc(url)+'" target="_blank" style="color:'+C.ambar+';font-weight:800;text-decoration:underline;">podcast.ctrly.cl</a></div></td></tr>'+
'<tr><td class="pad" style="padding:36px 20px 22px;">'+titulo_('De esto podemos conversar',C.tinta)+'<div style="height:10px;line-height:10px;">&nbsp;</div>'+tabla_(TEMAS.map(([t,x])=>'<tr><td style="padding:14px 0;border-top:3px solid '+C.tinta+';"><span style="display:block;font:800 21px/1.25 '+F+';color:'+C.tinta+';">'+t+'</span><span style="display:block;padding-top:3px;font:400 18px/1.4 '+F+';color:'+C.texto+';">'+x+'</span></td></tr>').join(""))+'</td></tr>'+
'<tr><td class="pad" bgcolor="'+C.ambar+'" style="background-color:'+C.ambar+';padding:36px 20px 28px;">'+titulo_('Elijan cómo partir',C.tinta)+'<div style="height:20px;line-height:20px;">&nbsp;</div>'+tabla_(forma(e,'audio','Graben un audio','Un minuto, desde el celular')+forma(e,'llamada','Pidan que los llamemos','Nos dejan solo un teléfono')+forma(e,'formulario','Escríbanlo','Un formulario de 10 minutos'))+'</td></tr>'+
'<tr><td bgcolor="'+C.tinta+'" style="background-color:'+C.tinta+';"><img src="'+IMG+'set-3.jpg" width="600" alt="Invitado y entrevistador conversando en el set de Vida de Contratistas" style="display:block;width:100%;height:auto;border:0;" /></td></tr>'+
'<tr><td class="pad" style="padding:34px 20px 38px;">'+titulo_('Ustedes conversan, nosotros grabamos',C.tinta)+'<div style="padding:14px 0 0;font:400 18px/1.5 '+F+';color:'+C.texto+';">Es cerca de una hora con Felipe Álvarez, en nuestro set en la comuna de Ñuñoa. Puede venir el dueño, el jefe de maestranza o quien lleve más años en el patio. Después editamos y publicamos el capítulo, con el nombre de la empresa.</div></td></tr>'+
'<tr><td class="pad" bgcolor="'+C.naranja+'" style="background-color:'+C.naranja+';padding:32px 20px 34px;">'+titulo_('¿Conocen a un contratista con buena historia?',C.tinta)+'<div style="padding:12px 0 0;font:400 19px/1.5 '+F+';color:'+C.tinta+';">Un enfierrador, un maestro soldador, un cliente de años. Reenvíenle este correo: también lo queremos escuchar.</div></td></tr>'+
'<tr><td class="pad" bgcolor="'+C.gris+'" style="background-color:'+C.gris+';padding:34px 6px 32px;"><div style="text-align:center;">'+titulo_('Conózcannos primero',C.tinta)+'</div><div style="height:22px;line-height:22px;">&nbsp;</div>'+tabla_('<tr>'+REDES.map(red_).join('')+'</tr>')+'</td></tr>'+
'<tr><td class="pad" align="center" bgcolor="'+C.tinta+'" style="background-color:'+C.tinta+';padding:32px 20px 34px;font:400 16px/1.6 '+F+';color:'+C.claro+';"><img src="'+IMG+'logo.png" width="120" alt="Vida de Contratistas" style="display:block;margin:0 auto 16px;width:120px;height:auto;border:0;" />¿Dudas? Respondan este correo, escríbannos por WhatsApp al <a href="'+esc(REDES[4][2])+'" target="_blank" style="color:'+C.ambar+';white-space:nowrap;">'+WHATSAPP+'</a> o a <a href="mailto:'+CORREO+'" style="color:'+C.ambar+';">'+CORREO+'</a><br>Si no quieren más invitaciones, respóndannos «No, gracias» y no les escribimos de nuevo.</td></tr></table></td></tr>',' style="background-color:'+C.gris+';"')+'</body></html>'}
function texto(e) {
  return 'Hola:\n\n' + [P1, P2, P3].join('\n\n').replace(/<\/?b>/g, '') + '\n\n' +
    'QUEREMOS PARTICIPAR: ' + enlace_(e) + '\n\n' +
    'De esto podemos conversar:\n' + TEMAS.map((t) => '- ' + t[0] + '. ' + t[1] + '.').join('\n') + '\n\n' +
    'Es cerca de una hora con Felipe Álvarez, en nuestro set en la comuna de Ñuñoa. Después editamos y publicamos el capítulo, con el nombre de la empresa.\n\n' +
    '¿Conocen a un contratista con buena historia? Reenvíenle este correo.\n\n' +
    '¿Dudas? Respondan este correo o escríbannos por WhatsApp al ' + WHATSAPP + '.\nSi no quieren más invitaciones, respóndannos «No, gracias».';
}
return { ASUNTO, html, texto };
};
