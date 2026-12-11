'use strict';

/**
 * Minutas de reunión (Calidad › Reuniones › Minutas): compromisos que son
 * tareas reales y se marcan solos, nombres libres marcados a mano, «por
 * definir» sin tarea hasta tener fecha, permisos e importación.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const M = require('../logica/minutas');

const SGC = { email: 'luis@homepymes.cl', rol: 'DEV', modulos: [] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const ANA = 'ana@homepymes.cl';

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'SGC_ROLES', { rol_id: 'R1', usuario_email: SGC.email, rol_sgc: 'ENCARGADO_SGC', activo: true });
  [[ANA, 'Ana Pérez'], [SGC.email, 'Luis Cesar'], [OTRA.email, 'Otra Persona']].forEach(([e, n], i) => agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true }));
  return db;
}
function actividad(db, id) { return leerFilas_(db, 'ACTIVIDADES', COLUMNAS.ACTIVIDADES).find((a) => a.actividad_id === id); }

test('crear: correlativo MIN-AAAA-NN y solo quien gestiona', () => {
  const db = crearDb();
  assert.ok(M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01' }, OTRA)._forbidden);
  assert.ok(M.crear(db, { fecha: '2026-12-01' }, SGC)._validationError);
  const a = M.crear(db, { titulo: 'Cierre de año', fecha: '2026-12-01' }, SGC);
  const b = M.crear(db, { titulo: 'Otra', fecha: '2026-12-04' }, SGC);
  assert.equal(a.correlativo, 'MIN-2026-01');
  assert.equal(b.correlativo, 'MIN-2026-02');
  const v = M.obtener(db, { minuta_id: a.minuta_id }, SGC);
  assert.equal(v.sesiones.length, 1, 'sin sesiones se crea la reunión base');
});

test('compromiso con cuenta y fecha → tarea en Mi trabajo; al terminarla la minuta lo marca hecho con su fecha', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre de año', fecha: '2026-12-01' }, SGC);
  const g = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Enviar matriz', responsables: [{ email: ANA }, { nombre: 'Valeria' }], fecha_limite: '2026-12-10' }, SGC);
  assert.ok(g.actividad_id, g.aviso);
  const a = actividad(db, g.actividad_id);
  assert.equal(a.responsable_email, ANA);
  assert.equal(a.sgc_origen_tipo, 'MINUTA');
  assert.match(a.descripcion, /Junto con: Valeria/);
  let v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v.compromisos[0].estado, 'PENDIENTE');
  assert.ok(M.marcarCompromiso(db, { compromiso_id: g.compromiso_id, hecho: true }, SGC)._validationError, 'con tarea no se marca a mano');
  actualizarFilaPorId_(db, 'ACTIVIDADES', 'actividad_id', g.actividad_id, { estado: 'TERMINADA', fecha_terminada: '2026-12-08T15:00:00.000Z' });
  v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v.compromisos[0].estado, 'HECHO');
  assert.equal(v.compromisos[0].hecho_en, '2026-12-08');
  assert.equal(v.avance.pct, 100);
  // La fecha de un compromiso con tarea se cambia en la tarea.
  const r = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, compromiso_id: g.compromiso_id, fecha_limite: '2026-12-20' }, SGC);
  assert.equal(r.campo, 'fecha_limite');
});

test('sin cuenta: se marca a mano; por definir: tarea recién al poner fecha', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01' }, SGC);
  const libre = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Revisar contrato', responsables: ['Diego'], fecha_limite: '2026-12-03' }, SGC);
  assert.equal(libre.actividad_id, '');
  assert.match(libre.aviso, /no tiene cuenta/);
  const pd = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Definir tramos', responsables: [{ email: ANA }], plazo_texto: 'Por definir' }, SGC);
  assert.equal(pd.actividad_id, '');
  assert.match(pd.aviso, /Sin fecha/);
  const v0 = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v0.avance.sin_fecha, 1);
  const pd2 = await M.guardarCompromiso(db, { minuta_id: m.minuta_id, compromiso_id: pd.compromiso_id, fecha_limite: '2027-01-15' }, SGC);
  assert.ok(pd2.actividad_id, 'al ponerle fecha nace la tarea');
  M.marcarCompromiso(db, { compromiso_id: libre.compromiso_id, hecho: true, fecha: '2026-12-02' }, SGC);
  const v = M.obtener(db, { minuta_id: m.minuta_id, }, SGC);
  const c = v.compromisos.find((x) => x.compromiso_id === libre.compromiso_id);
  assert.equal(c.estado, 'HECHO');
  assert.equal(c.hecho_en, '2026-12-02');
  assert.deepEqual(v.sin_cuenta.map((s) => s.nombre), ['Diego']);
});

test('vencido y permisos de lectura: quien tiene un compromiso ve esa minuta, nadie más sin rol', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01' }, SGC);
  await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Algo atrasado', responsables: ['Externo'], fecha_limite: '2020-01-01' }, SGC);
  const v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v.compromisos[0].vencido, true);
  assert.ok(M.obtener(db, { minuta_id: m.minuta_id }, { email: ANA, rol: 'DEV' })._forbidden);
  await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'De Ana', responsables: [{ email: ANA }], fecha_limite: '2027-01-10' }, SGC);
  const deAna = M.obtener(db, { minuta_id: m.minuta_id }, { email: ANA, rol: 'DEV' });
  assert.equal(deAna.puede_gestionar, false);
  assert.equal(M.listar(db, {}, { email: ANA, rol: 'DEV' }).minutas.length, 1);
});

test('conectar personas: el nombre libre pasa a su cuenta y nace la tarea', async () => {
  const db = crearDb();
  const m = M.crear(db, { titulo: 'Cierre', fecha: '2026-12-01', participantes: [{ nombre: 'Ana' }] }, SGC);
  await M.guardarCompromiso(db, { minuta_id: m.minuta_id, texto: 'Matriz', responsables: ['Ana'], fecha_limite: '2027-01-10' }, SGC);
  const v = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.deepEqual(v.sin_cuenta, [{ nombre: 'Ana', sugerido: ANA }]);
  const r = await M.vincularPersonas(db, { minuta_id: m.minuta_id, mapa: { Ana: ANA } }, SGC);
  assert.equal(r.tareas_creadas, 1);
  const v2 = M.obtener(db, { minuta_id: m.minuta_id }, SGC);
  assert.equal(v2.sin_cuenta.length, 0);
  assert.ok(v2.compromisos[0].actividad_id);
  assert.equal(v2.participantes[0].nombre, 'Ana Pérez');
});

test('importar una minuta completa con sesiones, temas y compromisos', async () => {
  const db = crearDb();
  const r = await M.importar(db, {
    minuta: { titulo: 'Cierre de año 2026', fecha: '2026-11-27', participantes: [{ nombre: 'Luis', email: SGC.email }],
      sesiones: [{ sesion_id: 's1', fecha: '2026-11-27', titulo: 'Reunión' }, { sesion_id: 's2', fecha: '2026-12-04', titulo: 'Seguimiento' }],
      temas: [{ sesion_id: 's1', titulo: 'Tema 1', cuerpo: '- uno\n- dos' }, { sesion_id: 's2', titulo: 'Tema 2' }] },
    compromisos: [
      { numero: 1, texto: 'Uno', responsables: [{ email: ANA }], fecha_limite: '2026-12-15', sesion_id: 's1' },
      { numero: 2, texto: 'Dos', responsables: ['Valeria'], plazo_texto: 'Por definir', sesion: 1 },
      { numero: 3, texto: 'Tres', responsables: ['Diego'], fecha_limite: '2026-12-01', en_curso: true }
    ]
  }, SGC);
  assert.equal(r.compromisos, 3);
  assert.equal(r.tareas_creadas, 1);
  const v = M.obtener(db, { minuta_id: r.minuta_id }, SGC);
  assert.equal(v.temas.length, 2);
  assert.equal(v.compromisos[1].sesion_id, 's2');
  assert.equal(v.compromisos[2].estado, 'EN_CURSO');
  assert.deepEqual(v.compromisos.map((c) => c.numero), [1, 2, 3]);
});

test('plantilla «Capítulo de podcast»: 25 pasos con fecha desde la grabación, tareas por rol y «Por asignar» sin persona', async () => {
  const db = crearDb();
  assert.ok(M.plantillas(db, {}, OTRA)._forbidden);
  const pl = M.plantillas(db, {}, SGC);
  const pod = pl.plantillas.find((p) => p.id === 'podcast');
  assert.equal(pod.pasos, 25);
  assert.ok(pod.roles.some((r) => r.clave === 'anfitrion'));
  assert.ok(!pod.roles.some((r) => r.clave === 'comercial'), 'sin rol comercial: viaja como derivación');
  assert.ok((await M.crearDesdePlantilla(db, { plantilla: 'podcast', fecha: '2027-03-15' }, SGC))._validationError, 'falta el invitado');
  const r = await M.crearDesdePlantilla(db, {
    plantilla: 'podcast', fecha: '2027-03-15', invitado: 'Juan Soto', empresa: 'Constructora Sur',
    roles: { produccion: { email: ANA }, entrevistador: 'Felipe Álvarez', anfitrion: { email: ANA } }
  }, SGC);
  assert.ok(r.minuta_id, JSON.stringify(r));
  assert.equal(r.compromisos, 25);
  const v = M.obtener(db, { minuta_id: r.minuta_id }, SGC);
  assert.equal(v.titulo, 'Podcast · Juan Soto');
  assert.deepEqual(v.sesiones.map((s) => s.titulo), ['Preparación', 'Grabación', 'Seguimiento']);
  const primero = v.compromisos[0];
  assert.equal(primero.fecha_limite, '2027-02-22', 'G−21');
  assert.equal(primero.responsables[0].email, ANA);
  assert.ok(primero.actividad_id, 'con cuenta → tarea');
  const ultimo = v.compromisos[24];
  assert.equal(ultimo.fecha_limite, '2027-05-14', 'G+60');
  assert.equal(ultimo.responsables[0].email, ANA, 'el cierre con comercial lo hace producción');
  assert.ok(/derivación/.test(ultimo.texto));
  const despedida = v.compromisos.find((c) => /^Despedir/.test(c.texto));
  assert.equal(despedida.responsables.length, 2, 'anfitrión + entrevistador');
  const edicion = v.compromisos.find((c) => /editado/.test(c.texto));
  assert.equal(edicion.responsables[0].nombre, 'Por asignar · Edición');
  assert.equal(edicion.actividad_id, '', 'sin persona no hay tarea');
  assert.ok(v.sin_cuenta.some((s) => s.nombre === 'Felipe Álvarez'));
  assert.ok(!v.temas.some((t) => t.titulo === 'Ficha comercial'), 'la ficha comercial pasó a ser la derivación');
  assert.ok(r.tareas_creadas >= 10);
  // Nace con su derivación a comercial: invitado y quién la prepara.
  assert.ok(v.derivacion, 'la plantilla crea la derivación');
  assert.equal(v.derivacion.datos.invitado.nombre, 'Juan Soto');
  assert.equal(v.derivacion.datos.invitado.empresa, 'Constructora Sur');
  assert.equal(v.derivacion.datos.preparado_por, 'Felipe Álvarez');
  assert.equal(v.derivacion.version, 0);
});

test('derivación a comercial: guardar por partes, Word válido y versión que sube solo si cambió', async () => {
  const D = require('../logica/minutasDerivacion');
  const db = crearDb();
  const r = await M.crearDesdePlantilla(db, { plantilla: 'podcast', fecha: '2027-03-15', invitado: 'Juan Soto', roles: { entrevistador: { email: ANA } } }, SGC);
  const id = r.minuta_id;
  // ANA participa (entrevistadora) y no gestiona minutas: igual la edita. OTRA no participa: no la ve.
  assert.ok(D.obtener(db, { minuta_id: id }, OTRA)._forbidden);
  const anaCtx = { email: ANA, rol: 'DEV', modulos: [] };
  const g = D.guardar(db, { minuta_id: id, datos: {
    acuerdos: [{ que: 'Enviar propuesta', con_quien: 'Juan', para_cuando: '15 dic' }, { que: '' }],
    contactos: [{ nombre: 'María Lagos', autoriza: 'SI' }, { nombre: '' }],
    oportunidades: { 'RLD Gestión Integral': { interes: 'alto', nota: '3 obras' }, 'Otra línea': { interes: 'alto' } },
    resultado: { estado: 'inventado' }
  } }, anaCtx);
  assert.ok(g.derivacion, JSON.stringify(g));
  const dd = g.derivacion.datos;
  assert.equal(dd.invitado.nombre, 'Juan Soto', 'lo que no viene se mantiene');
  assert.equal(dd.acuerdos.length, 1, 'filas vacías fuera');
  assert.equal(dd.contactos[0].autoriza, 'si');
  assert.equal(dd.oportunidades['RLD Gestión Integral'].interes, 'alto');
  assert.ok(!dd.oportunidades['Otra línea'], 'solo las líneas conocidas');
  assert.equal(dd.resultado.estado, '');
  assert.ok(D.guardar(db, { minuta_id: id, datos: { invitado: { nombre: '' } } }, SGC)._validationError, 'el invitado no puede quedar vacío');
  // Primera descarga en Word: versión 1 y un .docx (ZIP con document.xml).
  const w1 = D.descargar(db, { minuta_id: id, formato: 'docx' }, anaCtx);
  assert.equal(w1.version, 1);
  assert.ok(/v1\.docx$/.test(w1.nombre_archivo), w1.nombre_archivo);
  const zip = require('../logica/xlsxZip').leerZip_(Buffer.from(w1.contenido_base64, 'base64'));
  const nombres = Array.isArray(zip) ? zip.map((e) => e.nombre) : Object.keys(zip);
  assert.ok(nombres.indexOf('word/document.xml') !== -1, JSON.stringify(nombres));
  // Mismo contenido (ahora en PDF): sigue en versión 1, pero queda anotada.
  const p1 = D.descargar(db, { minuta_id: id, formato: 'pdf' }, SGC);
  assert.equal(p1.version, 1);
  assert.ok(!p1.contenido_base64);
  // Cambio → aviso de cambios sin descargar y la próxima es la 2.
  const g2 = D.guardar(db, { minuta_id: id, datos: { resultado: { contactado: 'si', estado: 'abierta' } } }, SGC);
  assert.equal(g2.derivacion.cambios_sin_descargar, true);
  assert.equal(D.descargar(db, { minuta_id: id }, SGC).version, 2);
  const v = M.obtener(db, { minuta_id: id }, SGC).derivacion;
  assert.equal(v.envios.length, 3);
  assert.equal(v.envios[0].version, 2, 'la más reciente primero');
  assert.equal(v.cambios_sin_descargar, false);
});

test('derivación: una minuta cualquiera no la tiene hasta crearla', () => {
  const D = require('../logica/minutasDerivacion');
  const db = crearDb();
  const { minuta_id } = M.crear(db, { titulo: 'Reunión con cliente', fecha: '2026-12-01' }, SGC);
  assert.equal(M.obtener(db, { minuta_id }, SGC).derivacion, null);
  assert.ok(D.descargar(db, { minuta_id }, SGC)._validationError);
  assert.ok(D.crear(db, { minuta_id }, SGC).derivacion);
  assert.ok(D.descargar(db, { minuta_id }, SGC)._validationError, 'sin nombre del invitado no se descarga');
});

test('plantilla: un paso cuya fecha ya pasó queda para hoy', () => {
  const P = require('../logica/minutasPlantillas');
  const a = P.armar_({ plantilla: 'podcast', fecha: '2026-12-10', invitado: 'X' }, '2026-12-05');
  assert.equal(a.compromisos[0].fecha_limite, '2026-12-05');
  assert.equal(a.compromisos[0].plazo_texto, 'G−21');
  assert.equal(a.compromisos.find((c) => c.plazo_texto === 'Día de grabación').fecha_limite, '2026-12-10');
});

test('secciones como el Word (ficha, fechas, pendientes, dudas, avance, cierre) y tema del compromiso', async () => {
  const db = crearDb();
  const r = await M.importar(db, {
    minuta: { titulo: 'Reunión semanal', fecha: '2026-12-11',
      secciones: { ficha: [{ k: 'Reunión', v: 'Google Meet' }, { k: '', v: 'sin clave se descarta' }],
        fechas: [{ cuando: '16-12-2026', que: 'Parte la migración' }],
        pendientes: ['Confirmar la hora', { texto: 'Cerrar la lista', hecho: true }],
        dudas: ['¿Persona fija?'], avance: { titulo: 'Avance del 07-12', filas: [{ acuerdo: 'Reunión semanal', estado: 'Se hizo' }] }, cierre: 'Terminó a las 13:03.' } },
    compromisos: [{ texto: 'Revisar precios', responsables: [{ nombre: 'Camila' }], tema: 'Comercial' }]
  }, SGC);
  let v = M.obtener(db, { minuta_id: r.minuta_id }, SGC);
  assert.deepEqual(v.secciones.ficha, [{ k: 'Reunión', v: 'Google Meet' }]);
  assert.equal(v.secciones.pendientes[1].hecho, true);
  assert.equal(v.secciones.avance.filas[0].estado, 'Se hizo');
  assert.equal(v.secciones.cierre, 'Terminó a las 13:03.');
  assert.equal(v.compromisos[0].tema, 'Comercial');
  // Guardar solo una parte conserva el resto.
  M.guardar(db, { minuta_id: r.minuta_id, secciones: { dudas: ['Otra duda'] } }, SGC);
  v = M.obtener(db, { minuta_id: r.minuta_id }, SGC);
  assert.deepEqual(v.secciones.dudas, ['Otra duda']);
  assert.equal(v.secciones.fechas.length, 1);
  // Una minuta antigua (sin secciones) sigue funcionando.
  const vieja = M.crear(db, { titulo: 'Vieja', fecha: '2026-12-01' }, SGC);
  assert.deepEqual(M.obtener(db, { minuta_id: vieja.minuta_id }, SGC).secciones.fechas, []);
});
