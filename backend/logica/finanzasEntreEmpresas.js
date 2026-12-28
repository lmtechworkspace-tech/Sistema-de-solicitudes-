'use strict';

/**
 * finanzasEntreEmpresas.js — Cuenta corriente entre empresas del grupo (B2, 15-12-2026).
 *
 * La plata que va y viene entre la empresa dueña de una cuenta y las otras empresas del grupo no es ingreso ni gasto:
 * es una cuenta corriente. Sale de la CLASIFICACIÓN de cada movimiento confirmado:
 *   - Préstamo (tipo PRESTAMO con su empresa): lo que se le pasó o lo que devolvió.
 *   - Fondos de una empresa del grupo vista como cliente (ficha con código GRUPO): su IVA, imposiciones, convenios…
 *     pagados por esta cuenta, o la plata que mandó para eso.
 * Signo desde la cuenta: lo que SALE (se le pasó o se pagó por ella) es negativo → esa empresa debe; lo que ENTRA es
 * positivo → se le debe. Saldo = suma.
 *
 * «Desde cuándo»: los movimientos se compensan en orden (el más antiguo primero, como en una cuenta corriente); lo
 * que queda abierto dice desde qué fecha viene el saldo y cuántos días tiene.
 */

const B = require('./finanzasBoveda');
const F = require('./finanzasBancos');

const I = F.interno;
const N = (s) => I.normalizar_(s);
const CONCEPTOS_ = { IVA: 'IVA', Imposiciones: 'Imposiciones', Convenios: 'Convenios', Sueldos: 'Sueldos', Renta: 'Renta' };

function hoy_() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
function dias_(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }

/** Empresas del catálogo y cómo reconocerlas por nombre (la ficha «RLD SPA» es la empresa «RLD»). */
function empresas_() {
  let l = [];
  try { l = require('./finanzasCatalogos').lista_('EMPRESA', { todos: true }); } catch (e) { l = []; }
  return l.map((e) => ({ id: String(e.id), nombre: String(e.nombre || e.id), claves: [e.id, e.nombre].concat(e.alias || []).map(N).filter(Boolean) }));
}
function empresaDeNombre_(lista, nombre) {
  const n = N(nombre);
  if (!n) return null;
  const e = lista.find((x) => x.claves.some((k) => n === k || n.indexOf(k + ' ') === 0));
  return e ? e.id : null;
}

/** Los movimientos entre empresas, de todas las cuentas (o hasta una fecha). */
function movimientos_(db, hasta) {
  const H = require('./finanzasHoja');
  const ctx = H.contexto_(db);
  const internos = H.internos_(db);
  const emp = empresas_();
  // Ficha GRUPO → empresa del catálogo.
  const empDeCliente = new Map();
  ctx.clientes.forEach((c) => { if (internos.ids.has(c.id)) empDeCliente.set(c.id, empresaDeNombre_(emp, c.nombre) || c.nombre); });
  const out = [];
  I.db_().prepare("SELECT * FROM FIN_MOVIMIENTOS WHERE estado = 'CONFIRMADO' ORDER BY fecha, orden").all().forEach((r) => {
    const m = I.des_(r.datos);
    const cu = ctx.cuentas.get(r.cuenta_ref);
    if (!cu || !m.clasif) return;
    const total = (m.abono || 0) - (m.cargo || 0);
    if (!total) return;
    const fecha = H.fechaHoja_(r, m).fecha;
    if (hasta && fecha > hasta) return;
    const piezas = m.clasif.partes ? m.clasif.partes : [m.clasif];
    piezas.forEach((p, i) => {
      let empresa = null, concepto = '';
      if (p.tipo === 'PRESTAMO' && p.empresa) { empresa = String(p.empresa); concepto = 'Préstamo'; }
      else if ((p.tipo === 'FONDO_RECIBIDO' || p.tipo === 'FONDO_PAGADO') && internos.ids.has(String(p.cliente_id || ''))) {
        empresa = empDeCliente.get(String(p.cliente_id)); concepto = CONCEPTOS_[p.cuenta] || 'Otros pagos';
      }
      if (!empresa || empresa === cu.empresa) return;
      const monto = piezas.length > 1 && Number.isFinite(Number(p.monto)) ? Math.sign(total) * Math.abs(Number(p.monto)) : total;
      out.push({ id: r.id + (piezas.length > 1 ? ':' + i : ''), fecha, de: cu.empresa, empresa, concepto, monto,
        cuenta: cu.banco + ' ···' + cu.ultimos4, nombre: (m.planilla && m.planilla.alias) || '', glosa: m.sin_cartola ? '' : (m.glosa || ''),
        nota: p.nota || '', verificado: !m.sin_cartola });
    });
  });
  return out;
}

