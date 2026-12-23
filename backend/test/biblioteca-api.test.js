'use strict';

// API de videos de la Biblioteca para otros sistemas: claves, qué sale y qué no,
// filtros, ETag/304 y revocar.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Api = require('../logica/bibliotecaApi');
const { crearServidor } = require('../server/app');
const { ACCIONES } = require('../server/router');

const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], nombre: 'Admin', rol: 'ADM' };
const DEV = { email: 'dev@homepymes.cl', emails: ['dev@homepymes.cl'], nombre: 'Dev', rol: 'DEV' };

function mat(codigo, extra) {
  return Object.assign({
    material_id: 'id-' + codigo, codigo, empresa: 'GDE', grupo: '', titulo: 'Video ' + codigo, publico: 'Gerencia', cuando: 'Primer contacto',
    tipo: 'comercial', duracion: '1:31', formato: '16:9', version_fecha: '01/12/2026', estado: 'VIGENTE',
    link: 'https://drive.google.com/file/d/AAAAAAAAAAAA' + codigo.replace(/\W/g, '') + '/view', link_whatsapp: '', nota: 'nota interna',
    obligatorio: false, orden: 0, activa: true, resumen: 'De qué trata', claves: 'Uno • Dos', relacionados: 'RLD-01',
    fecha_actualizacion: '2026-12-01T10:00:00.000Z', acceso_modo: '', acceso_personas: '[]', acceso_areas: '[]'
  }, extra || {});
}

