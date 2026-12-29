'use strict';

// Biblioteca de material: catálogo importado de la planilla, inducción del
// personal nuevo, envíos registrados y quién puede ordenar qué.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const B = require('../logica/biblioteca');
const { ACCIONES } = require('../server/router');

const TABLAS = ['BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_ENVIOS', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], nombre: 'Admin', rol: 'ADM' };
const NUEVA = { email: 'nueva@homepymes.cl', emails: ['nueva@homepymes.cl', 'nueva@gmail.com'], nombre: 'Nueva Persona', rol: 'DEV' };
const MKT = { email: 'mkt@homepymes.cl', emails: ['mkt@homepymes.cl'], nombre: 'Marketing', rol: 'DEV' };

// Como sale de «Catalogo de videos oficiales.xlsx» (título y resumen arriba, luego la tabla).
const PLANILLA = [
  ['Catálogo de videos oficiales'],
  [],
  ['Código', 'Empresa', 'Grupo', 'Video', 'Para quién', 'Cuándo enviarlo', 'Duración', 'Formato', 'Última versión', 'Estado', 'Carpeta en Drive', 'Archivo', 'Archivo WhatsApp', 'Link Drive', 'Link Drive WhatsApp', 'Nota'],
  ['GDE-13', 'GDE', '', 'Presentación para mandantes (v2)', 'Gerencia de mandante', 'Reunión con mandante', '7:11', '16:9', '01/12/2026', 'Vigente', 'GDE', 'x.mp4', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAA13/view', '', ''],
  ['RLD-01', 'RLD - Gestión Integral', '', 'Gestión Integral - video constructoras', 'Constructora', 'Primer contacto', '1:31', '16:9 + WhatsApp', '46347', 'Vigente', '', '', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAA01/view', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAW1/view', ''],
  ['RLD-P04', 'RLD - Gestión Integral', 'Preguntas frecuentes', 'Cómo cargo los documentos', 'Contratista', 'Soporte', '1:46', '16:9', '', 'Vigente', '', '', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAP4/view', '', ''],
  ['GDE-01', 'Retirados', '', 'Presentación para gerencias (corta)', 'Gerencia', '', '6:05', '16:9', '', 'Retirado', '', '', '', '', '', 'Reemplazada'],
  ['INT-01', 'Interno', '', 'CRM comercial 2.0', 'Equipo GDE', 'Nunca a clientes', '11:55', '16:9', '', 'Interno', '', '', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAI1/view', '', ''],
  ['GDE-S01', 'GDE', 'Reels para redes (solo Marketing)', 'Todavía firmas en papel', 'Redes', '', '0:18', '9:16', '', 'Vigente', '', '', '', 'javascript:alert(1)', '', ''],
  ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']
];

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm1', depto: 'MARKETING', usuario_email: 'mkt@homepymes.cl', rol: 'REGISTRA', activa: true });
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'p1', usuario_email: 'nueva@gmail.com', nombre: 'Nueva Persona', cargo: 'Asistente', jefatura_email: 'jefa@homepymes.cl', estado: 'ACTIVO', activa: true });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'nueva', nombre: 'Nueva Persona', emails: JSON.stringify(['nueva@homepymes.cl', 'nueva@gmail.com']), rol: 'DEV', activo: true });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c2', usuario: 'admin', nombre: 'Admin', emails: JSON.stringify(['admin@homepymes.cl']), rol: 'ADM', activo: true });
  return db;
}

