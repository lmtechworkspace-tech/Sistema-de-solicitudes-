'use strict';

/**
 * oficinaVirtual.js — datos de la Oficina virtual (recorrido 3D de la oficina
 * de HomePymes, frontend/oficina.html).
 *
 * Quién se sienta dónde sale de Calidad → Personas (SGC_PERSONAS) y lo que hace
 * cada cargo, de su descriptor vigente (SGC_DESCRIPTORES). Las salas, lo que
 * hace cada una y cómo se comunican viven en el frontend (oficina/datos.js):
 * son el plano, no datos de personas.
 *
 * Qué se muestra y a quién (decisión 2026-11-26): cualquier persona con sesión
 * ve el recorrido completo -- nombre, cargo, oficina, jefatura y el CONTENIDO
 * del descriptor (objetivo, funciones, responsabilidades, habilidades y
 * requisitos), que es información del cargo, no de la persona. NUNCA salen de
 * aquí RUT, correos, documentos, inducciones ni evaluaciones: eso sigue con el
 * permiso de siempre en Calidad → Personas.
 *
 * Oficina de cada persona: la que se asignó a mano (OFICINA_PUESTOS) o, si no
 * hay, una sugerida por el cargo. Las externas (tipo EXT) solo aparecen si se
 * les asigna oficina. Asignar lo puede quien gobierna el SGC o un super admin.
 *
 * Fantasmas (2026-11-26, pedido del dueño): personas sin puesto fijo que se ven
 * translúcidas recorriendo la oficina. Por ficha o, si no tienen ficha, por su
 * cuenta de SIGSO (solo nombre y cargo de la cuenta). Los marca quien ordena.
 * «yo»: la ficha (o el fantasma) de quien mira, por sus correos, para que pueda
 * tomar el control de su mono. Nunca sale un correo en la respuesta.
 */

const crypto = require('node:crypto');
const { leerFilas_, agregarFila_, actualizarFilaPorId_ } = require('../db/sqliteRepo');
const { COLUMNAS } = require('../db/schema');
const Calidad = require('./calidadSgc');

// Las salas del plano donde se puede sentar alguien (ids de oficina/datos.js).
const SALAS_OFICINA = ['recepcion', 'reuniones', 'operativo', 'jefaturas', 'plataformas', 'almacen', 'podcast', 'bano', 'prevencion', 'comedor',
  'rld_control', 'rld_tecnologia', 'rld_operaciones', 'rld_gerencia', 'rld_comedor'];

// RLD, la empresa de al lado (2026-12-07, lo indicó el dueño con el plano de su
// oficina): quién se sienta en cada oficina. Si la persona existe en SIGSO (ficha
// o cuenta) se usa esa, y se sienta aquí salvo que alguien la haya asignado a mano
// a otra sala; si no existe, aparece igual con su nombre y cargo (sin ficha).
const EQUIPO_RLD = [
  { id: 'luis', claves: ['luis', 'mendoza'], nombre: 'Luis Mendoza', cargo: 'Analista de Control', sala: 'rld_control', genero: 'm' },
  { id: 'valentina', claves: ['valentina', 'caballero'], nombre: 'Valentina Caballero', cargo: 'Ejecutiva de Ventas', sala: 'rld_control', genero: 'f' },
  { id: 'leandro', claves: ['leandro', 'estay'], nombre: 'Leandro Estay', cargo: 'Gerente de Tecnología e Innovación', sala: 'rld_tecnologia', genero: 'm', audifonos: true },
  { id: 'hernan', claves: ['hernan', 'gonza'], nombre: 'Hernán Gonzáles', cargo: 'Administrador de Operaciones', sala: 'rld_operaciones', genero: 'm' },
  { id: 'carolina', claves: ['carolina'], nombre: 'Carolina', cargo: 'Practicante de Operaciones', sala: 'rld_operaciones', genero: 'f', practicante: true, jefe: 'hernan' },
  { id: 'felipe', claves: ['felipe', 'alvarez'], nombre: 'Felipe Álvarez', cargo: 'Gerente General', sala: 'rld_gerencia', genero: 'm', jefe: '' }
];
// La practicante se reconoce solo por el nombre: si su cargo dice un área de HomePymes, es de HomePymes.
const RE_AREA_HOMEPYMES = /rr.?s*hh|recursoss+humanos|contab|plataforma|prevenci|riesgo/i;
function miembroRld_(nombre, esPracticante, cargo) {
  const palabras = String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(Boolean);
  return EQUIPO_RLD.find((m) => m.claves.every((c) => palabras.some((w) => w.startsWith(c))) && (!m.practicante || (esPracticante && !RE_AREA_HOMEPYMES.test(String(cargo || ''))))) || null;
}

// Sugerencia por cargo, en orden: la primera que calza gana.
const REGLAS_CARGO = [
  [/prevenci|riesgo/i, 'prevencion'], // antes que «practicante»: la practicante de Prevención va a Prevención
  [/practicante.*(rr\.?\s*hh|recursos\s+humanos|contab)/i, 'operativo'], // y la de RR.HH. o Contabilidad, con su equipo
  [/practicante|plataforma/i, 'plataformas'],
  [/podcast|entrevist/i, 'podcast'],
  [/gerent[ea].*(administraci|finanz)|encargad[ao]\s+de\s+administraci|jef[ea]\s+de\s+administraci/i, 'jefaturas'],
  [/factura|cobranza|recepci/i, 'recepcion'],
  [/contab|contador|rr\.?\s*hh|recursos\s+humanos|remuneraci|personal/i, 'operativo']
];

// Practicantes (2026-12-04): por el cargo de su ficha o de su cuenta de SIGSO.
const RE_PRACTICANTE = /practicante|en\s+pr[aá]ctica/i;

function esVerdadero_(v) { return v === true || v === 'TRUE' || v === 1; }
function leerSeguro_(db, hoja) { try { return leerFilas_(db, hoja, COLUMNAS[hoja]); } catch (err) { return []; } }
function normalizarEmail_(e) { return String(e || '').trim().toLowerCase(); }

function salaSugerida_(cargo) {
  const texto = String(cargo || '');
  const regla = REGLAS_CARGO.find(([re]) => re.test(texto));
  return regla ? regla[1] : '';
}
// Un descriptor guarda las listas como texto (una por línea) o como JSON.
function lista_(valorItems, valorTexto) {
  let items = [];
  if (Array.isArray(valorItems)) items = valorItems;
  else if (valorItems) { try { const p = JSON.parse(valorItems); if (Array.isArray(p)) items = p; } catch (err) { /* texto */ } }
  items = items.map((x) => (typeof x === 'string' ? x : (x && (x.texto || x.descripcion || x.nombre)) || '')).map((s) => String(s).trim()).filter(Boolean);
  if (items.length) return items;
  return String(valorTexto || '').split(/\r?\n/).map((s) => s.replace(/^\s*[-•*·]\s*/, '').trim()).filter(Boolean);
}
function puedeOrdenar_(db, contexto) {
  return !!contexto && (contexto.super_admin === true || Calidad.gobiernaSgc_(db, contexto));
}

