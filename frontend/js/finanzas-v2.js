/**
 * finanzas-v2.js — marco del módulo Finanzas (la bóveda). Etapa 1 del
 * 2026-10-06; navegación por tareas de la versión 2 del 2026-10-20 (FIN-31,
 * FIN-32, FIN-33, FIN-42; backend/logica/finanzasBoveda.js).
 *
 * Solo lo ven las cuentas de la lista fija del servidor (la sesión trae
 * `cuenta.finanzas === true`). Pantallas propias:
 *  - Registrar el autenticador (primera vez): contraseña de SIGSO → código
 *    QR / clave para Google Authenticator → primer código.
 *  - Bóveda cerrada: 6 dígitos del autenticador.
 *  - Seguridad y bitácora.
 *
 * Navegación (v2): seis áreas de trabajo (Trabajo diario, Clientes, Bancos,
 * Planificación, Informes, Cierre) y Configuración, cada una con sus
 * subvistas. Cada vista vive en su archivo (finanzas-*-v2.js) y recibe un
 * contexto común: api, pagina, cab, turno/vigente, ir, el catálogo único
 * (empresas, conceptos, clientes, capacidades…), `puede(capacidad)` y el
 * contexto de trabajo compartido (empresa, período, cuenta) que se recuerda
 * en la pestaña — nunca montos ni clientes en el navegador — y se borra al
 * cerrar la bóveda.
 *
 * Los botones que piden una capacidad llevan data-cap="…": si la persona no
 * la tiene, se ocultan (el servidor igual lo rechaza: ocultar no basta).
 */
