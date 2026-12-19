'use strict';

/**
 * Respaldo documental v18: catálogo editable (tipos y plantillas), tipos retirados una
 * sola vez, monto en «Retiros de socios», expediente del cliente, ZIP y recordatorios.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { abrirDb_, sembrarTabla_, agregarFila_, leerFilas_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Almacenamiento = require('../logica/almacenamiento');
const R = require('../logica/respaldoDocumental');
const { ejecutarAccion } = require('../server/router');

const FRANCISCA = { email: 'francisca@homepymes.cl', rol: 'DEV', modulos: ['respaldo_documental'] };
const OTRA = { email: 'otra@homepymes.cl', rol: 'DEV', modulos: ['proyectos'] };
const CEL = { ip: '10.0.0.9', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' };
const JPG = (n) => Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.from('foto ' + n)]);
const invalido = (r) => r && r._validationError === true;
const rechazado = (r) => r && r._forbidden === true;

function crear(t, antesDeSembrar) {
  R.limpiarTopes_();
  const db = abrirDb_();
  Object.keys(COLUMNAS).forEach((h) => { try { sembrarTabla_(db, h, COLUMNAS[h], []); } catch (e) { /* */ } });
  agregarFila_(db, 'CUENTAS_PORTAL', { cuenta_id: 'c1', usuario: 'francisca', nombre: 'Francisca Rojas', emails: JSON.stringify(['francisca@homepymes.cl']), activo: true });
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-1', razon_social: 'Constructora Los Aromos SpA', rut: '765432103', correo: 'contacto@losaromos.cl', estado: 'Activo', bloqueo: '', activo: true });
  if (antesDeSembrar) antesDeSembrar(db);
  const bucket = new Map();
  if (t) {
    t.mock.method(Almacenamiento, 'subirArchivo_', async (clave, b64, mime) => { bucket.set(clave, { b64, mime }); return { ok: true, clave }; });
    t.mock.method(Almacenamiento, 'descargarArchivo_', async (clave) => {
      const x = bucket.get(clave);
      return x ? { ok: true, contenido_base64: x.b64, content_type: x.mime } : { ok: false };
    });
  }
  return { db, bucket };
}
const tipoPor = (cat, nombre) => cat.tipos.find((t) => t.nombre === nombre);

test('migración v18: en una base con el catálogo viejo, salen los 4 tipos una sola vez', () => {
  const { db } = crear(null, (db) => {
    // Catálogo como lo dejó la v17 (sembrado con Facturas, Contratos y Liquidaciones activos).
    [['fac', 'Facturas de compra', ''], ['carr', 'Contratos de arriendo', ''], ['con', 'Contratos vigentes', ''], ['liq', 'Liquidaciones', ''],
      ['ret', 'Retiros de socios', ''], ['ser', 'Servicios básicos', '¿Se facturan?']].forEach((x, i) => {
      agregarFila_(db, 'RD_TIPOS', { tipo_id: 'RDT-' + x[0], nombre: x[1], ayuda: '', pregunta: x[2], orden: i + 1, activo: true, creado_por: 'sistema', fecha_creacion: '2026-12-18' });
    });
  });
  const cat = R.catalogo(db, {}, FRANCISCA);
  const fac = tipoPor(cat, 'Facturas de compra');
  assert.equal(fac.activo, false, 'queda en el catálogo, desactivado (los pedidos viejos lo nombran)');
  ['Contratos de arriendo', 'Contratos vigentes', 'Liquidaciones'].forEach((n) => assert.equal(tipoPor(cat, n).activo, false, n));
  assert.equal(tipoPor(cat, 'Retiros de socios').respuesta_tipo, 'MONTO');
  assert.equal(tipoPor(cat, 'Servicios básicos').grupo, 'Compras y gastos');
  assert.ok(!R.datos(db, {}, FRANCISCA).tipos.some((t) => t.nombre === 'Facturas de compra'), 'no se ofrece al crear un pedido');
  // Si el equipo lo vuelve a activar, la migración no lo vuelve a apagar.
  R.guardarTipo(db, Object.assign({}, fac, { activo: true }), FRANCISCA);
  assert.equal(tipoPor(R.catalogo(db, {}, FRANCISCA), 'Facturas de compra').activo, true);
});

