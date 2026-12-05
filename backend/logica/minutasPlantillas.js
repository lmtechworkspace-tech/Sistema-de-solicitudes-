'use strict';

/**
 * minutasPlantillas.js — PLANTILLAS DE MINUTA con pasos estándar (2026-12-05).
 *
 * Pedido del Director (WhatsApp, 05-12): el podcast «Vida de Contratistas»
 * necesita un procedimiento de punta a punta que se respete: quién contacta y
 * coordina al invitado, quién lo recibe (agua, café, bebidas, galletas), la
 * ficha comercial que llena Felipe en la entrevista para comercial, quién lo
 * despide (foto, reacciones, preguntas) y la relación posterior (visitas,
 * referidos). Decisión del dueño (05-12): NO hay módulo ni rol comercial en
 * SIGSO; lo de comercial viaja como DERIVACIÓN (minutasDerivacion.js): Word
 * editable que producción envía al equipo comercial y cuyo resultado anota
 * en los seguimientos. El procedimiento escrito está en el Doc «Proceso estándar del
 * podcast · Vida de Contratistas»; esta plantilla es su control en SIGSO.
 *
 * Una plantilla crea una minuta normal (Calidad › Reuniones › Minutas) con:
 *  - sesiones fijas (Preparación, Grabación, Seguimiento);
 *  - temas con la ficha a llenar;
 *  - un compromiso por paso, con el responsable del ROL y la fecha contada
 *    desde el día de referencia (G = grabación). Con cuenta y fecha, cada paso
 *    es una tarea en Mi trabajo (lo hace minutas.importar).
 * Un rol sin persona queda como nombre libre «Por asignar · <rol>», que se
 * conecta después con «Conectar personas».
 */

