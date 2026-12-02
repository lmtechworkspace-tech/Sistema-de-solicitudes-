/**
 * biblioteca-v2.js — Biblioteca de material (2026-12-01).
 *
 * Todo el material del grupo (videos comerciales, tutoriales, reels y cursos)
 * para el personal interno y para quien recién ingresa. Los videos están en
 * Google Drive de soporte@rld.cl; aquí se ven, se comparten y queda registro.
 *
 * Vistas (árbol del sidebar):
 *   explorar   Todo el material, por empresa y tipo, con buscador.
 *   induccion  Mi inducción: lo obligatorio para conocer lo que vende cada empresa.
 *   queenvio   ¿Qué envío?: el procedimiento de uso, por momento.
 *   catalogo   (quien administra) ordenar el catálogo e importar la planilla.
 *   avance     (quien administra) avance de inducción de cada cuenta y envíos.
 */
(function () {
  'use strict';

  var U = UIv2;
  var VISTAS = {
    explorar: { titulo: 'Biblioteca', sub: 'Todo el material del grupo: míralo, aprende y compártelo con el cliente correcto.' },
    induccion: { titulo: 'Mi inducción', sub: 'Lo que toda persona del equipo debe ver para conocer lo que vende cada empresa.' },
    queenvio: { titulo: '¿Qué envío?', sub: 'Según el momento con el cliente, el video que corresponde.' },
    catalogo: { titulo: 'Catálogo', sub: 'Ordena el material: códigos, links, estado y qué es obligatorio.' },
    avance: { titulo: 'Avance y envíos', sub: 'Quién completó su inducción y qué material se está compartiendo.' }
  };
  var COLOR_EMPRESA = { 'GDE': 'gde', 'RLD': 'rld', 'HomePymes Digital': 'hp', 'AyB': 'ayb', 'Vida de Contratistas': 'com', 'Interno': 'int' };
  var ESTADO = { VIGENTE: ['Vigente', 'ok'], REVISAR: ['Por revisar', 'alerta'], NO_ENCONTRADO: ['Sin archivo', 'critico'], INTERNO: ['Interno', 'neutro'], RETIRADO: ['Retirado', 'neutro'] };
  // El procedimiento «Uso del material audiovisual» (documentacion/portal-plataformas).
  var MOMENTOS = [
    { id: 'contacto', titulo: 'Primer contacto', que: 'Un posible cliente pregunta qué hacemos', como: 'Un video corto del rubro, por WhatsApp.',
      codigos: ['GDE-03', 'GDE-06', 'GDE-07', 'GDE-08', 'GDE-09', 'GDE-10', 'GDE-11', 'GDE-12', 'RLD-01', 'RLD-05', 'RLD-10', 'HP-01', 'HP-02', 'HP-03', 'AYB-01'] },
    { id: 'reunion', titulo: 'Reunión con gerencia', que: 'Presentación en pantalla', como: 'Se proyecta en la reunión; no se envía antes.',
      codigos: ['GDE-13', 'GDE-14', 'RLD-02'] },
    { id: 'seguimiento', titulo: 'Seguimiento', que: 'Después de la reunión', como: 'El mismo video que se mostró, para que lo reenvíen dentro de su empresa.',
      codigos: ['GDE-13', 'GDE-14', 'RLD-02'] },
    { id: 'nuevo', titulo: 'Cliente nuevo', que: 'Cierra la venta o se activa la plataforma', como: 'Se deriva a Plataformas para agendar la capacitación. Después, el tutorial del perfil.',
      codigos: ['RLD-07', 'RLD-06', 'RLD-08', 'RLD-09'] },
    { id: 'soporte', titulo: 'Soporte', que: 'Un contratista pregunta cómo hacer algo', como: 'Responder con el video corto de esa pregunta.',
      prefijos: ['RLD-P', 'GDE-R'] },
    { id: 'terreno', titulo: 'Terreno', que: 'Supervisor o jefe de obra que empieza', como: 'Los tutoriales de supervisor.',
      codigos: ['RLD-06', 'RLD-08', 'RLD-09'] },
    { id: 'redes', titulo: 'Redes sociales', que: 'Publicaciones', como: 'Solo Marketing publica. No se envían a gerencias: el trato con mandantes es de usted.',
      prefijos: ['GDE-S', 'COM-'] }
  ];
  var REGLAS = [
    ['check', 'Siempre el link de aquí, nunca un archivo guardado en tu teléfono: así el cliente ve la última versión.'],
    ['check', 'Por WhatsApp, la versión WhatsApp. Por correo o en reunión, la completa.'],
    ['alerta', 'No mezclar marcas: a un cliente de HomePymes Digital nunca un video de GDE, y viceversa.'],
    ['alerta', 'Lo Interno no se envía a clientes. Lo exclusivo (PRECON) solo a ese cliente.']
  ];

  var vista_ = 'explorar', datos_ = null, avance_ = null, turno_ = 0;
  var filtroEmpresa_ = '', filtroTipo_ = '', busca_ = '';

  function api(accion, d) {
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d || {}).catch(function (e) {
      return { ok: false, message: (e && e.message) || 'No se pudo conectar.' };
    });
  }
  function aviso(texto, tipo) { if (window.Componentes && Componentes.aviso) Componentes.aviso({ texto: texto, tipo: tipo || 'exito' }); }
  function seccion() { return document.getElementById('modulo-biblioteca'); }
  function contenedor() {
    var s = seccion();
    if (!s) return null;
    var c = document.getElementById('biblioteca-v2');
    if (!c) { c = document.createElement('div'); c.id = 'biblioteca-v2'; c.className = 'sx2'; s.appendChild(c); }
    return c;
  }
  function desmontar() { var c = document.getElementById('biblioteca-v2'); if (c) c.remove(); }
  function admin() { return !!(datos_ && datos_.puede_administrar); }
  function porCodigo(cod) { return (datos_ && datos_.materiales || []).filter(function (m) { return m.codigo === cod; })[0]; }
  // Lo retirado y lo que no tiene archivo solo se ve en el Catálogo (quien administra).
  function activos() { return (datos_ && datos_.materiales || []).filter(function (m) { return m.estado !== 'RETIRADO' && m.estado !== 'NO_ENCONTRADO'; }); }
  function porId(id) { return (datos_ && datos_.materiales || []).filter(function (m) { return m.material_id === id; })[0]; }

  // --- Árbol del sidebar ---------------------------------------------------------------
  function registrarArbol() {
    if (!window.SigsoNav) return;
    SigsoNav.registrar('biblioteca', {
      nombre: 'Biblioteca',
      submodulos: [
        { id: 'explorar', nombre: 'Todo el material', icono: 'libro', items: [{ id: 'explorar', nombre: 'Todo el material' }] },
        { id: 'induccion', nombre: 'Mi inducción', icono: 'medalla', items: [{ id: 'induccion', nombre: 'Mi inducción' }] },
        { id: 'queenvio', nombre: '¿Qué envío?', icono: 'bombilla', items: [{ id: 'queenvio', nombre: '¿Qué envío?' }] },
        { id: 'catalogo', nombre: 'Catálogo', icono: 'ajustes', items: [{ id: 'catalogo', nombre: 'Catálogo' }] },
        { id: 'reportes', nombre: 'Reportes', icono: 'grafico', plano: true, descripcion: 'Inducción y envíos', items: [{ id: 'avance', nombre: 'Avance y envíos' }] }
      ],
      visible: function (llave) { return (llave === 'catalogo' || llave === 'avance') ? admin() : true; }
    });
    if (window.SigsoShell && SigsoShell.refrescarArbol) SigsoShell.refrescarArbol();
  }

  // --- Carga ---------------------------------------------------------------------------
  function cabecera() {
    var v = VISTAS[vista_];
    var acciones = U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-bb-recargar' });
    if (vista_ === 'catalogo') acciones += U.boton({ texto: 'Importar planilla', icono: 'subir', variante: 'fantasma', clase: 'js-bb-importar' }) +
      U.boton({ texto: 'Agregar material', icono: 'mas', variante: 'primario', clase: 'js-bb-nuevo' });
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Mi espacio · Biblioteca</span><h1>' + U.esc(v.titulo) + '</h1>' +
      '<span class="sx2-tenue" style="font-size:.875rem">' + U.esc(v.sub) + '</span></div><div class="sx2-cabecera__acciones">' + acciones + '</div></header>';
  }
  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina">' + cabecera() + U.esqueleto('kpis', 3) + U.esqueleto('tabla', 6) + '</div>';
    var pedidos = [api('getBiblioteca', {})];
    if (vista_ === 'avance') pedidos.push(api('getAvanceBiblioteca', { dias: 90 }));
    Promise.all(pedidos).then(function (r) {
      if (t !== turno_) return;
      if (!r[0] || !r[0].ok) {
        c.innerHTML = '<div class="sx2-pagina">' + cabecera() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar la biblioteca',
          texto: (r[0] && r[0].message) || 'Inténtalo de nuevo.', accion: U.boton({ texto: 'Reintentar', icono: 'tendencia', clase: 'js-bb-recargar' }) }) }) + '</div>';
        return;
      }
      var antes = admin();
      datos_ = r[0].data;
      if (antes !== admin()) registrarArbol();
      if ((vista_ === 'catalogo' || vista_ === 'avance') && !admin()) vista_ = 'explorar';
      if (r[1]) avance_ = r[1].ok ? r[1].data : { error: r[1].message };
      pintar(!!silencioso);
    });
  }
  function pintar(silencioso) {
    var c = contenedor();
    if (!c || !datos_) return;
    var y = window.scrollY;
    var cuerpo = vista_ === 'induccion' ? vistaInduccion() : vista_ === 'queenvio' ? vistaQueEnvio() : vista_ === 'catalogo' ? vistaCatalogo() : vista_ === 'avance' ? vistaAvance() : vistaExplorar();
    c.innerHTML = '<div class="sx2-pagina bb">' + cabecera() + cuerpo + '</div>';
    if (silencioso) { c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; }); window.scrollTo(0, y); }
    U.animar(c);
  }

  // --- Piezas ---------------------------------------------------------------------------
  function chipEmpresa(m) { return '<span class="bb-marca bb-marca--' + (COLOR_EMPRESA[m.empresa] || 'int') + '">' + U.esc(m.empresa) + '</span>'; }
  function tarjeta(m, i) {
    var est = ESTADO[m.estado] || ESTADO.VIGENTE;
    var sinLink = !m.link;
    return '<article class="bb-tarjeta bb-c--' + (COLOR_EMPRESA[m.empresa] || 'int') + ' sx2-entra' + (m.visto ? ' bb-tarjeta--vista' : '') + '" style="--i:' + Math.min(i + 2, 14) + '" data-bb="' + U.esc(m.material_id) + '">' +
      '<button type="button" class="bb-tarjeta__portada js-bb-ver" title="Ver ' + U.esc(m.titulo) + '"' + (sinLink ? ' disabled' : '') + '>' +
        '<span class="bb-tarjeta__play">' + U.ico(sinLink ? 'candado' : 'ojo', 22) + '</span>' +
        (m.duracion ? '<span class="bb-tarjeta__dur">' + U.esc(m.duracion) + '</span>' : '') +
        '<span class="bb-tarjeta__codigo">' + U.esc(m.codigo) + '</span>' +
      '</button>' +
      '<div class="bb-tarjeta__cuerpo">' +
        '<div class="sx2-flex" style="gap:6px;flex-wrap:wrap">' + chipEmpresa(m) + (m.tipo_nombre ? U.badge(m.tipo_nombre, 'neutro', true) : '') +
          (m.estado !== 'VIGENTE' ? U.badge(est[0], est[1]) : '') + (m.obligatorio ? U.badge('Inducción', 'info') : '') + (m.visto ? U.badge('Visto', 'ok') : '') + '</div>' +
        '<h3 class="bb-tarjeta__titulo">' + U.esc(m.titulo) + '</h3>' +
        (m.resumen ? '<p class="bb-tarjeta__resumen">' + U.esc(m.resumen) + '</p>' : '') +
        (m.publico ? '<p class="bb-tarjeta__dato"><span>Para</span> ' + U.esc(m.publico) + '</p>' : '') +
        (m.cuando ? '<p class="bb-tarjeta__dato"><span>Cuándo</span> ' + U.esc(m.cuando) + '</p>' : '') +
      '</div>' +
      '<div class="bb-tarjeta__pie">' +
        (m.se_comparte
          ? U.boton({ texto: 'WhatsApp', icono: 'comentario', sm: true, clase: 'js-bb-wsp' }) + U.boton({ texto: 'Copiar link', icono: 'copiar', sm: true, variante: 'fantasma', clase: 'js-bb-copiar' })
          : '<span class="sx2-tenue bb-tarjeta__nota">' + U.esc(sinLink ? 'Todavía sin link: pídelo a Marketing.' : 'Uso interno: no se envía a clientes.') + '</span>') +
      '</div></article>';
  }
  function filtrados() {
    var q = busca_.trim().toLowerCase();
    return activos().filter(function (m) {
      if (filtroEmpresa_ && m.empresa !== filtroEmpresa_) return false;
      if (filtroTipo_ && m.tipo !== filtroTipo_) return false;
      if (!q) return true;
      return (m.codigo + ' ' + m.titulo + ' ' + m.publico + ' ' + m.cuando + ' ' + m.empresa + ' ' + (m.enviar_a || '') + ' ' + (m.resumen || '')).toLowerCase().indexOf(q) !== -1;
    });
  }

  // --- Vistas ---------------------------------------------------------------------------
  function vistaExplorar() {
    var todos = activos();
    if (!todos.length) {
      return U.card({ i: 1, cuerpo: U.vacio({ icono: 'libro', titulo: 'La biblioteca está vacía',
        texto: admin() ? 'Importa la planilla «Catalogo de videos oficiales.xlsx» para cargar todo el material de una vez.' : 'Marketing está cargando el material. Vuelve pronto.',
        accion: admin() ? U.boton({ texto: 'Ir al catálogo', icono: 'ajustes', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'catalogo' } }) : '' }) });
    }
    var ind = datos_.induccion || {};
    var empresas = (datos_.empresas || []).filter(function (e) { return todos.some(function (m) { return m.empresa === e; }); });
    var tipos = datos_.tipos || {};
    var lista = filtrados();
    var grupos = empresas.filter(function (e) { return !filtroEmpresa_ || e === filtroEmpresa_; }).map(function (e) {
      var deEsta = lista.filter(function (m) { return m.empresa === e; });
      if (!deEsta.length) return '';
      return '<section class="bb-grupo sx2-entra"><h2 class="bb-grupo__titulo">' + chipEmpresa({ empresa: e }) + '<span class="sx2-tenue">' + deEsta.length + (deEsta.length === 1 ? ' material' : ' materiales') + '</span></h2>' +
        '<div class="bb-rejilla">' + deEsta.map(tarjeta).join('') + '</div></section>';
    }).join('');
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'libro', tono: 'primario', etiqueta: 'Material disponible', valor: todos.length, unidad: 'videos y cursos' }) +
        U.kpi({ i: 1, icono: 'medalla', tono: ind.completa ? 'ok' : 'alerta', etiqueta: 'Mi inducción', valor: (ind.vistos || 0) + '/' + (ind.total || 0), unidad: ind.completa ? 'completa' : 'vistos' }) +
        U.kpi({ i: 2, icono: 'comentario', tono: 'neutro', etiqueta: 'Compartidos por mí', valor: datos_.mis_envios || 0, unidad: 'envíos' }) +
      '</div>' +
      (!ind.completa && ind.total ? '<button type="button" class="bb-franja sx2-entra js-bb-ir" data-vista="induccion">' + U.ico('medalla', 18) +
        '<span><strong>Te faltan ' + (ind.total - ind.vistos) + ' videos de inducción.</strong> Velos para conocer lo que vende cada empresa del grupo.</span>' + U.ico('derecha', 16) + '</button>' : '') +
      '<div class="bb-filtros sx2-entra">' +
        '<label class="bb-buscar">' + U.ico('lupa', 16) + '<input type="search" id="bb-busca" class="js-bb-busca" placeholder="Buscar por nombre, código o cliente…" value="' + U.esc(busca_) + '" /></label>' +
        '<div class="sx2-chips">' + U.chip({ texto: 'Todas las empresas', activo: !filtroEmpresa_, clase: 'js-bb-empresa', datos: { v: '' } }) +
          empresas.map(function (e) { return U.chip({ texto: e, activo: filtroEmpresa_ === e, clase: 'js-bb-empresa', datos: { v: e } }); }).join('') + '</div>' +
        '<div class="sx2-chips">' + U.chip({ texto: 'Todo tipo', activo: !filtroTipo_, clase: 'js-bb-tipo', datos: { v: '' } }) +
          Object.keys(tipos).filter(function (k) { return todos.some(function (m) { return m.tipo === k; }); })
            .map(function (k) { return U.chip({ texto: tipos[k], activo: filtroTipo_ === k, clase: 'js-bb-tipo', datos: { v: k } }); }).join('') + '</div>' +
      '</div>' +
      (grupos || U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Nada coincide', texto: 'Prueba con otra palabra o quita los filtros.' }) }));
  }

  function vistaInduccion() {
    var ind = datos_.induccion || {};
    var obl = activos().filter(function (m) { return m.obligatorio; });
    if (!obl.length) return U.card({ i: 1, cuerpo: U.vacio({ icono: 'medalla', titulo: 'Todavía no hay material obligatorio', texto: 'Cuando Marketing marque los videos de inducción, aparecerán aquí.' }) });
    var pendientes = obl.filter(function (m) { return !m.visto; });
    var vistos = obl.filter(function (m) { return m.visto; });
    return '<section class="sx2-card bb-progreso sx2-entra" style="--i:1">' + U.anillo(ind.pct || 0, { tono: ind.completa ? 'ok' : 'primario' }) +
        '<div class="sx2-apilado" style="gap:6px"><h2 class="sx2-card__titulo" style="margin:0">' + (ind.completa ? '¡Completaste tu inducción!' : 'Llevas ' + ind.vistos + ' de ' + ind.total + ' videos') + '</h2>' +
        '<span class="sx2-tenue">' + (ind.completa ? 'Tu jefatura ya recibió el aviso. Puedes volver a ver cualquier video cuando quieras.' :
          'Ábrelos en orden: al verlo queda marcado. Cuando termines, se le avisa a tu jefatura.') + '</span>' + U.barra(ind.pct || 0, ind.completa ? 'ok' : 'primario', true) + '</div></section>' +
      (pendientes.length ? '<h2 class="bb-subtitulo sx2-entra">Por ver</h2><div class="bb-rejilla">' + pendientes.map(tarjeta).join('') + '</div>' : '') +
      (vistos.length ? '<h2 class="bb-subtitulo sx2-entra">Ya vistos</h2><div class="bb-rejilla">' + vistos.map(tarjeta).join('') + '</div>' : '');
  }

  function vistaQueEnvio() {
    var mats = activos();
    var reglas = '<section class="sx2-card sx2-entra" style="--i:1"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">Reglas para enviar</h2></div><ul class="bb-reglas">' +
      REGLAS.map(function (r) { return '<li class="bb-regla bb-regla--' + (r[0] === 'alerta' ? 'no' : 'si') + '">' + U.ico(r[0], 16) + '<span>' + U.esc(r[1]) + '</span></li>'; }).join('') + '</ul></section>';
    var momentos = MOMENTOS.map(function (mo, i) {
      var lista = mats.filter(function (m) {
        if (m.estado === 'RETIRADO') return false;
        if (mo.codigos && mo.codigos.indexOf(m.codigo) !== -1) return true;
        return (mo.prefijos || []).some(function (p) { return m.codigo.indexOf(p) === 0; });
      });
      return '<section class="sx2-card bb-momento sx2-entra" style="--i:' + (i + 2) + '"><div class="bb-momento__cab"><span class="sx2-cabecera__migas">' + U.esc(mo.titulo) + '</span>' +
        '<h2 class="sx2-card__titulo">' + U.esc(mo.que) + '</h2><p class="sx2-tenue">' + U.esc(mo.como) + '</p></div>' +
        (lista.length ? '<ul class="bb-mini">' + lista.map(function (m) {
          return '<li class="bb-mini__fila" data-bb="' + U.esc(m.material_id) + '">' + chipEmpresa(m) + '<span class="bb-mini__codigo">' + U.esc(m.codigo) + '</span>' +
            '<button type="button" class="bb-mini__titulo js-bb-ver">' + U.esc(m.titulo) + '</button>' + (m.duracion ? '<span class="sx2-tenue">' + U.esc(m.duracion) + '</span>' : '') +
            (m.se_comparte ? U.boton({ soloIcono: true, icono: 'comentario', titulo: 'Enviar por WhatsApp', sm: true, clase: 'js-bb-wsp' }) + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar link', sm: true, variante: 'fantasma', clase: 'js-bb-copiar' }) : '') + '</li>';
        }).join('') + '</ul>' : '<p class="sx2-tenue" style="margin:0">Todavía no hay material cargado para este momento.</p>') + '</section>';
    }).join('');
    return reglas + '<div class="bb-momentos">' + momentos + '</div>';
  }

  function vistaCatalogo() {
    var mats = datos_.materiales || [];
    var fila = function (m) {
      var est = ESTADO[m.estado] || ESTADO.VIGENTE;
      return '<tr data-bb="' + U.esc(m.material_id) + '"><td class="bb-mono">' + U.esc(m.codigo) + '</td><td>' + chipEmpresa(m) + '</td>' +
        '<td><strong>' + U.esc(m.titulo) + '</strong><div class="sx2-tenue" style="font-size:.75rem">' + U.esc(m.publico || '') + '</div></td>' +
        '<td>' + U.esc(m.tipo_nombre || '') + '</td><td class="bb-mono">' + U.esc(m.duracion || '') + '</td><td>' + U.badge(est[0], est[1]) + '</td>' +
        '<td>' + (m.link ? U.badge('Con link', 'ok', true) : U.badge('Sin link', 'alerta', true)) + '</td><td>' + (m.obligatorio ? U.badge('Sí', 'info') : '<span class="sx2-tenue">No</span>') + '</td>' +
        '<td>' + U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar', sm: true, variante: 'fantasma', clase: 'js-bb-editar' }) + '</td></tr>';
    };
    return '<section class="sx2-card sx2-entra" style="--i:1"><p style="margin:0">Para cargar o actualizar todo de una vez, usa <strong>Importar planilla</strong> con «Catalogo de videos oficiales.xlsx» (Drive de soporte@rld.cl › Videos oficiales). ' +
      'Se actualiza por código: lo que ya existe se corrige y lo nuevo se agrega. Lo que marques como obligatorio a mano se respeta.</p></section>' +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:2"><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Código</th><th>Empresa</th><th>Material</th><th>Tipo</th><th>Dur.</th><th>Estado</th><th>Link</th><th>Inducción</th><th></th></tr></thead><tbody>' +
      (mats.length ? mats.map(fila).join('') : '<tr><td colspan="9" class="sx2-tenue">Sin material todavía.</td></tr>') + '</tbody></table></div></section>';
  }

  function vistaAvance() {
    if (!avance_) return U.esqueleto('tabla', 5);
    if (avance_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar el avance', texto: avance_.error }) });
    var a = avance_, r = a.resumen || {};
    var fecha = function (iso) { return iso ? new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }) : '—'; };
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'medalla', tono: 'ok', etiqueta: 'Inducción completa', valor: r.completas || 0, unidad: 'de ' + (r.cuentas || 0) + ' cuentas' }) +
        U.kpi({ i: 1, icono: 'alerta', tono: r.sin_empezar ? 'alerta' : 'neutro', etiqueta: 'Sin empezar', valor: r.sin_empezar || 0, unidad: 'no han abierto nada' }) +
        U.kpi({ i: 2, icono: 'comentario', tono: 'primario', etiqueta: 'Envíos a clientes', valor: r.envios || 0, unidad: 'últimos ' + a.dias + ' días' }) +
        U.kpi({ i: 3, icono: 'enlace', tono: r.sin_link ? 'critico' : 'ok', etiqueta: 'Vigentes sin link', valor: r.sin_link || 0, unidad: 'por completar' }) +
      '</div>' +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:4"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">Inducción por persona</h2></div><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Persona</th><th>Cargo</th><th>Obligatorios</th><th style="width:28%">Avance</th><th>Última vista</th></tr></thead><tbody>' +
        (a.personas || []).map(function (p) {
          return '<tr><td><strong>' + U.esc(p.nombre) + '</strong></td><td class="sx2-tenue">' + U.esc(p.cargo || '') + '</td><td class="bb-mono">' + p.vistos_obligatorios + '/' + p.total_obligatorios + '</td>' +
            '<td>' + U.barra(p.pct, p.pct === 100 ? 'ok' : (p.pct ? 'primario' : 'alerta')) + '</td><td class="bb-mono">' + fecha(p.ultima_vista) + '</td></tr>';
        }).join('') + '</tbody></table></div></section>' +
      '<div class="bb-dos">' +
        '<section class="sx2-card sx2-entra" style="--i:5"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">Lo más compartido</h2></div>' +
          ((a.envios_por_video || []).length ? '<ul class="bb-mini">' + a.envios_por_video.slice(0, 12).map(function (v) {
            return '<li class="bb-mini__fila">' + chipEmpresa(v) + '<span class="bb-mini__codigo">' + U.esc(v.codigo) + '</span><span class="bb-mini__titulo">' + U.esc(v.titulo) + '</span><strong class="bb-mono">' + v.envios + '</strong></li>';
          }).join('') + '</ul>' : '<p class="sx2-tenue" style="margin:0">Nadie ha compartido material todavía.</p>') + '</section>' +
        '<section class="sx2-card sx2-entra" style="--i:6"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">Nadie lo envió en ' + a.dias + ' días</h2><span class="sx2-card__sub">' + (a.sin_envios || []).length + '</span></div>' +
          '<p class="sx2-tenue" style="margin:0 0 10px">Videos para clientes sin envíos: revisar si sirven o retirarlos.</p>' +
          ((a.sin_envios || []).length ? '<ul class="bb-mini">' + a.sin_envios.slice(0, 15).map(function (v) {
            return '<li class="bb-mini__fila">' + chipEmpresa(v) + '<span class="bb-mini__codigo">' + U.esc(v.codigo) + '</span><span class="bb-mini__titulo">' + U.esc(v.titulo) + '</span></li>';
          }).join('') + '</ul>' : '') + '</section>' +
      '</div>' +
      ((a.ultimos_envios || []).length ? '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:7"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">Últimos envíos</h2></div><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Fecha</th><th>Persona</th><th>Material</th><th>Canal</th><th>A quién</th></tr></thead><tbody>' +
        a.ultimos_envios.map(function (e) {
          return '<tr><td class="bb-mono">' + fecha(e.fecha) + '</td><td>' + U.esc(e.persona) + '</td><td><span class="bb-mono">' + U.esc(e.codigo) + '</span> ' + U.esc(e.titulo) + '</td><td>' + U.esc(e.canal === 'whatsapp' ? 'WhatsApp' : 'Link copiado') + '</td><td class="sx2-tenue">' + U.esc(e.destinatario || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div></section>' : '');
  }

  // --- Acciones -------------------------------------------------------------------------
  function linkPara(m, canal) { return canal === 'whatsapp' ? (m.link_whatsapp || m.link) : m.link; }
  // El texto del mensaje (sin link): el sugerido en la ficha o uno genérico.
  function textoMensaje(m) {
    return m.mensaje || ('Hola, le comparto «' + m.titulo + '»' + (m.duracion ? ' (' + m.duracion + ')' : '') + '.');
  }
  function mensaje(m, texto) {
    return (texto || textoMensaje(m)).trim() + '\n' + linkPara(m, 'whatsapp');
  }
  function registrar(m, canal, destinatario) {
    api('registrarEnvioBiblioteca', { material_id: m.material_id, canal: canal, destinatario: destinatario || '' }).then(function (r) {
      if (r && r.ok && datos_) datos_.mis_envios = (datos_.mis_envios || 0) + 1;
    });
  }
  function copiar(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto);
    return new Promise(function (ok, mal) {
      var t = document.createElement('textarea'); t.value = texto; document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? ok() : mal(); } catch (e) { mal(e); } t.remove();
    });
  }
  function enviarWsp(m, destinatario, texto) {
    window.open('https://wa.me/?text=' + encodeURIComponent(mensaje(m, texto)), '_blank', 'noopener');
    registrar(m, 'whatsapp', destinatario);
  }
  function copiarLink(m, destinatario) {
    copiar(linkPara(m, 'link')).then(function () { aviso('Link copiado: pégalo en el correo o el chat.'); registrar(m, 'link', destinatario); },
      function () { aviso('No se pudo copiar. Abre el video y copia el link desde ahí.', 'error'); });
  }
  function marcarVisto(m) {
    if (m.visto) return;
    api('marcarVistoBiblioteca', { material_id: m.material_id }).then(function (r) {
      if (!r || !r.ok) return;
      m.visto = true;
      datos_.induccion = r.data.induccion;
      if (m.obligatorio && r.data.induccion && r.data.induccion.completa) aviso('¡Completaste tu inducción! Se le avisó a tu jefatura.');
    });
  }

  function ver(m) {
    var d = U.drawer({
      titulo: m.titulo,
      subtitulo: '<span class="sx2-flex" style="gap:6px;flex-wrap:wrap">' + chipEmpresa(m) + '<span class="bb-mono sx2-tenue">' + U.esc(m.codigo) + '</span>' + (m.duracion ? '<span class="sx2-tenue">' + U.esc(m.duracion) + '</span>' : '') + '</span>',
      cuerpo: (m.vista_previa ? '<div class="bb-video"><iframe src="' + U.esc(m.vista_previa) + '" title="' + U.esc(m.titulo) + '" allow="autoplay; fullscreen" allowfullscreen></iframe></div>' : '') +
        (m.empresa === 'Interno' ? '<p class="bb-nota">' + U.ico('candado', 14) + ' Material interno: solo para el equipo, no se envía a clientes.</p>' : '') +
        (m.resumen ? '<section class="bb-bloque"><h3>De qué trata</h3><p>' + U.esc(m.resumen) + '</p></section>' : '') +
        ((m.claves || []).length ? '<section class="bb-bloque"><h3>Lo que dice</h3><ul class="bb-claves">' + m.claves.map(function (c) { return '<li>' + U.esc(c) + '</li>'; }).join('') + '</ul></section>' : '') +
        ((m.enviar_a || m.publico || m.no_enviar) ? '<div class="bb-quien">' +
          '<section class="bb-quien__si"><h3>' + U.ico('check', 14) + ' Envíalo a</h3><p>' + U.esc(m.enviar_a || m.publico || '—') + '</p>' +
            (m.cuando ? '<p class="bb-quien__cuando"><strong>Cuándo:</strong> ' + U.esc(m.cuando) + '</p>' : '') + '</section>' +
          (m.no_enviar ? '<section class="bb-quien__no"><h3>' + U.ico('equis', 14) + ' No lo envíes a</h3><p>' + U.esc(m.no_enviar) + '</p></section>' : '') +
        '</div>' : '') +
        (m.respaldo ? '<section class="bb-bloque bb-bloque--respaldo"><h3>' + U.ico('escudo', 14) + ' Respaldo: qué decir si preguntan</h3><p>' + U.esc(m.respaldo) + '</p></section>' : '') +
        relacionados(m) +
        '<dl class="bb-ficha">' +
          (m.formato ? '<dt>Formato</dt><dd>' + U.esc(m.formato) + '</dd>' : '') +
          (m.version_fecha ? '<dt>Última versión</dt><dd>' + U.esc(m.version_fecha) + '</dd>' : '') +
          (m.nota ? '<dt>Nota</dt><dd>' + U.esc(m.nota) + '</dd>' : '') +
        '</dl>' +
        (m.se_comparte ? '<section class="bb-bloque bb-enviar"><h3>Enviar al cliente</h3>' +
          '<div class="sx2-campo"><label class="sx2-campo__et" for="bb-texto">Mensaje <span class="sx2-tenue">(puedes cambiarlo; el link se agrega solo)</span></label>' +
          '<textarea id="bb-texto" class="sx2-input" rows="4" maxlength="600">' + U.esc(textoMensaje(m)) + '</textarea></div>' +
          '<div class="sx2-campo"><label class="sx2-campo__et" for="bb-destino">¿A quién se lo envías? <span class="sx2-tenue">(opcional, queda en el registro)</span></label>' +
          '<input id="bb-destino" class="sx2-input" maxlength="160" placeholder="Ej.: Constructora del Sur, Juan Pérez" /></div></section>' : ''),
      pie: '<a class="sx2-boton sx2-boton--fantasma" href="' + U.esc(m.link) + '" target="_blank" rel="noopener">' + U.ico('enlace', 16) + '<span>Abrir en Drive</span></a><span style="flex:1"></span>' +
        (m.se_comparte ? U.boton({ texto: 'Copiar link', icono: 'copiar', clase: 'js-bb-d-copiar' }) + U.boton({ texto: 'Enviar por WhatsApp', icono: 'comentario', variante: 'primario', clase: 'js-bb-d-wsp' }) : '')
    });
    d.el.classList.add('sx2-drawer--ancho');
    marcarVisto(m);
    var destino = function () { var i = d.el.querySelector('#bb-destino'); return i ? i.value.trim() : ''; };
    var texto = function () { var i = d.el.querySelector('#bb-texto'); return i ? i.value.trim() : ''; };
    d.el.addEventListener('click', function (ev) {
      if (ev.target.closest('.js-bb-d-wsp')) enviarWsp(m, destino(), texto());
      if (ev.target.closest('.js-bb-d-copiar')) copiarLink(m, destino());
      var rel = ev.target.closest('.js-bb-rel');
      if (rel) { var otro = porCodigo(rel.getAttribute('data-codigo')); if (otro) { d.cerrar(true); ver(otro); } }
    });
  }
  // «Después puedes enviar»: los videos que siguen en la conversación con el cliente.
  function relacionados(m) {
    var lista = (m.relacionados || []).map(porCodigo).filter(function (x) { return x && x.estado !== 'RETIRADO'; });
    if (!lista.length) return '';
    return '<section class="bb-bloque"><h3>Después puedes enviar</h3><div class="bb-rel">' + lista.map(function (x) {
      return '<button type="button" class="bb-rel__item js-bb-rel" data-codigo="' + U.esc(x.codigo) + '">' + chipEmpresa(x) + '<span class="bb-mono">' + U.esc(x.codigo) + '</span><span>' + U.esc(x.titulo) + '</span></button>';
    }).join('') + '</div></section>';
  }

  var OPC_EMPRESA = ['GDE', 'RLD', 'HomePymes Digital', 'AyB', 'Vida de Contratistas', 'Interno'];
  function opciones(lista, actual) {
    return lista.map(function (o) { var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return '<option value="' + U.esc(v) + '"' + (v === actual ? ' selected' : '') + '>' + U.esc(t) + '</option>'; }).join('');
  }
  function editar(m) {
    m = m || {};
    var tipos = Object.keys(datos_.tipos || {}).map(function (k) { return [k, datos_.tipos[k]]; });
    var campo = function (id, etiqueta, valor, extra) { return U.campo(etiqueta, '<input class="sx2-input" id="bb-f-' + id + '" name="' + id + '" value="' + U.esc(valor || '') + '"' + (extra || '') + ' />'); };
    var area = function (id, etiqueta, valor, filas) { return U.campo(etiqueta, '<textarea class="sx2-input" id="bb-f-' + id + '" name="' + id + '" rows="' + (filas || 3) + '">' + U.esc(valor || '') + '</textarea>'); };
    U.formulario({
      titulo: m.material_id ? 'Editar ' + m.codigo : 'Agregar material',
      ancho: true,
      campos: '<input type="hidden" name="material_id" value="' + U.esc(m.material_id || '') + '" />' +
        campo('codigo', 'Código (no cambia aunque el video se actualice)', m.codigo, ' required placeholder="RLD-10"') +
        campo('titulo', 'Nombre', m.titulo, ' required') +
        U.campo('Empresa', '<select class="sx2-input" id="bb-f-empresa" name="empresa">' + opciones(OPC_EMPRESA, m.empresa || 'GDE') + '</select>') +
        U.campo('Tipo', '<select class="sx2-input" id="bb-f-tipo" name="tipo">' + opciones(tipos, m.tipo || 'comercial') + '</select>') +
        campo('publico', 'Para quién', m.publico) + campo('cuando', 'Cuándo enviarlo', m.cuando) +
        campo('link', 'Link de Drive', m.link, ' placeholder="https://drive.google.com/file/d/…/view"') +
        campo('link_whatsapp', 'Link versión WhatsApp (opcional)', m.link_whatsapp) +
        campo('duracion', 'Duración', m.duracion, ' placeholder="1:31"') + campo('version_fecha', 'Última versión', m.version_fecha, ' placeholder="01/12/2026"') +
        U.campo('Estado', '<select class="sx2-input" id="bb-f-estado" name="estado">' + opciones([['VIGENTE', 'Vigente'], ['REVISAR', 'Por revisar'], ['INTERNO', 'Interno'], ['NO_ENCONTRADO', 'Sin archivo'], ['RETIRADO', 'Retirado']], m.estado || 'VIGENTE') + '</select>') +
        U.campo('Inducción', '<span class="sx2-flex" style="gap:8px"><input type="checkbox" id="bb-f-obligatorio" name="obligatorio" value="true"' + (m.obligatorio ? ' checked' : '') + ' /> Obligatorio para el personal nuevo</span>') +
        campo('nota', 'Nota', m.nota) +
        '<h3 class="bb-form-sub">Ficha para quien envía</h3>' +
        area('resumen', 'De qué trata', m.resumen, 3) +
        area('claves', 'Lo que dice (una idea por línea)', (m.claves || []).join('\n'), 4) +
        area('enviar_a', 'Envíalo a', m.enviar_a, 2) + area('no_enviar', 'No lo envíes a', m.no_enviar, 2) +
        area('mensaje', 'Mensaje sugerido para WhatsApp (sin el link)', m.mensaje, 3) +
        area('respaldo', 'Respaldo: qué decir si preguntan', m.respaldo, 3) +
        campo('relacionados', 'Después enviar (códigos separados por coma)', (m.relacionados || []).join(', '), ' placeholder="RLD-02, RLD-07"'),
      boton: 'Guardar',
      aviso: 'Material guardado.',
      enviar: function (datos) {
        datos.obligatorio = !!document.getElementById('bb-f-obligatorio').checked;
        return api('guardarMaterialBiblioteca', datos);
      },
      listo: function () { cargar(true); }
    });
  }

  function importar() {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.xlsx';
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (!f) return;
      if (!window.SigsoLectorXlsx) { aviso('No se pudo cargar el lector de Excel. Recarga la página.', 'error'); return; }
      aviso('Leyendo la planilla…', 'info');
      SigsoLectorXlsx.leer(f).then(function (hojas) {
        var hoja = hojas.filter(function (h) { return /cat[aá]logo/i.test(h.hoja); })[0] || hojas[hojas.length - 1];
        var filas = (hoja && hoja.filas || []).map(function (fila) { return (fila || []).map(function (c) { return c === undefined || c === null ? '' : String(c); }); });
        return api('importarCatalogoBiblioteca', { filas: filas });
      }).then(function (r) {
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo importar.', 'error'); return; }
        aviso('Catálogo importado: ' + r.data.creados + ' nuevos, ' + r.data.actualizados + ' actualizados' + (r.data.omitidos ? ', ' + r.data.omitidos + ' filas omitidas' : '') + '.');
        cargar(true);
      }, function (e) { aviso('No se pudo leer el archivo: ' + ((e && e.message) || 'formato no válido') + '.', 'error'); });
    });
    input.click();
  }

  // --- Eventos ---------------------------------------------------------------------------
  document.addEventListener('click', function (ev) {
    var raiz = ev.target.closest('#biblioteca-v2');
    if (!raiz) return;
    if (ev.target.closest('.js-bb-recargar')) { cargar(true); return; }
    var ir = ev.target.closest('.js-bb-ir');
    if (ir) { irA(ir.getAttribute('data-vista')); return; }
    var ch = ev.target.closest('.js-bb-empresa');
    if (ch) { filtroEmpresa_ = ch.getAttribute('data-v') || ''; pintar(true); return; }
    ch = ev.target.closest('.js-bb-tipo');
    if (ch) { filtroTipo_ = ch.getAttribute('data-v') || ''; pintar(true); return; }
    if (ev.target.closest('.js-bb-nuevo')) { editar(null); return; }
    if (ev.target.closest('.js-bb-importar')) { importar(); return; }
    var fila = ev.target.closest('[data-bb]');
    var m = fila && porId(fila.getAttribute('data-bb'));
    if (!m) return;
    if (ev.target.closest('.js-bb-ver')) ver(m);
    else if (ev.target.closest('.js-bb-wsp')) enviarWsp(m, '');
    else if (ev.target.closest('.js-bb-copiar')) copiarLink(m, '');
    else if (ev.target.closest('.js-bb-editar')) editar(m);
  });
  var esperaBusca_ = null;
  document.addEventListener('input', function (ev) {
    if (!ev.target.matches || !ev.target.matches('.js-bb-busca')) return;
    busca_ = ev.target.value;
    clearTimeout(esperaBusca_);
    esperaBusca_ = setTimeout(function () {
      pintar(true);
      var i = document.getElementById('bb-busca');
      if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    }, 220);
  });

  function irA(v) {
    vista_ = VISTAS[v] ? v : 'explorar';
    if ((vista_ === 'catalogo' || vista_ === 'avance') && datos_ && !admin()) vista_ = 'explorar';
    if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_);
    cargar(!!datos_ && !!document.getElementById('biblioteca-v2') && vista_ !== 'avance');
  }

  registrarArbol();
  window.SigsoBibliotecaV2 = {
    mostrar: function (v) { irA(v || vista_); },
    cargar: function () {
      // Un enlace directo (#/biblioteca/induccion) abre esa vista.
      var pedida = (window.SigsoShell && SigsoShell.tomarItemDeRuta) ? SigsoShell.tomarItemDeRuta() : '';
      irA(pedida || vista_);
    },
    refrescar: function () { cargar(true); },
    activo: function () { return true; }, usarVersion: function () {}, desmontar: desmontar,
    // Para pruebas y para otros módulos (p. ej. abrir un video por código).
    abrirCodigo: function (cod) { var m = porCodigo(cod); if (m) ver(m); }
  };
})();
