'use strict';

/**
 * robotBci.js — robot que trae las cartolas del BCI Pyme (03-11-2026; «el robot que no pudimos desarrollar»).
 *
 * Hace lo mismo que hoy hace Bárbara a mano, en el PC de la oficina (con el agente del robot TGR):
 *   Banco en Línea Pyme › Cuentas › Cartola Histórica › flecha de la cartola › Exportar › Descargar Excel
 * y devuelve los Excel a SIGSO, donde entran por Finanzas › Subir archivos con su lector de siempre (revisar antes de
 * importar). El robot NO importa nada, NO lee los movimientos y NUNCA entra a transferir ni a pagar: solo Cuentas.
 *
 * Dos formas de entrar:
 *  - con la clave que la persona escribe EN ESE MOMENTO en SIGSO (como la Clave Tributaria del robot TGR): se escribe
 *    en el formulario del banco y se suelta; nunca va a un log ni a la base;
 *  - sin clave («asistido»): el robot abre el banco y espera hasta 4 minutos a que alguien entre a mano en la ventana
 *    del PC de la oficina. Así la clave no pasa por SIGSO.
 *
 * Reglas (para no bloquear la cuenta del banco):
 *  - un intento de ingreso; si el banco no acepta, se detiene y lo dice (el BCI bloquea la clave tras varios intentos);
 *  - si aparece un CAPTCHA o un aviso que no conoce, se detiene;
 *  - el navegador se ve (no se disfraza ni se esconde) y se cierra al terminar, cerrando antes la sesión del banco;
 *  - el diagnóstico de una detención lleva solo la dirección y los nombres de botones y títulos: nada de montos.
 *
 * Ruta revisada el 03-11-2026 con capturas de Bárbara (BCI Pyme): menú lateral Inicio / Mis Ventas / Cuentas ›
 * (Resumen de Cuenta, Mis Movimientos, Cartola Histórica). La cartola histórica es una tabla «Mes · Fecha · Nº de
 * cartola · Ver Cartola» (dos cartolas al mes, aprox.); la flecha abre «Detalle Cartola Histórica» con «Exportar ▲» ›
 * «Imprimir Pantalla» / «Descargar Excel». Todo lo que depende de la página está en RECETA: si el BCI cambia algo, se
 * ajusta ahí. Los tests la reemplazan por un sitio de prueba local.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const PdfChromium = require('./pdfChromium');

const RECETA = {
  inicio: 'https://www.bci.cl/corporativo/banco-en-linea/pyme',
  rechazarCookies: '#onetrust-reject-all-handler',      // la opción que no comparte datos
  rut: '#rut_aux',                                       // el banco le pone puntos y guion solo
  clave: '#clave',
  ingresar: '^ingresar$',
  // 09-12-2026, recorrido real: el tablero nuevo («Resumen de tu negocio», dentro del recuadro oss.bci.cl) ya no muestra
  // el menú Cuentas; trae accesos directos cuyo texto incluye el ícono de flecha («Cartola Histórica arrow_forward»).
  // Se acepta ese ícono al final (solo íconos de flecha: «Transferir arrow_forward» nunca calza).
  menuCuentas: '^cuentas(\\s+(arrow_forward(_ios)?|chevron_right|navigate_next|keyboard_arrow_(right|down)|expand_more|›|>))?$',
  menuCartola: '^cartola hist[oó]rica(\\s+(arrow_forward(_ios)?|chevron_right|navigate_next|keyboard_arrow_right|›|>))?$',
  detalle: 'cartola de cuenta corriente|detalle cartola',
  exportar: '^exportar',
  descargarExcel: '^descargar excel$',
  salir: '^(salir|cerrar sesi[oó]n)$',
  // Respuesta del banco cuando no acepta el ingreso (03-11-2026: www.bci.cl/pyme/clave-invalida, «Autentificación
  // incorrecta · Reintentar»). Se reconoce por la dirección o por el título, y se detiene AL TIRO, sin reintentar.
  rechazoRuta: 'clave-invalida|clave-bloqueada|bloqueo|error-autenti',
  rechazoTexto: '^(autentificaci[oó]n incorrecta|autenticaci[oó]n incorrecta|clave (bloqueada|incorrecta|inv[aá]lida)|usuario bloqueado)',
  // Tras un ingreso correcto el BCI ofrece registrar el navegador (03-11-2026: login.bci.cl/.../dispositivo-confianza,
  // «Registra tu Dispositivo de confianza · Omitir · Ir a registrar»). El robot SIEMPRE omite: el navegador del robot
  // no queda como dispositivo de confianza de nadie.
  dispositivoTitulo: 'dispositivo de confianza',
  omitir: '^omitir$',
  // Si el usuario del banco tiene varias empresas, el BCI pregunta con cuál entrar (03-11-2026: bel.bci.cl/
  // LoginJSFGenerico, «Convenios Relacionados al Usuario», tabla Convenio · Rol · Rut · Razón Social).
  conveniosTitulo: 'convenios relacionados',
  continuar: '^(continuar|aceptar|ingresar|seleccionar|entrar)$',
  // Páginas que todavía son parte del ingreso (después de ellas viene el portal). Fuera de estas y con la página quieta
  // `quietoMs`, el robot da por hecho que entró y busca el menú (y si no lo encuentra, dice dónde quedó).
  rutasIngreso: 'bci\\.cl/corporativo/banco-en-linea|login\\.bci\\.cl|loginjsf|clave-invalida|dispositivo-confianza',
  quietoMs: 20 * 1000,
  abrirMenu: '^(men[uú]|☰|≡)$',                          // menú plegado (ventana angosta)
  esperaMs: 45 * 1000,
  // Desde «Ingresar» hasta ver Cuentas: incluye «dispositivo de confianza» y «Convenios» (más lento que una página).
  entradaMs: 2 * 60 * 1000,
  ingresoManualMs: 4 * 60 * 1000,
  descargaMs: 60 * 1000,
  // Documentos que completan la cartola (10-12-2026; Finanzas los lee con finanzasDocBanco.js). El tablero real del
  // 09-12-2026 tiene el acceso «Consulta de Transferencias arrow_forward» (al lado de «Transferir», que NUNCA calza:
  // todas van ancladas). El historial de pagos de cuentas no se ha visto todavía: se busca por menú y se anota lo que hay.
  consultaTransferencias: '^consulta de transferencias(\\s+(arrow_forward(_ios)?|chevron_right|navigate_next|keyboard_arrow_right|›|>))?$',
  menuTransferencias: '^transferencias(\\s+(expand_more|keyboard_arrow_(right|down)|chevron_right|›|>))?$',
  recibidas: '^(transferencias\\s+)?recibidas$',
  menuPagos: '^pagos(\\s+(expand_more|keyboard_arrow_(right|down)|chevron_right|›|>))?$',
  historialPagos: '^(historial de pagos( de cuentas)?|pagos realizados|consulta de pagos|mis pagos|historial)(\\s+(arrow_forward(_ios)?|chevron_right|navigate_next|›|>))?$',
  menuInicio: '^(inicio|home)$',
  exportarDoc: '^(exportar|descargar|exportar a excel|descargar excel|excel)(\\s+(expand_more|expand_less|keyboard_arrow_(down|up)|file_download|download|▲|▼))?$',
  excelDoc: '^(descargar excel|exportar a excel|excel|descargar en excel)$',
  extrasMs: 2 * 60 * 1000,
  clicMs: 12 * 1000                                      // plazo de un clic (antes quedaba colgado hasta 90 s)
};
const PASO_MS = 700;
const MAX_CARTOLAS = 6;                    // por mes
const MAX_MESES = 12;                      // por pedido (una sola entrada al banco)
const MAX_BYTES = 3 * 1024 * 1024;

class Detencion extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}
const espera_ = (ms) => new Promise((r) => setTimeout(r, ms));

/** RUT como se teclea en el formulario del BCI: solo cuerpo y dígito verificador (el banco pone puntos y guion). */
function rutTeclas_(rut) {
  const s = String(rut || '').replace(/[.\s-]/g, '').toUpperCase();
  return /^\d{7,8}[\dK]$/.test(s) ? s : '';
}
/** 781943940 → 78.194.394-0 (para los mensajes). */
function rutLegible_(r) {
  const s = String(r || '');
  return s.length < 2 ? s : s.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + s.slice(-1);
}
function host_(url) { try { return new URL(url).hostname; } catch (e) { return ''; } }
function ruta_(url) { try { const u = new URL(url); return u.hostname + u.pathname; } catch (e) { return ''; } }

/** Espera hasta que `prueba()` devuelva algo distinto de null/false. */
async function hasta_(prueba, ms, queEspero) {
  const fin = Date.now() + ms;
  for (;;) {
    let r = null;
    try { r = await prueba(); } catch (e) {
      // Mientras la página navega, leerla falla («contexto destruido»): se sigue esperando.
      if (e instanceof Detencion) throw e;
    }
    if (r) return r;
    if (Date.now() > fin) throw new Detencion('SIN_RESPUESTA', 'El banco no respondió a tiempo (' + queEspero + ').');
    await espera_(PASO_MS);
  }
}

// --- dentro de la página (se ejecuta en el navegador) ----------------------------------------
// OJO (04-11-2026, revisión a fondo): las páginas nuevas del banco pueden armar su contenido con «componentes»
// (shadow DOM), donde document.querySelectorAll NO entra: el robot no veía «Cuentas» aunque estuviera en pantalla.
// Por eso cada función de página busca con `todos` (documento + cada shadow root abierto). Va repetido en cada una
// porque cada función viaja sola al navegador.
/** El elemento visible más chico cuyo texto calza con la expresión (un botón, un enlace o una opción del menú). */
function buscarTexto_(fuente) {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  const re = new RegExp(fuente, 'i');
  const vis = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const st = getComputedStyle(n);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const l = todos('a,button,[role=button],[role=menuitem],[role=tab],[role=link],li,span,div,td,p,label,h1,h2,h3,h4')
    .filter((el) => re.test(String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()) && vis(el));
  l.sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.width * x.height - y.width * y.height; });
  return l[0] || null;
}
/** Filas de la cartola histórica: las de la tabla que tienen fecha dd/mm/aaaa y número de cartola. */
function filasCartola_() {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  const out = [];
  todos('tr,[role=row]').forEach((tr) => {
    const celdas = Array.from(tr.querySelectorAll('td,[role=cell],[role=gridcell]')).map((c) => String(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim());
    if (celdas.length < 2) return;
    const f = celdas.map((c) => /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c)).find(Boolean);
    const n = celdas.find((c) => /^\d{1,5}$/.test(c));
    if (f && n) out.push({ fecha: f[3] + '-' + f[2] + '-' + f[1], numero: n });
  });
  return out;
}
/**
 * El botón «página siguiente» de la lista de cartolas (10-12-2026: el BCI real muestra 10 por página, «« ‹ 1 de 3 › »»,
 * y enero estaba en la página 3). El paginador del BCI es un componente con sombra (shadow DOM) y sus flechas son
 * dibujos sin texto, así que se busca por POSICIÓN: el texto «de N» en pantalla y el primer elemento apretable que
 * está a su derecha en la misma línea (la «›»; la «»» viene después y nunca se toca). Sin «de N» no devuelve nada. Si el botón está deshabilitado (última página), no lo devuelve.
 * Con `describir`, en vez del botón devuelve un texto con lo que hay en esa línea (para el recorrido).
 */
