'use strict';

/**
 * finanzasRobotFalta.js — «Traer lo que falta» (12-11-2026).
 *
 * Para los robots de Finanzas (cartolas del BCI y ventas del SII): desde qué mes falta traer, mirando lo que ya se importó.
 *  - BCI: la cartola importada más reciente (FIN_IMPORTACIONES.hasta) de las cuentas del BCI —de la empresa pedida si se
 *    reconoce su RUT—. Falta desde el mes de esa fecha (si no cae en el último día del mes: los días que quedan vienen en la
 *    cartola siguiente) o desde el mes siguiente.
 *  - SII: el último mes con ventas del Registro de Ventas importadas (FIN_FACTURAS origen «rcv») de la empresa del RUT pedido.
 *    Falta desde el mes siguiente.
 * Hasta: el mes pasado (el mes en curso aún no cierra). Como mucho 12 meses por pedido: si falta más, se proponen los 12
 * más antiguos y se dice que después hay que pedir el resto. Solo lee; quien puede ver Finanzas puede preguntar.
 */

const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const I = require('./finanzasBancos').interno;
const Bci = require('./robotBci');

const MAX = Bci.MAX_MESES;
function mesMas_(p, n) { let [a, m] = p.split('-').map(Number); m += n - 1; a += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return a + '-' + String(m + 1).padStart(2, '0'); }
function ultimoDia_(f) { const [a, m] = f.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate() === Number(f.slice(8, 10)); }
function rutNorm_(r) { const s = String(r || '').replace(/[^0-9kK]/g, '').toUpperCase(); return s.length >= 2 ? s.slice(0, -1).replace(/^0+/, '') + '-' + s.slice(-1) : ''; }
/** La empresa de un RUT, si ya se importaron ventas emitidas con él (FIN_EMISORES). */
function empresaDeRut_(d, rut) {
  if (!rutNorm_(rut)) return '';
  try { const r = d.prepare('SELECT empresa FROM FIN_EMISORES WHERE huella_rut = ?').get(I.hmac_('emisor|' + rutNorm_(rut))); return r ? r.empresa : ''; } catch (e) { return ''; }
}
function todas_(d, sql, ...a) { try { return d.prepare(sql).all(...a); } catch (e) { return []; } }

/** Arma la respuesta a partir del primer mes que falta. */
function rango_(desde, ultimo, extra) {
  const hasta = mesMas_(Base.hoy_().slice(0, 7), -1);
  if (!desde) return Object.assign({ al_dia: false, sin_historial: true, desde: '', hasta, ultimo: '' }, extra);
  if (desde > hasta) return Object.assign({ al_dia: true, desde: '', hasta, ultimo }, extra);
  const meses = Bci.meses_(desde, hasta).length;
  const tope = meses > MAX ? mesMas_(desde, MAX - 1) : hasta;
  return Object.assign({ al_dia: false, desde, hasta: tope, ultimo, faltan_meses: meses, recortado: meses > MAX }, extra);
}

/** data: { tipo: 'BCI' | 'SII', rut? } (rut: el de la empresa que se pide). */
const falta = B.conBoveda('', function (db, data) { return calcular_(data); });
/** El cálculo de «lo que falta», sin sesión de bóveda (lo usan también los avisos semanales). */
function calcular_(data) {
  const d = I.db_ ? I.db_() : B.dbFin();
  const tipo = data && data.tipo === 'SII' ? 'SII' : 'BCI';
  const empresa = empresaDeRut_(d, data && data.rut);
  if (tipo === 'SII') {
    if (!empresa) return rango_('', '', { empresa: '', motivo: 'Todavía no hay ventas del SII importadas de esa empresa: elige el rango a mano (después SIGSO lo sabrá solo).' });
    const r = todas_(d, "SELECT MAX(periodo) AS p FROM FIN_FACTURAS WHERE origen = 'rcv' AND empresa = ?", empresa)[0];
    const p = r && r.p;
    return rango_(p ? mesMas_(p, 1) : '', p || '', { empresa, motivo: p ? '' : 'Todavía no hay ventas del SII importadas de ' + empresa + ': elige el rango a mano.' });
  }
  // BCI: las cuentas del BCI (de la empresa del RUT, si se reconoce y tiene cuentas).
  let cuentas = todas_(d, "SELECT id, empresa, ultimos4 FROM FIN_CUENTAS WHERE UPPER(banco) LIKE 'BCI%'");
  if (empresa && cuentas.some((c) => c.empresa === empresa)) cuentas = cuentas.filter((c) => c.empresa === empresa);
  const ultimas = cuentas.map((c) => {
    const r = todas_(d, 'SELECT MAX(hasta) AS h FROM FIN_IMPORTACIONES WHERE cuenta_ref = ?', c.id)[0];
    return { empresa: c.empresa, ultimos4: c.ultimos4, hasta: (r && r.h) || '', huecos: huecos_(d, c.id) };
  }).filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.hasta));
  if (!ultimas.length) return rango_('', '', { cuentas: [], motivo: 'Todavía no hay cartolas del BCI importadas: elige el rango a mano (después SIGSO lo sabrá solo).' });
  // La cuenta más atrasada manda (así ninguna queda con huecos).
  const h = ultimas.map((c) => c.hasta).sort()[0];
  let desde = ultimoDia_(h) ? mesMas_(h.slice(0, 7), 1) : h.slice(0, 7);
  // v6: un mes EN MEDIO sin cartola (anotado en la planilla, pero el banco no está) también falta: se parte desde ahí.
  // Lo repetido no se duplica al importar, así que traer meses que ya están no hace daño.
  const huecos = [...new Set([].concat(...ultimas.map((c) => c.huecos)))].sort();
  if (huecos.length && huecos[0] < desde) desde = huecos[0];
  return rango_(desde, h, { cuentas: ultimas, huecos });
}
/**
 * Meses de una cuenta que quedaron sin cartola completa EN MEDIO: tienen filas anotadas que esperan la cartola y
 * ninguna importación cubre el mes entero. (Un mes con movimientos solo de una cartola vieja no cuenta: nadie lo anotó.)
 */