const PODCAST = {
  id: 'podcast',
  nombre: 'Capítulo de podcast',
  descripcion: 'Vida de Contratistas: los pasos del procedimiento, desde el contacto con el invitado hasta el resultado de la derivación a comercial, con fecha contada desde la grabación.',
  derivacion: true,
  referencia: 'Fecha de grabación',
  campos: [
    { clave: 'invitado', nombre: 'Invitado', requerido: true },
    { clave: 'cargo', nombre: 'Cargo del invitado' },
    { clave: 'empresa', nombre: 'Empresa del invitado' }
  ],
  roles: [
    { clave: 'produccion', nombre: 'Producción', ayuda: 'Contacta al invitado, coordina fecha y temas, autorizaciones y la ficha.' },
    { clave: 'entrevistador', nombre: 'Entrevistador', ayuda: 'Conduce la entrevista y llena la derivación a comercial.', sugerir: 'felipe alvarez' },
    { clave: 'anfitrion', nombre: 'Anfitrión', ayuda: 'Recibe al invitado con la atención y lo despide.' },
    { clave: 'camara', nombre: 'Cámara y sonido', ayuda: 'Set, grabación, minutos y respaldo.' },
    { clave: 'edicion', nombre: 'Edición', ayuda: 'Capítulo, miniatura y reels.' },
    { clave: 'aprobacion', nombre: 'Aprobación', ayuda: 'Revisa el capítulo antes de publicar.' },
    { clave: 'redes', nombre: 'Redes', ayuda: 'Publica y le envía el link al invitado.' }
  ],
  // sesion: 0 Preparación · 1 Grabación · 2 Seguimiento. dias: desde G.
  pasos: [
    [-21, 0, 'produccion', 'Contactar a {invitado} y confirmar su interés en el podcast'],
    [-18, 0, 'produccion', 'Acordar con {invitado} y el entrevistador la fecha, hora, lugar y temas'],
    [-14, 0, 'produccion', 'Enviar a {invitado} la autorización de imagen y pedirle fotos u objetos'],
    [-14, 0, 'produccion', 'Pedir a comercial los antecedentes de {invitado}{empresa_de}: si ya es cliente y qué oportunidades hay (para el entrevistador)'],
    [-7, 0, 'entrevistador', 'Tener lista la pauta personalizada del capítulo con {invitado}'],
    [-7, 0, 'anfitrion', 'Reservar set y estacionamiento; comprar agua, café, bebidas y galletas'],
    [-1, 0, 'produccion', 'Recordar a {invitado} la hora, dirección, estacionamiento y qué traer'],
    [-1, 0, 'camara', 'Probar el equipo y cargar baterías y tarjetas'],
    [0, 1, 'anfitrion', 'Recibir a {invitado} en la entrada y ofrecerle agua, café, bebidas y galletas'],
    [0, 1, 'produccion', 'Firmar la autorización de imagen y recibir fotos u objetos'],
    [0, 1, 'entrevistador', 'Llenar la derivación a comercial durante la entrevista: acuerdos, contactos y oportunidades'],
    [0, 1, 'camara', 'Grabar, anotar los minutos de las frases buenas y respaldar en dos lugares'],
    [0, 1, 'anfitrion+entrevistador', 'Despedir a {invitado}: foto juntos, testimonio corto, preguntas y reacciones'],
    [0, 1, 'produccion', 'Registrar la ficha del invitado en esta minuta, con sus reacciones y la foto'],
    [1, 2, 'entrevistador', 'Completar y revisar la derivación a comercial de {invitado}'],
    [1, 2, 'produccion', 'Descargar la derivación en Word y enviarla al equipo comercial'],
    [2, 2, 'produccion', 'Enviar el agradecimiento a {invitado}'],
    [7, 2, 'edicion', 'Tener el capítulo editado con intro, miniatura y reels'],
    [9, 2, 'aprobacion', 'Revisar y aprobar el capítulo'],
    [10, 2, 'redes', 'Publicar el capítulo, programar los reels y enviarle el link a {invitado}'],
    [14, 2, 'produccion', 'Preguntar a comercial si contactó a {invitado} y a quienes nombró; anotar el resultado en la derivación'],
    [14, 2, 'produccion', 'Medir el capítulo y escribir el informe corto'],
    [30, 2, 'produccion', 'Preguntar a comercial por la visita o llamada a {invitado} y los referidos; actualizar el resultado'],
    [30, 2, 'produccion', 'Proponer próximos invitados a partir de los referidos de {invitado}'],
    [60, 2, 'produccion', 'Cerrar con comercial el resultado de la derivación de {invitado} (se concretó, sigue abierta o no)']
  ],
  sesiones: [[-21, 'Preparación'], [0, 'Grabación'], [1, 'Seguimiento']],
  temas: [
    [1, 'Ficha del invitado', 'La completa producción el día de la grabación. Lo comercial (contacto, acuerdos, referidos) va en «Derivación a comercial», arriba de la minuta.',
      '## Datos\n- Nombre: {invitado}\n- Cargo: {cargo}\n- Empresa: {empresa}\n- Redes:\n## Reacciones\n- Qué le gustó:\n- Qué preguntó:\n- Qué le preocupa:\n## Registro\n- Foto con el entrevistador: sí / no\n- Testimonio en video: sí / no\n- Autorización firmada: sí / no']
  ]
};

const PLANTILLAS = { podcast: PODCAST };