test('importa la planilla del catálogo: deduce empresa y tipo, limpia links raros y marca lo obligatorio por defecto', () => {
  const db = db_();
  const r = B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  assert.equal(r.creados, 6);
  assert.equal(r.omitidos, 0);
  const por = Object.fromEntries(leerFilas_(db, 'BIBLIOTECA_MATERIAL', COLUMNAS.BIBLIOTECA_MATERIAL).map((m) => [m.codigo, m]));
  assert.equal(por['RLD-01'].empresa, 'RLD');
  assert.equal(por['RLD-01'].version_fecha, '21/11/2026', 'la fecha de Excel se convierte');
  assert.equal(por['RLD-P04'].tipo, 'soporte');
  assert.equal(por['GDE-S01'].tipo, 'redes');
  assert.equal(por['INT-01'].tipo, 'interno');
  assert.equal(por['GDE-13'].tipo, 'comercial');
  assert.equal(por['GDE-01'].estado, 'RETIRADO');
  assert.equal(por['GDE-S01'].link, '', 'un link que no es https no entra');
  assert.equal(por['GDE-13'].obligatorio, true);
  assert.equal(por['RLD-P04'].obligatorio, false);
  // Reimportar actualiza, no duplica, y respeta lo que se marcó a mano.
  B.guardarMaterial(db, Object.assign({}, por['RLD-P04'], { obligatorio: true }), ADM);
  const r2 = B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  assert.equal(r2.creados, 0);
  assert.equal(r2.actualizados, 6);
  const p4 = leerFilas_(db, 'BIBLIOTECA_MATERIAL', COLUMNAS.BIBLIOTECA_MATERIAL).find((m) => m.codigo === 'RLD-P04');
  assert.equal(p4.obligatorio, true);
});

