'use strict';

/**
 * plataformasPedidos.js — Plataformas 2.0, etapa 1 (2026-12-09): la puerta de entrada.
 *
 * Todo lo que se le pide al Departamento de Plataformas entra como PEDIDO: con tipo,
 * cliente, plataforma, responsable y plazo. Aprobado por el dueño el 09-12 (doc
 * «Plataformas 2.0», decisiones 1-8):
 *   - Cualquier persona de SIGSO puede pedir (Nuevo pedido) y seguir lo suyo (Mis pedidos).
 *   - El equipo registra lo que llega por WhatsApp, correo o llamada «por un cliente».
 *   - 9 tipos con su plazo de primera respuesta y de cierre, en horario hábil (lun-vie 9-18),
 *     detenido mientras se espera al cliente o la falla está escalada.
 *   - Las fallas se escalan a Solicitudes de SIGSO (se anota el n.º de la solicitud).
 *   - Lo que resuelve quien aún no está habilitado en esa plataforma queda «por revisar» hasta
 *     el visto bueno de la encargada o de una formadora (09-12: plataformasCursos.js).
 *
 *   PLAT_PEDIDOS        un pedido por fila (número PL-0001…), con sus campos según el tipo,
 *                       sus pasos, plazos y estado.
 *   PLAT_PEDIDOS_HIST   la historia de cada pedido (quién hizo qué y cuándo).
 *   PLAT_PEDIDO_TIPOS   lo que la encargada cambió de cada tipo (plazos, quién lo recibe,
 *                       activo). Lo que no está aquí sale de TIPOS.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');

// --- Tipos (decisión 3: los 9 tipos y sus plazos) ---------------------------------------------
// Plazos en horas hábiles: 1 día hábil = 9 h. cierre null = no tiene plazo fijo de cierre.
const H_DIA = 9;
const TIPOS = [
  { id: 'ALTA', nombre: 'Alta de cliente', icono: 'empresa', descripcion: 'Un cliente nuevo cerró y hay que dejarlo operando.',
    respuesta: H_DIA, cierre: 10 * H_DIA, textoCierre: '10 días hábiles hasta capacitarlo', cliente: 'nuevo', plataforma: false,
    campos: [['plataformas', 'Plataformas contratadas', 'multi', ['GDE', 'Gestión Integral', 'HomePymes Digital', 'Tasky', 'AZEMI'], true],
      ['contacto', 'Contacto del cliente', 'texto', 'Nombre, cargo y teléfono', true], ['fecha_inicio', 'Desde cuándo lo usan', 'fecha'],
      ['usuarios', 'Usuarios a crear', 'area', 'Cuántos y con qué perfil']],
    pasos: ['Crear la ficha del cliente', 'Cargar datos y usuarios', 'Agendar la capacitación', 'Capacitación realizada'] },
  { id: 'CAPACITACION', nombre: 'Capacitación', icono: 'equipo', descripcion: 'Capacitar a un cliente, a sus contratistas o a un equipo.',
    respuesta: H_DIA, cierre: 3 * H_DIA, textoCierre: 'Agendada en 3 días hábiles', cliente: 'lista', plataforma: true,
    campos: [['modulos', 'Qué módulos', 'texto', 'Ej.: charlas, permisos de trabajo', true],
      ['asistentes', 'Quiénes asisten', 'opcion', ['Mandante o gerencia', 'Contratistas', 'Supervisores', 'Equipo interno'], true],
      ['cuantos', 'Cuántas personas', 'numero'], ['fechas', 'Fechas posibles', 'texto', 'Ej.: martes o jueves en la mañana'],
      ['modalidad', 'Modalidad', 'opcion', ['Videollamada', 'Presencial', 'En terreno']]],
    pasos: ['Agendar con el cliente', 'Confirmar asistentes', 'Realizar y tomar asistencia', 'Evaluación y certificado'] },
  { id: 'CONSULTA', nombre: 'Consulta de uso', icono: 'comentario', descripcion: 'Alguien no sabe cómo hacer algo en una plataforma.',
    respuesta: 4, cierre: H_DIA, textoCierre: '1 día hábil', cliente: 'lista', plataforma: true,
    campos: [['modulo', 'Módulo o pantalla', 'texto', 'Dónde se trabó']],
    pasos: ['Buscar la respuesta o el material', 'Responder', 'Confirmar que quedó resuelto'] },
  { id: 'FALLA', nombre: 'Falla de la plataforma', icono: 'alerta', descripcion: 'Algo no funciona como debería.',
    respuesta: 4, cierre: null, textoCierre: 'Depende del arreglo', cliente: 'lista', plataforma: true,
    campos: [['desde', 'Desde cuándo', 'opcion', ['Hoy', 'Esta semana', 'Hace más'], true], ['afecta', 'A cuántos afecta', 'opcion', ['Un usuario', 'Varios', 'Todo el cliente'], true]],
    pasos: ['Reproducir y documentar', 'Escalar a Solicitudes de SIGSO', 'Seguir el arreglo', 'Avisar al cliente'] },
  { id: 'ACCESOS', nombre: 'Usuarios y accesos', icono: 'llave', descripcion: 'Crear, cambiar o quitar usuarios de un cliente.',
    respuesta: H_DIA, cierre: 2 * H_DIA, textoCierre: '2 días hábiles', cliente: 'lista', plataforma: true,
    campos: [['que', 'Qué hay que hacer', 'opcion', ['Crear', 'Cambiar perfil', 'Quitar'], true], ['personas', 'Personas', 'area', 'Nombre, correo y perfil de cada una', true]],
    pasos: ['Validar quién lo pide', 'Hacer el cambio', 'Enviar los accesos al cliente', 'Anotar en la ficha'] },
  { id: 'DEMO', nombre: 'Demo o ambiente de prueba', icono: 'panel', descripcion: 'Preparar una demostración para un posible cliente.',
    respuesta: H_DIA, cierre: null, textoCierre: 'Antes de la demo', cliente: 'nuevo', plataforma: true,
    campos: [['fecha_demo', 'Fecha de la demo', 'fecha', '', true], ['interes', 'Qué quieren ver', 'area', 'Lo que más les interesa']],
    pasos: ['Preparar el ambiente', 'Cargar datos de ejemplo', 'Realizar la demo'] },
  { id: 'MATERIAL', nombre: 'Material', icono: 'libro', descripcion: 'Falta un video o una guía, o uno está desactualizado.',
    respuesta: 2 * H_DIA, cierre: null, textoCierre: 'Según Marketing', cliente: 'no', plataforma: true,
    campos: [['para', 'Para quién', 'opcion', ['Mandante', 'Contratista', 'Supervisor', 'Equipo interno']], ['codigo', 'Código del video, si ya existe', 'texto', 'Ej.: GDE-R1']],
    pasos: ['Revisar qué falta', 'Pedir a Marketing', 'Publicar la nueva versión', 'Avisar al equipo'] },
  { id: 'CAMBIO', nombre: 'Cambio o baja de cliente', icono: 'derivar', descripcion: 'Cambia el plan, se agrega una plataforma o el cliente se va.',
    respuesta: H_DIA, cierre: 5 * H_DIA, textoCierre: '5 días hábiles', cliente: 'lista', plataforma: false,
    campos: [['cambio', 'Qué cambia', 'opcion', ['Agrega plataforma', 'Cambia plan', 'Baja'], true], ['desde', 'Desde cuándo', 'fecha']],
    pasos: ['Confirmar el cambio con Comercial', 'Aplicarlo en la plataforma', 'Actualizar la ficha del cliente'] },
  { id: 'OTRO', nombre: 'Otro', icono: 'etiqueta', descripcion: 'Algo que no calza en los demás tipos.',
    respuesta: H_DIA, cierre: null, textoCierre: 'Lo fija la encargada', cliente: 'opcional', plataforma: false, campos: [], pasos: [] }
];
const ESTADOS = [
  ['RECIBIDO', 'Recibido'], ['ASIGNADO', 'Asignado'], ['EN_CURSO', 'En curso'], ['ESPERANDO', 'Esperando al cliente'],
  ['ESCALADO', 'Escalado'], ['POR_REVISAR', 'Por revisar'], ['RESUELTO', 'Resuelto'], ['CERRADO', 'Cerrado'], ['CANCELADO', 'Cancelado']
];
const ABIERTOS = ['RECIBIDO', 'ASIGNADO', 'EN_CURSO', 'ESPERANDO', 'ESCALADO', 'POR_REVISAR'];
const DETENIDOS = ['ESPERANDO', 'ESCALADO'];
const CANALES = [['WHATSAPP', 'WhatsApp'], ['CORREO', 'Correo'], ['LLAMADA', 'Llamada'], ['PERSONA', 'En persona']];
const DIAS_AUTOCIERRE = 3; // Resuelto pasa solo a Cerrado a los 3 días hábiles.

// --- Utilidades ----------------------------------------------------------------------------
function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1 || v === '1' || v === 'true'; }
function leer_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function correo_(v) { return String(v || '').trim().toLowerCase(); }
function texto_(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max || 300); }
function id_(p) { return p + '-' + crypto.randomBytes(6).toString('hex'); }
function invalido_(m) { return { _validationError: true, message: m }; }
function prohibido_(m) { return { _forbidden: true, message: m || 'Esto es del Departamento de Plataformas.' }; }
function vivo_(r) { return r.activo === undefined || r.activo === null || r.activo === '' || esVerdadero_(r.activo); }
function json_(v, def) {
  if (v && typeof v === 'object') return v;
  try { const p = JSON.parse(v || ''); return p && typeof p === 'object' ? p : def; } catch (err) { return def; }
}
function P_() { return require('./plataformas'); }
function misCorreos_(contexto) { return [...new Set([].concat(contexto.emails || [], contexto.email || []).map(correo_).filter(Boolean))]; }
let reloj_ = () => Date.now(); // las pruebas lo fijan
function ahoraMs_() { return reloj_(); }
function ahora_() { return new Date(ahoraMs_()).toISOString(); }

// --- Horario hábil (lun-vie 9:00-18:00, hora de Chile ≈ UTC-3) -----------------------------
const OFF = 3 * 3600e3, INI = 9, FIN = 18;
function local_(ms) { return new Date(ms - OFF); }
function aLocal_(d) { return d.getTime() + OFF; }
// Primer instante hábil desde ms (o ms mismo si ya es hábil).
function normalizar_(ms) {
  for (let i = 0; i < 10; i++) {
    const d = local_(ms);
    const dia = d.getUTCDay(), h = d.getUTCHours() + d.getUTCMinutes() / 60;
    if (dia === 0 || dia === 6 || h >= FIN) { d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(INI, 0, 0, 0); ms = aLocal_(d); continue; }
    if (h < INI) { d.setUTCHours(INI, 0, 0, 0); return aLocal_(d); }
    return ms;
  }
  return ms;
}
function finDelDia_(ms) { const d = local_(ms); d.setUTCHours(FIN, 0, 0, 0); return aLocal_(d); }
function sumarHabiles_(desdeMs, horas) {
  let resto = horas * 3600e3, t = normalizar_(desdeMs);
  for (let i = 0; i < 400 && resto > 0; i++) {
    const disp = finDelDia_(t) - t;
    if (resto <= disp) return t + resto;
    resto -= disp;
    t = normalizar_(finDelDia_(t));
  }
  return t;
}
function habilesEntre_(aMs, bMs) {
  if (!(bMs > aMs)) return 0;
  let t = normalizar_(aMs), total = 0;
  for (let i = 0; i < 400 && t < bMs; i++) {
    const fin = Math.min(finDelDia_(t), bMs);
    if (fin > t) total += fin - t;
    t = normalizar_(finDelDia_(t));
  }
  return total / 3600e3;
}

// --- Quién es quién --------------------------------------------------------------------------
function equipo_(db) {
  return leer_(db, 'PLAT_EQUIPO').filter((e) => esVerdadero_(e.activo))
    .map((e) => ({ usuario_email: correo_(e.usuario_email), nombre: e.nombre || e.usuario_email, rol: e.rol || 'APOYO' }));
}
// rol en el departamento: ENCARGADA (o quien administra), OPERATIVO, PRACTICANTE; GERENCIA solo mira; '' = el resto del personal.
function quien_(db, contexto) {
  const a = P_().acceso_(db, contexto);
  const mios = new Set(misCorreos_(contexto));
  const yo = equipo_(db).find((e) => mios.has(e.usuario_email));
  let rol = '';
  if (yo) rol = yo.rol === 'ENCARGADA' ? 'ENCARGADA' : yo.rol === 'PRACTICANTE' ? 'PRACTICANTE' : 'OPERATIVO';
  if (a.administra && rol !== 'PRACTICANTE') rol = 'ENCARGADA';
  if (!rol && a.ve) rol = 'GERENCIA';
  return { rol, mios, email: correo_(contexto.email), equipo: rol === 'ENCARGADA' || rol === 'OPERATIVO' || rol === 'PRACTICANTE', encarga: rol === 'ENCARGADA' };
}
// Lo que resuelve quien aún no está habilitado EN ESA PLATAFORMA queda por revisar (09-12,
// formación por plataforma: decide plataformasCursos.js; el equipo de antes sigue como estaba
// hasta que la encargada declare su nivel).
function requiereRevision_(db, email, plataforma) {
  return require('./plataformasCursos').requiereRevision_(db, email, plataforma);
}
// Da el visto bueno: la encargada, o una formadora de esa plataforma (decisión 7).
function puedeRevisar_(db, email, plataforma) {
  return require('./plataformasCursos').puedeRevisar_(db, email, plataforma);
}
function encargadas_(db) { return equipo_(db).filter((e) => e.rol === 'ENCARGADA').map((e) => e.usuario_email); }
function nombreDe_(db, email) {
  const e = equipo_(db).find((x) => x.usuario_email === correo_(email));
  if (e) return e.nombre;
  try {
    const p = leer_(db, 'SGC_PERSONAS').find((x) => correo_(x.email || x.correo || x.usuario_email) === correo_(email));
    if (p && (p.nombre || p.nombre_completo)) return p.nombre || p.nombre_completo;
  } catch (err) { /* sin directorio */ }
  return email ? String(email).split('@')[0] : '';
}

