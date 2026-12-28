/**
 * credenciales-v2.js — bóveda de credenciales de la empresa (2026-10-07;
 * backend/logica/credenciales.js).
 *
 * La ven el super admin y quien tenga acceso a alguna categoría (la sesión
 * trae `cuenta.credenciales === true`). La lista —plataforma, usuario, quién
 * tiene acceso, verificación en dos pasos, cuándo se cambió la clave— se ve
 * con la sesión de SIGSO; VER, crear o cambiar una clave pide abrir la bóveda
 * con el código de Google Authenticator (se cierra sola a los 15 min).
 *
 * 2026-10-19: pestaña «Clientes» (categoría «Claves de clientes»): una tabla
 * por empresa con su mutual adherida y el usuario y la clave de la Mutual y de
 * la SEREMI, para Prevención; con «¿funcionó?» y carga pegando desde Excel.
 *
 * Expone `SigsoCredenciales.montar(el, { categoria })`, que usa Hompy para su
 * sección «Redes sociales», y `abrirBoveda()`, que hace de candado en ambos.
 */
(function () {
  'use strict';

  var U = UIv2;
  var LLAVE_TOKEN = 'sigso_cred_boveda';
  var LLAVE_EQUIPO = 'sigso_fin_equipo';
  var QR_SRC = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
  var QR_SRI = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k';
  var ROL = { ADMINISTRA: 'Administra', EDITA: 'Edita', PUBLICA: 'Publica', CONSULTA: 'Consulta' };
  var CADA = { 0: 'No se cambia', 30: 'Cada mes', 90: 'Cada 3 meses', 180: 'Cada 6 meses', 365: 'Cada año' };
  var MARCAS = [
    [/facebook|meta/i, '#1877F2', 'f'], [/instagram/i, '#D62976', 'ig'], [/tiktok/i, '#111111', 'tt'], [/linkedin/i, '#0A66C2', 'in'],
    [/youtube/i, '#E00000', 'yt'], [/whatsapp/i, '#1FA855', 'wa'], [/^x$|twitter/i, '#111111', 'x'], [/google|gmail/i, '#4285F4', 'g'],
    [/sii/i, '#0B4F8A', 'sii'], [/tgr|tesorer/i, '#7A1F2B', 'tgr'], [/previred/i, '#00838F', 'pr']
  ];
  var ACCIONES = {
    ENTRAR: ['Abrió la bóveda', 'ok'], SALIR: ['Cerró la bóveda', 'neutro'], CODIGO_INCORRECTO: ['Código incorrecto', 'alerta'],
    AUTENTICADOR_PREPARADO: ['Generó la clave del autenticador', 'info'], AUTENTICADOR_ACTIVADO: ['Activó su autenticador', 'ok'],
    AUTENTICADOR_CLAVE_INCORRECTA: ['Contraseña incorrecta al registrar', 'alerta'], AUTENTICADOR_REINICIADO: ['Autenticador reiniciado en el servidor', 'alerta'], VER_CLAVE: ['Vio una clave', 'alerta'],
    CREAR: ['Agregó una credencial', 'ok'], EDITAR: ['Editó una credencial', 'info'], CAMBIAR_CLAVE: ['Cambió una clave', 'ok'],
    MOVER: ['Cambió de categoría', 'info'], RETIRAR: ['Retiró una credencial', 'alerta'], REACTIVAR: ['Reactivó una credencial', 'info'],
    CREAR_CATEGORIA: ['Creó una categoría', 'info'], EDITAR_CATEGORIA: ['Editó una categoría', 'info'],
    DAR_ACCESO: ['Dio acceso', 'ok'], QUITAR_ACCESO: ['Quitó acceso', 'alerta'], VER_BITACORA: ['Revisó la bitácora', 'neutro'],
    CLAVE_FUNCIONA: ['Probó una clave: funciona', 'ok'], CLAVE_NO_FUNCIONA: ['Probó una clave: no funciona', 'critico'],
    VER_CLAVE_PERSONA: ['Vio la clave de SIGSO de una persona', 'alerta'], ASIGNAR_CLAVE_PERSONA: ['Asignó una clave de SIGSO', 'ok'], ENVIAR_ACCESO_PERSONA: ['Envió por correo los datos de acceso', 'info'], CORREO_COMO_CLAVE: ['Dejó el correo como usuario y clave', 'info'],
    BORRAR_CLAVE: ['Borró una clave', 'alerta'], IMPORTAR_CLIENTES: ['Cargó claves desde Excel', 'info']
  };
  var CAT_GDE = 'gde'; // cuentas de GDE por empresa: tarjetas normales con carga desde Excel
  var CAT_CLIENTES = 'clientes'; // categoría con tabla propia (credencialesClientes.js)

  var raiz_ = null, vista_ = 'cuentas', cat_ = '', d_ = null, turno_ = 0, reloj_ = null, ultimoUso_ = 0, inactividad_ = 15, verRetiradas_ = false;
  var emp_ = '', busca_ = '', topeGde_ = 20; // empresa elegida ('' = todas, SIN_EMPRESA) y buscador
  var SIN_EMPRESA = '-';
  var WEB = { facebook: 'https://www.facebook.com', instagram: 'https://www.instagram.com', tiktok: 'https://www.tiktok.com', linkedin: 'https://www.linkedin.com', youtube: 'https://www.youtube.com', canva: 'https://www.canva.com', sii: 'https://www.sii.cl', previred: 'https://www.previred.com', gmail: 'https://mail.google.com' };
  var PLATAFORMAS = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube', 'X (Twitter)', 'WhatsApp Business', 'Gmail', 'Meta Business Suite', 'Página web', 'Dominio y hosting', 'SII', 'TGR', 'Previred', 'Dirección del Trabajo', 'Mutual de Seguridad', 'Cloudflare', 'Canva', 'WiFi'];
  var cli_ = null, cliFiltro_ = 'todas', cliBusca_ = '', cliMutual_ = '', cliTope_ = 60;
  var eq_ = null, eqBusca_ = ''; // claves de SIGSO del equipo (solo el super admin)
  var montados_ = []; // vistas incrustadas (Hompy) que se repintan al guardar

  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function aviso(t, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'info' }); }
  function token() { try { return sessionStorage.getItem(LLAVE_TOKEN) || ''; } catch (e) { return ''; } }
  function guardarToken(t) { try { if (t) sessionStorage.setItem(LLAVE_TOKEN, t); else sessionStorage.removeItem(LLAVE_TOKEN); } catch (e) { /* sin storage */ } pintarPildora(); }
  function equipo() {
    try {
      var e = localStorage.getItem(LLAVE_EQUIPO);
      if (!e) { e = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^\w-]/g, ''); localStorage.setItem(LLAVE_EQUIPO, e); }
      return e;
    } catch (err) { return 'sin-almacenamiento'; }
  }
  function api(accion, datos) {
    var d = Object.assign({ equipo: equipo(), boveda_token: token() }, datos || {});
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d).then(function (r) {
      if (r && r.boveda_cerrada) guardarToken('');
      else if (r && r.ok && d.boveda_token) ultimoUso_ = Date.now();
      return r;
    }).catch(function (e) { return { ok: false, message: (e && e.message) || 'No se pudo conectar.' }; });
  }
  /** Llama una acción que necesita la bóveda: la abre antes si hace falta y reintenta una vez si se cerró. */
  function conBoveda(accion, datos) {
    var antes = token() ? Promise.resolve(true) : abrirBoveda();
    return antes.then(function (ok) {
      if (!ok) return { ok: false, message: 'La bóveda sigue cerrada.', cancelado: true };
      return api(accion, datos).then(function (r) {
        if (!r || !r.boveda_cerrada) return r;
        return abrirBoveda().then(function (ok2) { return ok2 ? api(accion, datos) : r; });
      });
    });
  }
  function fecha(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  function fechaHora(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  }
  function hoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
  function marca(plataforma) {
    for (var i = 0; i < MARCAS.length; i++) if (MARCAS[i][0].test(plataforma)) return { color: MARCAS[i][1], sigla: MARCAS[i][2] };
    return { color: '', sigla: U.iniciales(String(plataforma).replace(/[^\p{L}\p{N}\s]/gu, ' ')).slice(0, 2).toLowerCase() };
  }
  function categoria(id) { return ((d_ && d_.categorias) || []).filter(function (c) { return c.id === id; })[0] || { id: id, nombre: id, icono: 'llave' }; }
  /** Las categorías de tarjetas (todas menos «Claves de clientes», que es una tabla). */
  function catsGenerales() { return ((d_ && d_.categorias) || []).filter(function (c) { return c.id !== CAT_CLIENTES; }); }
  function hayGde() { return ((d_ && d_.categorias) || []).some(function (c) { return c.id === CAT_GDE; }); }
  function hayClientes() { return ((d_ && d_.categorias) || []).some(function (c) { return c.id === CAT_CLIENTES; }); }
  // --- Empresas -----------------------------------------------------------------------------------
  function empresas() { return (d_ && d_.empresas) || []; }
  function empresa(id) { return empresas().filter(function (e) { return e.id === id; })[0] || null; }
  function nombreEmp(c) { var e = empresa(c.empresa_id); return e ? e.nombre : ''; }
  function logoEmp(e, clase) {
    return '<span class="cr2-emplogo' + (clase ? ' ' + clase : '') + '" style="--emp:' + txt(e.color || '#4a5568') + '"><b>' + txt(U.iniciales(e.nombre)) + '</b>' + (e.logo ? '<img src="' + txt(e.logo) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '</span>';
  }
  // Un logo que no carga deja a la vista las iniciales.
  document.addEventListener('error', function (ev) { var i = ev.target; if (i && i.tagName === 'IMG' && i.parentNode && i.parentNode.classList.contains('cr2-emplogo')) i.remove(); }, true);
  /** De qué empresa parece ser una cuenta, por su usuario, web o titular. Solo se propone: la persona confirma. */
  function sugerirEmpresa(c) {
    var pega = function (s) { return sinTildes(s).replace(/[^a-z0-9]+/g, ''); }, t = [c.usuario, c.titular, c.url, c.uso, c.plataforma].map(pega).join(' ');
    return empresas().filter(function (e) { var n = pega(e.nombre); return n.length > 2 && t.indexOf(n) !== -1; }).sort(function (a, b) { return b.nombre.length - a.nombre.length; })[0] || null;
  }
  /** Cuentas de clientes en GDE: van aparte, no son de una empresa del grupo. */
  function esGdeCliente(c) { return c.categoria_id === CAT_GDE && !c.empresa_id; }
  function copiar(texto, que) {
    var listo = function () { aviso((que || 'Texto') + ' copiado. Se borrará del portapapeles en 30 segundos.', 'exito'); setTimeout(function () { try { navigator.clipboard.writeText(''); } catch (e) { /* nada */ } }, 30000); };
    try { navigator.clipboard.writeText(texto).then(listo, function () { aviso('No se pudo copiar. Selecciónalo y cópialo a mano.', 'alerta'); }); }
    catch (e) { aviso('No se pudo copiar. Selecciónalo y cópialo a mano.', 'alerta'); }
  }

  function reducido() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  /** Candado dibujado aquí para poder animar el arco (se abre con la clase cr2-desbloqueo / cr2--abierta). */
  function candadoSvg(tam) {
    return '<svg class="cr2-candado" width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path class="cr2-candado__arco" d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="4.5" y="11" width="15" height="10" rx="2.5"/><path class="cr2-candado__ojo" d="M12 15v2.5"/></svg>';
  }
  var GLIFOS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#$%&*@?!';
  /** Efecto «descifrando»: cada carácter gira entre símbolos y se fija de izquierda a derecha. */
  function descifrarEn(el, texto, alTerminar) {
    if (el._descifrando) cancelAnimationFrame(el._descifrando);
    if (reducido() || !texto) { el.textContent = texto; if (alTerminar) alTerminar(); return; }
    var inicio = performance.now(), dur = Math.min(900, 260 + texto.length * 45);
    el.classList.add('cr2-descifrando');
    (function paso(ahora) {
      var t = (ahora - inicio) / dur, fijos = Math.floor(Math.max(0, Math.min(1, t)) * texto.length), s = texto.slice(0, fijos);
      for (var i = fijos; i < texto.length; i++) s += texto[i] === ' ' ? ' ' : GLIFOS[Math.floor(Math.random() * GLIFOS.length)];
      el.textContent = s;
      if (t < 1) el._descifrando = requestAnimationFrame(paso);
      else { el._descifrando = null; el.textContent = texto; el.classList.remove('cr2-descifrando'); if (alTerminar) alTerminar(); }
    })(inicio);
  }
  /** Al ocultar: los caracteres vuelven a puntos de derecha a izquierda. */
  function cifrarEn(el, largo) {
    if (el._descifrando) cancelAnimationFrame(el._descifrando);
    var puntos = '•'.repeat(Math.min(largo, 16));
    if (reducido()) { el.textContent = puntos; return; }
    var actual = el.textContent, inicio = performance.now(), dur = 280;
    (function paso(ahora) {
      var t = Math.min(1, (ahora - inicio) / dur), quedan = Math.round((1 - t) * actual.length);
      el.textContent = actual.slice(0, quedan) + puntos.slice(quedan);
      if (t < 1) el._descifrando = requestAnimationFrame(paso); else { el._descifrando = null; el.textContent = puntos; }
    })(inicio);
  }
  /** Mostrar/ocultar una clave con el efecto (lo usan las dos ventanas de «ver clave»). */
  function alternarClave(el, b, clave) {
    var x = el.querySelector('.js-cr-clave-txt'), oculta = x.dataset.oculta === '1';
    if (oculta) descifrarEn(x, clave); else cifrarEn(x, clave.length);
    x.dataset.oculta = oculta ? '0' : '1';
    x.classList.toggle('cr2-ver__clave--visible', oculta);
    b.innerHTML = U.ico(oculta ? 'ojoTachado' : 'ojo', 14); b.title = oculta ? 'Ocultar' : 'Mostrar';
  }

  // --- El candado: abrir la bóveda (y registrar el autenticador la primera vez) --------------
  function casillas() {
    var h = '<div class="fin2-digitos cr2-digitos" role="group" aria-label="Código de 6 dígitos">';
    for (var i = 0; i < 6; i++) h += '<input class="fin2-digito" inputmode="numeric" autocomplete="one-time-code" aria-label="Dígito ' + (i + 1) + '" data-i="' + i + '">';
    return h + '</div>';
  }
  function modal(html) {
    var el = document.createElement('div');
    el.className = 'sx2 sx2-dialogo cr2-modal';
    el.innerHTML = '<div class="sx2-drawer__telon js-cr-cerrar"></div><div class="sx2-dialogo__caja cr2-modal__caja" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(el);
    return el;
  }
  function enlazarCasillas(el, alCompletar) {
    el.addEventListener('input', function (ev) {
      var i = ev.target;
      if (!i.classList.contains('fin2-digito')) return;
      var v = i.value.replace(/\D/g, ''), todas = el.querySelectorAll('.fin2-digito');
      if (v.length > 1) {
        var desde = v.length >= 6 ? 0 : Number(i.dataset.i) || 0;
        v.slice(0, 6 - desde).split('').forEach(function (dd, k) { if (todas[desde + k]) todas[desde + k].value = dd; });
        var ult = todas[Math.min(desde + v.length, 6) - 1]; if (ult) ult.focus();
      } else { i.value = v; if (v && i.nextElementSibling) i.nextElementSibling.focus(); }
      var cod = Array.prototype.map.call(todas, function (x) { return x.value; }).join('');
      if (cod.length === 6) alCompletar(cod);
    });
    el.addEventListener('keydown', function (ev) {
      var i = ev.target;
      if (i.classList && i.classList.contains('fin2-digito') && ev.key === 'Backspace' && !i.value && i.previousElementSibling) i.previousElementSibling.focus();
    });
  }
  function limpiarCasillas(el, msg) {
    var c = el.querySelectorAll('.fin2-digito');
    Array.prototype.forEach.call(c, function (i) { i.value = ''; });
    if (c[0]) c[0].focus();
    var e = el.querySelector('.js-cr-err'); if (e) e.textContent = msg || '';
    var caja = el.querySelector('.fin2-digitos'); if (caja) { caja.classList.remove('fin2-sacude'); void caja.offsetWidth; caja.classList.add('fin2-sacude'); }
  }
  function cargarLibQr() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    return new Promise(function (ok, mal) {
      var s = document.createElement('script');
      s.src = QR_SRC; s.integrity = QR_SRI; s.crossOrigin = 'anonymous';
      s.onload = function () { window.qrcode ? ok(window.qrcode) : mal(); };
      s.onerror = mal;
      document.head.appendChild(s);
    });
  }

  var abriendo_ = null;
  /** Devuelve Promise<boolean>: true si la bóveda quedó abierta. */
  function abrirBoveda() {
    if (token()) return Promise.resolve(true);
    if (abriendo_) return abriendo_;
    abriendo_ = api('credEstado').then(function (r) {
      return new Promise(function (resolver) {
        var el, terminado = false;
        function fin(ok) {
          if (terminado) return; terminado = true;
          document.removeEventListener('keydown', esc);
          if (el && el.parentNode) el.parentNode.removeChild(el);
          abriendo_ = null; resolver(ok);
        }
        function esc(ev) { if (ev.key === 'Escape') fin(false); }
        document.addEventListener('keydown', esc);
        var cerrar = U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-cr-cerrar cr2-modal__x' });
        if (!r || !r.ok) {
          el = modal(cerrar + '<span class="cr2-modal__ico">' + U.ico('alerta', 26) + '</span><h2 class="sx2-dialogo__titulo">No se pudo abrir la bóveda</h2><p class="sx2-dialogo__texto">' + txt((r && r.message) || 'Inténtalo de nuevo.') + '</p>');
        } else if (!r.data.llave_configurada) {
          el = modal(cerrar + '<span class="cr2-modal__ico">' + U.ico('llave', 26) + '</span><h2 class="sx2-dialogo__titulo">Falta la llave de la bóveda</h2><p class="sx2-dialogo__texto">Las claves se guardan cifradas con una llave que solo existe en el servidor. Cuando esté configurada, aquí podrás abrir la bóveda.</p>');
        } else if (r.data.sesion_activa && token()) {
          return fin(true);
        } else if (r.data.autenticador_activo) {
          inactividad_ = r.data.inactividad_min || inactividad_;
          el = modal(cerrar +
            '<span class="cr2-modal__ico">' + candadoSvg(26) + '</span>' +
            '<h2 class="sx2-dialogo__titulo">Abrir la bóveda</h2>' +
            '<p class="sx2-dialogo__texto">Escribe el código de 6 dígitos de <b>Google Authenticator</b> («SIGSO Credenciales»).</p>' +
            casillas() + '<p class="fin2-error js-cr-err" role="alert"></p>' +
            '<p class="cr2-modal__pie">' + U.ico('escudo', 13) + ' Queda registrado quién abre y qué clave ve. Se cierra sola a los ' + inactividad_ + ' min.</p>');
          enlazarCasillas(el, function (cod) {
            el.querySelectorAll('.fin2-digito').forEach(function (i) { i.disabled = true; });
            api('credEntrar', { codigo: cod }).then(function (x) {
              el.querySelectorAll('.fin2-digito').forEach(function (i) { i.disabled = false; });
              if (!x || !x.ok) return limpiarCasillas(el, (x && x.message) || 'No se pudo abrir.');
              ultimoUso_ = Date.now(); inactividad_ = x.data.inactividad_min || inactividad_;
              guardarToken(x.data.boveda_token); iniciarReloj();
              // El candado se abre (y se pone verde) antes de que la ventana se vaya.
              var caja = el.querySelector('.cr2-modal__caja');
              caja.classList.add('cr2-desbloqueo');
              setTimeout(function () { caja.classList.add('cr2-abre'); }, reducido() ? 0 : 520);
              setTimeout(function () { fin(true); }, reducido() ? 0 : 900);
            });
          });
        } else {
          el = modal(cerrar + registroHtml());
          enlazarRegistro(el, function () { fin(true); });
        }
        el.addEventListener('click', function (ev) { if (ev.target.closest('.js-cr-cerrar')) fin(false); });
        setTimeout(function () { var p = el.querySelector('.fin2-digito, input'); if (p) p.focus(); }, 60);
      });
    });
    return abriendo_;
  }
  function registroHtml() {
    return '<span class="cr2-modal__ico">' + U.ico('llave', 26) + '</span>' +
      '<h2 class="sx2-dialogo__titulo">Activa tu acceso a la bóveda</h2>' +
      '<p class="sx2-dialogo__texto">Una sola vez. Necesitas tu teléfono con <b>Google Authenticator</b>. Es distinto del de Finanzas.</p>' +
      '<form class="js-cr-clave cr2-reg">' +
        '<label class="fin2-label" for="cr-pass">Tu contraseña de SIGSO</label>' +
        '<input id="cr-pass" type="password" class="fin2-input" autocomplete="current-password" required>' +
        '<p class="fin2-ayuda">Se pide de nuevo para que nadie con tu sesión abierta registre su propio teléfono.</p>' +
        '<p class="fin2-error js-cr-err" role="alert"></p>' +
        U.boton({ texto: 'Continuar', icono: 'derecha', variante: 'primario', tipo: 'submit' }) +
      '</form>';
  }
  function enlazarRegistro(el, listo) {
    el.addEventListener('submit', function (ev) {
      if (!ev.target.classList.contains('js-cr-clave')) return;
      ev.preventDefault();
      var b = ev.target.querySelector('button'); b.disabled = true;
      api('credPrepararAutenticador', { password: el.querySelector('#cr-pass').value }).then(function (r) {
        b.disabled = false;
        if (!r || !r.ok) { el.querySelector('.js-cr-err').textContent = (r && r.message) || 'No se pudo continuar.'; return; }
        var caja = el.querySelector('.cr2-modal__caja');
        caja.classList.add('cr2-modal__caja--ancha');
        caja.innerHTML = U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-cr-cerrar cr2-modal__x' }) +
          '<h2 class="sx2-dialogo__titulo">Escanea el código</h2>' +
          '<div class="cr2-qr-fila"><div class="fin2-qr cr2-qr" id="cr-qr">' + U.ico('candado', 28) + '</div>' +
          '<div class="cr2-qr-txt"><p>En Google Authenticator toca <b>+</b> → <b>Escanear un código QR</b>.</p>' +
          '<p class="fin2-ayuda">¿No puedes escanear? Elige <b>Ingresar una clave de configuración</b>, nombre «SIGSO Credenciales», y escribe:</p>' +
          '<code class="fin2-clave">' + txt(r.data.clave) + '</code>' +
          '<p class="fin2-ayuda">No compartas esta clave ni le saques captura.</p></div></div>' +
          '<label class="fin2-label">Código de 6 dígitos que muestra la app</label>' + casillas() + '<p class="fin2-error js-cr-err" role="alert"></p>';
        cargarLibQr().then(function (qrcode) {
          var q = qrcode(0, 'M'); q.addData(r.data.uri); q.make();
          var c = el.querySelector('#cr-qr'); if (c) c.innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
        }).catch(function () { var c = el.querySelector('#cr-qr'); if (c) c.innerHTML = '<p class="fin2-ayuda">No se pudo dibujar el QR. Usa la clave de configuración.</p>'; });
        enlazarCasillas(el, function (cod) {
          api('credActivarAutenticador', { codigo: cod }).then(function (x) {
            if (!x || !x.ok) return limpiarCasillas(el, (x && x.message) || 'No se pudo activar.');
            ultimoUso_ = Date.now(); guardarToken(x.data.boveda_token); iniciarReloj();
            aviso('Autenticador activado. La bóveda quedó abierta.', 'exito');
            listo();
          });
        });
        setTimeout(function () { var p = el.querySelector('.fin2-digito'); if (p) p.focus(); }, 60);
      });
    });
  }
  function cerrarBoveda() {
    api('credSalir').then(function () { guardarToken(''); detenerReloj(); aviso('Cerraste la bóveda.'); });
  }

  // --- Reloj de inactividad -----------------------------------------------------------------
  function iniciarReloj() {
    detenerReloj();
    reloj_ = setInterval(function () {
      if (!token()) { detenerReloj(); pintarPildora(); return; }
      var resta = inactividad_ * 60000 - (Date.now() - ultimoUso_);
      if (resta <= 0) { detenerReloj(); guardarToken(''); return; }
      document.querySelectorAll('.js-cr-reloj').forEach(function (el) {
        var m = Math.floor(resta / 60000), s = Math.floor((resta % 60000) / 1000);
        el.textContent = m + ':' + (s < 10 ? '0' : '') + s;
        el.parentNode.classList.toggle('cr2-pildora--pronto', resta < 120000);
      });
    }, 1000);
  }
  function detenerReloj() { if (reloj_) { clearInterval(reloj_); reloj_ = null; } }
  function pildora() {
    return '<span class="js-cr-pildora">' + pildoraHtml() + '</span>';
  }
  function pildoraHtml() {
    return token()
      ? '<button type="button" class="cr2-pildora cr2-pildora--abierta js-cr-cerrar-boveda" title="Cerrar la bóveda ahora">' + U.ico('candado', 14) + 'Abierta · <span class="js-cr-reloj">' + inactividad_ + ':00</span></button>'
      : '<button type="button" class="cr2-pildora js-cr-abrir-boveda" title="Abrir con el código del teléfono">' + U.ico('candado', 14) + 'Bóveda cerrada</button>';
  }
  function pintarPildora() {
    document.querySelectorAll('.js-cr-pildora').forEach(function (el) { el.innerHTML = pildoraHtml(); });
    // Todo lo que muestra el estado de la bóveda (puerta, candados de la tabla) cuelga de esta clase.
    var abierta = !!token();
    document.querySelectorAll('.cr2').forEach(function (el) {
      var antes = el.classList.contains('cr2--abierta');
      el.classList.toggle('cr2--abierta', abierta);
      if (abierta && !antes) { el.classList.remove('cr2--recien'); void el.offsetWidth; el.classList.add('cr2--recien'); }
    });
    document.querySelectorAll('.js-cc-estado-boveda').forEach(function (el) { el.innerHTML = estadoBovedaHtml(); });
  }

  // --- Ver una clave ----------------------------------------------------------------------------
  function verClave(c) {
    conBoveda('credVerClave', { id: c.id }).then(function (r) {
      if (!r || !r.ok) { if (!r || !r.cancelado) aviso((r && r.message) || 'No se pudo ver la clave.', 'alerta'); return; }
      var m = marca(c.plataforma), clave = r.data.clave || '', segundos = 60;
      var el = modal(U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-cr-cerrar cr2-modal__x' }) +
        '<div class="cr2-ver__cab"><span class="cr2-logo" style="' + (m.color ? '--cr-marca:' + m.color : '') + '">' + txt(m.sigla) + '</span>' +
          '<div><h2 class="sx2-dialogo__titulo">' + txt(c.plataforma) + '</h2><p class="cr2-ver__cat">' + txt([nombreEmp(c), categoria(c.categoria_id).nombre].filter(Boolean).join(' · ')) + '</p></div></div>' +
        (c.usuario ? '<div class="cr2-ver__fila"><span class="cr2-ver__et">Usuario</span><code class="cr2-ver__valor">' + txt(c.usuario) + '</code>' +
          U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar usuario', sm: true, clase: 'js-cr-copiar-u' }) + '</div>' : '') +
        '<div class="cr2-ver__fila"><span class="cr2-ver__et">Clave</span>' +
          (clave ? '<code class="cr2-ver__valor cr2-ver__clave js-cr-clave-txt" data-oculta="1">' + '•'.repeat(Math.min(clave.length, 16)) + '</code>' +
            U.boton({ soloIcono: true, icono: 'ojo', titulo: 'Mostrar', sm: true, clase: 'js-cr-mostrar' }) + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar clave', sm: true, clase: 'js-cr-copiar-c' })
            : '<span class="cr2-ver__vacio">No hay clave guardada.</span>') + '</div>' +
        (r.data.notas_privadas ? '<div class="cr2-ver__privadas"><span class="cr2-ver__et">Notas privadas</span><p>' + txt(r.data.notas_privadas) + '</p></div>' : '') +
        (c.dos_pasos ? '<p class="cr2-ver__2fa">' + U.ico('escudoCheck', 14) + ' Pide verificación en dos pasos' + (c.dos_pasos_donde ? ': llega a <b>' + txt(c.dos_pasos_donde) + '</b>' : '') + '.</p>' : '') +
        '<p class="cr2-modal__pie">' + U.ico('reloj', 13) + ' Esta ventana se cierra en <b class="js-cr-cuenta">' + segundos + '</b> s. Quedó registrado que la viste.</p>');
      var t = setInterval(function () { segundos--; var s = el.querySelector('.js-cr-cuenta'); if (s) s.textContent = segundos; if (segundos <= 0) cerrar(); }, 1000);
      function cerrar() { clearInterval(t); document.removeEventListener('keydown', esc); if (el.parentNode) el.parentNode.removeChild(el); }
      function esc(ev) { if (ev.key === 'Escape') cerrar(); }
      document.addEventListener('keydown', esc);
      el.addEventListener('click', function (ev) {
        if (ev.target.closest('.js-cr-cerrar')) return cerrar();
        if (ev.target.closest('.js-cr-copiar-u')) return copiar(c.usuario, 'Usuario');
        if (ev.target.closest('.js-cr-copiar-c')) return copiar(clave, 'Clave');
        var b = ev.target.closest('.js-cr-mostrar');
        if (b) alternarClave(el, b, clave);
      });
    });
  }

  // --- Formulario ------------------------------------------------------------------------------
  function generarClave() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#$%*?-_', a = new Uint32Array(18), s = '';
    crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) s += abc[a[i] % abc.length];
    return s;
  }
  function filaPersona(p) {
    p = p || {};
    return '<div class="cr2-persona-fila">' +
      '<input class="sx2-input js-cr-p" data-k="nombre" list="cr-personas" maxlength="80" value="' + txt(p.nombre || '') + '" placeholder="Nombre" aria-label="Nombre">' +
      '<select class="sx2-select js-cr-p" data-k="rol" aria-label="Qué puede hacer">' + Object.keys(ROL).map(function (k) { return '<option value="' + k + '"' + ((p.rol || 'PUBLICA') === k ? ' selected' : '') + '>' + ROL[k] + '</option>'; }).join('') + '</select>' +
      '<input class="sx2-input js-cr-p" data-k="desde" type="date" value="' + txt(p.desde || '') + '" aria-label="Desde">' +
      U.boton({ soloIcono: true, icono: 'basura', titulo: 'Quitar', sm: true, variante: 'fantasma', clase: 'js-cr-quitar-p' }) +
    '</div>';
  }
  function opcionesEmpresa(sel, vacio) {
    return '<option value="">' + vacio + '</option>' + empresas().map(function (e) { return '<option value="' + txt(e.id) + '"' + (e.id === sel ? ' selected' : '') + '>' + txt(e.nombre) + '</option>'; }).join('');
  }
  function listasDatos() {
    return '<datalist id="cr-personas">' + d_.personas.map(function (p) { return '<option value="' + txt(p.nombre) + '">'; }).join('') + '</datalist>' +
      '<datalist id="cr-plataformas">' + PLATAFORMAS.map(function (p) { return '<option value="' + txt(p) + '">'; }).join('') + '</datalist>';
  }
  function leerPersonas(form) {
    return Array.prototype.map.call(form.querySelectorAll('.cr2-persona-fila'), function (f) {
      var p = {}; f.querySelectorAll('.js-cr-p').forEach(function (i) { p[i.dataset.k] = i.value.trim(); }); return p;
    }).filter(function (p) { return p.nombre; });
  }
  function clicForm(ev, inp, b) { // ver y generar clave, y personas: iguales al agregar y al editar
    if (b.classList.contains('js-cr-generar')) { inp.value = generarClave(); inp.type = 'text'; }
    else if (b.classList.contains('js-cr-ver-input')) { inp.type = inp.type === 'password' ? 'text' : 'password'; b.innerHTML = U.ico(inp.type === 'password' ? 'ojo' : 'ojoTachado', 14); }
    else if (b.classList.contains('js-cr-mas-p')) b.previousElementSibling.insertAdjacentHTML('beforeend', filaPersona({ desde: hoy() }));
    else if (b.classList.contains('js-cr-quitar-p')) b.closest('.cr2-persona-fila').remove();
  }

  // --- Agregar cuentas: empresa + plataforma, usuario y clave. Varias de una vez, también pegadas desde Excel. ---
  function filaNueva(f) {
    f = f || {};
    return '<div class="cr2-carga__fila"' + (f.url ? ' data-url="' + txt(f.url) + '"' : '') + '>' +
      '<input class="sx2-input" data-k="plataforma" list="cr-plataformas" maxlength="80" value="' + txt(f.plataforma || '') + '" placeholder="Plataforma" aria-label="Plataforma" autocomplete="off">' +
      '<input class="sx2-input" data-k="usuario" maxlength="160" value="' + txt(f.usuario || '') + '" placeholder="Usuario o correo" aria-label="Usuario o correo" autocomplete="off">' +
      '<span class="cr2-carga__clave"><input class="sx2-input" data-k="clave" type="password" maxlength="500" value="' + txt(f.clave || '') + '" placeholder="Clave" aria-label="Clave" autocomplete="new-password">' +
        U.boton({ soloIcono: true, icono: 'ojo', titulo: 'Mostrar la clave', sm: true, variante: 'fantasma', clase: 'js-cr-ver-input' }) +
        U.boton({ soloIcono: true, icono: 'destello', titulo: 'Generar una clave segura', sm: true, variante: 'fantasma', clase: 'js-cr-generar' }) + '</span>' +
      U.boton({ soloIcono: true, icono: 'equis', titulo: 'Quitar esta fila', sm: true, variante: 'fantasma', clase: 'js-cr-quitar-fila' }) + '</div>';
  }
  function webDe(plataforma) { var p = sinTildes(plataforma), k = Object.keys(WEB).filter(function (x) { return p.indexOf(x) !== -1; })[0]; return k ? WEB[k] : ''; }
  function abrirAgregar(empId, o) {
    if (!catsGenerales().length) return;
    o = o || {};
    if (empId === SIN_EMPRESA) empId = '';
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: 'Agregar cuentas', ancho: true, boton: 'Guardar',
        subtitulo: '<span class="cr2-form-sub">' + U.ico('candado', 13) + ' Las claves se guardan cifradas.</span>',
        campos:
          '<fieldset class="cr2-paso"><legend><i>1</i>¿De qué empresa?</legend><div class="cr2-elige">' + empresas().map(function (e) {
            return '<label class="cr2-elige__op"><input type="radio" name="empresa_id" value="' + txt(e.id) + '"' + (e.id === empId ? ' checked' : '') + '>' + logoEmp(e) + '<span>' + txt(e.nombre) + '</span></label>';
          }).join('') + '</div></fieldset>' +
          '<fieldset class="cr2-paso"><legend><i>2</i>¿Qué cuentas?</legend>' +
            '<div class="cr2-rapidas">' + ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube', 'Gmail', 'Canva', 'SII'].map(function (p) {
              var m = marca(p); return '<button type="button" class="cr2-rapida js-cr-rapida" data-p="' + p + '"><span class="cr2-logo cr2-logo--sm" style="' + (m.color ? '--cr-marca:' + m.color : '') + '">' + m.sigla + '</span>' + p + '</button>'; }).join('') + '</div>' +
            '<div class="cr2-carga js-cr-filas">' + filaNueva({ plataforma: o.plataforma }) + '</div>' +
            U.boton({ texto: 'Otra cuenta', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-cr-mas-fila' }) +
            '<p class="cr2-form-ayuda">' + U.ico('portapapeles', 13) + ' ¿Las tienes en Excel? Copia las columnas plataforma, usuario y clave, y pégalas en la primera casilla.</p></fieldset>' +
          '<details class="cr2-mas"><summary>Anotar quién conoce estas claves (opcional)</summary><div class="js-cr-personas">' + filaPersona({ desde: hoy() }) + '</div>' +
            U.boton({ texto: 'Otra persona', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-cr-mas-p' }) + '</details>' + listasDatos(),
        alMontar: function (form) {
          var filas = form.querySelector('.js-cr-filas');
          var vacia = function () { return Array.prototype.filter.call(filas.children, function (f) { return !Array.prototype.some.call(f.querySelectorAll('input'), function (i) { return i.value; }); })[0]; };
          var sumar = function (f) { var v = vacia(); if (v) v.outerHTML = filaNueva(f); else filas.insertAdjacentHTML('beforeend', filaNueva(f)); };
          form.addEventListener('click', function (ev) {
            var b = ev.target.closest('button'); if (!b) return;
            var fila = b.closest('.cr2-carga__fila');
            if (b.classList.contains('js-cr-rapida')) {
              sumar({ plataforma: b.dataset.p });
              var suyas = Array.prototype.filter.call(filas.children, function (f) { return f.querySelector('[data-k=plataforma]').value === b.dataset.p; });
              suyas[suyas.length - 1].querySelector('[data-k=usuario]').focus();
            } else if (b.classList.contains('js-cr-mas-fila')) { filas.insertAdjacentHTML('beforeend', filaNueva()); filas.lastElementChild.querySelector('input').focus(); }
            else if (b.classList.contains('js-cr-quitar-fila')) { fila.remove(); if (!filas.children.length) filas.innerHTML = filaNueva(); }
            else clicForm(ev, fila && fila.querySelector('[data-k=clave]'), b);
          });
          // Pegar una tabla de Excel en cualquier casilla de la fila.
          filas.addEventListener('paste', function (ev) {
            var t = String((ev.clipboardData && ev.clipboardData.getData('text')) || '').replace(/\r/g, '').replace(/\n+$/, '');
            if (!/[\t\n]/.test(t)) return;
            ev.preventDefault();
            var tabla = t.split('\n').map(function (l) { return l.split('\t'); }).filter(function (l) { return l.some(function (x) { return x.trim(); }); });
            var orden = { plataforma: 0, usuario: 1, clave: 2, url: 3 }, enc = {};
            tabla[0].forEach(function (h, i) {
              var x = sinTildes(h).trim(), k = /^(clave|contrasen|password|pass$)/.test(x) ? 'clave' : /^(usuario|user|correo|email|e-mail)/.test(x) && x.indexOf('@') === -1 ? 'usuario' : /^(url|web|link|enlace|direccion|pagina web)/.test(x) ? 'url' : /^(plataforma|red|servicio|cuenta|sitio)/.test(x) ? 'plataforma' : '';
              if (k && enc[k] === undefined) enc[k] = i;
            });
            if (enc.plataforma !== undefined && Object.keys(enc).length > 1) { orden = enc; tabla.shift(); }
            tabla.slice(0, 60).forEach(function (l) {
              var f = {}; Object.keys(orden).forEach(function (k) { f[k] = String(l[orden[k]] || '').trim(); });
              if (!/^https?:\/\//i.test(f.url || '')) f.url = '';
              sumar(f);
            });
            aviso(tabla.length > 60 ? 'Se pegaron las primeras 60 cuentas. Guarda y pega el resto.' : (tabla.length === 1 ? '1 cuenta pegada.' : tabla.length + ' cuentas pegadas.') + ' Revísalas antes de guardar.', 'exito');
          });
          // Con la empresa ya elegida, directo a escribir.
          setTimeout(function () { if (!empId) return; var i = filas.querySelector(o.plataforma ? '[data-k=usuario]' : '[data-k=plataforma]'); if (i) i.focus(); }, 80);
        },
        preparar: function (datos, form) {
          if (!datos.empresa_id) return 'Elige de qué empresa son.';
          var filas = Array.prototype.map.call(form.querySelectorAll('.cr2-carga__fila'), function (el) {
            var f = { url: el.dataset.url || '' }; el.querySelectorAll('[data-k]').forEach(function (i) { f[i.dataset.k] = i.dataset.k === 'clave' ? i.value : i.value.trim(); });
            if (!f.url) f.url = webDe(f.plataforma);
            return f;
          }).filter(function (f) { return f.plataforma || f.usuario || f.clave; });
          if (!filas.length) return 'Escribe al menos una cuenta.';
          return { empresa_id: datos.empresa_id, filas: filas, personas: leerPersonas(form), categoria_id: o.cat || cat_ || (catsGenerales()[0] || {}).id };
        },
        enviar: function (datos) { emp_ = raiz_ && document.body.contains(raiz_) ? datos.empresa_id : emp_; return conBoveda('credGuardarVarias', datos); },
        aviso: function (r) { return r.data.guardadas === 1 ? 'Cuenta guardada.' : r.data.guardadas + ' cuentas guardadas.'; },
        listo: recargarTodo
      });
    });
  }

  // --- Decir de qué empresa es cada cuenta antigua -------------------------------------------------
  function abrirOrdenar() {
    var lista = d_.cuentas.filter(function (c) { return c.estado === 'ACTIVA' && !c.empresa_id && !esGdeCliente(c); });
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: 'Ordenar por empresa', ancho: true, boton: 'Guardar',
        subtitulo: 'Elige de qué empresa es cada cuenta. Las propuestas salen del usuario: revísalas.',
        campos: '<div class="cr2-ordenar">' + lista.map(function (c) {
          var s = sugerirEmpresa(c), m = marca(c.plataforma);
          return '<label class="cr2-ordenar__f"><span class="cr2-logo" style="' + (m.color ? '--cr-marca:' + m.color : '') + '">' + txt(m.sigla) + '</span><span class="cr2-ordenar__t"><b>' + txt(c.plataforma) + '</b><small>' + txt(c.usuario || c.titular || 'Sin usuario') + '</small></span>' +
            '<span class="cr2-ordenar__s"><select class="sx2-select js-cr-asigna" data-id="' + txt(c.id) + '" aria-label="Empresa de ' + txt(c.plataforma + ' ' + c.usuario) + '">' + opcionesEmpresa(s && s.id, 'Elegir empresa…') + '</select>' + (s ? '<small>Propuesta</small>' : '') + '</span></label>';
        }).join('') + '</div>',
        preparar: function (datos, form) {
          var items = Array.prototype.map.call(form.querySelectorAll('.js-cr-asigna'), function (i) { return { id: i.dataset.id, empresa_id: i.value }; }).filter(function (x) { return x.empresa_id; });
          return items.length ? { items: items } : 'Elige la empresa de al menos una cuenta.';
        },
        enviar: function (datos) { return conBoveda('credAsignarEmpresas', datos); },
        aviso: function (r) { return r.data.asignadas === 1 ? 'Una cuenta ordenada.' : r.data.asignadas + ' cuentas ordenadas.'; },
        listo: function () { emp_ = ''; recargarTodo(); }
      });
    });
  }

  // --- Editar una cuenta: lo de siempre arriba, lo demás plegado -----------------------------------
  function abrirFormulario(c) {
    var abrir = function () {
      var cats = catsGenerales().map(function (k) { return '<option value="' + txt(k.id) + '"' + (k.id === c.categoria_id ? ' selected' : '') + '>' + txt(k.nombre) + '</option>'; }).join('');
      U.formulario({
        titulo: 'Editar ' + c.plataforma, ancho: true, boton: 'Guardar cambios',
        subtitulo: '<span class="cr2-form-sub">' + U.ico('candado', 13) + ' La clave y las notas privadas se guardan cifradas.</span>',
        campos:
          '<div class="cr2-form-grid">' +
            U.campo('Empresa', '<select class="sx2-select" name="empresa_id">' + opcionesEmpresa(c.empresa_id, esGdeCliente(c) ? 'Cliente de GDE' : 'Sin empresa') + '</select>') +
            U.campo('Plataforma', '<input class="sx2-input" name="plataforma" maxlength="80" required value="' + txt(c.plataforma || '') + '" list="cr-plataformas">') +
            U.campo('Usuario o correo', '<input class="sx2-input" name="usuario" maxlength="160" autocomplete="off" value="' + txt(c.usuario || '') + '">') +
            U.campo('Página para entrar', '<input class="sx2-input" name="url" type="url" maxlength="500" value="' + txt(c.url || '') + '" placeholder="https://…">') +
          '</div>' +
          '<div class="cr2-clave-campo">' +
            U.campo('Clave nueva', '<span class="cr2-clave-input"><input class="sx2-input" name="clave" type="password" maxlength="500" autocomplete="new-password" placeholder="' + (c.tiene_clave ? 'Déjala vacía para no cambiarla' : 'No hay clave guardada') + '">' +
              U.boton({ soloIcono: true, icono: 'ojo', titulo: 'Mostrar', sm: true, variante: 'fantasma', clase: 'js-cr-ver-input' }) +
              U.boton({ texto: 'Generar', icono: 'destello', sm: true, clase: 'js-cr-generar' }) + '</span>') +
          '</div>' +
          '<details class="cr2-mas"' + (c.personas.length ? ' open' : '') + '><summary>Quién la conoce' + (c.personas.length ? ' (' + c.personas.length + ')' : '') + '</summary>' +
            '<p class="cr2-form-ayuda">Si alguien se va, aquí se ve qué claves cambiar.</p>' +
            '<div class="js-cr-personas">' + (c.personas.length ? c.personas : [{}]).map(filaPersona).join('') + '</div>' +
            U.boton({ texto: 'Otra persona', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-cr-mas-p' }) + '</details>' +
          '<details class="cr2-mas"><summary>Dos pasos y recuperación</summary><div class="cr2-form-grid">' +
            '<label class="cr2-check"><input type="checkbox" name="dos_pasos"' + (c.dos_pasos ? ' checked' : '') + '><span><b>Pide un código además de la clave</b><small>Llega a un teléfono o a una app.</small></span></label>' +
            U.campo('¿Dónde llega el código?', '<input class="sx2-input" name="dos_pasos_donde" maxlength="120" value="' + txt(c.dos_pasos_donde || '') + '" placeholder="Celular de…, app Authenticator">') +
            U.campo('Correo o teléfono de recuperación', '<input class="sx2-input" name="recuperacion" maxlength="200" value="' + txt(c.recuperacion || '') + '" placeholder="Dónde llega «olvidé mi clave»">') +
            U.campo('Recordar cambiar la clave', '<select class="sx2-select" name="cambio_cada">' + Object.keys(CADA).map(function (k) { return '<option value="' + k + '"' + (Number(k) === Number(c.cambio_cada) ? ' selected' : '') + '>' + CADA[k] + '</option>'; }).join('') + '</select>') +
            U.campo('Último cambio de clave', '<input class="sx2-input" name="clave_cambiada_en" type="date" max="' + hoy() + '" value="' + txt(c.clave_cambiada_en || '') + '">', 'Al cambiar la clave se pone en hoy.') + '</div></details>' +
          '<details class="cr2-mas"><summary>Tipo, titular y notas</summary><div class="cr2-form-grid">' +
            U.campo('Tipo de cuenta', '<select class="sx2-select" name="categoria_id">' + cats + '</select>', 'Define quién la ve en SIGSO.') +
            U.campo('Titular', '<input class="sx2-input" name="titular" maxlength="120" value="' + txt(c.titular || '') + '" placeholder="A nombre de quién está">') +
            U.campo('Para qué se usa', '<input class="sx2-input" name="uso" maxlength="120" value="' + txt(c.uso || '') + '">') + '</div>' +
            U.campo('Notas', '<textarea class="sx2-input cr2-area" name="notas" rows="2" maxlength="1500" placeholder="Sin escribir claves aquí.">' + txt(c.notas || '') + '</textarea>') +
            U.campo('Notas privadas (cifradas)', '<textarea class="sx2-input cr2-area" name="notas_privadas" rows="2" maxlength="2000" placeholder="Preguntas de seguridad, códigos de respaldo…"></textarea>', 'No se muestran aquí: escribe solo para reemplazarlas.') + '</details>' + listasDatos(),
        alMontar: function (form) {
          form.addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (b) clicForm(ev, form.querySelector('[name=clave]'), b); });
        },
        preparar: function (datos, form) {
          if (!datos.plataforma) return 'Escribe la plataforma.';
          if (datos.clave && categoria(datos.categoria_id).id === 'bancos') return 'De los bancos se anota quién entra, pero no se guarda la clave: deja ese campo vacío.';
          datos.dos_pasos = !!form.querySelector('[name=dos_pasos]').checked;
          datos.personas = leerPersonas(form);
          if (!datos.clave) delete datos.clave;
          if (!datos.notas_privadas) delete datos.notas_privadas;
          datos.id = c.id;
          return datos;
        },
        enviar: function (datos) { return conBoveda('credGuardarCuenta', datos); },
        aviso: 'Cambios guardados.',
        listo: recargarTodo
      });
    };
    // Abrir la bóveda antes de escribir la clave (y no después).
    abrirBoveda().then(function (ok) { if (ok) abrir(); });
  }
  function retirar(c) {
    var reactivar = c.estado === 'RETIRADA';
    U.confirmar({ titulo: reactivar ? '¿Reactivar ' + c.plataforma + '?' : '¿Retirar ' + c.plataforma + '?', boton: reactivar ? 'Reactivar' : 'Retirar', peligro: !reactivar,
      texto: reactivar ? 'Vuelve a la lista de cuentas activas.' : 'Úsalo cuando la cuenta se cerró o ya no se usa. No se borra: queda en «Retiradas» y en la bitácora.' })
      .then(function (ok) {
        if (!ok) return;
        conBoveda('credRetirarCuenta', { id: c.id, reactivar: reactivar }).then(function (r) {
          if (!r || !r.ok) { if (!r || !r.cancelado) aviso((r && r.message) || 'No se pudo.', 'alerta'); return; }
          aviso(reactivar ? 'Credencial reactivada.' : 'Credencial retirada.', 'exito'); recargarTodo();
        });
      });
  }

  // --- Tarjetas ---------------------------------------------------------------------------------
  function estadoClave(c) {
    if (!c.cambio_cada) return null;
    if (c.vence === '') return ['Sin fecha de cambio', 'alerta'];
    if (c.vence < hoy()) return ['Toca cambiarla', 'critico'];
    return ['Al día hasta ' + fecha(c.vence), 'ok'];
  }
  /** Una cuenta en una línea: lo que se usa a diario a la vista y el resto al abrirla. */
  function filaCuenta(c) {
    var m = esGdeCliente(c) ? { color: '', sigla: 'gde' } : marca(c.plataforma), e = estadoClave(c), retirada = c.estado === 'RETIRADA', quienes = c.personas.map(function (p) { return p.nombre; });
    var dato = function (k, v) { return v ? '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>' : ''; };
    var sellos = retirada ? U.badge('Retirada', 'neutro') : (c.tiene_clave ? '' : U.badge('Sin clave', 'neutro')) + (e && e[1] !== 'ok' ? U.badge(e[0], e[1]) : '') + (c.dos_pasos ? U.badge('Dos pasos', 'ok') : '');
    return '<article class="cr2-cta' + (retirada ? ' cr2-cta--retirada' : '') + '">' +
      '<div class="cr2-cta__f"><span class="cr2-logo" style="' + (m.color ? '--cr-marca:' + m.color : '') + '">' + txt(m.sigla) + '</span>' +
        '<div class="cr2-cta__t"><h3>' + txt(c.plataforma) + (retirada && nombreEmp(c) ? ' · ' + txt(nombreEmp(c)) : '') + '</h3>' + (c.usuario ? '<button type="button" class="cr2-cta__u js-cr-copiar" data-id="' + txt(c.id) + '" title="Copiar usuario">' + txt(c.usuario) + U.ico('copiar', 12) + '</button>' : '<span class="cr2-tenue">Sin usuario</span>') + '</div>' +
        '<div class="cr2-cta__s">' + sellos + '</div>' +
        '<div class="cr2-cta__q"' + (quienes.length ? ' title="La conocen: ' + txt(quienes.join(', ')) + '"' : '') + '>' + c.personas.slice(0, 3).map(function (p) { return U.avatar({ nombre: p.nombre }, 'sm'); }).join('') + (quienes.length > 3 ? '<small>+' + (quienes.length - 3) + '</small>' : '') + '</div>' +
        '<div class="cr2-cta__a">' + (c.tiene_clave && !retirada ? U.boton({ texto: 'Ver clave', icono: 'llave', sm: true, clase: 'js-cr-ver', datos: { id: c.id } }) : '') +
          (c.url ? '<a class="sx2-boton sx2-boton--fantasma sx2-boton--icono sx2-boton--sm" href="' + txt(c.url) + '" target="_blank" rel="noopener noreferrer" title="Abrir el sitio" aria-label="Abrir el sitio">' + U.ico('enlace', 14) + '</a>' : '') +
          U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar', sm: true, variante: 'fantasma', clase: 'js-cr-editar', datos: { id: c.id } }) +
          '<button type="button" class="sx2-boton sx2-boton--fantasma sx2-boton--icono sx2-boton--sm js-cr-detalle" aria-expanded="false" title="Ver detalle" aria-label="Ver detalle">' + U.ico('abajo', 14) + '</button></div></div>' +
      '<div class="cr2-cta__d" hidden><dl class="cr2-datos">' +
        dato('La conocen', c.personas.map(function (p) { return txt(p.nombre) + ' <small>' + txt((ROL[p.rol] || p.rol).toLowerCase()) + '</small>'; }).join(', ') || 'Nadie anotado') + dato('Tipo', txt(categoria(c.categoria_id).nombre)) + dato('Para qué', txt(c.uso)) + dato('Titular', txt(c.titular)) +
        dato('Dos pasos', c.dos_pasos ? 'Sí' + (c.dos_pasos_donde ? ', llega a ' + txt(c.dos_pasos_donde) : '') : 'No tiene') + dato('Recuperación', txt(c.recuperacion)) +
        dato('Clave', e ? txt(e[0]) : '') + dato('Notas', txt(c.notas)) + dato('Actualizada', txt(fecha(c.actualizada_en)) + (c.actualizado_por ? ' por ' + txt(c.actualizado_por) : '')) + '</dl>' +
        U.boton({ texto: retirada ? 'Reactivar' : 'Retirar cuenta', icono: retirada ? 'subir' : 'caja', sm: true, variante: 'fantasma', clase: 'js-cr-retirar', datos: { id: c.id } }) + '</div>' +
    '</article>';
  }
  function filas(cuentas) { return '<div class="cr2-ctas">' + cuentas.map(filaCuenta).join('') + '</div>'; }
  /** Las redes que la empresa tiene (según Biblioteca) y todavía no están en la bóveda. */
  function faltanRedes(e, cuentas) {
    if (!d_.categorias.some(function (c) { return c.id === 'redes'; })) return '';
    var NOM = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', linkedin: 'LinkedIn', youtube: 'YouTube' };
    var f = (e.redes || []).filter(function (r) { return NOM[r] && !cuentas.some(function (c) { return sinTildes(c.plataforma).indexOf(r) !== -1; }); });
    return f.length ? '<p class="cr2-faltan"><span>Tiene estas redes y falta su clave:</span>' + f.map(function (r) { return '<button type="button" class="cr2-rapida js-cr-nueva" data-emp="' + txt(e.id) + '" data-plat="' + NOM[r] + '">' + U.ico('nueva', 12) + NOM[r] + '</button>'; }).join('') + '</p>' : '';
  }
  /** Las cuentas agrupadas por empresa: así se busca una clave («el Instagram de GDE»). */
  function porEmpresa(cuentas, o) {
    o = o || {};
    var h = '', sueltas = cuentas.filter(function (c) { return !empresa(c.empresa_id) && !esGdeCliente(c); });
    empresas().forEach(function (e) {
      var l = cuentas.filter(function (c) { return c.empresa_id === e.id; });
      if (!l.length && o.solo !== e.id) return;
      h += '<section class="cr2-emp" style="--emp:' + txt(e.color || '#4a5568') + '"><header class="cr2-emp__cab">' + logoEmp(e, 'cr2-emplogo--g') + '<h2>' + txt(e.nombre) + '</h2><span class="cr2-tenue">' + (l.length === 1 ? '1 cuenta' : l.length + ' cuentas') + '</span><span class="cr2-flex"></span>' +
        U.boton({ texto: 'Agregar', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-cr-nueva', datos: { emp: e.id, cat: o.cat || '' } }) + '</header>' +
        (l.length ? filas(l) : '<p class="cr2-emp__vacio">Todavía no hay claves de ' + txt(e.nombre) + '.</p>') + (o.filtrando ? '' : faltanRedes(e, l)) + '</section>';
    });
    if (sueltas.length) h += '<section class="cr2-emp cr2-emp--sin"><header class="cr2-emp__cab"><span class="cr2-grupo__ico">' + U.ico('info', 16) + '</span><h2>Falta decir de qué empresa son</h2><span class="cr2-tenue">' + sueltas.length + '</span><span class="cr2-flex"></span>' +
      (o.cat ? U.boton({ texto: 'Ordenar por empresa', icono: 'empresa', sm: true, clase: 'js-cr-ordenar' }) : '') + '</header>' + filas(sueltas) + '</section>';
    return h;
  }
  function avisosHtml(avisos, cuentas) {
    if (!avisos.length) return '';
    var porId = {}; cuentas.forEach(function (c) { porId[c.id] = c; });
    var ICO = { VENCIDA: 'reloj', SIN_FECHA: 'calendario', SIN_2FA: 'escudo', PERSONA_INACTIVA: 'persona' };
    var TONO = { VENCIDA: 'critico', SIN_FECHA: 'alerta', SIN_2FA: 'alerta', PERSONA_INACTIVA: 'critico' };
    var orden = { PERSONA_INACTIVA: 0, VENCIDA: 1, SIN_2FA: 2, SIN_FECHA: 3 };
    var lista = avisos.slice().sort(function (a, b) { return orden[a.tipo] - orden[b.tipo]; });
    return '<details class="cr2-avisos sx2-entra"' + (lista.length <= 4 ? ' open' : '') + '><summary>' + U.ico('alerta', 16) + '<b>' + lista.length + (lista.length === 1 ? ' cosa por revisar' : ' cosas por revisar') + '</b><span class="cr2-tenue">— para que ninguna clave quede en manos de quien ya no debe</span></summary><ul>' +
      lista.map(function (a) {
        var c = porId[a.credencial_id] || {};
        return '<li class="cr2-aviso cr2-aviso--' + TONO[a.tipo] + '">' + U.ico(ICO[a.tipo] || 'alerta', 15) + '<b>' + txt([c.plataforma, nombreEmp(c)].filter(Boolean).join(' · ')) + '</b><span>' + txt(a.texto) + '</span>' +
          U.boton({ texto: 'Revisar', sm: true, variante: 'fantasma', clase: 'js-cr-editar', datos: { id: a.credencial_id } }) + '</li>';
      }).join('') + '</ul></details>';
  }
  // --- Vistas incrustadas (Hompy) ----------------------------------------------------------------
  /** Pinta las tarjetas de UNA categoría dentro de `el` (lo usa Hompy). */
  function montar(el, o) {
    o = o || {};
    var m = { el: el, categoria: o.categoria, intro: o.intro || '' };
    montados_ = montados_.filter(function (x) { return x.el !== el && document.body.contains(x.el); }).concat([m]);
    el.innerHTML = U.esqueleto('tarjetas', 3);
    enlazarEn(el);
    return traer().then(function () { pintarMontado(m); });
  }
  function pintarMontado(m) {
    var conModulo = !!(window.SigsoShell && SigsoShell.tieneModulo && SigsoShell.tieneModulo('credenciales'));
    if (!d_ || !d_.categorias.some(function (c) { return c.id === m.categoria; })) {
      m.el.innerHTML = U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'Las claves de las redes están en la bóveda de la empresa',
        texto: 'Para verlas necesitas acceso a la categoría «Redes sociales». Pídeselo a Luis: él lo da desde Credenciales.' }) });
      return;
    }
    var cuentas = d_.cuentas.filter(function (c) { return c.categoria_id === m.categoria && c.estado === 'ACTIVA'; });
    var ids = {}; cuentas.forEach(function (c) { ids[c.id] = 1; });
    var avisos = d_.avisos.filter(function (a) { return ids[a.credencial_id]; });
    var acceso = d_.accesos.filter(function (a) { return a.categoria_id === m.categoria; });
    m.el.innerHTML =
      '<div class="cr2 cr2-incrustado">' +
        '<div class="cr2-barra">' +
          '<p class="cr2-barra__txt">' + U.ico('equipo', 15) + ' Ven esta sección en SIGSO: <b>' + (acceso.length ? acceso.map(function (a) { return txt(a.nombre); }).join(', ') : 'solo la administración') + '</b>' + (d_.es_admin ? '' : ' (y Luis)') + '.</p>' +
          pildora() +
          U.boton({ texto: 'Agregar cuentas', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-cr-nueva', datos: { cat: m.categoria } }) +
        '</div>' +
        avisosHtml(avisos, cuentas) +
        (cuentas.length ? porEmpresa(cuentas, { cat: m.categoria }) : U.card({ cuerpo: U.vacio({ icono: 'llave', titulo: 'Todavía no hay cuentas aquí', texto: 'Agrega la primera: Facebook, Instagram, TikTok… La clave queda cifrada y se ve con el código del teléfono.' }) })) +
        '<p class="cr2-pie-incrustado">' + U.ico('escudo', 13) + ' Cada vez que alguien ve una clave queda en la bitácora. ' + (conModulo ? '<a href="#/credenciales" class="sx2-enlace">Ver todo en Credenciales</a>' : '') + '</p>' +
      '</div>';
    if (U.animar) U.animar(m.el);
    if (token()) iniciarReloj();
  }

  // --- Datos ---------------------------------------------------------------------------------------
  function traer() {
    return api('credDatos').then(function (r) {
      if (r && r.ok) { d_ = r.data; return d_; }
      d_ = null; return null;
    });
  }
  function recargarTodo() {
    return traer().then(function () {
      montados_ = montados_.filter(function (m) { return document.body.contains(m.el); });
      montados_.forEach(pintarMontado);
      if (raiz_ && document.body.contains(raiz_) && raiz_.querySelector('.cr2-modulo')) pintar();
    });
  }

  // --- Módulo ----------------------------------------------------------------------------------------
  function cargar() {
    raiz_ = document.getElementById('modulo-credenciales');
    if (!raiz_) return;
    enlazarEn(raiz_);
    var t = ++turno_;
    cli_ = null; eq_ = null;
    raiz_.innerHTML = '<div class="sx2 sx2-pagina cr2">' + U.esqueleto('kpis', 4) + U.esqueleto('tarjetas', 6) + '</div>';
    traer().then(function () {
      if (t !== turno_) return;
      if (!d_) { raiz_.innerHTML = '<div class="sx2 sx2-pagina cr2">' + U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'No se pudo abrir Credenciales', texto: 'Inténtalo de nuevo.' }) }) + '</div>'; return; }
      pintar();
    });
  }
  function cabecera() {
    var ops = [];
    if (catsGenerales().length) ops.push({ id: 'cuentas', texto: 'Cuentas', icono: 'llave' });
    if (hayClientes()) ops.push({ id: 'clientes', texto: 'Clientes', icono: 'casco' });
    if (catsGenerales().length) ops.push({ id: 'personas', texto: 'Por persona', icono: 'equipo' });
    if (d_.es_admin) ops.push({ id: 'equipo', texto: 'Claves de SIGSO', icono: 'candado' });
    if (d_.es_admin) ops.push({ id: 'accesos', texto: 'Accesos', icono: 'escudoCheck' });
    ops.push({ id: 'bitacora', texto: 'Bitácora', icono: 'lista' });
    var accion = vista_ === 'equipo' ? '' : vista_ === 'clientes'
      ? U.boton({ texto: 'Cargar desde Excel', icono: 'subir', clase: 'js-cc-importar' }) + U.boton({ texto: 'Agregar empresa', icono: 'nueva', variante: 'primario', clase: 'js-cc-nueva' })
      : catsGenerales().length ? U.boton({ texto: 'Agregar cuentas', icono: 'nueva', variante: 'primario', clase: 'js-cr-nueva' }) : '';
    var soloClientes = !catsGenerales().length;
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Credenciales</span>' +
      (soloClientes ? '<h1>Claves de clientes</h1><p>Mutual y SEREMI de cada empresa. Las claves se ven con el código del teléfono y queda registrado quién las vio.</p>'
        : '<h1>Credenciales de la empresa</h1><p>Las cuentas y claves de cada empresa. Se ven con el código del teléfono y queda registrado quién las vio.</p>') + '</div>' +
      '<div class="sx2-cabecera__acciones">' + pildora() + (ops.length > 1 ? U.segmento(ops, vista_, 'js-cr-vista') : '') + accion + '</div></header>';
  }
  function pintar() {
    if (!raiz_ || !d_) return;
    if ((vista_ === 'accesos' || vista_ === 'equipo') && !d_.es_admin) vista_ = 'cuentas';
    if (vista_ === 'clientes' && !hayClientes()) vista_ = 'cuentas';
    if ((vista_ === 'cuentas' || vista_ === 'personas') && !catsGenerales().length) vista_ = hayClientes() ? 'clientes' : 'bitacora';
    var cuerpo = vista_ === 'equipo' ? '<div class="js-ce">' + (eq_ ? vistaEquipo() : U.esqueleto('tabla', 8)) + '</div>' : vista_ === 'personas' ? vistaPersonas() : vista_ === 'accesos' ? vistaAccesos() : vista_ === 'bitacora' ? '<div class="js-cr-bitacora">' + U.esqueleto('tabla', 8) + '</div>'
      : vista_ === 'clientes' ? '<div class="js-cc">' + (cli_ ? vistaClientes() : U.esqueleto('tabla', 8)) + '</div>' : vistaCuentas();
    raiz_.innerHTML = '<div class="sx2 sx2-pagina cr2 cr2-modulo' + (token() ? ' cr2--abierta' : '') + (vista_ === 'clientes' ? ' cr2--clientes' : '') + '">' + cabecera() + cuerpo + '</div>';
    if (U.animar) U.animar(raiz_);
    if (token()) iniciarReloj();
    if (vista_ === 'bitacora') cargarBitacora();
    if (vista_ === 'equipo' && !eq_) traerEquipo();
    if (vista_ === 'clientes' && !cli_) traerClientes().then(pintarClientes);
  }
  function activas() { return d_.cuentas.filter(function (c) { return c.estado === 'ACTIVA'; }); }
  function vistaCuentas() {
    var act = activas(), propias = act.filter(function (c) { return !esGdeCliente(c); }), sin = propias.filter(function (c) { return !empresa(c.empresa_id); }).length;
    if (cat_ && !act.some(function (c) { return c.categoria_id === cat_; })) cat_ = '';
    if (emp_ === SIN_EMPRESA ? !sin : emp_ && !empresa(emp_)) emp_ = '';
    var ficha = function (id, nombre, n, dibujo, clase) {
      return '<button type="button" class="cr2-ficha js-cr-emp' + (clase || '') + (emp_ === id ? ' es-activa' : '') + '" data-emp="' + txt(id) + '" aria-pressed="' + (emp_ === id) + '">' + dibujo + '<span><b>' + txt(nombre) + '</b><small>' + (n ? (n === 1 ? '1 cuenta' : n + ' cuentas') : 'Sin cuentas') + '</small></span></button>';
    };
    return '<nav class="cr2-fichas" aria-label="Empresas">' + ficha('', 'Todas', propias.length, '<span class="cr2-grupo__ico">' + U.ico('capas', 16) + '</span>') +
        empresas().map(function (e) { var n = propias.filter(function (c) { return c.empresa_id === e.id; }).length; return ficha(e.id, e.nombre, n, logoEmp(e), n ? '' : ' cr2-ficha--vacia'); }).join('') + '</nav>' +
      (sin ? '<div class="cr2-pend"><span class="cr2-grupo__ico">' + U.ico('empresa', 16) + '</span><p><b>' + (sin === 1 ? 'Una cuenta no dice' : sin + ' cuentas no dicen') + ' de qué empresa ' + (sin === 1 ? 'es' : 'son') + '.</b> Ordénalas una vez y quedan en su lugar.</p>' + U.boton({ texto: 'Ordenar por empresa', icono: 'derecha', variante: 'primario', sm: true, clase: 'js-cr-ordenar' }) + '</div>' : '') +
      '<div class="cc-barra"><label class="cc-buscar">' + U.ico('lupa', 16) + '<input type="search" class="sx2-input js-cr-buscar" placeholder="Buscar plataforma, usuario o persona" value="' + txt(busca_) + '" aria-label="Buscar cuentas"></label>' +
        '<div class="cr2-chips">' + tipos(act) + '</div></div>' +
      avisosHtml(d_.avisos, d_.cuentas) + '<div class="js-cr-lista cr2-lista">' + listaCuentas() + '</div>';
  }
  function tipos(act) {
    var con = catsGenerales().filter(function (k) { return k.id !== CAT_GDE && act.some(function (c) { return c.categoria_id === k.id; }); });
    return con.length < 2 ? '' : con.map(function (k) { return U.chip({ texto: k.nombre, icono: k.icono, activo: cat_ === k.id, clase: 'js-cr-cat', datos: { cat: k.id } }); }).join('');
  }
  function listaCuentas() {
    var q = sinTildes(busca_).trim(), filtrando = !!(q || cat_), act = activas();
    var pasa = function (c) { return !q || q.split(/\s+/).every(function (p) { return sinTildes([c.plataforma, c.usuario, nombreEmp(c), c.titular, c.uso, c.personas.map(function (x) { return x.nombre; }).join(' ')].join(' ')).indexOf(p) !== -1; }); };
    var ver = act.filter(function (c) { return !esGdeCliente(c) && (!cat_ || c.categoria_id === cat_) && (!emp_ || (emp_ === SIN_EMPRESA ? !empresa(c.empresa_id) : c.empresa_id === emp_)) && pasa(c); });
    var h = porEmpresa(ver, { solo: filtrando ? '' : emp_, filtrando: filtrando });
    var gde = act.filter(function (c) { return esGdeCliente(c) && pasa(c); }), retiradas = d_.cuentas.filter(function (c) { return c.estado !== 'ACTIVA' && (!emp_ || c.empresa_id === emp_) && pasa(c); });
    if (!act.length && !emp_) h = U.card({ cuerpo: U.vacio({ icono: 'llave', titulo: 'La bóveda está vacía', texto: 'Elige una empresa y agrega sus redes: solo plataforma, usuario y clave.', accion: U.boton({ texto: 'Agregar cuentas', icono: 'nueva', variante: 'primario', clase: 'js-cr-nueva' }) }) });
    if (hayGde() && !emp_ && !cat_ && (gde.length || !q)) h += '<section class="cr2-emp cr2-emp--gde"><header class="cr2-emp__cab"><span class="cr2-grupo__ico">' + U.ico('equipo', 16) + '</span><h2>Clientes en la plataforma GDE</h2><span class="cr2-tenue">' + gde.length + '</span><span class="cr2-flex"></span>' +
      U.boton({ texto: 'Cargar desde Excel', icono: 'subir', sm: true, variante: 'fantasma', clase: 'js-cr-importar-gde' }) + '</header>' +
      (gde.length ? filas(gde.slice(0, topeGde_)) + (gde.length > topeGde_ ? U.boton({ texto: 'Ver las ' + gde.length, sm: true, variante: 'fantasma', clase: 'js-cr-mas-gde' }) : '') : '<p class="cr2-emp__vacio">La cuenta con que entra cada empresa cliente. Van aparte de las del grupo.</p>') + '</section>';
    if (retiradas.length) h += '<details class="cr2-retiradas"' + (verRetiradas_ ? ' open' : '') + '><summary>' + U.ico('caja', 15) + ' Retiradas (' + retiradas.length + ')</summary>' + filas(retiradas) + '</details>';
    return h || U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'No hay cuentas con ese filtro', texto: 'Prueba con otra palabra o quita el tipo elegido.' }) });
  }
  function vistaPersonas() {
    var activos = {}; d_.personas.forEach(function (p) { activos[p.nombre.toLowerCase()] = 1; });
    var mapa = {};
    d_.cuentas.filter(function (c) { return c.estado === 'ACTIVA'; }).forEach(function (c) {
      c.personas.forEach(function (p) {
        var k = p.nombre.toLowerCase();
        (mapa[k] = mapa[k] || { nombre: p.nombre, cuentas: [], sigso: [] }).cuentas.push({ c: c, rol: p.rol, desde: p.desde });
      });
    });
    d_.accesos.forEach(function (a) {
      var k = String(a.nombre || '').toLowerCase(); if (!k) return;
      (mapa[k] = mapa[k] || { nombre: a.nombre, cuentas: [], sigso: [] }).sigso.push(categoria(a.categoria_id).nombre);
    });
    var lista = Object.keys(mapa).map(function (k) { return mapa[k]; }).sort(function (a, b) { return b.cuentas.length - a.cuentas.length || a.nombre.localeCompare(b.nombre, 'es'); });
    if (!lista.length) return U.card({ cuerpo: U.vacio({ icono: 'equipo', titulo: 'Nadie anotado todavía', texto: 'Al registrar una cuenta, anota quiénes conocen la clave: aquí verás todo por persona.' }) });
    return '<p class="cr2-intro sx2-entra">' + U.ico('info', 15) + ' <span><b>Cuando alguien deja la empresa</b>, abre su nombre: son las claves que hay que cambiar y las cuentas donde hay que quitarle el acceso.</span></p>' +
      '<div class="cr2-personas">' + lista.map(function (p, i) {
        var activo = !!activos[p.nombre.toLowerCase()];
        return '<details class="cr2-pers sx2-entra" style="--i:' + i + '"' + (i < 3 ? ' open' : '') + '><summary>' + U.avatar({ nombre: p.nombre }) +
          '<span class="cr2-pers__n"><b>' + txt(p.nombre) + '</b><small>' + (activo ? 'Activa en SIGSO' : 'No aparece activa en SIGSO') + '</small></span>' +
          (activo ? '' : U.badge('Revisar', 'critico')) + '<span class="cr2-pers__k">' + p.cuentas.length + (p.cuentas.length === 1 ? ' cuenta' : ' cuentas') + '</span></summary>' +
          (p.cuentas.length ? '<ul class="cr2-pers__lista">' + p.cuentas.map(function (x) {
            var m = marca(x.c.plataforma);
            return '<li><span class="cr2-logo cr2-logo--sm" style="' + (m.color ? '--cr-marca:' + m.color : '') + '">' + txt(m.sigla) + '</span><b>' + txt([x.c.plataforma, nombreEmp(x.c)].filter(Boolean).join(' · ')) + '</b><span class="cr2-tenue">' + txt(x.c.usuario) + '</span>' +
              U.badge(ROL[x.rol] || x.rol, 'neutro', true) + (x.desde ? '<span class="cr2-tenue">desde ' + txt(fecha(x.desde)) + '</span>' : '') + '</li>';
          }).join('') + '</ul>' : '') +
          (p.sigso.length ? '<p class="cr2-pers__sigso">' + U.ico('candado', 13) + ' Ve en SIGSO: ' + txt(p.sigso.join(', ')) + '</p>' : '') +
        '</details>';
      }).join('') + '</div>';
  }
  function vistaAccesos() {
    return '<p class="cr2-intro sx2-entra">' + U.ico('escudoCheck', 15) + ' <span>Quién puede <b>ver estas categorías en SIGSO</b>. Solo tú das y quitas acceso; quitarlo cierra su bóveda al instante. Hompy muestra «Redes sociales» a quien tenga esa categoría.</span></p>' +
      '<div class="cr2-accesos">' + d_.categorias.map(function (k, i) {
        var con = d_.accesos.filter(function (a) { return a.categoria_id === k.id; });
        var ids = {}; con.forEach(function (a) { ids[a.cuenta_id] = 1; });
        var opciones = d_.personas.filter(function (p) { return !ids[p.cuenta_id]; }).map(function (p) { return '<option value="' + txt(p.cuenta_id) + '">' + txt(p.nombre) + '</option>'; }).join('');
        return U.card({ titulo: k.nombre, icono: k.icono, i: i, sub: k.id === CAT_CLIENTES ? 'Mutual y SEREMI' : (function (n) { return n + (n === 1 ? ' cuenta' : ' cuentas'); })(d_.cuentas.filter(function (c) { return c.categoria_id === k.id && c.estado === 'ACTIVA'; }).length),
          accion: { texto: 'Editar', clase: 'js-cr-editar-cat', datos: { cat: k.id } }, cuerpo:
          '<ul class="cr2-acc-lista"><li class="cr2-acc cr2-acc--fija">' + U.ico('escudo', 14) + '<span class="cr2-acc__n">Administración (tú)</span>' + U.badge('Siempre', 'neutro', true) + '</li>' +
            con.map(function (a) { return '<li class="cr2-acc">' + U.avatar({ nombre: a.nombre }, 'sm') + '<span class="cr2-acc__n">' + txt(a.nombre) + '<small>desde ' + txt(fecha(a.desde)) + '</small></span>' +
              U.boton({ soloIcono: true, icono: 'equis', titulo: 'Quitar acceso a ' + a.nombre, sm: true, variante: 'fantasma', clase: 'js-cr-quitar', datos: { cat: k.id, cuenta: a.cuenta_id, nombre: a.nombre } }) + '</li>'; }).join('') + '</ul>' +
          '<div class="cr2-acc-dar"><select class="sx2-select js-cr-persona" aria-label="Persona"><option value="">Dar acceso a…</option>' + opciones + '</select>' +
            U.boton({ texto: 'Dar acceso', icono: 'nueva', sm: true, clase: 'js-cr-dar', datos: { cat: k.id } }) + '</div>' });
      }).join('') +
      '<button type="button" class="cr2-cat-nueva js-cr-nueva-cat">' + U.ico('nueva', 18) + '<span>Nueva categoría</span></button></div>';
  }
  function cargarBitacora() {
    var t = ++turno_;
    conBoveda('credBitacora', { limite: 300 }).then(function (r) {
      var el = raiz_ && raiz_.querySelector('.js-cr-bitacora');
      if (t !== turno_ || !el) return;
      if (!r || !r.ok) { el.innerHTML = U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'La bitácora se ve con la bóveda abierta', accion: U.boton({ texto: 'Abrir la bóveda', icono: 'candado', variante: 'primario', clase: 'js-cr-reintentar-bit' }) }) }); return; }
      var c = r.data.cadena;
      var filas = r.data.filas.map(function (f) {
        var a = ACCIONES[f.accion] || [f.accion, 'neutro'];
        return '<tr><td class="fin2-num">' + txt(fechaHora(f.ts)) + '</td><td>' + txt(f.nombre || '—') + '</td><td>' + U.badge(a[0], a[1]) + '</td><td>' + txt(f.detalle || (f.categoria_id ? categoria(f.categoria_id).nombre : '')) + '</td></tr>';
      }).join('');
      el.innerHTML = '<div class="fin2-cadena ' + (c.ok ? 'fin2-cadena--ok' : 'fin2-cadena--mal') + ' sx2-entra">' + U.ico(c.ok ? 'escudo' : 'alerta', 18) +
          (c.ok ? '<span><b>Bitácora íntegra.</b> Las ' + c.filas + ' entradas están encadenadas: si alguien editara o borrara una, se notaría aquí.</span>'
                : '<span><b>Atención: la bitácora fue alterada</b> desde la entrada ' + c.rota_en + '.</span>') + '</div>' +
        U.card({ sinRelleno: true, cuerpo: '<div class="fin2-tabla-envoltura"><table class="fin2-tabla"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Detalle</th></tr></thead><tbody>' +
          (filas || '<tr><td colspan="4">Sin registros.</td></tr>') + '</tbody></table></div>' });
    });
  }
  function formCategoria(k) {
    var iconos = (d_.catalogos.iconos || []);
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: k ? 'Editar categoría' : 'Nueva categoría',
        campos: U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="60" required value="' + txt(k ? k.nombre : '') + '" placeholder="Ej.: Proveedores">') +
          U.campo('Descripción', '<input class="sx2-input" name="descripcion" maxlength="200" value="' + txt(k ? k.descripcion : '') + '">') +
          U.campo('Ícono', '<select class="sx2-select" name="icono">' + iconos.map(function (i) { return '<option value="' + i + '"' + (k && k.icono === i ? ' selected' : '') + '>' + i + '</option>'; }).join('') + '</select>'),
        preparar: function (dd) { if (!dd.nombre) return 'Ponle nombre.'; if (k) dd.id = k.id; return dd; },
        enviar: function (dd) { return conBoveda('credGuardarCategoria', dd); },
        aviso: 'Categoría guardada.', listo: recargarTodo
      });
    });
  }

  // --- Claves de SIGSO del equipo (2026-12-27; backend/logica/credencialesPersonas.js) ----------------
  // La clave que pone la administración se puede volver a ver aquí; la que elige la persona, no.
  var ESTADO_EQ = {
    ASIGNADA: ['Se puede ver', 'ok', 'Asignada por la administración'],
    TEMPORAL: ['Temporal', 'info', 'Al entrar se le pide elegir otra'],
    PROPIA: ['La cambió', 'neutro', 'La persona eligió su propia clave'],
    SIN_GUARDAR: ['No guardada', 'neutro', 'Es anterior a este apartado']
  };
  function traerEquipo() {
    return api('credPersonasDatos').then(function (r) {
      eq_ = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.', personas: [] };
      var el = raiz_ && raiz_.querySelector('.js-ce');
      if (el && vista_ === 'equipo') el.innerHTML = vistaEquipo();
    });
  }
  function persona(id) { return eq_.personas.filter(function (p) { return p.cuenta_id === id; })[0]; }
  function vistaEquipo() {
    if (eq_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudieron cargar las cuentas', texto: eq_.error }) });
    return '<div class="ce-intro">' + U.ico('info', 16) + '<p>Asigna una clave <b>una sola vez</b> y podrás volver a verla cada vez que te la pidan. Las que ya existían no se pueden recuperar. Si la persona la cambia por su cuenta, deja de verse aquí.</p></div>' +
      '<div class="cc-barra"><label class="cc-buscar">' + U.ico('lupa', 16) + '<input type="search" class="sx2-input js-ce-buscar" placeholder="Buscar por nombre, usuario o correo" value="' + txt(eqBusca_) + '" aria-label="Buscar persona"></label>' + U.boton({ texto: 'Usar el correo como usuario y clave', icono: 'llave', clase: 'js-ce-correo' }) + U.boton({ texto: 'Enviar accesos por correo', icono: 'correo', variante: 'primario', clase: 'js-ce-enviar' }) + '</div>' +
      '<div class="js-ce-tabla">' + tablaEquipo() + '</div>';
  }
  function tablaEquipo() {
    var q = sinTildes(eqBusca_).trim();
    var lista = eq_.personas.filter(function (p) { return (p.activo || q) && (!q || sinTildes([p.nombre, p.usuario, p.correo, p.cargo].join(' ')).indexOf(q) !== -1); });
    if (!lista.length) return U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Nadie coincide', texto: 'Prueba con otro nombre.' }) });
    return U.card({ sinRelleno: true, cuerpo: '<div class="fin2-tabla-envoltura"><table class="fin2-tabla cc-tabla ce-tabla"><thead><tr><th>Persona</th><th>Usuario</th><th>Clave</th><th><span class="ce-oculto">Acciones</span></th></tr></thead><tbody>' +
      lista.map(function (p) {
        var e = ESTADO_EQ[p.estado], seVe = p.estado === 'ASIGNADA' || p.estado === 'TEMPORAL', datos = { cuenta: p.cuenta_id };
        return '<tr><td class="cc-empresa"><b>' + txt(p.nombre) + '</b><span class="cr2-tenue">' + txt(p.cargo || p.correo) + '</span>' + (p.activo ? '' : U.badge('Desactivada', 'neutro', true)) + '</td>' +
          '<td data-et="Usuario"><div class="cc-usuario"><code>' + txt(p.usuario) + '</code>' + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar el usuario de ' + p.nombre, sm: true, variante: 'fantasma', clase: 'js-ce-copiar', datos: datos }) + '</div></td>' +
          '<td data-et="Clave">' + U.badge(e[0], e[1]) + '<span class="cr2-tenue ce-nota">' + txt(e[2] + (seVe ? ' · ' + fechaHora(p.puesta_en) : '')) + '</span>' + (p.avisada_en ? '<span class="cr2-tenue ce-nota">Enviada por correo · ' + txt(fechaHora(p.avisada_en)) + '</span>' : '') + '</td>' +
          '<td class="ce-acc">' + (seVe ? U.boton({ texto: 'Ver clave', icono: 'ojo', variante: 'primario', sm: true, clase: 'js-ce-ver', datos: datos }) : '') +
            (p.activo ? U.boton({ texto: seVe ? 'Cambiar' : 'Asignar clave', icono: 'llave', sm: true, clase: 'js-ce-asignar', datos: datos }) : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' });
  }
  function verClaveEquipo(p) {
    conBoveda('credPersonaVerClave', { cuenta_id: p.cuenta_id }).then(function (r) {
      if (!r || !r.ok) { if (!r || !r.cancelado) { aviso((r && r.message) || 'No se pudo ver la clave.', 'alerta'); traerEquipo(); } return; }
      mostrarClaveEquipo(p, r.data);
    });
  }
  function mostrarClaveEquipo(p, x) {
    var segundos = 60;
    var el = modal(U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-cr-cerrar cr2-modal__x' }) +
      '<div class="cr2-ver__cab"><span class="cr2-logo cc-ver__candado">' + candadoSvg(20) + '</span><div><h2 class="sx2-dialogo__titulo">' + txt(p.nombre) + '</h2><p class="cr2-ver__cat">Cuenta de SIGSO</p></div></div>' +
      '<div class="cr2-ver__fila"><span class="cr2-ver__et">Usuario</span><code class="cr2-ver__valor">' + txt(x.usuario) + '</code>' + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar usuario', sm: true, clase: 'js-cr-copiar-u' }) + '</div>' +
      '<div class="cr2-ver__fila"><span class="cr2-ver__et">Clave</span><code class="cr2-ver__valor cr2-ver__clave cr2-ver__clave--visible js-cr-clave-txt" data-oculta="0">' + txt(x.clave) + '</code>' +
        U.boton({ soloIcono: true, icono: 'ojoTachado', titulo: 'Ocultar', sm: true, clase: 'js-cr-mostrar' }) + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar clave', sm: true, clase: 'js-cr-copiar-c' }) + '</div>' +
      '<div class="ce-enviar">' + U.boton({ texto: 'Copiar mensaje para enviar', icono: 'copiar', variante: 'primario', clase: 'js-ce-mensaje' }) + '</div>' +
      (x.guardada === false ? '<p class="fin2-error">La clave quedó puesta, pero no se pudo guardar aquí: anótala ahora.</p>' : '') +
      '<p class="cr2-modal__pie">' + U.ico('reloj', 13) + ' Esta ventana se cierra en <b class="js-cr-cuenta">' + segundos + '</b> s. Quedó en la bitácora.</p>');
    var t = setInterval(function () { segundos--; el.querySelector('.js-cr-cuenta').textContent = segundos; if (segundos <= 0) cerrar(); }, 1000);
    function cerrar() { clearInterval(t); document.removeEventListener('keydown', esc); if (el.parentNode) el.parentNode.removeChild(el); }
    function esc(ev) { if (ev.key === 'Escape') cerrar(); }
    document.addEventListener('keydown', esc);
    el.addEventListener('click', function (ev) {
      if (ev.target.closest('.js-cr-cerrar')) return cerrar();
      if (ev.target.closest('.js-cr-copiar-u')) return copiar(x.usuario, 'Usuario');
      if (ev.target.closest('.js-cr-copiar-c')) return copiar(x.clave, 'Clave');
      if (ev.target.closest('.js-ce-mensaje')) return copiar('Tu acceso a SIGSO\nUsuario: ' + x.usuario + '\nClave: ' + x.clave + '\nEntra en ' + location.origin + '/plataforma.html', 'Mensaje');
      var b = ev.target.closest('.js-cr-mostrar');
      if (b) alternarClave(el, b, x.clave);
    });
  }
  /** El correo como usuario y clave, para varias personas a la vez. Tu cuenta no aparece: el servidor la deja fuera. */
  function usarCorreo() {
    if (!eq_ || eq_.error) return;
    var lista = eq_.personas.filter(function (p) { return p.activo; });
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: 'Correo como usuario y clave', subtitulo: 'Tu cuenta no cambia', boton: 'Aplicar', ocupado: 'Aplicando…', ancho: true,
        campos: '<p class="cr2-tenue">Las personas marcadas entrarán con su correo como usuario y como clave. Su usuario y su clave actuales dejan de servir y se cierran sus sesiones. Después cada una puede cambiar su clave.</p>' +
          '<div class="ce-lista">' + lista.map(function (p) {
            return '<label class="ce-item"><input type="checkbox" name="cuenta" value="' + txt(p.cuenta_id) + '"' + (p.correo_impide ? ' disabled' : p.correo_es_usuario ? '' : ' checked') + '>' +
              '<span><b>' + txt(p.nombre) + '</b><small>' + txt(p.correo || 'Sin correo') + '</small></span>' +
              (p.correo_impide ? U.badge(p.correo_impide, 'alerta', true) : p.correo_es_usuario ? U.badge('Ya usa su correo', 'ok', true) : p.es_admin ? U.badge('Administrador', 'info', true) : '') + '</label>';
          }).join('') + '</div>',
        preparar: function (dd, form) {
          var ids = Array.prototype.map.call(form.querySelectorAll('[name=cuenta]:checked'), function (i) { return i.value; });
          return ids.length ? { cuenta_ids: ids } : 'Marca al menos una persona.';
        },
        enviar: function (dd) { return conBoveda('credPersonasUsarCorreo', dd); },
        aviso: function (r) { return r.data.aplicadas === 1 ? 'Listo: una persona entra con su correo.' : 'Listo: ' + r.data.aplicadas + ' personas entran con su correo.'; },
        listo: traerEquipo
      });
    });
  }
  /** A cada persona marcada, un correo con su usuario y su clave. De a uno: si alguno falla se sabe cuál, y los demás igual salen. */
  function enviarAccesos() {
    if (!eq_ || eq_.error) return;
    var lista = eq_.personas.filter(function (p) { return p.activo; });
    var motivo = function (p) { return p.estado !== 'ASIGNADA' && p.estado !== 'TEMPORAL' ? (p.estado === 'PROPIA' ? 'Ya eligió su clave' : 'Clave no guardada') : p.correo ? '' : 'Sin correo'; };
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: 'Enviar accesos por correo', subtitulo: 'Un correo a cada persona, solo con sus datos', boton: 'Enviar correos', ocupado: 'Enviando…', ancho: true,
        campos: '<p class="cr2-tenue">Cada persona marcada recibe su usuario, su clave y cómo cambiarla. Un correo enviado no se puede deshacer.</p>' +
          '<div class="ce-lista">' + lista.map(function (p) {
            var no = motivo(p);
            return '<label class="ce-item"><input type="checkbox" name="cuenta" value="' + txt(p.cuenta_id) + '"' + (no ? ' disabled' : p.avisada_en ? '' : ' checked') + '>' +
              '<span><b>' + txt(p.nombre) + '</b><small>' + txt(p.correo || 'Sin correo') + '</small></span>' +
              (no ? U.badge(no, 'neutro', true) : p.avisada_en ? U.badge('Enviado ' + fechaHora(p.avisada_en), 'ok', true) : '') + '</label>';
          }).join('') + '</div>',
        preparar: function (dd, form) {
          var ids = Array.prototype.map.call(form.querySelectorAll('[name=cuenta]:checked'), function (i) { return i.value; });
          return ids.length ? { ids: ids } : 'Marca al menos una persona.';
        },
        enviar: function (dd, form) {
          var ok = form.closest('.sx2-drawer').querySelector('.js-sx2-form-ok'), fallas = [], van = 0, corte = '';
          return dd.ids.reduce(function (antes, id, i) {
            return antes.then(function () {
              if (corte) return;
              ok.textContent = 'Enviando ' + (i + 1) + ' de ' + dd.ids.length + '…';
              return conBoveda('credPersonaEnviarAcceso', { cuenta_id: id }).then(function (r) {
                if (r && r.ok) { van++; var c = form.querySelector('[name=cuenta][value="' + id + '"]'); c.checked = false; }
                else if (r && r.cancelado) corte = 'Se detuvo: la bóveda se cerró.';
                else fallas.push(persona(id).nombre + ': ' + ((r && r.message) || 'sin respuesta'));
                return new Promise(function (s) { setTimeout(s, 600); }); // el servicio de correo limita los envíos por segundo
              });
            });
          }, Promise.resolve()).then(function () {
            if (!fallas.length && !corte) return { ok: true, van: van };
            traerEquipo();
            return { ok: false, message: 'Salieron ' + van + ' de ' + dd.ids.length + '. ' + corte + (fallas.length ? ' No salieron: ' + fallas.join(' ') : '') + ' Quedaron marcados solo los que faltan.' };
          });
        },
        aviso: function (r) { return r.van === 1 ? 'Correo enviado.' : r.van + ' correos enviados.'; },
        listo: traerEquipo
      });
    });
  }
  function asignarClave(p) {
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: 'Asignar clave a ' + p.nombre, subtitulo: 'Usuario: ' + txt(p.usuario), boton: 'Asignar clave',
        campos: U.campo('Clave nueva', '<input class="sx2-input" name="clave" minlength="8" maxlength="100" autocomplete="off" placeholder="Vacío: SIGSO crea una">', 'Al menos 8 caracteres.') +
          '<p class="cr2-tenue">La clave actual deja de servir y se cierran sus sesiones abiertas. Podrá seguir usando la nueva sin que se le pida cambiarla.</p>',
        preparar: function (dd) { return dd.clave && dd.clave.length < 8 ? 'La clave debe tener al menos 8 caracteres.' : { cuenta_id: p.cuenta_id, clave: dd.clave }; },
        enviar: function (dd) { return conBoveda('credPersonaAsignar', dd); },
        listo: function (r) { traerEquipo(); mostrarClaveEquipo(p, r.data); }
      });
    });
  }

  // --- Claves de clientes (2026-10-19; backend/logica/credencialesClientes.js) ----------------------
  // Una tabla por empresa: mutual adherida, usuario y clave de la Mutual y de la SEREMI.
  // La lista trae el usuario; la clave se ve con la bóveda abierta, como el resto.
  function traerClientes() {
    return api('credClientesDatos').then(function (r) { cli_ = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.' }; return cli_; });
  }
  function pintarClientes() {
    var el = raiz_ && raiz_.querySelector('.js-cc');
    if (!el || vista_ !== 'clientes') return;
    el.innerHTML = vistaClientes();
    if (U.animar) U.animar(el);
  }
  function mutualDe(id) { return ((cli_ && cli_.catalogos.mutuales) || []).filter(function (m) { return m.id === id; })[0] || null; }
  function filasDe(clienteId) {
    var r = {}; ((cli_ && cli_.filas) || []).forEach(function (f) { if (f.cliente_id === clienteId) r[f.tipo] = f; });
    return r;
  }
  function filaPorId(id) { return ((cli_ && cli_.filas) || []).filter(function (f) { return f.id === id; })[0]; }
  function clientePorId(id) { return ((cli_ && cli_.clientes) || []).filter(function (c) { return c.cliente_id === id; })[0]; }
  function urlPortal(f) {
    if (f.url) return f.url;
    if (f.tipo === 'MUTUAL') { var m = mutualDe(f.institucion); return m ? m.url : ''; }
    return (cli_.catalogos.tipos.SEREMI || {}).url || '';
  }
  function sinTildes(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function clientesFiltrados() {
    var q = sinTildes(cliBusca_).trim(), qRut = q.replace(/[^0-9k]/g, '');
    return cli_.clientes.filter(function (c) {
      var fs = filasDe(c.cliente_id);
      if (cliFiltro_ === 'sin' && (fs.MUTUAL && fs.MUTUAL.tiene_clave && fs.SEREMI && fs.SEREMI.tiene_clave)) return false;
      if (cliFiltro_ === 'falla' && !((fs.MUTUAL && fs.MUTUAL.estado === 'NO_FUNCIONA') || (fs.SEREMI && fs.SEREMI.estado === 'NO_FUNCIONA'))) return false;
      if (cliMutual_ && !(fs.MUTUAL && fs.MUTUAL.institucion === cliMutual_)) return false;
      if (!q) return true;
      return sinTildes(c.razon_social + ' ' + c.codigo).indexOf(q) !== -1 || (qRut.length >= 3 && String(c.rut).toLowerCase().replace(/[^0-9k]/g, '').indexOf(qRut) !== -1);
    });
  }
  /** Cuánto está resguardada una empresa: las dos claves, una o ninguna. */
  function proteccion(fs) {
    var n = (fs.MUTUAL && fs.MUTUAL.tiene_clave ? 1 : 0) + (fs.SEREMI && fs.SEREMI.tiene_clave ? 1 : 0);
    var falla = (fs.MUTUAL && fs.MUTUAL.estado === 'NO_FUNCIONA') || (fs.SEREMI && fs.SEREMI.estado === 'NO_FUNCIONA');
    if (falla) return { id: 'falla', texto: 'Revisar', titulo: 'Una clave no funcionó: hay que pedirla de nuevo' };
    if (n === 2) return { id: 'completa', texto: 'Protegida', titulo: 'Mutual y SEREMI guardadas y cifradas' };
    if (n === 1) return { id: 'parcial', texto: 'Parcial', titulo: 'Falta una de las dos claves' };
    return { id: 'sin', texto: 'Sin claves', titulo: 'Todavía no hay claves guardadas' };
  }
  function escudoSvg() {
    return '<svg class="cc-escudo__svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path class="cc-escudo__forma" d="M12 2.5 4.5 5.5v6c0 4.6 3.1 8.4 7.5 10 4.4-1.6 7.5-5.4 7.5-10v-6z"/><path class="cc-escudo__check" d="m8.5 12 2.5 2.5 4.5-5"/></svg>';
  }
  /** La puerta de la bóveda: pernos que se retraen y un dial que gira al abrir. */
  function puertaSvg() {
    var pernos = '';
    for (var i = 0; i < 8; i++) pernos += '<g transform="rotate(' + (i * 45) + ' 60 60)"><rect class="cc-perno" x="56.5" y="3" width="7" height="13" rx="2"/></g>';
    var marcas = '';
    for (var k = 0; k < 12; k++) marcas += '<line transform="rotate(' + (k * 30) + ' 60 60)" x1="60" y1="31" x2="60" y2="' + (k % 3 ? 34 : 36) + '"/>';
    return '<svg class="cc-puerta" viewBox="0 0 120 120" aria-hidden="true">' +
      '<circle class="cc-puerta__halo" cx="60" cy="60" r="57"/>' +
      '<g class="cc-puerta__pernos">' + pernos + '</g>' +
      '<circle class="cc-puerta__marco" cx="60" cy="60" r="49"/>' +
      '<circle class="cc-puerta__hoja" cx="60" cy="60" r="41"/>' +
      '<g class="cc-puerta__dial"><g class="cc-puerta__marcas">' + marcas + '</g>' +
        '<circle class="cc-puerta__rueda" cx="60" cy="60" r="20"/>' +
        '<path class="cc-puerta__rayos" d="M60 42v36M42 60h36M47.3 47.3l25.4 25.4M72.7 47.3 47.3 72.7"/>' +
        '<circle class="cc-puerta__centro" cx="60" cy="60" r="6"/></g>' +
    '</svg>';
  }
  function estadoBovedaHtml() {
    return token()
      ? '<span class="cc-boveda__punto"></span><b>Bóveda abierta</b><span>Se cierra sola en <span class="js-cr-reloj">' + inactividad_ + ':00</span> sin uso.</span>'
      : '<span class="cc-boveda__punto"></span><b>Bóveda cerrada</b><span>Las claves están cifradas. Para verlas se pide el código del teléfono.</span>';
  }
  function heroClientes(r) {
    var pct = r.activos ? Math.round(r.protegidas * 100 / r.activos) : 0;
    return '<section class="cc-boveda sx2-entra">' +
      '<div class="cc-boveda__puerta">' + puertaSvg() + '</div>' +
      '<div class="cc-boveda__txt">' +
        '<p class="cc-boveda__estado js-cc-estado-boveda" role="status">' + estadoBovedaHtml() + '</p>' +
        '<h2>Claves de los clientes, bajo llave</h2>' +
        '<ul class="cc-sellos">' +
          '<li>' + U.ico('candado', 13) + 'Cifradas AES-256</li>' +
          '<li>' + U.ico('escudoCheck', 13) + 'Código del teléfono para verlas</li>' +
          '<li>' + U.ico('lista', 13) + 'Bitácora de quién vio cada una</li>' +
          '<li>' + U.ico('descargar', 13) + 'Sin descarga de claves</li>' +
        '</ul>' +
        '<div class="cc-boveda__acc">' +
          '<button type="button" class="cc-boveda__btn cc-boveda__btn--abrir js-cr-abrir-boveda">' + candadoSvg(16) + 'Abrir la bóveda</button>' +
          '<button type="button" class="cc-boveda__btn cc-boveda__btn--cerrar js-cr-cerrar-boveda">' + candadoSvg(16) + 'Cerrar ahora</button>' +
        '</div>' +
      '</div>' +
      '<div class="cc-boveda__cifras">' +
        '<div class="cc-cobertura" style="--pct:' + pct + '">' + U.anillo(pct, { tam: 104, grosor: 9, tono: pct >= 80 ? 'ok' : pct >= 40 ? 'alerta' : 'critico' }) +
          '<span>de las empresas activas con sus <b>dos claves</b></span></div>' +
        '<dl class="cc-cifras">' +
          '<div><dt>Empresas activas</dt><dd data-sx-cifra="' + r.activos + '">' + r.activos + '</dd></div>' +
          '<div><dt>Claves cifradas</dt><dd data-sx-cifra="' + r.claves + '">' + r.claves + '</dd></div>' +
          '<div><dt>Mutual · SEREMI</dt><dd>' + r.conMutual + ' · ' + r.conSeremi + '</dd></div>' +
          '<div class="' + (r.fallan ? 'cc-cifras--mal' : '') + '"><dt>No funcionan</dt><dd data-sx-cifra="' + r.fallan + '">' + r.fallan + '</dd></div>' +
        '</dl>' +
      '</div>' +
    '</section>';
  }
  function resumenClientes() {
    var r = { activos: 0, protegidas: 0, conMutual: 0, conSeremi: 0, claves: 0, fallan: 0 };
    cli_.clientes.forEach(function (c) {
      var fs = filasDe(c.cliente_id), m = fs.MUTUAL && fs.MUTUAL.tiene_clave, s = fs.SEREMI && fs.SEREMI.tiene_clave;
      if (c.activo) { r.activos++; if (m && s) r.protegidas++; }
      if (m) { r.conMutual++; r.claves++; }
      if (s) { r.conSeremi++; r.claves++; }
      if ((fs.MUTUAL && fs.MUTUAL.estado === 'NO_FUNCIONA') || (fs.SEREMI && fs.SEREMI.estado === 'NO_FUNCIONA')) r.fallan++;
    });
    return r;
  }
  function vistaClientes() {
    if (cli_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudieron cargar las claves de clientes', texto: cli_.error }) });
    var r = resumenClientes();
    var porMutual = {}; cli_.filas.forEach(function (f) { if (f.tipo === 'MUTUAL' && f.institucion) porMutual[f.institucion] = (porMutual[f.institucion] || 0) + 1; });
    var filtros = [['todas', 'Todas'], ['sin', 'Les falta alguna clave'], ['falla', 'No funcionan']];
    return heroClientes(r) +
      '<div class="cc-barra sx2-entra" style="--i:1">' +
        '<label class="cc-buscar">' + U.ico('lupa', 16) + '<input type="search" class="sx2-input js-cc-buscar" placeholder="Buscar por empresa, RUT o código" value="' + txt(cliBusca_) + '" aria-label="Buscar empresa">' +
          '<span class="cc-buscar__n js-cc-n" aria-live="polite"></span></label>' +
        '<div class="cr2-chips">' + filtros.map(function (f) { return U.chip({ texto: f[1], activo: cliFiltro_ === f[0], clase: 'js-cc-filtro', datos: { f: f[0] }, tono: f[0] === 'falla' && r.fallan ? 'critico' : '', n: f[0] === 'falla' && r.fallan ? r.fallan : null }); }).join('') +
          cli_.catalogos.mutuales.filter(function (m) { return porMutual[m.id]; }).map(function (m) { return U.chip({ texto: m.id === 'MUTUAL' ? 'Mutual CChC' : m.id, n: porMutual[m.id], activo: cliMutual_ === m.id, clase: 'js-cc-mutual', datos: { m: m.id } }); }).join('') +
        '</div>' +
      '</div>' +
      '<div class="js-cc-tabla">' + tablaClientes(true) + '</div>';
  }
  function celdaPortal(c, f, tipo) {
    var et = tipo === 'MUTUAL' ? 'Mutual' : 'SEREMI';
    if (!f || (!f.usuario && !f.tiene_clave)) {
      return '<td class="cc-portal cc-portal--vacio" data-et="' + et + '">' + U.boton({ texto: 'Agregar', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-cc-editar', datos: { cliente: c.cliente_id, tipo: tipo } }) + '</td>';
    }
    var url = urlPortal(f);
    var estado = f.estado === 'NO_FUNCIONA' ? U.badge('No funciona', 'critico') : f.estado === 'FUNCIONA' ? '<span class="cc-ok" title="Funcionó el ' + txt(fecha(f.verificada_en)) + (f.verificada_por ? ' (' + txt(f.verificada_por) + ')' : '') + '">' + U.ico('check', 13) + '</span>' : '';
    return '<td class="cc-portal" data-et="' + et + '">' +
      '<div class="cc-usuario">' + (f.usuario ? '<code>' + txt(f.usuario) + '</code>' : '<span class="cr2-tenue">Sin usuario</span>') + estado + '</div>' +
      '<div class="cc-acciones">' +
        (f.tiene_clave
          ? '<button type="button" class="cc-llave js-cc-ver" data-id="' + txt(f.id) + '" title="Ver la clave de ' + (tipo === 'MUTUAL' ? 'la Mutual' : 'la SEREMI') + '">' +
              '<span class="cc-llave__ico">' + candadoSvg(14) + '</span><span class="cc-llave__puntos" aria-hidden="true">••••••</span><span class="cc-llave__txt">Ver clave</span></button>'
          : U.badge('Sin clave', 'neutro', true)) +
        (f.usuario ? U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar usuario', sm: true, variante: 'fantasma', clase: 'js-cc-copiar', datos: { id: f.id } }) : '') +
        (url ? '<a class="sx2-boton sx2-boton--fantasma sx2-boton--icono sx2-boton--sm" href="' + txt(url) + '" target="_blank" rel="noopener noreferrer" title="Abrir el portal" aria-label="Abrir el portal">' + U.ico('enlace', 14) + '</a>' : '') +
      '</div>' +
      (f.estado === 'NO_FUNCIONA' && f.estado_nota ? '<p class="cc-nota">' + txt(f.estado_nota) + '</p>' : '') +
    '</td>';
  }
  /** `entrar`: las filas aparecen en cascada (solo al pintar la vista, no al buscar). */
  function tablaClientes(entrar) {
    var lista = clientesFiltrados();
    var n = raiz_ && raiz_.querySelector('.js-cc-n');
    if (n) n.textContent = cliBusca_ ? lista.length + (lista.length === 1 ? ' empresa' : ' empresas') : '';
    if (!cli_.clientes.length) {
      return U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: 'No hay empresas todavía', texto: 'Las empresas salen de la base de clientes de SIGSO. También puedes cargar la planilla desde Excel o agregar una empresa por su RUT.',
        accion: U.boton({ texto: 'Cargar desde Excel', icono: 'subir', variante: 'primario', clase: 'js-cc-importar' }) }) });
    }
    if (!lista.length) return U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Ninguna empresa coincide', texto: 'Prueba con otra búsqueda o con el filtro «Todas».' }) });
    var visibles = lista.slice(0, cliTope_), ahora = Date.now();
    return U.card({ sinRelleno: true, clase: 'cc-tarjeta-tabla', cuerpo: '<div class="fin2-tabla-envoltura"><table class="fin2-tabla cc-tabla' + (entrar ? ' cc-tabla--entra' : '') + '"><thead><tr>' +
        '<th class="cc-th-prot">Protección</th><th>Empresa</th><th>Mutual adherida</th><th>Mutual · usuario y clave</th><th>SEREMI · usuario y clave</th><th class="cc-th-act">Último cambio</th><th aria-label="Editar"></th></tr></thead><tbody>' +
        visibles.map(function (c, i) {
          var fs = filasDe(c.cliente_id), m = fs.MUTUAL && mutualDe(fs.MUTUAL.institucion), p = proteccion(fs);
          var ult = [fs.MUTUAL, fs.SEREMI].filter(Boolean).sort(function (a, b) { return String(b.actualizada_en).localeCompare(String(a.actualizada_en)); })[0];
          // Recién guardada: la fila se «sella» (brillo + escudo que se marca).
          var sellada = ult && ahora - new Date(ult.actualizada_en).getTime() < 8000;
          return '<tr class="cc-fila cc-fila--' + p.id + (sellada ? ' cc-fila--sellada' : '') + '" style="--i:' + Math.min(i, 24) + '">' +
            '<td class="cc-prot" data-et="Protección"><span class="cc-escudo cc-escudo--' + p.id + '" title="' + txt(p.titulo) + '">' + escudoSvg() + '<span>' + txt(p.texto) + '</span></span></td>' +
            '<td class="cc-empresa"><b>' + txt(c.razon_social) + '</b><span class="cr2-tenue">' + txt([c.codigo, c.rut].filter(Boolean).join(' · ')) + '</span>' +
              (!c.activo && !c.fuera_de_base ? U.badge(c.bloqueada ? 'Bloqueada: tenía claves' : 'Inactiva: tenía claves', 'neutro', true) : '') + (c.fuera_de_base ? U.badge('No está en la base de clientes', 'alerta', true) : '') + '</td>' +
            '<td data-et="Mutual adherida">' + (m ? '<span class="cc-mutual cc-mutual--' + txt(m.id.toLowerCase()) + '">' + txt(m.nombre) + '</span>' : '<span class="cr2-tenue">—</span>') + '</td>' +
            celdaPortal(c, fs.MUTUAL, 'MUTUAL') + celdaPortal(c, fs.SEREMI, 'SEREMI') +
            '<td class="cc-act" data-et="Último cambio">' + (ult ? '<span>' + txt(fecha(ult.actualizada_en)) + '</span><span class="cr2-tenue">' + txt(ult.actualizado_por || '') + '</span>' : '<span class="cr2-tenue">—</span>') + '</td>' +
            '<td class="cc-editar">' + U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar ' + c.razon_social, sm: true, variante: 'fantasma', clase: 'js-cc-editar', datos: { cliente: c.cliente_id } }) + '</td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>' +
      '<p class="cc-pie">' + (lista.length > visibles.length ? 'Mostrando ' + visibles.length + ' de ' + lista.length + '. ' + U.boton({ texto: 'Ver más', sm: true, variante: 'fantasma', clase: 'js-cc-mas' }) : lista.length + (lista.length === 1 ? ' empresa' : ' empresas')) +
        ' · ' + U.ico('escudo', 13) + ' Sin descarga con claves: cada clave vista queda en la bitácora.</p>' });
  }
  function repintarTabla() { var t = raiz_ && raiz_.querySelector('.js-cc-tabla'); if (t) t.innerHTML = tablaClientes(false); }

  function verClaveCliente(f) {
    var c = clientePorId(f.cliente_id) || { razon_social: f.razon_social };
    conBoveda('credClienteVerClave', { id: f.id }).then(function (r) {
      if (!r || !r.ok) { if (!r || !r.cancelado) aviso((r && r.message) || 'No se pudo ver la clave.', 'alerta'); return; }
      var clave = r.data.clave || '', segundos = 90, url = urlPortal(f), m = f.tipo === 'MUTUAL' ? mutualDe(f.institucion) : null;
      var titulo = f.tipo === 'MUTUAL' ? (m ? m.nombre : 'Mutual') : 'SEREMI de Salud';
      var el = modal(U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-cr-cerrar cr2-modal__x' }) +
        '<div class="cr2-ver__cab"><span class="cr2-logo cc-ver__candado">' + candadoSvg(20) + '</span>' +
          '<div><h2 class="sx2-dialogo__titulo">' + txt(titulo) + '</h2><p class="cr2-ver__cat">' + txt(c.razon_social) + (f.rut ? ' · ' + txt(f.rut) : '') + '</p></div></div>' +
        (f.usuario ? '<div class="cr2-ver__fila"><span class="cr2-ver__et">Usuario</span><code class="cr2-ver__valor">' + txt(f.usuario) + '</code>' +
          U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar usuario', sm: true, clase: 'js-cr-copiar-u' }) + '</div>' : '') +
        '<div class="cr2-ver__fila"><span class="cr2-ver__et">Clave</span>' +
          (clave ? '<code class="cr2-ver__valor cr2-ver__clave js-cr-clave-txt" data-oculta="1">' + '•'.repeat(Math.min(clave.length, 16)) + '</code>' +
            U.boton({ soloIcono: true, icono: 'ojo', titulo: 'Mostrar', sm: true, clase: 'js-cr-mostrar' }) + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar clave', sm: true, clase: 'js-cr-copiar-c' })
            : '<span class="cr2-ver__vacio">No hay clave guardada.</span>') + '</div>' +
        (url ? '<a class="sx2-boton sx2-boton--secundario sx2-boton--sm cc-abrir" href="' + txt(url) + '" target="_blank" rel="noopener noreferrer">' + U.ico('enlace', 14) + 'Abrir el portal</a>' : '') +
        '<div class="cc-probar"><span>¿Funcionó?</span>' +
          U.boton({ texto: 'Sí', icono: 'check', sm: true, clase: 'js-cc-funciona' }) +
          U.boton({ texto: 'No funcionó', icono: 'equis', sm: true, clase: 'js-cc-falla' }) + '</div>' +
        '<p class="cr2-modal__pie">' + U.ico('reloj', 13) + ' Esta ventana se cierra en <b class="js-cr-cuenta">' + segundos + '</b> s. Quedó registrado que la viste.</p>');
      var t = setInterval(function () { segundos--; var s = el.querySelector('.js-cr-cuenta'); if (s) s.textContent = segundos; if (segundos <= 0) cerrar(); }, 1000);
      function cerrar() { clearInterval(t); document.removeEventListener('keydown', esc); if (el.parentNode) el.parentNode.removeChild(el); }
      function esc(ev) { if (ev.key === 'Escape') cerrar(); }
      setTimeout(function () { var cj = el.querySelector('.cr2-modal__caja'); if (cj) cj.classList.add('cr2-desbloqueo'); }, 140);
      function marcarComo(estado, nota) {
        conBoveda('credClienteMarcar', { id: f.id, estado: estado, nota: nota || '' }).then(function (x) {
          if (!x || !x.ok) { if (!x || !x.cancelado) aviso((x && x.message) || 'No se pudo anotar.', 'alerta'); return; }
          aviso(estado === 'FUNCIONA' ? 'Anotado: la clave funciona.' : 'Anotado: hay que pedirle la clave nueva al cliente.', estado === 'FUNCIONA' ? 'exito' : 'alerta');
          cerrar(); recargarClientes();
        });
      }
      document.addEventListener('keydown', esc);
      el.addEventListener('click', function (ev) {
        if (ev.target.closest('.js-cr-cerrar')) return cerrar();
        if (ev.target.closest('.js-cr-copiar-u')) return copiar(f.usuario, 'Usuario');
        if (ev.target.closest('.js-cr-copiar-c')) return copiar(clave, 'Clave');
        if (ev.target.closest('.js-cc-funciona')) return marcarComo('FUNCIONA');
        if (ev.target.closest('.js-cc-falla')) {
          var caja = el.querySelector('.cc-probar');
          if (!caja.querySelector('.js-cc-nota')) {
            caja.insertAdjacentHTML('beforeend', '<input class="sx2-input js-cc-nota" maxlength="200" placeholder="¿Qué pasó? (opcional)">' + U.boton({ texto: 'Anotar', sm: true, variante: 'primario', clase: 'js-cc-falla-ok' }));
            caja.querySelector('.js-cc-nota').focus();
          }
          return;
        }
        if (ev.target.closest('.js-cc-falla-ok')) return marcarComo('NO_FUNCIONA', el.querySelector('.js-cc-nota').value);
        var b = ev.target.closest('.js-cr-mostrar');
        if (b) alternarClave(el, b, clave);
      });
    });
  }
  function recargarClientes() { return traerClientes().then(function () { if (vista_ === 'clientes') pintarClientes(); }); }

  /** Una empresa con sus dos portales. Sin cliente: empresa nueva por RUT. */
  function formCliente(clienteId, enfocar) {
    var c = clienteId ? clientePorId(clienteId) : null, fs = c ? filasDe(c.cliente_id) : {};
    function bloque(tipo, f) {
      f = f || {};
      var p = tipo.toLowerCase();
      return '<h3 class="cr2-form-tit">' + U.ico(tipo === 'MUTUAL' ? 'casco' : 'escudo', 15) + (tipo === 'MUTUAL' ? ' Mutual' : ' SEREMI de Salud') + '</h3>' +
        '<div class="cr2-form-grid">' +
          (tipo === 'MUTUAL' ? U.campo('Mutual adherida', '<select class="sx2-select" name="mutual_institucion"><option value="">Sin dato</option>' +
            cli_.catalogos.mutuales.map(function (m) { return '<option value="' + m.id + '"' + (f.institucion === m.id ? ' selected' : '') + '>' + txt(m.nombre) + '</option>'; }).join('') + '</select>') : '') +
          U.campo('Usuario', '<input class="sx2-input" name="' + p + '_usuario" maxlength="160" autocomplete="off" value="' + txt(f.usuario || '') + '" placeholder="RUT o correo con que se entra">') +
          '<div class="cr2-clave-campo">' + U.campo(f.tiene_clave ? 'Clave nueva' : 'Clave', '<span class="cr2-clave-input"><input class="sx2-input" name="' + p + '_clave" type="password" maxlength="200" autocomplete="new-password" placeholder="' + (f.tiene_clave ? 'Déjala vacía para no cambiarla' : 'La que dio el cliente') + '">' +
            U.boton({ soloIcono: true, icono: 'ojo', titulo: 'Mostrar', sm: true, variante: 'fantasma', clase: 'js-cc-ver-input' }) + '</span>') + '</div>' +
          U.campo('Dirección del portal (opcional)', '<input class="sx2-input" name="' + p + '_url" type="url" maxlength="500" value="' + txt(f.url || '') + '" placeholder="' + txt(tipo === 'SEREMI' ? cli_.catalogos.tipos.SEREMI.url : 'Se usa la de la mutual') + '">') +
        '</div>' +
        (f.tiene_clave ? '<label class="cr2-check cc-borrar"><input type="checkbox" name="' + p + '_borrar"><span><b>Borrar la clave guardada</b><small>Por ejemplo, si el cliente dejó de trabajar con nosotros.</small></span></label>' : '');
    }
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      U.formulario({
        titulo: c ? c.razon_social : 'Agregar empresa', ancho: true,
        subtitulo: '<span class="cr2-form-sub">' + U.ico('candado', 13) + (c ? ' ' + txt([c.codigo, c.rut].filter(Boolean).join(' · ')) + ' · ' : ' ') + 'Las claves se guardan cifradas.</span>',
        boton: 'Guardar',
        campos:
          (c ? '' : '<div class="cr2-form-grid">' +
            U.campo('RUT de la empresa', '<input class="sx2-input" name="rut" maxlength="14" required placeholder="76.353.457-K">', 'Si ya está en la base de clientes, se usa esa ficha.') +
            U.campo('Razón social', '<input class="sx2-input" name="razon_social" maxlength="160" placeholder="CONSTRUCTORA … SPA">') + '</div>') +
          bloque('MUTUAL', fs.MUTUAL) + bloque('SEREMI', fs.SEREMI) +
          U.campo('Notas', '<textarea class="sx2-input cr2-area" name="notas" rows="2" maxlength="1000" placeholder="Lo que conviene saber (sin escribir claves aquí).">' + txt((fs.MUTUAL || fs.SEREMI || {}).notas || '') + '</textarea>'),
        alMontar: function (form) {
          form.addEventListener('click', function (ev) {
            var b = ev.target.closest('.js-cc-ver-input'); if (!b) return;
            var inp = b.parentNode.querySelector('input');
            inp.type = inp.type === 'password' ? 'text' : 'password'; b.innerHTML = U.ico(inp.type === 'password' ? 'ojo' : 'ojoTachado', 14);
          });
          var foco = enfocar && form.querySelector('[name=' + enfocar.toLowerCase() + '_usuario]');
          if (foco) setTimeout(function () { foco.focus(); }, 80);
        },
        preparar: function (dd, form) {
          var base = c ? { cliente_id: c.cliente_id } : { rut: dd.rut, razon_social: dd.razon_social };
          if (!c && !dd.rut) return 'Escribe el RUT de la empresa.';
          var envios = [];
          ['MUTUAL', 'SEREMI'].forEach(function (tipo) {
            var p = tipo.toLowerCase(), previa = fs[tipo];
            var borrar = !!(form.querySelector('[name=' + p + '_borrar]') || {}).checked;
            var datos = Object.assign({ tipo: tipo, usuario: dd[p + '_usuario'] || '', url: dd[p + '_url'] || '', notas: dd.notas || '' }, base);
            if (tipo === 'MUTUAL') datos.institucion = dd.mutual_institucion || '';
            if (dd[p + '_clave']) datos.clave = dd[p + '_clave'];
            if (borrar) datos.borrar_clave = true;
            var algo = datos.usuario || datos.clave || datos.url || (tipo === 'MUTUAL' && datos.institucion);
            if (previa || algo) envios.push(datos);
          });
          if (!envios.length) return 'Completa al menos la mutual o un usuario.';
          return envios;
        },
        enviar: function (envios) {
          var r0 = { ok: true };
          return envios.reduce(function (p, datos) {
            return p.then(function (r) { return r && r.ok ? conBoveda('credClienteGuardar', datos) : r; });
          }, Promise.resolve(r0));
        },
        aviso: 'Claves guardadas.',
        listo: recargarClientes
      });
    });
  }

  // Carga masiva: pegar desde Excel (o un .csv). El texto no se guarda: se lee aquí,
  // el servidor muestra la vista previa y, al confirmar, cifra cada clave.
  var COLUMNAS_CC = [
    ['empresa', 'Empresa'], ['rut', 'RUT'], ['mutual', 'Mutual adherida'], ['usuario_mutual', 'Usuario Mutual'], ['clave_mutual', 'Clave Mutual'],
    ['usuario_seremi', 'Usuario SEREMI'], ['clave_seremi', 'Clave SEREMI']
  ];
  function leerTabla(texto) {
    texto = String(texto || '').replace(/^﻿/, '');
    var primera = texto.split(/\r?\n/)[0] || '';
    var sep = primera.indexOf('\t') !== -1 ? '\t' : (primera.split(';').length > primera.split(',').length ? ';' : ',');
    var filas = [], fila = [], campo = '', comillas = false;
    for (var i = 0; i < texto.length; i++) {
      var ch = texto[i];
      if (comillas) { if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; } else campo += ch; }
      else if (ch === '"' && campo === '') comillas = true;
      else if (ch === sep) { fila.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; fila.push(campo); filas.push(fila); fila = []; campo = ''; }
      else campo += ch;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter(function (f) { return f.some(function (x) { return String(x).trim(); }); });
  }
  /** Reconoce las columnas por su encabezado. Devuelve { mapa, faltan }. */
  function mapearColumnas(enc) {
    var mapa = {};
    enc.forEach(function (h, i) {
      var t = sinTildes(h).replace(/\s+/g, ' ').trim();
      var esClave = /clave|contrasen|password|pass\b/.test(t), esUsuario = /usuario|user/.test(t);
      var k = '';
      if (/seremi/.test(t)) k = esClave ? 'clave_seremi' : esUsuario ? 'usuario_seremi' : '';
      else if (/mutual|achs|\bist\b/.test(t) && (esClave || esUsuario)) k = esClave ? 'clave_mutual' : 'usuario_mutual';
      else if (/mutual/.test(t)) k = 'mutual';
      else if (/^rut/.test(t) && !/represent/.test(t)) k = 'rut';
      else if (/empresa|razon social|^nombre|cliente/.test(t) && !/rut|codigo/.test(t)) k = 'empresa';
      if (k && mapa[k] === undefined) mapa[k] = i;
    });
    return { mapa: mapa, faltan: ['rut'].filter(function (k) { return mapa[k] === undefined; }) };
  }
  // Cuentas de GDE por empresa (22-12-2026).
  var COLUMNAS_GDE = [['empresa', 'Empresa'], ['rut', 'RUT'], ['usuario', 'Usuario'], ['clave', 'Clave'], ['url', 'Dirección web']];
  function mapearGde(enc) {
    var mapa = {};
    enc.forEach(function (h, i) {
      var t = sinTildes(h).replace(/\s+/g, ' ').trim();
      var k = /clave|contrasen|password|pass\b/.test(t) ? 'clave' : /usuario|user|correo|email/.test(t) ? 'usuario' : /url|web|link|direccion/.test(t) ? 'url' : /^rut/.test(t) ? 'rut' : /empresa|razon social|^nombre|cliente/.test(t) ? 'empresa' : '';
      if (k && mapa[k] === undefined) mapa[k] = i;
    });
    return { mapa: mapa, faltan: ['empresa', 'usuario', 'clave'].filter(function (k) { return mapa[k] === undefined; }) };
  }
  var CARGA_CC = { titulo: 'Cargar claves desde Excel', columnas: COLUMNAS_CC, mapear: mapearColumnas, accion: 'credClientesImportar', archivo: 'plantilla-claves-clientes.csv', listo: function () { recargarClientes(); } };
  var CARGA_GDE = { titulo: 'Cargar claves de GDE desde Excel', columnas: COLUMNAS_GDE, mapear: mapearGde, accion: 'credImportarGde', archivo: 'plantilla-claves-gde.csv',
    listo: function () { cat_ = ''; emp_ = ''; traer().then(pintar); } };
  function plantilla(cfg) {
    var csv = '﻿' + cfg.columnas.map(function (c) { return c[1]; }).join(';') + '\r\n';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = cfg.archivo;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function cargarDesdeExcel(cfg) {
    abrirBoveda().then(function (ok) {
      if (!ok) return;
      var filas = null;
      var el = modal(U.boton({ variante: 'fantasma', soloIcono: true, icono: 'equis', titulo: 'Cerrar', clase: 'js-cr-cerrar cr2-modal__x' }) +
        '<h2 class="sx2-dialogo__titulo">' + cfg.titulo + '</h2>' +
        '<p class="sx2-dialogo__texto">En Excel selecciona la tabla <b>con su fila de títulos</b>, cópiala y pégala aquí. Se reconocen las columnas ' +
          cfg.columnas.map(function (c) { return '<b>' + c[1] + '</b>'; }).join(', ') + '. También sirve un archivo .csv.</p>' +
        '<textarea class="sx2-input cc-pegar js-cc-pegar" rows="7" spellcheck="false" autocomplete="off" placeholder="Pega aquí (Ctrl+V)"></textarea>' +
        '<div class="cc-importar-acc"><label class="sx2-boton sx2-boton--secundario sx2-boton--sm">' + U.ico('adjunto', 14) + 'Elegir .csv<input type="file" accept=".csv,.txt,text/csv" class="js-cc-archivo" hidden></label>' +
          U.boton({ texto: 'Bajar plantilla', icono: 'descargar', sm: true, variante: 'fantasma', clase: 'js-cc-plantilla' }) + '<span class="cr2-flex"></span>' +
          U.boton({ texto: 'Revisar', icono: 'derecha', variante: 'primario', clase: 'js-cc-revisar' }) + '</div>' +
        '<div class="js-cc-resultado"></div>' +
        '<p class="cr2-modal__pie">' + U.ico('candado', 13) + ' Lo pegado no se guarda tal cual: cada clave se cifra. Una celda de clave vacía no borra la que ya estaba.</p>');
      el.querySelector('.cr2-modal__caja').classList.add('cr2-modal__caja--ancha');
      var area = el.querySelector('.js-cc-pegar'), res = el.querySelector('.js-cc-resultado');
      function cerrar() { area.value = ''; filas = null; document.removeEventListener('keydown', esc); if (el.parentNode) el.parentNode.removeChild(el); }
      function esc(ev) { if (ev.key === 'Escape') cerrar(); }
      document.addEventListener('keydown', esc);
      setTimeout(function () { area.focus(); }, 60);
      function mostrar(r, confirmado) {
        var k = r.conteo, problemas = r.filas.filter(function (f) { return f.problema || (f.avisos && f.avisos.length); });
        res.innerHTML = '<div class="cc-resumen">' +
            '<span>' + U.badge(k.nuevas + ' nuevas', 'ok') + '</span><span>' + U.badge(k.actualizadas + ' se actualizan', 'info') + '</span>' +
            '<span>' + U.badge(k.sin_cambios + ' sin cambios', 'neutro') + '</span>' + (k.errores ? '<span>' + U.badge(k.errores + ' con error', 'critico') + '</span>' : '') +
            (k.fuera_de_base ? '<span>' + U.badge(k.fuera_de_base + ' fuera de la base de clientes', 'alerta') + '</span>' : '') + '</div>' +
          (problemas.length ? '<ul class="cc-problemas">' + problemas.slice(0, 40).map(function (f) {
            return '<li><b>Fila ' + (f.linea + 1) + '</b> ' + txt(f.empresa || f.rut || '') + ': ' + txt(f.problema || f.avisos.join('; ')) + '</li>';
          }).join('') + (problemas.length > 40 ? '<li>… y ' + (problemas.length - 40) + ' más.</li>' : '') + '</ul>' : '') +
          (confirmado ? '<p class="cc-listo">' + U.ico('check', 15) + ' Listo. Quedó en la bitácora.</p>'
            : (k.nuevas + k.actualizadas ? '<div class="cc-importar-acc"><span class="cr2-flex"></span>' + U.boton({ texto: 'Guardar ' + (k.nuevas + k.actualizadas), icono: 'check', variante: 'primario', clase: 'js-cc-confirmar' }) + '</div>'
              : '<p class="cr2-tenue">No hay nada nuevo que guardar.</p>'));
      }
      function revisar() {
        var tabla = leerTabla(area.value);
        if (tabla.length < 2) { res.innerHTML = '<p class="fin2-error">Pega la tabla con su fila de títulos y al menos una empresa.</p>'; return; }
        var m = cfg.mapear(tabla[0]);
        if (m.faltan.length) { res.innerHTML = '<p class="fin2-error">No encuentro en la primera fila: <b>' + m.faltan.map(function (k) { return cfg.columnas.filter(function (c) { return c[0] === k; })[0][1]; }).join(', ') + '</b>. Revisa los títulos o baja la plantilla.</p>'; return; }
        filas = tabla.slice(1).map(function (f) { var o = {}; Object.keys(m.mapa).forEach(function (k) { o[k] = String(f[m.mapa[k]] || '').trim(); }); return o; });
        var b = el.querySelector('.js-cc-revisar'); b.disabled = true;
        res.innerHTML = '<p class="cr2-tenue">Revisando ' + filas.length + ' filas…</p>';
        conBoveda(cfg.accion, { filas: filas }).then(function (r) {
          b.disabled = false;
          if (!r || !r.ok) { res.innerHTML = '<p class="fin2-error">' + txt((r && r.message) || 'No se pudo revisar.') + '</p>'; return; }
          mostrar(r.data, false);
        });
      }
      el.addEventListener('click', function (ev) {
        if (ev.target.closest('.js-cr-cerrar')) return cerrar();
        if (ev.target.closest('.js-cc-plantilla')) return plantilla(cfg);
        if (ev.target.closest('.js-cc-revisar')) return revisar();
        var b = ev.target.closest('.js-cc-confirmar');
        if (b && filas) {
          b.disabled = true;
          conBoveda(cfg.accion, { filas: filas, confirmar: true }).then(function (r) {
            if (!r || !r.ok) { b.disabled = false; aviso((r && r.message) || 'No se pudo guardar.', 'alerta'); return; }
            area.value = ''; filas = null;
            mostrar(r.data, true);
            aviso('Claves cargadas: ' + r.data.conteo.nuevas + ' nuevas y ' + r.data.conteo.actualizadas + ' actualizadas.', 'exito');
            cfg.listo();
          });
        }
      });
      el.querySelector('.js-cc-archivo').addEventListener('change', function (ev) {
        var f = ev.target.files && ev.target.files[0]; if (!f) return;
        var lector = new FileReader();
        lector.onload = function () { area.value = String(lector.result || ''); ev.target.value = ''; revisar(); };
        lector.readAsText(f, 'utf-8');
      });
    });
  }

  // --- Eventos (uno por contenedor) ---------------------------------------------------------------
  function buscar(id) { return ((d_ && d_.cuentas) || []).filter(function (c) { return c.id === id; })[0]; }
  function repintarLista() { var l = raiz_ && raiz_.querySelector('.js-cr-lista'); if (l) l.innerHTML = listaCuentas(); }
  function enlazarEn(el) {
    if (!el || el.dataset.crEnlazado) return;
    el.dataset.crEnlazado = '1';
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b || !el.contains(b)) return;
      var id = b.dataset.id, c = id ? buscar(id) : null;
      if (b.classList.contains('js-cr-ver') && c) verClave(c);
      else if (b.classList.contains('js-cr-copiar') && c) copiar(c.usuario, 'Usuario');
      else if (b.classList.contains('js-cr-editar') && c) abrirFormulario(c);
      else if (b.classList.contains('js-cr-retirar') && c) retirar(c);
      else if (b.classList.contains('js-cr-nueva')) abrirAgregar(b.dataset.emp || emp_, { cat: b.dataset.cat, plataforma: b.dataset.plat });
      else if (b.classList.contains('js-cr-ordenar')) abrirOrdenar();
      else if (b.classList.contains('js-cr-emp')) { emp_ = b.dataset.emp; pintar(); }
      else if (b.classList.contains('js-cr-mas-gde')) { topeGde_ = 9999; repintarLista(); }
      else if (b.classList.contains('js-cr-detalle')) { var det = b.closest('.cr2-cta').querySelector('.cr2-cta__d'); det.hidden = !det.hidden; b.setAttribute('aria-expanded', String(!det.hidden)); }
      else if (b.classList.contains('js-cr-abrir-boveda')) abrirBoveda().then(function (ok) { if (ok) aviso('Bóveda abierta.', 'exito'); });
      else if (b.classList.contains('js-cr-cerrar-boveda')) cerrarBoveda();
      else if (b.classList.contains('js-cr-cat')) { cat_ = cat_ === b.dataset.cat ? '' : b.dataset.cat || ''; pintar(); }
      else if (b.closest('.js-cr-vista') && b.dataset.id) { vista_ = b.dataset.id; if (vista_ === 'equipo') eq_ = null; pintar(); }
      else if (b.classList.contains('js-ce-ver')) verClaveEquipo(persona(b.dataset.cuenta));
      else if (b.classList.contains('js-ce-asignar')) asignarClave(persona(b.dataset.cuenta));
      else if (b.classList.contains('js-ce-correo')) usarCorreo();
      else if (b.classList.contains('js-ce-enviar')) enviarAccesos();
      else if (b.classList.contains('js-ce-copiar')) copiar(persona(b.dataset.cuenta).usuario, 'Usuario');
      else if (b.classList.contains('js-cr-reintentar-bit')) cargarBitacora();
      else if (b.classList.contains('js-cc-ver')) { var fv = filaPorId(b.dataset.id); if (fv) verClaveCliente(fv); }
      else if (b.classList.contains('js-cc-copiar')) { var fc = filaPorId(b.dataset.id); if (fc) copiar(fc.usuario, 'Usuario'); }
      else if (b.classList.contains('js-cc-editar')) formCliente(b.dataset.cliente, b.dataset.tipo);
      else if (b.classList.contains('js-cc-nueva')) { if (cli_ && !cli_.error) formCliente(null); }
      else if (b.classList.contains('js-cc-importar')) cargarDesdeExcel(CARGA_CC);
      else if (b.classList.contains('js-cr-importar-gde')) cargarDesdeExcel(CARGA_GDE);
      else if (b.classList.contains('js-cc-filtro')) { cliFiltro_ = b.dataset.f; cliTope_ = 60; pintarClientes(); }
      else if (b.classList.contains('js-cc-mutual')) { cliMutual_ = cliMutual_ === b.dataset.m ? '' : b.dataset.m; cliTope_ = 60; pintarClientes(); }
      else if (b.classList.contains('js-cc-mas')) { cliTope_ += 100; repintarTabla(); }
      else if (b.classList.contains('js-cr-nueva-cat')) formCategoria(null);
      else if (b.classList.contains('js-cr-editar-cat')) formCategoria(categoria(b.dataset.cat));
      else if (b.classList.contains('js-cr-dar')) {
        var sel = b.parentNode.querySelector('.js-cr-persona');
        if (!sel.value) { aviso('Elige a quién darle acceso.', 'alerta'); return; }
        conBoveda('credDarAcceso', { categoria_id: b.dataset.cat, cuenta_id: sel.value }).then(function (r) {
          if (!r || !r.ok) { if (!r || !r.cancelado) aviso((r && r.message) || 'No se pudo.', 'alerta'); return; }
          aviso('Acceso dado. Lo verá al volver a entrar a SIGSO.', 'exito'); recargarTodo();
        });
      } else if (b.classList.contains('js-cr-quitar')) {
        U.confirmar({ titulo: '¿Quitar el acceso a ' + b.dataset.nombre + '?', texto: 'Deja de ver «' + categoria(b.dataset.cat).nombre + '» en SIGSO y su bóveda se cierra. Si conocía claves, cámbialas en cada plataforma.', boton: 'Quitar acceso', peligro: true })
          .then(function (ok) {
            if (!ok) return;
            conBoveda('credQuitarAcceso', { categoria_id: b.dataset.cat, cuenta_id: b.dataset.cuenta }).then(function (r) {
              if (!r || !r.ok) { if (!r || !r.cancelado) aviso((r && r.message) || 'No se pudo.', 'alerta'); return; }
              aviso('Acceso quitado.', 'exito'); recargarTodo();
            });
          });
      }
    });
    el.addEventListener('input', function (ev) {
      if (ev.target.classList && ev.target.classList.contains('js-ce-buscar')) { eqBusca_ = ev.target.value; raiz_.querySelector('.js-ce-tabla').innerHTML = tablaEquipo(); return; }
      if (ev.target.classList && ev.target.classList.contains('js-cr-buscar')) { busca_ = ev.target.value; repintarLista(); return; }
      if (!ev.target.classList || !ev.target.classList.contains('js-cc-buscar')) return;
      cliBusca_ = ev.target.value; cliTope_ = 60; repintarTabla();
    });
    el.addEventListener('toggle', function (ev) { if (ev.target.classList && ev.target.classList.contains('cr2-retiradas')) verRetiradas_ = ev.target.open; }, true);
  }

  window.SigsoCredenciales = { elegirEmpresa: function (id) { emp_ = id || ''; cat_ = ''; busca_ = ''; vista_ = 'cuentas'; }, cargar: cargar, montar: montar, abrirBoveda: abrirBoveda };
})();
