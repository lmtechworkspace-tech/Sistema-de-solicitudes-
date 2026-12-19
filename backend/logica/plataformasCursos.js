'use strict';

/**
 * plataformasCursos.js — Plataformas 2.0: formación y habilitación POR PLATAFORMA (2026-12-09).
 *
 * Decisiones del dueño (doc «Formación y habilitación por plataforma», 09-12, las 11 «Sí»):
 *   1. Se habilita con 85 %.                       2. Nota = 70 % evaluaciones + 30 % práctica.
 *   3. Además, 10 pedidos con visto bueno en esa plataforma.
 *   4. SIGSO avisa «lista para habilitar» y la encargada confirma.
 *   5. El equipo actual: la encargada declara su nivel al partir, sin rendir.
 *   6. Habilitada = toma pedidos sin asignar, cierra sin revisión y capacita clientes de esa plataforma.
 *   7. Formadora = 3 meses habilitada + 90 %; da vistos buenos y sesiones internas.
 *   8. Módulo obligatorio nuevo (o versión nueva): sigue habilitada, con «actualización pendiente» y 30 días.
 *   9. Plataformas internas (SIGSO, PortalAsesor): curso de inducción, sin niveles.
 *  10. La nota de práctica institucional se mantiene; su 40 % de evaluaciones toma estas notas.
 *  11. El certificado lo firma la encargada.
 * Y (09-12): cursos, módulos y preguntas los edita quien administra y la encargada, porque falta
 * mucho material por subir. La carga inicial está en plataformasCursosBase.js (solo la primera vez).
 *
 *   PLAT_CURSOS          un curso por plataforma (tipo PLATAFORMA con niveles, o INTERNA sin niveles).
 *   PLAT_CURSO_MODULOS         módulos del curso: OBLIGATORIO / COMPLEMENTARIO / PREPARACION, con sus videos
 *                        (códigos de la Biblioteca), versión y «vigente desde».
 *   PLAT_PREGUNTAS       banco de preguntas del módulo; cada intento saca 8 al azar.
 *   PLAT_CURSO_INTENTOS  cada intento: qué preguntas salieron, respuestas y nota. El servidor corrige
 *                        y nunca manda la respuesta correcta a quien rinde.
 *   PLAT_HABILITACIONES  persona × plataforma: nivel FORMACION / HABILITADA / FORMADORA.
 *   PLAT_PRACTICA_EVAL   los 4 criterios de la encargada (1 a 5), el último vale.
 *   PLAT_FORMACION_HIST  lo que pasó (asignó, declaró, confirmó, comentó).
 * El certificado de nivel va en BIBLIOTECA_CERTIFICADOS con código «HAB-<plataforma>».
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const NOTA_MODULO = 80;      // un módulo se aprueba con 80 %
const NOTA_HAB = 85;         // decisión 1
const PESO_EVAL = 0.7;       // decisión 2
const PEDIDOS_HAB = 10;      // decisión 3
const NOTA_FORM = 90;        // decisión 7
const DIAS_FORM = 90;        // 3 meses habilitada
const DIAS_ACTUALIZAR = 30;  // decisión 8
const DIAS_SIN_AVANCE = 30;
const PREGUNTAS_POR_INTENTO = 8;
const MIN_PREGUNTAS = 4;     // un módulo con menos preguntas activas no se evalúa (solo se ve)
const ESPERA_MIN = 2;
const MAX_INTENTOS_DIA = 5;
const CRITERIOS = [
  ['flujo', 'Conoce el flujo'], ['sin_ayuda', 'Resuelve sin ayuda'], ['explica', 'Explica bien al cliente'], ['registra', 'Registra lo que hizo']
];
const NIVELES = [['FORMACION', 'En formación'], ['HABILITADA', 'Habilitada'], ['FORMADORA', 'Formadora']];
const TIPOS_MODULO = [['OBLIGATORIO', 'Obligatorio'], ['COMPLEMENTARIO', 'Complementario'], ['PREPARACION', 'En preparación']];
// Colores de cada plataforma (certificado y pantallas).
const COLORES = { GDE: '#1E4FC2', GI: '#2BD698', HPD: '#E8572A', TASKY: '#7A4BD8', AZEMI: '#0B6478', SIGSO: '#0B6478', PORTALASESOR: '#0B6478' };
const DIA = 86400000;

// --- Utilidades ----------------------------------------------------------------------------
let reloj_ = () => Date.now();
function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function vivo_(r) { return r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo); }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function ahora_() { return new Date(reloj_()).toISOString(); }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Esto es del Departamento de Plataformas.' }; }
function misCorreos_(c) { return [...new Set([].concat(c.emails || [], c.email || []).map(correo_).filter(Boolean))]; }
function json_(v, def) {
  if (Array.isArray(v) || (v && typeof v === 'object')) return v;
  try { const x = JSON.parse(v); return x === null || x === undefined ? def : x; } catch (e) { return def; }
}
function P_() { return require('./plataformas'); }
function nombrePlat_(id) {
  const x = P_().PLATAFORMAS_LISTA.find((p) => p[0] === id);
  if (x) return x[1];
  return id === 'SIGSO' ? 'SIGSO' : id === 'PORTALASESOR' ? 'PortalAsesor' : id;
}
function plataformasConNivel_() { return P_().PLATAFORMAS_LISTA.filter((p) => p[0] !== 'OTRA').map((p) => p[0]); }
function equipo_(db) {
  return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo))
    .map((e) => ({ usuario_email: correo_(e.usuario_email), nombre: e.nombre || e.usuario_email, rol: e.rol || 'APOYO', creado_en: e.creado_en || '' }));
}
function nombreDe_(db, email) {
  const e = equipo_(db).find((x) => x.usuario_email === correo_(email));
  if (e) return e.nombre;
  const c = leer_(db, 'CUENTAS_PORTAL').find((x) => correo_(x.email || x.usuario_email) === correo_(email));
  return (c && c.nombre) || email;
}
// Quién es: encarga (administra o ENCARGADA) edita cursos y confirma niveles; jefatura (GERENCIA) mira todo.
function quien_(db, contexto) {
  const a = P_().acceso_(db, contexto);
  const mios = new Set(misCorreos_(contexto));
  const yo = equipo_(db).find((e) => mios.has(e.usuario_email));
  const encarga = !!(a.administra || (yo && yo.rol === 'ENCARGADA'));
  const jefatura = !encarga && contexto.rol === 'GERENCIA';
  return { email: correo_(contexto.email), mios, yo, encarga, jefatura, ve: a.ve, equipo: !!yo, nombre: (yo && yo.nombre) || contexto.nombre || contexto.email };
}
function hist_(db, email, plataforma, accion, textoLibre, contexto) {
  agregarFila_(db, 'PLAT_FORMACION_HIST', {
    hist_id: id_('fh'), usuario_email: correo_(email), plataforma, fecha: ahora_(), accion, texto: texto_(textoLibre, 2000),
    por_email: correo_(contexto && contexto.email), por_nombre: contexto ? nombreDe_(db, contexto.email) : ''
  });
}

// --- Carga inicial (una sola vez) -----------------------------------------------------------
function sembrar_(db) {
  if (leer_(db, 'PLAT_CURSOS').length) return;
  let BANCO = {};
  try { BANCO = require('./bibliotecaEvaluacionesBanco').BANCO; } catch (err) { BANCO = {}; }
  const { CURSOS } = require('./plataformasCursosBase');
  const ahora = ahora_();
  CURSOS.forEach((c, ci) => {
    const cursoId = id_('cur');
    agregarFila_(db, 'PLAT_CURSOS', { curso_id: cursoId, plataforma: c.plataforma, tipo: c.tipo, titulo: c.titulo, descripcion: c.descripcion || '',
      orden: ci + 1, activo: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: 'carga inicial' });
    c.modulos.forEach((m, mi) => {
      const modId = id_('mod');
      agregarFila_(db, 'PLAT_CURSO_MODULOS', { modulo_id: modId, curso_id: cursoId, orden: mi + 1, titulo: m.titulo, descripcion: m.descripcion || '',
        codigos: JSON.stringify(m.codigos || []), tipo: m.tipo, version: 1, vigente_desde: ahora, activo: 'TRUE',
        creado_en: ahora, actualizado_en: ahora, actualizado_por: 'carga inicial' });
      const preguntas = m.banco && BANCO[m.banco]
        ? BANCO[m.banco].preguntas.map((p) => ({ t: p.texto, o: p.opciones, c: p.correcta }))
        : (m.preguntas || []);
      preguntas.forEach((p) => agregarFila_(db, 'PLAT_PREGUNTAS', {
        pregunta_id: id_('pre'), modulo_id: modId, texto: p.t, opciones: JSON.stringify(p.o), correcta: p.c, activa: 'TRUE',
        creado_en: ahora, actualizado_en: ahora, actualizado_por: 'carga inicial' }));
    });
  });
}
// Desde cuándo existe la formación por plataforma (la carga inicial). Antes de eso no había niveles.
function inicioFormacion_(db) {
  const f = leer_(db, 'PLAT_CURSOS').map((c) => c.creado_en).filter(Boolean).sort();
  return f[0] || '';
}

// --- Lectura del catálogo -----------------------------------------------------------------
function cache_(db) {
  const cursos = leer_(db, 'PLAT_CURSOS').filter(vivo_).sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0));
  const modulos = leer_(db, 'PLAT_CURSO_MODULOS').filter(vivo_).sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0));
  const preguntas = leer_(db, 'PLAT_PREGUNTAS').filter((p) => esVerdadero_(p.activa));
  const nPreg = {};
  preguntas.forEach((p) => { nPreg[p.modulo_id] = (nPreg[p.modulo_id] || 0) + 1; });
  let materiales = [];
  try { materiales = require('./biblioteca').materiales_(db); } catch (err) { materiales = []; }
  return {
    cursos, modulos, preguntas, nPreg, materiales,
    intentos: leer_(db, 'PLAT_CURSO_INTENTOS').filter((i) => i.estado === 'CERRADO'),
    vistas: leer_(db, 'BIBLIOTECA_VISTAS'),
    habs: leer_(db, 'PLAT_HABILITACIONES').filter(vivo_),
    practicas: leer_(db, 'PLAT_PRACTICA_EVAL'),
    pedidos: leer_(db, 'PLAT_PEDIDOS').filter(vivo_),
    hist: leer_(db, 'PLAT_FORMACION_HIST')
  };
}
function evaluable_(m, cache) { return m.tipo !== 'PREPARACION' && (cache.nPreg[m.modulo_id] || 0) >= MIN_PREGUNTAS; }
function cursoDe_(cache, plataforma) { return cache.cursos.find((c) => c.plataforma === plataforma) || null; }
function modulosDe_(cache, cursoId) { return cache.modulos.filter((m) => m.curso_id === cursoId); }
function materialesDe_(m, cache, vistos) {
  return json_(m.codigos, []).map((cod) => {
    const mat = cache.materiales.find((x) => x.codigo === cod);
    return { codigo: cod, titulo: mat ? mat.titulo : '', material_id: mat ? mat.material_id : '', link: mat ? (mat.link || '') : '',
      en_biblioteca: !!mat, visto: !!(mat && vistos.has(mat.material_id)) };
  });
}

// --- Estado de una persona en un módulo y en una plataforma -----------------------------------
function estadoModulo_(m, cache, mios, vistos) {
  const version = Number(m.version) || 1;
  const suyos = cache.intentos.filter((i) => i.modulo_id === m.modulo_id && mios.has(correo_(i.usuario_email)));
  const vigentes = suyos.filter((i) => (Number(i.version) || 1) === version);
  const mejor = vigentes.reduce((a, i) => Math.max(a, Number(i.pct) || 0), 0);
  const mats = materialesDe_(m, cache, vistos);
  const vioTodo = mats.filter((x) => x.en_biblioteca).every((x) => x.visto);
  const evalua = evaluable_(m, cache);
  let estado;
  if (m.tipo === 'PREPARACION') estado = 'PREPARACION';
  else if (evalua) estado = vigentes.length ? (mejor >= NOTA_MODULO ? 'APROBADO' : 'REPROBADO') : 'PENDIENTE';
  else estado = mats.some((x) => x.en_biblioteca) && vioTodo ? 'VISTO' : 'PENDIENTE';
  const ultimo = suyos.map((i) => i.fecha).sort().pop() || '';
  return {
    modulo_id: m.modulo_id, titulo: m.titulo, descripcion: m.descripcion || '', tipo: m.tipo, version, vigente_desde: m.vigente_desde || '',
    evaluable: evalua, preguntas: cache.nPreg[m.modulo_id] || 0, materiales: mats, vio_todo: vioTodo,
    estado, listo: estado === 'APROBADO' || estado === 'VISTO', mejor_pct: vigentes.length ? mejor : null, intentos: vigentes.length,
    intentos_antiguos: suyos.length - vigentes.length, ultimo
  };
}
function practicaDe_(cache, email, plataforma) {
  const r = cache.practicas.filter((p) => correo_(p.usuario_email) === correo_(email) && p.plataforma === plataforma)
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).pop();
  if (!r) return null;
  const c = json_(r.criterios, {});
  const vals = CRITERIOS.map(([k]) => Number(c[k]) || 0).filter((n) => n >= 1 && n <= 5);
  if (vals.length < CRITERIOS.length) return null;
  const pct = Math.round((vals.reduce((a, b) => a + b, 0) / (vals.length * 5)) * 100);
  return { criterios: c, pct, comentario: r.comentario || '', fecha: r.fecha, evaluado_por: r.evaluado_por || '' };
}
function habDe_(cache, email, plataforma) {
  return cache.habs.find((h) => correo_(h.usuario_email) === correo_(email) && h.plataforma === plataforma) || null;
}

/** Todo lo que se sabe de una persona en una plataforma (o curso interno). */
function estadoPlataforma_(db, cache, email, plataforma) {
  const mios = new Set([correo_(email)]);
  const vistos = new Set(cache.vistas.filter((v) => mios.has(correo_(v.usuario_email))).map((v) => v.material_id));
  const curso = cursoDe_(cache, plataforma);
  const mods = curso ? modulosDe_(cache, curso.curso_id).map((m) => estadoModulo_(m, cache, mios, vistos)) : [];
  const oblig = mods.filter((m) => m.tipo === 'OBLIGATORIO');
  const evaluados = oblig.filter((m) => m.evaluable);
  const evalPct = evaluados.length ? Math.round(evaluados.reduce((a, m) => a + (m.mejor_pct || 0), 0) / evaluados.length) : null;
  const interno = curso && curso.tipo === 'INTERNA';
  const avance = oblig.length ? Math.round((oblig.filter((m) => m.listo).length * 100) / oblig.length) : 0;
  const ultimoMod = mods.map((m) => m.ultimo).filter(Boolean).sort().pop() || '';
  if (interno) {
    return { plataforma, nombre: nombrePlat_(plataforma), interno: true, curso: curso ? { curso_id: curso.curso_id, titulo: curso.titulo, descripcion: curso.descripcion } : null,
      modulos: mods, avance, completo: oblig.length > 0 && oblig.every((m) => m.listo) };
  }
  const h = habDe_(cache, email, plataforma);
  const practica = practicaDe_(cache, email, plataforma);
  const nota = evalPct !== null && practica ? Math.round(PESO_EVAL * evalPct + (1 - PESO_EVAL) * practica.pct) : null;
  const vb = cache.pedidos.filter((p) => correo_(p.resuelto_por) === correo_(email) && p.plataforma === plataforma && esVerdadero_(p.revisado)).length;
  const nivel = h ? (h.nivel || 'FORMACION') : null;
  const obligListos = oblig.length > 0 && oblig.every((m) => m.listo);
  const requisitos = [
    { id: 'modulos', texto: 'Módulos obligatorios aprobados', ok: obligListos && evaluados.length > 0, detalle: oblig.filter((m) => m.listo).length + ' de ' + oblig.length },
    { id: 'practica', texto: 'Práctica evaluada por la encargada', ok: !!practica, detalle: practica ? practica.pct + ' %' : 'Falta' },
    { id: 'nota', texto: 'Nota ' + NOTA_HAB + ' % o más', ok: nota !== null && nota >= NOTA_HAB, detalle: nota !== null ? nota + ' %' : '—' },
    { id: 'pedidos', texto: PEDIDOS_HAB + ' pedidos con visto bueno en ' + nombrePlat_(plataforma), ok: vb >= PEDIDOS_HAB, detalle: vb + ' de ' + PEDIDOS_HAB }
  ];
  const listaHab = nivel === 'FORMACION' && requisitos.every((r) => r.ok);
  const desdeHab = h && h.habilitada_en ? Date.parse(h.habilitada_en) : null;
  const diasHab = desdeHab ? Math.floor((reloj_() - desdeHab) / DIA) : 0;
  const listaForm = nivel === 'HABILITADA' && diasHab >= DIAS_FORM && nota !== null && nota >= NOTA_FORM && obligListos;
  // Actualización pendiente: obligatorios vigentes desde después de su nivel, sin aprobar.
  let actualizacion = [];
  if ((nivel === 'HABILITADA' || nivel === 'FORMADORA') && desdeHab) {
    actualizacion = oblig.filter((m) => !m.listo && m.vigente_desde && Date.parse(m.vigente_desde) > desdeHab).map((m) => {
      const vence = Date.parse(m.vigente_desde) + DIAS_ACTUALIZAR * DIA;
      return { modulo_id: m.modulo_id, titulo: m.titulo, version: m.version, vence: new Date(vence).toISOString(), vencida: reloj_() > vence };
    });
  }
  const actividad = [ultimoMod, practica && practica.fecha, h && h.asignado_en].filter(Boolean).sort().pop() || '';
  const sinAvance = nivel === 'FORMACION' && actividad && reloj_() - Date.parse(actividad) > DIAS_SIN_AVANCE * DIA;
  return {
    plataforma, nombre: nombrePlat_(plataforma), color: COLORES[plataforma] || '#0B6478', interno: false,
    curso: curso ? { curso_id: curso.curso_id, titulo: curso.titulo, descripcion: curso.descripcion } : null,
    nivel, nivel_nombre: nivel ? (NIVELES.find((n) => n[0] === nivel) || [])[1] : 'Sin asignar', declarado: !!(h && esVerdadero_(h.declarado)),
    asignado_en: (h && h.asignado_en) || '', habilitada_en: (h && h.habilitada_en) || '', formadora_en: (h && h.formadora_en) || '',
    certificado_id: (h && h.certificado_id) || '',
    modulos: mods, avance, eval_pct: evalPct, practica, nota, pedidos_vb: vb, requisitos,
    lista_habilitar: listaHab, lista_formadora: listaForm, dias_habilitada: diasHab,
    actualizacion, ultima_actividad: actividad, sin_avance: !!sinAvance
  };
}

