'use strict';

/**
 * app.js — nucleo HTTP del backend Node de SIGSO (nuevo ecosistema).
 *
 * Reemplaza el doGet/doPost de Apps Script. Se separa de index.js (que solo
 * hace listen) para poder probarlo sin abrir un puerto fijo: los tests crean
 * el servidor y lo atan al puerto 0 (efimero).
 *
 * Contrato de respuesta identico al de Apps Script: SIEMPRE { ok, data } en
 * exito y { ok:false, error } en fallo. Asi el frontend (api.js) no distingue
 * de donde viene la respuesta y la migracion es transparente para el.
 *
 * Sin dependencias externas: solo modulos nativos de Node. El despliegue no
 * necesita `npm install` -- copiar los .js basta.
 */

const http = require('node:http');
const { ejecutarAccion, resolverContextoPortal_ } = require('./router');
const { vetada_ } = require('../logica/modulosOcultos');
const OficinaVirtual = require('../logica/oficinaVirtual');
const { VERSION_BACKEND } = require('../logica/sistema');
const ArchivosSolicitud = require('../logica/archivosSolicitud');
const Respaldo = require('../logica/respaldoDocumental');
const Asistente = require('../logica/asistente');

// Unica fuente de verdad: backend/logica/sistema.js (que tambien la usa
// para getEstadoSistema, el panel de diagnostico de Administracion).
const VERSION_API = VERSION_BACKEND;
const ARRANCADO_EN = new Date().toISOString();

// Cuerpo binario con tope (subida de Respaldo documental): corta apenas pasa
// `max` bytes, sin juntar en memoria más de lo permitido. null = se pasó.
function leerBinario_(req, max) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0, pasado = false;
    req.on('data', (chunk) => {
      if (pasado) return;
      total += chunk.length;
      if (total > max) { pasado = true; partes.length = 0; return; }
      partes.push(chunk);
    });
    req.on('end', () => resolve(pasado ? null : Buffer.concat(partes)));
    req.on('error', reject);
  });
}

function leerCuerpo_(req) {
  return new Promise((resolve, reject) => {
    let datos = '';
    req.on('data', (chunk) => { datos += chunk; });
    req.on('end', () => {
      if (!datos) return resolve({});
      try { resolve(JSON.parse(datos)); }
      catch (err) { reject(new Error('JSON invalido en el cuerpo de la peticion')); }
    });
    req.on('error', reject);
  });
}

// index.js escucha SOLO en 127.0.0.1, siempre detras de Caddy (ver su propia
// cabecera) -- el proceso nunca recibe una conexion directa de internet, asi
// que X-Forwarded-For (que Caddy si fija) es confiable acá. Sin esto, la
// unica IP que Node ve es siempre 127.0.0.1 (la de Caddy), inutil para
// distinguir un cliente de otro.
function ipCliente_(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.socket && req.socket.remoteAddress || '';
}

function responderJson(res, codigo, payload, msServidor) {
  const cuerpo = JSON.stringify(payload);
  const cabeceras = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(cuerpo),
    // El frontend vive en otro origen (GitHub Pages / ctrly.cl); permitir CORS
    // para las llamadas de la plataforma. Se restringira por origen cuando el
    // dominio final este fijo.
    'Access-Control-Allow-Origin': '*',
    // Authorization / X-Api-Key: la API de videos de la Biblioteca (bibliotecaApi.js).
    // X-Respaldo-*: la subida binaria del enlace de Respaldo documental (respaldoDocumental.js).
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key, If-None-Match, X-Respaldo-Token, X-Respaldo-Item, X-Respaldo-Nombre, X-Respaldo-Clave',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    // El navegador guarda la respuesta al «preflight» un día: la subida de cada
    // archivo del Respaldo no paga un viaje de más (en el celular se nota).
    'Access-Control-Max-Age': '86400',
    // Medición (SigsoPerf en api.js): cuánto del tiempo de una llamada fue
    // trabajo del servidor y cuánto red. Solo un número, sin datos.
    'Access-Control-Expose-Headers': 'X-Server-Ms, ETag',
    'Timing-Allow-Origin': '*'
  };
  if (msServidor != null) cabeceras['X-Server-Ms'] = String(msServidor);
  res.writeHead(codigo, cabeceras);
  res.end(cuerpo);
}

