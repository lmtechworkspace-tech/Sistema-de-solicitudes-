'use strict';

/**
 * Módulo Podcast «Vida de Contratistas»: semilla de los 6 capítulos y del
 * equipo, acceso, el procedimiento estándar por funciones (sin tareas en Mi
 * trabajo), «Lo mío», la lista «Todo listo para grabar», los pasos que se
 * marcan solos, el equipo editable y que sus minutas no se listen en Calidad.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/podcast');
const PR = require('../logica/podcastProcedimiento');
const M = require('../logica/minutas');
const D = require('../logica/minutasDerivacion');

const CAMILA = { email: 'camila@homepymes.cl', rol: 'DEV', modulos: ['podcast'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: [] };
const ADM = { email: 'adm@homepymes.cl', rol: 'ADM', modulos: [] };
const FELIPE = { email: 'felipe@homepymes.cl', rol: 'DEV', modulos: [] };
const BARBARA = { email: 'barbara@homepymes.cl', rol: 'DEV', modulos: [] };

function crearDb() {
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  [[CAMILA.email, 'Camila Peña'], [OTRA.email, 'Otra Persona'], [ADM.email, 'Admin'], [FELIPE.email, 'Felipe Álvarez Soto'], [BARBARA.email, 'Bárbara Álvarez'], ['luis@homepymes.cl', 'Luis Mendoza']]
    .forEach(([e, n], i) => agregarFila_(db, 'USUARIOS', { usuario_id: 'U' + i, nombre: n, email: e, rol: 'DEV', activo: true }));
  return db;
}
const paso = (cap, clave) => cap.pasos.find((p) => p.clave === clave);

test('podcast: los 6 capítulos y el equipo se cargan solos una vez; sin módulo ni equipo no se ve', () => {
  const db = crearDb();
  assert.ok(P.datos(db, {}, OTRA)._forbidden);
  const d = P.datos(db, {}, CAMILA);
  assert.deepEqual(d.capitulos.map((c) => c.numero), [1, 2, 3, 4, 5, 6]);
  assert.ok(d.capitulos.every((c) => c.estado === 'PUBLICADO' && c.youtube_id && !c.minuta_id && c.pasos === null), 'grabados antes: sin pasos');
  assert.equal(d.resumen.vistas, 201 + 177 + 335 + 143 + 97 + 32);
  assert.equal(d.siguiente_numero, 7);
  // Equipo inicial con los cargos del dueño y su cuenta cuando el nombre calza con UNA sola.
  assert.deepEqual(d.equipo.map((m) => m.nombre + ' · ' + m.cargo), [
    'Felipe Álvarez · Entrevistador de Vida de Contratistas', 'Luis Mendoza · Editor', 'Bárbara Álvarez · Coordinadora del podcast', 'Lisseth Vilchez · Coordinadora del podcast', 'Valentina Caballero · Ejecutiva de ventas']);
  assert.equal(d.equipo[0].email, FELIPE.email);
  assert.equal(d.equipo[2].email, BARBARA.email);
  assert.equal(d.equipo[3].email, '', 'Lisseth sin cuenta: queda como nombre');
  assert.equal(P.datos(db, {}, ADM).capitulos.length, 6, 'no se duplican');
  assert.equal(P.datos(db, {}, ADM).equipo.length, 5);
  // Estar en el equipo (con cuenta) da acceso.
  assert.ok(P.datos(db, {}, FELIPE).capitulos);
});

test('podcast: capítulo nuevo con el procedimiento por funciones, sin tareas en Mi trabajo', () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  assert.ok(P.nuevo(db, { invitado: 'Juan Soto', numero: 3 }, CAMILA)._validationError, 'número repetido');
  const r = P.nuevo(db, { invitado: 'Juan Soto', empresa: 'Andes', fecha_grabacion: '2027-01-20' }, CAMILA);
  assert.equal(r.numero, 7);
  assert.ok(r.minuta_id);
  assert.equal(leerFilas_(db, 'ACTIVIDADES', COLUMNAS.ACTIVIDADES).length, 0, 'nada en Mi trabajo');
  const d = P.datos(db, {}, CAMILA);
  const cap = d.capitulos.find((c) => c.numero === 7);
  assert.equal(cap.estado, 'PREPARACION');
  assert.equal(cap.pasos.length, PR.PASOS.length);
  assert.ok(PR.ETAPAS.every((e) => cap.pasos.some((p) => p.etapa === e.clave)), 'las 5 etapas');
  assert.equal(paso(cap, 'contactar').fecha, '2026-12-30', '21 días antes de la grabación');
  assert.deepEqual(paso(cap, 'contactar').responsables.map((x) => x.nombre), ['Bárbara Álvarez']);
  assert.deepEqual(paso(cap, 'recibir').responsables.map((x) => x.nombre), ['Lisseth Vilchez']);
  assert.match(paso(cap, 'antecedentes').texto, /Juan Soto \(Andes\)/);
  // «Lo mío» de Felipe: solo sus pasos (entrevista).
  const mio = P.datos(db, {}, FELIPE).mio;
  assert.ok(mio.length >= 4 && mio.every((x) => PR.PASOS.find((p) => p.clave === x.clave).funcion === 'entrevista'));
  // Marcar, anotar y reasignar un paso.
  assert.ok(P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'contactar', hecho: true, nota: 'Le gustó la idea' }, BARBARA).clave);
  const felipeId = d.equipo[0].miembro_id;
  P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'compras', miembros: [felipeId] }, CAMILA);
  let c2 = P.datos(db, {}, CAMILA).capitulos.find((c) => c.numero === 7);
  assert.ok(paso(c2, 'contactar').hecho && paso(c2, 'contactar').nota === 'Le gustó la idea');
  assert.deepEqual(paso(c2, 'compras').responsables.map((x) => x.nombre), ['Felipe Álvarez']);
  assert.equal(c2.avance.hechos, 1);
  assert.ok(P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'no-existe', hecho: true }, CAMILA)._validationError);
  // La minuta del capítulo no se lista en Calidad y un compromiso en ella no crea tarea.
  assert.equal(M.listar(db, {}, ADM).minutas.length, 0);
});

test('podcast: la lista «Todo listo para grabar», la derivación y la publicación marcan sus pasos solos', async () => {
  const db = crearDb();
  P.datos(db, {}, CAMILA);
  const r = P.nuevo(db, { invitado: 'Ana Rojas', fecha_grabacion: '2026-12-01' }, CAMILA);
  PR.LISTA_SET.forEach((it) => P.marcarLista(db, { capitulo_id: r.capitulo_id, item: it.id, hecho: true }, CAMILA));
  assert.ok(P.marcarLista(db, { capitulo_id: r.capitulo_id, item: 'xx', hecho: true }, CAMILA)._validationError);
  await D.descargar(db, { minuta_id: r.minuta_id, formato: 'docx' }, CAMILA);
  P.guardar(db, { capitulo_id: r.capitulo_id, youtube: 'https://youtu.be/AOcTpU4wEkX', fecha_publicacion: '2026-12-02' }, CAMILA);
  const cap = P.datos(db, {}, CAMILA).capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  assert.ok(cap.lista.completa);
  assert.ok(paso(cap, 'set_listo').hecho && paso(cap, 'set_listo').hecho_solo);
  assert.ok(paso(cap, 'derivacion_enviar').hecho_solo);
  assert.ok(paso(cap, 'publicar').hecho_solo);
  assert.ok(paso(cap, 'pauta').vencido, 'un paso sin marcar con fecha pasada queda atrasado');
  // La lista se puede editar (vale para todos los capítulos).
  assert.ok(P.guardarLista(db, { items: [] }, CAMILA)._validationError);
  P.guardarLista(db, { items: [{ grupo: 'Set', texto: 'Cartel nuevo' }, { id: 'tv', grupo: 'Set', texto: 'Televisor encendido' }] }, CAMILA);
  assert.deepEqual(P.datos(db, {}, CAMILA).lista_set.map((x) => x.texto), ['Cartel nuevo', 'Televisor encendido']);
});

test('podcast: el equipo se edita (cargos y funciones) y los pasos siguen a quien tiene la función', () => {
  const db = crearDb();
  const d = P.datos(db, {}, CAMILA);
  const r = P.nuevo(db, { invitado: 'X', fecha_grabacion: '2027-02-01' }, CAMILA);
  const luis = d.equipo.find((m) => m.nombre === 'Luis Mendoza');
  assert.ok(P.guardarMiembro(db, { miembro_id: luis.miembro_id, nombre: 'Luis Mendoza', cargo: 'Editor y cámara', funciones: ['edicion', 'recepcion'] }, CAMILA).miembro_id);
  assert.ok(P.guardarMiembro(db, { nombre: 'Nuevo', email: 'nadie@x.cl', cargo: 'X', funciones: [] }, CAMILA)._validationError, 'correo que no es cuenta');
  assert.ok(P.guardarMiembro(db, { nombre: 'Sin cargo' }, CAMILA)._validationError);
  const nuevo = P.guardarMiembro(db, { email: CAMILA.email, cargo: 'Apoyo en redes', funciones: ['contacto'] }, CAMILA);
  const lis = d.equipo.find((m) => m.nombre === 'Lisseth Vilchez');
  P.guardarMiembro(db, { miembro_id: lis.miembro_id, quitar: true }, CAMILA);
  const d2 = P.datos(db, {}, CAMILA);
  assert.equal(d2.equipo.find((m) => m.miembro_id === luis.miembro_id).cargo, 'Editor y cámara');
  assert.equal(d2.equipo.find((m) => m.miembro_id === nuevo.miembro_id).nombre, 'Camila Peña');
  assert.ok(!d2.equipo.some((m) => m.nombre === 'Lisseth Vilchez'));
  const cap = d2.capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  assert.deepEqual(paso(cap, 'recibir').responsables.map((x) => x.nombre), ['Luis Mendoza']);
  assert.deepEqual(paso(cap, 'contactar').responsables.map((x) => x.nombre).sort(), ['Bárbara Álvarez', 'Camila Peña']);
});

test('podcast: un capítulo publicado activa su seguimiento (derivación) y se edita', () => {
  const db = crearDb();
  const cap = P.datos(db, {}, CAMILA).capitulos[3];
  const r = P.activarSeguimiento(db, { capitulo_id: cap.capitulo_id }, CAMILA);
  assert.ok(r.minuta_id);
  assert.equal(P.activarSeguimiento(db, { capitulo_id: cap.capitulo_id }, CAMILA).minuta_id, r.minuta_id, 'no se duplica');
  assert.equal(D.obtener(db, { minuta_id: r.minuta_id }, CAMILA).derivacion.datos.invitado.nombre, 'Miguel Soto');
  assert.ok(M.obtener(db, { minuta_id: r.minuta_id }, OTRA)._forbidden);
  assert.ok(P.guardar(db, { capitulo_id: cap.capitulo_id, youtube: 'https://google.com' }, CAMILA)._validationError);
  P.guardar(db, { capitulo_id: cap.capitulo_id, vistas: 500 }, CAMILA);
  assert.equal(P.datos(db, {}, CAMILA).capitulos[3].vistas, 500);
  assert.ok(P.marcarPaso(db, { capitulo_id: cap.capitulo_id, clave: 'contactar', hecho: true }, CAMILA)._validationError, 'sin procedimiento');
});

test('podcast: el enlace de YouTube y la cuenta por nombre', () => {
  assert.equal(P.youtubeId_('https://www.youtube.com/watch?v=AOcTpU4wEko&t=10'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('https://youtu.be/AOcTpU4wEko'), 'AOcTpU4wEko');
  assert.equal(P.youtubeId_('hola'), '');
  const u = { 'a@x': 'Felipe Álvarez Soto', 'b@x': 'Felipe Rojas', 'c@x': 'Bárbara Álvarez', 'd@x': 'Bárbara Álvarez Díaz' };
  assert.equal(P.cuentaPorNombre_('Felipe Alvarez', u), 'a@x');
  assert.equal(P.cuentaPorNombre_('Bárbara Álvarez', u), '', 'dos cuentas posibles: no se adivina');
});

// --- Comercial (06-12): Valentina, ficha de prospecto y provecho de cada invitado ---------------
const C = require('../logica/podcastComercial');
const VALE = { email: 'ventas@homepymes.cl', rol: 'DEV', modulos: [] };
function crearDbConVale() {
  const db = crearDb();
  agregarFila_(db, 'USUARIOS', { usuario_id: 'UV', nombre: 'Valentina Caballero', email: VALE.email, rol: 'DEV', activo: true });
  return db;
}

test('podcast comercial: a un equipo ya armado se suma Valentina una sola vez; si la quitan no vuelve', () => {
  const db = crearDbConVale();
  // Equipo de antes (sin la función comercial).
  PR.EQUIPO_INICIAL.filter((p) => p.funciones[0] !== 'comercial').forEach((p, i) => agregarFila_(db, 'PODCAST_EQUIPO', {
    miembro_id: 'm' + i, nombre: p.nombre, email: '', cargo: p.cargo, funciones: JSON.stringify(p.funciones), orden: i + 1, activa: true
  }));
  const d = P.datos(db, {}, CAMILA);
  const vale = d.equipo.find((m) => m.funciones.indexOf('comercial') !== -1);
  assert.equal(vale.nombre, 'Valentina Caballero');
  assert.equal(vale.email, VALE.email, 'su cuenta por el nombre');
  assert.ok(P.datos(db, {}, VALE).comercial, 'por estar en el equipo, entra');
  P.guardarMiembro(db, { miembro_id: vale.miembro_id, quitar: true }, CAMILA);
  assert.ok(!P.datos(db, {}, CAMILA).equipo.some((m) => m.funciones.indexOf('comercial') !== -1), 'no vuelve sola');
});

test('podcast comercial: los pasos de comercial y la ficha hasta la venta con monto', () => {
  const db = crearDbConVale();
  P.datos(db, {}, CAMILA);
  const r = P.nuevo(db, { invitado: 'Juan Soto', empresa: 'Andes', fecha_grabacion: '2026-12-01' }, CAMILA);
  let d = P.datos(db, {}, VALE);
  let cap = d.capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  ['antecedentes', 'conocer', 'resultado_14', 'cerrar'].forEach((k) => assert.deepEqual(paso(cap, k).responsables.map((x) => x.nombre), ['Valentina Caballero'], k));
  assert.equal(paso(cap, 'conocer').fecha, '2026-12-04', 'G+3');
  assert.ok(d.mio.some((x) => x.clave === 'conocer'), 'en «Lo mío» de Valentina');
  // La ficha parte en «Nuevo», con Valentina de responsable, sin fila guardada.
  let f = d.comercial.fichas.find((x) => x.capitulo_id === r.capitulo_id);
  assert.equal(f.estado, 'nuevo');
  assert.equal(f.responsable, VALE.email);
  assert.equal(f.empresa, 'Andes');
  // Validaciones.
  assert.ok(C.guardar(db, { capitulo_id: r.capitulo_id, estado: 'inventado' }, VALE)._validationError);
  assert.ok(C.guardar(db, { capitulo_id: r.capitulo_id, gestion: { tipo: 'llamada', nota: '' } }, VALE)._validationError);
  assert.ok(C.guardar(db, { capitulo_id: r.capitulo_id, venta: { linea: 'GDE', monto: 0 } }, VALE)._validationError);
  assert.ok(C.guardar(db, { capitulo_id: r.capitulo_id, venta: { linea: 'Otra', monto: 10 } }, VALE)._validationError);
  assert.ok(C.guardar(db, { capitulo_id: r.capitulo_id }, OTRA)._forbidden);
  // La primera gestión: «Contactado» y el paso «conocer» se marca solo.
  C.guardar(db, { capitulo_id: r.capitulo_id, gestion: { tipo: 'llamada', fecha: '2026-12-04', nota: 'Le interesa GDE para 40 trabajadores' }, proxima_accion: 'Reunión de demo', proxima_fecha: '2026-12-10', lineas: ['GDE'] }, VALE);
  d = P.datos(db, {}, VALE);
  cap = d.capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  assert.ok(paso(cap, 'conocer').hecho_solo);
  f = d.comercial.fichas.find((x) => x.capitulo_id === r.capitulo_id);
  assert.equal(f.estado, 'contactado');
  assert.deepEqual(f.lineas, ['GDE']);
  assert.ok(d.mio_prospectos.some((x) => x.texto === 'Reunión de demo'), 'la próxima acción en «Lo mío»');
  // Una venta: «Cliente», con monto; y el paso «cerrar» se marca solo.
  C.guardar(db, { capitulo_id: r.capitulo_id, venta: { linea: 'GDE', monto: '$1.200.000', fecha: '2026-12-20', detalle: 'Plan anual' } }, VALE);
  C.guardar(db, { capitulo_id: r.capitulo_id, venta: { linea: 'Prevención', monto: 300000, cliente: 'Constructora Sur (referido)' } }, VALE);
  d = P.datos(db, {}, VALE);
  cap = d.capitulos.find((c) => c.capitulo_id === r.capitulo_id);
  f = d.comercial.fichas.find((x) => x.capitulo_id === r.capitulo_id);
  assert.equal(f.estado, 'cliente');
  assert.equal(f.monto, 1500000);
  assert.ok(paso(cap, 'cerrar').hecho_solo);
  assert.equal(d.mio_prospectos.length, 0, 'cerrada: sale de «Lo mío»');
  // Quitar una venta.
  C.guardar(db, { capitulo_id: r.capitulo_id, quitar_venta: f.ventas.find((v) => v.linea === 'Prevención').id }, VALE);
  assert.equal(P.datos(db, {}, VALE).comercial.fichas.find((x) => x.capitulo_id === r.capitulo_id).monto, 1200000);
});

test('podcast comercial: el provecho junta ventas, contactos, oportunidades, referidos y vistas', async () => {
  const db = crearDbConVale();
  P.datos(db, {}, CAMILA);
  const r = P.nuevo(db, { invitado: 'Ana Rojas', fecha_grabacion: '2026-11-20' }, CAMILA);
  // La derivación de Felipe: 2 contactos y 2 líneas con interés.
  D.guardar(db, { minuta_id: r.minuta_id, datos: {
    invitado: { nombre: 'Ana Rojas' },
    contactos: [{ nombre: 'Pedro Paz', empresa: 'Sur' }, { nombre: 'Rosa Díaz' }],
    oportunidades: { GDE: { interes: 'alto' }, 'Prevención': { interes: 'medio' } }
  } }, CAMILA);
  // Un referido que trajo al podcast (invitación ligada a su formulario).
  const I = require('../logica/podcastInvitados');
  const inv = I.crearInvitacion(db, { capitulo_id: r.capitulo_id }, CAMILA);
  I.crearInvitacion(db, { nombre: 'Referido Uno', referido_de: inv.postulacion_id }, CAMILA);
  P.guardar(db, { capitulo_id: r.capitulo_id, vistas: 120 }, CAMILA);
  C.guardar(db, { capitulo_id: r.capitulo_id, gestion: { tipo: 'reunion', nota: 'Demo en su oficina' }, estado: 'propuesta' }, VALE);
  C.guardar(db, { capitulo_id: r.capitulo_id, venta: { linea: 'GDE', monto: 800000 } }, VALE);
  const com = P.datos(db, {}, VALE).comercial;
  const f = com.fichas.find((x) => x.capitulo_id === r.capitulo_id);
  assert.equal(f.contactos.length, 2);
  assert.deepEqual(f.oportunidades.map((o) => o.linea), ['GDE', 'Prevención']);
  assert.deepEqual(f.lineas, ['GDE', 'Prevención'], 'sin anotar, las líneas salen de la derivación');
  assert.equal(f.referidos.length, 1);
  assert.equal(f.reuniones, 1);
  assert.equal(com.totales.invitados, 7);
  assert.equal(com.totales.clientes, 1);
  assert.equal(com.totales.monto, 800000);
  assert.equal(com.totales.referidos, 1);
  assert.equal(com.totales.contactos, 2);
  assert.equal(com.totales.oportunidades, 2);
  assert.equal(com.totales.reuniones, 1);
  assert.equal(com.por_linea.GDE.monto, 800000);
  assert.equal(com.por_linea.GDE.oportunidades, 1);
  assert.equal(com.totales.vistas, 201 + 177 + 335 + 143 + 97 + 32 + 120);
});

test('podcast comercial: «Completar» llena las 6 fichas con lo del capítulo, solo lo vacío y una vez', () => {
  const db = crearDbConVale();
  P.datos(db, {}, CAMILA);
  let d = P.datos(db, {}, VALE);
  assert.equal(d.comercial.por_completar, 6);
  const ramon = d.capitulos.find((c) => c.numero === 2);
  // Valentina ya anotó algo en la ficha de Ramón: no se pisa.
  C.guardar(db, { capitulo_id: ramon.capitulo_id, potencial: 'bajo', proxima_accion: 'Lo anotado por Vale' }, VALE);
  assert.ok(C.completar(db, {}, OTRA)._forbidden);
  const r = C.completar(db, {}, VALE);
  assert.equal(r.fichas, 6);
  d = P.datos(db, {}, VALE);
  const f = (n) => d.comercial.fichas.find((x) => x.numero === n);
  assert.equal(f(2).potencial, 'bajo', 'lo anotado se respeta');
  assert.equal(f(2).proxima_accion, 'Lo anotado por Vale');
  assert.equal(f(2).tipo, 'cliente');
  assert.match(f(2).necesidades, /estado de pago/);
  assert.deepEqual(f(2).lineas, ['GDE', 'HomePymes', 'Prevención']);
  assert.equal(f(6).empresa, 'Liven Inspección');
  assert.equal(f(6).telefono, '+56 9 6497 4907');
  assert.equal(f(5).empresa, 'INACAP Santiago Centro', 'la del capítulo');
  assert.ok(d.comercial.fichas.every((x) => x.tipo && x.potencial && x.perfil && x.abordaje && x.fuente));
  assert.ok(d.comercial.fichas.every((x) => x.estado === 'nuevo'), 'no cambia el estado: lo clasifica Valentina');
  assert.equal(d.comercial.por_completar, 0);
  assert.equal(d.comercial.totales.sin_clasificar, 0);
  assert.equal(d.comercial.totales.por_clase.cliente, 2);
  assert.equal(C.completar(db, {}, VALE).fichas, 0, 'una segunda vez no hace nada');
});

test('podcast comercial (E4-d): el prospecto que ya es cliente se enlaza al maestro de clientes', () => {
  const db = crearDbConVale();
  P.datos(db, {}, CAMILA);
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CLI-76546752', razon_social: 'Constructora Andes Demo SpA', rut: '76.546.752-7', estado: 'Activo', activo: true });
  const r = P.nuevo(db, { invitado: 'Juan Demo', empresa: 'Andes', fecha_grabacion: '2026-12-01' }, CAMILA);
  assert.ok(C.guardar(db, { capitulo_id: r.capitulo_id, es_cliente: 'si', cliente_id: 'CLI-NO-EXISTE' }, VALE)._validationError, 'solo clientes del maestro');
  C.guardar(db, { capitulo_id: r.capitulo_id, es_cliente: 'si', cliente_id: 'CLI-76546752' }, VALE);
  let f = P.datos(db, {}, VALE).comercial.fichas.find((x) => x.capitulo_id === r.capitulo_id);
  assert.equal(f.cliente_id, 'CLI-76546752');
  assert.equal(f.cliente_nombre, 'Constructora Andes Demo SpA');
  assert.equal(f.empresa, 'Andes', 'la empresa del prospecto sigue siendo texto libre');
  // Aparece en el maestro como «Podcast».
  const m = require('../logica/clientesMaestro').listar(db, {}, Object.assign({}, CAMILA, { rol: 'ADM' }));
  assert.deepEqual(m.clientes.find((c) => c.cliente_id === 'CLI-76546752').aparece, [{ modulo: 'Podcast', n: 1 }]);
  // Si deja de ser cliente, se suelta el enlace.
  C.guardar(db, { capitulo_id: r.capitulo_id, es_cliente: 'no' }, VALE);
  f = P.datos(db, {}, VALE).comercial.fichas.find((x) => x.capitulo_id === r.capitulo_id);
  assert.equal(f.cliente_id, '');
});
