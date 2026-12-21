/**
 * cumplimiento-jefaturas-v2.js — Tareas y % de cumplimiento de jefaturas
 * (pedido del Director 14-12-2026; rehecho el 15-12 como lista de tareas).
 * Backend: cumplimientoJefaturas.js (acciones cmp*), cálculo en
 * cumplimientoJefaturasMotor.js. Cada «compromiso» del servidor es una tarea.
 *
 * Vistas:
 *   Resumen para la reunión  % del mes por jefatura, de menor a mayor,
 *                            con cumplidas / atrasadas / por venir.
 *   Ficha de una persona     sus tareas agrupadas (atrasadas, hoy, 7 días…),
 *                            funciones del cargo, su gente y el trimestre.
 *   Mis tareas               la misma ficha, de uno mismo.
 *   Reuniones                cada reunión con sus tareas y su %; traer los
 *                            acuerdos de una minuta de SIGSO.
 *   Descriptores de cargo    quién tiene descriptor y qué funciones ya son
 *                            actividades del cargo (reunión 18-12).
 *   Por aprobar              más plazo, bloqueos y tareas sin fecha.
 *   Ajustes                  Director, administradores, personas, parámetros.
 * 2026-12-20: entre jefaturas se comparte solo el %; las tareas las ven la
 * persona, su jefatura directa, el administrador y el Director (lo decide el
 * servidor: las tarjetas ajenas llegan con `privada: true` y sin conteos).
 * «Agregar tareas de una reunión» crea varias a la vez (cmpCrearVarios).
 * Los permisos los decide el servidor en cada acción.
 */
