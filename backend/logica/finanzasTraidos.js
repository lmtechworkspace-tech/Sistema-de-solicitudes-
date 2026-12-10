'use strict';

/**
 * finanzasTraidos.js — lo que traen los robots queda guardado hasta importarlo (Finanzas 7 · E1, 09-12-2026).
 *
 * Antes, las cartolas del BCI y las ventas del SII que traía el robot de la oficina vivían solo en la memoria del
 * servidor, 12 horas: cada publicación (que reinicia el servidor) o el paso del tiempo las borraba, y lo traído y no
 * importado se perdía sin aviso (así se perdieron las ventas del SII de junio). Ahora cada archivo que llega se guarda
 * en la bóveda (FIN_TRAIDOS, contenido cifrado como el resto de Finanzas) y queda «PENDIENTE» hasta que:
 *   - se importa (la importación de cartolas y de ventas lo marca sola, por su nombre), o
 *   - se revisa y no trae nada nuevo (la pantalla lo marca), o
 *   - alguien lo descarta a mano (queda en la bitácora).
 * Lo pendiente lo ve todo el equipo con acceso a la bóveda (no solo quien lo pidió): es trabajo por hacer.
 * Lo importado o descartado se borra a los DIAS_RESUELTOS días (el contenido ya está en la planilla o no sirve).
 */

const crypto = require('node:crypto');
const B = require('./finanzasBoveda');
const Base = require('./finanzasBase');
const { errorValidacion } = require('./errores');

const TIPOS = { BCI: 'Cartola del BCI', SII_VENTAS: 'Ventas del SII' };
const DIAS_RESUELTOS = 30;
const MAX_PENDIENTES = 300;

let preparada_ = null;
Base.registrarEsquema_(() => { preparada_ = null; });
function db_() {
  const d = Base.db_();
  if (preparada_ === d) return d;
  d.exec(`CREATE TABLE IF NOT EXISTS FIN_TRAIDOS (
    id TEXT PRIMARY KEY, tipo TEXT NOT NULL, nombre TEXT NOT NULL, periodo TEXT, huella TEXT NOT NULL, datos TEXT NOT NULL,
    estado TEXT NOT NULL, traido_en TEXT NOT NULL, traido_por TEXT, resuelto_en TEXT, resuelto_por TEXT, nota TEXT,
    UNIQUE (tipo, huella))`);
  d.exec('CREATE INDEX IF NOT EXISTS ix_fin_traidos_estado ON FIN_TRAIDOS (estado, tipo)');
  preparada_ = d;
  return d;
}
const tipo_ = (t) => (t === 'SII_VENTAS' || t === 'SII' ? 'SII_VENTAS' : t === 'BCI' ? 'BCI' : '');

/**
 * Guarda un archivo recién traído (lo llama el ciclo del robot, sin sesión de persona). Un archivo igual a otro ya
 * guardado (mismo contenido) no se repite. Nunca rompe al robot: si no se puede guardar, devuelve null.
 * f: { nombre, base64, numero?, fecha?, rut?, periodo? } ya validado por controlInternoRobot.archivoSeguro_.
 */
function guardar_(tipo, email, f) {
  try {
    const t = tipo_(tipo);
    if (!t || !f || typeof f.base64 !== 'string' || !f.base64) return null;
    const d = db_();
    const huella = crypto.createHash('sha256').update(f.base64).digest('hex');
    const previo = d.prepare('SELECT id FROM FIN_TRAIDOS WHERE tipo = ? AND huella = ?').get(t, huella);
    if (previo) return previo.id;
    // Los documentos del BCI que no son cartolas (transferencias, pagos de cuentas; 10-12-2026) no tienen fecha: el mes
    // va en su nombre («Transferencias BCI 2026-11.xlsx»).
    const periodo = t === 'BCI' ? (String(f.fecha || '').slice(0, 7) || (/(\d{4}-\d{2})/.exec(String(f.nombre || '')) || ['', ''])[1]) : String(f.periodo || '');
    const id = crypto.randomUUID();
    d.prepare('INSERT INTO FIN_TRAIDOS (id, tipo, nombre, periodo, huella, datos, estado, traido_en, traido_por) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(id, t, String(f.nombre || '').slice(0, 120), /^\d{4}-\d{2}$/.test(periodo) ? periodo : '', huella,
        Base.cif_({ numero: f.numero || '', fecha: f.fecha || '', rut: f.rut || '', base64: f.base64 }), 'PENDIENTE', new Date().toISOString(), String(email || '').toLowerCase());
    return id;
  } catch (e) { return null; }
}

