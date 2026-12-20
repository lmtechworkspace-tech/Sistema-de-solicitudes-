'use strict';

/**
 * plataformas.js — Módulo Plataformas, etapa 1 (2026-12-08): Clientes y plataformas + cruce.
 *
 * El Departamento de Plataformas (a cargo de Constanza desde el 04-01-2027) da soporte y
 * capacitación en todas las plataformas del grupo. El director pidió (minuta MIN-2026-01 §12)
 * registrar qué plataforma usa cada cliente o mandante y controlar el traspaso de todos los
 * clientes a la plataforma antes del 10-01-2027 (tope 15-01), con un cruce entre lo que tiene
 * SIGSO, la planilla de HomePymes y la intranet de RLD (§13).
 *
 *   PLAT_CLIENTES       un cliente por fila (RUT normalizado): sus plataformas, el estado del
 *                       traspaso, encargado, nota y en qué listas aparece (en_sigso/en_hp/en_rld).
 *   PLAT_CLIENTES_HIST  cada cambio de estado o de plataformas (para el avance semanal).
 *   PLAT_EQUIPO         quiénes son del departamento (ven y registran).
 *   PLAT_IMPORTACIONES  cada lista importada (fuente, fecha, cuántos).
 *
 * Quién ve: quien administra la Biblioteca, Gerencia y el equipo del departamento.
 * Quién registra: quien administra y el equipo. El equipo lo arma quien administra.
 * Decisiones del dueño (08-12): el menú dice «Plataformas» con la Biblioteca adentro como
 * «Material»; se importan las tres listas y el cruce muestra las diferencias; plataformas
 * GDE, Gestión Integral, HomePymes Digital, Tasky, AZEMI y «otra» con nombre libre.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const PLATAFORMAS = [
  ['GDE', 'GDE'], ['GI', 'Gestión Integral'], ['HPD', 'HomePymes Digital'], ['TASKY', 'Tasky'], ['AZEMI', 'AZEMI'], ['OTRA', 'Otra']
];
const ESTADOS = [
  ['PENDIENTE', 'Por traspasar'], ['CARGADO', 'Cargado en la plataforma'], ['CAPACITADO', 'Capacitado'],
  ['OPERANDO', 'Operando solo'], ['NO_APLICA', 'No aplica']
];
// Traspasado = capacitado u operando (lo que pide el director para el 10-01).
const LISTOS = ['CAPACITADO', 'OPERANDO'];
const FUENTES = [['SIGSO', 'SIGSO'], ['HP', 'Planilla HomePymes'], ['RLD', 'Intranet RLD']];
const COL_FUENTE = { SIGSO: 'en_sigso', HP: 'en_hp', RLD: 'en_rld' };
const ROLES_EQUIPO = [['JEFATURA', 'Jefatura'], ['ENCARGADA', 'Encargada'], ['PRACTICANTE', 'Practicante'], ['APOYO', 'Apoyo']];
const META_TRASPASO = '2027-01-10';
const TOPE_TRASPASO = '2027-01-15';

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function misCorreos_(contexto) { return [...new Set([].concat(contexto.emails || [], contexto.email || []).map(correo_).filter(Boolean))]; }
function id_(prefijo) { return prefijo + '-' + crypto.randomBytes(6).toString('hex'); }
function ahora_() { return new Date().toISOString(); }
function listaJson_(v) {
  if (Array.isArray(v)) return v;
  try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch (err) { return []; }
}
function objJson_(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  try { const p = JSON.parse(v || '{}'); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch (err) { return {}; }
}

// --- RUT y nombres -----------------------------------------------------------------------
// RUT chileno: «76.546.752-7», «765467527», «76546752-7» → «76546752-7». Solo si el dígito
// verificador calza; si no, '' (y el cliente se busca por nombre).
function normRut_(v) {
  const limpio = String(v || '').toUpperCase().replace(/[^0-9K]/g, '');
  if (limpio.length < 7 || limpio.length > 9) return '';
  const cuerpo = limpio.slice(0, -1), dv = limpio.slice(-1);
  if (!/^[0-9]+$/.test(cuerpo)) return '';
  let suma = 0, mul = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mul; mul = mul === 7 ? 2 : mul + 1; }
  const r = 11 - (suma % 11);
  const esperado = r === 11 ? '0' : r === 10 ? 'K' : String(r);
  return esperado === dv ? Number(cuerpo) + '-' + dv : '';
}
// Para encontrar el mismo cliente cuando no hay RUT: sin tildes, sin puntuación y sin la
// forma jurídica (SpA, Ltda., S.A., EIRL…).
const FORMAS = /\b(spa|s p a|ltda|limitada|sa|s a|eirl|e i r l|sociedad|cia|compania|y cia|ingenieria y construccion)\b/g;
function normNombre_(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(FORMAS, ' ').replace(/\s+/g, ' ').trim();
}

// --- Quién ve y quién registra ------------------------------------------------------------
function equipo_(db) { return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo)); }
function acceso_(db, contexto) {
  if (!contexto || !contexto.email) return { ve: false, edita: false, administra: false };
  let administra = false;
  try { administra = require('./biblioteca').administra_(db, contexto); } catch (err) { administra = contexto.super_admin === true || contexto.rol === 'ADM'; }
  const mios = new Set(misCorreos_(contexto));
  const delEquipo = equipo_(db).some((e) => mios.has(correo_(e.usuario_email)));
  const gerencia = contexto.rol === 'GERENCIA';
  return { ve: administra || delEquipo || gerencia, edita: administra || delEquipo, administra, equipo: delEquipo };
}
function prohibido_(msg) { return { _forbidden: true, message: msg || 'Esta sección es del Departamento de Plataformas.' }; }

// --- Lectura ------------------------------------------------------------------------------
// E4-b: el nombre y el RUT vienen del maestro de clientes cuando el cliente está enlazado.
function clientes_(db) {
  const cat = new Map(leer_(db, 'CAT_CLIENTES').map((m) => [m.cliente_id, m]));
  return leer_(db, 'PLAT_CLIENTES').filter((c) => c.activo === undefined || c.activo === null || c.activo === '' || esVerdadero_(c.activo)).map((c) => {
    const m = c.cat_cliente_id && cat.get(c.cat_cliente_id);
    if (!m) return c;
    const nombre = texto_(m.razon_social, 200) || c.nombre;
    return Object.assign({}, c, { nombre, nombre_norm: normNombre_(nombre), rut: normRut_(m.rut) || c.rut });
  });
}
function publico_(c) {
  return {
    cliente_id: c.cliente_id, rut: c.rut || '', nombre: c.nombre || '', cat_cliente_id: c.cat_cliente_id || '',
    plataformas: listaJson_(c.plataformas).filter((p) => PLATAFORMAS.some((x) => x[0] === p)),
    plataforma_otra: c.plataforma_otra || '', estado: c.estado || 'PENDIENTE',
    encargado_email: c.encargado_email || '', nota: c.nota || '',
    fuentes: { SIGSO: esVerdadero_(c.en_sigso), HP: esVerdadero_(c.en_hp), RLD: esVerdadero_(c.en_rld) },
    nombres_fuente: objJson_(c.nombres_fuente),
    actualizado_en: c.actualizado_en || c.creado_en || '', actualizado_por: c.actualizado_por || ''
  };
}

// Lunes (fecha ISO, hora de Chile aproximada con UTC-3) de la semana de una fecha.
function lunes_(iso) {
  const d = new Date(Date.parse(iso) - 3 * 3600 * 1000);
  const dia = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dia);
  return d.toISOString().slice(0, 10);
}
// Avance semanal del traspaso: cuántos clientes llegaron a «capacitado» u «operando» cada
// semana (la primera vez) y el acumulado, contra el total de clientes que hay que traspasar.
function avance_(db, lista, semanas) {
  const hist = leer_(db, 'PLAT_CLIENTES_HIST').filter((h) => h.campo === 'estado' && LISTOS.indexOf(h.despues) !== -1)
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const primera = new Map();
  hist.forEach((h) => { if (!primera.has(h.cliente_id)) primera.set(h.cliente_id, h.fecha); });
  const vivos = new Set(lista.map((c) => c.cliente_id));
  const porSemana = new Map();
  primera.forEach((fecha, id) => { if (vivos.has(id)) { const s = lunes_(fecha); porSemana.set(s, (porSemana.get(s) || 0) + 1); } });
  const total = lista.filter((c) => c.estado !== 'NO_APLICA').length;
  const hoy = lunes_(ahora_());
  const salida = [];
  for (let i = (semanas || 8) - 1; i >= 0; i--) {
    const d = new Date(Date.parse(hoy + 'T12:00:00Z') - i * 7 * 864e5).toISOString().slice(0, 10);
    salida.push({ semana: d, nuevos: porSemana.get(d) || 0 });
  }
  // Acumulado: lo que ya estaba listo antes de la primera semana mostrada + lo de cada semana.
  let acum = 0;
  porSemana.forEach((n, s) => { if (s < salida[0].semana) acum += n; });
  salida.forEach((s) => { acum += s.nuevos; s.acumulado = acum; s.pct = total ? Math.round(acum * 100 / total) : 0; });
  return { total, semanas: salida };
}

function getPlataformas(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const lista = clientes_(db).map(publico_).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  const imps = leer_(db, 'PLAT_IMPORTACIONES').sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
  const ultima = {};
  FUENTES.forEach(([f]) => { const i = imps.find((x) => x.fuente === f); ultima[f] = i ? { fecha: i.fecha, leidos: Number(i.leidos) || 0, por: i.usuario_email || '' } : null; });
  const equipo = equipo_(db).map((e) => ({ equipo_id: e.equipo_id, usuario_email: e.usuario_email, nombre: e.nombre || '', rol: e.rol || 'APOYO' }));
  return {
    acceso: { edita: a.edita, administra: a.administra },
    plataformas: PLATAFORMAS.map(([id, nombre]) => ({ id, nombre })),
    estados: ESTADOS.map(([id, nombre]) => ({ id, nombre, listo: LISTOS.indexOf(id) !== -1 })),
    fuentes: FUENTES.map(([id, nombre]) => ({ id, nombre })),
    roles: ROLES_EQUIPO.map(([id, nombre]) => ({ id, nombre })),
    meta: META_TRASPASO, tope: TOPE_TRASPASO,
    clientes: lista, ultima_importacion: ultima, equipo,
    // Los correos de quien consulta: «Solo mis clientes» filtra por encargado sin pedir nada más.
    mios: misCorreos_(contexto),
    avance: avance_(db, lista, 8)
  };
}

// --- Escritura ----------------------------------------------------------------------------
function historial_(db, clienteId, campo, antes, despues, contexto) {
  agregarFila_(db, 'PLAT_CLIENTES_HIST', {
    hist_id: id_('PH'), cliente_id: clienteId, fecha: ahora_(), campo, antes: String(antes || ''), despues: String(despues || ''),
    usuario_email: correo_(contexto && contexto.email)
  });
}

function guardarCliente(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas registra clientes.');
  data = data || {};
  const plataformas = listaJson_(data.plataformas).map(String).filter((p, i, l) => PLATAFORMAS.some((x) => x[0] === p) && l.indexOf(p) === i);
  const estado = ESTADOS.some((e) => e[0] === data.estado) ? data.estado : null;
  const cambios = {};
  if (data.plataformas !== undefined) cambios.plataformas = JSON.stringify(plataformas);
  if (data.plataforma_otra !== undefined) cambios.plataforma_otra = texto_(data.plataforma_otra, 120);
  if (estado) cambios.estado = estado;
  if (data.encargado_email !== undefined) cambios.encargado_email = correo_(data.encargado_email).slice(0, 160);
  if (data.nota !== undefined) cambios.nota = texto_(data.nota, 1000);
  if (cambios.plataforma_otra && plataformas.indexOf('OTRA') === -1 && data.plataformas !== undefined) {
    return { _validationError: true, message: 'Marca «Otra» si escribes el nombre de otra plataforma.' };
  }

  if (!data.cliente_id) {
    // Cliente nuevo a mano (no está en ninguna lista).
    const nombre = texto_(data.nombre, 200);
    if (!nombre) return { _validationError: true, message: 'Escribe el nombre del cliente.' };
    const rut = data.rut ? normRut_(data.rut) : '';
    if (data.rut && !rut) return { _validationError: true, message: 'El RUT no es válido (revisa el dígito verificador).' };
    const repetido = clientes_(db).find((c) => (rut && c.rut === rut) || (!rut && c.nombre_norm === normNombre_(nombre)));
    if (repetido) return { _validationError: true, message: 'Ese cliente ya está en la lista: ' + repetido.nombre + '.' };
    // E4-b: el cliente nace (o se encuentra) en el maestro; Plataformas guarda lo suyo y el enlace.
    const maestro = require('./clientesMaestro').encontrarOCrear_(db, { razon_social: nombre, rut, estado: 'Activo', origen: 'Plataformas' }, contexto.email);
    const fila = Object.assign({
      cliente_id: id_('PC'), rut, nombre, nombre_norm: normNombre_(nombre), plataformas: '[]', plataforma_otra: '', estado: 'PENDIENTE',
      encargado_email: '', nota: '', en_sigso: false, en_hp: false, en_rld: false, nombres_fuente: '{}', cat_cliente_id: maestro ? maestro.cliente_id : '',
      creado_en: ahora_(), actualizado_en: ahora_(), actualizado_por: correo_(contexto.email), activo: true
    }, cambios);
    agregarFila_(db, 'PLAT_CLIENTES', fila);
    historial_(db, fila.cliente_id, 'estado', '', fila.estado, contexto);
    return { cliente: publico_(fila), creado: true };
  }

  const actual = clientes_(db).find((c) => c.cliente_id === data.cliente_id);
  if (!actual) return { _validationError: true, message: 'No se encontró el cliente.' };
  if (cambios.estado && cambios.estado !== (actual.estado || 'PENDIENTE')) historial_(db, actual.cliente_id, 'estado', actual.estado || 'PENDIENTE', cambios.estado, contexto);
  if (cambios.plataformas !== undefined && cambios.plataformas !== (actual.plataformas || '[]')) historial_(db, actual.cliente_id, 'plataformas', actual.plataformas || '[]', cambios.plataformas, contexto);
  if (!Object.keys(cambios).length) return { cliente: publico_(actual), creado: false };
  cambios.actualizado_en = ahora_();
  cambios.actualizado_por = correo_(contexto.email);
  actualizarFilaPorId_(db, 'PLAT_CLIENTES', 'cliente_id', actual.cliente_id, cambios);
  return { cliente: publico_(Object.assign({}, actual, cambios)), creado: false };
}

function getHistorialCliente(db, data, contexto) {
  if (!acceso_(db, contexto).ve) return prohibido_();
  const id = data && data.cliente_id;
  return { historial: leer_(db, 'PLAT_CLIENTES_HIST').filter((h) => h.cliente_id === id)
    .sort((x, y) => String(y.fecha).localeCompare(String(x.fecha))).slice(0, 50)
    .map((h) => ({ fecha: h.fecha, campo: h.campo, antes: h.antes, despues: h.despues, por: h.usuario_email })),
    actividad: actividadCliente_(db, id) };
}
// Lo que se hizo con el cliente (etapas 3-4): capacitaciones, consultas y material enviado.
function actividadCliente_(db, id) {
  const vivo = (r) => r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo);
  const caps = leer_(db, 'PLAT_CAPACITACIONES').filter((c) => c.cliente_id === id && vivo(c)).map((c) => ({
    tipo: 'capacitacion', fecha: c.fecha, titulo: c.tema, plataforma: c.plataforma, estado: c.estado, por: c.capacitador_email || '' }));
  const sop = leer_(db, 'PLAT_SOPORTE').filter((s) => s.cliente_id === id && vivo(s)).map((s) => ({
    tipo: 'soporte', fecha: s.fecha, titulo: s.tema, plataforma: s.plataforma, estado: s.estado, ticket: s.ticket || '', por: s.atendido_por || '' }));
  const env = leer_(db, 'BIBLIOTECA_ENVIOS').filter((e) => e.cliente_id === id).map((e) => ({
    tipo: 'envio', fecha: String(e.fecha || '').slice(0, 10), titulo: e.codigo, canal: e.canal, por: e.usuario_email || '' }));
  const chk = leer_(db, 'PLAT_CHECKLIST').filter((c) => c.cliente_id === id);
  return { items: caps.concat(sop, env).sort((x, y) => String(y.fecha).localeCompare(String(x.fecha))).slice(0, 80),
    capacitaciones: caps.filter((c) => c.estado === 'REALIZADA').length, consultas: sop.length, envios: env.length,
    probados: chk.filter((c) => c.estado === 'PROBADO').length, fallas: chk.filter((c) => c.estado === 'FALLA').length };
}

// --- Importar listas (cruce) --------------------------------------------------------------
// Encabezados que se reconocen en las planillas de HomePymes y de la intranet de RLD.
const COL_RUT = /^(rut|r\.?u\.?t\.?|rut empresa|rut cliente|rut contratista)$/i;
const COL_NOMBRE = /^(raz[oó]n social|nombre|nombre empresa|empresa|cliente|contratista|nombre cliente|mandante)$/i;
// filas = la hoja tal cual (arreglo de arreglos). Busca la fila de encabezados en las 15 primeras.
function leerLista_(filas) {
  const tabla = (Array.isArray(filas) ? filas : []).map((f) => (Array.isArray(f) ? f : []).map((c) => texto_(c, 300)));
  let cab = -1, cRut = -1, cNom = -1;
  for (let i = 0; i < Math.min(tabla.length, 15) && cab === -1; i++) {
    const r = tabla[i].findIndex((c) => COL_RUT.test(c));
    const n = tabla[i].findIndex((c) => COL_NOMBRE.test(c));
    if (r !== -1 || n !== -1) { cab = i; cRut = r; cNom = n; }
  }
  if (cab === -1 || cNom === -1) return { error: 'No encontré la columna del nombre (Razón social, Nombre, Empresa o Cliente) en las primeras filas.' };
  const filasOk = [];
  for (let i = cab + 1; i < tabla.length; i++) {
    const nombre = tabla[i][cNom] || '';
    const rutTxt = cRut !== -1 ? tabla[i][cRut] || '' : '';
    if (!nombre && !rutTxt) continue;
    filasOk.push({ nombre: nombre || rutTxt, rut: normRut_(rutTxt), rut_original: rutTxt });
  }
  return { filas: filasOk, con_rut: cRut !== -1 };
}

// Suma una lista a PLAT_CLIENTES: por RUT si lo hay; si no, por nombre normalizado.
// La lista REEMPLAZA lo que esa fuente decía antes (quien ya no está, queda sin la marca).
function fusionar_(db, fuente, filas, contexto) {
  const col = COL_FUENTE[fuente];
  const lista = clientes_(db);
  const porRut = new Map(), porNombre = new Map();
  lista.forEach((c) => { if (c.rut) porRut.set(c.rut, c); if (c.nombre_norm) porNombre.set(c.nombre_norm, c); });
  const vistos = new Set();
  let nuevos = 0, actualizados = 0, sinRut = 0;
  const yo = correo_(contexto && contexto.email);
  filas.forEach((f) => {
    const norm = normNombre_(f.nombre);
    if (!f.rut) sinRut++;
    let c = (f.rut && porRut.get(f.rut)) || (norm && porNombre.get(norm));
    if (c && vistos.has(c.cliente_id)) return; // repetido en la misma lista
    if (!c) {
      // E4-b: de SIGSO ya viene su id del maestro; de HomePymes o RLD, se busca o nace en el maestro («Sin asignar»).
      const maestro = f.cat_cliente_id ? { cliente_id: f.cat_cliente_id }
        : require('./clientesMaestro').encontrarOCrear_(db, { razon_social: f.nombre, rut: f.rut, estado: 'Sin asignar', origen: FUENTES.find((x) => x[0] === fuente)[1] }, yo);
      c = {
        cat_cliente_id: maestro ? maestro.cliente_id : '',
        cliente_id: id_('PC'), rut: f.rut || '', nombre: f.nombre, nombre_norm: norm, plataformas: '[]', plataforma_otra: '', estado: 'PENDIENTE',
        encargado_email: '', nota: '', en_sigso: false, en_hp: false, en_rld: false, nombres_fuente: JSON.stringify({ [fuente]: f.nombre }),
        creado_en: ahora_(), actualizado_en: ahora_(), actualizado_por: yo, activo: true
      };
      c[col] = true;
      agregarFila_(db, 'PLAT_CLIENTES', c);
      if (c.rut) porRut.set(c.rut, c);
      if (norm) porNombre.set(norm, c);
      nuevos++;
    } else {
      const nombres = objJson_(c.nombres_fuente);
      nombres[fuente] = f.nombre;
      const cambios = { [col]: true, nombres_fuente: JSON.stringify(nombres) };
      if (!c.rut && f.rut) cambios.rut = f.rut;
      if (!esVerdadero_(c[col]) || cambios.rut || nombres[fuente] !== objJson_(c.nombres_fuente)[fuente]) actualizados++;
      actualizarFilaPorId_(db, 'PLAT_CLIENTES', 'cliente_id', c.cliente_id, cambios);
      Object.assign(c, cambios);
    }
    vistos.add(c.cliente_id);
  });
  // Los que esta fuente ya no trae pierden la marca.
  let quitados = 0;
  lista.forEach((c) => {
    if (esVerdadero_(c[col]) && !vistos.has(c.cliente_id)) { actualizarFilaPorId_(db, 'PLAT_CLIENTES', 'cliente_id', c.cliente_id, { [col]: false }); quitados++; }
  });
  agregarFila_(db, 'PLAT_IMPORTACIONES', {
    importacion_id: id_('PI'), fuente, fecha: ahora_(), usuario_email: yo, leidos: filas.length, nuevos, actualizados, archivo: ''
  });
  // E4-b: los que ya estaban sin enlace quedan enlazados al maestro.
  const enlace = require('./clientesMaestro').enlazarPlataformas(db, yo);
  return { leidos: filas.length, nuevos, actualizados, quitados, sin_rut: sinRut, nuevos_en_maestro: enlace.creados };
}

function importarLista(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas importa listas.');
  const fuente = data && data.fuente;
  if (fuente !== 'HP' && fuente !== 'RLD') return { _validationError: true, message: 'Indica de dónde viene la lista: planilla HomePymes o intranet RLD.' };
  const l = leerLista_(data.filas);
  if (l.error) return { _validationError: true, message: l.error };
  if (!l.filas.length) return { _validationError: true, message: 'La planilla no trae clientes debajo de los encabezados.' };
  if (l.filas.length > 5000) return { _validationError: true, message: 'La planilla trae más de 5.000 filas: revisa que sea la lista de clientes.' };
  return Object.assign(fusionar_(db, fuente, l.filas, contexto), { con_rut: l.con_rut });
}

// Clientes de SIGSO (CAT_CLIENTES) vigentes: no bloqueados y con Estado «Activo» (sin Estado,
// manda «activo»), la misma regla de Credenciales › Claves de clientes.
// E4-c: la regla única vive en el maestro de clientes.
function vigente_(c) { return require('./clientesMaestro').vigente_(c); }
function traerSigso(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas actualiza la lista.');
  const filas = leer_(db, 'CAT_CLIENTES').filter(vigente_).map((c) => ({ nombre: texto_(c.razon_social, 200) || texto_(c.rut, 20), rut: normRut_(c.rut), cat_cliente_id: c.cliente_id }))
    .filter((f) => f.nombre);
  return fusionar_(db, 'SIGSO', filas, contexto);
}

// --- Equipo del departamento ---------------------------------------------------------------
function guardarEquipo(db, data, contexto) {
  const a = acceso_(db, contexto);
  if (!a.administra) return prohibido_('Solo quien administra arma el equipo del departamento.');
  data = data || {};
  const email = correo_(data.usuario_email);
  if (!email || email.indexOf('@') === -1) return { _validationError: true, message: 'Escribe el correo de la persona.' };
  const rol = ROLES_EQUIPO.some((r) => r[0] === data.rol) ? data.rol : 'APOYO';
  const actual = leer_(db, 'PLAT_EQUIPO').find((e) => correo_(e.usuario_email) === email);
  const activo = data.activo === undefined ? true : esVerdadero_(data.activo);
  if (actual) {
    actualizarFilaPorId_(db, 'PLAT_EQUIPO', 'equipo_id', actual.equipo_id, { nombre: texto_(data.nombre, 120) || actual.nombre, rol, activo });
  } else {
    if (!activo) return { ok: true };
    agregarFila_(db, 'PLAT_EQUIPO', { equipo_id: id_('PE'), usuario_email: email, nombre: texto_(data.nombre, 120), rol, activo: true, creado_en: ahora_(), creado_por: correo_(contexto.email) });
  }
  return { equipo: equipo_(db).map((e) => ({ equipo_id: e.equipo_id, usuario_email: e.usuario_email, nombre: e.nombre || '', rol: e.rol })) };
}

// Para la etapa 3 (plataformasTrabajo.js): la lista de clientes y subir el estado del traspaso.
function clientesPublicos_(db) { return clientes_(db).map(publico_).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')); }
// Sube el cliente a «capacitado» si estaba por traspasar o cargado (nunca lo baja), con historial.
function marcarCapacitado_(db, clienteId, contexto) {
  const c = clientes_(db).find((x) => x.cliente_id === clienteId);
  if (!c || ['PENDIENTE', 'CARGADO', ''].indexOf(c.estado || '') === -1) return false;
  actualizarFilaPorId_(db, 'PLAT_CLIENTES', 'cliente_id', clienteId, { estado: 'CAPACITADO', actualizado_en: ahora_(), actualizado_por: correo_(contexto && contexto.email) });
  historial_(db, clienteId, 'estado', c.estado || 'PENDIENTE', 'CAPACITADO', contexto);
  return true;
}

module.exports = {
  clientesPublicos_, marcarCapacitado_, PLATAFORMAS_LISTA: PLATAFORMAS,
  getPlataformas, guardarCliente, getHistorialCliente, importarLista, traerSigso, guardarEquipo,
  acceso_, avance_, clientes_: (db) => clientes_(db).map(publico_), normRut_, normNombre_, leerLista_, lunes_, PLATAFORMAS, ESTADOS, META_TRASPASO, TOPE_TRASPASO
};