// --- Tipos con lo que cambió la encargada ----------------------------------------------------
function tipos_(db) {
  const cambios = new Map(leer_(db, 'PLAT_PEDIDO_TIPOS').map((t) => [t.tipo_id, t]));
  return TIPOS.map((t) => {
    const c = cambios.get(t.id) || {};
    const num = (v, def) => (v === '' || v === undefined || v === null ? def : (v === 'SIN' ? null : Number(v)));
    return {
      id: t.id, nombre: t.nombre, icono: t.icono, descripcion: t.descripcion,
      respuesta: num(c.horas_respuesta, t.respuesta), cierre: num(c.horas_cierre, t.cierre), textoCierre: t.textoCierre,
      responsable_email: correo_(c.responsable_email), activo: c.activo === undefined || c.activo === '' ? true : esVerdadero_(c.activo),
      cliente: t.cliente, plataforma: t.plataforma,
      campos: t.campos.map(([clave, etiqueta, tipo, extra, obligatorio]) => ({ clave, etiqueta, tipo,
        opciones: Array.isArray(extra) ? extra : undefined, ayuda: Array.isArray(extra) ? '' : (extra || ''), obligatorio: !!obligatorio })),
      pasos: t.pasos.slice()
    };
  });
}
function tipo_(db, id) { return tipos_(db).find((t) => t.id === id) || null; }

