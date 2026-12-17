'use strict';

/**
 * clientesMaestro.js — E4 «Maestro de clientes» (aprobada por el dueño 17-12-2026, todas A).
 *
 * El maestro es CAT_CLIENTES (razón social, RUT, código, contacto, estado). Ya lo usaban
 * Finanzas, Credenciales, el Portal, Proyectos y Control interno; faltaba dónde editarlo
 * (solo el Portal, retirado en E1) y que Plataformas y Podcast colgaran de él.
 *
 *  - E4-a: Administración › Organización › Clientes. Edita el Administrador de SIGSO y
 *    Gerencia. Plataformas, Finanzas y Podcast pueden CREAR un cliente que no está (con RUT
 *    validado y sin repetir), pero no editar ni dar de baja los que existen.
 *  - E4-b: cada cliente de Plataformas apunta al maestro (PLAT_CLIENTES.cat_cliente_id); el
 *    nombre y el RUT se leen de aquí. Lo que una importación traiga y no esté, nace aquí
 *    con estado «Sin asignar».
 *  - E4-c: tres estados (Activo, Inactivo, Sin asignar) y UNA regla de «vigente» para
 *    todos (vigente_). Las contradicciones (Activo pero Bloqueado, Inactivo sin bloqueo) se
 *    muestran para que alguien las resuelva: no se cambian solas.
 *  - E4-d: el prospecto del Podcast que «ya es cliente» se enlaza aquí.
 */

const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');

const ESTADOS = ['Activo', 'Inactivo', 'Sin asignar'];
const CAMPOS = {
  razon_social: ['Razón social', 150], rut: ['RUT', 15], codigo_cliente: ['Código', 30], contacto: ['Contacto', 120],
  correo: ['Correo', 120], telefono: ['Teléfono', 30], representante_legal: ['Representante legal', 120], direccion: ['Dirección', 150]
};

function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function txt_(v, tope) { return String(v == null ? '' : v).trim().slice(0, tope || 300); }
function bajo_(v) { return txt_(v).toLowerCase(); }
function si_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function vivo_(c) { return !(c.activo === false || c.activo === 'FALSE' || c.activo === 'false'); }
function ahora_() { return new Date().toISOString(); }

// --- RUT y nombres -------------------------------------------------------------------------
function rutNorm_(rut) { return String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase().replace(/^0+/, ''); }
function rutValido_(rut) {
  const r = rutNorm_(rut);
  if (r.length < 2 || r.length > 9) return false;
  const cuerpo = r.slice(0, -1), dv = r.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return false;
  let suma = 0, mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mult; mult = mult === 7 ? 2 : mult + 1; }
  const resto = 11 - (suma % 11);
  return dv === (resto === 11 ? '0' : (resto === 10 ? 'K' : String(resto)));
}
function rutBonito_(rut) {
  const r = rutNorm_(rut);
  return r.length < 2 ? r : r.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + r.slice(-1);
}
const FORMAS = /\b(spa|s p a|ltda|limitada|sa|s a|eirl|e i r l|sociedad|cia|compania|y cia)\b/g;
function nombreNorm_(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(FORMAS, ' ').replace(/\s+/g, ' ').trim();
}

// --- E4-c: estados y la única regla de «vigente» ------------------------------------------
/** «ACTIVO», « activo » → «Activo»; lo que no se reconoce queda como está. */
function estadoNorm_(v) {
  const e = bajo_(v);
  if (e === 'activo') return 'Activo';
  if (e === 'inactivo') return 'Inactivo';
  if (e === 'sin asignar') return 'Sin asignar';
  return txt_(v);
}
function bloqueado_(c) { return bajo_(c.bloqueo) === 'bloqueado'; }
/** Vigente: no bloqueado y con estado «Activo»; sin estado, manda la marca `activo` de la ficha. */
function vigente_(c) {
  if (!c || bloqueado_(c) || !vivo_(c)) return false;
  const e = bajo_(c.estado);
  return e ? e === 'activo' : true;
}
/** Lo que no cuadra entre estado y bloqueo (se muestra; no se corrige solo). */
function revisar_(c) {
  const e = bajo_(c.estado), b = bajo_(c.bloqueo);
  if (e === 'activo' && b === 'bloqueado') return 'Dice «Activo» pero está bloqueado';
  if (e === 'inactivo' && b === 'activo') return 'Dice «Inactivo» pero no está bloqueado';
  if (e && ESTADOS.map((x) => x.toLowerCase()).indexOf(e) === -1) return 'Estado desconocido: «' + txt_(c.estado, 40) + '»';
  return '';
}
/** Escribe los estados con una sola forma («ACTIVO» → «Activo»). Idempotente: corre al arrancar. */
function ordenarEstados(db) {
  let n = 0;
  leer_(db, 'CAT_CLIENTES').forEach((c) => {
    const e = estadoNorm_(c.estado);
    if (e && e !== String(c.estado || '')) { actualizarFilaPorId_(db, 'CAT_CLIENTES', 'cliente_id', c.cliente_id, { estado: e }); n++; }
  });
  return n;
}