function paginaSiguiente_(describir) {
  const raices = []; const w = (r) => { raices.push(r); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document);
  const todos = (s) => { const o = []; raices.forEach((r) => r.querySelectorAll(s).forEach((e) => o.push(e))); return o; };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const txt = (e) => String(e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim();
  const nombre = (e) => String(e.getAttribute('aria-label') || e.getAttribute('title') || '').trim();
  const clase = (n) => String(n.className && n.className.baseVal !== undefined ? n.className.baseVal : n.className || '');
  const padre = (n) => n.parentElement || (n.parentNode && n.parentNode.host) || null;
  const apagado = (el) => {
    for (let n = el, k = 0; n && n.nodeType === 1 && k < 3; n = padre(n), k++) {
      if (n.disabled || n.getAttribute('aria-disabled') === 'true' || n.hasAttribute('disabled') || /(^|[\s_-])(disabled?|inactive)\b|deshabilitad/i.test(clase(n))) return true;
      if (getComputedStyle(n).pointerEvents === 'none') return true;
    }
    return false;
  };
  const apretable = (e) => /^(BUTTON|A)$/.test(e.tagName) || /^(button|link)$/.test(e.getAttribute('role') || '') || e.hasAttribute('onclick') || e.hasAttribute('tabindex') || getComputedStyle(e).cursor === 'pointer';
  const arriba = (e) => { let b = e; for (let n = e, k = 0; n && n.nodeType === 1 && k < 4; n = padre(n), k++) if (/^(BUTTON|A)$/.test(n.tagName) || /^(button|link)$/.test(n.getAttribute('role') || '')) { b = n; break; } return b; };
  // 1) El «de N» de la paginación, por su texto en pantalla (también dentro de componentes).
  let ancla = null;
  for (const r of raices) {
    const tw = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) {
      const s = String(t.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (!/^(\d{1,3}\s*)?de\s*\d{1,3}$/i.test(s)) continue;
      const rg = document.createRange(); rg.selectNodeContents(t); const b = rg.getBoundingClientRect();
      if (b.width > 0 && b.height > 0) { ancla = b; break; }
    }
    if (ancla) break;
  }
  if (ancla) {
    const medio = ancla.top + ancla.height / 2;
    const fila = todos('*').filter((e) => {
      if (!vis(e)) return false;
      const b = e.getBoundingClientRect();
      return b.left >= ancla.right - 2 && b.width < 90 && b.height < 90 && Math.abs(b.top + b.height / 2 - medio) <= Math.max(16, ancla.height);
    });
    if (describir) {
      return 'junto a «de N»: ' + fila.filter((e) => apretable(e) || e.tagName === 'svg').slice(0, 8).map((e) => e.tagName.toLowerCase() + (clase(e) ? '.' + clase(e).trim().split(/\s+/).slice(0, 2).join('.') : '') +
        (nombre(e) ? ' «' + nombre(e).slice(0, 20) + '»' : '') + (txt(e) ? ' «' + txt(e).slice(0, 20) + '»' : '') + ' x' + Math.round(e.getBoundingClientRect().left) + (apagado(e) ? ' (apagado)' : '')).join(' · ');
    }
    const cand = fila.filter(apretable).map(arriba).filter((e, i, l) => l.indexOf(e) === i)
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const el = cand.find((e) => !/[uú]ltim|last|final/i.test(nombre(e)));
    return el && !apagado(el) ? el : null;
  }
  // Sin «de N» visible desde la página (componente cerrado) no se adivina por nombre: un «Siguiente» de otra parte
  // (un carrusel) no pagina la lista. Lo resuelve siguientePorChrome_.
  return describir ? 'no se vio el «de N» de la paginación' : null;
}
/** La flecha («Ver Cartola») de la fila de esa cartola. */
function flechaDe_(numero, fecha) {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  const dmy = fecha.split('-').reverse().join('/');
  const tr = todos('tr,[role=row]').find((x) => {
    const c = Array.from(x.querySelectorAll('td,[role=cell],[role=gridcell]')).map((y) => String(y.innerText || y.textContent || '').replace(/\s+/g, ' ').trim());
    return c.includes(numero) && c.includes(dmy);
  });
  if (!tr) return null;
  const l = tr.querySelectorAll('a,button,[role=button],[onclick],svg,img,i');
  if (l.length) return l[l.length - 1];
  const celdas = tr.querySelectorAll('td,[role=cell],[role=gridcell]');
  return celdas[celdas.length - 1] || tr;
}
/**
 * ¿Hay un CAPTCHA que pide algo a una persona (la casilla «No soy un robot» o el desafío de imágenes)? El reCAPTCHA
 * INVISIBLE que el BCI tiene en todas sus páginas (03-11-2026: también en /pyme/clave-invalida) no pide nada y no cuenta.
 */
function hayCaptcha_() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 30 && r.height > 30 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0'; };
  return Array.from(document.querySelectorAll('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="turnstile"],iframe[src*="challenges.cloudflare"]')).some((f) => {
    const src = String(f.getAttribute('src') || '');
    if (/size=invisible/i.test(src) || f.closest('.grecaptcha-badge')) return false;
    return vis(f);
  });
}
/** Filas de «Convenios Relacionados al Usuario»: la tabla con columnas Rut y Razón Social. RUT solo dígitos y DV. */
function convenios_() {
  const limpio = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  for (const tabla of Array.from(document.querySelectorAll('table'))) {
    // Títulos de columna: los <th>; si la tabla no los usa (JSF), la primera fila.
    let cab = Array.from(tabla.querySelectorAll('th')).map((th) => limpio(th.innerText).toLowerCase());
    if (!cab.some((c) => /^rut/.test(c))) { const f = tabla.querySelector('tr'); cab = f ? Array.from(f.children).map((c) => limpio(c.innerText).toLowerCase()) : []; }
    const iRut = cab.findIndex((c) => /^rut/.test(c)), iRazon = cab.findIndex((c) => /raz[oó]n/.test(c));
    if (iRut === -1) continue;
    const filas = Array.from(tabla.querySelectorAll('tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => limpio(td.innerText)))
      .filter((c) => c.length > iRut && /\d/.test(c[iRut]))
      .map((c) => ({ rut: c[iRut].replace(/[^0-9kK]/g, '').toUpperCase(), razon: iRazon !== -1 ? (c[iRazon] || '') : '' }));
    if (filas.length) return filas;
  }
  return [];
}
/** Lo que se aprieta para entrar con esa empresa: su enlace, botón u opción; si no hay, la celda de la razón social. */
// 03-11-2026: en el BCI real el primer clic en la fila no avanzó; no se sabe aún qué se aprieta (página JSF). Se
// prueban, de a uno por intento, los candidatos de la fila: opciones, enlaces y botones, celdas con acción, la fila.
function convenioDe_(rut, i) {
  const limpio = (t) => String(t || '').replace(/[^0-9kK]/g, '').toUpperCase();
  const tr = Array.from(document.querySelectorAll('tr')).find((x) => Array.from(x.querySelectorAll('td')).some((td) => limpio(td.innerText) === rut));
  if (!tr) return null;
  const l = [];
  const sumar = (e) => { if (e && l.indexOf(e) === -1) l.push(e); };
  // 04-11-2026, recorrido real: lo que funciona es el enlace con el número de convenio (a#conveniosForm:lista:N:linkConvenio).
  tr.querySelectorAll('a[id*="linkConvenio" i]').forEach(sumar);
  tr.querySelectorAll('input[type=radio],input[type=checkbox]').forEach(sumar);
  tr.querySelectorAll('a,button,[role=button],[role=link],[onclick]').forEach(sumar);
  if (tr.hasAttribute('onclick') || getComputedStyle(tr).cursor === 'pointer') sumar(tr);
  Array.from(tr.querySelectorAll('td')).filter((td) => getComputedStyle(td).cursor === 'pointer').forEach(sumar);
  Array.from(tr.querySelectorAll('td')).reverse().forEach(sumar); // al final, cada celda (la razón social primero)
  return l[i] || null;
}
/** Cómo es la fila de esa empresa (para ajustar el robot): solo etiquetas y tipos de acción, nunca textos ni montos. */
function filaConvenio_(rut) {
  const limpio = (t) => String(t || '').replace(/[^0-9kK]/g, '').toUpperCase();
  const tr = Array.from(document.querySelectorAll('tr')).find((x) => Array.from(x.querySelectorAll('td')).some((td) => limpio(td.innerText) === rut));
  if (!tr) return [];
  const desc = (e) => e.tagName.toLowerCase() + (e.type ? '[' + e.type + ']' : '') + (e.getAttribute('href') ? ' href=' + (/^(#|javascript)/i.test(e.getAttribute('href')) ? e.getAttribute('href').slice(0, 12) : 'url') : '') +
    (e.hasAttribute('onclick') ? ' onclick' : '') + (getComputedStyle(e).cursor === 'pointer' ? ' mano' : '');
  return ['fila: ' + desc(tr)].concat(Array.from(tr.querySelectorAll('td,a,button,input,[onclick],[role=button],[role=link],img,i,svg,span')).slice(0, 25).map(desc));
}
/** ¿La página tiene reCAPTCHA invisible? (solo para el diagnóstico: el banco evalúa el navegador sin pedir nada). */
function hayCaptchaInvisible_() {
  return !!document.querySelector('.grecaptcha-badge,iframe[src*="recaptcha"][src*="size=invisible"]');
}
function avisoVisible_() {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  return todos('[class*=error],[class*=alert],[id*=error],[role=alert],.invalid-feedback,[class*=mensaje]')
    .filter(vis).map((e) => String(e.innerText || '').trim()).filter(Boolean).join(' | ').slice(0, 200);
}

/** ¿Algún título o alerta visible dice esto? (solo títulos: un enlace «¿Clave bloqueada?» del ingreso no cuenta). */
function tituloCalza_(fuente) {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  const re = new RegExp(fuente, 'i');
  return todos('h1,h2,h3,[role=heading],[role=alert],[role=alertdialog]')
    .some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && re.test(String(e.innerText || '').replace(/\s+/g, ' ').trim()); });
}
/**
 * Los campos visibles del formulario de ingreso, para ajustar la receta: tipo, id, nombre, etiqueta, largo máximo y
 * cuántos caracteres tiene escritos. NUNCA su contenido.
 */
function camposIngreso_() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const etiqueta = (el) => {
    const l = (el.id && document.querySelector('label[for="' + el.id + '"]')) || el.closest('label');
    return String((l && l.innerText) || el.getAttribute('aria-label') || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  };
  return Array.from(document.querySelectorAll('input,select,textarea'))
    .filter((e) => !/^(hidden|submit|button|image|reset|file)$/i.test(e.type || '') && vis(e))
    .map((e) => ({ tag: e.tagName.toLowerCase(), tipo: e.type || '', id: e.id || '', nombre: e.name || '', etiqueta: etiqueta(e),
      maximo: e.maxLength > 0 ? e.maxLength : 0, escrito: String(e.value || '').length, marcado: !!e.checked }))
    .slice(0, 20);
}

// --- piezas ----------------------------------------------------------------------------------
/**
 * Recuadros que no responden (10-12-2026, BCI real: un clic cayó en la burbuja del chat del banco, que es otra página
 * dentro de la del banco; desde ahí cada búsqueda en «todos los recuadros» esperaba 90 s a ese chat y las cartolas no se
 * alcanzaban a abrir). Cada recuadro tiene 6 s para responder; uno que no responde dos veces se deja de mirar.
 */
const COLGADOS_ = new WeakMap();
async function enRecuadro_(f, p) {
  if ((COLGADOS_.get(f) || 0) >= 2) throw new Error('recuadro que no responde');
  let t;
  try {
    return await Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { COLGADOS_.set(f, (COLGADOS_.get(f) || 0) + 1); no(new Error('recuadro que no responde')); }, 6000); })]);
  } finally { clearTimeout(t); }
}
async function enAlguno_(page, fn, ...a) {
  for (const f of page.frames()) {
    try { const r = await enRecuadro_(f, f.evaluate(fn, ...a)); if (r && (!Array.isArray(r) || r.length)) return r; } catch (e) { /* recuadro que se fue o no responde */ }
  }
  return null;
}
/** El primer elemento que encuentre `buscar` (una función que corre en la página) en algún recuadro, o null. */
async function elemento_(page, buscar, ...a) {
  for (const f of page.frames()) {
    try {
      const h = await enRecuadro_(f, f.evaluateHandle(buscar, ...a));
      const el = h.asElement();
      if (el) return el;
      await h.dispose();
    } catch (e) { /* recuadro que se fue mientras se buscaba, o que no responde */ }
  }
  return null;
}
async function clic_(page, buscar, ...a) {
  const el = await elemento_(page, buscar, ...a);
  if (!el) return false;
  try {
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await el.click();
    return true;
  } catch (e) { return false; } finally { el.dispose().catch(() => null); }
}
/** Clic «desde la página» (element.click()): sirve cuando algo encima tapa el elemento o el banco escucha solo el evento. */
async function clicDirecto_(page, buscar, ...a) {
  const el = await elemento_(page, buscar, ...a);
  if (!el) return false;
  try { await el.evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.click(); }); return true; } catch (e) { return false; } finally { el.dispose().catch(() => null); }
}
const clicTexto_ = (page, fuente) => clic_(page, buscarTexto_, fuente);
async function hayTexto_(page, fuente) {
  const el = await elemento_(page, buscarTexto_, fuente);
  if (el) el.dispose().catch(() => null);
  return !!el;
}

