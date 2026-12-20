'use strict';

// Departamento de Plataformas (19-12-2026): solo lo que el Intranet RLD no cubre.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const D = require('../logica/deptoPlataformas');
const { ACCIONES } = require('../server/router');

const TABLAS = Object.keys(COLUMNAS).filter((h) => /^(DP_|PLAT_|BIBLIOTECA_)/.test(h)).concat(['CAT_CLIENTES', 'CUENTAS_PORTAL', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES']);
const ADM = { email: 'admin@homepymes.cl', emails: ['admin@homepymes.cl'], rol: 'ADM', super_admin: true };
const HER = { email: 'hernan@rld.cl', emails: ['hernan@rld.cl'], rol: 'DEV' };
const CAM = { email: 'camila@gde.cl', emails: ['camila@gde.cl'], rol: 'DEV' };
const CONI = { email: 'coni@rld.cl', emails: ['coni@rld.cl'], rol: 'DEV' };
const CATA = { email: 'cata@rld.cl', emails: ['cata@rld.cl'], rol: 'DEV' };
const CARO = { email: 'caro@rld.cl', emails: ['caro@rld.cl'], rol: 'DEV' };
const GER = { email: 'director@rld.cl', emails: ['director@rld.cl'], rol: 'GERENCIA' };
const OTRO = { email: 'otro@rld.cl', emails: ['otro@rld.cl'], rol: 'DEV' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm1', codigo: 'GDE-14', titulo: 'Contratistas', empresa: 'GDE', estado: 'VIGENTE', activa: true });
  assert.equal(D.guardarMiembro(db, { usuario_email: HER.email, nombre: 'Hernán', rol: 'JEFATURA' }, ADM).ok, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: CAM.email, nombre: 'Camila', rol: 'JEFATURA' }, ADM).ok, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: CONI.email, nombre: 'Constanza', rol: 'ENCARGADA' }, ADM).ok, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: CATA.email, nombre: 'Catalina', rol: 'PRACTICANTE' }, CONI).ok, true);
  return db;
}

test('las acciones están en el router', () => {
  ['getDeptoPlataformas', 'guardarPlataformaDepto', 'cambiarPasoDepto', 'guardarEntregaDepto', 'guardarModuloRutaDepto', 'marcarModuloDepto', 'habilitarDepto',
    'guardarProcedimientoDepto', 'guardarTareaDepto', 'guardarBitacoraDepto', 'guardarNotaDepto', 'guardarMiembroDepto', 'guardarMigracionDepto']
    .forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});

// Roles (19-12): Constanza es la jefatura del departamento (código ENCARGADA); Hernán y Camila,
// jefaturas de plataforma (código JEFATURA), solo en las plataformas donde figuran.
function conDuenas_(db) {
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'GDE', jefaturas: CAM.email }, CONI).ok, true);
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'GI', jefaturas: HER.email }, CONI).ok, true);
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'NAV', jefaturas: HER.email }, CONI).ok, true);
  return db;
}

test('acceso: solo el departamento y Dirección; el resto va a la Biblioteca', () => {
  const db = db_();
  assert.equal(D.getDepto(db, {}, OTRO)._forbidden, true);
  assert.equal(D.veDepto_(db, OTRO), false);
  assert.equal(D.getDepto(db, {}, GER).yo.rol, 'DIRECCION');
  assert.equal(D.getDepto(db, {}, GER).yo.puede.plataformas, false);
  assert.equal(D.getDepto(db, {}, ADM).yo.rol, 'ADMIN');
  assert.equal(D.getDepto(db, {}, ADM).yo.puede.acceso, true);
  assert.equal(D.getDepto(db, {}, CONI).yo.rol, 'ENCARGADA');
  assert.deepEqual(D.getDepto(db, {}, CONI).roles.map((r) => r.nombre), ['Jefatura del departamento', 'Jefatura de plataforma', 'Practicante', 'Apoyo']);
  const x = D.getDepto(db, {}, HER);
  assert.deepEqual(x.plataformas.map((p) => p.id), ['GDE', 'GI', 'NAV', 'CONV', 'EXT', 'OTRAS']);
  assert.equal(x.plataformas[0].entregas.length, 6);
  assert.equal(x.resumen.total_plataformas, 6);
});