/** Nivel de una persona en una plataforma (lo usa Pedidos). null = sin asignar. */
function nivelEn_(db, email, plataforma) {
  const h = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).find((x) => correo_(x.usuario_email) === correo_(email) && x.plataforma === plataforma);
  return h ? (h.nivel || 'FORMACION') : null;
}
/**
 * ¿Lo que resuelve esta persona en esta plataforma queda «por revisar»? (decisión 6)
 * - Encargada: nunca. Habilitada o formadora en esa plataforma: no. En formación: sí.
 * - Sin nivel en esa plataforma: sí, salvo quien ya estaba en el equipo antes de que existiera la
 *   formación por plataforma y todavía no tiene nada declarado (decisión 5: la encargada lo declara;
 *   mientras tanto sigue como antes: solo el practicante pasa por revisión).
 * - Pedido sin plataforma (alta, cambio, otro): basta estar habilitada en alguna.
 */
function requiereRevision_(db, email, plataforma) {
  const e = equipo_(db).find((x) => x.usuario_email === correo_(email));
  if (!e) return false;
  if (e.rol === 'ENCARGADA') return false;
  const habs = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).filter((h) => correo_(h.usuario_email) === e.usuario_email);
  const habilitado = (h) => h.nivel === 'HABILITADA' || h.nivel === 'FORMADORA';
  if (plataforma && plataforma !== 'OTRA' && plataformasConNivel_().indexOf(plataforma) !== -1) {
    const h = habs.find((x) => x.plataforma === plataforma);
    if (h) return !habilitado(h);
  } else if (habs.some(habilitado)) return false;
  if (!habs.length && esAntiguo_(db, e)) return e.rol === 'PRACTICANTE';
  return true;
}
function esAntiguo_(db, e) {
  const inicio = inicioFormacion_(db);
  return !inicio || !e.creado_en || String(e.creado_en) < inicio;
}
/** ¿Puede dar el visto bueno a un pedido de esta plataforma? Encargada, o formadora en esa plataforma. */
function puedeRevisar_(db, email, plataforma) {
  const e = equipo_(db).find((x) => x.usuario_email === correo_(email));
  if (e && e.rol === 'ENCARGADA') return true;
  return !!(plataforma && nivelEn_(db, email, plataforma) === 'FORMADORA');
}

