'use strict';

/**
 * respaldoDocumental.js — módulo «Respaldo documental» (v17, 2026-12-18).
 * Propuesta: documentacion/SIGSO-v17-propuesta-modulo-respaldo-documental.md
 *
 * El equipo (Francisca, Lisseth; el ADM les activa el módulo) crea un PEDIDO de
 * documentos para un cliente del maestro (CAT_CLIENTES, solo vigentes) y un
 * período, eligiendo qué se pide. El cliente recibe un enlace SIN clave
 * (documentos.html#t=<token>): ve su empresa y lo pedido, sube archivos (cada
 * uno apenas lo elige), marca «este mes no tuve», comenta y envía. Todo queda
 * ordenado en SIGSO por cliente → período → tipo, con revisión del equipo
 * (aprobar / observar) que el cliente ve en el mismo enlace.
 *
 * Dos mundos en este archivo, separados a propósito:
 *  - EQUIPO (acciones con sesión): cada una re-verifica el acceso (puede_):
 *    módulo `respaldo_documental` de la cuenta, o Administrador / super admin.
 *    El router de SIGSO no exige `modulos` del lado del servidor, así que esta
 *    verificación es la que de verdad protege.
 *  - PÚBLICO (acciones sin sesión): lo único que identifica es el token del
 *    enlace. Un enlace solo ve SU pedido y lo que se subió en él; nunca otros
 *    períodos, ni el expediente, ni otros clientes. Con topes por IP y por enlace.
 *
 * El token se guarda tal cual (no su hash) por decisión práctica: el equipo
 * necesita volver a copiar o reenviar el enlace («no me llegó»), igual que las
 * invitaciones del Podcast; y la base ya guarda en claro las llaves de los
 * archivos. Si un enlace se filtra: «Nuevo enlace» lo reemplaza al instante.
 *
 * Archivos en R2: respaldo/<cliente_id>/<período>/<pedido_id>/<archivo_id>. El
 * TIPO se decide por la firma de los bytes, nunca por la extensión.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const { errorValidacion, errorForbidden } = require('./errores');
const Almacenamiento = require('./almacenamiento');

const MODULO = 'respaldo_documental';
const URL_API = (process.env.SIGSO_URL_PUBLICA || 'https://api.ctrly.cl').replace(/\/+$/, '');
const URL_SITIO = (process.env.SIGSO_URL_SITIO || 'https://sigso.ctrly.cl').replace(/\/+$/, '');
const REMITENTE = 'HomePymes — Asesoría integral a pymes <notificaciones@ctrly.cl>';

const MAX_ARCHIVO = 25 * 1024 * 1024;
const MAX_ARCHIVOS_PEDIDO = 300;
const MAX_BYTES_PEDIDO = 1024 * 1024 * 1024;
const VIGENCIA_DIAS = { def: 30, min: 3, max: 120 };

const ESTADOS = {
  ENVIADO: 'Enviado', ABIERTO: 'Abierto, sin subir', EN_CURSO: 'En curso', RECIBIDO: 'Recibido',
  OBSERVADO: 'Observado', CERRADO: 'Cerrado', ANULADO: 'Anulado', VENCIDO: 'Vencido'
};
const ESTADOS_ITEM = { PENDIENTE: 'Pendiente', SUBIDO: 'Subido', SIN_MOVIMIENTO: 'No tuvo', OBSERVADO: 'Observado', APROBADO: 'Aprobado' };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Catálogo inicial (sale del pedido del dueño por WhatsApp, 18-12). Se siembra una vez.
const TIPOS_BASE = [
  ['fac', 'Facturas de compra', 'PDF o XML del SII, o fotos de las facturas del mes.', ''],
  ['bol', 'Boletas', 'Fotos o PDF de las boletas de compras y gastos.', ''],
  ['ser', 'Servicios básicos', 'Luz, agua, gas, internet y teléfono.', '¿Se facturan?'],
  ['arr', 'Arriendos', 'Contrato o comprobantes de pago del arriendo.', '¿Se factura?'],
  ['ret', 'Retiros de socios', 'Transferencias o retiros hechos por los socios.', ''],
  ['act', 'Compra de activos fijos', 'Vehículos, maquinaria o equipos: factura y comprobante de pago.', ''],
  ['pat', 'Patente comercial', 'La patente municipal vigente.', ''],
  ['carr', 'Contratos de arriendo', 'El contrato firmado y sus anexos.', ''],
  ['con', 'Contratos vigentes', 'Contratos con clientes o proveedores.', ''],
  ['trab', 'Documentación de trabajadores', 'Contratos, anexos, finiquitos y licencias.', ''],
  ['liq', 'Liquidaciones', 'Liquidaciones de sueldo del mes.', ''],
  ['prev', 'Documentos de prevención', 'Reglamento interno, matrices, capacitaciones.', ''],
  ['otr', 'Otros documentos', 'Cualquier otro gasto o movimiento relevante de la empresa.', '']
];
// Plantillas: [tipo, obligatorio]. «Otros documentos» se agrega siempre al final.
const PLANTILLAS = [
  { id: 'mensual', nombre: 'Cierre mensual', tipos: [['fac', 1], ['bol', 1], ['ser', 1], ['arr', 1], ['ret', 0], ['act', 0]] },
  { id: 'ingreso', nombre: 'Ingreso de cliente', tipos: [['pat', 1], ['carr', 1], ['con', 0], ['trab', 0]] },
  { id: 'activos', nombre: 'Activos y otros', tipos: [['act', 1], ['liq', 0], ['prev', 0]] }
];
const TIPO_OTROS = 'RDT-otr';

// --- utilidades -----------------------------------------------------------------------------
function ahora_() { return new Date().toISOString(); }
function hoy_() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
function si_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function txt_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max || 200); }
function linea_(v, max) { return txt_(v, max).replace(/[\r\n\t]+/g, ' '); }
function leer_(db, t) { try { return leerFilas_(db, t, COLUMNAS[t]); } catch (e) { return []; } }
function fecha_(v) {
  const s = String(v || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : '';
}
function sumarDias_(dias) { return new Date(Date.now() + dias * 864e5).toISOString(); }
function correo_(v) { const s = linea_(v, 120).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : ''; }
function slug_(v) {
  return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'doc';
}
function nombreSeguro_(n) { return String(n || 'archivo').replace(/[\\/\u0000-\u001f"<>|:*?]/g, '_').trim().slice(0, 180) || 'archivo'; }
function nombres_(db) {
  const m = {};
  leer_(db, 'CUENTAS_PORTAL').forEach((c) => {
    let emails = [];
    try { emails = JSON.parse(c.emails || '[]'); } catch (e) { emails = String(c.emails || '').split(/[,;\s]+/); }
    (Array.isArray(emails) ? emails : []).forEach((e) => { if (e && c.nombre) m[String(e).trim().toLowerCase()] = String(c.nombre).trim(); });
  });
  return m;
}

// --- acceso ---------------------------------------------------------------------------------
function puede_(ctx) {
  if (!ctx || !ctx.email) return false;
  if (ctx.super_admin || ctx.rol === 'ADM') return true;
  return Array.isArray(ctx.modulos) && ctx.modulos.indexOf(MODULO) !== -1;
}
function sinAcceso_() { return errorForbidden('Respaldo documental es solo para quienes tienen el módulo activado.'); }

// --- topes (un solo proceso Node, igual que el Podcast) -----------------------------------
const golpes_ = new Map();
function topeSuperado_(llave, max, ventanaMs) {
  const ahora = Date.now();
  const lista = (golpes_.get(llave) || []).filter((t) => ahora - t < ventanaMs);
  if (lista.length >= max) { golpes_.set(llave, lista); return true; }
  lista.push(ahora);
  golpes_.set(llave, lista);
  if (golpes_.size > 20000) golpes_.clear();
  return false;
}
function limpiarTopes_() { golpes_.clear(); }

// --- catálogo -------------------------------------------------------------------------------
function asegurarTipos_(db) {
  const hay = new Set(leer_(db, 'RD_TIPOS').map((t) => t.tipo_id));
  TIPOS_BASE.forEach((t, i) => {
    if (hay.has('RDT-' + t[0])) return;
    agregarFila_(db, 'RD_TIPOS', { tipo_id: 'RDT-' + t[0], nombre: t[1], ayuda: t[2], pregunta: t[3], orden: i + 1, activo: true, creado_por: 'sistema', fecha_creacion: ahora_() });
  });
}
function tipos_(db) {
  asegurarTipos_(db);
  return leer_(db, 'RD_TIPOS').map((t) => ({ tipo_id: t.tipo_id, nombre: t.nombre, ayuda: t.ayuda || '', pregunta: t.pregunta || '', orden: Number(t.orden) || 99, activo: si_(t.activo) }))
    .sort((a, b) => a.orden - b.orden);
}

// --- clientes (maestro) ---------------------------------------------------------------------
function maestro_() { return require('./clientesMaestro'); }
function clientesVigentes_(db) {
  const M = maestro_();
  return leer_(db, 'CAT_CLIENTES').filter((c) => M.vigente_(c) && String(c.razon_social || '').trim()).map((c) => ({
    cliente_id: String(c.cliente_id), nombre: String(c.razon_social).trim(), rut: c.rut ? M.rutBonito_(c.rut) : '',
    correo: c.correo || '', telefono: c.telefono || '', contacto: c.contacto || ''
  })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// --- períodos -------------------------------------------------------------------------------
function periodoTxt_(periodo) {
  const m = /^(\d{4})-(\d{2})$/.exec(periodo || '');
  return m ? MESES[Number(m[2]) - 1] + ' ' + m[1] : String(periodo || '');
}
function periodoClave_(p) { return /^\d{4}-\d{2}$/.test(p.periodo) ? p.periodo : slug_(p.periodo_txt || p.periodo).toLowerCase(); }

// --- estado ---------------------------------------------------------------------------------
function vencido_(p) { return !!p.vence_en && Date.parse(p.vence_en) < Date.now(); }
function estadoEfectivo_(p) {
  if (p.estado === 'CERRADO' || p.estado === 'ANULADO') return p.estado;
  return vencido_(p) ? 'VENCIDO' : (p.estado || 'ENVIADO');
}
function abierto_(p) { const e = estadoEfectivo_(p); return e !== 'CERRADO' && e !== 'ANULADO' && e !== 'VENCIDO'; }

function archivosDe_(db, pedidoId) { return leer_(db, 'RD_ARCHIVOS').filter((a) => a.pedido_id === pedidoId && !si_(a.eliminado)); }
function itemsDe_(db, pedidoId) { return leer_(db, 'RD_ITEMS').filter((i) => i.pedido_id === pedidoId).sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0)); }
function pedidoPorId_(db, id) { return leer_(db, 'RD_PEDIDOS').find((p) => p.pedido_id === id) || null; }
function pedidoPorToken_(db, token) {
  const t = String(token || '');
  if (t.length < 20 || t.length > 64 || !/^[A-Za-z0-9_-]+$/.test(t)) return null;
  const p = leer_(db, 'RD_PEDIDOS').find((x) => x.token && x.token.length === t.length && crypto.timingSafeEqual(Buffer.from(x.token), Buffer.from(t)));
  return p || null;
}

/** Estado de un ítem desde sus archivos (y la observación del equipo). */
function estadoItem_(item, archivos) {
  const suyos = archivos.filter((a) => a.item_id === item.item_id);
  if (String(item.observacion || '').trim() || suyos.some((a) => a.revision === 'OBSERVADO')) return 'OBSERVADO';
  if (suyos.length) return suyos.every((a) => a.revision === 'APROBADO') ? 'APROBADO' : 'SUBIDO';
  if (si_(item.sin_movimiento)) return 'SIN_MOVIMIENTO';
  return 'PENDIENTE';
}
function recalcularItems_(db, pedidoId) {
  const archivos = archivosDe_(db, pedidoId);
  const items = itemsDe_(db, pedidoId);
  items.forEach((i) => { const e = estadoItem_(i, archivos); if (e !== i.estado) actualizarFilaPorId_(db, 'RD_ITEMS', 'item_id', i.item_id, { estado: e }); i.estado = e; });
  return { items, archivos };
}
function listo_(i) { return i.estado !== 'PENDIENTE' && i.estado !== 'OBSERVADO'; }
function avance_(items) { return { listos: items.filter(listo_).length, total: items.length, faltan_obligatorios: items.filter((i) => si_(i.obligatorio) && !listo_(i)).map((i) => i.nombre) }; }