test('el personal ve lo vigente pero no los retirados ni lo interno (por defecto solo quien administra); lo interno no se comparte', () => {
  const db = db_();
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  const r = B.getBiblioteca(db, {}, NUEVA);
  const codigos = r.materiales.map((m) => m.codigo);
  assert.ok(!codigos.includes('INT-01'), 'lo interno no se muestra por defecto');
  assert.ok(!codigos.includes('GDE-01'), 'el retirado no se muestra al personal');
  assert.equal(r.puede_administrar, false);
  const gde = r.materiales.find((m) => m.codigo === 'GDE-13');
  assert.equal(gde.vista_previa, 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAA13/preview');
  const deAdm = B.getBiblioteca(db, {}, ADM).materiales;
  assert.ok(deAdm.some((m) => m.codigo === 'GDE-01'), 'quien administra sí ve los retirados');
  const int = deAdm.find((m) => m.codigo === 'INT-01');
  assert.equal(int.se_comparte, false);
  assert.equal(int.acceso.modo, 'restringido');
  assert.equal(B.registrarEnvio(db, { material_id: int.material_id, canal: 'whatsapp' }, NUEVA)._forbidden, true, 'no puede ni registrarlo');
  assert.equal(B.registrarEnvio(db, { material_id: int.material_id, canal: 'whatsapp' }, ADM)._validationError, true, 'lo interno no se comparte con clientes');
});

test('¿quién ve qué?: por video (personas y áreas), por persona, y lo que no se ve no se puede abrir', () => {
  const db = db_();
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm2', depto: 'RRHH', usuario_email: 'nueva@gmail.com', rol: 'REGISTRA', activa: true });
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  const permisos = B.getPermisos(db, {}, ADM);
  assert.equal(B.getPermisos(db, {}, NUEVA)._forbidden, true);
  const int = permisos.materiales.find((m) => m.codigo === 'INT-01');
  const rld = permisos.materiales.find((m) => m.codigo === 'RLD-01');
  assert.deepEqual([int.modo, int.por_defecto, rld.modo], ['restringido', true, 'todos']);
  const nueva = permisos.personas.find((p) => p.email === 'nueva@homepymes.cl');
  assert.ok(nueva.areas.includes('RRHH'), 'sus áreas salen de los departamentos, con cualquiera de sus correos');
  const ve = (cod) => B.getBiblioteca(db, {}, NUEVA).materiales.some((m) => m.codigo === cod);
  // Por área: RR.HH. ve el interno.
  B.guardarAcceso(db, { material_ids: [int.material_id], modo: 'restringido', areas: ['RRHH', 'NO_EXISTE'] }, MKT);
  assert.equal(ve('INT-01'), true);
  // Restringir un video comercial a una persona que no es ella: deja de verlo y no puede marcarlo.
  B.guardarAcceso(db, { material_ids: [rld.material_id, int.material_id], modo: 'restringido', personas: ['otra@homepymes.cl'] }, ADM);
  assert.equal(ve('RLD-01'), false);
  assert.equal(B.marcarVisto(db, { material_id: rld.material_id }, NUEVA)._forbidden, true);
  // Por persona: darle los dos y luego quitarle uno.
  assert.equal(B.guardarAcceso(db, { persona: 'nueva@homepymes.cl', dar: [rld.material_id, int.material_id] }, ADM).cambios, 2);
  assert.deepEqual([ve('RLD-01'), ve('INT-01')], [true, true]);
  B.guardarAcceso(db, { persona: 'nueva@homepymes.cl', quitar: [int.material_id] }, ADM);
  assert.deepEqual([ve('RLD-01'), ve('INT-01')], [true, false]);
  // Volver a «todos».
  B.guardarAcceso(db, { material_ids: [rld.material_id], modo: 'todos' }, ADM);
  const otra = B.getPermisos(db, {}, ADM).materiales.find((m) => m.codigo === 'RLD-01');
  assert.deepEqual([otra.modo, otra.personas], ['todos', []]);
  // Reimportar la planilla no toca los permisos.
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  assert.equal(ve('INT-01'), false);
  assert.equal(typeof ACCIONES.getPermisosBiblioteca, 'function');
  assert.equal(typeof ACCIONES.guardarAccesoBiblioteca, 'function');
});

// 17-12 (U1): abrir no basta. Se gana «visto» con tiempo a la vista (70 % de la duración) y se
// confirma con «Lo vi completo»; la inducción y el contador cuentan lo confirmado.
function verHasta_(db, material_id, quien, segundos) {
  let r;
  for (let s = 0; s < segundos; s += 40) r = B.progresoVideo(db, { material_id, segundos: 40 }, quien);
  return r;
}
test('U1: la inducción se cumple CONFIRMANDO lo obligatorio, con cualquiera de los correos de la cuenta, y avisa a la jefatura', () => {
  const db = db_();
  sembrarTabla_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP || ['id'], []);
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  let r = B.getBiblioteca(db, {}, NUEVA);
  assert.deepEqual([r.induccion.vistos, r.induccion.total, r.induccion.completa], [0, 2, false]);
  const gde = r.materiales.find((m) => m.codigo === 'GDE-13');  // 7:11 → 302 s
  const rld = r.materiales.find((m) => m.codigo === 'RLD-01');  // 1:31 → 64 s
  assert.deepEqual([gde.umbral, rld.umbral], [302, 64]);
  // Abrir deja ABIERTO, no cuenta; repetir no duplica.
  B.marcarVisto(db, { material_id: rld.material_id }, NUEVA);
  B.marcarVisto(db, { material_id: rld.material_id }, NUEVA);
  r = B.getBiblioteca(db, {}, NUEVA);
  assert.equal(r.induccion.vistos, 0);
  assert.equal(r.materiales.find((m) => m.codigo === 'RLD-01').nivel, 'ABIERTO');
  // Sin tiempo no se confirma; un aviso enorme se recorta a 40 s.
  assert.equal(B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA)._validationError, true);
  let p = B.progresoVideo(db, { material_id: rld.material_id, segundos: 9999 }, NUEVA);
  assert.deepEqual([p.nivel, p.segundos, p.puede_confirmar], ['ABIERTO', 40, false]);
  p = B.progresoVideo(db, { material_id: rld.material_id, segundos: 30 }, NUEVA);
  assert.deepEqual([p.nivel, p.segundos, p.puede_confirmar], ['VISTO', 70, true]);
  r = B.getBiblioteca(db, {}, NUEVA);
  assert.deepEqual([r.contador.confirmados, r.contador.vistos_sin_confirmar], [0, 1]);
  const c1 = B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA);
  assert.equal(c1.nivel, 'CONFIRMADO');
  assert.ok(c1.confirmado_en);
  assert.equal(c1.aviso_jefatura, false);
  assert.equal(B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA).ya_estaba, true);
  // El segundo, con el otro correo de la misma cuenta: completa la inducción y avisa a la jefatura.
  const otro = Object.assign({}, NUEVA, { email: 'nueva@gmail.com' });
  verHasta_(db, gde.material_id, otro, 302);
  const fin = B.confirmarVisto(db, { material_id: gde.material_id }, otro);
  assert.equal(fin.induccion.completa, true);
  assert.equal(fin.aviso_jefatura, true);
  assert.equal(leerFilas_(db, 'BIBLIOTECA_VISTAS', COLUMNAS.BIBLIOTECA_VISTAS).length, 2);
  r = B.getBiblioteca(db, {}, NUEVA);
  assert.equal(r.induccion.pct, 100);
  // Contador: los videos que puede ver (sin redes, sin retirados, sin lo interno que no ve).
  assert.deepEqual([r.contador.confirmados, r.contador.total], [2, 3]);
  assert.equal(r.materiales.find((m) => m.codigo === 'RLD-01').visto, true);
});