test('la jefatura del departamento da acceso con cualquier rol; nadie más da acceso', () => {
  const db = db_();
  assert.equal(D.guardarMiembro(db, { usuario_email: CARO.email, nombre: 'Carolina', rol: 'PRACTICANTE' }, CONI).ok, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: OTRO.email, rol: 'JEFATURA' }, CONI).ok, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: OTRO.email, rol: 'PRACTICANTE' }, CATA)._forbidden, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: OTRO.email, rol: 'PRACTICANTE' }, HER)._forbidden, true);
  assert.equal(D.guardarMiembro(db, { usuario_email: CONI.email, rol: 'ENCARGADA', activo: false }, CONI)._validationError, true);
  assert.equal(D.getDepto(db, {}, CARO).yo.rol, 'PRACTICANTE');
});

test('plataformas: la jefatura del departamento crea y asigna; el paso lo confirma ella o la jefatura de esa plataforma', () => {
  const db = db_();
  D.getDepto(db, {}, CONI);
  assert.equal(D.guardarPlataforma(db, { nombre: 'Portal Asesor' }, HER)._forbidden, true);
  const r = D.guardarPlataforma(db, { nombre: 'Portal Asesor', turno: 'Turno 3' }, CONI);
  assert.equal(r.plataforma_id, 'PORTALASESOR');
  conDuenas_(db);
  assert.equal(D.cambiarPaso(db, { plataforma_id: 'GDE', paso: 2 }, HER)._forbidden, true, 'Hernán no figura en GDE');
  assert.equal(D.cambiarPaso(db, { plataforma_id: 'GDE', paso: 2 }, CAM).paso, 2);
  assert.equal(D.cambiarPaso(db, { plataforma_id: 'GDE', paso: 9 }, CAM)._validationError, true);
  assert.equal(D.cambiarPaso(db, { plataforma_id: 'CONV', paso: 1 }, CAM)._forbidden, true, 'sin jefatura asignada, solo el departamento');
  assert.equal(D.cambiarPaso(db, { plataforma_id: 'CONV', paso: 1 }, CONI).paso, 1);
  assert.equal(D.getDepto(db, {}, CONI).plataformas.find((p) => p.id === 'GDE').paso, 2);
  assert.equal(D.getDepto(db, {}, HER).plataformas.find((p) => p.id === 'GI').soy_jefatura, true);
  assert.equal(D.getDepto(db, {}, HER).plataformas.find((p) => p.id === 'GDE').soy_jefatura, false);
});

test('entregas: la jefatura de la plataforma sube el link y la del departamento la recibe', () => {
  const db = conDuenas_(db_());
  const gde = D.getDepto(db, {}, CONI).plataformas.find((p) => p.id === 'GDE');
  const e = gde.entregas[0];
  assert.equal(D.guardarEntrega(db, { entrega_id: e.entrega_id, enlace: 'https://drive/x' }, HER)._forbidden, true);
  assert.equal(D.guardarEntrega(db, { entrega_id: e.entrega_id, enlace: 'ftp://x' }, CAM)._validationError, true);
  assert.equal(D.guardarEntrega(db, { entrega_id: e.entrega_id, enlace: 'https://drive/x' }, CAM).ok, true);
  assert.equal(D.guardarEntrega(db, { entrega_id: e.entrega_id, recibir: true }, CATA)._forbidden, true);
  assert.equal(D.guardarEntrega(db, { entrega_id: e.entrega_id, recibir: true }, CAM)._forbidden, true);
  assert.equal(D.guardarEntrega(db, { entrega_id: e.entrega_id, recibir: true }, CONI).ok, true);
  const y = D.getDepto(db, {}, CONI);
  assert.equal(y.plataformas.find((p) => p.id === 'GDE').entregas[0].estado, 'RECIBIDA');
  assert.equal(y.resumen.entregas_recibidas, 1);
  assert.equal(D.guardarEntrega(db, { plataforma_id: 'NAV', titulo: 'Funciones en Navieras', plazo: '2027-01-15' }, HER).ok, true);
});

