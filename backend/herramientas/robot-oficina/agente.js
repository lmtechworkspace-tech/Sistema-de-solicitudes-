#!/usr/bin/env node
'use strict';

/**
 * Robot TGR de la oficina (2026-10-02).
 *
 * La TGR rechaza las conexiones del servidor de SIGSO (403), así que el robot
 * corre en un PC de la oficina, con la misma conexión a internet que usa el
 * equipo. Este programa:
 *  1. le pregunta a SIGSO si hay una revisión pendiente (la consulta queda
 *     abierta hasta 20 s; no se abre ningún puerto en este PC);
 *  2. si la hay, entra a la TGR con el RUT y la clave que escribió la persona
 *     en SIGSO (robotTgr.js: un intento, se detiene ante verificación por
 *     correo, cambio de clave, CAPTCHA o bloqueo; no se disfraza);
 *  3. devuelve las cuotas leídas a SIGSO, donde se revisan antes de aplicar.
 * La clave solo existe en memoria durante la revisión: no se escribe en el
 * disco ni en la consola. Tampoco las capturas de diagnóstico (van a SIGSO).
 *
 * POR LOTE (2026-10-05): si SIGSO le entrega varios clientes, los recorre uno
 * tras otro con una pausa entre cada uno; cada clave se borra apenas se usa, y
 * ante un bloqueo o CAPTCHA de la TGR detiene el resto del lote.
 *
 * CARTOLAS DEL BCI (2026-11-03): el mismo programa trae, cuando Finanzas lo pide, los Excel de las cartolas de un mes
 * del Banco en Línea Pyme (robotBci.js). Solo entra a Cuentas › Cartola Histórica: nunca a transferir ni a pagar.
 *
 * SE ACTUALIZA SOLO (2026-11-09): entre pedido y pedido, cada 15 minutos, revisa si hay una versión nueva publicada de
 * su rama (actualizar.js: solo avanza, nunca pisa cambios locales); si la hay, la trae y se reinicia (el arranque con
 * Windows lo vuelve a abrir en 30 s). Abierto a mano en una consola, solo avisa. `--sin-actualizar` lo apaga.
 *
 * Uso (desde la carpeta del proyecto SIGSO):
 *   node backend/herramientas/robot-oficina/agente.js configurar       (una vez: pega la llave)
 *   node backend/herramientas/robot-oficina/agente.js                  (dejar abierto)
 *   node backend/herramientas/robot-oficina/agente.js --ventana        (piloto: se ve el navegador)
 *   node backend/herramientas/robot-oficina/agente.js instalar-inicio  (que arranque solo con Windows)
 *   node backend/herramientas/robot-oficina/agente.js quitar-inicio    (deja de arrancar solo y lo detiene)
 *   node backend/herramientas/robot-oficina/agente.js estado           (¿está instalado y corriendo?)
 * Ver LEEME.md.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const Robot = require('../../logica/robotTgr');
const RobotBci = require('../../logica/robotBci');
const RobotSii = require('../../logica/robotSii');
const Actualizar = require('./actualizar');

const URL_SIGSO = 'https://api.ctrly.cl/v1/accion';
const CARPETA = process.env.SIGSO_ROBOT_CARPETA || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.config'), 'SIGSO');
const RUTA_CONFIG = process.env.SIGSO_ROBOT_CONFIG || path.join(CARPETA, 'robot-oficina.json');
const RUTA_LOG = path.join(CARPETA, 'robot-oficina.log');
const RUTA_CANDADO = path.join(CARPETA, 'robot-oficina.lock');
const PROYECTO = path.resolve(__dirname, '..', '..', '..');
// Arranque con Windows: la carpeta Inicio del usuario (no necesita permisos de administrador).
const CARPETA_INICIO = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
// En Inicio queda un acceso directo; el script que abre el robot sin ventana vive en CARPETA.
const ACCESO_INICIO = path.join(CARPETA_INICIO, 'SIGSO Robot TGR.lnk');
const ARRANQUE_VIEJO = path.join(CARPETA_INICIO, 'SIGSO Robot TGR.vbs');   // versión anterior del instalador
const ARRANQUE_VBS = path.join(CARPETA, 'robot-oficina.vbs');
const LANZADOR_CMD = path.join(CARPETA, 'robot-oficina.cmd');
const args = process.argv.slice(2);
const OCULTO = args.includes('--oculto');      // lo inicia el arranque con Windows: sin consola, al registro
// Salidas que el lanzador NO debe reintentar (configuración, llave, otro robot ya corriendo).
const SALIDA_DEFINITIVA = 2;
const ACTUALIZAR_CADA_MS = 15 * 60 * 1000;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hora = () => new Date().toLocaleString('es-CL');
/** A la consola y, siempre, al registro (nunca claves: solo estados y RUT). */
function log(m) {
  const linea = '[' + hora() + '] ' + m;
  if (!OCULTO) console.log(linea);
  try {
    fs.mkdirSync(CARPETA, { recursive: true });
    try { if (fs.statSync(RUTA_LOG).size > 1024 * 1024) fs.renameSync(RUTA_LOG, RUTA_LOG + '.1'); } catch (e) { /* no existe aún */ }
    fs.appendFileSync(RUTA_LOG, linea + '\n');
  } catch (e) { /* sin registro no se detiene el robot */ }
}
function existe_(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
/**
 * ¿El número del candado es de verdad un robot corriendo? (10-12-2026) Antes bastaba con que existiera un proceso con
 * ese número. Tras reiniciar el PC, Windows le dio el mismo número (17020) al propio lanzador del robot (cmd.exe):
 * el robot creyó que ya había otro, se cerró «para siempre» y la tarjeta quedó «sin conexión». Ahora solo cuenta un
 * node que corre agente.js; si no se puede averiguar, se mantiene lo de antes (no arrancar dos robots).
 */
function vivo(pid) {
  if (!existe_(pid)) return false;
  if (process.platform !== 'win32') return true;
  try {
    const cmd = require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-Command',
      '$p = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $env:SIGSO_PID); if ($p) { $p.Name + "|" + $p.CommandLine }'],
    { encoding: 'utf8', timeout: 15000, windowsHide: true, env: Object.assign({}, process.env, { SIGSO_PID: String(Number(pid)) }) }).trim();
    if (!cmd) return false;
    return esRobot_(cmd);
  } catch (e) { return true; }
}
/** «nombre|línea de comando» de un proceso → ¿es este robot? */
function esRobot_(txt) { const [nombre, ...resto] = String(txt).split('|'); return /^node(\.exe)?$/i.test(nombre.trim()) && /agente\.js/i.test(resto.join('|')); }
/** Un solo robot por PC: si ya hay uno corriendo (a mano o con Windows), este no parte. */
function tomarCandado() {
  fs.mkdirSync(CARPETA, { recursive: true });
  try {
    const otro = Number(fs.readFileSync(RUTA_CANDADO, 'utf8'));
    if (otro && otro !== process.pid && vivo(otro)) return otro;
  } catch (e) { /* sin candado */ }
  fs.writeFileSync(RUTA_CANDADO, String(process.pid));
  const soltar = () => { try { if (Number(fs.readFileSync(RUTA_CANDADO, 'utf8')) === process.pid) fs.unlinkSync(RUTA_CANDADO); } catch (e) { /* */ } };
  process.on('exit', soltar);
  ['SIGINT', 'SIGTERM', 'SIGBREAK'].forEach((sg) => process.on(sg, () => { log('Robot detenido.'); process.exit(0); }));
  return 0;
}

