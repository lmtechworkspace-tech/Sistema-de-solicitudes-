/**
 * finanzas-cargas-v2.js — Cargas y migración (2026-10-20; FIN-17, FIN-18, FIN-33 y FIN-45;
 * backend/logica/finanzasCargas.js).
 *
 * Primero se CARGA (staging): el libro entero, hoja por hoja, con sus
 * fórmulas y hojas ocultas, sin tocar nada. Cada fila queda con su huella:
 * subir el mismo archivo o una fila ya cargada en otro no duplica. Después
 * se PUBLICA hoja por hoja, viendo antes a dónde va cada una; cada fila
 * termina Publicada, con observación, Incidencia o Histórica, y se puede
 * preguntar «¿dónde quedó?» por cualquiera.
 *
 * Corrección v2 I07: CENTRO ÚNICO. El mismo cuadro recibe la cartola del BCI,
 * el Registro de Ventas del SII, una tabla de saldos iniciales y los libros
 * SIGECO / BANCOS; reconoce el tipo y usa su lector de siempre (no se
 * reescriben). Lo que no se puede leer se dice ANTES de prometer nada. Las
 * filas con problema se corrigen o se apartan aquí (el original no se toca) y
 * cada carga tiene su cuadro de control (cantidades e importes por hoja).
 */
