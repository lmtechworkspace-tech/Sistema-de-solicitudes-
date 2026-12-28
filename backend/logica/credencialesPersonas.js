'use strict';

/**
 * credencialesPersonas.js — usuario y clave de SIGSO de cada persona (2026-12-27).
 *
 * Pedido del dueño: varias veces al mes le piden la clave y tenía que cambiarla
 * cada vez, porque la cuenta guarda solo un hash (no se puede leer de vuelta).
 *
 * Aquí se guarda, CIFRADA en la bóveda de Credenciales, la clave que PONE LA
 * ADMINISTRACIÓN (asignada aquí, o temporal desde Personas y accesos). La que
 * elige cada persona nunca se guarda: apenas la cambia, la copia de aquí deja de
 * servir y se borra. Se nota sin enganchar cada camino de cambio: toda clave
 * nueva estrena `salt`, así que si el de la cuenta ya no es el anotado, cambió.
 *
 *  - Solo el super admin; para el resto la acción «no existe» (404).
 *  - Ver o asignar exige la bóveda abierta (código del teléfono) y queda en la bitácora.
 *  - Las cuentas super admin no se guardan ni se asignan desde aquí.
 */

const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion } = require('./errores');
const Hash = require('./passwordHash');
const C = require('./credenciales');

const ORIGENES = ['ASIGNADA', 'TEMPORAL'];

function si_(v) { return v === true || v === 'TRUE' || v === 1; }
function cuentas_(db) { return leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL).filter((c) => !si_(c.super_admin)); }
function correo_(c) { const l = C.json_(c.emails, []); return Array.isArray(l) ? String(l[0] || '') : ''; }

/** Tras poner una clave a una cuenta. Nunca lanza: si la bóveda no está, la cuenta igual quedó con su clave. */
function recordar(db, cuentaId, clave, origen, por) {
  try {
    if (!C.llave_()) return false;
    const c = cuentas_(db).find((x) => String(x.cuenta_id) === String(cuentaId));
    if (!c || !Hash.coincide(String(clave), c.salt, c.hash_password)) return false;
    C.dbCred().prepare('INSERT INTO CRED_PERSONAS (cuenta_id, secreto, salt_cuenta, origen, puesta_por, puesta_en) VALUES (?,?,?,?,?,?) ON CONFLICT(cuenta_id) DO UPDATE SET secreto = excluded.secreto, salt_cuenta = excluded.salt_cuenta, origen = excluded.origen, puesta_por = excluded.puesta_por, puesta_en = excluded.puesta_en, avisada_en = \'\'')
      .run(String(c.cuenta_id), C.cifrar(String(clave)), String(c.salt), ORIGENES.indexOf(origen) !== -1 ? origen : 'TEMPORAL', String(por || ''), new Date().toISOString());
    return true;
  } catch (e) { console.error('[credenciales] no se pudo guardar la clave de la persona:', e && e.message); return false; }
}

/** Borra las copias que ya no sirven: la persona cambió su clave o la cuenta ya no está. */
function depurar_(db, lista) {
  const d = C.dbCred(), porId = new Map(lista.map((c) => [String(c.cuenta_id), c]));
  d.prepare('SELECT cuenta_id, secreto, salt_cuenta FROM CRED_PERSONAS').all().forEach((f) => {
    const c = porId.get(f.cuenta_id);
    if (!c) d.prepare('DELETE FROM CRED_PERSONAS WHERE cuenta_id = ?').run(f.cuenta_id);
    else if (f.secreto && f.salt_cuenta !== String(c.salt)) d.prepare("UPDATE CRED_PERSONAS SET secreto = NULL, salt_cuenta = '' WHERE cuenta_id = ?").run(f.cuenta_id);
  });
}

/** ASIGNADA o TEMPORAL: se puede ver. PROPIA: la eligió la persona. SIN_GUARDAR: es anterior a este apartado. */
function publica_(c, f, todas) {
  const visible = !!(f && f.secreto);
  return {
    cuenta_id: String(c.cuenta_id), nombre: c.nombre || '', cargo: c.cargo || '', usuario: c.usuario || '', correo: correo_(c),
    es_admin: c.rol === 'ADM', correo_impide: require('./cuentasPortal').impedimentoCorreo_(c, todas),
    correo_es_usuario: !!correo_(c) && correo_(c).toLowerCase() === String(c.usuario || '').toLowerCase(),
    activo: si_(c.activo), ultimo_acceso: c.ultimo_acceso || '',
    estado: visible ? f.origen : f ? 'PROPIA' : 'SIN_GUARDAR',
    puesta_en: visible ? f.puesta_en : '', puesta_por: visible ? f.puesta_por || '' : '',
    avisada_en: visible ? f.avisada_en || '' : ''
  };
}

/** La lista, sin claves. */
function datos(db, data, contexto) {
  if (!contexto || !contexto.cuenta_id || contexto.super_admin !== true) return C.NO_ENCONTRADO;
  const lista = cuentas_(db);
  depurar_(db, lista);
  const todas = leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL);
  const filas = new Map(C.dbCred().prepare('SELECT * FROM CRED_PERSONAS').all().map((f) => [f.cuenta_id, f]));
  return { personas: lista.map((c) => publica_(c, filas.get(String(c.cuenta_id)), todas)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) };
}

