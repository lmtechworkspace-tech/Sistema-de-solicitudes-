/**
 * admin-clientes-v2.js — Administración › Organización › Clientes (E4, aprobada 17-12-2026).
 *
 * El maestro de clientes de SIGSO (backend/logica/clientesMaestro.js): una ficha por
 * cliente que usan Finanzas, Credenciales, Plataformas, Proyectos, Portal y Podcast.
 * Edita el Administrador de SIGSO y Gerencia; Plataformas, Finanzas y Podcast pueden
 * crear uno que falte. «Por revisar» = estado y bloqueo que se contradicen (E4-c):
 * se muestran para que alguien los resuelva, no se cambian solos.
 */
(function () {
  'use strict';

  var U = UIv2;
  var VISTA = 'CLIENTES';
  var datos_ = null, turno_ = 0, filtro_ = 'vigentes', q_ = '', mostrar_ = 60;
  var FILTROS = [
    { id: 'vigentes', texto: 'Vigentes', f: function (c) { return c.vigente; } },
    { id: 'revisar', texto: 'Por revisar', f: function (c) { return !!c.revisar; } },
    { id: 'sin_asignar', texto: 'Sin asignar', f: function (c) { return c.estado === 'Sin asignar'; } },
    { id: 'inactivos', texto: 'Inactivos', f: function (c) { return !c.vigente && c.estado !== 'Sin asignar' && !c.revisar; } },
    { id: 'todos', texto: 'Todos', f: function () { return true; } }
  ];

  function api(accion, datos) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, datos || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function esc(t) { return U.esc(t === undefined || t === null ? '' : t); }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function activa() { return window.SigsoAdmin && SigsoAdmin.vista && SigsoAdmin.vista() === VISTA; }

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
  function banda(acciones) {
    return '<header class="sx2-cabecera gde-banda"><div class="sx2-cabecera__txt">' +
      '<nav class="gde-migas" aria-label="Ruta"><span>Administración</span>' + U.ico('derecha', 12) + '<span>Organización</span></nav>' +
      '<h1>Clientes</h1><span class="sx2-tenue" style="font-size:.875rem">El maestro de clientes: cada cliente una sola vez, con el mismo nombre y RUT en Finanzas, Credenciales, Plataformas, Proyectos y Podcast.</span></div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-mc-recargar' }) + '</div></header>';
  }

  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina mc">' + banda() + U.esqueleto('tabla', 8) + '</div>';
    api('clientesMaestro', {}).then(function (r) {
      if (t !== turno_ || !activa()) return;
      if (!r || !r.ok) {
        c.innerHTML = '<div class="sx2-pagina mc">' + banda() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: (r && r.message) || 'Inténtalo de nuevo.' }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      pintar(!!silencioso);
    });
  }

  function estadoBadge(c) {
    if (c.revisar) return U.badge('Por revisar', 'peligro');
    if (c.vigente) return U.badge('Activo', 'ok');
    if (c.estado === 'Sin asignar') return U.badge('Sin asignar', 'alerta');
    return U.badge(c.bloqueado ? 'Bloqueado' : (c.activo ? c.estado : 'Dado de baja'), 'neutro');
  }
  function fila(c) {
    var aparece = c.aparece.map(function (a) { return '<span class="mc-mod">' + esc(a.modulo) + '</span>'; }).join('');
    return '<tr class="mc-fila" data-id="' + esc(c.cliente_id) + '" tabindex="0" role="button">' +
      '<td><b>' + esc(c.razon_social) + '</b>' + (c.revisar ? '<small class="mc-revisar">' + esc(c.revisar) + '</small>' : '') + '</td>' +
      '<td class="mc-rut">' + (c.rut ? esc(c.rut) + (c.rut_valido ? '' : ' <small class="mc-revisar">RUT no válido</small>') : '<span class="sx2-tenue">Sin RUT</span>') + '</td>' +
      '<td>' + estadoBadge(c) + '</td>' +
      '<td>' + (aparece || '<span class="sx2-tenue">—</span>') + '</td></tr>';
  }
  function pintar(silencioso) {
    var c = document.getElementById('admin-v2');
    if (!c || !datos_ || !activa()) return;
    var d = datos_, R = d.resumen;
    var fil = FILTROS.filter(function (x) { return x.id === filtro_; })[0] || FILTROS[0];
    var q = norm(q_).replace(/[.\-\s]/g, '');
    var lista = d.clientes.filter(fil.f).filter(function (x) {
      return !q || norm(x.razon_social + x.codigo_cliente).replace(/[.\-\s]/g, '').indexOf(q) !== -1 || norm(x.rut).replace(/[.\-\s]/g, '').indexOf(q) !== -1;
    });
    var acciones = d.puede.crea ? U.boton({ texto: 'Nuevo cliente', icono: 'nueva', variante: 'primario', clase: 'js-mc-nuevo' }) : '';
    var kpis = '<div class="sx2-kpis mc-kpis">' +
      U.kpi({ etiqueta: 'En el maestro', valor: R.total, icono: 'empresa', i: 1 }) +
      U.kpi({ etiqueta: 'Vigentes', valor: R.vigentes, icono: 'check', tono: 'ok', i: 2, filtro: 'vigentes', activo: filtro_ === 'vigentes' }) +
      U.kpi({ etiqueta: 'Por revisar', valor: R.por_revisar, icono: 'alerta', tono: R.por_revisar ? 'peligro' : 'neutro', i: 3, filtro: 'revisar', activo: filtro_ === 'revisar',
        titulo: 'Estado y bloqueo se contradicen: alguien tiene que decidir cuál vale.' }) +
      U.kpi({ etiqueta: 'Sin asignar', valor: R.sin_asignar, icono: 'reloj', tono: 'alerta', i: 4, filtro: 'sin_asignar', activo: filtro_ === 'sin_asignar' }) +
    '</div>';
    var chips = '<div class="sx2-chips mc-filtros">' + FILTROS.map(function (x) {
      return U.chip({ texto: x.texto, n: d.clientes.filter(x.f).length, activo: x.id === filtro_, clase: 'js-mc-filtro', datos: { filtro: x.id } });
    }).join('') + '<input class="sx2-input mc-buscar js-mc-q" type="search" placeholder="Buscar por nombre, RUT o código" value="' + esc(q_) + '" aria-label="Buscar clientes"></div>';
    var cuerpo = lista.length
      ? '<div class="sx2-tabla-wrap"><table class="sx2-tabla mc-tabla"><thead><tr><th>Cliente</th><th>RUT</th><th>Estado</th><th>Aparece en</th></tr></thead><tbody>' +
          lista.slice(0, mostrar_).map(fila).join('') + '</tbody></table></div>' +
          (lista.length > mostrar_ ? '<div class="mc-mas">' + U.boton({ texto: 'Ver ' + Math.min(100, lista.length - mostrar_) + ' más (quedan ' + (lista.length - mostrar_) + ')', clase: 'js-mc-mas', sm: true }) + '</div>' : '')
      : U.vacio({ icono: 'empresa', titulo: 'Nada con ese filtro', texto: 'Cambia el filtro o la búsqueda.' });
    var foco = document.activeElement && document.activeElement.classList.contains('js-mc-q');
    c.innerHTML = '<div class="sx2-pagina mc">' + banda(acciones) + kpis + U.card({ i: 5, cuerpo: chips + cuerpo }) + '</div>';
    if (foco) { var inp = c.querySelector('.js-mc-q'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
    if (silencioso) c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; });
    else U.animar(c);
  }

  function opciones(lista, valor) {
    return lista.map(function (o) { return '<option value="' + esc(o) + '"' + (o === valor ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('');
  }
  function campos(c, edita) {
    var dis = edita ? '' : ' disabled';
    return d_campos().map(function (k) {
      var v = c ? c[k.clave] : '';
      return U.campo(k.nombre + (k.clave === 'razon_social' ? ' *' : ''), '<input class="sx2-input" name="' + k.clave + '" value="' + esc(v) + '"' + dis + (k.clave === 'razon_social' ? ' required' : '') + '>',
        k.clave === 'rut' ? 'Se valida el dígito verificador. No puede repetirse.' : '');
    }).join('');
  }
  function d_campos() { return (datos_ && datos_.campos) || []; }
  function ficha(c) {
    var edita = !!(datos_ && datos_.puede.edita);
    var sub = c.aparece.length ? 'Aparece en: ' + c.aparece.map(function (a) { return a.modulo + (a.n > 1 ? ' (' + a.n + ')' : ''); }).join(', ') : 'Todavía no aparece en ningún módulo.';
    U.formulario({
      titulo: c.razon_social, subtitulo: estadoBadge(c) + ' <span class="sx2-tenue" style="font-size:.8125rem">' + esc(c.cliente_id + ' · ' + sub) + '</span>', ancho: true,
      boton: edita ? 'Guardar' : 'Cerrar',
      campos: (c.revisar ? '<p class="mc-aviso">' + U.ico('alerta', 14) + ' ' + esc(c.revisar) + '. Elige el estado que vale y si está bloqueado.</p>' : '') +
        campos(c, edita) +
        U.campo('Estado', '<select class="sx2-select" name="estado"' + (edita ? '' : ' disabled') + '>' + opciones(datos_.estados, c.estado) + '</select>',
          'Activo, Inactivo o Sin asignar (los que llegan de una lista y nadie ha revisado).') +
        '<label class="mc-check"><input type="checkbox" name="bloqueado" value="1"' + (c.bloqueado ? ' checked' : '') + (edita ? '' : ' disabled') + '> Bloqueado</label>' +
        (edita ? '<label class="mc-check"><input type="checkbox" name="baja" value="1"' + (c.activo ? '' : ' checked') + '> Dado de baja (no se borra: deja de ofrecerse en los módulos)</label>' : '') +
        (edita ? '' : '<p class="sx2-tenue" style="font-size:.8125rem">Los corrige el Administrador de SIGSO o Gerencia.</p>'),
      enviar: function (x) {
        if (!edita) return Promise.resolve({ ok: true, data: {} });
        var cambios = {};
        d_campos().forEach(function (k) { if (x[k.clave] !== undefined) cambios[k.clave] = x[k.clave]; });
        cambios.estado = x.estado;
        cambios.bloqueado = !!x.bloqueado;
        cambios.activo = !x.baja;
        return api('guardarClienteMaestro', { cliente_id: c.cliente_id, datos: cambios });
      },
      aviso: function (r) { return edita ? ((r.data.cambiados || []).length ? 'Cliente actualizado.' : 'Sin cambios.') : ''; },
      listo: function () { if (edita) cargar(true); }
    });
  }
  function nuevo() {
    U.formulario({
      titulo: 'Nuevo cliente', subtitulo: 'Queda en el maestro y lo ven todos los módulos.', ancho: true, boton: 'Crear',
      campos: campos(null, true) + '<label class="mc-check"><input type="checkbox" name="sin_rut" value="1"> Todavía no tengo el RUT</label>',
      enviar: function (x) {
        var datos = {};
        d_campos().forEach(function (k) { datos[k.clave] = x[k.clave] || ''; });
        datos.sin_rut = !!x.sin_rut;
        return api('guardarClienteMaestro', { datos: datos });
      },
      aviso: function (r) { return 'Cliente creado: ' + r.data.cliente.razon_social + '.'; },
      listo: function () { cargar(true); }
    });
  }

  document.addEventListener('click', function (ev) {
    var raiz = document.getElementById('admin-v2');
    if (!raiz || !raiz.contains(ev.target) || !activa()) return;
    var t = ev.target, b;
    if (t.closest('.js-mc-recargar')) { cargar(true); return; }
    if (t.closest('.js-mc-nuevo')) { nuevo(); return; }
    if (t.closest('.js-mc-mas')) { mostrar_ += 100; pintar(true); return; }
    if ((b = t.closest('.js-mc-filtro, .sx2-kpi--clic'))) { filtro_ = b.getAttribute('data-filtro') || filtro_; mostrar_ = 60; pintar(true); return; }
    if ((b = t.closest('.mc-fila'))) {
      var id = b.getAttribute('data-id');
      var c = datos_.clientes.filter(function (x) { return x.cliente_id === id; })[0];
      if (c) ficha(c);
    }
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('mc-fila') && activa()) { ev.preventDefault(); ev.target.click(); }
  });
  var tq_ = null;
  document.addEventListener('input', function (ev) {
    if (!ev.target.classList || !ev.target.classList.contains('js-mc-q') || !activa()) return;
    q_ = ev.target.value;
    mostrar_ = 60;
    clearTimeout(tq_);
    tq_ = setTimeout(function () { pintar(true); }, 150);
  });

  window.SigsoAdminClientes = {
    mostrar: function () { cargar(!!datos_ && !!document.getElementById('admin-v2')); },
    // Otros módulos (Finanzas, Podcast) crean un cliente que falta con el mismo formulario.
    nuevo: function (alListo, sugerido) {
      var antes = datos_;
      function abrir(camposLista) {
        U.formulario({
          titulo: 'Nuevo cliente', subtitulo: 'Queda en el maestro de clientes de SIGSO y lo ven todos los módulos.', ancho: true, boton: 'Crear',
          campos: camposLista.map(function (k) {
            return U.campo(k.nombre + (k.clave === 'razon_social' ? ' *' : ''), '<input class="sx2-input" name="' + k.clave + '" value="' + esc(k.clave === 'razon_social' ? (sugerido || '') : '') + '">');
          }).join('') + '<label class="mc-check"><input type="checkbox" name="sin_rut" value="1"> Todavía no tengo el RUT</label>',
          enviar: function (x) {
            var datos = {};
            camposLista.forEach(function (k) { datos[k.clave] = x[k.clave] || ''; });
            datos.sin_rut = !!x.sin_rut;
            return api('guardarClienteMaestro', { datos: datos });
          },
          aviso: function (r) { return 'Cliente creado: ' + r.data.cliente.razon_social + '.'; },
          listo: function (r) { datos_ = null; if (alListo) alListo(r.data.cliente); }
        });
      }
      if (antes && antes.campos) { abrir(antes.campos); return; }
      api('clientesMaestro', {}).then(function (r) {
        if (!r || !r.ok) { if (window.PYv2) PYv2.aviso((r && r.message) || 'No se pudo abrir el maestro de clientes.', 'error'); return; }
        abrir(r.data.campos);
      });
    },
    // Lista liviana para elegir un cliente desde otro módulo.
    lista: function () { return api('clientesMaestro', {}).then(function (r) { return r && r.ok ? r.data.clientes : []; }); }
  };
})();
