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
  // Fase 2 (20-12-2026): el menú baja de 13 entradas a 5 (Inicio, Mi formación, Mis envíos, Por
  // revisar, Configuración). Inicio junta lo que eran «Para clientes», «Material interno» y el
  // acceso a «¿Qué envío?»; cada video tiene su página (#/biblioteca/video:GDE-14) y Mi formación
  // reúne la inducción, los certificados y, para el Departamento de Plataformas, su ruta.
  var VISTAS = {
    inicio: { titulo: 'Biblioteca', sub: 'Todo el material del grupo: búscalo, míralo y envíalo.' },
    // 26-12: el centro multimedia (biblioteca-centro-v2.js + backend/logica/bibliotecaCentro.js).
    centro: { titulo: 'Portada', sub: 'Todo el material del grupo, por empresa.' },
    empresa: { titulo: 'Empresa', sub: '' },
    // 27-12: áreas que miran a todas las empresas (biblioteca-espacios-v2.js).
    comercial: { titulo: 'Comercial', sub: '' }, marketing: { titulo: 'Marketing', sub: '' }, mascotas: { titulo: 'Mascotas y stickers', sub: '' }, ideas: { titulo: 'Ideas y pedidos', sub: '' },
    opiniones: { titulo: 'Comentarios', sub: '' }, contactos: { titulo: 'Contactos y credenciales', sub: '' }, fechas: { titulo: 'Por fecha', sub: '' }, capitulos: { titulo: 'Material del podcast', sub: '' },
    // 27-12: administrar y recorrer (biblioteca-admin-v2.js).
    todo: { titulo: 'Todo el material', sub: '' }, guardados: { titulo: 'Guardados', sub: '' }, completar: { titulo: 'Por completar', sub: '' }, papelera: { titulo: 'Papelera', sub: '' },
    video: { titulo: 'Video', sub: '' },
    formacion: { titulo: 'Mis videos', sub: 'Tu lista completa: los que ya viste quedan marcados y los que faltan, por ver.' },
    clientes: { titulo: 'Biblioteca de videos', sub: 'Todo el material del grupo, separado en lo que se envía a clientes y lo que es solo del equipo.' },
    interno: { titulo: 'Biblioteca de videos', sub: 'Todo el material del grupo, separado en lo que se envía a clientes y lo que es solo del equipo.' },
    induccion: { titulo: 'Mi inducción', sub: 'Por plataforma: lo que toda persona del equipo debe ver para conocer lo que vende cada empresa.' },
    queenvio: { titulo: '¿Qué envío?', sub: 'Responde cuatro preguntas y te digo qué video mandar, y por qué.' },
    envios: { titulo: 'Mis envíos', sub: 'Lo que compartiste, a quién y cuándo: para hacer seguimiento o reenviarlo.' },
    catalogo: { titulo: 'Lista de videos', sub: 'Ordena los videos: códigos, links, estado y qué es obligatorio.' },
    avance: { titulo: 'Quién vio los videos', sub: 'Toca una persona para ver qué le falta, o cambia a «Por video» para ver quién lo vio.' },
    // 17-12 (U2): filtro de aprobación (backend/logica/bibliotecaRevision.js).
    porrevisar: { titulo: 'Por revisar', sub: 'Cada video nuevo y cada versión nueva se revisa aquí antes de quedar disponible para todos.' },
    revisores: { titulo: 'Revisión de videos', sub: 'Quiénes aprueban cada video antes de publicarlo: la jefatura de su plataforma y una de las revisoras generales. Una observación lo devuelve a quien lo subió.' },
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
  var SOLO_ADMIN = ['completar', 'papelera', 'catalogo', 'clasificacion', 'avance', 'permisos', 'evaluaciones', 'revisores'];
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
  var ESPACIOS = window.SigsoBiblioEspacios ? SigsoBiblioEspacios.vistas : [];
  function esCentro(v) { return (v === 'centro' || v === 'empresa' || ESPACIOS.indexOf(v) !== -1) && !!window.SigsoBiblioCentro; }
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

  var vista_ = 'centro', datos_ = null, avance_ = null, misEnvios_ = null, turno_ = 0;
  // Fase 2: el video abierto (su código), a quién se le iba a enviar, de qué pantalla se vino, la
  // pestaña de su página y el reloj que suma el tiempo a la vista.
  var video_ = '', destinoInicial_ = '', volver_ = 'inicio', tabVideo_ = '', tiempo_ = null;
  var corto_ = false, verTodo_ = '', form3_ = null;   // «Menos de 2 min», «Ver los N» de un estante, la ruta del departamento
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
  // soporte se registran en el Intranet RLD. Desde la fase 2 la ruta del equipo se rinde dentro de
  // ese módulo (Mi ruta); «Por plataforma» queda fuera del menú para los cursos que no son de él.
  // Fase 2 (20-12): cinco entradas. Las cuatro primeras son una sola pantalla cada una.
  var AREAS = [
    // 29-12: lo primero del menú es el checklist de cada persona, con el número de obligatorios que le faltan.
    { id: 'formacion', nombre: 'Mis videos', icono: 'check', descripcion: 'Los que ya viste y los que te faltan', propia: true, vistas: [['formacion', 'Mis videos']] },
    { id: 'centro', nombre: 'Portada', icono: 'inicio', descripcion: 'Todo el material, por empresa', vistas: [['centro', 'Portada']] },
    { id: 'empresas', nombre: 'Empresas', icono: 'empresa', descripcion: 'El material de cada empresa', vistas: [] },
    // 28-12: el menú baja de 9 entradas (con 24 pantallas) a 7. Las áreas (Comercial, Marketing, Mascotas…),
    // Ideas, Comentarios y Contactos se abren desde la portada; Mis envíos, desde Videos (FUERA_MENU).
    { id: 'inicio', nombre: 'Buscar y enviar', icono: 'camara', descripcion: 'Busca un video y envíaselo a un cliente', vistas: [['inicio', 'Buscar y enviar']] },
    { id: 'control', nombre: 'Quién vio los videos', icono: 'ojo', descripcion: 'El avance de cada persona y de cada video', vistas: [['avance', 'Quién vio los videos']] },
    { id: 'porrevisar', nombre: 'Por revisar', icono: 'escudo', descripcion: 'Videos que esperan revisión', vistas: [['porrevisar', 'Por revisar']] },
    { id: 'config', nombre: 'Configuración', icono: 'ajustes', descripcion: 'Lo que falta, papelera, videos y quién ve qué', propia: true, vistas: [['completar', 'Por completar'], ['papelera', 'Papelera'], ['catalogo', 'Lista de videos'], ['clasificacion', 'Clasificación'], ['permisos', '¿Quién ve qué?'], ['revisores', 'Revisión de videos']] }
  ];
  // Pantallas que no están en el menú: se abren desde otra y el menú marca a la que pertenecen.
  var FUERA_MENU = { video: 'inicio', queenvio: 'inicio', envios: 'inicio', formplat: 'formacion', evaluaciones: 'avance',
    todo: 'centro', guardados: 'centro', comercial: 'centro', marketing: 'centro', mascotas: 'centro', capitulos: 'centro', fechas: 'centro', ideas: 'centro', opiniones: 'centro', contactos: 'centro' };
  // Los links de antes de la fase 2 abren la pantalla nueva que los reemplaza.
  var ANTES = { clientes: 'inicio', interno: 'inicio', explorar: 'inicio', induccion: 'formacion', certificados: 'formacion' };
  // Las pantallas que eran del departamento: quien entra por un link viejo va al módulo nuevo.
  var AL_DEPTO = { hoyplat: 'inicio', reporteplat: 'inicio', midia: 'equipo', bandejaped: 'inicio', nuevopedido: 'inicio', mispedidos: 'inicio', tipospedido: 'ajustes',
    plataformas: 'migracion', checklist: 'migracion', cruce: 'migracion', capacitaciones: 'inicio', soporte: 'inicio',
    matrizform: 'equipo', equipoform: 'equipo', practicantes: 'equipo', cursosplat: 'plataformas' };
  // «Por revisar»: quien administra, los revisores y quien tiene un video suyo observado.
  function veRevision() { var r = datos_ && datos_.revision; return admin() || !!(r && (r.soy_revisor || r.observadas)); }
  function pendRevision() { var r = datos_ && datos_.revision; return r ? (r.pendientes || 0) + (r.observadas || 0) : 0; }
  function vistaVisible(llave) { if (llave === 'marketing' || llave === 'contactos') return !!window.SigsoBiblioEspacios && SigsoBiblioEspacios.puede(llave === 'marketing' ? 'publicaciones' : 'contactos'); if (SOLO_ADMIN.indexOf(llave) !== -1) return admin(); if (ESPACIOS.indexOf(llave) !== -1) return true; if (llave === 'porrevisar') return veRevision(); return esPlat(llave) ? (soloEquipo(llave) ? vePlat() : true) : SOLO_ADMIN.indexOf(llave) !== -1 ? admin() : true; }
  function vistasDe(a) { return a.vistas.filter(function (v) { return vistaVisible(v[0]); }); }
  function areaDe(v) {
    if (v === 'empresa') return AREAS.filter(function (a) { return a.id === 'empresas'; })[0];
    if (FUERA_MENU[v]) v = FUERA_MENU[v];
    for (var i = 0; i < AREAS.length; i++) for (var j = 0; j < AREAS[i].vistas.length; j++) if (AREAS[i].vistas[j][0] === v) return AREAS[i];
    return AREAS.filter(function (a) { return a.id === 'centro'; })[0];
  }
  // La última vista abierta de cada área: volver a una pestaña deja la vista como estaba.
  var ultimaDe_ = {};

  // --- Árbol del sidebar ---------------------------------------------------------------
  function registrarArbol() {
    if (!window.SigsoNav) return;
    AREAS.filter(function (a) { return a.id === 'empresas'; })[0].vistas = window.SigsoBiblioCentro ? SigsoBiblioCentro.empresas().map(function (e) { return ['empresa:' + e[0], e[1]]; }) : [];
    SigsoNav.registrar('biblioteca', {
      // 2026-12-08: la Biblioteca pasa a ser el módulo del Departamento de Plataformas.
      // 2026-12-09: el árbol sigue las mismas áreas que las pestañas de la página.
      // E5 (17-12-2026): el módulo se llama «Clientes y plataformas».
      nombre: 'Biblioteca',
      submodulos: AREAS.filter(function (a) { return a.vistas.length; }).map(function (a) {
        return { id: a.id, nombre: a.nombre, icono: a.icono, descripcion: a.descripcion, plano: a.vistas.length === 1 ? true : false,
          items: a.vistas.map(function (v) {
            var it = { id: v[0], nombre: v[1] };
            var pend = v[0] === 'bandejaped' && window.SigsoPlatPedidos ? SigsoPlatPedidos.pendientes(ped_) : null;
            if (pend && pend.n) { it.badge = pend.n; it.tono = pend.tono; }
            if (v[0] === 'formacion' && faltanObl()) { it.badge = faltanObl(); it.tono = 'alerta'; }
            if (v[0] === 'porrevisar' && pendRevision()) { it.badge = pendRevision(); it.tono = 'alerta'; }
            if ((v[0] === 'ideas' || v[0] === 'opiniones') && window.SigsoBiblioEspacios && SigsoBiblioEspacios.pendientes(v[0])) { it.badge = SigsoBiblioEspacios.pendientes(v[0]); it.tono = 'alerta'; }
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
    if (esCentro(vista_)) return ''; // la portada y la empresa traen la suya
    var v = VISTAS[vista_], area = areaDe(vista_);
    var acciones = U.boton({ soloIcono: true, icono: 'tendencia', titulo: 'Actualizar', clase: 'js-bb-recargar' });
    if (vista_ === 'catalogo') acciones += U.boton({ texto: 'Importar planilla', icono: 'subir', variante: 'fantasma', clase: 'js-bb-importar' }) +
      U.boton({ texto: 'Subir un video', icono: 'nueva', variante: 'primario', clase: 'js-bb-nuevo' });
    if (esPlat(vista_) && modPlat(vista_)) acciones += modPlat(vista_).acciones(vista_, datPlat(vista_));
    // v4 (2026-12-09): las pestañas y vistas viven en la barra lateral (tres niveles);
    // la página solo dice dónde estás: «Plataformas · Clientes» y el nombre de la pantalla.
    var modulo = 'Biblioteca';
    var vs = vistasDe(area);
    var nombre = FUERA_MENU[vista_] ? v.titulo : vs.length > 1 ? (vs.filter(function (x) { return x[0] === vista_; })[0] || [0, v.titulo])[1] : area.nombre;
    var migas = modulo + (vs.length > 1 && area.nombre !== modulo ? ' · ' + area.nombre : '');
    // Fase 2: la página de un video lleva solo la ruta (el título va bajo el video) y el Inicio, en
    // vez de un subtítulo fijo, dice cuánto llevas.
    if (vista_ === 'video') return cabeceraVideo(acciones);
    if (vista_ === 'inicio') return '<header class="sx2-cabecera bb2-cab sx2-entra"><div class="sx2-cabecera__txt"><h1>Buscar y enviar videos</h1>' + (datos_ ? resumenInicio() : '') + '</div>' +
      '<div class="sx2-cabecera__acciones">' + U.boton({ texto: 'Mis envíos', icono: 'derivar', variante: 'fantasma', clase: 'js-bb-ir', datos: { vista: 'envios' } }) + acciones + '</div></header>';
    if (FUERA_MENU[vista_]) migas = '<button type="button" class="js-bb-ir" data-vista="' + FUERA_MENU[vista_] + '">' + modulo + ' · ' + U.esc(areaDe(vista_).nombre) + '</button>';
    else migas = U.esc(migas);
    // Plantilla 3.0 (2026-12-09): una pantalla puede dar su propia frase de cabecera (Hoy: «Hoy: 4
    // pedidos atrasados…»); entonces la cabecera va en franja petróleo.
    var propia = esPlat(vista_) && modPlat(vista_) && modPlat(vista_).titulo ? modPlat(vista_).titulo(vista_, datPlat(vista_)) : null;
    if (propia) return '<header class="sx2-cabecera p4-heroe sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + migas + ' · ' + U.esc(nombre) + '</span><h1>' + U.esc(propia.titulo) + '</h1>' +
      '<span class="bb3-sub">' + U.esc(propia.sub) + '</span></div><div class="sx2-cabecera__acciones">' + acciones + '</div></header>';
    // 27-12: la misma ruta que la portada y las empresas (Biblioteca › Configuración › Lista de videos).
    if (!esPlat(vista_)) {
      var ir = function (v2, t) { return '<button type="button" class="js-bb-ir" data-vista="' + v2 + '">' + U.esc(t) + '</button>' + U.ico('derecha', 12); };
      var medio = FUERA_MENU[vista_] ? ir(FUERA_MENU[vista_], areaDe(vista_).nombre) : vs.length > 1 ? '<span>' + U.esc(area.nombre) + '</span>' + U.ico('derecha', 12) : '';
      return '<header class="sx2-cabecera bb-cab3 sx2-entra"><div class="sx2-cabecera__txt"><nav class="bb-vp-migas" aria-label="Ruta">' + ir(window.SigsoBiblioCentro ? 'centro' : 'inicio', 'Biblioteca') + medio +
        '<span aria-current="page">' + U.esc(nombre) + '</span></nav><h1>' + U.esc(nombre) + '</h1><span class="bb3-sub">' + U.esc(v.sub) + '</span></div><div class="sx2-cabecera__acciones">' + acciones + '</div></header>';
    }
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">' + migas + '</span><h1>' + U.esc(nombre) + '</h1>' +
      '<span class="bb3-sub">' + U.esc(v.sub) + '</span></div><div class="sx2-cabecera__acciones">' + acciones + '</div></header>';
  }
  // Rapidez (2026-12-02): el servidor está lejos (~0,3 s por viaje). Cambiar de vista ya
  // no vuelve a pedir todo: se pinta al instante con lo que hay y solo se pide al
  // servidor lo que falta o lo que tiene más de un rato. «Actualizar» y cualquier
  // cambio (guardar, importar, permisos) sí traen todo de nuevo (cargar).
  var datosEn_ = 0, extraEn_ = {};
  var EXTRA = { centro: ['getCentroBiblioteca', {}], empresa: ['getCentroBiblioteca', {}], formacion: ['getMiRutaDepto', {}], clasificacion: ['getClasificacionBiblioteca', {}], porrevisar: ['getRevisionesBiblioteca', {}], revisores: ['getRevisoresBiblioteca', {}], avance: ['getAvanceBiblioteca', { dias: 90 }], envios: ['getMisEnviosBiblioteca', {}], permisos: ['getPermisosBiblioteca', {}],
    certificados: ['getMisCertificadosBiblioteca', {}], evaluaciones: ['getResultadosEvaluacionesBiblioteca', {}],
    plataformas: ['getPlataformas', {}], cruce: ['getPlataformas', {}], practicantes: ['getFormacionPlataformas', {}],
    capacitaciones: ['getCapacitacionesPlataformas', {}], soporte: ['getSoportePlataformas', {}],
    equipoform: ['getEquipoFormacionPlataformas', {}],
    formplat: ['getMiFormacionPlat', {}], matrizform: ['getMatrizFormacionPlat', {}], cursosplat: ['getCursosPlat', {}],
    midia: ['getPedidosPlataformas', {}], bandejaped: ['getPedidosPlataformas', {}], nuevopedido: ['getPedidosPlataformas', {}], mispedidos: ['getPedidosPlataformas', {}], tipospedido: ['getPedidosPlataformas', {}], hoyplat: ['getHoyPlataformas', {}], checklist: ['getChecklistPlataformas', {}], reporteplat: ['getReportePlataformas', {}] };
  ESPACIOS.forEach(function (v) { EXTRA[v] = ['getCentroBiblioteca', {}]; });
  var misCerts_ = null, resultados_ = null;
  function guardarExtra(v, r) {
    var d = r && r.ok ? r.data : { error: (r && r.message) || 'No se pudo cargar.' };
    if (esCentro(v)) { SigsoBiblioCentro.recibir(d); if (window.SigsoBiblioEspacios) SigsoBiblioEspacios.cargar().then(function () { if (esCentro(vista_) && document.querySelector('#biblioteca-v2 .bc') && !document.querySelector('#biblioteca-v2 .js-bc-busca:focus')) pintar(true); }); extraEn_.centro = extraEn_.empresa = Date.now(); ESPACIOS.forEach(function (x) { extraEn_[x] = Date.now(); }); registrarArbol(); if (window.SigsoShell && SigsoShell.refrescarArbol) SigsoShell.refrescarArbol(); return; }
    if (v === 'formacion') form3_ = d;
    else if (v === 'clasificacion') { clas_ = d; clasEdit_ = {}; }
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
  function tieneExtra(v) { return esCentro(v) ? !!SigsoBiblioCentro.datos() : esPlat(v) ? !!datPlat(v) : v === 'formacion' ? !!form3_ : v === 'clasificacion' ? !!clas_ : v === 'porrevisar' ? !!rev_ : v === 'revisores' ? !!revisores_ : v === 'avance' ? !!avance_ : v === 'envios' ? !!misEnvios_ : v === 'permisos' ? !!permisos_ : v === 'certificados' ? !!misCerts_ : v === 'evaluaciones' ? !!resultados_ : true; }
  function mostrarVista() {
    if (!datos_ || !document.getElementById('biblioteca-v2')) { cargar(false); return; }
    pintar(true);
    window.scrollTo(0, 0);
    var v = vista_, t = turno_;
    var viejo = Date.now() - datosEn_ > 120000;
    var faltaExtra = EXTRA[v] && !(v === 'formacion' && !vePlat()) && (!tieneExtra(v) || Date.now() - (extraEn_[v] || 0) > 60000);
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
    if (esCentro(vista_)) pedidos.push(api('getCentroBiblioteca', {}));
    if (vista_ === 'avance') pedidos.push(api('getAvanceBiblioteca', { dias: 90 }));
    if (vista_ === 'porrevisar') pedidos.push(api('getRevisionesBiblioteca', {}));
    if (vista_ === 'revisores') pedidos.push(api('getRevisoresBiblioteca', {}));
    if (vista_ === 'envios') pedidos.push(api('getMisEnviosBiblioteca', {}));
    if (vista_ === 'permisos') pedidos.push(api('getPermisosBiblioteca', {}));
    if (vista_ === 'certificados') pedidos.push(api('getMisCertificadosBiblioteca', {}));
    if (vista_ === 'evaluaciones') pedidos.push(api('getResultadosEvaluacionesBiblioteca', {}));
    if (vista_ === 'clasificacion') pedidos.push(api('getClasificacionBiblioteca', {}));
    if (vista_ === 'formacion' && (!datos_ || vePlat())) pedidos.push(api('getMiRutaDepto', {}));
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
      if (SOLO_ADMIN.indexOf(vista_) !== -1 && !admin()) vista_ = 'inicio';
      if (vista_ === 'porrevisar' && !veRevision()) vista_ = 'inicio';
      if (soloEquipo(vista_) && !vePlat()) { vista_ = 'inicio'; r.length = 1; if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_); }
      // Fase 2: todos parten en el Inicio; el día del departamento está en su módulo.
      var alChecklist = porDefecto_ && vista_ === 'centro' && faltanObl() > 0;
      porDefecto_ = false;
      pintarFaltan();
      if (r[1]) guardarExtra(vista_, r[1]);
      // 29-12: quien tiene obligatorios pendientes entra directo a su lista (la portada sigue en el menú).
      if (alChecklist) { irA('formacion'); return; }
      pintar(!!silencioso);
      // Entró directo a otra pantalla: la lista de empresas del menú se trae después, sin hacer esperar.
      if (window.SigsoBiblioCentro && !SigsoBiblioCentro.datos()) api('getCentroBiblioteca', {}).then(function (q) { if (q && q.ok && !SigsoBiblioCentro.datos()) guardarExtra('centro', q); });
    });
  }
  function pintar(silencioso) {
    var c = contenedor();
    if (!c || !datos_) return;
    var y = window.scrollY;
    // El mismo video ya en pantalla: se repinta lo de alrededor sin tocar el reproductor (que
    // volvería a partir) ni lo que la persona escribió en «Enviar al cliente».
    if (vista_ === 'video' && repintarVideo()) return;
    var cuerpo = esCentro(vista_) ? SigsoBiblioCentro.html(vista_) : esPlat(vista_) ? (modPlat(vista_) ? modPlat(vista_).html(vista_, datPlat(vista_)) : '') : vista_ === 'evaluaciones' ? vistaEvaluaciones() :
      vista_ === 'video' ? vistaVideo() : vista_ === 'formacion' ? vistaFormacion() :
      vista_ === 'queenvio' ? vistaQueEnvio() : vista_ === 'envios' ? vistaEnvios() : vista_ === 'permisos' ? vistaPermisos() : vista_ === 'catalogo' ? vistaCatalogo() : vista_ === 'clasificacion' ? vistaClasificacion() : vista_ === 'avance' ? vistaAvance() : vista_ === 'porrevisar' ? vistaPorRevisar() : vista_ === 'revisores' ? vistaRevisores() : vistaInicio();
    c.innerHTML = '<div class="sx2-pagina bb' + (vista_ === 'video' ? ' bb-vp-pagina' : '') + '">' + cabecera() + cuerpo + '</div>' + barraSeleccion();
    if (silencioso) { c.querySelectorAll('.sx2-entra').forEach(function (el) { el.style.animation = 'none'; }); window.scrollTo(0, y); }
    U.animar(c);
    if (vista_ === 'video') empezarVideo();
    if (pendiente_ && (!esPlat(vista_) || datPlat(vista_))) revisarPendiente();
  }

  // --- Piezas ---------------------------------------------------------------------------
  // Fase 2 (20-12): todo el material está en el Inicio, en estantes: uno por marca con lo que se
  // envía a clientes, uno de procesos internos y uno de redes sociales (ver estantes()).
  var NOMBRE_EMPRESA = { 'GDE': 'GDE', 'RLD': 'RLD · Gestión Integral', 'HomePymes Digital': 'HomePymes Digital', 'AyB': 'AyB Servicios Agrícolas', 'Vida de Contratistas': 'Vida de Contratistas', 'Interno': 'Procesos internos' };
  var GRUPO_POR_TIPO = { comercial: 'Videos comerciales', capacitacion: 'Tutoriales y capacitación', soporte: 'Cápsulas (videos cortos)', curso: 'Cursos web', redes: 'Reels para redes sociales', interno: 'Procesos internos' };
  // Orden de los grupos dentro de una plataforma: lo que más se usa primero.
  var ORDEN_TIPO = ['comercial', 'capacitacion', 'soporte', 'curso', 'interno', 'redes'];
  var ICO_PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.4-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>';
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
  // Portada propia (fase 1): color de la marca, la marca y un título corto. Es el respaldo de la
  // imagen real del video (imagenPortada), que se pone encima cuando sirve.
  function portada(m) {
    return '<span class="bb-tarjeta__fondo bb-portada' + (m.vertical ? ' bb-portada--vertical' : '') + '" aria-hidden="true">' +
      '<span class="bb-portada__marca">' + U.esc(m.marca_nombre || m.empresa) + '</span>' +
      '<strong class="bb-portada__titulo">' + U.esc(tituloCorto(m.titulo)) + '</strong>' +
      '<span class="bb-portada__cod">' + U.esc(m.codigo) + (m.vertical ? ' · vertical' : '') + '</span></span>';
  }

  // Imagen real del video en la tarjeta (23-12). Drive entrega el primer cuadro, que en varios videos
  // sale en blanco, oscuro o con una cuenta regresiva. Por eso, en este orden:
  //   1. un cuadro elegido a mano (assets/biblioteca/portadas/CODIGO.jpg), solo de videos que se
  //      comparten, o la carátula sin datos de uno interno (este sitio es público). El número es la versión
  //      del video: si se registra una nueva, el cuadro deja de usarse;
  //   2. la imagen de Drive, si se distingue algo en ella;
  //   3. la portada de color de siempre.
  var PORTADA_ELEGIDA = { 'GDE-04': 1, 'GDE-05': 1, 'GDE-06': 1, 'GDE-13': 2, 'GDE-14': 2, 'GDE-R2': 1, 'GDE-M03': 1, 'HP-02': 2, 'HP-03': 2, 'INT-11': 1 };
  for (var nS = 1; nS <= 20; nS++) PORTADA_ELEGIDA['GDE-S' + (nS < 10 ? '0' : '') + nS] = 1;
  var CONTRASTE_MINIMO = 22; // las vacías miden 0 a 20; las que se entienden, de 22 hacia arriba
  var imagenSirve_ = {};     // url → true / false, para no medir de nuevo en cada pintada
  function imagenPortada(m) {
    var elegida = PORTADA_ELEGIDA[m.codigo] && PORTADA_ELEGIDA[m.codigo] === (m.version || 1);
    var url = elegida ? 'assets/biblioteca/portadas/' + m.codigo + '.jpg' : m.miniatura;
    if (!url || imagenSirve_[url] === false) return '';
    return '<img class="bb2-card__img' + (imagenSirve_[url] ? ' ok' : '') + '" src="' + U.esc(url) + '" alt="" loading="lazy" decoding="async" draggable="false"' +
      (elegida ? ' data-elegida="1"' : ' crossorigin="anonymous" referrerpolicy="no-referrer"') + ' />';
  }
  // Cuánto varía la luz en la parte de la imagen que se ve en la tarjeta (desviación estándar, 0 a 127).
  function contraste(img) {
    var c = document.createElement('canvas'), W = img.naturalWidth, H = img.naturalHeight, h = Math.min(H, W * 9 / 16);
    c.width = 48; c.height = 27;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, (H - h) / 2, W, h, 0, 0, 48, 27);
    var d = x.getImageData(0, 0, 48, 27).data, n = d.length / 4, suma = 0, suma2 = 0;
    for (var i = 0; i < d.length; i += 4) { var l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; suma += l; suma2 += l * l; }
    return Math.sqrt(Math.max(0, suma2 / n - (suma / n) * (suma / n)));
  }
  function imagenLista(ev) {
    var img = ev.target;
    if (!img || !img.classList || !img.classList.contains('bb2-card__img')) return;
    var url = img.getAttribute('src'), sirve = ev.type === 'load';
    if (sirve && !img.hasAttribute('data-elegida') && imagenSirve_[url] === undefined) {
      try { sirve = contraste(img) >= CONTRASTE_MINIMO; } catch (e) { sirve = false; }
    }
    // Un corte de red no la descarta para siempre: solo se recuerda lo que se alcanzó a medir.
    if (ev.type === 'load') imagenSirve_[url] = sirve;
    if (sirve) img.classList.add('ok'); else img.remove();
  }
  // «load» y «error» de una imagen no suben por la página: se escuchan en la captura.
  document.addEventListener('load', imagenLista, true);
  document.addEventListener('error', imagenLista, true);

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
  // --- Inicio (fase 2, 20-12) ------------------------------------------------------------------
  // Una sola entrada para todo el material: arriba el buscador y los tres filtros en una fila;
  // abajo estantes que se recorren de lado (lo que dejaste a medias, tu inducción, lo nuevo, lo más
  // enviado, una marca por estante, lo interno y lo de redes). Al buscar, filtrar o abrir «Ver los
  // N», los estantes dan paso a una grilla con todo lo que calza.
  function minus(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }
  function unico(lista) { return lista.filter(function (x, i) { return x && lista.indexOf(x) === i; }); }
  // Duración en segundos («2:42», «1:02:03», «45 s», «3 min»), para «Menos de 2 min».
  function segDe(m) {
    var s = String((m && m.duracion) || '').trim().toLowerCase(), r;
    if ((r = /^(\d+):(\d{1,2}):(\d{2})$/.exec(s))) return +r[1] * 3600 + +r[2] * 60 + +r[3];
    if ((r = /^(\d+):(\d{2})$/.exec(s))) return +r[1] * 60 + +r[2];
    var min = /(\d+)\s*min/.exec(s), seg = /(\d+)\s*s(?:eg)?\b/.exec(s);
    return (min ? +min[1] * 60 : 0) + (seg ? +seg[1] : 0);
  }
  function esCorto(m) { var s = segDe(m); return s > 0 && s < 120; }
  // Orden de todo el material: marca (la lista cerrada), tipo (lo comercial primero) y código.
  function ordenMaterial(a, b) {
    var mk = listaClasif('marcas').map(function (x) { return x[0]; });
    var ma = mk.indexOf(a.marca), mb = mk.indexOf(b.marca);
    if (ma !== mb) return (ma === -1 ? 99 : ma) - (mb === -1 ? 99 : mb);
    var ta = ORDEN_TIPO.indexOf(a.tipo), tb = ORDEN_TIPO.indexOf(b.tipo);
    if (ta !== tb) return (ta === -1 ? 99 : ta) - (tb === -1 ? 99 : tb);
    return numCodigo(a, b);
  }
  function esRedes(m) { return m.uso === 'redes' || m.tipo === 'redes'; }
  function esDeCliente(m) { return !esRedes(m) && m.uso !== 'interno' && !esInterno(m); }
  // Los estantes del Inicio, en orden. Un estante vacío no se muestra.
  function estantes() {
    var todos = activos().slice().sort(ordenMaterial), e = [];
    var siguiendo = todos.filter(function (m) { return m.link && cuentaEnContador(m) && m.nivel !== 'CONFIRMADO' && (m.nivel === 'VISTO' || (m.segundos || 0) > 0); })
      .sort(function (a, b) { return (b.nivel === 'VISTO') - (a.nivel === 'VISTO') || (b.segundos || 0) - (a.segundos || 0); });
    if (siguiendo.length) e.push({ id: 'seguir', titulo: 'Sigue viendo', sub: 'Los empezaste y falta que confirmes que los viste', lista: siguiendo });
    var ind = todos.filter(function (m) { return m.obligatorio && !m.visto; });
    if (ind.length) e.push({ id: 'induccion', titulo: 'Te faltan estos obligatorios', sub: 'Para todo el equipo', lista: ind, ir: 'formacion' });
    var nuevos = todos.filter(function (m) { return m.reciente || m.version_nueva; });
    if (nuevos.length) e.push({ id: 'nuevos', titulo: 'Nuevos para ti', sub: 'Recién agregados o con versión nueva', lista: nuevos });
    var enviados = todos.filter(function (m) { return m.se_comparte && m.envios_equipo > 0; }).sort(function (a, b) { return b.envios_equipo - a.envios_equipo; });
    if (enviados.length >= 3) e.push({ id: 'enviados', titulo: 'Lo más enviado', sub: 'Lo que más comparte el equipo (90 días)', lista: enviados.slice(0, 12) });
    var conocidas = listaClasif('marcas').map(function (x) { return x[0]; });
    listaClasif('marcas').forEach(function (mk) {
      var l = todos.filter(function (m) { return m.marca === mk[0] && esDeCliente(m); });
      if (l.length) e.push({ id: 'marca:' + mk[0], titulo: mk[1], lista: l, clase: CLASE_MARCA[mk[0]] });
    });
    var otros = todos.filter(function (m) { return esDeCliente(m) && conocidas.indexOf(m.marca) === -1; });
    if (otros.length) e.push({ id: 'otros', titulo: 'Otros', lista: otros });
    var internos = todos.filter(function (m) { return !esDeCliente(m) && !esRedes(m); });
    if (internos.length) e.push({ id: 'interno', titulo: 'Procesos internos', sub: 'Solo para el equipo: no se envían a clientes', lista: internos });
    var redes = todos.filter(esRedes);
    if (redes.length) e.push({ id: 'redes', titulo: 'Redes sociales', sub: 'Los publica Marketing', lista: redes });
    return e;
  }
  // Sobre la portada van solo dos marcas: la de la empresa (en la portada) y un estado.
  function estadoTarjeta(m) {
    if (m.en_revision) return [m.en_revision === 'OBSERVADO' ? 'Observado' : 'En revisión', 'alerta'];
    if (m.version_nueva) return ['Versión nueva', 'nuevo'];
    if (m.obligatorio && !m.visto) return ['Obligatorio', 'info'];
    if (m.reciente) return ['Nuevo', 'nuevo'];
    if (m.version > 1) return ['v' + m.version, 'neutro'];
    return null;
  }
  // Cuánto viste (la barra fina bajo la portada): 100 cuando quedó la constancia.
  function avanceDe(m) {
    if (m.nivel === 'CONFIRMADO' && !m.version_nueva) return 100;
    return Math.min(99, Math.round(100 * (m.segundos || 0) / (m.umbral || 60)));
  }
  function paraQuien(m) { var p = m.para_quien_nombre || m.publico || ''; return p ? 'Para ' + minus(p) : (m.uso_nombre || ''); }
  function linkVideo(m) { return '#/biblioteca/' + encodeURIComponent('video:' + m.codigo); }
  // La tarjeta: toda ella abre el video. Enviar, copiar y elegir aparecen al pasar el mouse.
  function tarjeta2(m) {
    var est = estadoTarjeta(m), av = avanceDe(m), elegido = sel_.indexOf(m.material_id) !== -1;
    return '<article class="bb2-card bb-c--' + claseM(m) + (elegido ? ' es-elegida' : '') + (m.se_comparte ? '' : ' es-interna') + '" role="listitem" data-bb="' + U.esc(m.material_id) + '">' +
      '<a class="bb2-card__abrir js-bb-ver" href="' + linkVideo(m) + '">' +
        '<span class="bb2-card__portada">' + portada(m) + imagenPortada(m) +
          (est ? '<span class="bb2-card__estado bb2-card__estado--' + est[1] + '">' + U.esc(est[0]) + '</span>' : '') +
          (m.duracion ? '<span class="bb2-card__dur">' + U.esc(m.duracion) + '</span>' : '') +
          (av ? '<span class="bb2-card__avance' + (av === 100 ? ' es-visto' : '') + '" aria-hidden="true"><i style="width:' + av + '%"></i></span>' : '') +
        '</span>' +
        '<span class="bb2-card__titulo">' + U.esc(m.titulo) + '</span>' +
        '<span class="bb2-card__para">' + (av === 100 ? '<span class="bb2-card__visto">' + U.ico('check', 12) + ' Visto</span>' : '') + U.esc(paraQuien(m)) + '</span>' +
      '</a>' +
      (m.se_comparte ? '<div class="bb2-card__acc">' +
        U.boton({ soloIcono: true, icono: 'comentario', titulo: 'Enviar por WhatsApp', sm: true, clase: 'js-bb-wsp' }) +
        U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar link', sm: true, clase: 'js-bb-copiar' }) +
        '<label class="bb2-card__sel" title="Elegir para enviar junto con otros"><input type="checkbox" class="js-bb-sel"' + (elegido ? ' checked' : '') + ' aria-label="' + U.esc('Elegir ' + m.titulo) + '" /></label></div>' : '') +
      '</article>';
  }
  function estanteHtml(e, i) {
    var n = e.lista.length;
    var mas = e.ir ? '<button type="button" class="sx2-enlace js-bb-ir" data-vista="' + e.ir + '">Ver en Mis videos' + U.ico('derecha', 14) + '</button>'
      : n > 4 ? '<button type="button" class="sx2-enlace js-bb-estante" data-id="' + U.esc(e.id) + '">Ver los ' + n + U.ico('derecha', 14) + '</button>' : '';
    var flechas = n > 4 ? '<span class="bb2-flechas">' + U.boton({ soloIcono: true, icono: 'izquierda', titulo: 'Anteriores', sm: true, variante: 'fantasma', clase: 'js-bb-desliza', datos: { dir: -1 } }) +
      U.boton({ soloIcono: true, icono: 'derecha', titulo: 'Siguientes', sm: true, variante: 'fantasma', clase: 'js-bb-desliza', datos: { dir: 1 } }) + '</span>' : '';
    return '<section class="bb2-estante sx2-entra' + (e.clase ? ' bb-c--' + e.clase + ' bb2-estante--marca' : '') + '" style="--i:' + Math.min(i + 2, 9) + '" aria-label="' + U.esc(e.titulo) + '">' +
      '<header class="bb2-estante__cab"><div class="bb2-estante__tit"><h2>' + U.esc(e.titulo) + '<span class="bb2-n">' + n + '</span></h2>' +
        (e.sub ? '<span class="bb2-estante__sub">' + U.esc(e.sub) + '</span>' : '') + '</div>' +
        '<div class="bb2-estante__acc">' + mas + flechas + '</div></header>' +
      '<div class="bb2-estante__fila" role="list">' + e.lista.slice(0, 16).map(tarjeta2).join('') + '</div></section>';
  }
  function hayFiltros2() { return !!(filtroMarca_ || filtroUso_ || filtroQuien_ || corto_ || busca_.trim()); }
  function enGrilla() { return hayFiltros2() || !!verTodo_; }
  function estanteAbierto() { return verTodo_ ? estantes().filter(function (e) { return e.id === verTodo_; })[0] || null : null; }
  // Lo que calza con la búsqueda y los filtros (dentro del estante abierto, si hay uno).
  function filtrados2() {
    var q = normal(busca_.trim()), e = estanteAbierto();
    return (e ? e.lista : activos().slice().sort(ordenMaterial)).filter(function (m) {
      if (filtroMarca_ && m.marca !== filtroMarca_) return false;
      if (filtroUso_ && m.uso !== filtroUso_) return false;
      if (filtroQuien_ && m.para_quien !== filtroQuien_) return false;
      if (corto_ && !esCorto(m)) return false;
      if (!q) return true;
      return normal([m.codigo, m.titulo, m.publico, m.cuando, m.marca_nombre || m.empresa, m.uso_nombre, m.para_quien_nombre, m.rubro_nombre, m.grupo,
        m.enviar_a, m.resumen, (m.claves || []).join(' ')].join(' ')).indexOf(q) !== -1;
    });
  }
  // Un filtro como una píldora con su lista: solo las opciones que existen, en una sola fila.
  function pildora(campo, etiqueta, opciones, valor) {
    var base = activos();
    var ops = opciones.filter(function (o) { return base.some(function (m) { return m[campo] === o[0]; }); });
    if (ops.length < 2) return '';
    return '<label class="bb2-pill' + (valor ? ' es-activo' : '') + '"><span class="sx2-oculto-visual">' + U.esc(etiqueta) + '</span>' +
      '<select class="js-bb-pill" data-f="' + campo + '"><option value="">' + U.esc(etiqueta) + '</option>' +
      ops.map(function (o) { return '<option value="' + U.esc(o[0]) + '"' + (o[0] === valor ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>'; }).join('') +
      '</select>' + U.ico('abajo', 14) + '</label>';
  }
  function barraInicio() {
    return '<div class="bb2-barra sx2-entra" style="--i:1">' +
      '<label class="bb-buscar bb2-buscar">' + U.ico('lupa', 16) + '<span class="sx2-oculto-visual">Buscar</span>' +
        '<input type="search" id="bb-busca" class="js-bb-busca" placeholder="Busca un tema, una pregunta del cliente o un código" value="' + U.esc(busca_) + '" autocomplete="off" /></label>' +
      '<div class="bb2-barra__filtros" role="group" aria-label="Filtros">' +
        pildora('marca', 'Marca', listaClasif('marcas'), filtroMarca_) +
        pildora('uso', 'Para qué sirve', listaClasif('usos'), filtroUso_) +
        pildora('para_quien', 'Para quién', listaClasif('para_quien'), filtroQuien_) +
        '<button type="button" class="bb2-pill bb2-pill--sw js-bb-corto' + (corto_ ? ' es-activo' : '') + '" aria-pressed="' + corto_ + '">' + U.ico('reloj', 14) + 'Menos de 2 min</button>' +
        '<button type="button" class="sx2-enlace bb2-limpiar js-bb-limpiar"' + (hayFiltros2() ? '' : ' hidden') + '>Limpiar</button>' +
        '<button type="button" class="bb2-asistente js-bb-ir" data-vista="queenvio">' + U.ico('bombilla', 15) + '<span>¿Qué le envío?</span></button>' +
      '</div></div>';
  }
  // La línea bajo «Biblioteca»: cuánto llevas, lo nuevo y la inducción si falta.
  function resumenInicio() {
    var cont = datos_.contador || {}, ind = datos_.induccion || {}, partes = [];
    if (cont.total) partes.push('<span>Llevas <b>' + cont.confirmados + ' de ' + cont.total + '</b> videos' +
      (cont.nuevos ? ' · <b>' + cont.nuevos + '</b> ' + (cont.nuevos === 1 ? 'nuevo' : 'nuevos') + ' para ti' : '') + '</span>');
    if (ind.total && !ind.completa) partes.push('<button type="button" class="sx2-enlace js-bb-ir" data-vista="formacion">Obligatorios: ' + (ind.vistos || 0) + ' de ' + ind.total + U.ico('derecha', 13) + '</button>');
    return '<p class="bb2-cab__sub">' + (partes.length ? partes.join('<i aria-hidden="true">·</i>') : U.esc(VISTAS.inicio.sub)) + '</p>';
  }
  function cuerpoInicio() {
    if (enGrilla()) return grillaInicio();
    return estantes().map(estanteHtml).join('') +
      '<p class="bb2-pie">' + U.ico('check', 13) + ' Envía siempre el link de aquí: así el cliente ve la última versión. Por WhatsApp va la versión liviana cuando existe.</p>';
  }
  function grillaInicio() {
    var lista = filtrados2(), e = estanteAbierto(), q = busca_.trim();
    var cab = '<div class="bb2-res__cab"><button type="button" class="sx2-enlace js-bb-inicio">' + U.ico('izquierda', 14) + 'Volver al inicio</button>' +
      '<h2>' + U.esc(e ? e.titulo : q ? 'Resultados de «' + q + '»' : 'Resultados') + '<span class="bb2-n" id="bb-contador" aria-live="polite">' + lista.length + '</span></h2></div>';
    if (!lista.length) return cab + U.card({ cuerpo: U.vacio({ icono: 'lupa', titulo: 'Nada coincide', texto: 'Prueba con otra palabra o quita un filtro.',
      accion: U.boton({ texto: 'Limpiar filtros', icono: 'equis', clase: 'js-bb-limpiar' }) }) });
    return cab + '<div class="bb2-grilla" role="list">' + lista.map(tarjeta2).join('') + '</div>';
  }
  function vistaInicio() {
    var todos = activos();
    if (!todos.length) {
      return U.card({ i: 1, cuerpo: U.vacio({ icono: 'libro', titulo: 'La biblioteca está vacía',
        texto: admin() ? 'Importa la planilla «Catalogo de videos oficiales.xlsx» para cargar todo el material de una vez.' : 'Marketing está cargando el material. Vuelve pronto.',
        accion: admin() ? U.boton({ texto: 'Ir al catálogo', icono: 'ajustes', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'catalogo' } }) : '' }) });
    }
    // Un filtro que ya no tiene videos (cambió el catálogo o el acceso) se suelta solo.
    if (filtroMarca_ && !todos.some(function (m) { return m.marca === filtroMarca_; })) filtroMarca_ = '';
    if (filtroUso_ && !todos.some(function (m) { return m.uso === filtroUso_; })) filtroUso_ = '';
    if (filtroQuien_ && !todos.some(function (m) { return m.para_quien === filtroQuien_; })) filtroQuien_ = '';
    if (verTodo_ && !estanteAbierto()) verTodo_ = '';
    return barraInicio() + '<div id="bb-resultados" class="bb2-resultados">' + cuerpoInicio() + '</div>';
  }
  // Al escribir solo cambian los resultados: el buscador no pierde el foco ni lo escrito.
  function repintarResultados() {
    var r = document.getElementById('bb-resultados');
    if (!r || vista_ !== 'inicio') { pintar(true); return; }
    r.innerHTML = cuerpoInicio();
    var x = document.querySelector('#biblioteca-v2 .bb2-limpiar'); if (x) x.hidden = !hayFiltros2();
  }

  // --- La página de cada video (fase 2) ----------------------------------------------------------
  // El video a dos tercios del ancho (los verticales, en un marco de teléfono); al lado, «Enviar al
  // cliente» y para quién es; debajo, cuánto llevas visto y las pestañas De qué trata, Qué decir si
  // preguntan, Versiones y Evaluación. Tiene su propio link: #/biblioteca/video:GDE-14.
  function nombreDeVista(v) { return v === 'centro' ? 'la portada' : ESPACIOS.indexOf(v) !== -1 ? VISTAS[v].titulo : v === 'empresa' ? 'la empresa' : FUERA_MENU[v] && VISTAS[v] ? VISTAS[v].titulo : areaDe(v).nombre; }
  function cabeceraVideo(acciones) {
    var m = porCodigo(video_);
    var atras = volver_ && volver_ !== 'video' && volver_ !== 'inicio' ? volver_ : '';
    return '<header class="sx2-cabecera bb-vp-cab sx2-entra"><nav class="sx2-cabecera__migas bb-vp-migas" aria-label="Ruta">' +
      '<button type="button" class="js-bb-ir" data-vista="inicio">Videos</button>' +
      (m && m.marca_nombre ? U.ico('derecha', 12) + '<button type="button" class="js-bb-marca" data-v="' + U.esc(m.marca) + '">' + U.esc(m.marca_nombre) + '</button>' : '') +
      (m ? U.ico('derecha', 12) + '<span aria-current="page">' + U.esc(tituloCorto(m.titulo)) + '</span>' : '') + '</nav>' +
      '<div class="sx2-cabecera__acciones">' + (m && window.SigsoBiblioEspacios && SigsoBiblioEspacios.datos() ? U.boton({ texto: 'Comentar', icono: 'comentario', variante: 'fantasma', sm: true, clase: 'js-bce-comentar' }) : '') + (atras ? U.boton({ texto: 'Volver a ' + nombreDeVista(atras), icono: 'izquierda', variante: 'fantasma', sm: true, clase: 'js-bb-ir', datos: { vista: atras } }) : '') +
      acciones + '</div></header>';
  }
  function videoAbierto() {
    var m = porCodigo(video_);
    if (!m || ((m.estado === 'RETIRADO' || m.estado === 'NO_ENCONTRADO') && !admin())) return null;
    return m;
  }
  function vistaVideo() {
    var m = videoAbierto();
    if (!m) return U.card({ i: 1, cuerpo: U.vacio({ icono: 'libro', titulo: 'Ese video no está disponible',
      texto: 'Puede que lo hayan retirado, que su código haya cambiado o que no esté abierto para tu cuenta.',
      accion: U.boton({ texto: 'Ir a la Biblioteca', icono: 'inicio', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'inicio' } }) }) });
    return '<div class="bb-vp bb-c--' + claseM(m) + '" data-bb="' + U.esc(m.material_id) + '">' +
      '<div class="bb-vp__main">' + reproductor(m) + '<div id="bb-vp-info" class="bb-vp__info">' + infoVideo(m) + '</div></div>' +
      '<aside class="bb-vp__lado" aria-label="Enviar y para quién">' + enviarVideo(m) + '<div id="bb-vp-quien">' + quienVideo(m) + '</div></aside></div>';
  }
  function reproductor(m) {
    if (!m.vista_previa) return '<div class="bb-vp__player bb-vp__player--sin"><div class="bb-vp__marco">' + portada(m) + '</div>' +
      (m.link ? '<a class="sx2-boton sx2-boton--primario bb-vp__abrir" href="' + U.esc(m.link) + '" target="_blank" rel="noopener">' + U.ico('enlace', 16) + 'Abrir el video</a>'
        : '<p class="bb-vp__sinlink">' + U.ico('candado', 16) + ' Todavía sin link: pídelo a Marketing.</p>') + '</div>';
    return '<div id="bb-player" class="bb-vp__player' + (m.vertical ? ' bb-vp__player--vertical' : '') + '" data-cod="' + U.esc(m.codigo) + '"><div class="bb-vp__marco">' +
      '<iframe src="' + U.esc(m.vista_previa) + '" title="' + U.esc(m.titulo) + '" allow="autoplay; fullscreen" allowfullscreen></iframe></div></div>';
  }
  function tabsVideo(m) {
    var t = [];
    if (m.resumen || (m.claves || []).length || bloqueFamilia(m) || m.formato || m.nota) t.push(['trata', 'De qué trata']);
    if (m.respaldo) t.push(['decir', 'Qué decir si preguntan']);
    if ((m.versiones || []).length > 1) t.push(['versiones', 'Versiones (' + m.versiones.length + ')']);
    if (m.evaluacion) t.push(['eval', 'Evaluación']);
    return t;
  }
  function contenidoTab(m, tab) {
    if (tab === 'decir') return '<p class="bb-vp__texto">' + U.esc(m.respaldo) + '</p>';
    if (tab === 'versiones') return (m.versiones[0] && m.versiones[0].cambios ? '<section class="bb-bloque bb-bloque--nuevo"><h3>' + U.ico('destello', 14) + ' Lo nuevo en la versión ' + m.version + '</h3><p>' + U.esc(m.versiones[0].cambios) + '</p></section>' : '') + historial(m);
    if (tab === 'eval') return bloqueEvaluacion(m);
    return (m.resumen ? '<p class="bb-vp__texto">' + U.esc(m.resumen) + '</p>' : '') +
      ((m.claves || []).length ? '<h3 class="bb-vp__h3">Lo que dice</h3><ul class="bb-claves">' + m.claves.map(function (c) { return '<li>' + U.esc(c) + '</li>'; }).join('') + '</ul>' : '') +
      bloqueFamilia(m) +
      (m.formato || m.creado_en || m.nota ? '<dl class="bb-ficha">' + (m.formato ? '<dt>Formato</dt><dd>' + U.esc(m.formato) + '</dd>' : '') +
        (m.creado_en ? '<dt>En la biblioteca desde</dt><dd>' + U.esc(fechaCorta(m.creado_en)) + '</dd>' : '') + (m.nota ? '<dt>Nota</dt><dd>' + U.esc(m.nota) + '</dd>' : '') + '</dl>' : '');
  }
  function infoVideo(m) {
    var tabs = tabsVideo(m), v0 = m.versiones && m.versiones[0];
    if (!tabs.some(function (t) { return t[0] === tabVideo_; })) tabVideo_ = tabs.length ? tabs[0][0] : '';
    var est = ESTADO[m.estado];
    return '<div class="bb-vp__cabeza"><h1 class="bb-vp__h1">' + U.esc(m.titulo) + '</h1>' +
        '<p class="bb-vp__meta">' + chipEmpresa(m) + '<span class="bb-mono">' + U.esc(m.codigo) + '</span>' + (m.duracion ? '<span>' + U.esc(m.duracion) + '</span>' : '') +
          '<span>Versión ' + (m.version || 1) + (v0 && v0.fecha ? ' · ' + U.esc(v0.fecha) : m.version_fecha ? ' · ' + U.esc(m.version_fecha) : '') + '</span>' +
          (m.uso_nombre ? '<span>' + U.esc(m.uso_nombre) + '</span>' : '') +
          (m.en_revision ? U.badge(m.en_revision === 'OBSERVADO' ? 'Observado' : 'En revisión', m.en_revision === 'OBSERVADO' ? 'critico' : 'alerta') : '') +
          (est && m.estado !== 'VIGENTE' && m.estado !== 'INTERNO' ? U.badge(est[0], est[1]) : '') + '</p></div>' +
      (m.link && cuentaEnContador(m) ? '<section class="bb-vp__constancia" id="bb-constancia" aria-live="polite">' + constancia2(m) + '</section>' : '') +
      (tabs.length ? '<div class="sx2-tabs bb-vp__tabs" role="tablist" aria-label="Sobre este video">' + tabs.map(function (t) {
        return '<button type="button" role="tab" class="sx2-tabs__op js-bb-tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === tabVideo_) + '">' + U.esc(t[1]) + '</button>';
      }).join('') + '</div><div class="bb-vp__tab" role="tabpanel">' + contenidoTab(m, tabVideo_) + '</div>' : '') +
      siguienteHtml(m) +
      (admin() ? '<div class="bb-vp__admin">' + U.boton({ texto: 'Editar la ficha', icono: 'editar', sm: true, variante: 'fantasma', clase: 'js-bb-editar' }) +
        U.boton({ texto: 'Registrar nueva versión', icono: 'mas', sm: true, variante: 'fantasma', clase: 'js-bb-d-version' }) +
        '<span class="sx2-tenue">Sube la versión nueva en Drive con «Administrar versiones» (el link no cambia) y anota aquí qué cambió.</span></div>' : '');
  }
  // La constancia en una línea: cuánto llevas y, al 70 %, el botón «Lo vi completo».
  // Ya marcado: el siguiente de su lista a un clic, o volver a ella.
  function ckTrasVer(m) {
    var s = ckSiguiente(m), n = faltanObl();
    return '<span class="bb-ck-tras">' + (s ? U.boton({ texto: s.obligatorio ? 'Siguiente obligatorio (' + (n === 1 ? 'falta 1' : 'faltan ' + n) + ')' : 'Siguiente video', icono: 'derecha', variante: 'primario', sm: true, clase: 'js-bb-vercod', datos: { codigo: s.codigo } }) : '') +
      U.boton({ texto: 'Mis videos', icono: 'check', sm: true, clase: 'js-bb-ir', datos: { vista: 'formacion' } }) + '</span>';
  }
  function constancia2(m) {
    if (m.nivel === 'CONFIRMADO' && !m.version_nueva) {
      var f = m.confirmado_en ? new Date(m.confirmado_en) : null;
      return '<span class="bb-vp__ok" aria-hidden="true">' + U.ico('check', 16) + '</span><p class="bb-vp__cons-txt"><b>Lo viste completo.</b> ' +
        (f && !isNaN(f) ? 'Lo confirmaste el ' + U.esc(f.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })) + ' a las ' + U.esc(f.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })) + '. Queda como constancia.'
          : 'Aprobaste su evaluación: cuenta como visto.') + '</p>' + ckTrasVer(m);
    }
    var pct = Math.min(100, Math.round(100 * (m.segundos || 0) / (m.umbral || 60))), listo = pct >= 100;
    var txt = listo ? 'Ya lo tuviste abierto lo suficiente. Confirma que lo viste: queda la constancia con tu nombre, la fecha y la hora.'
      : m.duracion ? 'Llevas <b>' + mmss(m.segundos) + '</b> de ' + U.esc(m.duracion) + '. Al 70 % (' + mmss(m.umbral) + ') se activa «Lo vi completo».'
      : 'Llevas <b>' + mmss(m.segundos) + '</b>. Al minuto con esta página a la vista se activa «Lo vi completo».';
    return '<div class="bb-vp__cons-txt"><p>' + (m.version_nueva ? '<b>' + U.ico('destello', 14) + ' Hay una versión nueva: mírala de nuevo.</b> ' : '') + txt + '</p>' +
        '<span class="bb-vp__cons-barra">' + U.barra(pct, listo ? 'ok' : 'primario') + '</span></div>' +
      U.boton({ texto: 'Lo vi completo', icono: 'check', variante: listo ? 'primario' : 'fantasma', sm: true, clase: 'js-bb-confirmar', deshabilitado: !listo });
  }
  // Lo que sigue: lo que la ficha recomienda enviar después o, si no dice, más de la misma serie.
  function siguienteHtml(m) {
    var titulo = '', lista = [];
    var rel = (m.relacionados || []).map(porCodigo).filter(function (x) { return x && x !== m && activos().indexOf(x) !== -1; });
    if (rel.length) { titulo = 'Después puedes enviar'; lista = rel; }
    else if (m.parte_de && porCodigo(m.parte_de)) {
      var padre = porCodigo(m.parte_de);
      titulo = 'Del mismo video'; lista = [padre].concat(capsulasDe(padre)).filter(function (x) { return x !== m && activos().indexOf(x) !== -1; });
    } else {
      var serie = activos().filter(function (x) { return x.marca === m.marca && grupoDe(x) === grupoDe(m) && !x.parte_de; }).sort(numCodigo);
      var i = serie.indexOf(m);
      if (i >= 0) { titulo = 'Más de «' + grupoDe(m) + '»'; lista = serie.slice(i + 1).concat(serie.slice(0, i)); }
    }
    if (!lista.length) return '';
    return '<section class="bb-vp__sig"><h2 class="bb-vp__h2">' + U.esc(titulo) + '</h2><div class="bb2-fila-mini" role="list">' + lista.slice(0, 4).map(tarjeta2).join('') + '</div></section>';
  }
  function enviarVideo(m) {
    if (!m.se_comparte) return '<section class="bb-vp__card bb-vp__interno">' + U.ico('candado', 18) + '<p>' +
      (m.link ? '<b>Uso interno.</b> Este video es solo para el equipo: no se envía a clientes.' : '<b>Todavía sin link.</b> Pídelo a Marketing.') + '</p></section>';
    var clientes = !!(datos_ && (datos_.clientes_plataformas || []).length);
    return '<section class="bb-vp__card bb-vp__enviar"><h2 class="bb-vp__h2">Enviar al cliente</h2>' +
      '<div class="sx2-campo"><label class="sx2-campo__et" for="bb-destino">A quién</label>' +
        '<input id="bb-destino" class="sx2-input" maxlength="160" list="bb-destinos" placeholder="Cliente o persona" value="' + U.esc(destinoInicial_) + '" />' +
        '<datalist id="bb-destinos">' + destinosSugeridos().map(function (x) { return '<option value="' + U.esc(x) + '"></option>'; }).join('') + '</datalist>' +
        '<span class="bb-vp__ayuda">Queda en Mis envíos' + (clientes ? ' y, si es un cliente de Plataformas, en su ficha' : '') + '.</span></div>' +
      U.boton({ texto: m.link_whatsapp ? 'Enviar por WhatsApp (versión liviana)' : 'Enviar por WhatsApp', icono: 'comentario', variante: 'primario', clase: 'js-bb-d-wsp bb-vp__wsp' }) +
      '<div class="bb-vp__fila">' + U.boton({ texto: 'Correo', icono: 'correo', clase: 'js-bb-d-correo' }) + U.boton({ texto: 'Copiar link', icono: 'copiar', clase: 'js-bb-d-copiar' }) + '</div>' +
      '<details class="bb-vp__msg"><summary>Ver o cambiar el mensaje</summary>' +
        '<textarea id="bb-texto" class="sx2-input" rows="4" maxlength="600" aria-label="Mensaje">' + U.esc(textoMensaje(m)) + '</textarea>' +
        '<span class="bb-vp__ayuda">El link se agrega solo.</span></details></section>';
  }
  function quienVideo(m) {
    var si = m.enviar_a || m.publico, no = m.no_enviar;
    return (si || no || m.cuando ? '<section class="bb-vp__card bb-vp__quien"><h2 class="bb-vp__h2">Para quién</h2>' +
        (si || m.cuando ? '<div class="bb-vp__si">' + (no ? '<b>' + U.ico('check', 14) + ' Enviar a</b>' : '') + '<p>' + U.esc(si || '—') + '</p>' + (m.cuando ? '<p class="bb-vp__ayuda">Cuándo: ' + U.esc(m.cuando) + '</p>' : '') + '</div>' : '') +
        (no ? '<div class="bb-vp__no"><b>' + U.ico('equis', 14) + ' No enviar a</b><p>' + U.esc(no) + '</p></div>' : '') + '</section>' : '') +
      (m.link ? '<a class="sx2-enlace bb-vp__drive" href="' + U.esc(m.link) + '" target="_blank" rel="noopener">' + U.ico('enlace', 14) + ' Abrir en Drive</a>' : '');
  }
  // Repintar el mismo video: solo lo de alrededor. Devuelve false si hay que pintar la página entera.
  function repintarVideo() {
    var raiz = document.querySelector('#biblioteca-v2 .bb-vp'), m = videoAbierto();
    if (!raiz || !m || raiz.getAttribute('data-bb') !== m.material_id) return false;
    var info = document.getElementById('bb-vp-info'), quien = document.getElementById('bb-vp-quien');
    if (info) info.innerHTML = infoVideo(m);
    if (quien) quien.innerHTML = quienVideo(m);
    return true;
  }
  // El reloj del video: cada 15 s con la página a la vista suma tiempo (Drive no avisa si se
  // reprodujo). Se detiene al salir de la página, al cambiar de video o con la constancia lista.
  function detenerVideo() { if (tiempo_) { clearInterval(tiempo_.tic); tiempo_ = null; } }
  function empezarVideo() {
    var m = videoAbierto();
    if (!m) { detenerVideo(); return; }
    if (tiempo_ && tiempo_.cod === m.codigo) return;
    detenerVideo();
    marcarVisto(m);
    if (!m.link || !cuentaEnContador(m)) return;
    var cod = m.codigo;
    tiempo_ = { cod: cod, tic: setInterval(function () {
      var x = porCodigo(cod), s = seccion();
      if (vista_ !== 'video' || video_ !== cod || !x || !document.getElementById('biblioteca-v2')) { detenerVideo(); return; }
      if (document.visibilityState !== 'visible' || !s || s.offsetParent === null) return; // otra pestaña u otro módulo de SIGSO
      if (x.nivel === 'CONFIRMADO' && !x.version_nueva) { detenerVideo(); return; }
      if ((x.segundos || 0) >= (x.umbral || 60)) return;
      api('progresoVideoBiblioteca', { material_id: x.material_id, segundos: 15 }).then(function (r) {
        if (!r || !r.ok) return;
        x.segundos = r.data.segundos; x.umbral = r.data.umbral;
        if (r.data.nivel === 'VISTO' && x.nivel !== 'CONFIRMADO') {
          if (x.nivel !== 'VISTO' && datos_.contador && cuentaEnContador(x)) datos_.contador.vistos_sin_confirmar = (datos_.contador.vistos_sin_confirmar || 0) + 1;
          if (x.nivel !== 'VISTO') aviso('Cuando termine el video, aprieta «Lo vi completo» para que quede marcado.');
          x.nivel = 'VISTO';
        }
        pintarConstancia(x);
      });
    }, 15000) };
  }
  function clicVideo(ev) {
    var m = videoAbierto(), b;
    if (!m) return false;
    if ((b = ev.target.closest('.js-bb-tab'))) { tabVideo_ = b.getAttribute('data-tab'); repintarVideo(); return true; }
    if (ev.target.closest('.js-bb-confirmar')) { confirmar(m); return true; }
    var destino = function () { var i = document.getElementById('bb-destino'); return i ? i.value.trim() : ''; };
    var texto = function () { var i = document.getElementById('bb-texto'); return i ? i.value.trim() : ''; };
    if (ev.target.closest('.js-bb-d-wsp')) { enviarWsp(m, destino(), texto()); return true; }
    if (ev.target.closest('.js-bb-d-copiar')) { copiarLink(m, destino()); return true; }
    if (ev.target.closest('.js-bb-d-correo')) { abrirCorreo(m.titulo, (texto() || textoMensaje(m)) + '\n\n' + linkPara(m, 'link')); registrar(m, 'correo', destino()); return true; }
    if (ev.target.closest('.js-bb-d-version')) { nuevaVersion(m); return true; }
    if (ev.target.closest('.js-bb-d-eval')) { rendir(m); return true; }
    if ((b = ev.target.closest('.js-bb-d-cert'))) { if (m.evaluacion && m.evaluacion.certificado) bajarCertificado(m.evaluacion.certificado.certificado_id, b); return true; }
    if ((b = ev.target.closest('.js-bb-rel'))) { var otro = porCodigo(b.getAttribute('data-codigo')); if (otro) ver(otro); return true; }
    return false;
  }

  // --- Mi formación (fase 2) ---------------------------------------------------------------------
  // Una pantalla, tres bloques: lo obligatorio, las capacitaciones con certificado y, para quien
  // está en el Departamento de Plataformas, su ruta (que se rinde en ese módulo). Cada bloque dice
  // cuánto falta y tiene un botón para seguir.
  function estadoFila(m) {
    if (m.nivel === 'VISTO') return '<span class="bb2-ff__est sx2-tono-alerta">Falta confirmar</span>';
    if ((m.segundos || 0) > 0) return '<span class="bb2-ff__est">Empezado</span>';
    return '<span class="bb2-ff__est">Por ver</span>';
  }
  // Portada chica (27-12): la misma imagen de la tarjeta; debajo, el color de la marca con el código.
  function mini(m) { return '<span class="bb2-ff__mini" aria-hidden="true">' + U.esc(m.codigo) + imagenPortada(m) + '</span>'; }
  function filaFormacion(m, extra) {
    return '<li class="bb2-ff bb-c--' + claseM(m) + '" data-codigo="' + U.esc(m.codigo) + '">' +
      '<a class="bb2-ff__abrir js-bb-vercod" href="' + linkVideo(m) + '">' + mini(m) +
        '<span class="bb2-ff__txt"><b>' + U.esc(m.titulo) + '</b><span>' + U.esc([m.marca_nombre || m.empresa, m.duracion].filter(Boolean).join(' · ')) + '</span></span></a>' +
      (extra || '') + '</li>';
  }
  function bloqueForm(o) {
    var pct = o.total ? Math.round(100 * o.hecho / o.total) : 0, listo = o.total > 0 && o.hecho >= o.total;
    return '<section class="sx2-card bb2-fb sx2-entra" style="--i:' + o.i + '" aria-labelledby="bb2-fb-' + o.i + '">' +
      '<header class="bb2-fb__cab"><span class="bb2-fb__n' + (listo ? ' es-listo' : '') + '" aria-hidden="true">' + (listo ? U.ico('check', 16) : o.i) + '</span>' +
        '<div class="bb2-fb__tit"><h2 id="bb2-fb-' + o.i + '">' + U.esc(o.titulo) + '</h2><span>' + o.sub + '</span></div>' +
        (o.total ? '<span class="bb2-fb__cifra"><b>' + o.hecho + '</b> de ' + o.total + '</span>' : '') + '</header>' +
      (o.total ? '<div class="bb2-fb__barra">' + U.barra(pct, listo ? 'ok' : 'primario') + '</div>' : '') +
      (o.cuerpo || '') + (o.boton ? '<div class="bb2-fb__pie">' + o.boton + '</div>' : '') + '</section>';
  }
  // La sigla de una plataforma en su cuadro: su código si es corto (GDE, GI), si no las iniciales.
  function siglaPlat(p) {
    var id = String(p.plataforma_id || '');
    if (id && id.length <= 4) return id.toUpperCase();
    return String(p.nombre || id).split(/\s+/).filter(Boolean).map(function (w) { return w.charAt(0); }).join('').slice(0, 3).toUpperCase();
  }
  // --- Mis videos (29-12) --------------------------------------------------------------------------
  // El checklist de cada persona: TODOS los videos que le tocan, los vistos marcados y los que faltan,
  // separados en obligatorios y no obligatorios, cada grupo con su contador. Antes se llamaba «Mi
  // formación», mostraba solo 6 pendientes y lo ya visto desaparecía.
  var ckFiltro_ = 'todos', ckAb_ = {};
  function ckListas() {
    var l = activos().filter(function (m) { return !m.en_revision && (m.obligatorio || cuentaEnContador(m)); }).sort(ordenMaterial);
    return { obl: l.filter(function (m) { return m.obligatorio; }), otros: l.filter(function (m) { return !m.obligatorio; }) };
  }
  function ckHechos(l) { return l.filter(function (m) { return m.visto; }).length; }
  function ckMinutos(l) { return Math.max(1, Math.round(l.reduce(function (s, m) { return s + (m.visto ? 0 : segDe(m)); }, 0) / 60)); }
  // El que toca ahora: primero el que ya empezó, si no el primero de la lista. Los obligatorios mandan.
  function ckSiguiente(menos) {
    var c = ckListas(), libre = function (m) { return !m.visto && m.link && m !== menos && m.nivel !== 'VISTO'; };
    var de = function (l) { l = l.filter(libre); return l.filter(function (m) { return m.segundos > 0; })[0] || l[0]; };
    return de(c.obl) || de(c.otros) || null;
  }
  function ckFila(m, sig) {
    var est, acc = '';
    if (m.visto) {
      est = m.version_nueva ? '<span class="bb-ck__est es-ojo">Hay una versión nueva</span>' : '<span class="bb-ck__est es-ok">' + (m.declarado ? 'Declarado' : 'Visto') + (m.confirmado_en ? ' el ' + new Date(m.confirmado_en).getDate() + '/' + (new Date(m.confirmado_en).getMonth() + 1) : '') + '</span>';
      acc = U.boton({ texto: 'Ver de nuevo', sm: true, variante: 'fantasma', clase: 'js-bb-vercod' });
    } else if (m.nivel === 'VISTO') {
      est = '<span class="bb-ck__est es-ojo">Falta que lo confirmes</span>';
      acc = U.boton({ texto: 'Lo vi completo', icono: 'check', sm: true, variante: 'primario', clase: 'js-bb-ck-conf' });
    } else if (!m.link) est = '<span class="bb-ck__est">Todavía sin video</span>';
    else {
      est = '<span class="bb-ck__est">' + (m.segundos > 0 ? 'Empezado: ' + avanceDe(m) + ' %' : 'Por ver') + '</span>';
      acc = U.boton({ texto: m.segundos > 0 ? 'Seguir' : 'Ver video', sm: true, variante: m === sig ? 'primario' : '', clase: 'js-bb-vercod' });
    }
    return '<li class="bb-ck' + (m.visto ? ' es-visto' : '') + ' bb-c--' + claseM(m) + '" data-codigo="' + U.esc(m.codigo) + '">' +
      '<span class="bb-ck__m" role="img" aria-label="' + (m.visto ? 'Visto' : 'Por ver') + '">' + (m.visto ? U.ico('check', 16) : '') + '</span>' +
      '<a class="bb2-ff__abrir js-bb-vercod" href="' + linkVideo(m) + '">' + mini(m) +
        '<span class="bb2-ff__txt"><b>' + U.esc(m.titulo) + '</b><span>' + U.esc([m.marca_nombre || m.empresa, m.duracion].filter(Boolean).join(' · ')) + '</span></span></a>' +
      '<span class="bb-ck__acc">' + est + acc + '</span></li>';
  }
  function ckPasa(m) { return ckFiltro_ === 'todos' || (ckFiltro_ === 'vistos') === !!m.visto; }
  function ckCuenta(titulo, l, sub, clase) {
    var h = ckHechos(l), pct = l.length ? Math.round(100 * h / l.length) : 0;
    return '<div class="bb-ck-cta ' + clase + '"><span class="bb-ck-cta__t">' + titulo + '</span><span class="bb-ck-cta__n"><b>' + h + '</b> de ' + l.length + ' vistos</span>' + U.barra(pct, pct === 100 ? 'ok' : 'primario') + '<small>' + sub + '</small></div>';
  }
  function checklist() {
    var c = ckListas(), sig = ckSiguiente(), todos = c.obl.concat(c.otros);
    if (!todos.length) return '';
    var fo = c.obl.length - ckHechos(c.obl), fn = c.otros.length - ckHechos(c.otros), porConf = todos.filter(function (m) { return m.nivel === 'VISTO'; });
    var falta = function (n, l) { return n ? 'Te ' + (n === 1 ? 'falta 1' : 'faltan ' + n) + ': unos ' + ckMinutos(l) + ' minutos en total' : 'Los viste todos'; };
    var h = '<section class="sx2-card bb-ck-res sx2-entra">' +
      (c.obl.length ? ckCuenta('Obligatorios', c.obl, falta(fo, c.obl), 'es-obl') : '') + (c.otros.length ? ckCuenta('No obligatorios', c.otros, fn ? falta(fn, c.otros) : 'Los viste todos', '') : '') +
      '<div class="bb-ck-res__acc">' + (sig ? U.boton({ texto: sig.segundos > 0 ? 'Seguir donde quedé' : 'Ver el siguiente', icono: 'derecha', variante: 'primario', clase: 'js-bb-vercod', datos: { codigo: sig.codigo } }) + '<small>' + U.esc(tituloCorto(sig.titulo)) + (sig.duracion ? ' · ' + U.esc(sig.duracion) : '') + '</small>' : '') + '</div>' +
      (fo + fn ? '<p class="bb-ck-como"><b>Cómo se marca un video:</b> ábrelo desde esta lista, míralo y aprieta «Lo vi completo». Queda marcado con la fecha.</p>' : '') +
      (admin() && fo + fn ? '<p class="bb-ck-como"><button type="button" class="sx2-enlace js-bb-declarar">Ya los había visto</button></p>' : '') + '</section>';
    if (porConf.length) h += '<div class="bb-ck-aviso sx2-entra">' + U.ico('alerta', 18) + '<span><b>' + (porConf.length === 1 ? 'Ya viste 1 video, pero falta que lo confirmes.' : 'Ya viste ' + porConf.length + ' videos, pero falta que los confirmes.') + '</b> Sin eso no se marcan como vistos.</span>' +
      U.boton({ texto: porConf.length === 1 ? 'Confirmar que lo vi' : 'Confirmar que vi los ' + porConf.length, icono: 'check', variante: 'primario', sm: true, clase: 'js-bb-ck-todos' }) + '</div>';
    h += '<div class="bb-av__barra sx2-entra">' + U.segmento([{ id: 'todos', texto: 'Todos (' + todos.length + ')' }, { id: 'falta', texto: 'Por ver (' + (fo + fn) + ')' }, { id: 'vistos', texto: 'Ya vistos (' + (todos.length - fo - fn) + ')' }], ckFiltro_, 'js-bb-ck-filtro') + '</div>';
    var lista = function (l) { return '<ul class="bb-cks">' + l.map(function (m) { return ckFila(m, sig); }).join('') + '</ul>'; };
    var vacio = function () { return '<p class="bb-ck-nada">' + (ckFiltro_ === 'falta' ? 'No te falta ninguno.' : 'Todavía no has visto ninguno.') + '</p>'; };
    var cab = function (id, tit, l) { return '<header class="bb-ck-cab"><h2 id="' + id + '">' + tit + '</h2><span><b>' + ckHechos(l) + '</b> de ' + l.length + '</span></header>'; };
    if (c.obl.length) { var o = c.obl.filter(ckPasa); h += '<section class="sx2-card bb-ck-sec sx2-entra" aria-labelledby="bb-ck-o">' + cab('bb-ck-o', 'Videos obligatorios', c.obl) + (o.length ? lista(o) : vacio()) + '</section>'; }
    if (c.otros.length) {
      var gs = [], por = {};
      c.otros.forEach(function (m) { var k = m.marca_nombre || m.empresa || 'Otros'; if (!por[k]) { por[k] = []; gs.push(k); } por[k].push(m); });
      var cu = gs.map(function (k) {
        var l = por[k], v = l.filter(ckPasa), hechos = ckHechos(l);
        return v.length ? '<details class="bb-ck-g" data-g="' + U.esc(k) + '"' + (ckAb_[k] ? ' open' : '') + '><summary><span class="bb-ck__m' + (hechos === l.length ? ' es-lleno' : '') + '" aria-hidden="true">' + (hechos === l.length ? U.ico('check', 14) : '') + '</span><b>' + U.esc(k) + '</b><span class="bb-ck-g__n">' + hechos + ' de ' + l.length + ' vistos</span>' + U.ico('abajo', 15) + '</summary>' + lista(v) + '</details>' : '';
      }).join('');
      h += '<section class="sx2-card bb-ck-sec sx2-entra" aria-labelledby="bb-ck-n">' + cab('bb-ck-n', 'Videos no obligatorios', c.otros) + '<p class="bb-ck-sub">Ordenados por empresa. Toca una para ver su lista.</p>' + (cu || vacio()) + '</section>';
    }
    return h;
  }
  /** Confirma de una vez los que ya se vieron el tiempo suficiente (cada uno queda con su constancia). */
  function confirmarVistos(boton) {
    var l = ckListas(), pend = l.obl.concat(l.otros).filter(function (m) { return m.nivel === 'VISTO'; }), hechos = 0;
    if (boton) boton.disabled = true;
    pend.reduce(function (p, m) {
      return p.then(function () { return api('confirmarVistoBiblioteca', { material_id: m.material_id }); }).then(function (r) { if (r && r.ok) hechos++; });
    }, Promise.resolve()).then(function () {
      aviso(hechos + (hechos === 1 ? ' video quedó marcado como visto.' : ' videos quedaron marcados como vistos.') + (hechos < pend.length ? ' Los demás: ábrelos y míralos de nuevo.' : ''), hechos ? undefined : 'error');
      cargar(true);
    });
  }
  /** El número de obligatorios que faltan, en el menú (módulo y «Mis videos»). */
  function faltanObl() { var i = datos_ && datos_.induccion; return i ? Math.max(0, (i.total || 0) - (i.vistos || 0)) : 0; }
  function pintarFaltan() { registrarArbol(); if (window.SigsoShell && SigsoShell.pintarBadge) SigsoShell.pintarBadge('biblioteca', faltanObl(), 'ambar'); }

  function vistaFormacion() {
    var todos = activos().slice().sort(ordenMaterial), bloques = [];
    var ev = todos.filter(function (m) { return m.evaluacion; });
    var aprob = ev.filter(function (m) { return m.evaluacion.aprobada; });
    if (ev.length) bloques.push(bloqueForm({ i: bloques.length + 1, titulo: 'Capacitaciones con certificado', hecho: aprob.length, total: ev.length,
      sub: aprob.length === ev.length ? 'Tienes todos tus certificados: descárgalos cuando quieras.' : 'Mira el video, rinde su evaluación y descarga tu certificado.',
      cuerpo: '<ul class="bb2-ffs">' + ev.filter(function (m) { return !m.evaluacion.aprobada; }).concat(aprob).map(function (m) {
        var e = m.evaluacion, acc;
        if (e.aprobada && e.certificado) acc = '<span class="bb2-ff__est sx2-tono-ok">' + U.ico('medalla', 12) + ' ' + e.certificado.pct + ' %</span>' +
          U.boton({ texto: 'Certificado', icono: 'descargar', sm: true, variante: 'fantasma', clase: 'js-bb-cert', datos: { id: e.certificado.certificado_id } });
        else if (m.nivel) acc = (e.intentos ? '<span class="bb2-ff__est">Tu mejor intento: ' + e.mejor_pct + ' %</span>' : '') + U.boton({ texto: 'Rendir', icono: 'check', sm: true, variante: 'primario', clase: 'js-bb-rendir' });
        else acc = '<span class="bb2-ff__est">Primero el video</span>' + U.boton({ texto: 'Ver', icono: 'ojo', sm: true, clase: 'js-bb-vercod' });
        return filaFormacion(m, '<span class="bb2-ff__acc">' + acc + '</span>');
      }).join('') + '</ul>' }));
    // La ruta del Departamento de Plataformas: el avance aquí; se rinde en su módulo (Mi ruta).
    var f = form3_;
    if (vePlat() && !f) bloques.push('<section class="sx2-card bb2-fb sx2-entra" style="--i:' + (bloques.length + 1) + '">' + U.esqueleto('tabla', 3) + '</section>');
    else if (f && !f.error && f.en_ruta && (f.plataformas || []).length) {
      var hechos = f.plataformas.reduce(function (s, p) { return s + p.hechos; }, 0), total = f.plataformas.reduce(function (s, p) { return s + p.total; }, 0);
      bloques.push(bloqueForm({ i: bloques.length + 1, titulo: 'Tu ruta en el Departamento de Plataformas', hecho: hechos, total: total,
        sub: 'Los módulos de cada plataforma. Los videos y las pruebas se hacen en el módulo del departamento, en «Mi ruta».',
        cuerpo: '<ul class="bb2-ffs">' + f.plataformas.map(function (p) {
          var niv = p.nivel === 'HABILITADA' ? ['Habilitada', 'ok'] : p.nivel === 'FORMADORA' ? ['Formadora', 'primario'] : p.completa ? ['Lista para habilitar', 'ok'] : ['En formación', 'alerta'];
          return '<li class="bb2-ff bb2-ff--ruta"><span class="bb2-ff__abrir"><span class="bb2-ff__mini bb2-ff__mini--plat" aria-hidden="true">' + U.esc(siglaPlat(p)) + '</span>' +
            '<span class="bb2-ff__txt"><b>' + U.esc(p.nombre) + '</b><span>' + p.hechos + ' de ' + p.total + ' módulos</span></span></span>' +
            '<span class="bb2-ff__acc">' + U.badge(niv[0], niv[1]) + '</span></li>';
        }).join('') + '</ul>',
        boton: U.boton({ texto: 'Seguir en Mi ruta', icono: 'derecha', variante: 'primario', sm: true, clase: 'js-bb-mi-ruta' }) +
          '<button type="button" class="sx2-enlace js-bb-ir" data-vista="formplat">Cursos de otras plataformas</button>' }));
    }
    var cab = checklist();
    if (!bloques.length) return cab || U.card({ i: 1, cuerpo: U.vacio({ icono: 'medalla', titulo: 'Nada pendiente', texto: 'Cuando Marketing marque videos obligatorios o con evaluación, aparecerán aquí.' }) });
    return '<div class="bb-ck-pag">' + cab + '</div><div class="bb2-fbs bb-ck-mas">' + bloques.join('') + '</div>';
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
      return '<section class="bb-momento sx2-entra" style="--i:' + (i + 2) + '"><div class="bb-momento__cab"><span>' + U.esc(mo.titulo) + '</span>' +
        '<h3>' + U.esc(mo.que) + '</h3><p>' + U.esc(mo.como) + '</p></div>' +
        (lista.length ? '<ul class="bb-mini">' + lista.map(function (m) {
          return '<li class="bb-mini__fila bb-c--' + claseM(m) + '" data-bb="' + U.esc(m.material_id) + '"><button type="button" class="bb-mini__titulo js-bb-ver">' + mini(m) +
            '<span class="bb2-ff__txt"><b>' + U.esc(m.titulo) + '</b><span>' + U.esc([m.marca_nombre || m.empresa, m.duracion].filter(Boolean).join(' · ')) + '</span></span></button>' +
            (m.se_comparte ? '<span class="bb-mini__acc">' + U.boton({ soloIcono: true, icono: 'comentario', titulo: 'Enviar «' + m.titulo + '» por WhatsApp', sm: true, variante: 'fantasma', clase: 'js-bb-wsp' }) + U.boton({ soloIcono: true, icono: 'copiar', titulo: 'Copiar el link de «' + m.titulo + '»', sm: true, variante: 'fantasma', clase: 'js-bb-copiar' }) + '</span>' : '') + '</li>';
        }).join('') + '</ul>' : '<p class="sx2-tenue" style="margin:0">Todavía no hay material cargado para este momento.</p>') + '</section>';
    }).join('');
    return asistente() + reglas + '<h2 class="bb-subtitulo sx2-entra">Qué mandar en cada momento</h2><div class="bb-momentos">' + momentos + '</div>';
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
          '<div class="bb-sug__cov bb-c--' + claseM(m) + '">' + mini(m) + '</div><h3>' + U.esc(m.titulo) + '</h3>' +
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
      var txt = x.estado === 'APROBADO' ? (x.por_adm ? 'aprobado por ' + x.quien : 'aprobó') : x.estado === 'OBSERVADO' ? 'observó' : x.estado === 'NO_HACE_FALTA' ? 'ya no hace falta' : 'falta';
      var grupo = x.grupo === 'PLATAFORMA' ? 'Jefatura' : x.grupo === 'GENERAL' ? 'General' : x.grupo === 'EXTRA' ? 'Sumado' : '';
      return '<li class="bb-rev__quien bb-rev__quien--' + x.estado.toLowerCase() + '">' +
        U.ico(x.estado === 'APROBADO' ? 'check' : x.estado === 'OBSERVADO' ? 'alerta' : 'reloj', 13) +
        '<span class="bb-rev__nombre">' + U.esc(x.nombre) + (grupo ? ' <span class="sx2-tenue">· ' + grupo + '</span>' : '') + '</span><span class="bb-rev__dice">' + U.esc(txt) + '</span>' +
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
        return d.estado === 'APROBADO' ? 'Aprobado: se completaron las aprobaciones, ya está publicado y se avisó al equipo.' : 'Aprobado. Falta' + (d.faltan === 1 ? ' 1 revisor.' : 'n ' + d.faltan + ' revisores.');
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
    var opcEmp = function (actual) { return '<option value=""' + (!actual ? ' selected' : '') + '>Revisora general (todos los videos)</option>' + empresas.filter(function (e) { return e !== 'Interno' || e === actual; }).map(function (e) { return '<option value="' + U.esc(e) + '"' + (e === actual ? ' selected' : '') + '>Jefatura de ' + U.esc(e === 'RLD' ? 'Gestión Integral (RLD)' : e) + '</option>'; }).join(''); };
    var tabla = filas.length ? '<div class="bb-tabla-caja"><table class="bb-tabla"><thead><tr><th>Persona</th><th>Aprueba como</th><th></th></tr></thead><tbody>' +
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
        '<li><strong>Deciden.</strong> Hacen falta dos aprobaciones: la <b>jefatura de la plataforma</b> del video (si hay más de una, basta una) y una <b>revisora general</b> (Lisseth o Camila: basta una). Una observación de cualquiera lo devuelve a quien lo subió, que lo corrige y lo reenvía; entonces se vuelve a aprobar.</li>' +
        '<li><strong>Se publica.</strong> Con las dos aprobaciones queda para todos, se avisa al equipo y entra al contador de cada persona. Una versión nueva reemplaza a la anterior recién al aprobarse.</li>' +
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
  // --- Quién vio los videos (28-12) ---------------------------------------------------------------
  // Antes era «Avance y envíos», dentro de Configuración. Una sola pantalla: por persona (qué le falta
  // a cada una), por video (quién lo vio y quién no) y los envíos a clientes.
  var avModo_ = 'persona', avTodos_ = false, avAbierto_ = '';
  var AV_NOM = { C: 'Confirmado', D: 'Declarado', V: 'Visto, sin confirmar', A: 'Solo lo abrió', '': 'No lo ha abierto' };
  function avVio(x) { return x === 'C' || x === 'D'; }
  function avPunto(k) { return '<i class="bb-av__p bb-av__p--' + (k || 'n') + '" aria-hidden="true"></i>'; }
  function fechaCorta(iso) { return iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }) : '—'; }
  function avVideos() { return (avance_.videos || []).filter(function (v) { return avTodos_ || v.obligatorio; }); }
  function avLista(items) {
    return '<ul class="bb-av__lista">' + items.map(function (x) {
      return '<li>' + avPunto(x.k) + '<span class="bb-av__t">' + (x.cod ? '<span class="bb-mono sx2-tenue">' + U.esc(x.cod) + '</span> ' : '') + U.esc(x.t) + '</span><span class="sx2-tenue">' + AV_NOM[x.k] + (x.f ? ' · ' + fechaCorta(x.f) : '') + '</span></li>';
    }).join('') + '</ul>';
  }
  var AV_ORDEN = { '': 0, A: 1, V: 2, D: 3, C: 4 };
  function avPorFalta(a, b) { return AV_ORDEN[a.k] - AV_ORDEN[b.k]; }
  function avFila(id, titulo, sub, hechos, total, extra, detalle) {
    var ab = avAbierto_ === id, pct = total ? Math.round(100 * hechos / total) : 0;
    return '<li class="bb-av__fila' + (ab ? ' es-abierta' : '') + '"><button type="button" class="bb-av__bt js-bb-av-abrir" data-id="' + U.esc(id) + '" aria-expanded="' + ab + '">' +
      '<span class="bb-av__n"><b>' + U.esc(titulo) + '</b><small>' + U.esc(sub) + '</small></span>' +
      '<span class="bb-av__b">' + U.barra(pct, pct === 100 ? 'ok' : pct ? 'primario' : 'alerta') + '</span>' +
      '<span class="bb-av__c"><b>' + hechos + '</b> de ' + total + '</span><span class="bb-av__x sx2-tenue">' + U.esc(extra) + '</span>' + U.ico(ab ? 'arriba' : 'abajo', 15) + '</button>' +
      (ab ? detalle() : '') + '</li>';
  }
  function vistaAvance() {
    if (!avance_) return U.esqueleto('tabla', 5);
    if (avance_.error) return U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo cargar', texto: avance_.error }) });
    var a = avance_, r = a.resumen || {}, vs = avVideos(), ps = a.personas || [];
    var de = function (p, v) { return (p.detalle || {})[v.material_id]; };
    var cta = ps.map(function (p) {
      var c = { p: p, t: 0, h: 0, V: 0, A: 0, D: 0 };
      vs.forEach(function (v) { var x = de(p, v); if (!x) return; c.t++; if (avVio(x[0])) c.h++; if (c[x[0]] !== undefined) c[x[0]]++; });
      return c;
    });
    var listas = cta.filter(function (c) { return c.t && c.h === c.t; }).length, cero = cta.filter(function (c) { return !c.h && !c.V; }).length;
    var barra = '<div class="bb-av__barra sx2-entra">' + U.segmento([{ id: 'persona', texto: 'Por persona', icono: 'persona' }, { id: 'video', texto: 'Por video', icono: 'camara' }, { id: 'envios', texto: 'Envíos a clientes', icono: 'derivar' }], avModo_, 'js-bb-av-modo') +
      (avModo_ === 'envios' ? '' : U.segmento([{ id: 'obl', texto: 'Obligatorios' }, { id: 'todos', texto: 'Todos los videos' }], avTodos_ ? 'todos' : 'obl', 'js-bb-av-cuales')) +
      '<span style="flex:1"></span>' + U.boton({ texto: 'Notas de las evaluaciones', icono: 'medalla', variante: 'fantasma', sm: true, clase: 'js-bb-ir', datos: { vista: 'evaluaciones' } }) + '</div>';
    if (avModo_ === 'envios') return barra + avEnvios(a, r);
    var kpis = '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'medalla', tono: 'ok', etiqueta: 'Los vieron todos', valor: listas, unidad: 'de ' + ps.length + ' personas' }) +
        U.kpi({ i: 1, icono: 'tendencia', tono: 'primario', etiqueta: 'Van avanzando', valor: ps.length - listas - cero, unidad: 'vieron alguno y les falta' }) +
        U.kpi({ i: 2, icono: 'alerta', tono: cero ? 'alerta' : 'neutro', etiqueta: 'No han visto ninguno', valor: cero, unidad: 'ningún video completo' }) +
        U.kpi({ i: 3, icono: 'camara', tono: 'neutro', etiqueta: avTodos_ ? 'Videos' : 'Videos obligatorios', valor: vs.length, unidad: 'en esta lista' }) + '</div>';
    var filas = avModo_ === 'persona' ? cta.sort(function (x, y) { return (y.t ? y.h / y.t : 0) - (x.t ? x.h / x.t : 0) || y.V - x.V || y.A - x.A || x.p.nombre.localeCompare(y.p.nombre, 'es'); }).map(function (c) {
      var ex = [c.V ? c.V + ' sin confirmar' : '', c.A ? c.A + (c.A === 1 ? ' abierto' : ' abiertos') : '', c.D ? c.D + (c.D === 1 ? ' declarado' : ' declarados') : ''].filter(Boolean).join(' · ');
      return avFila('p:' + c.p.email, c.p.nombre, c.p.cargo || 'Sin cargo en su ficha', c.h, c.t, ex || (c.p.ultima_vista ? 'Último: ' + fechaCorta(c.p.ultima_vista) : 'Sin actividad'), function () {
        return avLista(vs.filter(function (v) { return de(c.p, v); }).map(function (v) { var x = de(c.p, v); return { k: x[0], f: x[1], cod: v.codigo, t: v.titulo }; }).sort(avPorFalta));
      });
    }) : vs.map(function (v) {
      var l = ps.filter(function (p) { return de(p, v); }).map(function (p) { var x = de(p, v); return { k: x[0], f: x[1], t: p.nombre }; });
      var h = l.filter(function (x) { return avVio(x.k); }).length, s = l.filter(function (x) { return x.k === 'V'; }).length;
      return avFila('v:' + v.material_id, v.titulo, [v.codigo, NOMBRE_EMPRESA[v.empresa] || v.empresa, v.duracion].filter(Boolean).join(' · '), h, l.length, s ? s + ' sin confirmar' : '', function () { return avLista(l.sort(avPorFalta)); });
    });
    return barra + kpis + '<section class="sx2-card sx2-card--sin-relleno sx2-entra"><ul class="bb-av">' + (filas.length ? filas.join('') : '<li class="bb-av__lista sx2-tenue">No hay videos en esta lista.</li>') + '</ul></section>' +
      '<p class="bb-av__ley">' + ['C', 'D', 'V', 'A', ''].map(function (k) { return '<span>' + avPunto(k) + ' ' + AV_NOM[k] + '</span>'; }).join('') + '</p>' +
      '<p class="sx2-tenue bb-av__nota">Confirmado: apretó «Lo vi completo» o aprobó la evaluación. Declarado: la persona dejó constancia de que ya lo había visto, sin medición. Visto: lo tuvo en pantalla al menos el 70 % de lo que dura. SIGSO mide desde el 17 de diciembre de 2026.</p>';
  }
  function avEnvios(a, r) {
    var fecha = fechaCorta;
    return '<div class="sx2-fila-kpis">' +
        U.kpi({ i: 0, icono: 'comentario', tono: 'primario', etiqueta: 'Envíos a clientes', valor: r.envios || 0, unidad: 'últimos ' + a.dias + ' días' }) +
        U.kpi({ i: 1, icono: 'enlace', tono: r.sin_link ? 'critico' : 'ok', etiqueta: 'Vigentes sin link', valor: r.sin_link || 0, unidad: 'por completar' }) + '</div>' +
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


  /** En la portada: cuánto lleva cada uno y, para quien administra, la entrada al control. */
  function tiraAvance() {
    if (!datos_) return '';
    var c = ckListas(), todos = c.obl.concat(c.otros);
    if (!todos.length) return '';
    var f = c.obl.length - ckHechos(c.obl);
    return '<section class="bb-av__tira">' + (c.obl.length ? ckCuenta('Obligatorios', c.obl, f ? 'Te ' + (f === 1 ? 'falta 1' : 'faltan ' + f) : 'Los viste todos', 'es-obl') : '') + (c.otros.length ? ckCuenta('No obligatorios', c.otros, 'Para conocer mejor cada empresa', '') : '') +
      '<span class="bb-av__tira-acc">' + U.boton({ texto: 'Ver mis videos', icono: 'check', variante: 'primario', clase: 'js-bb-ir', datos: { vista: 'formacion' } }) +
      (admin() ? U.boton({ texto: 'Quién vio los videos', icono: 'ojo', clase: 'js-bb-ir', datos: { vista: 'avance' } }) : '') + '</span></section>';
  }
  function declararVistos() {
    var c = datos_.contador || {}, faltan = (c.total || 0) - (c.confirmados || 0);
    var d = U.drawer({ titulo: 'Ya los había visto', cuerpo: '<p>Deja constancia de los <b>' + faltan + '</b> videos que te faltan, porque los viste antes o fuera de SIGSO. En el control aparecen como <b>Declarado</b>, aparte de los que SIGSO midió. Solo vale para ti.</p>' +
        '<div class="sx2-campo"><label class="sx2-campo__et" for="bb-decl">Cuándo o por qué ya los viste</label><textarea id="bb-decl" class="sx2-input" rows="3" maxlength="300" placeholder="Ej.: los revisé al subirlos a la Biblioteca"></textarea></div>',
      pie: '<span style="flex:1"></span>' + U.boton({ texto: 'Dejar constancia', icono: 'check', variante: 'primario', clase: 'js-bb-decl-ok' }) });
    d.el.addEventListener('click', function (ev) {
      var b = ev.target.closest('.js-bb-decl-ok');
      if (!b) return;
      b.disabled = true;
      api('declararVistosBiblioteca', { motivo: d.el.querySelector('#bb-decl').value.trim() }).then(function (r) {
        if (!r || !r.ok) { b.disabled = false; aviso((r && r.message) || 'No se pudo guardar.', 'error'); return; }
        d.cerrar(); aviso(r.data.declarados + (r.data.declarados === 1 ? ' video quedó' : ' videos quedaron') + ' con tu constancia.'); avance_ = null; cargar(true);
      });
    });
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
          if (vista_ === 'formacion' || vista_ === 'video' || vista_ === 'inicio') cargar(true);
        });
      });
    });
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
  function pintarConstancia(m) {
    var c = document.querySelector('#biblioteca-v2 #bb-constancia');
    if (c && vista_ === 'video' && video_ === m.codigo) c.innerHTML = constancia2(m);
  }
  function confirmar(m) {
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
      pintarFaltan();
      pintar(true); // en la página del video solo cambia lo de alrededor: el video sigue donde iba
      aviso(r.data.aviso_jefatura ? '¡Viste todos los obligatorios! Se le avisó a tu jefatura.' : 'Listo: quedó la constancia de que lo viste.');
    });
  }
  // Abrir un video es ir a su página (fase 2). «destino» llena «A quién» (p. ej. al reenviar).
  function ver(m, destino) {
    if (!m) return;
    destinoInicial_ = destino || '';
    if (vista_ !== 'video') volver_ = vista_;
    irA('video:' + m.codigo);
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
    var nuevo = !m.material_id;
    var campo = function (id, etiqueta, valor, extra) { return U.campo(etiqueta, '<input class="sx2-input" id="bb-f-' + id + '" name="' + id + '" value="' + U.esc(valor || '') + '"' + (extra || '') + ' />'); };
    var area = function (id, etiqueta, valor, filas) { return U.campo(etiqueta, '<textarea class="sx2-input" id="bb-f-' + id + '" name="' + id + '" rows="' + (filas || 3) + '">' + U.esc(valor || '') + '</textarea>'); };
    // Fase 3 (20-12): el formulario en el orden de las tres preguntas. Marca y uso deciden la empresa
    // y el tipo de un video nuevo (y con eso, qué jefatura lo aprueba).
    var sel = function (id, etiqueta, lista, valor, vacio) {
      return U.campo(etiqueta, '<select class="sx2-input" id="bb-f-' + id + '" name="' + id + '"' + (vacio ? '' : ' required') + '>' + (vacio ? '<option value="">' + vacio + '</option>' : '<option value="" disabled' + (valor ? '' : ' selected') + '>Elige…</option>') +
        lista.map(function (x) { return '<option value="' + U.esc(x[0]) + '"' + (x[0] === valor ? ' selected' : '') + '>' + U.esc(x[1]) + '</option>'; }).join('') + '</select>');
    };
    var formato = /9\s*:\s*16/.test(m.formato || '') ? '9:16' : m.formato ? '16:9' : '';
    var ocultos = nuevo ? '' : '<input type="hidden" name="empresa" value="' + U.esc(m.empresa || '') + '" /><input type="hidden" name="tipo" value="' + U.esc(m.tipo || '') + '" />';
    U.formulario({
      titulo: nuevo ? 'Subir un video' : 'Editar ' + m.codigo,
      ancho: true,
      campos: '<input type="hidden" name="material_id" value="' + U.esc(m.material_id || '') + '" />' + ocultos +
        '<h3 class="bb-form-sub">1 · El video</h3>' +
        '<div class="pf-dos">' + campo('titulo', 'Nombre', m.titulo, ' required placeholder="Presentación para mandantes"') +
          campo('codigo', 'Código (no cambia aunque el video se actualice)', m.codigo, ' required placeholder="GDE-15"') + '</div>' +
        campo('link', 'Link de Drive', m.link, ' required placeholder="https://drive.google.com/file/d/…/view"') +
        // 23-12: los videos se envían solo para ver; la descarga la bloquea Drive, archivo por archivo.
        '<p class="sx2-tenue" style="font-size:.8125rem;margin:0">Compártelo en Drive como «Cualquier persona con el enlace: Lector» y, en la rueda de Configuración, quita la opción de descargar a lectores: así el cliente solo lo ve.</p>' +
        '<div class="pf-dos">' + campo('duracion', 'Duración', m.duracion, ' placeholder="1:31"') +
          U.campo('Formato', '<select class="sx2-input" name="formato">' + [['', '—'], ['16:9', 'Horizontal (16:9)'], ['9:16', 'Vertical (9:16)']].map(function (x) {
            return '<option value="' + x[0] + '"' + (x[0] === formato ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>') + '</div>' +
        campo('link_whatsapp', 'Link de la versión liviana para WhatsApp (opcional)', m.link_whatsapp) +
        '<h3 class="bb-form-sub">2 · Las tres preguntas</h3>' +
        '<div class="pf-dos">' + sel('marca', '¿De qué marca es?', listaClasif('marcas'), m.marca || '') + sel('uso', '¿Para qué sirve?', listaClasif('usos'), m.uso || '') + '</div>' +
        '<div class="pf-dos">' + sel('para_quien', '¿Para quién es?', listaClasif('para_quien'), m.para_quien || '', 'Sin definir') + sel('rubro', 'Rubro (opcional)', listaClasif('rubros'), m.rubro || '', 'Todos los rubros') + '</div>' +
        U.campo('Inducción', '<span class="sx2-flex" style="gap:8px"><input type="checkbox" id="bb-f-obligatorio" name="obligatorio" value="true"' + (m.obligatorio ? ' checked' : '') + ' /> Obligatorio para el personal nuevo</span>') +
        '<details class="bb-form-mas"' + (nuevo ? '' : ' open') + '><summary>3 · Ficha para quien lo envía <span class="sx2-tenue">(se puede completar después)</span></summary>' +
          area('resumen', 'De qué trata', m.resumen, 3) +
          area('claves', 'Lo que dice (una idea por línea)', (m.claves || []).join('\n'), 4) +
          '<div class="pf-dos">' + area('enviar_a', 'Envíalo a', m.enviar_a, 2) + area('no_enviar', 'No lo envíes a', m.no_enviar, 2) + '</div>' +
          campo('cuando', 'Cuándo enviarlo', m.cuando) +
          area('mensaje', 'Mensaje sugerido para WhatsApp (sin el link)', m.mensaje, 3) +
          area('respaldo', 'Respaldo: qué decir si preguntan', m.respaldo, 3) +
          campo('relacionados', 'Después enviar (códigos separados por coma)', (m.relacionados || []).join(', '), ' placeholder="RLD-02, RLD-07"') + '</details>' +
        '<details class="bb-form-mas"><summary>Más opciones</summary>' +
          '<div class="pf-dos">' + U.campo('Estado', '<select class="sx2-input" id="bb-f-estado" name="estado">' + opciones([['VIGENTE', 'Vigente'], ['REVISAR', 'Por revisar'], ['INTERNO', 'Interno'], ['NO_ENCONTRADO', 'Sin archivo'], ['RETIRADO', 'Retirado']], m.estado || 'VIGENTE') + '</select>') +
            campo('version_fecha', 'Última versión', m.version_fecha, ' placeholder="01/12/2026"') + '</div>' +
          campo('parte_de', 'Viene de (si es una cápsula: código del video completo)', m.parte_de, ' placeholder="RLD-07"') +
          campo('publico', 'Para quién, en palabras (texto libre)', m.publico) + campo('nota', 'Nota interna', m.nota) + '</details>',
      boton: 'Guardar',
      subtitulo: !m.material_id && datos_.revision && datos_.revision.activa ? '<span class="sx2-tenue" style="font-size:.8125rem">' + U.ico('ojo', 13) + ' Al guardarlo queda «En revisión»: lo aprueban la jefatura de su plataforma y Lisseth o Camila. Mientras, solo lo ven ellas y quien administra.</span>' : '',
      aviso: function (r) { return r.data && r.data.en_revision ? 'Quedó en revisión. Se avisó a ' + r.data.revisores.join(', ') + '.' : 'Video guardado.'; },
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
    // Un link a un video (tarjeta o fila): se abre su página; con Ctrl o la rueda, en otra pestaña.
    var conTecla = ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button === 1;
    if (vista_ === 'video' && ev.target.closest('.js-bce-comentar')) { var mc = porCodigo(video_); if (mc) SigsoBiblioEspacios.comentar('video', mc.codigo, mc.titulo); return; }
    if (vista_ === 'video' && clicVideo(ev)) return;
    if (esCentro(vista_) && SigsoBiblioCentro.click(ev)) return;
    var es = ev.target.closest('.js-bb-estante');
    if (es) { verTodo_ = es.getAttribute('data-id'); busca_ = ''; filtroMarca_ = filtroUso_ = filtroQuien_ = ''; corto_ = false; pintar(true); window.scrollTo(0, 0); return; }
    if (ev.target.closest('.js-bb-inicio')) { verTodo_ = ''; busca_ = ''; filtroMarca_ = filtroUso_ = filtroQuien_ = ''; corto_ = false; pintar(true); return; }
    if (ev.target.closest('.js-bb-corto')) { corto_ = !corto_; pintar(true); return; }
    var dz = ev.target.closest('.js-bb-desliza');
    if (dz) {
      var fila = dz.closest('.bb2-estante').querySelector('.bb2-estante__fila');
      if (fila) fila.scrollBy({ left: Number(dz.getAttribute('data-dir')) * Math.max(240, fila.clientWidth - 80), behavior: U.reducirMovimiento && U.reducirMovimiento() ? 'auto' : 'smooth' });
      return;
    }
    var mk = ev.target.closest('.js-bb-marca');
    if (mk) { filtroMarca_ = mk.getAttribute('data-v') || ''; filtroUso_ = filtroQuien_ = busca_ = ''; corto_ = false; verTodo_ = ''; irA('inicio'); return; }
    if (ev.target.closest('.js-bb-mi-ruta')) { if (window.SigsoShell && SigsoShell.irAItem) SigsoShell.irAItem('depto_plataformas', 'ruta'); return; }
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
    if (ev.target.closest('.js-bb-limpiar')) { filtroMarca_ = filtroUso_ = filtroQuien_ = busca_ = ''; corto_ = false; pintar(true); return; }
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
    var av = ev.target.closest('.js-bb-av-modo, .js-bb-av-cuales, .js-bb-av-abrir');
    if (av) {
      var avId = av.getAttribute('data-id');
      if (av.classList.contains('js-bb-av-modo')) { avModo_ = avId; avAbierto_ = ''; } else if (av.classList.contains('js-bb-av-cuales')) avTodos_ = avId === 'todos'; else avAbierto_ = avAbierto_ === avId ? '' : avId;
      pintar(true);
      return;
    }
    if ((av = ev.target.closest('.js-bb-ck-filtro'))) { ckFiltro_ = av.getAttribute('data-id'); pintar(true); return; }
    if ((av = ev.target.closest('.js-bb-ck-conf'))) { av.disabled = true; confirmar(porCodigo(av.closest('[data-codigo]').getAttribute('data-codigo'))); return; }
    if ((av = ev.target.closest('.js-bb-ck-todos'))) { confirmarVistos(av); return; }
    if (ev.target.closest('.js-bb-declarar')) { declararVistos(); return; }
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
    if (bev && bev.tagName === 'A' && conTecla) return;
    if (bev) {
      ev.preventDefault();
      var mc = porCodigo((bev.closest('[data-codigo]') || bev).getAttribute('data-codigo'));
      if (mc) { if (bev.classList.contains('js-bb-rendir')) rendir(mc); else ver(mc); }
      return;
    }
    var fila = ev.target.closest('[data-bb]');
    var m = fila && porId(fila.getAttribute('data-bb'));
    if (!m) return;
    if (ev.target.closest('.bb-tarjeta__sel, .bb2-card__sel')) return; // lo maneja «change» (el clic en la etiqueta llega dos veces)
    if (ev.target.closest('.js-bb-reenviar')) { ver(m, fila.getAttribute('data-destino') || ''); return; }
    if (ev.target.closest('.js-bb-ver')) { if (conTecla && ev.target.closest('a.js-bb-ver')) return; ev.preventDefault(); ver(m); }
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
    if (t.matches('.js-bb-pill')) {
      var f = t.getAttribute('data-f');
      if (f === 'marca') filtroMarca_ = t.value; else if (f === 'uso') filtroUso_ = t.value; else filtroQuien_ = t.value;
      pintar(true);
      var igual = document.querySelector('#biblioteca-v2 .js-bb-pill[data-f="' + f + '"]'); if (igual) igual.focus();
      return;
    }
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
  document.addEventListener('toggle', function (ev) { if (ev.target.matches && ev.target.matches('.bb-ck-g')) ckAb_[ev.target.getAttribute('data-g')] = ev.target.open; }, true);
  var esperaBusca_ = null;
  document.addEventListener('input', function (ev) {
    if (ev.target.matches && esPlat(vista_) && modPlat(vista_) && ev.target.closest('#biblioteca-v2') && modPlat(vista_).entrada(ev)) return;
    if (esCentro(vista_) && ev.target.closest('#biblioteca-v2') && SigsoBiblioCentro.entrada(ev)) return;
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
    v = String(v || '');
    if (v.indexOf('video:') === 0) { var cod = v.slice(6); if (cod !== video_) tabVideo_ = ''; video_ = cod; v = 'video'; }
    if (window.SigsoBiblioPodcast && v.indexOf('capitulos') === 0) { SigsoBiblioPodcast.enfocar(v.slice(10)); v = 'capitulos'; }
    if (window.SigsoBiblioCentro) { if (v.indexOf('empresa:') === 0) { SigsoBiblioCentro.enfocar(v.slice(8)); v = 'empresa'; } else if (v === 'centro') SigsoBiblioCentro.enfocar(''); else if (v === 'empresa' && !SigsoBiblioCentro.ruta()) v = 'centro'; }
    if (ANTES[v]) v = ANTES[v]; // los links de antes de la fase 2
    if (AL_DEPTO[v]) { if (window.SigsoShell && SigsoShell.irAItem) { SigsoShell.irAItem('depto_plataformas', AL_DEPTO[v]); return; } v = 'inicio'; }
    if (pendiente_ && pendiente_.vista !== v) pendiente_ = null; // se fue a otra parte: la acción pendiente ya no corresponde
    vista_ = VISTAS[v] ? v : 'centro';
    if ((vista_ === 'centro' || vista_ === 'empresa' || ESPACIOS.indexOf(vista_) !== -1) && !window.SigsoBiblioCentro) vista_ = 'inicio';
    if (vista_ === 'video' && !video_) vista_ = 'inicio';
    if (SOLO_ADMIN.indexOf(vista_) !== -1 && datos_ && !admin()) vista_ = 'inicio';
    if (vista_ === 'porrevisar' && datos_ && !veRevision()) vista_ = 'inicio';
    if (soloEquipo(vista_) && datos_ && !vePlat()) vista_ = 'inicio';
    if (vista_ !== 'video') { detenerVideo(); destinoInicial_ = ''; } else if (tiempo_ && tiempo_.cod !== video_) detenerVideo();
    ultimaDe_[areaDe(vista_).id] = vista_;
    if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(vista_ === 'video' ? 'video:' + video_ : vista_ === 'empresa' ? 'empresa:' + SigsoBiblioCentro.ruta() : vista_ === 'capitulos' && SigsoBiblioPodcast.ruta() ? 'capitulos:' + SigsoBiblioPodcast.ruta() : vista_, vista_ === 'capitulos' ? 'capitulos' : vista_ === 'empresa' ? 'empresa:' + SigsoBiblioCentro.ruta().split(':')[0] : FUERA_MENU[vista_] || '');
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
    if (window.SigsoBiblioCentro && window.SigsoBiblioAdmin) {
      if (!SigsoBiblioCentro.datos()) pedirParaPaleta('centro', 'getCentroBiblioteca', function (d) { if (!SigsoBiblioCentro.datos()) SigsoBiblioCentro.recibir(d); });
      else { var bg = SigsoBiblioAdmin.paleta(q); if (bg) grupos.push(bg); }
    }
    var mats = activos().filter(function (m) { return normal(m.codigo + ' ' + m.titulo).indexOf(q) !== -1; }).slice(0, 5);
    if (mats.length) {
      grupos.push({ grupo: 'Material', items: mats.map(function (m) {
        return { titulo: m.titulo, detalle: m.codigo + ' · Plataformas › Material', icono: 'libro',
          ejecutar: function () { ver(m); } };
      }) });
    }
    return grupos;
  } });

  var porDefecto_ = false;
  if (window.SigsoBiblioCentro) SigsoBiblioCentro.conectar({
    api: api, aviso: aviso, materiales: activos, version: function () { return datosEn_; }, tarjeta: tarjeta2, avance: tiraAvance,
    imagen: function (m) { return PORTADA_ELEGIDA[m.codigo] && PORTADA_ELEGIDA[m.codigo] === (m.version || 1) ? 'assets/biblioteca/portadas/' + m.codigo + '.jpg' : m.miniatura; },
    menu: function () { registrarArbol(); if (window.SigsoShell && SigsoShell.refrescarArbol) SigsoShell.refrescarArbol(); },
    pintar: function () { pintar(true); }, recargar: function () { cargar(true); }, ir: irA
  });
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
    abrirCodigo: function (cod) { if (cod) irA('video:' + cod); }
  };
})();