function registrar_(db, pedidoId, actor, accion, detalle, meta) {
  try {
    agregarFila_(db, 'RD_REGISTRO', {
      registro_id: crypto.randomUUID(), timestamp: ahora_(), pedido_id: pedidoId, actor: String(actor || '').slice(0, 120), accion,
      detalle: String(detalle || '').slice(0, 500), ip: String((meta && meta.ip) || '').slice(0, 60), dispositivo: dispositivo_(meta)
    });
  } catch (e) { /* la bitácora nunca rompe la acción */ }
}
function dispositivo_(meta) {
  const ua = String((meta && meta.ua) || '');
  if (!ua) return '';
  if (/iphone|ipad|android|mobile/i.test(ua)) return 'celular';
  return 'computador';
}
function tocar_(db, p, cambios) {
  actualizarFilaPorId_(db, 'RD_PEDIDOS', 'pedido_id', p.pedido_id, Object.assign({ actualizado_en: ahora_() }, cambios));
  Object.assign(p, cambios);
}

// --- vistas ---------------------------------------------------------------------------------
function enlace_(token) { return URL_SITIO + '/documentos.html#t=' + token; }
function urlArchivo_(a) { return URL_API + '/v1/respaldo/archivo/' + a.archivo_id + '?k=' + a.llave; }

function resumenPedido_(p, items, archivos, miEmail) {
  const e = estadoEfectivo_(p);
  const av = avance_(items);
  return {
    pedido_id: p.pedido_id, folio: p.folio, cliente_id: p.cliente_id, cliente_nombre: p.cliente_nombre, cliente_rut: p.cliente_rut,
    periodo: p.periodo, periodo_txt: p.periodo_txt, estado: e, estado_txt: ESTADOS[e] || e, fuera_base: si_(p.cliente_fuera_base),
    listos: av.listos, total: av.total, faltan_obligatorios: av.faltan_obligatorios,
    por_revisar: archivos.filter((a) => !a.revision).length, archivos: archivos.length,
    fecha_limite: p.fecha_limite || '', vence_en: p.vence_en || '', ultima_actividad: p.ultima_actividad || p.fecha_creacion,
    primera_apertura: p.primera_apertura || '', enviado_en: p.enviado_en || '',
    creado_por: p.creado_por, creado_por_nombre: p.creado_por_nombre || p.creado_por, mio: String(p.creado_por || '').toLowerCase() === String(miEmail || '').toLowerCase(),
    fecha_creacion: p.fecha_creacion
  };
}