// --- Plazo y semáforo ----------------------------------------------------------------------
function plazo_(p, ahoraMs) {
  if (p.estado === 'CERRADO' || p.estado === 'CANCELADO') return { tono: 'fin', texto: p.estado === 'CERRADO' ? 'Cerrado' : 'Cancelado' };
  if (p.estado === 'RESUELTO') return { tono: 'ok', texto: 'Resuelto' };
  if (DETENIDOS.indexOf(p.estado) !== -1) return { tono: 'gris', texto: p.estado === 'ESCALADO' ? 'Plazo detenido · escalado' : 'Plazo detenido' };
  const respondido = !!p.primera_respuesta_en;
  const vence = respondido ? p.vence_cierre : p.vence_respuesta;
  if (!vence) return { tono: 'gris', texto: 'Sin plazo de cierre' };
  const v = Date.parse(vence), inicio = Date.parse(p.reloj_desde || p.creado_en);
  const total = habilesEntre_(inicio, v) || 1, quedan = habilesEntre_(ahoraMs, v);
  const pct = Math.max(0, Math.min(100, Math.round(100 * (1 - quedan / total))));
  const que = respondido ? 'Cierre' : 'Responder';
  if (ahoraMs > v) {
    const atraso = habilesEntre_(v, ahoraMs);
    return { tono: 'er', texto: 'Vencido hace ' + (atraso < 1 ? Math.max(1, Math.round(atraso * 60)) + ' min' : atraso < H_DIA ? Math.round(atraso) + ' h' : Math.round(atraso / H_DIA) + ' d'), pct: 100, vencido: true };
  }
  const hoy = local_(ahoraMs).toISOString().slice(0, 10) === local_(v).toISOString().slice(0, 10);
  const hora = local_(v).toISOString().slice(11, 16);
  const texto = hoy ? (respondido ? 'Vence hoy ' + hora : 'Responder hoy antes de las ' + hora)
    : quedan < H_DIA ? que + ' en ' + Math.max(1, Math.round(quedan)) + ' h' : (respondido ? 'Quedan ' : 'Responder en ') + Math.round(quedan / H_DIA) + (Math.round(quedan / H_DIA) === 1 ? ' día' : ' días');
  return { tono: hoy || pct >= 75 ? 'am' : 'ok', texto, pct, hoy };
}

// --- Lectura ---------------------------------------------------------------------------------
function pedidos_(db) { return leer_(db, 'PLAT_PEDIDOS').filter(vivo_); }
function historia_(db) {
  const m = new Map();
  leer_(db, 'PLAT_PEDIDOS_HIST').forEach((h) => { if (!m.has(h.pedido_id)) m.set(h.pedido_id, []); m.get(h.pedido_id).push(h); });
  m.forEach((l) => l.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))));
  return m;
}
function hist_(db, pedidoId, accion, textoLibre, contexto) {
  agregarFila_(db, 'PLAT_PEDIDOS_HIST', { hist_id: id_('PPH'), pedido_id: pedidoId, fecha: ahora_(), usuario_email: correo_(contexto && contexto.email), accion, texto: texto_(textoLibre, 2000) });
}
// Resuelto hace más de 3 días hábiles → Cerrado (no hace falta un programador de tareas).
function autocerrar_(db) {
  const ahora = ahoraMs_();
  pedidos_(db).filter((p) => p.estado === 'RESUELTO' && p.resuelto_en && habilesEntre_(Date.parse(p.resuelto_en), ahora) >= DIAS_AUTOCIERRE * H_DIA).forEach((p) => {
    actualizarFilaPorId_(db, 'PLAT_PEDIDOS', 'pedido_id', p.pedido_id, { estado: 'CERRADO', cerrado_en: ahora_(), actualizado_en: ahora_() });
    hist_(db, p.pedido_id, 'CERRADO', 'Se cerró solo: pasaron 3 días hábiles sin respuesta de quien lo pidió.', { email: '' });
  });
}
function publico_(db, p, tipos, hist, ahoraMs, nombres) {
  const t = tipos.find((x) => x.id === p.tipo) || {};
  const pasos = json_(p.pasos, []);
  return {
    pedido_id: p.pedido_id, numero: p.numero, tipo: p.tipo, tipo_nombre: t.nombre || p.tipo, titulo: p.titulo || '', detalle: p.detalle || '',
    campos: json_(p.campos, {}), cliente_id: p.cliente_id || '', cliente: p.cliente_nombre || '', plataforma: p.plataforma || '',
    solicitante_email: p.solicitante_email || '', solicitante: nombres(p.solicitante_email), por_cliente: esVerdadero_(p.por_cliente),
    canal: p.canal || '', contacto: p.contacto || '', registrado_por: p.registrado_por || '', registrado_por_nombre: p.registrado_por ? nombres(p.registrado_por) : '',
    responsable_email: p.responsable_email || '', responsable: p.responsable_email ? nombres(p.responsable_email) : '',
    estado: p.estado, solicitud_ref: p.solicitud_ref || '', pregunta: p.pregunta || '', enlace: p.enlace || '',
    pasos: pasos.map((x) => ({ texto: x.texto || x.t || '', hecho: !!(x.hecho || x.ok) })),
    plazo: plazo_(p, ahoraMs), vence_respuesta: p.vence_respuesta || '', vence_cierre: p.vence_cierre || '',
    primera_respuesta_en: p.primera_respuesta_en || '', resuelto_en: p.resuelto_en || '', cerrado_en: p.cerrado_en || '', motivo: p.motivo || '',
    resuelto_por: p.resuelto_por || '', revisado: esVerdadero_(p.revisado),
    creado_en: p.creado_en, actualizado_en: p.actualizado_en || p.creado_en,
    historia: (hist.get(p.pedido_id) || []).map((h) => ({ fecha: h.fecha, quien: h.usuario_email ? nombres(h.usuario_email) : 'SIGSO', accion: h.accion, texto: h.texto || '' }))
  };
}

