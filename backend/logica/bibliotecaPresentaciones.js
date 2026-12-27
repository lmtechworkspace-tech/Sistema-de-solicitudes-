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
    relacion: 'Es el lado interno de GDE.', mascotas: ['gestyn'], colores: ['#5b6b8c', '#eef1f7'], catalogo: { estado: 'LISTO' } },
  rld: { tipo: 'Empresa de software', frase: 'Software a la medida de cada empresa.',
    que_hace: 'Respaldo Legal de Documentos diseña y construye software a medida para mejorar la gestión documental, la trazabilidad y la operación de cada cliente.',
    para_quien: 'Empresas de distintas industrias que necesitan ordenar sus procesos y documentos.',
    puntos: ['Desarrollo web y aplicaciones móviles', 'Gestión documental digital', 'Automatización de procesos', 'Integraciones entre sistemas'],
    relacion: 'Es la dueña de Gestión Integral (GI): sus videos, tutoriales y testimonios están ahí.', mascotas: [], colores: ['#1f4e96', '#e6edf7'], catalogo: { estado: 'FALTA' } },
  gi: { tipo: 'Plataforma de RLD', frase: 'El control de contratistas, digital y en línea.',
    que_hace: 'Digitaliza y respalda los procesos administrativos de las empresas mandantes: documentos de contratistas, hoja de ruta, prevención de riesgos y evaluación.',
    para_quien: 'Empresas mandantes que trabajan con contratistas. La versión original es para constructoras; la agrícola es una versión aparte.',
    puntos: ['Control documental de contratistas', 'Hoja de ruta digital con firmas', 'Prevención de riesgos', 'Evaluación y ranking de contratistas', 'Boletas de garantía y parte diario', 'Alertas de rechazo y vencimiento'],
    relacion: 'Es la plataforma de RLD.', mascotas: [], colores: ['#1b2b44', '#1f4e96', '#eef1f6'], catalogo: { estado: 'FALTA' } },
  econtratistas: { tipo: 'Portal', frase: 'Donde las obras encuentran a sus contratistas.',
    que_hace: 'Portal de la construcción que conecta obras y proyectos con contratistas y profesionales. Se busca por especialidad y por región.',
    para_quien: 'Contratistas que quieren mostrarse, y obras o empresas que necesitan encontrarlos.',
    puntos: ['Búsqueda por especialidad y región', 'Planes Platinium, Gold y Silver', 'Portal de licitaciones', 'Portal profesional'],
    relacion: 'Su podcast es Vida de Contratistas.', mascotas: ['vico'], colores: ['#f0820f', '#1d1d1b', '#fdf0e1'], catalogo: { estado: 'FALTA' } },
  homepymes: { tipo: 'Empresa de servicios', frase: 'La asesoría integral para pymes y contratistas.',
    que_hace: 'Lleva la administración mensual de pymes, contratistas y subcontratistas: contabilidad, recursos humanos, remuneraciones y prevención de riesgos.',
    para_quien: 'Pymes, contratistas y subcontratistas, sobre todo del rubro de la construcción.',
    puntos: ['Contabilidad mensual e impuestos', 'Contratos, finiquitos y liquidaciones', 'Prevención de riesgos', 'Creación de empresas', 'Administración de plataformas de subcontratación'],
    relacion: 'Es la empresa de servicios mensuales del grupo HomeBusiness.', mascotas: ['hompy'], colores: ['#d98b10', '#2b2b2b', '#fdf3e0'], catalogo: { estado: 'GRUPO' } },
  homeprevise: { tipo: 'Empresa de servicios', frase: 'Prevención de riesgos, mensual o por trabajo.',
    que_hace: 'Entrega servicios de prevención de riesgos, mensuales y puntuales.',
    para_quien: 'Empresas y contratistas que deben cumplir en seguridad y salud en el trabajo.',
    puntos: ['Asesor en prevención en terreno', 'Reglamento interno (RIOHS)', 'Comité paritario', 'Documentos de seguridad', 'Administración de plataformas externas'],
    relacion: 'Parte del grupo HomeBusiness.', mascotas: [], colores: ['#2f8f3a', '#e8f4ea'], catalogo: { estado: 'GRUPO' } },
  homeconsulting: { tipo: 'Empresa de servicios', frase: 'Contabilidad y tributaria para casos puntuales.',
    que_hace: 'Hace servicios puntuales de auditoría contable y tributaria.',
    para_quien: 'Empresas que necesitan resolver un tema contable o tributario específico.',
    puntos: ['Creación y modificación de empresas', 'Iniciación de actividades', 'Operación Renta', 'Balance anual'],
    relacion: 'Parte del grupo HomeBusiness.', mascotas: [], colores: ['#2b8fc4', '#e6f3fa'], catalogo: { estado: 'GRUPO' } },
  virtualbaas: { tipo: 'Empresa de servicios', frase: 'Marketing, diseño y asesoría en ventas.',
    que_hace: 'Diseña y mantiene la imagen de las empresas: marca, páginas web y material de presentación. También asesora en ventas.',
    para_quien: 'Empresas que necesitan imagen, material gráfico o página web.',
    puntos: ['Páginas web', 'Presentaciones de servicios', 'Credenciales, carpetas y calendarios corporativos', 'Marca para vehículos'],
    relacion: 'Parte del grupo HomeBusiness.', mascotas: [], colores: ['#e07a3a', '#fcefe6'], catalogo: { estado: 'GRUPO' } },
  homebusiness: { tipo: 'Grupo', frase: 'El grupo que reúne a las empresas de servicios.',
    que_hace: 'Reúne a HomePymes, HomePrevise, HomeConsulting y Virtual BaaS. Aquí va el material que sirve para todas.',
    para_quien: 'Quien necesite presentar al grupo completo.', puntos: ['HomePymes', 'HomePrevise', 'HomeConsulting', 'Virtual BaaS'],
    relacion: '', mascotas: ['hompy'], colores: ['#33415c', '#eef0f5'], catalogo: { estado: 'LISTO' } },
  ayb: { tipo: 'Empresa agrícola', frase: 'Servicios agrícolas.', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: [], colores: ['#a81d1d', '#f8e9e9'], catalogo: { estado: 'FALTA' } },
  vdc: { tipo: 'Podcast', frase: 'Historias de quienes trabajan en la construcción.',
    que_hace: 'Es el podcast de contratistas, profesionales y proveedores de la construcción. Cada capítulo tiene su entrevista completa, sus reels y su portada.',
    para_quien: 'Gente de la construcción. Sirve para acercarse a contratistas y profesionales.',
    puntos: ['Capítulos completos', 'Reels de cada entrevista', 'Textos para publicar', 'Portadas'],
    relacion: 'Es el podcast de E-Contratistas, conducido junto a Vico.', mascotas: ['vico'], colores: ['#b0542a', '#1d1d1b', '#f7ece6'], catalogo: { estado: 'NO_APLICA' } },
  faas: { tipo: 'Empresa', frase: '', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: [], colores: ['#4a5568'], catalogo: { estado: 'FALTA' } },
  procae: { tipo: 'Empresa', frase: '', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: [], colores: ['#4a5568'], catalogo: { estado: 'FALTA' } },
  interno: { tipo: 'Uso interno', frase: 'Cómo trabajamos por dentro.', que_hace: 'Videos y capacitaciones sobre SIGSO y los procesos del grupo.', para_quien: 'El personal. No se envía a clientes.',
    puntos: [], relacion: '', mascotas: [], colores: ['#0d6b86'], catalogo: { estado: 'NO_APLICA' } }
};