/** Todo lo que la oficina necesita: personas con su oficina, jefatura y descriptor. */
function getOficina(db, data, contexto) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  const fichas = leerSeguro_(db, 'SGC_PERSONAS').filter((p) => esVerdadero_(p.activa) && p.estado !== 'DESVINCULADO');
  const descriptores = leerSeguro_(db, 'SGC_DESCRIPTORES').filter((d) => esVerdadero_(d.vigente));
  const puestos = leerSeguro_(db, 'OFICINA_PUESTOS').filter((p) => esVerdadero_(p.activa));
  const puestoDe = new Map(puestos.map((p) => [p.persona_id, p.sala_id]));
  // jefatura: viene como correo; se traduce a la ficha de esa persona (el correo no sale).
  const fichaPorEmail = new Map();
  fichas.forEach((p) => { const e = normalizarEmail_(p.usuario_email); if (e && !fichaPorEmail.has(e)) fichaPorEmail.set(e, p.persona_id); });

  const formato = (d) => (d ? {
    version: d.version || '', objetivo: d.objetivo || '',
    funciones: lista_(null, d.funciones),
    responsabilidades: lista_(d.items_responsabilidades, d.responsabilidades),
    habilidades: lista_(d.items_habilidades, d.habilidades),
    nivel_educacional: d.nivel_educacional || '', formacion_tecnica: d.formacion_tecnica || '', experiencia: d.experiencia || ''
  } : null);

  // Una persona con dos cargos tiene DOS fichas con el mismo correo (v14.0): en
  // la oficina es UNA sola persona, con todos sus cargos y descriptores.
  const grupos = new Map();
  for (const p of fichas) {
    const clave = normalizarEmail_(p.usuario_email) || ('id:' + p.persona_id);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(p);
  }
  // Fantasmas: por ficha o por cuenta. Una cuenta cuyo correo ya tiene ficha se
  // trata como esa ficha (nunca dos personajes para la misma persona).
  const cuentas = leerSeguro_(db, 'CUENTAS_PORTAL').filter((c) => esVerdadero_(c.activo));
  const correosDe = (c) => listaCorreos_(c.emails);
  const fantasmas = leerSeguro_(db, 'OFICINA_FANTASMAS').filter((f) => esVerdadero_(f.activa));
  const fichaFantasma = new Set(fantasmas.filter((f) => f.persona_id).map((f) => f.persona_id));
  const cuentasFantasma = [];
  fantasmas.filter((f) => f.cuenta_id).forEach((f) => {
    const c = cuentas.find((x) => x.cuenta_id === f.cuenta_id); if (!c) return;
    const conFicha = correosDe(c).map((e) => grupos.get(e)).find(Boolean);
    if (conFicha) conFicha.forEach((p) => fichaFantasma.add(p.persona_id));
    else cuentasFantasma.push(c);
  });
  const misCorreos = [].concat(contexto.emails || [], contexto.email || []).map(normalizarEmail_).filter(Boolean);
  let yoId = '';
  // Inducción: los recorridos confirmados y, para quien puede registrarlos, los ítems.
  const recorridos = leerSeguro_(db, 'OFICINA_RECORRIDOS').filter((r) => esVerdadero_(r.confirmado));
  const inducciones = leerSeguro_(db, 'SGC_INDUCCIONES');
  const gobierna = Calidad.gobiernaSgc_(db, contexto);

  const personas = [];
  const sinOficina = [];
  const idPrincipal = new Map();
  for (const grupo of grupos.values()) {
    const conPuesto = grupo.find((p) => SALAS_OFICINA.indexOf(puestoDe.get(p.persona_id)) !== -1);
    const conSugerida = grupo.find((p) => p.tipo !== 'EXT' && salaSugerida_(p.cargo));
    const principal = conPuesto || conSugerida || grupo[0];
    const asignada = conPuesto ? puestoDe.get(conPuesto.persona_id) : '';
    const esPracticante = grupo.some((p) => RE_PRACTICANTE.test(String(p.cargo || '')));
    const rld = miembroRld_(principal.nombre, esPracticante, grupo.map((p) => p.cargo).join(' '));
    const sala = asignada || (rld ? rld.sala : '') || (conSugerida ? salaSugerida_(conSugerida.cargo) : '');
    // primero el cargo de la ficha principal, después los demás
    const orden = [principal].concat(grupo.filter((p) => p !== principal));
    const cargos = orden.map((p) => String(p.cargo || '').trim()).filter((c, i, a) => c && a.indexOf(c) === i);
    const descs = orden.map((p) => ({ cargo: p.cargo || '', d: formato(descriptores.find((x) => x.persona_id === p.persona_id)) })).filter((x) => x.d);
    const fila = {
      persona_id: principal.persona_id, nombre: principal.nombre || '', cargo: cargos.join(' · '),
      sala_id: sala, sala_asignada: !!asignada,
      jefatura_persona_id: fichaPorEmail.get(normalizarEmail_(principal.jefatura_email)) || '',
      descriptor: descs.length ? descs[0].d : null,
      descriptores: descs.map((x) => Object.assign({ cargo: x.cargo }, x.d)),
      practicante: esPracticante
    };
    if (rld) { fila.rld = rld.id; fila.genero = rld.genero; if (rld.audifonos) fila.audifonos = true; }
    // Recorrido de inducción: la fecha la ve cualquiera; los ítems por registrar,
    // solo su jefatura directa o quien gobierna Calidad (la misma regla de siempre).
    const rec = recorridos.filter((r) => grupo.some((p) => p.persona_id === r.persona_id))
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
    if (rec) fila.recorrido = { fecha: rec.fecha, areas: listaJson_(rec.salas).length };
    if (gobierna || misCorreos.indexOf(normalizarEmail_(principal.jefatura_email)) !== -1) {
      fila.puede_registrar_induccion = true;
      fila.inducciones = inducciones.filter((i) => i.persona_id === principal.persona_id && ITEMS_RECORRIDO.indexOf(i.item) !== -1)
        .map((i) => ({ induccion_id: i.induccion_id, item: i.item, estado: i.estado, fecha: i.fecha }));
    }
    grupo.forEach((p) => idPrincipal.set(p.persona_id, principal.persona_id));
    if (grupo.some((p) => misCorreos.indexOf(normalizarEmail_(p.usuario_email)) !== -1)) yoId = principal.persona_id;
    if (!rld && grupo.some((p) => fichaFantasma.has(p.persona_id))) { fila.fantasma = true; personas.push(fila); continue; } // el equipo de RLD tiene puesto
    if (sala) personas.push(fila); else sinOficina.push({ persona_id: principal.persona_id, nombre: fila.nombre, cargo: fila.cargo });
  }
  for (const c of cuentasFantasma) {
    const id = 'cuenta:' + c.cuenta_id;
    if (String(contexto.cuenta_id || '') === String(c.cuenta_id)) yoId = id;
    const rld = miembroRld_(c.nombre, RE_PRACTICANTE.test(String(c.cargo || '')), c.cargo);
    if (rld) { // del equipo de RLD: se sienta en su oficina en vez de recorrer
      const puesto = puestoDe.get(id) || '', asignada = SALAS_OFICINA.indexOf(puesto) !== -1 ? puesto : '';
      personas.push({ persona_id: id, nombre: c.nombre || rld.nombre, cargo: c.cargo || rld.cargo, sala_id: asignada || rld.sala, sala_asignada: !!asignada,
        jefatura_persona_id: '', descriptor: null, descriptores: [], practicante: !!rld.practicante, sin_ficha: true, rld: rld.id, genero: rld.genero, audifonos: !!rld.audifonos });
      continue;
    }
    personas.push({ persona_id: id, nombre: c.nombre || 'Sin nombre', cargo: c.cargo || '', sala_id: '', sala_asignada: false,
      jefatura_persona_id: '', descriptor: null, descriptores: [], fantasma: true });
  }
  // Practicantes y otras cuentas SIN ficha (2026-12-04, pedido del dueño): las
  // practicantes entran a SIGSO con su cuenta, pero no tienen ficha en Calidad.
  // Se sientan solas si su cargo dice «practicante», o donde las siente quien
  // ordena (puesto con persona_id 'cuenta:<id>'; sala «FUERA» = no aparece).
  const cuentasEnOficina = new Set();
  for (const c of cuentas) {
    if (correosDe(c).some((e) => grupos.has(e)) || cuentasFantasma.includes(c)) continue;
    const id = 'cuenta:' + c.cuenta_id, puesto = puestoDe.get(id) || '';
    if (puesto === 'FUERA') continue;
    const asignada = SALAS_OFICINA.indexOf(puesto) !== -1 ? puesto : '';
    const cargo = String(c.cargo || '').trim();
    const rld = puesto === 'FUERA' ? null : miembroRld_(c.nombre, RE_PRACTICANTE.test(cargo), cargo);
    if (!asignada && !rld && !RE_PRACTICANTE.test(cargo)) continue;
    cuentasEnOficina.add(c);
    if (String(contexto.cuenta_id || '') === String(c.cuenta_id)) yoId = id;
    const fila = { persona_id: id, nombre: c.nombre || 'Sin nombre', cargo: cargo || (rld ? rld.cargo : 'Practicante'),
      sala_id: asignada || (rld ? rld.sala : '') || salaSugerida_(cargo) || 'plataformas', sala_asignada: !!asignada,
      jefatura_persona_id: '', descriptor: null, descriptores: [], practicante: rld ? !!rld.practicante : (!cargo || RE_PRACTICANTE.test(cargo)), sin_ficha: true };
    if (rld) Object.assign(fila, { rld: rld.id, genero: rld.genero, audifonos: !!rld.audifonos });
    personas.push(fila);
  }
  // la jefatura apunta a la persona (su ficha principal), y nadie se reporta a sí mismo
  personas.forEach((f) => {
    const jefe = idPrincipal.get(f.jefatura_persona_id) || '';
    f.jefatura_persona_id = jefe === f.persona_id ? '' : jefe;
  });
  // RLD: quien del equipo no está en SIGSO aparece igual (con su nombre y cargo), y
  // la jefatura se completa: la practicante con Operaciones, el resto con el Gerente General.
  const rldId = {};
  personas.forEach((p) => { if (p.rld && !rldId[p.rld]) rldId[p.rld] = p.persona_id; });
  for (const m of EQUIPO_RLD) {
    if (rldId[m.id]) continue;
    rldId[m.id] = 'rld:' + m.id;
    personas.push({ persona_id: rldId[m.id], nombre: m.nombre, cargo: m.cargo, sala_id: m.sala, sala_asignada: false, jefatura_persona_id: '',
      descriptor: null, descriptores: [], practicante: !!m.practicante, rld: m.id, genero: m.genero, audifonos: !!m.audifonos });
  }
  personas.forEach((p) => {
    if (!p.rld || p.jefatura_persona_id) return;
    const m = EQUIPO_RLD.find((x) => x.id === p.rld), jefe = m.jefe === undefined ? 'felipe' : m.jefe;
    if (jefe && rldId[jefe] && rldId[jefe] !== p.persona_id) p.jefatura_persona_id = rldId[jefe];
  });
  personas.sort((a, b) => a.nombre.localeCompare(b.nombre));
  const ordenar = puedeOrdenar_(db, contexto);
  const miCuenta = cuentas.find((c) => String(c.cuenta_id) === String(contexto.cuenta_id || ''));
  // Para marcar fantasmas: las cuentas sin ficha que aún no lo son (solo nombre y cargo).
  const candidatos = ordenar ? cuentas
    .filter((c) => !correosDe(c).some((e) => grupos.has(e)) && !cuentasFantasma.includes(c) && !cuentasEnOficina.has(c))
    .map((c) => ({ persona_id: 'cuenta:' + c.cuenta_id, nombre: c.nombre || '', cargo: c.cargo || '' }))
    .filter((c) => c.nombre).sort((a, b) => a.nombre.localeCompare(b.nombre)) : [];
  return {
    personas, puede_ordenar: ordenar, sin_oficina: ordenar ? sinOficina : [], salas: SALAS_OFICINA,
    yo: { persona_id: yoId, nombre: (miCuenta && miCuenta.nombre) || '' },
    candidatos_fantasma: candidatos,
    pizarras: pizarras_(db), deptos_de_sala: DEPTOS_DE_SALA,
    vivo: estadoOficina(db, {}, contexto), // estados de las personas y reservas de las salas
    flujos: flujos_(db),                   // quién le pide a quién (últimos 30 días, conteos)
    puede_auditar: puedeAuditar_(db, contexto)
  };
}
function listaJson_(v) { if (Array.isArray(v)) return v; try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; } catch (err) { return []; } }