test('catálogo: crear, editar, validar, ordenar y eliminar tipos; solo con el módulo', () => {
  const { db } = crear();
  assert.ok(rechazado(R.catalogo(db, {}, OTRA)));
  assert.ok(rechazado(R.guardarTipo(db, { nombre: 'X' }, OTRA)));
  assert.ok(invalido(R.guardarTipo(db, { nombre: 'A' }, FRANCISCA)), 'nombre muy corto');
  assert.ok(invalido(R.guardarTipo(db, { nombre: 'Boletas' }, FRANCISCA)), 'nombre repetido');
  assert.ok(invalido(R.guardarTipo(db, { nombre: 'Cartolas', respuesta_tipo: 'MONTO' }, FRANCISCA)), 'respuesta sin pregunta');
  assert.ok(invalido(R.guardarTipo(db, { nombre: 'Cartolas', respuesta_tipo: 'RARO', pregunta: '¿?' }, FRANCISCA)));
  let cat = R.guardarTipo(db, { nombre: 'Cartolas bancarias', ayuda: 'PDF del banco', grupo: 'Bancos', respuesta_tipo: 'TEXTO', pregunta: '¿De qué banco?' }, FRANCISCA);
  const car = tipoPor(cat, 'Cartolas bancarias');
  assert.ok(car && car.activo && car.grupo === 'Bancos' && car.respuesta_tipo === 'TEXTO');
  assert.equal(cat.tipos[cat.tipos.length - 1].tipo_id, car.tipo_id, 'queda al final');
  cat = R.moverTipo(db, { tipo_id: car.tipo_id, dir: -1 }, FRANCISCA);
  assert.equal(cat.tipos[cat.tipos.length - 2].tipo_id, car.tipo_id, 'subió uno');
  cat = R.guardarTipo(db, { tipo_id: car.tipo_id, nombre: 'Cartolas', grupo: 'Bancos', respuesta_tipo: '' , pregunta: 'se ignora' }, FRANCISCA);
  assert.equal(tipoPor(cat, 'Cartolas').pregunta, '', 'sin respuesta no hay pregunta');
  const otros = cat.tipos.find((t) => t.fijo);
  assert.ok(invalido(R.eliminarTipo(db, { tipo_id: otros.tipo_id }, FRANCISCA)), '«Otros» no se elimina');
  assert.ok(invalido(R.guardarTipo(db, Object.assign({}, otros, { activo: false }), FRANCISCA)), '«Otros» no se desactiva');
  // Eliminar: sale del catálogo y de las plantillas, pero un pedido viejo lo conserva.
  const bol = tipoPor(cat, 'Boletas');
  const ped = R.crearPedido(db, { cliente_id: 'CL-1', periodo: '2026-11', items: [{ tipo_id: bol.tipo_id, obligatorio: true }] }, FRANCISCA);
  cat = R.eliminarTipo(db, { tipo_id: bol.tipo_id }, FRANCISCA);
  assert.ok(!tipoPor(cat, 'Boletas'));
  assert.ok(!cat.plantillas.some((p) => p.tipos.some((x) => x.tipo_id === bol.tipo_id)), 'fuera de las plantillas');
  assert.equal(R.pedido(db, { pedido_id: ped.pedido.pedido_id }, FRANCISCA).items[0].nombre, 'Boletas');
  assert.ok(leerFilas_(db, 'RD_REGISTRO', COLUMNAS.RD_REGISTRO).some((r) => r.pedido_id === 'CATALOGO' && r.accion === 'TIPO_ELIMINADO'));
});

test('plantillas: crear, editar, validar y eliminar; el nuevo pedido las ofrece', () => {
  const { db } = crear();
  let cat = R.catalogo(db, {}, FRANCISCA);
  const ser = tipoPor(cat, 'Servicios básicos'), ret = tipoPor(cat, 'Retiros de socios'), otros = cat.tipos.find((t) => t.fijo);
  assert.ok(invalido(R.guardarPlantilla(db, { nombre: 'Vacía', tipos: [] }, FRANCISCA)));
  assert.ok(invalido(R.guardarPlantilla(db, { nombre: 'Solo otros', tipos: [{ tipo_id: otros.tipo_id }] }, FRANCISCA)), '«Otros» va siempre: no cuenta');
  assert.ok(invalido(R.guardarPlantilla(db, { nombre: 'Cierre mensual', tipos: [{ tipo_id: ser.tipo_id }] }, FRANCISCA)), 'nombre repetido');
  cat = R.guardarPlantilla(db, { nombre: 'Socios', tipos: [{ tipo_id: ret.tipo_id, obligatorio: true }, { tipo_id: ser.tipo_id }] }, FRANCISCA);
  const pl = cat.plantillas.find((p) => p.nombre === 'Socios');
  assert.deepEqual(pl.tipos, [{ tipo_id: ret.tipo_id, obligatorio: true }, { tipo_id: ser.tipo_id, obligatorio: false }]);
  R.guardarPlantilla(db, { plantilla_id: pl.id, nombre: 'Socios y retiros', tipos: [{ tipo_id: ret.tipo_id, obligatorio: true }] }, FRANCISCA);
  assert.ok(R.datos(db, {}, FRANCISCA).plantillas.some((p) => p.nombre === 'Socios y retiros' && p.tipos.length === 1));
  R.eliminarPlantilla(db, { plantilla_id: pl.id }, FRANCISCA);
  assert.ok(!R.datos(db, {}, FRANCISCA).plantillas.some((p) => p.id === pl.id));
});