// --- Permisos ------------------------------------------------------------------------------
function permisos_(db, ctx) {
  if (!ctx || !ctx.email) return { edita: false, crea: false, ve: false };
  const edita = ctx.super_admin === true || ctx.rol === 'ADM' || ctx.rol === 'GERENCIA';
  let crea = edita;
  if (!crea) { try { crea = require('./plataformas').acceso_(db, ctx).edita; } catch (e) { /* */ } }
  if (!crea) { try { crea = require('./finanzasBoveda').tieneAcceso(db, ctx); } catch (e) { /* */ } }
  if (!crea) { try { crea = require('./podcast').puede_(ctx, db); } catch (e) { /* */ } }
  return { edita, crea, ve: edita || crea };
}

// --- Dónde aparece cada cliente -------------------------------------------------------------
function apariciones_(db) {
  const mapa = {};
  const sumar = (id, modulo) => {
    if (!id) return;
    const m = (mapa[id] = mapa[id] || {});
    m[modulo] = (m[modulo] || 0) + 1;
  };
  leer_(db, 'PLAT_CLIENTES').filter(vivo_).forEach((p) => sumar(p.cat_cliente_id, 'Clientes y plataformas'));
  leer_(db, 'PORTAL_CLIENTES').forEach((p) => sumar(p.cliente_id, 'Portal del contratista'));
  leer_(db, 'PROYECTOS').forEach((p) => sumar(p.cliente_id, 'Proyectos'));
  leer_(db, 'CI_CONVENIOS').forEach((p) => sumar(p.cliente_id, 'Control interno'));
  leer_(db, 'DEP_RECORDATORIOS').forEach((p) => sumar(p.cliente_id, 'Agenda de departamentos'));
  leer_(db, 'SGC_PRESTACIONES').forEach((p) => sumar(p.cliente_id, 'Prestaciones (SGC)'));
  leer_(db, 'PODCAST_PROSPECTOS').forEach((p) => sumar(p.cliente_id, 'Podcast'));
  return mapa;
}

function vista_(c, apar) {
  return {
    cliente_id: c.cliente_id, razon_social: c.razon_social || '', rut: c.rut ? rutBonito_(c.rut) : '', rut_valido: !c.rut || rutValido_(c.rut),
    codigo_cliente: c.codigo_cliente || '', contacto: c.contacto || '', correo: c.correo || '', telefono: c.telefono || '',
    representante_legal: c.representante_legal || '', direccion: c.direccion || '',
    estado: estadoNorm_(c.estado) || 'Sin asignar', bloqueado: bloqueado_(c), activo: vivo_(c), vigente: vigente_(c), revisar: revisar_(c),
    aparece: apar ? Object.keys(apar).map((m) => ({ modulo: m, n: apar[m] })) : []
  };
}

// --- Lectura -------------------------------------------------------------------------------
function listar(db, data, ctx) {
  const p = permisos_(db, ctx);
  if (!p.ve) return errorForbidden('El maestro de clientes lo ven Administración, Gerencia, Plataformas, Finanzas y Podcast.');
  const apar = apariciones_(db);
  const clientes = leer_(db, 'CAT_CLIENTES').filter((c) => c.cliente_id)
    .map((c) => vista_(c, apar[c.cliente_id]))
    .sort((a, b) => a.razon_social.localeCompare(b.razon_social, 'es'));
  const contar = (f) => clientes.filter(f).length;
  return {
    clientes, estados: ESTADOS, campos: Object.keys(CAMPOS).map((k) => ({ clave: k, nombre: CAMPOS[k][0] })),
    resumen: { total: clientes.length, vigentes: contar((c) => c.vigente), sin_rut: contar((c) => !c.rut), por_revisar: contar((c) => !!c.revisar),
      sin_asignar: contar((c) => c.estado === 'Sin asignar') },
    puede: { edita: p.edita, crea: p.crea }
  };
}

