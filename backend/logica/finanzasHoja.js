'use strict';

/**
 * finanzasHoja.js — La planilla del banco (Finanzas v4, 22-10-2026).
 *
 * Una sola hoja por cuenta y mes que se llena como el Excel BANCOS (fecha, nombre, OBS, plan de
 * cuenta, monto ±, grupo y N° de factura) y de la que salen solos los reportes que el equipo usa:
 * el resumen de arriba (ABONO, ABONO RENTA, SALDO, PENDIENTE…), el FLUJO por plan de cuenta como
 * en SIGECO, el saldo de fondos por cliente y la cobranza.
 *
 * Reglas (las de la planilla):
 *   - Fila con GRUPO (la letra reemplaza la fórmula de UNITARIO): cuenta solo dentro de su grupo. Lo
 *     que sobra del grupo es honorario (ABONO / ABONO RENTA), queda a favor del cliente (SALDO) o
 *     sigue abierto (PENDIENTE), según lo que se elija para ese grupo.
 *   - Sin grupo: OBS ABONO entra = honorario; ABONO sale = gasto (con su plan de cuenta);
 *     ABONO RENTA = honorario de renta; IVA / IMPOSICIONES / SALDO / PENDIENTE = dinero del cliente.
 *   - TOTAL = suma de todo = neto del banco del mes (control).
 * Cada fila es un movimiento de FIN_MOVIMIENTOS con su anotación (`datos.planilla`); lo que trae la
 * cartola sin anotar aparece en la hoja para completarlo. Anotar, corregir, unir con la cartola y
 * borrar usan finanzasRegistro.
 */

const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const F = require('./finanzasBancos');
const P = require('./finanzasPagadores');
const Lb = require('./finanzasLibro');
const R = require('./finanzasRegistro');
const { errorValidacion } = require('./errores');

const I = F.interno;
const txt_ = (v) => String(v == null ? '' : v).trim();
const N = (s) => I.normalizar_(s);
const PER_ = /^\d{4}-\d{2}$/;
const DECISIONES = ['PENDIENTE', 'ABONO', 'ABONO RENTA', 'SALDO'];

function asegurar_() { I.db_().exec('CREATE TABLE IF NOT EXISTS FIN_AJUSTES (clave TEXT PRIMARY KEY, datos TEXT NOT NULL, actualizado_en TEXT, actualizado_por TEXT)'); }
function hoyMes_() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()).slice(0, 7); }
function mesMas_(p, n) { const [a, m] = p.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); }
/**
 * Los meses que se pueden elegir en la planilla y en «El mes» (09-12-2026). Antes eran solo los meses con movimientos
 * más el actual: un mes sin cartola (noviembre de 2026) desaparecía apenas empezaba el siguiente y parecía borrado.
 * Ahora: todos los meses desde el último con datos hasta el actual (y los pedidos), y los huecos de hasta 2 meses entre
 * meses con datos. Un hueco largo de antes (p. ej. una cartola vieja suelta) no llena la barra de meses vacíos.
 */
