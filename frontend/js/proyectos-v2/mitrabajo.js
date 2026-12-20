/**
 * proyectos-v2/mitrabajo.js — "Mi trabajo": lo que me toca a MÍ en todo
 * SIGSO, en un solo lugar (decisión 2026-09-24: un solo Mi trabajo). Reúne:
 *  - las tareas de todos mis proyectos (responsable o colaborador), y
 *  - mis compromisos personales (actividades sin proyecto: propios, no
 *    planificados, asignados por mi jefatura, recurrentes).
 * Siempre personal, también para ADM/Gerencia: el trabajo del equipo vive en
 * Mi departamento y en Gerencia.
 *
 * Se pinta en dos lugares con la MISMA vista (un "host" le dice dónde):
 *  - el módulo "Mi trabajo" del shell (SigsoMiTrabajoV2, #actividades-contenido);
 *  - Proyectos → Mi trabajo (PY.vistas.mitrabajo), solo para cuentas que no
 *    tienen el módulo; las demás van al módulo.
 *
 * - Mis tareas: agrupadas por urgencia, "Confirmar fecha" cuando una tarea
 *   asignada espera confirmación, y el panel único para actualizar (tarea de
 *   proyecto o compromiso personal, misma acción actualizarTareaProyecto).
 * - Mis horas: mapa de calor de 14 días por proyecto (y "Personales"), solo
 *   lectura; un día lleva al panel de la tarea para corregirlo.
 */
