/**
 * calidad-minutas-v2.js — Calidad › Reuniones › «Minutas» (backend minutas.js).
 *
 * Minutas de reunión como la de «Cierre de año 2026»: arriba el CHECKLIST de
 * compromisos (anillo de avance, agrupados por plazo, responsables, «Hecho:
 * fecha») y abajo el desarrollo por sesión (la reunión y sus seguimientos).
 *  - Cada compromiso con responsable con cuenta y fecha es una tarea en su Mi
 *    trabajo; cuando la termina, aquí aparece hecho con la fecha (solo).
 *  - Quien no tiene cuenta va con nombre libre: su compromiso se marca a mano
 *    tocando el cuadro. «Conectar personas» lo pasa a su cuenta después.
 *  - «Descargar PDF» imprime la hoja tal como se ve (SigsoReportes), así el
 *    PDF siempre está al día.
 */
(function () {
  'use strict';

  var PY = window.PYv2;
  var U = UIv2;
  function C() { return window.SigsoCalidadV2.util; }
  function api(a, d) {
    return C().api(a, d).then(function (r) {
      if (r && r.ok && r.data && (r.data._validationError || r.data._forbidden)) return { ok: false, message: r.data.message };
      return r;
    });
  }
  var esc = function (s) { return U.esc(s); };
  var VISTA = 'minutas';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var st_ = { lista: null, datos: null, minuta: '', turno: 0 };
  var CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';

  // --- utilidades -----------------------------------------------------------------------
  function f3(d) { return d ? Number(d.slice(8, 10)) + ' ' + MES3[Number(d.slice(5, 7)) - 1] : ''; }
  function fLarga(d) {
    if (!d) return '';
    var x = new Date(d + 'T12:00:00');
    var s = DIAS[x.getDay()] + ' ' + Number(d.slice(8, 10)) + ' de ' + MESES[Number(d.slice(5, 7)) - 1] + ' de ' + d.slice(0, 4);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function dias(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
  function sumar(d, n) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function puede() { return !!(st_.datos && st_.datos.puede_gestionar); }
  function color(nombre) {
    var h = 0, s = String(nombre || '').toLowerCase();
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return 'mn2-c' + (h % 8);
  }
  function corto(nombre) { var p = String(nombre || '').trim().split(/\s+/); return p.length > 1 && /^[A-ZÁÉÍÓÚÑ]/.test(p[1]) ? p[0] + ' ' + p[1].charAt(0) + '.' : p[0]; }
  // Texto con «- » viñetas, «## » subtítulos y «**negrita**».
  function rico(txt) {
    var html = '', lista = false;
    String(txt || '').split(/\r?\n/).forEach(function (l) {
      var t = l.trim();
      var b = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); };
      if (/^[-•]\s+/.test(t)) { if (!lista) { html += '<ul>'; lista = true; } html += '<li>' + b(t.replace(/^[-•]\s+/, '')) + '</li>'; return; }
      if (lista) { html += '</ul>'; lista = false; }
      if (!t) return;
      if (/^##\s+/.test(t)) html += '<h4>' + b(t.replace(/^##\s+/, '')) + '</h4>';
      else html += '<p>' + b(t) + '</p>';
    });
    return html + (lista ? '</ul>' : '');
  }

  function cabecera(acciones, sub) {
    return '<header class="sx2-cabecera sx2-entra js-no-pdf"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Calidad · Reuniones</span>' +
      '<h1>Minutas</h1><span class="sx2-tenue" style="font-size:.875rem">' + esc(sub || 'Lo que se conversó y lo que cada uno se comprometió a hacer. Cada compromiso con fecha es una tarea en Mi trabajo y se marca solo al terminarla.') + '</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-mn2-recargar' }) + '</div></header>';
  }
  function pagina(html, silencioso) {
    var c = C().contenedor(VISTA);
    if (!c) return;
    var y = window.scrollY;
    c.innerHTML = '<div class="sx2-pagina mn2">' + html + '</div>';
    if (silencioso) { c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; }); window.scrollTo(0, y); }
    U.animar(c);
  }

  function cargar(silencioso) {
    var t = ++st_.turno;
    if (!C().contenedor(VISTA)) return;
    if (!silencioso || (!st_.datos && !st_.lista)) pagina(cabecera() + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6));
    var pedido = st_.minuta ? api('getMinuta', { minuta_id: st_.minuta }) : api('listarMinutas', {});
    pedido.then(function (r) {
      if (t !== st_.turno || !C().ocupa(VISTA)) return;
      if (!r || !r.ok) {
        if (st_.minuta) { st_.minuta = ''; st_.datos = null; cargar(false); PY.aviso((r && r.message) || 'No se pudo abrir la minuta.', 'error'); return; }
        pagina(cabecera() + U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'No se pudo abrir', texto: (r && r.message) || 'Inténtalo de nuevo.' }) }));
        return;
      }
      if (st_.minuta) { st_.datos = r.data; pintarMinuta(!!silencioso); }
      else { st_.lista = r.data; st_.datos = null; pintarLista(!!silencioso); }
    });
  }

  // --- listado ----------------------------------------------------------------------------
  function pintarLista(silencioso) {
    var L = st_.lista;
    var nueva = L.puede_gestionar ? U.boton({ texto: 'Cargar desde archivo', icono: 'subir', clase: 'js-mn2-archivo' }) +
      U.boton({ texto: 'Desde plantilla', icono: 'documento', clase: 'js-mn2-plantilla' }) +
      '<input type="file" accept=".json,application/json" class="js-mn2-archivo-input" hidden>' +
      U.boton({ texto: 'Nueva minuta', icono: 'nueva', variante: 'primario', clase: 'js-mn2-nueva' }) : '';
    if (!L.minutas.length) {
      pagina(cabecera(nueva) + U.card({ i: 1, cuerpo: U.vacio({ icono: 'documento', titulo: 'Todavía no hay minutas',
        texto: 'Crea la minuta de una reunión: participantes, temas tratados y compromisos con responsable y plazo. El PDF se genera con el avance al día.',
        accion: L.puede_gestionar ? U.boton({ texto: 'Nueva minuta', icono: 'nueva', variante: 'primario', clase: 'js-mn2-nueva' }) : '' }) }), silencioso);
      return;
    }
    var tarjetas = L.minutas.map(function (m, k) {
      var a = m.avance;
      var tono = a.vencidos ? 'critico' : (a.pct === 100 ? 'ok' : 'primario');
      return '<button type="button" class="mn2-tarjeta sx2-entra js-mn2-abrir" style="--i:' + (k + 1) + '" data-id="' + esc(m.minuta_id) + '">' +
        U.anillo(a.pct, { tam: 64, grosor: 7, tono: tono }) +
        '<span class="mn2-tarjeta__txt"><span class="mn2-tarjeta__eti">' + esc(m.correlativo) + ' · ' + esc(f3(m.fecha)) + (m.sesiones > 1 ? ' · ' + plural(m.sesiones - 1, 'seguimiento', 'seguimientos') : '') + '</span>' +
          '<span class="mn2-tarjeta__tit">' + esc(m.titulo) + '</span>' + (m.subtitulo ? '<span class="mn2-tarjeta__sub">' + esc(m.subtitulo) + '</span>' : '') +
          '<span class="mn2-tarjeta__nums">' + U.badge(a.hechos + ' de ' + a.total + ' cumplidos', a.pct === 100 ? 'ok' : 'neutro') +
            (a.vencidos ? U.badge(plural(a.vencidos, 'vencido', 'vencidos'), 'critico') : '') +
            (a.sin_fecha ? U.badge(a.sin_fecha + ' sin fecha', 'alerta') : '') + '</span></span></button>';
    }).join('');
    pagina(cabecera(nueva) + '<div class="mn2-lista">' + tarjetas + '</div>', silencioso);
  }

  // --- la hoja ----------------------------------------------------------------------------
  function grupos(cs, hoy) {
    var G = {}, orden = [];
    function poner(clave, titulo, sub, clase, c) {
      if (!G[clave]) { G[clave] = { titulo: titulo, sub: sub, clase: clase, items: [] }; orden.push(clave); }
      G[clave].items.push(c);
    }
    var semana = sumar(hoy, 7);
    var abiertos = cs.filter(function (c) { return c.estado === 'PENDIENTE' || c.estado === 'EN_CURSO'; })
      .sort(function (a, b) { return (a.fecha || '9999') < (b.fecha || '9999') ? -1 : (a.fecha || '9999') > (b.fecha || '9999') ? 1 : a.numero - b.numero; });
    abiertos.forEach(function (c) {
      if (!c.fecha) return;
      if (c.fecha < hoy) poner('v', 'Vencidos', 'pasó el plazo', 'mn2-g-vencido', c);
      else if (c.fecha <= semana) poner('s', 'Esta semana', 'vence en los próximos 7 días', 'mn2-g-semana', c);
    });
    abiertos.forEach(function (c) {
      if (!c.fecha || c.fecha <= semana) return;
      var mes = c.fecha.slice(0, 7);
      var lejos = dias(hoy, c.fecha) > 75;
      if (lejos) poner('l', 'Más adelante', 'desde ' + MESES[Number(c.fecha.slice(5, 7)) - 1] + ' ' + c.fecha.slice(0, 4), 'mn2-g-despues', c);
      else { var n = MESES[Number(mes.slice(5, 7)) - 1]; poner('m' + mes, n.charAt(0).toUpperCase() + n.slice(1) + ' ' + mes.slice(0, 4), '', 'mn2-g-mes', c); }
    });
    abiertos.forEach(function (c) { if (!c.fecha) poner('d', 'Por definir', 'falta fijar el plazo', 'mn2-g-definir', c); });
    cs.filter(function (c) { return c.estado === 'HECHO'; }).sort(function (a, b) { return a.numero - b.numero; })
      .forEach(function (c) { poner('h', 'Cumplidos', '', 'mn2-g-hecho', c); });
    cs.filter(function (c) { return c.estado === 'CANCELADO'; }).forEach(function (c) { poner('x', 'Cancelados', 'la tarea se canceló', 'mn2-g-cancelado', c); });
    return orden.map(function (k) { return G[k]; });
  }

  function plazo(c, hoy) {
    if (c.estado === 'HECHO') return '<div class="mn2-plazo"><b>Hecho: ' + esc(f3(c.hecho_en) || '—') + '</b>' + (c.fecha ? '<span>plazo ' + esc(f3(c.fecha)) + '</span>' : '') + '</div>';
    if (c.estado === 'CANCELADO') return '<div class="mn2-plazo"><span>Cancelado</span></div>';
    if (!c.fecha) return '<div class="mn2-plazo"><b>' + esc(c.plazo_texto || 'Por definir') + '</b><span>sin fecha</span></div>';
    var d = dias(hoy, c.fecha);
    var cuando = d < 0 ? 'hace ' + plural(-d, 'día', 'días') : d === 0 ? 'vence hoy' : 'en ' + plural(d, 'día', 'días');
    return '<div class="mn2-plazo' + (c.vencido ? ' mn2-plazo--tarde' : '') + '"><b>' + esc(f3(c.fecha) + (c.plazo_texto && !/\d|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|fin|definir/i.test(c.plazo_texto) ?' · ' + c.plazo_texto : '')) + '</b><span>' + esc(cuando) + '</span></div>';
  }
  function fila(c, hoy) {
    var manual = puede() && !c.actividad_id && c.estado !== 'CANCELADO';
    var etiquetas = '';
    if (c.tarea && c.estado !== 'HECHO') {
      var t = c.tarea.estado === 'EN_REVISION' ? 'en revisión' : (c.tarea.avance ? c.tarea.avance + ' %' : (c.tarea.confirmada ? 'tarea' : 'tarea por confirmar'));
      etiquetas += '<span class="mn2-etq mn2-etq--tarea">' + esc(t) + '</span>';
    }
    if (c.estado === 'EN_CURSO' && !(c.tarea && c.tarea.avance)) etiquetas += '<span class="mn2-etq mn2-etq--curso">en curso</span>';
    var ppl = c.responsables.map(function (r) {
      return '<span class="mn2-pp ' + color(r.nombre) + (r.con_cuenta ? '' : ' mn2-pp--sin') + '" title="' + esc(r.nombre + (r.con_cuenta ? '' : ' (sin cuenta en SIGSO)')) + '">' + esc(corto(r.nombre)) + '</span>';
    }).join('');
    var tituloCheck = c.actividad_id ? 'Se marca solo cuando el responsable termina la tarea en Mi trabajo' : (manual ? (c.estado === 'HECHO' ? 'Desmarcar' : 'Marcar como cumplido hoy') : '');
    return '<div class="mn2-fila' + (c.estado === 'HECHO' ? ' mn2-fila--hecho' : '') + (c.estado === 'CANCELADO' ? ' mn2-fila--cancelado' : '') + (puede() ? ' mn2-fila--editable js-mn2-comp' : '') +
      '" data-id="' + esc(c.compromiso_id) + '"' + (puede() ? ' role="button" tabindex="0"' : '') + '>' +
      '<div class="mn2-check' + (manual ? ' mn2-check--manual js-mn2-marcar' : '') + (c.actividad_id ? ' mn2-check--tarea' : '') + '"' + (tituloCheck ? ' title="' + esc(tituloCheck) + '"' : '') + '>' + CHECK + '</div>' +
      '<span class="mn2-num">' + c.numero + '</span>' +
      '<div class="mn2-txt">' + esc(c.texto) + etiquetas + (c.nota ? '<small>' + esc(c.nota) + '</small>' : '') + '</div>' +
      '<div class="mn2-ppl">' + ppl + '</div>' + plazo(c, hoy) + '</div>';
  }

  function anilloDoc(pct) {
    var r = 50, c = 2 * Math.PI * r;
    return '<div class="mn2-anillo"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#E2E8F0" stroke-width="12"/>' +
      (pct > 0 ? '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#2E8B57" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + (c * (1 - pct / 100)).toFixed(2) + '"/>' : '') +
      '</svg><div class="mn2-anillo__pc"><b>' + pct + '%</b><span>cumplido</span></div></div>';
  }

  function documento(d) {
    var a = d.avance, hoy = d.hoy;
    var ses = d.sesiones || [];
    // Con sesiones con nombre propio (p. ej. las de una plantilla: Preparación,
    // Grabación, Seguimiento) se muestran todas con su nombre; si no, «Seguimientos».
    var conNombre = ses.some(function (s) { return s.titulo && !/^(reuni[oó]n|seguimiento)$/i.test(s.titulo); });
    var seguimientos = conNombre ? ses.map(function (s) { return (s.titulo || 'Sesión') + ' ' + f3(s.fecha); }) : ses.slice(1).map(function (s) { return f3(s.fecha); });
    var parts = d.participantes.length ? d.participantes.map(function (p) { return '<b>' + esc(p.nombre) + '</b>' + (p.cargo ? '<i>' + esc(p.cargo) + '</i>' : ''); }).join('') : '<i>Sin participantes anotados</i>';
    var html = '<div class="mn2-hero"><span class="mn2-hero__circ"></span><span class="mn2-hero__eti">Minuta de reunión · ' + esc(d.correlativo) + '</span>' +
      '<h1>' + esc(d.titulo) + '</h1>' + (d.subtitulo ? '<p>' + esc(d.subtitulo) + '</p>' : '') + '</div>' +
      '<div class="mn2-meta"><div><span class="mn2-meta__k">Fecha</span><b>' + esc(fLarga(d.fecha)) + '</b>' +
        (seguimientos.length ? '<i>' + (conNombre ? 'Sesiones: ' : 'Seguimientos: ') + esc(seguimientos.join(' · ')) + '</i>' : '') + '</div>' +
        '<div><span class="mn2-meta__k">Participantes</span>' + parts + '</div>' +
        '<div><span class="mn2-meta__k">Objetivo</span><b>' + esc(d.objetivo || '—') + '</b></div></div>' +
      (d.resumen ? '<div class="mn2-llamado">' + rico(d.resumen) + '</div>' : '');

    // Checklist
    html += '<div class="mn2-h2"><h2>Checklist de compromisos</h2><span>Con tarea en Mi trabajo se marca solo; sin cuenta, se marca a mano</span></div>';
    html += '<div class="mn2-tablero">' + anilloDoc(a.pct) +
      '<div class="mn2-kpis"><div class="mn2-kpi"><span>Compromisos</span><b>' + a.total + '</b></div>' +
        '<div class="mn2-kpi mn2-kpi--ok"><span>Cumplidos</span><b>' + a.hechos + '</b></div>' +
        '<div class="mn2-kpi mn2-kpi--wa"><span>En curso</span><b>' + a.en_curso + '</b></div>' +
        '<div class="mn2-kpi mn2-kpi--ma"><span>Vencidos</span><b>' + a.vencidos + '</b></div>' +
        '<div class="mn2-kpi mn2-kpi--pe"><span>Sin fecha</span><b>' + a.sin_fecha + '</b></div></div>' +
      '<div class="mn2-leyenda"><span><i style="background:#2E8B57"></i>Cumplido</span><span><i style="background:#FCF1DC;border:1px solid #B7791F"></i>En curso</span>' +
        '<span><i style="background:#E8F0FA;border:1px solid #17325C"></i>Tarea en Mi trabajo</span><span><i style="border:1px dashed #5E6B7B"></i>Responsable sin cuenta</span></div>' +
      '<div class="mn2-actualizado"><span>Estado al ' + esc(fLarga(hoy).toLowerCase()) + '</span><span>' + (a.cancelados ? plural(a.cancelados, 'compromiso cancelado', 'compromisos cancelados') + ' fuera del cálculo' : 'SIGSO · minuta viva') + '</span></div></div>';
    var gs = grupos(d.compromisos, hoy);
    if (!gs.length) html += '<div class="mn2-vacio-doc">Sin compromisos todavía.' + (puede() ? ' Usa «Agregar compromiso».' : '') + '</div>';
    gs.forEach(function (g) {
      var hechos = g.items.filter(function (c) { return c.estado === 'HECHO'; }).length;
      var pct = Math.round(hechos * 100 / g.items.length);
      html += '<div class="mn2-grupo ' + g.clase + '"><div class="mn2-grupo__cab"><span class="mn2-grupo__ic">' + g.items.length + '</span><h3>' + esc(g.titulo) +
        (g.sub ? ' <small>' + esc(g.sub) + '</small>' : '') + '</h3>' +
        (g.clase !== 'mn2-g-hecho' && g.clase !== 'mn2-g-cancelado' ? '<span class="mn2-grupo__cnt">' + hechos + '/' + g.items.length + '<span class="mn2-grupo__mb"><i style="width:' + pct + '%"></i></span></span>' : '') +
        '</div>' + g.items.map(function (c) { return fila(c, hoy); }).join('') + '</div>';
    });

    // Desarrollo
    html += '<div class="mn2-h2"><h2>Desarrollo de la reunión</h2><span>' + plural(ses.length, 'sesión', 'sesiones') + '</span></div>';
    var n = 0;
    ses.forEach(function (s, k) {
      var temas = (d.temas || []).filter(function (t) { return t.sesion_id === s.sesion_id; });
      html += '<div class="mn2-sep' + (k ? ' mn2-sep--seg' : '') + '">' + esc((s.titulo || (k ? 'Seguimiento' : 'Reunión')) + ' · ' + fLarga(s.fecha)) + '</div>';
      if (!temas.length) html += '<div class="mn2-vacio-doc">Sin temas anotados en esta sesión.</div>';
      temas.forEach(function (t) {
        n++;
        html += '<div class="mn2-tema' + (k ? ' mn2-tema--seg' : '') + '"><div class="mn2-tema__cab"><span class="mn2-tema__n">' + n + '</span><h3>' + esc(t.titulo) + '</h3>' +
          (puede() ? '<span class="mn2-tema__editar js-no-pdf js-mn2-tema" data-id="' + esc(t.tema_id) + '" role="button" tabindex="0">Editar</span>' : '') + '</div>' +
          (t.intro ? '<p class="mn2-tema__intro">' + esc(t.intro) + '</p>' : '') + rico(t.cuerpo) + '</div>';
      });
    });
    html += '<div class="mn2-pie"><span>' + esc(d.correlativo + ' · ' + d.titulo) + '</span><span>Generado por SIGSO · ' + esc(f3(hoy) + ' ' + hoy.slice(0, 4)) + '</span></div>';
    return '<div class="mn2-doc sx2-entra" style="--i:2">' + html + '</div>';
  }

  function pintarMinuta(silencioso) {
    var d = st_.datos;
    var acc = U.boton({ texto: 'Minutas', icono: 'izquierda', variante: 'fantasma', clase: 'js-mn2-volver' }) +
      U.boton({ texto: 'Descargar PDF', icono: 'descargar', variante: 'primario', clase: 'js-mn2-pdf' });
    var barra = puede() ? '<div class="mn2-barra sx2-entra js-no-pdf" style="--i:1">' +
      U.boton({ texto: 'Agregar compromiso', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-mn2-comp-nuevo' }) +
      U.boton({ texto: 'Agregar tema', icono: 'comentario', sm: true, clase: 'js-mn2-tema-nuevo' }) +
      U.boton({ texto: 'Nueva sesión o seguimiento', icono: 'calendario', sm: true, clase: 'js-mn2-sesion' }) +
      U.boton({ texto: 'Datos de la minuta', icono: 'editar', sm: true, clase: 'js-mn2-datos' }) +
      '<span class="mn2-espacio"></span>' + U.boton({ texto: 'Eliminar', icono: 'basura', variante: 'fantasma', sm: true, clase: 'js-mn2-eliminar' }) + '</div>' : '';
    var conPend = (d.sin_cuenta || []).filter(function (s) { return s.sugerido; });
    var aviso = puede() && d.sin_cuenta && d.sin_cuenta.length ? '<div class="mn2-aviso sx2-entra js-no-pdf" style="--i:1">' + U.ico('persona', 18) +
      '<p><strong>' + plural(d.sin_cuenta.length, 'persona sin cuenta', 'personas sin cuenta') + '</strong> (' + esc(d.sin_cuenta.map(function (s) { return s.nombre; }).join(', ')) + '): sus compromisos se marcan a mano.' +
        (conPend.length ? ' SIGSO reconoce a ' + plural(conPend.length, 'una', 'varias').replace(/^\d+ /, '') + ': conéctalas y sus compromisos pasan a ser tareas en su Mi trabajo.' : '') + '</p>' +
      U.boton({ texto: 'Conectar personas', icono: 'equipo', sm: true, clase: 'js-mn2-conectar' }) + '</div>' : '';
    pagina(cabecera(acc, d.correlativo + ' · actualizada ' + f3((d.actualizado_en || '').slice(0, 10))) + barra + aviso + documento(d), silencioso);
  }

  // --- formularios ------------------------------------------------------------------------
  function opcionesSesion(sel) {
    return (st_.datos.sesiones || []).map(function (s, k) {
      return '<option value="' + esc(s.sesion_id) + '"' + (s.sesion_id === sel ? ' selected' : '') + '>' + esc((s.titulo || (k ? 'Seguimiento' : 'Reunión')) + ' · ' + f3(s.fecha)) + '</option>';
    }).join('');
  }
  function participantesTexto(lista) { return (lista || []).map(function (p) { return p.nombre + (p.cargo ? ' — ' + p.cargo : ''); }).join('\n'); }
  function leerParticipantes(txt, previos) {
    return String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var p = l.split(/\s+[—–-]\s+/);
      var nombre = p[0].trim(), cargo = (p.slice(1).join(' - ') || '').trim();
      var prev = (previos || []).filter(function (x) { return x.nombre === nombre; })[0];
      var persona = (st_.datos && st_.datos.personas || []).filter(function (x) { return x.nombre.toLowerCase() === nombre.toLowerCase() || x.email === nombre.toLowerCase(); })[0];
      return { nombre: nombre, cargo: cargo, email: prev && prev.email ? prev.email : (persona ? persona.email : '') };
    });
  }

  function formMinuta(m) {
    var nueva = !m;
    m = m || {};
    U.formulario({
      titulo: nueva ? 'Nueva minuta' : 'Datos de la minuta', boton: nueva ? 'Crear minuta' : 'Guardar', ancho: true,
      campos: U.campo('Título', '<input class="sx2-input" name="titulo" required maxlength="160" value="' + esc(m.titulo || '') + '" placeholder="Ej.: Cierre de año 2026">') +
        U.campo('Bajada', '<input class="sx2-input" name="subtitulo" maxlength="300" value="' + esc(m.subtitulo || '') + '" placeholder="Una línea que diga de qué se trató">') +
        U.campo('Fecha de la reunión', '<input class="sx2-input" type="date" name="fecha" required value="' + esc(m.fecha || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date())) + '">') +
        U.campo('Participantes', '<textarea class="sx2-input" name="participantes" rows="4" placeholder="Uno por línea: Nombre — Cargo">' + esc(participantesTexto(m.participantes)) + '</textarea>', 'Si el nombre coincide con una cuenta de SIGSO se conecta solo; si no, queda como nombre libre.') +
        U.campo('Objetivo', '<input class="sx2-input" name="objetivo" maxlength="600" value="' + esc(m.objetivo || '') + '">') +
        U.campo('Resumen', '<textarea class="sx2-input" name="resumen" rows="4" placeholder="Lo más importante en pocas líneas. **negrita** para destacar.">' + esc(m.resumen || '') + '</textarea>'),
      enviar: function (x) {
        var datos = { titulo: x.titulo, subtitulo: x.subtitulo, fecha: x.fecha, objetivo: x.objetivo, resumen: x.resumen, participantes: leerParticipantes(x.participantes, m.participantes) };
        if (nueva) return api('crearMinuta', datos);
        // La 1.ª sesión sigue a la fecha de la minuta.
        var ses = (st_.datos.sesiones || []).slice();
        if (ses.length && ses[0].fecha !== x.fecha) { ses[0] = Object.assign({}, ses[0], { fecha: x.fecha }); datos.sesiones = ses; }
        datos.minuta_id = m.minuta_id;
        return api('guardarMinuta', datos);
      },
      aviso: nueva ? 'Minuta creada.' : 'Guardado.',
      listo: function (r) { if (nueva) st_.minuta = r.data.minuta_id; cargar(!nueva); }
    });
  }

  function formSesion() {
    U.formulario({
      titulo: 'Nueva sesión o seguimiento', boton: 'Agregar',
      campos: '<p class="mn2-ayuda">Cuando la reunión se retoma otro día (un seguimiento), sus temas y compromisos nuevos quedan bajo esa fecha, en la misma minuta.</p>' +
        U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" required>') +
        U.campo('Nombre', '<input class="sx2-input" name="titulo" maxlength="160" value="Seguimiento">'),
      enviar: function (x) {
        if (!x.fecha) return Promise.resolve({ ok: false, message: 'Elige la fecha.' });
        var ses = (st_.datos.sesiones || []).concat([{ fecha: x.fecha, titulo: x.titulo || 'Seguimiento' }]);
        return api('guardarMinuta', { minuta_id: st_.datos.minuta_id, sesiones: ses, temas: st_.datos.temas });
      },
      aviso: 'Sesión agregada.', listo: function () { cargar(true); }
    });
  }

  function formTema(t) {
    var nuevo = !t;
    t = t || {};
    var ses = st_.datos.sesiones || [];
    U.formulario({
      titulo: nuevo ? 'Agregar tema' : 'Editar tema', boton: 'Guardar', ancho: true,
      campos: U.campo('Sesión', '<select class="sx2-select" name="sesion_id">' + opcionesSesion(t.sesion_id || (ses.length ? ses[ses.length - 1].sesion_id : '')) + '</select>') +
        U.campo('Título del tema', '<input class="sx2-input" name="titulo" required maxlength="200" value="' + esc(t.titulo || '') + '">') +
        U.campo('Idea principal', '<input class="sx2-input" name="intro" maxlength="1500" value="' + esc(t.intro || '') + '" placeholder="Opcional: la conclusión en una frase">') +
        U.campo('Desarrollo', '<textarea class="sx2-input" name="cuerpo" rows="10" placeholder="- Un punto por línea con guion&#10;## Subtítulo&#10;**negrita** para destacar">' + esc(t.cuerpo || '') + '</textarea>', 'Guion «- » para viñetas, «## » para un subtítulo, **así** para negrita.') +
        (nuevo ? '' : '<label class="mn2-check-campo"><input type="checkbox" name="quitar" value="1"> Quitar este tema de la minuta</label>'),
      enviar: function (x) {
        if (!x.titulo) return Promise.resolve({ ok: false, message: 'Escribe el título del tema.' });
        var temas = (st_.datos.temas || []).slice();
        var nuevoT = { tema_id: t.tema_id || '', sesion_id: x.sesion_id, titulo: x.titulo, intro: x.intro, cuerpo: x.cuerpo };
        if (nuevo) temas.push(nuevoT);
        else temas = x.quitar ? temas.filter(function (y) { return y.tema_id !== t.tema_id; }) : temas.map(function (y) { return y.tema_id === t.tema_id ? nuevoT : y; });
        return api('guardarMinuta', { minuta_id: st_.datos.minuta_id, temas: temas });
      },
      aviso: 'Guardado.', listo: function () { cargar(true); }
    });
  }

  function formCompromiso(c) {
    var nuevo = !c;
    c = c || {};
    var d = st_.datos, conTarea = !!c.actividad_id;
    var resp = c.responsables || [];
    var principal = resp.filter(function (r) { return r.con_cuenta; })[0];
    var otros = resp.filter(function (r) { return r !== principal; }).map(function (r) { return r.nombre; }).join(', ');
    var ses = d.sesiones || [];
    var personas = '<option value="">— Nadie con cuenta (solo nombres) —</option>' + (d.personas || []).map(function (p) {
      return '<option value="' + esc(p.email) + '"' + (principal && principal.email === p.email ? ' selected' : '') + '>' + esc(p.nombre) + '</option>';
    }).join('');
    U.formulario({
      titulo: nuevo ? 'Agregar compromiso' : 'Compromiso N.º ' + c.numero, boton: 'Guardar', ancho: true,
      subtitulo: conTarea ? U.badge('Es una tarea en Mi trabajo de ' + (principal ? principal.nombre : 'su responsable'), 'info') : '',
      campos: U.campo('Qué se hará', '<textarea class="sx2-input" name="texto" rows="2" required maxlength="400">' + esc(c.texto || '') + '</textarea>') +
        U.campo('Responsable con cuenta', '<select class="sx2-select" name="principal"' + (conTarea ? ' disabled' : '') + '>' + personas + '</select>',
          conTarea ? 'Para cambiar de responsable, reasigna la tarea desde Mi trabajo.' : 'Con responsable y fecha se crea la tarea en su Mi trabajo y cuenta para su cumplimiento.') +
        U.campo('Junto con', '<input class="sx2-input" name="otros" value="' + esc(otros) + '" placeholder="Otros nombres, separados por coma (con o sin cuenta)">') +
        U.campo('Fecha límite', '<input class="sx2-input" type="date" name="fecha_limite" value="' + esc(conTarea ? c.fecha : (c.fecha_limite || '')) + '"' + (conTarea ? ' disabled' : '') + '>',
          conTarea ? 'La fecha se reprograma desde la tarea (queda la historia).' : 'Sin fecha queda «por definir» y la tarea se crea cuando se le ponga plazo.') +
        U.campo('Plazo en palabras', '<input class="sx2-input" name="plazo_texto" maxlength="60" value="' + esc(c.plazo_texto || '') + '" placeholder="Ej.: Esta semana, Antes de feriados, Por definir">') +
        (ses.length > 1 ? U.campo('Sesión', '<select class="sx2-select" name="sesion_id">' + opcionesSesion(c.sesion_id || ses[ses.length - 1].sesion_id) + '</select>') : '') +
        U.campo('Nota', '<input class="sx2-input" name="nota" maxlength="600" value="' + esc(c.nota || '') + '" placeholder="Opcional">') +
        (conTarea ? '' : '<label class="mn2-check-campo"><input type="checkbox" name="en_curso" value="1"' + (c.en_curso ? ' checked' : '') + '> Ya está en curso</label>') +
        (nuevo ? '' : '<label class="mn2-check-campo"><input type="checkbox" name="quitar" value="1"> Quitar este compromiso de la minuta' + (conTarea ? ' (la tarea sigue en Mi trabajo)' : '') + '</label>'),
      enviar: function (x) {
        if (x.quitar) return api('eliminarCompromisoMinuta', { compromiso_id: c.compromiso_id });
        var lista = [];
        var em = conTarea ? (principal && principal.email) : x.principal;
        if (em) lista.push({ email: em });
        String(x.otros || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (n) {
          var p = (d.personas || []).filter(function (y) { return y.nombre.toLowerCase() === n.toLowerCase(); })[0];
          if (p && p.email === em) return;
          lista.push(p ? { email: p.email, nombre: p.nombre } : { nombre: n });
        });
        var datos = { minuta_id: d.minuta_id, compromiso_id: c.compromiso_id || '', texto: x.texto, responsables: lista, plazo_texto: x.plazo_texto, nota: x.nota, en_curso: !!x.en_curso };
        if (!conTarea) datos.fecha_limite = x.fecha_limite || '';
        if (x.sesion_id) datos.sesion_id = x.sesion_id;
        return api('guardarCompromisoMinuta', datos);
      },
      aviso: function (r) { return (r.data && r.data.aviso) || (r.data && r.data.actividad_id && !c.actividad_id ? 'Guardado: ya está en Mi trabajo del responsable.' : 'Guardado.'); },
      listo: function () { cargar(true); }
    });
  }

  function formConectar() {
    var d = st_.datos;
    var campos = '<p class="mn2-ayuda">Elige la cuenta de cada nombre. Sus compromisos con fecha pasan a ser tareas en su Mi trabajo y la minuta se marca sola cuando las termine.</p><div class="mn2-conectar">' +
      d.sin_cuenta.map(function (s, k) {
        return '<span>' + esc(s.nombre) + '</span><select class="sx2-select" name="p' + k + '"><option value="">Sigue sin cuenta</option>' + (d.personas || []).map(function (p) {
          return '<option value="' + esc(p.email) + '"' + (s.sugerido === p.email ? ' selected' : '') + '>' + esc(p.nombre) + '</option>';
        }).join('') + '</select>';
      }).join('') + '</div>';
    U.formulario({
      titulo: 'Conectar personas', boton: 'Conectar', campos: campos, ocupado: 'Creando tareas…',
      enviar: function (x) {
        var mapa = {};
        d.sin_cuenta.forEach(function (s, k) { if (x['p' + k]) mapa[s.nombre] = x['p' + k]; });
        if (!Object.keys(mapa).length) return Promise.resolve({ ok: false, message: 'Elige al menos una persona.' });
        return api('vincularPersonasMinuta', { minuta_id: d.minuta_id, mapa: mapa });
      },
      aviso: function (r) { return 'Conectadas. ' + plural(r.data.tareas_creadas || 0, 'tarea creada', 'tareas creadas') + ' en Mi trabajo.' + ((r.data.avisos || []).length ? ' ' + r.data.avisos.join(' ') : ''); },
      listo: function () { cargar(true); }
    });
  }

  // --- desde plantilla (p. ej. «Capítulo de podcast») -------------------------------------
  // El equipo de cada rol se recuerda en este navegador: el próximo capítulo
  // parte con las mismas personas.
  var CLAVE_ROLES = 'sigso.minutas.roles.';
  function rolesGuardados(id) { try { return JSON.parse(localStorage.getItem(CLAVE_ROLES + id) || '{}') || {}; } catch (e) { return {}; } }
  function formPlantilla() {
    api('getPlantillasMinuta', {}).then(function (r) {
      if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudieron cargar las plantillas.', 'error'); return; }
      var P = r.data.plantillas || [];
      if (!P.length) { PY.aviso('No hay plantillas.', 'info'); return; }
      var p = P[0];
      var previos = rolesGuardados(p.id);
      var personas = r.data.personas || [];
      var opciones = function (sel) {
        return '<option value="">— Por asignar —</option>' + personas.map(function (x) {
          return '<option value="' + esc(x.email) + '"' + (sel === x.email ? ' selected' : '') + '>' + esc(x.nombre) + '</option>';
        }).join('');
      };
      var elegir = P.length > 1 ? U.campo('Plantilla', '<select class="sx2-select" name="plantilla">' + P.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.nombre) + '</option>'; }).join('') + '</select>')
        : '<input type="hidden" name="plantilla" value="' + esc(p.id) + '">';
      var campos = '<p class="mn2-ayuda">' + esc(p.descripcion) + ' Cada paso con persona queda como tarea en su Mi trabajo; un rol «por asignar» se conecta después con «Conectar personas».</p>' + elegir +
        p.campos.map(function (c) { return U.campo(c.nombre, '<input class="sx2-input" name="c_' + esc(c.clave) + '" maxlength="160"' + (c.requerido ? ' required' : '') + '>'); }).join('') +
        U.campo(p.referencia, '<input class="sx2-input" type="date" name="fecha" required min="' + esc(r.data.hoy) + '">', 'Los pasos se fechan desde este día; uno que ya pasó queda para hoy.') +
        '<h4 class="mn2-form-sub">Quién cumple cada rol</h4><div class="mn2-conectar">' +
        p.roles.map(function (x) {
          return '<span title="' + esc(x.ayuda) + '">' + esc(x.nombre) + '<i class="mn2-rol-ayuda">' + esc(x.ayuda) + '</i></span><select class="sx2-select" name="r_' + esc(x.clave) + '">' + opciones(previos[x.clave] || x.sugerido) + '</select>';
        }).join('') + '</div>';
      U.formulario({
        titulo: 'Nueva minuta desde plantilla', subtitulo: esc(p.nombre) + ' · ' + plural(p.pasos, 'paso', 'pasos'), boton: 'Crear', ancho: true, campos: campos, ocupado: 'Creando pasos y tareas…',
        enviar: function (x) {
          if (!x.fecha) return Promise.resolve({ ok: false, message: 'Elige la ' + p.referencia.toLowerCase() + '.' });
          var datos = { plantilla: x.plantilla || p.id, fecha: x.fecha, roles: {} };
          p.campos.forEach(function (c) { datos[c.clave] = x['c_' + c.clave] || ''; });
          var falta = p.campos.filter(function (c) { return c.requerido && !datos[c.clave]; })[0];
          if (falta) return Promise.resolve({ ok: false, message: 'Escribe ' + falta.nombre.toLowerCase() + '.' });
          var guardar = {};
          p.roles.forEach(function (rol) { var em = x['r_' + rol.clave]; if (em) { datos.roles[rol.clave] = { email: em }; guardar[rol.clave] = em; } });
          try { localStorage.setItem(CLAVE_ROLES + p.id, JSON.stringify(guardar)); } catch (e) { /* sin almacenamiento */ }
          return api('crearMinutaDesdePlantilla', datos);
        },
        aviso: function (r2) { return 'Minuta ' + r2.data.correlativo + ' creada: ' + plural(r2.data.compromisos, 'paso', 'pasos') + ', ' + plural(r2.data.tareas_creadas, 'tarea', 'tareas') + ' en Mi trabajo.'; },
        listo: function (r2) { st_.minuta = r2.data.minuta_id; window.scrollTo(0, 0); cargar(false); }
      });
    });
  }

  // --- eventos ----------------------------------------------------------------------------
  function marcar(c) {
    var hecho = c.estado !== 'HECHO';
    var paso = hecho ? Promise.resolve(true) : U.confirmar({ titulo: 'Desmarcar compromiso', texto: 'El compromiso N.º ' + c.numero + ' vuelve a quedar pendiente.', boton: 'Desmarcar' });
    paso.then(function (si) {
      if (!si) return;
      api('marcarCompromisoMinuta', { compromiso_id: c.compromiso_id, hecho: hecho }).then(function (r) {
        if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo marcar.', 'error'); return; }
        PY.aviso(hecho ? 'Compromiso N.º ' + c.numero + ' cumplido.' : 'Compromiso desmarcado.', 'exito');
        cargar(true);
      });
    });
  }
  function compromiso(id) { return (st_.datos.compromisos || []).filter(function (x) { return x.compromiso_id === id; })[0]; }

  document.addEventListener('click', function (ev) {
    var raiz = document.getElementById('calidad-v2');
    if (!raiz || raiz.getAttribute('data-vista') !== VISTA || !raiz.contains(ev.target)) return;
    var t = ev.target, b;
    if (t.closest('.js-mn2-recargar')) { cargar(true); return; }
    if ((b = t.closest('.js-mn2-abrir'))) { st_.minuta = b.getAttribute('data-id'); window.scrollTo(0, 0); cargar(false); return; }
    if (t.closest('.js-mn2-volver')) { st_.minuta = ''; st_.datos = null; cargar(false); return; }
    if (t.closest('.js-mn2-nueva')) { formMinuta(null); return; }
    if (t.closest('.js-mn2-plantilla')) { formPlantilla(); return; }
    if (t.closest('.js-mn2-archivo')) { var inp = raiz.querySelector('.js-mn2-archivo-input'); if (inp) { inp.value = ''; inp.click(); } return; }
    if (!st_.datos) return;
    if ((b = t.closest('.js-mn2-pdf'))) {
      var doc = raiz.querySelector('.mn2-doc');
      if (doc && window.SigsoReportes) SigsoReportes.descargarPdf(doc, { boton: b, titulo: st_.datos.titulo, nombreArchivo: 'Minuta ' + st_.datos.correlativo + ' ' + st_.datos.titulo });
      return;
    }
    if (t.closest('.js-mn2-datos')) { formMinuta(st_.datos); return; }
    if (t.closest('.js-mn2-sesion')) { formSesion(); return; }
    if (t.closest('.js-mn2-tema-nuevo')) { formTema(null); return; }
    if ((b = t.closest('.js-mn2-tema'))) { formTema((st_.datos.temas || []).filter(function (x) { return x.tema_id === b.getAttribute('data-id'); })[0]); return; }
    if (t.closest('.js-mn2-comp-nuevo')) { formCompromiso(null); return; }
    if (t.closest('.js-mn2-conectar')) { formConectar(); return; }
    if ((b = t.closest('.js-mn2-marcar'))) { var cm = compromiso(b.closest('.js-mn2-comp').getAttribute('data-id')); if (cm) marcar(cm); return; }
    if ((b = t.closest('.js-mn2-comp'))) { var cc = compromiso(b.getAttribute('data-id')); if (cc) formCompromiso(cc); return; }
    if ((b = t.closest('.js-mn2-eliminar'))) {
      U.confirmar({ titulo: 'Eliminar la minuta', texto: 'La minuta deja de verse. Las tareas ya creadas siguen en Mi trabajo de cada responsable.', boton: 'Eliminar', peligro: true }).then(function (si) {
        if (!si) return;
        api('eliminarMinuta', { minuta_id: st_.datos.minuta_id }).then(function (r) {
          if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo eliminar.', 'error'); return; }
          PY.aviso('Minuta eliminada.', 'exito');
          st_.minuta = ''; st_.datos = null; cargar(false);
        });
      });
    }
  });
  // Archivo .json con { minuta, compromisos } (el formato de importarMinuta).
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el.classList || !el.classList.contains('js-mn2-archivo-input') || !el.files || !el.files[0]) return;
    el.files[0].text().then(function (txt) {
      var json;
      try { json = JSON.parse(txt); } catch (e) { PY.aviso('El archivo no es un JSON válido.', 'error'); return; }
      if (!json || !json.minuta || !json.minuta.titulo) { PY.aviso('El archivo no trae una minuta (falta «minuta.titulo»).', 'error'); return; }
      var n = (json.compromisos || []).length;
      U.confirmar({ titulo: 'Cargar «' + json.minuta.titulo + '»', texto: 'Se crea la minuta con ' + plural((json.minuta.temas || []).length, 'tema', 'temas') + ' y ' + plural(n, 'compromiso', 'compromisos') + '. Los compromisos de personas con cuenta y fecha pasan a ser tareas en su Mi trabajo.', boton: 'Cargar' }).then(function (si) {
        if (!si) return;
        PY.aviso('Cargando la minuta…', 'info');
        window.SigsoCalidadMinutasV2.importar(json).then(function (r) {
          if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo cargar.', 'error'); return; }
          PY.aviso('Minuta ' + r.data.correlativo + ' cargada: ' + plural(r.data.compromisos, 'compromiso', 'compromisos') + ', ' + plural(r.data.tareas_creadas, 'tarea creada', 'tareas creadas') + '.' + ((r.data.avisos || []).length ? ' Revisar: ' + r.data.avisos.join(' ') : ''), 'exito');
        });
      });
    });
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var el = ev.target;
    if (!el.closest || !el.closest('#calidad-v2[data-vista="' + VISTA + '"]')) return;
    if (el.classList.contains('js-mn2-comp') || el.classList.contains('js-mn2-tema')) { ev.preventDefault(); el.click(); }
  });

  window.SigsoCalidadMinutasV2 = {
    mostrar: function () { cargar(C().ocupa(VISTA) && !!(st_.datos || st_.lista)); },
    vistas: [VISTA],
    // Para cargar una minuta armada fuera de SIGSO (p. ej. la de cierre 2026).
    importar: function (json) { return api('importarMinuta', json).then(function (r) { if (r && r.ok) { st_.minuta = r.data.minuta_id; cargar(false); } return r; }); }
  };
})();