function leerConfig() {
  try { return JSON.parse(fs.readFileSync(RUTA_CONFIG, 'utf8')); } catch (e) { return null; }
}
function preguntar(texto, oculto) {
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) process.stdout.write(s); else process.stdout.write(s.replace(/[^\r\n]/g, '*')); };
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); ok(r.trim()); });
  });
}

async function configurar() {
  console.log('Robot TGR de la oficina · configuración');
  console.log('La llave se crea en SIGSO: Control interno › Convenios y postergaciones › Seguimiento de cuotas TGR › Recibir desde la TGR › "Robot de la oficina" (solo administrador).');
  const llave = await preguntar('Pega la llave del robot (empieza con sgr_): ', true);
  if (!/^sgr_[A-Za-z0-9_-]{40,}$/.test(llave)) { console.log('Esa no parece una llave del robot. No se guardó nada.'); process.exit(1); }
  let url = (await preguntar('Dirección de SIGSO (presiona Enter para usar ' + URL_SIGSO + '): ')) || URL_SIGSO;
  if (!/^https?:\/\/[^\s]+$/.test(url)) {
    console.log('Eso no es una dirección web: se usa ' + URL_SIGSO + '.');
    url = URL_SIGSO;
  }
  fs.mkdirSync(path.dirname(RUTA_CONFIG), { recursive: true });
  fs.writeFileSync(RUTA_CONFIG, JSON.stringify({ url, llave }, null, 2), { mode: 0o600 });
  console.log('Guardado en ' + RUTA_CONFIG + ' (fuera de OneDrive). Ahora inicia el robot con:');
  console.log('  node backend/herramientas/robot-oficina/agente.js');
}