/** Datos del módulo: catálogo, plantillas, clientes vigentes, pedidos e indicadores. */
function datos(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const todosItems = leer_(db, 'RD_ITEMS');
  const todosArch = leer_(db, 'RD_ARCHIVOS').filter((a) => !si_(a.eliminado));
  const itemsPor = new Map(), archPor = new Map();
  todosItems.forEach((i) => { if (!itemsPor.has(i.pedido_id)) itemsPor.set(i.pedido_id, []); itemsPor.get(i.pedido_id).push(i); });
  todosArch.forEach((a) => { if (!archPor.has(a.pedido_id)) archPor.set(a.pedido_id, []); archPor.get(a.pedido_id).push(a); });
  const pedidos = leer_(db, 'RD_PEDIDOS')
    .map((p) => resumenPedido_(p, itemsPor.get(p.pedido_id) || [], archPor.get(p.pedido_id) || [], ctx.email))
    .sort((a, b) => String(b.ultima_actividad).localeCompare(String(a.ultima_actividad)));
  const vivos = pedidos.filter((p) => p.estado !== 'ANULADO');
  const mesActual = hoy_().slice(0, 7);
  return {
    tipos: tipos_(db).filter((t) => t.activo),
    plantillas: PLANTILLAS.map((pl) => ({ id: pl.id, nombre: pl.nombre, tipos: pl.tipos.map((t) => ({ tipo_id: 'RDT-' + t[0], obligatorio: !!t[1] })) })),
    clientes: clientesVigentes_(db),
    pedidos,
    indicadores: {
      por_revisar: vivos.filter((p) => p.por_revisar > 0 && p.estado !== 'CERRADO').length,
      esperando: vivos.filter((p) => ['ENVIADO', 'ABIERTO', 'EN_CURSO', 'OBSERVADO'].indexOf(p.estado) !== -1).length,
      vencidos: vivos.filter((p) => p.estado === 'VENCIDO').length,
      fuera_base: vivos.filter((p) => p.fuera_base).length,
      cerrados_mes: vivos.filter((p) => p.estado === 'CERRADO' && String(p.periodo) === mesAnterior_(mesActual)).length,
      total_mes: vivos.filter((p) => String(p.periodo) === mesAnterior_(mesActual)).length
    },
    mes_sugerido: mesAnterior_(mesActual), estados: ESTADOS
  };
}
function mesAnterior_(ym) {
  const [a, m] = ym.split('-').map(Number);
  return m === 1 ? (a - 1) + '-12' : a + '-' + String(m - 1).padStart(2, '0');
}

/** Detalle completo de un pedido para el equipo (con enlaces a los archivos). */
function pedido(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  const p = pedidoPorId_(db, data && data.pedido_id);
  if (!p) return errorValidacion('pedido_id', 'Ese pedido no existe.');
  return detalle_(db, p, ctx);
}
function detalle_(db, p, ctx) {
  const { items, archivos } = recalcularItems_(db, p.pedido_id);
  const nombres = nombres_(db);
  const registro = leer_(db, 'RD_REGISTRO').filter((r) => r.pedido_id === p.pedido_id)
    .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))).slice(0, 80)
    .map((r) => ({ timestamp: r.timestamp, actor: r.actor === 'CLIENTE' ? 'Cliente' : (nombres[String(r.actor).toLowerCase()] || r.actor), accion: r.accion, detalle: r.detalle, dispositivo: r.dispositivo }));
  return Object.assign(resumenPedido_(p, items, archivos, ctx.email), {
    mensaje: p.mensaje || '', cliente_correo: p.cliente_correo || '', cliente_telefono: p.cliente_telefono || '',
    remitente_nombre: p.remitente_nombre || '', remitente_contacto: p.remitente_contacto || '', comentario: p.comentario || '',
    envios: Number(p.envios) || 0, enlace: p.estado === 'ANULADO' ? '' : enlace_(p.token), abierto: abierto_(p),
    items: items.map((i) => ({
      item_id: i.item_id, tipo_id: i.tipo_id, nombre: i.nombre, ayuda: i.ayuda || '', pregunta: i.pregunta || '', obligatorio: si_(i.obligatorio),
      estado: i.estado, estado_txt: ESTADOS_ITEM[i.estado] || i.estado, sin_movimiento: si_(i.sin_movimiento), respuesta: i.respuesta || '',
      nota_cliente: i.nota_cliente || '', observacion: i.observacion || '',
      archivos: archivos.filter((a) => a.item_id === i.item_id).sort((a, b) => String(a.subido_en).localeCompare(String(b.subido_en))).map((a) => ({
        archivo_id: a.archivo_id, nombre_original: a.nombre_original, nombre_ordenado: a.nombre_ordenado, mime: a.mime, bytes: Number(a.bytes) || 0,
        subido_en: a.subido_en, dispositivo: a.dispositivo || '', revision: a.revision || '', observacion: a.observacion || '', url: urlArchivo_(a)
      }))
    })),
    registro
  });
}

// --- equipo: crear y gestionar ---------------------------------------------------------------
function siguienteFolio_(db) {
  const anio = hoy_().slice(0, 4);
  const n = leer_(db, 'RD_PEDIDOS').filter((p) => String(p.folio || '').indexOf('RD-' + anio + '-') === 0)
    .reduce((m, p) => Math.max(m, Number(String(p.folio).split('-')[2]) || 0), 0);
  return 'RD-' + anio + '-' + String(n + 1).padStart(4, '0');
}

/**
 * data: { cliente_id, periodo ('AAAA-MM') | periodo_txt (texto libre), items: [{tipo_id, obligatorio}],
 *         mensaje?, fecha_limite? ('AAAA-MM-DD'), vigencia_dias? }
 */