function getPedidos(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión para ver los pedidos.');
  autocerrar_(db);
  const q = quien_(db, contexto);
  const tipos = tipos_(db);
  const hist = historia_(db);
  const cache = new Map();
  const nombres = (e) => { const k = correo_(e); if (!cache.has(k)) cache.set(k, nombreDe_(db, k)); return cache.get(k); };
  const ahora = ahoraMs_();
  const todos = pedidos_(db);
  const hace30 = ahora - 30 * 864e5;
  // La bandeja: el equipo (no practicante), la encargada y gerencia ven todo lo abierto y lo cerrado del último mes.
  // El practicante ve lo que tiene asignado o registró. El resto del personal no tiene bandeja.
  let bandeja = [];
  if (q.rol === 'ENCARGADA' || q.rol === 'OPERATIVO' || q.rol === 'GERENCIA') {
    bandeja = todos.filter((p) => ABIERTOS.indexOf(p.estado) !== -1 || p.estado === 'RESUELTO' || Date.parse(p.actualizado_en || p.creado_en) >= hace30);
  } else if (q.rol === 'PRACTICANTE') {
    bandeja = todos.filter((p) => q.mios.has(correo_(p.responsable_email)) || q.mios.has(correo_(p.registrado_por)));
  }
  const mios = todos.filter((p) => q.mios.has(correo_(p.solicitante_email)) && !esVerdadero_(p.por_cliente));
  // Qué puede hacer quien mira, por plataforma (habilitada = toma sin asignar; formadora = revisa).
  const porPlat = new Map();
  const permisos = (plat) => {
    const k = plat || '';
    if (!porPlat.has(k)) {
      porPlat.set(k, {
        tomar: q.equipo && (q.encarga || !requiereRevision_(db, q.email, k)),
        revisar: q.encarga || (q.equipo && puedeRevisar_(db, q.email, k))
      });
    }
    return porPlat.get(k);
  };
  const pub = (p) => {
    const x = publico_(db, p, tipos, hist, ahora, nombres);
    const pm = permisos(p.plataforma);
    x.puede_tomar = !!pm.tomar;
    x.puede_revisar = !!pm.revisar && p.estado === 'POR_REVISAR' && (q.encarga || !q.mios.has(correo_(p.resuelto_por)));
    return x;
  };
  const orden = (a, b) => {
    const pa = a.plazo, pb = b.plazo;
    const rango = (x, e) => (ABIERTOS.indexOf(e) === -1 ? 3 : x.vencido ? 0 : DETENIDOS.indexOf(e) !== -1 ? 2 : 1);
    const ra = rango(pa, a.estado), rb = rango(pb, b.estado);
    if (ra !== rb) return ra - rb;
    const va = a.primera_respuesta_en ? a.vence_cierre : a.vence_respuesta, vb = b.primera_respuesta_en ? b.vence_cierre : b.vence_respuesta;
    return String(va || '9999').localeCompare(String(vb || '9999')) || String(b.creado_en).localeCompare(String(a.creado_en));
  };
  // La semana (para Mi día de la encargada).
  const lunes = (() => { const d = local_(ahora); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); d.setUTCHours(0, 0, 0, 0); return aLocal_(d); })();
  const deSemana = todos.filter((p) => Date.parse(p.creado_en) >= lunes);
  const conPrimera = todos.filter((p) => p.primera_respuesta_en && Date.parse(p.primera_respuesta_en) >= lunes);
  const aTiempo = conPrimera.filter((p) => !p.vence_respuesta || Date.parse(p.primera_respuesta_en) <= Date.parse(p.vence_respuesta)).length;
  const cuenta = (lista, f) => { const o = {}; lista.forEach((p) => { const k = f(p); o[k] = (o[k] || 0) + 1; }); return o; };
  let clientes = [];
  try { clientes = P_().clientesPublicos_(db).map((c) => ({ cliente_id: c.cliente_id, nombre: c.nombre })); } catch (err) { clientes = []; }
  return {
    acceso: { rol: q.rol, equipo: q.equipo, encarga: q.encarga, bandeja: !!q.rol, edita: q.equipo, email: q.email, correos: [...q.mios] },
    tipos, estados: ESTADOS.map(([id, nombre]) => ({ id, nombre, abierto: ABIERTOS.indexOf(id) !== -1 })),
    canales: CANALES.map(([id, nombre]) => ({ id, nombre })),
    plataformas: P_().PLATAFORMAS_LISTA.map(([id, nombre]) => ({ id, nombre })),
    equipo: q.rol ? equipo_(db) : [], clientes, // todo el personal elige el cliente al pedir
    bandeja: bandeja.map(pub).sort(orden), mios: mios.map(pub).sort(orden),
    semana: q.rol ? { recibidos: deSemana.length, por_tipo: cuenta(deSemana, (p) => p.tipo),
      origen: cuenta(deSemana, (p) => (esVerdadero_(p.por_cliente) ? (p.canal || 'OTRO') : 'SIGSO')),
      respondidos: conPrimera.length, a_tiempo: aTiempo } : null,
    hoy: ahora_()
  };
}