async function llamar(cfg, action, data, ms) {
  const r = await fetch(cfg.url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, data: Object.assign({ agente_token: cfg.llave }, data || {}) }),
    signal: AbortSignal.timeout(ms || 40000)
  });
  return r.json();
}

/** Solo para probar contra un sitio local que imita la TGR (nunca otro host). */
function recetaDePrueba() {
  const i = args.indexOf('--prueba-tgr');
  if (i === -1) return null;
  const u = String(args[i + 1] || '');
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(u)) { console.log('--prueba-tgr solo acepta un sitio local (http://localhost:PUERTO/...).'); process.exit(1); }
  return { inicio: u, hostsIngreso: ['127.0.0.1'], esperaMs: 10000 };
}

async function iniciar() {
  const cfg = leerConfig();
  if (!cfg || !cfg.llave) { log('Falta configurar el robot. Corre primero: node backend/herramientas/robot-oficina/agente.js configurar'); process.exit(SALIDA_DEFINITIVA); }
  if (!/^https?:\/\/[^\s]+$/.test(String(cfg.url || ''))) {
    log('La dirección de SIGSO guardada no es válida ("' + String(cfg.url).slice(0, 60) + '"). Vuelve a configurar y, cuando pregunte la dirección, presiona solo Enter: node backend/herramientas/robot-oficina/agente.js configurar');
    process.exit(SALIDA_DEFINITIVA);
  }
  const ventana = args.includes('--ventana');
  const receta = recetaDePrueba();
  if (!Robot.disponible()) { log('No se encontró Chrome ni Edge en este PC: el robot los necesita.'); process.exit(SALIDA_DEFINITIVA); }
  const otro = tomarCandado();
  if (otro) { log('Ya hay un robot corriendo en este PC (proceso ' + otro + '): no se inicia otro.'); process.exit(SALIDA_DEFINITIVA); }
  log('Robot de la oficina (TGR, cartolas BCI y ventas del SII) conectado a ' + cfg.url.replace(/\/v1\/accion$/, '') + (ventana ? ' (se verá el navegador)' : '') + '. Esperando pedidos… (Ctrl+C para detener)');
  let fallos = 0;
  let revisado = 0, avisado = '';
  const conQue = Actualizar.head(PROYECTO);   // la versión con que partió este programa
  for (;;) {
    // ¿Versión nueva publicada? Solo entre pedidos (nunca con un banco o el SII abiertos).
    if (!args.includes('--sin-actualizar') && Date.now() - revisado > ACTUALIZAR_CADA_MS) {
      revisado = Date.now();
      const a = Actualizar.revisar({ proyecto: PROYECTO });
      // También si alguien ya trajo la versión nueva a mano (`agente.js actualizar`) y este programa sigue con la anterior.
      if (a.estado === 'AL_DIA' && conQue && a.antes && a.antes !== conQue) { a.estado = 'ACTUALIZADO'; a.mensaje = 'La carpeta ya tiene una versión nueva (' + conQue.slice(0, 7) + ' → ' + a.antes.slice(0, 7) + ').'; }
      if (a.estado === 'ACTUALIZADO') {
        if (OCULTO) { log(a.mensaje + ' Reiniciando el robot con la versión nueva…'); process.exit(0); }
        log(a.mensaje + ' Cierra esta ventana (Ctrl+C) y vuelve a abrir el robot para usarla.');
      } else if (a.estado !== 'AL_DIA' && a.mensaje !== avisado) { avisado = a.mensaje; log(a.mensaje); }
    }
    let r;
    try { r = await llamar(cfg, 'robotAgenteTomar', { capacidades: 'lote,bci,sii,meses,parcial' }, 40000); } catch (e) {
      fallos++;
      if (fallos === 1 || fallos % 10 === 0) log('Sin conexión con SIGSO; reintento en 10 s.');
      await espera(10000);
      continue;
    }
    if (fallos) { log('Conexión con SIGSO recuperada.'); fallos = 0; }
    if (!r || r.ok === false) {
      if (r && r.error === 'forbidden') { log('SIGSO rechazó la llave de este equipo (¿fue dada de baja?). Vuelve a configurar.'); process.exit(SALIDA_DEFINITIVA); }
      await espera(10000);
      continue;
    }
    const lote = r.data && r.data.lote;
    if (lote && Array.isArray(lote.trabajos)) { await revisarLote(cfg, lote, { ventana, receta }); continue; }
    const tr = r.data && r.data.trabajo;
    if (!tr) continue;
    if (tr.tipo === 'BCI') { await traerCartolas(cfg, tr, { recetaBci: recetaBciDePrueba() }); continue; }
    if (tr.tipo === 'SII_VENTAS') { await traerVentas(cfg, tr, { recetaSii: recetaSiiDePrueba() }); continue; }
    log('Revisión recibida (RUT ' + tr.rut + '). Entrando a la TGR…');
    await revisarUno(cfg, tr, { ventana, receta });
  }
}