test('U1: una versión nueva se vuelve a mirar; la constancia anterior queda', () => {
  const db = db_();
  sembrarTabla_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP || ['id'], []);
  sembrarTabla_(db, 'BIBLIOTECA_VERSIONES', COLUMNAS.BIBLIOTECA_VERSIONES, []);
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  const rld = B.getBiblioteca(db, {}, NUEVA).materiales.find((m) => m.codigo === 'RLD-01');
  verHasta_(db, rld.material_id, NUEVA, 64);
  B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA);
  assert.equal(B.registrarVersion(db, { material_id: rld.material_id, cambios: 'Logo nuevo' }, ADM).numero, 2);
  let m = B.getBiblioteca(db, {}, NUEVA).materiales.find((x) => x.codigo === 'RLD-01');
  assert.deepEqual([m.nivel, m.version_nueva, m.segundos], ['CONFIRMADO', true, 0]);
  assert.equal(B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA)._validationError, true, 'hay que mirar la versión 2');
  const p = verHasta_(db, rld.material_id, NUEVA, 64);
  assert.equal(p.puede_confirmar, true);
  assert.equal(B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA).version, 2);
  m = B.getBiblioteca(db, {}, NUEVA).materiales.find((x) => x.codigo === 'RLD-01');
  assert.equal(m.version_nueva, false);
});

test('U1: la duración se lee en varios formatos y sin duración el umbral es un minuto', () => {
  assert.equal(B.segundosDe_('2:42'), 162);
  assert.equal(B.segundosDe_('1:02:03'), 3723);
  assert.equal(B.segundosDe_('45 s'), 45);
  assert.equal(B.segundosDe_('3 min'), 180);
  assert.equal(B.segundosDe_('1 min 20 s'), 80);
  assert.equal(B.segundosDe_(''), 0);
  assert.equal(B.umbralDe_({ duracion: '' }), 60);
  assert.equal(B.umbralDe_({ duracion: '0:08' }), 10, 'nunca menos de 10 s');
});

test('ordenar el catálogo: Marketing y ADM sí, el resto no; el avance cuenta envíos y cuentas', () => {
  const db = db_();
  assert.equal(B.importarCatalogo(db, { filas: PLANILLA }, NUEVA)._forbidden, true);
  assert.equal(B.importarCatalogo(db, { filas: PLANILLA }, MKT).creados, 6);
  assert.equal(B.guardarMaterial(db, { codigo: 'mal código', titulo: 'x' }, MKT)._validationError, true);
  assert.equal(B.guardarMaterial(db, { codigo: 'RLD-10', titulo: 'RLD agrícola', link: 'http://x' }, MKT)._validationError, true);
  assert.equal(B.guardarMaterial(db, { codigo: 'RLD-10', titulo: 'RLD Gestión Agrícola', link: 'https://drive.google.com/file/d/BBBBBBBBBBBBBBBB10/view' }, MKT).creado, true);
  const rld = B.getBiblioteca(db, {}, NUEVA).materiales.find((m) => m.codigo === 'RLD-01');
  B.registrarEnvio(db, { material_id: rld.material_id, canal: 'whatsapp', destinatario: 'Constructora X' }, NUEVA);
  B.marcarVisto(db, { material_id: rld.material_id }, NUEVA);
  verHasta_(db, rld.material_id, NUEVA, 64);
  B.confirmarVisto(db, { material_id: rld.material_id }, NUEVA);
  assert.equal(B.getAvance(db, {}, NUEVA)._forbidden, true);
  const av = B.getAvance(db, {}, ADM);
  assert.equal(av.resumen.envios, 1);
  assert.equal(av.envios_por_video[0].codigo, 'RLD-01');
  const nueva = av.personas.find((p) => p.email === 'nueva@homepymes.cl');
  assert.deepEqual([nueva.vistos_obligatorios, nueva.total_obligatorios], [1, 2]);
  assert.deepEqual([nueva.confirmados, nueva.total_videos, nueva.vistos_sin_confirmar], [1, 4, 0]);
  assert.ok(av.sin_envios.some((m) => m.codigo === 'GDE-13'));
  assert.equal(B.retirarMaterial(db, { material_id: rld.material_id }, MKT).retirado, true);
  assert.ok(!B.getBiblioteca(db, {}, NUEVA).materiales.some((m) => m.codigo === 'RLD-01'));
});

