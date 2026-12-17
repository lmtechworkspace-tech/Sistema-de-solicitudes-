'use strict';

/**
 * personasAccesos.js — Administración › «Personas y accesos» (E1.1 del
 * ordenamiento de SIGSO, aprobado por el dueño el 16-12-2026).
 *
 * Junta en UNA lectura lo que hoy está repartido: la cuenta (CUENTAS_PORTAL),
 * el RUT (DIRECTORIO_PERSONAS), la jefatura (JEFATURAS y, si no hay, la ficha
 * de Calidad SGC_PERSONAS.jefatura_email), el área y el acceso REAL de cada
 * persona en cada módulo, calculado con las MISMAS reglas que usa cada módulo
 * (no con la lista `modulos` de la cuenta, que casi nadie revisa).
 *
 * Solo lectura: E1.1 no cambia ningún permiso. Editar sigue pasando por las
 * acciones de siempre (gestionarCuentaPortal, gestionarJefatura). En E1.2 la
 * grilla pasa a ser la fuente; mientras tanto, esto es el espejo fiel.
 *
 * Niveles: 0 No ve · 1 Ve · 2 Edita · 3 Administra. `de` explica de dónde
 * sale cada nivel, para que el Admin sepa dónde se cambia hoy.
 */

const { leerFilas_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorForbidden } = require('./errores');
const { parsearListaPortal } = require('./portal');

// Orden y nombres = barra lateral (plataforma.js). 'editable' = hoy lo decide la
// lista de módulos de la cuenta, así que se cambia desde esta pantalla.
const MODULOS = [
  { id: 'mi_trabajo', grupo: 'Mi espacio' },
  { id: 'novedades', grupo: 'Mi espacio' },
  { id: 'cumplimiento_jefaturas', grupo: 'Gestión' },
  { id: 'proyectos', grupo: 'Gestión', editable: true },
  { id: 'calidad', grupo: 'Gestión', editable: true },
  { id: 'biblioteca', grupo: 'Gestión' },
  { id: 'pausas_coordinacion', grupo: 'Gestión', editable: true },
  { id: 'podcast', grupo: 'Comunicación', editable: true },
  { id: 'hompy', grupo: 'Comunicación', editable: true },
  { id: 'oficina', grupo: 'Comunicación', editable: true },
  { id: 'finanzas', grupo: 'Sistema' },
  { id: 'credenciales', grupo: 'Sistema' },
  { id: 'administracion', grupo: 'Sistema' }
];
// Los que todos tienen: no cuentan como «módulos propios».
const COMUNES = ['mi_trabajo', 'novedades', 'biblioteca', 'oficina'];

function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (e) { return []; } }
function si_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function activo_(v) { return v === undefined || v === null || v === '' || si_(v); }
function correo_(e) { return String(e || '').trim().toLowerCase(); }
function intentar_(fn, porDefecto) { try { return fn(); } catch (e) { return porDefecto; } }

function contextoDe_(c, emails) {
  return {
    email: emails[0] || '', emails: emails, cuenta_id: c.cuenta_id,
    rol: c.rol === 'SOLICITANTE' ? 'DEV' : c.rol, rol_origen: c.rol,
    modulos: parsearListaPortal(c.modulos), super_admin: si_(c.super_admin)
  };
}