/** Compensa los movimientos en orden: lo que queda abierto y desde cuándo. */
function abiertos_(movs) {
  const cola = [];
  movs.forEach((x) => {
    let v = x.monto;
    while (v && cola.length && Math.sign(cola[0].resto) !== Math.sign(v)) {
      const usa = Math.min(Math.abs(v), Math.abs(cola[0].resto));
      cola[0].resto += Math.sign(v) * usa; v -= Math.sign(v) * usa;
      if (!cola[0].resto) cola.shift();
    }
    if (v) cola.push({ fecha: x.fecha, resto: v });
  });
  return cola;
}

/** La cuenta corriente calculada (hasta una fecha, opcional): la usan la vista y el tablero del informe. */
function calcular_(db, hasta) {
  const hoy = hasta && hasta < hoy_() ? hasta : hoy_();
  const movs = movimientos_(db, hasta || '');
  const pares = new Map();
  movs.forEach((x) => {
    const k = x.de + '|' + x.empresa;
    const g = pares.get(k) || { de: x.de, empresa: x.empresa, saldo: 0, salio: 0, entro: 0, conceptos: {}, movimientos: [] };
    g.saldo += x.monto; if (x.monto < 0) g.salio -= x.monto; else g.entro += x.monto;
    const c = g.conceptos[x.concepto] || (g.conceptos[x.concepto] = { salio: 0, entro: 0, saldo: 0, n: 0 });
    c.n++; c.saldo += x.monto; if (x.monto < 0) c.salio -= x.monto; else c.entro += x.monto;
    g.movimientos.push(x);
    pares.set(k, g);
  });
  const lista = [...pares.values()].map((g) => {
    g.movimientos.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const ab = abiertos_(g.movimientos);
    const desde = ab.length ? ab[0].fecha : '';
    const ult = g.movimientos[g.movimientos.length - 1];
    const ultEntra = g.movimientos.filter((x) => x.monto > 0).pop();
    // Saldo al cierre de cada mes (para ver si crece o se paga).
    const porMes = {}; let acc = 0;
    g.movimientos.forEach((x) => { acc += x.monto; porMes[x.fecha.slice(0, 7)] = acc; });
    return Object.assign(g, {
      quien_debe: g.saldo < 0 ? g.empresa : g.saldo > 0 ? g.de : '',
      desde, dias: desde ? dias_(desde, hoy) : 0, ultimo: ult ? ult.fecha : '', ultimo_pago: ultEntra ? ultEntra.fecha : '',
      sin_verificar: g.movimientos.filter((x) => !x.verificado).length,
      por_mes: Object.keys(porMes).sort().map((p) => ({ periodo: p, saldo: porMes[p] })),
      conceptos: Object.keys(g.conceptos).map((k) => Object.assign({ concepto: k }, g.conceptos[k])).sort((a, b) => a.saldo - b.saldo)
    });
  }).sort((a, b) => a.saldo - b.saldo);
  const T = { le_deben: 0, debe: 0, neto: 0, empresas: lista.length, sin_verificar: 0 };
  lista.forEach((g) => { if (g.saldo < 0) T.le_deben -= g.saldo; else T.debe += g.saldo; T.neto += g.saldo; T.sin_verificar += g.sin_verificar; });
  return { empresas: lista, totales: T, hoy };
}

const entreEmpresas = B.conBoveda('', function (db, data) {
  const r = calcular_(db, data && /^\d{4}-\d{2}-\d{2}$/.test(String(data.hasta || '')) ? data.hasta : '');
  return Object.assign(r, {
    como: 'Sale de cómo está clasificado cada movimiento: los préstamos (con su empresa) y los pagos de IVA, imposiciones u otros por cuenta de una empresa del grupo (ficha con código GRUPO). Lo que sale de la cuenta es lo que esa empresa debe; lo que entra, lo que se le debe. No suma como ingreso ni gasto.' });
});

module.exports = { entreEmpresas, calcular_, movimientos_, abiertos_, empresas_, empresaDeNombre_ };
