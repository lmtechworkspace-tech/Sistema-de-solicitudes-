'use strict';
/**
 * bibliotecaPresentaciones.js — la presentación de cada empresa en la Biblioteca (27-12-2026).
 *
 * Texto de partida, sacado de sus páginas públicas, sus brochures y el catálogo del grupo. Quien
 * administra la Biblioteca lo cambia desde la pantalla (queda en BIBLIOTECA_EMPRESAS.presentacion)
 * y desde ahí manda lo guardado. Aquí no van links de Drive ni datos de personas: el código es público.
 *
 * catalogo.estado: LISTO (tiene el suyo), GRUPO (sale dentro del catálogo del grupo), FALTA, NO_APLICA.
 */
const CAMPOS_TEXTO = ['tipo', 'frase', 'que_hace', 'para_quien', 'relacion'];

const PRESENTACIONES = {
  gde: { tipo: 'Plataforma', frase: 'Personas, firma y prevención en un solo sistema.',
    que_hace: 'Automatiza la administración de una empresa: crea, respalda y controla los documentos de la organización y de sus trabajadores. Une Recursos Humanos y Prevención de Riesgos en el mismo lugar.',
    para_quien: 'Empresas que administran personal y tienen que cumplir en lo laboral y en prevención. Tiene versión agrícola.',
    puntos: ['Contratación y ficha del trabajador', 'Firma electrónica de documentos', 'Remuneraciones y asistencia', 'Prevención: charlas, EPP, inspecciones y hallazgos', 'Reclutamiento', 'Alertas de documentos y firmas pendientes'],
    relacion: 'Se administra desde ADM GDE.', mascotas: ['gestyn'], colores: ['#013c2d', '#0b6b4f', '#e9f3ee'], catalogo: { estado: 'LISTO' } },
  admgde: { tipo: 'Plataforma interna', frase: 'Desde aquí se administra a los clientes de GDE.',
    que_hace: 'Es la plataforma de gestión interna: prospectos y cartera de clientes, cotizaciones, marketing, finanzas y comunicaciones.',
    para_quien: 'Los equipos comercial, de marketing y de administración del grupo. No la usan los clientes.',
    puntos: ['Prospectos y cartera de clientes', 'Cotizaciones y notas de venta', 'Reportes de ventas y comisiones', 'Material de apoyo y solicitudes a marketing', 'Mensajería y campañas de correo'],
    relacion: 'Es el lado interno de GDE.', mascotas: ['admi'], colores: ['#5b6b8c', '#eef1f7'], catalogo: { estado: 'LISTO' } },
  rld: { tipo: 'Empresa de software', frase: 'Software a la medida de cada empresa.',
    que_hace: 'Respaldo Legal de Documentos diseña y construye software a medida para mejorar la gestión documental, la trazabilidad y la operación de cada cliente.',
    para_quien: 'Empresas de distintas industrias que necesitan ordenar sus procesos y documentos.',
    puntos: ['Desarrollo web y aplicaciones móviles', 'Gestión documental digital', 'Automatización de procesos', 'Integraciones entre sistemas'],
    relacion: 'Es la dueña de Gestión Integral (GI): sus videos, tutoriales y testimonios están ahí.', mascotas: ['kirko'], colores: ['#1f4e96', '#e6edf7'], catalogo: { estado: 'FALTA' } },
  gi: { tipo: 'Plataforma de RLD', frase: 'El control de contratistas, digital y en línea.',
    que_hace: 'Digitaliza y respalda los procesos administrativos de las empresas mandantes: documentos de contratistas, hoja de ruta, prevención de riesgos y evaluación.',
    para_quien: 'Empresas mandantes que trabajan con contratistas. La versión original es para constructoras; la agrícola es una versión aparte.',
    puntos: ['Control documental de contratistas', 'Hoja de ruta digital con firmas', 'Prevención de riesgos', 'Evaluación y ranking de contratistas', 'Boletas de garantía y parte diario', 'Alertas de rechazo y vencimiento'],
    relacion: 'Es la plataforma de RLD.', mascotas: ['capi'], colores: ['#1b2b44', '#1f4e96', '#eef1f6'], catalogo: { estado: 'FALTA' } },
  econtratistas: { tipo: 'Portal', frase: 'Donde las obras encuentran a sus contratistas.',
    que_hace: 'Portal de la construcción que conecta obras y proyectos con contratistas y profesionales. Se busca por especialidad y por región.',
    para_quien: 'Contratistas que quieren mostrarse, y obras o empresas que necesitan encontrarlos.',
    puntos: ['Búsqueda por especialidad y región', 'Planes Platinium, Gold y Silver', 'Portal de licitaciones', 'Portal profesional'],
    relacion: 'Su podcast es Vida de Contratistas.', mascotas: ['toc'], colores: ['#f0820f', '#1d1d1b', '#fdf0e1'], catalogo: { estado: 'FALTA' } },
  portalasesor: { tipo: 'Portal', frase: 'Prevención, legal y contabilidad en un solo portal.',
    que_hace: 'Es un directorio de asesores: reúne a prevencionistas, abogados y contadores para que las empresas encuentren al que necesitan.',
    para_quien: 'Asesores que quieren mostrarse y empresas que buscan uno.',
    puntos: ['Prevención de riesgos', 'Asesoría legal', 'Contabilidad', 'Buscador de asesores', 'Inscripción con cotización y firma'],
    relacion: '', mascotas: ['hidri'], colores: ['#1c8840', '#141414', '#1b2d4b'], catalogo: { estado: 'FALTA' } },
  homepymes: { tipo: 'Empresa de servicios', frase: 'La asesoría integral para pymes y contratistas.',
    que_hace: 'Lleva la administración mensual de pymes, contratistas y subcontratistas: contabilidad, recursos humanos, remuneraciones y prevención de riesgos.',
    para_quien: 'Pymes, contratistas y subcontratistas, sobre todo del rubro de la construcción.',
    puntos: ['Contabilidad mensual e impuestos', 'Contratos, finiquitos y liquidaciones', 'Prevención de riesgos', 'Creación de empresas', 'Administración de plataformas de subcontratación'],
    relacion: 'Es la empresa de servicios mensuales del grupo HomeBusiness.', mascotas: ['hompy'], colores: ['#d98b10', '#2b2b2b', '#fdf3e0'], catalogo: { estado: 'GRUPO' } },
  homeprevise: { tipo: 'Empresa de servicios', frase: 'Prevención de riesgos, mensual o por trabajo.',
    que_hace: 'Entrega servicios de prevención de riesgos, mensuales y puntuales.',
    para_quien: 'Empresas y contratistas que deben cumplir en seguridad y salud en el trabajo.',
    puntos: ['Asesor en prevención en terreno', 'Reglamento interno (RIOHS)', 'Comité paritario', 'Documentos de seguridad', 'Administración de plataformas externas'],
    relacion: 'Parte del grupo HomeBusiness.', mascotas: ['renato'], colores: ['#2f8f3a', '#e8f4ea'], catalogo: { estado: 'GRUPO' } },
  homeconsulting: { tipo: 'Empresa de servicios', frase: 'Contabilidad y tributaria para casos puntuales.',
    que_hace: 'Hace servicios puntuales de auditoría contable y tributaria.',
    para_quien: 'Empresas que necesitan resolver un tema contable o tributario específico.',
    puntos: ['Creación y modificación de empresas', 'Iniciación de actividades', 'Operación Renta', 'Balance anual'],
    relacion: 'Parte del grupo HomeBusiness.', mascotas: ['suma'], colores: ['#2b8fc4', '#e6f3fa'], catalogo: { estado: 'GRUPO' } },
  virtualbaas: { tipo: 'Empresa de servicios', frase: 'Marketing, diseño y asesoría en ventas.',
    que_hace: 'Diseña y mantiene la imagen de las empresas: marca, páginas web y material de presentación. También asesora en ventas.',
    para_quien: 'Empresas que necesitan imagen, material gráfico o página web.',
    puntos: ['Páginas web', 'Presentaciones de servicios', 'Credenciales, carpetas y calendarios corporativos', 'Marca para vehículos'],
    relacion: 'Parte del grupo HomeBusiness.', mascotas: ['remolina'], colores: ['#e07a3a', '#fcefe6'], catalogo: { estado: 'GRUPO' } },
  homebusiness: { tipo: 'Grupo', frase: 'El grupo que reúne a las empresas de servicios.',
    que_hace: 'Reúne a HomePymes, HomePrevise, HomeConsulting y Virtual BaaS. Aquí va el material que sirve para todas.',
    para_quien: 'Quien necesite presentar al grupo completo.', puntos: ['HomePymes', 'HomePrevise', 'HomeConsulting', 'Virtual BaaS'],
    relacion: '', mascotas: ['hompy'], colores: ['#33415c', '#eef0f5'], catalogo: { estado: 'LISTO' } },
  ayb: { tipo: 'Empresa agrícola', frase: 'Servicios agrícolas.', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: ['cepa'], colores: ['#a81d1d', '#f8e9e9'], catalogo: { estado: 'FALTA' } },
  vdc: { tipo: 'Podcast', frase: 'Historias de quienes trabajan en la construcción.',
    que_hace: 'Es el podcast de contratistas, profesionales y proveedores de la construcción. Cada capítulo tiene su entrevista completa, sus reels y su portada.',
    para_quien: 'Gente de la construcción. Sirve para acercarse a contratistas y profesionales.',
    puntos: ['Capítulos completos', 'Reels de cada entrevista', 'Textos para publicar', 'Portadas'],
    relacion: 'Es el podcast de E-Contratistas, conducido junto a Vico.', mascotas: ['vico'], colores: ['#b0542a', '#1d1d1b', '#f7ece6'], catalogo: { estado: 'NO_APLICA' } },
  faas: { tipo: 'Empresa', frase: '', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: ['epi'], colores: ['#4a5568'], catalogo: { estado: 'FALTA' } },
  procae: { tipo: 'Empresa', frase: '', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: ['emu'], colores: ['#ff1f27', '#1f2138'], catalogo: { estado: 'FALTA' } },
  interno: { tipo: 'Uso interno', frase: 'Cómo trabajamos por dentro.', que_hace: 'Videos y capacitaciones sobre SIGSO y los procesos del grupo.', para_quien: 'El personal. No se envía a clientes.',
    puntos: [], relacion: '', mascotas: ['sigo'], colores: ['#0d6b86'], catalogo: { estado: 'NO_APLICA' } }
};