// Acceso real por módulo. Cada regla replica (o llama a) la del módulo.
function accesos_(db, c, ctx, ayuda) {
  const mods = ctx.modulos, tiene = (m) => mods.indexOf(m) !== -1;
  const adm = ctx.rol === 'ADM', ger = ctx.rol === 'GERENCIA', mios = ayuda.correos(ctx.emails);
  const a = {};
  const pon = (id, n, de) => { a[id] = { n: n, de: de }; };

  pon('mi_trabajo', 2, 'Todos tienen Mi trabajo');
  pon('novedades', adm ? 3 : 1, adm ? 'Administrador de SIGSO' : 'Todos ven Novedades');

  const cmp = intentar_(() => ayuda.Cumplimiento.roles_(db, ctx), null);
  if (cmp && cmp.gestiona) pon('cumplimiento_jefaturas', 3, cmp.director ? 'Es el Director en el módulo' : 'Administrador del módulo (Ajustes)');
  else if (cmp && cmp.jefatura) pon('cumplimiento_jefaturas', 2, 'Jefatura en la lista del módulo');
  else if (cmp && cmp.persona) pon('cumplimiento_jefaturas', 1, 'Está en la lista de personas del módulo');
  else if (intentar_(() => ayuda.Cumplimiento.accesoMenu_(db, ctx), false)) pon('cumplimiento_jefaturas', 3, 'Administrador de SIGSO (el módulo aún no tiene administradores)');
  else pon('cumplimiento_jefaturas', 0, 'No está en la lista del módulo');

  if (adm) pon('proyectos', 3, 'Administrador de SIGSO');
  else if (tiene('proyectos')) pon('proyectos', ger ? 2 : 1, ger ? 'Gerencia: ve y edita todos' : 'Ve los proyectos donde es integrante');
  else pon('proyectos', 0, 'Sin el módulo en su cuenta');

  if (intentar_(() => ayuda.Calidad.gobiernaSgc_(db, ctx), false)) pon('calidad', 3, adm ? 'Administrador de SIGSO' : 'Rol de gestión en Calidad › Accesos');
  else if (tiene('calidad')) pon('calidad', 1, 'Módulo en su cuenta');
  else pon('calidad', 0, 'Sin el módulo en su cuenta');

  if (intentar_(() => ayuda.Biblioteca.administra_(db, ctx), false)) pon('biblioteca', 3, adm ? 'Administrador de SIGSO' : 'Gobierna Calidad o es de Marketing');
  else if (ayuda.platEquipo.some((e) => mios.has(correo_(e.usuario_email)))) pon('biblioteca', 2, 'Equipo del Departamento de Plataformas');
  else pon('biblioteca', 1, 'Todos ven Plataformas');

  if (adm) pon('pausas_coordinacion', 3, 'Administrador de SIGSO');
  else if (ayuda.coordinadoras.some((x) => mios.has(correo_(x.email)))) pon('pausas_coordinacion', 2, 'Coordinadora de pausas de su empresa');
  else if (tiene('pausas_coordinacion')) pon('pausas_coordinacion', 1, 'Módulo en su cuenta');
  else pon('pausas_coordinacion', 0, 'Sin el módulo en su cuenta');

  if (adm || ger) pon('podcast', adm ? 3 : 1, adm ? 'Administrador de SIGSO' : 'Gerencia lo ve siempre');
  else pon('podcast', tiene('podcast') ? 1 : 0, tiene('podcast') ? 'Módulo en su cuenta' : 'Sin el módulo en su cuenta');
  pon('hompy', tiene('hompy') ? 1 : 0, tiene('hompy') ? 'Módulo en su cuenta' : 'Sin el módulo en su cuenta');
  pon('oficina', tiene('oficina') ? 1 : 0, tiene('oficina') ? 'Módulo en su cuenta' : 'Sin el módulo en su cuenta');

  pon('finanzas', intentar_(() => ayuda.Finanzas.tieneAcceso(db, { cuenta_id: c.cuenta_id, email: ctx.email }), false) ? 2 : 0,
    'Lista de la bóveda de Finanzas (además pide su código al entrar)');
  if (ctx.super_admin) pon('credenciales', 3, 'Super admin');
  else if (intentar_(() => ayuda.Credenciales.tieneAcceso(db, ctx), false)) pon('credenciales', 1, 'Categorías asignadas en Credenciales');
  else pon('credenciales', 0, 'Sin categorías en Credenciales');

  pon('administracion', adm ? 3 : 0, adm ? 'Tipo de cuenta Administrador' : 'Solo administradores');
  return a;
}

