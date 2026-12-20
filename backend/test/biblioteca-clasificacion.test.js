'use strict';

// Fase 1 (20-12-2026): las tres preguntas de cada video (marca, para qué sirve y para quién),
// la pantalla de Clasificación y los videos de redes solo para Marketing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const B = require('../logica/biblioteca');
const K = require('../logica/bibliotecaClasificacion');
const { ACCIONES } = require('../server/router');

const TABLAS = ['BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_ENVIOS', 'BIBLIOTECA_VERSIONES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], nombre: 'Admin', rol: 'ADM' };
const MKT = { email: 'mkt@homepymes.cl', emails: ['mkt@homepymes.cl'], nombre: 'Marketing', rol: 'DEV' };
const MKT2 = { email: 'mkt2@homepymes.cl', emails: ['mkt2@homepymes.cl'], nombre: 'Diseño', rol: 'DEV' };
const PER = { email: 'persona@homepymes.cl', emails: ['persona@homepymes.cl'], nombre: 'Persona', rol: 'DEV' };

// Filas como las del catálogo real (20-12).
const FILAS = [
  ['GDE-03', 'GDE', 'comercial', '', 'Mandante agrícola', '16:9 + WhatsApp', 'GDE Agrícola - video mandantes'],
  ['GDE-07', 'GDE', 'comercial', 'Reels por rubro', 'Mandante de construcción', '9:16', 'Reel construcción'],
  ['GDE-12', 'GDE', 'comercial', 'Reels por rubro', 'Jefaturas de RR.HH. o Prevención', '9:16', 'Reel RR.HH. y Prevención'],
  ['GDE-14', 'GDE', 'comercial', '', 'Gerencia de contratista', '16:9', 'Presentación para contratistas (v2)'],
  ['GDE-R1', 'GDE', 'soporte', 'Reels de capacitación', 'Usuarios clientes', '9:16', 'Reclutamiento'],
  ['GDE-S01', 'GDE', 'redes', 'Reels para redes (solo Marketing)', 'Público en redes (trato de tú)', '9:16', 'Todavía firmas en papel'],
  ['RLD-03', 'RLD', 'comercial', 'Exclusivo PRECON', 'Solo PRECON', '16:9', 'Gestión Integral PRECON (tomas de obra)'],
  ['RLD-06', 'RLD', 'capacitacion', 'Tutoriales', 'Supervisor de obra', '16:9', 'Tutorial 01 - Charlas de seguridad (supervisor)'],
  ['RLD-12', 'RLD', 'comercial', 'Sector municipal', 'Municipalidades', '16:9', 'Municipio Gestión Documental'],
  ['RLD-PV01', 'RLD', 'soporte', 'Cápsulas prevencionista', 'Prevencionista del cliente', '16:9', 'Cómo ingreso a la plataforma'],
  ['HP-05', 'HomePymes Digital', 'comercial', '', '¿?', '', 'Videos HOMEPYMES DIGITAL 1 a 4'],
  ['COM-01', 'Vida de Contratistas', 'redes', '', 'Público en redes', '', 'Capítulo 04 completo'],
  ['INT-01', 'Interno', 'interno', '', 'Equipo GDE', '16:9', 'CRM comercial 2.0'],
  ['INT-07', 'Interno', 'interno', 'Procesos internos RLD', 'Equipo de Operaciones RLD', '16:9', 'Proceso interno 01 - Crear una obra']
];

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm1', depto: 'MARKETING', usuario_email: MKT.email, rol: 'REGISTRA', activa: true });
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm2', depto: 'MARKETING', usuario_email: MKT2.email, rol: 'MIEMBRO', activa: true });
  FILAS.forEach(([codigo, empresa, tipo, grupo, publico, formato, titulo], i) => agregarFila_(db, 'BIBLIOTECA_MATERIAL', {
    material_id: 'm-' + codigo, codigo, empresa, tipo, grupo, publico, formato, titulo, estado: empresa === 'Interno' ? 'INTERNO' : 'VIGENTE', link: 'https://drive.google.com/file/d/X' + i + '/view', activa: true }));
  return db;
}
const de_ = (lista, codigo) => lista.find((m) => m.codigo === codigo);