function db_() {
  const db = abrirDb_();
  ['BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VERSIONES', 'API_CLAVES'].forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('GDE-13'));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('RLD-01', { empresa: 'RLD', link_whatsapp: 'https://drive.google.com/file/d/WWWWWWWWWWWW01/view', fecha_actualizacion: '2026-12-05T10:00:00.000Z' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('RLD-P04', { empresa: 'RLD', tipo: 'soporte' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('GDE-01', { estado: 'RETIRADO' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('GDE-14', { estado: 'REVISAR' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('INT-01', { empresa: 'Interno', tipo: 'interno', estado: 'INTERNO' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('GDE-05', { acceso_modo: 'restringido', acceso_areas: '["MARKETING"]' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('GDE-06', { link: '' }));
  agregarFila_(db, 'BIBLIOTECA_VERSIONES', { version_id: 'v1', material_id: 'id-GDE-13', codigo: 'GDE-13', numero: 2, fecha: '01/12/2026', cambios: 'Reportes nuevos' });
  return db;
}

test('solo un administrador crea claves; la clave se entrega una vez y se guarda solo su huella', () => {
  const db = db_();
  assert.equal(Api.crearClave(db, { nombre: 'x' }, DEV)._forbidden, true);
  assert.equal(Api.crearClave(db, { nombre: '' }, ADM)._validationError, true);
  const r = Api.crearClave(db, { nombre: 'Plataforma capacitación' }, ADM);
  assert.match(r.clave, /^sigso_bib_[\w-]{30,}$/);
  const l = Api.getClaves(db, {}, ADM);
  assert.equal(l.claves.length, 1);
  assert.equal(l.claves[0].clave, undefined, 'la lista nunca trae la clave');
  assert.equal(JSON.stringify(l).includes(r.clave), false);
  assert.ok(typeof ACCIONES.crearClaveApiBiblioteca === 'function');
});

test('la lista trae solo lo compartible, con enlaces de Drive listos y sin datos internos', () => {
  const db = db_();
  const { data } = Api.listar(db, {});
  assert.deepEqual(data.videos.map((v) => v.codigo), ['GDE-13', 'RLD-01', 'RLD-P04']);
  assert.deepEqual(data.no_disponibles, ['GDE-01', 'GDE-05', 'GDE-06', 'GDE-14'], 'retirado, restringido, sin link y en revisión; lo interno ni se nombra');
  const v = data.videos[0];
  assert.equal(v.version, 2);
  assert.equal(v.version_fecha, '2026-12-01');
  assert.equal(v.duracion_segundos, 91);
  assert.equal(v.incrustar, 'https://drive.google.com/file/d/AAAAAAAAAAAAGDE13/preview');
  assert.equal(v.descargar, null, 'solo para ver: no se entrega link de descarga');
  assert.equal(data.videos[1].whatsapp.descargar, null);
  assert.equal(JSON.stringify(data).includes('export=download'), false);
  assert.deepEqual(v.claves, ['Uno', 'Dos']);
  assert.equal(v.nota, undefined, 'la nota interna no sale');
  assert.equal(v.mensaje, undefined);
  assert.equal(data.videos[1].whatsapp.drive_id, 'WWWWWWWWWWWW01');
  // Filtros
  assert.deepEqual(Api.listar(db, { empresa: 'rld' }).data.videos.map((x) => x.codigo), ['RLD-01', 'RLD-P04']);
  assert.deepEqual(Api.listar(db, { tipo: 'soporte' }).data.videos.map((x) => x.codigo), ['RLD-P04']);
  assert.deepEqual(Api.listar(db, { desde: '2026-12-03' }).data.videos.map((x) => x.codigo), ['RLD-01']);
  assert.equal(Api.listar(db, { desde: 'ayer' }).status, 400);
  assert.equal(Api.uno(db, 'int-01').status, 404);
  assert.equal(Api.uno(db, 'gde-13').data.codigo, 'GDE-13');
  assert.equal(Api.uno(db, 'gde-13').data.fuente, 'drive');
});

test('también salen los videos de YouTube (podcast) y los cursos web, sin descarga', () => {
  const db = db_();
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('COM-01', { empresa: 'Vida de Contratistas', tipo: 'redes', link: 'https://youtu.be/abcdefghijk' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('GDE-WEB1', { tipo: 'curso', link: 'https://gde.ctrly.cl/curso' }));
  const yt = Api.uno(db, 'COM-01').data;
  assert.equal(yt.fuente, 'youtube');
  assert.equal(yt.incrustar, 'https://www.youtube.com/embed/abcdefghijk');
  assert.equal(yt.descargar, null);
  const web = Api.uno(db, 'GDE-WEB1').data;
  assert.equal(web.fuente, 'web');
  assert.equal(web.ver, 'https://gde.ctrly.cl/curso');
});

test('lo interno sale solo a claves que lo tienen permitido, y nunca lo restringido a mano', () => {
  const db = db_();
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('INT-07', { empresa: 'Interno', tipo: 'interno', estado: 'INTERNO', grupo: 'Procesos internos RLD', publico: 'Equipo de Operaciones RLD' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('INT-02', { empresa: 'Interno', tipo: 'interno', estado: 'INTERNO', acceso_modo: 'restringido', acceso_areas: '["GERENCIA"]' }));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', mat('INT-03', { empresa: 'Interno', tipo: 'interno', estado: 'RETIRADO' }));
  // Clave solo de clientes: igual que antes.
  const soloClientes = Api.listar(db, {});
  assert.equal(soloClientes.data.incluye_interno, false);
  assert.ok(!soloClientes.data.videos.some((v) => v.uso === 'interno'));
  assert.ok(!soloClientes.data.no_disponibles.some((c) => /^INT/.test(c)));
  assert.equal(Api.uno(db, 'INT-07').status, 404);
  // Clave con lo interno: INT-01 (sin decisión) e INT-07 salen; INT-02 (restringido a Gerencia) e INT-03 (retirado) no.
  const r = Api.listar(db, {}, { interno: true }).data;
  assert.deepEqual(r.videos.filter((v) => v.uso === 'interno').map((v) => v.codigo).sort(), ['INT-01', 'INT-07']);
  assert.ok(r.no_disponibles.includes('INT-02') && r.no_disponibles.includes('INT-03'));
  const int7 = Api.uno(db, 'INT-07', { interno: true }).data;
  assert.equal(int7.marca, 'RLD');
  assert.equal(int7.tipo_nombre, 'Interno');
  assert.ok(Api.listar(db, { empresa: 'RLD' }, { interno: true }).data.videos.some((v) => v.codigo === 'INT-07'), 'filtrar por RLD trae también lo interno de RLD');
  assert.deepEqual(Api.listar(db, { uso: 'interno' }, { interno: true }).data.videos.map((v) => v.codigo).sort(), ['INT-01', 'INT-07']);
  // Gestión del alcance: solo administración; se crea con o sin interno y se puede cambiar.
  const c = Api.crearClave(db, { nombre: 'Intranet RLD', incluye_interno: 'true' }, ADM);
  assert.equal(c.incluye_interno, true);
  assert.equal(Api.cambiarAlcance(db, { clave_id: c.clave_id, incluye_interno: false }, DEV)._forbidden, true);
  assert.equal(Api.cambiarAlcance(db, { clave_id: c.clave_id, incluye_interno: false }, ADM).incluye_interno, false);
  assert.ok(typeof ACCIONES.alcanceClaveApiBiblioteca === 'function');
});

function pedir(puerto, ruta, cabeceras) {
  return fetch('http://127.0.0.1:' + puerto + ruta, { headers: cabeceras || {} }).then(async (r) => ({ status: r.status, etag: r.headers.get('etag'), cuerpo: r.status === 304 ? null : await r.json() }));
}

test('HTTP: sin clave 401, con clave 200, ETag 304, revocada 401', async () => {
  const db = db_();
  const { clave, clave_id } = Api.crearClave(db, { nombre: 'Prueba' }, ADM);
  const srv = crearServidor(db);
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const p = srv.address().port;
  try {
    assert.equal((await pedir(p, '/v1/biblioteca/videos')).status, 401);
    assert.equal((await pedir(p, '/v1/biblioteca/videos', { Authorization: 'Bearer sigso_bib_falsa' })).status, 401);
    const r = await pedir(p, '/v1/biblioteca/videos', { Authorization: 'Bearer ' + clave });
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.ok, true);
    assert.equal(r.cuerpo.data.total, 3);
    const r2 = await pedir(p, '/v1/biblioteca/videos', { 'X-Api-Key': clave, 'If-None-Match': r.etag });
    assert.equal(r2.status, 304, 'nada cambió: 304 sin cuerpo');
    const uno = await pedir(p, '/v1/biblioteca/videos/RLD-01', { Authorization: 'Bearer ' + clave });
    assert.equal(uno.cuerpo.data.codigo, 'RLD-01');
    assert.equal((await pedir(p, '/v1/biblioteca/videos/INT-01', { Authorization: 'Bearer ' + clave })).status, 404);
    // Con permiso para lo interno, el mismo pedido trae INT-01 (cambia el ETag: no es 304).
    Api.cambiarAlcance(db, { clave_id, incluye_interno: true }, ADM);
    const conInt = await pedir(p, '/v1/biblioteca/videos', { Authorization: 'Bearer ' + clave, 'If-None-Match': r.etag });
    assert.equal(conInt.status, 200);
    assert.ok(conInt.cuerpo.data.videos.some((v) => v.codigo === 'INT-01'));
    Api.revocarClave(db, { clave_id }, ADM);
    assert.equal((await pedir(p, '/v1/biblioteca/videos', { Authorization: 'Bearer ' + clave })).status, 401);
  } finally {
    srv.close();
  }
});
