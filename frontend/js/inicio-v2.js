/**
 * inicio-v2.js — Inicio v2 (SIGSO v2, módulo 2; análisis y decisiones en
 * documentacion/SIGSO-v2-hoja-de-ruta.md).
 *
 * Responde, en orden: ¿qué necesita de mí? (agrupado por origen, con las 3
 * cosas más urgentes y acción directa), ¿cómo voy? (KPIs personales y mi
 * semana), ¿qué me toca en los próximos días? (Mi día), ¿cómo están mis
 * proyectos? y el panel de mi rol (Bandeja, Mi departamento).
 *
 * Reglas que corrigen la versión clásica:
 *  - Honestidad: si una fuente falla, se dice cuál ("No pudimos revisar
 *    Calidad"); "Todo al día" solo cuando todas respondieron.
 *  - Misma fuente que Mi trabajo (bloque mis_tareas de getInicio), así los
 *    números coinciden; y se ven aunque la cuenta no tenga el módulo.
 *  - Una tarea se abre en el panel único (actualizar, confirmar), no en la
 *    portada del módulo; lo que ya está en "Requiere tu atención" no se
 *    repite en "Mi día".
 *
 * Se monta en #inicio-v2 (dentro de #modulo-home); la versión clásica
 * (inicio.js) queda un ciclo como respaldo con "Volver a la versión clásica".
 */
