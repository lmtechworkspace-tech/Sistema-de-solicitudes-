'use strict';

/**
 * % de cumplimiento de jefaturas — 2026-12-20 (segundo pedido de Luis):
 *  - evidencia: para marcar cumplida hay que decir qué se hizo y dejar una
 *    prueba (enlace, foto o archivo); los archivos van al almacén con URL con llave;
 *  - control: el administrador del módulo cambia fechas y estados de lo ajeno,
 *    con motivo y bitácora, como el Director;
 *  - descriptores: la persona del módulo se vincula con su ficha de Calidad
 *    (de donde sale el descriptor) aunque el correo no calce.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/cumplimientoJefaturas');
const Almacenamiento = require('../logica/almacenamiento');
const { ACCIONES } = require('../server/router');

const DIRECTOR = 'director@homepymes.cl';
const ADMIN = 'luis@homepymes.cl';
const LIS = 'lisseth@homepymes.cl';
const ANA = 'ana@homepymes.cl';
const HER = 'hernan@homepymes.cl';

function ctx(email, rol) { return { email, emails: [email], rol: rol || 'DEV', modulos: [] }; }
function relojEn(fechaHora) { C._fijarReloj(() => new Date(fechaHora + '-03:00')); }
function bitacora(db, id) { return leerFilas_(db, 'CMP_BITACORA', COLUMNAS.CMP_BITACORA).filter((b) => b.entidad_id === id); }

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[DIRECTOR, 'Rogelio'], [ADMIN, 'Luis Mendoza'], [LIS, 'Lisseth Vílchez'], [ANA, 'Ana'], [HER, 'Hernán González']].forEach(([e, n], i) => {
    agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'C' + i, usuario: e, nombre: n, cargo: '', emails: [e], rol: 'DEV', modulos: [], activo: true });
    agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true });
  });
  agregarFila_(db, 'JEFATURAS', { jefatura_id: 'J1', jefe_email: LIS, subordinado_email: ANA, activo: true });
  relojEn('2026-12-14T10:00:00');
  C.guardarAjustes(db, { director_email: DIRECTOR, administradores: [ADMIN] }, ctx('otro@homepymes.cl', 'ADM'));
  [[DIRECTOR, 'Rogelio', false, 0], [ADMIN, 'Luis Mendoza', true, 1], [LIS, 'Lisseth Vílchez', true, 2], [HER, 'Hernán González', true, 3], [ANA, 'Ana', false, 9]]
    .forEach(([e, n, j, o]) => C.guardarPersona(db, { persona_email: e, nombre: n, es_jefatura: j, orden: o }, ctx(ADMIN)));
  return db;
}
// Bytes mínimos que pasan la revisión de firma (el tipo se decide por los bytes, no por el nombre).
const JPG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 74, 70, 73, 70]).toString('base64');
const PDF = Buffer.from('%PDF-1.4\n%prueba\n').toString('base64');

async function conAlmacenFalso(fn) {
  const original = Almacenamiento.subirArchivo_;
  const subidos = [];
  Almacenamiento.subirArchivo_ = async (clave, b64, mime) => { subidos.push({ clave, mime }); return { ok: true }; };
  try { return await fn(subidos); } finally { Almacenamiento.subirArchivo_ = original; }
}

test('K01 · evidencia con foto: se sube, se cierra con ella y la ficha la muestra con su enlace', async () => {
  ['cmpSubirEvidencia', 'cmpCambiarFecha', 'cmpCambiarEstado', 'cmpVincularFicha'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
  const db = crearDb();
  const c = C.crearCompromiso(db, { texto: 'Revisar la asistencia de la obra', responsables: [LIS], fecha_limite: '2026-12-18' }, ctx(ADMIN));
  await conAlmacenFalso(async (subidos) => {
    assert.ok((await C.subirEvidencia(db, { compromiso_id: c.compromiso_id, nombre_archivo: 'foto.jpg', contenido_base64: JPG }, ctx(HER)))._forbidden, 'otra jefatura no sube evidencia a lo ajeno');
    assert.match((await C.subirEvidencia(db, { nombre_archivo: 'virus.exe', contenido_base64: Buffer.from('MZ....').toString('base64') }, ctx(LIS))).message, /Formato no admitido/);
    const foto = await C.subirEvidencia(db, { compromiso_id: c.compromiso_id, nombre_archivo: 'asistencia 18-12.jpg', contenido_base64: JPG }, ctx(LIS));
    assert.ok(foto.archivo_id && foto.es_imagen);
    assert.match(foto.url, /\/v1\/archivo\/[0-9a-f-]{36}\?k=/, 'se abre con la URL con llave de siempre');
    assert.equal(subidos[0].clave, 'solicitudes/' + C.CARPETA_EVIDENCIA + '/' + foto.archivo_id, 'la clave calza con la que sirve /v1/archivo');
    const doc = await C.subirEvidencia(db, { nombre_archivo: 'acta.pdf', contenido_base64: PDF }, ctx(LIS));
    assert.equal(doc.tipo_mime, 'application/pdf');
    const r = C.cerrarCompromiso(db, { compromiso_id: c.compromiso_id, evidencia: { comentario: 'Revisada, sin ausencias', archivos: [foto.archivo_id, doc.archivo_id] } }, ctx(LIS));
    assert.equal(r.estado, 'cumplido_a_tiempo');
    const ev = C.getCompromiso(db, { compromiso_id: c.compromiso_id }, ctx(DIRECTOR)).evidencias;
    assert.deepEqual(ev.map((e) => e.tipo), ['comentario', 'archivo', 'archivo']);
    assert.equal(ev[1].archivo.nombre, 'asistencia 18-12.jpg');
    assert.ok(ev[1].archivo.es_imagen);
    assert.equal(ev[2].archivo.url, doc.url);
  });
});

test('K02 · el administrador cambia la fecha: corrección sin castigo o reprogramación que cuenta; nunca lo propio', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const c = C.crearCompromiso(db, { texto: 'Enviar el plan de Plataformas', responsables: [LIS], fecha_limite: '2026-12-15' }, A);
  assert.ok(C.cambiarFecha(db, { compromiso_id: c.compromiso_id, fecha_limite: '2026-12-22', motivo: 'Lo pidió el Director' }, ctx(HER))._forbidden, 'una jefatura no corrige');
  assert.match(C.cambiarFecha(db, { compromiso_id: c.compromiso_id, fecha_limite: '2026-12-22' }, A).message, /motivo/);
  // Corrección: la fecha estaba mal cargada.
  const r = C.cambiarFecha(db, { compromiso_id: c.compromiso_id, fecha_limite: '2026-12-22', motivo: 'Se cargó mal: era el 22' }, A);
  assert.equal(r.fecha_limite, '2026-12-22');
  assert.equal(r.reprogramaciones.length, 0, 'una corrección no es reprogramación');
  assert.ok(bitacora(db, c.compromiso_id).some((b) => b.accion === 'corregir_fecha'));
  // Reprogramación de la gestión: queda aprobada y cuenta.
  const r2 = C.cambiarFecha(db, { compromiso_id: c.compromiso_id, fecha_limite: '2026-12-29', motivo: 'Falta la firma del cliente', como_reprogramacion: true }, A);
  assert.equal(r2.fecha_limite, '2026-12-29');
  assert.deepEqual(r2.reprogramaciones.map((x) => [x.estado, x.fecha_anterior, x.fecha_nueva]), [['APROBADA', '2026-12-22', '2026-12-29']]);
  // Corregir de nuevo ajusta la última reprogramación, sin sumar otra.
  const r3 = C.cambiarFecha(db, { compromiso_id: c.compromiso_id, fecha_limite: '2026-12-30', motivo: 'Era el 30' }, A);
  assert.equal(r3.fecha_limite, '2026-12-30');
  assert.equal(r3.reprogramaciones.length, 1);
  // Lo propio no.
  const propio = C.crearCompromiso(db, { texto: 'Preparar el informe de control', responsables: [ADMIN], fecha_limite: '2026-12-18' }, A);
  assert.match(C.cambiarFecha(db, { compromiso_id: propio.compromiso_id, fecha_limite: '2026-12-28', motivo: 'Me falta tiempo' }, A).message, /tuya/);
  assert.equal(C.cambiarFecha(db, { compromiso_id: propio.compromiso_id, fecha_limite: '2026-12-28', motivo: 'Le falta tiempo' }, ctx(DIRECTOR)).fecha_limite, '2026-12-28');
});

test('K03 · el administrador cambia el estado: cumplida con el día real, reabrir y anular, con bitácora', () => {
  const db = crearDb();
  const A = ctx(ADMIN);
  const c = C.crearCompromiso(db, { texto: 'Entregar el informe de vacaciones', responsables: [LIS], fecha_limite: '2026-12-16' }, A);
  relojEn('2026-12-18T10:00:00');
  assert.match(C.cambiarEstado(db, { compromiso_id: c.compromiso_id, estado: 'cumplida', motivo: 'Lo entregó', fecha_cierre: '2026-12-25' }, A).message, /futuro/);
  // La entregó el 15 (lo vio Luis en el correo): queda a tiempo.
  const r = C.cambiarEstado(db, { compromiso_id: c.compromiso_id, estado: 'cumplida', motivo: 'La entregó por correo el 15', fecha_cierre: '2026-12-15', enlace: 'https://mail.google.com/x' }, A);
  assert.equal(r.estado, 'cumplido_a_tiempo');
  assert.equal(r.fecha_cierre_real, '2026-12-15');
  assert.ok(bitacora(db, c.compromiso_id).some((b) => b.accion === 'cerrar_gestion'));
  const ev = C.getCompromiso(db, { compromiso_id: c.compromiso_id }, A).evidencias;
  assert.match(ev[0].contenido, /Registrada por la gestión/);
  // Reabrir: vuelve a vencida y la evidencia queda marcada.
  assert.match(C.cambiarEstado(db, { compromiso_id: c.compromiso_id, estado: 'abierta', motivo: 'x' }, A).message, /motivo/);
  const ab = C.cambiarEstado(db, { compromiso_id: c.compromiso_id, estado: 'abierta', motivo: 'El informe venía incompleto' }, A);
  assert.equal(ab.estado, 'vencido');
  assert.ok(C.getCompromiso(db, { compromiso_id: c.compromiso_id }, A).evidencias.every((e) => e.objetada_en));
  // Anular (lo de una jefatura: desde el 20-12 también el administrador).
  const an = C.cambiarEstado(db, { compromiso_id: c.compromiso_id, estado: 'anulada', motivo: 'Ya no corresponde' }, A);
  assert.equal(an.estado, 'anulado');
  // Y reabrir lo anulado.
  assert.equal(C.cambiarEstado(db, { compromiso_id: c.compromiso_id, estado: 'abierta', motivo: 'Se anuló por error' }, A).estado, 'vencido');
  // La ficha le ofrece corregir a la gestión, no a la responsable.
  assert.equal(C.getCompromiso(db, { compromiso_id: c.compromiso_id }, A).puede.corregir, true);
  assert.equal(C.getCompromiso(db, { compromiso_id: c.compromiso_id }, ctx(LIS)).puede.corregir, false);
});

test('K04 · descriptores: se vincula la ficha de Calidad aunque el correo no calce, y se sugiere por nombre', () => {
  const db = crearDb();
  // La ficha de Valentina en Calidad tiene otro correo (o ninguno): antes salía «sin ficha».
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'SG-LIS', usuario_email: '', nombre: 'Lisseth Vílchez Rojas', cargo: 'Encargada de Administración', activa: true });
  agregarFila_(db, 'SGC_DESCRIPTORES', { descriptor_id: 'D1', persona_id: 'SG-LIS', version: 'v03', funciones: '- Revisar diariamente la asistencia\n- Enviar el F30 el día 10', items_responsabilidades: '[]', vigente: true, fecha: '2026-10-01' });
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'SG-OTRA', usuario_email: '', nombre: 'Camila Peña', cargo: 'Prevención', activa: true });
  const A = ctx(ADMIN);
  let x = C.descriptores(db, {}, A);
  const lis = x.personas.find((p) => p.email === LIS);
  assert.equal(lis.estado, 'sin_ficha');
  assert.equal(lis.ficha_sugerida.persona_id, 'SG-LIS', 'se sugiere la ficha que calza con su nombre');
  assert.ok(x.fichas.length >= 2 && x.fichas[0].descriptor, 'las fichas con descriptor primero');
  assert.ok(C.vincularFicha(db, { persona_email: LIS, sgc_persona_id: 'SG-LIS' }, ctx(LIS))._forbidden, 'lo hace la gestión');
  assert.match(C.vincularFicha(db, { persona_email: LIS, sgc_persona_id: 'NO-EXISTE' }, A).message, /no existe/);
  x = C.vincularFicha(db, { persona_email: LIS, sgc_persona_id: 'SG-LIS' }, A);
  const p = x.personas[0];
  assert.equal(p.estado, 'sin_actividades');
  assert.equal(p.vinculo, 'manual');
  assert.equal(p.descriptor.version, 'v03');
  assert.equal(p.funciones.length, 2);
  // Ya vinculada, no se le vuelve a sugerir a otra persona.
  assert.deepEqual(C.descriptores(db, {}, A).fichas.find((f) => f.persona_id === 'SG-LIS').vinculada_a, [LIS]);
  // Quitar el vínculo.
  assert.equal(C.vincularFicha(db, { persona_email: LIS, sgc_persona_id: '' }, A).personas[0].estado, 'sin_ficha');
  // La jefatura no ve la lista de fichas.
  assert.deepEqual(C.descriptores(db, {}, ctx(LIS)).fichas, []);
});

test('K05 · cobertura del descriptor: la actividad recuerda de qué funciones sale; lo que no se programa sale del cálculo', () => {
  const db = crearDb();
  agregarFila_(db, 'SGC_PERSONAS', { persona_id: 'SG-LIS', usuario_email: LIS, nombre: 'Lisseth Vílchez', cargo: 'Encargada de Administración', activa: true });
  agregarFila_(db, 'SGC_DESCRIPTORES', { descriptor_id: 'D1', persona_id: 'SG-LIS', version: 'V01', vigente: true, fecha: '2026-10-01',
    funciones: '- Levantar, consolidar y analizar los KPIs de cada departamento\n- Generar reportabilidad a Gerencia de las actividades realizadas\n- Garantizar la entrega oportuna de los indicadores a la Gerencia\n- Mantener la confidencialidad de la información',
    items_responsabilidades: JSON.stringify(['1) Generar reportabilidad a Gerencia de las actividades realizadas.']) });
  const A = ctx(ADMIN);
  let p = C.descriptores(db, { persona_email: LIS }, A).personas[0];
  assert.equal(p.funciones.length, 4, '«1) Generar…» y «Generar…» son la misma función');
  const k = (re) => p.funciones.find((f) => re.test(f.texto)).clave;
  const kpi = k(/KPIs/), rep = k(/reportabilidad/), ind = k(/indicadores/), conf = k(/confidencialidad/);
  // Una actividad reescrita (no se parece por texto) que cubre dos funciones.
  const r = C.crearDesdeDescriptor(db, { persona_email: LIS, items: [
    { texto: 'Revisar los KPIs de los departamentos', regla: 'semanal', dia: 1, funciones: [kpi] },
    { texto: 'Informe mensual a la dirección', regla: 'ultimo_habil', funciones: [rep, ind, 'zzz'] }
  ] }, A);
  assert.equal(r.creadas.length, 2);
  p = C.descriptores(db, { persona_email: LIS }, A).personas[0];
  assert.equal(p.funciones_cubiertas, 3);
  assert.equal(p.funciones_programables, 4);
  assert.equal(p.estado, 'parcial');
  assert.deepEqual(p.funciones.find((f) => f.clave === rep).cubierta_por.map((c) => c.texto), ['Informe mensual a la dirección']);
  // La confidencialidad no se programa: sale del cálculo y queda al día.
  assert.ok(C.marcarFuncion(db, { persona_email: LIS, clave: conf, no_se_programa: true }, ctx(LIS))._forbidden);
  p = C.marcarFuncion(db, { persona_email: LIS, clave: conf, no_se_programa: true }, A).personas[0];
  assert.equal(p.funciones_programables, 3);
  assert.equal(p.funciones_no_programadas, 1);
  assert.equal(p.estado, 'completo');
  // Volver a programarla.
  assert.equal(C.marcarFuncion(db, { persona_email: LIS, clave: conf, no_se_programa: false }, A).personas[0].estado, 'parcial');
  // Corregir el origen de una actividad que ya existía, sin tocar su aprobación.
  const plantilla = p.actividades_lista.find((a) => /KPIs/.test(a.texto));
  p = C.origenActividad(db, { plantilla_id: plantilla.plantilla_id, funciones: [kpi, conf] }, A).personas[0];
  assert.equal(p.estado, 'completo');
  assert.equal(p.actividades_lista.find((a) => a.plantilla_id === plantilla.plantilla_id).estado, 'APROBADA');
  assert.match(C.marcarFuncion(db, { persona_email: LIS, clave: 'abcdefabcdef', no_se_programa: true }, A).message, /descriptor vigente/);
  ['cmpMarcarFuncion', 'cmpOrigenActividad'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});
