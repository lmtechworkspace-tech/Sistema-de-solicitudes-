'use strict';

/**
 * router.js — equivalente de BACKOFFICE_ACTIONS + responderResultado_ +
 * resolverContextoPortal_ en backend/backoffice/Code.gs: un mapa accion ->
 * funcion de logica, y una traduccion uniforme del resultado a {status,
 * body} HTTP.
 *
 * ARREGLO DE SEGURIDAD respecto de la version anterior de este archivo: ya
 * NO se acepta un `contexto` mandado por el cliente en el cuerpo de la
 * peticion (eso permitia a cualquiera declararse rol:'ADM' y saltarse todos
 * los permisos -- un hueco real, documentado como temporal cuando se agrego
 * la primera version de este router). Ahora, para toda accion protegida, el
 * contexto se resuelve del lado del servidor a partir de `data.portal_token`
 * contra SESIONES_PORTAL/CUENTAS_PORTAL -- exactamente como ya hacia
 * resolverContextoPortal_ en el .gs, mismo campo, mismo nombre (asi el
 * frontend actual, que ya manda portal_token, no necesita cambios cuando se
 * apunte a este servidor).
 *
 * PENDIENTE, documentado y no fingido: el .gs valida ademas, por cada
 * accion, que la cuenta tenga el MODULO requerido (MODULO_POR_ACCION /
 * resolverContextoPortal_) -- una capa de autorizacion mas fina que el rol.
 * Todavia no se porta: no hay suficientes modulos migrados para que valga la
 * pena el mapa completo. Cuando se porten mas, agregar ese mapa aqui mismo.
 */

const Catalogos = require('../logica/catalogos');
const Portal = require('../logica/portal');
const CuentasPortal = require('../logica/cuentasPortal');
const PersonasAccesos = require('../logica/personasAccesos');
const ModulosOcultos = require('../logica/modulosOcultos');
const Sesiones = require('../logica/sesiones');
const Solicitudes = require('../logica/solicitudes');
const SolicitudesBO = require('../logica/solicitudesBackoffice');
const ServiciosSolicitud = require('../logica/serviciosSolicitud');
const SolicitudesPublico = require('../logica/solicitudesPublico');
const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Jefatura = require('../logica/jefatura');
const Dashboard = require('../logica/dashboard');
const Gerencia = require('../logica/gerencia');
const Notificaciones = require('../logica/notificaciones');
const Sistema = require('../logica/sistema');
const Comentarios = require('../logica/comentarios');
const Novedades = require('../logica/novedades');
const Pausas = require('../logica/pausas');
const ResumenGerencia = require('../logica/resumenGerencia');
const CumplimientoResponsables = require('../logica/cumplimientoResponsables');
const AvisoCumplimiento = require('../logica/avisoCumplimiento');
const MiEquipo = require('../logica/miEquipo');
const SaludConfig = require('../logica/saludConfig');
const CaminoSgc = require('../logica/caminoSgc');
const ControlDocumentalSgc = require('../logica/controlDocumentalSgc');
const PersonasPanelSgc = require('../logica/personasPanelSgc');
const Actividades = require('../logica/actividades');
const Proyectos = require('../logica/proyectos');
const Calidad = require('../logica/calidadSgc');
const DocumentosVivos = require('../logica/documentosVivosSgc');
const CargaDriveSgc = require('../logica/cargaDriveSgc');
const Personas = require('../logica/personasSgc');
const OficinaVirtual = require('../logica/oficinaVirtual');
const OficinaConvivencia = require('../logica/oficinaConvivencia');
const Biblioteca = require('../logica/biblioteca');
const BibliotecaApi = require('../logica/bibliotecaApi');
const NoConformidades = require('../logica/noConformidadesSgc');
const Auditorias = require('../logica/auditoriasSgc');
const Quejas = require('../logica/quejasSgc');
const Preparacion = require('../logica/preparacionSgc');
const ReunionCoord = require('../logica/reunionCoordinacion');
const Minutas = require('../logica/minutas');
const Responsabilidades = require('../logica/responsabilidades');
const AvisosControl = require('../logica/avisosControl');
const Proveedores = require('../logica/proveedoresSgc');
const RevisionDireccion = require('../logica/revisionDireccionSgc');
const Objetivos = require('../logica/objetivosSgc');
const MatrizCobertura = require('../logica/matrizCoberturaSgc');
const Alcance = require('../logica/alcanceSgc');
const Contexto = require('../logica/contextoSgc');
const Riesgos = require('../logica/riesgosSgc');
const Procesos = require('../logica/procesosSgc');
const Indicadores = require('../logica/indicadoresSgc');
const Tablero = require('../logica/tableroSgc');
const Prestaciones = require('../logica/prestacionesSgc');
const ControlInterno = require('../logica/controlInterno');
const ReportesDepto = require('../logica/departamentosReportes');
const IndicadoresDepto = require('../logica/indicadoresDepto');
const InformesGestion = require('../logica/informesGestion');
const AgendaDepto = require('../logica/agendaDepto');
const ControlInternoImportar = require('../logica/controlInternoImportar');
const ControlInternoReportes = require('../logica/controlInternoReportes');
const ControlInternoConvenios = require('../logica/controlInternoConvenios');
const ControlInternoSII = require('../logica/controlInternoSII');
const ControlInternoRobot = require('../logica/controlInternoRobot');
const OrdenTrabajo = require('../logica/ordenTrabajo');
const ReporteActividades = require('../logica/reporteActividades');
const EvidenciaClausulaSgc = require('../logica/evidenciaClausulaSgc');
const ReporteProyecto = require('../logica/reporteProyecto');
const LibroProyecto = require('../logica/libroProyecto');
const NotificacionesApp = require('../logica/notificacionesApp');
const AvisosTelefono = require('../logica/avisosTelefono');
const Inicio = require('../logica/inicio');
const Auth = require('../logica/auth');
const Perfiles = require('../logica/perfiles');
const RecuperarPassword = require('../logica/recuperarPassword');
const SuperAdminPanel = require('../logica/superAdminPanel');
const DirectorioPersonas = require('../logica/directorioPersonas');
const ReportePdf = require('../logica/reportePdf');
const ReporteExcel = require('../logica/reporteExcel');
const ArchivosSolicitud = require('../logica/archivosSolicitud');
const Preferencias = require('../logica/preferencias');
const FinanzasBoveda = require('../logica/finanzasBoveda');
const FinanzasAreas = require('../logica/finanzasAreas');
const FinanzasBancos = require('../logica/finanzasBancos');
const FinanzasCobranza = require('../logica/finanzasCobranza');
const FinanzasCotejoSii = require('../logica/finanzasCotejoSii');
const FinanzasEstadoPlanillas = require('../logica/finanzasEstadoPlanillas');
const FinanzasBovedaV6 = require('../logica/finanzasBoveda');
const FinanzasPresupuesto = require('../logica/finanzasPresupuesto');
const FinanzasCierre = require('../logica/finanzasCierre');
const FinanzasPagadores = require('../logica/finanzasPagadores');
const FinanzasAvisos = require('../logica/finanzasAvisos');
const FinanzasCatalogos = require('../logica/finanzasCatalogos');
const FinanzasOperaciones = require('../logica/finanzasOperaciones');
const FinanzasConciliacion = require('../logica/finanzasConciliacion');
const FinanzasFondos = require('../logica/finanzasFondos');
const FinanzasClientes = require('../logica/finanzasClientes');
const FinanzasPlanificacion = require('../logica/finanzasPlanificacion');
const FinanzasExportar = require('../logica/finanzasExportar');
const FinanzasReglas = require('../logica/finanzasReglas');
const FinanzasCargas = require('../logica/finanzasCargas');
const FinanzasLibro = require('../logica/finanzasLibro');
const FinanzasRegistro = require('../logica/finanzasRegistro');
const FinanzasHoja = require('../logica/finanzasHoja');
const FinanzasInformes = require('../logica/finanzasInformes');
const FinanzasRevision = require('../logica/finanzasRevision');
const FinanzasDeudas = require('../logica/finanzasDeudas');
const FinanzasDocBanco = require('../logica/finanzasDocBanco');
const FinanzasCuentaPaso = require('../logica/finanzasCuentaPaso');
const FinanzasPanorama = require('../logica/finanzasPanorama');
const FinanzasProyectosFin = require('../logica/finanzasProyectosFin');
const FinanzasPrestamosSocio = require('../logica/finanzasPrestamosSocio');
const FinanzasEntreEmpresas = require('../logica/finanzasEntreEmpresas');
const FinanzasRespaldo = require('../logica/finanzasRespaldo');
const FinanzasRobotBci = require('../logica/finanzasRobotBci');
const FinanzasRobotSii = require('../logica/finanzasRobotSii');
const FinanzasRobotFalta = require('../logica/finanzasRobotFalta');
const FinanzasTraidos = require('../logica/finanzasTraidos');
const Credenciales = require('../logica/credenciales');
const CredClientes = require('../logica/credencialesClientes');
const CredPersonas = require('../logica/credencialesPersonas');
const Hompy = require('../logica/hompy');
const Respaldo = require('../logica/respaldoDocumental');
const Checklist = require('../logica/checklist');
const PortalClientes = require('../logica/portalClientes');

// Acciones que NO requieren una sesion ya resuelta: o bien la crean
// (portalLogin), o bien resuelven su propio token internamente y devuelven
// forbidden si no sirve (portalLogout/portalSesion/portalCambiarPassword) --
// mismo contrato que Portal.gs, que las expone como self-service, no como
// acciones gateadas por rol. crearSolicitud tambien es publica a proposito:
// es el formulario de ingreso (backend/intake), que cualquier persona sin
// cuenta puede enviar -- igual que en Apps Script, donde Intake es un
// proyecto separado sin gate de identidad.
// Opción B del hallazgo 1 (auditoría Codex 2026-10-08): ver o tocar una solicitud
// desde las páginas públicas exige PROBAR el correo (sesión de la plataforma con
// ese correo, o el pase que da el código enviado a ese correo). Saber el número
// y el correo ya no basta. requiere_codigo le dice a la página que pida el código.
function conCorreoVerificado_(accion, fn) {
  return (db, data, meta) => {
    data = data || {};
    // Con la sesión de la plataforma y sin correo indicado (p. ej. los adjuntos de
    // «Nueva solicitud»): se usa el correo de la cuenta que corresponde a esa solicitud.
    if (!data.email && data.portal_token && data.solicitud_id) {
      const sol = leerFilas_(db, 'SOLICITUDES', COLUMNAS.SOLICITUDES).find((x) => x.solicitud_id === data.solicitud_id);
      const igual = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
      const propio = sol && SolicitudesPublico.correosVerificados_(db, { portal_token: data.portal_token })
        .find((e) => igual(e, sol.solicitante_email) || (!!sol.es_cliente && igual(e, sol.correo_cliente)));
      if (propio) data = Object.assign({}, data, { email: propio });
    }
    if (!SolicitudesPublico.correoVerificado_(db, data, accion)) {
      return { _forbidden: true, requiere_codigo: true, message: 'Para ver o modificar esta solicitud, confirma tu correo con el código que te enviaremos.' };
    }
    return fn(db, data, meta);
  };
}

const ACCIONES_PUBLICAS = new Set([
  // Robot TGR de la oficina (2026-10-02): el PC se identifica con su propia
  // llave (se verifica adentro, contra el hash guardado), no con una sesión.
  'robotAgenteTomar', 'robotAgentePaso', 'robotAgenteEntregar', 'robotAgenteParcial',
  'portalLogin', 'portalLogout', 'portalSesion', 'portalCambiarPassword', 'crearSolicitud',
  'consultarEstado', 'solicitarCodigoAcceso', 'misSolicitudes', 'verificarCodigoAcceso',
  'editarSubsolicitud', 'eliminarArchivo', 'responderConsulta', 'enviarMensajeSolicitud', 'validarCierre',
  'getCatalogos',
  // Apagado de Apps Script (2026-09-27): lo que quedaba del Intake. subirArchivo
  // prueba la propiedad con el correo (ver archivosSolicitud.js) y crearQuejaSgc
  // es el formulario público de quejas, sin cuenta por diseño (PRO-07).
  'subirArchivo', 'crearQuejaSgc',
  // Podcast (2026-12-05): el formulario del invitado, sin cuenta por diseño (enlace
  // personal con token o postulación abierta si el módulo la activó; topes adentro).
  'podcastFormularioPublico', 'podcastEnviarFormulario', 'podcastFormularioInicio',
  // 07-12: la página del testimonio del invitado (enlace personal con token; topes adentro).
  'podcastTestimonioPublico', 'podcastEnviarTestimonio',
  // Respaldo documental (v17): la página del cliente (documentos.html#t=…), sin cuenta
  // por diseño. Lo único que identifica es el token del pedido; topes adentro.
  'respaldoPublicoVer', 'respaldoPublicoMarcar', 'respaldoPublicoQuitar', 'respaldoPublicoEnviar',
  // Fase "Recuperar contraseña" (Arquitectura de Accesos, 2026-09-19):
  // quien la pide todavía no tiene sesión -- es justamente el problema
  // que resuelven. Anti-enumeración adentro de recuperarPassword.js, no
  // acá (mismo criterio que portalLogin).
  'portalSolicitarRecuperacion', 'portalRestablecerPassword'
]);