function revisarAviso_(dialogo) {
  const t = dialogo.texto;
  if (!t) return;
  dialogo.texto = '';
  if (/incorrect|inv[aá]lid|no coincide|bloquead|intentos|no autorizad/i.test(t)) throw new Detencion('CLAVE_INVALIDA', 'El banco no aceptó el RUT o la clave: «' + t + '». No se reintentó (el BCI bloquea la clave tras varios intentos).');
  throw new Detencion('AVISO', 'El banco mostró un aviso: «' + t + '». El robot se detuvo sin reintentar.');
}

const MSJ_RECHAZO = 'El BCI respondió «Autentificación incorrecta»: no aceptó el RUT o la clave. No se reintentó (el BCI bloquea la clave tras varios intentos). Antes de volver a probar, entra una vez a mano al banco.';

/** ¿El banco ya dijo que no? (la página «clave inválida» o su título). */
async function rechazo_(page, receta) {
  if (receta.rechazoRuta && new RegExp(receta.rechazoRuta, 'i').test(ruta_(page.url()))) return true;
  return !!(receta.rechazoTexto && await enAlguno_(page, tituloCalza_, receta.rechazoTexto));
}

/** ¿Es la página «Convenios Relacionados al Usuario»? Por su texto (sea o no encabezado) y su tabla de empresas. */
async function enConvenios_(page, receta) {
  if (!((await enAlguno_(page, convenios_)) || []).length) return false;
  return !!((await enAlguno_(page, tituloCalza_, receta.conveniosTitulo)) || (await hayTexto_(page, receta.conveniosTitulo)));
}

/** ¿Ya se entró? (ya no se está en la página de ingreso y se ve el menú de Cuentas o la cartola). */
async function adentro_(page, receta, dialogo) {
  revisarAviso_(dialogo);
  // Primero el rechazo: la página «clave inválida» del BCI también trae su reCAPTCHA invisible.
  if (await rechazo_(page, receta)) throw new Detencion('CLAVE_INVALIDA', MSJ_RECHAZO);
  if (await enAlguno_(page, hayCaptcha_)) throw new Detencion('CAPTCHA', 'El banco pidió un CAPTCHA (la casilla «No soy un robot» o imágenes): el robot se detuvo. Entra a mano esta vez.');
  // «Registra tu Dispositivo de confianza»: se omite (unas pocas veces como máximo, por si pide confirmar).
  if (receta.dispositivoTitulo && await enAlguno_(page, tituloCalza_, receta.dispositivoTitulo)) {
    dialogo.omitidos = (dialogo.omitidos || 0) + 1;
    if (dialogo.omitidos > 5) throw new Detencion('PAGINA_DISTINTA', 'El banco insiste en «Registra tu Dispositivo de confianza» y el robot no pudo omitirlo. Entra a mano esta vez y elige «Omitir».');
    if (!(await clicTexto_(page, receta.omitir))) throw new Detencion('PAGINA_DISTINTA', 'El banco pidió registrar un dispositivo de confianza y no se encontró «Omitir». El robot no registra dispositivos.');
    await espera_(1500);
    return false;
  }
  // «Convenios Relacionados al Usuario»: se entra con la empresa pedida (o con la única que haya).
  // 04-11-2026, recorrido real: en el BCI ese título NO es un encabezado (h1-h3), así que el robot no reconocía la
  // página y se quedaba 2 minutos sin hacer nada. Se reconoce por la tabla de empresas (Rut · Razón Social).
  const filas = receta.conveniosTitulo ? ((await enAlguno_(page, convenios_)) || []) : [];
  if (filas.length && await enConvenios_(page, receta)) {
    const lista = filas.map((f) => (f.razon || 'sin nombre') + ' (' + rutLegible_(f.rut) + ')').join(' · ');
    const pedida = dialogo.rutEmpresa ? rutTeclas_(dialogo.rutEmpresa) : '';
    const fila = pedida ? filas.find((f) => f.rut === pedida) : (filas.length === 1 ? filas[0] : null);
    if (pedida && !fila) throw new Detencion('EMPRESA', 'Ese usuario del banco no tiene la empresa ' + rutLegible_(pedida) + '. Sus empresas son: ' + lista + '.');
    if (!fila) {
      if (dialogo.asistido) return false; // entrada a mano: la persona elige la empresa en la ventana
      throw new Detencion('EMPRESA', 'Ese usuario del banco tiene varias empresas: ' + lista + '. Escribe en «RUT de la empresa» con cuál entrar.');
    }
    // Cada intento prueba un candidato de la fila: primero con el mouse y, si no avanzó, con un clic directo.
    const n = dialogo.convenios = (dialogo.convenios || 0) + 1;
    const i = Math.floor((n - 1) / 2), directo = (n - 1) % 2 === 1;
    const sinSalida = 'No se pudo entrar con la empresa ' + rutLegible_(fila.rut) + ' en «Convenios Relacionados al Usuario» (se probaron ' + (n - 1) + ' formas). Revisa «Para ajustar el robot» y entra a mano esta vez.';
    if (n > 16) throw new Detencion('PAGINA_DISTINTA', sinSalida);
    if (dialogo.alPaso) dialogo.alPaso('Eligiendo la empresa ' + (fila.razon || rutLegible_(fila.rut)) + ' (intento ' + n + ')');
    const ok = directo ? await clicDirecto_(page, convenioDe_, fila.rut, i) : await clic_(page, convenioDe_, fila.rut, i);
    if (!ok && !(await elemento_(page, convenioDe_, fila.rut, i))) throw new Detencion('PAGINA_DISTINTA', sinSalida);
    await espera_(1200);
    await clicTexto_(page, receta.continuar); // si la elección pide confirmar
    // Se da tiempo a que el banco cambie de página antes de probar otra forma.
    await hasta_(async () => !(await enConvenios_(page, receta)), 6000, 'empresa').catch(() => null);
    return false;
  }
  if (ruta_(page.url()) === ruta_(receta.inicio)) { dialogo.fueraDesde = 0; return false; }
  if ((await hayTexto_(page, receta.menuCartola)) || (await hayTexto_(page, receta.menuCuentas))) return true;
  // 04-11-2026: antes, si después de entrar el robot no veía «Cuentas», esperaba hasta agotar el plazo y decía «el
  // banco no respondió (entrada al banco)», sin saber dónde estaba. Ahora: fuera de las páginas de ingreso y quieto un
  // rato, se da por adentro y se busca el menú (irACartolas_), que si falla dice en qué página quedó.
  if (receta.rutasIngreso && new RegExp(receta.rutasIngreso, 'i').test(ruta_(page.url()))) { dialogo.fueraDesde = 0; return false; }
  if (!dialogo.fueraDesde) dialogo.fueraDesde = Date.now();
  return Date.now() - dialogo.fueraDesde > (receta.quietoMs || 20000) ? 'sin-menu' : false;
}
/** Un botón de menú plegado («hamburguesa»): por su etiqueta accesible. */
function botonMenu_() {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  return todos('button,[role=button],a').find((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && /men[uú]|navegaci[oó]n/i.test(String(e.getAttribute('aria-label') || e.title || ''));
  }) || null;
}
/**
 * Graba los clics que se hacen en la página (de la persona en la entrada a mano, y los del robot): solo la etiqueta
 * del elemento y su texto corto, con los dígitos tapados (#). Nunca lo escrito ni montos. Sale por la consola.
 */
function grabarClics_() {
  if (window.__sigsoGrabando) return;
  window.__sigsoGrabando = true;
  document.addEventListener('click', (ev) => {
    try {
      const t = (ev.composedPath && ev.composedPath()[0]) || ev.target;
      const el = t && t.closest ? (t.closest('a,button,[role=button],[role=menuitem],[role=link],[role=tab],li,td,tr,label') || t) : t;
      if (!el || !el.tagName) return;
      const txt = /^(input|textarea|select)$/i.test(el.tagName) ? '' : String(el.innerText || el.getAttribute('aria-label') || el.title || '').replace(/\s+/g, ' ').trim().replace(/\d/g, '#').slice(0, 40);
      const raiz = el.getRootNode && el.getRootNode();
      console.debug('__sigso_clic ' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.getAttribute('role') ? '[' + el.getAttribute('role') + ']' : '') +
        (txt ? ' «' + txt + '»' : '') + (raiz && raiz !== document ? ' (dentro de un componente)' : '') + (window.top !== window ? ' (en un recuadro)' : ''));
    } catch (e) { /* grabar nunca molesta a la página */ }
  }, true);
}

/** Escribe en un campo desde cero (borra lo que hubiera, p. ej. un autocompletado). */
async function escribir_(page, selector, texto) {
  await page.click(selector, { clickCount: 3 });
  await page.$eval(selector, (e) => { e.value = ''; });
  await page.type(selector, texto, { delay: 70 });
}
/** El RUT tal como quedó en el campo, solo cuerpo y dígito (sin puntos ni guion). */
const rutEscrito_ = (v) => String(v || '').replace(/[^0-9kK]/g, '').toUpperCase();

/**
 * Muestra las ventanas de Chrome que estén ocultas (Windows). 04-11-2026, CAUSA de las fallas: el robot arranca con
 * Windows SIN ventana (wscript … , 0) y Chrome hereda ese modo: su ventana existía pero OCULTA (comprobado en el PC:
 * IsWindowVisible = False). La persona veía una ventana en blanco y no podía entrar a mano, y Chrome trata una página
 * oculta como de fondo (la frena), así que con clave el portal del banco tampoco terminaba de armarse. Se muestran con
 * ShowWindow (SW_RESTORE): solo las ventanas de ESTE Chrome (por su número de proceso). Devuelve cuántas mostró.
 */
function mostrarVentanas_(pid) {
  if (process.platform !== 'win32' || !pid) return Promise.resolve(0);
  const script = [
    'Add-Type @\'',
    'using System; using System.Runtime.InteropServices; using System.Text;',
    'public class SigsoVentanas {',
    '  public delegate bool Proc(IntPtr h, IntPtr l);',
    '  [DllImport("user32.dll")] public static extern bool EnumWindows(Proc f, IntPtr l);',
    '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
    '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);',
    '  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);',
    '  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);',
    '  public static int Mostrar(uint pid) {',
    '    int n = 0;',
    '    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p != pid || IsWindowVisible(h) || GetWindowTextLength(h) == 0) return true;',
    '      var c = new StringBuilder(64); GetClassName(h, c, 64); if (c.ToString() != "Chrome_WidgetWin_1") return true; ShowWindow(h, 9); n++; return true; }, IntPtr.Zero);',
    '    return n;',
    '  }',
    '}',
    '\'@',
    '[SigsoVentanas]::Mostrar([uint32]$env:SIGSO_CHROME_PID)'
  ].join('\n');
  return new Promise((ok) => {
    require('node:child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { env: Object.assign({}, process.env, { SIGSO_CHROME_PID: String(pid) }), timeout: 20000, windowsHide: true },
      (err, salida) => ok(err ? -1 : (Number(String(salida || '').trim()) || 0)));
  });
}

/**
 * ¿El banco abrió otra pestaña o ventana (o cerró la actual)? Se sigue a la más nueva. 04-11-2026: el robot solo
 * miraba la primera pestaña; si el portal se abre aparte, se quedaba esperando en la de ingreso hasta agotar el plazo.
 */
