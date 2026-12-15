/**
 * cumplimiento-jefaturas-v2.js — % de cumplimiento de jefaturas (2026-12-14,
 * pedido del Director; reemplaza a Minutas). Backend: cumplimientoJefaturas.js
 * (acciones cmp*), cálculo en cumplimientoJefaturasMotor.js.
 *
 * Vistas:
 *   Tablero          una tarjeta por jefatura con su % de la quincena, semáforo,
 *                    diferencia con la anterior y la barra global que CUADRA
 *                    («N compromisos · M asignaciones (K compartidos)»).
 *   Detalle          lo que se proyecta en la reunión quincenal: los tres
 *                    componentes y la lista «primero lo que falló».
 *   Mis compromisos  lo de la persona: vencidos, esta semana, próximas…
 *   Compromisos      todos los que ve, con el conteo por estado cuadrado.
 *   Por resolver     reprogramaciones y bloqueos esperando aprobación.
 *   Ajustes          Director, administradores, personas, carga inicial,
 *                    parámetros y cierre de quincena (administrador).
 * Ficha del compromiso: drawer con su historia y las acciones que le tocan.
 * Los permisos los decide el servidor en cada acción; aquí solo se ocultan
 * los botones que no corresponden.
 */
(function () {
  'use strict';

  var U = window.UIv2;
  var esc = function (s) { return U.esc(s); };
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var ESTADO = {
    borrador: ['Borrador', 'neutro'], pendiente: ['Pendiente', 'info'], en_curso: ['En curso', 'primario'],
    cumplido_a_tiempo: ['Cumplido a tiempo', 'ok'], cumplido_con_atraso: ['Cumplido con atraso', 'alerta'],
    vencido: ['Vencido', 'critico'], anulado: ['Anulado', 'neutro']
  };
  var ORDEN_ESTADOS = ['vencido', 'pendiente', 'en_curso', 'cumplido_a_tiempo', 'cumplido_con_atraso', 'anulado'];
  var SEMAFORO = { verde: ['Verde', 'ok'], amarillo: ['Amarillo', 'alerta'], rojo: ['Rojo', 'critico'], sin_medicion: ['Sin medición', 'neutro'] };
  var FUERA = { anulado: 'Anulado', aun_no_vence: 'Aún no vence', bloqueado: 'Bloqueado (validado)' };
  var COMPONENTE = { compromisos: 'Compromisos', funciones: 'Funciones del cargo', equipo: 'Equipo directo' };

  var ini_ = null;          // cmpInicio
  var vista_ = '';          // tablero | mios | compromisos | resolver | ajustes
  var periodo_ = '';        // quincena del tablero
  var detalle_ = '';        // correo de la persona abierta en Detalle
  var filtro_ = { estado: '', persona: '', texto: '' };
  var turno_ = 0;

  // ---------------------------------------------------------------- utilidades
  function api(accion, d) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function aviso(t, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'exito' }); }
  function contenedor() {
    var s = document.getElementById('modulo-cumplimiento_jefaturas');
    if (!s) return null;
    var c = document.getElementById('cj2');
    if (!c) { c = document.createElement('div'); c.id = 'cj2'; c.className = 'sx2'; s.appendChild(c); }
    return c;
  }
  function fecha(d) {
    if (!d) return 'sin fecha';
    var x = new Date(String(d).slice(0, 10) + 'T12:00:00');
    return DIAS[x.getDay()] + ' ' + x.getDate() + ' ' + MESES[x.getMonth()];
  }
  function fechaLarga(d) { if (!d) return ''; var p = String(d).slice(0, 10).split('-'); return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1] + ' ' + p[0]; }
  function instante(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function nombreQuincena(q) {
    if (!q) return '';
    var ini = new Date(q.inicio + 'T12:00:00'), fin = new Date(q.fin + 'T12:00:00');
    return ini.getDate() + '–' + fin.getDate() + ' ' + MESES[fin.getMonth()] + ' ' + fin.getFullYear();
  }
  function idQuincena(id, paso) {
    var m = /^(\d{4})-(\d{2})-Q([12])$/.exec(id);
    if (!m) return id;
    var a = Number(m[1]), mes = Number(m[2]), q = Number(m[3]);
    var n = (a * 12 + (mes - 1)) * 2 + (q - 1) + paso;
    var a2 = Math.floor(n / 24), r = n - a2 * 24, mes2 = Math.floor(r / 2) + 1, q2 = (r % 2) + 1;
    return a2 + '-' + (mes2 < 10 ? '0' : '') + mes2 + '-Q' + q2;
  }
  function pct(x) { return x === null || x === undefined ? '—' : Math.round(x) + '%'; }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function estadoBadge(e) { var x = ESTADO[e] || [e, 'neutro']; return U.badge(x[0], x[1]); }
  function semaforoBadge(s) { var x = SEMAFORO[s] || SEMAFORO.sin_medicion; return U.badge(x[0], x[1]); }
  function tonoSemaforo(s) { return (SEMAFORO[s] || SEMAFORO.sin_medicion)[1]; }
  function roles() { return (ini_ && ini_.roles) || {}; }
  function gestiona() { return roles().admin || roles().director; }
  function verTablero() { return gestiona() || roles().jefatura; }
  function personas() { return (ini_ && ini_.personas) || []; }
  function nombreDe(email) { var p = personas().filter(function (x) { return x.email === email; })[0]; return p ? p.nombre : email; }
  function opcionesPersonas(sel, soloConCuenta, vacio) {
    return (vacio ? '<option value="">' + esc(vacio) + '</option>' : '') + personas().filter(function (p) { return !soloConCuenta || p.tiene_cuenta; }).map(function (p) {
      return '<option value="' + esc(p.email) + '"' + (p.email === sel ? ' selected' : '') + '>' + esc(p.nombre) + (p.tiene_cuenta ? '' : ' (sin cuenta)') + '</option>';
    }).join('');
  }
  function respuestaError(r, def) { aviso((r && r.message) || def || 'No se pudo completar.', 'error'); }

  // ---------------------------------------------------------------- marco
  function vistas() {
    var v = [];
    if (verTablero()) v.push({ id: 'tablero', texto: 'Tablero', icono: 'grafico' });
    if (roles().persona) v.push({ id: 'mios', texto: 'Mis compromisos', icono: 'check' });
    v.push({ id: 'compromisos', texto: verTablero() ? 'Compromisos' : 'Los que veo', icono: 'lista' });
    if (gestiona()) v.push({ id: 'resolver', texto: 'Por resolver', icono: 'reloj' });
    if (gestiona()) v.push({ id: 'ajustes', texto: 'Ajustes', icono: 'ajustes' });
    return v;
  }
  // Banda de la hoja (dirección «Libro de obra»): título, estado, acciones y,
  // colgando de la banda, las lengüetas de las secciones del módulo.
  function cabecera(titulo, sub, acciones, sufijo, extra) {
    var hoy = ini_ && ini_.hoy ? DIAS_LARGOS[new Date(ini_.hoy + 'T12:00:00').getDay()] + ' ' + fechaLarga(ini_.hoy) : '';
    return '<header class="cj2-banda">' +
      '<div class="cj2-banda__fila"><div class="cj2-banda__txt">' +
      '<h1>' + esc(titulo) + (sufijo ? ' <span class="cj2-banda__suf">' + esc(sufijo) + '</span>' : '') + '</h1>' +
      '<p class="cj2-banda__sub">' + (sub ? '<span>' + sub + '</span>' : '') + (hoy ? '<span class="cj2-banda__hoy">Hoy es ' + esc(hoy.toLowerCase()) + '</span>' : '') + '</p></div>' +
      '<div class="cj2-banda__acc">' + (acciones || '') + '</div></div>' + (extra || '') + lenguetas() + '</header>';
  }
  function lenguetas() {
    return '<nav class="cj2-lenguetas" aria-label="Secciones del módulo">' + vistas().map(function (v) {
      var act = !detalle_ && v.id === vista_;
      return '<button type="button" class="cj2-lengueta js-cj-vista' + (act ? ' is-activa' : '') + '" data-id="' + v.id + '"' + (act ? ' aria-current="page"' : '') + '>' + esc(v.texto) + '</button>';
    }).join('') + '</nav>';
  }
  // Estado de un compromiso contra el día de hoy.
  function diasEntre(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
  function estadoHoy(c) {
    var hoy = (ini_ && ini_.hoy) || '';
    if (c.estado === 'vencido') return [c.fecha_limite && hoy ? 'Vencido hace ' + plural(Math.max(1, diasEntre(c.fecha_limite, hoy)), 'día', 'días') : 'Vencido', 'critico'];
    if (c.estado === 'cumplido_a_tiempo') return ['Cumplido', 'ok'];
    if (c.estado === 'cumplido_con_atraso') return ['Con atraso', 'atraso'];
    if (c.estado === 'anulado') return ['Anulado', 'neutro'];
    if (c.estado === 'borrador') return [c.fecha_limite ? 'Borrador' : 'Sin fecha', 'neutro'];
    if (!c.fecha_limite || !hoy) return [(ESTADO[c.estado] || [c.estado])[0], 'info'];
    var n = diasEntre(hoy, c.fecha_limite);
    if (n <= 0) return ['Vence hoy', 'activo'];
    return ['En ' + plural(n, 'día', 'días'), n <= 7 ? 'activo' : 'info'];
  }
  function diaMes(d) { if (!d) return ''; var x = new Date(String(d).slice(0, 10) + 'T12:00:00'); return x.getDate() + ' ' + MESES[x.getMonth()]; }
  // El timbre: solo marca lo cerrado con evidencia (o la hoja que cuadra).
  function timbre(arriba, abajo, tono, clase) {
    return '<span class="cj2-timbre cj2-timbre--' + (tono || 'ok') + (clase ? ' ' + clase : '') + '"><span>' + esc(arriba) + '</span>' + (abajo ? '<small>' + esc(abajo) + '</small>' : '') + '</span>';
  }
  function estadoSello(estado, cierre) {
    if (estado === 'cumplido_a_tiempo') return timbre('Cumplido', diaMes(cierre), 'ok', 'cj2-timbre--fila');
    if (estado === 'cumplido_con_atraso') return timbre('Con atraso', diaMes(cierre), 'atraso', 'cj2-timbre--fila');
    var t = estado === 'vencido' ? 'critico' : estado === 'anulado' || estado === 'borrador' ? 'neutro' : 'info';
    return '<span class="cj2-hoy cj2-hoy--' + t + '">' + esc((ESTADO[estado] || [estado])[0]) + '</span>';
  }
  function chipHoy(c) {
    var e = estadoHoy(c);
    if (e[1] === 'ok' || e[1] === 'atraso') return timbre(e[0], diaMes(c.fecha_cierre_real), e[1], 'cj2-timbre--fila');
    return '<span class="cj2-hoy cj2-hoy--' + e[1] + '">' + esc(e[0]) + '</span>';
  }
  function esActivo(c) { var t = estadoHoy(c)[1]; return t === 'activo'; }
  // Tabla de compromisos: código, compromiso, responsable, fecha, estado contra hoy, acción.
  function tablaCompromisos(lista, opciones) {
    var o = opciones || {};
    if (!lista.length) return '';
    return '<div class="cj2-tabla-env"><table class="cj2-tabla cj2-folios"><thead><tr><th>Código</th><th>Compromiso</th>' + (o.sinResponsable ? '' : '<th>Responsable</th>') +
      '<th>Fecha límite</th><th>Estado</th><th class="cj2-num"><span class="cj2-sr">Acción</span></th></tr></thead><tbody>' +
      lista.map(function (c) { return filaTabla(c, o); }).join('') + '</tbody></table></div>';
  }
  function filaTabla(c, o) {
    var resp = c.responsables.map(function (x) { return esc(x.nombre) + (x.con_cuenta ? '' : ' <span class="cj2-tenue">(sin cuenta)</span>'); }).join('<br>');
    var extra = [];
    if (c.reprogramacion_pendiente) extra.push('<span class="cj2-marca cj2-marca--activo">Reprogramación por aprobar</span>');
    if ((c.bloqueos || []).some(function (b) { return b.estado === 'PENDIENTE'; })) extra.push('<span class="cj2-marca cj2-marca--activo">Bloqueo por validar</span>');
    if ((c.bloqueos || []).some(function (b) { return b.estado === 'VALIDADO'; })) extra.push('<span class="cj2-marca">Bloqueado</span>');
    if (c.estado === 'borrador' && c.motivo_estado) extra.push('<span class="cj2-tenue">' + esc(c.motivo_estado) + '</span>');
    var acc = '<button type="button" class="cj2-ver js-cj-ficha" data-id="' + esc(c.compromiso_id) + '" aria-label="Abrir ' + esc(c.codigo) + '">' + U.ico('derecha', 16) + '</button>';
    if (o.propio && (c.estado === 'pendiente' || c.estado === 'en_curso' || c.estado === 'vencido')) {
      acc = '<span class="cj2-acc-grupo">' + U.boton({ texto: 'Cerrar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-cerrar', datos: { id: c.compromiso_id } }) +
        U.boton({ texto: 'Avance', variante: 'secundario', sm: true, clase: 'js-cj-avance', datos: { id: c.compromiso_id } }) +
        (c.reprogramacion_pendiente ? '' : U.boton({ texto: 'Reprogramar', variante: 'secundario', sm: true, clase: 'js-cj-reprog', datos: { id: c.compromiso_id } })) + '</span>';
    }
    return '<tr class="cj2-fila js-cj-ficha' + (esActivo(c) ? ' is-activo' : '') + (c.estado === 'vencido' ? ' is-vencido' : '') + '" data-id="' + esc(c.compromiso_id) + '">' +
      '<td class="cj2-codigo">' + esc(String(c.codigo || '').replace(/^CMP-\d{4}-/, '')) + '<span class="cj2-codigo__anio">' + esc(String(c.codigo || '').slice(0, 8)) + '</span></td>' +
      '<td class="cj2-txt"><b>' + esc(c.texto) + '</b>' + (c.origen_ref ? '<span class="cj2-ruta">' + esc(c.origen_ref) + '</span>' : '') + (extra.length ? '<span class="cj2-extra">' + extra.join(' ') + '</span>' : '') + '</td>' +
      (o.sinResponsable ? '' : '<td class="cj2-resp">' + resp + '</td>') +
      '<td class="cj2-fecha">' + (c.fecha_limite ? esc(fecha(c.fecha_limite)) : '<span class="cj2-tenue">—</span>') + (c.fecha_limite_original ? '<span class="cj2-ruta">era ' + esc(fecha(c.fecha_limite_original)) + '</span>' : '') + '</td>' +
      '<td class="cj2-estado">' + chipHoy(c) + '</td>' +
      '<td class="cj2-acc">' + acc + '</td></tr>';
  }
  // Hoja: bloque blanco con filete, encabezado, cuerpo y, opcional, la línea de cierre.
  function hoja(o) {
    return '<section class="cj2-hoja' + (o.clase ? ' ' + o.clase : '') + '">' +
      (o.titulo ? '<header class="cj2-hoja__cab"><div><h2>' + esc(o.titulo) + (o.n !== undefined ? ' <span class="cj2-hoja__n">' + o.n + '</span>' : '') + '</h2>' + (o.sub ? '<p>' + o.sub + '</p>' : '') + '</div>' + (o.accion || '') + '</header>' : '') +
      '<div class="cj2-hoja__cuerpo">' + o.cuerpo + '</div>' + (o.cierre ? '<footer class="cj2-hoja__cierre">' + o.cierre + '</footer>' : '') + '</section>';
  }
  // Resumen de la hoja: cifras en fila, separadas por filetes (no tarjetas).
  function resumen(items) {
    return '<dl class="cj2-resumen">' + items.map(function (x) {
      var cuerpo = '<dt>' + esc(x.titulo) + '</dt><dd class="cj2-resumen__num cj2-resumen__num--' + (x.tono || 'base') + '">' + x.valor + '</dd><dd class="cj2-resumen__pie">' + x.pie + '</dd>';
      return x.ir ? '<div class="cj2-resumen__it"><button type="button" class="cj2-resumen__btn js-cj-ir"' + x.ir + '>' + cuerpo.replace(/<(\/?)d[td]/g, '<$1span') + '</button></div>' : '<div class="cj2-resumen__it">' + cuerpo + '</div>';
    }).join('') + '</dl>';
  }
  function marco(titulo, sub, acciones, cuerpo, sufijo, extra) {
    var c = contenedor();
    if (!c) return;
    c.innerHTML = '<div class="cj2">' + cabecera(titulo, sub, acciones, sufijo, extra) + '<div class="cj2-papel">' + cuerpo + '</div></div>';
  }
  function cargando(titulo) { marco(titulo, '', '', '<div class="cj2-cargando">' + U.esqueleto('tabla', 6) + '</div>'); }

  function pintar() {
    if (!ini_) return;
    if (!vistas().some(function (v) { return v.id === vista_; })) vista_ = vistas()[0].id;
    if (detalle_) return pintarDetalle();
    if (vista_ === 'tablero') return pintarTablero();
    if (vista_ === 'mios') return pintarMios();
    if (vista_ === 'resolver') return pintarResolver();
    if (vista_ === 'ajustes') return pintarAjustes();
    return pintarCompromisos();
  }

  function cargar(silencioso) {
    var t = ++turno_;
    if (!silencioso) { var c = contenedor(); if (c && !ini_) c.innerHTML = '<div class="sx2-pagina cj2">' + U.esqueleto('kpis', 4) + U.esqueleto('tarjetas', 6) + '</div>'; }
    return api('cmpInicio', {}).then(function (r) {
      if (t !== turno_) return;
      var c = contenedor();
      if (!r || !r.ok) {
        if (c) c.innerHTML = '<div class="sx2-pagina cj2">' + U.vacio({ icono: 'candado', titulo: 'Sin acceso', texto: (r && r.message) || 'No se pudo cargar el módulo.' }) + '</div>';
        return;
      }
      ini_ = r.data;
      if (!periodo_) periodo_ = ini_.quincena.id;
      if (!vista_) vista_ = verTablero() ? 'tablero' : (roles().persona ? 'mios' : (gestiona() ? 'ajustes' : 'compromisos'));
      pintar();
    });
  }

  // ---------------------------------------------------------------- Tablero
  function navegadorQuincena() {
    var q = periodo_;
    return '<span class="cj2-nav-q">' + U.boton({ soloIcono: true, icono: 'izquierda', titulo: 'Quincena anterior', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: -1 } }) +
      '<b class="js-cj-q-txt">' + esc(q) + '</b>' +
      U.boton({ soloIcono: true, icono: 'derecha', titulo: 'Quincena siguiente', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: 1 } }) +
      (q !== ini_.quincena.id ? U.boton({ texto: 'Hoy', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: 0 } }) : '') + '</span>';
  }
  var PALABRA = { verde: 'En regla', amarillo: 'Atención', rojo: 'En riesgo', sin_medicion: 'Sin medición' };
  function sufijoQuincena(q) {
    if (!q) return '';
    var ini = new Date(q.inicio + 'T12:00:00'), fin = new Date(q.fin + 'T12:00:00');
    return '· ' + ini.getDate() + '–' + fin.getDate() + ' ' + MESES[fin.getMonth()];
  }
  // Una casilla por compromiso, pintada por su estado: el avance se ve aunque aún no haya %.
  function tonoFolio(c) {
    if (c.estado === 'cumplido_a_tiempo') return 'ok';
    if (c.estado === 'cumplido_con_atraso') return 'atraso';
    if (c.estado === 'vencido') return 'venc';
    if (c.estado === 'en_curso') return 'curso';
    if (c.estado === 'anulado') return 'anul';
    return 'pend';
  }
  var NOMBRE_FOLIO = { ok: 'cumplido', atraso: 'cumplido con atraso', venc: 'vencido', curso: 'en curso', anul: 'anulado', pend: 'pendiente' };
  function casillas(lista) {
    if (!lista.length) return '<span class="cj2-casillas cj2-casillas--vacia">Sin compromisos en la hoja</span>';
    var orden = { venc: 0, ok: 1, atraso: 2, curso: 3, pend: 4, anul: 5 };
    return '<span class="cj2-casillas" role="img" aria-label="' + esc(lista.map(function (c) { return c.codigo + ' ' + NOMBRE_FOLIO[tonoFolio(c)]; }).join(', ')) + '">' +
      lista.slice().sort(function (a, b) { return orden[tonoFolio(a)] - orden[tonoFolio(b)]; }).map(function (c) {
        var t = tonoFolio(c);
        return '<i class="cj2-casilla cj2-casilla--' + t + '" title="' + esc(String(c.codigo).replace(/^CMP-\d{4}-/, '') + ' · ' + NOMBRE_FOLIO[t]) + '">' + (t === 'ok' || t === 'atraso' ? '✓' : t === 'venc' ? '!' : '') + '</i>';
      }).join('') + '</span>';
  }
  // Regla de la quincena: un día por columna, hoy en mandarina y los compromisos que vencen cada día.
  function reglaQuincena(q, lista) {
    if (!q || !q.inicio || !q.fin) return '';
    var hoy = ini_.hoy, dias = [], d = new Date(q.inicio + 'T12:00:00'), fin = new Date(q.fin + 'T12:00:00');
    var NOM = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    while (d <= fin) {
      var iso = d.toISOString().slice(0, 10);
      var del = lista.filter(function (c) { return c.fecha_limite === iso; });
      dias.push('<li class="cj2-regla__dia' + (iso === hoy ? ' is-hoy' : iso < hoy ? ' is-pasado' : '') + ([0, 6].indexOf(d.getDay()) >= 0 ? ' is-finde' : '') + '">' +
        '<span class="cj2-regla__n"><small>' + NOM[d.getDay()] + '</small>' + d.getDate() + '</span>' +
        '<span class="cj2-regla__puntos">' + del.map(function (c) { return '<i class="cj2-punto-f cj2-punto-f--' + tonoFolio(c) + '" title="' + esc(String(c.codigo).replace(/^CMP-\d{4}-/, '') + ' · ' + NOMBRE_FOLIO[tonoFolio(c)]) + '"></i>'; }).join('') + '</span>' +
        (del.length ? '<span class="cj2-regla__cuenta">' + del.length + '</span>' : '') + '</li>');
      d.setDate(d.getDate() + 1);
    }
    return '<div class="cj2-regla" aria-label="Vencimientos de la quincena por día"><ol>' + dias.join('') + '</ol>' +
      '<p class="cj2-regla__ley"><span><i class="cj2-punto-f cj2-punto-f--ok"></i>Cumplido</span><span><i class="cj2-punto-f cj2-punto-f--curso"></i>En curso</span><span><i class="cj2-punto-f cj2-punto-f--pend"></i>Pendiente</span><span><i class="cj2-punto-f cj2-punto-f--venc"></i>Vencido</span></p></div>';
  }
  function iniciales(n) { return String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join(''); }
  var pestTablero_ = 'quincena';
  function pintarTablero() {
    cargando('Hoja ' + periodo_);
    var t = turno_;
    Promise.all([api('cmpTablero', { periodo_id: periodo_ }), api('cmpListarCompromisos', {})]).then(function (rs) {
      var r = rs[0], l = rs[1];
      if (t !== turno_ || vista_ !== 'tablero' || detalle_) return;
      var acciones = navegadorQuincena() + (roles().admin ? U.boton({ texto: 'Nuevo compromiso', icono: 'nueva', variante: 'primario', clase: 'js-cj-nuevo cj2-btn-mandarina' }) : '');
      if (!r || !r.ok) { marco('Hoja ' + periodo_, '', acciones, U.vacio({ icono: 'alerta', titulo: r && r.codigo === 'NO_CUADRA' ? 'La hoja no cuadra' : 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data, cu = d.cuadratura || {}, u = cu.unicos || {}, por = u.por_estado || {}, asig = cu.asignaciones || {};
      var todos = l && l.ok ? l.data.compromisos : [];
      var hoy = ini_.hoy;
      var sub = (d.provisional ? '<b>Provisional</b> · se congela el ' + esc(fecha(siguienteDia(d.periodo.fin))) + ' a las 09:00' : '<b>Cerrada</b> el ' + esc(instante(d.cerrado_en))) +
        ' · ' + plural(u.total || 0, 'compromiso', 'compromisos') + ' en la hoja';
      var errores = (d.errores || []).length ? '<div class="cj2-error" role="alert">' + U.ico('alerta', 16) + '<div><b>La hoja no cuadra: no se publica.</b><br>' + d.errores.map(esc).join('<br>') + '</div></div>' : '';

      var abiertos = todos.filter(function (c) { return c.estado === 'pendiente' || c.estado === 'en_curso'; });
      var semana = abiertos.filter(function (c) { return c.fecha_limite && c.fecha_limite >= hoy && c.fecha_limite <= M7(hoy); });
      var vencidos = todos.filter(function (c) { return c.estado === 'vencido'; });
      var borradores = todos.filter(function (c) { return c.estado === 'borrador'; });
      var reprogs = 0, bloqs = 0;
      todos.forEach(function (c) { reprogs += c.reprogramaciones.filter(function (x) { return x.estado === 'PENDIENTE'; }).length; bloqs += c.bloqueos.filter(function (b) { return b.estado === 'PENDIENTE'; }).length; });
      var medidas = (d.tarjetas || []).filter(function (x) { return !x.sin_medicion; });
      var prom = medidas.length ? medidas.reduce(function (s, x) { return s + x.pct_total; }, 0) / medidas.length : null;

      var cifras = resumen([
        { titulo: 'Vencidos', valor: vencidos.length, tono: vencidos.length ? 'critico' : 'base', pie: vencidos.length ? 'Restan puntaje hasta cerrarse' : 'Nada vencido', ir: ' data-vista="compromisos" data-estado="vencido"' },
        { titulo: 'Vencen esta semana', valor: semana.length, tono: semana.length ? 'activo' : 'base', pie: 'De ' + plural(abiertos.length, 'abierto', 'abiertos'), ir: ' data-vista="compromisos" data-estado="pendiente"' },
        { titulo: 'Promedio de jefaturas', valor: prom === null ? '—' : Math.round(prom) + '<small>%</small>', pie: 'Medidas ' + medidas.length + ' de ' + (d.tarjetas || []).length },
        gestiona() ? { titulo: 'Por resolver', valor: reprogs + bloqs, tono: reprogs + bloqs ? 'activo' : 'base', pie: plural(reprogs, 'reprogramación', 'reprogramaciones') + ' · ' + plural(bloqs, 'bloqueo', 'bloqueos'), ir: ' data-vista="resolver"' }
          : { titulo: 'Borradores', valor: borradores.length, pie: 'Sin fecha: aún no cuentan' }
      ]);

      // La hoja: una fila por jefatura.
      var deQ = todos.filter(function (c) { return c.quincena === periodo_ && c.estado !== 'borrador'; });
      var filas = (d.tarjetas || []).map(function (x) {
        var suyos = deQ.filter(function (c) { return c.responsables.some(function (p) { return p.email === x.persona_id; }); });
        var cerr = suyos.filter(function (c) { return c.estado === 'cumplido_a_tiempo' || c.estado === 'cumplido_con_atraso'; }).length;
        var sem = x.sin_medicion ? 'sin_medicion' : x.semaforo;
        var dif = x.diferencia === null || x.diferencia === undefined || x.diferencia === 0 ? '' : '<span class="cj2-dif ' + (x.diferencia > 0 ? 'is-sube' : 'is-baja') + '" title="Diferencia con la quincena anterior">' + (x.diferencia > 0 ? '+' : '−') + Math.abs(x.diferencia) + '</span>';
        return '<button type="button" class="cj2-jef js-cj-detalle cj2-jef--' + sem + '" data-email="' + esc(x.persona_id) + '">' +
          '<span class="cj2-jef__mono" aria-hidden="true">' + esc(iniciales(x.nombre)) + '</span>' +
          '<span class="cj2-jef__nom"><b>' + esc(x.nombre) + '</b><small>' + (x.area ? esc(x.area) + ' · ' : '') + cerr + ' de ' + plural(suyos.length, 'cerrado', 'cerrados') + '</small></span>' +
          '<span class="cj2-jef__folios">' + casillas(suyos) + '</span>' +
          '<span class="cj2-jef__pct">' + (x.sin_medicion ? '<span class="cj2-jef__aun">Aún sin %</span>' : Math.round(x.pct_total_mostrado) + '<small>%</small>') + dif + '</span>' +
          '<span class="cj2-jef__est">' + esc(PALABRA[sem]) + (x.vencidos ? '<small>' + plural(x.vencidos, 'vencido', 'vencidos') + '</small>' : x.sin_medicion && suyos.length ? '<small class="cj2-tenue">Nada cerrado ni vencido</small>' : '') + '</span></button>';
      }).join('');
      var cuadraTxt = u.cuadra
        ? '<p><b>Cierre de hoja</b> · ' + plural(u.total || 0, 'compromiso', 'compromisos') + ' = ' + ORDEN_ESTADOS.filter(function (e) { return por[e]; }).map(function (e) { return por[e] + ' ' + ESTADO[e][0].toLowerCase(); }).join(' + ') + (u.total ? '' : '0') +
          '<span class="cj2-tenue"> · ' + plural(asig.total || 0, 'asignación', 'asignaciones') + (asig.compartidos ? ', ' + asig.compartidos + ' compartidos' : '') + '</span></p>'
        : '<p class="cj2-rojo"><b>La hoja no cuadra.</b> No se publica hasta corregirla.</p>';
      var hojaJef = hoja({ clase: 'cj2-hoja--jef', titulo: 'Cumplimiento por jefatura', sub: 'El % cuenta lo cerrado con evidencia y lo vencido; lo que aún no vence no suma ni resta. Toca una jefatura para ver su detalle.',
        cuerpo: filas ? '<div class="cj2-jefs" role="list">' + filas + '</div>' : U.vacio({ icono: 'equipo', titulo: 'Sin jefaturas en el módulo', texto: gestiona() ? 'Agrégalas en Ajustes › Personas.' : '' }),
        cierre: cuadraTxt + timbre(u.cuadra ? 'Cuadra' : 'No cuadra', diaMes(hoy), u.cuadra ? 'ok' : 'critico', 'cj2-timbre--cierre') });

      // Lateral: lo que vence y lo último timbrado.
      var activos = vencidos.concat(semana).sort(function (a, b) { return (a.fecha_limite || '9') < (b.fecha_limite || '9') ? -1 : 1; });
      var lineas = activos.slice(0, 6).map(function (c) {
        var e = estadoHoy(c);
        return '<button type="button" class="cj2-linea js-cj-ficha cj2-linea--' + e[1] + '" data-id="' + esc(c.compromiso_id) + '">' +
          '<span class="cj2-linea__cod">' + esc(String(c.codigo).replace(/^CMP-\d{4}-/, '')) + '</span>' +
          '<span class="cj2-linea__txt"><b>' + esc(c.texto) + '</b><small>' + esc(c.responsables.map(function (p) { return p.nombre.split(' ')[0]; }).join(' y ')) + ' · ' + esc(e[0].toLowerCase()) + '</small></span></button>';
      }).join('');
      var hojaVence = hoja({ titulo: 'Vence esta semana', n: activos.length, cuerpo: lineas || '<p class="cj2-calma">Nada vence en los próximos 7 días.</p>',
        cierre: activos.length > 6 ? '<button type="button" class="cj2-enlace js-cj-ir" data-vista="compromisos" data-estado="">Ver los ' + activos.length + ' →</button>' : '' });
      var cerrados = todos.filter(function (c) { return c.fecha_cierre_real && (c.estado === 'cumplido_a_tiempo' || c.estado === 'cumplido_con_atraso'); })
        .sort(function (a, b) { return a.fecha_cierre_real < b.fecha_cierre_real ? 1 : -1; }).slice(0, 3);
      var hojaTimbres = hoja({ titulo: 'Últimos cerrados', cuerpo: cerrados.length ? cerrados.map(function (c) {
        return '<button type="button" class="cj2-timbrado js-cj-ficha" data-id="' + esc(c.compromiso_id) + '">' + timbre(c.estado === 'cumplido_a_tiempo' ? 'Cumplido' : 'Con atraso', diaMes(c.fecha_cierre_real), c.estado === 'cumplido_a_tiempo' ? 'ok' : 'atraso') +
          '<span><b>' + esc(c.texto) + '</b><small>' + esc(c.codigo) + ' · ' + esc(c.responsables.map(function (p) { return p.nombre.split(' ')[0]; }).join(' y ')) + '</small></span></button>';
      }).join('') : '<p class="cj2-calma">Todavía nadie cierra un compromiso con evidencia. Lo cerrado aparece aquí, timbrado.</p>' });

      // Tabla con lengüetas.
      var pest = [
        { id: 'quincena', texto: 'De la quincena', lista: deQ },
        { id: 'vencidos', texto: 'Vencidos', lista: vencidos, rojo: true },
        { id: 'semana', texto: 'Vencen esta semana', lista: semana }
      ];
      var act = pest.filter(function (p) { return p.id === pestTablero_; })[0] || pest[0];
      var tabs = '<nav class="cj2-ptabs" aria-label="Listas de compromisos">' + pest.map(function (p) {
        return '<button type="button" class="cj2-ptab js-cj-ptab' + (p.id === act.id ? ' is-activa' : '') + '" data-id="' + p.id + '"' + (p.id === act.id ? ' aria-current="true"' : '') + '>' + esc(p.texto) +
          '<span class="cj2-ptab__n' + (p.rojo && p.lista.length ? ' is-rojo' : '') + '">' + p.lista.length + '</span></button>';
      }).join('') + '</nav>';
      var orden = act.lista.slice().sort(function (a, b) { return (a.fecha_limite || '9') < (b.fecha_limite || '9') ? -1 : 1; });
      var tabla = '<section class="cj2-hoja cj2-hoja--tabla">' + tabs + (tablaCompromisos(orden, {}) || '<p class="cj2-calma">Nada en esta lista.</p>') + '</section>';

      marco('Hoja ' + periodo_.replace(/-/g, '\u2011'), sub, acciones,
        errores + cifras + '<div class="cj2-tablero">' + hojaJef + '<div class="cj2-lateral">' + hojaVence + hojaTimbres + '</div></div>' + tabla, sufijoQuincena(d.periodo), reglaQuincena(d.periodo, deQ));
      // En pantallas angostas la regla se desplaza: que parta mostrando hoy.
      var regla = document.querySelector('#cj2 .cj2-regla'), hoyEl = regla && regla.querySelector('.is-hoy');
      if (regla && hoyEl && regla.scrollWidth > regla.clientWidth) regla.scrollLeft = Math.max(0, hoyEl.offsetLeft - regla.clientWidth / 2);
    });
  }
  function M7(d) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 7); return x.toISOString().slice(0, 10); }
  function siguienteDia(d) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); }

  // ---------------------------------------------------------------- Detalle de una persona
  function filaCompromisoDetalle(f) {
    var puntaje = f.en_calculo ? '<b>' + f.puntaje + '</b>' : '<span class="sx2-tenue">' + esc(FUERA[f.fuera] || 'Fuera') + '</span>';
    return '<tr class="js-cj-ficha cj2-fila' + (f.estado === 'vencido' ? ' is-vencido' : '') + '" data-id="' + esc(f.compromiso_id || '') + '"><td class="cj2-codigo">' + esc(String(f.compromiso || '').replace(/^CMP-\d{4}-/, '')) + '<span class="cj2-codigo__anio">' + esc(String(f.compromiso || '').slice(0, 8)) + '</span></td>' +
      '<td class="cj2-txt"><b>' + esc(f.texto || '') + '</b>' + (f.aviso ? '<div class="cj2-aviso-fila">' + esc(f.aviso) + '</div>' : '') + (f.motivo ? '<div class="cj2-aviso-fila">' + esc(f.motivo) + '</div>' : '') + '</td>' +
      '<td class="cj2-nowrap">' + esc(fecha(f.fecha_limite)) + (f.reprogramaciones ? ' <span class="sx2-tenue" title="Reprogramaciones aprobadas">↻' + f.reprogramaciones + '</span>' : '') + '</td>' +
      '<td class="cj2-estado">' + estadoSello(f.estado, f.fecha_cierre_real) + '</td><td class="cj2-num cj2-puntaje">' + puntaje + '</td></tr>';
  }
  function pintarDetalle() {
    cargando('Detalle');
    var t = turno_;
    api('cmpDetalleJefatura', { persona_email: detalle_, periodo_id: periodo_ }).then(function (r) {
      if (t !== turno_ || !detalle_) return;
      var volver = U.boton({ texto: 'Volver al tablero', icono: 'izquierda', variante: 'secundario', clase: 'js-cj-volver' }) + U.boton({ texto: 'Imprimir', icono: 'imprimir', variante: 'secundario', clase: 'js-cj-imprimir' });
      if (!r || !r.ok) { marco('Detalle', '', volver, U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data;
      var comps = d.componentes.map(function (c, i) {
        var sinDato = c.pct === null || c.pct === undefined;
        return '<div class="cj2-comp"><div class="cj2-comp__cab"><span>' + esc(COMPONENTE[c.clave]) + '</span><b>' + pct(c.pct) + '</b></div>' +
          (sinDato ? '<span class="sx2-tenue cj2-comp__peso">Sin datos: su peso se reparte entre los demás</span>' : '<span class="cj2-jef__barra cj2-comp__barra" aria-hidden="true"><i style="width:' + Math.max(2, Math.min(100, c.pct)) + '%"></i></span>' +
          '<span class="sx2-tenue cj2-comp__peso">Peso ' + Math.round(c.peso * 100) + ' %' + (c.peso_aplicado !== null && Math.abs(c.peso_aplicado - c.peso) > 0.001 ? ' → aplicado ' + Math.round(c.peso_aplicado * 100) + ' %' : '') + '</span>') + '</div>';
      }).join('');
      var cu = d.cuadratura;
      var cuadra = cu ? '<p>' + (cu.cuadra ? '<b>Cierre</b> · ' : '<b class="cj2-rojo">No cuadra</b> · ') + plural(cu.total, 'compromiso', 'compromisos') + ' de la quincena = ' +
        cu.en_calculo + ' en el cálculo + ' + cu.fuera_del_calculo + ' fuera' + (cu.fuera_del_calculo ? ' (' + Object.keys(cu.fuera_por_motivo || {}).filter(function (k) { return cu.fuera_por_motivo[k]; }).map(function (k) { return (FUERA[k] || k).toLowerCase() + ' ' + cu.fuera_por_motivo[k]; }).join(', ') + ')' : '') + '.</p>' : '';
      var tabla = d.compromisos.length ? '<div class="cj2-tabla-env"><table class="cj2-tabla cj2-folios"><thead><tr><th>Código</th><th>Compromiso</th><th>Fecha</th><th>Estado</th><th class="cj2-num">Puntaje</th></tr></thead><tbody>' +
        d.compromisos.map(filaCompromisoDetalle).join('') + '</tbody></table></div>' : U.vacio({ icono: 'check', titulo: 'Sin compromisos en esta quincena' });
      var equipo = d.equipo.length ? '<ul class="cj2-lista">' + d.equipo.map(function (e) {
        return '<li><span>' + esc(e.nombre) + '</span><b>' + (e.sin_datos ? '<span class="sx2-tenue">sin datos</span>' : pct(e.pct_persona)) + '</b></li>';
      }).join('') + '</ul>' : '<p class="sx2-tenue">Sin equipo directo con medición en esta quincena.</p>';
      var funciones = d.funciones.length ? '<ul class="cj2-lista">' + d.funciones.map(function (f) {
        return '<li><span>' + esc(f.nombre || f.funcion) + (f.evalua === false ? ' <span class="sx2-tenue">(' + esc(f.motivo || 'no se evalúa') + ')</span>' : '') + '</span><b>' + (f.evalua === false ? '—' : pct(f.logro)) + (f.meta ? ' <span class="sx2-tenue">' + f.realizado + '/' + f.meta + '</span>' : '') + '</b></li>';
      }).join('') + '</ul>' : '<p class="sx2-tenue">Las funciones del cargo se cargan en la etapa 2, cuando el Director apruebe el catálogo.</p>';
      var bloqueos = d.bloqueos.length ? '<ul class="cj2-lista">' + d.bloqueos.map(function (b) {
        return '<li><span><b>' + esc(b.codigo) + '</b> ' + esc(b.texto) + '<br><span class="sx2-tenue">' + esc(b.responsable) + ' bloqueado por ' + esc(b.bloqueado_por) + ': ' + esc(b.motivo) + '</span></span>' + U.badge(b.estado === 'VALIDADO' ? 'Validado' : b.estado === 'PENDIENTE' ? 'Por validar' : 'Rechazado', b.estado === 'VALIDADO' ? 'info' : b.estado === 'PENDIENTE' ? 'alerta' : 'neutro') + '</li>';
      }).join('') + '</ul>' : '';
      var sub = esc((d.persona.cargo || '') + (d.persona.area ? ' · ' + d.persona.area : '')) + ' · Quincena del ' + esc(nombreQuincena(d.periodo)) + (d.provisional ? ' · <b>Provisional</b>' : ' · Cerrada');
      var sem = d.sin_medicion ? 'sin_medicion' : d.semaforo;
      marco(d.persona.nombre, sub, volver,
        '<section class="cj2-hoja cj2-ficha-jef cj2-jef--' + sem + '"><div class="cj2-ficha-jef__total"><span class="cj2-ficha-jef__pct">' + (d.sin_medicion ? '—' : Math.round(d.pct_total_mostrado) + '<small>%</small>') + '</span>' +
          '<span class="cj2-ficha-jef__est">' + esc(PALABRA[sem]) + '</span></div><div class="cj2-comps">' + comps + '</div></section>' +
        hoja({ titulo: 'Compromisos de la quincena', sub: 'Primero lo que falló.', cuerpo: tabla, cierre: cuadra }) +
        '<div class="cj2-dos">' + hoja({ titulo: 'Funciones del cargo', cuerpo: funciones }) + hoja({ titulo: 'Equipo directo', cuerpo: equipo }) + '</div>' +
        (bloqueos ? hoja({ titulo: 'Bloqueos', cuerpo: bloqueos }) : ''));
    });
  }

  // ---------------------------------------------------------------- filas de compromisos
  function grupo(titulo, lista, tono, opciones, vacioTxt) {
    if (!lista.length && !vacioTxt) return '';
    return hoja({ clase: 'cj2-hoja--tabla cj2-grupo--' + (tono || 'neutro'), titulo: titulo, n: lista.length, cuerpo: lista.length ? tablaCompromisos(lista, opciones) : '<p class="cj2-calma">' + esc(vacioTxt) + '</p>' });
  }

  // ---------------------------------------------------------------- Mis compromisos
  function pintarMios() {
    cargando('Mis compromisos');
    var t = turno_;
    api('cmpMisCompromisos', {}).then(function (r) {
      if (t !== turno_ || vista_ !== 'mios' || detalle_) return;
      if (!r || !r.ok) { marco('Mis compromisos', '', '', U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data;
      var op = { propio: true, sinResponsable: true };
      var abiertos = d.vencidos.length + d.esta_semana.length + d.proximas.length + d.mas_adelante.length;
      var kpis = resumen([
        { titulo: 'Vencidos', valor: d.vencidos.length, tono: d.vencidos.length ? 'critico' : 'base', pie: d.vencidos.length ? 'Ciérralos con evidencia' : 'Nada vencido' },
        { titulo: 'Vencen esta semana', valor: d.esta_semana.length, tono: d.esta_semana.length ? 'activo' : 'base', pie: 'Hasta el domingo' },
        { titulo: 'Abiertos', valor: abiertos, pie: plural(d.proximas.length, 'en las próximas 3 semanas', 'en las próximas 3 semanas') },
        { titulo: 'Cerrados', valor: d.cerrados_recientes.length, tono: d.cerrados_recientes.length ? 'ok' : 'base', pie: 'Últimos 15 días' }
      ]);
      var cuerpo = kpis +
        (abiertos ? '' : U.vacio({ icono: 'check', titulo: 'Nada pendiente', texto: 'No tienes compromisos abiertos.' })) +
        grupo('Vencidos', d.vencidos, 'critico', op) +
        grupo('Esta semana', d.esta_semana, 'activo', op) +
        grupo('Próximas tres semanas', d.proximas, 'info', op) +
        grupo('Más adelante', d.mas_adelante, 'neutro', op) +
        grupo('En borrador (aún no cuentan)', d.borradores, 'neutro', { sinResponsable: true }) +
        grupo('Cerrados en los últimos 15 días', d.cerrados_recientes, 'ok', { sinResponsable: true });
      marco('Mis compromisos', 'Para cerrar uno adjunta la evidencia: un enlace o un comentario verificable. La fecha de cierre la pone SIGSO.', '', cuerpo);
    });
  }

  // ---------------------------------------------------------------- Compromisos (lista con conteo cuadrado)
  function pintarCompromisos() {
    var titulo = verTablero() ? 'Compromisos' : 'Compromisos que veo';
    cargando(titulo);
    var t = turno_;
    api('cmpListarCompromisos', { persona: filtro_.persona, texto: filtro_.texto, estado: filtro_.estado }).then(function (r) {
      if (t !== turno_ || vista_ !== 'compromisos' || detalle_) return;
      if (!r || !r.ok) { marco(titulo, '', '', U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data, cu = d.cuadratura, por = cu.por_estado || {};
      var chips = '<div class="cj2-chips">' + U.chip({ texto: 'Todos', n: cu.total, activo: !filtro_.estado, clase: 'js-cj-filtro', datos: { estado: '' } }) +
        ORDEN_ESTADOS.map(function (e) { return U.chip({ texto: ESTADO[e][0], n: por[e] || 0, tono: ESTADO[e][1], activo: filtro_.estado === e, clase: 'js-cj-filtro', datos: { estado: e } }); }).join('') +
        U.chip({ texto: 'Borradores', n: cu.borradores_fuera_del_total, activo: filtro_.estado === 'borrador', clase: 'js-cj-filtro', datos: { estado: 'borrador' } }) + '</div>';
      var cuadre = '<p class="cj2-nota">' + (cu.cuadra ? U.ico('check', 14) + ' Cuadra: ' : U.ico('alerta', 14) + ' No cuadra: ') +
        ORDEN_ESTADOS.map(function (e) { return (por[e] || 0); }).join(' + ') + ' = ' + cu.total + ' publicados' + (cu.borradores_fuera_del_total ? ' · ' + plural(cu.borradores_fuera_del_total, 'borrador', 'borradores') + ' fuera del total' : '') + '.</p>';
      var filtros = '<div class="cj2-filtros">' +
        (gestiona() || roles().jefatura ? '<select class="sx2-input js-cj-persona" aria-label="Persona">' + opcionesPersonas(filtro_.persona, false, 'Todas las personas') + '</select>' : '') +
        '<input class="sx2-input js-cj-buscar" type="search" placeholder="Buscar por código o texto" value="' + esc(filtro_.texto) + '"></div>';
      var lista = d.compromisos.length ? '<div class="cj2-tabla-card">' + tablaCompromisos(d.compromisos, {}) + '</div>' :
        U.vacio({ icono: 'lista', titulo: 'Sin compromisos', texto: filtro_.estado || filtro_.persona || filtro_.texto ? 'Nada con este filtro.' : (roles().admin ? 'Regístralos con «Nuevo compromiso» o cárgalos en Ajustes › Carga inicial.' : '') });
      var acciones = roles().admin ? U.boton({ texto: 'Nuevo compromiso', icono: 'nueva', variante: 'primario', clase: 'js-cj-nuevo' }) : '';
      marco(titulo, 'Un compromiso existe una sola vez: si es de dos personas, cuenta para cada una pero se cierra una vez.', acciones, filtros + chips + cuadre + lista);
    });
  }

  // ---------------------------------------------------------------- Por resolver
  function pintarResolver() {
    cargando('Por resolver');
    var t = turno_;
    api('cmpListarCompromisos', {}).then(function (r) {
      if (t !== turno_ || vista_ !== 'resolver' || detalle_) return;
      if (!r || !r.ok) { marco('Por resolver', '', '', U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var reprogs = [], bloqueos = [], borradores = [];
      r.data.compromisos.forEach(function (c) {
        c.reprogramaciones.filter(function (x) { return x.estado === 'PENDIENTE'; }).forEach(function (x) { reprogs.push({ c: c, x: x }); });
        c.bloqueos.filter(function (b) { return b.estado === 'PENDIENTE'; }).forEach(function (b) { bloqueos.push({ c: c, b: b }); });
        if (c.estado === 'borrador') borradores.push(c);
      });
      function caja(c, cuerpo, botones) {
        return '<tr class="cj2-fila js-cj-ficha" data-id="' + esc(c.compromiso_id) + '"><td class="cj2-codigo">' + esc(String(c.codigo || '').replace(/^CMP-\d{4}-/, '')) + '<span class="cj2-codigo__anio">' + esc(String(c.codigo || '').slice(0, 8)) + '</span></td>' +
          '<td class="cj2-txt"><b>' + esc(c.texto) + '</b><span class="cj2-ruta">' + c.responsables.map(function (x) { return esc(x.nombre); }).join(' y ') + '</span></td>' +
          '<td class="cj2-pedido">' + cuerpo + '</td><td class="cj2-acc"><span class="cj2-acc-grupo">' + botones + '</span></td></tr>';
      }
      function tablaPedidos(filas) { return '<div class="cj2-tabla-env"><table class="cj2-tabla cj2-folios"><thead><tr><th>Código</th><th>Compromiso</th><th>Pedido</th><th class="cj2-num"><span class="cj2-sr">Acción</span></th></tr></thead><tbody>' + filas + '</tbody></table></div>'; }
      var htmlR = reprogs.map(function (p) {
        return caja(p.c, '<span>Pide pasar del <b>' + esc(fecha(p.x.fecha_anterior)) + '</b> al <b>' + esc(fecha(p.x.fecha_nueva)) + '</b> (n.º ' + p.x.numero + '): ' + esc(p.x.motivo) + '</span>',
          U.boton({ texto: 'Aprobar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-rep-ok', datos: { id: p.x.reprogramacion_id } }) +
          U.boton({ texto: 'Rechazar', variante: 'fantasma', sm: true, clase: 'js-cj-rep-no', datos: { id: p.x.reprogramacion_id } }));
      }).join('');
      var htmlB = bloqueos.map(function (p) {
        return caja(p.c, '<span>' + esc(nombreDe(p.b.responsable_email)) + ' dice que depende de <b>' + esc(p.b.bloqueado_por) + '</b>: ' + esc(p.b.motivo) + '</span>',
          U.boton({ texto: 'Validar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-blq-ok', datos: { id: p.b.bloqueo_id } }) +
          U.boton({ texto: 'Rechazar', variante: 'fantasma', sm: true, clase: 'js-cj-blq-no', datos: { id: p.b.bloqueo_id } }));
      }).join('');
      var cuerpo = (reprogs.length + bloqueos.length === 0 ? U.vacio({ icono: 'check', titulo: 'Nada esperando', texto: 'No hay reprogramaciones ni bloqueos por resolver.' }) : '') +
        (reprogs.length ? hoja({ clase: 'cj2-hoja--tabla', titulo: 'Reprogramaciones', n: reprogs.length, cuerpo: tablaPedidos(htmlR) }) : '') +
        (bloqueos.length ? hoja({ clase: 'cj2-hoja--tabla', titulo: 'Bloqueos («bloqueado por»)', n: bloqueos.length, cuerpo: tablaPedidos(htmlB) }) : '') +
        grupo('Borradores: les falta fecha o cuenta para publicarse', borradores, 'neutro', {});
      marco('Por resolver', 'Nadie aprueba lo propio: lo de una jefatura o del administrador lo resuelve el Director.', '', cuerpo);
    });
  }

  // ---------------------------------------------------------------- Ajustes
  function pintarAjustes() {
    cargando('Ajustes');
    var t = turno_;
    api('cmpGetConfig', {}).then(function (r) {
      if (t !== turno_ || vista_ !== 'ajustes' || detalle_) return;
      var cfg = r && r.ok ? r.data : null;
      var a = ini_;
      var admins = (a.administradores || []).map(esc).join(', ') || '<span class="sx2-tenue">nadie todavía</span>';
      var quien = '<dl class="cj2-dl"><dt>Director</dt><dd>' + (a.director_email ? esc(nombreDe(a.director_email)) + ' <span class="sx2-tenue">' + esc(a.director_email) + '</span>' : '<span class="sx2-tenue">sin definir</span>') + '</dd>' +
        '<dt>Administradores</dt><dd>' + admins + '</dd></dl>' + U.boton({ texto: 'Cambiar', icono: 'editar', variante: 'secundario', sm: true, clase: 'js-cj-ajustes' });
      var filas = personas().map(function (p) {
        return '<tr><td><b>' + esc(p.nombre) + '</b><div class="sx2-tenue">' + esc(p.email) + '</div></td><td>' + esc(p.cargo || '') + '<div class="sx2-tenue">' + esc(p.area || '') + '</div></td>' +
          '<td>' + (p.email === ini_.director_email ? U.badge('Director', 'hito') : p.es_jefatura ? U.badge('Jefatura', 'primario') : U.badge('Integrante', 'neutro')) + ((ini_.administradores || []).indexOf(p.email) !== -1 ? ' ' + U.badge('Administrador', 'info') : '') + '</td>' +
          '<td>' + (p.tiene_cuenta ? U.badge('Con cuenta', 'ok') : U.badge('Sin cuenta', 'alerta')) + '</td>' +
          '<td>' + (p.jefatura_email ? esc(nombreDe(p.jefatura_email)) : '<span class="sx2-tenue">—</span>') + '</td>' +
          '<td>' + (roles().admin ? U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar', variante: 'fantasma', sm: true, clase: 'js-cj-persona-ed', datos: { email: p.email } }) : '') + '</td></tr>';
      }).join('');
      var tablaPersonas = personas().length ? '<div class="cj2-tabla-env"><table class="cj2-tabla cj2-folios"><thead><tr><th>Persona</th><th>Cargo</th><th>Rol</th><th>Cuenta</th><th>Su jefatura (organigrama)</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' :
        '<p class="sx2-tenue">Todavía no hay nadie en el módulo.</p>';
      var v = cfg && cfg.valores;
      var params = v ? '<dl class="cj2-dl">' +
        '<dt>Pesos</dt><dd>Compromisos ' + Math.round(v.pesos.compromisos * 100) + ' % · Funciones ' + Math.round(v.pesos.funciones * 100) + ' % · Equipo ' + Math.round(v.pesos.equipo * 100) + ' %</dd>' +
        '<dt>Puntajes</dt><dd>A tiempo ' + v.puntajes.cumplido_a_tiempo + ' · Con atraso ' + v.puntajes.cumplido_con_atraso + ' · Vencido ' + v.puntajes.vencido + '</dd>' +
        '<dt>Semáforo</dt><dd>Verde desde ' + v.semaforo.verde_desde + ' %, amarillo desde ' + v.semaforo.amarillo_desde + ' % (sobre el ' + (v.semaforo.base === 'mostrado' ? 'número que se ve' : 'valor con decimales') + ')</dd>' +
        '<dt>Reprogramaciones sin castigo</dt><dd>' + v.max_reprogramaciones_sin_castigo + '</dd>' +
        '<dt>Máximo de responsables principales</dt><dd>' + v.max_responsables_principales + '</dd>' +
        '<dt>Bloqueo por alguien del propio equipo</dt><dd>' + (v.bloqueo_propio_equipo === 'no_validar' ? 'Sigue contando para la jefatura' : 'Se puede validar') + '</dd>' +
        '<dt>Promedio trimestral</dt><dd>' + (v.promedio_trimestral === 'ponderado' ? 'Ponderado por cantidad' : 'Simple') + '</dd></dl>' +
        ((cfg.versiones || []).length ? '<p class="cj2-nota">' + cfg.versiones.map(function (x) { return esc(x.vigente_desde) + ': ' + (x.aprobado_por_director ? 'aprobada' : 'esperando al Director') + (x.nota ? ' — ' + esc(x.nota) : ''); }).join('<br>') + '</p>' : '<p class="cj2-nota">' + U.ico('info', 14) + ' Son los del SPEC 1.0. Un cambio rige desde la quincena siguiente y solo con la aprobación del Director.</p>') : '';
      var cuerpo = '<div class="cj2-dos">' + hoja({ titulo: 'Quién decide', cuerpo: quien }) +
        hoja({ titulo: 'Parámetros del cálculo', sub: 'quincena ' + (cfg ? cfg.periodo_id : ''), cuerpo: params }) + '</div>' +
        hoja({ titulo: 'Personas del módulo', sub: 'el equipo sale del organigrama de SIGSO', cuerpo: tablaPersonas + (roles().admin ? '<div class="cj2-pie-card">' + U.boton({ texto: 'Agregar persona', icono: 'mas', variante: 'secundario', sm: true, clase: 'js-cj-persona-nueva' }) + '</div>' : '') }) +
        (roles().admin ? hoja({ titulo: 'Carga inicial de compromisos', cuerpo: '<p class="cj2-nota">Sube el archivo <b>compromisos_abiertos.json</b> del paquete y asigna el correo de cada persona (P01, P02…). Primero se simula: no se guarda nada hasta que confirmes. Cargarlo de nuevo no duplica.</p>' +
          U.boton({ texto: 'Cargar compromisos', icono: 'subir', variante: 'primario', sm: true, clase: 'js-cj-importar' }) }) : '') +
        (roles().admin ? hoja({ titulo: 'Cierre de quincena', cuerpo: '<p class="cj2-nota">SIGSO congela sola la quincena anterior el día 1 y 16 a las 09:00, si cuadra. Si quieres hacerlo antes (después del corte), usa este botón.</p>' +
          U.boton({ texto: 'Cerrar la quincena ' + idQuincena(ini_.quincena.id, -1), icono: 'candado', variante: 'secundario', sm: true, clase: 'js-cj-cerrar-q', datos: { id: idQuincena(ini_.quincena.id, -1) } }) }) : '');
      marco('Ajustes', '', '', cuerpo);
    });
  }

  // ---------------------------------------------------------------- Ficha del compromiso (drawer)
  var drawer_ = null;
  function abrirFicha(id) {
    if (!id) return;
    drawer_ = U.drawer({ titulo: 'Compromiso', cuerpo: U.esqueleto('tabla', 6) });
    api('cmpGetCompromiso', { compromiso_id: id }).then(function (r) {
      if (!drawer_) return;
      if (!r || !r.ok) { drawer_.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir', texto: (r && r.message) || '' })); return; }
      var c = r.data, p = c.puede || {};
      var abierto = c.estado === 'pendiente' || c.estado === 'en_curso' || c.estado === 'vencido';
      var cerrado = c.estado === 'cumplido_a_tiempo' || c.estado === 'cumplido_con_atraso';
      var acc = [];
      if (abierto && p.cerrar) acc.push(U.boton({ texto: 'Cerrar con evidencia', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-cerrar', datos: { id: c.compromiso_id } }));
      if (abierto && p.avanzar) acc.push(U.boton({ texto: 'Registrar avance', variante: 'secundario', sm: true, clase: 'js-cj-avance', datos: { id: c.compromiso_id } }));
      if (abierto && p.reprogramar && !c.reprogramacion_pendiente) acc.push(U.boton({ texto: 'Pedir reprogramación', variante: 'secundario', sm: true, clase: 'js-cj-reprog', datos: { id: c.compromiso_id } }));
      if (abierto && p.bloquear) acc.push(U.boton({ texto: 'Bloqueado por…', icono: 'candado', variante: 'secundario', sm: true, clase: 'js-cj-bloq', datos: { id: c.compromiso_id } }));
      if (p.editar && c.estado !== 'anulado') acc.push(U.boton({ texto: 'Editar', icono: 'editar', variante: 'fantasma', sm: true, clase: 'js-cj-editar', datos: { id: c.compromiso_id } }));
      if (cerrado && p.aprobar) acc.push(U.boton({ texto: 'Objetar evidencia', variante: 'fantasma', sm: true, clase: 'js-cj-objetar', datos: { id: c.compromiso_id } }));
      if (!cerrado && c.estado !== 'anulado' && (p.aprobar || (c.estado === 'borrador' && p.editar))) acc.push(U.boton({ texto: c.estado === 'borrador' ? 'Descartar borrador' : 'Anular', icono: 'basura', variante: 'fantasma', sm: true, clase: 'js-cj-anular', datos: { id: c.compromiso_id } }));
      var resp = c.responsables.map(function (x) { return esc(x.nombre) + (x.con_cuenta ? '' : ' <span class="sx2-tenue">(sin cuenta)</span>'); }).join(' y ');
      var hist = [];
      c.reprogramaciones.forEach(function (x) {
        hist.push('<li><b>Reprogramación n.º ' + x.numero + '</b> ' + U.badge(x.estado === 'APROBADA' ? 'Aprobada' : x.estado === 'PENDIENTE' ? 'Por aprobar' : 'Rechazada', x.estado === 'APROBADA' ? 'ok' : x.estado === 'PENDIENTE' ? 'alerta' : 'neutro') +
          '<br><span class="sx2-tenue">' + esc(fecha(x.fecha_anterior)) + ' → ' + esc(fecha(x.fecha_nueva)) + ' · ' + esc(x.motivo) + '</span></li>');
      });
      c.bloqueos.forEach(function (b) {
        hist.push('<li><b>Bloqueado por ' + esc(b.bloqueado_por) + '</b> ' + U.badge(b.estado === 'VALIDADO' ? 'Validado' : b.estado === 'PENDIENTE' ? 'Por validar' : 'Rechazado', b.estado === 'VALIDADO' ? 'info' : b.estado === 'PENDIENTE' ? 'alerta' : 'neutro') + '<br><span class="sx2-tenue">' + esc(b.motivo) + '</span></li>');
      });
      (c.evidencias || []).forEach(function (e) {
        var cont = /^https?:\/\//i.test(e.contenido) ? '<a href="' + esc(e.contenido) + '" target="_blank" rel="noopener">' + esc(e.contenido) + '</a>' : esc(e.contenido);
        hist.push('<li><b>' + (e.es_cierre ? 'Evidencia de cierre' : 'Avance') + '</b> <span class="sx2-tenue">' + esc(instante(e.subido_en)) + ' · ' + esc(nombreDe(e.subido_por)) + '</span><br>' + cont +
          (e.objetada_en ? '<br>' + U.badge('Objetada: ' + e.objecion_motivo, 'critico') : '') + '</li>');
      });
      var bit = (c.bitacora || []).length ? '<details class="cj2-bitacora"><summary>Bitácora (' + c.bitacora.length + ')</summary><ul>' + c.bitacora.map(function (b) {
        return '<li><span class="sx2-tenue">' + esc(instante(b.en)) + ' · ' + esc(b.por === 'sistema' ? 'SIGSO' : nombreDe(b.por)) + '</span> ' + esc(b.accion) + (b.antes || b.despues ? ': ' + esc(String(b.antes || '—')) + ' → ' + esc(String(b.despues || '—')) : '') + '</li>';
      }).join('') + '</ul></details>' : '';
      drawer_.el.querySelector('.sx2-drawer__titulo').textContent = c.codigo;
      drawer_.cuerpo('<div class="cj2-ficha">' +
        '<div class="cj2-ficha__estado">' + estadoBadge(c.estado) + (c.quincena ? '<span class="sx2-tenue">Cuenta en la quincena ' + esc(c.quincena) + '</span>' : '') + '</div>' +
        (c.motivo_estado ? '<p class="cj2-nota">' + U.ico('info', 14) + ' ' + esc(c.motivo_estado) + '</p>' : '') +
        '<h3 class="cj2-ficha__texto">' + esc(c.texto) + '</h3>' + (c.detalle ? '<p class="cj2-ficha__detalle">' + esc(c.detalle) + '</p>' : '') +
        '<dl class="cj2-dl"><dt>Responsable' + (c.responsables.length > 1 ? 's' : '') + '</dt><dd>' + resp + '</dd>' +
        (c.apoyos.length ? '<dt>Apoyo</dt><dd>' + c.apoyos.map(function (a) { return esc(a.nombre); }).join(', ') + ' <span class="sx2-tenue">(no se mide)</span></dd>' : '') +
        '<dt>Fecha límite</dt><dd>' + esc(c.fecha_limite ? fechaLarga(c.fecha_limite) : 'sin fecha') + (c.fecha_limite_original ? ' <span class="sx2-tenue">(original ' + esc(fechaLarga(c.fecha_limite_original)) + ')</span>' : '') + (c.plazo_texto ? ' <span class="sx2-tenue">· «' + esc(c.plazo_texto) + '»</span>' : '') + '</dd>' +
        (c.fecha_cierre_real ? '<dt>Cerrado</dt><dd>' + esc(fechaLarga(c.fecha_cierre_real)) + '</dd>' : '') +
        (c.origen_ref ? '<dt>Origen</dt><dd>' + esc(c.origen_ref) + '</dd>' : '') +
        (c.anulado_motivo ? '<dt>Anulado</dt><dd>' + esc(c.anulado_motivo) + '</dd>' : '') + '</dl>' +
        (acc.length ? '<div class="cj2-ficha__acc">' + acc.join('') + '</div>' : '') +
        (hist.length ? '<h4 class="cj2-ficha__sub">Historia</h4><ul class="cj2-hist">' + hist.join('') + '</ul>' : '') + bit + '</div>');
    });
  }
  function recargarTodo() {
    if (drawer_) { drawer_.cerrar(true); drawer_ = null; }
    return api('cmpInicio', {}).then(function (r) { if (r && r.ok) ini_ = r.data; pintar(); });
  }

  // ---------------------------------------------------------------- formularios
  function formAccion(titulo, campos, accion, armar, textoOk, botonTxt) {
    U.formulario({
      titulo: titulo, campos: campos, boton: botonTxt || 'Guardar',
      preparar: function (d) { return armar(d); },
      enviar: function (datos) { return api(accion, datos); },
      aviso: textoOk, listo: recargarTodo
    });
  }
  function textarea(nombre, ph, req) { return '<textarea class="sx2-input" name="' + nombre + '" rows="3" placeholder="' + esc(ph || '') + '"' + (req ? ' required' : '') + '></textarea>'; }
  function hoyIso() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }); }

  function formNuevo(previo) {
    var p = previo || {};
    U.formulario({
      titulo: 'Nuevo compromiso', ancho: true, boton: 'Registrar',
      campos: U.campo('Compromiso', '<input class="sx2-input" name="texto" maxlength="400" required placeholder="Verbo + resultado verificable: «Enviar la matriz firmada al Director»" value="' + esc(p.texto || '') + '">') +
        U.campo('Detalle (opcional)', textarea('detalle', 'Contexto, alcance, a quién se entrega…')) +
        '<div class="cj2-form-fila">' + U.campo('Responsable principal', '<select class="sx2-input" name="r1" required>' + opcionesPersonas(p.r1, false, 'Elige…') + '</select>') +
        U.campo('Segundo responsable (opcional)', '<select class="sx2-input" name="r2">' + opcionesPersonas(p.r2, false, '— ninguno —') + '</select>', 'Máximo 2. Si es para más personas, crea uno por persona.') + '</div>' +
        '<div class="cj2-form-fila">' + U.campo('Fecha límite', '<input class="sx2-input" type="date" name="fecha_limite" min="' + hoyIso() + '" value="' + esc(p.fecha_limite || '') + '">') +
        U.campo('O el plazo como se dijo', '<input class="sx2-input" name="plazo_texto" placeholder="«Semana del 21-12», «Fin de mes», «Marzo 2027»" value="' + esc(p.plazo_texto || '') + '">', 'Sin fecha queda en borrador. «Lo antes posible» no se acepta.') + '</div>' +
        U.campo('Apoyo (opcional, no se mide)', '<input class="sx2-input" name="apoyos" placeholder="Correos o nombres separados por coma" value="' + esc(p.apoyos || '') + '">') +
        U.campo('Origen (opcional)', '<input class="sx2-input" name="origen_ref" placeholder="Reunión Director–Luis 14-12" value="' + esc(p.origen_ref || '') + '">'),
      preparar: function (d) {
        if (d.r2 && d.r2 === d.r1) return 'Los dos responsables son la misma persona.';
        if (!d.fecha_limite && !d.plazo_texto) return 'Indica la fecha límite o el plazo (sin fecha quedaría en borrador: escribe «por definir» si es así).';
        return { texto: d.texto, detalle: d.detalle, responsables: [d.r1, d.r2].filter(Boolean), fecha_limite: d.fecha_limite, plazo_texto: d.fecha_limite ? '' : d.plazo_texto,
          apoyos: d.apoyos ? d.apoyos.split(',').map(function (x) { return x.trim(); }).filter(Boolean) : [], origen_ref: d.origen_ref, _previo: d };
      },
      enviar: function (datos) {
        var previo = datos._previo; delete datos._previo;
        return api('cmpCrearCompromiso', datos).then(function (r) {
          if (r && !r.ok && r.codigo === 'POSIBLE_DUPLICADO') {
            return U.confirmar({ titulo: '¿Ya existe?', texto: r.message + ' ¿Lo registro igual?', boton: 'Registrar igual' }).then(function (si) {
              if (!si) return { ok: false, message: 'No se registró: revisa el compromiso que ya existe.' };
              datos.confirmar_duplicado = true;
              return api('cmpCrearCompromiso', datos);
            });
          }
          return r;
        });
      },
      aviso: function (r) { var d = r.data || {}; return d.codigo + (d.estado === 'borrador' ? ' quedó en borrador: ' + (d.avisos || []).join(' ') : ' registrado.'); },
      listo: recargarTodo
    });
  }
  function formEditar(id) {
    api('cmpGetCompromiso', { compromiso_id: id }).then(function (r) {
      if (!r || !r.ok) return respuestaError(r);
      var c = r.data;
      var sinFecha = !c.fecha_limite;
      U.formulario({
        titulo: 'Editar ' + c.codigo, ancho: true,
        campos: U.campo('Compromiso', '<input class="sx2-input" name="texto" maxlength="400" value="' + esc(c.texto) + '">') +
          U.campo('Detalle', '<textarea class="sx2-input" name="detalle" rows="3">' + esc(c.detalle) + '</textarea>') +
          '<div class="cj2-form-fila">' + U.campo('Responsable principal', '<select class="sx2-input" name="r1">' + opcionesPersonas(c.responsables[0] && c.responsables[0].email, false) + '</select>') +
          U.campo('Segundo responsable', '<select class="sx2-input" name="r2">' + opcionesPersonas(c.responsables[1] && c.responsables[1].email, false, '— ninguno —') + '</select>') + '</div>' +
          U.campo('Motivo del cambio de responsable', '<input class="sx2-input" name="motivo" placeholder="Solo si cambias a quién le toca (es una delegación)">') +
          (sinFecha ? U.campo('Fecha límite', '<input class="sx2-input" type="date" name="fecha_limite" min="' + hoyIso() + '">', 'Al ponerle fecha se publica.') :
            '<p class="cj2-nota">' + U.ico('info', 14) + ' La fecha de un compromiso publicado cambia solo con una reprogramación aprobada (regla 6).</p>'),
        preparar: function (d) {
          var out = { compromiso_id: c.compromiso_id, texto: d.texto, detalle: d.detalle };
          var nuevos = [d.r1, d.r2].filter(Boolean);
          var antes = c.responsables.map(function (x) { return x.email; });
          if (nuevos.join(',') !== antes.join(',')) { out.responsables = nuevos; out.motivo = d.motivo; }
          if (sinFecha && d.fecha_limite) out.fecha_limite = d.fecha_limite;
          return out;
        },
        enviar: function (d) { return api('cmpActualizarCompromiso', d); },
        aviso: 'Compromiso actualizado.', listo: recargarTodo
      });
    });
  }
  function formCerrar(id) {
    formAccion('Cerrar con evidencia',
      '<p class="cj2-nota">' + U.ico('info', 14) + ' La fecha de cierre la pone SIGSO (hoy). Si la evidencia no sirve, el administrador o el Director pueden objetarla y el compromiso se reabre.</p>' +
      U.campo('Tipo de evidencia', '<select class="sx2-input" name="tipo"><option value="enlace">Enlace (documento, carpeta, correo)</option><option value="comentario">Comentario verificable</option></select>') +
      U.campo('Evidencia', textarea('contenido', 'https://… o qué se entregó, a quién y dónde se puede ver', true)),
      'cmpCerrarCompromiso', function (d) {
        if (d.tipo === 'enlace' && !/^https?:\/\//i.test(d.contenido)) return 'Pega un enlace que empiece con https://, o elige «Comentario verificable».';
        return { compromiso_id: id, evidencia: { tipo: d.tipo, contenido: d.contenido } };
      }, function (r) { var e = r.data && r.data.estado; return e === 'cumplido_a_tiempo' ? 'Cerrado a tiempo.' : 'Cerrado con atraso.'; }, 'Cerrar compromiso');
  }
  function formAvance(id) {
    formAccion('Registrar avance', U.campo('¿Qué avanzaste?', textarea('comentario', 'Lo hecho hasta hoy', true)), 'cmpRegistrarAvance',
      function (d) { return { compromiso_id: id, comentario: d.comentario }; }, 'Avance registrado: queda «En curso».');
  }
  function formReprog(id) {
    formAccion('Pedir reprogramación',
      '<p class="cj2-nota">' + U.ico('info', 14) + ' La aprueba el administrador (o el Director, si es de una jefatura). La primera no castiga; desde la segunda, al cerrarse cuenta «con atraso».</p>' +
      U.campo('Fecha nueva', '<input class="sx2-input" type="date" name="fecha_nueva" min="' + hoyIso() + '" required>') +
      U.campo('Motivo', textarea('motivo', 'Por qué no se alcanza la fecha', true)),
      'cmpSolicitarReprogramacion', function (d) { return { compromiso_id: id, fecha_nueva: d.fecha_nueva, motivo: d.motivo }; },
      function (r) { return (r.data && r.data.aviso) || 'Reprogramación pedida: queda esperando aprobación.'; }, 'Pedir');
  }
  function formBloqueo(id) {
    formAccion('Bloqueado por…',
      '<p class="cj2-nota">' + U.ico('info', 14) + ' Si se valida, este compromiso sale de tu cálculo y se crea uno para la persona de la que dependes, que sí le cuenta.</p>' +
      U.campo('Depende de', '<select class="sx2-input" name="quien" required>' + opcionesPersonas('', true, 'Elige…') + '</select>') +
      U.campo('Qué te falta de esa persona', textarea('motivo', '', true)),
      'cmpMarcarBloqueado', function (d) { return { compromiso_id: id, bloqueado_por_email: d.quien, motivo: d.motivo }; }, 'Bloqueo marcado: queda esperando validación.', 'Marcar');
  }
  function formMotivo(titulo, ayuda, accion, armar, ok, boton) {
    formAccion(titulo, (ayuda ? '<p class="cj2-nota">' + U.ico('info', 14) + ' ' + esc(ayuda) + '</p>' : '') + U.campo('Motivo', textarea('motivo', '', true)), accion, function (d) { return armar(d.motivo); }, ok, boton);
  }
  function formPersona(email) {
    var p = personas().filter(function (x) { return x.email === email; })[0] || {};
    U.formulario({
      titulo: email ? 'Editar persona' : 'Agregar persona',
      campos: U.campo('Correo', '<input class="sx2-input" name="persona_email" type="email" required value="' + esc(p.email || '') + '"' + (email ? ' readonly' : '') + '>', 'El de su cuenta en SIGSO: así se le asignan compromisos.') +
        U.campo('Nombre', '<input class="sx2-input" name="nombre" required value="' + esc(p.nombre || '') + '">') +
        '<div class="cj2-form-fila">' + U.campo('Cargo', '<input class="sx2-input" name="cargo" value="' + esc(p.cargo || '') + '">') + U.campo('Área', '<input class="sx2-input" name="area" value="' + esc(p.area || '') + '">') + '</div>' +
        '<label class="cj2-check"><input type="checkbox" name="es_jefatura" value="1"' + (p.es_jefatura ? ' checked' : '') + '> Es jefatura (tiene tarjeta en el tablero)</label>' +
        (email ? '<label class="cj2-check"><input type="checkbox" name="inactivo" value="1"> Sacarla del módulo</label>' : '') +
        '<p class="cj2-nota">' + U.ico('info', 14) + ' Su jefatura y su equipo salen del organigrama de SIGSO (Administración › Jefaturas), no se escriben aquí.</p>',
      preparar: function (d, form) {
        return { persona_email: d.persona_email, nombre: d.nombre, cargo: d.cargo, area: d.area, es_jefatura: form.querySelector('[name=es_jefatura]').checked, activo: !(form.querySelector('[name=inactivo]') && form.querySelector('[name=inactivo]').checked) };
      },
      enviar: function (d) { return api('cmpGuardarPersona', d); },
      aviso: 'Persona guardada.', listo: recargarTodo
    });
  }
  function formAjustes() {
    U.formulario({
      titulo: 'Quién decide',
      campos: U.campo('Correo del Director', '<input class="sx2-input" name="director_email" type="email" value="' + esc(ini_.director_email || '') + '">', 'Aprueba lo de las jefaturas, los parámetros y lo del propio administrador.') +
        U.campo('Administradores del módulo', '<input class="sx2-input" name="administradores" value="' + esc((ini_.administradores || []).join(', ')) + '">', 'Correos separados por coma. Registran compromisos, aprueban lo de los integrantes y cierran la quincena.'),
      preparar: function (d) { return { director_email: d.director_email, administradores: d.administradores.split(',').map(function (x) { return x.trim(); }).filter(Boolean) }; },
      enviar: function (d) { return api('cmpGuardarAjustes', d); },
      aviso: 'Ajustes guardados.', listo: recargarTodo
    });
  }

  // Carga inicial: archivo JSON + correo por persona → simulación → confirmación.
  function formImportar() {
    var archivo = null;
    var d = U.drawer({
      titulo: 'Carga inicial de compromisos',
      cuerpo: '<div class="cj2-imp"><p class="cj2-nota">1. Elige el archivo <b>compromisos_abiertos.json</b>.</p>' +
        '<input type="file" accept=".json,application/json" class="sx2-input js-cj-imp-archivo">' +
        '<div class="js-cj-imp-mapa"></div><div class="js-cj-imp-res"></div></div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) +
        U.boton({ texto: 'Simular', icono: 'ojo', variante: 'secundario', clase: 'js-cj-imp-sim' }) +
        U.boton({ texto: 'Cargar', icono: 'subir', variante: 'primario', clase: 'js-cj-imp-ok' })
    });
    d.el.classList.add('sx2-drawer--ancho');
    var ok = d.el.querySelector('.js-cj-imp-ok');
    ok.disabled = true;
    function mapa() {
      var m = {};
      d.el.querySelectorAll('.js-cj-imp-p').forEach(function (s) { if (s.value) m[s.getAttribute('data-id')] = s.value; });
      return m;
    }
    d.el.querySelector('.js-cj-imp-archivo').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      var lector = new FileReader();
      lector.onload = function () {
        try { archivo = JSON.parse(String(lector.result)); } catch (e) { aviso('El archivo no es un JSON válido.', 'error'); return; }
        var ids = {};
        (archivo.compromisos || []).forEach(function (c) { (c.responsables_principales || []).concat(c.apoyos || []).forEach(function (x) { if (x && x.id) ids[x.id] = ids[x.id] || x.nombre || x.id; }); });
        var filas = Object.keys(ids).sort().map(function (id) {
          var sugerido = personas().filter(function (p) { return p.nombre.toLowerCase().indexOf(String(ids[id]).toLowerCase().split(' ')[0]) === 0; })[0];
          return '<tr><td class="cj2-cod">' + esc(id) + '</td><td>' + esc(ids[id]) + '</td><td><select class="sx2-input js-cj-imp-p" data-id="' + esc(id) + '">' + opcionesPersonas(sugerido ? sugerido.email : '', false, '— sin asignar —') + '</select></td></tr>';
        }).join('');
        d.el.querySelector('.js-cj-imp-mapa').innerHTML = '<p class="cj2-nota">2. ' + plural((archivo.compromisos || []).length, 'compromiso', 'compromisos') + ' en el archivo. Asigna a cada persona del archivo su correo en SIGSO (las que no están en el módulo, agrégalas antes en Personas).</p>' +
          '<div class="cj2-tabla-env"><table class="cj2-tabla"><thead><tr><th>Id</th><th>En el archivo</th><th>En SIGSO</th></tr></thead><tbody>' + filas + '</tbody></table></div>';
        ok.disabled = true;
      };
      lector.readAsText(f);
    });
    function resultado(r, simulado) {
      var box = d.el.querySelector('.js-cj-imp-res');
      if (!r || !r.ok) { box.innerHTML = '<div class="cj2-error">' + U.ico('alerta', 16) + '<div>' + esc((r && r.message) || 'No se pudo.') + '</div></div>'; ok.disabled = true; return; }
      var x = r.data, s = x.resumen || {};
      var avisos = (x.avisos || []);
      box.innerHTML = '<p class="cj2-nota"><b>3. ' + (simulado ? 'Simulación (no se guardó nada)' : 'Carga hecha') + ':</b> ' + s.total + ' en el archivo = ' + s.publicados_pendiente + ' publicados + ' + (s.borradores_sin_fecha + s.borradores_sin_cuenta) + ' borradores (' + s.borradores_sin_fecha + ' sin fecha, ' + s.borradores_sin_cuenta + ' sin cuenta) + ' + s.rechazados + ' rechazados' + (s.cuadra ? ' ✔' : ' ✘ no cuadra') + '.' +
        (x.creados ? ' Creados: ' + x.creados.length + (x.omitidos && x.omitidos.length ? ', ya existían: ' + x.omitidos.length : '') + '.' : '') + '</p>' +
        (avisos.length ? '<details class="cj2-bitacora" open><summary>Avisos (' + avisos.length + ')</summary><ul>' + avisos.map(function (a) { return '<li><b>' + esc(a.codigo || '') + '</b> ' + esc(a.detalle || a.tipo) + '</li>'; }).join('') + '</ul></details>' : '');
      ok.disabled = !simulado;
    }
    d.el.querySelector('.js-cj-imp-sim').addEventListener('click', function () {
      if (!archivo) { aviso('Primero elige el archivo.', 'error'); return; }
      api('cmpImportarCompromisos', { archivo: archivo, mapa_personas: mapa(), simular: true }).then(function (r) { resultado(r, true); });
    });
    ok.addEventListener('click', function () {
      ok.disabled = true;
      api('cmpImportarCompromisos', { archivo: archivo, mapa_personas: mapa() }).then(function (r) {
        resultado(r, false);
        if (r && r.ok) { aviso('Carga hecha: ' + r.data.creados.length + ' compromisos nuevos.'); api('cmpInicio', {}).then(function (x) { if (x && x.ok) ini_ = x.data; }); }
      });
    });
  }

  // ---------------------------------------------------------------- eventos
  document.addEventListener('click', function (ev) {
    var dentro = ev.target.closest('#cj2') || ev.target.closest('.sx2-drawer');
    if (!dentro) return;
    var b;
    if ((b = ev.target.closest('.js-cj-vista'))) { vista_ = b.getAttribute('data-id'); detalle_ = ''; pintar(); return; }
    if ((b = ev.target.closest('.js-cj-q'))) {
      var paso = Number(b.getAttribute('data-paso'));
      periodo_ = paso === 0 ? ini_.quincena.id : idQuincena(periodo_, paso);
      pintar(); return;
    }
    if ((b = ev.target.closest('.js-cj-ptab'))) { pestTablero_ = b.getAttribute('data-id'); pintar(); return; }
    if ((b = ev.target.closest('.js-cj-ir'))) { vista_ = b.getAttribute('data-vista'); if (b.hasAttribute('data-estado')) filtro_.estado = b.getAttribute('data-estado') || ''; detalle_ = ''; pintar(); window.scrollTo(0, 0); return; }
    if ((b = ev.target.closest('.js-cj-detalle'))) { detalle_ = b.getAttribute('data-email'); pintar(); window.scrollTo(0, 0); return; }
    if (ev.target.closest('.js-cj-volver')) { detalle_ = ''; pintar(); return; }
    if (ev.target.closest('.js-cj-imprimir')) { window.print(); return; }
    if ((b = ev.target.closest('.js-cj-filtro'))) { filtro_.estado = b.getAttribute('data-estado') || ''; pintar(); return; }
    if (ev.target.closest('.js-cj-nuevo')) { formNuevo(); return; }
    if ((b = ev.target.closest('.js-cj-cerrar'))) { ev.stopPropagation(); formCerrar(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-avance'))) { formAvance(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-reprog'))) { formReprog(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-bloq'))) { formBloqueo(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-editar'))) { formEditar(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-objetar'))) {
      var idO = b.getAttribute('data-id');
      formMotivo('Objetar la evidencia', 'El compromiso se reabre; si ya venció, queda vencido.', 'cmpObjetarCierre', function (m) { return { compromiso_id: idO, motivo: m }; }, 'Evidencia objetada: el compromiso se reabrió.', 'Objetar');
      return;
    }
    if ((b = ev.target.closest('.js-cj-anular'))) {
      var idA = b.getAttribute('data-id');
      formMotivo('Anular el compromiso', 'Sale del total y no se puede deshacer. No se anula lo que ya contó en una quincena cerrada.', 'cmpAnularCompromiso', function (m) { return { compromiso_id: idA, motivo: m }; }, 'Compromiso anulado.', 'Anular');
      return;
    }
    if ((b = ev.target.closest('.js-cj-rep-ok'))) {
      b.disabled = true;
      api('cmpResolverReprogramacion', { reprogramacion_id: b.getAttribute('data-id'), aprobar: true }).then(function (r) { if (!r || !r.ok) { b.disabled = false; return respuestaError(r); } aviso('Reprogramación aprobada.'); recargarTodo(); });
      return;
    }
    if ((b = ev.target.closest('.js-cj-rep-no'))) {
      var idR = b.getAttribute('data-id');
      formMotivo('Rechazar la reprogramación', 'El compromiso mantiene su fecha.', 'cmpResolverReprogramacion', function (m) { return { reprogramacion_id: idR, aprobar: false, motivo: m }; }, 'Reprogramación rechazada.', 'Rechazar');
      return;
    }
    if ((b = ev.target.closest('.js-cj-blq-ok'))) {
      var idB = b.getAttribute('data-id');
      U.confirmar({ titulo: 'Validar el bloqueo', texto: 'El compromiso sale del cálculo de quien lo marcó y se crea uno, con la misma fecha, a cargo de la persona de la que depende.', boton: 'Validar' }).then(function (si) {
        if (!si) return;
        api('cmpResolverBloqueo', { bloqueo_id: idB, validar: true }).then(function (r) { if (!r || !r.ok) return respuestaError(r); aviso('Bloqueo validado.'); recargarTodo(); });
      });
      return;
    }
    if ((b = ev.target.closest('.js-cj-blq-no'))) {
      var idN = b.getAttribute('data-id');
      formMotivo('Rechazar el bloqueo', 'El compromiso sigue contando para su responsable.', 'cmpResolverBloqueo', function (m) { return { bloqueo_id: idN, validar: false, motivo: m }; }, 'Bloqueo rechazado.', 'Rechazar');
      return;
    }
    if ((b = ev.target.closest('.js-cj-persona-ed'))) { formPersona(b.getAttribute('data-email')); return; }
    if (ev.target.closest('.js-cj-persona-nueva')) { formPersona(''); return; }
    if (ev.target.closest('.js-cj-ajustes')) { formAjustes(); return; }
    if (ev.target.closest('.js-cj-importar')) { formImportar(); return; }
    if ((b = ev.target.closest('.js-cj-cerrar-q'))) {
      var idQ = b.getAttribute('data-id');
      U.confirmar({ titulo: 'Cerrar la quincena ' + idQ, texto: 'Se congelan los resultados de todas las personas y ya no cambian. Solo se cierra si cuadra.', boton: 'Cerrar quincena' }).then(function (si) {
        if (!si) return;
        api('cmpCerrarPeriodo', { periodo_id: idQ }).then(function (r) { if (!r || !r.ok) return respuestaError(r); aviso('Quincena ' + idQ + ' cerrada: ' + r.data.cuadratura.leyenda + '.'); pintar(); });
      });
      return;
    }
    if ((b = ev.target.closest('.js-cj-ficha'))) { if (b.getAttribute('data-id')) abrirFicha(b.getAttribute('data-id')); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.closest('#cj2 .js-cj-persona')) { filtro_.persona = ev.target.value; pintar(); }
  });
  var tBuscar = null;
  document.addEventListener('input', function (ev) {
    if (!ev.target.closest('#cj2 .js-cj-buscar')) return;
    clearTimeout(tBuscar);
    var v = ev.target.value;
    tBuscar = setTimeout(function () {
      filtro_.texto = v; pintar();
      setTimeout(function () { var i = document.querySelector('#cj2 .js-cj-buscar'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 0);
    }, 350);
  });

  window.SigsoCumplimientoJefaturas = {
    cargar: function () { detalle_ = ''; return cargar(false); },
    refrescar: function () { if (!document.querySelector('.sx2-drawer') && !detalle_) cargar(true); },
    // Para las pruebas del navegador y para enlazar desde otros módulos.
    _estado: function () { return { vista: vista_, periodo: periodo_, detalle: detalle_, ini: ini_ }; }
  };
})();