test('las acciones están en el router y sin sesión no se ve nada', () => {
  ['getBiblioteca', 'marcarVistoBiblioteca', 'progresoVideoBiblioteca', 'confirmarVistoBiblioteca', 'registrarUsoModulo', 'registrarEnvioBiblioteca', 'guardarMaterialBiblioteca', 'importarCatalogoBiblioteca', 'getAvanceBiblioteca', 'retirarMaterialBiblioteca']
    .forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
  assert.equal(B.getBiblioteca(db_(), {}, null)._forbidden, true);
});

test('la ficha para quien envía se importa de la planilla: de qué trata, a quién sí y no, mensaje, respaldo y qué sigue', () => {
  const db = db_();
  const cab = PLANILLA[2].concat(['De qué trata', 'Lo que dice', 'Enviar a', 'No enviar a', 'Mensaje sugerido', 'Respaldo', 'Después enviar']);
  const fila = PLANILLA[4].concat(['Video para constructoras.', 'Gestor documental\nHoja de Ruta', 'Gerentes de obra', 'Agrícolas', 'Estimado/a, le comparto…', 'Ley 20.123', 'rld-02, XX, GDE-13']);
  B.importarCatalogo(db, { filas: [cab, fila] }, ADM);
  const m = B.getBiblioteca(db, {}, NUEVA).materiales.find((x) => x.codigo === 'RLD-01');
  assert.equal(m.resumen, 'Video para constructoras.');
  assert.deepEqual(m.claves, ['Gestor documental', 'Hoja de Ruta']);
  assert.equal(m.enviar_a, 'Gerentes de obra');
  assert.equal(m.no_enviar, 'Agrícolas');
  assert.equal(m.respaldo, 'Ley 20.123');
  assert.deepEqual(m.relacionados, ['RLD-02', 'GDE-13'], 'solo códigos válidos, en mayúscula');
});

test('mejoras: portada de Drive, recientes, a quién le envié antes, lo más compartido y mis envíos (también por correo)', () => {
  const db = db_();
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  let r = B.getBiblioteca(db, {}, NUEVA);
  const rld = r.materiales.find((m) => m.codigo === 'RLD-01');
  assert.equal(rld.miniatura, 'https://lh3.googleusercontent.com/d/AAAAAAAAAAAAAAAA01=w640');
  assert.equal(rld.reciente, true, 'recién creado');
  assert.equal(B.esReciente_({ version_fecha: '01/10/2026' }, Date.UTC(2026, 11, 2)), false);
  B.registrarEnvio(db, { material_id: rld.material_id, canal: 'correo', destinatario: 'Constructora del Sur' }, NUEVA);
  B.registrarEnvio(db, { material_id: rld.material_id, canal: 'whatsapp', destinatario: 'Agrícola Los Robles' }, NUEVA);
  B.registrarEnvio(db, { material_id: rld.material_id, canal: 'link' }, ADM);
  r = B.getBiblioteca(db, {}, NUEVA);
  assert.deepEqual(r.destinatarios, ['Agrícola Los Robles', 'Constructora del Sur']);
  assert.equal(r.materiales.find((m) => m.codigo === 'RLD-01').envios_equipo, 3);
  const mis = B.getMisEnvios(db, {}, NUEVA);
  assert.equal(mis.total, 2);
  assert.equal(mis.clientes, 2);
  assert.deepEqual(mis.envios.map((e) => e.canal).sort(), ['correo', 'whatsapp']);
  assert.equal(typeof ACCIONES.getMisEnviosBiblioteca, 'function');
});