/** Una revisión: entra con la clave (y la suelta), entrega el resultado a SIGSO. */
async function revisarUno(cfg, tr, o) {
  let clave = tr.clave;
  tr.clave = '';
  let ultimo = 0;
  const res = await Robot.revisarCliente({ rut: tr.rut, clave }, {
    ventana: o.ventana, receta: o.receta || undefined,
    alPaso: (p) => {
      const ahora = Date.now();
      if (ahora - ultimo < 800) return;
      ultimo = ahora;
      llamar(cfg, 'robotAgentePaso', { trabajo_id: tr.trabajo_id, paso: p }, 10000).catch(() => null);
    }
  }).catch((e) => ({ estado: 'ERROR', mensaje: 'El robot falló en el PC: ' + String((e && e.message) || e).slice(0, 200), convenios: [] }));
  clave = '';
  const entregado = await entregar(cfg, tr.trabajo_id, res);
  log('Revisión terminada (RUT ' + tr.rut + '): ' + res.estado + (res.estado === 'OK' ? ' (' + res.convenios.length + ' convenios)' : ' · ' + res.mensaje) + (entregado ? '' : ' · NO se pudo entregar a SIGSO'));
  return res;
}
/**
 * Cartolas del BCI (Finanzas, 03-11-2026; robotBci.js): abre el Banco en Línea Pyme en una ventana de este PC. Con
 * clave, entra solo; sin clave, espera a que alguien entre a mano. Descarga los Excel de las cartolas del mes y se
 * los entrega a SIGSO (no se guardan en este PC: la carpeta de descargas es temporal y se borra).
 */
