'use strict';

/**
 * finanzasCotejoSii.js — «Cuadrar con el SII» en Finanzas › Cobranza (29-11-2026).
 *
 * Pedido del dueño: una manera fácil de comprobar que las ventas que trajo el robot (o que se subieron a mano) son
 * exactamente las del SII. Dos niveles:
 *  1. RESUMEN como el del SII: por mes y empresa, una fila por tipo de documento con las mismas columnas que la
 *     pantalla del Registro de Compras y Ventas › VENTA (documentos, exento, neto, IVA, total). Se mira lado a lado.
 *  2. COTEJO con un archivo del SII: se sube el CSV de «Descargar Detalles» que bajó la persona (folio por folio:
 *     faltan, sobran, montos distintos) o se pega el resumen copiado de la página (tipo por tipo). El resultado queda
 *     como constancia del mes («Cuadra con el SII» / «No cuadra», cuándo y quién), cifrada como todo Finanzas.
 *
 * Solo se cuentan las ventas que vinieron del SII (origen «rcv»): las facturas de la planilla SIGECO no son del SII
 * y se informan aparte. El mes de cada documento es el de su fecha (igual que el período del RCV).
 */

const crypto = require('node:crypto');
const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const Cat = require('./finanzasCatalogos');
const FB = require('./finanzasBancos');
const Cob = require('./finanzasCobranza');
const SII = require('./controlInternoSII');
const { errorValidacion } = require('./errores');

const I = FB.interno;
const NOTA_CREDITO = 61;
const RESTA = [61, 112];   // notas de crédito: en el total del mes restan
/** Nombre de cada tipo de documento como lo escribe el SII. */
const NOMBRES = {
  33: 'Factura Electrónica', 34: 'Factura No Afecta o Exenta Electrónica', 39: 'Boleta Electrónica', 41: 'Boleta Exenta Electrónica',
  43: 'Liquidación Factura Electrónica', 46: 'Factura de Compra Electrónica', 52: 'Guía de Despacho Electrónica', 56: 'Nota de Débito Electrónica',
  61: 'Nota de Crédito Electrónica', 110: 'Factura de Exportación Electrónica', 111: 'Nota de Débito de Exportación Electrónica',
  112: 'Nota de Crédito de Exportación Electrónica'
};
const CAMPOS = ['documentos', 'exento', 'neto', 'iva', 'total'];
const txt_ = (v) => String(v == null ? '' : v).trim();
const nombre_ = (t) => NOMBRES[t] || 'Tipo ' + t;

// ---------------------------------------------------------------- esquema

let preparada_ = null;
Base.registrarEsquema_(() => { preparada_ = null; });
function db_() {
  const d = I.db_();
  if (preparada_ === d) return d;
  d.exec(`CREATE TABLE IF NOT EXISTS FIN_COTEJOS_SII (
    id TEXT PRIMARY KEY, empresa TEXT NOT NULL, periodo TEXT NOT NULL, cuadra INTEGER NOT NULL, nivel TEXT NOT NULL,
    datos TEXT NOT NULL, creado_en TEXT NOT NULL, creado_por TEXT)`);
  d.exec('CREATE INDEX IF NOT EXISTS ix_fin_cotejo ON FIN_COTEJOS_SII (empresa, periodo, creado_en)');
  preparada_ = d;
  return d;
}

// ---------------------------------------------------------------- lo que hay en SIGSO

function periodoValido_(p) { return /^20\d{2}-(0[1-9]|1[0-2])$/.test(String(p || '')); }
/** "2026-M09" (como lo lee el lector del SII) → "2026-09". */
function periodoDeSii_(p) { const m = /^(20\d{2})-M(\d{2})$/.exec(String(p || '')); return m ? m[1] + '-' + m[2] : ''; }