test('Retiros de socios: el cliente escribe el monto y con eso queda listo', () => {
  const { db } = crear();
  const ret = R.datos(db, {}, FRANCISCA).tipos.find((t) => t.nombre === 'Retiros de socios');
  const r = R.crearPedido(db, { cliente_id: 'CL-1', periodo: '2026-11', items: [{ tipo_id: ret.tipo_id, obligatorio: true }] }, FRANCISCA);
  const t = r.enlace.split('#t=')[1];
  const item = R.publicoVer(db, { t }, CEL).items[0];
  assert.equal(item.respuesta_tipo, 'MONTO');
  assert.equal(item.estado, 'PENDIENTE');
  assert.ok(invalido(R.publicoMarcar(db, { t, item_id: item.item_id, respuesta: '99999999999999' }, CEL)), 'monto absurdo');
  let v = R.publicoMarcar(db, { t, item_id: item.item_id, respuesta: '$1.250.000' }, CEL);
  assert.equal(v.items[0].respuesta, '1250000');
  assert.equal(v.items[0].estado, 'RESPONDIDO');
  assert.equal(v.listos, 1);
  assert.deepEqual(v.faltan_obligatorios, []);
  v = R.publicoMarcar(db, { t, item_id: item.item_id, respuesta: '' }, CEL);
  assert.equal(v.items[0].estado, 'PENDIENTE', 'borrar el monto lo deja pendiente');
  assert.equal(R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).items[0].respuesta_tipo, 'MONTO');
});

