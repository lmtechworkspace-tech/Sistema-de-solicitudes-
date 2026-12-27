'use strict';

// Lo que rodea al material de la Biblioteca: comentarios, ideas, publicaciones, contactos, permisos y presentaciones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/bibliotecaCentro');
const E = require('../logica/bibliotecaEspacios');
const { ACCIONES } = require('../server/router');

const ctx = (email, rol) => ({ email, emails: [email], nombre: email.split('@')[0], rol: rol || 'DEV' });
const ADM = ctx('admin@x.cl', 'ADM'), MKT = ctx('mkt@x.cl'), MIRA = ctx('mira@x.cl'), JEFE = ctx('jefe@x.cl', 'JEFATURA'), ANA = ctx('ana@x.cl'), BETO = ctx('beto@x.cl');
const link = (x) => 'https://drive.google.com/file/d/' + 'A'.repeat(20) + x + '/view';
const TABLAS = ['BIBLIOTECA_PIEZAS', 'BIBLIOTECA_EMPRESAS', 'BIBLIOTECA_COMENTARIOS', 'BIBLIOTECA_IDEAS', 'BIBLIOTECA_PUBLICACIONES', 'BIBLIOTECA_CONTACTOS', 'BIBLIOTECA_PERMISOS',
  'CI_MIEMBROS', 'PLAT_EQUIPO', 'SGC_ROLES', 'SGC_PERSONAS', 'CUENTAS_PORTAL', 'DIRECTORIO_PERSONAS', 'CAT_EMPRESAS', 'NOTIFICACIONES_APP'].filter((t) => COLUMNAS[t]);
function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm1', depto: 'MARKETING', usuario_email: 'mkt@x.cl', rol: 'REGISTRA', activa: true });
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm2', depto: 'MARKETING', usuario_email: 'mira@x.cl', rol: 'VE', activa: true });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'beto', nombre: 'Beto', emails: '["beto@x.cl"]', activo: true });
  return db;
}
const todo = (db, c) => E.getEspacios(db, {}, c);
const avisos = (db, correo) => leerFilas_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP).filter((n) => n.destinatario_email === correo).map((n) => n.titulo);

test('comentarios: se comenta lo que se ve, lo leen su autor y quien revisa, y la respuesta avisa', () => {
  const db = db_();
  const a = C.guardarPieza(db, { empresa_id: 'gde', seccion: 'flyers', titulo: 'Pendón', link: link('1') }, ADM).pieza_id;
  const oculta = C.guardarPieza(db, { empresa_id: 'gde', seccion: 'publicaciones', titulo: 'Secreta', link: link('2') }, ADM).pieza_id;
  const base = { destino: 'pieza', destino_id: a, tipo: 'ERROR', texto: 'El teléfono es otro' };
  assert.equal(E.comentar(db, Object.assign({}, base, { destino_id: oculta }), ANA)._validationError, true, 'no se comenta (ni se descubre) lo que no se ve');
  assert.equal(E.comentar(db, Object.assign({}, base, { texto: ' ' }), ANA)._validationError, true);
  assert.equal(E.comentar(db, base, null)._forbidden, true);
  const id = E.comentar(db, base, ANA).comentario_id;
  assert.ok(id);
  assert.deepEqual(avisos(db, 'mkt@x.cl'), ['Comentario en «Pendón»']);
  assert.equal(todo(db, ANA).comentarios.length, 1);
  assert.equal(todo(db, BETO).comentarios.length, 0, 'los de otra persona no viajan');
  assert.equal(todo(db, MKT).comentarios[0].texto, base.texto);
  assert.equal(E.responderComentario(db, { comentario_id: id, estado: 'LISTO' }, ANA)._forbidden, true);
  assert.equal(E.responderComentario(db, { comentario_id: id, retirar: true }, BETO)._forbidden, true);
  E.responderComentario(db, { comentario_id: id, estado: 'LISTO', respuesta: 'Corregido' }, MKT);
  assert.equal(todo(db, ANA).comentarios[0].respuesta, 'Corregido');
  assert.equal(avisos(db, 'ana@x.cl').length, 1);
  assert.equal(E.responderComentario(db, { comentario_id: id, retirar: true }, ANA)._validationError, true, 'ya respondido no se quita');
  assert.ok(E.comentar(db, { destino: 'empresa', destino_id: 'gde', tipo: 'SUGERENCIA', texto: 'Falta un video' }, ANA).comentario_id);
});

