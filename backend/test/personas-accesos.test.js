'use strict';

/**
 * E1.1 (16-12-2026): Administración › Personas y accesos. Espejo de solo
 * lectura: el acceso real por módulo sale de las reglas de cada módulo, no de
 * la lista `modulos` de la cuenta.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { ejecutarAccion } = require('../server/router');
const Sesiones = require('../logica/sesiones');

const ADM = 'admin@empresa.cl', JEFE = 'jefe@empresa.cl', ANA = 'ana@empresa.cl', PLAT = 'plat@empresa.cl', SOLA = 'sola@empresa.cl', GER = 'gerenta@empresa.cl';

function db_() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  const vacio = (h) => Object.fromEntries(COLUMNAS[h].map((c) => [c, '']));
  [
    [ADM, 'Admin Prueba', 'ADM', ['administracion', 'proyectos', 'calidad', 'oficina'], '2026-12-16'],
    [JEFE, 'Jefe Prueba', 'DEV', ['proyectos', 'calidad', 'mi_trabajo', 'oficina'], '2026-12-15'],
    [ANA, 'Ana Prueba', 'DEV', ['proyectos', 'pausas_coordinacion', 'oficina'], '2026-12-14'],
    [PLAT, 'Pedro Plataformas', 'DEV', ['oficina', 'bandeja'], '2026-12-10'],
    [SOLA, 'Sola Prueba', 'DEV', ['nueva_solicitud', 'mis_solicitudes', 'bandeja', 'oficina'], ''],
    [GER, 'Gerenta Prueba', 'GERENCIA', ['proyectos', 'oficina'], '2026-12-16']
  ].forEach(([e, n, r, m, ua]) => agregarFila_(db, 'CUENTAS_PORTAL', Object.assign(vacio('CUENTAS_PORTAL'), {
    cuenta_id: 'c-' + e, usuario: e.split('@')[0], nombre: n, cargo: 'Cargo de ' + n, emails: JSON.stringify([e]), rol: r,
    modulos: JSON.stringify(m), activo: true, empresa_id: 'E1', ultimo_acceso: ua, debe_cambiar_password: !ua })));
  agregarFila_(db, 'JEFATURAS', { jefatura_id: 'j1', jefe_email: JEFE, subordinado_email: ANA, activo: true });
  agregarFila_(db, 'SGC_PERSONAS', Object.assign(vacio('SGC_PERSONAS'), { persona_id: 'p1', usuario_email: PLAT, nombre: 'Pedro Plataformas', rut: '11.111.111-1', area_id: 'A1', jefatura_email: JEFE, activa: true }));
  agregarFila_(db, 'CAT_AREAS', { area_id: 'A1', nombre: 'Plataformas', responsable_email: JEFE, activo: true });
  agregarFila_(db, 'PLAT_EQUIPO', { equipo_id: 'e1', usuario_email: PLAT, nombre: 'Pedro', rol: 'EQUIPO', activo: true });
  agregarFila_(db, 'PAUSAS_COORDINADORES', { coord_id: 'k1', empresa_id: 'E1', nombre: 'Ana', email: ANA, tipo: 'TITULAR', activo: true });
  return db;
}
async function como(db, email, action, data) {
  return ejecutarAccion(db, action, Object.assign({ portal_token: Sesiones.crearSesion(db, 'c-' + email) }, data || {}), { ip: '10.0.0.1' });
}

test('solo un administrador puede ver Personas y accesos', async () => {
  const db = db_();
  const r = await como(db, JEFE, 'getPersonasAccesos');
  assert.equal(r.status, 403);
});

test('cada persona trae su acceso real, su jefatura y sus alertas', async () => {
  const db = db_();
  const r = await como(db, ADM, 'getPersonasAccesos');
  assert.equal(r.status, 200);
  const P = Object.fromEntries(r.body.data.personas.map((p) => [p.emails[0], p]));

  // Mi trabajo para todos (decisión E1-c), aunque la cuenta no lo tenga en su lista.
  r.body.data.personas.forEach((p) => assert.equal(p.accesos.mi_trabajo.n, 2));
  // Administrador: administra lo que administra SIGSO.
  assert.equal(P[ADM].accesos.administracion.n, 3);
  assert.equal(P[ADM].accesos.calidad.n, 3);
  assert.equal(P[JEFE].accesos.administracion.n, 0);
  // Proyectos: lista de la cuenta; Gerencia edita.
  assert.equal(P[ANA].accesos.proyectos.n, 1);
  assert.equal(P[GER].accesos.proyectos.n, 2);
  // Listas propias de cada módulo.
  assert.equal(P[PLAT].accesos.biblioteca.n, 2);
  assert.match(P[PLAT].accesos.biblioteca.de, /Plataformas/);
  assert.equal(P[ANA].accesos.pausas_coordinacion.n, 2);
  assert.equal(P[JEFE].accesos.biblioteca.n, 1);
  // Jefatura: de Administración, o de la ficha de Calidad si no hay.
  assert.equal(P[ANA].jefatura.nombre, 'Jefe Prueba');
  assert.match(P[ANA].jefatura.de, /Jefaturas/);
  assert.equal(P[PLAT].jefatura.email, JEFE);
  assert.match(P[PLAT].jefatura.de, /Calidad/);
  assert.equal(P[PLAT].rut, '11.111.111-1');
  assert.equal(P[PLAT].area, 'Plataformas');
  assert.deepEqual(P[JEFE].equipo, ['Ana Prueba']);
  // Alertas: Solicitudes retirado deja a «Sola» sin nada propio; nunca entró.
  assert.equal(P[SOLA].alertas.sin_modulos, true);
  assert.equal(P[SOLA].alertas.nunca_entro, true);
  assert.equal(P[SOLA].alertas.sin_jefatura, true);
  assert.equal(P[GER].alertas.sin_jefatura, false, 'Gerencia no necesita jefatura');
  assert.equal(P[ANA].alertas.sin_modulos, false);
  // Nunca viajan hash ni sal.
  r.body.data.personas.forEach((p) => { assert.equal(p.hash_password, undefined); assert.equal(p.salt, undefined); });
});