function mesesVisibles_(conDatos, extras) {
  const set = new Set(conDatos.filter((p) => PER_.test(p)));
  const datos = [...set].sort();
  for (let i = 1; i < datos.length; i++) {
    let p = mesMas_(datos[i - 1], 1), n = 0;
    const faltan = [];
    while (p < datos[i] && n < 3) { faltan.push(p); p = mesMas_(p, 1); n++; }
    if (p === datos[i] && faltan.length <= 2) faltan.forEach((x) => set.add(x));
  }
  const tope = [...(extras || [])].filter((p) => PER_.test(p)).sort().pop();
  let p = datos.length ? mesMas_(datos[datos.length - 1], 1) : tope;
  for (let n = 0; p && tope && p <= tope && n < 36; n++) { set.add(p); p = mesMas_(p, 1); }
  (extras || []).forEach((x) => { if (PER_.test(x)) set.add(x); });
  return [...set].sort();
}
function letras_(n) { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function piezas_(c) { return c && c.partes ? c.partes : c ? [c] : []; }
/**
 * Las partes de una fila repartida (28-12-2026): un solo cargo puede ser parte gasto y parte préstamo a otra empresa. Para
 * el resultado, el FLUJO y el saldo por cliente cada parte cuenta por lo que es; antes toda la fila seguía a la primera.
 * Una fila en grupo no se separa (el grupo es de un solo cliente). La planilla sigue mostrando una sola fila.
 */
function desglose_(f) {
  if (!f.division || f.grupo) return [f];
  return f.division.map((p) => {
    const q = Object.assign({}, f, { monto: (f.monto < 0 ? -1 : 1) * p.monto, tipo_mov: p.tipo || '', empresa_mov: p.empresa ? String(p.empresa) : '', plan: p.cuenta || '',
      obs: f.deducida ? (deducir_(p) || {}).obs || '' : f.obs, cliente_id: p.cliente_id || '', cliente: p.cliente || '', parte: true });
    q.que = que_(q);
    return q;
  });
}
function cerrado_(periodo) { try { return require('./finanzasCierre').mesCerrado_(periodo); } catch (e) { return false; } }

/** Lo que se ve en la hoja de un movimiento confirmado que nadie anotó (clasificado a mano antes): sus columnas, deducidas. */
function deducir_(c) {
  if (!c || !c.tipo) return null;
  if (c.tipo === 'INGRESO') return { nombre: N(c.cliente || ''), obs: c.cuenta === 'Servicio Renta' ? 'ABONO RENTA' : 'ABONO', plan: c.cuenta || '' };
  if (c.tipo === 'EGRESO') return { nombre: N(c.cuenta || ''), obs: 'ABONO', plan: c.cuenta || '' };
  if (c.tipo === 'FONDO_RECIBIDO' || c.tipo === 'FONDO_PAGADO') return { nombre: N(c.cliente || ''), obs: c.cuenta === 'IVA' ? 'IVA' : c.cuenta === 'Imposiciones' ? 'IMPOSICIONES' : 'PENDIENTE', plan: c.cuenta || '' };
  if (c.tipo === 'TRASPASO' || c.tipo === 'PRESTAMO') return { nombre: N(c.empresa || ''), obs: '', plan: c.tipo === 'TRASPASO' ? 'Traspaso' : 'Préstamo' };
  return null;
}

/** Qué es una fila para los totales (sin mirar su grupo). */
function que_(f) {
  if (f.banco === 'falta') return { k: 'falta', t: 'Falta anotar' };
  // La OBS anotada manda (como en el Excel): una fila con empresa del grupo y OBS ABONO suma en ABONO.
  // v5.7: «Traspaso a cuenta empresa», «Préstamo recibido» o «Devolución de préstamo» tampoco son ingreso ni gasto.
  // v5.9: «Aporte de socio» (plata que pone gerencia y no se devuelve) tampoco es ingreso.
  if (/(^|\s)(TRASPASO|PRESTAMO|APORTE)/.test(N(f.plan)) || (!f.obs && (f.tipo_mov === 'TRASPASO' || f.tipo_mov === 'PRESTAMO'))) return { k: 'tra', t: /APORTE/.test(N(f.plan)) ? 'Aporte' : /PRESTAMO/.test(N(f.plan)) || f.tipo_mov === 'PRESTAMO' ? 'Préstamo' : 'Traspaso' };
  if (!f.obs) return { k: 'rev', t: 'Falta OBS' };
  // Como en el Excel, la OBS manda: una fila con OBS cuenta aunque le falte el nombre o el plan (se avisa).
  if (f.obs === 'ABONO' || f.obs === 'ABONO RENTA') {
    if (f.monto > 0) return { k: 'ing', t: (f.obs === 'ABONO RENTA' ? 'Honorario renta' : 'Honorario') + (f.nombre ? '' : ' · sin nombre') };
    return { k: 'gas', t: f.plan ? 'Gasto' : 'Gasto · sin plan' };
  }
  return { k: 'fon', t: 'Fondos cliente' + (f.nombre ? '' : ' · sin nombre') };
}

/**
 * Las empresas del grupo vistas como «clientes» (B3, 15-12-2026): las fichas con código GRUPO y los nombres de las
 * empresas del catálogo. Su plata es entre empresas (cuenta corriente), no de clientes: no entra en la cobranza, la
 * concentración ni los fondos de clientes.
 */
function internos_(db) {
  const ids = new Set(), nombres = new Set();
  try {
    const { leerFilas_ } = require('../db/sqliteRepo');
    const { COLUMNAS } = require('../db/schema');
    leerFilas_(db, 'CAT_CLIENTES', COLUMNAS.CAT_CLIENTES).forEach((c) => {
      if (String(c.codigo_cliente || '').trim().toUpperCase() !== 'GRUPO') return;
      ids.add(String(c.cliente_id)); nombres.add(N(c.razon_social));
    });
  } catch (e) { /* sin maestro */ }
  try { require('./finanzasCatalogos').lista_('EMPRESA', { todos: true }).forEach((e) => [e.id, e.nombre].concat(e.alias || []).forEach((x) => nombres.add(N(x)))); } catch (e) { /* sin catálogo */ }
  nombres.delete('');
  const es = (x) => !!x && (ids.has(String(x.cliente_id || '')) || !!x.empresa_alias || nombres.has(N(x.cliente || '')) || nombres.has(N(x.nombre || '')));
  return { ids, nombres, es };
}
function contexto_(db) { return { alias: P.aliasMapa_(), clientes: I.clientes_(db), cuentas: I.cuentasMapa_() }; }
function cuentaElegida_(ctx, ref) {
  const l = [...ctx.cuentas.values()].sort((a, b) => (a.empresa + a.banco).localeCompare(b.empresa + b.banco));
  return ctx.cuentas.get(txt_(ref)) || l[0] || null;
}

/**
 * Fecha con la que un movimiento va en la planilla: la de la transacción, no la contable del banco. El BCI contabiliza al
 * día hábil siguiente (lo del 30 de junio sale en la cartola el 1 de julio) y la planilla BANCOS va por la fecha en que
 * pasó. Manda, en orden: el mes elegido a mano en la hoja, la fecha anotada en la planilla, la del registro antes de
 * unirse con la cartola y la fecha de transacción de «Mis Movimientos»; si no hay ninguna, la del banco.
 */
function fechaHoja_(r, m) {
  const p = m.planilla || {};
  const f = p.fecha || (m.unida && m.unida.fecha_anotada) || (m.detalle && m.detalle.fecha_tx) || r.fecha;
  return { fecha: m.mes_hoja && m.mes_hoja !== String(f).slice(0, 7) ? (m.mes_hoja < String(f).slice(0, 7) ? ultimoDia_(m.mes_hoja) : m.mes_hoja + '-01') : f, movida: !!m.mes_hoja };
}
function ultimoDia_(p) { const [a, mm] = p.split('-').map(Number); return new Date(Date.UTC(a, mm, 0)).toISOString().slice(0, 10); }
function ventana_(periodo) { return [Base.sumarDias_(periodo + '-01', -20), Base.sumarDias_(ultimoDia_(periodo), 20)]; }

/** La hoja de una cuenta en un mes: filas, grupos, totales y cuadre con la cartola. */
function construir_(db, cuenta, periodo, ctx) {
  asegurar_();
  const d = I.db_();
  const filas = [];
  const [desde, hasta] = ventana_(periodo);
  const todos = d.prepare('SELECT * FROM FIN_MOVIMIENTOS WHERE cuenta_ref = ? AND (periodo = ? OR fecha BETWEEN ? AND ?) ORDER BY fecha, orden').all(cuenta.id, periodo, desde, hasta)
    .map((r) => { const m = I.des_(r.datos); return { r, m, h: fechaHoja_(r, m) }; });
  // Lo que la cartola de este mes trae (para el cuadre con el banco), aunque alguna fila se vea en otro mes.
  const delBanco = todos.filter((x) => x.r.periodo === periodo && !x.m.sin_cartola);
  const movs = todos.filter((x) => x.h.fecha.slice(0, 7) === periodo)
    .sort((a, b) => a.h.fecha.localeCompare(b.h.fecha) || a.r.fecha.localeCompare(b.r.fecha) || (a.r.orden || 0) - (b.r.orden || 0));
  movs.forEach((x) => {
    const r = x.r, m = x.m;
    const c = r.estado === 'CONFIRMADO' ? m.clasif : null;
    const p0 = piezas_(c)[0] || null;
    const p = m.planilla || null;
    const ded = !p ? deducir_(p0) : null;
    const f = {
      id: r.id, version: r.version || 0, fecha: x.h.fecha, fecha_banco: x.h.fecha !== r.fecha && !m.sin_cartola ? r.fecha : '', movida: x.h.movida, monto: (m.abono || 0) - (m.cargo || 0),
      nombre: p ? (p.alias || '') : ded ? ded.nombre : '', obs: p ? (p.obs || '') : ded ? ded.obs : '', plan: p ? (p.plan || '') : ded ? ded.plan : '',
      fact: p ? (p.fact || '') : '', nota: p ? (p.nota || '') : '', grupo: p ? (p.grupo_letra || '') : '',
      glosa: m.sin_cartola ? (p && p.glosa) || '' : m.glosa || '', quien_banco: (m.detalle && m.detalle.pagador) || '',
      banco: m.sin_cartola ? 'esperando' : (p || r.estado === 'CONFIRMADO') ? 'ok' : 'falta', anotada: !!p, deducida: !!ded,
      tipo_mov: p0 ? p0.tipo : '', empresa_mov: p0 && p0.empresa ? String(p0.empresa) : '', en_gestion: piezas_(c).some((x) => x.gestion_id), partes: piezas_(c).length,
      cliente_id: p0 && p0.cliente_id ? p0.cliente_id : '', cliente: p0 && p0.cliente ? p0.cliente : '',
      doc_banco: m.doc_banco || null, saldo_banco: m.saldo, verificado: !m.sin_cartola, _grupo_viejo: p && p.grupo && !p.sin_grupo ? p.grupo : null, _fila: p && !p.registro && !p.sin_grupo ? p.fila : null, _fuera: p && p.sin_grupo ? p.fila : null,
      // Fila que vino del Excel BANCOS: su UNITARIO (lo que la planilla sumaba en el resumen de arriba).
      con_fecha_tx: !!((m.detalle && m.detalle.fecha_tx) || (p && p.fecha) || m.unida),
      de_excel: !!(p && !p.registro && !p.sin_grupo && p.fila && p.fila < 100000), unitario: p && typeof p.unitario === 'number' && isFinite(p.unitario) ? p.unitario : null
    };
    if (!f.cliente_id && f.nombre) {
      const q = Lb.interno.resolverAlias_(f.nombre, f.glosa, ctx);
      if (q && q.clase === 'cliente') { f.cliente_id = q.cliente_id; f.cliente = q.cliente; }
      else if (q && q.clase === 'empresa') f.empresa_alias = String(q.empresa || '');
    }
    if (piezas_(c).length > 1) f.division = piezas_(c).map((q) => ({ tipo: q.tipo, cuenta: q.cuenta || '', empresa: q.empresa || '', cliente_id: q.cliente_id || '', cliente: q.cliente || '', monto: Math.abs(Number(q.monto) || 0) }));
    filas.push(f);
  });
  // Grupos que vienen del Excel BANCOS (la fórmula de UNITARIO): se les da una letra que no esté usada.
  const usadas = new Set(filas.map((f) => f.grupo).filter(Boolean));
  const viejos = [...new Set(filas.filter((f) => !f.grupo && f._grupo_viejo).map((f) => f._grupo_viejo.cierre))].sort((a, b) => a - b);
  const letraDe = new Map(); let k = 0;
  // Reparación (v5.4): una fila del Excel corregida en la hoja antes de esta versión perdió su grupo pero guardó su letra.
  // Vuelve a su grupo por su N° de fila del Excel (los demás miembros la nombran), así el grupo no queda partido.
  const deFila = new Map();
  // (Al corregirla también se le cambió el archivo a «Registro en SIGSO»: por eso se busca solo por el N° de fila.)
  filas.forEach((f) => { if (f._grupo_viejo && Array.isArray(f._grupo_viejo.miembros)) f._grupo_viejo.miembros.forEach((n) => { if (!deFila.has(n)) deFila.set(n, f._grupo_viejo); }); });
  filas.forEach((f) => { if (!f._grupo_viejo && f.grupo && f._fila != null && deFila.has(f._fila)) f._grupo_viejo = deFila.get(f._fila); });
  // Si una fila del grupo ya se editó en la hoja, su letra vale para todo el grupo.
  filas.forEach((f) => { if (f.grupo && f._grupo_viejo && !letraDe.has(f._grupo_viejo.cierre)) letraDe.set(f._grupo_viejo.cierre, f.grupo); });
  viejos.forEach((cierre) => { if (letraDe.has(cierre)) return; let l; do { l = letras_(k++); } while (usadas.has(l)); letraDe.set(cierre, l); usadas.add(l); });
  // Lo que se sacó a mano del grupo (28-12-2026) no cuenta como «falta una fila».
  const fuera = new Set(filas.filter((f) => f._fuera != null).map((f) => f._fuera));
  const obsCierre = new Map(), excelDe = new Map();
  filas.forEach((f) => {
    if (f._grupo_viejo) {
      const l = f.grupo || letraDe.get(f._grupo_viejo.cierre);
      // Lo que el Excel dice que sobró (su fórmula de UNITARIO) y si el grupo tenía filas de otro mes.
      // También cuenta como de otro mes si alguna fila del grupo no está en el banco de este mes (el banco la puso otro día).
      const presentes = filas.filter((y) => y._grupo_viejo && y._grupo_viejo.cierre === f._grupo_viejo.cierre).length;
      const faltan = Array.isArray(f._grupo_viejo.miembros) && presentes < f._grupo_viejo.miembros.filter((n) => !fuera.has(n)).length;
      if (!excelDe.has(l)) excelDe.set(l, { remanente: f._grupo_viejo.remanente, incompleto: !!f._grupo_viejo.incompleto || faltan });
    }
    if (!f.grupo && f._grupo_viejo) { f.grupo = letraDe.get(f._grupo_viejo.cierre); f.grupo_excel = true; obsCierre.set(f.grupo, f._grupo_viejo.obs || ''); }
    delete f._grupo_viejo; delete f._fila; delete f._fuera;
    f.que = que_(f);
  });
  // Decisiones de los grupos (lo que pasa con lo que sobra).
  const dec = {};
  d.prepare('SELECT clave, datos FROM FIN_AJUSTES WHERE clave LIKE ?').all('hoja-grupo|' + cuenta.id + '|' + periodo + '|%').forEach((x) => { dec[x.clave.split('|')[3]] = I.des_(x.datos).decision; });
  const gmap = new Map();
  filas.forEach((f) => {
    if (!f.grupo) return;
    const g = gmap.get(f.grupo) || { letra: f.grupo, filas: 0, entra: 0, sale: 0, suma: 0, clientes: {}, ids: [] };
    g.filas++; g.suma += f.monto; if (f.monto > 0) g.entra += f.monto; else g.sale -= f.monto; g.ids.push(f.id);
    const nom = f.cliente || f.nombre; if (nom) g.clientes[nom] = (g.clientes[nom] || 0) + 1;
    gmap.set(f.grupo, g);
  });
  const grupos = [...gmap.values()].sort((a, b) => a.letra.localeCompare(b.letra)).map((g) => {
    const o = obsCierre.get(g.letra);
    const porDefecto = o === 'ABONO' || o === 'ABONO RENTA' || o === 'SALDO' ? o : 'PENDIENTE';
    const cliente = Object.keys(g.clientes).sort((a, b) => g.clientes[b] - g.clientes[a])[0] || '';
    const fila = filas.find((f) => f.grupo === g.letra && (f.cliente || f.nombre) === cliente) || {};
    const ex = excelDe.get(g.letra) || null;
    return { letra: g.letra, filas: g.filas, entra: g.entra, sale: g.sale, suma: g.suma, cliente, cliente_id: fila.cliente_id || '', decision: dec[g.letra] || porDefecto, excel: !dec[g.letra] && !!o,
      // Grupo del Excel con filas de otro mes (o una fórmula rota): lo que la planilla decía que sobraba, para comparar.
      otro_mes: !!(ex && ex.incompleto), remanente_excel: ex && typeof ex.remanente === 'number' && isFinite(ex.remanente) ? ex.remanente : null };
  });
  // Totales como el resumen de arriba del Excel: ABONO y ABONO RENTA son netos (lo que entra menos los gastos con esa
  // OBS, como el SUMIF de la planilla); HONORARIOS y GASTOS muestran de qué está hecho ese neto.
  const t = { ABONO: 0, 'ABONO RENTA': 0, HONORARIOS: 0, GASTOS: 0, FONDOS: 0, SALDO: 0, PENDIENTE: 0, OTRO_MES: 0, TRASPASOS: 0, SIN_COMPLETAR: 0, TOTAL: 0 };
  filas.forEach((f) => {
    t.TOTAL += f.monto;
    if (f.grupo) return;
    const q = f.que.k;
    if (q === 'ing' || q === 'gas') { t[f.obs] += f.monto; if (q === 'ing') t.HONORARIOS += f.monto; else t.GASTOS += f.monto; }
    else if (q === 'fon') {
      // SALDO y PENDIENTE sin grupo van a su línea, como en el Excel; IVA e IMPOSICIONES quedan como fondos del cliente.
      // Una fila del Excel cuenta por su UNITARIO: sin UNITARIO es parte de un grupo que cierra en otro mes.
      const k = f.obs === 'SALDO' || f.obs === 'PENDIENTE' ? f.obs : 'FONDOS';
      const v = f.de_excel ? (f.unitario === null ? 0 : f.unitario) : f.monto;
      t[k] += v; t.OTRO_MES += f.monto - v;
    } else if (q === 'tra') t.TRASPASOS += f.monto; else t.SIN_COMPLETAR += f.monto;
  });
  grupos.forEach((g) => {
    // Un grupo del Excel con filas de otro mes: vale lo que la planilla dice que sobró; lo demás son filas de un grupo
    // que empezó (o termina) en otro mes, y va aparte para que el TOTAL siga cuadrando con el banco.
    const v = valorGrupo_(g);
    t.OTRO_MES += g.suma - v;
    // Como el SUMIF del Excel: lo que sobra (o falta) de un grupo cerrado con ABONO suma en ABONO, aunque sea negativo.
    if (g.decision === 'ABONO' || g.decision === 'ABONO RENTA') { t[g.decision] += v; t.HONORARIOS += v; }
    else if (g.decision === 'SALDO') t.SALDO += v;
    else t.PENDIENTE += v;
  });
  // Saldo acumulado del mes (la columna SALDO del Excel) y cuadre con la cartola.
  let acc = 0; filas.forEach((f) => { acc += f.monto; f.saldo = acc; });
  const cartola = cuadreBanco_(delBanco, periodo);
  // 28-12-2026: lo de la planilla hasta este mes que el banco registró después del cierre (lo del 30 sale el 1), menos lo
  // que el banco ya trae y la planilla pone en un mes siguiente. Sin esto, el saldo al cierre no se puede comparar con
  // los fondos de clientes, que van por la fecha de la planilla.
  if (cartola) {
    const fin = ultimoDia_(periodo);
    cartola.por_registrar = todos.filter((x) => !x.m.sin_cartola).reduce((s, x) => {
      const enHoja = x.h.fecha.slice(0, 7) <= periodo, enBanco = x.r.fecha <= fin;
      return enHoja === enBanco ? s : s + (enHoja ? 1 : -1) * ((x.m.abono || 0) - (x.m.cargo || 0));
    }, 0);
  }
  const estado = { ok: 0, esperando: 0, falta: 0, por_completar: 0 };
  filas.forEach((f) => { if (f.banco === 'ok') estado.ok++; else if (f.banco === 'esperando') estado.esperando++; else estado.falta++; if (f.que.k === 'rev') estado.por_completar++; });
  filas.forEach((f) => { delete f.saldo_banco; });
  return { filas, grupos, totales: t, cartola, estado };
}

/**
 * Cuadre con la cartola del mes (por fecha contable, como la trae el banco): saldo inicial, movimientos y saldo final,
 * y la cadena de saldos fila a fila. Si un saldo no sigue del anterior, hay movimientos repetidos o faltantes.
 * También cuenta lo del banco de este mes que se ve en otro mes de la planilla (y lo de otros meses que se ve en este).
 */
function cuadreBanco_(delBanco, periodo) {
  const conSaldo = delBanco.filter((x) => x.m.saldo !== null && x.m.saldo !== undefined && x.m.saldo !== '');
  if (!conSaldo.length) return null;
  const monto = (x) => (x.m.abono || 0) - (x.m.cargo || 0);
  const ini = conSaldo[0].m.saldo - monto(conSaldo[0]), fin = conSaldo[conSaldo.length - 1].m.saldo;
  const movimientos = delBanco.reduce((s, x) => s + monto(x), 0);
  let previo = ini; const cortes = [];
  conSaldo.forEach((x) => { if (previo + monto(x) !== x.m.saldo) cortes.push({ id: x.r.id, fecha: x.r.fecha, monto: monto(x) }); previo = x.m.saldo; });
  // Movimientos con la misma fecha, monto y glosa más de una vez: candidatos a repetidos (se avisan, no se borran).
  const vistos = new Map();
  delBanco.forEach((x) => { const k = [x.r.fecha, monto(x), N(x.m.glosa || '')].join('|'); vistos.set(k, (vistos.get(k) || 0) + 1); });
  const repetidos = [...vistos.entries()].filter((e) => e[1] > 1).map((e) => { const [fecha, mto, glosa] = e[0].split('|'); return { fecha, monto: Number(mto), glosa, veces: e[1] }; });
  const fuera = delBanco.filter((x) => x.h.fecha.slice(0, 7) !== periodo);
  return { saldo_inicial: ini, saldo_final: fin, movimientos, filas: delBanco.length, cuadra: ini + movimientos === fin, cortes: cortes.slice(0, 20), n_cortes: cortes.length,
    repetidos: repetidos.slice(0, 20), en_otro_mes: { filas: fuera.length, monto: fuera.reduce((s, x) => s + monto(x), 0) } };
}

/** Lo que sobra de un grupo: la suma de sus filas, o lo que dice el Excel si el grupo tiene filas de otro mes. */
function valorGrupo_(g) { return g.otro_mes ? (g.remanente_excel !== null ? g.remanente_excel : 0) : g.suma; }

/** Plan de cuenta para el FLUJO de una fila (o de lo que sobró de un grupo). */
/**
 * Qué es una fila para el resultado y el FLUJO (B1, 15-12-2026): manda la CLASIFICACIÓN del movimiento sobre la OBS.
 * Un préstamo o traspaso anotado con OBS ABONO no es honorario ni gasto; un pago por cuenta de un cliente tampoco; y lo
 * que la planilla marcó como fondo pero se clasificó como gasto o ingreso propio sí lo es. La hoja (el resumen de
 * arriba, como el Excel) no cambia: «sp» dice qué era según la planilla, para comparar.
 */
function operativo_(f, ap) {
  const k = f.que.k, t = f.tipo_mov;
  if ((k === 'ing' || k === 'gas') && (t === 'PRESTAMO' || t === 'TRASPASO')) return { k: 'tra', sp: k, t: t === 'PRESTAMO' ? 'Préstamo' : 'Traspaso' };
  if ((k === 'ing' || k === 'gas') && /^FONDO_/.test(t)) return { k: 'fon', sp: k };
  if (k === 'fon' && t === 'EGRESO' && f.monto < 0) return { k: 'gas', sp: k, pl: gastoDe_(f, ap) };
  if (k === 'fon' && t === 'INGRESO' && f.monto > 0) return { k: 'ing', sp: k, pl: Lb.interno.cuentaIngreso_({ plan: f.plan, obs: 'ABONO' }) };
  return { k, pl: planFlujo_(f, ap) };
}
function planFlujo_(f, ap) {
  if (f.que.k === 'ing') return Lb.interno.cuentaIngreso_({ plan: f.plan, obs: f.obs });
  if (f.que.k === 'gas') return gastoDe_(f, ap);
  return '';
}
/**
 * B7 (15-12-2026): la cuenta de un gasto. Primero el plan anotado; sin plan, el nombre («IMPOSICIONES», «IVA VB»); y si aun
 * así cae en «Otros Egresos», cómo se anotó antes ese mismo nombre por el mismo monto (±5 %): el sueldo de una persona que
 * desde octubre se dejó de anotar con plan sigue siendo sueldo. Un plan escrito que no es cuenta («CUOTA») se respeta.
 */
function gastoDe_(f, ap) {
  const c = Lb.cuentaGasto_({ plan: f.plan, nombre: f.nombre });
  if (c !== 'Otros Egresos' || N(f.plan)) return c;
  return porHistorial_(ap, f.nombre, f.monto) || c;
}
/** Cómo se anotó cada nombre en los gastos con plan (todas las cuentas y meses): nombre → [{ monto, cuenta }]. */
function aprendidoGastos_() {
  const mapa = new Map();
  try {
    I.db_().prepare('SELECT datos FROM FIN_MOVIMIENTOS').all().forEach((r) => {
      const m = I.des_(r.datos), p = m.planilla;
      if (!p || !p.alias || !p.plan || !(m.cargo > 0)) return;
      const c = Lb.cuentaGasto_({ plan: p.plan });
      if (c === 'Otros Egresos') return;
      const k = N(p.alias);
      if (!mapa.has(k)) mapa.set(k, []);
      mapa.get(k).push({ monto: m.cargo, cuenta: c });
    });
  } catch (e) { /* sin movimientos */ }
  return mapa;
}
function porHistorial_(ap, nombre, monto) {
  const l = ap && nombre ? ap.get(N(nombre)) : null;
  if (!l) return '';
  const a = Math.abs(monto);
  let mejor = null;
  l.forEach((x) => { const d = Math.abs(x.monto - a) / x.monto; if (d <= 0.05 && (!mejor || d < mejor.d)) mejor = { d, c: x.cuenta }; });
  return mejor ? mejor.c : '';
}

// ---------------------------------------------------------------- acciones

/** La hoja del mes de una cuenta. data: { periodo, cuenta_ref } */
/**
 * «Completar lo seguro» (10-12-2026): sugerencia para las filas del banco sin anotar que la cartola trae con un nombre
 * («TRANSFER DE <nombre>», «ABONO TERCEROS <RUT> <nombre>») y que no tienen documento del banco.
 * Se mira cómo se anotó ESE MISMO texto del banco antes (en esta cuenta, el último año):
 *   - el nombre, si siempre (≥ 90 %) se anotó igual: seguro con 2 o más veces, por confirmar con 1;
 *   - la OBS y el plan, solo si casi siempre (≥ 85 % de 3 o más) fueron los mismos: un cliente manda a veces IVA, a veces
 *     imposiciones y a veces el honorario, y eso lo decide la persona;
 *   - si el cliente tiene una factura del SII por cobrar por el mismo monto, esa factura y OBS ABONO (paga el honorario).
 * Los textos sin nombre («PAGO CUENTAS VIA INTERNET», «TRASPASO FONDOS OTRO BANCO») no se adivinan: para esos está el
 * historial de pagos de cuentas del BCI. Queda como sug_doc: se acepta igual que las del banco (una o todas las seguras).
 */
const CON_NOMBRE_ = /(?:TRANSFER(?:ENCIA)?\s+(?:RECIBIDA\s+)?DE|ENVIADA\s+A|ABONO\s+TERCEROS\s+[\dK.\-]+)\s+\S/;
function claveGlosa_(g) { return N(g).replace(/\s+/g, ' ').trim(); }
function historialGlosas_(cuenta, periodo, sinIds) {
  const hist = new Map();
  I.db_().prepare('SELECT id, fecha, datos FROM FIN_MOVIMIENTOS WHERE cuenta_ref = ? AND fecha BETWEEN ? AND ?')
    .all(cuenta.id, Base.sumarDias_(periodo + '-01', -400), ultimoDia_(periodo)).forEach((r) => {
      if (sinIds.has(r.id)) return;
      const m = I.des_(r.datos), p = m.planilla;
      if (!p || !p.alias || m.sin_cartola || !m.glosa) return;
      const monto = (m.abono || 0) - (m.cargo || 0);
      const k = claveGlosa_(m.glosa) + '|' + (monto < 0 ? -1 : 1);
      const h = hist.get(k) || { t: 0, nombres: new Map(), obs: new Map() };
      h.t++;
      h.nombres.set(p.alias, (h.nombres.get(p.alias) || 0) + 1);
      if (p.obs) { const o = p.obs + '|' + (p.plan || ''); h.obs.set(o, (h.obs.get(o) || 0) + 1); }
      hist.set(k, h);
    });
  return hist;
}
function mayor_(mapa) { return [...mapa.entries()].sort((a, b) => b[1] - a[1])[0] || null; }
function sugerirPorHistorial_(db, h, cuenta, periodo, ctx) {
  const cand = h.filas.filter((f) => f.banco === 'falta' && !f.nombre && !f.sug_doc && CON_NOMBRE_.test(N(f.glosa)));
  if (!cand.length) return;
  const hist = historialGlosas_(cuenta, periodo, new Set(h.filas.map((f) => f.id)));
  let abiertas = null;
  const facturasDe = (clienteId) => {
    if (!abiertas) { try { abiertas = facturas_(db, null).filter((x) => x.saldo > 0 && x.estado !== 'Incobrable'); } catch (e) { abiertas = []; } }
    return abiertas.filter((x) => x.cliente_id === clienteId);
  };
  const usadas = new Set(); h.filas.forEach((f) => folios_(f.fact).forEach((fo) => usadas.add(fo)));
  cand.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach((f) => {
    const x = hist.get(claveGlosa_(f.glosa) + '|' + (f.monto < 0 ? -1 : 1));
    if (!x) return;
    const [nombre, vecesN] = mayor_(x.nombres);
    if (vecesN / x.t < 0.9) return;
    const s = { nombre, obs: '', plan: '', certeza: x.t >= 2 ? 'alta' : 'media', fuente: 'Lo anotado antes',
      motivo: 'El banco dice «' + txt_(f.glosa) + '»: ' + (x.t === 1 ? 'la única vez anterior' : 'las ' + x.t + ' veces anteriores') + ' se anotó como ' + nombre };
    const o = mayor_(x.obs);
    if (o && x.t >= 3 && o[1] / x.t >= 0.85) { const [obs, plan] = o[0].split('|'); s.obs = obs; s.plan = plan; s.motivo += ', con OBS ' + obs + (plan ? ' y plan ' + plan : ''); }
    else s.motivo += '. La OBS ha variado (o hay pocas veces): elígela tú';
    if (f.monto > 0) {
      const q = Lb.interno.resolverAlias_(nombre, f.glosa, ctx);
      if (q && q.clase === 'cliente' && q.cliente_id) {
        s.cliente_id = q.cliente_id;
        const fa = facturasDe(q.cliente_id).filter((z) => z.saldo === f.monto && !usadas.has(N(z.folio))).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
        if (fa.length) {
          usadas.add(N(fa[0].folio));
          s.fact = String(fa[0].folio); s.obs = 'ABONO'; s.plan = '';
          s.motivo += '. Paga la factura ' + fa[0].folio + ' del SII (' + Base.plata_(fa[0].saldo) + '), así que va como ABONO';
        }
      }
    }
    f.sug_doc = s;
  });
}

const hoja = B.conBoveda('', function (db, data) {
  const ctx = contexto_(db);
  const cuenta = cuentaElegida_(ctx, data && data.cuenta_ref);
  const conDatos = I.db_().prepare('SELECT DISTINCT periodo FROM FIN_MOVIMIENTOS ORDER BY periodo').all().map((x) => x.periodo);
  const periodo = PER_.test(txt_(data && data.periodo)) ? data.periodo : (conDatos[conDatos.length - 1] || hoyMes_());
  const meses = mesesVisibles_(conDatos, [hoyMes_(), periodo]);
  const nombres = new Map();
  P.aliasMapa_().forEach((a) => { if (a.destino && a.destino.clase !== 'ignorar') nombres.set(N(a.alias), { n: N(a.alias), quien: a.destino.cliente || a.destino.empresa || a.destino.cuenta || '' }); });
  ctx.clientes.forEach((c) => { if (!nombres.has(c.n)) nombres.set(c.n, { n: c.n, quien: c.rut || '' }); });
  // Lo último que se anotó con cada nombre (OBS y plan): la hoja lo propone al escribir el nombre otra vez.
  const memoria = {};
  I.db_().prepare('SELECT fecha, datos FROM FIN_MOVIMIENTOS WHERE fecha >= ? ORDER BY fecha, orden').all(Base.sumarDias_(periodo + '-01', -120)).forEach((r) => {
    const m0 = I.des_(r.datos), p = m0.planilla; if (!p || !p.alias || !p.obs) return;
    const monto = (m0.abono || 0) - (m0.cargo || 0);
    const k = N(p.alias), x = memoria[k] || { veces: 0 };
    // plan_gasto: el último plan con que se anotó un GASTO de ese nombre (para sugerirlo; el plan de sus fondos no sirve).
    const gasto = monto < 0 && /^ABONO/.test(p.obs) && p.plan;
    memoria[k] = { obs: p.obs, plan: p.plan || x.plan || '', plan_gasto: gasto ? p.plan : x.plan_gasto || '', signo: monto < 0 ? -1 : 1, veces: x.veces + 1, fecha: r.fecha };
  });
  const listas = { memoria, obs: R.OBS, planes_ingreso: F.cuentasDe_('INGRESO'), planes_egreso: F.cuentasDe_('EGRESO'), planes_fondos: F.cuentasDe_('FONDO_RECIBIDO'), nombres: [...nombres.values()].sort((a, b) => a.n.localeCompare(b.n, 'es')), decisiones: DECISIONES };
  const cuentas = [...ctx.cuentas.values()].map((c) => ({ id: c.id, nombre: c.banco + ' ···' + c.ultimos4, empresa: c.empresa }));
  if (!cuenta) return { periodo, meses, cuentas, cuenta_ref: '', filas: [], grupos: [], totales: null, cartola: null, estado: { ok: 0, esperando: 0, falta: 0, por_completar: 0 }, listas, cerrado: false };
  const h = construir_(db, cuenta, periodo, ctx);
  try { sugerirFacturas_(db, h, cuenta); } catch (e) { /* sin facturas: sin sugerencias */ }
  try { require('./finanzasDocBanco').sugerir_(db, h.filas, listas, cuenta.empresa); } catch (e) { /* sin documentos del banco */ }
  try { sugerirPorHistorial_(db, h, cuenta, periodo, ctx); } catch (e) { /* sin historial: sin sugerencias */ }
  let cuentaPaso = null;
  try { cuentaPaso = require('./finanzasCuentaPaso').control_(db, cuenta, periodo, ctx); } catch (e) { cuentaPaso = null; }
  h.cuenta_paso = cuentaPaso;
  let revision = null;
  try { revision = require('./finanzasCierre').estadoMes_(periodo); } catch (e) { revision = null; }
  return Object.assign({ periodo, meses, meses_con_datos: conDatos, cuentas, cuenta_ref: cuenta.id, empresa: cuenta.empresa, listas, cerrado: cerrado_(periodo), revision }, h);
});

/**
 * Guarda lo escrito en una fila (una celda o varias). Sin id = fila nueva (necesita fecha y monto).
 * data: { cuenta_ref, id, expected_version, campos: { fecha, nombre, obs, plan, monto, grupo, fact, glosa, nota } }
 */
const guardar = Base.conCapacidad('REGISTRAR', '', function (db, data, contexto) {
  const c = (data && data.campos) || {};
  const ctx = contexto_(db);
  const id = txt_(data && data.id);
  const nueva = (base) => ({ fecha: c.fecha !== undefined ? c.fecha : base.fecha, monto: c.monto !== undefined ? c.monto : base.monto, alias: c.nombre !== undefined ? c.nombre : base.nombre,
    obs: c.obs !== undefined ? c.obs : base.obs, plan: c.plan !== undefined ? c.plan : base.plan, grupo: c.grupo !== undefined ? c.grupo : base.grupo, fact: c.fact !== undefined ? c.fact : base.fact,
    glosa: c.glosa !== undefined ? c.glosa : base.glosa, nota: c.nota !== undefined ? c.nota : base.nota });
  if (!id) {
    const cuenta = cuentaElegida_(ctx, data && data.cuenta_ref);
    if (!cuenta) return errorValidacion('cuenta_ref', 'Primero sube una cartola para crear la cuenta del banco.');
    const r = R.registrar(db, Object.assign({}, data, { cuenta_ref: cuenta.id, filas: [nueva({ fecha: '', monto: '', nombre: '', obs: '', plan: '', grupo: '', fact: '', glosa: '', nota: '' })] }), contexto);
    if (r._validationError || r._forbidden) return r;
    const v0 = I.db_().prepare('SELECT version FROM FIN_MOVIMIENTOS WHERE id = ?').get(r.filas[0].id);
    return { id: r.filas[0].id, nueva: true, en_banco: r.filas[0].en_banco, version: v0 ? v0.version || 0 : 0 };
  }
  const d = I.db_();
  const row = d.prepare('SELECT * FROM FIN_MOVIMIENTOS WHERE id = ?').get(id);
  if (!row) return errorValidacion('id', 'Esa fila ya no existe: recarga la hoja.');
  if (data.expected_version !== undefined && Number(data.expected_version) !== Number(row.version || 0)) return Base.errConflicto('Otra persona cambió esta fila mientras la editabas (' + (row.actualizado_por || '') + '). Se recargó la hoja.');
  const m = I.des_(row.datos);
  const cuenta = ctx.cuentas.get(row.cuenta_ref);
  // 15-12-2026: un pago de fin de mes que el banco contabiliza al día hábil siguiente se ve en la hoja de su mes (el de la
  // transacción), no en el de la cartola: se busca primero ahí. Antes «actual» quedaba vacío y guardar fallaba.
  const mesHoja = String(fechaHoja_(row, m).fecha || row.fecha).slice(0, 7);
  const actual = construir_(db, cuenta, mesHoja, ctx).filas.find((f) => f.id === id) || (mesHoja !== row.periodo ? construir_(db, cuenta, row.periodo, ctx).filas.find((f) => f.id === id) : null);
  if (!actual) return errorValidacion('id', 'No se encontró la fila en la hoja: recárgala.');
  const v = nueva(actual);
  // Todo se valida antes de tocar nada: sacar la fila de su grupo o reabrir su clasificación no se deshace si
  // después la anotación no se puede guardar (mes cerrado, OBS o monto que no sirven).
  if (cerrado_(row.periodo)) return errorValidacion('id', 'El mes ' + row.periodo + ' está cerrado. Reábrelo en «Cierre» para corregir.');
  const prueba = R.leerFila_({ fecha: m.sin_cartola && v.fecha ? v.fecha : row.fecha, monto: m.sin_cartola && v.monto !== '' && v.monto !== undefined ? v.monto : actual.monto,
    alias: v.alias, obs: v.obs, plan: v.plan, grupo: v.grupo, fact: v.fact, glosa: v.glosa, nota: v.nota });
  if (prueba.error) return errorValidacion('fila', prueba.error);
  if (cerrado_(prueba.fecha.slice(0, 7))) return errorValidacion('fecha', 'El mes ' + prueba.fecha.slice(0, 7) + ' está cerrado.');
  // Cambiar qué es una fila que estaba en un grupo de fondos del Excel: sale primero de esa gestión.
  const cambiaQue = N(v.alias) !== N(actual.nombre) || v.obs !== actual.obs || N(v.plan) !== N(actual.plan) || (c.monto !== undefined && Number(F.monto_(String(c.monto))) !== actual.monto) || (c.grupo !== undefined && N(c.grupo) !== N(actual.grupo));
  if (cambiaQue && actual.en_gestion) {
    const s = Lb.sacarDeGrupo(db, Object.assign({}, data, { ids: [id] }), contexto);
    if (s._validationError || s._forbidden) return s;
  }
  const versionAhora = () => d.prepare('SELECT version FROM FIN_MOVIMIENTOS WHERE id = ?').get(id).version || 0;
  if (m.planilla) {
    // El grupo del Excel pasa a ser la letra que se ve en la hoja (así no se pierde al editar).
    const r = R.editar(db, Object.assign({}, data, { id, expected_version: versionAhora(), alias: v.alias, obs: v.obs, plan: v.plan, glosa: v.glosa, nota: v.nota, grupo: v.grupo, fact: v.fact, quitar_grupo: c.grupo !== undefined && !txt_(v.grupo),
      fecha: m.sin_cartola ? v.fecha : undefined, monto: m.sin_cartola ? v.monto : undefined }), contexto);
    if (r._validationError || r._forbidden) return r;
    return { id, reclasificada: r.reclasificada, version: versionAhora() };
  }
  // Fila del banco sin anotar (o clasificada a mano antes): se anota; si estaba confirmada y cambia qué es, se vuelve a clasificar.
  if (row.estado === 'CONFIRMADO' && cambiaQue && !(m.clasif && m.clasif.conciliado)) {
    m.clasif = null;
    d.prepare("UPDATE FIN_MOVIMIENTOS SET estado = 'PENDIENTE', datos = ?, version = COALESCE(version, 0) + 1 WHERE id = ?").run(I.cif_(m), id);
  }
  const r = R.registrar(db, Object.assign({}, data, { cuenta_ref: row.cuenta_ref, filas: [Object.assign(nueva(actual), { fecha: row.fecha, monto: actual.monto, mov_id: id })] }), contexto);
  if (r._validationError || r._forbidden) return r;
  return { id, anotada: true, version: versionAhora() };
});

/** Borra una fila (si espera la cartola) o lo anotado (si ya está en el banco). data: { id, expected_version } */
const borrar = Base.conCapacidad('REGISTRAR', '', function (db, data, contexto) {
  const d = I.db_();
  const row = d.prepare('SELECT * FROM FIN_MOVIMIENTOS WHERE id = ?').get(txt_(data && data.id));
  if (!row) return errorValidacion('id', 'Esa fila ya no existe: recarga la hoja.');
  const m = I.des_(row.datos);
  // Lo que impide borrar se revisa antes de sacar la fila de su grupo (eso no se deshace).
  if (!m.planilla) return errorValidacion('id', 'Esta fila viene del banco y no tiene nada anotado.');
  if (data.expected_version !== undefined && Number(data.expected_version) !== Number(row.version || 0)) return Base.errConflicto('Otra persona cambió esta fila mientras la editabas (' + (row.actualizado_por || '') + '). Se recargó la hoja.');
  if (cerrado_(row.periodo)) return errorValidacion('id', 'El mes ' + row.periodo + ' está cerrado.');
  if (m.clasif && m.clasif.conciliado) return errorValidacion('id', 'Está vinculada con operaciones registradas: deshaz el vínculo primero.');
  if (piezas_(m.clasif).some((x) => x.gestion_id)) {
    const s = Lb.sacarDeGrupo(db, Object.assign({}, data, { ids: [row.id] }), contexto);
    if (s._validationError || s._forbidden) return s;
  }
  const v = d.prepare('SELECT version FROM FIN_MOVIMIENTOS WHERE id = ?').get(row.id).version || 0;
  return R.eliminar(db, Object.assign({}, data, { id: row.id, expected_version: v }), contexto);
});

/**
 * Pasa filas del banco a la planilla de otro mes (el mes anterior o el siguiente al de su fecha), sin tocar la cartola:
 * lo del 30 de junio que el BCI contabilizó el 1 de julio se ve en junio, como en la planilla BANCOS.
 * data: { ids: [...], periodo: 'AAAA-MM' (vacío = volver a su mes) }
 */
const moverMes = Base.conCapacidad('REGISTRAR', '', function (db, data, contexto, x) {
  const ids = (Array.isArray(data && data.ids) ? data.ids : []).map(txt_).filter(Boolean).slice(0, 500);
  if (!ids.length) return errorValidacion('ids', 'Elige las filas que se mueven.');
  const destino = txt_(data.periodo);
  if (destino && !PER_.test(destino)) return errorValidacion('periodo', 'Indica el mes (AAAA-MM).');
  const d = I.db_();
  const mesDe = (iso, n) => { const [a, m] = iso.slice(0, 7).split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const cambios = [];
  for (const id of ids) {
    const r = d.prepare('SELECT * FROM FIN_MOVIMIENTOS WHERE id = ?').get(id);
    if (!r) return errorValidacion('ids', 'Una de las filas ya no existe: recarga la hoja.');
    const m = I.des_(r.datos);
    const antes = fechaHoja_(r, m).fecha.slice(0, 7);
    const sinMover = fechaHoja_(r, Object.assign({}, m, { mes_hoja: null })).fecha.slice(0, 7);
    if (destino && [mesDe(sinMover, -1), sinMover, mesDe(sinMover, 1)].indexOf(destino) === -1) return errorValidacion('periodo', 'Una fila del ' + r.fecha.split('-').reverse().join('-') + ' solo puede ir al mes anterior o al siguiente.');
    if (cerrado_(antes) || (destino && cerrado_(destino))) return errorValidacion('periodo', 'El mes ' + (cerrado_(antes) ? antes : destino) + ' está cerrado.');
    cambios.push({ r, m, valor: destino && destino !== sinMover ? destino : null });
  }
  d.exec('BEGIN');
  try {
    cambios.forEach((c) => {
      if (c.valor) c.m.mes_hoja = c.valor; else delete c.m.mes_hoja;
      d.prepare('UPDATE FIN_MOVIMIENTOS SET datos = ?, version = COALESCE(version, 0) + 1, actualizado_en = ?, actualizado_por = ? WHERE id = ?').run(I.cif_(c.m), new Date().toISOString(), x.nombre, c.r.id);
    });
    d.exec('COMMIT');
  } catch (e) { d.exec('ROLLBACK'); throw e; }
  x.registrar('HOJA_MOVER_MES', cambios.length + ' fila(s) → ' + (destino || 'su mes'));
  return { movidas: cambios.length, periodo: destino };
});

/** Qué pasa con lo que sobra de un grupo. data: { cuenta_ref, periodo, letra, decision } */
const decidirGrupo = Base.conCapacidad('REGISTRAR', '', function (db, data, contexto, x) {
  asegurar_();
  const ctx = contexto_(db);
  const cuenta = ctx.cuentas.get(txt_(data && data.cuenta_ref));
  if (!cuenta) return errorValidacion('cuenta_ref', 'Elige la cuenta.');
  const periodo = txt_(data.periodo);
  if (!PER_.test(periodo)) return errorValidacion('periodo', 'Indica el mes.');
  const letra = txt_(data.letra).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  const decision = txt_(data.decision).toUpperCase();
  if (!letra) return errorValidacion('letra', 'Falta el grupo.');
  if (DECISIONES.indexOf(decision) === -1) return errorValidacion('decision', 'Elige: ' + DECISIONES.join(', ') + '.');
  if (cerrado_(periodo)) return errorValidacion('periodo', 'El mes ' + periodo + ' está cerrado.');
  I.db_().prepare('INSERT INTO FIN_AJUSTES (clave, datos, actualizado_en, actualizado_por) VALUES (?,?,?,?) ON CONFLICT(clave) DO UPDATE SET datos = excluded.datos, actualizado_en = excluded.actualizado_en, actualizado_por = excluded.actualizado_por')
    .run('hoja-grupo|' + cuenta.id + '|' + periodo + '|' + letra, I.cif_({ decision }), new Date().toISOString(), x.nombre);
  x.registrar('HOJA_GRUPO', periodo + ' · grupo ' + letra + ' → ' + decision);
  return { letra, decision };
});

/**
 * FLUJO por plan de cuenta, mes a mes (como las hojas FLUJO de SIGECO), de una empresa o del grupo.
 * data: { hasta 'AAAA-MM', meses (1..12), empresa }
 */
const flujo = B.conBoveda('', function (db, data) {
  const ctx = contexto_(db), ap = aprendidoGastos_();
  const hasta = PER_.test(txt_(data && data.hasta)) ? data.hasta : hoyMes_();
  const n = Math.min(12, Math.max(1, Number(data && data.meses) || 6));
  const meses = [];
  for (let i = n - 1; i >= 0; i--) { const [a, m] = hasta.split('-').map(Number); meses.push(new Date(Date.UTC(a, m - 1 - i, 1)).toISOString().slice(0, 7)); }
  const cuentaRef = txt_(data && data.cuenta_ref), unaCuenta = cuentaRef ? ctx.cuentas.get(cuentaRef) : null;
  const empresa = unaCuenta ? unaCuenta.empresa : txt_(data && data.empresa);
  const cuentas = unaCuenta ? [unaCuenta] : [...ctx.cuentas.values()].filter((c) => !empresa || c.empresa === empresa);
  const ing = {}, egr = {}, fon = { recibido: {}, pagado: {}, honorario: {}, a_favor: {} }, otros = { traspasos: {}, prestamos_entran: {}, prestamos_salen: {}, aportes: {}, sin_completar: {} };
  F.cuentasDe_('INGRESO').forEach((p) => { ing[p] = {}; });
  F.cuentasDe_('EGRESO').forEach((p) => { egr[p] = {}; });
  const sumar = (o, k, mes, v) => { (o[k] = o[k] || {}); o[k][mes] = (o[k][mes] || 0) + v; };
  const resumen = {};
  meses.forEach((mes) => {
    resumen[mes] = { neto: 0, por_completar: 0, falta: 0, esperando: 0 };
    cuentas.forEach((cu) => {
      const h = construir_(db, cu, mes, ctx);
      resumen[mes].neto += h.totales.TOTAL; resumen[mes].por_completar += h.estado.por_completar; resumen[mes].falta += h.estado.falta; resumen[mes].esperando += h.estado.esperando;
      h.filas.flatMap(desglose_).forEach((f) => {
        if (f.grupo) { sumar(fon, f.monto > 0 ? 'recibido' : 'pagado', mes, Math.abs(f.monto)); return; }
        const o = operativo_(f, ap), k = o.k;
        if (k === 'tra' && o.sp) { if (o.t === 'Préstamo') sumar(otros, f.monto > 0 ? 'prestamos_entran' : 'prestamos_salen', mes, Math.abs(f.monto)); else sumar(otros, 'traspasos', mes, f.monto); }
        else if (k === 'ing') sumar(ing, o.pl || 'Otros Ingresos', mes, f.monto);
        else if (k === 'gas') sumar(egr, o.pl || 'Otros Egresos', mes, -f.monto);
        else if (k === 'fon') sumar(fon, f.monto > 0 ? 'recibido' : 'pagado', mes, Math.abs(f.monto));
        else if (k === 'tra' && /APORTE/.test(N(f.plan))) sumar(otros, 'aportes', mes, f.monto);
        else if (k === 'tra') { if (/PRESTAMO/.test(N(f.plan))) sumar(otros, f.monto > 0 ? 'prestamos_entran' : 'prestamos_salen', mes, Math.abs(f.monto)); else sumar(otros, 'traspasos', mes, f.monto); }
        else sumar(otros, 'sin_completar', mes, f.monto);
      });
      h.grupos.forEach((g) => {
        const v = valorGrupo_(g);
        if (g.decision === 'ABONO' || g.decision === 'ABONO RENTA') { sumar(ing, g.decision === 'ABONO RENTA' ? 'Servicio Renta' : 'Servicio Mensual', mes, v); sumar(fon, 'honorario', mes, v); }
        else if (g.decision === 'SALDO') sumar(fon, 'a_favor', mes, v);
      });
    });
  });
  const filas = (o) => Object.keys(o).map((k) => ({ plan: k, valores: o[k] }));
  // Proyectado: el presupuesto APROBADO de la empresa (o su borrador, dicho así) por plan de cuenta y mes.
  const proyectado = { ingresos: {}, egresos: {}, estado: 'SIN_PRESUPUESTO', versiones: [] };
  try {
    const Pr = require('./finanzasPresupuesto');
    [...new Set(meses.map((m) => Number(m.slice(0, 4))))].forEach((anio) => {
      let l = Pr.lineas_(anio, empresa); let estado = 'APROBADO';
      if (!Object.keys(l).length) { l = Pr.lineas_(anio, empresa, { borrador: true }); estado = 'BORRADOR'; }
      if (!Object.keys(l).length) return;
      if (proyectado.estado !== 'APROBADO') proyectado.estado = estado;
      proyectado.versiones = proyectado.versiones.concat(l._versiones || []);
      Object.keys(l).forEach((k) => {
        const [tipo, plan] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
        const dest = tipo === 'INGRESO' ? proyectado.ingresos : tipo === 'EGRESO' ? proyectado.egresos : null; if (!dest) return;
        meses.filter((m) => Number(m.slice(0, 4)) === anio).forEach((m) => { const v = l[k][Number(m.slice(5, 7)) - 1] || 0; if (v) { dest[plan] = dest[plan] || {}; dest[plan][m] = (dest[plan][m] || 0) + v; } });
      });
    });
  } catch (e) { /* sin presupuesto */ }
  const listaCuentas = [...ctx.cuentas.values()].map((c) => ({ id: c.id, nombre: c.banco + ' ···' + c.ultimos4 + ' · ' + c.empresa }));
  return { meses, empresa, cuenta_ref: unaCuenta ? unaCuenta.id : '', cuentas: listaCuentas, empresas: [...new Set([...ctx.cuentas.values()].map((c) => c.empresa))], ingresos: filas(ing), egresos: filas(egr), fondos: fon, otros, resumen, proyectado };
});

/** Folios anotados en la columna N° factura: «1052», «1052-1053», «1052/1053», «1052 y 1053»… */
function folios_(fact) {
  // normalizar_ deja los separadores (guion, barra, coma) como espacios: cada palabra que no sea «Y» es un folio.
  return [...new Set(N(fact).split(/[^0-9A-Z]+/).filter((x) => x && x !== 'Y'))];
}

/**
 * N° de factura (o código de deuda anterior) sugerido para los abonos sin N°. SIGSO propone, la persona acepta:
 *   - abono con el plan «Cobro deuda anterior» → el código de la deuda de ese cliente (DA001…), si hay una sola;
 *   - la factura abierta del MISMO cliente con saldo igual al abono (certeza alta);
 *   - si no, la única factura abierta de la empresa con ese saldo (certeza media: puede pagar otro por el cliente).
 * Una factura no se sugiere dos veces ni si ya está anotada en otra fila.
 */
const VACIAS_NOMBRE_ = /^(SPA|LTDA|LIMITADA|EIRL|SA|CONST|CONSTRUCTORA|CONSTRUCCIONES|Y|DE|DEL|LA|EL)$/;
function nombreEn_(corto, largo) {
  const p = (t) => N(t).replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !VACIAS_NOMBRE_.test(w));
  const a = p(corto), b = p(largo);
  return a.length > 0 && b.length > 0 && a.every((w) => b.indexOf(w) !== -1);
}
function sugerirFacturas_(db, h, cuenta, usados) {
  const cand = h.filas.filter((f) => f.monto > 0 && !f.fact && !f.grupo && /^ABONO/.test(f.obs || '') && f.banco !== 'falta');
  if (!cand.length) return;
  const Dd = require('./finanzasDeudas');
  const conDeuda = cand.some((f) => N(f.plan) === N(Dd.PLAN));
  const deudas = conDeuda ? Dd.lista_().deudas.filter((x) => x.saldo > 0) : [];
  const abiertas = facturas_(db, null).filter((f) => f.saldo > 0 && f.estado !== 'Incobrable');
  // 15-12-2026: «usados» viene de los meses anteriores cuando se revisan varios de una vez (Poner los N° seguros): sin él,
  // la factura más antigua del cliente quedaba sugerida en todos los meses (los 11 pagos de un cliente con la misma factura).
  const anotados = usados || new Set(); h.filas.forEach((f) => folios_(f.fact).forEach((fo) => anotados.add(fo)));
  const libre = (f) => !anotados.has(N(f.folio));
  cand.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach((f) => {
    if (N(f.plan) === N(Dd.PLAN)) {
      const dd = Dd.sugerirCodigo_(f, deudas);
      if (dd) { f.sug_fact = { fact: dd.codigo, certeza: 'alta', motivo: 'Deuda anterior de ' + dd.cliente + ' (por cobrar ' + Base.plata_(dd.saldo) + ')' }; }
      return;
    }
    const porFecha = (a, b) => String(a.fecha).localeCompare(String(b.fecha));
    let l = f.cliente_id ? abiertas.filter((x) => libre(x) && x.cliente_id === f.cliente_id && x.saldo === f.monto).sort(porFecha) : [];
    let certeza = 'alta';
    // Sin ficha del cliente: si el nombre de la fila está en el nombre de la factura («SISTEMA CONSTRUCTIVO» ↔ «… SPA»), también es segura.
    if (!l.length) l = abiertas.filter((x) => libre(x) && x.saldo === f.monto && nombreEn_(f.nombre, x.cliente)).sort(porFecha);
    if (!l.length) { l = abiertas.filter((x) => libre(x) && x.saldo === f.monto && x.empresa === cuenta.empresa); certeza = 'media'; if (l.length !== 1) return; }
    const x = l[0];
    anotados.add(N(x.folio));
    f.sug_fact = { fact: String(x.folio), certeza, motivo: certeza === 'alta' ? 'Factura ' + x.folio + ' de ' + x.cliente + ' por el mismo monto' + (l.length > 1 ? ' (la más antigua de ' + l.length + ')' : '')
      : 'Mismo monto que la factura ' + x.folio + ' de ' + x.cliente + ': confirma que este pago es de ese cliente' };
  });
}

/**
 * Facturas con lo pagado según la hoja (columna N° factura) y lo aplicado en Cobranza.
 * Un folio es de la empresa de la cuenta donde entró el abono (el mismo folio en dos empresas son dos facturas); si la
 * empresa no calza pero el folio es de una sola factura, se usa esa (cobro por otra empresa del grupo). Un abono con
 * varios folios paga las facturas en el orden anotado, hasta lo que falta de cada una (descontadas sus notas de crédito).
 * corte ('AAAA-MM-DD', opcional): la cartera como estaba ese día (facturas, pagos y notas de crédito hasta esa fecha).
 */
function facturas_(db, x, corte) {
  let lista = [];
  try { require('./finanzasCobranza').cartera_(db).forEach((n) => n.facturas.forEach((f) => {
    if (!corte) { lista.push(Object.assign({}, f, { cliente: n.cliente, cliente_id: n.cliente_id })); return; }
    if (String(f.fecha || '') > corte) return;
    const nc = n.notas.filter((q) => q.rebaja && q.rebaja === f.folio && q.empresa === f.empresa && String(q.fecha || '') > corte).reduce((s, q) => s + Math.abs(q.total), 0);
    lista.push(Object.assign({}, f, { cliente: n.cliente, cliente_id: n.cliente_id, creditos: Math.max(0, (f.creditos || 0) - nc),
      aplicado_confirmado: (f.aplicaciones || []).filter((a) => String(a.fecha_recepcion || a.fecha_aplicacion || '') <= corte).reduce((s, a) => s + a.monto, 0) }));
  })); } catch (e) { lista = []; }
  if (x) x.registrar('VER_COBRANZA', '');
  const porClave = new Map(), porFolio = new Map();
  lista.forEach((f) => {
    porClave.set(f.empresa + '|' + N(f.folio), f);
    const l = porFolio.get(N(f.folio)) || []; l.push(f); porFolio.set(N(f.folio), l);
  });
  const buscar = (empresa, folio) => porClave.get(empresa + '|' + folio) || ((porFolio.get(folio) || []).length === 1 ? porFolio.get(folio)[0] : null);
  const cuentas = I.cuentasMapa_();
  const enHoja = new Map();
  I.db_().prepare('SELECT cuenta_ref, fecha, datos FROM FIN_MOVIMIENTOS ORDER BY fecha, orden').all().forEach((r) => {
    const m = I.des_(r.datos); const fa = m.planilla && m.planilla.fact;
    if (!fa || !((m.abono || 0) > 0)) return;
    if (corte && fechaHoja_(r, m).fecha > corte) return;
    const empresa = (cuentas.get(r.cuenta_ref) || {}).empresa || '';
    const fs = folios_(fa).map((fo) => buscar(empresa, fo)).filter(Boolean);
    let resto = m.abono;
    fs.forEach((f, i) => {
      const ya = enHoja.get(f) || 0;
      const v = i === fs.length - 1 ? resto : Math.min(resto, Math.max(0, f.total - (f.creditos || 0) - ya));
      enHoja.set(f, ya + v); resto -= v;
    });
  });
  const hoy = corte || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  return lista.map((f) => {
    const pagado = Math.min(f.total, Math.max(f.aplicado_confirmado || 0, enHoja.get(f) || 0));
    const saldo = f.estado === 'INCOBRABLE' ? f.total : Math.max(0, f.total - pagado - (f.creditos || 0));
    const estado = f.estado === 'INCOBRABLE' ? 'Incobrable' : saldo === 0 ? 'Pagada' : pagado > 0 ? 'Parcial' : f.vence && f.vence < hoy ? 'Vencida' : 'Pendiente';
    // 15-12-2026: «vencida» = queda saldo y ya pasó la fecha de pago, aunque tenga un abono (Parcial). Antes solo las
    // sin ningún pago, y Cobranza mostraba menos vencido que el Informe del mes.
    const vencida = estado !== 'Incobrable' && saldo > 0 && !!f.vence && f.vence < hoy;
    return { folio: f.folio, cliente: f.cliente, cliente_id: f.cliente_id, empresa: f.empresa, fecha: f.fecha, vence: f.vence, total: f.total, pagado, saldo, estado, vencida };
  });
}

/**
 * Saldo por cliente hasta un mes: honorarios del mes, fondos recibidos y pagados por él, lo que se le cobró
 * de lo que sobró y su saldo de fondos (acumulado desde el primer mes con datos), más lo que debe en facturas.
 * data: { periodo }
 */
const clientes = B.conBoveda('', function (db, data, contexto, x) {
  const ctx = contexto_(db);
  const periodo = PER_.test(txt_(data && data.periodo)) ? data.periodo : hoyMes_();
  const meses = I.db_().prepare('SELECT DISTINCT periodo FROM FIN_MOVIMIENTOS WHERE periodo <= ? ORDER BY periodo').all(periodo).map((x) => x.periodo);
  const c = new Map();
  const cli = (f) => { const k = f.cliente_id || 'n:' + N(f.cliente || f.nombre); let x = c.get(k); if (!x) { x = { cliente_id: f.cliente_id || '', cliente: f.cliente || f.nombre, sin_ficha: !f.cliente_id, honorarios_mes: 0, honorarios: 0, recibido: 0, pagado: 0, cobrado: 0, a_favor: 0, deuda: 0, facturas: 0 }; c.set(k, x); } return x; };
  // Los saldos iniciales aprobados son plata que el cliente ya tenía (28-12-2026).
  try {
    require('./finanzasFondos').aperturas_({ hasta: ultimoDia_(periodo) }).filter((a) => a.estado === 'APROBADA' && a.monto)
      .forEach((a) => { cli({ cliente_id: a.cliente_id, cliente: a.cliente, nombre: a.cliente }).recibido += a.monto; });
  } catch (e) { /* sin saldos iniciales */ }
  meses.forEach((mes) => {
    ctx.cuentas.forEach((cu) => {
      const h = construir_(db, cu, mes, ctx);
      h.filas.flatMap(desglose_).forEach((f) => {
        if (!f.nombre && !f.cliente) return;
        const k = f.que.k;
        if (f.grupo || k === 'fon') { const x = cli(f); if (f.monto > 0) x.recibido += f.monto; else x.pagado -= f.monto; return; }
        if (k === 'ing') { const x = cli(f); x.honorarios += f.monto; if (mes === periodo) x.honorarios_mes += f.monto; }
      });
      h.grupos.forEach((g) => {
        if (!g.cliente) return;
        const x = cli({ cliente_id: g.cliente_id, cliente: g.cliente, nombre: g.cliente });
        const v = valorGrupo_(g);
        if (g.decision === 'ABONO' || g.decision === 'ABONO RENTA') { x.cobrado += v; x.honorarios += v; if (mes === periodo) x.honorarios_mes += v; }
        if (g.decision === 'SALDO') x.a_favor += v;
      });
    });
  });
  facturas_(db, x).forEach((f) => { if (f.saldo > 0 && f.estado !== 'Incobrable') { const x = cli({ cliente_id: f.cliente_id, cliente: f.cliente, nombre: f.cliente }); x.deuda += f.saldo; x.facturas++; } });
  const lista = [...c.values()].map((x) => Object.assign(x, { saldo: x.recibido - x.pagado - x.cobrado }))
    .filter((x) => x.saldo || x.honorarios_mes || x.deuda || x.recibido)
    .sort((a, b) => Math.abs(b.saldo) - Math.abs(a.saldo) || b.deuda - a.deuda);
  return { periodo, desde: meses[0] || periodo, clientes: lista };
});

/**
 * Si las cifras de cobranza se pueden creer (15-12-2026): una factura queda pagada solo cuando la fila del abono lleva su N°.
 * Con menos del 80 % de lo facturado unido a su pago, «vencido» y «lo que deben» son sobre todo pagos sin N° de factura: una
 * cartera sana de un año, con pago a 30 días, tiene cerca del 90 % pagado (15-12-2026: muchos clientes pagan montos
 * redondos a cuenta y esos abonos no llevan N° de factura).
 */
function confianzaCobranza_(facturas) {
  let t = 0, p = 0;
  facturas.forEach((f) => { if (f.estado === 'Incobrable') return; t += f.total; p += f.pagado; });
  const pct = t ? Math.round((p / t) * 100) : 0;
  return { confiable: !t || pct >= CONFIABLE_PCT_, pct_pagado: pct };
}
const CONFIABLE_PCT_ = 80;
/** Cobranza: las facturas con su estado según la hoja. data: { estado: 'abiertas'|'todas' } */
const cobranza = B.conBoveda('', function (db, data, contexto, x) {
  const l = facturas_(db, x);
  const T = { facturado: 0, pagado: 0, por_cobrar: 0, vencido: 0 };
  l.forEach((f) => { if (f.estado === 'Incobrable') return; T.facturado += f.total; T.pagado += f.pagado; T.por_cobrar += f.saldo; if (f.vencida) T.vencido += f.saldo; });
  const ver = txt_(data && data.estado) === 'todas' ? l : l.filter((f) => f.saldo > 0);
  ver.sort((a, b) => (a.vencida ? 0 : 1) - (b.vencida ? 0 : 1) || String(a.vence).localeCompare(String(b.vence)));
  Object.assign(T, confianzaCobranza_(l));
  return { totales: T, facturas: ver, total_facturas: l.length };
});

module.exports = { desglose_, sugerirFacturas_, mesesVisibles_, hoja, guardar, borrar, decidirGrupo, moverMes, flujo, clientes, cobranza, construir_, contexto_, internos_, operativo_, confianzaCobranza_, aprendidoGastos_, gastoDe_, que_, folios_, fechaHoja_, planFlujo_, valorGrupo_, facturas_, DECISIONES };