// --- Crear --------------------------------------------------------------------------------
function siguienteNumero_(db) {
  const max = leer_(db, 'PLAT_PEDIDOS').reduce((m, p) => Math.max(m, Number(String(p.numero || '').replace(/\D/g, '')) || 0), 0);
  return 'PL-' + String(max + 1).padStart(4, '0');
}
function avisar_(db, destinatarios, titulo, mensaje, contexto) {
  const yo = correo_(contexto && contexto.email);
  const items = [...new Set(destinatarios.map(correo_).filter((e) => e && e !== yo))]
    .map((d) => ({ destinatario: d, tipo: 'PLAT_PEDIDO', titulo, mensaje, modulo_id: 'biblioteca', texto_accion: 'Ver pedido', vidaHoras: 24 * 7 }));
  if (!items.length) return;
  try { require('./notificacionesApp').encolarLote(db, items); } catch (err) { /* el aviso nunca rompe el pedido */ }
}

function crearPedido(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión para pedir algo al departamento.');
  data = data || {};
  const q = quien_(db, contexto);
  const t = tipo_(db, data.tipo);
  if (!t || !t.activo) return invalido_('Elige qué necesitas del departamento.');
  const titulo = texto_(data.titulo, 160);
  if (!titulo) return invalido_('Escribe en pocas palabras qué necesitas.');
  const porCliente = esVerdadero_(data.por_cliente);
  if (porCliente && !q.equipo) return prohibido_('Solo el Departamento de Plataformas registra pedidos que llegan de un cliente.');
  const canal = porCliente ? (CANALES.some((c) => c[0] === data.canal) ? data.canal : '') : '';
  if (porCliente && !canal) return invalido_('Indica por dónde llegó: WhatsApp, correo, llamada o en persona.');
  const contacto = texto_(data.contacto, 200);
  if (porCliente && !contacto) return invalido_('Indica quién del cliente lo pidió (nombre y teléfono).');
  // Cliente: de la lista de Clientes y plataformas, o escrito (cliente nuevo o posible cliente).
  let clienteId = texto_(data.cliente_id, 40), clienteNombre = texto_(data.cliente_nombre, 200);
  if (clienteId) {
    const c = P_().clientesPublicos_(db).find((x) => x.cliente_id === clienteId);
    if (!c) return invalido_('Ese cliente ya no está en la lista: elígelo de nuevo.');
    clienteNombre = c.nombre;
  }
  if ((t.cliente === 'lista' || t.cliente === 'nuevo') && !clienteNombre) return invalido_(t.cliente === 'nuevo' ? 'Escribe el nombre del cliente.' : 'Elige el cliente.');
  if (t.cliente === 'no') { clienteId = ''; clienteNombre = clienteNombre || ''; }
  const plataforma = P_().PLATAFORMAS_LISTA.some((x) => x[0] === data.plataforma) ? data.plataforma : '';
  if (t.plataforma && !plataforma) return invalido_('Indica de qué plataforma se trata.');
  // Campos del tipo.
  const entrada = json_(data.campos, {});
  const campos = {};
  for (const c of t.campos) {
    let v = entrada[c.clave];
    if (c.tipo === 'multi') v = (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => texto_(x, 60)).filter((x) => c.opciones.indexOf(x) !== -1);
    else if (c.tipo === 'opcion') v = c.opciones.indexOf(v) !== -1 ? v : '';
    else if (c.tipo === 'fecha') v = /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : '';
    else if (c.tipo === 'numero') v = String(v || '').trim() === '' ? '' : (Number(v) >= 0 && Number(v) < 100000 ? String(Math.round(Number(v))) : null);
    else v = texto_(v, c.tipo === 'area' ? 2000 : 200);
    if (v === null) return invalido_(c.etiqueta + ': escribe un número.');
    if (c.obligatorio && (!v || (Array.isArray(v) && !v.length))) return invalido_('Falta: ' + c.etiqueta.toLowerCase() + '.');
    if (v && (!Array.isArray(v) || v.length)) campos[c.clave] = v;
  }
  const ahora = ahoraMs_();
  const venceResp = t.respuesta ? new Date(sumarHabiles_(ahora, t.respuesta)).toISOString() : '';
  let venceCierre = t.cierre ? new Date(sumarHabiles_(ahora, t.cierre)).toISOString() : '';
  if (t.id === 'DEMO' && campos.fecha_demo) venceCierre = new Date(Date.parse(campos.fecha_demo + 'T09:00:00Z') + OFF).toISOString();
  const responsable = t.responsable_email && equipo_(db).some((e) => e.usuario_email === t.responsable_email) ? t.responsable_email : '';
  const id = id_('PED');
  const numero = siguienteNumero_(db);
  const fila = {
    pedido_id: id, numero, tipo: t.id, titulo, detalle: texto_(data.detalle, 4000), campos: JSON.stringify(campos),
    cliente_id: clienteId, cliente_nombre: clienteNombre, plataforma, enlace: texto_(data.enlace, 500),
    solicitante_email: porCliente ? '' : q.email, por_cliente: porCliente, canal, contacto: porCliente ? contacto : '',
    registrado_por: porCliente ? q.email : '', responsable_email: responsable, estado: responsable ? 'ASIGNADO' : 'RECIBIDO',
    pasos: JSON.stringify(t.pasos.map((x) => ({ texto: x, hecho: false }))), vence_respuesta: venceResp, vence_cierre: venceCierre, reloj_desde: ahora_(),
    primera_respuesta_en: '', resuelto_en: '', resuelto_por: '', revisado: false, cerrado_en: '', detenido_desde: '', solicitud_ref: '', pregunta: '', motivo: '',
    creado_en: ahora_(), actualizado_en: ahora_(), actualizado_por: q.email, activo: true
  };
  agregarFila_(db, 'PLAT_PEDIDOS', fila);
  hist_(db, id, 'CREADO', porCliente ? 'Registrado desde ' + (CANALES.find((c) => c[0] === canal) || [0, canal])[1] + ' (' + contacto + ').' : 'Pedido creado.', contexto);
  if (responsable) {
    hist_(db, id, 'ASIGNADO', 'Se asignó a ' + nombreDe_(db, responsable) + ' (lo recibe ese tipo).', { email: '' });
    avisar_(db, [responsable], 'Pedido nuevo para ti: ' + numero, t.nombre + ' · ' + titulo, contexto);
  } else {
    avisar_(db, encargadas_(db), 'Pedido sin asignar: ' + numero, t.nombre + ' · ' + titulo, contexto);
  }
  return { ok: true, pedido_id: id, numero, estado: fila.estado, responsable: responsable ? nombreDe_(db, responsable) : '',
    vence_respuesta: venceResp, vence_cierre: venceCierre };
}