// --- Vistas -----------------------------------------------------------------------------------
/** Mi formación: mis plataformas, mis cursos internos y el resto de los cursos para explorar. */
function getMiFormacionPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.ve) return prohibido_();
  sembrar_(db);
  const cache = cache_(db);
  const email = q.email;
  const plataformas = plataformasConNivel_().map((p) => estadoPlataforma_(db, cache, email, p));
  const internos = cache.cursos.filter((c) => c.tipo === 'INTERNA').map((c) => estadoPlataforma_(db, cache, email, c.plataforma));
  const comentarios = cache.hist.filter((x) => correo_(x.usuario_email) === email && (x.accion === 'COMENTARIO' || x.accion === 'PRACTICA'))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 20)
    .map((x) => ({ fecha: x.fecha, plataforma: x.plataforma, texto: x.texto, por: x.por_nombre }));
  return { ok: true, plataformas, internos, comentarios, nota_modulo: NOTA_MODULO, nota_hab: NOTA_HAB, nota_form: NOTA_FORM, pedidos_hab: PEDIDOS_HAB,
    puede: { editar: q.encarga, ver_todo: q.encarga || q.jefatura } };
}

/** Matriz persona × plataforma para la encargada y la jefatura, con alertas. */
function getMatrizFormacionPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.encarga && !q.jefatura) return prohibido_('La matriz de formación la ven la encargada y la jefatura.');
  sembrar_(db);
  const cache = cache_(db);
  const plats = plataformasConNivel_();
  const internos = cache.cursos.filter((c) => c.tipo === 'INTERNA');
  const alertas = [];
  const personas = equipo_(db).map((e) => {
    const celdas = {};
    plats.forEach((p) => {
      const s = estadoPlataforma_(db, cache, e.usuario_email, p);
      celdas[p] = { nivel: s.nivel, nivel_nombre: s.nivel_nombre, declarado: s.declarado, nota: s.nota, avance: s.avance, eval_pct: s.eval_pct,
        lista_habilitar: s.lista_habilitar, lista_formadora: s.lista_formadora, actualizacion: s.actualizacion.length, sin_avance: s.sin_avance };
      if (s.lista_habilitar) alertas.push({ tipo: 'LISTA', email: e.usuario_email, nombre: e.nombre, plataforma: p, texto: 'Lista para habilitar en ' + s.nombre });
      if (s.lista_formadora) alertas.push({ tipo: 'FORMADORA', email: e.usuario_email, nombre: e.nombre, plataforma: p, texto: 'Puede pasar a formadora en ' + s.nombre });
      if (s.actualizacion.length) alertas.push({ tipo: 'ACTUALIZACION', email: e.usuario_email, nombre: e.nombre, plataforma: p,
        texto: 'Actualización pendiente en ' + s.nombre + ' (' + s.actualizacion.length + ' módulo' + (s.actualizacion.length === 1 ? '' : 's') + ')' + (s.actualizacion.some((a) => a.vencida) ? ' · vencida' : ''),
        vencida: s.actualizacion.some((a) => a.vencida) });
      if (s.sin_avance) alertas.push({ tipo: 'SIN_AVANCE', email: e.usuario_email, nombre: e.nombre, plataforma: p, texto: DIAS_SIN_AVANCE + ' días sin avance en ' + s.nombre });
    });
    const sinNada = plats.every((p) => !celdas[p].nivel);
    if (sinNada && e.rol !== 'ENCARGADA') {
      alertas.push({ tipo: 'SIN_NIVEL', email: e.usuario_email, nombre: e.nombre, plataforma: '',
        texto: esAntiguo_(db, e) ? 'Falta declarar su nivel (equipo actual)' : 'Sin plataformas asignadas: todo lo que resuelve pasa por revisión' });
    }
    const intern = internos.map((c) => { const s = estadoPlataforma_(db, cache, e.usuario_email, c.plataforma); return { plataforma: c.plataforma, avance: s.avance, completo: s.completo }; });
    return { email: e.usuario_email, nombre: e.nombre, rol: e.rol, celdas, internos: intern };
  });
  const orden = { LISTA: 0, FORMADORA: 1, ACTUALIZACION: 2, SIN_AVANCE: 3, SIN_NIVEL: 4 };
  alertas.sort((a, b) => orden[a.tipo] - orden[b.tipo]);
  return { ok: true, plataformas: plats.map((p) => ({ id: p, nombre: nombrePlat_(p), color: COLORES[p] })),
    internos: internos.map((c) => ({ id: c.plataforma, nombre: nombrePlat_(c.plataforma), titulo: c.titulo })),
    personas, alertas, niveles: NIVELES, puede: { editar: q.encarga } };
}