async function adoptar_(S) {
  const ps = await S.navegador.pages().catch(() => []);
  const abiertas = ps.filter((p) => !p.isClosed());
  let nueva = abiertas.filter((p) => p !== S.page && !S.vistas.has(p) && p.url() !== 'about:blank').pop();
  if (!nueva && (S.page.isClosed() || abiertas.indexOf(S.page) === -1)) nueva = abiertas.filter((p) => p.url() !== 'about:blank').pop();
  if (!nueva) return false;
  S.vistas.add(nueva);
  await S.preparar(nueva);
  S.page = nueva;
  try { await nueva.bringToFront(); } catch (e) { /* */ }
  S.registro('el banco siguió en otra pestaña: ' + ruta_(nueva.url()));
  await S.mostrar();
  return true;
}

/**
 * Aprieta «Ingresar» (10-12-2026). En el BCI real, un pedido hecho 30 s después de otro encontró el botón pero el clic
 * quedó colgado 90 s (el tope de Chrome) y el robot se rindió con «No se encontró el botón». Ahora:
 *  - cada clic tiene su propio plazo (`clicMs`), para no quedar colgado;
 *  - si el clic no terminó, primero se mira si el banco igual avanzó (otra página o un aviso): entonces NO se repite;
 *  - solo si la página sigue igual, con el botón y la clave escritos, se envía UNA vez más con Enter en la clave.
 * Nunca más de dos envíos (el BCI bloquea la clave tras varios intentos fallidos).
 */
async function apretarIngresar_(S, receta, info) {
  const page = S.page;
  const conPlazo = (p) => Promise.race([p.then((x) => !!x, () => false), espera_(receta.clicMs).then(() => null)]);
  const avanzo = async () => ruta_(S.page.url()) !== ruta_(receta.inicio) || page.isClosed() || !!(await enAlguno_(page, avisoVisible_).catch(() => null));
  if (!(await hayTexto_(page, receta.ingresar).catch(() => false))) throw new Detencion('PAGINA_DISTINTA', 'No se encontró el botón «Ingresar» del banco.');
  const r = await conPlazo(clicTexto_(page, receta.ingresar));
  if (r) return;
  S.registro('«Ingresar» ' + (r === null ? 'no respondió en ' + Math.round(receta.clicMs / 1000) + ' s' : 'no se pudo apretar') + ': se mira si el banco avanzó');
  await espera_(receta.clicMs);
  await adoptar_(S).catch(() => null);
  if (await avanzo()) { S.registro('el banco sí avanzó: no se vuelve a enviar'); return; }
  const lista = await page.$eval(receta.clave, (e) => String(e.value || '').length).catch(() => 0);
  if (!lista) throw new Detencion('PAGINA_DISTINTA', '«Ingresar» del banco no respondió y la clave ya no está escrita: no se reintentó.');
  S.registro('se envía con Enter en la clave (segundo y último envío)');
  const ok = await conPlazo((async () => { await page.focus(receta.clave); await page.keyboard.press('Enter'); return true; })());
  if (ok === null) S.registro('el Enter tampoco respondió a tiempo');
  info.reenvio = true;
}

async function ingresar_(S, receta, rut, clave, alPaso, dialogo, info) {
  const page = S.page;
  alPaso('Abriendo el Banco en Línea Pyme');
  await page.goto(receta.inicio, { waitUntil: 'domcontentloaded', timeout: receta.esperaMs });
  await S.mostrar();
  await espera_(1500);
  try { const c = await page.$(receta.rechazarCookies); if (c) await c.click(); } catch (e) { /* sin aviso de cookies */ }
  if (!clave) {
    // Asistido: la persona entra a mano en la ventana del PC de la oficina.
    alPaso('Esperando que alguien entre al BCI en el PC de la oficina (hasta 4 minutos)');
    try { await page.bringToFront(); } catch (e) { /* */ }
    let visto = Date.now();
    await hasta_(async () => {
      if (Date.now() - visto > 10000) { visto = Date.now(); await S.mostrar(); } // por si una ventana nueva nace oculta
      await adoptar_(S);
      return adentro_(S.page, receta, dialogo);
    }, receta.ingresoManualMs, 'nadie entró al banco en el PC de la oficina')
      .catch((e) => {
        if (e.estado !== 'SIN_RESPUESTA') throw e;
        const donde = ruta_(S.page.url());
        if (donde === ruta_(receta.inicio)) throw new Detencion('SIN_INGRESO', 'Nadie entró al banco en el PC de la oficina dentro de 4 minutos.');
        throw new Detencion('PAGINA_DISTINTA', 'Pasaron 4 minutos y la ventana del banco quedó en ' + donde + ', sin llegar a «Cuentas». En «Para ajustar el robot» está el recorrido.');
      });
    return;
  }
  alPaso('Escribiendo el RUT y la clave');
  await page.waitForSelector(receta.rut, { visible: true, timeout: receta.esperaMs });
  await escribir_(page, receta.rut, rut);
  await page.waitForSelector(receta.clave, { visible: true, timeout: receta.esperaMs });
  await escribir_(page, receta.clave, clave);
  await espera_(600);
  // Antes de apretar «Ingresar» (que gasta uno de los intentos del banco): que lo escrito haya quedado tal cual.
  info.formulario = (await page.evaluate(camposIngreso_).catch(() => [])) || [];
  const enRut = rutEscrito_(await page.$eval(receta.rut, (e) => e.value).catch(() => ''));
  if (enRut !== rut) throw new Detencion('NO_INGRESADO', 'El RUT no quedó bien escrito en el formulario del banco (quedaron ' + enRut.length + ' de ' + rut.length + ' caracteres). No se apretó «Ingresar»: no se gastó ningún intento.');
  const largoClave = await page.$eval(receta.clave, (e) => String(e.value || '').length).catch(() => -1);
  if (largoClave !== clave.length) throw new Detencion('NO_INGRESADO', 'La clave no quedó completa en el formulario del banco (quedaron ' + Math.max(0, largoClave) + ' de ' + clave.length + ' caracteres; puede que el banco acepte menos). No se apretó «Ingresar»: no se gastó ningún intento.');
  const otro = await page.evaluate((selRut, selClave) => {
    const c = document.querySelector(selClave), f = c && c.form;
    if (!f) return '';
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const e = Array.from(f.querySelectorAll('input,select,textarea')).find((x) => !x.matches(selRut) && !x.matches(selClave) &&
      !/^(hidden|submit|button|image|reset|file|checkbox|radio)$/i.test(x.type || '') && vis(x) && !String(x.value || '').trim());
    if (!e) return '';
    const l = (e.id && document.querySelector('label[for="' + e.id + '"]')) || e.closest('label');
    return String((l && l.innerText) || e.getAttribute('aria-label') || e.placeholder || e.name || e.id || 'sin nombre').replace(/\s+/g, ' ').trim().slice(0, 40);
  }, receta.rut, receta.clave).catch(() => '');
  if (otro) throw new Detencion('NO_INGRESADO', 'El formulario del banco pide otro dato que el robot no conoce («' + otro + '»). No se apretó «Ingresar»: no se gastó ningún intento.');
  await apretarIngresar_(S, receta, info);
  alPaso('Entrando al banco');
  await hasta_(async () => {
    await adoptar_(S);
    if (await adentro_(S.page, receta, dialogo)) return true;
    // Sigue en el ingreso con un mensaje del banco: la clave no sirvió (un solo intento).
    if (ruta_(S.page.url()) === ruta_(receta.inicio)) {
      const a = await enAlguno_(S.page, avisoVisible_);
      if (a) throw new Detencion('CLAVE_INVALIDA', 'El banco no aceptó el ingreso: «' + a + '». No se reintentó (el BCI bloquea la clave tras varios intentos). Antes de volver a probar, entra una vez a mano al banco.');
    }
    return false;
  }, receta.entradaMs || receta.esperaMs, 'entrada al banco')
    .catch((e) => {
      if (e.estado !== 'SIN_RESPUESTA') throw e;
      throw new Detencion('SIN_RESPUESTA', 'El banco aceptó «Ingresar», pero la página no llegó a «Cuentas» en ' + Math.round((receta.entradaMs || receta.esperaMs) / 60000) + ' minutos (quedó en ' + ruta_(S.page.url()) + '). En «Para ajustar el robot» está el recorrido.');
    });
}

/**
 * Cuentas › Cartola Histórica. Espera a que el menú aparezca (la página puede seguir cargando); si está plegado, lo
 * abre. Si no lo encuentra, dice en qué página quedó (antes se rendía al primer intento, sin esperar).
 */
async function irACartolas_(S, receta, alPaso) {
  alPaso('Abriendo Cuentas › Cartola Histórica');
  let menu = 0;
  await hasta_(async () => {
    await adoptar_(S);
    if (await clicTexto_(S.page, receta.menuCartola)) return true;
    if (await clicTexto_(S.page, receta.menuCuentas)) {
      await espera_(1200);
      if (await clicTexto_(S.page, receta.menuCartola)) return true;
    }
    if (Date.now() - menu > 5000) { menu = Date.now(); if (!(await clicTexto_(S.page, receta.abrirMenu))) await clic_(S.page, botonMenu_); }
    return false;
  }, receta.esperaMs, 'menú')
    .catch((e) => {
      if (e.estado !== 'SIN_RESPUESTA') throw e;
      throw new Detencion('PAGINA_DISTINTA', 'Se entró al banco, pero no se encontró «Cuentas › Cartola Histórica» (la página es ' + ruta_(S.page.url()) + '). En «Para ajustar el robot» están sus botones y el recorrido.');
    });
  const filas = await hasta_(async () => { await adoptar_(S); return enAlguno_(S.page, filasCartola_); }, receta.esperaMs, 'lista de cartolas');
  S.anio = null;
  return prepararLista_(S, receta, filas);
}

/** El año que más se repite en las fechas de la lista (Cartola Histórica muestra un año a la vez). */
function anioDe_(filas) {
  const c = {};
  (filas || []).forEach((f) => { const a = String(f.fecha).slice(0, 4); c[a] = (c[a] || 0) + 1; });
  return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null;
}

/** Con la lista a la vista: «Filas por página» al máximo (100) y se anotan su año y su página. */
async function prepararLista_(S, receta, filas) {
  // 10-12-2026, idea de la oficina: con 100 filas el año entero queda en una página. Si no resulta, se pagina.
  let r = await filasAlMaximo_(S.page);
  // 10-12-2026, BCI real: al volver por el menú el banco redibuja la lista en ese mismo momento (la pieza leída deja de
  // existir, o la paginación aún no aparece). Se reintenta unas veces antes de seguir con 10 filas.
  for (let k = 0; k < 4 && !r.ok && /no hay|no pudo leer|no se vio|no está/i.test(r.detalle); k++) { await espera_(1500); r = await filasAlMaximo_(S.page); }
  if (r.ok) {
    const antes = filas.length;
    const mas = await hasta_(async () => { await adoptar_(S); const l = await enAlguno_(S.page, filasCartola_); return l && l.length > antes ? l : null; }, 10000, 'lista con más filas').catch(() => null);
    if (mas) filas = mas;
    S.registro('lista de cartolas: ' + r.detalle + (mas ? ' (' + antes + ' → ' + mas.length + ' filas)' : ' (la lista no creció)'));
  } else if (filas.length >= 10) S.registro('lista de cartolas: ' + r.detalle);
  S.pagina = 1;
  S.anio = anioDe_(filas) || S.anio || null;
  return filas.map((f) => Object.assign({ pagina: 1, anio: S.anio }, f));
}

/**
 * Cambia el año de Cartola Histórica (10-12-2026: la lista es de UN año, «2026 ⌄»). Devuelve las filas de ese año
 * (leyendo las páginas que hagan falta para llegar a `periodo`) o null si el banco no ofrece ese año.
 */
async function cambiarAnio_(S, receta, anio, periodo) {
  anio = String(anio);
  let r = await anioLista_(S.page, anio);
  for (let k = 0; k < 3 && !r.ok && /no se vio|no pudo leer/i.test(r.detalle); k++) { await espera_(1500); r = await anioLista_(S.page, anio); }
  S.registro('lista de cartolas: ' + r.detalle);
  if (!r.ok) { S.avisosAnio = (S.avisosAnio || []).concat(r.detalle); return null; }
  const filas = await hasta_(async () => {
    await adoptar_(S);
    const l = await enAlguno_(S.page, filasCartola_);
    return l && l.length && l.every((f) => String(f.fecha).slice(0, 4) === anio) ? l : null;
  }, 15000, 'lista del año ' + anio).catch(() => []);
  if (!filas.length) S.registro('lista de cartolas: el año ' + anio + ' no tiene cartolas');
  S.anio = anio;
  const lista = await prepararLista_(S, receta, filas);
  S.anio = anio;
  return masPaginas_(S, receta, lista.map((f) => Object.assign(f, { anio })), periodo, S.registro);
}