function resumen(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') return errorForbidden('Solo un administrador ve Personas y accesos.');
  const cuentas = leer_(db, 'CUENTAS_PORTAL');
  const nombrePorCorreo = {};
  cuentas.forEach((c) => parsearListaPortal(c.emails).forEach((e) => { nombrePorCorreo[correo_(e)] = c.nombre || c.usuario; }));
  const jefaturas = leer_(db, 'JEFATURAS').filter((j) => activo_(j.activo));
  const fichasSgc = leer_(db, 'SGC_PERSONAS').filter((p) => activo_(p.activa));
  const areas = {};
  leer_(db, 'CAT_AREAS').forEach((x) => { areas[x.area_id] = x.nombre || x.area_id; });
  const cmpPersonas = leer_(db, 'CMP_PERSONAS').filter((p) => activo_(p.activo));
  const directorio = leer_(db, 'DIRECTORIO_PERSONAS');
  const ayuda = {
    correos: (lista) => new Set(lista.map(correo_)),
    platEquipo: leer_(db, 'PLAT_EQUIPO').filter((e) => si_(e.activo)),
    coordinadoras: leer_(db, 'PAUSAS_COORDINADORES').filter((x) => si_(x.activo)),
    Cumplimiento: intentar_(() => require('./cumplimientoJefaturas'), {}),
    Calidad: intentar_(() => require('./calidadSgc'), {}),
    Biblioteca: intentar_(() => require('./biblioteca'), {}),
    Finanzas: intentar_(() => require('./finanzasBoveda'), {}),
    Credenciales: intentar_(() => require('./credenciales'), {})
  };

  const personas = cuentas.map((c) => {
    const emails = parsearListaPortal(c.emails).map(correo_);
    const mios = new Set(emails);
    const ctx = contextoDe_(c, emails);
    const jef = jefaturas.find((j) => mios.has(correo_(j.subordinado_email)));
    const ficha = fichasSgc.find((p) => mios.has(correo_(p.usuario_email)));
    const cmp = cmpPersonas.find((p) => mios.has(correo_(p.persona_email)));
    const dir = directorio.find((d) => parsearListaPortal(d.emails).some((e) => mios.has(correo_(e))));
    let jefatura = null;
    if (jef) jefatura = { email: correo_(jef.jefe_email), nombre: nombrePorCorreo[correo_(jef.jefe_email)] || jef.jefe_email, de: 'Administración › Jefaturas', jefatura_id: jef.jefatura_id };
    else if (ficha && ficha.jefatura_email) jefatura = { email: correo_(ficha.jefatura_email), nombre: nombrePorCorreo[correo_(ficha.jefatura_email)] || ficha.jefatura_email, de: 'Ficha de Calidad › Personas' };
    const equipo = jefaturas.filter((j) => mios.has(correo_(j.jefe_email))).map((j) => nombrePorCorreo[correo_(j.subordinado_email)] || j.subordinado_email);
    const accesos = accesos_(db, c, ctx, ayuda);
    const propios = MODULOS.filter((m) => COMUNES.indexOf(m.id) === -1 && accesos[m.id].n > 0).length;
    const esActiva = si_(c.activo);
    return {
      cuenta_id: c.cuenta_id, usuario: c.usuario, nombre: c.nombre || c.usuario, cargo: c.cargo || '',
      emails: emails, rol: c.rol, empresa_id: c.empresa_id || '', activo: esActiva,
      debe_cambiar_password: si_(c.debe_cambiar_password), ultimo_acceso: c.ultimo_acceso || '',
      super_admin: si_(c.super_admin), modulos: ctx.modulos,
      rut: (dir && dir.rut) || (ficha && ficha.rut) || '',
      area: (cmp && cmp.area) || (ficha && (areas[ficha.area_id] || ficha.area_id)) || '',
      jefatura: jefatura, equipo: equipo,
      accesos: accesos, modulos_propios: propios,
      alertas: {
        sin_modulos: esActiva && propios === 0,
        sin_jefatura: esActiva && !jefatura && c.rol !== 'GERENCIA',
        nunca_entro: esActiva && !c.ultimo_acceso,
        clave_sin_usar: esActiva && si_(c.debe_cambiar_password)
      }
    };
  }).sort((x, y) => (y.activo - x.activo) || x.nombre.localeCompare(y.nombre, 'es'));

  return { personas: personas, modulos: MODULOS, comunes: COMUNES };
}

module.exports = { resumen, MODULOS, COMUNES };
