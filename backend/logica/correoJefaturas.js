'use strict';

/**
 * correoJefaturas.js — la visual de los correos de Cumplimiento de jefaturas
 * (2026-12-23, pedido del dueño: «mejorar considerablemente la visual»).
 *
 *  - htmlPersona: el recordatorio de las 09:00 y las 16:00 de cada jefatura;
 *  - htmlDirector: el mismo día, todas las jefaturas en un solo correo;
 *  - htmlAviso: los demás avisos del módulo (tareas nuevas, derivadas, sin
 *    fecha, falta la prueba, resumen de los viernes, el mes no cuadra).
 *
 * Tablas y estilos en línea, sin imágenes: se ve igual con las imágenes
 * apagadas y en Outlook. Colores del módulo (cumplimiento-jefaturas-v2.css):
 * petróleo para la marca; rojo, ámbar y verde solo para el estado.
 */

const F = "'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const C = {
  tinta: '#14232B', texto: '#3B4B53', tenue: '#5F6E75', linea: '#DFE6E8', fondo: '#EDF1F2', suave: '#F6F8F9',
  pet: '#0B6478', petOsc: '#084C5B', petClaro: '#BFDDE4',
  mal: '#B4232C', malSua: '#FBE9EA', hoy: '#C2410C', hoySua: '#FFEDE0', ojo: '#8A5200', ojoSua: '#FFF3DC', ok: '#1E7F4F', okSua: '#E5F4EC', oro: '#F2B01E', petSua: '#E6F1F3'
};
const TIPOS = {
  cerradas: { titulo: 'Cerraste hoy', uno: 'Cerraste hoy', nota: '¡Bien! Ya no hay nada más que hacer con esto.', color: C.ok, suave: C.okSua, corto: 'Cerrada hoy' },
  ayer: { titulo: 'Vencidas sin cerrar', uno: 'Vencida sin cerrar', nota: 'Resta puntaje hasta que se cierre.', color: C.mal, suave: C.malSua, corto: 'Vencida' },
  hoy: { titulo: 'Vencen hoy', uno: 'Vence hoy', nota: 'Aún estás a tiempo de cerrar o pedir más plazo.', color: C.hoy, suave: C.hoySua, corto: 'Vence hoy' },
  en2: { titulo: 'Vencen en los próximos días', uno: 'Vence en los próximos días', nota: 'Si no alcanzas, pide más plazo antes del vencimiento.', color: C.ojo, suave: C.ojoSua, corto: 'Próxima' }
};
const ORDEN = ['ayer', 'hoy', 'en2'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const esc = (v) => String(v === undefined || v === null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
function fechaTxt(dia) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia || ''))) return 'Sin fecha';
  return DIAS[new Date(dia + 'T00:00:00Z').getUTCDay()] + ' ' + Number(dia.slice(8, 10)) + ' de ' + MESES[Number(dia.slice(5, 7)) - 1];
}
const mesTxt = (dia) => MESES[Number(String(dia).slice(5, 7)) - 1] || '';
function enlace(vista) {
  return (process.env.PORTAL_URL || 'https://sigso.ctrly.cl/plataforma.html').replace(/#.*$/, '') + '#/cumplimiento_jefaturas' + (vista ? '/' + vista : '');
}
const tabla = (dentro, estilo, extra) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"' + (extra || '') + ' style="border-collapse:separate;' + (estilo || '') + '">' + dentro + '</table>';
const fila = (dentro, estilo) => '<tr><td class="px" style="padding:0 32px;' + (estilo || '') + '">' + dentro + '</td></tr>';

/** Asunto corto: lo más urgente primero. n = { ayer, hoy, en2 }. */
function resumenTxt(n) {
  const p = [];
  if (n.ayer) p.push(plural(n.ayer, 'vencida', 'vencidas'));
  if (n.hoy) p.push(n.hoy === 1 ? '1 vence hoy' : n.hoy + ' vencen hoy');
  if (n.en2) p.push(n.en2 === 1 ? '1 vence pronto' : n.en2 + ' vencen pronto');
  return p.join(' · ');
}

// ---------------------------------------------------------------- armazón
function marco_({ previa, fecha, titulo, bajada, cuerpo, boton, pie, fiesta }) {
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>' + esc(titulo) + '</title>' +
    '<style>@media only screen and (max-width:520px){.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:24px!important}.pct{font-size:52px!important}.marco{padding:0!important}}</style></head>' +
    '<body style="margin:0;padding:0;background:' + C.fondo + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">' + esc(previa) + '</div>' +
    tabla('<tr><td class="marco" align="center" style="padding:28px 12px;">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;">' +
      (fiesta ? cinta_() : '') +
      // Encabezado
      '<tr><td class="px" bgcolor="' + C.petOsc + '" style="padding:26px 32px 28px;background:' + C.petOsc + ';">' +
        tabla('<tr><td style="font:700 14px/1.4 ' + F + ';color:#ffffff;">SIGSO <span style="font-weight:400;color:' + C.petClaro + ';">Cumplimiento de jefaturas</span></td>' +
          '<td align="right" style="font:400 13px/1.4 ' + F + ';color:' + C.petClaro + ';white-space:nowrap;">' + esc(fecha) + '</td></tr>') +
        '<h1 class="h1" style="margin:22px 0 0;font:700 28px/1.22 ' + F + ';color:#ffffff;">' + esc(titulo) + '</h1>' +
        (bajada ? '<p style="margin:10px 0 0;font:400 15px/1.5 ' + F + ';color:' + C.petClaro + ';">' + esc(bajada) + '</p>' : '') +
      '</td></tr>' + cuerpo +
      // Botón
      fila(boton_(boton), 'padding-top:28px;padding-bottom:32px;') +
      '<tr><td class="px" bgcolor="' + C.suave + '" style="padding:18px 32px 22px;background:' + C.suave + ';border-top:1px solid ' + C.linea + ';font:400 13px/1.55 ' + F + ';color:' + C.tenue + ';">' + esc(pie) +
        '<br>Mensaje automático de SIGSO: no respondas a este correo.</td></tr>' +
      '</table></td></tr>', 'background:' + C.fondo + ';', ' bgcolor="' + C.fondo + '"') + '</body></html>';
}

// ---------------------------------------------------------------- piezas
function boton_(b) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="' + C.pet + '" style="background:' + C.pet + ';border-radius:6px;">' +
    '<a href="' + esc(b.url) + '" target="_blank" style="display:inline-block;padding:14px 26px;font:700 16px/1.2 ' + F + ';color:#ffffff;text-decoration:none;">' + esc(b.texto) + '</a></td></tr></table>';
}
function colorPct_(semaforo) { return semaforo === 'verde' ? C.ok : semaforo === 'amarillo' ? C.ojo : semaforo === 'rojo' ? C.mal : C.tenue; }
function barra_(pct, color, alto) {
  const h = alto || 8;
  const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const celda = (w, c) => (w ? '<td width="' + w + '%" height="' + h + '" bgcolor="' + c + '" style="width:' + w + '%;height:' + h + 'px;background:' + c + ';font-size:0;line-height:0;">&nbsp;</td>' : '');
  return tabla('<tr>' + celda(p, color) + celda(100 - p, C.linea) + '</tr>');
}
function pctTxt_(p) { return p === null || p === undefined || p === '' ? '—' : String(p).replace('.', ',') + ' %'; }

