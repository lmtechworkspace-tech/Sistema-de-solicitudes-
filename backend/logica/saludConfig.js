'use strict';

/**
 * saludConfig.js — SIGSO v2, Módulo 7A: "Salud de la configuración"
 * (análisis y decisiones en documentacion/SIGSO-v2-hoja-de-ruta.md).
 *
 * Administración tenía 15 pantallas y ninguna decía qué estaba mal
 * configurado, aunque la configuración de una cosa depende de otra (una
 * jefatura necesita que el jefe tenga cuenta Y el módulo; la lista de pausas
 * necesita cuenta Y módulo…). Aquí se revisa todo junto y, para los casos
 * simples, se ofrece un arreglo que el administrador confirma (decisión del
 * dueño). Los que requieren criterio llevan a la pantalla correspondiente.
 *
 * Solo ADM. Los arreglos pasan por las MISMAS funciones que usan las
 * pantallas de Administración (CuentasPortal.gestionar, Pausas.gestionar-
 * Trabajador): mismas validaciones y reglas (p. ej. RN-030).
 */

const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { parsearListaPortal } = require('./portal');
const CuentasPortal = require('./cuentasPortal');
const Pausas = require('./pausas');
const Auth = require('./auth');

const DIA = 86400000;

function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (e) { return []; } }
function intentar_(fn, porDefecto) { try { return fn(); } catch (e) { return porDefecto; } }
function v_(x) { return x === true || x === 'TRUE' || x === 1 || x === 'true'; }
function n_(e) { return String(e || '').trim().toLowerCase(); }

function contexto_(db) {
  const cuentas = leer_(db, 'CUENTAS_PORTAL').map((c) => Object.assign({}, c, {
    emailsL: parsearListaPortal(c.emails).map(n_), modulosL: parsearListaPortal(c.modulos), activa: v_(c.activo)
  }));
  const activas = cuentas.filter((c) => c.activa);
  const cuentaDe = (email) => activas.find((c) => c.emailsL.indexOf(n_(email)) !== -1) || null;
  return { cuentas, activas, cuentaDe };
}

function caso_(texto, extra) { return Object.assign({ texto: texto }, extra || {}); }

