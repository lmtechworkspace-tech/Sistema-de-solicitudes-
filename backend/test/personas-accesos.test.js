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

// ============================================================ E1.2 · la grilla manda
const { leerFilas_ } = require('../db/sqliteRepo');
function filas(db, h) { return leerFilas_(db, h, COLUMNAS[h]); }
async function nivel(db, email, modulo) {
  const r = await como(db, ADM, 'getPersonasAccesos');
  return r.body.data.personas.find((p) => p.emails[0] === email).accesos[modulo].n;
}
async function cambiar(db, email, cambios) {
  return como(db, ADM, 'guardarAccesosPersona', { cuenta_id: 'c-' + email, cambios: cambios });
}

test('solo un administrador cambia accesos', async () => {
  const db = db_();
  const r = await como(db, JEFE, 'guardarAccesosPersona', { cuenta_id: 'c-' + ANA, cambios: [{ modulo: 'hompy', nivel: 1 }] });
  assert.equal(r.status, 403);
});

test('módulos de la cuenta: dar y quitar se cumple en el servidor del módulo', async () => {
  const db = db_();
  // Hompy: sin el módulo el servidor la rechaza; con el módulo la deja pasar.
  assert.equal(await nivel(db, SOLA, 'hompy'), 0);
  assert.equal((await como(db, SOLA, 'hompyDatos')).status, 403, 'sin el módulo, Hompy la rechaza');
  let r = await cambiar(db, SOLA, [{ modulo: 'hompy', nivel: 1 }, { modulo: 'proyectos', nivel: 1 }]);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.aplicados.length, 2);
  assert.equal(await nivel(db, SOLA, 'hompy'), 1);
  assert.equal((await como(db, SOLA, 'hompyDatos')).status, 200, 'con el módulo, Hompy la deja pasar');
  assert.equal(await nivel(db, SOLA, 'proyectos'), 1);
  const cuenta = filas(db, 'CUENTAS_PORTAL').find((c) => c.cuenta_id === 'c-' + SOLA);
  assert.ok(JSON.parse(cuenta.modulos).includes('hompy'));
  r = await cambiar(db, SOLA, [{ modulo: 'proyectos', nivel: 0 }]);
  assert.equal(await nivel(db, SOLA, 'proyectos'), 0);
  // Historial: cada cambio, con antes y después.
  const h = await como(db, ADM, 'getHistorialAccesos', { cuenta_id: 'c-' + SOLA });
  assert.equal(h.body.data.cambios.length, 3);
  assert.deepEqual(h.body.data.cambios.map((x) => x.modulo + ':' + x.nivel_antes + '>' + x.nivel_despues).sort(), ['hompy:0>1', 'proyectos:0>1', 'proyectos:1>0']);
  assert.equal(h.body.data.cambios[0].por_nombre, 'Admin Prueba');
});

test('Calidad: Administra la deja como Encargada del SGC y gobierna; bajar le quita el rol', async () => {
  const db = db_();
  const Calidad = require('../logica/calidadSgc');
  const ctxJefe = { email: JEFE, emails: [JEFE], rol: 'DEV', modulos: ['calidad'] };
  assert.equal(Calidad.gobiernaSgc_(db, ctxJefe), false);
  let r = await cambiar(db, JEFE, [{ modulo: 'calidad', nivel: 3 }]);
  assert.equal(r.status, 200);
  assert.equal(Calidad.gobiernaSgc_(db, ctxJefe), true);
  assert.equal(await nivel(db, JEFE, 'calidad'), 3);
  r = await cambiar(db, JEFE, [{ modulo: 'calidad', nivel: 1 }]);
  assert.equal(Calidad.gobiernaSgc_(db, ctxJefe), false);
  assert.equal(await nivel(db, JEFE, 'calidad'), 1);
});

test('Plataformas: Edita la suma al equipo; Ve la saca', async () => {
  const db = db_();
  let r = await cambiar(db, ANA, [{ modulo: 'biblioteca', nivel: 2 }]);
  assert.equal(r.status, 200);
  assert.ok(filas(db, 'PLAT_EQUIPO').some((e) => e.usuario_email === ANA && (e.activo === true || e.activo === 'TRUE' || e.activo === 1)));
  r = await cambiar(db, PLAT, [{ modulo: 'biblioteca', nivel: 1 }]);
  assert.equal(await nivel(db, PLAT, 'biblioteca'), 1);
});

test('Pausas: Edita la deja coordinadora titular de su empresa; Ve deja de coordinar', async () => {
  const db = db_();
  let r = await cambiar(db, JEFE, [{ modulo: 'pausas_coordinacion', nivel: 2 }]);
  assert.equal(r.status, 200);
  assert.equal(await nivel(db, JEFE, 'pausas_coordinacion'), 2);
  assert.ok(filas(db, 'PAUSAS_COORDINADORES').some((x) => x.email === JEFE && x.empresa_id === 'E1'));
  r = await cambiar(db, ANA, [{ modulo: 'pausas_coordinacion', nivel: 1 }]);
  assert.equal(await nivel(db, ANA, 'pausas_coordinacion'), 1);
});

test('Administración: dar y quitar cambia el tipo de cuenta; nadie se la quita a sí mismo', async () => {
  const db = db_();
  let r = await cambiar(db, JEFE, [{ modulo: 'administracion', nivel: 3 }]);
  assert.equal(r.status, 200);
  assert.equal(filas(db, 'CUENTAS_PORTAL').find((c) => c.cuenta_id === 'c-' + JEFE).rol, 'ADM');
  r = await como(db, ADM, 'guardarAccesosPersona', { cuenta_id: 'c-' + ADM, cambios: [{ modulo: 'administracion', nivel: 0 }] });
  assert.notEqual(r.status, 200);
  r = await cambiar(db, JEFE, [{ modulo: 'administracion', nivel: 0 }]);
  assert.equal(filas(db, 'CUENTAS_PORTAL').find((c) => c.cuenta_id === 'c-' + JEFE).rol, 'DEV');
});

test('lo que no se cambia desde aquí se rechaza: bóvedas, Cumplimiento, Mi trabajo', async () => {
  const db = db_();
  for (const m of ['finanzas', 'credenciales', 'cumplimiento_jefaturas', 'mi_trabajo', 'novedades']) {
    const r = await cambiar(db, ANA, [{ modulo: m, nivel: 3 }]);
    assert.notEqual(r.status, 200, m + ' no debería cambiarse desde la grilla');
  }
  assert.equal(filas(db, 'ACCESOS_HISTORIAL').length, 0);
});

test('un cambio que otro del mismo guardado ya cubre se informa, no falla', async () => {
  const db = db_();
  const r = await cambiar(db, ANA, [{ modulo: 'calidad', nivel: 3 }, { modulo: 'biblioteca', nivel: 2 }]);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.omitidos.length, 1);
  assert.equal(r.body.data.omitidos[0].modulo, 'biblioteca');
  assert.equal(await nivel(db, ANA, 'biblioteca'), 3);
});