const ACCIONES = {
  portalLogin: (db, data, meta) => Portal.login(db, data, meta && meta.ip),
  portalLogout: (db, data) => Portal.logout(db, data),
  portalSesion: (db, data) => Portal.sesion(db, data),
  portalCambiarPassword: (db, data) => Portal.cambiarPassword(db, data),
  portalSolicitarRecuperacion: (db, data) => RecuperarPassword.solicitarRecuperacion(db, data),
  portalRestablecerPassword: (db, data) => RecuperarPassword.restablecerPassword(db, data),

  listarCuentasPortal: (db, data, contexto) => CuentasPortal.listar(db, data, contexto),
  gestionarCuentaPortal: (db, data, contexto) => CuentasPortal.gestionar(db, data, contexto),
  // E1.1 (16-12-2026): Administración › Personas y accesos (solo lectura, solo ADM).
  getPersonasAccesos: (db, data, contexto) => PersonasAccesos.resumen(db, data, contexto),
  // E1.2: la grilla manda -- cada nivel se escribe en la fuente que revisa el módulo.
  guardarAccesosPersona: (db, data, contexto) => PersonasAccesos.guardar(db, data, contexto),
  getHistorialAccesos: (db, data, contexto) => PersonasAccesos.historial(db, data, contexto),

  guardarCatalogo: (db, data, contexto) => Catalogos.guardar(db, data, contexto),
  listarCatalogo: (db, data, contexto) => Catalogos.listar(db, data, contexto),

  // Opción B: quien crea la solicitud recibe un pase SOLO para ella (sus adjuntos).
  crearSolicitud: async (db, data) => {
    const r = await Solicitudes.crearSolicitud(db, data);
    if (r && r.solicitud_id && !r._validationError && !r._forbidden) r.pase_acceso = SolicitudesPublico.crearPaseAcceso_((data || {}).solicitante_email, r.solicitud_id, 'creacion');
    return r;
  },
  getCatalogos: (db) => Catalogos.getCatalogosPublicos(db),
  getClientes: (db) => Catalogos.getClientes(db),
  // E4 (17-12-2026): el maestro de clientes (Administración › Organización › Clientes).
  clientesMaestro: (db, data, contexto) => require('../logica/clientesMaestro').listar(db, data, contexto),
  guardarClienteMaestro: (db, data, contexto) => require('../logica/clientesMaestro').guardar(db, data, contexto),
  subirArchivo: conCorreoVerificado_('subirArchivo', (db, data) => ArchivosSolicitud.subirArchivo(db, data)),
  crearQuejaSgc: (db, data) => Quejas.crearPublica(db, data),

  consultarEstado: conCorreoVerificado_('consultarEstado', (db, data) => SolicitudesPublico.estadoPublico(db, data.solicitud_id, data.email)),
  verificarCodigoAcceso: (db, data) => SolicitudesPublico.verificarCodigoAcceso(db, data),
  solicitarCodigoAcceso: (db, data) => SolicitudesPublico.solicitarCodigoAcceso(db, data),
  misSolicitudes: (db, data) => SolicitudesPublico.misSolicitudes(db, data),
  editarSubsolicitud: conCorreoVerificado_('editarSubsolicitud', (db, data) => SolicitudesPublico.editarSubsolicitud(db, data)),
  eliminarArchivo: conCorreoVerificado_('eliminarArchivo', (db, data) => SolicitudesPublico.eliminarArchivo(db, data)),
  responderConsulta: conCorreoVerificado_('responderConsulta', (db, data) => SolicitudesPublico.responderConsulta(db, data)),
  // Etapa 3: el solicitante escribe en la conversación (mismo control de correo).
  enviarMensajeSolicitud: conCorreoVerificado_('enviarMensajeSolicitud', (db, data) => SolicitudesPublico.enviarMensajeSolicitud(db, data)),
  validarCierre: conCorreoVerificado_('validarCierre', (db, data) => SolicitudesPublico.validarCierre(db, data)),

  actualizarEstado: (db, data, contexto) => SolicitudesBO.actualizarEstado(db, data, contexto),
  actualizarPrioridad: (db, data, contexto) => SolicitudesBO.actualizarPrioridad(db, data, contexto),
  comprometerFecha: (db, data, contexto) => SolicitudesBO.comprometerFecha(db, data, contexto),
  derivarSolicitud: (db, data, contexto) => SolicitudesBO.derivarSolicitud(db, data, contexto),
  editarContenidoSubsolicitud: (db, data, contexto) => SolicitudesBO.editarContenidoSubsolicitud(db, data, contexto),
  getSolicitudDetalle: (db, data, contexto) => SolicitudesBO.getDetalle(db, data.solicitud_id, contexto),
  // Solicitudes, etapa 2 (2026-10-05): pedidos a departamentos. Catálogo de
  // servicios por departamento (lo arma su jefatura) y "Tomar" de la cola.
  tomarItemSolicitud: (db, data, contexto) => SolicitudesBO.tomarItem(db, data, contexto),
  // 2026-10-07: el camino del ítem — «Recibir y dar fecha» (uno o varios ítems, un aviso).
  recibirItemsSolicitud: (db, data, contexto) => SolicitudesBO.recibirItems(db, data, contexto),
  catalogoServiciosSolicitud: (db) => ServiciosSolicitud.catalogo(db),
  // Solicitudes, etapa 4: reportes de pedidos por departamento, servicio y persona.
  reporteSolicitudes: (db, data, contexto) => require('../logica/reporteSolicitudes').reporte(db, data, contexto),
  listarServiciosSolicitudAdmin: (db, data, contexto) => ServiciosSolicitud.listarAdmin(db, data, contexto),
  guardarServicioSolicitud: (db, data, contexto) => ServiciosSolicitud.guardar(db, data, contexto),
  importarServiciosSolicitudDesdeProcesos: (db, data, contexto) => ServiciosSolicitud.importarDesdeProcesos(db, data, contexto),
  // §8.3 del handoff de migracion: motor de PDF en Node (pdfkit), primer
  // modulo completo (antes stub inline, ver git blame). descargar() es
  // async (genera el PDF con pdfkit) -- ejecutarAccion ya espera con
  // await cualquier accion que devuelva una Promise.
  descargarOrdenTrabajo: (db, data, contexto) => OrdenTrabajo.descargar(db, data, contexto),
  // R-3 de la auditoría de reportes: el reporte v2 tal como se ve, impreso con
  // Chromium en el servidor (ver logica/reportePdf.js y logica/pdfChromium.js).
  // Cualquier sesión: solo imprime lo que esa persona ya tiene en pantalla.
  generarPdfReporte: (db, data, contexto) => ReportePdf.generarPdfReporte(db, data, contexto),
  // R-4: Excel real (Resumen + una hoja por tabla) en vez de CSV. Cualquier sesión:
  // exporta lo que esa persona ya tiene en pantalla (ver logica/reporteExcel.js).
  generarExcelReporte: (db, data, contexto) => ReporteExcel.generarExcelReporte(db, data, contexto),

  listarJefaturas: (db, data, contexto) => Jefatura.listar(db, data, contexto),
  gestionarJefatura: (db, data, contexto) => Jefatura.gestionar(db, data, contexto),

  getDashboardData: (db, data, contexto) => Dashboard.getData(db, data, contexto),
  getColaSolicitudes: (db, data, contexto) => Dashboard.getCola(db, data, contexto),
  getPautaTrabajo: (db, data, contexto) => Dashboard.getPautaDesarrollador(db, data, contexto),

  getPanelGerencia: (db, data, contexto) => Gerencia.getPanel(db, data, contexto),
  getResumenGerencia: (db, data, contexto) => ResumenGerencia.getResumen(db, data, contexto),
  // Plan de control y certificación (P3): índice de cumplimiento por responsable.
  getCumplimientoResponsables: (db, data, contexto) => CumplimientoResponsables.getCumplimiento(db, data, contexto),
  // P3: justificar un atraso y que la jefatura lo revise (no cambia el índice).
  justificarAtrasoCumplimiento: (db, data, contexto) => CumplimientoResponsables.justificar(db, data, contexto),
  revisarJustificacionCumplimiento: (db, data, contexto) => CumplimientoResponsables.revisarJustificacion(db, data, contexto),
  // P4: el aviso de los lunes. Administración puede verlo antes y mandarlo a mano.
  previsualizarAvisoCumplimiento: (db, data, contexto) => AvisoCumplimiento.previsualizar(db, data, contexto),
  enviarAvisoCumplimientoAhora: (db, data, contexto) => AvisoCumplimiento.enviarAhora(db, data, contexto),
  getMiEquipo: (db, data, contexto) => MiEquipo.getMiEquipo(db, data, contexto),
  getSaludConfig: (db, data, contexto) => SaludConfig.getSalud(db, data, contexto),
  arreglarSaludConfig: (db, data, contexto) => SaludConfig.arreglar(db, data, contexto),
  getCaminoCertificacionSgc: (db, data, contexto) => CaminoSgc.getCamino(db, data, contexto),
  aplicarEtiquetasSgc: (db, data, contexto) => CaminoSgc.aplicarEtiquetas(db, data, contexto),
  // SIGSO v2, Módulo 8B: control documental y arreglos en lote.
  getControlDocumentalSgc: (db, data, contexto) => ControlDocumentalSgc.getControl(db, data, contexto),
  actualizarDocumentosEnLoteSgc: (db, data, contexto) => ControlDocumentalSgc.actualizarEnLote(db, data, contexto),
  // SIGSO v2, Módulo 8C: Personas v2 e inducciones en lote.
  getPanelPersonasSgc: (db, data, contexto) => PersonasPanelSgc.getPanel(db, data, contexto),
  registrarInduccionesEnLoteSgc: (db, data, contexto) => PersonasPanelSgc.registrarEnLote(db, data, contexto),
  getPanelJefatura: (db, data, contexto) => Jefatura.getPanel(db, data, contexto),

  listarLogsNotificaciones: (db, data, contexto) => Notificaciones.listarLogs(db, data, contexto),
  // Fase 3a del plan post-migracion: mismo Notificaciones.listarLogs de
  // arriba, pero bajo el nombre de accion REAL que llama el frontend
  // (admin.js) -- listarLogsNotificaciones nunca estuvo conectado al
  // sitio real (§4 del handoff: que exista en router.js no significa que
  // el frontend la use).
  listarLogs: (db, data, contexto) => Notificaciones.listarLogs(db, data, contexto),
  getEstadoSistema: (db, data, contexto) => Sistema.getEstadoSistema(db, data, contexto),
  agregarComentario: (db, data, contexto) => Comentarios.agregarComentario(db, data, contexto),
  listarCanalesAlerta: (db, data, contexto) => Notificaciones.listarCanalesAlerta(db, data, contexto),
  guardarCanalAlerta: (db, data, contexto) => Notificaciones.guardarCanalAlerta(db, data, contexto),
  getDirectorioAlerta: (db, data, contexto) => Notificaciones.getDirectorioAlerta(db, data, contexto),
  enviarAlertaManual: (db, data, contexto) => Notificaciones.enviarAlertaManual(db, data, contexto),
  enviarReporteGerenciaAhora: (db, data, contexto) => Notificaciones.enviarReporteGerenciaAhora(db, data, contexto),
  reportarPermisoNotificacionesSO: (db, data, contexto) => Notificaciones.reportarPermisoNotificacionesSO(db, data, contexto),
  listarPermisosNotificacionesSO: (db, data, contexto) => Notificaciones.listarPermisosNotificacionesSO(db, data, contexto),
  // Fase 3b del plan post-migracion: lado de lectura de notificaciones "en
  // vivo" (polling del cliente) -- sin gate de MODULO_POR_ACCION en el .gs
  // tampoco, ver la cabecera de notificacionesApp.js.
  // 28-12-2026: avisos en el celular y el computador (cualquier sesión, solo sobre sus propios equipos).
  avisosEquipoClave: (db, data, contexto) => AvisosTelefono.clave(db, data, contexto),
  avisosEquipoSuscribir: (db, data, contexto) => AvisosTelefono.suscribir(db, data, contexto),
  avisosEquipoQuitar: (db, data, contexto) => AvisosTelefono.quitar(db, data, contexto),
  avisosEquipoProbar: (db, data, contexto) => AvisosTelefono.probar(db, data, contexto),
  sincronizarNotificacionesApp: (db, data, contexto) => NotificacionesApp.sincronizar(db, data, contexto),
  marcarNotificacionAppLeida: (db, data, contexto) => NotificacionesApp.marcarLeida(db, data, contexto),
  marcarTodasNotificacionesAppLeidas: (db, data, contexto) => NotificacionesApp.marcarTodasLeidas(db, data, contexto),
  // Fase 3b: un solo viaje para la pantalla de Inicio (M-02) -- ver la
  // cabecera de inicio.js para el gate de modulo que NO se porta a proposito.
  getInicio: (db, data, contexto) => Inicio.getResumen(db, data, contexto),
  // E2 «Una sola lista de tareas»: lo mío que vive fuera de ACTIVIDADES (solo lee).
  getMiTrabajoOtros: (db, data, contexto) => require('../logica/miTrabajoOtros').listar(db, data, contexto),
  // E3 «Reuniones: un solo lugar»: todas las reuniones que la persona puede ver (solo lee).
  listarReunionesTodas: (db, data, contexto) => require('../logica/reuniones').listar(db, data, contexto),

  // Fase 3c del plan post-migracion: gestion de cuentas de staff (USUARIOS,
  // RN-030) y perfil propio -- ver auth.js/perfiles.js. suspenderInactivos
  // como cron queda fuera (no aplica a un servidor Node siempre encendido).
  gestionarUsuario: (db, data, contexto) => Auth.gestionarUsuario(db, data, contexto),
  listarUsuarios: (db, data, contexto) => Auth.listarUsuarios(db, data, contexto),
  getMiPerfil: (db, data, contexto) => Perfiles.getMiPerfil(db, data, contexto),
  // Foto de perfil (portada a Node+R2 2026-09-22, ver perfiles.js).
  guardarFotoPerfil: (db, data, contexto) => Perfiles.guardarFoto(db, data, contexto),
  eliminarFotoPerfil: (db, data, contexto) => Perfiles.eliminarFoto(db, data, contexto),
  getFotosPerfil: (db, data, contexto) => Perfiles.getFotosDe(db, data, contexto),

  // Modulo Novedades (mismos nombres de accion que BACKOFFICE_ACTIONS en el .gs).
  listarAreasPublicablesNovedad: (db, data, contexto) => Novedades.listarAreasPublicables(db, data, contexto),
  getFeedNovedades: (db, data, contexto) => Novedades.getFeed(db, data, contexto),
  getDetalleNovedad: (db, data, contexto) => Novedades.getDetalle(db, data, contexto),
  getHistorialNovedad: (db, data, contexto) => Novedades.getHistorial(db, data, contexto),
  publicarNovedad: (db, data, contexto) => Novedades.publicar(db, data, contexto),
  aprobarNovedad: (db, data, contexto) => Novedades.aprobar(db, data, contexto),
  devolverNovedad: (db, data, contexto) => Novedades.devolver(db, data, contexto),
  rechazarNovedad: (db, data, contexto) => Novedades.rechazar(db, data, contexto),
  reenviarNovedad: (db, data, contexto) => Novedades.reenviar(db, data, contexto),
  listarPendientesAprobacionNovedad: (db, data, contexto) => Novedades.listarPendientesAprobacion(db, data, contexto),
  misPendientesNovedad: (db, data, contexto) => Novedades.misPendientes(db, data, contexto),
  despublicarNovedad: (db, data, contexto) => Novedades.despublicar(db, data, contexto),
  marcarLeidaNovedad: (db, data, contexto) => Novedades.marcarLeida(db, data, contexto),
  descargarAdjuntoNovedad: (db, data, contexto) => Novedades.descargarAdjunto(db, data, contexto),
  getLectoresNovedad: (db, data, contexto) => Novedades.getLectores(db, data, contexto),
  getPanelCumplimientoNovedad: (db, data, contexto) => Novedades.getPanelCumplimiento(db, data, contexto),

  // Modulo Pausas activas (mismos nombres de accion que BACKOFFICE_ACTIONS).
  listarPausasConfig: (db, data, contexto) => Pausas.listarConfig(db, data, contexto),
  guardarPausasConfig: (db, data, contexto) => Pausas.guardarConfig(db, data, contexto),
  listarPausasCoordinadores: (db, data, contexto) => Pausas.listarCoordinadores(db, data, contexto),
  gestionarPausasCoordinador: (db, data, contexto) => Pausas.gestionarCoordinador(db, data, contexto),
  listarPausasTrabajadores: (db, data, contexto) => Pausas.listarTrabajadores(db, data, contexto),
  gestionarPausasTrabajador: (db, data, contexto) => Pausas.gestionarTrabajador(db, data, contexto),
  sembrarRosterPausas: (db, data, contexto) => Pausas.sembrarRosterDesdeCuentas(db, data, contexto),
  asignarModuloPausasRoster: (db, data, contexto) => Pausas.asignarModuloPausasRoster(db, data, contexto),
  listarPausasProgramadas: (db, data, contexto) => Pausas.listarProgramadas(db, data, contexto),
  programarPausasDelDia: (db, data, contexto) => Pausas.programarDelDiaAdmin(db, data, contexto),
  gestionarPausaProgramada: (db, data, contexto) => Pausas.gestionarPausaProgramada(db, data, contexto),
  getPausaHoyTrabajador: (db, data, contexto) => Pausas.getPausaHoyTrabajador(db, data, contexto),
  iniciarPausaParticipante: (db, data, contexto) => Pausas.iniciarPausaParticipante(db, { }, contexto),
  getMiHistorialPausas: (db, data, contexto) => Pausas.getMiHistorialPausas(db, data, contexto),
  registrarAsistenciaPausa: (db, data, contexto) => Pausas.registrarAsistencia(db, data, contexto),
  getPanelCoordinadorPausas: (db, data, contexto) => Pausas.getPanelCoordinador(db, data, contexto),
  gestionarPausaCoordinador: (db, data, contexto) => Pausas.gestionarPausaCoordinador(db, data, contexto),
  // Fase 2 del plan post-migracion (§10.2/§12 del handoff): evidencia
  // fotografica de Pausas, ultima accion de archivo gateada por R2.
  descargarEvidenciaPausa: (db, data, contexto) => Pausas.descargarEvidenciaPausa(db, data, contexto),
  registrarAsistenciaGrupalPausas: (db, data, contexto) => Pausas.registrarAsistenciaGrupal(db, data, contexto),
  getReporteCumplimientoPausas: (db, data, contexto) => Pausas.getReporteCumplimiento(db, data, contexto),
  descargarReporteCumplimientoPausasPdf: (db, data, contexto) => Pausas.descargarReporteCumplimientoPdf(db, data, contexto),
  listarRosterCoordinadorPausas: (db, data, contexto) => Pausas.listarRosterCoordinador(db, data, contexto),
  getHistorialTrabajadorPausas: (db, data, contexto) => Pausas.getHistorialTrabajador(db, data, contexto),
  getReporteGerenciaPausas: (db, data, contexto) => Pausas.getReporteGerencia(db, data, contexto),
  descargarReporteGerenciaPausasPdf: (db, data, contexto) => Pausas.descargarReporteGerenciaPdf(db, data, contexto),

  // Modulo Actividades / Gestion Operacional (v7.0). Motor base sobre el que
  // Proyectos.crearTarea/listarTareas son wrappers (Proyectos aun no portado).
  listarActividades: (db, data, contexto) => Actividades.listar(db, data, contexto),
  getDetalleActividad: (db, data, contexto) => Actividades.obtenerDetalle(db, data, contexto),
  crearActividad: (db, data, contexto) => Actividades.crear(db, data, contexto),
  confirmarActividad: (db, data, contexto) => Actividades.confirmar(db, data, contexto),
  checkinActividad: (db, data, contexto) => Actividades.checkin(db, data, contexto),
  validarActividad: (db, data, contexto) => Actividades.validar(db, data, contexto),
  cancelarActividad: (db, data, contexto) => Actividades.cancelar(db, data, contexto),
  reprogramarActividad: (db, data, contexto) => Actividades.reprogramar(db, data, contexto),
  panelEquipoActividades: (db, data, contexto) => Actividades.panelEquipo(db, data, contexto),
  reasignarActividad: (db, data, contexto) => Actividades.reasignar(db, data, contexto),
  pedirActualizacionActividad: (db, data, contexto) => Actividades.pedirActualizacion(db, data, contexto),
  getPanelGerenciaActividades: (db, data, contexto) => Actividades.getPanelGerencia(db, data, contexto),
  generarReporteActividades: (db, data, contexto) => Actividades.generarReporte(db, data, contexto),
  // §8.3 del handoff: motor de PDF (pdfkit) ya activo desde OrdenTrabajo --
  // este es el segundo incremento, reusa el mismo helper (pdfDocumento.js).
  descargarReporteActividadesPdf: (db, data, contexto) => ReporteActividades.descargarReporte(db, data, contexto),
  descargarActaReunionPdf: (db, data, contexto) => ReporteActividades.descargarActa(db, data, contexto),

  // Modulo Proyectos (v9.0+, incremento 1: MVP + Sala + reuniones/decisiones
  // + entregables/riesgos + plantillas + portafolio). Las TAREAS de un
  // proyecto son ACTIVIDADES -- crearTareaProyecto/listarTareasProyecto son
  // wrappers finos sobre Actividades (el resto del ciclo de vida de la tarea
  // sigue usando las acciones de Actividades ya conectadas arriba).
  listarProyectos: (db, data, contexto) => Proyectos.listar(db, data, contexto),
  listarMisTareasProyectos: (db, data, contexto) => Proyectos.listarMisTareas(db, data, contexto),
  listarMiBitacoraProyectos: (db, data, contexto) => Proyectos.listarMiBitacora(db, data, contexto),
  listarCalendarioProyectos: (db, data, contexto) => Proyectos.listarCalendario(db, data, contexto),
  guardarProyectoComoPlantilla: (db, data, contexto) => Proyectos.guardarComoPlantilla(db, data, contexto),
  listarPlantillasProyecto: (db, data, contexto) => Proyectos.listarPlantillas(db, data, contexto),
  marcarSalaVisitadaProyecto: (db, data, contexto) => Proyectos.marcarSalaVisitada(db, data, contexto),
  gestionarReunionProyecto: (db, data, contexto) => Proyectos.gestionarReunion(db, data, contexto),
  agregarAcuerdoReunionProyecto: (db, data, contexto) => Proyectos.agregarAcuerdoReunion(db, data, contexto),
  eliminarAcuerdoReunionProyecto: (db, data, contexto) => Proyectos.eliminarAcuerdoReunion(db, data, contexto),
  convertirAcuerdoEnTareaProyecto: (db, data, contexto) => Proyectos.convertirAcuerdoEnTarea(db, data, contexto),
  listarReunionesProyecto: (db, data, contexto) => Proyectos.listarReuniones(db, data, contexto),
  gestionarDecisionProyecto: (db, data, contexto) => Proyectos.gestionarDecision(db, data, contexto),
  listarDecisionesProyecto: (db, data, contexto) => Proyectos.listarDecisiones(db, data, contexto),
  getDetalleProyecto: (db, data, contexto) => Proyectos.getDetalle(db, data, contexto),
  getDetalleCompletoProyecto: (db, data, contexto) => Proyectos.getDetalleCompleto(db, data, contexto),
  crearProyecto: (db, data, contexto) => Proyectos.crear(db, data, contexto),
  actualizarProyecto: (db, data, contexto) => Proyectos.actualizar(db, data, contexto),
  eliminarProyecto: (db, data, contexto) => Proyectos.eliminar(db, data, contexto),
  gestionarIntegranteProyecto: (db, data, contexto) => Proyectos.gestionarIntegrante(db, data, contexto),
  gestionarHitoProyecto: (db, data, contexto) => Proyectos.gestionarHito(db, data, contexto),
  crearTareaProyecto: (db, data, contexto) => Proyectos.crearTarea(db, data, contexto),
  editarTareaProyecto: (db, data, contexto) => Proyectos.editarTarea(db, data, contexto),
  reasignarTareasProyecto: (db, data, contexto) => Proyectos.reasignarTareas(db, data, contexto),
  listarTareasProyecto: (db, data, contexto) => Proyectos.listarTareas(db, data, contexto),
  listarBitacoraProyecto: (db, data, contexto) => Proyectos.listarBitacora(db, data, contexto),
  listarSalaProyecto: (db, data, contexto) => Proyectos.listarSala(db, data, contexto),
  publicarEnSalaProyecto: (db, data, contexto) => Proyectos.publicarEnSala(db, data, contexto),
  convertirEventoEnTareaProyecto: (db, data, contexto) => Proyectos.convertirEventoEnTarea(db, data, contexto),
  gestionarEntregableProyecto: (db, data, contexto) => Proyectos.gestionarEntregable(db, data, contexto),
  revisarEntregableProyecto: (db, data, contexto) => Proyectos.revisarEntregable(db, data, contexto),
  gestionarRiesgoProyecto: (db, data, contexto) => Proyectos.gestionarRiesgo(db, data, contexto),
  getResumenPortafolioProyectos: (db, data, contexto) => Proyectos.getResumenPortafolio(db, contexto),
  // Fase H (Camino B): avance físico -- curva S de control manual.
  gestionarControlAvanceProyecto: (db, data, contexto) => Proyectos.gestionarControlAvance(db, data, contexto),
  listarControlAvanceProyecto: (db, data, contexto) => Proyectos.listarControlAvance(db, data, contexto),
  // Fase H item 2 (Camino B): avance financiero -- estados de pago.
  gestionarEstadoPagoProyecto: (db, data, contexto) => Proyectos.gestionarEstadoPago(db, data, contexto),
  listarEstadosPagoProyecto: (db, data, contexto) => Proyectos.listarEstadosPago(db, data, contexto),

  // Cronograma avanzado (v11 Reingenieria Cronograma): incremento 2.
  guardarRegistroDiaProyecto: (db, data, contexto) => Proyectos.guardarRegistroDia(db, data, contexto),
  eliminarRegistroDiaProyecto: (db, data, contexto) => Proyectos.eliminarRegistroDia(db, data, contexto),
  // Proyectos v2: check-in + registro del día en UNA acción (ver actualizarTarea).
  actualizarTareaProyecto: (db, data, contexto) => Proyectos.actualizarTarea(db, data, contexto),
  obtenerRendimientoProyecto: (db, data, contexto) => Proyectos.obtenerRendimiento(db, data, contexto),
  congelarBaselineProyecto: (db, data, contexto) => Proyectos.congelarBaseline(db, data, contexto),
  reprogramarTareaProyecto: (db, data, contexto) => Proyectos.reprogramarTarea(db, data, contexto),
  obtenerAnaliticaProyecto: (db, data, contexto) => Proyectos.obtenerAnalitica(db, data, contexto),
  obtenerWorkloadPortafolioProyectos: (db, data, contexto) => Proyectos.obtenerWorkloadPortafolio(db, data, contexto),

  // Centro documental (v13 Fase 4) + adjuntos de Sala: usan R2 desde
  // 2026-09-18 (almacenamiento.js).
  subirAdjuntoProyecto: (db, data, contexto) => Proyectos.subirAdjunto(db, data, contexto),
  descargarAdjuntoProyecto: (db, data, contexto) => Proyectos.descargarAdjunto(db, data, contexto),
  gestionarDocumentoProyecto: (db, data, contexto) => Proyectos.gestionarDocumento(db, data, contexto),
  subirVersionDocumentoProyecto: (db, data, contexto) => Proyectos.subirVersionDocumento(db, data, contexto),
  marcarVersionVigenteProyecto: (db, data, contexto) => Proyectos.marcarVersionVigente(db, data, contexto),
  listarVersionesDocumentoProyecto: (db, data, contexto) => Proyectos.listarVersionesDocumento(db, data, contexto),
  descargarVersionDocumentoProyecto: (db, data, contexto) => Proyectos.descargarVersionDocumento(db, data, contexto),
  descargarDocumentoProyecto: (db, data, contexto) => Proyectos.descargarDocumentoProyecto(db, data, contexto),
  // §8.3 del handoff: PDF ejecutivo del camino "de un clic" (sin config),
  // motor pdfkit -- ver la cabecera de reporteProyecto.js para lo que
  // queda fuera de alcance a proposito (modo "Configurar informe").
  descargarReporteProyecto: (db, data, contexto) => ReporteProyecto.descargarReporte(db, data, contexto),
  // Carta Gantt sola, en A4 apaisado, con el mismo dibujo de la pantalla.
  descargarGanttProyecto: (db, data, contexto) => ReporteProyecto.descargarGantt(db, data, contexto),
  // Fase 1b: libro Excel del proyecto (Resumen/Carta Gantt/Tareas/Hitos/
  // Historial/Dependencias) -- motor distinto al PDF, OOXML a mano igual que
  // el .gs (ver la cabecera de libroProyecto.js). A diferencia del PDF
  // configurable, acá SÍ se porta completo: la "grilla" de la Carta Gantt es
  // la propia hoja de cálculo, no hay coordenadas ni paginación que dibujar.
  descargarLibroProyecto: (db, data, contexto) => LibroProyecto.descargarLibro(db, data, contexto),

  // Modulo SGC ISO 9001 (v10.0+, incremento 1: Fase 1 + Fase 1b -- repositorio
  // documental controlado + roles/accesos del SGC + acuse de recibo). Primer
  // incremento del modulo mas grande de la migracion (~123 acciones / 32
  // hojas), portado por fases igual que el propio Calidad.gs. La subida y
  // descarga de archivos quedan gateadas dentro de la propia logica (R2).
  listarDocumentosSgc: (db, data, contexto) => Calidad.listarDocumentos(db, data, contexto),
  getDocumentoSgc: (db, data, contexto) => Calidad.getDocumento(db, data, contexto),
  sembrarDocumentosExternosSgc: (db, data, contexto) => Calidad.sembrarDocumentosExternos(db, data, contexto),
  crearDocumentoSgc: (db, data, contexto) => Calidad.crearDocumento(db, data, contexto),
  nuevaVersionDocumentoSgc: (db, data, contexto) => Calidad.nuevaVersion(db, data, contexto),
  // Solo super_admin (ver la cabecera de la función en calidadSgc.js):
  // reemplaza el archivo de la versión VIGENTE sin crear una versión nueva.
  reemplazarArchivoVersionVigenteSgc: (db, data, contexto) => Calidad.reemplazarArchivoVersionVigente(db, data, contexto),
  actualizarDocumentoSgc: (db, data, contexto) => Calidad.actualizarDocumento(db, data, contexto),
  descargarDocumentoSgc: (db, data, contexto) => Calidad.descargarDocumento(db, data, contexto),
  // 2026-09-29: documentos escritos en SIGSO (texto + PDF con el formato de la empresa).
  getContenidoDocumentoSgc: (db, data, contexto) => DocumentosVivos.getContenido(db, data, contexto),
  guardarContenidoDocumentoSgc: (db, data, contexto) => DocumentosVivos.guardarContenido(db, data, contexto),
  publicarContenidoDocumentoSgc: (db, data, contexto) => DocumentosVivos.publicarBorrador(db, data, contexto),
  descartarBorradorDocumentoSgc: (db, data, contexto) => DocumentosVivos.descartarBorrador(db, data, contexto),
  descargarDocumentoPdfSgc: (db, data, contexto) => DocumentosVivos.descargarPdf(db, data, contexto),
  // Carga única del SGC desde Drive (solo super_admin; ver cargaDriveSgc.js).
  importarCargaDriveSgc: (db, data, contexto) => CargaDriveSgc.importar(db, data, contexto),
  acusarDocumentoSgc: (db, data, contexto) => Calidad.acusarDocumento(db, data, contexto),
  getCumplimientoDocumentoSgc: (db, data, contexto) => Calidad.getCumplimiento(db, data, contexto),
  listarRolesSgc: (db, data, contexto) => Calidad.listarRoles(db, data, contexto),
  gestionarRolSgc: (db, data, contexto) => Calidad.gestionarRol(db, data, contexto),
  listarAccesosSgc: (db, data, contexto) => Calidad.listarAccesos(db, data, contexto),
  previsualizarAccesoSgc: (db, data, contexto) => Calidad.previsualizarAcceso(db, data, contexto),
  getMatrizDistribucionSgc: (db, data, contexto) => Calidad.getMatrizDistribucion(db, data, contexto),
  getDocumentosConfidencialesSgc: (db, data, contexto) => Calidad.getDocumentosConfidenciales(db, data, contexto),

  // SGC ISO 9001 Fase 2a + 2b (PRO-02): la ficha del trabajador -- datos,
  // descriptor de cargo, carpeta digital, induccion y monitoreo de
  // competencias (evaluaciones + capacitaciones). Archivos gateados dentro
  // de la propia logica (R2), mismo criterio que el incremento 1.
  listarPersonasSgc: (db, data, contexto) => Personas.listar(db, data, contexto),
  // Oficina virtual (2026-11-26): cualquier sesión ve nombre, cargo, oficina y
  // descriptor; ordenar quién se sienta dónde, solo quien gobierna Calidad.
  getOficinaVirtual: (db, data, contexto) => OficinaVirtual.getOficina(db, data, contexto),
  asignarPuestoOficina: (db, data, contexto) => OficinaVirtual.asignarPuesto(db, data, contexto),
  // Biblioteca de material (2026-12-01): cualquier sesión ve, abre y comparte;
  // ordenar el catálogo y ver el avance de todos, quien administra (biblioteca.js).
  getBiblioteca: (db, data, contexto) => Biblioteca.getBiblioteca(db, data, contexto),
  // 26-12: centro multimedia, el material de cada empresa (logica/bibliotecaCentro.js). Leer, cualquier
  // sesión (cada una recibe solo lo suyo); cambiar, quien administra la Biblioteca.
  getCentroBiblioteca: (db, data, contexto) => require('../logica/bibliotecaCentro').getCentro(db, data, contexto),
  guardarPiezaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaCentro').guardarPieza(db, data, contexto),
  retirarPiezaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaCentro').retirarPieza(db, data, contexto),
  importarPiezasBiblioteca: (db, data, contexto) => require('../logica/bibliotecaCentro').importarPiezas(db, data, contexto),
  guardarEmpresaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaCentro').guardarEmpresa(db, data, contexto),
  // 27-12: comentarios, ideas, calendario de publicaciones, contactos y permisos (logica/bibliotecaEspacios.js).
  getEspaciosBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').getEspacios(db, data, contexto),
  comentarMaterialBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').comentar(db, data, contexto),
  responderComentarioBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').responderComentario(db, data, contexto),
  guardarIdeaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').guardarIdea(db, data, contexto),
  votarIdeaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').votarIdea(db, data, contexto),
  responderIdeaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').responderIdea(db, data, contexto),
  guardarPublicacionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').guardarPublicacion(db, data, contexto),
  moverPublicacionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').moverPublicacion(db, data, contexto),
  guardarContactoBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').guardarContacto(db, data, contexto),
  importarContactosBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').importarContactos(db, data, contexto),
  guardarPermisoBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEspacios').guardarPermiso(db, data, contexto),
  // 27-12: administrar sin límites (logica/bibliotecaAdmin.js): varios a la vez, papelera, información de cada
  // apartado y mascotas, solo quien administra; guardar un material para después, cualquier sesión.
  cambiarPiezasBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').cambiarPiezas(db, data, contexto),
  retirarEmpresaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').retirarEmpresa(db, data, contexto),
  guardarApartadoBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').guardarApartado(db, data, contexto),
  guardarMascotaBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').guardarMascota(db, data, contexto),
  getPapeleraBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').getPapelera(db, data, contexto),
  restaurarBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').restaurar(db, data, contexto),
  eliminarBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').eliminar(db, data, contexto),
  registrarUsoBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').registrarUso(db, data, contexto),
  marcarGuardadoBiblioteca: (db, data, contexto) => require('../logica/bibliotecaAdmin').marcarGuardado(db, data, contexto),
  marcarVistoBiblioteca: (db, data, contexto) => Biblioteca.marcarVisto(db, data, contexto),
  // 17-12 (U1): tiempo con el video a la vista y «Lo vi completo» (la constancia).
  progresoVideoBiblioteca: (db, data, contexto) => Biblioteca.progresoVideo(db, data, contexto),
  confirmarVistoBiblioteca: (db, data, contexto) => Biblioteca.confirmarVisto(db, data, contexto),
  declararVistosBiblioteca: (db, data, contexto) => Biblioteca.declararVistos(db, data, contexto),
  // 17-12 (U2): filtro de aprobación de videos nuevos y versiones nuevas.
  getRevisionesBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').listar(db, data, contexto),
  comentarRevisionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').comentar(db, data, contexto),
  decidirRevisionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').decidir(db, data, contexto),
  reenviarRevisionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').reenviar(db, data, contexto),
  sumarRevisorBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').sumarRevisor(db, data, contexto),
  descartarRevisionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').descartar(db, data, contexto),
  // Fase 1 (20-12): las tres preguntas de cada video (logica/bibliotecaClasificacion.js).
  getClasificacionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaClasificacion').getClasificacion(db, data, contexto),
  guardarClasificacionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaClasificacion').guardarClasificacion(db, data, contexto),
  getRevisoresBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').getRevisores(db, data, contexto),
  guardarRevisoresBiblioteca: (db, data, contexto) => require('../logica/bibliotecaRevision').guardarRevisores(db, data, contexto),
  // 17-12 (U1/U3): a qué módulo entra cada persona (logica/usoModulos.js).
  registrarUsoModulo: (db, data, contexto) => require('../logica/usoModulos').registrar(db, data, contexto),
  // 17-12 (U3): la pantalla «Uso de SIGSO» y la ficha de uso de una persona (solo administrador).
  getUsoSigso: (db, data, contexto) => require('../logica/usoSigso').resumen(db, data, contexto),
  getUsoPersona: (db, data, contexto) => require('../logica/usoSigso').persona(db, data, contexto),
  registrarEnvioBiblioteca: (db, data, contexto) => Biblioteca.registrarEnvio(db, data, contexto),
  guardarMaterialBiblioteca: (db, data, contexto) => Biblioteca.guardarMaterial(db, data, contexto),
  importarCatalogoBiblioteca: (db, data, contexto) => Biblioteca.importarCatalogo(db, data, contexto),
  getAvanceBiblioteca: (db, data, contexto) => Biblioteca.getAvance(db, data, contexto),
  getMisEnviosBiblioteca: (db, data, contexto) => Biblioteca.getMisEnvios(db, data, contexto),
  registrarVersionBiblioteca: (db, data, contexto) => Biblioteca.registrarVersion(db, data, contexto),
  getPermisosBiblioteca: (db, data, contexto) => Biblioteca.getPermisos(db, data, contexto),
  guardarAccesoBiblioteca: (db, data, contexto) => Biblioteca.guardarAcceso(db, data, contexto),
  retirarMaterialBiblioteca: (db, data, contexto) => Biblioteca.retirarMaterial(db, data, contexto),
  // Evaluaciones y certificados de capacitación (2026-12-08, logica/bibliotecaEvaluaciones.js):
  // cualquier sesión rinde lo que puede ver; los resultados de todos, quien administra.
  getEvaluacionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEvaluaciones').getEvaluacion(db, data, contexto),
  responderEvaluacionBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEvaluaciones').responderEvaluacion(db, data, contexto),
  getMisCertificadosBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEvaluaciones').getMisCertificados(db, data, contexto),
  descargarCertificadoBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEvaluaciones').descargarCertificado(db, data, contexto),
  getResultadosEvaluacionesBiblioteca: (db, data, contexto) => require('../logica/bibliotecaEvaluaciones').getResultados(db, data, contexto),
  // API de videos para otros sistemas (2026-12-07): claves que crea un administrador.
  getClavesApiBiblioteca: (db, data, contexto) => BibliotecaApi.getClaves(db, data, contexto),
  crearClaveApiBiblioteca: (db, data, contexto) => BibliotecaApi.crearClave(db, data, contexto),
  revocarClaveApiBiblioteca: (db, data, contexto) => BibliotecaApi.revocarClave(db, data, contexto),
  alcanceClaveApiBiblioteca: (db, data, contexto) => BibliotecaApi.cambiarAlcance(db, data, contexto),
  // Módulo Plataformas, etapa 1 (2026-12-08): clientes y plataformas + cruce de listas.
  getPlataformas: (db, data, contexto) => require('../logica/plataformas').getPlataformas(db, data, contexto),
  guardarClientePlataformas: (db, data, contexto) => require('../logica/plataformas').guardarCliente(db, data, contexto),
  getHistorialClientePlataformas: (db, data, contexto) => require('../logica/plataformas').getHistorialCliente(db, data, contexto),
  importarListaPlataformas: (db, data, contexto) => require('../logica/plataformas').importarLista(db, data, contexto),
  traerSigsoPlataformas: (db, data, contexto) => require('../logica/plataformas').traerSigso(db, data, contexto),
  guardarEquipoPlataformas: (db, data, contexto) => require('../logica/plataformas').guardarEquipo(db, data, contexto),
  getFormacionPlataformas: (db, data, contexto) => require('../logica/plataformasFormacion').getFormacion(db, data, contexto),
  guardarPracticaPlataformas: (db, data, contexto) => require('../logica/plataformasFormacion').guardarPractica(db, data, contexto),
  guardarTareaPlataformas: (db, data, contexto) => require('../logica/plataformasFormacion').guardarTarea(db, data, contexto),
  cerrarPracticaPlataformas: (db, data, contexto) => require('../logica/plataformasFormacion').cerrarPractica(db, data, contexto),
  getCapacitacionesPlataformas: (db, data, contexto) => require('../logica/plataformasTrabajo').getCapacitaciones(db, data, contexto),
  guardarCapacitacionPlataformas: (db, data, contexto) => require('../logica/plataformasTrabajo').guardarCapacitacion(db, data, contexto),
  emitirCertificadosPlataformas: (db, data, contexto) => require('../logica/plataformasTrabajo').emitirCertificados(db, data, contexto),
  descargarCertificadoPlataformas: (db, data, contexto) => require('../logica/plataformasTrabajo').descargarCertificado(db, data, contexto),
  getSoportePlataformas: (db, data, contexto) => require('../logica/plataformasTrabajo').getSoporte(db, data, contexto),
  guardarSoportePlataformas: (db, data, contexto) => require('../logica/plataformasTrabajo').guardarSoporte(db, data, contexto),
  getEquipoFormacionPlataformas: (db, data, contexto) => require('../logica/plataformasEquipo').getEquipoFormacion(db, data, contexto),
  guardarRutaPlataformas: (db, data, contexto) => require('../logica/plataformasEquipo').guardarRuta(db, data, contexto),
  guardarSesionPlataformas: (db, data, contexto) => require('../logica/plataformasEquipo').guardarSesion(db, data, contexto),
  getHoyPlataformas: (db, data, contexto) => require('../logica/plataformasReportes').getHoy(db, data, contexto),
  getChecklistPlataformas: (db, data, contexto) => require('../logica/plataformasReportes').getChecklist(db, data, contexto),
  guardarChecklistPlataformas: (db, data, contexto) => require('../logica/plataformasReportes').guardarChecklist(db, data, contexto),
  guardarModulosPlataformas: (db, data, contexto) => require('../logica/plataformasReportes').guardarModulos(db, data, contexto),
  getReportePlataformas: (db, data, contexto) => require('../logica/plataformasReportes').getReporte(db, data, contexto),
  // Plataformas 2.0, etapa 1 (2026-12-09): pedidos al departamento. Cualquier persona pide; el equipo los trabaja.
  getPedidosPlataformas: (db, data, contexto) => require('../logica/plataformasPedidos').getPedidos(db, data, contexto),
  crearPedidoPlataformas: (db, data, contexto) => require('../logica/plataformasPedidos').crearPedido(db, data, contexto),
  accionPedidoPlataformas: (db, data, contexto) => require('../logica/plataformasPedidos').accionPedido(db, data, contexto),
  guardarTipoPedidoPlataformas: (db, data, contexto) => require('../logica/plataformasPedidos').guardarTipo(db, data, contexto),
  // Encargos (26-12-2026, logica/encargos.js): RUT y sueldos, con acceso propio. Reemplaza la pantalla «Dotación GDE».
  getEncargos: (db, data, contexto) => require('../logica/encargos').getEncargos(db, data, contexto),
  getEncargo: (db, data, contexto) => require('../logica/encargos').getEncargo(db, data, contexto),
  marcarEncargo: (db, data, contexto) => require('../logica/encargos').marcarEncargo(db, data, contexto),
  deshacerEncargo: (db, data, contexto) => require('../logica/encargos').deshacerEncargo(db, data, contexto),
  anotarEncargo: (db, data, contexto) => require('../logica/encargos').anotarEncargo(db, data, contexto),
  agregarFilaEncargo: (db, data, contexto) => require('../logica/encargos').agregarFilaEncargo(db, data, contexto),
  crearEncargos: (db, data, contexto) => require('../logica/encargos').crearEncargos(db, data, contexto),
  editarEncargo: (db, data, contexto) => require('../logica/encargos').editarEncargo(db, data, contexto),
  ajustarEncargos: (db, data, contexto) => require('../logica/encargos').ajustarEncargos(db, data, contexto),
  compararEncargo: (db, data, contexto) => require('../logica/encargos').compararEncargo(db, data, contexto),
  mismaObraEncargo: (db, data, contexto) => require('../logica/encargos').mismaObraEncargo(db, data, contexto),
  entregarEncargo: (db, data, contexto) => require('../logica/encargos').entregarEncargo(db, data, contexto),
  controlarFilaEncargo: (db, data, contexto) => require('../logica/encargos').controlarFilaEncargo(db, data, contexto),
  decidirEncargo: (db, data, contexto) => require('../logica/encargos').decidirEncargo(db, data, contexto),
  cargarRevisionEncargos: (db, data, contexto) => require('../logica/encargos').cargarRevisionEncargos(db, data, contexto),
  responderDudaEncargo: (db, data, contexto) => require('../logica/encargos').responderDudaEncargo(db, data, contexto),
  consultarDudasEncargo: (db, data, contexto) => require('../logica/encargos').consultarDudasEncargo(db, data, contexto),
  documentoEncargo: (db, data, contexto) => require('../logica/encargos').documentoEncargo(db, data, contexto),
  quitarReglaEncargo: (db, data, contexto) => require('../logica/encargos').quitarReglaEncargo(db, data, contexto),
  getReporteEncargos: (db, data, contexto) => require('../logica/encargos').getReporteEncargos(db, data, contexto),
  exportarEncargo: (db, data, contexto) => require('../logica/encargos').exportarEncargo(db, data, contexto),
  traerAnteriorEncargos: (db, data, contexto) => require('../logica/encargos').traerAnteriorEncargos(db, data, contexto),
  guardarMigTrabAcceso: (db, data, contexto) => require('../logica/migracionTrabajadores').guardarAcceso(db, data, contexto),
  // Departamento de Plataformas (19-12-2026, logica/deptoPlataformas.js): solo lo que el Intranet RLD no cubre.
  getDeptoPlataformas: (db, data, contexto) => require('../logica/deptoPlataformas').getDepto(db, data, contexto),
  guardarPlataformaDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarPlataforma(db, data, contexto),
  cambiarPasoDepto: (db, data, contexto) => require('../logica/deptoPlataformas').cambiarPaso(db, data, contexto),
  guardarEntregaDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarEntrega(db, data, contexto),
  guardarModuloRutaDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarModuloRuta(db, data, contexto),
  marcarModuloDepto: (db, data, contexto) => require('../logica/deptoPlataformas').marcarModulo(db, data, contexto),
  habilitarDepto: (db, data, contexto) => require('../logica/deptoPlataformas').habilitar(db, data, contexto),
  guardarProcedimientoDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarProcedimiento(db, data, contexto),
  guardarTareaDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarTarea(db, data, contexto),
  guardarBitacoraDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarBitacora(db, data, contexto),
  guardarNotaDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarNota(db, data, contexto),
  guardarObservacionDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarObservacion(db, data, contexto),
  getMiRutaDepto: (db, data, contexto) => require('../logica/deptoPlataformas').getMiRuta(db, data, contexto),
  guardarMiembroDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarMiembro(db, data, contexto),
  guardarMigracionDepto: (db, data, contexto) => require('../logica/deptoPlataformas').guardarMigracion(db, data, contexto),
  // Plataformas 2.0 · formación y habilitación por plataforma (2026-12-09, logica/plataformasCursos.js).
  getMiFormacionPlat: (db, data, contexto) => require('../logica/plataformasCursos').getMiFormacionPlat(db, data, contexto),
  getMatrizFormacionPlat: (db, data, contexto) => require('../logica/plataformasCursos').getMatrizFormacionPlat(db, data, contexto),
  getDetalleFormacionPlat: (db, data, contexto) => require('../logica/plataformasCursos').getDetalleFormacionPlat(db, data, contexto),
  empezarModuloPlat: (db, data, contexto) => require('../logica/plataformasCursos').empezarModuloPlat(db, data, contexto),
  responderModuloPlat: (db, data, contexto) => require('../logica/plataformasCursos').responderModuloPlat(db, data, contexto),
  asignarPlataformaPlat: (db, data, contexto) => require('../logica/plataformasCursos').asignarPlataformaPlat(db, data, contexto),
  declararNivelPlat: (db, data, contexto) => require('../logica/plataformasCursos').declararNivelPlat(db, data, contexto),
  guardarPracticaPlat: (db, data, contexto) => require('../logica/plataformasCursos').guardarPracticaPlat(db, data, contexto),
  comentarFormacionPlat: (db, data, contexto) => require('../logica/plataformasCursos').comentarFormacionPlat(db, data, contexto),
  confirmarNivelPlat: (db, data, contexto) => require('../logica/plataformasCursos').confirmarNivelPlat(db, data, contexto),
  descargarCertificadoPlat: (db, data, contexto) => require('../logica/plataformasCursos').descargarCertificadoPlat(db, data, contexto),
  getCursosPlat: (db, data, contexto) => require('../logica/plataformasCursos').getCursosPlat(db, data, contexto),
  guardarCursoPlat: (db, data, contexto) => require('../logica/plataformasCursos').guardarCursoPlat(db, data, contexto),
  guardarModuloPlat: (db, data, contexto) => require('../logica/plataformasCursos').guardarModuloPlat(db, data, contexto),
  guardarPreguntaPlat: (db, data, contexto) => require('../logica/plataformasCursos').guardarPreguntaPlat(db, data, contexto),
  marcarFantasmaOficina: (db, data, contexto) => OficinaVirtual.marcarFantasma(db, data, contexto),
  // Presencia en vivo: posición de quienes mueven su mono (solo en memoria).
  presenciaOficina: (db, data, contexto) => OficinaVirtual.presencia(db, data, contexto),
  // Pizarras (conteos de lo pendiente por área) y recorrido de inducción confirmado.
  getPizarrasOficina: (db, data, contexto) => OficinaVirtual.getPizarras(db, data, contexto),
  registrarRecorridoOficina: (db, data, contexto) => OficinaVirtual.registrarRecorrido(db, data, contexto),
  // Estado de cada persona y reservas de la sala de reuniones y del podcast.
  getEstadoOficina: (db, data, contexto) => OficinaVirtual.estadoOficina(db, data, contexto),
  // Modo auditor ISO 9001: evidencia del SGC por oficina (solo quien ve todo Calidad).
  getAuditoriaOficina: (db, data, contexto) => OficinaVirtual.getAuditoria(db, data, contexto),
  ponerEstadoOficina: (db, data, contexto) => OficinaVirtual.ponerEstado(db, data, contexto),
  crearReservaOficina: (db, data, contexto) => OficinaVirtual.crearReserva(db, data, contexto),
  cancelarReservaOficina: (db, data, contexto) => OficinaVirtual.cancelarReserva(db, data, contexto),
  // Convivir (2026-12-04): eventos (fiestas, pausas activas, cumpleaños…), cumpleaños y saludos.
  crearEventoOficina: (db, data, contexto) => OficinaConvivencia.crearEvento(db, data, contexto),
  unirseEventoOficina: (db, data, contexto) => OficinaConvivencia.unirseEvento(db, data, contexto),
  cancelarEventoOficina: (db, data, contexto) => OficinaConvivencia.cancelarEvento(db, data, contexto),
  guardarCumpleanosOficina: (db, data, contexto) => OficinaConvivencia.guardarCumpleanos(db, data, contexto),
  dejarSaludoOficina: (db, data, contexto) => OficinaConvivencia.dejarSaludo(db, data, contexto),
  getSaludosOficina: (db, data, contexto) => OficinaConvivencia.getSaludos(db, data, contexto),
  borrarSaludoOficina: (db, data, contexto) => OficinaConvivencia.borrarSaludo(db, data, contexto),
  getFichaPersonaSgc: (db, data, contexto) => Personas.getFicha(db, data, contexto),
  guardarPersonaSgc: (db, data, contexto) => Personas.guardarPersona(db, data, contexto),
  desvincularPersonaSgc: (db, data, contexto) => Personas.desvincular(db, data, contexto),
  quitarPersonaAlcanceSgc: (db, data, contexto) => Personas.quitarDelAlcance(db, data, contexto),
  guardarDescriptorSgc: (db, data, contexto) => Personas.guardarDescriptor(db, data, contexto),
  actualizarDescriptorSgc: (db, data, contexto) => Personas.actualizarDescriptor(db, data, contexto),
  descargarDescriptorSgc: (db, data, contexto) => Personas.descargarDescriptor(db, data, contexto),
  guardarDocumentoPersonaSgc: (db, data, contexto) => Personas.guardarDocumento(db, data, contexto),
  // Solo super_admin (ver la cabecera de la función en personasSgc.js):
  // reemplaza el archivo de un documento de la persona ya existente.
  reemplazarArchivoDocumentoPersonaSgc: (db, data, contexto) => Personas.reemplazarArchivoDocumento(db, data, contexto),
  descargarDocumentoPersonaSgc: (db, data, contexto) => Personas.descargarDocumento(db, data, contexto),
  registrarInduccionSgc: (db, data, contexto) => Personas.registrarInduccion(db, data, contexto),
  registrarEvaluacionSgc: (db, data, contexto) => Personas.registrarEvaluacion(db, data, contexto),
  listarCapacitacionesSgc: (db, data, contexto) => Personas.listarCapacitaciones(db, data, contexto),
  guardarCapacitacionSgc: (db, data, contexto) => Personas.guardarCapacitacion(db, data, contexto),
  registrarRealizacionCapacitacionSgc: (db, data, contexto) => Personas.registrarRealizacion(db, data, contexto),
  registrarEficaciaCapacitacionSgc: (db, data, contexto) => Personas.registrarEficaciaAsistente(db, data, contexto),

  // SGC ISO 9001 Fase 3a (PRO-06): no conformidades y acciones correctivas
  // -- el motor de mejora, lo que la auditoria de certificacion revisa con
  // mas profundidad (§10.2). Sin archivos: se corta al frontend en el mismo
  // incremento (ver frontend/js/api.js ACCIONES_PORTADAS_NODE).
  listarNcSgc: (db, data, contexto) => NoConformidades.listar(db, data, contexto),
  getDetalleNcSgc: (db, data, contexto) => NoConformidades.getDetalle(db, data, contexto),
  crearNcSgc: (db, data, contexto) => NoConformidades.crear(db, data, contexto),
  registrarCorreccionNcSgc: (db, data, contexto) => NoConformidades.registrarCorreccion(db, data, contexto),
  registrarCausaNcSgc: (db, data, contexto) => NoConformidades.registrarCausa(db, data, contexto),
  registrarAccionNcSgc: (db, data, contexto) => NoConformidades.registrarAccion(db, data, contexto),
  cerrarEtapaNcSgc: (db, data, contexto) => NoConformidades.cerrarEtapa(db, data, contexto),
  verificarEficaciaNcSgc: (db, data, contexto) => NoConformidades.verificarEficacia(db, data, contexto),
  anularNcSgc: (db, data, contexto) => NoConformidades.anular(db, data, contexto),

  // SGC ISO 9001 Fase 3b (PRO-03, §9.2): auditoría interna -- la otra mitad
  // del motor de mejora. Sin archivos: se corta al frontend en el mismo
  // incremento.
  listarAuditoriasSgc: (db, data, contexto) => Auditorias.listar(db, data, contexto),
  getDetalleAuditoriaSgc: (db, data, contexto) => Auditorias.getDetalle(db, data, contexto),
  programarAuditoriaSgc: (db, data, contexto) => Auditorias.programar(db, data, contexto),
  planificarAuditoriaSgc: (db, data, contexto) => Auditorias.planificar(db, data, contexto),
  registrarHallazgoSgc: (db, data, contexto) => Auditorias.registrarHallazgo(db, data, contexto),
  eliminarHallazgoSgc: (db, data, contexto) => Auditorias.eliminarHallazgo(db, data, contexto),
  cerrarEjecucionAuditoriaSgc: (db, data, contexto) => Auditorias.cerrarEjecucion(db, data, contexto),
  emitirInformeAuditoriaSgc: (db, data, contexto) => Auditorias.emitirInforme(db, data, contexto),
  convertirHallazgoEnNcSgc: (db, data, contexto) => Auditorias.convertirHallazgoEnNc(db, data, contexto),
  cerrarAuditoriaSgc: (db, data, contexto) => Auditorias.cerrar(db, data, contexto),
  anularAuditoriaSgc: (db, data, contexto) => Auditorias.anular(db, data, contexto),

  // SGC ISO 9001 Fase 4 (PRO-07): quejas, felicitaciones y consultas. Solo
  // las Partes 2-5 del FO-PRO-07-01 (gestión interna); la Parte 1 (registro
  // público, Intake) no está portada. Sin archivos: se corta al frontend en
  // el mismo incremento.
  listarQuejasSgc: (db, data, contexto) => Quejas.listar(db, data, contexto),
  // Plan de control (P6): «¿Estamos preparados para certificar?».
  listarPreparacionSgc: (db, data, contexto) => Preparacion.listar(db, data, contexto),
  getPreparacionSgc: (db, data, contexto) => Preparacion.obtener(db, data, contexto),
  crearPreparacionSgc: (db, data, contexto) => Preparacion.crear(db, data, contexto),
  actualizarPreparacionSgc: (db, data, contexto) => Preparacion.actualizar(db, data, contexto),
  guardarEntrevistaPreparacionSgc: (db, data, contexto) => Preparacion.guardarEntrevista(db, data, contexto),
  guardarMuestraPreparacionSgc: (db, data, contexto) => Preparacion.guardarMuestra(db, data, contexto),
  sortearMuestrasPreparacionSgc: (db, data, contexto) => Preparacion.sortearDeNuevo(db, data, contexto),
  crearTareaBrechaPreparacionSgc: (db, data, contexto) => Preparacion.crearTareaBrecha(db, data, contexto),
  emitirPreparacionSgc: (db, data, contexto) => Preparacion.emitir(db, data, contexto),
  // Plan de control (P5): reunión semanal de coordinación de responsables.
  listarReunionesCoordinacion: (db, data, contexto) => ReunionCoord.listar(db, data, contexto),
  getReunionCoordinacion: (db, data, contexto) => ReunionCoord.obtener(db, data, contexto),
  crearReunionCoordinacion: (db, data, contexto) => ReunionCoord.crear(db, data, contexto),
  guardarItemReunionCoordinacion: (db, data, contexto) => ReunionCoord.guardarItem(db, data, contexto),
  guardarAsistenciaReunionCoordinacion: (db, data, contexto) => ReunionCoord.guardarAsistencia(db, data, contexto),
  agregarAcuerdoReunionCoordinacion: (db, data, contexto) => ReunionCoord.agregarAcuerdo(db, data, contexto),
  cerrarReunionCoordinacion: (db, data, contexto) => ReunionCoord.cerrar(db, data, contexto),
  listarMinutas: (db, data, contexto) => Minutas.listar(db, data, contexto),
  getMinuta: (db, data, contexto) => Minutas.obtener(db, data, contexto),
  // E3-b: la reunión semanal como minuta (agenda automática de atrasos).
  crearMinutaSemanal: (db, data, contexto) => Minutas.crearSemanal(db, data, contexto),
  guardarPuntoSemanalMinuta: (db, data, contexto) => Minutas.guardarPuntoSemanal(db, data, contexto),
  crearMinuta: (db, data, contexto) => Minutas.crear(db, data, contexto),
  guardarMinuta: (db, data, contexto) => Minutas.guardar(db, data, contexto),
  guardarCompromisoMinuta: (db, data, contexto) => Minutas.guardarCompromiso(db, data, contexto),
  marcarCompromisoMinuta: (db, data, contexto) => Minutas.marcarCompromiso(db, data, contexto),
  eliminarCompromisoMinuta: (db, data, contexto) => Minutas.eliminarCompromiso(db, data, contexto),
  vincularPersonasMinuta: (db, data, contexto) => Minutas.vincularPersonas(db, data, contexto),
  eliminarMinuta: (db, data, contexto) => Minutas.eliminar(db, data, contexto),
  importarMinuta: (db, data, contexto) => Minutas.importar(db, data, contexto),
  getPlantillasMinuta: (db, data, contexto) => Minutas.plantillas(db, data, contexto),
  // % de cumplimiento de jefaturas (2026-12-14, pedido del Director; reemplaza a
  // Minutas). Permisos por rol del módulo dentro de cada acción (CMP_AJUSTES / CMP_PERSONAS).
  cmpInicio: (db, data, contexto) => require('../logica/cumplimientoJefaturas').inicio(db, data, contexto),
  cmpGuardarAjustes: (db, data, contexto) => require('../logica/cumplimientoJefaturas').guardarAjustes(db, data, contexto),
  cmpGuardarPersona: (db, data, contexto) => require('../logica/cumplimientoJefaturas').guardarPersona(db, data, contexto),
  cmpGetConfig: (db, data, contexto) => require('../logica/cumplimientoJefaturas').getConfig(db, data, contexto),
  cmpGuardarConfig: (db, data, contexto) => require('../logica/cumplimientoJefaturas').guardarConfig(db, data, contexto),
  cmpAprobarConfig: (db, data, contexto) => require('../logica/cumplimientoJefaturas').aprobarConfig(db, data, contexto),
  cmpCrearCompromiso: (db, data, contexto) => require('../logica/cumplimientoJefaturas').crearCompromiso(db, data, contexto),
  cmpActualizarCompromiso: (db, data, contexto) => require('../logica/cumplimientoJefaturas').actualizarCompromiso(db, data, contexto),
  cmpRegistrarAvance: (db, data, contexto) => require('../logica/cumplimientoJefaturas').registrarAvance(db, data, contexto),
  cmpCerrarCompromiso: (db, data, contexto) => require('../logica/cumplimientoJefaturas').cerrarCompromiso(db, data, contexto),
  cmpObjetarCierre: (db, data, contexto) => require('../logica/cumplimientoJefaturas').objetarCierre(db, data, contexto),
  cmpSolicitarReprogramacion: (db, data, contexto) => require('../logica/cumplimientoJefaturas').solicitarReprogramacion(db, data, contexto),
  cmpResolverReprogramacion: (db, data, contexto) => require('../logica/cumplimientoJefaturas').resolverReprogramacion(db, data, contexto),
  cmpMarcarBloqueado: (db, data, contexto) => require('../logica/cumplimientoJefaturas').marcarBloqueado(db, data, contexto),
  cmpResolverBloqueo: (db, data, contexto) => require('../logica/cumplimientoJefaturas').resolverBloqueo(db, data, contexto),
  cmpAnularCompromiso: (db, data, contexto) => require('../logica/cumplimientoJefaturas').anularCompromiso(db, data, contexto),
  cmpListarCompromisos: (db, data, contexto) => require('../logica/cumplimientoJefaturas').listarCompromisos(db, data, contexto),
  cmpGetCompromiso: (db, data, contexto) => require('../logica/cumplimientoJefaturas').getCompromiso(db, data, contexto),
  cmpMisCompromisos: (db, data, contexto) => require('../logica/cumplimientoJefaturas').misCompromisos(db, data, contexto),
  cmpProximosVencimientos: (db, data, contexto) => require('../logica/cumplimientoJefaturas').proximosVencimientos(db, data, contexto),
  cmpTablero: (db, data, contexto) => require('../logica/cumplimientoJefaturas').tablero(db, data, contexto),
  cmpDetalleJefatura: (db, data, contexto) => require('../logica/cumplimientoJefaturas').detalleJefatura(db, data, contexto),
  cmpImportarCompromisos: (db, data, contexto) => require('../logica/cumplimientoJefaturas').importarCompromisos(db, data, contexto),
  cmpCerrarPeriodo: (db, data, contexto) => require('../logica/cumplimientoJefaturas').cerrarPeriodo(db, data, contexto),
  cmpPromedioTrimestral: (db, data, contexto) => require('../logica/cumplimientoJefaturas').promedioTrimestral(db, data, contexto),
  cmpBitacora: (db, data, contexto) => require('../logica/cumplimientoJefaturas').bitacora(db, data, contexto),
  cmpDerivarCompromiso: (db, data, contexto) => require('../logica/cumplimientoJefaturas').derivarCompromiso(db, data, contexto),
  cmpReuniones: (db, data, contexto) => require('../logica/cumplimientoJefaturas').reuniones(db, data, contexto),
  cmpCrearVarios: (db, data, contexto) => require('../logica/cumplimientoJefaturas').crearVarios(db, data, contexto),
  cmpTraerMinuta: (db, data, contexto) => require('../logica/cumplimientoJefaturas').traerMinuta(db, data, contexto),
  // E3-c: medir en Cumplimiento un acuerdo desde la minuta (= traer ese acuerdo).
  cmpMedirCompromisoMinuta: (db, data, contexto) => require('../logica/cumplimientoJefaturas').medirCompromisoMinuta(db, data, contexto),
  // 2026-12-17 (reunión de jefaturas 15-12): tareas fijas por plantilla; las aprueba el Director.
  cmpPlantillasFijas: (db, data, contexto) => require('../logica/cumplimientoJefaturas').plantillasFijas(db, data, contexto),
  cmpGuardarPlantillaFija: (db, data, contexto) => require('../logica/cumplimientoJefaturas').guardarPlantillaFija(db, data, contexto),
  cmpResolverPlantillaFija: (db, data, contexto) => require('../logica/cumplimientoJefaturas').resolverPlantillaFija(db, data, contexto),
  cmpBajaPlantillaFija: (db, data, contexto) => require('../logica/cumplimientoJefaturas').bajaPlantillaFija(db, data, contexto),
  // 2026-12-20 (reunión 18-12): descriptor de cargo → actividades del cargo, y marcar varias hechas.
  cmpDescriptores: (db, data, contexto) => require('../logica/cumplimientoJefaturas').descriptores(db, data, contexto),
  cmpCrearDesdeDescriptor: (db, data, contexto) => require('../logica/cumplimientoJefaturas').crearDesdeDescriptor(db, data, contexto),
  cmpCerrarVarios: (db, data, contexto) => require('../logica/cumplimientoJefaturas').cerrarVarios(db, data, contexto),
  // 2026-12-20: evidencia con foto o archivo, control de la gestión (fecha y estado) y vínculo con la ficha de Calidad.
  cmpSubirEvidencia: (db, data, contexto) => require('../logica/cumplimientoJefaturas').subirEvidencia(db, data, contexto),
  cmpCambiarFecha: (db, data, contexto) => require('../logica/cumplimientoJefaturas').cambiarFecha(db, data, contexto),
  cmpCambiarEstado: (db, data, contexto) => require('../logica/cumplimientoJefaturas').cambiarEstado(db, data, contexto),
  cmpVincularFicha: (db, data, contexto) => require('../logica/cumplimientoJefaturas').vincularFicha(db, data, contexto),
  cmpReiniciarSinPrueba: (db, data, contexto) => require('../logica/cumplimientoJefaturas').reiniciarSinPrueba(db, data, contexto),
  cmpPonerFechas: (db, data, contexto) => require('../logica/cumplimientoJefaturas').ponerFechas(db, data, contexto),
  cmpMarcarFuncion: (db, data, contexto) => require('../logica/cumplimientoJefaturas').marcarFuncion(db, data, contexto),
  cmpOrigenActividad: (db, data, contexto) => require('../logica/cumplimientoJefaturas').origenActividad(db, data, contexto),
  crearMinutaDesdePlantilla: (db, data, contexto) => Minutas.crearDesdePlantilla(db, data, contexto),
  // Derivación a comercial de una minuta (podcast): Word editable / PDF.
  getDerivacionMinuta: (db, data, contexto) => require('../logica/minutasDerivacion').obtener(db, data, contexto),
  crearDerivacionMinuta: (db, data, contexto) => require('../logica/minutasDerivacion').crear(db, data, contexto),
  guardarDerivacionMinuta: (db, data, contexto) => require('../logica/minutasDerivacion').guardar(db, data, contexto),
  descargarDerivacionMinuta: (db, data, contexto) => require('../logica/minutasDerivacion').descargar(db, data, contexto),
  // Podcast «Vida de Contratistas» (módulo propio, 2026-12-05).
  podcastDatos: (db, data, contexto) => require('../logica/podcast').datos(db, data, contexto),
  podcastNuevoCapitulo: (db, data, contexto) => require('../logica/podcast').nuevo(db, data, contexto),
  podcastGuardarCapitulo: (db, data, contexto) => require('../logica/podcast').guardar(db, data, contexto),
  podcastActivarSeguimiento: (db, data, contexto) => require('../logica/podcast').activarSeguimiento(db, data, contexto),
  podcastActualizarVistas: (db, data, contexto) => require('../logica/podcast').actualizarVistas(db, data, contexto),
  // Procedimiento estándar (05-12): pasos, lista «Todo listo para grabar» y equipo.
  podcastMarcarPaso: (db, data, contexto) => require('../logica/podcast').marcarPaso(db, data, contexto),
  podcastMarcarLista: (db, data, contexto) => require('../logica/podcast').marcarLista(db, data, contexto),
  podcastGuardarLista: (db, data, contexto) => require('../logica/podcast').guardarLista(db, data, contexto),
  // Formulario del invitado (05-12, etapa 2): público y revisión en el módulo.
  podcastFormularioPublico: (db, data, meta) => require('../logica/podcastInvitados').formularioPublico(db, data, meta),
  podcastFormularioInicio: (db, data, meta) => require('../logica/podcastInvitados').registrarInicio(db, data, meta),
  podcastEnviarFormulario: (db, data, meta) => require('../logica/podcastInvitados').enviarFormulario(db, data, meta),
  podcastInvitados: (db, data, contexto) => require('../logica/podcastInvitados').lista(db, data, contexto),
  podcastCrearInvitacion: (db, data, contexto) => require('../logica/podcastInvitados').crearInvitacion(db, data, contexto),
  podcastEnvios: (db, data, contexto) => require('../logica/podcastEnvios').lista(db, data, contexto),
  podcastGuardarEnvios: (db, data, contexto) => require('../logica/podcastEnvios').guardar(db, data, contexto),
  podcastRevisarEntregas: (db, data, contexto) => require('../logica/podcastEnvios').revisarEntregas(db, data, contexto),
  podcastMarcarEnvio: (db, data, contexto) => require('../logica/podcastEnvios').marcar(db, data, contexto),
  podcastEnviarInvitaciones: (db, data, contexto) => require('../logica/correoPodcast').enviarInvitaciones(db, data, contexto),
  podcastRevisarPostulacion: (db, data, contexto) => require('../logica/podcastInvitados').revisar(db, data, contexto),
  podcastConfigInvitados: (db, data, contexto) => require('../logica/podcastInvitados').configurar(db, data, contexto),
  podcastGuardarMiembro: (db, data, contexto) => require('../logica/podcast').guardarMiembro(db, data, contexto),
  // Comercial (06-12): ficha de prospecto de cada invitado, gestiones y ventas.
  podcastGuardarProspecto: (db, data, contexto) => require('../logica/podcastComercial').guardar(db, data, contexto),
  // 07-12: completar las fichas con lo que cada invitado contó en su capítulo (solo lo vacío).
  podcastCompletarFichas: (db, data, contexto) => require('../logica/podcastComercial').completar(db, data, contexto),
  // 07-12: testimonios y agradecimientos de los invitados (para sacar contenido).
  podcastTestimonioPublico: (db, data) => require('../logica/podcastTestimonios').paginaPublica(db, data),
  podcastEnviarTestimonio: (db, data) => require('../logica/podcastTestimonios').enviar(db, data),
  podcastTestimonios: (db, data, contexto) => require('../logica/podcastTestimonios').lista(db, data, contexto),
  podcastPedirTestimonio: (db, data, contexto) => require('../logica/podcastTestimonios').pedir(db, data, contexto),
  podcastGuardarTestimonio: (db, data, contexto) => require('../logica/podcastTestimonios').guardar(db, data, contexto),
  // Plan de control (P2): mapa de responsabilidades de cada persona.
  listarResponsabilidades: (db, data, contexto) => Responsabilidades.listar(db, data, contexto),
  proponerResponsabilidades: (db, data, contexto) => Responsabilidades.proponer(db, data, contexto),
  guardarResponsabilidad: (db, data, contexto) => Responsabilidades.guardar(db, data, contexto),
  quitarResponsabilidad: (db, data, contexto) => Responsabilidades.quitar(db, data, contexto),
  aprobarResponsabilidades: (db, data, contexto) => Responsabilidades.aprobar(db, data, contexto),
  registrarResponsabilidad: (db, data, contexto) => Responsabilidades.registrar(db, data, contexto),
  deshacerRegistroResponsabilidad: (db, data, contexto) => Responsabilidades.deshacer(db, data, contexto),
  // Plan de control (P8): avisos de control programados (gerencia).
  listarAvisosControl: (db, data, contexto) => AvisosControl.listar(db, data, contexto),
  guardarAvisoControl: (db, data, contexto) => AvisosControl.guardar(db, data, contexto),
  getDetalleQuejaSgc: (db, data, contexto) => Quejas.getDetalle(db, data, contexto),
  registrarRecepcionQuejaSgc: (db, data, contexto) => Quejas.registrarRecepcion(db, data, contexto),
  registrarInvestigacionQuejaSgc: (db, data, contexto) => Quejas.registrarInvestigacion(db, data, contexto),
  registrarResultadoQuejaSgc: (db, data, contexto) => Quejas.registrarResultado(db, data, contexto),
  registrarResolucionQuejaSgc: (db, data, contexto) => Quejas.registrarResolucion(db, data, contexto),
  convertirQuejaEnNcSgc: (db, data, contexto) => Quejas.convertirEnNc(db, data, contexto),
  registrarNotificacionQuejaSgc: (db, data, contexto) => Quejas.registrarNotificacion(db, data, contexto),
  registrarSeguimientoQuejaSgc: (db, data, contexto) => Quejas.registrarSeguimiento(db, data, contexto),
  anularQuejaSgc: (db, data, contexto) => Quejas.anular(db, data, contexto),

  // SGC ISO 9001 Fase 5a (PRO-04, §8.4): proveedores externos. Sin archivos:
  // se corta al frontend en el mismo incremento.
  listarProveedoresSgc: (db, data, contexto) => Proveedores.listar(db, data, contexto),
  getDetalleProveedorSgc: (db, data, contexto) => Proveedores.getDetalle(db, data, contexto),
  guardarProveedorSgc: (db, data, contexto) => Proveedores.guardar(db, data, contexto),
  evaluarProveedorSgc: (db, data, contexto) => Proveedores.evaluar(db, data, contexto),
  desactivarProveedorSgc: (db, data, contexto) => Proveedores.desactivar(db, data, contexto),

  // SGC ISO 9001 Fase 5b (PRO-05, §9.3): revisión por la dirección. Sin
  // archivos: se corta al frontend en el mismo incremento. Item 8 del
  // catálogo (objetivos de calidad) queda pendiente hasta portar Fase 6a.
  listarRevisionesSgc: (db, data, contexto) => RevisionDireccion.listar(db, data, contexto),
  getDetalleRevisionSgc: (db, data, contexto) => RevisionDireccion.getDetalle(db, data, contexto),
  programarRevisionSgc: (db, data, contexto) => RevisionDireccion.programar(db, data, contexto),
  convocarRevisionSgc: (db, data, contexto) => RevisionDireccion.convocar(db, data, contexto),
  getResumenRevisionSgc: (db, data, contexto) => RevisionDireccion.getResumenAutomatico(db, data, contexto),
  registrarActaRevisionSgc: (db, data, contexto) => RevisionDireccion.registrarActa(db, data, contexto),
  registrarAcuerdoRevisionSgc: (db, data, contexto) => RevisionDireccion.registrarAcuerdo(db, data, contexto),
  cerrarRevisionSgc: (db, data, contexto) => RevisionDireccion.cerrar(db, data, contexto),
  anularRevisionSgc: (db, data, contexto) => RevisionDireccion.anular(db, data, contexto),

  // SGC ISO 9001 Fase 6a (DOC-07, §6.2): objetivos de calidad. Sin
  // archivos: se corta al frontend en el mismo incremento.
  listarObjetivosSgc: (db, data, contexto) => Objetivos.listar(db, data, contexto),
  getDetalleObjetivoSgc: (db, data, contexto) => Objetivos.getDetalle(db, data, contexto),
  sembrarAnioObjetivosSgc: (db, data, contexto) => Objetivos.sembrarAnio(db, data, contexto),
  guardarObjetivoSgc: (db, data, contexto) => Objetivos.guardar(db, data, contexto),
  sugerirLecturaObjetivoSgc: (db, data, contexto) => Objetivos.sugerirLectura(db, data, contexto),
  registrarLecturaObjetivoSgc: (db, data, contexto) => Objetivos.registrarLectura(db, data, contexto),
  anularLecturaObjetivoSgc: (db, data, contexto) => Objetivos.anularLectura(db, data, contexto),

  // SGC ISO 9001 Fase 6b: matriz de cobertura ISO + "modo auditoría".
  // §8.3 del handoff: el PDF de evidencia ya usa el motor pdfkit -- el mas
  // simple de los 4 incrementos (sin fichas ni items, solo titulo+tabla).
  listarMatrizCoberturaSgc: (db, data, contexto) => MatrizCobertura.listar(db, data, contexto),
  getDetalleClausulaCoberturaSgc: (db, data, contexto) => MatrizCobertura.getDetalle(db, data, contexto),
  listarCoberturaHistoricoSgc: (db, data, contexto) => MatrizCobertura.listarHistorico(db, data, contexto),
  descargarEvidenciaClausulaSgc: (db, data, contexto) => EvidenciaClausulaSgc.descargarEvidencia(db, data, contexto),

  // SGC ISO 9001 v11.0 Fase 1 (§4.3): alcance del SGC y exclusiones. Sin
  // archivos: se corta al frontend en el mismo incremento.
  obtenerAlcanceSgc: (db, data, contexto) => Alcance.obtener(db, data, contexto),
  guardarAlcanceSgc: (db, data, contexto) => Alcance.guardar(db, data, contexto),
  nuevaVersionAlcanceSgc: (db, data, contexto) => Alcance.nuevaVersion(db, data, contexto),
  guardarExclusionSgc: (db, data, contexto) => Alcance.guardarExclusion(db, data, contexto),
  anularExclusionSgc: (db, data, contexto) => Alcance.anularExclusion(db, data, contexto),

  // SGC ISO 9001 v11.0 Fase 2 (§4.1 contexto + §4.2 partes interesadas).
  // Sin archivos: se corta al frontend en el mismo incremento.
  obtenerContextoSgc: (db, data, contexto) => Contexto.obtener(db, data, contexto),
  sembrarFodaSgc: (db, data, contexto) => Contexto.sembrarFoda(db, data, contexto),
  guardarFactorContextoSgc: (db, data, contexto) => Contexto.guardarFactor(db, data, contexto),
  anularFactorContextoSgc: (db, data, contexto) => Contexto.anularFactor(db, data, contexto),
  registrarRevisionContextoSgc: (db, data, contexto) => Contexto.registrarRevision(db, data, contexto),
  sembrarPartesSgc: (db, data, contexto) => Contexto.sembrarPartes(db, data, contexto),
  guardarParteInteresadaSgc: (db, data, contexto) => Contexto.guardarParte(db, data, contexto),
  anularParteInteresadaSgc: (db, data, contexto) => Contexto.anularParte(db, data, contexto),

  // SGC ISO 9001 v11.0 Fase 3 (§6.1 riesgos y oportunidades). Sin
  // archivos: se corta al frontend en el mismo incremento.
  listarRiesgosSgc: (db, data, contexto) => Riesgos.listar(db, data, contexto),
  sembrarRiesgosSgc: (db, data, contexto) => Riesgos.sembrarDesdeDoc08(db, data, contexto),
  guardarRiesgoSgc: (db, data, contexto) => Riesgos.guardar(db, data, contexto),
  asignarAccionRiesgoSgc: (db, data, contexto) => Riesgos.asignarAccion(db, data, contexto),
  registrarRevisionRiesgosSgc: (db, data, contexto) => Riesgos.registrarRevision(db, data, contexto),
  anularRiesgoSgc: (db, data, contexto) => Riesgos.anular(db, data, contexto),

  // v11.0 Fase 4 (§4.4): procesos del SGC.
  listarProcesosSgc: (db, data, contexto) => Procesos.listar(db, data, contexto),
  getDetalleProcesoSgc: (db, data, contexto) => Procesos.getDetalle(db, data, contexto),
  sembrarMapaProcesosSgc: (db, data, contexto) => Procesos.sembrarMapa(db, data, contexto),
  guardarProcesoSgc: (db, data, contexto) => Procesos.guardar(db, data, contexto),
  anularProcesoSgc: (db, data, contexto) => Procesos.anular(db, data, contexto),
  registrarRevisionProcesosSgc: (db, data, contexto) => Procesos.registrarRevision(db, data, contexto),

  // v11.0 Fase 6 (§9.1.1): indicadores de proceso.
  listarIndicadoresSgc: (db, data, contexto) => Indicadores.listar(db, data, contexto),
  guardarIndicadorSgc: (db, data, contexto) => Indicadores.guardar(db, data, contexto),
  anularIndicadorSgc: (db, data, contexto) => Indicadores.anular(db, data, contexto),
  registrarLecturaIndicadorSgc: (db, data, contexto) => Indicadores.registrarLectura(db, data, contexto),
  anularLecturaIndicadorSgc: (db, data, contexto) => Indicadores.anularLectura(db, data, contexto),

  // v11.0 Fase 7: tablero del SGC.
  resumenTableroSgc: (db, data, contexto) => Tablero.resumen(db, data, contexto),

  // v11.0 Fase 8 (§8.1/§8.5/§8.6/§8.7): evidencia de servicios prestados.
  listarPrestacionesSgc: (db, data, contexto) => Prestaciones.listar(db, data, contexto),
  registrarPrestacionSgc: (db, data, contexto) => Prestaciones.registrar(db, data, contexto),
  liberarPrestacionSgc: (db, data, contexto) => Prestaciones.liberar(db, data, contexto),
  registrarLotePrestacionesSgc: (db, data, contexto) => Prestaciones.registrarLote(db, data, contexto),
  liberarLotePrestacionesSgc: (db, data, contexto) => Prestaciones.liberarLote(db, data, contexto),
  guardarLiberadoresSgc: (db, data, contexto) => Prestaciones.guardarLiberadores(db, data, contexto),

  // Control interno (2026-10-01): las matrices de Contabilidad y RR.HH. en
  // SIGSO. Los permisos los decide controlInterno.js (módulo de la cuenta +
  // acceso por departamento + quién libera cada área).
  getControlInterno: (db, data, contexto) => ControlInterno.getConfig(db, data, contexto),
  listarRegistrosCI: (db, data, contexto) => ControlInterno.listar(db, data, contexto),
  getRegistroCI: (db, data, contexto) => ControlInterno.getRegistro(db, data, contexto),
  guardarRegistroCI: (db, data, contexto) => ControlInterno.guardar(db, data, contexto),
  abrirPeriodoCI: (db, data, contexto) => ControlInterno.abrirPeriodo(db, data, contexto),
  accionLoteCI: (db, data, contexto) => ControlInterno.accionLote(db, data, contexto),
  // Reportes (2026-10-01): informe mensual, panel histórico, ficha por
  // cliente y personas y tiempos (ver controlInternoReportes.js).
  informeMensualCI: (db, data, contexto) => ControlInternoReportes.informeMensual(db, data, contexto),
  panelHistoricoCI: (db, data, contexto) => ControlInternoReportes.panelHistorico(db, data, contexto),
  buscarClientesCI: (db, data, contexto) => ControlInternoReportes.buscarClientes(db, data, contexto),
  fichaClienteCI: (db, data, contexto) => ControlInternoReportes.fichaCliente(db, data, contexto),
  personasTiemposCI: (db, data, contexto) => ControlInternoReportes.personasTiempos(db, data, contexto),
  // Seguimiento de convenios TGR (cuotas pagadas / vencidas / contabilizadas).
  listarConveniosTGR: (db, data, contexto) => ControlInternoConvenios.listar(db, data, contexto),
  getConvenioTGR: (db, data, contexto) => ControlInternoConvenios.get(db, data, contexto),
  guardarConvenioTGR: (db, data, contexto) => ControlInternoConvenios.guardar(db, data, contexto),
  pegarCuotasTGR: (db, data, contexto) => ControlInternoConvenios.pegarCuotas(db, data, contexto),
  recibirTGR: (db, data, contexto) => ControlInternoConvenios.recibirTGR(db, data, contexto),
  robotTgrRevisar: (db, data, contexto) => ControlInternoRobot.revisar(db, data, contexto),
  robotTgrEstado: (db, data, contexto) => ControlInternoRobot.estado(db, data, contexto),
  // Revisión por lote (2026-10-05): varios clientes seguidos, las claves no se guardan.
  robotTgrLote: (db, data, contexto) => ControlInternoRobot.revisarLote(db, data, contexto),
  robotTgrEstadoLote: (db, data, contexto) => ControlInternoRobot.estadoLote(db, data, contexto),
  robotTgrGeneral: (db, data, contexto) => ControlInternoRobot.general(db, data, contexto),
  robotAgentes: (db, data, contexto) => ControlInternoRobot.listarAgentes(db, data, contexto),
  robotAgenteCrear: (db, data, contexto) => ControlInternoRobot.crearAgente(db, data, contexto),
  robotAgenteRevocar: (db, data, contexto) => ControlInternoRobot.revocarAgente(db, data, contexto),
  // Las usa el programa del PC de la oficina: sin sesión de persona, con la llave del equipo.
  robotAgenteTomar: (db, data) => ControlInternoRobot.agenteTomar(db, data),
  robotAgentePaso: (db, data) => ControlInternoRobot.agentePaso(db, data),
  robotAgenteEntregar: (db, data) => ControlInternoRobot.agenteEntregar(db, data),
  robotAgenteParcial: (db, data) => ControlInternoRobot.agenteParcial(db, data),
  revisarSII: (db, data, contexto) => ControlInternoSII.revisar(db, data, contexto),
  aplicarSII: (db, data, contexto) => ControlInternoSII.aplicar(db, data, contexto),
  marcarCuotasTGR: (db, data, contexto) => ControlInternoConvenios.marcarCuotas(db, data, contexto),
  estadoConvenioTGR: (db, data, contexto) => ControlInternoConvenios.cambiarEstado(db, data, contexto),
  anularConvenioTGR: (db, data, contexto) => ControlInternoConvenios.anular(db, data, contexto),
  conveniosDesdeMatrizTGR: (db, data, contexto) => ControlInternoConvenios.desdeMatriz(db, data, contexto),
  conveniosAMatrizTGR: (db, data, contexto) => ControlInternoConvenios.aMatriz(db, data, contexto),
  listarMiembrosCI: (db, data, contexto) => ControlInterno.listarMiembros(db, data, contexto),
  guardarMiembrosCI: (db, data, contexto) => ControlInterno.guardarMiembros(db, data, contexto),
  // Reporte mensual de cada departamento (2026-10-03): el área lo prepara, su
  // jefatura lo valida y Administración lo recibe (departamentosReportes.js).
  listarReportesDep: (db, data, contexto) => ReportesDepto.listar(db, data, contexto),
  getReporteDep: (db, data, contexto) => ReportesDepto.obtener(db, data, contexto),
  guardarReporteDep: (db, data, contexto) => ReportesDepto.guardar(db, data, contexto),
  enviarReporteDep: (db, data, contexto) => ReportesDepto.enviar(db, data, contexto),
  validarReporteDep: (db, data, contexto) => ReportesDepto.validar(db, data, contexto),
  devolverReporteDep: (db, data, contexto) => ReportesDepto.devolver(db, data, contexto),
  recibirReporteDep: (db, data, contexto) => ReportesDepto.recibir(db, data, contexto),
  panelReportesDep: (db, data, contexto) => ReportesDepto.panel(db, data, contexto),
  pendientesReportesDep: (db, data, contexto) => ReportesDepto.pendientes(db, data, contexto),
  // Reportabilidad (2026-10-03): indicadores del área y el informe de gestión
  // del mes con su cadena Finanzas y Cobranzas → Control → Gerencia.
  indicadoresDep: (db, data, contexto) => IndicadoresDepto.area(db, data, contexto),
  getInformeGestion: (db, data, contexto) => InformesGestion.obtener(db, data, contexto),
  avanzarInformeGestion: (db, data, contexto) => InformesGestion.avanzar(db, data, contexto),
  comentarInformeGestion: (db, data, contexto) => InformesGestion.comentar(db, data, contexto),
  decisionesInformeGestion: (db, data, contexto) => InformesGestion.guardarDecisiones(db, data, contexto),
  historialInformeGestion: (db, data, contexto) => InformesGestion.historial(db, data, contexto),
  listarCadenaReportes: (db, data, contexto) => InformesGestion.listarCadena(db, data, contexto),
  guardarCadenaReportes: (db, data, contexto) => InformesGestion.guardarCadena(db, data, contexto),
  // Agenda de cada departamento (2026-10-04): fechas clave, recordatorios a
  // clientes con su mensaje listo y el registro de cada envío (agendaDepto.js).
  hoyAgenda: (db, data, contexto) => AgendaDepto.hoy(db, data, contexto),
  calendarioAgenda: (db, data, contexto) => AgendaDepto.calendario(db, data, contexto),
  registrarRecordatorio: (db, data, contexto) => AgendaDepto.registrarEnvio(db, data, contexto),
  deshacerRecordatorio: (db, data, contexto) => AgendaDepto.deshacer(db, data, contexto),
  responderRecordatorio: (db, data, contexto) => AgendaDepto.responder(db, data, contexto),
  registroAgenda: (db, data, contexto) => AgendaDepto.listarRegistro(db, data, contexto),
  porClienteAgenda: (db, data, contexto) => AgendaDepto.porCliente(db, data, contexto),
  guardarEventoAgenda: (db, data, contexto) => AgendaDepto.guardarEvento(db, data, contexto),
  eliminarEventoAgenda: (db, data, contexto) => AgendaDepto.eliminarEvento(db, data, contexto),
  ajustesAgenda: (db, data, contexto) => AgendaDepto.ajustes(db, data, contexto),
  guardarObligacionAgenda: (db, data, contexto) => AgendaDepto.guardarObligacion(db, data, contexto),
  restaurarObligacionAgenda: (db, data, contexto) => AgendaDepto.restaurarPropuesta(db, data, contexto),
  historialObligacionAgenda: (db, data, contexto) => AgendaDepto.historialObligacion(db, data, contexto),
  resumenAgenda: (db, data, contexto) => AgendaDepto.resumen(db, data, contexto),
  // Metas propias de cada área (2026-10-04): las define la jefatura; el valor va en el reporte mensual.
  listarMetasDep: (db, data, contexto) => AgendaDepto.listarMetas(db, data, contexto),
  guardarMetaDep: (db, data, contexto) => AgendaDepto.guardarMeta(db, data, contexto),
  // RR.HH. (2026-10-05): informes internos que arma SIGSO.
  rrhhImpuestoUnico: (db, data, contexto) => require('../logica/rrhhInformes').impuestoUnico(db, data, contexto),
  rrhhPlataformas: (db, data, contexto) => require('../logica/rrhhInformes').plataformas(db, data, contexto),
  // Barra lateral (2026-10-05): fijados de cada persona.
  // Finanzas (2026-10-06): la bóveda de las finanzas del grupo. Para quien no
  // está en su lista fija (SIGSO_FINANZAS_ACCESO) estas acciones responden lo
  // mismo que una acción inexistente -- ver finanzasBoveda.js.
  finanzasEstado: (db, data, contexto) => FinanzasBoveda.estado(db, data, contexto),
  finanzasPrepararAutenticador: (db, data, contexto) => FinanzasBoveda.prepararAutenticador(db, data, contexto),
  finanzasActivarAutenticador: (db, data, contexto) => FinanzasBoveda.activarAutenticador(db, data, contexto),
  finanzasEntrar: (db, data, contexto) => FinanzasBoveda.entrar(db, data, contexto),
  finanzasSalir: (db, data, contexto) => FinanzasBoveda.salir(db, data, contexto),
  finanzasSigoAqui: (db, data, contexto) => FinanzasBoveda.sigo(db, data, contexto),
  finanzasResumen: (db, data, contexto) => FinanzasBoveda.resumen(db, data, contexto),
  finanzasBitacora: (db, data, contexto) => FinanzasBoveda.bitacora(db, data, contexto),
  // Etapa 2: bancos y cartolas (finanzasBancos.js), todas dentro de la bóveda.
  finanzasCatalogo: (db, data, contexto) => FinanzasBancos.catalogo(db, data, contexto),
  finanzasRevisarCartola: (db, data, contexto) => FinanzasBancos.revisarCartola(db, data, contexto),
  finanzasImportarCartola: (db, data, contexto) => FinanzasBancos.importarCartola(db, data, contexto),
  finanzasCuadrarConCartolas: (db, data, contexto) => FinanzasBancos.cuadrarConCartolas(db, data, contexto),
  finanzasMovimientos: (db, data, contexto) => FinanzasBancos.movimientos(db, data, contexto),
  finanzasClasificar: (db, data, contexto) => FinanzasBancos.clasificar(db, data, contexto),
  finanzasAprenderPlanilla: (db, data, contexto) => FinanzasBancos.aprenderPlanilla(db, data, contexto),
  finanzasResumenBancos: (db, data, contexto) => FinanzasBancos.resumenBancos(db, data, contexto),
  // Etapa 3: facturas y cobranza (finanzasCobranza.js).
  finanzasRevisarVentas: (db, data, contexto) => FinanzasCobranza.revisarVentas(db, data, contexto),
  finanzasCotejoSiiResumen: (db, data, contexto) => FinanzasCotejoSii.resumen(db, data, contexto),
  finanzasCotejarSii: (db, data, contexto) => FinanzasCotejoSii.cotejar(db, data, contexto),
  finanzasCorregirConSii: (db, data, contexto) => FinanzasCotejoSii.corregir(db, data, contexto),
  finanzasEstadoPlanillas: (db, data, contexto) => FinanzasEstadoPlanillas.estado(db, data, contexto),
  finanzasFacturasSeguras: (db, data, contexto) => FinanzasEstadoPlanillas.facturas(db, data, contexto),
  // v6: lo que hay que mirar (lo mismo que llega los lunes a la campana), para «El mes».
  finanzasAvisosSemana: (db, data, contexto) => FinanzasBovedaV6.conBoveda('', (d) => ({ avisos: require('../logica/finanzasAvisosSemana').avisos_(d) }))(db, data, contexto),
  finanzasImportarVentas: (db, data, contexto) => FinanzasCobranza.importarVentas(db, data, contexto),
  finanzasImportarFacturasPlanilla: (db, data, contexto) => FinanzasCobranza.importarFacturasPlanilla(db, data, contexto),
  finanzasFichaCliente: (db, data, contexto) => FinanzasCobranza.fichaCliente(db, data, contexto),
  finanzasEstadoFactura: (db, data, contexto) => FinanzasCobranza.cambiarEstadoFactura(db, data, contexto),
  // Etapa 4: tablero de gerencia e informe mensual en PDF con marca de agua.
  // I10.4: la pantalla del tablero anterior se retiró (sus cifras ya salen del informe); su ruta también,
  // para que ningún consumidor vuelva a leer una interpretación distinta.
  // v2 (FIN-39): el informe se arma en el servidor desde el contrato de reportes (no se imprime HTML del navegador).
  // Etapa 5: presupuesto por año y empresa, comparado con lo real.
  finanzasPresupuesto: (db, data, contexto) => FinanzasPresupuesto.ver(db, data, contexto),
  finanzasGuardarPresupuesto: (db, data, contexto) => FinanzasPresupuesto.guardar(db, data, contexto),
  // Etapa 6: cierre de mes, paralelo con la planilla SIGECO y retiro.
  finanzasCierre: (db, data, contexto) => FinanzasCierre.estado(db, data, contexto),
  finanzasCerrarMes: (db, data, contexto) => FinanzasCierre.cerrar(db, data, contexto),
  // Credenciales (2026-10-07): bóveda de claves de la empresa por categoría
  // (Hompy ve las redes sociales). Ver credenciales.js.
  // Portal de clientes (2026-10-07): la administración, para el super admin y quien él autorice.
  portalAdmEstado: (db, data, contexto) => PortalClientes.admEstado(db, data, contexto),
  // El equipo entrega un documento en un ítem (lo ve quien pidió: portal, Mis solicitudes).
  subirArchivoEquipo: (db, data, contexto) => ArchivosSolicitud.subirArchivoEquipo(db, data, contexto),
  portalAdmCliente: (db, data, contexto) => PortalClientes.admCliente(db, data, contexto),
  portalAdmGuardarCliente: (db, data, contexto) => PortalClientes.admGuardarCliente(db, data, contexto),
  portalAdmBase: (db, data, contexto) => PortalClientes.admBase(db, data, contexto),
  portalAdmGuardarFicha: (db, data, contexto) => PortalClientes.admGuardarFicha(db, data, contexto),
  portalAdmGuardarObra: (db, data, contexto) => PortalClientes.admGuardarObra(db, data, contexto),
  portalAdmGuardarTrabajador: (db, data, contexto) => PortalClientes.admGuardarTrabajador(db, data, contexto),
  portalAdmInvitar: (db, data, contexto) => PortalClientes.admInvitar(db, data, contexto),
  portalAdmContacto: (db, data, contexto) => PortalClientes.admContacto(db, data, contexto),
  portalAdmPermisos: (db, data, contexto) => PortalClientes.admPermisos(db, data, contexto),

  credEstado: (db, data, contexto) => Credenciales.estado(db, data, contexto),
  credDatos: (db, data, contexto) => Credenciales.datos(db, data, contexto),
  credPrepararAutenticador: (db, data, contexto) => Credenciales.prepararAutenticador(db, data, contexto),
  credActivarAutenticador: (db, data, contexto) => Credenciales.activarAutenticador(db, data, contexto),
  credEntrar: (db, data, contexto) => Credenciales.entrar(db, data, contexto),
  credSalir: (db, data, contexto) => Credenciales.salir(db, data, contexto),
  credVerClave: (db, data, contexto) => Credenciales.verClave(db, data, contexto),
  credGuardarCuenta: (db, data, contexto) => Credenciales.guardarCuenta(db, data, contexto),
  credGuardarVarias: (db, data, contexto) => Credenciales.guardarVarias(db, data, contexto),
  credAsignarEmpresas: (db, data, contexto) => Credenciales.asignarEmpresas(db, data, contexto),
  credRetirarCuenta: (db, data, contexto) => Credenciales.retirarCuenta(db, data, contexto),
  credImportarGde: (db, data, contexto) => Credenciales.importarGde(db, data, contexto),
  credGuardarCategoria: (db, data, contexto) => Credenciales.guardarCategoria(db, data, contexto),
  credDarAcceso: (db, data, contexto) => Credenciales.darAcceso(db, data, contexto),
  credQuitarAcceso: (db, data, contexto) => Credenciales.quitarAcceso(db, data, contexto),
  credBitacora: (db, data, contexto) => Credenciales.bitacora(db, data, contexto),
  // Claves de SIGSO del equipo (2026-12-27): solo el super admin. Ver credencialesPersonas.js.
  credPersonasDatos: (db, data, contexto) => CredPersonas.datos(db, data, contexto),
  credPersonaVerClave: (db, data, contexto) => CredPersonas.verClave(db, data, contexto),
  credPersonasUsarCorreo: (db, data, contexto) => CredPersonas.usarCorreo(db, data, contexto),
  credPersonaEnviarAcceso: (db, data, contexto) => CredPersonas.enviarAcceso(db, data, contexto),
  credPersonaAsignar: (db, data, contexto) => CredPersonas.asignar(db, data, contexto),
  // Claves de clientes (2026-10-19): Mutual y SEREMI de cada empresa. Ver credencialesClientes.js.
  credClientesDatos: (db, data, contexto) => CredClientes.datos(db, data, contexto),
  credClienteVerClave: (db, data, contexto) => CredClientes.verClave(db, data, contexto),
  credClienteGuardar: (db, data, contexto) => CredClientes.guardar(db, data, contexto),
  credClienteMarcar: (db, data, contexto) => CredClientes.marcar(db, data, contexto),
  credClientesImportar: (db, data, contexto) => CredClientes.importar(db, data, contexto),
  finanzasReabrirMes: (db, data, contexto) => FinanzasCierre.reabrir(db, data, contexto),
  finanzasParalelo: (db, data, contexto) => FinanzasCierre.paralelo(db, data, contexto),
  finanzasPasoRetiro: (db, data, contexto) => FinanzasCierre.marcarPasoRetiro(db, data, contexto),
  // Etapa A del rediseño: detalle del banco, Excel BANCOS (nombres cortos) y pagadores.
  finanzasRevisarAntes: (db, data, contexto) => FinanzasAvisos.revisarAntes(db, data, contexto),
  finanzasImportarDetalle: (db, data, contexto) => FinanzasPagadores.importarDetalle(db, data, contexto),
  finanzasRevisarExcelBancos: (db, data, contexto) => FinanzasPagadores.revisarExcelBancos(db, data, contexto),
  finanzasGuardarNombres: (db, data, contexto) => FinanzasPagadores.guardarAlias(db, data, contexto),
  finanzasAprenderExcelBancos: (db, data, contexto) => FinanzasPagadores.aprenderExcelBancos(db, data, contexto),
  // Finanzas v2 (2026-10-20, instrucciones maestras FIN-01…48): catálogos, registro
  // operativo, conciliación, fondos por cliente, clientes, aplicaciones a facturas,
  // planificación. Todas pasan por la bóveda y por las capacidades (finanzasBase.js).
  finanzasCatalogos: (db, data, contexto) => FinanzasCatalogos.catalogos(db, data, contexto),
  finanzasGuardarCatalogo: (db, data, contexto) => FinanzasCatalogos.guardar(db, data, contexto),
  finanzasOperaciones: (db, data, contexto) => FinanzasOperaciones.listar(db, data, contexto),
  finanzasOperacion: (db, data, contexto) => FinanzasOperaciones.detalle(db, data, contexto),
  finanzasGuardarOperacion: (db, data, contexto) => FinanzasOperaciones.guardar(db, data, contexto),
  finanzasAccionOperaciones: (db, data, contexto) => FinanzasOperaciones.accionLote(db, data, contexto),
  finanzasRevisarPegado: (db, data, contexto) => FinanzasOperaciones.revisarPegado(db, data, contexto),
  finanzasPublicarPegado: (db, data, contexto) => FinanzasOperaciones.publicarPegado(db, data, contexto),
  finanzasPerfiles: (db, data, contexto) => FinanzasOperaciones.perfiles(db, data, contexto),
  finanzasGuardarPerfil: (db, data, contexto) => FinanzasOperaciones.guardarPerfil(db, data, contexto),
  finanzasGenerarPlantillas: (db, data, contexto) => FinanzasOperaciones.generarDePlantillas(db, data, contexto),
  finanzasRevisarOperacion: (db, data, contexto) => FinanzasAvisos.revisarOperacion(db, data, contexto),
  finanzasFuentesObligacion: (db, data, contexto) => FinanzasOperaciones.fuentesObligacion(db, data, contexto),
  finanzasFuenteObligacion: (db, data, contexto) => FinanzasOperaciones.fuenteObligacion(db, data, contexto),
  finanzasDuplicarOperacion: (db, data, contexto) => FinanzasOperaciones.duplicar(db, data, contexto),
  finanzasPrevisualizarPlantillas: (db, data, contexto) => FinanzasOperaciones.previsualizarPlantillas(db, data, contexto),
  finanzasCandidatos: (db, data, contexto) => FinanzasConciliacion.candidatos(db, data, contexto),
  finanzasConciliar: (db, data, contexto) => FinanzasConciliacion.conciliar(db, data, contexto),
  finanzasDesconciliar: (db, data, contexto) => FinanzasConciliacion.desconciliar(db, data, contexto),
  finanzasMarcarDistintas: (db, data, contexto) => FinanzasConciliacion.marcarDistintas(db, data, contexto),
  finanzasExplicarRemanente: (db, data, contexto) => FinanzasConciliacion.explicarRemanente(db, data, contexto),
  finanzasRevisarAperturas: (db, data, contexto) => FinanzasFondos.revisarAperturas(db, data, contexto),
  finanzasProponerAperturas: (db, data, contexto) => FinanzasFondos.proponerAperturas(db, data, contexto),
  finanzasAprobarAperturas: (db, data, contexto) => FinanzasFondos.aprobarAperturas(db, data, contexto),
  finanzasClientes: (db, data, contexto) => FinanzasClientes.clientes(db, data, contexto),
  finanzasCliente: (db, data, contexto) => FinanzasClientes.ficha(db, data, contexto),
  finanzasGuardarFicha: (db, data, contexto) => FinanzasClientes.guardarFicha(db, data, contexto),
  finanzasGuardarServicio: (db, data, contexto) => FinanzasClientes.guardarServicio(db, data, contexto),
  finanzasGuardarDocumento: (db, data, contexto) => FinanzasClientes.guardarDocumento(db, data, contexto),
  finanzasSubirAdjunto: (db, data, contexto) => FinanzasClientes.subirAdjunto(db, data, contexto),
  finanzasDescargarAdjunto: (db, data, contexto) => FinanzasClientes.descargarAdjunto(db, data, contexto),
  finanzasGuardarAsignacion: (db, data, contexto) => FinanzasClientes.guardarAsignacion(db, data, contexto),
  finanzasEditarFactura: (db, data, contexto) => FinanzasCobranza.editarFactura(db, data, contexto),
  finanzasAplicar: (db, data, contexto) => FinanzasCobranza.aplicar(db, data, contexto),
  finanzasDesaplicar: (db, data, contexto) => FinanzasCobranza.desaplicar(db, data, contexto),
  finanzasAceptarSugeridasCobro: (db, data, contexto) => FinanzasCobranza.aceptarSugeridas(db, data, contexto),
  finanzasGuardarRelacionCobro: (db, data, contexto) => FinanzasCobranza.guardarRelacion(db, data, contexto),
  finanzasRelacionesCobro: (db, data, contexto) => FinanzasCobranza.relaciones(db, data, contexto),
  finanzasFacturas: (db, data, contexto) => FinanzasCobranza.facturas(db, data, contexto),
  finanzasCobrosElegibles: (db, data, contexto) => FinanzasCobranza.cobrosElegibles(db, data, contexto),
  finanzasAnularRelacionCobro: (db, data, contexto) => FinanzasCobranza.anularRelacion(db, data, contexto),
  finanzasAprobarPresupuesto: (db, data, contexto) => FinanzasPresupuesto.aprobar(db, data, contexto),
  finanzasProyectos: (db, data, contexto) => FinanzasPlanificacion.proyectos(db, data, contexto),
  finanzasGuardarProyecto: (db, data, contexto) => FinanzasPlanificacion.guardarProyecto(db, data, contexto),
  finanzasExportar: (db, data, contexto) => FinanzasExportar.exportar(db, data, contexto),
  finanzasReglas: (db, data, contexto) => FinanzasReglas.listar(db, data, contexto),
  finanzasGuardarRegla: (db, data, contexto) => FinanzasReglas.guardarRegla(db, data, contexto),
  finanzasCrearRegla: (db, data, contexto) => FinanzasReglas.crearRegla(db, data, contexto),
  finanzasGuardarPagador: (db, data, contexto) => FinanzasReglas.guardarPagador(db, data, contexto),
  finanzasGuardarAliasRegla: (db, data, contexto) => FinanzasReglas.guardarAlias(db, data, contexto),
  // v3 «banco primero»: el libro del banco y la migración de un mes desde el Excel BANCOS.
  finanzasLlevarMesBancos: (db, data, contexto) => FinanzasLibro.llevarMes(db, data, contexto),
  finanzasRegistroAnotar: (db, data, contexto) => FinanzasRegistro.registrar(db, data, contexto),
  finanzasHoja: (db, data, contexto) => FinanzasHoja.hoja(db, data, contexto),
  finanzasHojaGuardar: (db, data, contexto) => FinanzasHoja.guardar(db, data, contexto),
  finanzasHojaBorrar: (db, data, contexto) => FinanzasHoja.borrar(db, data, contexto),
  finanzasHojaGrupo: (db, data, contexto) => FinanzasHoja.decidirGrupo(db, data, contexto),
  finanzasHojaMoverMes: (db, data, contexto) => FinanzasHoja.moverMes(db, data, contexto),
  finanzasInforme: (db, data, contexto) => FinanzasInformes.informe(db, data, contexto),
  finanzasHojaRevision: (db, data, contexto) => FinanzasRevision.revision(db, data, contexto),
  finanzasDeudas: (db, data, contexto) => FinanzasDeudas.deudas(db, data, contexto),
  finanzasGuardarDeuda: (db, data, contexto) => FinanzasDeudas.guardarDeuda(db, data, contexto),
  finanzasBorrarDeuda: (db, data, contexto) => FinanzasDeudas.borrarDeuda(db, data, contexto),
  finanzasImportarDeudas: (db, data, contexto) => FinanzasDeudas.importarDeudas(db, data, contexto),
  finanzasImportarDocBanco: (db, data, contexto) => FinanzasDocBanco.importar(db, data, contexto),
  finanzasAceptarSugerenciasDoc: (db, data, contexto) => FinanzasDocBanco.aceptar(db, data, contexto),
  finanzasGuardarCuentaPaso: (db, data, contexto) => FinanzasCuentaPaso.guardar(db, data, contexto),
  finanzasPanoramaClientes: (db, data, contexto) => FinanzasPanorama.panorama(db, data, contexto),
  finanzasFinanciamiento: (db, data, contexto) => FinanzasProyectosFin.financiamiento(db, data, contexto),
  finanzasGuardarMetaProyecto: (db, data, contexto) => FinanzasProyectosFin.guardarMeta(db, data, contexto),
  finanzasPrestamosSocios: (db, data, contexto) => FinanzasPrestamosSocio.prestamos(db, data, contexto),
  finanzasGuardarPrestamista: (db, data, contexto) => FinanzasPrestamosSocio.guardarPrestamista(db, data, contexto),
  finanzasEntreEmpresas: (db, data, contexto) => FinanzasEntreEmpresas.entreEmpresas(db, data, contexto),
  finanzasDescargarRespaldo: (db, data, contexto) => FinanzasRespaldo.descargar(db, data, contexto),
  finanzasRobotBciGeneral: (db, data, contexto) => FinanzasRobotBci.general(db, data, contexto),
  finanzasRobotBciIniciar: (db, data, contexto) => FinanzasRobotBci.iniciar(db, data, contexto),
  finanzasRobotBciEstado: (db, data, contexto) => FinanzasRobotBci.estado(db, data, contexto),
  finanzasRobotBciUltimo: (db, data, contexto) => FinanzasRobotBci.ultimo(db, data, contexto),
  finanzasRobotBciArchivo: (db, data, contexto) => FinanzasRobotBci.archivo(db, data, contexto),
  finanzasRobotSiiGeneral: (db, data, contexto) => FinanzasRobotSii.general(db, data, contexto),
  finanzasRobotSiiIniciar: (db, data, contexto) => FinanzasRobotSii.iniciar(db, data, contexto),
  finanzasRobotSiiEstado: (db, data, contexto) => FinanzasRobotSii.estado(db, data, contexto),
  finanzasRobotSiiUltimo: (db, data, contexto) => FinanzasRobotSii.ultimo(db, data, contexto),
  finanzasRobotSiiArchivo: (db, data, contexto) => FinanzasRobotSii.archivo(db, data, contexto),
  finanzasRobotFalta: (db, data, contexto) => FinanzasRobotFalta.falta(db, data, contexto),
  // E1 (09-12-2026): lo traído por los robots queda guardado en la bóveda hasta importarlo.
  finanzasTraidos: (db, data, contexto) => FinanzasTraidos.lista(db, data, contexto),
  finanzasTraidoArchivo: (db, data, contexto) => FinanzasTraidos.archivo(db, data, contexto),
  finanzasTraidoMarcar: (db, data, contexto) => FinanzasTraidos.marcar(db, data, contexto),
  finanzasFuentesEstado: (db, data, contexto) => FinanzasRobotFalta.fuentes(db, data, contexto),
  finanzasHojaFlujo: (db, data, contexto) => FinanzasHoja.flujo(db, data, contexto),
  finanzasHojaClientes: (db, data, contexto) => FinanzasHoja.clientes(db, data, contexto),
  finanzasHojaCobranza: (db, data, contexto) => FinanzasHoja.cobranza(db, data, contexto),
  finanzasLibroClientes: (db, data, contexto) => FinanzasLibro.clientesMes(db, data, contexto),
  finanzasCargarLibro: (db, data, contexto) => FinanzasCargas.cargar(db, data, contexto),
  finanzasFuentes: (db, data, contexto) => FinanzasCargas.fuentes(db, data, contexto),
  finanzasFuente: (db, data, contexto) => FinanzasCargas.fuente(db, data, contexto),
  finanzasPublicarHoja: (db, data, contexto) => FinanzasCargas.publicar(db, data, contexto),
  finanzasCorregirFilaCarga: (db, data, contexto) => FinanzasCargas.corregirFila(db, data, contexto),
  finanzasCuadroControl: (db, data, contexto) => FinanzasCargas.cuadroControl(db, data, contexto),
  finanzasCandidatas: (db, data, contexto) => FinanzasCargas.candidatas(db, data, contexto),
  finanzasGestionDeCandidata: (db, data, contexto) => FinanzasCargas.crearGestionDeCandidata(db, data, contexto),
  finanzasDondeQuedo: (db, data, contexto) => FinanzasCargas.dondeQuedo(db, data, contexto),
  finanzasMejoras: (db, data, contexto) => FinanzasCargas.mejoras(db, data, contexto),
  finanzasEnviarRevision: (db, data, contexto) => FinanzasCierre.enviarRevision(db, data, contexto),
  finanzasObservarCierre: (db, data, contexto) => FinanzasCierre.observar(db, data, contexto),
  finanzasResolverObservacion: (db, data, contexto) => FinanzasCierre.resolverObservacion(db, data, contexto),
  finanzasExcepcionCierre: (db, data, contexto) => FinanzasCierre.excepcion(db, data, contexto),
  finanzasConstanciaGasto: (db, data, contexto) => FinanzasCierre.constanciaGasto(db, data, contexto),
  finanzasVersionCierre: (db, data, contexto) => FinanzasCierre.versionCierre(db, data, contexto),
  // Hompy, la mascota (2026-10-06): solo cuentas con el módulo `hompy`
  // (cada acción lo verifica -- ver hompy.js).
  // Checklist (23-12-2026): cada acción verifica el acceso (ver checklist.js).
  listarChecklists: (db, data, contexto) => Checklist.listar(db, data, contexto),
  getChecklist: (db, data, contexto) => Checklist.obtener(db, data, contexto),
  guardarChecklist: (db, data, contexto) => Checklist.guardarLista(db, data, contexto),
  eliminarChecklist: (db, data, contexto) => Checklist.eliminarLista(db, data, contexto),
  guardarItemChecklist: (db, data, contexto) => Checklist.guardarItem(db, data, contexto),
  eliminarItemChecklist: (db, data, contexto) => Checklist.eliminarItem(db, data, contexto),
  marcarItemChecklist: (db, data, contexto) => Checklist.marcar(db, data, contexto),
  comentarItemChecklist: (db, data, contexto) => Checklist.comentar(db, data, contexto),
  subirArchivoChecklist: (db, data, contexto) => Checklist.subirArchivo(db, data, contexto),
  quitarSeguimientoChecklist: (db, data, contexto) => Checklist.quitarSeguimiento(db, data, contexto),
  detenerItemChecklist: (db, data, contexto) => Checklist.detener(db, data, contexto),
  guardarVariosChecklist: (db, data, contexto) => Checklist.guardarVarios(db, data, contexto),
  importarChecklist: (db, data, contexto) => Checklist.importar(db, data, contexto),
  // Respaldo documental (v17): cada acción re-verifica el módulo (ver respaldoDocumental.js).
  respaldoDatos: (db, data, contexto) => Respaldo.datos(db, data, contexto),
  respaldoPedido: (db, data, contexto) => Respaldo.pedido(db, data, contexto),
  respaldoCrearPedido: (db, data, contexto) => Respaldo.crearPedido(db, data, contexto),
  respaldoRevisarArchivo: (db, data, contexto) => Respaldo.revisarArchivo(db, data, contexto),
  respaldoRevisarItem: (db, data, contexto) => Respaldo.revisarItem(db, data, contexto),
  respaldoMoverArchivo: (db, data, contexto) => Respaldo.moverArchivo(db, data, contexto),
  respaldoGestionarPedido: (db, data, contexto) => Respaldo.gestionarPedido(db, data, contexto),
  respaldoEditarCliente: (db, data, contexto) => Respaldo.editarCliente(db, data, contexto),
  respaldoEnviarCorreo: (db, data, contexto) => Respaldo.enviarCorreo(db, data, contexto),
  // v18: catálogo editable, expediente del cliente y recordatorios.
  respaldoCatalogo: (db, data, contexto) => Respaldo.catalogo(db, data, contexto),
  respaldoGuardarTipo: (db, data, contexto) => Respaldo.guardarTipo(db, data, contexto),
  respaldoEliminarTipo: (db, data, contexto) => Respaldo.eliminarTipo(db, data, contexto),
  respaldoMoverTipo: (db, data, contexto) => Respaldo.moverTipo(db, data, contexto),
  respaldoGuardarPlantilla: (db, data, contexto) => Respaldo.guardarPlantilla(db, data, contexto),
  respaldoEliminarPlantilla: (db, data, contexto) => Respaldo.eliminarPlantilla(db, data, contexto),
  respaldoGuardarDepartamentos: (db, data, contexto) => Respaldo.guardarDepartamentos(db, data, contexto),
  respaldoExpediente: (db, data, contexto) => Respaldo.expediente(db, data, contexto),
  respaldoAnotarRecordatorio: (db, data, contexto) => Respaldo.anotarRecordatorio(db, data, contexto),
  respaldoPublicoVer: (db, data, meta) => Respaldo.publicoVer(db, data, meta),
  respaldoPublicoMarcar: (db, data, meta) => Respaldo.publicoMarcar(db, data, meta),
  respaldoPublicoQuitar: (db, data, meta) => Respaldo.publicoQuitar(db, data, meta),
  respaldoPublicoEnviar: (db, data, meta) => Respaldo.publicoEnviar(db, data, meta),
  hompyDatos: (db, data, contexto) => Hompy.datos(db, data, contexto),
  hompyGuardarTipo: (db, data, contexto) => Hompy.guardarTipo(db, data, contexto),
  hompyGuardarEvento: (db, data, contexto) => Hompy.guardarEvento(db, data, contexto),
  hompyCambiarEstadoEvento: (db, data, contexto) => Hompy.cambiarEstadoEvento(db, data, contexto),
  hompyEliminarEvento: (db, data, contexto) => Hompy.eliminarEvento(db, data, contexto),
  hompyGuardarSalida: (db, data, contexto) => Hompy.guardarSalida(db, data, contexto),
  hompyReabrirSalida: (db, data, contexto) => Hompy.reabrirSalida(db, data, contexto),
  hompyPdfSalida: (db, data, contexto) => Hompy.pdfSalida(db, data, contexto),
  hompyGuardarIdea: (db, data, contexto) => Hompy.guardarIdea(db, data, contexto),
  hompyMoverIdea: (db, data, contexto) => Hompy.moverIdea(db, data, contexto),
  hompyVotarIdea: (db, data, contexto) => Hompy.votarIdea(db, data, contexto),
  hompyEliminarIdea: (db, data, contexto) => Hompy.eliminarIdea(db, data, contexto),
  hompyAgendarGrabacion: (db, data, contexto) => Hompy.agendarGrabacion(db, data, contexto),
  hompyGuardarMarca: (db, data, contexto) => Hompy.guardarMarca(db, data, contexto),
  hompyEliminarMarca: (db, data, contexto) => Hompy.eliminarMarca(db, data, contexto),
  hompyGuardarColaboracion: (db, data, contexto) => Hompy.guardarColaboracion(db, data, contexto),
  hompyEliminarColaboracion: (db, data, contexto) => Hompy.eliminarColaboracion(db, data, contexto),
  hompyReporteMensual: (db, data, contexto) => Hompy.reporteMensual(db, data, contexto),
  hompyPdfMensual: (db, data, contexto) => Hompy.pdfMensual(db, data, contexto),
  hompyMarcarReembolso: (db, data, contexto) => Hompy.marcarReembolso(db, data, contexto),
  hompyGuardarPreparacion: (db, data, contexto) => Hompy.guardarPreparacion(db, data, contexto),
  hompyRegistrarTraje: (db, data, contexto) => Hompy.registrarTraje(db, data, contexto),
  // Asistente SIGSO (2026-11-11): la conversación va por POST /v1/asistente (en vivo,
  // ver app.js); aquí solo el estado, los adjuntos y el consumo del mes.
  asistenteEstado: (db, data, contexto) => require('../logica/asistente').estado(db, data, contexto),
  asistenteAdjuntar: (db, data, contexto) => require('../logica/asistente').adjuntar(db, data, contexto),
  asistenteUso: (db, data, contexto) => require('../logica/asistente').uso(db, data, contexto),
  obtenerPreferencias: (db, data, contexto) => Preferencias.obtener(db, data, contexto),
  guardarFijados: (db, data, contexto) => Preferencias.guardarFijados(db, data, contexto),
  // Importar las planillas del Drive (solo ADM): el navegador lee el .xlsx y
  // manda hoja por hoja; `simular` primero.
  importarHojaCI: (db, data, contexto) => ControlInternoImportar.importarHoja(db, data, contexto),
  // Antes de importar: borra lo que vino de planillas (lo ingresado a mano se conserva).
  prepararImportacionCI: (db, data, contexto) => ControlInternoImportar.prepararImportacion(db, data, contexto),
  marcarNoConformePrestacionSgc: (db, data, contexto) => Prestaciones.marcarNoConforme(db, data, contexto),
  abrirNcPrestacionSgc: (db, data, contexto) => Prestaciones.abrirNoConformidad(db, data, contexto),
  anularPrestacionSgc: (db, data, contexto) => Prestaciones.anular(db, data, contexto),

  // Panel de datos crudo, exclusivo de la cuenta super_admin (ver la
  // cabecera de superAdminPanel.js). Cada accion revalida el gate adentro
  // de la propia funcion -- el mapa de aqui abajo no es la unica linea de
  // defensa.
  superAdminListarTablas: (db, data, contexto) => SuperAdminPanel.listarTablas(db, data, contexto),
  superAdminListarFilas: (db, data, contexto) => SuperAdminPanel.listarFilasTabla(db, data, contexto),
  superAdminAgregarFila: (db, data, contexto) => SuperAdminPanel.agregarFilaTabla(db, data, contexto),
  superAdminActualizarFila: (db, data, contexto) => SuperAdminPanel.actualizarFilaTabla(db, data, contexto),
  superAdminEliminarFila: (db, data, contexto) => SuperAdminPanel.eliminarFilaTabla(db, data, contexto),

  // Directorio de Personas (Fase 1, 2026-09-22): solo lectura. buscar =
  // para el futuro selector "asignar a alguien" (por RUT/nombre/cargo);
  // listar = volcado ADM. Ninguna pantalla existente las llama todavía
  // (Fase 1 no cambia nada visible) -- se conectan aquí para poder
  // verificarlas y para las fases que vienen.
  buscarDirectorioPersonas: (db, data, contexto) => DirectorioPersonas.buscarPersonas(db, data, contexto),
  listarDirectorioPersonas: (db, data, contexto) => DirectorioPersonas.listar(db, data, contexto),
  // Fase 2 (2026-09-22): resolución masiva correo->{nombre,cargo,etiqueta},
  // la que usa la capa de visualización compartida (frontend/js/directorio.js).
  resolverDirectorioPersonas: (db, data, contexto) => DirectorioPersonas.resolverPersonas(db, data, contexto)
};