function revisar(db) {
  const ctx = contexto_(db);
  const ahora = Date.now();
  const checks = [];
  const add = (c) => { if (c.casos.length) checks.push(c); };

  // --- Accesos ---------------------------------------------------------------
  add({ id: 'claves_temporales', grupo: 'Accesos', severidad: 'alerta', ir: 'PERSONAS',
    titulo: 'Cuentas con clave temporal sin cambiar',
    explicacion: 'La persona todavía no fija su propia clave: o no ha entrado desde que se la dieron, o no terminó el cambio. Genera una nueva y entrégasela.',
    casos: ctx.activas.filter((c) => v_(c.debe_cambiar_password)).map((c) => caso_(c.nombre + ' — ' + (c.ultimo_acceso ? 'último acceso ' + String(c.ultimo_acceso).slice(0, 10) : 'nunca entró'), {
      cuenta_id: c.cuenta_id, arreglos: [{ tipo: 'resetear_clave', texto: 'Generar clave nueva', params: { cuenta_id: c.cuenta_id },
        confirmar: 'Se genera una clave temporal nueva para ' + c.nombre + ' (la anterior deja de servir). Te la mostraremos para que se la entregues.' }]
    })) });
  add({ id: 'sin_entrar', grupo: 'Accesos', severidad: 'info', ir: 'PERSONAS',
    titulo: 'Cuentas activas que no entran hace más de 30 días',
    explicacion: 'Revisa si la persona sigue en la empresa o si le cuesta entrar. Si ya no está, desactiva la cuenta.',
    casos: ctx.activas.filter((c) => c.ultimo_acceso && ahora - new Date(c.ultimo_acceso).getTime() > 30 * DIA && !v_(c.debe_cambiar_password))
      .map((c) => caso_(c.nombre + ' — último acceso ' + String(c.ultimo_acceso).slice(0, 10), { cuenta_id: c.cuenta_id })) });
  const porCorreo = {};
  ctx.activas.forEach((c) => c.emailsL.forEach((e) => { (porCorreo[e] = porCorreo[e] || []).push(c); }));
  add({ id: 'correos_repetidos', grupo: 'Accesos', severidad: 'critico', ir: 'CUENTAS_PORTAL',
    titulo: 'Un mismo correo en más de una cuenta activa',
    explicacion: 'SIGSO identifica a las personas por su correo: dos cuentas con el mismo correo mezclan su trabajo y sus avisos.',
    casos: Object.keys(porCorreo).filter((e) => porCorreo[e].length > 1).map((e) => caso_(e + ' — ' + porCorreo[e].map((c) => c.nombre).join(' / '))) });
  const legado = leer_(db, 'USUARIOS').filter((u) => v_(u.activo) && !ctx.cuentaDe(u.email));
  // E1.3: la pantalla «Usuarios (legado)» se retiró; lo que queda se apaga desde aquí.
  add({ id: 'legado_sin_cuenta', grupo: 'Accesos', severidad: 'alerta', ir: 'PERSONAS',
    titulo: 'Personas del sistema antiguo sin cuenta en la plataforma',
    explicacion: 'Siguen activas en el registro antiguo (acceso con Google), así que aparecen para elegirlas en equipos y avisos, pero no pueden entrar. Si trabajan aquí, créales su ficha en Personas y accesos; si no, apágalas.',
    casos: legado.map((u) => caso_((u.nombre || u.email) + ' <' + u.email + '>', { arreglos: [{ tipo: 'apagar_legado', texto: 'Apagar en el registro antiguo', params: { email: u.email },
      confirmar: 'Se desactiva a ' + (u.nombre || u.email) + ' en el registro antiguo: deja de aparecer para elegirla. Su historial no se borra.' }] })) });
  const tiposViejos = { ANA: 'Gestor/Analista', SOLICITANTE: 'Solicitante', JEFATURA: 'Jefatura' };
  add({ id: 'tipo_cuenta_antiguo', grupo: 'Accesos', severidad: 'info', ir: 'PERSONAS',
    titulo: 'Cuentas con un tipo antiguo',
    explicacion: 'Desde E1 hay 3 tipos de cuenta: Personal, Gerencia y Administrador. Estas ya funcionan como Personal; dejarlas así ordena los listados y no cambia lo que ven.',
    casos: ctx.activas.filter((c) => tiposViejos[c.rol]).map((c) => caso_(c.nombre + ' — hoy «' + tiposViejos[c.rol] + '»', { cuenta_id: c.cuenta_id,
      arreglos: [{ tipo: 'tipo_personal', texto: 'Dejar como Personal', params: { cuenta_id: c.cuenta_id }, confirmar: 'La cuenta de ' + c.nombre + ' queda de tipo Personal. Sus módulos y accesos no cambian.' }] })) });

  // --- Jefaturas -----------------------------------------------------------------
  // E1.3: la jefatura se define en la ficha (Personas y accesos); «Mi departamento» se retiró,
  // así que ya no se revisa quién tiene ese módulo.
  const jefaturas = leer_(db, 'JEFATURAS').filter((j) => v_(j.activo));
  const jefeSinCuenta = [], subSinCuenta = [];
  jefaturas.forEach((j) => {
    if (!ctx.cuentaDe(j.jefe_email)) jefeSinCuenta.push(caso_(j.jefe_email + ' (equipo: ' + j.subordinado_email + ')'));
    if (!ctx.cuentaDe(j.subordinado_email)) subSinCuenta.push(caso_(j.subordinado_email + ' (jefe: ' + j.jefe_email + ')'));
  });
  add({ id: 'jefe_sin_cuenta', grupo: 'Jefaturas', severidad: 'critico', ir: 'PERSONAS', titulo: 'Jefaturas cuyo jefe no tiene cuenta activa',
    explicacion: 'Nadie ve ese equipo. Abre la ficha de cada persona del equipo y elige su jefatura de nuevo.', casos: jefeSinCuenta });
  add({ id: 'subordinado_sin_cuenta', grupo: 'Jefaturas', severidad: 'info', ir: 'PERSONAS', titulo: 'Personas en un equipo sin cuenta activa',
    explicacion: 'El jefe verá a esa persona siempre sin actividad.', casos: subSinCuenta });
  // La ficha de Calidad también anota jefaturas: si el correo no es de nadie, esa persona queda sin jefe real.
  const conJefatura = {};
  jefaturas.forEach((j) => { conJefatura[n_(j.subordinado_email)] = true; });
  add({ id: 'jefatura_ficha_sin_cuenta', grupo: 'Jefaturas', severidad: 'alerta', ir: 'PERSONAS', titulo: 'Jefatura anotada en Calidad que no es ninguna cuenta',
    explicacion: 'La ficha de Calidad dice que su jefatura es un correo que no corresponde a ninguna cuenta activa: aparece como un correo suelto y esa persona no queda en ningún equipo. Elige su jefatura en la ficha.',
    casos: leer_(db, 'SGC_PERSONAS').filter((p) => (p.activa === undefined || p.activa === '' || v_(p.activa)) && String(p.jefatura_email || '').trim() &&
      !conJefatura[n_(p.usuario_email)] && !ctx.cuentaDe(p.jefatura_email) && ctx.cuentaDe(p.usuario_email))
      .map((p) => { const c = ctx.cuentaDe(p.usuario_email); return caso_(c.nombre + ' — jefatura anotada: ' + p.jefatura_email, { cuenta_id: c.cuenta_id }); }) });

  // --- Personas (E1.3: las mismas alertas que muestra Personas y accesos) -------------
  const personas = intentar_(() => require('./personasAccesos').resumen(db, {}, { rol: 'ADM' }).personas, []);
  add({ id: 'sin_jefatura', grupo: 'Personas', severidad: 'alerta', ir: 'PERSONAS', titulo: 'Personas sin jefatura',
    explicacion: 'No aparecen en ningún equipo: su jefatura no las ve en Mi trabajo ni en Cumplimiento. Elige su jefatura en la ficha.',
    casos: personas.filter((p) => p.alertas.sin_jefatura).map((p) => caso_(p.nombre + (p.cargo ? ' — ' + p.cargo : ''), { cuenta_id: p.cuenta_id })) });
  add({ id: 'sin_modulos', grupo: 'Personas', severidad: 'alerta', ir: 'PERSONAS', titulo: 'Personas sin módulos propios',
    explicacion: 'Solo ven Inicio, Mi trabajo y Novedades. Aplícales una plantilla de cargo en la pestaña Accesos de su ficha.',
    casos: personas.filter((p) => p.alertas.sin_modulos).map((p) => caso_(p.nombre + (p.cargo ? ' — ' + p.cargo : ''), { cuenta_id: p.cuenta_id })) });

  // --- Pausas activas -------------------------------------------------------------
  const empresasPausas = leer_(db, 'PAUSAS_CONFIG').filter((c) => v_(c.activo)).map((c) => String(c.empresa_id));
  const roster = leer_(db, 'PAUSAS_TRABAJADORES').filter((t) => v_(t.activo));
  const enLista = (c) => roster.some((t) => c.emailsL.indexOf(n_(t.email)) !== -1);
  add({ id: 'lista_sin_cuenta', grupo: 'Pausas activas', severidad: 'alerta', ir: 'PAUSAS', titulo: 'En la lista de pausas sin cuenta activa',
    explicacion: 'No pueden declarar su participación: siempre salen "sin registro".',
    casos: roster.filter((t) => !ctx.cuentaDe(t.email)).map((t) => caso_((t.nombre || t.email) + ' <' + t.email + '>')) });
  add({ id: 'lista_sin_modulo', grupo: 'Pausas activas', severidad: 'alerta', ir: 'CUENTAS_PORTAL', titulo: 'En la lista de pausas sin el módulo Pausas activas',
    explicacion: 'Están en la lista pero no ven la pantalla para declarar.',
    casos: roster.map((t) => ctx.cuentaDe(t.email)).filter((c, i, arr) => c && c.modulosL.indexOf('pausas') === -1 && arr.indexOf(c) === i)
      .map((c) => caso_(c.nombre, { cuenta_id: c.cuenta_id, arreglos: [{ tipo: 'dar_modulo', texto: 'Darle Pausas activas', params: { cuenta_id: c.cuenta_id, modulo: 'pausas' },
        confirmar: 'Se agrega el módulo "Pausas activas" a la cuenta de ' + c.nombre + '.' }] })) });
  add({ id: 'modulo_pausas_fuera_lista', grupo: 'Pausas activas', severidad: 'alerta', ir: 'PAUSAS', titulo: 'Con el módulo Pausas activas pero fuera de la lista',
    explicacion: 'Ven "no estás en la lista": o se agregan a la lista de su empresa, o se les quita el módulo.',
    casos: ctx.activas.filter((c) => c.modulosL.indexOf('pausas') !== -1 && !enLista(c)).map((c) => {
      const arreglos = [];
      if (empresasPausas.indexOf(String(c.empresa_id)) !== -1) {
        arreglos.push({ tipo: 'agregar_lista_pausas', texto: 'Agregar a la lista de ' + c.empresa_id, params: { cuenta_id: c.cuenta_id },
          confirmar: 'Se agrega a ' + c.nombre + ' a la lista de pausas de ' + c.empresa_id + ' (' + c.emailsL[0] + ').' });
      }
      arreglos.push({ tipo: 'quitar_modulo', texto: 'Quitarle el módulo', params: { cuenta_id: c.cuenta_id, modulo: 'pausas' },
        confirmar: 'Se quita el módulo "Pausas activas" de la cuenta de ' + c.nombre + '.' });
      return caso_(c.nombre + ' (' + (c.empresa_id || 'sin empresa') + ')', { cuenta_id: c.cuenta_id, arreglos: arreglos });
    }) });
  add({ id: 'coordinador_sin_modulo', grupo: 'Pausas activas', severidad: 'alerta', ir: 'CUENTAS_PORTAL', titulo: 'Coordinadores de pausas sin el módulo Coordinación',
    explicacion: 'Están registrados como coordinadores pero no pueden operar la pausa.',
    casos: leer_(db, 'PAUSAS_COORDINADORES').filter((k) => v_(k.activo)).map((k) => ({ k: k, c: ctx.cuentaDe(k.email) }))
      .filter((x) => x.c && x.c.modulosL.indexOf('pausas_coordinacion') === -1)
      .map((x) => caso_(x.c.nombre, { cuenta_id: x.c.cuenta_id, arreglos: [{ tipo: 'dar_modulo', texto: 'Darle Coordinación de pausas', params: { cuenta_id: x.c.cuenta_id, modulo: 'pausas_coordinacion' },
        confirmar: 'Se agrega el módulo "Coordinación de pausas" a la cuenta de ' + x.c.nombre + '.' }] })) });

  // --- Datos -----------------------------------------------------------------------
  // E1.3: Solicitudes se retiró (16-12-2026): ya no se revisan sus datos de plantilla.
  add({ id: 'areas_sin_responsable', grupo: 'Datos', severidad: 'info', ir: 'AREA', titulo: 'Áreas activas sin responsable',
    explicacion: 'Lo que se publica o se pide a esas áreas no tiene a quién llegar.',
    casos: leer_(db, 'CAT_AREAS').filter((a) => v_(a.activo) && !String(a.responsable_email || '').trim()).map((a) => caso_(a.nombre)) });

  // --- Avisos (2026-10-06) ------------------------------------------------------
  // Una solicitud a Soporte de plataformas no le llegó a Leo: los correos no
  // salían desde el 18-sep y él no entraba a SIGSO. Las dos cosas se ven aquí.
  const hace7 = ahora - 7 * DIA;
  const recientes = leer_(db, 'LOG_NOTIFICACIONES').filter((n) => n.canal === 'EMAIL' && new Date(n.timestamp).getTime() >= hace7);
  const fallidos = recientes.filter((n) => n.resultado === 'FALLIDO' || n.resultado === 'PENDIENTE_REINTENTO').length;
  const enviados = recientes.filter((n) => n.resultado === 'ENVIADO').length;
  if (fallidos) {
    const ultimo = leer_(db, 'LOG_SISTEMA').filter((l) => l.contexto === 'CORREO_ERROR')
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))[0];
    add({ id: 'correo_no_sale', grupo: 'Avisos', severidad: enviados ? 'alerta' : 'critico', ir: '',
      titulo: enviados ? 'Correos que no se pudieron enviar' : 'Los correos de SIGSO no están saliendo',
      explicacion: 'Los avisos por correo (solicitudes nuevas, derivaciones, novedades) no llegan. Suele ser la clave del servicio de correo (Resend) o el dominio sin verificar: revisa la configuración del servidor. Mientras tanto, los avisos siguen llegando a la campana de SIGSO.',
      casos: [caso_(fallidos + ' sin enviar y ' + enviados + ' enviados en los últimos 7 días' +
        (ultimo ? '. Último error (' + String(ultimo.timestamp).slice(0, 16).replace('T', ' ') + '): ' + ultimo.mensaje : '. El motivo se anotará con el próximo intento.'))] });
  }
  // E1.3: «receptores de solicitudes que no entran» salió con Solicitudes; quien no entra
  // ya lo dicen «Cuentas con clave temporal» y «no entran hace más de 30 días».

  const orden = { critico: 0, alerta: 1, info: 2 };
  checks.sort((a, b) => orden[a.severidad] - orden[b.severidad]);
  return {
    generado_en: new Date().toISOString(),
    resumen: {
      problemas: checks.reduce((s, c) => s + c.casos.length, 0),
      criticos: checks.filter((c) => c.severidad === 'critico').reduce((s, c) => s + c.casos.length, 0),
      con_arreglo: checks.reduce((s, c) => s + c.casos.filter((k) => k.arreglos && k.arreglos.length).length, 0),
      cuentas_activas: ctx.activas.length
    },
    checks: checks
  };
}

