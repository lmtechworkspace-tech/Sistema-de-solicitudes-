'use strict';

// Módulo Plataformas, etapa 3: capacitaciones (con asistentes y certificado) y soporte
// (con n.º de ticket obligatorio para Gestión Integral), todo contra un cliente.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const T = require('../logica/plataformasTrabajo');
const E = require('../logica/bibliotecaEvaluaciones');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'PLAT_CAPACITACIONES', 'PLAT_ASISTENTES', 'PLAT_SOPORTE',
  'BIBLIOTECA_MATERIAL', 'BIBLIOTECA_CERTIFICADOS', 'CAT_CLIENTES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], rol: 'ADM' };
const CONI = { email: 'coni@homepymes.cl', emails: ['coni@homepymes.cl'], rol: 'DEV' };
const GER = { email: 'gerente@homepymes.cl', emails: ['gerente@homepymes.cl'], rol: 'GERENCIA' };
const OTRO = { email: 'otro@homepymes.cl', emails: ['otro@homepymes.cl'], rol: 'DEV' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  const { agregarFila_ } = require('../db/sqliteRepo');
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm1', codigo: 'GDE-R1', empresa: 'GDE', titulo: 'Reclutamiento', estado: 'VIGENTE', activa: true });
  P.guardarEquipo(db, { usuario_email: CONI.email, nombre: 'Coni', rol: 'ENCARGADA' }, ADM);
  const c = P.guardarCliente(db, { nombre: 'Constructora Andes SpA', rut: '76.546.752-7' }, ADM).cliente;
  return { db, cliente: c.cliente_id };
}