test('ruta y habilitación: la jefatura arma, marca la sesión y habilita con la ruta completa', () => {
  const db = conDuenas_(db_());
  assert.equal(D.guardarModuloRuta(db, { plataforma_id: 'NAV', titulo: 'Video', codigos: 'NO-EXISTE' }, HER)._validationError, true);
  assert.equal(D.guardarModuloRuta(db, { plataforma_id: 'NAV', titulo: 'Sesión' }, CAM)._forbidden, true);
  assert.equal(D.guardarModuloRuta(db, { plataforma_id: 'NAV', titulo: 'Sesión' }, CATA)._forbidden, true);
  const m = D.guardarModuloRuta(db, { plataforma_id: 'NAV', titulo: 'Operación de una nave' }, HER);
  assert.equal(m.ok, true);
  assert.match(D.habilitar(db, { plataforma_id: 'NAV', usuario_email: CATA.email }, HER).message, /Le faltan 1 módulo/);
  assert.equal(D.marcarModulo(db, { plataforma_id: 'NAV', modulo_id: m.modulo_id, usuario_email: CATA.email, hecho: true }, CATA)._forbidden, true);
  assert.equal(D.marcarModulo(db, { plataforma_id: 'NAV', modulo_id: m.modulo_id, usuario_email: CATA.email, hecho: true }, CONI).ok, true);
  assert.equal(D.habilitar(db, { plataforma_id: 'NAV', usuario_email: CATA.email }, CAM)._forbidden, true);
  assert.equal(D.habilitar(db, { plataforma_id: 'NAV', usuario_email: CATA.email }, HER).nivel, 'HABILITADA');
  const cata = D.getDepto(db, {}, CATA);
  assert.equal(cata.equipo.length, 1, 'la practicante solo se ve a sí misma');
  assert.equal(cata.equipo[0].niveles.find((n) => n.plataforma === 'NAV').nivel, 'HABILITADA');
  assert.equal(D.marcarModulo(db, { plataforma_id: 'NAV', modulo_id: m.modulo_id, usuario_email: CATA.email, hecho: false }, CONI).ok, true);
  assert.equal(D.getDepto(db, {}, HER).plataformas.find((p) => p.id === 'NAV').ruta.personas.find((p) => p.usuario_email === CATA.email).hechos, 0);
  assert.equal(D.guardarModuloRuta(db, { plataforma_id: 'CONV', titulo: 'Montaje de una convención' }, CONI).ok, true, 'la jefatura del departamento arma la ruta de cualquier plataforma');
});

test('procedimiento: la practicante propone, la jefatura aprueba; lo propuesto no lo ven las demás practicantes', () => {
  const db = conDuenas_(db_());
  D.guardarMiembro(db, { usuario_email: CARO.email, rol: 'PRACTICANTE' }, CONI);
  const r = D.guardarProcedimiento(db, { plataforma_id: 'GI', titulo: 'Cómo se abre una obra', contenido: '1) … 2) …' }, CATA);
  assert.equal(r.estado, 'PROPUESTO');
  assert.equal(D.getDepto(db, {}, CARO).plataformas.find((p) => p.id === 'GI').procedimientos.length, 0);
  assert.equal(D.getDepto(db, {}, CONI).resumen.procedimientos_por_aprobar, 1);
  assert.equal(D.guardarProcedimiento(db, { proc_id: r.proc_id, aprobar: true }, CAM)._forbidden, true);
  assert.equal(D.guardarProcedimiento(db, { proc_id: r.proc_id, aprobar: true }, HER).ok, true);
  assert.equal(D.getDepto(db, {}, CARO).plataformas.find((p) => p.id === 'GI').procedimientos[0].estado, 'APROBADO');
  assert.equal(D.guardarProcedimiento(db, { proc_id: r.proc_id, titulo: 'X' }, CARO)._forbidden, true);
  assert.equal(D.guardarProcedimiento(db, { plataforma_id: 'GDE', titulo: 'Alta de un cliente', contenido: '1) …' }, CONI).estado, 'APROBADO');
});

