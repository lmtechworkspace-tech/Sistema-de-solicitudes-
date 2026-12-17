'use strict';

/**
 * usoModulos.js — a qué módulo entra cada persona (17-12-2026, propuesta «Uso de SIGSO»,
 * documentacion/uso-y-videos/; decisiones D3-A y D5-A).
 *
 * Una fila por persona, módulo y día (USO_MODULOS): cuántas veces lo abrió y cuántos
 * segundos tuvo la pantalla a la vista (si la pestaña queda olvidada en segundo plano, no
 * suma). NO guarda qué se escribe ni qué datos se miran: solo módulo, día, visitas y tiempo.
 * La persona lo sabe: Mi perfil lo dice (D5-A).
 *
 * El registro es de mejor esfuerzo: si falla, la pantalla sigue (el navegador no reintenta).
 * La tabla crece ~25 personas × ~10 módulos por día: se lee y escribe por SQL directo con
 * índice en uso_id (determinista: persona|módulo|día), sin recorrer toda la tabla.
 */

const crypto = require('node:crypto');
const { agregarFila_ } = require('../db/sqliteRepo');

const MAX_SEGUNDOS_POR_LLAMADA = 120; // el navegador avisa cada 60 s; más es un error o un abuso
const indexados = new WeakSet();

function correo_(v) { return String(v || '').trim().toLowerCase(); }
function hoyChile_(ahora) {
  // El día de la persona (Chile), no el UTC del servidor.
  return new Date(ahora || Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
}
function idDe_(email, modulo, fecha) {
  return 'U-' + crypto.createHash('sha1').update(email + '|' + modulo + '|' + fecha).digest('hex').slice(0, 20);
}
function asegurarIndice_(db) {
  if (indexados.has(db)) return;
  try { db.exec('CREATE INDEX IF NOT EXISTS "idx_uso_modulos_id" ON "USO_MODULOS" ("uso_id")'); } catch (err) { /* sin tabla: se crea al arrancar */ }
  indexados.add(db);
}
function moduloValido_(v) {
  const m = String(v || '').trim().toLowerCase();
  return /^[a-z0-9_-]{2,40}$/.test(m) ? m : '';
}

/** Suma una visita y/o segundos al módulo de hoy de quien llama. */
function registrar(db, data, contexto) {
  if (!contexto || !contexto.email) return { _forbidden: true, message: 'Ingresa a SIGSO.' };
  const modulo = moduloValido_(data && data.modulo);
  if (!modulo) return { _validationError: true, message: 'Módulo no válido.' };
  const visitas = data && data.visita ? 1 : 0;
  const segundos = Math.max(0, Math.min(MAX_SEGUNDOS_POR_LLAMADA, Math.round(Number(data && data.segundos) || 0)));
  if (!visitas && !segundos) return { registrado: false };
  asegurarIndice_(db);
  const email = correo_(contexto.email);
  const ahora = new Date();
  const fecha = hoyChile_(ahora);
  const id = idDe_(email, modulo, fecha);
  const fila = db.prepare('SELECT "visitas", "segundos" FROM "USO_MODULOS" WHERE "uso_id" = ?').get(JSON.stringify(id));
  if (!fila) {
    agregarFila_(db, 'USO_MODULOS', {
      uso_id: id, usuario_email: email, cuenta_id: String(contexto.cuenta_id || ''), modulo, fecha,
      visitas, segundos, primera: ahora.toISOString(), ultima: ahora.toISOString()
    });
  } else {
    const v = (Number(JSON.parse(fila.visitas)) || 0) + visitas;
    const s = (Number(JSON.parse(fila.segundos)) || 0) + segundos;
    db.prepare('UPDATE "USO_MODULOS" SET "visitas" = ?, "segundos" = ?, "ultima" = ? WHERE "uso_id" = ?')
      .run(JSON.stringify(v), JSON.stringify(s), JSON.stringify(ahora.toISOString()), JSON.stringify(id));
  }
  return { registrado: true };
}

module.exports = { registrar, hoyChile_, MAX_SEGUNDOS_POR_LLAMADA };