async function manejar(req, res, db) {
  const url = new URL(req.url, 'http://localhost');
  const ruta = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') {
    return responderJson(res, 204, {});
  }

  // Salud / smoke-test. Mismo rol que el doGet de Apps Script: confirma que el
  // servicio esta vivo sin necesidad de login.
  if (req.method === 'GET' && (ruta === '/' || ruta === '/v1/estado')) {
    return responderJson(res, 200, {
      ok: true,
      data: {
        servicio: 'SIGSO API',
        estado: 'activo',
        version: VERSION_API,
        node: process.version,
        arrancado_en: ARRANCADO_EN,
        ts: new Date().toISOString()
      }
    });
  }

  // Equivalente del doPost de Apps Script: un solo endpoint, la accion viaja
  // en el cuerpo. La identidad se resuelve server-side a partir de
  // data.portal_token (ver router.js) -- el cliente nunca declara su propio
  // rol.
  if (req.method === 'POST' && ruta === '/v1/accion') {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const cuerpo = await leerCuerpo_(req);
    const inicio = process.hrtime.bigint();
    const { status, body } = await ejecutarAccion(db, cuerpo.action, cuerpo.data, { ip: ipCliente_(req), ua: String(req.headers['user-agent'] || '').slice(0, 300) });
    const ms = Math.round(Number(process.hrtime.bigint() - inicio) / 1e5) / 10;
    return responderJson(res, status, body, ms);
  }

  // Oficina virtual en vivo (2026-11-26): canal abierto por el que el servidor
  // empuja a cada oficina la posición de quienes mueven su mono, apenas llega.
  // Mismo modelo que el Asistente: POST con portal_token en el cuerpo (nunca en
  // la URL) y respuesta text/event-stream. Un comentario cada 15 s lo mantiene vivo.
  if (req.method === 'POST' && ruta === '/v1/oficina/vivo') {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const cuerpo = await leerCuerpo_(req);
    const contexto = resolverContextoPortal_(db, cuerpo.portal_token);
    if (!contexto) return responderJson(res, 403, { ok: false, error: 'forbidden', message: 'Sesión inválida o expirada. Ingresa de nuevo.' });
    const quitado = vetada_('presenciaOficina', contexto);
    if (quitado) return responderJson(res, 403, { ok: false, error: 'forbidden', message: quitado.message });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    const emitir = (ev) => { if (!res.writableEnded && !res.destroyed) res.write('data: ' + JSON.stringify(ev) + '\n\n'); };
    const cerrar = OficinaVirtual.suscribir(db, contexto, emitir);
    const latido = setInterval(() => { if (!res.writableEnded && !res.destroyed) res.write(': ping\n\n'); }, 15000);
    res.on('close', () => { clearInterval(latido); cerrar(); });
    return;
  }

  // Asistente SIGSO (2026-11-11): la respuesta llega EN VIVO (text/event-stream,
  // un evento JSON por línea "data: ..."), así la persona ve el texto mientras
  // se escribe y qué está consultando. La identidad sale de portal_token, igual
  // que en /v1/accion (ver asistente.js).
  if (req.method === 'POST' && ruta === '/v1/asistente') {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const cuerpo = await leerCuerpo_(req);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    const control = new AbortController();
    res.on('close', () => { if (!res.writableEnded) control.abort(); });
    const emitir = (ev) => { if (!res.writableEnded && !res.destroyed) res.write('data: ' + JSON.stringify(ev) + '\n\n'); };
    try {
      await Asistente.conversar(db, cuerpo, emitir, { senal: control.signal });
    } catch (err) {
      console.error('asistente: error no capturado:', err);
      emitir({ tipo: 'error', mensaje: 'Error interno del servidor.' });
    }
    return res.end();
  }

  // Enlace del testimonio del podcast (07-12): vista previa con el nombre y la
  // portada de YouTube del invitado para WhatsApp/correo; lleva a testimonio.html.
  const mTes = req.method === 'GET' && ruta.match(/^\/t\/([\w-]{1,60})$/);
  if (mTes) {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const html = await require('../logica/podcastTestimonios').vistaPreviaHtml(db, mTes[1]);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; img-src https:; style-src 'unsafe-inline'"
    });
    return res.end(html);
  }

  // Verificación pública de un certificado de capacitación (2026-12-08,
  // logica/bibliotecaEvaluaciones.js): sin sesión, muestra solo nombre, capacitación,
  // fecha y folio de quien tiene el código impreso en el certificado.
  const mCert = req.method === 'GET' && ruta.match(/^\/v1\/certificado\/([A-Za-z0-9-]{1,20})$/);
  if (mCert) {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const html = require('../logica/bibliotecaEvaluaciones').verificarHtml(db, mCert[1]);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
    });
    return res.end(html);
  }

  // API de videos de la Biblioteca (2026-12-07, logica/bibliotecaApi.js): solo
  // lectura, con clave de API en la cabecera. ETag: si nada cambió, 304 sin cuerpo.
  const mVideos = req.method === 'GET' && ruta.match(/^\/v1\/biblioteca\/videos(?:\/([\w-]{1,20}))?$/);
  if (mVideos) {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const BibliotecaApi = require('../logica/bibliotecaApi');
    const acceso = BibliotecaApi.autenticar(db, req.headers);
    if (acceso.error) return responderJson(res, acceso.status, { ok: false, error: acceso.error });
    // Lo interno sale solo si la clave lo tiene permitido (Biblioteca › Catálogo › Acceso por API).
    const opciones = { interno: BibliotecaApi.incluyeInterno_(acceso.clave) };
    const r = mVideos[1] ? BibliotecaApi.uno(db, mVideos[1], opciones)
      : BibliotecaApi.listar(db, { empresa: url.searchParams.get('empresa'), tipo: url.searchParams.get('tipo'), uso: url.searchParams.get('uso'), desde: url.searchParams.get('desde') }, opciones);
    if (r.error) return responderJson(res, r.status, { ok: false, error: r.error });
    // El ETag no considera «generado_en» (cambia en cada pedido y anularía el 304).
    const sinHora = Object.assign({}, r.data); delete sinHora.generado_en;
    const etag = 'W/"' + require('node:crypto').createHash('sha1').update(JSON.stringify(sinHora)).digest('base64url') + '"';
    const comunes = { 'ETag': etag, 'Cache-Control': 'private, max-age=60', 'Vary': 'Authorization, X-Api-Key', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'ETag' };
    if (String(req.headers['if-none-match'] || '') === etag) { res.writeHead(304, comunes); return res.end(); }
    const cuerpo = JSON.stringify({ ok: true, data: r.data });
    res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(cuerpo) }, comunes));
    return res.end(cuerpo);
  }

  // Respaldo documental (v17): el cliente sube con el enlace del pedido, un
  // archivo por petición, en BINARIO (sin base64: un 33 % menos y sin juntar el
  // JSON en memoria), con tope de tamaño. Lo que identifica es el token del
  // pedido; tipo, cupos y topes los valida respaldoDocumental.js.
  if (req.method === 'POST' && ruta === '/v1/respaldo/subir') {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const buffer = await leerBinario_(req, Respaldo.MAX_ARCHIVO);
    if (!buffer) return responderJson(res, 413, { ok: false, error: 'validation', message: 'El archivo pesa más de ' + (Respaldo.MAX_ARCHIVO / 1048576) + ' MB.' });
    let nombre = '';
    try { nombre = decodeURIComponent(String(req.headers['x-respaldo-nombre'] || '')); } catch (e) { nombre = ''; }
    const resultado = await Respaldo.publicoSubir(db, {
      t: String(req.headers['x-respaldo-token'] || ''), item_id: String(req.headers['x-respaldo-item'] || ''),
      clave: String(req.headers['x-respaldo-clave'] || ''), nombre, buffer
    }, { ip: ipCliente_(req), ua: String(req.headers['user-agent'] || '').slice(0, 300) });
    if (resultado && resultado._validationError) return responderJson(res, 400, { ok: false, error: 'validation', message: resultado.message, fields: resultado.fields });
    return responderJson(res, 200, { ok: true, data: resultado });
  }
  // Respaldo documental v18: un pedido, o el expediente de un cliente (todo o un año), en
  // un ZIP ordenado. Con sesión (portal_token en el cuerpo, nunca en la URL) y el módulo.
  // Cuerpo text/plain como el resto de la API: sin «preflight».
  if (req.method === 'POST' && ruta === '/v1/respaldo/zip') {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    let cuerpo;
    try { cuerpo = await leerCuerpo_(req); } catch (e) { return responderJson(res, 400, { ok: false, error: 'validation', message: 'Petición inválida.' }); }
    const contexto = resolverContextoPortal_(db, cuerpo.portal_token);
    if (!contexto) return responderJson(res, 403, { ok: false, error: 'forbidden', message: 'Sesión inválida o expirada. Ingresa de nuevo.' });
    const quitado = vetada_('respaldoExpediente', contexto);
    if (quitado) return responderJson(res, 403, { ok: false, error: 'forbidden', message: quitado.message });
    const r = await Respaldo.armarZip(db, cuerpo.data || {}, contexto);
    if (r && r._forbidden) return responderJson(res, 403, { ok: false, error: 'forbidden', message: r.message });
    if (r && r._validationError) return responderJson(res, 400, { ok: false, error: 'validation', message: r.message });
    res.writeHead(200, {
      'Content-Type': 'application/zip', 'Content-Length': r.buffer.length,
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(r.nombre),
      'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Disposition',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
    });
    return res.end(r.buffer);
  }
  // Los archivos del respaldo, para el equipo (la URL con llave sale solo en el detalle del pedido).
  const mRespaldo = req.method === 'GET' && ruta.match(/^\/v1\/respaldo\/archivo\/([0-9a-f-]{36})$/);
  if (mRespaldo) {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const archivo = await Respaldo.servirArchivo(db, mRespaldo[1], url.searchParams.get('k'));
    if (!archivo) return responderJson(res, 404, { ok: false, error: 'Archivo no encontrado' });
    // Se ven en el navegador las imágenes que todos muestran y el PDF; el resto (HEIC,
    // Office, XML, CSV, TXT) se descarga. Nada corre como página del dominio de la API.
    const enLinea = /^image\/(jpeg|png|gif|webp)$/.test(archivo.mime) || archivo.mime === 'application/pdf';
    const forzarDescarga = url.searchParams.get('d') === '1';
    const cab = {
      'Content-Type': archivo.mime || 'application/octet-stream',
      'Content-Length': archivo.buffer.length,
      'Content-Disposition': (enLinea && !forzarDescarga ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(archivo.nombre),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
      'Referrer-Policy': 'no-referrer'
    };
    if (archivo.mime !== 'application/pdf') cab['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";
    res.writeHead(200, cab);
    return res.end(archivo.buffer);
  }

  // Adjuntos de solicitudes (reemplazo de los enlaces de Drive): la URL que
  // guarda ARCHIVOS trae una llave propia por archivo -- ver
  // logica/archivosSolicitud.js. Sin llave válida, el mismo 404 que si no
  // existiera. El archivo se sirve aislado (sandbox + nosniff): nunca corre
  // como página del dominio de la API.
  const mArchivo = req.method === 'GET' && ruta.match(/^\/v1\/archivo\/([0-9a-f-]{36})$/);
  if (mArchivo) {
    if (!db) return responderJson(res, 500, { ok: false, error: 'Servidor sin base de datos configurada' });
    const archivo = await ArchivosSolicitud.servirArchivo(db, mArchivo[1], url.searchParams.get('k'));
    if (!archivo) return responderJson(res, 404, { ok: false, error: 'Archivo no encontrado' });
    // Solo se sirven los tipos de la lista blanca de subida (imagen, PDF,
    // Office). Imagen y PDF se abren en el navegador; Office se descarga. El
    // `sandbox` de CSP va solo en imágenes: Chrome bloquea su visor de PDF
    // cuando la respuesta viene con sandbox.
    const enLinea = /^image\//.test(archivo.mime) || archivo.mime === 'application/pdf';
    const cabeceras = {
      'Content-Type': archivo.mime || 'application/octet-stream',
      'Content-Length': archivo.buffer.length,
      'Content-Disposition': (enLinea ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(archivo.nombre),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
      'Referrer-Policy': 'no-referrer'
    };
    // Imágenes: la plataforma las dibuja en un canvas (portada sugerida del
    // podcast), lo que exige CORS. No abre nada nuevo: la llave va en la URL y
    // quien la tiene ya podía abrir la imagen.
    if (/^image\//.test(archivo.mime)) cabeceras['Access-Control-Allow-Origin'] = '*';
    // img-src 'self' y style-src 'unsafe-inline': el visor de imágenes del propio
    // navegador (centrar, ajustar a la pantalla) es una página con estilos en línea
    // que carga la imagen misma; sin esto Safari/Firefox la muestran mal o en blanco.
    // Scripts siguen prohibidos (default-src 'none' + sandbox).
    if (/^image\//.test(archivo.mime)) cabeceras['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";
    // Video y audio (testimonios del podcast, 07-12): se reproducen en la página
    // y aceptan rangos (Safari no reproduce un video sin ellos, y así se puede adelantar).
    if (/^(video|audio)\//.test(archivo.mime)) {
      cabeceras['Content-Disposition'] = "inline; filename*=UTF-8''" + encodeURIComponent(archivo.nombre);
      cabeceras['Content-Security-Policy'] = "sandbox; default-src 'none'; media-src 'self'";
      cabeceras['Accept-Ranges'] = 'bytes';
      const total = archivo.buffer.length;
      const rango = String(req.headers.range || '').match(/^bytes=(\d*)-(\d*)$/);
      if (rango && (rango[1] || rango[2])) {
        let ini = rango[1] ? Number(rango[1]) : Math.max(0, total - Number(rango[2]));
        let fin = rango[1] && rango[2] ? Math.min(Number(rango[2]), total - 1) : total - 1;
        if (ini >= total || ini > fin) {
          res.writeHead(416, { 'Content-Range': 'bytes */' + total });
          return res.end();
        }
        cabeceras['Content-Range'] = 'bytes ' + ini + '-' + fin + '/' + total;
        cabeceras['Content-Length'] = fin - ini + 1;
        res.writeHead(206, cabeceras);
        return res.end(archivo.buffer.subarray(ini, fin + 1));
      }
    }
    res.writeHead(200, cabeceras);
    return res.end(archivo.buffer);
  }

  return responderJson(res, 404, { ok: false, error: 'Ruta no encontrada: ' + ruta });
}

function crearServidor(db) {
  return http.createServer((req, res) => {
    manejar(req, res, db).catch((err) => {
      console.error('error no capturado en la peticion:', err);
      if (!res.headersSent) responderJson(res, 500, { ok: false, error: 'Error interno del servidor' });
    });
  });
}

module.exports = { crearServidor, manejar, responderJson, VERSION_API };