function responderResultado_(resultado) {
  if (resultado && resultado._validationError) {
    const body = { ok: false, error: 'validation', message: resultado.message, fields: resultado.fields };
    // Finanzas v2: errores que se distinguen (conflicto de versión, período cerrado...).
    if (resultado.codigo) body.codigo = resultado.codigo;
    if (resultado.actual !== undefined) body.actual = resultado.actual;
    return { status: 400, body };
  }
  if (resultado && resultado._forbidden) {
    const body = { ok: false, error: 'forbidden', message: resultado.message };
    if (resultado.codigo) body.codigo = resultado.codigo;
    if (resultado.boveda_cerrada) body.boveda_cerrada = true;
    if (resultado.requiere_codigo) body.requiere_codigo = true;
    return { status: 403, body };
  }
  return { status: 200, body: { ok: true, data: resultado } };
}

/**
 * Mismo criterio de normalizacion de rol que resolverContextoPortal_: una
 * cuenta SOLICITANTE a la que el Admin le dio "bandeja" se trata como DEV
 * (el rol mas restringido con escritura) en los checks del Backoffice, que
 * solo conocen ANA/DEV/ADM/GERENCIA. `rol_origen` conserva el rol real para
 * quien lo necesite (p.ej. mostrar el rol verdadero en el panel de cuentas).
 */
