'use strict';

// Evaluaciones y certificados de la Biblioteca (2026-12-08): la pantalla nunca recibe la
// respuesta correcta, el servidor corrige, se pide haber visto el video, al aprobar se emite
// un certificado con folio y código verificable, y la verificación pública muestra lo justo.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const B = require('../logica/biblioteca');
const E = require('../logica/bibliotecaEvaluaciones');
const { BANCO } = require('../logica/bibliotecaEvaluacionesBanco');
const { ACCIONES } = require('../server/router');

const TABLAS = ['BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_ENVIOS', 'BIBLIOTECA_VERSIONES', 'BIBLIOTECA_INTENTOS', 'BIBLIOTECA_CERTIFICADOS',
  'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], nombre: 'Admin', rol: 'ADM', cuenta_id: 'c2' };
const ANA = { email: 'ana@homepymes.cl', emails: ['ana@homepymes.cl'], nombre: 'Ana', rol: 'DEV', cuenta_id: 'c1' };
const OTRO = { email: 'otro@homepymes.cl', emails: ['otro@homepymes.cl'], nombre: 'Otro', rol: 'DEV', cuenta_id: 'c3' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'p1', usuario_email: 'ana@homepymes.cl', nombre: 'Ana Pérez Soto', rut: '12.345.678-5', cargo: 'Ejecutiva de soporte', estado: 'ACTIVO', activa: true });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'ana', nombre: 'Ana', emails: JSON.stringify(['ana@homepymes.cl']), rol: 'DEV', activo: true });
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'mat-06', codigo: 'RLD-06', empresa: 'RLD', titulo: 'Tutorial 01 - Charlas', tipo: 'capacitacion', estado: 'VIGENTE', link: 'https://drive.google.com/file/d/x/view', activa: true, acceso_modo: 'todos' });
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'mat-07', codigo: 'INT-07', empresa: 'Interno', titulo: 'Crear una obra nueva', tipo: 'interno', estado: 'INTERNO', link: 'https://drive.google.com/file/d/y/view', activa: true });
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'mat-01', codigo: 'RLD-01', empresa: 'RLD', titulo: 'Video constructoras', tipo: 'comercial', estado: 'VIGENTE', activa: true, acceso_modo: 'todos' });
  return db;
}
const correctas = (cod) => Object.fromEntries(BANCO[cod].preguntas.map((p, i) => [i, p.correcta]));

test('las preguntas llegan SIN la respuesta correcta y solo para material con evaluación', () => {
  const db = db_();
  const r = E.getEvaluacion(db, { codigo: 'RLD-06' }, ANA);
  assert.equal(r.preguntas.length, BANCO['RLD-06'].preguntas.length);
  assert.ok(r.preguntas.every((p) => p.correcta === undefined && p.opciones.length === 4));
  assert.equal(r.visto, false);
  assert.ok(E.getEvaluacion(db, { codigo: 'RLD-01' }, ANA)._validationError, 'un video sin evaluación');
  assert.ok(E.getEvaluacion(db, { codigo: 'INT-07' }, ANA)._forbidden, 'lo interno no lo ve el personal sin permiso');
  assert.ok(E.getEvaluacion(db, { codigo: 'RLD-06' }, {})._forbidden, 'sin sesión');
});

test('hay que abrir el video antes y responder todo; el servidor corrige', () => {
  const db = db_();
  assert.match(E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: correctas('RLD-06') }, ANA).message, /mira el video/);
  B.marcarVisto(db, { material_id: 'mat-06' }, ANA);
  assert.match(E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: { 0: 0 } }, ANA).message, /faltan/);
  // Todo malo: reprueba, sin certificado, y no se revela cuál era la buena.
  const malas = Object.fromEntries(BANCO['RLD-06'].preguntas.map((p, i) => [i, (p.correcta + 1) % 4]));
  const r1 = E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: malas }, ANA);
  assert.equal(r1.aprobado, false);
  assert.equal(r1.pct, 0);
  assert.equal(r1.certificado, null);
  assert.ok(r1.detalle.every((d) => d.ok === false && d.correcta === undefined));
  // Recién reprobó: debe esperar antes de reintentar.
  assert.match(E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: correctas('RLD-06') }, ANA).message, /Espera/);
});

