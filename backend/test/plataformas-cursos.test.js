'use strict';

// Plataformas 2.0: formación y habilitación por plataforma (09-12). Cursos editables, 8 preguntas al
// azar, nota 70/30, habilitar con 85 % + 10 pedidos con visto bueno, formadora, actualización
// pendiente, certificado por nivel y lo que cambia en Pedidos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const P = require('../logica/plataformas');
const C = require('../logica/plataformasCursos');
const D = require('../logica/plataformasPedidos');
const E = require('../logica/bibliotecaEvaluaciones');
const { ACCIONES } = require('../server/router');

const TABLAS = ['PLAT_CLIENTES', 'PLAT_CLIENTES_HIST', 'PLAT_EQUIPO', 'PLAT_IMPORTACIONES', 'PLAT_PEDIDOS', 'PLAT_PEDIDOS_HIST', 'PLAT_PEDIDO_TIPOS',
  'PLAT_CURSOS', 'PLAT_CURSO_MODULOS', 'PLAT_PREGUNTAS', 'PLAT_CURSO_INTENTOS', 'PLAT_HABILITACIONES', 'PLAT_PRACTICA_EVAL', 'PLAT_FORMACION_HIST',
  'PLAT_PRACTICAS', 'PLAT_TAREAS', 'BIBLIOTECA_VISTAS', 'BIBLIOTECA_INTENTOS', 'BIBLIOTECA_VERSIONES',
  'NOTIFICACIONES_APP', 'BIBLIOTECA_MATERIAL', 'BIBLIOTECA_CERTIFICADOS', 'CAT_CLIENTES', 'CI_MIEMBROS', 'SGC_PERSONAS', 'SGC_ROLES', 'CUENTAS_PORTAL'];
const yo = (email, rol) => ({ email, emails: [email], rol: rol || 'DEV' });
const ADM = yo('admin@homepymes.cl', 'ADM');
const ENC = yo('encargada@homepymes.cl');
const OPE = yo('operativo@homepymes.cl');   // equipo de antes: sigue como estaba hasta que se declare
const PRA = yo('practicante@homepymes.cl');
const NUE = yo('nueva@homepymes.cl');        // llegó después de la formación por plataforma
const GER = yo('gerente@homepymes.cl', 'GERENCIA');
const DIA = 86400000;
let ahora = Date.parse('2026-12-09T13:00:00Z');

function db_() {
  ahora = Date.parse('2026-12-09T13:00:00Z');
  C._fijarReloj(() => ahora);
  D._fijarReloj(() => ahora);
  const db = abrirDb_();
  TABLAS.forEach((h) => sembrarTabla_(db, h, COLUMNAS[h], []));
  P.guardarEquipo(db, { usuario_email: ENC.email, nombre: 'Daniela Soto', rol: 'ENCARGADA' }, ADM);
  P.guardarEquipo(db, { usuario_email: OPE.email, nombre: 'Paula R.', rol: 'APOYO' }, ADM);
  P.guardarEquipo(db, { usuario_email: PRA.email, nombre: 'Ignacio M.', rol: 'PRACTICANTE' }, ADM);
  P.guardarEquipo(db, { usuario_email: NUE.email, nombre: 'Sofía A.', rol: 'APOYO' }, ADM);
  // Antiguos: entraron antes de los cursos. La nueva, después.
  leerFilas_(db, 'PLAT_EQUIPO', COLUMNAS.PLAT_EQUIPO).forEach((e) => {
    actualizarFilaPorId_(db, 'PLAT_EQUIPO', 'equipo_id', e.equipo_id, { creado_en: e.usuario_email === NUE.email ? '2099-01-01T00:00:00.000Z' : '2020-01-01T00:00:00.000Z' });
  });
  return db;
}
const filas = (db, h) => leerFilas_(db, h, COLUMNAS[h]);
const cursoDe = (db, plat) => C.getCursosPlat(db, {}, ENC).cursos.find((c) => c.plataforma === plat);
// Responde bien (o mal) un intento usando el banco guardado.
function rendir(db, ctx, moduloId, bien) {
  const r = C.empezarModuloPlat(db, { modulo_id: moduloId }, ctx);
  assert.ok(r.ok, r.message);
  const banco = filas(db, 'PLAT_PREGUNTAS');
  const resp = {};
  r.preguntas.forEach((p) => { const c = Number(banco.find((x) => x.pregunta_id === p.id).correcta); resp[p.id] = bien ? c : (c + 1) % p.opciones.length; });
  return C.responderModuloPlat(db, { intento_id: r.intento_id, respuestas: resp }, ctx);
}
function pedidosRevisados(db, email, plat, n) {
  for (let i = 0; i < n; i++) {
    agregarFila_(db, 'PLAT_PEDIDOS', { pedido_id: 'pd-' + plat + email + i, numero: 'PL-9' + i, tipo: 'CONSULTA', titulo: 'Consulta ' + i, plataforma: plat,
      estado: 'CERRADO', resuelto_por: email, revisado: 'TRUE', resuelto_en: new Date(ahora).toISOString(), creado_en: new Date(ahora).toISOString(), activo: 'TRUE' });
  }
}
function habilitar(db, ctx, plat) {
  C.asignarPlataformaPlat(db, { email: ctx.email, plataforma: plat }, ENC);
  cursoDe(db, plat).modulos.filter((m) => m.tipo === 'OBLIGATORIO' && m.evaluable).forEach((m) => assert.equal(rendir(db, ctx, m.modulo_id, true).aprobado, true));
  assert.ok(C.guardarPracticaPlat(db, { email: ctx.email, plataforma: plat, criterios: { flujo: 5, sin_ayuda: 5, explica: 4, registra: 5 }, comentario: 'Muy bien' }, ENC).ok);
  pedidosRevisados(db, ctx.email, plat, 10);
  return C.confirmarNivelPlat(db, { email: ctx.email, plataforma: plat, nivel: 'HABILITADA' }, ENC);
}