test('permiso para revisar: lo da quien administra, a una cuenta activa, y se puede quitar', () => {
  const db = db_();
  assert.equal(E.guardarPermiso(db, { correo: 'beto@x.cl', permiso: 'REVISAR' }, ANA)._forbidden, true);
  assert.equal(E.guardarPermiso(db, { correo: 'nadie@x.cl', permiso: 'REVISAR' }, ADM)._validationError, true);
  assert.equal(todo(db, BETO).puede.revisa, false);
  assert.equal(E.guardarPermiso(db, { correo: 'beto@x.cl', permiso: 'REVISAR' }, ADM).nombre, 'Beto');
  assert.equal(todo(db, BETO).puede.revisa, true);
  assert.equal(todo(db, BETO).permisos, undefined, 'la lista de permisos es de administración');
  E.comentar(db, { destino: 'empresa', destino_id: 'gde', tipo: 'PREGUNTA', texto: '¿?' }, ANA);
  assert.equal(avisos(db, 'beto@x.cl').length, 1, 'el aviso le llega a quien quedó a cargo');
  assert.equal(avisos(db, 'mkt@x.cl').length, 0);
  E.guardarPermiso(db, { correo: 'beto@x.cl', permiso: 'REVISAR', quitar: true }, ADM);
  assert.equal(todo(db, BETO).puede.revisa, false);
});

test('ideas: todos proponen y apoyan una vez; responde quien revisa', () => {
  const db = db_();
  const d = { empresa_id: 'gde', tipo: 'capacitacion', titulo: 'Capacitación de firma', idea: 'Paso a paso' };
  assert.equal(E.guardarIdea(db, Object.assign({}, d, { referencia: 'javascript:alert(1)' }), ANA)._validationError, true);
  const id = E.guardarIdea(db, d, ANA).idea_id;
  assert.equal(E.votarIdea(db, { idea_id: id }, BETO).votos, 2);
  assert.equal(E.votarIdea(db, { idea_id: id }, BETO).votos, 1, 'apoyar de nuevo lo quita');
  E.votarIdea(db, { idea_id: id }, BETO);
  assert.equal(E.guardarIdea(db, Object.assign({ idea_id: id }, d), BETO)._forbidden, true);
  assert.equal(E.responderIdea(db, { idea_id: id, estado: 'LISTA' }, ANA)._forbidden, true);
  E.responderIdea(db, { idea_id: id, estado: 'LISTA', resultado_link: link('9'), responsable: 'Carla' }, MKT);
  const v = todo(db, BETO).ideas[0];
  assert.deepEqual([v.estado, v.votos, v.votada, v.mia, v.responsable], ['LISTA', 2, true, false, 'Carla']);
  assert.equal(avisos(db, 'beto@x.cl').length, 1, 'cuando está lista se avisa a quien la apoyó');
  assert.equal(E.guardarIdea(db, Object.assign({ idea_id: id }, d), ANA)._validationError, true, 'en marcha ya no la cambia su autor');
  assert.equal(E.guardarIdea(db, { idea_id: id, retirar: true }, MKT).retirada, true);
  assert.equal(todo(db, ANA).ideas.length, 0);
});

test('publicaciones: solo Marketing las ve y solo quien administra las cambia', () => {
  const db = db_();
  const d = { empresa_id: 'gde', titulo: 'Reel', redes: ['instagram', 'tiktok', 'inventada'], formato: 'REEL', estado: 'IDEA' };
  assert.equal(E.guardarPublicacion(db, d, ANA)._forbidden, true);
  assert.equal(E.guardarPublicacion(db, d, MIRA)._forbidden, true);
  assert.equal(E.guardarPublicacion(db, Object.assign({}, d, { redes: [] }), MKT)._validationError, true);
  assert.equal(E.guardarPublicacion(db, Object.assign({}, d, { estado: 'PROGRAMADA' }), MKT)._validationError, true, 'programada exige fecha');
  const id = E.guardarPublicacion(db, d, MKT).publicacion_id;
  assert.equal(todo(db, ANA).publicaciones, undefined);
  assert.deepEqual(todo(db, MIRA).publicaciones[0].redes, ['instagram', 'tiktok']);
  assert.equal(E.moverPublicacion(db, { publicacion_id: id, estado: 'PUBLICADA' }, MKT)._validationError, true);
  E.guardarPublicacion(db, Object.assign({}, d, { publicacion_id: id, fecha: '2027-01-05', hora: '10:30' }), MKT);
  E.moverPublicacion(db, { publicacion_id: id, estado: 'PROGRAMADA' }, MKT);
  assert.deepEqual([todo(db, MKT).publicaciones[0].estado, todo(db, MKT).publicaciones[0].hora], ['PROGRAMADA', '10:30']);
  E.moverPublicacion(db, { publicacion_id: id, retirar: true }, MKT);
  assert.equal(todo(db, MKT).publicaciones.length, 0);
});