test('tareas y bitácora: la jefatura del departamento asigna y revisa; cada practicante marca y escribe lo suyo', () => {
  const db = db_();
  assert.equal(D.guardarTarea(db, { usuario_email: CATA.email, titulo: 'Revisar 3 clientes' }, CATA)._forbidden, true);
  assert.equal(D.guardarTarea(db, { usuario_email: CATA.email, titulo: 'Revisar 3 clientes' }, HER)._forbidden, true);
  const t = D.guardarTarea(db, { usuario_email: CATA.email, titulo: 'Revisar 3 clientes', plataforma_id: 'GDE' }, CONI);
  assert.equal(D.guardarTarea(db, { tarea_id: t.tarea_id, hecha: true }, CATA).ok, true);
  assert.equal(D.getDepto(db, {}, CATA).tareas[0].hecha, true);
  assert.equal(D.guardarBitacora(db, { texto: 'corto' }, CATA)._validationError, true);
  const b = D.guardarBitacora(db, { texto: 'Registré una charla AST: tablet, obra, asistentes y firma.', plataforma_id: 'GI' }, CATA);
  assert.equal(D.guardarBitacora(db, { texto: 'Pasos de algo que hice hoy en GDE.' }, HER)._forbidden, true);
  assert.equal(D.getDepto(db, {}, CONI).resumen.bitacora_por_revisar, 1);
  assert.equal(D.guardarBitacora(db, { bit_id: b.bit_id, revisar: true, comentario: 'Bien' }, CONI).ok, true);
  assert.equal(D.getDepto(db, {}, CATA).bitacora[0].estado, 'REVISADA');
});

test('nota interna: 70 % evaluaciones + 30 % jefatura', () => {
  assert.equal(D.notaDePct_(100), 7);
  assert.equal(D.notaDePct_(60), 4);
  assert.equal(D.notaDePct_(0), 1);
  const db = db_();
  assert.equal(D.guardarNota(db, { usuario_email: CATA.email, nota: 8 }, CONI)._validationError, true);
  assert.equal(D.guardarNota(db, { usuario_email: CATA.email, nota: '6,5' }, CATA)._forbidden, true);
  assert.equal(D.guardarNota(db, { usuario_email: CATA.email, nota: '6,5' }, CONI).ok, true);
  const c = D.getDepto(db, {}, CONI).equipo.find((e) => e.usuario_email === CATA.email);
  assert.equal(c.nota_jefatura, 6.5);
  assert.equal(c.nota_final, null, 'sin evaluaciones rendidas todavía no hay nota final');
});

test('migración: 4 partes por cliente; completo cuando están las 4', () => {
  const db = db_();
  agregarFila_(db, 'PLAT_CLIENTES', { cliente_id: 'c1', rut: '76546752-7', nombre: 'Cliente Uno', estado: 'PENDIENTE', activo: true });
  agregarFila_(db, 'PLAT_CLIENTES', { cliente_id: 'c2', rut: '', nombre: 'No aplica', estado: 'NO_APLICA', activo: true });
  assert.equal(D.getDepto(db, {}, CONI).migracion.total, 1);
  assert.equal(D.guardarMigracion(db, { cliente_id: 'c1', parte: 'empresa', lista: true }, GER)._forbidden, true);
  ['empresa', 'trabajadores', 'documentos'].forEach((k) => D.guardarMigracion(db, { cliente_id: 'c1', parte: k, lista: true }, CATA));
  assert.equal(D.getDepto(db, {}, CONI).migracion.en_curso, 1);
  assert.equal(D.guardarMigracion(db, { cliente_id: 'c1', parte: 'usuarios', lista: true }, CATA).completo, true);
  assert.equal(D.getDepto(db, {}, CONI).resumen.clientes_completos, 1);
});

