'use strict';
/**
 * «Completar lo seguro» (10-12-2026): las filas del banco sin anotar se sugieren por cómo se anotó ESE MISMO texto del
 * banco los meses anteriores, y la factura del SII por cobrar del cliente con el mismo monto las marca como ABONO.
 * Lo que varía (la OBS de un cliente que a veces manda IVA y a veces imposiciones) no se adivina.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const Doc = require('../logica/finanzasDocBanco');
const C = require('../logica/finanzasCobranza');
const B = require('../logica/finanzasBoveda');

function base(t) {
  const p = preparar(t);
  const { db, ctx, D } = p;
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([
    ['02/09/2026', 'TRANSFER DE ANDES MONTAJ', 0, 100000, '1'], ['09/09/2026', 'TRANSFER DE ANDES MONTAJ', 0, 120000, '2'],
    ['16/09/2026', 'TRANSFER DE ANDES MONTAJ', 0, 130000, '3'], ['03/09/2026', 'TRANSFER DE CONSTRUCTORA', 0, 50000, '4'],
    ['10/09/2026', 'TRANSFER DE CONSTRUCTORA', 0, 60000, '5'], ['11/09/2026', 'TRANSFER DE ELECTRICA PA', 0, 70000, '6'],
    ['12/09/2026', 'PAGO CUENTAS VIA INTERNET', 40000, 0, '7']], { periodo: '01-09-2026 al 30-09-2026', anterior: 1000000 }) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  const hoja = (periodo) => H.hoja(db, D({ periodo, cuenta_ref: cuenta }), ctx);
  const anotar = (f, campos) => {
    const r = H.guardar(db, D({ cuenta_ref: cuenta, periodo: f.fecha.slice(0, 7), id: f.id, expected_version: f.version, campos }), ctx);
    assert.ok(!(r && (r._validationError || r.codigo)), JSON.stringify(r));
  };
  // Septiembre, anotado a mano como en la planilla.
  hoja('2026-09').filas.forEach((f) => {
    if (/ANDES/.test(f.glosa)) anotar(f, { nombre: 'ANDES MONTAJES INDUSTRIALES', obs: 'IVA', plan: 'IVA' });
    else if (f.monto === 50000) anotar(f, { nombre: 'CONSTRUCTORA NORTE', obs: 'IVA' });
    else if (f.monto === 60000) anotar(f, { nombre: 'CONSTRUCTORA NORTE', obs: 'IMPOSICIONES' });
    else if (/ELECTRICA/.test(f.glosa)) anotar(f, { nombre: 'ELECTRICA PACIFICO', obs: 'ABONO' });
    else anotar(f, { nombre: 'PREVIRED X', obs: 'IMPOSICIONES' });
  });
  // Octubre: llega la cartola y nadie ha anotado nada.
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([
    ['05/10/2026', 'TRANSFER DE ANDES MONTAJ', 0, 800000, '8'], ['06/10/2026', 'TRANSFER DE ANDES MONTAJ', 0, 90000, '9'],
    ['07/10/2026', 'TRANSFER DE CONSTRUCTORA', 0, 55000, '10'], ['08/10/2026', 'TRANSFER DE ELECTRICA PA', 0, 75000, '11'],
    ['09/10/2026', 'PAGO CUENTAS VIA INTERNET', 41000, 0, '12'], ['13/10/2026', 'TRANSFER DE NUEVO CLIENT', 0, 10000, '13']],
  { periodo: '01-10-2026 al 31-10-2026', anterior: 1490000 }) }), ctx);
  return Object.assign(p, { cuenta, hoja });
}

test('completar lo seguro · el mismo texto del banco se anota como antes; la OBS solo si nunca varió; lo genérico no se adivina', (t) => {
  const { hoja } = base(t);
  const oct = hoja('2026-10').filas, de = (m) => oct.find((f) => f.monto === m);
  const andes = de(90000).sug_doc;
  assert.deepEqual([andes.nombre, andes.obs, andes.plan, andes.certeza, andes.fuente], ['ANDES MONTAJES INDUSTRIALES', 'IVA', 'IVA', 'alta', 'Lo anotado antes']);
  assert.match(andes.motivo, /las 3 veces anteriores se anotó como ANDES MONTAJES INDUSTRIALES, con OBS IVA/);
  const norte = de(55000).sug_doc;
  assert.deepEqual([norte.nombre, norte.obs, norte.certeza], ['CONSTRUCTORA NORTE', '', 'alta'], 'el nombre es seguro; la OBS varió (IVA e IMPOSICIONES): la elige la persona');
  assert.match(norte.motivo, /La OBS ha variado/);
  assert.equal(de(75000).sug_doc.certeza, 'media', 'una sola vez antes: por confirmar, no entra en «Completar lo seguro»');
  assert.equal(de(-41000).sug_doc, undefined, '«PAGO CUENTAS VIA INTERNET» no dice a quién: no se adivina');
  assert.equal(de(10000).sug_doc, undefined, 'texto del banco nunca visto');
});

test('completar lo seguro · si el cliente tiene una factura del SII por el mismo monto, va como ABONO con su factura y queda pagada', (t) => {
  const { db, ctx, D, cuenta, hoja } = base(t);
  C.importarVentas(db, D({ texto: ['Nro;Tipo Doc;Tipo Venta;Rut cliente;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse Recibo;Fecha Reclamo;Monto Exento;Monto Neto;Monto IVA;Monto total',
    '1;33;Del Giro;76086428-5;ANDES MONTAJES INDUSTRIALES SPA;501;01/10/2026;;;;0;672269;127731;800000'].join('\n'), nombre: 'RCV_VENTA_77000000-0_202610.csv', empresa: 'HomePymes' }), ctx);
  const oct = hoja('2026-10').filas, fa = oct.find((f) => f.monto === 800000);
  assert.deepEqual([fa.sug_doc.nombre, fa.sug_doc.obs, fa.sug_doc.fact, fa.sug_doc.cliente_id, fa.sug_doc.certeza], ['ANDES MONTAJES INDUSTRIALES', 'ABONO', '501', 'CL-1', 'alta']);
  assert.match(fa.sug_doc.motivo, /Paga la factura 501 del SII/);
  assert.equal(oct.find((f) => f.monto === 90000).sug_doc.fact, undefined, 'la factura no se sugiere dos veces');
  // «Completar lo seguro»: las seguras de una vez.
  const ids = oct.filter((f) => f.banco === 'falta' && f.sug_doc && f.sug_doc.nombre && f.sug_doc.certeza === 'alta').map((f) => f.id);
  assert.equal(ids.length, 3);
  const r = Doc.aceptar(db, D({ ids, cuenta_ref: cuenta, periodo: '2026-10' }), ctx);
  assert.deepEqual([r.anotadas, r.errores.length], [3, 0]);
  const h = hoja('2026-10'), de = (m) => h.filas.find((f) => f.monto === m);
  assert.deepEqual([de(800000).nombre, de(800000).obs, de(800000).fact, de(800000).banco], ['ANDES MONTAJES INDUSTRIALES', 'ABONO', '501', 'ok']);
  assert.deepEqual([de(90000).obs, de(90000).que.k], ['IVA', 'fon']);
  assert.deepEqual([de(55000).nombre, de(55000).que.t], ['CONSTRUCTORA NORTE', 'Falta OBS'], 'queda anotado quién es y pide la OBS');
  assert.equal(de(75000).banco, 'falta', 'la «por confirmar» no se tocó');
  assert.equal(H.cobranza(db, D({ estado: 'todas' }), ctx).facturas.find((f) => f.folio === '501').estado, 'Pagada');
});