(function () {
  'use strict';

  var U = UIv2;
  var LLAVE_TOKEN = 'sigso_fin_boveda';
  var LLAVE_EQUIPO = 'sigso_fin_equipo';
  var LLAVE_CONTEXTO = 'sigso_fin_contexto';
  var QR_SRC = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
  var QR_SRI = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k';
  var raiz_ = null, vista_ = 'planilla', turno_ = 0, reloj_ = null, ultimoUso_ = 0, inactividadMin_ = 15;
  var cat_ = null, catP_ = null, observador_ = null;

  // ---- Áreas y subvistas (FIN-31) ----------------------------------------------------------
  // v3 «banco primero» (21-10-2026): cinco áreas. El libro del banco es la tabla principal (como el Excel BANCOS);
  // el registro paralelo, la conciliación aparte, Pendientes y Planificación se retiraron (sus rutas llevan a su reemplazo).
  // v4 (22-10-2026): la planilla del banco al centro, como el Excel BANCOS, y los tres reportes que el equipo usa
  // (FLUJO, saldo por cliente y cobranza). Lo demás queda en «Más». El mes, el libro y los fondos se reemplazaron.
  // v6 (30-11-2026, aprobado por el dueño con el prototipo «Finanzas más simple»): seis áreas a la vista y nada
  // escondido en «Más». Cada área agrupa lo que va junto y muestra sus pantallas como pestañas arriba (y en la columna
  // de navegación). El mes elegido es uno solo para todas las pantallas (ver contexto(): MES_).
  // Una vista con { oculta: true } existe y se abre desde otra pantalla, pero no tiene pestaña propia.
  // Finanzas 7 · E2 «Ordenar» (09-12-2026, prototipo aprobado por el dueño): 5 áreas y 11 pantallas a la vista. Lo demás
  // no se pierde: es una subpantalla ({ de: '<pestaña>' }) que se abre desde la segunda fila de su pestaña. «Traer datos»
  // deja de ser un área: es el paso 1 de El mes. Aplicar pagos va con Por cobrar; Fondos y Deudas anteriores, con Clientes;
  // FLUJO, PDF y Descargar, con el Informe del mes; Nombres y reglas, con Catálogos; la Bitácora, con Seguridad.
  var AREAS = [
    { id: 'mes', texto: 'El mes', icono: 'calendario', vistas: [['elmes', 'Pasos del mes'], ['cargas', 'Traer datos', { de: 'elmes' }], ['cierre', 'Cerrar el mes']] },
    { id: 'banco', texto: 'Banco', icono: 'tabla', vistas: [['planilla', 'Planilla del banco']] },
    { id: 'clientes', texto: 'Cobranza', icono: 'equipo', vistas: [['cobros', 'Por cobrar'], ['cobranza', 'Aplicar pagos', { de: 'cobros' }],
      ['panorama', 'Clientes'], ['saldos', 'Fondos de clientes', { de: 'panorama' }], ['deudas', 'Deudas anteriores', { de: 'panorama' }], ['clientes', 'Ficha del cliente', { de: 'panorama', oculta: true }],
      ['sii', 'Cuadrar con el SII']] },
    { id: 'informes', texto: 'Informes', icono: 'dona', vistas: [['informe', 'Informe del mes'], ['flujo', 'FLUJO', { de: 'informe', oculta: true }], ['exportar', 'Descargar', { de: 'informe', oculta: true }],
      ['presupuesto', 'Presupuesto']] },
    { id: 'config', texto: 'Configuración', icono: 'ajustes', vistas: [['bancos', 'Cuentas del banco'], ['catalogos', 'Catálogos y reglas'], ['reglas', 'Nombres y reglas', { de: 'catalogos' }],
      ['inicio', 'Seguridad y bitácora'], ['bitacora', 'Bitácora', { de: 'inicio' }]] }
  ];
  var RETIRADAS = { mes: 'elmes', libro: 'planilla', registro: 'planilla', movimientos: 'planilla', conciliacion: 'planilla', pendientes: 'elmes', fondos: 'saldos',
    gastos: 'flujo', prestamos: 'flujo', proyectos: 'flujo', provisiones: 'flujo', proyeccion: 'flujo', migracion: 'cargas',
    // E4 (09-12-2026): el «Informe en PDF» largo se retiró; el PDF para gerencia sale del Informe del mes.
    tablero: 'informe' };
  // v5.9: el apartado (área del servidor) de cada pantalla; quien tiene SIGSO_FINANZAS_AREAS solo ve los suyos.
  var AREA_DE_VISTA = { elmes: 'PLANILLA', planilla: 'PLANILLA', cargas: 'PLANILLA', cierre: 'PLANILLA', informe: 'INFORMES', exportar: 'INFORMES',
    flujo: 'FLUJO', presupuesto: 'FLUJO', saldos: 'SALDOS', cobros: 'COBRANZA', panorama: 'COBRANZA', deudas: 'COBRANZA', sii: 'COBRANZA', clientes: 'COBRANZA', cobranza: 'COBRANZA',
    bancos: 'AJUSTES', catalogos: 'AJUSTES', reglas: 'AJUSTES' };
  function oculta(v) { return !!(v[2] && (v[2].oculta || v[2].de)); }
  /** E2: la pestaña a la que pertenece una pantalla (ella misma si es pestaña). */
  function padreDe(id) { for (var i = 0; i < AREAS.length; i++) for (var j = 0; j < AREAS[i].vistas.length; j++) { var v = AREAS[i].vistas[j]; if (v[0] === id) return (v[2] && v[2].de) || id; } return id; }
  /** E2: la segunda fila de una pestaña: ella y sus subpantallas a la vista (sin las que se abren solo desde otra, como la ficha). */
  function subDe(area, padre) { return area.vistas.filter(function (v) { return v[2] && v[2].de === padre && !v[2].oculta && permitida(v[0]); }); }
  function visiblesDe(a) { return a.vistas.filter(function (v) { return !oculta(v) && permitida(v[0]); }); }
  function permitida(v) { var a = AREA_DE_VISTA[v]; return !a || !cat_ || !cat_.areas || cat_.areas.indexOf(a) !== -1; }
  function primeraPermitida() { for (var i = 0; i < AREAS.length; i++) { var vs = visiblesDe(AREAS[i]); if (vs.length) return vs[0][0]; } return 'inicio'; }
  function vistaValida(v) { return permitida(v) && AREAS.some(function (a) { return a.vistas.some(function (x) { return x[0] === v; }); }); }
  function nombreVista(v) { for (var i = 0; i < AREAS.length; i++) for (var j = 0; j < AREAS[i].vistas.length; j++) if (AREAS[i].vistas[j][0] === v) return AREAS[i].vistas[j][1]; return ''; }
  /**
   * I08.2 · La navegación del módulo vive en la segunda columna de SIGSO (la misma
   * de los demás módulos): un bloque por área y sus pantallas. Arriba ya no se
   * repite el menú. Cada pantalla abre la misma implementación venga de donde venga.
   */
  function registrarArbol() {
    if (!window.SigsoNav) return;
    SigsoNav.registrar('finanzas', { nombre: 'Finanzas', submodulos: AREAS.map(function (a) {
      var vs = visiblesDe(a);
      return vs.length ? { id: a.id, nombre: a.texto, icono: a.icono, plano: vs.length === 1 ? true : undefined, items: vs.map(function (v) { return { id: v[0], nombre: v[1] }; }) } : null;
    }).filter(Boolean) });
  }
  registrarArbol();
  // La última pantalla válida (solo su nombre: nada sensible) para volver a ella al abrir la bóveda.
  var LLAVE_VISTA = 'sigso_fin_vista';
  var vistaPedida_ = '';
  function recordarVista(v) { try { sessionStorage.setItem(LLAVE_VISTA, v); } catch (e) { /* sin storage */ } }
  function vistaRecordada() { try { var v = sessionStorage.getItem(LLAVE_VISTA) || ''; return vistaValida(v) ? v : ''; } catch (e) { return ''; } }
  function publicar() {
    recordarVista(vista_);
    if (window.SigsoShell && SigsoShell.publicarItem) SigsoShell.publicarItem(padreDe(vista_));
  }
  function areaDe(vista) { for (var i = 0; i < AREAS.length; i++) for (var j = 0; j < AREAS[i].vistas.length; j++) if (AREAS[i].vistas[j][0] === vista) return AREAS[i]; return AREAS[0]; }
  var TITULOS_ = {
    inicio: ['Seguridad', 'Quién tiene acceso, las capas de protección y los últimos ingresos.'],
    mes: ['El mes, paso a paso', 'Qué toca ahora y qué falta para dejar listo el mes, con sus fechas.'],
    // I08.1: sin bajada repetida en la pantalla más usada (la explicación vive en el manual): las filas suben.
    registro: ['Registro diario', ''],
    elmes: ['El mes', 'Lo que falta para dejar listo el mes, en orden. Cada paso abre donde se hace.'],
    planilla: ['Planilla del banco', 'Se llena como el Excel BANCOS. El resumen, el FLUJO, los saldos por cliente y la cobranza salen solos.'],
    saldos: ['Fondos de clientes', 'Cuánto dinero de cada cliente hay en la cuenta para sus pagos, sus honorarios y lo que debe en facturas.'],
    cobros: ['Por cobrar', 'Las facturas, lo pagado según la planilla y lo que falta cobrar.'],
    panorama: ['Clientes', 'Todos los clientes: activos, sin movimiento y los que se fueron, con cuánto debe cada uno. Toca uno para ver su ficha.'],
    deudas: ['Deudas anteriores', 'Clientes de antes o que se fueron y quedaron debiendo, con su código para cobrarlas desde la planilla.'],
    sii: ['Cuadrar con el SII', 'Comprueba que las ventas de cada mes son exactamente las del Registro de Ventas del SII.'],
    informe: ['Informe del mes', 'El mes en una frase, sus 4 cifras, lo que hay que revisar, en qué se gastó, quién generó los ingresos y el presupuesto. O compara varios meses.'],
    flujo: ['FLUJO', 'Ingresos y egresos por plan de cuenta, mes a mes, como las hojas FLUJO de SIGECO.'],
    libro: ['Libro del banco', 'La planilla BANCOS dentro de SIGSO: se anota cada movimiento y, al subir la cartola, SIGSO lo comprueba con el banco.'],
    pendientes: ['Pendientes', 'Lo que falta resolver en todo Finanzas; cada fila abre dónde se resuelve.'],
    exportar: ['Descargar', 'Los datos en Excel o CSV con su corte y su estado, y el respaldo cifrado.'],
    bitacora: ['Bitácora', 'Todo lo que se hace en la bóveda, en orden y encadenado.'],
    bancos: ['Cuentas del banco', 'Saldos, cartolas cargadas y el dinero de clientes en cada cuenta.'],
    cargas: ['Traer datos', 'Todo lo que entra a Finanzas: los robots del BCI y del SII, y cualquier archivo (cartola, detalle del banco, ventas del SII, Excel BANCOS o SIGECO). SIGSO reconoce qué es.'],
    movimientos: ['Movimientos del banco', 'Revisa lo que el sistema propone; lo que corriges, lo aprende.'],
    conciliacion: ['Conciliación', 'Une lo registrado con lo que dice el banco, sin contar dos veces.'],
    clientes: ['Ficha del cliente', 'Ficha comercial, servicios, documentos, cobranza y fondos de cada cliente.'],
    fondos: ['Fondos de clientes', 'El dinero que los clientes mandan para sus obligaciones: por cliente y por gestión.'],
    cobranza: ['Aplicar pagos', 'Cada abono se aplica a sus facturas, total o parcial; también anular o marcar incobrable una factura.'],
    presupuesto: ['Presupuesto', 'Lo presupuestado y aprobado contra lo real, en la misma base.'],
    gastos: ['Gastos compartidos', 'Un pago repartido entre empresas del grupo, sin crear pesos.'],
    prestamos: ['Préstamos entre empresas', 'Desembolsos, devoluciones y saldo, contando cada préstamo una vez.'],
    proyectos: ['Proyectos', 'Inversión prevista y real, ingresos atribuidos y recuperación.'],
    provisiones: ['Provisiones', 'Vacaciones y años de servicio: se registran sin mover caja.'],
    proyeccion: ['Compromisos y proyección', 'Lo que viene: confirmado, recurrente y estimado, con sus supuestos.'],
    cierre: ['Cerrar el mes', 'Qué bloquea el cierre del mes elegido, el siguiente paso y sus versiones. Un mes cerrado queda fijo.'],
    catalogos: ['Catálogos', 'Empresas, conceptos, medios, canales, vendedores y parámetros, sin listas repetidas.'],
    reglas: ['Reglas aprendidas', 'Lo que el sistema aprendió de glosas, pagadores y nombres cortos, con su impacto.'],
    migracion: ['Planillas anteriores', 'Lo que se cargó de SIGECO y del Excel BANCOS, fila por fila y dónde quedó.']
  };
  var NOMBRES_ACCION = {
    ENTRAR: ['Abrió la bóveda', 'ok'], SALIR: ['Cerró la bóveda', 'neutro'], VER_BITACORA: ['Revisó la bitácora', 'info'],
    CODIGO_INCORRECTO: ['Código incorrecto', 'alerta'], AUTENTICADOR_PREPARADO: ['Generó la clave del autenticador', 'info'],
    AUTENTICADOR_ACTIVADO: ['Activó su autenticador', 'ok'], AUTENTICADOR_CLAVE_INCORRECTA: ['Contraseña incorrecta al registrar', 'alerta'],
    AUTENTICADOR_REINICIADO: ['Autenticador reiniciado en el servidor', 'alerta'],
    VER_TABLERO: ['Vio el resumen', 'info'], DESCARGAR_INFORME: ['Descargó el informe en PDF', 'alerta'],
    VER_MOVIMIENTOS: ['Vio los movimientos', 'info'], CUENTA_NUEVA: ['Agregó una cuenta bancaria', 'info'],
    IMPORTAR_CARTOLA: ['Subió una cartola', 'ok'], CUADRAR_CARTOLA: ['Cuadró un tramo con las cartolas del banco', 'ok'], CLASIFICAR: ['Clasificó movimientos', 'ok'], APRENDER_PLANILLA: ['Aprendió de la planilla SIGECO', 'ok'],
    VER_COBRANZA: ['Vio la cobranza', 'info'], VER_FICHA_CLIENTE: ['Vio la cobranza de un cliente', 'info'], VER_CLIENTE: ['Vio la ficha de un cliente', 'info'],
    IMPORTAR_VENTAS_SII: ['Subió ventas del SII', 'ok'], IMPORTAR_FACTURAS_PLANILLA: ['Trajo facturas de la planilla', 'ok'],
    FACTURA_ANULADA: ['Anuló una factura', 'alerta'], FACTURA_INCOBRABLE: ['Marcó una factura incobrable', 'alerta'], FACTURA_VIGENTE: ['Reactivó una factura', 'info'], FACTURA_EDITAR: ['Editó una factura', 'info'],
    VER_PRESUPUESTO: ['Vio el presupuesto', 'info'], GUARDAR_PRESUPUESTO: ['Guardó un borrador del presupuesto', 'ok'], APROBAR_PRESUPUESTO: ['Aprobó el presupuesto', 'ok'],
    VER_CIERRE: ['Vio el cierre', 'info'], CERRAR_MES: ['Cerró un mes', 'ok'], REABRIR_MES: ['Reabrió un mes', 'alerta'], CONSTANCIA_GASTO: ['Dejó una constancia en el informe', 'info'], CONSTANCIA_QUITAR: ['Quitó una constancia del informe', 'alerta'], CIERRE_A_REVISION: ['Envió un mes a revisión', 'info'],
    CIERRE_OBSERVADO: ['Devolvió un mes con observaciones', 'alerta'], CIERRE_OBSERVACION_RESUELTA: ['Resolvió una observación', 'ok'], CIERRE_EXCEPCION: ['Registró una excepción de cierre', 'alerta'],
    PARALELO_PLANILLA: ['Comparó con la planilla SIGECO', 'info'], RETIRO_PASO: ['Marcó un paso del retiro', 'info'],
    IMPORTAR_DETALLE: ['Subió el detalle del banco', 'ok'], GUARDAR_NOMBRES: ['Enseñó nombres del Excel BANCOS', 'ok'],
    APRENDER_EXCEL_BANCOS: ['Aprendió del Excel BANCOS', 'ok'], OPERACION_CONFIRMAR: ['Confirmó una operación', 'ok'], OPERACION_CORREGIR: ['Corrigió una operación', 'info'], OPERACION_ANULAR: ['Anuló una operación', 'alerta'],
    OPERACIONES_CONFIRMAR: ['Confirmó operaciones en lote', 'ok'], OPERACIONES_ANULAR: ['Anuló operaciones en lote', 'alerta'], OPERACIONES_DESCARTAR: ['Descartó borradores', 'info'], OPERACIONES_CAMBIAR: ['Cambió operaciones en lote', 'info'],
    PEGADO_PUBLICAR: ['Publicó filas pegadas', 'ok'], PLANTILLAS_GENERAR: ['Generó borradores desde plantillas', 'info'], VER_OPERACIONES: ['Vio el registro', 'info'],
    CONCILIAR: ['Concilió con el banco', 'ok'], DESCONCILIAR: ['Deshizo una conciliación', 'alerta'], VER_CONCILIACION: ['Vio la conciliación', 'info'],
    GESTION_NUEVA: ['Creó una gestión de fondos', 'ok'], GESTION_EDITAR: ['Editó una gestión de fondos', 'info'], GESTION_ASIGNAR: ['Asignó fondos a una gestión', 'ok'], GESTION_REMANENTE: ['Decidió un remanente', 'info'],
    APERTURA_PROPUESTA: ['Propuso un saldo inicial', 'info'], APERTURA_APROBADA: ['Aprobó un saldo inicial', 'ok'], APERTURA_ANULADA: ['Anuló un saldo inicial', 'alerta'], FONDOS_REASIGNAR: ['Reasignó fondos', 'info'],
    APLICAR_ABONO: ['Aplicó un abono a facturas', 'ok'], DESAPLICAR_ABONO: ['Desaplicó un abono', 'alerta'], APLICAR_SUGERIDAS: ['Aceptó aplicaciones sugeridas', 'ok'], RELACION_COBRO: ['Autorizó un cobro por terceros', 'alerta'],
    EXPORTAR_MOVIMIENTOS: ['Exportó movimientos', 'alerta'], EXPORTAR_OPERACIONES: ['Exportó operaciones', 'alerta'], EXPORTAR_CARTERA: ['Exportó la cartera', 'alerta'], EXPORTAR_FONDOS: ['Exportó fondos', 'alerta'],
    EXPORTAR_APLICACIONES: ['Exportó aplicaciones', 'alerta'], EXPORTAR_PRESUPUESTO: ['Exportó el presupuesto', 'alerta'], EXPORTAR_INFORME: ['Exportó el informe', 'alerta'],
    CARGA_LIBRO: ['Cargó una planilla anterior', 'info'], MIGRAR_HOJA: ['Publicó una hoja de la planilla', 'ok'], REGLA_EDITAR: ['Editó una regla', 'info'], REGLA_DESACTIVAR: ['Desactivó una regla', 'alerta'],
    PAGADOR_EDITAR: ['Editó un pagador', 'info'], ALIAS_EDITAR: ['Editó un nombre corto', 'info'], CATALOGO_NUEVO: ['Agregó a un catálogo', 'info'], CATALOGO_EDITAR: ['Editó un catálogo', 'info'],
    // E5 (09-12-2026): nombres para los códigos que la bitácora mostraba tal cual (H10).
    VER_INFORME: ['Vio el informe del mes', 'info'], VER_REGLAS: ['Vio las reglas', 'info'], VER_CIERRE_VERSION: ['Vio una versión del cierre', 'info'],
    VER_FONDOS: ['Vio los fondos de clientes', 'info'], VER_FONDOS_CLIENTE: ['Vio los fondos de un cliente', 'info'], VER_PLANIFICACION: ['Vio la planificación', 'info'],
    VER_PROYECCION: ['Vio la proyección', 'info'], VER_DETALLE_REPORTE: ['Vio el detalle de una cifra', 'info'], VER_MES: ['Vio los pasos del mes', 'info'],
    REGISTRO_ANOTAR: ['Anotó en la planilla', 'ok'], REGISTRO_CORREGIR: ['Corrigió una fila de la planilla', 'info'], REGISTRO_BORRAR: ['Borró una fila de la planilla', 'alerta'],
    HOJA_MOVER_MES: ['Movió una fila a otro mes', 'info'], HOJA_GRUPO: ['Agrupó filas de la planilla', 'info'], LIBRO_DESDE_BANCOS: ['Llevó el mes del Excel BANCOS', 'ok'],
    LIBRO_REAPLICAR: ['Volvió a aplicar las reglas', 'info'], IMPORTAR_DOC_BANCO: ['Subió un documento del banco', 'ok'], ACEPTAR_SUGERENCIAS_DOC: ['Aceptó sugerencias de un documento', 'ok'],
    CUENTA_DE_PASO: ['Configuró una cuenta de paso', 'info'], FACTURAS_SEGURAS: ['Marcó facturas seguras', 'ok'], COTEJO_SII: ['Cuadró con el SII', 'info'],
    CORREGIR_CON_SII: ['Corrigió con el SII', 'ok'], CLIENTE_FICHA: ['Editó la ficha de un cliente', 'info'], CLIENTE_SERVICIO: ['Editó un servicio de un cliente', 'info'],
    CLIENTE_PROYECTO: ['Editó un proyecto de un cliente', 'info'], DOCUMENTO_NUEVO: ['Agregó un documento', 'info'], DOCUMENTO_EDITAR: ['Editó un documento', 'info'],
    DOCUMENTO_ADJUNTO: ['Adjuntó un archivo', 'info'], DOCUMENTO_DESCARGAR: ['Descargó un adjunto', 'alerta'], RELACION_COBRO_FIN: ['Terminó un cobro por terceros', 'info'],
    DEUDA_ANTERIOR_NUEVA: ['Agregó una deuda anterior', 'info'], DEUDA_ANTERIOR_EDITAR: ['Editó una deuda anterior', 'info'], DEUDA_ANTERIOR_QUITAR: ['Quitó una deuda anterior', 'alerta'],
    DEUDA_ANTERIOR_CARGA: ['Cargó deudas anteriores', 'ok'], OPERACION_DUPLICAR: ['Duplicó una operación', 'info'], REGLA_CREAR: ['Creó una regla', 'info'],
    PRESTAMISTA: ['Editó un prestamista', 'info'], PRESTAMISTA_BORRAR: ['Quitó un prestamista', 'alerta'], PROYECTO_FINANZAS: ['Editó un proyecto', 'info'], PROYECTO_META: ['Fijó la meta de un proyecto', 'info'],
    PRESTAMO: ['Registró un préstamo', 'info'], GASTO_COMPARTIDO: ['Registró un gasto compartido', 'info'], PROVISION: ['Registró una provisión', 'info'], COMPROMISO: ['Registró un compromiso', 'info'],
    RESPALDO_DESCARGA: ['Descargó el respaldo completo', 'alerta'], RESPALDO_SEMANAL: ['Respaldo semanal enviado', 'ok'], ROBOT_BCI: ['Pidió cartolas al robot del BCI', 'info'],
    ROBOT_SII: ['Pidió ventas al robot del SII', 'info'], DESCARTAR_TRAIDO: ['Descartó un archivo traído', 'alerta'],
    // Códigos de versiones anteriores que pueden seguir en el historial.
    GESTION_DESDE_PLANILLA: ['Creó una gestión desde la planilla', 'info'], CONCILIAR_REMANENTE: ['Concilió un remanente', 'info'],
    FONDOS_REASIGNAR_ANULAR: ['Anuló una reasignación de fondos', 'alerta'], APERTURAS_LOTE: ['Propuso saldos iniciales en lote', 'info'],
    APERTURA_CORREGIR: ['Corrigió un saldo inicial', 'info'], REMANENTE_HONORARIO: ['Pasó un remanente a honorario', 'info'],
    GASTO_COMPARTIDO_VINCULAR: ['Vinculó un gasto compartido', 'info'], PRESTAMO_VINCULAR: ['Vinculó un préstamo', 'info']
  };

  function txt(v) { return U.esc(String(v == null ? '' : v)); }
  function token() { try { return sessionStorage.getItem(LLAVE_TOKEN) || ''; } catch (e) { return ''; } }
  function guardarToken(t) { try { if (t) sessionStorage.setItem(LLAVE_TOKEN, t); else sessionStorage.removeItem(LLAVE_TOKEN); } catch (e) { /* sin storage */ } }
  function equipo() {
    try {
      var e = localStorage.getItem(LLAVE_EQUIPO);
      if (!e) { e = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^\w-]/g, ''); localStorage.setItem(LLAVE_EQUIPO, e); }
      return e;
    } catch (err) { return 'sin-almacenamiento'; }
  }
  // Contexto de trabajo compartido entre vistas (FIN-09/33): solo empresa, período, cuenta y filtros. Sin montos.
  // v6: UN mes para todas las pantallas. Cada pantalla guardaba su mes con su propio nombre (la planilla, el informe,
  // el tablero, las fichas, el cierre…) y al cambiar de pantalla el mes «saltaba». Ahora, cambiar el mes en cualquiera
  // lo cambia en todas: se guarda como «mes» y se copia a los nombres de cada pantalla.
  var MES_ = ['mes', 'periodo_hoja', 'periodo_libro', 'informe_mes', 'periodo_informe', 'periodo'];
  function contexto(cambios) {
    var c = {};
    try { c = JSON.parse(sessionStorage.getItem(LLAVE_CONTEXTO) || '{}') || {}; } catch (e) { c = {}; }
    if (cambios) {
      var mes = MES_.map(function (k) { return cambios[k]; }).filter(function (v) { return /^\d{4}-\d{2}$/.test(String(v || '')); })[0];
      if (mes && mes !== c.mes) { cambios = Object.assign({}, cambios); MES_.forEach(function (k) { cambios[k] = mes; }); }
      Object.keys(cambios).forEach(function (k) { if (cambios[k] === undefined || cambios[k] === null || cambios[k] === '') delete c[k]; else c[k] = cambios[k]; });
      try { sessionStorage.setItem(LLAVE_CONTEXTO, JSON.stringify(c)); } catch (e) { /* sin storage */ }
    }
    return c;
  }
  function limpiarSesion() {
    guardarToken(''); cat_ = null; catP_ = null;
    try { sessionStorage.removeItem(LLAVE_CONTEXTO); } catch (e) { /* nada */ }
    var d = document.querySelector('.sx2-drawer'); if (d && d.parentNode) d.parentNode.removeChild(d);
    document.body.classList.remove('sx2-con-drawer');
  }
  function api(accion, datos) {
    var d = Object.assign({ equipo: equipo(), boveda_token: token() }, datos || {});
    return llamarApi(window.SIGSO_CONFIG.BACKOFFICE_URL, accion, d).then(function (r) {
      if (r && r.boveda_cerrada) { limpiarSesion(); detenerReloj(); pintarCerrada('La bóveda se cerró por seguridad. Ingresa tu código de nuevo.'); }
      else if (r && r.ok) ultimoUso_ = Date.now();
      return r;
    }).catch(function (e) {
      // I08: un corte de red llega del navegador en inglés («Failed to fetch»): se dice en palabras de la oficina.
      var m = (e && e.message) || '';
      // transporte: la respuesta no llegó (red o tiempo); el servidor pudo haber hecho la acción igual.
      return { ok: false, transporte: true, message: (!m || /fetch|network|load failed/i.test(m)) ? 'No hay conexión con el servidor. Revisa tu internet y vuelve a abrir la pantalla.' : m };
    });
  }
  /** Catálogo único (empresas, conceptos, clientes, capacidades…): una vez por sesión de bóveda. */
  function catalogo(forzar) {
    if (cat_ && !forzar) return Promise.resolve(cat_);
    if (catP_ && !forzar) return catP_;
    catP_ = api('finanzasCatalogo').then(function (r) { catP_ = null; if (r && r.ok) { cat_ = r.data; aplicarCapacidades(raiz_); if (cat_.areas && cat_.areas.length < Object.keys(cat_.areas_nombres || {}).length) { registrarArbol(); if (!permitida(vista_)) { vista_ = primeraPermitida(); abrir(); } } } return cat_; });
    return catP_;
  }
  function puede(cap) { return !!(cat_ && (cat_.capacidades || []).indexOf(cap) !== -1); }
  /** Oculta lo que la persona no puede hacer (data-cap). El servidor lo rechaza igual. */
  function aplicarCapacidades(el) {
    if (!el || !cat_) return;
    Array.prototype.forEach.call(el.querySelectorAll('[data-cap]'), function (n) {
      var ok = String(n.getAttribute('data-cap')).split('|').some(function (c) { return puede(c); });
      if (!ok) { n.hidden = true; n.setAttribute('aria-hidden', 'true'); }
    });
  }
  function fechaHora(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  }
  /**
   * E3 · H14 (09-12-2026): al cambiar de pantalla, la anterior quedaba 1–2 s a la vista sin aviso. Ahora se atenúa y
   * aparece una barra fina arriba hasta que la nueva se pinta (o 4 s, por si una pantalla se repinta por partes).
   */
  var cargandoMo_ = null, cargandoT_ = 0;
  function avisoCargando_() {
    if (!raiz_ || !raiz_.firstChild) return;
    avisoListo_();
    // La misma pantalla otra vez (se repinta sola por partes): sin aviso.
    if (raiz_.getAttribute('data-fin-vista') === vista_) return;
    raiz_.setAttribute('data-fin-vista', vista_);
    raiz_.classList.add('fin7-cargando'); raiz_.setAttribute('aria-busy', 'true');
    if (window.MutationObserver) { cargandoMo_ = new MutationObserver(avisoListo_); cargandoMo_.observe(raiz_, { childList: true }); }
    cargandoT_ = setTimeout(avisoListo_, 4000);
  }
  function avisoListo_() {
    if (cargandoMo_) { cargandoMo_.disconnect(); cargandoMo_ = null; }
    clearTimeout(cargandoT_);
    if (raiz_) { raiz_.classList.remove('fin7-cargando'); raiz_.removeAttribute('aria-busy'); }
  }
  function pagina(html) {
    if (!raiz_) return;
    raiz_.innerHTML = '<div class="sx2 sx2-pagina fin2">' + html + '</div>';
    aplicarCapacidades(raiz_);
  }
  function cab(titulo, sub, acciones, migas) {
    var volver = contexto().volver_a;
    var enlaceVolver = volver && volver !== vista_ && vistaValida(volver) ? '<button type="button" class="sx2-enlace fin2-volver js-fin-volver" data-v="' + txt(volver) + '">← Volver a ' + txt(nombreVista(volver)) + '</button>' : '';
    return '<header class="sx2-cabecera sx2-entra"><div class="sx2-cabecera__txt"><span class="sx2-cabecera__migas">Finanzas' + (migas ? ' › ' + txt(migas) : '') + '</span>' + enlaceVolver + '<h1>' + txt(titulo) + '</h1>' +
      (sub ? '<p>' + txt(sub) + '</p>' : '') + '</div><div class="sx2-cabecera__acciones">' + (acciones || '') + '</div></header>';
  }
  function aviso(msg, tipo) {
    // Componentes.aviso conoce exito | error | info: «alerta» se muestra como info.
    if (window.Componentes && Componentes.aviso) { Componentes.aviso({ texto: msg, tipo: tipo === 'exito' || tipo === 'error' ? tipo : 'info' }); return; }
    var el = document.getElementById('fin2-toast');
    if (!el) { el = document.createElement('div'); el.id = 'fin2-toast'; el.className = 'fin2-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('fin2-toast--on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('fin2-toast--on'); }, 4500);
  }

  // --- Carga ---------------------------------------------------------------------------------
  function cargar() {
    raiz_ = document.getElementById('modulo-finanzas');
    if (!raiz_) return;
    enlazar();
    registrarArbol();
    var pedida = (window.SigsoShell && SigsoShell.tomarItemDeRuta) ? SigsoShell.tomarItemDeRuta() : '';
    if (vistaValida(pedida)) { vista_ = pedida; vistaPedida_ = pedida; }
    else if (!vistaPedida_ && vistaRecordada()) { vista_ = vistaRecordada(); vistaPedida_ = vista_; }
    var t = ++turno_;
    pagina(U.esqueleto('tarjetas', 3));
    api('finanzasEstado').then(function (r) {
      if (t !== turno_) return;
      if (!r || !r.ok) { pagina(U.card({ cuerpo: U.vacio({ icono: 'candado', titulo: 'No se pudo abrir Finanzas', texto: (r && r.message) || 'Inténtalo de nuevo.' }) })); return; }
      var e = r.data;
      inactividadMin_ = e.inactividad_min || 15;
      if (!e.llave_configurada) return pintarSinLlave();
      if (!e.autenticador_activo) return pintarRegistro();
      if (!e.sesion_activa) { limpiarSesion(); return pintarCerrada(''); }
      abrir();
    });
  }
  function refrescar() { if (token()) abrir(); else cargar(); }

  function pintarSinLlave() {
    pagina(cab('Bóveda en preparación') + U.card({ cuerpo: U.vacio({ icono: 'llave', titulo: 'Falta la llave de la bóveda en el servidor',
      texto: 'Los datos de Finanzas se guardan cifrados con una llave que solo existe en el servidor. Cuando se configure, aquí podrás registrar tu autenticador.' }) }));
  }

  // --- Candado (6 dígitos) --------------------------------------------------------------------
  function casillas(id) {
    var h = '<div class="fin2-digitos" id="' + id + '" role="group" aria-label="Código de 6 dígitos">';
    for (var i = 0; i < 6; i++) h += '<input class="fin2-digito" inputmode="numeric" autocomplete="one-time-code" aria-label="Dígito ' + (i + 1) + '" data-i="' + i + '">';
    return h + '</div>';
  }
  function leerCasillas(id) { return Array.prototype.map.call(document.querySelectorAll('#' + id + ' .fin2-digito'), function (i) { return i.value; }).join(''); }
  function limpiarCasillas(id) { var c = document.querySelectorAll('#' + id + ' .fin2-digito'); Array.prototype.forEach.call(c, function (i) { i.value = ''; }); if (c[0]) c[0].focus(); }

  function pintarCerrada(aviso_) {
    // I12.4: antes de ocultar todo, cada módulo rescata lo no guardado (en memoria) y olvida las cifras cargadas.
    try { document.dispatchEvent(new CustomEvent('sigso-fin-cerrada')); } catch (e) { /* sin eventos */ }
    cat_ = null; catP_ = null;
    pagina(
      '<div class="fin2-candado">' +
        '<div class="fin2-candado__aura" aria-hidden="true"></div>' +
        '<div class="fin2-candado__caja sx2-entra">' +
          '<span class="fin2-candado__ico">' + U.ico('candado', 30) + '</span>' +
          '<h1>Bóveda de Finanzas</h1>' +
          '<p class="fin2-candado__txt">Escribe el código de 6 dígitos que muestra Google Authenticator en tu teléfono.</p>' +
          (aviso_ ? '<p class="fin2-aviso">' + txt(aviso_) + '</p>' : '') +
          '<form class="js-fin-entrar">' + casillas('fin-cod') +
            '<p class="fin2-error" id="fin-err" role="alert"></p>' +
            U.boton({ texto: 'Abrir bóveda', icono: 'llave', variante: 'primario', tipo: 'submit', clase: 'fin2-ancho' }) +
          '</form>' +
          '<p class="fin2-pie">' + U.ico('escudo', 14) + ' Solo las personas autorizadas tienen acceso. Cada ingreso queda registrado.</p>' +
        '</div>' +
      '</div>');
    setTimeout(function () { var p = document.querySelector('#fin-cod .fin2-digito'); if (p) p.focus(); }, 60);
  }

  // --- Registro del autenticador -----------------------------------------------------------
  function pintarRegistro() {
    pagina(cab('Activa tu acceso a la bóveda', 'Una sola vez. Necesitas tu teléfono con Google Authenticator instalado.') +
      '<ol class="fin2-pasos">' +
        '<li class="fin2-paso fin2-paso--activo"><span>1</span>Confirma tu contraseña</li>' +
        '<li class="fin2-paso"><span>2</span>Escanea el código</li>' +
        '<li class="fin2-paso"><span>3</span>Escribe el primer código</li>' +
      '</ol>' +
      U.card({ clase: 'fin2-registro', cuerpo:
        '<form class="js-fin-clave fin2-form">' +
          '<label class="fin2-label" for="fin-pass">Tu contraseña de SIGSO</label>' +
          '<input id="fin-pass" type="password" class="fin2-input" autocomplete="current-password" required>' +
          '<p class="fin2-ayuda">Se pide de nuevo para que nadie con tu sesión abierta pueda registrar su propio teléfono.</p>' +
          '<p class="fin2-error" id="fin-err" role="alert"></p>' +
          U.boton({ texto: 'Continuar', icono: 'derecha', variante: 'primario', tipo: 'submit' }) +
        '</form>' }));
    setTimeout(function () { var p = document.getElementById('fin-pass'); if (p) p.focus(); }, 60);
  }
  function pintarQr(datos) {
    pagina(cab('Activa tu acceso a la bóveda', 'Una sola vez. Necesitas tu teléfono con Google Authenticator instalado.') +
      '<ol class="fin2-pasos">' +
        '<li class="fin2-paso fin2-paso--hecho"><span>✓</span>Confirma tu contraseña</li>' +
        '<li class="fin2-paso fin2-paso--activo"><span>2</span>Escanea el código</li>' +
        '<li class="fin2-paso fin2-paso--activo"><span>3</span>Escribe el primer código</li>' +
      '</ol>' +
      U.card({ clase: 'fin2-registro', cuerpo:
        '<div class="fin2-qr-fila">' +
          '<div class="fin2-qr" id="fin-qr" aria-label="Código QR para Google Authenticator">' + U.ico('candado', 28) + '</div>' +
          '<div class="fin2-qr-pasos">' +
            '<p><b>En Google Authenticator:</b> toca <b>+</b> → <b>Escanear un código QR</b> y apunta a este código.</p>' +
            '<p class="fin2-ayuda">¿No puedes escanear? Elige <b>Ingresar una clave de configuración</b>, nombre «SIGSO Finanzas», y escribe:</p>' +
            '<code class="fin2-clave">' + txt(datos.clave) + '</code>' +
            '<p class="fin2-ayuda">No compartas esta clave ni le saques captura: quien la tenga puede generar tus códigos.</p>' +
          '</div>' +
        '</div>' +
        '<form class="js-fin-activar fin2-form fin2-form--sep">' +
          '<label class="fin2-label">Código de 6 dígitos que muestra la app</label>' + casillas('fin-cod') +
          '<p class="fin2-error" id="fin-err" role="alert"></p>' +
          U.boton({ texto: 'Activar y abrir la bóveda', icono: 'check', variante: 'primario', tipo: 'submit' }) +
        '</form>' }));
    dibujarQr(datos.uri);
  }
  function cargarLibQr() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    return new Promise(function (ok, mal) {
      var s = document.createElement('script');
      s.src = QR_SRC; s.integrity = QR_SRI; s.crossOrigin = 'anonymous';
      s.onload = function () { window.qrcode ? ok(window.qrcode) : mal(); };
      s.onerror = mal;
      document.head.appendChild(s);
    });
  }
  function dibujarQr(uri) {
    cargarLibQr().then(function (qrcode) {
      var q = qrcode(0, 'M'); q.addData(uri); q.make();
      var el = document.getElementById('fin-qr');
      if (el) el.innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    }).catch(function () {
      var el = document.getElementById('fin-qr');
      if (el) el.innerHTML = '<p class="fin2-ayuda">No se pudo dibujar el código QR. Usa la clave de configuración de la derecha.</p>';
    });
  }

  // --- Bóveda abierta: enrutador de vistas ---------------------------------------------------
  var MODULOS = {
    planilla: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.ver; },
    informe: function () { return window.SigsoFinanzasInforme && SigsoFinanzasInforme.ver; },
    flujo: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.verFlujo; },
    saldos: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.verSaldos; },
    cobros: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.verFacturas; },
    panorama: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.verClientes; },
    deudas: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.verDeudas; },
    sii: function () { return window.SigsoFinanzasHoja && SigsoFinanzasHoja.verSii; },
    elmes: function () { return window.SigsoFinanzasMes && SigsoFinanzasMes.ver; },
    registro: function () { return window.SigsoFinanzasRegistro && SigsoFinanzasRegistro.ver; },
    exportar: function () { return window.SigsoFinanzasInformes && SigsoFinanzasInformes.verExportar; },
    bancos: function () { return window.SigsoFinanzasBancos && SigsoFinanzasBancos.verBancos; },
    cargas: function () { return window.SigsoFinanzasCargas && SigsoFinanzasCargas.ver; },
    movimientos: function () { return window.SigsoFinanzasBancos && SigsoFinanzasBancos.verMovimientos; },
    clientes: function () { return window.SigsoFinanzasClientes && SigsoFinanzasClientes.ver; },
    cobranza: function () { return window.SigsoFinanzasCobranza && SigsoFinanzasCobranza.ver; },
    presupuesto: function () { return window.SigsoFinanzasPresupuesto && SigsoFinanzasPresupuesto.ver; },
    cierre: function () { return window.SigsoFinanzasCierre && SigsoFinanzasCierre.ver; },
    catalogos: function () { return window.SigsoFinanzasConfig && SigsoFinanzasConfig.verCatalogos; },
    reglas: function () { return window.SigsoFinanzasConfig && SigsoFinanzasConfig.verReglas; },
    migracion: function () { return window.SigsoFinanzasCargas && SigsoFinanzasCargas.verMigracion; }
  };
  // El registro operativo (pagar una obligación que llega desde Control interno) es la única pantalla antigua que sigue
  // en uso: se descarga solo cuando se abre, con la misma versión que este archivo (para no tomar una vieja del caché).
  var DIFERIDAS = { registro: 'js/finanzas-registro-v2.js' };
  var cargando_ = {};
  function cargarDiferida(v) {
    if (cargando_[v]) return cargando_[v];
    var propio = document.querySelector('script[src*="js/finanzas-v2.js"]');
    var ver = propio && propio.src.indexOf('?') !== -1 ? propio.src.slice(propio.src.indexOf('?')) : '';
    cargando_[v] = new Promise(function (ok, mal) {
      var s = document.createElement('script');
      s.src = DIFERIDAS[v] + ver;
      s.onload = function () { ok(); };
      s.onerror = function () { delete cargando_[v]; mal(); };
      document.body.appendChild(s);
    });
    return cargando_[v];
  }
  function abrir() {
    ultimoUso_ = Date.now();
    iniciarReloj();
    catalogo();
    // I05.5: se llegó desde una obligación de Control interno → al Registro, con el pago precompletado.
    if (contexto().fuente_ci && vista_ !== 'registro') vista_ = 'registro';
    // v3: una pantalla retirada (enlace viejo o vista recordada) abre la que la reemplaza.
    else if (RETIRADAS[vista_]) vista_ = RETIRADAS[vista_];
    // v5.9: una pantalla fuera de los apartados de la persona abre la primera que sí puede ver.
    if (!permitida(vista_)) vista_ = primeraPermitida();
    if (vista_ === 'bitacora') return verBitacora();
    publicar();
    sincronizarPestanas();
    // v6: una pantalla que casi no se usa se descarga recién cuando se abre (no pesa en cada carga de SIGSO).
    if (DIFERIDAS[vista_] && !MODULOS[vista_]()) {
      var td = ++turno_, vd = vista_;
      pagina(cabAbierta(vd) + U.esqueleto('tabla', 8));
      cargarDiferida(vd).then(function () { if (td === turno_) abrir(); }, function () {
        if (td === turno_) pagina(cabAbierta(vd) + U.card({ cuerpo: U.vacio({ icono: 'alerta', titulo: 'No se pudo abrir esta pantalla', texto: 'Revisa tu conexión e inténtalo de nuevo.', accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>' }) }));
      });
      return;
    }
    var m = MODULOS[vista_] && MODULOS[vista_]();
    if (m) { avisoCargando_(); return m(ctxVista()); }
    vista_ = 'inicio';
    var t = ++turno_;
    pagina(cabAbierta('inicio') + U.esqueleto('kpis', 4));
    Promise.all([api('finanzasResumen'), catalogo()]).then(function (rs) {
      var r = rs[0];
      if (t !== turno_ || !r) return;
      if (!r.ok) { if (!r.boveda_cerrada) pagina(cabAbierta('inicio') + U.card({ cuerpo: U.vacio({ accion: '<button type="button" class="sx2-boton sx2-boton--secundario sx2-boton--sm js-fin-reintentar">Reintentar</button>', icono: 'alerta', titulo: 'No se pudo cargar', texto: r.message || '' }) })); return; }
      pintarResumen(r.data);
    });
  }
  // Lo que cada vista recibe para pintarse dentro de la bóveda.
  function ctxVista() {
    var t = ++turno_;
    return {
      // T32 (I13): una vista que ya no está a la vista no pinta (p. ej. una recarga lenta tras irse a otra pantalla).
      api: api, pagina: function (html) { if (t === turno_) pagina(html); }, cab: cabAbierta, raiz: function () { return raiz_; },
      turno: function () { return t; }, vigente: function (n) { return n === turno_; },
      ir: function (v, cambios) { if (cambios) contexto(cambios); vista_ = v; abrir(); },
      credenciales: function () { return { boveda_token: token(), equipo: equipo() }; },
      catalogo: catalogo, puede: puede, contexto: contexto, aviso: aviso, aplicarCapacidades: function (el) { aplicarCapacidades(el || raiz_); },
      // v6: las pantallas de un área se cambian con las pestañas de la cabecera (no repiten su propio selector).
      pestanas: true, vista: function () { return vista_; }
    };
  }
  // Compatibilidad: las vistas anteriores llamaban cab('Bancos'), cab('Tablero'), etc.
  var COMPAT_ = { 'El mes': 'planilla', Tablero: 'informe', Bancos: 'bancos', Movimientos: 'movimientos', Cobranza: 'cobranza', Presupuesto: 'presupuesto', Cierre: 'cierre', Resumen: 'inicio', 'Bitácora': 'bitacora' };
  function cabAbierta(seccion, extra) {
    var id = COMPAT_[seccion] || seccion;
    var tt = TITULOS_[id] || TITULOS_.inicio;
    var area = areaDe(vista_);
    // I08.2: sin menú arriba (vive en la columna izquierda). La bóveda abierta (tiempo y cierre seguro) va junto a las acciones.
    var boveda = '<span class="fin2-boveda" role="group" aria-label="Bóveda abierta"><span class="fin2-abierta" title="La bóveda se cierra sola si no la usas">' + U.ico('reloj', 14) + '<span id="fin-reloj">' + inactividadMin_ + ':00</span></span>' +
      U.boton({ soloIcono: true, icono: 'candado', sm: true, variante: 'fantasma', clase: 'js-fin-salir', titulo: 'Cerrar la bóveda' }) + '</span>';
    // v6: un área con varias pantallas lleva su nombre como título y sus pantallas como pestañas.
    var vs = visiblesDe(area);
    if (vs.length > 1) return cab(area.texto, tt[1], (extra || '') + boveda, '') + pestanasHtml(area, vs);
    return cab(tt[0], tt[1], (extra || '') + boveda, area.texto === tt[0] ? '' : area.texto);
  }
  function pestanasHtml(area, vs) {
    var padre = padreDe(vista_);
    return '<nav class="fin6-pestanas sx2-entra" aria-label="' + txt(area.texto) + '"><div class="fin6-pestanas__riel" role="tablist">' + vs.map(function (v) {
      return '<button type="button" role="tab" class="fin6-pestana js-fin-pestana" data-v="' + txt(v[0]) + '" aria-selected="' + (v[0] === padre) + '">' + txt(v[1]) + '</button>';
    }).join('') + '</div></nav>' + subHtml(area, padre);
  }
  /** E2: si la pestaña tiene subpantallas, una fila de chips: la pestaña misma y cada subpantalla. */
  function subHtml(area, padre) {
    var subs = subDe(area, padre); if (!subs.length) return '';
    var nombre = ''; area.vistas.forEach(function (v) { if (v[0] === padre) nombre = v[1]; });
    return '<nav class="fin7-sub" aria-label="En ' + txt(nombre) + '">' + [[padre, nombre]].concat(subs).map(function (v) {
      return '<button type="button" class="sx2-chip fin7-sub__chip js-fin-pestana" data-v="' + txt(v[0]) + '" aria-current="' + (v[0] === vista_ ? 'page' : 'false') + '">' + txt(v[1]) + '</button>';
    }).join('') + '</nav>';
  }
  /** La cabecera queda puesta entre pestañas de la misma área: se marca la pestaña y la bajada de la que se abrió. */
  function sincronizarPestanas() {
    if (!raiz_) return;
    var p = raiz_.querySelector('.fin6-pestanas'); if (!p) return;
    var padre = padreDe(vista_);
    Array.prototype.forEach.call(p.querySelectorAll('.js-fin-pestana'), function (b) { b.setAttribute('aria-selected', String(b.dataset.v === padre)); });
    // La fila de subpantallas cambia con la pestaña: se rehace (es corta).
    var sub = raiz_.querySelector('.fin7-sub'), nueva = subHtml(areaDe(vista_), padre);
    if (sub) sub.outerHTML = nueva || ''; else if (nueva) p.insertAdjacentHTML('afterend', nueva);
    var bajada = raiz_.querySelector('.sx2-cabecera__txt > p'), tt = TITULOS_[vista_];
    if (bajada && tt) bajada.textContent = tt[1];
  }
  function capa(ok, titulo, texto) {
    return '<li class="fin2-capa' + (ok ? ' fin2-capa--ok' : ' fin2-capa--pend') + '"><span class="fin2-capa__ico">' + U.ico(ok ? 'check' : 'reloj', 14) + '</span>' +
      '<div><b>' + txt(titulo) + '</b><span>' + txt(texto) + '</span></div></li>';
  }
  function pintarResumen(d) {
    var activos = d.autenticadores_activos || 0, total = d.personas_con_acceso || 0;
    var ingresos = (d.ultimos_ingresos || []).map(function (i) {
      return '<li><span class="fin2-ing__quien">' + txt(i.nombre) + '</span><span class="fin2-ing__cuando">' + txt(fechaHora(i.ts)) + '</span></li>';
    }).join('');
    pagina(cabAbierta('inicio') +
      '<div class="fin2-hero sx2-entra">' +
        '<div><p class="fin2-hero__k">Hola, ' + txt(String(d.nombre || '').split(' ')[0]) + '</p>' +
        '<h2>La bóveda está cerrada para el resto de SIGSO.</h2>' +
        '<p>Aquí ves quién tiene acceso, cómo se protege y quién entró. El trabajo del mes está en <b>Trabajo diario</b>; las cifras, en <b>Informes</b>.</p></div>' +
        '<span class="fin2-hero__ico" aria-hidden="true">' + U.ico('escudo', 44) + '</span>' +
      '</div>' +
      '<div class="sx2-fila-kpis">' +
        U.kpi({ etiqueta: 'Personas con acceso', valor: total, icono: 'equipo', i: 0 }) +
        U.kpi({ etiqueta: 'Autenticadores activos', valor: activos + ' de ' + total, icono: 'llave', tono: activos < total ? 'alerta' : 'ok', i: 1 }) +
        U.kpi({ etiqueta: 'Bitácora', valor: d.cadena && d.cadena.ok ? 'Íntegra' : 'Alterada', icono: 'escudo', tono: d.cadena && d.cadena.ok ? 'ok' : 'critico', i: 2 }) +
        U.kpi({ etiqueta: 'Registros en la bitácora', valor: d.cadena ? d.cadena.filas : 0, icono: 'lista', i: 3 }) +
      '</div>' +
      '<div class="fin2-grid">' +
        U.card({ titulo: 'Capas de seguridad', icono: 'escudo', i: 1, cuerpo: '<ul class="fin2-capas">' +
          capa(true, 'Lista fija de personas', 'Vive en el servidor. Nadie puede darse acceso desde una pantalla.') +
          capa(true, 'Invisible para el resto', 'Quien no está en la lista no ve el módulo y el servidor responde «no existe».') +
          capa(true, 'Segundo factor', 'Código de Google Authenticator para abrir; un código no sirve dos veces.') +
          capa(true, 'Base propia y cifrada', 'Archivo aparte de SIGSO, cifrado con AES-256. Sin la llave del servidor no se lee.') +
          capa(true, 'Permisos por tarea', 'Consultar, registrar, conciliar, aplicar, cerrar o exportar se dan por separado.') +
          capa(true, 'Se cierra sola', inactividadMin_ + ' minutos sin uso, o al cerrar la pestaña.') +
          capa(activos >= total && total > 0, 'Todos con autenticador', activos >= total ? (total === 1 ? 'La única persona de la lista ya lo activó.' : 'Las ' + total + ' personas ya lo activaron.') : (total - activos === 1 ? 'Falta 1 persona por activar el suyo.' : 'Faltan ' + (total - activos) + ' personas por activar el suyo.')) +
        '</ul>' }) +
        U.card({ titulo: 'Últimos ingresos', icono: 'reloj', i: 2, accion: { texto: 'Ver bitácora', clase: 'js-fin-ir-bitacora' }, cuerpo:
          (ingresos ? '<ul class="fin2-ing">' + ingresos + '</ul>' : U.vacio({ icono: 'reloj', texto: 'Aún no hay ingresos.' })) }) +
        U.card({ titulo: 'Tu acceso', icono: 'llave', i: 3, cuerpo: '<ul class="fin2-capas">' + Object.keys((cat_ && cat_.capacidades_nombres) || {}).map(function (k) {
          return capa(puede(k), cat_.capacidades_nombres[k], puede(k) ? 'Permitido' : 'No incluido en tu acceso');
        }).join('') + '</ul>' +
          // v5.9: los apartados que ve esta persona (se ajustan en el servidor).
          (cat_ && cat_.areas_nombres ? '<h4 class="fin2-sub">Apartados que ves</h4><ul class="fin2-capas">' + Object.keys(cat_.areas_nombres).map(function (k) {
            var si = (cat_.areas || []).indexOf(k) !== -1; return capa(si, cat_.areas_nombres[k], si ? 'Lo ves' : 'No incluido en tu acceso');
          }).join('') + '</ul>' : '') }) +
      '</div>');
    if (U.animar) U.animar(raiz_);
  }

  // E5 (H10): las consultas («Vio…») siguen en la bitácora encadenada, pero la pantalla las oculta salvo que se pidan:
  // así lo importante (quién entró, qué cambió, qué se descargó) no queda tapado.
  var verConsultas_ = false;
  function esConsulta(f) { return /^VER_/.test(f.accion) && f.accion !== 'VER_BITACORA'; }
  // Un código sin nombre (nuevo o armado por partes) se muestra en palabras, nunca como VER_ALGO.
  function nombreAccion(c) {
    if (NOMBRES_ACCION[c]) return NOMBRES_ACCION[c];
    var p = String(c || '').toLowerCase().replace(/_+/g, ' ').trim();
    if (/^ver /.test(p)) return ['Consultó ' + p.slice(4), 'info'];
    return [p ? p.charAt(0).toUpperCase() + p.slice(1) : '—', 'neutro'];
  }
  function verBitacora(previa) {
    vista_ = 'bitacora';
    publicar();
    var t = ++turno_;
    pagina(cabAbierta('bitacora') + U.esqueleto('tabla', 8));
    // Mostrar u ocultar las consultas repinta lo ya traído: no vuelve a pedir la bitácora (ni deja otra línea en ella).
    (previa ? Promise.resolve(previa) : api('finanzasBitacora', { limite: 300 })).then(function (r) {
      if (t !== turno_ || !r || !r.ok) return;
      var c = r.data.cadena;
      var todas = r.data.filas, consultas = todas.filter(esConsulta).length;
      var filas = todas.filter(function (f) { return verConsultas_ || !esConsulta(f); }).map(function (f) {
        var a = nombreAccion(f.accion);
        return '<tr><td class="fin2-num">' + txt(fechaHora(f.ts)) + '</td><td>' + txt(f.nombre || '—') + '</td><td>' + U.badge(a[0], a[1]) +
          (f.detalle ? ' <span class="fin2-det">' + txt(f.detalle) + '</span>' : '') + '</td><td class="fin2-mono">' + txt(f.ip) + '</td><td class="fin2-mono" title="' + txt(f.equipo) + '">' + txt(String(f.equipo || '').slice(0, 8)) + '</td></tr>';
      }).join('');
      pagina(cabAbierta('bitacora') +
        '<div class="fin2-cadena ' + (c.ok ? 'fin2-cadena--ok' : 'fin2-cadena--mal') + ' sx2-entra">' + U.ico(c.ok ? 'escudo' : 'alerta', 18) +
          (c.ok ? '<span><b>Bitácora íntegra.</b> Las ' + c.filas + ' entradas están encadenadas: si alguien editara o borrara una, se notaría aquí.</span>'
                : '<span><b>Atención: la bitácora fue alterada</b> desde la entrada ' + c.rota_en + '. Avisa al administrador.</span>') + '</div>' +
        (consultas ? '<label class="fin2-check fin7-bit-filtro"><input type="checkbox" class="js-fin-bit-consultas"' + (verConsultas_ ? ' checked' : '') + '><span>Mostrar también las consultas (' + consultas + ' «Vio…» entre las últimas ' + todas.length + ' entradas)</span></label>' : '') +
        U.card({ sinRelleno: true, cuerpo: '<div class="fin2-tabla-envoltura"><table class="fin2-tabla"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>IP</th><th>Equipo</th></tr></thead><tbody>' +
          (filas || '<tr><td colspan="5">Sin registros.</td></tr>') + '</tbody></table></div>' }));
      var chk = document.querySelector('.js-fin-bit-consultas');
      if (chk) chk.addEventListener('change', function () { verConsultas_ = chk.checked; verBitacora(r); });
    });
  }

  // --- Reloj de inactividad -----------------------------------------------------------------
  // 09-12-2026: escribir, hacer clic o pegar también es usar la bóveda. Antes solo contaba lo que llegaba al servidor:
  // quien llenaba una fila o revisaba algo largo sin guardar perdía todo a los 15 minutos («se borró de un momento a otro»).
  // Con actividad real, cada 3 minutos se avisa al servidor («Sigo aquí», sin línea en la bitácora). Sin actividad
  // (la persona se fue) se cierra igual que antes, con aviso 2 minutos antes.
  var actividad_ = 0, renovando_ = false, avisoPronto_ = false;
  function marcarActividad() { if (token()) actividad_ = Date.now(); }
  ['keydown', 'input', 'pointerdown', 'paste', 'wheel'].forEach(function (ev) { document.addEventListener(ev, marcarActividad, { capture: true, passive: true }); });
  function renovarSiHayActividad() {
    if (renovando_ || !token() || actividad_ <= ultimoUso_ || Date.now() - ultimoUso_ < 3 * 60000) return;
    renovando_ = true;
    api('finanzasSigoAqui').then(function () { renovando_ = false; });
  }
  function iniciarReloj() {
    detenerReloj();
    reloj_ = setInterval(function () {
      renovarSiHayActividad();
      var resta = inactividadMin_ * 60000 - (Date.now() - ultimoUso_);
      var el = document.getElementById('fin-reloj');
      if (resta <= 0) { detenerReloj(); limpiarSesion(); pintarCerrada('La bóveda se cerró por inactividad.'); return; }
      if (resta <= 120000 && !avisoPronto_) { avisoPronto_ = true; aviso('La bóveda se cierra en 2 minutos por inactividad. Toca la pantalla para seguir; lo que no esté guardado se podrá recuperar al volver a entrar.', 'alerta'); }
      else if (resta > 120000) avisoPronto_ = false;
      if (el) {
        var m = Math.floor(resta / 60000), s = Math.floor((resta % 60000) / 1000);
        el.textContent = m + ':' + (s < 10 ? '0' : '') + s;
        el.parentNode.classList.toggle('fin2-abierta--pronto', resta < 120000);
      }
    }, 1000);
  }
  function detenerReloj() { if (reloj_) { clearInterval(reloj_); reloj_ = null; } }

  // --- Eventos ----------------------------------------------------------------------------------
  function error(msg) { var e = document.getElementById('fin-err'); if (e) e.textContent = msg || ''; }
  function ocupado(form, si) { var b = form.querySelector('button[type=submit]'); if (b) b.disabled = !!si; }

  function enlazar() {
    if (!raiz_ || raiz_.dataset.finEnlazado) return;
    raiz_.dataset.finEnlazado = '1';
    // Lo que se pinta por partes (paneles, listas) también respeta las capacidades.
    if (window.MutationObserver) { observador_ = new MutationObserver(function () { aplicarCapacidades(raiz_); }); observador_.observe(raiz_, { childList: true, subtree: true }); }
    raiz_.addEventListener('submit', function (ev) {
      var f = ev.target;
      if (f.classList.contains('js-fin-clave')) {
        ev.preventDefault(); ocupado(f, true); error('');
        api('finanzasPrepararAutenticador', { password: document.getElementById('fin-pass').value }).then(function (r) {
          ocupado(f, false);
          if (!r || !r.ok) return error((r && r.message) || 'No se pudo continuar.');
          pintarQr(r.data);
        });
      } else if (f.classList.contains('js-fin-activar') || f.classList.contains('js-fin-entrar')) {
        ev.preventDefault();
        var codigo = leerCasillas('fin-cod');
        if (codigo.length !== 6) return error('Escribe los 6 dígitos.');
        ocupado(f, true); error('');
        var activar = f.classList.contains('js-fin-activar');
        api(activar ? 'finanzasActivarAutenticador' : 'finanzasEntrar', { codigo: codigo }).then(function (r) {
          ocupado(f, false);
          if (!r || !r.ok) { error((r && r.message) || 'No se pudo abrir.'); limpiarCasillas('fin-cod'); var caja = document.querySelector('.fin2-digitos'); if (caja) { caja.classList.remove('fin2-sacude'); void caja.offsetWidth; caja.classList.add('fin2-sacude'); } return; }
          guardarToken(r.data.boveda_token);
          inactividadMin_ = r.data.inactividad_min || inactividadMin_;
          // I08.2: la pantalla pedida o la última válida; si no hay, la útil para la tarea (operación → Registro; consulta → Resumen).
          vista_ = vistaPedida_ || (r.data.solo_lectura ? 'informe' : 'registro');
          vistaPedida_ = '';
          var c = document.querySelector('.fin2-candado__caja');
          if (c) { c.classList.add('fin2-abre'); setTimeout(abrir, 420); } else abrir();
        });
      }
    });
    raiz_.addEventListener('input', function (ev) {
      var i = ev.target;
      if (!i.classList.contains('fin2-digito')) return;
      var v = i.value.replace(/\D/g, '');
      if (v.length > 1) { // pegó el código (o escribió rápido): se reparte desde esta casilla
        var todas = i.parentNode.querySelectorAll('.fin2-digito');
        var desde = v.length >= 6 ? 0 : Number(i.dataset.i) || 0;
        v.slice(0, 6 - desde).split('').forEach(function (d, k) { if (todas[desde + k]) todas[desde + k].value = d; });
        var ult = todas[Math.min(desde + v.length, 6) - 1]; if (ult) ult.focus();
      } else {
        i.value = v;
        if (v && i.nextElementSibling) i.nextElementSibling.focus();
      }
      if (leerCasillas(i.parentNode.id).length === 6) { var form = i.closest('form'); if (form && form.requestSubmit) form.requestSubmit(); }
    });
    raiz_.addEventListener('keydown', function (ev) {
      var i = ev.target;
      if (i.classList && i.classList.contains('fin2-digito') && ev.key === 'Backspace' && !i.value && i.previousElementSibling) i.previousElementSibling.focus();
      // Flechas en la barra de áreas y subvistas (tablist).
      if (i.classList && (i.classList.contains('js-fin-area') || i.classList.contains('js-fin-vista') || i.classList.contains('js-fin-pestana')) && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) {
        var hermanos = Array.prototype.slice.call(i.parentNode.querySelectorAll('button'));
        var k = hermanos.indexOf(i) + (ev.key === 'ArrowRight' ? 1 : -1);
        if (hermanos[k]) { ev.preventDefault(); hermanos[k].focus(); }
      }
    });
    raiz_.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('js-fin-salir')) {
        api('finanzasSalir').then(function () { limpiarSesion(); detenerReloj(); pintarCerrada('Cerraste la bóveda.'); });
      } else if (b.classList.contains('js-fin-reintentar')) {
        // I12.4: una carga que falló se reintenta en la misma pantalla y con el mismo contexto.
        if (vista_ === 'bitacora') verBitacora(); else abrir();
      } else if (b.classList.contains('js-fin-volver')) {
        // Vuelve al origen con su filtro (Pendientes recuerda la fila siguiente).
        contexto({ volver_a: '' }); vista_ = b.dataset.v; abrir();
      } else if (b.classList.contains('js-fin-pestana') && b.dataset.v) {
        // v6: pestañas del área. La cabecera se queda; cambia la pantalla de abajo.
        if (b.dataset.v === vista_) return;
        contexto({ volver_a: '' }); vista_ = b.dataset.v;
        if (vista_ === 'bitacora') { sincronizarPestanas(); verBitacora(); } else abrir();
      } else if (b.classList.contains('js-fin-ir-bitacora')) {
        verBitacora();
      } else if (b.classList.contains('js-fin-area') && b.dataset.id) {
        var area = AREAS.filter(function (a) { return a.id === b.dataset.id; })[0];
        if (area) { vista_ = area.vistas[0][0]; if (vista_ === 'cobranza' && window.SigsoFinanzasCobranza) SigsoFinanzasCobranza.reiniciar(); abrir(); }
      } else if (b.classList.contains('js-fin-vista') && b.dataset.id) {
        vista_ = b.dataset.id;
        if (vista_ === 'cobranza' && window.SigsoFinanzasCobranza) SigsoFinanzasCobranza.reiniciar();
        if (vista_ === 'bitacora') verBitacora(); else abrir();
      }
    });
  }

  function irAItem(id) {
    if (!vistaValida(id)) return false;
    contexto({ volver_a: '' });
    vista_ = id;
    if (vista_ === 'cobranza' && window.SigsoFinanzasCobranza) SigsoFinanzasCobranza.reiniciar();
    if (token()) { if (vista_ === 'bitacora') verBitacora(); else abrir(); }
    else { vistaPedida_ = id; cargar(); }
    return true;
  }
  window.SigsoFinanzas = { cargar: cargar, refrescar: refrescar, irAItem: irAItem, ir: function (v) { vista_ = v; abrir(); } };
})();
// Bóveda: con actividad en pantalla se renueva sola (finanzasSigoAqui) y avisa 2 min antes de cerrarse.
// E2 (09-12-2026): 5 áreas y 11 pantallas; las subpantallas van en la segunda fila de su pestaña.