// ===========================================================================
// Pizarras con lo pendiente de cada área (2026-11-26). Solo CONTEOS (nada de
// detalle): solicitudes abiertas y atrasadas del departamento y su Agenda de
// hoy. Cada oficina del plano es de uno o más departamentos de Solicitudes.
// TECNICO = Soporte de plataformas (ítems sin departamento).
// ===========================================================================
const DEPTOS_DE_SALA = {
  recepcion: ['COBRANZAS'], operativo: ['RRHH', 'CONTABILIDAD'], jefaturas: ['ADMINISTRACION'],
  prevencion: ['PREVENCION'], plataformas: ['TECNICO']
  // podcast: sin departamento por ahora (el dueño lo define después, 2026-11-26)
};
const ITEMS_RECORRIDO = ['Organigrama', 'Descriptor de cargo']; // lo que cubre el recorrido virtual
const CERRADOS = ['S08', 'S09', 'S10', 'S11']; // Resuelta, Cerrada, Rechazada, Cancelada
let cachePizarras_ = { ts: 0, db: null, v: null };
function pizarras_(db, ahora = Date.now()) {
  if (cachePizarras_.v && cachePizarras_.db === db && ahora - cachePizarras_.ts < 60000) return cachePizarras_.v;
  const items = leerSeguro_(db, 'SUBSOLICITUDES');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(ahora));
  let Agenda = null;
  try { Agenda = require('./agendaDepto'); } catch (err) { Agenda = null; } // perezoso: evita ciclos al cargar
  const porDepto = (clave) => {
    const suyos = items.filter((i) => (clave === 'TECNICO' ? !i.depto : i.depto === clave) && CERRADOS.indexOf(i.estado) === -1);
    const vence = (i) => {
      if (i.fecha_comprometida) return new Date(i.fecha_comprometida).getTime();
      const h = Number(i.sla_objetivo_horas);
      return i.fecha_creacion && h > 0 ? new Date(i.fecha_creacion).getTime() + h * 3600000 : NaN;
    };
    const r = { abiertas: suyos.length, atrasadas: suyos.filter((i) => vence(i) < ahora).length, nuevas: suyos.filter((i) => i.estado === 'S01').length };
    if (clave !== 'TECNICO' && Agenda && Agenda.calcularHoy_) {
      try {
        const h = Agenda.calcularHoy_(db, clave, hoy);
        r.agenda_hoy = (h.resumen && h.resumen.por_enviar) || 0;
        r.agenda_atrasados = (h.resumen && h.resumen.atrasados) || 0;
        if (h.proximo) r.proximo = { titulo: h.proximo.titulo, dias_habiles: h.proximo.dias_habiles };
      } catch (err) { /* área sin agenda configurada */ }
    }
    return r;
  };
  const v = {};
  for (const [sala, deptos] of Object.entries(DEPTOS_DE_SALA)) v[sala] = deptos.map((d) => Object.assign({ depto: d }, porDepto(d)));
  cachePizarras_ = { ts: ahora, db, v };
  return v;
}
function getPizarras(db, data, contexto) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  return { pizarras: pizarras_(db) };
}

/** La persona confirma que terminó el recorrido de inducción; se avisa a su jefatura. */
function registrarRecorrido(db, data, contexto) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  const misCorreos = [].concat(contexto.emails || [], contexto.email || []).map(normalizarEmail_).filter(Boolean);
  const ficha = leerSeguro_(db, 'SGC_PERSONAS').find((p) => esVerdadero_(p.activa) && misCorreos.indexOf(normalizarEmail_(p.usuario_email)) !== -1);
  if (!ficha) return { _validationError: true, message: 'Para registrar tu inducción necesitas tu ficha en Calidad → Personas. Pídesela al Encargado SGC.' };
  const salas = [...new Set(listaJson_(data && data.salas).map(String))].filter((s) => SALAS_OFICINA.indexOf(s) !== -1);
  if (salas.length < 6) return { _validationError: true, campo: 'salas', message: 'Te faltan áreas por recorrer: haz el recorrido de inducción completo.' };
  const fecha = new Date().toISOString();
  agregarFila_(db, 'OFICINA_RECORRIDOS', {
    recorrido_id: crypto.randomUUID(), persona_id: ficha.persona_id, usuario_email: normalizarEmail_(ficha.usuario_email), fecha,
    salas: JSON.stringify(salas), duracion_seg: Math.max(0, Math.min(36000, Math.round(Number(data && data.duracion_seg) || 0))), confirmado: true,
    observaciones: 'Recorrido de inducción en la oficina virtual; confirma haber leído su descriptor de cargo.'
  });
  const jefe = normalizarEmail_(ficha.jefatura_email);
  if (jefe) {
    try {
      require('./notificacionesApp').encolarLote(db, [{
        destinatario: jefe, tipo: 'OFICINA_RECORRIDO', titulo: (ficha.nombre || 'Una persona de tu equipo') + ' completó el recorrido de inducción',
        mensaje: 'Recorrió las ' + salas.length + ' áreas de la oficina virtual y confirmó haber leído su descriptor de cargo. Ábrela para registrar los ítems «Organigrama» y «Descriptor de cargo».',
        modulo_id: 'oficina', texto_accion: 'Abrir la oficina', vidaHoras: 24 * 7
      }]);
    } catch (err) { /* el registro vale aunque el aviso falle */ }
  }
  return { fecha, areas: salas.length, aviso_jefatura: !!jefe };
}
function listaCorreos_(valor) {
  let l = valor;
  if (typeof l === 'string') { try { l = JSON.parse(l); } catch (err) { l = l.split(/[,;\s]+/); } }
  return (Array.isArray(l) ? l : []).map(normalizarEmail_).filter(Boolean);
}

