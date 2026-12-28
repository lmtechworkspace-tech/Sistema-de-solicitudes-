'use strict';

/**
 * avisosTelefono.js — los avisos de SIGSO en el celular y el computador del
 * personal, aunque SIGSO esté cerrado (2026-12-28).
 *
 * Por qué: la campana solo se enteraba de algo con SIGSO abierto (el navegador
 * pregunta cada 2,5 minutos) y en Android la alerta ni siquiera se podía
 * mostrar. Esto entrega el mismo aviso de la campana por Web Push, con el
 * motor que ya usaba el portal del contratista (portalPush.js).
 *
 * Reglas:
 *  - Se avisa lo mismo que cae en la campana (notificacionesApp.encolarLote),
 *    a los equipos donde esa persona activó los avisos.
 *  - Cada equipo queda atado a SU sesión: si la sesión se cierra, vence o se
 *    revoca (cambio de clave, cuenta desactivada), ese equipo deja de recibir.
 *    Así un computador compartido no muestra avisos de quien ya salió.
 *  - Lo de las bóvedas (Finanzas, Credenciales) sale sin contenido: el aviso
 *    se ve con el teléfono bloqueado.
 *  - Un aviso nunca frena ni rompe lo que lo originó.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion } = require('./errores');
const Push = require('./portalPush');
const Sesiones = require('./sesiones');

const TABLA = 'AVISOS_EQUIPOS';
const MODULOS_RESERVADOS = ['finanzas', 'credenciales'];

function leer_(db) { return leerFilas_(db, TABLA, COLUMNAS[TABLA]); }
function v_(x) { return x === true || x === 'TRUE' || x === 1 || x === 'true'; }
function norm_(e) { return String(e || '').trim().toLowerCase(); }
function huella_(token) { return crypto.createHash('sha256').update(String(token || '')).digest('hex'); }

/** Equipos que hoy deben recibir los avisos de estos correos. */
function equiposDe_(db, correos) {
  const activos = leer_(db).filter((s) => v_(s.activa) && correos.has(norm_(s.usuario_email)));
  if (!activos.length) return [];
  const vivas = Sesiones.sesionesVivas(db); // huella del token -> cuenta_id
  return activos.filter((s) => vivas.get(s.sesion_huella) === s.cuenta_id);
}

function contenido_(n) {
  const base = { tag: n.notif_id, modulo: n.modulo_id || '' };
  if (MODULOS_RESERVADOS.indexOf(String(n.modulo_id || '')) !== -1) {
    return Object.assign(base, { titulo: 'SIGSO', cuerpo: 'Tienes un aviso nuevo. Ábrelo para verlo.' });
  }
  return Object.assign(base, { titulo: String(n.titulo || 'SIGSO').slice(0, 80), cuerpo: String(n.mensaje || '').slice(0, 200) });
}

/** filas: las recién agregadas a NOTIFICACIONES_APP. Devuelve la promesa (útil en pruebas); nunca lanza. */
async function avisar(db, filas) {
  try {
    const equipos = equiposDe_(db, new Set(filas.map((n) => norm_(n.destinatario_email))));
    if (!equipos.length) return { enviados: 0 };
    const envios = [];
    filas.forEach((n) => {
      // Un aviso que ya venció no sirve: el servicio no lo guarda más que su propia vida.
      const ttl = Math.max(60, Math.floor((new Date(n.expira_en).getTime() - Date.now()) / 1000));
      equipos.filter((s) => norm_(s.usuario_email) === norm_(n.destinatario_email))
        .forEach((s) => envios.push(Push.enviar_(db, s, contenido_(n), { tabla: TABLA, ttl })));
    });
    const rs = await Promise.all(envios.map((p) => p.catch(() => ({ ok: false }))));
    return { enviados: rs.filter((r) => r.ok).length };
  } catch (err) { console.error('aviso al equipo:', err); return { enviados: 0 }; }
}

// ---------------------------------------------------------------- acciones de la persona
/** La llave para suscribirse y si la persona ya tiene SIGSO con avisos en un celular (para no pedírselo de nuevo). */
function clave(db, data, contexto) {
  const celular = equiposDe_(db, new Set([norm_(contexto.email)])).some((s) => s.dispositivo === 'Android' || s.dispositivo === 'iPhone');
  return { publica: Push.clave(db).publica, celular };
}

/** Se llama al activar y en cada ingreso: así el equipo queda atado a la sesión actual. */
function suscribir(db, data, contexto) {
  const s = Push.leerSuscripcion_(data);
  if (!s) return errorValidacion('suscripcion', 'Este navegador no permite avisos.');
  const fila = {
    cuenta_id: contexto.cuenta_id, usuario_email: norm_(contexto.email), sesion_huella: huella_(data.portal_token),
    p256dh: s.p256dh, auth: s.auth, dispositivo: String(data.dispositivo || '').slice(0, 120), activa: true, fallos: 0
  };
  const previa = leer_(db).find((x) => x.endpoint === s.endpoint);
  // El navegador ya dio de baja esta suscripción (404/410 o fallas seguidas): reactivarla no
  // sirve, los avisos no llegarían. El equipo tiene que sacar una nueva.
  if (previa && !v_(previa.activa) && Number(previa.fallos) > 0) return { ok: true, renovar: true };
  if (previa) actualizarFilaPorId_(db, TABLA, 'suscripcion_id', previa.suscripcion_id, fila);
  else agregarFila_(db, TABLA, Object.assign({ suscripcion_id: crypto.randomUUID(), endpoint: s.endpoint, creada: new Date().toISOString(), ultimo_envio: '', ultimo_ok: '' }, fila));
  return { ok: true };
}

function propio_(db, data, contexto) {
  const endpoint = String((data && data.endpoint) || '');
  return leer_(db).find((x) => x.endpoint === endpoint && x.cuenta_id === contexto.cuenta_id && v_(x.activa));
}

function quitar(db, data, contexto) {
  const s = propio_(db, data, contexto);
  if (s) actualizarFilaPorId_(db, TABLA, 'suscripcion_id', s.suscripcion_id, { activa: false, fallos: 0 });
  return { ok: true };
}

/** «Probar»: llega solo a este equipo. */
async function probar(db, data, contexto) {
  const s = propio_(db, data, contexto);
  if (!s) return errorValidacion('endpoint', 'Primero activa los avisos en este equipo.');
  const r = await Push.enviar_(db, s, { titulo: 'Avisos activados', cuerpo: 'Así te llegarán los avisos de SIGSO, aunque lo tengas cerrado.', tag: 'prueba' }, { tabla: TABLA });
  return r.ok ? { ok: true } : errorValidacion('endpoint', 'El aviso de prueba no salió. Inténtalo de nuevo en un rato.');
}

module.exports = { avisar, clave, suscribir, quitar, probar, huella_ };