/** Las ventas del SII guardadas de una empresa y mes, más cuántas de ese mes vinieron de otra fuente. */
function documentosSigso_(empresa, periodo) {
  const d = I.db_();
  let filas = [];
  // Sin la tabla (todavía no se importa ninguna venta) no hay nada que contar.
  try { filas = d.prepare('SELECT id, fecha, origen, estado, datos FROM FIN_FACTURAS WHERE empresa = ? AND periodo = ?').all(empresa, periodo); } catch (e) { filas = []; }
  const docs = [];
  let otras = 0, anuladas = 0;
  filas.forEach((r) => {
    if (r.origen !== 'rcv') { otras++; return; }
    // Anulada en SIGSO = «no existe en el SII» (la anulación tributaria es con nota de crédito y la factura sigue vigente).
    if (r.estado === 'ANULADA') { anuladas++; return; }
    const x = I.des_(r.datos);
    docs.push({ id: r.id, tipo_doc: Number(x.tipo_doc) || 33, folio: String(x.folio), fecha: r.fecha || '', razon_social: x.razon_social || '', rut: x.rut || '',
      exento: Number(x.exento) || 0, neto: Number(x.neto) || 0, iva: Number(x.iva) || 0, total: Number(x.total) || 0, estado: r.estado });
  });
  return { docs, otras, anuladas };
}

/** Una fila por tipo de documento, como la pantalla del SII. */
function resumir_(docs) {
  const m = new Map();
  docs.forEach((x) => {
    const t = Number(x.tipo_doc);
    const f = m.get(t) || { tipo_doc: t, nombre: nombre_(t), documentos: 0, exento: 0, neto: 0, iva: 0, total: 0 };
    f.documentos += x.documentos === undefined ? 1 : Number(x.documentos) || 0;
    ['exento', 'neto', 'iva', 'total'].forEach((k) => { f[k] += Number(x[k]) || 0; });
    m.set(t, f);
  });
  return [...m.values()].sort((a, b) => a.tipo_doc - b.tipo_doc);
}
function totales_(filas) {
  return {
    documentos: filas.reduce((s, f) => s + f.documentos, 0),
    total: filas.reduce((s, f) => s + (RESTA.indexOf(f.tipo_doc) !== -1 ? -f.total : f.total), 0)
  };
}

function ultimaConstancia_(empresa, periodo) {
  const r = db_().prepare('SELECT * FROM FIN_COTEJOS_SII WHERE empresa = ? AND periodo = ? ORDER BY creado_en DESC LIMIT 1').get(empresa, periodo);
  if (!r) return null;
  const x = I.des_(r.datos);
  return { cuadra: !!r.cuadra, nivel: r.nivel, en: r.creado_en, por: r.creado_por || '', archivo: x.archivo || '', resumen_dif: x.resumen_dif || '' };
}

/** Los meses con ventas del SII, por empresa, con su última constancia. */
function meses_() {
  let filas = [];
  try {
    filas = I.db_().prepare("SELECT empresa, periodo, COUNT(*) AS n FROM FIN_FACTURAS WHERE origen = 'rcv' GROUP BY empresa, periodo ORDER BY periodo DESC, empresa").all();
  } catch (e) { filas = []; }
  return filas.map((f) => ({ empresa: f.empresa, periodo: f.periodo, documentos: f.n, constancia: ultimaConstancia_(f.empresa, f.periodo) }));
}

// ---------------------------------------------------------------- comparación

const igual_ = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 1;

/** Tipo por tipo (sirve con el resumen pegado y también con el detalle). */
function compararResumen_(sigso, sii) {
  const tipos = [...new Set(sigso.map((f) => f.tipo_doc).concat(sii.map((f) => f.tipo_doc)))].sort((a, b) => a - b);
  const vacio = (t) => ({ tipo_doc: t, nombre: nombre_(t), documentos: 0, exento: 0, neto: 0, iva: 0, total: 0 });
  return tipos.map((t) => {
    const a = sigso.find((f) => f.tipo_doc === t) || vacio(t);
    const b = sii.find((f) => f.tipo_doc === t) || vacio(t);
    const distintos = CAMPOS.filter((k) => !igual_(a[k], b[k]));
    return { tipo_doc: t, nombre: (sii.find((f) => f.tipo_doc === t) || {}).nombre || nombre_(t), sigso: a, sii: b, distintos, cuadra: !distintos.length };
  });
}