/** Marca o desmarca a alguien como fantasma: una ficha (persona_id) o una cuenta sin ficha ('cuenta:<id>'). */
function marcarFantasma(db, data, contexto) {
  if (!puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo quien administra Calidad puede ordenar la oficina.' };
  const id = String((data && data.persona_id) || '');
  const fantasma = !!(data && data.fantasma);
  const activos = leerSeguro_(db, 'OFICINA_FANTASMAS').filter((f) => esVerdadero_(f.activa));
  const apagar = (filtro) => activos.filter(filtro).forEach((f) => actualizarFilaPorId_(db, 'OFICINA_FANTASMAS', 'fantasma_id', f.fantasma_id, { activa: false }));
  const nueva = (campos) => agregarFila_(db, 'OFICINA_FANTASMAS', Object.assign({
    fantasma_id: crypto.randomUUID(), persona_id: '', cuenta_id: '', creado_por: contexto.email || '', fecha: new Date().toISOString(), activa: true
  }, campos));
  const cuentas = leerSeguro_(db, 'CUENTAS_PORTAL').filter((c) => esVerdadero_(c.activo));

  if (id.indexOf('cuenta:') === 0) {
    const cuentaId = id.slice(7);
    if (!cuentas.some((c) => String(c.cuenta_id) === cuentaId)) return { _validationError: true, campo: 'persona_id', message: 'No encontré esa cuenta.' };
    apagar((f) => String(f.cuenta_id) === cuentaId);
    if (fantasma) nueva({ cuenta_id: cuentaId });
    return { persona_id: id, fantasma };
  }
  const ficha = leerSeguro_(db, 'SGC_PERSONAS').find((p) => p.persona_id === id && esVerdadero_(p.activa));
  if (!ficha) return { _validationError: true, campo: 'persona_id', message: 'No encontré a esa persona en Calidad → Personas.' };
  const email = normalizarEmail_(ficha.usuario_email);
  const suyas = new Set(leerSeguro_(db, 'SGC_PERSONAS').filter((p) => p.persona_id === id || (email && normalizarEmail_(p.usuario_email) === email)).map((p) => p.persona_id));
  const cuentasSuyas = new Set(cuentas.filter((c) => email && listaCorreos_(c.emails).indexOf(email) !== -1).map((c) => String(c.cuenta_id)));
  apagar((f) => suyas.has(f.persona_id) || cuentasSuyas.has(String(f.cuenta_id)));
  if (fantasma) nueva({ persona_id: id });
  return { persona_id: id, fantasma };
}

/** Sienta a una persona en una oficina (sala_id vacío = volver a la sugerida por el cargo). */
function asignarPuesto(db, data, contexto) {
  if (!puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo quien administra Calidad puede ordenar la oficina.' };
  const personaId = String((data && data.persona_id) || '');
  const salaId = String((data && data.sala_id) || '');
  if (personaId.indexOf('cuenta:') === 0) return asignarCuenta_(db, personaId, salaId, contexto);
  const ficha = leerSeguro_(db, 'SGC_PERSONAS').find((p) => p.persona_id === personaId && esVerdadero_(p.activa));
  if (!ficha) return { _validationError: true, campo: 'persona_id', message: 'No encontré a esa persona en Calidad → Personas.' };
  if (salaId && SALAS_OFICINA.indexOf(salaId) === -1) return { _validationError: true, campo: 'sala_id', message: 'Esa oficina no está en el plano.' };
  const ahora = new Date().toISOString();
  // la persona puede tener más de una ficha (dos cargos): se limpia el puesto de todas
  const email = normalizarEmail_(ficha.usuario_email);
  const suyas = new Set(leerSeguro_(db, 'SGC_PERSONAS').filter((p) => p.persona_id === personaId || (email && normalizarEmail_(p.usuario_email) === email)).map((p) => p.persona_id));
  leerSeguro_(db, 'OFICINA_PUESTOS').filter((p) => suyas.has(p.persona_id) && esVerdadero_(p.activa))
    .forEach((p) => actualizarFilaPorId_(db, 'OFICINA_PUESTOS', 'puesto_id', p.puesto_id, { activa: false }));
  if (salaId) {
    agregarFila_(db, 'OFICINA_PUESTOS', {
      puesto_id: crypto.randomUUID(), persona_id: personaId, sala_id: salaId,
      actualizado_por: contexto.email || '', fecha: ahora, activa: true
    });
  }
  return { persona_id: personaId, sala_id: salaId || salaSugerida_(ficha.cargo), sala_asignada: !!salaId };
}
// Una cuenta de SIGSO sin ficha (p. ej. una practicante): se sienta en una sala,
// se saca de la oficina («FUERA») o vuelve a lo que diga su cargo (vacío).
function asignarCuenta_(db, personaId, salaId, contexto) {
  const cuentaId = personaId.slice(7);
  const cuenta = leerSeguro_(db, 'CUENTAS_PORTAL').find((c) => esVerdadero_(c.activo) && String(c.cuenta_id) === cuentaId);
  if (!cuenta) return { _validationError: true, campo: 'persona_id', message: 'No encontré esa cuenta de SIGSO (o está inactiva).' };
  const correosFicha = new Set(leerSeguro_(db, 'SGC_PERSONAS').filter((p) => esVerdadero_(p.activa) && p.estado !== 'DESVINCULADO').map((p) => normalizarEmail_(p.usuario_email)).filter(Boolean));
  if (listaCorreos_(cuenta.emails).some((e) => correosFicha.has(e))) return { _validationError: true, campo: 'persona_id', message: 'Esa cuenta ya tiene ficha en Calidad → Personas: se ordena desde su ficha.' };
  if (salaId && salaId !== 'FUERA' && SALAS_OFICINA.indexOf(salaId) === -1) return { _validationError: true, campo: 'sala_id', message: 'Esa oficina no está en el plano.' };
  leerSeguro_(db, 'OFICINA_PUESTOS').filter((p) => p.persona_id === personaId && esVerdadero_(p.activa))
    .forEach((p) => actualizarFilaPorId_(db, 'OFICINA_PUESTOS', 'puesto_id', p.puesto_id, { activa: false }));
  if (salaId) {
    agregarFila_(db, 'OFICINA_PUESTOS', { puesto_id: crypto.randomUUID(), persona_id: personaId, sala_id: salaId,
      actualizado_por: contexto.email || '', fecha: new Date().toISOString(), activa: true });
  }
  YO_CACHE.clear(); // quien se mueve con esa cuenta pasa a ser esa persona
  return { persona_id: personaId, sala_id: salaId, sala_asignada: !!salaId && salaId !== 'FUERA' };
}

/**
 * Una sola vez (al arrancar el servidor): pone el módulo «oficina» en TODAS las
 * cuentas, para que la Oficina virtual quede activa en todas. Después manda el
 * Admin: si se la quita a alguien, no se la vuelve a poner. La marca de «ya se
 * hizo» queda en LOG_SISTEMA. Corre desde server/index.js en cada arranque
 * (la marca hace que solo actúe la primera vez).
 */
const MARCA_MIGRACION = 'MIGRACION_MODULO_OFICINA';
function activarModuloEnCuentas_(db) {
  const log = leerSeguro_(db, 'LOG_SISTEMA');
  if (log.some((l) => l.contexto === MARCA_MIGRACION)) return { ya_hecha: true, cuentas: 0 };
  let cuentas = 0;
  for (const c of leerSeguro_(db, 'CUENTAS_PORTAL')) {
    let lista;
    try { lista = JSON.parse(c.modulos || '[]'); } catch (err) { lista = String(c.modulos || '').split(/[,;\s]+/).filter(Boolean); }
    if (!Array.isArray(lista) || lista.indexOf('oficina') !== -1) continue;
    actualizarFilaPorId_(db, 'CUENTAS_PORTAL', 'cuenta_id', c.cuenta_id, { modulos: JSON.stringify(lista.concat('oficina')) });
    cuentas++;
  }
  agregarFila_(db, 'LOG_SISTEMA', {
    log_id: crypto.randomUUID(), timestamp: new Date().toISOString(), contexto: MARCA_MIGRACION,
    mensaje: 'Módulo Oficina virtual activado en ' + cuentas + ' cuentas', ref: 'OFICINA'
  });
  return { ya_hecha: false, cuentas };
}

// ===========================================================================
// Presencia en vivo (2026-11-26): quienes están moviendo su mono se ven entre
// todos. Vive SOLO en memoria del proceso (nada se escribe en la base): cada
// oficina abierta manda su posición cada ~0,7 s y recibe la de los demás. Quien
// deja de reportar 8 s desaparece. La clave es un hash de la cuenta (no su id).
// ===========================================================================
const PRESENCIA = new Map();   // clave -> { clave, persona_id, nombre, x, y, z, ry, mov, juego, voz, caido, color, ts }
const BUZON = new Map();       // clave -> [{ de, nombre, ts }]   saludos por entregar
const YO_CACHE = new Map();    // cuenta -> { v: {persona_id, nombre}, ts }
const VIDA_MS = 8000, MAX_PRESENTES = 200;
const recortar = (n, a, b) => Math.max(a, Math.min(b, Number(n) || 0));
const primerNombre_ = (n, def) => String(n || def || '').trim().split(/\s+/)[0] || def;
function claveDe_(contexto) {
  return crypto.createHash('sha1').update('oficina:' + String(contexto.cuenta_id || contexto.email || '')).digest('hex').slice(0, 12);
}
function yoCacheado_(db, contexto) { // quién es (su ficha o su fantasma), recordado 5 min
  const k = String(contexto.cuenta_id || contexto.email || '');
  const c = YO_CACHE.get(k);
  if (c && Date.now() - c.ts < 5 * 60 * 1000) return c.v;
  const r = getOficina(db, {}, contexto);
  const pid = (r.yo && r.yo.persona_id) || '';
  const ficha = pid && (r.personas || []).find((p) => p.persona_id === pid);
  const v = { persona_id: pid, nombre: (ficha && ficha.nombre) || (r.yo && r.yo.nombre) || '' };
  YO_CACHE.set(k, { v, ts: Date.now() });
  return v;
}
// Canal en vivo (2026-11-26, v2): cada oficina abierta mantiene una conexión
// (POST /v1/oficina/vivo, text/event-stream) y el servidor le EMPUJA cada
// posición apenas llega, en vez de que cada uno pregunte cada tantos segundos.
const SUSCRIPTORES = new Set();   // { clave, emitir }
const publico_ = (v, ahora) => ({ clave: v.clave, persona_id: v.persona_id, nombre: v.nombre, x: v.x, y: v.y || 0, z: v.z, ry: v.ry, mov: v.mov,
  juego: !!v.juego, voz: !!v.voz, caido: !!v.caido, color: v.color || '', edad: ahora - v.ts });
function difundir_(ev, excepto) {
  for (const s of SUSCRIPTORES) if (s.clave !== excepto) { try { s.emitir(ev); } catch (err) { SUSCRIPTORES.delete(s); } }
}
function emitirA_(clave, ev) { // solo a las oficinas abiertas de esa persona
  let n = 0;
  for (const s of SUSCRIPTORES) if (s.clave === clave) { try { s.emitir(ev); n++; } catch (err) { SUSCRIPTORES.delete(s); } }
  return n;
}
function barrer_(ahora) { // quien no reporta en 8 s se va, y se avisa a todos
  for (const [k, v] of PRESENCIA) if (ahora - v.ts > VIDA_MS) { PRESENCIA.delete(k); difundir_({ tipo: 'sale', clave: k }); }
}
const barrendero = setInterval(() => {
  const ahora = Date.now(); barrer_(ahora);
  for (const [k, t] of LIMITES) if (ahora - t > 60000) LIMITES.delete(k);
}, 2000);
if (barrendero.unref) barrendero.unref(); // no impide que el proceso (o las pruebas) terminen
function otrosDe_(clave, ahora) { return [...PRESENCIA.values()].filter((v) => v.clave !== clave).map((v) => publico_(v, ahora)); }

// ===========================================================================
// Convivir en vivo (2026-12-04, pedido del dueño: «que interactúen todos»).
// Todo vive SOLO en memoria (nada en la base) y se reparte por el mismo canal:
//  · chat de la oficina (los últimos 60 mensajes, 2 h)
//  · gestos (👋 👍 😂 ❤️ 🎉 💃…) sobre la cabeza del mono
//  · modo juego «guerra de pintura»: quién pintó a quién y el marcador del día
//  · señales de la voz en vivo (WebRTC): el audio va directo entre navegadores;
//    el servidor solo pasa el «apretón de manos» de una persona a otra.
// Con límites por persona para que nadie inunde el canal.
// ===========================================================================
const CHAT = [];                 // { id, clave, persona_id, nombre, texto, ts }
const CHAT_MAX = 60, CHAT_VIDA_MS = 2 * 3600000;
const LIMITES = new Map();       // 'clave|tipo' -> último ts
const GESTOS = ['hola', 'ok', 'risa', 'corazon', 'fiesta', 'aplauso', 'baile', 'estirar'];
const MARCADOR = { dia: '', puntos: new Map(), ultimo: 0 }; // clave -> { nombre, puntos, pintados, caidas }
const INVULNERABLE_MS = 2500;
function permitido_(clave, tipo, ms, ahora) {
  const k = clave + '|' + tipo, u = LIMITES.get(k);
  if (u !== undefined && ahora - u < ms) return false;
  LIMITES.set(k, ahora); return true;
}
function diaChile_(ahora) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(ahora)); }
function chatReciente_(ahora) { return CHAT.filter((m) => ahora - m.ts < CHAT_VIDA_MS).slice(-40); }
function listaMarcador_(ahora) {
  if (MARCADOR.dia !== diaChile_(ahora)) { MARCADOR.dia = diaChile_(ahora); MARCADOR.puntos.clear(); }
  return [...MARCADOR.puntos.entries()].map(([clave, m]) => ({ clave, nombre: m.nombre, puntos: m.puntos, pintados: m.pintados, caidas: m.caidas }))
    .sort((a, b) => b.puntos - a.puntos || a.caidas - b.caidas).slice(0, 10);
}
function sumar_(clave, nombre, ahora, { puntos = 0, pintados = 0, caidas = 0 } = {}) {
  listaMarcador_(ahora); // cambia de día si corresponde
  const m = MARCADOR.puntos.get(clave) || { nombre, puntos: 0, pintados: 0, caidas: 0 };
  m.nombre = nombre || m.nombre; m.puntos += puntos; m.pintados += pintados; m.caidas += caidas;
  MARCADOR.puntos.set(clave, m);
}
function difundirMarcador_(ahora, forzar) {
  if (!forzar && ahora - MARCADOR.ultimo < 1000) return;
  MARCADOR.ultimo = ahora;
  difundir_({ tipo: 'marcador', lista: listaMarcador_(ahora) });
}
// Un disparo que pegó. 'npc:<id>' = un compañero de la oficina (no juega: solo
// suma 1 punto); otra clave = alguien que está jugando ahora (3 puntos, cae y
// revive en su pantalla). Quien recién revivió no se puede pintar por 2,5 s.
function golpe_(clave, destino, nombre, ahora) {
  const yo = PRESENCIA.get(clave);
  if (!yo || !yo.juego || yo.caido) return { ok: false, motivo: 'Entra al modo juego para pintar.' };
  if (destino.indexOf('npc:') === 0) {
    if (!permitido_(clave, 'npc', 500, ahora)) return { ok: false, motivo: 'rapido' };
    sumar_(clave, nombre, ahora, { puntos: 1, pintados: 1 }); difundirMarcador_(ahora);
    return { ok: true, puntos: 1 };
  }
  const v = PRESENCIA.get(destino);
  if (!v || v === yo || !v.juego || v.caido || ahora - (v.vivoDesde || 0) < INVULNERABLE_MS) return { ok: false, motivo: 'no' };
  if (!permitido_(clave, 'golpe', 250, ahora)) return { ok: false, motivo: 'rapido' };
  v.caido = true; v.caidoDesde = ahora;
  sumar_(clave, nombre, ahora, { puntos: 3, pintados: 1 });
  sumar_(destino, v.nombre, ahora, { caidas: 1 });
  emitirA_(destino, { tipo: 'golpe', de: clave, nombre, color: yo.color || '' });
  difundir_({ tipo: 'pintado', de: clave, a: destino, de_nombre: nombre, a_nombre: v.nombre });
  difundirMarcador_(ahora, true);
  return { ok: true, puntos: 3 };
}
/** Avisa algo a TODAS las oficinas abiertas (p. ej. «empezó una pausa activa»). */
function avisarTodos(ev) { difundir_(ev); }