/** Gráfico apilado: de qué está hecho el mes. mes = { pct, semaforo, a_tiempo, con_atraso, atrasadas, pendientes, total }. */
function composicion_(mes) {
  const partes = [[mes.a_tiempo, C.ok, 'a tiempo'], [mes.con_atraso, C.oro, 'con atraso'], [mes.atrasadas, C.mal, 'vencidas'], [mes.pendientes, '#A9BBC1', 'por cerrar']].filter((x) => x[0]);
  const total = partes.reduce((n, x) => n + x[0], 0);
  if (!total) return '';
  return tabla('<tr>' + partes.map((x) => '<td width="' + Math.round(x[0] * 100 / total) + '%" height="22" bgcolor="' + x[1] + '" style="height:22px;background:' + x[1] + ';border-right:2px solid #ffffff;font-size:0;line-height:0;">&nbsp;</td>').join('') + '</tr>') +
    '<div style="padding-top:9px;font:400 14px/1.8 ' + F + ';color:' + C.texto + ';">' + partes.map((x) => '<span style="white-space:nowrap;"><span style="color:' + x[1] + ';">&#9632;</span> <b>' + x[0] + '</b> ' + x[2] + '</span>').join(' &nbsp; ') + '</div>';
}
/** «Te faltan N puntos para alcanzar a X», sin nombrar nunca un último lugar. */
function carrera_(marcador, yo) {
  if (!yo || yo.lugar === null) return '';
  if (yo.lugar === 1) return marcador.some((x) => x !== yo && x.lugar === 1) ? 'Compartes el primer lugar. ¡A defenderlo!' : 'Vas en primer lugar. ¡A defenderlo!';
  const meta = marcador.filter((x) => x.pct !== null && x.pct > yo.pct).pop();
  const dif = Math.round((meta.pct - yo.pct) * 10) / 10;
  return 'Te ' + (dif === 1 ? 'falta 1 punto' : 'faltan ' + String(dif).replace('.', ',') + ' puntos') + ' para alcanzar a ' + meta.nombre + '.';
}
function bloqueMes_(mes, hoy, marcador, yo) {
  if (!mes) return '';
  const lugar = yo && yo.lugar;
  return fila(tabla('<tr><td valign="bottom"><div style="font:600 15px/1.4 ' + F + ';color:' + C.texto + ';">Tu cumplimiento de ' + mesTxt(hoy) + '</div>' +
      '<div class="pct" style="font:700 64px/1.05 ' + F + ';color:' + colorPct_(mes.semaforo) + ';white-space:nowrap;">' + pctTxt_(mes.pct) + '</div></td>' +
      (lugar ? '<td align="right" valign="bottom" width="130"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="' + (lugar === 1 ? C.oro : C.petSua) + '" style="padding:10px 18px 12px;background:' + (lugar === 1 ? C.oro : C.petSua) + ';border-radius:8px;">' +
        '<div style="font:700 32px/1.1 ' + F + ';color:' + (lugar === 1 ? C.tinta : C.petOsc) + ';">' + lugar + '.º</div><div style="font:600 13px/1.3 ' + F + ';color:' + (lugar === 1 ? C.tinta : C.petOsc) + ';white-space:nowrap;">de ' + marcador.length + ' jefaturas</div></td></tr></table></td>' : '') + '</tr>') +
    '<div style="padding-top:16px;">' + composicion_(mes) + '</div>', 'padding-top:26px;padding-bottom:22px;');
}
/** El marcador: una barra por jefatura, de mayor a menor. `yo` va destacada. */
function marcador_(marcador, { titulo, nota, yo }) {
  if (!marcador || !marcador.length) return '';
  return fila('<div style="font:700 18px/1.3 ' + F + ';color:' + C.tinta + ';">' + esc(titulo) + '</div>' +
    (nota ? '<div style="margin-top:3px;font:400 15px/1.5 ' + F + ';color:' + C.texto + ';">' + esc(nota) + '</div>' : '') + '<div style="height:10px;font-size:0;line-height:0;">&nbsp;</div>' +
    tabla(marcador.map((x) => {
      const mia = x === yo, fondo = mia ? ' bgcolor="' + C.petSua + '"' : '', st = mia ? 'background:' + C.petSua + ';' : '';
      const color = x.lugar === 1 ? C.oro : mia ? C.pet : '#7FA9B4';
      return '<tr><td' + fondo + ' width="34" align="center" style="' + st + 'padding:9px 0;font:700 15px/1.2 ' + F + ';color:' + (x.lugar ? C.tinta : C.tenue) + ';">' + (x.lugar || '—') + '</td>' +
        '<td' + fondo + ' width="33%" style="' + st + 'padding:9px 10px 9px 4px;font:' + (mia ? 700 : 400) + ' 15px/1.3 ' + F + ';color:' + C.tinta + ';">' + esc(x.nombre) + '</td>' +
        '<td' + fondo + ' style="' + st + 'padding:9px 0;">' + (x.pct === null ? '<span style="font:400 13px/1.3 ' + F + ';color:' + C.tenue + ';">Aún sin tareas medidas</span>' : barra_(x.pct, color, 18)) + '</td>' +
        '<td' + fondo + ' width="62" align="right" style="' + st + 'padding:9px 8px 9px 6px;font:700 16px/1.2 ' + F + ';color:' + C.tinta + ';white-space:nowrap;">' + (x.pct === null ? '' : pctTxt_(x.pct)) + '</td></tr>';
    }).join('')), 'padding-top:20px;padding-bottom:6px;');
}
/** Podio de las tres primeras: 2.º · 1.º · 3.º, con la altura según el puesto. */
function podio_(marcador) {
  const tres = marcador.filter((x) => x.lugar !== null).slice(0, 3);
  const estilo = [[C.oro, 128, C.tinta], ['#C3CED2', 92, C.tinta], ['#DDA57A', 68, C.tinta]];
  const col = (x) => {
    if (!x) return '';
    const [color, alto, letra] = estilo[Math.min(x.lugar, 3) - 1];
    return '<td valign="bottom" width="' + Math.floor(100 / tres.length) + '%" style="padding:0 5px;">' +
      '<div style="padding:0 0 8px;text-align:center;font:700 15px/1.3 ' + F + ';color:' + C.tinta + ';">' + esc(x.nombre) + '<div style="font:700 24px/1.25 ' + F + ';color:' + C.petOsc + ';">' + pctTxt_(x.pct) + '</div></div>' +
      tabla('<tr><td align="center" valign="top" height="' + alto + '" bgcolor="' + color + '" style="height:' + alto + 'px;padding-top:12px;background:' + color + ';border-radius:8px 8px 0 0;font:700 34px/1 ' + F + ';color:' + letra + ';">' + x.lugar + '.º</td></tr>') + '</td>';
  };
  return fila(tabla('<tr>' + col(tres[1]) + col(tres[0]) + col(tres[2]) + '</tr>'), 'padding-top:30px;border-bottom:3px solid ' + C.petOsc + ';');
}
/** Cinta de colores del encabezado de los viernes. */
function cinta_() {
  const c = [C.oro, '#F26B1D', C.pet, '#E3E9EB', C.ok];
  return '<tr><td style="font-size:0;line-height:0;">' + tabla('<tr>' + Array.from({ length: 20 }, (x, i) => '<td width="5%" height="10" bgcolor="' + c[(i * 3) % 5] + '" style="height:10px;background:' + c[(i * 3) % 5] + ';font-size:0;line-height:0;">&nbsp;</td>').join('') + '</tr>') + '</td></tr>';
}
const MAX = 10, MAX_DIR = 6; // lo que pasa de ahí se ve en SIGSO: el correo tiene que leerse rápido
const mas_ = (n, col) => (n > 0 ? '<tr><td' + (col ? ' colspan="' + col + '"' : '') + ' style="padding:12px 0;border-top:1px solid ' + C.linea + ';font:600 14px/1.4 ' + F + ';color:' + C.tenue + ';">y ' + n + ' más en SIGSO</td></tr>' : '');
function tarea_(t, tipo, conQuien) {
  return '<tr><td style="padding:14px 0;border-top:1px solid ' + C.linea + ';">' +
    '<div style="font:600 16px/1.42 ' + F + ';color:' + C.tinta + ';">' + esc(t.texto) + '</div>' +
    '<div style="margin-top:5px;font:400 13px/1.5 ' + F + ';color:' + C.tenue + ';">' +
      (conQuien && t.quien ? '<b style="color:' + C.texto + ';">' + esc(t.quien) + '</b> &nbsp;·&nbsp; ' : '') +
      '<span style="color:' + tipo.color + ';font-weight:600;">' + esc((tipo === TIPOS.cerradas && t.fecha ? 'Vencía el ' : '') + fechaTxt(t.fecha)).replace(/^./, (c) => c.toUpperCase()) + '</span> &nbsp;·&nbsp; ' + esc(t.codigo) + '</div></td></tr>';
}
function seccion_(clave, tareas) {
  if (!tareas || !tareas.length) return '';
  const t = TIPOS[clave];
  return fila(tabla('<tr><td style="font:700 18px/1.3 ' + F + ';color:' + t.color + ';">' + (tareas.length === 1 ? t.uno : t.titulo) + '</td>' +
      '<td align="right"><span style="display:inline-block;min-width:16px;padding:3px 9px;border-radius:12px;background:' + t.suave + ';font:700 14px/1.3 ' + F + ';color:' + t.color + ';text-align:center;">' + tareas.length + '</span></td></tr>') +
    '<div style="margin:3px 0 12px;font:400 14px/1.5 ' + F + ';color:' + C.tenue + ';">' + t.nota + '</div>' +
    tabla(tareas.slice(0, MAX).map((x) => tarea_(x, t, true)).join('') + mas_(tareas.length - MAX)), 'padding-top:26px;');
}
function ayuda_() {
  return fila(tabla('<tr><td bgcolor="' + C.suave + '" style="padding:16px 18px;background:' + C.suave + ';font:400 14px/1.6 ' + F + ';color:' + C.texto + ';">' +
    '<b style="color:' + C.tinta + ';">Para cerrar una tarea</b>, cuenta qué hiciste y deja la prueba: un enlace, una foto o un archivo. ' +
    'El plazo solo se puede ampliar antes de que venza.</td></tr>'), 'padding-top:22px;');
}