function sumarDias_(fecha, n) {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function etiquetaDia_(n) { return n === 0 ? 'Día de grabación' : 'G' + (n > 0 ? '+' : '−') + Math.abs(n); }

// Lo que la pantalla necesita para el formulario (sin los pasos internos).
function resumenPlantillas_() {
  return Object.keys(PLANTILLAS).map((k) => {
    const p = PLANTILLAS[k];
    return { id: p.id, nombre: p.nombre, descripcion: p.descripcion, referencia: p.referencia, campos: p.campos, roles: p.roles, pasos: p.pasos.length };
  });
}

/**
 * Arma { minuta, compromisos } en el formato de minutas.importar.
 * `d` = { plantilla, fecha (G), invitado, cargo, empresa, roles: { clave: {email, nombre} } }.
 * `hoy`: un paso cuya fecha ya pasó queda para hoy (no nace vencido).
 */
function armar_(d, hoy) {
  const p = PLANTILLAS[d.plantilla];
  if (!p) return { error: 'La plantilla no existe.' };
  const G = String(d.fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(G)) return { error: 'Indica la ' + p.referencia.toLowerCase() + '.' };
  const v = {};
  p.campos.forEach((c) => { v[c.clave] = String((d[c.clave] == null ? '' : d[c.clave])).trim().slice(0, 160); });
  const falta = p.campos.find((c) => c.requerido && !v[c.clave]);
  if (falta) return { error: 'Escribe ' + falta.nombre.toLowerCase() + '.' };
  v.empresa_de = v.empresa ? ' (' + v.empresa + ')' : '';
  const poner = (s) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : ''));
  const roles = {};
  p.roles.forEach((r) => {
    const x = (d.roles || {})[r.clave] || {};
    const email = String(x.email || '').trim().toLowerCase();
    const nombre = String(x.nombre || '').trim().slice(0, 120);
    roles[r.clave] = email || nombre ? { email, nombre } : { email: '', nombre: 'Por asignar · ' + r.nombre };
  });
  const participantes = [];
  p.roles.forEach((r) => {
    const x = roles[r.clave];
    if (/^Por asignar/.test(x.nombre) && !x.email) return;
    const ya = participantes.find((q) => (x.email && q.email === x.email) || (!x.email && q.nombre === x.nombre));
    if (ya) ya.cargo += ' · ' + r.nombre; else participantes.push({ email: x.email, nombre: x.nombre, cargo: r.nombre });
  });
  const sesiones = p.sesiones.map((s, i) => ({ sesion_id: 'pl-' + i, fecha: sumarDias_(G, s[0]), titulo: s[1] }));
  const compromisos = p.pasos.map((s, i) => {
    const fecha = sumarDias_(G, s[0]);
    return {
      numero: i + 1, sesion: s[1], texto: poner(s[3]),
      responsables: s[2].split('+').map((k) => roles[k]),
      fecha_limite: hoy && fecha < hoy ? hoy : fecha,
      plazo_texto: etiquetaDia_(s[0])
    };
  });
  const roster = p.roles.map((r) => '- **' + r.nombre + ':** ' + (roles[r.clave].email && !roles[r.clave].nombre ? roles[r.clave].email : roles[r.clave].nombre)).join('\n');
  const temas = [[0, 'Roles del capítulo', 'Cada rol tiene una persona con nombre; sus pasos quedan en su Mi trabajo.', roster]].concat(p.temas)
    .map((t) => ({ sesion_id: 'pl-' + t[0], titulo: t[1], intro: poner(t[2]), cuerpo: poner(t[3]) }));
  return {
    minuta: {
      titulo: 'Podcast · ' + v.invitado,
      subtitulo: 'Vida de Contratistas' + (v.cargo || v.empresa ? ' · ' + [v.cargo, v.empresa].filter(Boolean).join(', ') : ''),
      fecha: G,
      objetivo: 'Grabar el capítulo con ' + v.invitado + ' y aprovechar la visita como relación comercial: acuerdos, contactos y referidos.',
      resumen: 'Minuta creada desde la plantilla «' + p.nombre + '». Los pasos siguen el procedimiento estándar del podcast; lo comercial (acuerdos, contactos, oportunidades) va en la **derivación a comercial**, que se descarga en Word y se envía al equipo comercial.',
      participantes, sesiones, temas
    },
    compromisos,
    // Lo que ya se sabe para la derivación a comercial (minutasDerivacion).
    derivacion: p.derivacion ? {
      invitado: { nombre: v.invitado, cargo: v.cargo, empresa: v.empresa },
      preparado_por: roles.entrevistador && !/^Por asignar/.test(roles.entrevistador.nombre) ? (roles.entrevistador.nombre || roles.entrevistador.email) : ''
    } : null
  };
}

module.exports = { PLANTILLAS, resumenPlantillas_, armar_, sumarDias_ };