function soloDueno_(fn) {
  const conBoveda = C.conBoveda(fn);
  return (db, data, contexto) => (contexto && contexto.super_admin === true ? conBoveda(db, data, contexto) : C.NO_ENCONTRADO);
}

const verClave = soloDueno_(function (db, data, contexto, x) {
  const lista = cuentas_(db), c = lista.find((p) => String(p.cuenta_id) === String(data.cuenta_id || ''));
  if (!c) return errorValidacion('cuenta_id', 'Esa cuenta ya no existe.');
  depurar_(db, lista);
  const f = C.dbCred().prepare('SELECT * FROM CRED_PERSONAS WHERE cuenta_id = ?').get(String(c.cuenta_id));
  if (!f || !f.secreto) return errorValidacion('cuenta_id', (c.nombre || 'La persona') + ' cambió su clave y ya no se puede ver. Asígnale una nueva.');
  const clave = C.descifrar(f.secreto);
  x.registrar('VER_CLAVE_PERSONA', { credencial_id: String(c.cuenta_id), detalle: c.nombre + ' · ' + c.usuario });
  return { usuario: c.usuario, clave, estado: f.origen };
});

/** Pone una clave que la persona puede seguir usando (no se le obliga a cambiarla) y la deja guardada. */
const asignar = soloDueno_(function (db, data, contexto, x) {
  const c = cuentas_(db).find((p) => String(p.cuenta_id) === String(data.cuenta_id || ''));
  if (!c) return errorValidacion('cuenta_id', 'Esa cuenta no existe o no se maneja desde aquí.');
  if (!si_(c.activo)) return errorValidacion('cuenta_id', 'Esa cuenta está desactivada. Actívala primero en Personas y accesos.');
  const clave = String(data.clave || '').trim() || Hash.generarClaveTemporal();
  if (clave.length > 100) return errorValidacion('clave', 'La clave es demasiado larga.');
  const r = require('./cuentasPortal').asignarClaveFija(db, { cuenta_id: c.cuenta_id, password: clave });
  if (r._validationError) return r;
  const guardada = recordar(db, c.cuenta_id, clave, 'ASIGNADA', x.nombre);
  x.registrar('ASIGNAR_CLAVE_PERSONA', { credencial_id: String(c.cuenta_id), detalle: c.nombre + ' · ' + c.usuario });
  return { usuario: c.usuario, clave, guardada, estado: 'ASIGNADA' };
});

/** El correo como usuario y clave de las personas elegidas. El super admin nunca entra (cuentas_ lo deja fuera). */
const usarCorreo = soloDueno_(function (db, data, contexto, x) {
  const pedidas = Array.isArray(data.cuenta_ids) ? data.cuenta_ids.map(String) : [];
  const propias = new Set(cuentas_(db).map((c) => String(c.cuenta_id)));
  if (!pedidas.length) return errorValidacion('cuenta_ids', 'Elige al menos una persona.');
  if (pedidas.some((id) => !propias.has(id))) return errorValidacion('cuenta_ids', 'Una de las cuentas no existe o no se maneja desde aquí.');
  const r = require('./cuentasPortal').correoComoAcceso(db, pedidas);
  if (r._validationError) return r;
  r.aplicadas.forEach((p) => {
    recordar(db, p.cuenta_id, p.correo, 'ASIGNADA', x.nombre);
    x.registrar('CORREO_COMO_CLAVE', { credencial_id: String(p.cuenta_id), detalle: p.nombre });
  });
  return { aplicadas: r.aplicadas.length };
});

/** Le manda a la persona, a su correo principal, el usuario y la clave que están guardados aquí. Uno por llamada. */
const enviarAcceso = soloDueno_(async function (db, data, contexto, x) {
  const lista = cuentas_(db), c = lista.find((p) => String(p.cuenta_id) === String(data.cuenta_id || ''));
  if (!c) return errorValidacion('cuenta_id', 'Esa cuenta no existe o no se maneja desde aquí.');
  if (!si_(c.activo)) return errorValidacion('cuenta_id', 'Esa cuenta está desactivada.');
  if (!correo_(c)) return errorValidacion('cuenta_id', 'No tiene correo en su ficha.');
  depurar_(db, lista);
  const f = C.dbCred().prepare('SELECT * FROM CRED_PERSONAS WHERE cuenta_id = ?').get(String(c.cuenta_id));
  if (!f || !f.secreto) return errorValidacion('cuenta_id', 'Su clave no está guardada aquí: asígnale una primero.');
  const r = await require('./notificaciones').enviarAcceso(db, { cuentaId: String(c.cuenta_id), destinatario: correo_(c), nombre: c.nombre, usuario: c.usuario, clave: C.descifrar(f.secreto) });
  if (!r.enviado) return errorValidacion('cuenta_id', r.motivo === 'error_envio' ? 'El servicio de correo no lo aceptó.' : 'El correo no pudo salir.');
  C.dbCred().prepare('UPDATE CRED_PERSONAS SET avisada_en = ? WHERE cuenta_id = ? AND salt_cuenta = ?').run(new Date().toISOString(), String(c.cuenta_id), String(f.salt_cuenta));
  x.registrar('ENVIAR_ACCESO_PERSONA', { credencial_id: String(c.cuenta_id), detalle: c.nombre + ' · ' + correo_(c) });
  return { enviado: true, correo: correo_(c) };
});

module.exports = { datos, verClave, asignar, usarCorreo, enviarAcceso, recordar };