function huecos_(d, cuentaId) {
  const imps = todas_(d, 'SELECT desde, hasta FROM FIN_IMPORTACIONES WHERE cuenta_ref = ? AND desde IS NOT NULL AND hasta IS NOT NULL ORDER BY desde', cuentaId);
  // Une los tramos importados (contiguos o encimados); un mes está cubierto si un tramo va del 1 al último día.
  // (Una cartola puede partir el último día del mes anterior.)
  const tramos = [];
  imps.forEach((x) => {
    const t = tramos[tramos.length - 1];
    if (t && x.desde <= Base.sumarDias_(t.b, 1)) { if (x.hasta > t.b) t.b = x.hasta; } else tramos.push({ a: x.desde, b: x.hasta });
  });
  const cubierto = (p) => { const ini = p + '-01', fin = Base.sumarDias_(mesMas_(p, 1) + '-01', -1); return tramos.some((t) => t.a <= ini && t.b >= fin); };
  const ultimoImp = imps.length ? imps.map((x) => x.hasta).sort().pop().slice(0, 7) : '';
  const meses = todas_(d, 'SELECT DISTINCT periodo FROM FIN_MOVIMIENTOS WHERE cuenta_ref = ? ORDER BY periodo', cuentaId).map((r) => r.periodo).filter((p) => p <= ultimoImp);
  return meses.filter((p) => {
    if (cubierto(p)) return false;
    return todas_(d, 'SELECT datos FROM FIN_MOVIMIENTOS WHERE cuenta_ref = ? AND periodo = ?', cuentaId, p).some((r) => { const m = I.des_(r.datos); return m && m.sin_cartola; });
  });
}

/**
 * v6 (30-11-2026) · Hasta dónde está cada fuente, por empresa: las cartolas de cada cuenta, las ventas del SII y si el
 * último mes de ventas cuadra con el SII. «Al día» = llega al último día (o al mes) pasado. Para Traer datos.
 */
const fuentes = B.conBoveda('', function () {
  const d = I.db_ ? I.db_() : B.dbFin();
  const pasado = mesMas_(Base.hoy_().slice(0, 7), -1);
  let catalogo = [];
  try { catalogo = require('./finanzasCatalogos').empresas_(); } catch (e) { catalogo = []; }
  const conDatos = todas_(d, 'SELECT DISTINCT empresa FROM FIN_CUENTAS').map((r) => r.empresa)
    .concat(todas_(d, "SELECT DISTINCT empresa FROM FIN_FACTURAS WHERE origen = 'rcv'").map((r) => r.empresa));
  const empresas = [...new Set(conDatos.concat(catalogo))].filter(Boolean);
  const filas = empresas.map((e) => {
    const cuentas = todas_(d, 'SELECT id, banco, ultimos4 FROM FIN_CUENTAS WHERE empresa = ? ORDER BY banco, ultimos4', e).map((c) => {
      const r = todas_(d, 'SELECT MAX(hasta) AS h FROM FIN_IMPORTACIONES WHERE cuenta_ref = ?', c.id)[0];
      const h = (r && r.h) || '';
      const huecos = huecos_(d, c.id);
      const alDia = !!h && !huecos.length && (h.slice(0, 7) > pasado || (h.slice(0, 7) === pasado && ultimoDia_(h)));
      const desde = !h ? '' : huecos.length ? huecos[0] : ultimoDia_(h) ? mesMas_(h.slice(0, 7), 1) : h.slice(0, 7);
      return { banco: c.banco, ultimos4: c.ultimos4, bci: /^BCI/i.test(String(c.banco || '')), hasta: h, al_dia: alDia, desde, huecos };
    });
    const v = todas_(d, "SELECT MAX(periodo) AS p FROM FIN_FACTURAS WHERE origen = 'rcv' AND empresa = ?", e)[0];
    const ventas = (v && v.p) || '';
    let cotejo = null;
    if (ventas) { const r = todas_(d, 'SELECT cuadra, creado_en FROM FIN_COTEJOS_SII WHERE empresa = ? AND periodo = ? ORDER BY creado_en DESC LIMIT 1', e, ventas)[0]; cotejo = r ? { cuadra: !!r.cuadra, en: r.creado_en } : null; }
    return { empresa: e, cuentas, ventas: { hasta: ventas, al_dia: !!ventas && ventas >= pasado, desde: ventas ? mesMas_(ventas, 1) : '' }, cotejo };
  });
  // Primero las que tienen algo; las del catálogo sin nada van al final.
  filas.sort((a, b) => (b.cuentas.length + (b.ventas.hasta ? 1 : 0) > 0) - (a.cuentas.length + (a.ventas.hasta ? 1 : 0) > 0));
  return { mes_pasado: pasado, empresas: filas };
});

module.exports = { falta, fuentes, calcular_, mesMas_, ultimoDia_ };
