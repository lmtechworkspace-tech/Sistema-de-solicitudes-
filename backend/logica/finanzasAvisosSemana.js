'use strict';

/**
 * finanzasAvisosSemana.js — avisos de Finanzas en la campana de SIGSO (v6, 30-11-2026).
 *
 * Cada lunes a las 08:00 (server/index.js) se revisa Finanzas y, si hay algo que mirar, llega UN aviso a la campana de
 * cada persona con acceso a la bóveda. El aviso no lleva montos ni nombres de clientes (la campana está fuera de la
 * bóveda): solo cuántas cosas hay y dónde se resuelven. Lo que revisa:
 *   1. Facturas vencidas sin pagar.
 *   2. Movimientos del banco sin anotar hace más de 7 días.
 *   3. Cartolas del BCI atrasadas (la cuenta más atrasada no llega al último día del mes pasado).
 *   4. Ventas del SII del mes pasado que no se han comprobado con el SII o que no cuadran.
 *   5. El mes pasado sin cerrar después del día 5.
 *   6. Archivos que trajeron los robots y nadie importó (E1, 09-12-2026: antes se perdían a las 12 horas).
 *   7. El robot de la oficina lleva más de 2 días sin conectarse.
 *   8–12 (B6): clientes que dejaron de pagar, fondos en negativo, empresas del grupo que deben hace más de 60 días, caja
 *      para menos de un mes y gastos muy por sobre lo habitual (del mes pasado; sin montos ni nombres).
 * Una vez por semana (clave «avisos-semana|<lunes>» en FIN_AJUSTES): revisarlo de más dentro de la ventana no repite.
 */

const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const I = require('./finanzasBancos').interno;

