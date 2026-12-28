'use strict';

/**
 * cuentasPortal.js — puerto de backend/backoffice/CuentasPortal.gs. Solo
 * Admin gestiona cuentas (sin auto-registro: grupo chico y conocido).
 *
 * No se porta generar_enlace (enlace magico, v5.2): es una comodidad de
 * adopcion sobre el mismo mecanismo de sesiones ya portado (Sesiones.
 * crearEnlaceMagico existe y podria conectarse cuando haga falta), no una
 * pieza que bloquee el resto del modulo.
 */

const { agregarFila_, actualizarFilaPorId_, eliminarFilasPorId_, leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS, asegurarDirectorioPersonas_ } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');
const Hash = require('./passwordHash');
const Sesiones = require('./sesiones');
const { parsearListaPortal, normalizarUsuario } = require('./portal');

// Plantilla de modulos por rol (§2.3). Solo aplica al CREAR la cuenta (o al
// resetear modulos): despues manda la lista por cuenta.
//
// NO hay un rol COORDINADOR (retirado 2026-09-19, documento "Arquitectura
// de Accesos"): nunca fue un gate real -- el acceso real a coordinar la
// pausa de una empresa lo decide el roster PAUSAS_COORDINADORES (por
// email, en pausas.js), no este mapa. El rol solo prellenaba modulos, que
// hoy tampoco se aplica server-side (ver router.js) -- mantenerlo sugeria
// una proteccion que nunca existio. Para dar de alta a quien coordina una
// pausa: crear su cuenta con el rol que corresponda (DEV/ANA/...) y
// agregarla al roster de Pausas por separado, que es el paso que de
// verdad importa.
// 'oficina' (2026-11-26): la Oficina virtual va en todos los roles por defecto;
// el Admin la puede quitar o poner a mano por cuenta.
const MODULOS_POR_ROL = {
  SOLICITANTE: ['nueva_solicitud', 'mis_solicitudes', 'mi_trabajo', 'oficina'],
  DEV: ['nueva_solicitud', 'mis_solicitudes', 'bandeja', 'mi_trabajo', 'oficina'],
  ANA: ['nueva_solicitud', 'mis_solicitudes', 'bandeja', 'mi_trabajo', 'oficina'],
  GERENCIA: ['nueva_solicitud', 'mis_solicitudes', 'gerencia', 'mi_trabajo', 'oficina'],
  JEFATURA: ['nueva_solicitud', 'mis_solicitudes', 'jefatura', 'mi_trabajo', 'oficina'],
  ADM: ['nueva_solicitud', 'mis_solicitudes', 'bandeja', 'gerencia', 'jefatura', 'administracion', 'pausas', 'pausas_coordinacion', 'mi_trabajo', 'proyectos', 'calidad', 'control_interno', 'oficina']
};

// 'hompy' (2026-10-06): no va en ningún rol por defecto; se asigna a mano a quien lleva a la mascota.
// 'asistente' (2026-11-11): el Asistente SIGSO con IA; ADM y super admin lo tienen siempre (asistente.js).
const MODULOS_VALIDOS = ['nueva_solicitud', 'mis_solicitudes', 'bandeja', 'gerencia', 'jefatura', 'administracion', 'pausas', 'pausas_coordinacion', 'mi_trabajo', 'proyectos', 'calidad', 'control_interno', 'hompy', 'asistente', 'oficina', 'podcast', 'respaldo_documental', 'checklist'];

// 2026-12-27: el usuario puede ser también un correo (pedido del dueño).
const ES_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function usuarioValido_(u) { return /^[a-z0-9._-]{3,30}$/.test(u) || (u.length <= 120 && ES_CORREO.test(u)); }

function leerCuentas(db) {
  return leerFilas_(db, 'CUENTAS_PORTAL', COLUMNAS.CUENTAS_PORTAL);
}

function buscarCuenta(db, cuentaId) {
  return leerCuentas(db).find((c) => c.cuenta_id === cuentaId) || null;
}

function esActivaCuenta_(c) {
  return c.activo === true || c.activo === 'TRUE' || c.activo === 1;
}

