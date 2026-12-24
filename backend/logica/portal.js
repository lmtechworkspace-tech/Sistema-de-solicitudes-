'use strict';

/**
 * portal.js — puerto de backend/intake/Portal.gs (login/logout/sesion/
 * cambiarPassword). Misma logica, mismos mensajes (la respuesta de usuario
 * inexistente y de clave mala es LA MISMA a proposito: no se filtra que
 * usuarios existen).
 *
 * Diferencias reales con el .gs (no cosmeticas, documentadas donde importan):
 *  - hash de contraseñas: scrypt en vez de SHA-256 iterado (ver
 *    passwordHash.js).
 *  - limite de intentos y sesiones: sin CacheService (ver sesiones.js).
 */

const { actualizarFilaPorId_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');
const Hash = require('./passwordHash');
const Sesiones = require('./sesiones');

function normalizarUsuario(usuario) {
  return String(usuario || '').trim().toLowerCase();
}

function parsearListaPortal(valor) {
  if (!valor) return [];
  if (Array.isArray(valor)) return valor;
  try {
    const lista = JSON.parse(valor);
    return Array.isArray(lista) ? lista : [];
  } catch (err) {
    return [];
  }
}

function buscarCuentaPorUsuario(db, usuario) {
  return leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL)
    .find((c) => normalizarUsuario(c.usuario) === usuario) || null;
}

// Relleno para cuando el usuario no existe: sin esto, Hash.coincide (scrypt,
// deliberadamente costoso) solo se calcula si la cuenta existe -- el tiempo
// de respuesta delataria qué usuarios existen aunque el MENSAJE de error sea
// igual a proposito (ver cabecera del archivo). Se calcula una sola vez al
// cargar el modulo, no en cada login.
const SALT_RELLENO_LOGIN = 'relleno-anti-timing-no-es-una-cuenta-real';
const HASH_RELLENO_LOGIN = Hash.hashPassword('relleno-sin-significado', SALT_RELLENO_LOGIN);