// --- Acciones sobre un pedido ------------------------------------------------------------------
// Cada acción dice quién puede hacerla y desde qué estados.
function accionPedido(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_('Inicia sesión.');
  data = data || {};
  const q = quien_(db, contexto);
  const p = pedidos_(db).find((x) => x.pedido_id === data.pedido_id);
  if (!p) return invalido_('Ese pedido ya no existe.');
  const accion = String(data.accion || '');
  const yo = q.email;
  const esResp = q.mios.has(correo_(p.responsable_email));
  const esSolicitante = (p.solicitante_email && q.mios.has(correo_(p.solicitante_email))) || (esVerdadero_(p.por_cliente) && q.mios.has(correo_(p.registrado_por)));
  const abierto = ABIERTOS.indexOf(p.estado) !== -1;
  const trabaja = esResp || q.encarga; // quien puede avanzar el pedido
  const t = tipo_(db, p.tipo) || { nombre: p.tipo };
  const cambios = { actualizado_en: ahora_(), actualizado_por: yo };
  const ahora = ahoraMs_();
  const quienPidio = () => (esVerdadero_(p.por_cliente) ? [p.registrado_por] : [p.solicitante_email]);
  const primera = () => { if (!p.primera_respuesta_en) cambios.primera_respuesta_en = ahora_(); };
  // Volver a correr el reloj: el plazo se corre lo que estuvo detenido.
  const reanudar = () => {
    if (p.detenido_desde) {
      const h = habilesEntre_(Date.parse(p.detenido_desde), ahora);
      if (p.vence_respuesta && !p.primera_respuesta_en) cambios.vence_respuesta = new Date(sumarHabiles_(Date.parse(p.vence_respuesta), h)).toISOString();
      if (p.vence_cierre) cambios.vence_cierre = new Date(sumarHabiles_(Date.parse(p.vence_cierre), h)).toISOString();
    }
    cambios.detenido_desde = '';
  };
  const motivo = texto_(data.texto, 2000);
  let nota = '';
  switch (accion) {
    case 'tomar':
      if (!q.equipo) return prohibido_('Solo el equipo del departamento toma pedidos sin asignar.');
      if (!q.encarga && requiereRevision_(db, yo, p.plataforma)) return prohibido_('Para tomar pedidos sin asignar tienes que estar habilitada en esa plataforma. Pídele el pedido a la encargada.');
      if (p.responsable_email) return invalido_('Este pedido ya tiene responsable: ' + nombreDe_(db, p.responsable_email) + '.');
      if (!abierto) return invalido_('Este pedido ya no está abierto.');
      cambios.responsable_email = yo; cambios.estado = 'EN_CURSO'; primera();
      nota = 'Lo tomó.';
      break;
    case 'asignar': {
      if (!q.encarga) return prohibido_('Solo la encargada asigna pedidos.');
      if (!abierto) return invalido_('Este pedido ya no está abierto.');
      const a = correo_(data.responsable_email);
      if (!equipo_(db).some((e) => e.usuario_email === a)) return invalido_('Elige a alguien del equipo.');
      cambios.responsable_email = a;
      if (p.estado === 'RECIBIDO') cambios.estado = 'ASIGNADO';
      nota = 'Asignado a ' + nombreDe_(db, a) + '.';
      avisar_(db, [a], 'Te asignaron el pedido ' + p.numero, t.nombre + ' · ' + p.titulo, contexto);
      break;
    }
    case 'iniciar':
      if (!trabaja) return prohibido_('Solo quien tiene el pedido lo avanza.');
      if (['RECIBIDO', 'ASIGNADO'].indexOf(p.estado) === -1) return invalido_('Este pedido ya está en curso.');
      if (!p.responsable_email) cambios.responsable_email = yo;
      cambios.estado = 'EN_CURSO'; primera(); nota = 'Empezó a trabajarlo.';
      break;
    case 'paso': {
      if (!trabaja) return prohibido_('Solo quien tiene el pedido marca sus pasos.');
      if (!abierto) return invalido_('Este pedido ya no está abierto.');
      const pasos = json_(p.pasos, []);
      const i = Number(data.indice);
      if (!(i >= 0 && i < pasos.length)) return invalido_('Ese paso no existe.');
      pasos[i].hecho = !!data.hecho;
      cambios.pasos = JSON.stringify(pasos);
      if (p.estado === 'RECIBIDO' || p.estado === 'ASIGNADO') { cambios.estado = 'EN_CURSO'; if (!p.responsable_email) cambios.responsable_email = yo; }
      primera();
      nota = (pasos[i].hecho ? 'Hecho: ' : 'Desmarcó: ') + (pasos[i].texto || '');
      break;
    }
    case 'comentar':
      if (!motivo) return invalido_('Escribe el comentario.');
      if (!(q.equipo || esSolicitante || q.rol === 'GERENCIA')) return prohibido_('Este pedido no es tuyo.');
      if (q.equipo && esResp) primera();
      // Quien pidió responde una pregunta: el reloj vuelve a correr.
      if (esSolicitante && !q.equipo && p.estado === 'ESPERANDO') { cambios.estado = 'EN_CURSO'; reanudar(); avisar_(db, [p.responsable_email], 'Te respondieron el pedido ' + p.numero, motivo.slice(0, 140), contexto); }
      else if (!esResp && p.responsable_email) avisar_(db, [p.responsable_email], 'Comentario en el pedido ' + p.numero, motivo.slice(0, 140), contexto);
      if (esResp && !esSolicitante) avisar_(db, quienPidio(), 'Comentario en tu pedido ' + p.numero, motivo.slice(0, 140), contexto);
      nota = motivo;
      break;
    case 'responder':
      if (!esSolicitante) return prohibido_('Solo quien pidió responde la pregunta.');
      if (p.estado !== 'ESPERANDO') return invalido_('Este pedido no está esperando tu respuesta.');
      if (!motivo) return invalido_('Escribe tu respuesta.');
      cambios.estado = 'EN_CURSO'; cambios.pregunta = ''; reanudar();
      avisar_(db, [p.responsable_email], 'Te respondieron el pedido ' + p.numero, motivo.slice(0, 140), contexto);
      nota = motivo;
      break;
    case 'esperar':
      if (!trabaja) return prohibido_('Solo quien tiene el pedido lo deja esperando.');
      if (!abierto || DETENIDOS.indexOf(p.estado) !== -1) return invalido_('Este pedido no se puede dejar esperando ahora.');
      if (!motivo) return invalido_('Escribe qué le preguntas o qué esperas del cliente.');
      cambios.estado = 'ESPERANDO'; cambios.detenido_desde = ahora_(); cambios.pregunta = motivo; primera();
      if (!p.responsable_email) cambios.responsable_email = yo;
      if (!esVerdadero_(p.por_cliente)) avisar_(db, quienPidio(), 'Te preguntan algo sobre tu pedido ' + p.numero, motivo.slice(0, 140), contexto);
      nota = 'Esperando: ' + motivo;
      break;
    case 'escalar': {
      if (!trabaja) return prohibido_('Solo quien tiene el pedido lo escala.');
      if (!abierto || DETENIDOS.indexOf(p.estado) !== -1) return invalido_('Este pedido no se puede escalar ahora.');
      const ref = texto_(data.solicitud_ref, 40);
      if (!ref) return invalido_('Anota el n.º de la solicitud que creaste en Solicitudes de SIGSO.');
      cambios.estado = 'ESCALADO'; cambios.solicitud_ref = ref; cambios.detenido_desde = ahora_(); primera();
      if (!p.responsable_email) cambios.responsable_email = yo;
      nota = 'Escalado a Solicitudes de SIGSO: ' + ref + (motivo ? '. ' + motivo : '');
      break;
    }
    case 'reanudar':
      if (!trabaja) return prohibido_('Solo quien tiene el pedido lo retoma.');
      if (DETENIDOS.indexOf(p.estado) === -1) return invalido_('Este pedido no está detenido.');
      cambios.estado = 'EN_CURSO'; cambios.pregunta = ''; reanudar();
      nota = p.estado === 'ESCALADO' ? 'Volvió de Solicitudes de SIGSO.' + (motivo ? ' ' + motivo : '') : 'Retomado.' + (motivo ? ' ' + motivo : '');
      break;
    case 'resolver':
      if (!trabaja) return prohibido_('Solo quien tiene el pedido lo resuelve.');
      if (!abierto || p.estado === 'POR_REVISAR') return invalido_('Este pedido no se puede resolver ahora.');
      if (DETENIDOS.indexOf(p.estado) !== -1) reanudar();
      primera();
      if (!p.responsable_email) cambios.responsable_email = yo;
      cambios.resuelto_por = yo;
      if (requiereRevision_(db, yo, p.plataforma)) {
        cambios.estado = 'POR_REVISAR'; cambios.revisado = false;
        avisar_(db, encargadas_(db), 'Por revisar: ' + p.numero, nombreDe_(db, yo) + ' lo resolvió · ' + p.titulo, contexto);
        nota = 'Lo resolvió y queda por revisar.' + (motivo ? ' ' + motivo : '');
      } else {
        cambios.estado = 'RESUELTO'; cambios.resuelto_en = ahora_();
        avisar_(db, quienPidio(), 'Tu pedido ' + p.numero + ' está resuelto', 'Confírmalo en Mis pedidos o dinos si no quedó bien.' + (motivo ? ' ' + motivo.slice(0, 100) : ''), contexto);
        nota = 'Resuelto.' + (motivo ? ' ' + motivo : '');
      }
      break;
    case 'visto_bueno':
      if (!q.encarga && !(puedeRevisar_(db, yo, p.plataforma) && !q.mios.has(correo_(p.resuelto_por)))) return prohibido_('El visto bueno lo da la encargada o una formadora de esa plataforma.');
      if (p.estado !== 'POR_REVISAR') return invalido_('Este pedido no está por revisar.');
      cambios.estado = 'RESUELTO'; cambios.resuelto_en = ahora_(); cambios.revisado = true;
      avisar_(db, [p.resuelto_por || p.responsable_email], 'Visto bueno en ' + p.numero, p.titulo, contexto);
      avisar_(db, quienPidio(), 'Tu pedido ' + p.numero + ' está resuelto', 'Confírmalo en Mis pedidos o dinos si no quedó bien.', contexto);
      nota = 'Dio el visto bueno.' + (motivo ? ' ' + motivo : '');
      break;
    case 'corregir':
      if (!q.encarga && !(puedeRevisar_(db, yo, p.plataforma) && !q.mios.has(correo_(p.resuelto_por)))) return prohibido_('Las correcciones las pide la encargada o una formadora de esa plataforma.');
      if (p.estado !== 'POR_REVISAR') return invalido_('Este pedido no está por revisar.');
      if (!motivo) return invalido_('Escribe qué hay que corregir.');
      cambios.estado = 'EN_CURSO';
      avisar_(db, [p.resuelto_por || p.responsable_email], 'Corregir el pedido ' + p.numero, motivo.slice(0, 140), contexto);
      nota = 'Pidió corrección: ' + motivo;
      break;
    case 'confirmar':
      if (!(esSolicitante || q.encarga)) return prohibido_('Solo quien pidió confirma el cierre.');
      if (p.estado !== 'RESUELTO') return invalido_('Este pedido no está resuelto.');
      cambios.estado = 'CERRADO'; cambios.cerrado_en = ahora_();
      nota = 'Confirmó que quedó bien.' + (motivo ? ' ' + motivo : '');
      break;
    case 'reabrir':
      if (!(esSolicitante || q.encarga)) return prohibido_('Solo quien pidió puede decir que no quedó bien.');
      if (p.estado !== 'RESUELTO') return invalido_('Este pedido no está resuelto.');
      if (!motivo) return invalido_('Cuéntanos qué no quedó bien.');
      cambios.estado = 'EN_CURSO'; cambios.resuelto_en = '';
      avisar_(db, [p.responsable_email], 'El pedido ' + p.numero + ' no quedó bien', motivo.slice(0, 140), contexto);
      nota = 'No quedó bien: ' + motivo;
      break;
    case 'cancelar':
      if (!(q.encarga || (esSolicitante && p.estado === 'RECIBIDO'))) return prohibido_(esSolicitante ? 'Ya lo están trabajando: pídele a la encargada que lo cancele.' : 'Solo la encargada cancela o rechaza pedidos.');
      if (!abierto) return invalido_('Este pedido ya no está abierto.');
      if (!motivo) return invalido_('Escribe el motivo: queda en la historia del pedido.');
      cambios.estado = 'CANCELADO'; cambios.motivo = motivo; cambios.cerrado_en = ahora_();
      if (!esSolicitante) avisar_(db, quienPidio(), 'Tu pedido ' + p.numero + ' se canceló', motivo.slice(0, 140), contexto);
      nota = 'Cancelado: ' + motivo;
      break;
    default:
      return invalido_('No reconozco esa acción.');
  }
  actualizarFilaPorId_(db, 'PLAT_PEDIDOS', 'pedido_id', p.pedido_id, cambios);
  hist_(db, p.pedido_id, accion.toUpperCase(), nota, contexto);
  return { ok: true, estado: cambios.estado || p.estado };
}