async function traerCartolas(cfg, tr, o) {
  let clave = tr.clave || '';
  tr.clave = '';
  const rango = tr.periodo + (tr.hasta && tr.hasta !== tr.periodo ? ' a ' + tr.hasta : '');
  log('Pedido de cartolas del BCI (' + rango + ', ' + (clave ? 'con clave' : 'entrada a mano en este PC') + '). Abriendo el banco…');
  let ultimo = 0;
  const parte = porPartes(cfg, tr.trabajo_id);
  const res = await RobotBci.traerCartolas({ rut: tr.rut, clave, periodo: tr.periodo, hasta: tr.hasta, rutEmpresa: tr.rut_empresa }, {
    receta: o.recetaBci || undefined, alArchivo: parte.archivo, alMes: parte.mes,
    // El recorrido (páginas, pestañas, pasos y clics; nunca montos ni lo escrito), línea a línea en el registro del PC.
    registro: (m) => log('  · ' + m),
    alPaso: (p) => {
      const ahora = Date.now();
      if (ahora - ultimo < 800) return;
      ultimo = ahora;
      llamar(cfg, 'robotAgentePaso', { trabajo_id: tr.trabajo_id, paso: p }, 10000).catch(() => null);
    }
  }).catch((e) => ({ estado: 'ERROR', mensaje: 'El robot falló en el PC: ' + String((e && e.message) || e).slice(0, 200), archivos: [] }));
  clave = '';
  const entregado = await entregar(cfg, tr.trabajo_id, parte.resto(res));
  log('Cartolas del BCI (' + rango + '): ' + res.estado + (res.estado === 'OK' ? ' (' + res.archivos.length + ' archivo(s))' : ' · ' + res.mensaje) + (entregado ? '' : ' · NO se pudo entregar a SIGSO'));
  // Dónde se detuvo, también aquí: si la pantalla de SIGSO perdió el pedido, el registro del PC lo conserva.
  // Es lo mismo que ve «Para ajustar el robot»: dirección, botones, títulos y cómo es el formulario (nunca montos ni lo escrito).
  const d = res.estado !== 'OK' && res.diagnostico;
  if (d) {
    log('  dónde: ' + (d.url || '—'));
    if ((d.formulario || []).length) log('  formulario: ' + d.formulario.join(' · '));
    if ((d.elementos || []).length) log('  en pantalla: ' + d.elementos.join(' · '));
  }
}
/**
 * Ventas del SII (Finanzas, 09-11-2026; robotSii.js): abre el SII en una ventana de este PC. Con la Clave Tributaria
 * de la empresa, entra solo; sin clave, espera a que alguien entre a mano. Va al Registro de Compras y Ventas › VENTA ›
 * «Descargar Detalles» y entrega el CSV a SIGSO (no queda en este PC: la carpeta de descargas es temporal y se borra).
 */
