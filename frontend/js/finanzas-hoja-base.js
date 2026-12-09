/**
 * finanzas-hoja-base.js — La planilla del banco de Finanzas, pieza «base»: lo común de la planilla: estado, preferencias, rescate de lo escrito, columnas, formatos y animaciones.
 *
 * H13 (09-12-2026): la planilla era un solo archivo de 2.269 líneas; se separó en 5 piezas que se cargan
 * en orden (base → vista → tabla → reportes → v4). Comparten un espacio común, H: lo que una pieza usa de
 * otra se escribe H.nombre, y cada pieza publica al final lo suyo que usan las demás. Lo que cambia mientras
 * se usa (la pantalla abierta, el catálogo, lo que se rescata, la cola de guardado y los menús) vive solo en H.
 */
(function () {
  'use strict';

  var H = window.SigsoFinanzasHojaPiezas || (window.SigsoFinanzasHojaPiezas = {});
  var U = UIv2;

  H.x_ = null; H.cat_ = null;
  var PREF_ = (function () { try { return JSON.parse(localStorage.getItem('sigso_fin_planilla_vista') || '{}') || {}; } catch (e) { return {}; } })();
  function guardarPref() { try { localStorage.setItem('sigso_fin_planilla_vista', JSON.stringify(PREF_)); } catch (e) { /* sin almacenamiento */ } }
  // E3 «la planilla primero» (09-12-2026): el panel «Banco y grupos» y los totales con sus pasos quedan plegados hasta que
  // se abren (PREF_.lado, PREF_.totales): la tabla queda arriba y en un portátil se ven ~15 filas en vez de 4.
  function prefClases() { return (PREF_.foco ? ' fin5-foco' : '') + (PREF_.grande ? ' fin5-grande' : '') + (PREF_.lado ? ' fin7-con-lado' : ' fin5-sin-lado'); }
  var DIAS_ = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  // Color propio de cada letra de grupo (el mismo en la fila y en el panel).
  function tonoGrupo(letra) { var n = 0; String(letra || '').split('').forEach(function (ch) { n = n * 26 + (ch.charCodeAt(0) - 64); }); return (n * 47) % 360; }
  var est_ = { periodo: '', cuenta: '', datos: null, sel: { r: 0, c: 1 }, editando: null, borrador: {}, filtro: 'todas', busca: '', extras: [], temporales: [], guardados: [], ultimaFecha: '', mensaje: null };
  // 09-12-2026: al cerrarse la bóveda, lo que estaba escrito y sin guardar NO se bota: queda en memoria (nunca en el
  // navegador) y, al volver a entrar, la planilla ofrece «Recuperar» o «Descartar». Antes se perdía sin aviso.
  H.rescate_ = null;
  function rescateVacio_() { return { cuenta: est_.cuenta, periodo: est_.periodo, borrador: {}, texto: null, cambios: [], filas: [] }; }
  function rescateDe_() { if (!H.rescate_ || H.rescate_.cuenta !== est_.cuenta || H.rescate_.periodo !== est_.periodo) H.rescate_ = rescateVacio_(); return H.rescate_; }
  function rescateCuenta_(r) { return r ? Object.keys(r.borrador).length + (r.texto ? 1 : 0) + r.cambios.length + r.filas.length : 0; }
  function rescatar_() {
    if (!est_.datos) return;
    var r = H.rescate_ && H.rescate_.cuenta === est_.cuenta && H.rescate_.periodo === est_.periodo ? H.rescate_ : rescateVacio_();
    Object.assign(r.borrador, est_.borrador || {});
    var e = est_.editando;
    if (e && e.inp) {
      var z = H.lineas()[e.r], campo = COLS[e.c][0], texto = String(e.inp.value || '').trim();
      if (z && texto !== H.valorCrudo(z, campo)) {
        if (z.nueva) r.texto = { campo: campo, texto: texto };
        else if (z.f && !z.f.temp) r.cambios.push({ id: z.f.id, campo: campo, texto: texto, quien: z.f.nombre || z.f.glosa || '', fecha: z.f.fecha });
      }
    }
    if (rescateCuenta_(r)) H.rescate_ = r;
  }
  document.addEventListener('sigso-fin-cerrada', function () { try { rescatar_(); } catch (e) { /* sin planilla abierta */ } est_.datos = null; est_.borrador = {}; est_.temporales = []; est_.oferta = null; est_.editando = null; H.cerrarAc(); H.cerrarMeses(); H.cerrarAyudaCol(); });
  function rescateHtml(d) {
    var r = H.rescate_; if (!rescateCuenta_(r)) return '';
    var partes = [];
    if (r.filas.length) partes.push(r.filas.length + ' fila(s) nuevas que no alcanzaron a guardarse');
    if (Object.keys(r.borrador).length || r.texto) partes.push('la fila que estabas escribiendo' + (r.borrador.nombre ? ' (' + r.borrador.nombre + ')' : ''));
    if (r.cambios.length) partes.push(r.cambios.length + ' cambio(s) en filas: ' + r.cambios.slice(0, 3).map(function (c) { return (c.quien || corta(c.fecha)) + ' · ' + c.campo + ' «' + c.texto + '»'; }).join(', '));
    var otroMes = r.periodo !== d.periodo || r.cuenta !== d.cuenta_ref;
    return '<div class="fin2-cinta fin2-cinta--alerta sx2-entra js-f4-rescate" role="status">' + U.ico('alerta', 16) + '<span><b>Quedó sin guardar al cerrarse la bóveda' + (otroMes ? ' (en ' + txt(mesLargo(r.periodo)) + ')' : '') + ':</b> ' + txt(partes.join(' · ')) + '.</span>' +
      U.boton({ texto: otroMes ? 'Ir y recuperar' : 'Recuperar', sm: true, variante: 'primario', clase: 'js-f4-rescate-si', datos: { cap: 'REGISTRAR' } }) +
      U.boton({ texto: 'Descartar', sm: true, variante: 'fantasma', clase: 'js-f4-rescate-no' }) + '</div>';
  }
  function quitarRescateHtml() { var el = H.x_ && H.x_.raiz() && H.x_.raiz().querySelector('.js-f4-rescate'); if (el && el.parentNode) el.parentNode.removeChild(el); }
  function recuperar() {
    var r = H.rescate_; if (!r) return;
    if (r.periodo !== est_.periodo || r.cuenta !== est_.cuenta) { est_.periodo = r.periodo; est_.cuenta = r.cuenta; est_.aplicarRescate = true; H.x_.contexto({ periodo_hoja: r.periodo, cuenta_ref: r.cuenta }); H.ver(H.x_); return; }
    H.rescate_ = null; quitarRescateHtml();
    // La fila que se estaba escribiendo vuelve a la fila nueva: se revisa y se guarda con Enter, como siempre.
    est_.borrador = Object.assign({}, r.borrador);
    if (r.texto) { var v = H.interpretar(r.texto.campo, r.texto.texto, null); if (v !== null && v !== '') est_.borrador[r.texto.campo] = v; }
    // Las filas nuevas que estaban guardándose y los cambios en filas existentes se guardan en orden.
    r.filas.forEach(function (campos) {
      H.encolar(function () { return H.x_.api('finanzasHojaGuardar', { cuenta_ref: r.cuenta, campos: campos }).then(function (res) { if (!res || !res.ok) { r.filas.length = 0; error(res, 'No se pudo anotar una fila recuperada.'); } else est_.guardados.push(res.data.id); }); });
    });
    r.cambios.forEach(function (c) {
      var f = (est_.datos.filas || []).filter(function (x) { return x.id === c.id; })[0];
      if (!f) { H.x_.aviso('Una fila cambió de mes o ya no está: no se recuperó «' + c.texto + '».', 'alerta'); return; }
      var v2 = c.campos ? null : H.interpretar(c.campo, c.texto, null);
      var campos = c.campos || {}; if (!c.campos) { if (v2 === null) return; campos[c.campo] = v2; }
      H.encolar(function () { return H.x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: campos }).then(function (res) { if (!res || !res.ok) { error(res, 'No se pudo guardar un cambio recuperado.'); return; } est_.guardados.push(f.id); }); });
    });
    H.repintarHoja();
    H.seleccionar(H.lineas().length - 1, 0, true);
    H.x_.aviso('Se recuperó lo que quedó sin guardar. Revisa la fila nueva y guárdala con Enter.', 'exito');
  }

  var COLS = [['fecha', 'Fecha'], ['nombre', 'Nombre'], ['obs', 'OBS'], ['plan', 'Plan de cuenta'], ['monto', 'Monto'], ['grupo', 'Grupo'], ['fact', 'N° fact.'], ['glosa', 'Detalle banco']];
  var ATAJO_OBS = { A: 'ABONO', R: 'ABONO RENTA', I: 'IVA', M: 'IMPOSICIONES', S: 'SALDO', P: 'PENDIENTE' };
  var AYUDA_OBS = { ABONO: 'honorario si entra · gasto si sale', 'ABONO RENTA': 'honorario de renta', IVA: 'dinero del cliente para su IVA', IMPOSICIONES: 'dinero del cliente para imposiciones', SALDO: 'dinero del cliente a su favor', PENDIENTE: 'dinero del cliente por resolver' };
  // Ayuda de cada columna (el «?» de la cabecera): qué va, cómo se escribe y un ejemplo, en palabras simples.
  var AYUDA_COL = {
    fecha: { t: 'Fecha', que: 'El día en que pasó el dinero.', como: ['Escribe solo el día (12) o día y mes (12-09).', 'Si el banco lo registró un día después, igual se une: se aceptan 3 días hábiles de diferencia.'] },
    nombre: { t: 'Nombre', que: 'Quién mandó el dinero o a quién se le pagó.', como: ['El cliente, o el gasto: ARRIENDO, SUELDO, CAJA CHICA…', 'Escríbelo siempre igual para el mismo cliente: al escribir, SIGSO te ofrece los nombres ya usados.'] },
    obs: { t: 'OBS · de quién es el dinero', que: 'Dice si el dinero es de la empresa o del cliente. Es lo más importante de la fila.', como: ['<b>ABONO</b>: de la empresa. Si entra es un honorario; si sale, un gasto.', '<b>ABONO RENTA</b>: honorario de renta.', '<b>IVA</b> / <b>IMPOSICIONES</b>: dinero que el cliente manda para pagar su IVA o sus imposiciones.', '<b>SALDO</b>: dinero del cliente que queda a su favor.', '<b>PENDIENTE</b>: dinero del cliente que todavía no se sabe qué es.', 'Atajo: escribe una letra (A, R, I, M, S o P).'] },
    plan: { t: 'Plan de cuenta', que: 'En qué se gastó el dinero (o por qué entró).', como: ['Es <b>obligatorio en los gastos</b> (OBS ABONO y monto negativo): Sueldos, Arriendo Mensual, Comisión Banco, Caja Chica, Cuentas Básicas…', 'Con él se arma el FLUJO y los informes. Si falta, la fila queda «por completar».', 'SIGSO te sugiere uno cuando lo reconoce: Enter lo acepta.'] },
    monto: { t: 'Monto', que: 'Cuánto entró o salió de la cuenta.', como: ['<b class="fin2-pos">+ verde</b>: entró dinero.', '<b class="fin2-neg">− rojo</b>: salió dinero.', 'Al escribir: 450.000 si entró, −450.000 si salió.'] },
    grupo: { t: 'Grupo', que: 'Junta el dinero que mandó un cliente con lo que se pagó por él (lo que hacía UNITARIO).', como: ['La letra es solo un nombre, como las columnas del Excel: A, B… Z y después AA, AB, AC… <b>No significa otra cosa.</b>', 'Todas las filas con la misma letra son del mismo cliente. Al tocar una, se marcan las demás de su grupo.', 'Lo que sobra (entró − salió) se decide en el panel «Grupos de fondos».'] },
    fact: { t: 'N° factura', que: 'El número de la factura que paga este abono.', como: ['Así la cobranza la marca como pagada.', 'Si paga varias: 1052-1053.'] },
    glosa: { t: 'Detalle banco', que: 'Lo que dice la cartola del banco.', como: ['Viene del banco, no se escribe. Ayuda a saber quién es.'] },
    saldo: { t: 'Saldo', que: 'Lo que había en la cuenta después de este movimiento.', como: ['Lo informa el banco, no se escribe.'] },
    que: { t: 'Qué es', que: 'Lo que SIGSO entiende de la fila con su OBS y su monto. No se escribe.', como: ['<span class="fin2-pos">Honorario</span>: entró y es de la empresa.', '<span class="fin2-neg">Gasto</span>: salió y es de la empresa.', '<span class="fin4-que--info">Fondos cliente</span>: IVA, imposiciones, saldo…', 'En <b class="fin4-que--alerta">naranjo</b>, lo que falta (por ejemplo «falta el plan»). Tócalo y SIGSO te lleva a la celda para completarlo.'] },
    paso: { t: 'Cuenta de paso', que: 'El BCI recibe todo el dinero de los clientes. Desde ahí se pagan sus IVA e imposiciones y los honorarios se traspasan a la cuenta de la empresa: al cierre debe quedar en $0.', como: ['<b>Honorarios por traspasar</b>: ABONO + ABONO RENTA que todavía no se pasan a la cuenta de la empresa.', '<b>Dinero de clientes por pagar</b>: lo que mandaron para su IVA o imposiciones y aún no se paga, o lo que quedó a su favor.', 'El traspaso se anota con el plan <b>Traspaso a cuenta empresa</b>: no es gasto.'] },
    banco: { t: 'Banco', que: 'Si la fila ya coincide con la cartola.', como: ['<b>en banco</b>: coincide con la cartola.', '<b>esperando</b>: anotada; falta que llegue la cartola.', '<b>falta anotar</b>: el banco la trae y nadie la anotó.'] }
  };
  // Plan de cuenta que se reconoce por el nombre o el detalle del banco (solo sugerencia: se acepta con Enter).
  var CLAVES_PLAN = [[/COMISION/, 'Comisión Banco'], [/CAJA CHICA/, 'Caja Chica'], [/CUENTAS? BASICAS|\bENEL\b|AGUAS ANDINAS|METROGAS|ENTEL|MOVISTAR/, 'Cuentas Básicas'],
    [/ARRIENDO/, 'Arriendo Mensual'], [/SUELDO|REMUNERA/, 'Sueldos'], [/ANTICIPO/, 'Anticipos'], [/FINIQUITO/, 'Finiquitos'], [/PATENTE/, 'Patente Comercial'],
    [/PREVIRED|IMPOSICION/, 'Imposiciones'], [/CONVENIO/, 'Convenios'], [/\bIVA\b|TESORERIA/, 'IVA'], [/HOSTING|SERVIDOR/, 'Servidores y Sistemas']];
  // Letras de grupo como las columnas del Excel: A…Z, AA…AZ, BA…
  function letraGrupo(n) { var s = ''; n += 1; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  var QUE_TONO = { ing: 'ok', gas: 'critico', fon: 'info', tra: 'neutro', rev: 'alerta', falta: 'alerta' };
  var DECIS = [['PENDIENTE', 'PENDIENTE · sigue abierto'], ['ABONO', 'ABONO · se cobra como honorario'], ['ABONO RENTA', 'ABONO RENTA · honorario de renta'], ['SALDO', 'SALDO · queda a favor del cliente']];
  var MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function plata(n, cero) { var v = Math.round(Number(n) || 0); if (!v && cero !== undefined) return cero; return (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('es-CL'); }
  function corta(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '-' + p[1] : ''; }
  function mesCorto(p) { var a = String(p || '').split('-'); return a.length === 2 ? MESES_[Number(a[1]) - 1].slice(0, 3) + ' ' + a[0].slice(2) : p; }
  function mesLargo(p) { var a = String(p || '').split('-'); return a.length === 2 ? MESES_[Number(a[1]) - 1] + ' ' + a[0] : p; }
  function hoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
  function leerMonto(s) { var t = String(s == null ? '' : s).replace(/\s|\$|CLP/gi, ''); var neg = /^\(.*\)$/.test(t) || /^[-−]/.test(t); t = t.replace(/[()\-−+]/g, '').replace(/\./g, '').replace(',', '.'); if (!t || isNaN(Number(t))) return null; var n = Math.round(Number(t)); return neg ? -n : n; }
  function leerFecha(s, mes) {
    var t = String(s || '').trim(), m;
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    if ((m = /^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/.exec(t))) { var a = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : mes.slice(0, 4); return a + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
    if ((m = /^(\d{1,2})$/.exec(t)) && Number(m[1]) >= 1 && Number(m[1]) <= 31) return mes + '-' + ('0' + m[1]).slice(-2);
    return null;
  }
  function puede(cap) { return !!(H.cat_ && (H.cat_.capacidades || []).indexOf(cap) !== -1); }
  function error(r, msg) { H.x_.aviso((r && r.message) || msg, 'error'); }
  function norm(s) { return String(s == null ? '' : s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function iniciales(n) { var p = String(n || '?').replace(/\b(SPA|LTDA|S\.?A\.?|EIRL|Y|DE|DEL|LA|EL)\b/gi, ' ').trim().split(/\s+/); return ((p[0] || '?')[0] + ((p[1] || '')[0] || '')).toUpperCase(); }

  // ---- movimiento: cifras que corren, barras que crecen, el indicador de mes que se desliza --------------
  // Cada valor recuerda el anterior (por clave): al corregir una fila, los totales corren desde lo que había.
  var CIRC = 213.63; // 2πr del anillo (r = 34)
  var previo_ = {}, indPrev_ = null;
  function reducido() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function crece(clave, pct, prop) {
    pct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    var a = previo_['c|' + clave]; previo_['c|' + clave] = pct;
    if (a === undefined || reducido()) a = reducido() ? pct : 0;
    var ini = prop === 'anillo' ? 'stroke-dashoffset:' + (CIRC * (1 - a / 100)).toFixed(2) : prop + ':' + a + '%';
    return ' style="' + ini + '" data-crece="' + prop + '" data-v="' + pct + '"';
  }
  function cuenta(clave, v, fmt) {
    return '<span class="fin5-num" data-clave="' + txt(clave) + '" data-fin="' + (Number(v) || 0) + '" data-fmt="' + (fmt || '$') + '">' + formatear(fmt || '$', Number(v) || 0) + '</span>';
  }
  function formatear(fmt, v) { return fmt === 'n' ? String(Math.round(v)) : fmt === '%' ? Math.round(v) + '%' : plata(v); }
  function activar(raiz) {
    if (!raiz) return;
    var red = reducido();
    Array.prototype.forEach.call(raiz.querySelectorAll('.fin5-num[data-clave]'), function (el) {
      var clave = 'n|' + el.getAttribute('data-clave'), fin = Number(el.getAttribute('data-fin')) || 0, fmt = el.getAttribute('data-fmt');
      var ini = previo_[clave]; previo_[clave] = fin;
      if (ini === fin) return;
      var card = el.closest('.fin5-kpi'); if (card && ini !== undefined) { card.classList.remove('fin5-pulso'); void card.offsetWidth; card.classList.add('fin5-pulso'); }
      if (red) return;
      if (ini === undefined) ini = 0;
      var t0 = 0, dur = 750;
      function paso(t) { if (!t0) t0 = t; var q = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - q, 3); el.textContent = formatear(fmt, ini + (fin - ini) * e); if (q < 1 && el.isConnected) requestAnimationFrame(paso); else el.textContent = formatear(fmt, fin); }
      el.textContent = formatear(fmt, ini);
      requestAnimationFrame(paso);
    });
    var crecen = raiz.querySelectorAll('[data-crece]');
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      Array.prototype.forEach.call(crecen, function (el) {
        var v = Number(el.getAttribute('data-v')), prop = el.getAttribute('data-crece');
        if (prop === 'anillo') el.style.strokeDashoffset = (CIRC * (1 - v / 100)).toFixed(2); else el.style[prop] = v + '%';
      });
    }); });
    moverIndicador(raiz);
  }
  function moverIndicador(raiz) {
    var cont = raiz.querySelector('.fin5-meses'); if (!cont) return;
    var ind = cont.querySelector('.fin5-meses__ind'), sel = cont.querySelector('[aria-selected="true"]'); if (!ind || !sel) return;
    var fin = { x: sel.offsetLeft, w: sel.offsetWidth };
    if (indPrev_ && !reducido()) { ind.style.transition = 'none'; ind.style.transform = 'translateX(' + indPrev_.x + 'px)'; ind.style.width = indPrev_.w + 'px'; void ind.offsetWidth; ind.style.transition = ''; }
    ind.style.transform = 'translateX(' + fin.x + 'px)'; ind.style.width = fin.w + 'px'; ind.style.opacity = '1';
    indPrev_ = fin;
  }
  function kpi(o, i) {
    var v = o.v;
    return '<article class="fin5-kpi fin5-kpi--' + (o.tono || 'neutro') + ' fin5-entra" style="--i:' + i + '">' +
      '<div class="fin5-kpi__cab"><span class="fin5-kpi__ico">' + U.ico(o.ico || 'dinero', 16) + '</span><span class="fin5-kpi__t">' + txt(o.t) + '</span></div>' +
      '<b class="fin5-kpi__v' + (typeof v === 'number' && v < 0 ? ' fin2-neg' : '') + '">' + (v === null || v === undefined ? txt(o.vacio || '—') : cuenta(o.clave, v, o.fmt)) + '</b>' +
      (o.barra || '') + (o.sub ? '<small class="fin5-kpi__sub">' + txt(o.sub) + '</small>' : '') + '</article>';
  }
  function vacioHtml(ico, titulo, texto, accion) { return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico(ico, 26) + '</span><h3>' + txt(titulo) + '</h3><p>' + txt(texto) + '</p>' + (accion || '') + '</div>'; }

  // La planilla del mes (filas, resumen y grupos) en Excel, como la hoja BANCOS.
  function descargarExcel(b) {
    b.disabled = true;
    H.x_.api('finanzasExportar', { tipo: 'planilla', formato: 'xlsx', filtros: { periodo: est_.periodo, cuenta_ref: est_.cuenta } }).then(function (r) {
      b.disabled = false;
      if (!r || !r.ok) { error(r, 'No se pudo descargar.'); return; }
      var bin = atob(r.data.base64), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([u], { type: r.data.mime }));
      var a = document.createElement('a'); a.href = url; a.download = r.data.nombre; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    });
  }

  // Lo que usan las otras piezas.
  H.ATAJO_OBS = ATAJO_OBS;
  H.AYUDA_COL = AYUDA_COL;
  H.AYUDA_OBS = AYUDA_OBS;
  H.CLAVES_PLAN = CLAVES_PLAN;
  H.COLS = COLS;
  H.DECIS = DECIS;
  H.DIAS_ = DIAS_;
  H.MESES_ = MESES_;
  H.PREF_ = PREF_;
  H.QUE_TONO = QUE_TONO;
  H.activar = activar;
  H.corta = corta;
  H.crece = crece;
  H.cuenta = cuenta;
  H.descargarExcel = descargarExcel;
  H.error = error;
  H.est_ = est_;
  H.guardarPref = guardarPref;
  H.hoy = hoy;
  H.iniciales = iniciales;
  H.kpi = kpi;
  H.leerFecha = leerFecha;
  H.leerMonto = leerMonto;
  H.letraGrupo = letraGrupo;
  H.mesCorto = mesCorto;
  H.mesLargo = mesLargo;
  H.norm = norm;
  H.plata = plata;
  H.prefClases = prefClases;
  H.puede = puede;
  H.quitarRescateHtml = quitarRescateHtml;
  H.recuperar = recuperar;
  H.reducido = reducido;
  H.rescateDe_ = rescateDe_;
  H.rescateHtml = rescateHtml;
  H.tonoGrupo = tonoGrupo;
  H.txt = txt;
  H.vacioHtml = vacioHtml;
})();