(function () {
  'use strict';

  var PY = window.PYv2;
  var U = UIv2;
  var ctx_ = null;
  var datos_ = null;     // última respuesta, para repintar sin volver a pedir
  var generacion_ = 0;
  var TOP = 3;

  var ORIGEN = {
    mi_trabajo: { titulo: 'Mi trabajo', icono: 'tareas', tono: 'primario' },
    calidad: { titulo: 'Calidad', icono: 'escudoCheck', tono: 'ok' },
    solicitudes: { titulo: 'Mis solicitudes', icono: 'lista', tono: 'info' },
    a_cargo: { titulo: 'Solicitudes a tu cargo', icono: 'bandeja', tono: 'hito' },
    equipo: { titulo: 'Mi equipo', icono: 'equipo', tono: 'hito' },
    novedades: { titulo: 'Novedades', icono: 'campana', tono: 'alerta' },
    novedades_dev: { titulo: 'Tus publicaciones devueltas', icono: 'editar', tono: 'alerta' },
    mis_videos: { titulo: 'Videos obligatorios por ver', icono: 'camara', tono: 'alerta' },
    videos: { titulo: 'Videos por aprobar', icono: 'ojo', tono: 'alerta' },
    otros: { titulo: 'Compromisos, formación y pedidos', icono: 'diana', tono: 'info' }
  };

  // A estos destinos solo se ofrece ir si la persona los tiene (se le pueden quitar, 23-12-2026).
  var QUITABLES = ['novedades', 'proyectos', 'calidad', 'cumplimiento_jefaturas', 'reuniones', 'pausas_coordinacion', 'depto_plataformas'];
  function tiene(m) { return (ctx_.modulos || []).indexOf(m) !== -1; }
  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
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
  function abierta(a) { return a.estado !== 'TERMINADA' && a.estado !== 'CANCELADA'; }
  function horaChile() {
    try { return Number(new Intl.DateTimeFormat('es-CL', { hour: 'numeric', hour12: false, timeZone: 'America/Santiago' }).format(new Date())); }
    catch (e) { return new Date().getHours(); }
  }
  function fechaLarga() {
    var t = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(new Date());
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // --- Montaje ------------------------------------------------------------------
  function contenedor() {
    var home = document.getElementById('modulo-home');
    if (!home) return null;
    var c = document.getElementById('inicio-v2');
    if (!c) {
      c = document.createElement('div');
      c.id = 'inicio-v2';
      c.className = 'sx2 gde';
      home.appendChild(c);
    }
    home.classList.add('inicio-v2-activo');
    return c;
  }
  function desmontar() {
    var home = document.getElementById('modulo-home');
    if (home) home.classList.remove('inicio-v2-activo');
    var c = document.getElementById('inicio-v2');
    if (c) c.remove();
    datos_ = null;
  }

  // --- Carga ---------------------------------------------------------------------
  // Todo lo del Backoffice en UN viaje (getInicio); Mis solicitudes (INTAKE)
  // y Novedades (feed memoizado del badge) aparte, como en la clásica.
  function render(ctx) {
    ctx_ = ctx;
    var g = ++generacion_;
    var c = contenedor();
    if (!c) return;
    if (!datos_) c.innerHTML = '<div class="sx2-pagina">' + cabecera(null) + U.esqueleto('kpis', 5) + U.esqueleto('tarjetas', 3) + '</div>';

    // mis_items (Módulo 3B): ítems de solicitudes asignados a mí, siempre.
    // E2: mi_trabajo_otros = compromisos de Cumplimiento, formación y pedidos a mi cargo.
    var bloques = ['mis_tareas', 'mi_bitacora', 'mis_items', 'mi_trabajo_otros'];
    if (tiene('biblioteca')) bloques.push('mis_videos');
    if (tiene('proyectos')) bloques.push('proyectos');
    if (tiene('calidad')) bloques.push('calidad');
    var bandejaOk = tiene('bandeja') && (!ctx_.backofficeDisponible || ctx_.backofficeDisponible());
    if (bandejaOk) bloques.push('bandeja');
    if (tiene('jefatura')) bloques.push('jefatura');
    if (tiene('pausas')) bloques.push('pausas');
    if (tiene('novedades')) bloques.push('novedades_devueltas');

    // Se pinta apenas llega lo principal (getInicio); Mis solicitudes y
    // Novedades (llamadas aparte) completan después: ninguna fuente sola frena
    // la pantalla. Mientras falte alguna, el
    // estado dice qué se está revisando y nunca "Todo al día".
    var parcial = { base: null, solicitudes: undefined, novedades: undefined, cumplimiento: null };
    var esperaSolicitudes = tiene('mis_solicitudes');
    var esperaNovedades = tiene('novedades') && !!(window.SigsoNovedades && SigsoNovedades.resumenPendientes);
    function aplicar(silencioso) {
      if (g !== generacion_ || !parcial.base) return;
      var d = parcial.base;
      d.cargando = [];
      if (esperaSolicitudes) {
        if (parcial.solicitudes === undefined) d.cargando.push('Mis solicitudes');
        else if (parcial.solicitudes && parcial.solicitudes.ok) {
          d.solicitudes = parcial.solicitudes.data || {};
          if (ctx_.pintarBadge) ctx_.pintarBadge('mis_solicitudes', (d.solicitudes.resumen || {}).pendientes_validar);
        } else if (d.fallas.indexOf('Mis solicitudes') === -1) d.fallas.push('Mis solicitudes');
      }
      if (esperaNovedades) {
        if (parcial.novedades === undefined) d.cargando.push('Novedades');
        else if (parcial.novedades && parcial.novedades.ok) d.novedades = parcial.novedades.data || {};
        else if (d.fallas.indexOf('Novedades') === -1) d.fallas.push('Novedades');
      }
      d.cumplimiento = parcial.cumplimiento;
      datos_ = d;
      pintar(silencioso);
    }

    Promise.all([api('getInicio', { bloques: bloques }), PY.cargarMiPerfil()]).then(function (r) {
      if (g !== generacion_) return;
      var b = (r[0] && r[0].ok && r[0].data && r[0].data.bloques) || null;
      var bloque = function (n) { return b ? (b[n] || { ok: false }) : { ok: false }; };
      var d = {
        fallas: [], cargando: [],
        tareas: [], bitacora: [], misItems: [], otros: [], proyectos: null, calidad: null, bandeja: null, jefatura: null, pausa: null,
        solicitudes: null, novedades: null
      };
      var mt = bloque('mis_tareas');
      if (mt.ok) d.tareas = mt.data.tareas || []; else d.fallas.push('Mi trabajo');
      // E2: lo de otros módulos cuenta para «Todo al día»; la tarea de minuta que ya está en Cumplimiento, una sola vez.
      var mo = bloque('mi_trabajo_otros');
      if (mo.ok) {
        var oc = {};
        (mo.data.ocultar_actividades || []).forEach(function (id) { oc[id] = true; });
        d.tareas = d.tareas.filter(function (a) { return !oc[a.actividad_id]; });
        d.otros = mo.data.items || [];
        if ((mo.data.fallas || []).length) d.fallas = d.fallas.concat(mo.data.fallas);
      } else d.fallas.push('Cumplimiento, formación y pedidos');
      var mi = bloque('mis_items');
      if (mi.ok) d.misItems = (mi.data && mi.data.items) || []; else d.fallas.push('Solicitudes a tu cargo');
      var mv = bloque('mis_videos');
      if (mv.ok) { d.misVideos = mv.data; if (ctx_.pintarBadge) ctx_.pintarBadge('biblioteca', Math.max(0, mv.data.total - mv.data.vistos), 'ambar'); }
      var bi = bloque('mi_bitacora');
      if (bi.ok) d.bitacora = bi.data || [];
      if (tiene('proyectos')) { var p = bloque('proyectos'); if (p.ok) d.proyectos = p.data || []; else d.fallas.push('Proyectos'); }
      if (tiene('calidad')) { var q = bloque('calidad'); if (q.ok) d.calidad = q.data || {}; else d.fallas.push('Calidad'); }
      if (bandejaOk) { var bj = bloque('bandeja'); if (bj.ok) d.bandeja = bj.data || {}; else d.fallas.push('Bandeja'); }
      if (tiene('jefatura')) { var j = bloque('jefatura'); if (j.ok) d.jefatura = j.data || {}; else d.fallas.push('Mi departamento'); }
      if (tiene('pausas')) { var pa = bloque('pausas'); if (pa.ok) d.pausa = pa.data || {}; }
      var nd = bloque('novedades_devueltas'); if (nd.ok) d.novedadesDevueltas = nd.data || [];
      if (d.bandeja) {
        if (ctx_.pintarBadge) ctx_.pintarBadge('bandeja', (d.bandeja.resumen || {}).sla_vencido);
        if (ctx_.onRecientes) ctx_.onRecientes(d.bandeja.recientes || []);
      }
      parcial.base = d;
      aplicar(!!datos_);
      // Nombres y fotos (Directorio + Perfil) sin bloquear el primer pintado.
      var correos = [PY.miEmail()];
      Promise.all([
        window.SigsoDirectorio ? SigsoDirectorio.resolver(correos) : Promise.resolve(),
        U.precargarFotos(correos)
      ]).then(function () { aplicar(true); });
    });
    if (esperaSolicitudes) {
      llamarApi(window.SIGSO_CONFIG.INTAKE_URL, 'misSolicitudes', { token: ctx_.token })
        .catch(function () { return { ok: false }; })
        .then(function (r) { parcial.solicitudes = r || { ok: false }; aplicar(true); });
    }
    // Mi cumplimiento del mes: solo si la persona está en el módulo de Cumplimiento de jefaturas; no frena el resto.
    if (tiene('cumplimiento_jefaturas')) {
      var cmpIni = null;
      api('cmpInicio', {}).then(function (r) {
        var x = r && r.ok && r.data;
        if (!x || !(x.roles || {}).persona) return null;
        cmpIni = x;
        return api('cmpDetalleJefatura', { persona_email: x.roles.email, periodo_id: (x.periodo || x.quincena || {}).id });
      }).then(function (r) {
        if (g !== generacion_ || !r || !r.ok) return;
        parcial.cumplimiento = Object.assign({}, r.data, { avisos: (cmpIni && cmpIni.avisos) || {}, aviso_fechas_hasta: (cmpIni && cmpIni.aviso_fechas_hasta) || '' });
        aplicar(true);
      });
    }
    if (esperaNovedades) {
      SigsoNovedades.resumenPendientes()
        .then(function (x) { return { ok: true, data: x }; }, function () { return { ok: false }; })
        .then(function (r) { parcial.novedades = r; aplicar(true); });
    }
  }

  // --- Cálculos ------------------------------------------------------------------
  function resumenTareas(d, hoy) {
    var ab = d.tareas.filter(abierta);
    var r = { abiertas: ab, atrasadas: [], pronto: [], confirmar: [], bloqueadas: [], proximas: [], semana: 0 };
    ab.forEach(function (a) {
      var dd = diffDias(clave(a.fecha_compromiso || a.fecha_propuesta), hoy);
      a._dd = dd;
      // Mismo criterio que Mi trabajo "Esta semana": no atrasada, no por confirmar, vence en ≤ 7 días.
      var atrasada = a.semaforo === 'atrasada' || (dd !== null && dd < 0);
      if (!PY.porConfirmar(a) && !atrasada && dd !== null && dd <= 7) r.semana++;
      if (PY.porConfirmar(a)) r.confirmar.push(a);
      else if (a.semaforo === 'atrasada' || (dd !== null && dd < 0)) r.atrasadas.push(a);
      else if (a.semaforo === 'riesgo') r.pronto.push(a);
      else if (a.estado === 'BLOQUEADA') r.bloqueadas.push(a);
      else if (dd !== null && dd <= 7) r.proximas.push(a);
    });
    r.atrasadas.sort(function (a, b) { return (a._dd || 0) - (b._dd || 0); });
    r.proximas.sort(function (a, b) { return a._dd - b._dd; });
    return r;
  }
  function horasPorDia(d, hoy) {
    var h = PY.calcularHoras({ tareas: d.tareas, bitacora: d.bitacora }, hoy);
    return h.dias.map(function (x) {
      return Object.keys(h.porProy).reduce(function (s, k) { return s + (h.porProy[k].porDia[x] || 0); }, 0);
    });
  }
  function cerradasSemana(d, hoy) {
    return d.tareas.filter(function (a) {
      if (a.estado !== 'TERMINADA' || !a.fecha_terminada) return false;
      var dd = diffDias(clave(a.fecha_terminada), hoy);
      return dd !== null && dd >= -7;
    }).length;
  }

  // Grupos de "Requiere tu atención", cada uno con su resumen y acción.
  function grupos(d, t) {
    var gs = [];
    var hoyK = PY.hoyClave();
    // 29-12-2026: los videos obligatorios que faltan van primero, con un botón directo a la lista.
    var mv = d.misVideos, faltanV = mv ? mv.total - mv.vistos : 0;
    if (faltanV > 0) gs.push({ id: 'mis_videos', urgentes: 0, total: 1, ir: 'mis_videos', cta: 'Ver mis videos',
      resumen: 'Viste ' + mv.vistos + ' de ' + mv.total + '. Te ' + (faltanV === 1 ? 'falta 1' : 'faltan ' + faltanV) + (mv.minutos ? ': unos ' + mv.minutos + ' minutos en total' : '') + (mv.sin_confirmar ? '. ' + (mv.sin_confirmar === 1 ? 'Uno ya lo viste y solo falta confirmarlo' : mv.sin_confirmar + ' ya los viste y solo falta confirmarlos') : '') });
    // 17-12-2026: la revisión de videos (Biblioteca, U2) va en su propio grupo y primero: el plazo
    // es de 2 días hábiles y se resuelve en Material › Por revisar. Incluye los tuyos observados.
    var videos = (d.otros || []).filter(function (x) { return x.origen === 'revision'; });
    if (videos.length) {
      var ddV = function (x) { return x.fecha ? diffDias(x.fecha, hoyK) : null; };
      var porAprobar = videos.filter(function (x) { return x.estado !== 'OBSERVADO'; }).length;
      var corregir = videos.length - porAprobar;
      var urgV = videos.filter(function (x) { var dd = ddV(x); return x.vencido || (dd !== null && dd <= 0); }).length;
      var pv = [];
      if (porAprobar) pv.push(porAprobar + (porAprobar === 1 ? ' video espera tu aprobación' : ' videos esperan tu aprobación'));
      if (corregir) pv.push(corregir + (corregir === 1 ? ' video tuyo observado para corregir' : ' videos tuyos observados para corregir'));
      if (urgV) pv.push(urgV + (urgV === 1 ? ' vence hoy o ya venció' : ' vencen hoy o ya vencieron'));
      var filasV = videos.slice().sort(function (a, b) {
        var da = ddV(a), db = ddV(b);
        return (b.vencido ? 1 : 0) - (a.vencido ? 1 : 0) || (da === null ? 99 : da) - (db === null ? 99 : db);
      }).slice(0, TOP).map(filaVideo).join('');
      gs.push({ id: 'videos', resumen: pv.join(' · '), urgentes: urgV, total: videos.length, filas: filasV, ir: 'videos', cta: 'Ver todos' });
    }
    var partes = [];
    if (t.atrasadas.length) partes.push(t.atrasadas.length + (t.atrasadas.length === 1 ? ' atrasada' : ' atrasadas'));
    if (t.pronto.length) partes.push(t.pronto.length + ' vence' + (t.pronto.length === 1 ? '' : 'n') + ' hoy o mañana');
    if (t.confirmar.length) partes.push(t.confirmar.length + ' por confirmar fecha');
    if (t.bloqueadas.length) partes.push(t.bloqueadas.length + (t.bloqueadas.length === 1 ? ' bloqueada' : ' bloqueadas'));
    if (partes.length) {
      var top = t.atrasadas.concat(t.pronto, t.confirmar, t.bloqueadas).slice(0, TOP);
      // Confirmar una fecha se resuelve en un clic: si hay por confirmar y no
      // alcanzaron a entrar, el último lugar es para una de ellas.
      if (t.confirmar.length && top.indexOf(t.confirmar[0]) === -1 && top.length === TOP) top[TOP - 1] = t.confirmar[0];
      gs.push({ id: 'mi_trabajo', resumen: partes.join(' · '), urgentes: t.atrasadas.length + t.pronto.length,
        total: t.atrasadas.length + t.pronto.length + t.confirmar.length + t.bloqueadas.length, top: top, ir: 'mi_trabajo', cta: 'Ver todo' });
    }
    // E2-c: compromisos de Cumplimiento, formación y pedidos: atrasado, hoy o esta semana.
    var otros = (d.otros || []).filter(function (x) { return x.origen !== 'revision'; })
      .map(function (x) { return { x: x, dd: x.fecha ? diffDias(x.fecha, hoyK) : null }; })
      .filter(function (o) { return o.x.vencido || (o.dd !== null && o.dd <= 7); });
    if (otros.length) {
      var urgO = otros.filter(function (o) { return o.x.vencido || (o.dd !== null && o.dd <= 0); }).length;
      var cuenta = {};
      otros.forEach(function (o) { cuenta[o.x.origen] = (cuenta[o.x.origen] || 0) + 1; });
      var po = [];
      if (cuenta.cumplimiento) po.push(cuenta.cumplimiento + (cuenta.cumplimiento === 1 ? ' compromiso' : ' compromisos'));
      if (cuenta.formacion) po.push(cuenta.formacion + (cuenta.formacion === 1 ? ' tarea de formación' : ' tareas de formación'));
      if (cuenta.pedido) po.push(cuenta.pedido + (cuenta.pedido === 1 ? ' pedido' : ' pedidos'));
      var NOMBRE_O = { cumplimiento: 'Cumplimiento', formacion: 'Formación', pedido: 'Pedido' };
      var filasO = otros.sort(function (a, b) { return (a.x.vencido ? -1 : 0) - (b.x.vencido ? -1 : 0) || (a.dd === null ? 99 : a.dd) - (b.dd === null ? 99 : b.dd); })
        .slice(0, TOP).map(function (o, i) {
          var mal = o.x.vencido || (o.dd !== null && o.dd < 0);
          var txt = o.x.origen === 'pedido' && o.x.nota ? o.x.nota : (o.dd === null ? 'Sin fecha' : o.dd < 0 ? 'Venció hace ' + (-o.dd) + ' d' : o.dd === 0 ? 'Vence hoy' : o.dd === 1 ? 'Mañana' : 'En ' + o.dd + ' días');
          return '<li class="sx2-py-mt-fila sx2-tono-' + (mal ? 'critico' : (o.dd === 0 ? 'alerta' : 'primario')) + ' sx2-entra" style="--i:' + Math.min(i + 2, 12) + '" data-in2-otro="1" tabindex="0">' +
            '<span class="sx2-py-punto"></span>' +
            '<span class="sx2-apilado" style="gap:4px;min-width:0;flex:1"><strong class="sx2-cortar">' + U.esc(o.x.titulo) + '</strong>' +
              '<span class="sx2-tenue" style="font-size:.75rem">' + U.esc(NOMBRE_O[o.x.origen] + (o.x.codigo ? ' · ' + o.x.codigo : '') + ' · ' + o.x.estado_txt) + '</span></span>' +
            '<span class="sx2-py-mt-cuando' + (mal ? ' sx2-delta--mal' : '') + '">' + U.esc(txt) + '</span></li>';
        }).join('');
      gs.push({ id: 'otros', resumen: po.join(' · ') + (urgO ? ' · ' + urgO + (urgO === 1 ? ' vencido o para hoy' : ' vencidos o para hoy') : ''),
        urgentes: urgO, total: otros.length, filas: filasO, ir: 'mi_trabajo', cta: 'Ver en Mi trabajo' });
    }
    var B = window.SigsoBandejaV2;
    if (B && d.misItems.length) {
      var r = B.resumenMios(d.misItems);
      if (r.atencion) {
        var ps = [];
        if (r.fuera) ps.push(r.fuera + ' fuera de plazo');
        if (r.recibir) ps.push(r.recibir + ' por recibir');
        if (r.respondieron) ps.push(r.respondieron + (r.respondieron === 1 ? ' con respuesta nueva' : ' con respuestas nuevas'));
        if (r.sinFecha) ps.push(r.sinFecha + ' sin fecha comprometida');
        gs.push({ id: 'a_cargo', resumen: ps.join(' · '), urgentes: r.fuera, total: r.atencion,
          items: B.ordenarMios(d.misItems).slice(0, TOP), ir: tiene('bandeja') ? 'bandeja' : 'mi_trabajo', cta: 'Ver todo' });
      }
    }
    var acuse = d.calidad ? (d.calidad.pendientes_de_acuse || 0) : 0;
    if (acuse) {
      // Módulo 8A: leer y confirmar desde aquí (panel de calidad-v2.js).
      var porConfirmar = (d.calidad.documentos || []).filter(function (x) { return x.debo_acusar; });
      gs.push({ id: 'calidad', resumen: acuse + (acuse === 1 ? ' documento del SGC espera' : ' documentos del SGC esperan') + ' tu confirmación de lectura', total: acuse, ir: 'calidad', cta: 'Ver en Calidad',
        filas: window.SigsoCalidadV2 ? SigsoCalidadV2.filasInicio(porConfirmar.slice(0, TOP)) : '' });
    }
    var validar = d.solicitudes ? ((d.solicitudes.resumen || {}).pendientes_validar || 0) : 0;
    if (validar) gs.push({ id: 'solicitudes', resumen: validar + (validar === 1 ? ' ítem espera' : ' ítems esperan') + ' tu validación', total: validar, ir: 'mis_solicitudes', cta: 'Validar' });
    var decidir = d.jefatura ? ((d.jefatura.resumen || {}).requieren_accion || 0) : 0;
    if (decidir) gs.push({ id: 'equipo', resumen: decidir + (decidir === 1 ? ' ítem de tu equipo requiere' : ' ítems de tu equipo requieren') + ' una decisión tuya', total: decidir, ir: 'jefatura', cta: 'Revisar' });
    // Módulo 6B: lo que me devolvieron para corregir.
    var dev = d.novedadesDevueltas || [];
    if (dev.length) {
      gs.push({ id: 'novedades_dev', resumen: dev.length + (dev.length === 1 ? ' publicación tuya fue devuelta' : ' publicaciones tuyas fueron devueltas') + ' para corregir',
        total: dev.length, ir: 'novedades', cta: 'Mis envíos',
        filas: dev.slice(0, TOP).map(function (n) {
          return '<li class="sx2-py-mt-fila sx2-tono-alerta" data-nv2-inicio="' + U.esc(n.novedad_id) + '" tabindex="0"><span class="sx2-py-punto"></span>' +
            '<span class="sx2-apilado" style="gap:4px;min-width:0;flex:1"><strong class="sx2-cortar">' + U.esc(n.titulo) + '</strong>' +
            '<span class="sx2-tenue" style="font-size:.75rem">Motivo: ' + U.esc(n.motivo_devolucion || '—') + '</span></span>' +
            U.boton({ texto: 'Corregir', icono: 'editar', sm: true, variante: 'primario' }) + '</li>';
        }).join('') });
    }
    var nov = d.novedades;
    if (nov && nov.pendientes) {
      gs.push({ id: 'novedades', resumen: nov.destacada ? '"' + nov.destacada.titulo + '" requiere tu acuse' + (nov.pendientes > 1 ? ' · ' + nov.pendientes + ' sin leer' : '') : nov.pendientes + (nov.pendientes === 1 ? ' novedad sin leer' : ' novedades sin leer'),
        total: nov.pendientes, ir: 'novedades', cta: 'Ver todas',
        // Módulo 6A: leer y confirmar desde aquí (panel de novedades-v2.js).
        filas: window.SigsoNovedadesV2 && nov.lista ? SigsoNovedadesV2.filasInicio(nov.lista.slice(0, TOP)) : '' });
    }
    return gs;
  }

  // --- Pintado --------------------------------------------------------------------
  function cabecera(estadoHtml) {
    var cuenta = (ctx_ && ctx_.cuenta) || {};
    // El perfil del servidor manda sobre la cuenta en caché del navegador.
    var yo = PY.persona(PY.miEmail(), PY.miNombre() || cuenta.nombre);
    var h = horaChile();
    var saludo = h < 12 ? 'Buenos días' : (h < 20 ? 'Buenas tardes' : 'Buenas noches');
    var pila = String(PY.miNombre() || cuenta.nombre || yo.nombre || '').split(' ')[0];
    // 2026-12-16 (molde GDE): franja azul con el saludo; la fecha y el estado a la derecha.
    return '<header class="sx2-cabecera gde-banda sx2-entra">' +
      '<div class="sx2-flex" style="gap:16px;align-items:center;min-width:0">' + U.avatar(yo, 'xl') +
        '<div class="sx2-cabecera__txt"><nav class="gde-migas" aria-label="Ruta"><span>Inicio</span></nav><h1 id="saludo-home-v2">' + saludo + (pila && pila.indexOf('@') === -1 ? ', ' + U.esc(pila) : '') + '</h1>' +
          '<span class="sx2-tenue" style="font-size:.875rem">' + U.esc(cuenta.cargo || 'Tu resumen del día') + '</span></div>' +
      '</div>' +
      '<div class="inicio2-banda-lado"><span class="inicio2-fecha">' + U.ico('calendario', 16) + U.esc(fechaLarga()) + '</span>' + (estadoHtml || '') + '</div>' +
    '</header>';
  }

  function estado(d, gs) {
    var total = gs.reduce(function (s, g) { return s + g.total; }, 0);
    var urgentes = gs.reduce(function (s, g) { return s + (g.urgentes || 0); }, 0);
    if (d.fallas.length) {
      return '<span class="inicio2-estado sx2-tono-alerta">' + U.ico('alerta', 16) + '<span>No pudimos revisar: ' + U.esc(d.fallas.join(', ')) +
        (total ? ' · ' + total + ' pendiente' + (total === 1 ? '' : 's') + ' en lo demás' : '') + '</span>' +
        U.boton({ texto: 'Reintentar', sm: true, variante: 'fantasma', clase: 'js-in2-reintentar' }) + '</span>';
    }
    if (d.cargando && d.cargando.length && !total) {
      return '<span class="inicio2-estado sx2-tono-neutro">' + U.ico('reloj', 16) + '<span>Revisando ' + U.esc(d.cargando.join(' y ')) + '…</span></span>';
    }
    if (!total) return '<span class="inicio2-estado sx2-tono-ok">' + U.ico('check', 16) + '<span>Todo al día · nada pendiente de tu parte</span></span>';
    return '<span class="inicio2-estado sx2-tono-' + (urgentes ? 'critico' : 'primario') + '">' + U.ico(urgentes ? 'alerta' : 'info', 16) +
      '<span><strong>' + total + '</strong> ' + (total === 1 ? 'cosa requiere' : 'cosas requieren') + ' tu atención' +
      (urgentes ? ' · ' + urgentes + (urgentes === 1 ? ' urgente' : ' urgentes') : '') + '</span></span>';
  }

  function chipOrigenTarea(a) {
    return a.personal
      ? '<span class="sx2-py-ref sx2-py-ref--personal">' + U.ico('persona', 12) + '<span class="sx2-cortar">' + U.esc(a.proyecto_texto || 'Personal') + '</span></span>'
      : '<span class="sx2-py-ref" style="cursor:default">' + U.ico('carpeta', 12) + '<span class="sx2-cortar">' + U.esc(a.proyecto_nombre) + '</span></span>';
  }
  function cuando(a) {
    if (PY.porConfirmar(a)) return 'Te proponen el ' + PY.fecha(a.fecha_propuesta);
    var dd = a._dd;
    if (dd === null || dd === undefined) return 'Sin fecha';
    if (dd < 0) return 'Venció hace ' + (-dd) + (dd === -1 ? ' día' : ' días');
    if (dd === 0) return 'Vence hoy';
    if (dd === 1) return 'Vence mañana';
    return 'En ' + dd + ' días';
  }
  function filaTarea(a, i) {
    var confirmar = PY.porConfirmar(a);
    return '<li class="sx2-py-mt-fila sx2-tono-' + PY.tonoTarea(a) + ' sx2-entra" style="--i:' + Math.min(i + 2, 12) + '" data-in2-tarea="' + U.esc(a.actividad_id) + '" tabindex="0">' +
      '<span class="sx2-py-punto"></span>' +
      '<span class="sx2-apilado" style="gap:4px;min-width:0;flex:1"><strong class="sx2-cortar">' + U.esc(a.titulo) + '</strong>' +
        '<span class="sx2-flex" style="gap:6px;flex-wrap:wrap">' + chipOrigenTarea(a) + U.badge(a.semaforo_etiqueta || a.estado, PY.tonoTarea(a)) + '</span></span>' +
      '<span class="sx2-py-mt-cuando' + (a._dd !== null && a._dd < 0 && !confirmar ? ' sx2-delta--mal' : '') + '">' + U.esc(cuando(a)) + '</span>' +
      (confirmar
        ? U.boton({ texto: 'Confirmar', icono: 'check', sm: true, variante: 'primario', clase: 'js-in2-confirmar', datos: { id: a.actividad_id } })
        : U.boton({ texto: 'Actualizar', icono: 'tendencia', sm: true, variante: 'primario', clase: 'js-in2-actualizar', datos: { id: a.actividad_id } })) +
    '</li>';
  }

  // Una fila de «Videos por aprobar»: el video, quién lo subió (o qué le observaron) y el plazo.
  function filaVideo(x, i) {
    var obs = x.estado === 'OBSERVADO';
    var dd = x.fecha ? diffDias(x.fecha, PY.hoyClave()) : null;
    var mal = !obs && (x.vencido || (dd !== null && dd < 0));
    var txt = obs ? 'Observado' : dd === null ? 'Sin plazo' : dd < 0 ? 'Venció hace ' + (-dd) + (dd === -1 ? ' día' : ' días')
      : dd === 0 ? 'Vence hoy' : dd === 1 ? 'Vence mañana' : 'Plazo en ' + dd + ' días';
    var sub = (x.codigo ? x.codigo + ' · ' : '') + (x.nota || (obs ? 'Te lo observaron' : (x.detalle ? 'Lo subió ' + x.detalle : 'Por revisar')));
    return '<li class="sx2-py-mt-fila sx2-tono-' + (obs || dd === 0 ? 'alerta' : mal ? 'critico' : 'primario') + ' sx2-entra" style="--i:' + Math.min(i + 2, 12) + '" data-in2-video="1" tabindex="0">' +
      '<span class="sx2-py-punto"></span>' +
      '<span class="sx2-apilado" style="gap:4px;min-width:0;flex:1"><strong class="sx2-cortar">' + U.esc(x.titulo) + '</strong>' +
        '<span class="sx2-tenue sx2-cortar" style="font-size:.75rem">' + U.esc(sub) + '</span></span>' +
      '<span class="sx2-py-mt-cuando' + (mal ? ' sx2-delta--mal' : '') + '">' + U.esc(txt) + '</span>' +
      U.boton({ texto: obs ? 'Corregir' : 'Revisar', icono: obs ? 'editar' : 'ojo', sm: true, variante: 'primario', clase: 'js-in2-video' }) +
    '</li>';
  }
  function irAVideos() {
    if (window.SigsoShell && SigsoShell.irAItem) SigsoShell.irAItem('biblioteca', 'porrevisar');
    else ctx_.irAModulo('biblioteca');
  }

  function tarjetaAtencion(d, gs) {
    if (!gs.length) {
      return U.card({ titulo: 'Requiere tu atención', icono: 'rayo', i: 2, cuerpo: d.fallas.length
        ? U.vacio({ icono: 'alerta', titulo: 'Revisamos lo que pudimos', texto: 'En lo que respondió no hay nada pendiente. Falta revisar: ' + d.fallas.join(', ') + '.' })
        : U.vacio({ icono: 'check', titulo: 'Todo al día', texto: 'No hay nada esperando por ti. Buen momento para avanzar en lo que viene.' }) });
    }
    return U.card({ titulo: 'Requiere tu atención', icono: 'rayo', i: 2, cuerpo: '<div class="inicio2-grupos">' + gs.map(function (g) {
      var o = ORIGEN[g.id];
      return '<div class="inicio2-grupo">' +
        '<div class="inicio2-grupo__cab">' +
          '<span class="inicio2-grupo__ico sx2-tono-' + o.tono + '">' + U.ico(o.icono, 18) + '</span>' +
          '<span class="sx2-apilado" style="gap:2px;min-width:0;flex:1"><strong>' + U.esc(o.titulo) + '</strong>' +
            '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(g.resumen) + '</span></span>' +
          ((g.ir === 'mi_trabajo' ? puedeIrAMiTrabajo() : g.ir === 'videos' || g.ir === 'mis_videos' ? tiene('biblioteca') : (QUITABLES.indexOf(g.ir) === -1 || tiene(g.ir))) ? U.boton({ texto: g.cta, sm: true, clase: 'js-in2-ir', datos: { ir: g.ir } }) : '') +
        '</div>' +
        (g.top && g.top.length ? '<ul class="sx2-py-mt-lista inicio2-grupo__top">' + g.top.map(filaTarea).join('') + '</ul>' : '') +
        (g.items && g.items.length ? '<ul class="sx2-py-mt-lista inicio2-grupo__top">' + g.items.map(window.SigsoBandejaV2.filaMia).join('') + '</ul>' : '') +
        (g.filas ? '<ul class="sx2-py-mt-lista inicio2-grupo__top">' + g.filas + '</ul>' : '') +
      '</div>';
    }).join('') + '</div>' });
  }

  function puedeIrAMiTrabajo() {
    return (window.SigsoShell && (SigsoShell.tieneModulo('mi_trabajo') || SigsoShell.tieneModulo('proyectos')));
  }
  function irAMiTrabajo() {
    if (SigsoShell.tieneModulo('mi_trabajo')) { ctx_.irAModulo('mi_trabajo'); return; }
    ctx_.irAModulo('proyectos');
    if (window.SigsoProyectosV2 && SigsoProyectosV2.activo()) SigsoProyectosV2.irAItem('mi-trabajo');
  }

  function tarjetaMiDia(t) {
    if (!t.abiertas.length) return '';
    var lista = t.proximas.slice(0, 5);
    return U.card({ titulo: 'Mi día', icono: 'calendario', sub: 'lo que viene en 7 días', i: 4,
      accion: puedeIrAMiTrabajo() ? { texto: 'Todo mi trabajo (' + t.abiertas.length + ')', clase: 'js-in2-ir', datos: { ir: 'mi_trabajo' } } : null,
      cuerpo: lista.length ? '<ul class="sx2-py-mt-lista">' + lista.map(filaTarea).join('') + '</ul>'
        : U.vacio({ icono: 'check', texto: 'Nada más vence esta semana' + (t.atrasadas.length || t.confirmar.length ? ' aparte de lo que está en atención.' : '.') }) });
  }

  function tarjetaSemana(d, hoy) {
    var porDia = horasPorDia(d, hoy).slice(-7);
    var total = porDia.reduce(function (s, v) { return s + v; }, 0);
    var max = Math.max.apply(null, porDia.concat([1]));
    var letras = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
    var cerradas = cerradasSemana(d, hoy);
    // Módulo 5B: la pausa de hoy tiene su propia tarjeta (tarjetaPausa); aquí
    // solo queda el aviso si la versión nueva de Pausas no está cargada.
    var p = d.pausa;
    var pausa = (!window.SigsoPausasV2 && p && p.pausa && p.registrable)
      ? '<div class="sx2-py-aviso sx2-tono-ok">' + U.ico('actividad', 16) + '<span style="flex:1">La pausa activa de hoy está disponible' + (p.pausa.hora_programada ? ' (' + U.esc(p.pausa.hora_programada) + ')' : '') + '.</span>' +
          U.boton({ texto: 'Participar', sm: true, variante: 'primario', clase: 'js-in2-ir', datos: { ir: 'pausas' } }) + '</div>'
      : '';
    if (!d.tareas.length && !pausa) return '';
    var barras = '<div class="inicio2-barras" role="img" aria-label="Horas registradas en los últimos 7 días">' + porDia.map(function (v, i) {
      var dia = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1, Number(hoy.slice(8, 10)) - 6 + i));
      return '<span class="inicio2-barra' + (i === 6 ? ' inicio2-barra--hoy' : '') + '" title="' + (Math.round(v * 10) / 10) + ' h">' +
        '<i style="height:' + Math.max(v ? 6 : 2, Math.round(v / max * 100)) + '%"></i><b>' + letras[dia.getUTCDay()] + '</b></span>';
    }).join('') + '</div>';
    return U.card({ titulo: 'Tu semana', icono: 'reloj', i: 3, cuerpo: pausa +
      (d.tareas.length ? '<div class="inicio2-semana">' +
        '<div><span class="sx2-tenue" style="font-size:.75rem">Horas registradas (7 días)</span><strong class="inicio2-grande">' + (Math.round(total * 10) / 10) + ' h</strong></div>' +
        '<div><span class="sx2-tenue" style="font-size:.75rem">Tareas cerradas</span><strong class="inicio2-grande">' + cerradas + '</strong></div>' +
      '</div>' + barras : '') });
  }

  var ORDEN_SALUD = { critico: 0, riesgo: 1, normal: 2 };
  function tarjetaProyectos(d) {
    if (!d.proyectos) return '';
    var yo = PY.miEmail();
    var mios = d.proyectos.filter(function (p) {
      if (p.estado === 'CERRADO' || p.estado === 'CANCELADO') return false;
      if (String(p.lider_email || '').toLowerCase() === yo) return true;
      return (p.integrantes || []).some(function (i) { return String(i.email || '').toLowerCase() === yo; });
    }).sort(function (a, b) { return (ORDEN_SALUD[a.salud] - ORDEN_SALUD[b.salud]) || String(a.nombre).localeCompare(String(b.nombre), 'es'); });
    if (!mios.length) return '';
    var criticos = mios.filter(function (p) { return p.salud === 'critico'; }).length;
    return U.card({ titulo: 'Mis proyectos', icono: 'capas', sub: mios.length + (criticos ? ' · ' + criticos + ' crítico' + (criticos === 1 ? '' : 's') : ''), i: 5,
      accion: { texto: 'Portafolio', clase: 'js-in2-ir', datos: { ir: 'proyectos' } },
      cuerpo: '<ul class="inicio2-proyectos">' + mios.slice(0, 6).map(function (p) {
        var tono = PY.TONO_SALUD[p.salud] || 'neutro';
        var lider = String(p.lider_email || '').toLowerCase() === yo;
        return '<li><button type="button" class="inicio2-proyecto" data-in2-proyecto="' + U.esc(p.proyecto_id) + '">' +
          U.anillo(Number(p.avance_pct) || 0, { tam: 40, grosor: 5, tono: tono }) +
          '<span class="sx2-apilado" style="gap:3px;min-width:0;flex:1"><strong class="sx2-cortar">' + U.esc(p.nombre) + '</strong>' +
            '<span class="sx2-flex" style="gap:6px">' + U.badge(PY.ETIQUETA_SALUD[p.salud] || p.salud, tono) + (lider ? U.badge('Líder', 'hito', true) : '') + '</span></span>' +
          U.ico('derecha', 16) + '</button></li>';
      }).join('') + '</ul>' +
      (mios.length > 6 ? '<p class="sx2-tenue" style="font-size:.8125rem;margin:10px 0 0">y ' + (mios.length - 6) + ' más en el portafolio.</p>' : '') });
  }

  function panelesRol(d) {
    var html = [];
    if (d.bandeja) {
      var r = d.bandeja.resumen || {};
      html.push('<div class="sx2-col-6 sx2-col--apila">' + U.card({ titulo: 'Bandeja de trabajo', icono: 'bandeja', i: 6, accion: { texto: 'Abrir', clase: 'js-in2-ir', datos: { ir: 'bandeja' } },
        cuerpo: '<div class="inicio2-mini">' +
          mini('Abiertas', r.total_abiertas, 'primario') + mini('Críticas', r.criticas_activas, r.criticas_activas ? 'critico' : 'neutro') +
          mini('Fuera de plazo', r.sla_vencido, r.sla_vencido ? 'critico' : 'neutro') + mini('Ingresadas hoy', r.del_dia, 'info') + '</div>' }) + '</div>');
    }
    if (d.jefatura) {
      var j = d.jefatura.resumen || {};
      html.push('<div class="sx2-col-6 sx2-col--apila">' + U.card({ titulo: 'Mi departamento', icono: 'equipo', i: 6, accion: { texto: 'Abrir', clase: 'js-in2-ir', datos: { ir: 'jefatura' } },
        cuerpo: '<div class="inicio2-mini">' +
          mini('Requieren acción', j.requieren_accion, j.requieren_accion ? 'alerta' : 'neutro') + mini('En riesgo o vencidas', j.en_riesgo, j.en_riesgo ? 'critico' : 'neutro') +
          mini('Nuevas hoy', j.nuevas, 'info') + mini('Cerradas hoy', j.cerradas, 'ok') + '</div>' }) + '</div>');
    }
    return html.join('');
  }
  function mini(etiqueta, valor, tono) {
    return '<span class="inicio2-mini__item sx2-tono-' + tono + '"><b>' + (valor || 0) + '</b><small>' + U.esc(etiqueta) + '</small></span>';
  }

  function recientes(d) {
    var lista = (d.bandeja && d.bandeja.recientes) || [];
    if (!lista.length) return '';
    return '<div class="sx2-col-12">' + U.card({ titulo: 'Actividad reciente en la bandeja', icono: 'lista', i: 7, sinRelleno: true,
      cuerpo: '<div class="sx2-tabla-wrap"><table class="sx2-tabla"><thead><tr><th>Solicitud</th><th>Empresa · módulo</th><th>Prioridad</th><th>Estado</th></tr></thead><tbody>' +
        lista.slice(0, 5).map(function (s) {
          var tp = s.prioridad_derivada === 'P1' ? 'critico' : (s.prioridad_derivada === 'P2' ? 'alerta' : 'neutro');
          return '<tr class="sx2-fila--clic js-in2-ir" data-ir="bandeja"><td><strong>' + U.esc(s.solicitud_id) + '</strong></td><td class="sx2-tenue">' + U.esc(s.empresa_id) + ' · ' + U.esc(s.modulo || '—') + '</td>' +
            '<td>' + U.badge(s.prioridad_derivada || '—', tp, true) + '</td><td>' + U.esc(window.formatearEstadoSigso ? formatearEstadoSigso(s.estado_derivado) : s.estado_derivado) + '</td></tr>';
        }).join('') + '</tbody></table></div>' }) + '</div>';
  }

  function gk(o) {
    var tag = o.ir ? 'button' : 'div';
    return '<' + tag + ' class="gk gk--' + o.tono + ' sx2-entra' + (o.ir ? ' js-in2-ir' : '') + '"' + (o.ir ? ' type="button" data-ir="' + U.esc(o.ir) + '"' : '') + '>' +
      '<span class="gk__txt"><span class="gk__et">' + U.esc(o.etiqueta) + '</span>' +
      '<b class="gk__val">' + U.esc(o.valor) + (o.unidad ? '<small>' + U.esc(o.unidad) + '</small>' : '') + '</b>' +
      (o.sub ? '<span class="gk__sub">' + U.esc(o.sub) + '</span>' : '') + '</span>' +
      '<span class="gk__ico" aria-hidden="true">' + U.ico(o.icono, 22) + '</span></' + tag + '>';
  }
  // Mi cumplimiento del mes (módulo Cumplimiento de jefaturas): anillo con lo que vence en el mes, por estado.
  function tarjetaCumplimiento(d) {
    var c = d.cumplimiento;
    if (!c) return '';
    var n = c.resumen_tareas || {}, tot = n.q_total || 0;
    var p = c.sin_medicion ? null : c.pct_total_mostrado;
    var color = p === null || p === undefined ? 'var(--texto-3)' : c.semaforo === 'verde' ? 'var(--sx-ok)' : c.semaforo === 'amarillo' ? '#E3A008' : 'var(--sx-critico)';
    var filas = [['A tiempo', n.q_a_tiempo || 0, 'var(--sx-ok)'], ['Con atraso', n.q_con_atraso || 0, '#E3A008'], ['Vencidas', n.q_atrasadas || 0, 'var(--sx-critico)'], ['Por cumplir', n.q_pendientes || 0, 'var(--borde)']];
    return U.card({ titulo: 'Mi cumplimiento del mes', icono: 'diana', i: 3, accion: { texto: 'Mis tareas', clase: 'js-in2-ir', datos: { ir: 'cumplimiento_jefaturas' } },
      cuerpo: '<div class="inicio2-cmp"><div class="inicio2-anillo" style="--p:' + (p || 0) + ';--c:' + color + '" role="img" aria-label="Cumplimiento ' + (p === null || p === undefined ? 'sin medición' : Math.round(p) + ' %') + '">' +
        '<span>' + (p === null || p === undefined ? '—' : Math.round(p) + '%') + '<small>' + (tot ? tot + (tot === 1 ? ' tarea' : ' tareas') + ' del mes' : 'sin tareas del mes') + '</small></span></div>' +
        '<dl>' + filas.map(function (f) { return '<dt><i style="background:' + f[2] + '"></i>' + f[0] + '</dt><dd>' + f[1] + '</dd>'; }).join('') + '</dl></div>' + avisosCumplimiento(c) });
  }
  // 2026-12-21: lo que hay que hacer ya en Cumplimiento (pruebas que faltan y tareas sin fecha).
  function avisosCumplimiento(c) {
    var a = c.avisos || {}, l = [];
    if (a.falta_prueba) l.push('<li class="inicio2-cmp-aviso--mal"><b>' + a.falta_prueba + (a.falta_prueba === 1 ? ' tarea' : ' tareas') + ' sin prueba</b>: súbela hasta el ' + U.esc(diaMes(a.falta_prueba_hasta)) + ' y recupera su resultado.</li>');
    if (a.sin_fecha) l.push('<li><b>' + a.sin_fecha + (a.sin_fecha === 1 ? ' tarea' : ' tareas') + ' sin fecha</b>: no cuentan hasta tenerla' + (c.aviso_fechas_hasta ? '; ponles fecha antes del ' + U.esc(diaMes(c.aviso_fechas_hasta)) : '') + '.</li>');
    return l.length ? '<ul class="inicio2-cmp-avisos">' + l.join('') + '</ul>' : '';
  }
  function diaMes(f) { var p = String(f || '').slice(0, 10).split('-'); return p.length === 3 ? Number(p[2]) + '-' + p[1] : String(f || '');
  }

  function pintar(silencioso) {
    var c = contenedor();
    if (!c || !datos_) return;
    var d = datos_, hoy = PY.hoyClave();
    var t = resumenTareas(d, hoy);
    var gs = grupos(d, t);
    var y = window.scrollY;
    var semanaPrev = horasPorDia(d, hoy);
    var h7 = semanaPrev.slice(-7).reduce(function (s, v) { return s + v; }, 0);
    var hAnt = semanaPrev.slice(0, 7).reduce(function (s, v) { return s + v; }, 0);

    var nItems = d.misItems.length, rItems = nItems && window.SigsoBandejaV2 ? SigsoBandejaV2.resumenMios(d.misItems) : null;
    // 2026-12-16 (molde GDE): cuatro cifras con borde de color e ícono a la derecha; las que llevan a otra pantalla son botones.
    var irTareas = puedeIrAMiTrabajo() ? 'mi_trabajo' : null;
    var urg = t.atrasadas.length + t.pronto.length + gs.filter(function (g3) { return g3.id === 'otros'; }).reduce(function (s3, g3) { return s3 + g3.urgentes; }, 0);
    var tot = gs.reduce(function (s2, g2) { return s2 + g2.total; }, 0);
    var kpis = '<div class="gk-fila">' +
      gk({ tono: urg ? 'mal' : (tot ? 'ojo' : 'ok'), icono: 'rayo', etiqueta: 'Requiere tu atención', valor: tot, sub: urg ? urg + (urg === 1 ? ' urgente' : ' urgentes') + ': atrasadas o para hoy' : (tot ? 'nada urgente' : 'todo al día') }) +
      gk({ tono: 'pri', icono: 'tareas', etiqueta: 'Mis tareas abiertas', valor: t.abiertas.length, sub: t.atrasadas.length ? t.atrasadas.length + (t.atrasadas.length === 1 ? ' atrasada' : ' atrasadas') : 'ninguna atrasada', ir: irTareas }) +
      gk({ tono: t.semana ? 'ojo' : 'sin', icono: 'calendario', etiqueta: 'Vencen en 7 días', valor: t.semana, sub: t.confirmar.length ? t.confirmar.length + ' por confirmar fecha' : 'incluye hoy y mañana', ir: irTareas }) +
      (rItems
        ? gk({ tono: rItems.fuera ? 'mal' : 'pri', icono: 'bandeja', etiqueta: 'Solicitudes a tu cargo', valor: nItems, sub: rItems.fuera ? rItems.fuera + ' fuera de plazo' : 'ítems abiertos', ir: tiene('bandeja') ? 'bandeja' : irTareas })
        : gk({ tono: 'ok', icono: 'reloj', etiqueta: 'Horas esta semana', valor: Math.round(h7 * 10) / 10, unidad: 'h', sub: hAnt ? (h7 >= hAnt ? '+' : '') + (Math.round((h7 - hAnt) * 10) / 10) + ' h vs. la anterior' : 'registradas en 7 días' })) +
    '</div>';

    var semana = tarjetaSemana(d, hoy), miDia = tarjetaMiDia(t), proyectos = tarjetaProyectos(d), cumpl = tarjetaCumplimiento(d);
    // Módulo 5B: declarar la pausa de hoy en un toque, arriba de todo.
    var tarjetaPausa = window.SigsoPausasV2 ? SigsoPausasV2.bloqueInicio(d.pausa) : '';
    if (tarjetaPausa) tarjetaPausa = '<section class="sx2-card inicio2-pausa sx2-entra" style="--i:1">' + tarjetaPausa + '</section>';
    c.innerHTML = '<div class="sx2-pagina">' + cabecera(estado(d, gs)) + tarjetaPausa + kpis +
      '<div class="sx2-grid sx2-grid--estira">' +
        '<div class="' + (semana || cumpl ? 'sx2-col-8' : 'sx2-col-12') + '">' + tarjetaAtencion(d, gs) + '</div>' +
        (semana || cumpl ? '<div class="sx2-col-4 sx2-col--apila">' + cumpl + semana + '</div>' : '') +
        (miDia ? '<div class="' + (proyectos ? 'sx2-col-8' : 'sx2-col-12') + '">' + miDia + '</div>' : '') +
        (proyectos ? '<div class="' + (miDia ? 'sx2-col-4 sx2-col--apila' : 'sx2-col-12') + '">' + proyectos + '</div>' : '') +
        panelesRol(d) + recientes(d) +
      '</div>' +
    '</div>';
    if (silencioso) {
      c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; });
      window.scrollTo(0, y);
    }
    U.animar(c);
  }

  // --- Acciones ----------------------------------------------------------------------
  function tarea(id) { return datos_.tareas.filter(function (a) { return a.actividad_id === id; })[0]; }
  function recargar() { if (ctx_) render(ctx_); }
  function abrirTarea(a, opts) {
    if (!a) return;
    opts = Object.assign({ alGuardar: recargar }, opts || {});
    if (a.personal) PY.abrirTareaPersonal(a.actividad_id, Object.assign({ base: a }, opts));
    else PY.abrirTareaDeProyecto(a.proyecto_id, a.actividad_id, opts);
  }
  function abrirProyecto(id) {
    ctx_.irAModulo('proyectos');
    if (window.SigsoProyectosV2 && SigsoProyectosV2.activo()) PY.abrirProyecto(id);
  }

  document.addEventListener('click', function (ev) {
    var raiz = document.getElementById('inicio-v2');
    if (!raiz || !raiz.contains(ev.target)) return;
    var t = ev.target, b;
    if (t.closest('.js-in2-reintentar')) { recargar(); return; }
    if ((b = t.closest('.js-in2-confirmar'))) {
      ev.stopPropagation();
      b.disabled = true;
      api('confirmarActividad', { actividad_id: b.getAttribute('data-id') }).then(function (r) {
        if (!r || !r.ok) { b.disabled = false; PY.aviso((r && r.message) || 'No se pudo confirmar.', 'error'); return; }
        PY.aviso('Fecha confirmada.', 'exito');
        recargar();
      });
      return;
    }
    if ((b = t.closest('.js-in2-actualizar'))) { ev.stopPropagation(); abrirTarea(tarea(b.getAttribute('data-id')), { actualizar: true }); return; }
    if ((b = t.closest('[data-in2-video]'))) { irAVideos(); return; }
    if ((b = t.closest('[data-in2-otro]'))) { irAMiTrabajo(); return; }
    if ((b = t.closest('[data-in2-tarea]'))) { abrirTarea(tarea(b.getAttribute('data-in2-tarea'))); return; }
    if ((b = t.closest('[data-in2-proyecto]'))) { abrirProyecto(b.getAttribute('data-in2-proyecto')); return; }
    if ((b = t.closest('.sx2-kpi[data-filtro="mi_trabajo"]'))) { irAMiTrabajo(); return; }
    if ((b = t.closest('.sx2-kpi[data-filtro="bandeja"]'))) { ctx_.irAModulo('bandeja'); return; }
    if ((b = t.closest('.js-in2-ir'))) {
      var ir = b.getAttribute('data-ir');
      if (ir === 'mi_trabajo') irAMiTrabajo(); else if (ir === 'videos') irAVideos(); else if (ir === 'mis_videos') { if (window.SigsoShell && SigsoShell.irAItem) SigsoShell.irAItem('biblioteca', 'formacion'); else ctx_.irAModulo('biblioteca'); } else ctx_.irAModulo(ir);
    }
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('#inicio-v2 [data-in2-tarea], #inicio-v2 [data-in2-otro], #inicio-v2 [data-in2-video]')) { ev.preventDefault(); ev.target.click(); }
  });

  // Módulo 3B: un cambio en una solicitud (panel lateral o fila) repinta el Inicio.
  document.addEventListener('sigso:novedad-leida', function () {
    var c = document.getElementById('inicio-v2');
    if (c && c.offsetParent !== null) recargar();
  });
  document.addEventListener('sigso:sgc-acuse', function () {
    var c = document.getElementById('inicio-v2');
    if (c && c.offsetParent !== null) recargar();
  });
  document.addEventListener('sigso:pausa-cambio', function () {
    var c = document.getElementById('inicio-v2');
    if (c && c.offsetParent !== null) recargar();
  });
  document.addEventListener('sigso:solicitudes-cambio', function () {
    var c = document.getElementById('inicio-v2');
    if (c && c.offsetParent !== null) recargar();
  });

  // 2026-09-25: la versión clásica se retiró; la v2 es la única.
  function activo() { return true; }
  function usarVersion() { /* sin versión clásica */ }

  window.SigsoInicioV2 = { render: render, activo: activo, usarVersion: usarVersion, desmontar: desmontar };
})();
