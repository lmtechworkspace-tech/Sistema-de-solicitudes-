/**
 * depto-plataformas-v2.js — Departamento de Plataformas (19-12-2026, propuesta aprobada por el dueño).
 *
 * Solo lo que el Intranet RLD no cubre: capacitaciones a clientes, soporte, tickets, mejoras y
 * empresas se registran allá. Aquí, el control del departamento:
 *   Hoy · Personas (ficha de cada persona) · Plataformas (ficha: Traspaso, Ruta y habilitación,
 *   Procedimiento) · Bitácora · Migración GDE · Ajustes. Las practicantes, además, «Mi ruta»:
 *   sus videos y pruebas de cada plataforma, dentro del módulo (fase 2, 20-12).
 * Lo ven el equipo, las jefaturas que le entregan plataformas y la Dirección. Los videos para
 * todo el grupo siguen en la Biblioteca. Backend: backend/logica/deptoPlataformas.js.
 */
(function () {
  'use strict';

  var U = UIv2;
  var MOD = 'depto_plataformas';
  var VISTAS = [
    { id: 'inicio', nombre: 'Hoy', icono: 'inicio', descripcion: 'Lo que espera tu decisión' },
    { id: 'ruta', nombre: 'Mi ruta', icono: 'libro', descripcion: 'Tus videos y pruebas de cada plataforma' },
    { id: 'equipo', nombre: 'Personas', icono: 'equipo', descripcion: 'La ficha de cada persona: ruta, semana, nota y observaciones' },
    { id: 'plataformas', nombre: 'Plataformas', icono: 'capas', descripcion: 'Traspaso, ruta y procedimiento' },
    { id: 'calendario', nombre: 'Calendario', icono: 'calendario', descripcion: 'Cada plataforma hasta marzo: metas y plazos' },
    { id: 'informe', nombre: 'Informe semanal', icono: 'grafico', descripcion: 'Para Dirección: se copia o se imprime' },
    { id: 'bitacora', nombre: 'Bitácora', icono: 'documento', descripcion: 'Lo aprendido, paso a paso' },
    { id: 'migracion', nombre: 'Migración GDE', icono: 'empresa', descripcion: 'Los clientes al GDE nuevo' },
    { id: 'trabajadores', nombre: 'Control de trabajadores', icono: 'gafete', descripcion: 'Migración GDE: cada persona de la planilla contra su ficha' },
    { id: 'ajustes', nombre: 'Ajustes', icono: 'ajustes', descripcion: 'Acceso y plataformas' }
  ];
  var NIVEL = { FORMACION: ['En formación', 'alerta'], HABILITADA: ['Habilitada', 'ok'], FORMADORA: ['Formadora', 'primario'] };
  // Códigos de PLAT_EQUIPO (19-12): ENCARGADA es la jefatura del departamento; JEFATURA, la de una plataforma.
  var ROL = { ENCARGADA: 'Jefatura del departamento', JEFATURA: 'Jefatura de plataforma', PRACTICANTE: 'Practicante', APOYO: 'Apoyo', DIRECCION: 'Dirección', ADMIN: 'Administración' };
  var ENTREGA = { PENDIENTE: ['Pendiente', 'neutro'], SUBIDA: ['Subida', 'info'], RECIBIDA: ['Recibida', 'ok'] };
  var PROC = { BORRADOR: ['Borrador', 'neutro'], PROPUESTO: ['Por aprobar', 'alerta'], APROBADO: ['Aprobado', 'ok'] };

  var vista_ = 'inicio', plat_ = '', tab_ = 'traspaso', datos_ = null, turno_ = 0, filtroMig_ = '', buscaMig_ = '';
  var persona_ = '', rutaPlat_ = '', video_ = null, tic_ = null; // fase 2: la ficha abierta, la plataforma de «Mi ruta» y el video que se mira

  function api(accion, d) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) { return { ok: false, message: (e && e.message) || 'No se pudo conectar.' }; });
  }
  function aviso(t, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: t, tipo: tipo || 'exito' }); }
  function seccion() { return document.getElementById('modulo-' + MOD); }
  function contenedor() {
    var s = seccion();
    if (!s) return null;
    var c = document.getElementById('depto-v2');
    if (!c) { c = document.createElement('div'); c.id = 'depto-v2'; c.className = 'sx2 dp'; s.appendChild(c); }
    return c;
  }
  function puede(k) { return !!(datos_ && datos_.yo && datos_.yo.puede && datos_.yo.puede[k]); }
  function rol() { return datos_ && datos_.yo ? datos_.yo.rol : ''; }
  function practicante() { return rol() === 'PRACTICANTE' || rol() === 'APOYO'; }
  function jefaDepto() { return rol() === 'ENCARGADA' || rol() === 'ADMIN'; }
  function nombre(email) { return (datos_ && datos_.nombres && datos_.nombres[email]) || email || '—'; }
  function platDe(id) { return (datos_ && datos_.plataformas || []).filter(function (p) { return p.id === id; })[0] || null; }
  function nombrePlat(id) { var p = platDe(id); return p ? p.nombre : (id || ''); }
  function hoy() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); }
  function fecha(iso) {
    if (!iso) return '—';
    var x = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    return isNaN(x) ? '—' : x.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' });
  }
  function nota(n) { return n === null || n === undefined ? '—' : Number(n).toFixed(1).replace('.', ','); }
  function opciones(lista, sel, vacio) {
    return (vacio !== undefined ? '<option value="">' + U.esc(vacio) + '</option>' : '') + lista.map(function (o) {
      return '<option value="' + U.esc(o[0]) + '"' + (o[0] === sel ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>';
    }).join('');
  }
  function platOpciones(sel, vacio) { return opciones((datos_.plataformas || []).map(function (p) { return [p.id, p.nombre]; }), sel, vacio); }
  function personaOpciones(sel, sinJefaturas) {
    return opciones((datos_.equipo || []).filter(function (e) { return !sinJefaturas || e.rol !== 'JEFATURA'; }).map(function (e) { return [e.usuario_email, e.nombre]; }), sel);
  }

  // --- Árbol del sidebar -----------------------------------------------------------------
  // Fase 1 (20-12): cada rol ve su propio menú. La jefatura dirige y la practicante trabaja.
  var MENU = {
    depto: [['inicio', 'Hoy'], ['equipo', 'Personas'], ['plataformas', 'Plataformas'], ['calendario', 'Calendario'], ['bitacora', 'Bitácora'], ['migracion', 'Migración GDE'], ['informe', 'Informe semanal'], ['ajustes', 'Ajustes']],
    plat: [['inicio', 'Hoy'], ['plataformas', 'Mis plataformas'], ['calendario', 'Calendario'], ['equipo', 'Personas']],
    prac: [['inicio', 'Hoy'], ['ruta', 'Mi ruta'], ['bitacora', 'Mi bitácora'], ['migracion', 'Migración GDE'], ['plataformas', 'Plataformas']],
    dir: [['inicio', 'Resumen'], ['informe', 'Informe semanal'], ['plataformas', 'Plataformas'], ['calendario', 'Calendario'], ['equipo', 'Personas'], ['migracion', 'Migración GDE']]
  };
  function menu() {
    if (!datos_) return MENU.depto;
    // Control de trabajadores (21-12): quien solo está en él no ve el resto del departamento.
    var ct = ['trabajadores', 'Control de trabajadores'], tr = datos_.trabajadores || {};
    if (datos_.solo_trabajadores) return [ct];
    var m = jefaDepto() ? MENU.depto : rol() === 'JEFATURA' ? MENU.plat : practicante() ? MENU.prac : MENU.dir;
    if (!tr.entra && (practicante() || rol() === 'JEFATURA')) return m;
    var i = m.map(function (x) { return x[0]; }).indexOf('migracion');
    return i === -1 ? m.concat([ct]) : m.slice(0, i + 1).concat([ct], m.slice(i + 1));
  }
  function nombreVista(id) { var m = menu().filter(function (x) { return x[0] === id; })[0]; return m ? m[1] : ''; }
  function visible(id) { return menu().some(function (x) { return x[0] === id; }); }
  function registrarArbol() {
    if (!window.SigsoNav) return;
    SigsoNav.registrar(MOD, {
      nombre: 'Dpto. de Plataformas',
      submodulos: menu().map(function (m) {
        var v = VISTAS.filter(function (x) { return x.id === m[0]; })[0];
        var it = { id: v.id, nombre: m[1] };
        var r = datos_ && datos_.resumen;
        if (r && v.id === 'bitacora' && puede('revisar') && r.bitacora_por_revisar) { it.badge = r.bitacora_por_revisar; it.tono = 'alerta'; }
        if (r && v.id === 'plataformas' && r.entregas_vencidas && !practicante()) { it.badge = r.entregas_vencidas; it.tono = 'critico'; }
        var h = datos_ && datos_.hoy;
        if (h && v.id === 'inicio' && h.bandeja.length) { it.badge = h.bandeja.length; it.tono = 'alerta'; }
        return { id: v.id, nombre: m[1], icono: v.icono, descripcion: v.descripcion, plano: true, items: [it] };
      }),
      visible: function (id) { return visible(id); }
    });
    if (window.SigsoShell && SigsoShell.refrescarArbol) SigsoShell.refrescarArbol();
  }

  // --- Carga -------------------------------------------------------------------------------
  function cabecera(titulo, sub, acciones) {
    var miga = vista_ === 'plataforma' ? ['plataformas', nombreVista('plataformas') || 'Plataformas'] : vista_ === 'persona' ? ['equipo', nombreVista('equipo') || 'Personas'] : null;
    return '<header class="sx2-cabecera dp-cab sx2-entra"><div class="sx2-cabecera__txt"><nav class="dp-migas" aria-label="Ruta"><span>Dpto. de Plataformas</span>' +
      (miga ? U.ico('derecha', 12) + '<button type="button" class="js-dp-ir" data-v="' + miga[0] + '">' + U.esc(miga[1]) + '</button>' : '') + '</nav>' +
      '<h1>' + U.esc(titulo) + '</h1>' + (sub ? '<span class="dp-sub">' + U.esc(sub) + '</span>' : '') + '</div>' +
      '<div class="sx2-cabecera__acciones">' + (acciones || '') + U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-dp-recargar' }) + '</div></header>';
  }
  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina">' + cabecera('Departamento de Plataformas') + U.esqueleto('kpis', 4) + U.esqueleto('tabla', 6) + '</div>';
    api('getDeptoPlataformas', {}).then(function (r) {
      if (t !== turno_) return;
      var c2 = contenedor();
      if (!c2) return;
      if (!r || !r.ok) {
        c2.innerHTML = '<div class="sx2-pagina">' + cabecera('Departamento de Plataformas') + U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'No se pudo abrir',
          texto: (r && r.message) || 'Inténtalo de nuevo.' }) }) + '</div>';
        return;
      }
      datos_ = r.data;
      registrarArbol();
      if (datos_.solo_trabajadores) vista_ = 'trabajadores';
      if (vista_ !== 'plataforma' && vista_ !== 'persona' && !visible(vista_)) vista_ = 'inicio';
      if (vista_ === 'persona' && !visible('equipo')) vista_ = 'inicio';
      pintar();
    });
  }
  function irA(v, extra) {
    if (v === 'plataforma' && extra) { plat_ = extra; tab_ = 'traspaso'; }
    if (v === 'persona' && extra) persona_ = extra;
    var ficha = v === 'plataforma' || v === 'persona';
    vista_ = ficha || VISTAS.some(function (x) { return x.id === v; }) ? v : 'inicio';
    if (datos_ && !ficha && !visible(vista_)) vista_ = 'inicio';
    if (datos_ && vista_ === 'persona' && !visible('equipo')) vista_ = 'inicio';
    if (datos_ && datos_.solo_trabajadores) vista_ = 'trabajadores';
    if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_ === 'plataforma' ? 'plataformas' : vista_ === 'persona' ? 'equipo' : vista_);
    window.scrollTo(0, 0);
    if (datos_) pintar(); else cargar();
  }
  function pintar() {
    var c = contenedor();
    if (!c || !datos_) return;
    var html;
    if (vista_ === 'trabajadores') {
      var mt = c.querySelector('.mt');
      if (!mt) { c.innerHTML = '<div class="sx2-pagina"><div class="mt"></div></div>'; mt = c.querySelector('.mt'); }
      window.SigsoMigTrab.montar(mt, datos_.trabajadores || {});
      return;
    }
    if (vista_ === 'plataformas') html = vPlataformas();
    else if (vista_ === 'plataforma') html = vFicha();
    else if (vista_ === 'equipo') html = vEquipo();
    else if (vista_ === 'persona') html = vPersona();
    else if (vista_ === 'calendario') html = vCalendario();
    else if (vista_ === 'informe') html = vInforme();
    else if (vista_ === 'ruta') html = vRuta();
    else if (vista_ === 'bitacora') html = vBitacora();
    else if (vista_ === 'migracion') html = vMigracion();
    else if (vista_ === 'ajustes') html = vAjustes();
    else html = vInicio();
    c.innerHTML = '<div class="sx2-pagina">' + html + '</div>';
    U.animar(c);
  }

  // --- Piezas ----------------------------------------------------------------------------------
  function pasos(n) {
    var h = '<span class="dp-pasos" role="img" aria-label="Paso ' + n + ' de 5">';
    for (var i = 1; i <= 5; i++) h += '<span class="dp-paso' + (i < n ? ' dp-paso--listo' : i === n ? ' dp-paso--actual' : '') + '"></span>';
    return h + '</span>';
  }
  function pasoTxt(n) { return n ? 'Paso ' + n + ' de 5 · ' + datos_.pasos[n - 1].titulo : 'No empieza'; }
  function tabla(cabs, filas, vacio) {
    return '<div class="bb-tabla-caja"><table class="bb-tabla dp-tabla"><thead><tr>' + cabs.map(function (h) { return '<th>' + U.esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (filas || '<tr><td colspan="' + cabs.length + '" class="sx2-tenue dp-nada">' + U.esc(vacio || 'Nada todavía.') + '</td></tr>') + '</tbody></table></div>';
  }

  // --- Hoy (fase 1, 20-12) -------------------------------------------------------------------
  // La jefatura ve lo que espera su decisión, con el botón ahí mismo; las alertas que el sistema
  // detecta; los próximos plazos y cómo va el equipo. La practicante, sus tareas, su ruta y su bitácora.
  var TIPO_HOY = {
    RECIBIR: ['Recibir', 'info', 'Recibir'], SUBIR: ['Subir', 'info', 'Subir'], HABILITAR: ['Habilitar', 'ok', 'Habilitar'], APROBAR: ['Aprobar', 'primario', 'Revisar'],
    PASO: ['Paso', 'primario', 'Pasar al paso 2'], REVISAR: ['Bitácora', 'alerta', 'Leer'], NOTA: ['Nota', 'neutro', 'Poner nota']
  };
  function lineaResumen() {
    var r = datos_.resumen;
    return 'Plataformas ' + r.traspasadas + ' de ' + r.total_plataformas + ' traspasadas · Entregas ' + r.entregas_recibidas + ' de ' + r.entregas_total +
      ' · Equipo habilitado ' + r.habilitadas + ' de ' + r.equipo + ' · Migración ' + r.clientes_completos + ' de ' + r.clientes_total;
  }
  function filaHoy(x) {
    var t = TIPO_HOY[x.tipo] || ['', 'neutro', 'Abrir'];
    return '<li class="dp-hoy"><span class="dp-hoy__tipo sx2-tono-' + t[1] + '">' + U.esc(t[0]) + '</span>' +
      '<span class="dp-hoy__txt"><b>' + U.esc(x.titulo) + '</b><span class="sx2-tenue">' + U.esc(x.sub || '') + '</span></span>' +
      (x.enlace ? '<a class="sx2-enlace dp-hoy__ver" href="' + U.esc(x.enlace) + '" target="_blank" rel="noopener">Ver</a>' : '') +
      U.boton({ texto: t[2], sm: true, variante: 'primario', clase: 'js-dp-hoy', datos: { tipo: x.tipo, plat: x.plataforma || '', ref: x.ref || '', vista: x.vista || '' } }) + '</li>';
  }
  function vInicio() {
    if (practicante()) return vHoyPracticante();
    var h = datos_.hoy || { bandeja: [], alertas: [], plazos: [], equipo: [] }, yo = datos_.yo;
    var esDir = rol() === 'DIRECCION';
    var titulo = esDir ? 'Resumen del departamento' : 'Hoy';
    var sub = lineaResumen();
    var bandeja = esDir ? '' : U.card({ titulo: 'Espera tu decisión', icono: 'bandeja', i: 1, sub: h.bandeja.length ? String(h.bandeja.length) : '',
      cuerpo: h.bandeja.length ? '<ul class="dp-hoys">' + h.bandeja.map(filaHoy).join('') + '</ul>'
        : '<p class="sx2-tenue dp-nada">Nada espera tu decisión. ' + (puede('tareas') ? 'Puedes asignar las tareas de mañana desde Equipo.' : '') + '</p>' });
    var alertas = h.alertas.length ? '<section class="sx2-card sx2-entra dp-alertas" style="--i:2"><h2 class="dp-alertas__t">' + U.ico('alerta', 16) + ' Alertas</h2><ul>' +
      h.alertas.slice(0, 6).map(function (a) {
        var dest = a.plataforma ? ' class="js-dp-plat" data-id="' + U.esc(a.plataforma) + '" tabindex="0"'
          : a.persona && visible('equipo') ? ' class="js-dp-persona" data-email="' + U.esc(a.persona) + '" tabindex="0"'
          : a.vista ? ' class="js-dp-ir" data-v="' + U.esc(a.vista) + '" tabindex="0"' : '';
        return '<li' + dest + '><span class="dp-punto sx2-tono-' + (a.tono === 'critico' ? 'critico' : a.tono === 'info' ? 'info' : 'alerta') + '"></span><span>' + U.esc(a.texto) + '</span></li>';
      }).join('') + '</ul>' + (h.alertas.length > 6 ? '<p class="sx2-tenue dp-pie">Y ' + (h.alertas.length - 6) + ' más.</p>' : '') + '</section>' : '';
    var plazos = U.card({ titulo: 'Próximos plazos', icono: 'calendario', i: 3,
      cuerpo: h.plazos.length ? '<ul class="dp-plazos">' + h.plazos.map(function (z) {
        var cerca = z.fecha <= hoy();
        return '<li class="js-dp-plat" data-id="' + U.esc(z.plataforma) + '" tabindex="0"><span class="dp-plazos__f' + (z.vencida ? ' dp-vencida' : cerca ? ' dp-cerca' : '') + '">' + fecha(z.fecha) + '</span>' +
          '<span><b>' + U.esc(z.titulo) + '</b><span class="sx2-tenue">' + U.esc(z.plataforma_nombre + (z.responsable ? ' · ' + z.responsable : '')) + '</span></span></li>';
      }).join('') + '</ul>' + (h.plazos_total > h.plazos.length ? '<p class="sx2-tenue dp-pie">Y ' + (h.plazos_total - h.plazos.length) + ' más en cada plataforma.</p>' : '')
        : '<p class="sx2-tenue dp-nada">Sin plazos pendientes.</p>' });
    var equipo = h.equipo.length ? U.card({ titulo: 'Equipo hoy', icono: 'equipo', i: 4,
      cuerpo: '<ul class="dp-eqhoy">' + h.equipo.map(function (e) {
        var ruta = e.ruta.map(function (r) { return nombrePlat(r.plataforma) + ' ' + Math.round(100 * r.hechos / r.total) + ' %'; }).join(' · ');
        var pct = e.tareas_total ? Math.round(100 * e.tareas_hechas / e.tareas_total) : 0;
        return '<li class="js-dp-persona" data-email="' + U.esc(e.usuario_email) + '" tabindex="0"><span class="dp-eqhoy__n"><b>' + U.esc(e.nombre) + '</b><span class="sx2-tenue">' + (e.tareas_total ? e.tareas_hechas + ' de ' + e.tareas_total + ' tareas' : 'Sin tareas hoy') + (ruta ? ' · ' + U.esc(ruta) : '') + '</span></span>' +
          '<span class="dp-eqhoy__barra" aria-hidden="true"><span style="width:' + pct + '%"></span></span></li>';
      }).join('') + '</ul>' + (puede('tareas') ? '<div class="dp-acciones">' + U.boton({ texto: 'Asignar tareas', icono: 'mas', sm: true, variante: 'fantasma', clase: 'js-dp-tarea-nueva' }) + '</div>' : '') }) : '';
    var lado = alertas + plazos + equipo;
    if (esDir) return cabecera(titulo, sub) + '<div class="dp-dos">' + tablaPlataformas(datos_.plataformas, 5) + '<div class="dp-lado">' + alertas + plazos + '</div></div>';
    return cabecera(titulo, sub) + '<div class="dp-dos">' + bandeja + '<div class="dp-lado">' + lado + '</div></div>';
  }
  function vHoyPracticante() {
    var yo = datos_.yo;
    var mias = datos_.tareas;
    var tareas = mias.length ? '<ul class="dp-tareas">' + mias.map(function (t) {
      return '<li class="dp-tarea' + (t.hecha ? ' dp-tarea--hecha' : '') + '"><label><input type="checkbox" class="js-dp-tarea" data-id="' + U.esc(t.tarea_id) + '"' + (t.hecha ? ' checked' : '') + ' /> <span>' + U.esc(t.titulo) + '</span></label>' +
        '<span class="sx2-tenue">' + (t.plataforma_id ? U.esc(nombrePlat(t.plataforma_id)) + ' · ' : '') + '<span class="' + (t.atrasada ? 'dp-vencida' : '') + '">' + fecha(t.fecha) + '</span></span></li>';
    }).join('') + '</ul>' : '<p class="sx2-tenue dp-nada">Sin tareas para hoy.</p>';
    var cTareas = U.card({ titulo: 'Mis tareas de hoy', icono: 'tareas', i: 1, cuerpo: tareas });
    var yoEq = datos_.equipo.filter(function (e) { return e.yo; })[0];
    var rutas = yoEq ? yoEq.niveles.filter(function (n) { return n.total; }) : [];
    var cRuta = U.card({ titulo: 'Mi ruta', icono: 'libro', i: 2, accion: { texto: 'Ver todo', clase: 'js-dp-ir', datos: { v: 'ruta' } },
      cuerpo: rutas.length ? '<ul class="dp-eqhoy">' + rutas.map(function (n) {
        var niv = NIVEL[n.nivel] || NIVEL.FORMACION;
        return '<li class="js-dp-miruta" data-id="' + U.esc(n.plataforma) + '" tabindex="0"><span class="dp-eqhoy__n"><b>' + U.esc(nombrePlat(n.plataforma)) + '</b><span class="sx2-tenue">' + n.hechos + ' de ' + n.total + ' módulos · ' + niv[0] + '</span></span>' +
          '<span class="dp-eqhoy__barra" aria-hidden="true"><span style="width:' + Math.round(100 * n.hechos / n.total) + '%"></span></span></li>';
      }).join('') + '</ul>' : '<p class="sx2-tenue dp-nada">Todavía no tienes una ruta asignada.</p>' });
    var hoyBit = datos_.bitacora.some(function (b) { return b.usuario_email === yo.email && b.fecha === hoy(); });
    var cBit = U.card({ titulo: 'Mi bitácora', icono: 'documento', i: 3,
      cuerpo: '<p class="dp-nada' + (hoyBit ? ' sx2-tenue' : '') + '">' + (hoyBit ? 'Ya escribiste lo de hoy.' : 'Todavía no escribes lo de hoy: qué hiciste y cómo, paso a paso.') + '</p>' +
        '<div class="dp-acciones">' + U.boton({ texto: hoyBit ? 'Escribir otra entrada' : 'Escribir lo de hoy', icono: 'mas', sm: true, variante: hoyBit ? 'fantasma' : 'primario', clase: 'js-dp-bit-nueva' }) + '</div>' });
    return cabecera('Buen día, ' + String(yo.nombre || '').split(' ')[0], 'Tus tareas, tu ruta y tu bitácora. Lo de clientes (capacitaciones, soporte, tickets) se registra en el Intranet RLD.') +
      '<div class="dp-dos">' + cTareas + '<div class="dp-lado">' + cRuta + cBit + '</div></div>';
  }
  // --- Mi ruta (fase 2, 20-12) ------------------------------------------------------------------
  // La practicante hace su ruta aquí: mira cada video (queda la misma constancia de la Biblioteca)
  // y rinde la prueba del módulo (80 %). Con la ruta completa, la jefatura confirma la habilitación.
  var EST_MOD = { APROBADO: ['Aprobado', 'ok'], VISTO: ['Visto', 'ok'], HECHO: ['Hecho', 'ok'], REPROBADO: ['Por repetir', 'critico'], PENDIENTE: ['Pendiente', 'neutro'], PREPARACION: ['Opcional', 'neutro'] };
  function vRuta() {
    var rs = datos_.mi_ruta || [];
    if (!rs.length) return cabecera('Mi ruta', 'Tus videos y pruebas de cada plataforma.') +
      U.card({ cuerpo: U.vacio({ icono: 'libro', titulo: 'Todavía sin ruta', texto: 'La jefatura arma la ruta de cada plataforma; aparecerá aquí.' }) });
    if (!rs.some(function (x) { return x.plataforma_id === rutaPlat_; })) rutaPlat_ = (rs.filter(function (x) { return !x.completa; })[0] || rs[0]).plataforma_id;
    var p = rs.filter(function (x) { return x.plataforma_id === rutaPlat_; })[0];
    var tabs = rs.length > 1 ? '<div class="sx2-tabs dp-tabs" role="tablist" aria-label="Plataformas">' + rs.map(function (x) {
      return '<button type="button" role="tab" class="sx2-tabs__op js-dp-rplat" data-id="' + U.esc(x.plataforma_id) + '" aria-selected="' + (x === p) + '">' + U.esc(x.nombre) +
        ' <span class="dp-tabs__n">' + x.hechos + '/' + x.total + '</span></button>';
    }).join('') + '</div>' : '';
    var niv = NIVEL[p.nivel] || NIVEL.FORMACION;
    var txt = p.completa ? (p.nivel === 'FORMACION' ? 'Completaste la ruta: la jefatura confirmará tu habilitación.' : 'Ruta completa.')
      : p.hechos + ' de ' + p.total + ' módulos listos. En cada módulo, abre sus videos y después rinde la prueba (se aprueba con 80 %).';
    var res = '<section class="sx2-card sx2-entra dp-rres" style="--i:1"><div class="dp-rres__txt"><h2>' + U.esc(p.nombre) + ' ' + U.badge(niv[0], niv[1]) + '</h2>' +
      '<span class="sx2-tenue">' + U.esc(txt) + '</span></div><div class="dp-rres__barra">' + U.barra(p.total ? p.hechos * 100 / p.total : 0, p.completa ? 'ok' : 'primario', true) + '</div></section>';
    return cabecera('Mi ruta', 'Tus videos y pruebas de cada plataforma, aquí mismo.') + tabs + res +
      '<ol class="dp-mods">' + p.modulos.map(function (m, i) { return filaModulo(m, i); }).join('') + '</ol>';
  }
  function filaModulo(m, i) {
    var est = EST_MOD[m.estado] || EST_MOD.PENDIENTE;
    var videos = m.videos || [];
    var pct = m.mejor_pct !== null && m.mejor_pct !== undefined ? ' · ' + (m.estado === 'APROBADO' ? '' : 'mejor ') + m.mejor_pct + ' %' : '';
    var acc = '';
    if (m.evaluable && !m.listo) {
      var falta = videos.filter(function (v) { return !v.falta && !v.nivel; }).length;
      acc = U.boton({ texto: m.intentos ? 'Volver a rendir' : 'Rendir la prueba', icono: 'check', sm: true, variante: falta ? 'fantasma' : 'primario', clase: 'js-dp-rendir', datos: { id: m.modulo_id }, deshabilitado: !!falta }) +
        (falta ? '<span class="sx2-tenue dp-mod__ayuda">Primero abre ' + (falta === 1 ? 'el video' : 'los ' + falta + ' videos') + ' de este módulo.</span>' : '<span class="sx2-tenue dp-mod__ayuda">' + m.preguntas + ' preguntas · se aprueba con 80 %</span>');
    } else if (!videos.length && !m.evaluable && !m.listo) acc = '<span class="sx2-tenue dp-mod__ayuda">' + U.ico('persona', 14) + ' Sesión con la jefatura: la marca ella cuando la hagan.</span>';
    return '<li class="sx2-card sx2-entra dp-mod' + (m.listo ? ' es-listo' : '') + '" style="--i:' + Math.min(i + 2, 9) + '">' +
      '<span class="dp-mod__n" aria-hidden="true">' + (m.listo ? U.ico('check', 16) : i + 1) + '</span>' +
      '<div class="dp-mod__cuerpo"><div class="dp-mod__cab"><b>' + U.esc(m.titulo) + '</b>' + U.badge(est[0] + pct, est[1]) + '</div>' +
        (m.descripcion ? '<p class="dp-mod__desc">' + U.esc(m.descripcion) + '</p>' : '') +
        (videos.length ? '<div class="dp-vids">' + videos.map(function (v) {
          if (v.falta) return '<span class="dp-vid dp-vid--falta">' + U.ico('alerta', 14) + U.esc(v.codigo) + ' · ya no está en la Biblioteca</span>';
          var ok = v.nivel === 'CONFIRMADO';
          return '<button type="button" class="dp-vid js-dp-video' + (ok ? ' es-visto' : v.nivel ? ' es-abierto' : '') + '" data-mod="' + U.esc(m.modulo_id) + '" data-cod="' + U.esc(v.codigo) + '">' +
            '<span class="dp-vid__ico" aria-hidden="true">' + U.ico(ok ? 'check' : 'ojo', 14) + '</span><span class="dp-vid__t">' + U.esc(v.titulo) + '</span>' +
            '<span class="dp-vid__d">' + (ok ? 'Visto' : v.nivel === 'VISTO' ? 'Falta confirmar' : v.nivel ? 'Empezado' : U.esc(v.duracion || 'Ver')) + '</span></button>';
        }).join('') + '</div>' : '') +
        (acc ? '<div class="dp-mod__acc">' + acc + '</div>' : '') + '</div></li>';
  }
  // El video en un panel: la vista previa de Drive y debajo la constancia (al 70 % de lo que dura se
  // activa «Lo vi completo»). El tiempo cuenta con el panel abierto y la pantalla a la vista.
  function videoDe(modId, cod) {
    var v = null;
    (datos_.mi_ruta || []).forEach(function (p) { p.modulos.forEach(function (m) { if (m.modulo_id === modId) (m.videos || []).forEach(function (x) { if (x.codigo === cod) v = x; }); }); });
    return v;
  }
  function mmss(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function constancia(v) {
    if (v.nivel === 'CONFIRMADO') return '<span class="dp-cons__ok" aria-hidden="true">' + U.ico('check', 16) + '</span><p class="dp-cons__txt"><b>Lo viste completo.</b> Quedó la constancia con tu nombre, la fecha y la hora.</p>';
    var pct = Math.min(100, Math.round(100 * (v.segundos || 0) / (v.umbral || 60))), listo = pct >= 100;
    return '<div class="dp-cons__txt"><p>' + (listo ? 'Ya lo tuviste abierto lo suficiente. Confirma que lo viste.'
        : 'Llevas <b>' + mmss(v.segundos) + '</b>' + (v.duracion ? ' de ' + U.esc(v.duracion) : '') + '. Al 70 % (' + mmss(v.umbral) + ') se activa «Lo vi completo».') + '</p>' +
      U.barra(pct, listo ? 'ok' : 'primario') + '</div>' +
      U.boton({ texto: 'Lo vi completo', icono: 'check', sm: true, variante: listo ? 'primario' : 'fantasma', clase: 'js-dp-confirmar', deshabilitado: !listo });
  }
  function pintarCons() { var c = document.getElementById('dp-cons'); if (c && video_) c.innerHTML = constancia(video_.v); }
  function detenerVideo() { if (tic_) { clearInterval(tic_); tic_ = null; } }
  function verVideo(modId, cod) {
    var v = videoDe(modId, cod);
    if (!v) return;
    detenerVideo();
    var d = U.drawer({
      titulo: v.titulo, subtitulo: '<span class="sx2-tenue">' + U.esc(v.codigo + (v.duracion ? ' · ' + v.duracion : '')) + '</span>',
      cuerpo: '<div class="dp-player' + (v.vertical ? ' dp-player--vertical' : '') + '">' + (v.vista_previa
          ? '<div class="dp-player__marco"><iframe src="' + U.esc(v.vista_previa) + '" title="' + U.esc(v.titulo) + '" allow="autoplay; fullscreen" allowfullscreen></iframe></div>'
          : '<p class="sx2-tenue">Este video no tiene vista previa.' + (v.link ? ' <a href="' + U.esc(v.link) + '" target="_blank" rel="noopener">Ábrelo en Drive</a>.' : '') + '</p>') + '</div>' +
        '<div class="dp-cons" id="dp-cons" aria-live="polite">' + constancia(v) + '</div>' +
        '<p class="sx2-tenue dp-cons__ayuda">Es la misma constancia de la Biblioteca: cuenta para tu inducción y para esta ruta.</p>',
      alCerrar: function () { detenerVideo(); video_ = null; cargar(true); }
    });
    d.el.classList.add('sx2-drawer--ancho');
    video_ = { v: v, d: d };
    api('marcarVistoBiblioteca', { material_id: v.material_id }).then(function (r) { if (r && r.ok && !v.nivel) v.nivel = 'ABIERTO'; });
    if (v.nivel === 'CONFIRMADO') return;
    tic_ = setInterval(function () {
      if (!video_ || video_.v !== v || !document.body.contains(d.el)) { detenerVideo(); return; }
      if (document.visibilityState !== 'visible' || (v.segundos || 0) >= (v.umbral || 60)) return;
      api('progresoVideoBiblioteca', { material_id: v.material_id, segundos: 15 }).then(function (r) {
        if (!r || !r.ok) return;
        v.segundos = r.data.segundos; v.umbral = r.data.umbral; if (r.data.nivel) v.nivel = r.data.nivel;
        pintarCons();
      });
    }, 15000);
  }
  function confirmarVideo() {
    if (!video_) return;
    var v = video_.v;
    api('confirmarVistoBiblioteca', { material_id: v.material_id }).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo confirmar.', 'error'); return; }
      v.nivel = 'CONFIRMADO'; detenerVideo(); pintarCons();
      aviso('Listo: quedó la constancia de que lo viste.');
    });
  }
  // La prueba del módulo: preguntas al azar del banco (plataformasCursos.js), 80 % para aprobar.
  function rendir(modId) {
    api('empezarModuloPlat', { modulo_id: modId }).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo empezar.', 'error'); return; }
      var e = r.data;
      var campos = '<p class="sx2-tenue dp-form__ayuda">' + e.preguntas.length + ' preguntas del banco del módulo. Se aprueba con ' + e.nota_minima + ' %. Cada intento trae otras preguntas.</p>' +
        e.preguntas.map(function (q, i) {
          return '<fieldset class="cu-preg"><legend><span>' + (i + 1) + '.</span> ' + U.esc(q.texto) + '</legend>' + q.opciones.map(function (o, j) {
            return '<label class="cu-op"><input type="radio" name="' + U.esc(q.id) + '" value="' + j + '"><span>' + U.esc(o) + '</span></label>';
          }).join('') + '</fieldset>';
        }).join('');
      U.formulario({
        titulo: e.titulo, subtitulo: '<span class="sx2-tenue">Prueba del módulo</span>', campos: campos, boton: 'Entregar', ocupado: 'Corrigiendo…', ancho: true,
        preparar: function (d) {
          var falta = e.preguntas.filter(function (q) { return d[q.id] === undefined; }).length;
          return falta ? 'Responde todas las preguntas (faltan ' + falta + ').' : d;
        },
        enviar: function (d) { return api('responderModuloPlat', { intento_id: e.intento_id, respuestas: d }); },
        listo: function (res) {
          var o = res.data || {};
          aviso(o.aprobado ? '¡Aprobado con ' + o.pct + ' %!' : 'Obtuviste ' + o.pct + ' %. Repasa los videos y vuelve a intentarlo en 2 minutos.', o.aprobado ? 'exito' : 'alerta');
          cargar(true);
        }
      });
    });
  }

  // Tabla de plataformas: todas a la vista, con su paso, quién entrega y el próximo plazo.
  function tablaPlataformas(lista, i) {
    var filas = lista.map(function (p) {
      var prox = p.entregas.filter(function (e) { return e.estado !== 'RECIBIDA' && e.plazo; }).sort(function (x, y) { return x.plazo.localeCompare(y.plazo); })[0];
      return '<tr class="dp-fila js-dp-plat" data-id="' + U.esc(p.id) + '" tabindex="0"><td><b>' + U.esc(p.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(p.turno) + '</span></td>' +
        '<td>' + pasos(p.paso) + '<span class="sx2-tenue dp-nota">' + U.esc(pasoTxt(p.paso)) + '</span></td>' +
        '<td>' + U.esc(p.responsable || '—') + (p.entregas.length ? '<span class="sx2-tenue dp-nota">' + p.entregas_recibidas + ' de ' + p.entregas.length + ' recibidas</span>' : '') + '</td>' +
        '<td>' + (prox ? '<span class="' + (prox.vencida ? 'dp-vencida' : '') + '">' + fecha(prox.plazo) + '</span><span class="sx2-tenue dp-nota">' + U.esc(prox.titulo) + '</span>' : '<span class="sx2-tenue">Por fijar</span>') + '</td></tr>';
    }).join('');
    return U.card({ titulo: 'Traspaso de plataformas', icono: 'capas', sinRelleno: true, i: i || 1,
      cuerpo: tabla(['Plataforma', 'Paso', 'La entrega', 'Próximo plazo'], filas, 'Sin plataformas.') +
        '<p class="sx2-tenue dp-pie dp-pie--relleno">Cinco pasos: entregas de la jefatura, nivelación, ruta de capacitación, opera acompañada y opera sola.</p>' });
  }

  // --- Plataformas -----------------------------------------------------------------------------
  function vPlataformas() {
    var acc = puede('plataformas') ? U.boton({ texto: 'Nueva plataforma', icono: 'mas', variante: 'primario', clase: 'js-dp-plat-nueva' }) : '';
    // La jefatura de una plataforma ve solo las suyas.
    var lista = rol() === 'JEFATURA' ? datos_.plataformas.filter(function (p) { return p.soy_jefatura; }) : datos_.plataformas;
    return cabecera(nombreVista('plataformas') || 'Plataformas', 'Cada plataforma pasa al departamento en 5 pasos. Su ficha reúne el traspaso, la ruta para aprender a operarla y su procedimiento escrito.', acc) +
      (lista.length ? tablaPlataformas(lista, 1) : U.card({ cuerpo: U.vacio({ icono: 'capas', titulo: 'Sin plataformas a tu cargo', texto: 'La jefatura del departamento te asigna las plataformas que entregas.' }) }));
  }

  function vFicha() {
    var p = platDe(plat_);
    if (!p) { vista_ = 'plataformas'; return vPlataformas(); }
    var acc = '';
    if (p.soy_jefatura) acc += U.boton({ texto: 'Editar', icono: 'editar', variante: 'fantasma', clase: 'js-dp-plat-editar' });
    var tabs = '<div class="sx2-tabs dp-tabs" role="tablist">' + [['traspaso', 'Traspaso'], ['ruta', 'Ruta y habilitación'], ['procedimiento', 'Procedimiento']].map(function (t) {
      return '<button type="button" role="tab" class="sx2-tabs__op js-dp-tab" data-tab="' + t[0] + '" aria-selected="' + (tab_ === t[0]) + '">' + t[1] + '</button>';
    }).join('') + '</div>';
    var cuerpo = tab_ === 'ruta' ? tRuta(p) : tab_ === 'procedimiento' ? tProcedimiento(p) : tTraspaso(p);
    return cabecera(p.nombre, p.descripcion, acc) + estadoFicha(p) + tabs + cuerpo;
  }
  // Fase 2 (20-12): la ficha dice arriba cómo va la plataforma: su estado, el paso, el próximo plazo,
  // quién la entrega (las jefaturas se cambian aquí) y cuántas personas están habilitadas.
  function estadoPlat(p) {
    if (p.paso >= 5) return ['Listo', 'ok'];
    if (p.entregas.some(function (e) { return e.vencida; })) return ['Vencido', 'critico'];
    if (((datos_.hoy && datos_.hoy.bandeja) || []).some(function (x) { return x.plataforma === p.id; })) return ['Espera una decisión', 'alerta'];
    return p.paso ? ['En curso', 'info'] : ['No empieza', 'neutro'];
  }
  function estadoFicha(p) {
    var prox = p.entregas.filter(function (e) { return e.estado !== 'RECIBIDA' && e.plazo; }).sort(function (x, y) { return x.plazo.localeCompare(y.plazo); })[0];
    var per = p.ruta.personas || [];
    var hab = per.filter(function (x) { return x.nivel === 'HABILITADA' || x.nivel === 'FORMADORA'; }).length;
    var est = estadoPlat(p);
    var jefs = p.jefaturas.length ? p.jefaturas.map(function (j) { return U.esc(nombre(j)); }).join(', ') : 'Sin jefatura de plataforma';
    return '<section class="sx2-card sx2-entra dp-est" style="--i:1" aria-label="Cómo va ' + U.esc(p.nombre) + '">' +
      '<div class="dp-est__c"><span class="dp-est__t">Estado</span>' + U.badge(est[0], est[1]) + '</div>' +
      '<div class="dp-est__c dp-est__c--paso"><span class="dp-est__t">Paso</span>' + pasos(p.paso) + '<span class="dp-est__s">' + U.esc(pasoTxt(p.paso)) + '</span></div>' +
      '<div class="dp-est__c"><span class="dp-est__t">Próximo plazo</span>' + (prox ? '<b class="' + (prox.vencida ? 'dp-vencida' : '') + '">' + fecha(prox.plazo) + '</b><span class="dp-est__s">' + U.esc(prox.titulo) + '</span>'
        : '<b>—</b><span class="dp-est__s">Sin plazos pendientes</span>') + '</div>' +
      '<div class="dp-est__c"><span class="dp-est__t">La entrega</span><b>' + U.esc(p.responsable || '—') + '</b><span class="dp-est__s">' + jefs +
        (puede('plataformas') ? ' · <button type="button" class="sx2-enlace js-dp-jefaturas" data-id="' + U.esc(p.id) + '">Cambiar</button>' : '') + '</span></div>' +
      (practicante() ? '' : '<div class="dp-est__c"><span class="dp-est__t">Habilitadas</span><b>' + hab + ' de ' + per.length + '</b><span class="dp-est__s">' + (per.length ? 'del equipo' : 'Sin equipo en la ruta') + '</span></div>') +
      '</section>';
  }
  function tTraspaso(p) {
    var pasosHtml = '<div class="dp-pasos-grandes">' + datos_.pasos.map(function (s) {
      var est = s.n < p.paso ? 'listo' : s.n === p.paso ? 'actual' : 'pend';
      return '<div class="dp-pg dp-pg--' + est + '"><span class="dp-pg__n">Paso ' + s.n + ' · ' + (est === 'listo' ? 'Listo' : est === 'actual' ? 'En curso' : 'Pendiente') + '</span>' +
        '<b>' + U.esc(s.titulo) + '</b><span class="dp-pg__sub">' + U.esc(s.sub) + '</span></div>';
    }).join('') + '</div>';
    var botonesPaso = p.soy_jefatura ? '<div class="dp-acciones">' + (p.paso > 0 ? U.boton({ texto: 'Volver al paso ' + (p.paso - 1), variante: 'fantasma', sm: true, clase: 'js-dp-paso', datos: { paso: p.paso - 1 } }) : '') +
      (p.paso < 5 ? U.boton({ texto: p.paso ? 'Confirmar paso ' + p.paso + ' y pasar al ' + (p.paso + 1) : 'Empezar el traspaso', icono: 'check', variante: 'primario', sm: true, clase: 'js-dp-paso', datos: { paso: p.paso + 1 } }) : '') + '</div>' : '';
    var filas = p.entregas.map(function (e) {
      var est = ENTREGA[e.estado] || ENTREGA.PENDIENTE;
      var acc = '';
      if (puede('recibir') && e.estado !== 'RECIBIDA') acc += U.boton({ texto: 'Marcar recibida', sm: true, clase: 'js-dp-recibir', datos: { id: e.entrega_id, si: 1 } });
      if (puede('recibir') && e.estado === 'RECIBIDA') acc += U.boton({ texto: 'Deshacer', sm: true, variante: 'fantasma', clase: 'js-dp-recibir', datos: { id: e.entrega_id, si: 0 } });
      if (p.soy_jefatura) acc += U.boton({ texto: e.enlace ? 'Editar' : 'Subir', icono: e.enlace ? 'editar' : 'subir', sm: true, variante: 'fantasma', clase: 'js-dp-entrega', datos: { id: e.entrega_id } });
      return '<tr><td><b>' + U.esc(e.titulo) + '</b>' + (e.enlace ? '<a class="dp-link" href="' + U.esc(e.enlace) + '" target="_blank" rel="noopener">Abrir ' + U.ico('enlace', 12) + '</a>' : '') +
        (e.nota ? '<span class="sx2-tenue dp-nota">' + U.esc(e.nota) + '</span>' : '') + '</td><td>' + U.esc(e.responsable || '—') + '</td>' +
        '<td class="' + (e.vencida ? 'dp-vencida' : '') + '">' + fecha(e.plazo) + '</td><td>' + U.badge(e.vencida ? 'Vencida' : est[0], e.vencida ? 'critico' : est[1]) + '</td><td class="dp-acc">' + acc + '</td></tr>';
    }).join('');
    var ent = U.card({ titulo: 'Entregas de la jefatura', icono: 'bandeja', sinRelleno: true, i: 3, sub: p.entregas.length ? p.entregas_recibidas + '/' + p.entregas.length : '',
      accion: p.soy_jefatura ? { texto: 'Agregar entrega', clase: 'js-dp-entrega-nueva' } : null,
      cuerpo: tabla(['Entrega', 'Responsable', 'Plazo', 'Estado', ''], filas, p.paso ? 'Sin entregas registradas.' : 'La jefatura todavía no empieza las entregas.') +
        '<p class="sx2-tenue dp-pie dp-pie--relleno">Cada entrega es un archivo o link que la jefatura sube sin esperar que se lo pidan (15-12). La jefatura del departamento la marca como recibida.</p>' });
    return pasosHtml + botonesPaso + ent;
  }
  function tRuta(p) {
    var r = p.ruta;
    var aviso_ = '<div class="dp-aviso">' + U.ico('info', 16) + '<span>Videos de la Biblioteca y sesiones técnicas de la jefatura. Un módulo con prueba se aprueba con 80 % (cada practicante la rinde en «Mi ruta»); una sesión la marca la jefatura del departamento o la de la plataforma, que también confirma la habilitación cuando la ruta está completa.</span></div>';
    var mods = r.modulos.map(function (m, i) {
      return '<tr><td class="bb-mono">' + (i + 1) + '</td><td><b>' + U.esc(m.titulo) + '</b>' + (m.tipo === 'PREPARACION' ? ' ' + U.badge('Opcional', 'neutro') : '') + '</td><td>' + U.esc(m.fuente) + '</td><td>' + U.esc(m.prueba) + '</td>' +
        '<td>' + (practicante() ? '' : m.listos + ' de ' + r.personas.length) + '</td><td class="dp-acc">' + (p.soy_jefatura ? U.boton({ texto: 'Editar', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-dp-modulo', datos: { id: m.modulo_id } }) : '') + '</td></tr>';
    }).join('');
    var tablaMods = U.card({ titulo: 'Ruta de capacitación', icono: 'libro', sinRelleno: true, i: 2, sub: r.modulos.length ? String(r.modulos.length) : '',
      accion: p.soy_jefatura ? { texto: 'Agregar módulo', clase: 'js-dp-modulo-nuevo' } : null,
      cuerpo: tabla(['#', 'Módulo', 'Fuente', 'Prueba', practicante() ? '' : 'Listos', ''], mods, p.soy_jefatura ? 'Sin módulos. Agrega el primero con «Agregar módulo».' : 'La jefatura todavía no arma la ruta.') });
    var marcaSesiones = p.soy_jefatura && r.modulos.some(function (m) { return !m.preguntas; });
    var personas = r.personas.map(function (x) {
      var niv = NIVEL[x.nivel] || NIVEL.FORMACION;
      var marcas = marcaSesiones ? '<div class="dp-marcas">' + r.modulos.filter(function (m) { return !m.preguntas; }).map(function (m) {
        var est = x.modulos.filter(function (y) { return y.modulo_id === m.modulo_id; })[0] || {};
        var auto = est.listo && !est.marcado;
        return '<label class="dp-marca' + (auto ? ' dp-marca--auto' : '') + '"><input type="checkbox" class="js-dp-marcar" data-mod="' + U.esc(m.modulo_id) + '" data-email="' + U.esc(x.usuario_email) + '"' +
          (est.listo ? ' checked' : '') + (auto ? ' disabled' : '') + ' /> ' + U.esc(m.titulo) + '</label>';
      }).join('') + '</div>' : '';
      var acc = p.soy_jefatura && x.nivel === 'FORMACION' && x.completa ? U.boton({ texto: 'Confirmar habilitación', icono: 'check', sm: true, variante: 'primario', clase: 'js-dp-habilitar', datos: { email: x.usuario_email, nivel: 'HABILITADA' } })
        : p.soy_jefatura && x.nivel === 'HABILITADA' ? U.boton({ texto: 'Pasar a formadora', sm: true, variante: 'fantasma', clase: 'js-dp-habilitar', datos: { email: x.usuario_email, nivel: 'FORMADORA' } }) : '';
      return '<tr><td><b>' + U.esc(x.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(ROL[x.rol] || x.rol) + '</span>' + marcas + '</td><td>' + x.hechos + ' de ' + x.total +
        (x.total ? ' ' + U.barra(x.hechos * 100 / x.total, x.completa ? 'ok' : 'primario') : '') + '</td><td>' + (x.eval_pct === null ? '—' : x.eval_pct + ' %') + '</td><td>' + U.badge(niv[0], niv[1]) + '</td><td class="dp-acc">' + acc + '</td></tr>';
    }).join('');
    var tablaPer = U.card({ titulo: practicante() ? 'Mi avance' : 'Habilitación del equipo', icono: 'medalla', sinRelleno: true, i: 3,
      cuerpo: tabla(['Persona', 'Avance', 'Pruebas', 'Nivel', ''], personas, 'Todavía no hay equipo.') +
        (practicante() ? '<p class="dp-pie dp-pie--relleno"><button type="button" class="sx2-enlace js-dp-miruta" data-id="' + U.esc(p.id) + '">Ver los videos y rendir las pruebas en Mi ruta' + U.ico('derecha', 14) + '</button></p>' : '') });
    return aviso_ + tablaMods + tablaPer;
  }
  function tProcedimiento(p) {
    var acc = puede('procedimiento') ? U.boton({ texto: practicante() ? 'Proponer un paso a paso' : 'Escribir procedimiento', icono: 'mas', variante: 'primario', sm: true, clase: 'js-dp-proc-nuevo' }) : '';
    var intro = '<div class="dp-aviso">' + U.ico('info', 16) + '<span>Cómo se opera esta plataforma, por escrito. «Procesos, no personas» (Director, 15-12): lo que se enseña a una practicante queda aquí para la siguiente. Lo escribe el equipo (las practicantes proponen) y lo aprueba la jefatura del departamento o la de la plataforma.</span></div>';
    var cards = p.procedimientos.map(function (q, i) {
      var e = PROC[q.estado] || PROC.BORRADOR;
      return '<button type="button" class="sx2-card sx2-entra dp-proc js-dp-proc" data-id="' + U.esc(q.proc_id) + '" style="--i:' + (i + 2) + '">' + U.badge(e[0], e[1]) +
        '<span class="dp-tarjeta__n">' + U.esc(q.titulo) + '</span><span class="sx2-tenue">' + U.esc(q.resumen || String(q.contenido || '').slice(0, 140)) + '</span>' +
        '<span class="sx2-tenue dp-tarjeta__pie">' + U.esc(nombre(q.autor_email)) + ' · ' + fecha(q.actualizado_en) + '</span></button>';
    }).join('');
    return intro + (acc ? '<div class="dp-acciones">' + acc + '</div>' : '') + (cards ? '<div class="dp-grilla">' + cards + '</div>'
      : U.card({ cuerpo: U.vacio({ icono: 'documento', titulo: 'Todavía sin procedimiento', texto: 'Se escribe a partir de las entregas de la jefatura y de lo que el equipo anota en la bitácora.' }) }));
  }

  // --- Personas (fase 2, 20-12) --------------------------------------------------------------------
  // Una fila por persona y, al abrirla, su ficha: la nota 70/30, su ruta en cada plataforma, su
  // semana, sus tareas, su bitácora y las observaciones de las jefaturas.
  function personaDe(email) { return (datos_.equipo || []).filter(function (e) { return e.usuario_email === email; })[0] || null; }
  function rutaCorta(e) {
    var r = (e.niveles || []).filter(function (n) { return n.total; });
    if (!r.length) return '<span class="sx2-tenue">Sin ruta asignada</span>';
    return '<span class="dp-chips">' + r.map(function (n) {
      var niv = NIVEL[n.nivel] || NIVEL.FORMACION;
      return '<span class="dp-chip sx2-tono-' + niv[1] + '" title="' + U.esc(nombrePlat(n.plataforma) + ': ' + niv[0]) + '">' + U.esc(nombrePlat(n.plataforma)) + ' <b>' + n.hechos + '/' + n.total + '</b></span>';
    }).join('') + '</span>';
  }
  function semanaTxt(s) {
    if (!s) return '—';
    return (s.tareas_total ? s.tareas_hechas + ' de ' + s.tareas_total + ' tareas' : 'Sin tareas') + ' · ' + (s.bitacora === 1 ? '1 entrada' : s.bitacora + ' entradas') + ' de bitácora';
  }
  function filaTarea(t, sinNombre) {
    return '<li class="dp-tarea' + (t.hecha ? ' dp-tarea--hecha' : '') + '"><label><input type="checkbox" class="js-dp-tarea" data-id="' + U.esc(t.tarea_id) + '"' + (t.hecha ? ' checked' : '') + ' /> <span>' + U.esc(t.titulo) + '</span></label>' +
      '<span class="sx2-tenue">' + (sinNombre === true ? '' : U.esc(nombre(t.usuario_email)) + ' · ') + (t.plataforma_id ? U.esc(nombrePlat(t.plataforma_id)) + ' · ' : '') +
      '<span class="' + (t.atrasada ? 'dp-vencida' : '') + '">' + fecha(t.fecha) + '</span></span>' +
      (puede('tareas') ? U.boton({ soloIcono: true, icono: 'basura', titulo: 'Quitar', sm: true, variante: 'fantasma', clase: 'js-dp-tarea-borrar', datos: { id: t.tarea_id } }) : '') + '</li>';
  }
  function vEquipo() {
    var acc = puede('tareas') ? U.boton({ texto: 'Nueva tarea', icono: 'mas', variante: 'primario', clase: 'js-dp-tarea-nueva' }) : '';
    if (puede('acceso')) acc += U.boton({ texto: 'Dar acceso', icono: 'persona', variante: 'fantasma', clase: 'js-dp-miembro-nuevo' });
    // Las jefaturas (la del departamento y las de plataforma) no hacen la ruta: la lista es del equipo que se forma y opera.
    var gente = (datos_.equipo || []).filter(function (e) { return e.rol !== 'JEFATURA' && e.rol !== 'ENCARGADA'; });
    var filas = gente.map(function (e) {
      return '<tr class="dp-fila js-dp-persona" data-email="' + U.esc(e.usuario_email) + '" tabindex="0"><td><b>' + U.esc(e.nombre) + '</b>' + (e.yo ? ' <span class="sx2-tenue">(tú)</span>' : '') +
        '<span class="sx2-tenue dp-nota">' + U.esc(ROL[e.rol] || e.rol) + '</span></td><td>' + rutaCorta(e) + '</td><td>' + U.esc(semanaTxt(e.semana)) + '</td>' +
        '<td>' + (e.practica ? '<b class="dp-notafinal">' + nota(e.nota_final) + '</b><span class="sx2-tenue dp-nota">Pruebas ' + nota(e.nota_eval) + ' · Jefatura ' + nota(e.nota_jefatura) + '</span>' : '<span class="sx2-tenue">—</span>') + '</td>' +
        '<td class="dp-acc dp-flecha">' + U.ico('derecha', 16) + '</td></tr>';
    }).join('');
    var cGente = U.card({ titulo: 'Equipo', icono: 'equipo', sinRelleno: true, i: 1, sub: gente.length ? String(gente.length) : '',
      cuerpo: tabla(['Persona', 'Ruta por plataforma', 'Esta semana', 'Nota interna', ''], filas, puede('acceso') ? 'Todavía no hay equipo. Da acceso con «Dar acceso».' : 'Todavía no hay equipo.') +
        '<p class="sx2-tenue dp-pie dp-pie--relleno">Abre a una persona para ver su ficha. Nota interna de práctica: 70 % pruebas de las rutas + 30 % jefatura (19-12); no reemplaza la pauta del instituto.</p>' });
    var tareas = datos_.tareas.map(filaTarea).join('');
    var cTareas = U.card({ titulo: 'Tareas de hoy', icono: 'tareas', i: 2,
      cuerpo: tareas ? '<ul class="dp-tareas">' + tareas + '</ul>' : '<p class="sx2-tenue dp-nada">' + (puede('tareas') ? 'Sin tareas. Asigna la primera con «Nueva tarea».' : 'Sin tareas para hoy.') + '</p>' });
    return cabecera(nombreVista('equipo') || 'Personas', 'Cada persona del departamento: su ruta, su semana y su nota interna.', acc) + cGente + cTareas;
  }
  function indicador(i, titulo, valor, sub) {
    return '<section class="sx2-card sx2-entra dp-ind__c" style="--i:' + i + '"><span class="dp-ind__t">' + U.esc(titulo) + '</span><b class="dp-ind__v">' + valor + '</b><span class="dp-ind__s">' + sub + '</span></section>';
  }
  function vPersona() {
    var e = personaDe(persona_);
    if (!e) { vista_ = 'equipo'; return vEquipo(); }
    var escribe = (jefaDepto() || rol() === 'JEFATURA') && !e.yo && e.rol !== 'JEFATURA';
    var acc = '';
    if (puede('tareas') && e.rol !== 'JEFATURA') acc += U.boton({ texto: 'Asignar tarea', icono: 'mas', variante: 'fantasma', clase: 'js-dp-tarea-nueva', datos: { email: e.usuario_email } });
    if (puede('nota') && e.practica && !e.yo) acc += U.boton({ texto: e.nota_jefatura === null ? 'Poner nota de jefatura' : 'Cambiar nota', icono: 'medalla', variante: 'primario', clase: 'js-dp-nota', datos: { email: e.usuario_email } });
    // Tres indicadores: nota, ruta y semana.
    var rutas = (e.niveles || []).filter(function (n) { return n.total; });
    var hechos = rutas.reduce(function (s, n) { return s + n.hechos; }, 0), total = rutas.reduce(function (s, n) { return s + n.total; }, 0);
    var habil = rutas.filter(function (n) { return n.nivel === 'HABILITADA' || n.nivel === 'FORMADORA'; }).length;
    var s = e.semana || {};
    var ind = '<div class="dp-ind">' +
      indicador(1, 'Nota interna', e.practica ? nota(e.nota_final) : '—', e.practica ? 'Pruebas ' + nota(e.nota_eval) + ' (70 %) · Jefatura ' + nota(e.nota_jefatura) + ' (30 %)' : 'Solo para practicantes') +
      indicador(2, 'Ruta', total ? Math.round(100 * hechos / total) + ' %' : '—', total ? hechos + ' de ' + total + ' módulos · habilitada en ' + habil + ' de ' + rutas.length : 'Sin ruta asignada') +
      indicador(3, 'Esta semana', s.tareas_total ? s.tareas_hechas + ' de ' + s.tareas_total : '—', (s.tareas_total ? 'tareas hechas' : 'Sin tareas') + ' · ' + (s.bitacora === 1 ? '1 entrada' : (s.bitacora || 0) + ' entradas') + ' de bitácora') + '</div>';
    var filasRuta = rutas.map(function (n) {
      var p = platDe(n.plataforma);
      var x = p ? (p.ruta.personas || []).filter(function (y) { return y.usuario_email === e.usuario_email; })[0] || {} : {};
      var niv = NIVEL[n.nivel] || NIVEL.FORMACION;
      return '<tr class="dp-fila js-dp-ruta" data-id="' + U.esc(n.plataforma) + '" tabindex="0"><td><b>' + U.esc(nombrePlat(n.plataforma)) + '</b></td>' +
        '<td>' + n.hechos + ' de ' + n.total + ' ' + U.barra(n.hechos * 100 / n.total, n.hechos === n.total ? 'ok' : 'primario') + '</td>' +
        '<td>' + (x.eval_pct === null || x.eval_pct === undefined ? '—' : x.eval_pct + ' %') + '</td><td>' + U.badge(niv[0], niv[1]) + '</td></tr>';
    }).join('');
    var cRuta = U.card({ titulo: 'Ruta por plataforma', icono: 'libro', sinRelleno: true, i: 4, cuerpo: tabla(['Plataforma', 'Avance', 'Pruebas', 'Nivel'], filasRuta, 'Sin ruta asignada todavía.') });
    var obs = e.observaciones;
    var cObs = obs === null || obs === undefined ? '' : U.card({ titulo: 'Observaciones de práctica', icono: 'comentario', i: 5, sub: obs.length ? String(obs.length) : '',
      cuerpo: (escribe ? '<div class="dp-obs-nueva js-dp-obs-form" data-email="' + U.esc(e.usuario_email) + '">' +
          '<textarea class="sx2-input" rows="3" maxlength="1000" placeholder="Qué hace bien, qué le falta, cómo trabaja con el equipo…" aria-label="Nueva observación"></textarea>' +
          '<div class="dp-obs-nueva__pie"><span class="sx2-tenue">La leen las jefaturas y la Dirección; ' + U.esc(String(e.nombre || '').split(' ')[0]) + ' no la ve.</span>' +
          U.boton({ texto: 'Guardar', icono: 'check', sm: true, variante: 'primario', clase: 'js-dp-obs-guardar' }) + '</div></div>' : '') +
        (obs.length ? '<ul class="dp-obs">' + obs.map(function (o) {
          return '<li><div class="dp-obs__cab"><b>' + U.esc(o.por_nombre) + '</b><span class="sx2-tenue">' + fecha(o.fecha) + '</span>' +
            (o.mia ? U.boton({ soloIcono: true, icono: 'basura', titulo: 'Quitar', sm: true, variante: 'fantasma', clase: 'js-dp-obs-borrar', datos: { id: o.obs_id } }) : '') + '</div>' +
            '<p class="dp-obs__txt">' + U.esc(o.texto) + '</p></li>';
        }).join('') + '</ul>' : '<p class="sx2-tenue dp-nada">Sin observaciones todavía.</p>') });
    var tareas = datos_.tareas.filter(function (t) { return t.usuario_email === e.usuario_email; });
    var cTareas = U.card({ titulo: 'Tareas', icono: 'tareas', i: 6,
      cuerpo: tareas.length ? '<ul class="dp-tareas">' + tareas.map(function (t) { return filaTarea(t, true); }).join('') + '</ul>' : '<p class="sx2-tenue dp-nada">Sin tareas pendientes.</p>' });
    var bits = datos_.bitacora.filter(function (b) { return b.usuario_email === e.usuario_email; }).slice(0, 4);
    var cBit = U.card({ titulo: 'Bitácora', icono: 'documento', i: 7, accion: visible('bitacora') ? { texto: 'Ver toda', clase: 'js-dp-ir', datos: { v: 'bitacora' } } : null,
      cuerpo: bits.length ? '<ul class="dp-bits">' + bits.map(function (b) {
        var txt = String(b.texto || '');
        return '<li><div class="dp-bits__cab"><span class="sx2-tenue">' + fecha(b.fecha) + (b.plataforma_id ? ' · ' + U.esc(nombrePlat(b.plataforma_id)) : '') + '</span>' +
          U.badge(b.estado === 'REVISADA' ? 'Revisada' : 'Por revisar', b.estado === 'REVISADA' ? 'ok' : 'alerta') + '</div>' +
          '<p class="dp-bits__txt">' + U.esc(txt.length > 240 ? txt.slice(0, 238) + '…' : txt) + '</p>' +
          (puede('revisar') && b.estado !== 'REVISADA' ? U.boton({ texto: 'Revisar', sm: true, clase: 'js-dp-bit-revisar', datos: { id: b.bit_id } }) : '') + '</li>';
      }).join('') + '</ul>' : '<p class="sx2-tenue dp-nada">Todavía no escribe en la bitácora.</p>' });
    return cabecera(e.nombre, (ROL[e.rol] || e.rol) + ' · ' + e.usuario_email, acc) + ind +
      '<div class="dp-dos"><div class="dp-lado">' + cRuta + cObs + '</div><div class="dp-lado">' + cTareas + cBit + '</div></div>';
  }

  // --- Calendario del traspaso (fase 3, 20-12) -------------------------------------------------
  // Una fila por plataforma y una columna por semana: los 5 pasos como tramos hasta su fecha meta
  // y las entregas como puntos en la semana de su plazo. La línea de hoy, siempre a la vista.
  function lunes(iso) { var d = new Date(iso + 'T12:00:00Z'); var w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return d.toISOString().slice(0, 10); }
  function masDias(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function semanasCal() {
    var desde = masDias(lunes(hoy()), -7), hasta = '2027-03-31';
    (datos_.plataformas || []).forEach(function (p) {
      Object.keys(p.metas || {}).forEach(function (k) { if (p.metas[k] > hasta) hasta = p.metas[k]; });
      p.entregas.forEach(function (e) { if (e.plazo && e.plazo < desde && e.estado !== 'RECIBIDA') desde = lunes(e.plazo); });
    });
    var s = [], d = desde;
    while (d <= hasta && s.length < 30) { s.push(d); d = masDias(d, 7); }
    return s;
  }
  function colDe(sem, iso) { for (var i = sem.length - 1; i >= 0; i--) if (iso >= sem[i]) return i; return -1; }
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function vCalendario() {
    var sem = semanasCal(), n = sem.length, h = hoy(), cHoy = colDe(sem, h);
    var plats = (datos_.plataformas || []).filter(function (p) { return p.paso < 5 || Object.keys(p.metas || {}).length; });
    var cab = '<div class="dp-cal__fila dp-cal__fila--cab"><div class="dp-cal__nom"></div><div class="dp-cal__sems" style="--n:' + n + '">' + sem.map(function (s, i) {
      var d = new Date(s + 'T12:00:00Z'), nuevoMes = i === 0 || new Date(sem[i - 1] + 'T12:00:00Z').getUTCMonth() !== d.getUTCMonth();
      return '<span class="dp-cal__sem' + (i === cHoy ? ' es-hoy' : '') + '">' + (nuevoMes ? '<b>' + MES[d.getUTCMonth()] + '</b>' : '') + d.getUTCDate() + '</span>';
    }).join('') + '</div></div>';
    var filas = plats.map(function (p) {
      var metas = p.metas || {}, tramos = '', ini = 0;
      for (var k = 1; k <= 5; k++) {
        var f = metas[k];
        if (!f) continue;
        var fin = Math.max(colDe(sem, f), ini);
        // «Paso n de 5» es el paso en curso: los anteriores están listos; con el 5 confirmado, todos.
        var est = k < p.paso || p.paso >= 5 ? 'listo' : f < h ? 'vencido' : k === p.paso ? 'curso' : 'futuro';
        var txt = datos_.pasos[k - 1].titulo;
        tramos += '<span class="dp-cal__tramo dp-cal__tramo--' + est + '" style="grid-column:' + (ini + 1) + ' / ' + (fin + 2) + '" title="' + U.esc('Paso ' + k + ' · ' + txt + ' · meta ' + fecha(f) + (est === 'vencido' ? ' · vencido' : est === 'listo' ? ' · listo' : '')) + '">' +
          '<span>' + k + ' · ' + U.esc(txt) + '</span></span>';
        ini = fin + 1;
      }
      // Las entregas de una misma semana, juntas en su celda.
      var porCol = {};
      p.entregas.filter(function (e) { return e.plazo; }).forEach(function (e) {
        var c = colDe(sem, e.plazo);
        if (c < 0) return;
        var est = e.estado === 'RECIBIDA' ? 'ok' : e.vencida ? 'critico' : 'alerta';
        (porCol[c] = porCol[c] || []).push('<span class="dp-cal__punto sx2-tono-' + est + '" title="' + U.esc(e.titulo + ' · ' + fecha(e.plazo) + ' · ' + ENTREGA[e.estado][0] + (e.vencida ? ' (vencida)' : '')) + '"></span>');
      });
      var puntos = Object.keys(porCol).map(function (c) { return '<span class="dp-cal__celda" style="grid-column:' + (Number(c) + 1) + '">' + porCol[c].join('') + '</span>'; }).join('');
      var sinMetas = !Object.keys(metas).length;
      return '<div class="dp-cal__fila"><div class="dp-cal__nom"><button type="button" class="sx2-enlace js-dp-plat" data-id="' + U.esc(p.id) + '">' + U.esc(p.nombre) + '</button>' +
          '<span class="sx2-tenue">' + U.esc(p.paso ? 'Paso ' + p.paso + ' de 5' : 'No empieza') + '</span>' +
          (puede('plataformas') ? '<button type="button" class="sx2-enlace dp-cal__fechas js-dp-metas" data-id="' + U.esc(p.id) + '">' + (sinMetas ? 'Poner fechas meta' : 'Cambiar fechas') + '</button>' : '') + '</div>' +
        '<div class="dp-cal__sems dp-cal__sems--cuerpo" style="--n:' + n + '">' + (cHoy >= 0 ? '<span class="dp-cal__hoy" style="grid-column:' + (cHoy + 1) + '" aria-hidden="true"></span>' : '') +
          (tramos ? '<div class="dp-cal__tramos">' + tramos + '</div>' : '<div class="dp-cal__vacio">Sin fechas meta</div>') +
          (puntos ? '<div class="dp-cal__puntos">' + puntos + '</div>' : '') + '</div></div>';
    }).join('');
    var ley = '<div class="dp-cal__ley"><span><i class="dp-cal__tramo--listo"></i>Paso listo</span><span><i class="dp-cal__tramo--curso"></i>En curso</span><span><i class="dp-cal__tramo--futuro"></i>Más adelante</span>' +
      '<span><i class="dp-cal__tramo--vencido"></i>Meta vencida</span><span><b class="dp-cal__punto sx2-tono-alerta"></b>Entrega pendiente</span><span><b class="dp-cal__punto sx2-tono-ok"></b>Recibida</span><span><b class="dp-cal__punto sx2-tono-critico"></b>Vencida</span></div>';
    return cabecera('Calendario del traspaso', 'Cada plataforma hasta marzo: la meta de cada paso y el plazo de cada entrega.') +
      U.card({ sinRelleno: true, i: 1, cuerpo: plats.length ? '<div class="dp-cal" role="table" aria-label="Calendario del traspaso">' + cab + filas + '</div>' + ley
        : U.vacio({ icono: 'calendario', titulo: 'Nada que mostrar', texto: 'Todas las plataformas están traspasadas.' }) }) +
      '<p class="sx2-tenue dp-pie">Pasa el mouse sobre un tramo o un punto para ver el detalle. Las fechas meta las pone la jefatura del departamento.</p>';
  }
  function fMetas(p) {
    var m = p.metas || {};
    U.formulario({
      titulo: 'Fechas meta · ' + p.nombre,
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Hasta cuándo debería terminar cada paso. Se ven en el calendario y en el informe.</span>',
      campos: datos_.pasos.map(function (x) {
        return U.campo('Paso ' + x.n + ' · ' + x.titulo, '<input class="sx2-input" type="date" name="m' + x.n + '" value="' + U.esc(m[x.n] || '') + '" />', x.sub);
      }).join(''),
      boton: 'Guardar', aviso: 'Fechas guardadas.',
      preparar: function (d) {
        var metas = {}, ant = '';
        for (var k = 1; k <= 5; k++) {
          var f = d['m' + k] || '';
          if (f && ant && f < ant) return 'El paso ' + k + ' no puede terminar antes que el anterior.';
          if (f) { metas[k] = f; ant = f; }
        }
        return { plataforma_id: p.id, metas: metas };
      },
      enviar: function (d) { return api('guardarPlataformaDepto', d); },
      listo: function () { cargar(true); }
    });
  }

  // --- Informe semanal para Dirección (fase 3, 20-12) -------------------------------------------
  // Se arma solo con lo que ya está en el módulo. Se copia como texto (correo o WhatsApp) o se imprime.
  function datosInforme() {
    var inf = datos_.informe || { desde: hoy(), hasta: hoy(), hechos: [] };
    var r = datos_.resumen || {};
    var plats = (datos_.plataformas || []).map(function (p) {
      var prox = p.entregas.filter(function (e) { return e.estado !== 'RECIBIDA' && e.plazo; }).sort(function (x, y) { return x.plazo.localeCompare(y.plazo); })[0];
      var meta = p.metas && p.metas[p.paso || 1];
      return { p: p, est: estadoPlat(p), prox: prox, meta: p.paso < 5 ? meta : '', atrasada: p.paso < 5 && meta && meta < hoy(),
        hechos: inf.hechos.filter(function (h) { return h.plataforma_id === p.id; }) };
    });
    var gente = (datos_.equipo || []).filter(function (e) { return e.rol !== 'JEFATURA' && e.rol !== 'ENCARGADA'; }).map(function (e) {
      var rs = (e.niveles || []).filter(function (n) { return n.total; });
      var h = rs.reduce(function (s, n) { return s + n.hechos; }, 0), t = rs.reduce(function (s, n) { return s + n.total; }, 0);
      return { e: e, ruta: t ? Math.round(100 * h / t) : null, s: e.semana || {} };
    });
    return { inf: inf, r: r, plats: plats, gente: gente };
  }
  function textoInforme() {
    var x = datosInforme(), r = x.r, l = [];
    l.push('Departamento de Plataformas · semana del ' + fecha(x.inf.desde) + ' al ' + fecha(x.inf.hasta));
    l.push('');
    l.push('Resumen: ' + r.traspasadas + ' de ' + r.total_plataformas + ' plataformas traspasadas · entregas ' + r.entregas_recibidas + ' de ' + r.entregas_total + ' recibidas' +
      (r.entregas_vencidas ? ' (' + r.entregas_vencidas + ' vencidas)' : '') + ' · migración GDE ' + r.clientes_completos + ' de ' + r.clientes_total + ' clientes completos.');
    l.push('');
    l.push('PLATAFORMAS');
    x.plats.forEach(function (o) {
      l.push('- ' + o.p.nombre + ': ' + pasoTxt(o.p.paso) + (o.p.paso ? ' · ' + o.est[0] : '') + (o.meta ? ' · meta del paso: ' + fecha(o.meta) + (o.atrasada ? ' (atrasada)' : '') : '') +
        (o.prox ? ' · próxima entrega: ' + o.prox.titulo + ' (' + fecha(o.prox.plazo) + ')' : ''));
      o.hechos.forEach(function (h) { l.push('    · ' + fecha(h.fecha) + ' ' + h.accion_txt + (h.texto ? ': ' + h.texto : '')); });
    });
    l.push('');
    l.push('EQUIPO');
    x.gente.forEach(function (g) {
      l.push('- ' + g.e.nombre + ': ruta ' + (g.ruta === null ? '—' : g.ruta + ' %') + ' · tareas ' + (g.s.tareas_hechas || 0) + ' de ' + (g.s.tareas_total || 0) +
        ' · bitácora ' + (g.s.bitacora || 0) + (g.e.practica ? ' · nota interna ' + nota(g.e.nota_final) : ''));
    });
    return l.join('\n');
  }
  function vInforme() {
    var x = datosInforme(), r = x.r;
    var acc = U.boton({ texto: 'Copiar texto', icono: 'copiar', variante: 'primario', clase: 'js-dp-inf-copiar' }) + U.boton({ texto: 'Imprimir', icono: 'imprimir', variante: 'fantasma', clase: 'js-dp-inf-imprimir' });
    var cifras = '<div class="dp-ind">' +
      indicador(1, 'Plataformas traspasadas', r.traspasadas + ' de ' + r.total_plataformas, x.plats.filter(function (o) { return o.atrasada; }).length + ' con la meta del paso atrasada') +
      indicador(2, 'Entregas recibidas', r.entregas_recibidas + ' de ' + r.entregas_total, r.entregas_vencidas ? r.entregas_vencidas + ' vencidas' : 'ninguna vencida') +
      indicador(3, 'Migración GDE', r.clientes_completos + ' de ' + r.clientes_total, 'clientes con sus 4 partes completas') + '</div>';
    var filas = x.plats.map(function (o) {
      return '<tr class="dp-fila js-dp-plat" data-id="' + U.esc(o.p.id) + '" tabindex="0"><td><b>' + U.esc(o.p.nombre) + '</b></td><td>' + pasos(o.p.paso) + '<span class="sx2-tenue dp-nota">' + U.esc(pasoTxt(o.p.paso)) + '</span></td>' +
        '<td>' + U.badge(o.est[0], o.est[1]) + '</td><td>' + (o.meta ? '<span class="' + (o.atrasada ? 'dp-vencida' : '') + '">' + fecha(o.meta) + '</span>' : '<span class="sx2-tenue">—</span>') + '</td>' +
        '<td>' + (o.hechos.length ? '<ul class="dp-inf__hechos">' + o.hechos.map(function (h) { return '<li><span class="sx2-tenue">' + fecha(h.fecha) + '</span> ' + U.esc(h.accion_txt + (h.texto ? ': ' + h.texto : '')) + '</li>'; }).join('') + '</ul>'
          : '<span class="sx2-tenue">Sin movimientos</span>') + '</td></tr>';
    }).join('');
    var cPlats = U.card({ titulo: 'Plataformas', icono: 'capas', sinRelleno: true, i: 4, cuerpo: tabla(['Plataforma', 'Paso', 'Estado', 'Meta del paso', 'Esta semana'], filas, 'Sin plataformas.') });
    var filasG = x.gente.map(function (g) {
      return '<tr><td><b>' + U.esc(g.e.nombre) + '</b></td><td>' + (g.ruta === null ? '—' : g.ruta + ' % ' + U.barra(g.ruta, g.ruta === 100 ? 'ok' : 'primario')) + '</td>' +
        '<td>' + (g.s.tareas_hechas || 0) + ' de ' + (g.s.tareas_total || 0) + '</td><td>' + (g.s.bitacora || 0) + '</td><td>' + (g.e.practica ? nota(g.e.nota_final) : '—') + '</td></tr>';
    }).join('');
    var cGente = U.card({ titulo: 'Equipo', icono: 'equipo', sinRelleno: true, i: 5, cuerpo: tabla(['Persona', 'Ruta', 'Tareas de la semana', 'Bitácora', 'Nota interna'], filasG, 'Sin equipo todavía.') });
    return cabecera('Informe semanal', 'Semana del ' + fecha(x.inf.desde) + ' al ' + fecha(x.inf.hasta) + '. Se arma solo con lo registrado en el módulo.', acc) + cifras + cPlats + cGente;
  }
  function copiarInforme() {
    var t = textoInforme();
    var ok = function () { aviso('Informe copiado: pégalo en un correo o en WhatsApp.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { mostrarTexto(t); });
    else mostrarTexto(t);
  }
  function mostrarTexto(t) {
    U.drawer({ titulo: 'Informe para copiar', cuerpo: '<textarea class="sx2-input" rows="20" style="width:100%" readonly>' + U.esc(t) + '</textarea>' });
  }

  // --- Bitácora --------------------------------------------------------------------------------
  function vBitacora() {
    var acc = puede('bitacora') ? U.boton({ texto: 'Escribir en la bitácora', icono: 'mas', variante: 'primario', clase: 'js-dp-bit-nueva' }) : '';
    var lista = datos_.bitacora.map(function (b, i) {
      var mia = b.usuario_email === datos_.yo.email;
      var acciones = '';
      if (!mia && puede('revisar') && b.estado !== 'REVISADA') acciones += U.boton({ texto: 'Revisar', sm: true, clase: 'js-dp-bit-revisar', datos: { id: b.bit_id } });
      if (mia) acciones += U.boton({ texto: 'Editar', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-dp-bit-editar', datos: { id: b.bit_id } });
      return '<article class="sx2-card sx2-entra dp-bit" style="--i:' + Math.min(i + 1, 8) + '"><div class="dp-bit__cab"><span class="sx2-tenue">' + fecha(b.fecha) + ' · ' + U.esc(nombre(b.usuario_email)) +
        (b.plataforma_id ? ' · ' + U.esc(nombrePlat(b.plataforma_id)) : '') + '</span>' + U.badge(b.estado === 'REVISADA' ? 'Revisada' : 'Por revisar', b.estado === 'REVISADA' ? 'ok' : 'alerta') + '</div>' +
        '<p class="dp-bit__txt">' + U.esc(b.texto) + '</p>' + (b.comentario ? '<p class="dp-bit__com">' + U.ico('comentario', 14) + U.esc(b.comentario) + ' <span class="sx2-tenue">— ' + U.esc(nombre(b.revisada_por)) + '</span></p>' : '') +
        (acciones ? '<div class="dp-acciones">' + acciones + '</div>' : '') + '</article>';
    }).join('');
    return cabecera('Bitácora de práctica', 'Lo que el equipo aprende y hace, paso a paso. La jefatura del departamento lo revisa y lo aprobado alimenta el procedimiento de cada plataforma.', acc) +
      (lista || U.card({ cuerpo: U.vacio({ icono: 'documento', titulo: 'La bitácora está vacía', texto: puede('bitacora') ? 'Cuenta qué hiciste hoy y cómo, paso a paso.' : 'Aquí aparece lo que anota el equipo.' }) }));
  }

  // --- Migración -------------------------------------------------------------------------------
  function vMigracion() {
    var m = datos_.migracion, partes = datos_.partes;
    var edita = puede('migracion');
    var q = buscaMig_.toLowerCase();
    var lista = m.clientes.filter(function (c) {
      if (filtroMig_ === 'completos' && !c.completo) return false;
      if (filtroMig_ === 'curso' && (c.completo || !c.listas)) return false;
      if (filtroMig_ === 'sin' && c.listas) return false;
      return !q || (c.nombre + ' ' + c.rut).toLowerCase().indexOf(q) !== -1;
    });
    var kpis = '<div class="sx2-fila-kpis">' + U.kpi({ i: 1, icono: 'empresa', etiqueta: 'Clientes', valor: m.total, tono: 'neutro', filtro: 'mig:', activo: !filtroMig_ }) +
      U.kpi({ i: 2, icono: 'check', etiqueta: 'Con información completa', valor: m.completos, tono: 'ok', filtro: 'mig:completos', activo: filtroMig_ === 'completos', progreso: m.total ? m.completos * 100 / m.total : 0 }) +
      U.kpi({ i: 3, icono: 'tendencia', etiqueta: 'En curso', valor: m.en_curso, tono: 'info', filtro: 'mig:curso', activo: filtroMig_ === 'curso' }) +
      U.kpi({ i: 4, icono: 'alerta', etiqueta: 'Sin empezar', valor: m.total - m.completos - m.en_curso, tono: 'alerta', filtro: 'mig:sin', activo: filtroMig_ === 'sin' }) + '</div>';
    var filas = lista.map(function (c) {
      return '<tr><td><b>' + U.esc(c.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(c.rut || 'sin RUT') + '</span></td>' + partes.map(function (p) {
        return '<td class="dp-centro"><input type="checkbox" class="js-dp-parte" aria-label="' + U.esc(p.nombre + ' de ' + c.nombre) + '" data-id="' + U.esc(c.cliente_id) + '" data-parte="' + p.id + '"' + (c.partes[p.id] ? ' checked' : '') + (edita ? '' : ' disabled') + ' /></td>';
      }).join('') + '<td>' + (c.completo ? U.badge('Completo', 'ok') : c.listas ? U.badge(c.listas + ' de 4', 'info') : U.badge('Sin empezar', 'neutro')) + '</td></tr>';
    }).join('');
    return cabecera('Migración al GDE nuevo', 'Meta: todos los clientes traspasados y con su información completa, antes de febrero. La capacitación de cada cliente se registra en el Intranet RLD. Esta pantalla se cierra al terminar.') + kpis +
      U.card({ sinRelleno: true, i: 5, cuerpo: '<div class="dp-buscar"><input type="search" class="sx2-input js-dp-buscar-mig" placeholder="Buscar cliente o RUT…" value="' + U.esc(buscaMig_) + '" /><span class="sx2-tenue">' + lista.length + ' de ' + m.total + '</span></div>' +
        tabla(['Cliente'].concat(partes.map(function (p) { return p.nombre; })).concat(['Estado']), filas, m.total ? 'Ningún cliente con ese filtro.' : 'No hay clientes cargados.') });
  }

  // --- Ajustes ---------------------------------------------------------------------------------
  function vAjustes() {
    var acc = U.boton({ texto: 'Dar acceso', icono: 'persona', variante: 'primario', clase: 'js-dp-miembro-nuevo' });
    var filas = datos_.equipo.map(function (e) {
      return '<tr><td><b>' + U.esc(e.nombre) + '</b><span class="sx2-tenue dp-nota">' + U.esc(e.usuario_email) + '</span></td><td>' + U.esc(ROL[e.rol] || e.rol) + '</td>' +
        '<td class="dp-acc">' + (e.yo ? '' : U.boton({ texto: 'Cambiar', sm: true, variante: 'fantasma', clase: 'js-dp-miembro', datos: { email: e.usuario_email } })) + '</td></tr>';
    }).join('');
    var personas = U.card({ titulo: 'Personas con acceso', icono: 'equipo', sinRelleno: true, i: 1, cuerpo: tabla(['Persona', 'Rol', ''], filas) +
      '<p class="sx2-tenue dp-pie dp-pie--relleno">Usa el correo de su cuenta de SIGSO. El acceso lo da la jefatura del departamento. A una jefatura de plataforma se la asigna en la plataforma («Cambiar», junto a «La entrega») y entra sola al módulo; solo ve y edita las plataformas donde figura. La Dirección ve el módulo sin estar en la lista.</p>' });
    var plats = puede('plataformas') ? U.card({ titulo: 'Plataformas', icono: 'capas', sinRelleno: true, i: 2, accion: { texto: 'Nueva plataforma', clase: 'js-dp-plat-nueva' },
      cuerpo: tabla(['Plataforma', 'Turno', 'La entrega', 'Jefatura de plataforma', ''], datos_.plataformas.map(function (p) {
        return '<tr><td><b>' + U.esc(p.nombre) + '</b></td><td>' + U.esc(p.turno) + '</td><td>' + U.esc(p.responsable || '—') + '</td><td>' + (p.jefaturas.length ? p.jefaturas.map(function (j) { return U.esc(nombre(j)); }).join(', ') : '<span class="sx2-tenue">Solo la jefatura del departamento</span>') +
          ' <button type="button" class="sx2-enlace js-dp-jefaturas" data-id="' + U.esc(p.id) + '">Cambiar</button></td>' +
          '<td class="dp-acc">' + U.boton({ texto: 'Editar', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-dp-plat-editar', datos: { id: p.id } }) + '</td></tr>';
      }).join('')) }) : '';
    var permisos = [['Ver el módulo', 'Sí', 'Sí', 'Lo suyo', 'Sí'], ['Dar o quitar acceso', 'Sí', '—', '—', '—'], ['Crear plataformas y ordenar el turno', 'Sí', '—', '—', '—'],
      ['Subir entregas y confirmar pasos', 'Todas', 'La suya', '—', '—'], ['Marcar entregas recibidas', 'Sí', '—', '—', '—'], ['Armar la ruta y habilitar', 'Todas', 'La suya', '—', '—'],
      ['Procedimiento', 'Escribe y aprueba', 'Aprueba la suya', 'Propone', '—'], ['Tareas del día', 'Asigna', '—', 'Marca las suyas', '—'], ['Bitácora', 'Escribe y revisa', '—', 'Escribe', '—'],
      ['Nota de jefatura (30 %)', 'Sí', '—', '—', '—'], ['Observaciones de práctica', 'Escribe', 'Escribe', '—', 'Lee'],
      ['Mi ruta (videos y pruebas)', '—', '—', 'Sí', '—'], ['Migración GDE', 'Sí', 'Ve', 'Sí', 'Ve']];
    var tPerm = U.card({ titulo: 'Quién puede hacer qué', icono: 'candado', sinRelleno: true, i: 3, cuerpo: tabla(['Acción', 'Jefatura del departamento', 'Jefatura de plataforma', 'Practicante', 'Dirección'],
      permisos.map(function (r) { return '<tr><td><b>' + U.esc(r[0]) + '</b></td><td>' + r.slice(1).map(U.esc).join('</td><td>') + '</td></tr>'; }).join('')) });
    return cabecera('Ajustes', 'Quién entra al módulo y con qué rol, y las plataformas del departamento.', acc) + personas + plats + tPerm;
  }

  // --- Formularios -------------------------------------------------------------------------------
  function guardar(accion, d, msg) {
    return api(accion, d).then(function (r) { if (r && r.ok) { if (msg) aviso(msg); cargar(true); } return r; });
  }
  function fPlataforma(p) {
    var nueva = !p;
    p = p || { nombre: '', descripcion: '', turno: 'Por fijar', responsable: '', jefaturas: [], orden: '' };
    U.formulario({
      titulo: nueva ? 'Nueva plataforma' : 'Editar ' + p.nombre,
      campos: U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="80" required value="' + U.esc(p.nombre) + '" />') +
        U.campo('De qué se trata', '<textarea class="sx2-input" name="descripcion" rows="2" maxlength="500">' + U.esc(p.descripcion) + '</textarea>') +
        '<div class="pf-dos">' + U.campo('Turno', '<input class="sx2-input" name="turno" maxlength="40" list="dp-turnos" value="' + U.esc(p.turno) + '" /><datalist id="dp-turnos"><option value="Turno 1"></option><option value="Turno 2"></option><option value="Turno 3"></option><option value="Por fijar"></option><option value="Más adelante"></option></datalist>') +
        U.campo('Orden', '<input class="sx2-input" name="orden" inputmode="numeric" maxlength="2" value="' + U.esc(p.orden || '') + '" />') + '</div>' +
        U.campo('La entrega', '<input class="sx2-input" name="responsable" maxlength="120" placeholder="Ej.: Camila y Lisseth" value="' + U.esc(p.responsable) + '" />', 'El nombre que se muestra.') +
        (nueva ? U.campo('Empezar con', '<select class="sx2-input" name="plantilla"><option value="estandar">Traspaso estándar: 5 entregas y fechas meta hasta 12 semanas</option>' +
            (datos_.plataformas || []).filter(function (x) { return x.entregas.length || (x.ruta.modulos || []).length; }).map(function (x) { return '<option value="copiar:' + U.esc(x.id) + '">Copiar de ' + U.esc(x.nombre) + ': sus entregas y su ruta (sin los videos)</option>'; }).join('') +
            '<option value="">Vacía: la armo yo</option></select>', 'Todo se puede cambiar después.') : '') +
        (nueva ? '' : '<p><button type="button" class="pf-eliminar js-dp-plat-borrar" data-id="' + U.esc(p.id) + '">Quitar esta plataforma</button></p>'),
      boton: 'Guardar', aviso: function (r) { var x = r.data || {}; return nueva && (x.entregas || x.modulos) ? 'Plataforma creada con ' + x.entregas + ' entregas' + (x.modulos ? ' y ' + x.modulos + ' módulos de ruta' : '') + '.' : 'Plataforma guardada.'; },
      enviar: function (d) { if (!nueva) d.plataforma_id = p.id; return api('guardarPlataformaDepto', d); },
      listo: function (r) { if (nueva && r.data && r.data.plataforma_id) { plat_ = r.data.plataforma_id; vista_ = 'plataforma'; } cargar(true); }
    });
  }
  function fJefaturas(p) {
    var lista = (datos_.equipo || []).filter(function (e) { return e.rol === 'JEFATURA'; }).map(function (e) { return e.usuario_email; });
    p.jefaturas.forEach(function (j) { if (lista.indexOf(j) === -1) lista.push(j); });
    var marcas = lista.map(function (em) {
      return '<label class="dp-jef"><input type="checkbox" class="js-dp-jef" value="' + U.esc(em) + '"' + (p.jefaturas.indexOf(em) !== -1 ? ' checked' : '') + ' />' +
        '<span><b>' + U.esc(nombre(em)) + '</b><span class="sx2-tenue">' + U.esc(em) + '</span></span></label>';
    }).join('');
    U.formulario({
      titulo: 'Jefaturas de ' + p.nombre,
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Quienes entregan esta plataforma. Ven y editan solo las plataformas donde figuran.</span>',
      campos: (marcas ? '<div class="dp-jefs">' + marcas + '</div>' : '<p class="sx2-tenue">Todavía no hay jefaturas de plataforma en el módulo. Agrega la primera aquí abajo.</p>') +
        '<h3 class="dp-form__h">Agregar a otra persona</h3>' +
        '<div class="pf-dos">' + U.campo('Correo de su cuenta de SIGSO', '<input class="sx2-input" type="email" name="nuevo_email" placeholder="nombre@rld.cl" />') +
        U.campo('Nombre', '<input class="sx2-input" name="nuevo_nombre" maxlength="120" />') + '</div>' +
        '<p class="sx2-tenue dp-form__ayuda">Entra sola al módulo como jefatura de plataforma. A quien ya está en el módulo no se le cambia el rol.</p>',
      boton: 'Guardar', aviso: 'Jefaturas guardadas.',
      preparar: function (d, form) {
        var sel = [].slice.call(form.querySelectorAll('.js-dp-jef:checked')).map(function (x) { return x.value; });
        var nuevo = String(d.nuevo_email || '').trim().toLowerCase();
        if (nuevo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nuevo)) return 'Revisa el correo de la persona nueva.';
        if (nuevo && sel.indexOf(nuevo) === -1) sel.push(nuevo);
        var nombres = {}; if (nuevo) nombres[nuevo] = d.nuevo_nombre || '';
        return { plataforma_id: p.id, jefaturas: sel, nombres: nombres };
      },
      enviar: function (d) { return api('guardarPlataformaDepto', d); },
      listo: function () { cargar(true); }
    });
  }
  function fEntrega(p, e) {
    var nueva = !e;
    e = e || { titulo: '', responsable: p.responsable, plazo: '', enlace: '', nota: '' };
    U.formulario({
      titulo: nueva ? 'Nueva entrega · ' + p.nombre : e.titulo,
      campos: U.campo('Qué se entrega', '<input class="sx2-input" name="titulo" maxlength="200" required value="' + U.esc(e.titulo) + '" />') +
        '<div class="pf-dos">' + U.campo('Responsable', '<input class="sx2-input" name="responsable" maxlength="120" value="' + U.esc(e.responsable) + '" />') +
        U.campo('Plazo', '<input class="sx2-input" type="date" name="plazo" value="' + U.esc(e.plazo) + '" />') + '</div>' +
        U.campo('Link (Drive, documento o video)', '<input class="sx2-input" type="url" name="enlace" placeholder="https://…" value="' + U.esc(e.enlace) + '" />', 'Al pegar el link queda como «subida» y la jefatura del departamento la recibe.') +
        U.campo('Nota', '<textarea class="sx2-input" name="nota" rows="2" maxlength="1000">' + U.esc(e.nota) + '</textarea>') +
        (nueva ? '' : '<p><button type="button" class="pf-eliminar js-dp-entrega-borrar" data-id="' + U.esc(e.entrega_id) + '">Quitar esta entrega</button></p>'),
      boton: 'Guardar', aviso: 'Entrega guardada.',
      enviar: function (d) { if (nueva) d.plataforma_id = p.id; else d.entrega_id = e.entrega_id; return api('guardarEntregaDepto', d); },
      listo: function () { cargar(true); }
    });
  }
  function fModulo(p, m) {
    var nuevo = !m;
    m = m || { titulo: '', descripcion: '', codigos: [], tipo: 'OBLIGATORIO' };
    U.formulario({
      titulo: nuevo ? 'Nuevo módulo · ' + p.nombre : m.titulo,
      campos: U.campo('Nombre del módulo', '<input class="sx2-input" name="titulo" maxlength="160" required value="' + U.esc(m.titulo) + '" />') +
        U.campo('Videos de la Biblioteca', '<input class="sx2-input" name="codigos" placeholder="GDE-13, GDE-14" value="' + U.esc((m.codigos || []).join(', ')) + '" />', 'Códigos separados por coma. Vacío: es una sesión técnica con la jefatura, que se marca a mano.') +
        U.campo('Qué se aprende', '<textarea class="sx2-input" name="descripcion" rows="2" maxlength="1000">' + U.esc(m.descripcion) + '</textarea>') +
        U.campo('Tipo', '<select class="sx2-input" name="tipo">' + opciones([['OBLIGATORIO', 'Obligatorio para habilitar'], ['PREPARACION', 'Opcional (preparación)']], m.tipo) + '</select>') +
        (nuevo ? '' : '<p><button type="button" class="pf-eliminar js-dp-modulo-borrar" data-id="' + U.esc(m.modulo_id) + '">Quitar este módulo</button></p>'),
      boton: 'Guardar', aviso: 'Módulo guardado.',
      enviar: function (d) { d.plataforma_id = p.id; if (!nuevo) d.modulo_id = m.modulo_id; return api('guardarModuloRutaDepto', d); },
      listo: function () { cargar(true); }
    });
  }
  function fProcedimiento(p, q) {
    var nuevo = !q;
    var mio = q && q.autor_email === datos_.yo.email;
    var edita = nuevo || p.soy_jefatura || mio;
    q = q || { titulo: '', resumen: '', contenido: '' };
    var aprobar = !nuevo && p.soy_jefatura && q.estado !== 'APROBADO';
    U.formulario({
      titulo: nuevo ? 'Procedimiento · ' + p.nombre : q.titulo, ancho: true,
      subtitulo: nuevo ? '' : U.badge((PROC[q.estado] || PROC.BORRADOR)[0], (PROC[q.estado] || PROC.BORRADOR)[1]),
      campos: U.campo('Título', '<input class="sx2-input" name="titulo" maxlength="160" required value="' + U.esc(q.titulo) + '"' + (edita ? '' : ' readonly') + ' placeholder="Ej.: Cómo se migra un cliente" />') +
        U.campo('En una línea', '<input class="sx2-input" name="resumen" maxlength="300" value="' + U.esc(q.resumen) + '"' + (edita ? '' : ' readonly') + ' />') +
        U.campo('Paso a paso', '<textarea class="sx2-input dp-texto-largo" name="contenido" rows="14" maxlength="20000"' + (edita ? '' : ' readonly') + ' placeholder="1) …&#10;2) …">' + U.esc(q.contenido) + '</textarea>') +
        (aprobar ? '<p class="dp-acciones">' + U.boton({ texto: 'Aprobar tal como está', icono: 'check', variante: 'primario', sm: true, clase: 'js-dp-proc-aprobar', datos: { id: q.proc_id } }) + '</p>' : '') +
        (!nuevo && (mio || p.soy_jefatura) ? '<p><button type="button" class="pf-eliminar js-dp-proc-borrar" data-id="' + U.esc(q.proc_id) + '">Quitar</button></p>' : ''),
      boton: edita ? (p.soy_jefatura ? 'Guardar y aprobar' : 'Guardar y enviar a aprobar') : 'Cerrar',
      aviso: function (r) { return r.data && r.data.estado === 'APROBADO' ? 'Procedimiento aprobado.' : 'Enviado a la jefatura para aprobar.'; },
      enviar: function (d) { if (!edita) return Promise.resolve({ ok: true }); d.plataforma_id = p.id; if (!nuevo) d.proc_id = q.proc_id; return api('guardarProcedimientoDepto', d); },
      listo: function () { cargar(true); }
    });
  }
  function fTarea(email) {
    var e = email ? personaDe(email) : null;
    U.formulario({
      titulo: e ? 'Nueva tarea · ' + e.nombre : 'Nueva tarea',
      campos: U.campo('Tarea', '<input class="sx2-input" name="titulo" maxlength="200" required placeholder="Ej.: Revisar documentos migrados de 3 clientes" />') +
        '<div class="pf-dos">' + U.campo('Para', '<select class="sx2-input" name="usuario_email">' + personaOpciones(email || '', true) + '</select>') +
        U.campo('Día', '<input class="sx2-input" type="date" name="fecha" value="' + hoy() + '" />') + '</div>' +
        U.campo('Plataforma', '<select class="sx2-input" name="plataforma_id">' + platOpciones('', 'General') + '</select>'),
      boton: 'Asignar', aviso: 'Tarea asignada.',
      enviar: function (d) { return api('guardarTareaDepto', d); }, listo: function () { cargar(true); }
    });
  }
  function fBitacora(b) {
    var nueva = !b;
    b = b || { texto: '', plataforma_id: '', fecha: hoy() };
    U.formulario({
      titulo: nueva ? 'Bitácora de hoy' : 'Editar entrada', ancho: true,
      campos: '<div class="pf-dos">' + U.campo('Día', '<input class="sx2-input" type="date" name="fecha" value="' + U.esc(b.fecha) + '"' + (nueva ? '' : ' disabled') + ' />') +
        U.campo('Plataforma', '<select class="sx2-input" name="plataforma_id">' + platOpciones(b.plataforma_id, 'General') + '</select>') + '</div>' +
        U.campo('¿Qué aprendiste o hiciste, paso a paso?', '<textarea class="sx2-input dp-texto-largo" name="texto" rows="8" maxlength="4000" required placeholder="Ej.: Parametricé el centro de costo de Concreta. Pasos: 1) … 2) …">' + U.esc(b.texto) + '</textarea>') +
        (nueva ? '' : '<p><button type="button" class="pf-eliminar js-dp-bit-borrar" data-id="' + U.esc(b.bit_id) + '">Quitar esta entrada</button></p>'),
      boton: 'Guardar', aviso: 'Guardado en la bitácora.',
      enviar: function (d) { if (!nueva) d.bit_id = b.bit_id; return api('guardarBitacoraDepto', d); }, listo: function () { cargar(true); }
    });
  }
  function fRevisar(b) {
    U.formulario({
      titulo: 'Revisar bitácora de ' + nombre(b.usuario_email),
      campos: '<p class="dp-bit__txt">' + U.esc(b.texto) + '</p>' + U.campo('Comentario (opcional)', '<textarea class="sx2-input" name="comentario" rows="3" maxlength="1000" placeholder="Qué quedó bien, qué falta"></textarea>'),
      boton: 'Marcar revisada', aviso: 'Revisada.',
      enviar: function (d) { d.bit_id = b.bit_id; d.revisar = true; return api('guardarBitacoraDepto', d); }, listo: function () { cargar(true); }
    });
  }
  function fNota(e) {
    U.formulario({
      titulo: 'Nota de jefatura · ' + e.nombre,
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Vale 30 % de la nota interna. El 70 % sale de las pruebas de sus rutas.</span>',
      campos: U.campo('Nota (1,0 a 7,0)', '<input class="sx2-input" name="nota" inputmode="decimal" maxlength="3" required value="' + (e.nota_jefatura === null ? '' : nota(e.nota_jefatura)) + '" />') +
        U.campo('Comentario', '<textarea class="sx2-input" name="comentario" rows="3" maxlength="1000">' + U.esc(e.nota_comentario || '') + '</textarea>'),
      boton: 'Guardar nota', aviso: 'Nota guardada.',
      enviar: function (d) { d.usuario_email = e.usuario_email; return api('guardarNotaDepto', d); }, listo: function () { cargar(true); }
    });
  }
  function fMiembro(e) {
    var nuevo = !e;
    e = e || { usuario_email: '', nombre: '', rol: 'PRACTICANTE' };
    var roles = (datos_.roles || []).filter(function () { return jefaDepto(); }).map(function (r) { return [r.id, r.nombre]; });
    U.formulario({
      titulo: nuevo ? 'Dar acceso al módulo' : e.nombre,
      campos: U.campo('Correo de su cuenta de SIGSO', '<input class="sx2-input" type="email" name="usuario_email" required value="' + U.esc(e.usuario_email) + '"' + (nuevo ? '' : ' readonly') + ' />') +
        U.campo('Nombre', '<input class="sx2-input" name="nombre" maxlength="120" value="' + U.esc(e.nombre) + '" />') +
        U.campo('Rol', '<select class="sx2-input" name="rol">' + opciones(roles, e.rol) + '</select>') +
        (nuevo ? '' : '<p><button type="button" class="pf-eliminar js-dp-miembro-quitar" data-email="' + U.esc(e.usuario_email) + '" data-rol="' + U.esc(e.rol) + '">Quitar el acceso</button></p>'),
      boton: 'Guardar', aviso: nuevo ? 'Acceso dado.' : 'Guardado.',
      enviar: function (d) { if (!nuevo) d.usuario_email = e.usuario_email; return api('guardarMiembroDepto', d); }, listo: function () { cargar(true); }
    });
  }

  // --- Eventos ---------------------------------------------------------------------------------
  function cerrarDrawer() { var x = document.querySelector('.sx2-drawer .js-sx2-drawer-cerrar'); if (x) x.click(); }
  function borrar(titulo, accion, d, msg) {
    U.confirmar({ titulo: titulo, boton: 'Quitar', peligro: true }).then(function (si) {
      if (!si) return;
      api(accion, d).then(function (r) { if (r && r.ok) { cerrarDrawer(); aviso(msg); cargar(true); } else aviso((r && r.message) || 'No se pudo.', 'error'); });
    });
  }
  // Cada fila de «Hoy» se resuelve sin cambiar de pantalla (o abre lo justo para resolverla).
  function accionHoy(b) {
    var tipo = b.getAttribute('data-tipo'), pid = b.getAttribute('data-plat'), ref = b.getAttribute('data-ref'), v = b.getAttribute('data-vista');
    var p = platDe(pid);
    if (tipo === 'RECIBIR') return guardar('guardarEntregaDepto', { entrega_id: ref, recibir: true }, 'Entrega recibida.');
    if (tipo === 'SUBIR' && p) { plat_ = pid; return fEntrega(p, p.entregas.filter(function (e) { return e.entrega_id === ref; })[0]); }
    if (tipo === 'APROBAR' && p) { plat_ = pid; return fProcedimiento(p, p.procedimientos.filter(function (q) { return q.proc_id === ref; })[0]); }
    if (tipo === 'HABILITAR' && p) {
      return U.confirmar({ titulo: '¿Habilitar a ' + nombre(ref) + ' en ' + p.nombre + '?', texto: 'Completó su ruta. Queda registrado con tu nombre.', boton: 'Habilitar' })
        .then(function (si) { if (si) guardar('habilitarDepto', { plataforma_id: p.id, usuario_email: ref, nivel: 'HABILITADA' }, 'Habilitada.'); });
    }
    if (tipo === 'PASO' && p) {
      return U.confirmar({ titulo: '¿Confirmas el paso 1 de ' + p.nombre + '?', texto: 'Recibiste todas las entregas. Pasa a la nivelación y queda registrado con tu nombre.', boton: 'Sí' })
        .then(function (si) { if (si) guardar('cambiarPasoDepto', { plataforma_id: p.id, paso: 2 }, 'Paso actualizado.'); });
    }
    if (tipo === 'NOTA') return fNota(datos_.equipo.filter(function (e) { return e.usuario_email === ref; })[0]);
    return irA(v || 'inicio');
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target, b;
    var raiz = document.getElementById('depto-v2');
    var enDrawer = t.closest && t.closest('.sx2-drawer');
    if (!raiz || (!raiz.contains(t) && !enDrawer)) return;
    var p = platDe(plat_);
    if ((b = t.closest('.js-dp-recargar'))) return cargar(true);
    if ((b = t.closest('.js-dp-ir'))) return irA(b.getAttribute('data-v'));
    if ((b = t.closest('.js-dp-hoy'))) return accionHoy(b);
    if ((b = t.closest('.js-dp-ruta'))) { tab_ = 'ruta'; plat_ = b.getAttribute('data-id'); vista_ = 'plataforma'; if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem('plataformas'); window.scrollTo(0, 0); return pintar(); }
    if ((b = t.closest('.js-dp-persona'))) return irA('persona', b.getAttribute('data-email'));
    if ((b = t.closest('.js-dp-miruta'))) { rutaPlat_ = b.getAttribute('data-id') || rutaPlat_; return irA('ruta'); }
    if ((b = t.closest('.js-dp-rplat'))) { rutaPlat_ = b.getAttribute('data-id'); return pintar(); }
    if ((b = t.closest('.js-dp-video'))) return verVideo(b.getAttribute('data-mod'), b.getAttribute('data-cod'));
    if ((b = t.closest('.js-dp-confirmar'))) return confirmarVideo();
    if ((b = t.closest('.js-dp-rendir'))) return rendir(b.getAttribute('data-id'));
    if ((b = t.closest('.js-dp-jefaturas'))) return fJefaturas(platDe(b.getAttribute('data-id')));
    if ((b = t.closest('.js-dp-metas'))) return fMetas(platDe(b.getAttribute('data-id')));
    if ((b = t.closest('.js-dp-inf-copiar'))) return copiarInforme();
    if ((b = t.closest('.js-dp-inf-imprimir'))) {
      document.body.classList.add('dp-imprimiendo');
      setTimeout(function () { window.print(); document.body.classList.remove('dp-imprimiendo'); }, 50);
      return;
    }
    if ((b = t.closest('.js-dp-obs-guardar'))) {
      var caja = b.closest('.js-dp-obs-form'), txt = caja.querySelector('textarea');
      if (!txt.value.trim()) { txt.focus(); return; }
      b.disabled = true;
      return api('guardarObservacionDepto', { usuario_email: caja.getAttribute('data-email'), texto: txt.value }).then(function (r) {
        b.disabled = false;
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
        aviso('Observación guardada.'); cargar(true);
      });
    }
    if ((b = t.closest('.js-dp-obs-borrar'))) return borrar('¿Quitar esta observación?', 'guardarObservacionDepto', { obs_id: b.getAttribute('data-id') }, 'Observación quitada.');
    if ((b = t.closest('.js-dp-plat'))) return irA('plataforma', b.getAttribute('data-id'));
    if ((b = t.closest('.sx2-kpi--clic'))) {
      var f = b.getAttribute('data-filtro') || '';
      if (f.indexOf('mig:') === 0) { filtroMig_ = f.slice(4); return pintar(); }
      if (f.indexOf('plat:') === 0) { tab_ = 'ruta'; plat_ = f.slice(5); vista_ = 'plataforma'; return pintar(); }
      return irA(f);
    }
    if ((b = t.closest('.js-dp-tab'))) { tab_ = b.getAttribute('data-tab'); return pintar(); }
    if ((b = t.closest('.js-dp-plat-nueva'))) return fPlataforma(null);
    if ((b = t.closest('.js-dp-plat-editar'))) return fPlataforma(platDe(b.getAttribute('data-id') || plat_));
    if ((b = t.closest('.js-dp-plat-borrar'))) return borrar('¿Quitar esta plataforma del departamento?', 'guardarPlataformaDepto', { plataforma_id: b.getAttribute('data-id'), borrar: true }, 'Plataforma quitada.');
    if ((b = t.closest('.js-dp-paso'))) {
      var n = Number(b.getAttribute('data-paso'));
      return U.confirmar({ titulo: n > p.paso ? (p.paso ? '¿Confirmas el paso ' + p.paso + '?' : '¿Empieza el traspaso de ' + p.nombre + '?') : '¿Volver al paso ' + n + '?',
        texto: n > p.paso ? 'Queda registrado con tu nombre y la fecha.' : '', boton: 'Sí' }).then(function (si) { if (si) guardar('cambiarPasoDepto', { plataforma_id: p.id, paso: n }, 'Paso actualizado.'); });
    }
    if ((b = t.closest('.js-dp-recibir'))) return guardar('guardarEntregaDepto', { entrega_id: b.getAttribute('data-id'), recibir: b.getAttribute('data-si') === '1' }, b.getAttribute('data-si') === '1' ? 'Entrega recibida.' : 'Marcada como no recibida.');
    if ((b = t.closest('.js-dp-entrega-nueva'))) return fEntrega(p, null);
    if ((b = t.closest('.js-dp-entrega'))) return fEntrega(p, p.entregas.filter(function (e) { return e.entrega_id === b.getAttribute('data-id'); })[0]);
    if ((b = t.closest('.js-dp-entrega-borrar'))) return borrar('¿Quitar esta entrega?', 'guardarEntregaDepto', { entrega_id: b.getAttribute('data-id'), borrar: true }, 'Entrega quitada.');
    if ((b = t.closest('.js-dp-modulo-nuevo'))) return fModulo(p, null);
    if ((b = t.closest('.js-dp-modulo'))) return fModulo(p, p.ruta.modulos.filter(function (m) { return m.modulo_id === b.getAttribute('data-id'); })[0]);
    if ((b = t.closest('.js-dp-modulo-borrar'))) return borrar('¿Quitar este módulo de la ruta?', 'guardarModuloRutaDepto', { plataforma_id: p.id, modulo_id: b.getAttribute('data-id'), borrar: true }, 'Módulo quitado.');
    if ((b = t.closest('.js-dp-habilitar'))) {
      var niv = b.getAttribute('data-nivel'), em = b.getAttribute('data-email');
      return U.confirmar({ titulo: '¿' + (niv === 'FORMADORA' ? 'Pasar a formadora' : 'Habilitar') + ' a ' + nombre(em) + ' en ' + p.nombre + '?', texto: 'Queda registrado con tu nombre.', boton: 'Confirmar' })
        .then(function (si) { if (si) guardar('habilitarDepto', { plataforma_id: p.id, usuario_email: em, nivel: niv }, 'Nivel confirmado.').then(function (r) { if (r && !r.ok) aviso(r.message, 'error'); }); });
    }
    if ((b = t.closest('.js-dp-proc-nuevo'))) return fProcedimiento(p, null);
    if ((b = t.closest('.js-dp-proc'))) return fProcedimiento(p, p.procedimientos.filter(function (q) { return q.proc_id === b.getAttribute('data-id'); })[0]);
    if ((b = t.closest('.js-dp-proc-aprobar'))) { cerrarDrawer(); return guardar('guardarProcedimientoDepto', { proc_id: b.getAttribute('data-id'), aprobar: true }, 'Procedimiento aprobado.'); }
    if ((b = t.closest('.js-dp-proc-borrar'))) return borrar('¿Quitar este procedimiento?', 'guardarProcedimientoDepto', { proc_id: b.getAttribute('data-id'), borrar: true }, 'Procedimiento quitado.');
    if ((b = t.closest('.js-dp-tarea-nueva'))) return fTarea(b.getAttribute('data-email') || '');
    if ((b = t.closest('.js-dp-tarea-borrar'))) return borrar('¿Quitar esta tarea?', 'guardarTareaDepto', { tarea_id: b.getAttribute('data-id'), borrar: true }, 'Tarea quitada.');
    if ((b = t.closest('.js-dp-nota'))) return fNota(datos_.equipo.filter(function (e) { return e.usuario_email === b.getAttribute('data-email'); })[0]);
    if ((b = t.closest('.js-dp-bit-nueva'))) return fBitacora(null);
    if ((b = t.closest('.js-dp-bit-editar'))) return fBitacora(datos_.bitacora.filter(function (x) { return x.bit_id === b.getAttribute('data-id'); })[0]);
    if ((b = t.closest('.js-dp-bit-revisar'))) return fRevisar(datos_.bitacora.filter(function (x) { return x.bit_id === b.getAttribute('data-id'); })[0]);
    if ((b = t.closest('.js-dp-bit-borrar'))) return borrar('¿Quitar esta entrada de la bitácora?', 'guardarBitacoraDepto', { bit_id: b.getAttribute('data-id'), borrar: true }, 'Entrada quitada.');
    if ((b = t.closest('.js-dp-miembro-nuevo'))) return fMiembro(null);
    if ((b = t.closest('.js-dp-miembro'))) return fMiembro(datos_.equipo.filter(function (e) { return e.usuario_email === b.getAttribute('data-email'); })[0]);
    if ((b = t.closest('.js-dp-miembro-quitar'))) return borrar('¿Quitar el acceso de esta persona al módulo?', 'guardarMiembroDepto', { usuario_email: b.getAttribute('data-email'), rol: b.getAttribute('data-rol'), activo: false }, 'Acceso quitado.');
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t.closest || !t.closest('#depto-v2')) return;
    if (t.matches('.js-dp-tarea')) return guardar('guardarTareaDepto', { tarea_id: t.getAttribute('data-id'), hecha: t.checked });
    if (t.matches('.js-dp-marcar')) return guardar('marcarModuloDepto', { plataforma_id: plat_, modulo_id: t.getAttribute('data-mod'), usuario_email: t.getAttribute('data-email'), hecho: t.checked }).then(function (r) { if (r && !r.ok) { aviso(r.message, 'error'); t.checked = !t.checked; } });
    if (t.matches('.js-dp-parte')) return api('guardarMigracionDepto', { cliente_id: t.getAttribute('data-id'), parte: t.getAttribute('data-parte'), lista: t.checked }).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); t.checked = !t.checked; return; }
      var c = datos_.migracion.clientes.filter(function (x) { return x.cliente_id === t.getAttribute('data-id'); })[0];
      if (c) { c.partes[t.getAttribute('data-parte')] = t.checked; c.listas = Object.keys(c.partes).filter(function (k) { return c.partes[k]; }).length; c.completo = c.listas === 4; }
      var m = datos_.migracion; m.completos = m.clientes.filter(function (x) { return x.completo; }).length; m.en_curso = m.clientes.filter(function (x) { return x.listas && !x.completo; }).length;
      datos_.resumen.clientes_completos = m.completos;
      var y = window.scrollY; pintar(); window.scrollTo(0, y);
    });
  });
  var tq_ = null;
  document.addEventListener('input', function (ev) {
    if (!ev.target.classList || !ev.target.classList.contains('js-dp-buscar-mig')) return;
    buscaMig_ = ev.target.value;
    clearTimeout(tq_);
    tq_ = setTimeout(function () { var pos = ev.target.selectionStart; pintar(); var i = document.querySelector('.js-dp-buscar-mig'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 200);
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('#depto-v2 li.js-dp-plat, #depto-v2 tr.js-dp-plat, #depto-v2 li.js-dp-ir, #depto-v2 li.js-dp-ruta, #depto-v2 tr.js-dp-ruta, #depto-v2 .js-dp-persona, #depto-v2 li.js-dp-miruta')) { ev.preventDefault(); ev.target.click(); }
  });

  window.SigsoDeptoPlataformas = {
    cargar: function () {
      var pedida = (window.SigsoShell && SigsoShell.tomarItemDeRuta) ? SigsoShell.tomarItemDeRuta() : '';
      if (pedida) vista_ = pedida;
      var habia = !!datos_;
      irA(vista_);
      if (habia) cargar(true);
    },
    refrescar: function () { if (!document.querySelector('.sx2-drawer, .mt-foco')) cargar(true); },
    irAItem: function (id) { irA(id); }
  };
  registrarArbol();
})();
