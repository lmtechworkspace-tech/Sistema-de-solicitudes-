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
  function cabecera(titulo, sub, acciones) {
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Cumplimiento de jefaturas</span>' +
      '<h1>' + esc(titulo) + '</h1>' + (sub ? '<span class="sx2-tenue cj2-sub">' + sub + '</span>' : '') + '</div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }
  function pestanas() {
    return '<nav class="cj2-tabs sx2-entra">' + U.segmento(vistas(), vista_, 'js-cj-vista') + '</nav>';
  }
  function marco(titulo, sub, acciones, cuerpo) {
    var c = contenedor();
    if (!c) return;
    c.innerHTML = '<div class="sx2-pagina cj2">' + cabecera(titulo, sub, acciones) + pestanas() + cuerpo + '</div>';
    U.animar(c);
  }
  function cargando(titulo) { marco(titulo, '', '', U.esqueleto('tarjetas', 6)); }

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
  function barraGlobal(cu) {
    var u = cu.unicos || {};
    var por = u.por_estado || {};
    var total = u.total || 0;
    var tramos = ORDEN_ESTADOS.filter(function (e) { return por[e]; }).map(function (e) {
      return '<span class="cj2-tramo sx2-tono-' + ESTADO[e][1] + '" style="flex:' + por[e] + '" title="' + esc(ESTADO[e][0] + ': ' + por[e]) + '"></span>';
    }).join('');
    var leyenda = ORDEN_ESTADOS.map(function (e) {
      return '<span class="cj2-leyenda__item"><span class="cj2-punto sx2-tono-' + ESTADO[e][1] + '"></span>' + esc(ESTADO[e][0]) + ' <b>' + (por[e] || 0) + '</b></span>';
    }).join('');
    return '<section class="sx2-card cj2-global sx2-entra">' +
      '<div class="cj2-global__cab"><b>' + esc(cu.leyenda || '') + '</b>' +
      (u.cuadra ? '<span class="cj2-cuadra">' + U.ico('check', 14) + ' Cuadra: ' + ORDEN_ESTADOS.map(function (e) { return por[e] || 0; }).join(' + ') + ' = ' + total + '</span>' : U.badge('No cuadra', 'critico')) + '</div>' +
      '<div class="cj2-barra">' + (tramos || '<span class="cj2-tramo cj2-tramo--vacio" style="flex:1"></span>') + '</div>' +
      '<div class="cj2-leyenda">' + leyenda + '</div></section>';
  }
  function tarjeta(t, i) {
    var dif = t.diferencia === null || t.diferencia === undefined ? '' :
      '<span class="cj2-dif sx2-tono-' + (t.diferencia > 0 ? 'ok' : t.diferencia < 0 ? 'critico' : 'neutro') + '">' + U.ico(t.diferencia > 0 ? 'arriba' : t.diferencia < 0 ? 'abajo' : 'derecha', 12) + (t.diferencia > 0 ? '+' : '') + t.diferencia + ' pts</span>';
    var n = t.n || {};
    return '<button type="button" class="cj2-tarjeta sx2-entra sx2-tono-' + tonoSemaforo(t.semaforo) + ' js-cj-detalle" data-email="' + esc(t.persona_id) + '" style="--i:' + i + '">' +
      '<span class="cj2-tarjeta__cab">' + U.avatar({ nombre: t.nombre, email: t.persona_id }, 'lg') +
        '<span class="cj2-tarjeta__nom"><b>' + esc(t.nombre) + '</b><span class="sx2-tenue">' + esc(t.area || '') + '</span></span></span>' +
      '<span class="cj2-tarjeta__pct">' + (t.sin_medicion ? '<span class="cj2-sinmed">Sin medición</span>' : U.anillo(t.pct_total_mostrado, { tam: 84, grosor: 8, tono: tonoSemaforo(t.semaforo), texto: pct(t.pct_total) })) + '</span>' +
      '<span class="cj2-tarjeta__pie">' + semaforoBadge(t.semaforo) + dif +
        (t.vencidos ? U.badge(plural(t.vencidos, 'vencido', 'vencidos'), 'critico') : '') +
        '<span class="sx2-tenue cj2-n">' + plural(n.compromisos || 0, 'compromiso', 'compromisos') + ' en cálculo</span></span>' +
    '</button>';
  }
  function navegadorQuincena() {
    var q = periodo_;
    return '<span class="cj2-nav-q">' + U.boton({ soloIcono: true, icono: 'izquierda', titulo: 'Quincena anterior', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: -1 } }) +
      '<b class="js-cj-q-txt">' + esc(q) + '</b>' +
      U.boton({ soloIcono: true, icono: 'derecha', titulo: 'Quincena siguiente', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: 1 } }) +
      (q !== ini_.quincena.id ? U.boton({ texto: 'Hoy', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: 0 } }) : '') + '</span>';
  }
  function pintarTablero() {
    cargando('Tablero quincenal');
    var t = turno_;
    api('cmpTablero', { periodo_id: periodo_ }).then(function (r) {
      if (t !== turno_ || vista_ !== 'tablero' || detalle_) return;
      if (!r || !r.ok) { marco('Tablero quincenal', '', navegadorQuincena(), U.vacio({ icono: 'alerta', titulo: r && r.codigo === 'NO_CUADRA' ? 'El tablero no cuadra' : 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data;
      var sub = 'Quincena del ' + esc(nombreQuincena(d.periodo)) + ' · ' + (d.provisional ? '<b>Provisional</b>: se congela el ' + esc(fechaLarga(siguienteDia(d.periodo.fin))) + ' a las 09:00' : 'Cerrada el ' + esc(instante(d.cerrado_en)));
      var errores = (d.errores || []).length ? '<div class="cj2-error sx2-entra">' + U.ico('alerta', 16) + '<div><b>No cuadra: no se publica.</b><br>' + d.errores.map(esc).join('<br>') + '</div></div>' : '';
      var sinTarjeta = (d.responsables_sin_tarjeta || []).length ? '<p class="cj2-nota sx2-entra">' + U.ico('info', 14) + ' También tienen compromisos en esta quincena (sin tarjeta): ' +
        d.responsables_sin_tarjeta.map(function (x) { return esc(x.nombre) + ' (' + x.compromisos + ')'; }).join(', ') + '.</p>' : '';
      var tarjetas = (d.tarjetas || []).length ? '<div class="cj2-tarjetas">' + d.tarjetas.map(tarjeta).join('') + '</div>' :
        U.vacio({ icono: 'equipo', titulo: 'Sin jefaturas en el módulo', texto: gestiona() ? 'Agrégalas en Ajustes › Personas (marcando «Es jefatura»).' : '' });
      marco('Tablero quincenal', sub, navegadorQuincena(), errores + barraGlobal(d.cuadratura || {}) + tarjetas + sinTarjeta +
        '<p class="cj2-nota">' + U.ico('info', 14) + ' Verde desde 90 %, amarillo desde 70 %. Toca una tarjeta para ver el detalle que se revisa en la reunión.</p>');
    });
  }
  function siguienteDia(d) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); }

  // ---------------------------------------------------------------- Detalle de una persona
  function filaCompromisoDetalle(f) {
    var puntaje = f.en_calculo ? '<b>' + f.puntaje + '</b>' : '<span class="sx2-tenue">' + esc(FUERA[f.fuera] || 'Fuera') + '</span>';
    return '<tr class="js-cj-ficha cj2-fila" data-id="' + esc(f.compromiso_id || '') + '"><td class="cj2-cod">' + esc(f.compromiso) + '</td>' +
      '<td>' + esc(f.texto || '') + (f.aviso ? '<div class="cj2-aviso-fila">' + esc(f.aviso) + '</div>' : '') + (f.motivo ? '<div class="cj2-aviso-fila">' + esc(f.motivo) + '</div>' : '') + '</td>' +
      '<td class="cj2-nowrap">' + esc(fecha(f.fecha_limite)) + (f.reprogramaciones ? ' <span class="sx2-tenue" title="Reprogramaciones aprobadas">↻' + f.reprogramaciones + '</span>' : '') + '</td>' +
      '<td>' + estadoBadge(f.estado) + '</td><td class="cj2-num">' + puntaje + '</td></tr>';
  }
  function pintarDetalle() {
    cargando('Detalle');
    var t = turno_;
    api('cmpDetalleJefatura', { persona_email: detalle_, periodo_id: periodo_ }).then(function (r) {
      if (t !== turno_ || !detalle_) return;
      var volver = U.boton({ texto: 'Volver', icono: 'izquierda', variante: 'fantasma', clase: 'js-cj-volver' }) + U.boton({ texto: 'Imprimir', icono: 'imprimir', variante: 'secundario', clase: 'js-cj-imprimir' });
      if (!r || !r.ok) { marco('Detalle', '', volver, U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data;
      var comps = d.componentes.map(function (c, i) {
        var sinDato = c.pct === null || c.pct === undefined;
        return '<div class="cj2-comp sx2-entra" style="--i:' + i + '"><div class="cj2-comp__cab"><span>' + esc(COMPONENTE[c.clave]) + '</span><b>' + pct(c.pct) + '</b></div>' +
          (sinDato ? '<span class="sx2-tenue cj2-comp__peso">Sin datos: su peso se reparte entre los demás</span>' : U.barra(c.pct, c.pct >= 90 ? 'ok' : c.pct >= 70 ? 'alerta' : 'critico') +
          '<span class="sx2-tenue cj2-comp__peso">Peso ' + Math.round(c.peso * 100) + ' %' + (c.peso_aplicado !== null && Math.abs(c.peso_aplicado - c.peso) > 0.001 ? ' → aplicado ' + Math.round(c.peso_aplicado * 100) + ' %' : '') + '</span>') + '</div>';
      }).join('');
      var cu = d.cuadratura;
      var cuadra = cu ? '<p class="cj2-nota">' + (cu.cuadra ? U.ico('check', 14) + ' Cuadra: ' : U.ico('alerta', 14) + ' No cuadra: ') + plural(cu.total, 'compromiso', 'compromisos') + ' de la quincena = ' +
        cu.en_calculo + ' en el cálculo + ' + cu.fuera_del_calculo + ' fuera' + (cu.fuera_del_calculo ? ' (' + Object.keys(cu.fuera_por_motivo || {}).filter(function (k) { return cu.fuera_por_motivo[k]; }).map(function (k) { return (FUERA[k] || k).toLowerCase() + ' ' + cu.fuera_por_motivo[k]; }).join(', ') + ')' : '') + '.</p>' : '';
      var tabla = d.compromisos.length ? '<div class="cj2-tabla-env"><table class="cj2-tabla"><thead><tr><th>Código</th><th>Compromiso</th><th>Fecha</th><th>Estado</th><th class="cj2-num">Puntaje</th></tr></thead><tbody>' +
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
      marco(d.persona.nombre, sub, volver,
        '<section class="sx2-card cj2-resumen sx2-entra"><div class="cj2-resumen__total">' +
          (d.sin_medicion ? '<span class="cj2-sinmed">Sin medición</span>' : U.anillo(d.pct_total_mostrado, { tam: 120, grosor: 10, tono: tonoSemaforo(d.semaforo), texto: pct(d.pct_total) })) +
          semaforoBadge(d.semaforo) + '</div><div class="cj2-comps">' + comps + '</div></section>' +
        U.card({ titulo: 'Compromisos', sub: 'primero lo que falló', icono: 'check', cuerpo: cuadra + tabla }) +
        '<div class="cj2-dos">' + U.card({ titulo: 'Funciones del cargo', icono: 'tareas', cuerpo: funciones }) + U.card({ titulo: 'Equipo directo', icono: 'equipo', cuerpo: equipo }) + '</div>' +
        (bloqueos ? U.card({ titulo: 'Bloqueos', icono: 'candado', cuerpo: bloqueos }) : ''));
    });
  }

  // ---------------------------------------------------------------- filas de compromisos
  function filaCompromiso(c, opciones) {
    var o = opciones || {};
    var resp = c.responsables.map(function (x) { return esc(x.nombre) + (x.con_cuenta ? '' : ' <span class="sx2-tenue">(sin cuenta)</span>'); }).join(' y ');
    var extra = [];
    if (c.reprogramacion_pendiente) extra.push(U.badge('Reprogramación por aprobar', 'alerta'));
    if ((c.bloqueos || []).some(function (b) { return b.estado === 'PENDIENTE'; })) extra.push(U.badge('Bloqueo por validar', 'alerta'));
    if ((c.bloqueos || []).some(function (b) { return b.estado === 'VALIDADO'; })) extra.push(U.badge('Bloqueado', 'info'));
    if (c.estado === 'borrador' && c.motivo_estado) extra.push('<span class="sx2-tenue">' + esc(c.motivo_estado) + '</span>');
    var acciones = '';
    if (o.propio && (c.estado === 'pendiente' || c.estado === 'en_curso' || c.estado === 'vencido')) {
      acciones = U.boton({ texto: 'Cerrar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-cerrar', datos: { id: c.compromiso_id } }) +
        U.boton({ texto: 'Avance', variante: 'fantasma', sm: true, clase: 'js-cj-avance', datos: { id: c.compromiso_id } }) +
        (c.reprogramacion_pendiente ? '' : U.boton({ texto: 'Reprogramar', variante: 'fantasma', sm: true, clase: 'js-cj-reprog', datos: { id: c.compromiso_id } }));
    }
    return '<li class="cj2-item sx2-entra sx2-tono-' + (ESTADO[c.estado] || ['', 'neutro'])[1] + '">' +
      '<button type="button" class="cj2-item__cuerpo js-cj-ficha" data-id="' + esc(c.compromiso_id) + '">' +
        '<span class="cj2-item__fila"><span class="cj2-cod">' + esc(c.codigo) + '</span>' + estadoBadge(c.estado) + '<span class="cj2-item__fecha">' + U.ico('calendario', 13) + esc(fecha(c.fecha_limite)) + (c.fecha_limite_original ? ' <span class="sx2-tenue">(era ' + esc(fecha(c.fecha_limite_original)) + ')</span>' : '') + '</span></span>' +
        '<span class="cj2-item__texto">' + esc(c.texto) + '</span>' +
        (o.sinResponsable ? '' : '<span class="cj2-item__resp">' + U.ico('persona', 13) + resp + '</span>') +
        (extra.length ? '<span class="cj2-item__extra">' + extra.join(' ') + '</span>' : '') +
      '</button>' + (acciones ? '<span class="cj2-item__acc">' + acciones + '</span>' : '') + '</li>';
  }
  function grupo(titulo, lista, tono, opciones, vacioTxt) {
    if (!lista.length && !vacioTxt) return '';
    return '<section class="cj2-grupo sx2-entra"><h2 class="cj2-grupo__tit">' + (tono ? '<span class="cj2-punto sx2-tono-' + tono + '"></span>' : '') + esc(titulo) + ' <span class="sx2-tenue">' + lista.length + '</span></h2>' +
      (lista.length ? '<ul class="cj2-items">' + lista.map(function (c) { return filaCompromiso(c, opciones); }).join('') + '</ul>' : '<p class="sx2-tenue cj2-vacio-grupo">' + esc(vacioTxt) + '</p>') + '</section>';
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
      var kpis = '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'alerta', tono: d.vencidos.length ? 'critico' : 'ok', etiqueta: 'Vencidos', valor: d.vencidos.length }) +
        U.kpi({ i: 1, icono: 'calendario', tono: d.esta_semana.length ? 'alerta' : 'neutro', etiqueta: 'Vencen esta semana', valor: d.esta_semana.length }) +
        U.kpi({ i: 2, icono: 'lista', tono: 'primario', etiqueta: 'Abiertos', valor: abiertos }) +
        U.kpi({ i: 3, icono: 'check', tono: 'ok', etiqueta: 'Cerrados (15 días)', valor: d.cerrados_recientes.length }) + '</div>';
      var cuerpo = kpis +
        (abiertos ? '' : U.vacio({ icono: 'check', titulo: 'Nada pendiente', texto: 'No tienes compromisos abiertos.' })) +
        grupo('Vencidos', d.vencidos, 'critico', op) +
        grupo('Esta semana', d.esta_semana, 'alerta', op) +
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
      var lista = d.compromisos.length ? '<ul class="cj2-items">' + d.compromisos.map(function (c) { return filaCompromiso(c, {}); }).join('') + '</ul>' :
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
        return '<li class="cj2-item sx2-entra"><button type="button" class="cj2-item__cuerpo js-cj-ficha" data-id="' + esc(c.compromiso_id) + '">' +
          '<span class="cj2-item__fila"><span class="cj2-cod">' + esc(c.codigo) + '</span>' + estadoBadge(c.estado) + '</span>' +
          '<span class="cj2-item__texto">' + esc(c.texto) + '</span><span class="cj2-item__resp">' + U.ico('persona', 13) + c.responsables.map(function (x) { return esc(x.nombre); }).join(' y ') + '</span>' + cuerpo +
          '</button><span class="cj2-item__acc">' + botones + '</span></li>';
      }
      var htmlR = reprogs.map(function (p) {
        return caja(p.c, '<span class="cj2-item__extra">Pide pasar del <b>' + esc(fecha(p.x.fecha_anterior)) + '</b> al <b>' + esc(fecha(p.x.fecha_nueva)) + '</b> (n.º ' + p.x.numero + '): ' + esc(p.x.motivo) + '</span>',
          U.boton({ texto: 'Aprobar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-rep-ok', datos: { id: p.x.reprogramacion_id } }) +
          U.boton({ texto: 'Rechazar', variante: 'fantasma', sm: true, clase: 'js-cj-rep-no', datos: { id: p.x.reprogramacion_id } }));
      }).join('');
      var htmlB = bloqueos.map(function (p) {
        return caja(p.c, '<span class="cj2-item__extra">' + esc(nombreDe(p.b.responsable_email)) + ' dice que depende de <b>' + esc(p.b.bloqueado_por) + '</b>: ' + esc(p.b.motivo) + '</span>',
          U.boton({ texto: 'Validar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-blq-ok', datos: { id: p.b.bloqueo_id } }) +
          U.boton({ texto: 'Rechazar', variante: 'fantasma', sm: true, clase: 'js-cj-blq-no', datos: { id: p.b.bloqueo_id } }));
      }).join('');
      var cuerpo = (reprogs.length + bloqueos.length === 0 ? U.vacio({ icono: 'check', titulo: 'Nada esperando', texto: 'No hay reprogramaciones ni bloqueos por resolver.' }) : '') +
        (reprogs.length ? '<section class="cj2-grupo"><h2 class="cj2-grupo__tit">Reprogramaciones <span class="sx2-tenue">' + reprogs.length + '</span></h2><ul class="cj2-items">' + htmlR + '</ul></section>' : '') +
        (bloqueos.length ? '<section class="cj2-grupo"><h2 class="cj2-grupo__tit">Bloqueos («bloqueado por») <span class="sx2-tenue">' + bloqueos.length + '</span></h2><ul class="cj2-items">' + htmlB + '</ul></section>' : '') +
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
      var tablaPersonas = personas().length ? '<div class="cj2-tabla-env"><table class="cj2-tabla"><thead><tr><th>Persona</th><th>Cargo</th><th>Rol</th><th>Cuenta</th><th>Su jefatura (organigrama)</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' :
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
      var cuerpo = '<div class="cj2-dos">' + U.card({ titulo: 'Quién decide', icono: 'escudo', cuerpo: quien }) +
        U.card({ titulo: 'Parámetros del cálculo', icono: 'ajustes', sub: 'quincena ' + (cfg ? cfg.periodo_id : ''), cuerpo: params }) + '</div>' +
        U.card({ titulo: 'Personas del módulo', icono: 'equipo', sub: 'el equipo sale del organigrama de SIGSO', cuerpo: tablaPersonas + (roles().admin ? '<div class="cj2-pie-card">' + U.boton({ texto: 'Agregar persona', icono: 'mas', variante: 'secundario', sm: true, clase: 'js-cj-persona-nueva' }) + '</div>' : '') }) +
        (roles().admin ? U.card({ titulo: 'Carga inicial de compromisos', icono: 'subir', cuerpo: '<p class="cj2-nota">Sube el archivo <b>compromisos_abiertos.json</b> del paquete y asigna el correo de cada persona (P01, P02…). Primero se simula: no se guarda nada hasta que confirmes. Cargarlo de nuevo no duplica.</p>' +
          U.boton({ texto: 'Cargar compromisos', icono: 'subir', variante: 'primario', sm: true, clase: 'js-cj-importar' }) }) : '') +
        (roles().admin ? U.card({ titulo: 'Cierre de quincena', icono: 'candado', cuerpo: '<p class="cj2-nota">SIGSO congela sola la quincena anterior el día 1 y 16 a las 09:00, si cuadra. Si quieres hacerlo antes (después del corte), usa este botón.</p>' +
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