/** Abre el canal en vivo de una oficina: le manda quiénes están y luego cada cambio. Devuelve cómo cerrarlo. */
function suscribir(db, contexto, emitir, ahora = Date.now()) {
  const clave = claveDe_(contexto);
  const s = { clave, emitir };
  SUSCRIPTORES.add(s);
  barrer_(ahora);
  emitir({ tipo: 'estado', yo: clave, otros: otrosDe_(clave, ahora), chat: chatReciente_(ahora), marcador: listaMarcador_(ahora) });
  const pendientes = (BUZON.get(clave) || []).filter((x) => ahora - x.ts < 30000);
  BUZON.delete(clave);
  pendientes.forEach((x) => emitir({ tipo: 'saludo', de: x.de, nombre: x.nombre }));
  return () => SUSCRIPTORES.delete(s);
}

const COLOR_OK = /^#[0-9a-f]{6}$/i;
function presencia(db, data, contexto, ahora = Date.now()) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  data = data || {};
  const clave = claveDe_(contexto);
  const nombreYo = () => primerNombre_(yoCacheado_(db, contexto).nombre, 'Visita');
  const salida = {};
  const e = data.estado;
  if (e && Number.isFinite(Number(e.x)) && Number.isFinite(Number(e.z)) && (PRESENCIA.has(clave) || PRESENCIA.size < MAX_PRESENTES)) {
    const yo = yoCacheado_(db, contexto), antes = PRESENCIA.get(clave);
    const caido = !!e.caido && !!e.juego;
    const v = {
      clave, persona_id: yo.persona_id, nombre: primerNombre_(yo.nombre, 'Visita'),
      x: recortar(e.x, -12, 28), y: recortar(e.y, 0, 3), z: recortar(e.z, -25, 12), ry: recortar(e.ry, -100, 100), mov: !!e.mov,
      juego: !!e.juego, voz: !!e.voz, caido, color: COLOR_OK.test(String(e.color || '')) ? String(e.color) : '', ts: ahora,
      // entra al juego o se levanta tras caer: unos segundos sin que lo puedan pintar
      vivoDesde: (antes && antes.juego && !(antes.caido && !caido)) ? antes.vivoDesde : ahora
    };
    // el servidor manda: quien fue pintado sigue en el suelo hasta que su pantalla diga que revivió
    if (antes && antes.caido && caido === false && ahora - (antes.caidoDesde || 0) < 2500) { v.caido = true; v.vivoDesde = antes.vivoDesde; }
    if (v.caido) v.caidoDesde = (antes && antes.caido && antes.caidoDesde) || ahora;
    PRESENCIA.set(clave, v);
    difundir_(Object.assign({ tipo: 'pos' }, publico_(v, ahora)), clave);
  } else if (data.fin) { if (PRESENCIA.delete(clave)) difundir_({ tipo: 'sale', clave }, clave); }

  const destino = String(data.saludar_a || '');
  if (destino && destino !== clave && PRESENCIA.has(destino)) {
    const saludo = { de: clave, nombre: nombreYo(), ts: ahora };
    if (!emitirA_(destino, { tipo: 'saludo', de: saludo.de, nombre: saludo.nombre })) BUZON.set(destino, (BUZON.get(destino) || []).concat(saludo).slice(-5));
  }
  // gestos sobre la cabeza
  if (GESTOS.indexOf(String(data.gesto || '')) !== -1 && permitido_(clave, 'gesto', 300, ahora)) {
    difundir_({ tipo: 'gesto', clave, gesto: String(data.gesto), nombre: nombreYo() }, clave);
  }
  // chat de la oficina (lo ve cualquiera que tenga la oficina abierta)
  const texto = String(data.chat || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (texto) {
    if (!permitido_(clave, 'chat', 700, ahora)) return { _validationError: true, message: 'Más despacio: un mensaje por segundo.' };
    const yo = yoCacheado_(db, contexto);
    const m = { id: crypto.randomUUID().slice(0, 8), clave, persona_id: yo.persona_id, nombre: primerNombre_(yo.nombre, 'Visita'), texto, ts: ahora };
    CHAT.push(m); while (CHAT.length > CHAT_MAX) CHAT.shift();
    difundir_(Object.assign({ tipo: 'chat' }, m), clave);
    salida.chat = m;
  }
  // modo juego: el vuelo de la bolita (solo se dibuja) y los golpes (suman puntos)
  const yoV = PRESENCIA.get(clave);
  if (data.tiro && yoV && yoV.juego && !yoV.caido && permitido_(clave, 'tiro', 110, ahora)) {
    const p = (a) => (Array.isArray(a) ? a.slice(0, 3).map((n, i) => recortar(n, i === 1 ? -1 : -30, i === 1 ? 6 : 30)) : null);
    const o = p(data.tiro.o), d = p(data.tiro.d);
    if (o && d && o.length === 3 && d.length === 3) difundir_({ tipo: 'tiro', clave, o, d, color: yoV.color || '' }, clave);
  }
  if (data.golpe) salida.golpe = golpe_(clave, String(data.golpe), nombreYo(), ahora);
  // voz en vivo: se pasa la señal (oferta, respuesta, candidatos) solo a quien va dirigida
  if (data.senal && typeof data.senal === 'object') {
    const a = String(data.senal.a || ''), d = data.senal.d;
    let largo = Infinity; try { largo = JSON.stringify(d === undefined ? null : d).length; } catch (err) { /* circular */ }
    if (a && a !== clave && largo <= 16000 && PRESENCIA.has(a)) {
      salida.senal = emitirA_(a, { tipo: 'senal', de: clave, nombre: nombreYo(), d }) > 0;
    }
  }
  barrer_(ahora);
  if (data.ligero) return Object.assign({ yo: clave }, salida); // con el canal en vivo abierto, no hace falta devolver la lista
  const otros = otrosDe_(clave, ahora);
  const saludos = (BUZON.get(clave) || []).filter((s) => ahora - s.ts < 30000).map((s) => ({ de: s.de, nombre: s.nombre }));
  BUZON.delete(clave);
  return Object.assign({ yo: clave, otros, saludos, chat: chatReciente_(ahora), marcador: listaMarcador_(ahora) }, salida);
}
function reiniciarPresencia_() { // pruebas
  PRESENCIA.clear(); BUZON.clear(); YO_CACHE.clear(); SUSCRIPTORES.clear();
  CHAT.length = 0; LIMITES.clear(); MARCADOR.puntos.clear(); MARCADOR.dia = ''; MARCADOR.ultimo = 0;
}