// Fase 1 (20-12): «Hoy» junta lo que espera la decisión de cada quien, con la acción para
// resolverlo, las alertas que el sistema detecta solo y los próximos plazos.
test('Hoy: bandeja, alertas y plazos según el rol', () => {
  D._fijarReloj(() => Date.parse('2026-12-22T15:00:00Z'));
  try {
    const db = conDuenas_(db_());
    const gde = D.getDepto(db, {}, CONI).plataformas.find((p) => p.id === 'GDE');
    const ent = gde.entregas[0];
    // Camila (jefatura de GDE) tiene por subir las entregas de su plataforma, no las de GI.
    let h = D.getDepto(db, {}, CAM).hoy;
    assert.ok(h.bandeja.length >= 6);
    assert.ok(h.bandeja.every((x) => x.tipo === 'SUBIR' && x.plataforma === 'GDE'));
    assert.ok(h.plazos.every((z) => z.plataforma === 'GDE'));
    // Sube una: a Constanza le aparece para recibir, con su enlace.
    assert.equal(D.guardarEntrega(db, { entrega_id: ent.entrega_id, enlace: 'https://drive.google.com/x' }, CAM).ok, true);
    h = D.getDepto(db, {}, CONI).hoy;
    const rec = h.bandeja.find((x) => x.tipo === 'RECIBIR');
    assert.equal(rec.ref, ent.entrega_id);
    assert.equal(rec.enlace, 'https://drive.google.com/x');
    // La practicante sin nota de jefatura aparece para poner nota; sin bitácora, en alertas.
    assert.ok(h.bandeja.some((x) => x.tipo === 'NOTA' && x.ref === CATA.email));
    assert.ok(h.alertas.some((a) => /Catalina todavía no escribe en la bitácora/.test(a.texto)));
    // Las entregas que vencen el 23-12 (en 1 día) son alerta; los plazos van ordenados.
    assert.ok(h.alertas.some((a) => a.tono === 'alerta' && /vence el 23-12/.test(a.texto)));
    assert.deepEqual(h.plazos.map((z) => z.fecha), h.plazos.map((z) => z.fecha).slice().sort());
    // Recibida: sale de la bandeja.
    assert.equal(D.guardarEntrega(db, { entrega_id: ent.entrega_id, recibir: true }, CONI).ok, true);
    assert.equal(D.getDepto(db, {}, CONI).hoy.bandeja.some((x) => x.tipo === 'RECIBIR'), false);
    // Al vencer, la alerta pasa a crítica.
    D._fijarReloj(() => Date.parse('2026-12-24T15:00:00Z'));
    assert.ok(D.getDepto(db, {}, CONI).hoy.alertas.some((a) => a.tono === 'critico' && /venció el 23-12/.test(a.texto)));
    // La practicante no tiene bandeja ni alertas del departamento.
    const hp = D.getDepto(db, {}, CATA).hoy;
    assert.equal(hp.bandeja.length, 0);
    assert.equal(hp.alertas.length, 0);
  } finally { D._fijarReloj(null); }
});

test('las entregas sembradas antes del cambio de roles dejan de decir «encargada»', () => {
  const db = db_();
  D.getDepto(db, {}, CONI);
  const fila = leerFilas_(db, 'DP_ENTREGAS', COLUMNAS.DP_ENTREGAS)[0];
  actualizarFilaPorId_(db, 'DP_ENTREGAS', 'entrega_id', fila.entrega_id, { titulo: 'Lista de funciones de la encargada en GDE' });
  const titulos = D.getDepto(db, {}, CONI).plataformas.flatMap((p) => p.entregas.map((e) => e.titulo));
  assert.ok(titulos.includes('Lista de funciones del departamento en GDE'));
  assert.equal(titulos.some((t) => /encargada/i.test(t)), false);
});