test('expediente: agrupa por cliente, año y período; y el ZIP sale ordenado', async (t) => {
  const { db } = crear(t);
  const d0 = R.datos(db, {}, FRANCISCA);
  const bol = d0.tipos.find((x) => x.nombre === 'Boletas'), pat = d0.tipos.find((x) => x.nombre === 'Patente comercial');
  const a = R.crearPedido(db, { cliente_id: 'CL-1', periodo: '2026-10', items: [{ tipo_id: bol.tipo_id, obligatorio: true }] }, FRANCISCA);
  const b = R.crearPedido(db, { cliente_id: 'CL-1', periodo: '2026-11', items: [{ tipo_id: bol.tipo_id, obligatorio: true }, { tipo_id: pat.tipo_id }] }, FRANCISCA);
  const ta = a.enlace.split('#t=')[1], tb = b.enlace.split('#t=')[1];
  await R.publicoSubir(db, { t: ta, item_id: a.pedido.items[0].item_id, nombre: 'oct.jpg', clave: 'k1', buffer: JPG('oct') }, CEL);
  await R.publicoSubir(db, { t: tb, item_id: b.pedido.items[0].item_id, nombre: 'nov.jpg', clave: 'k2', buffer: JPG('nov') }, CEL);
  await R.publicoSubir(db, { t: tb, item_id: b.pedido.items[1].item_id, nombre: 'patente.jpg', clave: 'k3', buffer: JPG('pat') }, CEL);

  const d = R.datos(db, {}, FRANCISCA);
  assert.equal(d.clientes_exp.length, 1);
  const ce = d.clientes_exp[0];
  assert.equal(ce.clave, 'id:CL-1');
  assert.equal(ce.pedidos, 2); assert.equal(ce.archivos, 3); assert.equal(ce.ultimo_periodo, '2026-11');
  assert.deepEqual(ce.anios, ['2026']);
  assert.ok(rechazado(R.expediente(db, { clave: ce.clave }, OTRA)));
  assert.ok(invalido(R.expediente(db, { clave: 'id:nadie' }, FRANCISCA)));
  const ex = R.expediente(db, { clave: ce.clave }, FRANCISCA);
  assert.deepEqual(ex.periodos.map((p) => p.periodo), ['2026-11', '2026-10'], 'lo más reciente primero');
  assert.equal(ex.totales.archivos, 3);
  assert.equal(ex.periodos[0].items[1].grupo, 'Legal y municipal');
  assert.match(ex.periodos[0].items[0].archivos[0].url, /\/v1\/respaldo\/archivo\//);

  assert.ok(rechazado(await R.armarZip(db, { clave: ce.clave }, OTRA)));
  const z = await R.armarZip(db, { clave: ce.clave, anio: '2026' }, FRANCISCA);
  assert.equal(z.nombre, '76543210-3_Constructora-Los-Aromos-SpA_2026.zip');
  const nombres = leerZip(z.buffer);
  assert.deepEqual(Object.keys(nombres).sort(), [
    '76543210-3_Constructora-Los-Aromos-SpA/2026-10/Compras-y-gastos/Boletas/2026-10_Boletas_001.jpg',
    '76543210-3_Constructora-Los-Aromos-SpA/2026-11/Compras-y-gastos/Boletas/2026-11_Boletas_001.jpg',
    '76543210-3_Constructora-Los-Aromos-SpA/2026-11/Legal-y-municipal/Patente-comercial/2026-11_Patente-comercial_001.jpg'
  ]);
  assert.ok(nombres['76543210-3_Constructora-Los-Aromos-SpA/2026-10/Compras-y-gastos/Boletas/2026-10_Boletas_001.jpg'].equals(JPG('oct')), 'el contenido llega intacto');
  const solo = await R.armarZip(db, { pedido_id: a.pedido.pedido_id }, FRANCISCA);
  assert.equal(Object.keys(leerZip(solo.buffer)).length, 1);
  assert.ok(invalido(await R.armarZip(db, { clave: ce.clave, anio: '2019' }, FRANCISCA)), 'año sin archivos');
});

test('recordatorios: pedido con plazo encima y obligatorios pendientes; anotarlo lo saca por 2 días', () => {
  const { db } = crear();
  const bol = R.datos(db, {}, FRANCISCA).tipos.find((x) => x.nombre === 'Boletas');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  const r = R.crearPedido(db, { cliente_id: 'CL-1', periodo: '2026-11', fecha_limite: hoy, items: [{ tipo_id: bol.tipo_id, obligatorio: true }] }, FRANCISCA);
  let d = R.datos(db, {}, FRANCISCA);
  assert.equal(d.indicadores.recordar, 1);
  assert.ok(d.pedidos[0].recordar);
  R.anotarRecordatorio(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA);
  d = R.datos(db, {}, FRANCISCA);
  assert.equal(d.indicadores.recordar, 0);
  assert.ok(R.pedido(db, { pedido_id: r.pedido.pedido_id }, FRANCISCA).registro.some((x) => x.accion === 'RECORDATORIO'));
});

test('router: las acciones nuevas piden sesión', async () => {
  const { db } = crear();
  for (const accion of ['respaldoCatalogo', 'respaldoGuardarTipo', 'respaldoExpediente', 'respaldoAnotarRecordatorio', 'respaldoGuardarPlantilla']) {
    const r = await ejecutarAccion(db, accion, {}, CEL);
    assert.notEqual(r.status, 200, accion + ' sin sesión no responde datos');
  }
});

/** Lector mínimo de ZIP (solo «guardado» o deflate) para comprobar lo que se arma. */
function leerZip(buf) {
  const fin = buf.lastIndexOf(Buffer.from([0x50, 0x4B, 0x05, 0x06]));
  const n = buf.readUInt16LE(fin + 10);
  let off = buf.readUInt32LE(fin + 16);
  const salida = {};
  for (let i = 0; i < n; i++) {
    const metodo = buf.readUInt16LE(off + 10), tam = buf.readUInt32LE(off + 20), ln = buf.readUInt16LE(off + 28), lx = buf.readUInt16LE(off + 30), lc = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const nombre = buf.toString('utf8', off + 46, off + 46 + ln);
    const ll = buf.readUInt16LE(local + 26), lxl = buf.readUInt16LE(local + 28);
    const datos = buf.subarray(local + 30 + ll + lxl, local + 30 + ll + lxl + tam);
    salida[nombre] = metodo === 8 ? zlib.inflateRawSync(datos) : Buffer.from(datos);
    off += 46 + ln + lx + lc;
  }
  return salida;
}