/** Folio por folio contra el CSV de «Descargar Detalles». */
function compararDetalle_(empresa, periodo, docsSigso, docsSii) {
  const clave = (x) => Number(x.tipo_doc) + '|' + String(Number(x.folio) || x.folio);
  const enSigso = new Map(docsSigso.map((x) => [clave(x), x]));
  const enSii = new Map(docsSii.map((x) => [clave(x), x]));
  const d = I.db_();
  const faltan = [], distintos = [];
  docsSii.forEach((s) => {
    const g = enSigso.get(clave(s));
    if (!g) {
      // ¿Está en SIGSO pero en otro mes o desde la planilla?
      let donde = '';
      try {
        const r = d.prepare('SELECT periodo, origen, estado FROM FIN_FACTURAS WHERE huella = ?').get(Cob.huellaFactura_(empresa, s.tipo_doc, s.folio));
        if (r) donde = r.origen !== 'rcv' ? 'Está en SIGSO, pero vino de la planilla (no del SII).' : r.estado === 'ANULADA' ? 'Está en SIGSO marcada como anulada.' : 'Está en SIGSO en ' + r.periodo + '.';
      } catch (e) { /* sin tabla */ }
      faltan.push({ tipo_doc: Number(s.tipo_doc), nombre: nombre_(Number(s.tipo_doc)), folio: String(s.folio), fecha: s.fecha, razon_social: s.razon_social, rut: s.rut, total: s.total, donde });
      return;
    }
    const campos = ['exento', 'neto', 'iva', 'total'].filter((k) => !igual_(g[k], s[k]));
    if (campos.length) distintos.push({ tipo_doc: Number(s.tipo_doc), nombre: nombre_(Number(s.tipo_doc)), folio: String(s.folio), razon_social: s.razon_social || g.razon_social, campos: campos.map((k) => ({ campo: k, sigso: g[k], sii: s[k] })) });
  });
  const sobran = docsSigso.filter((g) => !enSii.has(clave(g))).map((g) => ({ tipo_doc: g.tipo_doc, nombre: nombre_(g.tipo_doc), folio: g.folio, fecha: g.fecha, razon_social: g.razon_social, total: g.total }));
  return { faltan, sobran, distintos };
}

function dif_(c) {
  const partes = [];
  if (c.faltan && c.faltan.length) partes.push(c.faltan.length + ' falta(n) en SIGSO');
  if (c.sobran && c.sobran.length) partes.push(c.sobran.length + ' sobra(n) en SIGSO');
  if (c.distintos && c.distintos.length) partes.push(c.distintos.length + ' con otro monto');
  if (!partes.length && c.filas) { const n = c.filas.filter((f) => !f.cuadra).length; if (n) partes.push(n + ' tipo(s) de documento no cuadran'); }
  return partes.join(' · ');
}

// ---------------------------------------------------------------- acciones

/**
 * El resumen del mes como el del SII. data: { empresa?, periodo? } (sin ellos: el mes más reciente con ventas del SII).
 * Devuelve también la lista de meses para elegir.
 */
const resumen = B.conBoveda('', function (db, data) {
  db_();
  const meses = meses_();
  let empresa = txt_(data && data.empresa), periodo = txt_(data && data.periodo);
  if (!empresa || !periodoValido_(periodo)) {
    const m = meses.find((x) => !empresa || x.empresa === empresa) || meses[0];
    if (!m) return { meses: [], empresa: '', periodo: '', filas: [], totales: { documentos: 0, total: 0 }, otras_fuentes: 0, constancia: null, empresas: Cat.empresas_() };
    empresa = m.empresa; periodo = m.periodo;
  }
  const s = documentosSigso_(empresa, periodo);
  const filas = resumir_(s.docs);
  return { meses, empresa, periodo, filas, totales: totales_(filas), otras_fuentes: s.otras, anuladas: s.anuladas, constancia: ultimaConstancia_(empresa, periodo), empresas: Cat.empresas_() };
});

/** Lee el archivo del SII y resuelve su mes y su empresa (el RUT del archivo manda sobre lo elegido). */
function leerArchivo_(d0) {
  const texto = String(d0.texto || '');
  if (!texto.trim()) return { error: errorValidacion('texto', 'Sube el archivo del SII o pega el resumen de la página.') };
  const leido = SII.leer_(texto, txt_(d0.nombre));
  if (!leido || leido.fuente !== 'rcv') return { error: errorValidacion('texto', 'No reconozco el Registro de Compras y Ventas del SII. Sube el CSV de VENTA › «Descargar Detalles», o copia y pega la tabla del resumen de VENTA.') };
  if (leido.tipo === 'compras') return { error: errorValidacion('texto', 'Eso es la pestaña COMPRA. Para cuadrar las ventas se necesita la pestaña VENTA.') };
  const periodo = periodoDeSii_(leido.periodo) || txt_(d0.periodo);
  if (!periodoValido_(periodo)) return { error: errorValidacion('periodo', 'No sé de qué mes es el archivo. Elige el mes antes de subirlo.') };
  let empresa = txt_(d0.empresa);
  const deRut = leido.rut ? Cob.empresaDeEmisor_(leido.rut) : '';
  if (deRut) empresa = deRut;
  if (Cat.empresas_().indexOf(empresa) === -1) return { error: errorValidacion('empresa', 'Elige de qué empresa es el archivo.') };
  return { texto, leido, periodo, empresa };
}

