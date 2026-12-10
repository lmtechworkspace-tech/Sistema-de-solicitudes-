/**
 * plataformas-trabajo-v2.js — Módulo Plataformas, etapa 3 (2026-12-09): Capacitaciones y Soporte.
 *
 * Dos vistas dentro de Plataformas › Clientes y plataformas (biblioteca-v2.js las monta):
 *   capacitaciones  cada capacitación contra un cliente: fecha, plataforma, tema, quién capacitó,
 *                   asistentes (asistió / evaluación) y certificados. Al marcarla realizada, el
 *                   cliente sube a «Capacitado».
 *   soporte         cada consulta atendida: cliente, canal, quién consultó, tema, resumen,
 *                   material enviado y n.º de ticket (obligatorio en Gestión Integral: las de
 *                   RLD ya están en la intranet).
 * Backend: backend/logica/plataformasTrabajo.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = null; // { api, aviso, recargar, pintar, datos(vista) }
  var filtroCap_ = 'todas', filtroSop_ = '', buscaCap_ = '', buscaSop_ = '', platCap_ = '', platSop_ = '';
  var TONO_CAP = { PROGRAMADA: 'info', REALIZADA: 'ok', CANCELADA: 'neutro' };
  var TONO_SOP = { PENDIENTE: 'alerta', RESUELTO: 'ok' };

  function d(v) { return ctx_ && ctx_.datos ? ctx_.datos(v) : null; }
  function hoy() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
  function mes() { return hoy().slice(0, 7); }
  function fecha(iso) {
    if (!iso) return '—';
    var x = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    return isNaN(x) ? '—' : x.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function nombreDe(lista, id) { var x = (lista || []).filter(function (e) { return e.id === id; })[0]; return x ? x.nombre : (id || '—'); }
  function persona(x, email) {
    var e = (x.equipo || []).filter(function (p) { return p.usuario_email === email; })[0];
    return e ? e.nombre : (email ? email.split('@')[0] : '—');
  }
  function opciones(lista, sel, vacio) {
    return (vacio ? '<option value="">' + U.esc(vacio) + '</option>' : '') + (lista || []).map(function (o) {
      return '<option value="' + U.esc(o.id) + '"' + (o.id === sel ? ' selected' : '') + '>' + U.esc(o.nombre) + '</option>';
    }).join('');
  }
  function opcionesClientes(x, sel) {
    return '<option value="">Elige el cliente…</option>' + (x.clientes || []).map(function (c) {
      return '<option value="' + U.esc(c.cliente_id) + '"' + (c.cliente_id === sel ? ' selected' : '') + '>' + U.esc(c.nombre) + '</option>';
    }).join('');
  }
  function opcionesEquipo(x, sel) {
    var lista = (x.equipo || []).slice();
    if (sel && !lista.some(function (p) { return p.usuario_email === sel; })) lista.push({ usuario_email: sel, nombre: sel });
    return lista.map(function (p) { return '<option value="' + U.esc(p.usuario_email) + '"' + (p.usuario_email === sel ? ' selected' : '') + '>' + U.esc(p.nombre) + '</option>'; }).join('');
  }
  function sinClientes(x) {
    return !(x.clientes || []).length ? U.card({ cuerpo: U.vacio({ icono: 'empresa', titulo: 'Primero carga los clientes',
      texto: 'Cada capacitación y cada consulta se anota contra un cliente. Trae la lista en Cruce de listas.',
      accion: U.boton({ texto: 'Ir al cruce de listas', icono: 'tendencia', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'cruce' } }) }) }) : '';
  }
  function texto(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  // --- Capacitaciones (plantilla 3.0, 2026-12-09) -------------------------------------------
  // Cabecera con frase; tres tarjetas cuyas partes suman (programadas, este mes, quién capacitó);
  // pestañas con su número y una tabla donde la primera columna dice cuándo y en qué está.
  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  var MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function sumarDias(iso, n) { var x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }
  function diaCorto(iso) { var x = new Date(iso + 'T12:00:00'); return isNaN(x) ? '—' : DIAS[x.getDay()] + ' ' + x.getDate() + ' ' + MESES[x.getMonth()]; }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function pill(tono, txt) { return '<span class="p4-pill p4-pill--' + tono + '">' + U.esc(txt) + '</span>'; }
  // Las programadas en cuatro grupos que no se pisan: suman el total de programadas.
  function grupoCap(c, h) {
    if (c.estado !== 'PROGRAMADA') return '';
    return c.fecha < h ? 'atrasadas' : c.fecha === h ? 'hoy' : c.fecha <= sumarDias(h, 7) ? 'semana' : 'despues';
  }
  function cuandoCap(c, h) {
    var g = grupoCap(c, h), hora = c.hora ? ' · ' + c.hora : '';
    if (c.estado === 'REALIZADA') return pill('ok', 'Realizada · ' + diaCorto(c.fecha));
    if (c.estado === 'CANCELADA') return pill('gr', 'Cancelada · ' + diaCorto(c.fecha));
    if (g === 'atrasadas') return pill('er', 'Sin cerrar · ' + diaCorto(c.fecha));
    if (g === 'hoy') return pill('am', 'Hoy' + hora);
    return pill('pr', diaCorto(c.fecha) + hora);
  }
  function tituloCaps(x) {
    if (!x || x.error || !x.capacitaciones) return null;
    var todas = x.capacitaciones, h = hoy(), m = mes();
    var atrasadas = todas.filter(function (c) { return grupoCap(c, h) === 'atrasadas'; });
    var prox = todas.filter(function (c) { return c.estado === 'PROGRAMADA' && c.fecha >= h; })
      .sort(function (a, b) { return (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')); });
    var realizadas = todas.filter(function (c) { return c.estado === 'REALIZADA' && c.fecha.slice(0, 7) === m; });
    var nMes = MESES_LARGO[Number(m.slice(5, 7)) - 1];
    var partes = [];
    if (realizadas.length) partes.push(plural(realizadas.length, 'realizada', 'realizadas') + ' en ' + nMes);
    if (prox.length) partes.push('la próxima es ' + (prox[0].fecha === h ? 'hoy' : 'el ' + diaCorto(prox[0].fecha)) + (prox[0].hora ? ' a las ' + prox[0].hora : '') + ' con ' + prox[0].cliente);
    var sub = partes.length ? partes.join('; ').replace(/\.$/, '') + '.' : 'Todavía no hay capacitaciones este mes.';
    if (atrasadas.length) return { titulo: plural(atrasadas.length, 'capacitación pasó sin cerrar', 'capacitaciones pasaron sin cerrar'), sub: 'Ciérralas con su asistencia para que el cliente pase a «Capacitado». ' + sub.charAt(0).toUpperCase() + sub.slice(1) };
    return { titulo: prox.length ? plural(prox.length, 'capacitación programada', 'capacitaciones programadas') : 'Sin capacitaciones programadas', sub: sub.charAt(0).toUpperCase() + sub.slice(1) };
  }
  function barraP4(partes, total) {
    return '<span class="p4-barra p4-barra--alta" aria-hidden="true">' + (total ? partes.filter(function (p) { return p.n; }).map(function (p) {
      return '<span style="width:' + (100 * p.n / total).toFixed(1) + '%;background:' + p.color + '"></span>';
    }).join('') : '') + '</span>';
  }
  function parteP4(p, activo) {
    var tag = p.v ? 'button type="button" class="p4-mat__parte js-pt-capf' + (activo ? ' es-activo' : '') + (p.alerta && p.n ? ' p4-mat__parte--er' : '') + '" data-v="' + p.v + '" aria-pressed="' + !!activo + '"' : 'div class="p4-mat__parte"';
    return '<' + tag + '><i style="background:' + p.color + '"></i><span>' + U.esc(p.txt) + (p.ayuda ? '<small>' + U.esc(p.ayuda) + '</small>' : '') + '</span><b>' + p.n + '</b></' + (p.v ? 'button' : 'div') + '>';
  }
  function vistaCaps(x) {
    var todas = x.capacitaciones || [];
    var h = hoy(), m = mes();
    var n = { atrasadas: 0, hoy: 0, semana: 0, despues: 0 };
    todas.forEach(function (c) { var g = grupoCap(c, h); if (g) n[g]++; });
    var programadas = n.atrasadas + n.hoy + n.semana + n.despues;
    var realizadasMes = todas.filter(function (c) { return c.estado === 'REALIZADA' && c.fecha.slice(0, 7) === m; });
    var inscritos = realizadasMes.reduce(function (s, c) { return s + c.asistentes.length; }, 0);
    var asistieron = realizadasMes.reduce(function (s, c) { return s + c.asistieron; }, 0);
    var certsMes = realizadasMes.reduce(function (s, c) { return s + c.asistentes.filter(function (a) { return a.certificado; }).length; }, 0);
    var vacio = sinClientes(x);
    // 1. Programadas: sin cerrar + hoy + próximos 7 días + más adelante.
    var partesProg = [{ txt: 'Sin cerrar', ayuda: 'ya pasaron', n: n.atrasadas, color: '#C2362B', v: 'atrasadas', alerta: true },
      { txt: 'Hoy', n: n.hoy, color: '#E0952F', v: 'proximas' }, { txt: 'Próximos 7 días', n: n.semana, color: '#0B6478', v: 'proximas' },
      { txt: 'Más adelante', n: n.despues, color: '#9DB8BE', v: 'proximas' }];
    var prog = '<section class="p4-card p4-mat sx2-entra" style="--i:1" aria-labelledby="pt-c-prog"><h2 id="pt-c-prog">Programadas</h2>' +
      '<div class="p4-mat__n"><b>' + programadas + '</b><span>' + (programadas === 1 ? 'capacitación' : 'capacitaciones') + '</span></div>' + barraP4(partesProg, programadas) +
      '<div class="p4-mat__partes">' + partesProg.map(function (p) { return parteP4(p, filtroCap_ === p.v); }).join('') + '</div></section>';
    // 2. Este mes: personas que asistieron + las que no, suman las inscritas.
    var nMes = MESES_LARGO[Number(m.slice(5, 7)) - 1];
    var partesMes = [{ txt: 'Asistieron', n: asistieron, color: '#0B6478' }, { txt: 'No asistieron', n: inscritos - asistieron, color: '#D5DCE1' }];
    var esteMes = '<section class="p4-card p4-mat sx2-entra" style="--i:2" aria-labelledby="pt-c-mes"><div class="p4-card__cab"><h2 id="pt-c-mes">Realizadas en ' + nMes + '</h2>' +
      (realizadasMes.length ? '<button type="button" class="sx2-enlace p4-mat__todas js-pt-capf" data-v="realizadas">Ver realizadas</button>' : '') + '</div>' +
      '<div class="p4-mat__n"><b>' + realizadasMes.length + '</b><span>' + (realizadasMes.length === 1 ? 'capacitación' : 'capacitaciones') + (inscritos ? ' · ' + plural(inscritos, 'persona inscrita', 'personas inscritas') : '') + '</span></div>' +
      (inscritos ? barraP4(partesMes, inscritos) + '<div class="p4-mat__partes">' + partesMes.map(function (p) { return parteP4(p); }).join('') + '</div>' : '') +
      '<p class="p4-mat__nota">' + (realizadasMes.length ? U.ico('medalla', 14) + ' ' + plural(certsMes, 'certificado emitido', 'certificados emitidos') + ' este mes.' : 'Cuando cierres una capacitación con su asistencia, aparece aquí.') + '</p></section>';
    // 3. Quién capacitó este mes: una barra por persona; suman las realizadas.
    var porQuien = {};
    realizadasMes.forEach(function (c) { porQuien[c.capacitador_email] = (porQuien[c.capacitador_email] || 0) + 1; });
    var gente = Object.keys(porQuien).map(function (e) { return { e: e, n: porQuien[e] }; }).sort(function (a, b) { return b.n - a.n; });
    var maxG = Math.max.apply(null, gente.map(function (g) { return g.n; }).concat([1]));
    var quien = '<section class="p4-card p4-mat sx2-entra" style="--i:3" aria-labelledby="pt-c-quien"><h2 id="pt-c-quien">Quién capacitó en ' + nMes + '</h2>' +
      (gente.length ? '<div class="p4-mat__plats">' + gente.map(function (g) {
        return '<div class="p4-mat__plat p4-mat__plat--fijo"><span class="p4-resp">' + U.avatar({ nombre: persona(x, g.e), email: g.e }, 'sm') + '<span>' + U.esc(persona(x, g.e)) + '</span></span>' +
          '<span class="p4-mat__pista"><span style="width:' + (100 * g.n / maxG).toFixed(1) + '%"></span></span><b>' + g.n + '</b></div>';
      }).join('') + '</div><p class="p4-mat__nota">Suman ' + realizadasMes.length + '.</p>' : '<p class="p4-mat__nota">Nadie todavía este mes.</p>') + '</section>';
    var cifras = '<div class="p4-mats">' + prog + esteMes + quien + '</div>';
    if (vacio) return cifras + vacio;
    // Lista: pestañas con su número, búsqueda y tabla.
    var FILTROS = [['proximas', 'Próximas', n.hoy + n.semana + n.despues], ['atrasadas', 'Sin cerrar', n.atrasadas],
      ['realizadas', 'Realizadas', todas.filter(function (c) { return c.estado === 'REALIZADA'; }).length], ['todas', 'Todas', todas.length]];
    var pestanas = '<div class="p4-tabs" role="tablist">' + FILTROS.map(function (f) {
      var activo = filtroCap_ === f[0];
      return '<button type="button" role="tab" class="p4-tab js-pt-capf' + (activo ? ' es-activo' : '') + (f[0] === 'atrasadas' && f[2] ? ' p4-tab--er' : '') + '" data-v="' + f[0] + '" aria-selected="' + activo + '">' + U.esc(f[1]) + ' <b>' + f[2] + '</b></button>';
    }).join('') + '</div>';
    var barra = '<div class="pc-barra"><input type="search" class="sx2-input js-pt-busca" data-vista="capacitaciones" id="pt-busca" placeholder="Buscar cliente, tema o asistente…" value="' + U.esc(buscaCap_) + '" />' +
      '<select class="sx2-input js-pt-plat" data-vista="capacitaciones" aria-label="Plataforma">' + opciones(x.plataformas, platCap_, 'Todas las plataformas') + '</select></div>';
    var q = texto(buscaCap_);
    var lista = todas.filter(function (c) {
      if (filtroCap_ === 'proximas' && !(c.estado === 'PROGRAMADA' && c.fecha >= h)) return false;
      if (filtroCap_ === 'atrasadas' && !(c.estado === 'PROGRAMADA' && c.fecha < h)) return false;
      if (filtroCap_ === 'realizadas' && c.estado !== 'REALIZADA') return false;
      if (platCap_ && c.plataforma !== platCap_) return false;
      if (q && texto(c.cliente + ' ' + c.tema + ' ' + c.asistentes.map(function (a) { return a.nombre; }).join(' ')).indexOf(q) === -1) return false;
      return true;
    });
    if (filtroCap_ === 'proximas') lista.reverse(); // la más cercana primero
    var filas = lista.map(function (c) {
      var atrasada = grupoCap(c, h) === 'atrasadas';
      var pct = c.asistentes.length ? Math.round(100 * c.asistieron / c.asistentes.length) : 0;
      return '<tr class="pd-fila js-pt-cap' + (atrasada ? ' pd-fila--venc' : '') + '" data-cap="' + U.esc(c.capacitacion_id) + '">' +
        '<td class="p4-td-plazo">' + cuandoCap(c, h) + '</td>' +
        '<td class="p4-td-ped"><button type="button" class="p4-ped"><b>' + U.esc(c.tema) + '</b><small>' + U.esc(c.cliente) + '</small></button></td>' +
        '<td class="p4-td-cli"><span class="p4-plat">' + U.esc(nombreDe(x.plataformas, c.plataforma)) + '</span></td>' +
        '<td class="p4-td-resp"><span class="p4-resp">' + U.avatar({ nombre: persona(x, c.capacitador_email), email: c.capacitador_email }, 'sm') + '<span>' + U.esc(persona(x, c.capacitador_email)) +
          '<small class="p4-resp__sub">' + U.esc(nombreDe(x.modalidades, c.modalidad)) + '</small></span></span></td>' +
        '<td class="p4-td-asis' + (c.asistentes.length ? '' : ' p4-td-asis--vacio') + '">' + (c.asistentes.length ? '<span class="p4-asis"><b>' + c.asistieron + ' de ' + c.asistentes.length + '</b>' +
          (c.estado === 'REALIZADA' ? '<span class="p4-asis__barra"><span style="width:' + pct + '%"></span></span>' : '<small>inscritos</small>') + '</span>' : '<span class="p4-nada">—</span>') + '</td></tr>';
    }).join('');
    var tabla = filas ? '<div class="pd-tabla-envoltura"><table class="p4-tabla"><thead><tr><th>Cuándo</th><th>Capacitación</th><th class="p4-td-cli">Plataforma</th><th class="p4-td-resp">Quién capacita</th><th class="p4-td-asis">Asistieron</th></tr></thead><tbody>' +
        filas + '</tbody></table></div><p class="p4-pie">' + lista.length + ' de ' + plural(todas.length, 'capacitación', 'capacitaciones') + '</p>'
      : U.vacio({ icono: 'equipo', titulo: todas.length ? 'Nada con esos filtros' : 'Todavía no hay capacitaciones', texto: todas.length ? 'Prueba con otra pestaña o borra la búsqueda.' : 'Usa «Nueva capacitación» para programar la primera.' });
    return cifras + '<section class="p4-card p4-lista sx2-entra" style="--i:4">' + pestanas + barra + tabla + '</section>';
  }

  function filaAsistente(a) {
    a = a || { asistio: true };
    return '<div class="pt-asis js-pt-asis" data-id="' + U.esc(a.asistente_id || '') + '">' +
      '<input class="sx2-input" data-k="nombre" placeholder="Nombre" maxlength="160" value="' + U.esc(a.nombre || '') + '" />' +
      '<input class="sx2-input" data-k="rut" placeholder="RUT" maxlength="14" value="' + U.esc(a.rut ? rutBonito(a.rut) : '') + '" />' +
      '<input class="sx2-input" data-k="cargo" placeholder="Cargo" maxlength="120" value="' + U.esc(a.cargo || '') + '" />' +
      '<input class="sx2-input" data-k="correo" type="email" placeholder="Correo" maxlength="160" value="' + U.esc(a.correo || '') + '" />' +
      '<input class="sx2-input" data-k="evaluacion" inputmode="numeric" placeholder="Eval. %" maxlength="4" value="' + (a.evaluacion === null || a.evaluacion === undefined ? '' : a.evaluacion) + '" />' +
      '<label class="pt-asistio"><input type="checkbox" data-k="asistio"' + (a.asistio ? ' checked' : '') + ' /> Asistió</label>' +
      (a.certificado ? '<button type="button" class="pt-cert js-pt-bajar" data-cert="' + U.esc(a.certificado.certificado_id) + '" title="Descargar certificado ' + U.esc(a.certificado.folio) + '">' + U.ico('medalla', 14) + ' ' + U.esc(a.certificado.folio) + '</button>'
        : '<button type="button" class="pt-quitar js-pt-quitar" title="Quitar">×</button>') +
      '</div>';
  }
  function rutBonito(r) { var p = String(r).split('-'); return p.length < 2 ? r : p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + p[1]; }

  function capForm(c, clienteId) {
    var x = d('capacitaciones');
    var nueva = !c;
    c = c || { fecha: hoy(), estado: 'PROGRAMADA', modalidad: 'MEET', capacitador_email: '', asistentes: [], cliente_id: clienteId || '' };
    var edita = x.acceso.edita;
    var conCerts = c.asistentes.some(function (a) { return a.certificado; });
    var campos =
      U.campo('Cliente', '<select class="sx2-input" name="cliente_id" required>' + opcionesClientes(x, c.cliente_id) + '</select>') +
      '<div class="pf-dos">' + U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" required value="' + U.esc(c.fecha) + '" />') +
      U.campo('Hora', '<input class="sx2-input" type="time" name="hora" value="' + U.esc(c.hora || '') + '" />') + '</div>' +
      '<div class="pf-dos">' + U.campo('Plataforma', '<select class="sx2-input" name="plataforma" required>' + opciones(x.plataformas, c.plataforma, 'Elige…') + '</select>') +
      U.campo('Modalidad', '<select class="sx2-input" name="modalidad">' + opciones(x.modalidades, c.modalidad) + '</select>') + '</div>' +
      U.campo('Tema', '<input class="sx2-input" name="tema" maxlength="200" required placeholder="Ej.: Ingreso de trabajadores y documentos" value="' + U.esc(c.tema || '') + '" />') +
      '<div class="pf-dos">' + U.campo('Quién capacitó', '<select class="sx2-input" name="capacitador_email">' + opcionesEquipo(x, c.capacitador_email) + '</select>') +
      U.campo('Estado', '<select class="sx2-input" name="estado">' + opciones(x.estados, c.estado) + '</select>') + '</div>' +
      '<label class="pt-check"><input type="checkbox" name="marcar_cliente" checked /> Al quedar realizada, dejar al cliente como «Capacitado» (si estaba por traspasar o cargado)</label>' +
      '<div class="pt-asis-caja"><span class="sx2-campo__et">Asistentes</span><div class="js-pt-asis-lista">' + c.asistentes.map(filaAsistente).join('') + '</div>' +
      '<button type="button" class="pf-desplegar js-pt-asis-mas">+ Agregar asistente</button>' +
      '<p class="sx2-tenue pf-det">El certificado se emite a quien asistió; si anotas la evaluación, se necesita 80 % o más.</p></div>' +
      U.campo('Notas', '<textarea class="sx2-input" name="notas" rows="2" maxlength="2000">' + U.esc(c.notas || '') + '</textarea>') +
      (!nueva && edita ? '<p class="pt-acciones-cap">' + (c.estado === 'REALIZADA' ? '<button type="button" class="pf-desplegar js-pt-emitir">' + U.ico('medalla', 14) + ' ' + (conCerts ? 'Emitir los que faltan' : 'Emitir certificados') + '</button>' : '') +
        '<button type="button" class="pf-eliminar js-pt-anular">Anular esta capacitación</button></p>' : '');
    U.formulario({
      titulo: nueva ? 'Nueva capacitación' : c.tema, ancho: true,
      subtitulo: nueva ? '' : '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(c.cliente) + ' · ' + fecha(c.fecha) + '</span>',
      campos: campos, boton: edita ? 'Guardar' : 'Cerrar', aviso: edita ? function (r) { return r.data && r.data.cliente_capacitado ? 'Guardada. El cliente quedó como «Capacitado».' : 'Capacitación guardada.'; } : '',
      alMontar: function (form) {
        var lista = form.querySelector('.js-pt-asis-lista');
        if (!lista.children.length && edita) lista.insertAdjacentHTML('beforeend', filaAsistente());
        if (!edita) form.querySelectorAll('input,select,textarea').forEach(function (el) { el.disabled = true; });
        form.addEventListener('click', function (ev) {
          var t = ev.target;
          if (t.closest('.js-pt-asis-mas')) { ev.preventDefault(); lista.insertAdjacentHTML('beforeend', filaAsistente()); lista.lastElementChild.querySelector('input').focus(); return; }
          if (t.closest('.js-pt-quitar')) { ev.preventDefault(); t.closest('.js-pt-asis').remove(); return; }
          var b = t.closest('.js-pt-bajar');
          if (b) { ev.preventDefault(); bajar(b.getAttribute('data-cert'), b); return; }
          if (t.closest('.js-pt-emitir')) {
            ev.preventDefault();
            ctx_.api('emitirCertificadosPlataformas', { capacitacion_id: c.capacitacion_id }).then(function (r) {
              if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
              ctx_.aviso(r.data.emitidos ? r.data.emitidos + (r.data.emitidos === 1 ? ' certificado emitido' : ' certificados emitidos') + '. Descárgalos desde cada asistente.' : 'No hay certificados nuevos que emitir.');
              cerrarCajon(form); ctx_.recargar();
            });
            return;
          }
          if (t.closest('.js-pt-anular')) {
            ev.preventDefault();
            if (!window.confirm('¿Anular la capacitación «' + c.tema + '»? Deja de contar en los reportes. Los certificados emitidos siguen siendo válidos.')) return;
            ctx_.api('guardarCapacitacionPlataformas', { capacitacion_id: c.capacitacion_id, anular: true }).then(function (r) {
              if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
              ctx_.aviso('Capacitación anulada.'); cerrarCajon(form); ctx_.recargar();
            });
          }
        });
      },
      enviar: function (datos, form) {
        if (!edita) return Promise.resolve({ ok: true });
        var asistentes = [].map.call(form.querySelectorAll('.js-pt-asis'), function (f) {
          var v = function (k) { var el = f.querySelector('[data-k="' + k + '"]'); return el.type === 'checkbox' ? el.checked : el.value.trim(); };
          return { asistente_id: f.getAttribute('data-id') || '', nombre: v('nombre'), rut: v('rut'), cargo: v('cargo'), correo: v('correo'), evaluacion: v('evaluacion'), asistio: v('asistio') };
        }).filter(function (a) { return a.nombre; });
        return ctx_.api('guardarCapacitacionPlataformas', {
          capacitacion_id: c.capacitacion_id || '', cliente_id: datos.cliente_id, fecha: datos.fecha, hora: datos.hora, plataforma: datos.plataforma,
          modalidad: datos.modalidad, tema: datos.tema, capacitador_email: datos.capacitador_email, estado: datos.estado, notas: datos.notas,
          marcar_cliente: !!form.querySelector('[name=marcar_cliente]').checked, asistentes: asistentes
        });
      },
      listo: function () { if (edita) ctx_.recargar(); }
    });
  }
  function cerrarCajon(form) {
    var dr = form.closest('.sx2-drawer'), b = dr && dr.querySelector('.js-sx2-drawer-cerrar');
    if (b) b.click();
  }
  function descargarPdf(base64, nombre) {
    var bin = atob(base64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    var a = document.createElement('a'); a.href = url; a.download = nombre || 'certificado.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function bajar(id, boton) {
    if (boton) boton.disabled = true;
    ctx_.aviso('Generando el certificado…', 'info');
    ctx_.api('descargarCertificadoPlataformas', { certificado_id: id }).then(function (r) {
      if (boton) boton.disabled = false;
      if (r && r.ok && r.data && r.data.pdf_base64) descargarPdf(r.data.pdf_base64, r.data.filename);
      else ctx_.aviso((r && r.message) || 'No se pudo generar el certificado.', 'error');
    });
  }

  // --- Soporte -------------------------------------------------------------------------------
  function vistaSoporte(x) {
    var todas = x.soporte || [];
    var m = mes();
    var delMes = todas.filter(function (s) { return s.fecha.slice(0, 7) === m; });
    var pendientes = todas.filter(function (s) { return s.estado === 'PENDIENTE'; });
    var clientesMes = {}; delMes.forEach(function (s) { clientesMes[s.cliente_id] = 1; });
    var conMaterial = delMes.filter(function (s) { return s.materiales.length; }).length;
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'comentario', tono: 'primario', etiqueta: 'Atenciones este mes', valor: delMes.length }) +
      U.kpi({ i: 1, icono: 'alerta', tono: pendientes.length ? 'alerta' : 'ok', etiqueta: 'Pendientes', valor: pendientes.length, unidad: 'por resolver', filtro: 'PENDIENTE', activo: filtroSop_ === 'PENDIENTE' }) +
      U.kpi({ i: 2, icono: 'empresa', tono: 'info', etiqueta: 'Clientes atendidos', valor: Object.keys(clientesMes).length, unidad: 'este mes' }) +
      U.kpi({ i: 3, icono: 'libro', tono: 'neutro', etiqueta: 'Con material enviado', valor: conMaterial, unidad: 'este mes' }) +
      '</div>';
    var vacio = sinClientes(x);
    if (vacio) return kpis + vacio;
    var chips = '<div class="pc-filtros sx2-entra" style="--i:2">' +
      U.chip({ texto: 'Todas', n: todas.length, activo: !filtroSop_, clase: 'js-pt-sopf', datos: { v: '' } }) +
      (x.estados || []).map(function (e) { return U.chip({ texto: e.nombre, n: todas.filter(function (s) { return s.estado === e.id; }).length, tono: TONO_SOP[e.id], activo: filtroSop_ === e.id, clase: 'js-pt-sopf', datos: { v: e.id } }); }).join('') + '</div>';
    var barra = '<div class="pc-barra sx2-entra" style="--i:3"><input type="search" class="sx2-input js-pt-busca" data-vista="soporte" id="pt-busca" placeholder="Buscar cliente, tema, ticket o quién consultó…" value="' + U.esc(buscaSop_) + '" />' +
      '<select class="sx2-input js-pt-plat" data-vista="soporte" aria-label="Plataforma">' + opciones(x.plataformas, platSop_, 'Todas las plataformas') + '</select></div>';
    var q = texto(buscaSop_);
    var lista = todas.filter(function (s) {
      if (filtroSop_ && s.estado !== filtroSop_) return false;
      if (platSop_ && s.plataforma !== platSop_) return false;
      if (q && texto(s.cliente + ' ' + s.tema + ' ' + s.ticket + ' ' + s.consulta_de + ' ' + s.resumen).indexOf(q) === -1) return false;
      return true;
    });
    var filas = lista.map(function (s) {
      return '<tr data-sop="' + U.esc(s.soporte_id) + '"><td class="pt-fecha">' + fecha(s.fecha) + '</td>' +
        '<td><button type="button" class="pc-nombre js-pt-sop">' + U.esc(s.tema) + '</button><span class="pc-rut">' + U.esc(s.cliente) + (s.consulta_de ? ' · ' + U.esc(s.consulta_de) : '') + '</span></td>' +
        '<td><span class="pc-plat pc-plat--' + s.plataforma.toLowerCase() + '">' + U.esc(nombreDe(x.plataformas, s.plataforma)) + '</span></td>' +
        '<td>' + U.esc(nombreDe(x.canales, s.canal)) + (s.ticket ? '<span class="pc-rut">Ticket ' + U.esc(s.ticket) + '</span>' : '') + '</td>' +
        '<td>' + (s.materiales.length ? s.materiales.map(function (mm) { return '<span class="pt-mat" title="' + U.esc(mm.titulo) + '">' + U.esc(mm.codigo) + '</span>'; }).join('') : '<span class="sx2-tenue">—</span>') + '</td>' +
        '<td>' + U.esc(persona(x, s.atendido_por)) + '</td>' +
        '<td>' + U.badge(nombreDe(x.estados, s.estado), TONO_SOP[s.estado]) + '</td></tr>';
    }).join('');
    return kpis + chips + barra + '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:4"><div class="bb-tabla-caja"><table class="bb-tabla pc-tabla"><thead><tr>' +
      '<th>Fecha</th><th>Consulta</th><th>Plataforma</th><th>Canal</th><th>Se envió</th><th>Atendió</th><th>Estado</th></tr></thead><tbody>' +
      (filas || '<tr><td colspan="7" class="sx2-tenue" style="text-align:center;padding:28px">' + (todas.length ? 'Nada con esos filtros.' : 'Todavía no hay atenciones. Usa «Nueva atención».') + '</td></tr>') +
      '</tbody></table></div><p class="pc-pie sx2-tenue">' + lista.length + ' de ' + todas.length + ' atenciones · Las de Gestión Integral llevan el n.º de ticket de la intranet de RLD.</p></section>';
  }

  function sopForm(s, clienteId) {
    var x = d('soporte');
    var nueva = !s;
    s = s || { fecha: hoy(), canal: 'WHATSAPP', estado: 'RESUELTO', materiales: [], cliente_id: clienteId || '' };
    var edita = x.acceso.edita;
    var lista = '<datalist id="pt-mats">' + (x.materiales || []).map(function (m) { return '<option value="' + U.esc(m.codigo) + '">' + U.esc(m.titulo) + '</option>'; }).join('') + '</datalist>';
    U.formulario({
      titulo: nueva ? 'Nueva atención' : s.tema, ancho: true,
      subtitulo: nueva ? '<span class="sx2-tenue" style="font-size:.8125rem">Las consultas de Gestión Integral ya van a la intranet de RLD: aquí solo el resumen y el n.º de ticket.</span>'
        : '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(s.cliente) + ' · ' + fecha(s.fecha) + '</span>',
      campos: U.campo('Cliente', '<select class="sx2-input" name="cliente_id" required>' + opcionesClientes(x, s.cliente_id) + '</select>') +
        '<div class="pf-dos">' + U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" value="' + U.esc(s.fecha) + '" />') +
        U.campo('Plataforma', '<select class="sx2-input" name="plataforma" required>' + opciones(x.plataformas, s.plataforma, 'Elige…') + '</select>') + '</div>' +
        '<div class="pf-dos">' + U.campo('Canal', '<select class="sx2-input" name="canal">' + opciones(x.canales, s.canal) + '</select>') +
        U.campo('N.º de ticket', '<input class="sx2-input" name="ticket" maxlength="40" value="' + U.esc(s.ticket || '') + '" />', 'Obligatorio en Gestión Integral.') + '</div>' +
        U.campo('Quién consultó', '<input class="sx2-input" name="consulta_de" maxlength="160" placeholder="Ej.: contratista, prevencionista del cliente…" value="' + U.esc(s.consulta_de || '') + '" />') +
        U.campo('Tema', '<input class="sx2-input" name="tema" maxlength="200" required value="' + U.esc(s.tema || '') + '" />') +
        U.campo('Resumen', '<textarea class="sx2-input" name="resumen" rows="3" maxlength="2000" placeholder="Qué preguntó y qué se le respondió">' + U.esc(s.resumen || '') + '</textarea>') +
        U.campo('Material enviado', '<input class="sx2-input" name="materiales" list="pt-mats" placeholder="Códigos de la Biblioteca, separados por coma (ej.: RLD-PV03, GDE-R1)" value="' +
          U.esc(s.materiales.map(function (m) { return m.codigo; }).join(', ')) + '" />' + lista, 'Así queda registrada la «información entregada».') +
        '<div class="pf-dos">' + U.campo('Atendió', '<select class="sx2-input" name="atendido_por">' + opcionesEquipo(x, s.atendido_por || '') + '</select>') +
        U.campo('Estado', '<select class="sx2-input" name="estado">' + opciones(x.estados, s.estado) + '</select>') + '</div>' +
        (!nueva && edita ? '<p><button type="button" class="pf-eliminar js-pt-sop-anular">Anular esta atención</button></p>' : ''),
      boton: edita ? 'Guardar' : 'Cerrar', aviso: edita ? 'Atención guardada.' : '',
      alMontar: function (form) {
        if (!edita) { form.querySelectorAll('input,select,textarea').forEach(function (el) { el.disabled = true; }); return; }
        if (nueva) { var at = form.querySelector('[name=atendido_por]'); if (at && !at.value && at.options.length) at.selectedIndex = 0; }
        var b = form.querySelector('.js-pt-sop-anular');
        if (b) b.addEventListener('click', function () {
          if (!window.confirm('¿Anular la atención «' + s.tema + '»? Deja de contar en los reportes.')) return;
          ctx_.api('guardarSoportePlataformas', { soporte_id: s.soporte_id, anular: true }).then(function (r) {
            if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
            ctx_.aviso('Atención anulada.'); cerrarCajon(form); ctx_.recargar();
          });
        });
      },
      enviar: function (datos) {
        if (!edita) return Promise.resolve({ ok: true });
        var mats = String(datos.materiales || '').split(/[,;\s]+/).map(function (c) { return c.trim().toUpperCase(); }).filter(Boolean);
        return ctx_.api('guardarSoportePlataformas', {
          soporte_id: s.soporte_id || '', cliente_id: datos.cliente_id, fecha: datos.fecha, plataforma: datos.plataforma, canal: datos.canal, ticket: datos.ticket,
          consulta_de: datos.consulta_de, tema: datos.tema, resumen: datos.resumen, materiales: mats, atendido_por: datos.atendido_por, estado: datos.estado
        });
      },
      listo: function () { if (edita) ctx_.recargar(); }
    });
  }

  // --- Eventos -------------------------------------------------------------------------------
  function porId(v, campo, id) { return ((d(v) || {})[v === 'soporte' ? 'soporte' : 'capacitaciones'] || []).filter(function (c) { return c[campo] === id; })[0]; }
  function click(ev) {
    var t = ev.target;
    var k = t.closest('.sx2-kpi--clic[data-filtro]');
    if (k && t.closest('.pt-vista--capacitaciones')) { var f = k.getAttribute('data-filtro'); filtroCap_ = filtroCap_ === f ? 'todas' : f; ctx_.pintar(); return true; }
    if (k && t.closest('.pt-vista--soporte')) { var g = k.getAttribute('data-filtro'); filtroSop_ = filtroSop_ === g ? '' : g; ctx_.pintar(); return true; }
    var cf = t.closest('.js-pt-capf'); if (cf) { filtroCap_ = cf.getAttribute('data-v'); ctx_.pintar(); return true; }
    var sf = t.closest('.js-pt-sopf'); if (sf) { filtroSop_ = sf.getAttribute('data-v'); ctx_.pintar(); return true; }
    if (t.closest('.js-pt-cap-nueva')) { capForm(null); return true; }
    if (t.closest('.js-pt-sop-nueva')) { sopForm(null); return true; }
    var fc = t.closest('[data-cap]'); if (fc && t.closest('.js-pt-cap')) { var c = porId('capacitaciones', 'capacitacion_id', fc.getAttribute('data-cap')); if (c) capForm(c); return true; }
    var fs = t.closest('[data-sop]'); if (fs && t.closest('.js-pt-sop')) { var s = porId('soporte', 'soporte_id', fs.getAttribute('data-sop')); if (s) sopForm(s); return true; }
    return false;
  }
  function cambio(ev) {
    var t = ev.target;
    if (!t.matches('.js-pt-plat')) return false;
    if (t.getAttribute('data-vista') === 'soporte') platSop_ = t.value; else platCap_ = t.value;
    ctx_.pintar();
    return true;
  }
  var espera_ = null;
  function entrada(ev) {
    var t = ev.target;
    if (!t.matches('.js-pt-busca')) return false;
    if (t.getAttribute('data-vista') === 'soporte') buscaSop_ = t.value; else buscaCap_ = t.value;
    clearTimeout(espera_);
    espera_ = setTimeout(function () {
      ctx_.pintar();
      var j = document.getElementById('pt-busca');
      if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); }
    }, 220);
    return true;
  }

  window.SigsoPlatTrabajo = {
    conectar: function (ctx) { ctx_ = ctx; },
    // Plantilla 3.0: Capacitaciones da su frase de cabecera.
    titulo: function (vista, x) { return vista === 'capacitaciones' ? tituloCaps(x) : null; },
    acciones: function (vista, x) {
      if (!x || x.error || !x.acceso || !x.acceso.edita) return '';
      return vista === 'soporte' ? U.boton({ texto: 'Nueva atención', icono: 'mas', variante: 'primario', clase: 'js-pt-sop-nueva' })
        : U.boton({ texto: 'Nueva capacitación', icono: 'mas', variante: 'primario', clase: 'js-pt-cap-nueva' });
    },
    html: function (vista, x) {
      if (!x) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
      if (x.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
      return '<div class="pc-vista pt-vista--' + vista + '">' + (vista === 'soporte' ? vistaSoporte(x) : vistaCaps(x)) + '</div>';
    },
    click: click, cambio: cambio, entrada: entrada,
    // Desde Ctrl K o la ficha del cliente: una capacitación o atención nueva con el cliente ya elegido.
    // Devuelve false si los datos de esa vista todavía no llegan (quien llama espera y reintenta).
    nueva: function (vista, clienteId) {
      var x = d(vista);
      if (!x || x.error || !x.acceso || !x.acceso.edita) return false;
      if (vista === 'soporte') sopForm(null, clienteId); else capForm(null, clienteId);
      return true;
    }
  };
})();
