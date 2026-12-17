'use strict';

// 17-12 (U3 «Uso de SIGSO»): la pantalla para el administrador — por módulo, por persona y la
// ficha de una persona (módulos por semana y su Biblioteca).
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Uso = require('../logica/usoModulos');
const S = require('../logica/usoSigso');
const { ACCIONES } = require('../server/router');

const ADM = { email: 'admin@demo.cl', rol: 'ADM', cuenta_id: 'c0', nombre: 'Admin' };
const ANA = { email: 'ana@demo.cl', cuenta_id: 'c1', nombre: 'Ana' };
const BETO = { email: 'beto@demo.cl', cuenta_id: 'c2', nombre: 'Beto' };

function db_() {
  const db = abrirDb_();
  ['USO_MODULOS', 'SGC_PERSONAS', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_CERTIFICADOS', 'BIBLIOTECA_MATERIAL', 'CI_MIEMBROS'].forEach((t) => sembrarTabla_(db, t, COLUMNAS[t], []));
  sembrarTabla_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL, []);
  [
    { cuenta_id: 'c0', usuario: 'admin', nombre: 'Admin', emails: JSON.stringify(['admin@demo.cl']), rol: 'ADM', activo: true },
    { cuenta_id: 'c1', usuario: 'ana', nombre: 'Ana Pérez', cargo: 'Analista', emails: JSON.stringify(['ana@demo.cl', 'ana@otro.cl']), rol: 'USR', activo: true },
    { cuenta_id: 'c2', usuario: 'beto', nombre: 'Beto Soto', emails: 'beto@demo.cl', rol: 'USR', activo: true },
    { cuenta_id: 'c3', usuario: 'baja', nombre: 'De baja', emails: 'baja@demo.cl', rol: 'USR', activo: false }
  ].forEach((c) => agregarFila_(db, 'CUENTAS_PORTAL', c));
  return db;
}

test('por módulo y por persona: cuenta personas, visitas y tiempo; sin datos de lo escrito', () => {
  const db = db_();
  Uso.registrar(db, { modulo: 'biblioteca', visita: true, segundos: 120 }, ANA);
  Uso.registrar(db, { modulo: 'mi_trabajo', visita: true, segundos: 60 }, ANA);
  Uso.registrar(db, { modulo: 'biblioteca', visita: true, segundos: 30 }, BETO);
  const r = S.resumen(db, { dias: 7 }, ADM);
  assert.equal(r.dias, 7);
  assert.equal(r.serie.length, 7);
  assert.equal(r.serie[6].personas, 2, 'hoy entraron 2');
  assert.deepEqual([r.resumen.cuentas, r.resumen.activas, r.resumen.sin_uso, r.resumen.hoy, r.resumen.segundos], [3, 2, 1, 2, 210], 'la cuenta de baja no cuenta');
  const b = r.modulos.find((m) => m.modulo === 'biblioteca');
  assert.deepEqual([b.personas, b.visitas, b.segundos], [2, 2, 150]);
  assert.equal(r.modulos[0].modulo, 'biblioteca', 'el más usado primero');
  const ana = r.personas.find((p) => p.cuenta_id === 'c1');
  assert.deepEqual([ana.nombre, ana.dias_activos, ana.segundos, ana.modulos], ['Ana Pérez', 1, 180, ['biblioteca', 'mi_trabajo']]);
  assert.equal(r.personas[r.personas.length - 1].dias_activos, 0, 'quien no entró queda al final');
  assert.equal(r.desde_registro, Uso.hoyChile_());
  assert.equal(S.resumen(db, { dias: 999 }, ADM).dias, 30, 'período no válido → 30 días');
});

test('la ficha junta los correos de la persona, sus semanas y su Biblioteca', () => {
  const db = db_();
  Uso.registrar(db, { modulo: 'biblioteca', visita: true, segundos: 90 }, ANA);
  Uso.registrar(db, { modulo: 'biblioteca', segundos: 60 }, { email: 'ana@otro.cl', cuenta_id: '' });
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'M1', codigo: 'GDE-01', titulo: 'Video uno', empresa: 'GDE', estado: 'VIGENTE', tipo: 'video', activa: true });
  agregarFila_(db, 'BIBLIOTECA_VISTAS', { vista_id: 'V1', material_id: 'M1', codigo: 'GDE-01', usuario_email: 'ana@demo.cl', nivel: 'ABIERTO', fecha: '2026-12-10T10:00:00Z' });
  agregarFila_(db, 'BIBLIOTECA_VISTAS', { vista_id: 'V2', material_id: 'M1', codigo: 'GDE-01', usuario_email: 'ana@otro.cl', nivel: 'CONFIRMADO', confirmado_en: '2026-12-11T10:00:00Z' });
  agregarFila_(db, 'BIBLIOTECA_CERTIFICADOS', { certificado_id: 'C1', folio: 'CERT-1', codigo: 'GDE-01', titulo: 'Video uno', usuario_email: 'ana@demo.cl', fecha: '2026-12-12', pct: 90, activo: true });
  const f = S.persona(db, { cuenta_id: 'c1' }, ADM);
  assert.equal(f.semanas.length, 8);
  assert.equal(f.dias_activos, 1);
  assert.equal(f.modulos.length, 1);
  assert.equal(f.modulos[0].segundos, 150, 'suma los dos correos de la cuenta');
  assert.equal(f.modulos[0].semanas[7], 150, 'cae en la semana actual');
  assert.equal(f.biblioteca.length, 1);
  assert.deepEqual([f.biblioteca[0].nivel, f.biblioteca[0].titulo], ['CONFIRMADO', 'Video uno'], 'manda el nivel más alto');
  assert.equal(f.certificados[0].folio, 'CERT-1');
  assert.ok(f.ultimo_ingreso, 'sin último acceso en la cuenta, manda su último uso');
  assert.equal(S.persona(db, { cuenta_id: 'c3' }, ADM)._validationError, true, 'una cuenta de baja no tiene ficha');
});

test('solo un administrador lo ve, y están las acciones', () => {
  const db = db_();
  assert.equal(S.resumen(db, {}, ANA)._forbidden, true);
  assert.equal(S.persona(db, { cuenta_id: 'c1' }, ANA)._forbidden, true);
  assert.equal(S.resumen(db, {}, null)._forbidden, true);
  assert.equal(S.resumen(db, {}, { email: 'x@demo.cl', rol: 'USR', super_admin: true }).dias, 30, 'el super admin también');
  assert.equal(typeof ACCIONES.getUsoSigso, 'function');
  assert.equal(typeof ACCIONES.getUsoPersona, 'function');
});