// Perfil que viaja al navegador: SOLO lo que el shell necesita. Nunca el
// hash ni la sal.
function perfilPublico(cuenta, db) {
  const perfil = {
    cuenta_id: cuenta.cuenta_id,
    usuario: cuenta.usuario,
    nombre: cuenta.nombre,
    cargo: cuenta.cargo,
    emails: parsearListaPortal(cuenta.emails),
    rol: cuenta.rol,
    modulos: parsearListaPortal(cuenta.modulos),
    empresa_id: cuenta.empresa_id,
    debe_cambiar_password: cuenta.debe_cambiar_password === true || cuenta.debe_cambiar_password === 'TRUE' || cuenta.debe_cambiar_password === 1,
    // Ver la nota de 'super_admin' en schema.js: viaja al frontend solo para
    // decidir si mostrar la UI (el gate real vive en el servidor, en cada
    // acción protegida -- ver resolverContextoPortal_ en router.js).
    super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1,
    // Los departamentos (módulos dep_*) que ve: los decide su lista en cada
    // área, no la cuenta (2026-10-03). Solo para pintar el menú: cada acción
    // vuelve a verificar el permiso en el servidor.
    departamentos: db ? departamentosDe_(db, cuenta) : [],
    // Las áreas donde es JEFATURA: su "Mi equipo" vive dentro de cada una y
    // el módulo suelto "Mi departamento" deja de mostrarse.
    jefatura_de: db ? jefaturaDe_(db, cuenta) : [],
    // Solicitudes, etapa 2: los departamentos en cuya lista está (su cola de
    // pedidos aparece en la Bandeja aunque la cuenta no tenga ese módulo).
    colas_solicitudes: db ? colasDe_(db, cuenta) : []
  };
  // Finanzas (2026-10-06): el campo solo viaja a la lista fija de la bóveda;
  // para el resto ni aparece. Solo pinta el menú: cada acción de Finanzas lo
  // vuelve a verificar en el servidor.
  if (db && finanzasDe_(db, cuenta)) perfil.finanzas = true;
  // Credenciales (2026-10-07): igual que Finanzas -- super admin o con acceso a alguna categoría.
  if (db && credencialesDe_(db, cuenta)) perfil.credenciales = true;
  // Portal de clientes (2026-10-07): super admin o con permiso (solo pinta el menú).
  if (db && portalClientesDe_(db, cuenta)) perfil.portal_clientes = true;
  // Asistente SIGSO (2026-11-11): ADM, super admin o módulo `asistente` (solo pinta el botón;
  // el servidor lo vuelve a verificar en cada pregunta).
  if (asistenteDe_(cuenta)) perfil.asistente = true;
  // % de cumplimiento de jefaturas (2026-12-14): quien está en el módulo, el Director, sus
  // administradores (o un ADM mientras no haya ninguno). Solo pinta el menú.
  if (db && cumplimientoDe_(db, cuenta)) perfil.cumplimiento_jefaturas = true;
  // Departamento de Plataformas (19-12-2026): su equipo, las jefaturas y Gerencia. Solo pinta el menú.
  if (db && deptoPlataformasDe_(db, cuenta)) perfil.depto_plataformas = true;
  // Control de trabajadores (22-12-2026): entrada propia en el menú para su equipo. Solo pinta el menú.
  if (db && controlTrabajadoresDe_(db, cuenta)) perfil.control_trabajadores = true;
  // 23-12-2026: lo que se le quitó a esta persona. El menú lo resta al final y el router lo hace cumplir.
  const ocultos = require('./modulosOcultos').ocultosDe_(cuenta);
  if (ocultos.length) {
    perfil.modulos_ocultos = ocultos;
    perfil.modulos = perfil.modulos.filter((m) => ocultos.indexOf(m) === -1);
  }
  return perfil;
}
function contextoDe_(cuenta) {
  return {
    email: parsearListaPortal(cuenta.emails)[0] || '',
    rol: cuenta.rol === 'SOLICITANTE' ? 'DEV' : cuenta.rol,
    modulos: parsearListaPortal(cuenta.modulos)
  };
}
// require tardío: controlInterno carga Calidad/Prestaciones, que no hacen falta para el login.
function departamentosDe_(db, cuenta) { return require('./controlInterno').modulosDeDepartamento_(db, contextoDe_(cuenta)); }
function colasDe_(db, cuenta) { try { return require('./serviciosSolicitud').colasDe_(db, contextoDe_(cuenta)); } catch (e) { return []; } }
function finanzasDe_(db, cuenta) { try { return require('./finanzasBoveda').tieneAcceso(db, { cuenta_id: cuenta.cuenta_id, email: parsearListaPortal(cuenta.emails)[0] || '' }); } catch (e) { return false; } }
function credencialesDe_(db, cuenta) { try { return require('./credenciales').tieneAcceso(db, { cuenta_id: cuenta.cuenta_id, super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1 }); } catch (e) { return false; } }
function portalClientesDe_(db, cuenta) { try { return require('./portalClientes').tieneAcceso(db, { email: parsearListaPortal(cuenta.emails)[0] || '', super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1 }); } catch (e) { return false; } }
function cumplimientoDe_(db, cuenta) {
  try {
    return require('./cumplimientoJefaturas').accesoMenu_(db, Object.assign(contextoDe_(cuenta), { emails: parsearListaPortal(cuenta.emails), super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1 }));
  } catch (e) { return false; }
}
function deptoPlataformasDe_(db, cuenta) {
  try {
    return require('./deptoPlataformas').veDeptoPropio_(db, Object.assign(contextoDe_(cuenta), { emails: parsearListaPortal(cuenta.emails), super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1 }));
  } catch (e) { return false; }
}
function controlTrabajadoresDe_(db, cuenta) {
  try {
    return !!require('./migracionTrabajadores').ve_(db, Object.assign(contextoDe_(cuenta), { emails: parsearListaPortal(cuenta.emails), super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1 }));
  } catch (e) { return false; }
}
function asistenteDe_(cuenta) {
  try {
    return require('./asistente').puedeUsar(Object.assign(contextoDe_(cuenta), { super_admin: cuenta.super_admin === true || cuenta.super_admin === 'TRUE' || cuenta.super_admin === 1 }));
  } catch (e) { return false; }
}
function jefaturaDe_(db, cuenta) { return require('./controlInterno').jefaturaDeDepartamentos_(db, contextoDe_(cuenta)); }