async function traerVentas(cfg, tr, o) {
  let clave = tr.clave || '';
  tr.clave = '';
  const rango = tr.periodo + (tr.hasta && tr.hasta !== tr.periodo ? ' a ' + tr.hasta : '');
  log('Pedido de ventas del SII (' + rango + ', ' + (clave ? 'con clave' : 'entrada a mano en este PC') + '). Abriendo el SII…');
  let ultimo = 0;
  const parte = porPartes(cfg, tr.trabajo_id);
  const res = await RobotSii.traerVentas({ rut: tr.rut, clave, periodo: tr.periodo, hasta: tr.hasta }, {
    receta: o.recetaSii || undefined, alArchivo: parte.archivo, alMes: parte.mes,
    registro: (m) => log('  · ' + m),
    alPaso: (p) => {
      const ahora = Date.now();
      if (ahora - ultimo < 800) return;
      ultimo = ahora;
      llamar(cfg, 'robotAgentePaso', { trabajo_id: tr.trabajo_id, paso: p }, 10000).catch(() => null);
    }
  }).catch((e) => ({ estado: 'ERROR', mensaje: 'El robot falló en el PC: ' + String((e && e.message) || e).slice(0, 200), archivos: [] }));
  clave = '';
  const entregado = await entregar(cfg, tr.trabajo_id, parte.resto(res));
  log('Ventas del SII (' + rango + '): ' + res.estado + (res.estado === 'OK' ? ' (' + res.archivos.map((a) => a.nombre).join(', ') + ')' : ' · ' + res.mensaje) + (entregado ? '' : ' · NO se pudo entregar a SIGSO'));
  const d = res.estado !== 'OK' && res.diagnostico;
  if (d) {
    log('  dónde: ' + (d.url || '—'));
    if ((d.formulario || []).length) log('  formulario: ' + d.formulario.join(' · '));
    if ((d.elementos || []).length) log('  en pantalla: ' + d.elementos.join(' · '));
  }
}
/** Solo para probar contra un sitio local que imita el SII (nunca otro host). */
function recetaSiiDePrueba() {
  const i = args.indexOf('--prueba-sii');
  if (i === -1) return null;
  const u = String(args[i + 1] || '');
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(u)) { log('--prueba-sii solo acepta un sitio local (http://localhost:PUERTO/...).'); return { inicio: 'about:blank', rcv: 'about:blank', misii: 'about:blank', salirUrl: '' }; }
  const base = new URL(u).origin;
  return { inicio: u, rcv: base + '/rcv', misii: base + '/misii', salirUrl: '', hostsIngreso: [], esperaMs: 10000, ingresoManualMs: 60000 };
}
/** Solo para probar contra un sitio local que imita el BCI (nunca otro host). */
function recetaBciDePrueba() {
  const i = args.indexOf('--prueba-bci');
  if (i === -1) return null;
  const u = String(args[i + 1] || '');
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(u)) { log('--prueba-bci solo acepta un sitio local (http://localhost:PUERTO/...).'); return { inicio: 'about:blank' }; }
  return { inicio: u, esperaMs: 10000, ingresoManualMs: 60000 };
}
/**
 * Entrega por partes (12-11-2026): cada archivo se manda a SIGSO apenas baja, y cómo quedó cada mes. Lo que SIGSO ya
 * recibió no se vuelve a mandar al final (en un pedido de 12 meses la entrega final sería enorme). Si SIGSO todavía no
 * conoce la entrega por partes, todo va en la entrega final, como antes.
 */
function porPartes(cfg, trabajoId) {
  const recibidos = new Set();
  let sinPartes = false;
  const mandar = async (data) => {
    if (sinPartes) return false;
    for (let i = 0; i < 2; i++) {
      try {
        const r = await llamar(cfg, 'robotAgenteParcial', Object.assign({ trabajo_id: trabajoId }, data), 60000);
        if (r && r.ok !== false) return true;
        if (r && /desconocid|no existe|unknown/i.test(String(r.message || r.error || ''))) sinPartes = true;
        return false;
      } catch (e) { await espera(2000); }
    }
    return false;
  };
  return {
    archivo: async (a) => { if (await mandar({ archivo: a })) recibidos.add(a.nombre); },
    mes: (m) => { mandar({ mes: m }).catch(() => null); },
    resto: (res) => Object.assign({}, res, { archivos: (res.archivos || []).filter((a) => !recibidos.has(a.nombre)) })
  };
}
async function entregar(cfg, trabajoId, res) {
  for (let i = 0; i < 3; i++) {
    try { if ((await llamar(cfg, 'robotAgenteEntregar', { trabajo_id: trabajoId, resultado: res }, 30000)).ok !== false) return true; } catch (e) { await espera(3000); }
  }
  return false;
}
/**
 * Un lote: uno tras otro, con una pausa entre clientes. Ante un bloqueo o un
 * CAPTCHA de la TGR se detiene todo lo que queda (seguir solo empeoraría el
 * bloqueo de la IP de la oficina) y se borran las claves que no se usaron.
 */