/** Marca como importado lo pendiente de ese tipo con ese nombre (lo llaman las importaciones). Devuelve cuántos. */
function marcarPorNombre_(tipo, nombre, quien, nota) {
  try {
    const t = tipo_(tipo), n = String(nombre || '').slice(0, 120);
    if (!t || !n) return 0;
    return db_().prepare("UPDATE FIN_TRAIDOS SET estado = 'IMPORTADO', resuelto_en = ?, resuelto_por = ?, nota = ? WHERE tipo = ? AND nombre = ? AND estado = 'PENDIENTE'")
      .run(new Date().toISOString(), String(quien || ''), String(nota || '').slice(0, 120), t, n).changes;
  } catch (e) { return 0; }
}

/** Borra lo resuelto hace más de DIAS_RESUELTOS días (el contenido ya no hace falta). */
function limpiar_() {
  try {
    const corte = new Date(Date.now() - DIAS_RESUELTOS * 86400000).toISOString();
    return db_().prepare("DELETE FROM FIN_TRAIDOS WHERE estado <> 'PENDIENTE' AND resuelto_en < ?").run(corte).changes;
  } catch (e) { return 0; }
}

/** Lo pendiente, sin el contenido (para listas y avisos). */
function pendientes_(tipo) {
  try {
    const t = tipo ? tipo_(tipo) : '';
    const filas = db_().prepare("SELECT id, tipo, nombre, periodo, datos, traido_en, traido_por FROM FIN_TRAIDOS WHERE estado = 'PENDIENTE'" + (t ? ' AND tipo = ?' : '') + ' ORDER BY periodo, nombre LIMIT ' + MAX_PENDIENTES)
      .all(...(t ? [t] : []));
    return filas.map((r) => {
      const x = Base.des_(r.datos);
      return { id: r.id, tipo: r.tipo, nombre: r.nombre, periodo: r.periodo, numero: x.numero || '', fecha: x.fecha || '', rut: x.rut || '',
        kb: Math.max(1, Math.round(String(x.base64 || '').length * 0.75 / 1024)), traido_en: r.traido_en };
    });
  } catch (e) { return []; }
}

/** Lista de lo traído y sin importar (todo el equipo con bóveda la ve). data: { tipo? } */
const lista = B.conBoveda('', function (db, data) {
  limpiar_();
  return { pendientes: pendientes_(data && data.tipo) };
});

/** El contenido de un archivo pendiente (para revisarlo con su lector de siempre). data: { id } */
// Es una lectura, como finanzasRobotBciArchivo: verlo no cambia nada (importarlo sí pide REGISTRAR).
const archivo = B.conBoveda('', function (db, data) {
  const r = db_().prepare('SELECT id, tipo, nombre, periodo, datos, estado FROM FIN_TRAIDOS WHERE id = ?').get(String((data && data.id) || ''));
  if (!r) return errorValidacion('id', 'Ese archivo ya no está guardado.');
  const x = Base.des_(r.datos);
  return { archivo: { id: r.id, tipo: r.tipo, nombre: r.nombre, periodo: r.periodo, numero: x.numero || '', fecha: x.fecha || '', rut: x.rut || '', base64: x.base64, estado: r.estado } };
});

/**
 * Resuelve uno a mano. data: { id, estado: 'IMPORTADO' | 'DESCARTADO', nota? }. IMPORTADO sirve para «ya estaba
 * importado» (la revisión no encontró nada nuevo); DESCARTADO queda en la bitácora con el nombre del archivo.
 */
const marcar = B.conBoveda('', function (db, data, contexto, x) {
  { const e_ = Base.exigir_(contexto, 'REGISTRAR'); if (e_) return e_; }
  const estado = String((data && data.estado) || '');
  if (estado !== 'IMPORTADO' && estado !== 'DESCARTADO') return errorValidacion('estado', 'Estado no válido.');
  const d = db_();
  const r = d.prepare('SELECT id, tipo, nombre, estado FROM FIN_TRAIDOS WHERE id = ?').get(String((data && data.id) || ''));
  if (!r) return errorValidacion('id', 'Ese archivo ya no está guardado.');
  if (r.estado !== 'PENDIENTE') return { id: r.id, estado: r.estado, sin_cambio: true };
  const nota = String((data && data.nota) || (estado === 'IMPORTADO' ? 'nada nuevo' : '')).slice(0, 120);
  d.prepare('UPDATE FIN_TRAIDOS SET estado = ?, resuelto_en = ?, resuelto_por = ?, nota = ? WHERE id = ?').run(estado, new Date().toISOString(), x.nombre, nota, r.id);
  if (estado === 'DESCARTADO') x.registrar('DESCARTAR_TRAIDO', TIPOS[r.tipo] + ' · ' + r.nombre + (nota ? ' · ' + nota : ''));
  return { id: r.id, estado };
});

module.exports = { guardar_, marcarPorNombre_, pendientes_, limpiar_, lista, archivo, marcar, TIPOS, DIAS_RESUELTOS };
