'use strict';

/**
 * Formulario del invitado del podcast: enlace personal ligado a un capítulo
 * (su paso se marca solo), postulación abierta solo si se activa, imágenes
 * validadas por sus bytes, campo trampa, topes, y la revisión (aprobar crea el
 * capítulo). La página pública no recibe datos de otros ni las imágenes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Almacenamiento = require('../logica/almacenamiento');
const P = require('../logica/podcast');
const I = require('../logica/podcastInvitados');

const CAMILA = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const subidas = [];
Almacenamiento.subirArchivo_ = async (clave, b64, mime) => { subidas.push({ clave, mime, largo: b64.length }); return { ok: true }; };

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'USUARIOS', { usuario_id: 'U1', nombre: 'Camila Peña', email: CAMILA.email, rol: 'DEV', activo: true });
  I._reiniciarTopes();
  return db;
}
function jpeg(ancho, alto) {
  const b = Buffer.alloc(40);
  Buffer.from([0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x11, 0x08]).copy(b, 0);
  b.writeUInt16BE(alto, 7); b.writeUInt16BE(ancho, 9);
  return { nombre: 'yo.jpg', contenido_base64: b.toString('base64') };
}
function png(ancho, alto) {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 0x49, 0x48, 0x44, 0x52]).copy(b, 0);
  b.writeUInt32BE(ancho, 16); b.writeUInt32BE(alto, 20);
  return { nombre: 'logo.png', contenido_base64: b.toString('base64') };
}
const BASE = { nombre: 'Juan Pérez', cargo: 'Capataz', empresa: 'Andes', rubro: 'Obra gruesa', telefono: '+56 9 1234 5678',
  temas: 'Cómo se organiza una cuadrilla en obra gruesa', autoriza: true, redes: { instagram: '@juanobra', otra: 'x' } };

test('invitación personal ligada a un capítulo: el invitado llena, sube foto y logo, y el paso se marca solo', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const cap = P.nuevo(db, { invitado: 'Juan Pérez', fecha_grabacion: '2027-01-20' }, CAMILA);
  assert.ok(I.crearInvitacion(db, { capitulo_id: cap.capitulo_id }, OTRA)._forbidden);
  const inv = I.crearInvitacion(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  assert.ok(inv.token && inv.token.length >= 20);
  assert.equal(I.crearInvitacion(db, { capitulo_id: cap.capitulo_id }, CAMILA).token, inv.token, 'una por capítulo');
  // La página pública: su nombre, los capítulos publicados y las redes; nada de otros.
  const pub = I.formularioPublico(db, { token: inv.token });
  assert.equal(pub.invitacion.nombre, 'Juan Pérez');
  assert.equal(pub.capitulos.length, 6);
  assert.ok(pub.redes.some((r) => r.red === 'TikTok'));
  assert.ok(!JSON.stringify(pub).includes('foto_url'));
  assert.ok(I.formularioPublico(db, { token: 'x'.repeat(24) }).invalida);
  // Validaciones.
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: inv.token, autoriza: false }), {}))._validationError);
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: inv.token }), {}))._validationError, 'sin foto');
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: inv.token, foto: { nombre: 'a.jpg', contenido_base64: Buffer.from('<svg>').toString('base64') } }), {}))._validationError, 'no es imagen');
  const r = await I.enviarFormulario(db, Object.assign({}, BASE, { token: inv.token, foto: jpeg(800, 600), logo: png(500, 500) }), { ip: '1.2.3.4' });
  assert.ok(r.recibido, JSON.stringify(r));
  assert.equal(subidas.length, 2);
  assert.ok(subidas[0].clave.startsWith('solicitudes/podcast-'));
  // Lo ve el módulo: por revisar, con foto de baja resolución marcada, logo y redes.
  const L = I.lista(db, {}, CAMILA);
  assert.equal(L.por_revisar, 1);
  const p = L.postulaciones[0];
  assert.equal(p.estado, 'RECIBIDA');
  assert.equal(p.foto_dims, '800x600');
  assert.ok(p.foto_baja && p.logo_url && p.foto_url.includes('/v1/archivo/'));
  assert.deepEqual(p.redes, { instagram: '@juanobra' });
  assert.equal(leerFilas_(db, 'ARCHIVOS', COLUMNAS.ARCHIVOS).length, 2);
  // El capítulo: su ficha y el paso «formulario» marcado solo.
  const c = P.datos(db, {}, CAMILA).capitulos.find((x) => x.capitulo_id === cap.capitulo_id);
  assert.equal(c.invitacion.postulacion_id, p.postulacion_id);
  assert.ok(c.pasos.find((x) => x.clave === 'pedir_datos').hecho_solo);
  // Puede corregir antes de la revisión (la foto se mantiene si no sube otra).
  assert.ok(I.formularioPublico(db, { token: inv.token }).invitacion.datos.tiene_foto);
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: inv.token, cargo: 'Jefe de obra' }), {})).recibido);
  assert.equal(I.lista(db, {}, CAMILA).postulaciones[0].cargo, 'Jefe de obra');
  // Aprobada: completa el capítulo y el enlace queda cerrado.
  assert.ok(I.revisar(db, { postulacion_id: p.postulacion_id, estado: 'APROBADA' }, CAMILA).capitulo_id);
  assert.equal(P.datos(db, {}, CAMILA).capitulos.find((x) => x.capitulo_id === cap.capitulo_id).cargo, 'Jefe de obra');
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: inv.token }), {}))._validationError);
});

test('postulación abierta: cerrada por defecto; abierta crea la postulación, trampa y tope por IP; aprobar crea el capítulo', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  assert.equal(I.formularioPublico(db, {}).abierta, false);
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { foto: jpeg(2000, 1500) }), { ip: '9.9.9.9' }))._validationError);
  I.configurar(db, { abierta: true }, CAMILA);
  assert.equal(I.formularioPublico(db, {}).abierta, true);
  // Campo trampa: responde «recibido» sin guardar nada.
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { foto: jpeg(2000, 1500), sitio_web_empresa_2: 'spam' }), { ip: '9.9.9.9' })).recibido);
  assert.equal(I.lista(db, {}, CAMILA).postulaciones.length, 0);
  for (let i = 0; i < 4; i++) assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { foto: jpeg(2000, 1500) }), { ip: '9.9.9.9' })).recibido);
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { foto: jpeg(2000, 1500) }), { ip: '9.9.9.9' }))._validationError, 'tope por IP');
  const L = I.lista(db, {}, CAMILA).postulaciones;
  assert.equal(L.length, 4);
  assert.ok(L.every((p) => p.origen === 'ABIERTA' && !p.foto_baja));
  // Revisión: descartar, en espera y aprobar creando el capítulo.
  I.revisar(db, { postulacion_id: L[0].postulacion_id, estado: 'DESCARTADA', nota: 'Repetida' }, CAMILA);
  I.revisar(db, { postulacion_id: L[1].postulacion_id, estado: 'EN_ESPERA' }, CAMILA);
  const ap = I.revisar(db, { postulacion_id: L[2].postulacion_id, estado: 'APROBADA', crear_capitulo: true, fecha_grabacion: '2027-02-10' }, CAMILA);
  const cap = P.datos(db, {}, CAMILA).capitulos.find((c) => c.capitulo_id === ap.capitulo_id);
  assert.equal(cap.invitado, 'Juan Pérez');
  assert.equal(cap.numero, 7);
  assert.equal(cap.invitacion.postulacion_id, L[2].postulacion_id);
  assert.equal(I.lista(db, {}, CAMILA).por_revisar, 1);
  assert.ok(I.revisar(db, { postulacion_id: L[0].postulacion_id, estado: 'OTRO' }, CAMILA)._validationError);
});

test('dimensiones de JPG y PNG desde sus bytes', () => {
  assert.deepEqual(I.dimensiones_(Buffer.from(jpeg(1920, 1080).contenido_base64, 'base64')), { ancho: 1920, alto: 1080 });
  assert.deepEqual(I.dimensiones_(Buffer.from(png(640, 480).contenido_base64, 'base64')), { ancho: 640, alto: 480 });
});

test('revisión con valoración y etiquetas, referidos ligados e indicadores', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const a = I.crearInvitacion(db, { nombre: 'Ana Torres', telefono: '+56 9 1' }, CAMILA);
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: a.token, nombre: 'Ana Torres', foto: jpeg(1600, 1200) }), {})).recibido);
  const r = I.revisar(db, { postulacion_id: a.postulacion_id, estado: 'RECIBIDA', valoracion: 4, etiquetas: ['Buena historia', 'inventada', 'Potencial comercial'] }, CAMILA);
  assert.equal(r.estado, 'RECIBIDA');
  let L = I.lista(db, {}, CAMILA);
  const ana = L.postulaciones.find((p) => p.postulacion_id === a.postulacion_id);
  assert.equal(ana.valoracion, 4);
  assert.deepEqual(ana.etiquetas, ['Buena historia', 'Potencial comercial']);
  assert.ok(L.etiquetas.length >= 5);
  // Un referido de Ana queda ligado a ella; uno con origen inventado no.
  const ref = I.crearInvitacion(db, { nombre: 'Pedro Rojas', referido_de: a.postulacion_id }, CAMILA);
  I.crearInvitacion(db, { nombre: 'Otro', referido_de: 'no-existe' }, CAMILA);
  L = I.lista(db, {}, CAMILA);
  const pedro = L.postulaciones.find((p) => p.postulacion_id === ref.postulacion_id);
  assert.equal(pedro.referido_por, 'Ana Torres');
  assert.equal(L.postulaciones.find((p) => p.nombre === 'Otro').referido_de, '');
  assert.equal(L.indicadores.esperando, 2);
  assert.equal(L.indicadores.por_revisar, 1);
  assert.equal(L.indicadores.referidos, 1);
  assert.equal(L.indicadores.sin_respuesta, 0, 'recién enviadas');
});

test('el teléfono que anotó el equipo al invitar se le muestra y no se pierde si lo deja en blanco', async () => {
  const db = crearDb();
  const a = I.crearInvitacion(db, { nombre: 'Luis Soto', telefono: '+56 9 7777 1234' }, CAMILA);
  const pub = I.formularioPublico(db, { token: a.token });
  assert.equal(pub.invitacion.telefono, '+56 9 7777 1234');
  assert.ok((await I.enviarFormulario(db, Object.assign({}, BASE, { token: a.token, nombre: 'Luis Soto', telefono: '', correo: 'luis@x.cl', foto: jpeg(1600, 1200) }), {})).recibido);
  const L = I.lista(db, {}, CAMILA);
  const luis = L.postulaciones.find((p) => p.postulacion_id === a.postulacion_id);
  assert.equal(luis.telefono, '+56 9 7777 1234');
  assert.equal(L.indicadores.respondidas_inv, 1);
  // Ya enviado: el enlace no vuelve a exponer el teléfono fuera de sus datos.
  assert.equal(I.formularioPublico(db, { token: a.token }).invitacion.telefono, '');
});