// --- Escritura -----------------------------------------------------------------------------
function validar_(db, campo, valor, clienteId, sinRut) {
  let v = txt_(valor, CAMPOS[campo][1]);
  if (campo === 'razon_social' && !v) return errorValidacion(campo, 'La razón social no puede quedar vacía.');
  if (campo === 'rut') {
    if (!v && sinRut) return [''];
    if (!rutValido_(v)) return errorValidacion(campo, 'Ese RUT no es válido. Revísalo.');
    const otro = leer_(db, 'CAT_CLIENTES').find((c) => c.cliente_id !== clienteId && rutNorm_(c.rut) === rutNorm_(v));
    if (otro) return errorValidacion(campo, 'Ese RUT ya está en el maestro: ' + (otro.razon_social || otro.cliente_id) + '.');
    v = rutBonito_(v);
  }
  if (campo === 'correo' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return errorValidacion(campo, 'Ese correo no es válido.');
  return [v];
}
function nuevoId_(db, rut) {
  const ids = {}; leer_(db, 'CAT_CLIENTES').forEach((c) => { ids[c.cliente_id] = true; });
  const r = rutNorm_(rut);
  const base = r ? 'CLI-' + r.slice(0, -1) : 'CLI-SINRUT';
  let id = base, n = 2;
  while (ids[id]) id = base + '-' + (n++);
  return id;
}
/** Busca el cliente por RUT (o, sin RUT, por nombre). */
function buscar_(db, rut, nombre) {
  const r = rutNorm_(rut), nn = nombreNorm_(nombre);
  const todos = leer_(db, 'CAT_CLIENTES');
  return (r && todos.find((c) => rutNorm_(c.rut) === r)) || (nn && todos.find((c) => nombreNorm_(c.razon_social) === nn)) || null;
}
/**
 * Crea en el maestro (o devuelve el que ya está). Lo usan las importaciones de Plataformas:
 * un RUT inválido entra sin RUT antes que perder el cliente. Devuelve la fila.
 */
function encontrarOCrear_(db, datos, por) {
  const ya = buscar_(db, datos.rut, datos.razon_social);
  if (ya) return ya;
  const nombre = txt_(datos.razon_social, 150);
  if (!nombre) return null;
  const rut = datos.rut && rutValido_(datos.rut) ? rutBonito_(datos.rut) : '';
  const fila = { cliente_id: nuevoId_(db, rut), razon_social: nombre, rut, codigo_cliente: '', contacto: '', correo: '', telefono: '',
    representante_legal: '', direccion: '', estado: datos.estado || 'Sin asignar', bloqueo: '', activo: true };
  agregarFila_(db, 'CAT_CLIENTES', fila);
  bitacora_(db, fila.cliente_id, por, 'MAESTRO_NUEVO', fila.razon_social + (fila.rut ? ' · ' + fila.rut : '') + (datos.origen ? ' (desde ' + datos.origen + ')' : ''));
  return fila;
}
function bitacora_(db, clienteId, por, accion, detalle) {
  try {
    agregarFila_(db, 'PORTAL_REGISTRO', { registro_id: require('node:crypto').randomUUID(), timestamp: ahora_(), cliente_id: clienteId, contacto_id: '',
      actor: bajo_(por) || 'sistema', accion, detalle: txt_(detalle, 500), ip: '', dispositivo: '' });
  } catch (e) { /* la bitácora nunca impide guardar */ }
}

/**
 * Crea (sin cliente_id; quien «crea») o corrige (con cliente_id; solo quien «edita»).
 * Datos: los de CAMPOS, más estado (Activo/Inactivo/Sin asignar) y bloqueado (sí/no).
 */
function guardar(db, data, ctx) {
  const p = permisos_(db, ctx);
  const d = data || {};
  const datos = d.datos || {};
  if (!d.cliente_id) {
    if (!p.crea) return errorForbidden('No puedes crear clientes en el maestro.');
    const fila = { estado: 'Activo', bloqueo: '', activo: true };
    for (const campo of Object.keys(CAMPOS)) {
      const r = validar_(db, campo, datos[campo], '', datos.sin_rut === true);
      if (r._validationError) return r;
      fila[campo] = r[0];
    }
    if (p.edita && ESTADOS.indexOf(datos.estado) !== -1) fila.estado = datos.estado;
    if (!fila.rut && buscar_(db, '', fila.razon_social)) return errorValidacion('razon_social', 'Ya hay un cliente con esa razón social. Búscalo en la lista.');
    fila.cliente_id = nuevoId_(db, fila.rut);
    agregarFila_(db, 'CAT_CLIENTES', fila);
    bitacora_(db, fila.cliente_id, ctx.email, 'MAESTRO_NUEVO', fila.razon_social + (fila.rut ? ' · ' + fila.rut : ''));
    return { cliente: vista_(fila, null), creado: true };
  }
  if (!p.edita) return errorForbidden('Los clientes del maestro los corrige el Administrador de SIGSO o Gerencia.');
  const actual = leer_(db, 'CAT_CLIENTES').find((c) => c.cliente_id === d.cliente_id);
  if (!actual) return errorValidacion('cliente_id', 'Ese cliente no existe en el maestro.');
  const fila = {}, detalle = [];
  for (const campo of Object.keys(datos)) {
    if (campo === 'estado') {
      if (ESTADOS.indexOf(datos.estado) === -1) return errorValidacion('estado', 'Elige Activo, Inactivo o Sin asignar.');
      if (estadoNorm_(actual.estado) !== datos.estado) { fila.estado = datos.estado; detalle.push('estado → ' + datos.estado); }
      continue;
    }
    if (campo === 'bloqueado') {
      const b = datos.bloqueado === true || datos.bloqueado === 'true' ? 'Bloqueado' : 'Activo';
      if (bloqueado_(actual) !== (b === 'Bloqueado')) { fila.bloqueo = b; detalle.push(b === 'Bloqueado' ? 'bloqueado' : 'desbloqueado'); }
      continue;
    }
    if (campo === 'activo') {
      const a = datos.activo === true || datos.activo === 'true';
      if (!a) {
        const portal = leer_(db, 'PORTAL_CLIENTES').find((x) => x.cliente_id === actual.cliente_id);
        if (portal && si_(portal.habilitado)) return errorValidacion('activo', 'Tiene el portal del contratista habilitado: deshabilítalo primero.');
      }
      if (vivo_(actual) !== a) { fila.activo = a; detalle.push(a ? 'reactivado' : 'dado de baja'); }
      continue;
    }
    if (!CAMPOS[campo]) return errorValidacion(campo, 'Ese dato no se puede editar aquí.');
    const r = validar_(db, campo, datos[campo], actual.cliente_id, false);
    if (r._validationError) return r;
    if (String(actual[campo] || '') === r[0]) continue;
    fila[campo] = r[0];
    detalle.push(CAMPOS[campo][0] + ': «' + String(actual[campo] || '').slice(0, 60) + '» → «' + r[0].slice(0, 60) + '»');
  }
  // Lo que se corrige aquí no puede dejar una contradicción nueva (las que ya había se ven en «Por revisar»).
  if (fila.estado !== undefined || fila.bloqueo !== undefined) {
    const queda = revisar_(Object.assign({}, actual, fila));
    if (queda) return errorValidacion('estado', queda + ': un cliente Inactivo va bloqueado y uno Activo, no. Ajusta el estado o el bloqueo.');
  }
  if (Object.keys(fila).length) {
    actualizarFilaPorId_(db, 'CAT_CLIENTES', 'cliente_id', actual.cliente_id, fila);
    bitacora_(db, actual.cliente_id, ctx.email, 'MAESTRO_EDITADO', detalle.join(' · '));
  }
  const nuevo = Object.assign({}, actual, fila);
  return { cliente: vista_(nuevo, apariciones_(db)[nuevo.cliente_id]), cambiados: Object.keys(fila) };
}

// --- E4-b: Plataformas enlazada -------------------------------------------------------------
/**
 * Enlaza cada cliente de Plataformas con el maestro: por RUT, si no por nombre; si no está,
 * lo crea en el maestro como «Sin asignar». Idempotente: corre al arrancar y tras importar.
 */
function enlazarPlataformas(db, por) {
  const cat = new Set(leer_(db, 'CAT_CLIENTES').map((c) => c.cliente_id));
  let enlazados = 0, creados = 0;
  leer_(db, 'PLAT_CLIENTES').filter(vivo_).forEach((p) => {
    if (p.cat_cliente_id && cat.has(p.cat_cliente_id)) return;
    const antes = leer_(db, 'CAT_CLIENTES').length;
    const m = encontrarOCrear_(db, { razon_social: p.nombre, rut: p.rut, origen: 'Plataformas' }, por || 'sistema');
    if (!m) return;
    if (leer_(db, 'CAT_CLIENTES').length > antes) { creados++; cat.add(m.cliente_id); }
    actualizarFilaPorId_(db, 'PLAT_CLIENTES', 'cliente_id', p.cliente_id, { cat_cliente_id: m.cliente_id });
    enlazados++;
  });
  return { enlazados, creados };
}
/** Al arrancar: estados en una sola forma y Plataformas enlazada. Nunca impide arrancar. */
function ordenarAlArrancar(db) {
  const r = {};
  try { r.estados = ordenarEstados(db); } catch (e) { r.estados_error = e.message; }
  try { r.plataformas = enlazarPlataformas(db, 'sistema'); } catch (e) { r.plataformas_error = e.message; }
  return r;
}

module.exports = {
  listar, guardar, ordenarEstados, enlazarPlataformas, ordenarAlArrancar,
  vigente_, revisar_, estadoNorm_, encontrarOCrear_, buscar_, permisos_, rutNorm_, rutValido_, rutBonito_, nombreNorm_, ESTADOS
};
