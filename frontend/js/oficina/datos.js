// Oficina virtual de HomePymes — distribución real (plano a mano del dueño, 26-11):
//  1 Administración de Plataformas · 2 Jefaturas · 3 Operativo RR.HH. y Contabilidad
//  4 Sala de reuniones · 5 Podcast «Vida de Contratistas» · 6 Baño de hombres
//  7 Prevención · 8 Comedor · 9 Recepción · 10 Almacén · 11 Salida
// Cargos, cuántas personas y si son hombres o mujeres: lo dijo el dueño.
// NOMBRES aún no: cada persona muestra su cargo hasta conectar con SIGSO
// (SGC_PERSONAS + SGC_DESCRIPTORES). Descriptores y comunicaciones: de ejemplo.
// Al lado, RLD (2026-12-07): salas rld_* y su equipo (los nombres llegan desde SIGSO).
window.OFICINA = {
  empresa: 'HomePymes y RLD',
  salas: [
    { id: 'recepcion', n: 9, nombre: 'Recepción', color: '#e9a23b',
      que_hace: 'Es lo primero que se ve al entrar por la salida. Aquí está la Gerencia de Facturación y Cobranzas: recibe a clientes y visitas, emite las facturas y sigue los pagos hasta que entran.',
      procesos: ['Atención de visitas', 'Facturación', 'Cobranza'],
      comunica: [
        { con: 'jefaturas', dir: 'sale', que: 'Facturas emitidas y estado de la cobranza', canal: 'SIGSO · Finanzas' },
        { con: 'operativo', dir: 'sale', que: 'Facturas y pagos recibidos para contabilizar', canal: 'SIGSO + carpeta del mes' },
        { con: 'plataformas', dir: 'entra', que: 'Altas y bajas de clientes en las plataformas, para facturar', canal: 'SIGSO · Solicitudes' }
      ] },
    { id: 'reuniones', n: 4, nombre: 'Sala de reuniones', color: '#64748b',
      que_hace: 'Sala con puertas correderas de vidrio, junto a la recepción. Aquí se hacen las reuniones con clientes, la coordinación del equipo y la revisión por la dirección.',
      procesos: ['Reuniones con clientes', 'Coordinación semanal', 'Revisión por la dirección'],
      comunica: [
        { con: 'jefaturas', dir: 'entra', que: 'Convocan y fijan la tabla', canal: 'Reunión presencial' }
      ] },
    { id: 'operativo', n: 3, nombre: 'Operativo RR.HH. y Contabilidad', color: '#0f766e',
      que_hace: 'El día a día de las personas y los números: contratos, remuneraciones, vacaciones y permisos (RR.HH.), y el registro contable de compras, ventas e impuestos (Contabilidad).',
      procesos: ['Contratos y remuneraciones', 'Vacaciones y permisos', 'Registro contable', 'F29 mensual'],
      comunica: [
        { con: 'jefaturas', dir: 'sale', que: 'Liquidaciones y cierre contable para aprobar', canal: 'SIGSO · Agenda de RR.HH. y Contabilidad' },
        { con: 'recepcion', dir: 'entra', que: 'Facturas y pagos recibidos', canal: 'SIGSO + carpeta del mes' },
        { con: 'prevencion', dir: 'sale', que: 'Personas que ingresan, para su inducción', canal: 'WhatsApp + SIGSO' },
        { con: 'almacen', dir: 'sale', que: 'Carpetas y respaldos del mes', canal: 'Carpetas físicas' }
      ] },
    { id: 'jefaturas', n: 2, nombre: 'Jefaturas', color: '#c2410c',
      que_hace: 'Aquí trabajan la Gerencia de Administración y Finanzas y la Encargada de Administración. Aprueban pagos y remuneraciones, revisan la caja y ordenan las prioridades de cada área. Además, apoyan como asistentes de cámara en el podcast.',
      procesos: ['Aprobación de pagos', 'Flujo de caja', 'Prioridades de las áreas', 'Apoyo al podcast'],
      comunica: [
        { con: 'operativo', dir: 'entra', que: 'Liquidaciones y cierre contable para aprobar', canal: 'SIGSO · Agenda de RR.HH. y Contabilidad' },
        { con: 'recepcion', dir: 'entra', que: 'Facturas emitidas y estado de la cobranza', canal: 'SIGSO · Finanzas' },
        { con: 'prevencion', dir: 'entra', que: 'Reporte mensual de seguridad', canal: 'SIGSO · Reporte' },
        { con: 'plataformas', dir: 'sale', que: 'Prioridades de clientes y plataformas', canal: 'Reunión + WhatsApp' },
        { con: 'podcast', dir: 'sale', que: 'Apoyo como asistentes de cámara en las grabaciones', canal: 'En persona' }
      ] },
    { id: 'plataformas', n: 1, nombre: 'Administración de Plataformas', color: '#7c3aed',
      que_hace: 'Administra las plataformas que usan los clientes: crea y da de baja cuentas, carga documentos, revisa que la información esté al día y responde dudas de uso.',
      procesos: ['Altas y bajas de clientes', 'Carga de documentos', 'Soporte a clientes'],
      comunica: [
        { con: 'jefaturas', dir: 'entra', que: 'Prioridades de clientes y plataformas', canal: 'Reunión + WhatsApp' },
        { con: 'recepcion', dir: 'sale', que: 'Altas y bajas de clientes en las plataformas, para facturar', canal: 'SIGSO · Solicitudes' }
      ] },
    { id: 'almacen', n: 10, nombre: 'Almacén', color: '#78716c',
      que_hace: 'Al fondo del pasillo. Guarda insumos de oficina, equipos y las carpetas en papel que hay que conservar.',
      procesos: ['Insumos', 'Archivo en papel'],
      comunica: [ { con: 'operativo', dir: 'entra', que: 'Carpetas y respaldos del mes', canal: 'Carpetas físicas' } ] },
    { id: 'podcast', n: 5, nombre: 'Podcast «Vida de Contratistas»', color: '#db2777',
      que_hace: 'Estudio de grabación del podcast «Vida de Contratistas: historias de los que construyen Chile». El entrevistador y un contratista invitado conversan en la mesa de madera, frente a la pantalla con el logo; las dos jefaturas ayudan como asistentes de cámara. De aquí salen los capítulos y los reels para redes.',
      procesos: ['Grabación de capítulos', 'Reels para redes'],
      comunica: [
        { con: 'jefaturas', dir: 'entra', que: 'Apoyo como asistentes de cámara en las grabaciones', canal: 'En persona' }
      ] },
    { id: 'bano', n: 6, nombre: 'Baño de hombres', color: '#94a3b8', que_hace: 'Servicios higiénicos de hombres.', procesos: [], comunica: [] },
    { id: 'prevencion', n: 7, nombre: 'Prevención de Riesgos', color: '#ea580c',
      que_hace: 'Cuida la seguridad de los trabajadores y contratistas: inducciones, charlas, investigación de accidentes y la documentación con la mutual y la SEREMI.',
      procesos: ['Inducción de seguridad', 'Charlas', 'Investigación de accidentes', 'Mutual / SEREMI'],
      comunica: [
        { con: 'operativo', dir: 'entra', que: 'Personas que ingresan, para su inducción', canal: 'WhatsApp + SIGSO' },
        { con: 'jefaturas', dir: 'sale', que: 'Reporte mensual de seguridad', canal: 'SIGSO · Reporte' }
      ] },
    { id: 'comedor', n: 8, nombre: 'Comedor', color: '#a16207',
      que_hace: 'Espacio común para colaciones y café, junto a la recepción. Desde aquí se entra al baño de mujeres y al espacio de los basureros.', procesos: ['Colación', 'Pausas'], comunica: [] },
    { id: 'banom', n: 8.1, nombre: 'Baño de mujeres', color: '#c084a8', que_hace: 'Servicios higiénicos de mujeres. Se entra desde el comedor.', procesos: [], comunica: [] },
    { id: 'basura', n: 8.2, nombre: 'Basureros', color: '#4d7c0f', que_hace: 'Espacio donde están los basureros y los útiles de aseo, al fondo del comedor.', procesos: [], comunica: [] },

    // ---- RLD, la empresa de al lado (2026-12-07, plano de evacuación + videos del dueño) ----
    // Oficina 1 Control y Gestión y Comercial · 2 Tecnología e Innovación · 3 Operaciones · 4 Gerencia.
    { id: 'rld_control', n: 'R1', empresa: 'RLD', nombre: 'RLD · Control y Gestión y Comercial', color: '#0f766e',
      que_hace: 'Oficina 1 de RLD, la más grande y junto a la escalera. Aquí se controla la gestión (indicadores, avance y cumplimiento de los servicios) y trabaja el área comercial, que cotiza y cierra con los clientes. Tiene la mesa de reuniones con la TV.',
      procesos: ['Control de gestión', 'Indicadores', 'Cotizaciones', 'Ventas y seguimiento de clientes'],
      comunica: [
        { con: 'rld_gerencia', dir: 'sale', que: 'Indicadores de gestión y estado de las ventas', canal: 'Reunión + informe' },
        { con: 'rld_operaciones', dir: 'sale', que: 'Servicios vendidos para coordinar su ejecución', canal: 'WhatsApp + correo' },
        { con: 'rld_tecnologia', dir: 'entra', que: 'Plataformas y reportes para el control', canal: 'En persona' }
      ] },
    { id: 'rld_tecnologia', n: 'R2', empresa: 'RLD', nombre: 'RLD · Tecnología e Innovación', color: '#2563eb',
      que_hace: 'Oficina 2 de RLD. Desarrolla y mantiene las plataformas y herramientas digitales de la empresa (como Gestión Integral) y busca mejoras para los clientes.',
      procesos: ['Desarrollo de plataformas', 'Soporte tecnológico', 'Innovación'],
      comunica: [
        { con: 'rld_control', dir: 'sale', que: 'Plataformas y reportes para el control', canal: 'En persona' },
        { con: 'rld_gerencia', dir: 'entra', que: 'Prioridades y proyectos nuevos', canal: 'Reunión' },
        { con: 'rld_operaciones', dir: 'sale', que: 'Herramientas para el trabajo en terreno', canal: 'Plataforma' }
      ] },
    { id: 'rld_operaciones', n: 'R3', empresa: 'RLD', nombre: 'RLD · Operaciones', color: '#b45309',
      que_hace: 'Oficina 3 de RLD, al fondo del pasillo. Administra las operaciones: coordina los servicios vendidos, al personal y lo que se hace en terreno. Aquí también está la practicante del área.',
      procesos: ['Coordinación de servicios', 'Programación del personal', 'Seguimiento en terreno'],
      comunica: [
        { con: 'rld_control', dir: 'entra', que: 'Servicios vendidos para coordinar su ejecución', canal: 'WhatsApp + correo' },
        { con: 'rld_gerencia', dir: 'sale', que: 'Estado de las operaciones', canal: 'Reunión + WhatsApp' },
        { con: 'rld_tecnologia', dir: 'entra', que: 'Herramientas para el trabajo en terreno', canal: 'Plataforma' }
      ] },
    { id: 'rld_gerencia', n: 'R4', empresa: 'RLD', nombre: 'RLD · Gerencia General', color: '#7f1d1d',
      que_hace: 'Oficina 4 de RLD, al final del pasillo. Aquí trabaja el Gerente General: fija el rumbo de la empresa, revisa los resultados y recibe a clientes en los sillones.',
      procesos: ['Dirección de la empresa', 'Revisión de resultados', 'Relación con clientes'],
      comunica: [
        { con: 'rld_control', dir: 'entra', que: 'Indicadores de gestión y estado de las ventas', canal: 'Reunión + informe' },
        { con: 'rld_operaciones', dir: 'entra', que: 'Estado de las operaciones', canal: 'Reunión + WhatsApp' },
        { con: 'rld_tecnologia', dir: 'sale', que: 'Prioridades y proyectos nuevos', canal: 'Reunión' }
      ] },
    { id: 'rld_comedor', empresa: 'RLD', nombre: 'RLD · Comedor', color: '#a16207',
      que_hace: 'Comedor y cocina de RLD: mueble con cubierta de mármol, dispensador de agua y una mesa junto a la ventana.', procesos: ['Colación', 'Pausas'], comunica: [] },
    { id: 'rld_banos', empresa: 'RLD', nombre: 'RLD · Baños', color: '#94a3b8', que_hace: 'Baños de RLD, junto a la escalera. Afuera, en la esquina, está el punto de gas.', procesos: [], comunica: [] },
    { id: 'rld_bodega', empresa: 'RLD', nombre: 'RLD · Bodega', color: '#78716c', que_hace: 'Bodega de RLD, al lado de la escalera: insumos, equipos y archivo.', procesos: ['Insumos', 'Archivo'], comunica: [] },
    { id: 'rld_escalera', empresa: 'RLD', nombre: 'RLD · Escalera (salida de emergencia)', color: '#16a34a',
      que_hace: 'Entrada y salida de emergencia de RLD. Las flechas verdes del pasillo llevan a esta escalera; afuera está la zona de seguridad.', procesos: ['Evacuación'], comunica: [] }
  ],

  // genero: 'f' mujer, 'm' hombre (lo indicó el dueño). tarea = lo que dice su globo.
  personas: [
    { id: 'p9', genero: 'f', nombre: 'Gerenta de Facturación y Cobranzas', cargo: 'Gerenta de Facturación y Cobranzas', sala: 'recepcion', jefatura: null, tarea: 'Emitiendo las facturas del mes',
      descriptor: { objetivo: 'Que todo lo vendido se facture a tiempo y se cobre.',
        funciones: ['Recibir a clientes y visitas', 'Emitir facturas', 'Seguir la cobranza hasta el pago', 'Informar el estado de la cobranza a jefaturas'],
        responsabilidades: ['Facturación al día', 'Cartera vencida bajo control'],
        habilidades: ['Atención al cliente', 'Facturación electrónica', 'Seguimiento'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p2a', genero: 'f', nombre: 'Gerenta de Administración y Finanzas', cargo: 'Gerenta de Administración y Finanzas', sala: 'jefaturas', jefatura: null, tarea: 'Revisando el flujo de caja',
      descriptor: { objetivo: 'Mantener las finanzas y la administración ordenadas para que la empresa opere.',
        funciones: ['Aprobar pagos y remuneraciones', 'Revisar el flujo de caja', 'Fijar prioridades de las áreas', 'Apoyar como asistente de cámara en el podcast'],
        responsabilidades: ['Caja disponible', 'Pagos dentro de plazo'],
        habilidades: ['Finanzas', 'Liderazgo', 'Criterio'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p2b', genero: 'f', nombre: 'Encargada de Administración', cargo: 'Encargada de Administración', sala: 'jefaturas', jefatura: 'p2a', tarea: 'Aprobando las liquidaciones',
      descriptor: { objetivo: 'Coordinar la administración diaria y al equipo operativo.',
        funciones: ['Revisar el trabajo de RR.HH. y Contabilidad', 'Coordinar con prevención y plataformas', 'Apoyar como asistente de cámara en el podcast'],
        responsabilidades: ['Procesos administrativos al día'],
        habilidades: ['Organización', 'Coordinación'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p3a', genero: 'f', nombre: 'Asistente de Contabilidad', cargo: 'Asistente de Contabilidad', sala: 'operativo', jefatura: 'p2b', tarea: 'Cuadrando el F29 del mes',
      descriptor: { objetivo: 'Registrar la contabilidad del mes completa y respaldada.',
        funciones: ['Registrar compras y ventas', 'Preparar el F29', 'Archivar respaldos'],
        responsabilidades: ['Registro contable al día'],
        habilidades: ['Contabilidad', 'Planillas', 'Rigurosidad'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p3b', genero: 'f', nombre: 'Asistente de RR.HH.', cargo: 'Asistente de RR.HH.', sala: 'operativo', jefatura: 'p2b', tarea: 'Calculando remuneraciones',
      descriptor: { objetivo: 'Apoyar la gestión de personas: contratos, remuneraciones y permisos.',
        funciones: ['Preparar contratos y anexos', 'Calcular remuneraciones', 'Registrar vacaciones y permisos'],
        responsabilidades: ['Carpetas del personal completas'],
        habilidades: ['Legislación laboral', 'Orden', 'Confidencialidad'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p3c', genero: 'f', nombre: 'Asistente de RR.HH. (2)', cargo: 'Asistente de RR.HH.', sala: 'operativo', jefatura: 'p2b', tarea: 'Registrando vacaciones',
      descriptor: { objetivo: 'Apoyar la gestión de personas: contratos, remuneraciones y permisos.',
        funciones: ['Preparar contratos y anexos', 'Calcular remuneraciones', 'Registrar vacaciones y permisos'],
        responsabilidades: ['Carpetas del personal completas'],
        habilidades: ['Legislación laboral', 'Orden', 'Confidencialidad'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p1', genero: 'f', nombre: 'Practicante de Plataformas', cargo: 'Practicante · Administración de Plataformas', sala: 'plataformas', jefatura: 'p2b', tarea: 'Creando la cuenta de un cliente',
      descriptor: { objetivo: 'Mantener al día las plataformas que usan los clientes.',
        funciones: ['Crear y dar de baja cuentas', 'Cargar documentos', 'Responder dudas de uso'],
        responsabilidades: ['Plataformas al día'],
        habilidades: ['Herramientas digitales', 'Orden', 'Atención al cliente'],
        nivel_educacional: 'Estudiante en práctica', experiencia: 'Práctica profesional' } },
    { id: 'p5a', genero: 'm', nombre: 'Entrevistador', cargo: 'Entrevistador · Vida de Contratistas', sala: 'podcast', jefatura: null, tarea: 'Grabando el capítulo', audifonos: true,
      descriptor: { objetivo: 'Conducir las conversaciones del podcast con los contratistas.',
        funciones: ['Preparar las preguntas', 'Conducir la entrevista', 'Revisar los cortes para reels'],
        responsabilidades: ['Un capítulo por grabación'],
        habilidades: ['Comunicación', 'Escucha', 'Conocimiento del rubro'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p5b', genero: 'm', nombre: 'Entrevistado', cargo: 'Contratista invitado', sala: 'podcast', jefatura: null, tarea: 'Contando su experiencia', audifonos: true, invitado: true,
      descriptor: { objetivo: 'Invitado del capítulo: cuenta su experiencia como contratista.', funciones: [], responsabilidades: [], habilidades: [], nivel_educacional: '—', experiencia: '—' } },
    { id: 'p7a', genero: 'f', nombre: 'Encargada de Prevención', cargo: 'Encargada de Prevención', sala: 'prevencion', jefatura: 'p2a', tarea: 'Preparando la charla de seguridad',
      descriptor: { objetivo: 'Que nadie se accidente trabajando y que la documentación de seguridad esté al día.',
        funciones: ['Planificar inducciones y charlas', 'Investigar accidentes', 'Gestionar la mutual y la SEREMI', 'Reportar a jefaturas'],
        responsabilidades: ['Tasa de accidentabilidad bajo la meta'],
        habilidades: ['Normativa DS 44', 'Liderazgo en terreno'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'p7b', genero: 'f', nombre: 'Prevencionista de Riesgos', cargo: 'Prevencionista de Riesgos', sala: 'prevencion', jefatura: 'p7a', tarea: 'Revisando una inducción',
      descriptor: { objetivo: 'Apoyar la prevención en terreno y en la oficina.',
        funciones: ['Hacer inducciones', 'Dictar charlas', 'Revisar documentación de contratistas'],
        responsabilidades: ['Inducciones al día'],
        habilidades: ['Prevención de riesgos', 'Comunicación'],
        nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },

    // ---- RLD (en la vista de ejemplo, solo el cargo; los nombres llegan desde SIGSO) ----
    { id: 'r1a', genero: 'm', nombre: 'Analista de Control', cargo: 'Analista de Control', sala: 'rld_control', jefatura: 'r4', tarea: 'Revisando los indicadores de gestión',
      descriptor: { objetivo: 'Que la gestión de RLD se mida y se controle a tiempo.', funciones: ['Seguir los indicadores de gestión', 'Controlar el avance de los servicios', 'Informar a la Gerencia'], responsabilidades: ['Control de gestión al día'], habilidades: ['Análisis', 'Planillas', 'Orden'], nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'r1b', genero: 'f', nombre: 'Ejecutiva de Ventas', cargo: 'Ejecutiva de Ventas', sala: 'rld_control', jefatura: 'r4', tarea: 'Preparando una cotización',
      descriptor: { objetivo: 'Conseguir y cuidar a los clientes de RLD.', funciones: ['Cotizar servicios', 'Hacer seguimiento a los prospectos', 'Cerrar ventas'], responsabilidades: ['Metas de venta'], habilidades: ['Comunicación', 'Negociación'], nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'r2', genero: 'm', nombre: 'Gerente de Tecnología e Innovación', cargo: 'Gerente de Tecnología e Innovación', sala: 'rld_tecnologia', jefatura: 'r4', tarea: 'Programando una mejora', audifonos: true,
      descriptor: { objetivo: 'Que la tecnología de RLD funcione y mejore siempre.', funciones: ['Desarrollar las plataformas', 'Dar soporte tecnológico', 'Proponer innovaciones'], responsabilidades: ['Plataformas operativas'], habilidades: ['Desarrollo de software', 'Innovación'], nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'r3a', genero: 'm', nombre: 'Administrador de Operaciones', cargo: 'Administrador de Operaciones', sala: 'rld_operaciones', jefatura: 'r4', tarea: 'Coordinando los servicios de la semana',
      descriptor: { objetivo: 'Que cada servicio vendido se ejecute bien y a tiempo.', funciones: ['Coordinar los servicios', 'Programar al personal', 'Seguir el trabajo en terreno'], responsabilidades: ['Operaciones al día'], habilidades: ['Coordinación', 'Liderazgo'], nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } },
    { id: 'r3b', genero: 'f', nombre: 'Practicante de Operaciones', cargo: 'Practicante · Operaciones', sala: 'rld_operaciones', jefatura: 'r3a', tarea: 'Apoyando la programación', practicante: true,
      descriptor: { objetivo: 'Apoyar al área de Operaciones.', funciones: ['Apoyar la programación', 'Ordenar la documentación'], responsabilidades: [], habilidades: ['Orden', 'Herramientas digitales'], nivel_educacional: 'Estudiante en práctica', experiencia: 'Práctica profesional' } },
    { id: 'r4', genero: 'm', nombre: 'Gerente General', cargo: 'Gerente General', sala: 'rld_gerencia', jefatura: null, tarea: 'Revisando los resultados del mes',
      descriptor: { objetivo: 'Dirigir RLD y hacerla crecer.', funciones: ['Fijar el rumbo de la empresa', 'Revisar los resultados', 'Atender a los clientes clave'], responsabilidades: ['Resultados de la empresa'], habilidades: ['Liderazgo', 'Visión de negocio'], nivel_educacional: 'Por confirmar', experiencia: 'Por confirmar' } }
  ],

  // El recorrido sigue el video: se entra por la salida (11) y se termina en la oficina 1.
  recorrido: ['recepcion', 'reuniones', 'comedor', 'operativo', 'prevencion', 'jefaturas', 'bano', 'podcast', 'almacen', 'plataformas',
    'rld_escalera', 'rld_control', 'rld_tecnologia', 'rld_operaciones', 'rld_gerencia', 'rld_comedor']
};
// Qué departamento de Solicitudes atiende cada oficina (mismo mapa que el servidor;
// TECNICO = Soporte de plataformas). Sirve para «Pedirle algo» y las pizarras.
window.OFICINA.deptos_de_sala = {
  recepcion: ['COBRANZAS'], operativo: ['RRHH', 'CONTABILIDAD'], jefaturas: ['ADMINISTRACION'],
  prevencion: ['PREVENCION'], plataformas: ['TECNICO']
  // podcast: sin departamento por ahora (el dueño lo define después)
};
// Rótulo corto sobre la cabeza (mientras no haya nombres reales).
{
  const corto = { p9: 'Facturación y Cobranzas', p2a: 'Gerenta Adm. y Finanzas', p2b: 'Encargada de Adm.', p3a: 'Asist. Contabilidad', p3b: 'Asist. RR.HH.', p3c: 'Asist. RR.HH.',
    p1: 'Practicante', p5a: 'Entrevistador', p5b: 'Invitado', p7a: 'Encargada Prevención', p7b: 'Prevencionista',
    r1a: 'Analista de Control', r1b: 'Ejecutiva de Ventas', r2: 'Gte. Tecnología', r3a: 'Adm. Operaciones', r3b: 'Practicante', r4: 'Gerente General' };
  for (const p of window.OFICINA.personas) p.corto = corto[p.id];
}
