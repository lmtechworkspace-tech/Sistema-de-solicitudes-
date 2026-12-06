'use strict';

/**
 * Módulo Podcast «Vida de Contratistas»: semilla de los 6 capítulos y del
 * equipo, acceso, el procedimiento estándar por funciones (sin tareas en Mi
 * trabajo), «Lo mío», la lista «Todo listo para grabar», los pasos que se
 * marcan solos, el equipo editable y que sus minutas no se listen en Calidad.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/podcast');
const PR = require('../logica/podcastProcedimiento');
const M = require('../logica/minutas');
const D = require('../logica/minutasDerivacion');

const CAMILA = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const ADM = { email: 'adm@homepymes.cl', rol: 'ADM', modulos: [] };
const FELIPE = { email: 'felipe@homepymes.cl', rol: 'DEV', modulos: [] };
const BARBARA = { email: 'barbara@homepymes.cl', rol: 'DEV', modulos: [] };

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[CAMILA.email, 'Camila Peña'], [OTRA.email, 'Otra Persona'], [ADM.email, 'Admin'], [FELIPE.email, 'Felipe Álvarez Soto'], [BARBARA.email, 'Bárbara Álvarez'], ['luis@homepymes.cl', 'Luis Mendoza']]
    .forEach(([e, n], i) => agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true }));
  return db;
}
const paso = (cap, clave) => cap.pasos.find((p) => p.clave === clave);

test('podcast: los 6 capítulos y el equipo se cargan solos una vez; sin módulo ni equipo no se ve', () => {
  const db = crearDb();
  assert.ok(P.datos(db, {}, OTRA)._forbidden);
  const d = P.datos(db, {}, CAMILA);
  assert.deepEqual(d.capitulos.map((c) => c.numero), [1, 2, 3, 4, 5, 6]);
  assert.ok(d.capitulos.every((c) => c.estado === 'PUBLICADO' && c.youtube_id && !c.minuta_id && c.pasos === null), 'grabados antes: sin pasos');
  assert.equal(d.resumen.vistas, 201 + 177 + 335 + 143 + 97 + 32);
  assert.equal(d.siguiente_numero, 7);
  // Equipo inicial con los cargos del dueño y su cuenta cuando el nombre calza con UNA sola.
  assert.deepEqual(d.equipo.map((m) => m.nombre + ' · ' + m.cargo), [
    'Felipe Álvarez · Entrevistador de Vida de Contratistas', 'Luis Mendoza · Editor', 'Bárbara Álvarez · Coordinadora del podcast', 'Lisseth Vilchez · Coordinadora del podcast']);
  assert.equal(d.equipo[0].email, FELIPE.email);
  assert.equal(d.equipo[2].email, BARBARA.email);
  assert.equal(d.equipo[3].email, '', 'Lisseth sin cuenta: queda como nombre');
  assert.equal(P.datos(db, {}, ADM).capitulos.length, 6, 'no se duplican');
  assert.equal(P.datos(db, {}, ADM).equipo.length, 4);
  // Estar en el equipo (con cuenta) da acceso.
  assert.ok(P.datos(db, {}, FELIPE).capitulos);
});

test('podcast: capítulo nuevo con el procedimiento por funciones, sin tareas en Mi trabajo', () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  assert.ok(P.nuevo(db, { invitado: 'Juan Soto', numero: 3 }, CAMILA)._validationError, 'número repetido');
  const r = P.nuevo(db, { invitado: 'Juan Soto', empresa: 'Andes', fecha_grabacion: '2027-01-20' }, CAMILA);
  assert.equal(r.numero, 7);
  assert.ok(r.minuta_id);
  assert.equal(leerFilas_(db, 'ACTIVIDADES', COLUMNAS.ACTIVIDADES).length, 0, 'nada en Mi trabajo');
  const d = P.datos(db, {}, CAMILA);
  const cap = d.capitulos.find((c) => c.numero === 7);
  assert.equal(cap.estado, 'PREPARACION');
  assert.equal(cap.pasos.length, PR.PASOS.length);
  assert.ok(PR.ETAPAS.every((e) => cap.pasos.some((p) => p.etapa === e.clave)), 'las 5 etapas');
  assert.equal(paso(cap, 'contactar').fecha, '2026-12-30', '21 días antes de la grabación');
  assert.deepEqual(paso(cap, 'contactar').responsables.map((x) => x.nombre), ['Bárbara Álvarez']);
  assert.deepEqual(paso(cap, 'recibir').responsables.map((x) => x.nombre), ['Lisseth Vilchez']);
  assert.match(paso(cap, 'antecedentes').texto, /Juan Soto \(Andes\)/);
  // «Lo mío» de Felipe: solo sus pasos (entrevista).
  const mio = P.datos(db, {}, FELIPE).mio;
  assert.ok(mio.length >= 4 && mio.every((x) => PR.PASOS.find((p) => p.clave === x.clave).funcion === 'entrevista'));
  // Marcar, anotar y reasignar un paso.
  assert.ok(P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'contactar', hecho: true, nota: 'Le gustó la idea' }, BARBARA).clave);
  const felipeId = d.equipo[0].miembro_id;
  P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'compras', miembros: [felipeId] }, CAMILA);
  let c2 = P.datos(db, {}, CAMILA).capitulos.find((c) => c.numero === 7);
  assert.ok(paso(c2, 'contactar').hecho && paso(c2, 'contactar').nota === 'Le gustó la idea');
  assert.deepEqual(paso(c2, 'compras').responsables.map((x) => x.nombre), ['Felipe Álvarez']);
  assert.equal(c2.avance.hechos, 1);
  assert.ok(P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'no-existe', hecho: true }, CAMILA)._validationError);
  // La minuta del capítulo no se lista en Calidad y un compromiso en ella no crea tarea.
  assert.equal(M.listar(db, {}, ADM).minutas.length, 0);
});

test('podcast: la lista «Todo listo para grabar», la derivación y la publicación marcan sus pasos solos', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const r = P.nuevo(db, { invitado: 'Ana Rojas', fecha_grabacion: '2026-12-01' }, CAMILA);
  PR.LISTA_SET.forEach((it) => P.marcarLista(db, { capitulo_id: r.capitulo_id, item: it.id, hecho: true }, CAMILA));
  assert.ok(P.marcarLista(db, { capitulo_id: r.capitulo_id, item: 'xx', hecho: true }, CAMILA)._validationError);
  await D.descargar(db, { minuta_id: r.minuta_id, formato: 'docx' }, CAMILA);
  P.guardar(db, { capitulo_id: r.capitulo_id, youtube: 'https://youtu.be/AOcTpU4wEkX', fecha_publicacion: '2026-12-02' }, CAMILA);
  const cap = P.datos(db, {}, CAMILA).capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  assert.ok(cap.lista.completa);
  assert.ok(paso(cap, 'set_listo').hecho && paso(cap, 'set_listo').hecho_solo);
  assert.ok(paso(cap, 'derivacion_enviar').hecho_solo);
  assert.ok(paso(cap, 'publicar').hecho_solo);
  assert.ok(paso(cap, 'pauta').vencido, 'un paso sin marcar con fecha pasada queda atrasado');
  // La lista se puede editar (vale para todos los capítulos).
  assert.ok(P.guardarLista(db, { items: [] }, CAMILA)._validationError);
  P.guardarLista(db, { items: [{ grupo: 'Set', texto: 'Cartel nuevo' }, { id: 'tv', grupo: 'Set', texto: 'Televisor encendido' }] }, CAMILA);
  assert.deepEqual(P.datos(db, {}, CAMILA).lista_set.map((x) => x.texto), ['Cartel nuevo', 'Televisor encendido']);
});

test('podcast: el equipo se edita (cargos y funciones) y los pasos siguen a quien tiene la función', () => {
  const db = crearDb();
  const d = P.datos(db, {}, CAMILA);
  const r = P.nuevo(db, { invitado: 'X', fecha_grabacion: '2027-02-01' }, CAMILA);
  const luis = d.equipo.find((m) => m.nombre === 'Luis Mendoza');
  assert.ok(P.guardarMiembro(db, { miembro_id: luis.miembro_id, nombre: 'Luis Mendoza', cargo: 'Editor y cámara', funciones: ['edicion', 'recepcion'] }, CAMILA).miembro_id);
  assert.ok(P.guardarMiembro(db, { nombre: 'Nuevo', email: 'nadie@x.cl', cargo: 'X', funciones: [] }, CAMILA)._validationError, 'correo que no es cuenta');
  assert.ok(P.guardarMiembro(db, { nombre: 'Sin cargo' }, CAMILA)._validationError);
  const nuevo = P.guardarMiembro(db, { email: CAMILA.email, cargo: 'Apoyo en redes', funciones: ['contacto'] }, CAMILA);
  const lis = d.equipo.find((m) => m.nombre === 'Lisseth Vilchez');
  P.guardarMiembro(db, { miembro_id: lis.miembro_id, quitar: true }, CAMILA);
  const d2 = P.datos(db, {}, CAMILA);
  assert.equal(d2.equipo.find((m) => m.miembro_id === luis.miembro_id).cargo, 'Editor y cámara');
  assert.equal(d2.equipo.find((m) => m.miembro_id === nuevo.miembro_id).nombre, 'Camila Peña');
  assert.ok(!d2.equipo.some((m) => m.nombre === 'Lisseth Vilchez'));
  const cap = d2.capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  assert.deepEqual(paso(cap, 'recibir').responsables.map((x) => x.nombre), ['Luis Mendoza']);
  assert.deepEqual(paso(cap, 'contactar').responsables.map((x) => x.nombre).sort(), ['Bárbara Álvarez', 'Camila Peña']);
});

test('podcast: un capítulo publicado activa su seguimiento (derivación) y se edita', () => {
  const db = crearDb();
  const cap = P.datos(db, {}, CAMILA).capitulos[3];
  const r = P.activarSeguimiento(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  assert.ok(r.minuta_id);
  assert.equal(P.activarSeguimiento(db, { capitulo_id: cap.capitulo_id }, CAMILA).minuta_id, r.minuta_id, 'no se duplica');
  assert.equal(D.obtener(db, { minuta_id: r.minuta_id }, CAMILA).derivacion.datos.invitado.nombre, 'Miguel Soto');
  assert.ok(M.obtener(db, { minuta_id: r.minuta_id }, OTRA)._forbidden);
  assert.ok(P.guardar(db, { capitulo_id: cap.capitulo_id, youtube: 'https://google.com' }, CAMILA)._validationError);
  P.guardar(db, { capitulo_id: cap.capitulo_id, vistas: 500 }, CAMILA);
  assert.equal(P.datos(db, {}, CAMILA).capitulos[3].vistas, 500);
  assert.ok(P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'contactar', hecho: true }, CAMILA)._validationError, 'sin procedimiento');
});

test('podcast: el enlace de YouTube y la cuenta por nombre', () => {
  assert.equal(P.youtubeId_('https://www.youtube.com/watch?v=AOcTpU4wEko&t=10'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('https://youtu.be/AOcTpU4wEko'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('hola'), '');
  const u = { 'a@x': 'Felipe Álvarez Soto', 'b@x': 'Felipe Rojas', 'c@x': 'Bárbara Álvarez', 'd@x': 'Bárbara Álvarez Díaz' };
  assert.equal(P.cuentaPorNombre_('Felipe Alvarez', u), 'a@x');
  assert.equal(P.cuentaPorNombre_('Bárbara Álvarez', u), '', 'dos cuentas posibles: no se adivina');
});
