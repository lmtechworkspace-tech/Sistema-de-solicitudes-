'use strict';

/**
 * bibliotecaEvaluacionesBanco.js — preguntas de las evaluaciones de la Biblioteca
 * (2026-12-08). Vive SOLO en el servidor: la pantalla recibe las preguntas sin la
 * respuesta correcta y el servidor corrige (bibliotecaEvaluaciones.js).
 *
 * Una evaluación por código de material. `correcta` = índice (0..3) de la opción
 * buena. Se aprueba con NOTA_MINIMA % (por defecto 80 %). Las preguntas salen de
 * lo que dice el video (guiones en Marketing/RLD_tutoriales/tutoriales/*.cjs).
 * Para agregar una evaluación: una entrada nueva con el código del material.
 */

const NOTA_MINIMA = 80;

const BANCO = {
  // Proceso interno 01 · Crear una obra nueva (obra-nueva.cjs)
  'INT-07': {
    titulo: 'Crear una obra nueva', area: 'Gestión Integral · Proceso interno', horas: 1,
    preguntas: [
      { texto: '¿Qué datos hay que pedir siempre al cliente para abrir una obra nueva?', opciones: [
        'Solo el nombre de la obra', 'Nombre, dirección con comuna y región, fechas de inicio y término, administrador de obra y visitador',
        'El RUT de cada trabajador de la obra', 'La lista de contratistas que trabajarán'], correcta: 1 },
      { texto: '¿Con qué usuario se crea el centro de costo de la obra en Gestión Integral?', opciones: [
        'Con el superusuario de RLD', 'Con el usuario de un contratista', 'Con el usuario administrador de esa constructora', 'Con cualquier usuario de la obra'], correcta: 2 },
      { texto: '¿Qué número lleva el centro de costo nuevo?', opciones: [
        'Uno al azar', 'El siguiente a la última obra creada (correlativo)', 'Siempre el 1', 'El mismo de la obra anterior'], correcta: 1 },
      { texto: '¿Desde qué usuario se duplica la documentación a la obra nueva?', opciones: [
        'Desde el superusuario de RLD, en Administración RLD › Empresas', 'Desde el usuario de la constructora', 'Desde la intranet', 'Desde el mapa de obras'], correcta: 0 },
      { texto: 'Al duplicar la documentación, ¿qué tipo de documentos se elige?', opciones: [
        'Solo administración', 'Solo prevención', 'Solo protocolos', 'Siempre Todos'], correcta: 3 },
      { texto: '¿Cómo se verifica que la duplicación quedó bien?', opciones: [
        'Llamando al cliente', 'Revisando que los documentos aparezcan en administración, prevención y protocolos de la obra nueva', 'Esperando el correo del sistema', 'No hace falta verificar'], correcta: 1 },
      { texto: 'En la intranet, la obra se registra en…', opciones: [
        'Clientes › Centros de costo, con los mismos datos y tipo Obra', 'Finanzas', 'Calidad › Personas', 'No se registra en la intranet'], correcta: 0 },
      { texto: 'Al agregar la obra al mapa, ¿qué se hace?', opciones: [
        'Se pone cualquier color', 'Se busca la dirección, se compara con Google Maps y se usa el color de la empresa y el ícono de persona trabajando',
        'Se sube una foto de la obra', 'Solo se escribe el nombre'], correcta: 1 },
    ],
  },
  // Formación interna · Cómo capacitar a un contratista (contratista2.cjs, versión interna)
  'INT-08': {
    titulo: 'Cómo capacitar a un contratista', area: 'Gestión Integral · Capacitación de contratistas', horas: 1,
    preguntas: [
      { texto: '¿Qué tres pasos tiene el trabajo del contratista en la plataforma?', opciones: [
        'Pagar, firmar y descargar', 'Registrar trabajadores y vehículos, cargar documentos y revisar sus reportes', 'Crear la obra, invitar a la mandante y cobrar', 'Solo cargar documentos'], correcta: 1 },
      { texto: '¿Cómo se escribe el RUT del trabajador?', opciones: ['Con puntos y guion', 'Sin puntos ni guion', 'Solo los primeros 8 dígitos', 'Con espacios'], correcta: 1 },
      { texto: '¿Cuál es el error más frecuente al registrar a un trabajador?', opciones: [
        'Olvidar la foto', 'Poner símbolos en la dirección (guion, numeral, apóstrofe…) o pegarla desde otro documento', 'Elegir mal la región', 'No poner el correo'], correcta: 1 },
      { texto: '¿Qué fecha define desde cuándo se piden los documentos del trabajador?', opciones: [
        'La fecha de nacimiento', 'La fecha de contrato', 'La fecha de ingreso a la obra', 'La fecha de hoy'], correcta: 2 },
      { texto: '¿Qué carga documental se recomienda usar?', opciones: ['Afecto a pago', 'Todos', 'Ninguna', 'Depende del día'], correcta: 1 },
      { texto: '¿Quién revisa y aprueba los documentos del contratista?', opciones: [
        'RLD', 'El propio contratista', 'El administrativo y el prevencionista de la obra', 'La Dirección del Trabajo'], correcta: 2 },
      { texto: 'Un trabajador no tuvo trabajo en la obra el mes completo. ¿Qué se hace con sus documentos del mes?', opciones: [
        'Se finiquita', 'Se suspenden con observación y firma', 'Se borran', 'Se cargan en blanco'], correcta: 1 },
      { texto: 'Un contratista dice que no encuentra dónde cargar los documentos de prevención. ¿Qué suele pasar?', opciones: [
        'No los tiene asignados nunca', 'Es el zoom de su pantalla: están a la derecha y debe desplazarse', 'Debe pedirlos a RLD', 'La plataforma está caída'], correcta: 1 },
    ],
  },
  // Formación interna · Cómo capacitar a un prevencionista (prevencionista.cjs, versión interna)
  'INT-09': {
    titulo: 'Cómo capacitar a un prevencionista', area: 'Gestión Integral · Capacitación de prevencionistas', horas: 1,
    preguntas: [
      { texto: '¿Cuál es el trabajo del prevencionista en Gestión Integral?', opciones: [
        'Cargar los documentos de los contratistas', 'Validar los documentos de prevención y revisar el cumplimiento para liberar los estados de pago', 'Crear las obras', 'Capacitar a los contratistas'], correcta: 1 },
      { texto: '¿En qué módulo valida los documentos?', opciones: ['Gestión documental › Reportes', 'Prevención de riesgos › Validación', 'Ingresos', 'Perfil'], correcta: 1 },
      { texto: '¿Qué dos etapas tiene la validación?', opciones: ['Cargar y borrar', 'Validación (revisar y dar estado) y Checklist (confirmar)', 'Firmar y enviar', 'Aprobar y pagar'], correcta: 1 },
      { texto: 'En Checklist, ¿para qué sirve el botón rojo?', opciones: [
        'Para borrar el documento', 'Para devolver el documento a la primera etapa y cambiarle el estado', 'Para rechazar sin comentario', 'Para enviarlo a RLD'], correcta: 1 },
      { texto: '¿Qué pasa cuando se confirma un rechazo?', opciones: [
        'Nada', 'Al contratista le llega un correo automático con el motivo', 'Se borra el documento', 'Se avisa a RLD para que lo corrija'], correcta: 1 },
      { texto: '¿Qué reporte se recomienda para revisar el cumplimiento?', opciones: ['Cumplimiento 4.0', 'El de vehículos', 'El de ingresos', 'Ninguno'], correcta: 0 },
      { texto: 'Si a un contratista le piden un documento que no corresponde, ¿quién lo puede desactivar?', opciones: [
        'El prevencionista', 'RLD', 'El supervisor del prevencionista en la constructora', 'El contratista'], correcta: 2 },
      { texto: '¿Qué PDF firma el prevencionista para el estado de pago?', opciones: [
        'El histórico (amarillo)', 'El del botón gris, con el cumplimiento del mes', 'El detalle rojo', 'Ninguno'], correcta: 1 },
    ],
  },
  // Tutorial 01 · Charlas de seguridad (charlas-supervisor.cjs)
  'RLD-06': {
    titulo: 'Charlas de seguridad (supervisor)', area: 'Gestión Integral · Prevención en terreno', horas: 1,
    preguntas: [
      { texto: '¿Dónde se programa una charla de seguridad?', opciones: ['En Charlas, con el botón Nuevo', 'En Ingresos', 'En el perfil', 'En la intranet'], correcta: 0 },
      { texto: 'Si el relator aún no tiene su cuadrilla, ¿cómo se agregan los trabajadores?', opciones: [
        'No se puede', 'Con Añadir personal y su RUT; el nombre se completa si ya está registrado', 'Escribiendo el nombre a mano', 'Pidiéndolo a RLD'], correcta: 1 },
      { texto: '¿Qué se elige en Documentos al programar la charla?', opciones: [
        'Los registros que se firmarán en la charla', 'Los contratos de trabajo', 'Las liquidaciones', 'Nada'], correcta: 0 },
      { texto: '¿Quiénes se asignan como responsables de firmar?', opciones: [
        'El jefe de terreno y prevención de riesgos', 'Solo el contratista', 'RLD', 'El mandante'], correcta: 0 },
      { texto: 'Un trabajador que no es de la cuadrilla llega a la charla. ¿Qué se hace?', opciones: [
        'Se le manda a casa', 'En Gestión, Añadir participante con su RUT', 'Se crea otra charla', 'Firma en papel'], correcta: 1 },
      { texto: '¿Para qué sirve el botón amarillo en la lista de participantes?', opciones: [
        'Para firmar', 'Para marcar al trabajador como ausente', 'Para eliminarlo', 'Para enviarle un correo'], correcta: 1 },
      { texto: '¿Qué indica que una charla aparezca en verde?', opciones: [
        'Que fue rechazada', 'Que todos los trabajadores firmaron o quedaron ausentes', 'Que está vencida', 'Que no tiene relator'], correcta: 1 },
      { texto: 'Después de que firma el relator, ¿quién sigue?', opciones: [
        'Nadie', 'El jefe de terreno, desde su usuario o su correo', 'El contratista', 'RLD'], correcta: 1 },
    ],
  },
  // Tutorial 03 · Charla AST (charla-ast.cjs)
  'RLD-08': {
    titulo: 'Charla AST (supervisor)', area: 'Gestión Integral · Prevención en terreno', horas: 1,
    preguntas: [
      { texto: '¿Qué botón del menú abre la Charla AST?', opciones: ['El verde', 'El azul', 'El rojo', 'El amarillo'], correcta: 1 },
      { texto: 'Al elegir el relator, ¿qué aparece si tiene cuadrilla registrada?', opciones: [
        'Nada', 'La lista de trabajadores que recibirán la charla', 'Sus documentos', 'Su contrato'], correcta: 1 },
      { texto: '¿Qué se indica sobre el día anterior?', opciones: [
        'Si hubo accidentes o incidentes', 'Cuántos trabajadores faltaron', 'La hora de término', 'El clima'], correcta: 0 },
      { texto: '¿Cuándo una sola firma vale para la AST y la charla diaria?', opciones: [
        'Siempre', 'Cuando coinciden el día, el relator y la obra', 'Nunca', 'Solo los lunes'], correcta: 1 },
      { texto: 'Si llega un trabajador prestado de otra cuadrilla, ¿qué se hace?', opciones: [
        'Añadir participante con su RUT', 'Crear otra AST', 'No puede participar', 'Firma el relator por él'], correcta: 0 },
      { texto: '¿Cómo se marca a alguien que no asistió?', opciones: ['Con el botón amarillo (ausente)', 'Borrándolo', 'Con el botón verde', 'No se marca'], correcta: 0 },
      { texto: 'Si el relator rechaza la AST, ¿qué pasa?', opciones: [
        'Pasa al jefe de terreno', 'El proceso termina y queda incompleto', 'Se vuelve a programar sola', 'Se aprueba igual'], correcta: 1 },
      { texto: 'Cuando el relator aprueba y firma, ¿qué ocurre?', opciones: [
        'Le llega un aviso al jefe de terreno para que firme', 'Se cierra sin más firmas', 'Se envía al contratista', 'Se borra'], correcta: 0 },
    ],
  },
  // Tutorial 04 · Permisos de trabajo (permisos-trabajo.cjs)
  'RLD-09': {
    titulo: 'Permisos de trabajo (supervisor)', area: 'Gestión Integral · Prevención en terreno', horas: 1,
    preguntas: [
      { texto: '¿En qué se diferencia la cuadrilla del permiso de trabajo?', opciones: [
        'Es la misma de las charlas', 'Es independiente: registra solo a quienes reciben el permiso', 'No tiene cuadrilla', 'La define RLD'], correcta: 1 },
      { texto: '¿Qué se vincula al permiso para trabajos como altura?', opciones: ['Una lista de chequeo', 'Un contrato', 'Una liquidación', 'Nada'], correcta: 0 },
      { texto: '¿Qué datos se completan al programar el permiso?', opciones: [
        'Obra, ubicación, fecha, relator, tipo de trabajo, horario y responsables', 'Solo la fecha', 'El sueldo de los trabajadores', 'La patente de los vehículos'], correcta: 0 },
      { texto: 'Al completar el permiso, ¿cómo se responden los datos?', opciones: ['Sí, no o no aplica', 'Con un número', 'Con una foto', 'No se responden'], correcta: 0 },
      { texto: 'Después de completar el permiso, ¿qué se toca?', opciones: ['Guardar permiso', 'Cerrar sesión', 'Borrar', 'Imprimir'], correcta: 0 },
      { texto: '¿Cómo firma cada trabajador?', opciones: ['Con su botón verde', 'En papel', 'Por correo', 'No firma'], correcta: 0 },
      { texto: '¿Quién responde la lista de chequeo vinculada?', opciones: [
        'El relator o revisor, con sí, no o no aplica y observaciones', 'El contratista', 'RLD', 'El mandante'], correcta: 0 },
      { texto: 'Cuando el relator firma, ¿a quién pasan el permiso y la lista de chequeo?', opciones: [
        'El permiso al jefe de terreno y la lista al prevencionista', 'Ambos al contratista', 'Ambos a RLD', 'A nadie'], correcta: 0 },
    ],
  },
};

module.exports = { BANCO, NOTA_MINIMA };
