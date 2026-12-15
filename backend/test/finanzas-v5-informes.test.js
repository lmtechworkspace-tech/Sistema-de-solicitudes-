'use strict';

/**
 * Finanzas v5 · informes construidos sobre la planilla: cada cifra sale de las filas de la hoja con sus mismas reglas
 * (el resultado es el ABONO + ABONO RENTA del resumen), con comentarios explicados y la verificación con la cartola.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { preparar, cartola } = require('./_finanzasPrueba');
const F = require('../logica/finanzasBancos');
const H = require('../logica/finanzasHoja');
const Inf = require('../logica/finanzasInformes');
const B = require('../logica/finanzasBoveda');

function base(t) {
  const p = preparar(t);
  const { db, ctx, D } = p;
  F.importarCartola(db, D({ empresa: 'HomePymes', filas: cartola([['04/08/2026', 'TRANSFER DE ELECTRICA PACIF', 0, 88000, '1']]) }), ctx);
  const cuenta = B.dbFin().prepare('SELECT id FROM FIN_CUENTAS').get().id;
  const g = (campos) => { const r = H.guardar(db, D({ cuenta_ref: cuenta, campos }), ctx); assert.ok(!r._validationError, r.message); return r; };
  return Object.assign(p, { cuenta, g });
}
const com = (r, id) => r.comentarios.find((c) => c.id === id || c.id.indexOf(id + ':') === 0);

test('informe · un mes: las cifras salen de la planilla y el resultado es el ABONO + ABONO RENTA del resumen', (t) => {
  const { db, ctx, D, cuenta, g } = base(t);
  g({ fecha: '2026-09-02', monto: 900000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-09-03', monto: 300000, nombre: 'PANADERIA SOL', obs: 'ABONO RENTA' });
  g({ fecha: '2026-09-05', monto: 500000, nombre: 'CONSTRUCTORA NORTE', obs: 'IMPOSICIONES', grupo: 'A' });
  g({ fecha: '2026-09-09', monto: -450000, nombre: 'CONSTRUCTORA NORTE', obs: 'IMPOSICIONES', grupo: 'A' });
  g({ fecha: '2026-09-10', monto: -400000, nombre: 'ARRIENDO', obs: 'ABONO', plan: 'Arriendo Mensual' });
  g({ fecha: '2026-09-12', monto: -200000, nombre: 'ELECTRICA PACIFICO', obs: 'IVA' }); // se pagó por él sin que mandara: debe
  H.decidirGrupo(db, D({ cuenta_ref: cuenta, periodo: '2026-09', letra: 'A', decision: 'ABONO' }), ctx);
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  assert.ok(!r._validationError, r.message);
  const sep = r.meses.find((m) => m.periodo === '2026-09');
  const hoja = H.hoja(db, D({ periodo: '2026-09', cuenta_ref: cuenta }), ctx).totales;
  assert.equal(sep.honorarios, 900000 + 300000 + 50000, 'incluye lo que sobró del grupo y se cobró');
  assert.equal(sep.gastos, 400000);
  assert.equal(sep.resultado, hoja.ABONO + hoja['ABONO RENTA'], 'el resultado del informe es el de la planilla');
  assert.equal(sep.recurrentes, 900000 + 50000, 'mensual: Servicio Mensual y lo cobrado del grupo');
  assert.equal(sep.gastos_fijos, 400000, 'el arriendo es un gasto fijo');
  assert.deepEqual([sep.fondos_recibidos, sep.fondos_pagados], [500000, 650000]);
  assert.equal(sep.hon_cliente['ANDES MONTAJES INDUSTRIALES SPA'] || sep.hon_cliente['ANDES MONTAJES'], 900000);
  // Las filas de cada cifra vienen para «¿cómo se calculó?».
  assert.equal(r.filas.filter((f) => f.c === 'gas').reduce((s, f) => s - f.m, 0), sep.gastos);
  assert.ok(r.filas.find((f) => f.c === 'hon_grupo' && f.m === 50000));
  // Comentarios: resultado positivo, concentración y el cliente que debe.
  assert.equal(com(r, 'resultado').nivel, 'ok');
  assert.match(com(r, 'concentracion').titulo, /ANDES/);
  assert.equal(com(r, 'deudores').nivel, 'critico');
  assert.ok(r.clientes.deben.find((c) => /ELECTRICA/.test(c.cliente) && c.saldo === -200000));
  assert.ok(r.comentarios.every((c) => c.como), 'cada comentario dice cómo se calculó');
  assert.equal(r.calidad.estado, 'PROVISORIO', 'lo anotado todavía espera la cartola');
  assert.ok(r.calidad.razones.some((x) => /el banco no trae/.test(x)));
});

test('informe · verificación con la cartola: lo que coincide, lo que falta y un monto mal digitado', (t) => {
  const { db, ctx, D, g } = base(t);
  g({ fecha: '2026-09-07', monto: -1500000, nombre: 'VIRTUAL BAAS', obs: 'ABONO', plan: 'Otros Egresos' }); // el banco trae 1.566.958
  g({ fecha: '2026-09-02', monto: 357000, nombre: 'ANDES MONTAJES', obs: 'ABONO' });
  F.importarCartola(db, D({ filas: cartola([['02/09/2026', 'TRANSFER DE ANDES MONTAJE', 0, 357000, '11'], ['07/09/2026', 'TRANSFERENCIA A VIRTUAL BAAS', 1566958, 0, '12']], { periodo: '01-09-2026 al 30-09-2026' }) }), ctx);
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  const sep = r.meses.find((m) => m.periodo === '2026-09');
  assert.deepEqual([sep.verif.ok, sep.verif.esperando, sep.verif.falta], [1, 1, 1]);
  assert.equal(sep.verif.diferencias.length, 1);
  assert.deepEqual([sep.verif.diferencias[0].anotada.monto, sep.verif.diferencias[0].banco.monto, sep.verif.diferencias[0].diferencia], [-1500000, -1566958, -66958]);
  assert.equal(com(r, 'digitacion').nivel, 'alerta');
  assert.ok(sep.banco.cuadra && !sep.banco.cortes, 'la cartola en sí cuadra');
});

test('informe · comparar meses: tendencia, meses con pérdida, el gasto que más creció y límites del rango', (t) => {
  const { db, ctx, D, g } = base(t);
  [['2026-06', 1000000, 300000], ['2026-07', 1100000, 400000], ['2026-08', 1200000, 900000], ['2026-09', 1300000, 1600000]].forEach(([p, h, a]) => {
    g({ fecha: p + '-05', monto: h, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
    g({ fecha: p + '-10', monto: -a, nombre: 'SUELDOS', obs: 'ABONO', plan: 'Sueldos' });
  });
  const r = Inf.informe(db, D({ desde: '2026-06', hasta: '2026-09' }), ctx);
  assert.deepEqual(r.rango, ['2026-06', '2026-07', '2026-08', '2026-09']);
  assert.equal(com(r, 'resultado_rango').titulo.indexOf('$1.400.000') !== -1, true, 'acumulado: 4.600.000 − 3.200.000');
  assert.equal(com(r, 'meses_negativos').titulo, '1 de 4 meses cerraron con pérdida');
  assert.equal(com(r, 'tendencia_hon').nivel, 'ok');
  assert.match(com(r, 'gasto_crece').titulo, /Sueldos/);
  assert.deepEqual(Inf.tendencia_([10, 20, 30]), { por_mes: 10, pct: 50, promedio: 20 });
  assert.ok(Inf.informe(db, D({ desde: '2026-09', hasta: '2026-06' }), ctx)._validationError);
  assert.ok(Inf.informe(db, D({ desde: '2024-01', hasta: '2026-09' }), ctx)._validationError, 'máximo 24 meses');
});

test('informe · un grupo es de un solo cliente aunque una fila lo escriba distinto: no aparece una deuda falsa', (t) => {
  const { db, ctx, D, g } = base(t);
  g({ fecha: '2026-09-15', monto: 1077, nombre: 'ARMANDO LAEL', obs: 'IVA', grupo: 'Z' });
  g({ fecha: '2026-09-16', monto: -1077, nombre: 'CONST ARMANDO Y LAEL', obs: 'IVA', grupo: 'Z' });
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  assert.ok(!r._validationError, r.message);
  assert.equal(r.clientes.deben.length, 0);
  assert.ok(!com(r, 'deudores'));
});

test('informe · B1: manda la clasificación (préstamo, traspaso y pago por un cliente no son resultado) y B3: el grupo no es cliente', (t) => {
  const { db, ctx, D, cuenta, g } = base(t);
  const { agregarFila_ } = require('../db/sqliteRepo');
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-9', razon_social: 'RLD SPA', rut: '', codigo_cliente: 'GRUPO', activo: true });
  g({ fecha: '2026-09-02', monto: 900000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-09-28', monto: -400000, nombre: 'PRESTAMO RLD', obs: 'ABONO', plan: 'Otros Egresos' });
  g({ fecha: '2026-09-29', monto: 250000, nombre: 'DEVUELVE RLD', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-09-10', monto: -100000, nombre: 'CUENTA PROPIA', obs: 'ABONO', plan: 'Otros Egresos' });
  g({ fecha: '2026-09-12', monto: -50000, nombre: 'CONSTRUCTORA NORTE', obs: 'ABONO', plan: 'IVA' });
  g({ fecha: '2026-09-14', monto: 70000, nombre: 'RLD SPA', obs: 'IMPOSICIONES' });
  const filas = H.hoja(db, D({ periodo: '2026-09', cuenta_ref: cuenta }), ctx).filas;
  const fila = (n) => filas.find((f) => f.nombre === n);
  const items = [
    { id: fila('PRESTAMO RLD').id, expected_version: fila('PRESTAMO RLD').version, tipo: 'PRESTAMO', empresa: 'RLD', recordar: false },
    { id: fila('DEVUELVE RLD').id, expected_version: fila('DEVUELVE RLD').version, tipo: 'PRESTAMO', empresa: 'RLD', recordar: false },
    { id: fila('CUENTA PROPIA').id, expected_version: fila('CUENTA PROPIA').version, tipo: 'TRASPASO', recordar: false },
    { id: fila('CONSTRUCTORA NORTE').id, expected_version: fila('CONSTRUCTORA NORTE').version, tipo: 'FONDO_PAGADO', subtipo: 'PAGO_OBLIGACION', cuenta: 'IVA', cliente_id: 'CL-2', recordar: false }
  ];
  const c = F.clasificar(db, D({ items }), ctx);
  assert.ok(!c._validationError, c.message);
  const hoja = H.hoja(db, D({ periodo: '2026-09', cuenta_ref: cuenta }), ctx).totales;
  assert.equal(hoja.ABONO, 900000 - 400000 + 250000 - 100000 - 50000, 'la planilla (como el Excel) no cambia');
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  assert.ok(!r._validationError, r.message);
  const sep = r.meses.find((m) => m.periodo === '2026-09');
  assert.equal(sep.honorarios, 900000, 'lo que devolvió RLD no es honorario');
  assert.equal(sep.gastos, 0, 'préstamo, traspaso y pago por un cliente no son gasto');
  assert.equal(sep.resultado, 900000);
  assert.equal(sep.planilla.resultado, hoja.ABONO + hoja['ABONO RENTA'], 'se guarda el resultado según planilla para comparar');
  assert.equal(sep.entre_empresas, -400000 + 250000);
  assert.equal(sep.fondos_pagados, 50000);
  assert.ok(r.filas.find((f) => f.c === 'tra' && f.sp === 'gas' && /Préstamo · RLD/.test(f.pl)));
  // B3: la empresa del grupo no aparece como cliente (ni en fondos de clientes ni en la concentración).
  assert.ok(!r.clientes.a_favor.concat(r.clientes.deben).some((x) => /RLD/.test(x.cliente)));
  assert.ok(!Object.keys(sep.hon_cliente).some((k) => /RLD/.test(k)));
  // El FLUJO usa la misma regla.
  const fl = H.flujo(db, D({ hasta: '2026-09', meses: 1, cuenta_ref: cuenta }), ctx);
  const egr = fl.egresos.reduce((s, e) => s + (e.valores['2026-09'] || 0), 0);
  assert.equal(egr, 0);
  assert.equal(fl.otros.prestamos_salen['2026-09'], 400000);
  assert.equal(fl.otros.prestamos_entran['2026-09'], 250000);
  assert.equal(fl.otros.traspasos['2026-09'], -100000);
});

test('panorama · B3: una ficha del grupo (código GRUPO) no se lista como cliente a cobrar', (t) => {
  const { db, ctx, D, g } = base(t);
  const { agregarFila_ } = require('../db/sqliteRepo');
  agregarFila_(db, 'CAT_CLIENTES', { cliente_id: 'CL-9', razon_social: 'RLD SPA', rut: '', codigo_cliente: 'GRUPO', activo: true });
  g({ fecha: '2026-09-02', monto: 900000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  const r = require('../logica/finanzasPanorama').panorama(db, D({}), ctx);
  assert.ok(!r._validationError, r.message);
  assert.ok(r.clientes.some((c) => c.cliente_id === 'CL-1'));
  assert.ok(!r.clientes.some((c) => c.cliente_id === 'CL-9'));
});

test('informe · B3: un grupo que mezcla a la empresa del grupo con un proveedor no deja una deuda falsa', (t) => {
  const { db, ctx, D, g } = base(t);
  g({ fecha: '2026-09-15', monto: 100000, nombre: 'HOMEPYMES', obs: 'IVA', grupo: 'G' });
  g({ fecha: '2026-09-16', monto: -100000, nombre: 'PRT AUDITORES', obs: 'IVA', grupo: 'G' });
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  assert.ok(!r._validationError, r.message);
  assert.deepEqual(r.clientes.deben, [], 'ni el proveedor ni la empresa quedan debiendo');
});

test('informe · B4: tablero para decidir — clientes que dejaron de pagar, concentración, caja y cobranza no confiable', (t) => {
  const { db, ctx, D, g } = base(t);
  [['2026-06', 1], ['2026-07', 1], ['2026-08', 1]].forEach(([p]) => {
    g({ fecha: p + '-05', monto: 1000000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
    g({ fecha: p + '-06', monto: 300000, nombre: 'PANADERIA SOL', obs: 'ABONO', plan: 'Servicio Mensual' });
    g({ fecha: p + '-10', monto: -800000, nombre: 'SUELDOS', obs: 'ABONO', plan: 'Sueldos' });
  });
  g({ fecha: '2026-09-05', monto: 1000000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-09-07', monto: 200000, nombre: 'CONSTRUCTORA NORTE', obs: 'ABONO', plan: 'Servicio Mensual' });
  g({ fecha: '2026-09-10', monto: -800000, nombre: 'SUELDOS', obs: 'ABONO', plan: 'Sueldos' });
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  assert.ok(!r._validationError, r.message);
  const T = (id) => r.tablero.find((x) => x.id === id);
  assert.deepEqual(r.tablero.map((x) => x.id), ['resultado', 'recurrente', 'clientes', 'concentracion', 'caja', 'grupo', 'cobro']);
  assert.ok(r.tablero.every((x) => x.titulo && x.lectura && x.accion && ['ok', 'alerta', 'critico', 'info'].indexOf(x.nivel) !== -1));
  const cl = T('clientes');
  assert.equal(cl.valor, 2);
  assert.deepEqual(cl.detalle.map((x) => [x.nombre, x.monto]), [[cl.detalle[0].nombre, 300000]], 'la panadería pagaba todos los meses y no pagó');
  assert.match(cl.detalle[0].nombre, /PANADERIA/);
  assert.equal(cl.nuevos.length, 1);
  assert.match(cl.nuevos[0].nombre, /NORTE/);
  assert.equal(T('resultado').valor, Math.round((400000 + 500000 + 500000) / 3), 'promedio de los últimos 3 meses');
  assert.equal(T('concentracion').nivel, 'critico', 'un cliente aporta más del 25 %');
  assert.equal(T('cobro').nivel, 'info', 'sin facturas unidas no es confiable');
  assert.equal(T('cobro').valor, null);
});

test('informe · B5: rentabilidad por cliente — honorario por pago frente al promedio y cuánto falta para llegar', (t) => {
  const { db, ctx, D, g } = base(t);
  // ANDES: 6 pagos y $600.000 de honorario (100.000 por pago). NORTE: 6 pagos y $60.000 (10.000 por pago).
  ['2026-08', '2026-09'].forEach((p) => {
    g({ fecha: p + '-02', monto: 300000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
    g({ fecha: p + '-03', monto: 30000, nombre: 'CONSTRUCTORA NORTE', obs: 'ABONO', plan: 'Servicio Mensual' });
    [1, 2, 3].forEach((k) => {
      g({ fecha: p + '-1' + k, monto: -10000, nombre: 'ANDES MONTAJES', obs: 'IMPOSICIONES' });
      g({ fecha: p + '-2' + k, monto: -10000, nombre: 'CONSTRUCTORA NORTE', obs: 'IVA' });
    });
  });
  const r = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx);
  assert.ok(!r._validationError, r.message);
  const R = r.rentabilidad;
  assert.equal(R.promedio_por_pago, Math.round((600000 + 60000) / 12));
  const c = (re) => R.clientes.find((x) => re.test(x.cliente));
  assert.equal(c(/NORTE/).estado, 'BAJO');
  assert.equal(c(/NORTE/).por_pago, 10000);
  assert.equal(c(/NORTE/).pagos_mes, 3);
  assert.equal(c(/NORTE/).objetivo_mensual, Math.round(R.promedio_por_pago * 6 / 2));
  assert.equal(c(/NORTE/).diferencia_mensual, c(/NORTE/).objetivo_mensual - 30000);
  assert.equal(c(/ANDES/).estado, 'ALTO', '100.000 por pago es más de 1,5 veces el promedio');
  assert.equal(c(/ANDES/).diferencia_mensual, 0);
  assert.equal(R.clientes[0].cliente, c(/NORTE/).cliente, 'los que cobran poco van primero');
  assert.deepEqual(R.resumen, { clientes: 2, bajos: 1, potencial_mensual: c(/NORTE/).diferencia_mensual });
});

test('informe · B5: un nombre sin ficha de cliente (un trabajador) no entra en la rentabilidad', (t) => {
  const { db, ctx, D, g } = base(t);
  [1, 2, 3, 4, 5, 6].forEach((k) => g({ fecha: '2026-09-1' + k, monto: -10000, nombre: 'JUANA PEREZ', obs: 'IMPOSICIONES' }));
  g({ fecha: '2026-09-02', monto: 300000, nombre: 'ANDES MONTAJES', obs: 'ABONO', plan: 'Servicio Mensual' });
  const R = Inf.informe(db, D({ desde: '2026-09', hasta: '2026-09' }), ctx).rentabilidad;
  assert.ok(!R.clientes.some((c) => /JUANA/.test(c.cliente)));
  assert.deepEqual(R.sin_ficha.map((x) => x.nombre), ['JUANA PEREZ']);
  assert.ok(R.clientes.some((c) => /ANDES/.test(c.cliente)));
});