/** Detalle de una celda: módulos, intentos, pedidos revisados, práctica y comentarios. */
function getDetalleFormacionPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  data = data || {};
  const email = correo_(data.email || q.email);
  const propio = q.mios.has(email);
  if (!propio && !q.encarga && !q.jefatura) return prohibido_('Solo ves tu propia formación.');
  const plataforma = texto_(data.plataforma, 20);
  sembrar_(db);
  const cache = cache_(db);
  if (!cursoDe_(cache, plataforma) && plataformasConNivel_().indexOf(plataforma) === -1) return invalido_('Esa plataforma no tiene curso.');
  const s = estadoPlataforma_(db, cache, email, plataforma);
  const modIds = new Set(s.modulos.map((m) => m.modulo_id));
  const intentos = cache.intentos.filter((i) => modIds.has(i.modulo_id) && correo_(i.usuario_email) === email)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 40)
    .map((i) => ({ modulo_id: i.modulo_id, titulo: (s.modulos.find((m) => m.modulo_id === i.modulo_id) || {}).titulo || '', fecha: i.fecha,
      pct: Number(i.pct) || 0, aprobado: esVerdadero_(i.aprobado), version: Number(i.version) || 1 }));
  const pedidos = cache.pedidos.filter((p) => correo_(p.resuelto_por) === email && p.plataforma === plataforma && (esVerdadero_(p.revisado) || p.estado === 'POR_REVISAR'))
    .sort((a, b) => String(b.resuelto_en || b.actualizado_en).localeCompare(String(a.resuelto_en || a.actualizado_en))).slice(0, 30)
    .map((p) => ({ pedido_id: p.pedido_id, numero: p.numero, titulo: p.titulo, cliente: p.cliente_nombre || '', estado: p.estado, revisado: esVerdadero_(p.revisado), fecha: p.resuelto_en || p.actualizado_en }));
  const historia = cache.hist.filter((x) => correo_(x.usuario_email) === email && x.plataforma === plataforma)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 40)
    .map((x) => ({ fecha: x.fecha, accion: x.accion, texto: x.texto, por: x.por_nombre }));
  const cert = s.certificado_id ? leer_(db, 'BIBLIOTECA_CERTIFICADOS').find((c) => c.certificado_id === s.certificado_id) : null;
  return { ok: true, persona: { email, nombre: nombreDe_(db, email) }, estado: s, intentos, pedidos, historia, criterios: CRITERIOS,
    certificado: cert ? { certificado_id: cert.certificado_id, folio: cert.folio, codigo_verificacion: cert.codigo_verificacion, nivel: cert.nivel, fecha: cert.fecha } : null,
    puede: { editar: q.encarga, es_propio: propio } };
}

