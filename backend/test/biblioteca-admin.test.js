'use strict';

// Administrar la Biblioteca: varios a la vez, papelera, información de apartados, mascotas, personas y guardados.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { ACCIONES } = require('../server/router');

const ctx = (email, rol) => ({ email, emails: [email], nombre: email, rol: rol || 'DEV' });
const ADM = ctx('admin@x.cl', 'ADM'), ANA = ctx('ana@x.cl');
const drive = (x) => 'https://drive.google.com/file/d/' + ('A'.repeat(20) + x) + '/view';
const a = (n, db, d, c) => ACCIONES[n + 'Biblioteca'](db, d, c || ADM);
const centro = (db, c) => a('getCentro', db, {}, c);
const gente = (db) => a('getEspacios', db, {}).contactos;

function db_() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).filter((h) => /^(BIBLIOTECA_|CI_MIEMBROS|PLAT_EQUIPO|SGC_|DIRECTORIO_PERSONAS|CAT_EMPRESAS|CUENTAS_PORTAL)/.test(h)).forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CAT_EMPRESAS', { empresa_id: 'HOMEPYMES', nombre: 'HomePymes', activo: true });
  agregarFila_(db, 'DIRECTORIO_PERSONAS', { persona_id: 'p1', nombre: 'Eva Paz', emails: '["eva@x.cl"]', cargo_principal: 'Diseño', empresa_id: 'HOMEPYMES', activa: true });
  return db;
}
const pieza = (db, x, o) => a('guardarPieza', db, Object.assign({ empresa_id: 'gi', seccion: 'flyers', grupo: 'Impresos', titulo: 'P' + x, link: drive(x) }, o)).pieza_id;

test('solo quien administra; sin sesión, nada', () => {
  const db = db_();
  for (const n of ['cambiarPiezas', 'retirarEmpresa', 'guardarApartado', 'guardarMascota', 'getPapelera', 'restaurar', 'eliminar']) {
    assert.equal(a(n, db, {}, ANA)._forbidden, true, n); assert.equal(ACCIONES[n + 'Biblioteca'](db, {}, null)._forbidden, true, n);
  }
  assert.equal(ACCIONES.marcarGuardadoBiblioteca(db, {}, null)._forbidden, true);
});

test('varios a la vez: mover, cambiar quién lo ve, poner primero y quitar', () => {
  const db = db_(), x = pieza(db, '1', { rama: 'agricola' }), y = pieza(db, '2'), z = pieza(db, '3');
  assert.equal(a('cambiarPiezas', db, { ids: [x, 'nada'], cambios: { seccion: 'logos' } })._validationError, true, 'o todos o ninguno');
  assert.equal(a('cambiarPiezas', db, { ids: [x], cambios: {} })._validationError, true);
  assert.equal(a('cambiarPiezas', db, { ids: [x], cambios: { seccion: 'inventada' } })._validationError, true);
  assert.equal(a('cambiarPiezas', db, { ids: [z], primero: true }).cambiadas, 1);
  assert.equal(centro(db).piezas[0].id, z);
  assert.equal(a('cambiarPiezas', db, { ids: [x, y], cambios: { empresa_id: 'homeprevise', grupo: 'Nuevos', acceso: 'admin' } }).cambiadas, 2);
  const p = centro(db).piezas.find((q) => q.id === x);
  assert.deepEqual([p.e, p.g, p.r, p.a], ['homeprevise', 'Nuevos', undefined, 'admin'], 'la versión que no existe allá se limpia');
  assert.equal(centro(db, ANA).piezas.length, 1);
  a('cambiarPiezas', db, { ids: [x, y], retirar: true });
  assert.equal(centro(db).piezas.length, 1);
});

test('papelera: se recupera o se borra para siempre, sin repetir links', () => {
  const db = db_(), x = pieza(db, '1');
  assert.equal(a('eliminar', db, { tipo: 'pieza', id: x })._validationError, true, 'lo que está en uso no se borra directo');
  a('retirarPieza', db, { pieza_id: x });
  const y = pieza(db, '1', { titulo: 'Repetida' });
  assert.equal(a('restaurar', db, { tipo: 'pieza', id: x })._validationError, true);
  a('retirarPieza', db, { pieza_id: y });
  assert.equal(a('getPapelera', db, {}).items.length, 2);
  assert.equal(a('restaurar', db, { tipo: 'pieza', id: x }).restaurado, true);
  assert.equal(a('eliminar', db, { tipo: 'pieza', id: y }).eliminado, true);
  assert.deepEqual([centro(db).piezas.length, a('getPapelera', db, {}).items.length, leerFilas_(db, 'BIBLIOTECA_PIEZAS', []).length], [1, 0, 1]);
  assert.equal(a('restaurar', db, { tipo: 'constructor', id: 'x' })._validationError, true);
});