function getSalud(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') return { _forbidden: true, message: 'Solo un Administrador puede ver la salud de la configuración.' };
  return revisar(db);
}

// Arreglos en un clic: siempre por las funciones de las pantallas de
// Administración, con sus validaciones.
function arreglar(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') return { _forbidden: true, message: 'Solo un Administrador puede aplicar arreglos.' };
  const tipo = data && data.tipo, p = (data && data.params) || {};
  if (tipo === 'apagar_legado') {
    const u = leer_(db, 'USUARIOS').find((x) => n_(x.email) === n_(p.email));
    if (!u) return { _validationError: true, message: 'No está en el registro antiguo.' };
    return Auth.gestionarUsuario(db, { email: u.email, activo: false }, contexto);
  }
  const cuenta = CuentasPortal.listar(db, {}, contexto).cuentas.find((c) => c.cuenta_id === p.cuenta_id);
  if (!cuenta) return { _validationError: true, message: 'Cuenta no encontrada.' };
  if (tipo === 'resetear_clave') {
    return CuentasPortal.gestionar(db, { operacion: 'resetear_password', cuenta_id: cuenta.cuenta_id }, contexto);
  }
  if (tipo === 'dar_modulo' || tipo === 'quitar_modulo') {
    if (CuentasPortal.MODULOS_VALIDOS.indexOf(p.modulo) === -1) return { _validationError: true, message: 'Módulo inválido.' };
    const actuales = cuenta.modulos.slice();
    const nuevos = tipo === 'dar_modulo'
      ? (actuales.indexOf(p.modulo) === -1 ? actuales.concat([p.modulo]) : actuales)
      : actuales.filter((m) => m !== p.modulo);
    if (!nuevos.length) return { _validationError: true, message: 'La cuenta quedaría sin módulos: hazlo desde Cuentas plataforma.' };
    return CuentasPortal.gestionar(db, { operacion: 'actualizar', cuenta_id: cuenta.cuenta_id, modulos: nuevos }, contexto);
  }
  if (tipo === 'tipo_personal') {
    if (['ANA', 'SOLICITANTE', 'JEFATURA'].indexOf(cuenta.rol) === -1) return { _validationError: true, message: 'Esa cuenta no tiene un tipo antiguo.' };
    return CuentasPortal.gestionar(db, { operacion: 'actualizar', cuenta_id: cuenta.cuenta_id, rol: 'DEV' }, contexto);
  }
  if (tipo === 'agregar_lista_pausas') {
    if (!cuenta.empresa_id) return { _validationError: true, message: 'La cuenta no tiene empresa.' };
    return Pausas.gestionarTrabajador(db, { operacion: 'crear', empresa_id: cuenta.empresa_id, nombre: cuenta.nombre, email: cuenta.emails[0], cargo: cuenta.cargo || '' }, contexto);
  }
  return { _validationError: true, message: 'Arreglo desconocido.' };
}

module.exports = { getSalud, arreglar, revisar };