test('carga inicial: un curso por plataforma, inducciones internas, módulos de la Biblioteca y bancos de más de 8', () => {
  const db = db_();
  const r = C.getCursosPlat(db, {}, ENC);
  assert.deepEqual(r.cursos.filter((c) => c.tipo === 'PLATAFORMA').map((c) => c.plataforma), ['GDE', 'GI', 'HPD', 'TASKY', 'AZEMI']);
  assert.deepEqual(r.cursos.filter((c) => c.tipo === 'INTERNA').map((c) => c.plataforma), ['SIGSO', 'PORTALASESOR']);
  const gi = r.cursos.find((c) => c.plataforma === 'GI');
  const charlas = gi.modulos.find((m) => m.codigos.indexOf('RLD-06') !== -1);
  assert.equal(charlas.n_preguntas, 8, 'copia el banco de la evaluación RLD-06');
  const gde = r.cursos.find((c) => c.plataforma === 'GDE');
  assert.ok(gde.modulos.filter((m) => m.tipo === 'OBLIGATORIO').every((m) => m.n_preguntas >= 10), 'banco de 10 o más');
  assert.equal(gde.modulos.find((m) => m.tipo === 'PREPARACION').evaluable, false);
  // No se vuelve a cargar: cambiar o borrar no resucita lo de la carga inicial.
  assert.ok(C.guardarCursoPlat(db, { curso_id: gde.curso_id, titulo: 'GDE para el equipo', descripcion: 'x' }, ENC).ok);
  assert.equal(C.getCursosPlat(db, {}, ENC).cursos.filter((c) => c.plataforma === 'GDE').length, 1);
  assert.equal(cursoDe(db, 'GDE').titulo, 'GDE para el equipo');
  // Todas las preguntas de la carga inicial tienen 4 alternativas y una correcta válida.
  filas(db, 'PLAT_PREGUNTAS').forEach((p) => { const o = JSON.parse(p.opciones); assert.equal(o.length, 4, p.texto); assert.ok(Number(p.correcta) >= 0 && Number(p.correcta) < 4); });
});