/** El incentivo: adónde llega su % si cierra hoy estas tareas. meta = { pct, tareas, lugar }. */
function meta_(meta, mes, yo) {
  if (!meta || !mes) return '';
  const una = meta.tareas === 1;
  const linea = (t, pct, color) => '<tr><td width="34%" style="padding:5px 10px 5px 0;font:600 14px/1.3 ' + F + ';color:' + C.tinta + ';">' + t + '</td><td style="padding:5px 0;">' + barra_(pct, color, 16) + '</td>' +
    '<td width="62" align="right" style="padding:5px 0 5px 6px;font:700 16px/1.2 ' + F + ';color:' + C.tinta + ';white-space:nowrap;">' + pctTxt_(pct) + '</td></tr>';
  const sube = yo && yo.lugar && meta.lugar < yo.lugar ? ' y pasas al ' + meta.lugar + '.º lugar' : '';
  return fila(tabla('<tr><td bgcolor="#FFF6DF" style="padding:18px 20px;background:#FFF6DF;">' +
    '<div style="margin-bottom:10px;font:700 18px/1.35 ' + F + ';color:' + C.tinta + ';">Cierra hoy ' + (una ? 'tu tarea' : 'tus ' + meta.tareas + ' tareas') + ' de este correo: subes a ' + pctTxt_(meta.pct) + sube + '</div>' +
    tabla(linea('Hoy', mes.pct, '#7FA9B4') + linea(una ? 'Si la cierras' : 'Si las cierras', meta.pct, C.ok)) + '<div style="height:14px;font-size:0;line-height:0;">&nbsp;</div>' + boton_({ texto: una ? 'Cerrar mi tarea' : 'Cerrar mis tareas', url: enlace('mias') }) + '</td></tr>'), 'padding-top:4px;');
}