// --- Fase 2 (20-12): ficha de persona, Mi ruta y jefaturas desde la ficha de la plataforma -------
test('fase 2: las acciones nuevas están en el router', () => {
  ['guardarObservacionDepto', 'getMiRutaDepto'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});

test('fase 2: observaciones de práctica — las escriben las jefaturas; Dirección las lee; la practicante no', () => {
  const db = conDuenas_(db_());
  assert.equal(D.guardarObservacion(db, { usuario_email: CATA.email, texto: 'Buena disposición con los clientes.' }, CONI).ok, true);
  assert.equal(D.guardarObservacion(db, { usuario_email: CATA.email, texto: 'Ordena bien los documentos.' }, CAM).ok, true);
  assert.equal(D.guardarObservacion(db, { usuario_email: CATA.email, texto: 'Algo' }, CATA)._forbidden, true);
  assert.equal(D.guardarObservacion(db, { usuario_email: CATA.email, texto: 'Algo' }, GER)._forbidden, true);
  assert.equal(D.guardarObservacion(db, { usuario_email: CATA.email, texto: '  ' }, CONI)._validationError, true);
  assert.equal(D.guardarObservacion(db, { usuario_email: CONI.email, texto: 'Algo' }, CONI)._validationError, true);
  assert.equal(D.guardarObservacion(db, { usuario_email: HER.email, texto: 'Algo' }, CONI)._validationError, true, 'a las jefaturas no se las observa');
  const ficha = D.getDepto(db, {}, CONI).equipo.find((e) => e.usuario_email === CATA.email);
  assert.equal(ficha.observaciones.length, 2);
  assert.equal(D.getDepto(db, {}, GER).equipo.find((e) => e.usuario_email === CATA.email).observaciones.length, 2);
  assert.equal(D.getDepto(db, {}, CATA).equipo.find((e) => e.usuario_email === CATA.email).observaciones, null);
  const deConi = ficha.observaciones.find((o) => o.por_email === CONI.email);
  assert.equal(deConi.por_nombre, 'Constanza');
  assert.equal(D.guardarObservacion(db, { obs_id: deConi.obs_id }, CAM)._forbidden, true, 'Camila no borra lo que escribió Constanza');
  assert.equal(D.guardarObservacion(db, { obs_id: deConi.obs_id }, CONI).ok, true);
  assert.equal(D.getDepto(db, {}, CONI).equipo.find((e) => e.usuario_email === CATA.email).observaciones.length, 1);
});

test('fase 2: la semana de cada persona cuenta sus tareas y su bitácora', () => {
  const db = db_();
  const t = D.guardarTarea(db, { usuario_email: CATA.email, titulo: 'Revisar 3 clientes' }, CONI);
  D.guardarTarea(db, { usuario_email: CATA.email, titulo: 'Más adelante', fecha: '2099-01-05' }, CONI);
  D.guardarTarea(db, { tarea_id: t.tarea_id, hecha: true }, CATA);
  D.guardarBitacora(db, { texto: 'Registré una charla AST: tablet, obra, asistentes y firma.', plataforma_id: 'GI' }, CATA);
  const s = D.getDepto(db, {}, CONI).equipo.find((e) => e.usuario_email === CATA.email).semana;
  assert.equal(s.tareas_total, 1, 'la tarea de 2099 no es de esta semana');
  assert.equal(s.tareas_hechas, 1);
  assert.equal(s.bitacora, 1);
  assert.ok(s.desde <= s.hasta);
});

test('fase 2: quien queda como jefatura de una plataforma entra solo al módulo; a quien ya está no se le cambia el rol', () => {
  const db = db_();
  D.getDepto(db, {}, CONI);
  assert.equal(D.getDepto(db, {}, OTRO)._forbidden, true);
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'CONV', jefaturas: [OTRO.email], nombres: { [OTRO.email]: 'Lisseth' } }, CONI).ok, true);
  const x = D.getDepto(db, {}, OTRO);
  assert.equal(x.yo.rol, 'JEFATURA');
  assert.equal(x.yo.nombre, 'Lisseth');
  assert.equal(x.plataformas.find((p) => p.id === 'CONV').soy_jefatura, true);
  assert.equal(x.plataformas.find((p) => p.id === 'GDE').soy_jefatura, false);
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'CONV', jefaturas: [OTRO.email, CATA.email] }, CONI).ok, true);
  assert.equal(D.getDepto(db, {}, CATA).yo.rol, 'PRACTICANTE');
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'CONV', jefaturas: [CARO.email] }, HER)._forbidden, true, 'solo la jefatura del departamento asigna');
});

test('fase 2: Mi ruta — la practicante tiene su ruta en el módulo; Mi formación muestra la misma cuenta', () => {
  const db = db_();
  const x = D.getDepto(db, {}, CATA);
  assert.ok(Array.isArray(x.mi_ruta) && x.mi_ruta.length > 0);
  const gde = x.mi_ruta.find((p) => p.plataforma_id === 'GDE');
  assert.ok(gde.total > 0 && gde.modulos.length > 0);
  assert.equal(gde.nivel, 'FORMACION');
  assert.equal(D.getDepto(db, {}, CONI).mi_ruta, null, 'la jefatura del departamento no hace la ruta');
  const r = D.getMiRuta(db, {}, CATA);
  assert.equal(r.en_ruta, true);
  assert.equal(r.plataformas.find((p) => p.plataforma_id === 'GDE').total, gde.total);
  assert.equal(r.plataformas[0].modulos, undefined, 'para la Biblioteca basta el avance');
  assert.equal(D.getMiRuta(db, {}, OTRO).en_ruta, false);
  assert.equal(D.getMiRuta(db, {}, CONI).en_ruta, false);
});

