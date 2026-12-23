'use strict';

/** Checklist: acceso, los dos checks (hecho y probado), «no quedó», edición y traer de Excel. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const C = require('../logica/checklist');
const { ACCIONES } = require('../server/router');

const ANA = { email: 'ana@ejemplo.cl', rol: 'DEV', modulos: ['checklist'] };
const LEO = { email: 'leo@ejemplo.cl', rol: 'DEV', modulos: ['checklist'] };
const GER = { email: 'gerencia@ejemplo.cl', rol: 'GERENCIA', modulos: [] };
const OTRA = { email: 'otra@ejemplo.cl', rol: 'DEV', modulos: ['proyectos'] };

function crear() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'ana', nombre: 'Ana Soto', emails: JSON.stringify(['ana@ejemplo.cl']), activo: true });
  const lista = C.guardarLista(db, { nombre: 'Mejoras' }, ANA).lista_id;
  return { db, lista, ver: () => C.obtener(db, { lista_id: lista }, ANA) };
}

test('sin el módulo no se entra a ninguna acción; Gerencia entra siempre', () => {
  const { db, lista } = crear();
  Object.keys(ACCIONES).filter((a) => /checklists?$/i.test(a)).forEach((a) => {
    assert.equal(ACCIONES[a](db, { lista_id: lista, nombre: 'x' }, OTRA)._forbidden, true, a);
    assert.equal(ACCIONES[a](db, { lista_id: lista, nombre: 'x' }, null)._forbidden, true, a);
  });
  assert.equal(C.listar(db, {}, GER).listas.length, 1);
});

test('hecho deja por probar, probado deja cumplida, y desmarcar limpia quién fue', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'Recuperar contraseña' }, ANA);
  C.marcar(db, { item_id, estado: 'POR_PROBAR' }, ANA);
  assert.equal(ver().items[0].hecho_por, 'Ana Soto');
  assert.equal(ver().conteo.LISTO, 0);
  C.marcar(db, { item_id, estado: 'LISTO' }, LEO);
  const x = ver().items[0];
  assert.deepEqual([x.estado, x.hecho_por, x.probado_por], ['LISTO', 'Ana Soto', 'leo@ejemplo.cl']);
  C.marcar(db, { item_id, estado: 'EN_CURSO' }, ANA);
  const y = ver().items[0];
  assert.deepEqual([y.hecho_en, y.probado_en], ['', '']);
  assert.equal(y.seguimiento.length, 4);
});

test('«no quedó» exige decir qué falló', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'Reporte' }, ANA);
  C.marcar(db, { item_id, estado: 'POR_PROBAR' }, ANA);
  assert.equal(C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true }, ANA)._validationError, true);
  C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true, nota: 'Falta el periodo' }, ANA);
  assert.equal(ver().items[0].estado, 'EN_CURSO');
  assert.equal(ver().items[0].seguimiento[0].texto, 'Falta el periodo');
});

test('lo descartado no cuenta para el avance y lo eliminado no se ve', () => {
  const { db, lista, ver } = crear();
  const a = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA).item_id;
  const b = C.guardarItem(db, { lista_id: lista, titulo: 'B' }, ANA).item_id;
  C.marcar(db, { item_id: a, estado: 'DESCARTADO', nota: 'Ya no aplica' }, ANA);
  assert.equal(ver().conteo.total, 1);
  C.eliminarItem(db, { item_id: b }, ANA);
  assert.equal(ver().items.length, 1);
  assert.equal(C.guardarItem(db, { lista_id: lista, titulo: 'C' }, ANA) && ver().items[1].numero, '3');
});

test('editar deja escrito el cambio de responsable y rechaza fechas y prioridades malas', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA);
  C.guardarItem(db, { item_id, responsable: 'Leo' }, ANA);
  assert.match(ver().items[0].seguimiento[0].texto, /Responsable: sin definir → Leo/);
  assert.equal(C.guardarItem(db, { item_id, fecha_compromiso: '2027-02-31' }, ANA)._validationError, true);
  assert.equal(C.guardarItem(db, { item_id, prioridad: 'Altísima' }, ANA)._validationError, true);
});

test('traer de Excel respeta los estados y, al repetir, no pisa lo gestionado en SIGSO', () => {
  const { db } = crear();
  const items = [
    { numero: '1', titulo: 'Duplicados', prioridad: 'urgente', estado: 'Pendiente', responsable: 'Leo', problema: 'v1' },
    { numero: '2', titulo: 'Asistente', estado: 'En curso', observaciones: 'Ya está armado, falta probar' },
    { numero: '3', titulo: 'Reporte', estado: 'En curso' },
    { numero: '4', titulo: 'Link antiguo', estado: 'Por revisar' }
  ];
  const r = C.importar(db, { nombre: 'Matriz', items }, ANA);
  const ver = () => C.obtener(db, { lista_id: r.lista_id }, ANA).items;
  assert.deepEqual(ver().map((x) => x.estado), ['PENDIENTE', 'POR_PROBAR', 'EN_CURSO', 'PENDIENTE']);
  assert.match(ver()[3].seguimiento[0].texto, /Por revisar/);
  C.marcar(db, { item_id: ver()[0].item_id, estado: 'LISTO' }, ANA);
  C.guardarItem(db, { item_id: ver()[0].item_id, responsable: 'Arnold' }, ANA);
  items[0].problema = 'v2'; items[0].numero = '9';
  const r2 = C.importar(db, { lista_id: r.lista_id, items: items.concat({ titulo: 'Nuevo' }) }, ANA);
  assert.deepEqual([r2.nuevos, r2.actualizados, r2.sin_cambios], [1, 1, 3]);
  const x = ver()[0];
  assert.deepEqual([x.estado, x.responsable, x.problema, x.numero], ['LISTO', 'Arnold', 'v2', '9']);
});

test('un Excel con un punto malo no deja nada a medias', () => {
  const { db } = crear();
  const r = C.importar(db, { nombre: 'Mala', items: [{ titulo: 'A' }, { titulo: 'B', prioridad: 'x' }] }, ANA);
  assert.equal(r._validationError, true);
  assert.equal(C.importar(db, { nombre: 'Mala', items: [{ titulo: 'A' }, { titulo: 'a ' }] }, ANA)._validationError, true);
  assert.equal(C.listar(db, {}, ANA).listas.length, 1);
});

test('la lista completa la elimina quien la creó o el administrador', () => {
  const { db, lista } = crear();
  assert.equal(C.eliminarLista(db, { lista_id: lista }, LEO)._forbidden, true);
  assert.equal(C.eliminarLista(db, { lista_id: lista }, ANA).eliminada, true);
  assert.equal(C.listar(db, {}, ANA).listas.length, 0);
});

test('descartar exige el motivo y «no quedó» solo vale para lo que ya estaba hecho', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA);
  assert.equal(C.marcar(db, { item_id, estado: 'DESCARTADO' }, ANA)._validationError, true);
  assert.equal(C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true, nota: 'x' }, ANA)._validationError, true);
  C.marcar(db, { item_id, estado: 'LISTO' }, ANA);
  C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true, nota: 'Volvió a pasar' }, ANA);
  assert.deepEqual([ver().items[0].estado, ver().items[0].fallas], ['EN_CURSO', 1]);
});

test('detenida guarda motivo y desde cuándo, no cambia la etapa y se quita al avanzar', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA);
  C.marcar(db, { item_id, estado: 'EN_CURSO' }, ANA);
  assert.equal(C.detener(db, { item_id }, ANA)._validationError, true);
  assert.equal(C.detener(db, { item_id, motivo: 'x' }, OTRA)._forbidden, true);
  C.detener(db, { item_id, motivo: 'Falta respuesta' }, ANA);
  const a = ver().items[0];
  assert.deepEqual([a.estado, a.detenida_motivo, a.detenida_por, a.seguimiento[0].tipo], ['EN_CURSO', 'Falta respuesta', 'Ana Soto', 'DETENIDA']);
  C.detener(db, { item_id, motivo: 'Falta el proveedor' }, LEO);
  assert.equal(ver().items[0].detenida_en, a.detenida_en);
  C.detener(db, { item_id, retomar: true }, ANA);
  assert.deepEqual([ver().items[0].detenida_en, ver().items[0].seguimiento[0].tipo], ['', 'RETOMADA']);
  C.detener(db, { item_id, motivo: 'Otra vez' }, ANA);
  C.marcar(db, { item_id, estado: 'LISTO' }, ANA);
  assert.equal(ver().items[0].detenida_en, '');
  assert.equal(C.detener(db, { item_id, motivo: 'x' }, ANA)._validationError, true);
});

test('correr la fecha se cuenta; ponerla por primera vez o adelantarla no. Editar no es moverse', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'A' }, ANA);
  const antes = ver().items[0].ultimo_en;
  ['2027-01-10', '2027-01-20', '2027-01-15', '2027-02-01'].forEach((f) => C.guardarItem(db, { item_id, fecha_compromiso: f }, ANA));
  const x = ver().items[0];
  assert.equal(x.aplazos, 2);
  assert.equal(x.ultimo_en, antes);
  assert.deepEqual([x.seguimiento[0].tipo, x.seguimiento[0].antes, x.seguimiento[0].despues], ['FECHA', '2027-01-15', '2027-02-01']);
});

test('cambiar varios a la vez: todos o ninguno, y cada punto lo deja escrito', () => {
  const { db, lista, ver } = crear();
  const ids = ['A', 'B', 'C'].map((titulo) => C.guardarItem(db, { lista_id: lista, titulo }, ANA).item_id);
  assert.equal(C.guardarVarios(db, { item_ids: ids, responsable: 'Leo' }, OTRA)._forbidden, true);
  assert.equal(C.guardarVarios(db, { item_ids: ids }, ANA)._validationError, true);
  assert.equal(C.guardarVarios(db, { item_ids: ids.concat('no-existe'), responsable: 'Leo' }, ANA)._validationError, true);
  assert.equal(C.guardarVarios(db, { item_ids: ids, fecha_compromiso: '2027-13-01' }, ANA)._validationError, true);
  assert.equal(ver().items.some((x) => x.responsable), false);
  assert.equal(C.guardarVarios(db, { item_ids: ids.slice(0, 2), responsable: 'Leo', titulo: 'No' }, ANA).cambiados, 2);
  assert.deepEqual(ver().items.map((x) => [x.titulo, x.responsable]), [['A', 'Leo'], ['B', 'Leo'], ['C', '']]);
  assert.equal(C.guardarVarios(db, { item_ids: ids, responsable: 'Leo' }, ANA).cambiados, 1);
});

test('seguimiento con links, fotos y archivos: queda en el historial y se valida', async () => {
  const Almacenamiento = require('../logica/almacenamiento');
  const original = Almacenamiento.subirArchivo_, subidos = [];
  Almacenamiento.subirArchivo_ = async (clave) => { subidos.push(clave); return { ok: true }; };
  try {
    const { db, lista, ver } = crear();
    const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'Uno' }, ANA);
    const otro = C.guardarItem(db, { lista_id: lista, titulo: 'Dos' }, ANA).item_id;
    const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 1, 2]).toString('base64'), pdf = Buffer.from('%PDF-1.4').toString('base64');
    const foto = await C.subirArchivo(db, { item_id, nombre_archivo: 'pantalla.png', contenido_base64: png }, ANA);
    const doc = await C.subirArchivo(db, { item_id, nombre_archivo: 'acta.pdf', contenido_base64: pdf }, ANA);
    assert.deepEqual([foto.tipo, doc.tipo, subidos.length], ['foto', 'archivo', 2]);
    assert.match(foto.url, /\/v1\/archivo\/[0-9a-f-]{36}\?k=/);
    const mala = await C.subirArchivo(db, { item_id, nombre_archivo: 'virus.exe', contenido_base64: Buffer.from('MZ..').toString('base64') }, ANA);
    assert.equal(mala._validationError, true);
    // Un archivo no se usa en otro punto ni lo adjunta otra persona.
    assert.equal(C.comentar(db, { item_id: otro, adjuntos: [{ archivo_id: foto.archivo_id }] }, ANA)._validationError, true);
    assert.equal(C.comentar(db, { item_id, adjuntos: [{ archivo_id: foto.archivo_id }] }, LEO)._validationError, true);
    ['javascript:alert(1)', 'drive.google.com', 'data:text/html,x', ''].forEach((url) => assert.equal(C.comentar(db, { item_id, texto: 'x', adjuntos: [{ url }] }, ANA)._validationError, true, url));
    assert.equal(C.comentar(db, { item_id, texto: '  ' }, ANA)._validationError, true);
    assert.equal(C.comentar(db, { item_id, texto: 'x', adjuntos: Array(11).fill({ url: 'https://a.cl' }) }, ANA)._validationError, true);
    assert.equal(C.comentar(db, { item_id, texto: 'Primero', adjuntos: [{ archivo_id: foto.archivo_id }, { url: 'https://a.cl/x?y=1', nombre: 'Carpeta' }] }, ANA).anotado, true);
    assert.equal(C.comentar(db, { item_id, adjuntos: [{ archivo_id: doc.archivo_id }] }, ANA).anotado, true, 'sin texto también vale');
    const s = ver().items[0].seguimiento.filter((x) => x.tipo === 'NOTA');
    assert.deepEqual(s.map((x) => x.adjuntos.map((a) => a.tipo + ':' + a.nombre)).flat().sort(), ['archivo:acta.pdf', 'enlace:Carpeta', 'foto:pantalla.png']);
    // «No quedó» también lleva la foto del error.
    C.marcar(db, { item_id, estado: 'POR_PROBAR' }, ANA);
    C.marcar(db, { item_id, estado: 'EN_CURSO', no_quedo: true, nota: 'Falla', adjuntos: [{ archivo_id: foto.archivo_id }] }, ANA);
    assert.equal(ver().items[0].seguimiento.find((x) => x.tipo === 'NO_QUEDO').adjuntos.length, 1);
  } finally { Almacenamiento.subirArchivo_ = original; }
});

test('quitar un seguimiento: solo quien lo escribió o un administrador, y queda el rastro', () => {
  const { db, lista, ver } = crear();
  const { item_id } = C.guardarItem(db, { lista_id: lista, titulo: 'Uno' }, ANA);
  C.comentar(db, { item_id, texto: 'Me equivoqué', adjuntos: [{ url: 'https://a.cl' }] }, ANA);
  C.marcar(db, { item_id, estado: 'EN_CURSO' }, ANA);
  const pasos = ver().items[0].seguimiento, nota = pasos.find((s) => s.tipo === 'NOTA'), cambio = pasos.find((s) => s.tipo === 'ESTADO');
  assert.equal(C.quitarSeguimiento(db, { seguimiento_id: nota.id }, LEO)._forbidden, true);
  assert.equal(C.quitarSeguimiento(db, { seguimiento_id: cambio.id }, ANA)._validationError, true);
  assert.equal(C.quitarSeguimiento(db, { seguimiento_id: nota.id }, ANA).quitado, true);
  const q = ver().items[0].seguimiento.find((s) => s.id === nota.id);
  assert.deepEqual([q.anulado, q.texto, q.adjuntos.length, q.puede_quitar], [true, '', 0, false]);
});