/** Una orden al protocolo de Chrome con plazo (15 s): nunca más los 90 s de espera. */
function enviar_(c, metodo, p) {
  let t;
  return Promise.race([c.send(metodo, p), new Promise((_, no) => { t = setTimeout(() => no(new Error(metodo + ' no respondió')), 15000); })]).finally(() => clearTimeout(t));
}
/** El árbol completo de la página según Chrome (componentes cerrados y recuadros incluidos), en orden. */
async function arbolChrome_(c) {
  const { root } = await enviar_(c, 'DOM.getDocument', { depth: -1, pierce: true });
  const orden = [];
  const w = (n) => { orden.push(n); (n.children || []).forEach(w); (n.shadowRoots || []).forEach(w); if (n.contentDocument) w(n.contentDocument); };
  w(root);
  return orden;
}
/** Dónde se dibuja un nodo (sin importar si está a la vista); null si no se dibuja (oculto). */
async function cajaChrome_(c, n) {
  try {
    const { quads } = await enviar_(c, 'DOM.getContentQuads', { backendNodeId: n.backendNodeId }); const q = quads && quads[0]; if (!q) return null;
    const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
    const b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    return b.w > 0 && b.h > 0 ? b : null;
  } catch (e) { return null; }
}
const textoChrome_ = (n) => String(n.nodeValue || '').replace(/\s+/g, ' ').trim();
/**
 * El primer texto que calce con `re` y que esté de verdad en pantalla (10-12-2026: el BCI real tiene una segunda
 * paginación escondida muy a la izquierda, x = −49073; apretar esa no cambia la lista). Devuelve { i, b } o null.
 */
async function anclaVisible_(c, orden, re) {
  for (let i = 0; i < orden.length; i++) {
    const n = orden[i];
    if (n.nodeType !== 3 || !re.test(textoChrome_(n))) continue;
    const b = await cajaChrome_(c, n) || (i > 0 ? await cajaChrome_(c, orden[i - 1]) : null);
    if (b && b.x >= -2 && b.x < 20000 && b.y > -20000) return { i, b };
  }
  return null;
}
/**
 * Clic DIRECTO en un nodo (10-12-2026): sin coordenadas del mouse. Antes el robot apretaba en un punto de la pantalla y,
 * si el elemento estaba bajo el borde (el menú de «Filas por página» se abre hacia abajo), el clic caía en lo que
 * hubiera ahí: la burbuja del chat del banco. Ahora el elemento se trae a la vista y recibe el clic él mismo (sirve
 * también dentro de componentes cerrados). `completo`: además los eventos de presionar y soltar (para listas que se
 * abren al presionar). Si es un texto, el clic va al elemento que lo contiene.
 */
async function clicNodoChrome_(c, n, completo) {
  const { object } = await enviar_(c, 'DOM.resolveNode', { backendNodeId: n.backendNodeId });
  try {
    const { result } = await enviar_(c, 'Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, arguments: [{ value: !!completo }], functionDeclaration:
      'function (completo) { var e = this.nodeType === 3 ? (this.parentElement || (this.parentNode && this.parentNode.host)) : this; if (!e) return "";' +
      ' e.scrollIntoView({ block: "center" });' +
      ' if (completo) { var r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };' +
      '  ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach(function (t) { e.dispatchEvent(t.indexOf("pointer") === 0 ? new PointerEvent(t, o) : new MouseEvent(t, o)); }); }' +
      ' e.click(); var k = typeof e.className === "string" ? e.className.trim().split(/\\s+/)[0] : ""; return e.tagName.toLowerCase() + (k ? "." + k : ""); }' });
    return (result && result.value) || '';
  } finally { c.send('Runtime.releaseObject', { objectId: object.objectId }).catch(() => null); }
}
/**
 * Abre una lista desplegable propia (un número o un año en un cuadro) y elige una opción. `quiero(v, actual)` dice si
 * una opción sirve; se elige la que dé `mejor`. Las opciones son textos visibles parecidos (`patron`) que aparecen
 * cerca del cuadro después de abrirlo. Primero un clic simple; si no se abre nada, uno completo.
 */
async function elegirEnLista_(c, cuadro, patron, quiero, mejor) {
  const antes = await cajaChrome_(c, cuadro.n);
  for (const completo of [false, true]) {
    await clicNodoChrome_(c, cuadro.n, completo);
    await espera_(900);
    const orden = await arbolChrome_(c);
    const cerca = await cajaChrome_(c, cuadro.n) || antes || cuadro.b;
    const opciones = [];
    for (const n of orden) {
      if (n.nodeType !== 3 || n.backendNodeId === cuadro.n.backendNodeId || !patron.test(textoChrome_(n))) continue;
      const v = textoChrome_(n);
      if (!quiero(v)) continue;
      const b = await cajaChrome_(c, n);
      if (b && Math.abs(b.x - cerca.x) < 200 && Math.abs(b.y - cerca.y) < 600) opciones.push({ n, v, b });
    }
    if (opciones.length) {
      const o = opciones.sort(mejor)[0];
      await clicNodoChrome_(c, o.n, false);
      return { ok: true, valor: o.v };
    }
  }
  try { const { object } = await enviar_(c, 'DOM.resolveNode', { backendNodeId: cuadro.n.backendNodeId }); await enviar_(c, 'Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function () { var d = (this.ownerDocument || document); d.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); if (d.body) d.body.click(); }' }); } catch (e) { /* */ }
  return { ok: false };
}

/**
 * «Filas por página» al máximo (10-12-2026, idea de la oficina: el BCI deja elegir 10/20/30/50/100; con 100 se ve todo
 * el año en una sola página y no hay que paginar). Por el protocolo de Chrome, porque el BCI arma estas piezas como
 * componentes cerrados: si es un <select> común se elige su opción mayor; si es una lista propia, se abre con un clic
 * directo en el número que está a la derecha de «Filas por página» y se aprieta la opción mayor.
 * Devuelve { ok, detalle }; si no hay nada mayor que lo que ya está, no toca nada.
 */
async function filasAlMaximo_(page) {
  let c;
  try {
    c = await page.createCDPSession();
    const orden = await arbolChrome_(c);
    const hallado = await anclaVisible_(c, orden, /^filas por p[aá]gina:?$/i);
    if (!hallado) return { ok: false, detalle: 'no hay «Filas por página» a la vista' };
    const f = hallado.i, ancla = hallado.b;
    const tras = orden.slice(f + 1, f + 80);
    const sel = tras.find((n) => n.nodeName === 'SELECT');
    if (sel) {
      const { object } = await enviar_(c, 'DOM.resolveNode', { backendNodeId: sel.backendNodeId });
      const { result } = await enviar_(c, 'Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration:
        'function () { var o = Array.prototype.map.call(this.options, function (x) { return x.value; }).filter(function (v) { return /^\\d+$/.test(v); });' +
        ' var m = o.sort(function (a, b) { return b - a; })[0]; if (!m || +m <= +this.value) return ""; this.value = m;' +
        ' this.dispatchEvent(new Event("input", { bubbles: true })); this.dispatchEvent(new Event("change", { bubbles: true })); return m; }' });
      return result.value ? { ok: true, detalle: 'Filas por página: ' + result.value } : { ok: false, detalle: 'Filas por página ya está al máximo' };
    }
    // Lista propia: el número a la derecha, en la misma línea.
    const medio = ancla.y + ancla.h / 2;
    let actual = null;
    for (const n of tras) {
      if (n.nodeType !== 3 || !/^\d{1,3}$/.test(textoChrome_(n))) continue;
      const b = await cajaChrome_(c, n);
      if (b && b.x >= ancla.x + ancla.w - 2 && Math.abs(b.y + b.h / 2 - medio) <= Math.max(20, ancla.h)) { actual = { n, b, v: +textoChrome_(n) }; break; }
    }
    if (!actual) return { ok: false, detalle: 'no se vio el número de «Filas por página»' };
    const r = await elegirEnLista_(c, actual, /^\d{2,3}$/, (v) => +v > actual.v && +v <= 500, (a, b) => +b.v - +a.v);
    return r.ok ? { ok: true, detalle: 'Filas por página: ' + actual.v + ' → ' + r.valor } : { ok: false, detalle: 'se abrió «Filas por página» pero no hubo una opción mayor a ' + actual.v };
  } catch (e) {
    return { ok: false, detalle: 'Chrome no pudo leer «Filas por página» (' + String(e && e.message || e).slice(0, 80) + ')' };
  } finally { if (c) c.detach().catch(() => null); }
}

/**
 * El año de la lista (10-12-2026, video de la oficina: Cartola Histórica muestra UN año a la vez, con un cuadro «2026 ⌄»
 * junto a la cuenta). Busca ese cuadro (un año escrito antes de los títulos de la tabla) y, si `anio` es otro, lo abre
 * y elige ese año. Devuelve { ok, actual, detalle }.
 */
async function anioLista_(page, anio) {
  let c;
  try {
    c = await page.createCDPSession();
    const orden = await arbolChrome_(c);
    const tope = orden.findIndex((n) => n.nodeType === 3 && /^(n[º°o.]* de cartola|fecha)\b/i.test(textoChrome_(n)));
    const hasta = tope < 0 ? orden.length : tope;
    let cuadro = null;
    for (let i = hasta - 1; i >= 0; i--) {
      const n = orden[i];
      if (n.nodeType !== 3 || !/^20\d{2}$/.test(textoChrome_(n))) continue;
      const b = await cajaChrome_(c, n);
      if (b && b.x >= -2 && b.x < 20000 && b.y > -20000) { cuadro = { n, b, v: textoChrome_(n) }; break; }
    }
    if (!cuadro) return { ok: false, actual: null, detalle: 'no se vio el cuadro del año' };
    if (!anio || cuadro.v === String(anio)) return { ok: true, actual: cuadro.v, detalle: 'año ' + cuadro.v };
    const r = await elegirEnLista_(c, cuadro, /^20\d{2}$/, (v) => v === String(anio), () => 0);
    return r.ok ? { ok: true, actual: String(anio), detalle: 'año ' + cuadro.v + ' → ' + anio } : { ok: false, actual: cuadro.v, detalle: 'el banco no ofrece el año ' + anio + ' en Cartola Histórica' };
  } catch (e) {
    return { ok: false, actual: null, detalle: 'Chrome no pudo leer el año (' + String(e && e.message || e).slice(0, 80) + ')' };
  } finally { if (c) c.detach().catch(() => null); }
}

/**
 * «Página siguiente» por el protocolo de Chrome (10-12-2026). En el BCI real la búsqueda dentro de la página no vio ni
 * el «de 3» de la paginación: el componente está CERRADO (shadow DOM cerrado), y desde la página no se puede mirar
 * adentro. Chrome sí lo ve (DOM.getDocument con pierce: componentes cerrados y recuadros incluidos). Se busca el texto
 * «de N», el primer botón a su derecha en la misma línea (la «›») y se aprieta con el mouse en su centro.
 * Devuelve { ok, detalle } — `detalle` dice qué se vio, para el recorrido.
 */