test('quien rinde nunca recibe la correcta; la encargada y la jefatura sí ven el banco completo', () => {
  const db = db_();
  const op = C.getCursosPlat(db, {}, OPE);
  assert.equal(op.puede.ver_respuestas, false);
  assert.ok(op.cursos.every((c) => c.modulos.every((m) => m.preguntas.length === 0)));
  assert.equal(C.getCursosPlat(db, {}, GER).puede.ver_respuestas, true);
  assert.equal(C.getCursosPlat(db, {}, GER).puede.editar, false, 'la jefatura mira, no edita');
  const mod = cursoDe(db, 'GDE').modulos[0];
  const r = C.empezarModuloPlat(db, { modulo_id: mod.modulo_id }, OPE);
  assert.equal(r.preguntas.length, 8, 'saca 8 del banco de 10');
  assert.ok(r.preguntas.every((p) => p.correcta === undefined));
  assert.equal(C.getCursosPlat(db, {}, yo('otro@homepymes.cl'))._forbidden, true, 'fuera del departamento no ve los cursos');
});

test('rendir: pide ver el video si está en la Biblioteca, corrige en el servidor, espera tras reprobar y no se responde dos veces', () => {
  const db = db_();
  const mod = cursoDe(db, 'GDE').modulos[0];
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', { material_id: 'm-gde06', codigo: 'GDE-06', titulo: 'Un día con GDE', empresa: 'GDE', activa: 'TRUE', estado: 'VIGENTE', link: 'https://example.com/v' });
  const sinVer = C.empezarModuloPlat(db, { modulo_id: mod.modulo_id }, OPE);
  assert.equal(sinVer._validationError, true);
  assert.match(sinVer.message, /GDE-06/);
  agregarFila_(db, 'BIBLIOTECA_VISTAS', { vista_id: 'v1', material_id: 'm-gde06', codigo: 'GDE-06', usuario_email: OPE.email, fecha: new Date(ahora).toISOString() });
  const mal = rendir(db, OPE, mod.modulo_id, false);
  assert.equal(mal.aprobado, false);
  assert.equal(mal.pct, 0);
  assert.equal(C.empezarModuloPlat(db, { modulo_id: mod.modulo_id }, OPE)._validationError, true, 'espera 2 minutos');
  ahora += 3 * 60000;
  const r = C.empezarModuloPlat(db, { modulo_id: mod.modulo_id }, OPE);
  assert.equal(C.responderModuloPlat(db, { intento_id: r.intento_id, respuestas: {} }, OPE)._validationError, true, 'faltan respuestas');
  assert.equal(C.responderModuloPlat(db, { intento_id: r.intento_id, respuestas: {} }, PRA)._validationError, true, 'el intento es de otra persona');
  const banco = filas(db, 'PLAT_PREGUNTAS');
  const resp = {};
  r.preguntas.forEach((p) => { resp[p.id] = Number(banco.find((x) => x.pregunta_id === p.id).correcta); });
  assert.equal(C.responderModuloPlat(db, { intento_id: r.intento_id, respuestas: resp }, OPE).pct, 100);
  assert.equal(C.responderModuloPlat(db, { intento_id: r.intento_id, respuestas: resp }, OPE)._validationError, true, 'no se corrige dos veces');
  // Un módulo en preparación no se rinde.
  const prep = cursoDe(db, 'GDE').modulos.find((m) => m.tipo === 'PREPARACION');
  assert.equal(C.empezarModuloPlat(db, { modulo_id: prep.modulo_id }, OPE)._validationError, true);
});