// --- Rendir un módulo -------------------------------------------------------------------------
function moduloVivo_(db, id) { return leer_(db, 'PLAT_CURSO_MODULOS').filter(vivo_).find((m) => m.modulo_id === id) || null; }
function barajar_(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
/** Saca 8 preguntas al azar del banco del módulo (sin la correcta). Pide haber visto sus videos. */
function empezarModuloPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.ve) return prohibido_();
  sembrar_(db);
  const m = moduloVivo_(db, data && data.modulo_id);
  if (!m) return invalido_('Ese módulo ya no está.');
  const cache = cache_(db);
  if (!evaluable_(m, cache)) return invalido_('Este módulo no tiene evaluación: basta con ver el material.');
  const vistos = new Set(cache.vistas.filter((v) => q.mios.has(correo_(v.usuario_email))).map((v) => v.material_id));
  const faltan = materialesDe_(m, cache, vistos).filter((x) => x.en_biblioteca && !x.visto);
  if (faltan.length) return invalido_('Primero mira el material: falta ' + faltan.map((x) => x.codigo).join(', ') + '.');
  const version = Number(m.version) || 1;
  const previos = cache.intentos.filter((i) => i.modulo_id === m.modulo_id && q.mios.has(correo_(i.usuario_email))).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const hoy = ahora_().slice(0, 10);
  if (previos.filter((i) => String(i.fecha).slice(0, 10) === hoy).length >= MAX_INTENTOS_DIA) return invalido_('Llegaste a ' + MAX_INTENTOS_DIA + ' intentos hoy en este módulo. Repasa el material y prueba mañana.');
  const ultimo = previos[previos.length - 1];
  if (ultimo && !esVerdadero_(ultimo.aprobado) && reloj_() - Date.parse(ultimo.fecha) < ESPERA_MIN * 60000) return invalido_('Espera ' + ESPERA_MIN + ' minutos antes de volver a intentarlo: aprovecha de repasar.');
  const banco = cache.preguntas.filter((p) => p.modulo_id === m.modulo_id);
  const elegidas = barajar_(banco).slice(0, PREGUNTAS_POR_INTENTO);
  const intentoId = id_('int');
  agregarFila_(db, 'PLAT_CURSO_INTENTOS', { intento_id: intentoId, modulo_id: m.modulo_id, version, usuario_email: q.email, persona_nombre: q.nombre,
    preguntas: JSON.stringify(elegidas.map((p) => p.pregunta_id)), estado: 'ABIERTO', abierto_en: ahora_(), fecha: '', correctas: '', total: elegidas.length, pct: '', aprobado: '', respuestas: '' });
  return { ok: true, intento_id: intentoId, modulo_id: m.modulo_id, titulo: m.titulo, nota_minima: NOTA_MODULO,
    preguntas: elegidas.map((p) => ({ id: p.pregunta_id, texto: p.texto, opciones: json_(p.opciones, []) })) };
}
function responderModuloPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  data = data || {};
  const it = leer_(db, 'PLAT_CURSO_INTENTOS').find((i) => i.intento_id === data.intento_id);
  if (!it || !q.mios.has(correo_(it.usuario_email))) return invalido_('No encontramos ese intento. Vuelve a empezar el módulo.');
  if (it.estado !== 'ABIERTO') return invalido_('Este intento ya se corrigió.');
  const ids = json_(it.preguntas, []);
  const resp = data.respuestas || {};
  const faltan = ids.filter((id) => resp[id] === undefined || resp[id] === null || resp[id] === '').length;
  if (faltan) return invalido_('Responde todas las preguntas (faltan ' + faltan + ').');
  const banco = leer_(db, 'PLAT_PREGUNTAS');
  const detalle = ids.map((id) => { const p = banco.find((x) => x.pregunta_id === id); return { id, ok: !!p && Number(resp[id]) === Number(p.correcta) }; });
  const correctas = detalle.filter((d) => d.ok).length;
  const total = ids.length || 1;
  const pct = Math.round((correctas * 100) / total);
  const aprobado = pct >= NOTA_MODULO;
  actualizarFilaPorId_(db, 'PLAT_CURSO_INTENTOS', 'intento_id', it.intento_id, {
    estado: 'CERRADO', fecha: ahora_(), correctas, total, pct, aprobado: aprobado ? 'TRUE' : 'FALSE', respuestas: JSON.stringify(resp).slice(0, 3000) });
  // ¿Quedó lista para habilitar? Aviso a la encargada (decisión 4).
  const m = moduloVivo_(db, it.modulo_id);
  const curso = m && leer_(db, 'PLAT_CURSOS').find((c) => c.curso_id === m.curso_id);
  if (aprobado && curso && curso.tipo === 'PLATAFORMA') avisarSiLista_(db, q.email, curso.plataforma, contexto);
  return { ok: true, aprobado, pct, correctas, total, nota_minima: NOTA_MODULO, detalle };
}
function avisar_(db, destinatarios, titulo, mensaje, contexto) {
  const yo = correo_(contexto && contexto.email);
  const items = [...new Set(destinatarios.map(correo_).filter((e) => e && e !== yo))]
    .map((d) => ({ destinatario: d, tipo: 'PLAT_FORMACION', titulo, mensaje, modulo_id: 'biblioteca', texto_accion: 'Ver formación', vidaHoras: 24 * 14 }));
  if (!items.length) return;
  try { require('./notificacionesApp').encolarLote(db, items); } catch (err) { /* el aviso nunca rompe nada */ }
}
function encargadas_(db) { return equipo_(db).filter((e) => e.rol === 'ENCARGADA').map((e) => e.usuario_email); }
function avisarSiLista_(db, email, plataforma, contexto) {
  const s = estadoPlataforma_(db, cache_(db), email, plataforma);
  if (s.lista_habilitar) avisar_(db, encargadas_(db), nombreDe_(db, email) + ' está lista para habilitar', 'Cumple todo en ' + s.nombre + ' (nota ' + s.nota + ' %). Confírmalo en Formación.', contexto);
  else if (s.lista_formadora) avisar_(db, encargadas_(db), nombreDe_(db, email) + ' puede pasar a formadora', s.nombre + ': ' + s.dias_habilitada + ' días habilitada y nota ' + s.nota + ' %.', contexto);
}

