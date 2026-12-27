'use strict';

// Centro multimedia de la Biblioteca: material por empresa, quién lo ve, carga masiva y redes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/bibliotecaCentro');
const { ACCIONES } = require('../server/router');

const ctx = (email, rol) => ({ email, emails: [email], nombre: email, rol: rol || 'DEV' });
const ADM = ctx('admin@x.cl', 'ADM'), MKT = ctx('mkt@x.cl'), MIRA = ctx('mira@x.cl'), PLAT = ctx('plat@x.cl'), JEFE = ctx('jefe@x.cl', 'JEFATURA'), OTRA = ctx('otra@x.cl');
const drive = (x) => 'https://drive.google.com/file/d/' + ('A'.repeat(20) + x) + '/view';
const carpeta = (x) => 'https://drive.google.com/drive/folders/' + ('B'.repeat(20) + x);

function db_() {
  const db = abrirDb_();
  ['BIBLIOTECA_PIEZAS', 'BIBLIOTECA_EMPRESAS', 'CI_MIEMBROS', 'PLAT_EQUIPO', 'SGC_ROLES', 'SGC_PERSONAS'].forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm1', depto: 'MARKETING', usuario_email: 'mkt@x.cl', rol: 'REGISTRA', activa: true });
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm2', depto: 'MARKETING', usuario_email: 'mira@x.cl', rol: 'VE', activa: true });
  agregarFila_(db, 'PLAT_EQUIPO', { equipo_id: 'e1', usuario_email: 'plat@x.cl', activo: true });
  return db;
}
const LOTE = [
  { clave: 'k1', empresa_id: 'gde', seccion: 'flyers', titulo: 'Pendón', link: carpeta('1'), cantidad: 2, miniatura: 'M'.repeat(25) },
  { clave: 'k2', empresa_id: 'gde', seccion: 'publicaciones', titulo: 'Carrusel', link: carpeta('2') },
  { clave: 'k3', empresa_id: 'gi', rama: 'agricola', seccion: 'presentaciones', titulo: 'Agrícola', link: drive('3'), acceso: 'ventas' },
  { clave: 'k4', empresa_id: 'gi', seccion: 'capacitacion', titulo: 'Grabación', link: drive('4'), acceso: 'equipo', privado: true },
  { clave: 'k5', empresa_id: 'interno', seccion: 'capacitacion', titulo: 'Finanzas', link: drive('5'), acceso: 'admin' },
  { clave: 'k6', empresa_id: 'vdc', seccion: 'videos', titulo: 'No va', link: drive('6'), estado: 'NO_PUBLICAR' }
];
const ve = (db, c) => C.getCentro(db, {}, c).piezas.map((p) => p.t).sort();

test('cada cuenta recibe solo lo suyo: lo restringido no sale del servidor', () => {
  const db = db_();
  assert.equal(C.importarPiezas(db, { piezas: LOTE }, ADM).nuevas, 6);
  assert.deepEqual(ve(db, OTRA), ['Pendón']);
  assert.deepEqual(ve(db, JEFE), ['Agrícola', 'Pendón']);
  assert.deepEqual(ve(db, PLAT), ['Grabación', 'Pendón']);
  assert.deepEqual(ve(db, MIRA), ['Agrícola', 'Carrusel', 'Grabación', 'No va', 'Pendón'], 'Marketing sin administrar: todo menos lo de administración');
  assert.equal(ve(db, ADM).length, 6);
  assert.equal(ve(db, MKT).length, 6, 'Marketing que registra administra la Biblioteca');
  const texto = JSON.stringify(C.getCentro(db, {}, OTRA));
  ['3', '4', '5', '6'].forEach((x) => assert.ok(!texto.includes(drive(x)), 'el link ' + x + ' no viaja'));
  assert.equal(C.getCentro(db, {}, null)._forbidden, true);
  assert.equal(ACCIONES.getCentroBiblioteca(db, {}, OTRA).piezas.length, 1);
  assert.equal(C.getCentro(db, {}, OTRA).piezas[0].a, undefined, 'quién lo ve es dato de administración');
});

