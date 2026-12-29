'use strict';

/**
 * schema.js — equivalente Node del Instalador de Apps Script (backend/setup):
 * declara las tablas y las crea si faltan, sin tocar las que ya existen.
 *
 * Mismos nombres de columna que COLUMNAS en backend/backoffice/Constantes.gs
 * -- se van agregando aqui a medida que se porta cada modulo de logica,
 * empezando por Catalogos.
 */

const crypto = require('node:crypto');
const { asegurarTabla_, asegurarColumnas_, leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('./sqliteRepo');

// Fase "Organización invisible" (documento "Arquitectura de Accesos",
// 2026-09-19, decisiones 1 y 4 del rediseño de accesos): el límite real
// entre distintos clientes que compren SIGSO. Este incremento SOLO prepara
// el terreno -- una tabla nueva + una columna nueva en CUENTAS_PORTAL/
// CAT_EMPRESAS, con UNA fila que agrupa todo lo que ya existe hoy. Cero
// cambio de comportamiento: nada filtra por esto todavía (esa parte,
// "enforcement real de organización", queda deliberadamente en pausa hasta
// que exista un cliente real -- decisión 1 del documento).
const ORGANIZACION_POR_DEFECTO_ID = 'org-homepymes-ays';

const COLUMNAS = {
  // 'organizacion_id' es nuevo (ver nota arriba) -- toda fila existente lo
  // recibe automáticamente vía asegurarOrganizacionPorDefecto_.
  CAT_EMPRESAS: ['empresa_id', 'nombre', 'logo', 'activo', 'organizacion_id'],
  ORGANIZACIONES: ['organizacion_id', 'nombre', 'activo', 'creado_en'],

  // Directorio de Personas (Fase 1, 2026-09-22): el registro CANÓNICO de
  // "quién es cada persona", pensado para vender SIGSO a otras empresas. Hoy
  // una persona no existe como entidad -- está implícita en ~40 columnas
  // `*_email` sueltas, y la misma persona aparece fragmentada en
  // CUENTAS_PORTAL (login), SGC_PERSONAS (una fila POR CARGO, con RUT) y
  // referencias por correo, sin un ID que las una. Esta tabla las unifica.
  //
  // Decisiones (pedido del dueño, 2026-09-21): el RUT es la LLAVE NATURAL de
  // identidad (único, no cambia, no se olvida como un correo); el correo pasa
  // a ser un atributo secundario (útil para login/notificaciones, no la
  // identidad). `organizacion_id` es el límite entre clientes (multi-tenant).
  //
  // FASE 1 A PROPÓSITO NO CAMBIA NADA VISIBLE: esta tabla se siembra sola al
  // arrancar (asegurarDirectorioPersonas_) desde CUENTAS_PORTAL + SGC_PERSONAS
  // y da un servicio de resolución (correo->persona) y búsqueda (por RUT/
  // nombre/cargo). El correo sigue siendo la llave de almacenamiento en las
  // ~40 FKs existentes -- reemplazarlas por persona_id es una fase POSTERIOR,
  // en pausa (misma disciplina que el enforcement multi-tenant).
  //
  //   persona_id      ID interno estable (la identidad real, nunca cambia).
  //                   Distinto del persona_id de SGC_PERSONAS (que es por cargo).
  //   emails          lista JSON: una persona puede tener varios correos.
  //   cargo_principal el cargo que se muestra por defecto (una persona puede
  //                   tener más de uno en SGC; acá va el principal, para pintar
  //                   "Nombre — Cargo").
  //   tiene_cuenta    true si tiene login en CUENTAS_PORTAL (vs. colaborador
  //                   externo que solo se asigna a trabajos, sin cuenta).
  //   origen          de qué fuente se sembró (CUENTAS_PORTAL / SGC_PERSONAS).
  DIRECTORIO_PERSONAS: [
    'persona_id', 'organizacion_id', 'nombre', 'rut', 'emails',
    'cargo_principal', 'empresa_id', 'tiene_cuenta', 'activa',
    'origen', 'creado_en', 'actualizado_en'
  ],
  CAT_PLATAFORMAS: ['plataforma_id', 'nombre', 'empresa_id', 'url_base', 'activo'],
  CAT_MODULOS: ['modulo_id', 'nombre', 'plataforma_id', 'modulo_padre_id', 'activo'],
  CAT_TIPOS: ['tipo_id', 'nombre', 'prioridad_default', 'activo', 'es_urgente'],
  CAT_AREAS: ['area_id', 'nombre', 'responsable_email', 'activo'],
  // Cartera de clientes, existe en SIGSO desde la v1.0. No migrada aún al
  // VPS (ver memoria: 284 filas reales pendientes) -- prestacionesSgc.js
  // (v11 Fase 8) es el primer módulo Node que la consume.
  CAT_CLIENTES: [
    'cliente_id', 'razon_social', 'rut', 'codigo_cliente', 'contacto',
    'correo', 'telefono', 'representante_legal', 'direccion',
    'estado', 'bloqueo', 'activo'
  ],
  CONFIG_NOTIFICACIONES: ['notif_id', 'evento', 'rol_destinatario', 'emails_extra', 'activo'],
  // v7.3 (Nivel 0, puerto Fase 3a): ultimo permiso de notificaciones del
  // navegador que cada persona reporto (granted/denied/default), para que
  // Administracion detecte "a quien nunca le llega la alerta en vivo
  // porque nunca acepto el permiso".
  NOTIF_PERMISOS_SO: ['email', 'permiso', 'actualizado_en'],
  // v3.3 (§2.4): cuentas e identidad de la plataforma (Portal.gs/
  // CuentasPortal.gs). hash_password nunca guarda la clave en claro --
  // ver backend/logica/passwordHash.js sobre el cambio de algoritmo.
  CUENTAS_PORTAL: [
    'cuenta_id', 'usuario', 'nombre', 'cargo',
    'hash_password', 'salt', 'emails', 'rol', 'modulos',
    'empresa_id', 'activo', 'debe_cambiar_password',
    'ultimo_acceso', 'creado_por',
    // organizacion_id: ver la nota "Organización invisible" arriba.
    'organizacion_id',
    // super_admin: bandera aparte de `rol` a propósito (2026-09-21, pedido
    // directo del dueño de la cuenta). NUNCA es un campo que crear/actualizar
    // acepten desde `data` (cuentasPortal.js arma `cambios`/el insert campo
    // por campo, nunca por spread) -- la única forma de encenderla es una
    // escritura directa a la fila, fuera de cualquier acción del API. Así,
    // ningún Admin (ni siquiera otro ADM) puede otorgársela a otra cuenta
    // por accidente ni a propósito vía la UI de gestión de cuentas.
    'super_admin',
    // modulos_ocultos (23-12-2026): módulos que se le quitaron a esta persona aunque
    // los tengan todos o se los dé su rol. Solo resta (ver logica/modulosOcultos.js).
    'modulos_ocultos'
  ],
  SESIONES_PORTAL: ['token', 'cuenta_id', 'expira', 'creada'],
  // Fase "Recuperar contraseña" (documento "Arquitectura de Accesos",
  // 2026-09-19, punto 3 del orden acordado): no existía ningún flujo de
  // "olvidé mi contraseña" en SIGSO -- solo reseteo manual por un Admin
  // (cuentasPortal.js). token_hash guarda el SHA-256 del token, nunca el
  // token en claro (ver backend/logica/recuperarPassword.js) -- una lectura
  // de esta tabla no alcanza para usar un enlace de recuperación ajeno.
  RESETS_PASSWORD: ['reset_id', 'cuenta_id', 'token_hash', 'creado_en', 'expira', 'usado'],
  // Foto de perfil (v6.4 originalmente en Apps Script/Sheets, portada a
  // Node+R2 2026-09-22 -- ver perfiles.js). Llave compuesta identidad_tipo+
  // identidad_clave (PORTAL: cuenta_id: GOOGLE: correo normalizado) porque
  // "quién soy" tiene dos poblaciones distintas, igual que en Perfiles.gs
  // (ver identidadDe_ en perfiles.js) -- no hay una sola columna id natural.
  // thumb_base64 viaja INLINE (igual que en Sheets: ~10-14k caracteres, cabe
  // holgado en una celda) para que pintar un avatar nunca dispare una
  // llamada aparte a R2 -- getMiPerfil/getFotosPerfil arman con thumb_mime
  // el mismo data URI ("data:<mime>;base64,...") que ya esperaba el
  // frontend en la era Sheets, directo al <img src>. original_clave/
  // original_mime son SOLO del archivo sin recortar en R2: existen nada
  // más para la validación por firma binaria y una futura revisión manual;
  // ninguna pantalla lo vuelve a pedir.
  PERFILES: [
    'perfil_id', 'identidad_tipo', 'identidad_clave',
    'thumb_base64', 'thumb_mime', 'original_clave', 'original_mime', 'actualizado_en'
  ],

  // Nucleo del helpdesk (backend/intake/Solicitudes.gs: crearSolicitud).
  SOLICITUDES: [
    'solicitud_id', 'empresa_id', 'empresa_nombre', 'plataforma', 'plataforma_nombre',
    'modulo', 'modulo_nombre', 'tipo', 'tipo_nombre',
    'solicitante_nombre', 'solicitante_cargo', 'solicitante_email',
    'es_cliente', 'empresa_cliente', 'cliente_mandante', 'cliente_obra',
    'contacto_cliente', 'correo_cliente', 'telefono_cliente', 'urgencia_cliente',
    'estado_derivado', 'prioridad_derivada', 'orden_atencion',
    'analista_asignado', 'desarrollador_asignado',
    'doc_estado', 'doc_reintentos', 'url_doc', 'url_pdf',
    'version_documento', 'url_pdf_historial',
    'dedup_hash', 'estimacion_total_horas', 'horas_reales',
    'observaciones_generales',
    'resumen_whatsapp', 'fecha_creacion', 'creado_por',
    'cc', 'rut_cliente', 'codigo_cliente', 'atencion_directa', 'proyecto_id',
    // Portal de clientes (2026-10-07): el pedido viene de un contratista. El
    // cliente queda ligado a su ficha (CAT_CLIENTES), no como texto libre.
    'cliente_id', 'origen', 'contacto_id',
    // D-005 (E1-3): identificador del intento de pedido desde el portal + huella del
    // contenido, para que un reintento con mala señal no cree un pedido duplicado.
    'intento_portal'
  ],
  SUBSOLICITUDES: [
    'subsolicitud_id', 'solicitud_id', 'numero_item', 'titulo', 'descripcion',
    'contexto', 'resultado_esperado',
    'impacto', 'prioridad', 'estado',
    'url_modulo', 'usuario_prueba', 'ref_credencial', 'centro_costos',
    'url_video', 'observaciones',
    'sla_objetivo_horas', 'estimacion_horas', 'horas_reales', 'fecha_creacion',
    'desarrollador_asignado', 'urls_adicionales',
    'tipo', 'tipo_nombre', 'modulo', 'modulo_nombre',
    'frecuencia', 'personas_afectadas', 'imagen_descripciones',
    'fecha_propuesta', 'fecha_comprometida', 'fecha_terminada', 'comprometida_por',
    'area', 'area_nombre',
    'atencion_resuelto_por', 'atencion_fecha_resolucion', 'atencion_detalle',
    // Solicitudes, etapa 2 (2026-10-05): el pedido va a un DEPARTAMENTO y a un
    // servicio de su catálogo (serviciosSolicitud.js). Vacíos = soporte de
    // plataformas (Desarrollo / TI), con su ruteo de siempre por área.
    'depto', 'depto_nombre', 'servicio_id', 'servicio_nombre',
    // Portal de clientes: el trabajador del contratista al que se refiere el ítem.
    'trabajador_id'
  ],
  HISTORIAL_ESTADOS: [
    'historial_id', 'solicitud_id', 'subsolicitud_id',
    'estado_anterior', 'estado_nuevo', 'usuario', 'comentario', 'timestamp'
  ],
  COUNTERS: ['empresa_id', 'anio', 'ultimo_numero'],
  CONFIG_SLA: ['prioridad', 'sla_horas'],
  LOG_NOTIFICACIONES: [
    'log_id', 'timestamp', 'solicitud_id', 'canal',
    'destinatario', 'evento', 'resultado', 'reintentos', 'asunto', 'cuerpo',
    // 2026-12-23: la visual propia de un correo, solo mientras espera un reintento (se vacía al salir).
    'html'
  ],
  // P7: dedup diario de alertas de patron (Dashboard.calcularAlertasPatron_)
  // -- distinta de LOG_NOTIFICACIONES porque el aviso no es "una solicitud",
  // es una marca operativa (contexto/ref), mismo criterio que el .gs.
  LOG_SISTEMA: ['log_id', 'timestamp', 'contexto', 'mensaje', 'ref'],
  // Backoffice de Solicitudes (actualizarPrioridad/comprometerFecha/derivarSolicitud).
  HISTORIAL_PRIORIDAD: [
    'historial_id', 'subsolicitud_id', 'solicitud_id',
    'prioridad_anterior', 'prioridad_nueva', 'justificacion', 'usuario', 'timestamp',
    // D-005 (revisión Tanda 2): el plazo vigente antes y después, para reportes históricos.
    'sla_anterior_horas', 'sla_nuevo_horas'
  ],
  HISTORIAL_COMPROMISO: [
    'historial_id', 'subsolicitud_id', 'solicitud_id',
    'fecha_anterior', 'fecha_nueva', 'motivo', 'usuario', 'timestamp'
  ],
  HISTORIAL_ASIGNACION: [
    'historial_id', 'subsolicitud_id', 'solicitud_id',
    'responsable_anterior', 'responsable_nuevo', 'motivo', 'usuario', 'timestamp',
    // D-005 (revisión Tanda 2): JSON { subsolicitud_id: responsable anterior } de los ítems que
    // cambiaron de manos (vacío = solo la cabecera). Filas antiguas sin él: toda la solicitud.
    'detalle_items'
  ],
  CONFIG_FERIADOS: ['fecha', 'nombre', 'anio'],
  ARCHIVOS: [
    'archivo_id', 'solicitud_id', 'subsolicitud_id',
    'nombre_original', 'url', 'tipo_mime', 'tamano_bytes', 'fecha_subida',
    // Portal de clientes (2026-10-07): 'equipo:<correo>' = lo entregó el equipo
    // (contrato, F30…); vacío = lo subió quien pidió.
    'subido_por'
  ],
  USUARIOS: [
    'usuario_id', 'nombre', 'email', 'empresa_id', 'rol',
    'activo', 'ultimo_acceso', 'creado_por'
  ],
  JEFATURAS: ['jefatura_id', 'jefe_email', 'subordinado_email', 'activo'],
  // E1.2 (16-12-2026): cada cambio de acceso hecho desde Administración ›
  // Personas y accesos (personasAccesos.js): quién, cuándo, qué módulo y de qué
  // nivel a cuál (0 No ve · 1 Ve · 2 Edita · 3 Administra).
  ACCESOS_HISTORIAL: ['historial_id', 'cuenta_id', 'persona_nombre', 'modulo', 'nivel_antes', 'nivel_despues', 'detalle', 'por_email', 'fecha'],
  COMENTARIOS: ['comentario_id', 'solicitud_id', 'subsolicitud_id', 'usuario', 'texto', 'es_interno', 'timestamp'],

  // Modulo Novedades (v6.5-v6.9). Mismas columnas que en
  // backend/backoffice/Constantes.gs. El area de una novedad es ETIQUETA, no
  // audiencia (ver Novedades.gs); la audiencia real vive en audiencia_tipo +
  // NOVEDADES_AUDIENCIA. El adjunto (archivo_id/nombre/mime) queda para
  // cuando exista almacenamiento de archivos (R2) -- por ahora no se acepta.
  NOVEDADES: [
    'novedad_id', 'tipo', 'titulo', 'resumen', 'cuerpo',
    'area_id', 'area_nombre', 'autor_email', 'autor_nombre',
    'requiere_acuse', 'fecha_vigencia',
    'archivo_id', 'archivo_nombre', 'archivo_mime',
    'estado', 'fecha_creacion', 'aprobador_email', 'aprobador_nombre',
    'fecha_aprobacion', 'motivo_devolucion',
    'audiencia_tipo', 'fecha_limite_acuse', 'fecha_publicacion', 'activa',
    // SIGSO v2 (Módulo 6B): enlace a la fuente oficial (obligatorio en Ley y Dictamen).
    'fuente_url'
  ],
  NOVEDADES_LECTURAS: ['lectura_id', 'novedad_id', 'usuario_email', 'leido_en'],
  NOVEDADES_HISTORIAL: ['historial_id', 'novedad_id', 'evento', 'autor_email', 'autor_nombre', 'comentario', 'timestamp'],
  NOVEDADES_AUDIENCIA: ['audiencia_id', 'novedad_id', 'destinatario_email'],

  // Notificaciones "vivas" (v7.1): espejo en pantalla de lo que ya se manda
  // por correo. Solo el lado de ENCOLADO se porta con Novedades (para no
  // romper su publicacion); el lado de lectura/marcar-leida es su propio
  // modulo, pendiente.
  NOTIFICACIONES_APP: [
    'notif_id', 'destinatario_email', 'tipo', 'titulo', 'mensaje',
    'modulo_id', 'texto_accion', 'leida', 'creada_en', 'expira_en'
  ],

  // Modulo Pausas activas (v6.0). Mismas columnas que en
  // backend/backoffice/Constantes.gs.
  PAUSAS_CONFIG: [
    'empresa_id', 'hora_habitual', 'dias_semana', 'duracion_min',
    'min_anticipacion', 'umbral_verde', 'umbral_amarillo', 'activo'
  ],
  PAUSAS_COORDINADORES: ['coord_id', 'empresa_id', 'nombre', 'email', 'tipo', 'activo'],
  PAUSAS_TRABAJADORES: [
    'trabajador_id', 'empresa_id', 'nombre', 'email', 'area', 'cargo',
    'activo', 'fecha_ingreso'
  ],
  PAUSAS_PROGRAMADAS: [
    'pausa_id', 'empresa_id', 'fecha', 'hora_programada', 'hora_inicio_real',
    'hora_fin', 'coordinador_email', 'estado', 'duracion_min', 'observaciones',
    'ultima_llamada_enviada', 'aviso_coordinador_enviado', 'evidencia_url',
    'escalada_admin_enviada',
    // SIGSO v2 (Módulo 5A): quién la inició -- la coordinación o, si no llegó,
    // una persona de la lista (iniciarPausaParticipante).
    'iniciada_por'
  ],
  PAUSAS_ASISTENCIA: [
    'registro_id', 'pausa_id', 'trabajador_id', 'email', 'fecha_hora_registro',
    'estado', 'motivo', 'comentario', 'confirmacion', 'origen', 'animo'
  ],
  PAUSAS_LOG: ['log_id', 'timestamp', 'pausa_id', 'usuario', 'accion', 'detalle'],

  // Modulo Actividades / Gestion Operacional (v7.0). Mismas columnas que en
  // backend/backoffice/Constantes.gs. Las columnas de proyecto (proyecto_id/
  // hito_id/depende_de/tarea_padre_id) y de SGC (sgc_origen_*) son aditivas:
  // una actividad suelta de "Mi trabajo" las deja vacias y se comporta igual.
  ACTIVIDADES: [
    'actividad_id', 'titulo', 'descripcion', 'origen', 'solicitud_id',
    'responsable_email', 'responsable_nombre', 'supervisor_email',
    'area_id', 'cliente_id', 'proyecto', 'prioridad', 'estado', 'tamano',
    'fecha_propuesta', 'fecha_compromiso', 'confirmada_en', 'requiere_validacion',
    'recurrencia', 'recurrencia_origen_id', 'fecha_inicio_plan', 'fecha_terminada',
    'confianza', 'avance_pct', 'bloqueo_motivo', 'bloqueo_responsable_email',
    'bloqueo_desde', 'ultima_actualizacion', 'reprogramaciones',
    'fecha_creacion', 'creado_por', 'activa',
    'proyecto_id', 'hito_id', 'depende_de',
    'sgc_origen_tipo', 'sgc_origen_id',
    'meta_cantidad', 'meta_unidad', 'colaboradores_emails', 'tarea_padre_id',
    // Control plan vs real (2026-09-28): el inicio real explícito. Si está vacío
    // se sigue derivando de la bitácora (primer día con trabajo registrado).
    // Plan = fecha_inicio_plan → fecha_compromiso; Real = fecha_inicio_real →
    // fecha_terminada.
    'fecha_inicio_real'
  ],
  ACTIVIDADES_BITACORA: [
    'bitacora_id', 'actividad_id', 'tipo', 'autor_email', 'autor_nombre',
    'nota', 'avance_pct', 'confianza', 'datos', 'timestamp'
  ],

  // Modulo Proyectos (v9.0+). Mismas columnas que en backend/backoffice/
  // Constantes.gs. Las TAREAS de un proyecto no son una entidad nueva -- son
  // ACTIVIDADES (ver proyecto_id/hito_id/depende_de/tarea_padre_id ahi
  // arriba); estas tablas son la capa contenedora + sala de trabajo encima.
  PROYECTOS: [
    'proyecto_id', 'codigo', 'nombre', 'descripcion', 'objetivo',
    'resultado_esperado', 'lider_email', 'area_id', 'cliente_id',
    'categoria', 'prioridad', 'estado',
    'fecha_inicio', 'fecha_objetivo', 'fecha_cierre_real',
    'salud_override', 'salud_override_motivo',
    'ultima_actualizacion', 'creado_por', 'fecha_creacion', 'activa',
    'solicitud_origen_id',
    // Fase H item 2 (Camino B, 2026-09-23, ver documentacion/SIGSO-Proyectos-
    // 2.0-auditoria-y-propuesta.md §13): dimension financiera, opcional --
    // un proyecto sin presupuesto simplemente no muestra la pestaña
    // Financiero con datos.
    'centro_costo', 'presupuesto_monto', 'presupuesto_moneda'
  ],
  // rol_proyecto: LIDER | INTEGRANTE | COLABORADOR | OBSERVADOR -- la
  // membresia es el gate FINO del modulo (mismo patron que JEFATURAS).
  PROYECTO_INTEGRANTES: [
    'integrante_id', 'proyecto_id', 'usuario_email', 'usuario_nombre',
    'rol_proyecto', 'responsabilidad', 'activo', 'agregado_por', 'fecha_creacion',
    'ultima_visita_sala'
  ],
  PROYECTO_HITOS: [
    'hito_id', 'proyecto_id', 'nombre', 'descripcion', 'fecha_objetivo',
    'estado', 'orden', 'fecha_creacion'
  ],
  // La sala: feed append-only tipado (ACTUALIZACION/COMENTARIO/DECISION/
  // REUNION/BLOQUEO/SOLICITUD_LIDER/CAMBIO_ESTADO).
  PROYECTO_EVENTOS: [
    'evento_id', 'proyecto_id', 'tipo', 'autor_email', 'autor_nombre',
    'titulo', 'cuerpo', 'ref_tipo', 'ref_id', 'menciones', 'timestamp'
  ],
  PROYECTO_ENTREGABLES: [
    'entregable_id', 'proyecto_id', 'hito_id', 'nombre', 'descripcion',
    'responsable_email', 'fecha_comprometida', 'estado', 'url_evidencia',
    'fecha_entrega_real', 'revisado_por', 'resultado_revision',
    'observaciones', 'fecha_creacion'
  ],
  // nivel se DERIVA de probabilidad x impacto (calcularNivelRiesgo_), nunca
  // se pide a mano.
  PROYECTO_RIESGOS: [
    'riesgo_id', 'proyecto_id', 'descripcion', 'probabilidad', 'impacto',
    'nivel', 'responsable_email', 'mitigacion', 'estado', 'fecha_creacion'
  ],
  // Fase H (Camino B, 2026-09-22, ver documentacion/SIGSO-Proyectos-2.0-
  // auditoria-y-propuesta.md §13): la curva S de avance FÍSICO -- un punto de
  // control manual por fecha (% proyectado vs % real, independiente del
  // detalle de tareas). Distinto de avance_esperado_pct/avance_pct (que se
  // DERIVAN de las tareas): esto es lo que un líder/gerente DECLARA a mano,
  // igual que la referencia ITO ("Avance Simple"). pct_real es opcional (una
  // fecha futura puede tener solo lo proyectado, sin lo real todavía).
  PROYECTO_CONTROL_AVANCE: [
    'control_id', 'proyecto_id', 'fecha', 'pct_proyectado', 'pct_real',
    'nota', 'registrado_por', 'fecha_creacion'
  ],
  // Fase H item 2 (Camino B, 2026-09-23): estados/hitos de pago -- la
  // dimension financiera que SIGSO nunca tuvo. estado: proyectado |
  // facturado | pagado. monto_real/fecha_real solo tienen sentido cuando
  // estado ya avanzo de "proyectado" (no se fuerza en el backend: un lider
  // puede registrar el monto real antes de marcar el estado).
  PROYECTO_ESTADOS_PAGO: [
    'estado_pago_id', 'proyecto_id', 'nombre', 'fecha_proyectada',
    'monto_proyectado', 'fecha_real', 'monto_real', 'estado', 'orden',
    'registrado_por', 'fecha_creacion',
    // Costos con respaldo (2026-09-28): el documento tributario del pago
    // (factura/boleta), su desglose y el archivo de respaldo del proyecto.
    // fecha_real = fecha de PAGO; fecha_documento = fecha de emisión.
    'proveedor', 'documento_numero', 'fecha_documento', 'monto_neto', 'monto_impuesto',
    'documento_id', 'nota'
  ],
  PROYECTO_PLANTILLAS: [
    'plantilla_id', 'nombre', 'descripcion', 'creado_por', 'fecha_creacion', 'activa'
  ],
  PROYECTO_PLANTILLA_HITOS: [
    'plantilla_hito_id', 'plantilla_id', 'nombre', 'descripcion', 'orden'
  ],
  // v13 Fase 4 (centro documental) -- pendiente de portar (bloqueado por R2,
  // igual criterio que subirArchivo de Solicitudes/adjuntos de Novedades).
  // Se declara la tabla ahora (no destructivo agregarla despues tampoco)
  // para que el esquema quede completo de una vez.
  PROYECTO_DOCUMENTOS: [
    'documento_id', 'proyecto_id', 'nombre', 'categoria', 'descripcion',
    'ref_tipo', 'ref_id',
    'version_vigente', 'archivo_id', 'archivo_nombre', 'archivo_mime', 'tamano_bytes',
    'creado_por', 'fecha_creacion', 'activo'
  ],
  PROYECTO_DOC_VERSIONES: [
    'version_id', 'documento_id', 'version', 'comentario',
    'archivo_id', 'archivo_nombre', 'archivo_mime', 'tamano_bytes',
    'subido_por', 'fecha', 'vigente'
  ],
  PROYECTO_REUNIONES: [
    'reunion_id', 'proyecto_id', 'titulo', 'fecha', 'participantes',
    'objetivo', 'minuta', 'creado_por', 'fecha_creacion'
  ],
  PROYECTO_REUNION_ACUERDOS: [
    'acuerdo_id', 'reunion_id', 'texto', 'ref_tipo', 'ref_id', 'orden'
  ],
  PROYECTO_DECISIONES: [
    'decision_id', 'proyecto_id', 'descripcion', 'contexto', 'impacto',
    'responsable_email', 'fecha_decision', 'creado_por', 'fecha_creacion', 'activo'
  ],

  // Modulo SGC ISO 9001 (v10.0+). El monstruo de la migracion: ~123 acciones
  // sobre 32 hojas, portado por fases (mismo orden que Calidad.gs/Code.gs).
  // Incremento 1 (Fase 1 + Fase 1b): repositorio documental controlado +
  // roles/accesos del SGC. Mismas columnas que backend/backoffice/Constantes.gs.
  SGC_DOCUMENTOS: [
    'documento_id', 'codigo', 'nombre', 'descripcion', 'tipo', 'area_id',
    'version_vigente', 'estado', 'visibilidad',
    'fecha_vigencia', 'proxima_revision',
    'elaborado_por', 'revisado_por', 'aprobado_por',
    'archivo_id', 'archivo_nombre', 'archivo_mime',
    'creado_por', 'fecha_creacion', 'activa',
    'requiere_acuse', 'fecha_limite_acuse',
    'clausulas_iso', 'emisor', 'clase_externa', 'enlaces',
    // SIGSO v2 (Módulo 8B): cuándo se registró la revisión y aprobación (7.5.2).
    'fecha_aprobacion',
    // 2026-09-29 (documentosVivosSgc.js): el documento escrito DENTRO de
    // SIGSO. contenido = versión vigente (JSON con secciones); borrador =
    // cambios aún no publicados; fuente = documento armado con datos del
    // módulo (FODA, riesgos...); enlace_drive = copia de trabajo mientras
    // el SGC se termina de mudar desde Google Drive.
    'contenido', 'contenido_borrador', 'contenido_fuente', 'enlace_drive'
  ],
  SGC_DOC_VERSIONES: [
    'version_id', 'documento_id', 'version', 'cambios',
    'archivo_id', 'archivo_nombre', 'archivo_mime',
    'subido_por', 'fecha', 'vigente',
    // Copia del texto de esa versión (trazabilidad ISO 7.5.3).
    'contenido'
  ],
  SGC_DOC_DESTINATARIOS: ['destinatario_id', 'documento_id', 'usuario_email'],
  // rol_sgc: ENCARGADO_SGC | DIRECCION | GERENCIA_ADM | JEFATURA_AREA |
  // ENC_ADMIN | OPERATIVO | AUDITOR_EXTERNO. Gate FINO del modulo, vive
  // DENTRO del SGC -- nunca toca los roles globales de SIGSO.
  SGC_ROLES: [
    'rol_id', 'usuario_email', 'rol_sgc', 'area_id',
    'vigencia_hasta', 'activo', 'fecha_creacion'
  ],
  SGC_DOC_ACUSES: ['acuse_id', 'documento_id', 'version', 'usuario_email', 'acusado_en'],

  // SGC Fase 2a/2b (PRO-02): la ficha del trabajador. NO se toca USUARIOS
  // (autenticacion, la usa todo SIGSO) -- vive en su propia hoja, enlazada
  // por correo, mismo criterio que SGC_ROLES.
  SGC_PERSONAS: [
    'persona_id', 'usuario_email', 'nombre', 'rut', 'cargo', 'tipo',
    'area_id', 'jefatura_email', 'subrogante_email',
    'fecha_ingreso', 'estado', 'fecha_desvinculacion',
    'creado_por', 'fecha_creacion', 'activa'
  ],
  // Descriptor de cargo (FO-PRO-02-01), versionado -- cada actualizacion
  // crea una fila nueva y la anterior queda vigente=false.
  SGC_DESCRIPTORES: [
    'descriptor_id', 'persona_id', 'version', 'objetivo', 'funciones',
    'responsabilidades', 'habilidades',
    'items_responsabilidades', 'items_habilidades',
    'nivel_educacional', 'formacion_tecnica', 'experiencia',
    'archivo_id', 'archivo_nombre', 'archivo_mime',
    'vigente', 'creado_por', 'fecha'
  ],
  // Oficina virtual (2026-11-26): en qué oficina del plano se sienta cada
  // ficha de SGC_PERSONAS. Sin fila, la oficina se sugiere por el cargo.
  OFICINA_PUESTOS: [
    'puesto_id', 'persona_id', 'sala_id', 'actualizado_por', 'fecha', 'activa'
  ],
  // Fantasmas de la oficina virtual: personas que no tienen puesto fijo y se
  // ven translúcidas recorriendo la oficina. Por ficha (persona_id) o, si no
  // tienen ficha en Calidad, por su cuenta de SIGSO (cuenta_id).
  OFICINA_FANTASMAS: [
    'fantasma_id', 'persona_id', 'cuenta_id', 'creado_por', 'fecha', 'activa'
  ],
  // Recorrido de inducción en la oficina virtual: la persona lo confirma al
  // terminar (evidencia ISO 7.2/7.3); los ítems de SGC_INDUCCIONES los sigue
  // registrando su jefatura o el Encargado SGC.
  // Estado de cada persona en la oficina virtual (disponible, en reunión, en
  // terreno…), puesto por ella misma; con «hasta» vuelve solo a disponible.
  OFICINA_ESTADOS: [
    'estado_id', 'persona_id', 'estado', 'nota', 'hasta', 'actualizado_por', 'fecha', 'activa'
  ],
  // Reservas de la sala de reuniones y del estudio de podcast.
  OFICINA_RESERVAS: [
    'reserva_id', 'sala_id', 'titulo', 'inicio', 'fin', 'organizador_id', 'organizador_nombre',
    'asistentes', 'creado_por', 'fecha_creacion', 'activa'
  ],
  OFICINA_RECORRIDOS: [
    'recorrido_id', 'persona_id', 'usuario_email', 'fecha', 'salas', 'duracion_seg', 'confirmado', 'observaciones'
  ],
  // Convivir en la oficina virtual (2026-12-04, logica/oficinaConvivencia.js):
  // eventos (fiesta, cumpleaños, pausa activa, desayuno, celebración) en una sala,
  // cumpleaños del equipo (SOLO día y mes, nunca el año) y saludos (la tarjeta de
  // cumpleaños de cada año y el muro de cada evento).
  OFICINA_EVENTOS: [
    'evento_id', 'tipo', 'titulo', 'descripcion', 'sala_id', 'inicio', 'fin', 'organizador_id', 'organizador_nombre',
    'festejado_id', 'asistentes', 'creado_por', 'fecha_creacion', 'activa'
  ],
  OFICINA_CUMPLEANOS: [
    'cumple_id', 'persona_id', 'dia', 'mes', 'actualizado_por', 'fecha', 'activa'
  ],
  OFICINA_MENSAJES: [
    'mensaje_id', 'para_tipo', 'para_id', 'anio', 'autor_id', 'autor_nombre', 'texto', 'creado_por', 'fecha', 'activa'
  ],
  // Biblioteca de material (2026-12-01, logica/biblioteca.js): el catálogo de
  // videos y cursos del grupo (los archivos viven en Drive de soporte@rld.cl),
  // quién vio qué (inducción del personal nuevo) y quién compartió qué.
  BIBLIOTECA_MATERIAL: [
    'material_id', 'codigo', 'empresa', 'grupo', 'titulo', 'publico', 'cuando', 'tipo',
    'duracion', 'formato', 'version_fecha', 'estado', 'link', 'link_whatsapp', 'nota',
    'obligatorio', 'orden', 'actualizado_por', 'fecha_actualizacion', 'activa',
    // Ficha para quien envía (2026-12-01): de qué trata, lo que dice, a quién sí y a
    // quién no, mensaje sugerido, respaldo y qué mandar después.
    'resumen', 'claves', 'enviar_a', 'no_enviar', 'mensaje', 'respaldo', 'relacionados', 'creado_en',
    // Quién lo ve (2026-12-02): 'todos' | 'restringido' + correos y áreas (JSON).
    'acceso_modo', 'acceso_personas', 'acceso_areas',
    // Cápsulas (2026-12-08): código del video completo del que se cortó este video corto.
    'parte_de',
    // 17-12 (U2): un video NUEVO que aún no se publica: 'EN_REVISION' u 'OBSERVADO' ('' = publicado).
    // Mientras tanto solo lo ven quien administra y sus revisores (logica/bibliotecaRevision.js).
    'revision',
    // Las tres preguntas (fase 1, 20-12-2026, logica/bibliotecaClasificacion.js): marca, para qué
    // sirve y para quién (listas cerradas), más el rubro como etiqueta. Vacío = se propone solo.
    'marca', 'uso', 'para_quien', 'rubro', 'clasif_revisada'
  ],
  // Centro multimedia (26-12-2026, logica/bibliotecaCentro.js): el material de cada empresa del grupo.
  // Solo links (nunca archivos ni claves); una carpeta de Drive es una pieza con su cantidad.
  BIBLIOTECA_PIEZAS: ['pieza_id', 'clave', 'empresa_id', 'rama', 'seccion', 'grupo', 'titulo', 'detalle', 'link', 'formato', 'cantidad',
    'miniatura', 'fecha', 'creado_el', 'modificado_el', 'orden', 'estado', 'privado', 'acceso_modo', 'acceso_personas', 'acceso_areas', 'origen', 'activa',
    'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en'],
  // Lo que se cambió de cada empresa: descripción, versiones (ramas) y redes con su estado.
  BIBLIOTECA_EMPRESAS: ['empresa_id', 'nombre', 'descripcion', 'grupo', 'logo', 'ramas', 'redes', 'presentacion', 'activa', 'actualizado_por', 'actualizado_en', 'color'],
  // 27-12 (logica/bibliotecaAdmin.js): la información de cada apartado (area:comercial, sec:flyers, emp:gde:flyers,
  // gru:gde:flyers:impresos), las mascotas que se cambiaron o agregaron y lo que cada persona guardó.
  BIBLIOTECA_APARTADOS: ['apartado_id', 'de_que', 'cuando', 'cuidado', 'responsable', 'actualizado_por', 'actualizado_en'],
  BIBLIOTECA_MASCOTAS: ['mascota_id', 'nombre', 'que', 'descripcion', 'imagen', 'color', 'empresas', 'redes', 'activa', 'actualizado_por', 'actualizado_en'],
  // Cuántas veces se abrió cada material, por mes (no guarda quién).
  BIBLIOTECA_USOS: ['uso_id', 'pieza_id', 'mes', 'veces'],
  BIBLIOTECA_GUARDADOS: ['guardado_id', 'usuario_email', 'pieza_id', 'fecha'],
  // 27-12 (logica/bibliotecaEspacios.js): lo que rodea al material. Comentarios de quien lo usa,
  // ideas y pedidos de material que falta, el calendario de publicaciones por red, los contactos de
  // cada empresa y a quién más se le dio permiso para verlos o revisarlos.
  BIBLIOTECA_COMENTARIOS: ['comentario_id', 'destino', 'destino_id', 'titulo', 'empresa_id', 'tipo', 'texto', 'autor_email', 'autor_nombre', 'fecha',
    'estado', 'respuesta', 'respondido_por', 'respondido_en', 'activa'],
  BIBLIOTECA_IDEAS: ['idea_id', 'empresa_id', 'tipo', 'titulo', 'idea', 'para_quien', 'consideraciones', 'referencia', 'para_cuando', 'estado', 'votos',
    'autor_email', 'autor_nombre', 'fecha', 'responsable', 'respuesta', 'resultado_link', 'respondido_por', 'actualizado_en', 'activa'],
  BIBLIOTECA_PUBLICACIONES: ['publicacion_id', 'empresa_id', 'titulo', 'redes', 'formato', 'fecha', 'hora', 'texto', 'link_material', 'campana', 'responsable',
    'estado', 'link_publicado', 'notas', 'creado_por', 'creado_nombre', 'creado_en', 'actualizado_por', 'actualizado_en', 'activa'],
  BIBLIOTECA_CONTACTOS: ['contacto_id', 'clave', 'empresa_id', 'nombre', 'cargo', 'area', 'correo', 'telefono', 'credencial', 'nota', 'activa',
    'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en', 'foto', 'credencial_link'],
  BIBLIOTECA_PERMISOS: ['permiso_id', 'usuario_email', 'nombre', 'permiso', 'activo', 'dado_por', 'dado_en'],
  // 17-12 (U2, logica/bibliotecaRevision.js): cada video nuevo o versión nueva pasa por revisión
  // antes de quedar para todos. Una fila por revisión; «ronda» sube cada vez que se reenvía corregido.
  BIBLIOTECA_REVISIONES: ['revision_id', 'material_id', 'codigo', 'titulo', 'empresa', 'tipo', 'version_numero', 'datos_version',
    'link_revision', 'estado', 'revisores', 'ronda', 'subido_por', 'subido_nombre', 'creado_en', 'enviado_en', 'plazo',
    'cerrado_en', 'cerrado_por', 'recordado_en', 'grupos'],
  // grupos (fase 3, 20-12): { correo: 'PLATAFORMA' | 'GENERAL' | 'EXTRA' } — regla acordada: aprueba la
  // jefatura de la plataforma (basta una) + Lisseth o Camila (basta una). Vacío = revisiones de antes: todos.
  // Lo que pasa en cada revisión: comentarios (con el minuto del video), aprobaciones,
  // observaciones, reenvíos y lo que ADM aprobó en lugar de un revisor (en_lugar_de).
  BIBLIOTECA_REVISION_NOTAS: ['nota_id', 'revision_id', 'material_id', 'ronda', 'usuario_email', 'persona_nombre', 'tipo',
    'minuto', 'texto', 'en_lugar_de', 'fecha'],
  // Quiénes revisan (Configuración › Revisión de videos). empresa '' = todos los videos.
  BIBLIOTECA_REVISORES: ['revisor_id', 'usuario_email', 'nombre', 'empresa', 'activo', 'agregado_por', 'agregado_en'],
  // Historial de versiones de cada material (qué cambió y cuándo).
  BIBLIOTECA_VERSIONES: [
    'version_id', 'material_id', 'codigo', 'numero', 'fecha', 'duracion', 'cambios', 'registrado_por', 'registrado_en'
  ],
  // Claves de API (2026-12-07, logica/bibliotecaApi.js): otro sistema lee los videos
  // compartibles. Solo se guarda la huella SHA-256; la clave se muestra una vez.
  API_CLAVES: [
    'clave_id', 'nombre', 'prefijo', 'hash', 'alcance', 'creada_por', 'creada_en', 'ultimo_uso', 'usos', 'activa', 'revocada_por', 'revocada_en'
  ],
  // 17-12 (U1): una fila por persona y video con su nivel: ABIERTO (abrió la ficha), VISTO (lo tuvo
  // abierto y a la vista el 70 % de lo que dura) o CONFIRMADO (apretó «Lo vi completo»: la constancia).
  BIBLIOTECA_VISTAS: ['vista_id', 'material_id', 'codigo', 'usuario_email', 'persona_nombre', 'fecha',
    'nivel', 'segundos', 'visto_en', 'confirmado_en', 'version', 'actualizado_en',
    // De qué versión del video son los segundos contados (una versión nueva se mira de nuevo).
    // 28-12: 'DECLARACION' cuando la persona declaró que ya lo había visto (sin medición), con su motivo.
    'version_vista', 'origen', 'declaracion'],
  // 17-12 (U1/U3, logica/usoModulos.js): a qué módulo entra cada persona, una fila por persona,
  // módulo y día con las visitas y los segundos con la pantalla a la vista. No guarda qué se escribe.
  USO_MODULOS: ['uso_id', 'usuario_email', 'cuenta_id', 'modulo', 'fecha', 'visitas', 'segundos', 'primera', 'ultima'],
  // Evaluaciones y certificados (2026-12-08, logica/bibliotecaEvaluaciones.js): cada intento
  // con su nota y, al aprobar, un certificado por persona y material (folio + código verificable).
  BIBLIOTECA_INTENTOS: [
    'intento_id', 'codigo', 'material_id', 'usuario_email', 'persona_nombre', 'fecha', 'correctas', 'total', 'pct', 'aprobado', 'respuestas'
  ],
  BIBLIOTECA_CERTIFICADOS: [
    'certificado_id', 'folio', 'codigo_verificacion', 'codigo', 'material_id', 'titulo', 'area', 'horas',
    'usuario_email', 'persona_nombre', 'persona_rut', 'cargo', 'fecha', 'pct', 'version', 'activo',
    // 2026-12-09 certificados de nivel por plataforma (código «HAB-<plataforma>»): quién firma y cuál lo reemplazó.
    'firmado_por', 'reemplazado_por', 'nivel', 'plataforma'
  ],
  BIBLIOTECA_ENVIOS: [
    'envio_id', 'material_id', 'codigo', 'empresa', 'usuario_email', 'persona_nombre', 'canal', 'destinatario', 'fecha',
    // 2026-12-09: si el destinatario es un cliente de Plataformas, queda ligado (ficha y reportes del cliente).
    'cliente_id'
  ],
  // Módulo Plataformas, etapa 1 (2026-12-08, logica/plataformas.js): clientes, sus plataformas y el traspaso.
  PLAT_CLIENTES: [
    'cliente_id', 'rut', 'nombre', 'nombre_norm', 'plataformas', 'plataforma_otra', 'estado', 'encargado_email', 'nota',
    'en_sigso', 'en_hp', 'en_rld', 'nombres_fuente', 'cat_cliente_id', 'creado_en', 'actualizado_en', 'actualizado_por', 'activo'
  ],
  PLAT_CLIENTES_HIST: ['hist_id', 'cliente_id', 'fecha', 'campo', 'antes', 'despues', 'usuario_email'],
  PLAT_EQUIPO: ['equipo_id', 'usuario_email', 'nombre', 'rol', 'activo', 'creado_en', 'creado_por'],
  PLAT_PRACTICAS: ['practica_id', 'usuario_email', 'institucion', 'carrera', 'fecha_inicio', 'fecha_termino', 'tutor_email', 'criterios', 'comentario', 'estado', 'nota_final', 'nota_evaluaciones', 'nota_tareas', 'nota_encargada', 'cerrada_en', 'cerrada_por', 'creado_en', 'actualizado_en', 'actualizado_por'],
  PLAT_TAREAS: ['tarea_id', 'usuario_email', 'titulo', 'detalle', 'fecha_limite', 'estado', 'entrega', 'entregada_en', 'nota', 'comentario', 'revisada_en', 'revisada_por', 'creado_en', 'creado_por', 'activo'],
  PLAT_CAPACITACIONES: ['capacitacion_id', 'cliente_id', 'fecha', 'hora', 'plataforma', 'tema', 'modalidad', 'capacitador_email', 'estado', 'notas', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'activo'],
  PLAT_ASISTENTES: ['asistente_id', 'capacitacion_id', 'nombre', 'rut', 'correo', 'cargo', 'asistio', 'evaluacion', 'certificado_id', 'activo'],
  PLAT_SOPORTE: ['soporte_id', 'cliente_id', 'fecha', 'plataforma', 'canal', 'consulta_de', 'tema', 'resumen', 'ticket', 'estado', 'materiales', 'atendido_por', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'activo'],
  PLAT_MODULOS: ['modulo_id', 'plataforma', 'nombre', 'orden', 'activo', 'creado_en', 'creado_por'],
  PLAT_CHECKLIST: ['checklist_id', 'cliente_id', 'modulo_id', 'estado', 'nota', 'actualizado_en', 'actualizado_por'],
  PLAT_RUTAS: ['ruta_id', 'usuario_email', 'codigos', 'actualizado_en', 'actualizado_por'],
  PLAT_SESIONES: ['sesion_id', 'usuario_email', 'fecha', 'hora', 'plataforma', 'tema', 'instructor', 'estado', 'nota', 'comentario', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'activo'],
  // Plataformas 2.0, etapa 1 (2026-12-09): pedidos al departamento (backend/logica/plataformasPedidos.js).
  PLAT_PEDIDOS: ['pedido_id', 'numero', 'tipo', 'titulo', 'detalle', 'campos', 'cliente_id', 'cliente_nombre', 'plataforma', 'enlace',
    'solicitante_email', 'por_cliente', 'canal', 'contacto', 'registrado_por', 'responsable_email', 'estado', 'pasos',
    'vence_respuesta', 'vence_cierre', 'reloj_desde', 'primera_respuesta_en', 'resuelto_en', 'resuelto_por', 'revisado', 'cerrado_en',
    'detenido_desde', 'solicitud_ref', 'pregunta', 'motivo', 'creado_en', 'actualizado_en', 'actualizado_por', 'activo'],
  PLAT_PEDIDOS_HIST: ['hist_id', 'pedido_id', 'fecha', 'usuario_email', 'accion', 'texto'],
  PLAT_PEDIDO_TIPOS: ['tipo_id', 'horas_respuesta', 'horas_cierre', 'responsable_email', 'activo', 'actualizado_en', 'actualizado_por'],
  // Plataformas 2.0 · formación y habilitación por plataforma (2026-12-09, logica/plataformasCursos.js).
  PLAT_CURSOS: ['curso_id', 'plataforma', 'tipo', 'titulo', 'descripcion', 'orden', 'activo', 'creado_en', 'actualizado_en', 'actualizado_por'],
  PLAT_CURSO_MODULOS: ['modulo_id', 'curso_id', 'orden', 'titulo', 'descripcion', 'codigos', 'tipo', 'version', 'vigente_desde', 'activo',
    'creado_en', 'actualizado_en', 'actualizado_por'],
  PLAT_PREGUNTAS: ['pregunta_id', 'modulo_id', 'texto', 'opciones', 'correcta', 'activa', 'creado_en', 'actualizado_en', 'actualizado_por'],
  PLAT_CURSO_INTENTOS: ['intento_id', 'modulo_id', 'version', 'usuario_email', 'persona_nombre', 'preguntas', 'estado', 'abierto_en', 'fecha',
    'correctas', 'total', 'pct', 'aprobado', 'respuestas'],
  PLAT_HABILITACIONES: ['hab_id', 'usuario_email', 'nombre', 'plataforma', 'nivel', 'declarado', 'asignado_en', 'asignado_por', 'habilitada_en',
    'formadora_en', 'confirmado_por', 'nota', 'certificado_id', 'activo', 'actualizado_en', 'actualizado_por'],
  PLAT_PRACTICA_EVAL: ['eval_id', 'usuario_email', 'plataforma', 'criterios', 'comentario', 'fecha', 'evaluado_por'],
  PLAT_FORMACION_HIST: ['hist_id', 'usuario_email', 'plataforma', 'fecha', 'accion', 'texto', 'por_email', 'por_nombre'],
  PLAT_IMPORTACIONES: ['importacion_id', 'fuente', 'fecha', 'usuario_email', 'leidos', 'nuevos', 'actualizados', 'archivo'],
  // Departamento de Plataformas (19-12-2026, logica/deptoPlataformas.js): solo lo que el Intranet RLD
  // no cubre. Capacitaciones a clientes, soporte, tickets y empresas se registran en el Intranet.
  DP_PLATAFORMAS: ['plataforma_id', 'nombre', 'descripcion', 'turno', 'orden', 'responsable', 'jefaturas', 'paso', 'paso_en',
    'activo', 'creado_en', 'creado_por', 'actualizado_en', 'actualizado_por', 'metas'],
  // metas (fase 3, 20-12): { "1": "aaaa-mm-dd", … "5": … } — fecha meta en que termina cada paso del traspaso (calendario).
  DP_ENTREGAS: ['entrega_id', 'plataforma_id', 'titulo', 'responsable', 'plazo', 'enlace', 'nota', 'estado', 'subida_en', 'subida_por',
    'recibida_en', 'recibida_por', 'orden', 'activo', 'creado_en', 'creado_por'],
  DP_PROCEDIMIENTOS: ['proc_id', 'plataforma_id', 'titulo', 'resumen', 'contenido', 'estado', 'autor_email', 'aprobado_en', 'aprobado_por',
    'activo', 'creado_en', 'actualizado_en', 'actualizado_por'],
  DP_TAREAS: ['tarea_id', 'usuario_email', 'plataforma_id', 'titulo', 'fecha', 'hecha', 'hecha_en', 'activo', 'creado_en', 'creado_por'],
  DP_BITACORA: ['bit_id', 'usuario_email', 'fecha', 'plataforma_id', 'texto', 'estado', 'comentario', 'revisada_en', 'revisada_por', 'activo', 'creado_en'],
  DP_AVANCE: ['avance_id', 'plataforma_id', 'modulo_id', 'usuario_email', 'fecha', 'por_email'],
  DP_NOTAS: ['nota_id', 'usuario_email', 'nota', 'comentario', 'fecha', 'por_email'],
  // Fase 2 (20-12): lo que las jefaturas anotan de cada persona en su práctica (ficha de persona).
  DP_OBSERVACIONES: ['obs_id', 'usuario_email', 'texto', 'fecha', 'por_email', 'activo'],
  DP_MIGRACION: ['mig_id', 'cliente_id', 'partes', 'encargado_email', 'nota', 'actualizado_en', 'actualizado_por'],
  DP_HIST: ['hist_id', 'fecha', 'usuario_email', 'plataforma_id', 'accion', 'texto'],
  // Carpeta digital de la persona (CV, titulo, contrato, certificados...).
  SGC_PERSONA_DOCUMENTOS: [
    'doc_id', 'persona_id', 'tipo', 'nombre',
    'archivo_id', 'archivo_nombre', 'archivo_mime',
    'subido_por', 'fecha', 'activa'
  ],
  // Registro de induccion (FO-PRO-02-02): los 5 items del SGC, una fila por
  // item y persona.
  SGC_INDUCCIONES: [
    'induccion_id', 'persona_id', 'item', 'fecha', 'relator_email',
    'estado', 'observaciones'
  ],
  // Monitoreo de competencias (FO-PRO-02-04, Fase 2b).
  SGC_EVALUACIONES: [
    'evaluacion_id', 'persona_id', 'descriptor_id', 'fecha', 'evaluador_email',
    'respuestas_responsabilidades', 'respuestas_habilidades',
    'promedio_responsabilidades', 'promedio_habilidades',
    'requiere_capacitacion', 'observaciones', 'recomendado_por',
    'proxima_evaluacion'
  ],
  // Programa anual (FO-PRO-02-03) + registro de lo realizado (FO-PRO-02-05)
  // en UNA sola hoja: nace PROGRAMADA y pasa a REALIZADA.
  SGC_CAPACITACIONES: [
    'capacitacion_id', 'nombre', 'descripcion', 'horas',
    'fecha_programada', 'fecha_realizada', 'relator', 'estado',
    'creado_por', 'fecha_creacion', 'activa'
  ],
  SGC_CAPACITACION_ASISTENTES: [
    'asistencia_id', 'capacitacion_id', 'persona_id', 'asistio', 'fecha',
    'eficacia_fecha', 'eficacia_resultado', 'eficacia_observaciones'
  ],

  // SGC Fase 3a (PRO-06): el motor de mejora. UNA fila = UN formulario
  // FO-PRO-06-01 completo (corrección -> causa -> acción -> eficacia), mismas
  // columnas que Constantes.gs. correccion_actividad_id/accion_actividad_id
  // son la decisión central: son ACTIVIDADES reales (proyecto_id/hito_id NO
  // se usan aquí; solo sgc_origen_tipo/sgc_origen_id en ACTIVIDADES).
  SGC_NC: [
    'nc_id', 'correlativo', 'fuente', 'origen_ref', 'referencia_normativa',
    'descripcion',
    'area_id', 'detectada_por', 'fecha_deteccion', 'responsable_email',
    'estado', 'ciclo',
    'correccion_descripcion', 'correccion_actividad_id',
    'correccion_plazo', 'correccion_fecha_cierre',
    'porque_1', 'porque_2', 'porque_3', 'porque_4', 'porque_5', 'causa_raiz',
    'accion_descripcion', 'accion_actividad_id',
    'accion_plazo', 'accion_fecha_cierre',
    'eficacia_plazo', 'eficacia_fecha', 'eficacia_resultado', 'eficacia_observaciones',
    'fecha_cierre', 'cerrada_por', 'fecha_creacion', 'activa'
  ],

  // SGC Fase 3b (PRO-03, ISO 9001 §9.2): auditoría interna. La lista de
  // verificación y los hallazgos son la MISMA tabla (SGC_AUD_HALLAZGOS) --
  // una cláusula CONFORME también se guarda, es evidencia de que se revisó.
  SGC_AUDITORIAS: [
    'auditoria_id', 'correlativo', 'anio', 'area_id', 'proceso', 'clausulas',
    'auditor_email', 'coauditores', 'auditados', 'objetivo', 'alcance', 'criterios',
    'fecha_programada', 'fecha_plan', 'fecha_ejecucion',
    'estado',
    'informe_plazo', 'informe_fecha', 'informe_conclusion', 'personas_entrevistadas',
    'fecha_cierre', 'cerrada_por', 'creada_por', 'fecha_creacion', 'activa'
  ],
  SGC_AUD_HALLAZGOS: [
    'hallazgo_id', 'auditoria_id', 'clausula', 'aspecto_verificado',
    'evidencia', 'resultado', 'descripcion', 'nc_id',
    'registrado_por', 'fecha_registro', 'activo'
  ],

  // SGC Fase 4 (PRO-07): quejas, felicitaciones y consultas. Parte 1 (datos
  // del reclamante) la llena el Intake público (no portado aún); esta fase
  // porta las Partes 2-5 del FO-PRO-07-01, sobre la fila que ya existe.
  SGC_QUEJAS: [
    'queja_id', 'correlativo',
    'nombre_completo', 'empresa', 'rut', 'email', 'telefono',
    'tipo', 'area', 'descripcion', 'canal', 'fecha_envio',
    'fecha_recepcion', 'procede', 'motivo_no_procede', 'registrado_por',
    'investigador_email', 'resultado_investigacion', 'valida',
    'accion_implementada', 'nc_id', 'resolucion_plazo', 'fecha_resolucion', 'responsable_resolucion',
    'fecha_notificacion', 'revisado_por',
    'seguimiento_plazo', 'fecha_seguimiento', 'cliente_conforme',
    'estado',
    'fecha_cierre', 'cerrada_por', 'fecha_creacion', 'activa'
  ],

  // SGC Fase 5a (PRO-04, §8.4): proveedores externos. El listado maestro
  // (FO-PRO-04-01) guarda desnormalizada la ultima_* evaluación para poder
  // listar sin recorrer todas las evaluaciones. es_unico distingue al
  // proveedor que no se puede reemplazar (PRO-04 §6.2): reprobado, no se
  // desecha, se le pide una reunión de mejora.
  SGC_PROVEEDORES: [
    'proveedor_id', 'nombre', 'rut', 'producto_servicio',
    'direccion', 'telefono', 'email', 'nombre_contacto',
    'es_unico', 'estado',
    'ultima_evaluacion_fecha', 'ultima_evaluacion_promedio', 'ultima_evaluacion_resultado',
    'proxima_evaluacion',
    'creado_por', 'fecha_creacion', 'activa'
  ],
  // FO-PRO-04-02. Los seis criterios de PRO-04 §6.2 van en columnas fijas
  // (lista cerrada de a) a f)), no en JSON.
  SGC_PROVEEDOR_EVALUACIONES: [
    'evaluacion_id', 'proveedor_id', 'fecha', 'orden_compra',
    'calidad', 'plazo_entrega', 'costos', 'tiempo_respuesta', 'precio', 'postventa',
    'promedio', 'resultado', 'aprobado',
    'observaciones', 'evaluador_email', 'proxima_evaluacion'
  ],

  // SGC Fase 5b (PRO-05, §9.3): revisión por la dirección. Una fila = un
  // FO-PRO-05-01 completo, mismo criterio que SGC_NC/SGC_AUDITORIAS/
  // SGC_QUEJAS. Las 13 entradas de §9.3.2 van como JSON [{item,
  // observaciones}]: son fijas y viven en el código (ENTRADAS_REVISION), no
  // en esta hoja -- la norma las enumera, no las define la organización.
  SGC_REVISIONES: [
    'revision_id', 'correlativo', 'anio',
    'fecha_programada', 'aviso_plazo', 'fecha_convocatoria', 'fecha_reunion',
    'asistentes', 'entradas', 'conclusiones', 'anexos',
    'director_email', 'responsable_calidad_email',
    'estado', 'fecha_cierre', 'cerrada_por',
    'creada_por', 'fecha_creacion', 'activa'
  ],
  // Los acuerdos de la tabla 3 del FO-PRO-05-01. Fila propia (no JSON dentro
  // de la revisión) porque cada uno se convierte en una ACTIVIDAD real y
  // necesita enlazar actividad_id.
  SGC_REVISION_ACUERDOS: [
    'acuerdo_id', 'revision_id', 'tipo', 'observaciones',
    'responsable_email', 'plazo', 'actividad_id',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // SGC Fase 6a (DOC-07, §6.2): objetivos de calidad. UNA fila = un
  // objetivo EN UN AÑO (clave anio+numero) -- DOC-07 es un documento vivo y
  // la meta/responsable/frecuencia se ajustan de un año a otro; guardar por
  // año conserva contra qué meta se midió cada período. NO es un catálogo
  // en código (a diferencia de las 13 entradas de la revisión o las 28
  // cláusulas ISO, que las define la norma): estos los define la empresa.
  SGC_OBJETIVOS: [
    'objetivo_id', 'anio', 'numero',
    'objetivo_general', 'objetivo_especifico', 'indicador',
    'meta_texto', 'meta_operador', 'meta_valor', 'unidad',
    'acciones', 'frecuencia', 'frecuencia_texto',
    'responsable_texto', 'responsable_email',
    'fuente', 'calculo',
    'creado_por', 'fecha_creacion', 'activa'
  ],
  // Una fila = "en tal período, el indicador dio tanto". `cumple` se
  // PERSISTE (comparado contra la meta vigente al momento de medir, no
  // recalculado si la meta cambia después).
  SGC_INDICADOR_LECTURAS: [
    'lectura_id', 'objetivo_id', 'indicador_id', 'anio', 'periodo',
    'valor', 'numerador', 'denominador',
    'cumple', 'origen', 'detalle', 'observaciones',
    'registrado_por', 'fecha_registro', 'activa'
  ],

  // v11.0 Fase 6 (§9.1.1): indicadores de PROCESO, hoja aparte de
  // SGC_OBJETIVOS (los objetivos se guardan por año; un indicador de
  // proceso vive mientras viva el proceso). Sus lecturas comparten
  // SGC_INDICADOR_LECTURAS vía `indicador_id`, dejando `objetivo_id` vacío
  // para no colarse en el tablero de objetivos.
  SGC_INDICADORES: [
    'indicador_id', 'codigo', 'nombre', 'descripcion',
    'proceso_id', 'objetivo_id', 'area',
    'formula', 'fuente', 'unidad',
    'meta_operador', 'meta_valor', 'meta_texto', 'tolerancia_valor',
    'frecuencia', 'responsable_email',
    'estado', 'observaciones',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // SGC Fase 6b (matriz de cobertura ISO + "modo auditoría"). La foto
  // semanal (v12.8): UNA fila por semana (clave = el LUNES, no un número de
  // semana ISO, que trae sus propios bordes). Idempotente -- el pase diario
  // corre todos los días pero solo escribe si esa semana todavía no tiene
  // la suya. cap_4..cap_10 son fijos porque los capítulos de la ISO 9001 lo
  // son.
  SGC_COBERTURA_HISTORICO: [
    'cobertura_id', 'periodo', 'fecha',
    'pct_listo', 'aplicables', 'no_aplica', 'completo', 'parcial', 'faltante',
    'cap_4', 'cap_5', 'cap_6', 'cap_7', 'cap_8', 'cap_9', 'cap_10',
    'origen'
  ],

  // v11.0 Fase 1: alcance del SGC y exclusiones (§4.3). Cada versión del
  // alcance es su propia fila (VIGENTE/REEMPLAZADO, nunca se sobreescribe)
  // para poder responder "contra qué alcance regía tal fecha".
  SGC_ALCANCE: [
    'alcance_id', 'version', 'estado',
    'razon_social', 'nombre_fantasia', 'rut',
    'declaracion', 'areas', 'ubicaciones',
    'norma_codigo', 'norma_version',
    'documento_id', 'observaciones',
    'vigente_desde', 'reemplazado_por',
    'creado_por', 'fecha_creacion', 'activa'
  ],
  // Una exclusión por fila (no JSON dentro del alcance): cada una es un
  // registro auditable por sí mismo, y la matriz de cobertura las consulta
  // POR CLAUSULA. clausula_padre se deriva al guardar (granularidad del
  // catálogo de la matriz, ej. '7.1.5.2' -> '7.1').
  SGC_EXCLUSIONES: [
    'exclusion_id', 'alcance_id', 'clausula', 'clausula_padre', 'titulo',
    'justificacion', 'creado_por', 'fecha_creacion', 'activa'
  ],

  // v11.0 Fase 2: contexto de la organización (§4.1). Los 24 factores del
  // DOC-02 "Análisis FODA". origen se deriva del tipo (fortaleza/debilidad
  // son internas, oportunidad/amenaza externas) pero se persiste.
  SGC_CONTEXTO: [
    'factor_id', 'tipo', 'origen', 'numero', 'descripcion',
    'estado', 'observaciones',
    'fecha_identificacion', 'fecha_ultima_revision', 'revisado_por',
    'creado_por', 'fecha_creacion', 'activa'
  ],
  // Partes interesadas (§4.2). Las columnas siguen al DOC-04 v02 y no a
  // una plantilla genérica: son las SEIS que el documento real tiene.
  SGC_PARTES_INTERESADAS: [
    'parte_id', 'nombre', 'categoria',
    'necesidades', 'expectativa', 'efecto_sgc',
    'impacto', 'influencia',
    'metodo_seguimiento', 'frecuencia_seguimiento', 'responsable_email',
    'estado', 'fecha_ultima_revision', 'revisado_por',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // v11.0 Fase 3: riesgos y oportunidades (§6.1). La magnitud y su banda
  // NO se guardan, se CALCULAN a partir de probabilidad/impacto -- el DOC-08
  // original trae 7 de 32 valoraciones que no coinciden con su propia tabla
  // de criterios, y calculándolas deja de ser posible que discrepen.
  // proceso_id queda listo para cuando se porte Procesos (v11 Fase 4).
  SGC_RIESGOS: [
    'riesgo_id', 'clase', 'codigo',
    'relacion_actividad', 'factor', 'descripcion',
    'analisis_causa', 'procedencia', 'origen', 'factor_contexto_id',
    'probabilidad', 'impacto',
    'accion', 'fecha_implementacion', 'medidas_control',
    'responsable_email', 'accion_actividad_id',
    'probabilidad_residual', 'impacto_residual',
    'estado', 'observaciones', 'proceso_id',
    'fecha_identificacion', 'fecha_ultima_revision', 'revisado_por',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // v11.0 Fase 4 (§4.4): procesos del SGC. Dos niveles en una sola tabla:
  // MAPA (los 14 del DOC-03, proceso_id = codigo) y SERVICIO (los ~40 de
  // los DOC-10 a DOC-13, colgando via proceso_padre_id).
  SGC_PROCESOS: [
    'proceso_id', 'codigo', 'nombre', 'tipo', 'nivel',
    'proceso_padre_id', 'area',
    'objetivo', 'alcance', 'responsable_email',
    'entradas', 'actividades', 'salidas',
    'clientes', 'proveedores', 'recursos',
    'documentos', 'clausulas_iso',
    'estado', 'observaciones',
    'fecha_ultima_revision', 'revisado_por',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // Un paso por fila, con las cinco columnas que traen los DOC-10 a DOC-13:
  // responsable, input, actividades, evidencias y output. Se respeta esa
  // estructura tal cual en vez de normalizarla, porque es el formato que la
  // empresa ya aprobó y con el que trabaja cada área.
  SGC_PROCESO_PASOS: [
    'paso_id', 'proceso_id', 'numero', 'nombre',
    'responsable', 'input', 'actividades', 'evidencias', 'output',
    'observaciones', 'creado_por', 'fecha_creacion', 'activa'
  ],

  // v11.0 Fase 8 (§8.1/§8.5/§8.6/§8.7): evidencia de servicios prestados.
  // Una fila = UNA prestación registrada -- nada se pre-genera (con 50
  // clientes x 40 procesos, una matriz completa serían 24.000 filas/año
  // casi todas vacías). `periodo` es opcional: un servicio puntual no
  // tiene uno. `cliente_id` apunta a CAT_CLIENTES, desnormalizando el
  // nombre igual que SOLICITUDES.
  SGC_PRESTACIONES: [
    'prestacion_id',
    'cliente_id', 'cliente_nombre',
    'proceso_id', 'proceso_codigo', 'proceso_nombre',
    'periodo', 'fecha_prestacion', 'responsable_email',
    'estado', 'evidencia',
    'liberado_por', 'fecha_liberacion',
    'nc_id', 'observaciones',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // Quién libera los servicios de cada área (§8.6), aparte del rol del SGC:
  // hoy libera Bárbara en Contabilidad y Lisseth en RR.HH. (cuyo rol es de
  // Administración), y más adelante lo harán las asistentes. Así se cambia
  // la persona sin tocar su rol. `area_clave` es la clave normalizada del
  // área del proceso (CONTABILIDAD, RRHH…), ver claveArea_ en prestacionesSgc.
  SGC_LIBERADORES: [
    'liberador_id', 'area_clave', 'area_nombre', 'usuario_email',
    'creado_por', 'fecha_creacion', 'activa'
  ],

  // Plan de control y certificación, P6 (2026-11-13): «¿Estamos preparados
  // para certificar?». Una ronda de evaluación (SGC_PREPARACION) con sus
  // entrevistas guiadas a los responsables (respuestas = arreglo JSON de
  // { pregunta_id, respuesta, evidencia SI|PARCIAL|NO, puntaje 0-3 }) y las
  // muestras al azar de las matrices para revisar la trazabilidad. Al emitir,
  // `snapshot` congela lo que se entregó a gerencia (preparacionSgc.js).
  SGC_PREPARACION: [
    'informe_id', 'correlativo', 'titulo', 'fecha_corte', 'estado', 'conclusion', 'recomendacion',
    'fecha_auditoria', 'snapshot', 'creado_por', 'fecha_creacion', 'emitido_por', 'fecha_emision', 'activa'
  ],
  // Plan de control, P5 (2026-11-13): reunión semanal de coordinación de
  // responsables. La agenda se arma sola al abrirla (REUNION_COORD_ITEMS:
  // atrasos, lo que vence en la semana, tareas dormidas, NC vencidas y
  // compromisos de la reunión anterior que no se cumplieron); cada atraso
  // lleva causa (catálogo) y cómo se cubre; los acuerdos son ACTIVIDADES
  // (actividad_id). `participantes` = [{ email, nombre, asistio }].
  // Plan de control, P8 (2026-11-13): AVISOS DE CONTROL PROGRAMADOS. Una fila
  // por aviso del catálogo (avisosControl.CATALOGO: COTIZACIONES, IVA_F29,
  // CONTABILIZACION, CONVENIOS): si está `encendido`, qué día del mes sale, a
  // quién (`destinatarios`, arreglo de correos) y si avisa al llegar al 100 %.
  AVISOS_CONTROL: [
    'aviso_id', 'clave', 'encendido', 'dia', 'destinatarios', 'avisar_100', 'actualizado_por', 'fecha_actualizacion', 'activa'
  ],
  // Plan de control, P3 (2026-11-13): JUSTIFICACIÓN de un atraso del índice
  // de cumplimiento. La escribe la persona; la jefatura la acepta o rechaza
  // (con motivo). Se muestra junto al caso, pero NO cambia el índice.
  // `clave` = clave estable del caso (cumplimientoResponsables.claveCaso_).
  CUMPL_JUSTIFICACIONES: [
    'justif_id', 'persona_email', 'periodo', 'clave', 'caso_texto', 'caso_meta', 'texto', 'estado',
    'revisado_por', 'fecha_revision', 'motivo_revision', 'creado_en', 'activa'
  ],
  // Plan de control, P2 (2026-11-13): MAPA DE RESPONSABILIDADES de cada
  // persona (ISO 9001 §5.3). Parte como PROPUESTA (desde el descriptor de
  // cargo, los procesos a su cargo y la Agenda de su área) y la jefatura la
  // APRUEBA. `medicion`: AUTOMATICA (SIGSO ya lo ve) o EVIDENCIA (la persona
  // marca hecho en cada período con su respaldo, RESP_REGISTROS).
  // `periodo` del registro: D:AAAA-MM-DD, S:<lunes>, M:AAAA-MM, T:AAAA-n, A:AAAA, E (eventual).
  RESP_MAPA: [
    'resp_id', 'persona_email', 'texto', 'origen', 'origen_ref', 'frecuencia', 'medicion', 'fuente_auto',
    'estado', 'creado_por', 'fecha_creacion', 'aprobado_por', 'fecha_aprobacion', 'activa'
  ],
  RESP_REGISTROS: [
    'registro_id', 'resp_id', 'persona_email', 'periodo', 'hecho_en', 'evidencia', 'nota', 'activa'
  ],
  REUNIONES_COORD: [
    'reunion_id', 'correlativo', 'fecha', 'titulo', 'estado', 'participantes', 'minuta',
    'creado_por', 'fecha_creacion', 'cerrada_por', 'fecha_cierre', 'activa'
  ],
  REUNION_COORD_ITEMS: [
    'item_id', 'reunion_id', 'tipo', 'origen', 'ref_id', 'titulo', 'detalle', 'area', 'responsable_email', 'meta', 'dias',
    'causa', 'como_se_cubre', 'nueva_fecha', 'nuevo_responsable', 'registrado_por', 'fecha_registro', 'activa'
  ],
  REUNION_COORD_ACUERDOS: [
    'acuerdo_id', 'reunion_id', 'texto', 'responsable_email', 'fecha_compromiso', 'actividad_id', 'creado_por', 'fecha_creacion', 'activa'
  ],
  // MINUTAS de reunión (2026-12-05): reuniones con dirección u otras, con
  // temas, varios seguimientos y una lista de compromisos que se va marcando.
  // `participantes` = [{ email, nombre, cargo }] (email vacío = sin cuenta).
  // `sesiones` = [{ sesion_id, fecha, titulo }] (la reunión y sus seguimientos).
  // `temas` = [{ tema_id, sesion_id, titulo, intro, cuerpo }] (cuerpo en texto
  // con viñetas «- » (con sangría, sub-viñeta), subtítulos «## », tablas
  // «| a | b |», negritas «**x**» y cursivas «*x*»).
  // `secciones` (2026-12-11, formato como el Word de la minuta) = { ficha:
  // [{ k, v }], fechas: [{ cuando, que }], pendientes: [{ texto, hecho }],
  // dudas: [texto], avance: { titulo, intro, filas: [{ acuerdo, estado }] },
  // cierre: texto }. Un compromiso puede llevar `tema` (área: GDE, Imagen…).
  MINUTAS: [
    'minuta_id', 'correlativo', 'titulo', 'subtitulo', 'fecha', 'objetivo', 'resumen', 'participantes', 'sesiones', 'temas',
    'secciones', 'estado', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en', 'activa'
  ],
  // Un compromiso de la minuta. `responsables` = [{ email, nombre }]: el
  // primero con cuenta recibe la TAREA (actividad_id) cuando hay fecha; desde
  // ahí el estado lo manda la tarea. Sin tarea, se marca a mano (hecho_en).
  MINUTA_COMPROMISOS: [
    'compromiso_id', 'minuta_id', 'numero', 'sesion_id', 'texto', 'responsables', 'plazo_texto', 'fecha_limite',
    'en_curso', 'actividad_id', 'hecho_en', 'hecho_por', 'nota', 'tema', 'creado_por', 'fecha_creacion', 'activa'
  ],
  // DERIVACIÓN A COMERCIAL de una minuta (2026-12-05, podcast): lo que el
  // entrevistador anotó para comercial (invitado, acuerdos, contactos,
  // oportunidades, próximo paso, resultado). Se descarga en Word editable o
  // PDF; `version` sube cuando se descarga con contenido distinto (`firma`) y
  // `envios` = [{ version, fecha, por, formato }]. Una por minuta.
  // PODCAST «Vida de Contratistas» (2026-12-05, podcast.js): un capítulo con
  // sus datos públicos (YouTube) y, opcional, su minuta (pasos y derivación).
  PODCAST_CAPITULOS: [
    'capitulo_id', 'numero', 'titulo', 'invitado', 'cargo', 'empresa', 'youtube_id', 'fecha_publicacion', 'fecha_grabacion', 'duracion',
    'vistas', 'vistas_al', 'descripcion', 'minuta_id', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en', 'activa',
    // `procedimiento`: versión del procedimiento estándar que sigue (vacío = grabado antes);
    // `lista`: { id: { en, por } } de «Todo listo para grabar».
    'procedimiento', 'lista'
  ],
  // El equipo del podcast (cargos editables) y las FUNCIONES del procedimiento que cumple cada uno.
  PODCAST_EQUIPO: [
    'miembro_id', 'nombre', 'email', 'cargo', 'funciones', 'descripcion', 'orden', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en', 'activa'
  ],
  // Estado de cada paso del procedimiento en un capítulo (la definición vive en
  // podcastProcedimiento.js): hecho, nota, o asignado a otras personas del equipo.
  PODCAST_PASOS: [
    'paso_id', 'capitulo_id', 'clave', 'hecho_en', 'hecho_por', 'nota', 'asignado', 'omitido', 'actualizado_por', 'actualizado_en'
  ],
  // Ajustes del módulo (p. ej. la lista «Todo listo para grabar» editada).
  PODCAST_CONFIG: ['clave', 'valor', 'actualizado_por', 'actualizado_en'],
  // Formulario del invitado (podcastInvitados.js): invitación personal con `token`
  // o postulación abierta; lo que mandó, su foto y logo (ARCHIVOS) y la revisión.
  PODCAST_POSTULACIONES: [
    'postulacion_id', 'token', 'origen', 'capitulo_id', 'estado', 'nombre', 'cargo', 'empresa', 'rubro', 'comuna', 'telefono', 'correo', 'anios',
    'trayectoria', 'temas', 'anecdota', 'no_tocar', 'disponibilidad', 'redes', 'referidos', 'como_supo', 'autoriza_en',
    'foto_id', 'foto_url', 'foto_dims', 'logo_id', 'logo_url', 'nota_revision', 'revisado_por', 'revisado_en',
    'enviado_en', 'envios', 'ip', 'creado_por', 'fecha_creacion', 'actualizado_en', 'activa',
    // 2026-12-05: valoración del equipo (1-5), etiquetas de la revisión y de qué postulación viene un referido.
    'valoracion', 'etiquetas', 'referido_de',
    // 2026-12-22: `modo` (completo | audio: solo mandó un audio de presentación), el audio, la
    // pregunta que deja para el próximo invitado y el uso del enlace (veces abierto, si empezó).
    'modo', 'audio_id', 'audio_url', 'audio_tipo', 'audio_bytes', 'pregunta_siguiente', 'visitas', 'primera_visita_en', 'ultima_visita_en', 'iniciado_en',
    // 2026-12-22 (podcastEnvios.js): a qué correo se le mandó la invitación, cuándo fue la última vez y si pidió que no le escriban más.
    'correo_invitacion', 'correo_ultimo_en', 'no_contactar_en',
    // El último correo en Resend y qué pasó con él: ENTREGADO, REBOTADO o RECLAMO (vacío: aún no se sabe).
    'correo_proveedor_id', 'correo_entrega'
  ],
  // TESTIMONIOS y agradecimientos de los invitados (2026-12-07, podcastTestimonios.js):
  // enlace personal con `token` por capítulo; lo que dejó (texto, video/audio y foto
  // en ARCHIVOS), su `permiso` (nombre | anonimo | interno) y cómo se usó en
  // contenido: `usos` = [{ id, canal, fecha, enlace, nota, por, en }].
  PODCAST_TESTIMONIOS: [
    'testimonio_id', 'token', 'capitulo_id', 'estado', 'nombre', 'cargo', 'empresa', 'telefono',
    'experiencia', 'lo_mejor', 'texto', 'agradecimiento', 'frase', 'recomienda', 'permiso', 'autoriza_en',
    'media_id', 'media_url', 'media_tipo', 'media_bytes', 'foto_id', 'foto_url',
    'frase_destacada', 'usos', 'nota', 'revisado_por', 'revisado_en',
    'enviado_en', 'envios', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en', 'activa'
  ],
  // Ficha de PROSPECTO de cada invitado (2026-12-06, podcastComercial.js): la
  // lleva comercial (Valentina) hasta la venta con monto. `lineas` = JSON de
  // líneas de interés; `gestiones` = [{ id, fecha, tipo, con, nota, por, en }];
  // `ventas` = [{ id, fecha, linea, monto, cliente, detalle, por, en }].
  PODCAST_PROSPECTOS: [
    'prospecto_id', 'capitulo_id', 'estado', 'rubro', 'telefono', 'correo', 'es_cliente', 'lineas', 'proxima_accion', 'proxima_fecha',
    'nota', 'responsable', 'gestiones', 'ventas', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en', 'activa',
    // 2026-12-07: clasificación (tipo de prospecto y potencial) y lo que se sabe de él
    // por su capítulo (perfil, necesidades, cómo abordarlo, redes); `fuente` = de dónde salió.
    'empresa', 'tipo', 'potencial', 'perfil', 'necesidades', 'abordaje', 'redes', 'fuente',
    // E4-d (17-12-2026): si ya es cliente, cuál es en el maestro (CAT_CLIENTES).
    'cliente_id'
  ],
  MINUTA_DERIVACIONES: [
    'derivacion_id', 'minuta_id', 'datos', 'version', 'firma', 'envios', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en', 'activa'
  ],
  SGC_PREP_ENTREVISTAS: [
    'entrevista_id', 'informe_id', 'area', 'persona_email', 'persona_nombre', 'cargo', 'entrevistador_email',
    'fecha', 'respuestas', 'autoevaluacion', 'autoevaluacion_motivo', 'comentario', 'actualizado_en', 'activa'
  ],
  SGC_PREP_MUESTRAS: [
    'muestra_id', 'informe_id', 'area', 'origen', 'ref_id', 'descripcion', 'periodo',
    'hizo', 'reviso', 'libero', 'resultado', 'observacion', 'revisado_por', 'fecha_revision', 'activa'
  ],

  // Control interno (2026-10-01): las matrices de Contabilidad y RR.HH. que
  // hoy viven en el Drive. Una fila = un registro de cualquier matriz (la
  // definición de cada una está en logica/controlInternoMatrices.js); lo
  // propio de cada matriz va en `datos` (objeto). Se consulta SIEMPRE
  // filtrando en SQL por matriz + período, con índice (controlInterno.js):
  // a ~10.000 registros por año, leer la tabla completa en cada pantalla no
  // escala (medido: 0,2 ms filtrado vs 300 ms completo con 60.000 filas).
  CI_REGISTROS: [
    'registro_id', 'depto', 'matriz', 'periodo',
    'cliente_id', 'cliente_nombre', 'cliente_rut',
    'fecha', 'estado', 'responsable_email',
    'liberado_por', 'fecha_liberacion',
    'datos', 'observaciones',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activa'
  ],
  // Quién entra a cada departamento del módulo: REGISTRA (llena y edita) o
  // LECTURA. La liberación NO va aquí: es SGC_LIBERADORES, la misma lista
  // que usa Calidad › Servicios prestados.
  // Solicitudes, etapa 2: catálogo de servicios que cada departamento recibe
  // (lo arma su jefatura; puede partir del mapa de procesos del SGC).
  // plazo_dias = días hábiles; fija el plazo (SLA) del ítem al crearse.
  SOL_SERVICIOS: [
    'servicio_id', 'depto', 'nombre', 'descripcion', 'ayuda', 'plazo_dias', 'prioridad',
    'proceso_codigo', 'orden', 'activa', 'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion',
    // Etapa 4: si el formulario pregunta por el cliente ('no' | 'opcional' | 'si'; vacío = opcional).
    'pide_cliente'
  ],
  CI_MIEMBROS: [
    'miembro_id', 'depto', 'usuario_email', 'rol', 'creado_por', 'fecha_creacion', 'activa'
  ],
  // Historial de cada registro (quién cambió qué y cuándo): la trazabilidad
  // que el Drive no tiene.
  CI_HISTORIAL: [
    'historial_id', 'registro_id', 'accion', 'detalle', 'usuario_email', 'fecha'
  ],
  // Seguimiento de convenios TGR (2026-10-01): lo que Francisca hacía en papel
  // (imprimir las cuotas de cada folio y marcar pagado / vencido /
  // contabilizado). Un registro por convenio; sus cuotas van en `cuotas`
  // (arreglo, ≤ 60). El historial usa CI_HISTORIAL con registro_id = convenio_id.
  CI_CONVENIOS: [
    'convenio_id', 'cliente_id', 'cliente_nombre', 'cliente_rut', 'folio', 'tipo',
    'fecha_convenio', 'pie', 'deuda_total', 'estado', 'motivo_estado', 'fecha_estado', 'cuotas',
    'fecha_revision_tgr', 'observaciones',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activa',
    // N° de resolución con que la TGR identifica el convenio (lo trae el robot;
    // queda guardado la primera vez que se asigna).
    'resolucion'
  ],

  // Equipos de la oficina que corren el robot TGR (2026-10-02): la TGR rechaza
  // las conexiones del servidor, así que el robot corre en un PC de la oficina
  // que le pide trabajo a SIGSO. De su llave se guarda SOLO el hash (SHA-256),
  // como una contraseña: se muestra una vez al crearla.
  CI_ROBOT_AGENTES: [
    'agente_id', 'nombre', 'token_hash', 'creado_por', 'fecha_creacion', 'ultimo_contacto', 'activo'
  ],

  // Reporte mensual de cada departamento (2026-10-03, organigrama HomePymes):
  // el área lo prepara, su jefatura lo valida y Administración lo recibe.
  // `contenido` = lo que escribe el área (plantilla común); `resumen_auto` =
  // lo que SIGSO ya sabe del mes (matrices, tareas, solicitudes), congelado
  // al enviarlo para que lo validado no cambie después. El historial usa
  // CI_HISTORIAL con registro_id = reporte_id.
  DEP_REPORTES: [
    'reporte_id', 'depto', 'periodo', 'tipo', 'titulo', 'estado',
    'contenido', 'resumen_auto',
    'autor_email', 'fecha_envio',
    'validado_por', 'fecha_validacion', 'observacion_jefatura',
    'recibido_por', 'fecha_recepcion', 'observacion_administracion',
    'devuelto_por', 'fecha_devolucion', 'motivo_devolucion',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activa'
  ],

  // Informe de gestión del mes (2026-10-03): el consolidado que arma
  // Administración con los reportes de las áreas y sigue la cadena Finanzas
  // y Cobranzas → Analista de Control → Gerencia. `snapshot` = indicadores y
  // alertas congelados al enviarlo; `comentarios`, `aprobaciones` y
  // `decisiones` son arreglos/objetos JSON. Uno por mes.
  DEP_INFORMES: [
    'informe_id', 'periodo', 'estado', 'snapshot', 'comentarios', 'aprobaciones', 'decisiones', 'conclusion',
    'fecha_envio_finanzas', 'fecha_envio_control', 'fecha_envio_gerencia', 'cerrado_por', 'fecha_cierre',
    'devuelto_por', 'fecha_devolucion', 'motivo_devolucion',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activa'
  ],
  // Quién ocupa cada paso de la cadena que no es un área: FINANZAS (Gte. Adm.
  // y Finanzas), COBRANZAS (Enc. Facturación y Cobranzas), CONTROL (Analista
  // de Control) y GERENCIA. Administración es la lista de su departamento.
  DEP_CADENA: [
    'cadena_id', 'rol', 'usuario_email', 'creado_por', 'fecha_creacion', 'activa'
  ],

  // Agenda de los departamentos (2026-10-04): fechas clave y recordatorios.
  // Una obligación = algo que vence (IVA, Previred, cuota de convenio, LRE…)
  // con su regla de fecha, su escalera de recordatorios (cada escalón con
  // canal y mensaje) y qué pasa si no se recuerda o el cliente no responde.
  // `regla` y `escalones` son JSON. Parten como propuesta (origen PROPUESTA)
  // y las jefaturas o el superusuario las editan (origen EDITADA).
  DEP_OBLIGACIONES: [
    'obligacion_id', 'clave', 'depto', 'nombre', 'descripcion', 'tipo', 'fuente', 'regla', 'escalones',
    'sin_recordatorio', 'sin_respuesta', 'proceso', 'origen', 'orden',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activa'
  ],
  // Cada recordatorio enviado (y cada respuesta del cliente): lo que hoy se
  // manda por WhatsApp o correo y no queda en ninguna parte. `item_clave`
  // identifica al cliente (o la cuota, o la factura) dentro de la obligación
  // y el período. Una fila de respuesta usa escalon_id = 'RESPUESTA'.
  DEP_RECORDATORIOS: [
    'recordatorio_id', 'depto', 'obligacion_id', 'periodo', 'fecha_limite', 'item_clave', 'cliente_id', 'cliente_nombre',
    'escalon_id', 'canal', 'destino', 'mensaje', 'respuesta', 'nota',
    'usuario_email', 'fecha', 'activa'
  ],
  // Fechas que se agregan a mano al calendario: eventos propios (reuniones,
  // cierres) y vencimientos de obligaciones sin matriz (examen ocupacional,
  // pacto de horas extra), con sus datos para el mensaje (`datos`, JSON).
  DEP_EVENTOS: [
    'evento_id', 'depto', 'obligacion_id', 'titulo', 'fecha', 'hora', 'cliente_id', 'cliente_nombre', 'datos',
    'alcance', 'usuario_email', 'nota', 'creado_por', 'fecha_creacion', 'activa'
  ],
  // Metas propias de cada área (2026-10-04): las define la jefatura (por
  // ejemplo «visitas a terreno realizadas», meta 12 al mes) y el área anota el
  // valor de cada mes en su reporte mensual (contenido.metas del reporte).
  DEP_METAS: [
    'meta_id', 'depto', 'nombre', 'descripcion', 'unidad', 'meta', 'sentido', 'orden',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activa'
  ],

  // Preferencias de cada persona que la siguen a cualquier equipo (2026-10-05):
  // hoy, los fijados de la barra lateral (clave 'barra_fijados', valor JSON).
  PREFERENCIAS_CUENTA: ['cuenta_id', 'clave', 'valor', 'fecha_actualizacion'],

  // Portal de clientes (2026-10-07, logica/portalClientes.js): SIGSO usado por
  // HomePymes con sus contratistas. Mundo APARTE de las cuentas del personal:
  // sus propias personas (contactos, entran con RUT + clave de 6 números), sus
  // propias sesiones y su propia lista de acciones (router: ACCIONES_CLIENTE).
  // Un token de contratista nunca sirve para una acción interna, ni al revés.
  //
  // Qué clientes tienen portal, sus datos de contacto y quién los atiende en
  // cada área (encargados = JSON {RRHH: correo, ...}, siempre del equipo del área).
  PORTAL_CLIENTES: [
    'cliente_id', 'habilitado', 'correo', 'telefono', 'direccion', 'representante',
    'servicios', 'encargados', 'observaciones',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion'
  ],
  PORTAL_OBRAS: ['obra_id', 'cliente_id', 'nombre', 'comuna', 'direccion', 'activa', 'creado_por', 'fecha_creacion'],
  // Las personas del cliente que entran. rol: ADMIN (administra la cuenta) |
  // COLABORADOR. estado: INVITADO | ACTIVO | BLOQUEADO. Del PIN y de la
  // invitación solo se guarda el hash.
  PORTAL_CONTACTOS: [
    'contacto_id', 'cliente_id', 'nombre', 'rut', 'telefono', 'correo', 'cargo', 'rol', 'estado',
    'pin_hash', 'pin_salt', 'invitacion_hash', 'invitacion_expira', 'fallos', 'pausa_hasta', 'ultimo_ingreso',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion'
  ],
  PORTAL_SESIONES: ['sesion_id', 'token_hash', 'contacto_id', 'recordar', 'dispositivo', 'ip', 'creada', 'expira', 'ultimo_uso', 'revocada'],
  // Registro de ingresos y acciones (evidencia ISO). Solo se agrega: no hay
  // acción que lo edite ni lo borre.
  PORTAL_REGISTRO: ['registro_id', 'timestamp', 'cliente_id', 'contacto_id', 'actor', 'accion', 'detalle', 'ip', 'dispositivo'],
  // «Mis trabajadores»: los trabajadores del contratista (datos personales:
  // los ve el propio cliente y el personal con permiso). estado: ACTIVO |
  // TRAMITE (contrato pedido) | FINIQUITADO.
  PORTAL_TRABAJADORES: [
    'trabajador_id', 'cliente_id', 'obra_id', 'nombre', 'rut', 'cargo', 'fecha_inicio', 'fecha_termino',
    'sueldo', 'afp', 'salud', 'estado', 'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion'
  ],
  // 2026-10-08: avisos al teléfono del contratista (Web Push estándar, sin
  // servicios de terceros). Un teléfono por fila; `activa` false cuando el
  // navegador la dio de baja (404/410) o la persona salió.
  PORTAL_PUSH: ['suscripcion_id', 'cliente_id', 'contacto_id', 'endpoint', 'p256dh', 'auth', 'dispositivo', 'creada', 'ultimo_envio', 'ultimo_ok', 'fallos', 'activa'],
  // 28-12-2026: equipos (celular o computador) del PERSONAL que reciben los avisos de la
  // campana (logica/avisosTelefono.js). sesion_huella ata el equipo a su sesión.
  AVISOS_EQUIPOS: ['suscripcion_id', 'cuenta_id', 'usuario_email', 'sesion_huella', 'endpoint', 'p256dh', 'auth', 'dispositivo', 'creada', 'ultimo_envio', 'ultimo_ok', 'fallos', 'activa'],
  // Par de llaves VAPID con que el servidor firma los avisos (se crea solo la
  // primera vez; las variables de entorno VAPID_PUBLICA/VAPID_PRIVADA mandan si existen).
  PORTAL_PUSH_CLAVES: ['clave_id', 'publica', 'privada_jwk', 'creada'],
  // Quién más (aparte del super admin) administra el portal. Lo otorga solo el super admin.
  PORTAL_PERMISOS: ['permiso_id', 'usuario_email', 'permiso', 'otorgado_por', 'fecha', 'activo'],

  // Hompy, la mascota (2026-10-06, logica/hompy.js). Tipos de evento (5, los
  // definen Bárbara y Lisseth; parten como PROPUESTA), las actividades del
  // calendario y el reporte de salida a terreno de cada una (`datos`, JSON).
  HOMPY_TIPOS: [
    'tipo_id', 'nombre', 'color', 'icono', 'orden', 'origen',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activo'
  ],
  HOMPY_EVENTOS: [
    'evento_id', 'tipo_id', 'titulo', 'fecha', 'hora_inicio', 'hora_fin', 'lugar', 'direccion', 'comuna',
    'participantes', 'descripcion', 'estado', 'motivo_cancelacion', 'idea_id', 'marca_id', 'presupuesto', 'presupuesto_nota', 'preparacion',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activo'
  ],
  // El traje de Hompy (2026-10-08): cada cambio de estado anotado a mano (limpio,
  // necesita limpieza o reparación). Los reportes de salida cerrados también
  // cuentan: el estado vigente es el último de ambos (logica/hompy.js, traje_).
  HOMPY_TRAJE: ['registro_id', 'estado', 'nota', 'creado_por', 'fecha_creacion', 'activo'],
  HOMPY_SALIDAS: [
    'salida_id', 'evento_id', 'datos', 'estado', 'cerrado_por', 'fecha_cierre',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activo'
  ],
  // Estudio TikTok (Etapa 2): cada idea con su etapa y el contenido de cada
  // una en JSON (idea, diálogo, guión por escenas, producción, publicación con
  // métricas a 24 h y 7 días). `votos`: correos de quienes la apoyan.
  HOMPY_IDEAS: [
    'idea_id', 'titulo', 'etapa', 'idea', 'dialogo', 'guion', 'produccion', 'publicacion', 'votos', 'motivo_descarte', 'marca_id',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activo'
  ],
  // Marcas colaboradoras (Etapa 3): cada marca (ej. BCI) y sus colaboraciones,
  // con lo que Hompy entregó y lo que se recibió. Las actividades y videos se
  // marcan con marca_id; una colaboración puede enlazarlos (evento_ids/idea_ids, JSON).
  HOMPY_MARCAS: [
    'marca_id', 'nombre', 'rubro', 'color', 'estado', 'contacto_nombre', 'contacto_cargo', 'contacto_correo', 'contacto_telefono', 'sitio', 'notas',
    'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activo'
  ],
  HOMPY_COLABORACIONES: [
    'colab_id', 'marca_id', 'titulo', 'tipo', 'estado', 'fecha_inicio', 'fecha_fin', 'entregamos', 'recibimos', 'valor', 'resultado', 'calificacion',
    'evento_ids', 'idea_ids', 'creado_por', 'fecha_creacion', 'actualizado_por', 'fecha_actualizacion', 'activo'
  ],
  // Asistente SIGSO (2026-11-11, logica/asistente.js): una fila por pregunta,
  // SOLO el consumo (no el texto de la pregunta): tope diario y costo del mes.
  ASISTENTE_USO: [
    'uso_id', 'fecha', 'dia', 'cuenta_id', 'email', 'modelo',
    'tokens_entrada', 'tokens_salida', 'tokens_cache_lectura', 'tokens_cache_escritura',
    'herramientas', 'costo_usd', 'ms', 'error'
  ],
  // % DE CUMPLIMIENTO DE JEFATURAS (2026-12-14, logica/cumplimientoJefaturas.js;
  // el cálculo vive en cumplimientoJefaturasMotor.js). Reemplaza a Minutas.
  // Quién está en el módulo y quién tiene tarjeta. El EQUIPO no se guarda
  // aquí: sale del organigrama de SIGSO (JEFATURAS + áreas), una sola fuente.
  CMP_PERSONAS: [
    'persona_email', 'nombre', 'cargo', 'area', 'empresa', 'es_jefatura', 'orden', 'nota', 'activo',
    'actualizado_por', 'actualizado_en',
    // 2026-12-20: ficha de Calidad › Personas (SGC_PERSONAS.persona_id) de donde sale su descriptor de cargo.
    'sgc_persona_id',
    // 2026-12-20: funciones del descriptor que se decidió no programar (deberes generales, eventuales): [clave].
    'funciones_no_programadas'
  ],
  // Un compromiso existe UNA vez (regla 8). `responsables` = [correo] (1 o 2
  // principales), `apoyos` = [correo|nombre]. `estado` es un caché que
  // recalcula el motor (proceso diario y cada cambio); la verdad son las fechas.
  // `fecha_limite` = la vigente; las anteriores quedan en CMP_REPROGRAMACIONES.
  CMP_COMPROMISOS: [
    'compromiso_id', 'codigo', 'texto', 'detalle', 'origen_tipo', 'origen_ref', 'responsables', 'apoyos',
    'plazo_texto', 'fecha_limite', 'fecha_limite_original', 'estado', 'avance_en', 'fecha_cierre_real', 'cerrado_por',
    'anulado_en', 'anulado_por', 'anulado_motivo', 'relacionado_con', 'bloqueo_de',
    'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en', 'activa',
    // 2026-12-17: 'fija' (creada por una plantilla de CMP_PLANTILLAS_FIJAS) o '' (variable).
    // ocurrencia = la fecha que le tocó; (plantilla_id, ocurrencia) no se repite.
    'tipo', 'plantilla_id', 'ocurrencia',
    // 2026-12-21: reinicio por falta de prueba. cierre_previo = el cierre que
    // tenía; si sube la prueba hasta regularizar_hasta, recupera ese cierre.
    'cierre_previo', 'regularizar_hasta'
  ],
  // Avances y evidencias de cierre (archivo, enlace o comentario verificable).
  // Una evidencia objetada antes del corte reabre el compromiso.
  CMP_EVIDENCIAS: [
    'evidencia_id', 'compromiso_id', 'tipo', 'contenido', 'es_cierre', 'subido_por', 'subido_en',
    'objetada_por', 'objetada_en', 'objecion_motivo'
  ],
  CMP_REPROGRAMACIONES: [
    'reprogramacion_id', 'compromiso_id', 'numero', 'fecha_anterior', 'fecha_nueva', 'motivo', 'estado',
    'solicitado_por', 'solicitado_en', 'resuelto_por', 'resuelto_en', 'motivo_rechazo'
  ],
  // «Bloqueado por» (regla 7): lo marca el responsable, lo valida el administrador.
  CMP_BLOQUEOS: [
    'bloqueo_id', 'compromiso_id', 'responsable_email', 'bloqueado_por_email', 'motivo', 'estado',
    'marcado_en', 'resuelto_por', 'resuelto_en', 'compromiso_trasladado_id'
  ],
  // Catálogo de funciones recurrentes y lo realizado (etapa 2; las tablas ya existen).
  CMP_FUNCIONES: [
    'funcion_id', 'persona_email', 'nombre', 'descripcion', 'frecuencia', 'meta', 'unidad', 'dia_semana',
    'fuente_dato', 'aprobada_por_director', 'vigente_desde', 'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en', 'activa'
  ],
  CMP_REGISTROS_FUNCION: [
    'registro_id', 'funcion_id', 'persona_email', 'periodo_id', 'cantidad', 'evidencia', 'registrado_por', 'registrado_en', 'activa'
  ],
  // Tareas fijas (2026-12-17, reunión de jefaturas 15-12, D1 A y D3 A): una
  // plantilla por tarea que se repite con fecha (regla: dia_mes | ultimo_habil |
  // dia_habil | semanal; dia = N; ajuste = antes | despues | ninguno). La carga
  // el administrador desde el descriptor de cargo y la aprueba el Director;
  // solo las APROBADAS crean tareas, cada mes, con su fecha.
  CMP_PLANTILLAS_FIJAS: [
    'plantilla_id', 'persona_email', 'texto', 'detalle', 'regla', 'dia', 'ajuste', 'vigente_desde', 'vigente_hasta',
    'fuente', 'estado', 'aprobada_por', 'aprobada_en', 'motivo_rechazo', 'baja_motivo',
    'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en', 'activa',
    // 2026-12-20: funciones del descriptor que cubre esta actividad: [clave] (ver claveFuncion_).
    'funciones_origen'
  ],
  // Quincenas cerradas (congeladas) y sus resultados reproducibles (detalle_json).
  CMP_PERIODOS: ['periodo_id', 'inicio', 'fin', 'estado', 'config_id', 'cuadratura', 'cerrado_por', 'cerrado_en'],
  CMP_RESULTADOS: [
    'resultado_id', 'periodo_id', 'persona_email', 'pct_compromisos', 'pct_funciones', 'pct_equipo', 'pct_total',
    'pct_total_mostrado', 'semaforo', 'sin_medicion', 'n', 'detalle_json', 'calculado_en',
    'pct_fijas', 'pct_variables'
  ],
  // Parámetros del cálculo por versión: aplica desde la quincena `vigente_desde`.
  CMP_CONFIG: ['config_id', 'vigente_desde', 'valores', 'nota', 'aprobado_por_director', 'creado_por', 'creado_en'],
  // Ajustes del módulo: director_email, administradores (JSON de correos).
  CMP_AJUSTES: ['clave', 'valor', 'actualizado_por', 'actualizado_en'],
  // Bitácora (5.10): todo cambio de estado, fecha, responsable o configuración.
  CMP_BITACORA: ['bitacora_id', 'entidad', 'entidad_id', 'accion', 'antes', 'despues', 'por', 'en'],

  // Checklist (23-12-2026, logica/checklist.js): listas de puntos con dos checks
  // (hecho y probado) y su seguimiento. estado: PENDIENTE | EN_CURSO | POR_PROBAR | LISTO | DESCARTADO.
  CHK_LISTAS: ['lista_id', 'nombre', 'descripcion', 'activa', 'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en'],
  CHK_ITEMS: [
    'item_id', 'lista_id', 'orden', 'numero', 'titulo', 'tema', 'ubicacion', 'tipo', 'problema', 'propuesta', 'prioridad', 'fase',
    'origen', 'afecta', 'tickets', 'relacionada', 'responsable', 'fecha_compromiso', 'observaciones', 'estado',
    'hecho_por', 'hecho_en', 'probado_por', 'probado_en', 'activo', 'creado_por', 'creado_en', 'actualizado_por', 'actualizado_en',
    // Detenida: una marca sobre la etapa (sigue «En curso», pero espera algo). Vacío = no está detenida.
    'detenida_motivo', 'detenida_en', 'detenida_por'
  ],
  CHK_SEGUIMIENTO: ['seguimiento_id', 'item_id', 'lista_id', 'tipo', 'texto', 'estado_antes', 'estado_despues', 'por', 'en',
    // adjuntos: JSON con links, fotos y archivos. anulado: lo quitó quien lo escribió (queda el rastro).
    'adjuntos', 'anulado_en', 'anulado_por'],

  // Respaldo documental (v17, logica/respaldoDocumental.js): el equipo pide
  // documentos a un cliente del maestro (CAT_CLIENTES) para un período y le manda
  // un enlace sin clave (documentos.html#t=…); el cliente sube y envía.
  // Tipos de documento que se pueden pedir (catálogo editable; parte sembrado).
  // v18: respuesta_tipo ('' | SINO | MONTO | TEXTO) es cómo contesta el cliente la
  // pregunta; grupo ordena el expediente del cliente; eliminado = borrado lógico.
  RD_TIPOS: [
    'tipo_id', 'nombre', 'ayuda', 'pregunta', 'orden', 'activo', 'creado_por', 'fecha_creacion',
    'respuesta_tipo', 'grupo', 'eliminado', 'actualizado_por', 'actualizado_en'
  ],
  // v18: plantillas editables (antes fijas en el código). tipos = JSON [{tipo_id, obligatorio}].
  RD_PLANTILLAS: ['plantilla_id', 'nombre', 'tipos', 'orden', 'activo', 'eliminado', 'creado_por', 'fecha_creacion', 'actualizado_por', 'actualizado_en'],
  // v18: ajustes del módulo y marcas de migraciones que corren una sola vez.
  RD_CONFIG: ['clave', 'valor', 'actualizado_por', 'actualizado_en'],
  // Un pedido = un cliente + un período. estado: ENVIADO | ABIERTO | EN_CURSO |
  // RECIBIDO | OBSERVADO | CERRADO | ANULADO («vencido» se calcula con vence_en).
  // cliente_* es la foto del maestro al crear (el pedido no cambia si el maestro cambia).
  RD_PEDIDOS: [
    'pedido_id', 'folio', 'cliente_id', 'cliente_nombre', 'cliente_rut', 'cliente_correo', 'cliente_telefono',
    'periodo', 'periodo_txt', 'mensaje', 'token', 'estado', 'fecha_limite', 'vence_en',
    'creado_por', 'creado_por_nombre', 'fecha_creacion', 'primera_apertura', 'ultima_actividad', 'enviado_en', 'envios',
    'remitente_nombre', 'remitente_contacto', 'comentario', 'cerrado_por', 'fecha_cierre', 'actualizado_en',
    'cliente_fuera_base', 'carpeta_r2', 'ultimo_recordatorio',
    // v19: el cliente ve el departamento que pide, no el nombre de la persona.
    'departamento'
  ],
  // Lo pedido en cada pedido (copia del tipo al crear). estado: PENDIENTE |
  // SUBIDO | SIN_MOVIMIENTO | OBSERVADO | APROBADO. respuesta: SI | NO | ''.
  RD_ITEMS: [
    'item_id', 'pedido_id', 'tipo_id', 'nombre', 'ayuda', 'pregunta', 'obligatorio', 'orden', 'estado',
    'sin_movimiento', 'respuesta', 'nota_cliente', 'observacion', 'revisado_por', 'fecha_revision',
    'respuesta_tipo', 'grupo'
  ],
  // Cada archivo. llave: la del enlace /v1/respaldo/archivo/<id>?k= (solo el equipo
  // la recibe). revision: '' | APROBADO | OBSERVADO. eliminado: el cliente lo quitó.
  RD_ARCHIVOS: [
    'archivo_id', 'pedido_id', 'item_id', 'cliente_id', 'nombre_original', 'nombre_ordenado', 'mime', 'bytes',
    'sha256', 'clave_subida', 'llave', 'subido_en', 'ip', 'dispositivo', 'revision', 'observacion', 'revisado_por', 'eliminado'
  ],
  // Bitácora del pedido (evidencia): solo se agrega, ninguna acción la edita.
  RD_REGISTRO: ['registro_id', 'timestamp', 'pedido_id', 'actor', 'accion', 'detalle', 'ip', 'dispositivo']
};

// Crea la organización por defecto si todavía no existe ninguna, y le
// asigna organizacion_id a cualquier fila de CUENTAS_PORTAL/CAT_EMPRESAS
// que todavía no lo tenga (columna recién agregada, o cuenta creada antes
// de este incremento). Nunca pisa un organizacion_id ya asignado -- sigue
// siendo seguro de correr en un mundo con más de una organización más
// adelante, porque solo toca filas realmente sin asignar.
//
// USUARIOS (identidad legada de Google) NO recibe organizacion_id a
// propósito: ya está decidido retirarla (Fase 4 de la migración a Node) --
// sumarle capacidad nueva a una tabla que se va a borrar sería trabajo
// perdido.
function asegurarOrganizacionPorDefecto_(db) {
  const organizaciones = leerFilas_(db, 'ORGANIZACIONES', COLUMNAS.ORGANIZACIONES);
  if (!organizaciones.some((o) => o.organizacion_id === ORGANIZACION_POR_DEFECTO_ID)) {
    agregarFila_(db, 'ORGANIZACIONES', {
      organizacion_id: ORGANIZACION_POR_DEFECTO_ID,
      nombre: 'HomePymes / Asesorías Integrales AyS SpA',
      activo: true,
      creado_en: new Date().toISOString()
    });
  }

  [['CUENTAS_PORTAL', 'cuenta_id'], ['CAT_EMPRESAS', 'empresa_id']].forEach(([hoja, idCampo]) => {
    leerFilas_(db, hoja, COLUMNAS[hoja])
      .filter((fila) => !fila.organizacion_id)
      .forEach((fila) => actualizarFilaPorId_(db, hoja, idCampo, fila[idCampo], { organizacion_id: ORGANIZACION_POR_DEFECTO_ID }));
  });
}

// Siembra el Directorio de Personas (ver la nota de la tabla arriba) desde
// las dos fuentes que hoy tienen datos de personas: CUENTAS_PORTAL (login,
// la identidad de acá en adelante) y SGC_PERSONAS (que trae el RUT y el
// cargo real). Idempotente y NO destructiva: solo inserta a quien todavía
// no está representado (por RUT o por alguno de sus correos) y nunca pisa
// una fila ya existente -- así corre segura en cada arranque, y una fila
// enriquecida a mano en una fase futura no se sobrescribe.
//
// Regla de deduplicación (RUT = llave natural, decisión del dueño): dos
// filas con el mismo RUT son la MISMA persona (esto colapsa el caso real de
// una persona con dos cargos en SGC_PERSONAS en UNA sola entrada del
// directorio). Sin RUT, se deduplica por correo normalizado.
//
// USUARIOS (identidad legada de Google) NO se usa como fuente a propósito:
// ya está decidido retirarla; todo el personal real vive en CUENTAS_PORTAL/
// SGC_PERSONAS. Una persona referenciada solo por un correo que no está en
// ninguna de las dos simplemente no se resuelve (el llamador muestra el
// correo crudo) -- degradación elegante, no un error.
function normalizarRutDir_(rut) {
  return String(rut || '').replace(/[.\-\s]/g, '').toUpperCase();
}
function normalizarEmailDir_(email) {
  return String(email || '').trim().toLowerCase();
}
function esVerdaderoDir_(v) { return v === true || v === 'TRUE' || v === 1; }
function parsearListaDir_(valor) {
  if (Array.isArray(valor)) return valor;
  if (!valor) return [];
  try { const l = JSON.parse(valor); return Array.isArray(l) ? l : []; } catch (err) { return []; }
}

// Primer nombre sin tildes ni mayúsculas: "Valentina Paz Macarena Caballero" y
// "Valentina Caballero" son la misma persona; "Bárbara Álvarez" no.
function primerNombreDir_(nombre) {
  let s = String(nombre || '').trim().toLowerCase();
  if (typeof s.normalize === 'function') s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s.split(/\s+/)[0] || '';
}

function asegurarDirectorioPersonas_(db) {
  const existentes = leerFilas_(db, 'DIRECTORIO_PERSONAS', COLUMNAS.DIRECTORIO_PERSONAS);
  const rutsVistos = new Set();
  const nombrePorRut = {};
  const emailsVistos = new Set();
  existentes.forEach((p) => {
    const r = normalizarRutDir_(p.rut);
    if (r) { rutsVistos.add(r); nombrePorRut[r] = p.nombre; }
    parsearListaDir_(p.emails).forEach((e) => { const n = normalizarEmailDir_(e); if (n) emailsVistos.add(n); });
  });

  // Índice correo->RUT desde SGC_PERSONAS, para enriquecer las cuentas con su
  // RUT real (CUENTAS_PORTAL no guarda RUT).
  const sgc = leerFilas_(db, 'SGC_PERSONAS', COLUMNAS.SGC_PERSONAS);
  const rutPorEmailSgc = {};
  sgc.forEach((s) => {
    const email = normalizarEmailDir_(s.usuario_email);
    if (email && s.rut && !rutPorEmailSgc[email]) rutPorEmailSgc[email] = s.rut;
  });

  const ahora = new Date().toISOString();
  function insertar_(fila) {
    agregarFila_(db, 'DIRECTORIO_PERSONAS', Object.assign({
      persona_id: crypto.randomUUID(), organizacion_id: ORGANIZACION_POR_DEFECTO_ID,
      nombre: '', rut: '', emails: '[]', cargo_principal: '', empresa_id: '',
      tiene_cuenta: false, activa: true, origen: '', creado_en: ahora, actualizado_en: ahora
    }, fila));
    const r = normalizarRutDir_(fila.rut);
    if (r) { rutsVistos.add(r); if (!nombrePorRut[r]) nombrePorRut[r] = fila.nombre; }
    parsearListaDir_(fila.emails).forEach((e) => { const n = normalizarEmailDir_(e); if (n) emailsVistos.add(n); });
  }

  // 1) Cuentas con login: una persona por cuenta (identidad de acá en
  //    adelante). Se enriquece con el RUT de SGC_PERSONAS si alguno de sus
  //    correos hace match. Se siembran activas E inactivas para que los
  //    registros históricos (evaluaciones viejas, etc.) también resuelvan.
  leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL).forEach((c) => {
    const emails = parsearListaDir_(c.emails);
    const normalizados = emails.map(normalizarEmailDir_).filter(Boolean);
    if (!normalizados.length) return;
    if (normalizados.some((e) => emailsVistos.has(e))) return;
    let rut = '';
    for (const e of normalizados) { if (rutPorEmailSgc[e]) { rut = rutPorEmailSgc[e]; break; } }
    if (rut && rutsVistos.has(normalizarRutDir_(rut))) {
      // Mismo RUT y mismo nombre: es la misma persona, ya está.
      if (primerNombreDir_(nombrePorRut[normalizarRutDir_(rut)]) === primerNombreDir_(c.nombre)) return;
      // Mismo RUT con OTRO nombre es un error de datos (caso real en producción:
      // dos personas con el mismo RUT en Calidad → Personas). Una cuenta con
      // login siempre es una persona real: entra igual, sin RUT, para que se
      // la pueda encontrar y asignar. El RUT se corrige en Calidad.
      rut = '';
    }
    insertar_({
      organizacion_id: c.organizacion_id || ORGANIZACION_POR_DEFECTO_ID,
      nombre: c.nombre || normalizados[0], rut: rut || '',
      emails: JSON.stringify(emails), cargo_principal: c.cargo || '',
      empresa_id: c.empresa_id || '', tiene_cuenta: true,
      activa: esVerdaderoDir_(c.activo), origen: 'CUENTAS_PORTAL'
    });
  });

  // 2) Personas del SGC SIN cuenta de login (colaboradores externos, etc.):
  //    una por RUT (colapsa el multi-cargo). Si ya se representó por correo
  //    en el paso 1, se omite.
  sgc.forEach((s) => {
    const email = normalizarEmailDir_(s.usuario_email);
    const rut = normalizarRutDir_(s.rut);
    if (email && emailsVistos.has(email)) return;
    if (rut && rutsVistos.has(rut)) return;
    if (!email && !rut) return;
    insertar_({
      nombre: s.nombre || email, rut: s.rut || '',
      emails: email ? JSON.stringify([s.usuario_email]) : '[]',
      cargo_principal: s.cargo || '', empresa_id: '', tiene_cuenta: false,
      activa: esVerdaderoDir_(s.activa), origen: 'SGC_PERSONAS'
    });
  });
}

function asegurarEsquema(db) {
  Object.keys(COLUMNAS).forEach((hoja) => {
    asegurarTabla_(db, hoja, COLUMNAS[hoja]);
    asegurarColumnas_(db, hoja, COLUMNAS[hoja]);
  });
  asegurarOrganizacionPorDefecto_(db);
  asegurarDirectorioPersonas_(db);
}

module.exports = { COLUMNAS, asegurarEsquema, ORGANIZACION_POR_DEFECTO_ID, asegurarDirectorioPersonas_ };
