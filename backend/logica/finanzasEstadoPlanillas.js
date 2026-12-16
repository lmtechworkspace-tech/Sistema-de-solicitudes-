'use strict';

/**
 * finanzasEstadoPlanillas.js — ¿Quedan listas las planillas? (v6, 30-11-2026)
 *
 * Pedido del dueño: verificar si con lo que ya está cargado (cartolas y ventas) las planillas quedan completas.
 *  - estado: por cuenta y mes, lo mismo que mira la planilla y el cierre: si hay cartola y cuadra (y si la cadena de
 *    saldos se corta), cuánto falta anotar, cuánto espera la cartola, cuánto falta completar, grupos sin decidir,
 *    N° de factura sugeridos sin poner y qué requisito del cierre falta. «Listo» = se puede cerrar.
 *  - facturas: pone de una vez, en todos los meses abiertos, los N° de factura SEGUROS que SIGSO sugiere (mismo
 *    cliente y mismo monto). Es lo mismo que el botón de la planilla, pero para todos los meses. Las sugerencias de
 *    «solo el mismo monto» no se tocan: esas se confirman de a una.
 */

const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const I = require('./finanzasBancos').interno;
const H = require('./finanzasHoja');

const PEND_ = (f) => !!(f.que && (f.que.k === 'rev' || / · sin /.test(f.que.t)));

function cerrado_(p) { try { return require('./finanzasCierre').mesCerrado_(p); } catch (e) { return false; } }
function verificar_(p) { try { return require('./finanzasCierre').verificar_(p); } catch (e) { return { pasos: [] }; } }

function mesPasado_() {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()).slice(0, 7);
  const [a, m] = hoy.split('-').map(Number);
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
}

/**
 * Cada cuenta y mes con filas, con sus filas y sus sugerencias de factura ya calculadas. Con vacios, también los meses
 * terminados sin ninguna fila (después del primer mes con datos de la cuenta), para que un mes sin cartola se vea como
 * «sin datos» en vez de no aparecer (09-12-2026: noviembre parecía borrado).
 */
function recorrer_(db, fn, vacios) {
  const ctx = H.contexto_(db);
  const usados = new Set(); // N° de factura ya sugeridos o anotados en meses anteriores (se recorre del más antiguo al más nuevo)
  const conDatos = I.db_().prepare('SELECT DISTINCT periodo FROM FIN_MOVIMIENTOS ORDER BY periodo').all().map((x) => x.periodo);
  const meses = vacios ? H.mesesVisibles_(conDatos, [mesPasado_()]) : conDatos;
  for (const cuenta of ctx.cuentas.values()) {
    let desde = '';
    for (const periodo of meses) {
      const h = H.construir_(db, cuenta, periodo, ctx);
      if (h.filas.length && !desde) desde = periodo;
      if (!h.filas.length && !(vacios && desde && periodo <= mesPasado_())) continue;
      try { H.sugerirFacturas_(db, h, cuenta, usados); } catch (e) { /* sin facturas: sin sugerencias */ }
      fn(cuenta, periodo, h);
    }
  }
}

const estado = B.conBoveda('', function (db) {
  const filas = [];
  recorrer_(db, (cuenta, periodo, h) => {
    const f = h.filas, c = h.cartola, e = h.estado || {};
    const v = verificar_(periodo);
    const seguras = f.filter((x) => x.sug_fact && !x.fact && x.sug_fact.certeza === 'alta').length;
    const fila = {
      cuenta_ref: cuenta.id, cuenta: cuenta.banco + ' ···' + cuenta.ultimos4, empresa: cuenta.empresa, periodo, filas: f.length,
      cartola: c ? { cuadra: c.cuadra !== false, cortes: c.n_cortes || 0 } : null,
      falta_anotar: e.falta || 0, esperan_cartola: e.esperando || 0, por_completar: f.filter(PEND_).length,
      grupos_abiertos: (h.grupos || []).filter((g) => g.decision === 'PENDIENTE' && g.suma).length,
      facturas_seguras: seguras, facturas_sugeridas: f.filter((x) => x.sug_fact && !x.fact).length,
      cerrado: cerrado_(periodo),
      cierre_falta: v.pasos.filter((p) => !p.ok && p.obligatorio).map((p) => p.nombre)
    };
    fila.listo = !fila.cerrado && !!c && fila.cartola.cuadra && !fila.cartola.cortes && !fila.falta_anotar && !fila.esperan_cartola && !fila.por_completar && !fila.grupos_abiertos && !fila.cierre_falta.length;
    if (!f.length) fila.sin_datos = true;
    filas.push(fila);
  }, true);
  filas.sort((a, b) => (a.periodo < b.periodo ? 1 : -1));
  return { planillas: filas, facturas_seguras: filas.filter((x) => !x.cerrado).reduce((s, x) => s + x.facturas_seguras, 0) };
});

/** data: { aplicar?: true }. Sin aplicar: cuántas pondría por mes. Con aplicar: las pone (mes abierto, sugerencia segura). */
const facturas = Base.conCapacidad('REGISTRAR', '', function (db, data, contexto, x) {
  const porMes = [];
  const pendientes = [];
  recorrer_(db, (cuenta, periodo, h) => {
    if (cerrado_(periodo)) return;
    const l = h.filas.filter((f) => f.sug_fact && !f.fact && f.sug_fact.certeza === 'alta');
    if (!l.length) return;
    porMes.push({ periodo, cuenta: cuenta.banco + ' ···' + cuenta.ultimos4, n: l.length });
    l.forEach((f) => pendientes.push({ id: f.id, fact: f.sug_fact.fact }));
  });
  if (!data || !data.aplicar) return { por_mes: porMes, total: pendientes.length };
  let puestas = 0;
  const errores = [];
  pendientes.forEach((p) => {
    const r = H.guardar(db, Object.assign({}, data, { id: p.id, expected_version: undefined, campos: { fact: p.fact } }), contexto);
    if (r && (r._validationError || r._forbidden || r._conflicto)) errores.push(r.message || 'no se pudo'); else puestas++;
  });
  x.registrar('FACTURAS_SEGURAS', puestas + ' N° de factura puestos en ' + porMes.length + ' mes(es)' + (errores.length ? ', ' + errores.length + ' con error' : ''));
  return { puestas, errores: errores.length, por_mes: porMes };
});

module.exports = { estado, facturas };
