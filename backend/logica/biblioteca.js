'use strict';

/**
 * biblioteca.js — Biblioteca de material (2026-12-01, etapa interna del
 * Portal de Plataformas, documentacion/portal-plataformas/).
 *
 * Todo el material que se produce (videos comerciales, tutoriales, reels,
 * cursos web) en un solo lugar de SIGSO, para TODO el personal interno y para
 * quien recién ingresa. Los videos viven en Google Drive de soporte@rld.cl
 * («Videos oficiales»): aquí se guarda el catálogo (código fijo, para quién es,
 * cuándo enviarlo, link) y lo que pasa con él:
 *   - BIBLIOTECA_MATERIAL: una fila por código. El código no cambia aunque el
 *     video se actualice (en Drive se sube una nueva versión con el mismo link).
 *   - BIBLIOTECA_VISTAS: quién vio qué (la inducción del personal nuevo se
 *     cumple viendo los marcados como obligatorios).
 *   - BIBLIOTECA_ENVIOS: quién compartió qué video, por qué canal y a quién.
 *
 * Quién administra el catálogo (editar, importar la planilla, ver el avance de
 * todos): super admin, ADM, quien gobierna el SGC o el personal de Marketing
 * (CI_MIEMBROS MARKETING con JEFATURA o REGISTRA). El resto ve y comparte.
 *
 * Quién ve qué (2026-12-02): cada material es para todo el personal o
 * restringido a ciertas personas y áreas (vista «¿Quién ve qué?»). Sin decisión
 * guardada, lo Interno queda solo para quien administra. Lo que una cuenta no
 * puede ver no sale del servidor (ni su link).
 *
 * Los links NO están en el repositorio: se cargan importando la planilla
 * «Catalogo de videos oficiales.xlsx» desde la pantalla (o con un script en el
 * servidor). Los videos del grupo Interno no se pueden compartir hacia afuera.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

const EMPRESAS = ['GDE', 'RLD', 'HomePymes Digital', 'AyB', 'Vida de Contratistas', 'Interno'];
const TIPOS = {
  comercial: 'Comercial', capacitacion: 'Capacitación', soporte: 'Cápsula', redes: 'Redes sociales', curso: 'Curso web', interno: 'Interno'
};
const ORDEN_MARCA = ['gde', 'gi', 'hp', 'ayb', 'vdc'];
const ESTADOS = ['VIGENTE', 'REVISAR', 'NO_ENCONTRADO', 'INTERNO', 'RETIRADO'];
// Lo que se le pide ver a quien entra a la empresa, si nadie dijo otra cosa al importar.
const OBLIGATORIOS_POR_DEFECTO = ['GDE-13', 'GDE-14', 'RLD-01', 'RLD-02', 'RLD-05', 'RLD-07', 'HP-02', 'HP-03', 'AYB-01'];

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === 'true'; }
function leerSeguro_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function listaCorreos_(valor) {
  let l = valor;
  if (typeof l === 'string') { try { l = JSON.parse(l); } catch (err) { l = l.split(/[,;\s]+/); } }
  return (Array.isArray(l) ? l : []).map(correo_).filter(Boolean);
}
// Los correos de quien mira (una cuenta puede tener varios).
function misCorreos_(contexto) { return [...new Set([].concat(contexto.emails || [], contexto.email || []).map(correo_).filter(Boolean))]; }
function sinSesion_() { return { _forbidden: true, message: 'Ingresa a SIGSO para ver la biblioteca.' }; }

function administra_(db, contexto, miembros) {
  if (!contexto) return false;
  if (contexto.super_admin === true || contexto.rol === 'ADM') return true;
  try { if (require('./calidadSgc').gobiernaSgc_(db, contexto)) return true; } catch (err) { /* sin SGC */ }
  const mios = new Set(misCorreos_(contexto));
  return (miembros || leerSeguro_(db, 'CI_MIEMBROS')).some((m) => esVerdadero_(m.activa) && m.depto === 'MARKETING' &&
    mios.has(correo_(m.usuario_email)) && (m.rol === 'JEFATURA' || m.rol === 'REGISTRA'));
}

// --- Quién ve qué (2026-12-02) ------------------------------------------------------------
// Cada material es para «todos» o «restringido» a ciertas personas (correos) y/o áreas.
// Sin decisión guardada, lo Interno es restringido (solo quien administra) y lo demás, de todos.
// Quien administra ve todo siempre. Áreas: los departamentos (CI_MIEMBROS) más Gerencia y
// Jefaturas por el rol de la cuenta.
const AREAS = [
  ['CONTABILIDAD', 'Contabilidad'], ['RRHH', 'Recursos Humanos'], ['PREVENCION', 'Prevención de riesgos'],
  ['MARKETING', 'Marketing'], ['COBRANZAS', 'Facturación y Cobranzas'], ['ADMINISTRACION', 'Administración'],
  ['GERENCIA', 'Gerencia'], ['JEFATURA', 'Jefaturas']
];
function listaJson_(v) {
  if (Array.isArray(v)) return v;
  try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch (err) { return []; }
}
function acceso_(m) {
  const modo = m.acceso_modo === 'todos' || m.acceso_modo === 'restringido' ? m.acceso_modo : (m.empresa === 'Interno' ? 'restringido' : 'todos');
  return { modo, personas: listaJson_(m.acceso_personas).map(correo_).filter(Boolean), areas: listaJson_(m.acceso_areas).map(String), por_defecto: !m.acceso_modo };
}
// Lo que muestran las pantallas de permisos: un video de redes sin decisión guardada se ve
// como «restringido a Marketing», que es lo que aplica puedeVer_ (fase 1, 20-12).
function accesoVisto_(m) {
  const a = acceso_(m);
  if (a.por_defecto && require('./bibliotecaClasificacion').esRedes_(m)) return Object.assign({}, a, { modo: 'restringido', areas: ['MARKETING'] });
  return a;
}
function areasDe_(db, correos, rol, miembros) {
  const set = new Set(correos);
  const areas = new Set((miembros || leerSeguro_(db, 'CI_MIEMBROS')).filter((m) => esVerdadero_(m.activa) && set.has(correo_(m.usuario_email))).map((m) => m.depto));
  if (rol === 'GERENCIA') areas.add('GERENCIA');
  if (rol === 'JEFATURA') areas.add('JEFATURA');
  return areas;
}
// Quién es quien mira, una sola vez por pedido: sus correos, sus áreas y si administra.
// miembros: CI_MIEMBROS ya leído (para no leerlo una vez por persona en los listados).
function perfil_(db, contexto, miembros) {
  const correos = misCorreos_(contexto);
  return { correos: new Set(correos), areas: areasDe_(db, correos, contexto && contexto.rol, miembros), administra: administra_(db, contexto, miembros) };
}
function puedeVer_(m, perfil) {
  if (perfil.administra) return true;
  const a = acceso_(m);
  // Fase 1 (20-12): dentro de SIGSO, los videos de redes sociales son de Marketing (siempre los
  // ve) y de quien reciba acceso en «¿Quién ve qué?». Sin decisión guardada, nadie más. La API
  // de videos para otros sistemas (bibliotecaApi.js) no cambia: son videos públicos.
  const redes = require('./bibliotecaClasificacion').esRedes_(m);
  if (redes && perfil.areas.has('MARKETING')) return true;
  if (a.modo === 'todos') return !(redes && a.por_defecto);
  return a.personas.some((c) => perfil.correos.has(c)) || a.areas.some((x) => perfil.areas.has(x));
}
// Fase 2 (20-12): un video de la ruta del Departamento de Plataformas se puede mirar (y deja su
// constancia) aunque la Biblioteca no se lo muestre a esa persona: su ruta lo exige.
function rutaPermite_(db, m, contexto) {
  const mios = new Set(misCorreos_(contexto));
  if (!leerSeguro_(db, 'PLAT_EQUIPO').some((e) => esVerdadero_(e.activo) && mios.has(correo_(e.usuario_email)))) return false;
  return leerSeguro_(db, 'PLAT_CURSO_MODULOS').some((x) => {
    if (x.activo !== undefined && x.activo !== '' && !esVerdadero_(x.activo)) return false;
    let c = []; try { c = JSON.parse(x.codigos || '[]'); } catch (err) { c = []; }
    return Array.isArray(c) && c.indexOf(m.codigo) !== -1;
  });
}
function noVisible_() { return { _forbidden: true, message: 'Este material no está disponible para tu cuenta.' }; }