function resolverContextoPortal_(db, token) {
  const cuenta = Sesiones.resolverCuentaPorToken(db, token);
  if (!cuenta) return null;
  const emails = Portal.parsearListaPortal(cuenta.emails);
  const ocultos = ModulosOcultos.ocultosDe_(cuenta);
  const modulos = Portal.parsearListaPortal(cuenta.modulos).filter((m) => ocultos.indexOf(m) === -1);
  return {
    email: emails[0] || '',
    // Todos los correos de la cuenta: para reconocer «lo suyo» aunque haya
    // pedido o trabaje con su segundo correo (auditoría Codex 2026-10-08).
    emails: emails,
    rol: cuenta.rol === 'SOLICITANTE' ? 'DEV' : cuenta.rol,
    rol_origen: cuenta.rol,
    modulos: modulos,
    modulos_ocultos: ocultos,
    via_portal: true,
    cuenta_id: cuenta.cuenta_id,
    empresa_id: cuenta.empresa_id,
    // organizacion_id: el límite entre clientes (multi-tenant, "Organización
    // invisible"). Hoy hay una sola organización, así que acotar por él no
    // cambia nada observable -- pero el Directorio de Personas (y cualquier
    // consulta org-scoped futura) ya lo tiene disponible desde el día uno,
    // resuelto fresco de la cuenta en cada request.
    organizacion_id: cuenta.organizacion_id || '',
    // super_admin: se resuelve fresco de CUENTAS_PORTAL en cada request,
    // igual que el resto de contexto -- nunca del token ni de algo mandado
    // por el cliente (ver la nota de seguridad arriba de esta función).
    super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1
  };
}