// ---------------------------------------------------------------- correos
function asuntoPersona(p, tarde) {
  const n = { ayer: p.ayer.length, hoy: p.hoy.length, en2: p.en2.length };
  const resta = resumenTxt(n);
  if (tarde && p.cerradas.length) return 'SIGSO — Hoy cerraste ' + plural(p.cerradas.length, 'tarea', 'tareas') + (resta ? ' · ' + resta : ' · estás al día');
  if (!resta) return 'SIGSO — Estás al día: nada vencido ni por vencer';
  return 'SIGSO — ' + (tarde ? 'Aún puedes cerrar hoy: ' : 'Tus tareas de hoy: ') + resta;
}
/** Recordatorio de una jefatura. p = { ayer, hoy, en2, cerradas } con { codigo, texto, fecha, quien }. */
function htmlPersona({ nombre, hoy, p, mes, marcador, yo, meta, tarde }) {
  const n = { ayer: p.ayer.length, hoy: p.hoy.length, en2: p.en2.length };
  const cerradas = tarde ? (p.cerradas || []) : [];
  const primer = String(nombre || '').split(' ')[0];
  const urgente = n.ayer + n.hoy, hay = urgente + n.en2;
  const que = cerradas.length ? 'hoy cerraste ' + plural(cerradas.length, 'tarea', 'tareas') + (urgente ? ' y ' + (urgente === 1 ? 'te queda 1' : 'te quedan ' + urgente) : '. ¡Bien hecho!')
    : tarde && urgente ? 'aún puedes cerrar ' + plural(urgente, 'tarea', 'tareas') + ' hoy'
      : n.ayer ? 'tienes ' + plural(n.ayer, 'tarea vencida', 'tareas vencidas') + (n.hoy ? ' y ' + (n.hoy === 1 ? '1 que vence hoy' : n.hoy + ' que vencen hoy') : '')
        : n.hoy ? 'tienes ' + plural(n.hoy, 'tarea que vence hoy', 'tareas que vencen hoy')
          : n.en2 ? 'tienes ' + plural(n.en2, 'tarea que vence', 'tareas que vencen') + ' en los próximos días'
            : 'estás al día';
  return marco_({
    previa: ORDEN.reduce((l, k) => l.concat(p[k]), []).map((t) => t.texto).join(' · ').slice(0, 140) || 'Nada vencido ni por vencer en los próximos días.',
    fecha: fechaTxt(hoy), titulo: primer ? primer + ', ' + que : que.replace(/^./, (c) => c.toUpperCase()),
    bajada: hay ? '' : 'No tienes tareas vencidas ni por vencer en los próximos días.',
    cuerpo: bloqueMes_(mes, hoy, marcador, yo) + meta_(meta, mes, yo) + seccion_('cerradas', cerradas) + ORDEN.map((k) => seccion_(k, p[k])).join('') + (hay ? ayuda_() : '') +
      marcador_(marcador, { titulo: 'Así va la carrera de ' + mesTxt(hoy), nota: carrera_(marcador, yo), yo }),
    boton: { texto: 'Abrir mis tareas', url: enlace('mias') },
    pie: 'Lo recibes porque eres jefatura en Cumplimiento. Sale de lunes a viernes a las 9:00 y a las 16:00, menos los feriados.'
  });
}

