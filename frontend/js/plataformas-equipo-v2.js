/**
 * plataformas-equipo-v2.js — Módulo Plataformas (2026-12-09): Formación del equipo.
 *
 * Vista `equipoform` (Plataformas › Formación): por cada integrante del departamento,
 *   - su ruta: los videos y cursos de la Biblioteca que le tocan, en orden, con lo que ya vio y
 *     su mejor evaluación (el avance sale solo de la Biblioteca);
 *   - sus sesiones internas: fecha, quién la da, tema, plataforma, estado y nota 1-7.
 * La encargada (o quien administra) arma rutas y sesiones; cada uno ve lo suyo.
 * Backend: backend/logica/plataformasEquipo.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var ctx_ = null; // { api, aviso, recargar, pintar, datos() }
  var sel_ = '';
  var TONO = { PROGRAMADA: 'info', REALIZADA: 'ok', CANCELADA: 'neutro' };
  var EMPRESA_PLAT = { GDE: 'GDE', GI: 'RLD', HPD: 'HomePymes Digital' };

  function d() { return ctx_ && ctx_.datos ? ctx_.datos() : null; }
  function hoy() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
  function fecha(iso) {
    if (!iso) return '—';
    var x = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    return isNaN(x) ? '—' : x.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function nota(n) { return n === null || n === undefined ? '—' : String(n.toFixed ? n.toFixed(1) : n).replace('.', ','); }
  function nombreDe(lista, id) { var x = (lista || []).filter(function (e) { return e.id === id; })[0]; return x ? x.nombre : (id || ''); }
  function persona(x) {
    var ps = x.personas || [];
    if (!sel_ || !ps.some(function (p) { return p.usuario_email === sel_; })) sel_ = ps.length ? ps[0].usuario_email : '';
    return ps.filter(function (p) { return p.usuario_email === sel_; })[0];
  }
  function barra(pct, tono) {
    return '<span class="pr-barra pr-barra--' + (tono || 'primario') + '"><span style="width:' + Math.max(0, Math.min(100, pct)) + '%"></span></span>';
  }

  function vista(x) {
    var ps = x.personas || [];
    if (!ps.length) {
      return U.card({ cuerpo: U.vacio({ icono: 'equipo', titulo: 'Todavía no hay equipo',
        texto: 'Quien administra agrega a las personas del departamento con «Equipo» en Clientes y plataformas. Después aquí se arma la ruta y las sesiones de cada una.' }) });
    }
    var p = persona(x);
    var chips = ps.length > 1 ? '<div class="pc-filtros sx2-entra" style="--i:0">' + ps.map(function (q) {
      return U.chip({ texto: q.nombre + (q.yo ? ' (tú)' : ''), n: q.ruta.total ? q.ruta.pct + '%' : null, activo: q.usuario_email === sel_, clase: 'js-pe-persona', datos: { v: q.usuario_email } });
    }).join('') + '</div>' : '';
    var h = hoy();
    var prox = p.sesiones.filter(function (s) { return s.estado === 'PROGRAMADA' && s.fecha >= h; });
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 1, icono: 'libro', tono: p.ruta.pct >= 100 ? 'ok' : 'primario', etiqueta: 'Ruta', valor: p.ruta.pct + ' %', unidad: p.ruta.vistos + ' de ' + p.ruta.total + ' vistos' }) +
      U.kpi({ i: 2, icono: 'medalla', tono: 'ok', etiqueta: 'Evaluaciones aprobadas', valor: p.ruta.items.filter(function (i) { return i.aprobado; }).length, unidad: 'de la ruta' }) +
      U.kpi({ i: 3, icono: 'calendario', tono: 'info', etiqueta: 'Sesiones', valor: p.sesiones_realizadas, unidad: prox.length ? prox.length + ' por venir' : 'realizadas' }) +
      U.kpi({ i: 4, icono: 'check', tono: p.promedio_sesiones !== null && p.promedio_sesiones < 4 ? 'alerta' : 'neutro', etiqueta: 'Nota de sesiones', valor: nota(p.promedio_sesiones), unidad: 'promedio 1 a 7' }) +
      '</div>';
    var edita = x.acceso.edita;
    // Ruta, agrupada por empresa en el orden en que se armó.
    var grupos = [], idx = {};
    p.ruta.items.forEach(function (it) { if (!(it.empresa in idx)) { idx[it.empresa] = grupos.length; grupos.push({ empresa: it.empresa, items: [] }); } grupos[idx[it.empresa]].items.push(it); });
    var ruta = U.card({ titulo: 'Ruta de ' + p.nombre, icono: 'libro', i: 5,
      sub: p.ruta.total ? p.ruta.vistos + '/' + p.ruta.total : '',
      accion: edita ? { texto: p.ruta.total ? 'Editar ruta' : 'Armar ruta', clase: 'js-pe-ruta' } : null,
      cuerpo: p.ruta.total ? '<div class="pe-avance">' + barra(p.ruta.pct, p.ruta.pct >= 100 ? 'ok' : 'primario') + '</div>' + grupos.map(function (g) {
        var v = g.items.filter(function (i) { return i.visto; }).length;
        return '<h3 class="pr-sub">' + U.esc(g.empresa === 'RLD' ? 'Gestión Integral (RLD)' : g.empresa) + ' · ' + v + '/' + g.items.length + '</h3><ul class="pe-ruta">' + g.items.map(function (i) {
          return '<li class="' + (i.visto ? 'pe-visto' : '') + '"><span class="pe-marca">' + (i.visto ? U.ico('check', 14) : '') + '</span>' +
            '<span class="bb-mono pe-cod">' + U.esc(i.codigo) + '</span><span class="pe-tit">' + U.esc(i.titulo) + (i.duracion ? ' <span class="sx2-tenue">· ' + U.esc(i.duracion) + '</span>' : '') + '</span>' +
            '<span class="pe-ev">' + (i.evaluacion === null ? '' : '<span class="bb-res ' + (i.aprobado ? 'bb-res--ok' : 'bb-res--no') + '">' + i.evaluacion + ' %</span>') + '</span>' +
            '<span class="sx2-tenue pe-cuando">' + (i.visto ? fecha(i.visto_en) : '') + '</span></li>';
        }).join('') + '</ul>';
      }).join('') + (p.yo && p.ruta.pct < 100 ? '<p class="pr-pie"><button type="button" class="sx2-enlace js-bb-ir" data-vista="interno">Ir a la Biblioteca a ver lo que falta' + U.ico('derecha', 14) + '</button></p>' : '')
        : '<p class="sx2-tenue pr-nada">' + (edita ? 'Sin ruta todavía. Usa «Armar ruta» para elegir los videos que le tocan.' : 'La encargada todavía no te arma la ruta.') + '</p>' });
    var filas = p.sesiones.slice().reverse().map(function (s) {
      var atrasada = s.estado === 'PROGRAMADA' && s.fecha < h;
      return '<tr data-ses="' + U.esc(s.sesion_id) + '"><td class="pt-fecha' + (atrasada ? ' pf-vencida' : '') + '">' + fecha(s.fecha) + (s.hora ? '<span class="sx2-tenue"> ' + s.hora + '</span>' : '') + '</td>' +
        '<td>' + (edita ? '<button type="button" class="pc-nombre js-pe-ses">' + U.esc(s.tema) + '</button>' : '<b>' + U.esc(s.tema) + '</b>') + (s.comentario ? '<span class="pc-rut">' + U.esc(s.comentario) + '</span>' : '') + '</td>' +
        '<td>' + (s.plataforma ? '<span class="pc-plat pc-plat--' + s.plataforma.toLowerCase() + '">' + U.esc(nombreDe(x.plataformas, s.plataforma)) + '</span>' : '<span class="sx2-tenue">—</span>') + '</td>' +
        '<td>' + U.esc(s.instructor || '—') + '</td>' +
        '<td>' + U.badge(atrasada ? 'Sin cerrar' : nombreDe(x.estados, s.estado), atrasada ? 'alerta' : TONO[s.estado]) + '</td>' +
        '<td class="bb-mono">' + nota(s.nota) + '</td></tr>';
    }).join('');
    var sesiones = '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:6"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">' + U.ico('calendario', 18) + 'Sesiones de capacitación interna</h2>' +
      (edita ? '<button type="button" class="sx2-enlace js-pe-ses-nueva">Nueva sesión' + U.ico('mas', 14) + '</button>' : '') + '</div>' +
      '<div class="bb-tabla-caja"><table class="bb-tabla pc-tabla"><thead><tr><th>Fecha</th><th>Tema</th><th>Plataforma</th><th>La da</th><th>Estado</th><th>Nota</th></tr></thead><tbody>' +
      (filas || '<tr><td colspan="6" class="sx2-tenue" style="text-align:center;padding:24px">' + (edita ? 'Sin sesiones. Agenda la primera con «Nueva sesión».' : 'Todavía no tienes sesiones agendadas.') + '</td></tr>') +
      '</tbody></table></div></section>';
    return chips + kpis + ruta + sesiones;
  }

  // --- Ruta ----------------------------------------------------------------------------------
  function rutaForm(p) {
    var x = d();
    var elegidos = p.ruta.codigos.slice();
    var mats = x.materiales || [];
    function lista(q) {
      q = String(q || '').toLowerCase();
      var porEmpresa = {};
      mats.forEach(function (m) {
        if (q && (m.codigo + ' ' + m.titulo + ' ' + m.empresa).toLowerCase().indexOf(q) === -1) return;
        (porEmpresa[m.empresa] = porEmpresa[m.empresa] || []).push(m);
      });
      return Object.keys(porEmpresa).map(function (e) {
        return '<h3 class="pr-sub">' + U.esc(e) + '</h3>' + porEmpresa[e].map(function (m) {
          return '<label class="pe-op"><input type="checkbox" value="' + U.esc(m.codigo) + '"' + (elegidos.indexOf(m.codigo) !== -1 ? ' checked' : '') + ' />' +
            '<span class="bb-mono">' + U.esc(m.codigo) + '</span> ' + U.esc(m.titulo) + (m.duracion ? ' <span class="sx2-tenue">· ' + U.esc(m.duracion) + '</span>' : '') + '</label>';
        }).join('');
      }).join('') || '<p class="sx2-tenue">Nada con esa búsqueda.</p>';
    }
    var rapidos = (x.plataformas || []).filter(function (pl) { return EMPRESA_PLAT[pl.id]; }).map(function (pl) {
      return '<button type="button" class="pf-desplegar js-pe-todo" data-empresa="' + U.esc(EMPRESA_PLAT[pl.id]) + '">+ Todo ' + U.esc(pl.nombre) + '</button>';
    }).join('');
    U.formulario({
      titulo: 'Ruta de ' + p.nombre, ancho: true,
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Marca lo que le toca ver. El avance se completa solo cuando lo ve en la Biblioteca.</span>',
      campos: '<div class="pe-rapidos">' + rapidos + '<button type="button" class="pf-eliminar js-pe-nada">Quitar todo</button></div>' +
        '<input type="search" class="sx2-input js-pe-filtro" placeholder="Buscar video o código…" />' +
        '<p class="sx2-tenue pe-cuenta js-pe-cuenta">' + elegidos.length + ' elegidos</p><div class="pe-lista js-pe-lista">' + lista('') + '</div>',
      boton: 'Guardar ruta', aviso: 'Ruta guardada.',
      alMontar: function (form) {
        var caja = form.querySelector('.js-pe-lista'), cuenta = form.querySelector('.js-pe-cuenta');
        function contar() { cuenta.textContent = elegidos.length + (elegidos.length === 1 ? ' elegido' : ' elegidos'); }
        form.addEventListener('change', function (ev) {
          var t = ev.target;
          if (!t.matches('.js-pe-lista input[type=checkbox]')) return;
          var i = elegidos.indexOf(t.value);
          if (t.checked && i === -1) elegidos.push(t.value); else if (!t.checked && i !== -1) elegidos.splice(i, 1);
          contar();
        });
        form.querySelector('.js-pe-filtro').addEventListener('input', function (ev) { caja.innerHTML = lista(ev.target.value); });
        form.addEventListener('click', function (ev) {
          var b = ev.target.closest('.js-pe-todo');
          if (b) {
            ev.preventDefault();
            var e = b.getAttribute('data-empresa');
            mats.forEach(function (m) { if (m.empresa === e && m.tipo !== 'redes' && m.tipo !== 'comercial' && elegidos.indexOf(m.codigo) === -1) elegidos.push(m.codigo); });
            caja.innerHTML = lista(form.querySelector('.js-pe-filtro').value); contar();
          }
          if (ev.target.closest('.js-pe-nada')) { ev.preventDefault(); elegidos = []; caja.innerHTML = lista(form.querySelector('.js-pe-filtro').value); contar(); }
        });
      },
      enviar: function () { return ctx_.api('guardarRutaPlataformas', { usuario_email: p.usuario_email, codigos: elegidos }); },
      listo: function () { ctx_.recargar(); }
    });
  }

  // --- Sesiones ------------------------------------------------------------------------------
  function sesForm(p, s) {
    var x = d();
    var nueva = !s;
    s = s || { fecha: hoy(), estado: 'PROGRAMADA', plataforma: 'GDE', instructor: '' };
    var opc = function (lista, val, vacio) {
      return (vacio ? '<option value="">' + vacio + '</option>' : '') + (lista || []).map(function (o) { return '<option value="' + U.esc(o.id) + '"' + (o.id === val ? ' selected' : '') + '>' + U.esc(o.nombre) + '</option>'; }).join('');
    };
    U.formulario({
      titulo: nueva ? 'Nueva sesión para ' + p.nombre : s.tema, ancho: true,
      campos: '<div class="pf-dos">' + U.campo('Fecha', '<input class="sx2-input" type="date" name="fecha" required value="' + U.esc(s.fecha) + '" />') +
        U.campo('Hora', '<input class="sx2-input" type="time" name="hora" value="' + U.esc(s.hora || '') + '" />') + '</div>' +
        U.campo('Tema', '<input class="sx2-input" name="tema" maxlength="200" required placeholder="Ej.: GDE — ingreso de trabajadores y documentos" value="' + U.esc(s.tema || '') + '" />') +
        '<div class="pf-dos">' + U.campo('Plataforma', '<select class="sx2-input" name="plataforma">' + opc(x.plataformas, s.plataforma, 'General') + '</select>') +
        U.campo('La da', '<input class="sx2-input" name="instructor" maxlength="120" list="pe-inst" value="' + U.esc(s.instructor || '') + '" />' +
          '<datalist id="pe-inst">' + (x.instructores || []).map(function (n) { return '<option value="' + U.esc(n) + '"></option>'; }).join('') + '</datalist>', 'Puede ser alguien de fuera del equipo (p. ej. quien conoce la parte técnica de Gestión Integral).') + '</div>' +
        '<div class="pf-dos">' + U.campo('Estado', '<select class="sx2-input" name="estado">' + opc(x.estados, s.estado) + '</select>') +
        U.campo('Nota (1 a 7)', '<input class="sx2-input" name="nota" inputmode="decimal" maxlength="3" placeholder="Al terminar" value="' + (s.nota === null || s.nota === undefined ? '' : String(s.nota).replace('.', ',')) + '" />', 'Solo cuando ya se hizo.') + '</div>' +
        U.campo('Comentario', '<textarea class="sx2-input" name="comentario" rows="2" maxlength="1000" placeholder="Qué quedó claro, qué hay que reforzar">' + U.esc(s.comentario || '') + '</textarea>') +
        (nueva ? '' : '<p><button type="button" class="pf-eliminar js-pe-anular">Anular esta sesión</button></p>'),
      boton: 'Guardar', aviso: 'Sesión guardada.',
      alMontar: function (form) {
        var b = form.querySelector('.js-pe-anular');
        if (b) b.addEventListener('click', function () {
          if (!window.confirm('¿Anular la sesión «' + s.tema + '»?')) return;
          ctx_.api('guardarSesionPlataformas', { sesion_id: s.sesion_id, anular: true }).then(function (r) {
            if (!r || !r.ok) { ctx_.aviso((r && r.message) || 'No se pudo.', 'error'); return; }
            ctx_.aviso('Sesión anulada.');
            var dr = form.closest('.sx2-drawer'), c = dr && dr.querySelector('.js-sx2-drawer-cerrar'); if (c) c.click();
            ctx_.recargar();
          });
        });
        // Al poner nota, la sesión queda realizada.
        form.querySelector('[name=nota]').addEventListener('input', function (ev) { if (ev.target.value.trim()) form.querySelector('[name=estado]').value = 'REALIZADA'; });
      },
      enviar: function (datos) {
        return ctx_.api('guardarSesionPlataformas', { sesion_id: s.sesion_id || '', usuario_email: p.usuario_email, fecha: datos.fecha, hora: datos.hora, tema: datos.tema,
          plataforma: datos.plataforma, instructor: datos.instructor, estado: datos.estado, nota: datos.nota, comentario: datos.comentario });
      },
      listo: function () { ctx_.recargar(); }
    });
  }

  function click(ev) {
    var t = ev.target, x = d();
    var c = t.closest('.js-pe-persona'); if (c) { sel_ = c.getAttribute('data-v'); ctx_.pintar(); return true; }
    if (!x || x.error) return false;
    var p = persona(x);
    if (t.closest('.js-pe-ruta')) { rutaForm(p); return true; }
    if (t.closest('.js-pe-ses-nueva')) { sesForm(p, null); return true; }
    var f = t.closest('[data-ses]');
    if (f && t.closest('.js-pe-ses')) { var s = p.sesiones.filter(function (z) { return z.sesion_id === f.getAttribute('data-ses'); })[0]; if (s) sesForm(p, s); return true; }
    return false;
  }

  window.SigsoPlatEquipo = {
    conectar: function (ctx) { ctx_ = ctx; },
    acciones: function () { return ''; },
    html: function (v, x) {
      if (!x) return U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6);
      if (x.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: x.error }) });
      return '<div class="pc-vista pe-vista">' + vista(x) + '</div>';
    },
    click: click, cambio: function () { return false; }, entrada: function () { return false; }
  };
})();
