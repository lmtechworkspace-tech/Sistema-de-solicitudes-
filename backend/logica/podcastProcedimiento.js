'use strict';

/**
 * podcastProcedimiento.js — EL PROCEDIMIENTO ESTÁNDAR del podcast «Vida de
 * Contratistas» (2026-12-05), del primer contacto con el invitado hasta la
 * relación que sigue después del capítulo.
 *
 * Pedido del Director (WhatsApp 05-12): «procedimiento desde el inicio y final
 * con las personas que intervienen, para poder aprovechar a los invitados…
 * quién los contacta, coordina fecha, temas, quién recibe, agua, café, bebidas,
 * galletas… en la entrevista que Felipe llene acuerdos, contactos… para ser
 * entregado al equipo comercial; también quién despide, fotos, reacciones,
 * preguntas… crear una ficha… después seguir conectado para visitar y presentar
 * más personas… que quede como procedimiento y se respete».
 * Decisión del dueño (05-12): el podcast va APARTE: los pasos se marcan en el
 * módulo Podcast, nunca como tareas de Mi trabajo.
 *
 * Cada paso se asigna a una FUNCIÓN, no a una persona: quién la cumple sale del
 * Equipo del podcast (editable), así un cambio de persona se hace una vez.
 * La fecha de cada paso se cuenta desde la grabación (G), siempre al día.
 */

const VERSION = 'v1';

const FUNCIONES = [
  { clave: 'contacto', nombre: 'Contacto y agenda', ayuda: 'Contacta al invitado, coordina fecha y temas, le envía lo que necesita y mantiene la relación con él.' },
  { clave: 'recepcion', nombre: 'Día de grabación', ayuda: 'Deja el set listo, recibe y atiende al invitado, lo despide con foto y registra su ficha.' },
  { clave: 'entrevista', nombre: 'Entrevista', ayuda: 'Prepara la pauta, conduce la conversación y llena la derivación a comercial.' },
  { clave: 'edicion', nombre: 'Grabación, edición y publicación', ayuda: 'Cámaras y sonido, respaldo, edición, portada, reels y publicación.' },
  // Pedido del Director (WhatsApp 06-12): «alguien de comercial para que conozca
  // al invitado… cada invitado una ficha como prospecto y estadística de qué
  // provecho sacamos». Decisión del dueño: lo llama después (no va al set).
  { clave: 'comercial', nombre: 'Comercial', ayuda: 'Conoce al invitado después del capítulo, lleva su ficha de prospecto y anota lo que se vende.' }
];

// El equipo con el que parte el módulo (después se edita en Podcast › Equipo).
const EQUIPO_INICIAL = [
  { nombre: 'Felipe Álvarez', cargo: 'Entrevistador de Vida de Contratistas', funciones: ['entrevista'] },
  { nombre: 'Luis Mendoza', cargo: 'Editor', funciones: ['edicion'] },
  { nombre: 'Bárbara Álvarez', cargo: 'Coordinadora del podcast', funciones: ['contacto'] },
  { nombre: 'Lisseth Vilchez', cargo: 'Coordinadora del podcast', funciones: ['recepcion'] },
  { nombre: 'Valentina Caballero', cargo: 'Ejecutiva de ventas', funciones: ['comercial'] }
];

const ETAPAS = [
  { clave: 'invitacion', nombre: 'Invitación', bajada: 'Quién contacta al invitado y cómo se acuerda el capítulo.' },
  { clave: 'preparacion', nombre: 'Preparación', bajada: 'Todo lo que tiene que estar listo antes del día de grabación.' },
  { clave: 'grabacion', nombre: 'Día de grabación', bajada: 'Recibir, grabar, llenar la derivación y despedir bien.' },
  { clave: 'despues', nombre: 'Después', bajada: 'Derivación a comercial, edición y publicación.' },
  { clave: 'relacion', nombre: 'Relación', bajada: 'Seguir conectado con el invitado y que nos presente a más personas.' }
];

