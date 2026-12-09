/**
 * plataformas-clientes-v2.js — Módulo Plataformas, etapa 1 (2026-12-08).
 *
 * Dos vistas dentro del módulo Plataformas (biblioteca-v2.js las monta):
 *   plataformas  Clientes y plataformas: qué plataforma usa cada cliente y en qué va su
 *                traspaso (por traspasar → cargado → capacitado → operando), con el avance
 *                semanal contra la meta del director (todos traspasados el 10-01-2027).
 *   cruce        Cruce de listas: SIGSO, planilla HomePymes e intranet RLD. Se importan las
 *                tres y se ve quién falta en cuál.
 * Backend: backend/logica/plataformas.js (getPlataformas y compañía).
 */
(function () {
  'use strict';

  var U = UIv2;
  var TONO_ESTADO = { PENDIENTE: 'alerta', CARGADO: 'info', CAPACITADO: 'primario', OPERANDO: 'ok', NO_APLICA: 'neutro' };
  var CORTO_FUENTE = { SIGSO: 'SIGSO', HP: 'HomePymes', RLD: 'RLD' };
  var filtroEstado_ = '', filtroPlat_ = '', busca_ = '', modoCruce_ = 'faltan_sigso';
  var ctx_ = null; // { api, aviso, recargar, datos() }

  // Capacitaciones, consultas y material enviado al cliente (etapas 3-4 y envíos de la Biblioteca).
  function n(k, uno, varios) { return k + ' ' + (k === 1 ? uno : varios); }
  function actividadHtml(a) {
    if (!a || !a.items || !a.items.length) return 'Todavía no hay capacitaciones, consultas ni envíos anotados.';
    var ETQ = { capacitacion: 'Capacitación', soporte: 'Consulta', envio: 'Material enviado' };
    return '<p class="pc-act-res">' + n(a.capacitaciones, 'capacitación realizada', 'capacitaciones realizadas') + ' · ' + n(a.consultas, 'consulta', 'consultas') + ' · ' + n(a.envios, 'envío', 'envíos') +
      (a.probados || a.fallas ? ' · checklist: ' + a.probados + ' probados' + (a.fallas ? ', ' + a.fallas + ' con falla' : '') : '') + '</p>' +
      '<ul class="pc-hist__lista">' + a.items.slice(0, 30).map(function (i) {
        var extra = i.tipo === 'envio' ? (i.canal === 'whatsapp' ? 'WhatsApp' : 'link') : (i.plataforma || '') + (i.ticket ? ' · ticket ' + i.ticket : '') + (i.estado ? ' · ' + i.estado.toLowerCase() : '');
        return '<li><span>' + fecha(i.fecha) + '</span> <b>' + ETQ[i.tipo] + ':</b> ' + U.esc(i.titulo) + ' <span class="sx2-tenue">· ' + U.esc(extra) + (i.por ? ' · ' + U.esc(i.por.split('@')[0]) : '') + '</span></li>';
      }).join('') + '</ul>';
  }
  function d() { return ctx_ && ctx_.datos ? ctx_.datos() : null; }
  function nombreEstado(id) { var e = ((d() || {}).estados || []).filter(function (x) { return x.id === id; })[0]; return e ? e.nombre : id; }
  function nombrePlat(id) { var p = ((d() || {}).plataformas || []).filter(function (x) { return x.id === id; })[0]; return p ? p.nombre : id; }
  function hoyChile() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
  function diasHasta(iso) { return Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(hoyChile() + 'T12:00:00Z')) / 864e5); }
  function fecha(iso) {
    if (!iso) return '—';
    var x = new Date(iso);
    return isNaN(x) ? '—' : x.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function rutBonito(r) {
    if (!r) return '';
    var p = r.split('-'), n = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return n + '-' + p[1];
  }
  function listo(c) { return c.estado === 'CAPACITADO' || c.estado === 'OPERANDO'; }
  function fuentesHtml(c) {
    return '<span class="pc-fuentes">' + ['SIGSO', 'HP', 'RLD'].map(function (f) {
      var esta = c.fuentes && c.fuentes[f];
      return '<span class="pc-fuente' + (esta ? ' pc-fuente--si' : '') + '" title="' + (esta ? 'Está en ' : 'No está en ') + CORTO_FUENTE[f] + '">' + CORTO_FUENTE[f] + '</span>';
    }).join('') + '</span>';
  }
  function platsHtml(c) {
    var l = (c.plataformas || []).map(function (p) {
      return '<span class="pc-plat pc-plat--' + p.toLowerCase() + '">' + U.esc(p === 'OTRA' ? (c.plataforma_otra || 'Otra') : nombrePlat(p)) + '</span>';
    });
    return l.length ? l.join('') : '<span class="sx2-tenue">Sin plataforma</span>';
  }

  // --- Vista: Traspaso (Mesa de control v3, 2026-12-09) ---------------------------------------
  // La regla de etapas es el gráfico y también el filtro; la cuenta dice siempre si se ve todo o
  // una parte; cada filtro aparece como etiqueta con X. La ficha se abre al costado sin salir de
  // la lista y pasa al cliente anterior o siguiente (también con las flechas del teclado).
  var ORDEN_ETAPA = { PENDIENTE: 0, CARGADO: 1, CAPACITADO: 2, OPERANDO: 3, NO_APLICA: -1 };
  var COLOR_ETAPA = { PENDIENTE: ['#AEB8C5', '#16202F'], CARGADO: ['#86C7D5', '#0B2E36'], CAPACITADO: ['#2F8DA3', '#fff'], OPERANDO: ['#0B6478', '#fff'] };
  var CORTO_ETAPA = { PENDIENTE: 'Por traspasar', CARGADO: 'Cargado', CAPACITADO: 'Capacitado', OPERANDO: 'Opera solo', NO_APLICA: 'No aplica' };
  var soloMios_ = false, sel_ = '', hist_ = {};
  // El mismo glifo en la regla, la tabla y la ficha: vacío, cargado, medio lleno, lleno.
  function glifo(estado) {
    var s = '<svg class="pc3-gl" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">';
    if (estado === 'PENDIENTE') return s + '<circle cx="8" cy="8" r="5.2" fill="none" stroke="#97A2B1" stroke-width="1.6" stroke-dasharray="2.4 2"/></svg>';
    if (estado === 'CARGADO') return s + '<circle cx="8" cy="8" r="5.2" fill="#fff" stroke="#2F8DA3" stroke-width="1.8"/></svg>';
    if (estado === 'CAPACITADO') return s + '<circle cx="8" cy="8" r="5.2" fill="#fff" stroke="#0B6478" stroke-width="1.8"/><path d="M8 2.8a5.2 5.2 0 0 1 0 10.4z" fill="#0B6478"/></svg>';
    if (estado === 'OPERANDO') return s + '<circle cx="8" cy="8" r="6.4" fill="none" stroke="#0B6478" stroke-width="1.2"/><circle cx="8" cy="8" r="4" fill="#0B6478"/></svg>';
    return s + '<path d="M4.5 8h7" stroke="#97A2B1" stroke-width="1.6" stroke-linecap="round"/></svg>';
  }
  function iniciales(nombre) {
    return String(nombre || '?').replace(/\b(S\.?A\.?|SpA|Ltda\.?|EIRL)\b/gi, '').trim().split(/\s+/).filter(function (p) { return !/^(de|del|la|las|los|el|y)$/i.test(p); }).slice(0, 2).map(function (p) { return p.charAt(0); }).join('').toUpperCase();
  }
  function esMio(c, x) { return (x.mios || []).indexOf(String(c.encargado_email || '').toLowerCase()) !== -1; }
  function listaTraspaso(x) {
    var q = busca_.trim().toLowerCase();
    return (x.clientes || []).filter(function (c) {
      if (filtroEstado_ && c.estado !== filtroEstado_) return false;
      if (soloMios_ && !esMio(c, x)) return false;
      if (filtroPlat_ === 'NINGUNA' ? (c.plataformas || []).length : filtroPlat_ && (c.plataformas || []).indexOf(filtroPlat_) === -1) return false;
      if (q && (c.nombre + ' ' + c.rut + ' ' + (c.encargado_email || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }
  function vistaClientes(x) {
    var todos = x.clientes || [];
    if (!todos.length) {
      return U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: 'Todavía no hay clientes',
        texto: 'Empieza por el cruce: trae los clientes de SIGSO e importa la planilla de HomePymes y la de la intranet de RLD.',
        accion: U.boton({ texto: 'Ir al cruce de listas', icono: 'tendencia', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'cruce' } }) }) });
    }
    var cuentan = todos.filter(function (c) { return c.estado !== 'NO_APLICA'; });
    var pct = cuentan.length ? Math.round(cuentan.filter(listo).length * 100 / cuentan.length) : 0;
    var dias = diasHasta(x.meta);
    var lista = listaTraspaso(x);
    var edita = x.acceso && x.acceso.edita;
    var nEst = function (id) { return todos.filter(function (c) { return c.estado === id; }).length; };

    // Regla: cada tramo es una etapa, su ancho es cuántos clientes hay; un clic filtra.
    var regla = '<div class="pc3-regla sx2-entra" role="group" aria-label="Clientes por etapa del traspaso. Elige una etapa para filtrar la tabla.">' +
      ['PENDIENTE', 'CARGADO', 'CAPACITADO', 'OPERANDO'].map(function (id) {
        var k = nEst(id), on = filtroEstado_ === id, col = COLOR_ETAPA[id];
        return '<button type="button" class="pc3-tramo js-pc-estado-f' + (on ? ' is-on' : filtroEstado_ ? ' is-apagado' : '') + (k ? '' : ' is-cero') + '" data-v="' + id + '" aria-pressed="' + on + '"' +
          ' style="flex:' + (k ? k + ' 1 0' : '0 0 auto') + ';--fondo:' + col[0] + ';--tinta:' + col[1] + '">' + U.esc(CORTO_ETAPA[id]) + ' <b>' + k + '</b></button>';
      }).join('') + '</div>';

    var herr = '<div class="pc3-herr sx2-entra">' +
      ((x.mios || []).length && todos.some(function (c) { return c.encargado_email; }) ? '<button type="button" class="pc3-tg js-pc-mios' + (soloMios_ ? ' is-on' : '') + '" aria-pressed="' + soloMios_ + '"><span class="pc3-tg__sw"></span>Solo mis clientes</button>' : '') +
      '<select class="sx2-input pc3-plat js-pc-plat-f" aria-label="Plataforma"><option value="">Todas las plataformas</option>' +
        (x.plataformas || []).map(function (p) { return '<option value="' + p.id + '"' + (filtroPlat_ === p.id ? ' selected' : '') + '>' + U.esc(p.nombre) + '</option>'; }).join('') +
        '<option value="NINGUNA"' + (filtroPlat_ === 'NINGUNA' ? ' selected' : '') + '>Sin plataforma</option></select>' +
      '<input type="search" class="sx2-input pc3-busca js-pc-busca" id="pc-busca" placeholder="Buscar cliente, RUT o encargado" aria-label="Buscar cliente" value="' + U.esc(busca_) + '" />' +
      '</div>';

    var chip = function (texto, clase) { return '<span class="pc3-chip">' + U.esc(texto) + '<button type="button" class="' + clase + '" aria-label="Quitar filtro: ' + U.esc(texto) + '">' + U.ico('equis', 13) + '</button></span>'; };
    var chips = (filtroEstado_ ? chip('Etapa: ' + CORTO_ETAPA[filtroEstado_], 'js-pc-q-etapa') : '') +
      (soloMios_ ? chip('Solo mis clientes', 'js-pc-mios') : '') +
      (filtroPlat_ ? chip('Plataforma: ' + (filtroPlat_ === 'NINGUNA' ? 'sin plataforma' : nombrePlat(filtroPlat_)), 'js-pc-q-plat') : '') +
      (busca_.trim() ? chip('«' + busca_.trim() + '»', 'js-pc-q-busca') : '');
    var res = '<div class="pc3-res" role="status"><span><b>' + lista.length + '</b> de ' + todos.length + ' clientes</span>' + chips +
      (chips ? '<button type="button" class="pc3-limpiar js-pc-limpiar">Quitar filtros</button>' : '') +
      '<span class="pc3-meta' + (dias < 0 ? ' is-vencida' : dias <= 10 ? ' is-cerca' : '') + '">' + pct + ' % traspasado · ' +
        (dias < 0 ? 'meta vencida, tope ' + fecha(x.tope + 'T12:00:00Z').slice(0, 5) : 'meta del ' + fecha(x.meta + 'T12:00:00Z').slice(0, 5) + ' en ' + dias + (dias === 1 ? ' día' : ' días')) + '</span></div>';

    var abierta = sel_ && lista.some(function (c) { return c.cliente_id === sel_; });
    var filas = lista.map(function (c) {
      var etapa = edita
        ? '<span class="pc3-etapa">' + glifo(c.estado) + '<select class="pc3-etapa__sel js-pc-estado" aria-label="Etapa de ' + U.esc(c.nombre) + '">' +
          (x.estados || []).map(function (e) { return '<option value="' + e.id + '"' + (c.estado === e.id ? ' selected' : '') + '>' + U.esc(CORTO_ETAPA[e.id] || e.nombre) + '</option>'; }).join('') + '</select></span>'
        : '<span class="pc3-etapa">' + glifo(c.estado) + U.esc(CORTO_ETAPA[c.estado] || nombreEstado(c.estado)) + '</span>';
      return '<tr data-pc="' + U.esc(c.cliente_id) + '"' + (abierta && c.cliente_id === sel_ ? ' class="is-sel" aria-current="true"' : '') + '>' +
        '<td><div class="pc3-cli"><span class="pc3-mono" aria-hidden="true">' + U.esc(iniciales(c.nombre)) + '</span><span><button type="button" class="pc-nombre js-pc-sel">' + U.esc(c.nombre) + '</button>' +
        (c.rut ? '<span class="pc-rut">' + rutBonito(c.rut) + '</span>' : '<span class="pc-rut pc-rut--sin">Sin RUT</span>') + '</span></div></td>' +
        '<td>' + etapa + '</td>' +
        '<td>' + platsHtml(c) + '</td>' +
        '<td>' + fuentesHtml(c) + '</td>' +
        '<td class="pc-quien">' + U.esc(encargado(c.encargado_email)) + '</td></tr>';
    }).join('');
    var vacio = '<tr><td colspan="5" class="pc3-vacio">Ningún cliente con estos filtros. <button type="button" class="pc3-limpiar js-pc-limpiar">Quitar filtros</button></td></tr>';
    var tabla = '<div class="bb-tabla-caja pc3-tabla-caja"><table class="bb-tabla pc-tabla pc3-tabla"><thead><tr>' +
      '<th>Cliente</th><th>Etapa</th><th>Plataformas</th><th>Está en</th><th>Encargado</th></tr></thead><tbody>' + (filas || vacio) + '</tbody></table></div>';

    return regla + herr + res + '<div class="pc3-tw' + (abierta ? '' : ' is-sin') + '"><div class="pc3-tw__lista">' + tabla + '</div>' + (abierta ? fichaHtml(x, lista) : '') + '</div>';
  }

  // Fechas en que el cliente llegó a cada etapa, sacadas del historial.
  function fechasEtapa(h) {
    var f = {};
    (h || []).slice().sort(function (a, b) { return String(a.fecha).localeCompare(String(b.fecha)); }).forEach(function (e) {
      if (e.campo !== 'estado') return;
      var r = ORDEN_ETAPA[e.despues];
      ['CARGADO', 'CAPACITADO', 'OPERANDO'].forEach(function (id) { if (r >= ORDEN_ETAPA[id] && !f[id]) f[id] = e.fecha; });
    });
    return f;
  }
  function fichaHtml(x, lista) {
    var i = 0;
    lista.forEach(function (c, j) { if (c.cliente_id === sel_) i = j; });
    var c = lista[i], h = hist_[c.cliente_id], rango = ORDEN_ETAPA[c.estado];
    var fe = h && !h.cargando ? fechasEtapa(h.historial) : {};
    var PASOS = [['CARGADO', 'Cargado en la plataforma'], ['CAPACITADO', 'Capacitado'], ['OPERANDO', 'Opera solo']];
    var pasos = c.estado === 'NO_APLICA' ? '<p class="sx2-tenue">Este cliente no entra en el traspaso.</p>' : '<ol class="pc3-pasos">' + PASOS.map(function (p) {
      var r = ORDEN_ETAPA[p[0]], est = rango >= r ? 'hecho' : rango + 1 === r ? 'ahora' : '';
      return '<li class="' + est + '"><span class="pc3-pasos__pt">' + (est === 'hecho' ? U.ico('check', 12) : '') + '</span><b>' + p[1] + '</b><span class="pc3-pasos__f">' +
        (est === 'hecho' ? (fe[p[0]] ? fecha(fe[p[0]]).slice(0, 5) : h && !h.cargando ? '' : '…') : est === 'ahora' ? 'siguiente' : '') + '</span></li>';
    }).join('') + '</ol>';
    var act = !h || h.cargando ? '<p class="sx2-tenue">Cargando…</p>' : actividadHtml(h.actividad);
    var edita = x.acceso && x.acceso.edita;
    return '<aside class="pc3-ficha sx2-entra" data-pc="' + U.esc(c.cliente_id) + '" aria-labelledby="pc3-ficha-t">' +
      '<div class="pc3-fnav">' +
        '<button type="button" class="js-pc-ant" aria-label="Cliente anterior"' + (lista.length < 2 ? ' disabled' : '') + '>' + U.ico('izquierda', 15) + 'Anterior</button>' +
        '<span>' + (i + 1) + ' de ' + lista.length + '</span>' +
        '<button type="button" class="js-pc-sig" aria-label="Cliente siguiente"' + (lista.length < 2 ? ' disabled' : '') + '>Siguiente' + U.ico('derecha', 15) + '</button>' +
        '<button type="button" class="pc3-fnav__x js-pc-cerrar" aria-label="Cerrar ficha">' + U.ico('equis', 17) + '</button></div>' +
      '<div class="pc3-fcab"><span class="pc3-mono pc3-mono--g" aria-hidden="true">' + U.esc(iniciales(c.nombre)) + '</span><div><h2 id="pc3-ficha-t">' + U.esc(c.nombre) + '</h2>' +
        '<p>' + (c.rut ? 'RUT ' + rutBonito(c.rut) : '<span class="pc-rut--sin">Sin RUT</span>') + '</p></div></div>' +
      '<div class="pc3-facc">' +
        (edita ? U.boton({ texto: 'Programar capacitación', icono: 'calendario', variante: 'primario', sm: true, clase: 'js-bb-prog', datos: { pc: c.cliente_id, v: 'capacitaciones' } }) +
          U.boton({ texto: 'Consulta', icono: 'comentario', variante: 'secundario', sm: true, clase: 'js-bb-prog', datos: { pc: c.cliente_id, v: 'soporte' } }) : '') +
        U.boton({ texto: edita ? 'Editar' : 'Ver detalle', icono: edita ? 'editar' : 'ojo', variante: 'fantasma', sm: true, clase: 'js-pc-abrir' }) + '</div>' +
      '<section class="pc3-fblq"><h3>Etapa del traspaso</h3>' + pasos + '</section>' +
      '<section class="pc3-fblq"><dl class="pc3-kv">' +
        '<dt>Plataformas</dt><dd>' + platsHtml(c) + '</dd>' +
        '<dt>Encargado</dt><dd>' + U.esc(encargado(c.encargado_email)) + '</dd>' +
        '<dt>Está en</dt><dd>' + fuentesHtml(c) + '</dd>' +
        (c.nota ? '<dt>Nota</dt><dd>' + U.esc(c.nota) + '</dd>' : '') +
      '</dl></section>' +
      '<section class="pc3-fblq"><h3>Lo que se ha hecho</h3>' + act + '</section>' +
      '<p class="pc3-teclas"><span><kbd>↑</kbd><kbd>↓</kbd> otro cliente</span><span><kbd>Esc</kbd> cerrar</span></p>' +
      '</aside>';
  }
  function abrirFicha(id) {
    sel_ = id;
    if (id && !hist_[id]) {
      hist_[id] = { cargando: true };
      ctx_.api('getHistorialClientePlataformas', { cliente_id: id }).then(function (r) {
        hist_[id] = r && r.ok ? r.data : { historial: [], actividad: null };
        if (sel_ === id) ctx_.pintar();
      });
    }
    ctx_.pintar();
    var f = document.querySelector('#biblioteca-v2 .pc3-ficha');
    if (f && f.getBoundingClientRect().top < 0) f.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function moverFicha(paso) {
    var x = d(); if (!x || !sel_) return;
    var lista = listaTraspaso(x), i = -1;
    lista.forEach(function (c, j) { if (c.cliente_id === sel_) i = j; });
    if (i === -1 || lista.length < 2) return;
    abrirFicha(lista[(i + paso + lista.length) % lista.length].cliente_id);
  }
  function encargado(email) {
    if (!email) return '—';
    var e = ((d() || {}).equipo || []).filter(function (p) { return p.usuario_email === email; })[0];
    return e && e.nombre ? e.nombre : email.split('@')[0];
  }

  // --- Vista: Cruce de listas -----------------------------------------------------------------
  var MODOS_CRUCE = [
    { id: 'faltan_sigso', texto: 'Faltan en SIGSO', f: function (c) { return !c.fuentes.SIGSO && (c.fuentes.HP || c.fuentes.RLD); },
      ayuda: 'Están en la planilla de HomePymes o en la intranet de RLD, pero no como cliente vigente en SIGSO.' },
    { id: 'faltan_hp', texto: 'Faltan en HomePymes', f: function (c) { return c.fuentes.SIGSO && !c.fuentes.HP; },
      ayuda: 'Clientes vigentes de SIGSO que no aparecen en la planilla de HomePymes.' },
    { id: 'faltan_rld', texto: 'Faltan en RLD', f: function (c) { return c.fuentes.SIGSO && !c.fuentes.RLD; },
      ayuda: 'Clientes vigentes de SIGSO que no aparecen en la intranet de RLD (puede ser correcto si no usan Gestión Integral).' },
    { id: 'nombres', texto: 'Nombre distinto', f: function (c) {
      var n = c.nombres_fuente || {}, vals = Object.keys(n).map(function (k) { return norm(n[k]); }).filter(Boolean);
      return vals.some(function (v) { return v !== vals[0]; });
    }, ayuda: 'El mismo cliente (mismo RUT) escrito distinto en cada lista: conviene dejarlo igual.' },
    { id: 'sin_rut', texto: 'Sin RUT', f: function (c) { return !c.rut; }, ayuda: 'Se cruzaron solo por nombre: agrega el RUT para que el cruce sea seguro.' },
    { id: 'en_todas', texto: 'En las tres', f: function (c) { return c.fuentes.SIGSO && c.fuentes.HP && c.fuentes.RLD; }, ayuda: 'Están en las tres listas.' }
  ];
  // Igual que normNombre_ del servidor: sin tildes, puntuación ni forma jurídica («SpA», «Ltda.», «S.A.»).
  var FORMAS = /\b(spa|s p a|ltda|limitada|sa|s a|eirl|e i r l|sociedad|cia|compania|y cia|ingenieria y construccion)\b/g;
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ')
      .replace(FORMAS, ' ').replace(/\s+/g, ' ').trim();
  }
  function vistaCruce(x) {
    var todos = x.clientes || [];
    var edita = x.acceso && x.acceso.edita;
    var cuenta = function (f) { return todos.filter(function (c) { return c.fuentes[f]; }).length; };
    var fuentes = '<div class="pc-fuentes-cards">' + (x.fuentes || []).map(function (f, i) {
      var u = (x.ultima_importacion || {})[f.id];
      var boton = !edita ? '' : f.id === 'SIGSO'
        ? U.boton({ texto: 'Traer de SIGSO', icono: 'tendencia', variante: 'primario', sm: true, clase: 'js-pc-sigso' })
        : U.boton({ texto: u ? 'Importar de nuevo' : 'Importar planilla', icono: 'subir', variante: u ? 'secundario' : 'primario', sm: true, clase: 'js-pc-importar', datos: { fuente: f.id } });
      return '<section class="sx2-card pc-fuente-card sx2-entra" style="--i:' + i + '">' +
        '<span class="pc-fuente-card__nombre">' + U.esc(f.nombre) + '</span>' +
        '<strong class="pc-fuente-card__n">' + cuenta(f.id) + '</strong><span class="sx2-tenue">clientes</span>' +
        '<span class="pc-fuente-card__cuando">' + (u ? 'Actualizada el ' + fecha(u.fecha) : 'Todavía no se ha cargado') + '</span>' + boton + '</section>';
    }).join('') + '</div>';
    var modo = MODOS_CRUCE.filter(function (m) { return m.id === modoCruce_; })[0] || MODOS_CRUCE[0];
    var lista = todos.filter(modo.f);
    var seg = '<div class="pc-filtros sx2-entra" style="--i:3">' + MODOS_CRUCE.map(function (m) {
      return U.chip({ texto: m.texto, n: todos.filter(m.f).length, activo: m.id === modo.id, clase: 'js-pc-cruce', datos: { v: m.id } });
    }).join('') + '</div>';
    var filas = lista.map(function (c) {
      var n = c.nombres_fuente || {};
      var nombres = Object.keys(n).filter(function (k) { return n[k] && norm(n[k]) !== norm(c.nombre); })
        .map(function (k) { return '<span class="pc-alias">' + CORTO_FUENTE[k] + ': ' + U.esc(n[k]) + '</span>'; }).join('');
      return '<tr data-pc="' + U.esc(c.cliente_id) + '"><td><button type="button" class="pc-nombre js-pc-abrir">' + U.esc(c.nombre) + '</button>' + nombres + '</td>' +
        '<td>' + (c.rut ? rutBonito(c.rut) : '<span class="pc-rut--sin">Sin RUT</span>') + '</td><td>' + fuentesHtml(c) + '</td><td>' + platsHtml(c) + '</td></tr>';
    }).join('');
    var tabla = '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:4"><p class="pc-ayuda">' + U.esc(modo.ayuda) + '</p>' +
      '<div class="bb-tabla-caja"><table class="bb-tabla pc-tabla"><thead><tr><th>Cliente</th><th>RUT</th><th>Está en</th><th>Plataformas</th></tr></thead><tbody>' +
      (filas || '<tr><td colspan="4" class="sx2-tenue" style="text-align:center;padding:28px">' + (todos.length ? 'Nada en este grupo.' : 'Carga las listas para ver el cruce.') + '</td></tr>') +
      '</tbody></table></div></section>';
    var como = '<p class="sx2-tenue pc-nota">Cada planilla reemplaza a la anterior de su misma lista. Se cruza por RUT; si una fila no trae RUT, por nombre (sin tildes ni «SpA», «Ltda.», «S.A.»). ' +
      'De SIGSO se traen solo los clientes vigentes (no bloqueados y en estado Activo). La planilla necesita una columna «Razón social», «Nombre», «Empresa» o «Cliente», y si la tiene, «RUT».</p>';
    return fuentes + seg + tabla + como;
  }

  // --- Formularios ------------------------------------------------------------------------------
  function editar(c) {
    var x = d();
    var nuevo = !c;
    c = c || { plataformas: [], estado: 'PENDIENTE', nota: '', encargado_email: '', plataforma_otra: '' };
    var edita = x.acceso && x.acceso.edita;
    var platChecks = '<div class="pc-checks">' + (x.plataformas || []).map(function (p) {
      return '<label><input type="checkbox" name="plat" value="' + p.id + '"' + (c.plataformas.indexOf(p.id) !== -1 ? ' checked' : '') + (edita ? '' : ' disabled') + ' /> ' + U.esc(p.nombre) + '</label>';
    }).join('') + '</div>';
    var equipo = x.equipo || [];
    var encSel = '<select class="sx2-input" name="encargado_email"' + (edita ? '' : ' disabled') + '><option value="">Sin encargado</option>' +
      equipo.map(function (p) { return '<option value="' + U.esc(p.usuario_email) + '"' + (c.encargado_email === p.usuario_email ? ' selected' : '') + '>' + U.esc(p.nombre || p.usuario_email) + '</option>'; }).join('') +
      (c.encargado_email && !equipo.some(function (p) { return p.usuario_email === c.encargado_email; }) ? '<option value="' + U.esc(c.encargado_email) + '" selected>' + U.esc(c.encargado_email) + '</option>' : '') + '</select>';
    var campos = (nuevo
      ? U.campo('Nombre o razón social', '<input class="sx2-input" name="nombre" maxlength="200" required />') +
        U.campo('RUT', '<input class="sx2-input" name="rut" maxlength="14" placeholder="76.123.456-7" />', 'Opcional, pero sirve para cruzar con las otras listas.')
      : '') +
      '<div class="sx2-campo"><span class="sx2-campo__et">Plataformas que usa</span>' + platChecks + '</div>' +
      U.campo('Nombre de la otra plataforma', '<input class="sx2-input" name="plataforma_otra" maxlength="120" value="' + U.esc(c.plataforma_otra || '') + '"' + (edita ? '' : ' disabled') + ' />', 'Solo si marcaste «Otra».') +
      U.campo('Estado del traspaso', '<select class="sx2-input" name="estado"' + (edita ? '' : ' disabled') + '>' + (x.estados || []).map(function (e) {
        return '<option value="' + e.id + '"' + (c.estado === e.id ? ' selected' : '') + '>' + U.esc(e.nombre) + '</option>';
      }).join('') + '</select>') +
      U.campo('Encargado', encSel) +
      U.campo('Nota', '<textarea class="sx2-input" name="nota" rows="3" maxlength="1000"' + (edita ? '' : ' disabled') + '>' + U.esc(c.nota || '') + '</textarea>') +
      (nuevo ? '' : '<div class="pc-hist"><span class="sx2-campo__et">Lo que se ha hecho con este cliente</span><div class="js-pc-act sx2-tenue">Cargando…</div></div>') +
      (nuevo ? '' : '<div class="pc-hist"><span class="sx2-campo__et">Historial</span><div class="js-pc-hist sx2-tenue">Cargando…</div></div>');
    var sub = nuevo ? '' : '<span class="pc-sub">' + (c.rut ? rutBonito(c.rut) + ' · ' : '') + fuentesHtml(c) + '</span>';
    U.formulario({
      titulo: nuevo ? 'Agregar cliente' : c.nombre, subtitulo: sub, ancho: true, campos: campos,
      boton: edita ? 'Guardar' : 'Cerrar', aviso: edita ? (nuevo ? 'Cliente agregado.' : 'Cliente actualizado.') : '',
      alMontar: function (form) {
        if (nuevo) return;
        ctx_.api('getHistorialClientePlataformas', { cliente_id: c.cliente_id }).then(function (r) {
          var caja = form.querySelector('.js-pc-hist');
          if (!caja) return;
          var h = r && r.ok ? r.data.historial : [];
          var act = r && r.ok ? r.data.actividad : null;
          var cajaAct = form.querySelector('.js-pc-act');
          if (cajaAct) cajaAct.innerHTML = actividadHtml(act);
          caja.innerHTML = h.length ? '<ul class="pc-hist__lista">' + h.map(function (e) {
            var que = e.campo === 'estado' ? (e.antes ? nombreEstado(e.antes) + ' → ' : '') + nombreEstado(e.despues)
              : 'Plataformas: ' + (JSON.parse(e.despues || '[]').map(nombrePlat).join(', ') || 'ninguna');
            return '<li><span>' + fecha(e.fecha) + '</span> ' + U.esc(que) + (e.por ? ' <span class="sx2-tenue">· ' + U.esc(e.por.split('@')[0]) + '</span>' : '') + '</li>';
          }).join('') + '</ul>' : 'Sin cambios registrados.';
        });
      },
      enviar: function (datos, form) {
        if (!edita) return Promise.resolve({ ok: true });
        var p = [].map.call(form.querySelectorAll('input[name=plat]:checked'), function (i) { return i.value; });
        var envio = { plataformas: p, plataforma_otra: datos.plataforma_otra || '', estado: datos.estado, encargado_email: datos.encargado_email || '', nota: datos.nota || '' };
        if (nuevo) { envio.nombre = datos.nombre; envio.rut = datos.rut; } else envio.cliente_id = c.cliente_id;
        return ctx_.api('guardarClientePlataformas', envio);
      },
      listo: function () { if (edita) { if (c.cliente_id) delete hist_[c.cliente_id]; ctx_.recargar(); } }
    });
  }

  function equipoForm() {
    var x = d();
    var lista = (x.equipo || []).map(function (p) {
      var rol = ((x.roles || []).filter(function (r) { return r.id === p.rol; })[0] || {}).nombre || p.rol;
      return '<li><span><strong>' + U.esc(p.nombre || p.usuario_email) + '</strong> <span class="sx2-tenue">' + U.esc(p.usuario_email) + ' · ' + U.esc(rol) + '</span></span>' +
        U.boton({ texto: 'Quitar', variante: 'fantasma', sm: true, clase: 'js-pc-quitar', datos: { email: p.usuario_email } }) + '</li>';
    }).join('');
    U.formulario({
      titulo: 'Equipo del departamento',
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Quienes están aquí ven y registran los clientes de Plataformas. Gerencia solo ve.</span>',
      campos: '<ul class="pc-equipo">' + (lista || '<li class="sx2-tenue">Todavía no hay nadie.</li>') + '</ul>' +
        '<p class="sx2-campo__et" style="margin-top:12px">Agregar persona</p>' +
        U.campo('Correo', '<input class="sx2-input" name="usuario_email" type="email" required />') +
        U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="120" />') +
        U.campo('Rol', '<select class="sx2-input" name="rol">' + (x.roles || []).map(function (r) { return '<option value="' + r.id + '">' + U.esc(r.nombre) + '</option>'; }).join('') + '</select>'),
      boton: 'Agregar', aviso: 'Equipo actualizado.',
      alMontar: function (form, dr) {
        form.addEventListener('click', function (ev) {
          var b = ev.target.closest('.js-pc-quitar');
          if (!b) return;
          ev.preventDefault();
          b.disabled = true;
          ctx_.api('guardarEquipoPlataformas', { usuario_email: b.getAttribute('data-email'), activo: false }).then(function (r) {
            if (!r || !r.ok) { b.disabled = false; ctx_.aviso((r && r.message) || 'No se pudo quitar.', 'error'); return; }
            var li = b.closest('li'); if (li) li.remove();
            ctx_.aviso('Persona quitada del equipo.');
            ctx_.recargar();
          });
        });
      },
      enviar: function (datos) { return ctx_.api('guardarEquipoPlataformas', datos); },
      listo: function () { ctx_.recargar(); }
    });
  }

  function importar(fuente) {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.xlsx';
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (!f) return;
      if (!window.SigsoLectorXlsx) { ctx_.aviso('No se pudo cargar el lector de Excel. Recarga la página.', 'error'); return; }
      ctx_.aviso('Leyendo la planilla…', 'info');
      SigsoLectorXlsx.leer(f).then(function (hojas) {
        // La hoja con más filas es la lista de clientes.
        var hoja = hojas.slice().sort(function (a, b) { return (b.filas || []).length - (a.filas || []).length; })[0];
        var filas = (hoja && hoja.filas || []).map(function (fila) { return (fila || []).map(function (c) { return c === undefined || c === null ? '' : String(c); }); });
        return ctx_.api('importarListaPlataformas', { fuente: fuente, filas: filas });
      }).then(function (r) {
        if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo importar.', 'error'); return; }
        ctx_.aviso(resumen(r.data) + (r.data.con_rut ? '' : ' La planilla no trae RUT: se cruzó por nombre.'));
        ctx_.recargar();
      }, function (e) { ctx_.aviso('No se pudo leer el archivo: ' + ((e && e.message) || 'formato no válido') + '.', 'error'); });
    });
    input.click();
  }
  function resumen(r) {
    return r.leidos + ' clientes leídos: ' + r.nuevos + ' nuevos' + (r.quitados ? ', ' + r.quitados + ' ya no están en esta lista' : '') + '.';
  }

  // --- Eventos (los llama biblioteca-v2.js dentro de #biblioteca-v2) ---------------------------------
  function porId(id) { return ((d() || {}).clientes || []).filter(function (c) { return c.cliente_id === id; })[0]; }
  function click(ev) {
    var t = ev.target;
    var ef = t.closest('.js-pc-estado-f') || t.closest('.sx2-kpi--clic[data-filtro]');
    if (ef && t.closest('.pc-vista')) { var v = ef.getAttribute('data-v'); if (v === null) v = ef.getAttribute('data-filtro'); filtroEstado_ = filtroEstado_ === v && v ? '' : v; ctx_.pintar(); return true; }
    if (t.closest('.js-pc-mios')) { soloMios_ = !soloMios_; ctx_.pintar(); return true; }
    if (t.closest('.js-pc-q-etapa')) { filtroEstado_ = ''; ctx_.pintar(); return true; }
    if (t.closest('.js-pc-q-plat')) { filtroPlat_ = ''; ctx_.pintar(); return true; }
    if (t.closest('.js-pc-q-busca')) { busca_ = ''; ctx_.pintar(); return true; }
    if (t.closest('.js-pc-limpiar')) { filtroEstado_ = filtroPlat_ = busca_ = ''; soloMios_ = false; ctx_.pintar(); return true; }
    if (t.closest('.js-pc-sel')) { var fs = t.closest('[data-pc]'); if (fs) abrirFicha(fs.getAttribute('data-pc') === sel_ ? '' : fs.getAttribute('data-pc')); return true; }
    if (t.closest('.js-pc-ant')) { moverFicha(-1); return true; }
    if (t.closest('.js-pc-sig')) { moverFicha(1); return true; }
    if (t.closest('.js-pc-cerrar')) { cerrarFicha(); return true; }
    var cr = t.closest('.js-pc-cruce');
    if (cr) { modoCruce_ = cr.getAttribute('data-v'); ctx_.pintar(); return true; }
    if (t.closest('.js-pc-abrir')) { var fila = t.closest('[data-pc]'); var c = fila && porId(fila.getAttribute('data-pc')); if (c) editar(c); return true; }
    if (t.closest('.js-pc-nuevo')) { editar(null); return true; }
    if (t.closest('.js-pc-equipo')) { equipoForm(); return true; }
    var im = t.closest('.js-pc-importar');
    if (im) { importar(im.getAttribute('data-fuente')); return true; }
    var sg = t.closest('.js-pc-sigso');
    if (sg) {
      sg.disabled = true;
      ctx_.api('traerSigsoPlataformas', {}).then(function (r) {
        sg.disabled = false;
        if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo traer la lista de SIGSO.', 'error'); return; }
        ctx_.aviso('SIGSO: ' + resumen(r.data));
        ctx_.recargar();
      });
      return true;
    }
    return false;
  }
  function cambio(ev) {
    var t = ev.target;
    if (t.matches('.js-pc-plat-f')) { filtroPlat_ = t.value; ctx_.pintar(); return true; }
    if (t.matches('.js-pc-estado')) {
      var fila = t.closest('[data-pc]'), id = fila && fila.getAttribute('data-pc');
      if (!id) return true;
      t.disabled = true;
      delete hist_[id];
      ctx_.api('guardarClientePlataformas', { cliente_id: id, estado: t.value }).then(function (r) {
        t.disabled = false;
        if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo guardar.', 'error'); ctx_.pintar(); return; }
        ctx_.aviso('Estado: ' + nombreEstado(t.value) + '.');
        ctx_.recargar();
      });
      return true;
    }
    return false;
  }
  function cerrarFicha() {
    var id = sel_;
    sel_ = '';
    ctx_.pintar();
    // El foco vuelve al nombre del cliente que estaba abierto: quien usa teclado no se pierde.
    var b = id && document.querySelector('#biblioteca-v2 tr[data-pc="' + id + '"] .js-pc-sel');
    if (b) b.focus();
  }
  // Flechas y Esc con la ficha abierta (no mientras se escribe en un campo ni con un formulario abierto).
  document.addEventListener('keydown', function (ev) {
    if (!sel_ || ev.altKey || ev.ctrlKey || ev.metaKey || !document.querySelector('#biblioteca-v2 .pc3-ficha')) return;
    if (document.querySelector('.sx2-drawer')) return;
    var t = ev.target;
    if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); moverFicha(ev.key === 'ArrowDown' ? 1 : -1); }
    else if (ev.key === 'Escape') { ev.preventDefault(); cerrarFicha(); }
  });
  var espera_ = null;
  function entrada(ev) {
    if (!ev.target.matches('.js-pc-busca')) return false;
    busca_ = ev.target.value;
    clearTimeout(espera_);
    espera_ = setTimeout(function () {
      ctx_.pintar();
      var j = document.getElementById('pc-busca');
      if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); }
    }, 220);
    return true;
  }

  window.SigsoPlatClientes = {
    conectar: function (ctx) { ctx_ = ctx; },
    // Botones de la cabecera para cada vista.
    acciones: function (vista, x) {
      if (!x || x.error || !x.acceso) return '';
      if (vista === 'plataformas') {
        return (x.acceso.administra ? U.boton({ texto: 'Equipo', icono: 'equipo', variante: 'fantasma', clase: 'js-pc-equipo' }) : '') +
          (x.acceso.edita ? U.boton({ texto: 'Agregar cliente', icono: 'mas', variante: 'primario', clase: 'js-pc-nuevo' }) : '');
      }
      return '';
    },
    html: function (vista, x) {
      if (!x) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
      if (x.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
      return '<div class="pc-vista">' + (vista === 'cruce' ? vistaCruce(x) : vistaClientes(x)) + '</div>';
    },
    click: click, cambio: cambio, entrada: entrada,
    // Desde el Resumen: abrir Clientes con la ficha de ese cliente y sin filtros que lo escondan.
    enfocar: function (id) {
      filtroEstado_ = filtroPlat_ = busca_ = ''; soloMios_ = false; sel_ = id || '';
      if (id && !hist_[id]) {
        hist_[id] = { cargando: true };
        ctx_.api('getHistorialClientePlataformas', { cliente_id: id }).then(function (r) {
          hist_[id] = r && r.ok ? r.data : { historial: [], actividad: null };
          if (sel_ === id && document.querySelector('#biblioteca-v2 .pc3-ficha')) ctx_.pintar();
        });
      }
    }
  };
})();