// ===========================================================================
// 4 · Estado de cada persona (2026-11-26). Lo pone cada uno (o quien ordena la
// oficina). Con «hasta», vuelve solo a disponible. Sin datos sensibles: no hay
// «licencia médica», solo «Fuera (vacaciones o permiso)».
// 5 · Reservas de la sala de reuniones y del podcast, sin topes. Quien está en
// una reserva en curso aparece «En reunión» solo, sin tener que ponerlo.
// ===========================================================================
const ESTADOS_PERSONA = ['DISPONIBLE', 'REUNION', 'TERRENO', 'TELETRABAJO', 'COLACION', 'FUERA'];
const SALAS_RESERVABLES = ['reuniones', 'podcast'];
const DIA_MS = 86400000;
function organizador_(db, contexto) {
  const yo = yoCacheado_(db, contexto);
  if (yo.persona_id) return yo;
  const c = leerSeguro_(db, 'CUENTAS_PORTAL').find((x) => String(x.cuenta_id) === String(contexto.cuenta_id || ''));
  return { persona_id: contexto.cuenta_id ? 'cuenta:' + contexto.cuenta_id : '', nombre: (c && c.nombre) || '' };
}
function horaChile_(iso) { return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)); }
function reservasActivas_(db) { return leerSeguro_(db, 'OFICINA_RESERVAS').filter((r) => esVerdadero_(r.activa)); }

/** Estados vigentes y reservas próximas (para pintar la oficina y sus salas). */
function estadoOficina(db, data, contexto, ahora = Date.now()) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  const estados = {};
  for (const e of leerSeguro_(db, 'OFICINA_ESTADOS')) {
    if (!esVerdadero_(e.activa) || (e.hasta && new Date(e.hasta).getTime() < ahora)) continue;
    estados[e.persona_id] = { estado: e.estado, nota: e.nota || '', hasta: e.hasta || '' };
  }
  const reservas = reservasActivas_(db)
    .filter((r) => new Date(r.fin).getTime() > ahora - 3600000 && new Date(r.inicio).getTime() < ahora + 14 * DIA_MS)
    .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)))
    .map((r) => ({ reserva_id: r.reserva_id, sala_id: r.sala_id, titulo: r.titulo, inicio: r.inicio, fin: r.fin,
      organizador_id: r.organizador_id, organizador_nombre: r.organizador_nombre, asistentes: listaJson_(r.asistentes) }));
  // En una reserva en curso = «En reunión», si no puso otra cosa.
  for (const r of reservas) {
    const ini = new Date(r.inicio).getTime(), fin = new Date(r.fin).getTime();
    if (ini > ahora || fin <= ahora) continue;
    for (const pid of [r.organizador_id].concat(r.asistentes)) {
      if (!pid || (estados[pid] && estados[pid].estado !== 'DISPONIBLE')) continue;
      estados[pid] = { estado: 'REUNION', nota: r.sala_id === 'podcast' ? 'Grabando en el podcast' : 'En la sala de reuniones', hasta: r.fin, auto: true };
    }
  }
  // eventos (fiestas, pausas activas, cumpleaños…) y cumpleaños del equipo
  let convivencia = { eventos: [], cumpleanos: { hoy: [], proximos: [] } };
  try { convivencia = require('./oficinaConvivencia').resumen_(db, contexto, ahora); } catch (err) { /* sin tablas aún */ }
  return Object.assign({ estados, reservas }, convivencia);
}