// --- Configuración › Tipos y plazos (solo la encargada) --------------------------------------
function guardarTipo(db, data, contexto) {
  if (!contexto || !contexto.email) return prohibido_();
  const q = quien_(db, contexto);
  if (!q.encarga) return prohibido_('Solo la encargada cambia los tipos y plazos.');
  data = data || {};
  const t = TIPOS.find((x) => x.id === data.tipo_id);
  if (!t) return invalido_('Ese tipo no existe.');
  const horas = (v, nombre, obligatorio) => {
    if (v === null || v === 'SIN' || v === '') return obligatorio ? undefined : 'SIN';
    const n = Number(String(v).replace(',', '.'));
    return n > 0 && n <= 400 ? String(Math.round(n * 10) / 10) : undefined;
  };
  const resp = horas(data.horas_respuesta, 'respuesta', true);
  if (resp === undefined || resp === 'SIN') return invalido_('La primera respuesta necesita un plazo en horas hábiles (entre 1 y 400).');
  // Sin dato de cierre = se mantiene el del tipo.
  const cierre = data.horas_cierre === undefined ? (t.cierre === null ? 'SIN' : String(t.cierre)) : horas(data.horas_cierre, 'cierre', false);
  if (cierre === undefined) return invalido_('El cierre va en horas hábiles (entre 1 y 400) o sin plazo.');
  if (cierre !== 'SIN' && Number(cierre) < Number(resp)) return invalido_('El cierre no puede ser antes que la primera respuesta.');
  const r = correo_(data.responsable_email);
  if (r && !equipo_(db).some((e) => e.usuario_email === r)) return invalido_('Quien recibe el tipo debe ser del equipo.');
  const fila = { tipo_id: t.id, horas_respuesta: resp, horas_cierre: cierre, responsable_email: r, activo: data.activo === undefined ? true : esVerdadero_(data.activo), actualizado_en: ahora_(), actualizado_por: q.email };
  const previo = leer_(db, 'PLAT_PEDIDO_TIPOS').find((x) => x.tipo_id === t.id);
  if (previo) actualizarFilaPorId_(db, 'PLAT_PEDIDO_TIPOS', 'tipo_id', t.id, fila);
  else agregarFila_(db, 'PLAT_PEDIDO_TIPOS', fila);
  return { ok: true, tipos: tipos_(db) };
}

