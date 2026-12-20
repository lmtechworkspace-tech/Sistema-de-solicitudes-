/**
 * biblioteca-v2.js — Biblioteca de material (2026-12-01).
 *
 * Todo el material del grupo (videos comerciales, tutoriales, reels y cursos)
 * para el personal interno y para quien recién ingresa. Los videos están en
 * Google Drive de soporte@rld.cl; aquí se ven, se comparten y queda registro.
 *
 * Vistas (árbol del sidebar):
 *   clientes   Material para enviar a clientes, por plataforma y grupo, con filtros (empresa, tipo, grupo).
 *   interno    Material interno (procesos internos y reels de redes): no se envía a clientes.
 *              («explorar», la ruta antigua, abre «clientes».)
 *   induccion  Mi inducción por plataforma: lo obligatorio y las capacitaciones con certificado de cada una.
 *   queenvio   ¿Qué envío?: asistente de 4 preguntas (empresa, quién es, rubro y
 *              momento) que sugiere 3 videos con el porqué, más el procedimiento por momento.
 *   envios     Mis envíos: qué compartí, a quién y cuándo, con «Reenviar».
 *   certificados Mis capacitaciones: evaluaciones por rendir y certificados obtenidos
 *              (cada certificado tiene folio y código verificable en /v1/certificado/<código>).
 * En cualquier vista se pueden seleccionar varios videos y enviarlos en un solo
 * mensaje (WhatsApp, correo o copiar); cada envío queda registrado.
 *   catalogo   (quien administra) ordenar el catálogo e importar la planilla.
 *   avance     (quien administra) avance de inducción de cada cuenta y envíos.
 *   evaluaciones (quien administra) resultados de cada persona en cada evaluación.
 */