// --- Lo que hace la encargada -------------------------------------------------------------------
function personaDelEquipo_(db, email) { return equipo_(db).find((e) => e.usuario_email === correo_(email)) || null; }
function validarPlat_(plataforma) { return plataformasConNivel_().indexOf(plataforma) !== -1; }
function guardarHab_(db, email, plataforma, cambios, contexto) {
  const h = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).find((x) => correo_(x.usuario_email) === correo_(email) && x.plataforma === plataforma);
  const base = { actualizado_en: ahora_(), actualizado_por: correo_(contexto.email) };
  if (h) { actualizarFilaPorId_(db, 'PLAT_HABILITACIONES', 'hab_id', h.hab_id, Object.assign(base, cambios)); return Object.assign({}, h, base, cambios); }
  const fila = Object.assign({ hab_id: id_('hab'), usuario_email: correo_(email), nombre: nombreDe_(db, email), plataforma, nivel: 'FORMACION', declarado: 'FALSE',
    asignado_en: ahora_(), asignado_por: correo_(contexto.email), habilitada_en: '', formadora_en: '', confirmado_por: '', nota: '', certificado_id: '', activo: 'TRUE' }, base, cambios);
  agregarFila_(db, 'PLAT_HABILITACIONES', fila);
  return fila;
}
/** Asignar el curso de una plataforma (queda «en formación»), o quitarlo. */
function asignarPlataformaPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.encarga) return prohibido_('Solo la encargada asigna plataformas.');
  data = data || {};
  const p = personaDelEquipo_(db, data.email);
  if (!p) return invalido_('Esa persona no está en el equipo de Plataformas.');
  if (!validarPlat_(data.plataforma)) return invalido_('Elige una plataforma.');
  sembrar_(db);
  const h = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).find((x) => correo_(x.usuario_email) === p.usuario_email && x.plataforma === data.plataforma);
  if (data.quitar) {
    if (!h) return { ok: true };
    actualizarFilaPorId_(db, 'PLAT_HABILITACIONES', 'hab_id', h.hab_id, { activo: 'FALSE', actualizado_en: ahora_(), actualizado_por: q.email });
    hist_(db, p.usuario_email, data.plataforma, 'QUITADA', 'Se quitó ' + nombrePlat_(data.plataforma), contexto);
    return { ok: true };
  }
  if (h) return invalido_('Ya tiene ' + nombrePlat_(data.plataforma) + ' asignada.');
  guardarHab_(db, p.usuario_email, data.plataforma, {}, contexto);
  hist_(db, p.usuario_email, data.plataforma, 'ASIGNADA', 'Empieza el curso de ' + nombrePlat_(data.plataforma), contexto);
  avisar_(db, [p.usuario_email], 'Nuevo curso: ' + nombrePlat_(data.plataforma), 'Te asignaron el curso de ' + nombrePlat_(data.plataforma) + '. Míralo en Mi formación.', contexto);
  return { ok: true };
}
/** Decisión 5: la encargada declara el nivel del equipo actual, sin rendir. No emite certificado. */
function declararNivelPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.encarga) return prohibido_('Solo la encargada declara niveles.');
  data = data || {};
  const p = personaDelEquipo_(db, data.email);
  if (!p) return invalido_('Esa persona no está en el equipo de Plataformas.');
  if (!validarPlat_(data.plataforma)) return invalido_('Elige una plataforma.');
  const nivel = String(data.nivel || '');
  if (!NIVELES.some((n) => n[0] === nivel)) return invalido_('Elige el nivel.');
  const comentario = texto_(data.comentario, 1000);
  sembrar_(db);
  const ahora = ahora_();
  guardarHab_(db, p.usuario_email, data.plataforma, { nivel, declarado: nivel === 'FORMACION' ? 'FALSE' : 'TRUE',
    habilitada_en: nivel === 'FORMACION' ? '' : ahora, formadora_en: nivel === 'FORMADORA' ? ahora : '', confirmado_por: q.email }, contexto);
  hist_(db, p.usuario_email, data.plataforma, 'DECLARADO', 'Nivel declarado: ' + NIVELES.find((n) => n[0] === nivel)[1] + (comentario ? '. ' + comentario : ''), contexto);
  return { ok: true };
}
/** La práctica: 4 criterios de 1 a 5 y un comentario (decisión 2: el 30 %). */
function guardarPracticaPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.encarga) return prohibido_('Solo la encargada evalúa la práctica.');
  data = data || {};
  const p = personaDelEquipo_(db, data.email);
  if (!p) return invalido_('Esa persona no está en el equipo de Plataformas.');
  if (!validarPlat_(data.plataforma)) return invalido_('Elige una plataforma.');
  if (q.mios.has(p.usuario_email)) return invalido_('No puedes evaluar tu propia práctica.');
  const c = data.criterios || {};
  const criterios = {};
  for (const [k, nombre] of CRITERIOS) {
    const n = Number(c[k]);
    if (!(n >= 1 && n <= 5 && Math.round(n) === n)) return invalido_('Pon de 1 a 5 en «' + nombre + '».');
    criterios[k] = n;
  }
  const comentario = texto_(data.comentario, 2000);
  agregarFila_(db, 'PLAT_PRACTICA_EVAL', { eval_id: id_('pr'), usuario_email: p.usuario_email, plataforma: data.plataforma, criterios: JSON.stringify(criterios),
    comentario, fecha: ahora_(), evaluado_por: q.email });
  const pct = Math.round((Object.values(criterios).reduce((a, b) => a + b, 0) / 20) * 100);
  hist_(db, p.usuario_email, data.plataforma, 'PRACTICA', 'Práctica: ' + pct + ' %' + (comentario ? '. ' + comentario : ''), contexto);
  avisarSiLista_(db, p.usuario_email, data.plataforma, contexto);
  return { ok: true, pct };
}
function comentarFormacionPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.encarga) return prohibido_('Solo la encargada comenta la formación.');
  data = data || {};
  const p = personaDelEquipo_(db, data.email);
  if (!p) return invalido_('Esa persona no está en el equipo de Plataformas.');
  const t = texto_(data.texto, 2000);
  if (!t) return invalido_('Escribe el comentario.');
  hist_(db, p.usuario_email, texto_(data.plataforma, 20), 'COMENTARIO', t, contexto);
  avisar_(db, [p.usuario_email], 'Comentario sobre tu formación', t.slice(0, 140), contexto);
  return { ok: true };
}

/** Decisión 4 y 7: la encargada confirma el paso a habilitada o a formadora. Emite el certificado (decisión 11). */
function confirmarNivelPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.encarga) return prohibido_('Solo la encargada confirma niveles.');
  data = data || {};
  const p = personaDelEquipo_(db, data.email);
  if (!p) return invalido_('Esa persona no está en el equipo de Plataformas.');
  if (!validarPlat_(data.plataforma)) return invalido_('Elige una plataforma.');
  sembrar_(db);
  const s = estadoPlataforma_(db, cache_(db), p.usuario_email, data.plataforma);
  const nivel = data.nivel === 'FORMADORA' ? 'FORMADORA' : 'HABILITADA';
  if (nivel === 'HABILITADA' && !s.lista_habilitar) return invalido_('Todavía no cumple todo para habilitar: ' + s.requisitos.filter((r) => !r.ok).map((r) => r.texto.toLowerCase()).join(', ') + '.');
  if (nivel === 'FORMADORA' && !s.lista_formadora) return invalido_('Para formadora necesita ' + Math.round(DIAS_FORM / 30) + ' meses habilitada y nota ' + NOTA_FORM + ' % o más (hoy: ' + s.dias_habilitada + ' días y ' + (s.nota === null ? '—' : s.nota + ' %') + ').');
  const ahora = ahora_();
  const cert = emitirCertificado_(db, p.usuario_email, data.plataforma, nivel, s.nota, q, contexto);
  guardarHab_(db, p.usuario_email, data.plataforma, Object.assign({ nivel, confirmado_por: q.email, nota: s.nota, certificado_id: cert.certificado_id, declarado: 'FALSE' },
    nivel === 'HABILITADA' ? { habilitada_en: ahora } : { formadora_en: ahora }), contexto);
  hist_(db, p.usuario_email, data.plataforma, 'CONFIRMADO', (nivel === 'HABILITADA' ? 'Habilitada' : 'Formadora') + ' en ' + nombrePlat_(data.plataforma) + ' con ' + s.nota + ' % · folio ' + cert.folio, contexto);
  avisar_(db, [p.usuario_email], (nivel === 'HABILITADA' ? '¡Quedaste habilitada en ' : '¡Ahora eres formadora en ') + nombrePlat_(data.plataforma) + '!', 'Tu certificado (folio ' + cert.folio + ') está en Mi formación.', contexto);
  return { ok: true, folio: cert.folio, certificado_id: cert.certificado_id };
}
function folioHab_(db) {
  const anio = new Date(reloj_()).getFullYear();
  const n = leer_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => String(c.folio || '').indexOf('PL-' + anio + '-') === 0).length + 1;
  return 'PL-' + anio + '-' + String(n).padStart(4, '0');
}
function codigoVerificacion_() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(10);
  let s = '';
  for (let i = 0; i < 10; i++) s += abc[b[i] % abc.length];
  return s.slice(0, 5) + '-' + s.slice(5);
}
// Un certificado vigente por persona y plataforma: el nuevo reemplaza al anterior (que queda verificable como reemplazado).
function emitirCertificado_(db, email, plataforma, nivel, nota, q, contexto) {
  const codigo = 'HAB-' + plataforma;
  const previos = leer_(db, 'BIBLIOTECA_CERTIFICADOS').filter((c) => c.codigo === codigo && esVerdadero_(c.activo) && correo_(c.usuario_email) === correo_(email));
  let persona = { nombre: nombreDe_(db, email), rut: '', cargo: '' };
  try {
    const ficha = leer_(db, 'SGC_PERSONAS').find((x) => esVerdadero_(x.activa) && correo_(x.usuario_email) === correo_(email));
    if (ficha) persona = { nombre: ficha.nombre || persona.nombre, rut: ficha.rut || '', cargo: ficha.cargo || '' };
  } catch (err) { /* sin ficha */ }
  const fila = {
    certificado_id: crypto.randomUUID(), folio: folioHab_(db), codigo_verificacion: codigoVerificacion_(), codigo, material_id: '',
    titulo: (nivel === 'FORMADORA' ? 'Formadora' : 'Habilitada') + ' en ' + nombrePlat_(plataforma), area: nombrePlat_(plataforma), horas: '',
    usuario_email: correo_(email), persona_nombre: persona.nombre, persona_rut: persona.rut, cargo: persona.cargo,
    fecha: ahora_(), pct: nota === null || nota === undefined ? '' : nota, version: '', activo: 'TRUE',
    firmado_por: q.nombre || nombreDe_(db, contexto.email), reemplazado_por: '', nivel, plataforma
  };
  agregarFila_(db, 'BIBLIOTECA_CERTIFICADOS', fila);
  previos.forEach((c) => actualizarFilaPorId_(db, 'BIBLIOTECA_CERTIFICADOS', 'certificado_id', c.certificado_id, { activo: 'FALSE', reemplazado_por: fila.folio }));
  return fila;
}
/** PDF del certificado de nivel: la propia persona, la encargada o la jefatura. */
async function descargarCertificadoPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  const c = leer_(db, 'BIBLIOTECA_CERTIFICADOS').find((x) => x.certificado_id === (data && data.certificado_id) && String(x.codigo || '').indexOf('HAB-') === 0);
  if (!c) return invalido_('No encontramos ese certificado.');
  if (!q.mios.has(correo_(c.usuario_email)) && !q.encarga && !q.jefatura) return prohibido_('Ese certificado es de otra persona.');
  const E = require('./bibliotecaEvaluaciones');
  const Motor = require('./pdfChromium');
  if (!Motor.disponible()) return invalido_('Este servidor todavía no tiene el generador de PDF.');
  try {
    const buf = await Motor.htmlAPdf(E.certificadoHtml(c), { horizontal: true, margen: { top: '0', bottom: '0', left: '0', right: '0' }, tamanosCss: true });
    const nombre = ('Certificado ' + c.titulo + ' - ' + c.persona_nombre).replace(/[^\wÁÉÍÓÚÑáéíóúñ .-]/g, '').slice(0, 120) + '.pdf';
    return { pdf_base64: buf.toString('base64'), filename: nombre };
  } catch (e) {
    if (e && e.codigo === 'OCUPADO') return invalido_('El generador de PDF está ocupado. Intenta en unos segundos.');
    return invalido_('No se pudo generar el certificado. Intenta de nuevo.');
  }
}