test('habilitar: 85 % (70 evaluaciones + 30 práctica) + 10 pedidos con visto bueno; SIGSO avisa y la encargada confirma con certificado', () => {
  const db = db_();
  assert.ok(C.asignarPlataformaPlat(db, { email: PRA.email, plataforma: 'GDE' }, ENC).ok);
  assert.equal(C.asignarPlataformaPlat(db, { email: PRA.email, plataforma: 'GDE' }, OPE)._forbidden, true, 'solo la encargada asigna');
  const obl = cursoDe(db, 'GDE').modulos.filter((m) => m.tipo === 'OBLIGATORIO');
  obl.forEach((m) => rendir(db, PRA, m.modulo_id, true));
  let s = C.getDetalleFormacionPlat(db, { email: PRA.email, plataforma: 'GDE' }, ENC).estado;
  assert.equal(s.nivel, 'FORMACION');
  assert.equal(s.eval_pct, 100);
  assert.equal(s.nota, null, 'sin práctica no hay nota');
  assert.equal(s.lista_habilitar, false);
  assert.equal(C.guardarPracticaPlat(db, { email: PRA.email, plataforma: 'GDE', criterios: { flujo: 6, sin_ayuda: 4, explica: 4, registra: 4 } }, ENC)._validationError, true, 'de 1 a 5');
  // Práctica 3,3,3,3 = 60 % → nota 0,7×100 + 0,3×60 = 88 %.
  C.guardarPracticaPlat(db, { email: PRA.email, plataforma: 'GDE', criterios: { flujo: 3, sin_ayuda: 3, explica: 3, registra: 3 } }, ENC);
  s = C.getDetalleFormacionPlat(db, { email: PRA.email, plataforma: 'GDE' }, ENC).estado;
  assert.equal(s.nota, 88);
  assert.equal(s.requisitos.find((r) => r.id === 'pedidos').ok, false);
  pedidosRevisados(db, PRA.email, 'GDE', 9);
  pedidosRevisados(db, PRA.email, 'GI', 5); // de otra plataforma: no cuentan
  assert.equal(C.confirmarNivelPlat(db, { email: PRA.email, plataforma: 'GDE' }, ENC)._validationError, true, 'faltan pedidos');
  agregarFila_(db, 'PLAT_PEDIDOS', { pedido_id: 'pd-ult', numero: 'PL-99', plataforma: 'GDE', estado: 'RESUELTO', resuelto_por: PRA.email, revisado: 'TRUE', activo: 'TRUE' });
  // La práctica dispara el aviso de «lista» a la encargada.
  C.guardarPracticaPlat(db, { email: PRA.email, plataforma: 'GDE', criterios: { flujo: 3, sin_ayuda: 3, explica: 3, registra: 3 } }, ENC);
  const m = C.getMatrizFormacionPlat(db, {}, ENC);
  assert.ok(m.alertas.some((a) => a.tipo === 'LISTA' && a.email === PRA.email && a.plataforma === 'GDE'));
  assert.equal(m.personas.find((p) => p.email === PRA.email).celdas.GDE.lista_habilitar, true);
  assert.equal(C.confirmarNivelPlat(db, { email: PRA.email, plataforma: 'GDE' }, OPE)._forbidden, true);
  const ok = C.confirmarNivelPlat(db, { email: PRA.email, plataforma: 'GDE' }, ENC);
  assert.ok(ok.ok, ok.message);
  const cert = filas(db, 'BIBLIOTECA_CERTIFICADOS').find((c) => c.certificado_id === ok.certificado_id);
  assert.equal(cert.codigo, 'HAB-GDE');
  assert.equal(cert.firmado_por, 'Daniela Soto', 'lo firma la encargada');
  assert.equal(cert.nivel, 'HABILITADA');
  assert.equal(Number(cert.pct), 88);
  const html = E.certificadoHtml(cert);
  assert.match(html, /Habilitada/);
  assert.match(html, /Daniela Soto/);
  assert.match(html, /#1E4FC2/, 'color de GDE');
  assert.doesNotMatch(html, /#2BD698/);
  assert.equal(C.nivelEn_(db, PRA.email, 'GDE'), 'HABILITADA');
});

test('pedidos: revisión y «tomar» según la habilitación en ESA plataforma; el equipo de antes sigue igual hasta declararse', () => {
  const db = db_();
  C.getCursosPlat(db, {}, ENC); // ya existe la formación por plataforma
  assert.equal(C.requiereRevision_(db, ENC.email, 'GDE'), false, 'la encargada nunca');
  assert.equal(C.requiereRevision_(db, OPE.email, 'GDE'), false, 'antigua sin declarar: como antes');
  assert.equal(C.requiereRevision_(db, PRA.email, 'GDE'), true, 'practicante: como antes');
  assert.equal(C.requiereRevision_(db, NUE.email, 'GDE'), true, 'la nueva, sin habilitar: revisión');
  assert.equal(C.requiereRevision_(db, NUE.email, ''), true);
  // Se declara a la antigua: habilitada en GDE, nada en GI.
  assert.ok(C.declararNivelPlat(db, { email: OPE.email, plataforma: 'GDE', nivel: 'HABILITADA', comentario: 'Lleva un año' }, ENC).ok);
  assert.equal(C.requiereRevision_(db, OPE.email, 'GDE'), false);
  assert.equal(C.requiereRevision_(db, OPE.email, 'GI'), true, 'en GI ya no: tiene que formarse');
  assert.equal(C.requiereRevision_(db, OPE.email, ''), false, 'pedido sin plataforma: basta una');
  // En Pedidos: la nueva no toma lo sin asignar y lo que resuelve queda por revisar.
  const cli = P.guardarCliente(db, { nombre: 'Constructora Andes SpA' }, ADM).cliente.cliente_id;
  const p1 = D.crearPedido(db, { tipo: 'CONSULTA', titulo: 'Cómo subir la planilla', cliente_id: cli, plataforma: 'GDE' }, yo('comercial@homepymes.cl'));
  const bandejaNue = D.getPedidos(db, {}, NUE).bandeja.find((p) => p.pedido_id === p1.pedido_id);
  assert.equal(bandejaNue.puede_tomar, false);
  assert.equal(D.accionPedido(db, { pedido_id: p1.pedido_id, accion: 'tomar' }, NUE)._forbidden, true);
  assert.equal(D.getPedidos(db, {}, OPE).bandeja.find((p) => p.pedido_id === p1.pedido_id).puede_tomar, true);
  D.accionPedido(db, { pedido_id: p1.pedido_id, accion: 'asignar', responsable_email: NUE.email }, ENC);
  assert.equal(D.accionPedido(db, { pedido_id: p1.pedido_id, accion: 'resolver', texto: 'Listo' }, NUE).estado, 'POR_REVISAR');
  // Una habilitada (no formadora) no da visto bueno; una formadora de GDE sí.
  assert.equal(D.accionPedido(db, { pedido_id: p1.pedido_id, accion: 'visto_bueno' }, OPE)._forbidden, true);
  assert.equal(D.getPedidos(db, {}, OPE).bandeja.find((p) => p.pedido_id === p1.pedido_id).puede_revisar, false);
  C.declararNivelPlat(db, { email: OPE.email, plataforma: 'GDE', nivel: 'FORMADORA' }, ENC);
  assert.equal(D.getPedidos(db, {}, OPE).bandeja.find((p) => p.pedido_id === p1.pedido_id).puede_revisar, true);
  assert.equal(D.accionPedido(db, { pedido_id: p1.pedido_id, accion: 'visto_bueno' }, OPE).estado, 'RESUELTO');
  assert.equal(filas(db, 'PLAT_PEDIDOS').find((p) => p.pedido_id === p1.pedido_id).revisado, true);
});

test('actualización pendiente: módulo obligatorio nuevo o versión nueva; sigue habilitada y vence a los 30 días', () => {
  const db = db_();
  assert.ok(habilitar(db, OPE, 'GDE').ok);
  ahora += DIA;
  const curso = cursoDe(db, 'GDE');
  assert.equal(C.guardarModuloPlat(db, { curso_id: curso.curso_id, titulo: 'Firma electrónica', tipo: 'OBLIGATORIO' }, OPE)._forbidden, true, 'solo edita la encargada');
  const nuevo = C.guardarModuloPlat(db, { curso_id: curso.curso_id, titulo: 'Firma electrónica', tipo: 'OBLIGATORIO', codigos: 'gde-r2, ??' }, ENC);
  assert.ok(nuevo.ok);
  assert.deepEqual(cursoDe(db, 'GDE').modulos.find((m) => m.modulo_id === nuevo.modulo_id).codigos, ['GDE-R2']);
  let s = C.getDetalleFormacionPlat(db, { email: OPE.email, plataforma: 'GDE' }, OPE).estado;
  assert.equal(s.nivel, 'HABILITADA');
  assert.equal(s.actualizacion.length, 1);
  assert.equal(s.actualizacion[0].vencida, false);
  assert.equal(C.requiereRevision_(db, OPE.email, 'GDE'), false, 'sigue habilitada');
  ahora += 31 * DIA;
  s = C.getDetalleFormacionPlat(db, { email: OPE.email, plataforma: 'GDE' }, OPE).estado;
  assert.equal(s.actualizacion[0].vencida, true);
  assert.ok(C.getMatrizFormacionPlat(db, {}, GER).alertas.some((a) => a.tipo === 'ACTUALIZACION' && a.vencida));
  // Se le cargan preguntas, la rinde y queda al día.
  for (let i = 0; i < 4; i++) assert.ok(C.guardarPreguntaPlat(db, { modulo_id: nuevo.modulo_id, texto: 'Pregunta ' + i, opciones: ['Sí', 'No', 'A veces'], correcta: 0 }, ENC).ok);
  assert.equal(C.guardarPreguntaPlat(db, { modulo_id: nuevo.modulo_id, texto: 'Mala', opciones: ['Sí', 'sí'], correcta: 0 }, ENC)._validationError, true, 'repetidas');
  assert.equal(C.guardarPreguntaPlat(db, { modulo_id: nuevo.modulo_id, texto: 'Mala', opciones: ['Sí', 'No'], correcta: 2 }, ENC)._validationError, true, 'sin correcta válida');
  assert.equal(rendir(db, OPE, nuevo.modulo_id, true).aprobado, true);
  assert.equal(C.getDetalleFormacionPlat(db, { email: OPE.email, plataforma: 'GDE' }, OPE).estado.actualizacion.length, 0);
  // Versión nueva de un módulo que ya aprobó: hay que volver a rendirlo.
  ahora += DIA;
  const v = C.guardarModuloPlat(db, { modulo_id: nuevo.modulo_id, titulo: 'Firma electrónica', tipo: 'OBLIGATORIO', nueva_version: true }, ENC);
  assert.equal(v.version, 2);
  s = C.getDetalleFormacionPlat(db, { email: OPE.email, plataforma: 'GDE' }, OPE).estado;
  assert.equal(s.actualizacion.length, 1);
  assert.equal(s.modulos.find((m) => m.modulo_id === nuevo.modulo_id).intentos_antiguos, 1);
});

test('formadora: 3 meses habilitada + 90 %; el certificado nuevo reemplaza al anterior y la verificación lo dice', () => {
  const db = db_();
  const h = habilitar(db, OPE, 'GDE');
  assert.equal(C.confirmarNivelPlat(db, { email: OPE.email, plataforma: 'GDE', nivel: 'FORMADORA' }, ENC)._validationError, true, 'todavía no pasan 3 meses');
  ahora += 91 * DIA;
  assert.equal(C.getDetalleFormacionPlat(db, { email: OPE.email, plataforma: 'GDE' }, ENC).estado.lista_formadora, true, 'nota 96 % y 91 días');
  const f = C.confirmarNivelPlat(db, { email: OPE.email, plataforma: 'GDE', nivel: 'FORMADORA' }, ENC);
  assert.ok(f.ok, f.message);
  const certs = filas(db, 'BIBLIOTECA_CERTIFICADOS');
  const viejo = certs.find((c) => c.certificado_id === h.certificado_id);
  assert.equal(viejo.activo, 'FALSE');
  assert.equal(viejo.reemplazado_por, f.folio);
  assert.match(E.verificarHtml(db, viejo.codigo_verificacion), /reemplazado/i);
  assert.match(E.verificarHtml(db, viejo.codigo_verificacion), new RegExp(f.folio));
  const nuevo = certs.find((c) => c.certificado_id === f.certificado_id);
  assert.match(E.verificarHtml(db, nuevo.codigo_verificacion), /Formadora en GDE/);
  assert.equal(C.nivelEn_(db, OPE.email, 'GDE'), 'FORMADORA');
});

test('matriz y detalle: solo encargada y jefatura; alertas de 30 días sin avance y de nivel sin declarar', () => {
  const db = db_();
  assert.equal(C.getMatrizFormacionPlat(db, {}, OPE)._forbidden, true);
  assert.equal(C.getDetalleFormacionPlat(db, { email: PRA.email, plataforma: 'GDE' }, OPE)._forbidden, true, 'no ve la de otra persona');
  C.asignarPlataformaPlat(db, { email: PRA.email, plataforma: 'GI' }, ENC);
  let m = C.getMatrizFormacionPlat(db, {}, GER);
  assert.deepEqual(m.plataformas.map((p) => p.id), ['GDE', 'GI', 'HPD', 'TASKY', 'AZEMI']);
  assert.ok(m.alertas.some((a) => a.tipo === 'SIN_NIVEL' && a.email === OPE.email && /declarar/.test(a.texto)));
  assert.ok(m.alertas.some((a) => a.tipo === 'SIN_NIVEL' && a.email === NUE.email && /revisión/.test(a.texto)));
  assert.ok(!m.alertas.some((a) => a.tipo === 'SIN_AVANCE'));
  ahora += 31 * DIA;
  m = C.getMatrizFormacionPlat(db, {}, ENC);
  assert.ok(m.alertas.some((a) => a.tipo === 'SIN_AVANCE' && a.email === PRA.email && a.plataforma === 'GI'));
  assert.ok(C.comentarFormacionPlat(db, { email: PRA.email, plataforma: 'GI', texto: 'Retoma el módulo de charlas esta semana' }, ENC).ok);
  const d = C.getDetalleFormacionPlat(db, { email: PRA.email, plataforma: 'GI' }, ENC);
  assert.ok(d.historia.some((x) => x.accion === 'COMENTARIO'));
  assert.equal(C.getMiFormacionPlat(db, {}, PRA).comentarios[0].texto, 'Retoma el módulo de charlas esta semana');
  // Inducciones internas, sin niveles.
  const mi = C.getMiFormacionPlat(db, {}, PRA);
  assert.deepEqual(mi.internos.map((x) => x.plataforma), ['SIGSO', 'PORTALASESOR']);
  assert.equal(mi.internos[0].nivel, undefined);
});

test('práctica institucional: con plataformas asignadas, su 40 % toma las notas de los módulos de plataforma', () => {
  const db = db_();
  assert.equal(C.notasParaPractica_(db, PRA.email), null, 'sin plataformas: sigue con la Biblioteca');
  C.asignarPlataformaPlat(db, { email: PRA.email, plataforma: 'HPD' }, ENC);
  const hp = cursoDe(db, 'HPD').modulos.find((m) => m.tipo === 'OBLIGATORIO');
  rendir(db, PRA, hp.modulo_id, true);
  const d = C.notasParaPractica_(db, PRA.email);
  assert.equal(d.length, 1);
  assert.equal(d[0].mejor_pct, 100);
  const F = require('../logica/plataformasFormacion');
  const f = F.getFormacion(db, {}, ENC);
  const yoPra = (f.practicantes || f.personas || []).find((x) => x.email === PRA.email || x.usuario_email === PRA.email);
  if (yoPra && yoPra.evaluaciones) assert.equal(yoPra.evaluaciones.asignadas, 1);
});

test('editor: cursos internos nuevos, módulos y borrar; las acciones están en el router', () => {
  const db = db_();
  const r = C.guardarCursoPlat(db, { tipo: 'INTERNA', titulo: 'Inducción: Finanzas para Plataformas' }, ENC);
  assert.ok(r.ok);
  assert.equal(C.guardarCursoPlat(db, { tipo: 'PLATAFORMA', plataforma: 'GDE', titulo: 'Otro GDE' }, ENC)._validationError, true, 'una plataforma, un curso');
  const mod = C.guardarModuloPlat(db, { curso_id: r.curso_id, titulo: 'Cómo pedir un pago', tipo: 'COMPLEMENTARIO' }, ADM);
  assert.ok(mod.ok, 'quien administra también edita');
  assert.ok(C.guardarModuloPlat(db, { modulo_id: mod.modulo_id, borrar: true }, ENC).ok);
  assert.equal(C.getCursosPlat(db, {}, ENC).cursos.find((c) => c.curso_id === r.curso_id).modulos.length, 0);
  ['getMiFormacionPlat', 'getMatrizFormacionPlat', 'getDetalleFormacionPlat', 'empezarModuloPlat', 'responderModuloPlat', 'asignarPlataformaPlat',
    'declararNivelPlat', 'guardarPracticaPlat', 'comentarFormacionPlat', 'confirmarNivelPlat', 'descargarCertificadoPlat', 'getCursosPlat',
    'guardarCursoPlat', 'guardarModuloPlat', 'guardarPreguntaPlat'].forEach((a) => assert.equal(typeof ACCIONES[a], 'function', a));
});