test('personas del directorio de SIGSO: se editan, se ocultan y se recuperan', () => {
  const db = db_(), id = gente(db)[0].id;
  assert.equal(id, 'sigso:p1');
  a('guardarContacto', db, { contacto_id: id, empresa_id: 'homepymes', nombre: 'Eva Paz Soto', cargo: 'Jefa', correo: 'nuevo@x.cl', foto: drive('7'), credencial_link: drive('8') });
  let g = gente(db);
  assert.deepEqual([g.length, g[0].nombre, g[0].cargo, g[0].sigso, g[0].credencial], [1, 'Eva Paz Soto', 'Jefa', true, true]);
  assert.match(g[0].foto, /^https:\/\/lh3\.googleusercontent\.com\/d\/A{20}7=/);
  assert.equal(a('guardarContacto', db, { contacto_id: g[0].id, empresa_id: 'homepymes', nombre: 'Eva', foto: 'https://otro.cl/x.png' })._validationError, true);
  a('guardarContacto', db, { contacto_id: g[0].id, retirar: true });
  assert.equal(gente(db).length, 0, 'no reaparece desde el directorio');
  const t = a('getPapelera', db, {}).items[0];
  assert.equal(t.fija, true); assert.equal(a('eliminar', db, { tipo: 'contacto', id: t.id })._validationError, true);
  a('restaurar', db, { tipo: 'contacto', id: t.id });
  assert.equal(gente(db)[0].nombre, 'Eva Paz Soto');
  assert.equal(leerFilas_(db, 'DIRECTORIO_PERSONAS', [])[0].nombre, 'Eva Paz', 'el directorio no se toca');
});

test('quitar una persona agregada a mano tampoco la deja reaparecer', () => {
  const db = db_();
  const id = a('guardarContacto', db, { empresa_id: 'gde', nombre: 'Eva P.', correo: 'EVA@x.cl' }).contacto_id;
  assert.equal(gente(db).length, 1);
  a('guardarContacto', db, { contacto_id: id, retirar: true });
  assert.equal(gente(db).length, 0);
});

test('información de cada apartado: de partida, por empresa, y renombrar un grupo', () => {
  const db = db_(); pieza(db, '1'); pieza(db, '2', { acceso: 'admin', grupo: 'Reservado' });
  assert.ok(centro(db, ANA).info['sec:flyers'].cuando);
  assert.equal(a('guardarApartado', db, { apartado_id: 'gru:gi:flyers:Mal Id' })._validationError, true);
  const r = a('guardarApartado', db, { apartado_id: 'gru:gi:flyers:impresos', nombre: 'Para imprenta', cuando: 'Antes de una feria' });
  assert.deepEqual([r.apartado_id, r.renombradas], ['gru:gi:flyers:para-imprenta', 1]);
  a('guardarApartado', db, { apartado_id: 'gru:gi:flyers:reservado', cuidado: 'Secreto' });
  assert.equal(centro(db, ANA).info['gru:gi:flyers:para-imprenta'].cuando, 'Antes de una feria');
  assert.ok(!JSON.stringify(centro(db, ANA)).includes('Secreto'), 'lo de un grupo que no ve, no viaja');
  a('guardarApartado', db, { apartado_id: 'gru:gi:flyers:para-imprenta' });
  assert.equal(centro(db).info['gru:gi:flyers:para-imprenta'], undefined);
});

test('empresas: color, logo de Drive y quitar solo si está vacía', () => {
  const db = db_(), ver = () => centro(db).empresas.find((e) => e.empresa_id === 'procae');
  a('guardarEmpresa', db, { empresa_id: 'procae', nombre: 'Procae', color: '#AA1122', logo: drive('5') });
  assert.equal(ver().color, '#aa1122'); assert.match(ver().logo, /^https:\/\/lh3/);
  assert.equal(a('guardarEmpresa', db, { empresa_id: 'procae', nombre: 'Procae', logo: 'https://otro.cl/a.png' })._validationError, true);
  const x = pieza(db, '1', { empresa_id: 'procae' });
  assert.equal(a('retirarEmpresa', db, { empresa_id: 'procae' })._validationError, true);
  assert.equal(a('retirarEmpresa', db, { empresa_id: 'gde' })._validationError, true, 'tiene videos oficiales');
  a('retirarPieza', db, { pieza_id: x });
  assert.equal(a('retirarEmpresa', db, { empresa_id: 'procae' }).retirada, true); assert.equal(ver(), undefined);
  assert.equal(a('restaurar', db, { tipo: 'pieza', id: x })._validationError, true, 'primero su empresa');
  assert.equal(a('eliminar', db, { tipo: 'empresa', id: 'procae' })._validationError, true);
  a('restaurar', db, { tipo: 'empresa', id: 'procae' }); assert.equal(ver().color, '#aa1122');
});