/** Todas las jefaturas del día. personas = [{ nombre, area, mes, p }]. */
function htmlDirector({ hoy, personas, marcador, tarde }) {
  const VER = (tarde ? ['cerradas'] : []).concat(ORDEN);
  const suma = (k) => personas.reduce((s, x) => s + x.p[k].length, 0);
  const n = { ayer: suma('ayer'), hoy: suma('hoy'), en2: suma('en2') };
  const cerradas = tarde ? suma('cerradas') : 0, resta = resumenTxt(n).replace(/ · /g, ', ');
  const con = personas.filter((x) => VER.some((k) => x.p[k].length));
  const num = (v, t) => '<td align="center" width="' + (tarde ? 16 : 19) + '%" style="padding:13px 2px;border-top:1px solid ' + C.linea + ';font:' + (v ? 700 : 400) + ' 16px/1.3 ' + F + ';color:' + (v ? t.color : '#98A4A9') + ';">' + v + '</td>';
  const th = (t, a) => '<td align="' + a + '" valign="bottom" style="padding:0 ' + (a === 'right' ? '6px' : '0') + ' 8px 0;font:600 12px/1.3 ' + F + ';color:' + C.tenue + ';">' + t + '</td>';
  const resumen = !con.length ? '' : fila('<div style="margin-bottom:14px;font:700 18px/1.3 ' + F + ';color:' + C.tinta + ';">' + (tarde ? 'Cómo va cada jefatura' : 'Qué vence en cada jefatura') + '</div>' +
    tabla('<tr>' + th('Jefatura', 'left') + VER.map((k) => th({ cerradas: 'Cerradas hoy', ayer: 'Vencidas', hoy: 'Vencen hoy', en2: 'Próximas' }[k], 'center')).join('') + '</tr>' +
      con.map((x) => '<tr><td style="padding:13px 8px 13px 0;border-top:1px solid ' + C.linea + ';font:600 15px/1.3 ' + F + ';color:' + C.tinta + ';">' + esc(x.nombre) +
        (x.area ? '<div style="font:400 13px/1.4 ' + F + ';color:' + C.tenue + ';">' + esc(x.area) + '</div>' : '') + '</td>' +
        VER.map((k) => num(x.p[k].length, TIPOS[k])).join('') + '</tr>').join('')),
  'padding-top:26px;');
  const detalle = con.map((x) => fila('<div style="padding-bottom:10px;font:700 18px/1.3 ' + F + ';color:' + C.petOsc + ';">' + esc(x.nombre) + '</div>' +
    tabla(VER.map((k) => x.p[k].slice(0, MAX_DIR).map((t) => '<tr><td width="96" valign="top" style="width:96px;padding:13px 10px 13px 0;border-top:1px solid ' + C.linea + ';font:700 13px/1.6 ' + F + ';color:' + TIPOS[k].color + ';">' + TIPOS[k].corto + '</td>' +
      '<td valign="top" style="padding:12px 0;border-top:1px solid ' + C.linea + ';font:400 15px/1.45 ' + F + ';color:' + C.tinta + ';">' + esc(t.texto) +
      '<div style="margin-top:3px;font:400 13px/1.4 ' + F + ';color:' + C.tenue + ';">' + (t.quien ? esc(t.quien) + ' &nbsp;·&nbsp; ' : '') + esc(t.codigo) + '</div></td></tr>').join('') + (x.p[k].length > MAX_DIR ? mas_(x.p[k].length - MAX_DIR, 2).replace(' más en SIGSO', (k === 'cerradas' ? ' cerradas' : k === 'ayer' ? ' vencidas' : '') + ' más en SIGSO') : '')).join('')), 'padding-top:30px;')).join('');
  return marco_({
    previa: con.map((x) => x.nombre + ': ' + resumenTxt({ ayer: x.p.ayer.length, hoy: x.p.hoy.length, en2: x.p.en2.length })).join(' | ').slice(0, 160),
    fecha: fechaTxt(hoy),
    titulo: tarde ? (cerradas ? 'Hoy las jefaturas cerraron ' + plural(cerradas, 'tarea', 'tareas') : 'Hoy aún no se cierran tareas')
      : con.length ? plural(con.length, 'jefatura tiene', 'jefaturas tienen') + ' tareas que mirar hoy' : 'Las jefaturas están al día',
    bajada: resta ? (tarde ? 'Por cerrar: ' : '') + resta + '.' : 'No hay tareas vencidas ni por vencer en los próximos días.',
    cuerpo: marcador_(marcador, { titulo: 'Cumplimiento de ' + mesTxt(hoy) }) + resumen + detalle, boton: { texto: 'Ver el resumen completo', url: enlace('resumen') },
    pie: 'Resumen para la Dirección. Cada jefatura recibe su propio correo con sus tareas. Sale de lunes a viernes a las 9:00 y a las 16:00, menos los feriados.'
  });
}