(function () {
  'use strict';

  var U = window.UIv2;
  var esc = function (s) { return U.esc(s); };
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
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
  var vista_ = '';          // resumen | mias | reuniones | resolver | ajustes
  var periodo_ = '';        // mes del tablero ('AAAA-MM'; desde 2026-12-15 el % es por mes)
  var detalle_ = '';        // correo de la persona abierta en Detalle
  var filtro_ = { estado: '', persona: '', texto: '', tipo: '' };
  var fichaActual_ = null;  // compromiso abierto en la ficha (para «Cambiar fecha» / «Reabrir»)
  var fichasSgc_ = [];      // fichas de Calidad › Personas (para vincular descriptores)
  var personasDesc_ = {};   // personas de la pestaña Descriptores, por correo
  var turno_ = 0;
  var soloMes_ = false;     // ficha: solo las tareas del mes elegido (P5)
  var plantillas_ = {};     // tareas fijas pintadas, por id (para editarlas)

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
  // Período = mes ('AAAA-MM'). nombreMes acepta el id o el objeto { id, inicio, fin }.
  function nombreMes(q) {
    var m = /^(\d{4})-(\d{2})/.exec(q ? (q.id || q) : '');
    return m ? MESES_LARGOS[Number(m[2]) - 1] + ' ' + m[1] : '';
  }
  function idMes(id, paso) {
    var m = /^(\d{4})-(\d{2})/.exec(id || '');
    if (!m) return id;
    var n = Number(m[1]) * 12 + Number(m[2]) - 1 + paso;
    var a = Math.floor(n / 12), mes = n - a * 12 + 1;
    return a + '-' + (mes < 10 ? '0' : '') + mes;
  }
  function mesHoy() { return (ini_.periodo || ini_.quincena || {}).id; }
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


  // ---------------------------------------------------------------- marco (dirección «Tareas», 15-12)
  var PALABRA = { verde: 'En regla', amarillo: 'Atención', rojo: 'En riesgo', sin_medicion: 'Sin medición' };
  // Reunión 18-12: «dos partes del %: actividades diarias según el descriptor de cargo y tareas extra que asigna el Director».
  var PARTE = { fija: 'Del cargo', variable: 'Extra' };
  var FRECUENCIA = { diaria: 'Diaria', semanal: 'Semanal', mensual: 'Mensual' };
  function vistas() {
    var v = [];
    if (verTablero()) v.push({ id: 'resumen', texto: 'Resumen para la reunión' });
    if (roles().persona) v.push({ id: 'mias', texto: 'Mis tareas' });
    if (gestiona()) v.push({ id: 'todas', texto: 'Todas las tareas' });
    v.push({ id: 'reuniones', texto: 'Reuniones' });
    if (gestiona() || roles().jefatura) v.push({ id: 'descriptores', texto: 'Descriptores de cargo' });
    if (gestiona()) v.push({ id: 'resolver', texto: 'Por aprobar' });
    if (gestiona()) v.push({ id: 'ajustes', texto: 'Ajustes' });
    return v;
  }
  function botonAgregar() { return gestiona() ? U.boton({ texto: 'Agregar tareas de una reunión', icono: 'nueva', variante: 'primario', clase: 'js-cj-agregar' }) : ''; }
  function marco(titulo, sub, acciones, cuerpo) {
    var c = contenedor();
    if (!c) return;
    var pest = '<nav class="ct-pest" aria-label="Secciones del módulo">' + vistas().map(function (v) {
      var act = !detalle_ && v.id === vista_;
      return '<button type="button" class="ct-pest__b js-cj-vista' + (act ? ' is-activa' : '') + '" data-id="' + v.id + '"' + (act ? ' aria-current="page"' : '') + '>' + esc(v.texto) + '</button>';
    }).join('') + '</nav>';
    // 2026-12-16 (molde GDE): franja de título con la ruta; acciones a la derecha.
    var migas = '<nav class="gde-migas" aria-label="Ruta"><span>Gestión</span>' + U.ico('derecha', 12) + '<span>Cumplimiento de jefaturas</span>' +
      (detalle_ ? U.ico('derecha', 12) + '<span>Ficha</span>' : '') + '</nav>';
    c.innerHTML = '<div class="ct ct--gde"><header class="ct-cab gde-banda"><div>' + migas + '<h1>' + esc(titulo) + '</h1>' + (sub ? '<p class="ct-sub">' + sub + '</p>' : '') + '</div>' +
      '<div class="ct-cab__acc">' + (acciones || '') + '</div></header>' + pest + '<div class="ct-cuerpo">' + franjaAvisos() + cuerpo + '</div></div>';
  }
  // 2026-12-21: lo que la persona tiene que hacer ya (pruebas que faltan y tareas sin fecha), fijo arriba.
  function franjaAvisos() {
    var a = (ini_ && ini_.avisos) || {};
    var out = '';
    if (a.falta_prueba) out += '<div class="ct-franja ct-franja--mal">' + U.ico('alerta', 18) + '<div><b>' + plural(a.falta_prueba, 'tarea tuya quedó', 'tareas tuyas quedaron') + ' en «Falta la prueba».</b> ' +
      'Se marcaron cumplidas sin enlace, foto ni archivo y hoy valen 0. Sube la prueba hasta el <b>' + esc(fechaLarga(a.falta_prueba_hasta)) + '</b> y cada una recupera su resultado, sin cambiar fechas.</div>' +
      (vista_ !== 'mias' || detalle_ ? U.boton({ texto: 'Ver cuáles', variante: 'secundario', sm: true, clase: 'js-cj-vista', datos: { id: 'mias' } }) : '') + '</div>';
    if (a.sin_fecha) out += '<div class="ct-franja">' + U.ico('calendario', 18) + '<div><b>' + plural(a.sin_fecha, 'tarea tuya no tiene', 'tareas tuyas no tienen') + ' fecha</b> y por eso no ' + (a.sin_fecha === 1 ? 'cuenta' : 'cuentan') + ' en tu %. ' +
      (ini_.aviso_fechas_hasta ? 'Ponles fecha antes del <b>' + esc(fechaLarga(ini_.aviso_fechas_hasta)) + '</b>. ' : '') + 'La pones tú una vez; después solo cambia pidiendo más plazo antes de que venza.</div>' +
      U.boton({ texto: 'Ponerles fecha', icono: 'calendario', variante: 'primario', sm: true, clase: 'js-cj-fechas' }) + '</div>';
    return out;
  }
  function cargando(titulo) { marco(titulo, '', '', '<div class="ct-cargando">' + U.esqueleto('tabla', 6) + '</div>'); }
  function hoja(o) {
    return '<section class="ct-card' + (o.clase ? ' ' + o.clase : '') + '">' +
      (o.titulo ? '<header class="ct-card__cab"><h2>' + esc(o.titulo) + (o.n !== undefined ? ' <span class="ct-n">' + o.n + '</span>' : '') + '</h2>' + (o.sub ? '<p>' + o.sub + '</p>' : '') + (o.accion ? '<div class="ct-card__acc">' + o.accion + '</div>' : '') + '</header>' : '') +
      '<div class="ct-card__cuerpo">' + o.cuerpo + '</div>' + (o.cierre ? '<footer class="ct-card__pie">' + o.cierre + '</footer>' : '') + '</section>';
  }

  function pintar() {
    if (!ini_) return;
    if (!vistas().some(function (v) { return v.id === vista_; })) vista_ = vistas()[0].id;
    if (detalle_) return pintarPersona(detalle_, false);
    if (vista_ === 'resumen') return pintarResumen();
    if (vista_ === 'mias') return pintarPersona(roles().email, true);
    if (vista_ === 'resolver') return pintarResolver();
    if (vista_ === 'todas') return pintarTodas();
    if (vista_ === 'descriptores') return pintarDescriptores();
    if (vista_ === 'ajustes') return pintarAjustes();
    return pintarReuniones();
  }
  function cargar(silencioso) {
    var t = ++turno_;
    // E2: un enlace directo (#/cumplimiento_jefaturas/mias, desde Mi trabajo) abre esa vista.
    var pedida = (window.SigsoShell && SigsoShell.tomarItemDeRuta) ? SigsoShell.tomarItemDeRuta() : '';
    if (pedida) { vista_ = pedida; detalle_ = ''; }
    if (!silencioso) { var c = contenedor(); if (c && !ini_) c.innerHTML = '<div class="ct">' + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6) + '</div>'; }
    return api('cmpInicio', {}).then(function (r) {
      if (t !== turno_) return;
      var c = contenedor();
      if (!r || !r.ok) {
        if (c) c.innerHTML = '<div class="ct">' + U.vacio({ icono: 'candado', titulo: 'Sin acceso', texto: (r && r.message) || 'No se pudo cargar el módulo.' }) + '</div>';
        return;
      }
      ini_ = r.data;
      if (!periodo_) periodo_ = mesHoy();
      if (!vista_) vista_ = verTablero() ? 'resumen' : (roles().persona ? 'mias' : 'reuniones');
      pintar();
    });
  }

  // ---------------------------------------------------------------- piezas
  function iniciales(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (s) { return s[0]; }).join('').toUpperCase(); }
  function tono(sem) { return sem === 'verde' ? 'ok' : sem === 'amarillo' ? 'ojo' : sem === 'rojo' ? 'mal' : 'sin'; }
  function cifra(valor, sem, clase) {
    return '<span class="ct-pct ct-pct--' + tono(sem) + (clase ? ' ' + clase : '') + '">' + (valor === null || valor === undefined ? '—' : Math.round(valor) + '<small>%</small>') + '</span>';
  }
  function navegadorMes() {
    return '<span class="ct-nav-q">' + U.boton({ soloIcono: true, icono: 'izquierda', titulo: 'Mes anterior', variante: 'secundario', sm: true, clase: 'js-cj-q', datos: { paso: -1 } }) +
      '<label class="ct-nav-q__sel"><span class="cj2-sr">Mes</span><select class="sx2-input js-cj-mes">' + opcionesMeses() + '</select></label>' +
      U.boton({ soloIcono: true, icono: 'derecha', titulo: 'Mes siguiente', variante: 'secundario', sm: true, clase: 'js-cj-q', datos: { paso: 1 } }) +
      (periodo_ !== mesHoy() ? U.boton({ texto: 'Volver a este mes', variante: 'fantasma', sm: true, clase: 'js-cj-q', datos: { paso: 0 } }) : '') + '</span>';
  }
  var datosQ_ = null;
  // P5 (reunión 15-12): elegir el mes de una lista (los últimos 12).
  function opcionesMeses() {
    var lista = [], id = mesHoy();
    for (var i = 0; i < 12; i++) { lista.push(id); id = idMes(id, -1); }
    if (lista.indexOf(periodo_) === -1) lista.push(periodo_);
    return lista.map(function (m) { return '<option value="' + esc(m) + '"' + (m === periodo_ ? ' selected' : '') + '>' + esc(nombreMes(m)) + '</option>'; }).join('');
  }
  // Un % chico (fijas o variables) con su color.
  function pctParte(valor) { return cifra(valor, semDe(valor), 'ct-pct--p'); }
  function abierta(c) { return c.estado === 'pendiente' || c.estado === 'en_curso' || c.estado === 'vencido'; }
  function esMia(c) { var yo = roles().email; return c.responsables.some(function (x) { return x.email === yo; }); }
  function grupoDe(c) {
    var hoy = ini_.hoy;
    if (c.falta_prueba && c.falta_prueba.vigente && abierta(c)) return 'falta';
    if (c.estado === 'cumplido_a_tiempo' || c.estado === 'cumplido_con_atraso') return 'hecha';
    if (c.estado === 'vencido') return 'atrasada';
    if (c.estado === 'borrador' || !c.fecha_limite) return 'sinfecha';
    if (c.fecha_limite === hoy) return 'hoy';
    return diasEntre(hoy, c.fecha_limite) <= 7 ? 'semana' : 'despues';
  }
  function diasEntre(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
  function fechaTarea(c) {
    var g = grupoDe(c);
    if (g === 'falta') return '<span class="ct-fecha ct-fecha--mal">Prueba hasta ' + esc(fecha(c.falta_prueba.hasta)) + '</span>';
    if (c.estado === 'cumplido_a_tiempo') return '<span class="ct-fecha ct-fecha--ok">Cumplida ' + esc(fecha(c.fecha_cierre_real)) + '</span>';
    if (c.estado === 'cumplido_con_atraso') return '<span class="ct-fecha ct-fecha--ojo">Cumplida con atraso ' + esc(fecha(c.fecha_cierre_real)) + '</span>';
    if (g === 'atrasada') return '<span class="ct-fecha ct-fecha--mal">Venció ' + esc(fecha(c.fecha_limite)) + '</span>';
    if (g === 'hoy') return '<span class="ct-fecha ct-fecha--hoy">Vence hoy</span>';
    if (g === 'sinfecha') return '<span class="ct-fecha ct-fecha--sin">Sin fecha</span>';
    return '<span class="ct-fecha">' + esc(fecha(c.fecha_limite)) + '</span>';
  }
  // Una tarea: casilla para marcarla cumplida, de qué reunión salió, con quién la comparte y qué se puede hacer.
  function tareaHtml(c, duenio) {
    var hecha = grupoDe(c) === 'hecha';
    var puede = (esMia(c) || gestiona()) && abierta(c);
    var porGestion = puede && !esMia(c);
    var otros = !duenio ? [] : c.responsables.filter(function (x) { return x.email !== duenio; }).map(function (x) { return x.nombre.split(' ')[0]; });
    var marcas = [];
    if (c.reprogramacion_pendiente) marcas.push('<span class="ct-chip ct-chip--ojo">Más plazo por aprobar</span>');
    if ((c.bloqueos || []).some(function (b) { return b.estado === 'PENDIENTE'; })) marcas.push('<span class="ct-chip ct-chip--ojo">Bloqueo por validar</span>');
    if (c.fecha_limite_original) marcas.push('<span class="ct-chip ct-chip--gris">Era ' + esc(fecha(c.fecha_limite_original)) + '</span>');
    if (c.sin_prueba) marcas.push('<span class="ct-chip ct-chip--ojo" title="Se marcó cumplida sin enlace, foto ni archivo">Sin prueba</span>');
    if (c.falta_prueba && !c.falta_prueba.vigente && abierta(c)) marcas.push('<span class="ct-chip ct-chip--mal" title="Se reabrió por falta de prueba y el plazo pasó">Sin prueba a tiempo</span>');
    if (c.estado === 'borrador' && c.motivo_estado && !/fecha/i.test(c.motivo_estado)) marcas.push('<span class="ct-chip ct-chip--gris">' + esc(c.motivo_estado) + '</span>');
    var sinFechaMia = esMia(c) && !c.fecha_limite && c.estado === 'borrador';
    var acc = puede && grupoDe(c) === 'falta' ? '' : puede ? '<span class="ct-acc">' +
      '<button type="button" class="js-cj-avance" data-id="' + esc(c.compromiso_id) + '">Avance</button>' +
      (c.reprogramacion_pendiente || c.estado === 'vencido' ? '' : '<button type="button" class="js-cj-reprog" data-id="' + esc(c.compromiso_id) + '">Pedir más plazo</button>') +
      (c.estado !== 'vencido' ? '<button type="button" class="js-cj-derivar" data-id="' + esc(c.compromiso_id) + '">Derivar</button>' : '') + '</span>' :
      sinFechaMia ? '<span class="ct-acc"><button type="button" class="js-cj-fechas" data-id="' + esc(c.compromiso_id) + '">Ponerle fecha</button></span>' : '';
    var casilla = '<button type="button" class="ct-check' + (hecha ? ' is-hecha' : '') + (puede ? ' js-cj-cerrar' : '') + '" data-id="' + esc(c.compromiso_id) + '"' + (porGestion ? ' data-gestion="1"' : '') + (grupoDe(c) === 'falta' ? ' data-prueba="1"' : '') +
      (puede ? ' aria-label="Marcar cumplida: ' + esc(c.texto) + '"' : ' disabled aria-label="' + (hecha ? 'Cumplida' : 'La marca su responsable') + '"') + '></button>';
    return '<li class="ct-tarea' + (hecha ? ' is-hecha' : '') + '">' + casilla +
      '<div class="ct-tarea__txt"><button type="button" class="ct-tarea__t js-cj-ficha" data-id="' + esc(c.compromiso_id) + '">' + esc(c.texto) + '</button>' +
      '<div class="ct-meta">' + (c.tipo === 'fija' ? '<span class="ct-chip ct-chip--fija" title="Actividad del cargo (descriptor): SIGSO la crea sola con su fecha">Del cargo' + (c.frecuencia ? ' · ' + esc((FRECUENCIA[c.frecuencia] || '').toLowerCase()) : '') + '</span>' : c.origen_ref ? '<span class="ct-chip ct-chip--reu" title="' + esc(c.origen_ref) + '">' + esc(c.origen_ref) + '</span>' : '') + (otros.length ? '<span class="ct-chip ct-chip--gris">con ' + esc(otros.join(' y ')) + '</span>' : '') +
      marcas.join('') + '<span class="ct-cod">' + esc(c.codigo) + '</span></div>' + acc + '</div>' +
      '<div class="ct-tarea__lado">' + fechaTarea(c) + '</div></li>';
  }
  var GRUPOS = [['falta', 'Falta la prueba: súbela y recupera su resultado', 'mal'], ['atrasada', 'Atrasadas', 'mal'], ['hoy', 'Vencen hoy', 'hoy'], ['semana', 'Próximos 7 días', ''], ['despues', 'Más adelante', ''], ['sinfecha', 'Sin fecha: no cuentan hasta tenerla', ''], ['hecha', 'Cumplidas', '']];
  function listaTareas(lista, duenio) {
    if (!lista.length) return '<p class="ct-vacio">Sin tareas asignadas todavía.</p>';
    return GRUPOS.map(function (g) {
      var xs = lista.filter(function (c) { return grupoDe(c) === g[0]; });
      if (g[0] === 'hecha') xs.sort(function (a, b) { return (a.fecha_cierre_real || '') < (b.fecha_cierre_real || '') ? 1 : -1; });
      if (!xs.length) return '';
      // Las cumplidas (sobre todo las diarias) se juntan rápido: se ven las últimas 6 y el resto plegado.
      var tope = g[0] === 'hecha' ? 6 : xs.length;
      var resto = xs.slice(tope);
      return '<h3 class="ct-grupo' + (g[2] ? ' ct-grupo--' + g[2] : '') + '">' + esc(g[1]) + ' · ' + xs.length + '</h3><ul class="ct-tareas">' + xs.slice(0, tope).map(function (c) { return tareaHtml(c, duenio); }).join('') + '</ul>' +
        (resto.length ? '<details class="ct-mas"><summary>Ver ' + plural(resto.length, 'cumplida más', 'cumplidas más') + '</summary><ul class="ct-tareas">' + resto.map(function (c) { return tareaHtml(c, duenio); }).join('') + '</ul></details>' : '');
    }).join('');
  }
  function barra(n) {
    var tot = n.total || 1;
    return '<span class="ct-barra" aria-hidden="true"><i class="ct-barra__ok" style="width:' + (n.cumplidas * 100 / tot) + '%"></i><i class="ct-barra__mal" style="width:' + (n.atrasadas * 100 / tot) + '%"></i></span>';
  }
  function leyenda(n) {
    if (!n.total) return 'Sin tareas asignadas';
    return [plural(n.cumplidas, 'cumplida', 'cumplidas'), plural(n.atrasadas, 'atrasada', 'atrasadas'), n.por_venir + ' por venir'].concat(n.sin_fecha ? [n.sin_fecha + ' sin fecha'] : []).join(' · ');
  }

  // ---------------------------------------------------------------- Resumen para la reunión
  function pintarResumen() {
    cargando('Resumen para la reunión');
    var t = turno_;
    api('cmpTablero', { periodo_id: periodo_ }).then(function (r) {
      if (t !== turno_ || vista_ !== 'resumen' || detalle_) return;
      if (!r || !r.ok) { marco('Resumen para la reunión', '', botonAgregar(), U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data, n = d.tareas || {};
      datosQ_ = d.periodo;
      var filas = d.tarjetas.slice().sort(function (a, b) {
        var x = a.sin_medicion ? 1000 : a.pct_total_mostrado, y = b.sin_medicion ? 1000 : b.pct_total_mostrado;
        return x - y || ((b.tareas || {}).atrasadas || 0) - ((a.tareas || {}).atrasadas || 0);
      });
      // 2026-12-16 (molde GDE): cuatro cifras con borde de color; la primera es el % promedio de las jefaturas con su barra.
      var medidas = filas.filter(function (x) { return !x.sin_medicion && x.pct_total_mostrado !== null && x.pct_total_mostrado !== undefined; });
      var prom = medidas.length ? medidas.reduce(function (a, x) { return a + Number(x.pct_total_mostrado); }, 0) / medidas.length : null;
      var u = umbrales();
      var semProm = prom === null ? 'sin_medicion' : prom >= u.verde ? 'verde' : prom >= u.amarillo ? 'amarillo' : 'rojo';
      // Una jefatura (no el Director ni el administrador) ve arriba sus números y los de su gente.
      var propio = d.alcance === 'propio';
      var kpis = '<div class="gk-fila">' +
        gk({ tono: tonoGk(semProm), icono: 'diana', etiqueta: 'Cumplimiento promedio', valor: prom === null ? '—' : Math.round(prom), unidad: prom === null ? '' : '%',
          sub: medidas.length ? 'de ' + plural(medidas.length, 'jefatura medida', 'jefaturas medidas') + ' · ' + PALABRA[semProm] : 'aún no vence nada este mes', barra: prom }) +
        gk({ tono: 'ok', icono: 'check', etiqueta: propio ? 'Cumplidas (tú y tu gente)' : 'Cumplidas del mes', valor: n.q_cumplidas || 0, unidad: 'de ' + (n.q_total || 0), sub: (n.q_fijas || 0) + ' del cargo y ' + (n.q_variables || 0) + ' extra en ' + nombreMes(d.periodo) }) +
        gk({ tono: (n.q_atrasadas ? 'mal' : 'sin'), icono: 'alerta', etiqueta: propio ? 'Tus vencidas sin cumplir' : 'Vencidas sin cumplir', valor: n.q_atrasadas || 0, sub: n.q_atrasadas ? (propio ? 'ciérralas o pide más plazo' : 'hay que revisarlas en la reunión') : 'nada vencido' }) +
        gk({ tono: 'ojo', icono: 'calendario', etiqueta: propio ? 'Te vencen en 7 días' : 'Vencen en 7 días', valor: n.vencen_semana || 0, sub: (n.sin_fecha || 0) + ' sin fecha: no cuentan hasta tenerla' }) +
      '</div>';
      var grafico = medidas.length || filas.length ? hoja({ titulo: 'Cumplimiento por jefatura', sub: nombreMes(d.periodo) + (propio ? '. Ves el % de todas; las tareas, solo las tuyas y las de tu gente.' : '. Haz clic en una barra para ver sus tareas.'),
        accion: '<span class="gde-chip gde-chip--ok">Meta ≥ ' + u.verde + ' %</span><span class="gde-chip gde-chip--ojo">Mínimo ' + u.amarillo + ' %</span>',
        cuerpo: graficoJefaturas(filas, u) }) : '';
      // P3 (reunión 15-12): la carga del mes; «sobre el promedio» si tiene la mitad más que el resto (y al menos 3 más).
      var cargas = filas.filter(function (x) { return !x.privada; }).map(function (x) { return (x.tareas || {}).q_total || 0; });
      var promCarga = cargas.length ? cargas.reduce(function (a, b) { return a + b; }, 0) / cargas.length : 0;
      var lista = filas.length ? filas.map(function (x) {
        if (x.privada) return filaPrivada(x);
        var c = x.tareas || { total: 0, cumplidas: 0, atrasadas: 0, por_venir: 0, sin_fecha: 0 };
        var sobre = promCarga > 0 && (c.q_total || 0) >= promCarga * 1.5 && (c.q_total || 0) - promCarga >= 3;
        var carga = '<span class="ct-carga"><span class="ct-carga__n"><b>' + (c.q_total || 0) + '</b> ' + ((c.q_total || 0) === 1 ? 'tarea' : 'tareas') + '</span>' +
          '<small>' + (c.q_fijas || 0) + ' del cargo · ' + (c.q_vencen_semana || 0) + ' vencen en 7 días</small>' +
          (sobre ? '<span class="ct-chip ct-chip--ojo" title="El promedio del equipo es ' + Math.round(promCarga) + ' tareas en el mes">Sobre el promedio</span>' : '') + '</span>';
        var estado = c.atrasadas ? '<span class="ct-estado ct-estado--mal">' + plural(c.atrasadas, 'atrasada', 'atrasadas') + '</span>' :
          x.sin_medicion ? '<span class="ct-estado">' + (c.total ? 'Aún no le vence nada' : '—') + '</span>' : '<span class="ct-estado ct-estado--ok">Al día</span>';
        var dif = x.diferencia === null || x.diferencia === undefined ? '' : '<span class="ct-dif">' + (x.diferencia > 0 ? '▲ +' : x.diferencia < 0 ? '▼ ' : '= ') + Math.round(x.diferencia) + ' vs. anterior</span>';
        return '<button type="button" class="ct-fila ct-fila--fv js-cj-detalle' + (x.propia ? ' is-propia' : '') + '" data-email="' + esc(x.persona_id) + '">' +
          '<span class="ct-ava">' + esc(iniciales(x.nombre)) + '</span>' +
          '<span class="ct-nom"><b>' + esc(x.nombre) + '</b><span>' + (x.propia ? '<em class="ct-tu">Tú</em> ' : '') + esc(x.area || cargoDe(x.persona_id)) + '</span></span>' +
          '<span class="ct-fila__parte" data-et="Del cargo">' + pctParte(x.pct_fijas) + '</span>' +
          '<span class="ct-fila__parte" data-et="Extra">' + pctParte(x.pct_variables) + '</span>' +
          '<span class="ct-fila__pct">' + cifra(x.sin_medicion ? null : x.pct_total_mostrado, x.sin_medicion ? 'sin_medicion' : x.semaforo) + dif + '</span>' +
          '<span class="ct-fila__barra">' + barraMes(c) + '<span class="ct-leyenda">' + esc(leyendaMes(c)) + '</span></span>' +
          carga + estado + '<span class="ct-flecha" aria-hidden="true">' + U.ico('derecha', 18) + '</span></button>';
      }).join('') : '<p class="ct-vacio">No hay jefaturas en el módulo: márcalas en Ajustes › Personas.</p>';
      var aviso = d.publicable === false ? '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div><b>No cuadra:</b> ' + esc((d.errores || []).join(' · ')) + '. Las jefaturas no lo ven hasta corregirlo.</div></div>' : '';
      marco('Resumen para la reunión', (d.provisional ? 'Mes en curso: el % sube a medida que se cumplen las tareas del mes.' : 'Mes cerrado: los resultados quedaron congelados.') + ' Arriba, lo que hay que revisar.',
        navegadorMes() + botonAgregar(),
        aviso + kpis + grafico + hoja({ titulo: 'Detalle por jefatura', sub: propio ? 'de menor a mayor %. De las otras jefaturas ves solo el %.' : 'de menor a mayor %. Haz clic en una persona para ver sus tareas.', clase: 'ct-card--tabla',
          accion: U.boton({ texto: 'Imprimir', icono: 'imprimir', variante: 'secundario', sm: true, clase: 'js-cj-imprimir' }),
          cuerpo: '<div class="ct-filas ct-filas--tabla"><div class="ct-tabla-cab ct-tabla-cab--fv" aria-hidden="true"><span>Jefatura</span><span>Del cargo</span><span>Extra</span><span>% del mes</span><span>Tareas del mes</span><span>Carga</span><span>Estado</span><span></span></div>' + lista + '</div>' }) +
        '<p class="ct-regla">' + U.ico('info', 14) + ' ' + REGLA_MES + ' El de su gente se ve en su ficha, pero no suma.</p>');
    });
  }
  // ---- molde GDE (2026-12-16): cifra con borde de color y gráfico de barras por jefatura
  function umbrales() {
    var s = (ini_ && ini_.config && ini_.config.semaforo) || {};
    return { verde: Number(s.verde_desde) || 90, amarillo: Number(s.amarillo_desde) || 70 };
  }
  function tonoGk(sem) { return sem === 'verde' ? 'ok' : sem === 'amarillo' ? 'ojo' : sem === 'rojo' ? 'mal' : 'pri'; }
  function gk(o) {
    var b = o.barra === null || o.barra === undefined ? '' : '<span class="gk__barra"><i style="width:' + Math.max(0, Math.min(100, o.barra)) + '%"></i></span>';
    return '<div class="gk gk--' + o.tono + '"><div class="gk__txt"><span class="gk__et">' + esc(o.etiqueta) + '</span>' +
      '<b class="gk__val">' + esc(o.valor) + (o.unidad ? '<small>' + esc(o.unidad) + '</small>' : '') + '</b>' +
      (o.sub ? '<span class="gk__sub">' + esc(o.sub) + '</span>' : '') + b + '</div>' +
      '<span class="gk__ico" aria-hidden="true">' + U.ico(o.icono, 22) + '</span></div>';
  }
  function graficoJefaturas(filas, u) {
    var cols = filas.map(function (x) {
      var p = x.sin_medicion ? null : x.pct_total_mostrado;
      var sem = p === null || p === undefined ? 'sin' : p >= u.verde ? 'ok' : p >= u.amarillo ? 'ojo' : 'mal';
      var nombre = String(x.nombre || '').split(' ');
      return '<button type="button" class="gg-col' + (x.privada ? ' is-privada' : ' js-cj-detalle') + (x.propia ? ' is-propia' : '') + '" data-email="' + esc(x.persona_id) + '"' + (x.privada ? ' aria-disabled="true"' : '') + ' title="' + esc(x.nombre + ': ' + (p === null || p === undefined ? 'sin medición' : Math.round(p) + ' %')) + '">' +
        '<span class="gg-col__area"><span class="gg-col__v">' + (p === null || p === undefined ? '—' : Math.round(p) + '%') + '</span>' +
        '<i class="gg-col__b gg-col__b--' + sem + '" style="height:' + (p === null || p === undefined ? 0 : Math.max(1.5, Math.min(100, p))) + '%"></i></span>' +
        '<span class="gg-col__n">' + esc(nombre[0]) + (nombre[1] ? ' ' + esc(nombre[1].charAt(0)) + '.' : '') + '</span></button>';
    }).join('');
    var linea = function (v, cls, txt) { return '<span class="gg-linea gg-linea--' + cls + '" style="bottom:' + v + '%"><em>' + txt + '</em></span>'; };
    return '<div class="gg" role="img" aria-label="' + esc(filas.map(function (x) { return x.nombre + ' ' + (x.sin_medicion ? 'sin medición' : Math.round(x.pct_total_mostrado) + ' %'); }).join(', ')) + '">' +
      '<div class="gg-eje" aria-hidden="true"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>' +
      '<div class="gg-plano">' + linea(u.verde, 'meta', 'Meta') + linea(u.amarillo, 'min', 'Mínimo') +
        '<div class="gg-cols" style="--n:' + Math.max(filas.length, 1) + '">' + cols + '</div></div></div>';
  }
  var REGLA_MES = 'Cómo se calcula el %: entra todo lo que vence en el mes, en dos partes: las actividades del cargo (salen del descriptor de cargo; SIGSO las crea solas con su fecha: diarias, semanales o mensuales) y las tareas extra (las que asigna el Director o salen de las reuniones). En cada parte, cumplida a tiempo vale 100, con atraso 50 y lo que sigue sin cumplirse 0. El % del mes es el promedio de las dos; quien aún no tiene actividades del cargo, queda con el de las extra. Las tareas sin fecha no cuentan hasta tenerla.';
  // Fila de otra jefatura: solo su % (la competencia sana); sus tareas no se comparten.
  function filaPrivada(x) {
    var dif = x.diferencia === null || x.diferencia === undefined ? '' : '<span class="ct-dif">' + (x.diferencia > 0 ? '▲ +' : x.diferencia < 0 ? '▼ ' : '= ') + Math.round(x.diferencia) + ' vs. anterior</span>';
    return '<div class="ct-fila ct-fila--fv is-privada"><span class="ct-ava">' + esc(iniciales(x.nombre)) + '</span>' +
      '<span class="ct-nom"><b>' + esc(x.nombre) + '</b><span>' + esc(x.area || cargoDe(x.persona_id)) + '</span></span>' +
      '<span class="ct-fila__parte" data-et="Del cargo">' + pctParte(x.pct_fijas) + '</span>' +
      '<span class="ct-fila__parte" data-et="Extra">' + pctParte(x.pct_variables) + '</span>' +
      '<span class="ct-fila__pct">' + cifra(x.sin_medicion ? null : x.pct_total_mostrado, x.sin_medicion ? 'sin_medicion' : x.semaforo) + dif + '</span>' +
      '<span class="ct-privado">' + U.ico('candado', 14) + ' Sus tareas no se comparten: solo su %</span>' +
      '<span class="ct-flecha" aria-hidden="true"></span></div>';
  }
  // Barra y leyenda de lo del MES (lo mismo que mide el %).
  function barraMes(n) {
    var tot = n.q_total || 1;
    return '<span class="ct-barra" aria-hidden="true"><i class="ct-barra__ok" style="width:' + ((n.q_a_tiempo || 0) * 100 / tot) + '%"></i><i class="ct-barra__ojo" style="width:' + ((n.q_con_atraso || 0) * 100 / tot) + '%"></i><i class="ct-barra__mal" style="width:' + ((n.q_atrasadas || 0) * 100 / tot) + '%"></i></span>';
  }
  function leyendaMes(n) {
    if (!n.q_total) return n.total ? 'Nada le vence este mes' + (n.sin_fecha ? ' · ' + n.sin_fecha + ' sin fecha' : '') : 'Sin tareas asignadas';
    return (n.q_cumplidas || 0) + ' de ' + n.q_total + ' cumplidas este mes' + (n.q_atrasadas ? ' · ' + plural(n.q_atrasadas, 'vencida', 'vencidas') : '') + (n.q_pendientes ? ' · ' + n.q_pendientes + ' por cumplir' : '') + (n.sin_fecha ? ' · ' + n.sin_fecha + ' sin fecha' : '');
  }
  // Detalle del mes, como el reporte de cumplimiento de RLD: cuántas por estado, su % y la torta.
  function detalleMes(n, periodo) {
    var tot = n.q_total || 0;
    var filas = [['A tiempo', n.q_a_tiempo || 0, 'ok'], ['Con atraso', n.q_con_atraso || 0, 'ojo'], ['Vencidas sin cumplir', n.q_atrasadas || 0, 'mal'], ['Por cumplir (aún en plazo)', n.q_pendientes || 0, 'sin']];
    if (!tot) return '<p class="ct-vacio">No tiene tareas que venzan en ' + esc(nombreMes(periodo)) + '.</p>';
    var acum = 0;
    var cortes = filas.map(function (f) { var a = acum; acum += f[1] * 100 / tot; return 'var(--ct-t-' + f[2] + ') ' + a + '% ' + acum + '%'; }).join(', ');
    return '<div class="ct-mes"><table class="ct-mes__tabla"><thead><tr><th>Estado</th><th class="cj2-num">Tareas</th><th class="cj2-num">%</th></tr></thead><tbody>' +
      filas.map(function (f) { return '<tr class="ct-mes__f ct-mes__f--' + f[2] + '"><td>' + f[0] + '</td><td class="cj2-num">' + f[1] + '</td><td class="cj2-num">' + Math.round(f[1] * 1000 / tot) / 10 + ' %</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td>Total del mes</td><td class="cj2-num">' + tot + '</td><td class="cj2-num"></td></tr></tfoot></table>' +
      '<div class="ct-torta" role="img" aria-label="' + esc(filas.map(function (f) { return f[0] + ': ' + f[1]; }).join(', ')) + '" style="background: conic-gradient(' + cortes + ')"><span>' + Math.round((n.q_cumplidas || 0) * 100 / tot) + '%<small>cumplido</small></span></div></div>';
  }
  function semDe(p) { return p === null || p === undefined ? 'sin_medicion' : p >= 90 ? 'verde' : p >= 70 ? 'amarillo' : 'rojo'; }
  function cargoDe(email) { var p = personas().filter(function (x) { return x.email === email; })[0]; return p ? (p.cargo || '') : ''; }

  // ---------------------------------------------------------------- Ficha de una persona (y «Mis tareas»)
  function pintarPersona(email, propia) {
    var titulo = propia ? 'Mis tareas' : nombreDe(email);
    cargando(titulo);
    var t = turno_;
    api('cmpDetalleJefatura', { persona_email: email, periodo_id: periodo_ || mesHoy() }).then(function (r) {
      if (t !== turno_) return;
      var volver = propia ? '' : U.boton({ texto: 'Volver al resumen', icono: 'izquierda', variante: 'secundario', clase: 'js-cj-volver' });
      if (!r || !r.ok) { marco(titulo, '', volver, U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data, p = d.persona, n = d.resumen_tareas || {};
      var sem = d.sin_medicion ? 'sin_medicion' : d.semaforo;
      var comps = (d.componentes || []).filter(function (x) { return x.pct !== null && x.pct !== undefined; });
      var fv = d.formula === 'fijas_variables';
      var compDe = function (k) { return (d.componentes || []).filter(function (x) { return x.clave === k; })[0] || {}; };
      var parteFv = function (k, etq) {
        var x = compDe(k);
        return '<div class="ct-fv__p"><span>' + etq + '</span>' + pctParte(x.pct) + '<small>' + (x.n ? plural(x.n, 'tarea', 'tareas') : 'nada este mes') + '</small></div>';
      };
      var gentePct = compDe('equipo').pct;
      var partes = fv ? '<div class="ct-fv">' + parteFv('fijas', 'Del cargo') + parteFv('variables', 'Extra') + '</div>' +
          (p.es_jefatura && gentePct !== null && gentePct !== undefined ? '<p class="ct-partes">Su gente: ' + Math.round(gentePct) + ' % (se muestra, no suma)</p>' : '') :
        comps.length > 1 ? '<p class="ct-partes">' + comps.map(function (x) { return (x.clave === 'compromisos' ? 'Tareas' : x.clave === 'funciones' ? 'Funciones' : 'Su gente') + ' ' + Math.round(x.pct) + ' %'; }).join(' · ') + '</p>' : '';
      var lado = '<aside class="ct-card ct-lado">' +
        '<span class="ct-ava ct-ava--g">' + esc(iniciales(p.nombre)) + '</span><h2>' + esc(p.nombre) + '</h2><p class="ct-sub">' + esc([p.cargo, p.area].filter(Boolean).join(' · ')) + '</p>' +
        cifra(d.sin_medicion ? null : d.pct_total_mostrado, sem, 'ct-pct--g') +
        '<p class="ct-sub">' + esc(PALABRA[sem]) + ' · ' + esc(nombreMes(d.periodo)) + (d.provisional ? ' (en curso)' : ' (cerrado)') + '</p>' + partes +
        '<dl class="ct-dl"><dt>Cumplidas</dt><dd>' + (n.cumplidas || 0) + '</dd><dt>Atrasadas</dt><dd class="ct-mal">' + (n.atrasadas || 0) + '</dd><dt>Por venir</dt><dd>' + (n.por_venir || 0) + '</dd>' +
        '<dt>Sin fecha</dt><dd>' + (n.sin_fecha || 0) + '</dd><dt>Total asignadas</dt><dd>' + (n.total || 0) + '</dd></dl>' +
        '<p class="ct-regla">' + (fv ? 'El % del mes es el promedio de las actividades del cargo y las tareas extra. En cada parte, a tiempo vale 100, con atraso 50 y lo que sigue sin cumplirse 0.' : 'Entra todo lo que vence en el mes: a tiempo vale 100, con atraso 50 y lo que sigue sin cumplirse 0.') + '</p>' +
        '<div class="js-cj-trimestre"></div></aside>';
      var funciones = fijasHtml(d.plantillas || [], true) + ((d.funciones || []).length ? '<ul class="ct-funcs">' + d.funciones.map(function (f) {
        return '<li><b>' + esc(f.nombre || f.funcion || '') + '</b><span>' + (f.evalua ? Math.round(f.logro) + ' % de la meta' : esc(f.motivo || 'por definir')) + '</span></li>';
      }).join('') + '</ul>' : '');
      var delMes = (d.tareas || []).filter(function (c) { return c.periodo === d.periodo.id; });
      var visibles = soloMes_ ? delMes : (d.tareas || []);
      // Reunión 18-12: dos partes. Las actividades del cargo (descriptor) y las tareas extra.
      var delCargo = visibles.filter(function (c) { return c.tipo === 'fija'; });
      var extra = visibles.filter(function (c) { return c.tipo !== 'fija'; });
      var puedeMarcar = propia || roles().admin;
      var paraHoy = (d.tareas || []).filter(function (c) { return abierta(c) && (c.estado === 'vencido' || c.fecha_limite === ini_.hoy); });
      var hoyCargo = paraHoy.filter(function (c) { return c.tipo === 'fija'; }).length;
      var franjaHoy = puedeMarcar && propia ? '<div class="ct-hoy' + (paraHoy.length ? '' : ' is-libre') + '"><div class="ct-hoy__txt"><b>' + (paraHoy.length ? 'Para hoy: ' + plural(paraHoy.length, 'tarea', 'tareas') : 'Nada pendiente para hoy') + '</b>' +
          '<span>' + (paraHoy.length ? hoyCargo + ' del cargo · ' + (paraHoy.length - hoyCargo) + ' extra' + (paraHoy.some(function (c) { return c.estado === 'vencido'; }) ? ' · incluye atrasadas' : '') : 'Revisa lo que vence esta semana más abajo.') + '</span></div>' +
          (paraHoy.length ? U.boton({ texto: 'Marcar hechas', icono: 'check', variante: 'primario', clase: 'js-cj-varias', datos: { email: p.email } }) : '') + '</div>' : '';
      tareasFicha_ = d.tareas || [];
      var filtroMes = '<span class="ct-seg" role="group" aria-label="Qué tareas mostrar">' +
        '<button type="button" class="js-cj-solomes' + (soloMes_ ? '' : ' is-activa') + '" data-v="0" aria-pressed="' + !soloMes_ + '">Todas</button>' +
        '<button type="button" class="js-cj-solomes' + (soloMes_ ? ' is-activa' : '') + '" data-v="1" aria-pressed="' + soloMes_ + '">Las de ' + esc(nombreMes(d.periodo).replace(/ \d{4}$/, '')) + ' (' + delMes.length + ')</button></span>';
      var gente = (d.equipo || []).length ? '<div class="ct-filas">' + d.equipo.map(function (e) {
        var c = e.tareas || { total: 0, cumplidas: 0, atrasadas: 0, por_venir: 0, sin_fecha: 0 };
        return '<button type="button" class="ct-fila ct-fila--chica js-cj-detalle" data-email="' + esc(e.persona_id) + '"><span class="ct-ava">' + esc(iniciales(e.nombre)) + '</span>' +
          '<span class="ct-nom"><b>' + esc(e.nombre) + '</b><span>' + esc(leyenda(c)) + '</span></span>' +
          cifra(e.sin_datos || e.pct_persona === null || e.pct_persona === undefined ? null : e.pct_persona, e.sin_datos ? 'sin_medicion' : semDe(e.pct_persona)) + '<span class="ct-flecha" aria-hidden="true">' + U.ico('derecha', 18) + '</span></button>';
      }).join('') + '</div>' : '<p class="ct-vacio">Sin personas a cargo en el organigrama.</p>';
      var bloqueos = (d.bloqueos || []).length ? hoja({ titulo: 'Bloqueos', cuerpo: '<ul class="ct-lista">' + d.bloqueos.map(function (b) {
        return '<li><b>' + esc(b.codigo) + '</b> ' + esc(b.texto) + '<span>' + esc(b.responsable) + ' depende de ' + esc(b.bloqueado_por) + ': ' + esc(b.motivo) + ' (' + esc(b.estado === 'VALIDADO' ? 'validado' : b.estado === 'PENDIENTE' ? 'por validar' : 'rechazado') + ')</span></li>';
      }).join('') + '</ul>' }) : '';
      ultimaLista_ = visibles;
      var acciones = volver + navegadorMes() + ((d.tareas || []).length ? U.boton({ texto: 'Exportar planilla', icono: 'descargar', variante: 'secundario', clase: 'js-cj-exportar' }) : '') + (propia ? botonAgregar() : '');
      marco(titulo, propia ? 'Tus actividades del cargo y tus tareas extra. Marca la casilla cuando lo hagas y cuenta en una línea qué hiciste.' : esc([p.cargo, p.area].filter(Boolean).join(' · ')), acciones,
        '<div class="ct-ficha">' + lado + '<div class="ct-ficha__col">' +
        franjaHoy +
        hoja({ titulo: 'Actividades del cargo', n: delCargo.length, clase: 'ct-card--cargo', sub: 'las del día a día según el descriptor de cargo; SIGSO las crea solas con su fecha', accion: filtroMes,
          cuerpo: delCargo.length ? listaTareas(delCargo, p.email) : '<p class="ct-vacio">' + ((d.plantillas || []).length ? 'Nada pendiente por ahora.' : 'Todavía no tiene actividades del cargo: salen de su descriptor de cargo (pestaña «Descriptores de cargo»).') + '</p>' }) +
        hoja({ titulo: 'Tareas extra', n: extra.length, clase: 'ct-card--extra', sub: 'las que asigna el Director o salen de las reuniones', cuerpo: listaTareas(extra, p.email) }) +
        hoja({ titulo: 'Cumplimiento de ' + nombreMes(d.periodo), sub: 'las tareas que vencen en el mes, por estado', cuerpo: detalleMes(n, d.periodo) }) +
        hoja({ titulo: 'Qué actividades del cargo tiene', sub: 'cada una dice cada cuánto se repite; la carga el administrador desde el descriptor y la aprueba el Director', cuerpo: funciones,
          accion: gestiona() ? U.boton({ texto: 'Desde el descriptor', icono: 'documento', variante: 'secundario', sm: true, clase: 'js-cj-desc-abrir', datos: { email: p.email } }) + U.boton({ texto: 'Agregar a mano', icono: 'nueva', variante: 'fantasma', sm: true, clase: 'js-cj-pf-nueva', datos: { email: p.email } }) : '' }) +
        (p.es_jefatura ? hoja({ titulo: 'Su gente', sub: fv ? 'se muestra para seguirla; no suma al % de ' + esc(p.nombre.split(' ')[0]) : 'su cumplimiento también suma al de ' + esc(p.nombre.split(' ')[0]), cuerpo: gente }) : '') +
        bloqueos + '</div></div>');
      api('cmpPromedioTrimestral', { persona_email: p.email }).then(function (rt) {
        var caja = document.querySelector('#cj2 .js-cj-trimestre');
        if (!caja || t !== turno_ || !rt || !rt.ok) return;
        var x = rt.data;
        var hist = (x.historial || []).map(function (h) {
          var s = h.sin_medicion ? 'sin_medicion' : h.semaforo;
          return '<li><span>' + esc(nombreMes(h.periodo_id).replace(/ \d{4}$/, '')) + '</span>' + cifra(h.sin_medicion ? null : h.pct_total_mostrado, s) + '</li>';
        }).join('');
        caja.innerHTML = '<h3 class="ct-lado__h">Trimestre ' + esc(x.trimestre) + '</h3><p class="ct-trim">' + (x.sin_medicion ? 'Aún no hay meses cerrados.' : 'Promedio ' + Math.round(x.pct_mostrado) + ' % en ' + plural(x.meses, 'mes cerrado', 'meses cerrados') + '.') + '</p>' +
          (hist ? '<ol class="ct-hist">' + hist + '</ol>' : '');
      });
    });
  }

  // ---------------------------------------------------------------- Reuniones
  var abiertas_ = {};
  function pintarReuniones() {
    cargando('Reuniones');
    var t = turno_;
    api('cmpReuniones', {}).then(function (r) {
      if (t !== turno_ || vista_ !== 'reuniones' || detalle_) return;
      if (!r || !r.ok) { marco('Reuniones', '', botonAgregar(), U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data;
      var vistos = {};
      ultimaLista_ = [];
      d.reuniones.forEach(function (g) { g.tareas.forEach(function (c) { if (!vistos[c.compromiso_id]) { vistos[c.compromiso_id] = true; ultimaLista_.push(c); } }); });
      var lista = d.reuniones.length ? d.reuniones.map(function (g, i) {
        var n = g.conteo, abierta = !!abiertas_[g.nombre];
        var tareas = abierta ? '<ul class="ct-tareas ct-tareas--reu">' + g.tareas.map(function (c) {
          return tareaHtml(c, '').replace('<div class="ct-meta">', '<div class="ct-meta"><span class="ct-chip ct-chip--persona">' + esc(c.responsables.map(function (x) { return x.nombre; }).join(' y ')) + '</span>').replace(/<span class="ct-chip ct-chip--reu"[^>]*>[^<]*<\/span>/, '');
        }).join('') + '</ul>' : '';
        return '<div class="ct-reu' + (abierta ? ' is-abierta' : '') + '"><div class="ct-reu__fila"><div class="ct-reu__nom"><b>' + esc(g.nombre) + '</b><span>' + plural(n.total, 'tarea', 'tareas') + ' · ' + esc(g.personas.join(', ')) + '</span></div>' +
          cifra(n.pct, semDe(n.pct)) +
          '<span class="ct-fila__barra">' + barra(n) + '<span class="ct-leyenda">' + esc(leyenda(n)) + '</span></span>' +
          (g.minuta_id ? U.boton({ texto: 'Ver minuta', icono: 'documento', variante: 'fantasma', sm: true, clase: 'js-cj-minuta', datos: { id: g.minuta_id } }) : '') +
          U.boton({ texto: abierta ? 'Ocultar tareas' : 'Ver tareas', variante: 'secundario', sm: true, clase: 'js-cj-reu', datos: { i: i } }) + '</div>' + tareas + '</div>';
      }).join('') : '<p class="ct-vacio">Todavía no hay tareas. ' + (gestiona() ? 'Agrégalas con «Agregar tareas de una reunión».' : '') + '</p>';
      reuniones_ = d.reuniones;
      var minutas = gestiona() && d.minutas.length ? hoja({ titulo: 'Minutas de SIGSO', sub: 'trae los acuerdos de una minuta antigua (Reuniones › Minutas) como tareas; no se repiten los ya traídos. En las nuevas, marca «Se mide en Cumplimiento» en cada acuerdo', cuerpo:
        '<ul class="ct-lista">' + d.minutas.map(function (m) {
          var faltan = m.acuerdos - m.ya_traidos;
          return '<li class="ct-lista__fila"><div><b>' + esc(m.correlativo + ' · ' + m.titulo) + '</b><span>' + esc(m.fecha ? fechaLarga(m.fecha) : '') + ' · ' + plural(m.acuerdos, 'acuerdo', 'acuerdos') + (m.ya_traidos ? ' · ' + m.ya_traidos + ' ya traídos' : '') + '</span></div>' +
            (faltan > 0 ? U.boton({ texto: 'Traer acuerdos', icono: 'descargar', variante: 'secundario', sm: true, clase: 'js-cj-traer', datos: { id: m.minuta_id } }) : '<span class="ct-estado ct-estado--ok">Todo traído</span>') + '</li>';
        }).join('') + '</ul>' }) : '';
      var acciones = (ultimaLista_.length ? U.boton({ texto: 'Exportar planilla', icono: 'descargar', variante: 'secundario', clase: 'js-cj-exportar' }) : '') + botonAgregar();
      marco('Reuniones', 'Cada reunión con lo que se acordó y cuánto se ha cumplido (de lo que ya venció).', acciones,
        hoja({ titulo: 'Tareas por reunión', n: d.reuniones.length, cuerpo: '<div class="ct-reus">' + lista + '</div>' }) + minutas);
    });
  }
  var reuniones_ = [];
  var tareasFicha_ = [];

  // ---------------------------------------------------------------- Por aprobar
  function pintarResolver() {
    cargando('Por aprobar');
    var t = turno_;
    Promise.all([api('cmpListarCompromisos', {}), api('cmpPlantillasFijas', {})]).then(function (rr) {
      var r = rr[0];
      var pfs = rr[1] && rr[1].ok ? rr[1].data.plantillas.filter(function (x) { return x.estado === 'PENDIENTE'; }) : [];
      if (t !== turno_ || vista_ !== 'resolver' || detalle_) return;
      if (!r || !r.ok) { marco('Por aprobar', '', '', U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var reprogs = [], bloqueos = [], borradores = [];
      r.data.compromisos.forEach(function (c) {
        c.reprogramaciones.filter(function (x) { return x.estado === 'PENDIENTE'; }).forEach(function (x) { reprogs.push({ c: c, x: x }); });
        c.bloqueos.filter(function (b) { return b.estado === 'PENDIENTE'; }).forEach(function (b) { bloqueos.push({ c: c, b: b }); });
        if (c.estado === 'borrador') borradores.push(c);
      });
      function fila(c, pedido, botones) {
        return '<li class="ct-lista__fila"><div><button type="button" class="ct-tarea__t js-cj-ficha" data-id="' + esc(c.compromiso_id) + '">' + esc(c.texto) + '</button>' +
          '<span>' + esc(c.codigo) + ' · ' + esc(c.responsables.map(function (x) { return x.nombre; }).join(' y ')) + '</span><span class="ct-pedido">' + pedido + '</span></div><div class="ct-botones">' + botones + '</div></li>';
      }
      var htmlR = reprogs.map(function (p) {
        return fila(p.c, 'Pide pasar del <b>' + esc(fecha(p.x.fecha_anterior)) + '</b> al <b>' + esc(fecha(p.x.fecha_nueva)) + '</b> (n.º ' + p.x.numero + '): ' + esc(p.x.motivo),
          U.boton({ texto: 'Aprobar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-rep-ok', datos: { id: p.x.reprogramacion_id } }) +
          U.boton({ texto: 'Rechazar', variante: 'secundario', sm: true, clase: 'js-cj-rep-no', datos: { id: p.x.reprogramacion_id } }));
      }).join('');
      var htmlB = bloqueos.map(function (p) {
        return fila(p.c, esc(nombreDe(p.b.responsable_email)) + ' dice que depende de <b>' + esc(p.b.bloqueado_por) + '</b>: ' + esc(p.b.motivo),
          U.boton({ texto: 'Validar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-blq-ok', datos: { id: p.b.bloqueo_id } }) +
          U.boton({ texto: 'Rechazar', variante: 'secundario', sm: true, clase: 'js-cj-blq-no', datos: { id: p.b.bloqueo_id } }));
      }).join('');
      var htmlS = borradores.map(function (c) {
        return fila(c, esc(c.motivo_estado || 'Le falta la fecha.'), gestiona() ? U.boton({ texto: 'Ponerle fecha', icono: 'editar', variante: 'secundario', sm: true, clase: 'js-cj-editar', datos: { id: c.compromiso_id } }) : '');
      }).join('');
      var cuerpo = (reprogs.length + bloqueos.length + pfs.length === 0 ? '<div class="ct-card"><p class="ct-vacio">' + U.ico('check', 16) + ' Nada esperando aprobación.</p></div>' : '') +
        (pfs.length ? hoja({ titulo: 'Actividades del cargo nuevas o cambiadas', n: pfs.length, sub: 'salen del descriptor de cargo; al aprobarlas SIGSO crea la tarea con su fecha', cuerpo: fijasHtml(pfs, false, true) }) : '') +
        (reprogs.length ? hoja({ titulo: 'Pedidos de más plazo', n: reprogs.length, cuerpo: '<ul class="ct-lista">' + htmlR + '</ul>' }) : '') +
        (bloqueos.length ? hoja({ titulo: 'Bloqueos («depende de otra persona»)', n: bloqueos.length, cuerpo: '<ul class="ct-lista">' + htmlB + '</ul>' }) : '') +
        (borradores.length ? hoja({ titulo: 'Tareas sin fecha', n: borradores.length, sub: 'no cuentan en el % hasta tener fecha y responsable con cuenta', cuerpo: '<ul class="ct-lista">' + htmlS + '</ul>' }) : '');
      marco('Por aprobar', 'Lo resuelve el Director o el administrador; nadie aprueba lo propio.', '', cuerpo);
    });
  }

  // ---------------------------------------------------------------- Exportar planilla (lo que se está viendo)
  var ultimaLista_ = [];
  function exportarPlanilla() {
    var col = ['Código', 'Tipo', 'Tarea', 'Responsables', 'Reunión', 'Fecha límite', 'Fecha original', 'Estado', 'Mes en que cuenta', 'Cumplida el', 'Más plazo aprobado'];
    function celda(v) { v = String(v == null ? '' : v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var filas = ultimaLista_.map(function (c) {
      return [c.codigo, c.tipo === 'fija' ? 'Del cargo' + (c.frecuencia ? ' (' + c.frecuencia + ')' : '') : 'Extra', c.texto, c.responsables.map(function (x) { return x.nombre; }).join(' y '), c.origen_ref || '', c.fecha_limite || '', c.fecha_limite_original || '',
        (ESTADO[c.estado] || [c.estado])[0], c.periodo || '', c.fecha_cierre_real ? String(c.fecha_cierre_real).slice(0, 10) : '', (c.reprogramaciones || []).filter(function (x) { return x.estado === 'APROBADA'; }).length].map(celda).join(';');
    });
    var blob = new Blob(['﻿' + [col.join(';')].concat(filas).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tareas-' + (ini_.hoy || 'hoy') + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------------------------------------------------------------- Agregar tareas de una reunión
  // Filas editables (tarea · responsable · segundo responsable · fecha) y un atajo para pegar varias líneas.
  function filaAgregar(x) {
    x = x || {};
    return '<div class="ct-af js-cj-af"><input class="sx2-input" name="texto" maxlength="400" placeholder="Qué hay que entregar (verbo + resultado)" value="' + esc(x.texto || '') + '">' +
      '<select class="sx2-input" name="r1" aria-label="Responsable">' + opcionesPersonas(x.r1 || '', false, 'Responsable…') + '</select>' +
      '<select class="sx2-input" name="r2" aria-label="Segundo responsable">' + opcionesPersonas(x.r2 || '', false, '+ otro (opcional)') + '</select>' +
      '<input class="sx2-input" type="date" name="fecha" min="' + hoyIso() + '" value="' + esc(x.fecha || '') + '" aria-label="Fecha límite">' +
      '<button type="button" class="ct-af__x js-cj-af-quitar" aria-label="Quitar fila">' + '×' + '</button></div>';
  }
  // «Enviar la cotización · Lisseth · 22-12» → fila. Reconoce nombres por su primera palabra y fechas d-m, d/m o aaaa-mm-dd.
  function leerLinea(linea) {
    var partes = linea.split(/\s+[·|;]\s+|\t|\s+-\s+(?=[A-ZÁÉÍÓÚÑ0-9])/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!partes.length) return null;
    var x = { texto: partes[0] };
    partes.slice(1).forEach(function (p) {
      var f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p) || null, g = /^(\d{1,2})[-\/](\d{1,2})(?:[-\/](\d{2,4}))?$/.exec(p);
      if (f) { x.fecha = p; return; }
      if (g) {
        var hoy = ini_.hoy, anio = g[3] ? (g[3].length === 2 ? '20' + g[3] : g[3]) : hoy.slice(0, 4);
        var iso = anio + '-' + ('0' + g[2]).slice(-2) + '-' + ('0' + g[1]).slice(-2);
        if (!g[3] && iso < hoy) iso = (Number(anio) + 1) + iso.slice(4);
        x.fecha = iso; return;
      }
      p.split(/\s*(?:,|\by\b)\s*/).filter(Boolean).forEach(function (nom) {
        var clave = nom.toLowerCase().split(' ')[0];
        var q = personas().filter(function (pp) { return pp.nombre.toLowerCase().split(' ')[0] === clave; })[0];
        if (q) { if (!x.r1) x.r1 = q.email; else if (!x.r2 && q.email !== x.r1) x.r2 = q.email; }
      });
    });
    return x;
  }
  function panelAgregar() {
    var nombres = (reuniones_ || []).map(function (g) { return g.nombre; });
    var d = U.drawer({
      titulo: 'Agregar tareas de una reunión',
      cuerpo: '<div class="ct-agregar"><p class="ct-sub">Cada acuerdo queda como tarea de su responsable, ligada a la reunión donde se dijo. A cada uno le llega un correo con lo suyo.</p>' +
        U.campo('Reunión', '<input class="sx2-input js-cj-af-reu" list="ct-reus" placeholder="Reunión semanal · viernes 18-12" value="">' +
          '<datalist id="ct-reus">' + nombres.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>') +
        '<div class="ct-af ct-af--cab"><span>Tarea</span><span>Responsable</span><span>Segundo (opcional)</span><span>Fecha límite</span><span></span></div>' +
        '<div class="js-cj-af-filas">' + filaAgregar() + filaAgregar() + filaAgregar() + '</div>' +
        U.boton({ texto: 'Otra fila', icono: 'nueva', variante: 'secundario', sm: true, clase: 'js-cj-af-mas' }) +
        '<details class="ct-pegar"><summary>Pegar varias líneas de una vez</summary><p class="ct-sub">Una por línea: <b>tarea · responsable · fecha</b>. Ejemplo: «Enviar la cotización a Precon · Lisseth · 22-12». Dos responsables: «Camila y Lisseth».</p>' +
        '<textarea class="sx2-input js-cj-af-texto" rows="5"></textarea>' + U.boton({ texto: 'Pasar a las filas', variante: 'secundario', sm: true, clase: 'js-cj-af-leer' }) + '</details>' +
        '<p class="ct-sub ct-sub--chica">Sin fecha quedan como «sin fecha» y no cuentan en el % hasta tenerla. Las fechas no pueden ser anteriores a hoy.</p><div class="js-cj-af-error"></div></div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + U.boton({ texto: 'Crear tareas', icono: 'check', variante: 'primario', clase: 'js-cj-af-ok' })
    });
    d.el.classList.add('sx2-drawer--ancho');
    var filas = d.el.querySelector('.js-cj-af-filas');
    d.el.addEventListener('click', function (ev) {
      if (ev.target.closest('.js-cj-af-mas')) { filas.insertAdjacentHTML('beforeend', filaAgregar()); return; }
      var q = ev.target.closest('.js-cj-af-quitar'); if (q) { q.closest('.js-cj-af').remove(); return; }
      if (ev.target.closest('.js-cj-af-leer')) {
        var lineas = d.el.querySelector('.js-cj-af-texto').value.split(/\r?\n/).map(function (l) { return l.replace(/^[\s•\-*\d.)]+/, '').trim(); }).filter(Boolean);
        var leidas = lineas.map(leerLinea).filter(Boolean);
        filas.querySelectorAll('.js-cj-af').forEach(function (f) { if (!f.querySelector('[name=texto]').value.trim()) f.remove(); });
        filas.insertAdjacentHTML('beforeend', leidas.map(filaAgregar).join(''));
        d.el.querySelector('.js-cj-af-texto').value = '';
        d.el.querySelector('.ct-pegar').open = false;
        aviso(plural(leidas.length, 'línea pasada', 'líneas pasadas') + ' a las filas: revisa responsables y fechas.');
        return;
      }
      if (ev.target.closest('.js-cj-af-ok')) {
        var err = d.el.querySelector('.js-cj-af-error');
        var origen = d.el.querySelector('.js-cj-af-reu').value.trim();
        var tareas = [], faltan = [];
        filas.querySelectorAll('.js-cj-af').forEach(function (f, i) {
          var tx = f.querySelector('[name=texto]').value.trim();
          if (!tx) return;
          var r1 = f.querySelector('[name=r1]').value, r2 = f.querySelector('[name=r2]').value;
          if (!r1) faltan.push(i + 1);
          tareas.push({ texto: tx, responsables: [r1, r2 && r2 !== r1 ? r2 : ''].filter(Boolean), fecha_limite: f.querySelector('[name=fecha]').value });
        });
        if (!origen) { err.innerHTML = '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div>Indica de qué reunión salen.</div></div>'; return; }
        if (!tareas.length) { err.innerHTML = '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div>Escribe al menos una tarea.</div></div>'; return; }
        if (faltan.length) { err.innerHTML = '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div>Falta el responsable en la fila ' + faltan.join(', ') + '.</div></div>'; return; }
        var b = ev.target.closest('.js-cj-af-ok'); b.disabled = true;
        api('cmpCrearVarios', { origen_ref: origen, tareas: tareas }).then(function (r) {
          b.disabled = false;
          if (!r || !r.ok) { err.innerHTML = '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div>' + esc((r && r.message) || 'No se pudo.') + '</div></div>'; return; }
          aviso(plural(r.data.creadas.length, 'tarea creada', 'tareas creadas') + ' de «' + origen + '».');
          d.cerrar(true); recargarTodo();
        });
      }
    });
  }
  // Traer acuerdos de una minuta: se ve cada acuerdo con su casilla. Vienen
  // marcados los nuevos; los parecidos a una tarea que ya existe, sin marcar.
  function traerMinuta(id) {
    api('cmpTraerMinuta', { minuta_id: id, simular: true }).then(function (r) {
      if (!r || !r.ok) return respuestaError(r);
      var x = r.data;
      var filas = x.acuerdos.map(function (a) {
        var notas = [];
        if (a.parecida_a) notas.push('<span class="ct-chip ct-chip--ojo">Parecida a ' + esc(a.parecida_a.codigo) + '</span> <span class="ct-cod">«' + esc(a.parecida_a.texto) + '»</span>');
        if (a.hecho_en) notas.push('<span class="ct-chip ct-chip--ok">Hecho el ' + esc(fecha(a.hecho_en)) + ': entra cumplida</span>');
        if (a.fecha_pasada) notas.push('<span class="ct-chip ct-chip--gris">Su fecha (' + esc(fecha(a.fecha_pasada)) + ') ya pasó: entra sin fecha</span>');
        if (a.quedan_fuera && a.quedan_fuera.length) notas.push('<span class="ct-cod">No entra en la tarea: ' + esc(a.quedan_fuera.join(', ')) + '</span>');
        return '<label class="ct-traer"><input type="checkbox" class="js-cj-tm" value="' + esc(a.compromiso_id) + '"' + (a.sugerido ? ' checked' : '') + '>' +
          '<span><b>' + esc(a.texto) + '</b><span class="ct-meta"><span class="ct-chip ct-chip--persona">' + esc(a.responsables.join(' y ')) + '</span>' +
          '<span class="ct-fecha' + (a.fecha_limite ? '' : ' ct-fecha--sin') + '">' + (a.fecha_limite ? esc(fecha(a.fecha_limite)) : 'sin fecha') + '</span></span>' +
          (notas.length ? '<span class="ct-meta">' + notas.join(' ') + '</span>' : '') + '</span></label>';
      }).join('');
      var omit = x.omitidos.length ? '<details class="ct-pegar"><summary>No se pueden traer (' + x.omitidos.length + ')</summary><ul class="ct-lista">' +
        x.omitidos.map(function (o) { return '<li>' + esc(o.texto) + '<span>' + esc(o.motivo) + '</span></li>'; }).join('') + '</ul></details>' : '';
      var d = U.drawer({
        titulo: 'Traer acuerdos de la minuta',
        cuerpo: '<div class="ct-agregar"><p class="ct-sub">' + esc(x.origen_ref) + (x.ya_traidos ? ' · ya traídos antes: ' + x.ya_traidos : '') + '</p>' +
          (x.acuerdos.length ? '<p class="ct-sub ct-sub--chica">Marca los que pasan a ser tareas. Lo ya hecho en la minuta entra cumplido, con el día en que se hizo, y cuenta en el %. Los parecidos a una tarea que ya existe vienen sin marcar, para no contarlos dos veces. Por lo pendiente, a cada responsable le llega un correo.</p>' + filas
            : '<p class="ct-vacio">No quedan acuerdos pendientes por traer.</p>') + omit + '<div class="js-cj-tm-error"></div></div>',
        pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) +
          (x.acuerdos.length ? U.boton({ texto: 'Traer marcados', icono: 'check', variante: 'primario', clase: 'js-cj-tm-ok' }) : '')
      });
      d.el.classList.add('sx2-drawer--ancho');
      function marcados() { return Array.prototype.map.call(d.el.querySelectorAll('.js-cj-tm:checked'), function (c) { return c.value; }); }
      function contar() { var b = d.el.querySelector('.js-cj-tm-ok'); if (b) { var n = marcados().length; b.disabled = !n; b.lastChild.textContent = n ? 'Traer ' + n : 'Marca al menos uno'; } }
      contar();
      d.el.addEventListener('change', function (ev) { if (ev.target.closest('.js-cj-tm')) contar(); });
      d.el.addEventListener('click', function (ev) {
        var b = ev.target.closest('.js-cj-tm-ok'); if (!b) return;
        var ids = marcados(); if (!ids.length) return;
        b.disabled = true;
        api('cmpTraerMinuta', { minuta_id: id, ids: ids }).then(function (r2) {
          b.disabled = false;
          if (!r2 || !r2.ok) { d.el.querySelector('.js-cj-tm-error').innerHTML = '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div>' + esc((r2 && r2.message) || 'No se pudo.') + '</div></div>'; return; }
          aviso(plural(r2.data.creadas.length, 'tarea traída', 'tareas traídas') + ' de «' + r2.data.origen_ref + '».');
          d.cerrar(true); recargarTodo();
        });
      });
    });
  }
  function formDerivar(id) {
    api('cmpGetCompromiso', { compromiso_id: id }).then(function (r) {
      if (!r || !r.ok) return respuestaError(r);
      var c = r.data, yo = roles().email;
      var mias = c.responsables.filter(function (x) { return x.email === yo; });
      var de = mias.length ? mias[0].email : '';
      var ya = c.responsables.map(function (x) { return x.email; });
      var opciones = personas().filter(function (p) { return ya.indexOf(p.email) === -1; }).map(function (p) { return '<option value="' + esc(p.email) + '">' + esc(p.nombre) + (p.tiene_cuenta ? '' : ' (sin cuenta)') + '</option>'; }).join('');
      formAccion('Derivar la tarea',
        '<p class="ct-nota">' + U.ico('info', 14) + ' «' + esc(c.texto) + '». Desde ahora cuenta en el % de quien la recibe y le llega un correo. Antes de vacaciones, deja tus tareas cumplidas o derivadas.</p>' +
        (!de && c.responsables.length > 1 ? U.campo('De', '<select class="sx2-input" name="de">' + c.responsables.map(function (x) { return '<option value="' + esc(x.email) + '">' + esc(x.nombre) + '</option>'; }).join('') + '</select>') : '') +
        U.campo('A quién', '<select class="sx2-input" name="a" required><option value="">Elige…</option>' + opciones + '</select>') +
        U.campo('Motivo', textarea('motivo', 'Por ejemplo: vacaciones del 4 al 18 de enero', true)),
        'cmpDerivarCompromiso', function (dd) {
          if (!dd.a) return 'Elige a quién se la derivas.';
          return { compromiso_id: id, a_email: dd.a, de_email: dd.de || de || (c.responsables[0] && c.responsables[0].email), motivo: dd.motivo };
        }, 'Tarea derivada.', 'Derivar');
    });
  }

  // ---------------------------------------------------------------- Tareas fijas del cargo (2026-12-17)
  // Reunión de jefaturas 15-12: las fijas salen del descriptor de cargo, las
  // carga el administrador, las aprueba el Director y SIGSO crea cada mes la
  // tarea con su fecha. Se miden aparte de las variables (dos %).
  var REGLAS = [['diaria', 'Cada día hábil'], ['dia_mes', 'Un día fijo del mes'], ['ultimo_habil', 'El último día hábil del mes'], ['dia_habil', 'Un día hábil del mes (1.º, 2.º, …)'], ['semanal', 'Cada semana']];
  var DIAS_SEM = [['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes']];
  function tonoTareaFija(e) { return e === 'cumplido_a_tiempo' ? 'ok' : e === 'cumplido_con_atraso' ? 'ojo' : e === 'vencido' ? 'mal' : 'gris'; }
  // conMes: lo que le tocó en el mes (ficha); conPersona: agrupada por persona (Ajustes y Por aprobar).
  function fijasHtml(lista, conMes, conPersona) {
    if (!lista.length) return '<p class="ct-vacio">' + (conPersona ? 'Todavía no hay actividades del cargo.' : 'Todavía no tiene actividades del cargo.') +
      ' Salen del descriptor de cargo (Calidad › Personas): las pasa el administrador desde la pestaña «Descriptores de cargo» y las aprueba el Director. Desde ese momento SIGSO crea la tarea con su fecha (diaria, semanal o mensual) y cuenta en el % «Del cargo».</p>';
    var ultima = null;
    return '<ul class="ct-fijas">' + lista.map(function (x) {
      plantillas_[x.plantilla_id] = x;
      var cab = conPersona && x.persona_email !== ultima ? '<li class="ct-fijas__persona">' + esc(x.persona) + '</li>' : '';
      ultima = x.persona_email;
      var estado = x.estado === 'PENDIENTE' ? '<span class="ct-chip ct-chip--ojo">Espera al Director</span>' :
        x.estado === 'RECHAZADA' ? '<span class="ct-chip ct-chip--mal">No aprobada' + (x.motivo_rechazo ? ': ' + esc(x.motivo_rechazo) : '') + '</span>' : '';
      var mes;
      if (conMes) {
        mes = (x.del_mes || []).length ? x.del_mes.map(function (o) {
          return '<button type="button" class="ct-chip ct-chip--' + tonoTareaFija(o.estado) + ' js-cj-ficha" data-id="' + esc(o.compromiso_id) + '">' + esc(fecha(o.fecha_limite)) + ' · ' + esc((ESTADO[o.estado] || [o.estado])[0]) + '</button>';
        }).join('') : '<span class="ct-fijas__nada">' + (x.estado === 'APROBADA' ? 'Nada este mes' : 'Sin tareas hasta que se apruebe') + '</span>';
      } else {
        mes = x.estado === 'APROBADA' && (x.proximas || []).length ? '<span class="ct-fijas__nada">Próximas: ' + x.proximas.map(function (f) { return esc(fecha(f)); }).join(' · ') + '</span>' : '';
      }
      var acc = '';
      if (roles().director && x.estado === 'PENDIENTE') acc += U.boton({ texto: 'Aprobar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-pf-ok', datos: { id: x.plantilla_id } }) +
        U.boton({ texto: 'No aprobar', variante: 'secundario', sm: true, clase: 'js-cj-pf-no', datos: { id: x.plantilla_id } });
      if (gestiona()) acc += '<span class="ct-acc"><button type="button" class="js-cj-pf-ed" data-id="' + esc(x.plantilla_id) + '">Editar</button><button type="button" class="js-cj-pf-baja" data-id="' + esc(x.plantilla_id) + '">Dar de baja</button></span>';
      return cab + '<li class="ct-fijas__i"><div class="ct-fijas__txt"><b>' + esc(x.texto) + '</b><span>' + esc(x.regla_texto) +
        (x.vigente_desde && x.vigente_desde > mesHoy() ? ' · desde ' + esc(nombreMes(x.vigente_desde)) : '') + (x.fuente ? ' · ' + esc(x.fuente) : '') + '</span>' + estado + '</div>' +
        '<div class="ct-fijas__mes">' + mes + '</div><div class="ct-fijas__acc">' + acc + '</div></li>';
    }).join('') + '</ul>';
  }
  function formFija(previa, email) {
    var x = previa || {};
    var correo = x.persona_email || email || '';
    var meses = [mesHoy(), idMes(mesHoy(), 1), idMes(mesHoy(), 2)];
    if (x.vigente_desde && meses.indexOf(x.vigente_desde) === -1) meses.unshift(x.vigente_desde);
    var regla = x.regla || 'dia_mes';
    var opc = function (lista, sel) { return lista.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(sel) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); };
    U.formulario({
      titulo: previa ? 'Editar actividad del cargo' : 'Nueva actividad del cargo', ancho: true,
      boton: previa ? 'Guardar' : roles().director ? 'Guardar y aprobar' : 'Proponer al Director',
      campos: '<p class="cj2-nota">' + U.ico('info', 14) + ' ' + (roles().director ? 'Como Director, queda aprobada al guardarla.' : 'Queda esperando la aprobación del Director (si cambias la tarea, la persona o la fecha de una aprobada, vuelve a esperarla).') +
          ' Desde que se aprueba, SIGSO crea cada mes la tarea con su fecha; una fecha que ya pasó no se crea.</p>' +
        U.campo('Persona', '<select class="sx2-input" name="persona_email" required>' + opcionesPersonas(correo, false, 'Elige…') + '</select>') +
        '<div class="js-cj-pf-sug"></div>' +
        U.campo('Tarea', '<input class="sx2-input" name="texto" maxlength="300" required placeholder="Verbo + resultado: «Enviar la planilla de apertura del mes»" value="' + esc(x.texto || '') + '">', 'Cada mes se crea con el nombre del mes al final («… · enero 2027»).') +
        '<div class="cj2-form-fila">' + U.campo('Cuándo vence', '<select class="sx2-input" name="regla">' + opc(REGLAS, regla) + '</select>') +
          '<div class="js-cj-pf-dia">' + U.campo('Día del mes', '<input class="sx2-input" type="number" name="dia" min="1" max="31" step="1" value="' + esc(regla === 'semanal' ? '' : (x.dia || '')) + '">') + '</div>' +
          '<div class="js-cj-pf-sem">' + U.campo('Día de la semana', '<select class="sx2-input" name="dia_sem">' + opc(DIAS_SEM, regla === 'semanal' ? x.dia : '1') + '</select>') + '</div></div>' +
        '<div class="cj2-form-fila"><div class="js-cj-pf-aj">' + U.campo('Si cae en un día no hábil', '<select class="sx2-input" name="ajuste">' +
          opc([['', 'Lo habitual (mes: el hábil anterior; semana: el siguiente)'], ['antes', 'El hábil anterior'], ['despues', 'El hábil siguiente'], ['ninguno', 'Dejarla ese mismo día']], x.ajuste || '') + '</select>') + '</div>' +
          U.campo('Rige desde', '<select class="sx2-input" name="desde">' + opc(meses.map(function (m) { return [m, nombreMes(m)]; }), x.vigente_desde || mesHoy()) + '</select>') + '</div>' +
        U.campo('Detalle (opcional)', '<textarea class="sx2-input" name="detalle" rows="2" placeholder="Qué se entrega y a quién">' + esc(x.detalle || '') + '</textarea>') +
        U.campo('Sale de (opcional)', '<input class="sx2-input" name="fuente" maxlength="200" placeholder="Descriptor de cargo Jefa de RR.HH., función 3" value="' + esc(x.fuente || '') + '">'),
      alMontar: function (form) {
        var cargo = '';
        function verRegla() {
          var r = form.querySelector('[name=regla]').value;
          form.querySelector('.js-cj-pf-dia').hidden = !(r === 'dia_mes' || r === 'dia_habil');
          form.querySelector('.js-cj-pf-sem').hidden = r !== 'semanal';
          form.querySelector('.js-cj-pf-aj').hidden = !(r === 'dia_mes' || r === 'semanal');
          form.querySelector('.js-cj-pf-dia .sx2-campo__et').textContent = r === 'dia_habil' ? 'N.º de día hábil (1 a 23)' : 'Día del mes (1 a 31)';
        }
        function sugerencias() {
          var e = form.querySelector('[name=persona_email]').value;
          var caja = form.querySelector('.js-cj-pf-sug');
          caja.innerHTML = '';
          if (!e || previa) return;
          api('cmpPlantillasFijas', { persona_email: e }).then(function (r) {
            if (!r || !r.ok || !r.data.sugerencias || form.querySelector('[name=persona_email]').value !== e) return;
            var s = r.data.sugerencias;
            if (!s.descriptor) { caja.innerHTML = '<p class="cj2-nota">' + U.ico('info', 14) + ' Esta persona no tiene descriptor de cargo vigente en Calidad › Personas: escribe la tarea a mano.</p>'; return; }
            cargo = s.descriptor.cargo || '';
            caja.innerHTML = '<div class="ct-sug"><span class="ct-sug__t">Funciones de su descriptor de cargo' + (cargo ? ' (' + esc(cargo) + (s.descriptor.version ? ', versión ' + esc(s.descriptor.version) : '') + ')' : '') + '. Elige la que se repite con fecha para copiarla:</span>' +
              '<div class="ct-sug__l">' + (s.funciones.length ? s.funciones.map(function (f) {
                return '<button type="button" class="ct-sug__b js-cj-pf-usar' + (f.ya_es_fija ? ' is-ya' : '') + '" data-t="' + esc(f.texto) + '"' + (f.ya_es_fija ? ' title="Ya hay una tarea fija parecida"' : '') + '>' + esc(f.texto) + '</button>';
              }).join('') : '<span class="ct-fijas__nada">El descriptor no tiene funciones escritas.</span>') + '</div></div>';
          });
        }
        form.querySelector('[name=regla]').addEventListener('change', verRegla);
        form.querySelector('[name=persona_email]').addEventListener('change', sugerencias);
        form.addEventListener('click', function (ev) {
          var b = ev.target.closest('.js-cj-pf-usar');
          if (!b) return;
          ev.preventDefault();
          form.querySelector('[name=texto]').value = b.getAttribute('data-t');
          if (!form.querySelector('[name=fuente]').value) form.querySelector('[name=fuente]').value = 'Descriptor de cargo' + (cargo ? ' ' + cargo : '');
          form.querySelector('[name=texto]').focus();
        });
        verRegla();
        sugerencias();
      },
      preparar: function (d) {
        if (!d.persona_email) return 'Elige a la persona.';
        var dia = d.regla === 'semanal' ? d.dia_sem : d.regla === 'ultimo_habil' || d.regla === 'diaria' ? '' : d.dia;
        if ((d.regla === 'dia_mes' || d.regla === 'dia_habil') && !(Number(dia) >= 1)) return 'Indica el día.';
        return { plantilla_id: x.plantilla_id || '', persona_email: d.persona_email, texto: d.texto, detalle: d.detalle, regla: d.regla, dia: Number(dia) || '',
          ajuste: d.regla === 'ultimo_habil' || d.regla === 'dia_habil' || d.regla === 'diaria' ? '' : d.ajuste, vigente_desde: d.desde, fuente: d.fuente };
      },
      enviar: function (d) { if (!d.plantilla_id) delete d.plantilla_id; return api('cmpGuardarPlantillaFija', d); },
      aviso: function (r) {
        var v = r.data || {};
        if (v.estado !== 'APROBADA') return 'Actividad del cargo guardada: es tuya, así que la aprueba el Director.';
        return 'Actividad del cargo aprobada' + (v.tareas_nuevas ? ': se ' + (v.tareas_nuevas === 1 ? 'creó 1 tarea' : 'crearon ' + v.tareas_nuevas + ' tareas') + ' con fecha' : '') + '.' +
          ((v.proximas || []).length ? ' Próxima: ' + fecha(v.proximas[0]) + '.' : '');
      },
      listo: recargarTodo
    });
  }

  // ---------------------------------------------------------------- Descriptores de cargo (2026-12-20, reunión 18-12)
  // «Dos partes del %: actividades diarias según el descriptor de cargo y
  // tareas extra». Aquí se ve quién tiene descriptor (Calidad › Personas) y
  // qué funciones ya son actividades del cargo; la gestión las convierte.
  var ESTADO_DESC = {
    sin_ficha: ['Sin ficha en Calidad', 'mal', 'Crear su ficha en Calidad › Personas y cargar su descriptor.'],
    sin_descriptor: ['Falta el descriptor', 'mal', 'Cargar su descriptor de cargo en Calidad › Personas.'],
    sin_funciones: ['Descriptor sin funciones', 'ojo', 'Su descriptor no tiene funciones escritas: completarlo.'],
    sin_actividades: ['Sin actividades', 'ojo', 'Tiene descriptor: falta pasar sus funciones a actividades del cargo.'],
    parcial: ['En parte', 'ojo', 'Quedan funciones del descriptor sin pasar a actividades.'],
    completo: ['Al día', 'ok', 'Todas sus funciones que se repiten ya son actividades del cargo.']
  };
  function pintarDescriptores() {
    cargando('Descriptores de cargo');
    var t = turno_;
    api('cmpDescriptores', {}).then(function (r) {
      if (t !== turno_ || vista_ !== 'descriptores' || detalle_) return;
      if (!r || !r.ok) { marco('Descriptores de cargo', '', '', U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var d = r.data, z = d.resumen;
      fichasSgc_ = d.fichas || [];
      personasDesc_ = {};
      d.personas.forEach(function (p) { personasDesc_[p.email] = p; });
      var kpis = '<div class="gk-fila">' +
        gk({ tono: z.sin_descriptor ? 'mal' : 'sin', icono: 'documento', etiqueta: 'Sin descriptor', valor: z.sin_descriptor, sub: z.sin_descriptor ? 'hay que cargarlo en Calidad › Personas' : 'todos tienen descriptor' }) +
        gk({ tono: z.sin_actividades ? 'ojo' : 'sin', icono: 'alerta', etiqueta: 'Con descriptor, sin actividades', valor: z.sin_actividades, sub: 'falta pasar sus funciones' }) +
        gk({ tono: 'ojo', icono: 'calendario', etiqueta: 'En parte', valor: z.parcial, sub: 'quedan funciones por pasar' }) +
        gk({ tono: 'ok', icono: 'check', etiqueta: 'Al día', valor: z.completo, unidad: 'de ' + z.total, sub: 'su % del cargo ya mide su descriptor' }) + '</div>';
      var filas = d.personas.map(function (p) {
        var e = ESTADO_DESC[p.estado] || ['—', 'gris', ''];
        var desc = p.descriptor ? '<b>' + esc(p.descriptor.cargo || p.cargo || 'Descriptor') + '</b><span>' + esc([p.descriptor.version, p.descriptor.fecha ? fechaLarga(p.descriptor.fecha) : '', p.vinculo === 'manual' ? 'vinculada a mano' : ''].filter(Boolean).join(' · ')) + '</span>' :
          '<b class="ct-mal">Falta</b><span>' + esc(p.ficha_sugerida ? 'Hay una ficha que calza: ' + p.ficha_sugerida.nombre + ' (' + (p.ficha_sugerida.cargo || 'sin cargo') + ')' : e[2]) + '</span>';
        var prog = p.funciones_programables || 0;
        var cub = Math.min(p.funciones_cubiertas || 0, prog);
        var barra = prog ? '<span class="ct-barra" aria-hidden="true"><i class="ct-barra__ok" style="width:' + (cub * 100 / prog) + '%"></i></span><span class="ct-leyenda">' + cub + ' de ' + plural(prog, 'función que se repite', 'funciones que se repiten') + (p.funciones_total > prog ? ' · ' + (p.funciones_total - prog) + ' no se programan' : '') + '</span>' : '<span class="ct-leyenda">—</span>';
        var act = p.actividades || {};
        var acts = act.total ? plural(act.aprobadas, 'activa', 'activas') + (act.diarias ? ' (' + act.diarias + ' diarias)' : '') + (act.por_aprobar ? ' · <span class="ct-chip ct-chip--ojo">' + act.por_aprobar + ' por aprobar</span>' : '') : '<span class="sx2-tenue">ninguna</span>';
        var boton = !gestiona() ? '' : p.descriptor ?
          U.boton({ texto: p.estado === 'completo' ? 'Revisar' : 'Pasar funciones', icono: 'documento', variante: p.estado === 'completo' ? 'secundario' : 'primario', sm: true, clase: 'js-cj-desc-abrir', datos: { email: p.email } }) +
            U.boton({ soloIcono: true, icono: 'enlace', titulo: 'Cambiar la ficha de Calidad', variante: 'fantasma', sm: true, clase: 'js-cj-vincular', datos: { email: p.email } }) :
          U.boton({ texto: p.ficha_sugerida ? 'Vincular ficha' : 'Buscar ficha', icono: 'enlace', variante: p.ficha_sugerida ? 'primario' : 'secundario', sm: true, clase: 'js-cj-vincular', datos: { email: p.email } });
        return '<div class="ct-desc"><span class="ct-ava">' + esc(iniciales(p.nombre)) + '</span>' +
          '<span class="ct-nom"><b>' + esc(p.nombre) + '</b><span>' + esc(p.cargo || '') + (p.es_jefatura ? ' · jefatura' : '') + '</span></span>' +
          '<span class="ct-desc__doc">' + desc + '</span>' +
          '<span class="ct-fila__barra">' + barra + '</span>' +
          '<span class="ct-desc__act">' + acts + '</span>' +
          '<span><span class="ct-chip ct-chip--' + e[1] + '">' + esc(e[0]) + '</span></span>' +
          '<span class="ct-desc__acc">' + boton + '</span></div>';
      }).join('');
      var intro = '<p class="ct-regla">' + U.ico('info', 14) + ' Reunión del 18-12: el % tiene dos partes, las <b>actividades del cargo</b> (lo del día a día que dice el descriptor: diario, semanal o mensual) y las <b>tareas extra</b> que asigna el Director. Para medir la primera, cada persona necesita su descriptor en Calidad › Personas y sus funciones pasadas a actividades. Las funciones eventuales («cuando se requiera») no se programan.</p>';
      marco('Descriptores de cargo', gestiona() ? 'De dónde sale la parte «del cargo» del %: quién tiene descriptor y qué funciones ya se miden.' : 'Tu descriptor de cargo y el de tu gente: qué funciones ya se miden como actividades del cargo.', '',
        kpis + hoja({ titulo: 'Personas del módulo', n: d.personas.length, clase: 'ct-card--tabla', cuerpo: d.personas.length ?
          '<div class="ct-descs"><div class="ct-desc ct-desc--cab" aria-hidden="true"><span></span><span>Persona</span><span>Descriptor vigente</span><span>Funciones que ya se miden</span><span>Actividades del cargo</span><span>Estado</span><span></span></div>' + filas + '</div>' :
          '<p class="ct-vacio">No hay personas para mostrar.</p>' }) + intro);
    });
  }

  // ---------------------------------------------------------------- Todas las tareas (gestión, 20-12-2026)
  // Pedido de Luis: «observar, editar y controlar todo». Una tabla con las tareas de
  // todas las personas y filtros; al abrir una, la ficha trae Cambiar fecha, Marcar
  // cumplida (registro de la gestión), Reabrir y Anular.
  function pintarTodas() {
    cargando('Todas las tareas');
    var t = turno_;
    api('cmpListarCompromisos', { periodo_id: soloMes_ ? periodo_ : '', persona: filtro_.persona, estado: filtro_.estado, tipo: filtro_.tipo, texto: filtro_.texto }).then(function (r) {
      if (t !== turno_ || vista_ !== 'todas' || detalle_) return;
      if (!r || !r.ok) { marco('Todas las tareas', '', botonAgregar(), U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var xs = r.data.compromisos, cq = r.data.cuadratura || {}, cu = cq.por_estado || {};
      var opt = function (v, txt, sel) { return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(txt) + '</option>'; };
      var gente = personas().filter(function (p) { return p.email !== (ini_.director_email || ''); });
      var filtros = '<div class="ct-filtros">' +
        '<label class="ct-filtro"><span>Persona</span><select class="sx2-input js-cj-persona">' + opt('', 'Todas', filtro_.persona) + gente.map(function (p) { return opt(p.email, p.nombre, filtro_.persona); }).join('') + '</select></label>' +
        '<label class="ct-filtro"><span>Estado</span><select class="sx2-input js-cj-t-estado">' + opt('', 'Todos', filtro_.estado) + ORDEN_ESTADOS.concat(['borrador']).map(function (e) { return opt(e, ESTADO[e][0], filtro_.estado); }).join('') + '</select></label>' +
        '<label class="ct-filtro"><span>Tipo</span><select class="sx2-input js-cj-t-tipo">' + opt('', 'Del cargo y extra', filtro_.tipo) + opt('fija', 'Del cargo', filtro_.tipo) + opt('variable', 'Extra', filtro_.tipo) + '</select></label>' +
        '<label class="ct-filtro ct-filtro--txt"><span>Buscar</span><input class="sx2-input js-cj-buscar" type="search" placeholder="Código o texto" value="' + esc(filtro_.texto) + '"></label>' +
        '<span class="ct-filtro ct-filtro--mes">' + U.segmento([{ id: '0', texto: 'Todo' }, { id: '1', texto: nombreMes(periodo_) }], soloMes_ ? '1' : '0', 'js-cj-solomes-t') + '</span>' +
        ((filtro_.persona || filtro_.estado || filtro_.tipo || filtro_.texto) ? U.boton({ texto: 'Limpiar', variante: 'fantasma', sm: true, clase: 'js-cj-t-limpiar' }) : '') + '</div>';
      var tope = 300;
      var filas = xs.slice(0, tope).map(function (c) {
        var e = ESTADO[c.estado] || [c.estado, 'neutro'];
        var resp = c.responsables.map(function (x) { return x.nombre; }).join(', ');
        return '<tr><td class="ct-cod">' + esc(c.codigo) + '</td>' +
          '<td><button type="button" class="ct-tarea__t js-cj-ficha" data-id="' + esc(c.compromiso_id) + '">' + esc(c.texto) + '</button>' +
            '<div class="ct-meta">' + (c.tipo === 'fija' ? '<span class="ct-chip ct-chip--fija">Del cargo</span>' : '<span class="ct-chip ct-chip--reu">Extra</span>') + (c.reprogramacion_pendiente ? '<span class="ct-chip ct-chip--ojo">Más plazo por aprobar</span>' : '') + '</div></td>' +
          '<td>' + esc(resp) + '</td><td>' + fechaTarea(c) + '</td><td>' + U.badge(e[0], e[1]) + '</td>' +
          '<td class="ct-td-acc">' + U.boton({ texto: 'Abrir', variante: 'fantasma', sm: true, clase: 'js-cj-ficha', datos: { id: c.compromiso_id } }) + '</td></tr>';
      }).join('');
      var tabla = xs.length ? '<div class="ct-tabla-scroll"><table class="sx2-tabla ct-todas"><thead><tr><th>Código</th><th>Tarea</th><th>Responsable</th><th>Fecha</th><th>Estado</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
          (xs.length > tope ? '<p class="ct-vacio">Se muestran las primeras ' + tope + ' de ' + xs.length + ': usa los filtros para acotar.</p>' : '') :
        '<p class="ct-vacio">Ninguna tarea con esos filtros.</p>';
      var kpis = '<div class="gk-fila">' +
        gk({ tono: 'sin', icono: 'tareas', etiqueta: 'Publicadas', valor: cq.total || 0, sub: 'con estos filtros, sin contar el de estado' }) +
        gk({ tono: 'ok', icono: 'check', etiqueta: 'Cumplidas', valor: (cu.cumplido_a_tiempo || 0) + (cu.cumplido_con_atraso || 0), sub: (cu.cumplido_con_atraso || 0) + ' con atraso' }) +
        gk({ tono: cu.vencido ? 'mal' : 'sin', icono: 'alerta', etiqueta: 'Vencidas', valor: cu.vencido || 0, sub: cu.vencido ? 'sin cumplir' : 'nada vencido' }) +
        gk({ tono: 'ojo', icono: 'calendario', etiqueta: 'Abiertas', valor: (cu.pendiente || 0) + (cu.en_curso || 0), sub: (cq.borradores_fuera_del_total || 0) + ' borradores sin publicar' }) + '</div>';
      marco('Todas las tareas', 'Las de todas las personas. Abre una para cambiar su fecha o su estado: todo queda en la bitácora con tu nombre y el motivo. Lo tuyo lo corrige el Director.', botonAgregar(),
        kpis + hoja({ titulo: 'Tareas', n: xs.length, clase: 'ct-card--tabla', cuerpo: filtros + tabla }));
    });
  }

  // ---------------------------------------------------------------- Vincular la ficha de Calidad (20-12-2026)
  function panelVincular(email) {
    var p = (personasDesc_[email] || {});
    var fichas = fichasSgc_.slice();
    var sug = p.ficha_sugerida ? p.ficha_sugerida.persona_id : '';
    fichas.sort(function (a, b) { return (b.persona_id === sug) - (a.persona_id === sug) || (b.persona_id === p.sgc_persona_id) - (a.persona_id === p.sgc_persona_id); });
    var html = fichas.map(function (f) {
      var otra = (f.vinculada_a || []).filter(function (x) { return x !== email; });
      return '<label class="ct-traer ct-ficha-op"><input type="radio" name="ficha" value="' + esc(f.persona_id) + '"' + (f.persona_id === (p.sgc_persona_id || sug) ? ' checked' : '') + '>' +
        '<span><b>' + esc(f.nombre) + '</b>' + (f.persona_id === sug ? ' <span class="ct-chip ct-chip--ok">Calza con el nombre</span>' : '') + (f.persona_id === p.sgc_persona_id ? ' <span class="ct-chip ct-chip--fija">Vinculada ahora</span>' : '') +
        '<small>' + esc(f.cargo || 'Sin cargo') + ' · ' + (f.descriptor ? 'descriptor ' + esc(f.descriptor.version || '') + (f.descriptor.fecha ? ' del ' + esc(fechaLarga(f.descriptor.fecha)) : '') : '<span class="ct-mal">sin descriptor</span>') +
        (otra.length ? ' · <span class="ct-mal">ya es de ' + esc(otra.map(nombreDe).join(', ')) + '</span>' : '') + '</small></span></label>';
    }).join('');
    var d = U.drawer({
      titulo: 'Ficha de Calidad de ' + (p.nombre || email),
      cuerpo: '<div class="ct-agregar"><p class="ct-sub ct-sub--chica">El descriptor de cargo vive en Calidad › Personas. Elige la ficha de esta persona: desde ahí se leen sus funciones para pasarlas a actividades del cargo.' +
        (p.vinculo === 'correo' ? ' Hoy se encontró sola porque el correo calza.' : '') + '</p>' +
        (html ? '<div class="ct-fichas-op">' + html + '</div>' : '<p class="ct-vacio">No hay fichas activas en Calidad › Personas.</p>') + '<div class="js-cj-vf-error"></div></div>',
      pie: (p.vinculo === 'manual' ? U.boton({ texto: 'Quitar vínculo', variante: 'fantasma', clase: 'js-cj-vf-quitar' }) : '') + '<span style="flex:1"></span>' + U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + (html ? U.boton({ texto: 'Vincular', icono: 'enlace', variante: 'primario', clase: 'js-cj-vf-ok' }) : '')
    });
    d.el.classList.add('sx2-drawer--ancho');
    function enviar(id, btn) {
      btn.disabled = true;
      api('cmpVincularFicha', { persona_email: email, sgc_persona_id: id }).then(function (r) {
        btn.disabled = false;
        if (!r || !r.ok) { errorEn(d.el.querySelector('.js-cj-vf-error'), (r && r.message) || 'No se pudo.'); return; }
        var q = (r.data.personas || [])[0] || {};
        aviso(id ? 'Ficha vinculada' + (q.descriptor ? ': ' + plural((q.funciones || []).length, 'función', 'funciones') + ' para pasar.' : ', pero esa ficha no tiene descriptor vigente.') : 'Vínculo quitado.');
        d.cerrar(true); pintar();
        if (id && q.descriptor && q.estado !== 'completo') setTimeout(function () { panelDescriptor(email); }, 350);
      });
    }
    d.el.addEventListener('click', function (ev) {
      var b;
      if ((b = ev.target.closest('.js-cj-vf-ok'))) { var x = d.el.querySelector('input[name="ficha"]:checked'); if (!x) { errorEn(d.el.querySelector('.js-cj-vf-error'), 'Elige una ficha.'); return; } enviar(x.value, b); }
      if ((b = ev.target.closest('.js-cj-vf-quitar'))) enviar('', b);
    });
  }
  // Panel: las funciones del descriptor de una persona, con su frecuencia sugerida, para pasarlas a actividades del cargo.
  var REGLAS_CORTAS = [['diaria', 'Cada día hábil'], ['semanal', 'Cada semana'], ['dia_mes', 'Día fijo del mes'], ['dia_habil', 'N.º día hábil del mes'], ['ultimo_habil', 'Último hábil del mes']];
  function panelDescriptor(email) {
    var d = U.drawer({ titulo: 'Descriptor de cargo', cuerpo: U.esqueleto('tabla', 6) });
    d.el.classList.add('sx2-drawer--ancho');
    var p = null;
    var opc = function (sel) { return REGLAS_CORTAS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === sel ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); };
    var diaSel = function (regla, dia) {
      if (regla === 'semanal') return '<select class="sx2-input js-cj-dsc-dia" aria-label="Día de la semana">' + DIAS_SEM.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(dia || 1) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
      if (regla === 'dia_mes' || regla === 'dia_habil') return '<input class="sx2-input js-cj-dsc-dia" type="number" min="1" max="' + (regla === 'dia_mes' ? 31 : 23) + '" value="' + esc(dia || (regla === 'dia_mes' ? 30 : 5)) + '" aria-label="Día">';
      return '<span class="ct-fijas__nada">—</span>';
    };
    function error(msg) { errorEn(d.el.querySelector('.js-cj-dsc-error'), msg); }
    // 20-12-2026: cada función queda en uno de tres grupos — por decidir, cubierta por
    // una actividad (que recuerda de qué funciones sale) o «no se programa».
    function pintarPanel() {
      var fs = p.funciones || [], acts = p.actividades_lista || [];
      d.el.querySelector('.sx2-drawer__titulo').textContent = 'Descriptor de ' + p.nombre;
      if (!p.descriptor) { d.cuerpo('<p class="cj2-nota">' + U.ico('info', 14) + ' ' + esc((ESTADO_DESC[p.estado] || [])[2] || 'Sin descriptor vigente.') + '</p>'); return; }
      var porDecidir = [], cubiertas = [], fuera = [];
      fs.forEach(function (f, i) { f._i = i; (f.ya_es_fija ? cubiertas : f.no_se_programa ? fuera : porDecidir).push(f); });
      var cubreSel = acts.length ? '<select class="sx2-input js-cj-dsc-cubre" aria-label="Ya la cubre una actividad"><option value="">Ya la cubre…</option>' + acts.map(function (a) { return '<option value="' + esc(a.plantilla_id) + '">' + esc(a.texto) + '</option>'; }).join('') + '</select>' : '';
      var filaDecidir = function (f) {
        var regla = f.regla_sugerida || 'dia_habil';
        return '<div class="ct-dsc" data-i="' + f._i + '">' +
          '<input type="checkbox" class="js-cj-dsc-sel" aria-label="Crear una actividad con esta función"' + (!f.eventual ? ' checked' : '') + '>' +
          '<div class="ct-dsc__t"><input class="sx2-input js-cj-dsc-txt" maxlength="300" value="' + esc(f.texto) + '">' +
          '<span class="ct-meta">' + (f.eventual ? '<span class="ct-chip ct-chip--gris" title="Se hace cuando aparece">Parece eventual</span>' : '<span class="ct-chip ct-chip--gris">Sugerido: ' + esc(f.regla_texto) + '</span>') +
            '<span class="ct-dsc__otras">' + cubreSel + '<button type="button" class="ct-link js-cj-dsc-fuera">No se programa</button></span></span></div>' +
          '<select class="sx2-input js-cj-dsc-regla" aria-label="Cada cuánto">' + opc(regla) + '</select>' +
          '<span class="js-cj-dsc-diac">' + diaSel(regla, f.dia_sugerido) + '</span></div>';
      };
      var filaCubierta = function (f) {
        return '<li class="ct-dsc-ok" data-i="' + f._i + '"><span class="ct-dsc-ok__f">' + esc(f.texto) + '</span><span class="ct-dsc-ok__a">' + U.ico('derecha', 12) + ' ' +
          f.cubierta_por.map(function (c) {
            return '<span class="ct-chip ct-chip--ok">' + esc(c.texto) + (c.estado === 'PENDIENTE' ? ' · por aprobar' : '') + '</span>' +
              (c.por_origen ? '<button type="button" class="ct-link js-cj-dsc-quitar" data-id="' + esc(c.plantilla_id) + '" aria-label="Quitar esta función de ' + esc(c.texto) + '">Quitar</button>' : '<span class="ct-cod" title="Se reconoció por el texto parecido">por texto</span>');
          }).join(' ') + '</span></li>';
      };
      var filaFuera = function (f) {
        return '<li class="ct-dsc-ok is-fuera" data-i="' + f._i + '"><span class="ct-dsc-ok__f">' + esc(f.texto) + '</span><button type="button" class="ct-link js-cj-dsc-volver">Programar</button></li>';
      };
      var resumen = '<p class="ct-dsc-resumen"><b>' + p.funciones_cubiertas + ' de ' + p.funciones_programables + '</b> funciones que se repiten ya son actividad' +
        (p.funciones_no_programadas ? ' · ' + plural(p.funciones_no_programadas, 'no se programa', 'no se programan') : '') +
        (p.funciones_eventuales ? ' · ' + plural(p.funciones_eventuales, 'parece eventual', 'parecen eventuales') : '') + '</p>';
      d.cuerpo('<div class="ct-agregar"><p class="ct-sub">' + esc([p.descriptor.cargo, p.descriptor.version, p.descriptor.fecha ? 'del ' + fechaLarga(p.descriptor.fecha) : ''].filter(Boolean).join(' · ')) + '</p>' +
        (p.descriptor.objetivo ? '<p class="ct-sub ct-sub--chica"><b>Objetivo del cargo:</b> ' + esc(p.descriptor.objetivo) + '</p>' : '') + resumen +
        (porDecidir.length ? '<h3 class="ct-grupo">Por decidir · ' + porDecidir.length + '</h3>' +
          '<p class="cj2-nota">' + U.ico('info', 14) + '<span>Para cada función: márcala para crear una actividad nueva (puedes acortar el texto y elegir cada cuánto), dile qué actividad <b>ya la cubre</b> o márcala <b>«No se programa»</b> si es un deber general o pasa cuando corresponde. ' +
          (p.email === roles().email ? 'Son tus actividades: las nuevas esperan la aprobación del Director.' : 'Las nuevas quedan aprobadas y SIGSO crea sus tareas desde hoy.') + '</span></p>' +
          '<div class="ct-dscs">' + porDecidir.map(filaDecidir).join('') + '</div>' : '') +
        (cubiertas.length ? '<h3 class="ct-grupo">Ya son actividad · ' + cubiertas.length + '</h3><ul class="ct-dsc-oks">' + cubiertas.map(filaCubierta).join('') + '</ul>' : '') +
        (fuera.length ? '<h3 class="ct-grupo">No se programan · ' + fuera.length + '</h3><ul class="ct-dsc-oks">' + fuera.map(filaFuera).join('') + '</ul>' : '') +
        (!fs.length ? '<p class="ct-vacio">El descriptor no tiene funciones escritas.</p>' : '') + '<div class="js-cj-dsc-error"></div></div>');
      var pie = d.el.querySelector('.sx2-drawer__pie');
      if (!pie) { pie = document.createElement('div'); pie.className = 'sx2-drawer__pie'; d.el.querySelector('.sx2-drawer__panel').appendChild(pie); }
      pie.innerHTML = '<span style="flex:1"></span>' + U.boton({ texto: porDecidir.length ? 'Cancelar' : 'Cerrar', clase: 'js-sx2-drawer-cerrar' }) + (porDecidir.length ? U.boton({ texto: 'Crear actividades', icono: 'check', variante: 'primario', clase: 'js-cj-dsc-ok' }) : '');
      contar();
    }
    function contar() {
      var b = d.el.querySelector('.js-cj-dsc-ok'); if (!b) return;
      var n = d.el.querySelectorAll('.js-cj-dsc-sel:checked').length;
      b.disabled = !n; b.lastChild.textContent = n ? 'Crear ' + plural(n, 'actividad', 'actividades') : 'Marca al menos una';
    }
    function funcionDe(el) { return p.funciones[Number(el.closest('[data-i]').getAttribute('data-i'))]; }
    // De qué funciones sale hoy una actividad: las guardadas o, en las de antes, las que se le reconocen por texto.
    function origenActual(act) {
      if ((act.funciones_origen || []).length) return act.funciones_origen.slice();
      return p.funciones.filter(function (f) { return (f.cubierta_por || []).some(function (c) { return c.plantilla_id === act.plantilla_id; }); }).map(function (f) { return f.clave; });
    }
    // Las acciones devuelven el descriptor de la persona actualizado: se repinta el panel.
    function ajustar(accion, datos) {
      error('');
      return api(accion, datos).then(function (r) {
        if (!r || !r.ok) { error((r && r.message) || 'No se pudo.'); return; }
        p = r.data.personas[0]; pintarPanel(); recargarTodo();
      });
    }
    d.el.addEventListener('change', function (ev) {
      if (ev.target.closest('.js-cj-dsc-sel')) return contar();
      var sel = ev.target.closest('.js-cj-dsc-regla');
      if (sel) { var fila = sel.closest('.ct-dsc'); fila.querySelector('.js-cj-dsc-diac').innerHTML = diaSel(sel.value, ''); fila.querySelector('.js-cj-dsc-sel').checked = true; contar(); return; }
      var cubre = ev.target.closest('.js-cj-dsc-cubre');
      if (cubre && cubre.value) {
        var act = (p.actividades_lista || []).filter(function (a) { return a.plantilla_id === cubre.value; })[0];
        ajustar('cmpOrigenActividad', { plantilla_id: act.plantilla_id, funciones: origenActual(act).concat([funcionDe(cubre).clave]) });
      }
    });
    d.el.addEventListener('click', function (ev) {
      var b;
      if ((b = ev.target.closest('.js-cj-dsc-fuera'))) { ajustar('cmpMarcarFuncion', { persona_email: email, clave: funcionDe(b).clave, no_se_programa: true }); return; }
      if ((b = ev.target.closest('.js-cj-dsc-volver'))) { ajustar('cmpMarcarFuncion', { persona_email: email, clave: funcionDe(b).clave, no_se_programa: false }); return; }
      if ((b = ev.target.closest('.js-cj-dsc-quitar'))) {
        var act = (p.actividades_lista || []).filter(function (a) { return a.plantilla_id === b.getAttribute('data-id'); })[0];
        var clave = funcionDe(b).clave;
        ajustar('cmpOrigenActividad', { plantilla_id: act.plantilla_id, funciones: origenActual(act).filter(function (k) { return k !== clave; }) });
        return;
      }
      if (!(b = ev.target.closest('.js-cj-dsc-ok'))) return;
      var items = [];
      d.el.querySelectorAll('.ct-dsc').forEach(function (f) {
        if (!f.querySelector('.js-cj-dsc-sel').checked) return;
        var regla = f.querySelector('.js-cj-dsc-regla').value, dia = f.querySelector('.js-cj-dsc-dia');
        items.push({ texto: f.querySelector('.js-cj-dsc-txt').value.trim(), regla: regla, dia: dia ? Number(dia.value) || '' : '', funciones: [funcionDe(f).clave] });
      });
      if (!items.length) return;
      b.disabled = true;
      api('cmpCrearDesdeDescriptor', { persona_email: email, items: items }).then(function (r2) {
        b.disabled = false;
        if (!r2 || !r2.ok) { error((r2 && r2.message) || 'No se pudo.'); return; }
        var x = r2.data;
        aviso(plural(x.creadas.length, 'actividad del cargo', 'actividades del cargo') + (x.aprobadas ? ' aprobada' + (x.creadas.length === 1 ? '' : 's') + (x.tareas_nuevas ? ': se crearon ' + plural(x.tareas_nuevas, 'tarea', 'tareas') + ' con fecha.' : '.') : ': esperan la aprobación del Director (son tuyas).'));
        d.cerrar(true); recargarTodo();
      });
    });
    api('cmpDescriptores', { persona_email: email }).then(function (r) {
      if (!r || !r.ok || !r.data.personas.length) { d.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir', texto: (r && r.message) || '' })); return; }
      p = r.data.personas[0]; pintarPanel();
    });
  }

  // «Marcar hechas»: varias tareas propias con un solo comentario (lo de todos los días).
  function panelMarcarVarias() {
    var abiertas = tareasFicha_.filter(function (c) { return abierta(c) && esMia(c); });
    var hoy = ini_.hoy;
    var grupos = [
      ['Atrasadas y de hoy', abiertas.filter(function (c) { return c.estado === 'vencido' || c.fecha_limite === hoy; }), true],
      ['Próximos 7 días', abiertas.filter(function (c) { return c.estado !== 'vencido' && c.fecha_limite > hoy && diasEntre(hoy, c.fecha_limite) <= 7; }), false]
    ];
    var html = grupos.filter(function (g) { return g[1].length; }).map(function (g) {
      return '<h3 class="ct-grupo">' + esc(g[0]) + ' · ' + g[1].length + '</h3>' + g[1].map(function (c) {
        return '<label class="ct-traer"><input type="checkbox" class="js-cj-mv" value="' + esc(c.compromiso_id) + '"' + (g[2] ? ' checked' : '') + '>' +
          '<span><b>' + esc(c.texto) + '</b><span class="ct-meta"><span class="ct-chip ' + (c.tipo === 'fija' ? 'ct-chip--fija">Del cargo' : 'ct-chip--gris">Extra') + '</span>' + fechaTarea(c) + '</span></span></label>';
      }).join('');
    }).join('');
    // Paso 1: elegir cuáles. Paso 2: qué se hizo + la prueba (la misma para todas).
    var d = U.drawer({
      titulo: 'Marcar hechas',
      cuerpo: '<div class="ct-agregar">' + (html ? '<p class="ct-sub ct-sub--chica">Marca lo que hiciste. En el paso siguiente cuentas qué fue y dejas la prueba (foto, archivo o enlace): vale para todas las que marques.</p>' + html : '<p class="ct-vacio">No tienes tareas abiertas para esta semana.</p>') + '</div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + (html ? U.boton({ texto: 'Siguiente', icono: 'derecha', variante: 'primario', clase: 'js-cj-mv-ok' }) : '')
    });
    d.el.classList.add('sx2-drawer--ancho');
    function contar() { var b = d.el.querySelector('.js-cj-mv-ok'); if (!b) return; var n = d.el.querySelectorAll('.js-cj-mv:checked').length; b.disabled = !n; b.lastChild.textContent = n ? 'Siguiente: la prueba de ' + plural(n, 'tarea', 'tareas') : 'Marca al menos una'; }
    contar();
    d.el.addEventListener('change', function (ev) { if (ev.target.closest('.js-cj-mv')) contar(); });
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('.js-cj-mv-ok'); if (!b) return;
      var marcadas = Array.prototype.filter.call(d.el.querySelectorAll('.js-cj-mv:checked'), function () { return true; });
      var ids = marcadas.map(function (x) { return x.value; });
      var nombres = marcadas.map(function (x) { var t = x.closest('label').querySelector('b'); return t ? t.textContent : ''; });
      formEvidencia({ ids: ids, titulo: 'Marcar ' + plural(ids.length, 'hecha', 'hechas'),
        intro: '<ul class="ct-ev__tareas">' + nombres.slice(0, 6).map(function (t) { return '<li>' + U.ico('check', 12) + ' ' + esc(t) + '</li>'; }).join('') + (nombres.length > 6 ? '<li class="sx2-tenue">y ' + (nombres.length - 6) + ' más</li>' : '') + '</ul>' });
    });
  }

  // ---------------------------------------------------------------- Ajustes
  var cfgActual_ = null;
  // Versiones de los parámetros: cuál rige, cuál espera al Director (y su botón para aprobarla).
  function versionesConfig(lista) {
    if (!lista.length) return '';
    var actual = mesHoy();
    var filas = lista.slice().sort(function (a, b) { return a.creado_en < b.creado_en ? 1 : -1; }).map(function (x) {
      var futura = x.vigente_desde > actual;
      var estado = x.aprobado_por_director ? '<span class="cj2-hoy cj2-hoy--ok">Aprobada</span>' : futura ? '<span class="cj2-hoy cj2-hoy--activo">Espera al Director</span>' : '<span class="cj2-hoy cj2-hoy--neutro">Vencida sin aprobar</span>';
      var p = x.valores && x.valores.pesos ? x.valores.pesos : null;
      var sm = x.valores && x.valores.semaforo, pt = x.valores && x.valores.puntajes;
      var resumen = (p ? 'Pesos ' + Math.round(p.compromisos * 100) + ' / ' + Math.round(p.funciones * 100) + ' / ' + Math.round(p.equipo * 100) : 'Valores propuestos') +
        (sm ? ' · verde desde ' + sm.verde_desde + ' %, amarillo desde ' + sm.amarillo_desde + ' %' : '') + (pt ? ' · con atraso ' + pt.cumplido_con_atraso : '');
      var boton = !x.aprobado_por_director && futura && roles().director ? U.boton({ texto: 'Aprobar', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-config-aprobar', datos: { id: x.config_id } }) : '';
      return '<tr><td class="cj2-fecha"><b>Desde ' + esc(x.vigente_desde) + '</b></td><td>' + esc(resumen) + (x.nota ? '<span class="cj2-ruta">' + esc(x.nota) + '</span>' : '') + '<span class="cj2-ruta">Propuso ' + esc(nombreDe(x.creado_por)) + '</span></td><td class="cj2-estado">' + estado + '</td><td class="cj2-acc">' + boton + '</td></tr>';
    }).join('');
    return '<div class="cj2-tabla-env"><table class="cj2-tabla cj2-folios"><thead><tr><th>Versión</th><th>Cambio</th><th>Estado</th><th class="cj2-num"><span class="cj2-sr">Acción</span></th></tr></thead><tbody>' + filas + '</tbody></table></div>';
  }
  function formConfig() {
    var v = cfgActual_;
    if (!v) return;
    var q1 = idMes(mesHoy(), 1), q2 = idMes(mesHoy(), 2), q3 = idMes(mesHoy(), 3);
    function num(nombre, valor, extra) { return '<input class="sx2-input" type="number" name="' + nombre + '" value="' + esc(valor) + '" ' + (extra || 'min="0" max="100" step="1"') + '>'; }
    U.formulario({
      titulo: 'Proponer cambio de parámetros',
      campos: '<p class="cj2-nota">' + U.ico('info', 14) + ' ' + (roles().director ? 'Como Director, tu cambio queda aprobado al guardarlo.' : 'Queda esperando la aprobación del Director.') + ' Rige desde el mes que elijas (nunca el que está en curso).</p>' +
        U.campo('Rige desde', '<select class="sx2-input" name="desde"><option value="' + q1 + '">' + nombreMes(q1) + ' (el siguiente)</option><option value="' + q2 + '">' + nombreMes(q2) + '</option><option value="' + q3 + '">' + nombreMes(q3) + '</option></select>') +
        (v.formula === 'fijas_variables' ? '<input type="hidden" name="p_comp" value="' + Math.round(v.pesos.compromisos * 100) + '"><input type="hidden" name="p_func" value="' + Math.round(v.pesos.funciones * 100) + '"><input type="hidden" name="p_equi" value="' + Math.round(v.pesos.equipo * 100) + '">' :
        U.campo('Peso de compromisos (%)', num('p_comp', Math.round(v.pesos.compromisos * 100))) +
        U.campo('Peso de funciones del cargo (%)', num('p_func', Math.round(v.pesos.funciones * 100))) +
        U.campo('Peso de equipo directo (%)', num('p_equi', Math.round(v.pesos.equipo * 100)), 'Los tres deben sumar 100.')) +
        U.campo('Puntaje de un cumplido con atraso', num('pt_atraso', v.puntajes.cumplido_con_atraso), 'A tiempo vale 100 y vencido 0.') +
        U.campo('Verde desde (%)', num('verde', v.semaforo.verde_desde)) +
        U.campo('Amarillo desde (%)', num('amarillo', v.semaforo.amarillo_desde), 'Bajo el amarillo es rojo.') +
        U.campo('Reprogramaciones sin castigo', num('reprog', v.max_reprogramaciones_sin_castigo, 'min="0" max="5" step="1"')) +
        U.campo('Motivo del cambio', textarea('nota', 'Por qué se cambia (queda en la bitácora)', false)),
      preparar: function (d) {
        var pc = Number(d.p_comp), pf = Number(d.p_func), pe = Number(d.p_equi);
        if (pc + pf + pe !== 100) return 'Los pesos suman ' + (pc + pf + pe) + ': deben sumar 100.';
        if (!(Number(d.verde) > Number(d.amarillo))) return 'El verde debe partir más arriba que el amarillo.';
        return { vigente_desde: d.desde, nota: d.nota, valores: {
          pesos: { compromisos: pc / 100, funciones: pf / 100, equipo: pe / 100 },
          puntajes: { cumplido_a_tiempo: 100, cumplido_con_atraso: Number(d.pt_atraso), vencido: 0 },
          semaforo: { verde_desde: Number(d.verde), amarillo_desde: Number(d.amarillo), base: v.semaforo.base },
          max_reprogramaciones_sin_castigo: Number(d.reprog)
        } };
      },
      enviar: function (d) { return api('cmpGuardarConfig', d); },
      aviso: roles().director ? 'Parámetros aprobados.' : 'Cambio propuesto: espera la aprobación del Director.', listo: recargarTodo
    });
  }
  function pintarAjustes() {
    cargando('Ajustes');
    var t = turno_;
    Promise.all([api('cmpGetConfig', {}), api('cmpPlantillasFijas', {})]).then(function (rr) {
      var r = rr[0];
      var pfs = rr[1] && rr[1].ok ? rr[1].data.plantillas : [];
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
        (v.formula === 'fijas_variables' ? '<dt>Cómo se calcula</dt><dd>Promedio del % de las actividades del cargo y del % de las tareas extra (sin actividades del cargo, el de las extra). El de su gente se muestra pero no suma.</dd>' :
          '<dt>Pesos</dt><dd>Compromisos ' + Math.round(v.pesos.compromisos * 100) + ' % · Funciones ' + Math.round(v.pesos.funciones * 100) + ' % · Equipo ' + Math.round(v.pesos.equipo * 100) + ' %</dd>') +
        '<dt>Puntajes</dt><dd>A tiempo ' + v.puntajes.cumplido_a_tiempo + ' · Con atraso ' + v.puntajes.cumplido_con_atraso + ' · Vencido ' + v.puntajes.vencido + '</dd>' +
        '<dt>Semáforo</dt><dd>Verde desde ' + v.semaforo.verde_desde + ' %, amarillo desde ' + v.semaforo.amarillo_desde + ' % (sobre el ' + (v.semaforo.base === 'mostrado' ? 'número que se ve' : 'valor con decimales') + ')</dd>' +
        '<dt>Reprogramaciones sin castigo</dt><dd>' + v.max_reprogramaciones_sin_castigo + '</dd>' +
        '<dt>Máximo de responsables principales</dt><dd>' + v.max_responsables_principales + '</dd>' +
        '<dt>Bloqueo por alguien del propio equipo</dt><dd>' + (v.bloqueo_propio_equipo === 'no_validar' ? 'Sigue contando para la jefatura' : 'Se puede validar') + '</dd>' +
        '<dt>Promedio trimestral</dt><dd>' + (v.promedio_trimestral === 'ponderado' ? 'Ponderado por cantidad' : 'Simple') + '</dd></dl>' +
        '<p class="cj2-nota">' + U.ico('info', 14) + ' ' + (cfg.config_id ? 'Este mes usa la versión aprobada por el Director.' : 'Este mes usa los valores por defecto: el Director todavía no aprueba otros.') + ' Un cambio rige desde el mes siguiente y solo con su aprobación.</p>' +
        versionesConfig(cfg.versiones || []) +
        (gestiona() ? '<div class="cj2-pie-card">' + U.boton({ texto: 'Proponer cambio', icono: 'editar', variante: 'secundario', sm: true, clase: 'js-cj-config-nueva' }) + '</div>' : '') : '';
      cfgActual_ = v;
      var cuerpo = '<div class="cj2-dos">' + hoja({ titulo: 'Quién decide', cuerpo: quien }) +
        hoja({ titulo: 'Parámetros del cálculo', sub: cfg ? nombreMes(cfg.periodo_id) : '', cuerpo: params }) + '</div>' +
        hoja({ titulo: 'Actividades del cargo', n: pfs.length, sub: 'una por cada función del descriptor que se repite con fecha; las pasa el administrador (pestaña «Descriptores de cargo») y las aprueba el Director',
          accion: U.boton({ texto: 'Agregar a mano', icono: 'nueva', variante: 'secundario', sm: true, clase: 'js-cj-pf-nueva', datos: { email: '' } }), cuerpo: fijasHtml(pfs, false, true) }) +
        (gestiona() ? '<div class="cj2-dos">' + hoja({ titulo: 'Reinicio por falta de prueba', sub: 'cumplidas sin enlace, foto ni archivo', cuerpo: '<div class="ct-rein-caja">' + reinicioHtml() + '</div>' }) +
          hoja({ titulo: 'Plazo para poner fechas', sub: 'aviso a quien tiene tareas sin fecha', cuerpo: '<div class="ct-rein-caja">' + plazoAvisoHtml() + '</div>' }) + '</div>' : '') +
        hoja({ titulo: 'Personas del módulo', sub: 'el equipo sale del organigrama de SIGSO', cuerpo: tablaPersonas + (roles().admin ? '<div class="cj2-pie-card">' + U.boton({ texto: 'Agregar persona', icono: 'nueva', variante: 'secundario', sm: true, clase: 'js-cj-persona-nueva' }) + '</div>' : '') }) +
        (roles().admin ? hoja({ titulo: 'Carga inicial de compromisos', cuerpo: '<p class="cj2-nota">Sube el archivo <b>compromisos_abiertos.json</b> del paquete y asigna el correo de cada persona (P01, P02…). Primero se simula: no se guarda nada hasta que confirmes. Cargarlo de nuevo no duplica.</p>' +
          U.boton({ texto: 'Cargar compromisos', icono: 'subir', variante: 'primario', sm: true, clase: 'js-cj-importar' }) }) : '') +
        (roles().admin ? hoja({ titulo: 'Cierre del mes', cuerpo: '<p class="cj2-nota">SIGSO congela solo el mes anterior el día 1 a las 09:00, si cuadra. Si quieres hacerlo antes (después del corte), usa este botón.</p>' +
          U.boton({ texto: 'Cerrar ' + nombreMes(idMes(mesHoy(), -1)), icono: 'candado', variante: 'secundario', sm: true, clase: 'js-cj-cerrar-q', datos: { id: idMes(mesHoy(), -1) } }) }) : '');
      marco('Ajustes', '', '', cuerpo);
    });
  }

  // ---------------------------------------------------------------- poner fecha a lo que no tiene (21-12-2026)
  function panelFechas(soloId) {
    var d = U.drawer({ titulo: 'Ponerles fecha', cuerpo: U.esqueleto('tabla', 4) });
    d.el.classList.add('sx2-drawer--ancho');
    api('cmpMisCompromisos', {}).then(function (r) {
      if (!r || !r.ok) { d.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || '' })); return; }
      var lista = (r.data.borradores || []).filter(function (c) { return !c.fecha_limite; });
      if (!lista.length) { d.cuerpo('<p class="ct-vacio">No tienes tareas sin fecha.</p>'); return; }
      var hoy = hoyIso();
      var tope = new Date(hoy + 'T12:00:00'); tope.setDate(tope.getDate() + 60);
      var max = tope.toISOString().slice(0, 10);
      d.cuerpo('<div class="ct-agregar"><p class="cj2-nota">' + U.ico('info', 14) + ' <span>Elige para cuándo la entregas (hasta 60 días adelante). La pones <b>una vez</b>: después solo cambia pidiendo más plazo antes de que venza. Desde que tiene fecha, cuenta en tu %. Las que dejes vacías siguen sin fecha.</span></p>' +
        '<ul class="ct-fechas">' + lista.map(function (c) {
          return '<li><div><b>' + esc(c.texto) + '</b><span class="sx2-tenue">' + esc(c.codigo) + (c.origen_ref ? ' · ' + esc(c.origen_ref) : '') + (c.plazo_texto && !/por definir/i.test(c.plazo_texto) ? ' · se dijo «' + esc(c.plazo_texto) + '»' : '') + '</span></div>' +
            '<input class="sx2-input js-cj-f-dia" type="date" min="' + hoy + '" max="' + max + '" data-id="' + esc(c.compromiso_id) + '"' + (soloId && soloId === c.compromiso_id ? ' autofocus' : '') + '></li>';
        }).join('') + '</ul><div class="js-cj-f-error"></div><div class="cj2-pie-card">' + U.boton({ texto: 'Guardar fechas', icono: 'check', variante: 'primario', clase: 'js-cj-f-ok' }) + '</div></div>');
      var el = soloId && d.el.querySelector('.js-cj-f-dia[data-id="' + soloId + '"]');
      if (el) el.focus();
      d.el.querySelector('.js-cj-f-ok').addEventListener('click', function () {
        var fechas = Array.prototype.map.call(d.el.querySelectorAll('.js-cj-f-dia'), function (i) { return { compromiso_id: i.getAttribute('data-id'), fecha_limite: i.value }; }).filter(function (x) { return x.fecha_limite; });
        var err = d.el.querySelector('.js-cj-f-error');
        if (!fechas.length) { errorEn(err, 'Elige la fecha de al menos una tarea.'); return; }
        this.disabled = true;
        var btn = this;
        api('cmpPonerFechas', { fechas: fechas }).then(function (x) {
          if (!x || !x.ok) { btn.disabled = false; errorEn(err, (x && x.message) || 'No se pudo.'); return; }
          aviso(plural(x.data.puestas.length, 'tarea con fecha', 'tareas con fecha') + ': desde hoy cuentan en tu %.');
          d.cerrar(true);
          recargarTodo();
        });
      });
    });
  }
  function reinicioHtml() {
    var yo = roles().email;
    var gente = personas().filter(function (p) { return p.email !== yo && p.tiene_cuenta; });
    var fin = (function () { var p = mesHoy().split('-'); var d = new Date(Date.UTC(Number(p[0]), Number(p[1]), 0)); return d.toISOString().slice(0, 10); })();
    return '<p class="cj2-nota">' + U.ico('info', 14) + ' <span>Las tareas del mes que se marcaron cumplidas <b>sin prueba</b> (sin enlace, foto ni archivo) vuelven a 0 en «Falta la prueba». Si la persona sube la prueba dentro del plazo, recupera el día en que la había cerrado y su resultado: no se mueve ninguna fecha. A cada una le llega un correo. Primero se muestra la lista; no se cambia nada hasta que confirmes.</span></p>' +
      '<div class="ct-rein">' + gente.map(function (p) { return '<label class="ct-rein__p"><input type="checkbox" class="js-cj-rein-p" value="' + esc(p.email) + '"> ' + esc(p.nombre) + '</label>'; }).join('') + '</div>' +
      '<div class="cj2-form-fila">' + U.campo('Mes', '<input class="sx2-input" value="' + esc(nombreMes(mesHoy())) + '" disabled>') +
      U.campo('Plazo para subir la prueba', '<input class="sx2-input js-cj-rein-hasta" type="date" min="' + hoyIso() + '" max="' + fin + '" value="' + fin + '">', 'Hasta el último día del mes: el día 1 el mes se congela.') + '</div>' +
      '<div class="js-cj-rein-res"></div><div class="cj2-pie-card">' + U.boton({ texto: 'Ver qué tareas', icono: 'buscar', variante: 'secundario', sm: true, clase: 'js-cj-rein-ver' }) + '</div>';
  }
  function reinicio(confirmar) {
    var caja = document.querySelector('.js-cj-rein-res');
    var gente = Array.prototype.map.call(document.querySelectorAll('.js-cj-rein-p:checked'), function (i) { return i.value; });
    var hasta = (document.querySelector('.js-cj-rein-hasta') || {}).value;
    if (!gente.length) { errorEn(caja, 'Marca al menos una persona.'); return; }
    var excluir = confirmar ? Array.prototype.filter.call(document.querySelectorAll('.js-cj-rein-t'), function (i) { return !i.checked; }).map(function (i) { return i.value; }) : [];
    api('cmpReiniciarSinPrueba', { personas: gente, periodo_id: mesHoy(), hasta: hasta, simular: !confirmar, excluir: excluir }).then(function (r) {
      if (!r || !r.ok) { errorEn(caja, (r && r.message) || 'No se pudo.'); return; }
      var x = r.data;
      if (!x.simulado) { aviso(plural(x.total, 'tarea quedó', 'tareas quedaron') + ' en «Falta la prueba» hasta el ' + fechaLarga(x.hasta) + '. Se avisó por correo.'); recargarTodo(); return; }
      caja.innerHTML = '<p class="cj2-nota"><span><b>' + plural(x.total, 'tarea vuelve', 'tareas vuelven') + ' a 0:</b> ' + x.personas.map(function (p) { return esc(p.nombre) + ' ' + p.tareas; }).join(' · ') + '</span></p>' +
        (x.total ? '<ul class="ct-lista">' + x.tareas.map(function (t) {
          return '<li><label class="ct-rein__t"><input type="checkbox" class="js-cj-rein-t" value="' + esc(t.compromiso_id) + '" checked> <span><b>' + esc(t.codigo) + '</b> ' + esc(t.texto) + ' <span class="sx2-tenue">· ' + esc(t.responsables.join(' y ')) + ' · cerrada ' + esc(fecha(t.cierre)) + ' · «' + esc(t.evidencia || 'sin texto') + '»</span></span></label></li>';
        }).join('') + '</ul><p class="sx2-tenue">Desmarca las que no quieras reiniciar.</p><div class="cj2-pie-card">' + U.boton({ texto: 'Reiniciar ' + plural(x.total, 'tarea', 'tareas'), icono: 'alerta', variante: 'primario', sm: true, clase: 'js-cj-rein-ok' }) + '</div>' : '<p class="ct-vacio">No hay cumplidas sin prueba de esas personas en el mes.</p>');
    });
  }
  function plazoAvisoHtml() {
    return '<p class="cj2-nota">' + U.ico('info', 14) + ' Fecha que ven todos en la franja «Ponles fecha antes del…» y en el correo mensual de tareas sin fecha. Las que sigan sin fecha más de 14 días salen en la agenda de la reunión semanal.</p>' +
      '<div class="cj2-form-fila">' + U.campo('Ponerles fecha antes del', '<input class="sx2-input js-cj-aviso-hasta" type="date" value="' + esc(ini_.aviso_fechas_hasta || '') + '">') + '</div>' +
      '<div class="cj2-pie-card">' + U.boton({ texto: 'Guardar', icono: 'check', variante: 'secundario', sm: true, clase: 'js-cj-aviso-ok' }) + '</div>';
  }

  // ---------------------------------------------------------------- Ficha del compromiso (drawer)
  var drawer_ = null;
  function abrirFicha(id) {
    if (!id) return;
    drawer_ = U.drawer({ titulo: 'Tarea', cuerpo: U.esqueleto('tabla', 6) });
    api('cmpGetCompromiso', { compromiso_id: id }).then(function (r) {
      if (!drawer_) return;
      if (!r || !r.ok) { drawer_.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir', texto: (r && r.message) || '' })); return; }
      var c = r.data, p = c.puede || {};
      var abierto = c.estado === 'pendiente' || c.estado === 'en_curso' || c.estado === 'vencido';
      var cerrado = c.estado === 'cumplido_a_tiempo' || c.estado === 'cumplido_con_atraso';
      var soloPrueba = !!(c.falta_prueba && c.falta_prueba.vigente && abierto);
      var acc = [];
      fichaActual_ = c;
      if (abierto && p.cerrar) acc.push(U.boton({ texto: soloPrueba ? 'Subir la prueba' : 'Marcar cumplida', icono: 'check', variante: 'primario', sm: true, clase: 'js-cj-cerrar', datos: { id: c.compromiso_id, gestion: p.corregir ? '1' : '', prueba: soloPrueba ? '1' : '' } }));
      if (p.corregir && c.estado !== 'anulado') acc.push(U.boton({ texto: 'Cambiar fecha', icono: 'calendario', variante: 'secundario', sm: true, clase: 'js-cj-cfecha' }));
      if (p.corregir && c.estado === 'anulado') acc.push(U.boton({ texto: 'Reabrir', icono: 'derivar', variante: 'secundario', sm: true, clase: 'js-cj-reabrir' }));
      if (abierto && p.avanzar) acc.push(U.boton({ texto: 'Registrar avance', variante: 'secundario', sm: true, clase: 'js-cj-avance', datos: { id: c.compromiso_id } }));
      if ((abierto || c.estado === 'borrador') && c.estado !== 'vencido' && !soloPrueba && p.cerrar) acc.push(U.boton({ texto: 'Derivar', variante: 'secundario', sm: true, clase: 'js-cj-derivar', datos: { id: c.compromiso_id } }));
      if (abierto && c.estado !== 'vencido' && !soloPrueba && p.reprogramar && !c.reprogramacion_pendiente) acc.push(U.boton({ texto: 'Pedir más plazo', variante: 'secundario', sm: true, clase: 'js-cj-reprog', datos: { id: c.compromiso_id } }));
      if (abierto && p.bloquear) acc.push(U.boton({ texto: 'Bloqueado por…', icono: 'candado', variante: 'secundario', sm: true, clase: 'js-cj-bloq', datos: { id: c.compromiso_id } }));
      if (p.editar && c.estado !== 'anulado') acc.push(U.boton({ texto: 'Editar', icono: 'editar', variante: 'fantasma', sm: true, clase: 'js-cj-editar', datos: { id: c.compromiso_id } }));
      if (cerrado && p.aprobar) acc.push(U.boton({ texto: 'Reabrir (objetar la evidencia)', variante: 'fantasma', sm: true, clase: 'js-cj-objetar', datos: { id: c.compromiso_id } }));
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
      // Evidencia: los registros del mismo momento (qué se hizo + enlace + archivos) van juntos.
      var grupos = [];
      (c.evidencias || []).forEach(function (e) {
        var g = grupos[grupos.length - 1];
        if (!g || g.en !== e.subido_en || g.cierre !== e.es_cierre) { g = { en: e.subido_en, por: e.subido_por, cierre: e.es_cierre, items: [], objetada: e.objetada_en ? e.objecion_motivo : '' }; grupos.push(g); }
        g.items.push(e);
      });
      grupos.forEach(function (g) {
        var fotos = '', partes = [];
        g.items.forEach(function (e) {
          if (e.tipo === 'archivo' && e.archivo) {
            if (e.archivo.es_imagen) fotos += '<a class="ct-ev__foto" href="' + esc(e.archivo.url) + '" target="_blank" rel="noopener" title="' + esc(e.archivo.nombre) + '"><img src="' + esc(e.archivo.url) + '" alt="' + esc(e.archivo.nombre) + '" loading="lazy"></a>';
            else partes.push('<a class="ct-ev__doc" href="' + esc(e.archivo.url) + '" target="_blank" rel="noopener">' + U.ico('documento', 14) + ' ' + esc(e.archivo.nombre) + '</a>');
          } else if (/^https?:\/\//i.test(e.contenido)) partes.push('<a class="ct-ev__doc" href="' + esc(e.contenido) + '" target="_blank" rel="noopener">' + U.ico('enlace', 14) + ' ' + esc(e.contenido) + '</a>');
          else partes.unshift('<span>' + esc(e.contenido) + '</span>');
        });
        var sinPrueba = g.cierre && !g.items.some(function (e) { return e.tipo === 'archivo' || e.tipo === 'enlace' || /^https?:\/\//i.test(e.contenido); });
        hist.push('<li class="ct-ev__item"><b>' + (g.cierre ? 'Evidencia de cierre' : 'Avance') + '</b> <span class="sx2-tenue">' + esc(instante(g.en)) + ' · ' + esc(nombreDe(g.por)) + '</span>' +
          '<div class="ct-ev__partes">' + partes.join('') + '</div>' + (fotos ? '<div class="ct-ev__fotos">' + fotos + '</div>' : '') +
          (sinPrueba ? '<span class="ct-chip ct-chip--gris">Solo texto (cierre anterior al 20-12)</span>' : '') +
          (g.objetada ? '<br>' + U.badge('Objetada: ' + g.objetada, 'critico') : '') + '</li>');
      });
      var bit = (c.bitacora || []).length ? '<details class="cj2-bitacora"><summary>Bitácora (' + c.bitacora.length + ')</summary><ul>' + c.bitacora.map(function (b) {
        return '<li><span class="sx2-tenue">' + esc(instante(b.en)) + ' · ' + esc(b.por === 'sistema' ? 'SIGSO' : nombreDe(b.por)) + '</span> ' + esc(b.accion) + (b.antes || b.despues ? ': ' + esc(String(b.antes || '—')) + ' → ' + esc(String(b.despues || '—')) : '') + '</li>';
      }).join('') + '</ul></details>' : '';
      drawer_.el.querySelector('.sx2-drawer__titulo').textContent = c.codigo;
      drawer_.cuerpo('<div class="cj2-ficha">' +
        '<div class="cj2-ficha__estado">' + estadoBadge(c.estado) + (c.periodo ? '<span class="sx2-tenue">Cuenta en ' + esc(nombreMes(c.periodo)) + '</span>' : '') + '</div>' +
        (c.motivo_estado ? '<p class="cj2-nota">' + U.ico('info', 14) + ' ' + esc(c.motivo_estado) + '</p>' : '') +
        (c.falta_prueba && abierto ? '<div class="ct-franja ct-franja--mal">' + U.ico('alerta', 16) + '<div>' + (c.falta_prueba.vigente
          ? '<b>Falta la prueba.</b> Se había marcado cumplida el ' + esc(fechaLarga(c.falta_prueba.cierre_previo)) + ' sin enlace, foto ni archivo. Si subes la prueba hasta el <b>' + esc(fechaLarga(c.falta_prueba.hasta)) + '</b>, recupera ese día (y su resultado).'
          : '<b>El plazo para la prueba pasó</b> (' + esc(fechaLarga(c.falta_prueba.hasta)) + '): si la marcas cumplida ahora, cuenta desde hoy.') + '</div></div>' : '') +
        (c.sin_prueba ? '<p class="cj2-nota">' + U.ico('info', 14) + ' <span>Cumplida <b>sin prueba</b> (sin enlace, foto ni archivo). La gestión puede objetarla.</span></p>' : '') +
        (c.estado === 'vencido' && p.reprogramar && !c.falta_prueba ? '<p class="cj2-nota">' + U.ico('info', 14) + ' Ya venció: el más plazo se pide antes de la fecha. Márcala cumplida con su prueba (cuenta con atraso).</p>' : '') +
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
            '<p class="cj2-nota">' + U.ico('info', 14) + ' La fecha se cambia con el botón «Cambiar fecha» de la ficha (corrección o más plazo, con motivo).</p>'),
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

  // ---------------------------------------------------------------- evidencia (20-12-2026)
  // Pedido de Luis: «que quede evidencia de que claramente se completó». Para
  // marcar cumplida se pide qué se hizo y una prueba: una foto, un archivo o un
  // enlace. Las fotos grandes se achican en el teléfono antes de subir (lado
  // mayor 1920 px, JPEG): una foto de 4 MB queda en unos 400 KB.
  var ACEPTA_ARCHIVO = 'image/jpeg,image/png,image/gif,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx';
  function pesoTexto(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function leerBase64(file) {
    return new Promise(function (ok, mal) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { mal(new Error('No se pudo leer el archivo.')); };
      r.readAsDataURL(file);
    });
  }
  function prepararArchivo(file) {
    var tal = function () { return leerBase64(file).then(function (b) { return { b64: b, nombre: file.name, peso: file.size }; }); };
    if (!/^image\/(jpeg|png)$/.test(file.type) || file.size < 1200000 || !window.createImageBitmap) return tal();
    return createImageBitmap(file).then(function (img) {
      var k = Math.min(1, 1920 / Math.max(img.width, img.height));
      var cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      var b64 = cv.toDataURL('image/jpeg', 0.85).split(',')[1];
      return { b64: b64, nombre: String(file.name || 'foto').replace(/\.(png|jpe?g)$/i, '') + '.jpg', peso: Math.round(b64.length * 0.75) };
    }).catch(tal);
  }
  // Pinta el bloque «Prueba» dentro de `caja` y devuelve cómo leerlo.
  function bloquePrueba(caja, compromisoId, opcional) {
    var lista = [];
    caja.innerHTML = '<fieldset class="ct-prueba"><legend>Prueba' + (opcional ? ' <span class="ct-prueba__nota">(opcional)</span>' : ' <span class="ct-prueba__nota ct-prueba__nota--req">obligatoria: al menos una</span>') + '</legend>' +
      '<div class="ct-prueba__botones">' +
        '<label class="sx2-boton sx2-boton--secundario ct-prueba__b">' + U.ico('camara', 16) + '<span>Tomar foto</span><input type="file" accept="image/*" capture="environment" class="js-cj-ev-file" hidden></label>' +
        '<label class="sx2-boton sx2-boton--secundario ct-prueba__b">' + U.ico('adjunto', 16) + '<span>Subir archivo o foto</span><input type="file" accept="' + ACEPTA_ARCHIVO + '" multiple class="js-cj-ev-file" hidden></label>' +
      '</div>' +
      '<ul class="ct-prueba__lista js-cj-ev-lista"></ul>' +
      '<label class="ct-prueba__enlace"><span>' + U.ico('enlace', 14) + ' O pega un enlace</span><input class="sx2-input js-cj-ev-enlace" type="url" inputmode="url" placeholder="https://drive.google.com/…  (Drive, correo, plataforma)"></label>' +
      '<p class="ct-prueba__ayuda">Fotos JPG o PNG (las grandes se achican solas) · PDF, Word, Excel o PowerPoint hasta 10 MB · hasta 10 por tarea.</p></fieldset>';
    var ul = caja.querySelector('.js-cj-ev-lista');
    function pintarLista() {
      ul.innerHTML = lista.map(function (a, i) {
        var est = a.estado === 'subiendo' ? '<span class="ct-prueba__est">Subiendo…</span>' : a.estado === 'error' ? '<span class="ct-prueba__est ct-mal">' + esc(a.msg) + '</span>' : '<span class="ct-prueba__est ct-ok">' + U.ico('check', 12) + ' Lista</span>';
        var mini = a.es_imagen && a.url ? '<img src="' + esc(a.url) + '" alt="" loading="lazy">' : U.ico(a.esFoto ? 'imagen' : 'documento', 18);
        return '<li class="ct-prueba__a' + (a.estado === 'error' ? ' is-error' : '') + '"><span class="ct-prueba__mini">' + mini + '</span><span class="ct-prueba__nom"><b>' + esc(a.nombre) + '</b>' + (a.peso ? '<small>' + pesoTexto(a.peso) + '</small>' : '') + '</span>' + est +
          '<button type="button" class="ct-prueba__x js-cj-ev-quitar" data-i="' + i + '" aria-label="Quitar ' + esc(a.nombre) + '">×</button></li>';
      }).join('');
      caja.dispatchEvent(new CustomEvent('cj-prueba', { bubbles: true }));
    }
    function subir(file) {
      var a = { nombre: file.name || 'archivo', peso: file.size, estado: 'subiendo', esFoto: /^image\//.test(file.type) };
      lista.push(a); pintarLista();
      prepararArchivo(file).then(function (p) {
        a.nombre = p.nombre; a.peso = p.peso;
        var datos = { nombre_archivo: p.nombre, contenido_base64: p.b64 };
        if (compromisoId) datos.compromiso_id = compromisoId;
        return api('cmpSubirEvidencia', datos);
      }).then(function (r) {
        if (!r || !r.ok) { a.estado = 'error'; a.msg = (r && r.message) || 'No se pudo subir.'; }
        else { a.estado = 'listo'; a.id = r.data.archivo_id; a.url = r.data.url; a.es_imagen = r.data.es_imagen; }
        pintarLista();
      }, function (e) { a.estado = 'error'; a.msg = (e && e.message) || 'No se pudo subir.'; pintarLista(); });
    }
    caja.addEventListener('change', function (ev) {
      var inp = ev.target.closest('.js-cj-ev-file'); if (!inp) return;
      Array.prototype.forEach.call(inp.files || [], function (fl) { if (lista.filter(function (x) { return x.estado !== 'error'; }).length < 10) subir(fl); });
      inp.value = '';
    });
    caja.addEventListener('input', function (ev) { if (ev.target.closest('.js-cj-ev-enlace')) caja.dispatchEvent(new CustomEvent('cj-prueba', { bubbles: true })); });
    caja.addEventListener('click', function (ev) {
      var x = ev.target.closest('.js-cj-ev-quitar'); if (!x) return;
      lista.splice(Number(x.getAttribute('data-i')), 1); pintarLista();
    });
    return {
      enlace: function () { return caja.querySelector('.js-cj-ev-enlace').value.trim(); },
      archivos: function () { return lista.filter(function (a) { return a.estado === 'listo'; }).map(function (a) { return a.id; }); },
      subiendo: function () { return lista.some(function (a) { return a.estado === 'subiendo'; }); },
      tienePrueba: function () { return !!this.enlace() || this.archivos().length > 0; }
    };
  }
  function errorEn(caja, msg) { caja.innerHTML = msg ? '<div class="ct-alerta">' + U.ico('alerta', 16) + '<div>' + esc(msg) + '</div></div>' : ''; }

  // Formulario de cierre. o = { id?, ids?, titulo, intro?, gestion?, listo? }
  //  - responsable: qué hizo + prueba obligatoria → cmpCerrarCompromiso / cmpCerrarVarios;
  //  - gestión (Director o administrador sobre lo ajeno): motivo + día en que se hizo + prueba opcional → cmpCambiarEstado.
  function formEvidencia(o) {
    var gestion = !!o.gestion;
    var d = U.drawer({
      titulo: o.titulo || 'Marcar cumplida',
      cuerpo: '<div class="ct-agregar ct-ev">' + (o.intro || '') +
        (gestion ? '<p class="cj2-nota">' + U.ico('info', 14) + ' La registras tú por la responsable: queda en la bitácora con tu nombre. Si ya la hizo antes, pon el día real (cuenta a tiempo o con atraso según ese día).</p>' +
            U.campo('Día en que se hizo', '<input class="sx2-input js-cj-ev-dia" type="date" max="' + hoyIso() + '" value="' + hoyIso() + '">') +
            U.campo('Motivo', '<textarea class="sx2-input js-cj-ev-txt" rows="2" placeholder="«La entregó por correo el 15; lo vi en la reunión»"></textarea>') :
          '<p class="cj2-nota">' + U.ico('info', 14) + (o.prueba ? ' <span>Ya la habías marcado cumplida: ahora deja la <b>prueba</b> (una foto, el archivo o el enlace). Recupera el día en que la cerraste y su resultado.</span></p>' : ' Cuenta qué hiciste y deja la prueba: una foto, el archivo o el enlace. La fecha la pone SIGSO: hoy. Si no sirve, la gestión la objeta y la tarea se reabre.</p>') +
            U.campo('¿Qué hiciste?', '<textarea class="sx2-input js-cj-ev-txt" rows="3" placeholder="«Revisé la asistencia de las 3 obras: sin ausencias»"></textarea>')) +
        '<div class="js-cj-ev-prueba"></div><div class="js-cj-ev-error"></div></div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Cancelar', clase: 'js-sx2-drawer-cerrar' }) + U.boton({ texto: 'Marcar cumplida', icono: 'check', variante: 'primario', clase: 'js-cj-ev-ok' })
    });
    d.el.classList.add('sx2-drawer--ancho');
    var prueba = bloquePrueba(d.el.querySelector('.js-cj-ev-prueba'), o.id || '', gestion);
    var btn = d.el.querySelector('.js-cj-ev-ok'), err = d.el.querySelector('.js-cj-ev-error');
    var n = o.ids ? o.ids.length : 1;
    function estado() {
      var txt = d.el.querySelector('.js-cj-ev-txt').value.trim();
      var falta = prueba.subiendo() ? 'Esperando que suba…' : txt.length < 3 ? (gestion ? 'Escribe el motivo' : 'Cuenta qué hiciste') : (!gestion && !prueba.tienePrueba()) ? 'Falta la prueba' : '';
      btn.disabled = !!falta;
      btn.lastChild.textContent = falta || (n > 1 ? 'Marcar ' + plural(n, 'cumplida', 'cumplidas') : 'Marcar cumplida');
    }
    estado();
    d.el.addEventListener('input', estado);
    d.el.addEventListener('cj-prueba', estado);
    btn.addEventListener('click', function () {
      var txt = d.el.querySelector('.js-cj-ev-txt').value.trim();
      var enlace = prueba.enlace();
      if (enlace && !/^https?:\/\/\S+$/i.test(enlace)) { errorEn(err, 'El enlace debe ser la dirección completa (https://…), sin espacios.'); return; }
      var ev = { comentario: txt, enlace: enlace, archivos: prueba.archivos() };
      var llamada = gestion
        ? api('cmpCambiarEstado', { compromiso_id: o.id, estado: 'cumplida', motivo: txt, fecha_cierre: d.el.querySelector('.js-cj-ev-dia').value, enlace: enlace, archivos: ev.archivos })
        : o.ids ? api('cmpCerrarVarios', { ids: o.ids, evidencia: ev }) : api('cmpCerrarCompromiso', { compromiso_id: o.id, evidencia: ev });
      btn.disabled = true; errorEn(err, '');
      llamada.then(function (r) {
        if (!r || !r.ok) { errorEn(err, (r && r.message) || 'No se pudo.'); estado(); return; }
        var x = r.data || {};
        if (o.ids) aviso(plural(x.hechas.length, 'tarea marcada', 'tareas marcadas') + ' (' + x.a_tiempo + ' a tiempo)' + (x.no_cerradas.length ? '. ' + x.no_cerradas.length + ' no se pudieron: ' + x.no_cerradas[0].motivo : '.'), x.no_cerradas.length ? 'error' : 'exito');
        else aviso(x.estado === 'cumplido_a_tiempo' ? 'Cumplida a tiempo.' : 'Cumplida con atraso.');
        d.cerrar(true);
        if (o.listo) o.listo(x); else recargarTodo();
      });
    });
    return d;
  }
  function formCerrar(id, gestion, prueba) {
    formEvidencia({ id: id, gestion: gestion, prueba: !!prueba && !gestion, titulo: gestion ? 'Marcar cumplida (registro de la gestión)' : prueba ? 'Subir la prueba' : 'Marcar cumplida' });
  }

  // ---------------------------------------------------------------- control de la gestión (20-12-2026)
  // El Director o el administrador corrigen lo ajeno: fecha y estado, con motivo (bitácora).
  function formCambiarFecha(c) {
    U.formulario({
      titulo: 'Cambiar la fecha · ' + c.codigo, boton: 'Cambiar la fecha',
      campos: '<p class="cj2-nota">' + U.ico('info', 14) + '<span>Hoy vence el <b>' + esc(c.fecha_limite ? fechaLarga(c.fecha_limite) : 'sin fecha') + '</b>. Queda en la bitácora con tu nombre y el motivo.</span></p>' +
        U.campo('Fecha nueva', '<input class="sx2-input" type="date" name="fecha_limite" required value="' + esc(c.fecha_limite || '') + '">') +
        '<fieldset class="ct-radios"><legend>¿Qué es este cambio?</legend>' +
          '<label><input type="radio" name="como" value="correccion" checked> <span><b>Corrección</b><small>La fecha estaba mal cargada. No cuenta como reprogramación.</small></span></label>' +
          (c.fecha_limite ? '<label><input type="radio" name="como" value="reprog"> <span><b>Más plazo</b><small>Queda como reprogramación aprobada: desde la segunda, al cerrarse cuenta «con atraso».</small></span></label>' : '') +
        '</fieldset>' +
        U.campo('Motivo', textarea('motivo', '«Se cargó mal: era el 22» · «Lo pidió el Director en la reunión»', true)),
      preparar: function (d) {
        if (!d.fecha_limite) return 'Elige la fecha nueva.';
        if (String(d.motivo || '').trim().length < 5) return 'Escribe el motivo.';
        return { compromiso_id: c.compromiso_id, fecha_limite: d.fecha_limite, motivo: d.motivo, como_reprogramacion: d.como === 'reprog' };
      },
      enviar: function (d) { return api('cmpCambiarFecha', d); },
      aviso: function (r) { return 'Fecha cambiada: vence el ' + fecha((r.data || {}).fecha_limite) + '.'; },
      listo: recargarTodo
    });
  }
  function reabrir(c) {
    formMotivo('Reabrir ' + c.codigo, c.estado === 'anulado' ? 'Vuelve a contar en el % de su responsable con su fecha (si ya venció, queda vencida).' : 'La evidencia queda marcada como no válida y la tarea vuelve a estar abierta (si ya venció, queda vencida).',
      'cmpCambiarEstado', function (m) { return { compromiso_id: c.compromiso_id, estado: 'abierta', motivo: m }; }, 'Tarea reabierta.', 'Reabrir');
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
        U.campo('Administradores del módulo', '<input class="sx2-input" name="administradores" value="' + esc((ini_.administradores || []).join(', ')) + '">', 'Correos separados por coma. Registran compromisos, aprueban lo de los integrantes y cierran el mes.'),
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
      periodo_ = paso === 0 ? mesHoy() : idMes(periodo_, paso);
      if (periodo_ > mesHoy()) periodo_ = mesHoy();
      pintar(); return;
    }
    if ((b = ev.target.closest('.js-cj-ir'))) { vista_ = b.getAttribute('data-vista'); if (b.hasAttribute('data-estado')) filtro_.estado = b.getAttribute('data-estado') || ''; detalle_ = ''; pintar(); window.scrollTo(0, 0); return; }
    if ((b = ev.target.closest('.js-cj-detalle'))) { detalle_ = b.getAttribute('data-email'); pintar(); window.scrollTo(0, 0); return; }
    if (ev.target.closest('.js-cj-volver')) { detalle_ = ''; pintar(); return; }
    if (ev.target.closest('.js-cj-imprimir')) { window.print(); return; }
    if (ev.target.closest('.js-cj-exportar')) { exportarPlanilla(); return; }
    if (ev.target.closest('.js-cj-imprimir')) { window.print(); return; }
    if (ev.target.closest('.js-cj-config-nueva')) { formConfig(); return; }
    if ((b = ev.target.closest('.js-cj-config-aprobar'))) {
      var btnCfg = b;
      btnCfg.disabled = true;
      api('cmpAprobarConfig', { config_id: btnCfg.getAttribute('data-id') }).then(function (r) {
        if (!r || !r.ok) { btnCfg.disabled = false; respuestaError(r, 'No se pudo aprobar.'); return; }
        aviso('Parámetros aprobados: rigen desde su mes.'); recargarTodo();
      });
      return;
    }
    if ((b = ev.target.closest('.js-cj-filtro'))) { filtro_.estado = b.getAttribute('data-estado') || ''; pintar(); return; }
    if (ev.target.closest('.js-cj-nuevo') || ev.target.closest('.js-cj-agregar')) { panelAgregar(); return; }
    if ((b = ev.target.closest('.js-cj-derivar'))) { formDerivar(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-traer'))) { traerMinuta(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-minuta'))) { if (window.SigsoReuniones) SigsoReuniones.abrirMinuta(b.getAttribute('data-id')); return; }
    if ((b = ev.target.closest('.js-cj-reu'))) { var g = reuniones_[Number(b.getAttribute('data-i'))]; if (g) abiertas_[g.nombre] = !abiertas_[g.nombre]; pintar(); return; }
    if ((b = ev.target.closest('.js-cj-fechas'))) { ev.stopPropagation(); panelFechas(b.getAttribute('data-id') || ''); return; }
    if (ev.target.closest('.js-cj-rein-ver')) { reinicio(false); return; }
    if (ev.target.closest('.js-cj-rein-t')) {
      var n = document.querySelectorAll('.js-cj-rein-t:checked').length, bo = document.querySelector('.js-cj-rein-ok');
      if (bo) { bo.disabled = !n; bo.lastChild.textContent = n ? 'Reiniciar ' + plural(n, 'tarea', 'tareas') : 'Marca al menos una'; }
      return;
    }
    if ((b = ev.target.closest('.js-cj-rein-ok'))) { b.disabled = true; reinicio(true); return; }
    if ((b = ev.target.closest('.js-cj-aviso-ok'))) {
      b.disabled = true;
      api('cmpGuardarAjustes', { aviso_fechas_hasta: (document.querySelector('.js-cj-aviso-hasta') || {}).value || '' }).then(function (r) {
        b.disabled = false;
        if (!r || !r.ok) { respuestaError(r); return; }
        aviso('Plazo guardado.'); recargarTodo();
      });
      return;
    }
    if ((b = ev.target.closest('.js-cj-cerrar'))) { ev.stopPropagation(); formCerrar(b.getAttribute('data-id'), b.getAttribute('data-gestion') === '1', b.getAttribute('data-prueba') === '1'); return; }
    if (ev.target.closest('.js-cj-cfecha')) { if (fichaActual_) formCambiarFecha(fichaActual_); return; }
    if (ev.target.closest('.js-cj-reabrir')) { if (fichaActual_) reabrir(fichaActual_); return; }
    if ((b = ev.target.closest('.js-cj-vincular'))) { panelVincular(b.getAttribute('data-email')); return; }
    if ((b = ev.target.closest('.js-cj-t-limpiar'))) { filtro_ = { estado: '', persona: '', texto: '', tipo: '' }; pintar(); return; }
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
      formMotivo('Anular el compromiso', 'Sale del total y no se puede deshacer. No se anula lo que ya contó en un mes cerrado.', 'cmpAnularCompromiso', function (m) { return { compromiso_id: idA, motivo: m }; }, 'Compromiso anulado.', 'Anular');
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
    if ((b = ev.target.closest('.js-cj-solomes'))) { soloMes_ = b.getAttribute('data-v') === '1'; pintar(); return; }
    if ((b = ev.target.closest('.js-cj-solomes-t'))) { soloMes_ = b.getAttribute('data-id') === '1'; pintar(); return; }
    if (ev.target.closest('.js-cj-varias')) { panelMarcarVarias(); return; }
    if ((b = ev.target.closest('.js-cj-desc-abrir'))) { panelDescriptor(b.getAttribute('data-email')); return; }
    if ((b = ev.target.closest('.js-cj-pf-nueva'))) { formFija(null, b.getAttribute('data-email') || ''); return; }
    if ((b = ev.target.closest('.js-cj-pf-ed'))) { formFija(plantillas_[b.getAttribute('data-id')], ''); return; }
    if ((b = ev.target.closest('.js-cj-pf-ok'))) {
      var btnPf = b;
      btnPf.disabled = true;
      api('cmpResolverPlantillaFija', { plantilla_id: btnPf.getAttribute('data-id'), aprobar: true }).then(function (r) {
        if (!r || !r.ok) { btnPf.disabled = false; return respuestaError(r, 'No se pudo aprobar.'); }
        aviso('Actividad del cargo aprobada' + (r.data.tareas_nuevas ? ': se crearon ' + plural(r.data.tareas_nuevas, 'tarea', 'tareas') + ' con fecha.' : '.')); recargarTodo();
      });
      return;
    }
    if ((b = ev.target.closest('.js-cj-pf-no'))) {
      var idPn = b.getAttribute('data-id');
      formMotivo('No aprobar la actividad del cargo', 'No crea tareas. Se puede corregir y volver a proponer.', 'cmpResolverPlantillaFija', function (m) { return { plantilla_id: idPn, aprobar: false, motivo: m }; }, 'Actividad del cargo no aprobada.', 'No aprobar');
      return;
    }
    if ((b = ev.target.closest('.js-cj-pf-baja'))) {
      var idPb = b.getAttribute('data-id');
      formMotivo('Dar de baja la actividad del cargo', 'Deja de crearse. Las que tiene por delante y abiertas se anulan; lo ya cumplido o vencido queda como está.', 'cmpBajaPlantillaFija', function (m) { return { plantilla_id: idPb, motivo: m }; }, 'Actividad del cargo dada de baja.', 'Dar de baja');
      return;
    }
    if ((b = ev.target.closest('.js-cj-persona-ed'))) { formPersona(b.getAttribute('data-email')); return; }
    if (ev.target.closest('.js-cj-persona-nueva')) { formPersona(''); return; }
    if (ev.target.closest('.js-cj-ajustes')) { formAjustes(); return; }
    if (ev.target.closest('.js-cj-importar')) { formImportar(); return; }
    if ((b = ev.target.closest('.js-cj-cerrar-q'))) {
      var idQ = b.getAttribute('data-id');
      U.confirmar({ titulo: 'Cerrar ' + nombreMes(idQ), texto: 'Se congelan los resultados de todas las personas y ya no cambian. Solo se cierra si cuadra.', boton: 'Cerrar el mes' }).then(function (si) {
        if (!si) return;
        api('cmpCerrarPeriodo', { periodo_id: idQ }).then(function (r) { if (!r || !r.ok) return respuestaError(r); aviso(nombreMes(idQ) + ' cerrado: ' + r.data.cuadratura.leyenda + '.'); pintar(); });
      });
      return;
    }
    if ((b = ev.target.closest('.js-cj-ficha'))) { if (b.getAttribute('data-id')) abrirFicha(b.getAttribute('data-id')); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.closest('#cj2 .js-cj-mes')) { periodo_ = ev.target.value || mesHoy(); pintar(); return; }
    if (ev.target.closest('#cj2 .js-cj-persona')) { filtro_.persona = ev.target.value; pintar(); return; }
    if (ev.target.closest('#cj2 .js-cj-t-estado')) { filtro_.estado = ev.target.value; pintar(); return; }
    if (ev.target.closest('#cj2 .js-cj-t-tipo')) { filtro_.tipo = ev.target.value; pintar(); return; }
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
    // 20-12: Mi trabajo cierra con el mismo formulario (qué se hizo + foto, archivo o enlace).
    cerrarConEvidencia: function (id, listo) { return formEvidencia({ id: id, listo: listo }); },
    // Para las pruebas del navegador y para enlazar desde otros módulos.
    _estado: function () { return { vista: vista_, periodo: periodo_, detalle: detalle_, ini: ini_ }; }
  };
})();
