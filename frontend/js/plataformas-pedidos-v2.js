/**
 * plataformas-pedidos-v2.js — Plataformas 2.0, etapa 1 (2026-12-09): la puerta de entrada.
 *
 * Todo lo que se le pide al Departamento de Plataformas entra como pedido. Vistas (biblioteca-v2.js las monta):
 *   midia        Mi día: lo que toca hoy según el rol (encargada, equipo, practicante; gerencia mira).
 *   nuevopedido  los 9 tipos con su plazo; cada uno pide sus datos. El equipo registra lo que llega
 *                de un cliente por WhatsApp, correo, llamada o en persona.
 *   bandejaped   la bandeja del departamento: sin asignar, míos, vencidos, por revisar…; la ficha del
 *                pedido tiene sus pasos, sus acciones y su historia.
 *   mispedidos   lo que pidió cada persona de SIGSO: en qué va, responder preguntas y confirmar.
 *   tipospedido  Configuración › Tipos y plazos (la encargada los cambia).
 * Backend: backend/logica/plataformasPedidos.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = null; // { api, aviso, datos, guardar, pintar, ir }
  // ficha_: { id, d } con la ficha en un cajón; { id, alLado: true } con la ficha al lado de la Bandeja.
  var filtro_ = 'abiertos', busca_ = '', tipoF_ = '', ficha_ = null, sel_ = null;
  // Plantilla 3.0: toda pastilla lleva punto y palabra; el color dice lo mismo que la palabra.
  var TONO_ESTADO = { RECIBIDO: 'am', ASIGNADO: 'pr', EN_CURSO: 'pr', ESPERANDO: 'gr', ESCALADO: 'gr', POR_REVISAR: 'pr', RESUELTO: 'ok', CERRADO: 'gr', CANCELADO: 'gr' };
  var TONO_PLAZO = { er: 'er', am: 'am', ok: 'ok', gris: 'gr', fin: 'gr' };
  // Los abiertos en cuatro grupos que no se pisan (los mismos de «Hoy»): suman el total.
  var GRUPOS = [
    ['venc', 'Atrasados', '#C2362B'], ['hoy', 'Vencen hoy', '#E0952F'], ['plazo', 'En plazo', '#0B6478'], ['detenidos', 'Plazo detenido', '#B8C2CC']
  ];
  function grupo(p) { var pl = p.plazo || {}; return pl.vencido ? 'venc' : pl.tono === 'gris' ? 'detenidos' : pl.hoy ? 'hoy' : 'plazo'; }
  function pill(tono, txt) { return '<span class="p4-pill p4-pill--' + tono + '">' + U.esc(txt) + '</span>'; }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function unirY(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; }
  // La ficha va al lado de la lista solo si hay ancho para las dos.
  function alLado() { return !!(window.matchMedia && window.matchMedia('(min-width: 1280px)').matches); }
  var ABIERTOS = ['RECIBIDO', 'ASIGNADO', 'EN_CURSO', 'ESPERANDO', 'ESCALADO', 'POR_REVISAR'];
  var DETENIDOS = ['ESPERANDO', 'ESCALADO'];

  var enfocar_ = null;
  function x_() { return ctx_ && ctx_.datos ? ctx_.datos() : null; }
  function abierto(p) { return ABIERTOS.indexOf(p.estado) !== -1; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function nombreEstado(x, id) { var e = (x.estados || []).filter(function (s) { return s.id === id; })[0]; return e ? e.nombre : id; }
  function nombrePlat(x, id) { var e = (x.plataformas || []).filter(function (s) { return s.id === id; })[0]; return e ? e.nombre : (id || ''); }
  function tipoDe(x, id) { return (x.tipos || []).filter(function (t) { return t.id === id; })[0] || null; }
  function horas(h) {
    if (h === null || h === undefined || h === '') return 'Sin plazo fijo';
    h = Number(h);
    if (h % 9 === 0) { var d = h / 9; return d + (d === 1 ? ' día hábil' : ' días hábiles'); }
    return h + ' h hábiles';
  }
  function cuando(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function soyYo(x, email) { return !!email && (x.acceso.correos || []).indexOf(String(email).toLowerCase()) !== -1; }
  function plazoHtml(p) {
    var pl = p.plazo || {};
    return pl.texto ? pill(TONO_PLAZO[pl.tono] || 'gr', pl.texto) : '';
  }
  function estadoHtml(x, p) { return pill(TONO_ESTADO[p.estado] || 'gr', nombreEstado(x, p.estado)); }
  function quePide(x, p) {
    return [p.tipo_nombre, p.cliente, p.plataforma ? nombrePlat(x, p.plataforma) : ''].filter(Boolean).join(' · ');
  }

  // --- Mi día ----------------------------------------------------------------------------------
  function filaCorta(x, p) {
    return '<li><button type="button" class="pd-item js-pd-abrir" data-ped="' + U.esc(p.pedido_id) + '">' +
      '<span class="pd-item__num">' + U.esc(p.numero) + '</span>' +
      '<span class="pd-item__txt"><b>' + U.esc(p.titulo) + '</b><small>' + U.esc(quePide(x, p)) + (p.responsable ? ' · ' + U.esc(p.responsable) : '') + '</small></span>' +
      plazoHtml(p) + '</button></li>';
  }
  function lista(x, items, vacioTxt) {
    if (!items.length) return '<p class="pd-nada">' + U.esc(vacioTxt) + '</p>';
    return '<ul class="pd-lista">' + items.map(function (p) { return filaCorta(x, p); }).join('') + '</ul>';
  }
  function vistaMiDia(x) {
    var a = x.acceso, b = x.bandeja || [];
    var ab = b.filter(abierto);
    var sinAsignar = ab.filter(function (p) { return !p.responsable_email; });
    var vencidos = ab.filter(function (p) { return p.plazo && p.plazo.vencido; });
    var porRevisar = ab.filter(function (p) { return p.estado === 'POR_REVISAR'; });
    var sem = x.semana || { recibidos: 0, respondidos: 0, a_tiempo: 0, origen: {} };
    var pctTiempo = sem.respondidos ? Math.round(100 * sem.a_tiempo / sem.respondidos) : null;
    if (a.rol === 'ENCARGADA' || a.rol === 'GERENCIA') {
      var atencion = porRevisar.concat(sinAsignar.filter(function (p) { return porRevisar.indexOf(p) === -1; }))
        .concat(vencidos.filter(function (p) { return porRevisar.indexOf(p) === -1 && sinAsignar.indexOf(p) === -1; }));
      var kpis = '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'bandeja', tono: sinAsignar.length ? 'alerta' : 'neutro', etiqueta: 'Sin asignar', valor: sinAsignar.length, unidad: 'pedidos' }) +
        U.kpi({ i: 1, icono: 'reloj', tono: vencidos.length ? 'critico' : 'ok', etiqueta: 'Vencidos', valor: vencidos.length, unidad: 'fuera de plazo' }) +
        U.kpi({ i: 2, icono: 'ojo', tono: porRevisar.length ? 'info' : 'neutro', etiqueta: 'Por revisar', valor: porRevisar.length, unidad: 'esperan tu visto bueno' }) +
        U.kpi({ i: 3, icono: 'tendencia', tono: pctTiempo === null ? 'neutro' : pctTiempo >= 90 ? 'ok' : 'alerta', etiqueta: 'Respondidos a tiempo',
          valor: pctTiempo === null ? '—' : pctTiempo, sufijo: pctTiempo === null ? '' : ' %', unidad: 'esta semana · ' + sem.recibidos + ' recibidos' }) +
        '</div>';
      var gente = (x.equipo || []).map(function (e) {
        var suyos = ab.filter(function (p) { return p.responsable_email === e.usuario_email; });
        var venc = suyos.filter(function (p) { return p.plazo && p.plazo.vencido; }).length;
        return '<li class="pd-persona">' + U.persona({ nombre: e.nombre, email: e.usuario_email, cargo: e.rol === 'PRACTICANTE' ? 'Practicante' : e.rol === 'ENCARGADA' ? 'Encargada' : 'Equipo' }) +
          '<span class="pd-persona__n"><b>' + suyos.length + '</b> abiertos' + (venc ? ' · <span class="pd-rojo">' + venc + ' vencidos</span>' : '') + '</span></li>';
      }).join('');
      var origen = sem.origen || {};
      var canales = (x.canales || []).map(function (c) { return [c.nombre, origen[c.id] || 0]; }).concat([['Desde SIGSO', origen.SIGSO || 0]]);
      var maxO = Math.max.apply(null, canales.map(function (c) { return c[1]; }).concat([1]));
      return kpis + '<div class="sx2-grid">' +
        U.card({ i: 4, clase: 'sx2-col-8', titulo: a.rol === 'GERENCIA' ? 'Lo que necesita atención' : 'Necesita tu atención', icono: 'alerta',
          accion: { texto: 'Ver la bandeja', clase: 'js-bb-ir', datos: { vista: 'bandejaped' } },
          cuerpo: lista(x, atencion.slice(0, 8), 'Nada pendiente: todo está asignado y en plazo.') }) +
        U.card({ i: 5, clase: 'sx2-col-4', titulo: 'El equipo hoy', icono: 'equipo', cuerpo: gente ? '<ul class="pd-gente">' + gente + '</ul>' : '<p class="pd-nada">Agrega al equipo en Formación del equipo.</p>' }) +
        U.card({ i: 6, clase: 'sx2-col-12', titulo: 'Por dónde llegan los pedidos', sub: 'esta semana', icono: 'grafico',
          cuerpo: '<ul class="pd-barras">' + canales.map(function (c) {
            return '<li><span>' + U.esc(c[0]) + '</span><span class="pd-barras__pista"><span style="width:' + Math.round(100 * c[1] / maxO) + '%"></span></span><b>' + c[1] + '</b></li>';
          }).join('') + '</ul>' }) +
        '</div>';
    }
    // Equipo y practicante: lo suyo primero.
    var mios = ab.filter(function (p) { return soyYo(x, p.responsable_email); });
    var hoy = mios.filter(function (p) { return p.plazo && (p.plazo.hoy || p.plazo.vencido); });
    var esperando = mios.filter(function (p) { return DETENIDOS.indexOf(p.estado) !== -1; });
    var kpisE = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'tareas', tono: 'primario', etiqueta: 'Tus pedidos abiertos', valor: mios.length, unidad: 'asignados a ti' }) +
      U.kpi({ i: 1, icono: 'reloj', tono: hoy.length ? 'alerta' : 'ok', etiqueta: 'Vencen hoy o ya vencieron', valor: hoy.length, unidad: 'pedidos' }) +
      U.kpi({ i: 2, icono: 'pausado', tono: 'neutro', etiqueta: 'Detenidos', valor: esperando.length, unidad: 'esperando al cliente o escalados' }) +
      (a.rol === 'PRACTICANTE' ? U.kpi({ i: 3, icono: 'ojo', tono: 'info', etiqueta: 'Por revisar', valor: mios.filter(function (p) { return p.estado === 'POR_REVISAR'; }).length, unidad: 'esperan a la encargada' })
        : U.kpi({ i: 3, icono: 'bandeja', tono: sinAsignar.length ? 'alerta' : 'neutro', etiqueta: 'Sin asignar', valor: sinAsignar.length, unidad: 'puedes tomarlos' })) +
      '</div>';
    return kpisE + '<div class="sx2-grid">' +
      U.card({ i: 4, clase: 'sx2-col-8', titulo: 'Lo tuyo, por orden de plazo', icono: 'tareas', cuerpo: lista(x, mios, 'No tienes pedidos abiertos.') }) +
      (a.rol === 'PRACTICANTE'
        ? U.card({ i: 5, clase: 'sx2-col-4', titulo: 'Cómo funciona', icono: 'info', cuerpo: '<p class="pd-ayuda">Lo que resuelves queda <b>por revisar</b> hasta el visto bueno de la encargada. Cuando te habilites en una plataforma (Mi formación › Por plataforma), cierras sus pedidos por tu cuenta.</p>' })
        : U.card({ i: 5, clase: 'sx2-col-4', titulo: 'Sin asignar', icono: 'bandeja', cuerpo: lista(x, sinAsignar.slice(0, 6), 'Nada sin asignar.') })) +
      '</div>';
  }

  // --- Nuevo pedido -------------------------------------------------------------------------------
  function vistaNuevo(x) {
    var tipos = (x.tipos || []).filter(function (t) { return t.activo; });
    return '<div class="pd-tipos sx2-entra" style="--i:1">' + tipos.map(function (t, i) {
      return '<button type="button" class="pd-tipo js-pd-tipo" data-tipo="' + U.esc(t.id) + '" style="--i:' + i + '">' +
        '<span class="pd-tipo__ico">' + U.ico(t.icono, 20) + '</span>' +
        '<span class="pd-tipo__nombre">' + U.esc(t.nombre) + '</span>' +
        '<span class="pd-tipo__desc">' + U.esc(t.descripcion) + '</span>' +
        '<span class="pd-tipo__plazo">Respuesta en ' + U.esc(horas(t.respuesta)) + (t.cierre ? '<br>Listo en ' + U.esc(horas(t.cierre)) : '<br>' + U.esc(t.textoCierre)) + '</span>' +
        '</button>';
    }).join('') + '</div>' +
    '<p class="pd-pie sx2-entra" style="--i:2">' + U.ico('info', 14) + ' Los plazos corren en horario hábil (lunes a viernes, 9:00 a 18:00) y se detienen mientras se espera al cliente.</p>';
  }
  function control(c) {
    var n = 'c_' + c.clave, req = c.obligatorio ? ' required' : '';
    if (c.tipo === 'area') return '<textarea class="sx2-input" name="' + n + '" rows="3" placeholder="' + U.esc(c.ayuda) + '"' + req + '></textarea>';
    if (c.tipo === 'fecha') return '<input class="sx2-input" type="date" name="' + n + '"' + req + ' />';
    if (c.tipo === 'numero') return '<input class="sx2-input" type="number" min="0" name="' + n + '" />';
    if (c.tipo === 'opcion') return '<select class="sx2-input" name="' + n + '"' + req + '><option value="">Elige…</option>' + c.opciones.map(function (o) { return '<option>' + U.esc(o) + '</option>'; }).join('') + '</select>';
    if (c.tipo === 'multi') return '<span class="pd-multi">' + c.opciones.map(function (o) {
      return '<label class="pd-check"><input type="checkbox" data-multi="' + U.esc(c.clave) + '" value="' + U.esc(o) + '" /> ' + U.esc(o) + '</label>';
    }).join('') + '</span>';
    return '<input class="sx2-input" name="' + n + '" placeholder="' + U.esc(c.ayuda) + '"' + req + ' />';
  }
  function et(txt, oblig) { return txt + (oblig ? ' *' : ''); }
  function formNuevo(tipoId) {
    var x = x_();
    var t = tipoDe(x, tipoId);
    if (!t) return;
    var equipo = x.acceso.equipo;
    var verCliente = t.cliente !== 'no';
    var verPlat = t.id !== 'ALTA';
    var campos =
      (equipo ? '<label class="pd-porcliente"><input type="checkbox" name="por_cliente" value="1" checked /> <span><b>Llegó de un cliente</b><small>Lo registras tú por él (WhatsApp, correo, llamada o en persona). Si lo pides tú, desmárcalo.</small></span></label>' +
        '<div class="pd-dos js-pd-cliente-extra">' +
          U.campo('Por dónde llegó *', '<select class="sx2-input" name="canal"><option value="">Elige…</option>' + (x.canales || []).map(function (c) { return '<option value="' + U.esc(c.id) + '">' + U.esc(c.nombre) + '</option>'; }).join('') + '</select>') +
          U.campo('Quién lo pidió *', '<input class="sx2-input" name="contacto" placeholder="Nombre y teléfono" />') +
        '</div>' : '') +
      (verCliente ? U.campo(et('Cliente', t.cliente === 'lista' || t.cliente === 'nuevo'),
        '<input class="sx2-input" name="cliente_nombre" list="pd-clientes" autocomplete="off" placeholder="' + (t.cliente === 'nuevo' ? 'Nombre del cliente o posible cliente' : 'Escribe para buscar…') + '" />' +
        '<datalist id="pd-clientes">' + (x.clientes || []).map(function (c) { return '<option value="' + U.esc(c.nombre) + '"></option>'; }).join('') + '</datalist>') : '') +
      (verPlat ? U.campo(et('Plataforma', t.plataforma), '<select class="sx2-input" name="plataforma"><option value="">' + (t.plataforma ? 'Elige…' : 'No aplica') + '</option>' +
        (x.plataformas || []).map(function (p) { return '<option value="' + U.esc(p.id) + '">' + U.esc(p.nombre) + '</option>'; }).join('') + '</select>') : '') +
      U.campo('Qué necesitas *', '<input class="sx2-input" name="titulo" maxlength="160" placeholder="En pocas palabras" />') +
      t.campos.map(function (c) { return c.tipo === 'multi' ? '<div class="sx2-campo"><span class="sx2-campo__et">' + U.esc(et(c.etiqueta, c.obligatorio)) + '</span>' + control(c) + '</div>' : U.campo(et(c.etiqueta, c.obligatorio), control(c)); }).join('') +
      U.campo('Detalle', '<textarea class="sx2-input" name="detalle" rows="3" placeholder="Lo que ayude a resolverlo"></textarea>') +
      U.campo('Enlace', '<input class="sx2-input" name="enlace" placeholder="Captura, documento o conversación (opcional)" />') +
      '<p class="pd-ayuda">' + U.ico('reloj', 14) + ' Primera respuesta en ' + U.esc(horas(t.respuesta)) + ' · ' + U.esc(t.cierre ? 'listo en ' + horas(t.cierre) : t.textoCierre) + '.</p>';
    U.formulario({
      titulo: t.nombre, subtitulo: '<span class="bb3-sub">' + U.esc(t.descripcion) + '</span>', campos: campos, boton: 'Enviar pedido', ocupado: 'Enviando…',
      alMontar: function (form) {
        var chk = form.querySelector('[name=por_cliente]');
        var extra = form.querySelector('.js-pd-cliente-extra');
        if (chk && extra) { var f = function () { extra.hidden = !chk.checked; }; chk.addEventListener('change', f); f(); }
      },
      preparar: function (d, form) {
        var campos = {};
        t.campos.forEach(function (c) {
          if (c.tipo === 'multi') campos[c.clave] = [].slice.call(form.querySelectorAll('[data-multi="' + c.clave + '"]:checked')).map(function (el) { return el.value; });
          else if (d['c_' + c.clave] !== undefined) campos[c.clave] = d['c_' + c.clave];
        });
        var cli = (x.clientes || []).filter(function (c) { return norm(c.nombre) === norm(d.cliente_nombre); })[0];
        var por = !!(form.querySelector('[name=por_cliente]') && form.querySelector('[name=por_cliente]').checked);
        return { tipo: t.id, titulo: d.titulo, detalle: d.detalle, enlace: d.enlace, plataforma: d.plataforma || '', campos: campos,
          cliente_id: cli ? cli.cliente_id : '', cliente_nombre: cli ? '' : (d.cliente_nombre || ''),
          por_cliente: por, canal: por ? d.canal : '', contacto: por ? d.contacto : '' };
      },
      enviar: function (datos) { return ctx_.api('crearPedidoPlataformas', datos); },
      aviso: function (r) { var d = r.data || {}; return 'Pedido ' + d.numero + ' enviado' + (d.responsable ? ': lo recibe ' + d.responsable : ' al departamento') + '.'; },
      listo: function (r) {
        refrescar(function () { ctx_.ir(equipo && x.acceso.rol !== 'GERENCIA' ? 'bandejaped' : 'mispedidos'); abrirFicha((r.data || {}).pedido_id); });
      }
    });
  }

  // --- Bandeja ---------------------------------------------------------------------------------
  // [id, nombre, prueba, oculto]: los ocultos no son pestaña; se eligen desde el reparto de arriba.
  var FILTROS = [
    ['abiertos', 'Abiertos', abierto],
    ['sin', 'Sin asignar', function (p) { return abierto(p) && !p.responsable_email; }],
    ['mios', 'Míos', function (p, x) { return abierto(p) && soyYo(x, p.responsable_email); }],
    ['venc', 'Atrasados', function (p) { return abierto(p) && grupo(p) === 'venc'; }],
    ['revisar', 'Por revisar', function (p) { return p.estado === 'POR_REVISAR'; }],
    ['resueltos', 'Resueltos y cerrados', function (p) { return !abierto(p); }],
    ['hoy', 'Vencen hoy', function (p) { return abierto(p) && grupo(p) === 'hoy'; }, true],
    ['plazo', 'En plazo', function (p) { return abierto(p) && grupo(p) === 'plazo'; }, true],
    ['detenidos', 'Plazo detenido', function (p) { return abierto(p) && grupo(p) === 'detenidos'; }, true]
  ];
  // Cabecera 3.0 de la Bandeja: una frase con lo que importa, no un título.
  function tituloBandeja(x) {
    if (!x || x.error || !x.acceso) return null;
    var ab = (x.bandeja || []).filter(abierto);
    var n = { venc: 0, hoy: 0, plazo: 0, detenidos: 0 };
    ab.forEach(function (p) { n[grupo(p)]++; });
    var sin = ab.filter(function (p) { return !p.responsable_email; }).length;
    var rev = ab.filter(function (p) { return p.estado === 'POR_REVISAR'; }).length;
    var partes = [];
    if (n.venc) partes.push(plural(n.venc, 'atrasado', 'atrasados'));
    if (n.hoy) partes.push(plural(n.hoy, 'vence hoy', 'vencen hoy'));
    if (sin) partes.push(sin + ' sin asignar');
    if (rev && x.acceso.encarga) partes.push(rev + ' por revisar');
    return {
      titulo: ab.length ? plural(ab.length, 'pedido abierto', 'pedidos abiertos') : 'Sin pedidos abiertos',
      sub: !ab.length ? 'Cuando alguien pida algo al departamento, aparece aquí.' : partes.length ? 'De ellos, ' + unirY(partes) + '.' : 'Todos van en plazo.'
    };
  }
  // El reparto de los abiertos: una barra y cuatro grupos que suman el total; cada grupo filtra la lista.
  function repartoHtml(x, ab) {
    var n = { venc: 0, hoy: 0, plazo: 0, detenidos: 0 };
    ab.forEach(function (p) { n[grupo(p)]++; });
    var barra = ab.length ? GRUPOS.filter(function (g) { return n[g[0]]; }).map(function (g) {
      return '<span style="width:' + (100 * n[g[0]] / ab.length).toFixed(1) + '%;background:' + g[2] + '"></span>';
    }).join('') : '';
    return '<section class="p4-card p4-reparto sx2-entra" style="--i:1" aria-label="Cómo van los pedidos abiertos">' +
      '<div class="p4-reparto__cab"><span class="p4-reparto__n">' + ab.length + '</span><span class="p4-reparto__de">' + (ab.length === 1 ? 'pedido abierto' : 'pedidos abiertos') + ', por su plazo</span></div>' +
      '<span class="p4-barra p4-barra--alta" aria-hidden="true">' + barra + '</span>' +
      '<div class="p4-reparto__grupos">' + GRUPOS.map(function (g) {
        return '<button type="button" class="p4-grupo js-pd-f' + (filtro_ === g[0] ? ' es-activo' : '') + (g[0] === 'venc' && n.venc ? ' p4-grupo--er' : '') + '" data-v="' + g[0] + '" aria-pressed="' + (filtro_ === g[0]) + '">' +
          '<i style="background:' + g[2] + '"></i><span>' + g[1] + '</span><b>' + n[g[0]] + '</b></button>';
      }).join('') + '</div></section>';
  }
  function filaBandeja(x, p, sel) {
    var plat = p.plataforma ? '<span class="p4-plat">' + U.esc(nombrePlat(x, p.plataforma)) + '</span>' : '';
    var origen = p.por_cliente ? ((x.canales || []).filter(function (c) { return c.id === p.canal; })[0] || {}).nombre || '' : 'pidió ' + (p.solicitante || '');
    return '<tr class="js-pd-abrir pd-fila' + (p.plazo && p.plazo.vencido && abierto(p) ? ' pd-fila--venc' : '') + (sel ? ' es-sel' : '') + '" data-ped="' + U.esc(p.pedido_id) + '"' + (sel ? ' aria-current="true"' : '') + '>' +
      '<td class="p4-td-plazo">' + (abierto(p) ? plazoHtml(p) : estadoHtml(x, p)) + '</td>' +
      '<td class="p4-td-ped"><button type="button" class="p4-ped"><span class="p4-ped__num">' + U.esc(p.numero) + ' · ' + U.esc(p.tipo_nombre || '') + '</span>' +
        '<b>' + U.esc(p.titulo) + '</b><small>' + U.esc(origen) + '</small></button></td>' +
      '<td class="p4-td-cli">' + (p.cliente ? '<span class="p4-cli">' + U.esc(p.cliente) + '</span>' : '<span class="p4-nada">—</span>') + plat + '</td>' +
      '<td class="p4-td-resp">' + (p.responsable ? '<span class="p4-resp">' + U.avatar({ nombre: p.responsable, email: p.responsable_email }, 'sm') + '<span>' + U.esc(p.responsable) + '</span></span>' : pill('am', 'Sin asignar')) + '</td>' +
      '<td class="p4-td-est">' + (abierto(p) ? estadoHtml(x, p) : '') + '</td></tr>';
  }
  // La ficha al lado: la misma ficha del cajón, con su cabecera y la barra del plazo.
  function fichaLado(x, p) {
    var pl = p.plazo || {};
    var barra = abierto(p) && pl.pct !== undefined && pl.tono !== 'gris' ? '<div class="p4-fplazo"><span class="p4-fplazo__barra p4-fplazo--' + (TONO_PLAZO[pl.tono] || 'gr') + '"><span style="width:' + Math.max(2, Math.min(100, pl.pct || 0)) + '%"></span></span>' +
      '<small>' + (pl.vencido ? 'Se pasó del plazo' : (pl.pct || 0) + ' % del plazo ya usado') + '</small></div>' : '';
    return '<aside class="p4-card p4-ficha sx2-entra" style="--i:3" aria-label="Ficha del pedido ' + U.esc(p.numero) + '">' +
      '<div class="p4-ficha__cab"><span class="p4-ped__num">' + U.esc(p.numero) + ' · ' + U.esc(p.tipo_nombre || '') + '</span>' +
      '<h2>' + U.esc(p.titulo) + '</h2><div class="p4-ficha__pills">' + estadoHtml(x, p) + (abierto(p) ? plazoHtml(p) : '') + (p.revisado ? pill('ok', 'Revisado') : '') + '</div>' + barra + '</div>' +
      fichaHtml(x, p, true) + '</aside>';
  }
  function vistaBandeja(x) {
    var b = x.bandeja || [];
    var ab = b.filter(abierto);
    var f = FILTROS.filter(function (y) { return y[0] === filtro_; })[0] || FILTROS[0];
    var pestanas = '<div class="p4-tabs" role="tablist">' + FILTROS.filter(function (y) { return !y[3]; }).map(function (y) {
      var n = b.filter(function (p) { return y[2](p, x); }).length;
      var activo = filtro_ === y[0] || (y[0] === 'abiertos' && f[3]);
      return '<button type="button" role="tab" class="p4-tab js-pd-f' + (activo ? ' es-activo' : '') + (y[0] === 'venc' && n ? ' p4-tab--er' : y[0] === 'sin' && n ? ' p4-tab--am' : '') + '" data-v="' + y[0] + '" aria-selected="' + activo + '">' +
        U.esc(y[1]) + ' <b>' + n + '</b></button>';
    }).join('') + '</div>';
    var aviso = f[3] ? '<p class="p4-filtro">Mostrando: <b>' + U.esc(f[1].toLowerCase()) + '</b> <button type="button" class="sx2-enlace js-pd-f" data-v="abiertos">Ver todos los abiertos</button></p>' : '';
    var barra = '<div class="pc-barra"><input type="search" class="sx2-input js-pd-busca" id="pd-busca" placeholder="Buscar n.º, cliente, pedido o persona…" value="' + U.esc(busca_) + '" />' +
      '<select class="sx2-input js-pd-tipof" aria-label="Tipo"><option value="">Todos los tipos</option>' + (x.tipos || []).map(function (t) {
        return '<option value="' + U.esc(t.id) + '"' + (t.id === tipoF_ ? ' selected' : '') + '>' + U.esc(t.nombre) + '</option>';
      }).join('') + '</select></div>';
    var q = norm(busca_);
    var filas = b.filter(function (p) { return f[2](p, x); }).filter(function (p) { return !tipoF_ || p.tipo === tipoF_; })
      .filter(function (p) { return !q || norm([p.numero, p.titulo, p.cliente, p.responsable, p.solicitante, p.contacto, p.tipo_nombre].join(' ')).indexOf(q) !== -1; });
    // Con ancho, la ficha va al lado: la elegida o, si no está en la lista, la primera (la más urgente).
    var lado = alLado() && filas.length;
    // Si el elegido salió de la lista por lo que se acaba de hacer (p. ej. quedó resuelto), sigue a la vista.
    var sel = lado ? (filas.filter(function (p) { return p.pedido_id === sel_; })[0] || b.filter(function (p) { return p.pedido_id === sel_; })[0] || filas[0]) : null;
    if (lado && !(ficha_ && ficha_.d)) ficha_ = { id: sel.pedido_id, alLado: true };
    if (!lado && ficha_ && ficha_.alLado) ficha_ = null;
    var tabla = !filas.length ? U.vacio({ icono: 'bandeja', titulo: b.length ? 'Nada con ese filtro' : 'Todavía no hay pedidos',
        texto: b.length ? 'Prueba con otra pestaña o borra la búsqueda.' : 'Cuando alguien pida algo al departamento, o registres lo que llegue de un cliente, aparece aquí.',
        accion: x.acceso.equipo && !b.length ? U.boton({ texto: 'Registrar un pedido', icono: 'mas', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'nuevopedido' } }) : '' })
      : '<div class="pd-tabla-envoltura"><table class="p4-tabla"><thead><tr><th>Plazo</th><th>Pedido</th><th class="p4-td-cli">Cliente</th><th class="p4-td-resp">Lo tiene</th><th class="p4-td-est">Estado</th></tr></thead><tbody>' +
        filas.map(function (p) { return filaBandeja(x, p, sel && sel.pedido_id === p.pedido_id); }).join('') + '</tbody></table></div>' +
        '<p class="p4-pie">' + plural(filas.length, 'pedido', 'pedidos') + (f[0] === 'abiertos' ? ', del plazo más corto al más holgado' : '') + '</p>';
    var lista = '<section class="p4-card p4-lista sx2-entra" style="--i:2">' + pestanas + aviso + barra + tabla + '</section>';
    return (ab.length || b.length ? repartoHtml(x, ab) : '') +
      '<div class="p4-bj' + (lado ? ' p4-bj--lado' : '') + '">' + lista + (lado ? fichaLado(x, sel) : '') + '</div>';
  }

  // --- Mis pedidos ---------------------------------------------------------------------------------
  function vistaMios(x) {
    var m = x.mios || [];
    if (!m.length) return U.card({ i: 1, cuerpo: U.vacio({ icono: 'bandeja', titulo: 'No has pedido nada al departamento',
      texto: 'Cuando necesites una capacitación, accesos, una demo o reportar una falla, pídelo aquí y sigue en qué va.',
      accion: U.boton({ texto: 'Nuevo pedido', icono: 'mas', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'nuevopedido' } }) }) });
    var atender = m.filter(function (p) { return p.estado === 'ESPERANDO' || p.estado === 'RESUELTO'; });
    var resto = m.filter(function (p) { return atender.indexOf(p) === -1; });
    function tarjeta(p) {
      var pasos = p.pasos.length ? p.pasos.filter(function (s) { return s.hecho; }).length + ' de ' + p.pasos.length + ' pasos' : '';
      var aviso = p.estado === 'ESPERANDO' ? '<p class="pd-pregunta">' + U.ico('comentario', 14) + ' Te preguntan: ' + U.esc(p.pregunta) + '</p>'
        : p.estado === 'RESUELTO' ? '<p class="pd-pregunta pd-pregunta--ok">' + U.ico('check', 14) + ' Está resuelto. ¿Quedó bien?</p>' : '';
      return '<button type="button" class="pd-mio js-pd-abrir" data-ped="' + U.esc(p.pedido_id) + '">' +
        '<span class="pd-mio__cab"><span class="pd-item__num">' + U.esc(p.numero) + '</span>' + estadoHtml(x, p) + '</span>' +
        '<b>' + U.esc(p.titulo) + '</b><small>' + U.esc(quePide(x, p)) + '</small>' +
        '<span class="pd-mio__pie">' + (p.responsable ? U.esc(p.responsable) : 'Sin asignar todavía') + (pasos ? ' · ' + U.esc(pasos) : '') + (abierto(p) ? ' · ' + plazoHtml(p) : '') + '</span>' +
        aviso + '</button>';
    }
    return (atender.length ? U.card({ i: 1, titulo: 'Esperan tu respuesta', icono: 'alerta', cuerpo: '<div class="pd-mios">' + atender.map(tarjeta).join('') + '</div>' }) : '') +
      (resto.length ? U.card({ i: 2, titulo: 'Tus pedidos', icono: 'bandeja', cuerpo: '<div class="pd-mios">' + resto.map(tarjeta).join('') + '</div>' }) : '');
  }

  // --- Tipos y plazos ---------------------------------------------------------------------------
  function vistaTipos(x) {
    var edita = x.acceso.encarga;
    var nombreEq = function (e) { var p = (x.equipo || []).filter(function (q) { return q.usuario_email === e; })[0]; return p ? p.nombre : ''; };
    return U.card({ i: 1, sinRelleno: true, cuerpo: '<div class="pd-tabla-envoltura"><table class="sx2-tabla pc-tabla"><thead><tr><th>Tipo</th><th>Primera respuesta</th><th>Cierre</th><th>Lo recibe</th><th>Estado</th></tr></thead><tbody>' +
      (x.tipos || []).map(function (t) {
        return '<tr' + (edita ? ' class="js-pd-tipoedit pd-fila" data-tipo="' + U.esc(t.id) + '"' : '') + '><td>' +
          (edita ? '<button type="button" class="pc-nombre">' + U.esc(t.nombre) + '</button>' : '<b>' + U.esc(t.nombre) + '</b>') + '<span class="pc-rut">' + U.esc(t.descripcion) + '</span></td>' +
          '<td>' + U.esc(horas(t.respuesta)) + '</td><td>' + U.esc(t.cierre ? horas(t.cierre) : t.textoCierre) + '</td>' +
          '<td>' + (t.responsable_email ? U.esc(nombreEq(t.responsable_email) || t.responsable_email) : '<span class="pd-sin">La encargada asigna</span>') + '</td>' +
          '<td>' + (t.activo ? U.badge('Activo', 'ok') : U.badge('Oculto', 'neutro')) + '</td></tr>';
      }).join('') + '</tbody></table></div>' }) +
      '<p class="pd-pie">' + U.ico('info', 14) + ' Horas hábiles: un día hábil son 9 horas (9:00 a 18:00).' + (edita ? ' Toca un tipo para cambiar sus plazos o quién lo recibe.' : ' Solo la encargada cambia los plazos.') + '</p>';
  }
  function formTipo(id) {
    var x = x_(), t = tipoDe(x, id);
    if (!t) return;
    U.formulario({
      titulo: t.nombre, subtitulo: '<span class="bb3-sub">Plazos en horas hábiles (1 día = 9 h).</span>', boton: 'Guardar',
      campos: '<div class="pd-dos">' + U.campo('Primera respuesta (horas)', '<input class="sx2-input" type="number" min="1" max="400" name="horas_respuesta" value="' + U.esc(t.respuesta) + '" />') +
        U.campo('Cierre (horas)', '<input class="sx2-input" type="number" min="1" max="400" name="horas_cierre" value="' + U.esc(t.cierre === null ? '' : t.cierre) + '" placeholder="Sin plazo fijo" />') + '</div>' +
        U.campo('Lo recibe', '<select class="sx2-input" name="responsable_email"><option value="">Nadie: la encargada asigna</option>' + (x.equipo || []).map(function (e) {
          return '<option value="' + U.esc(e.usuario_email) + '"' + (e.usuario_email === t.responsable_email ? ' selected' : '') + '>' + U.esc(e.nombre) + '</option>';
        }).join('') + '</select>', 'Si eliges a alguien, los pedidos de este tipo le llegan asignados.') +
        '<label class="pd-check"><input type="checkbox" name="activo" value="1"' + (t.activo ? ' checked' : '') + ' /> Se puede pedir (si lo desmarcas, deja de aparecer en Nuevo pedido)</label>',
      preparar: function (d, form) { d.activo = form.querySelector('[name=activo]').checked; d.tipo_id = t.id; return d; },
      enviar: function (d) { return ctx_.api('guardarTipoPedidoPlataformas', d); },
      aviso: 'Tipo guardado.',
      listo: function () { refrescar(); }
    });
  }

  // --- Ficha del pedido ---------------------------------------------------------------------------
  function puede(x, p) {
    var a = x.acceso, esResp = soyYo(x, p.responsable_email);
    var esSol = soyYo(x, p.solicitante_email) || (p.por_cliente && soyYo(x, p.registrado_por));
    var trabaja = esResp || a.encarga, ab = abierto(p), det = DETENIDOS.indexOf(p.estado) !== -1;
    return {
      tomar: (p.puede_tomar !== undefined ? p.puede_tomar : a.equipo && a.rol !== 'PRACTICANTE') && !p.responsable_email && ab,
      asignar: a.encarga && ab,
      iniciar: trabaja && (p.estado === 'RECIBIDO' || p.estado === 'ASIGNADO'),
      pasos: trabaja && ab,
      esperar: trabaja && ab && !det && p.estado !== 'POR_REVISAR',
      escalar: trabaja && ab && !det && p.estado !== 'POR_REVISAR',
      reanudar: trabaja && det,
      resolver: trabaja && ab && p.estado !== 'POR_REVISAR',
      revisar: (p.puede_revisar !== undefined ? p.puede_revisar : a.encarga) && p.estado === 'POR_REVISAR',
      responder: esSol && p.estado === 'ESPERANDO',
      confirmar: (esSol || a.encarga) && p.estado === 'RESUELTO',
      cancelar: (a.encarga && ab) || (esSol && p.estado === 'RECIBIDO'),
      comentar: a.equipo || esSol || a.rol === 'GERENCIA'
    };
  }
  function fichaHtml(x, p, lado) {
    var pu = puede(x, p);
    var t = tipoDe(x, p.tipo) || { campos: [] };
    var datos = [['Cliente', p.cliente], ['Plataforma', nombrePlat(x, p.plataforma)],
      p.por_cliente ? ['Llegó por', ((x.canales || []).filter(function (c) { return c.id === p.canal; })[0] || {}).nombre + ' · ' + p.contacto] : ['Pidió', p.solicitante],
      p.por_cliente ? ['Lo registró', p.registrado_por_nombre] : null,
      ['Responsable', p.responsable || 'Sin asignar'], ['Creado', cuando(p.creado_en)],
      p.solicitud_ref ? ['Solicitud en SIGSO', p.solicitud_ref] : null, p.motivo ? ['Motivo', p.motivo] : null]
      .concat(t.campos.map(function (c) { var v = p.campos[c.clave]; return v && (!Array.isArray(v) || v.length) ? [c.etiqueta, Array.isArray(v) ? v.join(', ') : v] : null; }))
      .filter(function (d) { return d && d[1]; });
    var dl = '<dl class="pd-datos">' + datos.map(function (d) { return '<dt>' + U.esc(d[0]) + '</dt><dd>' + U.esc(d[1]) + '</dd>'; }).join('') + '</dl>';
    var det = (p.detalle ? '<p class="pd-detalle">' + U.esc(p.detalle) + '</p>' : '') +
      (p.enlace ? '<p><a class="sx2-enlace" href="' + U.esc(/^https?:\/\//.test(p.enlace) ? p.enlace : '#') + '" target="_blank" rel="noopener">' + U.ico('enlace', 14) + ' Abrir enlace</a></p>' : '');
    var preg = p.estado === 'ESPERANDO' && p.pregunta ? '<p class="pd-pregunta">' + U.ico('comentario', 14) + ' Pregunta al cliente: ' + U.esc(p.pregunta) + '</p>' : '';
    var pasos = p.pasos.length ? '<h3 class="pd-h3">Pasos</h3><ul class="pd-pasos">' + p.pasos.map(function (s, i) {
      return '<li><label class="pd-check"><input type="checkbox" class="js-pd-paso" data-i="' + i + '"' + (s.hecho ? ' checked' : '') + (pu.pasos ? '' : ' disabled') + ' /> <span' + (s.hecho ? ' class="pd-hecho"' : '') + '>' + U.esc(s.texto) + '</span></label></li>';
    }).join('') + '</ul>' : '';
    var b = function (acc, txt, ico, variante) { return U.boton({ texto: txt, icono: ico, variante: variante || 'secundario', sm: true, clase: 'js-pd-acc', datos: { acc: acc } }); };
    var botones = [
      pu.tomar ? b('tomar', 'Tomarlo', 'persona', 'primario') : '',
      pu.iniciar && !pu.tomar ? b('iniciar', 'Empezar', 'rayo', 'primario') : '',
      pu.resolver ? b('resolver', 'Resuelto', 'check', pu.iniciar || pu.tomar ? 'secundario' : 'primario') : '',
      pu.revisar ? b('visto_bueno', 'Dar visto bueno', 'check', 'primario') + b('corregir', 'Pedir corrección', 'editar') : '',
      pu.responder ? b('responder', 'Enviar respuesta', 'comentario', 'primario') : '',
      pu.confirmar ? b('confirmar', 'Quedó bien', 'check', 'primario') + b('reabrir', 'No quedó bien', 'equis') : '',
      pu.esperar ? b('esperar', 'Preguntar al cliente', 'pausado') : '',
      pu.reanudar ? b('reanudar', p.estado === 'ESCALADO' ? 'Ya volvió de SIGSO' : 'Retomar', 'tendencia', 'primario') : '',
      pu.comentar ? b('comentar', 'Comentar', 'comentario', 'fantasma') : '',
      pu.cancelar ? b('cancelar', 'Cancelar pedido', 'basura', 'fantasma') : ''
    ].join('');
    var acciones = botones || pu.asignar || pu.escalar ? '<div class="pd-acciones">' +
      '<textarea class="sx2-input js-pd-nota" rows="2" placeholder="' + (pu.responder ? 'Tu respuesta…' : x.acceso.equipo ? 'Nota, pregunta al cliente o motivo (queda en la historia)' : 'Comentario o motivo (queda en la historia)') + '"></textarea>' +
      '<div class="pd-botones">' + botones + '</div>' +
      (pu.asignar ? '<div class="pd-linea"><select class="sx2-input js-pd-a"><option value="">Asignar a…</option>' + (x.equipo || []).map(function (e) {
        return '<option value="' + U.esc(e.usuario_email) + '"' + (e.usuario_email === p.responsable_email ? ' selected' : '') + '>' + U.esc(e.nombre) + (e.rol === 'PRACTICANTE' ? ' (practicante)' : '') + '</option>';
      }).join('') + '</select>' + b('asignar', 'Asignar', 'persona') + '</div>' : '') +
      (pu.escalar ? '<div class="pd-linea"><input class="sx2-input js-pd-ref" placeholder="N.º de la solicitud en SIGSO" />' + b('escalar', 'Escalar a Solicitudes', 'derivar') + '</div>' +
        (p.tipo === 'FALLA' ? '<p class="pd-ayuda">Una falla se escala creando la solicitud en <b>Solicitudes de SIGSO</b>; anota aquí su número y el plazo queda detenido hasta que vuelva.</p>' : '') : '') +
      '</div>' : '';
    var hist = '<h3 class="pd-h3">Historia</h3><ol class="pd-hist">' + p.historia.slice().reverse().map(function (h) {
      return '<li><span class="pd-hist__cuando">' + U.esc(cuando(h.fecha)) + ' · ' + U.esc(h.quien) + '</span>' + U.esc(h.texto || h.accion) + '</li>';
    }).join('') + '</ol>';
    return '<div class="pd-ficha">' + (lado ? '' : '<div class="pd-ficha__estado">' + estadoHtml(x, p) + plazoHtml(p) + (p.revisado ? pill('ok', 'Revisado') : '') + '</div>') +
      preg + dl + det + pasos + acciones + hist + '</div>';
  }
  function buscar(x, id) { return (x.bandeja || []).concat(x.mios || []).filter(function (p) { return p.pedido_id === id; })[0]; }
  // Un botón o un paso de la ficha (en el cajón o al lado de la Bandeja). caja: el elemento que la contiene.
  function botonFicha(caja, btn) {
    if (!btn || btn.disabled) return;
    var acc = btn.getAttribute('data-acc');
    var nota = (caja.querySelector('.js-pd-nota') || {}).value || '';
    var extra = { texto: nota.trim() };
    if (acc === 'asignar') extra.responsable_email = (caja.querySelector('.js-pd-a') || {}).value || '';
    if (acc === 'escalar') extra.solicitud_ref = ((caja.querySelector('.js-pd-ref') || {}).value || '').trim();
    if (acc === 'cancelar' && !window.confirm('¿Cancelar este pedido? Queda en la historia con el motivo que escribiste.')) return;
    btn.disabled = true;
    accion(acc, extra);
  }
  function pasoFicha(c) { accion('paso', { indice: Number(c.getAttribute('data-i')), hecho: c.checked }); }
  function abrirFicha(id) {
    var x = x_();
    var p = x && buscar(x, id);
    if (!p) return;
    if (alLado() && document.querySelector('.pd-vista--bandejaped') && (x.bandeja || []).indexOf(p) !== -1) {
      sel_ = id;
      if (ficha_ && ficha_.d) ficha_.d.cerrar && ficha_.d.cerrar(true);
      ficha_ = { id: id, alLado: true };
      ctx_.pintar();
      var fl = document.querySelector('.p4-ficha');
      if (fl && fl.getBoundingClientRect().top < 0) fl.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    var d = U.drawer({ titulo: p.numero + ' · ' + p.titulo, subtitulo: '<span class="bb3-sub">' + U.esc(p.tipo_nombre) + '</span>', cuerpo: fichaHtml(x, p),
      alCerrar: function () { if (ficha_ && ficha_.d === d) ficha_ = null; } });
    d.el.classList.add('sx2-drawer--ancho');
    ficha_ = { d: d, id: id };
    d.el.addEventListener('change', function (ev) { var c = ev.target.closest('.js-pd-paso'); if (c) pasoFicha(c); });
    d.el.addEventListener('click', function (ev) { botonFicha(d.el, ev.target.closest('.js-pd-acc')); });
  }
  var TXT_OK = { tomar: 'Lo tomaste.', asignar: 'Pedido asignado.', iniciar: 'En curso.', esperar: 'Plazo detenido: esperando al cliente.', escalar: 'Escalado: el plazo queda detenido.',
    reanudar: 'El plazo vuelve a correr.', resolver: 'Pedido resuelto.', visto_bueno: 'Visto bueno dado.', corregir: 'Se pidió la corrección.', responder: 'Respuesta enviada.',
    confirmar: 'Pedido cerrado. ¡Gracias!', reabrir: 'Lo reabrimos.', cancelar: 'Pedido cancelado.', comentar: 'Comentario agregado.' };
  function accion(acc, extra) {
    if (!ficha_) return;
    var id = ficha_.id;
    var datos = Object.assign({ pedido_id: id, accion: acc }, extra || {});
    ctx_.api('accionPedidoPlataformas', datos).then(function (r) {
      if (!r || !r.ok) {
        ctx_.aviso((r && r.message) || 'No se pudo.', 'error');
        refrescar();
        return;
      }
      if (acc !== 'paso') ctx_.aviso(acc === 'resolver' && r.data && r.data.estado === 'POR_REVISAR' ? 'Listo: queda por revisar por la encargada.' : TXT_OK[acc] || 'Listo.');
      refrescar();
    });
  }
  // Trae los pedidos de nuevo, repinta la vista y, si la ficha está abierta, también la ficha.
  function refrescar(despues) {
    ctx_.api('getPedidosPlataformas', {}).then(function (r) {
      if (r && r.ok) ctx_.guardar(r.data);
      ctx_.pintar();
      if (ficha_ && ficha_.d) { var x = x_(), p = x && buscar(x, ficha_.id); if (p) ficha_.d.cuerpo(fichaHtml(x, p)); }
      if (despues) despues();
    });
  }

  // --- Eventos ---------------------------------------------------------------------------------
  function click(ev) {
    var t = ev.target;
    var ti = t.closest('.js-pd-tipo'); if (ti) { formNuevo(ti.getAttribute('data-tipo')); return true; }
    var f = t.closest('.js-pd-f'); if (f) { filtro_ = f.getAttribute('data-v'); sel_ = null; ctx_.pintar(); return true; }
    var fl = t.closest('.p4-ficha');
    if (fl) { var bt = t.closest('.js-pd-acc'); if (bt) botonFicha(fl, bt); return !!bt; }
    var ab = t.closest('.js-pd-abrir'); if (ab) { abrirFicha(ab.getAttribute('data-ped')); return true; }
    var te = t.closest('.js-pd-tipoedit'); if (te) { formTipo(te.getAttribute('data-tipo')); return true; }
    return false;
  }
  function cambio(ev) {
    var c = ev.target.closest('.p4-ficha .js-pd-paso'); if (c) { pasoFicha(c); return true; }
    if (!ev.target.matches('.js-pd-tipof')) return false;
    tipoF_ = ev.target.value; ctx_.pintar(); return true;
  }
  var espera_ = null;
  function entrada(ev) {
    if (!ev.target.matches('.js-pd-busca')) return false;
    busca_ = ev.target.value;
    clearTimeout(espera_);
    espera_ = setTimeout(function () {
      ctx_.pintar();
      var j = document.getElementById('pd-busca');
      if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); }
    }, 220);
    return true;
  }

  window.SigsoPlatPedidos = {
    conectar: function (ctx) { ctx_ = ctx; },
    // Plantilla 3.0: la Bandeja da su frase de cabecera.
    titulo: function (vista, x) { return vista === 'bandejaped' ? tituloBandeja(x) : null; },
    acciones: function (vista, x) {
      if (!x || x.error || !x.acceso) return '';
      if ((vista === 'midia' || vista === 'bandejaped') && x.acceso.equipo) return U.boton({ texto: 'Registrar pedido', icono: 'mas', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'nuevopedido' } });
      if (vista === 'mispedidos') return U.boton({ texto: 'Nuevo pedido', icono: 'mas', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'nuevopedido' } });
      return '';
    },
    html: function (vista, x) {
      if (!x) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
      if (x.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
      if (enfocar_ && vista === 'bandejaped') {
        var idE = enfocar_; enfocar_ = null;
        if (alLado()) { sel_ = idE; var fE = FILTROS.filter(function (y) { return y[0] === filtro_; })[0]; if (fE && !fE[2](buscar(x, idE) || {}, x)) filtro_ = 'abiertos'; }
        else setTimeout(function () { abrirFicha(idE); }, 0);
      }
      var cuerpo = vista === 'midia' ? vistaMiDia(x) : vista === 'nuevopedido' ? vistaNuevo(x) : vista === 'bandejaped' ? vistaBandeja(x) : vista === 'tipospedido' ? vistaTipos(x) : vistaMios(x);
      return '<div class="pc-vista pd-vista--' + vista + '">' + cuerpo + '</div>';
    },
    click: click, cambio: cambio, entrada: entrada,
    // Para la barra lateral: lo que espera al departamento.
    pendientes: function (x) {
      if (!x || x.error || !x.acceso || !x.acceso.equipo) return null;
      var ab = (x.bandeja || []).filter(abierto);
      var venc = ab.filter(function (p) { return p.plazo && p.plazo.vencido; }).length;
      var sin = ab.filter(function (p) { return !p.responsable_email; }).length;
      return { n: venc + sin, tono: venc ? 'peligro' : 'ambar' };
    },
    abrir: abrirFicha,
    // Desde Hoy: abrir este pedido apenas la Bandeja tenga sus datos.
    enfocar: function (id) { enfocar_ = id || null; }
  };
})();
