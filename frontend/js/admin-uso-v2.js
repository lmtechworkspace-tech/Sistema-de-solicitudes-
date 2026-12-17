/**
 * admin-uso-v2.js — Administración › Salud y reportes › Uso de SIGSO (U3, 17-12-2026; propuesta
 * «Uso de SIGSO y videos validados», documentacion/uso-y-videos/).
 *
 * Qué módulos se usan y quién entra, con lo que junta logica/usoModulos.js: módulo, día,
 * visitas y tiempo con la pantalla a la vista. Nunca lo que se escribe. Solo administrador.
 *  - Por módulo: cuántas personas lo usaron, visitas y tiempo; y los que nadie usó.
 *  - Por persona: último ingreso, días activos, los módulos que usa y su contador de videos.
 *  - Ficha de la persona (también en Personas y accesos › Uso): módulos por semana y su
 *    Biblioteca (qué videos abrió, vio y confirmó, y sus evaluaciones aprobadas).
 */
(function () {
  'use strict';

  var U = UIv2;
  var VISTA = 'USO';
  var datos_ = null, turno_ = 0, dias_ = 30, tab_ = 'modulos', q_ = '';

  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function esc(t) { return U.esc(t === undefined || t === null ? '' : t); }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function activa() { return window.SigsoAdmin && SigsoAdmin.vista && SigsoAdmin.vista() === VISTA; }
  function nombreModulo(id) {
    if (window.SigsoShell && SigsoShell.nombreModulo) return SigsoShell.nombreModulo(id);
    return String(id || '').replace(/_/g, ' ');
  }
  function tiempo(seg) {
    seg = Number(seg) || 0;
    if (seg < 60) return seg ? 'menos de 1 min' : '—';
    var min = Math.round(seg / 60);
    if (min < 60) return min + ' min';
    var h = Math.floor(min / 60), r = min % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  }
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function dia(f) {
    var m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Number(m[3]) + ' ' + MESES[Number(m[2]) - 1] : '';
  }
  function diaCorto(f) { var m = String(f || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? Number(m[2]) + '/' + Number(m[1]) : ''; }
  function cuando(iso) {
    if (!iso) return 'Nunca';
    var t = Date.parse(iso);
    if (isNaN(t)) return '—';
    var d = Math.floor((Date.now() - t) / 86400000);
    if (d <= 0) return 'Hoy';
    if (d === 1) return 'Ayer';
    if (d < 30) return 'Hace ' + d + ' días';
    return dia(new Date(t).toISOString());
  }

  function contenedor() {
    var s = document.getElementById('modulo-administracion');
    if (!s) return null;
    var c = document.getElementById('admin-v2');
    if (!c) { c = document.createElement('div'); c.id = 'admin-v2'; c.className = 'sx2'; }
    if (c.parentNode !== s) s.appendChild(c);
    c.hidden = false;
    s.classList.add('admin-v2-activa');
    return c;
  }
  function banda() {
    return '<header class="sx2-cabecera gde-banda"><div class="sx2-cabecera__txt">' +
      '<nav class="gde-migas" aria-label="Ruta"><span>Administración</span>' + U.ico('derecha', 12) + '<span>Salud y reportes</span></nav>' +
      '<h1>Uso de SIGSO</h1><span class="sx2-tenue" style="font-size:.875rem">Qué módulos se usan y quién entra. Se registra el módulo y el tiempo con la pantalla a la vista; nunca lo que se escribe.</span></div>' +
      '<div class="sx2-cabecera__acciones">' + U.segmento([{ id: '7', texto: '7 días' }, { id: '30', texto: '30 días' }, { id: '90', texto: '90 días' }], String(dias_), 'js-us-dias') +
      U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-us-recargar' }) + '</div></header>';
  }

  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina us">' + banda() + U.esqueleto('tabla', 8) + '</div>';
    api('getUsoSigso', { dias: dias_ }).then(function (r) {
      if (t !== turno_ || !activa()) return;
      if (!r || !r.ok) {
        c.innerHTML = '<div class="sx2-pagina us">' + banda() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || 'Inténtalo de nuevo.' }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      pintar(!!silencioso);
    });
  }

  function serieHtml(serie) {
    var max = Math.max.apply(null, serie.map(function (s) { return s.personas; }).concat([1]));
    var paso = serie.length > 31 ? 7 : (serie.length > 10 ? 5 : 1);
    return '<div class="us-serie" role="img" aria-label="Personas que entraron cada día">' + serie.map(function (s, i) {
      var h = s.personas ? Math.max(6, Math.round(s.personas * 100 / max)) : 0;
      var etiqueta = (i % paso === 0 || i === serie.length - 1) ? dia(s.fecha) : '';
      return '<span class="us-serie__col" title="' + esc(dia(s.fecha) + ': ' + s.personas + (s.personas === 1 ? ' persona' : ' personas')) + '">' +
        '<span class="us-serie__n">' + (s.personas || '') + '</span>' +
        '<span class="us-serie__barra"><i style="height:' + h + '%"></i></span>' +
        '<span class="us-serie__dia">' + esc(etiqueta) + '</span></span>';
    }).join('') + '</div>';
  }
  function videosHtml(v) {
    if (!v || !v.total) return '<span class="sx2-tenue">—</span>';
    return '<span class="us-videos"><b>' + v.confirmados + '</b> de ' + v.total + ' · ' + v.pct + ' %' +
      '<span class="us-videos__barra"><i style="width:' + v.pct + '%"></i></span></span>';
  }
  function chipsModulos(lista, max) {
    if (!lista || !lista.length) return '<span class="sx2-tenue">—</span>';
    var n = max || 3;
    return lista.slice(0, n).map(function (m) { return '<span class="us-mod">' + esc(nombreModulo(m)) + '</span>'; }).join('') +
      (lista.length > n ? '<span class="sx2-tenue us-mas">+' + (lista.length - n) + '</span>' : '');
  }

  function tablaModulos(d) {
    var usados = d.modulos;
    var max = Math.max.apply(null, usados.map(function (m) { return m.personas; }).concat([1]));
    var conocidos = (window.SigsoShell && SigsoShell.modulosConocidos) ? SigsoShell.modulosConocidos() : [];
    var sinUso = conocidos.filter(function (id) { return !usados.some(function (m) { return m.modulo === id; }); });
    var tabla = usados.length
      ? '<div class="sx2-tabla-wrap"><table class="sx2-tabla us-tabla"><thead><tr><th>Módulo</th><th>Personas</th><th class="us-num">Visitas</th><th class="us-num">Tiempo</th><th>Último uso</th></tr></thead><tbody>' +
        usados.map(function (m) {
          return '<tr><td><b>' + esc(nombreModulo(m.modulo)) + '</b></td>' +
            '<td><span class="us-personas"><span class="us-personas__barra"><i style="width:' + Math.round(m.personas * 100 / max) + '%"></i></span><b>' + m.personas + '</b> de ' + d.resumen.cuentas + '</span></td>' +
            '<td class="us-num">' + m.visitas + '</td><td class="us-num">' + esc(tiempo(m.segundos)) + '</td><td class="sx2-tenue">' + esc(cuando(m.ultimo)) + '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : U.vacio({ icono: 'reloj', titulo: 'Todavía no hay uso en este período', texto: 'Se registra desde que se publicó: vuelve en unos días.' });
    var nadie = sinUso.length
      ? '<div class="us-sinuso"><h3>Nadie lo usó en ' + dias_ + ' días <span>' + sinUso.length + '</span></h3><p class="sx2-tenue">Candidatos a revisar: ¿se necesita, falta enseñarlo o se puede retirar?</p>' +
        '<div class="us-sinuso__lista">' + sinUso.map(function (id) { return '<span class="us-mod us-mod--vacio">' + esc(nombreModulo(id)) + '</span>'; }).join('') + '</div></div>'
      : '';
    return tabla + nadie;
  }
  function tablaPersonas(d) {
    var q = norm(q_);
    var lista = d.personas.filter(function (p) { return !q || norm(p.nombre + ' ' + p.cargo).indexOf(q) !== -1; });
    var buscar = '<div class="sx2-chips us-filtros"><input class="sx2-input us-buscar js-us-q" type="search" placeholder="Buscar persona" value="' + esc(q_) + '" aria-label="Buscar persona"></div>';
    if (!lista.length) return buscar + U.vacio({ icono: 'equipo', titulo: 'Nadie con esa búsqueda', texto: 'Prueba con otro nombre.' });
    return buscar + '<div class="sx2-tabla-wrap"><table class="sx2-tabla us-tabla us-tabla--personas"><thead><tr><th>Persona</th><th>Último ingreso</th><th class="us-num">Días activos</th><th class="us-num">Tiempo</th><th>Módulos que más usa</th><th>Videos confirmados</th></tr></thead><tbody>' +
      lista.map(function (p) {
        return '<tr class="us-fila js-us-persona" data-id="' + esc(p.cuenta_id) + '" tabindex="0" role="button" aria-label="Ver el uso de ' + esc(p.nombre) + '">' +
          '<td><b>' + esc(p.nombre) + '</b>' + (p.cargo ? '<small class="sx2-tenue us-cargo">' + esc(p.cargo) + '</small>' : '') + '</td>' +
          '<td class="sx2-tenue">' + esc(cuando(p.ultimo_ingreso)) + '</td>' +
          '<td class="us-num">' + (p.dias_activos ? '<b>' + p.dias_activos + '</b> de ' + dias_ : '<span class="us-cero">0</span>') + '</td>' +
          '<td class="us-num">' + esc(tiempo(p.segundos)) + '</td>' +
          '<td>' + chipsModulos(p.modulos, 3) + '</td><td>' + videosHtml(p.videos) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function pintar(silencioso) {
    var c = document.getElementById('admin-v2');
    if (!c || !datos_ || !activa()) return;
    var d = datos_, R = d.resumen;
    var aviso = d.desde_registro && d.desde_registro > d.desde
      ? '<p class="us-aviso">' + U.ico('info', 14) + ' Se registra desde el ' + esc(dia(d.desde_registro)) + ': los días anteriores no tienen datos y los números crecen con el uso.</p>' : '';
    var kpis = '<div class="sx2-kpis us-kpis">' +
      U.kpi({ etiqueta: 'Personas que entraron', valor: R.activas, unidad: 'de ' + R.cuentas, icono: 'equipo', tono: 'ok', i: 1, progreso: R.cuentas ? Math.round(R.activas * 100 / R.cuentas) : 0 }) +
      U.kpi({ etiqueta: 'Entraron hoy', valor: R.hoy, icono: 'reloj', i: 2 }) +
      U.kpi({ etiqueta: 'Sin entrar en ' + dias_ + ' días', valor: R.sin_uso, icono: 'alerta', tono: R.sin_uso ? 'alerta' : 'neutro', i: 3 }) +
      U.kpi({ etiqueta: 'Tiempo en SIGSO', valor: tiempo(R.segundos), icono: 'actividad', i: 4, titulo: 'Con la pantalla a la vista: si la pestaña queda en segundo plano, no suma.' }) +
    '</div>';
    var grafico = U.card({ i: 5, titulo: 'Personas que entraron cada día', icono: 'tendencia', cuerpo: serieHtml(d.serie) });
    var tabs = U.segmento([{ id: 'modulos', texto: 'Por módulo' }, { id: 'personas', texto: 'Por persona' }], tab_, 'js-us-tab');
    var cuerpo = tab_ === 'personas' ? tablaPersonas(d) : tablaModulos(d);
    var foco = document.activeElement && document.activeElement.classList.contains('js-us-q');
    c.innerHTML = '<div class="sx2-pagina us">' + banda() + aviso + kpis + grafico +
      U.card({ i: 6, cuerpo: '<div class="us-tabs">' + tabs + '</div>' + cuerpo }) + '</div>';
    if (foco) { var inp = c.querySelector('.js-us-q'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
    if (silencioso) c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; });
    else U.animar(c);
  }

  // --- Ficha de uso de una persona (también la usa Personas y accesos) -----------------------
  function fichaHtml(f) {
    if (!f) return U.esqueleto('tabla', 4);
    var semanas = f.semanas || [];
    var maxSeg = 1;
    f.modulos.forEach(function (m) { m.semanas.forEach(function (s) { if (s > maxSeg) maxSeg = s; }); });
    var v = f.videos;
    var cab = '<dl class="sx2-dato us-ficha__datos">' +
      '<dt>Último ingreso</dt><dd>' + esc(cuando(f.ultimo_ingreso)) + '</dd>' +
      '<dt>Días activos</dt><dd>' + f.dias_activos + ' en las últimas 8 semanas</dd>' +
      '<dt>Videos</dt><dd>' + (v && v.total ? v.confirmados + ' de ' + v.total + ' confirmados (' + v.pct + ' %)' +
        (v.vistos_sin_confirmar ? ' · ' + v.vistos_sin_confirmar + ' vistos sin confirmar' : '') : 'No tiene videos que ver') + '</dd></dl>' +
      (f.desde_registro ? '<p class="sx2-tenue us-ficha__nota">El uso de módulos se registra desde el ' + esc(dia(f.desde_registro)) + '.</p>' : '');
    var mods = f.modulos.length
      ? '<div class="sx2-tabla-wrap"><table class="sx2-tabla us-semanas"><thead><tr><th>Módulo</th>' +
          semanas.map(function (s) { return '<th class="us-semanas__s" title="Semana del ' + esc(dia(s)) + '">' + esc(diaCorto(s)) + '</th>'; }).join('') + '<th class="us-num">Total</th></tr></thead><tbody>' +
          f.modulos.map(function (m) {
            return '<tr><td><b>' + esc(nombreModulo(m.modulo)) + '</b></td>' + m.semanas.map(function (s, i) {
              var a = s ? Math.max(0.15, s / maxSeg) : 0;
              return '<td class="us-semanas__c" title="' + esc('Semana del ' + dia(semanas[i]) + ': ' + tiempo(s)) + '">' + (s ? '<i style="opacity:' + a.toFixed(2) + '"></i>' : '<i class="us-vacio"></i>') + '</td>';
            }).join('') + '<td class="us-num">' + esc(tiempo(m.segundos)) + '</td></tr>';
          }).join('') + '</tbody></table></div><p class="sx2-tenue us-ficha__nota">Cada cuadro es una semana: más oscuro, más tiempo.</p>'
      : U.vacio({ icono: 'reloj', titulo: 'Sin uso registrado', texto: 'No ha entrado a ningún módulo desde que se registra.' });
    var tonos = { CONFIRMADO: 'ok', VISTO: 'primario', ABIERTO: 'neutro' };
    var bib = f.biblioteca.length
      ? '<ul class="us-bib">' + f.biblioteca.map(function (b) {
          return '<li><span class="us-bib__cod">' + esc(b.codigo) + '</span><span class="us-bib__tit">' + esc(b.titulo) + '</span>' +
            U.badge(b.nivel_txt, tonos[b.nivel] || 'neutro') + '<span class="sx2-tenue us-bib__f">' + esc(dia(b.fecha)) + '</span></li>';
        }).join('') + '</ul>'
      : '<p class="sx2-tenue">No ha abierto ningún video de la Biblioteca.</p>';
    var certs = f.certificados.length
      ? '<ul class="us-bib">' + f.certificados.map(function (c) {
          return '<li><span class="us-bib__cod">' + esc(c.folio || c.codigo) + '</span><span class="us-bib__tit">' + esc(c.titulo) + '</span>' +
            U.badge('Aprobada' + (c.pct ? ' · ' + c.pct + ' %' : ''), 'ok') + '<span class="sx2-tenue us-bib__f">' + esc(dia(c.fecha)) + '</span></li>';
        }).join('') + '</ul>'
      : '<p class="sx2-tenue">Sin evaluaciones aprobadas.</p>';
    return '<div class="us-ficha">' + cab +
      '<h3 class="sx2-seccion-drawer__titulo">Módulos por semana</h3>' + mods +
      '<h3 class="sx2-seccion-drawer__titulo">Videos de la Biblioteca</h3>' + bib +
      '<h3 class="sx2-seccion-drawer__titulo">Evaluaciones aprobadas</h3>' + certs + '</div>';
  }
  function cargarFicha(cuentaId) {
    return api('getUsoPersona', { cuenta_id: cuentaId }).then(function (r) {
      if (!r || !r.ok) return U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || 'Inténtalo de nuevo.' });
      return fichaHtml(r.data);
    });
  }
  function abrirFicha(id) {
    var p = datos_ && datos_.personas.filter(function (x) { return x.cuenta_id === id; })[0];
    if (!p) return;
    var d = U.drawer({ titulo: p.nombre, subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + esc(p.cargo || 'Uso de SIGSO') + '</span>', cuerpo: U.esqueleto('tabla', 4),
      pie: U.boton({ texto: 'Cerrar', clase: 'js-sx2-drawer-cerrar' }) });
    d.el.classList.add('us-drawer');
    cargarFicha(id).then(function (h) { d.cuerpo(h); });
  }

  document.addEventListener('click', function (ev) {
    if (!activa()) return;
    var t = ev.target.closest('.js-us-dias, .js-us-tab, .js-us-recargar, .js-us-persona');
    if (!t || !document.getElementById('admin-v2') || !document.getElementById('admin-v2').contains(t)) return;
    if (t.classList.contains('js-us-dias')) { var n = Number(t.getAttribute('data-id')); if (n !== dias_) { dias_ = n; datos_ = null; cargar(false); } return; }
    if (t.classList.contains('js-us-tab')) { tab_ = t.getAttribute('data-id'); pintar(true); return; }
    if (t.classList.contains('js-us-recargar')) { cargar(true); return; }
    if (t.classList.contains('js-us-persona')) abrirFicha(t.getAttribute('data-id'));
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || !activa()) return;
    var t = ev.target.closest && ev.target.closest('.js-us-persona');
    if (t) abrirFicha(t.getAttribute('data-id'));
  });
  document.addEventListener('input', function (ev) {
    if (!activa() || !ev.target.classList.contains('js-us-q')) return;
    q_ = ev.target.value;
    pintar(true);
  });

  window.SigsoAdminUso = {
    mostrar: function () { cargar(!!datos_ && !!document.getElementById('admin-v2')); },
    fichaHtml: fichaHtml,
    cargarFicha: cargarFicha
  };
})();