// Con `atras`, la «‹»: el primer botón a la IZQUIERDA del número de página (nunca la «««).
async function siguientePorChrome_(page, atras) {
  let c;
  try {
    c = await page.createCDPSession();
    const { root } = await enviar_(c, 'DOM.getDocument', { depth: -1, pierce: true });
    const orden = []; let cerrados = 0;
    const w = (n) => {
      orden.push(n);
      (n.children || []).forEach(w);
      (n.shadowRoots || []).forEach((s) => { if (s.shadowRootType === 'closed') cerrados++; w(s); });
      if (n.contentDocument) w(n.contentDocument);
    };
    w(root);
    const attrs = (n) => { const o = {}; const a = n.attributes || []; for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
    const texto = (n) => String(n.nodeValue || '').replace(/\s+/g, ' ').trim();
    const hallado = await anclaVisible_(c, orden, /^(\d{1,3}\s*)?de\s*\d{1,3}$/i);
    const i = hallado ? hallado.i : -1;
    if (i < 0) {
      const f = orden.findIndex((n) => n.nodeType === 3 && /filas por p/i.test(texto(n)));
      const despues = f < 0 ? [] : orden.slice(f + 1, f + 200).filter((n) => n.nodeType === 3 && texto(n) && texto(n).length <= 15).slice(0, 12).map(texto);
      return { ok: false, detalle: 'Chrome no vio «de N» (componentes cerrados: ' + cerrados + (f < 0 ? '; tampoco «Filas por página»' : '; después de «Filas por página»: ' + (despues.join(' | ') || 'nada')) + ')' };
    }
    const caja = async (n) => {
      try { const { quads } = await enviar_(c, 'DOM.getContentQuads', { backendNodeId: n.backendNodeId }); const q = quads && quads[0]; if (!q) return null;
        const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
        return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      } catch (e) { return null; }
    };
    const ancla = hallado.b;
    if (!ancla) return { ok: false, detalle: 'Chrome vio «' + texto(orden[i]) + '» pero sin posición en pantalla' };
    const medio = ancla.y + ancla.h / 2;
    const cand = [];
    const digitos = (k) => orden.slice(k + 1, k + 4).some((x) => x.nodeType === 3 && /^\d{1,3}$/.test(textoChrome_(x)));
    const rango = atras ? orden.slice(Math.max(0, i - 120), i) : orden.slice(i + 1, i + 120);
    for (const n of rango) {
      if (n.nodeType !== 1) continue;
      const a = attrs(n), tag = String(n.nodeName || '').toLowerCase();
      if (!(tag === 'button' || tag === 'a' || /^(button|link)$/.test(a.role || '') || 'tabindex' in a || 'onclick' in a)) continue;
      const b = await caja(n);
      if (atras && digitos(orden.indexOf(n))) continue;     // el cuadro del número de página no es la «‹»
      if (!b || b.w <= 0 || b.w > 90 || (atras ? b.x + b.w > ancla.x + 2 : b.x < ancla.x + ancla.w - 2) || Math.abs(b.y + b.h / 2 - medio) > Math.max(16, ancla.h)) continue;
      cand.push({ n, a, b, tag });
    }
    cand.sort((p, q) => (atras ? q.b.x - p.b.x : p.b.x - q.b.x));
    const el = cand.find((k) => !/[uú]ltim|last|final|primer|first/i.test(k.a['aria-label'] || k.a.title || ''));
    const resumen = cand.slice(0, 4).map((k) => k.tag + (k.a.class ? '.' + k.a.class.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' x' + Math.round(k.b.x)).join(' · ');
    if (!el) return { ok: false, detalle: 'Chrome vio «' + texto(orden[i]) + '» pero ningún botón a su derecha' };
    const apagado = 'disabled' in el.a || el.a['aria-disabled'] === 'true' || /(^|[\s_-])(disabled?|inactive)\b|deshabilitad/i.test(el.a.class || '');
    if (apagado) return { ok: false, detalle: 'la «›» está apagada (última página) · ' + resumen };
    await clicNodoChrome_(c, el.n, false);   // clic directo, sin coordenadas (10-12-2026)
    return { ok: true, detalle: 'por Chrome: ' + resumen };
  } catch (e) {
    return { ok: false, detalle: 'Chrome no pudo leer la página (' + String(e && e.message || e).slice(0, 80) + ')' };
  } finally { if (c) c.detach().catch(() => null); }
}

/** Pasa a la página siguiente de la lista y espera a que cambien las filas. Devuelve las filas nuevas o null (no hay más). */
async function siguientePagina_(S, receta, antes, atras) {
  const firma = (l) => (l || []).map((f) => f.numero + '|' + f.fecha).join(',');
  const previa = firma(antes);
  // Hasta 10 s: la paginación puede aparecer un momento después de las filas. Primero desde la página; si no se ve
  // (componente cerrado), por el protocolo de Chrome.
  let ok = false, detalle = '';
  for (const t0 = Date.now(); !ok && Date.now() - t0 < 10000;) {
    if (!atras && await clic_(S.page, paginaSiguiente_)) { ok = true; break; }
    const r = await siguientePorChrome_(S.page, atras);
    detalle = r.detalle; ok = r.ok;
    if (ok) { S.registro('lista de cartolas: «página siguiente» ' + detalle); break; }
    if (/apagada/.test(detalle)) break;
    await espera_(1500);
  }
  if (!ok) { S.registro('lista de cartolas: ' + (/apagada/.test(detalle) ? 'ya es la última página' : 'no se encontró «página siguiente» · ' + detalle)); return null; }
  const nuevas = await hasta_(async () => {
    await adoptar_(S);
    const l = await enAlguno_(S.page, filasCartola_);
    return l && firma(l) !== previa ? l : null;
  }, 15000, 'página siguiente de cartolas').catch(() => null);
  if (!nuevas) { S.registro('lista de cartolas: se apretó «página siguiente» pero la lista no cambió' + (detalle ? ' · ' + detalle : '')); return null; }
  S.pagina = Math.max(1, (S.pagina || 1) + (atras ? -1 : 1));
  return nuevas.map((f) => Object.assign({ pagina: S.pagina, anio: S.anio }, f));
}

/**
 * Lee más páginas de la lista mientras no aparezca una cartola anterior al mes pedido (10-12-2026: el BCI muestra 10
 * por página y lo más antiguo queda en las últimas). Hasta 12 páginas.
 */
async function masPaginas_(S, receta, filas, periodo, registro) {
  let todas = filas.slice(), pagina = filas;
  for (let k = 0; k < 12; k++) {
    const vieja = todas.map((f) => f.fecha).sort()[0];
    if (!vieja || vieja.slice(0, 7) < periodo) break;
    const nuevas = await siguientePagina_(S, receta, pagina);
    if (!nuevas) break;
    registro('lista de cartolas: página ' + S.pagina + ' (' + nuevas.length + ' más)');
    todas = todas.concat(nuevas); pagina = nuevas;
  }
  return todas;
}
/** Deja a la vista la página de la lista donde está esa cartola (volviendo a la primera si hace falta). */
async function irAPagina_(S, receta, c) {
  if (c.anio && S.anio !== c.anio && !(await cambiarAnio_(S, receta, c.anio, c.fecha.slice(0, 7)))) {
    throw new Detencion('PAGINA_DISTINTA', 'No se pudo elegir el año ' + c.anio + ' en Cartola Histórica.');
  }
  const destino = c.pagina || 1;
  let actual = await enAlguno_(S.page, filasCartola_);
  // Hacia atrás con la «‹» (10-12-2026: volver por el menú estando ya en la lista no siempre recarga la lista).
  while ((S.pagina || 1) > destino) {
    const n = await siguientePagina_(S, receta, actual, true);
    if (!n) {
      await irACartolas_(S, receta, () => {});
      if (c.anio && S.anio !== c.anio) await cambiarAnio_(S, receta, c.anio, c.fecha.slice(0, 7));
      actual = await enAlguno_(S.page, filasCartola_);
      break;
    }
    actual = n;
  }
  while ((S.pagina || 1) < destino) {
    const n = await siguientePagina_(S, receta, actual);
    if (!n) throw new Detencion('PAGINA_DISTINTA', 'No se pudo pasar a la página ' + destino + ' de la lista de cartolas.');
    actual = n;
  }
  // Si al volver la lista quedó con otro largo (p. ej. «Filas por página» no se pudo cambiar esta vez), se busca la
  // cartola avanzando de página.
  for (let k = 0; k < 12 && !(actual || []).some((f) => f.numero === c.numero && f.fecha === c.fecha); k++) {
    const n = await siguientePagina_(S, receta, actual);
    if (!n) break;
    actual = n;
  }
}

/**
 * Qué cartolas traer para un mes (o un rango de meses, 12-11-2026): las de esos meses y la primera del mes siguiente al
 * último (trae los últimos días del mes, que quedan después de la última cartola). Sin repetir y hasta MAX_CARTOLAS por mes.
 */
function elegir_(filas, periodo, hasta) {
  const fin = hasta && hasta > periodo ? hasta : periodo;
  const vistas = new Set();
  const l = (filas || []).filter((f) => { const k = f.numero + '|' + f.fecha; if (vistas.has(k)) return false; vistas.add(k); return true; })
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const del = l.filter((f) => f.fecha.slice(0, 7) >= periodo && f.fecha.slice(0, 7) <= fin);
  const sig = l.find((f) => f.fecha.slice(0, 7) > fin);
  return (sig && del.length ? del.concat(sig) : del).slice(-MAX_CARTOLAS * meses_(periodo, fin).length);
}
/** Los meses de un rango, en orden: meses_('2026-11', '2027-01') → ['2026-11', '2026-12', '2027-01']. */
function meses_(desde, hasta) {
  const out = [];
  if (!/^\d{4}-\d{2}$/.test(String(desde || ''))) return out;
  let [a, m] = desde.split('-').map(Number);
  const fin = hasta && hasta > desde ? hasta : desde;
  for (let k = 0; k < 60; k++) {
    const p = a + '-' + String(m).padStart(2, '0');
    if (p > fin) break;
    out.push(p);
    if (++m > 12) { m = 1; a++; }
  }
  return out;
}
/**
 * Cómo quedó cada mes pedido: cuántas cartolas bajaron (por la fecha de cada cartola) y, si no hubo, por qué. La primera
 * cartola del mes siguiente al último cuenta para el último (trae sus últimos días).
 */
function resumenMeses_(lista, archivos, faltaron, filas) {
  const primera = (filas || []).map((f) => f.fecha).sort()[0] || '';
  const ultimo = lista[lista.length - 1];
  return lista.map((p) => {
    const del = (a) => a.fecha.slice(0, 7) === p || (p === ultimo && a.fecha.slice(0, 7) > ultimo);
    const bajadas = archivos.filter(del).map((a) => a.numero);
    const falta = faltaron.filter(del).map((a) => a.numero);
    if (bajadas.length) return { periodo: p, estado: falta.length ? 'INCOMPLETO' : 'OK', mensaje: falta.length ? 'Faltó la N° ' + falta.join(', ') : '', numeros: bajadas };
    if (falta.length) return { periodo: p, estado: 'FALLO', mensaje: 'No se pudo bajar la N° ' + falta.join(', '), numeros: [] };
    const antes = primera && (p + '-31') < primera;
    return { periodo: p, estado: 'SIN_CARTOLAS', mensaje: antes ? 'El banco muestra cartolas solo desde el ' + primera.split('-').reverse().join('-') : 'El banco no tiene cartolas de este mes (si no ha cerrado, aún no hay cartola).', numeros: [] };
  });
}

/** Espera el archivo nuevo de la carpeta de descargas (sin el «.crdownload» de Chrome y con su tamaño quieto). */
async function descarga_(dir, antes, ms) {
  let previo = -1;
  return hasta_(() => {
    const nuevos = fs.readdirSync(dir).filter((n) => !antes.has(n) && !/\.(crdownload|tmp)$/i.test(n));
    if (!nuevos.length) return null;
    const p = path.join(dir, nuevos[0]), t = fs.statSync(p).size;
    if (!t || t !== previo) { previo = t; return null; }
    return p;
  }, ms, 'descarga del Excel').catch((e) => { if (e.estado === 'SIN_RESPUESTA') throw new Detencion('SIN_DESCARGA', 'El banco no entregó el Excel de la cartola.'); throw e; });
}

/**
 * Cómo es la página (en la página): títulos, pestañas, botones, columnas y campos, sin dígitos de más de 2 cifras
 * (nada de montos, números de cuenta ni RUT). Sirve para ajustar la receta sin entrar al banco.
 */
function estructura_() {
  const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
  const vis = (el) => { const r = el.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0)) return false; const st = getComputedStyle(el); return st.visibility !== 'hidden' && st.display !== 'none'; };
  const t = (e) => String(e.innerText || e.getAttribute('aria-label') || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const out = [];
  const add = (que, sel) => {
    const l = [...new Set(todos(sel).filter(vis).map(t).filter((x) => x && !/\d{3}/.test(x)))].slice(0, 15);
    if (l.length) out.push(que + ': ' + l.join(' · '));
  };
  add('títulos', 'h1,h2,h3,h4,legend');
  add('pestañas', '[role=tab],.nav-tabs a,.tab,.tabs a');
  add('botones', 'button,[role=button],input[type=button],input[type=submit]');
  // Solo los enlaces de menús (no los de una tabla, que pueden ser nombres de personas).
  add('menú', 'nav a,nav li,[role=menuitem],[id^=li-item],[id^=li-subitem],[class*=menu] a,[class*=menu] li');
  add('columnas', 'th');
  const campos = todos('input,select').filter(vis).filter((e) => !/^(hidden|password)$/i.test(e.type || ''))
    .map((e) => e.tagName.toLowerCase() + (e.type ? '[' + e.type + ']' : '') + (e.id ? '#' + e.id.replace(/\d{3,}/g, '#') : '') + (e.placeholder ? ' «' + e.placeholder.replace(/\d/g, '#').slice(0, 30) + '»' : '')).slice(0, 12);
  if (campos.length) out.push('campos: ' + campos.join(' · '));
  return out;
}
async function verPagina_(page) {
  const out = [];
  for (const f of page.frames()) {
    try { const l = await f.evaluate(estructura_); if (l.length) out.push(...(f === page.mainFrame() ? l : l.map((x) => '[' + ruta_(f.url()) + '] ' + x))); } catch (e) { /* recuadro que se fue */ }
  }
  return out.slice(0, 20);
}

/**
 * Después de las cartolas (10-12-2026): «Consulta de Transferencias» y el historial de pagos de cuentas, los dos
 * documentos que dicen quién pagó o a quién se pagó (la cartola solo dice «PAGO CUENTAS VIA INTERNET»). SOLO MIRA Y
 * DESCARGA: los textos de la receta van anclados («Consulta de Transferencias», nunca «Transferir» ni «Pagar»). Lo que
 * ve queda en el recorrido (sin montos) para ajustar la receta; si algo no está o falla, no afecta a las cartolas.
 * Devuelve los Excel bajados: [{ nombre, base64 }].
 */
async function extras_(S, receta, paso, registro, dir, rango, alArchivo) {
  const fin = Date.now() + receta.extrasMs;
  const out = [];
  const ver = async (que) => { await espera_(2500); (await verPagina_(S.page)).forEach((l) => registro(que + ' · ' + l)); };
  const ir = async (directo, menu) => {
    for (let i = 0; i < 3 && Date.now() < fin; i++) {
      await adoptar_(S);
      if (await clicTexto_(S.page, directo)) { await espera_(1500); await adoptar_(S); return true; }
      if (menu && await clicTexto_(S.page, menu)) { await espera_(1200); if (await clicTexto_(S.page, directo)) { await espera_(1500); await adoptar_(S); return true; } }
      if (i === 0 && await clicTexto_(S.page, receta.menuInicio)) { await espera_(3000); continue; }
      await espera_(1500);
    }
    return false;
  };
  const bajar = async (que, nombre) => {
    const antes = new Set(fs.readdirSync(dir));
    if (!(await clicTexto_(S.page, receta.exportarDoc))) { registro(que + ': no se vio un botón para exportar'); return; }
    await espera_(1200);
    await clicTexto_(S.page, receta.excelDoc);
    let p;
    try { p = await descarga_(dir, antes, 20000); } catch (e) { registro(que + ': no bajó ningún archivo'); return; }
    const ext = (/\.(\w+)$/.exec(p) || ['', 'sin extensión'])[1].toLowerCase();
    if (!/^xlsx?$/.test(ext)) { registro(que + ': el banco entregó un archivo .' + ext + ' (no un Excel)'); try { fs.unlinkSync(p); } catch (e) { /* */ } return; }
    const buf = fs.readFileSync(p);
    try { fs.unlinkSync(p); } catch (e) { /* */ }
    if (buf.length > MAX_BYTES) { registro(que + ': el archivo es demasiado grande'); return; }
    const a = { nombre: nombre + ' ' + rango + '.' + ext, base64: buf.toString('base64') };
    out.push(a);
    registro(que + ': descargado (' + Math.max(1, Math.round(buf.length / 1024)) + ' KB)');
    try { await alArchivo(a); } catch (e) { /* se entrega al final */ }
  };
  try {
    paso('Consulta de Transferencias (solo mirar y descargar)');
    if (await ir(receta.consultaTransferencias, receta.menuTransferencias)) {
      await ver('transferencias');
      if (await clicTexto_(S.page, receta.recibidas)) await ver('transferencias recibidas');
      await bajar('transferencias', 'Transferencias BCI');
    } else { registro('transferencias: no se encontró «Consulta de Transferencias»'); await ver('donde quedó'); }
    if (Date.now() < fin) {
      paso('Historial de pagos de cuentas (solo mirar y descargar)');
      if (await ir(receta.historialPagos, receta.menuPagos)) { await ver('pagos'); await bajar('pagos', 'Pagos de cuentas BCI'); }
      else { registro('pagos: no se encontró el historial de pagos'); await ver('menú'); }
    }
  } catch (e) { registro('documentos del banco: ' + ((e && e.estado) || 'error') + ' (las cartolas no se afectan)'); }
  return out;
}

async function diagnostico_(page, info) {
  // Solo la dirección, los nombres de botones y títulos y cómo es el formulario de ingreso: nada de montos, ni
  // movimientos, ni lo escrito (de los campos solo cuántos caracteres tienen).
  const campo = (c) => [c.tag + (c.tipo ? '[' + c.tipo + ']' : ''), c.id && '#' + c.id, c.nombre && 'name=' + c.nombre, c.etiqueta && '«' + c.etiqueta + '»',
    c.maximo && 'máx ' + c.maximo, (c.tipo === 'checkbox' || c.tipo === 'radio') ? (c.marcado ? 'marcado' : 'sin marcar') : c.escrito + ' escritos'].filter(Boolean).join(' ');
  // El recorrido: páginas, pestañas, pasos y clics (sin montos ni lo escrito; ver grabarClics_).
  const d = { url: '', elementos: [], formulario: ((info && info.formulario) || []).map(campo), recorrido: ((info && info.recorrido) || []).slice(-40) };
  try {
    d.url = ruta_(page.url());
    for (const f of page.frames()) {
      try {
        const l = await f.evaluate(() => {
          const todos = (s) => { const o = []; const w = (r) => { r.querySelectorAll(s).forEach((e) => o.push(e)); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; };
          return todos('a,button,[role=button],[role=menuitem],[role=link],h1,h2,h3,th')
            .map((e) => (e.tagName.toLowerCase() + ':' + String(e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).slice(0, 60))
            .filter((t) => !/\d{3}/.test(t) && !/:$/.test(t)).slice(0, 60);
        });
        if (f !== page.mainFrame() && l.length) d.elementos.push('[recuadro ' + ruta_(f.url()) + ']');
        d.elementos.push(...l);
      } catch (e) { /* */ }
    }
    d.elementos = d.elementos.slice(0, 80);
    // Empresas de «Convenios Relacionados al Usuario» (razón social y RUT de la empresa; nada de montos).
    ((await enAlguno_(page, convenios_)) || []).slice(0, 15).forEach((f) => d.formulario.push('empresa: ' + (f.razon || 'sin nombre') + ' (' + rutLegible_(f.rut) + ')'));
    const pedida = info && info.rutEmpresa ? rutTeclas_(info.rutEmpresa) : '';
    if (pedida) ((await enAlguno_(page, filaConvenio_, pedida)) || []).forEach((x) => d.formulario.push('fila de la empresa: ' + x));
    if (info && info.dialogo && info.dialogo.convenios) d.formulario.push('intentos en Convenios: ' + info.dialogo.convenios);
    if (await enAlguno_(page, hayCaptchaInvisible_)) d.formulario.push('la página tiene reCAPTCHA invisible (el banco evalúa el navegador sin pedir nada)');
  } catch (e) { /* lo que se alcanzó a juntar */ }
  return d;
}

/**
 * Trae las cartolas de un mes. datos = { rut?, clave?, periodo: 'AAAA-MM', rutEmpresa? } (rutEmpresa: con qué empresa
 * entrar si el usuario del banco tiene varias). opciones = { receta, alPaso, rutaChrome }.
 * Devuelve { estado: 'OK' | motivo de detención, mensaje, archivos: [{ nombre, numero, fecha, base64 }], disponibles, diagnostico? }.
 */
async function traerCartolas(datos, opciones) {
  const o = opciones || {};
  const receta = Object.assign({}, RECETA, o.receta || {});
  const alPaso = typeof o.alPaso === 'function' ? o.alPaso : () => {};
  const periodo = String((datos && datos.periodo) || '');
  let clave = String((datos && datos.clave) || '');
  const rut = rutTeclas_(datos && datos.rut);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) return { estado: 'DATOS', mensaje: 'Falta el mes de las cartolas.', archivos: [] };
  // Varios meses (12-11-2026): una sola entrada al banco y todas las cartolas del rango.
  const hasta = /^\d{4}-(0[1-9]|1[0-2])$/.test(String((datos && datos.hasta) || '')) && datos.hasta > periodo ? datos.hasta : periodo;
  const lista = meses_(periodo, hasta);
  if (lista.length > MAX_MESES) return { estado: 'DATOS', mensaje: 'Hasta ' + MAX_MESES + ' meses por pedido.', archivos: [] };
  const alArchivo = typeof o.alArchivo === 'function' ? o.alArchivo : () => {};
  const alMes = typeof o.alMes === 'function' ? o.alMes : () => {};
  const nombreRango = periodo + (hasta !== periodo ? ' a ' + hasta : '');
  if (clave && !rut) return { estado: 'DATOS', mensaje: 'El RUT no es válido.', archivos: [] };
  const ruta = o.rutaChrome || PdfChromium.rutaChrome();
  if (!ruta) return { estado: 'SIN_NAVEGADOR', mensaje: 'Este PC no tiene Chrome ni Edge.', archivos: [] };

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigso-bci-'));
  const puppeteer = require('puppeteer-core');
  // Siempre con ventana: en modo asistido alguien entra a mano, y el banco no tiene por qué ver un navegador escondido.
  const navegador = await puppeteer.launch({
    executablePath: ruta, headless: o.oculto ? true : false, defaultViewport: null,
    // --disable-gpu, como el robot TGR: abierto desde el arranque con Windows (programa sin ventana), Chrome con
    // GPU dejaba la ventana gris, sin dibujar (03-11-2026), y nadie podía entrar a mano en el modo sin clave.
    // 04-11-2026: además, que Chrome no frene la página aunque la crea de fondo u oculta (ver mostrarVentanas_).
    args: ['--no-first-run', '--disable-extensions', '--mute-audio', '--disable-gpu', '--window-size=1280,900',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
    timeout: receta.esperaMs, protocolTimeout: 90 * 1000
  });
  // El recorrido (04-11-2026): cada página, pestaña, paso y clic queda anotado, para saber DÓNDE se detuvo sin tener que
  // adivinar y gastar otro intento en el banco. Va al registro del PC (opciones.registro) y al diagnóstico.
  const info = { formulario: [], recorrido: [] };
  const registro = (m) => {
    const s = String(m || '').slice(0, 160);
    if (!s || info.recorrido[info.recorrido.length - 1] === s) return;
    info.recorrido.push(s);
    if (info.recorrido.length > 80) info.recorrido.shift();
    try { if (typeof o.registro === 'function') o.registro(s); } catch (e) { /* */ }
  };
  const paso = (p) => { registro('paso: ' + p); alPaso(p); };
  const S = { navegador, page: null, vistas: new Set(), registro };
  const pid = !o.oculto && navegador.process() ? navegador.process().pid : 0;
  S.mostrar = async () => { const n = await mostrarVentanas_(pid); if (n > 0) registro('ventana del banco estaba oculta: se mostró (' + n + ')'); };
  let page = null;
  const bajadas = [];                       // las cartolas que ya bajaron (se entregan aunque después algo falle)
  try {
    const dialogo = info.dialogo = { texto: '', rutEmpresa: (datos && datos.rutEmpresa) || '', asistido: !clave, alPaso: paso };
    info.rutEmpresa = dialogo.rutEmpresa;
    // Cada pestaña que se use: avisos, páginas visitadas y clics grabados.
    S.preparar = async (p) => {
      p.on('dialog', (d) => { dialogo.texto = String(d.message() || 'aviso sin texto').slice(0, 200); registro('aviso del banco: ' + dialogo.texto.replace(/\d/g, '#')); d.dismiss().catch(() => null); });
      p.on('framenavigated', (f) => { if (f === p.mainFrame()) registro('página: ' + ruta_(f.url())); });
      p.on('console', (m) => { const t = m.text(); if (t.indexOf('__sigso_clic ') === 0) registro('clic: ' + t.slice(13)); });
      await p.evaluateOnNewDocument(grabarClics_).catch(() => null);
      await p.evaluate(grabarClics_).catch(() => null);
    };
    page = S.page = (await navegador.pages())[0] || await navegador.newPage();
    S.vistas.add(page);
    await S.preparar(page);
    const cdp = await page.target().createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });

    await ingresar_(S, receta, rut, clave, paso, dialogo, info);
    clave = ''; // ya se usó: no se vuelve a necesitar
    const primera = await irACartolas_(S, receta, paso);
    // 10-12-2026: lo más antiguo queda en las páginas siguientes de la lista (10 por página).
    let filas = await masPaginas_(S, receta, primera, periodo, registro);
    // 10-12-2026: la lista es de UN año. Si el rango, o la primera cartola del mes siguiente, cae en otro año, se lee
    // también la lista de ese año (nunca un año futuro).
    {
      const fin = hasta && hasta > periodo ? hasta : periodo;
      const [fy, fm] = fin.split('-').map(Number);
      const ultimo = Math.min(fm === 12 ? fy + 1 : fy, new Date().getFullYear());
      const base = S.anio;
      for (let a = +periodo.slice(0, 4); a <= ultimo; a++) {
        if (String(a) === base) continue;
        const otras = await cambiarAnio_(S, receta, a, periodo);
        if (otras) filas = filas.concat(otras);
      }
    }
    page = S.page;
    const disponibles = filas.slice(0, 60);
    info.filas = filas;
    const elegidas = elegir_(filas, periodo, hasta);
    if (!elegidas.length) {
      const meses = resumenMeses_(lista, [], [], filas);
      meses.forEach((m) => { try { alMes(m); } catch (e) { /* */ } });
      // 10-12-2026: también la más antigua que muestra (el BCI no lista todo el historial): así se sabe hasta dónde pedir.
      const vieja = filas.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))[0];
      const antes = vieja && periodo < String(vieja.fecha).slice(0, 7);
      return { estado: 'SIN_CARTOLAS', mensaje: 'El banco no tiene cartolas de ' + nombreRango + ' (la última es la N° ' + (filas[0] ? filas[0].numero + ' del ' + filas[0].fecha : '—') +
        (vieja ? '; la más antigua que muestra es la N° ' + vieja.numero + ' del ' + vieja.fecha : '') + ').' +
        (antes ? ' Las anteriores hay que pedirlas al banco o traerlas del Excel BANCOS.' : ' Si el mes no ha cerrado, sus movimientos aún no están en una cartola.') +
        (S.avisosAnio && S.avisosAnio.length ? ' (' + S.avisosAnio.join('; ') + ')' : ''), archivos: [], disponibles, meses };
    }
    const archivos = bajadas;
    const faltaron = info.faltaron = [];
    let enLista = true, seguidas = 0;
    const avisados = new Set();
    // Un mes queda listo cuando ya se pasó a una cartola de un mes posterior: se avisa al tiro (la pantalla lo pinta).
    const avisarHasta = (fecha) => resumenMeses_(lista, archivos, faltaron, filas)
      .filter((m) => !avisados.has(m.periodo) && (m.periodo + '-31') < fecha && m.periodo !== lista[lista.length - 1])
      .forEach((m) => { avisados.add(m.periodo); try { alMes(m); } catch (e) { /* */ } });
    for (let i = 0; i < elegidas.length; i++) {
      const c = elegidas[i];
      avisarHasta(c.fecha);
      paso('Cartola ' + (i + 1) + ' de ' + elegidas.length + ' · N° ' + c.numero + ' del ' + c.fecha.split('-').reverse().join('-'));
      // Una cartola que no baja no detiene el resto: se intenta otra vez desde la lista y, si vuelve a fallar, se anota y
      // se sigue con la siguiente. Dos cartolas seguidas que fallan = la sesión del banco se cayó: se detiene ahí.
      let bajo = false, error = null;
      for (let intento = 0; intento < 2 && !bajo; intento++) {
        try {
          await bajarUna_(c, !enLista || intento > 0);
          bajo = true;
        } catch (e) {
          if (!(e instanceof Detencion) || /CAPTCHA|CLAVE_INVALIDA|AVISO/.test(e.estado)) throw e;
          error = e; enLista = false;
          registro('cartola N° ' + c.numero + ': ' + e.estado + (intento ? ' (segunda vez)' : ' · se vuelve a intentar desde la lista'));
        }
      }
      if (bajo) { seguidas = 0; continue; }
      faltaron.push(c);
      if (++seguidas >= 2) throw error;
    }
    const meses = resumenMeses_(lista, archivos, faltaron, filas);
    meses.filter((m) => !avisados.has(m.periodo)).forEach((m) => { try { alMes(m); } catch (e) { /* */ } });
    // 10-12-2026: con la sesión abierta, los documentos que dicen quién pagó (aparte de las cartolas: no tienen N°).
    const docs = datos.documentos === false ? [] : await extras_(S, receta, paso, registro, dir, nombreRango, alArchivo);
    paso('Cerrando la sesión del banco');
    if (await clicTexto_(S.page, receta.salir)) await espera_(2500);
    const n = archivos.length;
    return { estado: 'OK', mensaje: n + (n === 1 ? ' cartola descargada' : ' cartolas descargadas') + (lista.length > 1 ? ' de ' + nombreRango : '') + (faltaron.length ? '; no se pudo bajar la N° ' + faltaron.map((f) => f.numero).join(', ') : '') +
      (docs.length ? ' y ' + docs.map((d) => d.nombre.replace(/ BCI .*$/, '').toLowerCase()).join(' y ') : '') + '.', archivos: archivos.concat(docs), disponibles, meses };

    /** Abre una cartola de la lista y baja su Excel. `volver`: primero regresa a la lista por el menú. */
    async function bajarUna_(c, volver) {
      if (volver) {
        // De vuelta a la lista por el menú «Cartola Histórica» (04-11-2026: el portal real vive en un recuadro y
        // «atrás» del navegador no volvía a la lista de forma confiable). La sesión sigue abierta.
        await irACartolas_(S, receta, () => {});
      }
      await irAPagina_(S, receta, c);
      const pagLista = S.page;
      // «Ver detalles» con paciencia (04-11-2026: el robot apretó en el mismo segundo en que apareció la lista, aún
      // cargando, y se rindió al primer intento). Cada 3 s vuelve a apretar, alternando clic del mouse y clic directo,
      // hasta que aparece el detalle (puede abrirse en la misma pestaña o en otra).
      const exportarAntes = await hayTexto_(S.page, receta.exportar);
      let intentos = 0, ultimo = 0;
      await hasta_(async () => {
        await adoptar_(S);
        if (intentos && await hayTexto_(S.page, receta.exportar) && (!exportarAntes || S.page !== pagLista || await hayTexto_(S.page, receta.detalle))) return true;
        if (Date.now() - ultimo > 3000) {
          ultimo = Date.now(); intentos++;
          const ok = intentos % 2 ? await clic_(S.page, flechaDe_, c.numero, c.fecha) : await clicDirecto_(S.page, flechaDe_, c.numero, c.fecha);
          if (intentos > 1) registro('abriendo la cartola N° ' + c.numero + ': intento ' + intentos + (ok ? '' : ' (aún no se ve «Ver detalles»)'));
        }
        return false;
      }, receta.esperaMs, 'detalle de la cartola N° ' + c.numero).catch((e) => {
        if (e.estado !== 'SIN_RESPUESTA') throw e;
        throw new Detencion('PAGINA_DISTINTA', 'No se pudo abrir la cartola N° ' + c.numero + ' («Ver detalles»; ' + intentos + ' intentos).');
      });
      const antes = new Set(fs.readdirSync(dir));
      await clicTexto_(S.page, receta.exportar);
      await hasta_(() => clicTexto_(S.page, receta.descargarExcel), 10000, 'opción «Descargar Excel»');
      const p = await descarga_(dir, antes, receta.descargaMs);
      const buf = fs.readFileSync(p);
      if (buf.length > MAX_BYTES) throw new Detencion('SIN_DESCARGA', 'El Excel de la cartola N° ' + c.numero + ' es demasiado grande.');
      const ext = (/\.(xlsx|xls)$/i.exec(p) || ['', 'xlsx'])[1].toLowerCase();
      const archivo = { nombre: 'Cartola BCI N° ' + c.numero + ' del ' + c.fecha + '.' + ext, numero: c.numero, fecha: c.fecha, base64: buf.toString('base64') };
      archivos.push(archivo);
      fs.unlinkSync(p);
      registro('cartola N° ' + c.numero + ' descargada');
      // Se entrega apenas baja (12-11-2026): si algo falla después, lo ya bajado no se pierde y la pantalla lo muestra.
      try { await alArchivo(archivo); } catch (e) { /* se entrega al final */ }
      if (S.page !== pagLista && !pagLista.isClosed()) { await S.page.close().catch(() => null); S.page = pagLista; enLista = true; } else enLista = false;
    }
  } catch (e) {
    const estado = e instanceof Detencion ? e.estado : 'ERROR';
    const mensaje = e instanceof Detencion ? e.message : 'El robot no pudo terminar: ' + String((e && e.message) || e).slice(0, 200);
    registro('se detuvo: ' + estado);
    const actual = S.page || page;
    const diagnostico = actual ? await diagnostico_(actual, info) : null;
    if (actual) { try { await clicTexto_(actual, receta.salir); await espera_(1500); } catch (x) { /* */ } }
    // Lo ya descargado no se pierde (04-11-2026: la N° 021 bajó bien y se descartó porque la 022 falló): se entrega
    // como resultado bueno, diciendo qué faltó.
    const meses = info.filas ? resumenMeses_(lista, bajadas, (info.faltaron || []).concat(elegir_(info.filas, periodo, hasta).filter((c) => !bajadas.some((a) => a.numero === c.numero && a.fecha === c.fecha) && !(info.faltaron || []).includes(c))), info.filas) : [];
    if (bajadas.length) {
      return { estado: 'OK', mensaje: bajadas.length + (bajadas.length === 1 ? ' cartola descargada' : ' cartolas descargadas') + '; las demás no se pudieron traer: ' + mensaje, archivos: bajadas, disponibles: [], diagnostico, meses };
    }
    return { estado, mensaje, archivos: [], diagnostico, meses };
  } finally {
    clave = '';
    await navegador.close().catch(() => null);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ }
  }
}

// Las piezas de navegación también las usa el robot del SII (robotSii.js): un solo lugar para lo aprendido en el PC de
// la oficina (ventana oculta, pestañas nuevas, clics con paciencia, recorrido sin datos).
const piezas = { Detencion, espera_, hasta_, ruta_, host_, buscarTexto_, hayCaptcha_, hayCaptchaInvisible_, avisoVisible_, camposIngreso_,
  enAlguno_, elemento_, clic_, clicDirecto_, clicTexto_, hayTexto_, grabarClics_, escribir_, rutEscrito_, mostrarVentanas_, adoptar_, diagnostico_ };

module.exports = { traerCartolas, elegir_, meses_, resumenMeses_, rutTeclas_, RECETA, MAX_CARTOLAS, MAX_MESES, piezas, disponible: () => !!PdfChromium.rutaChrome() };