// async: la mayoria de las acciones son sincronas (SQLite es sincrono) y
// siguen resolviendo en el mismo tick; `await` sobre un valor no-Promise no
// cambia su comportamiento. Las que si envian correo de verdad ahora (ver
// notificaciones.js) devuelven una Promise, y este await es lo que permite
// que app.js espere el resultado real antes de responder.
async function ejecutarAccion(db, action, data, meta) {
  data = data || {};
  meta = meta || {};
  // Portal de clientes: el contratista tiene su PROPIA lista cerrada de acciones y
  // su propio token (cliente_token). Nada de lo de abajo (personal) le es alcanzable,
  // y un portal_token del personal no abre ninguna de estas.
  if (Object.prototype.hasOwnProperty.call(PortalClientes.ACCIONES_CLIENTE, action)) {
    return responderResultado_(await PortalClientes.ejecutarCliente(db, action, data, meta));
  }
  const fn = ACCIONES[action];
  if (!fn) {
    return { status: 404, body: { ok: false, error: 'Acción desconocida: ' + action } };
  }

  if (ACCIONES_PUBLICAS.has(action)) {
    return responderResultado_(await fn(db, data, meta));
  }

  const contexto = resolverContextoPortal_(db, data.portal_token);
  if (!contexto) {
    return { status: 403, body: { ok: false, error: 'forbidden', message: 'Sesión inválida o expirada. Ingresa de nuevo.' } };
  }
  // La IP (que fija Caddy) solo la usa hoy la bitácora de Finanzas.
  contexto.ip = meta.ip || '';
  // 23-12-2026: un módulo que se le quitó a la persona tampoco responde en el servidor.
  const quitado = ModulosOcultos.vetada_(action, contexto);
  if (quitado) return responderResultado_(quitado);
  // Finanzas v5.9: apartados por persona (SIGSO_FINANZAS_AREAS). Solo para quien ya está en la lista de la bóveda;
  // a los demás la acción les sigue respondiendo «no existe».
  if (action.indexOf('finanzas') === 0 && FinanzasBoveda.tieneAcceso(db, contexto)) {
    const vetada = FinanzasAreas.exigirArea_(action, contexto);
    if (vetada) return responderResultado_(vetada);
  }
  const resultado = await fn(db, data, contexto);
  // Finanzas, para quien no está en la lista: idéntico a una acción que no existe.
  if (resultado && resultado._noEncontrado) {
    return { status: 404, body: { ok: false, error: 'Acción desconocida: ' + action } };
  }
  return responderResultado_(resultado);
}

module.exports = { ejecutarAccion, ACCIONES, resolverContextoPortal_ };
