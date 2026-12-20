'use strict';

// U2 (17-12-2026): filtro de aprobación de videos — cada video nuevo y cada versión nueva
// la revisan los revisores configurados antes de quedar para todos (logica/bibliotecaRevision.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const B = require('../logica/biblioteca');
const R = require('../logica/bibliotecaRevision');
const Api = require('../logica/bibliotecaApi');
const { ACCIONES } = require('../server/router');

const TABLAS = ['BIBLIOTECA_MATERIAL', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_ENVIOS', 'BIBLIOTECA_VERSIONES', 'BIBLIOTECA_CERTIFICADOS',
  'BIBLIOTECA_REVISIONES', 'BIBLIOTECA_REVISION_NOTAS', 'BIBLIOTECA_REVISORES', 'NOTIFICACIONES_APP', 'CONFIG_FERIADOS',
  'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const ADM = { email: 'admin@demo.cl', emails: ['admin@demo.cl'], nombre: 'Admin', rol: 'ADM' };
const MKT = { email: 'mkt@demo.cl', emails: ['mkt@demo.cl'], nombre: 'Marketing', rol: 'DEV' };
const ANA = { email: 'ana@demo.cl', emails: ['ana@demo.cl'], nombre: 'Ana Revisora', rol: 'DEV' };
const BEA = { email: 'bea@demo.cl', emails: ['bea@demo.cl'], nombre: 'Bea Revisora', rol: 'DEV' };
const PERSONAL = { email: 'personal@demo.cl', emails: ['personal@demo.cl'], nombre: 'Personal', rol: 'DEV' };

function db_() {
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  agregarFila_(db, 'CI_MIEMBROS', { miembro_id: 'm1', depto: 'MARKETING', usuario_email: 'mkt@demo.cl', rol: 'REGISTRA', activa: true });
  [['admin', 'Admin', 'ADM'], ['mkt', 'Marketing', 'DEV'], ['ana', 'Ana Revisora', 'DEV'], ['bea', 'Bea Revisora', 'DEV'], ['personal', 'Personal', 'DEV']]
    .forEach(([u, n, rol], i) => agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c' + i, usuario: u, nombre: n, emails: JSON.stringify([u + '@demo.cl']), rol, activo: true }));
  // Un video publicado de antes (D8: queda aprobado tal como está).
  B.guardarMaterial(db, { codigo: 'GDE-13', titulo: 'Presentación para mandantes', empresa: 'GDE', estado: 'VIGENTE', duracion: '1:00', link: 'https://drive.google.com/file/d/VIEJOVIEJOVIEJO13/view' }, MKT);
  return db;
}
function material_(db, codigo) { return leerFilas_(db, 'BIBLIOTECA_MATERIAL', COLUMNAS.BIBLIOTECA_MATERIAL).find((m) => m.codigo === codigo); }
function avisos_(db, email) { return leerFilas_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP).filter((n) => n.destinatario_email === email); }
function codigos_(db, ctx) { return B.getBiblioteca(db, {}, ctx).materiales.map((m) => m.codigo); }
function revisoresAnaYBea_(db) {
  return R.guardarRevisores(db, { revisores: [{ email: 'ana@demo.cl', empresa: '' }, { email: 'bea@demo.cl', empresa: 'GDE' }] }, ADM);
}

test('U2: sin revisores no hay filtro; los revisores los elige quien administra', () => {
  const db = db_();
  const r = B.guardarMaterial(db, { codigo: 'GDE-20', titulo: 'Video sin filtro', empresa: 'GDE', estado: 'VIGENTE', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA20/view' }, MKT);
  assert.equal(r.en_revision, undefined, 'sin revisores se publica directo, como antes');
  assert.ok(codigos_(db, PERSONAL).includes('GDE-20'));
  assert.equal(R.guardarRevisores(db, { revisores: [{ email: 'ana@demo.cl' }] }, PERSONAL)._forbidden, true);
  assert.equal(R.guardarRevisores(db, { revisores: [{ email: 'nadie@demo.cl' }] }, ADM)._validationError, true);
  assert.deepEqual(revisoresAnaYBea_(db), { agregados: 2, quitados: 0, total: 2 });
  const cfg = R.getRevisores(db, {}, ADM);
  assert.deepEqual(cfg.revisores.map((x) => [x.nombre, x.empresa]), [['Ana Revisora', ''], ['Bea Revisora', 'GDE']]);
  // Guardar de nuevo la lista sin Bea la deja inactiva (no se borra).
  assert.deepEqual(R.guardarRevisores(db, { revisores: [{ email: 'ana@demo.cl', empresa: '' }] }, ADM), { agregados: 0, quitados: 1, total: 1 });
  assert.equal(leerFilas_(db, 'BIBLIOTECA_REVISORES', COLUMNAS.BIBLIOTECA_REVISORES).length, 2);
});

test('U2: un video nuevo queda en revisión — solo lo ven quien administra y sus revisores, y no cuenta ni sale por la API', () => {
  const db = db_();
  revisoresAnaYBea_(db);
  const r = B.guardarMaterial(db, { codigo: 'GDE-21', titulo: 'Video nuevo GDE', empresa: 'GDE', estado: 'VIGENTE', duracion: '0:30', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA21/view' }, MKT);
  assert.equal(r.en_revision, true);
  assert.deepEqual(r.revisores, ['Ana Revisora', 'Bea Revisora']);
  assert.equal(material_(db, 'GDE-21').revision, 'EN_REVISION');
  // Quién lo ve.
  assert.ok(!codigos_(db, PERSONAL).includes('GDE-21'), 'el personal no lo ve');
  const deAna = B.getBiblioteca(db, {}, ANA);
  const visto = deAna.materiales.find((m) => m.codigo === 'GDE-21');
  assert.equal(visto.en_revision, 'EN_REVISION', 'la revisora lo ve, marcado');
  assert.equal(deAna.contador.total, 1, 'no entra al contador mientras está en revisión');
  assert.deepEqual([deAna.revision.activa, deAna.revision.soy_revisor, deAna.revision.pendientes], [true, true, 1]);
  assert.ok(codigos_(db, MKT).includes('GDE-21'), 'quien administra lo ve');
  // El resto de SIGSO (Evaluaciones, Plataformas, API de videos) no lo ve.
  assert.ok(!B.materiales_(db).some((m) => m.codigo === 'GDE-21'));
  assert.equal(Api.seComparte_(material_(db, 'GDE-21'), true), false);
  // Avisos y Mi trabajo de cada revisora; quien lo subió no tiene nada pendiente.
  assert.equal(avisos_(db, 'ana@demo.cl').length, 1);
  assert.equal(avisos_(db, 'bea@demo.cl').length, 1);
  const tarea = R.pendientesDe(db, ANA)[0];
  assert.deepEqual([tarea.origen, tarea.estado_txt, tarea.ir.item], ['revision', 'Por revisar', 'porrevisar']);
  assert.equal(R.pendientesDe(db, MKT).length, 0);
  // La lista de Por revisar no se le muestra a quien no tiene nada que ver.
  assert.equal(R.listar(db, {}, PERSONAL).revisiones.length, 0);
  // Un video de otra empresa lo revisa solo quien revisa «todos los videos».
  const rld = B.guardarMaterial(db, { codigo: 'RLD-30', titulo: 'Video RLD', empresa: 'RLD', estado: 'VIGENTE', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA30/view' }, MKT);
  assert.deepEqual(rld.revisores, ['Ana Revisora']);
});

test('U2: comentarios con minuto, una observación lo devuelve, se reenvía y todos vuelven a aprobar; ADM puede aprobar en lugar de alguien', () => {
  const db = db_();
  revisoresAnaYBea_(db);
  B.guardarMaterial(db, { codigo: 'GDE-22', titulo: 'Video a corregir', empresa: 'GDE', estado: 'VIGENTE', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA22/view' }, MKT);
  const id = R.listar(db, {}, ANA).revisiones[0].revision_id;
  assert.equal(R.comentar(db, { revision_id: id, texto: 'Ojo con el logo', minuto: '45' }, ANA)._validationError, true, 'el minuto va como 0:45');
  assert.equal(R.comentar(db, { revision_id: id, texto: 'Ojo con el logo', minuto: '0:45' }, ANA).comentado, true);
  assert.equal(R.comentar(db, { revision_id: id, texto: 'Nada' }, PERSONAL)._forbidden, true);
  // Observar exige decir qué corregir.
  assert.equal(R.decidir(db, { revision_id: id, decision: 'OBSERVAR' }, ANA)._validationError, true);
  assert.equal(R.decidir(db, { revision_id: id, decision: 'OBSERVAR', texto: 'En 0:45 dice RLD y es GDE', minuto: '0:45' }, ANA).estado, 'OBSERVADO');
  assert.equal(material_(db, 'GDE-22').revision, 'OBSERVADO');
  assert.ok(avisos_(db, 'mkt@demo.cl').some((n) => /Observaron/.test(n.titulo)), 'quien lo subió recibe el aviso');
  assert.equal(R.pendientesDe(db, MKT)[0].estado_txt, 'Observado');
  assert.equal(R.decidir(db, { revision_id: id, decision: 'APROBAR' }, BEA)._validationError, true, 'observado: no se decide hasta que lo reenvíen');
  // Solo quien lo subió (o quien administra) lo reenvía: ronda 2, todos de nuevo.
  assert.equal(R.reenviar(db, { revision_id: id }, ANA)._forbidden, true);
  assert.deepEqual(R.reenviar(db, { revision_id: id, texto: 'Logo corregido' }, MKT), { estado: 'EN_REVISION', ronda: 2 });
  assert.equal(R.decidir(db, { revision_id: id, decision: 'APROBAR' }, ANA).faltan, 1);
  assert.equal(R.decidir(db, { revision_id: id, decision: 'APROBAR' }, ANA)._validationError, true, 'no decide dos veces en la ronda');
  assert.ok(!codigos_(db, PERSONAL).includes('GDE-22'), 'con una aprobación pendiente sigue oculto');
  // Aprobar en lugar de otro: solo ADM o super admin, y queda escrito.
  assert.equal(R.decidir(db, { revision_id: id, decision: 'APROBAR', en_lugar_de: 'bea@demo.cl' }, MKT)._forbidden, true);
  const fin = R.decidir(db, { revision_id: id, decision: 'APROBAR', en_lugar_de: 'bea@demo.cl', texto: 'Bea está de vacaciones' }, ADM);
  assert.equal(fin.estado, 'APROBADO');
  assert.equal(fin.publicado, true);
  assert.equal(material_(db, 'GDE-22').revision, '');
  assert.ok(codigos_(db, PERSONAL).includes('GDE-22'), 'publicado: lo ven todos');
  const deP = B.getBiblioteca(db, {}, PERSONAL);
  assert.equal(deP.materiales.find((m) => m.codigo === 'GDE-22').reciente, true, 'cuenta como nuevo desde que se publica');
  assert.equal(deP.contador.total, 2);
  assert.ok(avisos_(db, 'personal@demo.cl').some((n) => /Video nuevo/.test(n.titulo)), 'se avisa al equipo');
  // El registro queda: comentario, observación, reenvío, aprobaciones.
  const r = R.listar(db, {}, ADM).revisiones.find((x) => x.revision_id === id);
  assert.deepEqual(r.notas.map((n) => n.tipo), ['COMENTARIO', 'OBSERVADO', 'REENVIADO', 'APROBADO', 'APROBADO_ADM']);
  assert.equal(r.notas[1].minuto, '0:45');
  assert.equal(r.notas[4].en_lugar_de, 'Bea Revisora');
  assert.deepEqual(r.revisores.map((x) => [x.estado, x.por_adm]), [['APROBADO', false], ['APROBADO', true]]);
});

test('U2: una versión nueva se revisa antes; mientras, se ve la anterior; al aprobarse se aplica con su link', () => {
  const db = db_();
  revisoresAnaYBea_(db);
  const m = material_(db, 'GDE-13');
  const r = B.registrarVersion(db, { material_id: m.material_id, cambios: 'Logo nuevo', duracion: '1:10', link: 'https://drive.google.com/file/d/NUEVONUEVONUEV13/view' }, MKT);
  assert.equal(r.en_revision, true);
  assert.equal(r.numero, 2);
  // Sigue igual para todos.
  const antes = B.getBiblioteca(db, {}, PERSONAL).materiales.find((x) => x.codigo === 'GDE-13');
  assert.deepEqual([antes.version, antes.duracion, antes.link.includes('VIEJO')], [1, '1:00', true]);
  assert.deepEqual(B.getBiblioteca(db, {}, ANA).materiales.find((x) => x.codigo === 'GDE-13').version_en_revision, { estado: 'EN_REVISION', numero: 2 });
  assert.equal(B.registrarVersion(db, { material_id: m.material_id, cambios: 'Otra' }, MKT)._validationError, true, 'una versión en revisión a la vez');
  const id = R.listar(db, {}, ANA).revisiones[0].revision_id;
  assert.ok(R.listar(db, {}, ANA).revisiones[0].link.includes('NUEVO'), 'los revisores ven el archivo nuevo');
  R.decidir(db, { revision_id: id, decision: 'APROBAR' }, ANA);
  assert.equal(R.decidir(db, { revision_id: id, decision: 'APROBAR' }, BEA).estado, 'APROBADO');
  const despues = B.getBiblioteca(db, {}, PERSONAL).materiales.find((x) => x.codigo === 'GDE-13');
  assert.deepEqual([despues.version, despues.duracion, despues.link.includes('NUEVO')], [2, '1:10', true]);
});

test('U2: descartar, plazo de 2 días hábiles y recordatorio diario sin repetir', () => {
  const db = db_();
  revisoresAnaYBea_(db);
  B.guardarMaterial(db, { codigo: 'GDE-23', titulo: 'Video a descartar', empresa: 'GDE', estado: 'VIGENTE', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA23/view' }, MKT);
  const id = R.listar(db, {}, MKT).revisiones[0].revision_id;
  assert.equal(R.descartar(db, { revision_id: id }, ANA)._forbidden, true);
  assert.equal(R.descartar(db, { revision_id: id }, MKT).estado, 'DESCARTADO');
  assert.deepEqual([material_(db, 'GDE-23').estado, material_(db, 'GDE-23').revision], ['RETIRADO', '']);
  // Plazo: jueves → lunes (viernes y lunes son los 2 días hábiles); con feriado se corre.
  assert.equal(R.plazoDesde_('2026-12-17T15:00:00Z', new Set()), '2026-12-21');
  assert.equal(R.plazoDesde_('2026-12-17T15:00:00Z', new Set(['2026-12-18'])), '2026-12-22');
  // Recordatorio: una vez por día hábil a quien no ha decidido.
  B.guardarMaterial(db, { codigo: 'GDE-24', titulo: 'Video lento', empresa: 'GDE', estado: 'VIGENTE', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA24/view' }, MKT);
  const rev = R.listar(db, {}, MKT).revisiones.find((x) => x.codigo === 'GDE-24');
  R.decidir(db, { revision_id: rev.revision_id, decision: 'APROBAR' }, ANA);
  const lunes = new Date(Date.parse(rev.plazo + 'T13:00:00Z') + 86400000 * 7);
  while (lunes.getUTCDay() !== 1) lunes.setUTCDate(lunes.getUTCDate() + 1);
  assert.deepEqual(R.recordatorios(db, lunes), { avisados: 1 }, 'solo a Bea, que no ha decidido');
  assert.deepEqual(R.recordatorios(db, lunes), { avisados: 0 }, 'el mismo día no se repite');
  assert.ok(avisos_(db, 'bea@demo.cl').some((n) => /Recordatorio/.test(n.titulo)));
  assert.ok(avisos_(db, 'mkt@demo.cl').some((n) => /Falta revisión/.test(n.titulo)), 'quien lo subió sabe quién falta');
});

test('U2: las acciones están en el router', () => {
  ['getRevisionesBiblioteca', 'comentarRevisionBiblioteca', 'decidirRevisionBiblioteca', 'reenviarRevisionBiblioteca', 'sumarRevisorBiblioteca',
    'descartarRevisionBiblioteca', 'getRevisoresBiblioteca', 'guardarRevisoresBiblioteca'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});

// Fase 3 (20-12-2026): regla acordada — aprueba la jefatura de la plataforma (basta una) + Lisseth o
// Camila (los revisores de «todos los videos»; basta una).
test('fase 3: jefatura de la plataforma + una de las revisoras generales publica el video', () => {
  const db = db_();
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c9', usuario: 'cami', nombre: 'Cami General', emails: JSON.stringify(['cami@demo.cl']), rol: 'DEV', activo: true });
  R.guardarRevisores(db, { revisores: [{ email: 'ana@demo.cl', empresa: '' }, { email: 'cami@demo.cl', empresa: '' }, { email: 'bea@demo.cl', empresa: 'GDE' }] }, ADM);
  const r = B.guardarMaterial(db, { codigo: 'GDE-30', titulo: 'Video regla', empresa: 'GDE', estado: 'VIGENTE', duracion: '0:30', link: 'https://drive.google.com/file/d/AAAAAAAAAAAAAA30/view' }, MKT);
  assert.equal(r.en_revision, true);
  const rev = leerFilas_(db, 'BIBLIOTECA_REVISIONES', COLUMNAS.BIBLIOTECA_REVISIONES).find((x) => x.codigo === 'GDE-30');
  assert.deepEqual(JSON.parse(rev.grupos), { 'ana@demo.cl': 'GENERAL', 'cami@demo.cl': 'GENERAL', 'bea@demo.cl': 'PLATAFORMA' });
  // Ana (general) aprueba: Cami ya no hace falta, pero falta la jefatura de GDE.
  const a1 = R.decidir(db, { revision_id: rev.revision_id, decision: 'APROBAR' }, { email: 'ana@demo.cl', emails: ['ana@demo.cl'], rol: 'DEV' });
  assert.deepEqual(a1, { estado: 'EN_REVISION', faltan: 1 });
  const cami = R.decidir(db, { revision_id: rev.revision_id, decision: 'APROBAR' }, { email: 'cami@demo.cl', emails: ['cami@demo.cl'], rol: 'DEV' });
  assert.equal(cami._validationError, true, 'a Cami ya no le hace falta aprobar');
  assert.ok(!R.pendientesDe(db, { email: 'cami@demo.cl', emails: ['cami@demo.cl'] }).length, 'Cami ya no lo tiene en Mi trabajo');
  assert.ok(!codigos_(db, PERSONAL).includes('GDE-30'), 'todavía no se publica');
  // La jefatura de GDE aprueba: se publica.
  const a2 = R.decidir(db, { revision_id: rev.revision_id, decision: 'APROBAR' }, BEA);
  assert.equal(a2.estado, 'APROBADO');
  assert.ok(codigos_(db, PERSONAL).includes('GDE-30'));
});