(function () {
  'use strict';

  var U = UIv2;
  var x_ = null, cat_ = null;
  var est_ = { lotes: null, lote: '', hoja: '', estado: '', datos: null, cuentas: [] };
  // I12.2/I12.4: al cerrarse la bóveda, la pantalla olvida las cifras que tenía cargadas.
  document.addEventListener('sigso-fin-cerrada', function () { est_.lotes = null; est_.datos = null; est_.cuentas = []; });
  var TONO = { PENDIENTE: 'info', PUBLICADA: 'ok', PARCIAL: 'alerta', INCIDENCIA: 'critico', HISTORICA: 'neutro', REPETIDA: 'neutro', APARTADA: 'neutro' };
  function plata(n) { var v = Math.round(Number(n) || 0); return (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('es-CL'); }

  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function opciones(l, actual, vacio) { return (vacio !== undefined ? '<option value="">' + txt(vacio) + '</option>' : '') + l.map(function (o) { return '<option value="' + txt(o[0]) + '"' + (String(o[0]) === String(actual) ? ' selected' : '') + '>' + txt(o[1]) + '</option>'; }).join(''); }
  function sha256(buf) {
    return crypto.subtle.digest('SHA-256', buf).then(function (h) { return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); });
  }

  function ver(x, modo) {
    x_ = x; est_.modo = modo || 'cargas';
    var vista = est_.modo === 'migracion' ? 'migracion' : 'cargas';
    var t = x.turno();
    x.pagina(x.cab(vista) + U.esqueleto('tabla', 6));
    Promise.all([x.catalogo(), x.api('finanzasFuentes'), x.api('finanzasResumenBancos'), est_.modo === 'migracion' ? x.api('finanzasMejoras') : Promise.resolve(null),
      vista === 'cargas' ? x.api('finanzasFuentesEstado') : Promise.resolve(null)]).then(function (rs) {
      if (!x.vigente(t)) return;
      cat_ = rs[0];
      if (!rs[1] || !rs[1].ok) { if (rs[1] && !rs[1].boveda_cerrada) x.pagina(x.cab(vista) + U.card({ cuerpo: U.vacio({ accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>', icono: 'alerta', titulo: 'No se pudo cargar', texto: (rs[1] && rs[1].message) || '' }) })); return; }
      est_.lotes = rs[1].data; est_.cuentas = rs[2] && rs[2].ok ? rs[2].data.cuentas : [];
      est_.mejoras = rs[3] && rs[3].ok ? rs[3].data.mejoras : null;
      est_.fuentes = rs[4] && rs[4].ok ? rs[4].data : null;
      pintar(vista);
    });
  }
  function pintar(vista) {
    var L = est_.lotes;
    // v6: primero hasta dónde está cada fuente y los robots (lo de todos los meses); después subir un archivo a mano.
    x_.pagina(x_.cab(vista) + '<div class="fin2-cargas">' +
      (vista === 'cargas' ? fuentesHtml() + '<div class="fin2-robots">' + robotHtml('bci') + robotHtml('sii') + '</div>' : '') +
      U.card({ titulo: 'Subir un archivo', icono: 'subir', cuerpo:
        '<div data-cap="MIGRAR|REGISTRAR|FONDOS"><label class="fin2-soltar js-fca-soltar" tabindex="0"><input type="file" class="js-fca-archivo" accept=".xlsx,.xlsm,.csv,.gz,.txt" hidden>' + U.ico('subir', 26) +
          '<b>Arrastra aquí el archivo</b><span>SIGSO reconoce qué es y te muestra qué hará antes de guardar nada. Se lee en tu navegador (con fórmulas y hojas ocultas); al servidor viaja cifrado.</span></label>' +
        '<table class="fin2-tabla fin2-tabla--chica fin2-cargas__tipos"><thead><tr><th>Qué subes</th><th>Cómo lo reconoce</th><th>Dónde queda</th></tr></thead><tbody>' +
          '<tr><td>Cartola del BCI (.xlsx)</td><td>Formato de cartola con saldos</td><td>Libro del banco: se une con lo anotado; lo demás queda «falta anotar»</td></tr>' +
          '<tr><td>Historial de pagos de cuentas del BCI (.xlsx)</td><td>Fecha, servicio o empresa, identificador y monto</td><td>Planilla: cada «pago cuentas vía internet» con su cliente y su OBS (sugerencia)</td></tr>' +
          '<tr><td>Transferencias recibidas del BCI (.xlsx)</td><td>Fecha, nombre y RUT de quien transfiere, y monto</td><td>Planilla: cada abono con su cliente por RUT (sugerencia)</td></tr>' +
          '<tr><td>Registro de Ventas del SII (.csv, .gz)</td><td>Columnas «Tipo Doc» y «Folio»</td><td>Facturas (Cobranza)</td></tr>' +
          '<tr><td>Saldos iniciales de fondos (.xlsx)</td><td>Cliente/RUT, fecha de corte, monto y fuente</td><td>Saldos propuestos (Fondos)</td></tr>' +
          '<tr><td>Planilla SIGECO o Excel BANCOS (.xlsx)</td><td>Sus hojas conocidas</td><td>Revisión por hoja antes de publicar</td></tr>' +
          '<tr><td>Detalle del banco</td><td>—</td><td>Se sube en <button type="button" class="sx2-enlace js-fca-ir" data-vista="bancos">Configuración › Cuentas del banco</button> (hay que elegir la cuenta)</td></tr>' +
          '<tr><td>Filas sueltas de Excel</td><td>—</td><td><button type="button" class="sx2-enlace js-fca-ir" data-vista="planilla">Planilla · Ctrl+V o «Pegar desde Excel»</button></td></tr>' +
          '<tr><td>Cartola de Santander</td><td colspan="2"><b>Aún no se puede leer:</b> falta una cartola real para construir y probar su lector. Mientras tanto, los movimientos de Santander anotados en el Excel BANCOS entran como borradores con su origen.</td></tr>' +
        '</tbody></table>' +
        '<div class="js-fca-progreso" aria-live="polite"></div></div>' }) +
      U.card({ titulo: 'Archivos cargados', icono: 'carpeta', sub: L.lotes.length + ' archivo(s)', sinRelleno: true, cuerpo: L.lotes.length ? '<div class="fin2-tabla-envoltura"><table class="fin2-tabla"><thead><tr><th>Archivo</th><th>Tipo</th><th>Cargado</th><th>Hojas</th><th>Estado de las filas</th><th></th></tr></thead><tbody>' + L.lotes.map(function (l) {
        var tot = {}; l.hojas.forEach(function (h) { Object.keys(h.por_estado).forEach(function (k) { tot[k] = (tot[k] || 0) + h.por_estado[k]; }); });
        return '<tr><td><b>' + txt(l.nombre) + '</b></td><td>' + txt(l.tipo) + '</td><td class="fin2-num">' + txt(String(l.creado_en || '').slice(0, 16).replace('T', ' ')) + '<br><small class="fin2-ayuda">' + txt(l.creado_por) + '</small></td><td>' + l.hojas.length + '</td>' +
          '<td>' + Object.keys(tot).map(function (k) { return U.badge(L.estados[k] + ' ' + tot[k], TONO[k]); }).join(' ') + '</td><td>' + U.boton({ texto: 'Abrir', sm: true, clase: 'js-fca-lote', datos: { id: l.id } }) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : U.vacio({ icono: 'carpeta', texto: 'Todavía no se carga ninguna planilla.' }) }) +
      (est_.mejoras ? U.card({ titulo: 'Pedidos de mejora (hoja MEJORAS)', icono: 'bombilla', sub: 'y qué los atiende', cuerpo: est_.mejoras.length ? '<ul class="fin2-lista-saldos">' + est_.mejoras.map(function (m) {
        return '<li><span>' + txt(m.idea || '') + '<small>' + txt([m.fecha, m.quien, m.hoja, m.estado, m.comentario].filter(Boolean).join(' · ')) + '</small></span><span class="fin2-ayuda">' + txt(m.funcionalidad || 'Sin funcionalidad asociada todavía') + '</span></li>';
      }).join('') + '</ul>' : '<p class="fin2-ayuda">Se llena al publicar la hoja MEJORAS de la planilla SIGECO.</p>' }) : '') +
    '</div>');
    x_.aplicarCapacidades(x_.raiz());
    if (vista === 'cargas') ['bci', 'sii'].forEach(function (k) { robotGeneral(k); notaRango(k); robotAlAbrir(k); robotFalta(k); cargarGuardados(k); });
  }

  // ---- robots de la oficina: cartolas del BCI y ventas del SII (03-11 y 09-11-2026; varios meses 12-11-2026) ----------
  // Un mismo componente para los dos: rango «Desde · Hasta» (hasta 12 meses con UNA sola entrada al banco o al SII), avance
  // mes a mes mientras trabaja, cada archivo se puede revisar apenas llega, y «Revisar todo» revisa los archivos uno tras
  // otro con su lector de siempre e importa de una vez solo los que están listos (cuadran, son nuevos y se sabe de quién son).
  // Lo demás se revisa a mano, como siempre. Lo traído queda guardado en la bóveda hasta importarlo (E1, 09-12-2026): se puede
  // dejar trabajando e irse, y si nadie lo importa aparece al volver («Quedaron sin importar») y en El mes › Para revisar.
  // backend/logica/finanzasRobotBci.js, finanzasRobotSii.js y controlInternoRobot.js.
  var MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function mesAnterior() { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function mesMas(p, n) { var a = Number(p.slice(0, 4)), m = Number(p.slice(5, 7)) - 1 + n; a += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return a + '-' + ('0' + (m + 1)).slice(-2); }
  function nombreMes(p) { return MESES_C[Number(String(p).slice(5, 7)) - 1] + ' ' + String(p).slice(2, 4); }
  function listaMeses(d, h) { var l = []; for (var p = d; p <= (h || d) && l.length < 60; p = mesMas(p, 1)) l.push(p); return l; }
  function fechaCl(f) { return String(f || '').split('-').reverse().join('-'); }
  function leerLS(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
  function guardarLS(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } }
  // RUT de empresa (cuerpo de 50 millones o más): el BCI Pyme suele pedir el de la persona que entra (caso real 03-11-2026).
  function rutEmpresa(rut) { var s = String(rut || '').replace(/[^0-9kK]/g, ''); return s.length >= 8 && Number(s.slice(0, -1)) >= 50000000; }
  function aBytes(b64) { var bin = atob(b64), bytes = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k); return bytes; }
  function textoCsv(bytes) { var t = new TextDecoder('utf-8').decode(bytes); if (t.indexOf('�') !== -1) t = new TextDecoder('windows-1252').decode(bytes); return t; }

  var ROBOTS = {
    bci: {
      api: 'finanzasRobotBci', titulo: 'Traer del BCI', sub: 'cartolas · robot de la oficina', boton: 'Traer cartolas', sitio: 'al banco',
      ayuda: 'El PC de la oficina entra <b>una sola vez</b> al Banco en Línea Pyme, va a <b>Cuentas › Cartola Histórica</b> y baja el Excel de cada cartola de los meses que elijas (y la primera del mes siguiente, que trae los últimos días). Solo entra a Cuentas: nunca a transferir ni a pagar.',
      empresa: { ls: 'sigso.fin.bci.empresa', defecto: '78.194.394-0', titulo: 'Si quien entra al banco tiene varias empresas, el BCI pregunta con cuál («Convenios Relacionados al Usuario»): el robot entra con esta.' },
      clave: '<div class="fin2-robot__fila"><label class="fin2-campo fin2-campo--fila"><span>RUT con que se entra</span><input class="fin2-input fin2-input--sm js-rb-rut js-fcr-rut" autocomplete="off" placeholder="12.345.678-9" title="El mismo RUT que se escribe al entrar a mano al Banco en Línea Pyme"><small class="fin2-ayuda js-fcr-rut-aviso" hidden>Parece RUT de empresa: el BCI Pyme suele pedir el de la persona que entra.</small></label>' +
        '<label class="fin2-campo fin2-campo--fila"><span>Clave</span><input type="password" class="fin2-input fin2-input--sm js-rb-clave" autocomplete="off"></label></div>' +
        '<p class="fin2-ayuda">La clave no se guarda: viaja al PC de la oficina, se escribe en el banco y se borra. Se intenta <b>una sola vez</b> (el BCI bloquea la clave tras varios intentos), aunque pidas varios meses. Usa el <b>mismo RUT y la misma clave con que se entra a mano</b> (no la de la tarjeta de coordenadas ni la del celular). Si algo no quedó bien escrito, el robot se detiene <b>antes</b> de apretar «Ingresar».</p>',
      resumenClave: 'Entrar con la clave desde aquí (si no, alguien entra a mano en el PC de la oficina)',
      asistido: 'En el PC de la oficina se abrió el banco: entra con el RUT y la clave de siempre; el robot sigue solo.',
      tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      // 10-12-2026: además de las cartolas, «Transferencias BCI …» y «Pagos de cuentas BCI …» (sin N°: dicen quién pagó).
      etiqueta: function (a) { return a.numero ? 'Cartola N° ' + a.numero : String(a.nombre || '').replace(/\.xlsx?$/i, ''); },
      detalle: function (a) { return a.numero ? 'del ' + fechaCl(a.fecha) : 'dice quién pagó o a quién se pagó'; },
      mesDe: function (a) { return a.fecha ? String(a.fecha).slice(0, 7) : a.periodo || (/(\d{4}-\d{2})/.exec(String(a.nombre || '')) || ['', ''])[1]; },
      ayudaDetencion: function (res) {
        return res.estado === 'CLAVE_INVALIDA'
          ? '<div class="fin2-ayuda fin2-p"><b>Qué revisar antes de volver a probar</b> (cada intento fallido acerca el bloqueo de la clave):<ol style="margin:4px 0 0 18px;padding:0">' +
            '<li>Entra <b>una vez a mano</b> al banco con ese RUT y esa clave. Si entra bien, el contador de intentos fallidos normalmente vuelve a cero.</li>' +
            '<li>El RUT tiene que ser el <b>mismo que se escribe al entrar a mano</b> (el de la persona que entra, que no siempre es el de la empresa).</li>' +
            '<li>La clave es la del <b>Banco en Línea</b>, no la de la tarjeta de coordenadas ni la del celular.</li>' +
            '<li>Prueba <b>sin clave</b>: el robot abre el banco y alguien entra a mano en el PC de la oficina.</li></ol></div>'
          : res.estado === 'NO_INGRESADO' ? '<p class="fin2-ayuda fin2-p">No se gastó ningún intento del banco. Envía «Para ajustar el robot» (abajo) para corregir el formulario.</p>' : '';
      }
    },
    sii: {
      api: 'finanzasRobotSii', titulo: 'Traer del SII', sub: 'ventas · robot de la oficina', boton: 'Traer ventas', sitio: 'al SII',
      ayuda: 'El PC de la oficina entra <b>una sola vez</b> al SII con el <b>RUT de la empresa</b>, abre el <b>Registro de Compras y Ventas</b> y, mes por mes, consulta, abre <b>VENTA</b> y aprieta <b>Descargar Detalles</b> (cada factura y nota de crédito con su cliente). Solo lee: nunca agrega documentos ni toca la propuesta F29.',
      empresa: { ls: 'sigso.fin.sii.empresa', defecto: '', titulo: 'El RUT con que se entra al SII (el de la empresa). En el Registro de Compras y Ventas el robot elige esta empresa.' },
      clave: '<div class="fin2-robot__fila"><label class="fin2-campo fin2-campo--fila"><span>Clave Tributaria</span><input type="password" class="fin2-input fin2-input--sm js-rb-clave" autocomplete="off"></label></div>' +
        '<p class="fin2-ayuda">La clave no se guarda: viaja al PC de la oficina, se escribe en el SII y se borra. Se intenta <b>una sola vez</b> (tras varios intentos el SII pide verificar un correo), aunque pidas varios meses. Si algo no quedó bien escrito, el robot se detiene <b>antes</b> de apretar «Ingresar».</p>',
      resumenClave: 'Entrar con la Clave Tributaria desde aquí (si no, alguien entra a mano en el PC de la oficina)',
      asistido: 'En el PC de la oficina se abrió el SII: entra con el RUT y la Clave Tributaria de la empresa; el robot sigue solo.',
      tipo: 'text/csv',
      etiqueta: function (a) { return 'Ventas de ' + nombreMes(a.periodo); }, detalle: function (a) { return 'empresa ' + (a.rut || ''); }, mesDe: function (a) { return a.periodo; },
      ayudaDetencion: function (res) {
        return res.estado === 'CLAVE_INVALIDA' ? '<p class="fin2-ayuda fin2-p">Revisa que sea el <b>RUT de la empresa</b> y su <b>Clave Tributaria</b>. Antes de volver a probar, entra una vez a mano: tras varios intentos fallidos el SII pide verificar un correo. También puedes probar <b>sin clave</b> y entrar tú en el PC de la oficina.</p>'
          : res.estado === 'NO_INGRESADO' ? '<p class="fin2-ayuda fin2-p">No se gastó ningún intento del SII. Envía «Para ajustar el robot» (abajo) para corregir el formulario.</p>'
          : res.estado === 'DIFERIDA' ? '<p class="fin2-ayuda fin2-p">En el SII: Registro de Compras y Ventas › pestaña <b>Descargas Diferidas</b>. Cuando esté lista, bájala y arrástrala al cuadro «Subir un archivo».</p>' : '';
      }
    }
  };
  var rb_ = { bci: { trabajo: '', vuelta: 0, archivos: [], g: null, lote: null, guardados: [] }, sii: { trabajo: '', vuelta: 0, archivos: [], g: null, lote: null, guardados: [] } };
  function caja(k) { var r = x_.raiz(); return r && r.querySelector('.fin2-robot[data-robot="' + k + '"]'); }

  // ---- v6: hasta dónde está cada fuente, por empresa ------------------------------------------------------------
  // El RUT con que se pidió cada empresa se recuerda en este navegador (sin claves): así el botón de la fila deja el
  // robot listo con la empresa correcta. La clave se sigue escribiendo en el momento (o alguien entra a mano en el PC).
  var LS_RUTS = 'sigso.fin.ruts.empresa';
  function rutsRecordados() { try { return JSON.parse(localStorage.getItem(LS_RUTS) || '{}') || {}; } catch (e) { return {}; } }
  function recordarRut(k, empresa, rut) { if (!empresa || !rut) return; var m = rutsRecordados(); m[k + '|' + empresa] = rut; try { localStorage.setItem(LS_RUTS, JSON.stringify(m)); } catch (e) { /* sin storage */ } }
  function fuentesHtml() {
    var F = est_.fuentes; if (!F || !F.empresas || !F.empresas.length) return '';
    var pill = function (tono, t) { return U.badge(t, tono); };
    var filas = F.empresas.map(function (e) {
      var banco = e.cuentas.length ? e.cuentas.map(function (c) {
        return '<div>' + txt(c.banco + ' ···' + c.ultimos4) + ' ' + (c.al_dia ? pill('ok', 'al día') : c.hasta ? pill('alerta', 'falta desde ' + nombreMes(c.desde)) : pill('neutro', 'sin cartolas')) +
          (c.huecos && c.huecos.length ? ' ' + pill('critico', 'sin cartola: ' + c.huecos.map(nombreMes).join(', ')) : '') + '</div>';
      }).join('') : '<span class="fin2-ayuda">Sin cuenta cargada</span>';
      var ventas = e.ventas.hasta ? (e.ventas.al_dia ? pill('ok', 'hasta ' + nombreMes(e.ventas.hasta)) : pill('alerta', 'falta desde ' + nombreMes(e.ventas.desde))) : '<span class="fin2-ayuda">Nunca traídas</span>';
      var cot = !e.ventas.hasta ? '—' : !e.cotejo ? pill('neutro', nombreMes(e.ventas.hasta) + ' sin comprobar') : e.cotejo.cuadra ? pill('ok', nombreMes(e.ventas.hasta) + ' cuadra') : pill('critico', nombreMes(e.ventas.hasta) + ' no cuadra');
      var bciAtrasada = e.cuentas.some(function (c) { return c.bci && !c.al_dia; });
      var acc = (bciAtrasada ? U.boton({ texto: 'Traer cartolas', sm: true, variante: 'secundario', clase: 'js-fcf-traer', datos: { k: 'bci', e: e.empresa, cap: 'REGISTRAR' } }) : '') +
        (!e.ventas.al_dia ? U.boton({ texto: 'Traer ventas', sm: true, variante: 'secundario', clase: 'js-fcf-traer', datos: { k: 'sii', e: e.empresa, cap: 'REGISTRAR' } }) : '') +
        (e.ventas.hasta && (!e.cotejo || !e.cotejo.cuadra) ? U.boton({ texto: 'Cuadrar', sm: true, variante: 'fantasma', clase: 'js-fca-ir', datos: { vista: 'sii' } }) : '');
      return '<tr><td><b>' + txt(e.empresa) + '</b></td><td>' + banco + '</td><td>' + ventas + '</td><td>' + cot + '</td><td><div class="fin2-acciones-min" style="justify-content:flex-end">' + acc + '</div></td></tr>';
    }).join('');
    return U.card({ titulo: 'Hasta dónde está cada fuente', icono: 'calendario', sub: 'al día = llega a ' + nombreMes(F.mes_pasado), cuerpo:
      '<div class="fin6-fuentes-env"><table class="fin6-fuentes-tab"><thead><tr><th>Empresa</th><th>Banco</th><th>Ventas del SII</th><th>Cuadra con el SII</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<p class="fin2-ayuda">El botón de cada fila deja listo el robot de abajo con esa empresa y lo que le falta. El robot trabaja de a un pedido: pide una empresa, espera que termine y sigue con la siguiente.</p>' });
  }
  function traerDeEmpresa(k, empresa) {
    var c = caja(k); if (!c) return;
    var rut = rutsRecordados()[k + '|' + empresa];
    var campo = c.querySelector('.js-rb-empresa');
    if (rut && campo) campo.value = rut;
    robotFalta(k);
    c.scrollIntoView({ block: 'center', behavior: 'smooth' });
    c.classList.remove('fin5-resalta'); void c.offsetWidth; c.classList.add('fin5-resalta');
    if (!rut && campo) { campo.focus(); x_.aviso('Escribe el RUT de ' + empresa + ' en el robot ' + (k === 'bci' ? 'del BCI' : 'del SII') + ' y toca «Traer lo que falta». SIGSO lo recordará para la próxima vez.', 'info'); }
  }

  function robotHtml(k) {
    var R = ROBOTS[k], ant = mesAnterior();
    return U.card({ titulo: R.titulo, icono: 'descargar', sub: R.sub, clase: 'fin2-robot-card', cuerpo: '<div class="fin2-robot" data-cap="REGISTRAR" data-robot="' + k + '">' +
      '<div class="fin2-robot__cab"><p class="fin2-ayuda">' + R.ayuda + '</p><span class="js-rb-general" aria-live="polite"></span></div>' +
      '<div class="fin2-robot__pedido">' +
        '<div class="fin2-robot__falta js-rb-falta" aria-live="polite" hidden></div>' +
        '<div class="fin2-robot__fila">' +
          '<label class="fin2-campo fin2-campo--fila"><span>Desde</span><input type="month" class="fin2-input fin2-input--sm js-rb-desde" value="' + ant + '" max="' + ant.slice(0, 4) + '-12"></label>' +
          '<label class="fin2-campo fin2-campo--fila"><span>Hasta</span><input type="month" class="fin2-input fin2-input--sm js-rb-hasta" value="' + ant + '"></label>' +
          '<label class="fin2-campo fin2-campo--fila"><span>RUT de la empresa</span><input class="fin2-input fin2-input--sm js-rb-empresa" autocomplete="off" placeholder="76.123.456-7" value="' + txt(leerLS(R.empresa.ls, R.empresa.defecto)) + '" title="' + txt(R.empresa.titulo) + '"></label>' +
          U.boton({ texto: R.boton, icono: 'descargar', variante: 'primario', sm: true, clase: 'js-rb-ir' }) +
        '</div>' +
        '<div class="fin2-robot__atajos"><span class="fin2-ayuda">Atajos:</span>' +
          [['1', 'Mes pasado'], ['3', 'Últimos 3'], ['6', 'Últimos 6'], ['12', 'Últimos 12'], ['anio', 'Este año']].map(function (o) { return '<button type="button" class="sx2-chip js-rb-atajo" data-n="' + o[0] + '">' + txt(o[1]) + '</button>'; }).join('') +
          '<span class="fin2-ayuda js-rb-nota" aria-live="polite"></span></div>' +
      '</div>' +
      '<details class="fin2-robot__clave"><summary>' + txt(R.resumenClave) + '</summary>' + R.clave + '</details>' +
      '<div class="js-rb-guardados" aria-live="polite"></div><div class="js-rb-estado" aria-live="polite"></div><div class="js-rb-lote"></div></div>' });
  }

  /** ¿Hay PC? ¿Sabe de varios meses? ¿Está ocupado con el otro robot? */
  function robotGeneral(k) {
    var c = caja(k), s = c && c.querySelector('.js-rb-general'); if (!s) return;
    x_.api(ROBOTS[k].api + 'General', {}).then(function (r) {
      if (!r || !r.ok || !c.isConnected) { s.textContent = ''; return; }
      var g = rb_[k].g = r.data;
      s.innerHTML = g.conectado ? U.badge(g.ocupado && g.ocupado_en ? 'PC ocupado: ' + g.ocupado_en : 'PC de la oficina conectado', g.ocupado ? 'alerta' : 'ok')
        : g.conectado_antiguo ? U.badge('El programa del PC está desactualizado', 'alerta') : U.badge('PC de la oficina sin conexión', 'neutro');
      notaRango(k);
    });
  }
  /**
   * «Traer lo que falta» (12-11-2026; finanzasRobotFalta.js): SIGSO mira lo último que se importó y propone desde ahí hasta
   * el mes pasado (como mucho 12 meses). Un clic llena «Desde · Hasta» y hace el pedido.
   */
  function robotFalta(k) {
    var c = caja(k), el = c && c.querySelector('.js-rb-falta'); if (!el) return;
    var rut = c.querySelector('.js-rb-empresa').value.trim();
    x_.api('finanzasRobotFalta', { tipo: k === 'sii' ? 'SII' : 'BCI', rut: rut }).then(function (r) {
      if (!c.isConnected) return;
      if (!r || !r.ok) { el.hidden = true; return; }
      var f = rb_[k].falta = r.data;
      // v6: la empresa que SIGSO reconoció con este RUT queda recordada para el botón de su fila.
      var emp = f.empresa || (f.cuentas && f.cuentas.length && f.cuentas.every(function (q) { return q.empresa === f.cuentas[0].empresa; }) ? f.cuentas[0].empresa : '');
      if (rut && emp) recordarRut(k, emp, rut);
      var ultimo = f.ultimo ? (k === 'bci' ? 'la última cartola importada es del ' + fechaCl(f.ultimo) : 'las últimas ventas importadas son de ' + nombreMes(f.ultimo)) : '';
      el.hidden = false;
      el.className = 'fin2-robot__falta js-rb-falta fin2-robot__falta--' + (f.al_dia ? 'ok' : f.sin_historial ? 'neutro' : 'falta');
      if (f.al_dia) { el.innerHTML = U.ico('check', 16) + '<span><b>Al día</b> hasta ' + txt(nombreMes(f.hasta)) + ': ' + txt(ultimo) + '.</span>'; return; }
      if (f.sin_historial) { el.innerHTML = U.ico('info', 16) + '<span>' + txt(f.motivo || 'Todavía no hay nada importado: elige el rango a mano.') + '</span>'; return; }
      var n = Bmeses(f.desde, f.hasta);
      el.innerHTML = U.ico('alerta', 16) + '<span><b>Falta traer ' + txt(n === 1 ? nombreMes(f.desde) : nombreMes(f.desde) + ' a ' + nombreMes(f.hasta)) + '</b> (' + n + (n === 1 ? ' mes' : ' meses') + ')' +
        (ultimo ? ' · ' + txt(ultimo) : '') + (f.huecos && f.huecos.length ? ' · <b>sin cartola en medio: ' + txt(f.huecos.map(nombreMes).join(', ')) + '</b> (lo que ya está no se duplica)' : '') +
        (f.recortado ? ' · en total faltan ' + f.faltan_meses + ' meses: primero estos 12, después el resto' : '') + '.</span>' +
        U.boton({ texto: 'Traer lo que falta', icono: 'descargar', variante: 'primario', sm: true, clase: 'js-rb-falta-ir' });
    });
  }
  function Bmeses(d, h) { return listaMeses(d, h).length; }
  function traerFalta(k) {
    var c = caja(k), f = rb_[k].falta; if (!f || !f.desde) return;
    c.querySelector('.js-rb-desde').value = f.desde; c.querySelector('.js-rb-hasta').value = f.hasta;
    c.querySelectorAll('.js-rb-atajo').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    notaRango(k);
    robotIniciar(k);
  }
  function rango(k) {
    var c = caja(k), d = c.querySelector('.js-rb-desde').value, h = c.querySelector('.js-rb-hasta').value || d;
    return { desde: d, hasta: h, n: /^\d{4}-\d{2}$/.test(d) && /^\d{4}-\d{2}$/.test(h) && h >= d ? listaMeses(d, h).length : 0 };
  }
  function notaRango(k) {
    var c = caja(k), n = c && c.querySelector('.js-rb-nota'); if (!n) return;
    var r = rango(k), g = rb_[k].g || {}, max = g.meses_max || 12;
    n.className = 'fin2-ayuda js-rb-nota';
    if (!r.n) { n.textContent = '«Hasta» no puede ser antes de «Desde».'; n.classList.add('fin2-robot__nota--mal'); return; }
    if (r.n > max) { n.textContent = max === 1 ? (g.conectado === false ? 'El robot del PC de la oficina no está conectado: enciende el programa en ese PC y vuelve a abrir esta pantalla.' : 'El programa del PC todavía no sabe traer varios meses (se actualiza solo en unos minutos): pide un mes.') : 'Hasta ' + max + ' meses por pedido (elegiste ' + r.n + ').'; n.classList.add('fin2-robot__nota--mal'); return; }
    n.textContent = r.n === 1 ? nombreMes(r.desde) + ' · un mes' : r.n + ' meses (' + nombreMes(r.desde) + ' a ' + nombreMes(r.hasta) + ') · una sola entrada ' + ROBOTS[k].sitio;
  }
  function atajo(k, n) {
    var c = caja(k), ant = mesAnterior(), d = n === 'anio' ? new Date().getFullYear() + '-01' : mesMas(ant, 1 - Number(n));
    if (n === 'anio' && d > ant) d = ant; // en enero «este año» aún no tiene un mes cerrado: el mes pasado
    c.querySelector('.js-rb-desde').value = d; c.querySelector('.js-rb-hasta').value = ant;
    c.querySelectorAll('.js-rb-atajo').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.n === String(n) ? 'true' : 'false'); });
    notaRango(k);
  }

  /** Al abrir la pantalla: si hay un pedido de las últimas 12 horas, se retoma (en curso) o se muestra lo que trajo. */
  function robotAlAbrir(k) {
    var c = caja(k), S = rb_[k]; if (!c) return;
    var vuelta = S.vuelta;
    x_.api(ROBOTS[k].api + 'Ultimo', {}).then(function (r) {
      var t = r && r.ok && r.data.trabajo;
      if (!t || vuelta !== S.vuelta || !c.isConnected) return;
      S.trabajo = t.trabajo_id; S.vuelta++;
      pintarEstado(k, t);
      if (t.estado === 'EN_CURSO') { c.querySelector('.js-rb-ir').disabled = true; robotSeguir(k, S.vuelta); }
    });
  }
  function robotIniciar(k) {
    var R = ROBOTS[k], S = rb_[k], c = caja(k), est = c.querySelector('.js-rb-estado');
    var r = rango(k), max = (S.g && S.g.meses_max) || 12;
    var rut = c.querySelector('.js-rb-rut'), clave = c.querySelector('.js-rb-clave'), empresa = c.querySelector('.js-rb-empresa').value.trim();
    if (!r.n) { x_.aviso('Revisa el rango de meses: «Hasta» no puede ser antes de «Desde».', 'error'); return; }
    if (r.n > max) { x_.aviso(max === 1 ? (S.g && S.g.conectado === false ? 'El robot del PC de la oficina no está conectado: enciende el programa en ese PC.' : 'El programa del PC todavía no sabe traer varios meses: pide un mes.') : 'Hasta ' + max + ' meses por pedido.', 'error'); return; }
    if (k === 'sii' && clave.value && !empresa) { x_.aviso('Escribe el RUT de la empresa con que se entra al SII.', 'error'); return; }
    if (k === 'bci' && clave.value && rutEmpresa(rut.value) && !robotIniciar.confirmado) {
      U.confirmar({ titulo: 'Ese RUT parece de una empresa', boton: 'Sí, entrar con ese RUT',
        texto: 'El Banco en Línea Pyme normalmente pide el RUT de la persona que entra, no el de la empresa. Usa el mismo RUT que escribes al entrar a mano: cada intento fallido acerca el bloqueo de la clave.' })
        .then(function (si) { if (!si) return; robotIniciar.confirmado = true; try { robotIniciar(k); } finally { robotIniciar.confirmado = false; } });
      return;
    }
    var datos = { periodo: r.desde };
    if (r.hasta !== r.desde) datos.hasta = r.hasta;
    guardarLS(R.empresa.ls, empresa);
    if (k === 'bci') { if (empresa) datos.rut_empresa = empresa; if (clave.value) { datos.rut = rut.value; datos.clave = clave.value; } }
    else { if (empresa) datos.rut = empresa; if (clave.value) datos.clave = clave.value; }
    clave.value = '';
    c.querySelector('.js-rb-ir').disabled = true;
    c.querySelector('.js-rb-lote').innerHTML = ''; S.lote = null;
    est.innerHTML = '<p class="fin2-ayuda">Enviando el pedido al PC de la oficina…</p>';
    var antes = new Date(Date.now() - 60000).toISOString();
    x_.api(R.api + 'Iniciar', datos).then(function (q) {
      datos.clave = '';
      if (q && q.ok) { S.trabajo = q.data.trabajo_id; S.vuelta++; robotSeguir(k, S.vuelta); return; }
      // La respuesta no llegó (internet lento, servidor reiniciando): el pedido pudo quedar hecho igual. Se busca antes de
      // decir que falló, para no mandar un segundo pedido (y gastar otro intento de la clave) sin saberlo.
      if (q && q.transporte) { est.innerHTML = cinta('info', 'La respuesta del servidor no llegó. Revisando si el pedido quedó hecho…'); robotRetomar(k, antes, 0, q.message); return; }
      c.querySelector('.js-rb-ir').disabled = false; est.innerHTML = cinta('critico', txt((q && q.message) || 'No se pudo hacer el pedido.')); robotGeneral(k);
    });
  }
  function robotRetomar(k, antes, intento, mensaje) {
    var c = caja(k), S = rb_[k]; if (!c) return;
    x_.api(ROBOTS[k].api + 'Ultimo', {}).then(function (r) {
      if (!c.isConnected) return;
      var t = r && r.ok && r.data.trabajo;
      if (t && t.inicio >= antes) { S.trabajo = t.trabajo_id; S.vuelta++; robotSeguir(k, S.vuelta); return; }
      if (r && r.transporte && intento < 5) { setTimeout(function () { robotRetomar(k, antes, intento + 1, mensaje); }, 4000); return; }
      c.querySelector('.js-rb-ir').disabled = false;
      c.querySelector('.js-rb-estado').innerHTML = cinta('critico', txt(mensaje || 'No se pudo hacer el pedido.') + ' El pedido no alcanzó a llegar al robot: vuelve a tocar «' + txt(ROBOTS[k].boton) + '».');
      robotGeneral(k);
    });
  }
  function robotSeguir(k, vuelta, fallos) {
    var S = rb_[k]; if (vuelta !== S.vuelta) return;
    var c = caja(k); if (!c) return; // se salió de la pantalla: el robot sigue en el PC y lo traído queda guardado
    x_.api(ROBOTS[k].api + 'Estado', { trabajo_id: S.trabajo }).then(function (r) {
      if (vuelta !== S.vuelta || !c.isConnected) return;
      // Una consulta que no llegó no detiene al robot: se vuelve a preguntar (se rinde tras ~2 minutos seguidos).
      if (r && r.transporte && (fallos || 0) < 24) { setTimeout(function () { robotSeguir(k, vuelta, (fallos || 0) + 1); }, 5000); return; }
      if (!r || !r.ok) { c.querySelector('.js-rb-estado').innerHTML = cinta('critico', txt((r && r.message) || 'Se perdió el pedido.') + (r && r.transporte ? ' Lo que traiga el robot queda guardado hasta importarlo: vuelve a esta pantalla y aparecerá aquí.' : '')); c.querySelector('.js-rb-ir').disabled = false; return; }
      var e = r.data;
      pintarEstado(k, e);
      if (e.estado === 'EN_CURSO') { setTimeout(function () { robotSeguir(k, vuelta); }, 3000); return; }
      c.querySelector('.js-rb-ir').disabled = false;
      robotGeneral(k);
      var res = e.resultado || {};
      x_.aviso(ROBOTS[k].titulo + ': ' + (e.estado === 'LISTO' ? res.archivos.length + ' archivo(s) listos para revisar.' : 'el robot se detuvo.'), e.estado === 'LISTO' ? 'exito' : 'error');
    });
  }

  /** El estado de un pedido: avance (barra, paso y meses) mientras trabaja; al terminar, el resumen y los archivos. */
  function pintarEstado(k, e) {
    var R = ROBOTS[k], S = rb_[k], c = caja(k); if (!c) return;
    var est = c.querySelector('.js-rb-estado');
    var enCurso = e.estado === 'EN_CURSO', res = e.resultado || {}, av = e.avance || {};
    var archivos = (enCurso ? av.archivos : res.archivos) || [];
    var meses = (enCurso ? av.meses : res.meses) || [];
    var lista = listaMeses(e.periodo, e.hasta || e.periodo);
    S.archivos = archivos; S.trabajo = e.trabajo_id;
    pintarGuardados(k);
    var h = '';
    if (enCurso) {
      var m = /(\d+) de (\d+)/.exec(e.paso || '');
      var frac = m ? (Number(m[1]) - 1) / Number(m[2]) : meses.length / lista.length;
      var pct = Math.max(4, Math.min(97, Math.round(frac * 100)));
      h += '<div class="fin2-robot__avance"><div class="fin2-robot__barra" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div>' +
        '<p class="fin2-robot__paso"><span class="fin2-robot__latido" aria-hidden="true"></span><b>' + txt(e.paso || 'Trabajando…') + '</b></p>' +
        (e.asistido && /Esperando que alguien/.test(e.paso || '') ? '<p class="fin2-ayuda">' + txt(R.asistido) + '</p>' : '') +
        '<p class="fin2-ayuda">Puedes seguir trabajando en otra pantalla: el robot sigue en el PC de la oficina y lo que traiga queda guardado hasta que se importe.' + (archivos.length ? ' Lo que ya llegó se puede revisar ahora.' : '') + '</p></div>';
    } else if (e.estado !== 'LISTO') {
      if (res.estado === 'SIN_VENTAS' || res.estado === 'SIN_CARTOLAS') h += cinta('info', txt(res.mensaje || 'No hay datos de ese período.'));
      else {
        var d = res.diagnostico || {}, form = d.formulario || [], elem = d.elementos || [], rec = d.recorrido || [];
        var dg = elem.length || form.length || rec.length
          ? '<details class="fin2-p"><summary>Para ajustar el robot (dónde se detuvo)</summary><p class="fin2-ayuda">' + txt(d.url || '') + '</p>' +
            (form.length ? '<p class="fin2-ayuda"><b>Formulario</b> (sin lo escrito): ' + form.map(txt).join(' · ') + '</p>' : '') +
            (elem.length ? '<p class="fin2-ayuda">' + elem.map(txt).join(' · ') + '</p>' : '') +
            (rec.length ? '<p class="fin2-ayuda"><b>Recorrido</b> (páginas, pestañas y clics, sin montos):</p><ol class="fin2-ayuda" style="margin:0 0 0 18px;padding:0">' + rec.map(function (l) { return '<li>' + txt(l) + '</li>'; }).join('') + '</ol>' : '') + '</details>' : '';
        h += cinta('alerta', '<b>El robot se detuvo.</b> ' + txt(res.mensaje || '')) + R.ayudaDetencion(res) + dg;
      }
    } else {
      var malos = meses.filter(function (x) { return /FALLO|INCOMPLETO|NO_PEDIDO|DIFERIDA|SIN_DESCARGA|PAGINA|SIN_RESPUESTA|FORMATO|SIN_PERIODO/.test(x.estado); });
      h += cinta(malos.length ? 'alerta' : 'ok', '<b>' + archivos.length + (k === 'bci' ? ' cartola(s)' : ' registro(s) de ventas') + ' para revisar</b>' +
        (lista.length > 1 ? ' de ' + nombreMes(lista[0]) + ' a ' + nombreMes(lista[lista.length - 1]) : ' de ' + nombreMes(lista[0])) +
        (e.fin ? ' · terminó ' + txt(String(e.fin).slice(11, 16)) : '') + (malos.length ? ' · <b>' + malos.length + ' mes(es) con problema</b> (pasa el mouse sobre el mes)' : '') + '. Lo repetido no se duplica al importar.');
    }
    if (lista.length > 1 || meses.length) h += tiraMeses(k, lista, meses, archivos, enCurso);
    if (archivos.length) {
      h += '<div class="fin2-robot__archivos-cab"><b>' + (enCurso ? 'Ya llegaron ' : '') + archivos.length + ' archivo(s)</b>' +
        U.boton({ texto: 'Revisar todo', icono: 'check', variante: enCurso ? 'secundario' : 'primario', sm: true, clase: 'js-rb-todo', titulo: 'Revisa cada archivo con su lector de siempre e importa de una vez los que están listos' }) + '</div>' +
        '<ul class="fin2-robot__archivos">' + archivos.map(function (a, i) {
          return '<li><span class="fin2-robot__archivo-ico">' + U.ico(k === 'bci' ? 'dinero' : 'recibo', 16) + '</span><span class="fin2-robot__archivo-txt"><b>' + txt(R.etiqueta(a)) + '</b><small>' + txt(R.detalle(a)) + (a.kb ? ' · ' + a.kb + ' KB' : '') + '</small></span>' +
            U.boton({ texto: 'Revisar', sm: true, variante: 'fantasma', clase: 'js-rb-revisar', datos: { i: i } }) + '</li>';
        }).join('') + '</ul>';
    }
    est.innerHTML = h;
  }
  /** Una ficha por mes pedido: listo (con cuántos archivos), sin datos, con problema, trabajando o en espera. */
  function tiraMeses(k, lista, meses, archivos, enCurso) {
    var R = ROBOTS[k], primeroPend = true;
    return '<ol class="fin2-robot__meses">' + lista.map(function (p) {
      var m = meses.filter(function (x) { return x.periodo === p; })[0];
      var n = m && m.numeros && m.numeros.length ? m.numeros.length : archivos.filter(function (a) { return R.mesDe(a) === p; }).length;
      var tono, etq;
      if (!m) {
        if (enCurso && primeroPend) { tono = 'trabajando'; etq = 'trabajando'; primeroPend = false; } else { tono = enCurso ? 'espera' : 'neutro'; etq = enCurso ? 'en espera' : 'sin datos'; }
      } else if (m.estado === 'OK') { tono = 'ok'; etq = k === 'bci' ? n + ' cartola' + (n === 1 ? '' : 's') : 'listo'; }
      else if (m.estado === 'INCOMPLETO') { tono = 'alerta'; etq = n + ' · faltó alguna'; }
      else if (/^SIN_(CARTOLAS|VENTAS|DATOS)$/.test(m.estado)) { tono = 'neutro'; etq = 'sin datos'; }
      else { tono = 'critico'; etq = m.estado === 'DIFERIDA' ? 'diferida' : m.estado === 'NO_PEDIDO' ? 'no alcanzó' : 'falló'; }
      return '<li class="fin2-robot__mes fin2-robot__mes--' + tono + '" title="' + txt((m && m.mensaje) || etq) + '"><b>' + txt(nombreMes(p)) + '</b><small>' + txt(etq) + '</small></li>';
    }).join('') + '</ol>';
  }

  // ---- E1 (09-12-2026): lo traído y sin importar queda guardado en la bóveda ----------------------------------------
  // Antes vivía 12 horas en la memoria del servidor y se perdía (así se perdieron las ventas del SII de junio). Ahora cada
  // archivo se guarda al llegar y queda «sin importar» hasta que se importa (lo marca la importación), se revisa y no
  // trae nada nuevo, o alguien lo descarta. Aquí se muestra lo que no es del pedido que está en pantalla.
  var TIPO_TRAIDO = { bci: 'BCI', sii: 'SII_VENTAS' };
  function cargarGuardados(k) {
    return x_.api('finanzasTraidos', { tipo: TIPO_TRAIDO[k] }).then(function (r) {
      if (!r || !r.ok) return;
      rb_[k].guardados = (r.data.pendientes || []).map(function (g) { return Object.assign({}, g, { traido_id: g.id }); });
      pintarGuardados(k);
    });
  }
  function idGuardado(k, a) {
    if (a.traido_id) return a.traido_id;
    var g = rb_[k].guardados.filter(function (x) { return x.nombre === a.nombre; })[0];
    return g ? g.id : '';
  }
  function resolverGuardado(k, a, estado, nota) {
    var id = idGuardado(k, a); if (!id) return Promise.resolve();
    return x_.api('finanzasTraidoMarcar', { id: id, estado: estado, nota: nota || '' }).then(function () {
      rb_[k].guardados = rb_[k].guardados.filter(function (x) { return x.id !== id; });
      pintarGuardados(k);
    });
  }
  function guardadosVisibles(k) {
    var S = rb_[k], enPantalla = {};
    (S.lote ? S.lote.filas.map(function (f) { return f.a; }) : S.archivos || []).forEach(function (a) { enPantalla[a.nombre] = true; });
    return S.guardados.filter(function (g) { return !enPantalla[g.nombre]; });
  }
  function pintarGuardados(k) {
    var R = ROBOTS[k], c = caja(k); if (!c) return;
    var el = c.querySelector('.js-rb-guardados'); if (!el) return;
    var l = guardadosVisibles(k);
    if (!l.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="fin2-robot__guardados">' + cinta('alerta', '<b>' + (l.length === 1 ? 'Quedó 1 archivo traído y sin importar.' : 'Quedaron ' + l.length + ' archivos traídos y sin importar.') + '</b> Siguen guardados en la bóveda: revísalos e impórtalos, o descarta los que no sirvan.') +
      '<div class="fin2-robot__archivos-cab"><b>' + l.length + ' sin importar</b>' + U.boton({ texto: 'Revisar todos', icono: 'check', variante: 'primario', sm: true, clase: 'js-rb-guardados-todo' }) + '</div>' +
      '<ul class="fin2-robot__archivos">' + l.map(function (a) {
        return '<li><span class="fin2-robot__archivo-ico">' + U.ico(k === 'bci' ? 'dinero' : 'recibo', 16) + '</span><span class="fin2-robot__archivo-txt"><b>' + txt(R.etiqueta(a)) + '</b><small>' + txt(R.detalle(a)) +
          ' · traído el ' + txt(fechaCl(String(a.traido_en || '').slice(0, 10))) + '</small></span>' +
          U.boton({ texto: 'Descartar', sm: true, variante: 'fantasma', clase: 'js-rb-descartar', datos: { id: a.id } }) + '</li>';
      }).join('') + '</ul></div>';
  }
  function revisarGuardados(k) {
    var S = rb_[k], l = guardadosVisibles(k); if (!l.length) return;
    S.archivos = l.slice();
    revisarTodo(k);
    pintarGuardados(k);
  }
  function descartarGuardado(k, id) {
    var a = rb_[k].guardados.filter(function (x) { return x.id === id; })[0]; if (!a) return;
    U.confirmar({ titulo: 'Descartar ' + ROBOTS[k].etiqueta(a), boton: 'Sí, descartar', peligro: true,
      texto: 'Se deja de mostrar como pendiente y no se importa. Queda anotado en la bitácora. Si después hace falta, se puede volver a traer con el robot.' })
      .then(function (si) { if (si) resolverGuardado(k, a, 'DESCARTADO', 'descartado a mano'); });
  }

  /** El contenido de un archivo traído (se pide aparte: el avance no lo trae). */
  function contenido(k, a) {
    var id = idGuardado(k, a);
    var q = id ? x_.api('finanzasTraidoArchivo', { id: id }) : x_.api(ROBOTS[k].api + 'Archivo', { trabajo_id: rb_[k].trabajo, nombre: a.nombre });
    return q.then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.message) || 'No se pudo traer el archivo.');
      return aBytes(r.data.archivo.base64);
    });
  }
  /** Un archivo, a mano: entra al cuadro «Subir un archivo» de siempre. */
  function robotRevisar(k, i) {
    var a = rb_[k].archivos[i]; if (!a) return;
    var p = x_.raiz().querySelector('.js-fca-progreso');
    if (p) { p.innerHTML = '<p class="fin2-ayuda">Trayendo ' + txt(a.nombre) + '…</p>'; if (p.scrollIntoView) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    contenido(k, a).then(function (bytes) { subir(new File([bytes], a.nombre, { type: ROBOTS[k].tipo })); })
      .catch(function (e) { if (p) p.innerHTML = cinta('critico', txt(e.message)); });
  }

  // ---- «Revisar todo»: cada archivo con su lector de siempre; se importa de una vez solo lo que está listo ------------
  function revisarTodo(k) {
    var S = rb_[k], c = caja(k), lote = c.querySelector('.js-rb-lote');
    var vuelta = (S.lote && S.lote.vuelta || 0) + 1;
    S.lote = { vuelta: vuelta, filas: S.archivos.map(function (a) { return { a: a, estado: 'espera' }; }), importando: false };
    pintarRevision(k);
    if (lote.scrollIntoView) lote.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    S.lote.filas.reduce(function (p, f) {
      return p.then(function () {
        if (!S.lote || S.lote.vuelta !== vuelta) return null;
        f.estado = 'revisando'; pintarRevision(k);
        return revisarUno(k, f).catch(function (e) { f.estado = 'error'; f.texto = (e && e.message) || 'No se pudo revisar.'; }).then(function () { pintarRevision(k); });
      });
    }, Promise.resolve());
  }
  function revisarUno(k, f) {
    return contenido(k, f.a).then(function (bytes) {
      if (k === 'sii') {
        f.texto_csv = textoCsv(bytes);
        return x_.api('finanzasRevisarVentas', { texto: f.texto_csv, nombre: f.a.nombre }).then(function (r) {
          if (!r || !r.ok) { f.estado = 'error'; f.texto = (r && r.message) || 'No se reconoce el archivo.'; return; }
          var v = f.v = r.data;
          f.empresa = v.empresa_sugerida || '';
          f.resumen = v.facturas + ' factura(s), ' + v.notas_credito + ' nota(s) de crédito · ' + v.nuevas + ' nueva(s)' + (v.sin_cliente ? ' · ' + v.sin_cliente + ' de clientes que no están en SIGSO' : '');
          f.estado = !v.nuevas ? 'repetido' : f.empresa ? 'listo' : 'mano';
          f.texto = !v.nuevas ? 'Ya estaba importado' : f.empresa ? 'Empresa ' + f.empresa : 'Falta saber qué empresa la emitió: revísalo a mano';
          if (!v.nuevas) resolverGuardado(k, f.a, 'IMPORTADO', 'nada nuevo');
        });
      }
      if (!window.SigsoLectorXlsx) throw new Error('Este navegador no puede leer el archivo.');
      return SigsoLectorXlsx.leer(new File([bytes], f.a.nombre, { type: ROBOTS.bci.tipo }), { formulas: true }).then(function (hojas) {
        f.filas = (hojas[0] && hojas[0].filas) || [];
        return x_.api('finanzasRevisarCartola', { filas: f.filas });
      }).then(function (r) {
        // Transferencias o pagos de cuentas del BCI (10-12-2026): se reconocen con su lector y se importan DESPUÉS de las
        // cartolas (van al final de la lista), porque se unen con los movimientos de la cartola.
        if ((!r || !r.ok) && !f.a.numero) return revisarDoc(f, r);
        if (!r || !r.ok) { f.estado = 'error'; f.texto = (r && r.message) || 'No se reconoce como cartola.'; return; }
        var v = f.v = r.data;
        f.empresa = v.cuenta_conocida ? v.cuenta_conocida.empresa : '';
        f.resumen = v.banco + ' ···' + v.ultimos4 + ' · ' + fechaCl(v.desde) + ' al ' + fechaCl(v.hasta) + ' · ' + v.movimientos + ' movimiento(s), ' + v.nuevas + ' nuevo(s)';
        f.estado = !v.cuadra ? 'mano' : !v.nuevas ? 'repetido' : f.empresa ? 'listo' : 'mano';
        if (v.cuadra && !v.nuevas) resolverGuardado(k, f.a, 'IMPORTADO', 'nada nuevo');
        f.texto = !v.cuadra ? 'Los saldos NO cuadran: revísala a mano' : !v.nuevas ? 'Ya estaba importada' : f.empresa ? 'Cuenta de ' + f.empresa : 'Cuenta que SIGSO no conoce: revísala a mano';
      });
    });
  }
  function revisarDoc(f, rc) {
    return x_.api('finanzasImportarDocBanco', { filas: f.filas, nombre_archivo: f.a.nombre, revisar: true }).then(function (r) {
      if (!r || !r.ok) {
        f.estado = r && r.fields && r.fields[0] && r.fields[0].campo === 'cuenta' ? 'mano' : 'error';
        f.texto = f.estado === 'mano' ? 'Hay varias cuentas: elige a cuál va, a mano' : (r && r.message) || (rc && rc.message) || 'No se reconoce el archivo.';
        return;
      }
      var v = f.v = r.data;
      f.doc = true;
      f.resumen = (v.tipo === 'PAGOS_CUENTAS' ? 'Pagos de cuentas' : 'Transferencias recibidas') + ' · ' + v.filas + ' fila(s)' + (v.con_cliente ? ' · ' + v.con_cliente + ' con cliente reconocido' : '');
      f.estado = v.filas ? 'listo' : 'repetido';
      f.texto = v.filas ? 'Se une con la cartola al importar' : 'No trae filas';
    });
  }
  var TONO_LOTE = { espera: 'neutro', revisando: 'info', listo: 'ok', repetido: 'neutro', mano: 'alerta', error: 'critico', importando: 'info', importado: 'ok' };
  var NOMBRE_LOTE = { espera: 'En espera', revisando: 'Revisando…', listo: 'Lista para importar', repetido: 'Nada nuevo', mano: 'Revisar a mano', error: 'No se pudo', importando: 'Importando…', importado: 'Importada' };
  function pintarRevision(k) {
    var R = ROBOTS[k], S = rb_[k], c = caja(k), L = S.lote; if (!c || !L) return;
    var listos = L.filas.filter(function (f) { return f.estado === 'listo'; }).length;
    var revisando = L.filas.some(function (f) { return f.estado === 'espera' || f.estado === 'revisando'; });
    var hechos = L.filas.filter(function (f) { return f.estado === 'importado'; }).length;
    c.querySelector('.js-rb-lote').innerHTML = '<div class="fin2-robot__lote">' +
      '<div class="fin2-robot__archivos-cab"><b>Revisión de ' + L.filas.length + ' archivo(s)</b>' + (revisando ? '<span class="fin2-ayuda">revisando uno tras otro…</span>' : '') +
        U.boton({ texto: listos ? 'Importar ' + listos + ' lista' + (listos === 1 ? '' : 's') : hechos ? 'Importadas ' + hechos : 'Nada listo para importar', icono: 'check', variante: 'primario', sm: true, clase: 'js-rb-importar', deshabilitado: !listos || revisando || L.importando }) + '</div>' +
      '<div class="fin2-tabla-envoltura"><table class="fin2-tabla fin2-tabla--chica"><thead><tr><th>Archivo</th><th>Qué trae</th><th>Estado</th><th></th></tr></thead><tbody>' +
      L.filas.map(function (f, i) {
        return '<tr><td><b>' + txt(R.etiqueta(f.a)) + '</b><br><small class="fin2-ayuda">' + txt(R.detalle(f.a)) + '</small></td><td>' + txt(f.resumen || '—') + '</td>' +
          '<td>' + U.badge(NOMBRE_LOTE[f.estado] || f.estado, TONO_LOTE[f.estado]) + (f.texto ? '<br><small class="fin2-ayuda">' + txt(f.texto) + '</small>' : '') + '</td>' +
          '<td>' + (f.estado === 'mano' || f.estado === 'error' ? U.boton({ texto: 'Revisar a mano', sm: true, variante: 'fantasma', clase: 'js-rb-revisar', datos: { i: S.archivos.indexOf(f.a) } }) : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="fin2-ayuda">Se importa solo lo que está listo: ' + (k === 'bci' ? 'cartolas cuyos saldos cuadran, de una cuenta que SIGSO conoce y con movimientos nuevos' : 'registros con documentos nuevos y la empresa emisora reconocida') + '. Lo demás se revisa a mano, como siempre.</p></div>';
  }
  function importarListas(k) {
    var S = rb_[k], L = S.lote; if (!L || L.importando) return;
    var filas = L.filas.filter(function (f) { return f.estado === 'listo'; });
    if (!filas.length) return;
    // Primero las cartolas; después los documentos del banco, que se unen con sus movimientos.
    filas = filas.filter(function (f) { return !f.doc; }).concat(filas.filter(function (f) { return f.doc; }));
    L.importando = true;
    filas.reduce(function (p, f) {
      return p.then(function () {
        f.estado = 'importando'; pintarRevision(k);
        if (f.doc) {
          return x_.api('finanzasImportarDocBanco', { filas: f.filas, nombre_archivo: f.a.nombre }).then(function (r) {
            if (!r || !r.ok) { f.estado = 'error'; f.texto = (r && r.message) || 'No se pudo importar.'; return; }
            f.estado = 'importado';
            f.texto = r.data.emparejados + ' movimiento(s) de la cartola ahora dicen ' + (r.data.tipo === 'PAGOS_CUENTAS' ? 'qué se pagó y por quién' : 'quién transfirió');
          });
        }
        var q = k === 'bci' ? x_.api('finanzasImportarCartola', { filas: f.filas, empresa: f.empresa, nombre_archivo: f.a.nombre })
          : x_.api('finanzasImportarVentas', { texto: f.texto_csv, nombre: f.a.nombre, empresa: f.empresa });
        return q.then(function (r) {
          if (!r || !r.ok) { f.estado = 'error'; f.texto = (r && r.message) || 'No se pudo importar.'; return; }
          f.estado = 'importado';
          f.texto = k === 'bci' ? r.data.nuevas + ' movimiento(s)' + (r.data.unidas ? ' · ' + r.data.unidas + ' unidos con lo anotado' : '') + ((r.data.nuevas - (r.data.unidas || 0)) ? ' · ' + (r.data.nuevas - (r.data.unidas || 0)) + ' «falta anotar»' : '')
            : r.data.nuevas + ' nuevo(s), ' + r.data.actualizadas + ' actualizado(s)' + ((r.data.conflictos || []).length ? ' · ' + r.data.conflictos.length + ' no se actualizaron (ya tienen más aplicado)' : '');
          if (k === 'bci' && r.data.periodo) x_.contexto({ periodo_hoja: r.data.periodo });
        });
      }).then(function () { pintarRevision(k); });
    }, Promise.resolve()).then(function () {
      L.importando = false; pintarRevision(k); robotFalta(k); cargarGuardados(k);
      var n = L.filas.filter(function (f) { return f.estado === 'importado'; }).length;
      x_.aviso(n + ' archivo(s) importados.', 'exito');
    });
  }

  // ---- subir ---------------------------------------------------------------------------
  function subir(archivo) {
    var prog = x_.raiz().querySelector('.js-fca-progreso');
    if (!archivo) return;
    if (/\.(csv|gz|txt)$/i.test(archivo.name)) { subirVentas(archivo, prog); return; }
    if (!/\.xls[xm]$/i.test(archivo.name)) { prog.innerHTML = '<div class="fin2-cinta fin2-cinta--alerta">' + U.ico('alerta', 16) + '<span>Ese formato no se puede leer (' + txt(archivo.name) + '). Aquí entran Excel (.xlsx) y el Registro de Ventas del SII (.csv o .gz). Un PDF o una imagen no se importan.</span></div>'; return; }
    if (!window.SigsoLectorXlsx || !window.crypto || !crypto.subtle) { x_.aviso('Este navegador no puede leer el archivo.', 'error'); return; }
    prog.innerHTML = '<p class="fin2-ayuda">Leyendo ' + txt(archivo.name) + '…</p>';
    archivo.arrayBuffer().then(function (buf) {
      return Promise.all([sha256(buf), SigsoLectorXlsx.leer(archivo, { formulas: true })]);
    }).then(function (rs) {
      var hojas = rs[1].map(function (h) { return { nombre: h.hoja, oculta: !!h.oculta, filas: h.filas, formulas: h.formulas || [] }; });
      // 1) ¿Saldos iniciales? (títulos de cliente, corte, monto y fuente en la primera fila)
      var t0 = ((hojas[0] && hojas[0].filas[0]) || []).map(function (c) { return String(c || '').toUpperCase(); }).join('|');
      if (/CLIENTE|RUT/.test(t0) && /CORTE/.test(t0) && /MONTO|SALDO/.test(t0) && /FUENTE|RESPALDO/.test(t0)) { subirAperturas(hojas[0].filas, archivo.name, prog); return null; }
      // 2) ¿Cartola del banco? (su lector de siempre decide)
      prog.innerHTML = '<p class="fin2-ayuda">' + hojas.length + ' hoja(s) leídas · reconociendo…</p>';
      return x_.api('finanzasRevisarCartola', { filas: (hojas[0] && hojas[0].filas) || [] }).then(function (rc) {
        if (rc && rc.ok && hojas.length === 1) { mostrarCartola(rc.data, hojas[0].filas, archivo.name, prog); return null; }
        // v3: el Excel BANCOS se lleva mes a mes al libro del banco (cada fila con su movimiento, su OBS y sus grupos).
        if (hojas.some(esHojaBancos)) { mostrarBancos(hojas, archivo.name, prog); return null; }
        // v5.6: historial de pagos de cuentas o transferencias recibidas del BCI (completan la cartola).
        return x_.api('finanzasImportarDocBanco', { filas: (hojas[0] && hojas[0].filas) || [], nombre_archivo: archivo.name, revisar: true }).then(function (rd) {
          if (rd && rd.ok) { mostrarDocBanco(rd.data, hojas[0].filas, archivo.name, prog, ''); return null; }
          if (rd && rd.fields && rd.fields[0] && rd.fields[0].campo === 'cuenta') { elegirCuentaDoc(hojas[0].filas, archivo.name, prog); return null; }
          // 3) Libro SIGECO o BANCOS: staging (nada se publica todavía).
          prog.innerHTML = '<p class="fin2-ayuda">' + hojas.length + ' hoja(s) leídas · cargando sin publicar…</p>';
          return x_.api('finanzasCargarLibro', { hash: rs[0], nombre: archivo.name, hojas: hojas });
        });
      });
    }).then(function (r) {
      if (r === null) return;
      if (!r || !r.ok) {
        var irA = r && r.codigo === 'FUENTE_NO_SOPORTADA';
        prog.innerHTML = '<div class="fin2-cinta fin2-cinta--' + (irA ? 'alerta' : 'critico') + '">' + U.ico('alerta', 16) + '<span>' + txt((r && r.message) || 'No se pudo cargar.') + '</span></div>';
        return;
      }
      if (r.data.repetido) { prog.innerHTML = '<div class="fin2-cinta fin2-cinta--info">' + U.ico('info', 16) + '<span>' + txt(r.data.mensaje) + '</span></div>'; abrirLote(r.data.lote_id); return; }
      x_.aviso('Archivo cargado: ' + r.data.hojas.length + ' hoja(s). Nada se publicó todavía.', 'exito');
      abrirLote(r.data.lote_id, true);
    }).catch(function (e) { prog.innerHTML = '<p class="fin2-error">' + txt(e && e.message || 'No se pudo leer el archivo.') + '</p>'; });
  }

  // ---- centro único: cada tipo con su lector de siempre ------------------------------------
  function cinta(tono, html) { return '<div class="fin2-cinta fin2-cinta--' + tono + '">' + U.ico(tono === 'ok' ? 'check' : tono === 'info' ? 'info' : 'alerta', 16) + '<span>' + html + '</span></div>'; }
  function mostrarCartola(v, filas, nombre, prog) {
    var emp = v.cuenta_conocida ? v.cuenta_conocida.empresa : '';
    prog.innerHTML = cinta(v.cuadra ? 'info' : 'critico', '<b>Cartola ' + txt(v.banco) + ' ···' + txt(v.ultimos4) + '</b> · ' + txt(v.desde) + ' al ' + txt(v.hasta) + ' · ' + v.movimientos + ' movimiento(s), ' + v.nuevas + ' nuevo(s)' +
      (v.cuadra ? ' · los saldos cuadran.' : ' · <b>los saldos NO cuadran</b>: ' + txt((v.errores || [])[0] || 'revisa el archivo antes de importar.'))) +
      ((v.avisos || []).length ? cinta('alerta', '<b>Ojo:</b> ' + v.avisos.map(txt).join(' ')) : '') +
      '<div class="fin2-acciones" style="justify-content:flex-start">' + (v.cuenta_conocida ? '<span class="fin2-ayuda">Cuenta de ' + txt(emp) + '</span>' : '<label class="fin2-campo fin2-campo--fila"><span>Empresa de la cuenta</span><select class="fin2-input fin2-input--sm js-fca-cemp">' + opciones((cat_.empresas || []).map(function (e) { return [e, e]; }), '', 'Elige…') + '</select></label>') +
      U.boton({ texto: v.nuevas ? 'Importar ' + v.nuevas + ' movimiento(s)' : 'Nada nuevo', icono: 'check', variante: 'primario', sm: true, clase: 'js-fca-icart', deshabilitado: !v.nuevas || !v.cuadra }) + '</div>';
    prog.querySelector('.js-fca-icart').addEventListener('click', function (ev) {
      var e = emp || (prog.querySelector('.js-fca-cemp') || {}).value;
      if (!e) { x_.aviso('Elige la empresa de la cuenta.', 'error'); return; }
      ev.currentTarget.disabled = true;
      x_.api('finanzasImportarCartola', { filas: filas, empresa: e, nombre_archivo: nombre }).then(function (r) {
        if (!r || !r.ok) { prog.innerHTML = cinta('critico', txt((r && r.message) || 'No se pudo importar.')); return; }
        var u = r.data.unidas || 0, falta = r.data.nuevas - u;
        prog.innerHTML = cinta('ok', '<b>Importada:</b> ' + r.data.nuevas + ' movimiento(s) del banco' + (u ? ' · <b>' + u + '</b> se unieron con lo anotado ✓' : '') +
          (falta ? ' · <b>' + falta + '</b> quedan «falta anotar»' : '') + '. <button type="button" class="sx2-enlace js-fca-ir" data-vista="planilla">Ir a la planilla</button>');
        if (r.data.periodo) x_.contexto({ periodo_hoja: r.data.periodo });
      });
    });
  }
  // ---- v5.6: documentos del banco que completan la cartola ---------------------------------------
  function elegirCuentaDoc(filas, nombre, prog) {
    x_.api('finanzasResumenBancos', {}).then(function (rb) {
      var cuentas = rb && rb.ok ? (rb.data.cuentas || []) : [];
      prog.innerHTML = cinta('info', '<b>' + txt(nombre) + '</b>: ¿de qué cuenta es?') + '<div class="fin2-acciones" style="justify-content:flex-start"><label class="fin2-campo fin2-campo--fila"><span>Cuenta</span><select class="fin2-input fin2-input--sm js-fca-dcta">' + opciones(cuentas.map(function (c) { return [c.id, c.banco + ' ···' + c.ultimos4 + ' · ' + c.empresa]; }), '', 'Elige la cuenta…') + '</select></label></div>';
      prog.querySelector('.js-fca-dcta').addEventListener('change', function (ev) {
        var cta = ev.target.value; if (!cta) return;
        x_.api('finanzasImportarDocBanco', { filas: filas, nombre_archivo: nombre, cuenta: cta, revisar: true }).then(function (rd) {
          if (!rd || !rd.ok) { prog.innerHTML = cinta('critico', txt((rd && rd.message) || 'No se pudo leer.')); return; }
          mostrarDocBanco(rd.data, filas, nombre, prog, cta);
        });
      });
    });
  }
  function mostrarDocBanco(v, filas, nombre, prog, cta) {
    var falta = v.filas - v.emparejados;
    var que = v.tipo === 'PAGOS_CUENTAS' ? 'Cada «pago cuentas vía internet» de la cartola queda con el servicio que se pagó (Previred = imposiciones, SII = IVA) y el RUT de la empresa por la que se pagó.'
      : 'Cada transferencia de la cartola queda con el nombre completo y el RUT de quien pagó: con el RUT, SIGSO sabe de qué cliente es aunque el banco acorte el nombre.';
    prog.innerHTML = cinta('info', '<b>' + txt(v.nombre) + ' · ' + txt(v.cuenta) + '</b>: ' + v.filas + ' fila(s), <b>' + v.emparejados + ' encontradas en la cartola</b>' + (v.con_cliente ? ' · ' + v.con_cliente + ' con su cliente por RUT' : '') + (falta ? ' · ' + falta + ' no están en la cartola (¿falta subirla?)' : '') + '. ' + que + ' En la planilla aparecen como <b>sugerencias con su respaldo</b>: tú las aceptas.') +
      (v.sin_cartola.length ? '<details class="fin2-p"><summary>Las que no están en la cartola</summary><ul class="fin2-lista-saldos">' + v.sin_cartola.map(function (s) { return '<li><span>' + txt(s.fecha) + ' · ' + txt(s.quien) + '</span><b>$' + Number(s.monto).toLocaleString('es-CL') + '</b></li>'; }).join('') + '</ul></details>' : '') +
      '<div class="fin2-acciones" style="justify-content:flex-start">' + U.boton({ texto: v.emparejados ? 'Agregar a la planilla' : 'Nada que agregar', icono: 'check', variante: 'primario', sm: true, clase: 'js-fca-doc', deshabilitado: !v.emparejados, datos: { cap: 'REGISTRAR' } }) + '</div>';
    x_.aplicarCapacidades(prog);
    var b = prog.querySelector('.js-fca-doc'); if (!b) return;
    b.addEventListener('click', function () {
      b.disabled = true;
      x_.api('finanzasImportarDocBanco', { filas: filas, nombre_archivo: nombre, cuenta: cta || undefined }).then(function (r) {
        if (!r || !r.ok) { b.disabled = false; prog.innerHTML += cinta('critico', txt((r && r.message) || 'No se pudo agregar.')); return; }
        var mes = r.data.periodos[r.data.periodos.length - 1] || '';
        prog.innerHTML = cinta('ok', '<b>Listo:</b> ' + r.data.emparejados + ' movimiento(s) de la cartola ahora dicen ' + (r.data.tipo === 'PAGOS_CUENTAS' ? 'qué se pagó y por quién' : 'quién pagó') + '. En la planilla, filtra «Falta anotar» y acepta las sugerencias. ' +
          (mes ? '<button type="button" class="sx2-enlace js-fca-ir" data-vista="planilla" data-mes="' + mes + '">Ir a la planilla</button>' : ''));
        if (mes) x_.contexto({ periodo_hoja: mes });
      });
    });
  }
  // ---- v3: Excel BANCOS → libro del banco ------------------------------------------------
  function encabezadoBancos(h) {
    for (var i = 0; i < Math.min(h.filas.length, 40); i++) {
      var f = (h.filas[i] || []).map(function (c) { return String(c == null ? '' : c).trim().toUpperCase(); });
      if (f.indexOf('FECHA') !== -1 && f.indexOf('TOTAL') !== -1 && f.indexOf('OBS') !== -1) return { fila: i, cab: f };
    }
    return null;
  }
  function esHojaBancos(h) { return !!encabezadoBancos(h); }
  function mesesDeHoja(h) {
    var e = encabezadoBancos(h); if (!e) return [];
    var iF = e.cab.indexOf('FECHA'), iT = e.cab.indexOf('TOTAL'), cuenta = {};
    h.filas.slice(e.fila + 1).forEach(function (f) {
      var n = Number((f || [])[iF]), t = Number((f || [])[iT]);
      if (!(n > 30000 && n < 60000) || !t) return;
      var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 7);
      cuenta[d] = (cuenta[d] || 0) + 1;
    });
    return Object.keys(cuenta).sort().map(function (m) { return { mes: m, filas: cuenta[m] }; });
  }
  function mostrarBancos(hojas, nombre, prog) {
    var lista = hojas.filter(esHojaBancos);
    x_.api('finanzasResumenBancos', {}).then(function (rb) {
      var cuentas = rb && rb.ok ? (rb.data.cuentas || []) : [];
      prog.innerHTML = cinta('info', '<b>Excel BANCOS · ' + txt(nombre) + '</b>: cada mes se lleva a la <b>planilla</b>. Cada fila se une a su movimiento de la cartola (o, si ese mes no tiene cartola, queda «esperando» la cartola), se clasifica como dice la columna OBS y se arman sus grupos de fondos. Repetirlo no duplica nada.') +
        lista.map(function (h, i) {
          return '<div class="fin3-hoja" data-i="' + i + '"><b>' + txt(h.nombre) + (h.oculta ? ' <small class="fin2-ayuda">(oculta)</small>' : '') + '</b>' +
            '<label class="fin2-campo fin2-campo--fila"><span>Cuenta</span><select class="fin2-input fin2-input--sm js-fca-bcta">' + opciones(cuentas.map(function (c) { return [c.id, c.banco + ' ···' + c.ultimos4 + ' · ' + c.empresa]; }), /BCI/i.test(h.nombre) && cuentas[0] ? cuentas[0].id : '', 'Elige la cuenta…') + '</select></label>' +
            '<span class="fin3-hoja__meses">' + mesesDeHoja(h).map(function (m) { return U.boton({ texto: 'Llevar ' + m.mes + ' (' + m.filas + ')', sm: true, clase: 'js-fca-bmes', datos: { mes: m.mes, i: i, cap: 'MIGRAR' } }); }).join('') + '</span></div>';
        }).join('') + '<div class="js-fca-bres"></div>';
      prog.querySelectorAll('.js-fca-bmes').forEach(function (b) {
        b.addEventListener('click', function () {
          var h = lista[Number(b.dataset.i)];
          var cta = prog.querySelector('.fin3-hoja[data-i="' + b.dataset.i + '"] .js-fca-bcta').value;
          if (!cta) { x_.aviso('Elige a qué cuenta del banco corresponde la hoja.', 'error'); return; }
          b.disabled = true; b.setAttribute('aria-busy', 'true');
          x_.api('finanzasLlevarMesBancos', { filas: h.filas, formulas: h.formulas || [], periodo: b.dataset.mes, cuenta_ref: cta, archivo: nombre + ' · ' + h.nombre }).then(function (r) {
            b.disabled = false; b.removeAttribute('aria-busy');
            var res = prog.querySelector('.js-fca-bres');
            if (!r || !r.ok) { res.innerHTML = cinta('critico', txt((r && r.message) || 'No se pudo llevar el mes.')); return; }
            var d = r.data, gr = d.grupos.filter(function (g) { return g.gestion_id; });
            res.innerHTML = cinta(d.por_revisar.length || d.sin_banco.length ? 'alerta' : 'ok', '<b>' + txt(d.periodo) + ':</b> ' + d.filas + ' filas · ' + d.emparejadas + ' unidas a la cartola' +
              (d.creadas_sin_cartola ? ' · ' + d.creadas_sin_cartola + ' sin cartola (no verificadas)' : '') + (d.sin_banco.length ? ' · <b>' + d.sin_banco.length + ' que el banco no trae este mes</b>' : '') +
              ' · ' + d.clasificadas + ' clasificadas · ' + d.por_revisar.length + ' por revisar · ' + gr.length + ' grupos de fondos.') +
              (d.sin_banco.length ? '<details class="fin2-p"><summary>Filas de la planilla que no están en el banco de ' + txt(d.periodo) + '</summary><ul class="fin2-lista-saldos">' + d.sin_banco.map(function (s) { return '<li><span>' + txt(s.fecha) + ' · ' + txt(s.alias) + ' · ' + txt(s.obs) + '</span><b>' + txt(String(s.monto)) + '</b></li>'; }).join('') + '</ul></details>' : '') +
              '<div class="fin2-acciones" style="justify-content:flex-start">' + U.boton({ texto: 'Abrir la planilla de ' + d.periodo, icono: 'derecha', sm: true, variante: 'primario', clase: 'js-fca-alibro', datos: { mes: d.periodo } }) + '</div>';
            res.querySelector('.js-fca-alibro').addEventListener('click', function (ev) { x_.ir('planilla', { periodo_hoja: ev.currentTarget.dataset.mes }); });
          });
        });
      });
      x_.aplicarCapacidades(prog);
    });
  }

  function subirVentas(archivo, prog) {
    var leer = archivo.arrayBuffer();
    if (/\.gz$/i.test(archivo.name)) {
      if (typeof DecompressionStream === 'undefined') { prog.innerHTML = cinta('alerta', 'Este navegador no abre .gz: usa Chrome o Edge actualizados.'); return; }
      leer = leer.then(function (b) { return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); });
    }
    leer.then(function (b) { var t = new TextDecoder('utf-8').decode(b); if (t.indexOf('\uFFFD') !== -1) t = new TextDecoder('windows-1252').decode(b); return t; }).then(function (texto) {
      return x_.api('finanzasRevisarVentas', { texto: texto, nombre: archivo.name }).then(function (r) {
        if (!r || !r.ok) { prog.innerHTML = cinta('alerta', txt((r && r.message) || 'No se reconoce el archivo.') + ' Aquí entran el Registro de Ventas del SII (CSV del RCV) y los Excel de la tabla de arriba.'); return; }
        var v = r.data;
        prog.innerHTML = cinta('info', '<b>Registro de Ventas del SII</b> · ' + v.facturas + ' factura(s), ' + v.notas_credito + ' nota(s) de crédito · ' + v.nuevas + ' nueva(s)' + (v.sin_cliente ? ' · ' + v.sin_cliente + ' de clientes que no están en SIGSO (se guardan marcadas)' : '')) +
          '<div class="fin2-acciones" style="justify-content:flex-start"><label class="fin2-campo fin2-campo--fila"><span>Empresa emisora</span><select class="fin2-input fin2-input--sm js-fca-vemp">' + opciones((cat_.empresas || []).map(function (e) { return [e, e]; }), v.empresa_sugerida || '', 'Elige…') + '</select></label>' +
          U.boton({ texto: v.nuevas ? 'Importar ' + v.nuevas + ' documento(s)' : 'Nada nuevo', icono: 'check', variante: 'primario', sm: true, clase: 'js-fca-iven', deshabilitado: !v.nuevas }) + '</div>';
        prog.querySelector('.js-fca-iven').addEventListener('click', function (ev) {
          var e = prog.querySelector('.js-fca-vemp').value;
          if (!e) { x_.aviso('Elige la empresa que emitió estas facturas.', 'error'); return; }
          ev.currentTarget.disabled = true;
          x_.api('finanzasImportarVentas', { texto: texto, nombre: archivo.name, empresa: e }).then(function (q) {
            if (!q || !q.ok) { prog.innerHTML = cinta('critico', txt((q && q.message) || 'No se pudo importar.')); return; }
            var cf = q.data.conflictos || [];
            prog.innerHTML = cinta(cf.length ? 'alerta' : 'ok', '<b>Importado:</b> ' + q.data.nuevas + ' nuevo(s), ' + q.data.actualizadas + ' actualizado(s) desde el SII' + (cf.length ? ' · ' + cf.length + ' factura(s) NO se actualizaron: ya tienen más aplicado que el total nuevo' : '') + '. <button type="button" class="sx2-enlace js-fca-ir" data-vista="cobranza">Ir a Cobranza</button>');
          });
        });
      });
    }).catch(function () { prog.innerHTML = cinta('critico', 'No se pudo leer el archivo.'); });
  }
  // Aprobar los saldos iniciales propuestos (28-12-2026): la pantalla de Fondos ya no existe y sin esto no se podían aprobar.
  function botonAprobar(n) { return '<span data-cap="APERTURA">' + U.boton({ texto: 'Aprobar ' + n + ' saldo(s) propuesto(s)', icono: 'check', variante: 'primario', sm: true, clase: 'js-fca-aap' }) + '</span>'; }
  function aprobarSaldos(prog, ids) {
    x_.aplicarCapacidades(prog);
    var b = prog.querySelector('.js-fca-aap'); if (!b) return;
    b.addEventListener('click', function () {
      b.disabled = true;
      x_.api('finanzasAprobarAperturas', { ids: ids }).then(function (r) {
        prog.innerHTML = r && r.ok ? cinta('ok', '<b>' + r.data.aprobadas + ' saldo(s) inicial(es) aprobado(s)</b> por ' + plata(r.data.total) + '. Ya cuentan en el saldo de cada cliente y en el cierre.') : cinta('critico', txt((r && r.message) || 'No se pudieron aprobar.'));
      });
    });
  }
  function subirAperturas(filas, nombre, prog) {
    x_.api('finanzasRevisarAperturas', { filas: filas }).then(function (r) {
      if (!r || !r.ok) { prog.innerHTML = cinta('critico', txt((r && r.message) || 'No se pudo revisar.')); return; }
      var v = r.data;
      prog.innerHTML = cinta(v.incidentes ? 'alerta' : 'info', '<b>Saldos iniciales de fondos</b> · ' + v.aceptadas + ' aceptada(s), ' + v.incidentes + ' con incidentes · ' + Object.keys(v.totales_por_empresa).map(function (k) { return txt(k) + ' ' + plata(v.totales_por_empresa[k]); }).join(' · ')) +
        (v.incidentes ? '<ul class="fin2-razones">' + v.revision.filter(function (y) { return !y.ok; }).slice(0, 10).map(function (y) { return '<li>Fila ' + y.fila + ' · ' + txt(y.cliente) + ': ' + txt(y.errores.join(' · ')) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="fin2-acciones" style="justify-content:flex-start">' + U.boton({ texto: 'Proponer ' + v.aceptadas + ' saldo(s)', icono: 'check', variante: 'primario', sm: true, clase: 'js-fca-iap', deshabilitado: !v.aceptadas }) + ((v.por_aprobar || []).length ? botonAprobar(v.por_aprobar.length) : '') + '</div>';
      aprobarSaldos(prog, v.por_aprobar);
      prog.querySelector('.js-fca-iap').addEventListener('click', function (ev) {
        ev.currentTarget.disabled = true;
        x_.api('finanzasProponerAperturas', { filas: filas, token: v.token, idempotency_key: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) }).then(function (q) {
          if (!q || !q.ok) { prog.innerHTML = cinta('critico', txt((q && q.message) || 'No se pudo.')); return; }
          var ids = (v.por_aprobar || []).concat(q.data.ids || []);
          prog.innerHTML = cinta('info', '<b>' + q.data.propuestas + ' saldo(s) inicial(es) propuesto(s)</b>. Todavía no cuentan: falta aprobarlos.') + '<div class="fin2-acciones" style="justify-content:flex-start">' + botonAprobar(ids.length) + '</div>';
          aprobarSaldos(prog, ids);
        });
      });
    });
  }

  // ---- un lote ---------------------------------------------------------------------------
  function abrirLote(id, recargar) {
    est_.lote = id; est_.hoja = ''; est_.estado = '';
    (recargar ? x_.api('finanzasFuentes').then(function (r) { if (r && r.ok) est_.lotes = r.data; }) : Promise.resolve()).then(function () { cargarHoja(); });
  }
  function cargarHoja() {
    x_.api('finanzasFuente', { lote_id: est_.lote, hoja: est_.hoja, estado: est_.estado }).then(function (r) {
      if (!r || !r.ok) { x_.aviso((r && r.message) || 'No se pudo abrir.', 'error'); return; }
      est_.datos = r.data; est_.hoja = r.data.hoja.nombre;
      pintarLote();
    });
  }
  function pintarLote() {
    var d = est_.datos, l = (est_.lotes.lotes || []).filter(function (y) { return y.id === est_.lote; })[0] || { hojas: [] };
    var h = d.hoja;
    var esBci = d.lote.tipo === 'BANCOS' && /BCI/i.test(h.nombre);
    var info = l.hojas.filter(function (y) { return y.nombre === h.nombre; })[0] || { por_estado: {} };
    var pendientes = (info.por_estado.PENDIENTE || 0) + (info.por_estado.INCIDENCIA || 0);
    var cuerpo = '<div class="fin2-p">' +
      '<div class="fin2-hojas" role="tablist" aria-label="Hojas">' + l.hojas.map(function (y) {
        var p = (y.por_estado.PENDIENTE || 0);
        return '<button type="button" role="tab" class="fin2-hoja js-fca-hoja' + (y.nombre === h.nombre ? ' fin2-hoja--act' : '') + '" data-h="' + txt(y.nombre) + '" aria-selected="' + (y.nombre === h.nombre) + '">' + txt(y.nombre) + (y.oculta ? ' ' + U.ico('ojoTachado', 12) : '') + (p ? ' <span class="sx2-chip__n">' + p + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
      '<div class="fin2-p-caja fin2-p-caja--info">' + U.ico('derivar', 16) + '<span><b>Destino:</b> ' + txt(h.destino) + (h.oculta ? ' · hoja oculta en el Excel' : '') + ' · encabezado en la fila ' + h.encabezado_fila + '</span></div>' +
      (h.arriba && h.arriba.length ? '<details class="fin2-gest"><summary>Lo que hay arriba del encabezado (' + h.arriba.length + ' fila(s), se conserva como evidencia)</summary><ul class="fin2-razones">' + h.arriba.slice(0, 20).map(function (a) { return '<li>Fila ' + a.fila + ': ' + txt(a.valores.filter(Boolean).join(' · ')) + '</li>'; }).join('') + '</ul></details>' : '') +
      '<div class="fin2-filtros">' + [''].concat(Object.keys(d.estados)).map(function (k) { return U.chip({ texto: k ? d.estados[k] : 'Todas', n: k ? info.por_estado[k] || 0 : h.filas, activo: est_.estado === k, clase: 'js-fca-est', datos: { id: k || 'TODAS' } }); }).join('') + '</div>' +
      (esBci ? '<label class="fin2-campo"><span>Cuenta del banco de esta hoja</span><select class="fin2-input fin2-input--sm js-fca-cuenta">' + opciones(est_.cuentas.map(function (c) { return [c.id, c.banco + ' ···' + c.ultimos4 + ' · ' + c.empresa]; }), '', 'Elige…') + '</select></label>' : '') +
      '<div class="fin2-tabla-envoltura"><table class="fin2-tabla fin2-tabla--chica"><thead><tr><th>Resultado</th><th>Fila</th>' + h.columnas.slice(0, 9).map(function (c) { return '<th>' + txt(c) + '</th>'; }).join('') + '<th></th></tr></thead><tbody>' +
        d.filas.map(function (f) {
          var corr = f.correcciones || {};
          var corregible = ['PENDIENTE', 'INCIDENCIA', 'PARCIAL'].indexOf(f.estado) !== -1;
          return '<tr><td>' + U.badge(d.estados[f.estado], TONO[f.estado]) + (f.incidencia ? '<br><small class="fin2-neg">' + txt(f.incidencia) + '</small>' : '') + (Object.keys(corr).length ? '<br><small class="fin2-ayuda">Corregida en SIGSO</small>' : '') + '</td><td class="fin2-num">' + f.fila + '</td>' +
            (f.valores || []).slice(0, 9).map(function (v, i) { var fx = (f.formulas || [])[i]; var c = corr[i]; return '<td' + (fx ? ' title="' + txt(fx) + '"' : '') + '>' + (c !== undefined ? '<s class="fin2-ayuda">' + txt(String(v).slice(0, 30)) + '</s> <b>' + txt(String(c).slice(0, 30)) + '</b>' : txt(String(v).slice(0, 40))) + (fx ? ' <small class="fin2-ayuda">ƒ</small>' : '') + '</td>'; }).join('') +
            '<td class="fin2-acciones-min"><button type="button" class="sx2-enlace js-fca-donde" data-f="' + f.fila + '">¿Dónde quedó?</button>' +
              (corregible ? ' <button type="button" class="sx2-enlace js-fca-corr" data-f="' + f.fila + '" data-cap="MIGRAR">Corregir</button> <button type="button" class="sx2-enlace js-fca-apartar" data-f="' + f.fila + '" data-cap="MIGRAR">Apartar</button>' : '') +
              (f.estado === 'APARTADA' ? ' <button type="button" class="sx2-enlace js-fca-recup" data-f="' + f.fila + '" data-cap="MIGRAR">Recuperar</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (d.total > d.filas.length ? '<p class="fin2-ayuda">Se muestran ' + d.filas.length + ' de ' + d.total + '.</p>' : '') +
      (d.lote.tipo === 'BANCOS' && esBci ? '<div class="js-fca-cand"></div>' : '') +
    '</div>';
    var dr = U.drawer({ titulo: d.lote.nombre, subtitulo: '<span class="fin2-ayuda">' + txt(d.lote.tipo) + ' · ' + l.hojas.length + ' hoja(s)</span>', cuerpo: cuerpo,
      pie: '<span class="fin2-ayuda">' + (pendientes ? pendientes + ' fila(s) por publicar o con incidencia en esta hoja.' : 'Nada por publicar en esta hoja.') + '</span><span style="flex:1"></span>' +
        U.boton({ texto: 'Cuadro de control', icono: 'tabla', clase: 'js-fca-cuadro' }) +
        U.boton({ texto: 'Publicar esta hoja', icono: 'check', variante: 'primario', clase: 'js-fca-publicar', datos: { cap: 'MIGRAR' }, deshabilitado: !pendientes }) });
    dr.el.classList.add('fin2-panel', 'sx2-drawer--ancho');
    x_.aplicarCapacidades(dr.el);
    if (esBci) candidatas(dr.el);
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-fca-hoja')) { est_.hoja = b.dataset.h; est_.estado = ''; cargarHoja(); }
      else if (b.classList.contains('js-fca-est')) { est_.estado = b.dataset.id === 'TODAS' ? '' : b.dataset.id; cargarHoja(); }
      else if (b.classList.contains('js-fca-donde')) donde(Number(b.dataset.f));
      else if (b.classList.contains('js-fca-cuadro')) cuadro();
      else if (b.classList.contains('js-fca-corr')) corregir(Number(b.dataset.f));
      else if (b.classList.contains('js-fca-apartar') || b.classList.contains('js-fca-recup')) {
        var rec = b.classList.contains('js-fca-recup');
        U.formulario({ titulo: (rec ? 'Recuperar' : 'Apartar') + ' la fila ' + b.dataset.f, boton: rec ? 'Recuperar' : 'Apartar', campos: U.campo('Motivo', '<input name="motivo" class="sx2-input"' + (rec ? '' : ' required') + '>', rec ? 'Vuelve a quedar por publicar.' : 'No se publica ni se reintenta; queda recuperable.'),
          enviar: function (v) { return x_.api('finanzasCorregirFilaCarga', { lote_id: est_.lote, hoja: h.nombre, fila: Number(b.dataset.f), accion: rec ? 'RECUPERAR' : 'APARTAR', motivo: v.motivo }); },
          aviso: rec ? 'Fila recuperada.' : 'Fila apartada.', listo: function () { abrirLote(est_.lote, true); } });
      }
      else if (b.classList.contains('js-fca-publicar')) {
        var cuenta = dr.el.querySelector('.js-fca-cuenta');
        if (cuenta && !cuenta.value) { x_.aviso('Elige a qué cuenta del banco corresponde esta hoja.', 'alerta'); cuenta.focus(); return; }
        U.confirmar({ titulo: 'Publicar «' + h.nombre + '»', texto: 'Destino: ' + h.destino + '. Las filas ya publicadas no se repiten; las que no calcen quedan como incidencia con su motivo.', boton: 'Publicar' }).then(function (si) {
          if (!si) return;
          b.disabled = true;
          x_.api('finanzasPublicarHoja', { lote_id: est_.lote, hoja: h.nombre, cuenta_ref: cuenta ? cuenta.value : '' }).then(function (r) {
            if (!r || !r.ok) { b.disabled = false; x_.aviso((r && r.message) || 'No se pudo publicar.', 'error'); return; }
            var res = r.data.resultado || {};
            x_.aviso('Publicada: ' + Object.keys(res).map(function (k) { return res[k] + ' ' + (d.estados[k] || k).toLowerCase(); }).join(' · ') + (r.data.aviso ? '. ' + r.data.aviso : ''), res.INCIDENCIA || r.data.aviso ? 'alerta' : 'exito');
            x_.catalogo(true);
            abrirLote(est_.lote, true);
          });
        });
      }
      else if (b.classList.contains('js-fca-crear')) crearGestion(dr, Number(b.dataset.i));
    });
  }
  /** Corregir una fila sin tocar el original: se escribe el valor correcto y vuelve a «por publicar». */
  function corregir(fila) {
    var d = est_.datos, f = d.filas.filter(function (y) { return y.fila === fila; })[0]; if (!f) return;
    var corr = f.correcciones || {};
    U.formulario({ titulo: 'Corregir la fila ' + fila + ' de «' + d.hoja.nombre + '»', boton: 'Guardar corrección', ancho: true,
      campos: (f.incidencia ? '<p class="fin2-neg">' + txt(f.incidencia) + '</p>' : '') + '<p class="fin2-ayuda">El archivo original no se modifica: la corrección queda registrada con tu nombre y la fila vuelve a «por publicar». No se crean clientes por parecido: escribe el RUT o el nombre exacto.</p><div class="fin2-form-grid">' +
        d.hoja.columnas.map(function (c, i) { var v = corr[i] !== undefined ? corr[i] : (f.valores[i] || ''); return c ? U.campo(c + (corr[i] !== undefined ? ' (corregido)' : ''), '<input name="c' + i + '" class="sx2-input" value="' + txt(v) + '" data-orig="' + txt(f.valores[i] || '') + '">', (f.formulas || [])[i] ? 'Fórmula: ' + (f.formulas || [])[i] : '') : ''; }).join('') +
        U.campo('Motivo', '<input name="motivo" class="sx2-input" required>') + '</div>',
      enviar: function (v) {
        var cambios = {};
        d.hoja.columnas.forEach(function (c, i) { var nv = v['c' + i]; if (nv !== undefined && String(nv) !== String(corr[i] !== undefined ? corr[i] : (f.valores[i] || ''))) cambios[i] = nv; });
        if (!Object.keys(cambios).length) return Promise.resolve({ ok: false, message: 'No cambiaste ningún valor.' });
        return x_.api('finanzasCorregirFilaCarga', { lote_id: est_.lote, hoja: d.hoja.nombre, fila: fila, cambios: cambios, motivo: v.motivo });
      }, aviso: 'Corrección guardada: publica la hoja para aplicarla.', listo: function () { abrirLote(est_.lote, true); } });
  }
  /** Cuadro de control de la carga: por hoja, cantidades e importes, con los motivos agrupados. */
  function cuadro() {
    x_.api('finanzasCuadroControl', { lote_id: est_.lote }).then(function (r) {
      if (!r || !r.ok) { x_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
      var q = r.data, T = q.totales;
      var dr = U.drawer({ titulo: 'Cuadro de control', subtitulo: '<span class="fin2-ayuda">' + txt(q.lote.nombre) + ' · ' + txt(q.lote.tipo) + ' · cargado por ' + txt(q.lote.creado_por) + '</span>',
        cuerpo: '<div class="fin2-p">' + cinta('info', '<b>' + T.leidas + ' fila(s) leídas</b>: ' + T.publicadas + ' publicadas · ' + T.con_observacion + ' con observación · ' + T.incidencias + ' incidencias · ' + T.apartadas + ' apartadas · ' + T.repetidas + ' repetidas de otro archivo · ' + T.historicas + ' solo consulta · ' + T.por_publicar + ' por publicar. Cada fila está en un solo estado.') +
          '<div class="fin2-tabla-envoltura"><table class="fin2-tabla fin2-tabla--chica"><thead><tr><th>Hoja</th><th>Destino</th><th class="fin2-der">Leídas</th><th>Por estado</th><th class="fin2-der">Importe leído</th><th class="fin2-der">Sin resolver</th><th>Motivos</th></tr></thead><tbody>' +
          q.hojas.map(function (h) {
            return '<tr><td><b>' + txt(h.hoja) + '</b>' + (h.oculta ? ' <small class="fin2-ayuda">(oculta)</small>' : '') + '</td><td><small>' + txt(h.destino) + '</small></td><td class="fin2-der fin2-num">' + h.leidas + (h.plantilla ? '<br><small class="fin2-ayuda">+ ' + h.plantilla + ' de plantilla (sin datos)</small>' : '') + '</td>' +
              '<td>' + Object.keys(h.por_estado).map(function (k) { return U.badge(q.estados[k] + ' ' + h.por_estado[k], TONO[k]); }).join(' ') + '</td>' +
              '<td class="fin2-der fin2-num">' + (h.importe_leido === null ? '<small class="fin2-ayuda">sin columna de monto</small>' : plata(h.importe_leido) + '<br><small class="fin2-ayuda">' + txt(h.columna_monto) + '</small>') + (h.montos_no_leibles ? '<br><small class="fin2-neg">' + h.montos_no_leibles + ' monto(s) ilegibles: no se sumaron</small>' : '') + '</td>' +
              '<td class="fin2-der fin2-num">' + (h.importe_sin_resolver === null ? '—' : plata(h.importe_sin_resolver)) + '</td>' +
              '<td><small>' + h.motivos.slice(0, 4).map(function (m) { return txt(m.motivo) + ' (' + m.filas + ')'; }).join('<br>') + '</small></td></tr>';
          }).join('') + '</tbody></table></div>' +
          (q.publicaciones.length ? '<section class="fin2-p-sec"><h3>Publicaciones</h3><ul class="fin2-hist">' + q.publicaciones.slice(-15).reverse().map(function (p2) { return '<li>' + txt(String(p2.en).slice(0, 16).replace('T', ' ')) + ' · ' + txt(p2.hoja) + ' · ' + txt(p2.por) + ': ' + txt(Object.keys(p2.resultado || {}).map(function (k) { return k + ' ' + p2.resultado[k]; }).join(', ')) + '</li>'; }).join('') + '</ul></section>' : '') + '</div>' });
      dr.el.classList.add('fin2-panel', 'sx2-drawer--ancho');
    });
  }
  function donde(fila) {
    x_.api('finanzasDondeQuedo', { lote_id: est_.lote, hoja: est_.hoja, fila: fila }).then(function (r) {
      if (!r || !r.ok) { x_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
      var d = r.data;
      U.confirmar({ titulo: 'Fila ' + d.fila + ' de «' + d.hoja + '»: ' + d.estado_nombre,
        texto: (d.destino ? 'Quedó en: ' + d.destino + '. ' : '') + (d.incidencia ? 'Observación: ' + d.incidencia + '. ' : '') + (d.regla ? 'Regla: ' + d.regla + '. ' : '') +
          'Valores: ' + d.columnas.map(function (c, i) { return c + '=' + ((d.valores || [])[i] || '') + ((d.formulas || [])[i] ? ' (' + d.formulas[i] + ')' : ''); }).filter(function (s) { return !/=$/.test(s); }).slice(0, 12).join(' · '),
        boton: 'Entendido' });
    });
  }
  function candidatas(el) {
    x_.api('finanzasCandidatas', { lote_id: est_.lote }).then(function (r) {
      var c = el.querySelector('.js-fca-cand'); if (!c || !r || !r.ok) return;
      var g = r.data.grupos || [];
      est_.grupos = g;
      c.innerHTML = '<section class="fin2-p-sec"><h3>Grupos de fondos candidatos (columna UNITARIO)</h3>' + (g.length ? '<p class="fin2-ayuda">La planilla sumaba estas filas con una fórmula: probablemente son el dinero de un cliente para una obligación. Créalos como gestión si corresponde; nada se crea solo.</p><ul class="fin2-lista-saldos">' + g.map(function (y, i) {
        return '<li><span><b>' + txt(y.alias || 'Grupo ' + (i + 1)) + '</b> <code>' + txt(y.formula) + '</code><small>' + y.miembros.length + ' fila(s): ' + y.miembros.slice(0, 4).map(function (m) { return 'f' + m.fila + ' ' + (m.monto || 0).toLocaleString('es-CL'); }).join(' · ') + ' · remanente en la planilla ' + (y.remanente_planilla === null ? '—' : y.remanente_planilla.toLocaleString('es-CL')) + '</small></span>' +
          U.boton({ texto: 'Crear gestión', sm: true, clase: 'js-fca-crear', datos: { i: i, cap: 'FONDOS' } }) + '</li>';
      }).join('') + '</ul>' : '<p class="fin2-ayuda">Se arman al publicar esta hoja.</p>') + '</section>';
      x_.aplicarCapacidades(c);
    });
  }
  function crearGestion(dr, i) {
    var g = est_.grupos[i];
    var t = ((cat_.tipos || []).filter(function (y) { return y.id === 'FONDO_PAGADO'; })[0] || { cuentas: [] }).cuentas;
    U.formulario({ titulo: 'Crear gestión desde la planilla', subtitulo: '<span class="fin2-ayuda">' + txt(g.alias) + ' · ' + txt(g.formula) + '</span>', boton: 'Crear',
      campos: U.campo('Cliente', '<select name="cliente_id" class="sx2-input" required>' + opciones((cat_.clientes || []).map(function (c) { return [c.id, c.nombre + ' · ' + c.rut]; }), '', 'Elige…') + '</select>', 'Tú dices de qué cliente es: no se adivina por el nombre.') +
        U.campo('Obligación', '<select name="obligacion" class="sx2-input" required>' + opciones(t.map(function (o) { return [o, o]; }), '', 'Elige…') + '</select>') + U.campo('Período', '<input type="month" name="periodo_obligacion" class="sx2-input">'),
      preparar: function (v) { return Object.assign(v, { lote_id: est_.lote, indice: i }); },
      enviar: function (v) { return x_.api('finanzasGestionDeCandidata', v); },
      aviso: function (r) { return 'Gestión creada: ' + r.data.asignadas + ' movimiento(s) asignados' + (r.data.revisar.length ? ', ' + r.data.revisar.length + ' para revisar' : '') + (r.data.diferencia ? '. Diferencia con la planilla: ' + r.data.diferencia.toLocaleString('es-CL') : '') + '.'; },
      listo: function () { abrirLote(est_.lote, true); } });
  }

  var enlazado_ = false;
  function enlazar(x) {
    var raiz = x.raiz();
    if (enlazado_ || !raiz) return;
    enlazado_ = true;
    raiz.addEventListener('change', function (ev) {
      if (ev.target.classList.contains('js-fca-archivo')) subir(ev.target.files[0]);
      // Otra empresa: lo que falta se vuelve a calcular para ella.
      var k = ev.target.classList.contains('js-rb-empresa') && ev.target.closest('[data-robot]');
      if (k) robotFalta(k.dataset.robot);
    });
    raiz.addEventListener('input', function (ev) {
      var k = ev.target.closest && ev.target.closest('[data-robot]');
      if (k && (ev.target.classList.contains('js-rb-desde') || ev.target.classList.contains('js-rb-hasta'))) {
        // Mover «Desde» después de «Hasta» arrastra «Hasta» (lo más común es pedir desde un mes en adelante).
        var d = k.querySelector('.js-rb-desde'), h = k.querySelector('.js-rb-hasta');
        if (ev.target === d && d.value && h.value < d.value) h.value = d.value;
        k.querySelectorAll('.js-rb-atajo').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        notaRango(k.dataset.robot);
      }
      if (!ev.target.classList.contains('js-fcr-rut')) return;
      var a = raiz.querySelector('.js-fcr-rut-aviso'); if (a) a.hidden = !rutEmpresa(ev.target.value);
    });
    raiz.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b || !raiz.querySelector('.fin2-cargas')) return;
      if (b.classList.contains('js-fca-lote')) abrirLote(b.dataset.id);
      else if (b.classList.contains('js-fca-ir')) x_.ir(b.dataset.vista);
      else if (b.classList.contains('js-fcf-traer')) traerDeEmpresa(b.dataset.k, b.dataset.e);
      else {
        var c = b.closest('[data-robot]'), k = c && c.dataset.robot;
        if (!k) return;
        if (b.classList.contains('js-rb-ir')) robotIniciar(k);
        else if (b.classList.contains('js-rb-falta-ir')) traerFalta(k);
        else if (b.classList.contains('js-rb-atajo')) atajo(k, b.dataset.n);
        else if (b.classList.contains('js-rb-revisar')) robotRevisar(k, Number(b.dataset.i));
        else if (b.classList.contains('js-rb-todo')) revisarTodo(k);
        else if (b.classList.contains('js-rb-importar')) importarListas(k);
        else if (b.classList.contains('js-rb-guardados-todo')) revisarGuardados(k);
        else if (b.classList.contains('js-rb-descartar')) descartarGuardado(k, b.dataset.id);
      }
    });
    raiz.addEventListener('keydown', function (ev) { var s = ev.target.closest && ev.target.closest('.js-fca-soltar'); if (s && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); s.querySelector('input').click(); } });
    raiz.addEventListener('dragover', function (ev) { var s = ev.target.closest && ev.target.closest('.js-fca-soltar'); if (s) { ev.preventDefault(); s.classList.add('fin2-soltar--sobre'); } });
    raiz.addEventListener('dragleave', function (ev) { var s = ev.target.closest && ev.target.closest('.js-fca-soltar'); if (s) s.classList.remove('fin2-soltar--sobre'); });
    raiz.addEventListener('drop', function (ev) { var s = ev.target.closest && ev.target.closest('.js-fca-soltar'); if (s) { ev.preventDefault(); s.classList.remove('fin2-soltar--sobre'); subir(ev.dataTransfer.files[0]); } });
  }

  window.SigsoFinanzasCargas = {
    ver: function (x) { enlazar(x); ver(x, 'cargas'); },
    verMigracion: function (x) { enlazar(x); ver(x, 'migracion'); }
  };
})();
// E1 (09-12-2026): lo traído por los robots queda en la bóveda hasta importarlo (finanzasTraidos).