test('solo quien administra cambia el material', () => {
  const db = db_();
  const p = { empresa_id: 'gde', seccion: 'flyers', titulo: 'X', link: drive('9') };
  for (const f of ['guardarPieza', 'retirarPieza', 'importarPiezas', 'guardarEmpresa']) assert.equal(C[f](db, p, OTRA)._forbidden, true, f);
  assert.equal(C.guardarPieza(db, p, MIRA)._forbidden, true);
  const id = C.guardarPieza(db, p, MKT).pieza_id;
  assert.ok(id);
  const v = C.getCentro(db, {}, OTRA).piezas[0];
  assert.equal(v.m, 'A'.repeat(20) + '9', 'la miniatura sale del link');
  assert.equal(C.guardarPieza(db, p, MKT)._validationError, true, 'un link no se carga dos veces');
  assert.equal(C.guardarPieza(db, Object.assign({}, p, { link: 'javascript:alert(1)' }), MKT)._validationError, true);
  assert.equal(C.guardarPieza(db, Object.assign({}, p, { link: drive('8'), rama: 'nada' }), MKT)._validationError, true);
  C.guardarPieza(db, { pieza_id: id, empresa_id: 'gde', seccion: 'flyers', titulo: 'Y', link: drive('9'), acceso: 'admin' }, MKT);
  assert.deepEqual(ve(db, OTRA), []);
  assert.equal(C.getCentro(db, {}, ADM).piezas[0].a, 'admin');
  assert.equal(C.retirarPieza(db, { pieza_id: id }, MKT).retirada, true);
  assert.equal(ve(db, ADM).length, 0);
});

test('volver a cargar no duplica, respeta lo editado a mano y no revive lo retirado', () => {
  const db = db_();
  C.importarPiezas(db, { piezas: LOTE }, ADM);
  const de = (t) => C.getCentro(db, {}, ADM).piezas.find((p) => p.t === t);
  assert.equal(C.importarPiezas(db, { piezas: LOTE }, ADM).iguales, 6);
  C.guardarPieza(db, { pieza_id: de('Pendón').id, empresa_id: 'gde', seccion: 'flyers', titulo: 'Pendón final', link: carpeta('1') }, ADM);
  assert.equal(de('Pendón final').n, 2, 'editar no pierde la cantidad');
  assert.equal(de('Pendón final').m, 'M'.repeat(25), 'ni la miniatura');
  C.retirarPieza(db, { pieza_id: de('No va').id }, ADM);
  const r = C.importarPiezas(db, { piezas: LOTE.map((p) => (p.clave === 'k2' ? Object.assign({}, p, { titulo: 'Carrusel 2' }) : p)).concat([{ clave: 'k7', empresa_id: 'nada', seccion: 'flyers', titulo: 'Z', link: drive('7') }]) }, ADM);
  assert.deepEqual([r.nuevas, r.actualizadas, r.respetadas, r.iguales, r.con_error], [0, 1, 2, 3, 1]);
  assert.equal(leerFilas_(db, 'BIBLIOTECA_PIEZAS', COLUMNAS.BIBLIOTECA_PIEZAS).length, 6);
  assert.ok(de('Pendón final') && de('Carrusel 2') && !de('No va'));
});

test('empresas: redes con su estado, versiones que no dejan material suelto y empresas nuevas', () => {
  const db = db_();
  C.importarPiezas(db, { piezas: LOTE }, ADM);
  const gi = () => C.getCentro(db, {}, OTRA).empresas.find((e) => e.empresa_id === 'gi');
  assert.equal(gi().redes.find((r) => r.red === 'facebook').estado, 'no_tiene');
  assert.equal(C.guardarEmpresa(db, { empresa_id: 'gi', nombre: 'Gestión Integral', ramas: 'Constructoras (original)' }, ADM)._validationError, true, 'la agrícola tiene material');
  assert.equal(C.guardarEmpresa(db, { empresa_id: 'gi', nombre: 'GI', redes: [{ red: 'web', estado: 'activo', url: 'http://x.cl' }], ramas: 'Agrícola' }, ADM)._validationError, true);
  C.guardarEmpresa(db, { empresa_id: 'gi', nombre: 'Gestión Integral', ramas: 'Agrícola\nMinería', redes: [{ red: 'web', estado: 'activo', url: 'https://rldintegral.cl/' }, { red: 'facebook', estado: 'no_tiene', url: 'https://x.cl' }] }, ADM);
  assert.deepEqual(gi().ramas.map((r) => r.id), ['agricola', 'mineria']);
  assert.equal(gi().redes[1].url, '');
  assert.ok(gi().logo, 'conserva el logo');
  assert.equal(C.guardarEmpresa(db, { nombre: 'Empresa Ñandú' }, ADM).empresa_id, 'empresa-nandu');
  assert.equal(C.guardarEmpresa(db, { nombre: 'GDE' }, ADM)._validationError, true);
  assert.ok(C.getCentro(db, {}, OTRA).empresas.some((e) => e.nombre === 'Empresa Ñandú'));
});