test('mascotas: se editan, se agregan y se pueden elegir en una empresa', () => {
  const db = db_();
  assert.equal(a('guardarMascota', db, { nombre: 'Vico', imagen: drive('1') })._validationError, true);
  assert.equal(a('guardarMascota', db, { nombre: 'Folio', imagen: 'javascript:x' })._validationError, true);
  const id = a('guardarMascota', db, { nombre: 'Folio', imagen: drive('1'), empresas: ['rld', 'nada'], instagram: 'https://www.instagram.com/x' }).mascota_id;
  assert.deepEqual(centro(db).mascotas.find((m) => m.id === id).empresas, ['rld']);
  a('guardarEmpresa', db, { empresa_id: 'rld', nombre: 'RLD', presentacion: { mascotas: [id] } });
  assert.deepEqual(centro(db).empresas.find((e) => e.empresa_id === 'rld').pres.mascotas, [id]);
  a('guardarMascota', db, { mascota_id: id, retirar: true });
  assert.deepEqual([centro(db).mascotas.length, centro(db).empresas.find((e) => e.empresa_id === 'rld').pres.mascotas.length], [16, 0]);
  a('guardarMascota', db, { mascota_id: 'vico', nombre: 'Vico', imagen: 'assets/podcast/vico-saludo.webp', que: 'Otro' });
  assert.equal(centro(db).mascotas[0].que, 'Otro');
  // Cada empresa (menos las que comparten) tiene mascota, y cada imagen existe en el sitio.
  const fs = require('fs'), path = require('path'), c = centro(db_());
  c.mascotas.forEach((m) => { assert.ok(fs.existsSync(path.join(__dirname, '../../frontend', m.imagen)), m.imagen); m.empresas.forEach((e) => assert.ok(c.empresas.some((x) => x.empresa_id === e), e)); });
  c.empresas.forEach((e) => assert.ok(e.pres.mascotas.length, e.empresa_id));
});

test('nombre y descripción desde la lista, y lo más usado', () => {
  const db = db_(), x = pieza(db, '1'), y = pieza(db, '2', { acceso: 'admin' });
  assert.equal(a('cambiarPiezas', db, { ids: [x, y], cambios: { titulo: 'Igual' } })._validationError, true);
  assert.equal(a('cambiarPiezas', db, { ids: [x], cambios: { titulo: ' ' } })._validationError, true);
  a('cambiarPiezas', db, { ids: [x], cambios: { titulo: 'Pendón', detalle: 'Para ferias' } });
  a('registrarUso', db, { pieza_id: x }, ANA); a('registrarUso', db, { pieza_id: x }, ANA);
  assert.equal(a('registrarUso', db, { pieza_id: x }).contado, false, 'quien administra no suma');
  assert.equal(a('registrarUso', db, { pieza_id: y }, ANA)._validationError, true);
  const p = centro(db, ANA).piezas[0];
  assert.deepEqual([p.t, p.d, p.u, p.i], ['Pendón', 'Para ferias', 2, undefined]);
  assert.equal(centro(db).piezas.find((q) => q.id === y).i, 1);
  a('cambiarPiezas', db, { ids: [x], cambios: { detalle: '' } });
  assert.equal(centro(db).piezas.find((q) => q.id === x).d, undefined);
  assert.equal(ACCIONES.registrarUsoBiblioteca(db, { pieza_id: x }, null)._forbidden, true);
});

test('episodios del podcast: solo lo publicado y sin datos internos', () => {
  const db = db_(); sembrarTabla_(db, 'PODCAST_CAPITULOS', COLUMNAS.PODCAST_CAPITULOS, []);
  const cap = (n, o) => agregarFila_(db, 'PODCAST_CAPITULOS', Object.assign({ capitulo_id: 'c' + n, numero: n, titulo: 'T' + n, invitado: 'I' + n, youtube_id: 'abcdefghij' + n, fecha_publicacion: '2026-11-0' + n, minuta_id: 'secreta', activa: true }, o));
  cap(2); cap(1); cap(3, { fecha_publicacion: '2099-01-01' }); cap(4, { youtube_id: '' });
  const e = centro(db, ANA).episodios;
  assert.deepEqual(e.map((x) => x.n), [1, 2]); assert.ok(!JSON.stringify(e).includes('secreta'));
});

test('guardados: cada persona los suyos, y solo de lo que puede ver', () => {
  const db = db_(), x = pieza(db, '1'), y = pieza(db, '2', { acceso: 'admin' });
  assert.equal(a('marcarGuardado', db, { pieza_id: x }, ANA).guardado, true);
  assert.equal(a('marcarGuardado', db, { pieza_id: y }, ANA)._validationError, true);
  assert.deepEqual([centro(db, ANA).guardados, centro(db).guardados], [[x], []]);
  assert.equal(a('marcarGuardado', db, { pieza_id: x }, ANA).guardado, false);
});
