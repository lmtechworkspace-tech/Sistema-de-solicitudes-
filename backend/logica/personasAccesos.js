'use strict';

/**
 * personasAccesos.js — Administración › «Personas y accesos» (E1 del
 * ordenamiento de SIGSO, aprobado por el dueño el 16-12-2026).
 *
 * E1.1 · resumen: junta en UNA lectura lo que hoy está repartido: la cuenta
 * (CUENTAS_PORTAL), el RUT (DIRECTORIO_PERSONAS), la jefatura (JEFATURAS y, si
 * no hay, la ficha de Calidad SGC_PERSONAS.jefatura_email), el área y el acceso
 * REAL de cada persona en cada módulo, calculado con las MISMAS reglas que usa
 * cada módulo.
 *
 * E1.2 · guardar: la grilla manda. Cambiar un nivel escribe EN LA FUENTE que el
 * módulo ya revisa en cada acción (la lista de módulos de la cuenta, el rol de
 * Calidad, el equipo de Plataformas, las coordinadoras de pausas, el tipo de
 * cuenta). Así el servidor de cada módulo hace cumplir el cambio desde el mismo
 * instante, sin una segunda verdad que se pueda desincronizar, y la grilla
 * nunca muestra algo que no pasa de verdad. Cada cambio queda en
 * ACCESOS_HISTORIAL.
 *
 * 23-12-2026 (dueño): TODO módulo de la barra se le puede quitar a una persona,
 * también los que tienen todos o los que da su rol. Donde el módulo no tiene una
 * fuente propia para quitarlo, se anota en `modulos_ocultos` de la cuenta
 * (modulosOcultos.js), que manda sobre lo demás y se cumple en el servidor.
 * También se pueden DAR Cumplimiento de jefaturas, Dpto. de Plataformas y
 * Control de trabajadores (se suma a la lista de cada uno).
 *
 * Lo único que no se DA desde aquí son las bóvedas (Finanzas y Credenciales):
 * tienen su propia lista y su segunda llave (E1-b). Quitarlas sí se puede.
 *
 * Niveles: 0 No ve · 1 Ve · 2 Edita · 3 Administra. `de` explica de dónde sale
 * el nivel; `op` son los niveles a los que se puede llevar desde la grilla
 * (vacío = se ve, pero se cambia en otro lado o no se cambia). `base` son los
 * niveles que cambia la fuente del módulo, sin contar el «quitar» general: las
 * plantillas de cargo solo mueven esos. `oculto` = se le quitó a esta persona.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorForbidden, errorValidacion } = require('./errores');
const { parsearListaPortal } = require('./portal');
const { OCULTABLES, ocultosDe_ } = require('./modulosOcultos');

// Orden y grupos = barra lateral (plataforma.js).
const MODULOS = [
  { id: 'mi_trabajo', grupo: 'Mi espacio' },
  { id: 'novedades', grupo: 'Mi espacio' },
  { id: 'reuniones', grupo: 'Gestión' },
  { id: 'cumplimiento_jefaturas', grupo: 'Gestión' },
  { id: 'checklist', grupo: 'Gestión' },
  { id: 'proyectos', grupo: 'Gestión' },
  { id: 'calidad', grupo: 'Gestión' },
  { id: 'depto_plataformas', grupo: 'Gestión' },
  { id: 'control_trabajadores', grupo: 'Gestión' },
  { id: 'biblioteca', grupo: 'Gestión' },
  { id: 'respaldo_documental', grupo: 'Gestión' },
  { id: 'pausas_coordinacion', grupo: 'Gestión' },
  { id: 'podcast', grupo: 'Comunicación' },
  { id: 'hompy', grupo: 'Comunicación' },
  { id: 'oficina', grupo: 'Comunicación' },
  { id: 'finanzas', grupo: 'Bóvedas' },
  { id: 'credenciales', grupo: 'Bóvedas' },
  { id: 'administracion', grupo: 'Sistema' }
];
// Los que todos tienen: no cuentan como «módulos propios».
const COMUNES = ['mi_trabajo', 'novedades', 'biblioteca', 'oficina', 'reuniones'];

function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (e) { return []; } }
function si_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function activo_(v) { return v === undefined || v === null || v === '' || si_(v); }
function correo_(e) { return String(e || '').trim().toLowerCase(); }
function intentar_(fn, porDefecto) { try { return fn(); } catch (e) { return porDefecto; } }
function fallo_(r) { return !r || r._forbidden || r._validationError || r._notFound || r.error; }

function contextoDe_(c, emails) {
  return {
    email: emails[0] || '', emails: emails, cuenta_id: c.cuenta_id,
    rol: c.rol === 'SOLICITANTE' ? 'DEV' : c.rol, rol_origen: c.rol,
    modulos: parsearListaPortal(c.modulos), super_admin: si_(c.super_admin)
  };
}
function ayuda_(db) {
  return {
    correos: (lista) => new Set(lista.map(correo_)),
    platEquipo: leer_(db, 'PLAT_EQUIPO').filter((e) => si_(e.activo)),
    coordinadoras: leer_(db, 'PAUSAS_COORDINADORES').filter((x) => si_(x.activo)),
    rolesSgc: leer_(db, 'SGC_ROLES').filter((r) => si_(r.activo)),
    Cumplimiento: intentar_(() => require('./cumplimientoJefaturas'), {}),
    Calidad: intentar_(() => require('./calidadSgc'), {}),
    Biblioteca: intentar_(() => require('./biblioteca'), {}),
    Depto: intentar_(() => require('./deptoPlataformas'), {}),
    Trabajadores: intentar_(() => require('./migracionTrabajadores'), {}),
    Finanzas: intentar_(() => require('./finanzasBoveda'), {}),
    Credenciales: intentar_(() => require('./credenciales'), {})
  };
}

// Acceso real por módulo. Cada regla replica (o llama a) la del módulo.
function accesosNaturales_(db, c, ctx, ayuda) {
  const mods = ctx.modulos, tiene = (m) => mods.indexOf(m) !== -1;
  const adm = ctx.rol === 'ADM', ger = ctx.rol === 'GERENCIA', mios = ayuda.correos(ctx.emails);
  const a = {};
  const pon = (id, n, de, op) => { a[id] = { n: n, de: de, op: op || [] }; };

  pon('mi_trabajo', 2, 'Todos tienen Mi trabajo');
  pon('novedades', adm ? 3 : 1, adm ? 'Administrador de SIGSO' : 'Todos ven Novedades');

  // E3-d (17-12-2026): Reuniones es de todos; crea y edita quien gestiona las minutas.
  const reu = intentar_(() => require('./minutas').permisos_(db, ctx), { gestiona: false, ve: false });
  if (reu.gestiona) pon('reuniones', 3, adm ? 'Administrador de SIGSO' : (ger ? 'Gerencia' : 'Encargado del SGC: crea y edita reuniones'));
  else pon('reuniones', 1, reu.ve ? 'Ve todas las reuniones (jefatura o ve todo el SGC)' : 'Ve las reuniones en que participa o tiene un acuerdo');

  const cmp = intentar_(() => ayuda.Cumplimiento.roles_(db, ctx), null);
  if (cmp && cmp.gestiona) pon('cumplimiento_jefaturas', 3, cmp.director ? 'Es el Director en el módulo' : 'Administrador del módulo (Ajustes)');
  else if (cmp && cmp.jefatura) pon('cumplimiento_jefaturas', 2, 'Jefatura en la lista del módulo', [1, 2]);
  else if (cmp && cmp.persona) pon('cumplimiento_jefaturas', 1, 'Está en la lista de personas del módulo', [1, 2]);
  else if (intentar_(() => ayuda.Cumplimiento.accesoMenu_(db, ctx), false)) pon('cumplimiento_jefaturas', 3, 'Administrador de SIGSO (el módulo aún no tiene administradores)');
  else pon('cumplimiento_jefaturas', 0, 'No está en la lista del módulo', ctx.email ? [0, 1, 2] : []);

  if (adm) pon('proyectos', 3, 'Administrador de SIGSO');
  else if (ger) pon('proyectos', tiene('proyectos') ? 2 : 0, tiene('proyectos') ? 'Gerencia: ve y edita todos' : 'Sin el módulo en su cuenta', [0, 2]);
  else pon('proyectos', tiene('proyectos') ? 1 : 0, tiene('proyectos') ? 'Ve los proyectos donde es integrante' : 'Sin el módulo en su cuenta', [0, 1]);

  if (adm || ger) pon('checklist', adm ? 3 : 2, adm ? 'Administrador de SIGSO' : 'Gerencia lo tiene siempre');
  else pon('checklist', tiene('checklist') ? 2 : 0, tiene('checklist') ? 'Módulo en su cuenta: marca y edita' : 'Sin el módulo en su cuenta', [0, 2]);

  const rolSgc = ayuda.rolesSgc.find((r) => mios.has(correo_(r.usuario_email)));
  if (adm) pon('calidad', 3, 'Administrador de SIGSO');
  else if (intentar_(() => ayuda.Calidad.gobiernaSgc_(db, ctx), false)) pon('calidad', 3, 'Encargado del SGC', [0, 1, 3]);
  else if (tiene('calidad')) pon('calidad', 1, 'Módulo en su cuenta' + (rolSgc ? ' · rol en Calidad: ' + rolSgc.rol_sgc : ''), [0, 1, 3]);
  else pon('calidad', 0, 'Sin el módulo en su cuenta', [0, 1, 3]);

  if (intentar_(() => ayuda.Biblioteca.administra_(db, ctx), false)) pon('biblioteca', 3, adm ? 'Administrador de SIGSO' : 'Gobierna Calidad o es de Marketing');
  else if (ayuda.platEquipo.some((e) => mios.has(correo_(e.usuario_email)))) pon('biblioteca', 2, 'Equipo del Departamento de Plataformas', [1, 2]);
  else pon('biblioteca', 1, 'Todos ven Plataformas', [1, 2]);

  const dep = intentar_(() => ayuda.Depto.acceso_(db, ctx), { ve: false });
  if (dep.ve) pon('depto_plataformas', dep.depto ? 3 : (dep.direccion ? 1 : 2), dep.rol === 'ADMIN' ? 'Administra la Biblioteca y el departamento' : dep.direccion ? 'Gerencia lo ve siempre' : dep.depto ? 'Encargada del departamento' : 'Está en el equipo del departamento');
  else pon('depto_plataformas', 0, 'No está en el equipo del departamento', ctx.email ? [0, 2] : []);

  const mt = intentar_(() => ayuda.Trabajadores.acceso_(db, ctx), { ve: false });
  if (mt.ve) pon('control_trabajadores', mt.sup ? 3 : 2, mt.sup ? 'Supervisión de la Migración GDE' : 'Revisa las empresas que tiene asignadas');
  else pon('control_trabajadores', 0, 'No está en el equipo de la Migración GDE', ctx.email ? [0, 2] : []);

  if (adm || ctx.super_admin) pon('respaldo_documental', 3, 'Administrador de SIGSO');
  else pon('respaldo_documental', tiene('respaldo_documental') ? 2 : 0, tiene('respaldo_documental') ? 'Módulo en su cuenta: pide documentos y los revisa' : 'Sin el módulo en su cuenta', [0, 2]);

  const opPausa = c.empresa_id ? [0, 1, 2] : [0, 1];
  if (adm) pon('pausas_coordinacion', 3, 'Administrador de SIGSO');
  else if (ayuda.coordinadoras.some((x) => mios.has(correo_(x.email)))) pon('pausas_coordinacion', 2, 'Coordinadora de pausas de su empresa', opPausa);
  else if (tiene('pausas_coordinacion')) pon('pausas_coordinacion', 1, 'Módulo en su cuenta', opPausa);
  else pon('pausas_coordinacion', 0, 'Sin el módulo en su cuenta', opPausa);

  if (adm || ger) pon('podcast', adm ? 3 : 1, adm ? 'Administrador de SIGSO' : 'Gerencia lo ve siempre');
  else pon('podcast', tiene('podcast') ? 1 : 0, tiene('podcast') ? 'Módulo en su cuenta' : 'Sin el módulo en su cuenta', [0, 1]);
  pon('hompy', tiene('hompy') ? 1 : 0, tiene('hompy') ? 'Módulo en su cuenta' : 'Sin el módulo en su cuenta', [0, 1]);
  pon('oficina', tiene('oficina') ? 1 : 0, tiene('oficina') ? 'Módulo en su cuenta' : 'Sin el módulo en su cuenta', [0, 1]);

  pon('finanzas', intentar_(() => ayuda.Finanzas.tieneAcceso(db, { cuenta_id: c.cuenta_id, email: ctx.email }), false) ? 2 : 0,
    'Lista de la bóveda de Finanzas (además pide su código al entrar)');
  if (ctx.super_admin) pon('credenciales', 3, 'Super admin');
  else if (intentar_(() => ayuda.Credenciales.tieneAcceso(db, ctx), false)) pon('credenciales', 1, 'Categorías asignadas en Credenciales');
  else pon('credenciales', 0, 'Sin categorías en Credenciales');

  pon('administracion', adm ? 3 : 0, adm ? 'Cuenta de tipo Administrador' : 'Solo administradores', [0, 3]);
  return a;
}
// Lo natural de cada módulo, menos lo que se le quitó a esta persona.
function accesos_(db, c, ctx, ayuda) {
  const a = accesosNaturales_(db, c, ctx, ayuda), ocultos = ocultosDe_(c);
  Object.keys(a).forEach((id) => {
    const x = a[id];
    x.base = x.op;
    if (OCULTABLES.indexOf(id) === -1) return;
    const niveles = x.op.concat(x.n > 0 ? [0, x.n] : []);
    x.op = [0, 1, 2, 3].filter((n) => niveles.indexOf(n) !== -1);
    if (ocultos.indexOf(id) === -1) return;
    x.oculto = true;
    x.de = 'Se le quitó a esta persona';
    x.n = 0;
  });
  return a;
}

function nombres_(cuentas) {
  const m = {};
  cuentas.forEach((c) => parsearListaPortal(c.emails).forEach((e) => { m[correo_(e)] = c.nombre || c.usuario; }));
  return m;
}

function personaDe_(db, c, ayuda, base) {
  const emails = parsearListaPortal(c.emails).map(correo_);
  const mios = new Set(emails);
  const ctx = contextoDe_(c, emails);
  const jef = base.jefaturas.find((j) => mios.has(correo_(j.subordinado_email)));
  const ficha = base.fichasSgc.find((p) => mios.has(correo_(p.usuario_email)));
  const cmp = base.cmpPersonas.find((p) => mios.has(correo_(p.persona_email)));
  const dir = base.directorio.find((d) => parsearListaPortal(d.emails).some((e) => mios.has(correo_(e))));
  let jefatura = null;
  if (jef) jefatura = { email: correo_(jef.jefe_email), nombre: base.nombrePorCorreo[correo_(jef.jefe_email)] || jef.jefe_email, de: 'su ficha (Personas y accesos)', jefatura_id: jef.jefatura_id };
  else if (ficha && ficha.jefatura_email) jefatura = { email: correo_(ficha.jefatura_email), nombre: base.nombrePorCorreo[correo_(ficha.jefatura_email)] || ficha.jefatura_email, de: 'Ficha de Calidad › Personas' };
  const equipo = base.jefaturas.filter((j) => mios.has(correo_(j.jefe_email))).map((j) => base.nombrePorCorreo[correo_(j.subordinado_email)] || j.subordinado_email);
  const accesos = accesos_(db, c, ctx, ayuda);
  const propios = MODULOS.filter((m) => COMUNES.indexOf(m.id) === -1 && accesos[m.id].n > 0).length;
  const esActiva = si_(c.activo);
  return {
    cuenta_id: c.cuenta_id, usuario: c.usuario, nombre: c.nombre || c.usuario, cargo: c.cargo || '',
    emails: emails, rol: c.rol, empresa_id: c.empresa_id || '', activo: esActiva,
    debe_cambiar_password: si_(c.debe_cambiar_password), ultimo_acceso: c.ultimo_acceso || '',
    super_admin: si_(c.super_admin), modulos: ctx.modulos,
    rut: (dir && dir.rut) || (ficha && ficha.rut) || '',
    area: (cmp && cmp.area) || (ficha && (base.areas[ficha.area_id] || ficha.area_id)) || '',
    jefatura: jefatura, equipo: equipo,
    accesos: accesos, modulos_propios: propios,
    alertas: {
      sin_modulos: esActiva && propios === 0,
      // Quien no tiene jefatura pero sí equipo es la cabeza de un área (p. ej. el Director): no es un problema.
      sin_jefatura: esActiva && !jefatura && c.rol !== 'GERENCIA' && !equipo.length,
      nunca_entro: esActiva && !c.ultimo_acceso,
      clave_sin_usar: esActiva && si_(c.debe_cambiar_password)
    }
  };
}
function base_(db, cuentas) {
  const areas = {};
  leer_(db, 'CAT_AREAS').forEach((x) => { areas[x.area_id] = x.nombre || x.area_id; });
  return {
    nombrePorCorreo: nombres_(cuentas),
    jefaturas: leer_(db, 'JEFATURAS').filter((j) => activo_(j.activo)),
    fichasSgc: leer_(db, 'SGC_PERSONAS').filter((p) => activo_(p.activa)),
    cmpPersonas: leer_(db, 'CMP_PERSONAS').filter((p) => activo_(p.activo)),
    directorio: leer_(db, 'DIRECTORIO_PERSONAS'),
    areas: areas
  };
}

function resumen(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') return errorForbidden('Solo un administrador ve Personas y accesos.');
  const cuentas = leer_(db, 'CUENTAS_PORTAL');
  const ayuda = ayuda_(db), base = base_(db, cuentas);
  const personas = cuentas.map((c) => personaDe_(db, c, ayuda, base))
    .sort((x, y) => (y.activo - x.activo) || x.nombre.localeCompare(y.nombre, 'es'));
  return { personas: personas, modulos: MODULOS, comunes: COMUNES };
}

// ================================================================= E1.2 · guardar
const NIVELES = ['No ve', 'Ve', 'Edita', 'Administra'];
function cuentaPorId_(db, id) { return leer_(db, 'CUENTAS_PORTAL').find((c) => c.cuenta_id === id); }
function personaPorId_(db, id) {
  const cuentas = leer_(db, 'CUENTAS_PORTAL');
  const c = cuentas.find((x) => x.cuenta_id === id);
  return c ? personaDe_(db, c, ayuda_(db), base_(db, cuentas)) : null;
}
function conModulo_(c, modulo, poner) {
  const lista = parsearListaPortal(c.modulos).filter((m) => m !== modulo);
  if (poner) lista.push(modulo);
  // La cuenta no admite una lista vacía: Mi trabajo la sostiene (lo tienen todos; si se le quitó, manda modulos_ocultos).
  if (!lista.length) lista.push('mi_trabajo');
  return lista;
}
function actualizarCuenta_(db, cuentaId, cambios) {
  return require('./cuentasPortal').gestionar(db, Object.assign({ operacion: 'actualizar', cuenta_id: cuentaId }, cambios), { rol: 'ADM' });
}

// Escribe el nivel pedido en la fuente que el módulo revisa. Devuelve el detalle
// (texto para el historial) o un error.
function aplicar_(db, c, modulo, nivel, contexto) {
  const emails = parsearListaPortal(c.emails).map(correo_), email = emails[0];
  const mios = new Set(emails);
  const modulos = (poner) => actualizarCuenta_(db, c.cuenta_id, { modulos: conModulo_(c, modulo, poner) });
  switch (modulo) {
    case 'proyectos': case 'podcast': case 'hompy': case 'oficina': case 'checklist': case 'respaldo_documental': {
      const r = modulos(nivel > 0);
      return fallo_(r) ? r : (nivel > 0 ? 'Se agregó el módulo a su cuenta' : 'Se quitó el módulo de su cuenta');
    }
    case 'calidad': {
      const Calidad = require('./calidadSgc');
      const rol = leer_(db, 'SGC_ROLES').find((r) => si_(r.activo) && mios.has(correo_(r.usuario_email)));
      if (nivel === 3) {
        const r1 = modulos(true); if (fallo_(r1)) return r1;
        const r2 = Calidad.gestionarRol(db, { usuario_email: email, rol_sgc: 'ENCARGADO_SGC', area_id: rol ? rol.area_id : '' }, contexto);
        return fallo_(r2) ? r2 : 'Rol de Calidad: Encargado del SGC' + (rol && rol.rol_sgc !== 'ENCARGADO_SGC' ? ' (antes ' + rol.rol_sgc + ')' : '');
      }
      if (rol && rol.rol_sgc === 'ENCARGADO_SGC') {
        const r0 = Calidad.gestionarRol(db, { accion: 'quitar', rol_id: rol.rol_id }, contexto);
        if (fallo_(r0)) return r0;
      }
      const r = modulos(nivel === 1);
      return fallo_(r) ? r : (nivel === 1 ? 'Ve Calidad (módulo en su cuenta)' : 'Se quitó Calidad de su cuenta') + (rol && rol.rol_sgc === 'ENCARGADO_SGC' ? '; deja de ser Encargado del SGC' : '');
    }
    case 'biblioteca': {
      const r = require('./plataformas').guardarEquipo(db, { usuario_email: email, nombre: c.nombre || '', activo: nivel === 2 }, contexto);
      return fallo_(r) ? r : (nivel === 2 ? 'Se sumó al equipo de Plataformas' : 'Salió del equipo de Plataformas');
    }
    case 'cumplimiento_jefaturas': {
      const previa = leer_(db, 'CMP_PERSONAS').find((x) => mios.has(correo_(x.persona_email)));
      const r = require('./cumplimientoJefaturas').guardarPersona(db, Object.assign({ persona_email: previa ? previa.persona_email : email, es_jefatura: nivel === 2, activo: true },
        previa ? {} : { nombre: c.nombre || c.usuario, cargo: c.cargo || '' }), contexto, true);
      return fallo_(r) ? r : (nivel === 2 ? 'Entró a la lista de Cumplimiento como jefatura' : 'Entró a la lista de Cumplimiento como integrante');
    }
    case 'depto_plataformas': {
      const previo = leer_(db, 'PLAT_EQUIPO').find((x) => mios.has(correo_(x.usuario_email)));
      const r = require('./plataformas').guardarEquipo(db, { usuario_email: previo ? previo.usuario_email : email, nombre: c.nombre || '', rol: previo && previo.rol !== 'ENCARGADA' ? previo.rol : 'APOYO', activo: true }, contexto);
      return fallo_(r) ? r : 'Se sumó al equipo de Plataformas';
    }
    case 'control_trabajadores': {
      const r = require('./migracionTrabajadores').guardarAcceso(db, { usuario_email: email, nombre: c.nombre || '', rol: 'REVISOR', activo: true }, contexto, true);
      return fallo_(r) ? r : 'Se sumó al equipo de la Migración GDE como revisor (ve solo las empresas que le asignen)';
    }
    case 'pausas_coordinacion': {
      const Pausas = require('./pausas');
      const mias = leer_(db, 'PAUSAS_COORDINADORES').filter((x) => si_(x.activo) && mios.has(correo_(x.email)));
      if (nivel === 2) {
        if (!c.empresa_id) return errorValidacion('empresa_id', 'Para coordinar pausas la cuenta necesita su empresa (pestaña Datos).');
        const r1 = modulos(true); if (fallo_(r1)) return r1;
        if (!mias.some((x) => x.empresa_id === c.empresa_id)) {
          const r2 = Pausas.gestionarCoordinador(db, { operacion: 'crear', empresa_id: c.empresa_id, nombre: c.nombre || email, email: email, tipo: 'titular' }, contexto);
          if (fallo_(r2)) return r2;
        }
        return 'Coordinadora titular de pausas en ' + c.empresa_id;
      }
      for (const x of mias) {
        const r0 = Pausas.gestionarCoordinador(db, { operacion: 'activar', coord_id: x.coord_id, activo: false }, contexto);
        if (fallo_(r0)) return r0;
      }
      const r = modulos(nivel === 1);
      return fallo_(r) ? r : (nivel === 1 ? 'Ve Coordinación de pausas' : 'Se quitó Coordinación de pausas de su cuenta') + (mias.length ? '; deja de coordinar' : '');
    }
    case 'administracion': {
      const rol = nivel === 3 ? 'ADM' : 'DEV';
      const lista = conModulo_(c, 'administracion', nivel === 3);
      const r = actualizarCuenta_(db, c.cuenta_id, { rol: rol, modulos: lista });
      return fallo_(r) ? r : (nivel === 3 ? 'Cuenta de tipo Administrador' : 'Cuenta de tipo Personal (deja de ser Administrador)');
    }
    default:
      return errorValidacion('modulo', 'Este módulo no se cambia desde aquí.');
  }
}

function ponerOculto_(db, cuentaId, modulo, poner) {
  const lista = ocultosDe_(cuentaPorId_(db, cuentaId)).filter((m) => m !== modulo);
  if (poner) lista.push(modulo);
  actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', cuentaId, { modulos_ocultos: JSON.stringify(lista) });
}
// Lleva el módulo al nivel pedido: primero por la fuente del módulo y, si ella no lo
// quita, con el «quitar» general. Si algo falla, lo quitado queda como estaba.
function llevar_(db, c, modulo, nivel, actual, contexto) {
  const nivelDe = () => personaPorId_(db, c.cuenta_id).accesos[modulo];
  if (nivel === 0) {
    let detalle = 'Se le quitó el módulo';
    if (actual.base.indexOf(0) !== -1) {
      const r = aplicar_(db, c, modulo, 0, contexto);
      if (typeof r !== 'string') return r;
      detalle = r;
      if (nivelDe().n === 0) return detalle;
    }
    ponerOculto_(db, c.cuenta_id, modulo, true);
    return detalle;
  }
  if (actual.oculto) {
    ponerOculto_(db, c.cuenta_id, modulo, false);
    if (nivelDe().n === nivel) return 'Se le devolvió el módulo';
  }
  const r = aplicar_(db, c, modulo, nivel, contexto);
  if (typeof r !== 'string' && actual.oculto) ponerOculto_(db, c.cuenta_id, modulo, true);
  return r;
}

// data: { cuenta_id, cambios: [{ modulo, nivel }] } — se aplican en orden; si uno
// falla se detiene y dice cuál (los anteriores ya quedaron y están en el historial).
function guardar(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') return errorForbidden('Solo un administrador cambia los accesos.');
  data = data || {};
  const cambios = Array.isArray(data.cambios) ? data.cambios : (data.modulo ? [{ modulo: data.modulo, nivel: data.nivel }] : []);
  if (!data.cuenta_id) return errorValidacion('cuenta_id', 'Falta indicar la persona.');
  if (!cambios.length) return errorValidacion('cambios', 'No hay cambios que guardar.');
  const aplicados = [], omitidos = [];
  for (const cambio of cambios) {
    const c = cuentaPorId_(db, data.cuenta_id);
    if (!c) return errorValidacion('cuenta_id', 'Cuenta no encontrada.');
    const p = personaPorId_(db, data.cuenta_id);
    const actual = p.accesos[cambio.modulo];
    const nivel = Number(cambio.nivel);
    if (!actual) return errorValidacion('modulo', 'Módulo desconocido: ' + cambio.modulo);
    if (actual.n === nivel) continue;
    if (actual.op.indexOf(nivel) === -1 && aplicados.length && actual.n > nivel) {
      // Un cambio anterior del mismo guardado ya lo dejó más arriba (p. ej. Encargado del
      // SGC ya administra Plataformas): no es un error, se informa.
      omitidos.push({ modulo: cambio.modulo, nivel: actual.n, motivo: actual.de });
      continue;
    }
    if (actual.op.indexOf(nivel) === -1) {
      return errorValidacion('nivel', 'No se puede dejar ' + cambio.modulo + ' en «' + (NIVELES[nivel] || nivel) + '» desde aquí. ' + actual.de + '.');
    }
    if (cambio.modulo === 'administracion' && c.cuenta_id === contexto.cuenta_id && nivel < 3) {
      return errorValidacion('nivel', 'No puedes quitarte a ti mismo la administración.');
    }
    const detalle = llevar_(db, c, cambio.modulo, nivel, actual, contexto);
    if (typeof detalle !== 'string') return detalle;
    const despues = personaPorId_(db, data.cuenta_id).accesos[cambio.modulo].n;
    agregarFila_(db, 'ACCESOS_HISTORIAL', {
      historial_id: crypto.randomUUID(), cuenta_id: c.cuenta_id, persona_nombre: c.nombre || c.usuario, modulo: cambio.modulo,
      nivel_antes: actual.n, nivel_despues: despues, detalle: detalle, por_email: contexto.email || '', fecha: new Date().toISOString()
    });
    aplicados.push({ modulo: cambio.modulo, antes: actual.n, despues: despues, detalle: detalle });
  }
  return { aplicados: aplicados, omitidos: omitidos, persona: personaPorId_(db, data.cuenta_id) };
}

// Historial de cambios: de una persona (cuenta_id) o el último de todos.
function historial(db, data, contexto) {
  if (!contexto || contexto.rol !== 'ADM') return errorForbidden('Solo un administrador ve el historial de accesos.');
  const id = data && data.cuenta_id;
  const nombres = nombres_(leer_(db, 'CUENTAS_PORTAL'));
  return {
    cambios: leer_(db, 'ACCESOS_HISTORIAL').filter((h) => !id || h.cuenta_id === id)
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 200)
      .map((h) => Object.assign({}, h, { nivel_antes: Number(h.nivel_antes), nivel_despues: Number(h.nivel_despues), por_nombre: nombres[correo_(h.por_email)] || h.por_email }))
  };
}

module.exports = { resumen, guardar, historial, MODULOS, COMUNES };