/**
 * Coteja con un archivo del SII. data: { texto, nombre, empresa?, periodo? }.
 *  - CSV de «Descargar Detalles» (VENTA): folio por folio.
 *  - Resumen copiado de la página (líneas «Factura Electrónica (33) 12 0 1.000.000 190.000 1.190.000»): tipo por tipo.
 * Quien puede REGISTRAR deja la constancia del mes; los demás ven el resultado sin guardarlo.
 */
const cotejar = B.conBoveda('', function (db, data, contexto, x) {
  db_();
  const d0 = data || {};
  const a = leerArchivo_(d0);
  if (a.error) return a.error;
  const { leido, periodo, empresa } = a;

  const s = documentosSigso_(empresa, periodo);
  const filasSigso = resumir_(s.docs);
  const filasSii = leido.nivel === 'detalle' ? resumir_(leido.documentos) : leido.resumen.map((f) => Object.assign({}, f, { tipo_doc: Number(f.tipo_doc) }));
  const filas = compararResumen_(filasSigso, filasSii);
  const det = leido.nivel === 'detalle' ? compararDetalle_(empresa, periodo, s.docs, leido.documentos) : { faltan: [], sobran: [], distintos: [] };
  const cuadra = filas.every((f) => f.cuadra) && !det.faltan.length && !det.sobran.length && !det.distintos.length;
  const resultado = {
    empresa, periodo, nivel: leido.nivel, archivo: txt_(d0.nombre).slice(0, 120), cuadra, filas,
    totales: { sigso: totales_(filasSigso), sii: totales_(filasSii) }, faltan: det.faltan, sobran: det.sobran, distintos: det.distintos,
    otras_fuentes: s.otras, anuladas: s.anuladas, cambio_empresa: !!(d0.empresa && d0.empresa !== empresa), cambio_periodo: !!(d0.periodo && d0.periodo !== periodo)
  };
  resultado.resumen_dif = dif_(resultado);
  let guardado = false;
  if (Base.puede_(contexto, 'REGISTRAR')) {
    const en = new Date().toISOString();
    db_().prepare('INSERT INTO FIN_COTEJOS_SII (id, empresa, periodo, cuadra, nivel, datos, creado_en, creado_por) VALUES (?,?,?,?,?,?,?,?)')
      .run(crypto.randomUUID(), empresa, periodo, cuadra ? 1 : 0, leido.nivel, I.cif_({ archivo: resultado.archivo, resumen_dif: resultado.resumen_dif, totales: resultado.totales }), en, x.nombre);
    x.registrar('COTEJO_SII', empresa + ' ' + periodo + ' · ' + (leido.nivel === 'detalle' ? 'detalle' : 'resumen') + ' · ' + (cuadra ? 'cuadra' : 'no cuadra: ' + resultado.resumen_dif));
    guardado = true;
  }
  resultado.guardado = guardado;
  resultado.constancia = ultimaConstancia_(empresa, periodo);
  return resultado;
});

/**
 * «Corregir con el SII» (solo con el CSV de «Descargar Detalles»; pide REGISTRAR). El SII manda:
 *  - lo que FALTA en SIGSO se agrega como cualquier importación del Registro de Ventas (una factura de la planilla con ese
 *    folio pasa a ser la del SII, sin perder sus pagos); lo que está en otro mes o anulado se deja para revisar a mano;
 *  - lo que tiene OTRO MONTO toma el exento, neto, IVA y total del SII, y queda en su historial. Si ya tiene abonos
 *    aplicados por más que el total nuevo, no se toca (primero se desaplica).
 * Lo que SOBRA no se borra: si de verdad no existe, se anula en Cobranza › Facturas y deja de contar en el cotejo.
 */
