/**
 * finanzas-hoja-v4.js — La planilla del banco (Finanzas v4, 22-10-2026; backend/logica/finanzasHoja.js).
 *
 * Se llena como el Excel BANCOS: una hoja por cuenta y mes, celdas que se escriben con el teclado
 * (Enter, Tab, flechas, Supr) y filas que se pegan desde Excel. Columnas: fecha, nombre, OBS, plan de
 * cuenta, monto (+ entra / − sale), grupo (la letra reemplaza la fórmula de UNITARIO) y N° de factura.
 * Lo que trae la cartola y nadie anotó aparece en naranjo dentro de la misma hoja.
 *
 * Arriba, el resumen como en el Excel (ABONO, ABONO RENTA, gastos, SALDO, PENDIENTE, TOTAL) y el banco.
 * Además, tres reportes que salen solos de la hoja: FLUJO (como SIGECO), saldo por cliente y cobranza.
 */
(function () {
  'use strict';

  var U = UIv2;
  var x_ = null, cat_ = null;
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
  var rescate_ = null;
  function rescateVacio_() { return { cuenta: est_.cuenta, periodo: est_.periodo, borrador: {}, texto: null, cambios: [], filas: [] }; }
  function rescateDe_() { if (!rescate_ || rescate_.cuenta !== est_.cuenta || rescate_.periodo !== est_.periodo) rescate_ = rescateVacio_(); return rescate_; }
  function rescateCuenta_(r) { return r ? Object.keys(r.borrador).length + (r.texto ? 1 : 0) + r.cambios.length + r.filas.length : 0; }
  function rescatar_() {
    if (!est_.datos) return;
    var r = rescate_ && rescate_.cuenta === est_.cuenta && rescate_.periodo === est_.periodo ? rescate_ : rescateVacio_();
    Object.assign(r.borrador, est_.borrador || {});
    var e = est_.editando;
    if (e && e.inp) {
      var z = lineas()[e.r], campo = COLS[e.c][0], texto = String(e.inp.value || '').trim();
      if (z && texto !== valorCrudo(z, campo)) {
        if (z.nueva) r.texto = { campo: campo, texto: texto };
        else if (z.f && !z.f.temp) r.cambios.push({ id: z.f.id, campo: campo, texto: texto, quien: z.f.nombre || z.f.glosa || '', fecha: z.f.fecha });
      }
    }
    if (rescateCuenta_(r)) rescate_ = r;
  }
  document.addEventListener('sigso-fin-cerrada', function () { try { rescatar_(); } catch (e) { /* sin planilla abierta */ } est_.datos = null; est_.borrador = {}; est_.temporales = []; est_.oferta = null; est_.editando = null; cerrarAc(); cerrarMeses(); cerrarAyudaCol(); });
  function rescateHtml(d) {
    var r = rescate_; if (!rescateCuenta_(r)) return '';
    var partes = [];
    if (r.filas.length) partes.push(r.filas.length + ' fila(s) nuevas que no alcanzaron a guardarse');
    if (Object.keys(r.borrador).length || r.texto) partes.push('la fila que estabas escribiendo' + (r.borrador.nombre ? ' (' + r.borrador.nombre + ')' : ''));
    if (r.cambios.length) partes.push(r.cambios.length + ' cambio(s) en filas: ' + r.cambios.slice(0, 3).map(function (c) { return (c.quien || corta(c.fecha)) + ' · ' + c.campo + ' «' + c.texto + '»'; }).join(', '));
    var otroMes = r.periodo !== d.periodo || r.cuenta !== d.cuenta_ref;
    return '<div class="fin2-cinta fin2-cinta--alerta sx2-entra js-f4-rescate" role="status">' + U.ico('alerta', 16) + '<span><b>Quedó sin guardar al cerrarse la bóveda' + (otroMes ? ' (en ' + txt(mesLargo(r.periodo)) + ')' : '') + ':</b> ' + txt(partes.join(' · ')) + '.</span>' +
      U.boton({ texto: otroMes ? 'Ir y recuperar' : 'Recuperar', sm: true, variante: 'primario', clase: 'js-f4-rescate-si', datos: { cap: 'REGISTRAR' } }) +
      U.boton({ texto: 'Descartar', sm: true, variante: 'fantasma', clase: 'js-f4-rescate-no' }) + '</div>';
  }
  function quitarRescateHtml() { var el = x_ && x_.raiz() && x_.raiz().querySelector('.js-f4-rescate'); if (el && el.parentNode) el.parentNode.removeChild(el); }
  function recuperar() {
    var r = rescate_; if (!r) return;
    if (r.periodo !== est_.periodo || r.cuenta !== est_.cuenta) { est_.periodo = r.periodo; est_.cuenta = r.cuenta; est_.aplicarRescate = true; x_.contexto({ periodo_hoja: r.periodo, cuenta_ref: r.cuenta }); ver(x_); return; }
    rescate_ = null; quitarRescateHtml();
    // La fila que se estaba escribiendo vuelve a la fila nueva: se revisa y se guarda con Enter, como siempre.
    est_.borrador = Object.assign({}, r.borrador);
    if (r.texto) { var v = interpretar(r.texto.campo, r.texto.texto, null); if (v !== null && v !== '') est_.borrador[r.texto.campo] = v; }
    // Las filas nuevas que estaban guardándose y los cambios en filas existentes se guardan en orden.
    r.filas.forEach(function (campos) {
      encolar(function () { return x_.api('finanzasHojaGuardar', { cuenta_ref: r.cuenta, campos: campos }).then(function (res) { if (!res || !res.ok) { r.filas.length = 0; error(res, 'No se pudo anotar una fila recuperada.'); } else est_.guardados.push(res.data.id); }); });
    });
    r.cambios.forEach(function (c) {
      var f = (est_.datos.filas || []).filter(function (x) { return x.id === c.id; })[0];
      if (!f) { x_.aviso('Una fila cambió de mes o ya no está: no se recuperó «' + c.texto + '».', 'alerta'); return; }
      var v2 = c.campos ? null : interpretar(c.campo, c.texto, null);
      var campos = c.campos || {}; if (!c.campos) { if (v2 === null) return; campos[c.campo] = v2; }
      encolar(function () { return x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: campos }).then(function (res) { if (!res || !res.ok) { error(res, 'No se pudo guardar un cambio recuperado.'); return; } est_.guardados.push(f.id); }); });
    });
    repintarHoja();
    seleccionar(lineas().length - 1, 0, true);
    x_.aviso('Se recuperó lo que quedó sin guardar. Revisa la fila nueva y guárdala con Enter.', 'exito');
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
  function puede(cap) { return !!(cat_ && (cat_.capacidades || []).indexOf(cap) !== -1); }
  function error(r, msg) { x_.aviso((r && r.message) || msg, 'error'); }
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
    x_.api('finanzasExportar', { tipo: 'planilla', formato: 'xlsx', filtros: { periodo: est_.periodo, cuenta_ref: est_.cuenta } }).then(function (r) {
      b.disabled = false;
      if (!r || !r.ok) { error(r, 'No se pudo descargar.'); return; }
      var bin = atob(r.data.base64), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([u], { type: r.data.mime }));
      var a = document.createElement('a'); a.href = url; a.download = r.data.nombre; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    });
  }

  function ver(x) {
    x_ = x; enlazar();
    var c = x.contexto();
    est_.periodo = c.periodo_hoja || est_.periodo || '';
    est_.cuenta = c.cuenta_ref || est_.cuenta || '';
    est_.extras = c.meses_extra || est_.extras || [];
    est_.editando = null; cerrarAc();
    var t = x.turno();
    // Ya en la planilla (cambio de mes o de cuenta): se atenúa lo que hay y se reemplaza al llegar, sin pantalla en blanco.
    var montada = cuerpoPlanilla();
    if (montada) montada.classList.add('fin5-cargando'); else x.pagina(x.cab('planilla') + U.esqueleto('tabla', 14));
    Promise.all([x.catalogo(), x.api('finanzasHoja', { periodo: est_.periodo, cuenta_ref: est_.cuenta })]).then(function (rs) {
      if (!x.vigente(t)) return;
      cat_ = rs[0];
      var r = rs[1];
      if (!r || !r.ok) { if (r && !r.boveda_cerrada) x.pagina(x.cab('planilla') + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir la planilla', texto: (r && r.message) || '', accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>' }) })); return; }
      tomar(r.data);
      pintar(true);
      seleccionar(lineas().length - 1, editable() ? 0 : 1, true);
      if (est_.aplicarRescate) { est_.aplicarRescate = false; if (rescate_ && rescate_.periodo === est_.periodo && rescate_.cuenta === est_.cuenta) recuperar(); return; }
      // v6: «El mes» pide un paso (anotar, completar, grupos, cuadrar): se abre ahí directo, sin el recorrido.
      var paso = x.contexto().paso_hoja;
      if (paso) { x.contexto({ paso_hoja: '' }); setTimeout(function () { if (cuerpoPlanilla()) irPaso(paso); }, 80); return; }
      if (r.data.filas && r.data.filas.length) setTimeout(function () { if (cuerpoPlanilla()) tour(false); }, 1100);
    });
  }
  function cuerpoPlanilla() { var r = x_ && x_.raiz(); return r ? r.querySelector('.fin5[data-vista="planilla"]') : null; }
  function tomar(d) { (d.filas || []).forEach(function (f, k) { f._n = k + 1; }); est_.datos = d; est_.temporales = []; est_.periodo = d.periodo; est_.cuenta = d.cuenta_ref; x_.contexto({ periodo_hoja: d.periodo, cuenta_ref: d.cuenta_ref }); }
  // Tras guardar: se piden los datos y se cambian solo las partes que cambiaron (sin repintar la página).
  function recargar(enfocarId, col, destello) {
    var x = x_, t = x_.turno();
    return x_.api('finanzasHoja', { periodo: est_.periodo, cuenta_ref: est_.cuenta }).then(function (r) {
      if (!x.vigente(t) || !r || !r.ok) return;
      tomar(r.data);
      if (!cuerpoPlanilla()) { pintar(false); return; }
      parchar([].concat(destello || [], enfocarId || []));
      var l = lineas(), i = enfocarId ? l.findIndex(function (z) { return z.f && z.f.id === enfocarId; }) : -1;
      if (!est_.editando) seleccionar(i === -1 ? Math.min(est_.sel.r, l.length - 1) : i, col === undefined ? est_.sel.c : col, true);
    });
  }
  function editable() { return puede('REGISTRAR') && est_.datos && !est_.datos.cerrado && est_.datos.cuenta_ref; }
  // Las líneas de la hoja: las filas del servidor, las que se están guardando y la fila nueva al final.
  function lineas() {
    var l = (est_.datos.filas || []).filter(function (f) { return pasaFiltro(f) && pasaBusca(f); }).map(function (f) { return { f: f }; });
    (est_.temporales || []).forEach(function (f) { l.push({ f: f }); });
    if (editable()) l.push({ nueva: true });
    return l;
  }
  // Filtros de la planilla (solo cambian lo que se ve; los totales siguen siendo del mes completo).
  var FILTROS = [['todas', 'Todas'], ['falta', 'Falta anotar'], ['completar', 'Por completar'], ['factura', 'Factura sugerida'], ['esperando', 'Esperan cartola'], ['ok', 'En el banco']];
  function pasaFiltro(f, k) {
    k = k || est_.filtro;
    if (k === 'falta') return f.banco === 'falta';
    if (k === 'completar') return !!(f.que && (f.que.k === 'rev' || / · sin /.test(f.que.t)));
    if (k === 'esperando') return f.banco === 'esperando';
    if (k === 'factura') return !!(f.sug_fact && !f.fact);
    if (k === 'ok') return f.banco === 'ok';
    return true;
  }
  function pasaBusca(f) {
    var q = norm(est_.busca).trim(); if (!q) return true;
    var digitos = q.replace(/[^0-9]/g, '');
    var h = norm([f.nombre, f.obs, f.plan, f.glosa, f.fact, f.grupo, f.cliente, f.nota].join(' '));
    return h.indexOf(q) !== -1 || (digitos.length >= 3 && String(Math.abs(f.monto)).indexOf(digitos) !== -1);
  }

  function pintar(animar) {
    var d = est_.datos;
    var acciones = (editable() ? U.boton({ texto: 'Pegar desde Excel', icono: 'copiar', sm: true, variante: 'secundario', clase: 'js-f4-pegar' }) : '') +
      (d.cuenta_ref && d.filas.length ? U.boton({ texto: 'Descargar Excel', icono: 'descargar', sm: true, variante: 'secundario', clase: 'js-f4-excel', datos: { cap: 'EXPORTAR' } }) : '') +
      U.boton({ texto: 'Subir cartola', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f4-cargar', datos: { cap: 'REGISTRAR' } });
    if (est_.filtro !== 'todas' && !d.filas.some(function (f) { return pasaFiltro(f); })) est_.filtro = 'todas';
    var interior = d.cuentas.length ? barraHtml(d, mesesVisibles(d)) + resumenHtml(d) +
        '<div class="fin7-totales js-f7-totales"' + (PREF_.totales ? '' : ' hidden') + '>' + caminoHtml(d) + kpisHtml(d) + '</div>' +
        '<div class="fin5-planilla-env' + prefClases() + '"><div class="fin5-planilla"><div class="fin5-principal">' + rescateHtml(d) + guiaHtml(d) + hojaHtml(d, animar) + '</div>' +
        '<aside class="fin5-lado" id="fin7-lado" aria-label="Banco y grupos"><div class="fin7-lado__cab"><h2>Banco y grupos</h2><button type="button" class="fin7-lado__cerrar js-f7-lado" aria-label="Cerrar el panel">' + U.ico('equis', 16) + '</button></div>' +
        bancoHtml(d) + pasoHtml(d) + gruposHtml(d) + atajosHtml() + '</aside></div></div>'
      : vacioHtml('subir', 'Todavía no hay una cuenta del banco', 'Sube la primera cartola del banco: con ella se crea la cuenta y empieza la planilla.', U.boton({ texto: 'Subir cartola', icono: 'subir', variante: 'primario', clase: 'js-f4-cargar' }));
    var c = cuerpoPlanilla();
    if (c) {
      // Misma pantalla: solo cambia el cuerpo (la cabecera y la columna de navegación no se tocan ni se animan de nuevo).
      c.setAttribute('data-quieto', '1');
      c.innerHTML = interior;
      c.classList.remove('fin5-cargando');
      if (est_.accPrevias !== acciones) {
        var tmp = document.createElement('div'); tmp.innerHTML = x_.cab('planilla', acciones);
        var nuevas = tmp.querySelector('.sx2-cabecera__acciones'), viejas = x_.raiz().querySelector('.sx2-cabecera__acciones');
        if (nuevas && viejas) viejas.innerHTML = nuevas.innerHTML;
      }
    } else x_.pagina(x_.cab('planilla', acciones) + '<div class="sx2-pagina__cuerpo fin4 fin5" data-vista="planilla">' + interior + '</div>');
    est_.accPrevias = acciones;
    x_.aplicarCapacidades(x_.raiz());
    activar(cuerpoPlanilla() || x_.raiz());
    observarResumen();
    if (d.cuentas.length) celebrar(d);
    var sel = x_.raiz().querySelector('.fin5-mes[aria-selected="true"]'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  // Meses en las pestañas: los que tienen datos, los que se abrieron a mano y el elegido.
  function mesesVisibles(d) {
    var m = {}; (d.meses || []).concat(est_.extras || [], [d.periodo]).forEach(function (p) { if (/^\d{4}-\d{2}$/.test(p)) m[p] = 1; });
    return Object.keys(m).sort();
  }
  function barraHtml(d, meses) {
    // E3: el mes con flechas (antes, una pestaña por mes); el nombre abre la lista de meses («+ Mes»).
    var k = meses.indexOf(d.periodo), ant = k > 0 ? meses[k - 1] : '', sig = k >= 0 && k < meses.length - 1 ? meses[k + 1] : '';
    var sinDatos = (d.meses_con_datos || d.meses || []).indexOf(d.periodo) === -1;
    return '<div class="fin5-barra fin7-barra fin5-entra" style="--i:0">' +
      '<div class="fin7-mes" role="group" aria-label="Mes">' +
        '<button type="button" class="fin7-mes__flecha js-f4-mes" data-mes="' + ant + '"' + (ant ? ' aria-label="Mes anterior: ' + txt(mesLargo(ant)) + '"' : ' disabled aria-label="No hay mes anterior"') + '>‹</button>' +
        '<button type="button" class="fin7-mes__nombre js-f5-mes-mas" aria-haspopup="dialog" title="Elegir otro mes"' + (sinDatos ? ' data-vacio="1"' : '') + '>' + txt(mesLargo(d.periodo)) + '</button>' +
        '<button type="button" class="fin7-mes__flecha js-f4-mes" data-mes="' + sig + '"' + (sig ? ' aria-label="Mes siguiente: ' + txt(mesLargo(sig)) + '"' : ' disabled aria-label="No hay mes siguiente"') + '>›</button></div>' +
      (d.cuentas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f4-cuenta" aria-label="Cuenta del banco">' + d.cuentas.map(function (c) { return '<option value="' + txt(c.id) + '"' + (c.id === d.cuenta_ref ? ' selected' : '') + '>' + txt(c.empresa + ' · ' + c.nombre) + '</option>'; }).join('') + '</select></label>'
        : (d.cuentas[0] ? '<span class="fin5-pildora fin5-pildora--suave">' + U.ico('empresa', 14) + txt(d.cuentas[0].empresa + ' · ' + d.cuentas[0].nombre) + '</span>' : '')) +
      (d.cerrado ? '<span class="fin5-pildora fin5-pildora--neutro">' + U.ico('candado', 14) + 'Mes cerrado</span><button type="button" class="fin5-mini fin5-mini--acento js-f5-portada">' + U.ico('documento', 13) + 'Portada del mes</button>' : '') +
      filtrosHtml(d) +
    '</div>';
  }
  // E3: una línea con lo esencial del mes; «Ver totales y pasos» despliega las tarjetas y el camino de 6 pasos.
  function resumenHtml(d) {
    var t = d.totales || {}, e = d.estado || {}, c = d.cartola, cuadra = !!c && !e.falta && !e.esperando;
    var comp = d.filas.filter(function (f) { return pasaFiltro(f, 'completar'); }).length, ga = gruposAbiertos(d).length;
    var act = caminoPasos(d).filter(function (p) { return !p.hecho; })[0];
    var pend = [e.falta ? e.falta + ' por anotar' : '', comp ? comp + ' por completar' : '', ga ? ga + (ga === 1 ? ' grupo abierto' : ' grupos abiertos') : ''].filter(Boolean).join(' · ');
    return '<div class="fin7-resumen" aria-label="Resumen del mes">' +
      '<span>ABONO <b>' + txt(plata(t.ABONO)) + '</b></span><span>ABONO RENTA <b>' + txt(plata(t['ABONO RENTA'])) + '</b></span><span>TOTAL <b>' + txt(plata(t.TOTAL)) + '</b></span>' +
      '<span class="fin7-resumen__' + (cuadra ? 'ok' : c ? 'alerta' : 'neutro') + '">' + U.ico(cuadra ? 'check' : 'alerta', 13) + (cuadra ? 'Cuadra con la cartola' : c ? 'No cuadra todavía' : 'Falta la cartola') + '</span>' +
      (pend ? '<span class="fin7-resumen__alerta">' + txt(pend) + '</span>' : '') +
      '<span class="fin7-resumen__der"><button type="button" class="fin7-resumen__ver js-f7-totales-btn" aria-expanded="' + !!PREF_.totales + '"' + (act ? ' title="Ahora: ' + txt(act.t) + '"' : '') + '>' + (PREF_.totales ? 'Ocultar totales y pasos ▴' : 'Ver totales y pasos ▾') + '</button>' +
      '<button type="button" class="fin7-lado-btn js-f7-lado" aria-controls="fin7-lado" aria-expanded="' + !!PREF_.lado + '">' + U.ico('panel', 14) + 'Banco y grupos' + (ga ? ' <span class="fin7-lado-btn__n" aria-label="' + ga + ' por decidir">' + ga + '</span>' : '') + '</button></span></div>';
  }
  function kpisHtml(d) {
    var t = d.totales, e = d.estado;
    var hon = t.HONORARIOS, gas = -t.GASTOS, base = hon + gas;
    var split = base ? '<div class="fin5-split" aria-hidden="true"><span class="fin5-split__a"' + crece('split-a', hon / base * 100, 'width') + '></span><span class="fin5-split__b"' + crece('split-b', gas / base * 100, 'width') + '></span></div>' : '';
    var l = [
      { clave: 'abono', t: 'ABONO', v: t.ABONO, ico: 'dinero', tono: 'ok', sub: 'entró ' + plata(hon) + ' · gastos ' + plata(gas), barra: split },
      { clave: 'renta', t: 'ABONO RENTA', v: t['ABONO RENTA'], ico: 'recibo', tono: 'info', sub: 'honorarios de renta' },
      { clave: 'saldo', t: 'SALDO', v: t.SALDO, ico: 'persona', tono: 'info', sub: 'a favor de clientes' },
      { clave: 'pend', t: 'PENDIENTE', v: t.PENDIENTE, ico: 'reloj', tono: 'alerta', sub: 'grupos abiertos' }
    ];
    if (t.FONDOS) l.push({ clave: 'fondos', t: 'IVA e imposiciones', v: t.FONDOS, ico: 'caja', tono: 'neutro', sub: 'dinero de clientes sin grupo' });
    if (t.OTRO_MES) l.push({ clave: 'otro', t: 'De otros meses', v: t.OTRO_MES, ico: 'calendario', tono: 'neutro', sub: 'grupos que cierran en otro mes' });
    if (t.TRASPASOS) l.push({ clave: 'tras', t: 'Traspasos', v: t.TRASPASOS, ico: 'derivar', tono: 'neutro', sub: 'entre empresas del grupo' });
    if (t.SIN_COMPLETAR) l.push({ clave: 'sinc', t: 'Sin completar', v: t.SIN_COMPLETAR, ico: 'alerta', tono: 'critico', sub: (e.por_completar + e.falta) + ' fila(s) por anotar' });
    l.push({ clave: 'total', t: 'TOTAL', v: t.TOTAL, ico: 'tendencia', tono: 'acento', sub: '= neto del banco del mes' });
    // v6: las cifras del Excel BANCOS en una fila compacta (antes, tarjetas grandes que empujaban la planilla hacia abajo).
    return '<section class="fin5-kpis fin6-kpis" aria-label="Resumen del mes">' + l.map(function (o, i) { return kpi(o, i + 1); }).join('') + '</section>';
  }

  function bancoHtml(d) {
    var c = d.cartola, e = d.estado, n = e.ok + e.esperando + e.falta, p = n ? Math.round(e.ok / n * 100) : 0;
    var cuadra = c && !e.falta && !e.esperando;
    var m = !d.filas.length ? ['neutro', 'info', 'Sin movimientos en ' + txt(mesLargo(d.periodo)) + '. Escribe la primera fila o sube la cartola.']
      : !c ? ['alerta', 'reloj', '<b>Sin cartola todavía.</b> Lo anotado se comprueba cuando la subas.']
        : cuadra ? ['ok', 'check', '<b>Cuadra con la cartola.</b> Todo lo anotado está en el banco.']
          : ['alerta', 'alerta', '<b>Falta para cuadrar:</b> ' + [e.falta ? e.falta + ' del banco sin anotar' : '', e.esperando ? e.esperando + ' anotada(s) que el banco no trae' : ''].filter(Boolean).join(' · ') + '.'];
    function dato(t2, v, clave) { return '<div><dt>' + txt(t2) + '</dt><dd>' + (v === null || v === undefined ? '<span class="fin5-tenue">—</span>' : cuenta(clave, v)) + '</dd></div>'; }
    // Revisiones de la cartola: que esté completa (saldo inicial + movimientos = saldo final) y que la cadena de saldos
    // no se corte (un corte es un movimiento repetido o que falta), y lo que se ve en otro mes por su fecha.
    var notas = '';
    if (c && !c.cuadra) notas += '<div class="fin5-aviso fin5-aviso--critico">' + U.ico('alerta', 16) + '<span><b>La cartola no cuadra:</b> saldo inicial + movimientos no da el saldo final. Revisa que se haya subido completa.</span></div>';
    if (c && c.n_cortes) notas += '<div class="fin5-aviso fin5-aviso--critico">' + U.ico('alerta', 16) + '<span><b>La cadena de saldos se corta en ' + c.n_cortes + ' fila(s)</b> (la primera, ' + txt(corta(c.cortes[0].fecha)) + ' por ' + plata(c.cortes[0].monto) + '): puede haber movimientos repetidos o faltantes.' +
      (c.repetidos.length ? ' Se repiten: ' + c.repetidos.slice(0, 4).map(function (r) { return txt(corta(r.fecha)) + ' ' + plata(r.monto) + ' ×' + r.veces; }).join(', ') + '.' : '') + '</span></div>';
    if (c && c.cuadra && !c.n_cortes) notas += '<p class="fin5-nota fin5-nota--ok">' + U.ico('check', 13) + ' Cartola completa: ' + c.filas + ' movimientos, sin repetidos ni faltantes.</p>';
    var deOtro = d.filas.filter(function (f) { return f.fecha_banco && f.fecha_banco.slice(0, 7) !== d.periodo; });
    if (c && c.en_otro_mes && c.en_otro_mes.filas) notas += '<p class="fin5-nota">' + U.ico('calendario', 13) + ' ' + c.en_otro_mes.filas + ' movimiento(s) de esta cartola (' + plata(c.en_otro_mes.monto) + ') se ven en otro mes por su fecha de transacción.</p>';
    if (deOtro.length) notas += '<p class="fin5-nota">' + U.ico('calendario', 13) + ' ' + deOtro.length + ' fila(s) que el banco contabilizó en otro mes se ven aquí por su fecha.</p>';
    // Lo de los primeros días sin anotar y sin fecha de transacción: casi siempre es del último día del mes anterior.
    var ini = d.filas.filter(function (f) { return f.banco === 'falta' && !f.con_fecha_tx && !f.movida && Number(String(f.fecha).slice(8)) <= 3; });
    var ant = mesVecino(d.periodo, -1);
    var sug = ini.length && editable() ? '<div class="fin5-sugerencia"><span class="fin5-sugerencia__ico">' + U.ico('bombilla', 16) + '</span><div><b>' + ini.length + ' movimiento(s) sin anotar de los primeros días</b> (' + plata(ini.reduce(function (s, f) { return s + f.monto; }, 0)) + ') no tienen fecha de transacción. El banco suele contabilizar ahí lo del último día de ' + txt(MESES_[Number(ant.slice(5)) - 1]) + '.' +
      '<div class="fin5-sugerencia__acc"><button type="button" class="sx2-enlace js-f5-ver-ini">Ver cuáles</button><button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-f5-mover-ini" data-p="' + ant + '" data-ids="' + txt(ini.map(function (f) { return f.id; }).join(',')) + '">Pasarlos a ' + txt(mesLargo(ant)) + '</button></div></div></div>' : '';
    return '<section class="fin5-card fin5-banco fin5-entra" style="--i:3">' +
      '<header class="fin5-card__cab"><h2>Banco · cartola</h2><span class="fin5-pildora fin5-pildora--' + m[0] + '">' + (cuadra ? U.ico('check', 13) + 'Cuadra' : c ? 'Por cuadrar' : 'Sin cartola') + '</span></header>' +
      '<div class="fin5-banco__cuerpo">' +
        '<div class="fin5-anillo" role="img" aria-label="' + p + '% de las filas ya está en el banco"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="fin5-anillo__fondo" cx="40" cy="40" r="34"/><circle class="fin5-anillo__valor fin5-anillo--' + m[0] + '" cx="40" cy="40" r="34"' + crece('anillo', p, 'anillo') + '/></svg>' +
          '<div class="fin5-anillo__txt"><b>' + cuenta('anillo-p', p, '%') + '</b><small>en banco</small></div></div>' +
        '<dl class="fin5-banco__cifras">' + dato('Saldo inicial', c ? c.saldo_inicial : null, 'b-ini') + dato('Movimientos', c ? c.movimientos : null, 'b-mov') + dato('Saldo final', c ? c.saldo_final : null, 'b-fin') + '</dl>' +
      '</div>' +
      '<div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>' + e.ok + ' en banco</span><span><i class="fin5-pt fin5-pt--info"></i>' + e.esperando + ' esperando</span><span><i class="fin5-pt fin5-pt--alerta"></i>' + e.falta + ' falta anotar</span></div>' +
      '<div class="fin5-aviso fin5-aviso--' + m[0] + '">' + U.ico(m[1], 16) + '<span>' + m[2] + '</span></div>' + notas + sug +
    '</section>';
  }
  // ---- El camino del mes: los pasos para dejarlo listo, con lo que falta en cada uno ---------------
  function faltaDe(f) {
    if (!f || f.temp || !f.que) return null;
    if (f.banco === 'falta') return { t: 'Falta anotar', col: 'nombre' };
    if (f.que.t === 'Falta OBS') return { t: 'Falta la OBS', col: 'obs', tipo: 'obs' };
    if (/ · sin plan/.test(f.que.t)) return { t: f.que.t.replace(' · sin plan', ' · falta el plan'), col: 'plan', tipo: 'plan' };
    if (/ · sin nombre/.test(f.que.t)) return { t: f.que.t.replace(' · sin nombre', ' · falta el nombre'), col: 'nombre', tipo: 'nombre' };
    return null;
  }
  function gruposAbiertos(d) { return (d.grupos || []).filter(function (g) { return g.decision === 'PENDIENTE' && g.suma; }); }
  function caminoPasos(d) {
    var e = d.estado, c = d.cartola;
    var comp = d.filas.filter(function (f) { return pasaFiltro(f, 'completar'); }).length, ga = gruposAbiertos(d).length;
    var cuadra = !!c && !e.falta && !e.esperando;
    return [
      { id: 'cartola', t: 'Sube la cartola', hecho: !!c, sub: c ? 'Cargada' : 'Del banco, en Excel', guia: 'Sube la cartola del banco en Excel (botón «Subir cartola» arriba). Con ella SIGSO comprueba cada fila.' },
      { id: 'falta', t: 'Anota lo del banco', hecho: !!c && !e.falta, n: e.falta, sub: e.falta ? e.falta + ' sin anotar' : c ? 'Todo anotado' : 'Espera la cartola', guia: 'El banco trae movimientos que nadie anotó (en naranjo). Escribe quién es y la OBS: SIGSO te sugiere el nombre.' },
      { id: 'completar', t: 'Completa los datos', hecho: !comp && d.filas.length > 0, n: comp, sub: comp ? comp + ' por completar' : d.filas.length ? 'Nada pendiente' : 'Sin filas', guia: 'A algunas filas les falta un dato. En la columna «Qué es» el texto naranjo dice cuál (el plan, la OBS o el nombre): tócalo y SIGSO te lleva a la celda.' },
      { id: 'grupos', t: 'Decide los grupos', hecho: !ga, n: ga, sub: ga ? ga + ' con dinero por decidir' : 'Todos resueltos', guia: 'Hay grupos donde sobró o faltó dinero. En el panel «Grupos de fondos» elige qué pasa con lo que sobra (se cobra o queda a favor del cliente).' },
      { id: 'esperando', t: 'Cuadra con el banco', hecho: cuadra, n: e.esperando, sub: cuadra ? 'Cuadra' : e.esperando ? e.esperando + ' esperan la cartola' : 'Faltan pasos', guia: e.esperando ? 'Hay filas anotadas que el banco no trae. Si ya subiste la cartola completa, revisa su fecha o su monto.' : 'Cuando todo lo anotado esté en el banco, el mes cuadra.' },
      { id: 'cierre', t: 'Revisa y cierra', hecho: !!d.cerrado, sub: d.cerrado ? 'Cerrado' : estadoRev(d) === 'EN_REVISION' ? 'En revisión' : estadoRev(d) === 'OBSERVADO' ? 'Con observaciones' : 'Al final', guia: estadoRev(d) === 'EN_REVISION' ? 'El mes está en revisión: quien revisa lo cierra o lo devuelve con observaciones.' : 'Todo listo: toca «Revisa y cierra» para ver la revisión final, enviarlo a revisión o cerrarlo.' }
    ];
  }
  function caminoHtml(d) {
    var ed = editable(), pasos = caminoPasos(d);
    var actual = -1; pasos.forEach(function (p, i) { if (actual === -1 && !p.hecho) actual = i; });
    var listos = pasos.filter(function (p) { return p.hecho; }).length;
    var guia = actual === -1 ? 'El mes está completo y cerrado.' : pasos[actual].guia;
    // v6: una sola franja (antes una tarjeta de 6 cajas). Los pasos completos, con sus botones, viven en «El mes».
    return '<nav class="fin5-camino fin6-franja fin5-entra" style="--i:1" aria-label="Pasos para dejar listo el mes">' +
      '<ol class="fin6-franja__pasos" aria-label="' + listos + ' de ' + pasos.length + ' pasos listos">' + pasos.map(function (p, i) {
        var estado = p.hecho ? 'hecho' : i === actual ? 'actual' : 'pendiente';
        return '<li><button type="button" class="fin5-paso fin6-punto js-f5-paso" data-paso="' + p.id + '" data-estado="' + estado + '"' + (i === actual ? ' aria-current="step"' : '') + (!ed && p.id === 'cartola' ? ' disabled' : '') +
          ' title="' + txt(p.t + ': ' + p.sub) + '" aria-label="' + txt((i + 1) + '. ' + p.t + ': ' + p.sub) + '"><span class="fin5-paso__n">' + (p.hecho ? U.ico('check', 12) : i + 1) + '</span></button></li>';
      }).join('') + '</ol>' +
      '<p class="fin5-camino__guia">' + U.ico(actual === -1 ? 'check' : 'bombilla', 15) + '<span>' + (actual === -1 ? '' : '<b>Ahora: ' + txt(pasos[actual].t) + (pasos[actual].n ? ' (' + pasos[actual].n + ')' : '') + '.</b> ') + txt(guia) + '</span></p>' +
      '<span class="fin6-franja__enl"><button type="button" class="sx2-enlace js-f5-revisar">Revisar el mes</button><button type="button" class="sx2-enlace js-f6-elmes">Pasos del mes</button><button type="button" class="sx2-enlace js-f5-tour">Recorrido</button></span>' +
      estadoRevHtml(d) + '</nav>';
  }
  // Explicación sobre la tabla cuando se filtra por algo pendiente: qué significa y cómo se resuelve.
  function guiaHtml(d) {
    var f = est_.filtro, h = '';
    if (f === 'completar') {
      var cuenta_ = { plan: 0, obs: 0, nombre: 0 };
      d.filas.forEach(function (x) { var q = faltaDe(x); if (q && q.tipo) cuenta_[q.tipo]++; });
      var l = [];
      if (cuenta_.plan) l.push('<li><b>' + cuenta_.plan + ' gasto(s) sin plan de cuenta</b>: escribe en «Plan de cuenta» en qué se gastó (Sueldos, Comisión Banco, Caja Chica…). Si pones el mismo plan en varias parecidas, SIGSO te ofrece copiarlo a las demás.</li>');
      if (cuenta_.obs) l.push('<li><b>' + cuenta_.obs + ' fila(s) sin OBS</b>: escribe de quién es el dinero. Si es parte de un grupo, usa la misma OBS del resto del grupo.</li>');
      if (cuenta_.nombre) l.push('<li><b>' + cuenta_.nombre + ' fila(s) sin nombre</b>: escribe quién mandó o a quién se pagó.</li>');
      h = '<h3>Qué falta completar</h3><ul>' + l.join('') + '</ul><p>Toca el texto naranjo de «Qué es» en cada fila para ir directo a la celda.</p>';
    } else if (f === 'falta') {
      var cd = d.filas.filter(function (x) { return x.banco === 'falta' && x.sug_doc && x.sug_doc.nombre; }), seg = cd.filter(function (x) { return x.sug_doc.certeza === 'alta'; }).length;
      h = '<h3>Movimientos del banco sin anotar</h3><p>Están en la cartola y nadie los escribió en la planilla. La fecha y el monto ya vienen del banco: completa <b>quién es</b> y la <b>OBS</b>. Si el nombre aparece sugerido, Enter lo acepta.</p>' +
        (cd.length ? '<p><b>' + cd.length + ' tienen respaldo del banco</b> (historial de pagos de cuentas o transferencias recibidas): en «Qué es» se ve de quién son. Tócalo para aceptarlo' + (seg ? ', o acepta de una vez las ' + seg + ' seguras (cliente reconocido por su RUT).' : '.') + '</p>' +
          (seg && editable() ? '<p><button type="button" class="sx2-boton sx2-boton--primario sx2-boton--sm js-f5-doc-todas">' + U.ico('check', 14) + 'Aceptar las ' + seg + ' sugerencias seguras</button></p>' : '') : '');
    }
    else if (f === 'factura') {
      var segs = d.filas.filter(function (x) { return x.sug_fact && !x.fact && x.sug_fact.certeza === 'alta'; }).length, med = d.filas.filter(function (x) { return x.sug_fact && !x.fact && x.sug_fact.certeza !== 'alta'; }).length;
      h = '<h3>Abonos con su factura sugerida</h3><p>SIGSO encontró la factura que paga cada abono: mismo cliente y mismo monto' + (med ? ', o solo el mismo monto cuando paga otra persona (esas confírmalas una a una)' : '') + '. Con el N° puesto, la factura queda pagada en Cobranza. Toca la celda «N° factura» y Enter acepta la sugerencia.</p>' +
        (segs && editable() ? '<p><button type="button" class="sx2-boton sx2-boton--primario sx2-boton--sm js-f5-fact-todas">' + U.ico('check', 14) + 'Poner las ' + segs + ' sugerencias seguras</button></p>' : '');
    }
    else if (f === 'esperando') h = '<h3>Anotadas que el banco todavía no trae</h3><p>Si ya subiste la cartola completa del mes, revisa la fecha y el monto: puede haber un número mal escrito, o el banco lo registró en otro mes.</p>';
    return '<div class="fin5-guia"' + (h ? '' : ' hidden') + '>' + (h ? U.ico('bombilla', 18) + '<div>' + h + '</div>' : '') + '</div>';
  }
  /** E3: abre o cierra el panel «Banco y grupos» sin repintar la tabla. */
  function abrirLado(si) {
    PREF_.lado = !!si; guardarPref();
    var env = x_.raiz().querySelector('.fin5-planilla-env'); if (env) env.className = 'fin5-planilla-env' + prefClases();
    Array.prototype.forEach.call(x_.raiz().querySelectorAll('.fin7-lado-btn'), function (b) { b.setAttribute('aria-expanded', String(!!si)); });
    if (si) { var c = x_.raiz().querySelector('.fin7-lado__cerrar'); if (c) c.focus(); }
  }
  function irPaso(id) {
    var raiz = x_.raiz();
    if (id === 'cartola') { x_.ir('cargas'); return; }
    if (id === 'cierre') { abrirRevision(); return; }
    if (id === 'grupos') {
      if (!PREF_.lado) abrirLado(true);
      var ab = gruposAbiertos(est_.datos)[0], card = raiz.querySelector(ab ? '.fin5-grupo[data-letra="' + ab.letra + '"]' : '.fin5-grupos');
      if (card) { card.scrollIntoView({ block: 'center', behavior: reducido() ? 'auto' : 'smooth' }); card.classList.remove('fin5-resalta'); void card.offsetWidth; card.classList.add('fin5-resalta'); }
      return;
    }
    est_.filtro = est_.datos.filas.some(function (f) { return pasaFiltro(f, id); }) ? id : 'todas';
    filtrar();
    var t = raiz.querySelector('.fin5-barra'); if (t) t.scrollIntoView({ block: 'start', behavior: reducido() ? 'auto' : 'smooth' });
    var l = lineas(), i = l.findIndex(function (z) { return z.f && faltaDe(z.f); });
    if (i >= 0) { var q = faltaDe(l[i].f); seleccionar(i, colDe(q.col), true); }
  }
  // ---- Barra compacta: cuando el resumen sale de la vista, arriba queda lo esencial del mes ----------------
  function miniHtml(d) {
    if (!d.totales) return '<div class="fin5-mini-env"></div>';
    var pasos = caminoPasos(d), act = pasos.filter(function (p) { return !p.hecho; })[0];
    var t = d.totales, comp = d.filas.filter(function (f) { return pasaFiltro(f, 'completar'); }).length;
    return '<div class="fin5-mini-env"><div class="fin5-mini-barra' + (est_.miniVer ? ' fin5-mini-barra--ver' : '') + '" aria-hidden="' + !est_.miniVer + '">' +
      '<b class="fin5-mini-barra__mes">' + txt(mesLargo(d.periodo)) + '</b>' +
      '<span><small>ABONO</small>' + txt(plata(t.ABONO)) + '</span><span><small>ABONO RENTA</small>' + txt(plata(t['ABONO RENTA'])) + '</span><span><small>TOTAL</small>' + txt(plata(t.TOTAL)) + '</span>' +
      (comp ? '<span class="fin5-mini-barra__pend">' + comp + ' por completar</span>' : '') +
      (act ? '<button type="button" class="fin5-mini-barra__paso js-f5-paso" data-paso="' + act.id + '" tabindex="' + (est_.miniVer ? 0 : -1) + '">' + U.ico('bombilla', 13) + 'Ahora: ' + txt(act.t) + '</button>' : '<span class="fin5-mini-barra__ok">' + U.ico('check', 13) + 'Mes completo</span>') +
      '<button type="button" class="fin5-mini js-f5-arriba" tabindex="' + (est_.miniVer ? 0 : -1) + '" title="Volver arriba">' + U.ico('arriba', 13) + '</button></div></div>';
  }
  var io_ = null;
  function observarResumen() {
    if (io_) { io_.disconnect(); io_ = null; }
    var k = x_.raiz().querySelector('.fin5-kpis'); if (!k || !window.IntersectionObserver) return;
    io_ = new IntersectionObserver(function (es) {
      var ver = !es[0].isIntersecting && es[0].boundingClientRect.top < 0;
      if (ver === !!est_.miniVer) return;
      est_.miniVer = ver;
      var b = x_.raiz().querySelector('.fin5-mini-barra'); if (!b) return;
      b.classList.toggle('fin5-mini-barra--ver', ver); b.setAttribute('aria-hidden', String(!ver));
      Array.prototype.forEach.call(b.querySelectorAll('button'), function (x) { x.tabIndex = ver ? 0 : -1; });
    });
    io_.observe(k);
  }
  // ---- Celebraciones: un paso del camino recién logrado se anima; cuadrar el mes trae confeti ----------------
  var hechos_ = {};
  function celebrar(d) {
    var clave = d.periodo + '|' + d.cuenta_ref, ahora = caminoPasos(d).filter(function (p) { return p.hecho; }).map(function (p) { return p.id; });
    var antes = hechos_[clave]; hechos_[clave] = ahora;
    if (!antes) return;
    var nuevos = ahora.filter(function (id) { return antes.indexOf(id) === -1; });
    if (!nuevos.length) return;
    nuevos.forEach(function (id) {
      var b = x_.raiz().querySelector('.fin5-camino .js-f5-paso[data-paso="' + id + '"]'); if (!b) return;
      b.classList.remove('fin5-paso--logro'); void b.offsetWidth; b.classList.add('fin5-paso--logro');
      confeti(b, nuevos.indexOf('esperando') !== -1 || nuevos.indexOf('cierre') !== -1 ? 34 : 14);
    });
    var t = { falta: 'Todo lo del banco quedó anotado', completar: 'Todas las filas tienen sus datos', grupos: 'Grupos resueltos', esperando: '¡El mes cuadra con el banco!', cierre: '¡Mes cerrado!' };
    var ult = nuevos[nuevos.length - 1]; if (t[ult]) mensaje(t[ult]);
  }
  function confeti(el, n) {
    if (reducido() || !el) return;
    var r = el.getBoundingClientRect(), cont = document.createElement('div');
    cont.className = 'fin5-confeti'; cont.style.left = (r.left + r.width / 2) + 'px'; cont.style.top = (r.top + r.height / 2) + 'px';
    var colores = ['var(--sx-ok)', 'var(--fin)', 'var(--fin5-violeta)', 'var(--sx-alerta)', '#F43F5E'];
    for (var k = 0; k < n; k++) {
      var a = Math.random() * Math.PI * 2, dist = 40 + Math.random() * (n > 20 ? 120 : 60), sp = document.createElement('i');
      sp.style.cssText = '--dx:' + Math.round(Math.cos(a) * dist) + 'px;--dy:' + Math.round(Math.sin(a) * dist - 30) + 'px;--r:' + Math.round(Math.random() * 540) + 'deg;background:' + colores[k % colores.length] + ';animation-delay:' + Math.round(Math.random() * 90) + 'ms';
      cont.appendChild(sp);
    }
    (cuerpoPlanilla() || document.body).appendChild(cont);
    setTimeout(function () { if (cont.parentNode) cont.parentNode.removeChild(cont); }, 1400);
  }
  // ---- Portada del mes: una hoja para compartir o guardar en PDF, con el resultado y quién lo revisó ----------------
  function portada() {
    var d = est_.datos; if (!d || !d.totales) return;
    var t = d.totales, c = d.cartola, e = d.estado, r = d.revision || {}, cuenta = (d.cuentas || []).filter(function (x) { return x.id === d.cuenta_ref; })[0] || {};
    var n = e.ok + e.esperando + e.falta, cuadra = !!c && !e.falta && !e.esperando;
    var tile = function (t2, v, sub, tono) { return '<div class="t ' + (tono || '') + '"><small>' + txt(t2) + '</small><b>' + txt(plata(v)) + '</b>' + (sub ? '<span>' + txt(sub) + '</span>' : '') + '</div>'; };
    var html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + txt('Planilla ' + mesLargo(d.periodo)) + '</title><style>' +
      '*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;background:#eef2f7}' +
      '.hoja{max-width:860px;margin:24px auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 50px -20px rgba(15,23,42,.35)}' +
      '.cab{padding:28px 32px;color:#fff;background:linear-gradient(135deg,#1e3a8a,#2563eb 60%,#7c3aed)}.cab small{opacity:.8;letter-spacing:.08em;text-transform:uppercase;font-weight:700;font-size:11px}' +
      '.cab h1{margin:6px 0 2px;font-size:30px;text-transform:capitalize}.cab p{margin:0;opacity:.85}' +
      '.res{display:flex;align-items:center;gap:18px;margin:-1px 0 0;padding:22px 32px;background:#f8fafc;border-bottom:1px solid #e2e8f0}.res b{font-size:34px;color:#15803d}.res span{color:#475569}' +
      '.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:22px 32px}.t{padding:14px;border:1px solid #e2e8f0;border-radius:14px}.t small{display:block;color:#64748b;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}' +
      '.t b{display:block;font-size:19px;margin-top:4px}.t span{font-size:12px;color:#64748b}.t.ok b{color:#15803d}.t.mal b{color:#b91c1c}.t.ac{background:#eff6ff;border-color:#bfdbfe}' +
      '.sec{padding:4px 32px 22px;display:grid;grid-template-columns:1fr 1fr;gap:12px}.box{padding:14px 16px;border-radius:14px;background:#f8fafc}.box h3{margin:0 0 6px;font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.06em}' +
      '.sello{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:99px;font-weight:700;font-size:12px}.sello.ok{background:#dcfce7;color:#15803d}.sello.no{background:#fef3c7;color:#92400e}' +
      '.pie{padding:14px 32px;color:#94a3b8;font-size:12px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between}' +
      '.acc{max-width:860px;margin:0 auto 24px;text-align:right}.acc button{font:inherit;font-weight:600;padding:10px 18px;border-radius:10px;border:0;background:#2563eb;color:#fff;cursor:pointer}' +
      '@media print{body{background:#fff}.hoja{box-shadow:none;margin:0;border-radius:0}.acc{display:none}}@media(max-width:640px){.grid{grid-template-columns:1fr 1fr}.sec{grid-template-columns:1fr}}' +
      '</style></head><body><div class="hoja">' +
      '<div class="cab"><small>Planilla del banco · ' + txt(d.empresa || cuenta.empresa || '') + '</small><h1>' + txt(mesLargo(d.periodo)) + '</h1><p>' + txt(cuenta.nombre || '') + ' · ' + n + ' movimientos</p></div>' +
      '<div class="res"><div><span>Resultado del mes (ABONO + ABONO RENTA)</span><br><b>' + txt(plata(t.ABONO + t['ABONO RENTA'])) + '</b></div><div style="margin-left:auto"><span class="sello ' + (cuadra ? 'ok">✓ Cuadra con el banco' : 'no">Por cuadrar') + '</span></div></div>' +
      '<div class="grid">' + tile('Honorarios', t.HONORARIOS, 'lo que entró de la empresa', 'ok') + tile('Gastos', t.GASTOS, 'lo que salió de la empresa', 'mal') + tile('ABONO', t.ABONO, 'honorarios − gastos') + tile('ABONO RENTA', t['ABONO RENTA'], 'honorarios de renta') +
        tile('SALDO', t.SALDO, 'a favor de clientes') + tile('PENDIENTE', t.PENDIENTE, 'grupos abiertos') + tile('Saldo final del banco', c ? c.saldo_final : 0, c ? 'inicial ' + plata(c.saldo_inicial) : 'sin cartola') + tile('TOTAL', t.TOTAL, 'neto del banco del mes', 'ac') + '</div>' +
      '<div class="sec"><div class="box"><h3>Verificación con la cartola</h3>' + e.ok + ' de ' + n + ' filas coinciden con el banco' + (e.esperando ? ' · ' + e.esperando + ' esperando' : '') + (e.falta ? ' · ' + e.falta + ' sin anotar' : '') + '.</div>' +
        '<div class="box"><h3>Revisión</h3>' + (r.revision ? 'Preparó: ' + txt(r.revision.enviado_por) + ' (' + txt(fechaCorta(r.revision.en)) + ')<br>' : '') + (r.estado === 'CERRADO' ? 'Cerró: ' + txt(r.cerrado_por) + ' (' + txt(fechaCorta(r.en)) + ')' : 'Estado: ' + txt(r.nombre || 'Abierto')) + '</div></div>' +
      '<div class="pie"><span>SIGSO · Finanzas</span><span>Generado el ' + txt(hoy().split('-').reverse().join('-')) + '</span></div></div>' +
      '<div class="acc"><button onclick="window.print()">Imprimir o guardar PDF</button></div></body></html>';
    var w = window.open('', '_blank');
    if (!w) { x_.aviso('El navegador bloqueó la ventana: permite ventanas emergentes para SIGSO.', 'alerta'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }
  // ---- Revisión del mes: pasos, avisos, nombres parecidos y enviar / devolver / cerrar --------------------
  function estadoRev(d) { return (d && d.revision && d.revision.estado) || 'ABIERTO'; }
  function fechaCorta(iso) { return iso ? String(iso).slice(8, 10) + '-' + String(iso).slice(5, 7) : ''; }
  function estadoRevHtml(d) {
    var r = d.revision; if (!r || r.estado === 'ABIERTO' || r.estado === 'CERRADO') return '';
    var abiertas = (r.observaciones || []).filter(function (o) { return !o.resuelta; });
    if (r.estado === 'EN_REVISION') return '<div class="fin5-revest fin5-revest--info">' + U.ico('reloj', 16) + '<span><b>En revisión.</b> ' + txt((r.revision && r.revision.enviado_por) || 'Alguien') + ' lo envió el ' + txt(fechaCorta(r.revision && r.revision.en)) + (r.revision && r.revision.nota ? ': «' + txt(r.revision.nota) + '»' : '.') + (puede('CIERRE') ? ' Te toca revisarlo y cerrarlo, o devolverlo con observaciones.' : ' Quien revisa lo cerrará o lo devolverá con observaciones.') + '</span><button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-f5-revisar">Abrir la revisión</button></div>';
    return '<div class="fin5-revest fin5-revest--alerta">' + U.ico('alerta', 16) + '<div><b>Devuelto con observaciones.</b> Corrige lo que se pide y márcalo como corregido:' +
      '<ul>' + abiertas.map(function (o) { return '<li>«' + txt(o.texto) + '» <small>— ' + txt(o.por) + ', ' + txt(fechaCorta(o.en)) + '</small>' + (puede('CONFIRMAR') ? ' <button type="button" class="fin5-mini js-f5-resolver" data-i="' + o.indice + '">' + U.ico('check', 12) + 'Corregido</button>' : '') + '</li>'; }).join('') + '</ul></div></div>';
  }
  var rev_ = null;
  function abrirRevision() {
    var dr = U.drawer({ titulo: 'Revisar ' + mesLargo(est_.periodo), subtitulo: '<span class="fin2-ayuda">Lo que hay que mirar antes de cerrar el mes</span>', cuerpo: U.esqueleto('lista', 6), alCerrar: function () { rev_ = null; } });
    dr.el.querySelector('.sx2-drawer__panel').classList.add('fin5-rev-panel');
    rev_ = { dr: dr, eleccion: {} };
    cargarRevision();
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-rv-ir')) { var id = b.dataset.paso; dr.cerrar(); setTimeout(function () { irPaso(id); }, 240); }
      else if (b.classList.contains('js-rv-unificar')) unificar(+b.dataset.k);
      else if (b.classList.contains('js-rv-enviar')) accionRevision('enviar');
      else if (b.classList.contains('js-rv-observar')) accionRevision('observar');
      else if (b.classList.contains('js-rv-cerrar')) accionRevision('cerrar');
      else if (b.classList.contains('js-f5-resolver')) resolverObs(+b.dataset.i);
      else if (b.classList.contains('js-f5-portada')) portada();
    });
    dr.el.addEventListener('change', function (ev) { var t = ev.target; if (t.name && t.name.indexOf('rv-par-') === 0) rev_.eleccion[t.name.slice(7)] = t.value; });
  }
  function cargarRevision() {
    if (!rev_) return;
    x_.api('finanzasHojaRevision', { periodo: est_.periodo, cuenta_ref: est_.cuenta }).then(function (r) {
      if (!rev_) return;
      if (!r || !r.ok) { rev_.dr.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo revisar el mes', texto: (r && r.message) || '' })); return; }
      rev_.d = r.data; pintarRevision();
    });
  }
  function pintarRevision() {
    var v = rev_.d, c = v.cierre, pz = v.puede, ok = v.pasos.filter(function (p) { return p.ok; }).length;
    var pasos = v.pasos.map(function (p) {
      return '<li class="fin5-rv-paso" data-ok="' + p.ok + '"><span class="fin5-rv-paso__ico">' + U.ico(p.ok ? 'check' : 'alerta', 14) + '</span><div><b>' + txt(p.titulo) + '</b><small>' + txt(p.detalle) + '</small></div>' +
        (!p.ok && p.id !== 'cartola' ? '<button type="button" class="fin5-mini js-rv-ir" data-paso="' + p.id + '">Ir a corregir</button>' : !p.ok ? '<button type="button" class="fin5-mini js-rv-ir" data-paso="cartola">Subir cartola</button>' : '') + '</li>';
    }).join('');
    var par = v.parecidos.map(function (g, k) {
      var elegido = rev_.eleccion[k] || g.sugerido;
      return '<div class="fin5-rv-par"><p class="fin5-rv-par__motivo">' + txt(g.motivo) + '</p>' + g.nombres.map(function (n) {
        return '<label class="fin5-rv-op"><input type="radio" name="rv-par-' + k + '" value="' + txt(n.nombre) + '"' + (n.nombre === elegido ? ' checked' : '') + (pz.editar ? '' : ' disabled') + '><span>' + txt(n.nombre) + '</span><small>' + n.filas + ' fila(s)</small></label>';
      }).join('') + (pz.editar && !est_.datos.cerrado ? '<button type="button" class="fin5-mini fin5-mini--acento js-rv-unificar" data-k="' + k + '">Dejar todo con el nombre elegido</button>' : '') + '</div>';
    }).join('');
    var avisos = v.avisos.filter(function (a) { return a.id !== 'nombres'; }).map(function (a) { return '<li><b>' + txt(a.titulo) + '</b><small>' + txt(a.detalle) + '</small></li>'; }).join('');
    var otros = v.otros_pasos.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>Para cerrar el mes completo también falta: ' + txt(v.otros_pasos.join(', ').toLowerCase()) + '. Se ve en «El mes → Cerrar el mes».</span></div>' : '';
    var obs = (c.observaciones || []).length ? '<section class="fin5-rv-sec"><h3>Observaciones</h3><ul class="fin5-rv-obs">' + c.observaciones.map(function (o) {
      return '<li data-resuelta="' + !!o.resuelta + '">' + U.ico(o.resuelta ? 'check' : 'alerta', 13) + '<div>«' + txt(o.texto) + '» <small>' + txt(o.por) + ' · ' + txt(fechaCorta(o.en)) + (o.resuelta ? ' · corregida por ' + txt(o.resuelta_por || '') : '') + '</small></div>' +
        (!o.resuelta && pz.enviar ? '<button type="button" class="fin5-mini js-f5-resolver" data-i="' + o.indice + '">Corregido</button>' : '') + '</li>';
    }).join('') + '</ul></section>' : '';
    // Qué puede hacer cada quien: quien anota lo envía a revisión; quien revisa lo devuelve o lo cierra.
    var abiertas = (c.observaciones || []).filter(function (o) { return !o.resuelta; }).length;
    var acciones = '', estadoTxt = '';
    if (c.estado === 'CERRADO') { estadoTxt = 'Cerrado por ' + (c.cerrado_por || '—') + ' el ' + fechaCorta(c.en) + '. Para cambiar algo hay que reabrirlo en «El mes → Cerrar el mes».'; acciones = U.boton({ texto: 'Ver la portada del mes', icono: 'documento', variante: 'primario', clase: 'js-f5-portada' }); }
    else {
      estadoTxt = c.estado === 'EN_REVISION' ? 'En revisión: lo envió ' + ((c.revision && c.revision.enviado_por) || '—') + ' el ' + fechaCorta(c.revision && c.revision.en) + '.' : c.estado === 'OBSERVADO' ? 'Devuelto con observaciones (' + abiertas + ' sin corregir).' : 'Abierto: se puede seguir anotando.';
      // Enviar y cerrar piden el mes completo: mientras falte algo, los botones se ven pero dicen por qué no.
      var listoTodo = v.listo && v.cierre_listo, por = listoTodo ? '' : ' disabled title="Primero completa los pasos de arriba"';
      if (pz.enviar && c.estado !== 'EN_REVISION') acciones += U.boton({ texto: 'Enviar a revisión', icono: 'derivar', variante: listoTodo ? 'primario' : 'secundario', clase: 'js-rv-enviar' }).replace('<button', '<button' + por);
      if (pz.revisar && c.estado === 'EN_REVISION') acciones += U.boton({ texto: 'Devolver con observaciones', icono: 'editar', variante: 'secundario', clase: 'js-rv-observar' });
      if (pz.revisar && (c.estado === 'EN_REVISION' || !c.politica.exige_revision)) acciones += U.boton({ texto: 'Cerrar el mes', icono: 'candado', variante: c.estado === 'EN_REVISION' && listoTodo ? 'primario' : 'secundario', clase: 'js-rv-cerrar' }).replace('<button', '<button' + por);
      if (!listoTodo && acciones) acciones += '<p class="fin2-ayuda fin5-rv-nota">' + U.ico('info', 13) + ' Para enviar o cerrar, primero deja los pasos de arriba en verde' + (v.cierre_faltan.length && v.listo ? ' (falta: ' + txt(v.cierre_faltan.map(function (x) { return x.nombre.toLowerCase(); }).join(', ')) + ')' : '') + '.</p>';
    }
    var resumen = v.listo ? '<div class="fin5-rv-res fin5-rv-res--ok">' + U.ico('check', 22) + '<div><b>La planilla de ' + txt(v.nombre_mes) + ' está lista.</b><span>' + txt(v.cuenta) + ' · los ' + v.pasos.length + ' pasos completos.</span></div></div>'
      : '<div class="fin5-rv-res">' + '<b class="fin5-rv-res__n">' + ok + '/' + v.pasos.length + '</b><div><b>' + (v.pasos.length - ok === 1 ? 'Falta 1 paso' : 'Faltan ' + (v.pasos.length - ok) + ' pasos') + ' para dejarla lista.</b><span>Toca «Ir a corregir» y SIGSO te lleva a las filas.</span></div></div>';
    rev_.dr.cuerpo('<div class="fin5-rv">' + resumen +
      '<section class="fin5-rv-sec"><h3>Pasos</h3><ul class="fin5-rv-pasos">' + pasos + '</ul></section>' +
      (par ? '<section class="fin5-rv-sec"><h3>Un mismo cliente escrito de varias formas</h3><p class="fin2-ayuda">Elige cómo queda el nombre: se cambia en todas sus filas de este mes. Así los saldos por cliente y los informes no lo cuentan como dos clientes distintos.</p>' + par + '</section>' : '') +
      (avisos ? '<section class="fin5-rv-sec"><h3>Para mirar (no impiden cerrar)</h3><ul class="fin5-rv-avisos">' + avisos + '</ul></section>' : '') +
      obs + otros +
      '<section class="fin5-rv-sec fin5-rv-estado"><h3>Estado del mes</h3><p>' + txt(estadoTxt) + '</p><p class="fin2-ayuda">' + txt(c.politica.texto) + '</p>' + (acciones ? '<div class="fin5-rv-acc">' + acciones + '</div>' : '') + '</section></div>');
  }
  function accionRevision(tipo) {
    var p = est_.periodo, fin = function () { cargarRevision(); recargar(null); };
    if (tipo === 'enviar') U.formulario({ titulo: 'Enviar ' + mesLargo(p) + ' a revisión', boton: 'Enviar', campos: U.campo('Nota para quien revisa (opcional)', '<input name="nota" class="sx2-input" maxlength="500" placeholder="Por ejemplo: quedó pendiente confirmar el grupo AD">', 'Quien revisa recibe un aviso en la campana de SIGSO.'),
      enviar: function (d) { return x_.api('finanzasEnviarRevision', { periodo: p, nota: d.nota }); }, aviso: 'Enviado a revisión.', listo: function () { abrirRevision(); recargar(null); } });
    else if (tipo === 'observar') U.formulario({ titulo: 'Devolver con observaciones', boton: 'Devolver', campos: U.campo('Qué hay que corregir', '<textarea name="observacion" class="sx2-input" rows="3" required></textarea>', 'Quien lo envió recibe un aviso. Mientras haya observaciones sin corregir, el mes no se puede cerrar.'),
      enviar: function (d) { return x_.api('finanzasObservarCierre', { periodo: p, observacion: d.observacion }); }, aviso: 'Devuelto con observaciones.', listo: function () { abrirRevision(); recargar(null); } });
    else U.confirmar({ titulo: '¿Cerrar ' + mesLargo(p) + '?', texto: 'El mes queda fijo: nadie podrá cambiar su planilla sin reabrirlo con un motivo. Se guarda una versión del informe tal como está.', boton: 'Cerrar el mes' }).then(function (si) {
      if (!si) return;
      x_.api('finanzasCerrarMes', { periodo: p }).then(function (r) { if (!r || !r.ok) { error(r, 'No se pudo cerrar.'); return; } x_.aviso(mesLargo(p) + ' quedó cerrado.', 'exito'); fin(); });
    });
  }
  function resolverObs(i) {
    x_.api('finanzasResolverObservacion', { periodo: est_.periodo, indice: i, respuesta: 'Corregido en la planilla' }).then(function (r) {
      if (!r || !r.ok) { error(r, 'No se pudo marcar.'); return; }
      mensaje('Observación marcada como corregida'); recargar(null); if (rev_) cargarRevision();
    });
  }
  // Unificar nombres: el elegido queda en todas las filas del mes que usan las otras formas.
  function unificar(k) {
    var g = rev_ && rev_.d.parecidos[k]; if (!g) return;
    var a = rev_.eleccion[k] || g.sugerido, otros = g.nombres.map(function (n) { return n.nombre; }).filter(function (n) { return n !== a; });
    var filas = est_.datos.filas.filter(function (f) { return otros.indexOf(norm(f.nombre)) !== -1 && f.banco !== 'falta'; });
    if (!filas.length) return;
    U.confirmar({ titulo: '¿Dejar «' + a + '»?', texto: 'Se cambia el nombre de ' + filas.length + ' fila(s) que dicen ' + otros.map(function (o) { return '«' + o + '»'; }).join(', ') + '.', boton: 'Unificar' }).then(function (si) {
      if (!si) return;
      var hechos = 0;
      filas.forEach(function (f) {
        encolar(function () {
          return x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: { nombre: a } }).then(function (r) {
            if (!r || !r.ok) { error(r, 'No se pudo cambiar el nombre.'); return; }
            f.nombre = a; hechos++; if (r.data && r.data.version !== undefined) f.version = r.data.version; est_.guardados.push(f.id);
          });
        });
      });
      cola_.then(function () { mensaje(hechos + ' fila(s) quedaron como «' + a + '»'); delete rev_.eleccion[k]; cargarRevision(); });
    });
  }
  // ---- Recorrido de la primera vez: marca cada parte de la planilla y explica para qué sirve ----------------
  var TOUR_ = [
    ['.fin7-barra', 'La barra de trabajo', 'Cambia de mes con las flechas ‹ › (o toca el nombre del mes para elegir otro), filtra lo pendiente y busca.'],
    ['.fin7-resumen', 'El resumen del mes', 'Como arriba en el Excel: ABONO, ABONO RENTA y el TOTAL, si cuadra con la cartola y lo que falta. «Ver totales y pasos» abre las tarjetas y el camino del mes.'],
    ['.fin4-hoja thead', 'Las columnas y sus «?»', 'Cada columna tiene un «?»: tócalo y explica qué va ahí, cómo se escribe y un ejemplo.'],
    ['.fin4-fila--nueva', 'Aquí se anota', 'Haz clic en la fila nueva y escribe como en Excel: día, nombre, OBS (una letra basta) y monto. Enter guarda y baja.'],
    ['.js-f5-completar', 'Lo que falta, en naranjo', 'En «Estado» lo pendiente sale en naranjo. Tócalo y SIGSO te lleva a la celda que hay que llenar.'],
    ['.fin7-lado-btn', 'Banco y grupos', 'Abre el panel con la cartola, los grupos de fondos y los atajos. Si un grupo tiene dinero por decidir, el botón muestra cuántos.']
  ];
  var tour_ = null;
  function tourVisto() { try { return !!localStorage.getItem('sigso_fin_tour_planilla_2'); } catch (e) { return true; } }
  function tourMarcar() { try { localStorage.setItem('sigso_fin_tour_planilla_2', '1'); } catch (e) { /* sin almacenamiento */ } }
  function tour(forzar) {
    if (tour_ || (!forzar && (tourVisto() || !editable()))) return;
    var pasos = TOUR_.filter(function (t) { var e = x_.raiz().querySelector(t[0]); return e && e.getClientRects().length; });
    if (!pasos.length) return;
    var el = document.createElement('div'); el.className = 'fin5-tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Recorrido por la planilla');
    el.innerHTML = '<div class="fin5-tour__foco"></div><div class="fin5-tour__card" tabindex="-1"></div>';
    document.body.appendChild(el);
    tour_ = { el: el, i: 0, pasos: pasos };
    function fin() { tourMarcar(); window.removeEventListener('resize', ubicar); document.removeEventListener('scroll', ubicar, true); document.removeEventListener('keydown', tecla, true); if (el.parentNode) el.parentNode.removeChild(el); tour_ = null; }
    function ubicar() {
      if (!tour_) return;
      var t = x_.raiz().querySelector(pasos[tour_.i][0]); if (!t) return;
      var r = t.getBoundingClientRect(), foco = el.querySelector('.fin5-tour__foco'), card = el.querySelector('.fin5-tour__card');
      var alto = Math.min(r.height, window.innerHeight * 0.6);
      foco.style.cssText = 'top:' + (r.top - 6) + 'px;left:' + (r.left - 6) + 'px;width:' + (r.width + 12) + 'px;height:' + (alto + 12) + 'px';
      var cw = Math.min(360, window.innerWidth - 24), ch = card.offsetHeight || 180;
      var top = r.top + alto + 16 + ch < window.innerHeight ? r.top + alto + 16 : Math.max(12, r.top - ch - 16);
      card.style.cssText = 'top:' + top + 'px;left:' + Math.max(12, Math.min(r.left, window.innerWidth - cw - 12)) + 'px;width:' + cw + 'px';
    }
    function mostrar() {
      var p = pasos[tour_.i], t = x_.raiz().querySelector(p[0]);
      if (t) t.scrollIntoView({ block: 'center', behavior: 'auto' });
      var card = el.querySelector('.fin5-tour__card');
      card.innerHTML = '<small class="fin5-tour__n">Paso ' + (tour_.i + 1) + ' de ' + pasos.length + '</small><b>' + txt(p[1]) + '</b><p>' + txt(p[2]) + '</p>' +
        '<div class="fin5-tour__acc"><button type="button" class="sx2-enlace js-tour-fin">Saltar</button><span></span>' +
        (tour_.i ? '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-tour-ant">Anterior</button>' : '') +
        '<button type="button" class="sx2-boton sx2-boton--primario sx2-boton--sm js-tour-sig">' + (tour_.i === pasos.length - 1 ? 'Listo' : 'Siguiente') + '</button></div>';
      requestAnimationFrame(ubicar);
      var sig = card.querySelector('.js-tour-sig'); if (sig) sig.focus();
    }
    function tecla(ev) { if (ev.key === 'Escape') { ev.stopPropagation(); fin(); } else if (ev.key === 'ArrowRight') { ev.stopPropagation(); ev.preventDefault(); avanzar(1); } else if (ev.key === 'ArrowLeft') { ev.stopPropagation(); ev.preventDefault(); avanzar(-1); } }
    function avanzar(n) { var j = tour_.i + n; if (j >= pasos.length) { fin(); return; } if (j < 0) return; tour_.i = j; mostrar(); }
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-tour-fin')) fin(); else if (b.classList.contains('js-tour-sig')) avanzar(1); else if (b.classList.contains('js-tour-ant')) avanzar(-1);
    });
    window.addEventListener('resize', ubicar);
    document.addEventListener('scroll', ubicar, true);
    document.addEventListener('keydown', tecla, true);
    mostrar();
  }
  // ---- «?» de las columnas ------------------------------------------------------------------
  var popA_ = null;
  function cerrarAyudaCol() { if (popA_) { if (popA_.el.parentNode) popA_.el.parentNode.removeChild(popA_.el); popA_.btn.setAttribute('aria-expanded', 'false'); popA_ = null; } }
  function abrirAyudaCol(btn) {
    var mismo = popA_ && popA_.btn === btn; cerrarAyudaCol(); if (mismo) return;
    var a = AYUDA_COL[btn.dataset.col]; if (!a) return;
    var el = document.createElement('div'); el.className = 'fin5-pop-ayuda'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', a.t);
    el.innerHTML = '<b class="fin5-pop-ayuda__t">' + txt(a.t) + '</b><p>' + txt(a.que) + '</p><ul>' + a.como.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>';
    document.body.appendChild(el);
    var r = btn.getBoundingClientRect();
    el.style.top = Math.min(r.bottom + 8, window.innerHeight - el.offsetHeight - 8) + 'px';
    el.style.left = Math.max(8, Math.min(r.left - 20, window.innerWidth - el.offsetWidth - 8)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    popA_ = { el: el, btn: btn };
  }
  // Plan sugerido para un gasto sin plan: el de la última vez con ese nombre o el que se reconoce en el texto.
  function sugerirPlan(f) {
    if (!f || f.plan || !(f.monto < 0) || !/^ABONO/.test(f.obs || '')) return '';
    var m = ((est_.datos && est_.datos.listas.memoria) || {})[norm(f.nombre).replace(/\s+/g, ' ').trim()];
    if (m && m.plan_gasto) return m.plan_gasto;
    var t = norm((f.nombre || '') + ' ' + (f.glosa || ''));
    for (var i = 0; i < CLAVES_PLAN.length; i++) if (CLAVES_PLAN[i][0].test(t)) return CLAVES_PLAN[i][1];
    return '';
  }
  // Después de poner un plan: las otras filas sin plan que se parecen (mismo detalle del banco y día, o mismo nombre).
  function ofrecerParecidas(f, plan) {
    var sim = est_.datos.filas.filter(function (g) {
      return g !== f && !g.plan && g.monto < 0 && /^ABONO/.test(g.obs || '') && !g.temp &&
        ((g.glosa && norm(g.glosa) === norm(f.glosa) && g.fecha === f.fecha) || (f.nombre && norm(g.nombre) === norm(f.nombre)));
    });
    est_.oferta = sim.length ? { plan: plan, ids: sim.map(function (g) { return g.id; }), hasta: Date.now() + 30000 } : null;
    ayuda();
  }
  // Acepta sugerencias con respaldo del banco: el servidor anota cada fila y recuerda por quién pagó cada RUT.
  function aceptarDoc(ids) {
    if (!ids.length || !editable()) return;
    encolar(function () {
      return x_.api('finanzasAceptarSugerenciasDoc', { ids: ids, cuenta_ref: est_.cuenta, periodo: est_.periodo }).then(function (r) {
        if (!r || !r.ok) { error(r, 'No se pudo anotar.'); return; }
        est_.guardados = est_.guardados.concat(ids);
        mensaje(r.data.anotadas + ' fila(s) anotada(s) con el respaldo del banco' + (r.data.errores.length ? ' · ' + r.data.errores.length + ' no se pudieron' : ''));
      });
    });
  }
  // Pone de una vez los N° de factura sugeridos con certeza alta (mismo cliente y mismo monto). Las de solo monto, una a una.
  function ponerFacturasSugeridas() {
    var filas = est_.datos.filas.filter(function (f) { return f.sug_fact && !f.fact && f.sug_fact.certeza === 'alta'; });
    if (!filas.length) return;
    U.confirmar({ titulo: '¿Poner ' + filas.length + ' N° de factura?', texto: filas.slice(0, 8).map(function (f) { return corta(f.fecha) + ' ' + (f.nombre || '') + ' → ' + f.sug_fact.fact; }).join('; ') + (filas.length > 8 ? '; …' : '') + '.', boton: 'Ponerlos' }).then(function (si) {
      if (!si) return;
      filas.forEach(function (f) {
        var n = f.sug_fact.fact; f.fact = n;
        encolar(function () {
          return x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: { fact: n } }).then(function (r) {
            if (!r || !r.ok) { f.fact = ''; error(r, 'No se pudo guardar.'); return; }
            if (r.data && r.data.version !== undefined) f.version = r.data.version;
            est_.guardados.push(f.id);
          });
        });
      });
      repintarHoja(); mensaje(filas.length + ' factura(s) quedaron pagadas');
    });
  }
  function aplicarOferta() {
    var o = est_.oferta; if (!o) return;
    var filas = est_.datos.filas.filter(function (g) { return o.ids.indexOf(g.id) !== -1 && !g.plan; });
    est_.oferta = null;
    U.confirmar({ titulo: '¿Poner «' + o.plan + '» en ' + filas.length + ' fila(s) más?', texto: filas.slice(0, 8).map(function (g) { return corta(g.fecha) + ' · ' + (g.nombre || 'sin nombre') + ' · ' + plata(g.monto); }).join('; ') + (filas.length > 8 ? '; …' : '') + '.', boton: 'Poner el plan' }).then(function (si) {
      if (!si) { ayuda(); return; }
      filas.forEach(function (g) {
        g.plan = o.plan;
        encolar(function () {
          return x_.api('finanzasHojaGuardar', { id: g.id, expected_version: g.version, campos: { plan: o.plan } }).then(function (r) {
            if (!r || !r.ok) { g.plan = ''; error(r, 'No se pudo guardar.'); return; }
            if (r.data && r.data.version !== undefined) g.version = r.data.version;
            est_.guardados.push(g.id);
          });
        });
      });
      repintarHoja(); mensaje('Plan «' + o.plan + '» puesto en ' + filas.length + ' fila(s)');
    });
  }
  // ---- Cuenta de paso: el BCI recibe todo, paga lo de los clientes y traspasa los honorarios; debe quedar en $0 ----
  function pasoHtml(d) {
    var c = d.cuenta_paso;
    if (!c) return '<div class="fin5-paso-env">' + (puede('CONFIGURAR') && editable() ? '<p class="fin5-nota fin5-paso-ofrecer">' + U.ico('info', 13) + ' ¿Esta cuenta solo recibe y reparte (pagos de clientes y traspaso de honorarios)? <button type="button" class="sx2-enlace js-f5-paso-config">Marcarla como cuenta de paso</button></p>' : '') + '</div>';
    var ok = c.en_cero, partes = [
      ['Honorarios por traspasar', c.por_traspasar, 'acento'], ['Dinero de clientes por pagar', c.clientes, 'violeta'], ['Préstamos', c.prestamos, 'neutro'], ['Sin anotar o completar', c.sin_completar, 'alerta'], ['Saldo con que empezó el control', c.saldo_inicial || 0, 'neutro']
    ].filter(function (x) { return Math.abs(x[1]) > 0; });
    var base = partes.reduce(function (a, x) { return a + Math.abs(x[1]); }, 0) || 1;
    return '<div class="fin5-paso-env"><section class="fin5-card fin5-cpaso fin5-cpaso--' + (ok ? 'ok' : 'alerta') + ' fin5-entra" style="--i:3" aria-label="Cuenta de paso">' +
      '<header class="fin5-card__cab"><h2>Cuenta de paso <button type="button" class="fin5-th-ayuda js-f5-col-ayuda" data-col="paso" aria-label="¿Qué es la cuenta de paso?">?</button></h2><span class="fin5-pildora fin5-pildora--' + (ok ? 'ok">' + U.ico('check', 13) + 'En $0' : 'alerta">Debe quedar en $0') + '</span></header>' +
      '<div class="fin5-cpaso__saldo"><small>Saldo al cierre de ' + txt(mesLargo(d.periodo)) + '</small><b class="' + (ok ? 'fin2-pos' : '') + '">' + (c.saldo_final === null ? '—' : plata(c.saldo_final)) + '</b>' + (c.destino ? '<span>Honorarios → ' + txt(c.destino.nombre) + '</span>' : '') + '</div>' +
      semanasHtml(c) +
      (partes.length && !ok ? '<div class="fin5-pila" role="img" aria-label="De qué se compone el saldo">' + partes.map(function (x) { return '<span class="fin5-cpaso__seg fin5-cpaso__seg--' + x[2] + '" style="width:' + (Math.abs(x[1]) / base * 100).toFixed(1) + '%" title="' + txt(x[0]) + ': ' + plata(x[1]) + '"></span>'; }).join('') + '</div>' : '') +
      (ok ? '<p class="fin5-cpaso__ok">' + U.ico('check', 14) + 'Todo lo que entró ya se pagó por los clientes o se traspasó a la cuenta de la empresa.</p>'
        : '<ul class="fin5-cpaso__lista">' + c.pendientes.map(function (x) { return '<li><div><b>' + txt(x.titulo) + '</b><small>' + txt(x.como) + '</small></div><span class="' + (x.monto < 0 ? 'fin2-neg' : '') + '">' + plata(x.monto) + '</span></li>'; }).join('') + '</ul>') +
      (c.diferencia ? '<p class="fin5-nota">' + U.ico('alerta', 13) + ' ' + plata(c.diferencia) + ' que no se explican con la planilla: revisa la cartola.</p>' : '') +
      '<p class="fin5-nota">Control desde ' + txt(mesLargo(c.desde)) + '. ' + (puede('CONFIGURAR') ? '<button type="button" class="sx2-enlace js-f5-paso-config">Cambiar</button>' : '') + '</p></section></div>';
  }
  // Monto corto para espacios chicos: $12,5 M · $865 mil · $4.200.
  function compacto(v) { var a = Math.abs(v), s = v < 0 ? '−$' : '$'; return a >= 1e6 ? s + (a / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' M' : a >= 1e4 ? s + Math.round(a / 1e3) + ' mil' : plata(v); }
  // Corte semanal: «cada semana debe estar en cero». Una ficha por semana con el saldo de ese día.
  function semanasHtml(c) {
    if (!c.semanas || !c.semanas.length) return '';
    return '<div class="fin5-sem"><small class="fin5-sem__t">Cada semana</small><ol>' + c.semanas.map(function (w) {
      var sin = w.saldo === null, tono = sin ? 'neutro' : w.en_cero ? 'ok' : 'alerta';
      var tip = corta(w.desde) + ' al ' + corta(w.hasta) + ': saldo ' + (sin ? 'sin cartola' : plata(w.saldo)) + (sin || w.en_cero ? '' : ' · honorarios por traspasar ' + plata(w.por_traspasar) + ' · de clientes ' + plata(w.clientes || 0));
      return '<li class="fin5-sem__d fin5-sem__d--' + tono + '" title="' + txt(tip) + '"><button type="button" class="fin5-sem__b js-f5-sem" data-i="' + c.semanas.indexOf(w) + '" aria-pressed="' + (c.semanas.indexOf(w) === semanaElegida(c)) + '" aria-label="' + txt('Semana del ' + corta(w.desde) + ' al ' + corta(w.hasta) + ': ¿de qué es el saldo?') + '"><span>' + txt(Number(w.desde.slice(8)) + '–' + Number(w.hasta.slice(8))) + '</span><b>' + (sin ? '—' : w.en_cero ? U.ico('check', 12) + '$0' : txt(compacto(w.saldo))) + '</b></button></li>';
    }).join('') + '</ol><div class="fin5-sem__det js-f5-sem-det" aria-live="polite">' + semanaDetalleHtml(c) + '</div></div>';
  }
  // La semana que se explica: la elegida, o la última que no quedó en $0.
  function semanaElegida(c) {
    if (est_.semSel != null && c.semanas[est_.semSel]) return est_.semSel;
    for (var i = c.semanas.length - 1; i >= 0; i--) if (c.semanas[i].saldo !== null && !c.semanas[i].en_cero) return i;
    return c.semanas.length - 1;
  }
  // v5.9 · «Me sobraron 200 mil, ¿de qué son?»: el saldo de esa semana, parte por parte.
  function semanaDetalleHtml(c) {
    var w = c.semanas[semanaElegida(c)]; if (!w) return '';
    var cab = '<b>Semana del ' + txt(corta(w.desde) + ' al ' + corta(w.hasta)) + '</b> · saldo ' + (w.saldo === null ? 'sin cartola' : plata(w.saldo));
    if (w.saldo === null) return '<p class="fin5-nota">' + cab + '. Falta cargar la cartola de esos días.</p>';
    if (w.en_cero) return '<p class="fin5-nota">' + U.ico('check', 13) + ' ' + cab + ': en $0.</p>';
    var l = [];
    if (w.por_traspasar) l.push(['Honorarios por traspasar a la cuenta de la empresa', w.por_traspasar, '']);
    (w.detalle || []).forEach(function (x) { l.push([x.cliente + (x.monto > 0 ? ' · dinero del cliente por pagar o a su favor' : ' · se pagó más de lo que mandó'), x.monto, '']); });
    if (w.prestamos) l.push(['Préstamos y aportes', w.prestamos, '']);
    if (w.sin_completar) l.push(['Movimientos sin anotar o completar', w.sin_completar, 'alerta']);
    if (w.sin_identificar) l.push(['Sin identificar: no calza con ningún cliente', w.sin_identificar, 'alerta']);
    return '<p class="fin5-nota">' + cab + ' = </p><ul class="fin5-cpaso__lista">' + l.map(function (x) { return '<li' + (x[2] ? ' class="fin5-sem__alerta"' : '') + '><div><b>' + txt(x[0]) + '</b></div><span class="' + (x[1] < 0 ? 'fin2-neg' : '') + '">' + plata(x[1]) + '</span></li>'; }).join('') + '</ul>';
  }
  function configurarPaso() {
    var d = est_.datos, c = d.cuenta_paso, otras = d.cuentas.filter(function (x) { return x.id !== d.cuenta_ref; });
    var meses = ultimosMeses(18);
    U.formulario({ titulo: 'Cuenta de paso', subtitulo: '<span class="fin2-ayuda">' + txt((d.cuentas.filter(function (x) { return x.id === d.cuenta_ref; })[0] || {}).nombre || '') + '</span>', boton: 'Guardar',
      campos: '<p class="fin2-ayuda">Una cuenta de paso recibe el dinero de los clientes, paga sus IVA e imposiciones y traspasa los honorarios a la cuenta de la empresa. Al cierre debe quedar en $0: SIGSO muestra qué falta para llegar a cero.</p>' +
        U.campo('¿Es cuenta de paso?', '<select name="activa" class="sx2-input"><option value="si"' + (c || !d.cuenta_paso ? ' selected' : '') + '>Sí</option><option value="no">No (quitar el control)</option></select>') +
        U.campo('Desde qué mes', '<select name="desde" class="sx2-input">' + meses.map(function (m) { return '<option value="' + m + '"' + ((c ? c.desde : d.periodo) === m ? ' selected' : '') + '>' + txt(mesLargo(m)) + '</option>'; }).join('') + '</select>', 'Desde ese mes se suma lo que entra, se paga y se traspasa.') +
        U.campo('Cuenta de la empresa (adonde van los honorarios)', '<select name="destino_ref" class="sx2-input"><option value="">Todavía no existe o no está en SIGSO</option>' + otras.map(function (x) { return '<option value="' + txt(x.id) + '"' + (c && c.destino && c.destino.id === x.id ? ' selected' : '') + '>' + txt(x.nombre) + '</option>'; }).join('') + '</select>', 'Al traspasar, anota el movimiento con el plan «Traspaso a cuenta empresa».'),
      enviar: function (v) { return x_.api('finanzasGuardarCuentaPaso', { cuenta_ref: d.cuenta_ref, activa: v.activa !== 'no', desde: v.desde, destino_ref: v.destino_ref }); },
      aviso: 'Listo.', listo: function () { recargar(null); } });
  }
  function mesVecino(p, n) { var a = String(p).split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  function filtrosHtml(d) {
    var pref = function (k, t, ico, tit) { return '<button type="button" class="fin5-vista__b js-f5-pref" data-p="' + k + '" aria-pressed="' + !!PREF_[k] + '" title="' + tit + '" aria-label="' + t + '">' + ico + '</button>'; };
    return '<div class="fin5-filtros">' + chipsHtml(d) +
      '<div class="fin5-vista" role="group" aria-label="Cómo se ve la planilla">' + pref('foco', 'Solo lo pendiente', U.ico('diana', 14), 'Atenúa lo que está bien y deja a la vista lo que hay que tocar') +
        pref('grande', 'Letra grande', '<b class="fin5-vista__aa">Aa</b>', 'Letra y filas más grandes') + '</div>' +
      '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar" placeholder="Buscar nombre, monto, plan o factura…" value="' + txt(est_.busca) + '" aria-label="Buscar en la planilla"></label></div>';
  }
  function chipsHtml(d) {
    return '<div class="fin5-chips" role="group" aria-label="Filtrar filas">' +
      FILTROS.map(function (o) {
        var n = d.filas.filter(function (f) { return pasaFiltro(f, o[0]); }).length;
        if (o[0] !== 'todas' && !n) return '';
        return '<button type="button" class="fin5-chip js-f5-filtro' + (o[0] === 'falta' || o[0] === 'completar' ? ' fin5-chip--alerta' : '') + '" data-f="' + o[0] + '" aria-pressed="' + (est_.filtro === o[0]) + '">' + txt(o[1]) + '<span>' + n + '</span></button>';
      }).join('') + '</div>';
  }
  function hojaHtml(d, animar) {
    var ed = editable();
    return '<section class="fin5-card fin5-tabla fin5-entra" style="--i:3"><div class="fin4-hoja-env" tabindex="-1"><table class="fin4-hoja' + (animar && !reducido() ? ' fin5-hoja--entra' : '') + '" aria-label="Planilla de ' + txt(mesLargo(d.periodo)) + '"><thead><tr><th class="fin4-idx">#</th>' +
      COLS.concat([['saldo', 'Saldo'], ['que', 'Estado']]).map(function (k) { return '<th class="' + (k[0] === 'monto' || k[0] === 'saldo' ? 'fin4-n' : '') + '"><span class="fin5-th">' + k[1] + '<button type="button" class="fin5-th-ayuda js-f5-col-ayuda" data-col="' + k[0] + '" aria-label="¿Qué va en ' + txt(k[1]) + '?" aria-haspopup="dialog">?</button></span></th>'; }).join('') + '</tr></thead><tbody>' +
      cuerpoHoja(ed) + '</tbody></table></div>' +
      '<footer class="fin5-tabla__pie"><span class="fin5-tabla__ico">' + U.ico(ed ? 'editar' : 'ojo', 14) + '</span><p class="fin4-ayuda js-f4-ayuda" aria-live="polite"></p>' +
      '<span class="fin5-acc-fila js-f5-acc-fila"></span><span class="fin5-guardado js-f5-guardado" aria-live="polite"></span>' +
      (ed ? '' : '<p class="fin5-nota">' + (d.cerrado ? 'El mes está cerrado: la planilla se ve, pero no se edita.' : 'Tu acceso es de lectura.') + '</p>') + '</footer></section>';
  }
  function cuerpoHoja(ed) {
    var l = lineas();
    var vacia = (est_.datos.filas || []).length && !l.some(function (z) { return z.f; });
    return (vacia ? '<tr class="fin5-sin"><td colspan="' + (COLS.length + 3) + '">' + U.ico('lupa', 16) + ' Ninguna fila coincide con el filtro. <button type="button" class="sx2-enlace js-f5-limpiar">Ver todas</button></td></tr>' : '') +
      l.map(function (z, i) { return separadorDia(l, i) + filaHtml(z, i, ed); }).join('');
  }

  // Separador entre días: «lunes 21 de septiembre · 5 movimientos · neto +$…» (los totales del día completo).
  function separadorDia(l, i) {
    var z = l[i]; if (!z.f || z.f.temp || !z.f.fecha) return '';
    var ant = i > 0 && l[i - 1].f ? l[i - 1].f.fecha : '';
    if (ant === z.f.fecha) return '';
    var f = z.f.fecha, del = est_.datos.filas.filter(function (x) { return x.fecha === f; }), neto = del.reduce(function (a, x) { return a + (x.monto || 0); }, 0);
    if (del.length < 2) return '';
    var dia = DIAS_[new Date(f + 'T12:00:00Z').getUTCDay()];
    return '<tr class="fin5-dia" aria-hidden="true"><td colspan="' + (COLS.length + 3) + '"><span><b>' + txt(dia.charAt(0).toUpperCase() + dia.slice(1) + ' ' + Number(f.slice(8)) + ' de ' + MESES_[Number(f.slice(5, 7)) - 1]) + '</b>' +
      '<small>' + del.length + ' movimiento' + (del.length === 1 ? '' : 's') + ' · neto <i class="' + (neto < 0 ? 'fin2-neg' : 'fin2-pos') + '">' + (neto < 0 ? '−' : '+') + txt(plata(Math.abs(neto))) + '</i></small></span></td></tr>';
  }
  function atajosHtml() {
    if (!editable()) return '';
    return '<section class="fin5-card fin5-atajos fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Atajos</h2></header>' +
      '<div class="fin5-atajos__obs">' + Object.keys(ATAJO_OBS).map(function (k) { return '<span title="' + txt(AYUDA_OBS[ATAJO_OBS[k]]) + '"><kbd>' + k + '</kbd>' + txt(ATAJO_OBS[k]) + '</span>'; }).join('') + '</div>' +
      '<ul class="fin5-atajos__teclas"><li><kbd>Enter</kbd> escribe · guarda y baja</li><li><kbd>Tab</kbd> siguiente celda</li><li><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> moverse</li><li><kbd>Supr</kbd> borra la celda</li><li><kbd>Ctrl</kbd>+<kbd>V</kbd> pega filas del Excel</li></ul></section>';
  }
  function valores(z) {
    if (z.nueva) { var b = est_.borrador; return { fecha: b.fecha ? corta(b.fecha) : '', nombre: b.nombre || '', obs: b.obs || '', plan: b.plan || '', monto: b.monto ? plata(b.monto) : '', grupo: b.grupo || '', fact: b.fact || '', glosa: b.glosa || '' }; }
    var f = z.f;
    return { fecha: corta(f.fecha), nombre: f.nombre, obs: f.obs, plan: f.plan, monto: plata(f.monto), grupo: f.grupo, fact: f.fact, glosa: f.glosa };
  }
  function bloqueada(z, campo) {
    if (z.nueva) return false;
    if (z.f.temp) return true;
    if (z.f.partes > 1 && campo === 'monto') return true;
    if (z.f.banco !== 'esperando' && (campo === 'fecha' || campo === 'monto' || campo === 'glosa')) return true;
    return false;
  }
  var OBS_TONO = { ABONO: 'ok', 'ABONO RENTA': 'info', IVA: 'violeta', IMPOSICIONES: 'violeta', SALDO: 'info', PENDIENTE: 'alerta' };
  function filaHtml(z, i, ed) {
    var f = z.f || {}, v = valores(z);
    var clase = z.nueva ? 'fin4-fila--nueva' : f.temp ? 'fin5-pendiente' : f.banco === 'falta' ? 'fin4-fila--falta' : (f.que && f.que.k === 'rev') ? 'fin4-fila--rev' : '';
    var sug = !z.nueva && f.banco === 'falta' && !f.nombre ? sugerirNombre(f) : '';
    var ph = z.nueva ? { fecha: corta(fechaDefecto()), nombre: 'escribe aquí para anotar', obs: 'OBS', monto: '+ entra / − sale' } : f.banco === 'falta' ? { nombre: sug ? '¿' + sug + '? ↵' : '¿quién es?', obs: 'OBS' } : {};
    var falta = z.nueva ? null : faltaDe(f), sugPlan = falta && falta.tipo === 'plan' ? sugerirPlan(f) : '';
    if (falta && falta.tipo === 'plan') ph.plan = sugPlan ? '¿' + sugPlan + '? ↵' : 'falta: ¿en qué se gastó?';
    if (!z.nueva && f.sug_fact && !f.fact) ph.fact = '¿' + f.sug_fact.fact + '? ↵';
    if (falta && falta.tipo === 'obs') ph.obs = 'falta la OBS';
    if (falta && falta.tipo === 'nombre') ph.nombre = 'falta el nombre';
    var grupo = !z.nueva && f.grupo ? (est_.datos.grupos || []).filter(function (g) { return g.letra === f.grupo; })[0] : null;
    var banco = z.nueva ? (listo() ? '<span class="fin4-chip fin4-chip--borr">Enter guarda</span>' : est_.borrador.fecha || est_.borrador.monto || est_.borrador.nombre ? '<span class="fin4-chip fin4-chip--borr">sin guardar</span>' : '')
      : f.temp ? '<span class="fin4-chip fin4-chip--esp"><i></i>guardando…</span>'
        : (f.banco === 'ok' ? '<span class="fin4-chip fin4-chip--ok" title="Está en la cartola del banco"><i></i>en banco</span>' : f.banco === 'esperando' ? '<span class="fin4-chip fin4-chip--esp" title="Anotada; el banco todavía no la trae"><i></i>esperando</span>' : '<span class="fin4-chip fin4-chip--falta" title="Está en el banco y falta anotarla"><i></i>falta anotar</span>') +
          (f.fecha_banco ? '<small class="fin5-fbanco" title="El banco lo contabilizó el ' + txt(f.fecha_banco.split('-').reverse().join('-')) + '">banco ' + txt(corta(f.fecha_banco)) + '</small>' : '') +
          (f.movida ? '<small class="fin5-fbanco fin5-fbanco--movida" title="Pasada a este mes a mano">movida</small>' : '');
    var doc = !z.nueva && !f.temp && f.sug_doc && f.sug_doc.nombre && (f.banco === 'falta' || !f.nombre) ? f.sug_doc : null;
    var que = z.nueva || f.temp ? '' : doc && ed ? '<button type="button" class="fin5-doc-btn fin5-doc-btn--' + doc.certeza + ' js-f5-doc-ok" data-id="' + txt(f.id) + '" title="' + txt(doc.fuente + ': ' + doc.motivo) + '">' + U.ico('check', 12) + txt(doc.nombre + (doc.obs ? ' · ' + doc.obs : '')) + '</button><small class="fin4-que-cli">' + txt(doc.certeza === 'alta' ? 'según ' + doc.fuente.toLowerCase() : 'por confirmar') + '</small>' : (falta && ed ? '<button type="button" class="fin5-que-btn js-f5-completar" data-i="' + i + '" data-col="' + falta.col + '" title="Completar ahora">' + U.ico('editar', 12) + txt(falta.t) + '</button>'
      : '<span class="fin4-que fin4-que--' + (falta ? 'alerta' : QUE_TONO[f.que.k] || 'neutro') + '">' + txt(falta ? falta.t : f.que.t) + '</span>') + (f.cliente && f.cliente !== f.nombre ? '<small class="fin4-que-cli">' + txt(f.cliente) + '</small>' : '');
    var obs = z.nueva ? est_.borrador.obs : f.obs;
    var firma = z.nueva ? JSON.stringify(est_.borrador) + listo() : [f.version, f.saldo, f.banco, f.que && f.que.t, f.cliente, f.fecha, f.fecha_banco, f.movida, v.nombre, v.obs, v.plan, v.monto, v.grupo, v.fact, v.glosa, sug, sugPlan, grupo && grupo.cliente, f.sug_fact && f.sug_fact.fact, f.sug_doc && f.sug_doc.nombre].join('|');
    return '<tr class="fin4-fila ' + clase + '" data-i="' + i + '"' + (f.id ? ' data-id="' + txt(f.id) + '"' : '') + (f.grupo ? ' data-grupo="' + txt(f.grupo) + '"' : '') + (z.nueva || f.temp ? '' : ' data-k="' + (falta ? 'pend' : f.que.k) + '"' + (falta || f.banco === 'esperando' ? ' data-pend="1"' : '')) + ' data-firma="' + txt(firma) + '" style="--i:' + Math.min(i, 24) + '"><td class="fin4-idx">' + (z.nueva ? '+' : f.temp ? '…' : f._n) + '</td>' +
      COLS.map(function (k, j) {
        var b = bloqueada(z, k[0]);
        var num = k[0] === 'monto';
        var tono = num && !z.nueva ? (f.monto < 0 ? ' fin2-neg' : ' fin2-pos') : num && est_.borrador.monto ? (est_.borrador.monto < 0 ? ' fin2-neg' : ' fin2-pos') : '';
        var extra = k[0] === 'obs' && obs ? ' fin5-obs fin5-obs--' + (OBS_TONO[obs] || 'neutro') : '';
        var m = num ? (z.nueva ? est_.borrador.monto : f.monto) : 0;
        // El monto se ve como en un estado de cuenta: verde con + si entró, rojo con − si salió.
        var contenido = num && m ? '<span class="fin5-mt fin5-mt--' + (m < 0 ? 'sale' : 'entra') + '" title="' + (m < 0 ? 'Salió de la cuenta' : 'Entró a la cuenta') + '"><i aria-hidden="true">' + (m < 0 ? '−' : '+') + '</i>' + txt(plata(Math.abs(m))) + '</span>'
          : k[0] === 'grupo' && v.grupo ? '<span class="fin5-gr" style="--gh:' + tonoGrupo(v.grupo) + '" title="Grupo ' + txt(v.grupo) + (grupo ? ' · ' + txt(grupo.cliente || 'sin nombre') + ' · ' + grupo.filas + ' fila(s) · sobra ' + txt(plata(grupo.suma)) : '') + '">' + txt(v.grupo) + '</span>'
            : txt(v[k[0]]);
        return '<td class="fin4-cel fin4-c-' + k[0] + (num ? ' fin4-n' : '') + (b ? ' fin4-bloq' : '') + (k[0] === 'glosa' && !z.nueva && f.banco !== 'esperando' ? ' fin4-tenue' : '') + '" data-r="' + i + '" data-c="' + j + '" data-l="' + k[1] + '"' + (ed && !b ? '' : ' aria-readonly="true"') + '>' +
          '<span class="fin4-v' + (num ? '' : tono) + extra + (ph[k[0]] ? ' fin5-con-ph' : '') + '" data-ph="' + txt(ph[k[0]] || '') + '">' + contenido + '</span></td>';
      }).join('') +
      '<td class="fin4-n fin4-saldo" data-l="Saldo"><span class="fin4-v">' + (z.nueva || f.temp ? '' : plata(f.saldo)) + '</span></td>' +
      '<td class="fin4-c-que fin7-estado" data-l="Estado"><span class="fin4-v">' + banco + que + '</span></td></tr>';
  }
  function gruposHtml(d) {
    var g = (d.grupos || []).slice().sort(function (a, b) { var pa = a.decision === 'PENDIENTE' && a.suma ? 0 : 1, pb = b.decision === 'PENDIENTE' && b.suma ? 0 : 1; return pa - pb; });
    var ab = gruposAbiertos(d).length;
    return '<section class="fin5-card fin5-grupos fin5-entra" style="--i:4" aria-label="Grupos de fondos"><header class="fin5-card__cab"><h2>Grupos de fondos <button type="button" class="fin5-th-ayuda js-f5-col-ayuda" data-col="grupo" aria-label="¿Qué es un grupo?">?</button></h2>' + (g.length ? '<span class="fin5-pildora fin5-pildora--' + (ab ? 'alerta' : 'suave') + '">' + (ab ? ab + ' por decidir' : g.length) + '</span>' : '') + '</header>' +
      (g.length ? '<p class="fin5-nota">Cada letra junta lo que mandó un cliente y lo que se pagó por él. Si entró lo mismo que salió, está cuadrado y no hay nada que decidir.</p><div class="fin5-grupos__lista">' + g.map(function (x) {
        var pct = x.entra ? x.sale / x.entra * 100 : 100, cuadrado = !x.suma;
        return '<article class="fin5-grupo' + (x.suma < 0 ? ' fin5-grupo--neg' : '') + (cuadrado ? ' fin5-grupo--cuadrado' : x.decision === 'PENDIENTE' ? ' fin5-grupo--abierto' : '') + '" data-letra="' + txt(x.letra) + '">' +
          '<div class="fin5-grupo__cab"><span class="fin5-grupo__letra" style="--gh:' + tonoGrupo(x.letra) + '">' + txt(x.letra) + '</span><div class="fin5-grupo__quien"><b>' + txt(x.cliente || 'sin nombre') + '</b><small>' + x.filas + ' fila(s)</small></div>' +
            '<div class="fin5-grupo__sobra"><small>sobra</small><b class="' + (x.suma < 0 ? 'fin2-neg' : '') + '">' + plata(x.suma) + '</b></div></div>' +
          '<div class="fin5-progreso" title="Se pagó el ' + Math.round(pct) + '% de lo recibido"><span' + crece('g-' + d.periodo + '-' + x.letra, pct, 'width') + '></span></div>' +
          '<div class="fin5-grupo__nums"><span>Entró <b>' + plata(x.entra) + '</b></span><span>Salió <b>' + plata(x.sale) + '</b></span></div>' +
          (cuadrado ? '<p class="fin5-grupo__ok">' + U.ico('check', 13) + 'Cuadrado: entró lo mismo que salió.</p>'
            : '<label class="fin5-grupo__dec"><span>' + (x.suma < 0 ? 'Se pagó más de lo que mandó (' + plata(-x.suma) + '): ¿qué pasa?' : '¿Qué pasa con lo que sobra?') + '</span><select class="fin2-input js-f4-decision" data-letra="' + txt(x.letra) + '"' + (editable() ? '' : ' disabled') + '>' +
            DECIS.map(function (o) { return '<option value="' + o[0] + '"' + (x.decision === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>') +
          (x.otro_mes ? '<small class="fin4-grupo__aviso">' + U.ico('alerta', 13) + ' Tiene filas de otro mes' + (x.remanente_excel !== null ? ': según el Excel sobran ' + plata(x.remanente_excel) : '') + '.</small>' : '') +
          (x.excel && !cuadrado ? '<small class="fin5-nota">Viene del Excel BANCOS (su fila de cierre decía ' + txt(x.decision) + ').</small>' : '') +
        '</article>';
      }).join('') + '</div>' : '<p class="fin5-nota">Pon la misma letra en la columna <b>Grupo</b> a lo que el cliente mandó y a lo que se pagó por él (la fórmula de UNITARIO, sin fórmulas). Lo que sobra se calcula solo y tú eliges qué pasa con eso.</p>') + '</section>';
  }

  // ---- selección y edición, como en una planilla ----------------------------------------
  function td(r, c) { return x_.raiz().querySelector('.fin4-hoja td.fin4-cel[data-r="' + r + '"][data-c="' + c + '"]'); }
  function seleccionar(r, c, sinScroll) {
    var l = lineas(); if (!l.length) return;
    var antes = est_.sel.r, deNueva = l[antes] && l[antes].nueva;
    var viejo = x_.raiz().querySelector('.fin4-hoja td.fin4-sel'); if (viejo) viejo.classList.remove('fin4-sel');
    est_.sel = { r: Math.max(0, Math.min(l.length - 1, r)), c: Math.max(0, Math.min(COLS.length - 1, c)) };
    var el = td(est_.sel.r, est_.sel.c);
    if (el) { el.classList.add('fin4-sel'); if (!sinScroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    marcarGrupo(l[est_.sel.r] && l[est_.sel.r].f ? l[est_.sel.r].f.grupo : '');
    ayuda();
    // Al salir de la fila nueva con fecha y monto, se guarda (como al bajar en el Excel).
    if (deNueva && !(l[est_.sel.r] && l[est_.sel.r].nueva) && listo()) guardarNueva();
  }
  function marcarGrupo(letra) {
    var raiz = x_.raiz();
    Array.prototype.forEach.call(raiz.querySelectorAll('.fin5-mismo-grupo'), function (e) { e.classList.remove('fin5-mismo-grupo'); });
    if (!letra) return;
    Array.prototype.forEach.call(raiz.querySelectorAll('tr[data-grupo="' + letra + '"], .fin5-grupo[data-letra="' + letra + '"]'), function (e) { e.classList.add('fin5-mismo-grupo'); });
  }
  // La línea de ayuda dice qué falta en la fila elegida y ofrece lo que se puede hacer con ella.
  function ayuda() {
    var el = x_.raiz().querySelector('.js-f4-ayuda'); if (!el) return;
    var acc = x_.raiz().querySelector('.js-f5-acc-fila');
    var z = lineas()[est_.sel.r]; if (!z) { el.textContent = ''; if (acc) acc.innerHTML = ''; return; }
    if (est_.mensaje && Date.now() < est_.mensaje.hasta) { el.innerHTML = '<span class="fin5-ayuda-ok">' + U.ico('check', 13) + txt(est_.mensaje.t) + '</span>'; }
    else {
      var campo = COLS[est_.sel.c][0];
      var t = '';
      if (z.nueva) t = listo() ? 'Lista: Enter (o bajar) la guarda.' + (est_.borrador.fecha ? '' : ' Va con fecha ' + corta(fechaDefecto()) + '.') : 'Fila nueva: el día (o Enter para ' + corta(fechaDefecto()) + '), el nombre, la OBS y el monto. Ctrl+D copia la celda de arriba.';
      else if (z.f.temp) t = 'Guardando esta fila…';
      else {
        var f = z.f;
        if (f.banco === 'falta' && f.sug_doc) t = f.sug_doc.fuente + ': ' + f.sug_doc.motivo + '.' + (f.sug_doc.nombre ? ' Tócalo en «Qué es» para aceptarlo (o Enter en Nombre).' : '');
        else if (f.banco === 'falta') { var sg = sugerirNombre(f); t = 'El banco trae este movimiento y nadie lo anotó: escribe quién es y la OBS.' + (sg ? ' Sugerido: ' + sg + ' (Enter en Nombre).' : ''); }
        else if (faltaDe(f)) { var q = faltaDe(f), sp = q.tipo === 'plan' ? sugerirPlan(f) : ''; t = q.tipo === 'plan' ? 'Es un gasto de la empresa y le falta el plan de cuenta: escribe en qué se gastó (Sueldos, Comisión Banco, Caja Chica…).' + (sp ? ' Sugerido: ' + sp + ' (Enter en Plan de cuenta).' : '') : q.tipo === 'obs' ? 'Le falta la OBS (de quién es el dinero): A = ABONO, R = ABONO RENTA, I = IVA, M = IMPOSICIONES, S = SALDO, P = PENDIENTE.' + (f.grupo ? ' Está en el grupo ' + f.grupo + ': usa la misma OBS de las otras filas del grupo.' : '') : 'Le falta el nombre: el cliente, o el gasto (ARRIENDO, SUELDO…).'; }
        else if (f.sug_fact && !f.fact && (campo === 'fact' || campo === 'monto' || campo === 'nombre')) t = (f.sug_fact.certeza === 'alta' ? 'Factura sugerida: ' : 'Posible factura: ') + f.sug_fact.motivo + '. En «N° factura», Enter la acepta.';
        else if (f.banco === 'esperando') t = 'Anotada: falta que llegue en la cartola para comprobarla.';
        else t = f.que.t + (f.cliente ? ' · ' + f.cliente : '') + (f.plan ? ' · ' + f.plan : '') + (f.glosa ? ' · banco: ' + f.glosa : '');
        if (bloqueada(z, campo)) t += ' La fecha, el monto y el detalle vienen del banco.';
      }
      el.textContent = t;
    }
    // Pasar una fila del banco al mes vecino (lo contabilizado al día siguiente del cierre).
    if (acc) {
      var g = z.f && !z.f.temp && z.f.banco !== 'esperando' && editable() ? z.f : null;
      var of = est_.oferta && Date.now() < est_.oferta.hasta ? '<button type="button" class="fin5-mini fin5-mini--acento js-f5-oferta">' + U.ico('copiar', 13) + 'Poner «' + txt(est_.oferta.plan) + '» en ' + est_.oferta.ids.length + ' parecida(s)</button>' : '';
      acc.innerHTML = of + (!g ? '' : g.movida ? '<button type="button" class="fin5-mini js-f5-mover" data-id="' + txt(g.id) + '" data-p="">' + U.ico('calendario', 13) + 'Volver a su mes</button>'
        : '<button type="button" class="fin5-mini js-f5-mover" data-id="' + txt(g.id) + '" data-p="' + mesVecino(est_.periodo, -1) + '" title="Es del mes anterior">← ' + txt(mesCorto(mesVecino(est_.periodo, -1))) + '</button>' +
          '<button type="button" class="fin5-mini js-f5-mover" data-id="' + txt(g.id) + '" data-p="' + mesVecino(est_.periodo, 1) + '" title="Es del mes siguiente">' + txt(mesCorto(mesVecino(est_.periodo, 1))) + ' →</button>');
    }
  }
  function valorCrudo(z, campo) {
    if (z.nueva) { var b = est_.borrador; if (campo === 'fecha') return b.fecha ? corta(b.fecha) : ''; if (campo === 'monto') return b.monto ? String(b.monto) : ''; return b[campo] || ''; }
    var f = z.f;
    if (campo === 'fecha') return corta(f.fecha);
    if (campo === 'monto') return String(f.monto);
    return f[campo] || '';
  }
  function editar(inicial) {
    if (!editable()) return;
    var z = lineas()[est_.sel.r], campo = COLS[est_.sel.c][0], cel = td(est_.sel.r, est_.sel.c);
    if (!z || !cel) return;
    if (bloqueada(z, campo)) { avisoCelda(cel, z.f && z.f.temp ? 'Esta fila se está guardando.' : 'La fecha, el monto y el detalle vienen del banco: no se cambian aquí.'); return; }
    cel.insertAdjacentHTML('beforeend', '<input class="fin4-editor" autocomplete="off" spellcheck="false" aria-label="' + txt(COLS[est_.sel.c][1]) + '" aria-autocomplete="list"' + (campo === 'monto' ? ' inputmode="decimal"' : '') + '>');
    var inp = cel.querySelector('.fin4-editor');
    var valor = inicial !== undefined ? inicial : valorCrudo(z, campo);
    // Nombre de una fila del banco sin anotar: se propone quién es (del detalle del banco), listo para aceptar con Enter.
    if (inicial === undefined && campo === 'nombre' && !valor && z.f && z.f.banco === 'falta') valor = sugerirNombre(z.f);
    if (inicial === undefined && campo === 'plan' && !valor && z.f) valor = sugerirPlan(z.f);
    if (inicial === undefined && campo === 'fact' && !valor && z.f && z.f.sug_fact) valor = z.f.sug_fact.fact;
    inp.value = valor;
    est_.editando = { r: est_.sel.r, c: est_.sel.c, inp: inp };
    inp.focus(); if (inicial === undefined) inp.select();
    inp.addEventListener('input', function () { if (ac_) ac_.i = -1; abrirAc(true); });
    abrirAc(true);
  }
  function cancelar() { var e = est_.editando; cerrarAc(); if (!e) return; est_.editando = null; if (e.inp.parentNode) e.inp.parentNode.removeChild(e.inp); }
  // Lee lo escrito en una celda; devuelve el valor para el servidor o null si no se entiende (con aviso en la celda).
  function interpretar(campo, v, cel) {
    if (campo === 'fecha') { if (!v) return ''; var d = leerFecha(v, est_.periodo); if (!d) { avisoCelda(cel, 'Escribe el día (12) o la fecha (12-10).'); return null; } return d; }
    if (campo === 'monto') { if (!v) return ''; var m = leerMonto(v); if (m === null || m === 0) { avisoCelda(cel, 'Escribe el monto: 450.000 si entró, -450.000 si salió.'); return null; } return m; }
    if (campo === 'obs') { var o = v.toUpperCase().trim(); if (ATAJO_OBS[o]) o = ATAJO_OBS[o]; var hit = (est_.datos.listas.obs || []).filter(function (x) { return x.indexOf(o) === 0; }); if (o && hit.length === 1) o = hit[0]; if (o && (est_.datos.listas.obs || []).indexOf(o) === -1) { avisoCelda(cel, 'La OBS es una de estas: ' + est_.datos.listas.obs.join(', ') + '.'); return null; } return o; }
    if (campo === 'nombre' || campo === 'grupo') return v.toUpperCase().replace(/\s+/g, ' ');
    if (campo === 'plan') { var p = planDelCatalogo(v); return p || v; }
    return v;
  }
  function planDelCatalogo(v) {
    var n = String(v || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    var l = (est_.datos.listas.planes_ingreso || []).concat(est_.datos.listas.planes_egreso || [], est_.datos.listas.planes_fondos || []);
    return l.filter(function (p) { return p.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === n; })[0] || '';
  }
  function mover(r, c, hacia) {
    var l = lineas();
    if (hacia === 'abajo') seleccionar(r + 1, c);
    else if (hacia === 'derecha') { if (c >= COLS.length - 1) seleccionar(Math.min(r + 1, l.length - 1), 0); else seleccionar(r, c + 1); }
    else if (hacia === 'izquierda') seleccionar(r, c - 1);
    else seleccionar(r, c);
  }
  function confirmar(hacia) {
    var e = est_.editando; if (!e) return;
    var z = lineas()[e.r], campo = COLS[e.c][0], crudo = e.inp.value.trim();
    var antes = valorCrudo(z, campo), cel = td(e.r, e.c);
    cancelar();
    // Fila nueva: Enter en una fecha vacía usa la fecha propuesta.
    if (z && z.nueva && campo === 'fecha' && !crudo && hacia === 'abajo' && !est_.borrador.fecha) crudo = corta(fechaDefecto());
    if (crudo === antes) { if (z && z.nueva && hacia === 'abajo' && listo()) { guardarNueva(); return; } mover(e.r, e.c, hacia); return; }
    var v = interpretar(campo, crudo, cel);
    if (v === null) { seleccionar(e.r, e.c); editar(crudo); return; }
    if (!z) return;
    if (z.nueva) {
      var b = est_.borrador;
      if (v === '') delete b[campo]; else b[campo] = v;
      if (campo === 'fecha' && v) est_.ultimaFecha = v;
      if (campo === 'nombre' && v) { var hecho = completarDesdeMemoria(v, b, b, b.monto); if (hecho) mensaje('Como la última vez: ' + hecho); }
      repintarFila(e.r);
      // Se guarda al terminar la fila (Enter o salir de la última columna), no a mitad: así el nombre y la OBS van juntos.
      if (listo() && (hacia === 'abajo' || (hacia === 'derecha' && e.c >= COLS.length - 1))) { guardarNueva(); return; }
      mover(e.r, e.c, hacia); return;
    }
    // Pinta lo escrito de inmediato y guarda en orden (cola); si el servidor no lo acepta, vuelve atrás.
    var f = z.f, campos = {}; campos[campo] = v;
    if (campo === 'nombre' && v) { var h2 = completarDesdeMemoria(v, f, campos, f.monto); if (h2) mensaje('Como la última vez: ' + h2); }
    var previo = {}; Object.keys(campos).forEach(function (k) { previo[k] = f[k]; f[k] = campos[k]; });
    repintarFila(e.r);
    Object.keys(campos).forEach(function (k) { var c2 = td(e.r, colDe(k)); if (c2) c2.classList.add('fin5-guardando'); });
    mover(e.r, e.c, hacia);
    encolar(function () {
      return x_.api('finanzasHojaGuardar', { id: f.id, expected_version: f.version, campos: campos }).then(function (r) {
        if (!r || !r.ok) {
          Object.keys(previo).forEach(function (k) { f[k] = previo[k]; });
          if (r && r.boveda_cerrada) { rescateDe_().cambios.push({ id: f.id, campos: campos, campo: Object.keys(campos).join(', '), texto: Object.keys(campos).map(function (k) { return campos[k]; }).join(' · '), quien: f.nombre || f.glosa || '', fecha: f.fecha }); return; }
          error(r, 'No se pudo guardar.'); return;
        }
        if (r.data && r.data.version !== undefined) f.version = r.data.version;
        est_.guardados.push(f.id);
      });
    });
    if (campo === 'plan' && v && f.monto < 0) ofrecerParecidas(f, v);
  }
  function colDe(campo) { for (var i = 0; i < COLS.length; i++) if (COLS[i][0] === campo) return i; return -1; }
  // La fila nueva se guarda en segundo plano: aparece de inmediato (en gris, «guardando…») y la siguiente queda lista.
  function guardarNueva() {
    var b = est_.borrador;
    if (!listo()) return;
    if (!b.fecha) b.fecha = fechaDefecto();
    if (b.fecha.slice(0, 7) !== est_.periodo) x_.aviso('La fecha es de otro mes (' + mesLargo(b.fecha.slice(0, 7)) + '): la fila quedará en ese mes.', 'alerta');
    est_.ultimaFecha = b.fecha;
    var tmp = { id: 'tmp-' + Date.now(), temp: true, fecha: b.fecha, monto: b.monto, nombre: b.nombre || '', obs: b.obs || '', plan: b.plan || '', grupo: b.grupo || '', fact: b.fact || '', glosa: b.glosa || '', banco: 'esperando', que: { k: 'rev', t: '' } };
    est_.temporales = (est_.temporales || []).concat([tmp]);
    est_.borrador = {};
    var campos = Object.assign({}, b);
    repintarHoja();
    seleccionar(lineas().length - 1, campos.fecha ? 1 : 0, false);
    encolar(function () {
      return x_.api('finanzasHojaGuardar', { cuenta_ref: est_.cuenta, campos: campos }).then(function (r) {
        if (!r || !r.ok) {
          est_.temporales = (est_.temporales || []).filter(function (t) { return t !== tmp; });
          // La bóveda se cerró mientras se guardaba: la fila va al rescate (se ofrece al volver a entrar).
          if (r && r.boveda_cerrada) { rescateDe_().filas.push(campos); return; }
          if (!Object.keys(est_.borrador).length) est_.borrador = campos;
          error(r, 'No se pudo anotar la fila.'); repintarHoja(); return;
        }
        if (r.data.en_banco) mensaje('Anotada y unida con su movimiento del banco');
        est_.guardados.push(r.data.id);
        if (campos.fecha.slice(0, 7) !== est_.periodo) { est_.periodo = campos.fecha.slice(0, 7); est_.irAlMes = true; }
      });
    });
  }
  function repintarHoja() {
    var tb = x_.raiz().querySelector('.fin4-hoja tbody'); if (!tb) return;
    var ed = editable();
    tb.innerHTML = cuerpoHoja(ed);
    seleccionar(est_.sel.r, est_.sel.c, true);
  }
  // Repinta una sola fila (lo escrito se ve al instante, sin tocar el resto de la hoja).
  function repintarFila(i) {
    var tb = x_.raiz().querySelector('.fin4-hoja tbody'), z = lineas()[i]; if (!tb || !z) return;
    var tr = tb.querySelector('tr.fin4-fila[data-i="' + i + '"]'); if (!tr) { repintarHoja(); return; }
    var t = document.createElement('tbody'); t.innerHTML = filaHtml(z, i, editable());
    tr.parentNode.replaceChild(t.firstElementChild, tr);
    if (est_.sel.r === i) { var el = td(i, est_.sel.c); if (el) el.classList.add('fin4-sel'); }
  }
  // Aplica el filtro y la búsqueda sin recargar: las filas visibles se repintan y los chips se marcan.
  function filtrar(escribiendo) {
    if (est_.editando) cancelar();
    Array.prototype.forEach.call(x_.raiz().querySelectorAll('.js-f5-filtro'), function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === est_.filtro)); });
    est_.sel.r = 0;
    var c = cuerpoPlanilla(); if (c) reemplazarEn(c, '.fin5-guia', guiaHtml(est_.datos));
    repintarHoja();
    if (!escribiendo) { var env = x_.raiz().querySelector('.fin4-hoja-env'); if (env) env.scrollTop = 0; }
  }
  function borrarCelda() {
    if (!editable()) return;
    var z = lineas()[est_.sel.r], campo = COLS[est_.sel.c][0];
    if (!z) return;
    if (z.nueva) { delete est_.borrador[campo]; repintarFila(est_.sel.r); return; }
    if (z.f.temp || z.f.banco === 'falta') return;
    if (campo === 'fecha' || campo === 'monto') {
      var f = z.f;
      U.confirmar({ titulo: f.banco === 'esperando' ? '¿Borrar esta fila?' : '¿Borrar lo anotado en esta fila?', texto: corta(f.fecha) + ' · ' + plata(f.monto) + (f.nombre ? ' · ' + f.nombre : '') + (f.banco === 'esperando' ? '' : '. El movimiento del banco queda «falta anotar».'), boton: 'Borrar', peligro: true }).then(function (si) {
        if (!si) return;
        encolar(function () { return x_.api('finanzasHojaBorrar', { id: f.id, expected_version: f.version }).then(function (r) { if (!r || !r.ok) error(r, 'No se pudo borrar.'); else mensaje('Borrado'); }); });
      });
      return;
    }
    if (bloqueada(z, campo) || !z.f[campo]) return;
    var campos = {}; campos[campo] = '';
    var g = z.f, previo = g[campo]; g[campo] = ''; repintarFila(est_.sel.r);
    encolar(function () { return x_.api('finanzasHojaGuardar', { id: g.id, expected_version: g.version, campos: campos }).then(function (r) { if (!r || !r.ok) { g[campo] = previo; error(r, 'No se pudo borrar.'); return; } if (r.data && r.data.version !== undefined) g.version = r.data.version; est_.guardados.push(g.id); }); });
  }

  // ---- guardar en orden, sin recargar la página --------------------------------------------------------
  // Cada cambio entra a una cola: se manda con la versión que dejó el anterior (no choca consigo mismo) y, cuando la
  // cola queda vacía, se piden los datos una vez y se cambian solo las filas y cifras que cambiaron.
  var cola_ = Promise.resolve(), enCola_ = 0;
  function encolar(fn) {
    enCola_++; estadoGuardado();
    cola_ = cola_.then(fn).catch(function () { /* el error ya se mostró */ }).then(function () {
      enCola_--; estadoGuardado();
      if (!enCola_) {
        var ids = est_.guardados.splice(0);
        if (est_.irAlMes) { est_.irAlMes = false; ver(x_); return; }
        recargar(null, undefined, ids);
      }
    });
    return cola_;
  }
  function estadoGuardado() {
    var el = x_ && x_.raiz() && x_.raiz().querySelector('.js-f5-guardado'); if (!el) return;
    clearTimeout(el._t);
    if (enCola_) { el.className = 'fin5-guardado fin5-guardado--on js-f5-guardado'; el.innerHTML = '<i class="fin5-giro"></i>Guardando…'; return; }
    el.className = 'fin5-guardado fin5-guardado--ok js-f5-guardado'; el.innerHTML = U.ico('check', 13) + 'Guardado';
    el._t = setTimeout(function () { el.className = 'fin5-guardado js-f5-guardado'; el.innerHTML = ''; }, 1800);
  }
  // Cambia en la página solo lo que cambió: cifras de arriba, chips, banco, grupos y las filas distintas.
  function parchar(destellar) {
    var c = cuerpoPlanilla(), d = est_.datos; if (!c) return;
    // Si lo filtrado ya no tiene filas (se completó lo último), se vuelve a ver todo en vez de una tabla vacía.
    if (est_.filtro !== 'todas' && !d.filas.some(function (f) { return pasaFiltro(f); })) { est_.filtro = 'todas'; est_.sel.r = 0; }
    c.setAttribute('data-quieto', '1');
    [['.fin5-mini-env', miniHtml(d)], ['.fin5-camino', caminoHtml(d)], ['.fin5-guia', guiaHtml(d)], ['.fin5-kpis', kpisHtml(d)], ['.fin5-chips', chipsHtml(d)], ['.fin5-banco', bancoHtml(d)], ['.fin5-paso-env', pasoHtml(d)], ['.fin5-grupos', gruposHtml(d)]].forEach(function (x) { reemplazarEn(c, x[0], x[1]); });
    var bm = c.querySelector('.js-f5-barra-mes'); if (bm) bm.textContent = mesLargo(d.periodo) + ' · ' + d.filas.length + ' fila(s)';
    var tb = c.querySelector('.fin4-hoja tbody');
    if (tb) {
      var ed = editable(), l = lineas(), viejas = Array.prototype.slice.call(tb.querySelectorAll('tr.fin4-fila'));
      var mismas = !tb.querySelector('.fin5-sin') && viejas.length === l.length && l.every(function (z, i) { return (viejas[i].getAttribute('data-id') || '') === (z.f ? z.f.id : ''); });
      if (!mismas) tb.innerHTML = cuerpoHoja(ed);
      else l.forEach(function (z, i) {
        if (est_.editando && est_.editando.r === i) return; // no se pisa la celda que se está escribiendo
        var html = filaHtml(z, i, ed), t = document.createElement('tbody'); t.innerHTML = html;
        var nueva = t.firstElementChild;
        if (viejas[i].getAttribute('data-firma') !== nueva.getAttribute('data-firma')) viejas[i].parentNode.replaceChild(nueva, viejas[i]);
      });
      (destellar || []).forEach(function (id) { var tr = tb.querySelector('tr[data-id="' + id + '"]'); if (tr) { tr.classList.remove('fin5-destello'); void tr.offsetWidth; tr.classList.add('fin5-destello'); } });
    }
    x_.aplicarCapacidades(c);
    activar(c);
    observarResumen();
    celebrar(d);
  }
  function reemplazarEn(cont, sel, html) {
    var el = cont.querySelector(sel); if (!el) return;
    var t = document.createElement('div'); t.innerHTML = html;
    if (t.firstElementChild) el.parentNode.replaceChild(t.firstElementChild, el);
  }
  function mensaje(t) { est_.mensaje = { t: t, hasta: Date.now() + 3500 }; ayuda(); setTimeout(function () { if (est_.mensaje && Date.now() >= est_.mensaje.hasta) { est_.mensaje = null; ayuda(); } }, 3600); }
  // Un error en una celda se muestra en ella (sacudida y mensaje) en vez de un aviso flotante.
  function avisoCelda(cel, t) {
    if (cel) { cel.classList.remove('fin5-err'); void cel.offsetWidth; cel.classList.add('fin5-err'); }
    var el = x_.raiz().querySelector('.js-f4-ayuda'); if (el) el.innerHTML = '<span class="fin5-ayuda-err">' + U.ico('alerta', 13) + txt(t) + '</span>';
  }

  // ---- la fila nueva: fecha propuesta, lista para guardar, lo de la última vez -----------------------------
  function fechaDefecto() {
    if (est_.ultimaFecha && est_.ultimaFecha.slice(0, 7) === est_.periodo) return est_.ultimaFecha;
    var fs = (est_.datos && est_.datos.filas || []).map(function (f) { return f.fecha; }).filter(function (f) { return f && f.slice(0, 7) === est_.periodo; }).sort();
    if (fs.length) return fs[fs.length - 1];
    return hoy().slice(0, 7) === est_.periodo ? hoy() : est_.periodo + '-01';
  }
  function listo() { var b = est_.borrador || {}; return !!(b.monto && (b.fecha || b.nombre || b.obs)); }
  // Al escribir un nombre conocido, la OBS y el plan vacíos se completan como la última vez (si el sentido calza).
  function completarDesdeMemoria(nombre, actual, campos, monto) {
    var m = ((est_.datos && est_.datos.listas.memoria) || {})[norm(nombre).replace(/\s+/g, ' ').trim()];
    if (!m) return '';
    if (monto && m.signo && (monto < 0 ? -1 : 1) !== m.signo) return '';
    var hecho = [];
    if (!actual.obs && m.obs) { campos.obs = m.obs; hecho.push(m.obs); }
    if (!actual.plan && m.plan) { campos.plan = m.plan; hecho.push(m.plan); }
    return hecho.join(' · ');
  }
  // Quién es un movimiento del banco sin anotar: el pagador del detalle del banco o el nombre de la glosa, llevado al
  // nombre corto que ya se usa en la planilla si lo hay.
  function sugerirNombre(f) {
    if (f.sug_doc && f.sug_doc.nombre) return f.sug_doc.nombre; // con respaldo: historial de pagos o transferencias del BCI
    var base = f.quien_banco || (/(?:TRANSFER(?:ENCIA)?\s+(?:RECIBIDA\s+)?DE|ENVIADA\s+A|ABONO\s+TERCEROS\s+[\dK.\-]+)\s+(.+)$/i.exec(f.glosa || '') || [])[1] || '';
    base = norm(base).replace(/[^A-Z0-9 ]/g, ' ').replace(/\b(SPA|LTDA|LIMITADA|EIRL|S A)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (base.length < 3) return '';
    var k = base.slice(0, Math.min(10, base.length));
    var nombres = (est_.datos.listas.nombres || []);
    var hit = nombres.filter(function (n) { return norm(n.n).indexOf(k) === 0 || norm(n.quien).indexOf(k) === 0; })[0];
    return hit ? hit.n : base.split(' ').slice(0, 3).join(' ');
  }
  // Ctrl+D: copia la celda de la fila de arriba (como rellenar hacia abajo en Excel).
  function copiarArriba() {
    if (!editable() || est_.editando) return;
    var l = lineas(), z = l[est_.sel.r], arriba = l[est_.sel.r - 1], campo = COLS[est_.sel.c][0];
    if (!z || !arriba || !arriba.f || bloqueada(z, campo)) return;
    var v = valorCrudo(arriba, campo); if (!v) return;
    editar(v); confirmar();
  }

  // ---- autocompletar al escribir (nombres, OBS, planes y grupos) -------------------------------------------
  var ac_ = null;
  function opcionesAc(campo, q, z) {
    var d = est_.datos, L = d.listas, nq = norm(q).replace(/\s+/g, ' ').trim();
    var monto = z && z.f ? z.f.monto : est_.borrador.monto, obs = z && z.f ? z.f.obs : est_.borrador.obs;
    var lista = [];
    if (campo === 'nombre') {
      var mem = L.memoria || {}, vistos = {};
      (L.nombres || []).forEach(function (n) { vistos[norm(n.n)] = 1; lista.push({ v: n.n, sub: n.quien, mem: mem[norm(n.n)] }); });
      Object.keys(mem).forEach(function (k) { if (!vistos[k]) lista.push({ v: k, sub: '', mem: mem[k] }); });
      if (!nq) {
        var sg = z && z.f && z.f.banco === 'falta' ? sugerirNombre(z.f) : '';
        lista = lista.filter(function (o) { return o.mem; }).sort(function (a, b) { return String(b.mem.fecha).localeCompare(String(a.mem.fecha)); }).slice(0, 6);
        if (sg) lista.unshift({ v: sg, sub: 'según el banco', sugerido: true, mem: mem[norm(sg)] });
        return lista;
      }
    } else if (campo === 'obs') {
      var letra = {}; Object.keys(ATAJO_OBS).forEach(function (k) { letra[ATAJO_OBS[k]] = k; });
      lista = (L.obs || []).map(function (o) { return { v: o, sub: AYUDA_OBS[o] || '', tecla: letra[o] }; });
      if (nq.length === 1 && ATAJO_OBS[nq]) return lista.filter(function (o) { return o.v === ATAJO_OBS[nq]; }).concat(lista.filter(function (o) { return o.v !== ATAJO_OBS[nq]; }));
      if (!nq) return lista;
    } else if (campo === 'plan') {
      var fondos = /^(IVA|IMPOSICIONES|SALDO|PENDIENTE)$/.test(obs || '');
      var l = fondos ? L.planes_fondos : monto < 0 ? L.planes_egreso : monto > 0 ? L.planes_ingreso : (L.planes_ingreso || []).concat(L.planes_egreso || []);
      lista = (l || []).map(function (p) { return { v: p, sub: fondos ? 'fondos del cliente' : monto < 0 ? 'gasto' : monto > 0 ? 'ingreso' : '' }; });
      var sp = z && z.f ? sugerirPlan(z.f) : '';
      if (sp) { lista = lista.filter(function (o) { return norm(o.v) !== norm(sp); }); lista.unshift({ v: sp, sub: 'sugerido para esta fila', sugerido: true }); }
      if (!nq) return lista.slice(0, 10);
    } else if (campo === 'grupo') {
      var gs = (d.grupos || []).map(function (g) { return { v: g.letra, sub: (g.cliente || 'sin nombre') + ' · ' + g.filas + ' fila(s) · sobra ' + plata(g.suma) }; });
      var usadas = gs.map(function (g) { return g.v; }), libre = ''; for (var n = 0; n < 702 && !libre; n++) if (usadas.indexOf(letraGrupo(n)) === -1) libre = letraGrupo(n);
      if (libre) gs.unshift({ v: libre, sub: 'grupo nuevo (la siguiente letra libre)' });
      lista = gs;
      if (!nq) return lista;
    } else return [];
    var pts = function (o) { var n = norm(o.v), s = norm(o.sub || ''); return n.indexOf(nq) === 0 ? 0 : (' ' + n).indexOf(' ' + nq) !== -1 ? 1 : n.indexOf(nq) !== -1 ? 2 : s.indexOf(nq) !== -1 ? 3 : 9; };
    return lista.map(function (o) { o.p = pts(o); return o; }).filter(function (o) { return o.p < 9; })
      .sort(function (a, b) { return a.p - b.p || ((b.mem && b.mem.veces) || 0) - ((a.mem && a.mem.veces) || 0) || a.v.localeCompare(b.v); }).slice(0, 8);
  }
  // Lo que se va entendiendo al escribir una fecha o un monto.
  function pistaAc(campo, q) {
    q = String(q || '').trim();
    if (campo === 'fecha') { if (!q) return 'Enter = ' + corta(fechaDefecto()); var f = leerFecha(q, est_.periodo); return f ? '→ ' + Number(f.slice(8)) + ' de ' + MESES_[Number(f.slice(5, 7)) - 1] + ' ' + f.slice(0, 4) : 'Escribe el día (12) o la fecha (12-07)'; }
    if (campo === 'monto') { if (!q) return '450.000 si entró · −450.000 si salió'; var m = leerMonto(q); return m ? (m > 0 ? '↓ entra ' : '↑ sale ') + plata(m) : 'Solo números (puntos y signo menos)'; }
    return '';
  }
  function marcar(v, q) {
    var nq = norm(q).trim(); if (!nq) return txt(v);
    var i = norm(v).indexOf(nq); if (i === -1) return txt(v);
    return txt(v.slice(0, i)) + '<mark>' + txt(v.slice(i, i + nq.length)) + '</mark>' + txt(v.slice(i + nq.length));
  }
  function abrirAc(nuevo) {
    var e = est_.editando; if (!e) { cerrarAc(); return; }
    var campo = COLS[e.c][0], z = lineas()[e.r], q = e.inp.value;
    var items = opcionesAc(campo, q, z), pista = pistaAc(campo, q);
    if (!items.length && !pista) { cerrarAc(); return; }
    if (!ac_) {
      var el = document.createElement('div'); el.className = 'fin5-ac'; el.setAttribute('role', 'listbox'); document.body.appendChild(el);
      ac_ = { el: el, i: -1, items: [] };
      el.addEventListener('mousedown', function (ev) { var it = ev.target.closest('[data-k]'); ev.preventDefault(); if (it) elegirAc(+it.dataset.k, 'derecha'); });
    }
    ac_.items = items; ac_.campo = campo;
    // Se marca la mejor opción cuando es inequívoca: Enter la acepta. En el nombre solo si lo escrito es su comienzo.
    if (nuevo || ac_.i >= items.length) {
      var nq = norm(q).trim();
      ac_.i = !items.length ? -1 : (campo === 'obs' || campo === 'plan' || campo === 'grupo') && nq ? 0 : campo === 'nombre' && (items[0].sugerido && !nq || nq.length >= 2 && norm(items[0].v).indexOf(nq) === 0) ? 0 : -1;
    }
    ac_.el.innerHTML = (pista ? '<div class="fin5-ac__pista">' + txt(pista) + '</div>' : '') + items.map(function (o, k) {
      var tag = o.tecla ? '<kbd>' + o.tecla + '</kbd>' : o.mem && campo === 'nombre' ? '<span class="fin5-ac__mem">' + txt(o.mem.obs + (o.mem.plan ? ' · ' + o.mem.plan : '')) + '</span>' : '';
      return '<div class="fin5-ac__op' + (k === ac_.i ? ' fin5-ac__op--sel' : '') + (o.sugerido ? ' fin5-ac__op--sug' : '') + '" role="option" data-k="' + k + '" aria-selected="' + (k === ac_.i) + '"><div><b>' + marcar(o.v, q) + '</b>' + (o.sub ? '<small>' + txt(o.sub) + '</small>' : '') + '</div>' + tag + '</div>';
    }).join('') + (items.length ? '<div class="fin5-ac__pie"><kbd>↑</kbd><kbd>↓</kbd> elegir · <kbd>Enter</kbd> aceptar · <kbd>Esc</kbd> cerrar</div>' : '');
    var r = e.inp.getBoundingClientRect(), alto = ac_.el.offsetHeight || 240;
    ac_.el.style.minWidth = Math.max(r.width, 280) + 'px';
    ac_.el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 280) - 8)) + 'px';
    ac_.el.style.top = (r.bottom + alto + 8 > window.innerHeight ? Math.max(8, r.top - alto - 6) : r.bottom + 4) + 'px';
    var sel = ac_.el.querySelector('.fin5-ac__op--sel'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }
  function cerrarAc() { if (ac_) { if (ac_.el.parentNode) ac_.el.parentNode.removeChild(ac_.el); ac_ = null; } }
  function elegirAc(k, hacia) { var it = ac_ && ac_.items[k]; if (!it || !est_.editando) return; est_.editando.inp.value = it.v; cerrarAc(); confirmar(hacia); }
  function moverAc(n) { if (!ac_ || !ac_.items.length) return false; ac_.i = (ac_.i + n + ac_.items.length) % ac_.items.length; abrirAc(false); return true; }

  // ---- pasar filas del banco a otro mes y abrir cualquier mes ---------------------------------------------------
  function moverFilas(ids, p) {
    if (!ids.length) return;
    encolar(function () {
      return x_.api('finanzasHojaMoverMes', { ids: ids, periodo: p }).then(function (r) {
        if (!r || !r.ok) { error(r, 'No se pudo mover.'); return; }
        mensaje(p ? r.data.movidas + ' fila(s) pasada(s) a ' + mesLargo(p) : 'La fila volvió a su mes');
      });
    });
  }
  function irMes(p) {
    if (!/^\d{4}-\d{2}$/.test(p)) return;
    cerrarMeses();
    est_.periodo = p; est_.borrador = {}; est_.temporales = [];
    if ((est_.datos && est_.datos.meses || []).indexOf(p) === -1 && (est_.extras || []).indexOf(p) === -1) est_.extras = (est_.extras || []).concat([p]);
    x_.contexto({ periodo_hoja: p, meses_extra: est_.extras });
    ver(x_);
  }
  var pop_ = null;
  function cerrarMeses() { if (pop_) { if (pop_.el.parentNode) pop_.el.parentNode.removeChild(pop_.el); pop_ = null; } }
  function abrirMeses(btn) {
    if (pop_) { cerrarMeses(); return; }
    var con = {}; (est_.datos.meses || []).forEach(function (m) { con[m] = 1; });
    var el = document.createElement('div'); el.className = 'fin5-pop-meses'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Abrir otro mes');
    document.body.appendChild(el);
    pop_ = { el: el, anio: Number(est_.periodo.slice(0, 4)) || Number(hoy().slice(0, 4)) };
    function pintarPop() {
      var a = pop_.anio, actual = est_.periodo, hoyM = hoy().slice(0, 7);
      el.innerHTML = '<div class="fin5-pop-meses__cab"><button type="button" class="fin5-mini js-pm-ant" aria-label="Año anterior">‹</button><b>' + a + '</b><button type="button" class="fin5-mini js-pm-sig" aria-label="Año siguiente">›</button></div>' +
        '<div class="fin5-pop-meses__grid">' + MESES_.map(function (n, i) {
          var p = a + '-' + ('0' + (i + 1)).slice(-2);
          return '<button type="button" class="fin5-pop-mes js-pm-mes' + (p === actual ? ' fin5-pop-mes--sel' : '') + (p === hoyM ? ' fin5-pop-mes--hoy' : '') + '" data-p="' + p + '">' + txt(n.slice(0, 3)) + (con[p] ? '<i title="Con movimientos"></i>' : '') + '</button>';
        }).join('') + '</div><p class="fin5-nota">Elige el mes que quieras anotar, aunque todavía no tenga movimientos. <i class="fin5-pt fin5-pt--acento"></i> con datos.</p>';
    }
    pintarPop();
    var r = btn.getBoundingClientRect();
    el.style.top = (r.bottom + 6) + 'px'; el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 280)) + 'px';
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-pm-ant')) { pop_.anio--; pintarPop(); }
      else if (b.classList.contains('js-pm-sig')) { pop_.anio++; pintarPop(); }
      else if (b.classList.contains('js-pm-mes')) irMes(b.dataset.p);
    });
    var primero = el.querySelector('.fin5-pop-mes--sel') || el.querySelector('.js-pm-mes'); if (primero) primero.focus();
  }
  // ---- pegar filas copiadas del Excel ---------------------------------------------------
  // Orden del Excel BANCOS (TOTAL · SALDO · FECHA · DETALLE · PLAN · UNITARIO · OBS · DETALLE BANCO) o el de esta hoja.
  function leerPegado(texto) {
    var filas = String(texto || '').replace(/\r/g, '').split('\n').filter(function (s) { return s.trim(); }).map(function (s) { return s.split('\t'); });
    if (!filas.length || filas[0].length < 3) return null;
    var cab = filas[0].map(function (c) { return String(c).trim().toUpperCase(); });
    var out = [], desde = 0, iF;
    if (cab.indexOf('FECHA') !== -1) { desde = 1; iF = cab.indexOf('FECHA'); } else iF = filas[0].findIndex(function (c) { return /[\/\-.]/.test(c) && leerFecha(c, est_.periodo); });
    if (iF === -1) return null;
    filas.slice(desde).forEach(function (c) {
      var bancos = iF >= 2;
      var f = bancos ? { monto: leerMonto(c[iF - 2]), fecha: leerFecha(c[iF], est_.periodo), alias: c[iF + 1], plan: c[iF + 2], obs: c[iF + 4], glosa: c[iF + 5] }
        : { fecha: leerFecha(c[iF], est_.periodo), alias: c[iF + 1], obs: c[iF + 2], plan: c[iF + 3], monto: leerMonto(c[iF + 4]), grupo: c[iF + 5], fact: c[iF + 6], glosa: c[iF + 7] };
      if (!f.fecha || !f.monto) return;
      var o = String(f.obs || '').trim().toUpperCase();
      f.obs = (est_.datos.listas.obs || []).indexOf(o) !== -1 ? o : '';
      f.alias = String(f.alias || '').trim(); f.plan = planDelCatalogo(f.plan) || String(f.plan || '').trim(); f.glosa = String(f.glosa || '').trim();
      out.push(f);
    });
    return out;
  }
  function pegar(texto) {
    var filas = leerPegado(texto);
    if (!filas) { x_.aviso('No encuentro la fecha en lo pegado. Copia desde la columna TOTAL hasta DETALLE BANCO del Excel.', 'error'); return; }
    if (!filas.length) { x_.aviso('Lo pegado no trae filas con fecha y monto.', 'error'); return; }
    var suma = filas.reduce(function (s, f) { return s + f.monto; }, 0);
    U.confirmar({ titulo: '¿Anotar ' + filas.length + ' fila(s)?', texto: 'Suman ' + plata(suma) + '. Las que ya estén en la cartola se unen solas con el banco.', boton: 'Anotar' }).then(function (si) {
      if (!si) return;
      var lotes = []; for (var i = 0; i < filas.length; i += 300) lotes.push(filas.slice(i, i + 300));
      var total = 0, banco = 0;
      lotes.reduce(function (p, l) { return p.then(function (ok) { if (!ok) return false; return x_.api('finanzasRegistroAnotar', { cuenta_ref: est_.cuenta, filas: l }).then(function (r) { if (!r || !r.ok) { error(r, 'No se pudo anotar.'); return false; } total += r.data.anotadas; banco += r.data.en_banco; return true; }); }); }, Promise.resolve(true))
        .then(function () { if (total) x_.aviso(total + ' fila(s) anotadas · ' + banco + ' unidas con el banco.', 'exito'); recargar(null); });
    });
  }
  function pegarDialogo() {
    var dr = U.drawer({ titulo: 'Pegar filas desde Excel', subtitulo: '<span class="fin2-ayuda">Copia las filas de la planilla BANCOS (desde TOTAL hasta DETALLE BANCO) y pégalas aquí. También puedes pegar directo en la planilla con Ctrl+V.</span>',
      cuerpo: '<div class="fin2-p"><label class="fin2-campo"><span>Filas copiadas</span><textarea class="fin2-input fin4-pegado js-f4-pegado" rows="9" placeholder="Pega aquí (Ctrl+V)"></textarea></label></div>',
      pie: U.boton({ texto: 'Revisar y anotar', icono: 'check', variante: 'primario', clase: 'js-f4-pegado-ok' }) });
    dr.el.querySelector('.js-f4-pegado-ok').addEventListener('click', function () { var t = dr.el.querySelector('.js-f4-pegado').value; dr.cerrar(); pegar(t); });
    dr.el.querySelector('.js-f4-pegado').focus();
  }

  // =====================================================================================
  //  Reportes: FLUJO, saldo por cliente y cobranza
  // =====================================================================================
  var rep_ = { pano: null, filtroPano: 'todos', empresaPano: '', buscaPano: '', fin: null, flujoVista: 'real', flujoCuenta: '', cobVista: 'facturas', deudas: null, filtroDeuda: 'debe', buscaDeuda: '', hasta: '', meses: 6, empresa: '', periodo: '', facturas: 'abiertas', vacias: false, buscaCli: '', buscaFact: '', saldos: null, cobros: null };
  function selectorMes(clase, actual, meses, etiqueta) { return '<label class="fin5-select">' + U.ico('calendario', 15) + '<select class="' + clase + '" aria-label="' + txt(etiqueta || 'Mes') + '">' + meses.map(function (m) { return '<option value="' + m + '"' + (m === actual ? ' selected' : '') + '>' + txt(mesLargo(m)) + '</option>'; }).join('') + '</select></label>'; }
  function ultimosMeses(n) { var out = [], a = hoy().slice(0, 7).split('-').map(Number); for (var i = 0; i < n; i++) { var d = new Date(Date.UTC(a[0], a[1] - 1 - i, 1)); out.push(d.toISOString().slice(0, 7)); } return out; }
  // Mismo reporte con otro filtro: se atenúa lo que hay (sin pantalla en blanco) y se cambia solo el cuerpo al llegar.
  function atenuar(vista) { var c = x_.raiz() && x_.raiz().querySelector('.fin5[data-vista="' + vista + '"]'); if (c) c.classList.add('fin5-cargando'); return !!c; }
  function paginaVista(vista, html) {
    var c = x_.raiz() && x_.raiz().querySelector('.fin5[data-vista="' + vista + '"]');
    var t = document.createElement('div'); t.innerHTML = html;
    var cuerpo = t.querySelector('.sx2-pagina__cuerpo');
    if (c && cuerpo) { c.setAttribute('data-quieto', '1'); c.innerHTML = cuerpo.innerHTML; c.classList.remove('fin5-cargando'); return; }
    x_.pagina(html);
    var nuevo = x_.raiz().querySelector('.sx2-pagina__cuerpo.fin5'); if (nuevo) nuevo.setAttribute('data-vista', vista);
  }
  function falla(x, vista, titulo, r) { if (r && !r.boveda_cerrada) x.pagina(x.cab(vista) + vacioHtml('alerta', titulo, (r && r.message) || 'Inténtalo de nuevo.', '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>')); }

  // ---- FLUJO ------------------------------------------------------------------------------
  function verFlujo(x) {
    x_ = x; enlazar();
    // v6: el mes es uno solo para todo Finanzas (el que se eligió en la planilla, el informe o el cierre).
    rep_.hasta = mesComun(x) || rep_.hasta || hoy().slice(0, 7);
    var t = x.turno();
    if (!atenuar('flujo')) x.pagina(x.cab('flujo') + U.esqueleto('tabla', 14));
    x.api('finanzasHojaFlujo', { hasta: rep_.hasta, meses: rep_.meses, empresa: rep_.empresa, cuenta_ref: rep_.flujoCuenta }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'flujo', 'No se pudo armar el FLUJO', r); return; }
      rep_.flujo = r.data;
      pintarFlujo();
    });
  }
  function pintarFlujo() {
    var x = x_, d = rep_.flujo, M = d.meses;
    var tot = function (val) { return M.reduce(function (s, m) { return s + ((val || {})[m] || 0); }, 0); };
    function suma(lista) { var o = {}; lista.forEach(function (l) { M.forEach(function (m) { o[m] = (o[m] || 0) + (l.valores[m] || 0); }); }); return o; }
    var ti = suma(d.ingresos), te = suma(d.egresos), mg = {}; M.forEach(function (m) { mg[m] = (ti[m] || 0) - (te[m] || 0); });
    var ocultas = 0;
    function fila(nombre, val, clase, tono, siempre) {
      var vs = M.map(function (m) { return (val || {})[m] || 0; }), total = vs.reduce(function (a, b) { return a + b; }, 0);
      if (!siempre && !rep_.vacias && !vs.some(Boolean)) { ocultas++; return ''; }
      var max = Math.max.apply(null, vs.map(Math.abs).concat([1]));
      return '<tr' + (clase ? ' class="' + clase + '"' : '') + (tono ? ' data-tono="' + tono + '"' : '') + '><th>' + txt(nombre) + '</th>' +
        vs.map(function (v) { return '<td class="fin4-n' + (v ? '' : ' fin4-cero') + '"' + (v && tono && !clase ? ' style="--h:' + (Math.abs(v) / max).toFixed(2) + '"' : '') + '>' + plata(v, '—') + '</td>'; }).join('') +
        '<td class="fin4-n fin4-tot' + (total < 0 ? ' fin2-neg' : '') + '">' + plata(total, '—') + '</td></tr>';
    }
    var sec = function (t2, ico) { return '<tr class="fin4-sec"><th colspan="' + (M.length + 2) + '"><span>' + U.ico(ico, 14) + txt(t2) + '</span></th></tr>'; };
    var avisos = M.filter(function (m) { var z = d.resumen[m]; return z.por_completar || z.falta; }).map(function (m) { var z = d.resumen[m]; return mesLargo(m) + ': ' + [z.falta ? z.falta + ' del banco sin anotar' : '', z.por_completar ? z.por_completar + ' fila(s) por completar' : ''].filter(Boolean).join(', '); });
    var max = Math.max.apply(null, M.map(function (m) { return Math.max(ti[m] || 0, te[m] || 0); }).concat([1]));
    var tI = tot(ti), tE = tot(te), tM = tI - tE;
    var cuerpo = sec('Ingresos', 'tendencia') + d.ingresos.map(function (l) { return fila(l.plan, l.valores, '', 'ok'); }).join('') + fila('Total ingresos', ti, 'fin4-subt', '', true) +
      sec('Egresos', 'dinero') + d.egresos.map(function (l) { return fila(l.plan, l.valores, '', 'critico'); }).join('') + fila('Total egresos', te, 'fin4-subt', '', true) +
      fila('Margen del mes', mg, 'fin4-res', '', true) +
      sec('Fondos de clientes (no son de la empresa)', 'caja') + fila('Recibido de clientes', d.fondos.recibido, '', 'info') + fila('Pagado por cuenta de clientes', d.fondos.pagado, '', 'info') + fila('Lo que sobró, cobrado como honorario', d.fondos.honorario, '', 'ok') + fila('Lo que sobró, a favor del cliente', d.fondos.a_favor, '', 'info') +
      sec('Otros (no son ingreso ni gasto)', 'capas') + fila('Traspasos entre cuentas', d.otros.traspasos, '', 'neutro') + fila('Préstamos recibidos', d.otros.prestamos_entran, '', 'neutro') + fila('Devoluciones de préstamos', d.otros.prestamos_salen, '', 'neutro') + fila('Aportes de socios', d.otros.aportes || {}, '', 'neutro') + fila('Sin completar', d.otros.sin_completar, '', 'alerta');
    var comparar = rep_.flujoVista === 'comparar', proy = rep_.flujoVista === 'proyectos', prest = rep_.flujoVista === 'prestamos';
    paginaVista('flujo', x.cab('flujo') + '<div class="sx2-pagina__cuerpo fin4 fin5">' +
      '<div class="fin5-barra fin5-entra" style="--i:0">' + selectorMes('js-f4-hasta', rep_.hasta, ultimosMeses(18), 'Hasta') +
        '<div class="fin5-seg" role="group" aria-label="Meses">' + [3, 6, 12].map(function (n) { return '<button type="button" class="js-f5-nmeses" data-n="' + n + '" aria-pressed="' + (n === rep_.meses) + '">' + n + ' meses</button>'; }).join('') + '</div>' +
        '<label class="fin5-select">' + U.ico('caja', 15) + '<select class="js-f4-flujo-cuenta" aria-label="Cuenta"><option value="">Todas las cuentas</option>' + (d.cuentas || []).map(function (c) { return '<option value="' + txt(c.id) + '"' + (c.id === d.cuenta_ref ? ' selected' : '') + '>' + txt(c.nombre) + '</option>'; }).join('') + '</select></label>' +
        (d.cuenta_ref ? '' : '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f4-empresa" aria-label="Empresa"><option value="">Todo el grupo</option>' + d.empresas.map(function (e) { return '<option' + (e === rep_.empresa ? ' selected' : '') + '>' + txt(e) + '</option>'; }).join('') + '</select></label>') +
        U.segmento([{ id: 'real', texto: 'Real', icono: 'tabla' }, { id: 'comparar', texto: 'Proyectado vs real', icono: 'diana' }, { id: 'proyectos', texto: 'Proyectos', icono: 'bandera' }, { id: 'prestamos', texto: 'Préstamos y aportes', icono: 'dinero' }], rep_.flujoVista, 'js-f5-flujo-vista') +
      '</div>' + (comparar ? flujoComparar(d, ti, te) + '</div>' : proy ? proyectosHtml() + '</div>' : prest ? prestamosHtml() + '</div>' : '') +
      (comparar || proy || prest ? '' : '<section class="fin5-kpis" aria-label="Totales del período">' +
        kpi({ clave: 'fl-i', t: 'Ingresos', v: tI, ico: 'tendencia', tono: 'ok', sub: M.length + ' meses' }, 1) + kpi({ clave: 'fl-e', t: 'Egresos', v: -tE, ico: 'dinero', tono: 'critico', sub: 'gastos con plan de cuenta' }, 2) +
        kpi({ clave: 'fl-m', t: 'Margen', v: tM, ico: 'destello', tono: 'acento', sub: tI ? Math.round(tM / tI * 100) + '% de los ingresos' : '' }, 3) + kpi({ clave: 'fl-f', t: 'Fondos de clientes', v: tot(d.fondos.recibido), ico: 'caja', tono: 'info', sub: 'recibidos (aparte)' }, 4) +
      '</section>' +
      (avisos.length ? '<div class="fin5-aviso fin5-aviso--alerta fin5-entra" style="--i:4">' + U.ico('alerta', 16) + '<span><b>Hay filas sin completar</b> que todavía no entran al FLUJO. ' + txt(avisos.join(' · ')) + '</span></div>' : '') +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Ingresos y egresos por mes</h2><div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>Ingresos</span><span><i class="fin5-pt fin5-pt--critico"></i>Egresos</span><span><i class="fin5-pt fin5-pt--acento"></i>Margen</span></div></header>' +
        '<div class="fin5-graf" role="img" aria-label="Ingresos y egresos de los últimos ' + M.length + ' meses">' + M.map(function (m, k) {
          var a = ti[m] || 0, b = te[m] || 0, g = mg[m];
          return '<div class="fin5-graf__col" style="--i:' + k + '" tabindex="0"><div class="fin5-graf__barras">' +
            '<span class="fin5-bar fin5-bar--ing"' + crece('fi-' + m + rep_.empresa, a / max * 100, 'height') + '></span><span class="fin5-bar fin5-bar--egr"' + crece('fe-' + m + rep_.empresa, b / max * 100, 'height') + '></span>' +
            '<div class="fin5-graf__tip" role="tooltip"><b>' + txt(mesLargo(m)) + '</b><span><i class="fin5-pt fin5-pt--ok"></i>Ingresos ' + plata(a) + '</span><span><i class="fin5-pt fin5-pt--critico"></i>Egresos ' + plata(b) + '</span><span><i class="fin5-pt fin5-pt--acento"></i>Margen ' + plata(g) + '</span></div></div>' +
            '<b class="fin5-graf__m' + (g < 0 ? ' fin2-neg' : '') + '">' + (g > 0 ? '+' : '') + plata(g, '—') + '</b><span class="fin5-graf__mes">' + txt(mesCorto(m)) + '</span></div>';
        }).join('') + '</div></section>' +
      '<section class="fin5-card fin5-entra" style="--i:6"><header class="fin5-card__cab"><h2>Por plan de cuenta</h2><button type="button" class="fin5-chip js-f5-vacias" aria-pressed="' + rep_.vacias + '">' + U.ico(rep_.vacias ? 'ojo' : 'filtro', 13) + '<b class="js-f5-vacias-t"></b></button></header>' +
        '<div class="fin4-rep fin5-flujo"><table class="fin4-tab"><thead><tr><th>Plan de cuenta</th>' + M.map(function (m) { return '<th class="fin4-n">' + txt(mesCorto(m)) + '</th>'; }).join('') + '<th class="fin4-n">Total</th></tr></thead><tbody>' + cuerpo + '</tbody></table></div></section>' +
      '<p class="fin5-nota">Sale solo de la planilla: cada fila cae en su plan de cuenta. El dinero de los clientes (IVA, imposiciones), los traspasos entre cuentas y los préstamos van aparte, para no inflar los ingresos ni los gastos.</p></div>'));
    var bt = x.raiz().querySelector('.js-f5-vacias-t'); if (bt) bt.textContent = rep_.vacias ? 'Ocultar planes sin movimiento' : 'Mostrar ' + ocultas + ' plan(es) sin movimiento';
    activar(x.raiz());
  }

  // Proyectado (presupuesto) frente a lo real, por plan de cuenta y por mes.
  function flujoComparar(d, ti, te) {
    var P = d.proyectado || { ingresos: {}, egresos: {}, estado: 'SIN_PRESUPUESTO' };
    // Solo los meses que ya tienen planilla: un mes sin datos no es «0 % cumplido», es un mes sin anotar.
    var M = d.meses.filter(function (m) { return (ti[m] || 0) || (te[m] || 0); }), sinDatos = d.meses.length - M.length;
    if (!M.length && P.estado !== 'SIN_PRESUPUESTO') return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('diana', 26) + '</span><h3>Todavía no hay meses con planilla para comparar</h3><p>Elige otro período o completa la planilla.</p></div>';
    if (P.estado === 'SIN_PRESUPUESTO') return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('diana', 26) + '</span><h3>Todavía no hay flujo proyectado</h3><p>El proyectado sale del presupuesto de la empresa: cuánto se espera de cada ingreso y gasto, mes a mes (sueldos, arriendo, imposiciones, IVA…). Cárgalo una vez y aquí se compara solo con lo real de la planilla.</p>' + U.boton({ texto: 'Ir a Presupuesto', icono: 'derecha', variante: 'primario', clase: 'js-f5-ir-presupuesto' }) + '</div>';
    var tot = function (o) { return M.reduce(function (s, m) { return s + ((o || {})[m] || 0); }, 0); };
    var suma = function (obj) { var o = {}; Object.keys(obj).forEach(function (k) { M.forEach(function (m) { o[m] = (o[m] || 0) + ((obj[k] || {})[m] || 0); }); }); return o; };
    var pi = suma(P.ingresos), pe = suma(P.egresos);
    var real = function (lista) { var o = {}; lista.forEach(function (l) { o[l.plan] = l.valores; }); return o; };
    var ri = real(d.ingresos), re = real(d.egresos);
    function tabla(proy, rea, gasto) {
      var planes = Object.keys(proy).concat(Object.keys(rea).filter(function (k) { return tot(rea[k]) && !proy[k]; }));
      return planes.filter(function (k) { return tot(proy[k]) || tot(rea[k]); }).map(function (k) {
        var p = tot(proy[k]), r = tot(rea[k]), dif = r - p, pc = p ? Math.round(r / p * 100) : null, malo = gasto ? dif > 0 : dif < 0;
        return '<tr><th>' + txt(k) + (proy[k] ? '' : ' <small class="fin5-tenue">sin proyectar</small>') + '</th><td class="fin4-n">' + plata(p, '—') + '</td><td class="fin4-n">' + plata(r, '—') + '</td>' +
          '<td class="fin4-n ' + (dif ? (malo ? 'fin2-neg' : 'fin2-pos') : '') + '">' + (dif > 0 ? '+' : '') + plata(dif, '—') + '</td>' +
          '<td><div class="fin5-cumple"><span class="fin5-cumple__b fin5-cumple__b--' + (malo ? 'mal' : 'bien') + '" style="width:' + Math.min(100, pc === null ? 100 : pc) + '%"></span></div><small>' + (pc === null ? 'no proyectado' : pc + ' %') + '</small></td></tr>';
      }).join('');
    }
    var PI = tot(pi), PE = tot(pe), RI = tot(ti), RE = tot(te);
    var pct = function (r, p) { return p ? Math.round(r / p * 100) + ' % de lo proyectado' : 'sin proyectar'; };
    var meses = '<table class="fin4-tab fin5-comp-mes"><thead><tr><th></th>' + M.map(function (m) { return '<th class="fin4-n">' + txt(mesCorto(m)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      [['Ingresos proyectados', pi, ''], ['Ingresos reales', ti, 'ok'], ['Egresos proyectados', pe, ''], ['Egresos reales', te, 'critico']].map(function (r) { return '<tr' + (r[2] ? ' data-tono="' + r[2] + '"' : ' class="fin5-tenue"') + '><th>' + r[0] + '</th>' + M.map(function (m) { return '<td class="fin4-n">' + plata((r[1] || {})[m] || 0, '—') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '<tr class="fin4-res"><th>Margen real − proyectado</th>' + M.map(function (m) { var v = ((ti[m] || 0) - (te[m] || 0)) - ((pi[m] || 0) - (pe[m] || 0)); return '<td class="fin4-n ' + (v < 0 ? 'fin2-neg' : v > 0 ? 'fin2-pos' : '') + '">' + (v > 0 ? '+' : '') + plata(v, '—') + '</td>'; }).join('') + '</tr></tbody></table>';
    var cab = '<thead><tr><th>Plan de cuenta</th><th class="fin4-n">Proyectado</th><th class="fin4-n">Real</th><th class="fin4-n">Diferencia</th><th>Cumplimiento</th></tr></thead>';
    return (P.estado === 'BORRADOR' ? '<div class="fin5-aviso fin5-aviso--alerta fin5-entra">' + U.ico('info', 16) + '<span>El proyectado es un <b>borrador</b> del presupuesto (todavía no se aprueba). Se aprueba en Informes → Presupuesto.</span></div>' : '') +
      (sinDatos ? '<p class="fin5-nota">' + U.ico('info', 13) + ' Se comparan solo los ' + M.length + ' mes(es) con planilla (' + M.map(mesCorto).join(', ') + '); ' + sinDatos + ' mes(es) del período todavía no tienen movimientos anotados.</p>' : '') +
      '<section class="fin5-kpis" aria-label="Proyectado vs real">' +
        kpi({ clave: 'fc-i', t: 'Ingresos reales', v: RI, ico: 'tendencia', tono: 'ok', sub: pct(RI, PI) + ' (' + plata(PI) + ')' }, 1) +
        kpi({ clave: 'fc-e', t: 'Egresos reales', v: -RE, ico: 'dinero', tono: 'critico', sub: pct(RE, PE) + ' (' + plata(PE) + ')' }, 2) +
        kpi({ clave: 'fc-m', t: 'Margen real', v: RI - RE, ico: 'destello', tono: 'acento', sub: 'proyectado ' + plata(PI - PE) }, 3) +
        kpi({ clave: 'fc-d', t: 'Diferencia de margen', v: (RI - RE) - (PI - PE), ico: 'diana', tono: (RI - RE) >= (PI - PE) ? 'ok' : 'critico', sub: (RI - RE) >= (PI - PE) ? 'mejor que lo proyectado' : 'peor que lo proyectado' }, 4) +
      '</section>' +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Mes a mes</h2></header><div class="fin4-rep">' + meses + '</div></section>' +
      '<section class="fin5-card fin5-entra" style="--i:6"><header class="fin5-card__cab"><h2>Por plan de cuenta (total del período)</h2></header><div class="fin4-rep fin5-flujo"><table class="fin4-tab fin5-comp">' + cab + '<tbody>' +
        '<tr class="fin4-sec"><th colspan="5"><span>' + U.ico('tendencia', 14) + 'Ingresos</span></th></tr>' + tabla(P.ingresos, ri, false) +
        '<tr class="fin4-sec"><th colspan="5"><span>' + U.ico('dinero', 14) + 'Egresos</span></th></tr>' + tabla(P.egresos, re, true) + '</tbody></table></div></section>' +
      '<p class="fin5-nota">Lo proyectado sale del presupuesto (Informes → Presupuesto); lo real, de la planilla. En verde, lo que va mejor que lo proyectado (más ingresos o menos gastos). <button type="button" class="sx2-enlace js-f5-ir-presupuesto">Editar el presupuesto</button></p>';
  }
  // Proyectos financiados por clientes: meta mensual, aporte de cada cliente (su % de lo que paga) y cumplimiento.
  function pedirFinanciamiento() {
    x_.api('finanzasFinanciamiento', { hasta: rep_.hasta, meses: rep_.meses }).then(function (r) {
      if (!r || !r.ok) { error(r, 'No se pudieron calcular los proyectos.'); return; }
      rep_.fin = r.data; rep_.finClave = rep_.hasta + '|' + rep_.meses; if (rep_.flujoVista === 'proyectos') pintarFlujo();
    });
  }
  function proyectosHtml() {
    if (!rep_.fin || rep_.finClave !== rep_.hasta + '|' + rep_.meses) { pedirFinanciamiento(); return U.esqueleto('tabla', 6); }
    var d = rep_.fin, M = d.meses_con_datos.length ? d.meses_con_datos : d.meses, ult = d.ultimo;
    var pl = puede('PLANIFICAR'), pc = puede('CLIENTES');
    var agregar = pl ? U.boton({ texto: 'Agregar proyecto a financiar', icono: 'nueva', sm: true, variante: 'primario', clase: 'js-f5-proy-nuevo' }) : '';
    if (!d.proyectos.length) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('bandera', 26) + '</span><h3>Todavía no hay proyectos financiados por clientes</h3><p>Por ejemplo, el podcast: se le pone una meta mensual y se eligen los clientes que lo financian con un porcentaje de lo que pagan. SIGSO suma lo que aporta cada uno según la planilla y muestra si se cumple la meta.</p>' + agregar + '</div>';
    var MT = d.proyectos.reduce(function (a, p) { return a + p.meta_mensual; }, 0), AT = d.proyectos.reduce(function (a, p) { return a + p.aporte_mes; }, 0);
    return '<section class="fin5-kpis" aria-label="Proyectos">' +
        kpi({ clave: 'pr-n', t: 'Proyectos', v: d.proyectos.length, fmt: 'n', ico: 'bandera', tono: 'neutro', sub: d.proyectos.reduce(function (a, p) { return a + p.clientes.length; }, 0) + ' cliente(s) los financian' }, 1) +
        kpi({ clave: 'pr-m', t: 'Meta mensual', v: MT, ico: 'diana', tono: 'acento', sub: 'la suma de las metas' }, 2) +
        kpi({ clave: 'pr-a', t: 'Aportado en ' + mesNombreLargo(ult), v: AT, ico: 'dinero', tono: AT >= MT && MT ? 'ok' : 'alerta', sub: MT ? Math.round(AT / MT * 100) + ' % de la meta' : 'sin meta' }, 3) +
      '</section>' +
      '<div class="fin5-proy-acc">' + agregar + '</div>' +
      '<div class="fin5-proy-lista">' + d.proyectos.map(function (p, k) {
        var pct = p.cumplimiento_mes, max = Math.max.apply(null, M.map(function (m) { return p.por_mes[m] || 0; }).concat([p.meta_mensual, 1]));
        return '<article class="fin5-card fin5-proy fin5-entra" style="--i:' + (k + 4) + '"><header class="fin5-card__cab"><div><h2>' + txt(p.nombre) + '</h2><small class="fin5-tenue">' + txt([p.codigo, p.fuente].filter(Boolean).join(' · ')) + '</small></div>' +
            (pl ? '<button type="button" class="fin5-mini js-f5-proy-meta" data-id="' + txt(p.id) + '">' + U.ico('diana', 13) + 'Meta</button>' : '') + (pc ? '<button type="button" class="fin5-mini js-f5-proy-cli" data-id="' + txt(p.id) + '">' + U.ico('nueva', 13) + 'Cliente</button>' : '') + '</header>' +
          '<div class="fin5-proy__meta"><div><small>Aportado en ' + txt(mesNombreLargo(ult)) + '</small><b>' + plata(p.aporte_mes) + '</b><span>' + (p.meta_mensual ? 'de ' + plata(p.meta_mensual) + ' al mes' : 'sin meta mensual') + '</span></div>' +
            (pct !== null ? '<div class="fin5-proy__pct fin5-proy__pct--' + (pct >= 100 ? 'ok' : pct >= 60 ? 'medio' : 'bajo') + '"><b>' + pct + ' %</b><small>de la meta</small></div>' : '') + '</div>' +
          (p.meta_mensual ? '<div class="fin5-progreso fin5-progreso--' + (pct >= 100 ? 'ok' : 'info') + '"><span style="width:' + Math.min(100, pct || 0) + '%"></span></div>' : '') +
          (p.meta_total ? '<p class="fin5-nota">Acumulado ' + plata(p.aporte_total) + ' de ' + plata(p.meta_total) + ' (' + (p.avance_total || 0) + ' %).</p>' : '') +
          '<div class="fin5-proy__meses" role="img" aria-label="Aporte por mes">' + M.map(function (m) { var v = p.por_mes[m] || 0; return '<div><span class="fin5-proy__bar' + (p.meta_mensual && v < p.meta_mensual ? ' fin5-proy__bar--bajo' : '') + '" style="height:' + Math.max(3, v / max * 100).toFixed(0) + '%" title="' + txt(mesCorto(m) + ': ' + plata(v)) + '"></span><small>' + txt(mesCorto(m)) + '</small></div>'; }).join('') +
            (p.meta_mensual ? '<i class="fin5-proy__linea" style="bottom:' + (16 + p.meta_mensual / max * 80).toFixed(0) + 'px" title="Meta mensual"></i>' : '') + '</div>' +
          (p.clientes.length ? '<table class="fin4-tab fin5-proy__cli"><thead><tr><th>Cliente</th><th class="fin4-n">%</th><th class="fin4-n">Esperado</th><th class="fin4-n">Aportó en ' + txt(mesCorto(ult)) + '</th><th class="fin4-n">Acumulado</th></tr></thead><tbody>' + p.clientes.map(function (c) {
            return '<tr><th>' + txt(c.cliente) + (c.vigente && !c.aporte_mes ? ' ' + U.badge('sin aporte', 'alerta') : '') + '</th><td class="fin4-n">' + c.porcentaje + ' %</td><td class="fin4-n">' + plata(c.esperado_mes, '—') + '</td><td class="fin4-n">' + plata(c.aporte_mes, '—') + '</td><td class="fin4-n">' + plata(c.aporte_total, '—') + '</td></tr>';
          }).join('') + '</tbody></table>' : '<p class="fin5-nota">Todavía no tiene clientes que lo financien.</p>') +
          (p.sin_aportar.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>En ' + txt(mesNombreLargo(ult)) + ' no aportaron: ' + txt(p.sin_aportar.join(', ')) + ' (no pagaron honorarios ese mes).</span></div>' : '') +
        '</article>';
      }).join('') + '</div>' +
      '<p class="fin5-nota">' + txt(d.formulas.aporte) + '. Esperado: ' + txt(d.formulas.esperado).toLowerCase() + '. Los porcentajes se cambian con fecha («Cliente»), así la historia no cambia.</p>';
  }
  // v5.9 · Préstamos y aportes: la plata que entra «de afuera» (gerencia, socios, terceros) y lo que falta devolver.
  var EST_PREST_ = { POR_DEVOLVER: ['Por devolver', 'alerta'], VENCIDO: ['Vencido', 'critico'], DEVUELTO: ['Devuelto', 'ok'], APORTE: ['Aporte', 'info'], SIN_MOVIMIENTO: ['Sin movimientos', 'neutro'] };
  function pedirPrestamos() {
    x_.api('finanzasPrestamosSocios', {}).then(function (r) {
      if (!r || !r.ok) { error(r, 'No se pudieron calcular los préstamos.'); return; }
      rep_.pres = r.data; if (rep_.flujoVista === 'prestamos') pintarFlujo();
    });
  }
  function prestamosHtml() {
    if (!rep_.pres) { pedirPrestamos(); return U.esqueleto('tabla', 6); }
    var d = rep_.pres, T = d.totales, pl = puede('PLANIFICAR');
    var agregar = pl ? U.boton({ texto: 'Ficha de un prestamista', icono: 'nueva', sm: true, variante: 'primario', clase: 'js-f5-pres-ficha' }) : '';
    var como = '<p class="fin5-nota">' + U.ico('info', 13) + ' ' + txt(d.como) + '</p>';
    if (!d.prestamistas.length) return '<div class="fin5-vacio fin5-entra"><span class="fin5-vacio__ico">' + U.ico('dinero', 26) + '</span><h3>Todavía no hay préstamos ni aportes anotados</h3><p>' + txt(d.como) + '</p>' + agregar + '</div>';
    return '<section class="fin5-kpis" aria-label="Préstamos y aportes">' +
        kpi({ clave: 'pr-d', t: 'Por devolver', v: T.por_devolver, ico: 'reloj', tono: T.por_devolver ? 'alerta' : 'ok', sub: T.prestamistas + ' prestamista(s)' + (T.vencido ? ' · vencido ' + plata(T.vencido) : '') }, 1) +
        kpi({ clave: 'pr-e', t: 'Prestado en total', v: T.entro, ico: 'dinero', tono: 'neutro', sub: 'devuelto ' + plata(T.devuelto) }, 2) +
        kpi({ clave: 'pr-a', t: 'Aportes de socios', v: T.aportes, ico: 'equipo', tono: 'info', sub: 'no se devuelven' }, 3) +
      '</section><div class="fin5-proy-acc">' + agregar + '</div>' +
      '<div class="fin5-proy-lista">' + d.prestamistas.map(function (g, k) {
        var e = EST_PREST_[g.estado] || ['', 'neutro'];
        return '<article class="fin5-card fin5-proy fin5-entra" style="--i:' + (k + 4) + '"><header class="fin5-card__cab"><div><h2>' + txt(g.nombre) + ' ' + U.badge(e[0], e[1]) + '</h2><small class="fin5-tenue">' + txt(g.tipo_nombre + (g.fecha_devolucion ? ' · devolver antes del ' + corta(g.fecha_devolucion) + '-' + g.fecha_devolucion.slice(2, 4) : '') + (g.nota ? ' · ' + g.nota : '')) + '</small></div>' +
            (pl ? '<button type="button" class="fin5-mini js-f5-pres-ficha" data-n="' + txt(g.nombre) + '">' + U.ico('editar', 13) + 'Ficha</button>' : '') + '</header>' +
          '<div class="fin5-proy__meta"><div><small>Falta devolver</small><b class="' + (g.saldo > 0 ? 'fin2-neg' : '') + '">' + plata(g.saldo) + '</b><span>prestó ' + plata(g.entro) + ' · devuelto ' + plata(g.devuelto) + (g.acordado ? ' · acordado ' + plata(g.acordado) : '') + '</span></div>' +
            (g.aportes ? '<div class="fin5-proy__pct fin5-proy__pct--medio"><b>' + txt(compacto(g.aportes)) + '</b><small>aportes</small></div>' : '') + '</div>' +
          (g.entro ? '<div class="fin5-progreso fin5-progreso--' + (g.saldo > 0 ? 'info' : 'ok') + '"><span style="width:' + Math.min(100, Math.round(g.devuelto / g.entro * 100)) + '%"></span></div>' : '') +
          (g.movimientos.length ? '<table class="fin4-tab fin5-proy__cli"><thead><tr><th>Fecha</th><th>Qué</th><th>Cuenta</th><th class="fin4-n">Monto</th></tr></thead><tbody>' + g.movimientos.map(function (m) {
            return '<tr><td class="fin2-num">' + txt(corta(m.fecha) + '-' + String(m.fecha).slice(2, 4)) + '</td><td>' + txt(m.tipo === 'entra' ? 'Préstamo recibido' : m.tipo === 'devuelve' ? 'Devolución' : 'Aporte') + '</td><td>' + txt(m.cuenta) + '</td><td class="fin4-n ' + (m.monto < 0 ? 'fin2-neg' : 'fin2-pos') + '">' + plata(m.monto) + '</td></tr>';
          }).join('') + '</tbody></table>' : '<p class="fin5-nota">Sin movimientos en la planilla todavía.</p>') +
          (g.vencido ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>Pasó la fecha acordada y faltan ' + plata(g.saldo) + ' por devolver.</span></div>' : '') +
        '</article>';
      }).join('') + '</div>' + como;
  }
  function formPrestamista(nombre) {
    var d = rep_.pres || { prestamistas: [], tipos: {} }, g = nombre ? d.prestamistas.filter(function (x) { return x.nombre === nombre; })[0] : null;
    U.formulario({ titulo: g ? 'Ficha de ' + g.nombre : 'Ficha de un prestamista', boton: 'Guardar',
      campos: U.campo('Nombre (como va en la planilla)', '<input name="nombre" class="sx2-input" maxlength="120" required value="' + txt(g ? g.nombre : '') + '"' + (g ? ' readonly' : '') + ' placeholder="ROGELIO">', 'El mismo texto de la columna NOMBRE.') +
        U.campo('Quién es', '<select name="tipo" class="sx2-input"><option value="">Sin definir</option>' + Object.keys(d.tipos || {}).map(function (k) { return '<option value="' + k + '"' + (g && g.tipo === k ? ' selected' : '') + '>' + txt(d.tipos[k]) + '</option>'; }).join('') + '</select>') +
        U.campo('Monto acordado (opcional)', '<input name="acordado" class="sx2-input" inputmode="decimal" value="' + (g && g.acordado ? plata(g.acordado) : '') + '" placeholder="$2.000.000">') +
        U.campo('Devolver antes del (opcional)', '<input name="fecha_devolucion" type="date" class="sx2-input" value="' + txt(g ? g.fecha_devolucion : '') + '">', 'Si pasa la fecha y queda saldo, se marca vencido.') +
        U.campo('Nota', '<input name="nota" class="sx2-input" maxlength="300" value="' + txt(g ? g.nota : '') + '" placeholder="Para sueldos de octubre">'),
      enviar: function (v) { return x_.api('finanzasGuardarPrestamista', v); },
      aviso: 'Guardado.', listo: function () { rep_.pres = null; pintarFlujo(); } });
  }
  function mesNombreLargo(p) { return mesLargo(p).split(' ')[0]; }
  function formMetaProyecto(id) {
    var d = rep_.fin, p = id ? d.proyectos.filter(function (x) { return x.id === id; })[0] : null;
    var campos = (p ? '' : U.campo('Proyecto', '<select name="proyecto_id" class="sx2-input"><option value="">Uno nuevo…</option>' + d.disponibles.map(function (q) { return '<option value="' + txt(q.id) + '">' + txt(q.nombre + (q.codigo ? ' (' + q.codigo + ')' : '')) + '</option>'; }).join('') + '</select>', 'Los proyectos de SIGSO, o uno nuevo solo para Finanzas.') +
        U.campo('Nombre del proyecto nuevo', '<input name="nombre" class="sx2-input" maxlength="160" placeholder="Podcast">') + U.campo('Código', '<input name="codigo" class="sx2-input" maxlength="20" placeholder="POD">')) +
      U.campo('Meta mensual', '<input name="meta_mensual" class="sx2-input" inputmode="decimal" value="' + (p && p.meta_mensual ? plata(p.meta_mensual) : '') + '" placeholder="$500.000">', 'Cuánto debe financiarse cada mes.') +
      U.campo('Meta total (opcional)', '<input name="meta_total" class="sx2-input" inputmode="decimal" value="' + (p && p.meta_total ? plata(p.meta_total) : '') + '" placeholder="$6.000.000">') +
      U.campo('Nota', '<input name="nota" class="sx2-input" maxlength="300" value="' + txt(p ? p.nota : '') + '">');
    U.formulario({ titulo: p ? 'Meta de ' + p.nombre : 'Proyecto a financiar', boton: 'Guardar', campos: campos,
      enviar: function (v) {
        var pid = p ? p.id : v.proyecto_id;
        var meta = function (idp) { return x_.api('finanzasGuardarMetaProyecto', { proyecto_id: idp, meta_mensual: v.meta_mensual, meta_total: v.meta_total, nota: v.nota }); };
        if (pid) return meta(pid);
        if (!v.nombre || !v.codigo) return Promise.resolve({ ok: false, message: 'Elige un proyecto o escribe el nombre y el código del nuevo.' });
        return x_.api('finanzasGuardarProyecto', { codigo: v.codigo, nombre: v.nombre }).then(function (r) { return r && r.ok ? meta('leg:' + v.codigo.trim().slice(0, 20)) : r; });
      }, aviso: 'Guardado.', listo: function () { rep_.fin = null; pintarFlujo(); } });
  }
  function formClienteProyecto(id) {
    var d = rep_.fin, p = d.proyectos.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    U.formulario({ titulo: 'Cliente que financia ' + p.nombre, boton: 'Guardar',
      campos: U.campo('Cliente', '<select name="cliente_id" class="sx2-input" required><option value="">Elige…</option>' + d.clientes.map(function (c) { return '<option value="' + txt(c.id) + '">' + txt(c.nombre) + '</option>'; }).join('') + '</select>') +
        U.campo('Porcentaje de lo que paga', '<input name="porcentaje" class="sx2-input" inputmode="decimal" required placeholder="20">', 'Qué parte de sus honorarios va a este proyecto.') +
        U.campo('Desde', '<input name="desde" type="date" class="sx2-input" value="' + hoy() + '">', 'Si ya financiaba el proyecto, el porcentaje anterior se cierra el día antes.'),
      enviar: function (v) { return x_.api('finanzasGuardarAsignacion', { cliente_id: v.cliente_id, proyecto_id: p.id, porcentaje: v.porcentaje, desde: v.desde }); },
      aviso: 'Guardado.', listo: function () { rep_.fin = null; pintarFlujo(); } });
  }
  // ---- Saldo por cliente ----------------------------------------------------------------
  function verSaldos(x) {
    x_ = x; enlazar();
    rep_.periodo = mesComun(x) || rep_.periodo || hoy().slice(0, 7);
    var t = x.turno();
    if (!atenuar('saldos')) x.pagina(x.cab('saldos') + U.esqueleto('tabla', 12));
    x.api('finanzasHojaClientes', { periodo: rep_.periodo }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'saldos', 'No se pudo calcular', r); return; }
      rep_.saldos = r.data;
      var d = r.data, l = d.clientes;
      var tot = l.reduce(function (s, c) { s.saldo += c.saldo; s.deuda += c.deuda; s.hon += c.honorarios_mes; if (c.saldo < 0) s.neg++; return s; }, { saldo: 0, deuda: 0, hon: 0, neg: 0 });
      paginaVista('saldos', x.cab('saldos') + '<div class="sx2-pagina__cuerpo fin4 fin5">' +
        '<div class="fin5-barra fin5-entra" style="--i:0">' + selectorMes('js-f4-periodo', rep_.periodo, ultimosMeses(18), 'Hasta') + '<span class="fin5-barra__mes">Saldo acumulado desde ' + txt(mesLargo(d.desde)) + '</span></div>' +
        '<section class="fin5-kpis" aria-label="Totales">' +
          kpi({ clave: 'sc-s', t: 'Dinero de clientes en la cuenta', v: tot.saldo, ico: 'caja', tono: 'acento', sub: 'recibido − pagado − cobrado' }, 1) +
          kpi({ clave: 'sc-h', t: 'Honorarios de ' + mesLargo(d.periodo), v: tot.hon, ico: 'dinero', tono: 'ok' }, 2) +
          kpi({ clave: 'sc-d', t: 'Facturas por cobrar', v: tot.deuda, ico: 'recibo', tono: 'alerta' }, 3) +
          kpi({ clave: 'sc-n', t: 'Clientes en negativo', v: tot.neg, fmt: 'n', ico: 'alerta', tono: tot.neg ? 'critico' : 'neutro', sub: 'se pagó más de lo que mandaron' }, 4) +
        '</section>' +
        (l.length ? '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>' + l.length + ' cliente(s)</h2><label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-cli" placeholder="Buscar cliente…" value="' + txt(rep_.buscaCli) + '" aria-label="Buscar cliente"></label></header>' +
          '<div class="fin4-rep"><table class="fin4-tab fin5-tab-cli"><thead><tr><th>Cliente</th><th class="fin4-n">Honorarios del mes</th><th class="fin4-n">Fondos recibidos</th><th class="fin4-n">Pagado por él</th><th class="fin4-n">Sobró, cobrado</th><th class="fin5-col-saldo">Saldo de fondos</th><th class="fin4-n">Debe en facturas</th></tr></thead><tbody class="js-f5-cli">' + cuerpoSaldos() + '</tbody></table></div></section>'
          : vacioHtml('equipo', 'Sin clientes con movimiento', 'Aparecen cuando la planilla tiene filas con su nombre.')) +
        '<p class="fin5-nota">Saldo de fondos = lo que el cliente mandó para sus obligaciones − lo que se pagó por él − lo que sobró y se cobró como honorario. Un saldo negativo es dinero que hay que pedirle. «Sin ficha»: el nombre de la planilla no está enlazado a un cliente de SIGSO.</p></div>');
      activar(x.raiz());
    });
  }
  function cuerpoSaldos() {
    var l = rep_.saldos.clientes, q = norm(rep_.buscaCli).trim();
    var max = Math.max.apply(null, l.map(function (c) { return Math.abs(c.saldo); }).concat([1]));
    var ver = l.filter(function (c) { return !q || norm(c.cliente).indexOf(q) !== -1; });
    if (!ver.length) return '<tr class="fin5-sin"><td colspan="7">' + U.ico('lupa', 16) + ' Ningún cliente coincide con «' + txt(rep_.buscaCli) + '».</td></tr>';
    return ver.map(function (c, i) {
      var pct = Math.abs(c.saldo) / max * 50;
      return '<tr style="--i:' + Math.min(i, 24) + '"><th><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (c.cliente.charCodeAt(0) % 5) + '">' + txt(iniciales(c.cliente)) + '</span><span class="fin5-cli__n">' + txt(c.cliente) + (c.sin_ficha ? '<small class="fin5-etq">sin ficha</small>' : '') + '</span></span></th>' +
        '<td class="fin4-n">' + plata(c.honorarios_mes, '—') + '</td><td class="fin4-n">' + plata(c.recibido, '—') + '</td><td class="fin4-n">' + plata(c.pagado, '—') + '</td><td class="fin4-n">' + plata(c.cobrado, '—') + '</td>' +
        '<td class="fin5-col-saldo"><div class="fin5-saldo"><div class="fin5-div"><span class="fin5-div__eje"></span><span class="fin5-div__bar fin5-div__bar--' + (c.saldo < 0 ? 'neg' : 'pos') + '" style="width:' + pct.toFixed(1) + '%"></span></div><b class="' + (c.saldo < 0 ? 'fin2-neg' : '') + '">' + plata(c.saldo, '—') + '</b></div></td>' +
        '<td class="fin4-n ' + (c.deuda ? 'fin2-neg' : '') + '">' + plata(c.deuda, '—') + (c.facturas ? ' <small class="fin5-etq">' + c.facturas + '</small>' : '') + '</td></tr>';
    }).join('');
  }

  // ---- Cobranza ---------------------------------------------------------------------------
  function segCobros() { if (x_ && x_.pestanas) return ''; return '<div class="fin5-cob-seg fin5-entra">' + U.segmento([{ id: 'facturas', texto: 'Facturas', icono: 'recibo' }, { id: 'deudas', texto: 'Deudas anteriores', icono: 'reloj' }, { id: 'clientes', texto: 'Todos los clientes', icono: 'equipo' }, { id: 'sii', texto: 'Cuadrar con el SII', icono: 'check' }], rep_.cobVista, 'js-f5-cobvista') + '</div>'; }
  function verCobros(x) {
    x_ = x; enlazar();
    if (rep_.cobVista === 'deudas') { verDeudas(x); return; }
    if (rep_.cobVista === 'clientes') { verPanorama(x); return; }
    if (rep_.cobVista === 'sii') { verSii(x); return; }
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 12));
    x.api('finanzasHojaCobranza', { estado: rep_.facturas }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudo cargar la cobranza', r); return; }
      rep_.cobros = r.data;
      var d = r.data, T = d.totales;
      var porVencer = Math.max(0, T.por_cobrar - T.vencido), base = T.pagado + T.por_cobrar || 1;
      var seg = function (cl, v, clave) { return v ? '<span class="fin5-pila__' + cl + '"' + crece(clave, v / base * 100, 'width') + ' title="' + plata(v) + '"></span>' : ''; };
      paginaVista('cobros', x.cab('cobros', U.boton({ texto: 'Subir facturas o ventas del SII', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f4-cargar', datos: { cap: 'REGISTRAR' } })) + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
        '<section class="fin5-kpis" aria-label="Totales de cobranza">' +
          kpi({ clave: 'co-f', t: 'Facturado', v: T.facturado, ico: 'recibo', tono: 'neutro', sub: d.total_facturas + ' factura(s)' }, 1) +
          kpi({ clave: 'co-p', t: 'Pagado', v: T.pagado, ico: 'check', tono: 'ok', sub: T.facturado ? Math.round(T.pagado / T.facturado * 100) + '% de lo facturado' : '' }, 2) +
          kpi({ clave: 'co-c', t: 'Por cobrar', v: T.por_cobrar, ico: 'reloj', tono: 'acento' }, 3) +
          kpi({ clave: 'co-v', t: 'Vencido', v: T.vencido, ico: 'alerta', tono: T.vencido ? 'critico' : 'neutro', sub: T.por_cobrar ? Math.round(T.vencido / T.por_cobrar * 100) + '% de lo por cobrar' : '' }, 4) +
        '</section>' +
        (T.facturado ? '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><h2>Estado de lo facturado</h2><div class="fin5-leyenda"><span><i class="fin5-pt fin5-pt--ok"></i>Pagado ' + plata(T.pagado) + '</span><span><i class="fin5-pt fin5-pt--info"></i>Por vencer ' + plata(porVencer) + '</span><span><i class="fin5-pt fin5-pt--critico"></i>Vencido ' + plata(T.vencido) + '</span></div></header>' +
          '<div class="fin5-pila" role="img" aria-label="Pagado ' + plata(T.pagado) + ', por vencer ' + plata(porVencer) + ', vencido ' + plata(T.vencido) + '">' + seg('ok', T.pagado, 'pila-p') + seg('info', porVencer, 'pila-v') + seg('critico', T.vencido, 'pila-x') + '</div></section>' : '') +
        '<section class="fin5-card fin5-entra" style="--i:6"><header class="fin5-card__cab">' + U.segmento([{ id: 'abiertas', texto: 'Por cobrar' }, { id: 'todas', texto: 'Todas' }], rep_.facturas, 'js-f4-fact') +
          '<span class="fin5-barra__mes">' + d.facturas.length + ' de ' + d.total_facturas + ' factura(s)</span>' +
          '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-fact" placeholder="Buscar folio, cliente o empresa…" value="' + txt(rep_.buscaFact) + '" aria-label="Buscar factura"></label></header>' +
          (d.facturas.length ? '<div class="fin4-rep"><table class="fin4-tab fin5-tab-fact"><thead><tr><th>N°</th><th>Cliente</th><th>Empresa</th><th>Emisión</th><th>Vence</th><th class="fin4-n">Total</th><th class="fin5-col-pago">Pagado</th><th class="fin4-n">Saldo</th><th>Estado</th></tr></thead><tbody class="js-f5-fact">' + cuerpoCobros() + '</tbody></table></div>'
            : vacioHtml('recibo', rep_.facturas === 'abiertas' ? 'No hay facturas por cobrar' : 'Todavía no hay facturas', 'Las facturas entran con el Registro de Ventas del SII o la hoja FACTURAS de la planilla, en «Traer datos».')) +
        '</section>' +
        '<p class="fin5-nota">Una factura queda pagada cuando, en la planilla, la fila del abono lleva su número en la columna «N° factura» (varias: «1052-1053»). No hay otra hoja de pagos que llenar.</p></div>');
      x.aplicarCapacidades(x.raiz());
      activar(x.raiz());
    });
  }
  // ---- Cuadrar con el SII: el resumen del mes como lo muestra el SII y el cotejo con su archivo (29-11-2026) -----------
  var sii_ = { empresa: '', periodo: '', datos: null, cotejo: null, archivo: null };
  function fechaHora(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function nDoc(n) { return Number(n || 0).toLocaleString('es-CL'); }
  function selloSii(c) {
    if (!c) return '<div class="fin5-sii-sello fin5-sii-sello--sin">' + U.ico('reloj', 18) + '<div><b>Sin comprobar</b><span>Este mes todavía no se cuadra con un archivo del SII.</span></div></div>';
    var detalle = (c.cuadra || !c.resumen_dif ? '' : c.resumen_dif + ' · ') + 'comprobado el ' + fechaHora(c.en) + (c.por ? ' por ' + c.por : '') + (c.nivel === 'resumen' ? ' (con el resumen)' : ' (folio por folio)');
    return '<div class="fin5-sii-sello fin5-sii-sello--' + (c.cuadra ? 'ok' : 'mal') + '">' + U.ico(c.cuadra ? 'check' : 'alerta', 18) + '<div><b>' + (c.cuadra ? 'Cuadra con el SII' : 'No cuadra con el SII') + '</b><span>' + txt(detalle) + '</span></div></div>';
  }
  function verSii(x) {
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 8));
    x.api('finanzasCotejoSiiResumen', { empresa: sii_.empresa, periodo: sii_.periodo }).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudo armar el resumen del SII', r); return; }
      sii_.datos = r.data; sii_.empresa = r.data.empresa; sii_.periodo = r.data.periodo;
      if (sii_.cotejo && (sii_.cotejo.empresa !== sii_.empresa || sii_.cotejo.periodo !== sii_.periodo)) sii_.cotejo = null;
      pintarSii(x);
    });
  }
  function pintarSii(x) {
    var d = sii_.datos;
    if (!d.meses.length) {
      paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
        vacioHtml('recibo', 'Todavía no hay ventas del SII', 'Trae las ventas con el robot o sube el CSV del Registro de Ventas en «Traer datos». Después vuelve aquí para cuadrarlas con el SII.',
          U.boton({ texto: 'Subir archivos', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f4-cargar' })) + '</div>');
      return;
    }
    var empresas = d.meses.map(function (m) { return m.empresa; }).filter(function (e, i, a) { return a.indexOf(e) === i; });
    var meses = d.meses.filter(function (m) { return m.empresa === d.empresa; });
    var chips = meses.map(function (m) {
      var c = m.constancia, marca = !c ? '·' : (c.cuadra ? '✓' : '✗');
      return '<button type="button" class="fin5-chip js-f5-sii-mes' + (c && !c.cuadra ? ' fin5-chip--alerta' : '') + '" data-p="' + m.periodo + '" aria-pressed="' + (m.periodo === d.periodo) + '" title="' + nDoc(m.documentos) + ' documento(s) · ' + (!c ? 'sin comprobar' : c.cuadra ? 'cuadra con el SII' : 'no cuadra') + '"><b>' + txt(mesLargo(m.periodo)) + '</b><span>' + marca + '</span></button>';
    }).join('');
    var celdas = function (f) { return '<td class="fin4-n">' + nDoc(f.documentos) + '</td><td class="fin4-n">' + plata(f.exento, '0') + '</td><td class="fin4-n">' + plata(f.neto, '0') + '</td><td class="fin4-n">' + plata(f.iva, '0') + '</td><td class="fin4-n"><b>' + plata(f.total, '0') + '</b></td>'; };
    var cab = '<thead><tr><th>Tipo de documento</th><th class="fin4-n">Total documentos</th><th class="fin4-n">Monto exento</th><th class="fin4-n">Monto neto</th><th class="fin4-n">Monto IVA</th><th class="fin4-n">Monto total</th></tr></thead>';
    var tabla = d.filas.length ? '<div class="fin4-rep"><table class="fin4-tab fin5-sii-tab">' + cab + '<tbody>' + d.filas.map(function (f) { return '<tr><td>' + txt(f.nombre) + ' <small class="fin5-tenue">(' + f.tipo_doc + ')</small></td>' + celdas(f) + '</tr>'; }).join('') + '</tbody>' +
        '<tfoot><tr><td><b>Total del mes</b> <small class="fin5-tenue">(las notas de crédito restan)</small></td><td class="fin4-n"><b>' + nDoc(d.totales.documentos) + '</b></td><td colspan="3"></td><td class="fin4-n"><b>' + plata(d.totales.total, '0') + '</b></td></tr></tfoot></table></div>'
      : '<p class="fin5-nota">No hay ventas del SII de ' + txt(mesLargo(d.periodo)) + ' para ' + txt(d.empresa) + '.</p>';
    paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
      '<section class="fin5-card fin5-entra" style="--i:1"><header class="fin5-card__cab"><div class="fin5-chips" role="group" aria-label="Mes">' + chips + '</div>' +
        (empresas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f5-sii-empresa" aria-label="Empresa">' + empresas.map(function (e) { return '<option' + (e === d.empresa ? ' selected' : '') + '>' + txt(e) + '</option>'; }).join('') + '</select></label>' : '<span class="fin5-etq">' + txt(d.empresa) + '</span>') +
      '</header>' + selloSii(d.constancia) + '</section>' +
      '<section class="fin5-card fin5-entra" style="--i:2"><header class="fin5-card__cab"><h2>Registro de Ventas en SIGSO · ' + txt(mesLargo(d.periodo)) + ' · ' + txt(d.empresa) + '</h2></header>' + tabla +
        (d.otras_fuentes ? '<p class="fin5-nota">' + U.ico('info', 14) + ' Además hay ' + d.otras_fuentes + ' factura(s) de este mes que vinieron de la planilla, no del SII: no se cuentan aquí.</p>' : '') +
        (d.anuladas ? '<p class="fin5-nota">' + U.ico('info', 14) + ' ' + d.anuladas + ' factura(s) de este mes están anuladas en SIGSO: no se cuentan.</p>' : '') + '</section>' +
      '<section class="fin5-card fin5-entra fin5-sii-pasos" style="--i:3"><header class="fin5-card__cab"><h2>Comprobar con el SII</h2></header>' +
        '<ol><li>En el SII entra a <b>Registro de Compras y Ventas</b>, elige <b>' + txt(mesLargo(d.periodo)) + '</b>, aprieta <b>Consultar</b> y abre la pestaña <b>VENTA</b>.</li>' +
        '<li><b>A simple vista:</b> la tabla del SII debe tener los mismos documentos y montos por tipo que la de arriba.</li>' +
        '<li><b>Seguro, folio por folio:</b> en el SII aprieta «Descargar Detalles» y sube aquí ese archivo. También sirve copiar la tabla del resumen y pegarla. SIGSO dice qué falta, qué sobra y qué monto es distinto.</li></ol>' +
        '<div class="fin5-sii-acciones"><label class="sx2-boton sx2-boton--primario sx2-boton--sm fin5-sii-subir">' + U.ico('subir', 15) + '<span>Subir el CSV del SII</span><input type="file" accept=".csv,text/csv,text/plain" class="js-f5-sii-archivo" hidden></label>' +
        U.boton({ texto: 'Pegar el resumen del SII', icono: 'tabla', sm: true, variante: 'secundario', clase: 'js-f5-sii-pegar' }) + '</div></section>' +
      (sii_.cotejo ? resultadoSii(sii_.cotejo) : '') +
      '</div>');
    x.aplicarCapacidades(x.raiz());
    enlazarSii(x);
  }
  function resultadoSii(c) {
    var campo = function (f, k, fmt) {
      var a = f.sigso[k], b = f.sii[k], dist = f.distintos.indexOf(k) !== -1;
      return '<td class="fin4-n' + (dist ? ' fin5-sii-dif' : '') + '">' + fmt(a) + (dist ? '<small>SII: ' + fmt(b) + '</small>' : '') + '</td>';
    };
    var m = function (v) { return plata(v, '0'); };
    var filas = c.filas.map(function (f) {
      return '<tr><td>' + U.ico(f.cuadra ? 'check' : 'alerta', 14) + ' ' + txt(f.nombre) + ' <small class="fin5-tenue">(' + f.tipo_doc + ')</small></td>' + campo(f, 'documentos', nDoc) + campo(f, 'exento', m) + campo(f, 'neto', m) + campo(f, 'iva', m) + campo(f, 'total', m) + '</tr>';
    }).join('');
    var lista = function (titulo, ayuda, items, cols) {
      if (!items.length) return '';
      return '<h3 class="fin5-sii-sub">' + txt(titulo) + ' <span class="fin5-etq">' + items.length + '</span></h3><p class="fin5-nota">' + txt(ayuda) + '</p><div class="fin4-rep"><table class="fin4-tab fin5-sii-tab"><thead><tr>' + cols.map(function (k) { return '<th' + (k[2] ? ' class="fin4-n"' : '') + '>' + k[0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        items.map(function (it) { return '<tr>' + cols.map(function (k) { return '<td' + (k[2] ? ' class="fin4-n"' : '') + '>' + k[1](it) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    };
    var tipoFolio = ['Documento', function (it) { return txt(it.nombre) + ' N° <b>' + txt(it.folio) + '</b>'; }];
    var cliente = ['Cliente', function (it) { return txt(it.razon_social || ''); }];
    var fecha = ['Fecha', function (it) { return txt(corta(it.fecha)); }];
    var total = ['Total', function (it) { return plata(it.total, '0'); }, true];
    var NOMBRE_CAMPO = { exento: 'exento', neto: 'neto', iva: 'IVA', total: 'total' };
    return '<section class="fin5-card fin5-entra fin5-sii-res fin5-sii-res--' + (c.cuadra ? 'ok' : 'mal') + '" style="--i:4"><header class="fin5-card__cab"><h2>Resultado del cotejo · ' + (c.nivel === 'detalle' ? 'folio por folio' : 'con el resumen') + '</h2>' +
        U.badge(c.cuadra ? 'Cuadra con el SII' : 'No cuadra', c.cuadra ? 'ok' : 'critico') + '</header>' +
      (c.archivo ? '<p class="fin5-nota">Archivo: ' + txt(c.archivo) + (c.guardado ? ' · quedó como constancia del mes.' : ' · tu acceso es de solo lectura: el resultado no se guarda.') + '</p>' : (c.guardado ? '<p class="fin5-nota">Quedó como constancia del mes.</p>' : '')) +
      '<p class="fin5-nota">En cada celda va lo de SIGSO; si el SII dice otra cosa, aparece debajo en rojo.</p>' +
      '<div class="fin4-rep"><table class="fin4-tab fin5-sii-tab"><thead><tr><th>Tipo de documento</th><th class="fin4-n">Documentos</th><th class="fin4-n">Exento</th><th class="fin4-n">Neto</th><th class="fin4-n">IVA</th><th class="fin4-n">Total</th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      lista('Están en el SII y faltan en SIGSO', '«Corregir con el SII» las agrega. Las que dicen dónde están en SIGSO se revisan a mano.', c.faltan, [tipoFolio, cliente, fecha, total, ['', function (it) { return it.donde ? '<small class="fin5-tenue">' + txt(it.donde) + '</small>' : ''; }]]) +
      lista('Están en SIGSO y no en el SII', 'Revisa si son de otro mes o de otra empresa. Si de verdad no existen, anúlalas en la pestaña Aplicar pagos (tocando la factura): dejan de contarse aquí.', c.sobran, [tipoFolio, cliente, fecha, total]) +
      lista('Montos distintos', 'El SII manda: «Corregir con el SII» les pone el monto del SII y lo deja en su historial.', c.distintos, [tipoFolio, cliente, ['Diferencia', function (it) { return it.campos.map(function (k) { return NOMBRE_CAMPO[k.campo] + ': SIGSO ' + plata(k.sigso, '0') + ' · SII <b>' + plata(k.sii, '0') + '</b>'; }).join('<br>'); }]]) +
      (c.nivel === 'detalle' && (c.faltan.length || c.distintos.length) && sii_.archivo ? '<div class="fin5-sii-acciones">' + U.boton({ texto: 'Corregir con el SII', icono: 'check', sm: true, variante: 'primario', clase: 'js-f5-sii-corregir', datos: { cap: 'REGISTRAR' } }) +
        '<span class="fin5-nota">Agrega lo que falta y corrige los montos con el archivo del SII. Lo que sobra no se borra.</span></div>' : '') +
      '</section>';
  }
  function corregirSii() {
    var c = sii_.cotejo, a = sii_.archivo;
    var partes = [];
    if (c.faltan.length) partes.push('agregar ' + c.faltan.length + ' factura(s) que faltan');
    if (c.distintos.length) partes.push('corregir el monto de ' + c.distintos.length);
    U.confirmar({ titulo: '¿Corregir ' + mesLargo(c.periodo) + ' con el SII?', texto: 'Se van a ' + partes.join(' y ') + ', usando el archivo ' + (a.nombre || 'del SII') + '. Queda en la bitácora y en el historial de cada factura.', boton: 'Corregir' }).then(function (si) {
      if (!si) return;
      x_.api('finanzasCorregirConSii', { texto: a.texto, nombre: a.nombre, empresa: sii_.empresa, periodo: sii_.periodo }).then(function (r) {
        if (!r || !r.ok) { error(r, 'No se pudo corregir.'); return; }
        var d = r.data;
        x_.aviso(d.agregadas + ' agregada(s) y ' + d.corregidas + ' corregida(s).' + (d.omitidas.length ? ' Sin tocar: ' + d.omitidas.map(function (o) { return 'N° ' + o.folio + ' (' + o.motivo + ')'; }).join('; ') : ''), d.omitidas.length ? 'alerta' : 'exito');
        cotejarSii(a.texto, a.nombre);   // se coteja de nuevo y queda la constancia al día
      });
    });
  }
  function cotejarSii(texto, nombre) {
    x_.api('finanzasCotejarSii', { texto: texto, nombre: nombre || '', empresa: sii_.empresa, periodo: sii_.periodo }).then(function (r) {
      if (!r || !r.ok) { error(r, 'No se pudo cotejar con el SII.'); return; }
      var c = r.data;
      if (c.empresa !== sii_.empresa || c.periodo !== sii_.periodo) x_.aviso('El archivo es de ' + c.empresa + ', ' + mesLargo(c.periodo) + ': se muestra ese mes.', 'info');
      sii_.cotejo = c; sii_.empresa = c.empresa; sii_.periodo = c.periodo;
      // El archivo se guarda solo en esta pantalla (para «Corregir con el SII»); no queda en ningún otro lado.
      sii_.archivo = c.nivel === 'detalle' ? { texto: texto, nombre: nombre || '' } : null;
      x_.aviso(c.cuadra ? mesLargo(c.periodo) + ' cuadra con el SII.' : 'No cuadra: ' + c.resumen_dif + '.', c.cuadra ? 'exito' : 'alerta');
      verSii(x_);
    });
  }
  function enlazarSii(x) {
    var raiz = x.raiz();
    Array.prototype.forEach.call(raiz.querySelectorAll('.js-f5-sii-mes'), function (b) {
      b.addEventListener('click', function () { if (b.dataset.p !== sii_.periodo) { sii_.periodo = b.dataset.p; verSii(x); } });
    });
    var sel = raiz.querySelector('.js-f5-sii-empresa');
    if (sel) sel.addEventListener('change', function () { sii_.empresa = sel.value; sii_.periodo = ''; verSii(x); });
    var arch = raiz.querySelector('.js-f5-sii-archivo');
    if (arch) arch.addEventListener('change', function () {
      var f = arch.files && arch.files[0]; if (!f) return;
      f.arrayBuffer().then(function (b) { var t = new TextDecoder('utf-8').decode(b); if (t.indexOf('�') !== -1) t = new TextDecoder('windows-1252').decode(b); cotejarSii(t, f.name); });
      arch.value = '';
    });
    var peg = raiz.querySelector('.js-f5-sii-pegar');
    if (peg) peg.addEventListener('click', function () {
      var dr = U.drawer({ titulo: 'Pegar el resumen del SII', subtitulo: '<span class="fin2-ayuda">En el SII, pestaña VENTA de ' + txt(mesLargo(sii_.periodo)) + ': selecciona la tabla del resumen (desde «Tipo Documento» hasta la última fila), cópiala y pégala aquí.</span>',
        cuerpo: '<div class="fin2-p"><label class="fin2-campo"><span>Resumen copiado</span><textarea class="fin2-input fin4-pegado js-f5-sii-texto" rows="9" placeholder="Factura Electrónica (33)   12   0   1.000.000   190.000   1.190.000"></textarea></label></div>',
        pie: U.boton({ texto: 'Cotejar', icono: 'check', variante: 'primario', clase: 'js-f5-sii-texto-ok' }) });
      dr.el.querySelector('.js-f5-sii-texto-ok').addEventListener('click', function () { var t = dr.el.querySelector('.js-f5-sii-texto').value; if (!t.trim()) return; dr.cerrar(); cotejarSii(t, ''); });
      dr.el.querySelector('.js-f5-sii-texto').focus();
    });
    var cor = raiz.querySelector('.js-f5-sii-corregir');
    if (cor) cor.addEventListener('click', corregirSii);
  }
  // ---- Todos los clientes: activos, sin movimiento, los que se fueron, y cuánto debe cada uno --------------------
  var ESTADO_TONO_ = { ACTIVO: 'ok', SIN_MOVIMIENTO: 'neutro', SE_FUE: 'alerta', SUSPENDIDO: 'alerta', PROSPECTO: 'info' };
  function verPanorama(x) {
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 10));
    x.api('finanzasPanoramaClientes', {}).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudo armar la lista de clientes', r); return; }
      rep_.pano = r.data; pintarPanorama(x);
    });
  }
  function pintarPanorama(x) {
    var d = rep_.pano, T = d.totales;
    var filtros = [['todos', 'Todos'], ['deben', 'Deben'], ['ACTIVO', 'Activos'], ['SIN_MOVIMIENTO', 'Sin movimiento'], ['SE_FUE', 'Se fueron']];
    paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
      '<section class="fin5-kpis" aria-label="Clientes">' +
        kpi({ clave: 'pa-d', t: 'Lo que deben', v: T.total_debe, ico: 'reloj', tono: T.total_debe ? 'critico' : 'ok', sub: T.deben + ' cliente(s) · vencido ' + plata(T.vencido) }, 1) +
        kpi({ clave: 'pa-f', t: 'De clientes que se fueron', v: T.debe_se_fueron, ico: 'salir', tono: 'alerta', sub: T.se_fueron + ' se fueron' + (T.anterior ? ' · deudas anteriores ' + plata(T.anterior) : '') }, 2) +
        kpi({ clave: 'pa-a', t: 'Clientes activos', v: T.activos, fmt: 'n', ico: 'equipo', tono: 'ok', sub: 'pagaron en ' + d.meses_actividad.map(mesCorto).join(', ') + ' o tienen servicio vigente' }, 3) +
        kpi({ clave: 'pa-s', t: 'Sin movimiento', v: T.sin_movimiento, fmt: 'n', ico: 'pausado', tono: 'neutro', sub: 'sin pagos en esos meses' }, 4) +
      '</section>' +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><div class="fin5-chips" role="group" aria-label="Filtrar clientes">' + filtros.map(function (f) { return '<button type="button" class="fin5-chip js-f5-pano-filtro" data-f="' + f[0] + '" aria-pressed="' + (rep_.filtroPano === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
        (d.empresas.length > 1 ? '<label class="fin5-select">' + U.ico('empresa', 15) + '<select class="js-f5-pano-empresa" aria-label="Empresa"><option value="">Todas las empresas</option>' + d.empresas.map(function (e) { return '<option' + (e === rep_.empresaPano ? ' selected' : '') + '>' + txt(e) + '</option>'; }).join('') + '</select></label>' : '') +
        '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-pano" placeholder="Buscar cliente o RUT…" value="' + txt(rep_.buscaPano) + '" aria-label="Buscar cliente"></label>' +
        U.boton({ texto: 'Fichas del mes', icono: 'documento', sm: true, variante: 'secundario', clase: 'js-f6-fichas', titulo: 'Las fichas comerciales: honorarios del mes, servicios, documentos y proyectos de cada cliente' }) + '</header>' +
        '<div class="fin4-rep"><table class="fin4-tab fin5-tab-fact"><thead><tr><th>Cliente</th><th>Estado</th><th>Empresa</th><th class="fin4-n">Mensual</th><th>Último pago</th><th class="fin4-n">Pagó (3 meses)</th><th class="fin4-n">Facturas por cobrar</th><th class="fin4-n">Deuda anterior</th><th class="fin4-n">Debe en total</th></tr></thead><tbody class="js-f5-pano">' + cuerpoPanorama() + '</tbody></table></div>' +
      '</section>' +
      '<p class="fin5-nota"><b>Activo</b>: pagó en los últimos meses con planilla o tiene un servicio vigente. <b>Se fue</b>: su ficha dice «Terminado», su deuda anterior dice «se fue» o está inactivo en el maestro. <b>Debe en total</b> = facturas por cobrar + deudas anteriores. El estado y la empresa se corrigen en la ficha: toca el cliente.</p></div>');
    x.aplicarCapacidades(x.raiz()); activar(x.raiz());
  }
  function cuerpoPanorama() {
    var d = rep_.pano, q = norm(rep_.buscaPano).trim(), f = rep_.filtroPano;
    var l = d.clientes.filter(function (c) {
      if (f === 'deben' && !c.debe) return false; if (f !== 'todos' && f !== 'deben' && c.estado !== f) return false;
      if (rep_.empresaPano && c.empresa !== rep_.empresaPano) return false;
      return !q || norm(c.cliente + ' ' + c.rut).indexOf(q) !== -1;
    });
    if (!l.length) return '<tr class="fin5-sin"><td colspan="9">' + U.ico('lupa', 16) + ' Ningún cliente con ese filtro.</td></tr>';
    return l.slice(0, 400).map(function (c, i) {
      // v6: un cliente del maestro abre su ficha (servicios, documentos, cobranza y fondos) al tocarlo.
      var abre = c.cliente_id && !/^n:/.test(c.cliente_id);
      return '<tr style="--i:' + Math.min(i, 24) + '"' + (abre ? ' class="fin5-fila-clic js-f5-pano-ficha" data-id="' + txt(c.cliente_id) + '" tabindex="0" title="Ver la ficha de ' + txt(c.cliente) + '"' : '') + '><td><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (String(c.cliente || '?').charCodeAt(0) % 5) + '">' + txt(iniciales(c.cliente)) + '</span><span class="fin5-cli__n">' + txt(c.cliente) + '<small>' + txt(c.rut || '') + (c.sin_ficha ? ' · no está en el maestro' : '') + '</small></span></span></td>' +
        '<td>' + U.badge(d.estados[c.estado] || c.estado, ESTADO_TONO_[c.estado] || 'neutro') + '</td><td>' + (c.empresa ? '<span class="fin5-etq">' + txt(c.empresa) + '</span>' : '') + '</td>' +
        '<td class="fin4-n">' + plata(c.mensual, '—') + '</td><td class="fin2-num">' + txt(c.ultimo_pago ? corta(c.ultimo_pago) + '-' + c.ultimo_pago.slice(2, 4) : '—') + '</td>' +
        '<td class="fin4-n">' + plata(c.pagado_3m, '—') + '</td>' +
        '<td class="fin4-n">' + plata(c.por_cobrar, '—') + (c.vencido ? '<small class="fin5-atraso">vencido ' + plata(c.vencido) + '</small>' : '') + '</td>' +
        '<td class="fin4-n">' + plata(c.deuda_anterior, '—') + (c.deuda_codigos.length ? '<small class="fin5-tenue">' + txt(c.deuda_codigos.join(', ')) + '</small>' : '') + '</td>' +
        '<td class="fin4-n"><b class="' + (c.debe ? 'fin2-neg' : '') + '">' + plata(c.debe, '—') + '</b></td></tr>';
    }).join('');
  }
  // ---- Deudas anteriores: clientes de antes o que se fueron que quedaron debiendo (código DA001… en la planilla) ----
  function verDeudas(x) {
    var t = x.turno();
    if (!atenuar('cobros')) x.pagina(x.cab('cobros') + U.esqueleto('tabla', 10));
    x.api('finanzasDeudas', {}).then(function (r) {
      if (!x.vigente(t)) return;
      if (!r || !r.ok) { falla(x, 'cobros', 'No se pudieron cargar las deudas anteriores', r); return; }
      rep_.deudas = r.data; pintarDeudas(x);
    });
  }
  function pintarDeudas(x) {
    var d = rep_.deudas, T = d.totales, ed = puede('APLICAR');
    var acciones = ed ? U.boton({ texto: 'Agregar deuda', icono: 'nueva', sm: true, variante: 'secundario', clase: 'js-f5-deuda-nueva' }) + U.boton({ texto: 'Cargar desde Excel', icono: 'subir', sm: true, variante: 'primario', clase: 'js-f5-deuda-excel' }) : '';
    var filtros = [['debe', 'Deben'], ['SE_FUE', 'Se fueron'], ['ACTIVO', 'Siguen'], ['pagadas', 'Pagadas'], ['todas', 'Todas']];
    paginaVista('cobros', x.cab('cobros') + '<div class="sx2-pagina__cuerpo fin4 fin5">' + segCobros() +
      '<section class="fin5-kpis" aria-label="Totales de deudas anteriores">' +
        kpi({ clave: 'da-s', t: 'Por cobrar', v: T.saldo, ico: 'reloj', tono: T.saldo ? 'critico' : 'ok', sub: T.clientes + ' cliente(s) deben' }, 1) +
        kpi({ clave: 'da-f', t: 'De clientes que se fueron', v: T.se_fueron, ico: 'salir', tono: 'alerta', sub: T.saldo ? Math.round(T.se_fueron / T.saldo * 100) + '% de lo por cobrar' : '' }, 2) +
        kpi({ clave: 'da-a', t: 'De clientes que siguen', v: T.activos, ico: 'persona', tono: 'info' }, 3) +
        kpi({ clave: 'da-c', t: 'Ya cobrado', v: T.abonado, ico: 'check', tono: 'ok', sub: T.adeudado ? Math.round(T.abonado / T.adeudado * 100) + '% de lo adeudado' : '' }, 4) +
      '</section>' +
      (d.sueltos.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 16) + '<span><b>' + d.sueltos.length + ' abono(s) anotados como «' + txt(d.plan) + '» sin el código de la deuda</b> (' + d.sueltos.slice(0, 3).map(function (s) { return txt(s.nombre || 'sin nombre') + ' ' + plata(s.monto); }).join(', ') + '). Escribe en su «N° factura» el código (DA…) para que descuente la deuda.</span></div>' : '') +
      '<section class="fin5-card fin5-entra" style="--i:5"><header class="fin5-card__cab"><div class="fin5-chips" role="group" aria-label="Filtrar deudas">' + filtros.map(function (f) { return '<button type="button" class="fin5-chip js-f5-deuda-filtro" data-f="' + f[0] + '" aria-pressed="' + (rep_.filtroDeuda === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
        '<label class="fin5-buscar">' + U.ico('lupa', 15) + '<input type="search" class="js-f5-buscar-deuda" placeholder="Buscar cliente, RUT o código…" value="' + txt(rep_.buscaDeuda) + '" aria-label="Buscar deuda"></label>' + (acciones ? '<span class="fin5-deuda-acc">' + acciones + '</span>' : '') + '</header>' +
        (d.deudas.length ? '<div class="fin4-rep"><table class="fin4-tab fin5-tab-fact"><thead><tr><th>Código</th><th>Cliente</th><th>Origen</th><th>Año</th><th>Estado</th><th class="fin4-n">Adeudado</th><th class="fin5-col-pago">Cobrado</th><th class="fin4-n">Por cobrar</th><th>Último abono</th></tr></thead><tbody class="js-f5-deudas">' + cuerpoDeudas() + '</tbody></table></div>'
          : vacioHtml('reloj', 'Todavía no hay deudas anteriores', 'Carga el Excel con los clientes de antes (o los que se fueron) y lo que quedó debiendo cada uno: CLIENTE, RUT, EMPRESA, AÑO, MONTO y ESTADO.', ed ? U.boton({ texto: 'Cargar desde Excel', icono: 'subir', variante: 'primario', clase: 'js-f5-deuda-excel' }) : '')) +
      '</section>' +
      '<section class="fin5-card fin5-cob-como fin5-entra" style="--i:6"><h3>' + U.ico('bombilla', 16) + ' Cuando un cliente abona una deuda anterior</h3><ol><li>En la planilla, anota el abono como siempre (fecha, nombre, OBS <b>ABONO</b>, monto).</li><li>En <b>Plan de cuenta</b> elige <b>' + txt(d.plan) + '</b>.</li><li>En <b>N° factura</b> escribe el código de su deuda (<b>DA001</b>…). SIGSO te lo sugiere: Enter lo acepta.</li></ol><p>Así el abono descuenta la deuda aquí, y en los informes se ve aparte de las ventas del mes.</p></section></div>');
    x.aplicarCapacidades(x.raiz());
    activar(x.raiz());
  }
  function deudasVisibles() {
    var q = norm(rep_.buscaDeuda).trim(), f = rep_.filtroDeuda;
    return rep_.deudas.deudas.filter(function (x) {
      if (f === 'debe' && !x.saldo) return false; if (f === 'pagadas' && x.saldo) return false; if ((f === 'SE_FUE' || f === 'ACTIVO') && (x.estado_cliente !== f || !x.saldo)) return false;
      return !q || norm([x.codigo, x.cliente, x.rut, x.rut_visible, x.origen, x.nota].join(' ')).indexOf(q) !== -1;
    });
  }
  function cuerpoDeudas() {
    var l = deudasVisibles();
    if (!l.length) return '<tr class="fin5-sin"><td colspan="9">' + U.ico('lupa', 16) + ' Ninguna deuda con ese filtro.</td></tr>';
    return l.map(function (x, i) {
      var pct = x.monto ? Math.min(100, x.abonado / x.monto * 100) : 0;
      return '<tr class="fin5-deuda js-f5-deuda" data-id="' + txt(x.id) + '" tabindex="0" style="--i:' + Math.min(i, 24) + '"><th class="fin5-folio">' + txt(x.codigo) + '</th>' +
        '<td><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (String(x.cliente || '?').charCodeAt(0) % 5) + '">' + txt(iniciales(x.cliente)) + '</span><span class="fin5-cli__n">' + txt(x.cliente) + (x.rut_visible ? '<small>' + txt(x.rut_visible) + (x.rut_invalido ? ' · RUT por revisar' : '') + '</small>' : '') + '</span></span></td>' +
        '<td>' + (x.origen ? '<span class="fin5-etq">' + txt(x.origen) + '</span>' : '') + '</td><td class="fin2-num">' + txt(x.anio || '') + '</td>' +
        '<td>' + U.badge(x.estado_cliente === 'SE_FUE' ? 'Se fue' : 'Sigue', x.estado_cliente === 'SE_FUE' ? 'alerta' : 'info') + '</td>' +
        '<td class="fin4-n">' + plata(x.monto) + '</td>' +
        '<td class="fin5-col-pago"><div class="fin5-progreso fin5-progreso--' + (pct >= 100 ? 'ok' : 'info') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div><small>' + plata(x.abonado, '—') + '</small></td>' +
        '<td class="fin4-n"><b class="' + (x.saldo ? 'fin2-neg' : 'fin2-pos') + '">' + plata(x.saldo, 'Pagada') + '</b></td>' +
        '<td class="fin2-num">' + txt(x.ultimo_abono ? corta(x.ultimo_abono) + '-' + x.ultimo_abono.slice(2, 4) : '—') + '</td></tr>';
    }).join('');
  }
  function formDeuda(x0) {
    x0 = x0 || {};
    var v = function (k) { return txt(x0[k] == null ? '' : x0[k]); };
    U.formulario({ titulo: x0.id ? 'Deuda ' + x0.codigo : 'Agregar deuda anterior', subtitulo: '<span class="fin2-ayuda">' + (x0.id ? 'Corregir los datos (lo cobrado sale de la planilla)' : 'Un cliente de antes que quedó debiendo') + '</span>', boton: x0.id ? 'Guardar' : 'Agregar',
      campos: U.campo('Cliente', '<input name="cliente" class="sx2-input" required maxlength="160" value="' + v('cliente') + '">') +
        U.campo('RUT', '<input name="rut" class="sx2-input" maxlength="14" value="' + v('rut_visible') + '" placeholder="76.543.210-3">', 'Con el RUT se reconoce al cliente aunque el banco acorte su nombre.') +
        U.campo('Empresa de origen', '<input name="origen" class="sx2-input" maxlength="80" value="' + v('origen') + '" placeholder="HomePymes 2025">') +
        U.campo('Año de la deuda', '<input name="anio" class="sx2-input" inputmode="numeric" maxlength="4" value="' + v('anio') + '" placeholder="2025">') +
        U.campo('Monto adeudado', '<input name="monto" class="sx2-input" inputmode="decimal" required value="' + (x0.monto ? plata(x0.monto) : '') + '" placeholder="$500.000">') +
        U.campo('¿Sigue como cliente?', '<select name="estado_cliente" class="sx2-input"><option value="ACTIVO"' + (x0.estado_cliente !== 'SE_FUE' ? ' selected' : '') + '>Sí, sigue</option><option value="SE_FUE"' + (x0.estado_cliente === 'SE_FUE' ? ' selected' : '') + '>No, se fue</option></select>') +
        U.campo('Nombre corto en la planilla (opcional)', '<input name="alias" class="sx2-input" maxlength="60" value="' + v('alias') + '" placeholder="RIO CLARO">', 'Si en la planilla lo anotan con otro nombre, así SIGSO sugiere su código.') +
        U.campo('Nota', '<textarea name="nota" class="sx2-input" rows="2" maxlength="500">' + v('nota') + '</textarea>'),
      enviar: function (dd) { return x_.api('finanzasGuardarDeuda', Object.assign(dd, x0.id ? { id: x0.id, expected_version: x0.version } : {})); },
      aviso: x0.id ? 'Deuda actualizada.' : 'Deuda agregada.', listo: function () { verDeudas(x_); } });
  }
  function verDeuda(id) {
    var x0 = rep_.deudas.deudas.filter(function (y) { return y.id === id; })[0]; if (!x0) return;
    var ed = puede('APLICAR');
    var dr = U.drawer({ titulo: x0.codigo + ' · ' + x0.cliente, subtitulo: '<span class="fin2-ayuda">' + txt([x0.origen, x0.anio, x0.estado_cliente === 'SE_FUE' ? 'se fue' : 'sigue como cliente'].filter(Boolean).join(' · ')) + '</span>',
      cuerpo: '<div class="fin5-inf-fondos"><div class="fin5-inf-mini"><span>Adeudado</span><b>' + plata(x0.monto) + '</b></div><div class="fin5-inf-mini"><span>Cobrado</span><b class="fin2-pos">' + plata(x0.abonado) + '</b></div><div class="fin5-inf-mini"><span>Por cobrar</span><b class="fin2-neg">' + plata(x0.saldo) + '</b></div></div>' +
        (x0.rut_invalido ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>El RUT ' + txt(x0.rut_visible) + ' no es válido (dígito verificador). Revísalo.</span></div>' : '') +
        '<h3 class="fin5-inf-h3">Abonos (desde la planilla)</h3>' + (x0.abonos.length ? '<ul class="fin5-inf-lista">' + x0.abonos.map(function (a) { return '<li><span>' + txt(corta(a.fecha) + '-' + a.fecha.slice(2, 4)) + ' · ' + txt(a.nombre || 'sin nombre') + '</span><b>' + plata(a.monto) + '</b></li>'; }).join('') + '</ul>'
          : '<p class="fin2-ayuda">Todavía sin abonos. Cuando abone, anótalo en la planilla con el plan «' + txt(rep_.deudas.plan) + '» y el código <b>' + txt(x0.codigo) + '</b> en N° factura.</p>') +
        (x0.nota ? '<p class="fin2-ayuda">' + txt(x0.nota) + '</p>' : ''),
      pie: ed ? '<span style="flex:1"></span>' + (x0.abonos.length ? '' : U.boton({ texto: 'Quitar', icono: 'basura', variante: 'fantasma', clase: 'js-f5-deuda-quitar' })) + U.boton({ texto: 'Editar', icono: 'editar', variante: 'primario', clase: 'js-f5-deuda-editar' }) : '' });
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-f5-deuda-editar')) { dr.cerrar(); setTimeout(function () { formDeuda(x0); }, 230); }
      else if (b.classList.contains('js-f5-deuda-quitar')) U.confirmar({ titulo: '¿Quitar la deuda ' + x0.codigo + '?', texto: x0.cliente + ' · ' + plata(x0.monto) + '. Sale de la lista (queda en la bitácora).', boton: 'Quitar', peligro: true }).then(function (si) {
        if (!si) return;
        x_.api('finanzasBorrarDeuda', { id: x0.id }).then(function (r) { if (!r || !r.ok) { error(r, 'No se pudo quitar.'); return; } dr.cerrar(); x_.aviso('Deuda quitada.', 'exito'); verDeudas(x_); });
      });
    });
  }
  // Cargar desde Excel: se lee en el navegador, se muestra lo que entraría y recién ahí se guarda.
  function cargarDeudasExcel() {
    var dr = U.drawer({ titulo: 'Cargar deudas anteriores', subtitulo: '<span class="fin2-ayuda">Excel con una fila por cliente</span>',
      cuerpo: '<p class="fin2-ayuda">La primera fila debe decir al menos <b>CLIENTE</b> (o <b>RUT</b>) y <b>MONTO</b>. También se leen <b>RUT</b>, <b>EMPRESA</b> u <b>ORIGEN</b>, <b>AÑO</b>, <b>ESTADO</b> (sigue / se fue) y <b>NOTA</b>. Las que ya estén cargadas no se duplican.</p>' +
        '<label class="fin5-deuda-archivo">' + U.ico('subir', 18) + '<span>Elegir el Excel (.xlsx)</span><input type="file" accept=".xlsx,.xlsm" class="js-f5-deuda-archivo"></label>' +
        '<p class="fin2-ayuda">O pega las filas copiadas del Excel (con su fila de títulos):</p><textarea class="sx2-input js-f5-deuda-pegado" rows="6" placeholder="CLIENTE&#9;RUT&#9;EMPRESA&#9;AÑO&#9;MONTO&#9;ESTADO"></textarea>' +
        '<div class="js-f5-deuda-prev"></div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Revisar', icono: 'lupa', variante: 'secundario', clase: 'js-f5-deuda-revisar' }) + U.boton({ texto: 'Cargar', icono: 'check', variante: 'primario', clase: 'js-f5-deuda-cargar' }) });
    var filas = null, archivo = '';
    var prev = dr.el.querySelector('.js-f5-deuda-prev'), cargar = dr.el.querySelector('.js-f5-deuda-cargar');
    cargar.disabled = true;
    function revisar() {
      var t = dr.el.querySelector('.js-f5-deuda-pegado').value;
      if (!filas && t.trim()) { filas = t.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return l.split('\t'); }); archivo = 'pegado'; }
      if (!filas) { prev.innerHTML = '<p class="fin5-ayuda-err">' + U.ico('alerta', 13) + 'Elige el Excel o pega las filas.</p>'; return; }
      x_.api('finanzasImportarDeudas', { filas: filas, revisar: true }).then(function (r) {
        if (!r || !r.ok) { prev.innerHTML = '<div class="fin5-aviso fin5-aviso--critico">' + U.ico('alerta', 15) + '<span>' + txt((r && r.message) || 'No se pudo leer.') + '</span></div>'; cargar.disabled = true; return; }
        var v = r.data;
        prev.innerHTML = '<div class="fin5-aviso fin5-aviso--' + (v.nuevas.length ? 'ok' : 'alerta') + '">' + U.ico(v.nuevas.length ? 'check' : 'info', 15) + '<span><b>' + v.nuevas.length + ' deuda(s) nueva(s) por ' + plata(v.total) + '</b>' + (v.en_maestro ? ' · ' + v.en_maestro + ' reconocida(s) en el maestro de clientes' : '') + (v.repetidas.length ? ' · ' + v.repetidas.length + ' ya cargada(s)' : '') + (v.rut_invalido ? ' · ' + v.rut_invalido + ' con RUT por revisar' : '') + '.</span></div>' +
          (v.errores.length ? '<div class="fin5-aviso fin5-aviso--alerta">' + U.ico('alerta', 15) + '<span>' + v.errores.slice(0, 6).map(function (e) { return 'Fila ' + e.fila + ': ' + txt(e.error); }).join('<br>') + (v.errores.length > 6 ? '<br>y ' + (v.errores.length - 6) + ' más' : '') + '</span></div>' : '') +
          (v.nuevas.length ? '<ul class="fin5-inf-lista">' + v.nuevas.slice(0, 12).map(function (y) { return '<li><span>' + txt(y.cliente) + ' <small>' + txt([y.origen, y.anio, y.estado_cliente === 'SE_FUE' ? 'se fue' : 'sigue'].filter(Boolean).join(' · ')) + '</small></span><b>' + plata(y.monto) + '</b></li>'; }).join('') + (v.nuevas.length > 12 ? '<li><span>y ' + (v.nuevas.length - 12) + ' más</span></li>' : '') + '</ul>' : '');
        cargar.disabled = !v.nuevas.length;
      });
    }
    dr.el.addEventListener('change', function (ev) {
      var inp = ev.target; if (!inp.classList.contains('js-f5-deuda-archivo') || !inp.files[0]) return;
      var f = inp.files[0]; archivo = f.name; prev.innerHTML = '<p class="fin2-ayuda">Leyendo ' + txt(f.name) + '…</p>';
      SigsoLectorXlsx.leer(f, {}).then(function (hojas) { var h = hojas.filter(function (x) { return !x.oculta; })[0] || hojas[0]; filas = h ? h.filas : null; revisar(); }, function () { prev.innerHTML = '<p class="fin5-ayuda-err">No se pudo leer el archivo.</p>'; });
    });
    dr.el.addEventListener('input', function (ev) { if (ev.target.classList.contains('js-f5-deuda-pegado')) { filas = null; cargar.disabled = true; } });
    dr.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.classList.contains('js-f5-deuda-revisar')) revisar();
      else if (b.classList.contains('js-f5-deuda-cargar') && filas) {
        b.disabled = true;
        x_.api('finanzasImportarDeudas', { filas: filas, archivo: archivo }).then(function (r) {
          if (!r || !r.ok) { b.disabled = false; error(r, 'No se pudo cargar.'); return; }
          dr.cerrar(); x_.aviso(r.data.creadas + ' deuda(s) cargada(s) por ' + plata(r.data.total) + '.', 'exito'); rep_.filtroDeuda = 'debe'; verDeudas(x_);
        });
      }
    });
  }
  function diasDesde(iso) { var a = Date.parse(iso + 'T00:00:00Z'), b = Date.parse(hoy() + 'T00:00:00Z'); return isNaN(a) ? 0 : Math.round((b - a) / 864e5); }
  function cuerpoCobros() {
    var q = norm(rep_.buscaFact).trim();
    var tono = { Pagada: 'ok', Parcial: 'info', Vencida: 'critico', Pendiente: 'neutro', Incobrable: 'neutro' };
    var ver = rep_.cobros.facturas.filter(function (f) { return !q || norm([f.folio, f.cliente, f.empresa].join(' ')).indexOf(q) !== -1; });
    if (!ver.length) return '<tr class="fin5-sin"><td colspan="9">' + U.ico('lupa', 16) + ' Ninguna factura coincide con «' + txt(rep_.buscaFact) + '».</td></tr>';
    return ver.map(function (f, i) {
      var pct = f.total ? Math.min(100, f.pagado / f.total * 100) : 0, dias = f.estado === 'Vencida' ? diasDesde(f.vence) : 0;
      return '<tr style="--i:' + Math.min(i, 24) + '"' + (f.estado === 'Vencida' ? ' class="fin5-fila-vencida"' : '') + '><th class="fin5-folio">' + txt(f.folio) + '</th>' +
        '<td><span class="fin5-cli"><span class="fin5-avatar" data-tono="' + (String(f.cliente || '?').charCodeAt(0) % 5) + '">' + txt(iniciales(f.cliente)) + '</span><span class="fin5-cli__n">' + txt(f.cliente) + '</span></span></td>' +
        '<td><span class="fin5-etq">' + txt(f.empresa) + '</span></td><td class="fin2-num">' + txt(corta(f.fecha) + '-' + String(f.fecha).slice(2, 4)) + '</td>' +
        '<td class="fin2-num">' + txt(f.vence ? corta(f.vence) + '-' + String(f.vence).slice(2, 4) : '') + (dias > 0 ? '<small class="fin5-atraso">hace ' + dias + ' d</small>' : '') + '</td>' +
        '<td class="fin4-n">' + plata(f.total) + '</td>' +
        '<td class="fin5-col-pago"><div class="fin5-progreso fin5-progreso--' + (pct >= 100 ? 'ok' : 'info') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div><small>' + plata(f.pagado, '—') + '</small></td>' +
        '<td class="fin4-n"><b>' + plata(f.saldo, '—') + '</b></td><td>' + U.badge(f.estado, tono[f.estado] || 'neutro') + '</td></tr>';
    }).join('');
  }

  // =====================================================================================
  //  Eventos
  // =====================================================================================
  var enlazado_ = false;
  function enHoja() { return !!(x_ && x_.raiz() && x_.raiz().querySelector('.fin4-hoja')); }
  function enlazar() {
    if (enlazado_) return; enlazado_ = true;
    var raiz = document.getElementById('modulo-finanzas');
    raiz.addEventListener('click', function (ev) {
      var t = ev.target;
      var b = t.closest('button');
      if (b && b.classList.contains('js-f4-mes')) { if (b.dataset.mes !== est_.periodo) irMes(b.dataset.mes); return; }
      if (b && b.classList.contains('js-f5-mes-mas')) { abrirMeses(b); return; }
      if (b && b.classList.contains('js-f5-col-ayuda')) { ev.stopPropagation(); abrirAyudaCol(b); return; }
      if (b && b.classList.contains('js-f5-paso')) { irPaso(b.dataset.paso); return; }
      if (b && b.classList.contains('js-f5-revisar')) { abrirRevision(); return; }
      if (b && b.classList.contains('js-f5-resolver')) { resolverObs(+b.dataset.i); return; }
      if (b && b.classList.contains('js-f5-tour')) { tour(true); return; }
      if (b && b.classList.contains('js-f6-elmes')) { x_.ir('elmes'); return; }
      if (b && b.classList.contains('js-f6-fichas')) { x_.ir('clientes'); return; }
      if (b && b.classList.contains('js-f5-portada')) { portada(); return; }
      if (b && b.classList.contains('js-f5-fact-todas')) { ponerFacturasSugeridas(); return; }
      if (b && b.classList.contains('js-f5-paso-config')) { configurarPaso(); return; }
      if (b && b.classList.contains('js-f5-doc-ok')) { aceptarDoc([b.dataset.id]); return; }
      if (b && b.classList.contains('js-f5-doc-todas')) {
        var ids = est_.datos.filas.filter(function (f) { return f.banco === 'falta' && f.sug_doc && f.sug_doc.nombre && f.sug_doc.certeza === 'alta'; }).map(function (f) { return f.id; });
        U.confirmar({ titulo: '¿Aceptar ' + ids.length + ' sugerencia(s)?', texto: 'Cada fila queda anotada con el cliente y la OBS que dice el banco (por su RUT). Se puede corregir después como cualquier fila.', boton: 'Aceptar' }).then(function (si) { if (si) aceptarDoc(ids); });
        return;
      }
      if (b && b.classList.contains('js-f5-arriba')) { var bar = x_.raiz().querySelector('.fin5-barra'); if (bar) bar.scrollIntoView({ block: 'start', behavior: reducido() ? 'auto' : 'smooth' }); return; }
      if (b && b.classList.contains('js-f7-lado')) { abrirLado(!PREF_.lado); return; }
      if (b && b.classList.contains('js-f7-totales-btn')) {
        PREF_.totales = !PREF_.totales; guardarPref();
        var tt = x_.raiz().querySelector('.js-f7-totales'); if (tt) tt.hidden = !PREF_.totales;
        b.setAttribute('aria-expanded', String(!!PREF_.totales)); b.textContent = PREF_.totales ? 'Ocultar totales y pasos ▴' : 'Ver totales y pasos ▾';
        if (PREF_.totales) observarResumen();
        return;
      }
      if (b && b.classList.contains('js-f5-pref')) {
        var k = b.dataset.p; PREF_[k] = !PREF_[k]; guardarPref();
        b.setAttribute('aria-pressed', String(!!PREF_[k]));
        var env = x_.raiz().querySelector('.fin5-planilla-env'); if (env) env.className = 'fin5-planilla-env' + prefClases();
        return;
      }
      if (b && b.classList.contains('js-f5-oferta')) { aplicarOferta(); return; }
      if (b && b.classList.contains('js-f5-completar')) { if (est_.editando) confirmar(); seleccionar(+b.dataset.i, colDe(b.dataset.col)); editar(); return; }
      if (b && b.classList.contains('js-f5-mover')) { moverFilas([b.dataset.id], b.dataset.p); return; }
      if (b && b.classList.contains('js-f5-ver-ini')) { est_.filtro = 'falta'; filtrar(); return; }
      if (b && b.classList.contains('js-f5-mover-ini')) {
        var ids = String(b.dataset.ids || '').split(',').filter(Boolean), p = b.dataset.p;
        U.confirmar({ titulo: '¿Pasar ' + ids.length + ' movimiento(s) a ' + mesLargo(p) + '?', texto: 'Se verán en la planilla de ' + mesLargo(p) + ' (la cartola no cambia). Cada uno se puede devolver a su mes desde la fila.', boton: 'Pasar' }).then(function (si) { if (si) moverFilas(ids, p); });
        return;
      }
      if (b && b.classList.contains('js-f4-cargar')) { x_.ir('cargas'); return; }
      if (b && b.classList.contains('js-f4-pegar')) { pegarDialogo(); return; }
      if (b && b.classList.contains('js-f4-rescate-si')) { recuperar(); return; }
      if (b && b.classList.contains('js-f4-rescate-no')) { rescate_ = null; quitarRescateHtml(); return; }
      if (b && b.classList.contains('js-f4-excel')) { descargarExcel(b); return; }
      if (b && b.classList.contains('js-f5-cobvista')) { if (rep_.cobVista !== b.dataset.id) { rep_.cobVista = b.dataset.id; verCobros(x_); } return; }
      if (b && b.classList.contains('js-f5-deuda-filtro')) { rep_.filtroDeuda = b.dataset.f; Array.prototype.forEach.call(x_.raiz().querySelectorAll('.js-f5-deuda-filtro'), function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === rep_.filtroDeuda)); }); var tbd = x_.raiz().querySelector('.js-f5-deudas'); if (tbd) tbd.innerHTML = cuerpoDeudas(); return; }
      if (b && b.classList.contains('js-f5-deuda-nueva')) { formDeuda(null); return; }
      if (b && b.classList.contains('js-f5-deuda-excel')) { cargarDeudasExcel(); return; }
      var trd = t.closest('.js-f5-deuda'); if (trd) { verDeuda(trd.dataset.id); return; }
      var trf = t.closest('.js-f5-pano-ficha'); if (trf) { x_.ir('clientes', { cliente_ficha: trf.dataset.id }); return; }
      if (b && b.classList.contains('js-f4-fact')) { rep_.facturas = b.dataset.id || rep_.facturas; verCobros(x_); return; }
      if (b && b.classList.contains('js-f5-filtro')) { est_.filtro = b.dataset.f; filtrar(); return; }
      if (b && b.classList.contains('js-f5-limpiar')) { est_.filtro = 'todas'; est_.busca = ''; var bi = x_.raiz().querySelector('.js-f5-buscar'); if (bi) bi.value = ''; filtrar(); return; }
      if (b && b.classList.contains('js-f5-flujo-vista')) { if (rep_.flujoVista !== b.dataset.id) { rep_.flujoVista = b.dataset.id; pintarFlujo(); } return; }
      if (b && b.classList.contains('js-f5-ir-presupuesto')) { x_.ir('presupuesto'); return; }
      if (b && b.classList.contains('js-f5-proy-nuevo')) { formMetaProyecto(''); return; }
      if (b && b.classList.contains('js-f5-pres-ficha')) { formPrestamista(b.dataset.n || ''); return; }
      if (b && b.classList.contains('js-f5-sem')) { est_.semSel = Number(b.dataset.i); var dt = x_.raiz().querySelector('.js-f5-sem-det'); if (dt && est_.datos && est_.datos.cuenta_paso) dt.innerHTML = semanaDetalleHtml(est_.datos.cuenta_paso); Array.prototype.forEach.call(x_.raiz().querySelectorAll('.js-f5-sem'), function (y) { y.setAttribute('aria-pressed', String(Number(y.dataset.i) === est_.semSel)); }); return; }
      if (b && b.classList.contains('js-f5-proy-meta')) { formMetaProyecto(b.dataset.id); return; }
      if (b && b.classList.contains('js-f5-proy-cli')) { formClienteProyecto(b.dataset.id); return; }
      if (b && b.classList.contains('js-f5-pano-filtro')) { rep_.filtroPano = b.dataset.f; Array.prototype.forEach.call(x_.raiz().querySelectorAll('.js-f5-pano-filtro'), function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === rep_.filtroPano)); }); var tp = x_.raiz().querySelector('.js-f5-pano'); if (tp) tp.innerHTML = cuerpoPanorama(); return; }
      if (b && b.classList.contains('js-f5-vacias')) { rep_.vacias = !rep_.vacias; pintarFlujo(); return; }
      if (b && b.classList.contains('js-f5-nmeses')) { rep_.meses = Number(b.dataset.n); verFlujo(x_); return; }
      var cel = t.closest('.fin4-hoja td.fin4-cel');
      if (cel && !t.closest('input')) {
        if (est_.editando) confirmar();
        seleccionar(+cel.dataset.r, +cel.dataset.c, true);
        if (ev.detail >= 2) editar();
      }
    });
    // Fuera de la celda en edición o del selector de meses: se cierran (lo escrito se guarda, como en Excel).
    document.addEventListener('mousedown', function (ev) {
      if (pop_ && !pop_.el.contains(ev.target) && !ev.target.closest('.js-f5-mes-mas')) cerrarMeses();
      if (popA_ && !popA_.el.contains(ev.target) && !ev.target.closest('.js-f5-col-ayuda')) cerrarAyudaCol();
      if (est_.editando && !ev.target.closest('.fin4-editor') && !ev.target.closest('.fin5-ac') && !ev.target.closest('.fin4-hoja td.fin4-cel')) confirmar();
    });
    window.addEventListener('resize', function () { if (ac_) abrirAc(false); cerrarMeses(); cerrarAyudaCol(); });
    document.addEventListener('scroll', function (ev) { if (ac_) abrirAc(false); if (popA_ && !popA_.el.contains(ev.target)) cerrarAyudaCol(); }, true);
    // Una deuda de la lista se abre con Enter (como con el clic).
    // E3: Esc cierra el panel «Banco y grupos» cuando el foco está dentro, y devuelve el foco a su botón.
    raiz.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' || !PREF_.lado || !ev.target.closest || !ev.target.closest('.fin5-lado')) return;
      ev.preventDefault(); abrirLado(false); var bl = raiz.querySelector('.fin7-lado-btn'); if (bl) bl.focus();
    });
    raiz.addEventListener('keydown', function (ev) { var tr = ev.target.closest && ev.target.closest('.js-f5-deuda'); if (tr && ev.key === 'Enter') { ev.preventDefault(); verDeuda(tr.dataset.id); } });
    raiz.addEventListener('keydown', function (ev) { var tr = ev.target.closest && ev.target.closest('.js-f5-pano-ficha'); if (tr && ev.key === 'Enter') { ev.preventDefault(); x_.ir('clientes', { cliente_ficha: tr.dataset.id }); } });
    raiz.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.classList.contains('js-f5-buscar')) { est_.busca = t.value; filtrar(true); }
      else if (t.classList.contains('js-f5-buscar-cli')) { rep_.buscaCli = t.value; var tb = x_.raiz().querySelector('.js-f5-cli'); if (tb) tb.innerHTML = cuerpoSaldos(); }
      else if (t.classList.contains('js-f5-buscar-pano')) { rep_.buscaPano = t.value; var tp2 = x_.raiz().querySelector('.js-f5-pano'); if (tp2) tp2.innerHTML = cuerpoPanorama(); }
      else if (t.classList.contains('js-f5-buscar-deuda')) { rep_.buscaDeuda = t.value; var td2 = x_.raiz().querySelector('.js-f5-deudas'); if (td2) td2.innerHTML = cuerpoDeudas(); }
      else if (t.classList.contains('js-f5-buscar-fact')) { rep_.buscaFact = t.value; var tf = x_.raiz().querySelector('.js-f5-fact'); if (tf) tf.innerHTML = cuerpoCobros(); }
    });
    raiz.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.classList.contains('js-f4-cuenta')) { est_.cuenta = t.value; est_.borrador = {}; x_.contexto({ cuenta_ref: t.value }); ver(x_); }
      else if (t.classList.contains('js-f4-decision')) {
        x_.api('finanzasHojaGrupo', { cuenta_ref: est_.cuenta, periodo: est_.periodo, letra: t.dataset.letra, decision: t.value }).then(function (r) { if (!r || !r.ok) error(r, 'No se pudo guardar.'); recargar(null); });
      }
      else if (t.classList.contains('js-f4-hasta')) { rep_.hasta = t.value; x_.contexto({ mes: t.value }); verFlujo(x_); }
      else if (t.classList.contains('js-f4-empresa')) { rep_.empresa = t.value; verFlujo(x_); }
      else if (t.classList.contains('js-f4-flujo-cuenta')) { rep_.flujoCuenta = t.value; verFlujo(x_); }
      else if (t.classList.contains('js-f5-pano-empresa')) { rep_.empresaPano = t.value; var tp3 = x_.raiz().querySelector('.js-f5-pano'); if (tp3) tp3.innerHTML = cuerpoPanorama(); }
      else if (t.classList.contains('js-f4-periodo')) { rep_.periodo = t.value; x_.contexto({ mes: t.value }); verSaldos(x_); }
    });
    // Teclado de planilla: solo cuando la hoja está en pantalla y no hay un diálogo abierto.
    document.addEventListener('keydown', function (ev) {
      if (pop_ && ev.key === 'Escape') { cerrarMeses(); return; }
      if (popA_ && ev.key === 'Escape') { var bA = popA_.btn; cerrarAyudaCol(); bA.focus(); return; }
      if (!enHoja() || document.querySelector('.sx2-drawer, .sx2-dialogo')) return;
      if (est_.editando) {
        var abierta = ac_ && ac_.items.length;
        if (abierta && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); moverAc(ev.key === 'ArrowDown' ? 1 : -1); }
        else if (ev.key === 'Enter') { ev.preventDefault(); if (abierta && ac_.i >= 0) elegirAc(ac_.i, 'abajo'); else confirmar('abajo'); }
        else if (ev.key === 'Tab') { ev.preventDefault(); if (abierta && ac_.i >= 0 && !ev.shiftKey) elegirAc(ac_.i, 'derecha'); else confirmar(ev.shiftKey ? 'izquierda' : 'derecha'); }
        else if (ev.key === 'Escape') { ev.preventDefault(); if (abierta && ac_.i >= 0) { ac_.i = -1; cerrarAc(); } else { cancelar(); seleccionar(est_.sel.r, est_.sel.c); } }
        return;
      }
      var a = document.activeElement;
      if (a && a !== document.body && !x_.raiz().contains(a)) return;
      if (a && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(a.tagName)) return;
      var k = ev.key, s = est_.sel;
      if (k === 'ArrowDown') { ev.preventDefault(); seleccionar(s.r + 1, s.c); }
      else if (k === 'ArrowUp') { ev.preventDefault(); seleccionar(s.r - 1, s.c); }
      else if (k === 'ArrowRight' || (k === 'Tab' && !ev.shiftKey)) { ev.preventDefault(); seleccionar(s.r, s.c + 1); }
      else if (k === 'ArrowLeft' || (k === 'Tab' && ev.shiftKey)) { ev.preventDefault(); seleccionar(s.r, s.c - 1); }
      else if ((k === 'd' || k === 'D') && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); copiarArriba(); }
      else if (k === 'Enter' && lineas()[s.r] && lineas()[s.r].nueva && listo()) { ev.preventDefault(); guardarNueva(); }
      else if (k === 'Enter' || k === 'F2') { ev.preventDefault(); editar(); }
      else if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); borrarCelda(); }
      else if (k.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); editar(k); }
    });
    document.addEventListener('paste', function (ev) {
      if (!enHoja() || est_.editando || !editable() || document.querySelector('.sx2-drawer, .sx2-dialogo')) return;
      var a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
      var t = (ev.clipboardData || window.clipboardData).getData('text');
      if (/\t/.test(t)) { ev.preventDefault(); pegar(t); }
    });
  }
  function mesComun(x) { var m = x && x.contexto && x.contexto().mes; return /^\d{4}-\d{2}$/.test(String(m || '')) ? m : ''; }
  // v6: cada pestaña de «Clientes y cobranza» abre su parte de la cobranza.
  function verCobVista(v) { return function (x) { rep_.cobVista = v; verCobros(x); }; }
  window.SigsoFinanzasHoja = { ver: ver, verFlujo: verFlujo, verSaldos: verSaldos, verCobros: verCobros, verFacturas: verCobVista('facturas'), verClientes: verCobVista('clientes'), verDeudas: verCobVista('deudas'), verSii: verCobVista('sii'),
    pasos: function (d) { return caminoPasos(d); }, elegirCobros: function (v) { rep_.cobVista = v === 'deudas' ? 'deudas' : 'facturas'; } };
})();
