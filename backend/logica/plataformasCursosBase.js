'use strict';

/**
 * plataformasCursosBase.js — carga inicial de los cursos de Plataformas (2026-12-09).
 *
 * Solo se usa la PRIMERA vez (cuando PLAT_CURSOS está vacía): después todo vive en la base y
 * lo edita quien administra o la encargada (cursos, módulos y preguntas). Cambiar este archivo
 * NO cambia lo que ya está cargado en producción.
 *
 * Las preguntas salen de lo que dice cada video de la Biblioteca (fichas en
 * documentacion/portal-plataformas/fichas-videos.js y guiones de Marketing). Los módulos con
 * `banco` copian las preguntas de la evaluación que ya existe en bibliotecaEvaluacionesBanco.js.
 * Formato corto de pregunta: { t: texto, o: [4 opciones], c: índice de la correcta }.
 *
 * Tipos de módulo: OBLIGATORIO (cuenta para habilitar), COMPLEMENTARIO (suma, no exige) y
 * PREPARACION (el video o el material todavía no está: se ve, sin evaluación, no cuenta).
 */

const q = (t, o, c) => ({ t, o, c });

const CURSOS = [
  // --- GDE ---------------------------------------------------------------------------------
  {
    plataforma: 'GDE', tipo: 'PLATAFORMA', titulo: 'Habilitación en GDE',
    descripcion: 'Lo que hay que saber para atender a clientes de GDE: qué es, a quién se le muestra qué, y cómo se trabaja con documentos, QR y terreno.',
    modulos: [
      {
        titulo: 'Qué es GDE y qué se le muestra a cada cliente', tipo: 'OBLIGATORIO', codigos: ['GDE-06', 'GDE-13', 'GDE-14', 'GDE-05', 'GDE-12'],
        descripcion: 'Las presentaciones para mandantes y contratistas, el video para todos los rubros y lo que no se dice.',
        preguntas: [
          q('Tienes una reunión con la gerencia de una empresa mandante. ¿Qué presentación usas?', ['GDE-14 Presentación para contratistas', 'GDE-13 Presentación para mandantes (v2)', 'Un reel por rubro', 'El manual cap. 03'], 1),
          q('¿Qué muestra la presentación para contratistas (GDE-14) que la de mandantes (GDE-13) no muestra?', ['Prevención en terreno', 'Los reportes de gerencia', 'El QR de documentos', 'Nada: son iguales'], 0),
          q('Es el primer contacto y todavía no sabes a qué se dedica el cliente. ¿Qué video le envías?', ['GDE-03 Video agrícola', 'GDE-14 Presentación para contratistas', 'GDE-06 Un día con GDE, todos los rubros', 'GDE-M03 Manual narrado'], 2),
          q('¿Por qué le importa a un mandante que sus contratistas tengan los papeles al día?', ['Porque lo pide el SII para facturar', 'Por la Ley 20.123: responde por las obligaciones laborales de sus contratistas si no las controla', 'Porque lo exige la ley de protección de datos', 'No le importa: es problema del contratista'], 1),
          q('¿Qué rubros aparecen en «Un día con GDE»?', ['Solo construcción', 'Minería y energía', 'Solo agro y packing', 'Construcción, retail, transporte, aseo y seguridad, gastronomía y agro'], 3),
          q('¿Qué pasó con las presentaciones para gerencias GDE-01 y GDE-02?', ['Se retiraron: las reemplazan GDE-13 (mandantes) y GDE-14 (contratistas)', 'Siguen vigentes junto a las nuevas', 'Se convirtieron en reels', 'Se usan solo con contratistas'], 0),
          q('¿Qué reportes le muestra GDE-13 a la gerencia del mandante?', ['Ninguno: solo habla de documentos', 'Los del SII', 'Reportes de gerencia y reportes a la medida', 'Solo planillas para descargar'], 2),
          q('¿A quién NO le envías un video de GDE?', ['A un mandante de construcción', 'A un cliente de HomePymes Digital: es otra marca y no se mezclan', 'A un contratista', 'A una jefatura de RR.HH.'], 1),
          q('¿Cómo se dice bien que GDE une RR.HH. y Prevención (reel GDE-12)?', ['«La única plataforma del mercado»', '«Gratis para siempre»', '«Reemplaza a su prevencionista»', '«En un solo lugar»: una ficha por trabajador, un solo pago'], 3),
          q('¿Con qué trato se le habla a una gerencia o a un mandante?', ['De usted', 'De tú, como en los reels de redes', 'Da lo mismo', 'Por el nombre de pila siempre'], 0)
        ]
      },
      {
        titulo: 'Documentos, QR y trabajo en terreno', tipo: 'OBLIGATORIO', codigos: ['GDE-13', 'GDE-14', 'GDE-04'],
        descripcion: 'Cómo GDE ordena la documentación de ingreso, el QR, la firma desde la obra y lo que ve el mandante.',
        preguntas: [
          q('¿Qué hace el QR Documentos?', ['Marca la asistencia de los vehículos', 'Escanea y muestra al instante la carpeta del trabajador', 'Paga el estado de pago', 'Firma el contrato del trabajador'], 1),
          q('Un trabajador se traslada a otra obra. ¿Qué pasa con sus papeles?', ['Se vuelven a cargar todos', 'Se le da de baja y se contrata de nuevo', 'Se trasladan sin repetir papeles', 'El mandante los aprueba en papel'], 2),
          q('Según «Un día en la obra» para contratistas (GDE-04), ¿qué le evita GDE al contratista?', ['Perder horas en papeles y que su gente quede fuera de la obra', 'Pagar los sueldos', 'Llevar la contabilidad', 'Tener prevencionista'], 0),
          q('¿Desde dónde se puede firmar con GDE?', ['Solo en la oficina del mandante', 'Solo en notaría', 'Desde la obra', 'Solo desde un computador'], 2),
          q('¿Qué efecto muestra GDE-04 en los estados de pago?', ['Ninguno', 'Menos rechazos y estados de pago sin atrasos', 'Los paga GDE', 'Se cobran más caros'], 1),
          q('¿Por qué «Un día en la obra» no muestra pantallas de la plataforma?', ['Porque la plataforma no estaba lista', 'Fue un error del video', 'Porque es solo para clientes antiguos', 'A propósito: es para prospección y cuenta la historia, no el detalle'], 3),
          q('¿Qué ve el mandante en un solo lugar cuando todos sus contratistas están en GDE?', ['Qué contratista está al día y cuál no', 'Los sueldos de cada trabajador', 'La contabilidad del contratista', 'Nada nuevo'], 0),
          q('En GDE-14, ¿dónde quedan Prevención y RR.HH. del contratista?', ['En dos sistemas aparte', 'Solo RR.HH.: Prevención no está', 'En la misma plataforma', 'En planillas que se envían por correo'], 2),
          q('¿Cómo le responde el contratista a su mandante con GDE?', ['Con correos y adjuntos', 'Con reportes y un portal que comparte con su mandante', 'Con una carpeta física', 'No le responde: lo hace GDE'], 1),
          q('¿Qué ejemplo del proceso muestra la presentación para mandantes (GDE-13)?', ['El ingreso de un contratista', 'Una liquidación de sueldo', 'Una factura electrónica', 'Una inspección de vehículos'], 0)
        ]
      },
      {
        titulo: 'Reels de capacitación para usuarios', tipo: 'COMPLEMENTARIO', codigos: ['GDE-R1', 'GDE-R2', 'GDE-R3', 'GDE-R4', 'GDE-R5', 'GDE-R6'],
        descripcion: 'Qué reel mandar cuando un usuario pregunta cómo hacer algo.',
        preguntas: [
          q('Un cliente pregunta cómo buscar y contratar gente desde GDE. ¿Qué reel le mandas?', ['GDE-R2 Firma desde la obra', 'GDE-R1 Reclutamiento', 'GDE-R5 Reporte anónimo de riesgos', 'GDE-R6 Accidentes y cumplimiento'], 1),
          q('Un supervisor quiere firmar sin ir a la oficina. ¿Qué reel?', ['GDE-R2 Firma desde la obra', 'GDE-R4 Documentación para el mandante', 'GDE-R1 Reclutamiento', 'GDE-R3 Prevención en terreno'], 0),
          q('La prevencionista pregunta por charlas e inspecciones en la obra. ¿Qué reel?', ['GDE-R6 Accidentes y cumplimiento', 'GDE-R1 Reclutamiento', 'GDE-R3 Prevención en terreno', 'GDE-R2 Firma desde la obra'], 2),
          q('Un contratista tiene que juntar los papeles que le pide su mandante. ¿Qué reel?', ['GDE-R5 Reporte anónimo de riesgos', 'GDE-R3 Prevención en terreno', 'GDE-R1 Reclutamiento', 'GDE-R4 Documentación para el mandante'], 3),
          q('Un trabajador quiere avisar de un riesgo sin dar su nombre. ¿Qué reel?', ['GDE-R5 Reporte anónimo de riesgos', 'GDE-R4 Documentación para el mandante', 'GDE-R2 Firma desde la obra', 'GDE-R6 Accidentes y cumplimiento'], 0),
          q('Preguntan cómo registrar un accidente y ver el cumplimiento. ¿Qué reel?', ['GDE-R3 Prevención en terreno', 'GDE-R6 Accidentes y cumplimiento', 'GDE-R1 Reclutamiento', 'GDE-R2 Firma desde la obra'], 1),
          q('¿Para qué sirven los reels de capacitación (GDE-R1 a R6)?', ['Para el primer contacto con prospectos', 'Para publicar en redes', 'Para refuerzo y soporte de usuarios que ya son clientes', 'Para la reunión con gerencias'], 2),
          q('¿Le envías a un cliente los reels GDE-S (redes sociales)?', ['Sí, a gerencias', 'Sí, a cualquiera', 'Solo a contratistas', 'No: solo los publica Marketing, con trato de tú'], 3)
        ]
      },
      {
        titulo: 'Manual de uso: ingreso de un trabajador', tipo: 'PREPARACION', codigos: ['GDE-M03', 'GDE-WEB1'],
        descripcion: 'Piloto del manual narrado. Faltan los otros capítulos: cuando estén, se agregan sus preguntas y el módulo pasa a obligatorio.',
        preguntas: []
      }
    ]
  },
  // --- Gestión Integral (RLD) ---------------------------------------------------------------
  {
    plataforma: 'GI', tipo: 'PLATAFORMA', titulo: 'Habilitación en Gestión Integral',
    descripcion: 'Gestión Integral de RLD: qué es, cómo se presenta, los tutoriales que se enseñan al supervisor y los procesos internos (obra nueva, capacitar contratistas y prevencionistas).',
    modulos: [
      {
        titulo: 'Qué es Gestión Integral y cómo se presenta', tipo: 'OBLIGATORIO', codigos: ['RLD-01', 'RLD-02', 'RLD-13'],
        descripcion: 'El video para constructoras, el antes y después, y qué decir cuando el cliente ya usa SharePoint.',
        preguntas: [
          q('¿Qué controla el gestor documental de Gestión Integral?', ['Los sueldos de la constructora', 'F30-1, Previred y alertas de vencimiento', 'El inventario de la obra', 'Las facturas del SII'], 1),
          q('¿Qué es la Hoja de Ruta Digital?', ['Un mapa con el GPS de los camiones', 'La agenda del supervisor', 'El estado de pago firmado por área', 'Un reporte de horas extra'], 2),
          q('¿Qué incluye la prevención en terreno?', ['Charlas, EPP, inspecciones y hallazgos', 'Solo la entrega de EPP', 'Solo las charlas', 'Exámenes médicos'], 0),
          q('La obra rechaza un documento. ¿Qué pasa?', ['Se borra y hay que llamar al contratista', 'Queda pendiente hasta fin de mes', 'Lo corrige la obra', 'Vuelve solo al contratista con el motivo, para que lo corrija'], 3),
          q('El cliente dice «ya tenemos SharePoint». ¿Qué video le mandas?', ['RLD-13 Gestión Integral vs SharePoint', 'RLD-05 Video agrícolas', 'RLD-12 Municipio', 'RLD-P01 Cómo ingreso'], 0),
          q('¿Cómo se habla de SharePoint con el cliente?', ['Que es malo y no sirve', 'Que no se puede hacer nada con él', 'Se puede armar, pero con desarrollo, flujos, permisos y mantención; Gestión Integral viene listo', 'No se menciona nunca'], 2),
          q('¿Cuál es el lema del video contra SharePoint (RLD-13)?', ['«Usted construye. Nosotros nos encargamos del resto.»', '«Deje de archivar. Empiece a controlar.»', '«Todo en un solo lugar.»', '«La única plataforma.»'], 1),
          q('¿Para qué sirve el reporte de cumplimiento?', ['Para saber a quién pagar y a quién retener, sin abrir carpetas', 'Para calcular sueldos', 'Para el SII', 'Para marcar asistencia'], 0),
          q('¿Quién hace el cambio cuando un cliente pasa a Gestión Integral?', ['El cliente, solo', 'Un proveedor externo', 'El mandante con sus contratistas', 'RLD: configura y capacita, en obra o en línea'], 3),
          q('¿Qué cuidado hay que tener con «acreditada por la Dirección del Trabajo»?', ['Ninguno: se dice siempre', 'No afirmarlo hasta tener el número del documento que lo respalda', 'Solo decirlo a contratistas', 'Decirlo solo por escrito'], 1)
        ]
      },
      { titulo: 'Tutorial: charlas de seguridad (supervisor)', tipo: 'OBLIGATORIO', codigos: ['RLD-06'], banco: 'RLD-06', descripcion: 'Lo que se le enseña al supervisor para hacer la charla diaria en la tablet.' },
      { titulo: 'Tutorial: charla AST (supervisor)', tipo: 'OBLIGATORIO', codigos: ['RLD-08'], banco: 'RLD-08', descripcion: 'El análisis seguro de trabajo, paso a paso.' },
      { titulo: 'Tutorial: permisos de trabajo (supervisor)', tipo: 'OBLIGATORIO', codigos: ['RLD-09'], banco: 'RLD-09', descripcion: 'Los permisos de trabajo críticos en la plataforma.' },
      { titulo: 'Proceso interno: crear una obra nueva', tipo: 'OBLIGATORIO', codigos: ['INT-07'], banco: 'INT-07', descripcion: 'Centro de costo, duplicar documentación, intranet y mapa.' },
      { titulo: 'Cómo capacitar a un contratista', tipo: 'OBLIGATORIO', codigos: ['INT-08'], banco: 'INT-08', descripcion: 'La capacitación al contratista, de principio a fin.' },
      { titulo: 'Cómo capacitar a un prevencionista', tipo: 'OBLIGATORIO', codigos: ['INT-09'], banco: 'INT-09', descripcion: 'La capacitación a la prevencionista del cliente.' },
      {
        titulo: 'Preguntas frecuentes de contratistas y prevencionistas', tipo: 'COMPLEMENTARIO',
        codigos: ['RLD-P01', 'RLD-P02', 'RLD-P04', 'RLD-P05', 'RLD-P06', 'RLD-P10', 'RLD-PV03', 'RLD-PV07'],
        descripcion: 'Qué cápsula responder a cada pregunta de soporte.',
        preguntas: [
          q('Un contratista no sabe cómo entrar a la plataforma. ¿Qué cápsula le mandas?', ['RLD-P01 Cómo ingreso a la plataforma', 'RLD-P10 Cómo reviso mi cumplimiento', 'RLD-P06 Cómo finiquito a un trabajador', 'RLD-PV01 (es para prevencionistas)'], 0),
          q('Le rechazaron un documento al contratista. ¿Qué cápsula?', ['RLD-P04 Cómo cargo los documentos', 'RLD-P05 Qué hago si me rechazan un documento', 'RLD-P02 Cómo registro a un trabajador', 'RLD-P08 Cómo reingreso a un trabajador'], 1),
          q('Un trabajador vuelve a la empresa después de un tiempo. ¿Qué cápsula?', ['RLD-P02 Cómo registro a un trabajador', 'RLD-P07 Qué hago si un trabajador no llegó', 'RLD-P08 Cómo reingreso a un trabajador que vuelve', 'RLD-P06 Cómo finiquito'], 2),
          q('Un trabajador no trabajó en todo el mes. ¿Qué cápsula?', ['RLD-P07 Qué hago si no llegó a la obra', 'RLD-P03 Cómo registro un vehículo', 'RLD-P10 Cómo reviso mi cumplimiento', 'RLD-P09 Qué hago si un trabajador no trabajó en el mes'], 3),
          q('La prevencionista del cliente pregunta qué PDF firma para el estado de pago. ¿Qué cápsula?', ['RLD-PV07 Qué PDF firmo para el estado de pago', 'RLD-PV03 Cómo valido los documentos', 'RLD-P10 Cómo reviso mi cumplimiento', 'RLD-PV02 Cómo me llega la documentación'], 0),
          q('¿A quién van las cápsulas RLD-PV?', ['A los contratistas', 'A la prevencionista del cliente', 'A gerencias', 'Solo al equipo interno'], 1),
          q('El contratista quiere saber si está al día. ¿Qué cápsula?', ['RLD-P04 Cómo cargo los documentos', 'RLD-P01 Cómo ingreso', 'RLD-P10 Cómo reviso mi cumplimiento', 'RLD-PV05 (es para prevencionistas)'], 2),
          q('¿Para qué sirven las preguntas frecuentes (RLD-P)?', ['Para la primera reunión con una constructora', 'Para publicar en redes', 'Para reemplazar la capacitación', 'Para soporte: cada una responde una pregunta concreta'], 3)
        ]
      }
    ]
  },
  // --- HomePymes Digital -----------------------------------------------------------------
  {
    plataforma: 'HPD', tipo: 'PLATAFORMA', titulo: 'Habilitación en HomePymes Digital',
    descripcion: 'HomePymes Digital acompaña a los contratistas con su documentación. Es otra marca: nunca se mezcla con GDE.',
    modulos: [
      {
        titulo: 'HomePymes Digital: mandantes y contratistas', tipo: 'OBLIGATORIO', codigos: ['HP-01', 'HP-02', 'HP-03'],
        descripcion: 'Los tres videos de la marca y lo que nunca se dice.',
        preguntas: [
          q('¿Se puede nombrar a GDE en material de HomePymes Digital?', ['Sí, siempre', 'Solo en el video agrícola', 'Nunca: son marcas distintas', 'Solo con mandantes'], 2),
          q('¿Con qué frase abre el video para mandantes (HP-02)?', ['«Si usted es una empresa mandante…»', '«Usted construye…»', '«Deje de archivar…»', '«Hola, soy de HomePymes…»'], 0),
          q('¿Qué pide al cierre el video para mandantes (HP-02)?', ['Que compre de inmediato', 'Permiso para hablar con sus contratistas', 'Que agende una demo de GDE', 'Que se suscriba al canal'], 1),
          q('¿Cuál es el lema del video para contratistas (HP-03)?', ['«Deje de archivar. Empiece a controlar.»', '«En un solo lugar.»', '«La documentación, sin papeles.»', '«Usted construye. Nosotros nos encargamos del resto.»'], 3),
          q('¿Qué problemas del contratista muestra HP-03?', ['Trabajadores que no entran a la obra por papeles y estados de pago retenidos', 'Problemas con el SII', 'Falta de maquinaria', 'Atrasos en las compras'], 0),
          q('¿Qué le dice HP-02 al mandante sobre sus contratistas?', ['Que no son su problema', 'Que responde por ellos, y HomePymes Digital los acompaña con su documentación', 'Que los cambie', 'Que los fiscalice él mismo'], 1),
          q('¿A quién se le envía HP-01?', ['A contratistas de construcción', 'A municipalidades', 'A mandantes del sector agrícola', 'A clientes de GDE'], 2),
          q('¿Qué incluye el video agrícola de HomePymes Digital (HP-01)?', ['Solo contratos', 'Charlas, inspecciones y entrega de EPP, con cuadrillas en terreno sin retrasos', 'La contabilidad del fundo', 'Control de riego'], 1),
          q('Un prospecto de GDE pide más información. ¿Le envías HP-02?', ['Sí, es lo mismo', 'Solo si es agrícola', 'Sí, junto con GDE-13', 'No: es otra marca y no se mezclan'], 3),
          q('¿Qué resultado le promete HP-02 al mandante?', ['Menos documentación física y menos riesgo', 'Contratistas gratis', 'Reemplazar a sus contratistas', 'Bajar los sueldos'], 0)
        ]
      },
      { titulo: 'Uso de la plataforma HomePymes Digital', tipo: 'PREPARACION', codigos: [], descripcion: 'Falta el material paso a paso. Cuando se suba, se agregan las preguntas.', preguntas: [] }
    ]
  },
  // --- Tasky y AZEMI: sin material todavía --------------------------------------------------
  {
    plataforma: 'TASKY', tipo: 'PLATAFORMA', titulo: 'Habilitación en Tasky',
    descripcion: 'Curso por armar: falta subir el material de Tasky a la Biblioteca.',
    modulos: [{ titulo: 'Material de Tasky', tipo: 'PREPARACION', codigos: [], descripcion: 'Falta el material. Mientras tanto, la encargada declara el nivel de quien ya sabe usarla.', preguntas: [] }]
  },
  {
    plataforma: 'AZEMI', tipo: 'PLATAFORMA', titulo: 'Habilitación en AZEMI',
    descripcion: 'Curso por armar: falta subir el material de AZEMI a la Biblioteca.',
    modulos: [{ titulo: 'Material de AZEMI', tipo: 'PREPARACION', codigos: [], descripcion: 'Falta el material. Mientras tanto, la encargada declara el nivel de quien ya sabe usarla.', preguntas: [] }]
  },
  // --- Inducciones internas (sin niveles) -------------------------------------------------
  {
    plataforma: 'SIGSO', tipo: 'INTERNA', titulo: 'Inducción: pedidos de Plataformas en SIGSO',
    descripcion: 'Cómo entra, se trabaja y se cierra un pedido al departamento.',
    modulos: [
      {
        titulo: 'Cómo funcionan los pedidos', tipo: 'OBLIGATORIO', codigos: [],
        descripcion: 'Plazos en horario hábil, estados, revisión y escalamiento.',
        preguntas: [
          q('¿Cuál es el horario hábil con que se cuentan los plazos?', ['Todos los días de 8 a 20', 'Lunes a viernes de 9 a 18', 'Lunes a sábado de 9 a 14', 'Las 24 horas'], 1),
          q('¿Cuándo se detiene el plazo de un pedido?', ['Nunca', 'Cuando lo toma alguien', 'Mientras se espera al cliente o la falla está escalada', 'Los viernes'], 2),
          q('Hay una falla en la plataforma. ¿Qué se hace?', ['Se escala a Solicitudes de SIGSO y se anota el número de la solicitud', 'Se cierra el pedido', 'Se le dice al cliente que espere', 'Se borra el pedido'], 0),
          q('¿Qué pasa con un pedido Resuelto si nadie reclama?', ['Queda abierto para siempre', 'Lo cierra la gerencia', 'Se cancela', 'Pasa solo a Cerrado a los 3 días hábiles'], 3),
          q('Un cliente pide algo por WhatsApp. ¿Cómo entra a SIGSO?', ['No entra: se responde por WhatsApp y listo', 'El equipo lo registra como pedido «por un cliente»', 'El cliente entra a SIGSO', 'Se reenvía a la gerencia'], 1),
          q('¿Cuánto es el plazo de primera respuesta de una consulta de uso?', ['4 horas hábiles', '1 semana', '10 días hábiles', 'No tiene plazo'], 0),
          q('¿Por qué un pedido queda «Por revisar»?', ['Porque el cliente no respondió', 'Porque venció el plazo', 'Porque lo resolvió alguien que aún no está habilitado en esa plataforma', 'Porque es una falla'], 2),
          q('¿Quién da el visto bueno a un pedido por revisar?', ['Cualquier persona del equipo', 'El cliente', 'La gerencia', 'La encargada o una formadora de esa plataforma'], 3),
          q('¿Cuál es el plazo del alta de un cliente nuevo?', ['1 día hábil', '10 días hábiles hasta capacitarlo', '30 días corridos', 'No tiene plazo'], 1),
          q('¿Quién puede cancelar un pedido que ya están trabajando?', ['La encargada', 'Cualquiera del equipo', 'Quien lo pidió, siempre', 'Nadie'], 0)
        ]
      }
    ]
  },
  {
    plataforma: 'PORTALASESOR', tipo: 'INTERNA', titulo: 'Inducción: PortalAsesor',
    descripcion: 'Qué hace hoy PortalAsesor y qué falta.',
    modulos: [{ titulo: 'PortalAsesor por dentro', tipo: 'OBLIGATORIO', codigos: ['INT-05'], descripcion: 'Ver el video completo. Las preguntas se agregan cuando esté el material de uso.', preguntas: [] }]
  }
];

module.exports = { CURSOS };