/**
 * Cierre de la semana (viernes 16:00): felicitaciones, podio y marcador.
 * yo = la jefatura que lo recibe; sin yo, es la versión del Director.
 * marcador = [{ nombre, pct, lugar, semana: { cerradas, a_tiempo }, atrasadas }].
 */
function reconocimientos(marcador) {
  const max = Math.max(0, ...marcador.map((x) => x.semana.cerradas));
  const nombres = (l) => l.map((x) => x.nombre).join(', ').replace(/, ([^,]*)$/, ' y $1');
  const lista = [];
  const mas = marcador.filter((x) => max && x.semana.cerradas === max);
  if (mas.length) lista.push(['Más tareas cerradas', nombres(mas), plural(max, 'tarea', 'tareas') + ' esta semana']);
  const limpias = marcador.filter((x) => x.semana.cerradas && x.semana.a_tiempo === x.semana.cerradas && !x.atrasadas);
  if (limpias.length) lista.push(['Todo a tiempo', limpias.length === marcador.length && limpias.length > 2 ? 'Todas las jefaturas' : nombres(limpias), 'Cerraron la semana sin atrasos']);
  return lista;
}
function tituloViernes(yo) {
  if (!yo) return 'Así cerró la semana de las jefaturas';
  const n = String(yo.nombre).split(' ')[0];
  if (yo.lugar === 1) return '¡Felicitaciones, ' + n + '! Vas en primer lugar';
  if (yo.lugar && yo.lugar <= 3) return '¡Felicitaciones, ' + n + '! Estás en el podio';
  if (yo.semana.cerradas) return '¡Buen trabajo, ' + n + '! Cerraste ' + plural(yo.semana.cerradas, 'tarea', 'tareas') + ' esta semana';
  return n + ', así cerró la semana';
}
function htmlViernes({ hoy, marcador, yo, venceHoy }) {
  const total = marcador.reduce((n, x) => n + x.semana.cerradas, 0);
  const premios = reconocimientos(marcador);
  const bajada = total ? 'Entre todas las jefaturas ' + (total === 1 ? 'se cerró 1 tarea' : 'se cerraron ' + total + ' tareas') + ' esta semana.' : 'La próxima semana hay una nueva oportunidad de subir en el marcador.';
  const reconoc = premios.length ? fila('<div style="margin-bottom:12px;font:700 18px/1.3 ' + F + ';color:' + C.tinta + ';">Reconocimientos de la semana</div>' +
    tabla(premios.map((x) => '<tr><td bgcolor="#FFF6DF" style="padding:14px 18px;background:#FFF6DF;border-bottom:6px solid #ffffff;"><div style="font:600 14px/1.4 ' + F + ';color:' + C.ojo + ';">' + x[0] + '</div>' +
      '<div style="font:700 18px/1.35 ' + F + ';color:' + C.tinta + ';">' + esc(x[1]) + '</div><div style="font:400 14px/1.45 ' + F + ';color:' + C.texto + ';">' + x[2] + '</div></td></tr>').join('')), 'padding-top:26px;') : '';
  return marco_({ previa: marcador.filter((x) => x.lugar).slice(0, 3).map((x) => x.lugar + '.º ' + x.nombre + ' ' + pctTxt_(x.pct)).join(' · '),
    fecha: fechaTxt(hoy), titulo: tituloViernes(yo), bajada, fiesta: true,
    cuerpo: podio_(marcador) + reconoc + seccion_('hoy', venceHoy) + marcador_(marcador, { titulo: 'Marcador de ' + mesTxt(hoy), nota: carrera_(marcador, yo), yo }),
    boton: yo ? { texto: 'Abrir mis tareas', url: enlace('mias') } : { texto: 'Ver el resumen completo', url: enlace('resumen') },
    pie: 'Sale el último día hábil de la semana a las 16:00, para las jefaturas y el Director. El marcador muestra el % de cada jefatura, no sus tareas.' });
}