(function () {
  'use strict';

  var PY = window.PYv2;
  var U = UIv2;
  var DIAS = 14;
  var PERSONAL = '__personal';
  var TAMANO = { S: 'Chica (~2 h)', M: 'Mediana (~1 día)', L: 'Grande (~3 días)', XL: 'Muy grande (~1 semana+)' };
  var f = { modo: 'lista', filtro: '', proyecto: '' };
  try { f.modo = localStorage.getItem('sigso_py2_modo_mitrabajo') || 'lista'; } catch (e) { /* sin storage */ }
  var grafico_ = null;

  // Dónde se está pintando la vista (ver cabecera del archivo).
  var hostProyectos = {
    migas: 'Proyectos',
    pintar: function (o) { PY.pintar(o); },
    recargar: function () { PY.recargarVista(); },
    abrirProyecto: function (id, seccion) { PY.abrirProyecto(id, { seccion: seccion || undefined, desdeMiTrabajo: true }); }
  };
  var host_ = hostProyectos;

  function clave(v) {
    var d = new Date(v);
    if (isNaN(d.getTime())) return '';
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function diffDias(k, hoy) {
    if (!k) return null;
    var a = k.split('-').map(Number), b = hoy.split('-').map(Number);
    return Math.round((Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(b[0], b[1] - 1, b[2])) / 86400000);
  }
  function sumarDias(k, n) {
    var p = k.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
  }
  var fmtSantiago = (function () {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: (window.SIGSO_CONFIG || {}).TIMEZONE || 'America/Santiago' }); } catch (e) { return null; }
  })();
  function claveLocal(v) { var d = new Date(v); return isNaN(d.getTime()) ? '' : (fmtSantiago ? fmtSantiago.format(d) : clave(v)); }
  function cuando(dd) {
    if (dd === null) return 'Sin fecha';
    if (dd < 0) return 'Venció hace ' + (-dd) + (dd === -1 ? ' día' : ' días');
    if (dd === 0) return 'Vence hoy';
    if (dd === 1) return 'Vence mañana';
    return 'En ' + dd + ' días';
  }
  function abierta(a) { return a.estado !== 'TERMINADA' && a.estado !== 'CANCELADA'; }
  // Solo quien responde por la tarea confirma la fecha (Actividades.confirmar):
  // a quien colabora no se le pide.
  function porConfirmar(a) { return !!a.fecha_propuesta && !a.confirmada_en && abierta(a) && a.soy_responsable !== false; }
  function grupoDe(a) { return a.personal ? PERSONAL : a.proyecto_id; }
  function nombreGrupo(a) { return a.personal ? 'Personales' : a.proyecto_nombre; }

  function cargar() {
    // Lo que cambió en Mi trabajo invalida los proyectos guardados para abrir tareas rápido.
    if (PY.olvidarProyectoCacheado) PY.olvidarProyectoCacheado();
    return Promise.all([
      PY.api('listarMisTareasProyectos', { incluir_personales: true }),
      PY.api('listarMiBitacoraProyectos', { incluir_personales: true }),
      PY.api('listarProyectos', {}),
      PY.cargarMiPerfil(),
      // Módulo 3B: los ítems de solicitudes a mi cargo (abiertos).
      PY.api('getColaSolicitudes', { solo_mios: true }),
      // E2 «Una sola lista»: compromisos de Cumplimiento, formación y pedidos a mi cargo.
      PY.api('getMiTrabajoOtros', {})
    ]).then(function (r) {
      var d = (r[0] && r[0].ok && r[0].data) || { tareas: [], entregables: [] };
      var otros = (r[5] && r[5].ok && r[5].data) || { items: [], ocultar_actividades: [], fallas: [] };
      var ocultar = {};
      (otros.ocultar_actividades || []).forEach(function (id) { ocultar[id] = true; });
      var yo = PY.miEmail();
      // Proyectos donde puedo crearme una tarea: activos y donde participo
      // (ADM puede en cualquiera, igual que en el backend).
      var esAdm = PY.miRol() === 'ADM';
      var proyectos = ((r[2] && r[2].ok && r[2].data) || []).filter(function (p) {
        if (p.estado === 'CERRADO' || p.estado === 'CANCELADO') return false;
        if (esAdm) return true;
        if (String(p.lider_email || '').toLowerCase() === yo) return true;
        return (p.integrantes || []).some(function (i) { return String(i.email || '').toLowerCase() === yo; });
      }).map(function (p) { return { id: p.proyecto_id, nombre: p.nombre }; });
      return {
        // Las tareas de minuta que ya están en Cumplimiento se ven una sola vez: como compromiso (E2-b).
        tareas: (d.tareas || []).filter(function (a) { return !ocultar[a.actividad_id]; }), entregables: d.entregables || [], proyectos: proyectos,
        otros: (otros.items || []).map(otroComoTarea),
        fallasOtros: !(r[5] && r[5].ok) ? ['Cumplimiento, formación y pedidos'] : (otros.fallas || []),
        bitacora: (r[1] && r[1].ok) ? (r[1].data || []) : [],
        solicitudes: (r[4] && r[4].ok && r[4].data && r[4].data.items) || [],
        errorSolicitudes: !(r[4] && r[4].ok),
        error: !(r[0] && r[0].ok) ? ((r[0] && r[0].message) || 'No se pudo cargar tu trabajo.') : ''
      };
    });
  }

  // --- E2: lo que vive fuera de las tareas ---------------------------------------------
  // Cada origen conserva sus reglas: aquí solo se ve y se llega a su lugar. Lo único que
  // se hace desde Mi trabajo es cerrar un compromiso con su evidencia (mismo diálogo).
  var ORIGEN_OTRO = {
    cumplimiento: { nombre: 'Cumplimiento', icono: 'diana', ir: 'Abrir en Cumplimiento' },
    formacion: { nombre: 'Formación', icono: 'medalla', ir: 'Entregar' },
    pedido: { nombre: 'Pedido', icono: 'bandeja', ir: 'Abrir el pedido' },
    // U2 (17-12): videos por revisar antes de publicarlos (o los propios que observaron).
    revision: { nombre: 'Revisión de video', icono: 'ojo', ir: 'Abrir Por revisar' }
  };
  function otroComoTarea(x) {
    return { _otro: x, actividad_id: 'otro:' + x.origen + ':' + x.id, titulo: x.titulo, estado: 'EN_CURSO',
      fecha_compromiso: x.fecha || '', semaforo: x.vencido ? 'atrasada' : '' };
  }
  function esOtro(a) { return !!(a && a._otro); }
  function filaOtro(a) {
    var x = a._otro, o = ORIGEN_OTRO[x.origen] || { nombre: x.origen, icono: 'info', ir: 'Abrir' };
    var tono = a._dd !== null && a._dd < 0 || x.vencido ? 'critico' : (a._dd === 0 ? 'alerta' : (x.borrador ? 'neutro' : 'primario'));
    var meta = ['<span class="sx2-py-mt-meta__proy sx2-py-mt-meta__origen">' + U.ico(o.icono, 11) + '<span class="sx2-cortar">' + U.esc(o.nombre + (x.codigo ? ' · ' + x.codigo : '')) + '</span></span>'];
    meta.push(U.esc(x.estado_txt || ''));
    if (x.origen === 'pedido' && x.detalle) meta.push('<span class="sx2-cortar">' + U.esc(x.detalle) + '</span>');
    if (x.nota) meta.push('<span class="sx2-cortar">' + U.esc(x.nota) + '</span>');
    var botones = (x.origen === 'cumplimiento' && !x.borrador
      ? U.boton({ texto: 'Marcar cumplida', icono: 'check', sm: true, variante: 'secundario', clase: 'js-py2m-cmp-cerrar', datos: { id: x.id } }) : '') +
      U.boton({ soloIcono: true, icono: 'derecha', sm: true, variante: 'fantasma', titulo: o.ir, clase: 'js-py2m-otro', datos: { id: a.actividad_id } });
    var cuando = x.origen === 'pedido' && x.nota ? x.nota : (x.borrador ? 'Sin fecha' : cuandoCorto(a._dd));
    return '<li class="sx2-py-mt-fila sx2-py-mt-fila--otro sx2-tono-' + tono + '" data-py2-otro="' + U.esc(a.actividad_id) + '" tabindex="0" title="' + U.esc(x.titulo) + '">' +
      '<span class="sx2-py-punto"></span>' +
      '<span class="sx2-py-mt-cuerpo"><strong class="sx2-cortar">' + U.esc(x.titulo) + '</strong>' +
        '<span class="sx2-py-mt-meta">' + meta.join('<span class="sx2-py-mt-meta__sep" aria-hidden="true">·</span>') + '</span></span>' +
      '<span class="sx2-py-mt-cuando' + (tono === 'critico' ? ' sx2-delta--mal' : '') + '">' + U.esc(cuando) + '</span>' +
      '<span class="sx2-flex sx2-py-mt-acciones">' + botones + '</span>' +
    '</li>';
  }
  function irAOtro(a) {
    var x = a && a._otro;
    if (!x || !window.SigsoShell) return;
    if (x.origen === 'cumplimiento') SigsoShell.irAItem('cumplimiento_jefaturas', 'mias');
    else SigsoShell.irAItem(x.ir.modulo, x.ir.item);
  }
  // E2-a: cerrar un compromiso desde Mi trabajo, con la misma regla de Cumplimiento (evidencia).
  function cerrarCompromiso(id) {
    // 20-12-2026: para marcarla cumplida hay que dejar una prueba (foto, archivo o
    // enlace). El formulario es el del módulo de cumplimiento, que sabe subir fotos.
    var CJ = window.SigsoCumplimientoJefaturas;
    if (CJ && CJ.cerrarConEvidencia) { CJ.cerrarConEvidencia(id, function () { host_.recargar(); }); return; }
    U.formulario({
      titulo: 'Marcar cumplida', boton: 'Marcar cumplida',
      campos: '<p class="sx2-tenue" style="margin:0 0 10px;font-size:.8125rem">Cuenta qué hiciste y deja el enlace donde se puede ver (Drive, correo, plataforma). La fecha la pone SIGSO: hoy.</p>' +
        U.campo('¿Qué hiciste?', '<textarea class="sx2-input" name="comentario" rows="3" required></textarea>') +
        U.campo('Enlace de la prueba', '<input class="sx2-input" type="url" name="enlace" required placeholder="https://…">'),
      preparar: function (dd) {
        var txt = String(dd.comentario || '').trim(), enl = String(dd.enlace || '').trim();
        if (txt.length < 3) return 'Cuenta qué hiciste.';
        if (!/^https?:\/\/\S+$/i.test(enl)) return 'Pega el enlace completo (https://…).';
        return { compromiso_id: id, evidencia: { comentario: txt, enlace: enl } };
      },
      enviar: function (datos) { return PY.api('cmpCerrarCompromiso', datos); },
      aviso: 'Compromiso cumplido. Ya cuenta en tu % de cumplimiento.',
      listo: function () { host_.recargar(); }
    });
  }

  // --- Lista ------------------------------------------------------------------------
  // Etapa 2 de la auditoría (16-10-2026): "Para hoy" junta lo atrasado y lo que
  // vence hoy; lo de más adelante queda plegado. Un solo vocabulario: el ESTADO
  // (qué hago) va en texto y el PLAZO (a tiempo / atrasada) en el color del punto.
  function grupos(tareas, hoy) {
    // Una fecha por confirmar todavía no es un compromiso: va a su propio
    // grupo y no cuenta como atrasada (mismo criterio que el Inicio).
    var g = { confirmar: [], atrasadas: [], hoy: [], semana: [], despues: [], sinFecha: [] };
    tareas.forEach(function (a) {
      var dd = diffDias(clave(a.fecha_compromiso || a.fecha_propuesta), hoy);
      a._dd = dd;
      if (porConfirmar(a)) g.confirmar.push(a);
      else if (a.semaforo === 'atrasada' || (dd !== null && dd < 0)) g.atrasadas.push(a);
      else if (dd === null) g.sinFecha.push(a);
      else if (dd === 0) g.hoy.push(a);
      else if (dd <= 7) g.semana.push(a);
      else g.despues.push(a);
    });
    g.paraHoy = g.atrasadas.concat(g.hoy);
    return g;
  }

  var ESTADO_TXT = { NO_INICIADA: 'Por empezar', EN_CURSO: 'En curso', BLOQUEADA: 'Bloqueada', EN_REVISION: 'En revisión', TERMINADA: 'Terminada', CANCELADA: 'Cancelada' };
  // El siguiente paso natural de la tarea, en un solo botón.
  var RAPIDA = {
    NO_INICIADA: { accion: 'avance', texto: 'Empezar', icono: 'derecha' },
    EN_CURSO: { accion: 'listo', texto: 'Terminar', icono: 'check' },
    BLOQUEADA: { accion: 'desbloqueo', texto: 'Destrabar', icono: 'llave' }
  };
  function botonesFila(a) {
    if (porConfirmar(a)) {
      return '<span class="sx2-flex sx2-py-mt-acciones">' +
        U.boton({ texto: 'Otra fecha', sm: true, clase: 'js-py2m-otra', datos: { id: a.actividad_id } }) +
        U.boton({ texto: 'Confirmar', icono: 'check', sm: true, variante: 'primario', clase: 'js-py2m-confirmar', datos: { id: a.actividad_id } }) +
      '</span>';
    }
    var r = RAPIDA[a.estado];
    return '<span class="sx2-flex sx2-py-mt-acciones">' +
      (r ? U.boton({ texto: r.texto, icono: r.icono, sm: true, variante: 'secundario', clase: 'js-py2m-rapida', datos: { id: a.actividad_id, accion: r.accion } })
         : '<span class="sx2-tenue" style="font-size:.75rem">Esperando revisión</span>') +
      U.boton({ soloIcono: true, icono: 'menu', sm: true, variante: 'fantasma', titulo: 'Más opciones', clase: 'js-py2m-mas', datos: { id: a.actividad_id } }) +
    '</span>';
  }

  function chipOrigen(a) {
    if (a.personal) {
      return '<span class="sx2-py-ref sx2-py-ref--personal">' + U.ico('persona', 12) + '<span class="sx2-cortar">' + U.esc(a.proyecto_texto || 'Personal') + '</span></span>';
    }
    return '<button type="button" class="sx2-py-ref" data-py2-proyecto="' + U.esc(a.proyecto_id) + '" title="Ver tus tareas en este proyecto">' + U.ico('carpeta', 12) + '<span class="sx2-cortar">' + U.esc(a.proyecto_nombre) + '</span></button>';
  }

  // Fila compacta (rediseño 16-10-2026, tras verla con 62 tareas reales): el
  // título y UNA línea de datos en texto simple, sin pastillas apiladas. El
  // color del punto es el plazo; a la derecha, cuándo vence y el botón.
  function cuandoCorto(dd) {
    if (dd === null) return 'Sin fecha';
    if (dd < 0) return 'Venció hace ' + (-dd) + ' d';
    if (dd === 0) return 'Vence hoy';
    if (dd === 1) return 'Mañana';
    return 'En ' + dd + ' días';
  }
  function fila(a) {
    if (esOtro(a)) return filaOtro(a);
    var tono = PY.tonoTarea(a);
    var av = Math.round(Number(a.avance_pct) || 0);
    var confirmar = porConfirmar(a);
    var meta = [];
    meta.push(a.personal
      ? '<span class="sx2-py-mt-meta__proy">' + U.ico('persona', 11) + '<span class="sx2-cortar">' + U.esc(a.proyecto_texto || 'Personal') + '</span></span>'
      : '<button type="button" class="sx2-py-mt-meta__proy sx2-py-mt-meta__proy--enlace" data-py2-proyecto="' + U.esc(a.proyecto_id) + '" title="Ver tus tareas en ' + U.esc(a.proyecto_nombre) + '">' + U.ico('carpeta', 11) + '<span class="sx2-cortar">' + U.esc(a.proyecto_nombre) + '</span></button>');
    if (!confirmar) meta.push(U.esc(ESTADO_TXT[a.estado] || a.estado) + (av && a.estado !== 'NO_INICIADA' ? ' ' + av + '%' : ''));
    if (a.soy_responsable === false) meta.push('<span class="sx2-py-mt-meta__colab">Colaboras</span>');
    if (a.prioridad === 'P1' || a.prioridad === 'P2') meta.push('<span class="sx2-py-mt-meta__prio sx2-tono-' + (a.prioridad === 'P1' ? 'critico' : 'alerta') + '">' + a.prioridad + '</span>');
    if (a.recurrencia && a.recurrencia !== 'NINGUNA') meta.push(a.recurrencia === 'SEMANAL' ? '↻ semanal' : '↻ mensual');
    if (a.origen === 'EMERGENTE') meta.push('No planificado');
    if (a.estado === 'BLOQUEADA' && a.bloqueo_motivo) meta.push('<span class="sx2-py-mt-meta__bloqueo">' + U.ico('candado', 11) + U.esc(a.bloqueo_motivo) + '</span>');
    return '<li class="sx2-py-mt-fila sx2-tono-' + tono + '" data-py2-mt="' + U.esc(a.actividad_id) + '" tabindex="0" title="' + U.esc(a.titulo) + '">' +
      '<span class="sx2-py-punto"></span>' +
      '<span class="sx2-py-mt-cuerpo">' +
        '<strong class="sx2-cortar">' + U.esc(a.titulo) + '</strong>' +
        '<span class="sx2-py-mt-meta">' + meta.join('<span class="sx2-py-mt-meta__sep" aria-hidden="true">·</span>') + '</span>' +
      '</span>' +
      '<span class="sx2-py-mt-cuando' + (!confirmar && a._dd !== null && a._dd < 0 ? ' sx2-delta--mal' : '') + '">' +
        (confirmar ? 'Propuesta: ' + PY.fecha(a.fecha_propuesta) : U.esc(cuandoCorto(a._dd))) + '</span>' +
      botonesFila(a) +
    '</li>';
  }

  // Un grupo muestra hasta TOPE tareas; el resto con "Ver todas" (con 29
  // atrasadas la pantalla se volvía una pared). El grupo abierto se recuerda
  // mientras la persona esté en la página.
  var TOPE = 6;
  var expandidos_ = {};
  function tarjetaGrupo(titulo, icono, tono, lista, i, vacio, id, ayuda) {
    if (!lista.length && !vacio) return '';
    id = id || titulo;
    var todas = expandidos_[id] || lista.length <= TOPE + 2;
    var visibles = todas ? lista : lista.slice(0, TOPE);
    return '<section class="sx2-card sx2-py-mt-grupo sx2-entra" style="--i:' + i + '">' +
      '<div class="sx2-card__cab"><h2 class="sx2-card__titulo"><span class="sx2-py-mt-ico sx2-tono-' + tono + '">' + U.ico(icono, 15) + '</span>' + U.esc(titulo) +
        ' <span class="sx2-card__sub">' + lista.length + '</span></h2>' +
        (ayuda ? '<span class="sx2-tenue sx2-py-mt-grupo__ayuda">' + U.esc(ayuda) + '</span>' : '') + '</div>' +
      (lista.length ? '<ul class="sx2-py-mt-lista">' + visibles.map(fila).join('') + '</ul>' +
        (lista.length > visibles.length ? '<button type="button" class="sx2-py-mt-ver js-py2m-ver" data-id="' + U.esc(id) + '">' + U.ico('abajo', 14) + 'Ver las ' + lista.length + '</button>'
          : (expandidos_[id] && lista.length > TOPE + 2 ? '<button type="button" class="sx2-py-mt-ver js-py2m-ver" data-id="' + U.esc(id) + '">' + U.ico('arriba', 14) + 'Mostrar menos</button>' : ''))
        : U.vacio({ icono: 'check', texto: vacio })) +
    '</section>';
  }

  var MAX_SOL = 6;
  function tarjetaSolicitudes(d, i, todas) {
    var B = window.SigsoBandejaV2;
    if (!B) return '';
    if (d.errorSolicitudes) {
      return '<section class="sx2-card sx2-py-mt-sol sx2-entra" style="--i:' + i + '">' + U.vacio({ icono: 'alerta', titulo: 'No se pudieron revisar tus solicitudes', texto: 'Tus tareas sí están al día en esta pantalla. Actualiza para reintentar.' }) + '</section>';
    }
    if (!d.solicitudes.length) return '';
    var lista = B.ordenarMios(d.solicitudes);
    var r = B.resumenMios(lista);
    var visibles = todas ? lista : lista.slice(0, MAX_SOL);
    var partes = [];
    if (r.fuera) partes.push(r.fuera + ' fuera de plazo');
    if (r.recibir) partes.push(r.recibir + ' por recibir');
    if (r.respondieron) partes.push(r.respondieron + (r.respondieron === 1 ? ' con respuesta nueva' : ' con respuestas nuevas'));
    if (r.sinFecha) partes.push(r.sinFecha + ' sin fecha comprometida');
    var bandeja = window.SigsoShell && SigsoShell.tieneModulo && SigsoShell.tieneModulo('bandeja');
    return '<section class="sx2-card sx2-py-mt-sol sx2-entra" style="--i:' + i + '">' +
      '<div class="sx2-card__cab"><h2 class="sx2-card__titulo"><span class="sx2-py-mt-ico sx2-tono-hito">' + U.ico('bandeja', 15) + '</span>Solicitudes a tu cargo' +
        ' <span class="sx2-card__sub">' + lista.length + '</span></h2>' +
        (bandeja ? U.boton({ texto: 'Abrir la Bandeja', icono: 'derecha', sm: true, variante: 'fantasma', clase: 'js-py2m-bandeja' }) : '') + '</div>' +
      (partes.length ? '<p class="sx2-tenue" style="margin:0 0 8px;font-size:.8125rem">' + U.esc(partes.join(' · ')) + '</p>' : '') +
      '<ul class="sx2-py-mt-lista">' + visibles.map(B.filaMia).join('') + '</ul>' +
      (lista.length > visibles.length ? '<div style="text-align:center;padding-top:8px">' + U.boton({ texto: 'Ver las ' + lista.length, icono: 'abajo', sm: true, variante: 'fantasma', clase: 'js-py2m-todas-sol' }) + '</div>' : '') +
    '</section>';
  }

  function todasAbiertas(d) { return d.tareas.filter(abierta).concat(d.otros || []); }
  function filtrar(d) {
    return todasAbiertas(d).filter(function (a) {
      if (ORIGEN_OTRO[f.filtro]) return esOtro(a) && a._otro.origen === f.filtro;
      if (esOtro(a)) return !f.proyecto && f.filtro !== 'bloqueadas' && f.filtro !== 'confirmar';
      if (f.proyecto && grupoDe(a) !== f.proyecto) return false;
      if (f.filtro === 'bloqueadas') return a.estado === 'BLOQUEADA';
      if (f.filtro === 'confirmar') return porConfirmar(a);
      return true;
    });
  }

  function vistaLista(d, hoy) {
    var lista = filtrar(d);
    var g = grupos(lista, hoy);
    var soloGrupo = f.filtro === 'hoy' ? 'hoy' : (f.filtro === 'semana' ? 'semana' : '');
    var confirmar = f.filtro === 'confirmar';
    var cuerpo;
    if (f.filtro === 'solicitudes') {
      cuerpo = tarjetaSolicitudes(d, 2, true) || U.card({ cuerpo: U.vacio({ icono: 'check', texto: 'No tienes solicitudes a tu cargo.' }) });
    } else if (ORIGEN_OTRO[f.filtro]) {
      cuerpo = tarjetaGrupo(ORIGEN_OTRO[f.filtro].nombre, ORIGEN_OTRO[f.filtro].icono, 'primario', lista, 2, 'Nada pendiente aquí.', 'o-' + f.filtro);
    } else if (!todasAbiertas(d).length) {
      cuerpo = U.card({ cuerpo: U.vacio({ icono: 'check', titulo: 'No tienes tareas abiertas',
        texto: 'Cuando te asignen una tarea aparecerá aquí. También puedes anotar un compromiso propio con "Nueva tarea".' }) }) +
        (!f.proyecto && !f.filtro ? tarjetaSolicitudes(d, 3) : '');
    } else if (confirmar) {
      cuerpo = tarjetaGrupo('Esperan que confirmes la fecha', 'calendario', 'primario', lista, 2, 'Nada por confirmar.');
    } else {
      var luego = g.despues.concat(g.sinFecha);
      // Orden = por dónde empezar: lo que vence hoy, lo atrasado (de la más
      // antigua), confirmar fechas y la semana.
      var hoyVacio = soloGrupo === 'hoy' && !g.paraHoy.length;
      cuerpo = ((!soloGrupo || soloGrupo === 'hoy') ? tarjetaGrupo('Vencen hoy', 'diana', 'alerta', g.hoy, 2, '', 'hoy') : '') +
        ((!soloGrupo || soloGrupo === 'hoy') ? tarjetaGrupo('Atrasadas', 'alerta', 'critico', g.atrasadas, 2, hoyVacio ? 'Nada atrasado ni que venza hoy. ¡Bien!' : '', 'atrasadas',
          g.atrasadas.length > TOPE ? 'Las más antiguas primero. Si la fecha ya no corresponde, ábrela y cámbiala en Editar (pide un motivo).' : '') : '') +
        (!soloGrupo ? tarjetaGrupo('Esperan que confirmes la fecha', 'check', 'info', g.confirmar, 2, '', 'confirmar') : '') +
        ((!soloGrupo || soloGrupo === 'semana') ? tarjetaGrupo('Esta semana', 'calendario', 'primario', g.semana, 3, soloGrupo ? 'Nada vence en los próximos 7 días.' : '', 'semana') : '') +
        (!f.filtro && !f.proyecto ? tarjetaSolicitudes(d, 4) : '') +
        // Lo de más adelante no compite por atención: plegado.
        (!soloGrupo && luego.length ? '<details class="sx2-card sx2-py-mt-hechas sx2-entra" style="--i:5"><summary>' + U.ico('reloj', 15) + 'Más adelante y sin fecha <span class="sx2-card__sub">' + luego.length + '</span></summary>' +
          '<ul class="sx2-py-mt-lista">' + luego.map(fila).join('') + '</ul></details>' : '');
    }

    // Terminadas en los últimos 7 días: se archivan solas, pero se pueden ver.
    var hechas = d.tareas.filter(function (a) {
      if (a.estado !== 'TERMINADA' || !a.fecha_terminada) return false;
      var dd = diffDias(clave(a.fecha_terminada), hoy);
      return dd !== null && dd >= -7 && (!f.proyecto || grupoDe(a) === f.proyecto);
    });
    if (hechas.length && !f.filtro) {
      cuerpo += '<details class="sx2-card sx2-py-mt-hechas sx2-entra" style="--i:6"><summary>' + U.ico('check', 15) + 'Terminadas esta semana <span class="sx2-card__sub">' + hechas.length + '</span></summary>' +
        '<ul class="sx2-py-mt-lista">' + hechas.map(function (a) {
          return '<li class="sx2-py-mt-fila sx2-tono-ok" data-py2-mt="' + U.esc(a.actividad_id) + '" tabindex="0"><span class="sx2-py-punto"></span>' +
            '<span class="sx2-apilado" style="gap:4px;min-width:0;flex:1"><strong class="sx2-cortar">' + U.esc(a.titulo) + '</strong><span class="sx2-flex">' + chipOrigen(a) + '</span></span>' +
            '<span class="sx2-py-mt-cuando">Terminada el ' + PY.fecha(a.fecha_terminada) + '</span></li>';
        }).join('') + '</ul></details>';
    }

    var ents = d.entregables.filter(function (e) { return !f.proyecto || e.proyecto_id === f.proyecto; });
    // Entregables en lista compacta (una tarjeta grande por entregable llenaba
    // la columna con 32): los 5 más urgentes y "Ver todos".
    var entVisibles = expandidos_.entregables ? ents : ents.slice(0, 5);
    var entHtml = ents.length ? '<ul class="sx2-py-mt-ents">' + entVisibles.map(function (e) {
      var dd = diffDias(clave(e.fecha_comprometida), hoy);
      var tono = e.estado === 'OBSERVADO' ? 'alerta' : (dd !== null && dd < 0 ? 'critico' : (e.estado === 'ENTREGADO' ? 'primario' : 'neutro'));
      return '<li class="sx2-tono-' + tono + '"><button type="button" class="sx2-py-mt-ent" data-py2-proyecto="' + U.esc(e.proyecto_id) + '" data-seccion="archivos" title="' + U.esc(e.nombre + ' · ' + e.proyecto_nombre) + '">' +
        '<span class="sx2-py-punto"></span>' +
        '<span class="sx2-py-mt-cuerpo"><strong class="sx2-cortar">' + U.esc(e.nombre) + '</strong>' +
          '<span class="sx2-py-mt-meta"><span class="sx2-cortar">' + U.esc(e.proyecto_nombre) + '</span>' +
          (e.estado === 'OBSERVADO' ? '<span class="sx2-py-mt-meta__sep">·</span><span class="sx2-py-mt-meta__prio sx2-tono-alerta">Corregir</span>' : (e.estado === 'ENTREGADO' ? '<span class="sx2-py-mt-meta__sep">·</span>En revisión' : '')) + '</span></span>' +
        '<span class="sx2-py-mt-cuando' + (dd !== null && dd < 0 ? ' sx2-delta--mal' : '') + '">' + U.esc(cuandoCorto(dd)) + '</span>' +
      '</button></li>';
    }).join('') + '</ul>' +
      (ents.length > 5 ? '<button type="button" class="sx2-py-mt-ver js-py2m-ver" data-id="entregables">' + U.ico(expandidos_.entregables ? 'arriba' : 'abajo', 14) + (expandidos_.entregables ? 'Mostrar menos' : 'Ver los ' + ents.length) + '</button>' : '')
      : U.vacio({ icono: 'bandera', texto: 'Sin entregables pendientes.' });
    var entAtr = ents.filter(function (e) { var dd = diffDias(clave(e.fecha_comprometida), hoy); return dd !== null && dd < 0; }).length;

    // Dónde está mi carga: tareas abiertas por proyecto (y personales).
    var porProy = {};
    d.tareas.filter(abierta).forEach(function (a) {
      var k = grupoDe(a);
      var x = porProy[k] || (porProy[k] = { id: k, nombre: nombreGrupo(a), personal: !!a.personal, n: 0, atr: 0 });
      x.n++; if (a.semaforo === 'atrasada') x.atr++;
    });
    var proys = Object.keys(porProy).map(function (k) { return porProy[k]; }).sort(function (a, b) { return b.n - a.n; });
    var max = Math.max.apply(null, proys.map(function (x) { return x.n; }).concat([1]));
    var carga = proys.length ? '<ul class="sx2-py-mt-proys">' + proys.map(function (x) {
      return '<li><button type="button" class="sx2-py-mt-proy js-py2m-proy" data-id="' + U.esc(x.id) + '">' +
        '<span class="sx2-entre"><span class="sx2-flex" style="gap:6px;min-width:0">' + U.ico(x.personal ? 'persona' : 'carpeta', 13) + '<span class="sx2-cortar">' + U.esc(x.nombre) + '</span></span><strong>' + x.n + (x.atr ? ' <span class="sx2-delta--mal">· ' + x.atr + ' atr.</span>' : '') + '</strong></span>' +
        U.barra(Math.round(x.n / max * 100), x.atr ? 'critico' : 'primario') + '</button></li>';
    }).join('') + '</ul>' : U.vacio({ icono: 'carpeta', texto: 'Sin tareas abiertas.' });

    return '<div class="sx2-grid sx2-grid--estira">' +
      '<div class="sx2-col-8 sx2-apilado">' + cuerpo + '</div>' +
      '<div class="sx2-col-4 sx2-col--apila sx2-apilado">' +
        U.card({ titulo: 'Dónde está mi carga', icono: 'capas', sub: 'tareas abiertas', i: 3, cuerpo: carga }) +
        U.card({ titulo: 'Mis entregables', icono: 'bandera', sub: ents.length + (entAtr ? ' · ' + entAtr + ' vencidos' : ''), i: 4, cuerpo: entHtml }) +
      '</div>' +
    '</div>';
  }

  // --- Mis horas ----------------------------------------------------------------------
  // Por tarea y día manda el REGISTRO_DIA; si no hay, suman las horas de los
  // check-in (mismo criterio que v1 y que la sección Equipo).
  function horas(d, hoy) {
    var dias = [];
    for (var i = DIAS - 1; i >= 0; i--) dias.push(sumarDias(hoy, -i));
    var enV = {};
    dias.forEach(function (x) { enV[x] = true; });
    var tareas = {};
    d.tareas.forEach(function (a) { tareas[a.actividad_id] = a; });
    var reg = {}, chk = {};
    d.bitacora.forEach(function (b) {
      if (!tareas[b.actividad_id]) return;
      if (b.tipo === 'REGISTRO_DIA' && b.dia && enV[b.dia]) (reg[b.actividad_id] = reg[b.actividad_id] || {})[b.dia] = b;
      else if (b.tipo !== 'REGISTRO_DIA' && b.horas) {
        var k = claveLocal(b.timestamp);
        if (!enV[k]) return;
        var m = (chk[b.actividad_id] = chk[b.actividad_id] || {});
        m[k] = (m[k] || 0) + Number(b.horas);
      }
    });
    var porProy = {};
    Object.keys(tareas).forEach(function (id) {
      var a = tareas[id];
      dias.forEach(function (x) {
        var r = reg[id] && reg[id][x];
        var h = r ? (Number(r.horas) || 0) : ((chk[id] && chk[id][x]) || 0);
        if (!r && !h) return;
        var k = grupoDe(a);
        var p = porProy[k] || (porProy[k] = { id: k, nombre: nombreGrupo(a), personal: !!a.personal, total: 0, porDia: {}, detalle: {} });
        p.total += h;
        p.porDia[x] = (p.porDia[x] || 0) + h;
        (p.detalle[x] = p.detalle[x] || []).push({ tarea: a, horas: h, estado: r ? r.estado_dia : '', nota: r ? r.nota : '' });
      });
    });
    return { dias: dias, porProy: porProy };
  }

  var LETRA = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  function vistaHoras(d, hoy) {
    var h = horas(d, hoy);
    var proys = Object.keys(h.porProy).map(function (k) { return h.porProy[k]; }).sort(function (a, b) { return b.total - a.total; });
    var total = proys.reduce(function (s, p) { return s + p.total; }, 0);
    var porDia = h.dias.map(function (x) { return proys.reduce(function (s, p) { return s + (p.porDia[x] || 0); }, 0); });
    var semana = porDia.slice(-7).reduce(function (s, v) { return s + v; }, 0);
    var anterior = porDia.slice(0, 7).reduce(function (s, v) { return s + v; }, 0);
    var diasConReg = porDia.filter(function (v) { return v > 0; }).length;
    var r1 = function (v) { return Math.round(v * 10) / 10; };

    // Siempre 4 indicadores. (Antes leía `nSol`, que solo existe dentro de
    // pintar(): la pestaña "Mis horas" lanzaba ReferenceError y Mi trabajo
    // quedaba en el esqueleto de carga -- y como la pestaña se recuerda, quedaba
    // así cada vez que la persona volvía.)
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'reloj', tono: 'primario', etiqueta: 'Últimos 7 días', valor: r1(semana), sufijo: ' h',
        tendencia: anterior ? { texto: (semana >= anterior ? '+' : '') + r1(semana - anterior) + ' h vs semana anterior', tono: semana >= anterior ? 'ok' : 'alerta', icono: semana >= anterior ? 'tendencia' : 'tendenciaBaja' } : null }) +
      U.kpi({ i: 1, icono: 'calendario', tono: 'info', etiqueta: '14 días', valor: r1(total), sufijo: ' h', unidad: diasConReg + (diasConReg === 1 ? ' día con registro' : ' días con registro') }) +
      U.kpi({ i: 2, icono: 'carpeta', tono: 'hito', etiqueta: 'Frentes', valor: proys.length, unidad: 'proyectos o personales' }) +
      U.kpi({ i: 3, icono: 'rayo', tono: porDia.some(function (v) { return v > 9; }) ? 'alerta' : 'neutro', etiqueta: 'Días de más de 9 h', valor: porDia.filter(function (v) { return v > 9; }).length, unidad: 'en 14 días' }) +
    '</div>';

    if (!proys.length) {
      return kpis + U.card({ cuerpo: U.vacio({ icono: 'reloj', titulo: 'Sin horas en los últimos 14 días', texto: 'Registra horas con "Actualizar" en cualquiera de tus tareas.' }) });
    }
    var cab = h.dias.map(function (x) {
      var dt = new Date(x + 'T12:00:00Z'), w = dt.getUTCDay();
      return '<span class="sx2-py-calor__dia' + (w === 0 || w === 6 ? ' sx2-py-calor__dia--finde' : '') + (x === hoy ? ' sx2-py-calor__dia--hoy' : '') + '"><b>' + LETRA[w] + '</b>' + x.slice(8) + '</span>';
    }).join('');
    var mapa = '<div class="sx2-py-calor" style="--dias:' + h.dias.length + '">' +
      '<div class="sx2-py-calor__fila sx2-py-calor__fila--cab"><span></span>' + cab + '<span class="sx2-py-calor__total">Total</span></div>' +
      proys.map(function (p) {
        return '<div class="sx2-py-calor__fila"><span class="sx2-py-calor__persona"><span class="sx2-py-mt-ico sx2-tono-' + (p.personal ? 'hito' : 'primario') + '">' + U.ico(p.personal ? 'persona' : 'carpeta', 12) + '</span><span class="sx2-cortar">' + U.esc(p.nombre) + '</span></span>' +
          h.dias.map(function (x) {
            var v = p.porDia[x] || 0;
            var nivel = !p.detalle[x] ? 0 : (v > 9 ? 5 : (v > 6 ? 4 : (v > 3 ? 3 : (v > 0 ? 2 : 1))));
            return '<button type="button" class="sx2-py-calor__celda sx2-py-calor__celda--' + nivel + '"' +
              (p.detalle[x] ? ' data-py2m-celda="' + U.esc(p.id) + '|' + x + '"' : ' disabled') + ' title="' + U.esc(p.nombre + ' · ' + PY.fecha(x) + (v ? ' · ' + r1(v) + ' h' : '')) + '">' + (v ? r1(v) : '') + '</button>';
          }).join('') +
          '<span class="sx2-py-calor__total">' + r1(p.total) + ' h</span></div>';
      }).join('') +
      '<div class="sx2-py-calor__fila sx2-py-mt-totales"><span class="sx2-py-calor__persona"><strong>Total del día</strong></span>' +
        porDia.map(function (v) { return '<span class="sx2-py-calor__total' + (v > 9 ? ' sx2-delta--mal' : '') + '" style="text-align:center">' + (v ? r1(v) : '·') + '</span>'; }).join('') +
        '<span class="sx2-py-calor__total"><strong>' + r1(total) + ' h</strong></span></div>' +
    '</div>';

    return kpis + '<div class="sx2-grid sx2-grid--estira">' +
      '<div class="sx2-col-8">' + U.card({ titulo: 'Mi dedicación día a día', icono: 'calendario', sub: 'clic en un día para ver o corregir', i: 2, cuerpo: mapa }) + '</div>' +
      '<div class="sx2-col-4 sx2-col--apila">' + U.card({ titulo: 'Horas por día', icono: 'grafico', i: 3,
        cuerpo: '<div class="sx2-py-grafico sx2-py-grafico--alto"><canvas id="py2-grafico-mishoras" role="img" aria-label="Mis horas por día y proyecto"></canvas></div>' }) + '</div>' +
    '</div>';
  }

  // --- Pintado ---------------------------------------------------------------------
  function pintar(d) {
    var hoy = PY.hoyClave();
    var yo = PY.persona(PY.miEmail(), PY.miNombre());
    var abiertas = d.tareas.filter(abierta);
    var otros = d.otros || [];
    var g = grupos(abiertas.concat(otros), hoy);
    var nOrigen = {};
    otros.forEach(function (a) { nOrigen[a._otro.origen] = (nOrigen[a._otro.origen] || 0) + 1; });
    var frentes = {};
    abiertas.forEach(function (a) { frentes[grupoDe(a)] = nombreGrupo(a); });
    var nProy = Object.keys(frentes).filter(function (k) { return k !== PERSONAL; }).length;
    var nPers = abiertas.filter(function (a) { return a.personal; }).length;
    var bloqueadas = abiertas.filter(function (a) { return a.estado === 'BLOQUEADA'; }).length;
    var confirmar = abiertas.filter(porConfirmar).length;
    var hora = Number(new Intl.DateTimeFormat('es-CL', { hour: 'numeric', hour12: false, timeZone: 'America/Santiago' }).format(new Date()));
    var saludo = hora < 12 ? 'Buenos días' : (hora < 20 ? 'Buenas tardes' : 'Buenas noches');
    var resumen = !abiertas.length ? 'No tienes tareas abiertas.'
      : 'Tienes ' + abiertas.length + (abiertas.length === 1 ? ' tarea abierta' : ' tareas abiertas') +
        (nProy ? ' en ' + nProy + (nProy === 1 ? ' proyecto' : ' proyectos') : '') +
        (nPers ? (nProy ? ' y ' : ': ') + nPers + (nPers === 1 ? ' personal' : ' personales') : '') +
        (g.atrasadas.length ? ' · ' + g.atrasadas.length + ' atrasada' + (g.atrasadas.length === 1 ? '' : 's') : '') + '.';
    var masTxt = [];
    if (nOrigen.cumplimiento) masTxt.push(nOrigen.cumplimiento + (nOrigen.cumplimiento === 1 ? ' compromiso' : ' compromisos') + ' de Cumplimiento');
    if (nOrigen.formacion) masTxt.push(nOrigen.formacion + (nOrigen.formacion === 1 ? ' tarea' : ' tareas') + ' de formación');
    if (nOrigen.pedido) masTxt.push(nOrigen.pedido + (nOrigen.pedido === 1 ? ' pedido' : ' pedidos') + ' a tu cargo');
    if (nOrigen.revision) masTxt.push(nOrigen.revision + (nOrigen.revision === 1 ? ' video por revisar' : ' videos por revisar'));
    if (masTxt.length) resumen = (abiertas.length ? resumen.replace(/\.$/, '') + ' · ' : '') + masTxt.join(' · ') + '.';
    var nSol = (d.solicitudes || []).length;
    if (nSol) resumen = (abiertas.length ? resumen.replace(/\.$/, '') + ' · ' : 'Sin tareas abiertas · ') + nSol + (nSol === 1 ? ' ítem de solicitud' : ' ítems de solicitudes') + ' a tu cargo.';

    var cabecera = '<header class="sx2-cabecera sx2-entra">' +
      '<div class="sx2-flex" style="gap:16px;align-items:center;min-width:0">' + U.avatar(yo, 'lg') +
        '<div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + U.esc(host_.migas) + '</span>' +
          '<h1>' + saludo + (yo.nombre && yo.nombre !== yo.email ? ', ' + U.esc(String(yo.nombre).split(' ')[0]) : '') + '</h1>' +
          '<span class="sx2-tenue" style="font-size:.875rem">' + U.esc(resumen) + '</span>' +
        '</div></div>' +
      '<div class="sx2-cabecera__acciones">' +
        U.segmento([{ id: 'lista', texto: 'Mis tareas', icono: 'tareas' }, { id: 'horas', texto: 'Mis horas', icono: 'reloj' },
          { id: 'cumplimiento', texto: 'Mi puntualidad', icono: 'grafico' }, { id: 'responsabilidades', texto: 'Mis responsabilidades', icono: 'lista' }], f.modo, 'js-py2m-modo') +
        U.boton({ texto: 'No planificado', icono: 'rayo', variante: 'fantasma', clase: 'js-py2m-emergente', titulo: 'Anotar algo que surgió y te tomó tiempo' }) +
        U.boton({ texto: 'Nueva tarea', icono: 'nueva', variante: 'primario', clase: 'js-py2m-nueva' }) +
      '</div>' +
    '</header>';

    if (d.error) return cabecera + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: d.error }) });
    if (f.modo === 'horas') return cabecera + vistaHoras(d, hoy);
    // Plan de control (P3): el índice de cumplimiento propio. Lo pinta
    // cumplimiento-v2.js en el marcador, al montar (alMontar).
    if (f.modo === 'cumplimiento') return cabecera + '<div data-cumpl-host data-alcance="yo"></div>';
    // Plan de control (P2): el mapa de responsabilidades propio (responsabilidades-v2.js).
    if (f.modo === 'responsabilidades') return cabecera + '<div data-resp-host data-alcance="yo"></div>';

    // Cuatro indicadores como mucho; cada uno filtra la lista (otro clic lo quita).
    // Franja delgada de indicadores (antes, tarjetas grandes que empujaban la
    // lista hacia abajo). Cada uno filtra; otro toque lo quita.
    function stat(id, icono, tono, n, texto, sub) {
      return '<button type="button" class="sx2-py-mt-stat sx2-tono-' + tono + ' js-py2m-stat" data-filtro="' + id + '" aria-pressed="' + (f.filtro === id ? 'true' : 'false') + '">' +
        '<span class="sx2-py-mt-stat__ico">' + U.ico(icono, 15) + '</span><strong>' + n + '</strong><span>' + U.esc(texto) + (sub ? ' <small>' + U.esc(sub) + '</small>' : '') + '</span></button>';
    }
    var kpis = '<div class="sx2-py-mt-stats sx2-entra" style="--i:1" role="group" aria-label="Filtrar tus tareas">' +
      stat('hoy', 'alerta', g.atrasadas.length ? 'critico' : 'alerta', g.paraHoy.length, 'para hoy', g.atrasadas.length ? '(' + g.atrasadas.length + ' atrasadas)' : '') +
      stat('semana', 'calendario', 'primario', g.semana.length, 'esta semana') +
      stat('bloqueadas', 'candado', 'hito', bloqueadas, bloqueadas === 1 ? 'bloqueada' : 'bloqueadas') +
      (confirmar ? stat('confirmar', 'check', 'info', confirmar, 'por confirmar') : '') +
      (nSol ? stat('solicitudes', 'bandeja', 'hito', nSol, 'de solicitudes') : '') +
      (nOrigen.cumplimiento ? stat('cumplimiento', 'diana', 'info', nOrigen.cumplimiento, 'de Cumplimiento') : '') +
      (nOrigen.formacion ? stat('formacion', 'medalla', 'info', nOrigen.formacion, 'de formación') : '') +
      (nOrigen.pedido ? stat('pedido', 'bandeja', 'info', nOrigen.pedido, nOrigen.pedido === 1 ? 'pedido' : 'pedidos') : '') +
      (nOrigen.revision ? stat('revision', 'ojo', 'info', nOrigen.revision, nOrigen.revision === 1 ? 'video por revisar' : 'videos por revisar') : '') +
    '</div>' +
    (d.fallasOtros && d.fallasOtros.length ? '<p class="sx2-tenue sx2-entra" style="--i:1;margin:0 0 8px;font-size:.8125rem">' + U.ico('alerta', 13) + ' No se pudo revisar: ' + U.esc(d.fallasOtros.join(', ')) + '. Lo demás está al día.</p>' : '');
    // Filtros activos a la vista, con su forma de quitarlos.
    var activos = [];
    if (f.proyecto) activos.push(U.chip({ texto: (frentes[f.proyecto] || 'Proyecto') + '  ✕', icono: f.proyecto === PERSONAL ? 'persona' : 'carpeta', activo: true, clase: 'js-py2m-proy', datos: { id: f.proyecto }, titulo: 'Quitar este filtro' }));
    if (f.filtro) activos.push(U.chip({ texto: 'Ver todo', icono: 'equis', clase: 'js-py2m-todo' }));
    var chips = activos.length ? '<div class="sx2-chips sx2-entra" style="--i:1">' + activos.join('') + '</div>' : '';
    return cabecera + kpis + chips + vistaLista(d, hoy);
  }

  function colorVar(raiz, v) {
    var el = document.createElement('span');
    el.style.color = 'var(' + v + ')';
    el.style.display = 'none';
    raiz.appendChild(el);
    var c = getComputedStyle(el).color;
    el.remove();
    return c;
  }
  function dibujar(raiz, d) {
    if (grafico_) { grafico_.destroy(); grafico_ = null; }
    var c = raiz.querySelector('#py2-grafico-mishoras');
    if (!c || !window.Chart) return;
    var h = horas(d, PY.hoyClave());
    var proys = Object.keys(h.porProy).map(function (k) { return h.porProy[k]; }).sort(function (a, b) { return b.total - a.total; });
    var paleta = ['--sx-primario', '--sx-hito', '--sx-ok', '--sx-alerta', '--sx-info', '--sx-critico'].map(function (v) { return colorVar(raiz, v); });
    var t3 = colorVar(raiz, '--sx-texto-3');
    grafico_ = new Chart(c, {
      type: 'bar',
      data: { labels: h.dias.map(function (x) { return x.slice(8) + '/' + x.slice(5, 7); }),
        datasets: proys.slice(0, 6).map(function (p, i) {
          return { label: p.nombre, data: h.dias.map(function (x) { return Math.round((p.porDia[x] || 0) * 10) / 10; }), backgroundColor: paleta[i], borderRadius: 4, maxBarThickness: 18 };
        }) },
      options: {
        maintainAspectRatio: false, animation: U.reducirMovimiento() ? false : { duration: 700 },
        scales: { x: { stacked: true, grid: { display: false }, ticks: { color: t3, font: { size: 10 }, maxRotation: 0 } },
          y: { stacked: true, beginAtZero: true, grid: { color: colorVar(raiz, '--sx-borde-suave') }, ticks: { color: t3, font: { size: 10 } } } },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, color: colorVar(raiz, '--sx-texto-2'), font: { size: 11 } } } }
      }
    });
  }

  // --- Acciones ----------------------------------------------------------------------
  function tarea(d, id) { return d.tareas.filter(function (a) { return a.actividad_id === id; })[0]; }
  function otro(d, id) { return (d.otros || []).filter(function (a) { return a.actividad_id === id; })[0]; }

  // Una tarea de proyecto se abre cargando su proyecto por detrás; un
  // compromiso personal, con su propio detalle. Mismo panel en los dos casos.
  function abrir(a, opts) {
    if (!a) return;
    opts = Object.assign({ alGuardar: function () { host_.recargar(); } }, opts || {});
    if (a.personal) PY.abrirTareaPersonal(a.actividad_id, Object.assign({ base: a }, opts));
    else PY.abrirTareaDeProyecto(a.proyecto_id, a.actividad_id, opts);
  }

  function abrirDia(d, grupo, dia) {
    var p = horas(d, PY.hoyClave()).porProy[grupo];
    var items = (p && p.detalle[dia]) || [];
    var dr = U.drawer({
      titulo: PY.fecha(dia, true),
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(p ? p.nombre : '') + '</span>',
      cuerpo: '<ul class="sx2-lista">' + items.map(function (it) {
        return '<li class="sx2-py-dia-item" data-act="' + U.esc(it.tarea.actividad_id) + '" tabindex="0">' +
          '<span class="sx2-apilado" style="gap:2px;flex:1;min-width:0"><strong class="sx2-cortar">' + U.esc(it.tarea.titulo) + '</strong>' +
            (it.nota ? '<span class="sx2-tenue" style="font-size:.78rem">' + U.esc(it.nota) + '</span>' : '') + '</span>' +
          '<span class="sx2-flex">' + (it.estado ? U.badge(it.estado.replace(/_/g, ' '), 'neutro', true) : '') + '<strong>' + (Math.round(it.horas * 10) / 10) + ' h</strong></span>' +
        '</li>';
      }).join('') + '</ul>',
      pie: '<span class="sx2-tenue" style="font-size:.8125rem;flex:1;align-self:center">Clic en una tarea para corregir ese día.</span>'
    });
    dr.el.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-act]');
      if (!t) return;
      dr.cerrar(true);
      abrir(tarea(d, t.getAttribute('data-act')), { actualizar: true, dia: dia });
    });
  }

  // Nueva tarea / no planificado. Con proyecto se crea como tarea de ese
  // proyecto (mía); sin proyecto, como compromiso personal (con tamaño y, si
  // se quiere, repetición). "No planificado" = lo mismo, fechado hoy.
  function abrirNueva(d, emergente) {
    var hoy = PY.hoyClave();
    PY.formulario({
      titulo: emergente ? 'Anotar algo no planificado' : 'Nueva tarea',
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + (emergente
        ? 'Algo que surgió hoy y te tomó tiempo: queda en tu registro y en el de tu jefatura.'
        : 'Queda a tu nombre, confirmada con la fecha que elijas.') + '</span>',
      boton: emergente ? 'Anotar' : 'Crear tarea',
      campos: PY.campo('Qué', '<input class="sx2-input" name="titulo" maxlength="140" placeholder="' + (emergente ? 'Ej: Atender urgencia de un cliente' : 'Ej: Editar 3 videos de testimonios') + '">') +
        '<div class="sx2-form__fila">' +
          PY.campo(emergente ? 'Fecha' : 'Vence', '<input class="sx2-input" type="date" name="fecha_compromiso" value="' + (emergente ? hoy : '') + '">') +
          PY.campo('Tamaño', '<select class="sx2-select" name="tamano">' + Object.keys(TAMANO).map(function (t) {
            return '<option value="' + t + '"' + (t === (emergente ? 'S' : 'M') ? ' selected' : '') + '>' + TAMANO[t] + '</option>';
          }).join('') + '</select>') +
        '</div>' +
        PY.campo('¿De un proyecto?', '<select class="sx2-select js-py2m-proyecto" name="proyecto_id"><option value="">No — es un compromiso personal</option>' +
          d.proyectos.map(function (p) { return '<option value="' + U.esc(p.id) + '">' + U.esc(p.nombre) + '</option>'; }).join('') + '</select>',
          d.proyectos.length ? 'Si es de un proyecto, queda como tarea tuya en ese proyecto.' : 'No participas en proyectos activos: quedará como compromiso personal.') +
        (emergente ? '' : '<label class="sx2-campo js-py2m-repetir"><span class="sx2-campo__et">Se repite</span><select class="sx2-select" name="recurrencia">' +
          '<option value="NINGUNA">No</option><option value="SEMANAL">Cada semana</option><option value="MENSUAL">Cada mes</option></select>' +
          '<span class="sx2-campo__ayuda">Al terminarla se crea sola la siguiente.</span></label>'),
      alMontar: function (form) {
        var sel = form.querySelector('.js-py2m-proyecto'), rep = form.querySelector('.js-py2m-repetir');
        if (sel && rep) sel.addEventListener('change', function () { rep.hidden = !!sel.value; });
      },
      preparar: function (x) {
        if (!x.titulo) return 'Escribe qué es la tarea.';
        if (!x.fecha_compromiso) return emergente ? 'Indica la fecha.' : 'Indica cuándo vence.';
        var origen = emergente ? 'EMERGENTE' : 'PROPIA';
        if (x.proyecto_id) {
          return { accion_: 'crearTareaProyecto', proyecto_id: x.proyecto_id, titulo: x.titulo, responsable_email: PY.miEmail(),
            responsable_nombre: PY.miNombre(), fecha_compromiso: x.fecha_compromiso, tamano: x.tamano, prioridad: 'P3', origen: origen };
        }
        return { accion_: 'crearActividad', titulo: x.titulo, fecha_compromiso: x.fecha_compromiso, tamano: x.tamano, origen: origen, recurrencia: x.recurrencia || 'NINGUNA' };
      },
      enviar: function (x) { var accion = x.accion_; delete x.accion_; return PY.api(accion, x); },
      aviso: emergente ? 'Anotado.' : 'Tarea creada.',
      listo: function () { host_.recargar(); }
    });
  }

  function proponerOtraFecha(a) {
    PY.formulario({
      titulo: 'Proponer otra fecha', boton: 'Proponer',
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(a.titulo) + ' · te proponen el ' + PY.fecha(a.fecha_propuesta, true) + '</span>',
      campos: PY.campo('Fecha que puedes cumplir', '<input class="sx2-input" type="date" name="fecha_compromiso" value="' + String(a.fecha_propuesta || '').slice(0, 10) + '">') +
        PY.campo('Motivo', '<textarea class="sx2-input" name="motivo" maxlength="500" placeholder="Quien te la asignó lo verá."></textarea>'),
      preparar: function (x) {
        if (!x.fecha_compromiso) return 'Indica la fecha.';
        if (!x.motivo) return 'Cuenta brevemente por qué.';
        return { actividad_id: a.actividad_id, fecha_compromiso: x.fecha_compromiso, motivo: x.motivo };
      },
      accion: 'confirmarActividad', aviso: 'Fecha propuesta.', listo: function () { host_.recargar(); }
    });
  }

  // Botón directo de la fila: Empezar / Terminar / Destrabar, sin abrir el panel.
  // "Terminar" pregunta antes (cerrar una tarea no se deshace desde aquí).
  function accionRapida(a, accion, boton) {
    if (!a) return;
    var paso = accion === 'listo'
      ? U.confirmar({ titulo: '¿La terminaste?', texto: '"' + a.titulo + '" quedará como terminada hoy.', boton: 'Sí, terminada' })
      : Promise.resolve(true);
    paso.then(function (si) {
      if (!si) return;
      boton.disabled = true;
      PY.api('actualizarTareaProyecto', { proyecto_id: a.personal ? '' : a.proyecto_id, actividad_id: a.actividad_id, accion: accion }).then(function (r) {
        boton.disabled = false;
        if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo actualizar.', 'error'); return; }
        PY.aviso(accion === 'listo' ? (r.data && r.data.actividad && r.data.actividad.estado === 'EN_REVISION' ? 'Enviada a revisión.' : '¡Tarea terminada!')
          : (accion === 'avance' ? 'Tarea en curso.' : 'Tarea destrabada.'), 'exito');
        host_.recargar();
      });
    });
  }

  // Menú ⋯ de la fila. Va al <body> (fijo) para que ninguna tarjeta lo recorte.
  var menuFila_ = null;
  function cerrarMenuFila() {
    if (!menuFila_) return;
    menuFila_.remove();
    menuFila_ = null;
    document.removeEventListener('click', fueraMenuFila, true);
    document.removeEventListener('keydown', escMenuFila, true);
    window.removeEventListener('scroll', cerrarMenuFila, true);
  }
  function fueraMenuFila(ev) { if (menuFila_ && !menuFila_.contains(ev.target)) cerrarMenuFila(); }
  function escMenuFila(ev) { if (ev.key === 'Escape') { ev.stopPropagation(); cerrarMenuFila(); } }
  function abrirMenuFila(boton, a) {
    cerrarMenuFila();
    if (!a) return;
    function item(id, icono, texto, sub) {
      return '<button type="button" class="sx2-menu__item" data-py2m-menu="' + id + '" role="menuitem">' + U.ico(icono, 16) +
        '<span>' + U.esc(texto) + (sub ? '<small>' + U.esc(sub) + '</small>' : '') + '</span></button>';
    }
    var r = boton.getBoundingClientRect();
    var capa = document.createElement('div');
    capa.className = 'sx2 sx2-py-mt-menu';
    capa.style.top = Math.round(r.bottom + 6) + 'px';
    capa.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
    capa.innerHTML = '<div class="sx2-menu" role="menu">' +
      item('actualizar', 'tendencia', 'Contar cómo va', 'Avance, horas o una nota') +
      (a.estado !== 'BLOQUEADA' && a.estado !== 'EN_REVISION' ? item('bloqueo', 'candado', 'Me bloqueé', 'Avisa qué te impide seguir') : '') +
      item('horas', 'reloj', 'Solo anotar horas') +
      '<span class="sx2-menu__sep"></span>' +
      item('detalle', 'ojo', 'Ver detalle') +
    '</div>';
    document.body.appendChild(capa);
    menuFila_ = capa;
    capa.addEventListener('click', function (ev) {
      var it = ev.target.closest('[data-py2m-menu]');
      if (!it) return;
      var id = it.getAttribute('data-py2m-menu');
      cerrarMenuFila();
      if (id === 'detalle') abrir(a);
      else abrir(a, { actualizar: true, accion: id === 'actualizar' ? '' : id });
    });
    setTimeout(function () {
      document.addEventListener('click', fueraMenuFila, true);
      document.addEventListener('keydown', escMenuFila, true);
      window.addEventListener('scroll', cerrarMenuFila, true);
    }, 0);
    var primero = capa.querySelector('button');
    if (primero) primero.focus();
  }

  function alMontar(raiz, d, host) {
    host_ = host || hostProyectos;
    dibujar(raiz, d);
    if (window.SigsoCumplimiento) SigsoCumplimiento.montarPendientes(raiz);
    if (window.SigsoResponsabilidades) SigsoResponsabilidades.montarPendientes(raiz);
    raiz.addEventListener('click', function (ev) {
      var t = ev.target, b;
      if ((b = t.closest('.js-py2m-rapida'))) { ev.stopPropagation(); accionRapida(tarea(d, b.getAttribute('data-id')), b.getAttribute('data-accion'), b); return; }
      if ((b = t.closest('.js-py2m-mas'))) { ev.stopPropagation(); abrirMenuFila(b, tarea(d, b.getAttribute('data-id'))); return; }
      if (t.closest('.js-py2m-todo')) { f.filtro = ''; host_.pintar({ sinAnimacion: true }); return; }
      if ((b = t.closest('.js-py2m-modo'))) {
        f.modo = b.getAttribute('data-id');
        try { localStorage.setItem('sigso_py2_modo_mitrabajo', f.modo); } catch (e) { /* sin storage */ }
        host_.pintar();
        return;
      }
      if (t.closest('.js-py2m-nueva')) { abrirNueva(d, false); return; }
      if (t.closest('.js-py2m-emergente')) { abrirNueva(d, true); return; }
      if ((b = t.closest('.js-py2m-ver'))) { var gid = b.getAttribute('data-id'); expandidos_[gid] = !expandidos_[gid]; host_.pintar({ sinAnimacion: true }); return; }
      if ((b = t.closest('.js-py2m-stat, .sx2-kpi[data-filtro]'))) { var k = b.getAttribute('data-filtro'); f.filtro = (k === 'todas' || f.filtro === k) ? '' : k; host_.pintar({ sinAnimacion: true }); return; }
      if (t.closest('.js-py2m-bandeja')) { if (window.SigsoShell) SigsoShell.irAModulo('bandeja'); return; }
      if (t.closest('.js-py2m-todas-sol')) { f.filtro = 'solicitudes'; host_.pintar({ sinAnimacion: true }); window.scrollTo(0, 0); return; }
      if ((b = t.closest('.js-py2m-proy'))) { var id = b.getAttribute('data-id'); f.proyecto = f.proyecto === id ? '' : id; host_.pintar({ sinAnimacion: true }); return; }
      if ((b = t.closest('[data-py2-proyecto]'))) {
        ev.stopPropagation();
        // Puente (Etapa 4): el chip de una tarea lleva a "Mis tareas" de ese
        // proyecto, no a su Resumen; un entregable, a Archivos.
        var secc = b.getAttribute('data-seccion');
        if (!secc) { PY.misTareasTrabajo = true; secc = 'trabajo'; }
        host_.abrirProyecto(b.getAttribute('data-py2-proyecto'), secc);
        return;
      }
      if ((b = t.closest('.js-py2m-confirmar'))) {
        ev.stopPropagation();
        b.disabled = true;
        PY.api('confirmarActividad', { actividad_id: b.getAttribute('data-id') }).then(function (r) {
          b.disabled = false;
          if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo confirmar.', 'error'); return; }
          PY.aviso('Fecha confirmada.', 'exito');
          host_.recargar();
        });
        return;
      }
      if ((b = t.closest('.js-py2m-otra'))) { ev.stopPropagation(); proponerOtraFecha(tarea(d, b.getAttribute('data-id'))); return; }
      if ((b = t.closest('.js-py2m-actualizar'))) { ev.stopPropagation(); abrir(tarea(d, b.getAttribute('data-id')), { actualizar: true }); return; }
      if ((b = t.closest('[data-py2m-celda]'))) { var p = b.getAttribute('data-py2m-celda').split('|'); abrirDia(d, p[0], p[1]); return; }
      if ((b = t.closest('.js-py2m-cmp-cerrar'))) { ev.stopPropagation(); cerrarCompromiso(b.getAttribute('data-id')); return; }
      if ((b = t.closest('.js-py2m-otro, [data-py2-otro]'))) { irAOtro(otro(d, b.getAttribute('data-id') || b.getAttribute('data-py2-otro'))); return; }
      if ((b = t.closest('[data-py2-mt]'))) abrir(tarea(d, b.getAttribute('data-py2-mt')));
    });
    raiz.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[data-py2-mt], [data-py2-otro]')) { ev.preventDefault(); ev.target.click(); }
    });
    var calor = raiz.querySelector('.sx2-py-calor');
    if (calor) calor.scrollLeft = calor.scrollWidth;
  }

  // Módulo 3B: si cambió una solicitud (desde su panel o una fila), se
  // recarga la vista si está mostrando la tarjeta de solicitudes.
  document.addEventListener('sigso:solicitudes-cambio', function () {
    var t = document.querySelector('.sx2-py-mt-sol');
    if (t && t.offsetParent !== null) host_.recargar();
  });

  // El Inicio v2 usa el MISMO cálculo de horas (misma regla, mismos números).
  PY.calcularHoras = horas;
  PY.porConfirmar = porConfirmar;

  PY.vistas.mitrabajo = {
    cargar: cargar, pintar: pintar, alMontar: alMontar,
    correos: function () { return [PY.miEmail()]; }
  };

  // =========================================================================
  // Módulo "Mi trabajo" del shell (SigsoMiTrabajoV2): la misma vista, en
  // #actividades-contenido, con el interruptor "Volver a la versión clásica"
  // (actividades.js queda un ciclo como respaldo).
  // =========================================================================
  var mod = { datos: null, turno: 0 };
  function cont() { return document.getElementById('actividades-contenido'); }
  function montar() {
    var c = cont();
    if (!c) return null;
    c.classList.add('sx2');
    var sec = document.getElementById('modulo-mi_trabajo');
    if (sec) sec.classList.add('sigso-py-sin-cabecera-modulo');
    return c;
  }
  function desmontar() {
    var c = cont();
    if (c) { c.classList.remove('sx2'); c.innerHTML = ''; }
    var sec = document.getElementById('modulo-mi_trabajo');
    if (sec) sec.classList.remove('sigso-py-sin-cabecera-modulo');
  }
  var hostModulo = {
    migas: 'Mi espacio',
    pintar: function (o) { pintarModulo(o); },
    recargar: function () { cargarModulo(true); },
    abrirProyecto: function (id, seccion) {
      if (!window.SigsoShell || !SigsoShell.tieneModulo('proyectos')) { PY.aviso('No tienes acceso al módulo Proyectos.', 'error'); return; }
      SigsoShell.irAModulo('proyectos');
      if (window.SigsoProyectosV2 && SigsoProyectosV2.activo()) PY.abrirProyecto(id, { seccion: seccion || undefined, desdeMiTrabajo: true });
    }
  };
  function pintarModulo(o) {
    o = o || {};
    var c = montar();
    if (!c || !mod.datos) return;
    var y = window.scrollY;
    c.innerHTML = '<div class="sx2-pagina">' + pintar(mod.datos) + '</div>';
    alMontar(c.firstChild, mod.datos, hostModulo);
    if (o.sinAnimacion) {
      c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; });
      window.scrollTo(0, y);
    }
    U.animar(c);
  }
  function cargarModulo(silencioso) {
    var c = montar();
    if (!c) return;
    var turno = ++mod.turno;
    if (!silencioso || !mod.datos) {
      c.innerHTML = '<div class="sx2-pagina">' + U.esqueleto('kpis', 5) + U.esqueleto('tabla', 6) + '</div>';
    }
    cargar().then(function (datos) {
      if (turno !== mod.turno) return;
      var habia = !!mod.datos;
      mod.datos = datos;
      pintarModulo(silencioso && habia ? { sinAnimacion: true } : undefined);
      var correos = [PY.miEmail()];
      Promise.all([
        window.SigsoDirectorio ? SigsoDirectorio.resolver(correos) : Promise.resolve(),
        U.precargarFotos(correos)
      ]).then(function () { if (turno === mod.turno) pintarModulo({ sinAnimacion: true }); });
    });
  }
  // 2026-09-25: la versión clásica se retiró; la v2 es la única.
  function activo() { return true; }
  function usarVersion() { /* sin versión clásica */ }

  window.SigsoMiTrabajoV2 = {
    cargar: function () { cargarModulo(false); },
    refrescar: function () { cargarModulo(true); },
    activo: activo, usarVersion: usarVersion, desmontar: desmontar
  };
})();