function ponerEstado(db, data, contexto) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  const yo = organizador_(db, contexto);
  const destino = String((data && data.persona_id) || yo.persona_id || '');
  if (!destino) return { _validationError: true, message: 'Necesitas tu ficha en Calidad → Personas (o una cuenta) para poner tu estado.' };
  if (destino !== yo.persona_id && !puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo puedes cambiar tu propio estado.' };
  const estado = String((data && data.estado) || 'DISPONIBLE').toUpperCase();
  if (ESTADOS_PERSONA.indexOf(estado) === -1) return { _validationError: true, campo: 'estado', message: 'Estado no válido.' };
  let hasta = '';
  if (data && data.hasta) {
    const t = new Date(data.hasta).getTime();
    if (isNaN(t) || t <= Date.now()) return { _validationError: true, campo: 'hasta', message: 'La hora de término tiene que ser futura.' };
    if (t > Date.now() + 62 * DIA_MS) return { _validationError: true, campo: 'hasta', message: 'Como máximo, dos meses.' };
    hasta = new Date(t).toISOString();
  }
  const nota = String((data && data.nota) || '').trim().slice(0, 60);
  leerSeguro_(db, 'OFICINA_ESTADOS').filter((e) => e.persona_id === destino && esVerdadero_(e.activa))
    .forEach((e) => actualizarFilaPorId_(db, 'OFICINA_ESTADOS', 'estado_id', e.estado_id, { activa: false }));
  if (estado !== 'DISPONIBLE') {
    agregarFila_(db, 'OFICINA_ESTADOS', { estado_id: crypto.randomUUID(), persona_id: destino, estado, nota, hasta,
      actualizado_por: contexto.email || '', fecha: new Date().toISOString(), activa: true });
  }
  return { persona_id: destino, estado, nota, hasta };
}

function crearReserva(db, data, contexto) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  data = data || {};
  const sala = String(data.sala_id || '');
  if (SALAS_RESERVABLES.indexOf(sala) === -1) return { _validationError: true, campo: 'sala_id', message: 'Esa sala no se reserva.' };
  const titulo = String(data.titulo || '').trim().slice(0, 80);
  if (!titulo) return { _validationError: true, campo: 'titulo', message: 'Ponle un título a la reserva (para qué es).' };
  const ini = new Date(data.inicio).getTime(), fin = new Date(data.fin).getTime(), ahora = Date.now();
  if (isNaN(ini) || isNaN(fin)) return { _validationError: true, campo: 'inicio', message: 'Indica el día y las horas.' };
  if (fin <= ini) return { _validationError: true, campo: 'fin', message: 'La hora de término tiene que ser después de la de inicio.' };
  if (fin - ini > 10 * 3600000) return { _validationError: true, campo: 'fin', message: 'Una reserva dura como máximo 10 horas.' };
  if (ini < ahora - 5 * 60000) return { _validationError: true, campo: 'inicio', message: 'No se puede reservar en el pasado.' };
  if (ini > ahora + 90 * DIA_MS) return { _validationError: true, campo: 'inicio', message: 'Se reserva con hasta tres meses de anticipación.' };
  const tope = reservasActivas_(db).find((r) => r.sala_id === sala && new Date(r.inicio).getTime() < fin && new Date(r.fin).getTime() > ini);
  if (tope) return { _validationError: true, campo: 'inicio', message: `Choca con «${tope.titulo}» (${horaChile_(tope.inicio)} a ${horaChile_(tope.fin)}).` };
  const yo = organizador_(db, contexto);
  const asistentes = [...new Set(listaJson_(data.asistentes).map(String))].filter((x) => x && x !== yo.persona_id).slice(0, 30);
  const fila = {
    reserva_id: crypto.randomUUID(), sala_id: sala, titulo, inicio: new Date(ini).toISOString(), fin: new Date(fin).toISOString(),
    organizador_id: yo.persona_id, organizador_nombre: yo.nombre || '', asistentes: JSON.stringify(asistentes),
    creado_por: normalizarEmail_(contexto.email), fecha_creacion: new Date().toISOString(), activa: true
  };
  agregarFila_(db, 'OFICINA_RESERVAS', fila);
  return { reserva_id: fila.reserva_id, sala_id: sala, titulo, inicio: fila.inicio, fin: fila.fin };
}

function cancelarReserva(db, data, contexto) {
  if (!contexto) return { _validationError: true, message: 'Ingresa a SIGSO para ver la oficina.' };
  const r = reservasActivas_(db).find((x) => x.reserva_id === String((data && data.reserva_id) || ''));
  if (!r) return { _validationError: true, campo: 'reserva_id', message: 'Esa reserva ya no existe.' };
  const yo = organizador_(db, contexto);
  const suya = (yo.persona_id && r.organizador_id === yo.persona_id) || normalizarEmail_(r.creado_por) === normalizarEmail_(contexto.email);
  if (!suya && !puedeOrdenar_(db, contexto)) return { _validationError: true, message: 'Solo quien reservó (o quien ordena la oficina) puede cancelarla.' };
  actualizarFilaPorId_(db, 'OFICINA_RESERVAS', 'reserva_id', r.reserva_id, { activa: false });
  return { reserva_id: r.reserva_id, cancelada: true };
}

// ===========================================================================
// 6 · Modo auditor ISO 9001 (2026-11-26): la evidencia del SGC puesta en cada
// oficina (procesos, indicadores con su última lectura, documentos vigentes,
// NC abiertas y la competencia de las personas). Solo para quien ve todo
// Calidad: quien la gobierna, Gerencia y el auditor externo vigente.
// 7 · Comunicaciones reales: quién le pide a quién, con las solicitudes de los
// últimos 30 días (solo conteos entre oficinas).
// ===========================================================================
// Los procesos del mapa (DOC-03) en su oficina. Dirección, SGC, revisión por la
// dirección, documentos y mejora van a la sala de reuniones (ahí se revisan).
const PROCESO_A_SALA = {
  'PA-03': 'recepcion', 'PO-03': 'operativo', 'PO-04': 'operativo', 'PA-01': 'operativo',
  'PO-01': 'jefaturas', 'PO-02': 'jefaturas', 'PO-05': 'prevencion', 'PA-04': 'plataformas',
  'PE-01': 'reuniones', 'PE-02': 'reuniones', 'PE-03': 'reuniones', 'PA-02': 'reuniones', 'PA-05': 'reuniones'
};
const REGLAS_PROCESO = [
  [/factura|cobranz/i, 'recepcion'], [/rr\.?\s*hh|recursos humanos|contab|remuner/i, 'operativo'], [/prevenci|riesgo/i, 'prevencion'],
  [/plataforma|proveedor/i, 'plataformas'], [/administraci|comercial|venta/i, 'jefaturas'], [/direcci|calidad|sgc|document|mejora|medici|revisi/i, 'reuniones']
];
const SALAS_AUDITOR = ['recepcion', 'operativo', 'jefaturas', 'prevencion', 'plataformas', 'reuniones'];
const ESTADOS_NC_ABIERTOS = ['ABIERTA', 'EN_CORRECCION', 'EN_ACCION', 'EN_VERIFICACION'];
function salaDeProceso_(p) {
  if (PROCESO_A_SALA[p.codigo]) return PROCESO_A_SALA[p.codigo];
  const t = [p.nombre, p.area].join(' ');
  const r = REGLAS_PROCESO.find(([re]) => re.test(t));
  return r ? r[1] : '';
}
// Oficina y nombre de cada persona por su correo (para NC, indicadores y solicitudes).
function porCorreo_(db) {
  const puestos = new Map(leerSeguro_(db, 'OFICINA_PUESTOS').filter((p) => esVerdadero_(p.activa)).map((p) => [p.persona_id, p.sala_id]));
  const sala = new Map(), nombre = new Map(), ficha = new Map();
  for (const p of leerSeguro_(db, 'SGC_PERSONAS').filter((x) => esVerdadero_(x.activa) && x.estado !== 'DESVINCULADO')) {
    const e = normalizarEmail_(p.usuario_email); if (!e) continue;
    if (!nombre.has(e)) { nombre.set(e, p.nombre || ''); ficha.set(e, p); }
    const s = puestos.get(p.persona_id) || (p.tipo !== 'EXT' ? salaSugerida_(p.cargo) : '');
    if (s && !sala.has(e)) sala.set(e, s);
  }
  return { sala, nombre, ficha };
}
function puedeAuditar_(db, contexto) {
  if (!contexto) return false;
  return Calidad.veTodoSgc_(db, contexto, Calidad.rolSgc_(db, contexto), Calidad.gobiernaSgc_(db, contexto));
}

