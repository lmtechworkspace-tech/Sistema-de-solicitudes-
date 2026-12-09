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

  // --- Capacitaciones ------------------------------------------------------------------------
  function vistaCaps(x) {
    var todas = x.capacitaciones || [];
    var h = hoy(), m = mes();
    var realizadasMes = todas.filter(function (c) { return c.estado === 'REALIZADA' && c.fecha.slice(0, 7) === m; });
    var proximas = todas.filter(function (c) { return c.estado === 'PROGRAMADA' && c.fecha >= h; });
    var atrasadas = todas.filter(function (c) { return c.estado === 'PROGRAMADA' && c.fecha < h; });
    var personasMes = realizadasMes.reduce(function (s, c) { return s + c.asistieron; }, 0);
    var certs = todas.reduce(function (s, c) { return s + c.asistentes.filter(function (a) { return a.certificado; }).length; }, 0);
    var kpis = '<div class="sx2-fila-kpis">' +
      U.kpi({ i: 0, icono: 'check', tono: 'ok', etiqueta: 'Realizadas este mes', valor: realizadasMes.length, unidad: 'capacitaciones' }) +
      U.kpi({ i: 1, icono: 'calendario', tono: 'info', etiqueta: 'Próximas', valor: proximas.length, unidad: 'programadas', filtro: 'proximas', activo: filtroCap_ === 'proximas' }) +
      U.kpi({ i: 2, icono: 'equipo', tono: 'primario', etiqueta: 'Personas capacitadas', valor: personasMes, unidad: 'este mes' }) +
      U.kpi({ i: 3, icono: atrasadas.length ? 'alerta' : 'medalla', tono: atrasadas.length ? 'alerta' : 'neutro', etiqueta: atrasadas.length ? 'Sin cerrar' : 'Certificados',
        valor: atrasadas.length || certs, unidad: atrasadas.length ? 'programadas que ya pasaron' : 'emitidos', filtro: atrasadas.length ? 'atrasadas' : null, activo: filtroCap_ === 'atrasadas' }) +
      '</div>';
    var vacio = sinClientes(x);
    if (vacio) return kpis + vacio;
    var FILTROS = [['proximas', 'Próximas', proximas.length], ['atrasadas', 'Sin cerrar', atrasadas.length], ['realizadas', 'Realizadas', todas.filter(function (c) { return c.estado === 'REALIZADA'; }).length], ['todas', 'Todas', todas.length]];
    var chips = '<div class="pc-filtros sx2-entra" style="--i:2">' + FILTROS.map(function (f) {
      return U.chip({ texto: f[1], n: f[2], activo: filtroCap_ === f[0], tono: f[0] === 'atrasadas' && f[2] ? 'alerta' : null, clase: 'js-pt-capf', datos: { v: f[0] } });
    }).join('') + '</div>';
    var barra = '<div class="pc-barra sx2-entra" style="--i:3"><input type="search" class="sx2-input js-pt-busca" data-vista="capacitaciones" id="pt-busca" placeholder="Buscar cliente, tema o asistente…" value="' + U.esc(buscaCap_) + '" />' +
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
      var atrasada = c.estado === 'PROGRAMADA' && c.fecha < h;
      return '<tr data-cap="' + U.esc(c.capacitacion_id) + '"><td class="pt-fecha' + (atrasada ? ' pf-vencida' : '') + '">' + fecha(c.fecha) + (c.hora ? '<span class="sx2-tenue"> ' + c.hora + '</span>' : '') + '</td>' +
        '<td><button type="button" class="pc-nombre js-pt-cap">' + U.esc(c.tema) + '</button><span class="pc-rut">' + U.esc(c.cliente) + '</span></td>' +
        '<td><span class="pc-plat pc-plat--' + c.plataforma.toLowerCase() + '">' + U.esc(nombreDe(x.plataformas, c.plataforma)) + '</span></td>' +
        '<td>' + U.esc(persona(x, c.capacitador_email)) + '<span class="pc-rut">' + U.esc(nombreDe(x.modalidades, c.modalidad)) + '</span></td>' +
        '<td>' + (c.asistentes.length ? c.asistieron + ' de ' + c.asistentes.length : '<span class="sx2-tenue">—</span>') + '</td>' +
        '<td>' + U.badge(atrasada ? 'Sin cerrar' : nombreDe(x.estados, c.estado), atrasada ? 'alerta' : TONO_CAP[c.estado]) + '</td></tr>';
    }).join('');
    return kpis + chips + barra + '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:4"><div class="bb-tabla-caja"><table class="bb-tabla pc-tabla"><thead><tr>' +
      '<th>Fecha</th><th>Capacitación</th><th>Plataforma</th><th>Quién capacitó</th><th>Asistieron</th><th>Estado</th></tr></thead><tbody>' +
      (filas || '<tr><td colspan="6" class="sx2-tenue" style="text-align:center;padding:28px">' + (todas.length ? 'Nada con esos filtros.' : 'Todavía no hay capacitaciones. Usa «Nueva capacitación».') + '</td></tr>') +
      '</tbody></table></div><p class="pc-pie sx2-tenue">' + lista.length + ' de ' + todas.length + ' capacitaciones</p></section>';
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