// RN-030 (misma regla que auth.js sobre USUARIOS, portada acá porque
// CUENTAS_PORTAL -- no USUARIOS -- es la tabla que de verdad gatea el
// login hoy): no puede quedar una empresa con menos de 2 Administradores
// activos. Se valida antes de desactivar, degradar de rol o eliminar un
// Admin.
function quedariaSinRolAdmin_(db, cuenta) {
  const otrosAdminsActivos = leerCuentas(db).filter((c) =>
    c.cuenta_id !== cuenta.cuenta_id && c.empresa_id === cuenta.empresa_id &&
    c.rol === 'ADM' && esActivaCuenta_(c)
  );
  return otrosAdminsActivos.length < 1;
}

function normalizarEmails(emails) {
  const lista = Array.isArray(emails) ? emails : String(emails || '').split(/[,;\n]/);
  const vistos = {};
  return lista
    .map((e) => String(e).trim().toLowerCase())
    .filter((e) => {
      if (!e || vistos[e] || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return false;
      vistos[e] = true;
      return true;
    });
}

function validarModulos(modulos) {
  if (modulos === undefined || modulos === null || modulos === '') return null;
  const lista = Array.isArray(modulos) ? modulos : parsearListaPortal(modulos);
  const validos = lista.filter((m) => MODULOS_VALIDOS.indexOf(m) !== -1);
  return validos.length === lista.length && validos.length > 0 ? validos : null;
}

function listar(db, data, contexto) {
  if (contexto.rol !== 'ADM') {
    return errorForbidden('Solo Admin puede gestionar cuentas de la plataforma.');
  }
  return {
    cuentas: leerCuentas(db).map((c) => ({
      // Nunca viajan hash ni sal, ni siquiera al Admin.
      cuenta_id: c.cuenta_id,
      usuario: c.usuario,
      nombre: c.nombre,
      cargo: c.cargo,
      emails: parsearListaPortal(c.emails),
      rol: c.rol,
      modulos: parsearListaPortal(c.modulos),
      empresa_id: c.empresa_id,
      activo: c.activo === true || c.activo === 'TRUE' || c.activo === 1,
      debe_cambiar_password: c.debe_cambiar_password === true || c.debe_cambiar_password === 'TRUE' || c.debe_cambiar_password === 1,
      ultimo_acceso: c.ultimo_acceso
    }))
  };
}

function gestionar(db, data, contexto) {
  if (contexto.rol !== 'ADM') {
    return errorForbidden('Solo Admin puede gestionar cuentas de la plataforma.');
  }
  switch (data.operacion) {
    case 'crear': return conCorreo_(db, data, recordar_(db, crear(db, data, contexto), contexto), 'nueva');
    case 'actualizar': return actualizar(db, data);
    case 'resetear_password': return conCorreo_(db, data, recordar_(db, resetearPassword(db, data), contexto), 'clave');
    case 'activar': return activar(db, data);
    case 'renombrar': return renombrar(db, data);
    case 'asignar_password': return recordar_(db, asignarPassword(db, data), contexto);
    case 'eliminar': return eliminar(db, data);
    default:
      return errorValidacion('operacion', 'Operacion invalida: ' + data.operacion);
  }
}

// 2026-12-27: la clave que pone la administración queda cifrada en Credenciales ›
// Claves de SIGSO (la ve solo el super admin) hasta que la persona la cambie.
function recordar_(db, r, contexto) {
  const clave = r && (r.password_temporal || r.password);
  if (clave) require('./credencialesPersonas').recordar(db, r.cuenta_id, clave, 'TEMPORAL', contexto.email);
  return r;
}

// 2026-12-04: si la administración lo pide (enviar_correo), las credenciales le
// llegan a la persona a su primer correo, con el botón para entrar. La clave
// igual se devuelve una vez, por si el correo no llega. Sin correo que mandar
// la respuesta sigue siendo inmediata (sin promesa), como siempre.
function conCorreo_(db, data, resultado, motivo) {
  if (!data.enviar_correo || !resultado || !resultado.password_temporal) return resultado;
  return enviarCredenciales_(db, resultado, motivo);
}
async function enviarCredenciales_(db, resultado, motivo) {
  const cuenta = buscarCuenta(db, resultado.cuenta_id);
  const destinatario = cuenta ? parsearListaPortal(cuenta.emails)[0] : '';
  let correo;
  try {
    correo = await require('./notificaciones').enviarCredencialesCuenta(db, {
      destinatario, nombre: cuenta && cuenta.nombre, usuario: resultado.usuario,
      clave: resultado.password_temporal, cargo: cuenta && cuenta.cargo, motivo,
      modulos: cuenta ? parsearListaPortal(cuenta.modulos) : []
    });
  } catch (err) {
    correo = { enviado: false, a: destinatario, motivo: 'error_envio' };
  }
  return Object.assign({}, resultado, { correo });
}

function crear(db, data, contexto) {
  const usuario = normalizarUsuario(data.usuario);
  if (!usuarioValido_(usuario)) {
    return errorValidacion('usuario', 'Usuario invalido: 3-30 caracteres, letras/numeros/punto/guion, o un correo.');
  }
  if (!data.nombre || !String(data.nombre).trim()) {
    return errorValidacion('nombre', 'Indica el nombre de la persona.');
  }
  const emails = normalizarEmails(data.emails);
  if (emails.length === 0) {
    return errorValidacion('emails', 'Indica al menos un correo asociado.');
  }
  const rol = data.rol || 'SOLICITANTE';
  if (!MODULOS_POR_ROL[rol]) {
    return errorValidacion('rol', 'Rol invalido: ' + rol);
  }
  if (leerCuentas(db).some((c) => normalizarUsuario(c.usuario) === usuario)) {
    return errorValidacion('usuario', 'Ya existe una cuenta con el usuario "' + usuario + '".');
  }

  const claveTemporal = data.password_temporal ? String(data.password_temporal) : Hash.generarClaveTemporal();
  if (claveTemporal.length < 8) {
    return errorValidacion('password_temporal', 'La clave temporal debe tener al menos 8 caracteres.');
  }

  const salt = Hash.generarSalt();
  const cuentaId = require('node:crypto').randomUUID();
  agregarFila_(db, 'CUENTAS_PORTAL', {
    cuenta_id: cuentaId,
    usuario: usuario,
    nombre: String(data.nombre).trim(),
    cargo: String(data.cargo || '').trim(),
    hash_password: Hash.hashPassword(claveTemporal, salt),
    salt: salt,
    emails: JSON.stringify(emails),
    rol: rol,
    modulos: JSON.stringify(validarModulos(data.modulos) || MODULOS_POR_ROL[rol]),
    empresa_id: data.empresa_id || '',
    activo: true,
    debe_cambiar_password: true,
    ultimo_acceso: '',
    creado_por: contexto.email
  });

  // Que se la pueda buscar y asignar de inmediato (selector de personas), sin
  // esperar al próximo arranque. La siembra es idempotente; si fallara, la
  // cuenta ya quedó creada y entra al directorio en el siguiente arranque.
  try { asegurarDirectorioPersonas_(db); } catch (err) { console.error('[directorio] siembra tras crear cuenta:', err && err.message); }

  // La clave temporal se devuelve UNA sola vez, para que el Admin la
  // entregue en persona/WhatsApp. La cuenta guarda solo su hash; la copia
  // cifrada vive en la bóveda de Credenciales (ver recordar_).
  return { cuenta_id: cuentaId, usuario: usuario, password_temporal: claveTemporal };
}

function actualizar(db, data) {
  const cuenta = buscarCuenta(db, data.cuenta_id);
  if (!cuenta) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');

  const cambios = {};
  if (data.nombre !== undefined) cambios.nombre = String(data.nombre).trim();
  if (data.cargo !== undefined) cambios.cargo = String(data.cargo).trim();
  if (data.empresa_id !== undefined) cambios.empresa_id = data.empresa_id;
  if (data.rol !== undefined) {
    if (!MODULOS_POR_ROL[data.rol]) return errorValidacion('rol', 'Rol invalido: ' + data.rol);
    if (cuenta.rol === 'ADM' && data.rol !== 'ADM' && quedariaSinRolAdmin_(db, cuenta)) {
      return errorValidacion('rol', 'No se puede aplicar: quedaria menos de 2 Administradores activos en ' + cuenta.empresa_id + ' (RN-030).');
    }
    cambios.rol = data.rol;
  }
  if (data.emails !== undefined) {
    const emails = normalizarEmails(data.emails);
    if (emails.length === 0) return errorValidacion('emails', 'La cuenta debe conservar al menos un correo.');
    // La identidad de sesion (contexto.email, ver router.js) sale siempre
    // de emails[0]. Si el Admin reordena los correos y el PRIMERO cambia,
    // cualquier notificacion ya encolada con el emails[0] VIEJO quedaba
    // huerfana para siempre: sincronizar/marcarLeida (notificacionesApp.js)
    // la buscan por el emails[0] NUEVO, que nunca coincide con lo que se
    // encolo. Se migran las pendientes al nuevo emails[0].
    const emailViejo = parsearListaPortal(cuenta.emails)[0] || '';
    const emailNuevo = emails[0];
    if (emailViejo && emailNuevo && emailViejo !== emailNuevo) {
      leerFilas_(db, 'NOTIFICACIONES_APP', COLUMNAS.NOTIFICACIONES_APP)
        .filter((n) => n.destinatario_email === emailViejo)
        .forEach((n) => actualizarFilaPorId_(db, 'NOTIFICACIONES_APP', 'notif_id', n.notif_id, { destinatario_email: emailNuevo }));
    }
    cambios.emails = JSON.stringify(emails);
  }
  if (data.modulos !== undefined) {
    const modulos = validarModulos(data.modulos);
    if (!modulos) return errorValidacion('modulos', 'Lista de modulos invalida. Validos: ' + MODULOS_VALIDOS.join(', '));
    cambios.modulos = JSON.stringify(modulos);
  }
  actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', data.cuenta_id, cambios);
  return { cuenta_id: data.cuenta_id, actualizado: Object.keys(cambios) };
}

// Auditoría Codex 2026-10-08 (hallazgo 3): una clave puesta por la administración
// cierra TODAS las sesiones de esa cuenta (igual que la recuperación por correo):
// quien seguía dentro con la clave vieja queda fuera. Juntos o nada.
function cambiarClaveYCerrarSesiones_(db, cuentaId, cambios) {
  db.exec('BEGIN');
  try {
    actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', cuentaId, cambios);
    Sesiones.revocarSesionesDeCuenta(db, cuentaId);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function resetearPassword(db, data) {
  const cuenta = buscarCuenta(db, data.cuenta_id);
  if (!cuenta) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');
  const claveTemporal = Hash.generarClaveTemporal();
  const salt = Hash.generarSalt();
  cambiarClaveYCerrarSesiones_(db, data.cuenta_id, {
    salt: salt,
    hash_password: Hash.hashPassword(claveTemporal, salt),
    debe_cambiar_password: true
  });
  return { cuenta_id: data.cuenta_id, usuario: cuenta.usuario, password_temporal: claveTemporal };
}

function activar(db, data) {
  const cuenta = buscarCuenta(db, data.cuenta_id);
  if (!cuenta) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');
  const vaAQuedarInactiva = data.activo === false;
  if (vaAQuedarInactiva && cuenta.rol === 'ADM' && quedariaSinRolAdmin_(db, cuenta)) {
    return errorValidacion('activo', 'No se puede desactivar: quedaria menos de 2 Administradores activos en ' + cuenta.empresa_id + ' (RN-030).');
  }
  actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', data.cuenta_id, { activo: data.activo !== false });
  return { cuenta_id: data.cuenta_id, activo: data.activo !== false };
}

function renombrar(db, data) {
  const cuenta = buscarCuenta(db, data.cuenta_id);
  if (!cuenta) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');
  const nuevoUsuario = normalizarUsuario(data.usuario);
  if (!usuarioValido_(nuevoUsuario)) {
    return errorValidacion('usuario', 'Usuario invalido: 3-30 caracteres, letras/numeros/punto/guion, o un correo.');
  }
  const enUso = leerCuentas(db).some((c) => c.cuenta_id !== data.cuenta_id && normalizarUsuario(c.usuario) === nuevoUsuario);
  if (enUso) return errorValidacion('usuario', 'Ya existe una cuenta con el usuario "' + nuevoUsuario + '".');
  actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', data.cuenta_id, { usuario: nuevoUsuario });
  return { cuenta_id: data.cuenta_id, usuario: nuevoUsuario };
}

function asignarPassword(db, data) { return ponerClave_(db, data, true); }
/** La persona puede seguir usándola: no se le pide cambiarla al entrar. Solo desde credencialesPersonas.js. */
function asignarClaveFija(db, data) { return ponerClave_(db, data, false); }
function ponerClave_(db, data, debeCambiar) {
  const cuenta = buscarCuenta(db, data.cuenta_id);
  if (!cuenta) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');
  const password = String(data.password || '');
  if (password.length < 8) return errorValidacion('password', 'La clave debe tener al menos 8 caracteres.');
  const salt = Hash.generarSalt();
  cambiarClaveYCerrarSesiones_(db, data.cuenta_id, {
    salt: salt,
    hash_password: Hash.hashPassword(password, salt),
    debe_cambiar_password: debeCambiar
  });
  return { cuenta_id: data.cuenta_id, usuario: cuenta.usuario, password: password };
}

/** Por qué una cuenta no puede usar su correo como usuario ('' = sí puede). */
function impedimentoCorreo_(cuenta, cuentas) {
  if (!esActivaCuenta_(cuenta)) return 'Cuenta desactivada';
  const correo = normalizarUsuario(parsearListaPortal(cuenta.emails)[0]);
  if (!correo) return 'No tiene correo';
  if (!usuarioValido_(correo) || correo.length < 8) return 'Su correo no sirve como clave';
  const choca = cuentas.some((c) => c.cuenta_id !== cuenta.cuenta_id &&
    (normalizarUsuario(c.usuario) === correo || normalizarUsuario(parsearListaPortal(c.emails)[0]) === correo));
  return choca ? 'Otra cuenta usa el mismo correo' : '';
}

/**
 * El correo de cada persona pasa a ser su usuario y su clave (2026-12-27, para la
 * partida; después cada una puede cambiarla). Todas o ninguna, y se cierran sus
 * sesiones. Solo desde credencialesPersonas.js, que deja fuera al super admin.
 */
function correoComoAcceso(db, ids) {
  const cuentas = leerCuentas(db);
  const lista = cuentas.filter((c) => ids.indexOf(String(c.cuenta_id)) !== -1);
  const mala = lista.find((c) => impedimentoCorreo_(c, cuentas));
  if (mala) return errorValidacion('cuenta_ids', mala.nombre + ': ' + impedimentoCorreo_(mala, cuentas).toLowerCase() + '. No se cambió nada.');
  const cambios = lista.map((c) => {
    const correo = normalizarUsuario(parsearListaPortal(c.emails)[0]), salt = Hash.generarSalt();
    return { cuenta_id: c.cuenta_id, nombre: c.nombre, correo, fila: { usuario: correo, salt, hash_password: Hash.hashPassword(correo, salt), debe_cambiar_password: false } };
  });
  db.exec('BEGIN');
  try {
    cambios.forEach((x) => {
      actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', x.cuenta_id, x.fila);
      Sesiones.revocarSesionesDeCuenta(db, x.cuenta_id);
    });
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { aplicadas: cambios.map((x) => ({ cuenta_id: x.cuenta_id, nombre: x.nombre, correo: x.correo })) };
}

function eliminar(db, data) {
  const cuenta = buscarCuenta(db, data.cuenta_id);
  if (!cuenta) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');
  if (cuenta.rol === 'ADM' && quedariaSinRolAdmin_(db, cuenta)) {
    return errorValidacion('cuenta_id', 'No se puede eliminar: quedaria menos de 2 Administradores activos en ' + cuenta.empresa_id + ' (RN-030).');
  }
  eliminarFilasPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', data.cuenta_id);
  eliminarFilasPorId_(db, 'SESIONES_PORTAL', 'cuenta_id', data.cuenta_id);
  return { cuenta_id: data.cuenta_id, usuario: cuenta.usuario, eliminada: true };
}

module.exports = { listar, gestionar, asignarClaveFija, correoComoAcceso, impedimentoCorreo_, MODULOS_POR_ROL, MODULOS_VALIDOS };