(function () {
  'use strict';

  var U = UIv2;
  var VISTAS = {
    clientes: { titulo: 'Biblioteca de videos', sub: 'Todo el material del grupo, separado en lo que se envía a clientes y lo que es solo del equipo.' },
    interno: { titulo: 'Biblioteca de videos', sub: 'Todo el material del grupo, separado en lo que se envía a clientes y lo que es solo del equipo.' },
    induccion: { titulo: 'Mi inducción', sub: 'Por plataforma: lo que toda persona del equipo debe ver para conocer lo que vende cada empresa.' },
    queenvio: { titulo: '¿Qué envío?', sub: 'Responde cuatro preguntas y te digo qué video mandar, y por qué.' },
    envios: { titulo: 'Mis envíos', sub: 'Lo que compartiste, a quién y cuándo: para hacer seguimiento o reenviarlo.' },
    catalogo: { titulo: 'Catálogo', sub: 'Ordena el material: códigos, links, estado y qué es obligatorio.' },
    avance: { titulo: 'Avance y envíos', sub: 'Quién completó su inducción y qué material se está compartiendo.' },
    // 17-12 (U2): filtro de aprobación (backend/logica/bibliotecaRevision.js).
    porrevisar: { titulo: 'Por revisar', sub: 'Cada video nuevo y cada versión nueva se revisa aquí antes de quedar disponible para todos.' },
    revisores: { titulo: 'Revisión de videos', sub: 'Quiénes revisan los videos antes de publicarlos. Deben aprobar todos; una observación lo devuelve a quien lo subió.' },
    clasificacion: { titulo: 'Clasificación', sub: 'Las tres preguntas de cada video: marca, para qué sirve y para quién. Revisa la propuesta y confírmala.' },
    permisos: { titulo: '¿Quién ve qué?', sub: 'Decide qué material ve cada persona. Lo interno, si no decides otra cosa, solo lo ve administración.' },
    // Evaluaciones y certificados (2026-12-08, backend/logica/bibliotecaEvaluaciones.js).
    certificados: { titulo: 'Mis capacitaciones', sub: 'Mira el video, rinde su evaluación y descarga tu certificado de Gestión Integral.' },
    evaluaciones: { titulo: 'Evaluaciones', sub: 'Quién rindió y aprobó cada capacitación, con su nota y su certificado.' },
    // Módulo Plataformas, etapa 1 (2026-12-08, plataformas-clientes-v2.js + backend/logica/plataformas.js).
    equipoform: { titulo: 'Formación del equipo', sub: 'La ruta de videos de cada integrante (su avance sale solo de la Biblioteca) y sus sesiones de capacitación interna con nota.', migas: 'Clientes y plataformas · Formación' },
    hoyplat: { titulo: 'Hoy en Clientes y plataformas', sub: 'Cómo va el traspaso y qué toca hoy. Cada número lleva a su pantalla.', migas: 'Clientes y plataformas' },
    checklist: { titulo: 'Módulos de clientes', sub: 'Qué módulos probó cada cliente. Arriba, el % de uso de cada módulo; las fallas van a desarrollo.', migas: 'Clientes y plataformas · Clientes' },
    reporteplat: { titulo: 'Reporte del mes', sub: 'Por encargado, por plataforma, avance semanal del traspaso y % de uso por módulo.', migas: 'Clientes y plataformas · Reportes' },
    capacitaciones: { titulo: 'Capacitaciones', sub: 'Cada capacitación a un cliente: quién asistió, evaluación y certificado. Al quedar realizada, el cliente pasa a «Capacitado».', migas: 'Clientes y plataformas · Clientes' },
    soporte: { titulo: 'Soporte', sub: 'Cada consulta atendida: cliente, canal, qué se envió y n.º de ticket (las de RLD ya están en la intranet).', migas: 'Clientes y plataformas · Clientes' },
    practicantes: { titulo: 'Practicantes', sub: 'Tareas, evaluaciones y nota de práctica (40 % material · 30 % tareas · 30 % encargada). Y la formación del equipo.', migas: 'Clientes y plataformas · Formación' },
    plataformas: { titulo: 'Traspaso de clientes', sub: 'En qué va el traspaso de cada cliente. Toca una etapa para ver solo esos clientes, y un nombre para abrir su ficha.', migas: 'Clientes y plataformas · Clientes' },
    // Plataformas 2.0, etapa 1 (2026-12-09, plataformas-pedidos-v2.js + backend/logica/plataformasPedidos.js).
    midia: { titulo: 'Mi día', sub: 'Lo que toca hoy en el departamento, por orden de plazo.', migas: 'Clientes y plataformas · Pedidos' },
    bandejaped: { titulo: 'Bandeja de pedidos', sub: 'Todo lo que se le pidió al departamento: quién lo tiene, en qué va y cuánto le queda. Toca un pedido para trabajarlo.', migas: 'Clientes y plataformas · Pedidos' },
    nuevopedido: { titulo: 'Nuevo pedido', sub: '¿Qué necesitas del Departamento de Plataformas? Elige el tipo: cada uno tiene su plazo y alguien a cargo.', migas: 'Clientes y plataformas · Pedidos' },
    mispedidos: { titulo: 'Mis pedidos', sub: 'Lo que le pediste al departamento: en qué va, sus preguntas y confirmar cuando quede listo.', migas: 'Clientes y plataformas · Pedidos' },
    // Formación y habilitación por plataforma (2026-12-09, plataformas-cursos-v2.js + backend/logica/plataformasCursos.js).
    formplat: { titulo: 'Mi formación por plataforma', sub: 'Tus cursos de cada plataforma, lo que te falta para habilitarte y tus inducciones internas.', migas: 'Clientes y plataformas · Mi formación' },
    matrizform: { titulo: 'Formación por plataforma', sub: 'El nivel de cada persona en cada plataforma, lo que está listo para confirmar y lo que necesita atención.', migas: 'Clientes y plataformas · Equipo' },
    cursosplat: { titulo: 'Cursos', sub: 'Los cursos de cada plataforma: módulos, videos y banco de preguntas. Se habilita con 85 % (70 % evaluaciones + 30 % práctica) y 10 pedidos con visto bueno.', migas: 'Clientes y plataformas · Configuración' },
    tipospedido: { titulo: 'Tipos y plazos', sub: 'Los 9 tipos de pedido, su plazo de primera respuesta y de cierre, y quién los recibe.', migas: 'Clientes y plataformas · Configuración' },
    cruce: { titulo: 'Cruce de listas', sub: 'SIGSO, la planilla de HomePymes y la intranet de RLD lado a lado: quién falta en cuál.', migas: 'Clientes y plataformas · Clientes' }
  };
  // Vistas que solo ve quien administra la Biblioteca.
  var SOLO_ADMIN = ['catalogo', 'clasificacion', 'avance', 'permisos', 'evaluaciones', 'revisores'];
  // Vistas del Departamento de Plataformas: su equipo, quien administra y Gerencia (solo ve).
  var SOLO_PLAT = ['plataformas', 'cruce', 'practicantes', 'capacitaciones', 'soporte', 'hoyplat', 'checklist', 'reporteplat', 'equipoform', 'midia', 'bandejaped', 'nuevopedido', 'mispedidos', 'tipospedido', 'formplat', 'matrizform', 'cursosplat'];
  // Pedidos: cualquier persona de SIGSO pide y sigue lo suyo; lo demás es del departamento.
  var PEDIDOS = ['midia', 'bandejaped', 'nuevopedido', 'mispedidos', 'tipospedido'], PARA_TODOS = ['nuevopedido', 'mispedidos'];
  function esPed(v) { return PEDIDOS.indexOf(v) !== -1; }
  function soloEquipo(v) { return esPlat(v) && PARA_TODOS.indexOf(v) === -1; }
  var ped_ = null;
  // Formación por plataforma: cada vista con sus datos.
  var CURSOS_V = ['formplat', 'matrizform', 'cursosplat'], cur_ = {};
  function esCur(v) { return CURSOS_V.indexOf(v) !== -1; }
  var plat_ = null, form_ = null, cap_ = null, sop_ = null, rep_ = {}, eq_ = null;
  // Cada vista de Plataformas la pinta su archivo: clientes y cruce (etapa 1) o practicantes (etapa 2).
  function modPlat(v) { return esCur(v) ? window.SigsoPlatCursos : esPed(v) ? window.SigsoPlatPedidos : v === 'equipoform' ? window.SigsoPlatEquipo : (v === 'hoyplat' || v === 'checklist' || v === 'reporteplat') ? window.SigsoPlatReportes : v === 'practicantes' ? window.SigsoPlatFormacion : (v === 'capacitaciones' || v === 'soporte') ? window.SigsoPlatTrabajo : window.SigsoPlatClientes; }
  function datPlat(v) { return esCur(v) ? (cur_[v] || null) : esPed(v) ? ped_ : v === 'equipoform' ? eq_ : (v === 'hoyplat' || v === 'checklist' || v === 'reporteplat') ? (rep_[v] || null) : v === 'practicantes' ? form_ : v === 'capacitaciones' ? cap_ : v === 'soporte' ? sop_ : plat_; }
  function vePlat() { return !!(datos_ && datos_.plataformas && datos_.plataformas.ve); }
  function esPlat(v) { return SOLO_PLAT.indexOf(v) !== -1; }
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

  var vista_ = 'clientes', datos_ = null, avance_ = null, misEnvios_ = null, turno_ = 0;
  // Fase 1 (20-12): se filtra por las tres preguntas (backend/logica/bibliotecaClasificacion.js).
  var filtroMarca_ = '', filtroUso_ = '', filtroQuien_ = '', busca_ = '', buscaEnvios_ = '';
  var sel_ = [];          // material_id seleccionados para enviar juntos
  var permisos_ = null, modoPerm_ = 'video', permSel_ = [], permPersona_ = '', permEmpresa_ = '';
  var resp_ = {};         // respuestas del asistente «¿Qué le envío?»

  // Asistente: cuatro preguntas → los videos que calzan, con el porqué.
  var PREGUNTAS = [
    { id: 'empresa', texto: '¿De qué empresa es el cliente?', ops: [['GDE', 'GDE'], ['RLD', 'RLD'], ['HomePymes Digital', 'HomePymes Digital'], ['AyB', 'AyB']] },
    { id: 'perfil', texto: '¿Quién es?', ops: [['mandante', 'Mandante o gerencia'], ['contratista', 'Contratista'], ['supervisor', 'Supervisor o jefe de terreno'], ['rrhh', 'RR.HH. o Prevención']] },
    { id: 'rubro', texto: '¿De qué rubro?', ops: [['construccion', 'Construcción'], ['agricola', 'Agrícola'], ['otro', 'Otro rubro'], ['nose', 'No sé']] },
    { id: 'momento', texto: '¿En qué momento están?', ops: [['contacto', 'Primer contacto'], ['reunion', 'Reunión o seguimiento'], ['nuevo', 'Ya es cliente: capacitar'], ['soporte', 'Tiene una duda puntual']] }
  ];
  var PERFIL_RE = {
    mandante: /mandante|gerenc|gerente|constructora|fundo|exportadora|empresa agr|viña|cadena|dueñ/i,
    contratista: /contratista|subcontratista|pyme/i,
    supervisor: /supervisor|jefe de (obra|terreno)|terreno/i,
    rrhh: /rr\.?hh|recursos humanos|prevenci/i
  };
  var RUBRO_RE = {
    construccion: /constru|obra|precon/i,
    agricola: /agr[ií]col|fundo|campo|packing|cosecha|viña|vitivin/i,
    otro: /retail|comercio|transporte|log[ií]stica|aseo|seguridad|gastronom|hotel|rubro/i
  };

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

  // --- Áreas (2026-12-09, Mesa de control v3 aprobada por el dueño) --------------------
  // Una pestaña por pregunta. Lo que antes era una pantalla aparte ahora es una vista
  // dentro de su pestaña (Clientes: Traspaso / Módulos / Cruce de listas). Lo personal
  // (Mi formación) y la administración (Configuración) quedan fuera de las pestañas.
  // 19-12-2026: la Biblioteca vuelve a ser solo la Biblioteca (videos para todo el grupo). Lo del
  // departamento se fue a su módulo (depto-plataformas-v2.js); pedidos, capacitaciones a clientes y
  // soporte se registran en el Intranet RLD. «Por plataforma» queda aquí: es donde el equipo rinde
  // las pruebas de su ruta.
  var AREAS = [
    { id: 'material', nombre: 'Material', icono: 'libro', descripcion: 'Qué le envío a este cliente', vistas: [['clientes', 'Para clientes'], ['interno', 'Material interno'], ['queenvio', '¿Qué envío?'], ['envios', 'Mis envíos'], ['porrevisar', 'Por revisar']] },
    { id: 'miformacion', nombre: 'Mi formación', icono: 'check', descripcion: 'Tu inducción y tus certificados', propia: true, vistas: [['induccion', 'Mi inducción'], ['formplat', 'Por plataforma'], ['certificados', 'Mis capacitaciones']] },
    { id: 'config', nombre: 'Configuración', icono: 'ajustes', descripcion: 'Catálogo y quién ve qué', propia: true, vistas: [['catalogo', 'Catálogo'], ['clasificacion', 'Clasificación'], ['avance', 'Avance y envíos'], ['evaluaciones', 'Evaluaciones'], ['permisos', '¿Quién ve qué?'], ['revisores', 'Revisión de videos']] }
  ];
  // Las pantallas que eran del departamento: quien entra por un link viejo va al módulo nuevo.
  var AL_DEPTO = { hoyplat: 'inicio', reporteplat: 'inicio', midia: 'equipo', bandejaped: 'inicio', nuevopedido: 'inicio', mispedidos: 'inicio', tipospedido: 'ajustes',
    plataformas: 'migracion', checklist: 'migracion', cruce: 'migracion', capacitaciones: 'inicio', soporte: 'inicio',
    matrizform: 'equipo', equipoform: 'equipo', practicantes: 'equipo', cursosplat: 'plataformas' };
  // «Por revisar»: quien administra, los revisores y quien tiene un video suyo observado.
  function veRevision() { var r = datos_ && datos_.revision; return admin() || !!(r && (r.soy_revisor || r.observadas)); }
  function pendRevision() { var r = datos_ && datos_.revision; return r ? (r.pendientes || 0) + (r.observadas || 0) : 0; }
  function vistaVisible(llave) { if (llave === 'porrevisar') return veRevision(); return esPlat(llave) ? (soloEquipo(llave) ? vePlat() : true) : SOLO_ADMIN.indexOf(llave) !== -1 ? admin() : true; }
  function vistasDe(a) { return a.vistas.filter(function (v) { return vistaVisible(v[0]); }); }
  function areaDe(v) { for (var i = 0; i < AREAS.length; i++) for (var j = 0; j < AREAS[i].vistas.length; j++) if (AREAS[i].vistas[j][0] === v) return AREAS[i]; return AREAS.filter(function (a) { return a.id === 'material'; })[0]; }
  // La última vista abierta de cada área: volver a una pestaña deja la vista como estaba.
  var ultimaDe_ = {};

  // --- Árbol del sidebar ---------------------------------------------------------------
  function registrarArbol() {
    if (!window.SigsoNav) return;
    SigsoNav.registrar('biblioteca', {
      // 2026-12-08: la Biblioteca pasa a ser el módulo del Departamento de Plataformas.
      // 2026-12-09: el árbol sigue las mismas áreas que las pestañas de la página.
      // E5 (17-12-2026): el módulo se llama «Clientes y plataformas».
      nombre: 'Biblioteca',
      submodulos: AREAS.map(function (a) {
        return { id: a.id, nombre: a.nombre, icono: a.icono, descripcion: a.descripcion, plano: a.vistas.length === 1 ? true : false,
          items: a.vistas.map(function (v) {
            var it = { id: v[0], nombre: v[1] };
            var pend = v[0] === 'bandejaped' && window.SigsoPlatPedidos ? SigsoPlatPedidos.pendientes(ped_) : null;
            if (pend && pend.n) { it.badge = pend.n; it.tono = pend.tono; }
            if (v[0] === 'porrevisar' && pendRevision()) { it.badge = pendRevision(); it.tono = 'alerta'; }
            return it;
          }) };
      }),
      visible: vistaVisible
    });
    if (window.SigsoShell && SigsoShell.refrescarArbol) SigsoShell.refrescarArbol();
  }

  // --- Carga ---------------------------------------------------------------------------
  // El encabezado: dónde estás (migas), la pantalla, qué muestra y las acciones.
  function cabecera() {
    var v = VISTAS[vista_], area = areaDe(vista_);
    var acciones = U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-bb-recargar' });
    if (vista_ === 'catalogo') acciones += U.boton({ texto: 'Importar planilla', icono: 'subir', variante: 'fantasma', clase: 'js-bb-importar' }) +
      U.boton({ texto: 'Agregar material', icono: 'mas', variante: 'primario', clase: 'js-bb-nuevo' });
    if (esPlat(vista_) && modPlat(vista_)) acciones += modPlat(vista_).acciones(vista_, datPlat(vista_));
    // v4 (2026-12-09): las pestañas y vistas viven en la barra lateral (tres niveles);
    // la página solo dice dónde estás: «Plataformas · Clientes» y el nombre de la pantalla.
    var modulo = 'Biblioteca';
    var vs = vistasDe(area);
    var nombre = vs.length > 1 ? (vs.filter(function (x) { return x[0] === vista_; })[0] || [0, v.titulo])[1] : area.nombre;
    var migas = modulo + (vs.length > 1 && area.nombre !== modulo ? ' · ' + area.nombre : '');
    // Plantilla 3.0 (2026-12-09): una pantalla puede dar su propia frase de cabecera (Hoy: «Hoy: 4
    // pedidos atrasados…»); entonces la cabecera va en franja petróleo.
    var propia = esPlat(vista_) && modPlat(vista_) && modPlat(vista_).titulo ? modPlat(vista_).titulo(vista_, datPlat(vista_)) : null;
    if (!propia && (vista_ === 'clientes' || vista_ === 'interno') && datos_ && activos().length) { propia = tituloMaterial(); acciones = cambioMaterial() + acciones; }
    if (propia) return '<header class="sx2-cabecera p4-heroe sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + U.esc(migas + ' · ' + nombre) + '</span><h1>' + U.esc(propia.titulo) + '</h1>' +
      '<span class="bb3-sub">' + U.esc(propia.sub) + '</span></div><div class="sx2-cabecera__acciones">' + acciones + '</div></header>';
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + U.esc(migas) + '</span><h1>' + U.esc(nombre) + '</h1>' +
      '<span class="bb3-sub">' + U.esc(v.sub) + '</span></div><div class="sx2-cabecera__acciones">' + acciones + '</div></header>';
  }
  // Rapidez (2026-12-02): el servidor está lejos (~0,3 s por viaje). Cambiar de vista ya
  // no vuelve a pedir todo: se pinta al instante con lo que hay y solo se pide al
  // servidor lo que falta o lo que tiene más de un rato. «Actualizar» y cualquier
  // cambio (guardar, importar, permisos) sí traen todo de nuevo (cargar).
  var datosEn_ = 0, extraEn_ = {};
  var EXTRA = { clasificacion: ['getClasificacionBiblioteca', {}], porrevisar: ['getRevisionesBiblioteca', {}], revisores: ['getRevisoresBiblioteca', {}], avance: ['getAvanceBiblioteca', { dias: 90 }], envios: ['getMisEnviosBiblioteca', {}], permisos: ['getPermisosBiblioteca', {}],
    certificados: ['getMisCertificadosBiblioteca', {}], evaluaciones: ['getResultadosEvaluacionesBiblioteca', {}],
    plataformas: ['getPlataformas', {}], cruce: ['getPlataformas', {}], practicantes: ['getFormacionPlataformas', {}],
    capacitaciones: ['getCapacitacionesPlataformas', {}], soporte: ['getSoportePlataformas', {}],
    equipoform: ['getEquipoFormacionPlataformas', {}],
    formplat: ['getMiFormacionPlat', {}], matrizform: ['getMatrizFormacionPlat', {}], cursosplat: ['getCursosPlat', {}],
    midia: ['getPedidosPlataformas', {}], bandejaped: ['getPedidosPlataformas', {}], nuevopedido: ['getPedidosPlataformas', {}], mispedidos: ['getPedidosPlataformas', {}], tipospedido: ['getPedidosPlataformas', {}], hoyplat: ['getHoyPlataformas', {}], checklist: ['getChecklistPlataformas', {}], reporteplat: ['getReportePlataformas', {}] };
  var misCerts_ = null, resultados_ = null;
  function guardarExtra(v, r) {
    var d = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.' };
    if (v === 'clasificacion') { clas_ = d; clasEdit_ = {}; }
    else if (v === 'porrevisar') rev_ = d; else if (v === 'revisores') { revisores_ = d; revEdit_ = null; }
    else if (v === 'avance') avance_ = d; else if (v === 'envios') misEnvios_ = d; else if (v === 'permisos') permisos_ = d;
    else if (v === 'certificados') misCerts_ = d; else if (v === 'evaluaciones') resultados_ = d;
    else if (esPed(v)) { guardarPed(d); return; }
    else if (esCur(v)) cur_[v] = d;
    else if (v === 'practicantes') form_ = d;
    else if (v === 'capacitaciones') cap_ = d;
    else if (v === 'soporte') sop_ = d;
    else if (v === 'equipoform') eq_ = d;
    else if (v === 'hoyplat' || v === 'checklist' || v === 'reporteplat') rep_[v] = d;
    else if (esPlat(v)) { plat_ = d; extraEn_.plataformas = extraEn_.cruce = Date.now(); }
    extraEn_[v] = Date.now();
  }
  // Las cinco vistas de pedidos comparten los mismos datos; la insignia de la Bandeja se actualiza.
  function guardarPed(d) {
    var antes = window.SigsoPlatPedidos ? JSON.stringify(SigsoPlatPedidos.pendientes(ped_)) : '';
    ped_ = d;
    PEDIDOS.forEach(function (v) { extraEn_[v] = Date.now(); });
    if (window.SigsoPlatPedidos && JSON.stringify(SigsoPlatPedidos.pendientes(ped_)) !== antes) registrarArbol();
  }
  function tieneExtra(v) { return esPlat(v) ? !!datPlat(v) : v === 'clasificacion' ? !!clas_ : v === 'porrevisar' ? !!rev_ : v === 'revisores' ? !!revisores_ : v === 'avance' ? !!avance_ : v === 'envios' ? !!misEnvios_ : v === 'permisos' ? !!permisos_ : v === 'certificados' ? !!misCerts_ : v === 'evaluaciones' ? !!resultados_ : true; }
  function mostrarVista() {
    if (!datos_ || !document.getElementById('biblioteca-v2')) { cargar(false); return; }
    pintar(true);
    window.scrollTo(0, 0);
    var v = vista_, t = turno_;
    var viejo = Date.now() - datosEn_ > 120000;
    var faltaExtra = EXTRA[v] && (!tieneExtra(v) || Date.now() - (extraEn_[v] || 0) > 60000);
    if (!viejo && !faltaExtra) return;
    var pedidos = [viejo ? api('getBiblioteca', {}) : null, faltaExtra ? api(EXTRA[v][0], EXTRA[v][1]) : null];
    Promise.all(pedidos).then(function (r) {
      if (t !== turno_ || v !== vista_) return;
      if (r[0] && r[0].ok) { datos_ = r[0].data; datosEn_ = Date.now(); }
      if (r[1]) guardarExtra(v, r[1]);
      pintar(true);
    });
  }
  function cargar(silencioso) {
    var c = contenedor();
    if (!c) return;
    var t = ++turno_;
    if (!silencioso || !datos_) c.innerHTML = '<div class="sx2-pagina">' + cabecera() + U.esqueleto('kpis', 3) + U.esqueleto('tabla', 6) + '</div>';
    var pedidos = [api('getBiblioteca', {})];
    if (vista_ === 'avance') pedidos.push(api('getAvanceBiblioteca', { dias: 90 }));
    if (vista_ === 'porrevisar') pedidos.push(api('getRevisionesBiblioteca', {}));
    if (vista_ === 'revisores') pedidos.push(api('getRevisoresBiblioteca', {}));
    if (vista_ === 'envios') pedidos.push(api('getMisEnviosBiblioteca', {}));
    if (vista_ === 'permisos') pedidos.push(api('getPermisosBiblioteca', {}));
    if (vista_ === 'certificados') pedidos.push(api('getMisCertificadosBiblioteca', {}));
    if (vista_ === 'evaluaciones') pedidos.push(api('getResultadosEvaluacionesBiblioteca', {}));
    if (vista_ === 'clasificacion') pedidos.push(api('getClasificacionBiblioteca', {}));
    if (esPlat(vista_)) pedidos.push(api(EXTRA[vista_][0], {}));
    Promise.all(pedidos).then(function (r) {
      if (t !== turno_) return;
      if (!r[0] || !r[0].ok) {
        c.innerHTML = '<div class="sx2-pagina">' + cabecera() + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar la biblioteca',
          texto: (r[0] && r[0].message) || 'Inténtalo de nuevo.', accion: U.boton({ texto: 'Reintentar', icono: 'tendencia', clase: 'js-bb-recargar' }) }) }) + '</div>';
        return;
      }
      var antes = admin() + '|' + vePlat() + '|' + veRevision() + '|' + pendRevision();
      datos_ = r[0].data;
      datosEn_ = Date.now();
      if (antes !== admin() + '|' + vePlat() + '|' + veRevision() + '|' + pendRevision()) registrarArbol();
      if (SOLO_ADMIN.indexOf(vista_) !== -1 && !admin()) vista_ = 'clientes';
      if (vista_ === 'porrevisar' && !veRevision()) vista_ = 'clientes';
      if (soloEquipo(vista_) && !vePlat()) { vista_ = 'clientes'; r.length = 1; if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_); }
      // 19-12-2026: todos parten en «Para clientes»; el día del departamento está en su módulo.
      porDefecto_ = false;
      if (r[1]) guardarExtra(vista_, r[1]);
      pintar(!!silencioso);
    });
  }
  function pintar(silencioso) {
    var c = contenedor();
    if (!c || !datos_) return;
    var y = window.scrollY;
    var cuerpo = esPlat(vista_) ? (modPlat(vista_) ? modPlat(vista_).html(vista_, datPlat(vista_)) : '') : vista_ === 'certificados' ? vistaCertificados() : vista_ === 'evaluaciones' ? vistaEvaluaciones() :
      vista_ === 'induccion' ? vistaInduccion() : vista_ === 'queenvio' ? vistaQueEnvio() : vista_ === 'envios' ? vistaEnvios() : vista_ === 'permisos' ? vistaPermisos() : vista_ === 'catalogo' ? vistaCatalogo() : vista_ === 'clasificacion' ? vistaClasificacion() : vista_ === 'avance' ? vistaAvance() : vista_ === 'porrevisar' ? vistaPorRevisar() : vista_ === 'revisores' ? vistaRevisores() : (ambito_ = vista_ === 'interno' ? 'interno' : 'clientes', vistaExplorar());
    c.innerHTML = '<div class="sx2-pagina bb">' + cabecera() + cuerpo + '</div>' + barraSeleccion();
    if (silencioso) { c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; }); window.scrollTo(0, y); }
    U.animar(c);
    if (pendiente_ && (!esPlat(vista_) || datPlat(vista_))) revisarPendiente();
  }

  // --- Piezas ---------------------------------------------------------------------------
  // Orden (2026-12-08): el material se separa en dos lugares que no se mezclan:
  //   clientes  lo que se puede enviar (comerciales, tutoriales, preguntas frecuentes, cursos);
  //   interno   lo que es solo para el equipo (procesos internos y reels de redes, que publica Marketing).
  // Dentro de cada uno: por plataforma (empresa) y, en cada plataforma, por grupo.
  var NOMBRE_EMPRESA = { 'GDE': 'GDE', 'RLD': 'RLD · Gestión Integral', 'HomePymes Digital': 'HomePymes Digital', 'AyB': 'AyB Servicios Agrícolas', 'Vida de Contratistas': 'Vida de Contratistas', 'Interno': 'Procesos internos' };
  var GRUPO_POR_TIPO = { comercial: 'Videos comerciales', capacitacion: 'Tutoriales y capacitación', soporte: 'Cápsulas (videos cortos)', curso: 'Cursos web', redes: 'Reels para redes sociales', interno: 'Procesos internos' };
  // Orden de los grupos dentro de una plataforma: lo que más se usa primero.
  var ORDEN_TIPO = ['comercial', 'capacitacion', 'soporte', 'curso', 'interno', 'redes'];
  var ICO_PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.4-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>';
  var ambito_ = 'clientes', filtroInd_ = '';
  // Color de cada marca (las clases de color ya existentes).
  var CLASE_MARCA = { gde: 'gde', gi: 'rld', hp: 'hp', ayb: 'ayb', vdc: 'com' };
  function claseM(m) { return CLASE_MARCA[m && m.marca] || 'int'; }
  function listaClasif(k) { return (datos_ && datos_.clasificacion && datos_.clasificacion[k]) || []; }
  // Título corto para la portada: sin lo que va entre paréntesis y sin el «Tutorial 01 -» del comienzo.
  function tituloCorto(t) {
    var x = String(t || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    var partes = x.split(/\s+[-–]\s+/);
    if (partes.length > 1) x = /^(tutorial|proceso interno|manual)\b/i.test(partes[0]) ? partes.slice(1).join(' - ') : partes[0];
    return x.length > 46 ? x.slice(0, 44).replace(/\s+\S*$/, '') + '…' : x;
  }
  // Portada propia (fase 1): color de la marca, la marca y un título corto. Reemplaza el primer
  // cuadro de Drive, que casi siempre salía negro o con una cuenta regresiva.
  function portada(m) {
    return '<span class="bb-tarjeta__fondo bb-portada' + (m.vertical ? ' bb-portada--vertical' : '') + '" aria-hidden="true">' +
      '<span class="bb-portada__marca">' + U.esc(m.marca_nombre || m.empresa) + '</span>' +
      '<strong class="bb-portada__titulo">' + U.esc(tituloCorto(m.titulo)) + '</strong>' +
      '<span class="bb-portada__cod">' + U.esc(m.codigo) + (m.vertical ? ' · vertical' : '') + '</span></span>';
  }

  // Cápsulas (2026-12-08): videos cortos que responden una pregunta puntual. Las que se cortaron
  // de un video completo (campo «parte_de», columna «Viene de» de la planilla) se muestran
  // DEBAJO de ese video, como una familia: el completo para capacitar, la cápsula para responder.
  function esCapsula(m) { return m.tipo === 'soporte' || !!m.parte_de; }
  function numCodigo(a, b) { return a.codigo.localeCompare(b.codigo, 'es', { numeric: true }); }
  function capsulasDe(m) {
    if (!m || m.parte_de) return [];
    return activos().filter(function (x) { return x.parte_de === m.codigo; }).sort(numCodigo);
  }

  function esInterno(m) { return m.empresa === 'Interno' || m.estado === 'INTERNO' || m.tipo === 'interno' || m.tipo === 'redes'; }
  function deAmbito(a) { return activos().filter(function (m) { return a === 'interno' ? esInterno(m) : !esInterno(m); }); }
  // Grupo del material: el de la planilla, salvo los que solo repiten la empresa; si no hay, el de su tipo.
  function grupoDe(m) {
    var g = String(m.grupo || '').trim();
    if (m.tipo === 'redes') return GRUPO_POR_TIPO.redes;
    if (g && !/solo marketing/i.test(g)) return g;
    return GRUPO_POR_TIPO[m.tipo] || 'Otros';
  }
  // La etiqueta de color dice la marca (fase 1); si el dato no la trae, la empresa como antes.
  function chipEmpresa(m) {
    if (m && m.marca && CLASE_MARCA[m.marca]) return '<span class="bb-marca bb-marca--' + CLASE_MARCA[m.marca] + '">' + U.esc(m.marca_nombre || m.marca) + '</span>';
    return '<span class="bb-marca bb-marca--' + (COLOR_EMPRESA[m.empresa] || 'int') + '">' + U.esc(m.empresa) + '</span>';
  }
  function tarjeta(m, i) {
    var est = ESTADO[m.estado] || ESTADO.VIGENTE;
    var sinLink = !m.link;
    var elegido = sel_.indexOf(m.material_id) !== -1;
    var exclusivo = /exclusivo/i.test(m.grupo || '');
    return '<article class="bb-tarjeta bb-c--' + claseM(m) + (m.visto ? ' bb-tarjeta--vista' : '') + (elegido ? ' bb-tarjeta--elegida' : '') + '" style="--i:' + Math.min((i || 0) + 2, 8) + '" data-bb="' + U.esc(m.material_id) + '">' +
      '<button type="button" class="bb-tarjeta__portada js-bb-ver" title="Ver ' + U.esc(m.titulo) + '"' + (sinLink ? ' disabled' : '') + '>' +
        portada(m) +
        (m.link_whatsapp ? '<span class="bb-tarjeta__wsp" title="Tiene versión liviana para WhatsApp">' + U.ico('comentario', 12) + ' WhatsApp</span>' : '') +
        '<span class="bb-tarjeta__play">' + (sinLink ? U.ico('candado', 22) : ICO_PLAY) + '</span>' +
        (m.duracion ? '<span class="bb-tarjeta__dur">' + U.esc(m.duracion) + '</span>' : '') +
        (m.visto && !m.version_nueva ? '<span class="bb-tarjeta__visto">' + U.ico('check', 12) + ' Visto</span>'
          : m.version_nueva ? '<span class="bb-tarjeta__visto bb-tarjeta__visto--falta">' + U.ico('destello', 12) + ' Versión nueva</span>'
          : m.nivel === 'VISTO' ? '<span class="bb-tarjeta__visto bb-tarjeta__visto--falta">Falta confirmar</span>' : '') +
      '</button>' +
      '<div class="bb-tarjeta__cuerpo">' +
        '<div class="bb-tarjeta__chips">' +
          (m.parte_de ? '<span class="bb-chip bb-chip--cap" title="Video corto cortado de ' + U.esc(m.parte_de) + '">' + U.ico('rayo', 11) + ' Cápsula · de ' + U.esc(m.parte_de) + '</span>'
            : (m.uso_nombre ? '<span class="bb-chip">' + U.esc(m.uso_nombre) + '</span>' : '') +
              (capsulasDe(m).length ? '<span class="bb-chip bb-chip--fam">+' + capsulasDe(m).length + ' cápsulas</span>' : '')) +
          (m.rubro_nombre ? '<span class="bb-chip">' + U.esc(m.rubro_nombre) + '</span>' : '') +
          (m.version > 1 ? '<span class="bb-chip bb-chip--ver" title="Tiene ' + m.version + ' versiones; esta es la más actualizada">v' + m.version + '</span>' : '') +
          (exclusivo ? '<span class="bb-chip bb-chip--excl">' + U.esc(m.grupo) + '</span>' : '') +
          (m.en_revision ? U.badge(m.en_revision === 'OBSERVADO' ? 'Observado' : 'En revisión', m.en_revision === 'OBSERVADO' ? 'critico' : 'alerta') : '') +
          (m.version_en_revision ? U.badge('Versión ' + m.version_en_revision.numero + ' en revisión', 'alerta') : '') +
          (m.estado !== 'VIGENTE' && m.estado !== 'INTERNO' ? U.badge(est[0], est[1]) : '') + (m.reciente && !m.en_revision ? U.badge('Nuevo', 'alerta') : '') +
          (m.obligatorio ? U.badge('Inducción', 'info') : '') +
          (m.evaluacion ? (m.evaluacion.aprobada ? U.badge('Certificado', 'ok') : U.badge('Con evaluación', 'info')) : '') + '</div>' +
        '<h3 class="bb-tarjeta__titulo">' + U.esc(m.titulo) + '</h3>' +
        (m.para_quien_nombre || m.publico ? '<p class="bb-tarjeta__para">Para ' + U.esc(m.para_quien_nombre ? m.para_quien_nombre.charAt(0).toLowerCase() + m.para_quien_nombre.slice(1) : m.publico) + '</p>' : '') +
        (m.resumen ? '<p class="bb-tarjeta__resumen">' + U.esc(m.resumen) + '</p>' : '') +
        (m.envios_equipo >= 3 ? '<span class="bb-popular" title="Envíos del equipo en los últimos 90 días">' + U.ico('tendencia', 12) + ' ' + m.envios_equipo + ' envíos del equipo</span>' : '') +
      '</div>' +
      '<div class="bb-tarjeta__pie">' +
        '<button type="button" class="bb-tarjeta__vervideo js-bb-ver"' + (sinLink ? ' disabled' : '') + '>' + ICO_PLAY + ' Ver video</button>' +
        (m.se_comparte
          ? U.boton({ soloIcono: true, icono: 'comentario', titulo: 'Enviar por WhatsApp', clase: 'js-bb-wsp' }) +
            U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar link', variante: 'fantasma', clase: 'js-bb-copiar' }) +
            '<label class="bb-tarjeta__sel" title="Seleccionar para enviar junto con otros"><input type="checkbox" class="js-bb-sel"' + (elegido ? ' checked' : '') + ' aria-label="Seleccionar ' + U.esc(m.titulo) + '" /></label>'
          : '<span class="bb-tarjeta__nota" title="' + U.esc(sinLink ? 'Todavía sin link: pídelo a Marketing.' : 'Uso interno: no se envía a clientes.') + '">' + U.ico('candado', 13) + (sinLink ? ' Sin link' : ' Solo interno') + '</span>') +
      '</div></article>';
  }
  function filtrados(a) {
    var q = busca_.trim().toLowerCase();
    return deAmbito(a || ambito_).filter(function (m) {
      if (filtroMarca_ && m.marca !== filtroMarca_) return false;
      if (filtroUso_ && m.uso !== filtroUso_) return false;
      if (filtroQuien_ && m.para_quien !== filtroQuien_) return false;
      if (!q) return true;
      return (m.codigo + ' ' + m.titulo + ' ' + m.publico + ' ' + m.cuando + ' ' + (m.marca_nombre || m.empresa) + ' ' + (m.uso_nombre || '') + ' ' + (m.para_quien_nombre || '') + ' ' + (m.rubro_nombre || '') + ' ' + (m.grupo || '') + ' ' + (m.enviar_a || '') + ' ' + (m.resumen || '')).toLowerCase().indexOf(q) !== -1;
    });
  }
  function unico(lista) { return lista.filter(function (x, i) { return x && lista.indexOf(x) === i; }); }

  // --- Vistas ---------------------------------------------------------------------------
  // Resultados: por plataforma y, dentro, por grupo. Se repinta sola al buscar (sin perder el foco).
  // Una cápsula en la lista de su familia: miniatura, pregunta, duración y envío rápido.
  function filaCapsula(c) {
    var elegido = sel_.indexOf(c.material_id) !== -1;
    return '<li class="bb-capsula' + (c.visto ? ' bb-capsula--vista' : '') + (elegido ? ' bb-capsula--elegida' : '') + '" data-bb="' + U.esc(c.material_id) + '">' +
      '<button type="button" class="bb-capsula__mini js-bb-ver" title="Ver ' + U.esc(c.titulo) + '"' + (c.link ? '' : ' disabled') + '>' +
        '<span class="bb-capsula__fondo" aria-hidden="true">' + U.esc(tituloCorto(c.titulo)) + '</span>' +
        '<span class="bb-capsula__play">' + ICO_PLAY + '</span>' + (c.duracion ? '<span class="bb-capsula__dur">' + U.esc(c.duracion) + '</span>' : '') + '</button>' +
      '<button type="button" class="bb-capsula__txt js-bb-ver"><span class="bb-capsula__cod">' + U.esc(c.codigo) + (c.visto ? ' · ' + U.ico('check', 11) + ' visto' : '') + '</span>' +
        '<strong>' + U.esc(c.titulo) + '</strong></button>' +
      (c.se_comparte ? '<span class="bb-capsula__acc">' +
        U.boton({ soloIcono: true, icono: 'comentario', titulo: 'Enviar esta cápsula por WhatsApp', sm: true, clase: 'js-bb-wsp' }) +
        U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar link de esta cápsula', sm: true, variante: 'fantasma', clase: 'js-bb-copiar' }) +
        '<label class="bb-capsula__sel" title="Seleccionar para enviar junto con otras"><input type="checkbox" class="js-bb-sel"' + (elegido ? ' checked' : '') + ' aria-label="Seleccionar ' + U.esc(c.titulo) + '" /></label></span>' : '') +
      '</li>';
  }
  // Familia: el video completo (si pasa los filtros) y debajo sus cápsulas visibles.
  function familia(p, visibles) {
    var caps = capsulasDe(p).filter(function (c) { return visibles.indexOf(c) !== -1; });
    var total = capsulasDe(p).length;
    var conCompleto = visibles.indexOf(p) !== -1;
    return '<article class="bb-familia bb-c--' + claseM(p) + (conCompleto ? '' : ' bb-familia--solo') + '">' +
      (conCompleto ? '<div class="bb-familia__completo"><span class="bb-familia__etq">' + U.ico('libro', 13) + ' Video completo</span>' + tarjeta(p, 0) + '</div>' : '') +
      '<div class="bb-familia__caps">' +
        '<div class="bb-familia__cab"><span class="bb-familia__etq">' + U.ico('rayo', 13) + ' Cápsulas de este video</span>' +
          '<span class="bb-familia__n">' + (caps.length === total ? total : caps.length + ' de ' + total) + '</span></div>' +
        (conCompleto ? '' : '<button type="button" class="bb-familia__origen js-bb-vercod" data-codigo="' + U.esc(p.codigo) + '">' + U.ico('libro', 14) + '<span>Del video completo <b>' + U.esc(p.codigo) + '</b> · ' + U.esc(p.titulo) + '</span>' + U.ico('derecha', 14) + '</button>') +
        (caps.length ? '<ol class="bb-capsulas">' + caps.map(filaCapsula).join('') + '</ol>'
          : '<p class="sx2-tenue" style="margin:0">Ninguna cápsula de este video coincide con la búsqueda.</p>') +
      '</div></article>';
  }
  function resultadosHtml() {
    var lista = filtrados();
    if (!lista.length) return U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Nada coincide', texto: 'Prueba con otra palabra o limpia los filtros.',
      accion: U.boton({ texto: 'Limpiar filtros', icono: 'equis', clase: 'js-bb-limpiar' }) }) });
    // Fase 1 (20-12): una sección por marca, en el orden de la lista cerrada.
    var marcas = listaClasif('marcas').filter(function (mk) { return lista.some(function (m) { return m.marca === mk[0]; }); });
    return marcas.map(function (mk) {
      var e = mk[0];
      var todosEsta = lista.filter(function (m) { return m.marca === e; });
      // Familias: el video completo con sus cápsulas. Lo que entra en una familia no se repite abajo.
      var padres = unico(todosEsta.map(function (m) {
        if (m.parte_de && porCodigo(m.parte_de) && activos().indexOf(porCodigo(m.parte_de)) !== -1) return m.parte_de;
        return capsulasDe(m).length ? m.codigo : '';
      })).map(porCodigo).sort(numCodigo);
      var enFamilia = function (m) { return padres.some(function (p) { return p.codigo === m.codigo || p.codigo === m.parte_de; }); };
      var deEsta = todosEsta.filter(function (m) { return !enFamilia(m); });
      var grupos = unico(ORDEN_TIPO.reduce(function (acc, t) {
        return acc.concat(deEsta.filter(function (m) { return m.tipo === t; }).map(grupoDe));
      }, []).concat(deEsta.map(grupoDe)));
      return '<section class="bb-plataforma bb-c--' + (CLASE_MARCA[e] || 'int') + '">' +
        '<header class="bb-plataforma__cab"><span class="bb-plataforma__barra"></span><h2>' + U.esc(mk[1]) + '</h2>' +
          '<span class="bb-plataforma__n">' + todosEsta.length + (todosEsta.length === 1 ? ' video' : ' videos') + '</span></header>' +
        (padres.length ? '<div class="bb-seccion"><h3 class="bb-seccion__titulo">Videos completos y sus cápsulas<span>' + padres.length + '</span></h3>' +
          '<p class="bb-seccion__ayuda">' + U.ico('rayo', 14) + ' El video completo sirve para capacitar. Si el cliente pregunta algo puntual, envíale solo la <strong>cápsula</strong> de esa pregunta.</p>' +
          padres.map(function (p) { return familia(p, todosEsta); }).join('') + '</div>' : '') +
        grupos.map(function (g) {
          var deGrupo = deEsta.filter(function (m) { return grupoDe(m) === g; });
          return '<div class="bb-seccion"><h3 class="bb-seccion__titulo">' + U.esc(g) + '<span>' + deGrupo.length + '</span></h3>' +
            '<div class="bb-rejilla">' + deGrupo.map(tarjeta).join('') + '</div></div>';
        }).join('') + '</section>';
    }).join('');
  }
  function contadorTexto() { var n = filtrados().length; return n + (n === 1 ? ' video' : ' videos'); }
  function hayFiltros() { return !!(filtroMarca_ || filtroUso_ || filtroQuien_ || busca_.trim()); }
  function repintarResultados() {
    var r = document.getElementById('bb-resultados');
    if (!r) { pintar(true); return; }
    r.innerHTML = resultadosHtml();
    var n = document.getElementById('bb-contador'); if (n) n.textContent = contadorTexto();
    var x = document.querySelector('#biblioteca-v2 .js-bb-limpiar.bb-filtros__x'); if (x) x.hidden = !hayFiltros();
  }
  function selector(clase, etiqueta, todos, opciones, valor) {
    return '<label class="bb-sel"><span class="sx2-oculto-visual">' + U.esc(etiqueta) + '</span><select class="' + clase + '" aria-label="' + U.esc(etiqueta) + '">' +
      '<option value="">' + U.esc(todos) + '</option>' +
      opciones.map(function (o) { return '<option value="' + U.esc(o[0]) + '"' + (o[0] === valor ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }
  // --- Plantilla 3.0 (2026-12-09): Material ---------------------------------------------------
  // La cabecera dice cuánto hay; debajo, tres tarjetas cuyas partes suman su total: qué hay
  // (completos + cápsulas), por plataforma (cada barra filtra) y la inducción de quien mira.
  function plural3(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function tituloMaterial() {
    var n = deAmbito(vista_).length;
    return vista_ === 'interno'
      ? { titulo: plural3(n, 'video solo para el equipo', 'videos solo para el equipo'), sub: 'Cómo trabajamos por dentro (y, para Marketing, los reels de redes). Nada de esto se envía a clientes.' }
      : { titulo: plural3(n, 'video para enviar a clientes', 'videos para enviar a clientes'), sub: 'Ordenados por marca. Envía siempre el link de aquí: así el cliente ve la última versión.' };
  }
  function cambioMaterial() {
    var b = function (v, ico, txt) {
      return '<button type="button" role="tab" class="p4-cambio__op js-bb-ir' + (vista_ === v ? ' es-activo' : '') + '" aria-selected="' + (vista_ === v) + '" data-vista="' + v + '">' + U.ico(ico, 15) +
        '<span>' + txt + '</span><b>' + deAmbito(v).length + '</b></button>';
    };
    return '<div class="p4-cambio" role="tablist" aria-label="Qué material ver">' + b('clientes', 'megafono', 'Para clientes') + b('interno', 'candado', 'Material interno') + '</div>';
  }
  // Una fila de chips por pregunta: solo las opciones que existen aquí, con su número.
  function grupoChips(campo, etiqueta, todos, opciones, base, valor) {
    var ops = opciones.map(function (o) { return { v: o[0], t: o[1], n: base.filter(function (m) { return m[campo] === o[0]; }).length }; }).filter(function (o) { return o.n; });
    if (ops.length < 2) return '';
    var chip = function (v, t, n) {
      var activo = valor === v;
      return '<button type="button" class="bb-chipf js-bb-fc' + (activo ? ' es-activo' : '') + '" data-f="' + campo + '" data-v="' + U.esc(v) + '" aria-pressed="' + activo + '">' +
        U.esc(t) + (n !== null ? ' <b>' + n + '</b>' : '') + '</button>';
    };
    return '<div class="bb-chips" role="group" aria-label="' + U.esc(etiqueta) + '"><span class="bb-chips__etq">' + U.esc(etiqueta) + '</span>' +
      chip('', todos, null) + ops.map(function (o) { return chip(o.v, o.t, o.n); }).join('') + '</div>';
  }
  // Una línea en vez de cuatro tarjetas de números: cuántos hay, tu inducción y tus vistos.
  function resumenCorto(a, base, ind) {
    var cont = datos_.contador || {}, partes = [];
    if (a === 'clientes' && ind.total) {
      var faltan = ind.total - (ind.vistos || 0);
      partes.push('<span>Inducción <b>' + (ind.vistos || 0) + ' de ' + ind.total + '</b>' + (faltan ? ' · <button type="button" class="sx2-enlace js-bb-ir" data-vista="induccion">seguir</button>' : ' · completa') + '</span>');
    }
    if (a === 'clientes' && cont.total) partes.push('<span>Videos vistos <b>' + cont.confirmados + ' de ' + cont.total + '</b>' + (cont.nuevos ? ' · ' + cont.nuevos + (cont.nuevos === 1 ? ' nuevo' : ' nuevos') + ' para ti' : '') + '</span>');
    var wsp = base.filter(function (m) { return !!m.link_whatsapp; }).length;
    if (a === 'clientes' && wsp) partes.push('<span>' + U.ico('comentario', 13) + ' ' + wsp + ' con versión para WhatsApp</span>');
    if (a === 'interno') partes.push('<span>Nada de esto se envía a clientes.</span>');
    return partes.length ? '<p class="bb-resumen sx2-entra">' + partes.join('<i aria-hidden="true">·</i>') + '</p>' : '';
  }
  function vistaExplorar() {
    var a = ambito_;
    var todos = activos();
    if (!todos.length) {
      return U.card({ i: 1, cuerpo: U.vacio({ icono: 'libro', titulo: 'La biblioteca está vacía',
        texto: admin() ? 'Importa la planilla «Catalogo de videos oficiales.xlsx» para cargar todo el material de una vez.' : 'Marketing está cargando el material. Vuelve pronto.',
        accion: admin() ? U.boton({ texto: 'Ir al catálogo', icono: 'ajustes', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'catalogo' } }) : '' }) });
    }
    var ind = datos_.induccion || {};
    var base = deAmbito(a);
    // Los filtros solo ofrecen lo que existe en este lugar, con cuántos hay de cada uno.
    if (filtroMarca_ && !base.some(function (m) { return m.marca === filtroMarca_; })) filtroMarca_ = '';
    if (filtroUso_ && !base.some(function (m) { return m.uso === filtroUso_; })) filtroUso_ = '';
    if (filtroQuien_ && !base.some(function (m) { return m.para_quien === filtroQuien_; })) filtroQuien_ = '';
    return resumenCorto(a, base, ind) +
      '<div class="bb-filtros bb-filtros--3 sx2-entra">' +
        '<div class="bb-filtros__fila">' +
          '<label class="bb-buscar">' + U.ico('lupa', 16) + '<input type="search" id="bb-busca" class="js-bb-busca" placeholder="Busca un tema, un cliente o un código" value="' + U.esc(busca_) + '" /></label>' +
          '<span class="bb-filtros__n" id="bb-contador" aria-live="polite">' + contadorTexto() + '</span>' +
          '<button type="button" class="bb-filtros__x js-bb-limpiar" title="Limpiar filtros"' + (hayFiltros() ? '' : ' hidden') + '>' + U.ico('equis', 16) + '</button>' +
        '</div>' +
        grupoChips('marca', 'Marca', 'Todas', listaClasif('marcas'), base, filtroMarca_) +
        grupoChips('uso', 'Para qué sirve', 'Todo', listaClasif('usos'), base, filtroUso_) +
        grupoChips('para_quien', 'Para quién', 'Todos', listaClasif('para_quien'), base, filtroQuien_) +
      '</div>' +
      '<div id="bb-resultados" class="bb-resultados">' + resultadosHtml() + '</div>';
  }

  // Mi inducción por plataforma (2026-12-08): cada plataforma con su avance, lo obligatorio
  // primero y, debajo, las capacitaciones de esa plataforma que dan certificado.
  // U3 (17-12): el contador de videos también en Mi formación (todos los videos, no solo la inducción).
  function contadorInduccion() {
    var cont = datos_.contador || {};
    if (!cont.total) return '';
    return '<span class="bb-contind"><b>Tus videos:</b> ' + cont.confirmados + ' de ' + cont.total + ' confirmados · ' + (cont.pct || 0) + ' %' +
      (cont.nuevos ? ' · ' + cont.nuevos + (cont.nuevos === 1 ? ' nuevo' : ' nuevos') : '') +
      (cont.vistos_sin_confirmar ? ' · ' + cont.vistos_sin_confirmar + (cont.vistos_sin_confirmar === 1 ? ' espera' : ' esperan') + ' tu «Lo vi completo»' : '') +
      ' <button type="button" class="bb-enlace js-bb-ir" data-vista="clientes">ver Material</button></span>';
  }
  function vistaInduccion() {
    var ind = datos_.induccion || {};
    var todos = activos();
    var obl = todos.filter(function (m) { return m.obligatorio; });
    var conEval = todos.filter(function (m) { return m.evaluacion && !m.obligatorio; });
    if (!obl.length && !conEval.length) return U.card({ i: 1, cuerpo: U.vacio({ icono: 'medalla', titulo: 'Todavía no hay material obligatorio', texto: 'Cuando Marketing marque los videos de inducción, aparecerán aquí.' }) });
    var plataformas = (datos_.empresas || []).filter(function (e) { return obl.concat(conEval).some(function (m) { return m.empresa === e; }); });
    if (filtroInd_ && plataformas.indexOf(filtroInd_) === -1) filtroInd_ = '';
    var avanceDe = function (e) {
      var o = obl.filter(function (m) { return m.empresa === e; }), v = o.filter(function (m) { return m.visto; }).length;
      var ev = conEval.filter(function (m) { return m.empresa === e; }), ap = ev.filter(function (m) { return m.evaluacion.aprobada; }).length;
      return { o: o, v: v, ev: ev, ap: ap, pct: o.length ? Math.round(v * 100 / o.length) : (ev.length ? Math.round(ap * 100 / ev.length) : 0) };
    };
    var tiles = plataformas.map(function (e) {
      var a = avanceDe(e), listo = a.o.length ? a.v === a.o.length : a.ap === a.ev.length;
      return '<button type="button" class="bb-ptile bb-c--' + (COLOR_EMPRESA[e] || 'int') + (filtroInd_ === e ? ' activo' : '') + ' js-bb-ind" data-v="' + U.esc(e) + '" aria-pressed="' + (filtroInd_ === e) + '">' +
        '<span class="bb-ptile__nom">' + U.esc(NOMBRE_EMPRESA[e] || e) + '</span>' +
        '<span class="bb-ptile__num">' + (a.o.length ? a.v + '/' + a.o.length + ' vistos' : a.ap + '/' + a.ev.length + ' certificados') + (listo ? ' ' + U.ico('check', 14) : '') + '</span>' +
        '<span class="bb-ptile__barra"><i style="width:' + a.pct + '%"></i></span></button>';
    }).join('');
    var secciones = plataformas.filter(function (e) { return !filtroInd_ || e === filtroInd_; }).map(function (e) {
      var a = avanceDe(e);
      var orden = a.o.filter(function (m) { return !m.visto; }).concat(a.o.filter(function (m) { return m.visto; }));
      return '<section class="bb-plataforma bb-c--' + (COLOR_EMPRESA[e] || 'int') + ' sx2-entra">' +
        '<header class="bb-plataforma__cab"><span class="bb-plataforma__barra"></span><h2>' + U.esc(NOMBRE_EMPRESA[e] || e) + '</h2>' +
          '<span class="bb-plataforma__n">' + (a.o.length ? a.v + ' de ' + a.o.length + ' vistos' : '') + (a.ev.length ? (a.o.length ? ' · ' : '') + a.ap + ' de ' + a.ev.length + ' certificados' : '') + '</span>' +
          '<span class="bb-plataforma__prog">' + U.barra(a.pct, a.pct === 100 ? 'ok' : 'primario', true) + '</span></header>' +
        (orden.length ? '<div class="bb-seccion"><h3 class="bb-seccion__titulo">Inducción obligatoria<span>' + orden.length + '</span></h3><div class="bb-rejilla">' + orden.map(tarjeta).join('') + '</div></div>' : '') +
        (a.ev.length ? '<div class="bb-seccion"><h3 class="bb-seccion__titulo">Capacitaciones con certificado<span>' + a.ev.length + '</span></h3><div class="bb-rejilla">' + a.ev.map(tarjeta).join('') + '</div></div>' : '') +
        '</section>';
    }).join('');
    return '<section class="sx2-card bb-progreso sx2-entra" style="--i:1">' + U.anillo(ind.pct || 0, { tono: ind.completa ? 'ok' : 'primario' }) +
        '<div class="sx2-apilado" style="gap:6px"><h2 class="sx2-card__titulo" style="margin:0">' + (ind.completa ? '¡Completaste tu inducción!' : 'Llevas ' + (ind.vistos || 0) + ' de ' + (ind.total || 0) + ' videos obligatorios') + '</h2>' +
        '<span class="sx2-tenue">' + (ind.completa ? 'Tu jefatura ya recibió el aviso. Puedes volver a ver cualquier video cuando quieras.' :
          'Va por plataforma: elige una abajo y míralos en orden. Cuando lo hayas tenido abierto el 70 % de lo que dura, aprieta «Lo vi completo»: queda como constancia. Al terminar, se le avisa a tu jefatura.') + '</span>' +
        (conEval.length || obl.some(function (m) { return m.evaluacion; }) ? '<span class="sx2-tenue">Los que tienen evaluación te dan un certificado: ' +
          '<button type="button" class="bb-enlace js-bb-ir" data-vista="certificados">ver Mis capacitaciones</button>.</span>' : '') + contadorInduccion() + '</div></section>' +
      '<div class="bb-ptiles sx2-entra"><button type="button" class="bb-ptile bb-ptile--todas' + (!filtroInd_ ? ' activo' : '') + ' js-bb-ind" data-v="" aria-pressed="' + !filtroInd_ + '">' +
        '<span class="bb-ptile__nom">Todas las plataformas</span><span class="bb-ptile__num">' + (ind.vistos || 0) + '/' + (ind.total || 0) + ' vistos</span>' +
        '<span class="bb-ptile__barra"><i style="width:' + (ind.pct || 0) + '%"></i></span></button>' + tiles + '</div>' +
      secciones;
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
    return asistente() + reglas + '<h2 class="bb-subtitulo sx2-entra">Todos los momentos</h2><div class="bb-momentos">' + momentos + '</div>';
  }

  // --- Asistente «¿Qué le envío?» ---------------------------------------------------------
  function puntuar(m) {
    var r = resp_, txt = (m.publico || '') + ' ' + (m.enviar_a || '') + ' ' + (m.titulo || '') + ' ' + (m.cuando || '');
    var motivos = [], puntos = 0;
    if (!m.se_comparte || m.tipo === 'redes' || m.tipo === 'interno') return null;
    if (r.empresa && m.empresa !== r.empresa) return null;
    if (/exclusivo|solo precon/i.test((m.grupo || '') + ' ' + (m.publico || ''))) puntos -= 4; // lo exclusivo de un cliente no se sugiere
    var mo = MOMENTOS.filter(function (x) { return x.id === r.momento; })[0];
    var enMomento = mo && ((mo.codigos || []).indexOf(m.codigo) !== -1 || (mo.prefijos || []).some(function (p) { return m.codigo.indexOf(p) === 0; }));
    if (r.momento === 'reunion') enMomento = enMomento || MOMENTOS[2].codigos.indexOf(m.codigo) !== -1;
    if (r.momento === 'nuevo') enMomento = enMomento || m.tipo === 'capacitacion';
    if (r.momento) { if (enMomento) { puntos += 4; motivos.push('es para este momento'); } else puntos -= 2; }
    if (r.perfil) {
      if (PERFIL_RE[r.perfil].test(txt)) { puntos += 3; motivos.push('está pensado para ' + PREGUNTAS[1].ops.filter(function (o) { return o[0] === r.perfil; })[0][1].toLowerCase()); }
      else if (r.perfil !== 'mandante' && PERFIL_RE.mandante.test(m.publico || '') && !PERFIL_RE[r.perfil].test(txt)) puntos -= 3;
      // El público principal del video (campo «Para quién») manda: mandante y contratista no se cruzan.
      var pub = m.publico || '';
      if (r.perfil === 'contratista' && /mandante|gerencia de mandante/i.test(pub) && !/contratista/i.test(pub)) puntos -= 8;
      if (r.perfil === 'mandante' && /contratista/i.test(pub) && !/mandante/i.test(pub)) puntos -= 8;
    }
    if (r.rubro && r.rubro !== 'nose') {
      var del = RUBRO_RE[r.rubro].test(txt);
      var otroRubro = Object.keys(RUBRO_RE).some(function (k) { return k !== r.rubro && RUBRO_RE[k].test(m.titulo + ' ' + (m.publico || '')); });
      if (del) { puntos += 2; motivos.push('habla de su rubro'); } else if (otroRubro) puntos -= 8; // de otro rubro: no se sugiere
    }
    if (m.envios_equipo) { puntos += Math.min(2, m.envios_equipo / 5); if (m.envios_equipo >= 3) motivos.push('el equipo lo envía seguido'); }
    if (m.reciente) puntos += 0.5;
    return { m: m, puntos: puntos, motivos: motivos };
  }
  function asistente() {
    var completas = PREGUNTAS.every(function (p) { return resp_[p.id]; });
    var preguntas = PREGUNTAS.map(function (p, i) {
      var activa = i === 0 || resp_[PREGUNTAS[i - 1].id];
      return '<div class="bb-paso' + (activa ? '' : ' bb-paso--espera') + '"><span class="bb-paso__n">' + (i + 1) + '</span><div class="sx2-apilado" style="gap:6px;min-width:0">' +
        '<strong>' + U.esc(p.texto) + '</strong><div class="sx2-chips">' + p.ops.map(function (o) {
          return U.chip({ texto: o[1], activo: resp_[p.id] === o[0], clase: 'js-bb-resp', datos: { p: p.id, v: o[0] } });
        }).join('') + '</div></div></div>';
    }).join('');
    var resultado = '';
    if (completas) {
      var lista = activos().map(puntuar).filter(function (x) { return x && x.puntos > 0; }).sort(function (a, b) { return b.puntos - a.puntos; }).slice(0, 3);
      resultado = lista.length ? '<div class="bb-sugerencias">' + lista.map(function (x, i) {
        var m = x.m;
        return '<article class="bb-sug sx2-entra" style="--i:' + (i + 1) + '" data-bb="' + U.esc(m.material_id) + '">' +
          (i === 0 ? '<span class="bb-sug__mejor">' + U.ico('estrella', 12) + ' Mejor opción</span>' : '') +
          '<div class="sx2-flex" style="gap:6px;flex-wrap:wrap">' + chipEmpresa(m) + '<span class="bb-mono sx2-tenue">' + U.esc(m.codigo) + '</span>' + (m.duracion ? '<span class="sx2-tenue">' + U.esc(m.duracion) + '</span>' : '') + '</div>' +
          '<h3>' + U.esc(m.titulo) + '</h3>' +
          (x.motivos.length ? '<p class="bb-sug__por"><strong>Por qué:</strong> ' + U.esc(x.motivos.join(', ')) + '.</p>' : '') +
          (m.no_enviar ? '<p class="bb-sug__ojo">' + U.ico('alerta', 12) + ' ' + U.esc(m.no_enviar) + '</p>' : '') +
          '<div class="sx2-flex" style="gap:6px;flex-wrap:wrap;margin-top:auto">' + U.boton({ texto: 'Ver y enviar', icono: 'ojo', sm: true, variante: 'primario', clase: 'js-bb-ver' }) +
            U.boton({ texto: 'WhatsApp', icono: 'comentario', sm: true, clase: 'js-bb-wsp' }) + '</div></article>';
      }).join('') + '</div>'
        : '<p class="sx2-tenue" style="margin:0">No hay un video que calce con esas respuestas. Prueba con «No sé» en el rubro o pídelo a Marketing.</p>';
    }
    return '<section class="sx2-card bb-asistente sx2-entra" style="--i:1"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">' + U.ico('bombilla', 16) + ' ¿Qué le envío a este cliente?</h2>' +
      (Object.keys(resp_).length ? U.boton({ texto: 'Empezar de nuevo', icono: 'tendencia', sm: true, variante: 'fantasma', clase: 'js-bb-resp-limpiar' }) : '') + '</div>' +
      '<div class="bb-pasos">' + preguntas + '</div>' + resultado + '</section>';
  }

  // --- Mis envíos -------------------------------------------------------------------------
  function vistaEnvios() {
    if (!misEnvios_) return U.esqueleto('tabla', 6);
    if (misEnvios_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: misEnvios_.error }) });
    var todos = misEnvios_.envios || [];
    if (!todos.length) return U.card({ i: 1, cuerpo: U.vacio({ icono: 'comentario', titulo: 'Todavía no has compartido material', texto: 'Cuando envíes un video por WhatsApp, correo o link, quedará aquí para que hagas seguimiento.', accion: U.boton({ texto: '¿Qué le envío?', icono: 'bombilla', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'queenvio' } }) }) });
    var q = buscaEnvios_.trim().toLowerCase();
    var lista = todos.filter(function (e) { return !q || (e.destinatario + ' ' + e.titulo + ' ' + e.codigo).toLowerCase().indexOf(q) !== -1; });
    var hace7 = Date.now() - 7 * 86400000;
    var CANAL = { whatsapp: 'WhatsApp', correo: 'Correo', link: 'Link copiado', link_whatsapp: 'Link WhatsApp' };
    var fecha = function (iso) { return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }); };
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'comentario', tono: 'primario', etiqueta: 'Envíos', valor: misEnvios_.total, unidad: 'en total' }) +
        U.kpi({ i: 1, icono: 'empresa', tono: 'neutro', etiqueta: 'Clientes', valor: misEnvios_.clientes, unidad: 'distintos' }) +
        U.kpi({ i: 2, icono: 'calendario', tono: 'ok', etiqueta: 'Esta semana', valor: todos.filter(function (e) { return Date.parse(e.fecha) >= hace7; }).length, unidad: 'envíos' }) +
      '</div>' +
      '<label class="bb-buscar sx2-entra">' + U.ico('lupa', 16) + '<input type="search" id="bb-busca-envios" class="js-bb-busca-envios" placeholder="Buscar por cliente o video…" value="' + U.esc(buscaEnvios_) + '" /></label>' +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra"><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Fecha</th><th>A quién</th><th>Material</th><th>Canal</th><th></th></tr></thead><tbody>' +
      lista.map(function (e) {
        return '<tr' + (e.vigente ? ' data-bb="' + U.esc(e.material_id) + '" data-destino="' + U.esc(e.destinatario) + '"' : '') + '><td class="bb-mono">' + fecha(e.fecha) + '</td>' +
          '<td>' + (e.destinatario ? '<strong>' + U.esc(e.destinatario) + '</strong>' : '<span class="sx2-tenue">Sin indicar</span>') + '</td>' +
          '<td>' + chipEmpresa(e) + ' <span class="bb-mono">' + U.esc(e.codigo) + '</span> ' + U.esc(e.titulo) + '</td><td>' + U.esc(CANAL[e.canal] || e.canal) + '</td>' +
          '<td>' + (e.vigente ? U.boton({ texto: 'Reenviar', icono: 'derivar', sm: true, variante: 'fantasma', clase: 'js-bb-reenviar' }) : '<span class="sx2-tenue">Retirado</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  // --- ¿Quién ve qué? (quien administra) -------------------------------------------------------
  function nombreArea(clave) { var a = ((permisos_ && permisos_.areas) || []).filter(function (x) { return x.clave === clave; })[0]; return a ? a.nombre : clave; }
  function nombrePersona(correo) { var p = ((permisos_ && permisos_.personas) || []).filter(function (x) { return x.correos.indexOf(correo) !== -1; })[0]; return p ? p.nombre : correo; }
  function quienLoVe(m) {
    if (m.modo === 'todos') return U.badge('Todo el personal', 'ok');
    var partes = m.areas.map(nombreArea).concat(m.personas.map(nombrePersona));
    if (!partes.length) return U.badge('Solo administración', 'neutro') + (m.por_defecto ? ' <span class="sx2-tenue" style="font-size:.75rem">(por ser interno)</span>' : '');
    return U.badge('Solo algunos', 'alerta') + ' <span class="bb-perm-quien">' + U.esc(partes.join(', ')) + '</span>';
  }
  function vistaPermisos() {
    if (!permisos_) return U.esqueleto('tabla', 6);
    if (permisos_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: permisos_.error }) });
    var mats = permisos_.materiales || [];
    var restringidos = mats.filter(function (m) { return m.modo === 'restringido'; }).length;
    var cab = '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'libro', tono: 'ok', etiqueta: 'Para todo el personal', valor: mats.length - restringidos, unidad: 'materiales' }) +
        U.kpi({ i: 1, icono: 'candado', tono: restringidos ? 'alerta' : 'neutro', etiqueta: 'Restringidos', valor: restringidos, unidad: 'solo algunos o administración' }) +
        U.kpi({ i: 2, icono: 'equipo', tono: 'primario', etiqueta: 'Personas', valor: (permisos_.personas || []).length, unidad: 'cuentas activas' }) +
      '</div>' +
      '<div class="sx2-entra">' + U.segmento([{ id: 'video', texto: 'Por video', icono: 'libro' }, { id: 'persona', texto: 'Por persona', icono: 'persona' }], modoPerm_, 'js-bb-perm-modo') + '</div>' +
      '<p class="sx2-tenue bb-perm-nota sx2-entra">' + U.ico('info', 14) + ' Esto decide qué aparece en SIGSO. Quien ya tenga un link de Drive guardado lo puede seguir abriendo: para lo más sensible, conviene además dejar su carpeta de Drive privada.</p>';
    return cab + (modoPerm_ === 'persona' ? permisosPorPersona() : permisosPorVideo());
  }
  function permisosPorVideo() {
    var mats = (permisos_.materiales || []).filter(function (m) { return !permEmpresa_ || m.empresa === permEmpresa_; });
    var empresas = []; (permisos_.materiales || []).forEach(function (m) { if (empresas.indexOf(m.empresa) === -1) empresas.push(m.empresa); });
    var todosMarcados = mats.length && mats.every(function (m) { return permSel_.indexOf(m.material_id) !== -1; });
    return '<div class="sx2-chips sx2-entra">' + U.chip({ texto: 'Todas', activo: !permEmpresa_, clase: 'js-bb-perm-emp', datos: { v: '' } }) +
        empresas.map(function (e) { return U.chip({ texto: e, activo: permEmpresa_ === e, clase: 'js-bb-perm-emp', datos: { v: e } }); }).join('') + '</div>' +
      (permSel_.length ? '<div class="bb-perm-lote sx2-entra"><strong>' + permSel_.length + ' seleccionados</strong>' +
        U.boton({ texto: 'Cambiar quién los ve', icono: 'candado', sm: true, variante: 'primario', clase: 'js-bb-perm-lote' }) +
        U.boton({ texto: 'Quitar selección', sm: true, variante: 'fantasma', clase: 'js-bb-perm-limpiar' }) + '</div>' : '') +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra"><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr>' +
        '<th><input type="checkbox" class="js-bb-perm-todos" aria-label="Seleccionar todos"' + (todosMarcados ? ' checked' : '') + ' /></th><th>Código</th><th>Material</th><th>Quién lo ve</th><th></th></tr></thead><tbody>' +
      mats.map(function (m) {
        return '<tr data-perm="' + U.esc(m.material_id) + '"><td><input type="checkbox" class="js-bb-perm-sel" aria-label="Seleccionar ' + U.esc(m.codigo) + '"' + (permSel_.indexOf(m.material_id) !== -1 ? ' checked' : '') + ' /></td>' +
          '<td class="bb-mono">' + U.esc(m.codigo) + '</td><td>' + chipEmpresa(m) + ' ' + U.esc(m.titulo) + '</td><td>' + quienLoVe(m) + '</td>' +
          '<td>' + U.boton({ texto: 'Cambiar', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-bb-perm-editar' }) + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }
  function permisosPorPersona() {
    var personas = permisos_.personas || [];
    var p = personas.filter(function (x) { return x.email === permPersona_; })[0];
    var selector = '<label class="sx2-campo bb-perm-persona sx2-entra"><span class="sx2-campo__et">Persona</span><select class="sx2-input js-bb-perm-persona" id="bb-perm-persona"><option value="">Elige a una persona…</option>' +
      personas.map(function (x) { return '<option value="' + U.esc(x.email) + '"' + (x.email === permPersona_ ? ' selected' : '') + '>' + U.esc(x.nombre + (x.cargo ? ' — ' + x.cargo : '')) + '</option>'; }).join('') + '</select></label>';
    if (!p) return selector + U.card({ cuerpo: U.vacio({ icono: 'persona', titulo: 'Elige a una persona', texto: 'Verás todo el material que puede ver y podrás darle o quitarle lo restringido, como lo interno.' }) });
    if (p.administra) return selector + U.card({ cuerpo: U.vacio({ icono: 'escudo', titulo: p.nombre + ' administra la Biblioteca', texto: 'Ve todo el material siempre, incluido lo interno y lo retirado.' }) });
    var grupos = {};
    (permisos_.materiales || []).forEach(function (m) { (grupos[m.empresa] = grupos[m.empresa] || []).push(m); });
    var puede = function (m) {
      if (m.modo === 'todos') return { ve: true, por: 'todos' };
      if (m.personas.some(function (c) { return p.correos.indexOf(c) !== -1; })) return { ve: true, por: 'persona' };
      var area = m.areas.filter(function (a) { return p.areas.indexOf(a) !== -1; })[0];
      return area ? { ve: true, por: 'area', area: area } : { ve: false };
    };
    var cuenta = (permisos_.materiales || []).filter(function (m) { return puede(m).ve; }).length;
    return selector + '<p class="bb-perm-resumen sx2-entra"><strong>' + U.esc(p.nombre) + '</strong> ve <strong>' + cuenta + '</strong> de ' + (permisos_.materiales || []).length + ' materiales' +
        (p.areas.length ? ' · áreas: ' + U.esc(p.areas.map(nombreArea).join(', ')) : '') + '.</p>' +
      Object.keys(grupos).map(function (e) {
        return '<section class="sx2-card sx2-entra"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">' + chipEmpresa({ empresa: e }) + '</h2></div><ul class="bb-perm-lista">' + grupos[e].map(function (m) {
          var x = puede(m);
          var fijo = x.por === 'todos' || x.por === 'area';
          var nota = x.por === 'todos' ? 'Para todo el personal' : x.por === 'area' ? 'Por su área (' + nombreArea(x.area) + ')' : x.ve ? 'Asignado a esta persona' : 'No lo ve';
          return '<li class="bb-perm-item' + (x.ve ? '' : ' bb-perm-item--no') + '" data-perm="' + U.esc(m.material_id) + '"><label>' +
            '<input type="checkbox" class="js-bb-perm-dar"' + (x.ve ? ' checked' : '') + (fijo ? ' disabled' : '') + ' /> <span class="bb-mono">' + U.esc(m.codigo) + '</span> ' + U.esc(m.titulo) + '</label>' +
            '<span class="sx2-tenue">' + U.esc(nota) + '</span></li>';
        }).join('') + '</ul></section>';
      }).join('') +
      '<p class="sx2-tenue" style="font-size:.8125rem">Lo que es «para todo el personal» se cambia en la vista Por video. Lo que ve por su área, en las áreas del video.</p>';
  }
  function editarAcceso(ids) {
    var mats = (permisos_.materiales || []).filter(function (m) { return ids.indexOf(m.material_id) !== -1; });
    if (!mats.length) return;
    var base = mats.length === 1 ? mats[0] : { modo: 'restringido', personas: [], areas: [] };
    var personas = permisos_.personas || [];
    U.formulario({
      titulo: mats.length === 1 ? '¿Quién ve ' + mats[0].codigo + '?' : '¿Quién ve estos ' + mats.length + ' materiales?',
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(mats.map(function (m) { return m.codigo; }).join(', ')) + '</span>',
      ancho: true,
      campos: '<fieldset class="bb-perm-modo"><legend class="sx2-campo__et">Quién lo ve</legend>' +
          '<label><input type="radio" name="modo" value="todos"' + (base.modo === 'todos' ? ' checked' : '') + ' /> <strong>Todo el personal</strong></label>' +
          '<label><input type="radio" name="modo" value="restringido"' + (base.modo !== 'todos' ? ' checked' : '') + ' /> <strong>Solo administración y quienes elija abajo</strong></label></fieldset>' +
        '<div class="bb-perm-detalle"><p class="sx2-campo__et">Áreas</p><div class="bb-perm-checks">' + (permisos_.areas || []).map(function (a) {
          return '<label><input type="checkbox" name="area" value="' + U.esc(a.clave) + '"' + (base.areas.indexOf(a.clave) !== -1 ? ' checked' : '') + ' /> ' + U.esc(a.nombre) + '</label>';
        }).join('') + '</div>' +
        '<p class="sx2-campo__et">Personas</p><input type="search" class="sx2-input js-bb-perm-filtro" id="bb-perm-filtro" placeholder="Buscar persona…" />' +
        '<div class="bb-perm-checks bb-perm-checks--personas">' + personas.filter(function (p) { return !p.administra; }).map(function (p) {
          var marcada = base.personas.some(function (c) { return p.correos.indexOf(c) !== -1; });
          return '<label data-nombre="' + U.esc((p.nombre + ' ' + p.cargo).toLowerCase()) + '"><input type="checkbox" name="persona" value="' + U.esc(p.email) + '"' + (marcada ? ' checked' : '') + ' /> ' + U.esc(p.nombre) +
            (p.cargo ? ' <span class="sx2-tenue">' + U.esc(p.cargo) + '</span>' : '') + '</label>';
        }).join('') + '</div></div>',
      boton: 'Guardar',
      aviso: 'Permisos guardados.',
      alMontar: function (form) {
        var detalle = form.querySelector('.bb-perm-detalle');
        var sync = function () { detalle.hidden = form.querySelector('input[name=modo]:checked').value === 'todos'; };
        form.addEventListener('change', sync); sync();
        form.querySelector('.js-bb-perm-filtro').addEventListener('input', function (ev) {
          var q = ev.target.value.trim().toLowerCase();
          form.querySelectorAll('.bb-perm-checks--personas label').forEach(function (l) { l.hidden = q && l.getAttribute('data-nombre').indexOf(q) === -1; });
        });
      },
      enviar: function (datos, form) {
        return api('guardarAccesoBiblioteca', {
          material_ids: ids, modo: form.querySelector('input[name=modo]:checked').value,
          areas: [].map.call(form.querySelectorAll('input[name=area]:checked'), function (i) { return i.value; }),
          personas: [].map.call(form.querySelectorAll('input[name=persona]:checked'), function (i) { return i.value; })
        });
      },
      listo: function () { permSel_ = []; cargar(true); }
    });
  }

  // --- Varios a la vez --------------------------------------------------------------------
  function elegidos() { return sel_.map(porId).filter(Boolean); }
  function barraSeleccion() {
    var l = elegidos();
    if (!l.length) return '';
    return '<div class="bb-seleccion" role="region" aria-label="Material seleccionado"><strong>' + l.length + (l.length === 1 ? ' seleccionado' : ' seleccionados') + '</strong>' +
      '<span class="bb-seleccion__lista">' + l.map(function (m) { return U.esc(m.codigo); }).join(' · ') + '</span>' +
      U.boton({ texto: 'WhatsApp', icono: 'comentario', sm: true, variante: 'primario', clase: 'js-bb-sel-wsp' }) +
      U.boton({ texto: 'Correo', icono: 'correo', sm: true, clase: 'js-bb-sel-correo' }) +
      U.boton({ texto: 'Copiar', icono: 'copiar', sm: true, clase: 'js-bb-sel-copiar' }) +
      U.boton({ soloIcono: true, icono: 'equis', titulo: 'Quitar selección', sm: true, variante: 'fantasma', clase: 'js-bb-sel-limpiar' }) + '</div>';
  }
  function mensajeVarios(l, canal) {
    return 'Hola, le comparto este material:\n' + l.map(function (m) { return '• ' + m.titulo + (m.duracion ? ' (' + m.duracion + ')' : '') + ': ' + linkPara(m, canal); }).join('\n');
  }
  function enviarVarios(canal) {
    var l = elegidos();
    if (!l.length) return;
    var destino = '';
    if (canal === 'whatsapp') window.open('https://wa.me/?text=' + encodeURIComponent(mensajeVarios(l, 'whatsapp')), '_blank', 'noopener');
    else if (canal === 'correo') abrirCorreo('Material para usted', mensajeVarios(l, 'link'));
    else { copiar(mensajeVarios(l, 'link')).then(function () { aviso('Mensaje con ' + l.length + ' links copiado.'); }, function () { aviso('No se pudo copiar.', 'error'); }); }
    l.forEach(function (m) { registrar(m, canal === 'copiar' ? 'link' : canal, destino); });
    sel_ = [];
    pintar(true);
  }
  function abrirCorreo(asunto, cuerpo) {
    window.location.href = 'mailto:?subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent(cuerpo);
  }

  function vistaCatalogo() {
    var mats = datos_.materiales || [];
    var fila = function (m) {
      var est = ESTADO[m.estado] || ESTADO.VIGENTE;
      return '<tr data-bb="' + U.esc(m.material_id) + '"><td class="bb-mono">' + U.esc(m.codigo) + '</td><td>' + chipEmpresa(m) + '</td>' +
        '<td><strong>' + U.esc(m.titulo) + '</strong><div class="sx2-tenue" style="font-size:.75rem">' + U.esc(m.publico || '') + '</div></td>' +
        '<td>' + U.esc(m.tipo_nombre || '') + '</td><td class="bb-mono">' + U.esc(m.duracion || '') + '</td><td class="bb-mono">v' + (m.version || 1) + (m.version_fecha ? ' · ' + U.esc(m.version_fecha) : '') + '</td><td>' + U.badge(est[0], est[1]) + '</td>' +
        '<td>' + (m.link ? U.badge('Con link', 'ok', true) : U.badge('Sin link', 'alerta', true)) + '</td><td>' + (m.obligatorio ? U.badge('Sí', 'info') : '<span class="sx2-tenue">No</span>') + '</td>' +
        '<td>' + U.boton({ soloIcono: true, icono: 'editar', titulo: 'Editar', sm: true, variante: 'fantasma', clase: 'js-bb-editar' }) + '</td></tr>';
    };
    return '<section class="sx2-card sx2-entra" style="--i:1"><p style="margin:0">Para cargar o actualizar todo de una vez, usa <strong>Importar planilla</strong> con «Catalogo de videos oficiales.xlsx» (Drive de soporte@rld.cl › Videos oficiales). ' +
      'Se actualiza por código: lo que ya existe se corrige y lo nuevo se agrega. Lo que marques como obligatorio a mano se respeta.</p></section>' +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:2"><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Código</th><th>Empresa</th><th>Material</th><th>Tipo</th><th>Dur.</th><th>Versión</th><th>Estado</th><th>Link</th><th>Inducción</th><th></th></tr></thead><tbody>' +
      (mats.length ? mats.map(fila).join('') : '<tr><td colspan="10" class="sx2-tenue">Sin material todavía.</td></tr>') + '</tbody></table></div></section>' +
      tarjetaApi();
  }

  // --- Acceso por API (2026-12-07) -------------------------------------------------------
  // Otro sistema interno lee los videos compartibles con una clave (backend/logica/bibliotecaApi.js).
  // La clave completa se ve una sola vez, al crearla; en SIGSO queda solo su huella.
  var clavesApi_ = null, claveNueva_ = null;
  function tarjetaApi() {
    if (!datos_.puede_api) return '';
    if (!clavesApi_) {
      api('getClavesApiBiblioteca', {}).then(function (r) { clavesApi_ = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.' }; if (vista_ === 'catalogo') pintar(true); });
      clavesApi_ = { cargando: true };
    }
    var fecha = function (iso) { return iso ? new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; };
    var lista = (clavesApi_.claves || []);
    var nueva = claveNueva_ ? '<div class="bb-api-nueva"><strong>Clave «' + U.esc(claveNueva_.nombre) + '» creada.</strong> Cópiala ahora y entrégasela al desarrollador: <u>no se vuelve a mostrar</u>.' +
      '<div class="bb-api-clave"><code>' + U.esc(claveNueva_.clave) + '</code>' + U.boton({ texto: 'Copiar', icono: 'enlace', sm: true, clase: 'js-bb-api-copiar' }) + '</div></div>' : '';
    return '<section class="sx2-card sx2-entra" style="--i:3"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">Acceso por API (otros sistemas)</h2>' +
      U.boton({ texto: 'Crear clave', icono: 'mas', variante: 'fantasma', sm: true, clase: 'js-bb-api-crear' }) + '</div>' +
      '<p class="sx2-tenue" style="margin:0 0 10px">Otro sistema puede leer los videos vigentes y con link en ' +
      '<code>' + U.esc((clavesApi_.base) || 'https://api.ctrly.cl/v1/biblioteca/videos') + '</code>, con la cabecera <code>Authorization: Bearer &lt;clave&gt;</code>. ' +
      'Cada clave recibe <strong>solo el material para clientes</strong> o <strong>también el interno</strong> (para plataformas internas del grupo). Lo restringido a ciertas personas o áreas no sale nunca. Revoca una clave si ya no se usa o si se filtró.</p>' +
      nueva +
      (clavesApi_.cargando ? U.esqueleto('tabla', 2) : clavesApi_.error ? '<p class="sx2-tenue">' + U.esc(clavesApi_.error) + '</p>' :
        lista.length ? '<div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Nombre</th><th>Clave</th><th>Recibe</th><th>Creada</th><th>Último uso</th><th>Estado</th><th></th></tr></thead><tbody>' +
          lista.map(function (c) {
            return '<tr data-clave="' + U.esc(c.clave_id) + '"><td><strong>' + U.esc(c.nombre) + '</strong><div class="sx2-tenue" style="font-size:.75rem">' + U.esc(c.creada_por || '') + '</div></td>' +
              '<td class="bb-mono">' + U.esc(c.prefijo) + '…</td>' +
              '<td>' + (c.incluye_interno ? U.badge('Clientes + interno', 'info') : U.badge('Solo clientes', 'neutro')) +
                (c.activa ? '<div>' + U.boton({ texto: c.incluye_interno ? 'Quitar lo interno' : 'Incluir lo interno', sm: true, variante: 'fantasma', clase: 'js-bb-api-alcance', datos: { interno: c.incluye_interno ? '0' : '1' } }) + '</div>' : '') + '</td>' +
              '<td class="bb-mono">' + fecha(c.creada_en) + '</td><td class="bb-mono">' + fecha(c.ultimo_uso) + '</td>' +
              '<td>' + (c.activa ? U.badge('Activa', 'ok') : U.badge('Revocada', 'neutro')) + '</td>' +
              '<td>' + (c.activa ? U.boton({ texto: 'Revocar', sm: true, variante: 'fantasma', clase: 'js-bb-api-revocar' }) : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<p class="sx2-tenue" style="margin:0">Todavía no hay claves.</p>') +
      '</section>';
  }
  function crearClaveApi() {
    U.formulario({
      titulo: 'Nueva clave de API',
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">Para que otro sistema lea los videos de la Biblioteca.</span>',
      campos: U.campo('¿Quién la usará?', '<input class="sx2-input" id="bb-api-nombre" name="nombre" required maxlength="80" placeholder="Ej.: Plataforma de capacitación (desarrollador)" />') +
        '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-size:.875rem;cursor:pointer"><input type="checkbox" name="incluye_interno" value="true" style="margin-top:3px" />' +
        '<span><strong>Incluir también el material interno</strong><br><span class="sx2-tenue">Solo si es una plataforma interna del grupo (por ejemplo, la intranet de RLD). Nunca para algo que vean clientes.</span></span></label>',
      boton: 'Crear clave',
      aviso: function () { return 'Clave creada: cópiala ahora.'; },
      enviar: function (d) { return api('crearClaveApiBiblioteca', d); },
      listo: function (r) { claveNueva_ = r && r.data; clavesApi_ = null; pintar(true); }
    });
  }
  function alcanceClaveApi(id, interno) {
    var c = ((clavesApi_ && clavesApi_.claves) || []).filter(function (x) { return x.clave_id === id; })[0];
    if (!c) return;
    U.confirmar({
      titulo: (interno ? 'Incluir el material interno en «' : 'Quitar el material interno de «') + c.nombre + '»',
      texto: interno ? 'El sistema que usa esta clave recibirá también los videos internos. Hazlo solo si es una plataforma interna del grupo, que no ven clientes.'
        : 'El sistema que usa esta clave dejará de recibir los videos internos y los verá en «no_disponibles».',
      boton: interno ? 'Incluir lo interno' : 'Quitar lo interno', peligro: !!interno
    }).then(function (si) {
      if (!si) return;
      api('alcanceClaveApiBiblioteca', { clave_id: id, incluye_interno: !!interno }).then(function (r) {
        if (r && r.ok) { aviso(interno ? 'La clave ahora recibe también lo interno.' : 'La clave ya no recibe lo interno.'); clavesApi_ = null; pintar(true); }
        else aviso((r && r.message) || 'No se pudo cambiar.', 'error');
      });
    });
  }
  function revocarClaveApi(id) {
    var c = ((clavesApi_ && clavesApi_.claves) || []).filter(function (x) { return x.clave_id === id; })[0];
    if (!c) return;
    U.confirmar({ titulo: 'Revocar «' + c.nombre + '»', texto: 'El sistema que la usa dejará de recibir los videos de inmediato. No se puede deshacer: habría que crear otra clave.', boton: 'Revocar', peligro: true }).then(function (si) {
      if (!si) return;
      api('revocarClaveApiBiblioteca', { clave_id: id }).then(function (r) {
        if (r && r.ok) { aviso('Clave revocada.'); if (claveNueva_ && claveNueva_.clave_id === id) claveNueva_ = null; clavesApi_ = null; pintar(true); }
        else aviso((r && r.message) || 'No se pudo revocar.', 'error');
      });
    });
  }

  // --- U2 (17-12): filtro de aprobación ----------------------------------------------------
  // «Por revisar»: cada video nuevo o versión nueva con sus revisores, comentarios con el
  // minuto, aprobar u observar. «Revisión de videos» (Configuración): quiénes revisan.
  var rev_ = null, revisores_ = null, revEdit_ = null, revVideo_ = {};
  // Configuración › Clasificación (fase 1, 20-12): lo que trae el servidor y lo editado sin guardar.
  var clas_ = null, clasEdit_ = {}, clasFiltro_ = 'todas', clasGuardando_ = false;
  function valorClas(f, k) { var e = clasEdit_[f.material_id]; return e && e[k] !== undefined ? e[k] : f[k]; }
  function cambiosClas() {
    return (clas_ && clas_.filas || []).filter(function (f) {
      var e = clasEdit_[f.material_id];
      return e && ['marca', 'uso', 'para_quien', 'rubro'].some(function (k) { return e[k] !== undefined && e[k] !== f[k]; });
    });
  }
  function vistaClasificacion() {
    if (!clas_) return U.esqueleto('tabla', 6);
    if (clas_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar la clasificación', texto: clas_.error }) });
    var L = clas_.listas || {};
    var opciones = function (lista, actual, vacio) {
      return (vacio ? '<option value=""' + (!actual ? ' selected' : '') + '>' + U.esc(vacio) + '</option>' : '') +
        (lista || []).map(function (o) { return '<option value="' + U.esc(o[0]) + '"' + (o[0] === actual ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>'; }).join('');
    };
    var filas = (clas_.filas || []).filter(function (f) {
      return clasFiltro_ === 'sinrevisar' ? !f.revisada : clasFiltro_ === 'sinquien' ? !valorClas(f, 'para_quien') : true;
    });
    var nCambios = cambiosClas().length, sinRevisar = (clas_.filas || []).filter(function (f) { return !f.revisada; }).length;
    var sel = function (f, k, lista, vacio) {
      var v = valorClas(f, k), cambiado = v !== f[k];
      return '<select class="js-bb-clas' + (cambiado ? ' es-cambiado' : '') + (!v && k === 'para_quien' ? ' es-vacio' : '') + '" data-id="' + U.esc(f.material_id) + '" data-k="' + k + '" aria-label="' + U.esc(k + ' de ' + f.codigo) + '">' + opciones(lista, v, vacio) + '</select>';
    };
    var tabla = filas.length ? '<div class="bb-clas__wrap"><table class="bb-clas"><thead><tr><th scope="col">Video</th><th scope="col">Marca</th><th scope="col">Para qué sirve</th><th scope="col">Para quién</th><th scope="col">Rubro</th><th scope="col">Estado</th></tr></thead><tbody>' +
      filas.map(function (f) {
        return '<tr><td class="bb-clas__tit"><span class="bb-mono">' + U.esc(f.codigo) + '</span> ' + U.esc(f.titulo) +
            (f.publico ? '<small>Hoy dice: «' + U.esc(f.publico) + '»</small>' : '') + '</td>' +
          '<td>' + sel(f, 'marca', L.marcas) + '</td><td>' + sel(f, 'uso', L.usos) + '</td>' +
          '<td>' + sel(f, 'para_quien', L.para_quien, 'Sin definir') + '</td><td>' + sel(f, 'rubro', L.rubros, 'Todos los rubros') + '</td>' +
          '<td>' + (f.revisada ? U.badge('Revisada', 'ok') : U.badge('Propuesta', 'alerta')) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      : U.vacio({ icono: 'check', titulo: 'Nada que mostrar', texto: 'Ningún video calza con este filtro.' });
    var filtro = function (v, t) { return '<button type="button" class="bb-chipf js-bb-clasf' + (clasFiltro_ === v ? ' es-activo' : '') + '" data-v="' + v + '" aria-pressed="' + (clasFiltro_ === v) + '">' + U.esc(t) + '</button>'; };
    return U.card({ i: 0, titulo: (clas_.revisadas || 0) + ' de ' + (clas_.total || 0) + ' videos revisados',
      sub: 'La propuesta sale de lo que ya tenía cada video (empresa, tipo y el «para quién» escrito a mano). Cambia lo que no calce y guarda.' +
        (clas_.sin_para_quien ? ' ' + clas_.sin_para_quien + (clas_.sin_para_quien === 1 ? ' video queda' : ' videos quedan') + ' sin «para quién».' : ''),
      cuerpo: '<div class="bb-clas__barra"><div class="bb-chips">' + filtro('todas', 'Todos') + filtro('sinrevisar', 'Sin revisar (' + sinRevisar + ')') + filtro('sinquien', 'Sin «para quién»') + '</div>' +
        '<div class="sx2-flex" style="gap:8px;flex-wrap:wrap">' +
          (sinRevisar ? U.boton({ texto: 'Confirmar las ' + sinRevisar + ' sin revisar', icono: 'tareas', clase: 'js-bb-clas-todas', deshabilitado: clasGuardando_ }) : '') +
          U.boton({ texto: nCambios ? 'Guardar ' + nCambios + (nCambios === 1 ? ' cambio' : ' cambios') : 'Sin cambios', icono: 'check', variante: 'primario', clase: 'js-bb-clas-guardar', deshabilitado: !nCambios || clasGuardando_ }) +
        '</div></div>' + tabla });
  }
  function guardarClas(items, texto) {
    if (!items.length || clasGuardando_) return;
    clasGuardando_ = true; pintar(true);
    api('guardarClasificacionBiblioteca', { items: items }).then(function (r) {
      clasGuardando_ = false;
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); pintar(true); return; }
      aviso(texto(r.data.guardados));
      return Promise.all([api('getClasificacionBiblioteca', {}), api('getBiblioteca', {})]).then(function (rr) {
        guardarExtra('clasificacion', rr[0]);
        if (rr[1] && rr[1].ok) { datos_ = rr[1].data; datosEn_ = Date.now(); }
        pintar(true);
      });
    });
  }
  function itemClas(f) { return { material_id: f.material_id, marca: valorClas(f, 'marca'), uso: valorClas(f, 'uso'), para_quien: valorClas(f, 'para_quien'), rubro: valorClas(f, 'rubro') }; }
  var EST_REV = { EN_REVISION: ['En revisión', 'alerta'], OBSERVADO: ['Observado: falta corregir', 'critico'], APROBADO: ['Publicado', 'ok'], DESCARTADO: ['Descartado', 'neutro'] };
  var NOTA_REV = { COMENTARIO: 'comentó', APROBADO: 'aprobó', OBSERVADO: 'observó', REENVIADO: 'lo corrigió y lo reenvió', APROBADO_ADM: 'aprobó en lugar de ' };
  function fechaHoraRev(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  function diaRev(dia) {
    var p = String(dia || '').split('-');
    return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' }) : '';
  }
  function tarjetaRev(r, i) {
    var est = EST_REV[r.estado] || EST_REV.EN_REVISION;
    var abierta = r.estado === 'EN_REVISION' || r.estado === 'OBSERVADO';
    var id = U.esc(r.revision_id);
    var meta = 'Lo subió ' + r.subido_por + ' · ' + (r.estado === 'EN_REVISION' ? 'revisar a más tardar el ' + diaRev(r.plazo)
      : r.estado === 'OBSERVADO' ? 'esperando que lo corrijan' : r.estado === 'APROBADO' ? 'publicado el ' + fechaHoraRev(r.cerrado_en) : 'descartado el ' + fechaHoraRev(r.cerrado_en));
    var quienes = (r.revisores || []).map(function (x) {
      var txt = x.estado === 'APROBADO' ? (x.por_adm ? 'aprobado por ' + x.quien : 'aprobó') : x.estado === 'OBSERVADO' ? 'observó' : 'falta';
      return '<li class="bb-rev__quien bb-rev__quien--' + x.estado.toLowerCase() + '">' +
        U.ico(x.estado === 'APROBADO' ? 'check' : x.estado === 'OBSERVADO' ? 'alerta' : 'reloj', 13) +
        '<span class="bb-rev__nombre">' + U.esc(x.nombre) + '</span><span class="bb-rev__dice">' + U.esc(txt) + '</span>' +
        (r.puedo.aprobar_en_lugar && x.estado === 'PENDIENTE' ? U.boton({ texto: 'Aprobar en su lugar', sm: true, variante: 'fantasma', clase: 'js-bb-rev-lugar', datos: { email: x.email, nombre: x.nombre } }) : '') +
      '</li>';
    }).join('');
    var notas = (r.notas || []).length ? '<ol class="bb-rev__notas">' + r.notas.map(function (n) {
      return '<li class="bb-rev__nota bb-rev__nota--' + String(n.tipo).toLowerCase() + '"><div class="bb-rev__nota-cab"><strong>' + U.esc(n.persona) + '</strong> ' +
        U.esc((NOTA_REV[n.tipo] || '') + (n.tipo === 'APROBADO_ADM' ? n.en_lugar_de : '')) +
        (n.minuto ? '<span class="bb-rev__min" title="Minuto del video">' + U.ico('reloj', 11) + ' ' + U.esc(n.minuto) + '</span>' : '') +
        '<span class="sx2-tenue"> · ' + U.esc(fechaHoraRev(n.fecha)) + (r.ronda > 1 ? ' · ronda ' + n.ronda : '') + '</span></div>' +
        (n.texto ? '<p>' + U.esc(n.texto) + '</p>' : '') + '</li>';
    }).join('') + '</ol>' : '';
    var yaRevisan = (r.revisores || []).map(function (x) { return x.email; });
    var personas = (rev_.personas || []).filter(function (p) { return yaRevisan.indexOf(p.email) === -1; });
    var form = abierta ? '<div class="bb-rev__form">' +
        '<div class="bb-rev__campos"><label class="bb-rev__minuto"><span>Minuto</span><input class="sx2-input js-bb-rev-minuto" placeholder="0:45" maxlength="8" inputmode="numeric" /></label>' +
        '<label class="bb-rev__texto"><span>' + (r.puedo.decidir ? 'Comentario (obligatorio para observar)' : 'Comentario') + '</span><textarea class="sx2-input js-bb-rev-texto" rows="2" placeholder="' +
          (r.puedo.decidir ? 'Ej.: en 0:45 dice RLD y es GDE' : r.puedo.reenviar ? 'Ej.: corregido el logo del minuto 0:45' : 'Escribe aquí') + '"></textarea></label></div>' +
        '<div class="bb-rev__acciones">' +
          U.boton({ texto: 'Comentar', sm: true, variante: 'fantasma', clase: 'js-bb-rev-comentar' }) +
          (r.puedo.decidir ? U.boton({ texto: 'Observar', icono: 'alerta', sm: true, variante: 'secundario', clase: 'js-bb-rev-observar' }) +
            U.boton({ texto: 'Aprobar', icono: 'check', sm: true, variante: 'primario', clase: 'js-bb-rev-aprobar' }) : '') +
          (r.puedo.reenviar ? U.boton({ texto: 'Reenviar corregido', icono: 'subir', sm: true, variante: 'primario', clase: 'js-bb-rev-reenviar' }) : '') +
        '</div></div>' : '';
    var adminRev = abierta && (r.puedo.sumar || r.puedo.descartar) ? '<div class="bb-rev__admin">' +
        (r.puedo.sumar && personas.length ? '<select class="sx2-input js-bb-rev-persona" aria-label="Sumar un revisor a este video"><option value="">Sumar un revisor a este video…</option>' +
          personas.map(function (p) { return '<option value="' + U.esc(p.email) + '">' + U.esc(p.nombre + (p.cargo ? ' · ' + p.cargo : '')) + '</option>'; }).join('') + '</select>' +
          U.boton({ texto: 'Sumar', sm: true, variante: 'fantasma', clase: 'js-bb-rev-sumar' }) : '') +
        '<span style="flex:1"></span>' +
        (r.puedo.descartar ? U.boton({ texto: r.tipo === 'VERSION' ? 'Descartar esta versión' : 'Descartar el video', icono: 'basura', sm: true, variante: 'fantasma', clase: 'js-bb-rev-descartar' }) : '') +
      '</div>' : '';
    return '<article class="sx2-card bb-rev sx2-entra' + (r.puedo.decidir ? ' bb-rev--mia' : '') + '" style="--i:' + Math.min((i || 0) + 2, 9) + '" data-rev="' + id + '">' +
      '<div class="bb-rev__cab"><div class="bb-tarjeta__chips">' +
        '<span class="bb-marca bb-marca--' + (COLOR_EMPRESA[r.empresa] || 'int') + '">' + U.esc(r.empresa || 'Interno') + '</span>' +
        '<span class="bb-chip">' + U.esc(r.codigo) + '</span>' +
        '<span class="bb-chip' + (r.tipo === 'VERSION' ? ' bb-chip--ver' : '') + '">' + (r.tipo === 'VERSION' ? 'Versión ' + U.esc(r.version_numero) : 'Video nuevo') + '</span>' +
        U.badge(est[0], est[1]) + (r.vencida ? U.badge('Plazo cumplido', 'critico') : '') + (r.ronda > 1 && abierta ? '<span class="bb-chip">Ronda ' + r.ronda + '</span>' : '') +
      '</div>' +
      '<h3 class="bb-rev__titulo">' + U.esc(r.titulo) + (r.duracion ? ' <span class="sx2-tenue">· ' + U.esc(r.duracion) + '</span>' : '') + '</h3>' +
      '<p class="bb-rev__meta">' + U.esc(meta) + '</p></div>' +
      (r.version && r.version.cambios ? '<p class="bb-rev__cambio"><strong>Qué cambió:</strong> ' + U.esc(r.version.cambios) + (r.link_nuevo ? '' : ' <span class="sx2-tenue">(mismo archivo de Drive)</span>') + '</p>' : '') +
      '<div class="bb-rev__ver">' +
        (r.vista_previa ? U.boton({ texto: revVideo_[r.revision_id] ? 'Ocultar el video' : 'Ver el video aquí', icono: 'ojo', sm: true, variante: 'secundario', clase: 'js-bb-rev-video' }) : '<span class="sx2-tenue">Sin link de Drive todavía.</span>') +
        (r.link ? '<a class="sx2-boton sx2-boton--fantasma sx2-boton--sm" href="' + U.esc(r.link) + '" target="_blank" rel="noopener">' + U.ico('enlace', 14) + 'Abrir en Drive</a>' : '') +
      '</div>' +
      (revVideo_[r.revision_id] && r.vista_previa ? '<div class="bb-rev__video"><iframe src="' + U.esc(r.vista_previa) + '" allow="autoplay; fullscreen" allowfullscreen title="' + U.esc(r.titulo) + '"></iframe></div>' : '') +
      '<div class="bb-rev__bloque"><h4>Revisores</h4><ul class="bb-rev__quienes">' + quienes + '</ul></div>' +
      (notas ? '<div class="bb-rev__bloque"><h4>Lo que se dijo</h4>' + notas + '</div>' : '') +
      form + adminRev +
    '</article>';
  }
  function vistaPorRevisar() {
    if (!rev_) return U.esqueleto('tabla', 4);
    if (rev_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar lo que está por revisar', texto: rev_.error }) });
    var l = rev_.revisiones || [];
    var abierta = function (r) { return r.estado === 'EN_REVISION' || r.estado === 'OBSERVADO'; };
    var mias = l.filter(function (r) { return r.puedo.decidir; });
    var corregir = l.filter(function (r) { return r.estado === 'OBSERVADO' && r.puedo.reenviar; });
    var otras = l.filter(function (r) { return abierta(r) && mias.indexOf(r) === -1 && corregir.indexOf(r) === -1; });
    var cerradas = l.filter(function (r) { return !abierta(r); });
    var nota = !rev_.activa ? U.card({ i: 1, cuerpo: '<p class="bb-rev__intro">' + U.ico('info', 15) + ' <span>Todavía no hay revisores: los videos nuevos se publican directo, como antes.' +
        (admin() ? ' Elige quiénes revisan en Configuración › Revisión de videos.' : '') + '</span>' +
        (admin() ? U.boton({ texto: 'Elegir revisores', icono: 'ajustes', sm: true, variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'revisores' } }) : '') + '</p>' }) : '';
    var grupo = function (titulo, sub, lista, base) {
      return lista.length ? '<section class="bb-rev__grupo"><h2 class="bb-rev__grupo-tit">' + U.esc(titulo) + ' <span class="sx2-tenue">' + lista.length + '</span></h2>' +
        (sub ? '<p class="bb-rev__grupo-sub">' + U.esc(sub) + '</p>' : '') + lista.map(function (r, i) { return tarjetaRev(r, base + i); }).join('') + '</section>' : '';
    };
    var vacio = !l.length ? U.card({ i: 2, cuerpo: U.vacio({ icono: 'check', titulo: 'Nada por revisar', texto: 'Cuando se suba un video nuevo o una versión nueva, aparece aquí hasta que lo aprueben todos los revisores.' }) }) : '';
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'ojo', tono: mias.length ? 'alerta' : 'ok', etiqueta: 'Te toca revisar', valor: mias.length, unidad: mias.length === 1 ? 'video' : 'videos' }) +
        U.kpi({ i: 1, icono: 'reloj', tono: 'primario', etiqueta: 'En revisión', valor: l.filter(function (r) { return r.estado === 'EN_REVISION'; }).length, unidad: 'esperando aprobación' }) +
        U.kpi({ i: 2, icono: 'alerta', tono: l.some(function (r) { return r.estado === 'OBSERVADO'; }) ? 'critico' : 'neutro', etiqueta: 'Observados', valor: l.filter(function (r) { return r.estado === 'OBSERVADO'; }).length, unidad: 'por corregir' }) +
        U.kpi({ i: 3, icono: 'check', tono: 'ok', etiqueta: 'Publicados', valor: cerradas.filter(function (r) { return r.estado === 'APROBADO'; }).length, unidad: 'últimos 30 días' }) +
      '</div>' + nota + vacio +
      grupo('Te toca revisar', 'Míralo completo, comenta con el minuto si algo no está bien, y apruébalo u obsérvalo. Deben aprobar todos.', mias, 0) +
      grupo('Para corregir', 'Te observaron estos videos. Corrígelos en Drive (el link puede seguir igual) y reenvíalos: vuelven a revisión.', corregir, mias.length) +
      grupo('En curso', 'Esperando la decisión de otros revisores o la corrección de quien lo subió.', otras, mias.length + corregir.length) +
      grupo('Terminadas', 'Lo publicado o descartado en los últimos 30 días, con su registro.', cerradas, mias.length + corregir.length + otras.length);
  }
  function recargarRevision(texto) {
    if (texto) aviso(texto);
    Promise.all([api('getRevisionesBiblioteca', {}), api('getBiblioteca', {})]).then(function (r) {
      var antes = veRevision() + '|' + pendRevision();
      if (r[1] && r[1].ok) { datos_ = r[1].data; datosEn_ = Date.now(); }
      guardarExtra('porrevisar', r[0]);
      if (antes !== veRevision() + '|' + pendRevision()) registrarArbol();
      pintar(true);
    });
  }
  function clicRevision(ev, id) {
    var r = (rev_ && rev_.revisiones || []).filter(function (x) { return x.revision_id === id; })[0];
    if (!r) return false;
    var caja = ev.target.closest('.bb-rev');
    var leer = function () {
      return { texto: (caja.querySelector('.js-bb-rev-texto') || {}).value || '', minuto: (caja.querySelector('.js-bb-rev-minuto') || {}).value || '' };
    };
    var hacer = function (accion, datos, ok, boton) {
      if (boton) boton.disabled = true;
      api(accion, Object.assign({ revision_id: id }, datos)).then(function (res) {
        if (boton) boton.disabled = false;
        if (!res || !res.ok) { aviso((res && res.message) || 'No se pudo guardar.', 'error'); return; }
        recargarRevision(typeof ok === 'function' ? ok(res.data || {}) : ok);
      });
    };
    var b;
    if ((b = ev.target.closest('.js-bb-rev-video'))) { revVideo_[id] = !revVideo_[id]; pintar(true); return true; }
    if ((b = ev.target.closest('.js-bb-rev-comentar'))) {
      var c = leer();
      if (!c.texto.trim()) { aviso('Escribe el comentario.', 'error'); return true; }
      hacer('comentarRevisionBiblioteca', c, 'Comentario guardado.', b);
      return true;
    }
    if ((b = ev.target.closest('.js-bb-rev-observar'))) {
      var o = leer();
      if (!o.texto.trim()) { aviso('Cuenta qué hay que corregir (y en qué minuto, si aplica).', 'error'); var t = caja.querySelector('.js-bb-rev-texto'); if (t) t.focus(); return true; }
      hacer('decidirRevisionBiblioteca', Object.assign({ decision: 'OBSERVAR' }, o), 'Observado: se le avisó a ' + r.subido_por + ' para que lo corrija.', b);
      return true;
    }
    if ((b = ev.target.closest('.js-bb-rev-aprobar'))) {
      hacer('decidirRevisionBiblioteca', Object.assign({ decision: 'APROBAR' }, leer()), function (d) {
        return d.estado === 'APROBADO' ? 'Aprobado por todos: ya está publicado y se avisó al equipo.' : 'Aprobado. Falta' + (d.faltan === 1 ? ' 1 revisor.' : 'n ' + d.faltan + ' revisores.');
      }, b);
      return true;
    }
    if ((b = ev.target.closest('.js-bb-rev-lugar'))) {
      var nombre = b.getAttribute('data-nombre'), email = b.getAttribute('data-email');
      U.confirmar({ titulo: '¿Aprobar en lugar de ' + nombre + '?', texto: 'Queda escrito que lo aprobaste tú en su lugar. Úsalo si no alcanza a revisarlo a tiempo.', boton: 'Aprobar en su lugar' }).then(function (si) {
        if (si) hacer('decidirRevisionBiblioteca', { decision: 'APROBAR', en_lugar_de: email }, function (d) { return d.estado === 'APROBADO' ? 'Aprobado: ya está publicado.' : 'Aprobado en lugar de ' + nombre + '.'; });
      });
      return true;
    }
    if ((b = ev.target.closest('.js-bb-rev-reenviar'))) {
      var nota = leer().texto;
      U.formulario({
        titulo: 'Reenviar corregido', subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(r.codigo + ' · ' + r.titulo) + '</span>',
        campos: U.campo('¿Qué corregiste?', '<textarea class="sx2-input" name="texto" rows="3" placeholder="Ej.: cambié el logo del minuto 0:45">' + U.esc(nota) + '</textarea>') +
          U.campo('Link nuevo (opcional)', '<input class="sx2-input" name="link" placeholder="https://drive.google.com/file/d/…/view" />', 'Solo si lo subiste como otro archivo. Si lo reemplazaste en el mismo archivo de Drive, déjalo vacío.'),
        boton: 'Reenviar a revisión',
        aviso: 'Reenviado: los revisores lo revisan de nuevo.',
        enviar: function (datos) { return api('reenviarRevisionBiblioteca', Object.assign({ revision_id: id }, datos)); },
        listo: function () { recargarRevision(); }
      });
      return true;
    }
    if ((b = ev.target.closest('.js-bb-rev-sumar'))) {
      var sel = caja.querySelector('.js-bb-rev-persona');
      if (!sel || !sel.value) { aviso('Elige a quién sumar.', 'error'); return true; }
      hacer('sumarRevisorBiblioteca', { email: sel.value }, 'Revisor sumado: le llegó el aviso.', b);
      return true;
    }
    if ((b = ev.target.closest('.js-bb-rev-descartar'))) {
      U.confirmar({ titulo: r.tipo === 'VERSION' ? '¿Descartar la versión ' + r.version_numero + '?' : '¿Descartar «' + r.titulo + '»?', peligro: true,
        texto: r.tipo === 'VERSION' ? 'La versión no se aplica: el video sigue como está. El registro de la revisión queda.' : 'El video queda retirado y no se publica. El registro de la revisión queda.',
        boton: 'Descartar' }).then(function (si) { if (si) hacer('descartarRevisionBiblioteca', {}, 'Descartado.'); });
      return true;
    }
    return false;
  }

  // Configuración › Revisión de videos (solo quien administra).
  function filasRevEdit() {
    if (!revEdit_) revEdit_ = (revisores_ && revisores_.revisores || []).map(function (r) { return { email: r.email, nombre: r.nombre, empresa: r.empresa || '' }; });
    return revEdit_;
  }
  function vistaRevisores() {
    if (!revisores_) return U.esqueleto('tabla', 4);
    if (revisores_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar la configuración', texto: revisores_.error }) });
    var filas = filasRevEdit();
    var cambiado = JSON.stringify(filas.map(function (f) { return f.email + '|' + f.empresa; }).sort()) !==
      JSON.stringify((revisores_.revisores || []).map(function (f) { return f.email + '|' + (f.empresa || ''); }).sort());
    var empresas = revisores_.empresas || [];
    var opcEmp = function (actual) { return '<option value=""' + (!actual ? ' selected' : '') + '>Todos los videos</option>' + empresas.map(function (e) { return '<option value="' + U.esc(e) + '"' + (e === actual ? ' selected' : '') + '>Solo ' + U.esc(e) + '</option>'; }).join(''); };
    var tabla = filas.length ? '<div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Persona</th><th>Revisa</th><th></th></tr></thead><tbody>' +
      filas.map(function (f, i) {
        return '<tr><td><strong>' + U.esc(f.nombre) + '</strong><span class="sx2-tenue" style="display:block;font-size:.75rem">' + U.esc(f.email) + '</span></td>' +
          '<td><select class="sx2-input js-bb-revcfg-emp" data-i="' + i + '" aria-label="Qué videos revisa ' + U.esc(f.nombre) + '">' + opcEmp(f.empresa) + '</select></td>' +
          '<td style="text-align:right">' + U.boton({ soloIcono: true, icono: 'basura', sm: true, variante: 'fantasma', titulo: 'Quitar a ' + f.nombre, clase: 'js-bb-revcfg-quitar', datos: { i: i } }) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      : '<div style="padding:8px 18px">' + U.vacio({ icono: 'equipo', titulo: 'Sin revisores', texto: 'Mientras no haya nadie aquí, los videos nuevos se publican directo, sin revisión.' }) + '</div>';
    var personas = (revisores_.personas || []);
    return U.card({ i: 0, clase: 'bb-revcfg', titulo: 'Quiénes revisan', sub: 'Al subir un video nuevo o una versión nueva, les llega un aviso y lo tienen en Mi trabajo.', sinRelleno: true,
        cuerpo: tabla +
          '<div class="bb-revcfg__agregar"><select class="sx2-input js-bb-revcfg-persona" aria-label="Persona"><option value="">Agregar a una persona…</option>' +
            personas.map(function (p) { return '<option value="' + U.esc(p.email) + '">' + U.esc(p.nombre + (p.cargo ? ' · ' + p.cargo : '')) + '</option>'; }).join('') + '</select>' +
            '<select class="sx2-input js-bb-revcfg-empnueva" aria-label="Qué videos revisa">' + opcEmp('') + '</select>' +
            U.boton({ texto: 'Agregar', icono: 'nueva', sm: true, clase: 'js-bb-revcfg-agregar' }) + '</div>' +
          '<div class="bb-revcfg__pie">' + (cambiado ? '<span class="sx2-tenue">Hay cambios sin guardar.</span>' : '') +
            '<span style="flex:1"></span>' + (cambiado ? U.boton({ texto: 'Descartar cambios', sm: true, variante: 'fantasma', clase: 'js-bb-revcfg-deshacer' }) : '') +
            U.boton({ texto: 'Guardar', icono: 'check', variante: 'primario', clase: 'js-bb-revcfg-guardar', deshabilitado: !cambiado }) + '</div>' }) +
      U.card({ i: 1, titulo: 'Cómo funciona', cuerpo: '<ol class="bb-revcfg__pasos">' +
        '<li><strong>Se sube.</strong> Quien administra la Biblioteca agrega el video o registra una versión nueva. Queda «En revisión»: lo ven solo los revisores y quien administra.</li>' +
        '<li><strong>Revisan.</strong> Cada revisor lo mira y comenta con el minuto del video. Tiene ' + (revisores_.plazo_dias || 2) + ' días hábiles; después, SIGSO le recuerda cada día.</li>' +
        '<li><strong>Deciden.</strong> Deben aprobar todos. Una observación lo devuelve a quien lo subió, que lo corrige y lo reenvía; entonces todos vuelven a aprobar.</li>' +
        '<li><strong>Se publica.</strong> Con todas las aprobaciones queda para todos, se avisa al equipo y entra al contador de cada persona. Una versión nueva reemplaza a la anterior recién al aprobarse.</li>' +
        '<li><strong>Si alguien no alcanza.</strong> Un administrador puede aprobar en su lugar, y queda escrito quién lo hizo. Quien sube un video no lo revisa.</li>' +
        '</ol><p class="sx2-tenue" style="margin:10px 0 0;font-size:.8125rem">Los videos que ya estaban publicados no pasan por revisión.</p>' });
  }
  function clicRevisores(ev) {
    var b;
    if (vista_ !== 'revisores' || !revisores_) return false;
    var filas = filasRevEdit();
    if ((b = ev.target.closest('.js-bb-revcfg-agregar'))) {
      var raiz = document.getElementById('biblioteca-v2');
      var email = raiz.querySelector('.js-bb-revcfg-persona').value, emp = raiz.querySelector('.js-bb-revcfg-empnueva').value;
      if (!email) { aviso('Elige a una persona.', 'error'); return true; }
      if (filas.some(function (f) { return f.email === email && f.empresa === emp; })) { aviso('Esa persona ya está con esa opción.', 'error'); return true; }
      var p = (revisores_.personas || []).filter(function (x) { return x.email === email; })[0] || { nombre: email };
      filas.push({ email: email, nombre: p.nombre, empresa: emp });
      pintar(true);
      return true;
    }
    if ((b = ev.target.closest('.js-bb-revcfg-quitar'))) { filas.splice(Number(b.getAttribute('data-i')), 1); pintar(true); return true; }
    if (ev.target.closest('.js-bb-revcfg-deshacer')) { revEdit_ = null; pintar(true); return true; }
    if ((b = ev.target.closest('.js-bb-revcfg-guardar'))) {
      b.disabled = true;
      api('guardarRevisoresBiblioteca', { revisores: filas.map(function (f) { return { email: f.email, empresa: f.empresa }; }) }).then(function (r) {
        if (!r || !r.ok) { b.disabled = false; aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
        aviso(r.data.total ? 'Listo: desde ahora los videos nuevos los revisan ' + r.data.total + (r.data.total === 1 ? ' persona.' : ' personas.') : 'Listo: sin revisores, los videos se publican directo.');
        Promise.all([api('getRevisoresBiblioteca', {}), api('getBiblioteca', {})]).then(function (x) {
          if (x[1] && x[1].ok) { datos_ = x[1].data; datosEn_ = Date.now(); }
          guardarExtra('revisores', x[0]);
          rev_ = null;
          registrarArbol();
          pintar(true);
        });
      });
      return true;
    }
    return false;
  }
  // El selector de empresa de una fila cambia lo que revisa esa persona (sin guardar todavía).
  document.addEventListener('change', function (ev) {
    var s = ev.target.closest && ev.target.closest('.js-bb-revcfg-emp');
    if (!s || !revEdit_) return;
    var f = revEdit_[Number(s.getAttribute('data-i'))];
    if (f) { f.empresa = s.value; pintar(true); }
  });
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
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:4"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">Inducción y videos por persona</h2><span class="sx2-card__sub">Cuenta lo confirmado con «Lo vi completo» o con su evaluación</span></div><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Persona</th><th>Cargo</th><th>Obligatorios</th><th style="width:22%">Avance</th><th>Videos vistos</th><th>Por confirmar</th><th>Última vista</th></tr></thead><tbody>' +
        (a.personas || []).map(function (p) {
          return '<tr><td><strong>' + U.esc(p.nombre) + '</strong></td><td class="sx2-tenue">' + U.esc(p.cargo || '') + '</td><td class="bb-mono">' + p.vistos_obligatorios + '/' + p.total_obligatorios + '</td>' +
            '<td>' + U.barra(p.pct, p.pct === 100 ? 'ok' : (p.pct ? 'primario' : 'alerta')) + '</td>' +
            '<td class="bb-mono" title="Confirmados con «Lo vi completo» o con su evaluación">' + (p.confirmados || 0) + '/' + (p.total_videos || 0) + '</td>' +
            '<td class="sx2-tenue" title="Vistos: los tuvo abiertos el tiempo suficiente pero no apretó «Lo vi completo». Abiertos: solo abrió la ficha.">' +
              ([p.vistos_sin_confirmar ? p.vistos_sin_confirmar + (p.vistos_sin_confirmar === 1 ? ' visto' : ' vistos') : '', p.solo_abiertos ? p.solo_abiertos + (p.solo_abiertos === 1 ? ' abierto' : ' abiertos') : ''].filter(Boolean).join(' · ') || '—') + '</td>' +
            '<td class="bb-mono">' + fecha(p.ultima_vista) + '</td></tr>';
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

  // --- Evaluaciones y certificados (2026-12-08) -------------------------------------------------
  // El servidor guarda las respuestas correctas y corrige; aquí solo se muestran las preguntas.
  function descargarPdf(base64, nombre) {
    var bin = atob(base64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    var a = document.createElement('a'); a.href = url; a.download = nombre || 'certificado.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function bajarCertificado(id, boton) {
    if (boton) boton.disabled = true;
    aviso('Generando tu certificado…', 'info');
    api('descargarCertificadoBiblioteca', { certificado_id: id }).then(function (r) {
      if (boton) boton.disabled = false;
      if (r && r.ok && r.data && r.data.pdf_base64) descargarPdf(r.data.pdf_base64, r.data.filename);
      else aviso((r && r.message) || 'No se pudo generar el certificado.', 'error');
    });
  }
  // Bloque dentro del panel del video: estado de la evaluación y qué hacer.
  function bloqueEvaluacion(m) {
    var e = m.evaluacion;
    if (!e) return '';
    if (e.aprobada && e.certificado) {
      return '<section class="bb-bloque bb-eval bb-eval--ok"><h3>' + U.ico('medalla', 14) + ' Capacitación aprobada</h3>' +
        '<p>Aprobaste la evaluación con <strong>' + e.certificado.pct + ' %</strong>. Tu certificado tiene el folio <strong>' + U.esc(e.certificado.folio) + '</strong>.</p>' +
        '<div class="sx2-flex" style="gap:8px;flex-wrap:wrap">' + U.boton({ texto: 'Descargar certificado', icono: 'descargar', variante: 'primario', sm: true, clase: 'js-bb-d-cert' }) +
        U.boton({ texto: 'Rendir de nuevo', icono: 'tendencia', variante: 'fantasma', sm: true, clase: 'js-bb-d-eval' }) + '</div></section>';
    }
    return '<section class="bb-bloque bb-eval"><h3>' + U.ico('escudo', 14) + ' Evaluación y certificado</h3>' +
      '<p>Después de ver el video, responde ' + e.preguntas + ' preguntas. Con ' + e.nota_minima + ' % o más obtienes tu certificado de capacitación' +
      (e.intentos ? ' <span class="sx2-tenue">(tu mejor intento: ' + e.mejor_pct + ' %)</span>' : '') + '.</p>' +
      U.boton({ texto: 'Rendir evaluación', icono: 'check', variante: 'primario', sm: true, clase: 'js-bb-d-eval' }) + '</section>';
  }
  function rendir(m) {
    var d = U.drawer({ titulo: 'Evaluación · ' + m.titulo, subtitulo: '<span class="sx2-tenue">' + U.esc(m.codigo) + '</span>', cuerpo: U.esqueleto('tabla', 4) });
    d.el.classList.add('sx2-drawer--ancho');
    api('getEvaluacionBiblioteca', { material_id: m.material_id }).then(function (r) {
      if (!r || !r.ok) { d.cuerpo(U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir la evaluación', texto: (r && r.message) || 'Inténtalo de nuevo.' })); return; }
      var ev = r.data;
      if (!ev.visto) {
        d.cuerpo(U.vacio({ icono: 'ojo', titulo: 'Primero mira el video', texto: 'La evaluación se habilita después de abrir el video en la Biblioteca.',
          accion: U.boton({ texto: 'Ver el video', icono: 'ojo', variante: 'primario', clase: 'js-bb-eval-ver' }) }));
        d.el.addEventListener('click', function (e2) { if (e2.target.closest('.js-bb-eval-ver')) { d.cerrar(true); ver(m); } });
        return;
      }
      d.cuerpo('<p class="bb-eval__intro">' + ev.preguntas.length + ' preguntas de alternativas. Necesitas ' + ev.nota_minima + ' % para aprobar y obtener tu certificado.</p>' +
        '<form class="bb-eval__form">' + ev.preguntas.map(function (p, i) {
          return '<fieldset class="bb-eval__preg"><legend><span class="bb-eval__n">' + (i + 1) + '</span>' + U.esc(p.texto) + '</legend>' +
            p.opciones.map(function (o, j) {
              return '<label class="bb-eval__op"><input type="radio" name="p' + p.id + '" value="' + j + '" /><span>' + U.esc(o) + '</span></label>';
            }).join('') + '</fieldset>';
        }).join('') + '</form>' +
        '<div class="bb-eval__acciones">' + U.boton({ texto: 'Entregar respuestas', icono: 'check', variante: 'primario', clase: 'js-bb-eval-enviar' }) + '</div>');
      d.el.addEventListener('click', function (e2) {
        if (e2.target.closest('.js-bb-eval-ver')) { d.cerrar(true); ver(m); return; }
        var bc = e2.target.closest('.js-bb-eval-cert');
        if (bc) { bajarCertificado(bc.getAttribute('data-id'), bc); return; }
        var b = e2.target.closest('.js-bb-eval-enviar');
        if (!b) return;
        var resp = {}, faltan = 0;
        ev.preguntas.forEach(function (p) {
          var x = d.el.querySelector('input[name="p' + p.id + '"]:checked');
          if (x) resp[p.id] = Number(x.value); else faltan++;
        });
        if (faltan) { aviso('Te faltan ' + faltan + (faltan === 1 ? ' pregunta' : ' preguntas') + ' por responder.', 'error'); return; }
        b.disabled = true;
        api('responderEvaluacionBiblioteca', { material_id: m.material_id, respuestas: resp }).then(function (res) {
          if (!res || !res.ok) { b.disabled = false; aviso((res && res.message) || 'No se pudo entregar.', 'error'); return; }
          var x = res.data;
          if (x.aprobado) {
            m.evaluacion = Object.assign({}, m.evaluacion || {}, { aprobada: true, certificado: x.certificado, mejor_pct: x.pct });
            extraEn_.certificados = 0; misCerts_ = null;
            d.cuerpo('<div class="bb-eval__resultado bb-eval__resultado--ok">' + U.ico('medalla', 40) + '<h3>¡Aprobaste!</h3>' +
              '<p class="bb-eval__nota">' + x.pct + ' %</p><p>' + x.correctas + ' de ' + x.total + ' respuestas correctas.</p>' +
              '<p class="sx2-tenue">Tu certificado tiene el folio <strong>' + U.esc(x.certificado.folio) + '</strong> y el código de verificación <strong>' + U.esc(x.certificado.codigo_verificacion) + '</strong>.</p>' +
              U.boton({ texto: 'Descargar certificado', icono: 'descargar', variante: 'primario', clase: 'js-bb-eval-cert', datos: { id: x.certificado.certificado_id } }) + '</div>');
          } else {
            var malas = x.detalle.filter(function (q) { return !q.ok; }).map(function (q) { return q.id + 1; });
            d.cuerpo('<div class="bb-eval__resultado">' + U.ico('alerta', 40) + '<h3>Todavía no</h3>' +
              '<p class="bb-eval__nota">' + x.pct + ' %</p><p>' + x.correctas + ' de ' + x.total + ' correctas; necesitas ' + x.nota_minima + ' %.</p>' +
              '<p class="sx2-tenue">Revisa en el video lo de ' + (malas.length === 1 ? 'la pregunta ' : 'las preguntas ') + malas.join(', ') + ' y vuelve a intentarlo en 2 minutos.</p>' +
              U.boton({ texto: 'Volver a ver el video', icono: 'ojo', variante: 'primario', clase: 'js-bb-eval-ver' }) + '</div>');
          }
          if (vista_ === 'certificados' || vista_ === 'clientes' || vista_ === 'interno') cargar(true);
        });
      });
    });
  }
  function vistaCertificados() {
    if (!misCerts_) return U.esqueleto('tabla', 4);
    if (misCerts_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: misCerts_.error }) });
    var c = misCerts_.certificados || [], p = misCerts_.pendientes || [];
    var fecha = function (iso) { return iso ? new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }) : ''; };
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'medalla', tono: 'ok', etiqueta: 'Certificados', valor: c.length, unidad: 'de ' + (misCerts_.total_evaluaciones || 0) + ' capacitaciones' }) +
        U.kpi({ i: 1, icono: 'reloj', tono: p.length ? 'alerta' : 'ok', etiqueta: 'Por rendir', valor: p.length, unidad: p.length === 1 ? 'evaluación' : 'evaluaciones' }) +
      '</div>' +
      (p.length ? '<section class="sx2-card sx2-entra" style="--i:2"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">Por rendir</h2></div><ul class="bb-certs">' + p.map(function (x) {
        return '<li class="bb-cert" data-codigo="' + U.esc(x.codigo) + '"><span class="bb-cert__ico bb-cert__ico--pend">' + U.ico('escudo', 18) + '</span>' +
          '<div class="bb-cert__txt"><strong>' + U.esc(x.titulo) + '</strong><span class="sx2-tenue">' + U.esc(x.codigo) + (x.visto ? ' · video visto' : ' · primero mira el video') + '</span></div>' +
          (x.visto ? U.boton({ texto: 'Rendir evaluación', icono: 'check', variante: 'primario', sm: true, clase: 'js-bb-rendir' })
            : U.boton({ texto: 'Ver el video', icono: 'ojo', sm: true, clase: 'js-bb-vercod' })) + '</li>';
      }).join('') + '</ul></section>' : '') +
      '<section class="sx2-card sx2-entra" style="--i:3"><div class="sx2-card__cab"><h2 class="sx2-card__titulo">Mis certificados</h2></div>' +
      (c.length ? '<ul class="bb-certs">' + c.map(function (x) {
        return '<li class="bb-cert"><span class="bb-cert__ico">' + U.ico('medalla', 18) + '</span>' +
          '<div class="bb-cert__txt"><strong>' + U.esc(x.titulo) + '</strong><span class="sx2-tenue">Folio ' + U.esc(x.folio) + ' · ' + x.pct + ' % · ' + fecha(x.fecha) + ' · código ' + U.esc(x.codigo_verificacion) + '</span></div>' +
          U.boton({ texto: 'Descargar', icono: 'descargar', sm: true, clase: 'js-bb-cert', datos: { id: x.certificado_id } }) + '</li>';
      }).join('') + '</ul>' : '<p class="sx2-tenue" style="margin:0">Todavía no tienes certificados: rinde la evaluación de un video para obtener el primero.</p>') + '</section>';
  }
  function vistaEvaluaciones() {
    if (!resultados_) return U.esqueleto('tabla', 5);
    if (resultados_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: resultados_.error }) });
    var evs = resultados_.evaluaciones || [], ps = resultados_.personas || [];
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'escudo', tono: 'primario', etiqueta: 'Evaluaciones', valor: evs.length, unidad: 'capacitaciones con certificado' }) +
        U.kpi({ i: 1, icono: 'medalla', tono: 'ok', etiqueta: 'Certificados emitidos', valor: evs.reduce(function (s, e) { return s + e.aprobados; }, 0), unidad: 'en total' }) +
        U.kpi({ i: 2, icono: 'equipo', tono: 'primario', etiqueta: 'Personas que rindieron', valor: ps.length, unidad: 'al menos una' }) +
      '</div>' +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:3"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">Por capacitación</h2></div><div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Código</th><th>Capacitación</th><th>Preguntas</th><th>Rindieron</th><th>Aprobaron</th><th>Intentos</th></tr></thead><tbody>' +
        evs.map(function (e) {
          return '<tr><td class="bb-mono">' + U.esc(e.codigo) + '</td><td>' + U.esc(e.titulo) + (e.en_biblioteca ? '' : ' <span class="sx2-tenue">(aún no está en el catálogo)</span>') + '</td><td class="bb-mono">' + e.preguntas + '</td><td class="bb-mono">' + e.rindieron + '</td><td class="bb-mono">' + e.aprobados + '</td><td class="bb-mono">' + e.intentos + '</td></tr>';
        }).join('') + '</tbody></table></div></section>' +
      '<section class="sx2-card sx2-card--sin-relleno sx2-entra" style="--i:4"><div class="sx2-card__cab" style="padding:16px 18px 0"><h2 class="sx2-card__titulo">Por persona</h2><span class="sx2-card__sub">aprueba con ' + resultados_.nota_minima + ' %</span></div>' +
      (ps.length ? '<div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Persona</th>' + evs.map(function (e) { return '<th class="bb-mono" title="' + U.esc(e.titulo) + '">' + U.esc(e.codigo) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        ps.map(function (p) {
          return '<tr><td><strong>' + U.esc(p.nombre) + '</strong></td>' + evs.map(function (e) {
            var r = p.resultados[e.codigo];
            if (!r) return '<td class="sx2-tenue">—</td>';
            return '<td>' + (r.aprobado ? '<button type="button" class="bb-res bb-res--ok js-bb-cert" data-id="' + U.esc(r.certificado_id || '') + '" title="Descargar certificado ' + U.esc(r.folio || '') + '">' + U.ico('check', 12) + ' ' + r.mejor + ' %</button>'
              : '<span class="bb-res bb-res--no" title="' + r.intentos + ' intento(s)">' + r.mejor + ' %</span>') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>' : '<p class="sx2-tenue" style="margin:0 18px 18px">Nadie ha rendido una evaluación todavía.</p>') + '</section>';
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
  // A quién se le ha enviado antes + los clientes de Plataformas (si los ve), sin repetir.
  function destinosSugeridos() {
    var vistos = {}, salida = [];
    ((datos_ && datos_.destinatarios) || []).concat(((datos_ && datos_.clientes_plataformas) || []).map(function (c) { return c.nombre; })).forEach(function (n) {
      var k = String(n || '').toLowerCase(); if (n && !vistos[k]) { vistos[k] = 1; salida.push(n); }
    });
    return salida;
  }
  function registrar(m, canal, destinatario) {
    api('registrarEnvioBiblioteca', { material_id: m.material_id, canal: canal, destinatario: destinatario || '' }).then(function (r) {
      if (r && r.ok && datos_) datos_.mis_envios = (datos_.mis_envios || 0) + 1;
      extraEn_.envios = 0; // «Mis envíos» se vuelve a pedir la próxima vez que se abra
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
  // 17-12 (U1): abrir la ficha solo deja el video «abierto»; «visto» se gana con tiempo a la vista
  // y se confirma con «Lo vi completo» (la constancia).
  function marcarVisto(m) {
    if (m.abierto) return;
    api('marcarVistoBiblioteca', { material_id: m.material_id }).then(function (r) { if (r && r.ok) m.abierto = true; });
  }
  function mmss(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function cuentaEnContador(m) { return m.tipo !== 'redes' && m.tipo !== 'curso'; }
  function constanciaHtml(m) {
    if (m.nivel === 'CONFIRMADO' && !m.version_nueva) {
      return '<h3>' + U.ico('check', 14) + ' Lo viste completo</h3><p class="sx2-tenue">' + (m.confirmado_en ? 'Lo confirmaste el ' + U.esc(new Date(m.confirmado_en).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })) + ' a las ' + U.esc(new Date(m.confirmado_en).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })) + '. Queda como constancia.' : 'Aprobaste su evaluación: cuenta como visto.') + '</p>';
    }
    var pct = Math.min(100, Math.round(100 * (m.segundos || 0) / (m.umbral || 60))), listo = pct >= 100;
    return '<h3>' + (m.version_nueva ? U.ico('destello', 14) + ' Hay una versión nueva: mírala de nuevo' : '¿Lo viste completo?') + '</h3>' +
      '<p class="sx2-tenue">' + (listo ? 'Ya lo tuviste abierto lo suficiente. Confírmalo: queda como constancia con tu nombre, la fecha y la hora.'
        : 'Mira el video con esta ventana abierta. «Lo vi completo» se habilita al llegar al 70 % de lo que dura (' + mmss(m.umbral) + '). Llevas ' + mmss(m.segundos) + '.') + '</p>' +
      '<div class="bb-constancia__fila"><span class="bb-constancia__barra">' + U.barra(pct, listo ? 'ok' : 'primario', true) + '</span>' +
      U.boton({ texto: 'Lo vi completo', icono: 'check', variante: listo ? 'primario' : 'fantasma', sm: true, clase: 'js-bb-confirmar', deshabilitado: !listo }) + '</div>';
  }
  function pintarConstancia(d, m) { var c = d.el.querySelector('#bb-constancia'); if (c) c.innerHTML = constanciaHtml(m); }
  // Cada 15 s con la ficha abierta y la pantalla a la vista, suma tiempo (Drive no avisa si se reprodujo).
  function seguirTiempo(d, m) {
    var tic = setInterval(function () {
      if (!d.el.isConnected) { clearInterval(tic); return; }
      if (document.visibilityState !== 'visible') return;
      if (m.nivel === 'CONFIRMADO' && !m.version_nueva) { clearInterval(tic); return; }
      if ((m.segundos || 0) >= (m.umbral || 60)) return;
      api('progresoVideoBiblioteca', { material_id: m.material_id, segundos: 15 }).then(function (r) {
        if (!r || !r.ok) return;
        m.segundos = r.data.segundos; m.umbral = r.data.umbral;
        if (r.data.nivel === 'VISTO' && m.nivel !== 'CONFIRMADO') {
          if (m.nivel !== 'VISTO' && datos_.contador && cuentaEnContador(m)) datos_.contador.vistos_sin_confirmar = (datos_.contador.vistos_sin_confirmar || 0) + 1;
          m.nivel = 'VISTO';
        }
        pintarConstancia(d, m);
      });
    }, 15000);
  }
  function confirmar(d, m) {
    api('confirmarVistoBiblioteca', { material_id: m.material_id }).then(function (r) {
      if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo confirmar.', 'error'); return; }
      var antes = m.nivel === 'CONFIRMADO';
      if (datos_.contador && cuentaEnContador(m)) {
        if (!antes) datos_.contador.confirmados = (datos_.contador.confirmados || 0) + 1;
        if (!antes && m.reciente) datos_.contador.nuevos = Math.max(0, (datos_.contador.nuevos || 0) - 1);
        if (m.nivel === 'VISTO') datos_.contador.vistos_sin_confirmar = Math.max(0, (datos_.contador.vistos_sin_confirmar || 0) - 1);
        datos_.contador.pct = datos_.contador.total ? Math.round(100 * datos_.contador.confirmados / datos_.contador.total) : 0;
      }
      m.nivel = 'CONFIRMADO'; m.visto = true; m.version_nueva = false; m.confirmado_en = r.data.confirmado_en;
      if (r.data.induccion) datos_.induccion = r.data.induccion;
      pintarConstancia(d, m);
      pintar(true); // el contador y la tarjeta de detrás se ponen al día (el panel queda abierto)
      aviso(r.data.aviso_jefatura ? '¡Completaste tu inducción! Se le avisó a tu jefatura.' : 'Listo: quedó la constancia de que lo viste.');
    });
  }

  function ver(m, destinoInicial) {
    var d = U.drawer({
      titulo: m.titulo,
      subtitulo: '<span class="sx2-flex" style="gap:6px;flex-wrap:wrap">' + chipEmpresa(m) + '<span class="bb-mono sx2-tenue">' + U.esc(m.codigo) + '</span>' + (m.duracion ? '<span class="sx2-tenue">' + U.esc(m.duracion) + '</span>' : '') + '</span>',
      cuerpo: (m.vista_previa ? '<div class="bb-video"><iframe src="' + U.esc(m.vista_previa) + '" title="' + U.esc(m.titulo) + '" allow="autoplay; fullscreen" allowfullscreen></iframe></div>' : '') +
        (m.empresa === 'Interno' ? '<p class="bb-nota">' + U.ico('candado', 14) + ' Material interno: solo para el equipo, no se envía a clientes.</p>' : '') +
        (m.link && cuentaEnContador(m) ? '<section class="bb-bloque bb-constancia" id="bb-constancia" aria-live="polite">' + constanciaHtml(m) + '</section>' : '') +
        bloqueEvaluacion(m) +
        bloqueFamilia(m) +
        lineaVersion(m) +
        (m.version > 1 && m.versiones[0].cambios ? '<section class="bb-bloque bb-bloque--nuevo"><h3>' + U.ico('destello', 14) + ' Lo nuevo en la versión ' + m.version + '</h3><p>' + U.esc(m.versiones[0].cambios) + '</p></section>' : '') +
        (m.resumen ? '<section class="bb-bloque"><h3>De qué trata</h3><p>' + U.esc(m.resumen) + '</p></section>' : '') +
        ((m.claves || []).length ? '<section class="bb-bloque"><h3>Lo que dice</h3><ul class="bb-claves">' + m.claves.map(function (c) { return '<li>' + U.esc(c) + '</li>'; }).join('') + '</ul></section>' : '') +
        ((m.enviar_a || m.publico || m.no_enviar) ? '<div class="bb-quien">' +
          '<section class="bb-quien__si"><h3>' + U.ico('check', 14) + ' Envíalo a</h3><p>' + U.esc(m.enviar_a || m.publico || '—') + '</p>' +
            (m.cuando ? '<p class="bb-quien__cuando"><strong>Cuándo:</strong> ' + U.esc(m.cuando) + '</p>' : '') + '</section>' +
          (m.no_enviar ? '<section class="bb-quien__no"><h3>' + U.ico('equis', 14) + ' No lo envíes a</h3><p>' + U.esc(m.no_enviar) + '</p></section>' : '') +
        '</div>' : '') +
        (m.respaldo ? '<section class="bb-bloque bb-bloque--respaldo"><h3>' + U.ico('escudo', 14) + ' Respaldo: qué decir si preguntan</h3><p>' + U.esc(m.respaldo) + '</p></section>' : '') +
        relacionados(m) +
        historial(m) +
        '<dl class="bb-ficha">' +
          (m.formato ? '<dt>Formato</dt><dd>' + U.esc(m.formato) + '</dd>' : '') +
          (m.creado_en ? '<dt>En la biblioteca desde</dt><dd>' + U.esc(fechaCorta(m.creado_en)) + '</dd>' : '') +
          (m.nota ? '<dt>Nota</dt><dd>' + U.esc(m.nota) + '</dd>' : '') +
        '</dl>' +
        (admin() ? '<div class="bb-admin-version">' + U.boton({ texto: 'Registrar nueva versión', icono: 'mas', sm: true, variante: 'fantasma', clase: 'js-bb-d-version' }) +
          '<span class="sx2-tenue">Súbela en Drive con «Administrar versiones» (el link no cambia) y anota aquí qué cambió.</span></div>' : '') +
        (m.se_comparte ? '<section class="bb-bloque bb-enviar"><h3>Enviar al cliente</h3>' +
          '<div class="sx2-campo"><label class="sx2-campo__et" for="bb-texto">Mensaje <span class="sx2-tenue">(puedes cambiarlo; el link se agrega solo)</span></label>' +
          '<textarea id="bb-texto" class="sx2-input" rows="4" maxlength="600">' + U.esc(textoMensaje(m)) + '</textarea></div>' +
          '<div class="sx2-campo"><label class="sx2-campo__et" for="bb-destino">¿A quién se lo envías? <span class="sx2-tenue">(opcional, queda en el registro)</span></label>' +
          '<input id="bb-destino" class="sx2-input" maxlength="160" list="bb-destinos" placeholder="Ej.: Constructora del Sur, Juan Pérez" value="' + U.esc(destinoInicial || '') + '" />' +
          '<datalist id="bb-destinos">' + destinosSugeridos().map(function (x) { return '<option value="' + U.esc(x) + '"></option>'; }).join('') + '</datalist>' +
          (datos_ && (datos_.clientes_plataformas || []).length ? '<span class="sx2-tenue bb-ayuda-cli">Si escribes el nombre de un cliente de Plataformas, el envío queda en su ficha.</span>' : '') + '</div></section>' : ''),
      pie: '<a class="sx2-boton sx2-boton--fantasma" href="' + U.esc(m.link) + '" target="_blank" rel="noopener">' + U.ico('enlace', 16) + '<span>Abrir en Drive</span></a><span style="flex:1"></span>' +
        (m.se_comparte ? U.boton({ texto: 'Copiar link', icono: 'copiar', clase: 'js-bb-d-copiar' }) + U.boton({ texto: 'Correo', icono: 'correo', clase: 'js-bb-d-correo' }) + U.boton({ texto: 'Enviar por WhatsApp', icono: 'comentario', variante: 'primario', clase: 'js-bb-d-wsp' }) : '')
    });
    d.el.classList.add('sx2-drawer--ancho');
    marcarVisto(m);
    if (m.link && cuentaEnContador(m)) seguirTiempo(d, m);
    var destino = function () { var i = d.el.querySelector('#bb-destino'); return i ? i.value.trim() : ''; };
    var texto = function () { var i = d.el.querySelector('#bb-texto'); return i ? i.value.trim() : ''; };
    d.el.addEventListener('click', function (ev) {
      if (ev.target.closest('.js-bb-confirmar')) confirmar(d, m);
      if (ev.target.closest('.js-bb-d-wsp')) enviarWsp(m, destino(), texto());
      if (ev.target.closest('.js-bb-d-copiar')) copiarLink(m, destino());
      if (ev.target.closest('.js-bb-d-correo')) {
        abrirCorreo(m.titulo, (texto() || textoMensaje(m)) + '\n\n' + linkPara(m, 'link'));
        registrar(m, 'correo', destino());
      }
      var rel = ev.target.closest('.js-bb-rel');
      if (rel) { var otro = porCodigo(rel.getAttribute('data-codigo')); if (otro) { d.cerrar(true); ver(otro); } }
      if (ev.target.closest('.js-bb-d-version')) { d.cerrar(true); nuevaVersion(m); }
      if (ev.target.closest('.js-bb-d-eval')) { d.cerrar(true); rendir(m); }
      var bc = ev.target.closest('.js-bb-d-cert');
      if (bc && m.evaluacion && m.evaluacion.certificado) bajarCertificado(m.evaluacion.certificado.certificado_id, bc);
    });
  }

  // --- Versiones ---------------------------------------------------------------------------
  function fechaCorta(iso) {
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(iso || '')) return iso;
    var t = Date.parse(iso);
    return isNaN(t) ? (iso || '') : new Date(t).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/-/g, '/');
  }
  // «Versión 2 · 01/12/2026» bajo el título del panel.
  function lineaVersion(m) {
    var v = m.versiones && m.versiones[0];
    return '<p class="bb-version-linea">' + U.ico('capas', 14) + ' <strong>Versión ' + (m.version || 1) + '</strong>' +
      (v && v.fecha ? ' · ' + U.esc(v.fecha) : (m.version_fecha ? ' · ' + U.esc(m.version_fecha) : '')) +
      (m.version > 1 ? ' <span class="sx2-tenue">(es la más actualizada; hay ' + (m.version - 1) + (m.version === 2 ? ' anterior' : ' anteriores') + ')</span>' : ' <span class="sx2-tenue">(única versión)</span>') + '</p>';
  }
  function historial(m) {
    if (!m.versiones || m.versiones.length < 2) return '';
    return '<section class="bb-bloque"><h3>' + U.ico('reloj', 14) + ' Historial de versiones</h3><ol class="bb-versiones">' + m.versiones.map(function (v, i) {
      return '<li class="' + (i === 0 ? 'bb-versiones__actual' : '') + '"><div class="bb-versiones__cab"><strong>Versión ' + v.numero + '</strong>' +
        (i === 0 ? U.badge('Actual', 'ok') : '') + '<span class="sx2-tenue">' + U.esc(v.fecha || 'sin fecha') + (v.duracion ? ' · ' + U.esc(v.duracion) : '') + '</span></div>' +
        (v.cambios ? '<p>' + U.esc(v.cambios) + '</p>' : '') + '</li>';
    }).join('') + '</ol></section>';
  }
  function nuevaVersion(m) {
    var hoy = new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/-/g, '/');
    U.formulario({
      titulo: 'Nueva versión de ' + m.codigo,
      subtitulo: '<span class="sx2-tenue" style="font-size:.8125rem">' + U.esc(m.titulo) + ' · hoy está en la versión ' + (m.version || 1) + '</span>',
      campos: '<input type="hidden" name="material_id" value="' + U.esc(m.material_id) + '" />' +
        U.campo('Fecha de la versión', '<input class="sx2-input" id="bb-v-fecha" name="fecha" value="' + hoy + '" placeholder="dd/mm/aaaa" />') +
        U.campo('Duración (si cambió)', '<input class="sx2-input" id="bb-v-duracion" name="duracion" value="' + U.esc(m.duracion || '') + '" />') +
        U.campo('¿Qué cambió respecto de la versión anterior?', '<textarea class="sx2-input" id="bb-v-cambios" name="cambios" rows="4" required placeholder="Ej.: se rehicieron los reportes; se sacó lo de imposiciones"></textarea>') +
        U.campo('Link de la versión nueva (opcional)', '<input class="sx2-input" id="bb-v-link" name="link" placeholder="https://drive.google.com/file/d/…/view" />',
          datos_.revision && datos_.revision.activa ? 'Si la subiste como archivo aparte, pégalo aquí: los revisores ven ese link y, al aprobarse, reemplaza al actual. Si la subiste encima del mismo archivo de Drive, déjalo vacío (en ese caso la gente ya ve el archivo nuevo).' : 'Solo si la versión nueva quedó en otro archivo de Drive: reemplaza al link actual.'),
      boton: 'Registrar versión ' + ((m.version || 1) + 1),
      aviso: function (r) { return r.data.en_revision ? 'La versión ' + r.data.numero + ' quedó en revisión: la revisan ' + r.data.revisores.join(' y ') + '.' : 'Versión ' + r.data.numero + ' registrada.'; },
      enviar: function (datos) { return api('registrarVersionBiblioteca', datos); },
      listo: function () { cargar(true); }
    });
  }
  // En el panel: de qué video completo viene una cápsula, o qué cápsulas tiene un video completo.
  function bloqueFamilia(m) {
    var boton = function (x) {
      return '<button type="button" class="bb-rel__item js-bb-rel" data-codigo="' + U.esc(x.codigo) + '"><span class="bb-mono">' + U.esc(x.codigo) + '</span><span>' + U.esc(x.titulo) + '</span>' +
        (x.duracion ? '<span class="sx2-tenue bb-rel__dur">' + U.esc(x.duracion) + '</span>' : '') + '</button>';
    };
    var padre = m.parte_de ? porCodigo(m.parte_de) : null;
    if (padre) return '<section class="bb-bloque bb-bloque--familia"><h3>' + U.ico('rayo', 14) + ' Cápsula: un video corto para una sola pregunta</h3>' +
      '<p class="sx2-tenue" style="font-size:.875rem;margin-bottom:8px">Se cortó del video completo. Envía esta cápsula cuando el cliente pregunte justo esto; para capacitar, el completo.</p>' +
      '<div class="bb-rel">' + boton(padre) + '</div></section>';
    var caps = capsulasDe(m);
    if (!caps.length) return '';
    return '<section class="bb-bloque bb-bloque--familia"><h3>' + U.ico('rayo', 14) + ' Cápsulas de este video (' + caps.length + ')</h3>' +
      '<p class="sx2-tenue" style="font-size:.875rem;margin-bottom:8px">Si el cliente pregunta algo puntual, no le mandes el video completo: envíale la cápsula de esa pregunta.</p>' +
      '<div class="bb-rel">' + caps.map(boton).join('') + '</div></section>';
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
        campo('parte_de', 'Viene de (si es una cápsula: código del video completo)', m.parte_de, ' placeholder="RLD-07"') +
        '<h3 class="bb-form-sub">Ficha para quien envía</h3>' +
        area('resumen', 'De qué trata', m.resumen, 3) +
        area('claves', 'Lo que dice (una idea por línea)', (m.claves || []).join('\n'), 4) +
        area('enviar_a', 'Envíalo a', m.enviar_a, 2) + area('no_enviar', 'No lo envíes a', m.no_enviar, 2) +
        area('mensaje', 'Mensaje sugerido para WhatsApp (sin el link)', m.mensaje, 3) +
        area('respaldo', 'Respaldo: qué decir si preguntan', m.respaldo, 3) +
        campo('relacionados', 'Después enviar (códigos separados por coma)', (m.relacionados || []).join(', '), ' placeholder="RLD-02, RLD-07"'),
      boton: 'Guardar',
      subtitulo: !m.material_id && datos_.revision && datos_.revision.activa ? '<span class="sx2-tenue" style="font-size:.8125rem">' + U.ico('ojo', 13) + ' Al guardarlo queda «En revisión»: lo ven solo los revisores y quien administra, hasta que todos lo aprueben.</span>' : '',
      aviso: function (r) { return r.data && r.data.en_revision ? 'Quedó en revisión: lo revisan ' + r.data.revisores.join(' y ') + '.' : 'Material guardado.'; },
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
        aviso('Catálogo importado: ' + r.data.creados + ' nuevos, ' + r.data.actualizados + ' actualizados' + (r.data.omitidos ? ', ' + r.data.omitidos + ' filas omitidas' : '') + '.' + (r.data.en_revision ? ' ' + r.data.en_revision + (r.data.en_revision === 1 ? ' quedó' : ' quedaron') + ' en revisión.' : ''));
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
    // Desde la ficha del cliente: capacitación o consulta nueva con ese cliente ya elegido.
    var pr = ev.target.closest('.js-bb-prog');
    if (pr && window.SigsoPlatTrabajo && SigsoPlatTrabajo.nueva) {
      var pv = pr.getAttribute('data-v'), pid = pr.getAttribute('data-pc');
      irYHacer(pv, function () { return SigsoPlatTrabajo.nueva(pv, pid); });
      return;
    }
    var ar = ev.target.closest('.js-bb3-area');
    if (ar) {
      var a = AREAS.filter(function (x) { return x.id === ar.getAttribute('data-area'); })[0], vs = a ? vistasDe(a) : [];
      if (vs.length) irA(ultimaDe_[a.id] && vistaVisible(ultimaDe_[a.id]) ? ultimaDe_[a.id] : vs[0][0]);
      return;
    }
    if (esPlat(vista_) && modPlat(vista_) && modPlat(vista_).click(ev)) return;
    var ir = ev.target.closest('.js-bb-ir');
    if (ir) { irA(ir.getAttribute('data-vista')); return; }
    if (ev.target.closest('.js-bb-limpiar')) { filtroMarca_ = filtroUso_ = filtroQuien_ = busca_ = ''; pintar(true); return; }
    var cf = ev.target.closest('.js-bb-clasf');
    if (cf) { clasFiltro_ = cf.getAttribute('data-v') || 'todas'; pintar(true); return; }
    if (ev.target.closest('.js-bb-clas-guardar')) { guardarClas(cambiosClas().map(itemClas), function (n) { return n + (n === 1 ? ' video guardado.' : ' videos guardados.'); }); return; }
    if (ev.target.closest('.js-bb-clas-todas')) {
      guardarClas((clas_ && clas_.filas || []).filter(function (f) { return !f.revisada || cambiosClas().indexOf(f) !== -1; }).map(itemClas),
        function (n) { return n + (n === 1 ? ' video confirmado.' : ' videos confirmados.'); });
      return;
    }
    var fc = ev.target.closest('.js-bb-fc');
    if (fc) {
      var fv = fc.getAttribute('data-v') || '', ff = fc.getAttribute('data-f');
      if (ff === 'marca') filtroMarca_ = filtroMarca_ === fv ? '' : fv;
      else if (ff === 'uso') filtroUso_ = filtroUso_ === fv ? '' : fv;
      else filtroQuien_ = filtroQuien_ === fv ? '' : fv;
      pintar(true); return;
    }
    var pi = ev.target.closest('.js-bb-ind');
    if (pi) { filtroInd_ = pi.getAttribute('data-v') || ''; pintar(true); return; }
    var rv = ev.target.closest('[data-rev]');
    if (rv && clicRevision(ev, rv.getAttribute('data-rev'))) return;
    if (clicRevisores(ev)) return;
    if (ev.target.closest('.js-bb-nuevo')) { editar(null); return; }
    if (ev.target.closest('.js-bb-importar')) { importar(); return; }
    if (ev.target.closest('.js-bb-api-crear')) { crearClaveApi(); return; }
    if (ev.target.closest('.js-bb-api-copiar')) {
      if (claveNueva_ && navigator.clipboard) navigator.clipboard.writeText(claveNueva_.clave).then(function () { aviso('Clave copiada.'); });
      return;
    }
    var al = ev.target.closest('.js-bb-api-alcance');
    if (al) { alcanceClaveApi(al.closest('tr').getAttribute('data-clave'), al.getAttribute('data-interno') === '1'); return; }
    var rv = ev.target.closest('.js-bb-api-revocar');
    if (rv) { revocarClaveApi(rv.closest('tr').getAttribute('data-clave')); return; }
    var rp = ev.target.closest('.js-bb-resp');
    if (rp) {
      var p = rp.getAttribute('data-p'), v = rp.getAttribute('data-v');
      resp_[p] = resp_[p] === v ? '' : v;
      // Cambiar una respuesta borra las siguientes (dependen de ella).
      var i = PREGUNTAS.map(function (x) { return x.id; }).indexOf(p);
      PREGUNTAS.slice(i + 1).forEach(function (x) { if (!resp_[p]) delete resp_[x.id]; });
      if (!resp_[p]) delete resp_[p];
      pintar(true); return;
    }
    if (ev.target.closest('.js-bb-resp-limpiar')) { resp_ = {}; pintar(true); return; }
    if (ev.target.closest('.js-bb-sel-wsp')) { enviarVarios('whatsapp'); return; }
    if (ev.target.closest('.js-bb-sel-correo')) { enviarVarios('correo'); return; }
    if (ev.target.closest('.js-bb-sel-copiar')) { enviarVarios('copiar'); return; }
    if (ev.target.closest('.js-bb-sel-limpiar')) { sel_ = []; pintar(true); return; }
    var pm = ev.target.closest('.js-bb-perm-modo');
    if (pm) { modoPerm_ = pm.getAttribute('data-id'); pintar(true); return; }
    var pe = ev.target.closest('.js-bb-perm-emp');
    if (pe) { permEmpresa_ = pe.getAttribute('data-v') || ''; pintar(true); return; }
    if (ev.target.closest('.js-bb-perm-lote')) { editarAcceso(permSel_.slice()); return; }
    if (ev.target.closest('.js-bb-perm-limpiar')) { permSel_ = []; pintar(true); return; }
    var ped = ev.target.closest('.js-bb-perm-editar');
    if (ped) { editarAcceso([ped.closest('[data-perm]').getAttribute('data-perm')]); return; }
    var bcert = ev.target.closest('.js-bb-cert');
    if (bcert) { bajarCertificado(bcert.getAttribute('data-id'), bcert); return; }
    var bev = ev.target.closest('.js-bb-rendir, .js-bb-vercod');
    if (bev) {
      var mc = porCodigo((bev.closest('[data-codigo]') || bev).getAttribute('data-codigo'));
      if (mc) { if (bev.classList.contains('js-bb-rendir')) rendir(mc); else ver(mc); }
      return;
    }
    var fila = ev.target.closest('[data-bb]');
    var m = fila && porId(fila.getAttribute('data-bb'));
    if (!m) return;
    if (ev.target.closest('.bb-tarjeta__sel')) return; // lo maneja «change» (el clic en la etiqueta llega dos veces)
    if (ev.target.closest('.js-bb-reenviar')) { ver(m, fila.getAttribute('data-destino') || ''); return; }
    if (ev.target.closest('.js-bb-ver')) ver(m);
    else if (ev.target.closest('.js-bb-wsp')) enviarWsp(m, '');
    else if (ev.target.closest('.js-bb-copiar')) copiarLink(m, '');
    else if (ev.target.closest('.js-bb-editar')) editar(m);
  });
  // ¿Quién ve qué?: casillas de la tabla, persona elegida y dar/quitar a una persona.
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t.matches || !t.closest('#biblioteca-v2')) return;
    if (t.matches('.js-bb-perm-todos')) {
      var visibles = [].map.call(document.querySelectorAll('#biblioteca-v2 [data-perm]'), function (f) { return f.getAttribute('data-perm'); });
      permSel_ = t.checked ? visibles : [];
      pintar(true); return;
    }
    if (t.matches('.js-bb-perm-sel')) {
      var id = t.closest('[data-perm]').getAttribute('data-perm');
      var k = permSel_.indexOf(id);
      if (t.checked && k === -1) permSel_.push(id);
      if (!t.checked && k !== -1) permSel_.splice(k, 1);
      pintar(true); return;
    }
    if (t.matches('.js-bb-perm-persona')) { permPersona_ = t.value; pintar(true); return; }
    if (t.matches('.js-bb-perm-dar')) {
      var mid = t.closest('[data-perm]').getAttribute('data-perm');
      t.disabled = true;
      api('guardarAccesoBiblioteca', { persona: permPersona_, dar: t.checked ? [mid] : [], quitar: t.checked ? [] : [mid] }).then(function (r) {
        if (!r || !r.ok) { aviso((r && r.message) || 'No se pudo guardar.', 'error'); }
        else aviso(t.checked ? 'Ahora lo puede ver.' : 'Ya no lo ve.');
        cargar(true);
      });
    }
  });
  // Filtros de la biblioteca (selects): empresa, tipo y grupo.
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t.matches || !t.closest('#biblioteca-v2')) return;
    if (esPlat(vista_) && modPlat(vista_) && modPlat(vista_).cambio(ev)) return;
    if (t.matches('.js-bb-clas')) {
      var id = t.getAttribute('data-id'), k = t.getAttribute('data-k');
      clasEdit_[id] = clasEdit_[id] || {}; clasEdit_[id][k] = t.value;
      // Repintar mantiene los botones al día; el foco vuelve al mismo selector.
      pintar(true);
      var mismo = document.querySelector('#biblioteca-v2 .js-bb-clas[data-id="' + id + '"][data-k="' + k + '"]'); if (mismo) mismo.focus();
    }
  });
  document.addEventListener('change', function (ev) {
    if (!ev.target.matches || !ev.target.matches('#biblioteca-v2 .js-bb-sel')) return;
    var fila = ev.target.closest('[data-bb]');
    var id = fila && fila.getAttribute('data-bb');
    if (!id) return;
    var k = sel_.indexOf(id);
    if (ev.target.checked && k === -1) sel_.push(id);
    if (!ev.target.checked && k !== -1) sel_.splice(k, 1);
    pintar(true);
  });
  var esperaBusca_ = null;
  document.addEventListener('input', function (ev) {
    if (ev.target.matches && esPlat(vista_) && modPlat(vista_) && ev.target.closest('#biblioteca-v2') && modPlat(vista_).entrada(ev)) return;
    if (ev.target.matches && ev.target.matches('.js-bb-busca-envios')) {
      buscaEnvios_ = ev.target.value;
      clearTimeout(esperaBusca_);
      esperaBusca_ = setTimeout(function () {
        pintar(true);
        var j = document.getElementById('bb-busca-envios');
        if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); }
      }, 220);
      return;
    }
    if (!ev.target.matches || !ev.target.matches('.js-bb-busca')) return;
    busca_ = ev.target.value;
    clearTimeout(esperaBusca_);
    // Solo se repintan los resultados: el buscador no pierde el foco ni lo escrito.
    esperaBusca_ = setTimeout(repintarResultados, 180);
  });

  function irA(v) {
    if (v === 'explorar') v = 'clientes'; // la ruta antigua
    if (AL_DEPTO[v]) { if (window.SigsoShell && SigsoShell.irAItem) { SigsoShell.irAItem('depto_plataformas', AL_DEPTO[v]); return; } v = 'clientes'; }
    if (pendiente_ && pendiente_.vista !== v) pendiente_ = null; // se fue a otra parte: la acción pendiente ya no corresponde
    vista_ = VISTAS[v] ? v : 'clientes';
    if (SOLO_ADMIN.indexOf(vista_) !== -1 && datos_ && !admin()) vista_ = 'clientes';
    if (vista_ === 'porrevisar' && datos_ && !veRevision()) vista_ = 'clientes';
    if (soloEquipo(vista_) && datos_ && !vePlat()) vista_ = 'clientes';
    if (vista_ === 'clientes' || vista_ === 'interno') { if (ambito_ !== vista_) { filtroMarca_ = filtroUso_ = filtroQuien_ = busca_ = ''; } ambito_ = vista_; }
    ultimaDe_[areaDe(vista_).id] = vista_;
    if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_);
    turno_++;
    mostrarVista();
  }

  // --- Ctrl K (Mesa de control v3, 2026-12-09) ---------------------------------------------
  // La paleta de SIGSO pregunta aquí por clientes de Plataformas, acciones con ese cliente y
  // material. Usa lo ya cargado; si falta, lo pide una vez y la paleta se repinta al llegar.
  var pendiente_ = null, pidiendoPaleta_ = {};
  // Ir a una vista y, cuando sus datos estén, hacer algo (abrir un formulario con el cliente elegido).
  function irYHacer(v, fn) { pendiente_ = { vista: v, fn: fn }; irA(v); revisarPendiente(); }
  function revisarPendiente() {
    if (!pendiente_ || pendiente_.vista !== vista_ || !document.getElementById('biblioteca-v2')) return;
    var p = pendiente_;
    setTimeout(function () { if (pendiente_ === p && p.fn() !== false) pendiente_ = null; }, 0);
  }
  function pedirParaPaleta(llave, accion, guardarDato) {
    if (pidiendoPaleta_[llave]) return;
    pidiendoPaleta_[llave] = true;
    api(accion, {}).then(function (r) {
      if (r && r.ok) guardarDato(r.data);
      if (window.SigsoPaletaRefrescar) SigsoPaletaRefrescar();
    }, function () { /* sin resultados de este módulo */ });
  }
  function normal(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  var ETAPA_PALETA = { PENDIENTE: 'Por traspasar', CARGADO: 'Cargado', CAPACITADO: 'Capacitado', OPERANDO: 'Opera solo', NO_APLICA: 'No aplica' };
  (window.SigsoPaletaFuentes = window.SigsoPaletaFuentes || []).push({ modulo: 'biblioteca', buscar: function (q) {
    var grupos = [];
    if (!datos_) { pedirParaPaleta('bib', 'getBiblioteca', function (d) { if (!datos_) { datos_ = d; datosEn_ = Date.now(); registrarArbol(); } }); return grupos; }
    if (vePlat() && !plat_) pedirParaPaleta('plat', 'getPlataformas', function (d) { if (!plat_) { plat_ = d; extraEn_.plataformas = extraEn_.cruce = Date.now(); } });
    if (vePlat() && plat_ && !plat_.error) {
      var clientes = (plat_.clientes || []).filter(function (c) { return normal(c.nombre + ' ' + c.rut).indexOf(q) !== -1; })
        .sort(function (a, b) { return normal(a.nombre).indexOf(q) - normal(b.nombre).indexOf(q); });
      if (clientes.length) {
        grupos.push({ grupo: 'Clientes de Plataformas', items: clientes.slice(0, 5).map(function (c) {
          return { titulo: c.nombre, detalle: 'Plataformas › Clientes · ' + (ETAPA_PALETA[c.estado] || c.estado), icono: 'empresa',
            ejecutar: function () { if (window.SigsoPlatClientes && SigsoPlatClientes.enfocar) SigsoPlatClientes.enfocar(c.cliente_id); irA('plataformas'); } };
        }) });
        var c0 = clientes[0];
        if (plat_.acceso && plat_.acceso.edita && window.SigsoPlatTrabajo && SigsoPlatTrabajo.nueva) {
          grupos.push({ grupo: 'Acciones', items: [
            { titulo: 'Programar capacitación para ' + c0.nombre, detalle: 'Plataformas › Capacitaciones', icono: 'calendario',
              ejecutar: function () { irYHacer('capacitaciones', function () { return SigsoPlatTrabajo.nueva('capacitaciones', c0.cliente_id); }); } },
            { titulo: 'Registrar consulta de ' + c0.nombre, detalle: 'Plataformas › Soporte', icono: 'comentario',
              ejecutar: function () { irYHacer('soporte', function () { return SigsoPlatTrabajo.nueva('soporte', c0.cliente_id); }); } }
          ] });
        }
      }
    }
    var mats = activos().filter(function (m) { return normal(m.codigo + ' ' + m.titulo).indexOf(q) !== -1; }).slice(0, 5);
    if (mats.length) {
      grupos.push({ grupo: 'Material', items: mats.map(function (m) {
        return { titulo: m.titulo, detalle: m.codigo + ' · Plataformas › Material', icono: 'libro',
          ejecutar: function () { irA(esInterno(m) ? 'interno' : 'clientes'); setTimeout(function () { ver(m); }, 0); } };
      }) });
    }
    return grupos;
  } });

  var porDefecto_ = false;
  registrarArbol();
  if (window.SigsoPlatClientes) SigsoPlatClientes.conectar({
    api: api, aviso: aviso, datos: function () { return plat_; },
    pintar: function () { pintar(true); }, recargar: function () { cargar(true); }
  });
  if (window.SigsoPlatTrabajo) SigsoPlatTrabajo.conectar({
    api: api, aviso: aviso, datos: function (v) { return v === 'soporte' ? sop_ : cap_; },
    pintar: function () { pintar(true); }, recargar: function () { cargar(true); }
  });
  if (window.SigsoPlatPedidos) SigsoPlatPedidos.conectar({
    api: api, aviso: aviso, datos: function () { return ped_; }, guardar: guardarPed, ir: function (v) { irA(v); },
    pintar: function () { pintar(true); }
  });
  if (window.SigsoPlatEquipo) SigsoPlatEquipo.conectar({
    api: api, aviso: aviso, datos: function () { return eq_; },
    pintar: function () { pintar(true); }, recargar: function () { cargar(true); }
  });
  if (window.SigsoPlatReportes) SigsoPlatReportes.conectar({
    api: api, aviso: aviso, datos: function (v) { return rep_[v]; }, guardar: function (v, d) { rep_[v] = d; extraEn_[v] = Date.now(); },
    pintar: function () { pintar(true); }, recargar: function () { cargar(true); }
  });
  if (window.SigsoPlatCursos) SigsoPlatCursos.conectar({
    api: api, aviso: aviso, datos: function (v) { return cur_[v || vista_] || null; }, pintar: function () { pintar(true); },
    vista: function () { return vista_; }, descargarPdf: descargarPdf,
    // Trae de nuevo los datos de una vista (y repinta si es la que está abierta).
    recargar: function (v, despues) {
      api(EXTRA[v][0], EXTRA[v][1]).then(function (r) { guardarExtra(v, r); if (vista_ === v) pintar(true); if (despues) despues(); });
    }
  });
  if (window.SigsoPlatFormacion) SigsoPlatFormacion.conectar({
    api: api, aviso: aviso, datos: function () { return form_; },
    pintar: function () { pintar(true); }, recargar: function () { cargar(true); }
  });
  window.SigsoBibliotecaV2 = {
    mostrar: function (v) { irA(v || vista_); },
    cargar: function () {
      // Un enlace directo (#/biblioteca/induccion) abre esa vista.
      var pedida = (window.SigsoShell && SigsoShell.tomarItemDeRuta) ? SigsoShell.tomarItemDeRuta() : '';
      if (!pedida && !datos_) porDefecto_ = true;
      irA(pedida || vista_);
    },
    refrescar: function () { cargar(true); },
    activo: function () { return true; }, usarVersion: function () {}, desmontar: desmontar,
    // Para pruebas y para otros módulos (p. ej. abrir un video por código).
    abrirCodigo: function (cod) { var m = porCodigo(cod); if (m) ver(m); }
  };
})();