const todas_ = (sql, ...a) => { try { return I.db_().prepare(sql).all(...a); } catch (e) { return []; } };
function mesMas_(p, n) { let [a, m] = p.split('-').map(Number); m += n - 1; a += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return a + '-' + String(m + 1).padStart(2, '0'); }
function sumarDias_(f, n) { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function lunes_(f) { const d = new Date(f + 'T12:00:00Z'); const k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes_ = (p) => MESES[Number(p.slice(5, 7)) - 1] + ' ' + p.slice(0, 4);

/** Lo que hay que mirar hoy, en cantidades (sin montos). Cada aviso dice dónde se resuelve. */
function avisos_(db, hoy) {
  hoy = hoy || Base.hoy_();
  const l = [];
  // 1. Facturas vencidas.
  let vencidas = 0;
  try { vencidas = require('./finanzasHoja').facturas_(db).filter((f) => f.estado === 'Vencida' && f.saldo > 0).length; } catch (e) { vencidas = 0; }
  let fiable = true;
  try { fiable = require('./finanzasHoja').confianzaCobranza_(require('./finanzasHoja').facturas_(db)).confiable; } catch (e) { fiable = true; }
  if (vencidas && !fiable) l.push({ id: 'vencidas', n: vencidas, texto: vencidas + ' facturas aparecen vencidas, pero la mayoría es porque los pagos no llevan su N° de factura (Planillas → Estado: «Poner los N° de factura seguros»).' });
  else if (vencidas) l.push({ id: 'vencidas', n: vencidas, texto: vencidas + (vencidas === 1 ? ' factura vencida' : ' facturas vencidas') + ' sin pagar (Cobranza → Por cobrar).' });
  // 2. Movimientos del banco sin anotar hace más de 7 días.
  const limite = sumarDias_(hoy, -7);
  let sinAnotar = 0;
  todas_('SELECT fecha, estado, datos FROM FIN_MOVIMIENTOS WHERE fecha < ?', limite).forEach((r) => {
    const d = I.des_(r.datos);
    if (!d.sin_cartola && !d.planilla && r.estado !== 'CONFIRMADO' && !esCerrado_(String(r.fecha).slice(0, 7))) sinAnotar++;
  });
  if (sinAnotar) l.push({ id: 'sin_anotar', n: sinAnotar, texto: sinAnotar + (sinAnotar === 1 ? ' movimiento del banco lleva' : ' movimientos del banco llevan') + ' más de 7 días sin anotar (Banco, filtro «Falta anotar»).' });
  // 3. Cartolas del BCI atrasadas.
  try {
    const f = require('./finanzasRobotFalta').calcular_({ tipo: 'BCI' });
    if (!f.sin_historial && !f.al_dia && f.desde) l.push({ id: 'cartolas', n: f.faltan_meses || 1, texto: 'Faltan cartolas del BCI desde ' + nombreMes_(f.desde) + ' (El mes → Traer datos → Traer lo que falta).' });
  } catch (e) { /* sin cuentas del BCI */ }
  // 4. Ventas del SII del mes pasado sin comprobar o que no cuadran.
  const pasado = mesMas_(hoy.slice(0, 7), -1);
  const empresas = todas_("SELECT DISTINCT empresa FROM FIN_FACTURAS WHERE periodo = ? AND origen = 'rcv'", pasado).map((r) => r.empresa);
  const sinCuadrar = empresas.filter((e) => { const r = todas_('SELECT cuadra FROM FIN_COTEJOS_SII WHERE empresa = ? AND periodo = ? ORDER BY creado_en DESC LIMIT 1', e, pasado)[0]; return !r || !r.cuadra; });
  if (sinCuadrar.length) l.push({ id: 'sii', n: sinCuadrar.length, texto: 'Las ventas del SII de ' + nombreMes_(pasado) + ' de ' + sinCuadrar.join(', ') + ' no están cuadradas con el SII (Cobranza → Cuadrar con el SII).' });
  // 5. El mes pasado sin cerrar después del día 5 (si tiene movimientos).
  if (Number(hoy.slice(8, 10)) > 5 && todas_('SELECT 1 FROM FIN_MOVIMIENTOS WHERE periodo = ? LIMIT 1', pasado).length && !esCerrado_(pasado)) {
    l.push({ id: 'cierre', n: 1, texto: nombreMes_(pasado).replace(/^./, (c) => c.toUpperCase()) + ' sigue sin cerrar (El mes → Cerrar el mes).' });
  }
  // 6. Lo traído por los robots y sin importar.
  try {
    const p = require('./finanzasTraidos').pendientes_();
    if (p.length) {
      const bci = p.filter((x) => x.tipo === 'BCI').length, sii = p.length - bci;
      l.push({ id: 'traidos', n: p.length, texto: (p.length === 1 ? '1 archivo traído' : p.length + ' archivos traídos') + ' por el robot sin importar (' +
        [bci ? bci + ' cartola' + (bci === 1 ? '' : 's') + ' del BCI' : '', sii ? sii + ' de ventas del SII' : ''].filter(Boolean).join(' y ') + '; El mes → Traer datos → «Revisar todos»).' });
    }
  } catch (e) { /* sin tabla todavía */ }
  // 7. El robot de la oficina sin conectarse.
  const r = robotDesconectado_(db);
  if (r) l.push({ id: 'robot', n: 1, texto: (r === '-' ? 'El robot de la oficina nunca se ha conectado' : 'El robot de la oficina no se conecta desde el ' + r) + ' (enciende el PC de la oficina y revisa que el programa esté abierto).' });
  // 8–12 (B6, 15-12-2026): alertas del negocio, del mes pasado (completo). Solo cuántas y dónde se ven: los nombres y
  // montos quedan dentro de la bóveda (Informes → Informe del mes → «Para decidir»).
  negocio_(db, pasado).forEach((a) => l.push(a));
  return l;
}
/** Las alertas del negocio de un mes: salen del informe y de la cuenta entre empresas. Nunca rompen los avisos. */
function negocio_(db, periodo) {
  const l = [];
  let r;
  try {
    if (!todas_('SELECT 1 FROM FIN_MOVIMIENTOS WHERE periodo = ? LIMIT 1', periodo).length) return l;
    r = require('./finanzasInformes').calcular_(db, { desde: periodo, hasta: periodo });
  } catch (e) { return l; }
  if (!r || r._validationError || !r.tablero) return l;
  const M = nombreMes_(periodo), T = (id) => r.tablero.find((x) => x.id === id);
  const donde = ' (Informes → Informe del mes → «Para decidir»).';
  // 8. Clientes que pagaban seguido y no pagaron.
  const cl = T('clientes');
  if (cl && cl.detalle && cl.detalle.length) l.push({ id: 'no_pagaron', n: cl.detalle.length, texto: cl.detalle.length + (cl.detalle.length === 1 ? ' cliente que pagaba seguido no pagó' : ' clientes que pagaban seguido no pagaron') + ' en ' + M + donde });
  // 9. Fondos negativos: se pagó por un cliente más de lo que mandó.
  const deben = (r.clientes && r.clientes.deben) || [];
  if (deben.length) l.push({ id: 'fondo_negativo', n: deben.length, texto: deben.length + (deben.length === 1 ? ' cliente tiene' : ' clientes tienen') + ' el fondo en negativo: se pagó por ellos más de lo que mandaron (Informes → Informe del mes → Fondos de clientes).' });
  // 10. Empresas del grupo que deben hace más de 60 días.
  const g = T('grupo');
  const viejas = g && g.detalle ? g.detalle.filter((x) => parseInt(x.nota, 10) > 60).length : 0;
  if (viejas) l.push({ id: 'grupo_60', n: viejas, texto: viejas + (viejas === 1 ? ' empresa del grupo debe' : ' empresas del grupo deben') + ' plata hace más de 60 días (Informes → FLUJO → Entre empresas).' });
  // 11. Caja libre para menos de un mes de gastos.
  const c = T('caja');
  if (c && c.valor !== null && c.valor < 1) l.push({ id: 'caja', n: 1, texto: 'Al cierre de ' + M + ' la caja libre no alcanzaba para un mes de gastos' + donde });
  // 12. Gastos fuera de lo habitual: un plan de cuenta que gastó más de 1,5 veces su promedio de los 3 meses anteriores
  // (y al menos $500.000 más), o uno nuevo de $500.000 o más.
  const fuera = gastosFuera_(r.meses || [], periodo);
  if (fuera.length) l.push({ id: 'gasto_raro', n: fuera.length, texto: fuera.length + (fuera.length === 1 ? ' gasto' : ' gastos') + ' de ' + M + ' muy por sobre lo habitual (Informes → Informe del mes → En qué se gastó).' });
  return l;
}
const GASTO_MIN_ = 500000;
function gastosFuera_(meses, periodo) {
  const i = meses.findIndex((m) => m.periodo === periodo);
  if (i < 0) return [];
  const m = meses[i], prev = meses.slice(Math.max(0, i - 3), i).filter((x) => x.n_filas && x.gastos > 0);
  if (prev.length < 2) return [];
  return Object.keys(m.gas_plan || {}).filter((k) => {
    const v = m.gas_plan[k], prom = prev.reduce((a, x) => a + ((x.gas_plan || {})[k] || 0), 0) / prev.length;
    return prom ? v > prom * 1.5 && v - prom >= GASTO_MIN_ : v >= GASTO_MIN_;
  });
}
/** Si hay robots de la oficina dados de alta y ninguno da señales hace más de 2 días: la fecha del último contacto (dd-mm). */
function robotDesconectado_(db, ahora) {
  try {
    const { leerFilas_ } = require('../db/sqliteRepo');
    const { COLUMNAS } = require('../db/schema');
    const activos = leerFilas_(db, 'CI_ROBOT_AGENTES', COLUMNAS.CI_ROBOT_AGENTES).filter((a) => a.activo === true || a.activo === 'TRUE' || a.activo === 1);
    if (!activos.length) return '';
    const ult = activos.map((a) => String(a.ultimo_contacto || '')).filter(Boolean).sort().pop() || '';
    if (ult && Date.parse(ult) > (ahora || Date.now()) - 2 * 86400000) return '';
    return ult ? ult.slice(8, 10) + '-' + ult.slice(5, 7) : '-';
  } catch (e) { return ''; }
}
function esCerrado_(p) { try { return require('./finanzasCierre').mesCerrado_(p); } catch (e) { return false; } }

/** Las personas con acceso a Finanzas (su primer correo), para la campana. */
function destinatarios_(db) {
  try {
    const { leerFilas_ } = require('../db/sqliteRepo');
    const { COLUMNAS } = require('../db/schema');
    return leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL)
      .filter((c) => c && c.cuenta_id && B.tieneAcceso(db, { cuenta_id: String(c.cuenta_id) }))
      .map((c) => { let l = []; try { l = JSON.parse(c.emails || '[]'); } catch (e) { l = String(c.emails || '').split(/[,;\s]+/); } return (Array.isArray(l) ? l : [l]).filter(Boolean)[0]; })
      .filter(Boolean);
  } catch (e) { return []; }
}

/** Lunes 08:00: un aviso por persona con acceso, si hay algo que mirar. Nunca rompe el servidor. */
async function programado(db, ahora) {
  try {
    if (!process.env.SIGSO_FINANZAS_LLAVE) return { hecho: false, motivo: 'sin_boveda' };
    const hoy = Base.hoy_();
    const clave = 'avisos-semana|' + lunes_(hoy);
    const d = I.db_();
    d.exec('CREATE TABLE IF NOT EXISTS FIN_AJUSTES (clave TEXT PRIMARY KEY, datos TEXT NOT NULL, actualizado_en TEXT, actualizado_por TEXT)');
    if (d.prepare('SELECT 1 FROM FIN_AJUSTES WHERE clave = ?').get(clave)) return { hecho: false, motivo: 'ya_hecho' };
    const l = avisos_(db, hoy);
    let enviados = 0;
    if (l.length) {
      const correos = destinatarios_(db);
      const titulo = 'Finanzas: ' + (l.length === 1 ? '1 cosa' : l.length + ' cosas') + ' por revisar esta semana';
      const mensaje = l.map((a) => '• ' + a.texto).join('\n');
      if (correos.length) enviados = require('./notificacionesApp').encolarLote(db, correos.map((e) => ({ destinatario: e, tipo: 'FIN_SEMANA', titulo, mensaje, modulo_id: 'finanzas', texto_accion: 'Abrir Finanzas', vidaHoras: 24 * 7 }))).encolado || 0;
    }
    d.prepare('INSERT INTO FIN_AJUSTES (clave, datos, actualizado_en, actualizado_por) VALUES (?,?,?,?) ON CONFLICT(clave) DO NOTHING')
      .run(clave, I.cif_({ avisos: l.map((a) => ({ id: a.id, n: a.n })), enviados }), Base.ahora_(), 'sistema');
    return { hecho: true, avisos: l.length, enviados };
  } catch (e) { return { hecho: false, motivo: 'error', error: String(e && e.message || e) }; }
}

module.exports = { avisos_, negocio_, gastosFuera_, programado, lunes_, robotDesconectado_ };