const ESTADOS_CATALOGO = [['LISTO', 'Tiene catálogo'], ['GRUPO', 'Está en el catálogo del grupo'], ['CONSTRUCCION', 'En construcción'], ['FALTA', 'Falta hacerlo'], ['NO_APLICA', 'No necesita']];

const MASCOTAS = [
  { id: 'vico', nombre: 'Vico', que: 'El micrófono con casco', imagen: 'assets/podcast/vico-saludo.webp', color: '#b0542a', empresas: ['econtratistas', 'vdc'],
    descripcion: 'Conduce el podcast Vida de Contratistas y acompaña a E-Contratistas. Es cercano y de obra.', redes: [] },
  { id: 'hompy', nombre: 'Hompy', que: 'El rinoceronte', imagen: 'assets/hompy/hompy.webp', color: '#d98b10', empresas: ['homepymes', 'homebusiness'],
    descripcion: 'La cara de HomePymes. Tiene sus propias redes y saluda en fechas importantes.',
    redes: [{ red: 'instagram', url: 'https://www.instagram.com/hompyhp' }, { red: 'tiktok', url: 'https://www.tiktok.com/@hompyhp' }] },
  { id: 'gestyn', nombre: 'Gestyn', que: 'La tablet verde', imagen: 'assets/marcas/gestyn.webp', color: '#0b6b4f', empresas: ['gde'],
    descripcion: 'La mascota de GDE. Explica la plataforma y celebra las fechas de la campaña.', redes: [] },
  // Aprobadas el 27-12-2026: una para cada empresa y plataforma que no tenía.
  { id: 'capi', nombre: 'Capi', que: 'El perro pastor de obra', imagen: 'assets/mascotas/capi.webp', color: '#1b2b44', empresas: ['gi'],
    descripcion: 'Un border collie que mantiene al grupo en orden, avisa y no deja solo a nadie: lo que hace la plataforma con los contratistas. Su nombre viene de capataz.', redes: [] },
  { id: 'kirko', nombre: 'Kirko', que: 'El quirquincho programador', imagen: 'assets/mascotas/kirko.webp', color: '#1f4e96', empresas: ['rld'],
    descripcion: 'Lleva su protección encima: el caparazón es un servidor que cuida la información de cada cliente. Anda con notebook y audífonos.', redes: [] },
  { id: 'toc', nombre: 'Toc', que: 'El carpintero negro', imagen: 'assets/mascotas/toc.webp', color: '#f0820f', empresas: ['econtratistas'],
    descripcion: 'Un pájaro del sur de Chile con nombre de oficio. Toca puertas: conecta a quien necesita una obra con quien la sabe hacer.', redes: [] },
  { id: 'muni', nombre: 'Muni', que: 'El edificio municipal', imagen: 'assets/mascotas/muni.webp', color: '#c5160c', empresas: ['gi'],
    descripcion: 'La cara de Municipio Gestión Documental. Es el edificio de su logo, con vida: atiende y firma en línea.', redes: [] },
  { id: 'admi', nombre: 'Admi', que: 'El maletín inteligente', imagen: 'assets/mascotas/admi.webp', color: '#0f4a35', empresas: ['admgde'],
    descripcion: 'La cartera de clientes, literalmente. Es hermano de Gestyn: uno atiende hacia afuera y el otro ordena por dentro.', redes: [] },
  { id: 'hidri', nombre: 'Hidri', que: 'La hidra de tres cabezas', imagen: 'assets/mascotas/hidri.webp', color: '#1c8840', empresas: ['portalasesor'],
    descripcion: 'Tres asesores en un solo cuerpo: prevencionista con casco y antiparras, abogado con corbata y martillo, y contador con lápiz y calculadora. Siempre se ponen de acuerdo.', redes: [] },
  { id: 'renato', nombre: 'Renato', que: 'La ranita de Darwin', imagen: 'assets/mascotas/renato.webp', color: '#2f8f3a', empresas: ['homeprevise'],
    descripcion: 'En su especie el papá protege a las crías dentro del cuerpo: la mejor imagen de la prevención. Lleva chaleco, arnés y a su cría con casco.', redes: [] },
  { id: 'suma', nombre: 'Suma', que: 'La gata de almacén', imagen: 'assets/mascotas/suma.webp', color: '#1f2a44', empresas: ['homeconsulting'],
    descripcion: 'Todo almacén de barrio tiene su gato. Suma lleva las cuentas y no se le pierde una boleta.', redes: [] },
  { id: 'remolina', nombre: 'Remolina', que: 'El remolino de papel', imagen: 'assets/mascotas/remolina.webp', color: '#2b3563', empresas: ['virtualbaas'],
    descripcion: 'Un juguete muy chileno que también es la forma del logo de Virtual BaaS. Con una buena idea se mueve y todos la miran.', redes: [] },
  { id: 'cepa', nombre: 'Cepa', que: 'La chinita de la viña', imagen: 'assets/mascotas/cepa.webp', color: '#7d1220', empresas: ['ayb'],
    descripcion: 'La chinita cuida la parra de los pulgones. Cepa pone las manos que la viña necesita en cada temporada.', redes: [] },
  { id: 'epi', nombre: 'Epi', que: 'El cangrejo ermitaño', imagen: 'assets/mascotas/epi.webp', color: '#2e5f7a', empresas: ['faas'],
    descripcion: 'Nace sin protección y sale a buscar la suya: eligió un casco de obra y no trabaja sin sus elementos de protección.', redes: [] },
  { id: 'emu', nombre: 'Emu', que: 'El emú que practica', imagen: 'assets/mascotas/emu.webp', color: '#1f2138', empresas: ['procae'],
    descripcion: 'Su nombre viene de «emulador». Practica, se equivoca, se ríe y vuelve a intentar hasta que le sale.', redes: [] },
  { id: 'sigo', nombre: 'Sigo', que: 'El pulpo que da seguimiento', imagen: 'assets/mascotas/sigo.webp', color: '#17304f', empresas: ['interno'],
    descripcion: 'La mascota de SIGSO. Su nombre viene de «sigo tu solicitud»: tiene un brazo para cada cosa y avisa cuando está listo.', redes: [] }
];