function crearPedido(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  let cli;
  const fueraBase = !!data.cliente_nuevo && !data.cliente_id;
  if (fueraBase) {
    const r = clienteFueraBase_(db, data.cliente_nuevo);
    if (r.error) return r.error;
    cli = r.cli;
  } else {
    cli = clientesVigentes_(db).find((c) => c.cliente_id === String(data.cliente_id || ''));
    if (!cli) return errorValidacion('cliente_id', 'Elige un cliente vigente de la base de SIGSO, o agrégalo como cliente fuera de la base.');
  }
  let periodo = String(data.periodo || '').trim();
  let periodoTxt;
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) periodoTxt = periodoTxt_(periodo);
  else {
    periodoTxt = linea_(data.periodo_txt || data.periodo, 60);
    if (!periodoTxt) return errorValidacion('periodo', 'Indica el período (mes y año, o un texto como «Renta AT2027»).');
    periodo = periodoTxt;
  }
  const catalogo = new Map(tipos_(db).filter((t) => t.activo).map((t) => [t.tipo_id, t]));
  const vistos = new Set();
  const elegidos = (Array.isArray(data.items) ? data.items : []).filter((x) => {
    const id = String(x && x.tipo_id || '');
    if (!catalogo.has(id) || vistos.has(id)) return false;
    vistos.add(id); return true;
  });
  if (!elegidos.length) return errorValidacion('items', 'Marca al menos un documento para pedir.');
  if (elegidos.length > 20) return errorValidacion('items', 'Hasta 20 documentos por pedido.');
  if (!vistos.has(TIPO_OTROS) && catalogo.has(TIPO_OTROS)) elegidos.push({ tipo_id: TIPO_OTROS, obligatorio: false });
  const abierto = leer_(db, 'RD_PEDIDOS').find((p) => String(p.periodo) === periodo && abierto_(p) && mismoCliente_(p, cli));
  if (abierto && !data.forzar) return errorValidacion('periodo', 'Ya hay un pedido abierto para ' + cli.nombre + ' · ' + periodoTxt + ' (' + abierto.folio + '). Ábrelo desde la bandeja.');
  let limite = '';
  if (data.fecha_limite) {
    limite = fecha_(data.fecha_limite);
    if (!limite) return errorValidacion('fecha_limite', 'La fecha límite no es válida.');
    if (limite < hoy_()) return errorValidacion('fecha_limite', 'La fecha límite ya pasó.');
  }
  const dias = Math.min(VIGENCIA_DIAS.max, Math.max(VIGENCIA_DIAS.min, Math.round(Number(data.vigencia_dias) || VIGENCIA_DIAS.def)));
  const nombres = nombres_(db);
  const p = {
    pedido_id: crypto.randomUUID(), folio: siguienteFolio_(db), cliente_id: cli.cliente_id, cliente_nombre: cli.nombre, cliente_rut: cli.rut,
    cliente_correo: cli.correo, cliente_telefono: cli.telefono, periodo, periodo_txt: periodoTxt, mensaje: txt_(data.mensaje, 1000),
    token: crypto.randomBytes(24).toString('base64url'), estado: 'ENVIADO', fecha_limite: limite, vence_en: sumarDias_(dias),
    creado_por: String(ctx.email).toLowerCase(), creado_por_nombre: nombres[String(ctx.email).toLowerCase()] || ctx.email,
    fecha_creacion: ahora_(), primera_apertura: '', ultima_actividad: ahora_(), enviado_en: '', envios: 0,
    remitente_nombre: '', remitente_contacto: '', comentario: '', cerrado_por: '', fecha_cierre: '', actualizado_en: ahora_(),
    cliente_fuera_base: fueraBase
  };
  // La carpeta de R2 se fija al crear: vincular después el cliente no mueve los archivos.
  p.carpeta_r2 = 'respaldo/' + slug_(p.cliente_id || 'fuera-de-la-base') + '/' + periodoClave_(p) + '/' + p.pedido_id;
  agregarFila_(db, 'RD_PEDIDOS', p);
  elegidos.forEach((x, i) => {
    const t = catalogo.get(String(x.tipo_id));
    agregarFila_(db, 'RD_ITEMS', {
      item_id: crypto.randomUUID(), pedido_id: p.pedido_id, tipo_id: t.tipo_id, nombre: t.nombre, ayuda: t.ayuda, pregunta: t.pregunta,
      obligatorio: !!x.obligatorio && t.tipo_id !== TIPO_OTROS, orden: i + 1, estado: 'PENDIENTE', sin_movimiento: false, respuesta: '',
      nota_cliente: '', observacion: '', revisado_por: '', fecha_revision: ''
    });
  });
  registrar_(db, p.pedido_id, ctx.email, 'CREADO', p.folio + ' · ' + cli.nombre + (fueraBase ? ' (fuera de la base)' : '') + ' · ' + periodoTxt + ' · ' + elegidos.length + ' documentos');
  return { pedido: detalle_(db, p, ctx), enlace: enlace_(p.token) };
}

// --- clientes fuera de la base ----------------------------------------------------------------
// Para pedir documentos a quien aún no está en el maestro (p. ej. un cliente nuevo). El pedido
// queda marcado «fuera de la base»; el equipo corrige el nombre y los datos, y lo vincula con el
// maestro cuando el cliente ya esté creado. Nunca se escribe en CAT_CLIENTES desde aquí.
function datosFueraBase_(db, d) {
  const M = maestro_();
  d = d || {};
  const nombre = linea_(d.nombre, 120);
  if (nombre.length < 2) return { error: errorValidacion('cliente_nombre', 'Escribe la razón social o el nombre del cliente.') };
  let rut = '';
  if (String(d.rut || '').trim()) {
    if (!M.rutValido_(d.rut)) return { error: errorValidacion('cliente_rut', 'El RUT no es válido. Revísalo o déjalo en blanco por ahora.') };
    rut = M.rutBonito_(d.rut);
    const enBase = clientesVigentes_(db).find((c) => M.rutNorm_(c.rut) === M.rutNorm_(rut));
    if (enBase) return { error: errorValidacion('cliente_rut', 'Ese RUT ya está en la base: ' + enBase.nombre + '. Elígelo de la lista (o usa «Vincular con la base»).') };
  }
  const correo = String(d.correo || '').trim();
  if (correo && !correo_(correo)) return { error: errorValidacion('cliente_correo', 'El correo no es válido.') };
  return { cli: { cliente_id: '', nombre, rut, correo: correo_(correo), telefono: linea_(d.telefono, 30), contacto: '' } };
}
function clienteFueraBase_(db, d) { return datosFueraBase_(db, d); }
function mismoCliente_(p, cli) {
  if (cli.cliente_id) return p.cliente_id === cli.cliente_id;
  if (p.cliente_id) return false;
  const M = maestro_();
  if (cli.rut && p.cliente_rut) return M.rutNorm_(cli.rut) === M.rutNorm_(p.cliente_rut);
  return M.nombreNorm_(cli.nombre) === M.nombreNorm_(p.cliente_nombre);
}

/**
 * Datos del cliente de un pedido.
 *  { pedido_id, cliente_id }                       vincula un pedido «fuera de la base» con un cliente del maestro.
 *  { pedido_id, nombre, rut, correo, telefono }    corrige los datos. En un pedido de un cliente de la base solo
 *                                                   cambian correo y teléfono de este pedido (nombre y RUT
 *                                                   mandan desde el maestro).
 */
function editarCliente(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const p = pedidoPorId_(db, data.pedido_id);
  if (!p) return errorValidacion('pedido_id', 'Ese pedido no existe.');
  const fuera = si_(p.cliente_fuera_base);
  let cambios, detalle;
  if (data.cliente_id) {
    if (!fuera) return errorValidacion('cliente_id', 'Este pedido ya es de un cliente de la base.');
    const cli = clientesVigentes_(db).find((c) => c.cliente_id === String(data.cliente_id));
    if (!cli) return errorValidacion('cliente_id', 'Elige un cliente vigente de la base de SIGSO.');
    const otro = leer_(db, 'RD_PEDIDOS').find((x) => x.pedido_id !== p.pedido_id && x.cliente_id === cli.cliente_id && String(x.periodo) === String(p.periodo) && abierto_(x));
    if (otro && abierto_(p)) return errorValidacion('cliente_id', cli.nombre + ' ya tiene un pedido abierto para ' + p.periodo_txt + ' (' + otro.folio + '). Cierra o anula uno de los dos.');
    cambios = {
      cliente_id: cli.cliente_id, cliente_nombre: cli.nombre, cliente_rut: cli.rut,
      cliente_correo: cli.correo || p.cliente_correo || '', cliente_telefono: cli.telefono || p.cliente_telefono || '', cliente_fuera_base: false,
      carpeta_r2: p.carpeta_r2 || ('respaldo/' + slug_(p.cliente_id) + '/' + periodoClave_(p) + '/' + p.pedido_id)
    };
    detalle = 'Vinculó con el cliente de la base ' + cli.nombre + (cli.rut ? ' (' + cli.rut + ')' : '') + '; antes: ' + p.cliente_nombre;
  } else {
    const correo = String(data.correo || '').trim();
    if (correo && !correo_(correo)) return errorValidacion('cliente_correo', 'El correo no es válido.');
    cambios = { cliente_correo: correo_(correo), cliente_telefono: linea_(data.telefono, 30) };
    if (fuera) {
      const r = datosFueraBase_(db, data);
      if (r.error) return r.error;
      cambios.cliente_nombre = r.cli.nombre; cambios.cliente_rut = r.cli.rut;
    }
    const antes = [p.cliente_nombre, p.cliente_rut, p.cliente_correo, p.cliente_telefono].filter(Boolean).join(' · ');
    const desp = [cambios.cliente_nombre || p.cliente_nombre, fuera ? cambios.cliente_rut : p.cliente_rut, cambios.cliente_correo, cambios.cliente_telefono].filter(Boolean).join(' · ');
    if (antes === desp) return detalle_(db, p, ctx);
    detalle = 'Corrigió los datos del cliente: ' + (antes || '—') + ' → ' + (desp || '—');
  }
  cambios.actualizado_en = ahora_();
  actualizarFilaPorId_(db, 'RD_PEDIDOS', 'pedido_id', p.pedido_id, cambios);
  registrar_(db, p.pedido_id, ctx.email, data.cliente_id ? 'VINCULO_CLIENTE' : 'EDITO_CLIENTE', detalle);
  return detalle_(db, pedidoPorId_(db, p.pedido_id), ctx);
}

