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
  // Dónde se pinta: Calidad › Reuniones › Minutas, o dentro de otro módulo
  // (el Podcast monta aquí la minuta de un capítulo con montar()).
  var HOST_CALIDAD = {
    contenedor: function () { return C().contenedor(VISTA); },
    ocupa: function () { return C().ocupa(VISTA); },
    migas: 'Calidad · Reuniones', titulo: 'Minutas', textoVolver: 'Minutas', volver: null, extra: null
  };
  var host_ = HOST_CALIDAD;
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
  // Texto en línea: **negrita**, *cursiva* y las marcas «(dudoso)», «(sugerido)»
  // o «(no queda claro…)» en gris, para que se lean como advertencia.
  function linea(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/\(([^()]*?(dudos[oa]s?|sugerid[oa]|no queda claro|por confirmar)[^()]*)\)/gi, '<span class="mn2-duda">($1)</span>');
  }
  // Texto del desarrollo: «- » viñetas (con sangría de 2 espacios, sub-viñeta),
  // «## » subtítulos, «| a | b |» tablas (la 1.ª fila es el encabezado).
  function rico(txt) {
    var html = '', nivel = 0, tabla = [];
    function cerrarLista() { while (nivel > 0) { html += '</li></ul>'; nivel--; } }
    function celdas(l) { return l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); }); }
    function cerrarTabla() {
      if (!tabla.length) return;
      var filas = tabla.map(celdas).filter(function (f) { return !f.every(function (c) { return /^:?-{2,}:?$/.test(c); }); });
      tabla = [];
      if (!filas.length) return;
      html += '<div class="mn2-tabla"><table><thead><tr>' + filas[0].map(function (c) { return '<th>' + linea(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        filas.slice(1).map(function (f) { return '<tr>' + f.map(function (c) { return '<td>' + linea(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    }
    String(txt || '').split(/\r?\n/).forEach(function (l) {
      var t = l.trim();
      if (/^\|/.test(t)) { cerrarLista(); tabla.push(t); return; }
      cerrarTabla();
      if (/^[-•]\s+/.test(t)) {
        var sangria = l.replace(/\t/g, '  ').match(/^ */)[0].length;
        var meta = Math.min(3, Math.floor(sangria / 2)) + 1;
        var item = linea(t.replace(/^[-•]\s+/, ''));
        if (nivel === 0) { html += '<ul><li>' + item; nivel = 1; }
        else if (meta > nivel) { while (nivel < meta) { html += '<ul>'; nivel++; html += '<li>'; } html += item; }
        else { while (nivel > meta) { html += '</li></ul>'; nivel--; } html += '</li><li>' + item; }
        return;
      }
      cerrarLista();
      if (!t) return;
      if (/^##\s+/.test(t)) html += '<h4>' + linea(t.replace(/^##\s+/, '')) + '</h4>';
      else html += '<p>' + linea(t) + '</p>';
    });
    cerrarLista(); cerrarTabla();
    return html;
  }

  function cabecera(acciones, sub) {
    if (host_.incrustada) return '';
    return '<header class="sx2-cabecera sx2-entra js-no-pdf"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + esc(host_.migas) + '</span>' +
      '<h1>' + esc(host_.titulo) + '</h1><span class="sx2-tenue" style="font-size:.875rem">' + esc(sub || 'Lo que se conversó y lo que cada uno se comprometió a hacer. Cada compromiso con fecha es una tarea en Mi trabajo y se marca solo al terminarla.') + '</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-mn2-recargar' }) + '</div></header>';
  }
  function pagina(html, silencioso) {
    var c = host_.contenedor();
    if (!c) return;
    var y = window.scrollY;
    c.innerHTML = '<div class="sx2-pagina mn2">' + html + '</div>';
    if (silencioso) { c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; }); window.scrollTo(0, y); }
    U.animar(c);
  }

  function cargar(silencioso) {
    var t = ++st_.turno;
    if (!host_.contenedor()) return;
    if (!silencioso || (!st_.datos && !st_.lista)) pagina(cabecera() + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6));
    var pedido = st_.minuta ? api('getMinuta', { minuta_id: st_.minuta }) : api('listarMinutas', {});
    pedido.then(function (r) {
      if (t !== st_.turno || !host_.ocupa()) return;
      if (!r || !r.ok) {
        if (st_.minuta && host_.volver) { PY.aviso((r && r.message) || 'No se pudo abrir la minuta.', 'error'); host_.volver(); return; }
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
      // «Desde plantilla» se quitó (05-12): su única plantilla era el podcast, que ahora va aparte en su módulo.
      '<input type="file" accept=".json,application/json" class="js-mn2-archivo-input" hidden>' +
      // E3-b: la reunión semanal es una minuta «Semanal» con la agenda de atrasos armada sola.
      U.boton({ texto: 'Nueva semanal', icono: 'calendario', clase: 'js-mn2-semanal' }) +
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
    // El plazo en palabras (p. ej. «Próxima reunión semanal») va en su propia línea, debajo de la fecha.
    var extra = c.plazo_texto && !/^\s*(\d{1,2}[-/]\d{1,2}([-/]\d{2,4})?|por definir)\s*$/i.test(c.plazo_texto) ? c.plazo_texto : '';
    return '<div class="mn2-plazo' + (c.vencido ? ' mn2-plazo--tarde' : '') + '"><b>' + esc(f3(c.fecha)) + '</b><span>' + esc(cuando) + '</span>' + (extra ? '<small>' + linea(extra) + '</small>' : '') + '</div>';
  }
  function fila(c, hoy) {
    var manual = puede() && !c.actividad_id && c.estado !== 'CANCELADO';
    var etiquetas = '';
    if (c.tarea && c.estado !== 'HECHO') {
      var t = c.tarea.estado === 'EN_REVISION' ? 'en revisión' : (c.tarea.avance ? c.tarea.avance + ' %' : (c.tarea.confirmada ? 'tarea' : 'tarea por confirmar'));
      etiquetas += '<span class="mn2-etq mn2-etq--tarea">' + esc(t) + '</span>';
    }
    if (c.estado === 'EN_CURSO' && !(c.tarea && c.tarea.avance)) etiquetas += '<span class="mn2-etq mn2-etq--curso">en curso</span>';
    // E3-c: el acuerdo que se mide en Cumplimiento lo dice (no sale en el PDF).
    var med = medicion(c.compromiso_id);
    if (med && med.codigo) etiquetas += '<span class="mn2-etq mn2-etq--cmp js-no-pdf" title="Cuenta para el % de cumplimiento de su responsable">se mide en Cumplimiento · ' + esc(med.codigo) + '</span>';
    var ppl = c.responsables.map(function (r) {
      return '<span class="mn2-pp ' + color(r.nombre) + (r.con_cuenta ? '' : ' mn2-pp--sin') + '" title="' + esc(r.nombre + (r.con_cuenta ? '' : ' (sin cuenta en SIGSO)')) + '">' + esc(corto(r.nombre)) + '</span>';
    }).join('');
    var tituloCheck = c.actividad_id ? 'Se marca solo cuando el responsable termina la tarea en Mi trabajo' : (manual ? (c.estado === 'HECHO' ? 'Desmarcar' : 'Marcar como cumplido hoy') : '');
    return '<div class="mn2-fila' + (c.estado === 'HECHO' ? ' mn2-fila--hecho' : '') + (c.estado === 'CANCELADO' ? ' mn2-fila--cancelado' : '') + (puede() ? ' mn2-fila--editable js-mn2-comp' : '') +
      '" data-id="' + esc(c.compromiso_id) + '"' + (puede() ? ' role="button" tabindex="0"' : '') + '>' +
      '<div class="mn2-check' + (manual ? ' mn2-check--manual js-mn2-marcar' : '') + (c.actividad_id ? ' mn2-check--tarea' : '') + '"' + (tituloCheck ? ' title="' + esc(tituloCheck) + '"' : '') + '>' + CHECK + '</div>' +
      '<span class="mn2-num">' + c.numero + '</span>' +
      '<div class="mn2-txt">' + (c.tema ? '<span class="mn2-area">' + esc(c.tema) + '</span>' : '') + linea(c.texto) + etiquetas + (c.nota ? '<small>' + linea(c.nota) + '</small>' : '') + '</div>' +
      '<div class="mn2-ppl">' + ppl + '</div>' + plazo(c, hoy) + '</div>';
  }

  // --- E3-b: agenda automática de la minuta «Semanal» -------------------------------------
  var TIPO_PUNTO = { COMPROMISO: 'Compromiso que volvió a vencer', ATRASO: 'Atrasado', SEMANA: 'Vence esta semana', DORMIDA: 'Sin movimiento' };
  function nombreCausa(s, clave) { var c = (s.causas || []).filter(function (x) { return x.clave === clave; })[0]; return c ? c.nombre : clave; }
  function agendaSemanal(s) {
    var explicar = s.items.filter(function (i) { return i.tipo === 'ATRASO' || i.tipo === 'COMPROMISO'; });
    var mirar = s.items.filter(function (i) { return i.tipo === 'SEMANA' || i.tipo === 'DORMIDA'; });
    var h = '<div class="mn2-h2"><h2>Agenda de la semana</h2><span>' + (explicar.length
      ? (s.pendientes ? (s.pendientes === explicar.length ? (explicar.length === 1 ? 'Falta explicar el atraso' : 'Faltan explicar los ' + explicar.length + ' atrasos') : s.pendientes + ' de ' + explicar.length + ' atrasos sin explicar')
        : (explicar.length === 1 ? 'El atraso tiene por qué y cómo se cubre' : 'Los ' + explicar.length + ' atrasos tienen por qué y cómo se cubre'))
      : 'Sin atrasos esta semana') + '</span></div>';
    if (explicar.length) {
      h += '<div class="mn2-tabla mn2-agenda"><table><thead><tr><th>Atraso</th><th>Responsable</th><th>Por qué</th><th>Cómo se cubre</th></tr></thead><tbody>' + explicar.map(function (i) {
        var falta = !i.causa || !(i.como_se_cubre || i.nueva_fecha);
        var cubre = [i.como_se_cubre, i.nueva_fecha ? 'nueva fecha ' + f3(i.nueva_fecha) : '', i.nuevo_responsable ? 'ahora ' + i.nuevo_responsable : ''].filter(Boolean).join(' · ');
        return '<tr class="' + (s.puede ? 'mn2-agenda__fila js-mn2-punto' : '') + (falta ? ' mn2-agenda--falta' : '') + '" data-id="' + esc(i.item_id) + '"' + (s.puede ? ' role="button" tabindex="0"' : '') + '>' +
          '<td>' + linea(i.titulo) + '<small>' + esc(TIPO_PUNTO[i.tipo]) + ' · ' + plural(i.dias, 'día', 'días') + (i.detalle ? ' · ' + esc(i.detalle) : '') + '</small></td>' +
          '<td>' + esc(i.responsable || '—') + '</td>' +
          '<td>' + (i.causa ? esc(nombreCausa(s, i.causa)) : '<span class="mn2-etq mn2-etq--nueva">falta</span>') + '</td>' +
          '<td>' + (cubre ? esc(cubre) : '<span class="mn2-etq mn2-etq--nueva">falta</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    if (mirar.length) {
      h += '<div class="mn2-tabla mn2-agenda"><table><thead><tr><th>Para mirar</th><th>Responsable</th><th>Cuándo</th></tr></thead><tbody>' + mirar.map(function (i) {
        return '<tr><td>' + linea(i.titulo) + '<small>' + esc(TIPO_PUNTO[i.tipo]) + '</small></td><td>' + esc(i.responsable || '—') + '</td><td>' +
          esc(i.tipo === 'SEMANA' ? f3(i.meta) : 'hace ' + plural(i.dias, 'día', 'días')) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    if (!s.abierta) h += '<p class="mn2-ayuda">Agenda cerrada: se abrió la reunión semanal siguiente. Sus causas cuentan en «Por qué no se cumple».</p>';
    return h;
  }
  function formPunto(id) {
    var s = st_.datos.semanal, i = s && s.items.filter(function (x) { return x.item_id === id; })[0];
    if (!i) return;
    var personas = '<option value="">— Sigue el mismo —</option>' + (st_.datos.personas || []).map(function (p) { return '<option value="' + esc(p.email) + '">' + esc(p.nombre) + '</option>'; }).join('');
    U.formulario({
      titulo: i.titulo, boton: 'Guardar', subtitulo: U.badge(TIPO_PUNTO[i.tipo] + ' · ' + plural(i.dias, 'día', 'días'), 'peligro'),
      campos: U.campo('Por qué no se cumplió', '<select class="sx2-select" name="causa" required><option value="">Elige una causa</option>' + s.causas.map(function (c) {
          return '<option value="' + esc(c.clave) + '"' + (c.clave === i.causa ? ' selected' : '') + '>' + esc(c.nombre) + '</option>';
        }).join('') + '</select>') +
        U.campo('Cómo se cubre', '<textarea class="sx2-input" name="como_se_cubre" rows="2" maxlength="600" placeholder="Ej.: entra un practicante; lo apoya Contabilidad">' + esc(i.como_se_cubre) + '</textarea>') +
        U.campo('Nueva fecha', '<input class="sx2-input" type="date" name="nueva_fecha" value="' + esc(i.nueva_fecha) + '">', 'Si se vuelve a vencer, aparece en la próxima semanal como compromiso.') +
        U.campo('Otro responsable', '<select class="sx2-select" name="nuevo_responsable">' + personas + '</select>'),
      enviar: function (x) {
        if (!x.como_se_cubre && !x.nueva_fecha) return Promise.resolve({ ok: false, message: 'Di cómo se cubre o pon una nueva fecha.' });
        var datos = { item_id: i.item_id, causa: x.causa, como_se_cubre: x.como_se_cubre || '', nueva_fecha: x.nueva_fecha || '' };
        if (x.nuevo_responsable) datos.nuevo_responsable = x.nuevo_responsable;
        return api('guardarPuntoSemanalMinuta', datos);
      },
      aviso: 'Guardado.', listo: function () { cargar(true); }
    });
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
    var S = d.secciones || {};
    if ((S.ficha || []).length) {
      html += '<div class="mn2-ficha">' + S.ficha.map(function (x) { return '<div class="mn2-ficha__f"><span>' + esc(x.k) + '</span><b>' + linea(x.v) + '</b></div>'; }).join('') + '</div>';
    }
    // Índice: los temas tratados, numerados como en el desarrollo.
    var todos = [];
    ses.forEach(function (s) { (d.temas || []).forEach(function (t) { if (t.sesion_id === s.sesion_id) todos.push(t); }); });
    if (todos.length > 1) {
      html += '<div class="mn2-indice"><span class="mn2-indice__k">Temas tratados</span><ol>' +
        todos.map(function (t) { return '<li><a href="#mn2-t-' + esc(t.tema_id) + '" class="js-mn2-ir">' + esc(t.titulo) + '</a></li>'; }).join('') + '</ol></div>';
    }

    // Desarrollo
    html += '<div class="mn2-h2"><h2>Desarrollo por tema</h2><span>' + plural(todos.length, 'tema', 'temas') + (ses.length > 1 ? ' · ' + plural(ses.length, 'sesión', 'sesiones') : '') + '</span></div>';
    var n = 0;
    ses.forEach(function (s, k) {
      var temas = (d.temas || []).filter(function (t) { return t.sesion_id === s.sesion_id; });
      if (ses.length > 1 || !temas.length) html += '<div class="mn2-sep' + (k ? ' mn2-sep--seg' : '') + '">' + esc((s.titulo || (k ? 'Seguimiento' : 'Reunión')) + ' · ' + fLarga(s.fecha)) + '</div>';
      if (!temas.length) html += '<div class="mn2-vacio-doc">Sin temas anotados en esta sesión.</div>';
      temas.forEach(function (t) {
        n++;
        html += '<div class="mn2-tema' + (k ? ' mn2-tema--seg' : '') + '" id="mn2-t-' + esc(t.tema_id) + '"><div class="mn2-tema__cab"><span class="mn2-tema__n">' + n + '</span><h3>' + esc(t.titulo) + '</h3>' +
          (puede() ? '<span class="mn2-tema__editar js-no-pdf js-mn2-tema" data-id="' + esc(t.tema_id) + '" role="button" tabindex="0">Editar</span>' : '') + '</div>' +
          (t.intro ? '<p class="mn2-tema__intro">' + linea(t.intro) + '</p>' : '') + '<div class="mn2-tema__cuerpo">' + rico(t.cuerpo) + '</div></div>';
      });
    });
    if (S.cierre) html += '<div class="mn2-cierre"><div class="mn2-cierre__cab"><span class="mn2-cierre__k">Cierre</span>' + (puede() ? '<span class="mn2-tema__editar js-no-pdf js-mn2-secciones" role="button" tabindex="0">Editar</span>' : '') + '</div>' + rico(S.cierre) + '</div>';

    if (d.semanal) html += agendaSemanal(d.semanal);

    // Acuerdos (checklist)
    html += '<div class="mn2-h2"><h2>Acuerdos y responsables</h2><span>Con tarea en Mi trabajo se marca solo; sin cuenta, se marca a mano</span></div>';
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

    html += seccionesFinales(S);
    html += '<div class="mn2-pie"><span>' + esc(d.correlativo + ' · ' + d.titulo) + '</span><span>Generado por SIGSO · ' + esc(f3(hoy) + ' ' + hoy.slice(0, 4)) + '</span></div>';
    return '<div class="mn2-doc sx2-entra" style="--i:2">' + html + '</div>';
  }

  // Fechas mencionadas, pendientes, dudas abiertas y avance respecto de la
  // reunión anterior (secciones del formato «como el Word»).
  function tonoAvance(estado) {
    var e = String(estado || '').toLowerCase();
    if (/^(se hizo|se cumpli|cumplid|hecho|listo)/.test(e)) return 'ok';
    if (/^(parcial|sigue|en curso|avanz)/.test(e)) return 'wa';
    if (/^(no se trat|no se mencion|pendiente|no se hizo)/.test(e)) return 'mu';
    return 'nv';
  }
  function seccionesFinales(S) {
    var h = '', fechas = S.fechas || [], pend = S.pendientes || [], dudas = S.dudas || [], av = S.avance || {};
    var editar = puede() ? '<span class="mn2-tema__editar js-no-pdf js-mn2-secciones" role="button" tabindex="0">Editar</span>' : '';
    if (fechas.length || pend.length || dudas.length) {
      h += '<div class="mn2-h2"><h2>Fechas, pendientes y dudas abiertas</h2>' + editar + '</div>';
      if (fechas.length) {
        h += '<div class="mn2-bloque"><h3 class="mn2-bloque__t">' + U.ico('calendario', 16) + 'Fechas mencionadas</h3><ol class="mn2-linea">' +
          fechas.map(function (x) { return '<li><span class="mn2-linea__f">' + linea(x.cuando) + '</span><span class="mn2-linea__q">' + linea(x.que) + '</span></li>'; }).join('') + '</ol></div>';
      }
      if (pend.length || dudas.length) {
        h += '<div class="mn2-dos">';
        if (pend.length) {
          h += '<div class="mn2-bloque"><h3 class="mn2-bloque__t">' + U.ico('check', 16) + 'Pendientes <small>' + pend.filter(function (p) { return p.hecho; }).length + '/' + pend.length + '</small></h3><ul class="mn2-pend">' +
            pend.map(function (p) { return '<li class="' + (p.hecho ? 'mn2-pend--hecho' : '') + '"><span class="mn2-check">' + CHECK + '</span><span>' + linea(p.texto) + '</span></li>'; }).join('') + '</ul></div>';
        }
        if (dudas.length) {
          h += '<div class="mn2-bloque mn2-bloque--duda"><h3 class="mn2-bloque__t">' + U.ico('info', 16) + 'Dudas abiertas</h3><ul class="mn2-dudas">' +
            dudas.map(function (x) { return '<li>' + linea(x) + '</li>'; }).join('') + '</ul></div>';
        }
        h += '</div>';
      }
    }
    if ((av.filas || []).length) {
      h += '<div class="mn2-h2"><h2>' + esc(av.titulo || 'Avance respecto de la reunión anterior') + '</h2>' + (fechas.length || pend.length || dudas.length ? '' : editar) + '</div>' +
        (av.intro ? '<p class="mn2-av__intro">' + linea(av.intro) + '</p>' : '') +
        '<div class="mn2-av">' + av.filas.map(function (x) {
          return '<div class="mn2-av__f mn2-av--' + tonoAvance(x.estado) + '"><span class="mn2-av__a">' + linea(x.acuerdo) + '</span><span class="mn2-av__e">' + linea(x.estado) + '</span></div>';
        }).join('') + '</div>';
    }
    return h;
  }

  function pintarMinuta(silencioso) {
    var d = st_.datos;
    var acc = U.boton({ texto: host_.textoVolver, icono: 'izquierda', variante: 'fantasma', clase: 'js-mn2-volver' }) +
      U.boton({ texto: 'Descargar PDF', icono: 'descargar', variante: 'primario', clase: 'js-mn2-pdf' });
    var inc = host_.incrustada;
    var barra = puede() ? '<div class="mn2-barra sx2-entra js-no-pdf" style="--i:1">' +
      (inc ? U.boton({ texto: 'Descargar PDF', icono: 'descargar', sm: true, clase: 'js-mn2-pdf' })
        : U.boton({ texto: 'Agregar compromiso', icono: 'nueva', variante: 'primario', sm: true, clase: 'js-mn2-comp-nuevo' })) +
      U.boton({ texto: 'Agregar tema', icono: 'comentario', sm: true, clase: 'js-mn2-tema-nuevo' }) +
      U.boton({ texto: 'Nueva sesión o seguimiento', icono: 'calendario', sm: true, clase: 'js-mn2-sesion' }) +
      U.boton({ texto: 'Fechas, pendientes y más', icono: 'tareas', sm: true, clase: 'js-mn2-secciones' }) +
      U.boton({ texto: inc ? 'Datos de las notas' : 'Datos de la minuta', icono: 'editar', sm: true, clase: 'js-mn2-datos' }) +
      (d.derivacion ? '' : U.boton({ texto: 'Derivación a comercial', icono: 'derivar', sm: true, clase: 'js-mn2-dv-crear' })) +
      '<span class="mn2-espacio"></span>' + U.boton({ texto: 'Eliminar', icono: 'basura', variante: 'fantasma', sm: true, clase: 'js-mn2-eliminar' }) + '</div>' : '';
    var conPend = (d.sin_cuenta || []).filter(function (s) { return s.sugerido; });
    var aviso = !inc && puede() && d.sin_cuenta && d.sin_cuenta.length ?'<div class="mn2-aviso sx2-entra js-no-pdf" style="--i:1">' + U.ico('persona', 18) +
      '<p><strong>' + plural(d.sin_cuenta.length, 'persona sin cuenta', 'personas sin cuenta') + '</strong> (' + esc(d.sin_cuenta.map(function (s) { return s.nombre; }).join(', ')) + '): sus compromisos se marcan a mano.' +
        (conPend.length ? ' SIGSO reconoce a ' + plural(conPend.length, 'una', 'varias').replace(/^\d+ /, '') + ': conéctalas y sus compromisos pasan a ser tareas en su Mi trabajo.' : '') + '</p>' +
      U.boton({ texto: 'Conectar personas', icono: 'equipo', sm: true, clase: 'js-mn2-conectar' }) + '</div>' : '';
    pagina(cabecera(acc, d.correlativo + ' · actualizada ' + f3((d.actualizado_en || '').slice(0, 10))) + barra + aviso +
      (host_.extra ? host_.extra(d) : '') + (d.derivacion ? tarjetaDeriv(d) : '') + documento(d), silencioso);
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

  // Las secciones se escriben una por línea; las de dos columnas con « | ».
  function dosCol(lista, a, b) { return (lista || []).map(function (x) { return x[a] + ' | ' + x[b]; }).join('\n'); }
  function leerDosCol(txt, a, b) {
    return String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var i = l.indexOf('|'), o = {};
      o[a] = (i === -1 ? l : l.slice(0, i)).trim(); o[b] = (i === -1 ? '' : l.slice(i + 1)).trim();
      return o;
    });
  }
  function formSecciones() {
    var S = st_.datos.secciones || {}, av = S.avance || {};
    var area = function (n, v, filas, ph) { return '<textarea class="sx2-input" name="' + n + '" rows="' + filas + '" placeholder="' + esc(ph) + '">' + esc(v) + '</textarea>'; };
    U.formulario({
      titulo: 'Fechas, pendientes y más', boton: 'Guardar', ancho: true,
      campos: '<p class="mn2-ayuda">Una entrada por línea. En las de dos columnas, separa con « | ». Lo que quede vacío no se muestra en la minuta.</p>' +
        U.campo('Datos de la reunión', area('ficha', dosCol(S.ficha, 'k', 'v'), 4, 'Reunión | «Reuniones semanales», Google Meet\nAntecedente | Reunión del 07-12-2026'), 'Se muestran como ficha bajo el resumen.') +
        U.campo('Fechas mencionadas', area('fechas', dosCol(S.fechas, 'cuando', 'que'), 6, '16-12-2026 | Parte la migración de los clientes a GDE')) +
        U.campo('Pendientes', area('pendientes', (S.pendientes || []).map(function (p) { return (p.hecho ? '[x] ' : '') + p.texto; }).join('\n'), 5, 'Confirmar la hora de la reunión (Luis)'), 'Empieza la línea con «[x] » para marcarlo como hecho.') +
        U.campo('Dudas abiertas', area('dudas', (S.dudas || []).join('\n'), 4, 'Si se contrata a una persona fija…')) +
        U.campo('Título del avance', '<input class="sx2-input" name="av_titulo" maxlength="160" value="' + esc(av.titulo || '') + '" placeholder="Avance respecto de la reunión del 07-12">') +
        U.campo('Introducción del avance', '<input class="sx2-input" name="av_intro" maxlength="600" value="' + esc(av.intro || '') + '">') +
        U.campo('Avance: acuerdo anterior | estado', area('av_filas', dosCol(av.filas, 'acuerdo', 'estado'), 5, 'Reunión semanal a las 12:00 | Se hizo, por Meet'), 'El estado se colorea solo: «Se hizo…» verde, «Parcial…» o «Sigue…» ámbar, «No se trató…» gris.') +
        U.campo('Cierre de la reunión', area('cierre', S.cierre || '', 3, 'La reunión terminó a las 13:03…')),
      enviar: function (x) {
        return api('guardarMinuta', { minuta_id: st_.datos.minuta_id, secciones: {
          ficha: leerDosCol(x.ficha, 'k', 'v'), fechas: leerDosCol(x.fechas, 'cuando', 'que'),
          pendientes: String(x.pendientes || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { var h = /^\[x\]\s*/i.test(l); return { texto: l.replace(/^\[[x ]?\]\s*/i, ''), hecho: h }; }),
          dudas: String(x.dudas || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean),
          avance: { titulo: x.av_titulo, intro: x.av_intro, filas: leerDosCol(x.av_filas, 'acuerdo', 'estado') },
          cierre: x.cierre || ''
        } });
      },
      aviso: 'Guardado.', listo: function () { cargar(true); }
    });
  }

  // E3-c: cómo está este acuerdo en Cumplimiento ({codigo,estado} si ya se mide; {medible} si no).
  function medicion(id) {
    var m = st_.datos && st_.datos.medicion;
    return (m && id && m.compromisos[id]) || null;
  }
  function campoMedir(c) {
    var m = st_.datos && st_.datos.medicion;
    if (!m) return '';
    var med = medicion(c.compromiso_id);
    if (med && med.codigo) return '<p class="mn2-ayuda">' + U.ico('diana', 13) + ' Se mide en Cumplimiento como <b>' + esc(med.codigo) + '</b>: se cierra allá y la minuta se marca sola.</p>';
    if (!m.puede) return '';
    var nota = c.compromiso_id && med && !med.medible ? ' <small>(su responsable aún no está en el módulo de Cumplimiento)</small>' : ' <small>(solo si el responsable está en el módulo de Cumplimiento)</small>';
    return '<label class="mn2-check-campo"><input type="checkbox" name="medir" value="1"> Se mide en Cumplimiento' + nota + '</label>';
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
        U.campo('Tema o área', '<input class="sx2-input" name="tema" maxlength="60" value="' + esc(c.tema || '') + '" placeholder="Ej.: GDE, Plataformas, Imagen">') +
        U.campo('Plazo en palabras', '<input class="sx2-input" name="plazo_texto" maxlength="60" value="' + esc(c.plazo_texto || '') + '" placeholder="Ej.: Esta semana, Antes de feriados, Por definir">') +
        (ses.length > 1 ? U.campo('Sesión', '<select class="sx2-select" name="sesion_id">' + opcionesSesion(c.sesion_id || ses[ses.length - 1].sesion_id) + '</select>') : '') +
        U.campo('Nota', '<input class="sx2-input" name="nota" maxlength="600" value="' + esc(c.nota || '') + '" placeholder="Opcional">') +
        (conTarea ? '' : '<label class="mn2-check-campo"><input type="checkbox" name="en_curso" value="1"' + (c.en_curso ? ' checked' : '') + '> Ya está en curso</label>') +
        campoMedir(c) +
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
        var datos = { minuta_id: d.minuta_id, compromiso_id: c.compromiso_id || '', texto: x.texto, responsables: lista, plazo_texto: x.plazo_texto, nota: x.nota, tema: x.tema || '', en_curso: !!x.en_curso };
        if (!conTarea) datos.fecha_limite = x.fecha_limite || '';
        if (x.sesion_id) datos.sesion_id = x.sesion_id;
        var guardado = api('guardarCompromisoMinuta', datos);
        if (!x.medir) return guardado;
        // E3-c: guardado el acuerdo, entra a Cumplimiento enlazado. Si no se puede, el acuerdo queda guardado igual.
        return guardado.then(function (r) {
          if (!r || !r.ok || !r.data || !r.data.compromiso_id) return r;
          return api('cmpMedirCompromisoMinuta', { compromiso_id: r.data.compromiso_id }).then(function (m) {
            r.data.aviso = (m && m.ok && m.data) ? 'Guardado y se mide en Cumplimiento como ' + m.data.codigo + '.' : 'Guardado, pero no entró a Cumplimiento: ' + ((m && m.message) || 'inténtalo de nuevo.');
            return r;
          });
        });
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

  // --- derivación a comercial (backend minutasDerivacion.js) -------------------------------
  // No hay módulo comercial: lo que se lleva comercial de un capítulo se llena
  // aquí y se DESCARGA en Word editable (o PDF) para enviarlo. SIGSO es el
  // registro fiel: las correcciones de contenido se hacen aquí y se vuelve a
  // descargar (la versión sube sola si el contenido cambió).
  var INTERES = { alto: 'Alto', medio: 'Medio', bajo: 'Bajo' };
  function siNo(v) { return v === 'si' ? 'Sí' : v === 'no' ? 'No' : ''; }
  function etiAutoriza(v) { return v === 'si' ? 'Sí' : v === 'no' ? 'No' : v === 'consultar' ? 'Consultar antes' : ''; }
  function fHora(iso) {
    if (!iso) return '';
    var x = new Date(iso);
    return x.getDate() + ' ' + MES3[x.getMonth()] + ', ' + String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0');
  }
  function nombrePor(email) {
    var d = st_.datos || {};
    var p = (d.participantes || []).concat(d.personas || []).filter(function (x) { return x.email && x.email === email; })[0];
    return p ? p.nombre : String(email || '').split('@')[0];
  }
  function tonoResultado(e) { return e === 'ganada' ? 'ok' : e === 'abierta' ? 'info' : e ? 'neutro' : 'alerta'; }

  function tarjetaDeriv(d) {
    var dv = d.derivacion, x = dv.datos, inv = x.invitado, ult = dv.envios[0];
    var ops = dv.lineas.filter(function (l) { return x.oportunidades[l] && (x.oportunidades[l].interes || x.oportunidades[l].nota); });
    var autorizan = x.contactos.filter(function (c) { return c.autoriza === 'si'; }).length;
    var ver = ult ? U.badge('Versión ' + dv.version, 'info') + '<span class="mn2-dv__ult">Descargada ' + esc(fHora(ult.fecha)) + ' por ' + esc(corto(nombrePor(ult.por))) + '</span>'
      : U.badge('Sin descargar todavía', 'neutro');
    if (dv.cambios_sin_descargar) ver += U.badge('Cambios sin descargar: la próxima es la versión ' + (dv.version + 1), 'alerta');
    var celda = function (k, v, sub) { return '<div class="mn2-dv__c"><span>' + esc(k) + '</span><b>' + v + '</b>' + (sub ? '<i>' + sub + '</i>' : '') + '</div>'; };
    var res = x.resultado;
    var acc = (dv.puede_editar ? U.boton({ texto: 'Llenar o corregir', icono: 'editar', sm: true, clase: 'js-mn2-dv-editar' }) +
        U.boton({ texto: 'Anotar resultado', icono: 'check', sm: true, clase: 'js-mn2-dv-resultado' }) : '') +
      '<span class="mn2-espacio"></span>' +
      U.boton({ texto: 'PDF', icono: 'descargar', sm: true, clase: 'js-mn2-dv-pdf' }) +
      U.boton({ texto: 'Descargar Word', icono: 'descargar', variante: 'primario', sm: true, clase: 'js-mn2-dv-word' });
    var hist = dv.envios.length > 1 ? '<details class="mn2-dv__hist"><summary>' + plural(dv.envios.length, 'descarga', 'descargas') + '</summary><ul>' +
      dv.envios.map(function (e) { return '<li>' + esc(fHora(e.fecha)) + ' · versión ' + e.version + ' · ' + (e.formato === 'pdf' ? 'PDF' : 'Word') + ' · ' + esc(nombrePor(e.por)) + '</li>'; }).join('') + '</ul></details>' : '';
    return '<section class="mn2-dv sx2-entra js-no-pdf" style="--i:1">' +
      '<div class="mn2-dv__cab"><span class="mn2-dv__ic">' + U.ico('derivar', 20) + '</span><div class="mn2-dv__tit"><h2>Derivación a comercial</h2>' +
        '<p>Lo que se lleva comercial de este capítulo. Se descarga en Word para editarla y enviarla al equipo comercial; si algo del contenido está mal, corrígelo aquí y vuelve a descargar.</p></div>' +
        '<div class="mn2-dv__ver">' + ver + '</div></div>' +
      '<div class="mn2-dv__datos">' +
        celda('Invitado', esc(inv.nombre || '—'), esc([inv.cargo, inv.empresa].filter(Boolean).join(' · ') || (inv.telefono || inv.correo ? '' : 'Falta teléfono o correo'))) +
        celda('Acuerdos', String(x.acuerdos.length), x.acuerdos.length ? esc(x.acuerdos[0].que) : 'Ninguno anotado') +
        celda('Contactos que nombró', String(x.contactos.length), x.contactos.length ? autorizan + ' se pueden contactar' : 'Ninguno anotado') +
        celda('Oportunidades', String(ops.length), ops.length ? esc(ops.map(function (l) { var o = x.oportunidades[l]; return l + (o.interes ? ' (' + INTERES[o.interes].toLowerCase() + ')' : ''); }).join(', ')) : 'Ninguna anotada') +
        '<div class="mn2-dv__c"><span>Resultado</span>' + U.badge(dv.estados[res.estado] || 'Sin resultado todavía', tonoResultado(res.estado)) +
          '<i>' + esc([res.contactado ? 'Contactado: ' + siNo(res.contactado).toLowerCase() : '', res.reunion ? 'reunión: ' + siNo(res.reunion).toLowerCase() : ''].filter(Boolean).join(' · ') || 'Lo informa comercial en los seguimientos') + '</i></div>' +
      '</div>' +
      '<div class="mn2-dv__acc">' + acc + '</div>' + hist + '</section>';
  }

  // La misma hoja que el Word, en HTML, para el PDF (SigsoReportes).
  function docDeriv(d, version, preparado) {
    var dv = d.derivacion, x = dv.datos, i = x.invitado, r = x.resultado, hoy = d.hoy;
    var entrevistador = (d.participantes || []).filter(function (p) { return /entrevistador/i.test(p.cargo || ''); })[0];
    var tabla = function (cab, filas) {
      return '<table><thead><tr>' + cab.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        filas.map(function (f) { return '<tr>' + f.map(function (c) { return '<td>' + esc(c || '').replace(/\n/g, '<br>') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    };
    var clave = function (filas) { return '<table class="mn2-dvdoc__clave"><tbody>' + filas.map(function (f) { return '<tr><th>' + esc(f[0]) + '</th><td>' + esc(f[1] || '') + '</td></tr>'; }).join('') + '</tbody></table>'; };
    var vacio = function (t) { return '<p class="mn2-dvdoc__tenue">' + esc(t) + '</p>'; };
    var ops = dv.lineas.filter(function (l) { return x.oportunidades[l].interes || x.oportunidades[l].nota; });
    var h = '<div class="mn2-dvdoc__eti">Derivación a comercial · ' + esc(d.correlativo) + '</div>' +
      '<h1>' + esc(i.nombre + (i.empresa ? ' — ' + i.empresa : '')) + '</h1>' +
      '<p class="mn2-dvdoc__tenue">' + esc([d.titulo, d.fecha ? 'grabado el ' + fLarga(d.fecha).toLowerCase() : '', entrevistador ? 'entrevistador: ' + entrevistador.nombre : ''].filter(Boolean).join(' · ')) + '</p>' +
      '<h2>Datos del invitado</h2>' + clave([['Nombre', i.nombre], ['Cargo', i.cargo], ['Empresa', i.empresa], ['Rubro', i.rubro], ['Teléfono', i.telefono], ['Correo', i.correo], ['Cómo prefiere que lo contacten', i.preferencia]]) +
      '<h2>Acuerdos</h2>' + (x.acuerdos.length ? tabla(['N.º', 'Qué se acordó', 'Con quién', 'Para cuándo'], x.acuerdos.map(function (a, k) { return [String(k + 1), a.que, a.con_quien, a.para_cuando]; })) : vacio('Sin acuerdos anotados.')) +
      '<h2>Contactos que nombró</h2>' + (x.contactos.length ? tabla(['Nombre', 'Empresa y cargo', 'Teléfono / correo', 'Relación con el invitado', '¿Se puede contactar?'],
        x.contactos.map(function (c) { return [c.nombre, [c.empresa, c.cargo].filter(Boolean).join('\n'), [c.telefono, c.correo].filter(Boolean).join('\n'), c.relacion, etiAutoriza(c.autoriza)]; })) : vacio('No nombró contactos.')) +
      '<h2>Oportunidades</h2>' + (ops.length ? tabla(['Línea', 'Interés', 'Qué se habló'], ops.map(function (l) { var o = x.oportunidades[l]; return [l, INTERES[o.interes] || '', o.nota]; })) : vacio('Sin oportunidades anotadas.')) +
      '<h2>Próximo paso sugerido</h2><p>' + esc((x.proximo_paso.texto || 'Por definir con comercial.') + (x.proximo_paso.fecha ? ' (' + fLarga(x.proximo_paso.fecha).toLowerCase() + ')' : '')) + '</p>' +
      (x.observaciones ? '<h2>Observaciones del entrevistador</h2><p>' + esc(x.observaciones).replace(/\n/g, '<br>') + '</p>' : '') +
      '<h2>Resultado</h2>' + vacio('Lo completa comercial y se informa a producción en los seguimientos.') +
      clave([['¿Se contactó al invitado?', siNo(r.contactado)], ['¿Hubo reunión o visita?', siNo(r.reunion)], ['Estado de la oportunidad', dv.estados[r.estado] || ''], ['Comentarios', r.nota]]) +
      '<p class="mn2-dvdoc__firma">Preparado por <b>' + esc(x.preparado_por || preparado || '—') + '</b> · descargado de SIGSO el ' + esc(fLarga(hoy).toLowerCase()) + ' · versión ' + version + '</p>';
    return '<div class="mn2-dvdoc">' + h + '</div>';
  }

  // Filas que se agregan y quitan dentro del formulario.
  function filaAcuerdo(a) {
    a = a || {};
    return '<div class="mn2-dvf__fila mn2-dvf__fila--acuerdo js-dvf-fila" data-tipo="acuerdo">' +
      '<input class="sx2-input" data-k="que" maxlength="600" placeholder="Qué se acordó" value="' + esc(a.que || '') + '">' +
      '<input class="sx2-input" data-k="con_quien" maxlength="160" placeholder="Con quién" value="' + esc(a.con_quien || '') + '">' +
      '<input class="sx2-input" data-k="para_cuando" maxlength="80" placeholder="Para cuándo" value="' + esc(a.para_cuando || '') + '">' +
      '<button type="button" class="mn2-dvf__quitar js-dvf-quitar" title="Quitar">' + U.ico('equis', 14) + '</button></div>';
  }
  function filaContacto(c) {
    c = c || {};
    var aut = '<select class="sx2-select" data-k="autoriza"><option value="">¿Se puede contactar?</option>' + [['si', 'Sí, autoriza'], ['no', 'No'], ['consultar', 'Consultar antes']].map(function (o) {
      return '<option value="' + o[0] + '"' + (c.autoriza === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    var inp = function (k, ph, tope) { return '<input class="sx2-input" data-k="' + k + '" maxlength="' + tope + '" placeholder="' + ph + '" value="' + esc(c[k] || '') + '">'; };
    return '<div class="mn2-dvf__fila mn2-dvf__fila--contacto js-dvf-fila" data-tipo="contacto">' +
      inp('nombre', 'Nombre', 120) + inp('empresa', 'Empresa', 160) + inp('cargo', 'Cargo', 120) + inp('telefono', 'Teléfono', 60) + inp('correo', 'Correo', 160) +
      inp('relacion', 'Relación con el invitado', 200) + aut +
      '<button type="button" class="mn2-dvf__quitar js-dvf-quitar" title="Quitar">' + U.ico('equis', 14) + '</button></div>';
  }
  function leerFilas(form, tipo) {
    return Array.prototype.map.call(form.querySelectorAll('.js-dvf-fila[data-tipo="' + tipo + '"]'), function (f) {
      var o = {};
      Array.prototype.forEach.call(f.querySelectorAll('[data-k]'), function (el) { o[el.getAttribute('data-k')] = String(el.value || '').trim(); });
      return o;
    });
  }

  function formDerivacion() {
    var d = st_.datos, dv = d.derivacion, x = dv.datos, i = x.invitado;
    var inp = function (n, v, ph, tope, req) { return '<input class="sx2-input" name="' + n + '" maxlength="' + (tope || 160) + '"' + (req ? ' required' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' value="' + esc(v || '') + '">'; };
    var ops = dv.lineas.map(function (l, k) {
      var o = x.oportunidades[l] || {};
      return '<span class="mn2-dvf__linea">' + esc(l) + '</span><select class="sx2-select" name="oi' + k + '"><option value="">Sin interés anotado</option>' +
        ['alto', 'medio', 'bajo'].map(function (v) { return '<option value="' + v + '"' + (o.interes === v ? ' selected' : '') + '>Interés ' + v + '</option>'; }).join('') + '</select>' +
        '<input class="sx2-input" name="on' + k + '" maxlength="600" placeholder="Qué se habló" value="' + esc(o.nota || '') + '">';
    }).join('');
    U.formulario({
      titulo: 'Derivación a comercial', subtitulo: esc(i.nombre || d.titulo), boton: 'Guardar', ancho: true,
      campos: '<p class="mn2-ayuda">Se llena durante o justo después de la entrevista. Lo que se guarda aquí es lo que sale en el Word para el equipo comercial.</p>' +
        '<h4 class="mn2-form-sub">Datos del invitado</h4><div class="mn2-dvf__dos">' +
          U.campo('Nombre', inp('i_nombre', i.nombre, '', 120, true)) + U.campo('Cargo', inp('i_cargo', i.cargo, '', 120)) +
          U.campo('Empresa', inp('i_empresa', i.empresa, '', 160)) + U.campo('Rubro', inp('i_rubro', i.rubro, 'Ej.: construcción, agrícola', 120)) +
          U.campo('Teléfono', inp('i_telefono', i.telefono, '+56 9 …', 60)) + U.campo('Correo', inp('i_correo', i.correo, '', 160)) + '</div>' +
          U.campo('Cómo prefiere que lo contacten', inp('i_preferencia', i.preferencia, 'Ej.: WhatsApp, en la tarde', 200)) +
        '<h4 class="mn2-form-sub">Acuerdos</h4><div class="js-dvf-lista" data-tipo="acuerdo">' + (x.acuerdos.length ? x.acuerdos : [{}]).map(filaAcuerdo).join('') + '</div>' +
          U.boton({ texto: 'Agregar acuerdo', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-dvf-mas', datos: { tipo: 'acuerdo' } }) +
        '<h4 class="mn2-form-sub">Contactos que nombró</h4><div class="js-dvf-lista" data-tipo="contacto">' + (x.contactos.length ? x.contactos : [{}]).map(filaContacto).join('') + '</div>' +
          U.boton({ texto: 'Agregar contacto', icono: 'nueva', sm: true, variante: 'fantasma', clase: 'js-dvf-mas', datos: { tipo: 'contacto' } }) +
        '<h4 class="mn2-form-sub">Oportunidades</h4><div class="mn2-dvf__ops">' + ops + '</div>' +
        '<h4 class="mn2-form-sub">Próximo paso sugerido</h4><div class="mn2-dvf__paso">' +
          U.campo('Qué', inp('pp_texto', x.proximo_paso.texto, 'Visita, reunión o llamada', 600)) +
          U.campo('Fecha', '<input class="sx2-input" type="date" name="pp_fecha" value="' + esc(x.proximo_paso.fecha || '') + '">') + '</div>' +
        U.campo('Observaciones del entrevistador', '<textarea class="sx2-input" name="observaciones" rows="3" maxlength="3000">' + esc(x.observaciones || '') + '</textarea>') +
        U.campo('Preparado por', inp('preparado_por', x.preparado_por, 'Nombre de quien la prepara', 120)),
      alMontar: function (form) {
        form.addEventListener('click', function (ev) {
          var b = ev.target.closest('.js-dvf-mas');
          if (b) {
            var tipo = b.getAttribute('data-tipo');
            var lista = form.querySelector('.js-dvf-lista[data-tipo="' + tipo + '"]');
            lista.insertAdjacentHTML('beforeend', tipo === 'acuerdo' ? filaAcuerdo() : filaContacto());
            var nueva = lista.lastElementChild.querySelector('input');
            if (nueva) nueva.focus();
            return;
          }
          var q = ev.target.closest('.js-dvf-quitar');
          if (q) q.closest('.js-dvf-fila').remove();
        });
      },
      enviar: function (v, form) {
        if (!v.i_nombre) return Promise.resolve({ ok: false, message: 'Escribe el nombre del invitado.' });
        var oportunidades = {};
        dv.lineas.forEach(function (l, k) { oportunidades[l] = { interes: v['oi' + k] || '', nota: v['on' + k] || '' }; });
        return api('guardarDerivacionMinuta', { minuta_id: d.minuta_id, datos: {
          invitado: { nombre: v.i_nombre, cargo: v.i_cargo, empresa: v.i_empresa, rubro: v.i_rubro, telefono: v.i_telefono, correo: v.i_correo, preferencia: v.i_preferencia },
          acuerdos: leerFilas(form, 'acuerdo'), contactos: leerFilas(form, 'contacto'), oportunidades: oportunidades,
          proximo_paso: { texto: v.pp_texto, fecha: v.pp_fecha }, observaciones: v.observaciones, preparado_por: v.preparado_por
        } });
      },
      aviso: 'Derivación guardada.', listo: function () { cargar(true); }
    });
  }

  function formResultado() {
    var d = st_.datos, dv = d.derivacion, r = dv.datos.resultado;
    var sel = function (n, v, ops) { return '<select class="sx2-select" name="' + n + '"><option value="">Sin respuesta todavía</option>' + ops.map(function (o) { return '<option value="' + o[0] + '"' + (v === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
    U.formulario({
      titulo: 'Resultado de la derivación', subtitulo: esc(dv.datos.invitado.nombre), boton: 'Guardar',
      campos: '<p class="mn2-ayuda">Lo que informa comercial en los seguimientos (G+14, G+30 y G+60). Queda en SIGSO y sale en la próxima descarga.</p>' +
        U.campo('¿Se contactó al invitado?', sel('contactado', r.contactado, [['si', 'Sí'], ['no', 'No']])) +
        U.campo('¿Hubo reunión o visita?', sel('reunion', r.reunion, [['si', 'Sí'], ['no', 'No']])) +
        U.campo('Estado de la oportunidad', sel('estado', r.estado, Object.keys(dv.estados).map(function (k) { return [k, dv.estados[k]]; }))) +
        U.campo('Comentarios', '<textarea class="sx2-input" name="nota" rows="3" maxlength="1500">' + esc(r.nota || '') + '</textarea>'),
      enviar: function (v) { return api('guardarDerivacionMinuta', { minuta_id: d.minuta_id, datos: { resultado: { contactado: v.contactado, reunion: v.reunion, estado: v.estado, nota: v.nota } } }); },
      aviso: 'Resultado guardado.', listo: function () { cargar(true); }
    });
  }

  function descargarDeriv(formato, b) {
    var d = st_.datos;
    if (b) b.disabled = true;
    api('descargarDerivacionMinuta', { minuta_id: d.minuta_id, formato: formato }).then(function (r) {
      if (!r || !r.ok) { if (b) b.disabled = false; PY.aviso((r && r.message) || 'No se pudo descargar.', 'error'); return; }
      var listo = function () { if (b) b.disabled = false; cargar(true); };
      if (formato === 'docx') {
        PY.descargarBase64(r.data.contenido_base64, r.data.nombre_archivo, r.data.mime);
        PY.aviso('Word versión ' + r.data.version + ' descargado: edítalo si hace falta y envíalo al equipo comercial.', 'exito');
        listo();
        return;
      }
      if (!window.SigsoReportes) { listo(); return; }
      // Directo en body: el motor del PDF copia los contenedores del elemento
      // (sus clases, no su estilo en línea) y la tarjeta no debe ir en la hoja.
      var caja = document.createElement('div');
      caja.style.cssText = 'position:absolute;left:-99999px;top:0;width:800px';
      caja.setAttribute('aria-hidden', 'true');
      caja.innerHTML = docDeriv(d, r.data.version, r.data.preparado);
      document.body.appendChild(caja);
      SigsoReportes.descargarPdf(caja.firstChild, { titulo: 'Derivación a comercial — ' + d.derivacion.datos.invitado.nombre, nombreArchivo: r.data.nombre_archivo.replace(/\.pdf$/, '') })
        .then(function () { caja.remove(); listo(); }, function () { caja.remove(); listo(); });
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
    var raiz = ev.target.closest && ev.target.closest('#calidad-v2, #podcast-mn2');
    if (!raiz || raiz.getAttribute('data-vista') !== VISTA) return;
    var t = ev.target, b;
    if (t.closest('.js-mn2-recargar')) { cargar(true); return; }
    if ((b = t.closest('.js-mn2-abrir'))) { st_.minuta = b.getAttribute('data-id'); window.scrollTo(0, 0); cargar(false); return; }
    if (t.closest('.js-mn2-volver')) { if (host_.volver) { host_.volver(); return; } st_.minuta = ''; st_.datos = null; cargar(false); return; }
    if (t.closest('.js-mn2-nueva')) { formMinuta(null); return; }
    if (t.closest('.js-mn2-semanal')) {
      U.confirmar({ titulo: 'Nueva reunión semanal', texto: 'SIGSO arma la agenda sola: lo atrasado (contra la fecha original), los compromisos que volvieron a vencer, lo que vence esta semana y lo dormido. Si hay una semanal anterior abierta, se cierra.', boton: 'Crear' }).then(function (si) {
        if (!si) return;
        PY.aviso('Armando la agenda…', 'info');
        api('crearMinutaSemanal', {}).then(function (r) {
          if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo crear.', 'error'); return; }
          PY.aviso('Reunión semanal ' + r.data.correlativo + ' creada con ' + plural(r.data.puntos, 'punto', 'puntos') + ' en la agenda.', 'exito');
          st_.minuta = r.data.minuta_id; cargar(false);
        });
      });
      return;
    }
    if ((b = t.closest('.js-mn2-punto'))) { formPunto(b.getAttribute('data-id')); return; }
    if (t.closest('.js-mn2-plantilla')) { formPlantilla(); return; }
    if (t.closest('.js-mn2-archivo')) { var inp = raiz.querySelector('.js-mn2-archivo-input'); if (inp) { inp.value = ''; inp.click(); } return; }
    if (!st_.datos) return;
    if ((b = t.closest('.js-mn2-pdf'))) {
      var doc = raiz.querySelector('.mn2-doc');
      if (doc && window.SigsoReportes) SigsoReportes.descargarPdf(doc, { boton: b, titulo: st_.datos.titulo, nombreArchivo: 'Minuta ' + st_.datos.correlativo + ' ' + st_.datos.titulo });
      return;
    }
    if (t.closest('.js-mn2-datos')) { formMinuta(st_.datos); return; }
    if ((b = t.closest('.js-mn2-dv-word'))) { descargarDeriv('docx', b); return; }
    if ((b = t.closest('.js-mn2-dv-pdf'))) { descargarDeriv('pdf', b); return; }
    if (t.closest('.js-mn2-dv-editar')) { formDerivacion(); return; }
    if (t.closest('.js-mn2-dv-resultado')) { formResultado(); return; }
    if (t.closest('.js-mn2-dv-crear')) {
      api('crearDerivacionMinuta', { minuta_id: st_.datos.minuta_id }).then(function (r) {
        if (!r || !r.ok) { PY.aviso((r && r.message) || 'No se pudo crear.', 'error'); return; }
        st_.datos.derivacion = r.data.derivacion;
        formDerivacion();
        cargar(true);
      });
      return;
    }
    if (t.closest('.js-mn2-sesion')) { formSesion(); return; }
    if (t.closest('.js-mn2-secciones')) { formSecciones(); return; }
    if ((b = t.closest('.js-mn2-ir'))) { ev.preventDefault(); var dest = document.getElementById(b.getAttribute('href').slice(1)); if (dest) dest.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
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
          if (host_.volver) { host_.volver(); return; }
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
    if (!el.closest || !el.closest('#calidad-v2[data-vista="' + VISTA + '"], #podcast-mn2[data-vista="' + VISTA + '"]')) return;
    if (el.classList.contains('js-mn2-comp') || el.classList.contains('js-mn2-punto') || el.classList.contains('js-mn2-tema') || el.classList.contains('js-mn2-secciones')) { ev.preventDefault(); el.click(); }
  });

  window.SigsoCalidadMinutasV2 = {
    mostrar: function () {
      // Volviendo desde otro módulo que tenía montada una minuta: Calidad parte de su lista.
      if (host_ !== HOST_CALIDAD) { host_ = HOST_CALIDAD; st_.minuta = ''; st_.datos = null; st_.lista = null; }
      cargar(C().ocupa(VISTA) && !!(st_.datos || st_.lista));
    },
    // Pinta una minuta dentro de `el` (otro módulo). `o` = { migas, titulo,
    // textoVolver, volver(), extra(datos) → html sobre la hoja }.
    montar: function (el, minutaId, o) {
      o = o || {};
      var caja = document.getElementById('podcast-mn2');
      if (!caja || caja.parentNode !== el) {
        if (caja) caja.remove();
        caja = document.createElement('div');
        caja.id = 'podcast-mn2';
        caja.className = 'sx2';
        el.appendChild(caja);
      }
      caja.setAttribute('data-vista', VISTA);
      host_ = {
        contenedor: function () { return document.body.contains(caja) ? caja : null; },
        ocupa: function () { return document.body.contains(caja) && caja.getAttribute('data-vista') === VISTA; },
        migas: o.migas || '', titulo: o.titulo || 'Minuta', textoVolver: o.textoVolver || 'Volver', volver: o.volver || null, extra: o.extra || null,
        // Incrustada (Podcast, 05-12): sin cabecera ni compromisos sueltos (los pasos son del módulo) ni aviso de Mi trabajo.
        incrustada: !!o.incrustada
      };
      st_.minuta = minutaId; st_.datos = null; st_.lista = null;
      window.scrollTo(0, 0);
      cargar(false);
    },
    recargar: function () { cargar(true); },
    vistas: [VISTA],
    // Para cargar una minuta armada fuera de SIGSO (p. ej. la de cierre 2026).
    importar: function (json) { return api('importarMinuta', json).then(function (r) { if (r && r.ok) { st_.minuta = r.data.minuta_id; cargar(false); } return r; }); }
  };
})();
