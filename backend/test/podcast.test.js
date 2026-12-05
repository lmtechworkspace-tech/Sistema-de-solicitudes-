'use strict';

/**
 * Módulo Podcast «Vida de Contratistas»: semilla de los 6 capítulos, acceso
 * por módulo, capítulo nuevo con sus pasos como tareas (aunque quien lo crea
 * no gestione minutas ni sea jefe), seguimiento de un capítulo publicado y
 * que sus minutas no se listen en Calidad › Minutas.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/podcast');
const M = require('../logica/minutas');
const D = require('../logica/minutasDerivacion');

const CAMILA = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const ADM = { email: 'adm@homepymes.cl', rol: 'ADM', modulos: [] };
const FELIPE = 'felipe@homepymes.cl';

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[CAMILA.email, 'Camila Peña'], [OTRA.email, 'Otra Persona'], [ADM.email, 'Admin'], [FELIPE, 'Felipe Álvarez']]
    .forEach(([e, n], i) => agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true }));
  return db;
}

test('podcast: los 6 capítulos del canal se cargan solos una vez; sin módulo no se ve', () => {
  const db = crearDb();
  assert.ok(P.datos(db, {}, OTRA)._forbidden);
  const d = P.datos(db, {}, CAMILA);
  assert.equal(d.capitulos.length, 6);
  assert.deepEqual(d.capitulos.map((c) => c.numero), [1, 2, 3, 4, 5, 6]);
  assert.ok(d.capitulos.every((c) => c.estado === 'PUBLICADO' && c.youtube_id && !c.minuta_id));
  assert.equal(d.resumen.publicados, 6);
  assert.equal(d.resumen.vistas, 201 + 177 + 335 + 143 + 97 + 32);
  assert.equal(d.siguiente_numero, 7);
  assert.ok(d.plantilla && d.plantilla.roles.some((r) => r.clave === 'entrevistador' && r.sugerido === FELIPE));
  assert.equal(P.datos(db, {}, ADM).capitulos.length, 6, 'no se duplican');
});

test('podcast: capítulo nuevo con sus pasos como tareas, aunque Camila no gestione minutas ni sea jefa', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  assert.ok((await P.nuevo(db, { invitado: 'Juan Soto', fecha_grabacion: '2027-01-20', numero: 3 }, CAMILA))._validationError, 'número repetido');
  const r = await P.nuevo(db, { invitado: 'Juan Soto', empresa: 'Andes', fecha_grabacion: '2027-01-20', roles: { produccion: { email: CAMILA.email }, entrevistador: { email: FELIPE } } }, CAMILA);
  assert.ok(r.minuta_id, JSON.stringify(r));
  assert.equal(r.numero, 7);
  assert.ok(r.tareas_creadas >= 10, 'pasos de Felipe y Camila como tareas: ' + r.tareas_creadas);
  const felipe = leerFilas_(db, 'ACTIVIDADES', COLUMNAS.ACTIVIDADES).filter((a) => a.responsable_email === FELIPE);
  assert.ok(felipe.length >= 3, 'tareas en el Mi trabajo de Felipe');
  // Camila abre y edita la minuta del capítulo (sin ser de Calidad).
  const v = M.obtener(db, { minuta_id: r.minuta_id }, CAMILA);
  assert.ok(v.puede_gestionar);
  assert.equal(v.titulo, 'Podcast CAP 07 · Juan Soto');
  assert.ok(v.derivacion && v.derivacion.puede_editar);
  assert.ok(M.marcarCompromiso(db, { compromiso_id: v.compromisos.find((c) => !c.actividad_id).compromiso_id, hecho: true }, CAMILA).hecho_en);
  // OTRA no la ve; y no se lista en Calidad › Minutas.
  assert.ok(M.obtener(db, { minuta_id: r.minuta_id }, OTRA)._forbidden);
  assert.equal(M.listar(db, {}, ADM).minutas.length, 0);
  const cap = P.datos(db, {}, CAMILA).capitulos.find((c) => c.numero === 7);
  assert.equal(cap.estado, 'PREPARACION');
  assert.equal(cap.pasos.total, 25);
  assert.ok(cap.proximo && cap.proximo.texto);
});

test('podcast: un capítulo publicado activa su seguimiento (derivación) y se edita', () => {
  const db = crearDb();
  const cap = P.datos(db, {}, CAMILA).capitulos[3];
  const r = P.activarSeguimiento(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  assert.ok(r.minuta_id);
  assert.equal(P.activarSeguimiento(db, { capitulo_id: cap.capitulo_id }, CAMILA).minuta_id, r.minuta_id, 'no se duplica');
  const dv = D.obtener(db, { minuta_id: r.minuta_id }, CAMILA).derivacion;
  assert.equal(dv.datos.invitado.nombre, 'Miguel Soto');
  assert.ok(P.guardar(db, { capitulo_id: cap.capitulo_id, youtube: 'https://youtu.be/xxxxxxxxxxx?si=1' }, CAMILA).capitulo_id);
  assert.ok(P.guardar(db, { capitulo_id: cap.capitulo_id, youtube: 'https://google.com' }, CAMILA)._validationError);
  P.guardar(db, { capitulo_id: cap.capitulo_id, vistas: 500 }, CAMILA);
  const v = P.datos(db, {}, CAMILA).capitulos[3];
  assert.equal(v.youtube_id, 'xxxxxxxxxxx');
  assert.equal(v.vistas, 500);
  assert.ok(v.derivacion);
});

test('podcast: el enlace de YouTube en sus formas', () => {
  assert.equal(P.youtubeId_('https://www.youtube.com/watch?v=AOcTpU4wEko&t=10'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('https://youtu.be/AOcTpU4wEko'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('AOcTpU4wEko'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('hola'), '');
});