function pedidoEditable_(db, data, ctx) {
  if (!puede_(ctx)) return { error: sinAcceso_() };
  const p = pedidoPorId_(db, data && data.pedido_id);
  if (!p) return { error: errorValidacion('pedido_id', 'Ese pedido no existe.') };
  if (p.estado === 'ANULADO') return { error: errorValidacion('pedido_id', 'El pedido está anulado.') };
  return { p };
}

/** Aprobar / observar / limpiar un archivo. data: { archivo_id, revision: 'APROBADO'|'OBSERVADO'|'', observacion? } */
function revisarArchivo(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const a = leer_(db, 'RD_ARCHIVOS').find((x) => x.archivo_id === data.archivo_id && !si_(x.eliminado));
  if (!a) return errorValidacion('archivo_id', 'Ese archivo no existe.');
  const r = pedidoEditable_(db, { pedido_id: a.pedido_id }, ctx);
  if (r.error) return r.error;
  const revision = ['APROBADO', 'OBSERVADO', ''].indexOf(data.revision) !== -1 ? data.revision : null;
  if (revision === null) return errorValidacion('revision', 'Revisión no válida.');
  const obs = linea_(data.observacion, 300);
  if (revision === 'OBSERVADO' && !obs) return errorValidacion('observacion', 'Escribe qué tiene que corregir el cliente.');
  actualizarFilaPorId_(db, 'RD_ARCHIVOS', 'archivo_id', a.archivo_id, { revision, observacion: revision === 'OBSERVADO' ? obs : '', revisado_por: String(ctx.email).toLowerCase() });
  if (revision === 'OBSERVADO' && r.p.estado !== 'CERRADO') tocar_(db, r.p, { estado: 'OBSERVADO' });
  registrar_(db, a.pedido_id, ctx.email, revision ? 'ARCHIVO_' + revision : 'ARCHIVO_SIN_REVISAR', a.nombre_original + (obs ? ' · ' + obs : ''));
  return detalle_(db, r.p, ctx);
}

/** Por ítem: APROBAR (todo lo subido), OBSERVAR (con texto: «falta la boleta del 12»), LIMPIAR. */
function revisarItem(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const i = leer_(db, 'RD_ITEMS').find((x) => x.item_id === data.item_id);
  if (!i) return errorValidacion('item_id', 'Ese documento no existe en el pedido.');
  const r = pedidoEditable_(db, { pedido_id: i.pedido_id }, ctx);
  if (r.error) return r.error;
  const accion = String(data.accion || '');
  const por = String(ctx.email).toLowerCase();
  if (accion === 'APROBAR') {
    archivosDe_(db, i.pedido_id).filter((a) => a.item_id === i.item_id && a.revision !== 'APROBADO')
      .forEach((a) => actualizarFilaPorId_(db, 'RD_ARCHIVOS', 'archivo_id', a.archivo_id, { revision: 'APROBADO', observacion: '', revisado_por: por }));
    actualizarFilaPorId_(db, 'RD_ITEMS', 'item_id', i.item_id, { observacion: '', revisado_por: por, fecha_revision: ahora_() });
  } else if (accion === 'OBSERVAR') {
    const obs = linea_(data.observacion, 300);
    if (!obs) return errorValidacion('observacion', 'Escribe qué falta o qué hay que corregir.');
    actualizarFilaPorId_(db, 'RD_ITEMS', 'item_id', i.item_id, { observacion: obs, revisado_por: por, fecha_revision: ahora_() });
    if (r.p.estado !== 'CERRADO') tocar_(db, r.p, { estado: 'OBSERVADO' });
  } else if (accion === 'LIMPIAR') {
    actualizarFilaPorId_(db, 'RD_ITEMS', 'item_id', i.item_id, { observacion: '', revisado_por: por, fecha_revision: ahora_() });
  } else return errorValidacion('accion', 'Acción no válida.');
  registrar_(db, i.pedido_id, ctx.email, 'ITEM_' + accion, i.nombre + (data.observacion ? ' · ' + linea_(data.observacion, 300) : ''));
  return detalle_(db, r.p, ctx);
}

/** Mueve un archivo a otro documento del mismo pedido (lo subió en la tarjeta equivocada). */
function moverArchivo(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const a = leer_(db, 'RD_ARCHIVOS').find((x) => x.archivo_id === data.archivo_id && !si_(x.eliminado));
  if (!a) return errorValidacion('archivo_id', 'Ese archivo no existe.');
  const destino = leer_(db, 'RD_ITEMS').find((x) => x.item_id === data.item_id && x.pedido_id === a.pedido_id);
  if (!destino) return errorValidacion('item_id', 'Elige un documento de este mismo pedido.');
  const r = pedidoEditable_(db, { pedido_id: a.pedido_id }, ctx);
  if (r.error) return r.error;
  const nuevoNombre = nombreOrdenado_(db, r.p, destino, a.nombre_original, a.mime);
  actualizarFilaPorId_(db, 'RD_ARCHIVOS', 'archivo_id', a.archivo_id, { item_id: destino.item_id, nombre_ordenado: nuevoNombre });
  registrar_(db, a.pedido_id, ctx.email, 'ARCHIVO_MOVIDO', a.nombre_original + ' → ' + destino.nombre);
  return detalle_(db, r.p, ctx);
}

/** CERRAR (todo listo) | REABRIR | ANULAR (con motivo) | EXTENDER (días) | NUEVO_ENLACE. */
function gestionarPedido(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const p = pedidoPorId_(db, data.pedido_id);
  if (!p) return errorValidacion('pedido_id', 'Ese pedido no existe.');
  const accion = String(data.accion || '');
  const por = String(ctx.email).toLowerCase();
  if (p.estado === 'ANULADO') return errorValidacion('accion', 'El pedido está anulado.');
  if (accion === 'CERRAR') {
    tocar_(db, p, { estado: 'CERRADO', cerrado_por: por, fecha_cierre: ahora_() });
  } else if (accion === 'REABRIR') {
    if (p.estado !== 'CERRADO' && !vencido_(p)) return errorValidacion('accion', 'El pedido ya está abierto.');
    const cambios = { estado: p.enviado_en ? 'RECIBIDO' : (p.primera_apertura ? 'ABIERTO' : 'ENVIADO'), cerrado_por: '', fecha_cierre: '' };
    if (vencido_(p)) cambios.vence_en = sumarDias_(VIGENCIA_DIAS.def);
    tocar_(db, p, cambios);
  } else if (accion === 'ANULAR') {
    const motivo = linea_(data.motivo, 200);
    if (!motivo) return errorValidacion('motivo', 'Indica por qué se anula.');
    tocar_(db, p, { estado: 'ANULADO', cerrado_por: por, fecha_cierre: ahora_() });
    registrar_(db, p.pedido_id, ctx.email, 'ANULADO', motivo);
    return detalle_(db, p, ctx);
  } else if (accion === 'EXTENDER') {
    const dias = Math.min(VIGENCIA_DIAS.max, Math.max(1, Math.round(Number(data.dias) || 15)));
    const base = Math.max(Date.now(), Date.parse(p.vence_en) || 0);
    tocar_(db, p, { vence_en: new Date(base + dias * 864e5).toISOString() });
    registrar_(db, p.pedido_id, ctx.email, 'EXTENDIDO', dias + ' días');
    return detalle_(db, p, ctx);
  } else if (accion === 'NUEVO_ENLACE') {
    tocar_(db, p, { token: crypto.randomBytes(24).toString('base64url') });
  } else return errorValidacion('accion', 'Acción no válida.');
  registrar_(db, p.pedido_id, ctx.email, accion, '');
  return detalle_(db, p, ctx);
}