function login(db, data, ip) {
  const usuario = normalizarUsuario(data.usuario);
  const password = String(data.password || '');
  if (!usuario || !password) {
    return errorValidacion('usuario', 'Indica tu usuario y contraseña.');
  }

  if (Sesiones.loginBloqueado(usuario, ip)) {
    return errorForbidden('Demasiados intentos fallidos. Espera 10 minutos e intenta de nuevo.');
  }

  const cuenta = buscarCuentaPorUsuario(db, usuario);
  // Hash.coincide corre SIEMPRE, exista o no la cuenta -- de lo contrario el
  // costo del scrypt (solo pagado cuando hay cuenta real) delataria por
  // tiempo lo que RN-030/el mensaje generico ya se cuidan de no delatar.
  const passwordCoincide = Hash.coincide(
    password,
    cuenta ? cuenta.salt : SALT_RELLENO_LOGIN,
    cuenta ? cuenta.hash_password : HASH_RELLENO_LOGIN
  );
  const hashCorrecto = cuenta && Sesiones.esCuentaActiva(cuenta) && passwordCoincide;

  if (!hashCorrecto) {
    Sesiones.registrarIntentoFallido(usuario, ip);
    return errorForbidden('Usuario o contraseña incorrectos.');
  }

  Sesiones.limpiarIntentos(usuario, ip);
  const token = Sesiones.crearSesion(db, cuenta.cuenta_id);
  actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', cuenta.cuenta_id, {
    ultimo_acceso: new Date().toISOString()
  });

  return { token: token, cuenta: perfilPublico(cuenta, db) };
}

function logout(db, data) {
  if (data.token) Sesiones.revocarSesion(db, data.token);
  return { ok: true };
}

function sesion(db, data) {
  const cuenta = Sesiones.resolverCuentaPorToken(db, data.token);
  if (!cuenta) return errorForbidden('Sesion invalida o expirada. Ingresa de nuevo.');
  return { cuenta: perfilPublico(cuenta, db) };
}

function cambiarPassword(db, data) {
  const cuenta = Sesiones.resolverCuentaPorToken(db, data.token);
  if (!cuenta) return errorForbidden('Sesion invalida o expirada. Ingresa de nuevo.');
  if (!Hash.coincide(String(data.password_actual || ''), cuenta.salt, cuenta.hash_password)) {
    return errorForbidden('La contraseña actual no es correcta.');
  }
  const nueva = String(data.password_nueva || '');
  if (nueva.length < 8) {
    return errorValidacion('password_nueva', 'La contraseña nueva debe tener al menos 8 caracteres.');
  }
  if (nueva === String(data.password_actual)) {
    return errorValidacion('password_nueva', 'La contraseña nueva debe ser distinta de la actual.');
  }

  const salt = Hash.generarSalt();
  // Clave nueva y cierre de las otras sesiones juntos: o pasan los dos o ninguno.
  db.exec('BEGIN');
  try {
    actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', cuenta.cuenta_id, {
      salt: salt,
      hash_password: Hash.hashPassword(nueva, salt),
      debe_cambiar_password: false
    });
    // Auditoría Codex 2026-10-08 (hallazgo 3): otra sesión abierta con la clave
    // vieja (otro equipo, alguien que la conocía) queda fuera; esta sigue.
    Sesiones.revocarOtrasSesiones(db, cuenta.cuenta_id, data.token);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { ok: true };
}

module.exports = { login, logout, sesion, cambiarPassword, perfilPublico, parsearListaPortal, normalizarUsuario };