test('al aprobar se emite un certificado con folio, código y los datos de su ficha; verificación pública', () => {
  const db = db_();
  B.marcarVisto(db, { material_id: 'mat-06' }, ANA);
  const r = E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: correctas('RLD-06') }, ANA);
  assert.equal(r.aprobado, true);
  assert.equal(r.pct, 100);
  assert.match(r.certificado.folio, /^GI-\d{4}-0001$/);
  assert.match(r.certificado.codigo_verificacion, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  const c = leerFilas_(db, 'BIBLIOTECA_CERTIFICADOS', COLUMNAS.BIBLIOTECA_CERTIFICADOS)[0];
  assert.equal(c.persona_nombre, 'Ana Pérez Soto', 'el nombre sale de su ficha de Calidad › Personas');
  assert.equal(c.persona_rut, '12.345.678-5');
  // Aprobar de nuevo no crea otro certificado.
  E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: correctas('RLD-06') }, ANA);
  assert.equal(leerFilas_(db, 'BIBLIOTECA_CERTIFICADOS', COLUMNAS.BIBLIOTECA_CERTIFICADOS).length, 1);
  // La lista de la biblioteca lo muestra aprobado.
  const m = B.getBiblioteca(db, {}, ANA).materiales.find((x) => x.codigo === 'RLD-06');
  assert.equal(m.evaluacion.aprobada, true);
  assert.equal(m.evaluacion.certificado.folio, c.folio);
  // Verificación pública: nombre y capacitación, sin correo ni RUT.
  const html = E.verificarHtml(db, c.codigo_verificacion.toLowerCase());
  assert.match(html, /Certificado válido/);
  assert.match(html, /Ana Pérez Soto/);
  assert.doesNotMatch(html, /ana@homepymes|12\.345/);
  assert.match(E.verificarHtml(db, 'NOEXI-STE00'), /No encontramos/);
  // El HTML del certificado escapa los datos.
  assert.match(E.certificadoHtml(Object.assign({}, c, { persona_nombre: '<script>x</script>' })), /&lt;script&gt;/);
});

test('mis certificados y pendientes; el PDF es solo de su dueño o de quien administra; resultados para administración', async () => {
  const db = db_();
  B.marcarVisto(db, { material_id: 'mat-06' }, ANA);
  E.responderEvaluacion(db, { codigo: 'RLD-06', respuestas: correctas('RLD-06') }, ANA);
  const mios = E.getMisCertificados(db, {}, ANA);
  assert.equal(mios.certificados.length, 1);
  assert.ok(mios.pendientes.every((p) => p.codigo !== 'RLD-06'));
  const id = mios.certificados[0].certificado_id;
  assert.ok((await E.descargarCertificado(db, { certificado_id: id }, OTRO))._forbidden);
  assert.ok(E.getResultados(db, {}, ANA)._forbidden);
  const res = E.getResultados(db, {}, ADM);
  const p = res.personas.find((x) => x.email === 'ana@homepymes.cl');
  assert.equal(p.resultados['RLD-06'].aprobado, true);
  assert.equal(res.evaluaciones.find((x) => x.codigo === 'RLD-06').aprobados, 1);
});

test('cada evaluación del banco está bien formada (4 opciones, una correcta válida) y las acciones existen', () => {
  Object.keys(BANCO).forEach((cod) => {
    assert.ok(BANCO[cod].preguntas.length >= 6, cod);
    BANCO[cod].preguntas.forEach((p, i) => {
      assert.equal(p.opciones.length, 4, cod + ' #' + i);
      assert.ok(Number.isInteger(p.correcta) && p.correcta >= 0 && p.correcta < 4, cod + ' #' + i);
    });
  });
  ['getEvaluacionBiblioteca', 'responderEvaluacionBiblioteca', 'getMisCertificadosBiblioteca', 'descargarCertificadoBiblioteca', 'getResultadosEvaluacionesBiblioteca']
    .forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});