// Lo que se deduce del código cuando la planilla no lo dice.
function empresaDe_(codigo, empresa) {
  const e = texto_(empresa, 60);
  if (/^RLD/i.test(e)) return 'RLD';
  if (/^Interno/i.test(e)) return 'Interno';
  if (EMPRESAS.indexOf(e) !== -1) return e;
  const c = String(codigo || '').toUpperCase();
  if (c.startsWith('GDE')) return 'GDE';
  if (c.startsWith('RLD')) return 'RLD';
  if (c.startsWith('HP')) return 'HomePymes Digital';
  if (c.startsWith('AYB')) return 'AyB';
  if (c.startsWith('COM')) return 'Vida de Contratistas';
  return 'Interno';
}
// Cápsula (tipo «soporte»): video corto que responde una pregunta; si se cortó de un video completo, «parte_de» dice de cuál.
function tipoDe_(codigo, grupo, parteDe) {
  const c = String(codigo || '').toUpperCase();
  const g = String(grupo || '');
  if (c.startsWith('INT')) return 'interno';
  if (parteDe) return 'soporte';
  if (/WEB\d*$/.test(c)) return 'curso';
  if (/^GDE-S\d/.test(c) || c.startsWith('COM') || /redes/i.test(g)) return 'redes';
  if (/^GDE-R\d/.test(c) || /^RLD-P\d/.test(c) || /preguntas/i.test(g)) return 'soporte';
  if (/tutorial|manual|capacitaci/i.test(g) || /^GDE-M\d/.test(c)) return 'capacitacion';
  return 'comercial';
}
function estadoDe_(v) {
  const s = String(v || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (s === 'VIGENTE' || s === 'REVISAR' || s === 'INTERNO' || s === 'RETIRADO') return s;
  if (s === 'NO_ENCONTRADO') return s;
  return 'VIGENTE';
}
// La planilla trae las fechas como número de serie de Excel (46247 = 26/11/2026).
function fechaTexto_(v) {
  const s = texto_(v, 20);
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
  }
  return s;
}
function linkValido_(v) {
  const s = texto_(v, 500);
  return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : '';
}
// Para reproducir dentro de SIGSO: Drive se ve en un marco con /preview.
function vistaPrevia_(link) {
  const m = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(link || '');
  return m ? 'https://drive.google.com/file/d/' + m[1] + '/preview' : '';
}

// Portada real del video: la miniatura que Drive genera (funciona sin sesión en archivos compartidos con enlace).
function miniatura_(link) {
  const m = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(link || '');
  return m ? 'https://lh3.googleusercontent.com/d/' + m[1] + '=w640' : ''; // directo, sin la redirección de drive.google.com/thumbnail
}
// «Reciente»: se agregó a la biblioteca hace menos de 14 días. (Por fecha de versión no sirve:
// casi todo el material se hizo en las mismas semanas y saldría marcado todo.)
function diasDesde_(fecha, ahora) {
  let t = NaN;
  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(fecha || ''));
  if (dmy) t = Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]);
  else if (fecha) t = Date.parse(fecha);
  return isNaN(t) ? Infinity : (ahora - t) / 86400000;
}
function esReciente_(m, ahora) { return diasDesde_(m.creado_en, ahora) <= 14; }