async function revisarLote(cfg, lote, o) {
  const n = lote.trabajos.length;
  const pausa = Math.min(Math.max(Number(lote.pausa_ms) || 20000, 5000), 120000);
  log('Lote recibido: ' + n + (n === 1 ? ' cliente.' : ' clientes.'));
  let detencion = '';
  for (let i = 0; i < n; i++) {
    const tr = lote.trabajos[i];
    if (detencion) {
      tr.clave = '';
      await entregar(cfg, tr.trabajo_id, { estado: 'DETENIDO', mensaje: 'No se revisó: el lote se detuvo porque ' + detencion + '.', convenios: [] });
      continue;
    }
    if (i) {
      await llamar(cfg, 'robotAgentePaso', { trabajo_id: tr.trabajo_id, paso: 'Esperando su turno (pausa entre clientes)' }, 10000).catch(() => null);
      await espera(pausa);
    }
    log('Lote: cliente ' + (i + 1) + ' de ' + n + ' (RUT ' + tr.rut + ').');
    const res = await revisarUno(cfg, tr, o);
    if (res.estado === 'BLOQUEADO') detencion = 'la TGR rechazó el acceso';
    else if (res.estado === 'CAPTCHA') detencion = 'la TGR pidió un CAPTCHA';
  }
  lote.trabajos.forEach((t) => { t.clave = ''; });
  log('Lote terminado' + (detencion ? ' antes de tiempo: ' + detencion : '') + '.');
}