const VACIA = { tipo: '', frase: '', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: [], colores: [], catalogo: { estado: 'FALTA', url: '' } };
function base(id) { return Object.assign({}, VACIA, PRESENTACIONES[id] || {}); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max); }

/** Deja solo lo conocido y con largo razonable. Lo que no viene se conserva de «antes». */
function limpiar(d, antes, mascotas) {
  d = d || {}; antes = Object.assign({}, VACIA, antes || {});
  const r = {};
  CAMPOS_TEXTO.forEach((k) => { r[k] = d[k] === undefined ? antes[k] : texto_(d[k], k === 'frase' || k === 'tipo' ? 120 : 600); });
  const puntos = d.puntos === undefined ? antes.puntos : (Array.isArray(d.puntos) ? d.puntos : String(d.puntos).split(/\r?\n/));
  r.puntos = puntos.map((x) => texto_(x, 120)).filter(Boolean).slice(0, 10);
  r.mascotas = (Array.isArray(d.mascotas) ? d.mascotas : antes.mascotas).filter((m) => (mascotas || MASCOTAS).some((x) => x.id === m));
  const colores = d.colores === undefined ? antes.colores : (Array.isArray(d.colores) ? d.colores : String(d.colores).split(/[\s,;]+/));
  r.colores = colores.map((c) => texto_(c, 7).toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)).slice(0, 8);
  const c = d.catalogo || antes.catalogo || {};
  const url = texto_(c.url, 600);
  r.catalogo = { estado: ESTADOS_CATALOGO.some((x) => x[0] === c.estado) ? c.estado : 'FALTA', url: /^https:\/\/[^\s"'<>\\]+$/.test(url) ? url : '' };
  return r;
}

// La información de cada apartado: qué hay, cuándo usarlo y qué cuidar. Quien administra la cambia en
// pantalla (BIBLIOTECA_APARTADOS), para todas las empresas, para una sola o para un grupo.
const INFO = {
  'area:comercial': { de_que: 'Lo que necesitas para presentar, cotizar y vender, de todas las empresas.', cuando: 'Antes de una reunión, para responder a un cliente que pregunta o para dejarle algo después de conversar.', cuidado: 'Manda siempre el link de aquí y no un archivo guardado: así el cliente ve la última versión.' },
  'area:marketing': { de_que: 'Qué se publica, dónde y cuándo, y todo el material para hacerlo.', cuando: 'Para planificar el mes, ver en qué va cada publicación y no repetir lo que ya salió.', cuidado: 'Anota aquí la publicación antes de programarla en Metricool y, cuando salga, deja su link.' },
  'area:mascotas': { de_que: 'Quién es cada personaje, a qué empresa acompaña y todo su material.', cuando: 'Para stickers, saludos y piezas cercanas en redes.', cuidado: 'Cada mascota habla solo por su empresa. No la mezcles con otra marca ni cambies sus colores.' },
  'area:ideas': { de_que: 'Lo que falta: pídelo aquí y apoya lo que otros ya pidieron.', cuando: 'Cuando no encuentras un material o se te ocurre uno que ayudaría.', cuidado: 'Antes de pedir, mira si alguien ya lo pidió y apóyalo: lo más apoyado se ve primero.' },
  'area:contactos': { de_que: 'Quién trabaja en cada empresa, con su cargo y cómo ubicarlo.', cuando: 'Para enviar un comunicado, coordinar una asesoría o saber a quién preguntar.', cuidado: 'Son datos personales: no los compartas fuera del grupo. En correos masivos usa copia oculta.' },
  'area:fechas': { de_que: 'Todo el material ordenado por año y mes.', cuando: 'Para encontrar algo que recuerdas por la fecha, o para saber qué está quedando antiguo.', cuidado: '«Modificado» es la fecha del archivo en Drive, no la de su publicación.' },
  'area:capitulos': { de_que: 'Todo lo que se publica de «Vida de Contratistas», capítulo por capítulo.', cuando: 'Para publicar un reel, mandar un episodio o buscar su texto.', cuidado: 'Usa la versión vigente del episodio y respeta lo marcado «No publicar».' },
  'area:todo': { de_que: 'Todo el material de todas las empresas, con filtros.', cuando: 'Cuando sabes qué tipo de material buscas, pero no de qué empresa es.', cuidado: '' },
  'sec:videos': { de_que: 'Para mostrar qué hace y enviarlo a un cliente.', cuando: 'En un primer contacto o después de una reunión.', cuidado: 'Los oficiales son los aprobados. Se comparten solo para ver, sin descarga.' },
  'sec:presentaciones': { de_que: 'Para una reunión: presentaciones y brochures.', cuando: 'Para proyectar en una reunión o dejarle algo al cliente al terminar.', cuidado: 'Revisa que precios, teléfonos y fechas sigan vigentes antes de mostrarla.' },
  'sec:flyers': { de_que: 'Para imprimir o mandar como imagen.', cuando: 'Para WhatsApp, ferias o una visita.', cuidado: 'Para la imprenta usa el PDF o el editable; la imagen es solo para pantalla.' },
  'sec:publicaciones': { de_que: 'Reels, carruseles y estados listos para las redes.', cuando: 'Para preparar el calendario del mes o volver a usar una pieza que funcionó.', cuidado: 'Solo Marketing publica. Lo marcado «No publicar» queda como referencia.' },
  'sec:catalogos': { de_que: 'Todo lo que ofrece, servicio por servicio.', cuando: 'Cuando el cliente quiere ver el detalle de los servicios.', cuidado: '' },
  'sec:capacitacion': { de_que: 'Para aprender a usarlo o enseñarlo.', cuando: 'Cuando entra alguien nuevo o un cliente pregunta cómo se hace algo.', cuidado: 'Las grabaciones de capacitaciones con clientes no se reenvían a otros clientes.' },
  'sec:mascotas': { de_que: 'El personaje de la marca y sus stickers.', cuando: 'Para mensajes cercanos, saludos y fechas especiales.', cuidado: 'Usa la imagen tal cual, sin cambiarle colores ni ropa.' },
  'sec:logos': { de_que: 'Logos, colores y manual de marca.', cuando: 'Cada vez que armes una pieza nueva.', cuidado: 'Sobre fondo oscuro usa la versión en blanco. No estires ni recolorees el logo.' },
  'sec:fotos': { de_que: 'Fotos reales y capturas de pantalla.', cuando: 'Para armar piezas nuevas o mostrar cómo se ve la plataforma.', cuidado: 'Si aparecen personas o datos de clientes, confirma que se pueden usar.' },
  'sec:documentos': { de_que: 'Guías, planillas y textos de trabajo.', cuando: 'Para preparar una campaña o seguir un procedimiento.', cuidado: 'Son de trabajo interno, salvo que digan otra cosa.' }
};

module.exports = { INFO, PRESENTACIONES, MASCOTAS, ESTADOS_CATALOGO, base, limpiar };