function getAuditoria(db, data, contexto, ahora = Date.now()) {
  if (!puedeAuditar_(db, contexto)) return { _validationError: true, message: 'El modo auditor es para quien administra Calidad, Gerencia o el auditor externo.' };
  const { sala: salaDe, nombre: nombreDe } = porCorreo_(db);
  const quien = (e) => nombreDe.get(normalizarEmail_(e)) || '';
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(ahora));
  const out = {};
  SALAS_AUDITOR.forEach((s) => { out[s] = { procesos: [], indicadores: [], documentos: [], nc: [], personas: [] }; });
  const procesos = leerSeguro_(db, 'SGC_PROCESOS').filter((p) => esVerdadero_(p.activa) && (p.nivel || 'MAPA') === 'MAPA');
  const salaProc = new Map();
  for (const p of procesos) {
    const s = salaDeProceso_(p); if (!out[s]) continue;
    salaProc.set(p.proceso_id, s);
    out[s].procesos.push({ codigo: p.codigo, nombre: p.nombre, responsable: quien(p.responsable_email), documentos: p.documentos || '' });
  }
  // indicadores (del proceso o de quien responde por ellos), con su última lectura
  const lecturas = leerSeguro_(db, 'SGC_INDICADOR_LECTURAS').filter((l) => esVerdadero_(l.activa) && l.indicador_id)
    .sort((a, b) => String(b.anio + b.periodo + b.fecha_registro).localeCompare(String(a.anio + a.periodo + a.fecha_registro)));
  for (const i of leerSeguro_(db, 'SGC_INDICADORES').filter((x) => esVerdadero_(x.activa))) {
    const s = salaProc.get(i.proceso_id) || salaDe.get(normalizarEmail_(i.responsable_email)); if (!out[s]) continue;
    const l = lecturas.find((x) => x.indicador_id === i.indicador_id);
    out[s].indicadores.push({ codigo: i.codigo, nombre: i.nombre, meta: i.meta_texto || [i.meta_operador, i.meta_valor].filter(Boolean).join(' '),
      ultimo: l ? { valor: l.valor, periodo: [l.periodo, l.anio].filter(Boolean).join(' '), cumple: esVerdadero_(l.cumple) } : null });
  }
  // documentos vigentes: los que nombra el proceso (por código) o los del área de la oficina
  const docs = leerSeguro_(db, 'SGC_DOCUMENTOS').filter((d) => esVerdadero_(d.activa) && d.estado === 'VIGENTE');
  for (const s of SALAS_AUDITOR) {
    const textoProc = out[s].procesos.map((p) => p.documentos).join(' ').toUpperCase();
    out[s].documentos = docs.filter((d) => (d.codigo && textoProc.indexOf(String(d.codigo).toUpperCase()) !== -1) || salaDeArea_(d.area_id) === s)
      .map((d) => ({ codigo: d.codigo, nombre: d.nombre, version: d.version_vigente, proxima_revision: d.proxima_revision || '',
        revision_vencida: !!(d.proxima_revision && String(d.proxima_revision).slice(0, 10) < hoy) }));
    out[s].procesos.forEach((p) => { delete p.documentos; });
  }
  // NC abiertas: en la oficina de quien responde por ellas (o de su área)
  for (const n of leerSeguro_(db, 'SGC_NC').filter((x) => esVerdadero_(x.activa) && ESTADOS_NC_ABIERTOS.indexOf(x.estado) !== -1)) {
    const s = salaDe.get(normalizarEmail_(n.responsable_email)) || salaDeArea_(n.area_id); if (!out[s]) continue;
    const plazo = n.accion_plazo || n.correccion_plazo || '';
    out[s].nc.push({ correlativo: n.correlativo, descripcion: String(n.descripcion || '').slice(0, 160), estado: n.estado,
      responsable: quien(n.responsable_email), plazo, vencida: !!(plazo && String(plazo).slice(0, 10) < hoy) });
  }
  // competencia (7.2): descriptor vigente e inducción de cada persona de la oficina
  const descriptores = leerSeguro_(db, 'SGC_DESCRIPTORES').filter((d) => esVerdadero_(d.vigente));
  const inducciones = leerSeguro_(db, 'SGC_INDUCCIONES');
  const vistos = new Set();
  for (const p of leerSeguro_(db, 'SGC_PERSONAS').filter((x) => esVerdadero_(x.activa) && x.estado !== 'DESVINCULADO')) {
    const e = normalizarEmail_(p.usuario_email), s = salaDe.get(e);
    if (!out[s] || vistos.has(e || p.persona_id)) continue;
    vistos.add(e || p.persona_id);
    const ind = inducciones.filter((i) => i.persona_id === p.persona_id);
    out[s].personas.push({ nombre: p.nombre, cargo: p.cargo, descriptor: descriptores.some((d) => d.persona_id === p.persona_id),
      induccion: ind.length ? ind.filter((i) => i.estado === 'COMPLETADA').length + '/' + ind.length : '' });
  }
  return { salas: out, generado: new Date(ahora).toISOString() };
}
const AREA_A_SALA = [[/^(RRHH|RECURSOS|CONTAB)/i, 'operativo'], [/^PREVEN/i, 'prevencion'], [/^(COBRANZ|FACTUR)/i, 'recepcion'],
  [/^ADMIN/i, 'jefaturas'], [/^(PLATAFORM|DESARROL|SOPORTE)/i, 'plataformas']];
function salaDeArea_(areaId) { const a = String(areaId || ''); const r = a && AREA_A_SALA.find(([re]) => re.test(a)); return r ? r[1] : ''; }

let cacheFlujos_ = { ts: 0, db: null, v: null };
function flujos_(db, ahora = Date.now(), dias = 30) {
  if (cacheFlujos_.v && cacheFlujos_.db === db && ahora - cacheFlujos_.ts < 5 * 60000) return cacheFlujos_.v;
  const { sala: salaDe } = porCorreo_(db);
  const solicitudes = new Map(leerSeguro_(db, 'SOLICITUDES').map((s) => [s.solicitud_id, s]));
  const salaDeDepto = (d) => { if (!d) return 'plataformas'; const e = Object.entries(DEPTOS_DE_SALA).find(([, ds]) => ds.indexOf(d) !== -1); return e ? e[0] : ''; };
  const desde = ahora - dias * DIA_MS, pares = new Map();
  let total = 0;
  for (const it of leerSeguro_(db, 'SUBSOLICITUDES')) {
    const t = new Date(it.fecha_creacion).getTime(); if (!(t >= desde && t <= ahora)) continue;
    const s = solicitudes.get(it.solicitud_id); if (!s) continue;
    const a = salaDeDepto(it.depto); if (!a) continue;
    const de = (s.cliente_id || /portal|cliente/i.test(String(s.origen || ''))) ? 'clientes' : (salaDe.get(normalizarEmail_(s.solicitante_email)) || '');
    if (!de || de === a) continue;
    const k = de + '|' + a; pares.set(k, (pares.get(k) || 0) + 1); total++;
  }
  const v = { dias, total, pares: [...pares].map(([k, n]) => ({ de: k.split('|')[0], a: k.split('|')[1], n })).sort((x, y) => y.n - x.n) };
  cacheFlujos_ = { ts: ahora, db, v };
  return v;
}

module.exports = { avisarTodos, organizador_, puedeOrdenar_, RE_PRACTICANTE, getAuditoria, flujos_, puedeAuditar_, estadoOficina, ponerEstado, crearReserva, cancelarReserva, ESTADOS_PERSONA, SALAS_RESERVABLES,
  getOficina, getPizarras, registrarRecorrido, asignarPuesto, marcarFantasma, presencia, suscribir, reiniciarPresencia_, activarModuloEnCuentas_, salaSugerida_, SALAS_OFICINA };