// --- Arranque con Windows ----------------------------------------------------------------
// Un lanzador oculto en la carpeta Inicio del usuario abre el robot al iniciar sesión y lo
// vuelve a abrir si se cae (salvo un error de configuración, que no se arregla solo).
function instalarInicio() {
  if (process.platform !== 'win32') { console.log('El arranque automático es para Windows.'); process.exit(1); }
  if (!leerConfig()) { console.log('Primero configura el robot:\n  node backend/herramientas/robot-oficina/agente.js configurar'); process.exit(1); }
  if (!fs.existsSync(CARPETA_INICIO)) { console.log('No se encontró la carpeta Inicio de Windows (' + CARPETA_INICIO + ').'); process.exit(1); }
  fs.mkdirSync(CARPETA, { recursive: true });
  const agente = path.join(PROYECTO, 'backend', 'herramientas', 'robot-oficina', 'agente.js');
  fs.writeFileSync(LANZADOR_CMD, [
    '@echo off',
    'rem Robot TGR de la oficina (SIGSO): lo abre la carpeta Inicio de Windows. No editar a mano:',
    'rem se rehace con "agente.js instalar-inicio".',
    'cd /d "' + PROYECTO + '"',
    ':otra',
    // --ventana: la TGR rechaza (403) el navegador invisible; el programa no tiene ventana,
    // pero Chrome se ve mientras revisa un cliente y se cierra al terminar.
    '"' + process.execPath + '" "' + agente + '" --oculto --ventana',
    'if errorlevel ' + SALIDA_DEFINITIVA + ' goto fin',
    // timeout no espera sin ventana: ping sí (30 s entre un reintento y otro).
    'ping -n 31 127.0.0.1 >nul',
    'goto otra',
    ':fin',
    ''
  ].join('\r\n'));
  fs.writeFileSync(ARRANQUE_VBS, 'Rem Robot TGR de la oficina (SIGSO): abre el robot sin ventana al iniciar sesion.\r\nCreateObject("WScript.Shell").Run """' + LANZADOR_CMD + '""", 0, False\r\n');
  try { fs.unlinkSync(ARRANQUE_VIEJO); } catch (e) { /* no estaba */ }
  crearAcceso_(ACCESO_INICIO);
  console.log('Listo: el robot arrancará solo cada vez que inicies sesión en Windows (sin ventana propia; Chrome se verá mientras revisa un cliente).');
  console.log('  Acceso directo: ' + ACCESO_INICIO);
  console.log('  Registro: ' + RUTA_LOG);
  const otro = candadoActivo();
  if (otro) { console.log('Ya hay un robot corriendo (proceso ' + otro + '): se usará ese hasta que se cierre.'); return; }
  require('node:child_process').spawn('wscript.exe', [ARRANQUE_VBS], { detached: true, stdio: 'ignore' }).unref();
  console.log('Se inició ahora en segundo plano. En SIGSO la tarjeta del robot debería decir "conectado" en unos segundos.');
}
/** Acceso directo de Windows (.lnk) a wscript con el script oculto; las rutas van por el entorno. */
function crearAcceso_(destino) {
  require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-Command',
    '$a = (New-Object -ComObject WScript.Shell).CreateShortcut($env:SIGSO_ACCESO); ' +
    '$a.TargetPath = "$env:SystemRoot\\System32\\wscript.exe"; $a.Arguments = \'"\' + $env:SIGSO_VBS + \'"\'; ' +
    '$a.WorkingDirectory = $env:SIGSO_PROYECTO; $a.IconLocation = $env:SIGSO_ICONO + ",0"; ' +
    '$a.Description = "Robot TGR de la oficina (SIGSO): se abre sin ventana"; $a.Save()'],
  { stdio: 'ignore', env: Object.assign({}, process.env, { SIGSO_ACCESO: destino, SIGSO_VBS: ARRANQUE_VBS, SIGSO_PROYECTO: PROYECTO, SIGSO_ICONO: process.execPath }) });
}
function candadoActivo() { try { const p = Number(fs.readFileSync(RUTA_CANDADO, 'utf8')); return p && vivo(p) ? p : 0; } catch (e) { return 0; } }
function quitarInicio() {
  let algo = false;
  [ACCESO_INICIO, ARRANQUE_VIEJO].forEach((f) => { try { fs.unlinkSync(f); algo = true; } catch (e) { /* no estaba */ } });
  if (algo) console.log('Quitado del inicio de Windows.');
  try { fs.unlinkSync(ARRANQUE_VBS); } catch (e) { /* */ }
  try { fs.unlinkSync(LANZADOR_CMD); } catch (e) { /* */ }
  // Detiene el lanzador (para que no lo vuelva a abrir) y el robot.
  if (process.platform === 'win32') {
    try {
      require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-Command',
        "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*' + $env:SIGSO_LANZADOR + '*') -or ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*robot-oficina*agente.js*--oculto*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"],
        { stdio: 'ignore', env: Object.assign({}, process.env, { SIGSO_LANZADOR: LANZADOR_CMD }) });
    } catch (e) { /* nada que detener */ }
  }
  const p = candadoActivo();
  if (p) { try { process.kill(p); } catch (e) { /* */ } }
  console.log(algo || p ? 'Robot detenido.' : 'No estaba instalado ni corriendo.');
}
function estadoInicio() {
  const instalado = fs.existsSync(ACCESO_INICIO) || fs.existsSync(ARRANQUE_VIEJO);
  const p = candadoActivo();
  console.log('Arranque con Windows: ' + (instalado ? 'instalado' : 'no instalado') + '.');
  console.log('Robot: ' + (p ? 'corriendo (proceso ' + p + ')' : 'detenido') + '.');
  try {
    const l = fs.readFileSync(RUTA_LOG, 'utf8').trim().split('\n').slice(-8);
    console.log('Últimas líneas del registro (' + RUTA_LOG + '):\n  ' + l.join('\n  '));
  } catch (e) { console.log('Todavía no hay registro.'); }
}

/** `agente.js actualizar`: trae la versión nueva ahora (si la hay) y dice si hay que reiniciar. */
function actualizarAhora() {
  const a = Actualizar.revisar({ proyecto: PROYECTO });
  console.log(a.mensaje + (a.estado === 'ACTUALIZADO' ? (candadoActivo() ? ' El robot que está corriendo se reiniciará solo con ella en los próximos 15 minutos.' : '') : ''));
}
const ORDENES = { configurar, 'instalar-inicio': instalarInicio, 'quitar-inicio': quitarInicio, estado: estadoInicio, actualizar: actualizarAhora };
Promise.resolve().then(() => (ORDENES[args[0]] || iniciar)()).catch((e) => { log('Error: ' + (e && e.message)); process.exit(1); });