const corregir = B.conBoveda('', function (db, data, contexto, x) {
  db_();
  { const e_ = Base.exigir_(contexto, 'REGISTRAR'); if (e_) return e_; }
  const d0 = data || {};
  const a = leerArchivo_(d0);
  if (a.error) return a.error;
  if (a.leido.nivel !== 'detalle') return errorValidacion('texto', 'Para corregir se necesita el CSV de «Descargar Detalles» (el resumen no trae cada factura).');
  const v = Cob.leerVentas_(db, { texto: a.texto, nombre: txt_(d0.nombre) });
  if (v.error) return errorValidacion('texto', v.error);
  const s = documentosSigso_(a.empresa, a.periodo);
  const det = compararDetalle_(a.empresa, a.periodo, s.docs, a.leido.documentos);
  const clave = (k) => Number(k.tipo_doc) + '|' + String(Number(k.folio) || k.folio);
  const docsSii = new Map(v.docs.map((k) => [clave(k), k]));
  const omitidas = [];
  const archivo = txt_(d0.nombre).slice(0, 120);
  const agregar = det.faltan.filter((k) => {
    if (!k.donde || /planilla/.test(k.donde)) return true;
    omitidas.push({ folio: k.folio, nombre: k.nombre, motivo: k.donde + ' Revísala a mano.' });
    return false;
  }).map((k) => Object.assign({}, docsSii.get(clave(k)), { fuente: { tipo: 'RCV', archivo } }));
  const res = agregar.length ? Cob.guardarFacturas_(db, a.empresa, agregar, 'rcv', x.nombre) : { nuevas: 0, actualizadas: 0, conflictos: [] };
  (res.conflictos || []).forEach((c) => omitidas.push({ folio: c.folio, nombre: 'Factura', motivo: 'Tiene abonos aplicados por más que el total del SII: desaplica primero.' }));
  const dF = Cob.db_();
  let corregidas = 0;
  Base.transaccion_(() => {
    det.distintos.forEach((k) => {
      const g = s.docs.find((y) => clave(y) === clave(k));
      const sii = docsSii.get(clave(k));
      const r = g && dF.prepare('SELECT * FROM FIN_FACTURAS WHERE id = ?').get(g.id);
      if (!r || !sii) return;
      const datos = I.des_(r.datos);
      const aplicado = dF.prepare("SELECT datos FROM FIN_APLICACIONES WHERE factura_id = ? AND estado = 'ACTIVA'").all(r.id).reduce((t0, ap) => t0 + (I.des_(ap.datos).monto || 0), 0);
      if (aplicado > sii.total) { omitidas.push({ folio: k.folio, nombre: k.nombre, motivo: 'Tiene abonos aplicados por más que el total del SII: desaplica primero.' }); return; }
      const antes = { exento: datos.exento, neto: datos.neto, iva: datos.iva, total: datos.total };
      Object.assign(datos, { exento: sii.exento || 0, neto: sii.neto || 0, iva: sii.iva || 0, total: sii.total || 0 });
      datos.historial = (datos.historial || []).concat([{ en: Base.ahora_(), por: x.nombre, accion: 'CORREGIDA_CON_SII', antes, despues: { exento: datos.exento, neto: datos.neto, iva: datos.iva, total: datos.total }, archivo }]).slice(-30);
      dF.prepare('UPDATE FIN_FACTURAS SET datos = ?, version = COALESCE(version, 1) + 1, actualizado_en = ?, actualizado_por = ? WHERE id = ?').run(I.cif_(datos), Base.ahora_(), x.nombre, r.id);
      corregidas++;
    });
  });
  const agregadas = res.nuevas + res.actualizadas;
  x.registrar('CORREGIR_CON_SII', a.empresa + ' ' + a.periodo + ' · ' + agregadas + ' agregada(s), ' + corregidas + ' corregida(s)' + (omitidas.length ? ', ' + omitidas.length + ' sin tocar' : ''));
  return { empresa: a.empresa, periodo: a.periodo, agregadas, corregidas, omitidas, sobran: det.sobran.length };
});

function reiniciar_() { preparada_ = null; }

module.exports = { ultimaConstancia_, resumen, cotejar, corregir, resumir_, compararResumen_, compararDetalle_, periodoDeSii_, NOMBRES, reiniciar_ };
