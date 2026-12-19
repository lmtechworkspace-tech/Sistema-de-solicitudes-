'use strict';

/**
 * Respaldo documental (v17): el equipo pide documentos a un cliente del maestro
 * y el cliente sube con un enlace sin clave. Acceso del equipo, pedido, página
 * pública (ver, marcar, subir, quitar, enviar), revisión y vida del enlace.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Almacenamiento = require('../logica/almacenamiento');
const R = require('../logica/respaldoDocumental');
const CuentasPortal = require('../logica/cuentasPortal');
const { ejecutarAccion } = require('../server/router');

const FRANCISCA = { email: 'francisca@homepymes.cl', rol: 'DEV', modulos: ['respaldo_documental'] };
const LISSETH = { email: 'lisseth@homepymes.cl', rol: 'DEV', modulos: ['respaldo_documental', 'hompy'] };
const ADM = { email: 'luis@homepymes.cl', rol: 'ADM', modulos: [] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: ['proyectos'] };
const CEL = { ip: '10.0.0.1', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };

const JPG = (n) => Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.from('foto ' + n)]);
const PDF = (n) => Buffer.from('%PDF-1.7 documento ' + n);

function crear(t) {
  R.limpiarTopes_();
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'francisca', nombre: 'Francisca Rojas', emails: JSON.stringify(['francisca@homepymes.cl']), activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-1', razon_social: 'Constructora Los Aromos SpA', rut: '765432103', correo: 'contacto@losaromos.cl', estado: 'Activo', bloqueo: '', activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-2', razon_social: 'Panadería Bloqueada Ltda', rut: '111111111', estado: 'Activo', bloqueo: 'Bloqueado', activo: true });
  const bucket = new Map();
  if (t) {
    t.mock.method(Almacenamiento, 'subirArchivo_', async (clave, b64, mime) => { bucket.set(clave, { b64, mime }); return { ok: true, clave }; });
    t.mock.method(Almacenamiento, 'descargarArchivo_', async (clave) => {
      const x = bucket.get(clave);
      return x ? { ok: true, contenido_base64: x.b64, content_type: x.mime } : { ok: false, message: 'no' };
    });
  }
  return { db, bucket };
}
const rechazado = (r) => r && r._forbidden === true;
const invalido = (r) => r && r._validationError === true;
function nuevo(db, extra) {
  return R.crearPedido(db, Object.assign({
    cliente_id: 'CL-1', periodo: '2026-11', mensaje: 'Hola, los de noviembre',
    items: [{ tipo_id: 'RDT-pat', obligatorio: true }, { tipo_id: 'RDT-bol', obligatorio: true }, { tipo_id: 'RDT-ser', obligatorio: false }]
  }, extra || {}), FRANCISCA);
}
const tokenDe = (r) => r.enlace.split('#t=')[1];

test('acceso: solo con el módulo, o Administrador', () => {
  const { db } = crear();
  assert.ok(rechazado(R.datos(db, {}, OTRA)));
  assert.ok(rechazado(R.datos(db, {}, null)));
  assert.ok(rechazado(R.crearPedido(db, {}, OTRA)));
  assert.ok(!rechazado(R.datos(db, {}, FRANCISCA)));
  assert.ok(!rechazado(R.datos(db, {}, ADM)), 'el Administrador entra (activa y supervisa)');
  assert.ok(CuentasPortal.MODULOS_VALIDOS.includes('respaldo_documental'), 'se asigna desde Administración');
  assert.ok(!Object.values(CuentasPortal.MODULOS_POR_ROL).some((l) => l.includes('respaldo_documental')), 'no viene en ningún rol por defecto');
});

test('datos: catálogo sembrado, plantillas y solo clientes vigentes', () => {
  const { db } = crear();
  const d = R.datos(db, {}, FRANCISCA);
  assert.ok(d.tipos.length >= 9);
  assert.ok(d.tipos.some((t) => t.nombre === 'Servicios básicos' && t.pregunta === '¿Se facturan?' && t.respuesta_tipo === 'SINO'));
  assert.ok(d.tipos.some((t) => t.nombre === 'Retiros de socios' && t.respuesta_tipo === 'MONTO'));
  ['Facturas de compra', 'Contratos de arriendo', 'Contratos vigentes', 'Liquidaciones'].forEach((n) => assert.ok(!d.tipos.some((t) => t.nombre === n), n + ' salió del catálogo (v18)'));
  assert.deepEqual(d.plantillas.map((p) => p.id), ['RDP-mensual', 'RDP-ingreso', 'RDP-activos']);
  assert.deepEqual(d.clientes.map((c) => c.cliente_id), ['CL-1'], 'el bloqueado no se ofrece');
  assert.equal(d.clientes[0].rut, '76.543.210-3');
  assert.match(d.mes_sugerido, /^\d{4}-\d{2}$/);
});

test('crear pedido: valida, agrega «Otros», folio correlativo y no duplica el período', () => {
  const { db } = crear();
  assert.ok(invalido(R.crearPedido(db, { cliente_id: 'CL-2', periodo: '2026-11', items: [{ tipo_id: 'RDT-pat' }] }, FRANCISCA)), 'cliente bloqueado');
  assert.ok(invalido(R.crearPedido(db, { cliente_id: 'CL-1', periodo: '2026-11', items: [] }, FRANCISCA)), 'sin documentos');
  assert.ok(invalido(R.crearPedido(db, { cliente_id: 'CL-1', periodo: '', items: [{ tipo_id: 'RDT-pat' }] }, FRANCISCA)), 'sin período');
  assert.ok(invalido(nuevo(db, { fecha_limite: '2020-01-01' })), 'fecha límite pasada');
  const r = nuevo(db);
  assert.match(r.pedido.folio, /^RD-\d{4}-0001$/);
  assert.equal(r.pedido.periodo_txt, 'Noviembre 2026');
  assert.equal(r.pedido.estado, 'ENVIADO');
  assert.equal(r.pedido.creado_por_nombre, 'Francisca Rojas');
  assert.deepEqual(r.pedido.items.map((i) => i.nombre), ['Patente comercial', 'Boletas', 'Servicios básicos', 'Otros documentos']);
  assert.equal(r.pedido.items[3].obligatorio, false);
  assert.match(r.enlace, /\/documentos\.html#t=[A-Za-z0-9_-]{32}$/);
  assert.ok(invalido(nuevo(db)), 'ya hay uno abierto para ese cliente y período');
  const r2 = R.crearPedido(db, { cliente_id: 'CL-1', periodo_txt: 'Renta AT2027', items: [{ tipo_id: 'RDT-pat' }] }, LISSETH);
  assert.match(r2.pedido.folio, /-0002$/);
  assert.equal(r2.pedido.periodo_txt, 'Renta AT2027');
  const d = R.datos(db, {}, FRANCISCA);
  assert.equal(d.pedidos.length, 2);
  assert.equal(d.pedidos.find((p) => p.folio === r.pedido.folio).mio, true);
  assert.equal(d.pedidos.find((p) => p.folio === r2.pedido.folio).mio, false);
});

test('página pública: enlace inválido, apertura, «no tuve» y pregunta', () => {
  const { db } = crear();
  const r = nuevo(db);
  const t = tokenDe(r);
  assert.ok(invalido(R.publicoVer(db, { t: 'inventado' }, CEL)));
  assert.ok(invalido(R.publicoVer(db, { t: t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A') }, CEL)));
  const v = R.publicoVer(db, { t }, CEL);
  assert.equal(v.empresa, 'Constructora Los Aromos SpA');
  assert.equal(v.periodo_txt, 'Noviembre 2026');
  assert.equal(v.abierto, true);
  assert.equal(v.items.length, 4);
  assert.equal(v.total, 4);
  assert.equal(v.token, undefined, 'la vista pública no repite datos internos');
  assert.equal(R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).estado, 'ABIERTO');
  const ser = v.items.find((i) => i.nombre === 'Servicios básicos');
  const fac = v.items.find((i) => i.nombre === 'Patente comercial');
  assert.ok(invalido(R.publicoMarcar(db, { t, item_id: fac.item_id, respuesta: 'SI' }, CEL)), 'facturas no tiene pregunta');
  let v2 = R.publicoMarcar(db, { t, item_id: ser.item_id, respuesta: 'SI' }, CEL);
  assert.equal(v2.items.find((i) => i.item_id === ser.item_id).respuesta, 'SI');
  v2 = R.publicoMarcar(db, { t, item_id: ser.item_id, sin_movimiento: true }, CEL);
  const s = v2.items.find((i) => i.item_id === ser.item_id);
  assert.equal(s.estado, 'SIN_MOVIMIENTO');
  assert.equal(v2.listos, 1);
  assert.ok(v2.faltan_obligatorios.includes('Patente comercial'));
  assert.equal(R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).estado, 'EN_CURSO');
});

test('subir: tipo por firma, reintento sin duplicar, mismo archivo, quitar y aprobado intocable', async (t) => {
  const { db, bucket } = crear(t);
  const r = nuevo(db);
  const tok = tokenDe(r);
  const v = R.publicoVer(db, { t: tok }, CEL);
  const fac = v.items[0], bol = v.items[1];
  const exe = await R.publicoSubir(db, { t: tok, item_id: fac.item_id, nombre: 'virus.exe', buffer: Buffer.from([0x4D, 0x5A, 0x90, 0x00, 1, 2]) }, CEL);
  assert.ok(invalido(exe));
  const falso = await R.publicoSubir(db, { t: tok, item_id: fac.item_id, nombre: 'factura.pdf', buffer: Buffer.from('MZ no es un pdf') }, CEL);
  assert.ok(invalido(falso), 'la extensión no manda');
  assert.ok(invalido(await R.publicoSubir(db, { t: tok, item_id: 'otro', nombre: 'a.jpg', buffer: JPG(1) }, CEL)), 'ítem ajeno');
  assert.ok(invalido(await R.publicoSubir(db, { t: 'malo', item_id: fac.item_id, nombre: 'a.jpg', buffer: JPG(1) }, CEL)));

  const s1 = await R.publicoSubir(db, { t: tok, item_id: fac.item_id, nombre: 'IMG_2041.jpg', clave: 'c-1', buffer: JPG(1) }, CEL);
  assert.ok(s1.archivo_id);
  assert.equal(bucket.size, 1);
  const k = [...bucket.keys()][0];
  assert.match(k, /^respaldo\/CL-1\/2026-11\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/);
  const rep = await R.publicoSubir(db, { t: tok, item_id: fac.item_id, nombre: 'IMG_2041.jpg', clave: 'c-1', buffer: JPG(1) }, CEL);
  assert.equal(rep.repetido, true);
  assert.equal(rep.archivo_id, s1.archivo_id);
  const mismo = await R.publicoSubir(db, { t: tok, item_id: bol.item_id, nombre: 'copia.jpg', clave: 'c-2', buffer: JPG(1) }, CEL);
  assert.equal(mismo.repetido, true);
  assert.match(mismo.aviso, /Patente comercial/);
  assert.equal(bucket.size, 1, 'ni el reintento ni la copia vuelven a subir');

  // Dos subidas simultáneas con la misma clave: una sola fila.
  const [a, b] = await Promise.all([
    R.publicoSubir(db, { t: tok, item_id: fac.item_id, nombre: 'f.pdf', clave: 'c-3', buffer: PDF(3) }, CEL),
    R.publicoSubir(db, { t: tok, item_id: fac.item_id, nombre: 'f.pdf', clave: 'c-3', buffer: PDF(3) }, CEL)
  ]);
  assert.equal(a.archivo_id, b.archivo_id);
  const filas = leerFilas_(db, 'RD_ARCHIVOS', COLUMNAS.RD_ARCHIVOS);
  assert.equal(filas.length, 2);
  assert.equal(filas[0].dispositivo, 'celular');
  assert.equal(filas[0].nombre_ordenado, '2026-11_Patente-comercial_001.jpg');
  assert.equal(filas[1].nombre_ordenado, '2026-11_Patente-comercial_002.pdf');

  const v2 = R.publicoVer(db, { t: tok }, CEL);
  assert.equal(v2.items[0].estado, 'SUBIDO');
  assert.equal(v2.items[0].archivos.length, 2);
  assert.ok(invalido(R.publicoMarcar(db, { t: tok, item_id: fac.item_id, sin_movimiento: true }, CEL)), 'no tuve con archivos subidos');

  // Quitar: lo suyo sí; lo aprobado no.
  const det = R.revisarArchivo(db, { archivo_id: s1.archivo_id, revision: 'APROBADO' }, FRANCISCA);
  assert.equal(det.items[0].archivos.find((x) => x.archivo_id === s1.archivo_id).revision, 'APROBADO');
  assert.ok(invalido(R.publicoQuitar(db, { t: tok, archivo_id: s1.archivo_id }, CEL)));
  const q = R.publicoQuitar(db, { t: tok, archivo_id: a.archivo_id }, CEL);
  assert.equal(q.items[0].archivos.length, 1);
  assert.equal(q.items[0].estado, 'APROBADO', 'queda solo lo aprobado');
  assert.ok(R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).registro.some((x) => x.accion === 'QUITO'));

  // El equipo abre el archivo con su llave; sin ella, nada.
  const url = det.items[0].archivos[0].url;
  const llave = url.split('?k=')[1];
  assert.equal(await R.servirArchivo(db, s1.archivo_id, 'llave-mala'), null);
  const servido = await R.servirArchivo(db, s1.archivo_id, llave);
  assert.equal(servido.mime, 'image/jpeg');
  assert.equal(servido.buffer.length, JPG(1).length);
});

test('enviar: pide nombre, queda Recibido y avisa a quien pidió', () => {
  const { db } = crear();
  const r = nuevo(db);
  const t = tokenDe(r);
  assert.ok(invalido(R.publicoEnviar(db, { t, remitente_nombre: '  ' }, CEL)));
  const v = R.publicoEnviar(db, { t, remitente_nombre: 'María José Fuentes', remitente_contacto: '+56 9 1111 2222', comentario: 'La de Copec es de dos meses.' }, CEL);
  assert.equal(v.estado, 'RECIBIDO');
  assert.equal(v.remitente_nombre, 'María José Fuentes');
  const avisos = leerFilas_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].destinatario_email, 'francisca@homepymes.cl');
  assert.match(avisos[0].titulo, /Constructora Los Aromos SpA envió/);
  assert.match(avisos[0].mensaje, /falta: Patente comercial, Boletas/);
  const det = R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA);
  assert.equal(det.comentario, 'La de Copec es de dos meses.');
  assert.equal(det.envios, 1);
});

test('revisión: observar un documento lo reabre para el cliente; subir lo responde', async (t) => {
  const { db } = crear(t);
  const r = nuevo(db);
  const tok = tokenDe(r);
  const v = R.publicoVer(db, { t: tok }, CEL);
  const bol = v.items[1];
  assert.ok(invalido(R.revisarItem(db, { item_id: bol.item_id, accion: 'OBSERVAR', observacion: '' }, FRANCISCA)));
  assert.ok(rechazado(R.revisarItem(db, { item_id: bol.item_id, accion: 'OBSERVAR', observacion: 'x' }, OTRA)));
  let det = R.revisarItem(db, { item_id: bol.item_id, accion: 'OBSERVAR', observacion: 'Falta la boleta del 12 de noviembre' }, LISSETH);
  assert.equal(det.estado, 'OBSERVADO');
  const vista = R.publicoVer(db, { t: tok }, CEL);
  assert.equal(vista.items[1].estado, 'OBSERVADO');
  assert.equal(vista.items[1].observacion, 'Falta la boleta del 12 de noviembre');
  await R.publicoSubir(db, { t: tok, item_id: bol.item_id, nombre: 'boleta12.jpg', buffer: JPG(12) }, CEL);
  const v2 = R.publicoVer(db, { t: tok }, CEL);
  assert.equal(v2.items[1].observacion, '', 'subir algo nuevo responde la observación');
  assert.equal(v2.items[1].estado, 'SUBIDO');
  // Observar un archivo exige motivo; mover a otro documento renombra.
  const arch = R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).items[1].archivos[0];
  assert.ok(invalido(R.revisarArchivo(db, { archivo_id: arch.archivo_id, revision: 'OBSERVADO' }, FRANCISCA)));
  det = R.moverArchivo(db, { archivo_id: arch.archivo_id, item_id: v.items[0].item_id }, FRANCISCA);
  assert.equal(det.items[0].archivos[0].nombre_ordenado, '2026-11_Patente-comercial_001.jpg');
  assert.equal(det.items[1].archivos.length, 0);
  det = R.revisarItem(db, { item_id: v.items[0].item_id, accion: 'APROBAR' }, FRANCISCA);
  assert.equal(det.items[0].estado, 'APROBADO');
});

test('vida del enlace: cerrar, reabrir, nuevo enlace, anular y vencer', async (t) => {
  const { db } = crear(t);
  const r = nuevo(db);
  const id = r.pedido.pedido_id;
  const t1 = tokenDe(r);
  const fac = R.publicoVer(db, { t: t1 }, CEL).items[0];

  let det = R.gestionarPedido(db, { pedido_id: id, accion: 'CERRAR' }, FRANCISCA);
  assert.equal(det.estado, 'CERRADO');
  const vc = R.publicoVer(db, { t: t1 }, CEL);
  assert.equal(vc.abierto, false, 'el cliente ve el pedido cerrado');
  assert.ok(invalido(await R.publicoSubir(db, { t: t1, item_id: fac.item_id, nombre: 'a.jpg', buffer: JPG(1) }, CEL)));
  assert.ok(invalido(R.publicoEnviar(db, { t: t1, remitente_nombre: 'X' }, CEL)));
  det = R.gestionarPedido(db, { pedido_id: id, accion: 'REABRIR' }, FRANCISCA);
  assert.equal(det.estado, 'ABIERTO');

  det = R.gestionarPedido(db, { pedido_id: id, accion: 'NUEVO_ENLACE' }, FRANCISCA);
  const t2 = det.enlace.split('#t=')[1];
  assert.notEqual(t1, t2);
  assert.ok(invalido(R.publicoVer(db, { t: t1 }, CEL)), 'el enlace viejo deja de servir');
  assert.equal(R.publicoVer(db, { t: t2 }, CEL).empresa, 'Constructora Los Aromos SpA');

  // Vencido: no recibe; extender lo vuelve a abrir.
  actualizarFilaPorId_(db, 'RD_PEDIDOS', 'pedido_id', id, { vence_en: new Date(Date.now() - 1000).toISOString() });
  assert.equal(R.datos(db, {}, FRANCISCA).indicadores.vencidos, 1);
  assert.equal(R.publicoVer(db, { t: t2 }, CEL).abierto, false);
  det = R.gestionarPedido(db, { pedido_id: id, accion: 'EXTENDER', dias: 10 }, FRANCISCA);
  assert.equal(det.abierto, true);

  assert.ok(invalido(R.gestionarPedido(db, { pedido_id: id, accion: 'ANULAR' }, FRANCISCA)), 'anular pide motivo');
  det = R.gestionarPedido(db, { pedido_id: id, accion: 'ANULAR', motivo: 'Se pidió al cliente equivocado' }, FRANCISCA);
  assert.equal(det.estado, 'ANULADO');
  assert.equal(det.enlace, '');
  assert.match(R.publicoVer(db, { t: t2 }, CEL).message, /anulado/);
  // Anulado: se puede volver a pedir el mismo período.
  assert.ok(nuevo(db).pedido);
});

test('tipos por firma: fotos de iPhone y Android, XML del SII, Office y texto', () => {
  const D = R.detectarTipo_;
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(8)]);
  assert.equal(D(heic, 'IMG_1.HEIC').mime, 'image/heic');
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')]);
  assert.equal(D(webp, 'captura.webp').mime, 'image/webp');
  assert.equal(D(Buffer.from('\uFEFF<?xml version="1.0"?><DTE/>'), 'F123.xml').mime, 'application/xml');
  assert.equal(D(Buffer.from('<?xml version="1.0"?>'), 'F123.txt').mime, 'text/plain');
  assert.equal(D(Buffer.from('<?xml version="1.0"?>'), 'pagina.html'), null, 'HTML no');
  const zip = Buffer.from([0x50, 0x4B, 0x03, 0x04, 1, 2, 3]);
  assert.equal(D(zip, 'libro.xlsx').ext, 'xlsx');
  assert.equal(D(zip, 'cosas.zip'), null, 'un zip cualquiera no');
  assert.equal(D(Buffer.from('rut;monto\n1;2'), 'cartola.csv').mime, 'text/csv');
  assert.equal(D(Buffer.from([0x4D, 0x5A, 0, 1, 2]), 'x.csv'), null, 'binario con nombre de texto no');
});

test('router: las acciones públicas no piden sesión y las del equipo sí', async () => {
  const { db } = crear();
  const sinSesion = await ejecutarAccion(db, 'respaldoDatos', {}, {});
  assert.equal(sinSesion.status, 403);
  const pub = await ejecutarAccion(db, 'respaldoPublicoVer', { t: 'no-existe-este-enlace-xx' }, { ip: '1.1.1.1' });
  assert.equal(pub.status, 400);
  assert.match(pub.body.message, /no es válido/);
});

test('cliente fuera de la base: se pide igual, se corrige y se vincula después sin perder archivos', async (t) => {
  const { db, bucket } = crear(t);
  const items = [{ tipo_id: 'RDT-pat', obligatorio: true }];
  // Validaciones: nombre, RUT válido, y si el RUT ya está en la base, que lo elijan de la lista.
  assert.ok(invalido(R.crearPedido(db, { cliente_nuevo: { nombre: ' ' }, periodo: '2026-11', items }, FRANCISCA)));
  assert.ok(invalido(R.crearPedido(db, { cliente_nuevo: { nombre: 'Nueva SpA', rut: '12.345.678-0' }, periodo: '2026-11', items }, FRANCISCA)));
  const yaEsta = R.crearPedido(db, { cliente_nuevo: { nombre: 'Otra', rut: '76.543.210-3' }, periodo: '2026-11', items }, FRANCISCA);
  assert.ok(invalido(yaEsta));
  assert.match(yaEsta.message, /Constructora Los Aromos SpA/);

  const r = R.crearPedido(db, { cliente_nuevo: { nombre: 'Pasteleria Dulce Hogar', correo: 'dulce@hogar.cl', telefono: '912345678' }, periodo: '2026-11', items }, FRANCISCA);
  assert.equal(r.pedido.fuera_base, true);
  assert.equal(r.pedido.cliente_id, '');
  assert.equal(r.pedido.cliente_nombre, 'Pasteleria Dulce Hogar');
  assert.equal(R.datos(db, {}, FRANCISCA).indicadores.fuera_base, 1);
  // El mismo nombre (aunque cambie la forma) no se duplica en el mismo período.
  assert.ok(invalido(R.crearPedido(db, { cliente_nuevo: { nombre: 'PASTELERÍA DULCE HOGAR SpA' }, periodo: '2026-11', items }, FRANCISCA)));

  // El cliente sube un archivo.
  const tok = tokenDe(r);
  const v = R.publicoVer(db, { t: tok }, CEL);
  assert.equal(v.empresa, 'Pasteleria Dulce Hogar');
  const s1 = await R.publicoSubir(db, { t: tok, item_id: v.items[0].item_id, nombre: 'f.jpg', buffer: JPG(7) }, CEL);
  assert.match([...bucket.keys()][0], /^respaldo\/fuera-de-la-base\/2026-11\//);

  // Corregir el nombre y poner el RUT.
  const id = r.pedido.pedido_id;
  assert.ok(rechazado(R.editarCliente(db, { pedido_id: id, nombre: 'x' }, OTRA)));
  let det = R.editarCliente(db, { pedido_id: id, nombre: 'Pastelería Dulce Hogar SpA', rut: '77.777.777-7', correo: 'pagos@dulcehogar.cl', telefono: '' }, LISSETH);
  assert.equal(det.cliente_nombre, 'Pastelería Dulce Hogar SpA');
  assert.equal(det.cliente_rut, '77.777.777-7');
  assert.equal(det.cliente_correo, 'pagos@dulcehogar.cl');
  assert.equal(R.publicoVer(db, { t: tok }, CEL).empresa, 'Pastelería Dulce Hogar SpA', 'el cliente ve el nombre corregido');
  assert.ok(det.registro.some((x) => x.accion === 'EDITO_CLIENTE' && /Pasteleria Dulce Hogar/.test(x.detalle)));

  // Ya creado en el maestro: se vincula y los archivos siguen abriéndose.
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-9', razon_social: 'Pastelería Dulce Hogar SpA', rut: '777777777', correo: '', estado: 'Activo', bloqueo: '', activo: true });
  assert.ok(invalido(R.editarCliente(db, { pedido_id: id, cliente_id: 'CL-2' }, FRANCISCA)), 'bloqueado no');
  det = R.editarCliente(db, { pedido_id: id, cliente_id: 'CL-9' }, FRANCISCA);
  assert.equal(det.fuera_base, false);
  assert.equal(det.cliente_id, 'CL-9');
  assert.equal(det.cliente_correo, 'pagos@dulcehogar.cl', 'si el maestro no tiene correo, se mantiene el del pedido');
  const llave = det.items[0].archivos[0].url.split('?k=')[1];
  assert.ok(await R.servirArchivo(db, s1.archivo_id, llave), 'el archivo sigue en su lugar');
  assert.ok(invalido(R.editarCliente(db, { pedido_id: id, cliente_id: 'CL-9' }, FRANCISCA)), 'ya está vinculado');
  // Vinculado: el nombre manda desde el maestro; solo cambian correo y teléfono.
  det = R.editarCliente(db, { pedido_id: id, nombre: 'Otro nombre', correo: 'nuevo@dulcehogar.cl', telefono: '+56 9 1111 2222' }, FRANCISCA);
  assert.equal(det.cliente_nombre, 'Pastelería Dulce Hogar SpA');
  assert.equal(det.cliente_correo, 'nuevo@dulcehogar.cl');
});