/** Los demás avisos: el mismo texto de siempre, con la visual nueva. */
function htmlAviso({ asunto, cuerpo, hoy }) {
  const titulo = String(asunto || '').replace(/^(SIGSO|Cumplimiento)\s*[—:-]\s*/, '');
  let texto = String(cuerpo || '');
  texto = texto.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (x) => fechaTxt(x));
  const saludo = /^Hola [^\n]+,\n+/.exec(texto);
  if (saludo) texto = texto.slice(saludo[0].length);
  const bloques = texto.trim().replace(/\n+Entra a SIGSO >[^\n]*$/, '').split(/\n{2,}/).map((b) => {
    const lineas = b.split('\n');
    const items = [], antes = [];
    lineas.forEach((l) => {
      if (/^- /.test(l)) items.push(l.slice(2));
      else if (items.length && /^\s+/.test(l)) items[items.length - 1] += '\n' + l.trim();
      else antes.push(l);
    });
    const parr = antes.length ? '<p style="margin:0' + (items.length ? ' 0 10px' : '') + ';font:400 15px/1.6 ' + F + ';color:' + C.texto + ';">' + antes.map(esc).join('<br>') + '</p>' : '';
    return fila(parr + (items.length ? tabla(items.map((it) => {
      const m = /^(CMP-\d{4}-\d+) — ([\s\S]*)$/.exec(it);
      const partes = (m ? m[2] : it).split('\n');
      return '<tr><td style="padding:13px 0;border-top:1px solid ' + C.linea + ';font:600 15px/1.45 ' + F + ';color:' + C.tinta + ';">' + esc(partes[0]) +
        partes.slice(1).map((x) => '<div style="margin-top:4px;font:400 14px/1.5 ' + F + ';color:' + C.texto + ';">' + esc(x) + '</div>').join('') +
        (m ? '<div style="margin-top:4px;font:400 13px/1.4 ' + F + ';color:' + C.tenue + ';">' + m[1] + '</div>' : '') + '</td></tr>';
    }).join('')) : ''), 'padding-top:22px;');
  }).join('');
  return marco_({ previa: texto.replace(/\s+/g, ' ').slice(0, 140), fecha: fechaTxt(hoy), titulo, cuerpo: bloques,
    boton: { texto: 'Abrir Cumplimiento', url: enlace('') }, pie: 'Aviso de Cumplimiento de jefaturas.' });
}

module.exports = { asuntoPersona, htmlPersona, htmlDirector, htmlViernes, tituloViernes, reconocimientos, htmlAviso, resumenTxt, fechaTxt, enlace };