// Para el riel y la barra: lo que espera al departamento (sin asignar y vencidos).
function contadores_(db, contexto) {
  try {
    const q = quien_(db, contexto);
    if (!q.equipo) return null;
    const ahora = ahoraMs_();
    const abiertos = pedidos_(db).filter((p) => ABIERTOS.indexOf(p.estado) !== -1);
    return {
      sin_asignar: abiertos.filter((p) => !p.responsable_email).length,
      vencidos: abiertos.filter((p) => plazo_(p, ahora).vencido).length,
      por_revisar: q.encarga ? abiertos.filter((p) => p.estado === 'POR_REVISAR').length : 0
    };
  } catch (err) { return null; }
}

// Para «Hoy» (plantilla 3.0, 2026-12-09): los pedidos abiertos repartidos en cuatro grupos que
// suman el total (atrasados + vencen hoy + en plazo + plazo detenido), la carga por persona y los
// más urgentes. Solo el equipo y gerencia; el resto del personal no ve la bandeja del departamento.
function resumenHoy_(db, contexto, limite) {
  try {
    const q = quien_(db, contexto);
    if (!q.equipo && q.rol !== 'GERENCIA') return null;
    autocerrar_(db);
    const ahora = ahoraMs_();
    const cache = new Map();
    const nombres = (e) => { const k = correo_(e); if (!cache.has(k)) cache.set(k, nombreDe_(db, k)); return cache.get(k); };
    const grupo = (pl) => pl.vencido ? 'atrasados' : pl.tono === 'gris' ? 'detenidos' : pl.hoy ? 'hoy' : 'en_plazo';
    const abiertos = pedidos_(db).filter((p) => ABIERTOS.indexOf(p.estado) !== -1).map((p) => ({ p, pl: plazo_(p, ahora) }));
    const cuenta = { total: abiertos.length, atrasados: 0, hoy: 0, en_plazo: 0, detenidos: 0, por_revisar: 0, sin_asignar: 0 };
    const porPersona = new Map();
    abiertos.forEach(({ p, pl }) => {
      const g = grupo(pl);
      cuenta[g]++;
      if (p.estado === 'POR_REVISAR') cuenta.por_revisar++;
      const k = correo_(p.responsable_email);
      if (!k) { cuenta.sin_asignar++; return; }
      const fila = porPersona.get(k) || { email: k, nombre: nombres(k), abiertos: 0, atrasados: 0, mia: q.mios.has(k) };
      fila.abiertos++;
      if (g === 'atrasados') fila.atrasados++;
      porPersona.set(k, fila);
    });
    const rango = { atrasados: 0, hoy: 1, en_plazo: 2, detenidos: 3 };
    const urgentes = abiertos
      .sort((a, b) => (rango[grupo(a.pl)] - rango[grupo(b.pl)]) || ((b.pl.pct || 0) - (a.pl.pct || 0)))
      .slice(0, limite || 6)
      .map(({ p, pl }) => ({
        pedido_id: p.pedido_id, numero: p.numero, titulo: p.titulo || '', cliente: p.cliente_nombre || '', plataforma: p.plataforma || '',
        estado: p.estado, responsable: p.responsable_email ? nombres(p.responsable_email) : '', mio: q.mios.has(correo_(p.responsable_email)),
        plazo: { tono: pl.tono, texto: pl.texto }, grupo: grupo(pl)
      }));
    return { ...cuenta, por_persona: [...porPersona.values()].sort((a, b) => (b.abiertos - a.abiertos) || a.nombre.localeCompare(b.nombre, 'es')), urgentes };
  } catch (err) { return null; }
}

module.exports = {
  getPedidos, crearPedido, accionPedido, guardarTipo, contadores_, resumenHoy_,
  TIPOS, ESTADOS, ABIERTOS,
  // Para pruebas.
  _sumarHabiles: sumarHabiles_, _habilesEntre: habilesEntre_, _plazo: plazo_, _fijarReloj: (f) => { reloj_ = f || (() => Date.now()); }
};