// [clave, etapa, día desde G, función, texto, detalle]. {invitado} y {empresa_de} se completan.
// `auto`: el paso se da por hecho solo cuando pasa lo que dice (ver podcast.js).
const PASOS = [
  ['contactar', 'invitacion', -21, 'contacto', 'Contactar a {invitado}, contarle qué es el podcast y confirmar su interés', 'Llamada o WhatsApp. Enviarle el canal para que vea un capítulo.'],
  ['pedir_datos', 'invitacion', -20, 'contacto', 'Enviarle a {invitado} el formulario del podcast: sus datos, temas, una foto buena, su logo y sus redes', 'Con «Enviar formulario» en la ficha del capítulo. Se marca solo cuando el invitado lo envía.', 'formulario'],
  ['coordinar', 'invitacion', -18, 'contacto', 'Coordinar con {invitado} y Felipe la fecha, hora, lugar y temas', 'Dejar la fecha de grabación anotada en el capítulo.'],
  ['autorizacion', 'invitacion', -14, 'contacto', 'Enviar a {invitado} la autorización de imagen para que la lea antes', 'Se firma el día de grabación.'],
  ['antecedentes', 'preparacion', -14, 'comercial', 'Revisar los antecedentes de {invitado}{empresa_de}: si ya es cliente y qué oportunidades hay, y contárselos a Felipe', 'Queda anotado en su ficha de prospecto (Podcast › Comercial).'],
  ['pauta', 'preparacion', -7, 'entrevista', 'Tener lista la pauta personalizada del capítulo con {invitado}', 'Desde los temas que mandó el invitado y los antecedentes de comercial.'],
  ['compras', 'preparacion', -7, 'recepcion', 'Reservar el set y el estacionamiento; comprar agua, café, bebidas y galletas', ''],
  ['recordar', 'preparacion', -1, 'contacto', 'Recordar a {invitado} la hora, la dirección, el estacionamiento y qué traer', ''],
  ['equipo_listo', 'preparacion', -1, 'edicion', 'Probar las 3 cámaras y los 2 micrófonos; cargar baterías y vaciar tarjetas', ''],
  ['set_listo', 'grabacion', 0, 'recepcion', 'Completar la lista «Todo listo para grabar» antes de encender las cámaras', 'Se marca sola al completar la lista del capítulo.', 'lista'],
  ['recibir', 'grabacion', 0, 'recepcion', 'Recibir a {invitado} en la entrada y ofrecerle agua, café, bebidas y galletas', ''],
  ['firmar', 'grabacion', 0, 'recepcion', 'Firmar con {invitado} la autorización de imagen', ''],
  ['derivacion_llenar', 'grabacion', 0, 'entrevista', 'Llenar la derivación a comercial durante la entrevista: acuerdos, contactos que nombró y oportunidades', 'En «Derivación y notas» del capítulo, desde el celular o la tablet.'],
  ['grabar', 'grabacion', 0, 'edicion', 'Grabar, anotar los minutos de las mejores frases y respaldar en dos lugares', ''],
  ['despedir', 'grabacion', 0, 'recepcion', 'Despedir a {invitado}: foto con Felipe, sus reacciones, sus preguntas y un testimonio corto', ''],
  ['ficha', 'grabacion', 0, 'recepcion', 'Registrar la ficha de {invitado}: reacciones, preguntas y las fotos del día', 'En «Derivación y notas» del capítulo.'],
  ['derivacion_revisar', 'despues', 1, 'entrevista', 'Completar y revisar la derivación a comercial de {invitado}', ''],
  ['derivacion_enviar', 'despues', 1, 'contacto', 'Descargar la derivación en Word y enviarla al equipo comercial', 'Se marca sola al descargar la derivación.', 'derivacion'],
  ['agradecer', 'despues', 2, 'contacto', 'Enviar el agradecimiento a {invitado}', ''],
  ['testimonio', 'despues', 2, 'contacto', 'Pedirle a {invitado} su testimonio o agradecimiento: cómo vivió el podcast, en texto, audio o video', 'Con «Pedir testimonio» en el capítulo (va junto con el agradecimiento). Se marca solo cuando lo envía; sirve para sacar contenido.', 'testimonio'],
  ['conocer', 'despues', 3, 'comercial', 'Llamar a {invitado}, presentarse como su contacto comercial y anotar la conversación en su ficha de prospecto', 'Con la derivación en la mano. Se marca sola al anotar la primera gestión en la ficha.', 'gestion'],
  ['editar', 'despues', 7, 'edicion', 'Tener el capítulo editado con intro, portada y reels', ''],
  ['aprobar', 'despues', 9, 'entrevista', 'Revisar y aprobar el capítulo antes de publicar', ''],
  ['publicar', 'despues', 10, 'edicion', 'Publicar en YouTube, programar los reels y pegar el enlace en el capítulo', 'Se marca sola al pegar el enlace y la fecha de publicación.', 'publicado'],
  ['compartir', 'despues', 10, 'contacto', 'Enviarle a {invitado} el enlace del capítulo y los reels para que los comparta', ''],
  ['resultado_14', 'relacion', 14, 'comercial', 'Contactar a las personas que nombró {invitado} y anotar el avance en su ficha de prospecto', ''],
  ['medir', 'relacion', 14, 'edicion', 'Medir el capítulo y los reels (vistas y comentarios)', ''],
  ['visitar', 'relacion', 30, 'entrevista', 'Llamar o visitar a {invitado} para seguir conectados y pedirle que nos presente a más personas', ''],
  ['referidos', 'relacion', 30, 'contacto', 'Proponer próximos invitados a partir de los referidos de {invitado}', ''],
  ['cerrar', 'relacion', 60, 'comercial', 'Cerrar la ficha de prospecto de {invitado}: cliente con el monto vendido, o no se dio', 'Se marca sola cuando la ficha queda en «Cliente» o «No se dio».', 'cierre']
].map(([clave, etapa, dia, funcion, texto, detalle, auto]) => ({ clave, etapa, dia, funcion, texto, detalle: detalle || '', auto: auto || '' }));