test('versiones: historial desde la planilla (sin duplicar), versión nueva sola al cambiar la fecha y registro a mano', () => {
  const db = db_();
  sembrarTabla_(db, 'BIBLIOTECA_VERSIONES', COLUMNAS.BIBLIOTECA_VERSIONES, []);
  const cab = PLANILLA[2].concat(['Versiones', 'Qué cambió']);
  const con = (fila, versiones, cambio) => PLANILLA[fila].concat([versiones, cambio || '']);
  B.importarCatalogo(db, { filas: [cab, con(4, '1 | 21/11/2026 | Primera versión || 2 | 21/11/2026 | Logo en colores originales y solo tomas de obra'), con(3, '')] }, ADM);
  B.importarCatalogo(db, { filas: [cab, con(4, '1 | 21/11/2026 | Primera versión || 2 | 21/11/2026 | Logo en colores originales y solo tomas de obra'), con(3, '')] }, ADM);
  let r = B.getBiblioteca(db, {}, NUEVA);
  const rld = r.materiales.find((m) => m.codigo === 'RLD-01');
  assert.equal(rld.version, 2);
  assert.deepEqual(rld.versiones.map((v) => v.numero), [2, 1], 'reimportar no duplica');
  assert.equal(rld.versiones[0].cambios, 'Logo en colores originales y solo tomas de obra');
  const gde = r.materiales.find((m) => m.codigo === 'GDE-13');
  assert.equal(gde.version, 1, 'sin historial: versión 1');
  // Cambia la fecha de la última versión en la planilla → versión 2 sola, con «Qué cambió».
  const fila = PLANILLA[3].slice(); fila[8] = '02/12/2026';
  B.importarCatalogo(db, { filas: [cab, fila.concat(['', 'Reportes nuevos según el equipo'])] }, ADM);
  r = B.getBiblioteca(db, {}, NUEVA);
  const g2 = r.materiales.find((m) => m.codigo === 'GDE-13');
  assert.deepEqual(g2.versiones.map((v) => [v.numero, v.fecha, v.cambios]), [[2, '02/12/2026', 'Reportes nuevos según el equipo'], [1, '01/12/2026', 'Primera versión']]);
  // A mano: pide qué cambió; solo quien administra.
  assert.equal(B.registrarVersion(db, { material_id: g2.material_id, cambios: 'x' }, NUEVA)._forbidden, true);
  assert.equal(B.registrarVersion(db, { material_id: g2.material_id }, ADM)._validationError, true);
  const v3 = B.registrarVersion(db, { material_id: g2.material_id, fecha: '05/12/2026', cambios: 'Música más baja', duracion: '7:05' }, ADM);
  assert.equal(v3.numero, 3);
  const g3 = B.getBiblioteca(db, {}, NUEVA).materiales.find((m) => m.codigo === 'GDE-13');
  assert.equal(g3.version, 3);
  assert.equal(g3.version_fecha, '05/12/2026');
  assert.equal(g3.duracion, '7:05');
  assert.equal(typeof ACCIONES.registrarVersionBiblioteca, 'function');
});

