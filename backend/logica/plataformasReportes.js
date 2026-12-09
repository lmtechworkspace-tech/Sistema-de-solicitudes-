'use strict';

/**
 * plataformasReportes.js — Módulo Plataformas, etapa 4 (2026-12-09): Hoy, Checklist y Reportes.
 *
 *   Hoy        nada propio: junta lo que vence (capacitaciones de hoy y de la semana, las que
 *              pasaron sin cerrar, consultas pendientes, tareas de práctica, días a la meta).
 *   Checklist  por cliente y plataforma, cada módulo «probado / falla / no lo usa» (compromiso 7
 *              de MIN-2026-01: que los usuarios vayan probando los módulos). La lista de módulos
 *              de cada plataforma la arma la encargada (viene una propuesta para GDE y Gestión
 *              Integral, sacada de los tutoriales y reels).
 *   Reportes   del mes: por encargado (capacitaciones, personas capacitadas, consultas, material
 *              enviado, clientes traspasados), avance semanal del traspaso y % de uso por módulo
 *              (compromiso 26). Sale de lo que se anota en el día a día: nadie llena un informe.
 *
 *   PLAT_MODULOS    módulos de cada plataforma (nombre, orden, activo).
 *   PLAT_CHECKLIST  una fila por cliente y módulo: estado, nota, quién y cuándo.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const ESTADOS_CHK = [['SIN_PROBAR', 'Sin probar'], ['PROBADO', 'Probado'], ['FALLA', 'Falla'], ['NO_USA', 'No lo usa']];
// Propuesta inicial (se edita en «Módulos»): sale de los tutoriales y reels de cada plataforma.
const MODULOS_BASE = {
  GDE: ['Reclutamiento', 'Ingreso de trabajadores', 'Firma desde la obra', 'Asistencia', 'Prevención en terreno',
    'Documentación para el mandante', 'Reporte anónimo de riesgos', 'Accidentes y cumplimiento'],
  GI: ['Documentación de contratistas', 'Validación y cumplimiento', 'Checklist del prevencionista', 'Charlas de seguridad',
    'Charla AST', 'Permisos de trabajo', 'Estado de pago (PDF firmado)']
};

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function misCorreos_(c) { return [...new Set([].concat(c.emails || [], c.email || []).map(correo_).filter(Boolean))]; }
function ahora_() { return new Date().toISOString(); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function vivo_(r) { return r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo); }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Esta sección es del Departamento de Plataformas.' }; }
function P_() { return require('./plataformas'); }
// Hoy en Chile (UTC-3, como el resto del módulo).
function hoyCl_() { return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); }
function masDias_(iso, n) { return new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
function mesCl_(iso) { return iso ? new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 7) : ''; }
function equipo_(db) { return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo)); }
function evalua_(db, contexto, a) {
  if (a.administra) return true;
  const mios = new Set(misCorreos_(contexto || {}));
  return equipo_(db).some((e) => e.rol === 'ENCARGADA' && mios.has(correo_(e.usuario_email)));
}

// --- Módulos de cada plataforma -------------------------------------------------------------
// La primera vez que se piden, se siembran los de MODULOS_BASE (una sola vez por plataforma).
function modulos_(db) {
  let lista = leer_(db, 'PLAT_MODULOS');
  const sembradas = new Set(lista.map((m) => m.plataforma));
  let nuevos = false;
  Object.keys(MODULOS_BASE).forEach((p) => {
    if (sembradas.has(p)) return;
    MODULOS_BASE[p].forEach((nombre, i) => {
      agregarFila_(db, 'PLAT_MODULOS', { modulo_id: id_('MOD'), plataforma: p, nombre, orden: i + 1, activo: true, creado_en: ahora_(), creado_por: 'propuesta' });
    });
    nuevos = true;
  });
  if (nuevos) lista = leer_(db, 'PLAT_MODULOS');
  return lista.filter(vivo_).map((m) => ({ modulo_id: m.modulo_id, plataforma: m.plataforma, nombre: m.nombre, orden: Number(m.orden) || 0 }))
    .sort((a, b) => a.plataforma.localeCompare(b.plataforma) || a.orden - b.orden);
}

function guardarModulos(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!evalua_(db, contexto, a)) return prohibido_('Solo la encargada o quien administra cambian la lista de módulos.');
  data = data || {};
  const plat = texto_(data.plataforma, 10);
  if (!P_().PLATAFORMAS_LISTA.some((p) => p[0] === plat)) return invalido_('Plataforma no válida.');
  const nombres = (Array.isArray(data.modulos) ? data.modulos : []).map((n) => texto_(n, 80)).filter(Boolean)
    .filter((n, i, l) => l.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
  if (nombres.length > 40) return invalido_('Son más de 40 módulos: agrúpalos.');
  modulos_(db); // asegura la siembra antes de editar
  const actuales = leer_(db, 'PLAT_MODULOS').filter((m) => m.plataforma === plat && vivo_(m));
  const usados = new Set();
  nombres.forEach((nombre, i) => {
    const m = actuales.find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
    if (m) { usados.add(m.modulo_id); actualizarFilaPorId_(db, 'PLAT_MODULOS', 'modulo_id', m.modulo_id, { nombre, orden: i + 1 }); }
    else agregarFila_(db, 'PLAT_MODULOS', { modulo_id: id_('MOD'), plataforma: plat, nombre, orden: i + 1, activo: true, creado_en: ahora_(), creado_por: correo_(contexto.email) });
  });
  // Lo que se saca de la lista se desactiva (su historial en el checklist queda).
  actuales.filter((m) => !usados.has(m.modulo_id)).forEach((m) => actualizarFilaPorId_(db, 'PLAT_MODULOS', 'modulo_id', m.modulo_id, { activo: false }));
  return { modulos: modulos_(db).filter((m) => m.plataforma === plat) };
}

// --- Checklist por cliente ------------------------------------------------------------------
function getChecklist(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const mods = modulos_(db);
  const vivos = new Set(mods.map((m) => m.modulo_id));
  const marcas = leer_(db, 'PLAT_CHECKLIST').filter((c) => vivos.has(c.modulo_id)).map((c) => ({
    cliente_id: c.cliente_id, modulo_id: c.modulo_id, estado: c.estado || 'SIN_PROBAR', nota: c.nota || '',
    actualizado_en: c.actualizado_en || '', actualizado_por: c.actualizado_por || ''
  }));
  const clientes = P_().clientesPublicos_(db).map((c) => ({ cliente_id: c.cliente_id, nombre: c.nombre, plataformas: c.plataformas, estado: c.estado }));
  return {
    acceso: { edita: a.edita, evalua: evalua_(db, contexto, a) },
    plataformas: P_().PLATAFORMAS_LISTA.map(([id, nombre]) => ({ id, nombre })),
    estados: ESTADOS_CHK.map(([id, nombre]) => ({ id, nombre })),
    modulos: mods, marcas, clientes,
    uso: usoPorModulo_(mods, marcas, clientes)
  };
}

// % de uso de cada módulo: de los clientes que usan esa plataforma, cuántos lo tienen probado.
function usoPorModulo_(mods, marcas, clientes) {
  const porClave = new Map(marcas.map((m) => [m.cliente_id + '|' + m.modulo_id, m]));
  return mods.map((m) => {
    const suyos = clientes.filter((c) => (c.plataformas || []).indexOf(m.plataforma) !== -1);
    const est = suyos.map((c) => (porClave.get(c.cliente_id + '|' + m.modulo_id) || {}).estado || 'SIN_PROBAR');
    const cuentan = est.filter((e) => e !== 'NO_USA').length;
    const probados = est.filter((e) => e === 'PROBADO').length;
    return { modulo_id: m.modulo_id, plataforma: m.plataforma, nombre: m.nombre, clientes: suyos.length, cuentan,
      probados, fallas: est.filter((e) => e === 'FALLA').length, no_usa: est.filter((e) => e === 'NO_USA').length,
      pct: cuentan ? Math.round((probados * 100) / cuentan) : 0 };
  });
}

function guardarChecklist(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.edita) return prohibido_('Solo el Departamento de Plataformas marca el checklist.');
  data = data || {};
  const cliente = P_().clientesPublicos_(db).find((c) => c.cliente_id === data.cliente_id);
  if (!cliente) return invalido_('Ese cliente no está en la lista.');
  const mod = modulos_(db).find((m) => m.modulo_id === data.modulo_id);
  if (!mod) return invalido_('Ese módulo ya no está en la lista.');
  const estado = ESTADOS_CHK.some((e) => e[0] === data.estado) ? data.estado : null;
  if (!estado) return invalido_('Estado no válido.');
  const nota = data.nota === undefined ? undefined : texto_(data.nota, 500);
  if (estado === 'FALLA' && nota !== undefined && !nota) return invalido_('Cuenta qué falla, para que desarrollo lo pueda arreglar.');
  const actual = leer_(db, 'PLAT_CHECKLIST').find((c) => c.cliente_id === cliente.cliente_id && c.modulo_id === mod.modulo_id);
  const cambios = { estado, actualizado_en: ahora_(), actualizado_por: correo_(contexto.email) };
  if (nota !== undefined) cambios.nota = nota;
  if (actual) actualizarFilaPorId_(db, 'PLAT_CHECKLIST', 'checklist_id', actual.checklist_id, cambios);
  else agregarFila_(db, 'PLAT_CHECKLIST', Object.assign({ checklist_id: id_('CHK'), cliente_id: cliente.cliente_id, modulo_id: mod.modulo_id, nota: '' }, cambios));
  return { ok: true };
}

// --- Hoy ------------------------------------------------------------------------------------
function getHoy(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const mios = new Set(misCorreos_(contexto));
  const hoy = hoyCl_(), semana = masDias_(hoy, 7);
  const clientes = P_().clientesPublicos_(db);
  const nombre = new Map(clientes.map((c) => [c.cliente_id, c.nombre]));
  const caps = leer_(db, 'PLAT_CAPACITACIONES').filter(vivo_).filter((c) => c.estado === 'PROGRAMADA');
  const cap = (c) => ({ capacitacion_id: c.capacitacion_id, fecha: c.fecha, hora: c.hora || '', tema: c.tema, plataforma: c.plataforma,
    cliente: nombre.get(c.cliente_id) || '', mia: mios.has(correo_(c.capacitador_email)), capacitador_email: c.capacitador_email || '' });
  const orden = (x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora);
  const sop = leer_(db, 'PLAT_SOPORTE').filter(vivo_).filter((s) => s.estado === 'PENDIENTE')
    .map((s) => ({ soporte_id: s.soporte_id, fecha: s.fecha, tema: s.tema, plataforma: s.plataforma, ticket: s.ticket || '', cliente: nombre.get(s.cliente_id) || '',
      mia: mios.has(correo_(s.atendido_por)), atendido_por: s.atendido_por || '' }))
    .sort((x, y) => (y.mia - x.mia) || x.fecha.localeCompare(y.fecha));
  // Tareas de práctica: las mías si soy practicante; las entregadas por revisar si evalúo.
  const ev = evalua_(db, contexto, a);
  const nombresEq = new Map(equipo_(db).map((e) => [correo_(e.usuario_email), e.nombre || e.usuario_email]));
  const tareas = leer_(db, 'PLAT_TAREAS').filter(vivo_).filter((t) =>
    (mios.has(correo_(t.usuario_email)) && t.estado === 'PENDIENTE') || (ev && t.estado === 'ENTREGADA'))
    .map((t) => ({ tarea_id: t.tarea_id, titulo: t.titulo, fecha_limite: t.fecha_limite || '', estado: t.estado,
      practicante: nombresEq.get(correo_(t.usuario_email)) || t.usuario_email, mia: mios.has(correo_(t.usuario_email)) }))
    .sort((x, y) => String(x.fecha_limite || '9').localeCompare(String(y.fecha_limite || '9')));
  const cuentan = clientes.filter((c) => c.estado !== 'NO_APLICA');
  const fallas = leer_(db, 'PLAT_CHECKLIST').filter((c) => c.estado === 'FALLA').length;
  // Mesa de control v3 (2026-12-09): una línea por cliente para el gráfico del traspaso. Solo datos
  // anotados: el día en que llegó a cada etapa (historial), su próxima capacitación programada y la
  // que pasó sin cerrar. No se proyecta nada.
  const RANGO = { PENDIENTE: 0, CARGADO: 1, CAPACITADO: 2, OPERANDO: 3 };
  const hitos = new Map();
  leer_(db, 'PLAT_CLIENTES_HIST').filter((h) => h.campo === 'estado').sort((x, y) => String(x.fecha).localeCompare(String(y.fecha))).forEach((h) => {
    const r = RANGO[h.despues];
    if (!r) return;
    const m = hitos.get(h.cliente_id) || {};
    const dia = new Date(Date.parse(h.fecha) - 3 * 3600e3).toISOString().slice(0, 10);
    ['CARGADO', 'CAPACITADO', 'OPERANDO'].forEach((e) => { if (r >= RANGO[e] && !m[e]) m[e] = dia; });
    hitos.set(h.cliente_id, m);
  });
  const lineas = cuentan.map((c) => {
    const suyas = caps.filter((k) => k.cliente_id === c.cliente_id).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
    const prox = suyas.find((k) => k.fecha >= hoy), atrasada = suyas.find((k) => k.fecha < hoy);
    return { cliente_id: c.cliente_id, nombre: c.nombre, estado: c.estado, hitos: hitos.get(c.cliente_id) || {},
      programada: prox ? prox.fecha : '', sin_cerrar: atrasada ? atrasada.fecha : '' };
  });
  return {
    hoy, meta: P_().META_TRASPASO, tope: P_().TOPE_TRASPASO, lineas,
    capacitaciones_hoy: caps.filter((c) => c.fecha === hoy).map(cap).sort(orden),
    capacitaciones_semana: caps.filter((c) => c.fecha > hoy && c.fecha <= semana).map(cap).sort(orden),
    sin_cerrar: caps.filter((c) => c.fecha < hoy).map(cap).sort(orden),
    soporte_pendiente: sop, tareas, evalua: ev,
    traspaso: { total: cuentan.length, listos: cuentan.filter((c) => c.estado === 'CAPACITADO' || c.estado === 'OPERANDO').length,
      sin_empezar: cuentan.filter((c) => c.estado === 'PENDIENTE').length, sin_plataforma: cuentan.filter((c) => !(c.plataformas || []).length).length },
    fallas_abiertas: fallas,
    sesiones: require('./plataformasEquipo').sesionesProximas_(db, contexto, hoy, semana),
    // Plantilla 3.0: cada total de Hoy trae sus partes, y las partes suman el total.
    por_estado: ['PENDIENTE', 'CARGADO', 'CAPACITADO', 'OPERANDO'].map((e) => ({ estado: e, n: cuentan.filter((c) => c.estado === e).length })),
    pedidos: require('./plataformasPedidos').resumenHoy_(db, contexto, 6),
    habilitaciones: habilitaciones_(db)
  };
}
// Persona × plataforma asignada, por nivel. «Habilitadas» cuenta también a las formadoras.
function habilitaciones_(db) {
  const activos = new Set(equipo_(db).map((e) => correo_(e.usuario_email)));
  const filas = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).filter((h) => activos.has(correo_(h.usuario_email)));
  const habilitadas = filas.filter((h) => h.nivel === 'HABILITADA' || h.nivel === 'FORMADORA').length;
  const formacion = filas.filter((h) => h.nivel === 'FORMACION').length;
  return { total: filas.length, habilitadas, formacion, sin_nivel: filas.length - habilitadas - formacion };
}

// --- Reporte del mes ------------------------------------------------------------------------
function getReporte(db, data, contexto) {
  const a = P_().acceso_(db, contexto);
  if (!a.ve) return prohibido_();
  const mes = /^\d{4}-\d{2}$/.test(String(data && data.mes || '')) ? data.mes : hoyCl_().slice(0, 7);
  const enMes = (f) => String(f || '').slice(0, 7) === mes;
  const eq = equipo_(db);
  const personas = new Map();
  const persona = (email) => {
    const k = correo_(email) || '(sin asignar)';
    if (!personas.has(k)) {
      const e = eq.find((x) => correo_(x.usuario_email) === k);
      personas.set(k, { email: k, nombre: e ? (e.nombre || k) : k, rol: e ? e.rol : '', capacitaciones: 0, personas_capacitadas: 0,
        clientes_capacitados: new Set(), consultas: 0, consultas_pendientes: 0, material_enviado: 0, traspasados: 0, checklist: 0 });
    }
    return personas.get(k);
  };
  eq.forEach((e) => persona(e.usuario_email));
  const asis = leer_(db, 'PLAT_ASISTENTES').filter(vivo_);
  const caps = leer_(db, 'PLAT_CAPACITACIONES').filter(vivo_).filter((c) => c.estado === 'REALIZADA' && enMes(c.fecha));
  caps.forEach((c) => {
    const p = persona(c.capacitador_email);
    p.capacitaciones++;
    p.personas_capacitadas += asis.filter((x) => x.capacitacion_id === c.capacitacion_id && esVerdadero_(x.asistio)).length;
    p.clientes_capacitados.add(c.cliente_id);
  });
  const sop = leer_(db, 'PLAT_SOPORTE').filter(vivo_).filter((s) => enMes(s.fecha));
  sop.forEach((s) => {
    const p = persona(s.atendido_por);
    p.consultas++;
    if (s.estado === 'PENDIENTE') p.consultas_pendientes++;
    try { p.material_enviado += JSON.parse(s.materiales || '[]').length; } catch (err) { /* sin material */ }
  });
  // Lo que se envió desde la Biblioteca («¿Qué le envío?») también es información entregada.
  const delEquipo = new Set(eq.map((e) => correo_(e.usuario_email)));
  leer_(db, 'BIBLIOTECA_ENVIOS').filter((e) => mesCl_(e.fecha) === mes && delEquipo.has(correo_(e.usuario_email)))
    .forEach((e) => { persona(e.usuario_email).material_enviado++; });
  // Traspasados: la primera vez que cada cliente llegó a capacitado u operando, este mes.
  const hist = leer_(db, 'PLAT_CLIENTES_HIST').filter((h) => h.campo === 'estado' && (h.despues === 'CAPACITADO' || h.despues === 'OPERANDO'))
    .sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)));
  const primera = new Map();
  hist.forEach((h) => { if (!primera.has(h.cliente_id)) primera.set(h.cliente_id, h); });
  primera.forEach((h) => { if (mesCl_(h.fecha) === mes) persona(h.usuario_email).traspasados++; });
  leer_(db, 'PLAT_CHECKLIST').filter((c) => mesCl_(c.actualizado_en) === mes && c.estado !== 'SIN_PROBAR')
    .forEach((c) => { persona(c.actualizado_por).checklist++; });

  const filas = [...personas.values()].map((p) => Object.assign(p, { clientes_capacitados: p.clientes_capacitados.size }))
    .filter((p) => p.rol || p.capacitaciones || p.consultas || p.material_enviado || p.traspasados || p.checklist)
    .sort((x, y) => (y.capacitaciones + y.consultas) - (x.capacitaciones + x.consultas) || x.nombre.localeCompare(y.nombre, 'es'));
  const total = filas.reduce((t, p) => {
    ['capacitaciones', 'personas_capacitadas', 'consultas', 'consultas_pendientes', 'material_enviado', 'traspasados', 'checklist'].forEach((k) => { t[k] = (t[k] || 0) + p[k]; });
    return t;
  }, {});
  const clientes = P_().clientesPublicos_(db);
  const nombre = new Map(clientes.map((c) => [c.cliente_id, c.nombre]));
  // Por plataforma: capacitaciones y consultas del mes.
  const porPlataforma = P_().PLATAFORMAS_LISTA.map(([id, n]) => ({
    id, nombre: n, clientes: clientes.filter((c) => (c.plataformas || []).indexOf(id) !== -1).length,
    capacitaciones: caps.filter((c) => c.plataforma === id).length, consultas: sop.filter((s) => s.plataforma === id).length
  })).filter((p) => p.clientes || p.capacitaciones || p.consultas);
  // Clientes con más consultas del mes (dónde poner más capacitación).
  const cuenta = {};
  sop.forEach((s) => { cuenta[s.cliente_id] = (cuenta[s.cliente_id] || 0) + 1; });
  const masConsultas = Object.keys(cuenta).map((id) => ({ cliente: nombre.get(id) || id, consultas: cuenta[id] }))
    .sort((x, y) => y.consultas - x.consultas).slice(0, 10);
  const chk = getChecklist(db, {}, contexto);
  return {
    por_cliente: porCliente_(db, clientes, chk, sop, mes, eq),
    mes, encargados: filas, total, por_plataforma: porPlataforma, mas_consultas: masConsultas,
    avance: P_().avance_(db, clientes, 12),
    uso_modulos: chk.uso || [],
    meses: mesesDisponibles_(db, mes)
  };
}
// Uso por cliente (compromiso 26: «uso por módulo y por cliente»): módulos probados de sus plataformas,
// fallas, capacitaciones realizadas (a la fecha), consultas y material del mes.
function porCliente_(db, clientes, chk, sopMes, mes, eq) {
  const vivos = new Set((chk.modulos || []).map((m) => m.modulo_id));
  const modPorPlat = {};
  (chk.modulos || []).forEach((m) => { modPorPlat[m.plataforma] = (modPorPlat[m.plataforma] || 0) + 1; });
  const marcas = (chk.marcas || []).filter((m) => vivos.has(m.modulo_id));
  const caps = leer_(db, 'PLAT_CAPACITACIONES').filter(vivo_).filter((c) => c.estado === 'REALIZADA');
  const delEquipo = new Set(eq.map((e) => correo_(e.usuario_email)));
  const env = leer_(db, 'BIBLIOTECA_ENVIOS').filter((e) => e.cliente_id && mesCl_(e.fecha) === mes);
  const nombres = new Map(eq.map((e) => [correo_(e.usuario_email), e.nombre || e.usuario_email]));
  return clientes.filter((c) => c.estado !== 'NO_APLICA').map((c) => {
    const mods = (c.plataformas || []).reduce((t, p) => t + (modPorPlat[p] || 0), 0);
    const suyas = marcas.filter((m) => m.cliente_id === c.cliente_id);
    const noUsa = suyas.filter((m) => m.estado === 'NO_USA').length;
    const probados = suyas.filter((m) => m.estado === 'PROBADO').length;
    const cuentan = Math.max(0, mods - noUsa);
    return { cliente_id: c.cliente_id, nombre: c.nombre, plataformas: c.plataformas, estado: c.estado,
      encargado: c.encargado_email ? (nombres.get(correo_(c.encargado_email)) || c.encargado_email) : '',
      modulos: cuentan, probados, fallas: suyas.filter((m) => m.estado === 'FALLA').length, pct: cuentan ? Math.round(probados * 100 / cuentan) : 0,
      capacitaciones: caps.filter((x) => x.cliente_id === c.cliente_id).length,
      consultas_mes: sopMes.filter((s) => s.cliente_id === c.cliente_id).length,
      envios_mes: env.filter((e) => e.cliente_id === c.cliente_id).length + sopMes.filter((s) => s.cliente_id === c.cliente_id).reduce((t, s) => { try { return t + JSON.parse(s.materiales || '[]').length; } catch (err) { return t; } }, 0) };
  }).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
}
function mesesDisponibles_(db, pedido) {
  const set = new Set([hoyCl_().slice(0, 7), pedido]);
  leer_(db, 'PLAT_CAPACITACIONES').forEach((c) => { if (c.fecha) set.add(String(c.fecha).slice(0, 7)); });
  leer_(db, 'PLAT_SOPORTE').forEach((s) => { if (s.fecha) set.add(String(s.fecha).slice(0, 7)); });
  return [...set].filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().reverse().slice(0, 24);
}

module.exports = { getHoy, getChecklist, guardarChecklist, guardarModulos, getReporte, MODULOS_BASE, usoPorModulo_ };