// «Todo listo para grabar»: lo que se ve en el set de los capítulos. Editable
// en Podcast › Procedimiento (se guarda en PODCAST_CONFIG).
const LISTA_SET = [
  ['cam1', 'Cámaras y sonido', 'Cámara 1 (plano abierto): batería cargada y tarjeta con espacio'],
  ['cam2', 'Cámaras y sonido', 'Cámara 2 (invitado): batería cargada y tarjeta con espacio'],
  ['cam3', 'Cámaras y sonido', 'Cámara 3 (Felipe): batería cargada y tarjeta con espacio'],
  ['encuadres', 'Cámaras y sonido', 'Los tres encuadres revisados en el monitor'],
  ['mic', 'Cámaras y sonido', 'Los 2 micrófonos de brazo conectados y con el nivel de voz probado'],
  ['respaldo_audio', 'Cámaras y sonido', 'Grabación de audio de respaldo encendida'],
  ['tv', 'Set', 'Televisor encendido con el logo de Vida de Contratistas'],
  ['decoracion', 'Set', 'Grúa, estante con cascos y decoración en su lugar'],
  ['mesa', 'Set', 'Mesa limpia con las tazas del podcast'],
  ['luces', 'Set', 'Luces encendidas y persianas ajustadas'],
  ['silencio', 'Set', 'Celulares en silencio y aviso de «grabando» en la puerta'],
  ['atencion', 'Atención al invitado', 'Agua, café, bebidas y galletas listos'],
  ['estacionamiento', 'Atención al invitado', 'Estacionamiento reservado'],
  ['doc_autorizacion', 'Documentos', 'Autorización de imagen impresa'],
  ['doc_pauta', 'Documentos', 'Pauta impresa para Felipe'],
  ['doc_derivacion', 'Documentos', 'Derivación a comercial abierta en el celular o la tablet']
].map(([id, grupo, texto]) => ({ id, grupo, texto }));

function sumarDias_(fecha, n) {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function etiquetaDia_(n) { return n === 0 ? 'Día de grabación' : (n < 0 ? Math.abs(n) + ' días antes' : n + (n === 1 ? ' día después' : ' días después')); }

module.exports = { VERSION, FUNCIONES, EQUIPO_INICIAL, ETAPAS, PASOS, LISTA_SET, sumarDias_, etiquetaDia_ };