/** Manda el enlace por correo al cliente (Resend), con la marca de HomePymes. */
async function enviarCorreo(db, data, ctx) {
  if (!puede_(ctx)) return sinAcceso_();
  data = data || {};
  const p = pedidoPorId_(db, data.pedido_id);
  if (!p) return errorValidacion('pedido_id', 'Ese pedido no existe.');
  if (!abierto_(p)) return errorValidacion('pedido_id', 'El pedido no está abierto: reábrelo o extiéndelo antes de enviarlo.');
  const para = correo_(data.correo || p.cliente_correo);
  if (!para) return errorValidacion('correo', 'El cliente no tiene un correo válido en la base. Escríbelo para este envío.');
  const items = itemsDe_(db, p.pedido_id);
  const html = correoHtml_(p, items);
  try {
    await require('./resend').enviarCorreoResend_({
      from: process.env.RESEND_FROM_HOMEPYMES || REMITENTE, to: [para], reply_to: p.creado_por || undefined,
      subject: 'Documentos de ' + p.periodo_txt + ' — ' + p.cliente_nombre, html
    });
  } catch (e) {
    return errorValidacion('correo', e && e.codigo === 'SIN_API_KEY' ? 'El correo no está configurado en el servidor.' : 'No se pudo enviar el correo. Intenta de nuevo o copia el enlace.');
  }
  registrar_(db, p.pedido_id, ctx.email, 'CORREO_ENVIADO', para);
  return { enviado: true, correo: para };
}
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function correoHtml_(p, items) {
  const lista = items.map((i) => '<li style="margin:4px 0">' + esc_(i.nombre) + (si_(i.obligatorio) ? '' : ' <span style="color:#6b7280">(opcional)</span>') + '</li>').join('');
  const limite = p.fecha_limite ? '<p style="margin:0 0 16px">Fecha límite: <b>' + esc_(fechaLarga_(p.fecha_limite)) + '</b></p>' : '';
  return '<div style="font-family:Arial,Helvetica,sans-serif;color:#1F2131;max-width:560px;margin:0 auto">' +
    '<div style="padding:20px 0;text-align:center"><img src="' + URL_SITIO + '/assets/homepymes/logo-homepymes.png" alt="HomePymes" height="72" style="height:72px"></div>' +
    '<div style="background:#1F2131;color:#fff;border-radius:14px;padding:22px">' +
    '<div style="color:#F2C27A;font-size:12px;font-weight:bold;letter-spacing:.05em">PEDIDO DE DOCUMENTOS · ' + esc_(p.periodo_txt).toUpperCase() + '</div>' +
    '<h1 style="font-size:22px;margin:8px 0">' + esc_(p.cliente_nombre) + '</h1>' +
    (p.mensaje ? '<p style="margin:0;color:#E3E4E9">' + esc_(p.mensaje) + '</p>' : '') + '</div>' +
    '<div style="padding:20px 4px">' + limite + '<p style="margin:0 0 8px">Te pedimos:</p><ul style="margin:0 0 20px;padding-left:20px">' + lista + '</ul>' +
    '<p style="text-align:center;margin:24px 0"><a href="' + esc_(enlace_(p.token)) + '" style="background:#DA8509;color:#1F2131;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">Subir mis documentos</a></p>' +
    '<p style="color:#6b7280;font-size:13px">No necesitas clave. Puedes subir fotos desde el celular o archivos desde el computador, y volver al mismo enlace si te falta algo.</p>' +
    '<p style="color:#6b7280;font-size:12px">' + esc_(p.creado_por_nombre || '') + ' · HomePymes, Asesoría integral a pymes</p></div></div>';
}
function fechaLarga_(f) {
  const d = fecha_(f);
  if (!d) return '';
  const [a, m, dd] = d.split('-').map(Number);
  return dd + ' de ' + MESES[m - 1].toLowerCase() + ' de ' + a;
}

