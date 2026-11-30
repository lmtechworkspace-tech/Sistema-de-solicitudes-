'use strict';

/**
 * Finanzas v6 (30-11-2026): el cotejo con el SII cuenta en el cierre (una diferencia conocida bloquea salvo excepción),
 * los avisos de la semana (campana y «El mes») y hasta dónde está cada fuente por empresa. Datos inventados.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar } = require('./_finanzasPrueba');
const Base = require('../logica/finanzasBase');
const FC = require('../logica/finanzasCierre');
const Avisos = require('../logica/finanzasAvisosSemana');
const { ACCIONES } = require('../server/router');
const ejecutar = (db, n, data, ctx) => ACCIONES[n](db, data, ctx);

const ENC = 'Nro;Tipo Doc;Tipo Venta;Rut cliente;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse Recibo;Fecha Reclamo;Monto Exento;Monto Neto;Monto IVA;Monto total\r\n';
const fila = (n, folio, fecha, neto) => [n, 33, 'Del Giro', '76086428-5', 'ANDES MONTAJES INDUSTRIALES SPA', folio, fecha, fecha + ' 10:00:00', '', '', 0, neto, Math.round(neto * 0.19), neto + Math.round(neto * 0.19)].join(';') + '\r\n';
const NOMBRE = 'RCV_VENTA_76748513-1_202609.csv';
const SEP = ENC + fila(1, 1201, '05/09/2026', 100000) + fila(2, 1202, '12/09/2026', 200000);

function conVentas(t) {
  const p = preparar(t);
  const v = ejecutar(p.db, 'finanzasImportarVentas', p.D({ texto: SEP, nombre: NOMBRE, empresa: 'HomePymes' }), p.ctx);
  assert.equal(v.nuevas, 2, JSON.stringify(v));
  return p;
}
const pasoSii = (periodo) => FC.verificar_(periodo).pasos.find((p) => p.id === 'sii');

test('cierre: sin comprobar avisa; comprobado y cuadra, listo; no cuadra, bloquea hasta corregir o aceptar la excepción', (t) => {
  const { db, ctx, D } = conVentas(t);
  assert.deepEqual([pasoSii('2026-08').ok, pasoSii('2026-08').obligatorio], [true, false], 'sin ventas del SII no hay nada que comprobar');
  let p = pasoSii('2026-09');
  assert.deepEqual([p.ok, p.obligatorio], [false, false], 'sin comprobar: solo avisa');
  assert.match(p.detalle, /HomePymes: sin comprobar/);

  // Se comprueba con un archivo distinto: no cuadra → bloquea.
  ejecutar(db, 'finanzasCotejarSii', D({ texto: ENC + fila(1, 1201, '05/09/2026', 100000), nombre: NOMBRE }), ctx);
  p = pasoSii('2026-09');
  assert.deepEqual([p.ok, p.obligatorio], [false, true], JSON.stringify(p));
  assert.match(p.detalle, /no cuadra.*acepta la excepción/);
  assert.equal(FC.verificar_('2026-09').listo, false);

  // Excepción con motivo: deja cerrar y queda en la lista de excepciones con su limitación.
  assert.ok(ejecutar(db, 'finanzasExcepcionCierre', D({ periodo: '2026-09', tipo: 'SII', motivo: '' }), ctx)._validationError, 'pide motivo');
  const ex = ejecutar(db, 'finanzasExcepcionCierre', D({ periodo: '2026-09', tipo: 'SII', motivo: 'La 1202 se anuló con NC en octubre' }), ctx);
  assert.ok(ex.ok, JSON.stringify(ex));
  p = pasoSii('2026-09');
  assert.equal(p.ok, true);
  assert.match(p.detalle, /Excepción aceptada por Persona Uno: La 1202 se anuló/);
  const lista = FC.excepcionesLista_('2026-09').find((e) => e.tipo === 'SII');
  assert.ok(lista && lista.vigente && /no cuadran con el Registro de Ventas/.test(lista.limitacion));
  // Quitarla vuelve a bloquear.
  ejecutar(db, 'finanzasExcepcionCierre', D({ periodo: '2026-09', tipo: 'SII', quitar: true, motivo: 'Se corrige' }), ctx);
  assert.equal(pasoSii('2026-09').ok, false);

  // Cuadra con el SII: listo sin excepción.
  ejecutar(db, 'finanzasCotejarSii', D({ texto: SEP, nombre: NOMBRE }), ctx);
  p = pasoSii('2026-09');
  assert.deepEqual([p.ok, p.obligatorio], [true, false]);
  assert.match(p.detalle, /HomePymes: cuadra/);
});

test('avisos de la semana: vencidas, ventas sin cuadrar y mes sin cerrar; sin montos; una vez por semana', async (t) => {
  const { db, ctx, D } = conVentas(t);
  const hoy = Base.hoy_;
  Base.hoy_ = () => '2026-10-19';   // lunes; las facturas de septiembre (30 días) ya vencieron
  try {
    let l = Avisos.avisos_(db);
    const ids = l.map((a) => a.id);
    assert.ok(ids.indexOf('vencidas') !== -1, JSON.stringify(l));
    assert.ok(ids.indexOf('sii') !== -1, 'septiembre sin cuadrar con el SII');
    assert.ok(l.every((a) => !/\$/.test(a.texto)), 'la campana no lleva montos');
    assert.match(l.find((a) => a.id === 'sii').texto, /septiembre 2026 de HomePymes no están cuadradas/);
    ejecutar(db, 'finanzasCotejarSii', D({ texto: SEP, nombre: NOMBRE }), ctx);
    l = Avisos.avisos_(db);
    assert.equal(l.find((a) => a.id === 'sii'), undefined, 'cuadrado: ya no avisa');
    // La acción para «El mes» devuelve lo mismo.
    assert.deepEqual(ejecutar(db, 'finanzasAvisosSemana', D({}), ctx).avisos.map((a) => a.id), l.map((a) => a.id));
    // Programado: una vez por semana.
    const r1 = await Avisos.programado(db, new Date());
    assert.equal(r1.hecho, true, JSON.stringify(r1));
    const r2 = await Avisos.programado(db, new Date());
    assert.deepEqual([r2.hecho, r2.motivo], [false, 'ya_hecho']);
    assert.equal(Avisos.lunes_('2026-10-22'), '2026-10-19');
  } finally { Base.hoy_ = hoy; }
});

test('hasta dónde está cada fuente, por empresa', (t) => {
  const { db, ctx, D } = conVentas(t);
  const hoy = Base.hoy_;
  Base.hoy_ = () => '2026-11-30';
  try {
    const r = ejecutar(db, 'finanzasFuentesEstado', D({}), ctx);
    assert.equal(r.mes_pasado, '2026-10');
    const h = r.empresas.find((e) => e.empresa === 'HomePymes');
    assert.deepEqual([h.ventas.hasta, h.ventas.al_dia, h.ventas.desde, h.cotejo], ['2026-09', false, '2026-10', null], JSON.stringify(h));
    assert.equal(r.empresas[0].empresa, 'HomePymes', 'las que tienen datos van primero');
    ejecutar(db, 'finanzasCotejarSii', D({ texto: SEP, nombre: NOMBRE }), ctx);
    const h2 = ejecutar(db, 'finanzasFuentesEstado', D({}), ctx).empresas.find((e) => e.empresa === 'HomePymes');
    assert.equal(h2.cotejo.cuadra, true);
  } finally { Base.hoy_ = hoy; }
});
