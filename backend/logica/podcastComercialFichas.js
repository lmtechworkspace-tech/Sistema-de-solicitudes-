'use strict';

/**
 * podcastComercialFichas.js — las fichas de prospecto de los 6 invitados
 * publicados al 07-12-2026, armadas con lo que cada uno contó en su capítulo
 * (transcripción de YouTube y de la edición, más la descripción del video).
 *
 * Pedido del dueño (07-12): «según los videos de YouTube, completar a detalle
 * la ficha de todos los entrevistados… para derivarlos a ventas y que ella
 * (Valentina) los pueda clasificar según información».
 *
 * No se cargan solas: las carga quien tenga el podcast con el botón
 * «Completar con lo que contaron en el podcast» (Podcast › Comercial). Solo
 * llenan lo que está vacío en cada ficha: nunca pisan lo que Valentina anotó.
 * Tipo, potencial y líneas son SUGERENCIAS para que ella las confirme o cambie.
 * Se reconocen por el id del video de YouTube del capítulo.
 */

const FUENTE = 'Capítulo del podcast (YouTube), 07-12-2026';

const FICHAS = {
  // CAP 01 · Nelson Melo
  Hi2aN2iNiCA: {
    rubro: 'Construcción · bodega de obra',
    tipo: 'puerta', potencial: 'medio',
    lineas: ['RLD Gestión Integral'],
    perfil: 'Jefe de bodega con 25 años en la construcción: partió como ayudante de bodega. No nombra la constructora donde trabaja. ' +
      'Es usuario experto de sistemas: ha trabajado con 8 o 9 programas de bodega (de los antiguos, Oracle) y hoy usa dos, uno para la recepción y otro para el día a día de la obra. ' +
      'Prefiere quedarse muchos años en una empresa y cuenta que ya está cerca de su retiro.',
    necesidades: 'Lo que más le preocupa: el control de lo que entra y sale de la obra. En concreto:\n' +
      '- Recepción: revisar la guía o factura contra la orden de compra y anotar lo que falta.\n' +
      '- Préstamo de equipos en la mañana y devolución en la tarde.\n' +
      '- Equipos arrendados que se pierden: si no se avisa a tiempo, se paga dos veces, el arriendo y la reposición.\n' +
      '- Moldaje y andamios: la partida crítica. Se reciben y se devuelven por pieza, no por metro cuadrado.\n' +
      '- Fotos del estado de lo que llega y de lo que se devuelve.\n' +
      '- Respaldo escaneado de cada guía.\n' +
      '- Proveedores que se comprometen con todo y entregan incompleto.\n' +
      'Su frase: «el mejor software no sirve si se usa mal».',
    abordaje: 'No es quien decide la compra: es la puerta a su constructora y un usuario que sabe evaluar un sistema.\n' +
      '1) Agradecerle el capítulo y preguntarle en qué constructora y obra está hoy y quién decide los sistemas (adquisiciones o gerencia de operaciones).\n' +
      '2) Preguntarle qué le falta a los dos sistemas que usa hoy.\n' +
      '3) Pedirle que nos presente a esa persona.',
    proxima_accion: 'Llamarlo: en qué constructora está hoy y quién decide los sistemas de la obra', proxima_fecha: '2026-12-10'
  },
  // CAP 02 · Ramón Burgos — D&A Burgos
  zHe9Cs8XYnA: {
    empresa: 'D&A Burgos', rubro: 'Construcción · contratista de cubiertas',
    tipo: 'cliente', potencial: 'alto',
    lineas: ['GDE', 'HomePymes', 'Prevención'],
    perfil: 'Contratista con 53 años en obra: llegó de Lautaro, entró en 1973 como jornal y fue soldador (soldó la cruz del Templo de Maipú), carpintero, supervisor y jefe de obra. ' +
      'Desde cerca de 2010 tiene su propia empresa, D&A Burgos, especialista en cubiertas. Arma su cuadrilla según cada pega y dice que nunca ha tenido una demanda laboral y solo un accidente en todos sus años. ' +
      'Ha prestado servicios a constructoras grandes. Según el audio, nombra a Pérez Cotapos y a otras que se entienden mal (por confirmar con él). ' +
      'Una persona externa le llevaba la administración y los documentos. Capacita a jóvenes en obra («a mí me dicen tata»).',
    necesidades: 'Lo dice directo: lo más difícil de ser contratista no es la obra, es lo administrativo. Le cuesta lo escrito y el computador.\n' +
      'Para cobrar cada estado de pago con la hoja de ruta tiene que presentar:\n' +
      '- el libro de asistencia al día;\n' +
      '- las imposiciones pagadas y su planilla;\n' +
      '- las liquidaciones firmadas por los trabajadores.\n' +
      'Además tiene que cumplir con la Dirección del Trabajo y la mutualidad. Hoy se apoya en terceros para prevención, administración y contabilidad. ' +
      'Cuenta que lo han estafado y que, si hubiera manejado bien la parte administrativa, su empresa sería mucho más grande.',
    abordaje: 'El prospecto más claro como cliente directo.\n' +
      '1) Llamarlo con respeto (es «don Ramón») y preguntarle cuántos trabajadores tiene hoy, con qué constructoras trabaja y quién le lleva hoy los documentos.\n' +
      '2) Proponerle una reunión para mostrarle cómo dejar lista la carpeta del estado de pago (asistencia, liquidaciones e imposiciones) sin depender de papeles.\n' +
      '3) Ofrecerle también el apoyo en prevención.\n' +
      'Hablarle simple y en persona: no le acomoda lo digital.',
    proxima_accion: 'Llamar a don Ramón y agendar una reunión para mostrarle cómo llevar los documentos del estado de pago', proxima_fecha: '2026-12-09'
  },
  // CAP 03 · Pablo Gutiérrez — trazador en FG
  crxw1MsYg24: {
    empresa: 'FG', rubro: 'Construcción · trazado (obra gruesa y terminaciones)',
    tipo: 'difusor', potencial: 'medio',
    lineas: ['RLD Gestión Integral'],
    redes: 'TikTok «Máquina de la construcción»: https://www.tiktok.com/@pablogutierrez843 (unos 4.000 seguidores, creciendo)',
    perfil: 'Trazador con 20 años en la construcción; hoy trabaja en la empresa FG. Fue papá a los 16, estudió de noche y partió como jornal hasta llegar a ayudante de trazador y luego a trazador. ' +
      'Ha pasado por varias constructoras: Paz y una obra de dos años en Coquimbo, entre otras, siempre recomendado por jefes de obra que conoció en el camino. ' +
      'Llega una hora antes que todos para dejar los trazos listos. En TikTok da consejos para dejar de ser jornal y explica el oficio.',
    necesidades: 'No es comprador: es trabajador de FG. Le importan la coordinación de la obra gruesa (el camión de hormigón no espera), la seguridad para trabajar en losas y el aprendizaje de los que empiezan. ' +
      'Tiene una audiencia de trabajadores de obra que es justo el público de los contratistas.',
    abordaje: 'Doble valor: difusor y puerta a FG.\n' +
      '1) Proponerle colaborar en TikTok: un video juntos, o que comparta los reels de su capítulo.\n' +
      '2) Preguntarle quién es el administrador de obra o el gerente en FG y si FG trabaja con subcontratistas, y pedirle que nos presente.',
    proxima_accion: 'Escribirle por WhatsApp: colaboración en TikTok y quién decide en FG', proxima_fecha: '2026-12-11'
  },
  // CAP 04 · Miguel Soto — «El Badulake»
  oJ93DF5MK5c: {
    rubro: 'Prevención de riesgos · construcción',
    tipo: 'aliado', potencial: 'medio',
    lineas: ['Prevención', 'GDE'],
    redes: 'TikTok @elbadulakeoficial (prevención con humor); también en Instagram como El Badulake',
    perfil: 'Ingeniero en prevención de riesgos de San José de la Mariquina (Región de Los Ríos); viene del rubro forestal. Trabaja como prevencionista en una empresa (no la nombra: tapa el logo en sus videos). ' +
      'En redes es «El Badulake», el personaje de prevención con humor, y también habla de legislación laboral, buscando ser neutral entre trabajador y empleador. ' +
      'Domina la Ley 16.744, el DS 594, el DS 40 y el nuevo DS 44, la fiscalización y el artículo 184 del Código del Trabajo.',
    necesidades: 'Su día a día en prevención:\n' +
      '- Cumplir la documentación legal.\n' +
      '- Las 8 horas de capacitación del DS 44, que se pueden hacer online por módulos y tienen 3 meses de plazo.\n' +
      '- Las fiscalizaciones.\n' +
      '- Ser «el jamón del sándwich» entre producción, empleador y mandante.\n' +
      'Le importa que el prevencionista conecte con el trabajador y no lo ponga nervioso.',
    abordaje: 'Aliado y difusor antes que cliente.\n' +
      '1) Proponerle una alianza de contenidos sobre prevención: videos o cápsulas sobre el DS 44.\n' +
      '2) Preguntarle cómo lleva hoy los registros de capacitación y la documentación, y si su empresa trabaja con subcontratistas que tengan que presentar papeles.\n' +
      '3) Si su empresa calza, que nos presente a quien decide.',
    proxima_accion: 'Llamarlo: alianza de contenidos de prevención y cómo lleva hoy la documentación del DS 44', proxima_fecha: '2026-12-14'
  },
  // CAP 05 · Pablo Sanhueza — INACAP Santiago Centro
  DhZU3jqTc1Y: {
    empresa: 'INACAP Santiago Centro', rubro: 'Educación · carreras de construcción',
    tipo: 'aliado', potencial: 'alto',
    lineas: ['HomePymes', 'RLD Gestión Integral'],
    perfil: 'Director de carrera del área Construcción en INACAP Santiago Centro, con 15 años formando técnicos y constructores. Ya conoce al grupo (agradece a «Grupo Home Business» en el capítulo). ' +
      'Lleva el programa Pre Técnico con la Cámara Chilena de la Construcción: trabajadores de obra patrocinados por sus empresas sacan su título técnico en un año. ' +
      'También tiene una asignatura integradora en la que los alumnos resuelven un caso real de una empresa, sin costo para ella, y una asignatura de creación de empresas. ' +
      'El equipo Emplea por Chile consigue practicantes: 360 horas, 2 a 3 meses, con seguro 24/7 sin costo para la empresa.',
    necesidades: 'Busca empresas con las que vincularse:\n' +
      '- casos reales para la asignatura integradora;\n' +
      '- cupos de práctica;\n' +
      '- charlas;\n' +
      '- empleo para sus egresados.\n' +
      'Muchos alumnos «heredan la obra» y varios egresados crean su propia empresa o consultora.',
    abordaje: 'Alianza institucional, no venta directa. Sirve como canal hacia futuros contratistas y hacia las empresas socias de la CChC.\n' +
      'Proponerle una reunión para:\n' +
      '1) ofrecer un caso real de la empresa para la asignatura integradora 2027;\n' +
      '2) pedir practicantes a través de Emplea por Chile;\n' +
      '3) dar una charla a los alumnos que van a crear su empresa, sobre cómo llevar a sus trabajadores y documentos;\n' +
      '4) llegar a los trabajadores del Pre Técnico y a sus empresas patrocinadoras.',
    proxima_accion: 'Agendar reunión con Pablo: caso real, practicantes y charla a los alumnos', proxima_fecha: '2026-12-15'
  },
  // CAP 06 · Osvaldo Muñoz — Liven Inspección
  AOcTpU4wEko: {
    empresa: 'Liven Inspección', rubro: 'Inspección técnica de viviendas nuevas (ITO)',
    telefono: '+56 9 6497 4907',
    tipo: 'cliente', potencial: 'medio',
    lineas: ['HomePymes', 'RLD Gestión Integral'],
    redes: 'TikTok @liven.inspeccion (https://www.tiktok.com/@liven.inspeccion) · Instagram @_liven.inspeccion',
    perfil: 'Constructor civil con diplomado en inspección técnica de obra y 7 años como ITO. Partió como ayudante de trazador; fue jornal, ayudante de gásfiter y supervisor. ' +
      'Antes de la construcción trabajó en Nestlé y en telecomunicaciones. Pasó a inspector cuando se enfermó el ITO de la inmobiliaria en la obra donde era supervisor. ' +
      'Hoy tiene su propio servicio, Liven Inspección: revisa viviendas nuevas antes de que el dueño firme conforme. Revisa electricidad, sanitario, terminaciones, estanqueidad y filtraciones, y entrega un informe con fotos y observaciones. ' +
      'Dio su WhatsApp en el capítulo.',
    necesidades: 'Su trabajo depende del informe y del seguimiento:\n' +
      '- Un informe con fotos y observaciones por vivienda, según el manual de tolerancia.\n' +
      '- Las observaciones que el dueño envía a la inmobiliaria, que tiene entre 30 y 45 días para corregirlas.\n' +
      '- Las segundas inspecciones, porque a veces una corrección daña otra cosa.\n' +
      'Además hace contenido en redes para conseguir clientes.',
    abordaje: 'Emprendedor que podría ser cliente y también aliado.\n' +
      '1) Llamarlo o escribirle por WhatsApp y preguntarle cuántas inspecciones hace al mes, si tiene equipo, cómo arma hoy el informe y cómo sigue las observaciones con la inmobiliaria.\n' +
      '2) Según lo que cuente, ofrecerle una forma de ordenar sus informes y el seguimiento de cada vivienda.\n' +
      '3) Como aliado: le llegan dueños de viviendas y conoce a ITOs y supervisores.',
    proxima_accion: 'Escribirle por WhatsApp: cuántas inspecciones hace al mes y cómo arma hoy el informe', proxima_fecha: '2026-12-11'
  }
};

module.exports = { FICHAS, FUENTE };
