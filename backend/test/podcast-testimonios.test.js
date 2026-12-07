'use strict';

/**
 * Testimonios de los invitados del podcast (07-12): enlace personal por
 * capítulo (uno vivo), página pública sin datos de otros, video/audio/foto
 * reconocidos por sus bytes, permiso de publicación que manda, paso del
 * recorrido que se marca solo, y el uso en contenido.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Almacenamiento = require('../logica/almacenamiento');
const P = require('../logica/podcast');
const T = require('../logica/podcastTestimonios');

const CAMILA = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const subidas = [];
Almacenamiento.subirArchivo_ = async (clave, b64, mime) => { subidas.push({ clave, mime }); return { ok: true }; };

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'USUARIOS', { usuario_id: 'U1', nombre: 'Camila Peña', email: CAMILA.email, rol: 'DEV', activo: true });
  T._reiniciarTopes();
  return db;
}
function mp4() {
  const b = Buffer.alloc(64);
  b.writeUInt32BE(32, 0); b.write('ftypisom', 4, 'latin1');
  return { nombre: 'mi video.MOV', contenido_base64: b.toString('base64') };
}
const BASE = { experiencia: 5, lo_mejor: ['Contar mi historia', 'inventado'], texto: 'Fue una experiencia muy linda, me sentí en confianza con Felipe.', permiso: 'nombre' };

test('pedir testimonio de un capítulo: un enlace vivo por capítulo, solo con permiso del módulo', () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const cap = leerFilas_(db, 'PODCAST_CAPITULOS', COLUMNAS.PODCAST_CAPITULOS)[0];
  assert.ok(T.pedir(db, { capitulo_id: cap.capitulo_id }, OTRA)._forbidden);
  const r = T.pedir(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  assert.ok(r.token && r.token.length >= 20);
  assert.equal(T.pedir(db, { capitulo_id: cap.capitulo_id }, CAMILA).token, r.token, 'uno por capítulo');
  assert.ok(T.pedir(db, { capitulo_id: 'no-existe' }, CAMILA)._validationError);
  const L = T.lista(db, {}, CAMILA);
  assert.equal(L.testimonios.length, 1);
  assert.equal(L.sin_pedir.length, 5, 'los otros 5 capítulos publicados quedan por pedir');
  assert.ok(T.lista(db, {}, OTRA)._forbidden);
});

test('la página pública: su nombre y su capítulo, nada de otros; enlace inválido', () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const cap = leerFilas_(db, 'PODCAST_CAPITULOS', COLUMNAS.PODCAST_CAPITULOS)[0];
  const r = T.pedir(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  const pub = T.paginaPublica(db, { token: r.token });
  assert.equal(pub.nombre, cap.invitado);
  assert.equal(pub.capitulo.youtube_id, cap.youtube_id);
  assert.equal(pub.permisos.length, 3);
  assert.ok(!JSON.stringify(pub).includes('telefono'));
  assert.ok(T.paginaPublica(db, { token: 'x'.repeat(24) }).invalido);
  assert.ok(T.paginaPublica(db, {}).invalido);
});

test('enviar: validaciones, video por sus bytes, y el paso del recorrido se marca solo', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const cap = P.nuevo(db, { invitado: 'Juan Pérez', fecha_grabacion: '2026-12-01' }, CAMILA);
  const r = T.pedir(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  const paso = () => P.datos(db, {}, CAMILA).capitulos.find((c) => c.capitulo_id === cap.capitulo_id).pasos.find((p) => p.clave === 'testimonio');
  assert.equal(paso().hecho, false);
  assert.equal((await T.enviar(db, { token: 'malo-malo-malo-malo-malo' })).campo, 'token');
  assert.equal((await T.enviar(db, Object.assign({}, BASE, { token: r.token, experiencia: 0 }))).campo, 'experiencia');
  assert.equal((await T.enviar(db, Object.assign({}, BASE, { token: r.token, permiso: 'cualquiera' }))).campo, 'permiso');
  assert.equal((await T.enviar(db, Object.assign({}, BASE, { token: r.token, texto: 'corto' }))).campo, 'texto');
  const falso = { nombre: 'x.mp4', contenido_base64: Buffer.from('<html>hola</html>').toString('base64') };
  assert.equal((await T.enviar(db, Object.assign({}, BASE, { token: r.token, media: falso }))).campo, 'media');
  // Campo trampa: responde «recibido» sin guardar nada.
  assert.ok((await T.enviar(db, Object.assign({}, BASE, { token: r.token, sitio_web_empresa_2: 'spam' }))).recibido);
  assert.equal(T.lista(db, {}, CAMILA).indicadores.recibidos, 0);
  // Con video y texto corto: vale (el video es el testimonio).
  const ok = await T.enviar(db, Object.assign({}, BASE, { token: r.token, texto: '', media: mp4() }));
  assert.ok(ok.recibido, JSON.stringify(ok));
  assert.equal(subidas[subidas.length - 1].mime, 'video/mp4');
  assert.ok(subidas[subidas.length - 1].clave.startsWith('solicitudes/podcast-testimonio-'));
  const archivo = leerFilas_(db, 'ARCHIVOS', COLUMNAS.ARCHIVOS).find((a) => a.subido_por === 'podcast:testimonio');
  assert.equal(archivo.nombre_original, 'mi video.mp4');
  assert.equal(paso().hecho, true);
  const t = T.lista(db, {}, CAMILA).testimonios[0];
  assert.equal(t.estado, 'RECIBIDO');
  assert.ok(t.es_video);
  assert.deepEqual(t.lo_mejor, ['Contar mi historia']);
  // Puede corregir mientras no se revise: conserva el video.
  assert.ok((await T.enviar(db, Object.assign({}, BASE, { token: r.token }))).recibido);
  const pub = T.paginaPublica(db, { token: r.token });
  assert.ok(pub.datos.tiene_media);
  assert.equal(T.lista(db, {}, CAMILA).testimonios[0].envios, 2);
});

test('revisión y uso: el permiso «solo interno» no se puede usar en contenido', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const caps = leerFilas_(db, 'PODCAST_CAPITULOS', COLUMNAS.PODCAST_CAPITULOS);
  const a = T.pedir(db, { capitulo_id: caps[0].capitulo_id }, CAMILA);
  const b = T.pedir(db, { capitulo_id: caps[1].capitulo_id }, CAMILA);
  assert.equal(T.guardar(db, { testimonio_id: a.testimonio_id, estado: 'LISTO' }, CAMILA).campo, 'estado', 'sin testimonio aún');
  await T.enviar(db, Object.assign({}, BASE, { token: a.token }));
  await T.enviar(db, Object.assign({}, BASE, { token: b.token, permiso: 'interno' }));
  assert.equal(T.guardar(db, { testimonio_id: b.testimonio_id, estado: 'LISTO' }, CAMILA).campo, 'estado');
  assert.equal(T.guardar(db, { testimonio_id: b.testimonio_id, uso: { canal: 'TikTok' } }, CAMILA).campo, 'uso');
  assert.ok(T.guardar(db, { testimonio_id: a.testimonio_id, estado: 'LISTO', frase_destacada: 'Me sentí en confianza' }, CAMILA).estado === 'LISTO');
  // Ya revisado: el enlace se cierra.
  assert.ok(T.paginaPublica(db, { token: a.token }).cerrado);
  assert.equal((await T.enviar(db, Object.assign({}, BASE, { token: a.token }))).campo, 'token');
  assert.equal(T.guardar(db, { testimonio_id: a.testimonio_id, uso: { canal: 'Inventado' } }, CAMILA).campo, 'canal');
  const u = T.guardar(db, { testimonio_id: a.testimonio_id, uso: { canal: 'Reel de Instagram', fecha: '2026-12-10', enlace: 'instagram.com/p/x' } }, CAMILA);
  assert.equal(u.estado, 'USADO');
  const L = T.lista(db, {}, CAMILA);
  const ta = L.testimonios.find((x) => x.testimonio_id === a.testimonio_id);
  assert.equal(ta.usos.length, 1);
  assert.equal(ta.frase_destacada, 'Me sentí en confianza');
  assert.equal(L.indicadores.usos, 1);
  assert.equal(L.indicadores.experiencia, 5);
  assert.equal(L.indicadores.publicables, 1);
  // Quitar el único uso lo devuelve a «Listo para usar».
  assert.equal(T.guardar(db, { testimonio_id: a.testimonio_id, quitar_uso: ta.usos[0].id }, CAMILA).estado, 'LISTO');
  assert.ok(T.guardar(db, { testimonio_id: a.testimonio_id, estado: 'X' }, OTRA)._forbidden);
});

test('tipos de video y audio por sus bytes', () => {
  const ftyp = (marca) => { const b = Buffer.alloc(16); b.write('ftyp' + marca, 4, 'latin1'); return b; };
  assert.equal(T.tipoMedia_(ftyp('isom')), 'video/mp4');
  assert.equal(T.tipoMedia_(ftyp('qt  ')), 'video/quicktime');
  assert.equal(T.tipoMedia_(ftyp('M4A ')), 'audio/mp4');
  assert.equal(T.tipoMedia_(Buffer.from([0x1A, 0x45, 0xDF, 0xA3, 0, 0, 0, 0, 0, 0, 0, 0])), 'video/webm');
  assert.equal(T.tipoMedia_(Buffer.from('OggS\0\0\0\0\0\0\0\0')), 'audio/ogg');
  assert.equal(T.tipoMedia_(Buffer.from('ID3\0\0\0\0\0\0\0\0\0')), 'audio/mpeg');
  assert.equal(T.tipoMedia_(Buffer.from('MZ\0\0\0\0\0\0\0\0\0\0')), '');
});

test('el correo y el teléfono del invitado salen de su formulario, para mandarle el enlace', () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const cap = leerFilas_(db, 'PODCAST_CAPITULOS', COLUMNAS.PODCAST_CAPITULOS)[0];
  agregarFila_(db, 'PODCAST_POSTULACIONES', { postulacion_id: 'PX', capitulo_id: cap.capitulo_id, estado: 'APROBADA', nombre: cap.invitado, telefono: '+56 9 1111 2222', correo: 'osvaldo@obra.cl', activa: true });
  const r = T.pedir(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  const t = T.lista(db, {}, CAMILA).testimonios.find((x) => x.testimonio_id === r.testimonio_id);
  assert.equal(t.correo, 'osvaldo@obra.cl');
  assert.equal(t.telefono, '+56 9 1111 2222');
  assert.ok(!JSON.stringify(T.paginaPublica(db, { token: r.token })).includes('osvaldo@obra.cl'), 'la página pública no lo muestra');
});

test('enlace con vista previa personal: su nombre, la portada de su capítulo y lleva a la página', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const cap = leerFilas_(db, 'PODCAST_CAPITULOS', COLUMNAS.PODCAST_CAPITULOS).find((c) => c.youtube_id);
  const r = T.pedir(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  const fetchReal = global.fetch;
  global.fetch = async () => ({ ok: false });
  try {
    const html = await T.vistaPreviaHtml(db, r.token);
    const nombre = String(cap.invitado).split(/\s+/)[0];
    assert.ok(html.includes('og:title" content="' + nombre + ', deja tu testimonio'), html);
    assert.ok(html.includes('https://i.ytimg.com/vi/' + cap.youtube_id + '/hqdefault.jpg'));
    assert.ok(html.includes('url=https://sigso.ctrly.cl/testimonio.html?t=' + r.token));
    const malo = await T.vistaPreviaHtml(db, '<script>alert(1)</script>');
    assert.ok(malo.includes('compartir-testimonio.jpg') && !malo.includes('<script>'));
  } finally { global.fetch = fetchReal; }
});