test('acceso: el equipo registra, gerencia solo ve, el resto no entra', () => {
  const { db, cliente } = db_();
  assert.equal(T.getCapacitaciones(db, {}, OTRO)._forbidden, true);
  assert.equal(T.getSoporte(db, {}, OTRO)._forbidden, true);
  assert.equal(T.getCapacitaciones(db, {}, GER).acceso.edita, false);
  assert.equal(T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', plataforma: 'GDE', tema: 'X' }, GER)._forbidden, true);
  assert.equal(T.guardarSoporte(db, { cliente_id: cliente, plataforma: 'GDE', tema: 'X' }, GER)._forbidden, true);
  assert.equal(T.getCapacitaciones(db, {}, CONI).clientes.length, 1);
});

test('capacitación: validaciones, asistentes, cliente pasa a Capacitado y certificados sin duplicar', () => {
  const { db, cliente } = db_();
  assert.equal(T.guardarCapacitacion(db, { cliente_id: 'nada', fecha: '2027-01-06', plataforma: 'GDE', tema: 'X' }, CONI)._validationError, true);
  assert.equal(T.guardarCapacitacion(db, { cliente_id: cliente, plataforma: 'GDE', tema: 'X' }, CONI)._validationError, true, 'sin fecha');
  assert.equal(T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', tema: 'X' }, CONI)._validationError, true, 'sin plataforma');
  assert.equal(T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', plataforma: 'GDE', tema: 'X', asistentes: [{ nombre: 'A', rut: '1-1' }] }, CONI)._validationError, true, 'RUT malo');
  assert.equal(T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', plataforma: 'GDE', tema: 'X', asistentes: [{ nombre: 'A', evaluacion: 150 }] }, CONI)._validationError, true);
  assert.equal(T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', plataforma: 'GDE', tema: 'X', estado: 'REALIZADA', asistentes: [{ nombre: 'A', asistio: false }] }, CONI)._validationError, true, 'realizada sin asistentes');

  // Programada: el cliente no cambia.
  const r = T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', hora: '10:00', plataforma: 'GDE', tema: 'Ingreso de trabajadores',
    asistentes: [{ nombre: 'Ana Pérez', rut: '11.111.111-1', cargo: 'RR.HH.' }, { nombre: 'Beto Soto', evaluacion: '60' }, { nombre: 'Caro Díaz', asistio: false }] }, CONI);
  assert.equal(r.cliente_capacitado, false);
  let cap = T.getCapacitaciones(db, {}, CONI).capacitaciones[0];
  assert.equal(cap.asistentes.length, 3);
  assert.equal(cap.asistieron, 2);
  assert.equal(T.emitirCertificados(db, { capacitacion_id: r.capacitacion_id }, CONI)._validationError, true, 'solo realizadas');

  // Realizada: el cliente sube a Capacitado, con historial.
  const ids = cap.asistentes.map((a) => a.asistente_id);
  const r2 = T.guardarCapacitacion(db, { capacitacion_id: r.capacitacion_id, cliente_id: cliente, fecha: '2027-01-06', plataforma: 'GDE', tema: 'Ingreso de trabajadores', estado: 'REALIZADA',
    asistentes: [{ asistente_id: ids[0], nombre: 'Ana Pérez', rut: '11.111.111-1', cargo: 'RR.HH.' }, { asistente_id: ids[1], nombre: 'Beto Soto', evaluacion: '60' }, { asistente_id: ids[2], nombre: 'Caro Díaz', asistio: false }] }, CONI);
  assert.equal(r2.cliente_capacitado, true);
  assert.equal(P.getPlataformas(db, {}, CONI).clientes[0].estado, 'CAPACITADO');
  assert.ok(leerFilas_(db, 'PLAT_CLIENTES_HIST', COLUMNAS.PLAT_CLIENTES_HIST).some((h) => h.despues === 'CAPACITADO'));

  // Certificados: Ana sí; Beto no (60 % < 80 %); Caro no (no asistió). Emitir dos veces no duplica.
  assert.deepEqual(T.emitirCertificados(db, { capacitacion_id: r.capacitacion_id }, CONI), { emitidos: 1, omitidos: 2 });
  assert.deepEqual(T.emitirCertificados(db, { capacitacion_id: r.capacitacion_id }, CONI), { emitidos: 0, omitidos: 2 });
  const certs = leerFilas_(db, 'BIBLIOTECA_CERTIFICADOS', COLUMNAS.BIBLIOTECA_CERTIFICADOS);
  assert.equal(certs.length, 1);
  assert.equal(certs[0].codigo, 'PLAT-GDE');
  assert.equal(certs[0].persona_rut, '11.111.111-1');
  assert.match(certs[0].folio, /^PL-\d{4}-0001$/);
  cap = T.getCapacitaciones(db, {}, CONI).capacitaciones[0];
  assert.equal(cap.asistentes.find((a) => a.nombre === 'Ana Pérez').certificado.folio, certs[0].folio);
  // El certificado dice «realizada», lo emite Plataformas y la verificación pública lo reconoce.
  const html = E.certificadoHtml(certs[0]);
  assert.ok(html.includes('Capacitación realizada') && html.includes('Departamento de Plataformas'));
  assert.ok(E.verificarHtml(db, certs[0].codigo_verificacion).includes('participó en la capacitación'));
  // Un certificado de la Biblioteca sigue igual.
  assert.ok(E.certificadoHtml({ codigo: 'RLD-06', pct: 90, titulo: 'X', persona_nombre: 'Y', fecha: '2026-12-08' }).includes('Capacitación aprobada'));

  // Quitar un asistente de la lista lo saca; anular la capacitación la saca de la lista.
  T.guardarCapacitacion(db, { capacitacion_id: r.capacitacion_id, fecha: '2027-01-06', plataforma: 'GDE', tema: 'Ingreso de trabajadores', estado: 'REALIZADA',
    asistentes: [{ asistente_id: ids[0], nombre: 'Ana Pérez', rut: '11.111.111-1' }] }, CONI);
  assert.equal(T.getCapacitaciones(db, {}, CONI).capacitaciones[0].asistentes.length, 1);
  assert.equal(T.guardarCapacitacion(db, { capacitacion_id: r.capacitacion_id, anular: true }, CONI).ok, true);
  assert.equal(T.getCapacitaciones(db, {}, CONI).capacitaciones.length, 0);
});

test('capacitación realizada no baja a un cliente que ya opera solo', () => {
  const { db, cliente } = db_();
  P.guardarCliente(db, { cliente_id: cliente, estado: 'OPERANDO' }, CONI);
  const r = T.guardarCapacitacion(db, { cliente_id: cliente, fecha: '2027-01-06', plataforma: 'GDE', tema: 'Repaso', estado: 'REALIZADA', asistentes: [{ nombre: 'Ana' }] }, CONI);
  assert.equal(r.cliente_capacitado, false);
  assert.equal(P.getPlataformas(db, {}, CONI).clientes[0].estado, 'OPERANDO');
});

test('soporte: ticket obligatorio en Gestión Integral, material de la Biblioteca y anular', () => {
  const { db, cliente } = db_();
  assert.equal(T.guardarSoporte(db, { cliente_id: cliente, plataforma: 'GDE' }, CONI)._validationError, true, 'sin tema');
  assert.equal(T.guardarSoporte(db, { cliente_id: cliente, plataforma: 'GI', tema: 'No puede subir un PDF' }, CONI)._validationError, true, 'GI sin ticket');
  assert.equal(T.guardarSoporte(db, { cliente_id: cliente, plataforma: 'GDE', tema: 'X', materiales: ['NO-EXISTE'] }, CONI)._validationError, true);
  const r = T.guardarSoporte(db, { cliente_id: cliente, plataforma: 'GI', tema: 'No puede subir un PDF', ticket: '4512', canal: 'TICKET', estado: 'PENDIENTE' }, CONI);
  assert.ok(r.soporte_id);
  const r2 = T.guardarSoporte(db, { cliente_id: cliente, plataforma: 'GDE', tema: 'Cómo ingresar un trabajador', consulta_de: 'Contratista Pérez', materiales: ['gde-r1', 'GDE-R1'] }, CONI);
  const s = T.getSoporte(db, {}, CONI);
  assert.equal(s.soporte.length, 2);
  const conMat = s.soporte.find((x) => x.soporte_id === r2.soporte_id);
  assert.deepEqual(conMat.materiales, [{ codigo: 'GDE-R1', titulo: 'Reclutamiento' }]);
  assert.equal(conMat.atendido_por, CONI.email);
  assert.ok(s.materiales.some((m) => m.codigo === 'GDE-R1'));
  assert.equal(T.guardarSoporte(db, { soporte_id: r.soporte_id, cliente_id: cliente, plataforma: 'GI', tema: 'No puede subir un PDF', ticket: '4512', estado: 'RESUELTO' }, CONI).ok, true);
  assert.equal(T.getSoporte(db, {}, CONI).soporte.find((x) => x.soporte_id === r.soporte_id).estado, 'RESUELTO');
  assert.equal(T.guardarSoporte(db, { soporte_id: r.soporte_id, anular: true }, CONI).ok, true);
  assert.equal(T.getSoporte(db, {}, CONI).soporte.length, 1);
});

test('router: las seis acciones existen', () => {
  ['getCapacitacionesPlataformas', 'guardarCapacitacionPlataformas', 'emitirCertificadosPlataformas', 'descargarCertificadoPlataformas',
    'getSoportePlataformas', 'guardarSoportePlataformas'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});
