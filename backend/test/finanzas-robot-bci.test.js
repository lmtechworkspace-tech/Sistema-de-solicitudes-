'use strict';

/**
 * Robot de cartolas del BCI (03-11-2026; robotBci.js, controlInternoRobot.js, finanzasRobotBci.js).
 *  - Qué cartolas trae para un mes (las del mes y la primera del siguiente).
 *  - El PC de la oficina toma el pedido solo si su programa sabe hacerlo; la clave del banco no queda en ninguna parte;
 *    lo que entrega el PC se valida y solo lo ve quien lo pidió.
 *  - En Finanzas: bóveda + REGISTRAR para pedir; queda en la bitácora sin la clave.
 *  - De punta a punta contra un sitio local que imita el BCI Pyme: ingreso, Cuentas › Cartola Histórica, flecha,
 *    Exportar › Descargar Excel, salir; y una clave mala se intenta UNA vez. Necesita Chrome o Edge: se salta sin
 *    navegador o en CI. Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { abrirDb_, sembrarTabla_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const RB = require('../logica/controlInternoRobot');
const Bci = require('../logica/robotBci');
const PdfChromium = require('../logica/pdfChromium');
const B = require('../logica/finanzasBoveda');
const { preparar } = require('./_finanzasPrueba');
const { ACCIONES } = require('../server/router');
const ejecutarAccion = (db, n, data, ctx) => ACCIONES[n](db, data, ctx);

const ADM = { email: 'admin@homepymes.cl', rol: 'ADM', modulos: [] };
const CLAVE = 'Clave-Banco-De-Prueba-9';
const xls = (s) => Buffer.from(s).toString('base64');

function dbVacia() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  return db;
}

test('qué cartolas trae: las del mes y la primera del siguiente (los últimos días del mes)', () => {
  const filas = [{ numero: '022', fecha: '2026-10-30' }, { numero: '021', fecha: '2026-10-19' }, { numero: '020', fecha: '2026-09-30' },
    { numero: '019', fecha: '2026-09-16' }, { numero: '018', fecha: '2026-08-31' }, { numero: '019', fecha: '2026-09-16' }];
  assert.deepEqual(Bci.elegir_(filas, '2026-09').map((f) => f.numero), ['019', '020', '021']);
  assert.deepEqual(Bci.elegir_(filas, '2026-10').map((f) => f.numero), ['021', '022'], 'el mes en curso: sin la siguiente, que aún no existe');
  assert.deepEqual(Bci.elegir_(filas, '2026-11'), [], 'un mes sin cartolas no trae nada');
  assert.equal(Bci.rutTeclas_('12.345.678-5'), '123456785');
  assert.equal(Bci.rutTeclas_('1-9'), '');
});

test('PC de la oficina: lo toma solo un programa que sabe; la clave se entrega una vez y lo traído se valida', async () => {
  const db = dbVacia();
  RB._reiniciar();
  const a = RB.crearAgente(db, { nombre: 'PC oficina' }, ADM).llave;
  // Un programa antiguo (solo sabe del TGR) no sirve: se dice que hay que actualizarlo.
  const viejo = RB.agenteTomar(db, { agente_token: a, capacidades: 'lote' });
  const r0 = RB.iniciarBanco_(db, { email: 'uno@demo.cl', periodo: '2026-09', rut: '12.345.678-5', clave: CLAVE });
  assert.equal(r0.sin_agente, true);
  assert.match(r0.message, /versión anterior/);
  RB._reiniciar();
  void viejo;

  const tomar = RB.agenteTomar(db, { agente_token: a, capacidades: 'lote,bci' });
  assert.match(RB.iniciarBanco_(db, { email: 'uno@demo.cl', periodo: '2026-09', rut: '12.345.678-5', rut_empresa: 'empresa', clave: CLAVE }).message, /RUT de la empresa no es válido/);
  const pedido = { email: 'Uno@demo.cl', periodo: '2026-09', rut: '12.345.678-5', rut_empresa: '78.194.394-0', clave: CLAVE };
  const r = RB.iniciarBanco_(db, pedido);
  assert.equal(r.ok, true);
  assert.equal(pedido.clave, '', 'el pedido suelta la clave');
  const { trabajo } = await tomar;
  assert.deepEqual([trabajo.tipo, trabajo.periodo, trabajo.rut, trabajo.rut_empresa, trabajo.clave], ['BCI', '2026-09', '12345678-5', '78194394-0', CLAVE]);
  assert.equal(RB.iniciarBanco_(db, { email: 'uno@demo.cl', periodo: '2026-09' }).ocupado, true, 'un robot a la vez');
  RB.agentePaso(db, { agente_token: a, trabajo_id: r.trabajo_id, paso: 'Descargando la cartola N° 019' });
  let e = RB.estadoBanco_(r.trabajo_id, 'uno@demo.cl');
  assert.deepEqual([e.estado, e.paso, e.asistido], ['EN_CURSO', 'Descargando la cartola N° 019', false]);
  assert.ok(!JSON.stringify(e).includes(CLAVE), 'la clave no queda en el trabajo');
  RB.agenteEntregar(db, { agente_token: a, trabajo_id: r.trabajo_id, resultado: { estado: 'OK', mensaje: '2 cartolas descargadas.',
    archivos: [{ nombre: 'Cartola BCI N° 019 del 2026-09-16.xlsx', numero: '019', fecha: '2026-09-16', base64: xls('PK-019') },
      { nombre: 'virus.exe', numero: '1', fecha: '2026-09-30', base64: xls('MZ') }, { nombre: 'x.xlsx', base64: '<script>' }],
    disponibles: [{ numero: '019', fecha: '2026-09-16' }] } });
  e = RB.estadoBanco_(r.trabajo_id, 'uno@demo.cl');
  assert.equal(e.estado, 'LISTO');
  assert.deepEqual(e.resultado.archivos.map((f) => [f.nombre, f.numero, f.base64]), [['Cartola BCI N° 019 del 2026-09-16.xlsx', '019', undefined]], 'solo Excel con contenido válido; el avance no lleva el contenido');
  const f019 = RB.archivoBanco_(r.trabajo_id, 'uno@demo.cl', 'BCI', 'Cartola BCI N° 019 del 2026-09-16.xlsx');
  assert.equal(Buffer.from(f019.archivo.base64, 'base64').toString(), 'PK-019', 'el contenido se pide aparte, por nombre');
  assert.equal(RB.archivoBanco_(r.trabajo_id, 'otra@demo.cl', 'BCI', 'Cartola BCI N° 019 del 2026-09-16.xlsx')._forbidden, true);
  assert.equal(RB.estadoBanco_(r.trabajo_id, 'otra@demo.cl')._forbidden, true, 'solo quien lo pidió');
  // Sin clave: asistido (alguien entra a mano en el PC).
  const t2 = RB.agenteTomar(db, { agente_token: a, capacidades: 'lote,bci' });
  const r2 = RB.iniciarBanco_(db, { email: 'uno@demo.cl', periodo: '2026-10' });
  const w2 = (await t2).trabajo;
  assert.deepEqual([w2.clave, w2.rut, RB.estadoBanco_(r2.trabajo_id, 'uno@demo.cl').asistido], ['', '', true]);
  RB.agenteEntregar(db, { agente_token: a, trabajo_id: r2.trabajo_id, resultado: { estado: 'SIN_INGRESO', mensaje: 'Nadie entró al banco.', archivos: [] } });
  assert.deepEqual([RB.estadoBanco_(r2.trabajo_id, 'uno@demo.cl').estado, RB.estadoBanco_(r2.trabajo_id, 'uno@demo.cl').resultado.estado], ['DETENIDO', 'SIN_INGRESO']);
  RB._reiniciar();
});

test('en Finanzas: bóveda y REGISTRAR para pedir; la bitácora no guarda la clave', async (t) => {
  const { db, ctx, ctx2, D, D2 } = preparar(t, { soloLectura: true });
  RB._reiniciar();
  let recibida = '';
  RB._usarBanco(async (datos, o) => { recibida = datos.clave; o.alPaso('Descargando'); return { estado: 'OK', mensaje: '1 cartola descargada.', archivos: [{ nombre: 'Cartola BCI N° 020 del 2026-09-30.xlsx', numero: '020', fecha: '2026-09-30', base64: xls('PK-020') }] }; });
  try {
    const sinPermiso = ejecutarAccion(db, 'finanzasRobotBciIniciar', D2({ periodo: '2026-09', rut: '12345678-5', clave: CLAVE }), ctx2);
    assert.equal(sinPermiso.codigo, 'PERMISO', 'solo lectura no pide cartolas');
    assert.equal(ejecutarAccion(db, 'finanzasRobotBciIniciar', D({ periodo: '2026-13' }), ctx)._validationError, true);
    assert.equal(ejecutarAccion(db, 'finanzasRobotBciIniciar', { periodo: '2026-09' }, ctx).boveda_cerrada, true, 'sin bóveda abierta, nada');
    const r = ejecutarAccion(db, 'finanzasRobotBciIniciar', D({ periodo: '2026-09', rut: '12345678-5', clave: CLAVE }), ctx);
    assert.ok(r.trabajo_id, r.message);
    await RB._esperar(r.trabajo_id);
    assert.equal(recibida, CLAVE);
    const e = ejecutarAccion(db, 'finanzasRobotBciEstado', D({ trabajo_id: r.trabajo_id }), ctx);
    assert.deepEqual([e.estado, e.resultado.archivos.length], ['LISTO', 1]);
    assert.equal(ejecutarAccion(db, 'finanzasRobotBciEstado', D2({ trabajo_id: r.trabajo_id }), ctx2)._forbidden, true);
    assert.equal(ejecutarAccion(db, 'finanzasRobotBciGeneral', D({}), ctx).en_servidor, true);
    // Si la respuesta de «Traer cartolas» no llega a la pantalla, el último pedido se retoma; solo el propio.
    const u = ejecutarAccion(db, 'finanzasRobotBciUltimo', D({}), ctx).trabajo;
    assert.deepEqual([u.trabajo_id, u.estado, u.resultado.archivos.length], [r.trabajo_id, 'LISTO', 1]);
    assert.equal(ejecutarAccion(db, 'finanzasRobotBciUltimo', D2({}), ctx2).trabajo, null, 'el de otra persona no aparece');
    assert.ok(!JSON.stringify(u).includes(CLAVE));
    const bit = B.dbFin().prepare("SELECT detalle FROM FIN_BITACORA WHERE accion = 'ROBOT_BCI' ORDER BY id").all().map((x) => x.detalle);
    assert.deepEqual(bit, ['Pidió las cartolas de 2026-09', '2026-09 · OK · N° 020']);
    assert.ok(!JSON.stringify(B.dbFin().prepare('SELECT * FROM FIN_BITACORA').all()).includes(CLAVE));
  } finally { RB._reiniciar(); }
});

// --- De punta a punta, con el navegador real y un sitio que imita el BCI Pyme -------------------------
const RUTA = PdfChromium.rutaChrome();
const sinNavegador = !RUTA || process.env.CI ? 'sin navegador local (o en CI)' : false;
// 10-12-2026: Cartola Histórica muestra UN año a la vez («2026 ⌄»); 2025 tiene sus propias cartolas.
const CARTOLAS_2025 = [['diciembre', '30/12/2025', '093'], ['diciembre', '15/12/2025', '092'], ['noviembre', '28/11/2025', '091']];
const CARTOLAS = [['octubre', '30/10/2026', '022'], ['octubre', '19/10/2026', '021'], ['septiembre', '30/09/2026', '020'], ['septiembre', '16/09/2026', '019'], ['agosto', '31/08/2026', '018']];

function sitio() {
  const visto = { intentos: 0, salir: 0, excel: [], omitir: 0, registrar: 0 };
  // 10-12-2026, BCI real: la burbuja «Live chat» es otra página dentro de la del banco; abierta, dejaba al robot esperando
  // 90 s en cada búsqueda. Esta se cuelga del todo (un ciclo sin fin) y vive en otro sitio, como el chat real.
  const chat = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end('<html><body>Live chat: Hola ¿Necesitas ayuda?<script>setTimeout(function () { for (;;) {} }, 1500);</script></body></html>'); });
  chat.listen(0, '127.0.0.2');
  chat.unref();
  // Como el BCI real: reCAPTCHA invisible en todas las páginas (no pide nada; no es un CAPTCHA que detenga al robot).
  const invisible = '<div class="grecaptcha-badge" style="width:256px;height:60px"><iframe src="/recaptcha/api2/anchor?size=invisible" style="width:256px;height:60px"></iframe></div>';
  const html = (res, cuerpo) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset="utf-8"><body>' + cuerpo + invisible + '</body>'); };
  const menu = '<nav><a href="#" id="cu" onclick="document.getElementById(\'sub\').style.display=\'block\';return false">Cuentas</a>' +
    '<ul id="sub" style="display:none"><li><a href="/movimientos">Mis Movimientos</a></li><li><a href="/cartolas">Cartola Histórica</a></li></ul><a href="/salir">Salir</a></nav>';
  const S = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    // Revisión 04-11-2026: lo que puede pasar después de «Ingresar» y que el robot antes no veía.
    //  - pestana: el portal se abre en OTRA pestaña (el formulario tiene target=_blank);
    //  - sombra: el menú vive dentro de un componente (shadow DOM);
    //  - raro: una página que el robot no conoce (debe decir dónde quedó, no «el banco no respondió»).
    //  - tablero (09-12-2026): el tablero nuevo «Resumen de tu negocio», sin menú Cuentas, con accesos directos cuyo
    //    texto lleva el ícono de flecha («Cartola Histórica arrow_forward»), al lado de «Transferir».
    const variante = /^\/login-(pestana|sombra|raro|tablero)$/.exec(u.pathname);
    if (variante) {
      return html(res, '<form method="post" action="/entrar?d=' + variante[1] + '"' + (variante[1] === 'pestana' ? ' target="_blank"' : '') + '><input id="rut_aux" name="rut"><input id="clave" name="clave" type="password"><button type="submit">INGRESAR</button></form>');
    }
    // 10-12-2026, BCI real: el clic en «INGRESAR» quedó colgado (la página ocupada) y el robot se rindió. Aquí el primer
    // clic deja la página ocupada 6 s y no envía; el formulario sigue con la clave escrita.
    if (u.pathname === '/login-lenta') {
      return html(res, '<form method="post" action="/entrar"><input id="rut_aux" name="rut"><input id="clave" name="clave" type="password">' +
        '<button type="submit" onclick="if (!window.__ya) { window.__ya = 1; var t = Date.now(); while (Date.now() - t < 6000) {} return false; } return true;">INGRESAR</button></form>');
    }
    if (u.pathname === '/destino-sombra') {
      return html(res, '<script>customElements.define("bci-menu", class extends HTMLElement { constructor() { super(); const r = this.attachShadow({ mode: "open" });' +
        ' r.innerHTML = \'<nav><a href="#" id="cu">Cuentas</a><ul id="sub" style="display:none"><li><a href="/cartolas">Cartola Histórica</a></li></ul><a href="/salir">Salir</a></nav>\';' +
        ' r.getElementById("cu").onclick = (e) => { e.preventDefault(); r.getElementById("sub").style.display = "block"; }; } });</script><bci-menu></bci-menu><h1>Inicio</h1>');
    }
    if (u.pathname === '/destino-tablero') return html(res, '<h1>Bci Pyme</h1><iframe src="/tablero-oss" style="width:1200px;height:800px;border:0"></iframe>');
    if (u.pathname === '/tablero-oss') {
      return html(res, '<h1>Resumen de tu negocio</h1><h3>¡Refiere y GANA tú y tu referido!</h3><a href="#">Aquí</a>' +
        ['Transferir', 'Mis Movimientos', 'Consulta de Transferencias', 'Mis Destinatarios', 'Cartola Histórica'].map((t) =>
          '<a href="' + (t === 'Cartola Histórica' ? '/cartolas-bci' : t === 'Transferir' ? '/transferir' : '#') + '">' + t + ' <i class="material-icons">arrow_forward</i></a>').join(' '));
    }
    if (u.pathname === '/transferir') { visto.transferir = (visto.transferir || 0) + 1; return html(res, '<h1>Transferir</h1>'); }
    if (u.pathname === '/destino-raro') return html(res, '<h1>Bienvenido a tu banco</h1><button>Productos</button><button>Ayuda</button>');
    if (u.pathname === '/login' || u.pathname === '/login-extra' || u.pathname === '/login-corta') {
      const extra = u.pathname === '/login-extra' ? '<label for="rut_emp">RUT empresa</label><input id="rut_emp" name="rut_emp">' : '';
      const max = u.pathname === '/login-corta' ? ' maxlength="8"' : '';
      return html(res, '<a href="/ayuda">¿Clave bloqueada?</a><div id="onetrust"><button id="onetrust-reject-all-handler" onclick="this.parentNode.remove()">Rechazar opcionales</button></div>' +
        (u.searchParams.get('e') ? '<div class="error">Clave incorrecta. Te quedan 2 intentos.</div>' : '') +
        '<form method="post" action="/entrar"><input id="rut_aux" name="rut">' + extra + '<input id="clave" name="clave" type="password"' + max + '><label><input type="checkbox" name="recordar">Recordar RUT</label><button type="submit">INGRESAR</button></form>');
    }
    if (u.pathname === '/entrar') {
      let b = '';
      req.on('data', (c) => { b += c; });
      req.on('end', () => {
        visto.intentos++;
        const p = new URLSearchParams(b), ok = p.get('rut') === '123456785' && p.get('clave') === CLAVE, d = u.searchParams.get('d');
        res.writeHead(302, { Location: ok && d ? (d === 'pestana' ? '/portal' : '/destino-' + d) : ok ? '/dispositivo-confianza' : p.get('clave') === 'antigua' ? '/login?e=1' : '/pyme/clave-invalida' });
        res.end();
      });
      return;
    }
    // Lo que respondió el BCI real el 03-11-2026 con una clave que no aceptó.
    if (u.pathname === '/pyme/clave-invalida') return html(res, '<header><a href="/">Personas</a><a href="/">Empresas</a></header><h1>Autentificación incorrecta</h1><a href="/login">Reintentar</a>');
    // Lo que mostró el BCI real el 03-11-2026 tras un ingreso correcto (login.bci.cl/.../dispositivo-confianza).
    if (u.pathname === '/dispositivo-confianza') {
      return html(res, '<a href="/salir">SALIR</a><h1>Registra tu Dispositivo de confianza</h1>' +
        '<button onclick="location.href=\'/omitir\'">Omitir</button><button onclick="location.href=\'/registrar\'">Ir a registrar</button>');
    }
    if (u.pathname === '/omitir') { visto.omitir++; res.writeHead(302, { Location: '/convenios' }); return res.end(); }
    // Lo que mostró el BCI real el 03-11-2026 a un usuario con varias empresas (bel.bci.cl/LoginJSFGenerico).
    if (u.pathname === '/convenios') {
      // Recorrido real del 04-11-2026: el título NO es un encabezado y lo que se aprieta es el enlace con el número de
      // convenio (a#conveniosForm:lista:N:linkConvenio).
      return html(res, '<h1>Bci</h1><div class="tituloTabla">Convenios Relacionados al Usuario</div><table><tr><th>Convenio</th><th>Rol</th><th>Rut</th><th>Razón Social</th></tr>' +
        [['337991', '77921008-1', 'ASESORIAS INTEGRALES Y TRIBUTARIAS RPD SPA'], ['341596', '78194394-0', 'ASESORIAS INTEGRALES AYS SPA'], ['338182', '76111222-3', 'OTRA EMPRESA LTDA']].map((c, i) =>
          '<tr><td><a id="conveniosForm:lista:' + i + ':linkConvenio" href="/elegir?r=' + c[1] + '">' + c[0] + '</a></td><td>APO</td><td>' + c[1] + '</td><td>' + c[2] + '</td></tr>').join('') + '</table>');
    }
    // Tras elegir la empresa, el portal real (bel.bci.cl/…/contenidoLayoutOSSPyme.jsf) muestra todo dentro de un recuadro.
    if (u.pathname === '/elegir') { visto.empresa = u.searchParams.get('r'); res.writeHead(302, { Location: '/portal-marco' }); return res.end(); }
    if (u.pathname === '/portal-marco') return html(res, '<h1>Bci Pyme</h1><input id="btn-continuar-navegando-oculto" type="button" style="display:none"><iframe src="/portal-bci" style="width:1200px;height:800px;border:0"></iframe>');
    const menuReal = '<ul><li id="li-item-title2" onclick="document.getElementById(\'sub2\').style.display=\'block\'"><i>account_balance_wallet</i><span>Cuentas</span></li>' +
      '<ul id="sub2" style="display:none"><li id="li-subitem-title21" onclick="location.href=\'/portal-bci\'">Mis Movimientos</li><li id="li-subitem-title22" onclick="location.href=\'/cartolas-bci\'">Cartola Histórica</li></ul>' +
      // 10-12-2026: Transferencias y Pagos, con las opciones que el robot NUNCA debe tocar («Transferir», «Pagar cuentas»).
      '<li id="li-item-title3" onclick="document.getElementById(\'sub3\').style.display=\'block\'"><i>sync_alt</i><span>Transferencias</span></li>' +
      '<ul id="sub3" style="display:none"><li onclick="location.href=\'/transferir\'">Transferir</li><li onclick="location.href=\'/consulta-transf\'">Consulta de Transferencias</li></ul>' +
      '<li id="li-item-title4" onclick="document.getElementById(\'sub4\').style.display=\'block\'"><i>payments</i><span>Pagos</span></li>' +
      '<ul id="sub4" style="display:none"><li onclick="location.href=\'/pagar\'">Pagar cuentas</li><li onclick="location.href=\'/historial-pagos\'">Historial de pagos</li></ul></ul>' +
      '<button id="boton-close-session" onclick="top.location.href=\'/salir\'">Cerrar Sesión</button>';
    if (u.pathname === '/portal-bci') return html(res, menuReal + '<h2>Resumen</h2>');
    if (u.pathname === '/cartolas-bci') {
      // Como el BCI real (04-11-2026): la lista se ve antes de que «Ver detalles» funcione; un clic inmediato no hace nada.
      // 10-12-2026, como el BCI real: la lista va por páginas («Filas por página 10 · « ‹ 1 de 3 › »») y SOLO dibuja la
      // página actual; lo más antiguo queda en las últimas. Aquí, 4 por página. El paginador va dentro de un componente
      // CERRADO (shadow DOM cerrado) con flechas que son dibujos sin texto, y hay un «Siguiente» de un carrusel que no
      // pagina la lista (trampa). Con `visto.conFilas`, «Filas por página» es una lista propia (también cerrada) con
      // 4/20/100. Al volver por el menú, la lista parte otra vez en la página 1 y con 4 filas.
      const svg = (d) => '<svg width="16" height="16" viewBox="0 0 16 16"><path d="' + d + '"/></svg>';
      const filas = visto.conFilas
        ? '<bci-filas></bci-filas>'
        : '<select><option>4</option></select>';
      const anio = '<div class="cuenta">Cuenta Corriente N° 00000000 <bci-anio></bci-anio></div>';
      const conChat = visto.conChat ? '<iframe src="http://127.0.0.2:' + chat.address().port + '/" style="position:fixed;right:8px;bottom:8px;width:120px;height:60px"></iframe>' : '';
      // 10-12-2026, BCI real: hay una SEGUNDA paginación escondida muy a la izquierda (x = −49073), antes de la de verdad;
      // apretarla no cambia la lista.
      const fantasma = '<div style="position:absolute;left:-49000px;top:0;width:400px">Filas por página <span>4</span> <span>de 2</span>' +
        '<div class="table-paginator-next" style="display:inline-block;width:20px;cursor:pointer" onclick="fetch(\'/fantasma\')">›</div></div>';
      return html(res, menuReal + '<h2>Cartola Histórica</h2>' + anio + conChat + fantasma + '<table><thead><tr><th>Mes</th><th>Fecha</th><th>Nº de cartola</th><th>Ver Cartola</th></tr></thead><tbody id="cuerpo"></tbody></table>' +
        '<div class="banner"><button aria-label="Siguiente" onclick="fetch(\'/carrusel\')">' + svg('M1 1') + '</button></div>' +
        '<div class="paginador" style="display:flex;align-items:center;gap:8px">Filas por página ' + filas + '<bci-paginador></bci-paginador></div>' +
        '<script>var DATOS = { 2026: ' + JSON.stringify(CARTOLAS) + ', 2025: ' + JSON.stringify(CARTOLAS_2025) + ' }, C = DATOS[2026], p = 1, por = 4, listos = false;' +
        ' var A = document.querySelector("bci-anio").attachShadow({ mode: "closed" });' +
        ' A.innerHTML = \'<span style="position:relative;display:inline-block"><span id="val" style="cursor:pointer;padding:4px 10px">2026</span><div id="ops" style="display:none;position:absolute;top:24px;left:0;background:#fff"><div style="cursor:pointer">2026</div><div style="cursor:pointer">2025</div></div></span>\';' +
        ' A.getElementById("val").onclick = function () { A.getElementById("ops").style.display = "block"; };' +
        ' A.querySelectorAll("#ops div").forEach(function (d) { d.onclick = function () { C = DATOS[d.textContent]; A.getElementById("val").textContent = d.textContent; A.getElementById("ops").style.display = "none"; p = 1; fetch("/anio?a=" + d.textContent); ver(); }; });' +
        ' var R = document.querySelector("bci-paginador").attachShadow({ mode: "closed" });' +
        ' R.innerHTML = \'<span style="display:inline-flex;align-items:center;gap:6px"><button id="pri">' + svg('M2 2') + '</button><button id="ant">' + svg('M4 4') + '</button><span id="num">1</span><span id="de">de 1</span>' +
        '<button id="sig">' + svg('M6 6') + '</button><button id="ult">' + svg('M8 8') + '</button></span>\';' +
        ' function total() { return Math.ceil(C.length / por); }' +
        ' function enlazar() { document.querySelectorAll(".ver").forEach(function (td) { td.onclick = function () { location.href = "/detalle-bci?n=" + td.dataset.n; }; }); }' +
        ' function ver() { document.getElementById("cuerpo").innerHTML = C.slice((p - 1) * por, p * por).map(function (c) { return "<tr><td>" + c[0] + "</td><td>" + c[1] + "</td><td>" + c[2] + "</td><td class=\\"ver\\" data-n=\\"" + c[2] + "\\"><i>arrow_forward</i> Ver detalles</td></tr>"; }).join("");' +
        ' R.getElementById("num").textContent = p; R.getElementById("de").textContent = "de " + total(); R.getElementById("sig").className = p >= total() ? "table-paginator-next disable" : "table-paginator-next"; R.getElementById("ant").disabled = p <= 1; if (listos) enlazar(); }' +
        ' R.getElementById("sig").onclick = function () { if (p < total()) { p++; ver(); } }; R.getElementById("ant").onclick = function () { if (p > 1) { p--; ver(); } };' +
        ' R.getElementById("ult").onclick = function () { fetch("/ultima-pagina"); p = total(); ver(); };' +
        // Como el BCI real al volver por el menú: «Filas por página» se vuelve a dibujar un momento después (la pieza
        // que se leyó primero deja de existir).
        ' function montarFilas() { var F0 = document.querySelector("bci-filas"); if (!F0) return; var F = document.createElement("bci-filas"); F0.replaceWith(F); var Q = F.attachShadow({ mode: "closed" });' +
        '  Q.innerHTML = \'<span style="position:relative;display:inline-block"><span id="val" style="cursor:pointer;padding:4px 10px;border:1px solid #888">4</span>' +
        '<div id="ops" style="display:none;position:absolute;bottom:28px;left:0;background:#fff;border:1px solid #888"><div style="cursor:pointer;padding:4px 10px">4</div><div style="cursor:pointer;padding:4px 10px">20</div><div style="cursor:pointer;padding:4px 10px">100</div></div></span>\';' +
        '  Q.getElementById("val").onclick = function () { Q.getElementById("ops").style.display = "block"; };' +
        '  Q.querySelectorAll("#ops div").forEach(function (d) { d.onclick = function () { por = +d.textContent; Q.getElementById("val").textContent = d.textContent; Q.getElementById("ops").style.display = "none"; p = 1; fetch("/filas?n=" + por); ver(); }; }); }' +
        ' montarFilas(); setTimeout(montarFilas, 700);' +
        ' ver(); setTimeout(function () { listos = true; enlazar(); }, 2500);</script>');
    }
    if (u.pathname === '/detalle-bci') {
      return html(res, menuReal + '<h2>Detalle Cartola Histórica</h2><div onclick="document.getElementById(\'m\').style.display=\'block\'">Exportar <i>keyboard_arrow_down</i></div>' +
        '<div id="m" style="display:none"><span>Imprimir Pantalla</span><span onclick="location.href=\'/excel?n=' + u.searchParams.get('n') + '\'">Descargar Excel</span></div>');
    }
    if (u.pathname === '/consulta-transf') {
      return html(res, menuReal + '<h2>Consulta de Transferencias</h2><div role="tab" onclick="location.href=\'/consulta-transf?r=1\'">Recibidas</div><div role="tab">Enviadas</div>' +
        '<table><tr><th>Fecha</th><th>Nombre Origen</th><th>Rut Origen</th><th>Monto</th></tr><tr><td>02/09/2026</td><td>PERSONA PRIVADA</td><td>11.111.111-1</td><td>$357.000</td></tr></table>' +
        '<button onclick="location.href=\'/doc?t=' + (u.searchParams.get('r') ? 'recibidas' : 'enviadas') + '\'">Exportar</button>');
    }
    if (u.pathname === '/historial-pagos') {
      return html(res, menuReal + '<h2>Historial de Pagos de Cuentas</h2><table><tr><th>Fecha de Pago</th><th>Empresa</th><th>Identificador</th><th>Monto</th></tr></table>' +
        '<div onclick="document.getElementById(\'mx\').style.display=\'block\'">Descargar <i>expand_more</i></div><div id="mx" style="display:none"><span>PDF</span><span onclick="location.href=\'/doc?t=pagos\'">Excel</span></div>');
    }
    if (u.pathname === '/pagar') { visto.pagar = (visto.pagar || 0) + 1; return html(res, '<h1>Pagar cuentas</h1>'); }
    if (u.pathname === '/doc') {
      visto.docs = (visto.docs || []).concat(u.searchParams.get('t'));
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="doc_' + u.searchParams.get('t') + '.xlsx"' });
      return res.end('PK-doc-' + u.searchParams.get('t'));
    }
    if (u.pathname === '/registrar') { visto.registrar++; return html(res, '<h1>Registro de dispositivo</h1>'); }
    if (u.pathname === '/portal') return html(res, menu + '<h1>Inicio</h1>');
    if (u.pathname === '/cartolas') {
      return html(res, menu + '<h2>Cartola Histórica</h2><table><tr><th>Mes</th><th>Fecha</th><th>Nº de cartola</th><th>Ver Cartola</th></tr>' +
        CARTOLAS.map((c) => '<tr><td>' + c[0] + '</td><td>' + c[1] + '</td><td>' + c[2] + '</td><td><a href="/detalle?n=' + c[2] + '">→</a></td></tr>').join('') + '</table>');
    }
    if (u.pathname === '/detalle') {
      return html(res, menu + '<h2>Detalle Cartola Histórica</h2><div>CARTOLA DE CUENTA CORRIENTE</div>' +
        '<button onclick="document.getElementById(\'m\').style.display=\'block\'">Exportar ▲</button><div id="m" style="display:none"><a href="#">Imprimir Pantalla</a><a href="/excel?n=' + u.searchParams.get('n') + '">Descargar Excel</a></div>');
    }
    if (u.pathname === '/excel') {
      visto.excel.push(u.searchParams.get('n'));
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="cartola_' + u.searchParams.get('n') + '.xlsx"' });
      return res.end('PK-falso-' + u.searchParams.get('n'));
    }
    if (u.pathname === '/login-captcha') return html(res, '<iframe src="/recaptcha/api2/anchor?size=normal" style="width:304px;height:78px"></iframe>');
    if (u.pathname === '/fantasma') { visto.fantasma = (visto.fantasma || 0) + 1; res.writeHead(204); return res.end(); }
    if (u.pathname === '/anio') { visto.anios = (visto.anios || []).concat(u.searchParams.get('a')); res.writeHead(204); return res.end(); }
    if (u.pathname === '/filas') { visto.filas = u.searchParams.get('n'); res.writeHead(204); return res.end(); }
    if (u.pathname === '/carrusel') { visto.carrusel = (visto.carrusel || 0) + 1; res.writeHead(204); return res.end(); }
    if (u.pathname === '/ultima-pagina') { visto.ultima = (visto.ultima || 0) + 1; res.writeHead(204); return res.end(); }
    if (u.pathname === '/salir') { visto.salir++; return html(res, '<h1>Sesión cerrada</h1>'); }
    res.writeHead(404); res.end();
  });
  S.on('close', () => chat.close());
  return new Promise((ok) => S.listen(0, '127.0.0.1', () => ok({ S, visto, url: 'http://127.0.0.1:' + S.address().port + '/login' })));
}

test('de punta a punta: entra, abre Cartola Histórica, descarga las del mes y sale; una clave mala, un solo intento', { skip: sinNavegador, timeout: 420000 }, async () => {
  const { S, visto, url } = await sitio();
  try {
    const receta = { inicio: url, esperaMs: 15000, descargaMs: 15000 };
    const pasos = [];
    const r = await Bci.traerCartolas({ rut: '12.345.678-5', clave: CLAVE, periodo: '2026-09', rutEmpresa: '78194394-0' }, { receta, oculto: true, alPaso: (p) => pasos.push(p) });
    assert.equal(r.estado, 'OK', r.mensaje + ' ' + JSON.stringify(r.diagnostico));
    assert.deepEqual(r.archivos.filter((a) => a.numero).map((a) => [a.numero, a.fecha, Buffer.from(a.base64, 'base64').toString()]),
      [['019', '2026-09-16', 'PK-falso-019'], ['020', '2026-09-30', 'PK-falso-020'], ['021', '2026-10-19', 'PK-falso-021']]);
    // 10-12-2026: después de las cartolas, las transferencias RECIBIDAS y el historial de pagos, sin tocar «Transferir» ni «Pagar».
    assert.deepEqual(r.archivos.filter((a) => !a.numero).map((a) => [a.nombre, Buffer.from(a.base64, 'base64').toString()]),
      [['Transferencias BCI 2026-09.xlsx', 'PK-doc-recibidas'], ['Pagos de cuentas BCI 2026-09.xlsx', 'PK-doc-pagos']]);
    assert.deepEqual([visto.transferir || 0, visto.pagar || 0], [0, 0], 'nunca entra a transferir ni a pagar');
    assert.match(r.mensaje, /3 cartolas descargadas y transferencias y pagos de cuentas\./);
    assert.ok(pasos.some((p) => /Consulta de Transferencias \(solo mirar/.test(p)));
    assert.match(r.archivos[0].nombre, /^Cartola BCI N° 019 del 2026-09-16\.xlsx$/);
    assert.deepEqual([visto.intentos, visto.salir], [1, 1], 'un ingreso y cierra la sesión');
    assert.deepEqual([visto.omitir, visto.registrar], [1, 0], '«Registra tu Dispositivo de confianza»: omite, nunca registra');
    assert.equal(visto.empresa, '78194394-0', 'en «Convenios Relacionados al Usuario» entra con la empresa pedida (AYS)');
    assert.ok(pasos.some((p) => /Eligiendo la empresa ASESORIAS INTEGRALES AYS SPA \(intento 1\)/.test(p)), 'al primer intento, con el enlace del convenio (' + pasos.join(' | ') + ')');

    // Varias empresas y no se dijo cuál: se detiene y las nombra (sin adivinar). Una que no está: también.
    const sinEmpresa = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-09' }, { receta, oculto: true });
    assert.equal(sinEmpresa.estado, 'EMPRESA', sinEmpresa.mensaje);
    assert.match(sinEmpresa.mensaje, /RPD SPA \(77\.921\.008-1\).*AYS SPA \(78\.194\.394-0\).*OTRA EMPRESA LTDA \(76\.111\.222-3\)/);
    assert.ok(sinEmpresa.diagnostico.formulario.some((c) => /empresa: ASESORIAS INTEGRALES AYS SPA/.test(c)));
    const otra = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-09', rutEmpresa: '99.999.999-9' }, { receta, oculto: true });
    assert.equal(otra.estado, 'EMPRESA', otra.mensaje);
    assert.match(otra.mensaje, /no tiene la empresa 99\.999\.999-9/);
    assert.ok(pasos.some((p) => /Cartola Histórica/.test(p)));

    const sinMes = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-12', rutEmpresa: '781943940' }, { receta, oculto: true });
    assert.equal(sinMes.estado, 'SIN_CARTOLAS');
    assert.match(sinMes.mensaje, /N° 022 del 2026-10-30/);
    // 10-12-2026: un mes anterior a lo que lista el banco: dice desde cuándo hay (el BCI real no muestra todo el historial).
    const viejo = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-01', rutEmpresa: '781943940', documentos: false }, { receta, oculto: true });
    assert.equal(viejo.estado, 'SIN_CARTOLAS');
    assert.match(viejo.mensaje, /la más antigua que muestra es la N° 018 del 2026-08-31\)\. Las anteriores hay que pedirlas al banco/);

    // «INGRESAR» que no responde: espera, ve que no avanzó y envía UNA vez más (con Enter). Un solo ingreso al banco.
    visto.intentos = 0;
    const lineasLenta = [];
    const lenta =await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-09', rutEmpresa: '78194394-0', documentos: false },
      { receta: Object.assign({}, receta, { inicio: url.replace('/login', '/login-lenta'), clicMs: 3000 }), oculto: true, registro: (x) => lineasLenta.push(x) });
    assert.equal(lenta.estado, 'OK', lenta.mensaje + ' ' + JSON.stringify(lenta.diagnostico));
    assert.equal(visto.intentos, 1, 'llegó un solo envío al banco');
    assert.ok(lineasLenta.some((x) => /«Ingresar» no (respondió|se pudo apretar)/.test(x)) && lineasLenta.some((x) => /Enter en la clave/.test(x)), lineasLenta.join(' | '));

    visto.intentos = 0;
    const t0 = Date.now();
    const mala = await Bci.traerCartolas({ rut: '12345678-5', clave: 'otra-clave', periodo: '2026-09' }, { receta, oculto: true });
    assert.equal(mala.estado, 'CLAVE_INVALIDA', mala.mensaje);
    assert.match(mala.mensaje, /Autentificación incorrecta/);
    assert.ok(Date.now() - t0 < 12000, 'la página «clave inválida» del BCI se reconoce al tiro, sin esperar el plazo');
    assert.equal(visto.intentos, 1, 'no reintenta: el banco bloquea la clave');
    assert.equal(mala.diagnostico.url, '127.0.0.1/pyme/clave-invalida');
    const dg = JSON.stringify(mala.diagnostico);
    assert.ok(!dg.includes('otra-clave') && !dg.includes('12345678'), 'el diagnóstico no lleva el RUT ni la clave');
    assert.ok(mala.diagnostico.formulario.some((c) => /#clave/.test(c) && /10 escritos/.test(c)), 'del formulario solo cuántos caracteres: ' + dg);

    // Un aviso en la misma página de ingreso también se reconoce (un solo intento).
    visto.intentos = 0;
    const antigua = await Bci.traerCartolas({ rut: '12345678-5', clave: 'antigua', periodo: '2026-09' }, { receta, oculto: true });
    assert.deepEqual([antigua.estado, visto.intentos], ['CLAVE_INVALIDA', 1], antigua.mensaje);

    // Si el formulario pide otro dato o la clave no cabe, se detiene ANTES de «Ingresar»: no gasta ningún intento.
    visto.intentos = 0;
    const extra = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-09' }, { receta: Object.assign({}, receta, { inicio: url.replace('/login', '/login-extra') }), oculto: true });
    assert.equal(extra.estado, 'NO_INGRESADO', extra.mensaje);
    assert.match(extra.mensaje, /RUT empresa/);
    const corta = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-09' }, { receta: Object.assign({}, receta, { inicio: url.replace('/login', '/login-corta') }), oculto: true });
    assert.equal(corta.estado, 'NO_INGRESADO', corta.mensaje);
    assert.match(corta.mensaje, /8 de 23 caracteres/);
    assert.equal(visto.intentos, 0, 'ninguno de los dos llegó al banco');
    assert.ok(mala.diagnostico.formulario.some((c) => /reCAPTCHA invisible/.test(c)), 'el diagnóstico avisa del reCAPTCHA invisible');

    // Un CAPTCHA que sí pide algo (la casilla «No soy un robot») detiene al robot; el invisible no.
    const cap = await Bci.traerCartolas({ periodo: '2026-09' }, { receta: Object.assign({}, receta, { inicio: url.replace('/login', '/login-captcha'), ingresoManualMs: 5000 }), oculto: true });
    assert.equal(cap.estado, 'CAPTCHA', cap.mensaje);
  } finally { S.close(); }
});

test('revisión 04-11: portal en otra pestaña, menú dentro de un componente y página desconocida con su recorrido', { skip: sinNavegador, timeout: 180000 }, async () => {
  const { S, visto, url } = await sitio();
  try {
    const receta = { inicio: url, esperaMs: 12000, descargaMs: 15000, quietoMs: 3000, entradaMs: 20000 };
    const con = (v) => Object.assign({}, receta, { inicio: url.replace('/login', '/login-' + v) });
    // 1) El banco abre el portal en otra pestaña: el robot la sigue (antes esperaba en la de ingreso hasta agotar el plazo).
    const lineas = [];
    const pes = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-10', documentos: false }, { receta: con('pestana'), oculto: true, registro: (m) => lineas.push(m) });
    assert.equal(pes.estado, 'OK', pes.mensaje + ' ' + JSON.stringify(pes.diagnostico));
    assert.deepEqual(pes.archivos.map((a) => a.numero), ['021', '022']);
    assert.ok(lineas.some((l) => /otra pestaña/.test(l)), 'queda anotado en el recorrido: ' + lineas.join(' | '));
    assert.ok(lineas.some((l) => /^clic: .*«Cartola Histórica»/.test(l)), 'los clics quedan grabados');
    assert.ok(!lineas.join(' ').includes(CLAVE) && !lineas.join(' ').includes('12345678'), 'el recorrido no lleva la clave ni el RUT');
    // 2) El menú está dentro de un componente (shadow DOM): igual lo encuentra.
    const som = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-10', documentos: false }, { receta: con('sombra'), oculto: true });
    assert.equal(som.estado, 'OK', som.mensaje + ' ' + JSON.stringify(som.diagnostico));
    // 2b) 09-12-2026: el tablero nuevo, sin menú Cuentas, con el acceso «Cartola Histórica arrow_forward». Nunca «Transferir».
    const tab = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-10' }, { receta: con('tablero'), oculto: true });
    assert.equal(tab.estado, 'OK', tab.mensaje + ' ' + JSON.stringify(tab.diagnostico));
    assert.deepEqual(tab.archivos.filter((a) => a.numero).map((a) => a.numero), ['021', '022']);
    assert.ok(!visto.transferir, 'nunca entra a Transferir');
    // 3) Una página que no conoce: dice dónde quedó (no «el banco no respondió»), con sus botones y el recorrido.
    visto.intentos = 0;
    const t0 = Date.now();
    const raro = await Bci.traerCartolas({ rut: '12345678-5', clave: CLAVE, periodo: '2026-10' }, { receta: con('raro'), oculto: true });
    assert.equal(raro.estado, 'PAGINA_DISTINTA', raro.mensaje);
    assert.match(raro.mensaje, /127\.0\.0\.1\/destino-raro/);
    assert.ok(Date.now() - t0 < 40000, 'no espera el plazo largo de la entrada');
    assert.equal(visto.intentos, 1);
    assert.ok(raro.diagnostico.elementos.some((e) => /Productos/.test(e)), JSON.stringify(raro.diagnostico));
    assert.ok(raro.diagnostico.recorrido.some((l) => /^página: 127\.0\.0\.1\/destino-raro/.test(l)), JSON.stringify(raro.diagnostico.recorrido));
  } finally { S.close(); }
});

test('varios meses (12-11-2026): una sola entrada al banco, todas las cartolas del rango, cada una entregada al bajar', { skip: sinNavegador, timeout: 600000 }, async () => {
  const { S, visto, url } = await sitio();
  try {
    const receta = { inicio: url, esperaMs: 15000, descargaMs: 15000 };
    const llegaron = [], meses = [], lineas = [];
    const r = await Bci.traerCartolas({ rut: '12.345.678-5', clave: CLAVE, periodo: '2026-08', hasta: '2026-09', rutEmpresa: '78194394-0' },
      { receta, oculto: true, registro: (x) => lineas.push(x), alArchivo: (a) => llegaron.push(a.numero), alMes: (m) => meses.push(m.periodo + ':' + m.estado + ':' + m.numeros.join('/')) });
    assert.equal(r.estado, 'OK', r.mensaje + ' ' + JSON.stringify(r.diagnostico));
    assert.deepEqual(r.archivos.filter((a) => a.numero).map((a) => a.numero), ['018', '019', '020', '021'], 'agosto, septiembre y la primera de octubre (cierre de septiembre)');
    assert.deepEqual(llegaron.filter(Boolean), ['018', '019', '020', '021']);
    assert.deepEqual(r.meses.map((m) => m.periodo + ':' + m.estado + ':' + m.numeros.join('/')), ['2026-08:OK:018', '2026-09:OK:019/020/021']);
    assert.deepEqual(meses, ['2026-08:OK:018', '2026-09:OK:019/020/021'], 'agosto se avisa apenas se pasa a septiembre');
    assert.ok(!visto.ultima, 'pasa de página con «›», nunca salta a la última («»»)');
    assert.ok(!visto.carrusel, 'no aprieta un «Siguiente» que no es de la lista');
    assert.ok(lineas.some((x) => /«página siguiente» por Chrome/.test(x)), 'el paginador cerrado se aprieta por el protocolo de Chrome: ' + lineas.filter((x) => /lista de cartolas/.test(x)).join(' | '));
    assert.deepEqual([visto.intentos, visto.salir], [1, 1], 'un ingreso y una salida para todo el rango');

    // 10-12-2026, idea de la oficina: «Filas por página» en 100 → todo en una página, sin paginar.
    visto.conFilas = true;
    const l2 = [];
    const cien = await Bci.traerCartolas({ rut: '12.345.678-5', clave: CLAVE, periodo: '2026-08', rutEmpresa: '78194394-0', documentos: false }, { receta, oculto: true, registro: (x) => l2.push(x) });
    assert.equal(cien.estado, 'OK', cien.mensaje + ' ' + l2.filter((x) => /lista de cartolas/.test(x)).join(' | '));
    assert.deepEqual(cien.archivos.map((x) => x.numero), ['018', '019']);
    assert.equal(visto.filas, '100');
    // Al volver a la lista por el menú (vuelve a 4 filas y se redibuja), «Filas por página» se pone otra vez en 100.
    assert.ok(l2.filter((x) => /Filas por página: 4 → 100/.test(x)).length >= 2, l2.filter((x) => /lista de cartolas/.test(x)).join(' | '));
    assert.ok(l2.some((x) => /Filas por página: 4 → 100 \(4 → 5 filas\)/.test(x)), l2.filter((x) => /lista de cartolas/.test(x)).join(' | '));
    assert.ok(!l2.some((x) => /página siguiente|se apretó/.test(x)) && l2.some((x) => /ya es la última página/.test(x)), 'con 100 filas no pagina: ' + l2.filter((x) => /lista de cartolas/.test(x)).join(' | '));
    assert.match(r.mensaje, /4 cartolas descargadas de 2026-08 a 2026-09/);

    // 10-12-2026, video de la oficina + lo que pasó en el BCI real: la lista es de UN año («2026 ⌄») y el chat del banco,
    // abierto, dejaba al robot esperando. Diciembre de 2025 con el chat colgado en pantalla: elige 2025, baja sus dos
    // cartolas, pasa a 2026 por la primera del mes siguiente, y ningún paso queda esperando al chat.
    visto.conChat = true; visto.anios = [];
    const l3 = [];
    const t0 = Date.now();
    const dic = await Bci.traerCartolas({ rut: '12.345.678-5', clave: CLAVE, periodo: '2025-12', rutEmpresa: '78194394-0', documentos: false }, { receta, oculto: true, registro: (x) => l3.push(x) });
    const lineas3 = l3.filter((x) => /lista de cartolas|cartola N°/.test(x)).join(' | ');
    assert.equal(dic.estado, 'OK', dic.mensaje + ' ' + lineas3);
    assert.deepEqual(dic.archivos.map((x) => x.numero), ['092', '093', '018'], 'diciembre de 2025 y la primera cartola posterior (en la lista de 2026)');
    // Al volver a la lista por el menú, el banco la muestra otra vez en 2026 (el año actual): se vuelve a elegir 2025.
    assert.ok(visto.anios.length >= 1 && visto.anios.every((x) => x === '2025'), 'eligió los años: ' + visto.anios.join(','));
    assert.ok(l3.some((x) => /año 2026 → 2025/.test(x)), lineas3);
    assert.ok(Date.now() - t0 < 150000, 'el chat colgado no hizo esperar: ' + Math.round((Date.now() - t0) / 1000) + ' s');
    assert.ok(!visto.fantasma, 'nunca aprieta la paginación escondida fuera de la pantalla');
  } finally { S.close(); }
});