test('contactos: datos personales solo para quien corresponde, sin RUT y sin repetir', () => {
  const db = db_();
  agregarFila_(db, 'CAT_EMPRESAS', { empresa_id: 'HOMEPYMES', nombre: 'HomePymes', activo: true });
  agregarFila_(db, 'DIRECTORIO_PERSONAS', { persona_id: 'p1', nombre: 'Eva Paz', rut: '11.111.111-1', emails: '["eva@x.cl"]', cargo_principal: 'Diseño', empresa_id: 'HOMEPYMES', activa: true });
  agregarFila_(db, 'DIRECTORIO_PERSONAS', { persona_id: 'p2', nombre: 'Se Fue', emails: '["fue@x.cl"]', empresa_id: 'HOMEPYMES', activa: false });
  assert.equal(todo(db, ANA).contactos, undefined);
  assert.ok(todo(db, JEFE).contactos && todo(db, MIRA).contactos);
  assert.ok(!JSON.stringify(todo(db, ADM)).includes('11.111.111'), 'el RUT no viaja');
  assert.deepEqual(todo(db, ADM).contactos.map((c) => [c.nombre, c.empresa_id, c.sigso]), [['Eva Paz', 'homepymes', true]]);
  const lote = { contactos: [{ empresa_id: 'homepymes', nombre: 'Eva Paz', cargo: 'Diseñadora', correo: 'EVA@x.cl', telefono: '+56 9 1111 1111', credencial: true }, { empresa_id: 'nada', nombre: 'X' }] };
  assert.equal(E.importarContactos(db, lote, JEFE)._forbidden, true);
  const r = E.importarContactos(db, lote, ADM);
  assert.deepEqual([r.nuevos, r.con_error], [1, 1]);
  assert.deepEqual([E.importarContactos(db, lote, ADM).nuevos, todo(db, ADM).contactos.length], [0, 1], 'mismo correo: sale una vez');
  const id = todo(db, ADM).contactos[0].id;
  assert.equal(E.guardarContacto(db, { empresa_id: 'gde', nombre: 'Y', correo: 'malo' }, ADM)._validationError, true);
  E.guardarContacto(db, { contacto_id: id, retirar: true }, ADM);
  assert.equal(E.importarContactos(db, lote, ADM).nuevos, 0, 'lo quitado no revive');
});

test('presentación de la empresa: hay una de partida, se edita por partes y se limpia', () => {
  const db = db_();
  const ver = () => C.getCentro(db, {}, ANA).empresas.find((e) => e.empresa_id === 'gde');
  assert.equal(ver().pres.mascotas[0], 'gestyn');
  const base = { empresa_id: 'gde', nombre: 'GDE', redes: [], ramas: ['Agrícola'] };
  C.guardarEmpresa(db, Object.assign({ presentacion: { frase: 'Otra frase', colores: '#ABCDEF rojo', catalogo: { estado: 'LISTO', url: 'javascript:x' }, puntos: 'Uno\n\nDos' } }, base), ADM);
  const p = ver().pres;
  assert.deepEqual([p.frase, p.colores, p.catalogo.url, p.puntos], ['Otra frase', ['#abcdef'], '', ['Uno', 'Dos']]);
  assert.ok(p.que_hace.length > 20, 'lo que no se mandó se conserva');
  C.guardarEmpresa(db, base, ADM);
  assert.equal(ver().pres.frase, 'Otra frase');
});

test('las acciones quedan publicadas y ninguna sirve sin sesión', () => {
  const db = db_();
  ['getEspacios', 'comentarMaterial', 'responderComentario', 'guardarIdea', 'votarIdea', 'responderIdea', 'guardarPublicacion', 'moverPublicacion', 'guardarContacto', 'importarContactos', 'guardarPermiso']
    .forEach((a) => assert.equal(ACCIONES[a + 'Biblioteca'](db, {}, null)._forbidden, true, a));
});