// --- Editor de cursos (quien administra y la encargada; la jefatura lo ve) ----------------------
function getCursosPlat(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  const q = quien_(db, contexto);
  if (!q.ve) return prohibido_();
  sembrar_(db);
  const cache = cache_(db);
  const verRespuestas = q.encarga || q.jefatura;
  const todasPreg = leer_(db, 'PLAT_PREGUNTAS');
  const cursos = cache.cursos.map((c) => ({
    curso_id: c.curso_id, plataforma: c.plataforma, nombre_plataforma: nombrePlat_(c.plataforma), color: COLORES[c.plataforma] || '#0B6478',
    tipo: c.tipo, titulo: c.titulo, descripcion: c.descripcion || '',
    modulos: modulosDe_(cache, c.curso_id).map((m) => ({
      modulo_id: m.modulo_id, titulo: m.titulo, descripcion: m.descripcion || '', tipo: m.tipo, version: Number(m.version) || 1, vigente_desde: m.vigente_desde || '',
      codigos: json_(m.codigos, []), materiales: materialesDe_(m, cache, new Set()), evaluable: evaluable_(m, cache), n_preguntas: cache.nPreg[m.modulo_id] || 0,
      preguntas: verRespuestas ? todasPreg.filter((p) => p.modulo_id === m.modulo_id && esVerdadero_(p.activa))
        .map((p) => ({ pregunta_id: p.pregunta_id, texto: p.texto, opciones: json_(p.opciones, []), correcta: Number(p.correcta) })) : []
    }))
  }));
  const codigos = cache.materiales.filter((m) => m.estado !== 'RETIRADO').map((m) => ({ codigo: m.codigo, titulo: m.titulo, empresa: m.empresa }));
  return { ok: true, cursos, codigos, tipos_modulo: TIPOS_MODULO, plataformas: plataformasConNivel_().map((p) => ({ id: p, nombre: nombrePlat_(p) })),
    puede: { editar: q.encarga, ver_respuestas: verRespuestas }, preguntas_por_intento: PREGUNTAS_POR_INTENTO, min_preguntas: MIN_PREGUNTAS };
}
function puedeEditar_(db, contexto) { return contexto && contexto.email && quien_(db, contexto).encarga; }
function guardarCursoPlat(db, data, contexto) {
  if (!puedeEditar_(db, contexto)) return prohibido_('Los cursos los editan quien administra y la encargada.');
  sembrar_(db);
  data = data || {};
  const titulo = texto_(data.titulo, 160);
  const ahora = ahora_();
  const yo = correo_(contexto.email);
  const existente = data.curso_id && leer_(db, 'PLAT_CURSOS').find((c) => c.curso_id === data.curso_id);
  if (existente) {
    if (data.borrar) { actualizarFilaPorId_(db, 'PLAT_CURSOS', 'curso_id', existente.curso_id, { activo: 'FALSE', actualizado_en: ahora, actualizado_por: yo }); return { ok: true }; }
    if (!titulo) return invalido_('Escribe el título del curso.');
    actualizarFilaPorId_(db, 'PLAT_CURSOS', 'curso_id', existente.curso_id, { titulo, descripcion: texto_(data.descripcion, 1000), actualizado_en: ahora, actualizado_por: yo });
    return { ok: true, curso_id: existente.curso_id };
  }
  // Curso nuevo: una plataforma con niveles (si aún no tiene curso) o una inducción interna.
  const tipo = data.tipo === 'INTERNA' ? 'INTERNA' : 'PLATAFORMA';
  let plataforma = String(data.plataforma || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  if (!titulo) return invalido_('Escribe el título del curso.');
  if (tipo === 'PLATAFORMA' && !validarPlat_(plataforma)) return invalido_('Elige la plataforma.');
  if (tipo === 'INTERNA' && !plataforma) plataforma = 'INT' + crypto.randomBytes(3).toString('hex').toUpperCase();
  if (leer_(db, 'PLAT_CURSOS').filter(vivo_).some((c) => c.plataforma === plataforma)) return invalido_('Esa plataforma ya tiene curso: agrégale módulos.');
  const curso = { curso_id: id_('cur'), plataforma, tipo, titulo, descripcion: texto_(data.descripcion, 1000), orden: leer_(db, 'PLAT_CURSOS').length + 1,
    activo: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: yo };
  agregarFila_(db, 'PLAT_CURSOS', curso);
  return { ok: true, curso_id: curso.curso_id };
}
/**
 * Crear o editar un módulo. `nueva_version: true` = el video cambió mucho: sube la versión y
 * «vigente desde» hoy, así que se vuelve a rendir y, si es obligatorio, las habilitadas quedan
 * con actualización pendiente por 30 días (decisión 8). Pasar a OBLIGATORIO también la activa.
 */
function guardarModuloPlat(db, data, contexto) {
  if (!puedeEditar_(db, contexto)) return prohibido_('Los módulos los editan quien administra y la encargada.');
  sembrar_(db);
  data = data || {};
  const ahora = ahora_();
  const yo = correo_(contexto.email);
  const tipo = TIPOS_MODULO.some((t) => t[0] === data.tipo) ? data.tipo : 'OBLIGATORIO';
  const codigos = [...new Set((Array.isArray(data.codigos) ? data.codigos : String(data.codigos || '').split(/[\s,;]+/))
    .map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z0-9-]{2,20}$/.test(c)))].slice(0, 20);
  const m = data.modulo_id && leer_(db, 'PLAT_CURSO_MODULOS').find((x) => x.modulo_id === data.modulo_id);
  if (m) {
    if (data.borrar) { actualizarFilaPorId_(db, 'PLAT_CURSO_MODULOS', 'modulo_id', m.modulo_id, { activo: 'FALSE', actualizado_en: ahora, actualizado_por: yo }); return { ok: true }; }
    const titulo = texto_(data.titulo, 160);
    if (!titulo) return invalido_('Escribe el título del módulo.');
    const cambios = { titulo, descripcion: texto_(data.descripcion, 1000), tipo, codigos: JSON.stringify(codigos), actualizado_en: ahora, actualizado_por: yo };
    if (data.orden !== undefined && data.orden !== '') cambios.orden = Number(data.orden) || m.orden;
    if (data.nueva_version || (tipo === 'OBLIGATORIO' && m.tipo !== 'OBLIGATORIO')) {
      if (data.nueva_version) cambios.version = (Number(m.version) || 1) + 1;
      cambios.vigente_desde = ahora;
    }
    actualizarFilaPorId_(db, 'PLAT_CURSO_MODULOS', 'modulo_id', m.modulo_id, cambios);
    if (cambios.vigente_desde && tipo === 'OBLIGATORIO') avisarActualizacion_(db, m.curso_id, titulo, contexto);
    return { ok: true, modulo_id: m.modulo_id, version: cambios.version || Number(m.version) || 1 };
  }
  const curso = leer_(db, 'PLAT_CURSOS').filter(vivo_).find((c) => c.curso_id === data.curso_id);
  if (!curso) return invalido_('Elige el curso.');
  const titulo = texto_(data.titulo, 160);
  if (!titulo) return invalido_('Escribe el título del módulo.');
  const orden = leer_(db, 'PLAT_CURSO_MODULOS').filter((x) => x.curso_id === curso.curso_id && vivo_(x)).length + 1;
  const fila = { modulo_id: id_('mod'), curso_id: curso.curso_id, orden, titulo, descripcion: texto_(data.descripcion, 1000), codigos: JSON.stringify(codigos), tipo,
    version: 1, vigente_desde: ahora, activo: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: yo };
  agregarFila_(db, 'PLAT_CURSO_MODULOS', fila);
  if (tipo === 'OBLIGATORIO') avisarActualizacion_(db, curso.curso_id, titulo, contexto);
  return { ok: true, modulo_id: fila.modulo_id };
}
function avisarActualizacion_(db, cursoId, titulo, contexto) {
  const curso = leer_(db, 'PLAT_CURSOS').find((c) => c.curso_id === cursoId);
  if (!curso || curso.tipo !== 'PLATAFORMA') return;
  const quienes = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).filter((h) => h.plataforma === curso.plataforma && (h.nivel === 'HABILITADA' || h.nivel === 'FORMADORA')).map((h) => h.usuario_email);
  avisar_(db, quienes, 'Actualización pendiente en ' + nombrePlat_(curso.plataforma), 'Módulo nuevo o actualizado: «' + titulo + '». Tienes ' + DIAS_ACTUALIZAR + ' días; sigues habilitada.', contexto);
}
function guardarPreguntaPlat(db, data, contexto) {
  if (!puedeEditar_(db, contexto)) return prohibido_('Las preguntas las editan quien administra y la encargada.');
  sembrar_(db);
  data = data || {};
  const ahora = ahora_();
  const yo = correo_(contexto.email);
  const p = data.pregunta_id && leer_(db, 'PLAT_PREGUNTAS').find((x) => x.pregunta_id === data.pregunta_id);
  if (p && data.borrar) { actualizarFilaPorId_(db, 'PLAT_PREGUNTAS', 'pregunta_id', p.pregunta_id, { activa: 'FALSE', actualizado_en: ahora, actualizado_por: yo }); return { ok: true }; }
  const textoP = texto_(data.texto, 500);
  const opciones = (Array.isArray(data.opciones) ? data.opciones : []).map((o) => texto_(o, 300)).filter(Boolean);
  const correcta = Number(data.correcta);
  if (!textoP) return invalido_('Escribe la pregunta.');
  if (opciones.length < 2 || opciones.length > 5) return invalido_('Pon entre 2 y 5 alternativas.');
  if (new Set(opciones.map((o) => o.toLowerCase())).size !== opciones.length) return invalido_('Hay alternativas repetidas.');
  if (!(correcta >= 0 && correcta < opciones.length && Math.round(correcta) === correcta)) return invalido_('Marca cuál es la alternativa correcta.');
  if (p) {
    actualizarFilaPorId_(db, 'PLAT_PREGUNTAS', 'pregunta_id', p.pregunta_id, { texto: textoP, opciones: JSON.stringify(opciones), correcta, actualizado_en: ahora, actualizado_por: yo });
    return { ok: true, pregunta_id: p.pregunta_id };
  }
  const m = moduloVivo_(db, data.modulo_id);
  if (!m) return invalido_('Elige el módulo.');
  const fila = { pregunta_id: id_('pre'), modulo_id: m.modulo_id, texto: textoP, opciones: JSON.stringify(opciones), correcta, activa: 'TRUE', creado_en: ahora, actualizado_en: ahora, actualizado_por: yo };
  agregarFila_(db, 'PLAT_PREGUNTAS', fila);
  return { ok: true, pregunta_id: fila.pregunta_id };
}