const ESTADOS_CATALOGO = [['LISTO', 'Tiene catálogo'], ['GRUPO', 'Está en el catálogo del grupo'], ['CONSTRUCCION', 'En construcción'], ['FALTA', 'Falta hacerlo'], ['NO_APLICA', 'No necesita']];

const MASCOTAS = [
  { id: 'vico', nombre: 'Vico', que: 'El micrófono con casco', imagen: 'assets/podcast/vico-saludo.webp', color: '#b0542a', empresas: ['econtratistas', 'vdc'],
    descripcion: 'Conduce el podcast Vida de Contratistas y acompaña a E-Contratistas. Es cercano y de obra.', redes: [] },
  { id: 'hompy', nombre: 'Hompy', que: 'El rinoceronte', imagen: 'assets/hompy/hompy.webp', color: '#d98b10', empresas: ['homepymes', 'homebusiness'],
    descripcion: 'La cara de HomePymes. Tiene sus propias redes y saluda en fechas importantes.',
    redes: [{ red: 'instagram', url: 'https://www.instagram.com/hompyhp' }, { red: 'tiktok', url: 'https://www.tiktok.com/@hompyhp' }] },
  { id: 'gestyn', nombre: 'Gestyn', que: 'La tablet verde', imagen: 'assets/marcas/gestyn.webp', color: '#0b6b4f', empresas: ['gde', 'admgde'],
    descripcion: 'La mascota de GDE. Explica la plataforma y celebra las fechas de la campaña.', redes: [] }
];

const VACIA = { tipo: '', frase: '', que_hace: '', para_quien: '', puntos: [], relacion: '', mascotas: [], colores: [], catalogo: { estado: 'FALTA', url: '' } };
function base(id) { return Object.assign({}, VACIA, PRESENTACIONES[id] || {}); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max); }

/** Deja solo lo conocido y con largo razonable. Lo que no viene se conserva de «antes». */
function limpiar(d, antes) {
  d = d || {}; antes = Object.assign({}, VACIA, antes || {});
  const r = {};
  CAMPOS_TEXTO.forEach((k) => { r[k] = d[k] === undefined ? antes[k] : texto_(d[k], k === 'frase' || k === 'tipo' ? 120 : 600); });
  const puntos = d.puntos === undefined ? antes.puntos : (Array.isArray(d.puntos) ? d.puntos : String(d.puntos).split(/\r?\n/));
  r.puntos = puntos.map((x) => texto_(x, 120)).filter(Boolean).slice(0, 10);
  r.mascotas = (Array.isArray(d.mascotas) ? d.mascotas : antes.mascotas).filter((m) => MASCOTAS.some((x) => x.id === m));
  const colores = d.colores === undefined ? antes.colores : (Array.isArray(d.colores) ? d.colores : String(d.colores).split(/[\s,;]+/));
  r.colores = colores.map((c) => texto_(c, 7).toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)).slice(0, 8);
  const c = d.catalogo || antes.catalogo || {};
  const url = texto_(c.url, 600);
  r.catalogo = { estado: ESTADOS_CATALOGO.some((x) => x[0] === c.estado) ? c.estado : 'FALTA', url: /^https:\/\/[^\s"'<>\\]+$/.test(url) ? url : '' };
  return r;
}

module.exports = { PRESENTACIONES, MASCOTAS, ESTADOS_CATALOGO, base, limpiar };