test('fase 2: los videos de la ruta se pueden mirar aunque la Biblioteca no los muestre', () => {
  const db = db_();
  const B = require('../logica/biblioteca');
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm2', codigo: 'INT-09', titulo: 'Proceso interno', empresa: 'Interno', estado: 'INTERNO', activa: true,
    link: 'https://drive.google.com/file/d/abcdefghijklmnop/view', duracion: '1:00' });
  assert.equal(B.marcarVisto(db, { material_id: 'm2' }, CATA)._forbidden, true, 'lo interno es restringido');
  D.getDepto(db, {}, CONI);
  assert.equal(D.guardarModuloRuta(db, { plataforma_id: 'GDE', titulo: 'Proceso interno', codigos: 'INT-09' }, CONI).ok, true);
  assert.notEqual(B.marcarVisto(db, { material_id: 'm2' }, CATA)._forbidden, true);
  assert.notEqual(B.progresoVideo(db, { material_id: 'm2', segundos: 15 }, CATA)._forbidden, true);
  assert.equal(B.marcarVisto(db, { material_id: 'm2' }, OTRO)._forbidden, true, 'quien no está en el departamento sigue sin verlo');
  const mod = D.getDepto(db, {}, CATA).mi_ruta.find((p) => p.plataforma_id === 'GDE').modulos.find((m) => m.titulo === 'Proceso interno');
  assert.equal(mod.videos[0].codigo, 'INT-09');
  assert.equal(mod.videos[0].nivel, 'ABIERTO');
  assert.equal(mod.videos[0].segundos, 15);
  assert.match(mod.videos[0].vista_previa, /\/preview$/);
});

// --- Fase 3 (20-12-2026): plantillas, fechas meta e informe semanal ---------------------------
test('fase 3: crear con plantilla deja entregas, metas y (al copiar) la ruta sin videos', () => {
  const db = db_(); conDuenas_(db);
  const r1 = D.guardarPlataforma(db, { nombre: 'Ceres', responsable: 'Hernán', plantilla: 'estandar' }, CONI);
  assert.equal(r1.entregas, 5);
  const d = D.getDepto(db, {}, CONI);
  const ceres = d.plataformas.find((p) => p.id === r1.plataforma_id);
  assert.equal(ceres.entregas.length, 5);
  assert.ok(ceres.entregas[0].titulo.includes('Ceres'));
  assert.deepEqual(Object.keys(ceres.metas), ['1', '2', '3', '4', '5']);
  // Copiar la ruta de GDE: módulos con su nombre, sin videos.
  assert.deepEqual(Object.keys(D.guardarModuloRuta(db, { plataforma_id: 'GDE', titulo: 'Qué es GDE', codigos: '' }, CONI)), ['ok', 'modulo_id']);
  const r2 = D.guardarPlataforma(db, { nombre: 'Portal Nuevo', plantilla: 'copiar:GDE' }, CONI);
  const gde = D.getDepto(db, {}, CONI).plataformas.find((p) => p.id === 'GDE');
  assert.equal(r2.modulos, gde.ruta.modulos.length);
  const tasky = D.getDepto(db, {}, CONI).plataformas.find((p) => p.id === r2.plataforma_id);
  const copia = tasky.ruta.modulos.find((m) => m.titulo === 'Qué es GDE');
  assert.ok(copia, JSON.stringify(tasky.ruta.modulos.map((m) => m.titulo)) + ' / gde: ' + JSON.stringify(gde.ruta.modulos.map((m) => m.titulo)));
  assert.ok(tasky.ruta.modulos.every((m) => m.codigos.length === 0), 'sin videos');
  assert.equal(tasky.ruta.modulos.length, gde.ruta.modulos.length);
  assert.ok(tasky.entregas.some((e) => e.titulo.includes('Portal Nuevo')), 'el nombre de la plataforma cambia en las entregas');
});

test('fase 3: fechas meta del traspaso y el informe de la semana', () => {
  const db = db_(); conDuenas_(db);
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'GDE', metas: { 1: '2026-12-31', 2: 'mañana' } }, CONI)._validationError, true);
  assert.equal(D.guardarPlataforma(db, { plataforma_id: 'GDE', metas: { 1: '2026-12-31', 3: '2027-02-15' } }, CONI).ok, true);
  const d = D.getDepto(db, {}, CONI);
  assert.deepEqual(d.plataformas.find((p) => p.id === 'GDE').metas, { 1: '2026-12-31', 3: '2027-02-15' });
  assert.ok(d.informe && Array.isArray(d.informe.hechos));
  assert.equal(D.getDepto(db, {}, CATA).informe, null, 'las practicantes no ven el informe');
  assert.ok(D.getDepto(db, {}, GER).informe, 'Dirección sí');
});