test('cápsulas: «Viene de» enlaza el video corto con su video completo y lo marca como cápsula', () => {
  const db = db_();
  const cab = PLANILLA[2].concat(['Viene de']);
  const filas = [cab,
    PLANILLA[4].concat(['']),
    ['RLD-PV03', 'RLD - Gestión Integral', 'Cápsulas prevencionista', 'Cómo valido los documentos', 'Prevencionista', 'Soporte', '1:10', '16:9', '', 'Vigente', '', '', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAV3/view', '', '', 'rld-01'],
    ['RLD-PV09', 'RLD - Gestión Integral', '', 'Se apunta a sí misma', 'Prevencionista', '', '0:40', '16:9', '', 'Vigente', '', '', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAV9/view', '', '', 'RLD-PV09'],
    ['RLD-PV10', 'RLD - Gestión Integral', '', 'Código raro', 'Prevencionista', '', '0:40', '16:9', '', 'Vigente', '', '', '', 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAVA/view', '', '', '<script>']];
  B.importarCatalogo(db, { filas }, ADM);
  const ms = B.getBiblioteca(db, {}, NUEVA).materiales;
  const cap = ms.find((x) => x.codigo === 'RLD-PV03');
  assert.equal(cap.parte_de, 'RLD-01', 'en mayúscula');
  assert.equal(cap.tipo, 'soporte');
  assert.equal(cap.tipo_nombre, 'Cápsula');
  assert.equal(ms.find((x) => x.codigo === 'RLD-01').parte_de, '');
  assert.equal(ms.find((x) => x.codigo === 'RLD-PV09').parte_de, '', 'no puede venir de sí misma');
  assert.equal(ms.find((x) => x.codigo === 'RLD-PV10').parte_de, '', 'solo códigos válidos');
});

test('quién vio los videos: detalle por persona y video, y lo declarado cuenta pero queda rotulado aparte', () => {
  const db = db_();
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  const id = (c, quien) => B.getBiblioteca(db, {}, quien || ADM).materiales.find((m) => m.codigo === c).material_id;
  // El personal no declara: confirma mirando. Y sin motivo tampoco se declara.
  assert.equal(B.declararVistos(db, { motivo: 'Los vi todos el mes pasado' }, NUEVA)._forbidden, true);
  assert.equal(B.declararVistos(db, { motivo: 'sí' }, ADM)._validationError, true);
  // Uno medido por SIGSO y el resto declarado.
  verHasta_(db, id('RLD-01'), ADM, 64);
  B.confirmarVisto(db, { material_id: id('RLD-01') }, ADM);
  const total = B.getBiblioteca(db, {}, ADM).contador.total;
  const r = B.declararVistos(db, { motivo: 'Los revisé al subirlos a la Biblioteca' }, ADM);
  assert.equal(r.declarados, total - 1);
  assert.deepEqual([r.contador.confirmados, r.contador.declarados, r.contador.pct], [total, total - 1, 100]);
  assert.equal(B.declararVistos(db, { motivo: 'Los revisé al subirlos a la Biblioteca' }, ADM).declarados, 0, 'repetir no cambia nada');
  const av = B.getAvance(db, {}, ADM);
  const yo = av.personas.find((p) => p.email === 'admin@homepymes.cl');
  assert.equal(yo.detalle[id('RLD-01')][0], 'C');
  assert.equal(yo.detalle[id('GDE-13')][0], 'D');
  assert.equal(yo.declarados, total - 1);
  assert.equal(av.videos.length, total);
  assert.equal(av.videos[0].obligatorio, true, 'los obligatorios van primero');
  const otra = av.personas.find((p) => p.email === 'nueva@homepymes.cl');
  assert.equal(otra.detalle[id('GDE-13')][0], '', 'lo mío no se le anota a nadie más');
  assert.equal(otra.detalle[id('INT-01')], undefined, 'lo que no puede ver no figura como pendiente');
});

test('Inicio: cuántos obligatorios faltan, con los minutos y los que solo falta confirmar', () => {
  const db = db_();
  B.importarCatalogo(db, { filas: PLANILLA }, ADM);
  const id = (c) => B.getBiblioteca(db, {}, NUEVA).materiales.find((m) => m.codigo === c).material_id;
  assert.deepEqual(B.resumenPersonal(db, NUEVA), { total: 2, vistos: 0, sin_confirmar: 0, minutos: 9 });
  verHasta_(db, id('RLD-01'), NUEVA, 64);
  assert.equal(B.resumenPersonal(db, NUEVA).sin_confirmar, 1);
  B.confirmarVisto(db, { material_id: id('RLD-01') }, NUEVA);
  assert.deepEqual(B.resumenPersonal(db, NUEVA), { total: 2, vistos: 1, sin_confirmar: 0, minutos: 7 });
  assert.equal(B.resumenPersonal(db, {})._forbidden, true);
});