// 17-12 (U2): un video nuevo en revisión (bibliotecaRevision.js) aún no existe para el resto de
// SIGSO: materiales_ es lo publicado (lo usan Evaluaciones, Plataformas, el contador…);
// materialesTodos_ incluye lo que está en revisión (para quien administra y sus revisores).
function enRevision_(m) { return m.revision === 'EN_REVISION' || m.revision === 'OBSERVADO'; }
function materialesTodos_(db) { return leerSeguro_(db, 'BIBLIOTECA_MATERIAL').filter((m) => esVerdadero_(m.activa)); }
function materiales_(db) { return materialesTodos_(db).filter((m) => !enRevision_(m)); }
// --- Visto de verdad (17-12, U1 de la propuesta «Uso de SIGSO»: D1-A, D2-A, D9-A) ------------
// Drive no le dice a SIGSO si alguien apretó «reproducir». Por eso cada persona tiene, por video,
// uno de tres niveles: ABIERTO (abrió la ficha; las vistas de antes del 17-12 quedan así), VISTO
// (lo tuvo abierto y la pantalla a la vista al menos el 70 % de lo que dura) y CONFIRMADO (apretó
// «Lo vi completo», que aparece recién al llegar a VISTO: la constancia con fecha y hora).
// Aprobar la evaluación del video también lo confirma. El contador cuenta los confirmados.
const NIVELES = { ABIERTO: 1, VISTO: 2, CONFIRMADO: 3 };
const UMBRAL_VISTO = 0.7;
const SEG_SIN_DURACION = 60;      // sin duración en la ficha: un minuto a la vista
const MAX_SEG_POR_AVISO = 40;     // el navegador avisa cada 15 s; más es un error o un abuso
function nivelDe_(v) { const n = String((v && v.nivel) || '').toUpperCase(); return NIVELES[n] ? n : 'ABIERTO'; }
/** «2:42», «1:02:03», «45 s», «3 min», «1 min 20 s» → segundos (0 si no se entiende). */
function segundosDe_(dur) {
  const t = String(dur || '').trim().toLowerCase();
  if (!t) return 0;
  if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(t)) return t.split(':').map(Number).reduce((a, x) => a * 60 + x, 0);
  let s = 0, hubo = false;
  const h = t.match(/(\d+(?:[.,]\d+)?)\s*h/); if (h) { s += parseFloat(h[1].replace(',', '.')) * 3600; hubo = true; }
  const mi = t.match(/(\d+(?:[.,]\d+)?)\s*(?:min|m\b|')/); if (mi) { s += parseFloat(mi[1].replace(',', '.')) * 60; hubo = true; }
  const se = t.match(/(\d+)\s*(?:s\b|seg|")/); if (se) { s += Number(se[1]); hubo = true; }
  return hubo ? Math.round(s) : 0;
}
function umbralDe_(m) { const s = segundosDe_(m && m.duracion); return s ? Math.max(10, Math.ceil(s * UMBRAL_VISTO)) : SEG_SIN_DURACION; }
// Lo que entra al contador: los videos (no los cursos web ni lo de redes, que se publica aparte).
function cuentaEnContador_(m) { return !m.en_revision && !enRevision_(m) && m.tipo !== 'redes' && m.tipo !== 'curso' && m.estado !== 'RETIRADO' && m.estado !== 'NO_ENCONTRADO'; }
/** material_id → { nivel, segundos, confirmado_en, version } de una persona (todas sus correos). */
function nivelesDe_(db, mios, vistas, certs) {
  const r = new Map();
  (vistas || leerSeguro_(db, 'BIBLIOTECA_VISTAS')).forEach((v) => {
    if (!mios.has(correo_(v.usuario_email))) return;
    const n = nivelDe_(v);
    const prev = r.get(v.material_id);
    const fila = { nivel: n, segundos: Number(v.segundos) || 0, confirmado_en: v.confirmado_en || '', version: Number(v.version) || 0, version_vista: Number(v.version_vista) || 0, declarado: v.origen === 'DECLARACION' };
    if (!prev || NIVELES[n] > NIVELES[prev.nivel] || (n === prev.nivel && fila.segundos > prev.segundos)) r.set(v.material_id, fila);
  });
  // Evaluación aprobada (certificado vigente) = confirmado.
  const codigos = new Set((certs || leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS')).filter((c) => esVerdadero_(c.activo) && mios.has(correo_(c.usuario_email))).map((c) => c.codigo));
  if (codigos.size) {
    materiales_(db).forEach((m) => {
      if (!codigos.has(m.codigo)) return;
      const prev = r.get(m.material_id);
      if (!prev || prev.nivel !== 'CONFIRMADO') r.set(m.material_id, Object.assign({ segundos: 0, version: 0 }, prev, { nivel: 'CONFIRMADO', por_evaluacion: true, confirmado_en: (prev && prev.confirmado_en) || '' }));
    });
  }
  return r;
}
function contador_(lista) {
  const cuentan = lista.filter(cuentaEnContador_);
  const confirmados = cuentan.filter((m) => m.nivel === 'CONFIRMADO').length;
  return { confirmados, declarados: cuentan.filter((m) => m.nivel === 'CONFIRMADO' && m.declarado).length, total: cuentan.length, vistos_sin_confirmar: cuentan.filter((m) => m.nivel === 'VISTO').length,
    nuevos: cuentan.filter((m) => m.reciente && m.nivel !== 'CONFIRMADO').length,
    pct: cuentan.length ? Math.round((confirmados * 100) / cuentan.length) : 0 };
}

function publico_(m, vistos, administra, ahora, versiones) {
  const interno = m.empresa === 'Interno' || m.estado === 'INTERNO';
  // Fase 1 (20-12): marca, para qué sirve, para quién y rubro (bibliotecaClasificacion.js).
  return Object.assign(require('./bibliotecaClasificacion').publico_(m), {
    miniatura: miniatura_(m.link), reciente: esReciente_(m, ahora || Date.now()),
    // Versión actual e historial (sin filas: una sola versión, la 1, con su fecha).
    version: versiones && versiones.length ? versiones[0].numero : 1,
    versiones: versiones && versiones.length ? versiones : [{ numero: 1, fecha: m.version_fecha || '', duracion: m.duracion || '', cambios: '' }],
    creado_en: m.creado_en || '',
    material_id: m.material_id, codigo: m.codigo, empresa: m.empresa, grupo: m.grupo, titulo: m.titulo,
    publico: m.publico, cuando: m.cuando, tipo: m.tipo, tipo_nombre: TIPOS[m.tipo] || '', duracion: m.duracion, formato: m.formato,
    version_fecha: m.version_fecha, estado: m.estado, nota: m.nota, obligatorio: esVerdadero_(m.obligatorio),
    link: m.link || '', link_whatsapp: m.link_whatsapp || '', vista_previa: vistaPrevia_(m.link),
    resumen: m.resumen || '', claves: String(m.claves || '').split(/\r?\n|•/).map((x) => x.trim()).filter(Boolean), // la planilla separa con «•»
    enviar_a: m.enviar_a || '', no_enviar: m.no_enviar || '', mensaje: m.mensaje || '', respaldo: m.respaldo || '',
    relacionados: String(m.relacionados || '').split(/[\s,;]+/).filter(Boolean),
    parte_de: m.parte_de || '',
    se_comparte: !interno && m.estado !== 'RETIRADO' && !!m.link,
    // 17-12 (U1): «visto» es CONFIRMADO; «abierto», cualquier nivel.
    nivel: vistos.has(m.material_id) ? vistos.get(m.material_id).nivel : '',
    // Los segundos contados de la versión actual (si el video cambió, parten de cero).
    segundos: vistos.has(m.material_id) && vistos.get(m.material_id).version_vista === (versiones && versiones.length ? versiones[0].numero : 1) ? vistos.get(m.material_id).segundos : 0,
    umbral: umbralDe_(m),
    confirmado_en: vistos.has(m.material_id) ? vistos.get(m.material_id).confirmado_en : '',
    abierto: vistos.has(m.material_id),
    declarado: vistos.has(m.material_id) && !!vistos.get(m.material_id).declarado && !vistos.get(m.material_id).por_evaluacion,
    visto: vistos.has(m.material_id) && vistos.get(m.material_id).nivel === 'CONFIRMADO',
    // Se confirmó una versión anterior: hay una nueva que no ha visto.
    version_nueva: vistos.has(m.material_id) && vistos.get(m.material_id).nivel === 'CONFIRMADO' && !vistos.get(m.material_id).por_evaluacion &&
      vistos.get(m.material_id).version > 0 && versiones && versiones.length > 0 && versiones[0].numero > vistos.get(m.material_id).version,
    orden: Number(m.orden) || 0,
    // 17-12 (U2): 'EN_REVISION' | 'OBSERVADO' mientras un video nuevo no se publica.
    en_revision: enRevision_(m) ? m.revision : '',
    // Solo quien administra ve los retirados y los no encontrados (para ordenarlos).
    _oculto: !administra && (m.estado === 'RETIRADO' || m.estado === 'NO_ENCONTRADO')
  });
}

function induccion_(lista) {
  const obligatorios = lista.filter((m) => m.obligatorio && m.estado !== 'RETIRADO' && !m.en_revision);
  const vistos = obligatorios.filter((m) => m.visto).length;
  return { total: obligatorios.length, vistos, completa: obligatorios.length > 0 && vistos === obligatorios.length, pct: obligatorios.length ? Math.round((vistos * 100) / obligatorios.length) : 0 };
}

/** Todo lo que la pantalla necesita para quien la abre. */
function getBiblioteca(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const mios = new Set(misCorreos_(contexto));
  const yo = perfil_(db, contexto);
  const administra = yo.administra;
  const vistos = nivelesDe_(db, mios);
  const vers = versionesDe_(db);
  // 17-12 (U2): lo que está en revisión solo lo ven quien administra, sus revisores y quien lo subió.
  let rev = null;
  try { rev = require('./bibliotecaRevision').estadoPara_(db, contexto, administra); } catch (err) { rev = null; }
  // Lo que la cuenta no puede ver no sale del servidor (ni el link).
  const lista = materialesTodos_(db).filter((m) => enRevision_(m) ? (administra || (rev && rev.veo.has(m.material_id))) : puedeVer_(m, yo)).map((m) => {
    const p = publico_(m, vistos, administra, Date.now(), vers.get(m.material_id));
    if (administra) { const a = accesoVisto_(m); p.acceso = { modo: a.modo, personas: a.personas.length, areas: a.areas.length }; }
    if (rev && rev.version.has(m.material_id)) p.version_en_revision = rev.version.get(m.material_id);
    return p;
  }).filter((m) => !m._oculto)
    .sort((a, b) => ORDEN_MARCA.indexOf(a.marca) - ORDEN_MARCA.indexOf(b.marca) || a.orden - b.orden || a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
  lista.forEach((m) => { delete m._oculto; });
  const envios = leerSeguro_(db, 'BIBLIOTECA_ENVIOS');
  const propios = envios.filter((e) => mios.has(correo_(e.usuario_email)));
  // A quién le ha enviado antes (para autocompletar) y lo que más comparte el equipo (90 días).
  const destinatarios = [...new Set(propios.slice().reverse().map((e) => texto_(e.destinatario, 160)).filter(Boolean))].slice(0, 40);
  const desde = Date.now() - 90 * 86400000;
  const usos = {};
  envios.forEach((e) => { if (Date.parse(e.fecha) >= desde) usos[e.codigo] = (usos[e.codigo] || 0) + 1; });
  lista.forEach((m) => { m.envios_equipo = usos[m.codigo] || 0; });
  // Evaluación y certificado de cada video que la tiene (bibliotecaEvaluaciones.js).
  try { require('./bibliotecaEvaluaciones').resumenPara(db, contexto, lista); } catch (err) { /* sin evaluaciones: la biblioteca sigue */ }
  return { materiales: lista, empresas: EMPRESAS, tipos: TIPOS, clasificacion: require('./bibliotecaClasificacion').LISTAS, induccion: induccion_(lista), contador: contador_(lista), mis_envios: propios.length, destinatarios, puede_administrar: administra,
    // Claves de la API de videos para otros sistemas (bibliotecaApi.js): solo super admin o ADM.
    puede_api: contexto.super_admin === true || contexto.rol === 'ADM',
    // 17-12 (U2): el filtro de aprobación para esta persona (pestaña «Por revisar»).
    revision: rev ? { activa: rev.activa, soy_revisor: rev.soy_revisor, pendientes: rev.pendientes, observadas: rev.observadas, abiertas: rev.abiertas } : { activa: false },
    // Módulo Plataformas (plataformas.js): quién ve y quién registra «Clientes y plataformas».
    plataformas: plataformasAcceso_(db, contexto),
    // Clientes de Plataformas para el «¿A quién?» del envío (solo quien ve el módulo).
    clientes_plataformas: clientesPlat_(db, contexto) };
}
/** Para el Inicio: lo obligatorio que falta y el que sigue. */
function resumenPersonal(db, contexto) {
  const b = getBiblioteca(db, {}, contexto);
  if (b._forbidden) return b;
  const pend = b.materiales.filter((m) => m.obligatorio && !m.en_revision && m.estado !== 'RETIRADO' && !m.visto);
  return { total: b.induccion.total, vistos: b.induccion.vistos, sin_confirmar: pend.filter((m) => m.nivel === 'VISTO').length,
    minutos: Math.round(pend.reduce((s, m) => s + segundosDe_(m.duracion), 0) / 60) };
}

function clientesPlat_(db, contexto) {
  try {
    const P = require('./plataformas');
    if (!P.acceso_(db, contexto).ve) return [];
    return P.clientesPublicos_(db).filter((c) => c.estado !== 'NO_APLICA').map((c) => ({ cliente_id: c.cliente_id, nombre: c.nombre }));
  } catch (err) { return []; }
}
// El destinatario escrito, si calza con un cliente de Plataformas (por id elegido o por nombre).
function clienteDeEnvio_(db, data) {
  try {
    const P = require('./plataformas');
    const lista = P.clientesPublicos_(db);
    if (data && data.cliente_id) { const c = lista.find((x) => x.cliente_id === data.cliente_id); if (c) return c.cliente_id; }
    const n = P.normNombre_(data && data.destinatario);
    if (!n) return '';
    const c = lista.find((x) => P.normNombre_(x.nombre) === n);
    return c ? c.cliente_id : '';
  } catch (err) { return ''; }
}
function plataformasAcceso_(db, contexto) {
  try { const a = require('./plataformas').acceso_(db, contexto); return { ve: a.ve, edita: a.edita }; } catch (err) { return { ve: false, edita: false }; }
}

/** Lo que yo envié: para hacer seguimiento y reenviar. */
function getMisEnvios(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const mios = new Set(misCorreos_(contexto));
  const mats = new Map(materialesTodos_(db).map((m) => [m.material_id, m]));
  const lista = leerSeguro_(db, 'BIBLIOTECA_ENVIOS').filter((e) => mios.has(correo_(e.usuario_email)))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 300)
    .map((e) => {
      const m = mats.get(e.material_id) || {};
      return { envio_id: e.envio_id, fecha: e.fecha, codigo: e.codigo, material_id: e.material_id, titulo: m.titulo || e.codigo, empresa: m.empresa || e.empresa || '',
        canal: e.canal, destinatario: e.destinatario || '', vigente: !!m.material_id && m.estado !== 'RETIRADO' };
    });
  const porDestinatario = {};
  lista.forEach((e) => { const k = e.destinatario || '(sin indicar)'; porDestinatario[k] = (porDestinatario[k] || 0) + 1; });
  return { envios: lista, total: lista.length, clientes: Object.keys(porDestinatario).filter((k) => k !== '(sin indicar)').length };
}

function buscarMaterial_(db, id) {
  const x = texto_(id, 80);
  return materialesTodos_(db).find((m) => m.material_id === x || m.codigo === x) || null;
}

/** Quien abre un video lo deja como visto. Al completar lo obligatorio, se avisa a su jefatura. */
/** Abrió la ficha del video: nivel ABIERTO (una fila por persona y video). */
function marcarVisto(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const m = buscarMaterial_(db, data && data.material_id);
  if (!m) return { _validationError: true, message: 'Ese material ya no está en la biblioteca.' };
  if (!puedeVer_(m, perfil_(db, contexto)) && !rutaPermite_(db, m, contexto)) return noVisible_();
  filaVista_(db, contexto, m);
  return { visto: false, abierto: true, induccion: getBiblioteca(db, {}, contexto).induccion };
}
// La fila de esta persona para este video (la crea en ABIERTO si no hay).
function filaVista_(db, contexto, m) {
  const mios = new Set(misCorreos_(contexto));
  const suyas = leerSeguro_(db, 'BIBLIOTECA_VISTAS').filter((v) => v.material_id === m.material_id && mios.has(correo_(v.usuario_email)));
  if (suyas.length) return suyas.sort((a, b) => NIVELES[nivelDe_(b)] - NIVELES[nivelDe_(a)] || (Number(b.segundos) || 0) - (Number(a.segundos) || 0))[0];
  const ahora = new Date().toISOString();
  const fila = {
    vista_id: crypto.randomUUID(), material_id: m.material_id, codigo: m.codigo, usuario_email: correo_(contexto.email),
    persona_nombre: texto_(contexto.nombre, 120), fecha: ahora, nivel: 'ABIERTO', segundos: 0, visto_en: '', confirmado_en: '', version: '', actualizado_en: ahora,
    version_vista: versionActual_(db, m)
  };
  agregarFila_(db, 'BIBLIOTECA_VISTAS', fila);
  return fila;
}
function versionActual_(db, m) { const l = versionesDe_(db).get(m.material_id); return l && l.length ? l[0].numero : 1; }

/** El navegador avisa cada ~15 s que el video sigue abierto y a la vista. Al 70 % pasa a VISTO. */
function progresoVideo(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const m = buscarMaterial_(db, data && data.material_id);
  if (!m) return { _validationError: true, message: 'Ese material ya no está en la biblioteca.' };
  if (!puedeVer_(m, perfil_(db, contexto)) && !rutaPermite_(db, m, contexto)) return noVisible_();
  const suma = Math.max(0, Math.min(MAX_SEG_POR_AVISO, Math.round(Number(data && data.segundos) || 0)));
  const fila = filaVista_(db, contexto, m);
  const umbral = umbralDe_(m);
  const nivel = nivelDe_(fila);
  const version = versionActual_(db, m);
  // Los segundos son de una versión: si el video cambió, se cuentan de nuevo (la constancia anterior queda).
  const mismaVersion = Number(fila.version_vista) === version;
  const segundos = (mismaVersion ? (Number(fila.segundos) || 0) : 0) + suma;
  const cambios = { segundos, version_vista: version, actualizado_en: new Date().toISOString() };
  let nuevo = nivel;
  if (nivel === 'ABIERTO' && segundos >= umbral) { nuevo = 'VISTO'; cambios.nivel = 'VISTO'; cambios.visto_en = cambios.actualizado_en; }
  if (suma || !mismaVersion) actualizarFilaPorId_(db, 'BIBLIOTECA_VISTAS', 'vista_id', fila.vista_id, cambios);
  const pendienteVersion = nivel === 'CONFIRMADO' && (Number(fila.version) || 0) < version;
  return { nivel: nuevo, segundos, umbral, puede_confirmar: (nuevo === 'VISTO' || pendienteVersion) && segundos >= umbral };
}

/** «Lo vi completo»: la constancia. Solo desde VISTO (o volver a confirmar una versión nueva). */
function confirmarVisto(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const m = buscarMaterial_(db, data && data.material_id);
  if (!m) return { _validationError: true, message: 'Ese material ya no está en la biblioteca.' };
  if (!puedeVer_(m, perfil_(db, contexto)) && !rutaPermite_(db, m, contexto)) return noVisible_();
  const mios = new Set(misCorreos_(contexto));
  const fila = filaVista_(db, contexto, m);
  const nivel = nivelDe_(fila);
  const version = versionActual_(db, m);
  const yaConfirmada = nivel === 'CONFIRMADO' && (Number(fila.version) || 0) >= version;
  if (yaConfirmada) return { nivel: 'CONFIRMADO', confirmado_en: fila.confirmado_en, ya_estaba: true, induccion: getBiblioteca(db, {}, contexto).induccion };
  // Hay que haber llegado al 70 % de ESTA versión (una versión nueva se vuelve a mirar).
  const umbral = umbralDe_(m);
  if (nivel === 'ABIERTO' || Number(fila.version_vista) !== version || (Number(fila.segundos) || 0) < umbral) {
    return { _validationError: true, message: 'Primero mira el video: «Lo vi completo» se habilita cuando lo tuviste abierto al menos el 70 % de lo que dura.' };
  }
  const antes = getBiblioteca(db, {}, contexto).induccion;
  const ahora = new Date().toISOString();
  actualizarFilaPorId_(db, 'BIBLIOTECA_VISTAS', 'vista_id', fila.vista_id, { nivel: 'CONFIRMADO', confirmado_en: ahora, version, origen: '', declaracion: '', actualizado_en: ahora });
  const ind = getBiblioteca(db, {}, contexto).induccion;
  let avisoJefatura = false;
  // Completó la inducción justo ahora: aviso a la jefatura de su ficha (Calidad → Personas).
  if (esVerdadero_(m.obligatorio) && ind.completa && !antes.completa) {
    const ficha = leerSeguro_(db, 'SGC_PERSONAS').find((p) => esVerdadero_(p.activa) && mios.has(correo_(p.usuario_email)));
    const jefe = ficha && correo_(ficha.jefatura_email);
    if (jefe) {
      try {
        require('./notificacionesApp').encolarLote(db, [{
          destinatario: jefe, tipo: 'BIBLIOTECA_INDUCCION',
          titulo: (ficha.nombre || contexto.nombre || 'Una persona de tu equipo') + ' vio todo el material de inducción',
          mensaje: 'Confirmó los ' + ind.total + ' videos obligatorios de la Biblioteca: ya conoce lo que vende cada empresa del grupo.',
          modulo_id: 'biblioteca', texto_accion: 'Abrir la biblioteca', vidaHoras: 24 * 7
        }]);
        avisoJefatura = true;
      } catch (err) { /* la constancia vale aunque el aviso falle */ }
    }
  }
  return { nivel: 'CONFIRMADO', confirmado_en: ahora, version, induccion: ind, aviso_jefatura: avisoJefatura };
}

/**
 * «Ya los había visto» (28-12): quien administra la Biblioteca deja constancia, solo por sí mismo, de
 * videos que vio fuera de la medición (los subió, los revisó o los vio antes del 17-12). Cuenta como
 * confirmado, pero queda rotulado como declaración: nunca se mezcla con lo que SIGSO midió.
 */
function declararVistos(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo quien administra la Biblioteca puede declarar sus videos. Tú los confirmas con «Lo vi completo» al mirarlos.' };
  const motivo = texto_(data && data.motivo, 300);
  if (motivo.length < 10) return { _validationError: true, message: 'Escribe cuándo o por qué ya los viste (queda en la constancia).' };
  const yo = perfil_(db, contexto);
  const niveles = nivelesDe_(db, new Set(misCorreos_(contexto)));
  const ahora = new Date().toISOString();
  let declarados = 0;
  materiales_(db).filter((m) => cuentaEnContador_(m) && puedeVer_(m, yo)).forEach((m) => {
    const n = niveles.get(m.material_id), version = versionActual_(db, m);
    if (n && n.nivel === 'CONFIRMADO' && (n.por_evaluacion || n.version >= version)) return;
    const fila = filaVista_(db, contexto, m);
    actualizarFilaPorId_(db, 'BIBLIOTECA_VISTAS', 'vista_id', fila.vista_id, { nivel: 'CONFIRMADO', confirmado_en: ahora, version, origen: 'DECLARACION', declaracion: motivo, actualizado_en: ahora });
    declarados++;
  });
  const b = getBiblioteca(db, {}, contexto);
  return { declarados, contador: b.contador, induccion: b.induccion };
}

const CANALES = ['whatsapp', 'link', 'link_whatsapp', 'correo'];
/** Cada vez que alguien copia o envía un link queda registrado (reportabilidad comercial). */
function registrarEnvio(db, data, contexto) {
  if (!contexto || !contexto.email) return sinSesion_();
  const m = buscarMaterial_(db, data && data.material_id);
  if (!m) return { _validationError: true, message: 'Ese material ya no está en la biblioteca.' };
  if (!puedeVer_(m, perfil_(db, contexto))) return noVisible_();
  if (m.empresa === 'Interno' || m.estado === 'INTERNO' || m.estado === 'RETIRADO') {
    return { _validationError: true, message: 'Este material es de uso interno: no se comparte con clientes.' };
  }
  const canal = CANALES.indexOf(data && data.canal) !== -1 ? data.canal : 'link';
  agregarFila_(db, 'BIBLIOTECA_ENVIOS', {
    envio_id: crypto.randomUUID(), material_id: m.material_id, codigo: m.codigo, empresa: m.empresa,
    usuario_email: correo_(contexto.email), persona_nombre: texto_(contexto.nombre, 120), canal,
    destinatario: texto_(data && data.destinatario, 160), fecha: new Date().toISOString(), cliente_id: clienteDeEnvio_(db, data)
  });
  return { registrado: true };
}

const CAMPOS = ['codigo', 'empresa', 'grupo', 'titulo', 'publico', 'cuando', 'tipo', 'duracion', 'formato', 'version_fecha', 'estado', 'link', 'link_whatsapp', 'nota', 'obligatorio', 'orden', 'resumen', 'claves', 'enviar_a', 'no_enviar', 'mensaje', 'respaldo', 'relacionados', 'parte_de'];
function codigoValido_(v) {
  const c = texto_(v, 20).toUpperCase();
  return /^[A-Z0-9]{2,5}-[A-Z0-9]{1,6}$/.test(c) ? c : '';
}
function normalizar_(d) {
  const codigo = texto_(d.codigo, 20).toUpperCase();
  const parteDe = codigoValido_(d.parte_de);
  return {
    parte_de: parteDe === codigo ? '' : parteDe,
    codigo,
    empresa: empresaDe_(codigo, d.empresa),
    grupo: texto_(d.grupo, 80),
    titulo: texto_(d.titulo, 160),
    publico: texto_(d.publico, 160),
    cuando: texto_(d.cuando, 200),
    tipo: TIPOS[d.tipo] ? d.tipo : tipoDe_(codigo, d.grupo, parteDe),
    duracion: texto_(d.duracion, 12),
    formato: texto_(d.formato, 40),
    version_fecha: fechaTexto_(d.version_fecha),
    estado: estadoDe_(d.estado),
    link: linkValido_(d.link),
    link_whatsapp: linkValido_(d.link_whatsapp),
    nota: texto_(d.nota, 400),
    obligatorio: esVerdadero_(d.obligatorio) || d.obligatorio === 'on',
    orden: Number(d.orden) || 0,
    resumen: texto_(d.resumen, 800),
    claves: texto_(d.claves, 1200),
    enviar_a: texto_(d.enviar_a, 400),
    no_enviar: texto_(d.no_enviar, 400),
    mensaje: texto_(d.mensaje, 600),
    respaldo: texto_(d.respaldo, 800),
    relacionados: texto_(d.relacionados, 200).toUpperCase().split(/[\s,;]+/).filter((c) => /^[A-Z0-9]{2,5}-[A-Z0-9]{1,6}$/.test(c)).join(', ')
  };
}

/** Crear o corregir una ficha del catálogo (solo quien administra). */
function guardarMaterial(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador ordenan la biblioteca.' };
  const n = normalizar_(data || {});
  // Fase 3 (20-12): el formulario trae las tres preguntas. Si vienen, se guardan como revisadas y,
  // si no se eligió empresa ni tipo, salen de ellas (la empresa decide qué jefatura lo aprueba).
  const C = require('./bibliotecaClasificacion');
  const nombres = (l) => l.map((x) => x[0]);
  if (data && data.marca !== undefined && data.marca !== '') {
    const f = { marca: String(data.marca || ''), uso: String(data.uso || ''), para_quien: String(data.para_quien || ''), rubro: String(data.rubro || '') };
    if (nombres(C.MARCAS).indexOf(f.marca) === -1 || nombres(C.USOS).indexOf(f.uso) === -1) return { _validationError: true, message: 'Elige la marca y para qué sirve el video.', fields: { marca: 'requerido' } };
    if (f.para_quien && nombres(C.PARA_QUIEN).indexOf(f.para_quien) === -1) return { _validationError: true, message: 'Revisa «Para quién».', fields: { para_quien: 'formato' } };
    if (f.rubro && nombres(C.RUBROS).indexOf(f.rubro) === -1) return { _validationError: true, message: 'Revisa el rubro.', fields: { rubro: 'formato' } };
    Object.assign(n, { marca: f.marca, uso: f.uso, para_quien: f.para_quien, rubro: f.rubro || 'ninguno', clasif_revisada: true });
    if (!data.empresa) n.empresa = f.uso === 'interno' ? 'Interno' : { gde: 'GDE', gi: 'RLD', hp: 'HomePymes Digital', ayb: 'AyB', vdc: 'Vida de Contratistas' }[f.marca];
    if (!data.tipo) n.tipo = { vender: 'comercial', capacitar: 'capacitacion', duda: 'soporte', redes: 'redes', interno: 'interno' }[f.uso];
  }
  if (!/^[A-Z0-9]{2,5}-[A-Z0-9]{1,6}$/.test(n.codigo)) return { _validationError: true, message: 'El código debe ser como GDE-01 o RLD-P03.', fields: { codigo: 'formato' } };
  if (!n.titulo) return { _validationError: true, message: 'Falta el nombre del material.', fields: { titulo: 'requerido' } };
  if ((data.link && !n.link) || (data.link_whatsapp && !n.link_whatsapp)) return { _validationError: true, message: 'El link debe empezar con https://', fields: { link: 'formato' } };
  const existente = materialesTodos_(db).find((m) => m.codigo === n.codigo);
  const id = data && data.material_id ? texto_(data.material_id, 80) : '';
  if (existente && existente.material_id !== id) {
    if (id) return { _validationError: true, message: 'Ya existe otro material con el código ' + n.codigo + '.', fields: { codigo: 'duplicado' } };
  }
  const sello = { actualizado_por: correo_(contexto.email), fecha_actualizacion: new Date().toISOString() };
  const destino = id ? materialesTodos_(db).find((m) => m.material_id === id) : existente;
  if (destino) {
    actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', destino.material_id, Object.assign({}, n, sello));
    return { material_id: destino.material_id, creado: false };
  }
  const nuevo = Object.assign({ material_id: crypto.randomUUID(), activa: true, creado_en: new Date().toISOString() }, n, sello);
  agregarFila_(db, 'BIBLIOTECA_MATERIAL', nuevo);
  // 17-12 (U2): si hay revisores, queda «En revisión» hasta que lo aprueben (fase 3: jefatura de su plataforma + Lisseth o Camila).
  const rev = require('./bibliotecaRevision').iniciar_(db, nuevo, { tipo: 'NUEVO' }, contexto);
  return rev ? { material_id: nuevo.material_id, creado: true, en_revision: true, revisores: rev.revisores, plazo: rev.plazo } : { material_id: nuevo.material_id, creado: true };
}

// Encabezados de la planilla «Catalogo de videos oficiales.xlsx» → campos.
const ENCABEZADOS = {
  'código': 'codigo', 'codigo': 'codigo', 'empresa': 'empresa', 'grupo': 'grupo', 'video': 'titulo', 'material': 'titulo',
  'para quién': 'publico', 'para quien': 'publico', 'cuándo enviarlo': 'cuando', 'cuando enviarlo': 'cuando',
  'duración': 'duracion', 'duracion': 'duracion', 'formato': 'formato', 'última versión': 'version_fecha', 'ultima version': 'version_fecha',
  'estado': 'estado', 'link drive': 'link', 'link drive whatsapp': 'link_whatsapp', 'nota': 'nota', 'obligatorio': 'obligatorio',
  'de qué trata': 'resumen', 'de que trata': 'resumen', 'lo que dice': 'claves', 'enviar a': 'enviar_a', 'no enviar a': 'no_enviar',
  'mensaje sugerido': 'mensaje', 'respaldo': 'respaldo', 'después enviar': 'relacionados', 'despues enviar': 'relacionados', 'viene de': 'parte_de', 'parte de': 'parte_de', 'video completo': 'parte_de',
  'versiones': 'versiones', 'historial de versiones': 'versiones', 'qué cambió': 'que_cambio', 'que cambio': 'que_cambio'
};

// --- Versiones ---------------------------------------------------------------------------
// Cada video puede tener varias versiones (en Drive se sube encima con el mismo link).
// Sin filas en BIBLIOTECA_VERSIONES, el material tiene una sola: la 1, con su fecha.
function versionesDe_(db) {
  const por = new Map();
  leerSeguro_(db, 'BIBLIOTECA_VERSIONES').forEach((v) => {
    if (!por.has(v.material_id)) por.set(v.material_id, []);
    por.get(v.material_id).push({ numero: Number(v.numero) || 0, fecha: v.fecha || '', duracion: v.duracion || '', cambios: v.cambios || '', registrado_por: v.registrado_por || '' });
  });
  por.forEach((l) => l.sort((a, b) => b.numero - a.numero));
  return por;
}
// Columna «Versiones» de la planilla: «1 | 20/11/2026 | Primera versión || 2 | 21/11/2026 | Logo en colores originales».
function parsearVersiones_(texto) {
  return String(texto || '').split('||').map((x) => x.split('|').map((y) => y.trim()))
    .filter((p) => p.length >= 2 && /^\d{1,3}$/.test(p[0]))
    .map((p) => ({ numero: Number(p[0]), fecha: fechaTexto_(p[1]), cambios: texto_(p.slice(2).join(' | '), 600) }));
}
/**
 * 17-12 (U2): aplica una versión nueva (al registrarla sin filtro, o al aprobarse su revisión):
 * la anterior queda como historial, el material toma la fecha y la duración nuevas y, si la
 * versión vino en un archivo aparte, su link.
 */
function aplicarVersion_(db, m, v, quien, linkNuevo) {
  const ya = versionesDe_(db).get(m.material_id) || [];
  if (!ya.length) agregarVersion_(db, m, { numero: 1, fecha: m.version_fecha, duracion: m.duracion, cambios: 'Primera versión' }, quien);
  const numero = Math.max(1, ...ya.map((x) => x.numero)) + 1;
  const duracion = texto_(v && v.duracion, 12) || m.duracion;
  const fecha = fechaTexto_(v && v.fecha) || m.version_fecha;
  agregarVersion_(db, m, { numero, fecha, duracion, cambios: texto_(v && v.cambios, 600) }, quien);
  const cambios = { version_fecha: fecha, duracion, actualizado_por: correo_(quien), fecha_actualizacion: new Date().toISOString() };
  if (linkValido_(linkNuevo)) cambios.link = linkValido_(linkNuevo);
  actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', m.material_id, cambios);
  return { numero, fecha };
}
function agregarVersion_(db, material, v, quien) {
  agregarFila_(db, 'BIBLIOTECA_VERSIONES', {
    version_id: crypto.randomUUID(), material_id: material.material_id, codigo: material.codigo, numero: v.numero,
    fecha: v.fecha || '', duracion: v.duracion || '', cambios: v.cambios || '', registrado_por: quien || '', registrado_en: new Date().toISOString()
  });
}
/**
 * Al importar: las versiones que trae la planilla se agregan si no estaban (por número).
 * Si la planilla no trae historial pero la fecha de la última versión cambió, se
 * registra sola una versión nueva (con «Qué cambió», si viene) y la anterior como la 1.
 */
function sincronizarVersiones_(db, material, previo, it, quien, existentes) {
  const ya = existentes.get(material.material_id) || [];
  const numeros = new Set(ya.map((v) => v.numero));
  const desdePlanilla = parsearVersiones_(it && it.versiones);
  if (desdePlanilla.length) {
    desdePlanilla.forEach((v) => { if (!numeros.has(v.numero)) { agregarVersion_(db, material, v, quien); numeros.add(v.numero); } });
    return;
  }
  const nueva = fechaTexto_(it && it.version_fecha);
  if (!previo || !previo.version_fecha || !nueva || previo.version_fecha === nueva) return;
  if (!ya.length) agregarVersion_(db, material, { numero: 1, fecha: previo.version_fecha, duracion: previo.duracion, cambios: 'Primera versión' }, quien);
  const max = Math.max(1, ...ya.map((v) => v.numero));
  agregarVersion_(db, material, { numero: max + 1, fecha: nueva, duracion: texto_(it.duracion, 12), cambios: texto_(it && it.que_cambio, 600) }, quien);
}

/** Registrar a mano una versión nueva (quien administra): número siguiente, fecha y qué cambió. */
function registrarVersion(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador registran versiones.' };
  const m = buscarMaterial_(db, data && data.material_id);
  if (!m) return { _validationError: true, message: 'Ese material ya no está en la biblioteca.' };
  const cambios = texto_(data && data.cambios, 600);
  if (!cambios) return { _validationError: true, message: 'Cuenta qué cambió respecto de la versión anterior.', fields: { cambios: 'requerido' } };
  const fecha = fechaTexto_(data && data.fecha) || fechaTexto_(new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/-/g, '/'));
  const ya = versionesDe_(db).get(m.material_id) || [];
  const quien = correo_(contexto.email);
  const duracion = texto_(data && data.duracion, 12) || m.duracion;
  const link = texto_(data && data.link, 400);
  if (link && !linkValido_(link)) return { _validationError: true, message: 'El link debe empezar con https://', fields: { link: 'formato' } };
  // 17-12 (U2, D10): con revisores, la versión nueva se revisa antes; mientras, se ve la anterior.
  const Rev = require('./bibliotecaRevision');
  if (Rev.hayFiltro_(db) && !enRevision_(m)) {
    const ocupada = leerSeguro_(db, 'BIBLIOTECA_REVISIONES').some((r) => r.material_id === m.material_id && (r.estado === 'EN_REVISION' || r.estado === 'OBSERVADO'));
    if (ocupada) return { _validationError: true, message: 'Este video ya tiene una versión en revisión. Espera que se apruebe o descártala en Por revisar.' };
    const numero = Math.max(1, ...ya.map((v) => v.numero)) + 1;
    const r = Rev.iniciar_(db, m, { tipo: 'VERSION', version: { numero, fecha, duracion, cambios }, link_revision: linkValido_(link) }, contexto);
    if (r) return { numero, fecha, en_revision: true, revisores: r.revisores, plazo: r.plazo };
  }
  return aplicarVersion_(db, m, { fecha, duracion, cambios }, quien, link);
}

/**
 * Importa la planilla del catálogo: data.filas = [[celda…]] con la fila de
 * encabezados primero (o data.items ya como objetos). Por código: actualiza
 * lo que existe y crea lo nuevo. Lo que ya estaba marcado como obligatorio a
 * mano se respeta; a lo nuevo se le aplica la lista por defecto.
 */
function importarCatalogo(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador importan el catálogo.' };
  let items = Array.isArray(data && data.items) ? data.items : null;
  if (!items) {
    const filas = Array.isArray(data && data.filas) ? data.filas : [];
    const iCab = filas.findIndex((f) => Array.isArray(f) && f.some((c) => /^c[oó]digo$/i.test(String(c || '').trim())));
    if (iCab === -1) return { _validationError: true, message: 'No encontré la fila de encabezados (Código, Empresa, Video…). ¿Es la planilla del catálogo?' };
    const cab = filas[iCab].map((c) => ENCABEZADOS[String(c || '').trim().toLowerCase()] || '');
    items = filas.slice(iCab + 1).filter((f) => Array.isArray(f) && f.some((c) => String(c || '').trim()))
      .map((f) => { const o = {}; cab.forEach((k, i) => { if (k) o[k] = f[i]; }); return o; });
  }
  if (items.length > 2000) return { _validationError: true, message: 'La planilla es demasiado grande.' };
  const existentes = new Map(materialesTodos_(db).map((m) => [m.codigo, m]));
  const Rev = require('./bibliotecaRevision');
  let enRevision = 0;
  const versiones = versionesDe_(db);
  const quien = correo_(contexto.email);
  let creados = 0, actualizados = 0;
  const omitidos = [];
  items.forEach((it, i) => {
    const n = normalizar_(it || {});
    if (!/^[A-Z0-9]{2,5}-[A-Z0-9]{1,6}$/.test(n.codigo) || !n.titulo) { omitidos.push(i + 1); return; }
    const previo = existentes.get(n.codigo);
    const tieneColObligatorio = it && it.obligatorio !== undefined && it.obligatorio !== '';
    n.obligatorio = tieneColObligatorio ? n.obligatorio : (previo ? esVerdadero_(previo.obligatorio) : OBLIGATORIOS_POR_DEFECTO.indexOf(n.codigo) !== -1);
    n.orden = i + 1;
    const sello = { actualizado_por: correo_(contexto.email), fecha_actualizacion: new Date().toISOString() };
    if (previo) {
      actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', previo.material_id, Object.assign({}, n, sello));
      sincronizarVersiones_(db, previo, previo, it, quien, versiones);
      actualizados++;
    } else {
      const nuevo = Object.assign({ material_id: crypto.randomUUID(), activa: true, creado_en: new Date().toISOString() }, n, sello);
      agregarFila_(db, 'BIBLIOTECA_MATERIAL', nuevo);
      sincronizarVersiones_(db, nuevo, null, it, quien, versiones);
      // 17-12 (U2): lo nuevo de la planilla también pasa por revisión (si hay revisores).
      if (Rev.iniciar_(db, nuevo, { tipo: 'NUEVO' }, contexto)) enRevision++;
      creados++;
    }
  });
  return { creados, actualizados, en_revision: enRevision, omitidos: omitidos.length, filas_omitidas: omitidos.slice(0, 20) };
}

/**
 * Para quien administra: el avance de inducción de cada cuenta activa y los
 * envíos de los últimos `dias` días (por persona y por video).
 */
function getAvance(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador ven el avance de todos.' };
  const dias = Math.max(7, Math.min(365, Number(data && data.dias) || 90));
  const desde = Date.now() - dias * 86400000;
  const mats = materiales_(db);
  const obligatorios = mats.filter((m) => esVerdadero_(m.obligatorio) && m.estado !== 'RETIRADO');
  const vistas = leerSeguro_(db, 'BIBLIOTECA_VISTAS');
  const porCorreo = new Map();
  vistas.forEach((v) => {
    const k = correo_(v.usuario_email);
    if (!porCorreo.has(k)) porCorreo.set(k, { vistos: new Set(), ultima: '' });
    const r = porCorreo.get(k);
    r.vistos.add(v.material_id);
    if (String(v.fecha) > r.ultima) r.ultima = String(v.fecha);
  });
  const fichas = new Map(leerSeguro_(db, 'SGC_PERSONAS').filter((p) => esVerdadero_(p.activa)).map((p) => [correo_(p.usuario_email), p]));
  const miembros = leerSeguro_(db, 'CI_MIEMBROS');
  const cuentas = leerSeguro_(db, 'CUENTAS_PORTAL').filter((c) => c.activo === true || c.activo === 'TRUE' || c.activo === 1);
  const certs = leerSeguro_(db, 'BIBLIOTECA_CERTIFICADOS');
  const personas = cuentas.map((c) => {
    const correos = listaCorreos_(c.emails);
    const k = correos[0] || correo_(c.usuario);
    // Una cuenta puede tener varios correos: se juntan las vistas de todos.
    const r = { vistos: new Set(), ultima: '' };
    correos.forEach((x) => { const v = porCorreo.get(x); if (v) { v.vistos.forEach((id) => r.vistos.add(id)); if (v.ultima > r.ultima) r.ultima = v.ultima; } });
    const ficha = correos.map((x) => fichas.get(x)).find(Boolean);
    // 17-12 (U1): cuenta lo CONFIRMADO («Lo vi completo» o evaluación aprobada), sobre lo que esa cuenta puede ver.
    const niveles = nivelesDe_(db, new Set(correos.concat(k ? [k] : [])), vistas, certs);
    const pf = perfil_(db, { emails: correos, email: k, rol: c.rol, super_admin: esVerdadero_(c.super_admin) }, miembros);
    const suyos = obligatorios.filter((m) => puedeVer_(m, pf));
    const conf = (m) => niveles.has(m.material_id) && niveles.get(m.material_id).nivel === 'CONFIRMADO';
    const vistosOblig = suyos.filter(conf).length;
    const videos = mats.filter((m) => cuentaEnContador_(m) && puedeVer_(m, pf));
    // Qué pasó con cada video: C confirmado, D declarado, V visto sin confirmar, A solo abierto, '' nada.
    const detalle = {};
    videos.forEach((m) => {
      const n = niveles.get(m.material_id);
      detalle[m.material_id] = !n ? [''] : [n.nivel === 'CONFIRMADO' ? (n.declarado && !n.por_evaluacion ? 'D' : 'C') : n.nivel === 'VISTO' ? 'V' : 'A', String(n.confirmado_en || '').slice(0, 10)];
    });
    const nivelEn = (n) => videos.filter((m) => niveles.has(m.material_id) && niveles.get(m.material_id).nivel === n).length;
    return {
      email: k, nombre: (ficha && ficha.nombre) || c.nombre || k, cargo: (ficha && ficha.cargo) || '',
      fecha_ingreso: (ficha && ficha.fecha_ingreso) || '', vistos_obligatorios: vistosOblig, total_obligatorios: suyos.length,
      pct: suyos.length ? Math.round((vistosOblig * 100) / suyos.length) : 0, vistos_total: r.vistos.size, ultima_vista: r.ultima,
      // El contador (D2-A): videos confirmados sobre los que puede ver, y cuántos quedaron a medio camino.
      confirmados: nivelEn('CONFIRMADO'), total_videos: videos.length, vistos_sin_confirmar: nivelEn('VISTO'), solo_abiertos: nivelEn('ABIERTO'),
      declarados: Object.values(detalle).filter((x) => x[0] === 'D').length, detalle,
      pct_videos: videos.length ? Math.round((nivelEn('CONFIRMADO') * 100) / videos.length) : 0
    };
  }).sort((a, b) => a.pct - b.pct || a.nombre.localeCompare(b.nombre, 'es'));
  const envios = leerSeguro_(db, 'BIBLIOTECA_ENVIOS').filter((e) => Date.parse(e.fecha) >= desde);
  const porVideo = {};
  const porPersona = {};
  envios.forEach((e) => {
    porVideo[e.codigo] = (porVideo[e.codigo] || 0) + 1;
    const k = correo_(e.usuario_email);
    porPersona[k] = porPersona[k] || { email: k, nombre: e.persona_nombre || k, envios: 0 };
    porPersona[k].envios++;
  });
  const titulo = new Map(mats.map((m) => [m.codigo, m]));
  const vigentes = mats.filter((m) => m.estado === 'VIGENTE' && m.empresa !== 'Interno' && m.tipo !== 'redes' && m.link);
  return {
    dias,
    personas,
    videos: mats.filter(cuentaEnContador_).map((m) => ({ material_id: m.material_id, codigo: m.codigo, titulo: m.titulo, empresa: m.empresa, duracion: m.duracion || '', obligatorio: esVerdadero_(m.obligatorio) }))
      .sort((a, b) => (b.obligatorio - a.obligatorio) || a.codigo.localeCompare(b.codigo, 'es', { numeric: true })),
    resumen: {
      cuentas: personas.length,
      completas: personas.filter((p) => p.total_obligatorios && p.vistos_obligatorios === p.total_obligatorios).length,
      sin_empezar: personas.filter((p) => !p.vistos_total).length,
      envios: envios.length,
      // Los cursos web y lo de redes (YouTube, se publica aparte) no cuentan.
      sin_link: mats.filter((m) => m.estado === 'VIGENTE' && !m.link && m.tipo !== 'curso' && m.tipo !== 'redes').length
    },
    envios_por_video: Object.keys(porVideo).map((c) => ({ codigo: c, titulo: (titulo.get(c) || {}).titulo || c, empresa: (titulo.get(c) || {}).empresa || '', envios: porVideo[c] }))
      .sort((a, b) => b.envios - a.envios),
    envios_por_persona: Object.values(porPersona).sort((a, b) => b.envios - a.envios),
    // Videos para clientes que nadie envió en el período: candidatos a revisar o retirar.
    sin_envios: vigentes.filter((m) => !porVideo[m.codigo]).map((m) => ({ codigo: m.codigo, titulo: m.titulo, empresa: m.empresa })),
    ultimos_envios: envios.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 50)
      .map((e) => ({ fecha: e.fecha, codigo: e.codigo, titulo: (titulo.get(e.codigo) || {}).titulo || e.codigo, persona: e.persona_nombre || e.usuario_email, canal: e.canal, destinatario: e.destinatario }))
  };
}

/** Retirar (no se borra: queda el historial de vistas y envíos). */
function retirarMaterial(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador ordenan la biblioteca.' };
  const m = buscarMaterial_(db, data && data.material_id);
  if (!m) return { _validationError: true, message: 'Ese material ya no está en la biblioteca.' };
  actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', m.material_id, {
    estado: 'RETIRADO', obligatorio: false, actualizado_por: correo_(contexto.email), fecha_actualizacion: new Date().toISOString()
  });
  // Si estaba en revisión, la revisión se cierra.
  try { require('./bibliotecaRevision').cerrarPorRetiro_(db, m.material_id, contexto); } catch (err) { /* sin revisión */ }
  return { retirado: true };
}

/**
 * ¿Quién ve qué? (solo quien administra): el acceso de cada material, las personas
 * (cuentas activas, con sus áreas) y las áreas que se pueden elegir.
 */
function getPermisos(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador deciden quién ve qué.' };
  const fichas = new Map(leerSeguro_(db, 'SGC_PERSONAS').filter((p) => esVerdadero_(p.activa)).map((p) => [correo_(p.usuario_email), p]));
  const miembros = leerSeguro_(db, 'CI_MIEMBROS');
  const personas = leerSeguro_(db, 'CUENTAS_PORTAL').filter((c) => c.activo === true || c.activo === 'TRUE' || c.activo === 1).map((c) => {
    const correos = listaCorreos_(c.emails);
    const ficha = correos.map((x) => fichas.get(x)).find(Boolean);
    const p = perfil_(db, { emails: correos, email: correos[0] || '', rol: c.rol, super_admin: esVerdadero_(c.super_admin) }, miembros);
    return { email: correos[0] || correo_(c.usuario), correos, nombre: (ficha && ficha.nombre) || c.nombre || c.usuario, cargo: (ficha && ficha.cargo) || c.cargo || '',
      rol: c.rol, areas: [...p.areas], administra: p.administra };
  }).filter((p) => p.email).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const materiales = materialesTodos_(db).filter((m) => m.estado !== 'RETIRADO')
    .sort((a, b) => EMPRESAS.indexOf(a.empresa) - EMPRESAS.indexOf(b.empresa) || (Number(a.orden) || 0) - (Number(b.orden) || 0))
    .map((m) => Object.assign({ material_id: m.material_id, codigo: m.codigo, titulo: m.titulo, empresa: m.empresa, tipo: m.tipo }, accesoVisto_(m)));
  return { materiales, personas, areas: AREAS.map(([clave, nombre]) => ({ clave, nombre })) };
}

/**
 * Guardar el acceso de uno o varios materiales a la vez:
 *   { material_ids, modo: 'todos'|'restringido', personas: [correos], areas: [claves] }
 * O agregar/quitar a UNA persona de varios materiales restringidos:
 *   { persona: correo, dar: [material_ids], quitar: [material_ids] }
 */
function guardarAcceso(db, data, contexto) {
  if (!administra_(db, contexto)) return { _forbidden: true, message: 'Solo Marketing, el Encargado SGC o un administrador deciden quién ve qué.' };
  const porId = new Map(materialesTodos_(db).map((m) => [m.material_id, m]));
  const sello = { actualizado_por: correo_(contexto.email), fecha_actualizacion: new Date().toISOString() };
  const claves = new Set(AREAS.map((a) => a[0]));
  if (data && data.persona) {
    const quien = correo_(data.persona);
    if (!/^[^@\s]+@[^@\s]+$/.test(quien)) return { _validationError: true, message: 'Falta la persona.' };
    let cambios = 0;
    const tocar = (ids, dar) => (Array.isArray(ids) ? ids : []).forEach((id) => {
      const m = porId.get(String(id));
      if (!m) return;
      const a = acceso_(m);
      const lista = new Set(a.personas);
      if (dar) lista.add(quien); else lista.delete(quien);
      // Dar acceso a alguien deja el material restringido (si era de todos, ya lo veía; los de
      // redes sin decisión guardada no son de todos: fase 1, 20-12).
      if (a.modo === 'todos' && dar && !(a.por_defecto && require('./bibliotecaClasificacion').esRedes_(m))) return;
      actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', m.material_id, Object.assign({
        acceso_modo: 'restringido', acceso_personas: JSON.stringify([...lista]), acceso_areas: JSON.stringify(a.areas)
      }, sello));
      cambios++;
    });
    tocar(data.dar, true);
    tocar(data.quitar, false);
    return { cambios };
  }
  const ids = (Array.isArray(data && data.material_ids) ? data.material_ids : []).map(String).filter((id) => porId.has(id));
  if (!ids.length) return { _validationError: true, message: 'Elige al menos un material.' };
  const modo = data.modo === 'restringido' ? 'restringido' : 'todos';
  const personas = [...new Set((Array.isArray(data.personas) ? data.personas : []).map(correo_).filter((c) => /^[^@\s]+@[^@\s]+$/.test(c)))];
  const areas = [...new Set((Array.isArray(data.areas) ? data.areas : []).map(String).filter((a) => claves.has(a)))];
  ids.forEach((id) => actualizarFilaPorId_(db, 'BIBLIOTECA_MATERIAL', 'material_id', id, Object.assign({
    acceso_modo: modo, acceso_personas: JSON.stringify(modo === 'todos' ? [] : personas), acceso_areas: JSON.stringify(modo === 'todos' ? [] : areas)
  }, sello)));
  return { cambios: ids.length, modo };
}

module.exports = {
  getPermisos, guardarAcceso, puedeVer_, acceso_,
  registrarVersion, parsearVersiones_,
  getMisEnvios, esReciente_, miniatura_,
  getBiblioteca, resumenPersonal, marcarVisto, progresoVideo, confirmarVisto, declararVistos, nivelesDe_, cuentaEnContador_, segundosDe_, umbralDe_, registrarEnvio, guardarMaterial, importarCatalogo, getAvance, retirarMaterial,
  administra_, tipoDe_, empresaDe_, vistaPrevia_, OBLIGATORIOS_POR_DEFECTO, CAMPOS, ESTADOS,
  // para bibliotecaEvaluaciones.js
  perfil_, materiales_,
  // para bibliotecaRevision.js (U2)
  materialesTodos_, aplicarVersion_, enRevision_, EMPRESAS
};