test('las acciones están en el router', () => {
  ['getClasificacionBiblioteca', 'guardarClasificacionBiblioteca'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});

test('propone las tres preguntas a partir de lo que ya tenía cada video', () => {
  const lista = B.getBiblioteca(db_(), {}, ADM).materiales;
  const c = (cod) => { const m = de_(lista, cod); return [m.marca, m.uso, m.para_quien, m.rubro]; };
  assert.deepEqual(c('GDE-03'), ['gde', 'vender', 'mandante', 'agricola']);
  assert.deepEqual(c('GDE-07'), ['gde', 'vender', 'mandante', 'construccion']);
  assert.deepEqual(c('GDE-12'), ['gde', 'vender', 'prevencion', '']);
  assert.deepEqual(c('GDE-14'), ['gde', 'vender', 'contratista', '']);
  assert.deepEqual(c('GDE-R1'), ['gde', 'duda', 'usuario', '']);
  assert.deepEqual(c('GDE-S01'), ['gde', 'redes', 'redes', '']);
  assert.deepEqual(c('RLD-03'), ['gi', 'vender', 'mandante', 'construccion']);
  assert.deepEqual(c('RLD-06'), ['gi', 'capacitar', 'supervisor', '']);
  assert.deepEqual(c('RLD-12'), ['gi', 'vender', 'mandante', 'municipal']);
  assert.deepEqual(c('RLD-PV01'), ['gi', 'duda', 'prevencion', '']);
  assert.deepEqual(c('HP-05'), ['hp', 'vender', '', '']);
  assert.deepEqual(c('COM-01'), ['vdc', 'redes', 'redes', '']);
  // «Interno» deja de ser una marca: toma la de su contenido.
  assert.deepEqual(c('INT-01'), ['gde', 'interno', 'equipo', '']);
  assert.deepEqual(c('INT-07'), ['gi', 'interno', 'equipo', '']);
  assert.equal(de_(lista, 'GDE-03').marca_nombre, 'GDE');
  assert.equal(de_(lista, 'RLD-06').para_quien_nombre, 'Supervisor de terreno');
  assert.equal(de_(lista, 'GDE-07').vertical, true);
  assert.equal(de_(lista, 'GDE-03').vertical, false);
  // Ordenados por marca, en el orden de la lista cerrada.
  assert.deepEqual([...new Set(lista.map((m) => m.marca))], ['gde', 'gi', 'hp', 'vdc']);
});

test('redes sociales: solo Marketing (y quien administra), salvo que se dé acceso a alguien', () => {
  const db = db_();
  const ve = (ctx) => B.getBiblioteca(db, {}, ctx).materiales.map((m) => m.codigo);
  assert.equal(ve(PER).includes('GDE-S01'), false);
  assert.equal(ve(PER).includes('COM-01'), false);
  assert.equal(ve(PER).includes('GDE-03'), true);
  assert.equal(ve(MKT2).includes('GDE-S01'), true);
  assert.equal(ve(ADM).includes('COM-01'), true);
  // Dar acceso a una persona en «¿Quién ve qué?»: la ve ella y Marketing la sigue viendo.
  assert.equal(B.guardarAcceso(db, { persona: PER.email, dar: ['m-GDE-S01'] }, ADM).cambios, 1);
  assert.equal(ve(PER).includes('GDE-S01'), true);
  assert.equal(ve(MKT2).includes('GDE-S01'), true);
  // Una decisión por video manda sobre la regla de redes.
  assert.equal(B.guardarAcceso(db, { material_ids: ['m-COM-01'], modo: 'todos' }, ADM).cambios, 1);
  assert.equal(ve(PER).includes('COM-01'), true);
});

test('Clasificación: solo quien administra; guarda listas cerradas y queda revisada', () => {
  const db = db_();
  assert.equal(K.getClasificacion(db, {}, PER)._forbidden, true);
  assert.equal(K.guardarClasificacion(db, { items: [{ material_id: 'm-HP-05', marca: 'hp', uso: 'vender', para_quien: 'mandante' }] }, PER)._forbidden, true);
  const c = K.getClasificacion(db, {}, ADM);
  assert.equal(c.total, FILAS.length);
  assert.equal(c.revisadas, 0);
  assert.equal(c.sin_para_quien, 1);
  assert.deepEqual(c.listas.marcas.map((m) => m[0]), ['gde', 'gi', 'hp', 'ayb', 'vdc']);
  // Valores fuera de la lista: no se guarda nada.
  assert.equal(K.guardarClasificacion(db, { items: [{ material_id: 'm-HP-05', marca: 'Interno', uso: 'vender' }] }, ADM)._validationError, true);
  assert.equal(K.guardarClasificacion(db, { items: [{ material_id: 'm-HP-05', marca: 'hp', uso: 'vender', para_quien: 'cualquiera' }] }, ADM)._validationError, true);
  assert.equal(K.guardarClasificacion(db, { items: [] }, ADM)._validationError, true);
  const r = K.guardarClasificacion(db, { items: [
    { material_id: 'm-HP-05', marca: 'hp', uso: 'vender', para_quien: 'mandante', rubro: '' },
    { material_id: 'm-GDE-14', marca: 'gde', uso: 'vender', para_quien: 'mandante', rubro: 'construccion' }
  ] }, ADM);
  assert.equal(r.guardados, 2);
  const c2 = K.getClasificacion(db, {}, ADM);
  assert.equal(c2.revisadas, 2);
  assert.equal(c2.sin_para_quien, 0);
  const g = c2.filas.find((f) => f.codigo === 'GDE-14');
  assert.deepEqual([g.para_quien, g.rubro, g.revisada, g.cambia], ['mandante', 'construccion', true, true]);
  // Un rubro vacío guardado queda vacío aunque la propuesta diga otra cosa.
  assert.equal(K.guardarClasificacion(db, { items: [{ material_id: 'm-GDE-03', marca: 'gde', uso: 'vender', para_quien: 'mandante', rubro: '' }] }, ADM).guardados, 1);
  assert.equal(de_(B.getBiblioteca(db, {}, ADM).materiales, 'GDE-03').rubro, '');
  // Editar la ficha en el catálogo no borra la clasificación.
  B.guardarMaterial(db, { material_id: 'm-GDE-14', codigo: 'GDE-14', titulo: 'Presentación para contratistas (v3)', empresa: 'GDE' }, ADM);
  assert.equal(de_(B.getBiblioteca(db, {}, ADM).materiales, 'GDE-14').para_quien, 'mandante');
});

// Fase 3 (20-12-2026): el formulario de subida trae las tres preguntas.
test('fase 3: subir un video con las tres preguntas lo deja clasificado y deriva empresa y tipo', () => {
  const { abrirDb_, sembrarTabla_, leerFilas_ } = require('../db/sqliteRepo');
  const { COLUMNAS } = require('../db/schema');
  const B = require('../logica/biblioteca');
  const db = abrirDb_();
  ['BIBLIOTECA_MATERIAL', 'BIBLIOTECA_REVISORES', 'BIBLIOTECA_REVISIONES', 'CI_MIEMBROS', 'CUENTAS_PORTAL'].forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  const ADM = { email: 'admin@demo.cl', emails: ['admin@demo.cl'], rol: 'ADM' };
  const r = B.guardarMaterial(db, { codigo: 'RLD-50', titulo: 'Charla AST', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA50/view', marca: 'gi', uso: 'capacitar', para_quien: 'supervisor' }, ADM);
  assert.equal(r.creado, true);
  const m = leerFilas_(db, 'BIBLIOTECA_MATERIAL', COLUMNAS.BIBLIOTECA_MATERIAL).find((x) => x.codigo === 'RLD-50');
  assert.equal(m.empresa, 'RLD');
  assert.equal(m.tipo, 'capacitacion');
  assert.equal(m.para_quien, 'supervisor');
  assert.equal(String(m.clasif_revisada), 'true');
  assert.equal(B.guardarMaterial(db, { codigo: 'RLD-51', titulo: 'X', marca: 'nada', uso: 'vender' }, ADM)._validationError, true);
});