// --- archivos: tipos por firma ---------------------------------------------------------------
const OFFICE = {
  docx: ['zip', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['zip', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  pptx: ['zip', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  doc: ['ole', 'application/msword'], xls: ['ole', 'application/vnd.ms-excel'], ppt: ['ole', 'application/vnd.ms-powerpoint']
};
const HEIC = ['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'];
function extension_(n) { const m = String(n || '').toLowerCase().match(/\.([a-z0-9]{1,5})$/); return m ? m[1] : ''; }
function empieza_(b, arr, desde) { return arr.every((x, i) => b[(desde || 0) + i] === x); }
/** { mime, ext } o null. Nunca por la extensión sola: la firma manda (la extensión solo afina dentro de su familia). */
function detectarTipo_(b, nombre) {
  if (!b || b.length < 4) return null;
  const ext = extension_(nombre);
  if (empieza_(b, [0xFF, 0xD8, 0xFF])) return { mime: 'image/jpeg', ext: 'jpg' };
  if (empieza_(b, [0x89, 0x50, 0x4E, 0x47])) return { mime: 'image/png', ext: 'png' };
  if (empieza_(b, [0x47, 0x49, 0x46, 0x38])) return { mime: 'image/gif', ext: 'gif' };
  if (b.length > 12 && empieza_(b, [0x52, 0x49, 0x46, 0x46]) && b.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (b.length > 12 && b.toString('ascii', 4, 8) === 'ftyp' && HEIC.indexOf(b.toString('ascii', 8, 12)) !== -1) return { mime: 'image/heic', ext: 'heic' };
  if (empieza_(b, [0x25, 0x50, 0x44, 0x46])) return { mime: 'application/pdf', ext: 'pdf' };
  if (empieza_(b, [0x50, 0x4B, 0x03, 0x04])) return OFFICE[ext] && OFFICE[ext][0] === 'zip' ? { mime: OFFICE[ext][1], ext } : null;
  if (empieza_(b, [0xD0, 0xCF, 0x11, 0xE0])) return OFFICE[ext] && OFFICE[ext][0] === 'ole' ? { mime: OFFICE[ext][1], ext } : null;
  const cabeza = b.subarray(0, Math.min(b.length, 8192));
  if (cabeza.indexOf(0) !== -1) return null; // binario desconocido
  const texto = cabeza.toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (ext === 'xml' && texto[0] === '<') return { mime: 'application/xml', ext: 'xml' };
  if (ext === 'csv') return { mime: 'text/csv', ext: 'csv' };
  if (ext === 'txt') return { mime: 'text/plain', ext: 'txt' };
  return null;
}
function nombreOrdenado_(db, p, item, original, mime) {
  const ext = extension_(original) || (mime === 'image/jpeg' ? 'jpg' : 'bin');
  const n = leer_(db, 'RD_ARCHIVOS').filter((a) => a.item_id === item.item_id).length + 1;
  return periodoClave_(p) + '_' + slug_(item.nombre) + '_' + String(n).padStart(3, '0') + '.' + ext;
}
function claveR2_(p, archivoId) {
  return (p.carpeta_r2 || ('respaldo/' + slug_(p.cliente_id) + '/' + periodoClave_(p) + '/' + p.pedido_id)) + '/' + archivoId;
}

// --- público: lo que hace el cliente con el enlace -------------------------------------------
function pedidoPublico_(db, data, meta, max) {
  const ip = String((meta && meta.ip) || 'sin-ip');
  if (topeSuperado_('ip:' + ip, max || 240, 10 * 60 * 1000)) return { error: errorValidacion('token', 'Demasiadas solicitudes seguidas. Espera unos minutos.') };
  const p = pedidoPorToken_(db, data && data.t);
  if (!p) return { error: errorValidacion('token', 'Este enlace no es válido. Pídele uno nuevo a HomePymes.') };
  if (p.estado === 'ANULADO') return { error: errorValidacion('token', 'Este pedido fue anulado. Si tienes dudas, escríbele a HomePymes.') };
  return { p };
}
function vistaPublica_(db, p) {
  const { items, archivos } = recalcularItems_(db, p.pedido_id);
  const e = estadoEfectivo_(p);
  const av = avance_(items);
  return {
    folio: p.folio, empresa: p.cliente_nombre, rut: p.cliente_rut, periodo_txt: p.periodo_txt, mensaje: p.mensaje || '',
    pedido_por: p.creado_por_nombre || '', fecha_limite: p.fecha_limite || '', vence_en: p.vence_en || '',
    estado: e, abierto: abierto_(p), enviado_en: p.enviado_en || '', remitente_nombre: p.remitente_nombre || '',
    comentario: p.comentario || '', listos: av.listos, total: av.total, faltan_obligatorios: av.faltan_obligatorios,
    max_archivo_mb: MAX_ARCHIVO / 1048576,
    items: items.map((i) => ({
      item_id: i.item_id, nombre: i.nombre, ayuda: i.ayuda || '', pregunta: i.pregunta || '', obligatorio: si_(i.obligatorio),
      estado: i.estado, sin_movimiento: si_(i.sin_movimiento), respuesta: i.respuesta || '', nota_cliente: i.nota_cliente || '',
      observacion: i.observacion || '', es_otros: i.tipo_id === TIPO_OTROS,
      archivos: archivos.filter((a) => a.item_id === i.item_id).sort((a, b) => String(a.subido_en).localeCompare(String(b.subido_en))).map((a) => ({
        archivo_id: a.archivo_id, nombre: a.nombre_original, bytes: Number(a.bytes) || 0, revision: a.revision || '',
        observacion: a.observacion || '', puede_quitar: a.revision !== 'APROBADO' && abierto_(p)
      }))
    }))
  };
}
function actividadCliente_(db, p) {
  const cambios = { ultima_actividad: ahora_() };
  if (p.estado === 'ENVIADO' || p.estado === 'ABIERTO') cambios.estado = 'EN_CURSO';
  tocar_(db, p, cambios);
}

/** data: { t }. Abre el pedido (marca la primera apertura). */
function publicoVer(db, data, meta) {
  const r = pedidoPublico_(db, data, meta);
  if (r.error) return r.error;
  const p = r.p;
  if (!p.primera_apertura) {
    tocar_(db, p, Object.assign({ primera_apertura: ahora_() }, p.estado === 'ENVIADO' ? { estado: 'ABIERTO' } : {}));
    registrar_(db, p.pedido_id, 'CLIENTE', 'ABRIO', '', meta);
  }
  return vistaPublica_(db, p);
}

/** data: { t, item_id, sin_movimiento?, respuesta? ('SI'|'NO'|''), nota? } */
function publicoMarcar(db, data, meta) {
  const r = pedidoPublico_(db, data, meta);
  if (r.error) return r.error;
  const p = r.p;
  if (!abierto_(p)) return errorValidacion('token', 'Este pedido ya no recibe cambios.');
  const i = itemsDe_(db, p.pedido_id).find((x) => x.item_id === data.item_id);
  if (!i) return errorValidacion('item_id', 'Ese documento no está en tu pedido.');
  const cambios = {};
  if (data.sin_movimiento !== undefined) {
    const sm = si_(data.sin_movimiento);
    if (sm && archivosDe_(db, p.pedido_id).some((a) => a.item_id === i.item_id)) return errorValidacion('sin_movimiento', 'Ya subiste archivos aquí: quítalos antes de marcar que no tuviste.');
    cambios.sin_movimiento = sm;
    if (sm) cambios.observacion = '';
  }
  if (data.respuesta !== undefined) {
    if (!i.pregunta) return errorValidacion('respuesta', 'Este documento no tiene pregunta.');
    cambios.respuesta = data.respuesta === 'SI' || data.respuesta === 'NO' ? data.respuesta : '';
  }
  if (data.nota !== undefined) cambios.nota_cliente = txt_(data.nota, 500);
  if (!Object.keys(cambios).length) return vistaPublica_(db, p);
  actualizarFilaPorId_(db, 'RD_ITEMS', 'item_id', i.item_id, cambios);
  actividadCliente_(db, p);
  registrar_(db, p.pedido_id, 'CLIENTE', 'MARCO', i.nombre + ': ' + Object.keys(cambios).map((k) => k + '=' + cambios[k]).join(', '), meta);
  return vistaPublica_(db, p);
}

/** data: { t, archivo_id }. El cliente quita lo suyo mientras no esté aprobado (queda en la bitácora). */
function publicoQuitar(db, data, meta) {
  const r = pedidoPublico_(db, data, meta);
  if (r.error) return r.error;
  const p = r.p;
  if (!abierto_(p)) return errorValidacion('token', 'Este pedido ya no recibe cambios.');
  const a = archivosDe_(db, p.pedido_id).find((x) => x.archivo_id === data.archivo_id);
  if (!a) return errorValidacion('archivo_id', 'Ese archivo ya no está.');
  if (a.revision === 'APROBADO') return errorValidacion('archivo_id', 'Ese archivo ya fue revisado por HomePymes y no se puede quitar.');
  actualizarFilaPorId_(db, 'RD_ARCHIVOS', 'archivo_id', a.archivo_id, { eliminado: true });
  actividadCliente_(db, p);
  registrar_(db, p.pedido_id, 'CLIENTE', 'QUITO', a.nombre_original, meta);
  return vistaPublica_(db, p);
}

/** data: { t, remitente_nombre, remitente_contacto?, comentario? }. Avisa a quien creó el pedido. */
function publicoEnviar(db, data, meta) {
  const r = pedidoPublico_(db, data, meta);
  if (r.error) return r.error;
  const p = r.p;
  if (!abierto_(p)) return errorValidacion('token', 'Este pedido ya no recibe cambios.');
  const nombre = linea_(data.remitente_nombre, 100);
  if (!nombre) return errorValidacion('remitente_nombre', 'Escribe tu nombre para saber quién envía.');
  if (topeSuperado_('env:' + p.pedido_id, 20, 3600000)) return errorValidacion('token', 'Demasiados envíos seguidos. Espera unos minutos.');
  const { items } = recalcularItems_(db, p.pedido_id);
  const av = avance_(items);
  const n = Number(p.envios) || 0;
  tocar_(db, p, {
    estado: 'RECIBIDO', enviado_en: ahora_(), ultima_actividad: ahora_(), envios: n + 1, remitente_nombre: nombre,
    remitente_contacto: linea_(data.remitente_contacto, 120), comentario: txt_(data.comentario, 2000)
  });
  registrar_(db, p.pedido_id, 'CLIENTE', 'ENVIO', nombre + ' · ' + av.listos + '/' + av.total + ' listos', meta);
  try {
    require('./notificacionesApp').encolarLote(db, [{
      destinatario: p.creado_por, tipo: 'respaldo_documental', modulo_id: MODULO, texto_accion: 'Revisar',
      titulo: p.cliente_nombre + ' envió sus documentos' + (n ? ' (otra vez)' : ''),
      mensaje: p.folio + ' · ' + p.periodo_txt + ' · ' + av.listos + ' de ' + av.total + ' listos' + (av.faltan_obligatorios.length ? ' · falta: ' + av.faltan_obligatorios.join(', ') : ''),
      vidaHoras: 24 * 14
    }]);
  } catch (e) { /* el aviso nunca rompe el envío */ }
  return vistaPublica_(db, p);
}

// Subidas en curso por pedido (un solo proceso): cuentan para los topes desde antes de esperar a R2.
const enCurso_ = new Map();
const porClave_ = new Map();
/**
 * Subida binaria (POST /v1/respaldo/subir). datos: { t, item_id, nombre, clave, buffer }.
 * Idempotente por `clave` (el reintento tras un corte no duplica) y por contenido (sha256).
 */
async function publicoSubir(db, datos, meta) {
  const r = pedidoPublico_(db, datos, meta, 600);
  if (r.error) return r.error;
  const p = r.p;
  if (!abierto_(p)) return errorValidacion('token', 'Este pedido ya no recibe archivos.');
  if (topeSuperado_('sub:' + p.pedido_id, 400, 3600000)) return errorValidacion('archivo', 'Demasiados archivos seguidos. Espera unos minutos.');
  const item = itemsDe_(db, p.pedido_id).find((x) => x.item_id === datos.item_id);
  if (!item) return errorValidacion('item_id', 'Ese documento no está en tu pedido.');
  const buf = datos.buffer;
  if (!buf || !buf.length) return errorValidacion('archivo', 'El archivo está vacío.');
  if (buf.length > MAX_ARCHIVO) return errorValidacion('archivo', 'El archivo pesa más de ' + (MAX_ARCHIVO / 1048576) + ' MB.');
  const nombre = nombreSeguro_(datos.nombre);
  const tipo = detectarTipo_(buf, nombre);
  if (!tipo) return errorValidacion('archivo', 'Ese tipo de archivo no se acepta. Sube fotos, PDF, Word, Excel, XML, CSV o TXT.');
  const clave = String(datos.clave || '').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 96);
  const vivos = archivosDe_(db, p.pedido_id);
  if (clave) {
    const ya = vivos.find((a) => a.clave_subida === clave);
    if (ya) return { archivo_id: ya.archivo_id, repetido: true, pedido: vistaPublica_(db, p) };
    const k = p.pedido_id + '|' + clave;
    if (porClave_.has(k)) return porClave_.get(k);
    const prom = subirReal_(db, p, item, buf, nombre, tipo, clave, vivos, meta);
    porClave_.set(k, prom);
    try { return await prom; } finally { porClave_.delete(k); }
  }
  return subirReal_(db, p, item, buf, nombre, tipo, '', vivos, meta);
}
async function subirReal_(db, p, item, buf, nombre, tipo, clave, vivos, meta) {
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const igual = vivos.find((a) => a.sha256 === sha);
  if (igual) return { archivo_id: igual.archivo_id, repetido: true, aviso: 'Ese archivo ya lo habías subido (en «' + ((itemsDe_(db, p.pedido_id).find((i) => i.item_id === igual.item_id) || {}).nombre || 'otro documento') + '»).', pedido: vistaPublica_(db, p) };
  const reserva = enCurso_.get(p.pedido_id) || { n: 0, bytes: 0 };
  const totalBytes = vivos.reduce((s, a) => s + (Number(a.bytes) || 0), 0);
  if (vivos.length + reserva.n >= MAX_ARCHIVOS_PEDIDO) return errorValidacion('archivo', 'Este pedido llegó al máximo de ' + MAX_ARCHIVOS_PEDIDO + ' archivos. Escríbele a HomePymes.');
  if (totalBytes + reserva.bytes + buf.length > MAX_BYTES_PEDIDO) return errorValidacion('archivo', 'Este pedido llegó al máximo de espacio. Escríbele a HomePymes.');
  reserva.n++; reserva.bytes += buf.length; enCurso_.set(p.pedido_id, reserva);
  const archivoId = crypto.randomUUID();
  let subida;
  try { subida = await Almacenamiento.subirArchivo_(claveR2_(p, archivoId), buf.toString('base64'), tipo.mime); }
  finally {
    reserva.n--; reserva.bytes -= buf.length;
    if (reserva.n <= 0) enCurso_.delete(p.pedido_id);
  }
  if (!subida || !subida.ok) return errorValidacion('archivo', 'No se pudo guardar el archivo. Intenta de nuevo.');
  agregarFila_(db, 'RD_ARCHIVOS', {
    archivo_id: archivoId, pedido_id: p.pedido_id, item_id: item.item_id, cliente_id: p.cliente_id, nombre_original: nombre,
    nombre_ordenado: nombreOrdenado_(db, p, item, nombre, tipo.mime), mime: tipo.mime, bytes: buf.length, sha256: sha, clave_subida: clave,
    llave: crypto.randomBytes(24).toString('base64url'), subido_en: ahora_(), ip: String((meta && meta.ip) || '').slice(0, 60),
    dispositivo: dispositivo_(meta), revision: '', observacion: '', revisado_por: '', eliminado: false
  });
  // Subir algo nuevo responde la observación del ítem y desmarca «no tuve».
  if (item.observacion || si_(item.sin_movimiento)) actualizarFilaPorId_(db, 'RD_ITEMS', 'item_id', item.item_id, { observacion: '', sin_movimiento: false });
  actividadCliente_(db, p);
  registrar_(db, p.pedido_id, 'CLIENTE', 'SUBIO', item.nombre + ': ' + nombre + ' (' + Math.round(buf.length / 1024) + ' KB)', meta);
  return { archivo_id: archivoId, pedido: vistaPublica_(db, p) };
}

/** GET /v1/respaldo/archivo/<id>?k=<llave>: { buffer, mime, nombre } o null. */
async function servirArchivo(db, archivoId, llave) {
  if (!/^[0-9a-f-]{36}$/.test(String(archivoId || '')) || !llave) return null;
  const a = leer_(db, 'RD_ARCHIVOS').find((x) => x.archivo_id === archivoId);
  if (!a || !a.llave) return null;
  const x = Buffer.from(String(llave)), y = Buffer.from(String(a.llave));
  if (x.length !== y.length || !crypto.timingSafeEqual(x, y)) return null;
  const p = pedidoPorId_(db, a.pedido_id);
  if (!p) return null;
  const d = await Almacenamiento.descargarArchivo_(claveR2_(p, a.archivo_id));
  if (!d.ok) return null;
  return { buffer: Buffer.from(d.contenido_base64, 'base64'), mime: a.mime || d.content_type, nombre: a.nombre_ordenado || a.nombre_original || 'archivo' };
}

module.exports = {
  MODULO, MAX_ARCHIVO, ESTADOS, PLANTILLAS, TIPO_OTROS,
  datos, pedido, crearPedido, editarCliente, revisarArchivo, revisarItem, moverArchivo, gestionarPedido, enviarCorreo,
  publicoVer, publicoMarcar, publicoQuitar, publicoEnviar, publicoSubir, servirArchivo,
  detectarTipo_, puede_, limpiarTopes_, periodoTxt_
};