// --- Para la práctica institucional (decisión 10) ------------------------------------------------
/**
 * Notas de plataforma de una persona para el 40 % de evaluaciones de la práctica: el mejor intento
 * de cada módulo obligatorio con evaluación, de las plataformas que tiene asignadas. Si no tiene
 * plataformas asignadas devuelve null (y la práctica sigue con las evaluaciones de la Biblioteca).
 */
function notasParaPractica_(db, email) {
  const habs = leer_(db, 'PLAT_HABILITACIONES').filter(vivo_).filter((h) => correo_(h.usuario_email) === correo_(email));
  if (!habs.length) return null;
  const cache = cache_(db);
  const detalle = [];
  habs.forEach((h) => {
    const s = estadoPlataforma_(db, cache, email, h.plataforma);
    s.modulos.filter((m) => m.tipo === 'OBLIGATORIO' && m.evaluable).forEach((m) => detalle.push({
      codigo: s.nombre, titulo: s.nombre + ' · ' + m.titulo, rendida: m.mejor_pct !== null, intentos: m.intentos, mejor_pct: m.mejor_pct, certificado: m.estado === 'APROBADO'
    }));
  });
  return detalle;
}

module.exports = {
  getMiFormacionPlat, getMatrizFormacionPlat, getDetalleFormacionPlat, empezarModuloPlat, responderModuloPlat,
  asignarPlataformaPlat, declararNivelPlat, guardarPracticaPlat, comentarFormacionPlat, confirmarNivelPlat, descargarCertificadoPlat,
  getCursosPlat, guardarCursoPlat, guardarModuloPlat, guardarPreguntaPlat,
  nivelEn_, requiereRevision_, puedeRevisar_, notasParaPractica_, sembrar_, cache_, estadoModulo_,
  COLORES, NOTA_HAB, PEDIDOS_HAB,
  _fijarReloj: (f) => { reloj_ = f || (() => Date.now()); }
};
